"use strict";
/* One thankful video a month: record it here, or bring one recorded anywhere else. */
(root => {
  const C = root.Core, {MONTHS, esc} = C;
  const LONGEST = 300; // seconds
  const BIGGEST = 4e9;
  // MP4 first, so the file also opens in QuickTime and Photos.
  const FORMATS = ["video/mp4;codecs=avc1.4D401F,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/mp4", "video/webm"];
  const clock = s => `${Math.floor(s / 60)}:${C.mkey(Math.floor(s % 60))}`;
  const drafts = new Map(); // month: a recording not saved yet
  let saved = () => ({}), waitingOnServer = () => ({});

  function tile(month) {
    const name = MONTHS[Number(month) - 1], icon = root.Views.icon, has = saved()[month];
    if (drafts.has(month) || waitingOnServer()[month]) return `<button class="video-tile waiting" data-video-open="${month}" data-k="video-${month}" aria-label="Finish saving ${name}'s video">${icon("video")}<span><b>Recording not saved yet</b>Open it to save</span></button>`;
    if (has) return `<button class="video-tile saved" data-video-open="${month}" data-k="video-${month}" aria-label="Play ${name}'s thankful video">${icon("play")}<span><b>What I was thankful for</b><small>Play ${name}'s video</small></span></button>`;
    return `<div class="video-empty"><button class="video-tile" data-video-record="${month}" data-k="video-${month}" aria-label="Record ${name}'s thankful video">${icon("video")}<span><b>Record what I'm thankful for</b><small>One video for ${name}</small></span></button>` +
      `<button class="link" data-video-file="${month}" data-k="video-file-${month}" aria-label="Upload a video for ${name}">or upload one</button></div>`;
  }

  function start({store, render, toast}) {
    const $ = id => document.getElementById(id);
    saved = () => store.videos || {};
    waitingOnServer = () => store.videoDrafts || {};
    const mediaUrl = path => (root.Pin ? root.Pin.url(store.url(path)) : store.url(path));
    const stored = new WeakSet(); // takes the server already holds
    const jobs = new Map(); // month: the last copy or removal under way
    let stopping = null, finished = () => {};
    const dialog = $("video-dialog"), player = $("video-player");
    let month = null, screen = "", stream = null, recorder = null, timer = null, preview = null, attempt = 0, choosing = null;
    const uploading = new Set();
    const name = m => MONTHS[Number(m) - 1] || (m.startsWith("letter") ? m.slice(-4) + " self" : "Reaction to " + m.slice(-4));
    const prompt = $("video-prompt").textContent;

    function release() {
      attempt++; // a camera that answers after this is switched straight off
      clearInterval(timer);
      if (recorder?.state === "recording" || recorder?.state === "paused") recorder.stop();
      recorder = null;
      for (const track of stream?.getTracks() || []) track.stop();
      stream = null;
    }

    function queue(target, job) {
      const next = (jobs.get(target) || Promise.resolve()).then(job).catch(error => console.warn("Unsaved recording", error));
      jobs.set(target, next);
      return next;
    }

    /* A take goes to the laptop as soon as it stops, so locking, closing or a crash can't lose it. */
    function stash(target) {
      const blob = drafts.get(target);
      if (!blob || !store.videoDrafts) return Promise.resolve();
      return queue(target, async () => {
        if (stored.has(blob) || drafts.get(target) !== blob) return;
        // Not through the store: a take may still land just after the lock, when the store is already stopped.
        const response = await root.Pin.fetch(store.url(`/api/video?month=${target}&draft=1`),
          {method: "POST", headers: {"Content-Type": "application/octet-stream", "X-Goal-Tracker": "1"}, body: blob});
        if (response.ok) stored.add(blob);
      });
    }

    function clearPlayer() {
      player.pause();
      player.srcObject = null;
      player.removeAttribute("src");
      player.load();
      if (preview) URL.revokeObjectURL(preview);
      preview = null;
    }

    function show(next, message = "") {
      sure = false;
      screen = next;
      const working = uploading.has(month), has = !!saved()[month];
      const camera = ["ready", "recording"].includes(next);
      player.hidden = !["ready", "recording", "review", "play"].includes(next);
      player.controls = next === "review" || next === "play";
      player.muted = camera;
      player.classList.toggle("mirror", camera);
      $("video-prompt").hidden = next === "play";
      $("video-clock").hidden = next !== "recording";
      $("video-message").textContent = working ? "Saving… you can close this and keep using Goalbook." : message;
      const button = (action, label, kind = "") => `<button class="button ${kind}" type="button" data-video-do="${action}" ${working ? "disabled" : ""}>${label}</button>`;
      const choose = button("file", "Choose a video instead");
      $("video-actions").innerHTML = {
        asking: choose,
        ready: choose + button("record", "Start recording", "record"),
        recording: button("stop", "Stop", "primary"),
        review: button("discard", "Discard", "danger") + button("again", "Record again") + `<a class="button" id="video-keep">Download a copy</a>` + button("save", has ? "Save and replace" : "Save to journal", "primary"),
        play: button("remove", "Remove", "danger") + `<a class="button" id="video-keep">Download</a>` + button("file", "Replace with a file") + button("again", "Record again", "primary"),
        blocked: button("again", "Try again") + button("file", "Choose a video", "primary")
      }[next];
      const keep = $("video-keep");
      if (keep) {
        const draft = next === "review" ? drafts.get(month) : null;
        keep.href = draft || store.localClip ? preview : mediaUrl(`/videos/${store.year}-${month}?download=1`);
        keep.download = store.localClip ? `${month}.${draft?.type.includes("webm") ? "webm" : "mp4"}` : draft ? `thankful-${store.year}-${month}.${draft.type.includes("mp4") ? "mp4" : "webm"}` : "";
      }
      if (!dialog.contains(document.activeElement) || document.activeElement === document.body) {
        ($("video-actions").querySelector(".primary, .record") || dialog.querySelector("[data-close]")).focus();
      }
    }

    function review() {
      clearPlayer();
      preview = URL.createObjectURL(drafts.get(month));
      player.src = preview;
      show("review", "Watch it back, or just save it. It doesn't have to be perfect.");
    }

    async function play() {
      clearPlayer();
      if (store.localClip) {
        const mine = ++attempt;
        show("asking", "Opening video…");
        $("video-actions").replaceChildren();
        const file = await store.readClip(month).catch(() => null);
        if (mine !== attempt || !dialog.open) return;
        if (!file) return show("blocked", "Video unavailable. Reload and try again.");
        preview = URL.createObjectURL(file);
        player.src = preview;
        show("play");
        $("video-keep").download = month + (file.type.includes("webm") ? ".webm" : file.type.includes("quicktime") ? ".mov" : ".mp4");
        return;
      }
      player.src = mediaUrl(`/videos/${store.year}-${month}?v=${saved()[month].v}`);
      show("play");
    }

    async function openCamera() {
      release();
      clearPlayer();
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder !== "function") {
        show("blocked", "This browser can't record. Record with your phone or QuickTime, then choose the file.");
        return;
      }
      show("asking", "Allow the camera and microphone when your browser asks.");
      const mine = attempt;
      try {
        const got = await navigator.mediaDevices.getUserMedia({audio: true, video: {width: {ideal: 1280, max: 1280}, height: {ideal: 720, max: 720}, facingMode: "user"}});
        if (mine !== attempt || !dialog.open) { for (const track of got.getTracks()) track.stop(); return; }
        stream = got;
        player.srcObject = stream;
        player.play().catch(() => { /* the preview is optional */ });
        show("ready", "Up to 5 minutes. Thirty seconds is plenty.");
      } catch (error) {
        if (mine !== attempt || !dialog.open) return;
        show("blocked", {
          NotAllowedError: "Camera or microphone is blocked. Allow both in your browser and in System Settings > Privacy & Security, or choose a file.",
          NotFoundError: "No camera or microphone was found. Record on your phone and choose the file.",
          NotReadableError: "The camera is busy in another app. Close that app and try again."
        }[error.name] || "The camera couldn't start. Try again, or choose a video file.");
      }
    }

    function record() {
      if (!stream) return;
      const options = {videoBitsPerSecond: 1500000, audioBitsPerSecond: 96000};
      const type = FORMATS.find(t => MediaRecorder.isTypeSupported(t));
      if (type) options.mimeType = type;
      const parts = [], target = month;
      let current;
      try {
        current = new MediaRecorder(stream, options);
        current.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
        current.onstop = () => {
          // Also reached by closing the window or losing the camera: a recording is never thrown away.
          if (recorder === current) release();
          finished();
          if (store.stopped) return; // access ended: nothing is kept on this phone
          const showing = dialog.open && month === target;
          if (!parts.length) { if (showing) show("blocked", "Nothing was recorded. Try again, or choose a video file."); return; }
          drafts.set(target, new Blob(parts, {type: current.mimeType || parts[0].type || "video/webm"}));
          stash(target);
          render();
          if (showing) review();
          else toast(`${name(target)}'s recording is waiting to be saved`);
        };
        current.start(1000);
        stopping = new Promise(done => { finished = done; });
      } catch {
        release();
        show("blocked", "This browser couldn't record from that camera. Choose a video file instead.");
        return;
      }
      recorder = current;
      const began = Date.now();
      const tick = () => {
        const seconds = (Date.now() - began) / 1000;
        $("video-clock").textContent = `${clock(seconds)} of ${clock(LONGEST)}`;
        if (seconds >= LONGEST) release();
      };
      show("recording");
      tick();
      timer = setInterval(tick, 500);
    }

    async function send(target, file) {
      if (uploading.has(target)) { toast(`${name(target)}'s video is still saving`); return; }
      if (!file.size || file.size > BIGGEST) { toast("That video is empty or larger than 4 GB."); return; }
      const waiting = drafts.get(target), onServer = !!waitingOnServer()[target];
      uploading.add(target);
      if (dialog.open && month === target) show(screen);
      toast(`Saving ${name(target)}'s video…`);
      try {
        const {replaced} = store.localClip ? await store.localClip(target, file) : await store.upload(store.url(`/api/video?month=${target}`), file, "application/octet-stream");
        uploading.delete(target);
        // Saved, or a file was chosen instead. A take made during the upload is left waiting.
        if (drafts.get(target) === waiting) {
          drafts.delete(target);
          if (waiting || onServer) await queue(target, () => store.videoDrafts && store.request("/api/video/remove", {year: store.year, month: target, draft: true}));
        }
        if (dialog.open && month === target) dialog.close();
        await store.refreshVideos();
        render();
        toast(replaced ? `${name(target)}'s video was replaced` : `${name(target)} video saved to your journal`, replaced ? () => undo(target, replaced) : null);
      } catch (error) {
        uploading.delete(target);
        const why = store.localClip || error.status ? error.message : "Goalbook couldn't be reached.";
        if (dialog.open && month === target) show(screen, `Not saved: ${why}`);
        toast(`Video not saved: ${why}`);
      }
    }

    async function undo(target, token) {
      try {
        await store.request("/api/video/undo", {year: store.year, month: target, undo: token});
        await store.refreshVideos();
        render();
      } catch (error) { toast(`Undo failed: ${error.message}`); }
    }

    let sure = false;
    async function discard(control) {
      if (!sure) {
        sure = true;
        control.textContent = "Yes, discard it";
        return;
      }
      const target = month;
      drafts.delete(target);
      await queue(target, () => store.videoDrafts && store.request("/api/video/remove", {year: store.year, month: target, draft: true}));
      await store.refreshVideos();
      render();
      if (!dialog.open || month !== target) return;
      if (saved()[target]) play(); else dialog.close();
    }

    async function remove() {
      const target = month;
      try {
        if (store.localClip && !confirm("Remove this video from the journal? Existing Drive backups are kept.")) return;
        const {removed} = store.localClip ? await store.localClip(target, null) : await store.request("/api/video/remove", {year: store.year, month: target});
        dialog.close();
        await store.refreshVideos();
        render();
        toast("Video removed", removed ? () => undo(target, removed) : null);
      } catch (error) { show(screen, `Not removed: ${error.message}`); }
    }

    function open(target, how) {
      month = target;
      $("video-title").textContent = month.length === 2 ? `${name(month)}: I'm thankful for…` : name(month);
      $("video-prompt").textContent = month.length === 2 ? prompt : month.startsWith("letter")
        ? "What would you like your future self to remember?" : "What surprised you? What would you tell your past self?" ;
      $("video-message").textContent = "";
      dialog.showModal();
      if (drafts.has(month)) review();
      else if (waitingOnServer()[month]) fetchDraft(month);
      else if (how === "play" && saved()[month]) play();
      else openCamera();
    }

    async function fetchDraft(target) {
      release();
      clearPlayer();
      show("asking", "Getting your unsaved recording…");
      const mine = attempt;
      try {
        const response = await fetch(mediaUrl(`/videos/${store.year}-${target}?draft=1`));
        if (!response.ok) throw new Error("unavailable");
        const blob = await response.blob();
        if (mine !== attempt || !dialog.open || store.stopped) return;
        stored.add(blob);
        drafts.set(target, blob);
        review();
      } catch {
        if (mine === attempt && dialog.open) show("blocked", "That recording couldn't be opened. Try again, or choose a file.");
      }
    }

    function pick(target) {
      choosing = target;
      $("video-input").click();
    }

    document.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button || (!store.localClip && !store.state)) return;
      const d = button.dataset;
      if (d.videoRecord) open(d.videoRecord, "record");
      else if (d.videoOpen) open(d.videoOpen, "play");
      else if (d.videoFile) pick(d.videoFile);
      else if (d.videoDo === "file") pick(month);
      else if (d.videoDo === "record") record();
      else if (d.videoDo === "stop") release();
      else if (d.videoDo === "again") openCamera(); // the last take is kept until the next one ends
      else if (d.videoDo === "save" && drafts.has(month)) send(month, drafts.get(month));
      else if (d.videoDo === "remove") remove();
      else if (d.videoDo === "discard") discard(button);
    });

    $("video-input").addEventListener("change", event => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file || !choosing) return;
      if (store.localClip && saved()[choosing] && !confirm("Replace this journal video? Existing Drive backups are kept.")) return;
      if (dialog.open) { release(); clearPlayer(); show("blocked"); }
      send(choosing, file);
    });

    player.addEventListener("error", () => {
      if (dialog.open && screen === "play" && player.getAttribute("src")) {
        $("video-message").textContent = "This browser can't play that format. Download it to watch, or open Goalbook in Safari.";
      }
    });

    // Closing always switches the camera off.
    dialog.addEventListener("close", () => {
      if (dialog.open) return; // reopened before this event arrived
      release();
      clearPlayer();
    });
    addEventListener("pagehide", release);
    addEventListener("beforeunload", event => {
      if (store.stopped || !(uploading.size || recorder || [...drafts.values()].some(blob => !stored.has(blob)))) return;
      event.preventDefault();
      event.returnValue = "";
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden || store.device !== "phone" || !stream) return;
      const wasRecording = !!recorder;
      release();
      if (!wasRecording && dialog.open) show("blocked", "The camera was switched off while you were away.");
    });

    api.busy = () => !!recorder || (dialog.open && !player.paused && !player.ended && !player.srcObject);
    /* Before a lock: stop recording and make sure every take is on the laptop. True when none would be lost. */
    api.settle = async () => {
      release();
      if (stopping && !(await Promise.race([stopping.then(() => true), new Promise(done => setTimeout(() => done(false), 4000))]))) return false;
      await Promise.all([...drafts.keys()].map(stash));
      return !store.videoDrafts || [...drafts.values()].every(blob => stored.has(blob));
    };
    api.wipe = () => {
      release();
      clearPlayer();
      drafts.clear();
    };
  }

  const api = root.Videos = {tile, start, pending: key => drafts.has(key) || !!waitingOnServer()[key], wipe() {}, busy: () => false, settle: async () => true, has: month => !!saved()[month], months: () => Object.keys(saved()).filter(k => k.length === 2).sort()};
})(globalThis);
