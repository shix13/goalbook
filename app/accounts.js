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
    if (kind === "added") {
      const list = listOf(state,"00","added");
      return list.length ? {list,from:"your monthly plan"} : null;
    }
    for (let n = Number(period) - 1; n >= (kind === "income" ? 1 : 0); n--) {
      const list = listOf(state, C.mkey(n), kind);
      if (list.length) return {list, from: when(C.mkey(n))};
      if ((n ? state.finances[C.mkey(n)] : state.settings)?.[C.accountKey(C.mkey(n),kind)] != null) return null;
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
        const color = a.color === b.color ? s.color : a.color;
        return {id: a.id, ...(color ? {color} : {}), ...(provider ? {provider} : {}), name: a.name === b.name ? s.name : a.name, amount: a.amount === b.amount ? s.amount : a.amount};
      });
    return [...list, ...saved.filter(a => !was.has(a.id) && !kept.has(a.id))];
  }

  const balances = ["cash","fund","invested","debt"];
  const colors = ["teal","blue","plum","gold","coral"];
  const label = a => [a.provider, a.name].filter(Boolean).join(" · ");
  const normalize = text => text.trim().toLowerCase().replace(/\s+/g, " ");
  function duplicate(list) {
    const seen = new Set();
    for (const a of list) {
      const key = JSON.stringify([normalize(a.provider || ""), normalize(a.name)]);
      if (seen.has(key)) return true;
      seen.add(key);
    }
    return false;
  }

  // Stop at a hand-typed total. Older accounts may no longer represent that balance.
  function balanceAt(state, period, kind) {
    for (let n = Number(period); n >= 0; n--) {
      const p = C.mkey(n), list = listOf(state,p,kind);
      if (list.length) return {list, period:p};
      if ((n ? state.finances[p] : state.settings)?.[C.accountKey(p,kind)] != null) break;
    }
    return {list:[]};
  }

  function entries(state, period) {
    return balances.flatMap(kind => {
      const current = balanceAt(state, period, kind);
      const prior = Number(period) && current.period === period ? balanceAt(state,C.mkey(Number(period)-1),kind).list : [];
      return current.list.map(a => {
        const old = prior.find(b => b.id === a.id);
        return {kind, a, period:current.period, delta:old ? Math.round((a.amount-old.amount)*100)/100 : null};
      });
    });
  }

  function transfer(state, period, from, to, value) {
    if (!from || !to || !Number.isFinite(value) || value <= 0 || from.a.amount < value ||
        (from.kind === to.kind && from.a.id === to.a.id)) throw Error("Choose two different accounts and an amount you have available.");
    const changes = {};
    for (const [entry,sign] of [[from,-1],[to,1]]) {
      const {kind,a} = entry;
      if (!["cash","fund"].includes(kind)) throw Error("Choose a cash or emergency fund account.");
      const list = changes[kind] ??= C.clone(balanceAt(state,period,kind).list);
      const item = list.find(x => x.id === a.id);
      if (!C.same(item,a)) throw Error("Balances changed. Reopen the transfer.");
      item.amount = Math.round((item.amount + sign * value)*100)/100;
      if (item.amount > 1e12 || Math.abs(C.accountTotal(list)) > 1e12) throw Error("The balance would be too large.");
    }
    const target = period === "00" ? state.settings ??= {} : state.finances[period] ??= {};
    for (const [kind,list] of Object.entries(changes)) {
      ((state.accounts ??= {})[period] ??= {})[kind] = list;
      target[C.accountKey(period,kind)] = C.accountTotal(list);
    }
    if (period !== "00" && changes.cash) C.freezeInvested(state,period);
  }

  const banks = ["bpi","gcash","maya","gotyme","metrobank","tonik"];
  function badge(a) {
    const text = a.provider || a.name, bank = banks.find(b => normalize(text) === b);
    const color = colors.includes(a.color) ? a.color : colors[text.charCodeAt(0)%colors.length] || "teal";
    return `<span aria-hidden="true" class="bank-mark mark-${color}"><span class="logo-${bank || "other"}">${bank ? "" : esc(text.slice(0,2).toUpperCase())}</span></span>`;
  }

  let selected = null;
  function dashboard(state) {
    const period = selected || Object.keys(state.finances).filter(p =>
      balances.some(k => state.finances[p][C.accountKey(p,k)] != null)).sort().pop() || "00";
    const all = entries(state,period);
    const options = ["Starting point",...MONTHS].map((m,i) => `<option value="${C.mkey(i)}" ${C.mkey(i) === period ? "selected" : ""}>${m}</option>`).join("");
    const cards = all.map(({kind,a,period:p,delta}) => `<button type="button" class="balance-card" data-add-up="${period}" data-kind="${kind}">
      ${badge(a)}<span><b>${esc(label(a))}</b><small>${KINDS[kind].title}${p !== period ? " · from " + when(p) : ""}</small></span>
      <span><b>${C.money(a.amount)}</b><small>${delta == null || C.isMasked() ? "" : (delta > 0 ? "+" : "") + C.money(delta) + " vs " + when(C.mkey(Number(period)-1))}</small></span></button>`).join("");
    return `<section class="panel bank-panel"><div class="bank-actions"><h2>Accounts</h2>
      <select id="balance-month" aria-label="Account month">${options}</select>
      <button class="button" id="money-history">History</button>
      ${all.filter(e => ["cash","fund"].includes(e.kind)).length >= 2 ? '<button class="button primary" id="move-money">Transfer</button>' : ""}</div>
      ${cards ? `<div class="balance-grid">${cards}</div>` : '<p class="hint">List accounts under a balance to see them here.</p>'}</section>`;
  }

  const moneyKeys = ["cashStart","fundStart","investedStart","debtStart","investMonthly","expenses","netWorth","income"];
  function snapshot(state) {
    const settings = {};
    for (const k of moneyKeys) if (state.settings?.[k] !== undefined) settings[k] = state.settings[k];
    return C.clone({settings, accounts:state.accounts || {}, finances:state.finances});
  }
  function restore(state, data) {
    state.settings ??= {};
    for (const k of moneyKeys) delete state.settings[k];
    Object.assign(state.settings,data.settings);
    state.accounts = C.clone(data.accounts);
    state.finances = C.clone(data.finances);
  }

  const history = [];
  function remember(state, title) {
    history.unshift({data:snapshot(state), title, time:new Date().toLocaleTimeString()});
    history.length = Math.min(history.length,20);
  }


  root.Accounts = {dashboard, entries, transfer, remember, snapshot, restore, duplicate, KINDS, kindOf, button, listed, listOf, earlier, ideas, combine, start};

  function start({store, render, toast, confirmAction}) {
    const $ = id => document.getElementById(id), dialog = $("accounts-dialog"), box = $("accounts-rows");
    let open = null;
    const prefix = () => "gb-accounts:" + store.draftPrefix + store.year + ":";
    const draftKey = () => prefix() + open.period + ":" + open.kind;
    let storage;
    try { if (window.Online) storage = localStorage; } catch {}
    function discard() {
      try { storage?.removeItem(draftKey()); } catch {}
      $("account-draft").textContent = "";
    }
    function keep() {
      $("accounts-error").textContent = "";
      $("duplicate-ok").hidden = true;
      $("duplicate-check").checked = false;
      if (!storage) return;
      const data = [...box.children].map(el => ({
        id:el.dataset.account, name:el.querySelector(".account-name").value,
        provider:el.querySelector(".account-provider").value, raw:el.querySelector(".account-amount").value,
        color:el.querySelector(".account-color").value
      }));
      try {
        storage.setItem(draftKey(),JSON.stringify({data,base:open.base}));
        $("account-draft").textContent = "Draft on this device. Save total to apply.";
      } catch { $("account-draft").textContent = "Draft unavailable. Save before leaving."; }
    }
    store.onMoneyReset = () => {
      history.length = 0;
      selected = null;
      try { if (storage) for (const k of Object.keys(storage)) if (k.startsWith(prefix())) storage.removeItem(k); } catch {}
    };

    const move = $("transfer-dialog"), log = $("history-dialog");
    let choices, month, baseline;
    async function apply(before, next, title) {
      if (!C.same(snapshot(store.state),before)) throw Error("Money changed. Review the latest balances.");
      await store.commitTogether(state => restore(state,next));
      remember(before,title);
      render();
    }
    document.addEventListener("change", event => {
      if (event.target.id !== "balance-month") return;
      selected = event.target.value;
      event.target.closest(".bank-panel").outerHTML = dashboard(store.state);
      $("balance-month").focus({preventScroll:true});
    });
    document.addEventListener("click", event => {
      if (!store.state) return;
      if (event.target.closest("#move-money")) {
        month = $("balance-month").value;
        choices = entries(store.state,month).filter(e => ["cash","fund"].includes(e.kind));
        baseline = snapshot(store.state);
        const opts = choices.map(({a,kind},i) => `<option value="${i}">${esc(label(a))} · ${KINDS[kind].title} · ${C.money(a.amount)}</option>`).join("");
        $("move-from").innerHTML = $("move-to").innerHTML = opts;
        $("move-to").selectedIndex = 1;
        $("move-amount").previousElementSibling.textContent = C.symbol();
        $("move-amount").value = $("move-error").textContent = "";
        $("move-period").textContent = `Update ${when(month)} balances together. This does not count as spending.${month === "00" ? " This changes your opening balances." : ""}`;
        move.showModal();
      }
      if (event.target.closest("#money-history")) {
        baseline = snapshot(store.state);
        $("history-list").innerHTML = history.map(({title,time},i) => `<button class="button" data-restore-money="${i}">${i ? "Restore before" : "Undo"} ${esc(title)} · ${esc(time)}</button>`).join("") || "<p>No edits in this session yet.</p>";
        log.showModal();
      }
      const button = event.target.closest("[data-restore-money]");
      if (button) {
        const item = history[Number(button.dataset.restoreMoney)];
        if (!item) return;
        confirmAction({title:"Restore Money?",text:"Replace all balances, targets and monthly money entries with the values before this edit? Your other planner entries stay unchanged.",yes:"Restore Money"}, async () => {
          $("confirm-dialog").close();
          log.close();
          if (!history.includes(item) || !C.same(baseline,snapshot(store.state))) return toast("Money changed. Check history again.");
          await apply(baseline,item.data,"restore");
          selected = null;
          render();
          toast("Money restored");
        });
      }
    });
    $("move-form").oninput = () => { $("move-error").textContent = ""; };
    $("move-form").onsubmit = async event => {
      event.preventDefault();
      const {value,error} = C.parseAmount($("move-amount").value);
      const from = choices[$("move-from").value], to = choices[$("move-to").value];
      if (error || !C.same(baseline,snapshot(store.state))) {
        $("move-error").textContent = error || "Money changed. Reopen the transfer.";
        return;
      }
      const before = baseline, next = C.clone(before);
      try { transfer(next,month,from,to,value); }
      catch (e) { $("move-error").textContent = e.message; return; }
      const submit = event.submitter || $("move-form").querySelector("[type=submit]");
      submit.disabled = true;
      try { await apply(before,next,`transfer from ${label(from.a)} to ${label(to.a)} · ${when(month)}`); }
      catch (e) { $("move-error").textContent = e.message; return; }
      finally { submit.disabled = false; }
      move.close();
      toast("Transfer recorded", async () => {
        try { await apply(next,before,"undo transfer"); }
        catch (e) { toast(e.message); }
      });
    };

    const row = ({id = "", name = "", provider = "", color = "", raw, amount = null, was = ""} = {}) => {
      const k = KINDS[open.kind];
      return `<div class="account-row" data-account="${esc(id)}">
        <label>Color<select class="account-color">${["",...colors].map(c => `<option value="${c}" ${color === c ? "selected" : ""}>${c ? c[0].toUpperCase()+c.slice(1) : "Auto"}</option>`).join("")}</select></label>
        <label>Type or nickname<input class="account-name" maxlength="40" autocomplete="off" placeholder="${esc(ideas(store.state, open.kind)[0])}" value="${esc(name)}"></label>
        <label>${k.provider}<input class="account-provider" list="account-providers" maxlength="60" autocomplete="off" placeholder="${esc(open.example)} (optional)" value="${esc(provider)}"></label>
        <label>Amount<span class="amount"><span aria-hidden="true">${esc(C.symbol())}</span><input class="account-amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(raw ?? (amount === null ? "" : C.number(amount)))}"></span></label>
        <button class="round" type="button" data-account-remove aria-label="Remove ${esc([name,provider].filter(Boolean).join(" ") || "this entry")}">${root.Views.icon("close")}</button>${was ? `<small>${esc(was)}</small>` : ""}</div>`;
    };
    const rows = () => [...box.children].map(el => {
      const field = el.querySelector(".account-amount"), {value, error} = C.parseAmount(field.value);
      const active = el.dataset.account || el.querySelector(".account-name").value.trim() || el.querySelector(".account-provider").value.trim();
      return {el, field, color:el.querySelector(".account-color").value, id: el.dataset.account, provider: el.querySelector(".account-provider").value.trim(), name: el.querySelector(".account-name").value.trim(), value,
        error: error || (active && value === null ? "Enter a balance, including 0 if empty." : "") || (value < 0 && !(open.period !== "00" && ["cash","added"].includes(open.kind)) ? "This can't be below zero." : "")};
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
      open = {period, kind, base:{now,typed:typed ?? null,previous:previous?.list || []}, example: ph || ["expenses","income"].includes(kind) ? k.example : "Name", shown: C.clone(now.length ? now : previous?.list || [])};
      const title = start && {added:"Invested each month",income:"Monthly income target",expenses:"Monthly essentials"}[kind];
      $("accounts-title").textContent = title || `${k.title}, ${start ? "starting point" : when(period)}`;
      $("accounts-lead").textContent = start && kind === "added" ? "List your usual monthly contributions." : k.lead;
      $("accounts-error").textContent = "";
      box.innerHTML = now.length ? now.map(row).join("") : previous ? previous.list.map(a => row({...a, was: `Same as ${before.from}, unless you change it`})).join("") : row({amount: typed ?? null});
      $("duplicate-ok").hidden = true;
      $("duplicate-check").checked = false;
      $("account-draft").textContent = "";
      try {
        const saved = JSON.parse(storage?.getItem(draftKey()) || "null");
        if (saved && C.same(saved.base,open.base)) {
          box.innerHTML = saved.data.map(row).join("");
          $("account-draft").textContent = "Draft recovered. Save total or discard.";
        } else if (saved) {
          $("account-draft").textContent = "Balances changed. An older draft was not applied.";
        }
      } catch { $("account-draft").textContent = "Could not read a local draft."; }
      paint();
      dialog.showModal();
      (previous ? box.querySelector(".account-amount") : box.querySelector(".account-name"))?.focus();
    }

    function save() {
      const bad = rows().find(r => r.error);
      for (const r of rows()) r.field.setAttribute("aria-invalid", String(!!r.error));
      if (bad) { $("accounts-error").textContent = bad.error; bad.field.focus(); return; }
      const mine = rows().filter(r => r.name || r.provider || r.value !== null).map((r, i) => ({id: r.id || crypto.randomUUID(), name: r.name || `Entry ${i + 1}`, ...(r.provider ? {provider:r.provider} : {}), ...(r.color ? {color:r.color} : {}), amount: r.value}));
      const {period, kind, shown} = open, list = combine(shown, mine, listOf(store.state, period, kind));
      if (duplicate(list) && !$("duplicate-check").checked) {
        $("duplicate-ok").hidden = false;
        $("duplicate-check").focus();
        return;
      }
      if (list.length > 60) { $("accounts-error").textContent = "That's more than 60 accounts. Put some together."; return; }
      const k = KINDS[kind], old = C.clone(listOf(store.state, period, kind));
      const target = state => (period === "00" ? state.settings ??= {} : state.finances[period] ??= {}), key = C.accountKey(period, kind);

      const put = (next, total) => {
        store.update(state => {
          state.accounts ??= {};
          const here = state.accounts[period] ??= {};
          if (next.length) here[kind] = next; else delete here[kind];
          if (!Object.keys(here).length) delete state.accounts[period];
          target(state)[key] = total;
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
      const before = snapshot(store.state);
      if (list.length || old.length) {
        remember(store.state, k.title + " · " + when(period));
        put(list, list.length ? total : null);
      }
      const after = snapshot(store.state);
      discard();
      dialog.close();
      if (list.length || old.length) toast(list.length ? `${k.title}: ${C.money(total)} from ${C.plural(list.length, "item")}` : `${k.title} cleared`, () => {
        if (!C.same(after,snapshot(store.state))) return toast("Money changed. Review History.");
        remember(store.state,"undo " + k.title);
        store.update(state => restore(state,before));
        render();
      });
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
      if (event.target.closest("[data-discard]")) discard();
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
      if (idea || gone) keep();
    });
    dialog.addEventListener("input", event => {
      if (!event.target.closest(".account-row")) return;
      keep();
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
