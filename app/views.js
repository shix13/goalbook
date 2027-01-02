"use strict";
/* Pure rendering: plan data in, markup out. */
(root => {
  const C = root.Core, A = root.Art;
  const {MONTHS, THEMES, QUARTERS, SPANS, mkey, quarterOf, esc, count, percent} = C;
  // What money is called in the plan's country.
  const words = state => root.Countries.get(state.settings);
  const upper = text => text.charAt(0).toUpperCase() + text.slice(1);
  const AREAS = Object.assign(Object.create(null), {"Career": "q1", "Finances": "q2", "Projects": "q3", "Health & lifestyle": "q4"});

  const ICONS = {
    map: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14",
    target: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0M12 12h.01",
    habits: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 17l2 2 4-5",
    money: "M4 7.5h16v12H4zM4 7.5 15 4v3.5M15.5 13.5h.01",
    journal: "M5 4a2 2 0 0 1 2-2h12v18H7a2 2 0 0 0-2 2zM5 4v18M9 7h6M9 11h4",
    calendar: "M4 5h16v16H4zM4 10h16M8 2v5M16 2v5",
    search: "M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0M16 16l5 5",
    plus: "M12 5v14M5 12h14", minus: "M5 12h14", left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    star: "m12 3 2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 3 1.1-6.2L3 9.7l6.2-.9z",
    cloud: "M7 18a5 5 0 0 1-1-9.9A7 7 0 0 1 19 10a4 4 0 0 1-1 8H7Z",
    shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
    theme: "M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18",
    scene: "M3 18h18M7 18a5 5 0 0 1 10 0M12 5v4M4 11l2 2M20 11l-2 2",
    phone: "M7 2h10v20H7zM11 18h2",
    photo: "M3 6h4l2-2h6l2 2h4v14H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
    flag: "M5 21V4M5 4h13l-3 4 3 4H5",
    book: "M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
    video: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
    play: "M8 5v14l11-7z",
    lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
    trophy: "M7 4h10v5a5 5 0 0 1-10 0zM7 5H4a3 3 0 0 0 3.5 4.5M17 5h3a3 3 0 0 1-3.5 4.5M12 14v3M8 21h8M9.5 17h5v4h-5z",
    sound: "M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12",
    week: "M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M7.5 14l2 2 3.5-4",
    paw: "M7 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4M12 12c-3 0-6 3.5-6 6 0 1.5 1.3 2 3 2h6c1.7 0 3-.5 3-2 0-2.5-3-6-6-6z",
    gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z",
    menu: "M4 7h16M4 12h16M4 17h16", close: "M6 6l12 12M18 6 6 18"
  };
  const icon = name => `<svg class="icon icon-${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  const bar = (value, label) => `<progress class="bar" max="100" value="${Math.max(0, Math.min(100, value))}" aria-label="${esc(label)}"></progress>`;

  function ring(value) {
    const arc = value ? `<circle class="ring-value" cx="32" cy="32" r="26" pathLength="100" stroke-dasharray="${value} 100" transform="rotate(-90 32 32)"/>` : "";
    return `<svg class="ring" viewBox="0 0 64 64" aria-hidden="true"><circle class="ring-track" cx="32" cy="32" r="26"/>${arc}<text x="32" y="36.5" text-anchor="middle">${value}%</text></svg>`;
  }

  const inMonth = (state, n) => state.goals.filter(g => (g.scope === "month" || g.scope === "habit") && g.period === mkey(n));
  const select = (state, scope, period) => state.goals.filter(g => g.scope === scope && (!period || g.period === period));
  const monthProgress = state => MONTHS.map((_, i) => percent(inMonth(state, i + 1)));
  const where = g => g.scope === "annual" ? "This year" : g.scope === "quarter" ? `Q${g.period}` : MONTHS[Number(g.period) - 1];
  const route = g => g.scope === "annual" ? "annual" : g.scope === "quarter" ? `q${g.period}` : `m${g.period}`;

  function head(title, text, extra = "") {
    return `<header class="page-head"><div><h1>${esc(title)}</h1><p>${esc(text)}</p></div>${extra}</header>`;
  }
  function sectionTitle(title, extra = "") {
    return `<div class="section-title"><h2>${esc(title)}</h2>${extra}</div>`;
  }
  const addButton = (scope, label) => `<button class="link" data-add="${scope}" data-k="add-${scope}">${icon("plus")}${label}</button>`;

  function row(goal, state, {place = false} = {}) {
    const id = esc(goal.id), text = esc(goal.text), t = C.tracker(goal, state);
    let counter = "";
    if (t) {
      const now = C.number(t.value);
      // A counter of its own can be typed into. One that adds up from others is only shown.
      const value = `<span class="count">${t.linked ? `<b>${now}</b>` : `<input class="count-now" data-count="${id}" data-k="count-${id}" inputmode="decimal" autocomplete="off" maxlength="12" size="${Math.max(2, now.length)}" value="${now}" aria-label="Done so far: ${text}" title="Type a number">`} / ${C.number(t.target)} ${esc(t.unit)}</span>`;
      counter = `<div class="counter">${bar(100 * t.value / t.target, `Progress on ${goal.text}`)}${value}` + (t.linked
        ? `<span class="hint">${t.value >= t.target && !goal.done ? "Target reached. Check it off!" : `Adds up from your ${t.linked === "habit" ? "months" : "quarters"}`}</span>`
        : `<span class="steps"><button data-step="-1" data-id="${id}" data-k="minus-${id}" aria-label="Decrease: ${text}" ${t.value <= 0 ? "disabled" : ""}>${icon("minus")}</button>` +
          `<button data-step="1" data-id="${id}" data-k="plus-${id}" aria-label="Increase: ${text}">${icon("plus")}</button></span>`) + "</div>";
    }
    const also = (goal.completes || []).map(key => state.goals.find(g => g.id === key)).filter(Boolean);
    const links = also.length ? `<span class="where">Also completes: ${also.map(g => esc(g.text.replace(/\.$/, ""))).join(" + ")}</span>` : "";
    if (C.isFundGoal(goal)) {
      const f = C.fund(state);
      counter = f.ready && C.isMasked() ? '<div class="counter"><span class="count">Amounts hidden</span></div>' : f.ready
        ? `<div class="counter">${bar(100 * f.have / C.FUND_MONTHS, "Emergency fund progress")}<span class="count"><b>${f.months}</b> / ${C.FUND_MONTHS} months</span>${!f.left && !goal.done ? '<span class="hint">Target reached. Check it off!</span>' : ""}</div>`
        : `<div class="counter"><a class="link" href="#money">Set up the meter${icon("right")}</a></div>`;
    }
    return `<li class="goal ${goal.done ? "done" : ""}" data-goal="${id}">` +
      `<input class="check" type="checkbox" id="check-${id}" data-check="${id}" data-k="check-${id}" ${goal.done ? "checked" : ""}>` +
      `<div class="goal-body"><label for="check-${id}">${text}</label>${place ? `<span class="where">${esc(where(goal))}</span>` : ""}${links}${counter}${goal.scope === "annual" && !goal.done && root.Week ? `<button class="link plan-step" data-next-step="${id}" aria-label="Plan next step for ${text}">Plan next step ${icon("right")}</button>` : ""}</div>` +
      `<button class="mini star ${goal.focus ? "on" : ""}" data-focus="${id}" data-k="star-${id}" aria-pressed="${!!goal.focus}" aria-label="Focus on: ${text}" title="Add to focus">${icon("star")}</button>` +
      `<button class="mini" data-edit="${id}" data-k="edit-${id}" aria-label="Edit: ${text}" title="Edit or delete">${icon("more")}</button></li>`;
  }

  const rows = (list, state, options) => `<ul class="goals">${list.map(g => row(g, state, options)).join("")}</ul>`;
  const empty = text => `<p class="empty">${esc(text)}</p>`;

  function filters(current) {
    return `<div class="chips" role="group" aria-label="Filter goals">${[["all","All"],["open","Open"],["done","Completed"]].map(([key, label]) =>
      `<button class="chip" data-filter="${key}" data-k="filter-${key}" aria-pressed="${current === key}">${label}</button>`).join("")}</div>`;
  }
  const filtered = (list, filter) => list.filter(g => filter === "all" || g.done === (filter === "done"));

  function greeting() {
    const h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  }

  function overview({state, cal, time, years}) {
    const month = cal.month, key = mkey(month), actions = select(state, "month", key);
    const starred = state.goals.filter(g => g.focus);
    const focus = starred.length ? starred : actions.slice(0, 5);
    const lead = cal.phase === "before"
      ? `<strong>${C.plural(cal.until, "day")}</strong> until you set sail`
      : cal.phase === "after" ? "<strong>Voyage complete.</strong> Look how far you came"
      : `<strong>Day ${cal.day}</strong> of ${cal.days}, in ${MONTHS[month - 1]}`;
    const scores = [["Annual goals", select(state, "annual"), "#annual"], ["Milestones", select(state, "quarter"), `#q${cal.quarter}`],
      ["Monthly actions", select(state, "month"), `#m${key}`], ["Habits", select(state, "habit"), "#habits"]];

    const areas = new Map();
    for (const g of select(state, "annual")) areas.set(g.category || "Personal", [...(areas.get(g.category || "Personal") || []), g]);
    const sum = {...C.moneySummary(state.finances), ...C.books(state)}, goal = state.settings?.netWorth ?? null;

    const daily = root.Week ? root.Week.card(state) : "";
    return `<header class="day-head"><div><h1>${state.settings?.name ? `${greeting()}, ${esc(state.settings.name)}.` : `${greeting()}.`}</h1><p>${lead}</p></div>
      <div class="day-actions"><button class="button primary" data-add="annual">${icon("plus")}${state.goals.length ? "Add goal" : "Add your first goal"}</button>
      ${state.goals.length ? '<a class="button" href="#annual">Log progress</a>' : ""}
      <a href="#journal" class="button">${icon("journal")}Journal</a></div></header>` +
      daily + `<section class="hero" data-time="${time}"><div class="hero-copy"><h2>Your voyage</h2>` +
      `<a class="button sun" href="#m${key}" data-k="hero-go">${cal.phase === "before" ? "Plan January" : cal.phase === "after" ? "Review December" : `Open ${MONTHS[month - 1]}`}${icon("right")}</a></div>` +
      A.voyage({time, year: cal.year, progress: monthProgress(state), voyage: cal.voyage, current: month - 1}) +
      `<button class="scene" data-scene data-k="scene" aria-label="Change the time of day in the illustration" title="Change time of day">${icon("scene")}</button></section>` +
      (root.Rewards ? root.Rewards.yearCard(cal, state, {compact: true}) : "") +
      (root.Tips ? root.Tips.start(state) : "") +
      `<a class="panel capsule-link" href="#journal">${icon("journal")}<span><b>Time Capsule</b><small>Write to your future self or revisit a letter</small></span>${icon("right")}</a>` +
      (root.Pet && (state.pet?.kind || root.Pet.pref.get()) ? root.Pet.card(state) : "") +
      root.Memories.checkIn(state, cal) +
      root.Years.card(state, years, {compact: true}) +
      `<div class="scores">${scores.map(([name, list, href], i) => `<a class="score q${i + 1}" href="${href}">${ring(percent(list))}<span><b>${name}</b><small>${count(list)} of ${list.length} done</small></span></a>`).join("")}</div>` +
      root.Memories.upcoming(state) +
      `<div class="split"><section class="panel">${sectionTitle(starred.length ? "In focus" : `First up in ${MONTHS[month - 1]}`, `<a class="link" href="#m${key}">All of ${MONTHS[month - 1]}${icon("right")}</a>`)}` +
      `<p class="lede">${starred.length ? "The few things you chose to put first." : "Tap a star on any goal to pin it here."}</p>${focus.length ? rows(focus, state, {place: starred.length > 0}) : empty("Nothing planned yet. Add your first action.")}</section>` +
      `<section class="panel worth">${sectionTitle("Net worth", `<a class="link light" href="#money">${sum.netWorth ? "Update" : "Add starting point"}${icon("right")}</a>`)}` +
      `<strong class="worth-now">${sum.netWorth ? C.money(sum.netWorth.value) : `${esc(C.symbol())} —`}</strong>` +
      (goal ? `${bar(sum.netWorth && !C.isMasked() ? 100 * sum.netWorth.value / goal : 0, "Progress to your net worth target")}<p>${C.isMasked() ? "Amounts hidden" : sum.netWorth
        ? sum.netWorth.value >= goal ? `You passed your ${C.shortMoney(goal)} target.` : `${C.money(goal - sum.netWorth.value)} to go to ${C.shortMoney(goal)}`
        : `Your target is ${C.shortMoney(goal)}. Record where you start.`}</p>` : "") +
      `<dl><div><dt>Latest money in</dt><dd>${C.money(sum.income?.value)}</dd></div><div><dt>${sum.spent ? `Spent in ${MONTHS[Number(sum.spent.month) - 1]}` : "Spent, worked out for you"}</dt><dd>${C.money(sum.spent?.value)}</dd></div><div><dt>Saved this year</dt><dd>${C.money(sum.saved)}</dd></div>` +
      `<div><dt>Emergency fund</dt>${(() => { const f = C.fund(state); return f.ready && C.isMasked() ? "<dd>••••</dd>" : f.ready ? `<dd>${f.months} of ${C.FUND_MONTHS} months</dd>` : `<dd><a class="link light" href="#money">Set up</a></dd>`; })()}</div></dl></section></div>` +
      `${sectionTitle("Four legs of the voyage")}<div class="legs">${QUARTERS.map((name, i) => {
        const list = select(state, "quarter", String(i + 1)), islands = [0, 1, 2].map(j => A.thumb(i * 3 + j, percent(inMonth(state, i * 3 + j + 1)))).join("");
        return `<a class="leg q${i + 1}" href="#q${i + 1}"><span class="leg-art">${islands}</span><span class="leg-text"><small>Q${i + 1}, ${SPANS[i]}</small><b>${esc(name)}</b>${bar(percent(list), `Q${i + 1} milestones`)}<small>${count(list)} of ${list.length} milestones</small></span></a>`;
      }).join("")}</div>` +
      `${sectionTitle("What this year is for", `<a class="link" href="#annual">All annual goals${icon("right")}</a>`)}` +
      (areas.size ? "" : `<p class="empty">A new year, open water. ${addButton("annual", "Add your first annual goal")}</p>`) +
      `<div class="areas">${[...areas].map(([name, list]) => `<a class="area ${AREAS[name] || "q0"}" href="#annual">${A.emblem(name)}<b>${esc(name)}</b>${bar(percent(list), name)}<small>${count(list)} of ${list.length} goals</small></a>`).join("")}</div>`;
  }

  function annual({state, filter, cal}) {
    const list = select(state, "annual"), groups = new Map();
    for (const g of filtered(list, filter)) groups.set(g.category || "Personal", [...(groups.get(g.category || "Personal") || []), g]);
    const body = [...groups].map(([name, items]) => {
      const all = list.filter(g => (g.category || "Personal") === name);
      return `<section class="panel area-panel ${AREAS[name] || "q0"}"><div class="area-head">${A.emblem(name)}<div><h2>${esc(name)}</h2><span>${count(all)} of ${all.length} complete</span></div></div>${rows(items, state)}</section>`;
    }).join("");
    return head("Annual goals", `What a successful ${cal.year} looks like. Change anything until it feels like yours.`, addButton("annual", "Add annual goal")) +
      `<div class="toolbar">${filters(filter)}<div class="tally">${bar(percent(list), "Annual goals complete")}<span>${count(list)} of ${list.length}</span></div></div>` +
      (body ? `<div class="masonry">${body}</div>` : (list.length ? empty("No goals match this filter.") : `<section class="panel first-goal"><h2>What would you like to achieve?</h2><p>Try a small, measurable goal like “Read 12 books”.</p>${addButton("annual", "Add your first goal")}</section>`));
  }

  function banner({title, text, months, progress, time, controls = ""}) {
    return `<header class="banner" data-time="${time}">${A.banner("banner", {time, months, progress})}<div class="banner-copy"><h1>${esc(title)}</h1><p>${esc(text)}</p>${controls}</div></header>`;
  }

  function quarter({state, period, filter, time}) {
    const q = Number(period), list = select(state, "quarter", period), months = [0, 1, 2].map(i => (q - 1) * 3 + i);
    const progress = months.map(i => percent(inMonth(state, i + 1))), visible = filtered(list, filter);
    return banner({title: QUARTERS[q - 1], text: `Quarter ${q}, ${SPANS[q - 1]}`, months, progress, time}) +
      `<section class="panel q${q}">${sectionTitle("Milestones", addButton("quarter", "Add milestone"))}<div class="toolbar">${filters(filter)}<div class="tally">${bar(percent(list), "Milestones complete")}<span>${count(list)} of ${list.length}</span></div></div>` +
      `${visible.length ? rows(visible, state) : empty(list.length ? "No milestones match this filter." : "No milestones yet.")}</section>` +
      `${sectionTitle("Three months to get there")}<div class="month-cards">${months.map((m, i) => {
        const all = inMonth(state, m + 1);
        return `<a class="month-card q${q}" href="#m${mkey(m + 1)}">${A.thumb(m, progress[i])}<span><b>${MONTHS[m]}</b><small>${esc(THEMES[m])}</small>${bar(progress[i], MONTHS[m])}<small>${count(all)} of ${all.length} done</small></span></a>`;
      }).join("")}</div>`;
  }

  const shownAmount = value => value === null || value === undefined ? "" : C.number(value);
  const MAY_STAY = new Set(["emergencyFund", "invested", "debt"]);
  function amountField(month, key, label, value, {compact = false, spoken = "", hint = "", placeholder = "", state = null} = {}) {
    const id = `money-${month}-${key}`, added = state && root.Accounts.listed(state, month, key), kind = added && root.Accounts.kindOf(month, key);
    return `<div class="field ${compact ? "compact" : ""}"><label for="${id}">${esc(label)}</label><div class="amount"><span aria-hidden="true">${esc(C.symbol())}</span>` +
      `<input id="${id}" data-k="${id}" data-money="${key}" data-month="${month}" inputmode="decimal" autocomplete="off" value="${shownAmount(value)}" placeholder="${esc(placeholder)}" ${added ? `readonly title="Added up from your accounts" data-add-up="${month === "target" ? "00" : month}" data-kind="${kind}"` : ""} ${spoken ? `aria-label="${esc(spoken)}"` : ""} aria-describedby="${hint ? `${id}-hint ` : ""}${id}-error"></div>` +
      `${state && !compact ? root.Accounts.button(state, month, key, label) : ""}${hint ? `<small class="field-hint" id="${id}-hint">${esc(hint)}</small>` : ""}<small class="field-error" id="${id}-error"></small></div>`;
  }

  const monthName = key => MONTHS[Number(key) - 1];
  const between = keys => keys.length > 1 ? `${monthName(keys[0])} to ${monthName(keys[keys.length - 1])}` : monthName(keys[0]);

  /* What a check-in amounts to, in words. */
  function result(state, period) {
    const row = C.books(state).rows[period], name = monthName(period);
    const say = (title, text) => `<p class="result-main">${title}</p><p>${text}</p>`;
    if (row.span) {
      const {span} = row, many = span.months.length > 1;
      return say(`You spent about <b>${C.money(Math.round(span.spent))}</b>${many ? ` from ${between(span.months)}` : ""}.`,
        `${many ? `That's about ${C.money(span.monthly)} a month. ` : "Every tiny expense is already in that number. "}` +
        `${span.saved < 0 ? `${C.money(-span.saved)} more went out than came in.` : `You kept ${C.money(span.saved)}.`}${row.point ? ` Net worth: ${C.money(row.point.netWorth)}.` : ""}`);
    }
    if (!row.point) {
      return row.income !== null ? say("Pay saved. You can stop here.", `At the end of ${name}, add the cash you have left. That reveals what you spent.`)
        : "";
    }
    const {kind, months, key} = row.issue, worth = ` Net worth: ${C.money(row.point.netWorth)}.`;
    if (kind === "start") return say("Balances saved.", `<a class="link" href="#money">Add your starting point</a> to see what you spent. Without one, counting starts next check-in.${worth}`);
    if (kind === "income") return say("One thing is missing.", `Add the money that came in for ${months.map(k => `<a class="inline" href="#m${k}">${monthName(k)}</a>`).join(", ")} to see what you spent.${worth}`);
    if (kind === "new") return say("Balances saved.", `This is the first time you've entered ${key === "fund" ? "an emergency fund" : "what you owe"}. Put what it was at the start in your <a class="inline" href="#money">starting point</a> (0 if none), or spending resumes next check-in.${worth}`);
    return say("These don't add up yet.", `You have ${C.money(row.issue.amount)} more than your pay explains. Is some money in missing, or did you take money out of investments? For that, enter a negative amount under Moved to investments.`);
  }

  function checkInPanel(state, period) {
    const f = state.finances[period] || {}, name = monthName(period), w = words(state);
    const usual = state.settings?.investMonthly;
    const field = (key, label, hint = "", placeholder = key === "invested" ? "Last value + moved in" : MAY_STAY.has(key) ? "Same as last time" : "") => amountField(period, key, label, f[key], {hint, placeholder, state});
    const last = Object.entries(state.finances).filter(([m, e]) => m < period && (e.income ?? null) !== null).sort(([a], [b]) => a.localeCompare(b)).pop();
    const repeat = last && (f.income ?? null) === null
      ? `<button class="chip repeat" data-repeat-income="${period}" data-k="repeat-income">Same as ${monthName(last[0])}: ${C.money(last[1].income)}</button>` : "";
    // Typed by hand before 2.6. Still shown, so nothing entered earlier is out of reach.
    const typed = [["saved", "Saved, typed by hand"], ["netWorth", "Net worth, typed by hand"]].filter(([key]) => (f[key] ?? null) !== null)
      .map(([key, label]) => field(key, label, "A check-in with cash replaces this in the totals.")).join("");
    return `<section class="panel check-in">${sectionTitle("Money check-in")}<p class="lede">Two numbers. Type ${esc(C.sample())}.</p>` +
      `<h3 class="step">1. On payday</h3>${field("income", "Money in", `Take-home pay, plus ${w.extra}.`)}${repeat}` +
      `<h3 class="step">2. At the end of ${name}</h3>${field("cash", "Cash left", `One total: ${w.everyday}. Not your emergency fund.`)}` +
      `<details class="changed-box" ${["emergencyFund", "debt", "invested", "added"].some(k => (f[k] ?? null) !== null) ? "open" : ""}><summary>Fund, debt or investments changed?</summary><div class="changed">${field("emergencyFund", "Emergency fund")}${field("debt", "You owe", "Cards and loans, one total.")}` +
      `${field("invested", "Investments, worth now", `Today's value in each app, not what you paid. ${upper(w.invest)}.`)}` +
      `${field("added", "Moved to investments", `Only what you moved yourself. Not ${w.payslip}.`, usual === null || usual === undefined ? "0" : C.isMasked() ? "Your usual" : `${C.number(usual)}, as usual`)}</div></details>${typed}` +
      `<div class="check-result" data-money-result="${period}" aria-live="polite">${result(state, period)}</div></section>`;
  }

  function month({state, period, filter, time, cal}) {
    const n = Number(period), actions = select(state, "month", period), habits = select(state, "habit", period);
    const all = [...actions, ...habits], visible = filtered(actions, filter), note = state.notes[period] || "";
    const step = (to, dir, name) => to < 1 || to > 12
      ? `<button class="round" disabled aria-label="${name}">${icon(dir)}</button>`
      : `<a class="round" href="#m${mkey(to)}" data-k="${dir}" aria-label="${name}">${icon(dir)}</a>`;
    const controls = `<div class="banner-controls">${step(n - 1, "left", "Previous month")}${step(n + 1, "right", "Next month")}<span>${count(all)} of ${all.length} done</span></div>`;
    return banner({title: MONTHS[n - 1], text: THEMES[n - 1], months: [n - 1], progress: [percent(all)], time, controls}) +
      `<div class="split month-layout q${quarterOf(n)}"><div class="stack"><section class="panel">${sectionTitle("Actions", addButton("month", "Add action"))}${filters(filter)}` +
      `${visible.length ? rows(visible, state) : empty(actions.length ? "No actions match this filter." : "No actions yet.")}${root.Memories.carryButton(state, period, cal)}</section>` +
      `<section class="panel">${sectionTitle("Habits", addButton("habit", "Add habit"))}${habits.length ? rows(habits, state) : empty("No habits this month.")}</section></div>` +
      `<div class="stack">${root.Memories.monthDates(state, period)}${checkInPanel(state, period)}` +
      (root.Videos ? `<section class="panel thankful">${sectionTitle("Thankful")}${root.Videos.tile(period)}</section>` : "") +
      `<section class="panel">${sectionTitle("Reflection")}<div class="chips prompts">${["Win","Favorite memory","Lesson","Next month"].map(x => `<button class="chip" data-prompt="${x}" data-k="prompt-${x}">${icon("plus")}${x}</button>`).join("")}</div>` +
      `<textarea class="notes" id="month-notes" data-k="notes" data-note="${period}" maxlength="10000" aria-label="Reflection for ${MONTHS[n - 1]}" placeholder="What made this month meaningful?">${esc(note)}</textarea></section>` +
      `<section class="panel" data-photo-drop="${period}">${sectionTitle("Photos")}<p class="lede">Drop photos here, or paste one into your reflection.</p>${root.Memories.gallery(state, period)}</section></div></div>`;
  }

  function habits({state, cal}) {
    const names = new Map();
    for (const g of select(state, "habit")) {
      if (!names.has(g.text)) names.set(g.text, new Map());
      const cells = names.get(g.text);
      cells.set(g.period, [...(cells.get(g.period) || []), g]);
    }
    const cell = (g, m) => {
      const t = C.tracker(g), partial = t && t.value && !g.done;
      return `<button class="cell q${quarterOf(m)} ${g.done ? "on" : partial ? "partial" : ""}" data-toggle="${esc(g.id)}" data-k="cell-${esc(g.id)}" aria-pressed="${g.done}" ` +
        `aria-label="${esc(g.text)} ${MONTHS[m - 1]}" data-tip="${MONTHS[m - 1]}${t ? `: ${C.number(t.value)} of ${C.number(t.target)} ${esc(t.unit)}` : ""}">${g.done ? "✓" : partial ? C.number(t.value) : ""}</button>`;
    };
    const lines = [...names].map(([text, cells]) => {
      const all = [...cells.values()].flat();
      return `<tr><th scope="row">${esc(text)}</th>${MONTHS.map((_, i) => `<td>${(cells.get(mkey(i + 1)) || []).map(g => cell(g, i + 1)).join("")}</td>`).join("")}<td class="total">${count(all)}/${all.length}</td></tr>`;
    }).join("");
    return head("Habit tracker", "The whole year on one grid. Tap a square to mark that month done.", addButton("habit", "Add habit")) +
      (lines ? `<section class="panel matrix-wrap" tabindex="0" role="region" aria-label="Habit grid" data-k="matrix"><table class="matrix"><thead><tr><th scope="col">Habit</th>${MONTHS.map((m, i) =>
        `<th scope="col" class="${i + 1 === cal.month ? "now" : ""}"><a href="#m${mkey(i + 1)}" aria-label="${m.slice(0, 3)}, ${m}">${m.slice(0, 3)}</a></th>`).join("")}<th scope="col">Done</th></tr></thead><tbody>${lines}</tbody></table></section>` +
        '<p class="footnote">To count workouts or hours, open a month and use plus and minus.</p>' : empty("No habits yet. Add one and repeat it through the year."));
  }

  function chart(state, books, key, title, target, kind, narrow) {
    const wide = (kind === "line" || key === "saved" || key === "rate") && !narrow;
    if (C.isMasked()) return `<figure class="panel chart chart-${key}"><figcaption>${esc(title)}</figcaption><p class="chart-hidden">Amounts hidden</p></figure>`;
    const W = wide ? 1000 : narrow ? 350 : 480, H = wide ? 300 : 250, L = 62, R = 22, T = 26, B = 36;
    const values = MONTHS.map((_, i) => books.rows[mkey(i + 1)][key] ?? null), known = values.filter(v => v !== null);
    const percent = key === "rate", empty = percent ? 100 : 100000;
    const tick = percent ? v => C.number(v) + "%" : C.shortMoney;
    const format = percent ? tick : C.money;
    const top = Math.max(0, target || 0, ...known), low = Math.min(0, ...known), raw = ((top - low) * 1.08 || empty) / 4;
    const magnitude = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(x => x * magnitude >= raw) * magnitude;
    const min = Math.floor(low / step), max = Math.max(min + 1, Math.ceil((top * 1.08 || (low ? 0 : empty)) / step));
    const y = v => T + (H - T - B) * (max - v / step) / (max - min), slot = (W - L - R) / 12, x = i => L + slot * (i + .5);
    let out = "";
    for (let i = min; i <= max; i++) out += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(i * step)}" y2="${y(i * step)}"/><text class="axis" x="${L - 8}" y="${y(i * step) + 4}" text-anchor="end">${tick(i * step)}</text>`;
    MONTHS.forEach((m, i) => { out += `<text class="axis" x="${x(i)}" y="${H - 12}" text-anchor="middle">${wide ? m.slice(0, 3) : m[0]}</text>`; });
    if (target) out += `<line class="target" x1="${L}" x2="${W - R}" y1="${y(target)}" y2="${y(target)}"/><text class="target-label" x="${W - R}" y="${y(target) - 7}" text-anchor="end">Target ${tick(target)}</text>`;
    const last = values.reduce((found, v, i) => v === null ? found : i, -1);
    if (kind === "line") {
      const points = values.map((v, i) => v === null ? null : [x(i), y(v)]).filter(Boolean);
      if (points.length > 1) out += `<path class="area-fill" d="M${points[0][0]} ${y(0)}L${points.map(a => a.join(" ")).join("L")}L${points[points.length - 1][0]} ${y(0)}Z"/><path class="series" d="M${points.map(a => a.join(" ")).join("L")}"/>`;
      out += points.map(([px, py]) => `<circle class="point" cx="${px}" cy="${py}" r="5"/>`).join("");
    } else {
      values.forEach((v, i) => {
        if (!v) return;
        const w = Math.min(20, slot - 6), zero = y(0), end = y(v), dir = v > 0 ? 1 : -1, r = Math.min(4, Math.abs(zero - end)), left = x(i) - w / 2;
        out += `<path class="column" d="M${left} ${zero}V${end + dir * r}Q${left} ${end} ${left + r} ${end}H${left + w - r}Q${left + w} ${end} ${left + w} ${end + dir * r}V${zero}Z"/>`;
      });
    }
    if (last >= 0) out += `<text class="value-label" x="${Math.min(x(last), W - R - 30)}" y="${y(values[last]) + (values[last] < 0 ? 18 : -11)}" text-anchor="middle">${tick(values[last])}</text>`;
    else out += `<text class="no-data" x="${(L + W - R) / 2}" y="${(T + H - B) / 2 + 5}" text-anchor="middle">No entries yet</text>`;
    MONTHS.forEach((m, i) => { out += `<rect class="hit" x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}" data-tip="${m}: ${values[i] === null ? "no entry" : format(values[i])}${(key === "spent" || key === "saved" || percent) && books.rows[mkey(i + 1)].span?.months.length > 1 ? " (average over skipped check-ins)" : ""}"/>`; });
    return `<figure class="panel chart chart-${key}"><figcaption>${esc(title)}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${title} by month. ${known.length ? MONTHS.map((m, i) => values[i] === null ? "" : `${m} ${format(values[i])}`).filter(Boolean).join(", ") : "No entries yet"}`)}">${out}</svg></figure>`;
  }

  function targets(state) {
    // Only ever a goal someone typed. Until then there is none.
    return {netWorth: state.settings?.netWorth ?? null, income: state.settings?.income ?? null};
  }

  function fundPanel(state, cal) {
    const f = C.fund(state, cal);
    let body;
    if (f.ready && C.isMasked()) {
      body = '<p class="fund-note">Amounts hidden. Use Show amounts to see the meter.</p>';
    } else if (!f.ready) {
      body = '<p class="fund-note">Add what is in the fund now. The goal is six months of living costs. Goalbook works it out from your first full check-in, or you can type it.</p><button class="button sun" data-fund-setup data-k="fund-setup">Set up the meter</button>';
    } else {
      const steps = Array.from({length: C.FUND_MONTHS}, (_, i) =>
        `<div class="fund-step"><progress class="bar" max="100" value="${Math.round(100 * Math.min(1, Math.max(0, f.have - i)))}" aria-label="Month ${i + 1} of expenses covered"></progress><span>${i + 1}</span></div>`).join("");
      const status = f.left ? `<b class="secret">${C.money(f.left)}</b> to go.${f.monthly ? ` About <b class="secret">${C.money(f.monthly)}</b> a month gets you there by December.` : ""}` : "Fully funded. Six months of breathing room.";
      const guess = f.estimated ? `<p class="fund-note">Six times your average spending so far (<b class="secret">${C.money(f.expenses)}</b> a month). For a smaller, more exact goal, type only what you must pay each month.</p>` : "";
      body = `<p class="fund-now"><strong>${f.months}</strong> of ${C.FUND_MONTHS} months covered</p><div class="fund-steps">${steps}</div>` +
        `<p class="fund-note"><span class="secret">${C.money(f.balance || 0)} of ${C.money(f.target)}</span></p><p class="fund-note">${status}</p>${guess}<button class="link fund-change" type="button" data-fund-setup data-k="fund-setup">Change this goal</button>`;
    }
    return `<section class="panel fund">${A.emblem("Emergency fund")}<div class="fund-body"><h2>Emergency fund</h2>${body}</div></section>`;
  }

  function moneyLive(state, narrow, cal) {
    const books = C.books(state), s = {...C.moneySummary(state.finances), ...books}, t = targets(state);
    const latest = books.latest, worthFrom = !s.netWorth ? "No entries yet" : s.netWorth.month ? monthName(s.netWorth.month) : "Starting point";
    const tile = (label, value, note) => `<div class="tile"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
    // Nothing entered yet: one friendly line instead of four empty tiles and four empty charts.
    if (!latest && !s.netWorth && !s.income && !s.spent && !Object.values(books.rows).some(r => r.portfolio != null)) {
      return root.Accounts.dashboard(state) + `<section class="panel money-empty"><h2>Your numbers show up here</h2><p>After your first check-in you'll see net worth, spending and savings, with charts.</p></section>` + fundPanel(state, cal);
    }
    return `<div class="tiles four">${tile("Latest net worth", C.money(s.netWorth?.value), s.netWorth ? `${worthFrom}${t.netWorth && !C.isMasked() ? `, ${Math.round(100 * s.netWorth.value / t.netWorth)}% of target` : ""}` : "No entries yet")}` +
      tile("Latest money in", C.money(s.income?.value), s.income ? `${MONTHS[Number(s.income.month) - 1]}${t.income && !C.isMasked() ? `, ${Math.round(100 * s.income.value / t.income)}% of target` : ""}` : "No entries yet") +
      tile("Spent", C.money(s.spent?.value), s.spent ? s.spent.span.months.length > 1 ? `A month, ${between(s.spent.span.months)}` : monthName(s.spent.month) : "Worked out at your check-in") +
      `${tile("Saved this year", C.money(s.saved), "Including what you invested")}</div>` + root.Accounts.dashboard(state) + (latest ? makeUp(latest, words(state)) : "") +
      fundPanel(state, cal) +
      `<div class="charts">${chart(state, books, "netWorth", "Net worth", t.netWorth, "line", narrow)}${chart(state, books, "income", "Money in", t.income, "bar", narrow)}${chart(state, books, "spent", "Spent each month", null, "bar", narrow)}${chart(state, books, "saved", "Saved each month", null, "bar", narrow)}</div>` +
      `<details class="panel performance"><summary>Savings and investment performance</summary><p class="hint">Savings rate is the share of income kept, including investments. Gain or loss compares consecutive month-end values after deposits and withdrawals. Missing valuations leave gaps.</p><div class="charts">${chart(state, books, "rate", "Savings rate", null, "bar", narrow)}${chart(state, books, "portfolio", "Investment value", null, "bar", narrow)}${chart(state, books, "gain", "Monthly gain or loss", null, "bar", narrow)}</div></details>`;
  }

  /* Investments count at what they are worth, so say how that compares with what went in. */
  function market(p) {
    if (p.investedFrom === null || !(p.investedFrom || p.investedMoved || p.invested)) return "";
    const start = p.investedFrom, moved = p.investedMoved, inside = Math.round((start + moved) * 100) / 100, gain = Math.round(((p.invested || 0) - inside) * 100) / 100;
    const sum = moved ? `${C.money(start)} at the start ${moved < 0 ? "−" : "+"} ${C.money(Math.abs(moved))} ${moved < 0 ? "taken out" : "moved in"} = <b>${C.money(inside)}</b>.` : `<b>${C.money(start)}</b> at the start.`;
    if (!p.investedOn) return `<p class="market"><b>Investments:</b> ${sum} Not updated since, so no gain or loss is counted yet. Type today's value in your next check-in.</p>`;
    const share = inside > 0 && !C.isMasked() ? ` (${C.number(Math.round(1000 * Math.abs(gain) / inside) / 10)}%)` : "";
    return `<p class="market"><b>Investments:</b> ${sum} Now <b>${C.money(p.invested)}</b>, going by the value you typed in ${MONTHS[p.investedOn - 1]}: ${gain ? `<b class="${gain > 0 ? "up" : "down"}">${gain > 0 ? "up" : "down"} ${C.money(Math.abs(gain))}${share}</b>` : "<b>no change</b>"}. Prices go up and down. That moves your net worth, never your spending.</p>`;
  }

  function makeUp(p, w) {
    const part = (label, value, note) => `<div><dt>${label}<small>${esc(note)}</small></dt><dd>${C.money(value)}</dd></div>`;
    return `<section class="panel make-up">${sectionTitle("What your net worth is made of")}<dl>` +
      part("Liquid", p.liquid, "Cash plus emergency fund: yours today") +
      part("Invested", p.invested || 0, `${upper(w.invest)}: counts, but isn't emergency money`) +
      part("Owed", p.debt ? -p.debt : 0, "Cards and loans: taken off") +
      part("Net worth", p.netWorth, p.month ? `As of ${MONTHS[p.month - 1]}'s check-in` : "As of your starting point") + `</dl>${market(p)}</section>`;
  }

  function startingPoint(state, cal) {
    const s = state.settings || {}, before = C.carried() || {}, w = words(state);
    const field = (key, label, value, hint, placeholder = "0") => amountField("target", key, label, value, {hint, placeholder, state});
    const when = cal.year === 2027 ? "Dec 31, 2026" : `Dec 31, ${cal.year - 1}`;
    return `<section class="panel starting">${sectionTitle("Starting point", `<button class="link" type="button" data-profile data-k="profile">${w.key === "ZZ" ? "Choose your country" : `${esc(w.name)}, ${esc(C.currency())}: change`}</button>`)}<p class="lede">Once, with what you had on ${when}. Type a total, or list your accounts and Goalbook adds them up.</p><div class="start-fields">` +
      field("cashStart", "Cash", s.cashStart ?? before.cash, `One total: ${w.everyday}.`) +
      field("fundStart", "Emergency fund", s.fundStart ?? before.fund, `Money you can reach quickly, like ${w.savings}.`) +
      field("investedStart", "Investments", s.investedStart ?? before.invested, `What they were worth then, not what you paid. ${upper(w.invest)}.`) +
      field("debtStart", "You owe", s.debtStart ?? before.debt, "Cards and loans. 0 if none.") +
      field("investMonthly", "Invested each month", s.investMonthly, "Optional.") +
      `</div><p class="footnote">Net worth = cash + fund + investments − what you owe.</p></section>`;
  }

  function routine(state, cal) {
    // For the first ten days, last month is the one still to close.
    // Only for someone who was already checking in: a newcomer starts with this month.
    const previous = cal.phase === "during" && cal.month > 1 && cal.date <= 10 && (state.finances[mkey(cal.month - 1)]?.cash ?? null) === null &&
      Object.keys(state.finances).some(m => m < mkey(cal.month));
    const n = previous ? cal.month - 1 : cal.month, key = mkey(n);
    return `<section class="routine"><div><h2>Forget the receipts.</h2><p>Each month, type your pay and the cash left at month end. Goalbook works out what you spent.</p></div>` +
      `<a class="button sun" href="#m${key}" data-jump="check-in" data-k="routine-go">${MONTHS[n - 1]} check-in${icon("right")}</a></section>`;
  }

  /* The sum behind the emergency fund goal, spelled out. */
  function fundSum(state) {
    const f = C.fund(state);
    if (!f.expenses) return `The goal is ${C.FUND_MONTHS} months of this. Leave it blank and Goalbook uses your average spending, once you've done a check-in.`;
    return `${f.ready && f.estimated ? "Your average spending so far, everything included" : "Your goal"}: ${C.FUND_MONTHS} months × <b>${C.money(f.expenses)}</b> = <b>${C.money(f.expenses * C.FUND_MONTHS)}</b>.`;
  }

  function money({state, narrow, cal}) {
    const t = targets(state), columns = [["income","Money in"],["cash","Cash left"],["emergencyFund","Emergency fund"],["invested","Investments"],["debt","You owe"],["added","Moved to investments"]];
    const setUp = (state.settings?.cashStart ?? C.carried()?.cash ?? null) !== null, start = startingPoint(state, cal);
    return head("Money", "Two numbers a month. Goalbook does the math.") +
      routine(state, cal) + (setUp ? "" : start) + `<div id="money-live">${moneyLive(state, narrow, cal)}</div>` + (setUp ? start : "") +
      `<div class="aims"><section class="panel targets">${sectionTitle("What you're aiming for")}<p class="lede">Optional. They draw the target line on your charts.</p><div class="target-fields">` +
      amountField("target", "netWorth", `Net worth by December ${cal.year}`, t.netWorth, {hint: "Everything you have, minus what you owe.", placeholder: "No target yet"}) + amountField("target", "income", "Take-home pay per month", t.income, {state, hint: "What you'd like to earn, not what you earn now.", placeholder: "No target yet"}) + `</div></section>` +
      `<section class="panel targets fund-setup">${sectionTitle("Your emergency fund goal")}<p class="lede">If your pay stopped tomorrow, what would you still have to pay each month? Count rent or mortgage, food, bills, transport and loans. Leave out eating out, shopping and trips.</p>` +
      amountField("target", "expenses", "Must-pay costs per month", state.settings?.expenses, {state, placeholder: "Worked out for you"}) + `<p class="fund-sum" id="fund-sum" aria-live="polite">${fundSum(state)}</p></section></div>` +
      `<details class="panel ledger-box"><summary><h2>Edit past months</h2><span class="hint">All 12 check-ins in one table</span></summary><p class="lede">Blank fund or debt means no change.</p><div class="ledger"><div class="ledger-head" aria-hidden="true"><span>Month</span>${columns.map(([, name]) => `<span>${name}</span>`).join("")}</div>${MONTHS.map((m, i) => {
        const key = mkey(i + 1), f = state.finances[key] || {};
        return `<div class="ledger-row"><b>${m}</b>${columns.map(([field, name]) => amountField(key, field, name, f[field], {compact: true, state, spoken: `${m} ${name.toLowerCase()}`, placeholder: field === "invested" ? "auto" : MAY_STAY.has(field) ? "same" : ""})).join("")}</div>`;
      }).join("")}</div></details>`;
  }

  function journal({state}) {
    const written = MONTHS.filter((_, i) => state.notes[mkey(i + 1)]?.trim()).length;
    const clips = root.Videos?.months().length || 0;
    return head("Journal", clips ? `${written} of 12 months written, ${C.plural(clips, "thankful video")}. Future you will be glad.` : written ? `${written} of 12 months written. Future you will be glad.` : "A few lines a month. Start with one sentence.") +
      (root.Letters?.panel(state) || "") +
      `<div class="journal">${MONTHS.map((m, i) => {
        const key = mkey(i + 1);
        return `<section class="panel entry q${quarterOf(i + 1)}" data-photo-drop="${key}"><div class="entry-head">${A.thumb(i, percent(inMonth(state, i + 1)))}<div><h2>${m}</h2><span>${esc(THEMES[i])}</span></div></div>` +
          `<textarea class="notes" rows="3" data-k="journal-${key}" data-note="${key}" maxlength="10000" aria-label="Journal for ${m}" placeholder="Wins, memories, lessons">${esc(state.notes[key] || "")}</textarea>` +
          `<div class="entry-media">${root.Videos?.tile(key) || ""}${root.Memories.gallery(state, key)}</div></section>`;
      }).join("")}</div>`;
  }

  /* Five places in the menu. Pages that belong together share one, as tabs at the top of the page. */
  const GROUPS = [["Voyage", "map", [["overview", "Voyage"]]],
    ["Planner", "calendar", [["week", "This week"], ["dates", "Calendar"]]],
    ["Goals", "target", [["annual", "Annual goals"], ["habits", "Habit tracker"], ["achievements", "Achievements"]]],
    ["Money", "money", [["money", "Money"]]],
    ["Journal", "journal", [["journal", "Journal"], ["review", "Year in review"]]]];

  function tabs({view}) {
    const group = GROUPS.find(([, , pages]) => pages.length > 1 && pages.some(p => p[0] === view));
    return group ? `<nav class="page-tabs" aria-label="${group[0]} pages">${group[2].map(([key, name]) => `<a href="#${key}" data-k="tab-page-${key}" ${key === view ? 'aria-current="page"' : ""}>${name}</a>`).join("")}</nav>` : "";
  }

  function sidebar({state, view, period, cal}) {
    const current = yes => yes ? 'aria-current="page"' : "";
    return `${GROUPS.map(([name, glyph, pages]) => `<a class="nav-item" href="#${pages[0][0]}" data-k="nav-${pages[0][0]}" ${pages.length > 1 ? `title="${pages.map(p => p[1]).join(", ")}"` : ""} ${current(pages.some(p => p[0] === view))}>${icon(glyph)}${name}</a>`).join("")}<section class="year-nav" aria-labelledby="year-nav-title"><h2 id="year-nav-title">Your months</h2>${QUARTERS.map((name, i) => {
      const q = String(i + 1), done = percent(select(state, "quarter", q));
      return `<div class="leg-nav q${q}"><a class="quarter-link" href="#q${q}" data-k="nav-q${q}" title="${esc(name)}" ${current(view === "quarter" && period === q)}><span class="sr-only">Quarter ${q}, ${SPANS[i]}, ${done}% of milestones done</span><b aria-hidden="true">Q${q}</b><span aria-hidden="true">${done}%</span></a>${[1, 2, 3].map(j => {
        const key = mkey(i * 3 + j), name = MONTHS[i * 3 + j - 1];
        return `<a class="month-link ${Number(key) === cal.month ? "now" : ""}" href="#m${key}" data-k="nav-m${key}" aria-label="${name.slice(0, 3)}, ${name}" ${current(view === "month" && period === key)}>${name.slice(0, 3)}</a>`;
      }).join("")}</div>`;
    }).join("")}</section>`;
  }

  function tabbar({view}) {
    const tabs = [["overview","Voyage","map"],["annual","Goals","target"],["week","Planner","calendar"],["money","Money","money"]];
    return tabs.map(([hash, name, glyph]) => `<a href="#${hash}" data-k="tab-${hash}" ${hash === view || (hash === "annual" && ["habits","achievements","quarter"].includes(view)) || (hash === "week" && view === "dates") ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${name}</span></a>`).join("") +
      `<button data-menu data-k="tab-more" ${["review","journal","month"].includes(view) ? 'aria-current="page"' : ""}>${icon("menu")}<span>More</span></button>`;
  }

  root.Views = {icon, result, fundSum, overview, annual, quarter, month, habits, money, moneyLive, journal, GROUPS, tabs, sidebar, tabbar, where, route, shownAmount, inMonth};
})(globalThis);
