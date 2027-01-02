/* Dependency-free tests of rendering, helpers and autosave: node tests/test_render.js */
const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const app = path.join(__dirname, '../app'), seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
const context = vm.createContext({console, Intl, setTimeout, clearTimeout, AbortController});
for (const file of ['core', 'countries', 'accounts', 'store', 'art', 'views', 'memories', 'videos', 'years', 'rewards', 'tips', 'week', 'pet', 'calendar']) vm.runInContext(fs.readFileSync(path.join(app, `${file}.js`), 'utf8'), context);
const {Core: C, Views: V, GoalStore} = context;
const copy = x => JSON.parse(JSON.stringify(x));
const boxes = html => (html.match(/data-check=/g) || []).length;
const render = (view, period = '2027', filter = 'all', state = seed) => V[view]({state, period, filter, years: {years: [2027]}, cal: C.calendar(new Date(2027, 0, 5)), time: 'day'});

context.window = context;
context.URL = URL;
vm.runInContext(fs.readFileSync(path.join(app, 'sync.js'), 'utf8'), context);
{
  const {reconcile} = context.DesktopSync;
  const local = copy(seed), remote = copy(seed);
  local.goals[0].done = true;
  remote.goals[1].done = true;
  const record = {payload: JSON.stringify({state: remote, saves:['sent']})};
  assert.deepEqual(copy(reconcile({}, 'account', local, record)), remote);
  const previous = {uid:'account', base:seed};
  const merged = reconcile(previous, 'account', local, record);
  assert.ok(merged.goals[0].done && merged.goals[1].done);
  assert.deepEqual(copy(reconcile({...previous, pending:local, save:'sent'}, 'account', local, record)), remote);
  assert.deepEqual(copy(reconcile(previous, 'other', local, record)), remote);
}

