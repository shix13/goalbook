"use strict";
/* Tips and tricks for someone new: a "Getting started" checklist on the Voyage page and one short tip per page.
 * Which tips were dismissed is remembered per browser. The Tips switch in the sidebar turns them all off, or back on. */
(root => {
  const C = root.Core, esc = C.esc;
  const store = (() => { try { return root.localStorage; } catch { return null; } })();
  const get = key => { try { return store?.getItem(`goalbook-${key}`) ?? null; } catch { return null; } };
  const set = (key, value) => { try { store?.setItem(`goalbook-${key}`, value); } catch { /* private browsing */ } };
  const seen = () => { try { return JSON.parse(get("tips-seen") || "[]"); } catch { return []; } };

  const enabled = () => get("tips") !== "off";
  function turn(on) {
    set("tips", on ? "on" : "off");
    if (!on) stop(false);
    if (on) { set("tips-seen", "[]"); set("tips-start", ""); }
  }
  const did = name => set(`did-${name}`, "1");
  const done = name => get(`did-${name}`) === "1";

  /* A short guided tour per page: a bubble points at each part in turn, with Next and Skip.
   * [CSS selector of what it points at, title, text]. Steps whose target isn't on the page are left out. */
  const TOURS = {
    overview: [
      [".week-card", "Start with today", "Review your priorities and mark a habit as you go. Open This week to change the plan."],
      [".hero", "Your year is a voyage", "Each island is a month. It grows as you finish that month's actions and habits, and raises a gold flag at 100%. Select an island to open it."],
      [".year-pill", "Days left", "Today's day of the year is always up here. Select it to see your level and badges."],
      [".week-card", "Today", "Tick today's daily habits right here to keep your 🔥 streak going."],
      [".pet-card, .pet-adopt", "Your companion", "Three daily tasks each earn a meal. Feed your pet to keep it happy and help it grow. Tap it on the screen any time."],
      [".scores", "Your progress", "How much of each kind of goal you've finished so far."],
      ["#add-goal", "Make it yours", "Add annual goals, milestones, monthly actions or habits any time."]],
    week: [
      [".daily-wrap, .daily-add", "Daily habits", "Tap a circle to tick a day. Days in a row grow a 🔥 streak, and today not ticked yet never breaks it."],
      [".top-list", "Top 3 this week", "Three things that would make this week a win. Tick them off as you go."],
      [".checkin", "Sunday check-in", "Five minutes on Sunday: rate the week, note wins and lessons, and set next week's top 3."]],
    annual: [
      [".goal .check", "One step at a time", "Plan your next step or use + to log progress. Select the circle only when the entire goal is complete."],
      [".goal .star", "Focus", "The star pins a goal to the Voyage page, so the few that matter stay in sight."],
      [".goal [data-edit]", "Edit, target, delete", "Reword a goal, move it, or give it a target to count with + and −."]],
    quarter: [[".goals", "Milestones", "Milestones split the year into four legs. Finish them all to earn Leg complete."]],
    month: [
      [".goals", "Actions", "One-off things for this month. Tick them as you go."],
      [".check-in", "Money check-in", "On payday, what came in. At month end, the cash left. Goalbook works out the rest."],
      ["#month-notes", "Reflection", "A few lines on the month. The buttons above add quick prompts."]],
    habits: [[".matrix", "Every habit, all year", "One row per habit, one column per month. Tick a box when you kept it that month."]],
    money: [
      [".starting", "Starting point", "Fill this in once, with rough totals. No need to list each account."],
      ["[data-profile]", "Your country", "Goalbook uses the accounts, bonuses and number style people have where you live."],
      [".routine .button", "Monthly check-in", "Two numbers a month: pay and cash left. Spending and saving are worked out for you."]],
    journal: [[".journal .notes", "A page a month", "Write a short reflection. Drag, paste or pick photos; their location data is removed."]],
    dates: [
      [".cal-panel", "Your month at a glance", "Select any day to open it. Important dates show by name, and 2/3 means two of three daily habits done."],
      [".cal-form", "Don't miss a thing", "Add birthdays, deadlines and trips. The next ones show on the Voyage page."]],
    achievements: [
      [".level-card", "Your level", "Every goal and daily habit earns XP. Levels go from Deckhand to Legend of the Seas."],
      [".badges", "Badges", "They unlock with a fanfare. Grey ones show how close you are."]],
    review: [["#review-print", "Your year, kept", "Your wins, notes and photos in one place. Print it or save it as a PDF."]]
  };
  const key = view => view;
  const page = () => ""; // tips no longer sit at the top of the page
  function close(k) {
    const list = seen();
    if (!list.includes(k)) set("tips-seen", JSON.stringify([...list, k]));
  }

  let running = null; // {key, steps, at}
  const $ = id => document.getElementById(id);
  function bubble() {
    let el = $("tour");
    if (!el) {
      el = document.createElement("div");
      el.id = "tour";
      el.className = "tour";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-labelledby", "tour-title");
      el.innerHTML = '<span class="tour-arrow" aria-hidden="true"></span><small id="tour-count"></small><b id="tour-title"></b><p id="tour-text"></p>' +
        '<div class="tour-actions"><button class="link" type="button" id="tour-skip">Skip</button><button class="button primary" type="button" id="tour-next">Next</button></div>';
      document.body.appendChild(el);
      el.querySelector("#tour-skip").addEventListener("click", () => stop(true));
      el.querySelector("#tour-next").addEventListener("click", () => show(running ? running.at + 1 : 0));
      el.addEventListener("keydown", event => { if (event.key === "Escape") { event.stopPropagation(); stop(true); } });
    }
    return el;
  }
  const target = () => running && document.querySelector(running.steps[running.at][0]);

  function place() {
    const el = $("tour"), spot = target();
    document.querySelectorAll(".tour-target").forEach(x => x !== spot && x.classList.remove("tour-target"));
    if (!el || !running) return;
    if (!spot) { el.hidden = true; return; }
    spot.classList.add("tour-target");
    el.hidden = false;
    const r = spot.getBoundingClientRect(), b = el.getBoundingClientRect(), gap = 14, vw = innerWidth, vh = innerHeight;
    let side = r.bottom + gap + b.height <= vh ? "below" : r.top - gap - b.height >= 64 ? "above" : "inside";
    // Too tall to point at from outside: dock at the bottom of the screen, clear of the phone tab bar.
    const bar = document.getElementById("tabbar")?.offsetHeight || 0;
    let top = side === "below" ? r.bottom + gap : side === "above" ? r.top - gap - b.height : vh - b.height - bar - 16;
    const mid = Math.max(r.left, 0) + Math.min(r.width, vw) / 2;
    const left = Math.max(12, Math.min(vw - b.width - 12, mid - b.width / 2));
    el.dataset.side = side;
    el.style.top = `${top}px`;
    el.style.left = `${left}px`;
    el.querySelector(".tour-arrow").style.left = `${Math.max(18, Math.min(b.width - 18, mid - left))}px`;
  }

  function show(at) {
    if (!running) return;
    if (at >= running.steps.length) { stop(true); return; }
    running.at = at;
    const el = bubble(), [, title, text] = running.steps[at], last = at === running.steps.length - 1;
    el.querySelector("#tour-count").textContent = running.steps.length > 1 ? `Tip ${at + 1} of ${running.steps.length}` : "Tip";
    el.querySelector("#tour-title").textContent = title;
    el.querySelector("#tour-text").textContent = text;
    el.querySelector("#tour-next").textContent = last ? "Got it" : "Next";
    el.querySelector("#tour-skip").hidden = last;
    const spot = target();
    if (at > 0) spot?.scrollIntoView({block: spot.getBoundingClientRect().height > innerHeight * .6 ? "start" : "center", behavior: "instant"});
    requestAnimationFrame(() => { place(); if (at > 0) el.querySelector("#tour-next").focus({preventScroll: true}); });
  }

  function stop(finished) {
    if (running && finished) close(running.key);
    running = null;
    const el = $("tour");
    if (el) el.hidden = true;
    document.querySelectorAll(".tour-target").forEach(x => x.classList.remove("tour-target"));
  }

  /* Called after a page opens. Waits while a dialog (like the welcome screen) is open. */
  let waiting = null;
  function tour(view, tries = 0) {
    clearTimeout(waiting);
    const k = key(view);
    if (running && running.key !== k) stop(false); // moved on: it shows again next time
    if (!enabled() || running || seen().includes(k) || !TOURS[k]) return;
    if (document.querySelector("dialog[open], html.pin-locked, .badge-pop.show, #toast.show")) {
      if (tries < 120) waiting = setTimeout(() => tour(view, tries + 1), 700);
      return;
    }
    if (document.activeElement?.matches("textarea, input, select, [contenteditable=true]")) return;
    const steps = TOURS[k].filter(([sel]) => document.querySelector(sel));
    if (!steps.length) return;
    running = {key: k, steps, at: 0};
    show(0);
  }
  if (root.addEventListener) {
    root.addEventListener("resize", () => place());
    root.addEventListener("scroll", () => place(), {passive: true});
  }

  /* The checklist: each step ticks itself when it's done. */
  const mac = /Mac|iPhone|iPad/.test(root.navigator?.platform || "");
  function steps(state) {
    const goals = state.goals;
    return [
      ["Add a goal of your own", "Use New goal at the top right.", goals.some(g => !/^(ex|goal)-\d+$/.test(g.id)), null],
      ["Finish a goal", "Select the circle once you reach your target.", goals.some(g => g.done), "#annual"],
      ["Star a goal", "The ☆ on a goal pins it to this page.", goals.some(g => g.focus), "#annual"],
      ["Tick a daily habit", "Start a streak in Planner.", Object.keys(state.daily?.days || {}).length > 0, "#week"],
      ["Do a weekly check-in", "Five minutes on Sunday: how it went, and next week's top 3.", Object.values(state.weeks || {}).some(w => w.checked), "#week"],
      ["Do a money check-in", "Type this month's pay, then the cash left at month end.", Object.values(state.finances || {}).some(f => (f.income ?? null) !== null), "#money"],
      ["Write a reflection", "A few lines about your month, in Journal.", Object.values(state.notes || {}).some(n => n?.trim()), "#journal"],
      [`Search with ${mac ? "⌘" : "Ctrl"} K`, "Jump to any goal or page from the keyboard.", done("search"), null],
    ];
  }
  function start(state) {
    if (!enabled() || get("tips-start") === "closed") return "";
    const list = steps(state), count = list.filter(s => s[2]).length;
    const all = count === list.length;
    return `<section class="panel getting-started" aria-labelledby="gs-title"><div class="section-title"><h2 id="gs-title">${all ? "You're all set!" : "Getting started"}</h2>` +
      `<button class="link" type="button" data-hint-start-close data-k="gs-close">${all ? "Close" : "Hide"}</button></div>` +
      `<p class="lede">${all ? "You've tried everything Goalbook does. Turn tips back on any time with the Tips switch in settings." : `${count} of ${list.length} done. Each step ticks itself when you've tried it.`}</p>` +
      `<progress class="bar" max="${list.length}" value="${count}" aria-label="Getting started progress"></progress>` +
      `<ol class="gs-steps">${list.map(([title, text, ok, href]) => `<li class="${ok ? "ok" : ""}"><span class="gs-check" aria-hidden="true">${ok ? "✓" : ""}</span>` +
        `<div><b>${href && !ok ? `<a href="${href}">${esc(title)}</a>` : esc(title)}</b><small>${esc(text)}</small></div><span class="sr-only">${ok ? "Done" : "Not yet"}</span></li>`).join("")}</ol></section>`;
  }
  const closeStart = () => set("tips-start", "closed");

  root.Tips = {page, start, close, closeStart, enabled, turn, did, tour, place};
})(globalThis);
