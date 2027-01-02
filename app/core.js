"use strict";
/* Pure helpers: dates, derived goal data, amount parsing and three-way merge. */
(root => {
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const THEMES = ["Organize my life","Build discipline","Deliver results","Launch","Monetize","Secure stability","Level up","Expand","Optimize","Accelerate","Enjoy the progress","Close strong"];
  const QUARTERS = ["Build the foundation","Growth & execution","Scale income & expertise","Consolidate & enjoy"];
  const SPANS = ["Jan – Mar","Apr – Jun","Jul – Sep","Oct – Dec"];
  // Counters for goals in the starter plan that already name a number. Editing a goal's target overrides these.
  const TRACKERS = new Map(Object.entries({
    "habit|Complete at least 13 workouts.": {target: 13, unit: "workouts"},
    "habit|Spend 20 hours on technical learning.": {target: 20, unit: "hours"},
    "habit|Spend 20 hours on personal projects.": {target: 20, unit: "hours"},
    "annual|Exercise at least 150 times.": {target: 150, unit: "workouts", linked: "habit"},
    "annual|Earn two professional certifications.": {target: 2, unit: "certifications"},
    "annual|Establish three income streams.": {target: 3, unit: "streams"},
    "annual|Complete three meaningful technical projects.": {target: 3, unit: "projects"},
    "annual|Visit five local destinations.": {target: 5, unit: "places"},
    "annual|Read six books.": {target: 6, unit: "books", linked: "quarter"}
  }));

  // The starter goals that add up from others, so they keep doing it after being reworded.
  const ROLLUPS = new Map([["goal-012", {target: 150, unit: "workouts", linked: "habit"}], ["goal-015", {target: 6, unit: "books", linked: "quarter"}]]);

  const mkey = n => String(n).padStart(2, "0");
  const quarterOf = month => Math.ceil(Number(month) / 3);
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const clone = x => JSON.parse(JSON.stringify(x));
  const count = list => list.filter(g => g.done).length;
  const percent = list => list.length ? Math.floor(100 * count(list) / list.length) : 0;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a).filter(k => a[k] !== undefined);
    if (keys.length !== Object.keys(b).filter(k => b[k] !== undefined).length) return false;
    return keys.every(k => same(a[k], b[k]));
  }

  const yearOf = state => state?.year || 2027;

  function calendar(now = new Date(), planYear = 2027) {
    const year = now.getFullYear();
    const today = Date.UTC(year, now.getMonth(), now.getDate()), start = Date.UTC(planYear, 0, 1);
    const phase = year < planYear ? "before" : year > planYear ? "after" : "during";
    const month = phase === "before" ? 1 : phase === "after" ? 12 : now.getMonth() + 1;
    const monthDays = new Date(planYear, month, 0).getDate();
    return {
      phase, month, year: planYear,
      days: (Date.UTC(planYear + 1, 0, 1) - start) / 864e5,
      quarter: quarterOf(month),
      date: now.getDate(),
      until: Math.round((start - today) / 864e5),
      day: Math.round((today - start) / 864e5) + 1,
      // How far the boat has travelled, measured in islands.
      voyage: phase === "before" ? -1 : phase === "after" ? 11 : Math.min(11, month - 1 + (now.getDate() - 1) / monthDays)
    };
  }

  const isoDate = (d = new Date()) => `${d.getFullYear()}-${mkey(d.getMonth() + 1)}-${mkey(d.getDate())}`;

  /* The plan's currency, and how its country writes numbers: 1,234.56 or 1.234,56 or 1 234,56 or 1,23,456.
   * Plans from before 2.8 are in pesos. */
  let currency = "PHP", full, plain, symbol, place = {}, madeFor = "";
  const digits = text => (place.group || place.point ? text.replace(/\d[\d.,]*/g, run => run.replace(/[.,]/g, c => (c === "," ? place.group || "," : place.point || "."))) : text);
  function setCurrency(code, numbers = {}) {
    code = /^[A-Z]{3}$/.test(code || "") ? code : "PHP";
    const key = code + JSON.stringify(numbers);
    if (key === madeFor) return;
    const style = {style: "currency", currencyDisplay: "narrowSymbol", minimumFractionDigits: 0, maximumFractionDigits: 2};
    const locale = numbers.indian ? "en-IN" : "en-US";
    try {
      full = new Intl.NumberFormat(code === "PHP" ? "en-PH" : locale, {...style, currency: code});
    } catch {
      code = "PHP";
      full = new Intl.NumberFormat("en-PH", {...style, currency: "PHP"});
    }
    plain = new Intl.NumberFormat(locale, {maximumFractionDigits: 2});
    [currency, place, madeFor] = [code, numbers, key];
    symbol = full.formatToParts(0).find(part => part.type === "currency")?.value || code;
  }
  setCurrency("PHP");

  const number = n => digits(plain.format(n));
  // An ordinary month's pay, so the example looks like money there.
  const PAY = {PHP: 85e3, INR: 85e3, IDR: 8e6, VND: 15e6, KRW: 3e6, JPY: 3e5, THB: 35e3, TWD: 55e3, CNY: 12e3, HKD: 25e3, BDT: 45e3, PKR: 9e4, LKR: 12e4, NGN: 4e5, KES: 8e4, EGP: 2e4, ZAR: 28e3, HUF: 45e4,
    CZK: 38e3, CLP: 9e5, COP: 3e6, ARS: 1e6, MXN: 18e3, TRY: 45e3, SEK: 32e3, NOK: 4e4, DKK: 28e3, AED: 12e3, SAR: 12e3, QAR: 12e3, ILS: 12e3, KWD: 900, BHD: 900, OMR: 900};
  function sample() {
    const n = PAY[currency] || 4500, [by, letter] = currency === "IDR" ? [1e6, "jt"] : n >= 1e6 ? [1e6, "m"] : [1e3, "k"];
    return n < 1000 ? number(n) : `${number(n)} or ${number(n / by)}${letter}`;
  }

  /* One number as people write it. "1.234,56", "1,234.56" and "1 234,56" are plain to see, wherever you are.
   * "1.500" isn't, so the country decides. Returns text for Number(), or null. */
  function written(text) {
    if (!/^[\d.,]*\d$/.test(text)) return null;
    const point = place.point || ".", dot = text.lastIndexOf("."), comma = text.lastIndexOf(",");
    const grouped = (part, mark) => new RegExp(`^\\d{1,3}(\\${mark}\\d{3})+$`).test(part) || (place.indian && mark === "," && /^\d{1,2}(,\d{2})*,\d{3}$/.test(part));
    const bare = part => part.replace(/[.,]/g, "");
    if (dot < 0 && comma < 0) return text;
    if (dot >= 0 && comma >= 0) {
      const at = Math.max(dot, comma), whole = text.slice(0, at), mark = text[at] === "." ? "," : ".";
      return grouped(whole, mark) ? `${bare(whole)}.${text.slice(at + 1)}` : null;
    }
    const mark = dot >= 0 ? "." : ",", [before, after, ...more] = text.split(mark);
    if (more.length || (mark !== point && grouped(text, mark))) return grouped(text, mark) ? bare(text) : null;
    // Nobody types three decimals of money, so where a comma is the decimal mark, 1,500 is still fifteen hundred.
    if ((place.point === "," || place.loose) && after.length === 3 && /^[1-9]\d{0,2}$/.test(before)) return bare(text);
    return mark === point || mark === "." ? `${before || 0}.${after}` : null;
  }

  /* Returns {value} for a valid amount or {error}. A blank field clears the value. */
  function parseAmount(input) {
    let text = String(input).trim().toLowerCase().replace(/[−–]/g, "-");
    // The currency may be typed in front or behind: ₱, $, €, php, usd, kr, zł.
    for (const own of [symbol, currency].map(x => x.toLowerCase())) {
      if (text.replace(/^-\s*/, "").startsWith(own)) text = text.replace(own, "");
      else if (text.endsWith(own) && /\d\s*$/.test(text.slice(0, -own.length))) text = text.slice(0, -own.length);
    }
    text = text.replace(/^(-?)\s*(?:[a-z]{3}(?=[\s\d.])|[^\d\s.,a-z-]+)/i, "$1").replace(/[\s’']/g, "").replace(/€$/, "");
    // A comma or point that was typed last is just unfinished typing.
    text = text.replace(/(\d)[.,]$/, "$1");
    if (!text) return {value: null};
    const times = {k: 1e3, m: 1e6, ...(currency === "INR" || place.indian ? {l: 1e5, lac: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7} : {}), ...(currency === "IDR" ? {rb: 1e3, ribu: 1e3, jt: 1e6, juta: 1e6} : {})};
    const [, sign, amount, word] = /^(-?)([\d.,]+)([a-z]*)$/.exec(text) || [], plainText = amount && (!word || Object.hasOwn(times, word)) ? written(amount) : null;
    if (plainText === null) return {error: `Try ${sample()}.`};
    const value = Math.round(Number(sign + plainText) * (times[word] || 1) * 100) / 100;
    return Math.abs(value) < 1e12 ? {value} : {error: "That amount is too large."};
  }

  let masked = false;
  let carried = null; // what this year takes live from the year before
  const money = n => n === null || n === undefined ? "—" : masked ? `${symbol}••••••` : digits(full.format(n));
  function shortMoney(n) {
    if (masked) return `${symbol}•••`;
    const a = Math.abs(n), sign = n < 0 ? "−" : "", trim = x => number(+x.toFixed(2));
    if (place.indian && a >= 1e5) return sign + symbol + (a >= 1e7 ? `${trim(a / 1e7)}Cr` : `${trim(a / 1e5)}L`);
    return sign + symbol + (a >= 1e9 ? trim(a / 1e9) + "B" : a >= 1e6 ? trim(a / 1e6) + "M" : a >= 1e3 ? trim(a / 1e3) + "k" : trim(a));
  }

  const sameUnit = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

  function presetFor(goal) {
    const byText = TRACKERS.get(`${goal.scope}|${goal.text}`);
    if (byText || goal.scope !== "annual") return byText;
    return ROLLUPS.get(goal.id) || (goal.rollup ? {linked: goal.rollup} : undefined);
  }

  function tracker(goal, state) {
    const preset = presetFor(goal);
    const target = goal.target !== undefined ? goal.target : preset?.target;
    if (!target) return null;
    const unit = goal.unit ?? preset?.unit ?? "";
    const link = preset?.linked;
    // A goal switched to counting something else stops adding up.
    const adds = link && state && (!preset.unit || sameUnit(unit, preset.unit));
    const sources = adds
      ? state.goals.filter(g => g !== goal && g.scope !== "annual" && (g.scope === link || g.counts === true)).map(g => tracker(g)).filter(t => t && sameUnit(t.unit, unit)) : [];
    // With nothing to add up, the goal goes back to being a counter of its own.
    const linked = sources.length ? link : null;
    // Ticking the box means the target was met, even if nothing was counted along the way.
    let value = goal.done ? Math.max(goal.progress || 0, target) : goal.progress || 0;
    // Unticked by hand: just short of the target, with the real count left untouched.
    if (!goal.done && goal.unticked && value >= target) value = Math.max(0, Math.round((target - 1) * 100) / 100);
    if (linked) value = Math.max(goal.done ? target : 0, sources.reduce((sum, t) => sum + t.value, 0));
    return {target, unit, value, linked};
  }

  /* Unticking a full counter shows it short of its target without touching the count, so syncing can't lose it. */
  function setDone(goal, done) {
    goal.done = done;
    delete goal.unticked;
    if (done) return;
    const t = tracker(goal);
    if (t && t.value >= t.target) goal.unticked = true;
  }

  const stepCounter = (goal, direction) => setCounter(goal, (tracker(goal)?.value ?? 0) + direction);

  /* Puts a counter at a number, and ticks or unticks the goal when that crosses its target. */
  function setCounter(goal, value) {
    const shown = tracker(goal);
    if (!shown) return;
    const {target} = shown;
    const next = Math.min(1e6, Math.max(0, Math.round(value * 100) / 100));
    if (shown.value < target && next >= target) goal.done = true;
    if (shown.value >= target && next < target) goal.done = false;
    delete goal.unticked;
    // A step can land on the number already stored. This is what tells it apart from a tick.
    if (next === goal.progress) goal.steps = ((goal.steps || 0) + 1) % 100000;
    goal.progress = next;
  }

  /* A goal can complete others (one trip, two travel goals). Undoing it only reverts what it ticked. */
  function syncLinked(goal, state) {
    if (!goal.completes?.length) return;
    if (goal.done) {
      const others = state.goals.filter(g => g !== goal && !g.done && goal.completes.includes(g.id));
      for (const g of others) g.done = true;
      goal.ticked = others.map(g => g.id);
    } else {
      for (const g of state.goals) if (g !== goal && goal.ticked?.includes(g.id)) g.done = false;
      goal.ticked = [];
    }
  }

  function moneySummary(finances) {
    const entries = Object.entries(finances).sort(([a], [b]) => a.localeCompare(b));
    const known = key => entries.filter(([, f]) => f[key] !== null && f[key] !== undefined).map(([month, f]) => ({month, value: f[key]}));
    const saved = known("saved");
    return {
      income: known("income").pop() || null,
      netWorth: known("netWorth").pop() || null,
      fund: known("emergencyFund").pop() || null,
      saved: saved.length ? saved.reduce((sum, x) => sum + x.value, 0) : null
    };
  }

  const FUND_MONTHS = 6;
  function isFundGoal(goal) {
    if (goal.scope !== "annual" || goal.target) return false; // a goal with its own counter keeps it
    if (goal.fund !== undefined) return goal.fund;
    return /emergency fund/i.test(goal.text);
  }

  /* Six months of expenses, against the latest balance (or the one the year started with). */
  function fund(state, cal = null) {
    const typed = state.settings?.expenses || null, expenses = typed || books(state).typical || null, latest = moneySummary(state.finances).fund;
    const balance = latest ? latest.value : state.settings?.fundStart ?? carried?.fund ?? null;
    if (!expenses) return {ready: false, expenses, balance, latest};
    const have = Math.max(0, balance || 0), target = expenses * FUND_MONTHS, left = Math.max(0, target - have);
    const passed = Math.max(latest ? Number(latest.month) : 0, cal?.phase === "during" ? cal.month - 1 : 0);
    const monthly = left && passed < 12 && cal?.phase !== "after" ? Math.ceil(left / (12 - passed)) : null;
    // Rounded down, so it only ever says six when six are really covered.
    return {ready: true, estimated: !typed, expenses, balance, latest, target, left, monthly, have: have / expenses, months: Math.floor(have / expenses * 10) / 10};
  }

  /* Money without logging expenses: what came in, minus what is still there, is what was spent.
   * Investments only count through what was moved into them, so a market swing never looks like spending. */
  const known = value => value !== null && value !== undefined;
  const round = value => Math.round(value * 100) / 100;

  function books(state) {
    const s = state.settings || {}, before = carried || {};
    const now = {fund: s.fundStart ?? before.fund ?? null, invested: s.investedStart ?? before.invested ?? null, debt: s.debtStart ?? before.debt ?? null};
    // What the investments were first recorded at, what was moved in since, and when their value was last looked up.
    Object.assign(now, {investedFrom: now.invested, investedMoved: 0, investedOn: known(now.invested) ? 0 : null});
    const point = (month, cash) => ({month, cash, ...now, liquid: cash + (now.fund || 0), netWorth: round(cash + (now.fund || 0) + (now.invested || 0) - (now.debt || 0))});
    const startCash = s.cashStart ?? before.cash ?? null, start = known(startCash) ? point(0, startCash) : null;
    const rows = {}, spans = [];
    let last = start;
    for (let month = 1; month <= 12; month++) {
      const f = state.finances[mkey(month)] || {};
      const row = rows[mkey(month)] = {income: f.income ?? null, netWorth: f.netWorth ?? null, saved: f.saved ?? null, spent: null};
      // Blank means unchanged, so only cash has to be looked up every time.
      if (known(f.emergencyFund)) now.fund = f.emergencyFund;
      // Until its value is next updated, an investment is worth what it was plus what was moved in.
      const moved = f.added ?? s.investMonthly ?? 0;
      if (known(now.investedFrom) || (!known(f.invested) && moved)) {
        now.investedFrom ??= 0;
        now.investedMoved = round(now.investedMoved + moved);
      } else if (known(f.invested)) now.investedFrom = f.invested; // there all along, so not a gain
      if (known(f.invested) && known(now.invested) && now.investedOn === month - 1) {
        row.gain = round(f.invested - now.invested - moved);
      }
      if (known(f.invested)) row.portfolio = f.invested;
      if (known(f.invested)) now.investedOn = month;
      if (known(f.invested)) now.invested = f.invested;
      else if (moved) now.invested = Math.max(0, round((now.invested || 0) + moved));
      if (known(f.debt)) now.debt = f.debt;
      if (!known(f.cash)) continue;
      const end = row.point = point(month, f.cash);
      row.netWorth = end.netWorth;
      const from = last;
      last = end;
      if (!from) { row.issue = {kind: "start"}; continue; }
      const months = Array.from({length: month - from.month}, (_, i) => mkey(from.month + 1 + i));
      const unpaid = months.filter(key => !known(state.finances[key]?.income));
      if (unpaid.length) { row.issue = {kind: "income", months: unpaid}; continue; }
      // A balance tracked for the first time was there all along; it isn't new money.
      const fresh = ["fund", "debt"].find(key => known(from[key]) !== known(end[key]));
      if (fresh) { row.issue = {kind: "new", key: fresh}; continue; }
      let income = 0, added = 0;
      for (const key of months) {
        income += state.finances[key].income;
        added += state.finances[key].added ?? s.investMonthly ?? 0;
      }
      const saved = round(end.liquid - from.liquid - ((end.debt || 0) - (from.debt || 0)) + added), spent = round(income - saved);
      if (spent < 0) { row.issue = {kind: "surplus", amount: -spent}; continue; }
      const span = {months, income, saved, spent, monthly: Math.round(spent / months.length)};
      spans.push(span);
      // Skipped check-ins share the total evenly.
      for (const key of months) Object.assign(rows[key], {span, spent: span.monthly, saved: round(saved / months.length), rate: income > 0 ? round(saved / income * 100) : null});
    }
    const all = Object.entries(rows), latest = key => all.filter(([, r]) => known(r[key])).pop();
    const worth = latest("netWorth"), spent = latest("spent"), savings = all.filter(([, r]) => known(r.saved));
    const covered = spans.reduce((sum, x) => sum + x.months.length, 0);
    return {rows, spans, start, latest: last,
      netWorth: worth ? {month: worth[0], value: worth[1].netWorth} : start ? {month: null, value: start.netWorth} : null,
      spent: spent ? {month: spent[0], value: spent[1].spent, span: spent[1].span} : null,
      saved: savings.length ? round(savings.reduce((sum, [, r]) => sum + r.saved, 0)) : null,
      typical: covered ? Math.round(spans.reduce((sum, x) => sum + x.spent, 0) / covered) : null};
  }

  const accountKey = (period, kind) => period === "00"
    ? ({cash:"cashStart", fund:"fundStart", invested:"investedStart", debt:"debtStart", added:"investMonthly", income:"income", expenses:"expenses"})[kind]
    : kind === "fund" ? "emergencyFund" : kind;
  const accountTotal = list => round(list.reduce((sum, a) => sum + (a.amount || 0), 0));

  /* Changing the usual investment later must not rewrite months that were already checked in. */
  function freezeInvested(state, upTo) {
    const usual = state.settings?.investMonthly;
    if (!known(usual)) return;
    for (let month = 1; month <= Number(upTo); month++) {
      const entry = (state.finances[mkey(month)] ??= {});
      if (!known(entry.added)) {
        entry.added = usual;
        const transfers = state.accounts?.["00"]?.added;
        if (transfers?.length && accountTotal(transfers) === usual) {
          (state.accounts[mkey(month)] ??= {}).added = clone(transfers);
        }
      }
    }
  }

  /* What a dropdown offers: the usual ones, then any others already in the plan. One spelling of each. */
  const CATEGORIES = ["Career", "Finances", "Projects", "Health & lifestyle", "Personal"];
  const UNITS = ["workouts", "books", "hours", "days", "times", "pages", "km", "trips"];
  function choices(kind, state, current = "") {
    const used = kind === "category" ? state.goals.filter(g => g.scope === "annual").map(g => g.category) : state.goals.map(g => tracker(g)?.unit);
    const list = [];
    // What this goal has now comes first, so its own spelling is the one that is kept.
    for (const text of [current, ...(kind === "category" ? CATEGORIES : UNITS), ...used]) if (text?.trim() && !list.some(x => sameUnit(x, text))) list.push(text);
    const usual = kind === "category" ? CATEGORIES : UNITS, rank = x => { const at = usual.findIndex(u => sameUnit(u, x)); return at < 0 ? usual.length : at; };
    return list.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }

  const pieces = text => text.match(/\r?\n|[^\S\n]+|\S+/g) || [];

  const weight = piece => (/\S/.test(piece) ? 4 : 1); // lining up words matters more than lining up spaces

  /* The edits that turn `from` into `to`, as ranges of `from`. */
  function edits(from, to) {
    let head = 0, a = from.length, b = to.length;
    while (head < a && head < b && from[head] === to[head]) head++;
    while (a > head && b > head && from[a - 1] === to[b - 1]) { a--; b--; }
    const n = a - head, m = b - head;
    if (!n && !m) return [];
    if (!n || !m) return [{start: head, end: a, add: to.slice(head, b)}];
    if (n * m > 1e6) {
      // Too big to compare word by word: split at a word found once on each side and do the halves.
      const seen = list => {
        const found = new Map();
        list.forEach((piece, at) => found.set(piece, found.has(piece) ? -1 : at));
        return found;
      };
      const left = seen(from.slice(head, a)), right = seen(to.slice(head, b));
      let split = null;
      for (const [piece, i] of left) {
        const j = right.get(piece) ?? -1;
        if (i < 0 || j < 0 || !/\S/.test(piece)) continue;
        const balance = Math.min(i, n - i) + Math.min(j, m - j);
        if (!split || balance > split.balance) split = {i, j, balance};
      }
      const shift = (list, by) => list.map(e => ({start: e.start + by, end: e.end + by, add: e.add}));
      if (split) return [...shift(edits(from.slice(head, head + split.i), to.slice(head, head + split.j)), head),
        ...shift(edits(from.slice(head + split.i + 1, a), to.slice(head + split.j + 1, b)), head + split.i + 1)];
    }
    // Small texts get the whole table. A long repetitive note gets a band around the diagonal, which is
    // where the best match is unless most of the note was rewritten.
    const slack = n * m > 1e6 ? Math.max(24, Math.floor(2e6 / n)) : Math.max(n, m);
    const low = Math.max(-n, Math.min(0, m - n) - slack), high = Math.min(m, Math.max(0, m - n) + slack);
    const width = high - low + 1;
    if ((n + 1) * width > 8e6) return [{start: head, end: a, add: to.slice(head, b)}];
    const best = new Uint32Array((n + 1) * width), worth = from.slice(head, a).map(weight);
    const score = (i, j) => (i > n || j > m || j - i < low || j - i > high ? -1 : best[i * width + j - i - low]);
    for (let i = n - 1; i >= 0; i--) {
      const piece = from[head + i], gain = worth[i], row = i * width - i - low, below = row + width - 1;
      const first = Math.max(0, i + low), last = Math.min(m - 1, i + high);
      for (let j = last; j >= first; j--) {
        let top = j - i - 1 >= low ? best[below + j] : 0;
        if (j - i + 1 <= high && best[row + j + 1] > top) top = best[row + j + 1];
        if (piece === to[head + j] && best[below + j + 1] + gain > top) top = best[below + j + 1] + gain;
        best[row + j] = top;
      }
    }
    const found = [];
    let i = 0, j = 0, edit = null;
    while (i < n || j < m) {
      if (i < n && j < m && from[head + i] === to[head + j] && score(i, j) === score(i + 1, j + 1) + worth[i]) {
        edit = null; i++; j++; continue;
      }
      if (!edit) found.push(edit = {start: head + i, end: head + i, add: []});
      if (i < n && (j >= m || score(i + 1, j) >= score(i, j + 1))) { i++; edit.end = head + i; }
      else edit.add.push(to[head + j++]);
    }
    return found;
  }

  /* Whole words only: "art" is not part of "started". */
  function containsWords(outer, inner) {
    const words = text => text.split(/\s+/).filter(Boolean), o = words(outer), i = words(inner);
    return i.length > 0 && i.length <= o.length && ` ${o.join(" ")} `.includes(` ${i.join(" ")} `);
  }

  /* `inner` is `outer` caught mid-typing: "runn" and "running". Not numbers: 1 is not the start of 10. */
  const continues = (outer, inner) => /\S/.test(inner) && !/\d$/.test(inner) && outer.startsWith(inner);

  /* Three-way text merge: both people's words are kept, and nothing is said twice. */
  function mergeText(base, local, remote, {twins = false} = {}) {
    const [b, l, r] = [base || "", local || "", remote || ""];
    if (l === b) return remote;
    if (r === b || r === l) return local;
    if (twins && l && r) {
      // One may simply be an earlier copy of the other.
      if (l.includes(r)) return local;
      if (r.includes(l)) return remote;
    }
    const words = pieces(b);
    const all = [...edits(words, pieces(r)).map(e => ({...e, mine: false})), ...edits(words, pieces(l)).map(e => ({...e, mine: true}))]
      .sort((x, y) => x.start - y.start || x.end - y.end);
    const touches = (x, y) => x.start === y.start || (x.start < y.end && y.start < x.end);
    let out = "", at = 0, i = 0;
    while (i < all.length) {
      const group = [all[i++]];
      let {start, end} = group[0];
      while (i < all.length && touches({start, end}, all[i])) {
        end = Math.max(end, all[i].end);
        group.push(all[i++]);
      }
      const side = mine => {
        let text = "", from = start;
        for (const e of group.filter(x => x.mine === mine)) {
          text += words.slice(from, e.start).join("") + e.add.join("");
          from = e.end;
        }
        return text + words.slice(from, end).join("");
      };
      const theirs = group.some(e => !e.mine), ours = group.some(e => e.mine);
      let text;
      if (!theirs) text = side(true);
      else if (!ours) text = side(false);
      else {
        const x = side(false), y = side(true);
        if (containsWords(x, y) || (twins && continues(x, y))) text = x;
        else if (containsWords(y, x) || (twins && continues(y, x))) text = y;
        else if (!x || !y) text = x || y; // one removed what the other rewrote: keep the words
        else text = x + (/\s$/.test(x) || /^\s/.test(y) ? "" : start === end ? "\n" : " ") + y;
      }
      out += words.slice(at, start).join("") + text;
      at = end;
    }
    out += words.slice(at).join("");
    return out; // never cut: that would lose the newest words
  }

  /* base: what this tab last loaded; local: this tab now; remote: what is on disk now. */
  const l2 = x => x || {};
  function merge(base, local, remote, {twins = false} = {}) {
    const pick = (b, l, r) => same(l, b) ? r : l;
    function fields(b = {}, l = {}, r = {}, special = {}) {
      const out = {};
      for (const key of new Set([...Object.keys(r), ...Object.keys(l)])) {
        const value = (Object.hasOwn(special, key) ? special[key] : pick)(b[key], l[key], r[key]);
        if (value !== undefined) out[key] = value;
      }
      return out;
    }
    // The store works out lost responses first, so equal changes here really are two changes.
    const progress = (b, l, r, start = b) => {
      if (same(l, b)) return r;
      if (same(r, b) || (twins && same(r, l))) return l; // twins: local may be a copy of what remote already holds
      return Math.min(1e6, Math.max(0, Math.round(((l || 0) + (r || 0) - (start || 0)) * 100) / 100));
    };
    function goal(b, l, r) {
      if (!b) return fields(b, l, r, {progress});
      const was = tracker(b), from = was?.value ?? b.progress;
      const stepped = x => !same(x.progress, b.progress) || !same(x.steps, b.steps);
      const both = stepped(l) && stepped(r);
      const after = x => tracker(x)?.value ?? x.progress;
      const combined = (before, mine, theirs) => !both || !was ? progress(before, mine, theirs, from)
        : twins && same(mine, theirs) ? mine
        : Math.min(1e6, Math.max(0, Math.round((after(l) + after(r) - from) * 100) / 100));
      const out = fields(b, l, r, {progress: combined});
      // Type and period only make sense together.
      const moved = l.scope !== b.scope || l.period !== b.period ? l : r;
      Object.assign(out, {scope: moved.scope, period: moved.period});
      if (both) {
        const t = tracker({...out, done: false, unticked: false});
        if (t) out.done = t.value >= t.target;
      }
      return out;
    }
    function items(b = [], l = [], r = [], combine = fields) {
      const was = new Map(b.map(x => [x.id, x])), own = new Map(l.map(x => [x.id, x])), there = new Set(r.map(x => x.id)), all = [];
      for (const x of r) {
        if (own.has(x.id)) all.push(combine(was.get(x.id), own.get(x.id), x));
        else if (!was.has(x.id)) all.push(x);
      }
      for (const x of l) if (!there.has(x.id) && !same(was.get(x.id), x)) all.push(x);
      return all;
    }

    const out = {version: 1, goals: items(base.goals, local.goals, remote.goals, goal), notes: {}, finances: {}};
    for (const m of new Set([...Object.keys(local.notes), ...Object.keys(remote.notes)])) {
      const value = mergeText(base.notes[m], local.notes[m], remote.notes[m], {twins});
      if (value !== undefined) out.notes[m] = value;
    }
    for (const m of new Set([...Object.keys(local.finances), ...Object.keys(remote.finances)])) {
      out.finances[m] = fields(base.finances[m], local.finances[m], remote.finances[m]);
    }
    if (remote.year) out.year = remote.year;
    if (local.settings || remote.settings) out.settings = fields(base.settings, local.settings, remote.settings);
    if (local.letters || remote.letters) {
      out.letters = {};
      const combine = (b,l,r) => mergeText(b,l,r,{twins});
      for (const year of new Set([...Object.keys(local.letters || {}), ...Object.keys(remote.letters || {})]))
        out.letters[year] = fields(base.letters?.[year], local.letters?.[year], remote.letters?.[year],
          {message: combine, reply: combine});
    }
    if (local.photos || remote.photos) {
      out.photos = {};
      for (const month of new Set([...Object.keys(remote.photos || {}), ...Object.keys(local.photos || {})]))
        out.photos[month] = items(base.photos?.[month], local.photos?.[month], remote.photos?.[month]);
    }
    if (local.accounts || remote.accounts) {
      out.accounts = {};
      for (const period of new Set([...Object.keys(remote.accounts || {}), ...Object.keys(local.accounts || {})])) {
        const [b, l, r] = [base, local, remote].map(x => x.accounts?.[period] || {}), kinds = {};
        for (const kind of new Set([...Object.keys(r), ...Object.keys(l)])) {
          const list = items(b[kind], l[kind], r[kind]);
          if (!list.length) continue;
          kinds[kind] = list;
          // Two devices may each have changed an account, so the total is added up again.
          if (period === "00") (out.settings ??= {})[accountKey(period, kind)] = accountTotal(list);
          else (out.finances[period] ??= {})[accountKey(period, kind)] = accountTotal(list);
        }
        if (Object.keys(kinds).length) out.accounts[period] = kinds;
      }
    }
    if (local.events || remote.events) out.events = items(base.events, local.events, remote.events);
    if (local.daily || remote.daily) {
      const b = base.daily || {}, l = local.daily || {}, r = remote.daily || {};
      out.daily = {habits: items(b.habits, l.habits, r.habits), days: {}};
      // Each habit on each day is its own field, so two devices ticking different ones both count.
      for (const day of new Set([...Object.keys(l.days || {}), ...Object.keys(r.days || {})])) {
        const ticks = fields(b.days?.[day], l.days?.[day], r.days?.[day]);
        if (Object.keys(ticks).length) out.daily.days[day] = ticks;
      }
    }
    if (local.pet || remote.pet) {
      const b = base.pet || {}, l = local.pet || {}, r = remote.pet || {};
      out.pet = fields(b, l, r, {days: () => undefined});
      const days = {};
      for (const day of new Set([...Object.keys(l.days || {}), ...Object.keys(r.days || {})])) {
        // Two devices can't feed the same meal twice, and a task done on either counts.
        const bd = b.days?.[day] || {}, ld = l.days?.[day] || {}, rd = r.days?.[day] || {};
        days[day] = fields(bd, ld, rd, {fed: (x, y, z) => Math.max(y || 0, z || 0)});
      }
      out.pet.days = days;
      if (!out.pet.kind) delete out.pet;
    }
    if (local.weeks || remote.weeks) {
      out.weeks = {};
      for (const day of new Set([...Object.keys(l2(local.weeks)), ...Object.keys(l2(remote.weeks))])) {
        const b = base.weeks?.[day], l = local.weeks?.[day], r = remote.weeks?.[day];
        out.weeks[day] = fields(b, l, r, {wins: (x, y, z) => mergeText(x, y, z, {twins})});
      }
    }
    return out;
  }

  root.Core = {MONTHS, THEMES, QUARTERS, SPANS, mkey, quarterOf, esc, clone, same, count, percent, plural,
    calendar, yearOf, fund, isFundGoal, FUND_MONTHS, isoDate, parseAmount, money, shortMoney, number, sample, tracker, presetFor, setDone, stepCounter, setCounter, choices, mergeText, syncLinked, moneySummary, books, accountKey, accountTotal, freezeInvested, merge,
    setCurrency, currency: () => currency, symbol: () => symbol,
    setMasked: on => { masked = on; }, isMasked: () => masked, setCarried: value => { carried = value; }, carried: () => carried};
})(globalThis);