assert.equal(boxes(render('annual')), 16);
assert.match(render('quarter', '2'), /Growth &amp; execution/);
assert.equal(boxes(render('quarter', '2')), 5);
assert.equal(boxes(render('month', '01')), 15);
assert.equal(boxes(render('month', '01', 'done')), 10, 'the action filter must not hide habits');
for (let i = 1; i <= 12; i++) assert.match(render('month', C.mkey(i)), /Reflection/);
V.achievements = context.Rewards.page; V.dates = context.Calendar.page;
for (const view of ['overview', 'habits', 'money', 'journal', 'achievements']) {
  assert.doesNotMatch(render(view), /undefined|NaN/);
  assert.doesNotMatch(render(view), /\sstyle="/, 'the CSP blocks inline styles');
}

const hostile = copy(seed);
hostile.goals[32].text = '<script>x</script>';
hostile.goals[32].id = '"><img src=x>';
hostile.notes['01'] = '</textarea><script>unsafe</script>';
assert.doesNotMatch(render('month', '01', 'all', hostile), /<script>|<img/);

for (const [input, value] of [['85,000.50', 85000.5], ['85k', 85000], ['₱1.2m', 1200000], ['-500', -500], ['', null]]) assert.equal(C.parseAmount(input).value, value);
for (const input of ['9e', '85,00', 'abc', '1e999']) assert.ok(C.parseAmount(input).error, input);

assert.equal(C.calendar(new Date(2026, 11, 26, 23, 59)).until, 6);
assert.equal(C.calendar(new Date(2027, 11, 31, 23, 59)).day, 365);
assert.equal(C.calendar(new Date(2028, 0, 1)).phase, 'after');

/* Money badges count money check-ins, never weekly ones */
{
  const s = copy(seed), got = id => context.Rewards.badges(s).find(b => b.id === id).have;
  s.finances = {'01': {income: 5}, '02': {income: 5}}; s.weeks = {};
  for (let i = 0; i < 12; i++) s.weeks[context.Week.add('2027-01-03', i * 7)] = {checked: true};
  assert.equal(got('money-master'), 2); assert.equal(got('steady-hands'), 2); assert.equal(got('twelve-sundays'), 12);
}

/* The menu: every page is in it once, and its group is marked wherever you are */
{
  const pages = V.GROUPS.flatMap(g => g[2].map(p => p[0]));
  assert.deepEqual([...pages].sort(), ['achievements', 'annual', 'dates', 'habits', 'journal', 'money', 'overview', 'review', 'week']);
  const cal = C.calendar(new Date(2027, 0, 5));
  for (const view of pages) {
    assert.equal((V.sidebar({state: seed, view, period: '2027', cal}).match(/class="nav-item"[^>]*aria-current/g) || []).length, 1, view);
    assert.equal((V.tabs({view}).match(/aria-current/g) || []).length, ['overview', 'money'].includes(view) ? 0 : 1, view);
  }
  assert.equal(V.tabs({view: 'month'}), '');
}

/* Dropdown choices and typed counters */
{
  const s = copy(seed), cats = C.choices('category', s);
  assert.equal(cats.slice(0, 5).join('|'), 'Career|Finances|Projects|Health & lifestyle|Personal');
  s.goals.push({id: 'x', scope: 'annual', period: '2027', category: 'Pottery', text: 't', done: false, target: 3, unit: 'Bowls'},
    {id: 'y', scope: 'annual', period: '2027', category: 'pottery ', text: 't', done: false}, {id: 'z', scope: 'month', period: '01', category: 'Hidden', text: 't', done: false});
  assert.equal(C.choices('category', s).filter(x => /pottery/i.test(x)).length, 1, 'one spelling of each');
  assert.ok(!C.choices('category', s).includes('Hidden'), 'only annual goals have categories');
  assert.ok(C.choices('category', s, 'pottery ').includes('pottery '), 'the goal being edited keeps its own');
  assert.ok(C.choices('unit', s).includes('Bowls'));
  const g = {id: 'n', scope: 'month', period: '01', text: 't', done: false, target: 40, unit: 'hours'};
  C.setCounter(g, 12.5); assert.deepEqual([g.progress, g.done], [12.5, false]);
  C.setCounter(g, 40); assert.deepEqual([g.progress, g.done], [40, true]);
  C.stepCounter(g, -1); assert.deepEqual([g.progress, g.done], [39, false]);
  C.setCounter(g, -5); assert.equal(g.progress, 0);
}

/* Every country: its words are complete, its money reads back exactly, and no other country's scheme slips in */
{
  const K = context.Countries, values = [0, 5, 12.5, 999, 1000, 1234.56, 45000.1, 85000, 1234567.89, 150000000, -1500, -0.5];
  assert.equal(Object.values(K.LIST).filter(x => x.length !== 9).length, 0);
  for (const key of Object.keys(K.LIST)) {
    const w = K.get({country: key, currency: K.LIST[key][1] || 'USD'});
    assert.equal(w.key, key);
    C.setCurrency(w.currency || 'USD', w.numbers);
    for (const v of values) {
      assert.equal(C.parseAmount(C.number(v)).value, v, `${key} ${C.number(v)}`);
      assert.equal(C.parseAmount(C.money(v)).value, v, `${key} ${C.money(v)}`);
    }
    for (const part of C.sample().split(' or ')) assert.ok(C.parseAmount(part).value > 0, `${key} example ${part}`);
    assert.equal(new Set(C.sample().split(' or ').map(x => C.parseAmount(x).value)).size, 1, `${key} ${C.sample()}`);
    const s = copy(seed); s.settings = {...s.settings, country: key, currency: w.currency || 'USD', cashStart: 5, fundStart: 5};
    s.finances = {'01': {income: 5000, cash: 10}};
    const html = render('money', '2027', 'all', s) + render('month', '02', 'all', s);
    assert.doesNotMatch(html, /undefined|NaN|\sstyle="/, key);
    if (key !== 'PH') assert.doesNotMatch(html, /MP2|GCash|Pag-IBIG|SSS|₱/, key);
  }
  const as = (country, currency, pairs) => {
    C.setCurrency(currency, K.get({country, currency}).numbers);
    for (const [text, value] of pairs) assert.equal(C.parseAmount(text).value, value ?? undefined, `${country} ${text}`);
  };
  as('DE', 'EUR', [['1.500', 1500], ['1.500,50', 1500.5], ['1,5', 1.5], ['12.50', 12.5], ['2.000.000', 2e6], ['1,5k', 1500], ['1 500 €', 1500], ['85 EUR', 85], ['1,500', 1500], ['0,125', .13], ['1.50.0', undefined]]);
  as('FR', 'EUR', [['1 500,50', 1500.5], ['1500,5', 1500.5], ['1.500', 1500]]);
  as('CH', 'CHF', [["1'500.50", 1500.5], ['1’500', 1500], ['chf 20', 20]]);
  as('IN', 'INR', [['1,50,000', 150000], ['150,000', 150000], ['2 lakh', 2e5], ['1.2cr', 12e6], ['₹85k', 85000], ['1,5,000', undefined]]);
  assert.equal(C.number(150000), '1,50,000'); assert.equal(C.shortMoney(12500000), '₹1.25Cr');
  as('ID', 'IDR', [['8jt', 8e6], ['8,5jt', 85e5], ['500rb', 5e5], ['Rp 1.250.000', 125e4]]);
  as('US', 'USD', [['1.5', 1.5], ['1,500.50', 1500.5], ['85,00', undefined], ['2 lakh', undefined], ['$4.5k', 4500], ['1.500', 1.5]]);
  as('SE', 'SEK', [['500 kr', 500], ['kr 1 500', 1500]]); as('PL', 'PLN', [['12,50 zł', 12.5]]); as('BR', 'BRL', [['R$ 1.234,56', 1234.56]]);
  as(undefined, 'EUR', [['1.500', 1500], ['1,500', 1500], ['1.50', 1.5]]); // euros, and no country chosen yet
  assert.equal(K.code({}), 'PH'); assert.equal(K.code({currency: 'USD'}), 'US'); assert.equal(K.code({currency: 'EUR'}), 'ZZ'); assert.equal(K.code({country: 'constructor'}), 'PH');
  for (const [zone, language, key] of [['Asia/Manila', 'en-US', 'PH'], ['Europe/Berlin', 'en-GB', 'DE'], ['America/New_York', 'en', 'US'], ['America/Toronto', 'en-US', 'CA'], ['America/Argentina/Cordoba', 'es', 'AR'], ['Australia/Perth', 'en', 'AU'], ['Africa/Dakar', 'fr-FR', 'FR'], ['UTC', 'en', 'ZZ'], ['', '', 'ZZ']]) assert.equal(K.guess(zone, language), key, zone);
  C.setCurrency('PHP');
  assert.match(render('money'), /MP2/); assert.doesNotMatch(render('money'), /Essentials/);
}

// Itemized balances are snapshots. Moving cash cannot create spending.
{
  const A = context.Accounts;
  const state = {settings:{name:"A",cashStart:100,fundStart:50,investedStart:1000},
    accounts:{"00":{cash:[{id:"a",provider:"BPI",name:"Payroll",amount:100,color:"blue"}],
      fund:[{id:"b",provider:"Maya",name:"Reserve",amount:50}]}},
    finances:{"01":{income:100,invested:1150,added:100},"02":{added:-100,invested:1020},"04":{invested:1090}}};
  const before = A.snapshot(state);
  const [cash,fund] = A.entries(state,"01");
  assert.throws(()=>A.transfer(state,"01",cash,cash,2));
  assert.throws(()=>A.transfer(state,"01",cash,fund,101));
  assert.throws(()=>A.transfer(state,"01",cash,fund,-1));
  assert(C.same(A.snapshot(state),before));
  A.transfer(state,"01",cash,fund,20.25);
  assert.equal(state.finances["01"].cash,79.75);
  assert.equal(state.finances["01"].emergencyFund,70.25);
  assert.equal(C.books(state).rows["01"].spent,0);
  assert.equal(C.books(state).rows["01"].rate,100);
  assert.equal(C.books(state).rows["01"].gain,50);
  assert.equal(C.books(state).rows["02"].gain,-30);
  assert.equal(C.books(state).rows["04"].gain,undefined);
  assert.equal(A.entries(state,"01")[0].delta,-20.25);
  assert.equal(A.entries(state,"01")[0].a.color,"blue");
  assert.equal(A.entries(state,"02")[0].delta,null);
  assert.throws(()=>A.transfer(state,"01",cash,fund,10));
  assert(A.duplicate([cash.a,{...cash.a,provider:" bPi ",name:" payroll "}]));
  assert(!A.duplicate([cash.a,{...cash.a,provider:"GCash"}]));
  state.accounts["01"].added = [{id:"z",name:"Withdrawal",amount:-100}];
  assert.equal(A.earlier(state,"02","added"),null);
  state.accounts["00"].added = [{id:"x",name:"Monthly",amount:40}];
  assert.equal(A.earlier(state,"02","added").list[0].amount,40);
  state.finances["02"].cash = 90;
  assert(!A.entries(state,"02").some(e => e.kind === "cash"));
  state.settings.name = "B";
  state.notes = {"01":"Keep"};
  A.restore(state,before);
  assert.equal(state.settings.name,"B");
  assert.equal(state.notes["01"],"Keep");
  assert(C.same(before,A.snapshot(state)));
  C.setMasked(true);
  assert.doesNotMatch(A.dashboard(state),/100|50\.00/);
  C.setMasked(false);
}


/* Accounts add up, and two devices changing different accounts both count */
{
  const A = context.Accounts, base = copy(seed);
  base.settings = {...base.settings, netWorth: undefined, income: undefined}; base.finances = {'01': {income: 100, cash: 30}};
  base.accounts = {'01': {cash: [{id: 'a', name: 'GCash <b>', amount: 10}, {id: 'b', name: 'Bank', amount: 20}]}};
  const one = copy(base), two = copy(base);
  one.accounts['01'].cash[0].amount = 15; one.finances['01'].cash = 35;
  two.accounts['01'].cash.push({id: 'c', name: 'Maya', amount: 7}); two.finances['01'].cash = 37;
  const both = C.merge(base, one, two);
  assert.equal(both.accounts['01'].cash.length, 3); assert.equal(both.finances['01'].cash, 42);
  const html = render('month', '01', 'all', base);
  assert.match(html, /2 accounts: edit/); assert.match(html, /data-money="cash"[^>]*readonly/); assert.match(html, /Add up my accounts/);
  const n = (id, amount, name = id) => ({id, name, amount}), sum = list => list.map(a => `${a.name}${a.amount}`).join(' ');
  assert.equal(sum(A.combine([n('a', 1), n('b', 2)], [n('a', 1), n('b', 9)], [n('a', 5), n('b', 2)])), 'a5 b9', 'each keeps its own change');
  assert.equal(sum(A.combine([n('a', 1)], [n('a', 1)], [n('a', 1), n('c', 3)])), 'a1 c3', 'one added elsewhere stays');
  assert.equal(sum(A.combine([n('a', 1), n('b', 2)], [n('a', 1)], [n('a', 4), n('b', 2)])), 'a4', 'one removed here goes');
  assert.equal(sum(A.combine([n('a', 1), n('b', 2)], [n('a', 1), n('b', 2)], [n('a', 1)])), 'a1', 'one removed elsewhere stays gone');
  assert.equal(sum(A.combine([n('a', 1)], [n('a', 1), n('b', 2)], [])), 'a1 b2', 'last month carried over');
  assert.equal(A.earlier(base, '03', 'cash').from, 'January'); assert.equal(A.earlier(base, '01', 'cash'), null);
  const named = {...n('a', 1), provider:'Maya'};
  assert.equal(A.combine([named], [{...named, amount:2}], [{...named,provider:'BPI'}])[0].provider, 'BPI');
  assert.equal(A.combine([named], [n('a',1)], [named])[0].provider, undefined);
  const detailed = copy(base);
  detailed.accounts['00'] = {income:[named], expenses:[named], added:[named]};
  detailed.accounts['02'] = {income:[named], added:[n('b',-10)]};
  const merged = C.merge(base, detailed, base);
  assert.equal(merged.settings.income, 1);
  assert.equal(merged.settings.expenses, 1);
  assert.equal(merged.settings.investMonthly, 1);
  assert.equal(merged.finances['02'].added, -10);
  assert.equal(merged.accounts['02'].income[0].provider, 'Maya');
  assert.equal(A.earlier(detailed, '01', 'income'), null);
  C.freezeInvested(merged, '02');
  merged.accounts['00'].added[0].provider = 'BPI';
  assert.equal(merged.accounts['01'].added[0].provider, 'Maya');
  assert.equal(merged.finances['02'].added, -10);
  const edited = copy(merged), other = copy(merged);
  edited.accounts['01'].added[0].amount = 10;
  other.accounts['01'].added[0].provider = 'GoTyme';
  const synced = C.merge(merged, edited, other);
  assert.equal(synced.accounts['01'].added[0].provider, 'GoTyme');
  assert.equal(synced.finances['01'].added, 10);
  assert.ok(A.ideas(base, 'cash').includes('GCash'));
  assert.doesNotMatch(render('money', '2027', 'all', base) + render('overview', '2027', 'all', base), /1,000,000|₱1M|100,000/, 'no goal that nobody typed');
}

/* Investments: what went in, what they are worth, and a market swing that never looks like spending */
{
  const plan = (settings, finances) => C.books({settings, finances, goals: []}), gain = p => Math.round(p.invested - p.investedFrom - p.investedMoved);
  const months = {'01': {income: 100, cash: 50, added: 20, invested: 150}, '02': {income: 100, cash: 50, added: 20, invested: 90}};
  const up = plan({cashStart: 50, investedStart: 100}, {'01': months['01']}), down = plan({cashStart: 50, investedStart: 100}, months);
  assert.equal(gain(up.latest), 30); assert.equal(gain(down.latest), -50); assert.equal(down.latest.investedOn, 2);
  assert.equal(up.rows['01'].spent, 80); assert.equal(down.rows['02'].spent, 80, 'a fall in price is not spending');
  assert.equal(gain(plan({cashStart: 50, investedStart: 100}, {'01': {income: 100, cash: 50, added: 20}}).latest), 0);
  assert.equal(plan({cashStart: 50, investedStart: 100}, {'01': {income: 100, cash: 50}}).latest.investedOn, 0);
  assert.equal(gain(plan({cashStart: 50}, {'01': {income: 100, cash: 50, invested: 500}}).latest), 0, 'first recorded is not a gain');
  assert.equal(gain(plan({cashStart: 50}, {'01': {income: 100, cash: 50, added: 20}, '02': {income: 100, cash: 50, invested: 25}}).latest), 5);
}

/* The calendar */
{
  const K = context.Calendar;
  for (let m = 1; m <= 12; m++) {
    const list = K.days(`2027-${C.mkey(m)}-10`), own = list.filter(d => d.startsWith(`2027-${C.mkey(m)}`));
    assert.equal(list.length % 7, 0); assert.equal(own.length, new Date(2027, m, 0).getDate()); assert.equal(new Set(list).size, list.length);
    assert.equal(new Date(`${list[0]}T12:00`).getDay(), 1, 'weeks start on Monday');
  }
  assert.equal(K.days('2028-02-01').filter(d => d.startsWith('2028-02')).length, 29);
  assert.ok(K.valid('2027-02-28', 2027)); assert.ok(!K.valid('2027-02-30', 2027)); assert.ok(!K.valid('2029-01-01', 2027)); assert.ok(!K.valid('ates', 2027));
  assert.equal(K.month('2027-01-31', 1, 2027), '2027-02-01'); assert.equal(K.month('2026-01-05', -1, 2027), null); assert.equal(K.month('2028-12-05', 1, 2027), null);
  const s = copy(seed);
  s.events = [{id: 'a', title: '<img src=x>', date: '2027-03-04', time: '', done: false}, ...['b', 'c', 'd'].map(id => ({id, title: id, date: '2027-03-05', time: '', done: id === 'b'}))];
  s.daily = {habits: [{id: 'h', text: 'Walk <b>'}], days: {'2027-03-04': {h: true}}};
  const html = render('dates', '2027-03-04', 'all', s);
  assert.match(html, /March 2027/); assert.match(html, /\+2 more/); assert.match(html, /✓1\/1/); assert.match(html, /value="2027-03-04"/);
  assert.doesNotMatch(html, /<img|Walk <b>|undefined|NaN|\sstyle="/);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(x => x[1]); assert.equal(new Set(ids).size, ids.length, 'no id twice');
}

/* Name, currency and the example plan */
{
  assert.match(render('overview'), /Good (morning|afternoon|evening)\.</, 'no name, no comma');
  const named = copy(seed); named.settings = {...named.settings, name: 'Ana <b>'};
  assert.match(render('overview', '2027', 'all', named), /, Ana &lt;b&gt;\./);
  C.setCurrency('USD');
  assert.equal(C.money(1500), '$1,500');
  assert.equal(C.shortMoney(2500000), '$2.5M');
  const paid = currency => ({...copy(seed), settings: {...seed.settings, currency}});
  assert.doesNotMatch(render('money', '2027', 'all', paid('USD')), /₱|GCash|MP2/);
  for (const [input, value] of [['$85k', 85000], ['usd 85', 85], ['€1.2m', 1200000], ['-$500', -500]]) assert.equal(C.parseAmount(input).value, value, input);
  C.setCurrency('nonsense');
  assert.equal(C.currency(), 'PHP');
  assert.match(C.money(85000), /₱85,000/);
  assert.match(render('money'), /GCash/);
  const example = JSON.parse(fs.readFileSync(path.join(app, 'example.json'), 'utf8'));
  C.setCurrency('EUR');
  example.settings = {...example.settings, currency: 'EUR'};
  for (const view of ['overview', 'annual', 'habits', 'money', 'journal', 'achievements']) assert.doesNotMatch(render(view, '2027', 'all', example), /undefined|NaN|MP2|₱/);
  C.setCurrency('PHP');
  const books = example.goals.find(g => g.text === 'Read six books.');
  for (const g of example.goals.filter(g => g.unit === 'books' && g.scope === 'quarter')) g.done = true;
  assert.equal(C.tracker(books, example).value, 6, 'quarterly books add up');
}

/* The week: Sundays, streaks, check-ins, merging */
{
  const W = context.Week;
  assert.equal(W.sunday('2027-03-10'), '2027-03-14');   // a Wednesday
  assert.equal(W.sunday('2027-03-14'), '2027-03-14');   // a Sunday is its own week's end
  assert.equal(W.sunday('2027-12-27'), '2028-01-02');   // across the new year
  assert.equal(W.daysOf('2027-03-14')[0], '2027-03-08');
  const st = copy(seed); st.daily = {habits: [{id: 'h1', text: 'Walk'}], days: {}};
  for (const d of ['2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13']) st.daily.days[d] = {h1: true};
  assert.equal(W.streak(st, 'h1', '2027-03-14'), 4, 'today not ticked yet keeps the streak');
  assert.equal(W.streak(st, 'h1', '2027-03-15'), 0, 'a missed day ends it');
  st.daily.days['2027-03-01'] = {h1: true};
  assert.equal(W.longest(st), 4);
  st.weeks = {'2027-03-07': {checked: true}, '2027-03-14': {checked: true}, '2027-03-28': {checked: true}};
  assert.equal(W.checkInRun(st), 2);
  assert.ok(context.Rewards.badges(st, C.calendar(new Date(2027, 2, 14))).find(b => b.id === 'sunday-ritual').got);
  assert.doesNotMatch(W.page({state: st, period: '2027-03-14', cal: C.calendar(new Date(2027, 2, 14))}), /undefined|NaN/);
  assert.doesNotMatch(W.card(st), /undefined|NaN/);
  const hostile = copy(st); hostile.daily.habits[0].text = '<img src=x>'; hostile.weeks['2027-03-14'].top1 = '"><script>';
  assert.doesNotMatch(W.page({state: hostile, period: '2027-03-14', cal: C.calendar(new Date(2027, 2, 14))}), /<img|<script/);
  // Two devices tick different habits on the same day, and write the same check-in.
  const base = copy(st), mine = copy(st), theirs = copy(st);
  mine.daily.habits.push({id: 'h2', text: 'Read'}); mine.daily.days['2027-03-14'] = {h1: true};
  theirs.daily.days['2027-03-14'] = {h2: true}; theirs.weeks['2027-03-14'].wins = 'Ran 5k';
  mine.weeks['2027-03-14'].wins = 'Finished the book';
  const m = C.merge(base, mine, theirs);
  assert.deepEqual(Object.keys(m.daily.days['2027-03-14']).sort(), ['h1', 'h2']);
  assert.equal(m.daily.habits.length, 2);
  assert.match(m.weeks['2027-03-14'].wins, /Ran 5k/); assert.match(m.weeks['2027-03-14'].wins, /Finished the book/);
}

/* The companion */
{
  const P = context.Pet, t = P.today();
  const st = copy(seed);
  assert.match(V.overview({state: st, period: '2027', filter: 'all', years: {years: [2027]}, cal: C.calendar(new Date(2027, 0, 5)), time: 'day'}), /Adopt a companion/);
  st.pet = {kind: 'cat', name: 'Miso', adopted: t, days: {}};
  assert.equal(P.earned(st), 0); assert.equal(P.mood(st).key, 'new');
  st.daily = {habits: [{id: 'h', text: 'Walk'}], days: {[t]: {h: true}}};
  st.pet.days[t] = {goal: true};
  assert.equal(P.earned(st), 2); assert.equal(P.ready(st), 2);
  st.pet.days[t].fed = 2; st.pet.days[t].reflect = true;
  assert.equal(P.ready(st), 1); assert.equal(P.mood(st).key, 'content');
  st.pet.days[t].fed = 3;
  assert.equal(P.mood(st).key, 'full'); assert.equal(P.fullDays(st), 1);
  const back = n => { const d = new Date(); d.setDate(d.getDate() - n); return C.isoDate(d); };
  const old = copy(st); old.pet.adopted = back(10); old.pet.days = {[back(10)]: {fed: 1}};
  assert.equal(P.mood(old).key, 'hungry', 'no meals for days: hungry, never gone');
  assert.equal(P.stage({pet: {kind: 'dog', past: 70, days: {}}}).name, 'Grown');
  assert.deepEqual(Object.values(P.KINDS).map(k => k.label), ['Sun', 'Teddy bear', 'Cinnamon bun', 'Beeswax bee']);
  assert.match(P.card(st), /Miso[\s\S]*teddy bear/);
  for (const kind of Object.keys(P.KINDS)) {
    assert.ok(P.art(kind).includes(`src="${P.portrait(kind)}"`));
    assert.ok(P.portrait(kind).startsWith(`pets/${kind}.webp?v=`));
    assert.ok(fs.existsSync(path.join(app, 'pets', kind + '.webp')));
  }
  assert.match(P.adopt(), /Meet in 3D/);
  assert.match(P.card(st), /Play in 3D/);
  for (let n = 0; n <= 3; n++) {
    const plan = copy(st);
    plan.pet.days[t].fed = n;
    const html = P.health(plan);
    assert.match(html, new RegExp('aria-valuenow="' + n + '"'));
    assert.equal((html.match(/class="filled"/g) || []).length, n);
    assert.equal(P.ready(plan), 3 - n);
  }
  assert.match(P.health(old), /Hungry · 0\/3/);
  const hostile = copy(st); hostile.pet.name = '<img src=x onerror=1>';
  assert.doesNotMatch(P.card(hostile) + P.adopt(hostile.pet), /<img src=x/);
  // Two devices: one feeds, one finishes a task. Meals never count twice.
  const base = copy(st); base.pet.days[t] = {goal: true, fed: 1};
  const mine = copy(base), theirs = copy(base);
  mine.pet.days[t].fed = 2; theirs.pet.days[t].reflect = true; theirs.pet.days[t].fed = 2;
  const m = C.merge(base, mine, theirs);
  assert.equal(m.pet.days[t].fed, 2); assert.equal(m.pet.days[t].reflect, true); assert.equal(m.pet.name, 'Miso');
  assert.ok(context.Rewards.badges(st, C.calendar(new Date())).find(b => b.id === 'new-friend').got);
}

/* Year progress, badges and levels */
{
  const R = context.Rewards, y = d => R.yearProgress(C.calendar(d));
  assert.deepEqual([y(new Date(2027, 0, 1)).day, y(new Date(2027, 0, 1)).left, y(new Date(2027, 0, 1)).pct], [1, 364, 0.3]);
  assert.equal(y(new Date(2027, 11, 31)).left, 0);
  assert.equal(y(new Date(2026, 11, 27)).until, 5);
  assert.match(R.yearPill(C.calendar(new Date(2027, 0, 1))), /Day 1\/365 \(0\.3%\)/);
  assert.match(R.yearPill(C.calendar(new Date(2027, 6, 2))), /Day 183\/365 \(50\.1%\)/);
  const cal = C.calendar(new Date(2027, 0, 5)), fresh = copy(seed);
  assert.equal(R.badges(fresh, cal).filter(b => b.got).map(b => b.id).join(), 'set-sail');
  assert.equal(R.level(fresh, cal).level, 1);
  const store = new Map(), storage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v))};
  assert.equal(R.fresh(fresh, cal, storage).badges.length, 0, 'the first look only remembers');
  for (const g of fresh.goals.filter(g => g.period === '01' && (g.scope === 'month' || g.scope === 'habit'))) g.done = true;
  const news = R.fresh(fresh, cal, storage).badges.map(b => b.id);
  for (const id of ['first-step', 'momentum', 'gold-flag', 'creature-of-habit']) assert.ok(news.includes(id), id);
  assert.equal(R.fresh(fresh, cal, storage).badges.length, 0, 'each badge pops once');
  for (const g of fresh.goals) g.done = true;
  assert.ok(R.badges(fresh, cal).find(b => b.id === 'clean-sweep').got);
  assert.equal(R.level(fresh, cal).title, 'Legend of the Seas');
}

