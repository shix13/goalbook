"use strict";
/* The laptop's switch for phone access. */
(root => {
  function qr(link) {
    const code = root.qrcode(0, "M");
    code.addData(link);
    code.make();
    const size = code.getModuleCount();
    let path = "";
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    return `<svg viewBox="0 0 ${size + 8} ${size + 8}" role="img" aria-label="QR code to connect your phone" shape-rendering="crispEdges"><rect width="${size + 8}" height="${size + 8}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  }

  function start({store, toast}) {
    const $ = id => document.getElementById(id);
    const {esc, plural} = root.Core;
    let info = {on: false, addresses: []}, shape = "", received = 0, timer = null;

    function button() {
      $("phone-button").querySelector("span").textContent = info.on ? (info.device ? "Phone: connected" : "Phone access: on") : "Phone access";
      $("phone-button").classList.toggle("live", info.on);
    }

    function off() {
      const list = info.addresses || [];
      return `<p class="phone-lead">Add photos and thankful videos from your phone over your own Wi-Fi or hotspot. Nothing goes through the internet.</p>` +
        (info.ended === "network" ? '<p class="phone-warning">Phone access turned off because the laptop changed networks. Turn it on again for a new code.</p>' : "") +
        (list.length ? "" : '<p class="phone-warning">This laptop isn\'t on a Wi-Fi network a phone can reach. Join your Wi-Fi or your phone\'s hotspot, then open this again.</p>') +
        `<fieldset class="scope"><legend>What may the phone do?</legend>` +
        `<label><input type="radio" name="phone-scope" value="photos" checked><span><b>Add photos and videos only</b>It can't see your goals, money or journal.</span></label>` +
        `<label><input type="radio" name="phone-scope" value="full"><span><b>Use all of Goalbook</b>See and edit everything, after your PIN. Backups stay on the laptop.</span></label></fieldset>` +
        (list.length > 1 ? `<label for="phone-address">Laptop's network address</label><select id="phone-address">${list.map(a => `<option>${esc(a)}</option>`).join("")}</select>` : "") +
        `<p class="hint">It turns itself off after 30 minutes. Use it on Wi-Fi you trust, not public Wi-Fi.</p>` +
        `<div class="dialog-actions"><button class="button" type="button" data-close>Close</button><button class="button primary" type="button" id="phone-on" ${list.length ? "" : "disabled"}>Turn on phone access</button></div>`;
    }

    function on() {
      const allowed = info.scope === "photos" ? "can add photos and videos only" : "can use all of Goalbook";
      const middle = info.device
        ? `<div class="phone-connected"><b>${esc(info.device)} connected</b><span>It ${allowed}.</span><span id="phone-received"></span><button class="link" type="button" id="phone-repair">Disconnect it and pair another</button></div>`
        : `<div class="pairing"><div class="qr" data-link="${esc(info.link || "")}">${info.link ? qr(info.link) : ""}</div><ol>` +
          `<li>Put your phone on <b>the same Wi-Fi</b>, or join this laptop to its hotspot.</li>` +
          `<li>Point the <b>phone's camera</b> at the code and open the link.</li>` +
          `<li>The first time, the phone warns the connection isn't private because your laptop made its own certificate. On iPhone tap <b>Show Details</b>, then <b>visit this website</b>. On Android tap <b>Advanced</b>, then <b>Proceed</b>.</li></ol></div>` +
          `<p class="typed">Can't scan? Open <b class="phone-url">${esc(info.url)}</b> ${info.code ? `and type <b class="phone-code">${esc(info.code)}</b>` : "after making a new code. Too many wrong codes were tried."}</p>` +
          (info.code ? "" : '<button class="button" type="button" id="phone-repair">Make a new code</button>');
      return middle + `<p class="hint"><span id="phone-left"></span> Keep the laptop awake and nearby.</p>` +
        `<div class="dialog-actions"><button class="button danger" type="button" id="phone-off">Turn off</button>` +
        `${info.extendable ? '<button class="button" type="button" id="phone-extend">Add 30 minutes</button>' : ""}<button class="button primary" type="button" data-close>Done</button></div>`;
    }

    function paint() {
      button();
      if (!$("phone-dialog").open) return;
      // Only rebuild when something structural changes, so choices and focus survive the polling.
      const next = JSON.stringify(info.on ? [info.scope, info.link, info.code, info.device, info.extendable] : [info.addresses, info.ended]);
      if (next !== shape) {
        shape = next;
        const focused = document.activeElement?.id;
        $("phone-body").innerHTML = info.on ? on() : off();
        if (!$("phone-dialog").contains(document.activeElement) || document.activeElement === document.body) {
          ($(focused) || $("phone-dialog").querySelector(".dialog-head button")).focus();
        }
      }
      if ($("phone-left")) {
        const minutes = Math.max(1, Math.ceil(info.left / 60));
        $("phone-left").textContent = `Turns off in ${plural(minutes, "minute")}.`;
      }
      if ($("phone-received")) $("phone-received").textContent = info.received ? `${plural(info.received, "item")} received.` : "";
    }

    async function update(next) {
      const was = info;
      info = next;
      paint();
      if (was.on && !info.on && info.ended) toast(info.ended === "network" ? "Phone access turned off because the laptop changed networks" : "Phone access turned itself off");
      if (info.on && info.device && !was.device) toast(`${info.device} connected`);
      const total = info.on ? info.received : 0;
      if (total > received) {
        toast(`${plural(total - received, "item")} arrived from your phone`);
        store.refresh();
      }
      received = total;
      // The server is asked only while access is on or this dialog is open.
      clearTimeout(timer);
      if (info.on || $("phone-dialog").open) timer = setTimeout(poll, 2500);
    }

    async function poll() {
      try { await update(await store.request("/api/phone")); }
      catch {
        clearTimeout(timer);
        timer = setTimeout(poll, 5000);
      }
    }

    async function act(path, body, control) {
      control.disabled = true;
      try { await update(await store.request(path, body, 70000)); }
      catch (error) { toast(error.message); control.disabled = false; }
    }

    document.addEventListener("click", event => {
      const el = event.target.closest("button");
      if (!el) return;
      if (el.id === "phone-button") {
        shape = "";
        $("phone-body").innerHTML = '<p class="hint">Checking the network…</p>';
        $("phone-dialog").showModal();
        poll();
      } else if (el.id === "phone-on") {
        act("/api/phone/start", {scope: document.querySelector("[name=phone-scope]:checked").value, address: $("phone-address")?.value || null}, el);
      } else if (el.id === "phone-off") act("/api/phone/stop", {}, el);
      else if (el.id === "phone-extend") act("/api/phone/extend", {}, el).then(() => { el.disabled = false; });
      else if (el.id === "phone-repair") act("/api/phone/repair", {}, el);
    });
    poll();
  }

  root.PhoneAccess = {start};
})(globalThis);
