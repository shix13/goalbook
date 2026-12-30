"use strict";
/* The companion sits in a fixed dock and reacts to taps and meals.
 * Three daily tasks each earn a meal; feeding all three keeps it full, happy and growing. It never dies:
 * missed days only make it hungry, and one meal cheers it up again.
 *   state.pet = {kind, name, adopted: "YYYY-MM-DD", past: meals in earlier years,
 *                days: {"YYYY-MM-DD": {goal: true, reflect: true, fed: 0-3}}}
 * The "daily habit" task is read from state.daily, so it needs no record of its own. */
(root => {
  const C = root.Core, esc = C.esc;
  // Persisted slot IDs are shared with older desktop releases and Firebase.
  const KINDS = {
    dog: {label: "Sun", food: "💧", foodName: "a raindrop", names: ["Sunny"]},
    cat: {label: "Teddy bear", food: "🍓", foodName: "a berry", names: ["Teddy"]},
    bird: {label: "Cinnamon bun", food: "🍥", foodName: "some icing", names: ["Cinnamon"]},
    lizard: {label: "Beeswax bee", food: "🍯", foodName: "some honey", names: ["Honey"]}
  };
  const today = () => C.isoDate();
  const addDays = (key, n) => { const [y, m, d] = key.split("-").map(Number); return C.isoDate(new Date(y, m - 1, d + n, 12)); };
  const pref = {
    get: () => { try { return root.localStorage?.getItem("goalbook-pet") !== "off"; } catch { return true; } },
    set: on => { try { root.localStorage?.setItem("goalbook-pet", on ? "on" : "off"); } catch { /* private browsing */ } }
  };

  /* ---------- Local portraits rendered from the playroom models ---------- */
  const portrait = kind => `pets/${kind}.webp?v=objects1`;
  const art = (kind, cls = "") => `<span class="pet-art pet-${kind} ${cls}" aria-hidden="true"><span class="pet-shadow"></span><img src="${portrait(kind)}" alt="" draggable="false"></span>`;

  /* ---------- What it knows about the day ---------- */
  const pet = state => state.pet?.kind ? state.pet : null;
  const day = (state, key = today()) => pet(state)?.days?.[key] || {};
  function tasks(state, key = today()) {
    const d = day(state, key);
    return [
      {id: "habit", title: "Tick a daily habit", link: "#week", done: !!state.daily?.days?.[key] && Object.values(state.daily.days[key]).some(v => v === true)},
      {id: "goal", title: "Finish a goal or a top-3 priority", link: `#m${key.slice(5, 7)}`, done: !!d.goal},
      {id: "reflect", title: "Plan or reflect: top 3, check-in or journal", link: "#week", done: !!d.reflect}
    ];
  }
  const earned = (state, key = today()) => tasks(state, key).filter(t => t.done).length;
  const fed = (state, key = today()) => Math.min(day(state, key).fed || 0, 3);
  const ready = state => Math.max(0, earned(state) - fed(state));
  const meals = (state, withPast = true) => {
    const p = pet(state);
    if (!p) return 0;
    return (withPast ? p.past || 0 : 0) + Object.values(p.days || {}).reduce((n, d) => n + Math.min(d.fed || 0, 3), 0);
  };
  const fullList = state => Object.keys(pet(state)?.days || {}).filter(k => (pet(state).days[k].fed || 0) >= 3).sort();
  const fullDays = state => fullList(state).length;
  function fullRun(state) {
    let best = 0, run = 0, prev = null;
    for (const k of fullList(state)) { run = prev && addDays(prev, 1) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; }
    return best;
  }
  function mood(state) {
    const p = pet(state), t = today(), f = fed(state);
    if (!p) return null;
    if (f >= 3) return {key: "full", text: "Full and happy", face: "♥"};
    if (f > 0) return {key: "content", text: "Content, but could eat", face: "🙂"};
    if (p.adopted === t) return {key: "new", text: "Excited to meet you", face: "✨"};
    let gap = 1;
    while (gap < 60 && !((p.days?.[addDays(t, -gap)]?.fed || 0) > 0) && addDays(t, -gap) >= (p.adopted || "0000")) gap++;
    return gap <= 1 ? {key: "peckish", text: "A little peckish", face: "…"} : {key: "hungry", text: `Hungry: no meals for ${gap} days`, face: "😢"};
  }
  function stage(state) {
    const n = meals(state);
    return n < 15 ? {name: "Baby", scale: .72, next: 15} : n < 60 ? {name: "Young", scale: .86, next: 60} : {name: "Grown", scale: 1, next: null};
  }

  /* ---------- Markup: the card (Voyage page and the pet's own panel) and the adoption card ---------- */
  // Daily fullness is derived from meals eaten, never from unspent rewards.
  function health(state) {
    const n = fed(state);
    const label = ["Hungry", "Still hungry", "Almost full", "Full"][n];
    return `<div class="pet-health" data-meals="${n}"><span>♥ Health</span>
      <span class="pet-track" role="meter" aria-label="Daily fullness" aria-valuemin="0" aria-valuemax="3" aria-valuenow="${n}" aria-valuetext="${label}, ${n} of 3 meals eaten">
        ${[0,1,2].map(i => `<i class="${i < n ? 'filled' : ''}"></i>`).join("")}
      </span><span>${label} · ${n}/3</span></div>`;
  }
  function card(state, {floating = false} = {}) {
    const p = pet(state);
    if (!p) return adopt();
    const k = KINDS[p.kind], m = mood(state), s = stage(state), f = fed(state), r = ready(state), list = tasks(state);
    const bowls = [0, 1, 2].map(i => `<span class="bowl ${i < f ? "full" : i < f + r ? "ready" : ""}" aria-hidden="true">${i < f + r ? k.food : ""}</span>`).join("");
    return `<section class="panel pet-card${floating ? " floating" : ""}" aria-label="${esc(p.name || k.label)}">` +
      `<div class="pet-card-head">${art(p.kind, `mood-${m.key}`)}<div><h2>${esc(p.name || k.label)}</h2><p class="pet-meta">${s.name} ${k.label.toLowerCase()} · ${esc(m.text)}</p>` +
      `<div class="bowls" role="img" aria-label="${f} of 3 meals eaten today${r ? `, ${r} ready` : ""}">${bowls}</div></div>` +
      (floating ? `<button class="round" type="button" data-pet-close aria-label="Close">${root.Views.icon("close")}</button>` : "") + `</div>` +
      health(state) +
      `<h3 class="step">Today's 3 tasks <small>${f} of 3 meals eaten</small></h3><ol class="pet-tasks">${list.map(t => `<li class="${t.done ? "ok" : ""}"><span class="gs-check" aria-hidden="true">${t.done ? "✓" : ""}</span>` +
        `${t.done ? `<span>${esc(t.title)}</span>` : `<a href="${t.link}">${esc(t.title)}</a>`}<span class="sr-only">${t.done ? "Done" : "Not yet"}</span></li>`).join("")}</ol>` +
      `<div class="pet-actions"><button class="toy-open" type="button" data-play>Play in 3D</button><button class="button ${r ? "primary" : ""}" type="button" data-pet-feed data-k="pet-feed${floating ? "-f" : ""}" ${r ? "" : "disabled"}>${r ? `Feed ${esc(p.name || "")} ${k.foodName} ${k.food}` : f >= 3 ? "All fed today ♥" : "Do a task to earn a meal"}</button>` +
      `<button class="link" type="button" data-pet-change data-k="pet-change${floating ? "-f" : ""}">Rename or change pet</button></div>` +
      (s.next ? `<p class="hint">${s.next - meals(state)} more meals until ${esc(p.name || "your pet")} is ${s.name === "Baby" ? "young" : "grown"}.</p>` : "") + `</section>`;
  }
  function adopt(current = null) {
    const kind = current?.kind || "dog";
    return `<section class="panel pet-adopt"><div class="section-title"><h2>${current ? "Change your companion" : "Adopt a companion"}</h2></div>` +
      `<p class="lede">${current ? "Meals and growth stay as they are." : "Tap your companion to make it bounce. Earn meals with 3 daily tasks."}</p>` +
      `<form data-pet-form><fieldset class="pet-kinds"><legend class="sr-only">Choose a pet</legend>${Object.entries(KINDS).map(([key, k]) =>
        `<label class="pet-kind"><input type="radio" name="pet-kind" value="${key}" ${key === kind ? "checked" : ""}>${art(key)}<b>${k.label}</b></label>`).join("")}</fieldset>` +
      `<div class="pet-name-row"><label class="sr-only" for="pet-name">Name</label><input id="pet-name" maxlength="30" autocomplete="off" data-k="pet-name" value="${esc(current?.name || "")}" placeholder="Name, e.g. ${esc(KINDS[kind].names[0])}">` +
      `${current ? `<button class="button" type="button" data-pet-cancel>Cancel</button>` : ""}<button class="button primary" type="submit">${current ? "Save" : "Adopt"}</button></div><button type="button" class="toy-open" data-play>Meet in 3D</button></form></section>`;
  }

  /* ---------- The one on the screen ---------- */
  let layer, el, kindShown, mealTimer;
  function sync(s) {
    const p = s && pet(s), enabled = pref.get() && !document.documentElement.classList.contains("pin-locked");
    invite(s && !p && enabled);
    if (!p || !enabled) {
      if (layer) layer.hidden = true;
      return;
    }
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "pet-layer";
      layer.className = "pet-layer";
      layer.innerHTML = `<button type="button" class="pet" id="pet"><span class="pet-bubble" aria-hidden="true"></span><span class="pet-figure"></span><span class="pet-food" aria-hidden="true"></span></button>`;
      document.body.appendChild(layer);
      el = layer.querySelector("#pet");
    }
    layer.hidden = false;
    if (kindShown !== p.kind) {
      el.querySelector(".pet-figure").innerHTML = art(p.kind);
      kindShown = p.kind;
    }
    const k = KINDS[p.kind], m = mood(s), r = ready(s);
    el.style.setProperty("--pet-scale", stage(s).scale);
    el.querySelector(".pet-bubble").textContent = r ? k.food : m.key === "full" ? "♥" : "";
    el.setAttribute("aria-label", `${p.name || k.label}, your ${k.label.toLowerCase()}. ${m.text}.${r ? ` ${r} meal${r > 1 ? "s" : ""} ready to feed.` : ""} Open its card.`);
  }
  /* Before anyone is adopted: a small button at the bottom of every page, so nobody has to find the card. */
  function invite(show) {
    let button = document.getElementById("pet-invite");
    if (!show) { if (button) button.hidden = true; return; }
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.id = "pet-invite";
      button.className = "pet-invite";
      button.innerHTML = `<span class="pet-invite-art" aria-hidden="true">${art("dog")}</span>`;
      button.title = "Adopt a pet";
      button.setAttribute("aria-label", "Adopt a pet");
      document.body.appendChild(button);
    }
    button.hidden = false;
  }
  function eat(food) {
    if (!el) return;
    const plate = el.querySelector(".pet-food");
    plate.textContent = food;
    clearTimeout(mealTimer);
    mealTimer = setTimeout(() => { plate.textContent = ""; }, 1400);
    cheer();
  }
  function cheer() {
    if (!el || layer.hidden || root.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const img = el.querySelector("img");
    img.getAnimations().forEach(a => a.cancel());
    img.animate([
      {transform: "none"}, {transform: "scale(1.09,.88)", offset: .15},
      {transform: "translateY(-15px) rotate(-5deg)", offset: .42},
      {transform: "scale(1.06,.93)", offset: .66},
      {transform: "translateY(-4px) rotate(2deg)", offset: .82}, {transform: "none"}
    ], {duration: 620, easing: "ease-in-out"});
  }
  const spot = () => el?.getBoundingClientRect();

  root.Pet = {KINDS, portrait, art, health, card, adopt, tasks, earned, fed, ready, meals, fullDays, fullRun, mood, stage, sync, eat, cheer, spot, pref, today};
})(globalThis);
