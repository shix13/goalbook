// Online imports do not pass through the desktop server's validator.
const record = x => x !== null && typeof x === "object" && !Array.isArray(x);
const text = x => typeof x === "string";
const month = x => /^(0[1-9]|1[0-2])$/.test(x);
const mapOf = (obj, check) => record(obj) && Object.entries(obj).every(([k, v]) => check(v, k));
const item = x => record(x) && text(x.id) && /^[\w-]{1,120}$/.test(x.id) && !Object.hasOwn(Object.prototype, x.id);
const amount = n => n === null || Number.isFinite(n);

export function restorePlan(data, current, goalsOnly) {
  const plan = data?.state ?? data;
  if (plan?.version !== 1 || !Array.isArray(plan.goals) || plan.goals.length > 9000)
    throw new Error("Choose a Goalbook JSON backup.");
  if ((plan.year ?? 2027) !== 2027) throw new Error("Online restore supports 2027 plans only.");
  const ids = new Set();
  for (const g of plan.goals) {
    if (!item(g) || ids.has(g.id) || !text(g.text) || !g.text.trim() || g.text.length > 500 ||
        !text(g.category) || typeof g.done !== "boolean" || !text(g.period) ||
        !(g.scope === "annual" ? g.period === "2027" : g.scope === "quarter" ? /^[1-4]$/.test(g.period)
          : ["month","habit"].includes(g.scope) && month(g.period)) ||
        !["completes","ticked"].every(k => !(k in g) || (Array.isArray(g[k]) && g[k].every(text))) ||
        !["target","progress","steps"].every(k => !(k in g) || amount(g[k])))
      throw new Error("Check for invalid or duplicate goals.");
    ids.add(g.id);
  }
  if (goalsOnly) return {...current, goals: plan.goals};

  const {notes, finances, settings = {}, events = [], accounts = {}, weeks = {}, daily = {}, pet} = plan;
  const validLetter = (v,k) => /^20[0-9]{2}$/.test(k) && record(v) &&
    Object.keys(v).every(field => field === "sent" ? typeof v.sent === "boolean" :
      ["message","reply"].includes(field) && text(v[field]) && v[field].length <= 10000);
  if (!mapOf(plan.letters ?? {}, validLetter) || !mapOf(notes, (v,k) => month(k) && text(v)) ||
      !mapOf(finances, (v,k) => month(k) && mapOf(v, amount)) ||
      !mapOf(settings, v => text(v) || amount(v) || typeof v === "boolean") ||
      ("currency" in settings && !/^[A-Z]{3}$/.test(settings.currency)) ||
      ("name" in settings && !text(settings.name)) ||
      !Array.isArray(events) || !events.every(e => item(e) && text(e.title) && text(e.date) && text(e.time ?? "")) ||
      !mapOf(accounts, (kinds, period) => (month(period) || period === "00") && mapOf(kinds, (list, kind) =>
        (["cash","fund","invested","debt","income","added"].includes(kind) || (period === "00" && kind === "expenses")) &&
        Array.isArray(list) && list.every(a => item(a) && text(a.name) &&
        (!("color" in a) || ["teal","blue","plum","gold","coral"].includes(a.color)) &&
        (!("provider" in a) || (text(a.provider) && a.provider.length <= 60)) && Number.isFinite(a.amount)))) ||
      !mapOf(weeks, week => mapOf(week, v => text(v) || amount(v) || typeof v === "boolean")) ||
      !record(daily) || !Array.isArray(daily.habits ?? []) || !(daily.habits ?? []).every(h => item(h) && text(h.text)) ||
      !mapOf(daily.days ?? {}, day => mapOf(day, v => v === true)) ||
      (pet !== undefined && (!record(pet) || !["dog","cat","bird","lizard"].includes(pet.kind) ||
        !text(pet.name ?? "") || !mapOf(pet.days ?? {}, day => record(day) && [0,1,2,3].includes(day.fed ?? 0)))))
    throw new Error("Invalid plan data. Try restoring goals only.");
  if (plan.photos && Object.keys(plan.photos).length) throw new Error("Use goals only or restore photos in the desktop app.");
  return plan;
}
