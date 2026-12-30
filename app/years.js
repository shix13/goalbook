"use strict";
/* Switching between years, and starting the next one. */
(root => {
  const C = root.Core, {esc, plural} = C;
  const opensOn = year => `${year}-12-01`;
  const isOpen = year => C.isoDate() >= opensOn(year);

  function card(state, info, {compact = false} = {}) {
    const year = C.yearOf(state), next = year + 1;
    if (root.Online || next > 2099) return "";
    const started = info.years.includes(next), open = isOpen(year);
    if (compact && (started || !open)) return "";
    const text = started ? `${next} is ready, with its own goals, journal and money.`
      : open ? "Bring your habits, pick the goals worth another year, and start with a clean map."
      : `Opens December 1, ${year}. You can look at what would carry over now.`;
    const control = started
      ? `<a class="button sun" href="/?year=${next}#overview" data-k="next-year">Open ${next}${root.Views.icon("right")}</a>`
      : `<button class="button sun" data-next-year data-k="next-year">${open ? `Start ${next}` : `Preview ${next}`}${root.Views.icon("right")}</button>`;
    return `<section class="next-year"><div class="next-year-text"><h2>${started || !open ? `Next voyage: ${next}` : `Ready for ${next}?`}</h2><p>${esc(text)}</p></div>${control}</section>`;
  }

  function habits(state) {
    const latest = new Map();
    for (const goal of state.goals) {
      if (goal.scope === "habit" && (!latest.has(goal.text) || goal.period >= latest.get(goal.text).period)) latest.set(goal.text, goal);
    }
    // Habits still running at the end of the year start ticked.
    const last = [...latest.values()].reduce((max, g) => (g.period > max ? g.period : max), "01");
    return [...latest.values()].map(goal => ({text: goal.text, on: goal.period === last}));
  }

  function start({store, toast}) {
    const $ = id => document.getElementById(id);
    let from = null;

    function open() {
      from = C.yearOf(store.state);
      const next = from + 1, open = isOpen(from);
      const unfinished = store.state.goals.filter(g => g.scope === "annual" && !g.done);
      const ahead = (store.state.events || []).filter(e => !e.done && e.date >= `${next}-01-01`).length;
      const option = (kind, value, text, on) => `<li><label class="switch"><input type="checkbox" data-carry-kind="${kind}" value="${esc(value)}" ${on ? "checked" : ""}><span>${esc(text)}</span></label></li>`;
      $("year-title").textContent = open ? `Start ${next}` : `Preview ${next}`;
      $("year-lead").textContent = open
        ? `Choose what comes with you. ${from} stays exactly as it is, and you can switch back any time.`
        : `This is what you'll be offered on December 1, ${from}. Nothing is created before then.`;
      $("year-habits").innerHTML = habits(store.state).map(h => option("habit", h.text, h.text, h.on)).join("") || "<li>No habits to carry.</li>";
      $("year-goals").innerHTML = unfinished.map(g => option("goal", g.id, g.text, false)).join("") || "<li>You finished every annual goal.</li>";
      const december = store.state.goals.filter(g => g.scope === "month" && g.period === "12" && !g.done);
      $("year-december").innerHTML = december.map(g => option("goal", g.id, g.text, false)).join("") || "<li>Nothing left over in December.</li>";
      $("year-also").textContent = "Also carried: your money targets, monthly expenses and your final emergency fund balance, even if you enter it later" +
        (ahead ? `, plus ${plural(ahead, "date")} in ${next}.` : ".");
      $("year-confirm").hidden = !open;
      $("year-confirm").textContent = `Create ${next}`;
      $("year-dialog").showModal();
    }

    async function create(button) {
      const picked = kind => [...document.querySelectorAll(`#year-dialog [data-carry-kind="${kind}"]:checked`)].map(box => box.value);
      button.disabled = true;
      try {
        // The new year is built from what is saved, so pending edits go first.
        for (let i = 0; i < 50 && (store.dirty || store.busy); i++) {
          await store.save();
          await new Promise(done => setTimeout(done, 100));
        }
        if (store.dirty) throw new Error("your latest changes are not saved yet");
        const {year} = await store.request("/api/year/start", {year: from, revision: store.revision, habits: picked("habit"), goals: picked("goal")});
        location.assign(`/?year=${year}#overview`);
      } catch (error) {
        if (error.status === 409) await store.refresh();
        toast(`Could not start the year: ${error.message}`);
        button.disabled = false;
      }
    }

    document.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button || !store.state) return;
      if (button.dataset.nextYear !== undefined) open();
      else if (button.id === "year-confirm") create(button);
    });
    $("year-select").addEventListener("change", event => {
      store.keepDraft();
      location.assign(`/?year=${event.target.value}#overview`);
    });
  }

  function paint(info, year, name = "") {
    const select = document.getElementById("year-select");
    select.innerHTML = info.years.map(y => `<option value="${y}" ${y === year ? "selected" : ""}>${y}</option>`).join("");
    document.getElementById("year-switch").hidden = info.years.length < 2;
    document.getElementById("brand-year").textContent = name ? `${name}'s ${year}` : `Your ${year}`;
  }

  root.Years = {card, start, paint};
})(globalThis);
