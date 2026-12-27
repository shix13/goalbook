"use strict";
/* The lock screen and auto-lock. The server does the enforcing: without a key it answers nothing. */
(root => {
  const CHOICES = [1, 5, 15, 30], TOUCH_EVERY = 15000, WARNING = 30000;
  const BUSY_LIMIT = 30 * 60000; // recording, playing or uploading holds the lock off this long at most
  const RESET = 'rm "$HOME/Library/Application Support/Goal Tracker 2027/data/pin.json"';
  const HOLD = /^\/api\/(video|photo|unpack|restore)$/; // uploads that count as activity while they run
  const $ = id => document.getElementById(id);
  const page = Math.random().toString(36).slice(2);
  let hasCode = true;
  let key = null, media = "", seal = null, keep = true, minutes = 5, device = "laptop", on = false, active = Date.now(), touched = 0, sending = 0, counting = null, channel = null, others = new Set();

  const saved = {
    // One tab's storage: a new tab, or one opened from the Desktop app, asks for the PIN.
    get() { try { return sessionStorage.getItem("goalbook-key"); } catch { return null; } },
    set(value) {
      try { if (value) sessionStorage.setItem("goalbook-key", value); else sessionStorage.removeItem("goalbook-key"); }
      catch { /* storage is off: the key lasts until the page closes */ }
    }
  };

  function accept(answer) {
    if (answer.key) {
      key = answer.key;
      saved.set(keep ? key : null);
      // So the server knows when this page, the session's only one, has gone.
      call(`/api/pin?page=${page}`).catch(error => console.warn("Session", error));
    }
    media = answer.media;
    seal = answer.seal || seal;
    minutes = answer.minutes;
    // A reload isn't activity, and mustn't restart the clock.
    active = touched = Date.now() - (answer.idle || 0) * 1000;
  }

  function forget() {
    key = null;
    media = "";
    saved.set(null);
  }

  async function request(url, options = {}) {
    const path = url.split("?")[0], holds = options.method === "POST" && HOLD.test(path);
    if (holds) sending++;
    try {
      if (holds && on && key && options.body?.size > 5e6 && !url.includes("draft=1")) {
        // Asked first: refusing a big upload midway looks like the connection broke.
        const check = await fetch("/api/pin/touch", {method: "POST", body: "{}", headers: {"Content-Type": "application/json", "X-Goal-Tracker": "1", "X-Goal-Key": key}});
        if (check.status === 401) return check;
      }
      return await fetch(url, key ? {...options, headers: {...options.headers, "X-Goal-Key": key}} : options);
    } finally {
      if (holds) sending--;
    }
  }

  async function call(path, body, wait = 20000) {
    const controller = new AbortController(), limit = setTimeout(() => controller.abort(), wait), options = {signal: controller.signal};
    if (body) Object.assign(options, {method: "POST", body: JSON.stringify(body), headers: {"Content-Type": "application/json", "X-Goal-Tracker": "1"}});
    try {
      const response = await request(path, options), data = await response.json();
      if (!response.ok) throw Object.assign(new Error(data.error || "That didn't work"), {status: response.status, data});
      return data;
    } finally { clearTimeout(limit); }
  }

  /* For <img>, <video> and links, which can't send the key. */
  const url = path => (media ? `${path}${path.includes("?") ? "&" : "?"}k=${media}` : path);

  function countdown(seconds) {
    clearInterval(counting);
    const until = Date.now() + seconds * 1000;
    const tick = () => {
      const left = Math.ceil((until - Date.now()) / 1000);
      $("gate-pin").disabled = $("gate-submit").disabled = left > 0;
      $("gate-error").textContent = left > 0 ? `Too many wrong PINs. Try again in ${left >= 60 ? `${Math.ceil(left / 60)} min` : `${left} s`}.` : "";
      if (left <= 0) { clearInterval(counting); $("gate-pin").focus(); }
    };
    tick();
    counting = setInterval(tick, 1000);
  }

  /* A refused PIN is wiped at once, with a shake, ready for the next try. */
  function refuse(fields, error, text) {
    for (const field of fields) field.value = "";
    error.textContent = text;
    const first = fields[0];
    first.focus();
    if (!root.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      first.animate?.([0, -9, 8, -6, 4, 0].map(x => ({transform: `translateX(${x}px)`})), {duration: 320});
  }
  // PIN boxes hold digits only, however they got there.
  document.addEventListener("input", event => {
    const box = event.target;
    if (!["gate-pin", "gate-again", "recover-pin", "recover-again", "pin-current", "pin-new", "pin-repeat"].includes(box.id)) return;
    const digits = box.value.replace(/\D/g, "");
    if (digits !== box.value) box.value = digits;
  }, true);

  function cover() {
    document.documentElement.classList.add("pin-locked");
    document.title = "Goalbook is locked";
    $("gate").hidden = false;
    $("gate-form").hidden = true;
    for (const id of ["recover-form", "gate-code", "gate-recover-link", "gate-hint"]) $(id).hidden = true;
    $("gate-title").textContent = "Locking…";
    $("gate-text").textContent = "Saving your work first.";
  }

  const PREFIX = "goalbook-draft:", SEALED = "sealed:";
  const toHex = bytes => [...bytes].map(n => n.toString(16).padStart(2, "0")).join("");
  const fromHex = text => new Uint8Array(text.match(/../g).map(part => parseInt(part, 16)));

  /* A draft exists when a save failed. While locked it is unreadable, and after the PIN it is put back. */
  async function drafts(hide) {
    if (!seal || !root.crypto?.subtle) return;
    try {
      const box = await crypto.subtle.importKey("raw", fromHex(seal), "AES-GCM", false, ["encrypt", "decrypt"]);
      for (const name of Object.keys(localStorage).filter(k => k.startsWith(PREFIX))) {
        const value = localStorage.getItem(name);
        if (!value || value.startsWith(SEALED) === hide) continue;
        let next;
        try {
          if (hide) {
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const hidden = await crypto.subtle.encrypt({name: "AES-GCM", iv}, box, new TextEncoder().encode(value));
            next = `${SEALED}${toHex(iv)}${toHex(new Uint8Array(hidden))}`;
          } else {
            const bytes = fromHex(value.slice(SEALED.length));
            next = new TextDecoder().decode(await crypto.subtle.decrypt({name: "AES-GCM", iv: bytes.slice(0, 12)}, box, bytes.slice(12)));
          }
          if (localStorage.getItem(name) === value) localStorage.setItem(name, next); // unless its tab changed it meanwhile
        } catch (error) { console.warn("Draft", error); }
      }
    } catch (error) { console.warn("Draft storage", error); }
  }

  function uncover() {
    document.documentElement.classList.remove("pin-locked");
    $("gate").hidden = true;
  }

  /* Shows a new recovery code once. Resolves when the person says it is saved. */
  function showCode(host, code, {button = "Continue"} = {}) {
    const make = (tag, props = {}, kids = []) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
    const box = make("div", {className: "code-box"});
    const value = make("p", {className: "code", textContent: code});
    const copy = make("button", {className: "button", type: "button", textContent: "Copy"});
    const file = make("button", {className: "button", type: "button", textContent: "Save as a file"});
    const tick = make("input", {type: "checkbox", id: `${host.id}-saved`});
    const row = make("label", {className: "check-row", htmlFor: tick.id}, [tick, "I've saved it somewhere safe"]);
    const done = make("button", {className: "button primary", type: "button", textContent: button, disabled: true});
    box.append(make("p", {className: "hint", textContent: "Write it down, or keep it in your password manager or a photo. It's the only way back in if you forget your PIN, and it is shown only now."}),
      value, make("div", {className: "code-actions"}, [copy, file]), row, done);
    host.replaceChildren(box);
    host.hidden = false;
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(code); copy.textContent = "Copied"; }
      catch { getSelection().selectAllChildren(value); copy.textContent = "Press ⌘C"; }
    };
    file.onclick = () => {
      const link = make("a", {download: "Goalbook recovery code.txt",
        href: URL.createObjectURL(new Blob([`Goalbook recovery code\n\n${code}\n\nOn the lock screen choose "Forgot your PIN? Use your recovery code".\nEach code works once. Using it gives you a new one.\n`], {type: "text/plain"}))});
      document.body.appendChild(link);
      link.click();
      setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
      file.textContent = "Saved";
    };
    tick.onchange = () => { done.disabled = !tick.checked; };
    setTimeout(() => copy.focus(), 0);
    hasCode = true;
    document.getElementById("pin-button")?.classList.remove("needs-code");
    return new Promise(resolve => {
      done.onclick = () => { host.replaceChildren(); host.hidden = true; resolve(); };
    });
  }

  /* Resolves once the right PIN is in. */
  function gate(status, note = "") {
    const fresh = status.state === "new", phone = (status.device || device) === "phone", damaged = status.state === "damaged";
    cover();
    $("gate-title").textContent = damaged ? "The PIN file can't be read" : fresh ? "Create your PIN" : "Enter your PIN";
    $("gate-text").textContent = note || (fresh
      ? phone ? "Create the PIN on your laptop first, then reload this page." : "Choose 6 digits. You'll type them each time you open Goalbook."
      : damaged ? "Your data is safe. Reset the PIN to get back in." : "Goalbook is locked.");
    // The reset command is only shown when the PIN file is damaged and there is no other way in.
    // Otherwise anyone passing by the lock screen would be handed the way around it.
    $("gate-forgot").hidden = !damaged;
    $("gate-forgot").open = damaged;
    $("gate-reset").textContent = damaged ? RESET : "";
    hasCode = status.recovery !== false;
    const canRecover = !fresh && !damaged && !phone;
    $("gate-recover-link").hidden = !(canRecover && status.recovery);
    $("gate-hint").hidden = !(canRecover && !status.recovery);
    $("recover-form").hidden = true;
    $("gate-code").hidden = true;
    const form = $("gate-form"), box = $("gate-pin"), again = $("gate-again"), error = $("gate-error");
    // A PIN from before 2.9 can be 4 to 12 digits, and only the server knows once it has seen it.
    const six = fresh || status.six === true;
    box.maxLength = six ? 6 : 12;
    $("gate-label").textContent = six ? "6-digit PIN" : "PIN";
    $("gate-later").hidden = true;
    form.hidden = damaged || (fresh && phone);
    $("gate-again-row").hidden = $("gate-minutes-row").hidden = !fresh;
    again.required = fresh;
    box.value = again.value = "";
    box.disabled = $("gate-submit").disabled = false;
    $("gate-submit").textContent = fresh ? "Create PIN" : "Unlock";
    error.textContent = "";
    if (status.wait) countdown(status.wait);
    setTimeout(() => box.focus(), 0);
    return new Promise(done => {
      let busy = false;
      const rForm = $("recover-form"), rError = $("recover-error");
      const showRecover = on => {
        form.hidden = on;
        rForm.hidden = !on;
        $("gate-recover-link").hidden = on;
        $("gate-title").textContent = on ? "Use your recovery code" : "Enter your PIN";
        $("gate-text").textContent = on ? "Type the code you saved when you made your PIN, then choose a new PIN." : "Goalbook is locked.";
        rError.textContent = "";
        setTimeout(() => (on ? $("recover-code") : box).focus(), 0);
      };
      $("gate-recover-link").onclick = () => showRecover(true);
      $("recover-back").onclick = () => showRecover(false);
      rForm.onsubmit = async event => {
        event.preventDefault();
        if (busy) return;
        const code = $("recover-code").value, fresh1 = $("recover-pin").value, fresh2 = $("recover-again").value;
        if (!/^\d{6}$/.test(fresh1)) { refuse([$("recover-pin"), $("recover-again")], rError, "Use exactly 6 digits for the new PIN."); return; }
        if (fresh1 !== fresh2) { refuse([$("recover-pin"), $("recover-again")], rError, "The two PINs don't match. Type both again."); return; }
        busy = true;
        $("recover-submit").textContent = "Checking…";
        try {
          const answer = await call("/api/pin/recover", {code, pin: fresh1});
          accept(answer);
          rForm.reset();
          rForm.onsubmit = form.onsubmit = null;
          rForm.hidden = true;
          $("gate-title").textContent = "Your new PIN is set";
          $("gate-text").textContent = "Your old recovery code no longer works. Here is your new one.";
          await showCode($("gate-code"), answer.recovery);
          uncover();
          done();
        } catch (failure) {
          $("recover-pin").value = $("recover-again").value = "";
          rError.textContent = failure.data?.wait ? `Too many wrong tries. Try again in ${failure.data.wait >= 60 ? `${Math.ceil(failure.data.wait / 60)} min` : `${failure.data.wait} s`}.`
            : failure.status ? `${failure.message}.` : "Goalbook can't be reached. Is it still running?";
          $("recover-code").focus();
        } finally {
          busy = false;
          $("recover-submit").textContent = "Set new PIN";
        }
      };
      // The sixth digit is the last one: it opens by itself, or moves on to the second box.
      box.oninput = () => {
        if (box.value) error.textContent = "";
        if (!six || box.value.length !== 6 || busy || box.disabled) return;
        if (fresh) again.focus(); else form.requestSubmit();
      };
      form.onsubmit = async event => {
        event.preventDefault();
        if (busy || box.disabled) return;
        if (!(six ? /^\d{6}$/ : /^\d{4,12}$/).test(box.value)) { refuse([box, again], error, six ? "A PIN is 6 digits." : "Type your whole PIN."); return; }
        if (fresh && box.value !== again.value) { refuse([box, again], error, "The two PINs don't match. Type both again."); return; }
        const typed = box.value;
        busy = box.readOnly = true;
        $("gate-submit").textContent = "Checking…";
        try {
          const answer = await call(fresh ? "/api/pin/setup" : "/api/pin/unlock",
            fresh ? {pin: box.value, minutes: Number($("gate-minutes").value)} : {pin: box.value});
          accept(answer);
          box.value = again.value = "";
          box.readOnly = false;
          form.onsubmit = box.oninput = null;
          if (answer.recovery) await newCode(answer.recovery);
          // An older, shorter or longer PIN: offer the 6-digit one now that the old one is proven.
          else if (answer.six === false && !phone) await upgrade(typed);
          uncover();
          done();
        } catch (failure) {
          box.readOnly = false;
          if (failure.status === 409) { location.reload(); return; } // a PIN was created or reset meanwhile
          refuse([box, again], error, failure.status === 401 ? "Phone access ended. Turn it on again on the laptop, then reload."
            : failure.status === 403 ? "Wrong PIN. Try again." : failure.status ? `${failure.message}.` : "Goalbook can't be reached. Is it still running?");
          if (failure.data?.wait) countdown(failure.data.wait);
        } finally {
          busy = box.readOnly = false;
          $("gate-submit").textContent = fresh ? "Create PIN" : "Unlock";
        }
      };
    });
  }

  /* Swaps a PIN from before 2.9 for a 6-digit one. Resolves when it is changed, or put off until next time. */
  function upgrade(current) {
    const form = $("gate-form"), box = $("gate-pin"), again = $("gate-again"), error = $("gate-error"), later = $("gate-later"), save = $("gate-submit");
    $("gate-title").textContent = "Choose a 6-digit PIN";
    $("gate-text").textContent = "PINs are now 6 digits. This one replaces the PIN you just typed.";
    $("gate-label").textContent = "New 6-digit PIN";
    $("gate-recover-link").hidden = $("gate-hint").hidden = true;
    $("gate-again-row").hidden = later.hidden = false;
    box.maxLength = 6;
    again.required = true;
    error.textContent = "";
    save.textContent = "Save new PIN";
    setTimeout(() => box.focus(), 0);
    return new Promise(resolve => {
      const finish = () => { form.onsubmit = box.oninput = later.onclick = null; later.hidden = true; box.value = again.value = ""; resolve(); };
      let busy = false;
      later.onclick = () => { if (!busy) finish(); };
      box.oninput = () => { if (box.value) error.textContent = ""; if (box.value.length === 6) again.focus(); };
      form.onsubmit = async event => {
        event.preventDefault();
        if (busy) return;
        if (!/^\d{6}$/.test(box.value)) { refuse([box, again], error, "A PIN is 6 digits."); return; }
        if (box.value !== again.value) { refuse([box, again], error, "The two PINs don't match. Type both again."); return; }
        busy = true;
        save.textContent = "Saving…";
        try {
          await call("/api/pin/settings", {current, new: box.value, minutes});
          finish();
        } catch (failure) {
          if (failure.data?.locked) { location.reload(); return; }
          refuse([box, again], error, failure.status ? `${failure.message}.` : "Goalbook can't be reached. Is it still running?");
          save.textContent = "Save new PIN";
        } finally { busy = false; }
      };
    });
  }

  function newCode(code) {
    $("gate-form").hidden = true;
    $("gate-recover-link").hidden = $("gate-hint").hidden = true;
    $("gate-title").textContent = "Save your recovery code";
    $("gate-text").textContent = "If you ever forget your PIN, this code lets you make a new one.";
    return showCode($("gate-code"), code);
  }

  async function ready() {
    key = saved.get();
    let status;
    try {
      status = await call(`/api/pin?page=${page}`);
    } catch (error) {
      if (error.status === 404) { uncover(); return; } // a server from before 2.7, which has no PIN
      if (error.status === 401 && error.data && !error.data.locked) throw error; // phone access ended
      cover();
      $("gate-title").textContent = "Goalbook can't be reached";
      $("gate-text").textContent = "Open it again from your Desktop, then reload this page.";
      return new Promise(() => {});
    }
    device = status.device;
    on = true;
    if (status.state === "open") {
      hasCode = status.recovery !== false;
      accept(status);
      uncover();
    } else {
      forget();
      await gate(status);
    }
    await drafts(false); // before the store looks for them
  }

  function watch({lock, busy, warn}) {
    if (!on) return;
    let warned = false;
    channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("goalbook-lock") : null;
    const left = () => active + minutes * 60000 - Date.now();
    const touch = () => {
      touched = Date.now();
      call("/api/pin/touch", {}).then(answer => { minutes = answer.minutes; }).catch(error => { if (error.data?.locked) lock(); }); // offline: the timer still runs
    };
    let at = "", shared = 0;
    const mark = event => {
      if (event.type === "pointermove") {
        // Browsers also report a move when the page shifts under a mouse nobody is touching.
        const spot = `${event.clientX},${event.clientY},${event.screenX},${event.screenY}`;
        if (spot === at) return;
        at = spot;
      }
      if (!event.isTrusted || !key || document.documentElement.classList.contains("pin-locked")) return;
      if (left() <= 0) { lock(); return; } // coming back doesn't revive a session that ran out
      active = Date.now();
      if (active - shared >= 2000) { shared = active; channel?.postMessage({active, media}); } // a duplicated tab shares the session
      if (warned) { warned = false; warn(false); }
      if (active - touched >= TOUCH_EVERY) touch();
    };
    for (const type of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "input"]) {
      addEventListener(type, mark, {capture: true, passive: true});
    }
    let busySince = null, checkedAt = Date.now();
    const check = () => {
      if (!key || document.documentElement.classList.contains("pin-locked")) return;
      const now = Date.now(), gap = now - checkedAt;
      checkedAt = now;
      // A hidden tab's timer runs only once a minute, which is no reason to cut off an upload.
      const holding = busySince && now - busySince < BUSY_LIMIT && gap < 125000 && (busy() || sending);
      if (left() <= 0 && !holding) { lock(); return; }
      if (busy() || sending) {
        busySince ??= now;
        if (now - busySince < BUSY_LIMIT) {
          active = now;
          if (now - touched >= TOUCH_EVERY) touch();
          return;
        }
      } else busySince = null;
      if (left() <= WARNING && !warned) { warned = true; warn(true); }
    };
    setInterval(check, 1000);
    document.addEventListener("visibilitychange", check);
    addEventListener("focus", check);
    if (channel) channel.onmessage = ({data}) => {
      if (data?.active) {
        if (data.media === media && data.active > active) active = touched = data.active;
      } else if (data?.saving) others.add(data.saving);
      else if (data?.saved) others.delete(data.saved);
      else if (data?.lock && key) {
        // Answer at once, so the tab that asked waits for this one's edits before every session ends.
        channel.postMessage({saving: page});
        lock();
      }
    };

    $("lock-button").hidden = false;
    $("lock-button").addEventListener("click", () => {
      others.clear();
      channel?.postMessage({lock: true}); // the other tabs save before their keys stop working
      lock({everywhere: true});
    });
    if (device === "phone") return;

    const button = $("pin-button"), dialog = $("pin-dialog");
    button.hidden = false;
    const codeState = () => {
      $("recovery-state").textContent = hasCode ? "You have one. Making a new one stops the old one working." : "You don't have one yet. Make one so a forgotten PIN never locks you out.";
      $("recovery-make").textContent = hasCode ? "Make a new code" : "Make a recovery code";
      button.classList.toggle("needs-code", !hasCode);
    };
    codeState();
    button.addEventListener("click", () => {
      $("pin-form").reset();
      $("pin-minutes").value = String(minutes);
      $("pin-error").textContent = "";
      codeState();
      dialog.showModal();
    });
    $("recovery-make").addEventListener("click", async () => {
      const current = $("pin-current").value, say = text => { $("pin-error").textContent = text; };
      if (!current) { say("Type your current PIN first."); $("pin-current").focus(); return; }
      $("recovery-make").disabled = true;
      try {
        const {recovery} = await call("/api/pin/recovery", {current});
        $("pin-current").value = "";
        say("");
        $("recovery-make").disabled = false;
        hasCode = true;
        codeState();
        await showCode($("pin-code"), recovery, {button: "Done"});
      } catch (error) {
        if (error.data?.locked) lock();
        else refuse([$("pin-current")], $("pin-error"), error.data?.wait ? `Too many wrong PINs. Try again in ${Math.ceil(error.data.wait / 60)} min.` : `${error.message}.`);
      } finally { $("recovery-make").disabled = false; }
    });
    if (!hasCode) setTimeout(() => warn(false, "Tip: make a recovery code under PIN and auto-lock, in case you ever forget your PIN."), 2500);
    $("pin-form").addEventListener("submit", async event => {
      event.preventDefault();
      const current = $("pin-current").value, fresh = $("pin-new").value, wanted = Number($("pin-minutes").value), say = text => { $("pin-error").textContent = text; };
      const both = [$("pin-new"), $("pin-repeat")];
      if (fresh !== $("pin-repeat").value) { refuse(both, $("pin-error"), "The two new PINs don't match. Type both again."); return; }
      if (fresh && !/^\d{6}$/.test(fresh)) { refuse(both, $("pin-error"), "A PIN is 6 digits."); return; }
      if (!current && (fresh || wanted > minutes)) { say("Type your current PIN for that change."); $("pin-current").focus(); return; }
      $("pin-save").disabled = true;
      try {
        minutes = (await call("/api/pin/settings", {current, new: fresh, minutes: wanted})).minutes;
        $("pin-form").reset();
        dialog.close();
        warn(false, fresh ? "PIN changed. Other tabs and phones need the new one." : "Auto-lock updated");
      } catch (error) {
        if (error.data?.locked) lock();
        // Only what was wrong is wiped: the current PIN, or a new one that is too easy.
        else refuse(error.status === 403 || error.data?.wait ? [$("pin-current")] : both, $("pin-error"), error.data?.wait ? `Too many wrong PINs. Try again in ${Math.ceil(error.data.wait / 60)} min.` : `${error.message}.`);
      } finally { $("pin-save").disabled = false; }
    });
    dialog.addEventListener("close", () => { $("pin-form").reset(); $("pin-code").replaceChildren(); $("pin-code").hidden = true; });
  }

  /* First thing in a lock: from here a reload asks for the PIN. */
  function drop() {
    keep = false;
    saved.set(null);
  }
  function resume() {
    keep = true;
    saved.set(key);
    active = touched = Date.now();
    uncover();
  }
  const settled = () => channel?.postMessage({saved: page});
  async function othersSaved() {
    if (!channel) return;
    await new Promise(done => setTimeout(done, 400));
    for (let i = 0; i < 100 && others.size; i++) await new Promise(done => setTimeout(done, 100));
  }

  addEventListener("pagehide", event => {
    if (event.persisted && on) cover(); // the Back button can bring this page back exactly as it was
    if (!key || !keep) return;
    fetch("/api/pin/leave", {method: "POST", keepalive: true, body: JSON.stringify({page}),
      headers: {"Content-Type": "application/json", "X-Goal-Tracker": "1", "X-Goal-Key": key}}).catch(() => { /* the idle limit still ends it */ });
  });
  addEventListener("pageshow", event => {
    if (!event.persisted || !on) return;
    cover();
    location.reload();
  });

  async function end(everywhere) {
    if (key) {
      try { await call("/api/pin/lock", {everywhere}, 3000); } catch { /* it runs out on the server anyway */ }
    }
    forget();
  }

  root.Pin = {CHOICES, ready, watch, cover, gate, end, drop, resume, settled, othersSaved, drafts, fetch: request, url,
    get on() { return on; }, get device() { return device; }, get sending() { return sending; }};
})(globalThis);
