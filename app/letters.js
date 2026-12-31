"use strict";
(root => {
  const {esc, yearOf} = root.Core;
  const now = () => new Date().getFullYear();
  let year, clips, unavailable = false, selected = false;
  const january = date => date.getMonth() === 0 && date.getDate() <= 7;

  // Keep a single thread archive in the first plan, even when another year has started.
  function panel(state) {
    if (yearOf(state) !== 2027)
      return '<p><a class="button" href="/?year=2027#journal">Open Time Capsule · all years</a></p>';
    if (!selected && january(new Date()) && (state.letters?.[now()-1]?.sent || clips?.has("letter"+(now()-1))))
      year = now()-1;
    const entry = state.letters?.[year] || {};
    const past = year < now(), sent = entry.sent, next = year + 1;
    const options = [];
    for (let y = Math.min(now(), 2099); y >= 2000; y--) {
      const note = state.letters?.[y];
      const status = note?.reply?.trim() ? "Answered" : note?.sent ? y < now() ? "Open" : "Sent" :
        clips?.has("letter"+y) ? "Video" : note?.message ? "Draft" : "";
      options.push(`<option value="${y}" ${year === y ? "selected" : ""}>${y} → ${y+1}${status ? " · "+status : ""}</option>`);
    }
    const box = (field, hint) => `<textarea rows="3" class="notes" data-letter="${field}" data-k="letter-${field}" maxlength="10000" aria-label="${hint}" placeholder="${hint}">${esc(entry[field] || "")}</textarea>`;
    function video(kind) {
      if (!clips || unavailable) return "";
      const key = kind + year, original = kind === "letter";
      if (clips.pending(key) || clips.has(key))
        return `<button class="button" data-video-open="${key}">${clips.pending(key) ? "Review recording" : original ? "Watch my "+year+" video" : "Watch my reaction"}</button>`;
      return `<button class="button" data-video-record="${key}">${root.Views.icon("video")}${original ? "Record message" : "Record reaction"}</button>
        <button class="link" data-video-file="${key}">${original ? "Upload "+year+" video" : "Upload reaction"}</button>`;
    }
    const ready = state.letters?.[now()-1];
    return `<section class="panel capsule">
      <div class="capsule-top"><h2>Time Capsule</h2><select aria-label="Message year" data-k="capsule-year" id="capsule-year">${options.join("")}</select></div>
      ${year !== now()-1 && ready?.sent && !ready.reply?.trim() ? `<button class="link" data-read-letter>Open your message from ${now()-1}</button>` : ""}
      <div class="capsule-pair"><div><h3>From my ${year} self</h3>
      ${sent ? `<p class="letter-text">${esc(entry.message || "")}</p>` : box("message", "Dear "+next+" me, what do I hope you remember?")}
      <div class="capsule-actions">${sent ? '<button class="link" data-send-letter="edit">Edit message</button>' :
        `<button class="button primary" data-send-letter="send">${past ? "Save message" : "Send to "+next+" me"}</button>`}${video("letter")}</div></div>
      <div><h3>My reply in ${next}</h3>
      ${past ? box("reply","What changed? What would I tell my "+year+" self?") +
        `<div class="capsule-actions">${video("reaction")}<small>Replies save as you type.</small></div>` :
        `<p>${sent ? "Message sent. " : ""}Come back to this journal on January 1, ${next} to write back or record a reaction.</p><button class="link" data-read-letter>Go to my ${year-1} message</button>`}
      </div></div>
      ${root.Online?.media?.controls() || ""}
      <small>${root.Online ? (unavailable ? "Media storage unavailable. Allow site storage and reload." : "") :
        "Videos stay on your computer. Full .goalbook backups include them."} Written messages and replies save with your plan.</small>
      </section>`;
  }

  function start({store,render,toast}) {
    year = now();
    clips = root.Videos;
    if (root.Online) root.Online.openLibrary(root.Online,render,toast).then(shelf => {
      root.Online.media = shelf;
      root.Videos = root.CapsuleVideos;
      clips = root.CapsuleVideos;
      clips.start({store:shelf,render,toast});
      render();
    }).catch(error => { console.warn(error); unavailable = true; render(); });
    if (new Date().getMonth() !== 11 && store.state.letters?.[year-1]?.sent && !store.state.letters[year-1].reply?.trim()) year--;
    function change(field, value) {
      selected = true;
      store.update(state => {
        state.letters ??= {};
        (state.letters[year] ??= {})[field] = value;
      });
    }
    document.addEventListener("input", ({target}) => {
      if (target.dataset.letter) change(target.dataset.letter, target.value);
    });
    document.addEventListener("change", ({target}) => {
      if (target.id === "capsule-year") { selected = true; year = Number(target.value); render(); }
    });
    document.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.hasAttribute("data-read-letter")) { selected = true; year = now()-1; render(); return; }
      const action = button.dataset.sendLetter;
      if (!action) return;
      if (action === "send" && !store.state.letters?.[year]?.message?.trim()) {
        toast("Write a message first. Videos save separately.");
        return;
      }
      change("sent", action === "send");
      render();
    });
  }
  function featured(state, date = new Date()) {
    return date.getMonth() === 11 || january(date) ? panel(state) : "";
  }
  root.Letters = {panel,start,featured};
})(globalThis);
