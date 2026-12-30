"use strict";
/* The companion: a dog, cat, bird or lizard that wanders along the bottom of the screen.
 * Three daily tasks each earn a meal; feeding all three keeps it full, happy and growing. It never dies:
 * missed days only make it hungry and slow, and one meal cheers it up again.
 *   state.pet = {kind, name, adopted: "YYYY-MM-DD", past: meals in earlier years,
 *                days: {"YYYY-MM-DD": {goal: true, reflect: true, fed: 0-3}}}
 * The "daily habit" task is read from state.daily, so it needs no record of its own. */
(root => {
  const C = root.Core, esc = C.esc;
  const KINDS = {
    dog: {label: "Dog", food: "🦴", foodName: "a treat", names: ["Biscuit", "Max", "Luna", "Mochi"], speed: 40},
    cat: {label: "Cat", food: "🐟", foodName: "some fish", names: ["Miso", "Nala", "Oliver", "Pepper"], speed: 34},
    bird: {label: "Bird", food: "🌻", foodName: "some seeds", names: ["Kiwi", "Sunny", "Pip", "Mango"], speed: 32},
    lizard: {label: "Lizard", food: "🦗", foodName: "a cricket", names: ["Ziggy", "Rex", "Basil", "Spike"], speed: 22}
  };
  const today = () => C.isoDate();
  const addDays = (key, n) => { const [y, m, d] = key.split("-").map(Number); return C.isoDate(new Date(y, m - 1, d + n, 12)); };
  const pref = {
    get: () => { try { return root.localStorage?.getItem("goalbook-pet") !== "off"; } catch { return true; } },
    set: on => { try { root.localStorage?.setItem("goalbook-pet", on ? "on" : "off"); } catch { /* private browsing */ } }
  };

  /* ---------- Local portraits rendered from the playroom models ---------- */
  const portrait = kind => `pets/${kind}.webp?v=3d1`;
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
      `<p class="lede">${current ? "Meals and growth stay as they are." : "It lives on your screen. Do 3 small tasks a day to feed it."}</p>` +
      `<form data-pet-form><fieldset class="pet-kinds"><legend class="sr-only">Choose a pet</legend>${Object.entries(KINDS).map(([key, k]) =>
        `<label class="pet-kind"><input type="radio" name="pet-kind" value="${key}" ${key === kind ? "checked" : ""}>${art(key)}<b>${k.label}</b></label>`).join("")}</fieldset>` +
      `<div class="pet-name-row"><label class="sr-only" for="pet-name">Name</label><input id="pet-name" maxlength="30" autocomplete="off" data-k="pet-name" value="${esc(current?.name || "")}" placeholder="Name, e.g. ${esc(KINDS[kind].names[0])}">` +
      `${current ? `<button class="button" type="button" data-pet-cancel>Cancel</button>` : ""}<button class="button primary" type="submit">${current ? "Save" : "Adopt"}</button></div><button type="button" class="toy-open" data-play>Meet in 3D</button></form></section>`;
  }

  /* ---------- The one on the screen ---------- */
  let layer = null, el = null, state = null, raf = 0, last = 0, kindShown = null;
  const walk = {x: 120, y: 0, distance: 0, dir: 1, mode: "idle", until: 0, target: 300};
  const motion = root.matchMedia?.("(prefers-reduced-motion: reduce)");
  const reduced = () => motion?.matches;
  const night = () => { const h = new Date().getHours(); return h >= 22 || h < 6; };
  /* Stays in the main area, so it never covers the sidebar's buttons. */
  function bounds() {
    const side = document.querySelector(".workspace")?.getBoundingClientRect().left || 0, w = el?.offsetWidth || 110;
    return {min: side + 8, max: Math.max(side + 40, innerWidth - w - 8)};
  }

  function ensure() {
    if (layer?.isConnected) return;
    layer = document.createElement("div");
    layer.id = "pet-layer";
    layer.className = "pet-layer";
    layer.innerHTML = `<button type="button" class="pet" id="pet" aria-label="Your pet"><span class="pet-bubble" aria-hidden="true"></span><span class="pet-z" aria-hidden="true">z<i>z</i></span><span class="pet-flip"></span><span class="pet-food" aria-hidden="true"></span></button>`;
    document.body.appendChild(layer);
    el = layer.querySelector("#pet");
    kindShown = null;
  }
  function setMode(mode, seconds) {
    walk.mode = mode;
    walk.until = performance.now() + seconds * 1000;
    if (mode === "walk") {
      const {min, max} = bounds();
      walk.dir = walk.x < min + 70 ? 1 : walk.x > max - 70 ? -1 : Math.random() < .5 ? -1 : 1;
      walk.start = walk.x;
      walk.target = Math.max(min, Math.min(max, walk.x + walk.dir * (130 + Math.random() * 510)));
      walk.startY = walk.y;
      walk.endY = Math.random() * Math.min(110, innerHeight * .13, Math.abs(walk.target - walk.x) * .36);
    }
    paint();
  }
  function next() {
    const m = mood(state)?.key;
    if (reduced()) return setMode("idle", 30);
    if ((night() && walk.mode !== "sleep") || (m === "hungry" && Math.random() < .5)) return setMode("sleep", 12 + Math.random() * 20);
    const roll = Math.random();
    if (walk.mode === "walk") return setMode("idle", 1 + Math.random() * 2);
    if (roll < .8) return setMode("walk", 30);
    if (roll < .97) return setMode("idle", 2 + Math.random() * 5);
    return setMode("sleep", 8 + Math.random() * 10);
  }
  function paint() {
    if (!el || !state) return;
    const p = pet(state), m = mood(state), r = ready(state), s = stage(state);
    el.className = `pet pet-kind-${p.kind} mode-${walk.mode} mood-${m.key}`;
    el.style.setProperty("--pet-scale", s.scale);
    walk.scale = s.scale;
    walk.speed = KINDS[p.kind].speed * (m.key === "hungry" ? .65 : m.key === "full" ? 1.15 : 1);
    el.querySelector(".pet-flip").classList.toggle("left", walk.dir < 0);
    const bubble = el.querySelector(".pet-bubble");
    bubble.textContent = walk.mode === "eat" ? "" : r ? KINDS[p.kind].food : m.key === "full" ? "♥" : m.key === "hungry" || m.key === "peckish" ? KINDS[p.kind].food + "?" : "";
    bubble.classList.toggle("ask", !!r || m.key === "hungry");
    el.setAttribute("aria-label", `${p.name || KINDS[p.kind].label}, your ${KINDS[p.kind].label.toLowerCase()}. ${m.text}.${r ? ` ${r} meal${r > 1 ? "s" : ""} ready to feed.` : ""} Open its card.`);
  }
  function frame(now) {
    raf = 0;
    if (!el?.isConnected || !state || !pet(state) || !pref.get()) return;
    const dt = Math.min(.1, (now - (last || now)) / 1000);
    last = now;
    if (layer.hidden) return;
    if (reduced()) {
      if (walk.mode === "walk") setMode("idle", 0);
      return;
    }
    if (document.getElementById("toy-room") || el.matches(":focus-visible, :hover")) {
      raf = requestAnimationFrame(frame);
      return;
    }
    if (walk.mode === "walk") {
      const step = Math.min(Math.abs(walk.target - walk.x), walk.speed * dt);
      walk.x += walk.dir * step;
      walk.distance += step;
      const progress = Math.min(1, Math.abs(walk.x - walk.start) / Math.max(1, Math.abs(walk.target - walk.start)));
      walk.y = walk.startY + (walk.endY - walk.startY) * (.5 - .5 * Math.cos(Math.PI * progress));
      // Advance the 16 rendered poses by ground distance so slower pets plant their feet.
      const stride = (el.offsetWidth || 96) * walk.scale * (kindShown === "lizard" ? .16 : .26);
      const pose = Math.floor(walk.distance * 16 / stride) % 16;
      if (pose !== walk.pose) {
        walk.sheet.style.backgroundPositionX = pose * 100 / 15 + "%";
        walk.pose = pose;
      }
      if (Math.abs(walk.target - walk.x) < .01) next();
    } else if (now >= walk.until) next();
    el.style.transform = `translate(${walk.x}px,${-walk.y}px)`;
    raf = requestAnimationFrame(frame);
  }

  /* Called on every render: shows, hides or updates the pet. */
  function sync(s) {
    state = s;
    invite(s && !pet(s) && pref.get());
    if (!s || !pet(s) || !pref.get() || document.documentElement.classList.contains("pin-locked")) {
      if (layer) layer.hidden = true;
      return;
    }
    ensure();
    layer.hidden = false;
    if (kindShown !== s.pet.kind) {
      el.querySelector(".pet-flip").innerHTML = art(s.pet.kind);
      kindShown = s.pet.kind;
      walk.sheet = document.createElement("span");
      walk.sheet.className = "pet-stride";
      walk.sheet.style.backgroundImage = `url("pets/${kindShown}-walk.webp")`;
      el.querySelector(".pet-art").append(walk.sheet);
      walk.pose = -1;
      walk.y = 0;
      const b = bounds();
      walk.x = b.min + (b.max - b.min) * .3;
      // A new friend says hello by running around, even at night.
      if (reduced()) setMode("idle", 30); else setMode("walk", 30);
    }
    const b = bounds();
    walk.x = Math.max(b.min, Math.min(b.max, walk.x));
    el.style.transform = `translate(${walk.x}px,${-walk.y}px)`;
    paint();
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }
  root.addEventListener?.("resize", () => {
    if (layer && !layer.hidden) {
      sync(state);
      if (walk.mode === "walk") setMode("walk", 30);
    }
  });
  motion?.addEventListener?.("change", () => {
    if (layer && !layer.hidden) { setMode(reduced() ? "idle" : "walk", 30); sync(state); }
  });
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
    setMode("eat", 2.6);
    setTimeout(() => { plate.textContent = ""; if (walk.mode === "eat") setMode("happy", 1.4); }, 2600);
  }
  function cheer() { setMode("happy", 1.2); }
  const spot = () => el?.getBoundingClientRect();

  root.Pet = {KINDS, portrait, art, health, card, adopt, tasks, earned, fed, ready, meals, fullDays, fullRun, mood, stage, sync, eat, cheer, spot, pref, today};
})(globalThis);
