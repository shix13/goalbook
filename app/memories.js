"use strict";
/* Journal photos, important dates, carry-over, check-in nudge and year in review. */
(root => {
  const C = root.Core, A = root.Art, {MONTHS, esc, mkey} = C;
  const PER_MONTH = 100;
  const shortDay = new Intl.DateTimeFormat(undefined, {weekday: "short", month: "short", day: "numeric"});
  const asDate = iso => new Date(`${iso}T12:00:00`);
  const photos = state => root.Online ? root.Online.media?.photos || {} : state.photos || {};
  const photosOf = (state, month) => photos(state)[month] || [];
  const sorted = events => [...events].sort((a, b) => `${a.date}${a.time || ""}`.localeCompare(`${b.date}${b.time || ""}`));

  const listed = words => words.length > 2 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words.join(" and ");

  const mediaUrl = path => (root.Pin ? root.Pin.url(path) : path);

  function image(id) {
    if (!root.Online) return `src="${esc(mediaUrl(`/photos/${id}.jpg`))}"`;
    const url = root.Online.media.thumbnail(id);
    return `data-media="${esc(id)}" ${url ? `src="${esc(url)}"` : ""}`;
  }

  function gallery(state, month) {
    if (root.Online && !root.Online.media) return "";
    const name = MONTHS[Number(month) - 1];
    return `<div class="gallery">${photosOf(state, month).map((photo, i) =>
      `<button class="photo" data-photo="${photo.id}" data-photo-month="${month}" data-k="photo-${month}-${photo.id}" aria-label="Open ${esc(photo.caption || `photo ${i + 1} from ${name}`)}"><img ${image(photo.id)} alt="" loading="lazy"></button>`).join("")}` +
      `<button class="photo-add" data-photo-add="${month}" data-k="photo-add-${month}" aria-label="Add photos to ${name}">${root.Views.icon("photo")}<span>Add photos</span></button></div>`;
  }

  /* spot keeps ids apart where the same date is shown twice on a page. */
  function eventRow(event, year, spot = "") {
    const id = `event-${spot}${event.id}`;
    const day = asDate(event.date), left = Math.round((day - asDate(C.isoDate())) / 864e5);
    const when = left === 0 ? "Today" : left === 1 ? "Tomorrow" : left > 1 && left <= 14 ? `In ${left} days` : left < 0 && !event.done ? "Passed" : "";
    const details = [shortDay.format(day) + (day.getFullYear() === year ? "" : ` ${day.getFullYear()}`), event.time, when].filter(Boolean).join(", ");
    return `<li class="event ${event.done ? "done" : ""}"><input class="check" type="checkbox" id="${id}" data-event="${event.id}" data-k="${id}" ${event.done ? "checked" : ""}>` +
      `<span class="event-day q${C.quarterOf(day.getMonth() + 1)}" aria-hidden="true"><b>${day.getDate()}</b>${MONTHS[day.getMonth()].slice(0, 3)}</span>` +
      `<div class="event-body"><label for="${id}">${esc(event.title)}</label><small>${esc(details)}</small></div>` +
      `<button class="mini" data-event-delete="${event.id}" data-k="${id}-delete" aria-label="Delete ${esc(event.title)}">${root.Views.icon("close")}</button></li>`;
  }

  function upcoming(state) {
    const today = C.isoDate(), next = sorted(state.events || []).filter(e => !e.done && e.date >= today).slice(0, 4);
    if (!next.length) return "";
    return `<section class="panel coming"><div class="section-title"><h2>Coming up</h2><a class="link" href="#dates">Calendar${root.Views.icon("right")}</a></div><ul>${next.map(e => eventRow(e, C.yearOf(state))).join("")}</ul></section>`;
  }

  function monthDates(state, month) {
    const list = sorted((state.events || []).filter(e => e.date.startsWith(`${C.yearOf(state)}-${month}`)));
    if (!list.length) return "";
    return `<section class="panel"><div class="section-title"><h2>Important dates</h2><a class="link" href="#dates">Calendar${root.Views.icon("right")}</a></div><ul>${list.map(e => eventRow(e, C.yearOf(state))).join("")}</ul></section>`;
  }

  function checkIn(state, cal, today = new Date()) {
    const month = cal.phase === "after" ? 12 : cal.phase === "during" && cal.month > 1 && today.getDate() <= 10 ? cal.month - 1 : 0;
    const year = C.yearOf(state), before = C.carried();
    // For the first days of January, last year's December is the month to close out.
    if (!month && cal.phase === "during" && cal.month === 1 && today.getDate() <= 10 && before?.decemberMissing?.length) {
      return `<a class="nudge" href="/?year=${before.year}#m12"><b>Close out December ${year - 1}.</b><span>Add your ${listed(before.decemberMissing)} while it's fresh.</span>${root.Views.icon("right")}</a>`;
    }
    if (!month) return "";
    const key = mkey(month), missing = [];
    // Someone who only just started has nothing to close out.
    const used = Object.keys(state.finances).some(m => m <= key) || Object.entries(state.notes).some(([m, t]) => m <= key && t?.trim()) ||
      state.goals.some(g => g.done && (g.scope === "month" || g.scope === "habit") && g.period <= key) || Object.keys(photos(state)).some(m => m <= key);
    if (!used) return "";
    if ((state.finances[key]?.cash ?? state.finances[key]?.netWorth ?? null) === null) missing.push("money check-in");
    if (root.Videos && !root.Videos.has(key)) missing.push("thankful video");
    if (!state.notes[key]?.trim()) missing.push("reflection");
    if (!missing.length) return "";
    return `<a class="nudge" href="#m${key}" ${missing[0] === "money check-in" ? 'data-jump="check-in"' : ""}><b>Close out ${MONTHS[month - 1]}.</b><span>Add your ${listed(missing)} while it's fresh.</span>${root.Views.icon("right")}</a>`;
  }

  function carryButton(state, month, cal) {
    const n = Number(month);
    if (n === 12 || cal.phase === "before" || n > cal.month) return "";
    const open = state.goals.filter(g => g.scope === "month" && g.period === month && !g.done).length;
    return open ? `<button class="link carry" data-carry="${month}" data-k="carry">Move ${open} unfinished to ${MONTHS[n]}${root.Views.icon("right")}</button>` : "";
  }

  /* Every date as a list, under the calendar. */
  function dateLists(state) {
    const year = C.yearOf(state), today = C.isoDate(), all = sorted(state.events || []);
    const later = all.filter(e => e.date >= today && !e.done), earlier = all.filter(e => e.date < today || e.done);
    const list = (title, items) => items.length ? `<section class="panel dates-list"><div class="section-title"><h2>${title}</h2></div><ul>${items.map(e => eventRow(e, year)).join("")}</ul></section>` : "";
    return list("Ahead", later) + list("Done and past", earlier);
  }

  function review({state, years}) {
    const set = scope => state.goals.filter(g => g.scope === scope), money = C.books(state);
    const total = Object.values(photos(state)).reduce((sum, list) => sum + list.length, 0);
    const wins = state.goals.filter(g => g.done && (g.scope === "annual" || g.scope === "quarter"));
    const figure = (value, label, secret = "") => `<div class="review-stat"><strong class="${secret}">${value}</strong><span>${label}</span></div>`;
    const months = MONTHS.map((name, i) => {
      const key = mkey(i + 1), video = root.Videos?.has(key), list = root.Views.inMonth(state, i + 1), note = state.notes[key]?.trim(), photos = photosOf(state, key);
      if (!note && !video && !photos.length && !C.count(list)) return "";
      return `<section class="panel review-month"><div class="review-head">${A.thumb(i, C.percent(list))}<div><h2>${name}</h2><small>${C.count(list)} of ${list.length} done</small></div></div>` +
        (video ? root.Videos.tile(key) : "") +
        (note ? `<p class="review-note">${esc(note)}</p>` : "") +
        (photos.length ? `<div class="review-photos">${photos.map(p => `<figure><img ${image(p.id)} alt="${esc(p.caption || `Photo from ${name}`)}">${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}</figure>`).join("")}</div>` : "") + "</section>";
    }).join("");
    return `<header class="page-head"><div><h1>Your ${C.yearOf(state)} story</h1><p>Everything you finished, wrote and photographed, ready to keep.</p></div><button class="button primary" id="review-print" data-k="review-print">Print or save as PDF</button></header>` +
      root.Years.card(state, years) + `<div class="review-stats">${figure(`${C.count(set("annual"))}/${set("annual").length}`, "annual goals")}${figure(C.count(set("month")), "actions done")}${figure(C.count(set("habit")), "habit months")}${figure(total, total === 1 ? "photo" : "photos")}${root.Videos?.months().length ? figure(root.Videos.months().length, root.Videos.months().length === 1 ? "thankful video" : "thankful videos") : ""}${figure(C.money(money.saved), "saved")}</div>` +
      (wins.length ? `<section class="panel wins"><div class="section-title"><h2>What you achieved</h2></div><ul>${wins.map(g => `<li>${esc(g.text)}</li>`).join("")}</ul></section>` : "") +
      (months ? `<div class="review-months">${months}</div>` : '<p class="empty">Your story writes itself as you check off goals, write in the journal and add photos.</p>');
  }

  function calendarFile(events) {
    const text = s => String(s).replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
    const fold = line => {
      // Calendar lines may hold 75 bytes, and a character must not be split.
      const out = [];
      let current = "", size = 0;
      for (const ch of line) {
        const code = ch.codePointAt(0), bytes = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
        if (size + bytes > 73) { out.push(current); current = " "; size = 1; }
        current += ch;
        size += bytes;
      }
      return [...out, current].join("\r\n");
    };
    const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Goalbook//Planner//EN", "CALSCALE:GREGORIAN"];
    for (const event of events) {
      const day = event.date.replace(/-/g, "");
      lines.push("BEGIN:VEVENT", `UID:${event.id}@goalbook.local`, `DTSTAMP:${stamp}`,
        event.time ? `DTSTART:${day}T${event.time.replace(":", "")}00` : `DTSTART;VALUE=DATE:${day}`,
        `SUMMARY:${text(event.title)}`, "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${text(event.title)}`, "TRIGGER:-P1D", "END:VALARM", "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return `${lines.map(fold).join("\r\n")}\r\n`;
  }

  root.Memories = {busy: () => false, gallery, upcoming, monthDates, checkIn, carryButton, eventRow, sorted, dateLists, review, calendarFile, start};

  function start({store, render, toast, download}) {
    const $ = id => document.getElementById(id);
    let addingTo = null, shown = null, batches = 0;
    root.Memories.busy = () => batches > 0;

    async function addPhotos(month, files) {
      batches++;
      try { await addBatch(month, files); } finally { batches--; }
    }

    async function addBatch(month, files) {
      if (!month || !files.length) return;
      let added = 0, repeats = 0;
      const failed = [];
      toast(files.length === 1 ? "Adding photo…" : `Adding ${files.length} photos…`);
      for (const file of files) {
        if (photosOf(store.state, month).length >= PER_MONTH) { toast(`${MONTHS[Number(month) - 1]} already has ${PER_MONTH} photos, the most it can hold.`); return; }
        let blob;
        try { blob = await root.Images.toJpeg(file); } catch { failed.push(file.name || "one image"); continue; }
        try {
          if (root.Online) {
            await root.Online.media.addPhoto(month,blob);
            added++;
            render();
            continue;
          }
          const {id} = await store.upload("/api/photo", blob, "image/jpeg");
          if (photosOf(store.state, month).some(p => p.id === id)) { repeats++; continue; }
          store.update(state => { state.photos ??= {}; (state.photos[month] ??= []).push({id, caption: ""}); });
          added++;
          render();
        } catch (error) {
          toast(`Photo not saved: ${error.message}`);
          return;
        }
      }
      if (failed.length) toast(`Could not open ${failed.join(", ")}. Use JPG or PNG (HEIC works in Safari).`);
      else toast(added ? `${C.plural(added, "photo")} added to ${MONTHS[Number(month) - 1]}` : repeats ? "That photo is already in this month" : "No photos added");
    }

    function show(month, id) {
      const list = photosOf(store.state, month), index = list.findIndex(p => p.id === id);
      if (index < 0) return;
      shown = {month, id};
      if (root.Online) {
        $("photo-full").dataset.media = id;
        $("photo-full").removeAttribute("src");
        const url = root.Online.media.photoURL(id);
        if (url) $("photo-full").src = url;
      } else $("photo-full").src = mediaUrl(`/photos/${id}.jpg`);
      $("photo-full").alt = list[index].caption || `Photo from ${MONTHS[Number(month) - 1]}`;
      $("photo-caption").value = list[index].caption || "";
      $("photo-count").textContent = `${MONTHS[Number(month) - 1]}, ${index + 1} of ${list.length}`;
      $("photo-prev").disabled = index === 0;
      $("photo-next").disabled = index === list.length - 1;
      if (!$("photo-dialog").open) $("photo-dialog").showModal();
    }

    function step(direction) {
      if (!shown) return;
      const list = photosOf(store.state, shown.month), to = list[list.findIndex(p => p.id === shown.id) + direction];
      if (to) show(shown.month, to.id);
    }

    function removePhoto() {
      const {month, id} = shown, list = photosOf(store.state, month), index = list.findIndex(p => p.id === id);
      $("photo-dialog").close();
      if (index < 0) return;
      if (root.Online) {
        if (confirm("Remove this photo from the journal? Existing Drive backups are kept."))
          root.Online.media.localClip(id,null).then(render).catch(e=>toast(e.message));
        return;
      }
      const removed = list[index];
      store.update(state => state.photos[month].splice(index, 1));
      render();
      toast("Photo removed", () => {
        store.update(state => {
          state.photos ??= {};
          const target = (state.photos[month] ??= []);
          if (!target.some(p => p.id === id)) target.splice(index, 0, removed);
        });
        render();
      });
    }

    document.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button || !store.state) return;
      const d = button.dataset;
      if (d.photoAdd) { addingTo = d.photoAdd; $("photo-input").click(); }
      else if (d.photo) show(d.photoMonth, d.photo);
      else if (button.id === "photo-prev") step(-1);
      else if (button.id === "photo-next") step(1);
      else if (button.id === "photo-delete") removePhoto();
      else if (button.id === "review-print") print();
      else if (button.id === "calendar-export") {
        const events = sorted(store.state.events || []).filter(e => !e.done && e.date >= C.isoDate());
        download(new Blob([calendarFile(events)], {type: "text/calendar"}), `goalbook-${store.year}-dates.ics`);
        toast("Open the downloaded file to add these to Calendar");
      } else if (d.eventDelete) {
        const removed = store.state.events.find(e => e.id === d.eventDelete);
        if (!removed) return;
        store.update(state => { state.events = state.events.filter(e => e.id !== removed.id); });
        render();
        toast("Date deleted", () => { store.update(state => { state.events ??= []; if (!state.events.some(e => e.id === removed.id)) state.events.push(removed); }); render(); });
      } else if (d.carry) {
        const from = d.carry, to = mkey(Number(from) + 1);
        const ids = store.state.goals.filter(g => g.scope === "month" && g.period === from && !g.done).map(g => g.id);
        const move = target => { store.update(state => { for (const g of state.goals) if (ids.includes(g.id)) g.period = target; }); render(); };
        move(to);
        toast(`Moved ${C.plural(ids.length, "action")} to ${MONTHS[Number(to) - 1]}`, () => move(from));
      }
    });

    document.addEventListener("submit", event => {
      if (event.target.id !== "date-form") return;
      event.preventDefault();
      const title = $("date-title").value.trim(), date = $("date-day").value, time = $("date-time").value.slice(0, 5);
      if (!title || !date) { toast("Add what it is and when."); return; }
      if ((store.state.events || []).length >= 1000) { toast("Goalbook holds up to 1,000 dates. Delete some first."); return; }
      store.update(state => (state.events ??= []).push({id: crypto.randomUUID(), title, date, time, done: false}));
      $("date-title").value = $("date-time").value = "";
      // Opens the day it landed on, so it can be seen.
      if (location.hash === `#c${date}`) render(); else location.hash = `c${date}`;
      $("date-title").focus();
      toast(`Added to ${shortDay.format(asDate(date))}`);
    });

    document.addEventListener("change", event => {
      const el = event.target;
      if (el.id === "photo-input") {
        const files = [...el.files];
        el.value = "";
        addPhotos(addingTo, files);
      } else if (el.dataset.event) {
        store.update(state => { const found = state.events?.find(e => e.id === el.dataset.event); if (found) found.done = el.checked; });
        render();
      }
    });

    $("photo-caption").addEventListener("input", event => {
      if (!shown) return;
      const {month, id} = shown, caption = event.target.value;
      if (root.Online) {
        root.Online.media.caption(id,caption).catch(e=>toast(e.message));
        return;
      }
      store.update(state => { const photo = state.photos?.[month]?.find(p => p.id === id); if (photo) photo.caption = caption; });
    });
    $("photo-dialog").addEventListener("keydown", event => {
      if (event.target.id === "photo-caption") return;
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    });
    $("photo-dialog").addEventListener("close", () => {
      const last = shown;
      shown = null;
      render();
      if (last) document.querySelector(`[data-k="photo-${last.month}-${last.id}"], [data-k="photo-add-${last.month}"]`)?.focus({preventScroll: true});
    });

    const dropTarget = event => event.target.closest?.("[data-photo-drop]");
    document.addEventListener("dragover", event => {
      if (![...(event.dataTransfer?.types || [])].includes("Files")) return;
      event.preventDefault(); // never let a dropped file replace the app
      for (const el of document.querySelectorAll(".dropping")) el.classList.remove("dropping");
      dropTarget(event)?.classList.add("dropping");
    });
    document.addEventListener("dragleave", event => {
      const target = dropTarget(event);
      if (target && !target.contains(event.relatedTarget)) target.classList.remove("dropping");
    });
    document.addEventListener("drop", event => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      const target = dropTarget(event);
      if (!target) return;
      target.classList.remove("dropping");
      addPhotos(target.dataset.photoDrop, [...event.dataTransfer.files]);
    });
    document.addEventListener("paste", event => {
      const month = event.target.dataset?.note, files = [...(event.clipboardData?.files || [])].filter(f => f.type.startsWith("image/"));
      if (!month || !files.length) return;
      // Spreadsheets put a picture beside the text. The text is what was meant.
      const text = event.clipboardData.getData("text/plain").trim();
      // Copying a file in Finder puts its name or address there, which still means the photo.
      const onlyNames = text.split(/\r?\n/).every(line => /^(file:|https?:)\S+$/i.test(line.trim()) ||
        files.some(f => f.name === line.trim()) || /^[^\t]{1,200}\.(jpe?g|png|heic|heif|gif|webp|tiff?|bmp)$/i.test(line.trim()));
      if (text && !onlyNames) return;
      event.preventDefault();
      addPhotos(month, files);
    });
  }
})(globalThis);
