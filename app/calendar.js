"use strict";
/* The calendar: a month at a glance, with important dates and daily habits, and one day open beside it.
 * It stores nothing of its own: dates live in state.events and habits in state.daily. */
(root => {
  const C = root.Core, {MONTHS, esc, mkey} = C, W = root.Week;
  const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const parse = key => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const long = key => parse(key).toLocaleDateString("en-US", {weekday: "long", month: "long", day: "numeric"});

  /* A real day that this plan can hold: its own year, and the one on either side. */
  function valid(key, year) {
    return /^\d{4}-\d{2}-\d{2}$/.test(key || "") && C.isoDate(parse(key)) === key && Math.abs(Number(key.slice(0, 4)) - year) <= 1;
  }
  const start = year => { const today = C.isoDate(); return valid(today, year) ? today : `${year}-01-01`; };

  /* Another month, on today if it holds today, otherwise on its first day. */
  function month(key, step, year) {
    const at = parse(`${key.slice(0, 7)}-01`), to = C.isoDate(new Date(at.getFullYear(), at.getMonth() + step, 1, 12)), today = C.isoDate();
    const day = to.slice(0, 7) === today.slice(0, 7) ? today : to;
    return valid(day, year) ? day : null;
  }

  /* Whole weeks, Monday to Sunday like the Week page. */
  function days(key) {
    const first = parse(`${key.slice(0, 7)}-01`), lead = (first.getDay() + 6) % 7, length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return Array.from({length: Math.ceil((lead + length) / 7) * 7}, (_, i) => C.isoDate(new Date(first.getFullYear(), first.getMonth(), 1 - lead + i, 12)));
  }

  function page({state, period}) {
    const year = C.yearOf(state), today = C.isoDate(), open = valid(period, year) ? period : start(year), ym = open.slice(0, 7);
    const events = root.Memories.sorted(state.events || []), habits = W.habits(state), byDay = new Map();
    for (const e of events) byDay.set(e.date, [...(byDay.get(e.date) || []), e]);
    const on = (id, day) => state.daily?.days?.[day]?.[id] === true;
    const ahead = events.some(e => e.date >= today && !e.done);

    const cell = day => {
      if (!valid(day, year)) return `<td><span class="cal-day out" aria-hidden="true"></span></td>`;
      const list = byDay.get(day) || [], kept = habits.filter(h => on(h.id, day)).length, n = parse(day).getDate(), shown = list.length > 2 ? 1 : 2;
      const said = [long(day), day === today ? "today" : "", list.length ? list.map(e => e.title + (e.done ? ", done" : "")).join(", ") : "", kept ? `${kept} of ${C.plural(habits.length, "habit")} done` : ""].filter(Boolean).join(". ");
      const chips = list.slice(0, shown).map(e => `<span aria-hidden="true" class="cal-chip q${C.quarterOf(Number(day.slice(5, 7)))}${e.done ? " done" : ""}${list.length === 1 ? " one" : ""}">${esc(e.title)}</span>`).join("") +
        (list.length > shown ? `<span class="cal-more" aria-hidden="true">+${list.length - shown} more</span>` : "");
      const dots = kept ? `<span class="cal-habits${kept === habits.length ? " all" : ""}">${kept === habits.length ? "✓" : ""}${kept}/${habits.length}</span>` : "";
      return `<td><a class="cal-day${day.slice(0, 7) === ym ? "" : " out"}${day === today ? " today" : ""}${day === open ? " open" : ""}" href="#c${day}" data-k="cal-${day}" ${day === open ? 'aria-current="date"' : ""}><span class="sr-only">${esc(said)}</span>` +
        `<span class="cal-top" aria-hidden="true"><b>${n}</b>${dots}</span>${chips}${list.length ? `<i class="cal-dot" aria-hidden="true"></i>` : ""}</a></td>`;
    };
    const all = days(open), rows = [];
    for (let i = 0; i < all.length; i += 7) rows.push(`<tr>${all.slice(i, i + 7).map(cell).join("")}</tr>`);
    const arrow = (to, dir, name) => to ? `<a class="round" href="#c${to}" data-k="cal-${dir}" aria-label="${name}">${root.Views.icon(dir)}</a>` : `<button class="round" type="button" disabled aria-label="${name}">${root.Views.icon(dir)}</button>`;
    const title = `${MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;
    const grid = `<section class="panel cal-panel"><div class="cal-head"><h2 id="cal-title">${title}</h2>` +
      `${ym === today.slice(0, 7) || !valid(today, year) ? "" : `<a class="link" href="#c${today}" data-k="cal-today">Today</a>`}${arrow(month(open, -1, year), "left", "Previous month")}${arrow(month(open, 1, year), "right", "Next month")}</div>` +
      `<table class="cal" aria-labelledby="cal-title"><thead><tr>${NAMES.map(n => `<th scope="col">${n}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></section>`;

    const list = byDay.get(open) || [], later = open > today;
    const ticks = habits.length && !later ? `<h3 class="step">Daily habits</h3><ul class="today-habits">${habits.map(h => `<li>${W.tick(h, open, on(h.id, open), today, long(open))}<span>${esc(h.text)}</span></li>`).join("")}</ul>` : "";
    const own = Number(open.slice(0, 4)) === year;
    const side = `<section class="panel cal-side"><div class="section-title"><h2>${open === today ? "Today" : long(open)}</h2>${own ? `<a class="link" href="#m${open.slice(5, 7)}" data-k="cal-month">${MONTHS[Number(open.slice(5, 7)) - 1]} goals${root.Views.icon("right")}</a>` : ""}</div>` +
      (list.length ? `<ul>${list.map(e => root.Memories.eventRow(e, year, "day")).join("")}</ul>` : `<p class="lede">Nothing on this day yet.</p>`) +
      `<form class="date-form cal-form" id="date-form"><div class="wide"><label for="date-title">Add a date</label><input id="date-title" data-k="date-title" maxlength="160" required placeholder="Dinner with family" autocomplete="off"></div>` +
      `<div><label for="date-day">Day</label><input id="date-day" data-k="date-day" type="date" required value="${open}" min="${year - 1}-01-01" max="${year + 1}-12-31"></div>` +
      `<div><label for="date-time">Time (optional)</label><input id="date-time" data-k="date-time" type="time"></div><button class="button primary wide" type="submit" data-k="date-submit">Add to calendar</button></form>${ticks}</section>`;

    return `<header class="page-head"><div><h1>Calendar</h1><p>Your important dates and daily habits, day by day.</p></div>` +
      `${ahead ? '<button class="button" id="calendar-export" data-k="calendar-export">Export to Calendar app</button>' : ""}</header>` +
      `<div class="cal-layout">${grid}${side}</div>${root.Memories.dateLists(state)}`;
  }

  root.Calendar = {page, days, month, valid, start};
})(globalThis);
