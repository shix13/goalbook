"use strict";
(() => {
  const online = window.Online;
  const C = Core, V = Views;
  const R = Rewards;
  Object.assign(V, {dates: Calendar.page, review: Memories.review, achievements: R.page, week: Week.page});
  const PAGES = {overview: "Voyage", week: "This week", annual: "Annual goals", habits: "Habit tracker", money: "Money", journal: "Journal",
    dates: "Calendar", achievements: "Achievements", review: "Year in review"};
  const $ = id => document.getElementById(id);
  const pref = {
    get(key) { try { return localStorage.getItem(`goalbook-${key}`); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(`goalbook-${key}`, value); } catch { /* private browsing */ } }
  };
  const THEMES = ["auto", "light", "dark"], TIMES = ["dawn", "day", "dusk", "night"];
  const systemDark = matchMedia("(prefers-color-scheme: dark)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const phone = matchMedia("(max-width: 820px)");

  let theme = THEMES.includes(pref.get("theme")) ? pref.get("theme") : "auto";
  let scene = null, view = "overview", period = "", filter = "all";
  let editing = null, toastTimer, toastUndo = null, pendingImport = null, recovering = false;
  let jumpTo = null;
  let today = C.isoDate(), hour = new Date().getHours();
  const amountBefore = new Map(), amountSeen = new Map();
  let locked = false, composing = false, renderWaiting = false, pointerDown = false, replaceUndo = false, editStart = null, lastContact = Date.now(), phoneEnds = Infinity;

  let hidden = pref.get("hidden") === "1";
  function applyPrivacy() {
    C.setMasked(hidden);
    hideTip();
    document.documentElement.classList.toggle("private", hidden);
    $("privacy-button").setAttribute("aria-checked", String(hidden));
  }

  function applyPet() {
    $("pet-button").setAttribute("aria-checked", String(Pet.pref.get()));
  }

  function applyTips() {
    $("tips-button").setAttribute("aria-checked", String(Tips.enabled()));
  }

  function applySound() {
    $("sound-button").setAttribute("aria-checked", String(R.Sound.enabled()));
  }

  function applyTheme() {
    if (locked) return; // the page these update has been cleared
    const dark = theme === "auto" ? systemDark.matches : theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $("theme-button").setAttribute("aria-checked", String(dark));
    $("theme-button").title = theme === "auto" ? "Following your computer's setting until you switch it" : "";
  }

  // Calm words for the everyday states; details are a click away.
  const STATUS = {invalid: "Check the highlighted amount", saving: "Saving…", saved: "All saved", offline: "Offline · edits kept", rejected: "Couldn't save"};
  const STATUS_HELP = {
    saved: "Everything is saved on this computer. There's no Save button: Goalbook saves each change by itself.",
    saving: "Saving your last change on this computer.",
    offline: "Goalbook can't reach its helper on this computer right now, for example while it restarts. Your edits are kept in this browser and save by themselves as soon as it's back. Keep this tab open.",
    invalid: "An amount couldn't be read. Fix the highlighted field (like 85000, 85,000 or 85k) and it saves.",
    rejected: "The last change couldn't be saved."};
  if (online) {
    STATUS.saved = online.cloud ? "Saved to cloud" : "Saved in browser";
    STATUS.offline = "Unsaved · keep tab open";
    STATUS_HELP.saved = "Saved in " + online.label + ".";
    STATUS_HELP.saving = "Saving your changes. Keep this tab open.";
    STATUS_HELP.offline = "Keep this tab open until your changes are saved.";
  }
  let desktopSync;
  function setStatus(kind, message) {
    if (kind === "saved") desktopSync?.changed();
    if (locked) return; // the page these update has been cleared
    const el = $("save-status");
    if (kind === "saved" && document.querySelector('[data-money][aria-invalid="true"]')) kind = "invalid";
    if (el.dataset.kind !== kind && !online?.status) el.textContent = STATUS[kind];
    el.dataset.kind = kind;
    el.title = kind === "rejected" && message ? `${STATUS_HELP.rejected} ${message}` : STATUS_HELP[kind];
    online?.status?.(kind);
    if (kind === "rejected") toast(`That change could not be saved: ${message}`);
  }

  const store = new GoalStore({
    fetcher: online?.fetch || ((...args) => (window.Pin ? Pin.fetch(...args) : fetch(...args))),
    draftPrefix: online ? `gb-web-draft:${online.cloud ? "user:" + online.uid : "guest"}:` : undefined,
    storage: (() => { try { return localStorage; } catch { return null; } })(),
    onStatus: setStatus,
    onChange: () => render(),
    // This tab still runs the old page after an update, and nothing else would say so.
    onUpdated: () => { $("reload-notice").hidden = false; },
    onEdit: () => {
      if (online) store.keepDraft();
      // Undoing a restore would also undo whatever was done after it.
      if (replaceUndo) { replaceUndo = false; hideToast(); }
    },
    onLocked: byPin => (byPin ? lockApp() : lockPhone())
  });

  /* Phone access ended, by whichever route: nothing private stays on the screen. */
  function lockPhone() {
    if (locked) return;
    locked = true;
    window.Videos?.wipe();
    const unsaved = store.unsettled, oldDraft = store.applied.length > 0;
    store.wipe();
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    document.documentElement.classList.remove("pin-locked");
    document.title = "Goalbook is locked";
    document.body.innerHTML = `<main class="locked" tabindex="-1"><h1>Phone access ended</h1><p>${oldDraft ? "The screen has been cleared. An unsaved edit from an older Goalbook stays in this browser until it can save." : "Your goals, money and journal have been cleared from this phone."}</p>` +
      `${unsaved ? "<p>The last change you made didn't reach the laptop.</p>" : ""}<p>Turn on Phone access on the laptop, scan its code, or reconnect.</p><a class="button primary" href="/">Reconnect</a></main>`;
    document.documentElement.classList.remove("covered");
    history.replaceState(null, "", "/");
  }

  /* The PIN lock: hide at once, save, then reload, so nothing private is left in the page.
   * What can't be saved yet waits, hidden, behind the PIN. It is never dropped, and never traps anyone. */
  async function lockApp({everywhere = false} = {}) {
    if (locked) return;
    locked = true;
    desktopSync?.stop();
    Pin.drop(); // first, so a reload from here on asks for the PIN
    document.documentElement.classList.remove("covered"); // it would hide the PIN box on a phone
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    document.activeElement?.blur();
    Pin.cover();
    const pause = ms => new Promise(done => setTimeout(done, ms));
    const sending = () => Pin.sending > 0 || Memories.busy();
    const takesKept = await (window.Videos ? Videos.settle() : true);
    if (sending()) $("gate-text").textContent = "Finishing an upload. Reloading now would cancel it.";
    for (const limit = Date.now() + 30 * 60000; sending() && Date.now() < limit;) await pause(300);
    const onPhone = store.device === "phone";
    // A save already on its way can take as long as its request timeout.
    for (const limit = Date.now() + (onPhone ? 12000 : 6000); !store.stopped && (store.unsettled || store.busy) && Date.now() < limit;) {
      if (!store.busy) await Promise.race([store.save(), pause(1000)]);
      await pause(150);
    }
    store.keepDraft(); // on the laptop, whatever couldn't be saved comes back after the PIN
    await Pin.drafts(true);
    store.sealed = true;
    Pin.settled();
    if (everywhere) await Pin.othersSaved();
    await Pin.end(everywhere);
    const editsKept = !onPhone || !store.unsettled; // phones store no drafts
    if (!takesKept || !editsKept) {
      // Reloading would lose it, so it stays in memory, off the screen, until the PIN is typed.
      for (const id of ["main", "nav", "tabbar", "search-results", "snapshots", "phone-body"]) $(id).innerHTML = "";
      $("photo-full").removeAttribute("src");
      await Pin.gate({state: "locked"}, takesKept
        ? "Your last edit couldn't be saved yet. Enter your PIN to keep it, and don't reload this page."
        : "Your recording couldn't be saved yet. Enter your PIN to keep it, and don't reload this page.");
      await Pin.drafts(false);
      Pin.resume();
      store.sealed = false;
      locked = false;
      route();
      lastContact = Date.now();
      store.schedule(0);
      const kept = await (window.Videos ? Videos.settle() : true);
      if (!kept) toast("The recording still can't be saved on the laptop. Open it to download a copy or discard it.");
      return;
    }
    store.wipe();
    window.Videos?.wipe();
    $("main").innerHTML = $("nav").innerHTML = "";
    location.reload();
  }

  let checking = false;
  // Silence hides the screen quickly and clears it later, so slow Wi-Fi doesn't cost unsaved typing.
  const COVER_AFTER = 10000, CLEAR_AFTER = 90000;

  async function heartbeat() {
    if (locked) return;
    try {
      if (checking) return;
      checking = true;
      const info = await store.request("/api/phone/session", undefined, 15000).finally(() => { checking = false; });
      if (info.scope !== "full") { lockPhone(); return; }
      lastContact = Date.now();
      phoneEnds = lastContact + info.left * 1000;
      if (!document.hidden) document.documentElement.classList.remove("covered");
    } catch { /* the timer in guardPhone decides what silence means */ }
  }

  function guardPhone() {
    lastContact = Date.now();
    heartbeat();
    setInterval(() => {
      if (locked) return;
      if (Date.now() >= phoneEnds) { lockPhone(); return; }
      if (document.hidden) return;
      const silent = Date.now() - lastContact;
      if (silent > CLEAR_AFTER) { lockPhone(); return; }
      if (silent > COVER_AFTER) document.documentElement.classList.add("covered");
      heartbeat();
    }, 3000);
    document.addEventListener("visibilitychange", () => {
      if (locked) return;
      // Covered in the app switcher, and until the laptop confirms the session again.
      document.documentElement.classList.add("covered");
      if (document.hidden) return;
      if (Date.now() >= phoneEnds) { lockPhone(); return; }
      lastContact = Date.now(); // it stays covered until the laptop answers
      heartbeat();
    });
    addEventListener("pageshow", event => { if (event.persisted) { lockPhone(); location.replace("/"); } });
  }

  function movedCaret(position, before, after) {
    let head = 0;
    while (head < before.length && head < after.length && before[head] === after[head]) head++;
    let tail = 0;
    while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
    if (position <= head) return position;
    return position >= before.length - tail ? position + after.length - before.length : after.length - tail;
  }
  const asked = new URLSearchParams(location.search).get("year");
  if (!online && /^[0-9]{4}$/.test(asked || "")) store.year = Number(asked);
  const calendar = () => C.calendar(new Date(), C.yearOf(store.state));
  const find = id => store.state.goals.find(g => g.id === id);
  const context = () => ({state: store.state, view, period, filter, cal: calendar(), years: {years: store.years}, narrow: phone.matches, time: scene || Art.timeOfDay()});

  /* Markup is rebuilt on every change, so put focus, caret and scroll back where they were. */
  function render() {
    if (locked || !store.state) return;
    if (composing) { renderWaiting = true; return; } // rebuilding would break an input method mid-word
    C.setCurrency(store.state.settings?.currency, Countries.get(store.state.settings).numbers);
    Years.paint({years: store.years}, C.yearOf(store.state), store.state.settings?.name);
    const ctx = context(), active = document.activeElement, key = active?.dataset?.k;
    const caret = active && (active.matches("textarea") || (active.matches("input") && active.type === "text")) ? [active.selectionStart, active.selectionEnd] : null;
    const typed = key && (active.dataset.money || active.dataset.count) && active.dataset.typed ? active.value : null;
    const wasInvalid = active?.getAttribute?.("aria-invalid") === "true";
    const oldText = caret ? active.value : "";
    const spot = key && $("main").contains(active) ? [...$("main").querySelectorAll("[data-k]")].indexOf(active) : -1;
    const sideways = document.querySelector(".matrix-wrap")?.scrollLeft || 0;
    online?.paint?.();
    $("nav").innerHTML = V.sidebar(ctx);
    $("tabbar").innerHTML = V.tabbar(ctx);
    $("year-pill-slot").innerHTML = R.yearPill(ctx.cal);
    setTimeout(checkRewards, 0);
    const draft = [...document.querySelectorAll("#date-form input")].map(input => [input.id, input.value]);
    const unreadable = [...document.querySelectorAll('[data-money][aria-invalid="true"]')].map(el => [el.id, el.value, $(`${el.id}-error`).textContent]);
    const performanceOpen = document.querySelector(".performance[open]");
    paintMain(V.tabs(ctx) + V[view](ctx));
    if (performanceOpen && document.querySelector(".performance")) document.querySelector(".performance").open = true;
    online?.media?.watchPhotos();
    Pet.sync(store.state);
    $("toy-room")?.refreshPet?.();
    if (!$("pet-panel").hidden && !petEditing) $("pet-panel").innerHTML = Pet.card(store.state, {floating: true});
    Tips.place(); // the page was rebuilt, so the tour finds what it points at again
    for (const [id, value, message] of unreadable) {
      const el = $(id);
      if (!el) continue;
      el.value = value;
      el.dataset.typed = "1";
      el.setAttribute("aria-invalid", "true");
      $(`${id}-error`).textContent = message;
    }
    for (const [id, value] of draft) if ($(id)) $(id).value = value;
    growNotes();
    const grid = document.querySelector(".matrix-wrap");
    if (grid) grid.scrollLeft = sideways;
    if (!key) return;
    const selector = k => document.querySelector(`[data-k="${CSS.escape(k)}"]`);
    let next = selector(key);
    if (next?.disabled) next = selector(key.replace(/^minus-/, "plus-")); // a counter that just reached zero
    if (!next && spot >= 0) {
      // What had focus is gone, so the nearest thing in its place takes over.
      const all = [...$("main").querySelectorAll("[data-k]")].filter(el => !el.disabled);
      next = all[Math.min(spot, all.length - 1)];
      (next || $("main")).focus({preventScroll: true});
      return;
    }
    if (!next) return;
    next.focus({preventScroll: true});
    if (typed !== null) {
      next.value = typed;
      next.dataset.typed = "1";
      next.setAttribute("aria-invalid", String(wasInvalid));
    }
    if (caret && typeof next.setSelectionRange === "function") {
      next.setSelectionRange(...(typed !== null ? caret : caret.map(at => movedCaret(at, oldText, next.value))));
    }
  }

  /* Photos aren't cached, so the ones on screen are moved across instead of fetched again. */
  function paintMain(html) {
    const main = $("main"), shown = new Map();
    for (const img of main.querySelectorAll("img[src]")) {
      if (img.complete && img.naturalWidth) shown.set(img.getAttribute("src"), img);
    }
    if (!shown.size) { main.innerHTML = html; return; }
    const draft = document.createElement("template"); // inert: nothing in it starts loading
    draft.innerHTML = html;
    const swaps = [];
    for (const img of draft.content.querySelectorAll("img[src]")) {
      const old = shown.get(img.getAttribute("src"));
      if (!old) continue;
      shown.delete(img.getAttribute("src"));
      img.removeAttribute("src");
      old.alt = img.alt;
      swaps.push([img, old]);
    }
    main.replaceChildren(draft.content);
    for (const [img, old] of swaps) img.replaceWith(old);
  }

  /* Notes are as tall as what is written in them. Browsers that can do this alone (field-sizing) are left to it. */
  const growsAlone = !!window.CSS?.supports?.("field-sizing", "content");
  function growNotes(list = document.querySelectorAll("#main textarea.notes")) {
    if (growsAlone) return;
    for (const el of list) {
      el.style.height = "auto";
      el.style.height = `${Math.min(520, el.scrollHeight + 2)}px`;
    }
  }

  function pageTitle() {
    if (view === "quarter") return `Q${period}`;
    if (view === "month") return C.MONTHS[Number(period) - 1];
    if (view === "week") return period === Week.sunday() ? "This week" : `Week of ${Week.add(period, -6)}`;
    return PAGES[view];
  }

  function route(event) {
    const hash = location.hash.slice(1), was = view;
    if (hash === "main") return;
    if (hash.startsWith("pair=")) {
      // A QR code scanned into an open tab. Reload only if it is needed to pair again.
      if (locked || (store.device !== "phone" && window.Pin?.device !== "phone")) { if (locked) location.reload(); else history.replaceState(null, "", location.pathname); return; }
      history.replaceState(null, "", `${location.pathname}${location.search}#journal`);
      store.request("/api/phone/session").then(info => {
        if (!info.scope) { location.hash = hash; location.reload(); }
      }).catch(() => {});
      route();
      return;
    }
    if (locked) return;
    if (/^q[1-4]$/.test(hash)) [view, period] = ["quarter", hash.slice(1)];
    else if (/^m(0[1-9]|1[0-2])$/.test(hash)) [view, period] = ["month", hash.slice(1)];
    else if (hash === "week" || /^w\d{4}-\d{2}-\d{2}$/.test(hash)) {
      const end = hash === "week" ? Week.sunday() : Week.sunday(hash.slice(1));
      [view, period] = ["week", Week.inYear(end, C.yearOf(store.state)) ? end : Week.sunday()];
    }
    else if (hash === "dates" || /^c\d{4}-\d{2}-\d{2}$/.test(hash)) {
      const year = C.yearOf(store.state), day = hash.slice(1);
      [view, period] = ["dates", Calendar.valid(day, year) ? day : Calendar.start(year)];
      if ($("date-day")) $("date-day").value = period; // render keeps what the form holds
    }
    else [view, period] = [Object.hasOwn(PAGES, hash) ? hash : "overview", String(C.yearOf(store.state))];
    filter = "all";
    closePetPanel();
    if (view === "achievements") Tips.did("achievements");
    setTimeout(() => Tips.tour(view), 500);
    setMenu(false);
    hideTip();
    amountBefore.clear(); // a new page starts from what is stored
    amountSeen.clear();
    document.title = `${pageTitle()} · Goalbook ${C.yearOf(store.state)}`;
    // Going from day to day stays put: no jump to the top, and the keyboard keeps its place.
    const sameCalendar = event && view === "dates" && was === "dates";
    if (event && !sameCalendar) document.activeElement?.blur();
    render();
    if (event && !sameCalendar) {
      scrollTo(0, 0);
      $("main").focus({preventScroll: true});
      // A check-in link lands on the check-in, which on a phone sits below all the habits.
      const target = jumpTo && document.querySelector(`.${jumpTo}`);
      jumpTo = null;
      if (target) {
        target.scrollIntoView({block: "start"});
        target.querySelector("input")?.focus({preventScroll: true});
      }
      $("main").animate?.([{opacity: .35}, {opacity: 1}], {duration: reduced.matches ? 0 : 220});
    }
  }

  function go(hash) {
    if (location.hash === `#${hash}`) render();
    else location.hash = hash;
  }

  function toast(text, undo = null) {
    if (locked) return; // the page these update has been cleared
    const el = $("toast"), host = [...document.querySelectorAll("dialog[open]")].pop() || document.body;
    // A modal lives in the browser's top layer, so the toast has to move inside it to be seen.
    if (el.parentNode !== host) host.appendChild(el);
    $("toast-text").textContent = text;
    // A live region outside an open dialog is inert, and a freshly moved one needs a moment.
    if ($("announcer").parentNode !== host) host.appendChild($("announcer"));
    $("announcer").textContent = "";
    setTimeout(() => { const live = $("announcer"); if (live) live.textContent = text; }, 120);
    $("toast-undo").hidden = !undo;
    toastUndo = undo;
    replaceUndo = false;
    el.classList.add("show");
    clearTimeout(toastTimer);
    const expire = () => {
      // Don't take Undo away from someone who is on it.
      if (document.activeElement === $("toast-undo")) toastTimer = setTimeout(expire, 4000);
      else hideToast();
    };
    toastTimer = setTimeout(expire, undo ? 20000 : 3800);
    // After a delete the focused control is gone, so Undo is the natural next stop.
    if (undo) setTimeout(() => {
      const at = document.activeElement;
      if (toastUndo !== undo || document.querySelector("dialog[open]")) return;
      if (!at?.matches("textarea, input:not([type=checkbox]), select")) $("toast-undo").focus({preventScroll: true});
    }, 60);
  }
  function hideToast() {
    const button = $("toast-undo");
    if (!button) return;
    if (document.activeElement === button) $("main").focus({preventScroll: true});
    $("toast").classList.remove("show");
    toastUndo = null;
  }

  function celebrate(origin, pieces = 24) {
    if (reduced.matches || !Element.prototype.animate) return;
    const colors = ["#12a594", "#ffc43d", "#d64f88", "#6673d9", "#f25f5c"];
    for (let i = 0; i < pieces; i++) {
      const bit = document.createElement("i");
      bit.className = "confetti";
      bit.style.left = `${origin.x}px`;
      bit.style.top = `${origin.y}px`;
      bit.style.background = colors[i % colors.length];
      document.body.appendChild(bit);
      const angle = Math.random() * Math.PI * 2, reach = 40 + Math.random() * pieces * 2.6;
      const dx = Math.cos(angle) * reach, dy = Math.sin(angle) * reach - 35;
      const motion = bit.animate([{transform: "translate(0,0)", opacity: 1},
        {transform: `translate(${dx}px,${dy}px) rotate(240deg)`, opacity: 1, offset: .6},
        {transform: `translate(${dx}px,${dy + 70}px) rotate(420deg)`, opacity: 0}],
      {duration: 800 + Math.random() * 500, easing: "cubic-bezier(.15,.7,.4,1)"});
      motion.onfinish = () => bit.remove();
    }
  }

  /* ---------- The companion ---------- */
  let petEditing = false;
  const petName = () => store.state.pet?.name || Pet.KINDS[store.state.pet?.kind]?.label || "Your pet";
  /* A task for the pet's Daily 3 was done today. Records it once; a new meal shows over the pet. */
  function petMark(task) {
    const s = store.state;
    if (!s?.pet?.kind || s.pet.days?.[Pet.today()]?.[task]) return;
    const before = Pet.ready(s);
    store.update(state => { state.pet.days ??= {}; (state.pet.days[Pet.today()] ??= {})[task] = true; });
    petEarned(before);
  }
  function petEarned(before) {
    if (!store.state?.pet?.kind || Pet.ready(store.state) <= before) return;
    Pet.sync(store.state);
    const box = Pet.spot();
    if (box && Pet.pref.get()) floatUp(`+1 ${Pet.KINDS[store.state.pet.kind].food}`, box.x + box.width / 2, box.y);
  }
  function floatUp(text, x, y) {
    if (reduced.matches || !Element.prototype.animate) return;
    const bit = document.createElement("span");
    bit.className = "pet-heart";
    bit.textContent = text;
    bit.style.left = `${x - 14}px`;
    bit.style.top = `${y - 10}px`;
    document.body.appendChild(bit);
    bit.animate([{transform: "translateY(0)", opacity: 1}, {transform: "translateY(-46px)", opacity: 0}], {duration: 1300, easing: "ease-out"}).onfinish = () => bit.remove();
  }
  function openPetPanel(editing = false) {
    petEditing = editing;
    const panel = $("pet-panel");
    panel.innerHTML = editing ? Pet.adopt(store.state.pet?.kind ? store.state.pet : null) : Pet.card(store.state, {floating: true});
    panel.hidden = false;
    panel.querySelector(editing ? "#pet-name" : "[data-pet-feed]:not(:disabled), [data-pet-close]")?.focus();
  }
  function closePetPanel() {
    $("pet-panel").hidden = true;
    petEditing = false;
  }
  function feedPet(source) {
    const s = store.state;
    if (!s.pet?.kind || !Pet.ready(s)) return;
    store.update(state => { state.pet.days ??= {}; const d = state.pet.days[Pet.today()] ??= {}; d.fed = Math.min(3, (d.fed || 0) + 1); });
    Pet.eat(Pet.KINDS[s.pet.kind].food);
    R.Sound.munch();
    const box = Pet.spot();
    if (box) for (let i = 0; i < 3; i++) setTimeout(() => floatUp("♥", box.x + 30 + i * 18, box.y + 10), 700 + i * 250);
    render();
    if (Pet.fed(store.state) >= 3) {
      setTimeout(() => { R.Sound.month(); toast(`${petName()} is full and happy. See you tomorrow!`); }, 2200);
      const b = source.getBoundingClientRect();
      celebrate({x: b.x + b.width / 2, y: b.y}, 50);
    }
  }
  document.addEventListener("click", event => {
    if (!store.state || locked) return;
    if (event.target.closest("#pet-invite")) {
      R.Sound.voice("dog");
      openPetPanel(true);
    } else if (event.target.closest("#pet")) {
      R.Sound.voice(store.state.pet?.kind);
      Pet.cheer();
      if ($("pet-panel").hidden) openPetPanel(); else closePetPanel();
    } else if (!$("pet-panel").hidden && !event.target.closest("#pet-panel")) closePetPanel();
  });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !$("pet-panel").hidden) { closePetPanel(); $("pet")?.focus(); } });
  // Settings closes like a menu: click anywhere else, or press Esc.
  document.addEventListener("click", event => { if ($("settings").open && !event.target.closest("#settings")) $("settings").open = false; });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && $("settings").open) { $("settings").open = false; $("settings").querySelector("summary").focus(); }
  });

  /* ---------- The week: daily habits, top 3, Sunday check-in ---------- */
  function weekUpdate(end, change) {
    store.update(state => {
      state.weeks ??= {};
      change(state.weeks[end] ??= {});
    });
  }
  $("next-form").addEventListener("submit", event => {
    event.preventDefault();
    const end = Week.sunday(), text = $("next-text").value.trim();
    const slot = [1, 2, 3].find(n => !String(store.state.weeks?.[end]?.[`top${n}`] || "").trim());
    if (!text) return toast("Enter an action for this week.");
    if (!slot) return toast("Your three priorities are full. Edit them in Planner first.");
    weekUpdate(end, w => { w[`top${slot}`] = text; w[`done${slot}`] = false; });
    $("next-dialog").close();
    go("week");
    toast("Priority added to this week");
  });
  function addDaily(text) {
    text = String(text || "").trim().slice(0, 120);
    if (!text) { toast("Type a habit first."); return; }
    const list = Week.habits(store.state);
    if (list.some(h => h.text.toLowerCase() === text.toLowerCase())) { toast("You already have that one."); return; }
    if (list.length >= 30) { toast("That's the most daily habits Goalbook keeps. Remove one first."); return; }
    store.update(state => {
      state.daily ??= {habits: [], days: {}};
      state.daily.habits.push({id: crypto.randomUUID(), text});
    });
    render();
    toast(`Added “${text}”. Tick it each day to build a streak.`);
  }
  function removeDaily(id) {
    const habit = Week.habits(store.state).find(h => h.id === id);
    if (!habit) return;
    const at = store.state.daily.habits.indexOf(habit);
    store.update(state => { state.daily.habits = state.daily.habits.filter(h => h.id !== id); });
    render();
    // Its ticks stay in the log, so Undo brings the streak back too.
    toast(`Removed “${habit.text}”.`, () => {
      store.update(state => { state.daily ??= {habits: [], days: {}}; if (!state.daily.habits.some(h => h.id === id)) state.daily.habits.splice(at, 0, habit); });
      render();
    });
  }
  function tickDaily(id, day, source) {
    const on = store.state.daily?.days?.[day]?.[id] === true, mealsBefore = Pet.ready(store.state);
    store.update(state => {
      state.daily ??= {habits: [], days: {}};
      state.daily.days ??= {};
      const ticks = state.daily.days[day] ??= {};
      if (on) delete ticks[id]; else ticks[id] = true;
      if (!Object.keys(ticks).length) delete state.daily.days[day];
    });
    render();
    if (on) { R.Sound.untick(); return; }
    petEarned(mealsBefore);
    const run = Week.streak(store.state, id);
    const box = source.getBoundingClientRect(), origin = {x: box.x + box.width / 2, y: box.y + box.height / 2};
    const habits = Week.habits(store.state), all = habits.every(h => store.state.daily.days?.[day]?.[h.id]);
    if (all && habits.length > 1) { R.Sound.month(); celebrate(origin, 60); toast(`Every daily habit done ${day === Pet.today() ? "today" : "that day"}. Nice!`); }
    else { R.Sound.check(); celebrate(origin, 14); }
    if ([3, 7, 14, 21, 30, 50, 100, 200, 365].includes(run)) toast(`🔥 ${run}-day streak! Keep it going.`);
  }
  function finishWeek(end, source) {
    const was = !!store.state.weeks?.[end]?.checked;
    weekUpdate(end, w => { w.checked = !was; });
    render();
    if (was) return;
    const box = source.getBoundingClientRect();
    R.Sound.month();
    celebrate({x: box.x + box.width / 2, y: box.y}, 90);
    const n = Week.checkIns(store.state).length;
    toast(n === 1 ? "First weekly check-in done. See you next Sunday!" : `Check-in done. That's ${n} weeks reflected on.`);
  }
  document.addEventListener("submit", event => {
    if (event.target.matches("[data-pet-form]")) {
      event.preventDefault();
      const form = event.target, kind = form.querySelector("input[name=pet-kind]:checked")?.value || "dog";
      const name = (form.querySelector("#pet-name").value.trim() || Pet.KINDS[kind].names[0]).slice(0, 30);
      const fresh = !store.state.pet?.kind;
      store.update(state => {
        state.pet = {...(state.pet || {}), kind, name};
        state.pet.adopted ??= Pet.today();
        state.pet.days ??= {};
        if (!Pet.pref.get()) Pet.pref.set(true);
      });
      applyPet();
      closePetPanel();
      render();
      R.Sound.voice(kind);
      toast(fresh ? `Say hi to ${name}! Do today's 3 tasks to earn its meals.` : `Saved. Meet ${name}.`);
      return;
    }
    if (!event.target.matches("[data-daily-form]")) return;
    event.preventDefault();
    const input = event.target.querySelector("input");
    addDaily(input.value);
    const again = $("daily-new");
    if (again) { again.value = ""; again.focus(); }
  });

  /* Badges and levels earned since this browser last looked: a medal pops up, with a fanfare. */
  const pops = [];
  let popTimer = null;
  function checkRewards() {
    if (locked || !store.state) return;
    const {badges, level} = R.fresh(store.state, calendar(), (() => { try { return localStorage; } catch { return null; } })());
    for (const b of badges) pops.push({kind: "badge", b});
    if (level) pops.push({kind: "level", level});
    if (!popTimer && pops.length) showPop();
  }
  function showPop() {
    const el = $("badge-pop"), next = pops.shift();
    if (!next || locked) { el.hidden = true; el.classList.remove("show"); popTimer = null; return; }
    const host = [...document.querySelectorAll("dialog[open]")].pop() || document.body;
    if (el.parentNode !== host) host.appendChild(el);
    if (next.kind === "badge") {
      const b = next.b;
      el.innerHTML = `${R.medal(b, true)}<div><small>Badge unlocked!</small><b>${C.esc(b.name)}</b><span>${C.esc(b.text)}</span></div><a class="link" href="#achievements">See all</a>`;
      el.className = `badge-pop tier-${b.tier}`;
      R.Sound.badge();
    } else {
      const l = next.level;
      el.innerHTML = `${R.medal({glyph: "crown", tier: "gold"}, true)}<div><small>Level up!</small><b>Level ${l.level}: ${C.esc(l.title)}</b><span>${C.number(l.xp)} XP and counting</span></div><a class="link" href="#achievements">See all</a>`;
      el.className = "badge-pop tier-gold";
      R.Sound.level();
    }
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add("show"));
    const box = el.getBoundingClientRect();
    celebrate({x: box.x + 36, y: box.y + box.height / 2}, 60);
    popTimer = setTimeout(() => {
      el.classList.remove("show");
      popTimer = setTimeout(showPop, 350);
    }, 4200);
  }

  function changeGoal(id, change, source, kind = "check") {
    const goal = find(id);
    if (!goal) return;
    const wasDone = goal.done, before = C.tracker(goal, store.state)?.value;
    const box = source.getBoundingClientRect(), origin = {x: box.x + box.width / 2, y: box.y + box.height / 2};
    store.update(state => {
      change(goal);
      if (goal.done !== wasDone) C.syncLinked(goal, state);
    });
    render();
    if (wasDone || !goal.done) {
      if (wasDone && !goal.done) R.Sound.untick();
      else if (kind === "step") R.Sound.step((C.tracker(goal, store.state)?.value ?? 0) >= (before ?? 0));
      return;
    }
    petMark("goal");
    const monthly = goal.scope === "month" || goal.scope === "habit";
    if (monthly && V.inMonth(store.state, Number(goal.period)).every(g => g.done)) {
      R.Sound.month();
      celebrate(origin, 90);
      toast(`${C.MONTHS[Number(goal.period) - 1]} is complete. Its island has a gold flag!`);
    } else {
      R.Sound.check();
      celebrate(origin);
      if (goal.ticked?.length) toast(`One goal, ${goal.ticked.length + 1} check marks. Linked goals completed too.`);
    }
  }

  function defaultPeriod(scope) {
    const cal = calendar();
    if (scope === "annual") return String(cal.year);
    if (scope === "quarter") return view === "quarter" ? period : String(cal.quarter);
    return view === "month" ? period : C.mkey(cal.month);
  }

  function fillPeriods(scope, selected) {
    const options = scope === "annual" ? [[String(C.yearOf(store.state)), `All of ${C.yearOf(store.state)}`]]
      : scope === "quarter" ? C.SPANS.map((span, i) => [String(i + 1), `Q${i + 1}, ${span}`])
      : C.MONTHS.map((name, i) => [C.mkey(i + 1), name]);
    $("goal-period").innerHTML = options.map(([value, label]) => `<option value="${value}">${C.esc(label)}</option>`).join("");
    $("goal-period").value = selected;
    $("repeat-row").hidden = !!editing || scope !== "habit";
    $("series-row").hidden = !editing || scope !== "habit" || find(editing)?.scope !== "habit";
  }

  function formValues() {
    return {text: $("goal-text").value.trim(), scope: $("goal-scope").value, period: $("goal-period").value,
      category: picked("goal-category"), target: $("goal-target").value, unit: picked("goal-unit")};
  }

  /* A dropdown whose last choice opens a box for one of your own. */
  const OWN = "\u0000own";
  function fillPick(id, kind, value) {
    const list = C.choices(kind, store.state, value), extra = kind === "unit" ? '<option value="">Nothing, just a number</option>' : "";
    $(id).innerHTML = `${extra}${list.map(x => `<option value="${C.esc(x)}">${C.esc(x)}</option>`).join("")}<option value="own">${kind === "unit" ? "+ Something else…" : "+ Add a category…"}</option>`;
    $(id).lastElementChild.value = OWN; // can't clash with anything typed
    $(id).value = value;
    $(`${id}-new`).value = "";
    showOwn(id, false);
  }
  function showOwn(id, on) {
    $(id).hidden = on;
    $(`${id}-own`).hidden = !on;
  }
  function picked(id) {
    if ($(id).value !== OWN) return $(id).value;
    const own = $(`${id}-new`).value.trim().replace(/\s+/g, " ");
    // Typed again in other capitals is still the same one.
    return [...$(id).options].find(o => o.value !== OWN && o.value.toLowerCase() === own.toLowerCase())?.value ?? own;
  }
  for (const id of ["goal-category", "goal-unit"]) {
    let before = "";
    $(id).addEventListener("focus", () => { before = $(id).value; });
    $(id).addEventListener("change", () => {
      if ($(id).value !== OWN) { before = $(id).value; return; }
      showOwn(id, true);
      $(`${id}-new`).focus();
    });
    document.querySelector(`[data-own-back="${id}"]`).addEventListener("click", () => {
      showOwn(id, false);
      $(id).value = before === OWN ? "" : before;
      if ($(id).selectedIndex < 0) $(id).selectedIndex = 0;
      $(id).focus();
    });
  }
  // Only annual goals are grouped by category, so only they ask for one.
  const showCategory = () => { $("goal-category-row").hidden = $("goal-scope").value !== "annual"; };
  const series = goal => $("goal-series").checked && !$("series-row").hidden
    ? store.state.goals.filter(g => g.scope === "habit" && (g.text === goal.text || g.text === editStart?.original.text)) : [goal];

  const defaultCategory = scope => ({annual: "Personal", quarter: "Milestone", month: "Action", habit: "Habit"}[scope]);

  function openGoal(id = null, requested = null) {
    editing = id;
    const goal = id ? find(id) : null;
    const scope = goal?.scope || requested || ({quarter: "quarter", month: "month", habits: "habit"}[view] || "annual");
    const t = goal ? C.tracker(goal) : null;
    $("goal-title").textContent = goal ? "Edit goal" : "New goal";
    $("goal-text").value = goal?.text || "";
    $("goal-scope").value = scope;
    $("goal-scope").dataset.previous = scope;
    fillPeriods(scope, goal?.period || defaultPeriod(scope));
    fillPick("goal-category", "category", goal?.category || defaultCategory(scope));
    showCategory();
    $("goal-target").value = t ? C.number(t.target) : "";
    $("goal-target").removeAttribute("aria-invalid");
    fillPick("goal-unit", "unit", t?.unit ?? "");
    $("goal-tracking").open = !!t;
    showTarget();
    $("goal-repeat").checked = false;
    $("goal-series").checked = false;
    editStart = goal ? {...formValues(), original: {text: goal.text}} : null;
    $("delete-goal").hidden = !goal;
    hideToast();
    $("goal-dialog").showModal();
    $("goal-text").focus();
  }

  function showTarget() {
    const suggestion = $("goal-suggestion");
    const raw = $("goal-target").value.trim();
    const match = $("goal-text").value.match(/(?:^|\s)([1-9]\d{0,5})\s+(books|pages|hours|km|workouts|days|trips|times)\b/i);
    suggestion.hidden = !!editing || !!raw || !match;
    if (!suggestion.hidden) {
      suggestion.textContent = `Track ${match[1]} ${match[2].toLowerCase()}`;
      suggestion.onclick = () => {
        $("goal-target").value = match[1];
        fillPick("goal-unit", "unit", match[2].toLowerCase());
        $("goal-tracking").open = true;
        showTarget();
        $("goal-target").focus();
      };
    }
    const original = editing && find(editing);
    const count = original ? C.tracker(original, store.state)?.value : 0;
    $("goal-preview").textContent = raw ? `${C.number(count || 0)} of ${raw} ${picked("goal-unit")}` : "Set a target to count small steps toward this goal.";
  }
  $("goal-form").addEventListener("input", showTarget);
  $("goal-form").addEventListener("change", showTarget);
  $("goal-scope").addEventListener("change", event => {
    const select = event.target;
    fillPeriods(select.value, defaultPeriod(select.value));
    if (picked("goal-category") === defaultCategory(select.dataset.previous)) fillPick("goal-category", "category", defaultCategory(select.value));
    showCategory();
    select.dataset.previous = select.value;
  });
  // A goal is one line of thought, so Enter saves it. Shift and Enter starts a new line.
  $("goal-text").addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    $("goal-form").requestSubmit();
  });
  $("goal-target").addEventListener("input", () => $("goal-target").removeAttribute("aria-invalid"));

  $("goal-form").addEventListener("submit", event => {
    event.preventDefault();
    const text = $("goal-text").value.trim();
    if (!text) { toast("Write the goal first."); return; }
    const scope = $("goal-scope").value, when = $("goal-period").value;
    if (scope === "annual" && !picked("goal-category")) { toast("Name the new category, or go back to the list."); $("goal-category-new").focus(); return; }
    const category = picked("goal-category") || defaultCategory(scope);
    const {value: target, error: unreadable} = C.parseAmount($("goal-target").value);
    if (unreadable || (target !== null && !(target >= .01 && target <= 1e6))) {
      toast(unreadable ? "Count toward a number, like 12 or 10,000." : "Count toward something between 0.01 and 1,000,000.");
      $("goal-tracking").open = true;
      $("goal-target").setAttribute("aria-invalid", "true");
      $("goal-target").focus();
      return;
    }
    const unit = picked("goal-unit");
    const goal = editing ? find(editing) : null;
    if (editing && !goal) { $("goal-dialog").close(); toast("That goal was deleted in another tab."); return; }

    if (goal) {
      // Only what was changed in the dialog, so edits made elsewhere meanwhile survive.
      const now = formValues(), changed = key => now[key] !== editStart[key];
      const everyone = series(goal);
      store.update(() => {
        for (const g of everyone) {
          const before = C.tracker(g), preset = C.presetFor(g), wasFund = C.isFundGoal(g), counted = g.progress || 0, wasDone = g.done;
          if (changed("text")) g.text = text;
          if (changed("category")) g.category = category;
          if (g === goal && (changed("scope") || changed("period"))) {
            // A milestone that adds up into an annual goal keeps doing so where it moves to.
            if (before?.unit && g.scope !== scope && scope !== "annual" && store.state.goals.some(a => {
              const total = a.scope === "annual" ? C.tracker(a, store.state) : null;
              return total?.linked === g.scope && total.unit.toLowerCase() === before.unit.toLowerCase();
            })) g.counts = true;
            Object.assign(g, {scope, period: when});
          }
          if (changed("target")) g.target = target;
          if (changed("unit")) g.unit = unit;
          if (changed("text")) {
            // Rewording must not silently switch off a counter, roll-up or meter.
            if (preset?.linked) g.rollup = preset.linked;
            // Kept through rewording, but never stuck off: without the flag the wording decides.
            if (wasFund && /emergency|fund|saving|buffer|rainy/i.test(text)) g.fund = true;
            else delete g.fund;
            if (before && !changed("target")) g.target = before.target;
            if (before && !changed("unit")) g.unit = before.unit;
          }
          if (before && !before.linked && changed("target") && target) {
            if (wasDone && !counted && target > before.target) g.progress = before.target;
            if (wasDone && target > Math.max(counted, g.progress || 0)) g.done = false;
            if (!wasDone && !g.unticked && counted && counted >= target) g.done = true;
          }
          if (g.done !== wasDone) C.syncLinked(g, store.state);
        }
      });
    } else {
      const months = scope === "habit" && $("goal-repeat").checked
        ? Array.from({length: 13 - Number(when)}, (_, i) => C.mkey(Number(when) + i)) : [when];
      if (store.state.goals.length + months.length > 3000) { toast("Goalbook holds up to 3,000 goals. Delete some first."); return; }
      store.update(state => months.forEach(p => state.goals.push(
        {id: crypto.randomUUID(), scope, period: p, category, text, done: false, ...(target ? {target, unit} : {})})));
    }
    $("goal-dialog").close();
    const visible = (goal && view === "overview") || (view === "habits" && scope === "habit");
    if (visible) render(); else go(V.route({scope, period: when}));
    toast(goal ? "Goal updated" : "Goal added");
  });

  $("delete-goal").addEventListener("click", () => {
    const goal = find(editing);
    const gone = goal ? series(goal).map(g => ({goal: g, index: store.state.goals.indexOf(g)})) : [];
    $("goal-dialog").close();
    if (!gone.length) return;
    const ids = new Set(gone.map(x => x.goal.id));
    store.update(state => { state.goals = state.goals.filter(g => !ids.has(g.id)); });
    render();
    toast(gone.length > 1 ? `Habit deleted from ${C.plural(gone.length, "month")}` : "Goal deleted", () => {
      store.update(state => {
        for (const {goal: back, index} of gone) if (!state.goals.some(g => g.id === back.id)) state.goals.splice(index, 0, back);
      });
      render();
    });
  });

  const SNAPSHOT = {daily: "Start of day", upgrade: "Before an update", replace: "Before a restore",
    session: "Before a phone's edits", phone: "Before a phone removed something"};

  async function showRemovedPhotos() {
    try {
      const {count, bytes} = await store.request("/api/photos/removed");
      $("purge-box").hidden = !count;
      $("purge-text").textContent = `${C.plural(count, "removed file")} (${(bytes / 1e6).toFixed(1)} MB) still on this computer: photos and videos you removed or replaced.`;
    } catch { $("purge-box").hidden = true; }
  }

  function confirmAction({title, text, yes}, action) {
    if (locked) return; // a dialog would sit over the lock screen
    pendingImport = action;
    $("confirm-title").textContent = title;
    $("confirm-text").textContent = text;
    $("confirm-yes").textContent = yes;
    $("confirm-dialog").showModal();
  }

  $("purge-photos").addEventListener("click", () => confirmAction({title: "Delete removed photos and videos?", yes: "Delete for good",
    text: "This can't be undone. Restoring an older snapshot won't bring them back."}, async () => {
    // Whatever an unsaved draft still uses is kept.
    const keep = new Set();
    const add = plan => { for (const list of Object.values(plan?.photos || {})) for (const photo of list) keep.add(photo.id); };
    add(store.state);
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith("goalbook-draft:")) add(JSON.parse(localStorage.getItem(key))?.state);
    } catch (error) { console.warn("Could not read drafts", error); }
    const {deleted} = await store.request("/api/photos/purge", {keep: [...keep]});
    $("confirm-dialog").close();
    await showRemovedPhotos();
    toast(`${C.plural(deleted, "file")} deleted for good`);
  }));

  async function openBackup() {
    setMenu(false);
    hideToast();
    $("backup-dialog").showModal();
    $("purge-box").hidden = true;
    if (online) {
      $("backup-location").textContent = "Current plan · " + online.label;
      $("goals-only").checked = true;
      return;
    }
    const list = $("snapshots");
    list.innerHTML = "<li>Loading…</li>";
    showRemovedPhotos();
    try {
      const {backups} = await store.request("/api/backups");
      const format = new Intl.DateTimeFormat(undefined, {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});
      list.innerHTML = backups.map(b => `<li><span><b>${SNAPSHOT[b.name.split("-")[0]] || "Snapshot"}</b>${C.esc(format.format(new Date(b.saved * 1000)))}</span><button class="button" type="button" data-restore="${C.esc(b.name)}">Restore</button></li>`).join("") || "<li>Your first snapshot appears after your first change.</li>";
    } catch {
      list.innerHTML = "<li>Snapshots are unavailable while Goalbook is not running.</li>";
    }
  }

  function askReplace(next, source) {
    if (next?.version !== 1 || !Array.isArray(next.goals)) throw new Error("this is not a Goalbook backup");
    const year = C.yearOf(next);
    if (store.year && year !== store.year) {
      throw new Error(store.years.includes(year) ? `that is a ${year} backup, so switch to ${year} first` : `that is a ${year} backup, and ${year} hasn't been started here yet`);
    }
    const fine = next.goals.filter(g => g?.done === true).length;
    const goalsOnly = online && $("goals-only").checked;
    const target = goalsOnly ? "goals" : "plan";
    const revision = online ? store.revision : undefined;
    const warning = online
      ? `This replaces your 2027 ${target} in ${online.label}. ${goalsOnly ? "All other plan data stays as it is. " : ""}Your browser will download a private copy of the current plan first.`
      : `It will replace your ${year} plan, and a snapshot of the current one is saved first.` +
        (Object.values(next.photos || {}).some(list => list?.length) ? " This kind of file lists photos but doesn't contain them, so photos not already on this computer will be missing." : "");
    confirmAction({title: `Replace your ${target}?`, yes: `Replace ${target}`,
      text: `${source} has ${C.plural(next.goals.length, "goal")} with ${fine} completed. ${warning}`},
    async () => {
      if (online) {
        if (store.unsettled || store.revision !== revision) throw new Error("Your plan changed. Wait for it to save and try again.");
        exportJSON("before-import");
      }
      const previous = await store.replace(next, revision);
      const restoredRevision = online ? store.revision : undefined;
      if (recovering) { location.reload(); return; }
      $("confirm-dialog").close();
      $("backup-dialog").close();
      if (online) render();
      toast(online ? "Restored and saved in " + online.label : "Plan restored", async () => {
        try { await store.replace(previous, restoredRevision); toast("Back to how it was"); }
        catch (error) { toast(`Undo failed: ${error.message}. ${online ? "Use your downloaded backup." : "Use the newest snapshot instead."}`); }
      });
      replaceUndo = true;
    });
  }

  function askRestore({token, years, photos, missing, videos = 0, damagedVideos = 0}, source) {
    confirmAction({title: "Restore this backup?", yes: years.length > 1 ? `Restore ${years.length} years` : "Restore",
      text: `${source} holds ${years.map(y => `${y.year} (${C.plural(y.goals, "goal")}, ${y.done} completed)`).join(", ")} with ${C.plural(photos, "photo")} and ${C.plural(videos, "video")}. ` +
        (damagedVideos ? `${C.plural(damagedVideos, "video")} in it ${damagedVideos === 1 ? "is" : "are"} damaged and will be skipped. ` : "") +
        (missing ? `${C.plural(missing, "photo")} it lists ${missing === 1 ? "is" : "are"} missing or damaged and can't be restored. ` : "") +
        "It replaces those years here. A snapshot of each is saved first."},
    async () => {
      if (!recovering) {
        for (let i = 0; i < 50 && (store.unsettled || store.busy); i++) {
          await store.save();
          await new Promise(done => setTimeout(done, 100));
        }
        if (store.unsettled) throw new Error("your latest changes are not saved yet");
      }
      await store.request("/api/restore", {token}, 3600000);
      if (recovering) { location.reload(); return; }
      await store.reload();
      $("confirm-dialog").close();
      $("backup-dialog").close();
      toast("Backup restored. The previous version is under Backup and restore, Before a restore.");
    });
  }

  $("confirm-yes").addEventListener("click", async event => {
    const button = event.currentTarget;
    if (!pendingImport) return;
    button.disabled = true;
    const dialog = $("confirm-dialog"), cancel = dialog.querySelector("[data-close]");
    cancel.disabled = true;
    dialog.oncancel = e => e.preventDefault();
    try {
      await pendingImport();
      pendingImport = null;
    } catch (error) {
      $("confirm-dialog").close();
      toast(`That didn't work: ${error.message}`);
    } finally {
      button.disabled = cancel.disabled = false;
      dialog.oncancel = null;
    }
  });

  $("import-button").addEventListener("click", () => $("import-data").click());
  $("import-data").addEventListener("change", async event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (online && !/\.json$/i.test(file.name)) throw new Error("Choose a .json backup. Open archives on desktop.");
      if (/\.(zip|goalbook)$/i.test(file.name) || (!online && file.type === "application/zip")) {
        toast("Checking the backup…");
        askRestore(await store.upload("/api/unpack", file, "application/zip"), `“${file.name}”`);
        return;
      }
      if (file.size > 8000000) throw new Error("the file is too large");
      let data;
      try {
        data = JSON.parse((await file.text()).replace(/^\uFEFF/, ""), (key, value) => {
          if (["__proto__", "prototype", "constructor"].includes(key)) throw new Error("Invalid backup key.");
          return value;
        });
      } catch { throw new Error("Choose a valid JSON backup."); }
      const plan = online ? online.restorePlan(data, store.state, $("goals-only").checked) : data?.state || data;
      askReplace(plan, `“${file.name}”`);
    } catch (error) { toast(`Import failed: ${error.message}`); }
  });

  function download(blob, name) {
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function exportJSON(label) {
    const file = new Blob([JSON.stringify(store.state, null, 2)], {type: "application/json"});
    download(file, `Goalbook-${store.year}-${label}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  }

  $("export-data").addEventListener("click", async () => {
    try {
      if (online) return exportJSON("backup");
      // The server packs what is on disk, so pending edits have to land first.
      for (let i = 0; i < 50 && (store.unsettled || store.busy); i++) {
        await store.save();
        await new Promise(done => setTimeout(done, 100));
      }
      if (store.unsettled) throw new Error("your latest changes are not saved yet");
      const {years, missing, ticket} = await store.request("/api/export/check", undefined, 120000);
      const link = document.createElement("a");
      link.href = store.url(ticket ? `/api/export?ticket=${ticket}` : "/api/export");
      link.download = "";
      link.click(); // the browser streams it to disk, however large
      toast(missing ? `Exported, but ${C.plural(missing, "photo")} ${missing === 1 ? "is" : "are"} missing or damaged on this computer and not in the file`
        : `Exporting ${years.length > 1 ? `${years.length} years` : years[0]} with your photos and videos`);
    } catch (error) { toast(`Export failed: ${error.message}`); }
  });

  function searchFor(query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean), hit = text => words.every(w => text.toLowerCase().includes(w));
    const pages = [...Object.entries(PAGES),
      ...C.QUARTERS.map((name, i) => [`q${i + 1}`, `Q${i + 1}: ${name}`]),
      ...C.MONTHS.map((name, i) => [`m${C.mkey(i + 1)}`, `${name}: ${C.THEMES[i]}`])]
      .filter(([, name]) => hit(name)).slice(0, words.length ? 5 : 12).map(([hash, name]) => ({hash, name, meta: "Page"}));
    const goals = words.length ? store.state.goals.filter(g => hit(`${g.text} ${g.category}`)).slice(0, 40)
      .map(g => ({hash: V.route(g), name: g.text, meta: V.where(g), id: g.id})) : [];
    const dates = words.length ? Memories.sorted(store.state.events || []).filter(e => hit(e.title)).slice(0, 10)
      .map(e => ({hash: `c${e.date}`, name: e.title, meta: new Date(`${e.date}T12:00`).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"})})) : [];
    const results = [...pages, ...dates, ...goals];
    $("search-results").innerHTML = results.map((r, i) => `<div class="result" role="option" id="result-${i}" aria-selected="${i === 0}" data-hash="${r.hash}" ${r.id ? `data-result="${C.esc(r.id)}"` : ""}><span>${C.esc(r.name)}</span><small>${C.esc(r.meta)}</small></div>`).join("");
    $("search-empty").hidden = results.length > 0;
    $("search-input").setAttribute("aria-activedescendant", results.length ? "result-0" : "");
  }

  function openSearch() {
    Tips.did("search");
    if (locked || !store.state || document.querySelector("dialog[open]")) return;
    setMenu(false);
    $("search-input").value = "";
    searchFor("");
    $("search-dialog").showModal();
    $("search-input").focus();
  }

  function chooseResult(option) {
    $("search-dialog").close();
    filter = "all"; // a filter must not hide what was searched for
    go(option.dataset.hash);
    if (!option.dataset.result) return;
    // hashchange renders asynchronously, so look for the row a moment later.
    setTimeout(() => {
      const el = document.querySelector(`.goal[data-goal="${CSS.escape(option.dataset.result)}"]`);
      if (!el) return;
      el.scrollIntoView({block: "center"});
      el.classList.add("found");
      el.querySelector(".check").focus({preventScroll: true});
    }, 60);
  }

  $("search-input").addEventListener("input", event => searchFor(event.target.value));
  $("search-input").addEventListener("keydown", event => {
    const options = [...$("search-results").children];
    if (!options.length || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
    event.preventDefault();
    const current = options.findIndex(o => o.getAttribute("aria-selected") === "true");
    if (event.key === "Enter") { chooseResult(options[current]); return; }
    const next = (current + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
    options.forEach((o, i) => o.setAttribute("aria-selected", String(i === next)));
    options[next].scrollIntoView({block: "nearest"});
    event.target.setAttribute("aria-activedescendant", options[next].id);
  });

  function setMenu(open) {
    if (locked) return; // the page these update has been cleared
    document.body.classList.toggle("menu-open", open);
    $("sidebar").inert = phone.matches && !open;
    document.querySelector(".workspace").inert = phone.matches && open;
  }
  function openMenu() {
    setMenu(true);
    $("sidebar").querySelector("a").focus();
  }

  function showTip(target, x, y) {
    if (locked) return;
    const tip = $("tip");
    tip.textContent = target.dataset.tip;
    tip.classList.add("show");
    const box = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(x + 12, innerWidth - box.width - 8))}px`;
    tip.style.top = `${y - box.height - 12 < 8 ? y + 18 : y - box.height - 12}px`;
  }
  function hideTip() { if (!locked) $("tip").classList.remove("show"); }
  document.addEventListener("pointermove", event => {
    const target = event.target.closest?.("[data-tip]");
    if (target && !(hidden && target.closest(".chart"))) showTip(target, event.clientX, event.clientY); else hideTip();
  });
  addEventListener("scroll", hideTip, {passive: true});

  document.addEventListener("click", event => {
    if (event.target.closest("#skip-link")) { event.preventDefault(); $("main").focus(); return; }
    const option = event.target.closest(".result");
    if (option) { chooseResult(option); return; }
    if (event.target.closest("[data-menu-close]")) { setMenu(false); return; }
    const link = event.target.closest("a[href^='#']");
    if (link) {
      if (!toastUndo) hideToast();
      jumpTo = link.getAttribute("href") === location.hash ? null : link.dataset.jump || null;
      if (link.getAttribute("href") === location.hash) {
        setMenu(false);
        if (link.dataset.jump === "checkin") $("sunday")?.scrollIntoView({block:"start"});
        else scrollTo(0, 0);
      }
      return;
    }
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const d = button.dataset;
    if (d.close !== undefined) { button.closest("dialog").close(); return; }
    if (!store.state) return;
    if (button.id === "toast-undo") { const undo = toastUndo; hideToast(); undo?.(); }
    else if (button.id === "add-goal") openGoal();
    else if (button.id === "search-button") openSearch();
    else if (button.id === "save-status") online ? online.account() : toast(button.title);
    else if (button.id === "tips-button") {
      Tips.turn(!Tips.enabled());
      applyTips();
      render();
      toast(Tips.enabled() ? "Tips are back on, from the start" : "Tips are off. Switch them on again any time.");
      if (Tips.enabled()) setTimeout(() => Tips.tour(view), 600);
    }
    else if (d.daily && d.day) tickDaily(d.daily, d.day, button);
    else if (d.dailyRemove) removeDaily(d.dailyRemove);
    else if (d.dailySuggest) addDaily(d.dailySuggest);
    else if (d.weekRating) {
      const n = Number(d.weekRating);
      weekUpdate(d.week, w => { w.rating = w.rating === n ? null : n; });
      R.Sound.step(true);
      render();
    }
    else if (d.weekCheck) finishWeek(d.weekCheck, button);
    else if (d.play !== undefined) {
      const kind = button.form?.querySelector("[name=pet-kind]:checked")?.value || store.state.pet?.kind || "dog";
      const label = button.textContent;
      button.disabled = true;
      button.textContent = "Opening…";
      import("./play.js").then(({open}) => {
        if (!locked && button.getClientRects().length) open(kind, () => store.state, feedPet, button.form);
      }).catch(() => toast("The playroom couldn't open. Reload and try again."))
        .finally(() => { button.disabled = false; button.textContent = label; });
    }
    else if (d.petFeed !== undefined) feedPet(button);
    else if (d.petChange !== undefined) openPetPanel(true);
    else if (d.petCancel !== undefined || d.petClose !== undefined) { closePetPanel(); render(); }
    else if (button.id === "pet-button") {
      Pet.pref.set(!Pet.pref.get());
      applyPet();
      if (!Pet.pref.get()) closePetPanel();
      render();
      toast(Pet.pref.get() ? "Your pet is back." : "Pet hidden. It still eats when you switch it back on.");
    }
    else if (d.hintStartClose !== undefined) { Tips.closeStart(); render(); }
    else if (button.id === "backup-button") openBackup();
    else if (button.id === "privacy-button") {
      hidden = !hidden;
      pref.set("hidden", hidden ? "1" : "0");
      applyPrivacy();
      render();
    }
    else if (button.id === "sound-button" || d.soundToggle !== undefined) {
      R.Sound.set(!R.Sound.enabled());
      applySound();
      if (R.Sound.enabled()) R.Sound.check();
      if (view === "achievements") render();
    }
    else if (button.id === "theme-button") {
      // A switch: the opposite of what is showing now. "Auto" stays until the first flip.
      theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      pref.set("theme", theme);
      applyTheme();
    }
    else if (d.menu !== undefined) openMenu();
    else if (d.fundSetup !== undefined) {
      const first = $(C.fund(store.state).balance === null ? "money-target-fundStart" : "money-target-expenses");
      first.scrollIntoView({block: "center"});
      first.focus({preventScroll: true});
    }
    else if (d.profile !== undefined) welcome(true);
    else if (d.scene !== undefined) { scene = TIMES[(TIMES.indexOf(scene || Art.timeOfDay()) + 1) % TIMES.length]; render(); }
    else if (d.nextStep) {
      $("next-goal").textContent = find(d.nextStep).text;
      $("next-text").value = "";
      $("next-dialog").showModal();
      $("next-text").focus();
    }
    else if (d.add) openGoal(null, d.add);
    else if (d.edit) openGoal(d.edit);
    else if (d.filter) { filter = d.filter; render(); }
    else if (d.step) changeGoal(d.id, g => C.stepCounter(g, Number(d.step)), button, "step");
    else if (d.toggle) changeGoal(d.toggle, g => C.setDone(g, !g.done), button);
    else if (d.focus) {
      const goal = find(d.focus);
      if (!goal) return;
      store.update(() => { goal.focus = !goal.focus; });
      render();
      toast(goal.focus ? "Pinned to your focus" : "Removed from focus");
    }
    else if (d.prompt) {
      const notes = $("month-notes"), addition = `${notes.value.trim() ? "\n\n" : ""}${d.prompt}: `;
      if (notes.value.length + addition.length > 10000) return;
      notes.value += addition;
      store.update(state => { state.notes[notes.dataset.note] = notes.value; });
      notes.focus();
      notes.setSelectionRange(notes.value.length, notes.value.length);
    }
    else if (d.repeatIncome) {
      const last = Object.keys(store.state.finances).filter(m => m < d.repeatIncome && (store.state.finances[m].income ?? null) !== null).sort().pop();
      if (!last) return;
      Accounts.remember(store.state,"repeat income");
      store.update(state => {
        (state.finances[d.repeatIncome] ??= {}).income = state.finances[last].income;
        const sources = state.accounts?.[last]?.income;
        if (sources) (state.accounts[d.repeatIncome] ??= {}).income = C.clone(sources);
      });
      render();
      toast("Pay saved");
    }
    else if (d.restore) {
      store.request(`/api/backup?name=${encodeURIComponent(d.restore)}`)
        .then(data => askReplace(data.state, "This snapshot"))
        .catch(error => toast(`Could not open that snapshot: ${error.message}`));
    }
  });

  const STARTING = new Set(["fundStart", "cashStart", "investedStart", "debtStart", "investMonthly"]);
  const NOT_NEGATIVE = new Set(["income", "emergencyFund", "invested", "debt"]);
  function readAmount(input) {
    if (input.dataset.month === "target") return store.state.settings?.[input.dataset.money];
    return store.state.finances[input.dataset.month]?.[input.dataset.money];
  }
  function writeAmount(input, value) {
    if (readAmount(input) === value) return;
    const {month, money} = input.dataset;
    store.update(state => {
      if (month === "target") {
        state.settings ??= {};
        if (value === undefined) delete state.settings[money]; // back to the built-in default
        else state.settings[money] = value;
      }
      else {
        state.finances[month] ??= {};
        state.finances[month][money] = value;
        if (money === "cash" && value !== null) C.freezeInvested(state, month);
      }
    });
  }
  function checkAmount(input) {
    const result = C.parseAmount(input.value);
    if (input.dataset.month === "target" && result.value !== null) {
      if (STARTING.has(input.dataset.money)) {
        if (result.value < 0) return {error: `This can't be below ${C.money(0)}.`};
      } else if (result.value < 1) return {error: `This has to be at least ${C.money(1)}.`};
    } else if (result.value < 0 && NOT_NEGATIVE.has(input.dataset.money)) {
      return {error: input.dataset.money === "debt" ? "Type what you owe as a plain number, without a minus." : `This can't be below ${C.money(0)}.`};
    }
    return result;
  }
  function showAmountError(input, message = "") {
    input.setAttribute("aria-invalid", String(!!message));
    $(`${input.id}-error`).textContent = message;
  }

  document.addEventListener("focusin", event => {
    const el = event.target;
    if (store.state && el.dataset?.money && !amountBefore.has(el.id)) {
      amountBefore.set(el.id, readAmount(el));
      amountSeen.set(el.id, readAmount(el));
    }
  });

  document.addEventListener("input", event => {
    const el = event.target;
    if (!store.state) return;
    if (el.dataset.count) { el.dataset.typed = "1"; el.size = Math.max(2, el.value.length); return; }
    if (el.matches("textarea.notes")) growNotes([el]);
    if (el.dataset.note) store.update(state => { state.notes[el.dataset.note] = el.value; });
    if (el.dataset.weekField) weekUpdate(el.dataset.week, w => { w[el.dataset.weekField] = el.value; });
    if ((el.dataset.note || el.dataset.weekField) && el.value.trim().length >= 3) petMark("reflect");
    if (!el.dataset.money) return;
    const stored = readAmount(el);
    // Changed since this field last touched it, so by another device: that is now the value to go back to.
    if (!amountBefore.has(el.id) || (amountSeen.has(el.id) && amountSeen.get(el.id) !== stored)) amountBefore.set(el.id, stored);
    amountSeen.set(el.id, stored);
    if (!el.dataset.typed) Accounts.remember(store.state, el.labels[0]?.textContent || el.dataset.money);
    el.dataset.typed = "1";
    const {value, error} = checkAmount(el);
    el.setAttribute("aria-invalid", String(!!error));
    if (!error) {
      showAmountError(el);
      writeAmount(el, value);
      paintResult();
      amountSeen.set(el.id, readAmount(el));
      if ($("save-status").dataset.kind === "invalid") setStatus(store.dirty ? "saving" : "saved");
      return;
    }
    // Something unreadable saves nothing: whatever was there before comes back, and the typing stays in the box.
    const before = amountBefore.get(el.id);
    if (el.dataset.month === "target") writeAmount(el, before);
    else if (before !== undefined || readAmount(el) !== undefined) writeAmount(el, before ?? null);
    amountSeen.set(el.id, readAmount(el));
    paintResult();
    setStatus("invalid");
  });

  function paintResult() {
    const repeat = document.querySelector("[data-repeat-income]");
    // Once pay is typed, the shortcut must not be able to overwrite it.
    if (repeat) repeat.hidden = (store.state.finances[repeat.dataset.repeatIncome]?.income ?? null) !== null;
    if ($("fund-sum")) {
      $("fund-sum").innerHTML = V.fundSum(store.state);
    }
    const box = document.querySelector("[data-money-result]");
    if (!box) return;
    const html = V.result(store.state, box.dataset.moneyResult);
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  function paintMoney() {
    const box = $("money-live");
    if (!box || !store.state) return;
    const html = V.moneyLive(store.state, phone.matches, calendar());
    if (box.innerHTML === html || box.contains(document.activeElement)) return;
    const expanded = box.querySelector(".performance[open]");
    box.innerHTML = html;
    if (expanded && box.querySelector(".performance")) box.querySelector(".performance").open = true;
  }

  document.addEventListener("focusout", event => {
    const el = event.target;
    if (!store.state || !el.dataset?.money || !el.isConnected) return;
    if (el.dataset.typed) {
      const {value, error} = checkAmount(el);
      showAmountError(el, error);
      if (!error) {
        const stored = readAmount(el); // another device may have changed it meanwhile
        el.value = V.shownAmount(stored === undefined ? value : stored);
        delete el.dataset.typed;
      }
    } else {
      // Untouched, so show whatever is stored now.
      const value = readAmount(el);
      if (value !== undefined) el.value = V.shownAmount(value);
    }
    if (el.getAttribute("aria-invalid") !== "true") { amountBefore.delete(el.id); amountSeen.delete(el.id); }
    // Rebuilding during a click would take the button away from under it.
    if (!pointerDown) setTimeout(paintMoney, 0);
  });
  document.addEventListener("pointerdown", () => { pointerDown = true; }, true);
  for (const type of ["pointerup", "pointercancel"]) {
    document.addEventListener(type, () => { pointerDown = false; setTimeout(paintMoney, 120); }, true);
  }
  document.addEventListener("compositionstart", () => { composing = true; });
  document.addEventListener("compositionend", () => {
    composing = false;
    if (renderWaiting) { renderWaiting = false; setTimeout(render, 0); }
  });
  addEventListener("storage", event => {
    if (event.key !== "goalbook-hidden" || locked) return;
    hidden = event.newValue === "1";
    applyPrivacy();
    render();
  });

  document.addEventListener("change", event => {
    const el = event.target;
    if (store.state && el.dataset.count) {
      const goal = find(el.dataset.count), {value, error} = C.parseAmount(el.value), now = goal ? C.tracker(goal)?.value ?? 0 : 0;
      delete el.dataset.typed; // from here the plan decides what the box shows
      if (error || value === null || value < 0) {
        el.value = C.number(now);
        el.size = Math.max(2, el.value.length);
        if (el.value && (error || value < 0)) toast("Type how many so far, like 12.");
      } else if (value !== now) changeGoal(el.dataset.count, g => C.setCounter(g, value), el, "step");
      else el.value = C.number(now);
    }
    if (store.state && el.dataset.check) changeGoal(el.dataset.check, g => C.setDone(g, el.checked), el);
    if (el.name === "pet-kind") {
      const name = el.closest("form")?.querySelector("#pet-name");
      if (name) name.placeholder = `Name, e.g. ${Pet.KINDS[el.value].names[0]}`;
    }
    if (store.state && el.dataset.weekDone) {
      weekUpdate(el.dataset.week, w => { w[`done${el.dataset.weekDone}`] = el.checked; });
      if (el.checked) petMark("goal");
      if (el.checked) { R.Sound.check(); const box = el.getBoundingClientRect(); celebrate({x: box.x + 10, y: box.y + 10}); } else R.Sound.untick();
      render();
    }
    // A priority was typed or cleared: its checkbox follows.
    if (store.state && el.dataset.weekField?.startsWith("top")) render();
  });

  document.addEventListener("keydown", event => {
    const el = event.target;
    if (el.dataset?.count && (event.key === "Enter" || event.key === "Escape")) {
      event.preventDefault();
      if (event.key === "Escape") { const goal = find(el.dataset.count); el.value = C.number(goal ? C.tracker(goal)?.value ?? 0 : 0); delete el.dataset.typed; }
      el.blur(); // leaving the box is what saves it
    } else if (el.dataset?.weekField?.startsWith("top") && event.key === "Enter" && !event.isComposing) {
      // Enter goes on to the next priority. Leaving the box rebuilds the page, so the next one is looked up after.
      event.preventDefault();
      const [, name, n] = /^(.*-)(\d)$/.exec(el.dataset.k);
      el.blur();
      document.querySelector(`[data-k="${name}${Number(n) + 1}"]`)?.focus();
    }
    if (event.key === "Escape") {
      hideTip();
      if (document.body.classList.contains("menu-open")) {
        setMenu(false);
        document.querySelector("[data-menu]")?.focus();
      }
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openSearch();
    }
  });

  // Capture close on both static dialogs and the lazily created playroom.
  document.addEventListener("close", ({target}) => {
    for (const id of ["toast", "announcer", "badge-pop"]) {
      const el = $(id);
      if (el && target.contains(el)) document.body.appendChild(el);
    }
  }, true);

  addEventListener("hashchange", route);
  function saveOnHide() {
    store.keepDraft();
    if (online && store.unsettled) void store.save();
  }
  addEventListener("pagehide", saveOnHide);
  $("reload-page").addEventListener("click", () => location.reload());
  $("notice-dismiss").addEventListener("click", async () => {
    try {
      await store.request("/api/notice/dismiss", {year: store.year});
      $("banner-notice").hidden = true;
      $("main").focus();
    } catch (error) { toast(error.message); }
  });
  addEventListener("beforeunload", event => {
    store.keepDraft();
    if (!locked && store.device !== "phone" &&
        ((online && store.unsettled) || document.querySelector('[data-money][aria-invalid="true"]') || (["offline", "rejected"].includes($("save-status").dataset.kind) && store.dirty))) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveOnHide(); else store.refresh(); });
  addEventListener("focus", () => store.refresh());
  systemDark.addEventListener?.("change", applyTheme);
  phone.addEventListener?.("change", () => { setMenu(false); render(); });
  if (!online) setInterval(() => { if (!document.hidden) store.refresh(); }, 15000);
  setInterval(() => {
    if (locked || (today === C.isoDate() && hour === new Date().getHours())) return;
    today = C.isoDate();
    hour = new Date().getHours();
    render();
  }, 60000);

  /* The welcome screen: a name, a currency and, for a brand-new Goalbook, an example or a blank plan.
   * Plans from before 2.8 see it once, without the plan choice, and stay exactly as they are. */
  let welcoming = false, welcomeAsked = false;
  function welcome(asked = false) {
    const s = store.state?.settings || {}, fresh = s.welcome === true;
    if (!asked && (store.device !== "laptop" || (!fresh && s.name !== undefined))) return;
    let names = null;
    try { names = new Intl.DisplayNames(["en"], {type: "currency"}); } catch { /* older browser: codes only */ }
    const sign = code => { try { return new Intl.NumberFormat("en-US", {style: "currency", currency: code, currencyDisplay: "narrowSymbol"}).formatToParts(0).find(p => p.type === "currency")?.value; } catch { return ""; } };
    const list = Countries.currencies(), place = fresh && !s.country ? Countries.guess(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language) : Countries.code(s);
    $("welcome-country").innerHTML = Countries.all().map(x => `<option value="${x.key}">${C.esc(x.name)}</option>`).join("");
    $("welcome-country").value = place;
    $("welcome-currency").innerHTML = [...list, ...(s.currency && !list.includes(s.currency) ? [s.currency] : [])].map(code => {
      const mark = sign(code);
      return `<option value="${code}">${C.esc(names?.of(code) || code)} (${code}${mark && mark !== code ? `, ${C.esc(mark)}` : ""})</option>`;
    }).join("");
    $("welcome-currency").value = s.currency || (fresh ? Countries.LIST[place][1] || "USD" : "PHP");
    $("welcome-name").value = s.name || "";
    $("welcome-plan").hidden = !fresh;
    if (fresh) $("welcome-form").querySelector('[value="blank"]').checked = true;
    $("welcome-title").textContent = fresh ? "Welcome to Goalbook" : "Make Goalbook yours";
    $("welcome-lead").textContent = fresh ? (online ? "Your plan saves in " + online.label + "." : "A private place for your goals this year. Everything stays on this computer.")
      : "Goalbook can now greet you by name and show money in your currency. Your plan stays exactly as it is.";
    $("welcome-note").textContent = asked ? "Amounts already typed keep their value. Only how they are shown changes." : online ? "Edit your profile any time in Account & data." : "You can change these later on the Money page.";
    $("welcome-go").textContent = fresh ? "Start my year" : "Save";
    if (asked && !fresh) { $("welcome-title").textContent = "Name, country and currency"; $("welcome-lead").textContent = "How Goalbook greets you, and how it talks about money."; }
    welcoming = fresh;
    welcomeAsked = asked;
    $("welcome-dialog").showModal();
    $("welcome-name").focus();
  }
  $("welcome-country").addEventListener("change", () => {
    const own = Countries.LIST[$("welcome-country").value][1];
    if (own) $("welcome-currency").value = own;
  });
  $("welcome-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = $("welcome-name").value.trim().slice(0, 40), currency = $("welcome-currency").value;
    const blank = welcoming && $("welcome-form").querySelector("input[name=welcome-plan]:checked")?.value === "blank";
    store.update(state => {
      state.settings ??= {};
      state.settings.name = name;
      state.settings.currency = currency;
      state.settings.country = $("welcome-country").value;
      if (state.settings.welcome) state.settings.welcome = false;
      if (blank) {
        state.goals = [];
        if (online && !store.revision) state.daily = {habits: [], days: {}};
      }
    });
    $("welcome-dialog").close();
    render();
    toast(welcomeAsked ? "Saved" : name ? `Welcome aboard, ${name}!` : "Welcome aboard!");
  });

  /* This year's file can't be opened. Say why, and offer the ways out. */
  function showProblem({error, restorable, years = [], year}) {
    recovering = true;
    const others = years.filter(y => y !== year).map(y => `<a class="button" href="/?year=${y}#overview">Open ${y}</a>`).join("");
    $("main").innerHTML = `<section class="problem"><h1>Your ${year} plan couldn't be opened</h1><p>${C.esc(error)}</p><div class="backup-actions">` +
      `${restorable ? '<button class="button primary" type="button" id="problem-restore">Restore a backup</button>' : ""}${others}</div></section>`;
    $("problem-restore")?.addEventListener("click", () => $("import-data").click());
    for (const id of ["add-goal", "search-button"]) $(id).hidden = true;
    setStatus("offline", error);
  }

  async function init() {
    for (const el of document.querySelectorAll("[data-icon]")) el.insertAdjacentHTML("afterbegin", V.icon(el.dataset.icon));
    applyTheme();
    applyPrivacy();
    applySound();
    applyTips();
    applyPet();
    // Browsers only allow sound after the first click or key press.
    for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => R.Sound.unlock(), {once: true, capture: true});
    $("badge-pop").addEventListener("click", event => { if (event.target.closest("a")) { clearTimeout(popTimer); pops.length = 0; showPop(); } });
    const tools = {store, render, toast, download};
    Memories.start(tools);
    Years.start(tools);
    Accounts.start({...tools,confirmAction});
    setMenu(false);
    if (/Mac|iPhone|iPad/.test(navigator.platform)) $("search-key").textContent = "⌘ K";
    try {
      if (window.Pin) {
        await Pin.ready();
        // Before loading, so even the screen for a damaged year locks.
        Pin.watch({lock: lockApp, busy: () => !!window.Videos?.busy(),
          warn: (soon, text) => {
            if (text) toast(text);
            else if (soon) toast("Locking in 30 seconds. Move or tap to stay.");
            else hideToast();
          }});
      }
      // A server from before 2.7 can't lock, and says so.
      $("pin-notice").hidden = !!online || !!window.Pin?.on;
      const loaded = await store.load();
      document.documentElement.dataset.device = store.device;
      // These files can be newer than a server that was started before an update.
      if (online) {
        online.refresh = () => store.refresh();
        online.mount({store, toast, welcome, openBackup, askReplace, confirmAction, exportJSON, setMenu});
        $("desktop-backup").hidden = $("desktop-snapshots").hidden = $("phone-button").hidden = true;
        $("online-backup").hidden = false;
        $("import-data").accept = ".json,application/json";
        const exit = $("lock-button");
        exit.hidden = false;
        exit.title = exit.querySelector("span").textContent = online.cloud ? "Sign out" : "Exit";
        exit.onclick = async () => {
          if (document.querySelector('[data-money][aria-invalid="true"]')) return toast("Fix the highlighted amount before leaving.");
          exit.disabled = true;
          try {
            store.keepDraft();
            if (store.unsettled) void store.save();
            for (let i = 0; i < 100 && store.unsettled; i++) {
              await new Promise(done => setTimeout(done, 100));
            }
            if (store.unsettled || document.querySelector('[data-money][aria-invalid="true"]')) return toast("Wait for your changes to save before leaving.");
            await online.leave();
          } catch { toast("Couldn’t exit. Please try again."); }
          finally { exit.disabled = false; }
        };
        addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
      } else if (store.version && window.Videos) Videos.start(tools);
      else {
        window.Videos = undefined;
        document.documentElement.classList.add("outdated");
        $("update-notice").hidden = false;
      }
      // These tools exist on the laptop only.
      if (!online) {
        if (store.device === "laptop") {
          PhoneAccess.start(tools);
          if (store.year === 2027 && location.origin === "http://127.0.0.1:18727") {
            desktopSync = DesktopSync.start(store, toast, setMenu);
          }
        }
        else guardPhone();
      }
      Letters.start(tools);
      route();
      if (!online?.offerGuest?.()) welcome();
      if (loaded.recovered) {
        $("notice-text").textContent = loaded.recovered;
        $("banner-notice").hidden = false;
      }
    } catch (error) {
      if (locked) return;
      if (error.status === 404 && asked) { location.replace("/"); return; } // a year that doesn't exist here
      if (error.status === 401) { lockPhone(); return; }
      if (error.status === 503) { showProblem(error.data); return; }
      console.error(error);
      $("main").innerHTML = online ? '<p class="notice">Unable to load your plan. Reload to try again.</p>' : '<p class="notice">Your saved data could not be loaded. Open Goalbook again from your Desktop, then reload this page.</p>';
      setStatus("offline", error.message);
    }
  }
  init();
})();