const workouts = copy(seed), jan = workouts.goals.find(g => g.id === 'goal-041');
for (let i = 0; i < 13; i++) C.stepCounter(jan, 1);
assert.equal(jan.done, true);
assert.equal(C.tracker(workouts.goals[11], workouts).value, 13);
C.stepCounter(jan, -1);
assert.equal(jan.done, false);

const mine = copy(seed), theirs = copy(seed);
mine.goals[0].done = true; mine.notes['01'] = 'mine';
theirs.goals[1].done = true; theirs.notes['01'] = 'theirs'; theirs.goals.splice(5, 1);
const merged = C.merge(seed, mine, theirs);
assert.ok(merged.goals[0].done && merged.goals[1].done);
assert.match(merged.notes['01'], /mine/); assert.match(merged.notes['01'], /theirs/);
assert.equal(C.mergeText('went hiking', 'Went hiking today', 'went hiking today'), 'Went hiking today');
assert.equal(C.mergeText('hello', 'hello!', 'hello\nworld'), 'hello!\nworld');
assert.equal(C.mergeText('a\nb\nc', 'a\nc', 'a\nb\nc\nd'), 'a\nc\nd');
assert.equal(merged.goals.length, 207);

const trip = copy(seed), get = id => trip.goals.find(g => g.id === id);
get('goal-016').done = true; // already achieved on another trip
get('goal-178').done = true; C.syncLinked(get('goal-178'), trip);
assert.ok(get('goal-014').done && get('goal-016').done);
get('goal-178').done = false; C.syncLinked(get('goal-178'), trip);
assert.ok(!get('goal-014').done && get('goal-016').done);
for (const id of ['goal-067', 'goal-109', 'goal-207', 'goal-180']) get(id).done = true;
assert.equal(C.tracker(get('goal-015'), trip).value, 6);

