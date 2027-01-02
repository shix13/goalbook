"use strict";
/* Adding up accounts: list each one with its balance and Goalbook does the sum.
 * Entirely optional. The totals it fills in are the same ones that can be typed, so the money math never needs it.
 *   state.accounts = {"09": {cash: [{id, name, provider?, amount}], fund: [...], invested: [...], debt: [...]}}, with "00" for the starting point */
(root => {
  const C = root.Core, {MONTHS, esc} = C;
  const KINDS = {
    cash: {title: "Cash", provider: "Bank or wallet", example: "BPI", lead: "Open each app and copy its balance. Leave out your emergency fund."},
    fund: {title: "Emergency fund", provider: "Bank or provider", example: "Maya", lead: "Only money kept for emergencies, that you could take out this week."},
    invested: {title: "Investments", provider: "Broker or fund provider", example: "COL Financial", lead: "Type what each one is worth today, as its app shows it. Not what you paid."},
    debt: {title: "What you owe", provider: "Lender or card issuer", example: "BDO", lead: "What is still left to pay on each."},
    income: {title: "Money in", provider: "Employer or client", example: "Studio A", lead: "List take-home amounts by source.", ideas: "salary, freelance, business, bonus, other income"},
    added: {title: "Moved to investments", provider: "Broker or fund provider", example: "Pag-IBIG", lead: "List transfers by investment. Use a minus for withdrawals.", ideas: "stocks, funds, retirement, other investments"},
    expenses: {title: "Must-pay costs", provider: "Payee or provider", example: "Electric company", lead: "List recurring essentials for one month.", ideas: "rent, food, utilities, transport, insurance, loan payments"}
  };
  const kindOf = (month, key) => Object.keys(KINDS).find(kind => C.accountKey(periodOf(month), kind) === key) || null;
  const periodOf = month => (month === "target" ? "00" : month);
  const listOf = (state, period, kind) => state.accounts?.[period]?.[kind] || [];
  const when = period => (period === "00" ? "your starting point" : MONTHS[Number(period) - 1]);

  /* The same accounts as last time, so only what changed has to be typed. */
  function earlier(state, period, kind) {
    if (period === "00" && ["expenses","income","added"].includes(kind)) return null;
    for (let n = Number(period) - 1; n >= (kind === "income" ? 1 : 0); n--) {
      const list = listOf(state, C.mkey(n), kind);
      if (list.length) return {list, from: when(C.mkey(n))};
    }
    if (["expenses","income","added"].includes(kind)) return null;
    const before = C.carried();
    return before?.accounts?.[kind]?.length ? {list: before.accounts[kind], from: String(before.year)} : null;
  }

  /* The button under an amount. */
  function button(state, month, key, spoken) {
    const kind = kindOf(month, key);
    if (!kind) return "";
    const period = periodOf(month), n = listOf(state, period, kind).length;
    const noun = ({income:"source", expenses:"cost", added:"transfer"})[kind] || "account";
    const action = n ? `${C.plural(n, noun)}: edit` : `Add up my ${noun}s`;
    return `<button class="link add-up" type="button" data-add-up="${period}" data-kind="${kind}" data-k="add-up-${period}-${kind}" aria-label="${esc(spoken + ": " + action)}">${n ? "" : root.Views.icon("plus")}${action}</button>`;
  }
  const listed = (state, month, key) => { const kind = kindOf(month, key); return !!kind && listOf(state, periodOf(month), kind).length > 0; };

  /* Names to start from, in the words of the plan's country. */
  function ideas(state, kind) {
    const w = root.Countries.get(state.settings);
    const text = KINDS[kind].ideas || (kind === "debt" ? "credit card, personal loan, car loan, home loan, owed to family" : {cash: w.everyday, fund: w.savings, invested: w.invest}[kind]);
    return text.split(/, | or | and /).map(x => x.replace(/^(a|an|your|own) /, "").trim()).filter(Boolean).map(x => x.charAt(0).toUpperCase() + x.slice(1)).slice(0, 6);
  }

  /* What was on screen when the list opened, what it says now, and what is saved by now. Another tab or device may have
   * saved other accounts meanwhile, so only what was changed here is changed. */
  function combine(shown, mine, saved) {
    const was = new Map(shown.map(a => [a.id, a])), now = new Map(saved.map(a => [a.id, a])), kept = new Set(mine.map(a => a.id));
    const list = mine.filter(a => !(was.has(a.id) && saved.length && !now.has(a.id) && C.same(a, was.get(a.id)))) // deleted elsewhere, untouched here
      .map(a => {
        const b = was.get(a.id), s = now.get(a.id);
        if (!b || !s) return a;
        const provider = a.provider === b.provider ? s.provider : a.provider;
        return {id: a.id, ...(provider ? {provider} : {}), name: a.name === b.name ? s.name : a.name, amount: a.amount === b.amount ? s.amount : a.amount};
      });
    return [...list, ...saved.filter(a => !was.has(a.id) && !kept.has(a.id))];
  }

  root.Accounts = {KINDS, kindOf, button, listed, listOf, earlier, ideas, combine, start};

  function start({store, render, toast}) {
    const $ = id => document.getElementById(id), dialog = $("accounts-dialog"), box = $("accounts-rows");
    let open = null;

    const row = ({id = "", name = "", provider = "", amount = null, was = ""} = {}) => {
      const k = KINDS[open.kind];
      return `<div class="account-row" data-account="${esc(id)}">
        <label>Type or nickname<input class="account-name" maxlength="40" autocomplete="off" placeholder="${esc(ideas(store.state, open.kind)[0])}" value="${esc(name)}"></label>
        <label>${k.provider}<input class="account-provider" list="account-providers" maxlength="60" autocomplete="off" placeholder="${esc(open.example)} (optional)" value="${esc(provider)}"></label>
        <label>Amount<span class="amount"><span aria-hidden="true">${esc(C.symbol())}</span><input class="account-amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${amount === null ? "" : esc(C.number(amount))}"></span></label>
        <button class="round" type="button" data-account-remove aria-label="Remove ${esc([name,provider].filter(Boolean).join(" ") || "this entry")}">${root.Views.icon("close")}</button>${was ? `<small>${esc(was)}</small>` : ""}</div>`;
    };
    const rows = () => [...box.children].map(el => {
      const field = el.querySelector(".account-amount"), {value, error} = C.parseAmount(field.value);
      return {el, field, id: el.dataset.account, provider: el.querySelector(".account-provider").value.trim(), name: el.querySelector(".account-name").value.trim(), value,
        error: error || (value < 0 && !(open.period !== "00" && ["cash","added"].includes(open.kind)) ? "This can't be below zero." : "")};
    });
    function paint() {
      const all = rows(), sum = all.reduce((total, r) => total + (r.error ? 0 : r.value || 0), 0), used = all.map(r => r.name.toLowerCase());
      $("accounts-total").textContent = C.money(Math.round(sum * 100) / 100);
      const chips = ideas(store.state, open.kind).filter(x => !used.includes(x.toLowerCase()));
      $("accounts-ideas").innerHTML = chips.map(x => `<button class="chip" type="button" data-account-idea="${esc(x)}">${root.Views.icon("plus")}${esc(x)}</button>`).join("") + `<button class="chip" type="button" data-account-idea="">${root.Views.icon("plus")}Another</button>`;
    }
    function add(account, focus) {
      box.insertAdjacentHTML("beforeend", row(account));
      const last = box.lastElementChild;
      paint();
      if (focus) last.querySelector(account.name ? ".account-provider" : ".account-name").focus();
    }
    function show(period, kind) {
      const state = store.state, k = KINDS[kind], now = listOf(state, period, kind), before = now.length ? null : earlier(state, period, kind);
      const start = period === "00", key = C.accountKey(period, kind);
      const typed = (start ? state.settings : state.finances[period])?.[key];
      const previous = typed == null ? before : null;
      const ph = root.Countries.get(state.settings).key === "PH";
      const providers = new Set(Object.values(state.accounts || {}).flatMap(group => (group[kind] || []).map(a => a.provider)).filter(Boolean));
      if (ph && ["cash","fund","debt"].includes(kind)) {
        for (const bank of ["BDO","BPI","Metrobank","UnionBank","Maya","GoTyme","GCash","CIMB","Tonik"]) providers.add(bank);
      }
      $("account-providers").innerHTML = [...providers].map(v => `<option value="${esc(v)}"></option>`).join("");
      open = {period, kind, example: ph || ["expenses","income"].includes(kind) ? k.example : "Name", shown: C.clone(now.length ? now : previous?.list || [])};
      const title = start && {added:"Invested each month",income:"Monthly income target",expenses:"Monthly essentials"}[kind];
      $("accounts-title").textContent = title || `${k.title}, ${start ? "starting point" : when(period)}`;
      $("accounts-lead").textContent = start && kind === "added" ? "List your usual monthly contributions." : k.lead;
      $("accounts-error").textContent = "";
      box.innerHTML = now.length ? now.map(row).join("") : previous ? previous.list.map(a => row({...a, was: `Same as ${before.from}, unless you change it`})).join("") : row({amount: typed ?? null});
      paint();
      dialog.showModal();
      (previous ? box.querySelector(".account-amount") : box.querySelector(".account-name")).focus();
    }

    function save() {
      const bad = rows().find(r => r.error);
      for (const r of rows()) r.field.setAttribute("aria-invalid", String(!!r.error));
      if (bad) { $("accounts-error").textContent = bad.error; bad.field.focus(); return; }
      const mine = rows().filter(r => r.name || r.provider || r.value !== null).map((r, i) => ({id: r.id || crypto.randomUUID(), name: r.name || `Entry ${i + 1}`, ...(r.provider ? {provider:r.provider} : {}), amount: r.value ?? 0}));
      const {period, kind, shown} = open, list = combine(shown, mine, listOf(store.state, period, kind));
      if (list.length > 60) { $("accounts-error").textContent = "That's more than 60 accounts. Put some together."; return; }
      const k = KINDS[kind], old = C.clone(listOf(store.state, period, kind));
      const target = state => (period === "00" ? state.settings ??= {} : state.finances[period] ??= {}), key = C.accountKey(period, kind);
      const was = target(store.state)[key], had = key in target(store.state);
      const put = (next, total) => {
        store.update(state => {
          state.accounts ??= {};
          const here = state.accounts[period] ??= {};
          if (next.length) here[kind] = next; else delete here[kind];
          if (!Object.keys(here).length) delete state.accounts[period];
          if (total === undefined) delete target(state)[key]; else target(state)[key] = total;
          if (key === "cash" && total !== null && total !== undefined) C.freezeInvested(state, period);
        });
        render();
      };
      const total = C.accountTotal(list);
      if (Math.abs(total) > 1e12) { $("accounts-error").textContent = "The total is too large."; return; }
      if (list.length && period === "00" && ["expenses","income"].includes(kind) && total < 1) {
        $("accounts-error").textContent = `Enter a total of at least ${C.money(1)}.`;
        return;
      }
      // Nothing listed before or now: a total typed by hand stays.
      if (list.length || old.length) put(list, list.length ? total : null);
      dialog.close();
      if (list.length || old.length) toast(list.length ? `${k.title}: ${C.money(total)} from ${C.plural(list.length, "item")}` : `${k.title} cleared`, () => put(old, had ? was : undefined));
      document.querySelector(`[data-k="add-up-${period}-${kind}"]`)?.focus({preventScroll: true});
    }

    document.addEventListener("click", event => {
      const el = event.target.closest("[data-add-up]");
      if (el && store.state) { event.preventDefault(); show(el.dataset.addUp, el.dataset.kind); }
    });
    // An added-up total can't be typed over: it would no longer match its accounts.
    document.addEventListener("keydown", event => {
      if (event.key === "Enter" && event.target.matches?.("input[data-add-up]")) { event.preventDefault(); show(event.target.dataset.addUp, event.target.dataset.kind); }
    });
    dialog.addEventListener("click", event => {
      const idea = event.target.closest("[data-account-idea]"), gone = event.target.closest("[data-account-remove]");
      if (idea) {
        const name = idea.dataset.accountIdea, empty = rows().find(r => !r.name);
        // The first, still unnamed line takes the name instead of being left behind.
        if (name && empty) { empty.el.querySelector(".account-name").value = name; paint(); empty.el.querySelector(".account-provider").focus(); } else add({name}, true);
      } else if (gone) {
        const el = gone.closest(".account-row"), next = el.nextElementSibling || el.previousElementSibling;
        el.remove();
        paint();
        (next?.querySelector(".account-name") || $("accounts-ideas").querySelector("button")).focus();
      }
    });
    dialog.addEventListener("input", event => {
      if (event.target.matches(".account-amount")) { event.target.removeAttribute("aria-invalid"); event.target.closest(".account-row").querySelector("small")?.remove(); $("accounts-error").textContent = ""; }
      paint();
    });
    // Enter goes down the balances, and saves on the last one.
    dialog.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing || !event.target.matches(".account-row input")) return;
      event.preventDefault();
      const here = event.target.closest(".account-row");
      if (event.target.matches(".account-name")) here.querySelector(".account-provider").focus();
      else if (event.target.matches(".account-provider")) here.querySelector(".account-amount").focus();
      else if (here.nextElementSibling) { const next = here.nextElementSibling.querySelector(".account-amount"); next.focus(); next.select(); }
      else save();
    });
    $("accounts-form").addEventListener("submit", event => { event.preventDefault(); save(); });
  }
})(globalThis);
