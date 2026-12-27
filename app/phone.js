"use strict";
/* The page a phone sees before pairing, and the whole of "photos only" access. */
(() => {
  const $ = id => document.getElementById(id);
  let busy = false, failed = [], misses = 0;
  async function call(path, body, type = "application/json") {
    const options = body === undefined ? {} : {method: "POST", body: type === "application/json" ? JSON.stringify(body) : body,
      headers: {"Content-Type": type, "X-Goal-Tracker": "1"}};
    const controller = new AbortController(), limit = setTimeout(() => controller.abort(), body === undefined ? 15000 : type === "application/octet-stream" ? 1500000 : 280000);
    let response, data;
    try {
      response = await fetch(path, {...options, signal: controller.signal});
      data = await response.json();
    } finally { clearTimeout(limit); }
    if (!response.ok) throw Object.assign(new Error(data.error || "That didn't work"), {status: response.status});
    return data;
  }

  function showPair(message = "") {
    $("wait").hidden = $("send").hidden = true;
    $("pair").hidden = false;
    $("pair-error").textContent = message;
  }

  function drawIsland() {
    $("island").innerHTML = Art.thumb(Number($("month").value) - 1, 60);
  }

  function showSend({year, years, month}) {
    $("wait").hidden = $("pair").hidden = true;
    $("send").hidden = false;
    if (!$("month").options.length) {
      $("month").innerHTML = Core.MONTHS.map((name, i) => `<option value="${Core.mkey(i + 1)}">${name}</option>`).join("");
      $("month").value = Core.mkey(month);
      $("year").innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join("");
      $("year").value = String(year);
      if (years.length < 2) {
        $("year-box").hidden = true;
        document.querySelector(".pickers").classList.add("single");
      }
    }
    drawIsland();
  }

  async function refresh() {
    try {
      const info = await call("/api/phone/session");
      if (info.scope === "photos") showSend(info);
      else if (info.scope === "full") { location.replace("/?phone=1#journal"); }
      else showPair();
    } catch {
      showPair("The laptop can't be reached. Check that Phone access is on and you share the same Wi-Fi.");
    }
  }

  async function connect(body) {
    try {
      const {scope} = await call("/api/phone/pair", body);
      if (scope === "full") {
        location.replace("/?phone=1#journal"); // the query makes it a real page load
        return;
      }
      await refresh();
    } catch (error) {
      showPair(error.status ? error.message : "The laptop can't be reached. Is Phone access still on?");
    }
  }

  function fromLink() {
    const token = /^#pair=([\w-]+)$/.exec(location.hash)?.[1];
    if (!token) return false;
    history.replaceState(null, "", "/"); // keep the secret out of history
    // Scanning again while connected just carries on.
    call("/api/phone/session").then(info => (info.scope ? refresh() : connect({token})), () => connect({token}));
    return true;
  }

  const CONTROLS = ["choose", "camera", "thankful", "retry", "month", "year"];

  async function sendVideo(file, target) {
    if (busy) return;
    busy = true;
    for (const el of CONTROLS.map($)) el.disabled = true;
    const monthName = Core.MONTHS[Number(target.month) - 1], query = new URLSearchParams(target);
    const say = (text, bad = false) => {
      $("result").className = `result ${bad ? "bad" : ""}`;
      $("result").textContent = text;
    };
    try {
      if ((await call(`/api/phone/video?${query}`)).exists) say(`${monthName} already has a video. Replace it on the laptop.`, true);
      else if (file.size > 4e9) say("That video is larger than 4 GB. Trim it and try again.", true);
      else {
        say(`Sending ${monthName}'s video (${Math.max(1, Math.round(file.size / 1e6))} MB). Keep this page open…`);
        await call(`/api/phone/video?${query}`, file, "application/octet-stream");
        const item = document.createElement("li");
        item.textContent = `✓ Thankful video, ${monthName} ${target.year}`;
        $("sent").prepend(item);
        say(`${monthName}'s thankful video is in your journal.`);
      }
    } catch (error) {
      if (error.status === 401) showPair("Phone access ended. Turn it on again on your laptop, then choose the video again.");
      else say(error.status ? error.message : "The laptop can't be reached. The video was not sent.", true);
    } finally {
      busy = false;
      for (const el of CONTROLS.map($)) el.disabled = false;
    }
  }

  async function send(jobs) {
    if (!jobs.length || busy) return;
    busy = true;
    const buttons = CONTROLS.map($);
    for (const el of buttons) el.disabled = true;
    failed = [];
    let done = 0, repeats = 0, reason = "", lost = false, monthName = "";
    for (const [index, {file, target}] of jobs.entries()) {
      monthName = Core.MONTHS[Number(target.month) - 1];
      $("result").className = "result";
      $("result").textContent = `Sending ${index + 1} of ${jobs.length}…`;
      let blob;
      try { blob = await Images.toJpeg(file); } catch { reason = `${file.name || "One image"} couldn't be opened.`; continue; }
      try {
        const {added} = await call(`/api/phone/photo?${new URLSearchParams(target)}`, blob, "image/jpeg");
        if (added) done++; else repeats++;
        const item = document.createElement("li");
        item.textContent = `${added ? "✓" : "Already there:"} ${file.name || "Photo"}, ${monthName} ${target.year}`;
        $("sent").prepend(item);
      } catch (error) {
        if (error.status === 401) { lost = true; failed.push(...jobs.slice(index)); break; }
        failed.push(jobs[index]);
        reason = error.status ? error.message : "The laptop can't be reached. Phone access may be off, or the Wi-Fi dropped.";
      }
    }
    busy = false;
    for (const el of buttons) el.disabled = false;
    $("retry").hidden = !failed.length;
    $("result").className = `result ${reason ? "bad" : ""}`;
    $("result").textContent = [done ? `${Core.plural(done, "photo")} sent to ${monthName}.` : "", repeats ? `${Core.plural(repeats, "photo")} already there.` : "", reason].filter(Boolean).join(" ");
    if (lost) showPair("Phone access ended. Turn it on again on your laptop and reconnect. Your unsent photos are kept.");
    else if (!failed.length) $("caption").value = "";
  }

  $("pair").addEventListener("submit", event => {
    event.preventDefault();
    connect({code: $("code").value.replace(/\D/g, "")});
    $("code").value = "";
  });
  $("choose").addEventListener("click", () => $("library-input").click());
  $("camera").addEventListener("click", () => $("camera-input").click());
  for (const id of ["library-input", "camera-input"]) {
    $(id).addEventListener("change", event => {
      const files = [...event.target.files];
      event.target.value = "";
      if (!files.length) return;
      const target = {year: $("year").value, month: $("month").value, caption: $("caption").value.trim()};
      // Whatever is still waiting from before goes along with the new ones.
      send([...failed, ...files.map(file => ({file, target}))]);
    });
  }
  $("thankful").addEventListener("click", () => $("video-input").click());
  $("video-input").addEventListener("change", event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (file) sendVideo(file, {year: $("year").value, month: $("month").value});
  });
  $("retry").addEventListener("click", () => send([...failed]));
  setInterval(async () => {
    if (busy || document.hidden || $("send").hidden) return;
    try {
      if (!(await call("/api/phone/session")).scope) {
        showPair(`Phone access ended. Reconnect from your laptop.${failed.length ? " Your unsent photos are kept." : ""}`);
      }
      if (misses > 1) $("result").textContent = "";
      misses = 0;
    } catch {
      if (++misses > 1) {
        $("result").className = "result bad";
        $("result").textContent = "The laptop can't be reached. Phone access is off, or you're out of range.";
      }
    }
  }, 5000);
  $("month").addEventListener("change", drawIsland);
  addEventListener("hashchange", fromLink);
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden || busy || $("send").hidden) return;
    try { if (!(await call("/api/phone/session")).scope) showPair("Phone access ended. Reconnect from your laptop."); }
    catch { /* briefly offline: the next upload will say so */ }
  });
  if (!fromLink()) refresh();
})();