assert.equal(C.calendar(new Date(2028, 11, 31, 12), 2028).day, 366);
assert.equal(C.fund({finances: {}}).ready, false);
const fund = settings => C.fund({finances: {}, settings}, {phase: 'before'});
assert.equal(fund({expenses: 30000, fundStart: 45000}).months, 1.5);
assert.equal(fund({expenses: 30000, fundStart: 45000}).monthly, 11250);
assert.equal(fund({expenses: 30000, fundStart: 179999}).months, 5.9);
assert.equal(fund({expenses: 30000, fundStart: 180000}).left, 0);

// A 2.3 regression deleted every money setting on merge.
const withSettings = {...copy(seed), settings: {expenses: 40000, fundStart: 90000, netWorth: 2e6, income: 120000}};
assert.deepEqual(copy(C.merge(withSettings, withSettings, withSettings).settings), withSettings.settings);
assert.equal(C.merge(seed, seed, withSettings).settings.expenses, 40000);
assert.equal(C.merge(seed, withSettings, seed).settings.expenses, 40000);

assert.equal(C.mergeText('Today I went', 'Today I went running in the park', 'Today I went runn', {twins: true}), 'Today I went running in the park');
assert.equal(C.mergeText('Hello', 'Hello\nworld!', 'Hello\nworld', {twins: true}), 'Hello\nworld!');
assert.match(C.mergeText('Wins: ', 'Wins: art', 'Wins: started a business'), /\bart\b/);
assert.match(C.mergeText('Saved 5', 'Saved 1', 'Saved 10'), /\b1\b/);
const full = copy(seed), at = s => s.goals.find(g => g.id === 'goal-041');
Object.assign(at(full), {progress: 18, done: true});
const [offA, offB] = [copy(full), copy(full)];
C.setDone(at(offA), false); C.setDone(at(offB), false);
const both = C.merge(full, offA, offB);
assert.deepEqual([at(both).progress, C.tracker(at(both)).value], [18, 12]);
C.setDone(at(both), true);
assert.equal(C.tracker(at(both)).value, 18);

