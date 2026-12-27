"use strict";
/* Gamification: year progress, XP and levels, badges, and little sounds.
 * Everything is worked out from the plan itself, so nothing new is stored in the data file.
 * Which badges have already been celebrated is remembered per browser, per year. */
(root => {
  const C = root.Core;
  const {MONTHS, mkey, esc} = C;

  /* ---------- Year progress ---------- */
  function yearProgress(cal) {
    const days = cal.days;
    if (cal.phase === "before") return {day: 0, days, left: days, until: cal.until, pct: 0, phase: "before"};
    if (cal.phase === "after") return {day: days, days, left: 0, until: 0, pct: 100, phase: "after"};
    const day = Math.min(days, Math.max(1, cal.day));
    return {day, days, left: days - day, until: 0, pct: Math.round(1000 * day / days) / 10, phase: "during"};
  }
  const pctText = p => `${p.pct % 1 ? p.pct.toFixed(1) : p.pct}%`;

  function yearPill(cal) {
    const p = yearProgress(cal);
    const label = p.phase === "before" ? `${C.plural(p.until, "day")} until ${cal.year}` : p.phase === "after" ? `${cal.year} complete` : `Day ${p.day}/${p.days} (${pctText(p)})`;
    const spoken = p.phase === "during" ? `Day ${p.day} of ${p.days}, ${pctText(p)} of ${cal.year} done, ${C.plural(p.left, "day")} left` : label;
    const short = p.phase === "during" ? `${p.day}/${p.days}` : p.phase === "before" ? `${p.until}d to go` : "Done";
    return `<a class="year-pill" href="#achievements" aria-label="${esc(spoken)}" title="${esc(spoken)}"><span class="year-pill-bar"><progress max="1000" value="${Math.round(p.pct * 10)}" aria-hidden="true"></progress></span><span class="yp-long" aria-hidden="true">${esc(label)}</span><span class="yp-short" aria-hidden="true">${esc(short)}</span></a>`;
  }

  /* Twelve month segments, each filled by how much of that month has gone. */
  function yearCard(cal, state, {compact = false} = {}) {
    const p = yearProgress(cal), y = cal.year;
    const segments = MONTHS.map((name, i) => {
      const start = Math.round((Date.UTC(y, i, 1) - Date.UTC(y, 0, 1)) / 864e5), len = new Date(y, i + 1, 0).getDate();
      const done = Math.max(0, Math.min(len, p.day - start));
      return `<span class="ym ${done >= len ? "full" : done ? "now" : ""}" title="${name}"><progress max="${len}" value="${done}" aria-hidden="true"></progress><small>${name.slice(0, 1)}</small></span>`;
    }).join("");
    const big = p.phase === "before" ? `<b>${p.until}</b><span>${p.until === 1 ? "day" : "days"} until Day 1</span>`
      : `<b>${p.day}<small>/${p.days}</small></b><span>${pctText(p)} of ${y}</span>`;
    const left = p.phase === "before" ? `Your ${y} voyage starts January 1.` : p.phase === "after" ? `${y} is complete. Every day counted.`
      : p.left === 0 ? "Last day of the year. Finish strong!" : `<strong>${C.plural(p.left, "day")}</strong> left in ${y}.`;
    const xp = state ? level(state) : null;
    return `<section class="panel year-card${compact ? " compact" : ""}" aria-label="Year progress"><div class="year-top"><div class="year-big">${big}</div>` +
      `<p class="year-left">${left}</p>` + (xp && compact ? `<a class="year-level" href="#achievements">${medal({glyph: "crown", tier: "gold"}, true)}<span><small>Level ${xp.level}</small><b>${esc(xp.title)}</b></span></a>` : "") +
      `</div><div class="year-track" role="img" aria-label="${esc(`${pctText(p)} of ${y} has passed`)}">${segments}</div></section>`;
  }
  /* ---------- XP and levels ---------- */
  const XP = {habit: 10, month: 25, quarter: 60, annual: 150, daily: 2, checkIn: 40, meal: 3};
  const BADGE_XP = {bronze: 25, silver: 50, gold: 100, legend: 250};
  const LEVELS = [[0, "Deckhand"], [100, "Sailor"], [300, "Rigger"], [600, "Helmsman"], [1000, "Navigator"], [1500, "First Mate"],
    [2200, "Captain"], [3000, "Commodore"], [4000, "Admiral"], [5200, "Fleet Admiral"], [6600, "Legend of the Seas"]];

  function level(state, cal = null) {
    let xp = state.goals.reduce((sum, g) => sum + (g.done ? XP[g.scope] || 0 : 0), 0);
    if (root.Week) xp += XP.daily * root.Week.ticks(state) + XP.checkIn * root.Week.checkIns(state).length;
    if (root.Pet) xp += XP.meal * root.Pet.meals(state, false);
    for (const b of badges(state, cal)) if (b.got) xp += BADGE_XP[b.tier];
    let i = 0;
    while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++;
    const from = LEVELS[i][0], to = LEVELS[i + 1]?.[0] ?? null;
    return {xp, level: i + 1, title: LEVELS[i][1], from, to, next: LEVELS[i + 1]?.[1] ?? null, pct: to ? Math.floor(100 * (xp - from) / (to - from)) : 100};
  }

  /* ---------- Badges ---------- */
  const inMonth = (state, n) => state.goals.filter(g => (g.scope === "month" || g.scope === "habit") && g.period === mkey(n));
  const full = list => list.length > 0 && list.every(g => g.done);

  function facts(state, cal) {
    const goals = state.goals, done = goals.filter(g => g.done);
    const of = scope => goals.filter(g => g.scope === scope);
    const annual = of("annual"), months = MONTHS.map((_, i) => i + 1);
    const habitMonths = months.filter(n => full(of("habit").filter(g => g.period === mkey(n))));
    const quarters = [1, 2, 3, 4].filter(q => full(of("quarter").filter(g => g.period === String(q))));
    const notes = months.filter(n => state.notes?.[mkey(n)]?.trim()).length;
    const photos = Object.values(state.photos || {}).reduce((sum, list) => sum + list.length, 0);
    const videos = root.Videos?.months ? root.Videos.months().length : 0;
    const moneyCheckIns = months.filter(n => { const f = state.finances?.[mkey(n)]; return f && (f.income ?? null) !== null; }).length;
    const targets = goals.filter(g => { const t = C.tracker(g, state); return t && t.value >= t.target; }).length;
    let fundFull = false;
    try { const f = C.fund(state); fundFull = f.ready && f.left === 0 && f.have > 0; } catch { /* no money set up */ }
    const p = cal ? yearProgress(cal) : {pct: 0, phase: "before"};
    return {done: done.length, total: goals.length, annualDone: annual.filter(g => g.done).length, annual: annual.length,
      monthsFull: months.filter(n => full(inMonth(state, n))).length, habitMonths: habitMonths.length, quarters: quarters.length,
      notes, photos, videos, moneyCheckIns, targets, fundFull, focus: goals.some(g => g.focus), events: (state.events || []).length,
      yearPct: p.phase === "after" ? 100 : p.pct, started: p.phase !== "before",
      ticks: root.Week ? root.Week.ticks(state) : 0, streak: root.Week ? root.Week.longest(state) : 0,
      checkIns: root.Week ? root.Week.checkIns(state).length : 0, checkInRun: root.Week ? root.Week.checkInRun(state) : 0,
      adopted: !!state.pet?.kind, meals: root.Pet ? root.Pet.meals(state) : 0, fullDays: root.Pet ? root.Pet.fullDays(state) : 0, fullRun: root.Pet ? root.Pet.fullRun(state) : 0};
  }

  // [id, name, how to earn it, glyph, tier, (facts) => [have, need]]
  const LIST = [
    ["first-step", "First step", "Complete your first goal", "check", "bronze", f => [f.done, 1]],
    ["momentum", "Momentum", "Complete 10 goals", "bolt", "bronze", f => [f.done, 10]],
    ["on-a-roll", "On a roll", "Complete 50 goals", "flame", "silver", f => [f.done, 50]],
    ["centurion", "Centurion", "Complete 100 goals", "shield", "gold", f => [f.done, 100]],
    ["clean-sweep", "Clean sweep", "Complete every goal in the plan", "crown", "legend", f => [f.done, Math.max(1, f.total)]],

    ["gold-flag", "Gold flag", "Finish every action and habit in one month", "flag", "bronze", f => [f.monthsFull, 1]],
    ["island-hopper", "Island hopper", "Finish 3 whole months", "island", "silver", f => [f.monthsFull, 3]],
    ["half-the-map", "Half the map", "Finish 6 whole months", "map", "gold", f => [f.monthsFull, 6]],
    ["around-the-year", "Around the year", "Finish all 12 months", "globe", "legend", f => [f.monthsFull, 12]],

    ["leg-complete", "Leg complete", "Finish every milestone in a quarter", "compass", "silver", f => [f.quarters, 1]],
    ["four-winds", "Four winds", "Finish every milestone in all 4 quarters", "wind", "gold", f => [f.quarters, 4]],

    ["summit", "Summit", "Complete your first annual goal", "mountain", "silver", f => [f.annualDone, 1]],
    ["halfway-dream", "Halfway to the dream", "Complete half of your annual goals", "star", "gold", f => [f.annualDone, Math.max(1, Math.ceil(f.annual / 2))]],
    ["dream-year", "Dream year", "Complete every annual goal", "trophy", "legend", f => [f.annualDone, Math.max(1, f.annual)]],

    ["creature-of-habit", "Creature of habit", "Keep every habit in one month", "repeat", "bronze", f => [f.habitMonths, 1]],
    ["iron-routine", "Iron routine", "Keep every habit in 3 months", "anchor", "silver", f => [f.habitMonths, 3]],
    ["unbreakable", "Unbreakable", "Keep every habit in all 12 months", "diamond", "legend", f => [f.habitMonths, 12]],

    ["bullseye", "Bullseye", "Hit the target on a counter", "target", "bronze", f => [f.targets, 1]],
    ["sharpshooter", "Sharpshooter", "Hit the target on 10 counters", "target", "silver", f => [f.targets, 10]],
    ["eyes-on-prize", "Eyes on the prize", "Star a goal to put it in focus", "eye", "bronze", f => [f.focus ? 1 : 0, 1]],

    ["dear-diary", "Dear diary", "Write your first monthly reflection", "pen", "bronze", f => [f.notes, 1]],
    ["storyteller", "Storyteller", "Write a reflection for all 12 months", "book", "gold", f => [f.notes, 12]],
    ["snapshot", "Snapshot", "Add a photo to your journal", "camera", "bronze", f => [f.photos, 1]],
    ["photo-album", "Photo album", "Add 25 photos", "camera", "silver", f => [f.photos, 25]],
    ["grateful-heart", "Grateful heart", "Save a thankful video", "heart", "bronze", f => [f.videos, 1]],
    ["year-of-thanks", "Year of thanks", "Save a thankful video every month", "heart", "gold", f => [f.videos, 12]],

    ["payday", "Payday", "Do your first money check-in", "coin", "bronze", f => [f.moneyCheckIns, 1]],
    ["steady-hands", "Steady hands", "Do 6 money check-ins", "coin", "silver", f => [f.moneyCheckIns, 6]],
    ["money-master", "Money master", "Do all 12 money check-ins", "coin", "gold", f => [f.moneyCheckIns, 12]],
    ["safety-net", "Safety net", "Fill your emergency fund", "shield", "gold", f => [f.fundFull ? 1 : 0, 1]],
    ["save-the-date", "Save the date", "Add an important date", "calendar", "bronze", f => [Math.min(f.events, 1), 1]],

    ["day-one", "Day one", "Tick a daily habit", "check", "bronze", f => [Math.min(f.ticks, 1), 1]],
    ["week-streak", "Seven in a row", "Keep a daily habit 7 days in a row", "flame", "silver", f => [f.streak, 7]],
    ["unstoppable", "Unstoppable", "Keep a daily habit 30 days in a row", "flame", "gold", f => [f.streak, 30]],
    ["hundred-flame", "Hundred-day flame", "Keep a daily habit 100 days in a row", "flame", "legend", f => [f.streak, 100]],
    ["sunday-ritual", "Sunday ritual", "Finish your first weekly check-in", "calendar", "bronze", f => [f.checkIns, 1]],
    ["steady-rhythm", "Steady rhythm", "Check in 4 Sundays in a row", "repeat", "silver", f => [f.checkInRun, 4]],
    ["twelve-sundays", "Twelve Sundays", "Finish 12 weekly check-ins", "book", "gold", f => [f.checkIns, 12]],

    ["new-friend", "New friend", "Adopt a companion", "heart", "bronze", f => [f.adopted ? 1 : 0, 1]],
    ["full-belly", "Full belly", "Feed your pet all 3 meals in one day", "star", "bronze", f => [Math.min(f.fullDays, 1), 1]],
    ["good-owner", "Good owner", "Feed all 3 meals 7 days in a row", "shield", "silver", f => [f.fullRun, 7]],
    ["best-friends", "Best friends", "Feed your pet 100 meals", "heart", "gold", f => [f.meals, 100]],
    ["inseparable", "Inseparable", "Feed all 3 meals 30 days in a row", "crown", "legend", f => [f.fullRun, 30]],

    ["set-sail", "Set sail", "Reach Day 1 of the year", "boat", "bronze", f => [f.started ? 1 : 0, 1]],
    ["quarter-mark", "Quarter mark", "Sail through 25% of the year", "clock", "bronze", f => [Math.floor(f.yearPct), 25]],
    ["halfway-there", "Halfway there", "Sail through 50% of the year", "clock", "silver", f => [Math.floor(f.yearPct), 50]],
    ["home-stretch", "Home stretch", "Sail through 75% of the year", "clock", "gold", f => [Math.floor(f.yearPct), 75]],
    ["full-circle", "Full circle", "Sail through the whole year", "sun", "legend", f => [Math.floor(f.yearPct), 100]]
  ];
  const GROUPS = [["Goals", 0, 5], ["Islands", 5, 9], ["Quarters & dreams", 9, 14], ["Habits", 14, 17], ["Focus & targets", 17, 20],
    ["Journal", 20, 26], ["Money & dates", 26, 31], ["Weeks & streaks", 31, 38], ["Companion", 38, 43], ["The voyage", 43, 48]];

  function badges(state, cal = null) {
    const f = facts(state, cal);
    return LIST.map(([id, name, text, glyph, tier, test]) => {
      const [have, need] = test(f);
      return {id, name, text, glyph, tier, have: Math.min(have, need), need, got: have >= need};
    });
  }

  /* ---------- Medal art ---------- */
  const GLYPHS = {
    check: "M7 12.5l3.2 3.2L17 9", bolt: "M13 4 7 13h5l-1 7 6-9h-5z", flame: "M12 4c3 4 5 6 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z",
    shield: "M12 5l6 2.2v4.3c0 3.6-2.5 5.8-6 6.8-3.5-1-6-3.2-6-6.8V7.2zM9.5 12l1.7 1.7 3.3-3.4", crown: "M5 16h14M5 16 4 8l4.5 3.5L12 6l3.5 5.5L20 8l-1 8",
    flag: "M7 19V5M7 5h10l-2.5 3.5L17 12H7", island: "M4 16c2-1.5 4-1.5 6 0s4 1.5 6 0 3-1 4-.5M9 14c0-3 1.5-5 3-5s3 2 3 5M12 9V5l3 1.5",
    map: "M9 6 5 7.5v11L9 17l6 2 4-1.5v-11L15 8zM9 6v11M15 8v11", globe: "M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15M4.5 12h15M12 4.5c2.5 2.5 2.5 12.5 0 15M12 4.5c-2.5 2.5-2.5 12.5 0 15",
    compass: "M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15M15 9l-1.8 4.2L9 15l1.8-4.2z", wind: "M4 9h10a2.5 2.5 0 1 0-2.5-2.5M4 13h13a2.5 2.5 0 1 1-2.5 2.5M4 17h6",
    mountain: "M3.5 18 10 7l3 5 2-3 5.5 9zM8.5 10.5l1.5 1 1.5-1", star: "m12 5 2 4.2 4.6.6-3.4 3.1.9 4.6L12 15.3l-4.1 2.2.9-4.6-3.4-3.1 4.6-.6z",
    trophy: "M8 5h8v4a4 4 0 0 1-8 0zM8 6H5.5a2.5 2.5 0 0 0 2.7 3.8M16 6h2.5a2.5 2.5 0 0 1-2.7 3.8M12 13v3M9 19h6M10 16h4v3h-4z",
    repeat: "M6 10a5.5 5.5 0 0 1 10-2.5M17 5v3h-3M18 14a5.5 5.5 0 0 1-10 2.5M7 19v-3h3", anchor: "M12 8V19M12 8a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6M8.5 11h7M5.5 13a6.5 6.5 0 0 0 13 0",
    diamond: "M8 5h8l3.5 4.5L12 19 4.5 9.5zM4.5 9.5h15M10 5l-1.5 4.5L12 19l3.5-9.5L14 5", target: "M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M12 12h.01",
    eye: "M3.5 12s3.5-5.5 8.5-5.5 8.5 5.5 8.5 5.5-3.5 5.5-8.5 5.5S3.5 12 3.5 12zM14.3 12a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0",
    pen: "M15.5 5.5l3 3L9 18H6v-3zM13.5 7.5l3 3", book: "M12 7.5C10 6 7.5 6 5 6.7V18c2.5-.7 5-.7 7 .8 2-1.5 4.5-1.5 7-.8V6.7C16.5 6 14 6 12 7.5zM12 7.5v11.3",
    camera: "M4.5 8h3l1.5-2h6l1.5 2h3v10h-15zM15 12.8a3 3 0 1 1-6 0 3 3 0 0 1 6 0", heart: "M12 18.5s-7-4.2-7-9a3.7 3.7 0 0 1 7-1.7 3.7 3.7 0 0 1 7 1.7c0 4.8-7 9-7 9z",
    coin: "M6 8c0-1.5 2.7-2.5 6-2.5s6 1 6 2.5-2.7 2.5-6 2.5S6 9.5 6 8v4c0 1.5 2.7 2.5 6 2.5s6-1 6-2.5V8M6 12v4c0 1.5 2.7 2.5 6 2.5s6-1 6-2.5v-4", calendar: "M5.5 6.5h13v12h-13zM5.5 10h13M9 4.5v3.5M15 4.5v3.5M9.5 14l1.8 1.8 3.5-3.6",
    boat: "M4 15.5h16l-2.5 3.5h-11zM12 15.5V5l5.5 8.5H12M12 7l-4.5 6.5H12", clock: "M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15M12 8v4.3l3 1.8",
    sun: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6",
    lock: "M8 11h8v7H8zM9.8 11V9a2.2 2.2 0 0 1 4.4 0v2"
  };
  function medal(b, got) {
    const glyph = got ? b.glyph : "lock";
    return `<svg class="medal tier-${b.tier}${got ? "" : " medal-off"}" viewBox="0 0 48 48" aria-hidden="true">` +
      `<path class="medal-ribbon" d="M15 30 10 45l6-3 4 5 4-13zM33 30l5 15-6-3-4 5-4-13z"/>` +
      `<circle class="medal-rim" cx="24" cy="21" r="17"/><circle class="medal-face" cx="24" cy="21" r="13.5"/>` +
      `<path class="medal-glyph" transform="translate(12 9)" d="${GLYPHS[glyph] || GLYPHS.star}"/></svg>`;
  }
  const TIER = {bronze: "Bronze", silver: "Silver", gold: "Gold", legend: "Legendary"};

  function badgeCard(b) {
    const bar = b.need > 1 && !b.got ? `<progress class="bar" max="${b.need}" value="${b.have}" aria-label="${esc(b.name)} progress"></progress><small class="badge-count">${b.have} / ${b.need}</small>` : "";
    return `<li class="badge${b.got ? " got" : ""} tier-${b.tier}">${medal(b, b.got)}<div><b>${esc(b.name)}</b><span>${esc(b.text)}</span>` +
      `<small class="badge-tier">${TIER[b.tier]} · +${BADGE_XP[b.tier]} XP${b.got ? " · Unlocked" : ""}</small>${bar}</div></li>`;
  }

  /* ---------- The Achievements page ---------- */
  function page({state, cal}) {
    const list = badges(state, cal), got = list.filter(b => b.got).length, xp = level(state, cal);
    const closest = list.filter(b => !b.got && b.need > 0).sort((a, b) => b.have / b.need - a.have / a.need), nextUp = closest[0];
    const won = list.filter(b => b.got);
    const sound = Sound.enabled();
    return `<header class="page-head"><div><h1>Achievements</h1><p>Get things done, earn XP, unlock badges.</p></div>` +
      `<button class="button toggle page-toggle" type="button" role="switch" data-sound-toggle data-k="sound-toggle" aria-checked="${sound}"><span>Sounds</span><i class="knob" aria-hidden="true"></i></button></header>` +
      yearCard(cal, null) +
      `<section class="panel level-card"><div class="level-top">${medal({glyph: "crown", tier: xp.level >= 9 ? "legend" : xp.level >= 6 ? "gold" : xp.level >= 3 ? "silver" : "bronze"}, true)}` +
      `<div><small>Level ${xp.level}</small><h2>${esc(xp.title)}</h2><p>${C.number(xp.xp)} XP${xp.to ? ` · ${C.number(xp.to - xp.xp)} XP to ${esc(xp.next)}` : " · Top rank reached!"}</p></div>` +
      `<div class="level-badges"><b>${got}</b><small>of ${list.length} badges</small></div></div>` +
      `<progress class="bar level-bar" max="100" value="${xp.pct}" aria-label="Progress to the next level"></progress>` +
      `<details class="xp-rules"><summary>How XP works</summary><ul>${[["Daily habit", XP.daily], ["Pet meal", XP.meal], ["Monthly habit", XP.habit], ["Action", XP.month], ["Weekly check-in", XP.checkIn], ["Milestone", XP.quarter], ["Annual goal", XP.annual]].map(([k, v]) => `<li>${k}<b>+${v}</b></li>`).join("")}<li>Badge<b>+${BADGE_XP.bronze} to +${BADGE_XP.legend}</b></li></ul></details>` +
      (nextUp ? `<p class="next-up">Next up: <b>${esc(nextUp.name)}</b>, ${esc(nextUp.text.toLowerCase())} (${nextUp.have} / ${nextUp.need})</p>` : "") + `</section>` +
      // The few that matter now first; the whole catalogue is one click away.
      (won.length ? `<div class="section-title"><h2>Unlocked</h2><span class="hint">${won.length}</span></div><ul class="badges">${won.map(badgeCard).join("")}</ul>` : "") +
      `<div class="section-title"><h2>Closest to unlocking</h2></div><ul class="badges">${closest.slice(0, 6).map(badgeCard).join("")}</ul>` +
      `<details class="all-badges"><summary>See all ${list.length} badges</summary>` +
      GROUPS.map(([title, from, to]) => {
        const part = list.slice(from, to);
        return `<div class="section-title"><h2>${esc(title)}</h2><span class="hint">${part.filter(b => b.got).length} of ${part.length}</span></div><ul class="badges">${part.map(badgeCard).join("")}</ul>`;
      }).join("") + `</details>`;
  }

  /* ---------- Which badges are new since last time ---------- */
  const seenKey = year => `goalbook-badges-${year}`;
  function fresh(state, cal, storage) {
    if (!storage) return {badges: [], level: null};
    const list = badges(state, cal), key = seenKey(C.yearOf(state)), xp = level(state, cal);
    let seen = null, lastLevel = null;
    try { seen = JSON.parse(storage.getItem(key) || "null"); lastLevel = Number(storage.getItem(`${key}-level`)) || null; } catch { seen = null; }
    const gotIds = list.filter(b => b.got).map(b => b.id);
    if (!Array.isArray(seen)) {
      // First visit with this feature: what was earned before isn't news.
      try { storage.setItem(key, JSON.stringify(gotIds)); storage.setItem(`${key}-level`, String(xp.level)); } catch { /* private browsing */ }
      return {badges: [], level: null};
    }
    const news = list.filter(b => b.got && !seen.includes(b.id));
    // Once celebrated, always remembered: unticking and ticking again doesn't replay the fanfare.
    const keep = [...new Set([...seen, ...gotIds])];
    const up = lastLevel && xp.level > lastLevel ? xp : null;
    try { storage.setItem(key, JSON.stringify(keep)); storage.setItem(`${key}-level`, String(Math.max(xp.level, lastLevel || 0))); } catch { /* private browsing */ }
    return {badges: news, level: up};
  }

  /* ---------- Sounds, synthesised: no files, no network ---------- */
  const Sound = (() => {
    let ctx = null;
    const pref = () => { try { return root.localStorage?.getItem("goalbook-sound"); } catch { return null; } };
    const enabled = () => pref() !== "off";
    function set(on) { try { root.localStorage?.setItem("goalbook-sound", on ? "on" : "off"); } catch { /* private browsing */ } }
    function audio() {
      if (!enabled()) return null;
      const Ctx = root.AudioContext || root.webkitAudioContext;
      if (!Ctx) return null;
      ctx ??= new Ctx();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    }
    function tone(a, freq, at, length, {type = "sine", volume = .18, slide = 0} = {}) {
      const osc = a.createOscillator(), gain = a.createGain(), t = a.currentTime + at;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + length);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume, t + .012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(gain).connect(a.destination);
      osc.start(t);
      osc.stop(t + length + .05);
    }
    const N = {C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1568, G4: 392, C4: 261.63, E4: 329.63};
    const play = fn => { const a = audio(); if (a) try { fn(a); } catch { /* audio unavailable */ } };
    return {
      enabled, set,
      unlock: () => { if (enabled()) audio(); },
      // A goal ticked off: a bright two-note pluck.
      check: () => play(a => { tone(a, N.E5, 0, .12, {type: "triangle", volume: .16}); tone(a, N.A5, .07, .22, {type: "triangle", volume: .16}); }),
      // A counter nudged up: a soft blip.
      step: up => play(a => tone(a, up ? N.G5 : N.D5, 0, .09, {type: "sine", volume: .12, slide: up ? 1.25 : .8})),
      untick: () => play(a => tone(a, N.E5, 0, .14, {type: "sine", volume: .08, slide: .7})),
      // A whole month done: a rising arpeggio.
      month: () => play(a => [N.C5, N.E5, N.G5, N.C6].forEach((f, i) => tone(a, f, i * .09, .35, {type: "triangle", volume: .15}))),
      // A badge: a fanfare with a shimmer on top.
      badge: () => play(a => {
        [N.G4, N.C5, N.E5].forEach((f, i) => tone(a, f, i * .11, .18, {type: "square", volume: .07}));
        [N.C5, N.E5, N.G5].forEach(f => tone(a, f, .36, .9, {type: "triangle", volume: .11}));
        [N.C6, N.E6, N.G6, N.E6, N.G6].forEach((f, i) => tone(a, f, .4 + i * .07, .25, {type: "sine", volume: .05}));
      }),
      // The pet says hello: a bark, a meow, a chirp or a little click.
      voice: kind => play(a => {
        if (kind === "dog") { tone(a, 420, 0, .09, {type: "square", volume: .07, slide: .55}); tone(a, 380, .14, .1, {type: "square", volume: .06, slide: .5}); }
        else if (kind === "cat") { tone(a, 620, 0, .45, {type: "sine", volume: .1, slide: 1.35}); tone(a, 830, .22, .3, {type: "triangle", volume: .05, slide: .6}); }
        else if (kind === "bird") [0, .08, .16, .3].forEach((t, i) => tone(a, 2200 + i * 180, t, .06, {type: "sine", volume: .06, slide: 1.3}));
        else { tone(a, 180, 0, .05, {type: "square", volume: .05}); tone(a, 140, .08, .05, {type: "square", volume: .04}); }
      }),
      // Munching: three soft crunches.
      munch: () => play(a => [0, .16, .32].forEach(t => tone(a, 240, t, .07, {type: "triangle", volume: .08, slide: .6}))),
      // A new level: a quick scale run into a big chord.
      level: () => play(a => {
        [N.C5, N.D5, N.E5, N.G5, N.A5, N.C6].forEach((f, i) => tone(a, f, i * .06, .16, {type: "triangle", volume: .12}));
        [N.C4, N.E4, N.G4, N.C5, N.E5].forEach(f => tone(a, f, .4, 1.2, {type: "triangle", volume: .08}));
      })
    };
  })();

  root.Rewards = {yearProgress, yearPill, yearCard, level, badges, page, fresh, medal, Sound, LIST};
})(globalThis);
