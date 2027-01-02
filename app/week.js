"use strict";
/* The week: daily habits with streaks, a top 3 for the week, and the Sunday check-in.
 * Weeks run Monday to Sunday and are keyed by their Sunday, the check-in day.
 *   state.daily = {habits: [{id, text}], days: {"2027-03-14": {habitId: true}}}
 *   state.weeks = {"2027-03-14": {top1..3, done1..3, wins, rating 1-5, checked}} */
(root => {
  const C = root.Core, esc = C.esc;
  const DAY = 864e5;
  const parse = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const iso = date => C.isoDate(date);
  const add = (key, days) => iso(new Date(parse(key).getTime() + days * DAY));
  /* The Sunday that ends the week holding this day. */
  const sunday = (key = iso(new Date())) => add(key, (7 - parse(key).getDay()) % 7);
  const daysOf = end => [-6, -5, -4, -3, -2, -1, 0].map(n => add(end, n));
  const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayName = key => SHORT[parse(key).getDay()];
  const pretty = (key, opts = {month: "short", day: "numeric"}) => parse(key).toLocaleDateString("en-US", opts);
  const inYear = (key, year) => { const y = Number(key.slice(0, 4)); return y >= year - 1 && y <= year + 1; };

  const habits = state => state.daily?.habits || [];
  const ticked = (state, habit, day) => state.daily?.days?.[day]?.[habit] === true;
  const week = (state, end) => state.weeks?.[end] || {};

  /* Days in a row up to today. Today not ticked yet doesn't break it: the day isn't over. */
  function streak(state, habit, today = iso(new Date())) {
    let day = ticked(state, habit, today) ? today : add(today, -1), n = 0;
    while (ticked(state, habit, day) && n < 1200) { n++; day = add(day, -1); }
    return n;
  }
  function longest(state, habit = null) {
    const list = habit ? [habit] : habits(state).map(h => h.id);
    let best = 0;
    for (const id of list) {
      const days = Object.keys(state.daily?.days || {}).filter(d => ticked(state, id, d)).sort();
      let run = 0, prev = null;
      for (const d of days) { run = prev && add(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
    }
    return best;
  }
  const ticks = state => Object.values(state.daily?.days || {}).reduce((n, day) => n + Object.values(day).filter(v => v === true).length, 0);
  const checkIns = state => Object.keys(state.weeks || {}).filter(k => state.weeks[k].checked).sort();
  /* Most check-ins in a row, Sunday after Sunday. */
  function checkInRun(state) {
    let best = 0, run = 0, prev = null;
    for (const k of checkIns(state)) { run = prev && add(prev, 7) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; }
    return best;
  }
  const bestNow = state => Math.max(0, ...habits(state).map(h => streak(state, h.id)));

  const flame = n => (n ? `<span class="streak${n >= 7 ? " hot" : ""}" title="${n}-day streak">🔥 ${n}</span>` : `<span class="streak cold" title="No streak yet">–</span>`);
  const tick = (h, day, on, today, label) => `<button class="day-dot${on ? " on" : ""}${day === today ? " today" : ""}${day > today ? " later" : ""}" type="button" data-daily="${esc(h.id)}" data-day="${day}" data-k="dd-${esc(h.id)}-${day}" aria-pressed="${on}" ${day > today ? "disabled" : ""} aria-label="${esc(`${h.text}, ${label}`)}">${on ? "✓" : ""}</button>`;

  const SUGGEST = ["Drink enough water", "Move for 20 minutes", "Read for 10 minutes", "No phone in bed", "Write one line in a journal"];

  /* ---------- The Week page ---------- */
  function page({state, period, cal}) {
    const today = iso(new Date()), end = period || sunday(today), days = daysOf(end), w = week(state, end);
    const next = add(end, 7), prev = add(end, -7), year = C.yearOf(state);
    const isNow = end === sunday(today), isSunday = parse(today).getDay() === 0;
    const list = habits(state);
    const nav = `<div class="week-nav">${inYear(prev, year) ? `<a class="round" href="#w${prev}" data-k="week-prev" aria-label="Previous week">${root.Views.icon("left")}</a>` : ""}` +
      `${isNow ? "" : `<a class="link" href="#week" data-k="week-now">This week</a>`}` +
      `${inYear(next, year) ? `<a class="round" href="#w${next}" data-k="week-next" aria-label="Next week">${root.Views.icon("right")}</a>` : ""}</div>`;
    const head = `<header class="page-head"><div><h1>${isNow ? "This week" : `Week of ${pretty(days[0])}`}</h1><p>${pretty(days[0])} – ${pretty(end, {month: "short", day: "numeric", year: "numeric"})}. Daily habits, your top 3, and a Sunday check-in.</p></div>${nav}</header>`;

    const top = [1, 2, 3].map(n => `<li class="top-item${w[`done${n}`] ? " done" : ""}"><input class="check" type="checkbox" id="top-${n}" data-week-done="${n}" data-week="${end}" data-k="top-done-${n}" ${w[`done${n}`] ? "checked" : ""} ${w[`top${n}`] ? "" : "disabled"} aria-label="Done: ${esc(w[`top${n}`] || `priority ${n}`)}">` +
      `<input class="top-text" type="text" maxlength="200" data-week="${end}" data-week-field="top${n}" data-k="top-${n}" value="${esc(w[`top${n}`] || "")}" placeholder="${["The one thing that matters most", "Second priority", "Third priority"][n - 1]}" aria-label="Priority ${n}"></li>`).join("");

    const grid = list.length ? `<div class="daily-wrap"><table class="daily"><thead><tr><th scope="col"><span class="sr-only">Habit</span></th>${days.map(d => `<th scope="col" class="${d === today ? "now" : ""}"><span>${dayName(d)}</span><small>${parse(d).getDate()}</small></th>`).join("")}<th scope="col" class="streak-col">🔥</th></tr></thead><tbody>` +
      list.map(h => `<tr><th scope="row"><span class="habit-name">${esc(h.text)}<span class="streak-inline">${flame(streak(state, h.id, today))}<button class="link remove-inline" type="button" data-daily-remove="${esc(h.id)}" data-k="dr2-${esc(h.id)}" aria-label="Remove daily habit: ${esc(h.text)}">Remove</button></span></span><button class="mini" type="button" data-daily-remove="${esc(h.id)}" data-k="dr-${esc(h.id)}" aria-label="Remove daily habit: ${esc(h.text)}" title="Remove">${root.Views.icon("close")}</button></th>` +
        days.map(d => `<td>${tick(h, d, ticked(state, h.id, d), today, `${dayName(d)} ${pretty(d)}`)}</td>`).join("") + `<td class="streak-col">${flame(streak(state, h.id, today))}</td></tr>`).join("") + `</tbody></table></div>`
      : `<p class="empty">No daily habits yet. Pick a small one you can do every day.</p>`;
    const suggest = SUGGEST.filter(s => !list.some(h => h.text.toLowerCase() === s.toLowerCase())).slice(0, 4);
    const addForm = list.length < 30 ? `<form class="daily-add" data-daily-form><label class="sr-only" for="daily-new">New daily habit</label><input id="daily-new" maxlength="120" placeholder="Add a daily habit" autocomplete="off" data-k="daily-new"><button class="button" type="submit" data-k="daily-add">${root.Views.icon("plus")}Add</button></form>` +
      (suggest.length ? `<div class="chips suggestions">${suggest.map(s => `<button class="chip" type="button" data-daily-suggest="${esc(s)}" data-k="ds-${esc(s)}">${root.Views.icon("plus")}${esc(s)}</button>`).join("")}</div>` : "") : "";

    const rate = ["😞", "😕", "😐", "🙂", "🤩"].map((face, i) => `<button class="face${w.rating === i + 1 ? " on" : ""}" type="button" data-week-rating="${i + 1}" data-week="${end}" data-k="rate-${i + 1}" aria-pressed="${w.rating === i + 1}" aria-label="${["Rough", "Meh", "Okay", "Good", "Great"][i]} week">${face}</button>`).join("");
    const nw = week(state, next);
    const doneTop = [1, 2, 3].filter(n => w[`top${n}`]).map(n => `<li class="${w[`done${n}`] ? "ok" : ""}">${w[`done${n}`] ? "✓" : "○"} ${esc(w[`top${n}`])}</li>`).join("");
    const priorities = [1,2,3].filter(n => String(w[`top${n}`] || "").trim());
    const kept = days.reduce((n,d) => n + list.filter(h => ticked(state,h.id,d)).length, 0);
    const summary = `<p class="week-summary">${priorities.length ? `${priorities.filter(n => w[`done${n}`]).length} of ${priorities.length} priorities complete` : "No priorities set"} · ${C.plural(kept, "habit check")}</p>`;
    const checkin = `<section class="panel checkin${isNow && isSunday && !w.checked ? " due" : ""}${w.checked ? " finished" : ""}" id="sunday">` +
      `<div class="section-title"><h2>${w.checked ? "Check-in done ✓" : "Sunday check-in"}</h2>${w.checked ? "" : `<span class="hint">${isNow && isSunday ? "It's check-in day" : "About 5 minutes, best on Sunday"}</span>`}</div>` +
      summary + `<h3 class="step">1. How did the week go?</h3><div class="faces" role="group" aria-label="How did the week go?">${rate}</div>` +
      (doneTop ? `<h3 class="step">2. Your top 3</h3><ul class="review-top">${doneTop}</ul>` : "") +
      `<h3 class="step">${doneTop ? 3 : 2}. Wins and lessons</h3><textarea class="notes week-notes" rows="4" maxlength="4000" data-week="${end}" data-week-field="wins" data-k="week-wins" placeholder="What went well? What would you do differently?" aria-label="Wins and lessons">${esc(w.wins || "")}</textarea>` +
      `<h3 class="step">${doneTop ? 4 : 3}. Next week's top 3</h3><div class="next-top">${[1, 2, 3].map(n => `<input type="text" maxlength="200" data-week="${next}" data-week-field="top${n}" data-k="next-top-${n}" value="${esc(nw[`top${n}`] || "")}" placeholder="Priority ${n}" aria-label="Next week, priority ${n}">`).join("")}</div>` +
      `<div class="dialog-actions">${w.checked ? `<button class="button" type="button" data-week-check="${end}" data-k="week-reopen">Reopen</button>` : `<button class="button primary" type="button" data-week-check="${end}" data-k="week-finish">Finish check-in</button>`}</div></section>`;

    return head + `<div class="week-grid"><div class="stack"><section class="panel"><div class="section-title"><h2>Daily habits</h2><span class="hint">Tap a day to tick it</span></div>${grid}${addForm}</section>` +
      `<section class="panel"><div class="section-title"><h2>Top 3 this week</h2></div><p class="lede">Three things that would make this week a win.</p><ul class="top-list">${top}</ul></section></div>${checkin}</div>`;
  }

  /* ---------- The card on the Voyage page ---------- */
  function card(state) {
    const today = iso(new Date()), end = sunday(today), w = week(state, end), list = habits(state);
    const last = add(end, -7), missed = parse(today).getDay() !== 0 && !week(state, last).checked && Object.keys(state.weeks || {}).length > 0 && parse(today).getDay() <= 2;
    const isSunday = parse(today).getDay() === 0;
    const today3 = [1, 2, 3].filter(n => w[`top${n}`]);
    const best = bestNow(state);
    const todayRow = list.length ? `<ul class="today-habits">${list.map(h => { const on = ticked(state, h.id, today); return `<li>${tick(h, today, on, today, "today")}<span>${esc(h.text)}</span>${flame(streak(state, h.id, today))}</li>`; }).join("")}</ul>`
      : `<p class="lede"><a href="#week" class="link">Add a daily habit</a>, like a 20-minute walk.</p>`;
    const cta = isSunday && !w.checked ? `<a class="button sun" href="#week" data-jump="checkin" data-k="week-checkin">It's Sunday: do your check-in${root.Views.icon("right")}</a>`
      : missed ? `<a class="button" href="#w${last}" data-jump="checkin" data-k="week-missed">Catch up on last week's check-in</a>` : "";
    return `<section class="panel week-card"><div class="section-title"><h2>Today</h2><a class="link" href="#week" data-k="week-open">This week${root.Views.icon("right")}</a></div>` +
      `<div class="week-card-grid"><div><h3 class="step">Daily habits ${best ? `<span class="streak hot">🔥 ${best}</span>` : ""}</h3>${todayRow}</div>` +
      `<div><h3 class="step">Top 3 this week</h3>${today3.length ? `<ul class="review-top">${today3.map(n => `<li><label class="today-task"><input type="checkbox" class="check" data-week-done="${n}" data-week="${end}" data-k="priority-${n}" ${w[`done${n}`] ? "checked" : ""}>${esc(w[`top${n}`])}</label></li>`).join("")}</ul>` : `<p class="lede">Pick three priorities on the <a class="link" href="#week">Week</a> page.</p>`}</div></div>${cta}</section>`;
  }

  root.Week = {page, card, tick, sunday, add, daysOf, streak, longest, ticks, checkIns, checkInRun, bestNow, habits, iso, inYear};
})(globalThis);