assert.match(C.mergeText('Guests:\n\nNotes', 'Guests:\nAnn\nNotes', 'Guests:\nAnna\nNotes'), /\bAnn\b/);
// Two devices stepping one counter, from every start, must equal doing both steps one after the other.
for (const [count, done, unticked] of [[0, false], [5, false], [12, false], [12, true], [13, true], [18, true], [0, true], [5, true], [13, false, true], [18, false, true]]) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const base = copy(seed), goal = s => s.goals.find(g => g.id === 'goal-041');
    Object.assign(goal(base), {done}, count ? {progress: count} : {}, unticked ? {unticked} : {});
    if (C.tracker(goal(base)).value + Math.min(a, b, a + b) < 0) continue; // can't go below zero
    const [one, two, serial] = [copy(base), copy(base), copy(base)];
    C.stepCounter(goal(one), a); C.stepCounter(goal(two), b);
    C.stepCounter(goal(serial), a); C.stepCounter(goal(serial), b);
    for (const got of [C.merge(base, one, two), C.merge(base, two, one)]) {
      assert.deepEqual([C.tracker(goal(got)).value, goal(got).done], [C.tracker(goal(serial)).value, goal(serial).done],
        `count ${count} done ${done} unticked ${!!unticked} steps ${a},${b}`);
    }
  }
}

// Ticking again on two devices is not two steps.
for (const count of [13, 18]) {
  const off = copy(seed), goal = s => s.goals.find(g => g.id === 'goal-041');
  Object.assign(goal(off), {progress: count, unticked: true});
  const [one, two] = [copy(off), copy(off)];
  C.setDone(goal(one), true); C.setDone(goal(two), true);
  assert.equal(C.tracker(goal(C.merge(off, one, two))).value, count);
}

// Spending is worked out from balances, never logged.
const books = (finances, settings = {cashStart: 50000, fundStart: 20000, investedStart: 100000, debtStart: 3000}) => C.books({finances, settings});
let b = books({'01': {income: 80000, cash: 60000, emergencyFund: 30000, debt: 5000, added: 10000, invested: 90000}});
assert.equal(b.rows['01'].spent, 52000, 'a market drop is not spending');
assert.equal(b.netWorth.value, 175000);
assert.equal(b.saved, 28000);
b = books({'01': {income: 50000}, '02': {income: 50000}, '03': {income: 50000, cash: 80000}});
assert.deepEqual([b.rows['01'].spent, b.rows['03'].spent, b.spans[0].spent], [40000, 40000, 120000], 'skipped months share');
assert.deepEqual(copy(books({'01': {}, '02': {income: 1, cash: 1}}).rows['02'].issue), {kind: 'income', months: ['01']});
assert.equal(books({'01': {income: 10, cash: 90000}}).rows['01'].issue.kind, 'surplus');
assert.equal(books({'01': {income: 10, cash: 5, debt: 9}}, {cashStart: 5}).rows['01'].issue.key, 'debt');
assert.equal(books({'01': {income: 10, cash: 5}}, {}).rows['01'].issue.kind, 'start');
assert.equal(books({'04': {netWorth: 700000, saved: 9000}}, {}).netWorth.value, 700000, 'typed before 2.6');
assert.equal(C.fund({finances: {'01': {income: 80000, cash: 90000}}, settings: {cashStart: 50000, fundStart: 20000}}).expenses, 40000);
b = books({'01': {income: 80000, cash: 60000, added: 10000}, '02': {income: 80000}, '03': {income: 80000, cash: 90000, added: 7000}});
assert.equal(b.netWorth.value - b.start.netWorth, b.saved, 'without a market update, net worth rises by exactly what was saved');
assert.equal(b.latest.invested, 117000, 'money moved to investments arrives there');
const frozen = {finances: {}, settings: {investMonthly: 5000}};
C.freezeInvested(frozen, '02'); frozen.settings.investMonthly = 9000;
assert.equal(frozen.finances['02'].added, 5000);
for (const view of ['money', 'month', 'journal']) {
  const state = {...copy(seed), finances: {'01': {income: 80000, cash: 90000}}, settings: {cashStart: 50000}};
  assert.doesNotMatch(render(view, '01', 'all', state), /undefined|NaN|\sstyle="/);
}

(async () => {
  const review = copy(seed);
  review.weeks = {"2027-01-03":{top1:"Read a chapter",top2:"Return books",done2:true}};
  review.events = [
    {title:"Done",date:"2027-01-02",done:true},
    {title:"Today",date:"2027-01-02"},
    {title:"Tomorrow",date:"2027-01-03"},
    {title:"Later",date:"2027-01-10"},
    {title:"Invalid",date:"2027-02-31"},
  ];
  const {reminders} = await import("../site/account.js");
  const alerts = reminders(review,"2027-01-02",context);
  assert.deepEqual(Array.from(alerts, a => a.label),["Today","Tomorrow","Read a chapter","Review your week"]);
  assert.equal(alerts[1].href,"#c2027-01-03");
  review.weeks["2027-01-03"].checked = true;
  assert.equal(reminders(review,"2027-01-02",context).length,3);
  const page = render("overview","2027","all",review);
  assert.ok(page.includes("week-card") && page.indexOf("week-card") < page.indexOf('class="hero"'));
  assert.ok(page.includes("capsule-link") && !page.includes("data-letter="));
  assert.match(render("annual","2027","all",{...review,goals:[]}),/Add your first goal/);
  for (const view of ["overview","annual","quarter","week","dates","month","habits","journal","review","money","achievements"]) {
    const nav = V.tabbar({view});
    assert.equal((nav.match(/aria-current/g) || []).length,1,view);
    assert.match(nav,/href="#annual"/);
  }
  const {restorePlan} = await import('../site/backup.js');
  const current = {...copy(seed), goals: [], pet: {kind: 'cat', name: 'Teddy'}, notes: {'01': 'Keep me'}};
  assert.deepEqual(restorePlan({state: seed}, current, true), {...current, goals: seed.goals});
  assert.deepEqual(restorePlan(seed, current, false), seed);
  const colored = {...seed,accounts:{"00":{fund:[{id:"a",provider:"Maya",name:"Fund",amount:100,color:"blue"}]}}};
  assert.deepEqual(restorePlan(colored,current,false),colored);
  colored.accounts["00"].fund[0].color = "bad";
  assert.throws(()=>restorePlan(colored,current,false));
  assert.throws(() => restorePlan({...seed, year: 2028}, current, true));
  assert.throws(() => restorePlan({...seed, goals: [seed.goals[0], seed.goals[0]]}, current, true));
  assert.throws(() => restorePlan({...seed, pet: {kind: 'unknown'}}, current, false));
  assert.throws(() => restorePlan({...seed, notes: null}, current, false));
  let disk = {revision: 0, state: copy(seed)};
  const fetcher = async (url, options) => {
    if (options.body) {
      const body = JSON.parse(options.body);
      if (body.revision !== disk.revision) return {ok: false, status: 409, json: async () => ({error: 'changed'})};
      disk = {revision: disk.revision + 1, state: body.state, saves: [...(disk.saves || []), body.save]};
    }
    return {ok: true, json: async () => copy(disk)};
  };
  const memory = {length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {}};
  const open = () => new GoalStore({fetcher, storage: memory, onChange() {}, onStatus() {}});
  {
    const first = open(), stale = open();
    await first.load();
    await stale.load();
    await first.commitTogether(s => {s.notes["01"]="first";});
    await assert.rejects(stale.commitTogether(s => {s.notes["01"]="second";}),/Plan changed/);
    assert.equal(disk.state.notes["01"], "first");
    first.wipe();
    stale.wipe();
    disk = {revision:0,state:copy(seed)};
  }
  const drafts = new Map();
  const storage = {
    get length() { return drafts.size; }, key: i => [...drafts.keys()][i],
    setItem: (k,v) => drafts.set(k,v), getItem: k => drafts.get(k), removeItem: k => drafts.delete(k)
  };
  const web = scope => new GoalStore({fetcher, storage, draftPrefix: "gb-web-draft:" + scope + ":", onChange() {}, onStatus() {}});
  const closing = web("user:a");
  await closing.load();
  closing.update(s => { s.notes = {"01":"Last edit before closing"}; });
  closing.keepDraft();
  closing.wipe();
  for (const scope of ["guest", "user:b"]) {
    const other = web(scope);
    await other.load();
    assert.equal(other.dirty, false);
    assert.equal(drafts.size, 1);
  }
  const reopened = web("user:a");
  await reopened.load();
  assert.equal(reopened.state.notes["01"], "Last edit before closing");
  await reopened.save();
  assert.equal(drafts.size, 0);
  assert.equal(disk.state.notes["01"], "Last edit before closing");
  // No room to copy an abandoned draft to this tab. Keep it until the server confirms the save.
  const full = web("user:a");
  await full.load();
  full.update(s => { s.notes["01"] = "Recovered under quota pressure"; });
  full.keepDraft();
  full.wipe();
  const write = storage.setItem;
  storage.setItem = () => { throw new Error("Storage full"); };
  const retry = web("user:a");
  context.console = {...console, warn(message) { assert.match(message, /Draft storage is unavailable/); }};
  try {
    await retry.load();
    assert.equal(drafts.size, 1);
    await retry.save();
  } finally {
    storage.setItem = write;
    context.console = console;
  }
  assert.equal(disk.state.notes["01"], "Recovered under quota pressure");
  assert.equal(drafts.size, 0, "a confirmed save must retire the abandoned draft");
  const a = open(), b = open();
  await a.load(); await b.load();
  a.update(s => { s.goals[0].done = true; }); await a.save();
  b.update(s => { s.goals[1].done = true; }); await b.save();
  await new Promise(done => setTimeout(done, 80));
  assert.ok(disk.state.goals[0].done && disk.state.goals[1].done);
  await assert.rejects(a.replace(current, 0), /plan changed/);
  assert.equal(disk.state.goals.length, seed.goals.length);
  disk.state.goals.push({...disk.state.goals[0], id:'incoming', done:false});
  disk.revision++;
  await a.refresh();
  a.update(s => { s.goals.find(g => g.id === 'incoming').done = true; });
  await a.save();
  assert.ok(disk.state.goals.find(g => g.id === 'incoming').done, 'edits to an incoming goal must reach disk');
  console.log('PASS: online backups, views, escaping, amounts, dates, counters, merge and two-tab autosave.');
})().catch(error => { console.error(error); process.exit(1); });
