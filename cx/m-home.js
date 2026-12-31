/* =====================================================================
   Command centre — the first 30 seconds: is everything healthy, are students learning,
   is the business doing well, what needs action now. Each block shows only what the user may see.
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const DAY = 864e5;
const greet = () => { const H = new Date().getHours(); return H < 5 ? 'Working late' : H < 12 ? 'Good morning' : H < 17 ? 'Good afternoon' : 'Good evening'; };
const oSeg = o => o.status === 'paid' ? 'done' : o.status === 'rejected' ? 'rej' : (o.payer || o.utr) ? 'verify' : 'unpaid';
const ms = t => AX.fmt.ms(t) || 0;

const RANGES = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', '12 months']];
const GRAN = [['d', 'Daily'], ['w', 'Weekly'], ['m', 'Monthly']];
// phones, light: the one strip under the number on top — how to group, and how to show it
const NR = [['d', 'Daily', '30', 'Last 30 days'], ['w', 'Weekly', '84', 'Last 12 weeks'], ['m', 'Monthly', '365', 'Last 12 months'], ['y', 'Yearly', '1095', 'Last 3 years']], nr = g => NR.find(x => x[0] === g) || NR[0];
const VIEWS = [['line', 'Graph', 'activity'], ['bars', 'Bars', 'bars'], ['num', 'Numbers', 'list']];
// the zoom graph on phones. Its scale is "days ago": GL = days in one step of a grouping, GN = steps a button shows; how much time is in view picks the grouping
const GL = { d: 1, w: 7, m: 30.4375, y: 365.25 }, GN = { d: 30, w: 12, m: 12, y: 3 }, GA = { d: 'day', w: 'week', m: 'month', y: 'year' }, ZMIN = 6, ZMAX = 4 * 365.25, spanOf = g => (GN[g] - 1) * GL[g], gOf = sp => sp <= 45 ? 'd' : sp <= 190 ? 'w' : sp <= 560 ? 'm' : 'y';
// rows → sums per day, week, month and year, newest first, with the slopes of a smooth line that never shoots over its points
function series5(rows, val) {
  const t0 = new Date(); t0.setHours(0, 0, 0, 0); const T = +t0, Y = t0.getFullYear(), M = t0.getMonth(), D = new Float64Array(1900), dm = (t, y) => new Date(t).toLocaleDateString('en-IN', Object.assign({ day: 'numeric', month: 'short' }, y || new Date(t).getFullYear() !== Y ? { year: '2-digit' } : {}));
  rows.forEach(r => { const k = Math.max(0, Math.floor((T + DAY - 1 - r.at) / DAY)); if (k < 1900) D[k] += val(r); });
  const sum = (a, b) => { let n = 0; for (let k = Math.max(0, a); k <= b && k < 1900; k++) n += D[k]; return n; }, ago = d => Math.round((T - +d) / DAY), O = { d: [], w: [], m: [], y: [] };
  for (let k = 0; k < 1830; k++) O.d.push({ v: D[k], t: T - k * DAY });
  for (let k = 0; k < 261; k++) O.w.push({ v: sum(k * 7, k * 7 + 6), t: T - (k * 7 + 6) * DAY, e: T - k * 7 * DAY });
  for (let k = 0; k < 60; k++) { const a = new Date(Y, M - k, 1); O.m.push({ v: sum(ago(new Date(Y, M - k + 1, 1)) + 1, ago(a)), t: +a }); }
  for (let k = 0; k < 5; k++) O.y.push({ v: sum(ago(new Date(Y - k + 1, 0, 1)) + 1, ago(new Date(Y - k, 0, 1))), t: +new Date(Y - k, 0, 1) });
  const L = { d: (p, k) => k ? dm(p.t) : 'Today', w: p => dm(p.t), m: p => { const d = new Date(p.t); return d.toLocaleDateString('en-IN', { month: 'short' }) + (d.getMonth() ? '' : ' ' + String(d.getFullYear()).slice(2)); }, y: p => String(new Date(p.t).getFullYear()) };
  const F = { d: L.d, w: (p, k) => dm(p.t) + ' – ' + (k ? dm(p.e) : 'Today'), m: p => new Date(p.t).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }), y: L.y };
  Object.keys(O).forEach(g => { const A = O[g], n = A.length; A.forEach((p, k) => { const x = k ? p.v - A[k - 1].v : 0, y = k < n - 1 ? A[k + 1].v - p.v : 0; p.s = x * y <= 0 ? 0 : 2 * x * y / (x + y); }); A.lab = k => L[g](A[k], k); A.full = k => F[g](A[k], k); });
  O.first = 30; for (let k = 1829; k > 30; k--) if (D[k]) { O.first = k + 2; break; }   // no zooming into the empty time before the first row
  O.sum = (g, a, b) => { let n = 0; for (let k = Math.max(0, a); k < b && k < O[g].length; k++) n += O[g][k].v; return n; };
  O.at = (g, k) => { const A = O[g], i = Math.floor(k), p = A[i], q = A[i + 1]; if (k < 0) return A[0].v; if (!p || !q) return p ? p.v : 0; const t = k - i, u = t * t, w = u * t; return (2 * w - 3 * u + 1) * p.v + (w - 2 * u + t) * p.s + (3 * u - 2 * w) * q.v + (w - u) * q.s; };
  return O;
}
const autoGran = r => r === '365' ? 'm' : r === '90' ? 'w' : 'd';
// time buckets that end today: daily (max 90), weekly (rolling 7 days), monthly (calendar months)
function buckets(g, days) {
  const out = [], now = new Date(), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  if (g === 'm') { const n = Math.min(12, Math.max(3, Math.ceil(days / 30))); for (let i = n - 1; i >= 0; i--) { const a = new Date(now.getFullYear(), now.getMonth() - i, 1), b = new Date(now.getFullYear(), now.getMonth() - i + 1, 1); out.push({ a: +a, b: +b, label: a.toLocaleDateString('en-IN', { month: 'short' }) + (a.getMonth() === 0 || i === n - 1 ? ' ' + String(a.getFullYear()).slice(2) : '') }); } return out; }
  if (g === 'w') { const n = Math.min(26, Math.max(4, Math.ceil(days / 7))), end = +t0 + DAY; for (let i = n - 1; i >= 0; i--) { const b = end - i * 7 * DAY, a = b - 7 * DAY; out.push({ a, b, label: new Date(a).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) }); } return out; }
  const n = Math.min(90, days); for (let i = n - 1; i >= 0; i--) { const a = +t0 - i * DAY; out.push({ a, b: a + DAY, label: i === 0 ? 'Today' : new Date(a).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) }); } return out;
}
const fill = (B, rows, val) => B.map(k => ({ label: k.label, value: rows.reduce((s, r) => s + (r.at >= k.a && r.at < k.b ? val(r) : 0), 0) }));
const pctCh = (a, b) => b ? Math.round((a - b) * 100 / b) : null;
const delta = d => d == null ? '' : h`<span class="hm-d ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}%</span>`;
// Pending actions: fixed rows (link prefix → counts from the attention centre), then anything else that waits
const PEND = [['Pending Student Verification', 'Payments sent — check the UTR and approve', '#/orders/verify', 'checkCircle', 'orders'], ['Unresolved Doubts', 'Students waiting for an answer', '#/doubts', 'msg', 'doubts'],
  ['Question Reports', 'Problems students found in questions', '#/reports', 'flag', 'reports'],
  ['Access Requests', 'New students waiting for an access code', '#/students/requests', 'userPlus', 'students'], ['Pending Test Reviews', 'Reviews to show or hide on the store', '#/reviews', 'star', 'reviews']];
const attN = L => { const n = (L || []).reduce((s, a) => s + (a.count || 0), 0); return n ? h`<span class="pill gold">${fmt.num(n)}</span>` : 'All clear'; };
const goPath = g => String(g || '').split('?')[0];
let PH = null, LAST = '', TRY = null;   // LAST: the page on top that was open, TRY: the attempts read last (kept 5 minutes), so coming back to Home neither jumps nor downloads again
// Phones in the light theme get their own order of things (owner, 27 Dec 2026): live tests in one slim bar, four numbers, what
// waits, then the rest. Computers and the dark theme keep the page as it was.
const MQ = matchMedia('(max-width:759px)'), phone = () => MQ.matches && document.documentElement.dataset.theme !== 'dark';

AX.mod({
  id: 'home', title: 'Command centre', short: 'Home', icon: 'home', group: '', order: 1, perm: 'any',
  async render(ctx) {
    const me = AX.session.me || {};
    const first = String(me.name || 'Owner').split(' ')[0];
    const V = { gm: 'new', s: 0, v: VIEWS.some(x => x[0] === AX.ls.get('hm_view', 'line')) ? AX.ls.get('hm_view', 'line') : 'line' };
    const setR = () => { if (phone()) { const n = nr(AX.ls.get('hm_grp', 'd')); V.g = n[0]; V.r = n[2]; } else { V.r = RANGES.some(x => x[0] === AX.ls.get('hm_rng', '30')) ? AX.ls.get('hm_rng', '30') : '30'; V.g = autoGran(V.r); } };
    V.op = AX.ls.get('hm_op', null) || {}; setR(); if (TRY && Date.now() - TRY.t < 3e5) { V.res = TRY.L; V.resMax = TRY.max; }
    const head = () => phone() ? ctx.head({ title: 'Home', actions: h`<i class="hm-hh"></i>` }) : ctx.head({ title: greet() + ', ' + first, bar: 'Home',
      lead: new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · Here’s what’s happening across Aspiron Education today.',
      actions: h`<div class="seg hm-rng" role="radiogroup" aria-label="Date range">${join(RANGES, ([v, l]) => h`<button type="button" data-act="rng" data-v="${v}" class="${V.r === v ? 'on' : ''}" role="radio" aria-checked="${V.r === v ? 'true' : 'false'}">${l}</button>`)}</div>
        <button class="btn hm-rf" data-act="refresh" data-busy="Refreshing…" aria-label="Refresh" data-tip="Refresh the numbers">${icon('refresh', 16)}</button>
        <span class="hm-qa">${AX.can('content', 'manage') ? h`<button class="btn" data-act="newTest">${icon('plus', 16)} New test</button>` : ''}${AX.can('store') ? h`<a class="btn pri" href="#/orders/verify">${icon('checkCircle', 16)} Verify payments</a>` : ''}</span>` });
    head();
    AX.set(ctx.el, phone() ? h`<div class="hm-sk" aria-busy="true"><i class="skel" style="width:210px;height:16px"></i><i class="skel" style="width:190px;height:48px"></i><i class="skel" style="width:150px;height:14px"></i><i class="skel" style="width:100%;height:190px"></i><i class="skel" style="width:100%;height:52px;border-radius:999px"></i></div>${UI.skeleton(4, 'kpi')}` : h`<div id="hm-live"></div>${UI.skeleton(6, 'kpi')}<div class="hm-g mt16"><div class="card">${UI.skeleton(5)}</div><div class="card">${UI.skeleton(5)}</div></div>`);

    const canStore = AX.can('store'), canRes = AX.can('results'), canStu = AX.can('students');
    const canPay = AX.can('payments') && AX.money;
    let o, a, cat, sto, pay, stu, doubts;
    const load = async (force) => {
      if (force) ['ov', 'activity'].forEach(k => AX.cache.drop(k));
      const dm = AX.mods.doubts && AX.allowed(AX.mods.doubts) ? AX.mods.doubts : null;
      const R = await Promise.all([
        AX.cache.get('ov', () => AX.api.call('cbt_admin2', 'overview'), 30000),
        AX.cache.get('activity', () => AX.api.call('cbt_admin3', 'activity'), 20000),
        AX.data.catalog(force),
        canStore ? AX.data.store(force) : Promise.resolve(null),
        canPay ? AX.data.payments(force) : Promise.resolve(null),
        canStu ? AX.data.students(force) : Promise.resolve(null),
        dm ? Promise.resolve().then(() => dm.attention()).catch(() => null) : Promise.resolve(null)
      ]);
      [o, a, cat, sto, pay, stu, doubts] = R;
      o = o && o.ok ? o : null; a = a && a.ok ? a : null;
      doubts = Array.isArray(doubts) ? doubts.reduce((s, x) => s + (x.count || 0), 0) : null;
    };
    await load(false);
    if (!ctx.alive()) return;
    const ms_ = ms;

    const calm = matchMedia('(prefers-reduced-motion:reduce)').matches; if (ctx.again) V.seen = V.rv = 1;
    const paint = part => {
      const an = !calm && (part === 'top' || !V.seen) ? 'an' : ''; V.seen = 1;
      const N = phone(); ctx.el.classList.toggle('hm-n', N);
      const now = Date.now(), R = +V.r, tB = N ? buckets(V.g, R) : null, from = N ? tB[0].a : now - R * DAY, prevFrom = N ? 2 * from - (new Date().setHours(0, 0, 0, 0) + DAY) : now - 2 * R * DAY;
      // the store answer holds the latest 300 orders; the phone page counts them all (V.all, read once, see loadAll)
      const short = N && sto && sto.ok && !V.all && (sto.orders || []).length >= 300;
      const orders = sto && sto.ok ? (N && V.all) || sto.orders || [] : [];
      const paid = orders.filter(x => x.status === 'paid');
      // all money received (approved orders + payments added by hand) by the day it was paid — same as the Payments page
      const money = pay && pay.ok ? AX.money.build(pay, []).rows().map(x => ({ at: x.at, amount: x.amount })) : paid.map(x => ({ at: ms_(x.paid_at || x.created_at), amount: Number(x.amount) || 0 }));
      const sumIn = (L, a0, b0, f) => L.reduce((s, r) => s + (r.at >= a0 && r.at < b0 ? f(r) : 0), 0);
      const rev = sumIn(money, from, now + 1, r => r.amount || 0), revPrev = sumIn(money, prevFrom, from, r => r.amount || 0);
      const students = stu && stu.ok ? (stu.students || []).filter(s => s.status !== 'pending') : null;
      const regs = students ? students.map(s => ({ at: ms_(s.created) })) : [];
      const t0 = new Date(); t0.setHours(0, 0, 0, 0);
      const oAt = x => ms_(x.created_at), todayO = orders.filter(x => oAt(x) >= +t0).length, yestO = orders.filter(x => oAt(x) >= +t0 - DAY && oAt(x) < +t0).length;
      const tests = (cat && cat.ok ? cat.tests : []) || [], series = (cat && cat.ok ? cat.series : []) || [];
      const liveNow = tests.filter(t => t.active && t.opens_at && ms_(t.opens_at) <= now && (!t.closes_at || ms_(t.closes_at) > now));
      const soon = tests.filter(t => t.active && t.opens_at && ms_(t.opens_at) > now).sort((x, y) => ms_(x.opens_at) - ms_(y.opens_at));
      const done = tests.filter(t => t.active && t.closes_at && ms_(t.closes_at) <= now);
      const resWait = tests.filter(t => t.result_at && ms_(t.result_at) > now && (!t.opens_at || ms_(t.opens_at) <= now));
      const RL = N ? nr(V.g)[3] : (RANGES.find(x => x[0] === V.r) || [0, ''])[1];

      // B — six KPIs (only those this user may see; no made-up numbers)
      const K = [];
      const kStu = () => {
      if (!N && (canStu || o)) { const tot = students ? students.length : o ? o.students : null, nw = students ? regs.filter(r => r.at >= from).length : null, nwP = students ? regs.filter(r => r.at >= prevFrom && r.at < from).length : null;
        K.push(UI.kpi({ hero: true, label: 'Total Students', value: tot == null ? '—' : fmt.num(tot), icon: 'users', go: canStu ? '#/students' : null, delta: nw != null ? pctCh(nw, nwP) : null, foot: nw != null ? '+' + fmt.num(nw) + ' new · ' + RL : '' })); }
      if (o) K.push(UI.kpi({ label: 'Active Students', value: fmt.num(o.active7), icon: 'activity', tone: 'info', go: canStu ? '#/students' : null, foot: 'last 7 days · ' + AX.fmt.pct(o.active7, o.students) + ' of all' }));
      };
      // phone: revenue is in the graph on top, doubts are in Needs your attention
      if (!N) kStu();
      if (!N && (canStore || canPay)) K.push(UI.kpi({ label: 'Total Revenue', value: fmt.inr(rev), icon: 'rupee', go: canPay ? '#/payments' : '#/store', delta: pctCh(rev, revPrev), foot: RL + (revPrev ? ' · vs previous' : '') }));
      if (!N && canStore) K.push(UI.kpi({ label: 'Today’s Orders', value: fmt.num(todayO), icon: 'cart', tone: 'vio', go: '#/orders/all', delta: yestO ? pctCh(todayO, yestO) : null, foot: yestO ? 'vs yesterday (' + yestO + ')' : 'none yesterday' }));
      if (!N && cat && cat.ok) K.push(UI.kpi({ label: 'Active Test Series', value: fmt.num(series.filter(s => s.active !== false).length), icon: 'layers', go: AX.can('content') ? '#/series' : null, foot: liveNow.length ? liveNow.length + ' test' + (liveNow.length > 1 ? 's' : '') + ' live now' : fmt.plural(tests.filter(t => t.active).length, 'test') }));
      if (!N && doubts != null) K.push(UI.kpi({ label: 'Pending Doubts', value: fmt.num(doubts), icon: 'msg', tone: doubts ? 'warn' : '', go: '#/doubts?f=open', foot: doubts ? 'waiting for an answer' : 'all answered' }));
      // C — revenue
      const revCard = () => { const B = buckets(V.g, R), D = fill(B, money, r => r.amount || 0);
        return h`<div class="hm-big"><b class="num">${fmt.inr(rev)}</b>${delta(pctCh(rev, revPrev))}<span class="mut sm">${RL}${revPrev ? ' · previous ' + fmt.inr(revPrev) : ''}</span></div>
          ${money.length ? UI.chart.line([{ name: 'Revenue', data: D }], { money: true, height: 230, label: 'Revenue over time' }) : UI.empty({ icon: 'rupee', title: 'No payments yet', text: 'Approved orders and payments you add show here.' })}`; };
      // D — student growth
      const grCard = () => { if (!students) return UI.empty({ tone: 'lock', icon: 'lock', title: 'Needs Students access' });
        const B = buckets(V.r === '7' ? 'd' : V.r === '365' ? 'm' : 'w', R), nw = fill(B, regs, () => 1); let tot = regs.filter(r => r.at < B[0].a).length;
        const cum = nw.map(d => ({ label: d.label, value: (tot += d.value) }));
        return h`<div class="hm-big"><b class="num">${fmt.num(nw.reduce((s, d) => s + d.value, 0))}</b><span class="mut sm">new registrations · ${RL}</span></div>
          ${UI.chart.line(V.gm === 'total' ? [{ name: 'Total students', data: cum }] : [{ name: 'New registrations', data: nw }], { height: 190, legend: true, label: 'Student growth' })}`; };
      // E — orders
      const inR = orders.filter(x => oAt(x) >= from), seg = x => x.status === 'paid' ? 'done' : x.status === 'rejected' ? 'rej' : 'pend';
      const ordCard = () => h`${N ? '' : h`<div class="hm-stats">${join([['Total', inR.length, ''], ['Completed', inR.filter(x => seg(x) === 'done').length, 'ok'], ['Pending', inR.filter(x => seg(x) === 'pend').length, 'warn'], ['Failed', inR.filter(x => seg(x) === 'rej').length, 'bad']], ([l, v, tn]) => h`<div><b class="num ${tn}">${fmt.num(v)}</b><span>${l}</span></div>`)}</div>`}
        <div class="list hm-ol">${orders.length ? join(orders.slice().sort((x, y) => oAt(y) - oAt(x)).slice(0, 5), x => h`<button type="button" class="li click" data-act="ord" data-code="${x.code}"><div class="grow"><div class="t ell">${x.name || 'Student'}</div><div class="s ell">${x.item_title || ''} · ${fmt.ago(oAt(x))}</div></div><b class="num sm">${fmt.inr(x.amount)}</b>${UI.pill(seg(x) === 'done' ? 'Paid' : seg(x) === 'rej' ? 'Failed' : oSeg(x) === 'verify' ? 'To verify' : 'Pending', seg(x) === 'done' ? 'ok' : seg(x) === 'rej' ? 'bad' : 'gold')}</button>`) : UI.empty({ icon: 'cart', title: 'No orders yet' })}</div>`;
      // F — examinations
      const testRow = (t, kind) => h`<a class="li click" href="#/tests" style="color:var(--tx);text-decoration:none" data-act="test" data-id="${t.id}">
        <span class="av sm" style="--c:${kind === 'live' ? '#10b981' : kind === 'res' ? '#d97706' : '#6366f1'}">${icon(kind === 'live' ? 'live' : kind === 'res' ? 'clock' : 'calendar', 15)}</span>
        <div class="grow"><div class="t ell">${t.title}</div><div class="s">${kind === 'live' ? 'Live now' + (t.closes_at ? ' · ends ' + fmt.time(t.closes_at) : '') : kind === 'res' ? 'Result & answer key ' + fmt.dt(t.result_at) : fmt.dt(t.opens_at)}</div></div>
        ${kind === 'live' ? h`<span class="pill ok"><span class="live-dot"></span> Live</span>` : kind === 'res' ? UI.pill('Result pending', 'gold') : UI.pill('Upcoming', 'info')}</a>`;
      const exCard = () => h`<div class="hm-stats">${join([['Upcoming', soon.length, 'info'], ['Live', liveNow.length, 'ok'], ['Completed', done.length, ''], N ? ['Test series', series.filter(x => x.active !== false).length, ''] : ['Attempts · 7d', o ? o.week : '—', '']], ([l, v, tn]) => h`<div><b class="num ${tn}">${typeof v === 'number' ? fmt.num(v) : v}</b><span>${l}</span></div>`)}</div>
        <div class="list">${(N ? 0 : liveNow.length) + soon.length + resWait.length ? h`${N ? '' : join(liveNow.slice(0, 3), t => testRow(t, 'live'))}${join(resWait.slice(0, N ? 2 : 3), t => testRow(t, 'res'))}${join(soon.slice(0, N ? 3 : 5), t => testRow(t, 'soon'))}` : UI.empty({ icon: 'calendar', title: 'Nothing scheduled', text: 'Scheduled and live tests show up here.' })}</div>`;
      // H — recent activity: student activity + orders and payments, newest first
      const actIcon = { result: 'trophy', start: 'play', request: 'userPlus', join: 'user', report: 'flag', order: 'cart', paid: 'checkCircle' };
      const actText = it => it.k === 'result' ? h`<b>${it.name}</b> finished <b>${it.title}</b> · ${it.score}/${it.max}${it.late ? ' (late)' : ''}`
        : it.k === 'start' ? h`<b>${it.name}</b> started <b>${it.title}</b>` : it.k === 'request' ? h`<b>${it.name}</b> asked for access`
        : it.k === 'join' ? h`New student registered: <b>${it.name}</b>` : it.k === 'report' ? h`<b>${it.name}</b> reported Q${it.q} in <b>${it.title}</b>`
        : it.k === 'order' ? h`New order: <b>${it.name}</b> · ${it.title} · ${fmt.inr(it.amount)}` : it.k === 'paid' ? h`Payment completed: <b>${it.name}</b> · ${fmt.inr(it.amount)}` : h`<b>${it.name || ''}</b> ${it.k}`;
      const feed = [...((a && a.items) || []).map(x => Object.assign({}, x, { at: ms_(x.at) })),
        ...orders.slice(0, 60).map(x => ({ k: 'order', name: x.name, title: x.item_title || '', amount: x.amount, at: oAt(x) })),
        ...paid.slice(0, 60).filter(x => x.paid_at).map(x => ({ k: 'paid', name: x.name, amount: x.amount, at: ms_(x.paid_at) }))].filter(x => x.at).sort((x, y) => y.at - x.at).slice(0, 10);
      const actCard = () => h`<div class="list">${feed.length ? join(N && !V.am ? feed.slice(0, 5) : feed, it => h`<div class="li"><span class="av sm" style="--c:${AX.u.hue(it.k)}">${icon(actIcon[it.k] || 'activity', 15)}</span><div class="grow sm">${actText(it)}</div><span class="xs mut" style="white-space:nowrap">${fmt.ago(it.at)}</span></div>`) : UI.empty({ icon: 'activity', title: 'Quiet for now' })}</div>${N && feed.length > 5 ? h`<button type="button" class="btn ghost block hm-more" data-act="am">${V.am ? 'Show less' : 'Show more'} ${icon(V.am ? 'chevU' : 'chevD', 14)}</button>` : ''}`;

      const card = (id, title, ic, body, extra, cls) => h`<section class="card hm-c ${cls || ''}" id="${id}"><div class="card-h">${icon(ic)}<h3>${title}</h3><span class="grow"></span>${extra || ''}</div><div class="hm-cb">${body}</div></section>`;
      const liveCard = t => h`<a class="card hm-lc" style="color:var(--tx)" href="${canRes ? '#/live/' + encodeURIComponent(t.id) : '#/tests'}" data-lc="${t.id}">
        <div class="hm-lser ell">${icon('layers', 13)} <span class="ell">${(series.find(y => y.id === t.series_id) || {}).title || 'Test'}</span></div>
        <div class="hm-lt"><span class="live-dot"></span><b class="ell" title="${t.title}">${t.title}</b></div>
        <div class="xs mut">${t.closes_at ? 'Ends ' + fmt.time(t.closes_at) : 'Open now'}${t.duration ? ' · ' + t.duration + ' min' : ''}</div>
        ${canRes ? h`<div class="hm-lnums"><span><b data-lcn="writing">–</b><em>Writing</em></span><span><b data-lcn="done">–</b><em>Submitted</em></span><span><b data-lcn="waiting">–</b><em>Not started</em></span></div><div class="hm-lbar"><i class="done" data-lcb="done"></i><i class="writing" data-lcb="writing"></i></div>` : ''}</a>`;
      const liveBox = liveNow.length ? h`<div class="hm-livebox"><div class="hm-lhead"><span class="live-dot"></span><b class="hm-ln">Live now</b><span class="mut sm hm-lc2">${fmt.plural(liveNow.length, 'test')}<span class="hm-lsr"> · ${fmt.plural(new Set(liveNow.map(t => t.series_id)).size, 'series', 'series')}</span></span><span class="grow"></span>${canRes ? h`<button class="btn xs ghost" data-act="lvref" title="Refresh the numbers" aria-label="Refresh the live numbers">${icon('refresh', 13)}</button><a class="btn xs ghost" href="#/live">Live monitor ${icon('chevR', 13)}</a>` : ''}</div><div class="hm-lg" data-c="${liveNow.length}">${join(liveNow.slice(0, 6), liveCard)}</div>${liveNow.length > 6 ? h`<div class="row center mt8"><a class="btn xs" href="#/live">+${liveNow.length - 6} more in Live monitor ${icon('chevR', 13)}</a></div>` : ''}</div>` : '';

      // the top: Revenue, Orders and Students side by side (swipe, the names or the arrows), one strip of dates and views under them
      // the number is the total of all time; the graph and the line under it are the days, weeks or months picked in the strip
      const T = [], cntO = (a0, b0) => orders.filter(x => oAt(x) >= a0 && oAt(x) < b0).length;
      const slideOf = (tab, cap, val, rows, f, o) => { const x = Object.assign({ tab, cap, val, f: v => fmt.num(v), ser: N ? series5(rows, f) : null }, o); if (!N) return x;
        x.head = g => ({ d: pctCh(x.ser.sum(g, 0, GN[g]), x.ser.sum(g, GN[g], 2 * GN[g])), sub: nr(g)[3] + ' ' + (tab === 'Students' ? '+' : '') + x.f(x.ser.sum(g, 0, GN[g])) }); x.data = x.ser[V.g].slice(0, GN[V.g]).map((p, k) => ({ label: x.ser[V.g].full(k), value: p.v })).reverse(); return x; };
      if (canStore || canPay) T.push(slideOf('Revenue', 'Total revenue', fmt.inr(money.reduce((t, r) => t + (r.amount || 0), 0)), money, r => r.amount || 0, { money: true, f: v => fmt.inr(v) }));
      if (canStore) T.push(slideOf('Orders', 'Total orders', short ? '…' : fmt.num(orders.length), orders.map(x => ({ at: oAt(x) })), () => 1, { wait: short }));
      if (students) T.push(slideOf('Students', 'Total students', fmt.num(students.length), regs, () => 1));
      // Tests: every submitted attempt. The list is read once, when this page is first opened (not with Home), so opening Home stays light
      const tries = V.res || [], noRes = canRes && !V.res;
      if (N && canRes) T.push(slideOf('Tests', V.resBad ? 'Test attempts, last 7 days' : 'Total test attempts', noRes ? '…' : fmt.num(tries.length) + (V.resMax ? '+' : ''), tries, r => r.n || 1, { wait: noRes, wtx: 'Counting all attempts' }));
      V.T = T; const GO = { Revenue: canPay ? '#/payments?seg=all' : '#/orders/done', Orders: '#/orders/all', Students: '#/students?s=all', Tests: '#/results' }; T.forEach(x => { x.go = x.tab === 'Revenue' && !canPay && !canStore ? '' : GO[x.tab]; });
      // the four cards under the strip belong to the open slide
      const day = d => +t0 - d * DAY, m0 = +new Date(t0.getFullYear(), t0.getMonth(), 1), m1 = +new Date(t0.getFullYear(), t0.getMonth() - 1, 1), amt = (a0, b0) => sumIn(money, a0, b0, r => r.amount || 0), end = now + 1;
      const kc = (label, value, ic, foot, go, o) => UI.kpi(Object.assign({ label, value, icon: ic, foot, go }, o));
      const D14 = Array(14).fill(0).map((_, i) => 13 - i), mini = f => h`<i class="hm-sp">${UI.chart.spark(D14.map(d => f(day(d), d ? day(d - 1) : end)), { w: 120, h: 40, color: 'currentColor', fill: 'none' })}</i>`, meter = (n, all) => h`<i class="hm-mt"><i style="width:${all ? Math.min(100, n * 100 / all) : 0}%"></i></i>`;
      const cards = { Revenue: () => { const go = GO.Revenue, n = money.filter(r => r.amount > 0); return [
          kc('Collected today', fmt.inr(amt(+t0, end)), 'rupee', h`yesterday ${fmt.inr(amt(day(1), +t0))}${mini(amt)}`, go, { hero: true }),
          kc('Last 7 days', fmt.inr(amt(day(6), end)), 'calendar', 'before that ' + fmt.inr(amt(day(13), day(6))), go),
          kc('This month', fmt.inr(amt(m0, end)), 'chart', 'last month ' + fmt.inr(amt(m1, m0)), go),
          kc('Average payment', fmt.inr(n.length ? Math.round(n.reduce((t, r) => t + r.amount, 0) / n.length) : 0), 'activity', fmt.num(n.length) + ' payments', go)]; },
        Orders: () => { const c = f => short ? '…' : fmt.num(orders.filter(f).length), pc = f => short || !orders.length ? '' : AX.fmt.pct(orders.filter(f).length, orders.length) + ' of all'; return [
          kc('Orders today', fmt.num(todayO), 'cart', h`yesterday ${fmt.num(yestO)}${mini(cntO)}`, '#/orders/all', { hero: true }),
          kc('Paid', c(x => oSeg(x) === 'done'), 'checkCircle', h`${pc(x => oSeg(x) === 'done')}${short ? '' : meter(orders.filter(x => oSeg(x) === 'done').length, orders.length)}`, '#/orders/done'),
          kc('To verify', c(x => oSeg(x) === 'verify'), 'clock', 'payment sent, check it', '#/orders/verify'),
          kc('Not paid yet', c(x => oSeg(x) === 'unpaid'), 'info', short ? '' : c(x => oSeg(x) === 'rej') + ' rejected', '#/orders/unpaid')]; },
        Students: () => { const nw = (a0, b0) => regs.filter(r => r.at >= a0 && r.at < b0).length, ask = stu.students.filter(x => x.status === 'pending').length; return [
          kc('New today', fmt.num(nw(+t0, end)), 'userPlus', h`yesterday ${fmt.num(nw(day(1), +t0))}${mini(nw)}`, '#/students?s=new', { hero: true }),
          kc('New this month', fmt.num(nw(m0, end)), 'calendar', 'last month ' + fmt.num(nw(m1, m0)), '#/students?s=month'),
          o ? kc('Active students', fmt.num(o.active7), 'activity', h`last 7 days · ${AX.fmt.pct(o.active7, o.students)}${meter(o.active7, o.students)}`, '#/students?s=active') : null,
          kc('Access requests', fmt.num(ask), 'users', ask ? 'waiting for a code' : 'none waiting', '#/students/requests')].filter(Boolean); },
        Tests: () => { const c = (a0, b0) => tries.reduce((t, r) => t + (r.at >= a0 && r.at < b0 ? r.n || 1 : 0), 0), P = tries.filter(r => r.p != null && r.at >= day(29)), nx = soon[0]; return [
          kc('Attempts today', noRes ? '…' : fmt.num(c(+t0, end)), 'fileText', noRes ? '' : h`yesterday ${fmt.num(c(day(1), +t0))}${mini(c)}`, '#/results', { hero: true }),
          kc('Live now', fmt.num(liveNow.length), 'live', a ? fmt.num(a.writing || 0) + ' writing now' : 'tests open', '#/live'),
          kc('Upcoming', fmt.num(soon.length), 'calendar', nx && nx.opens_at ? 'next ' + new Date(ms_(nx.opens_at)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + fmt.time(nx.opens_at) : 'nothing scheduled', AX.can('content') ? '#/tests?f=sched' : '#/live'),
          kc('Average score', noRes ? '…' : P.length ? Math.round(P.reduce((t, r) => t + r.p, 0) / P.length) + '%' : '—', 'target', 'last 30 days', '#/results')]; } };
      V.K = T.map(x => cards[x.tab]()); if (V.first == null) { V.first = 1; V.s = Math.max(0, T.findIndex(x => x.tab === LAST)); }
      const tNums = x => { const L = x.data.filter(d => d.value).reverse(), m = V.tn ? L.length : 6; return L.length ? h`<div class="hm-tn">${join(L.slice(0, m), d => h`<div><span>${d.label}</span><b class="num">${x.money ? fmt.inr(d.value) : fmt.num(d.value)}</b></div>`)}</div>${L.length > 6 ? h`<button type="button" class="btn ghost block hm-more" data-act="tn">${V.tn ? 'Show less' : 'Show all ' + L.length} ${icon(V.tn ? 'chevU' : 'chevD', 14)}</button>` : ''}` : h`<p class="hm-t0">Nothing in this time</p>`; };
      const tBody = x => x.wait ? h`<div data-later>${UI.skeleton(3)}</div>` : V.v === 'num' ? tNums(x) : h`<div class="hm-z"></div>`;
      const fs = v => Math.min(50, Math.floor((innerWidth - 112) / (String(v).length * .53)));
      V.s = Math.min(V.s, Math.max(0, T.length - 1)); V.n = T.length;
      const slides = () => h`${join(T, x => h`<div class="hm-sl" data-t="${x.tab}"><div class="hm-si"><a class="hm-go" href="${x.go}" draggable="false" aria-label="${x.cap}: ${x.val}. Open the full page"><span class="c">${x.cap}</span><b class="v num" style="font-size:${fs(x.val)}px">${x.val}</b></a><span class="s">${x.wait ? (x.wtx || 'Counting all orders') : h`${delta(x.head(V.g).d)}${x.head(V.g).sub}`}</span><div class="hm-tg ${an}">${tBody(x)}</div></div></div>`)}`;
      const top3 = () => T.length ? h`<section class="hm-top ${an}" aria-label="Revenue, orders and students">
        ${T.length > 1 ? h`<div class="hm-tt" role="tablist">${join(T, (x, i) => h`<button type="button" role="tab" data-act="tsl" data-i="${i}" class="${i === V.s ? 'on' : ''}" aria-selected="${i === V.s ? 'true' : 'false'}">${x.tab}</button>`)}<em class="hm-ul"></em></div>` : ''}
        <div class="hm-tw">${T.length > 1 ? h`<button type="button" class="hm-ta l" data-act="tmv" data-d="-1" aria-label="Previous">${icon('chevL', 20)}</button><button type="button" class="hm-ta r" data-act="tmv" data-d="1" aria-label="Next">${icon('chevR', 20)}</button>` : ''}
        <div class="hm-car" id="hm-car">${slides()}</div></div>
        <p class="hm-hint" aria-live="polite">${V.v === 'num' || AX.ls.get('hm_zm', 0) ? '' : 'Two fingers: zoom · Hold: read a day'}</p>
        <div class="hm-tr"><span role="radiogroup" aria-label="Group by">${join(NR, ([g, l]) => h`<button type="button" role="radio" data-act="trg" data-v="${g}" class="${V.g === g ? 'on' : ''}" aria-checked="${V.g === g ? 'true' : 'false'}">${l}</button>`)}<em class="hm-pl"></em></span><i></i><span role="radiogroup" aria-label="Show as">${join(VIEWS, ([v, l, ic]) => h`<button type="button" role="radio" data-act="tvw" data-v="${v}" class="ic ${V.v === v ? 'on' : ''}" aria-checked="${V.v === v ? 'true' : 'false'}" aria-label="${l}" title="${l}">${icon(ic, 18)}</button>`)}<em class="hm-pl ic2"></em></span></div></section>` : '';
      // A — live: one slim bar. The tests open under it on a tap (one test: open from the start), so the page never starts with a wall of cards
      const liveRow = t => h`<a class="hm-lr" href="${canRes ? '#/live/' + encodeURIComponent(t.id) : '#/tests'}" data-lc="${t.id}">
        <span class="grow"><b class="ell" title="${t.title}">${t.title}</b><small class="ell">${(series.find(y => y.id === t.series_id) || {}).title || 'Test'}${t.closes_at ? ' · ends ' + fmt.time(t.closes_at) : ''}</small></span>
        ${canRes ? h`<span class="hm-nn"><b data-lcn="writing">–</b><small>writing</small></span><span class="hm-nn"><b data-lcn="done">–</b><small>done</small></span><span class="hm-nn hm-lw"><b data-lcn="waiting">–</b><small>not started</small></span>` : ''}${icon('chevR', 15)}</a>`;
      const lOpen = V.lo == null ? liveNow.length === 1 : V.lo;
      const nums = a ? h`<span class="hm-lx"><b>${fmt.num(a.writing || 0)}</b> writing <i>·</i> <b>${fmt.num(a.online || 0)}</b> online</span>` : '';
      const liveBar = () => liveNow.length ? h`<section class="card hm-live ${lOpen ? 'on' : ''}"><button type="button" class="hm-lb" data-act="lvo" aria-expanded="${lOpen ? 'true' : 'false'}"><span class="live-dot"></span><b>${fmt.plural(liveNow.length, 'test')} live</b>${nums}<span class="grow"></span>${icon('chevD', 17)}</button>
        ${lOpen ? h`<div class="hm-ll">${join(liveNow.slice(0, 6), liveRow)}</div>${canRes ? h`<div class="hm-lf"><button class="btn sm ghost" data-act="lvref">${icon('refresh', 14)} Refresh</button><a class="btn sm ghost" href="#/live">Live monitor${liveNow.length > 6 ? ' · all ' + liveNow.length : ''} ${icon('chevR', 14)}</a></div>` : ''}` : ''}</section>`
        : a ? h`<section class="card hm-live"><${raw(canRes ? 'a href="#/live"' : 'div')} class="hm-lb"><span class="hm-off"></span><b>No live test</b>${nums}<span class="grow"></span>${canRes ? icon('chevR', 17) : ''}</${raw(canRes ? 'a' : 'div')}></section>` : '';

      const topCard = (card_ = card) => o && (o.top || []).length ? card_('hm-top', 'Most attempted tests', 'trophy', h`<div class="list">${join(o.top.slice(0, 5), (t, i) => h`<div class="li ${canRes ? 'click' : ''}" data-act="ana" data-id="${t.id}"><span class="av sm" style="--c:${['#6366f1', '#94a3b8', '#b45309', '#14b8a6', '#8b5cf6'][i]}">${i + 1}</span><div class="grow"><div class="t ell">${t.title}</div><div class="s">${fmt.num(t.students)} students · ${fmt.num(t.attempts)} attempts</div></div><div style="width:90px"><div class="bar-meter"><i style="width:${Math.round(t.avg_pct || 0)}%"></i></div><div class="xs mut mt4" style="text-align:right">${t.avg_pct == null ? '—' : Math.round(t.avg_pct) + '% avg'}</div></div></div>`)}</div>`) : '';
      const att7 = (card_ = card) => o ? card_('hm-att7', 'Test attempts · last 7 days', 'bars', h`<div class="day-read" id="hm-ar"><span class="mut sm">${(o.days || []).length ? o.days[o.days.length - 1].d : ''}</span><b>${fmt.num(((o.days || [])[(o.days || []).length - 1] || {}).n || 0)}</b><span class="mut sm">attempts · tap a day</span></div>${UI.chart.bars((o.days || []).map(d => ({ label: d.d, value: d.n })), { pick: true, sel: (o.days || []).length - 1, label: 'Attempts per day' })}`, h`<b class="num">${fmt.num((o.days || []).reduce((s, d) => s + (d.n || 0), 0))}</b>`) : '';
      // what follows belongs to the open page: payments under Revenue, orders under Orders … What waits and the recent activity are on every page.
      // A block whose page this user does not have stays on all pages, so nothing gets lost
      // every part is a drawer: closed it is one line with its main number, a tap on the line or its arrow opens it. The phone remembers which ones are open
      const fold = (id, title, ic, body, extra, sum) => { const on = !!V.op[id]; return h`<section class="card hm-c hm-f ${on ? 'on' : ''}" id="${id}"><div class="card-h" data-act="fold">${icon(ic)}<h3>${title}</h3><span class="grow"></span><span class="hm-fs">${sum || ''}</span><span class="hm-fx">${extra || ''}</span><button type="button" class="hm-fb" data-act="fold" aria-expanded="${on ? 'true' : 'false'}" aria-controls="${id}-b" aria-label="${title}">${icon('chevD', 18)}</button></div><div class="hm-fw" id="${id}-b"><div class="hm-cb">${body}</div></div></section>`; };
      const low = tab => {
        const all = (go, t) => h`<a class="btn xs ghost" href="${go}">${t || 'View all'} ${icon('chevR', 13)}</a>`, m30 = day(29), has = t => T.some(x => x.tab === t), rank = (L, fm) => { const G = new Map(); L.forEach(([k, v]) => { const g = G.get(k) || { k, v: 0, n: 0 }; g.v += v; g.n++; G.set(k, g); }); const A = [...G.values()].sort((x, y) => y.v - x.v).slice(0, 5), mx = A.length ? A[0].v : 1; return h`<div class="list">${join(A, g => h`<div class="li hm-rk"><div class="grow"><div class="t ell">${g.k}</div><i><b style="width:${Math.max(3, g.v * 100 / (mx || 1))}%"></b></i></div><b class="num sm">${fm(g)}</b></div>`)}</div>`; };
        const none = (ic, t) => UI.empty({ icon: ic, title: t }), B = [];
        if (tab === 'Revenue') { const P = pay && pay.ok ? AX.money.build(pay, (stu && stu.ok && stu.students) || []).rows().filter(x => x.amount > 0) : paid.map(x => ({ k: 'store', code: x.code, name: x.name || 'Buyer', what: x.item_title || '', amount: Number(x.amount) || 0, at: ms_(x.paid_at || x.created_at) })).sort((x, y) => y.at - x.at);
          const S30 = P.filter(x => x.at >= m30).map(x => [x.k === 'store' ? x.what || 'Store order' : 'Added by hand', x.amount]);
          B.push(fold('hm-pay', 'Latest payments', 'rupee', h`<div class="list hm-ol">${P.length ? join(P.slice(0, 5), x => h`<button type="button" class="li click" data-act="pay" data-code="${x.code || ''}" data-sid="${x.sid || ''}"><div class="grow"><div class="t ell">${x.name}</div><div class="s ell">${x.k === 'store' ? x.what : 'Added by hand · ' + x.what} · ${x.k === 'store' ? fmt.ago(x.at) : fmt.day(x.at)}</div></div><b class="num sm">${fmt.inr(x.amount)}</b></button>`) : none('rupee', 'No payments yet')}</div>`, x0(tab, all), P.length ? h`<b>${fmt.inr(amt(+t0, end))}</b> today` : ''));
          if (S30.length) B.push(fold('hm-earn', 'Income by series', 'chart', rank(S30, g => fmt.inr(g.v)), h`<span class="mut sm hm-30">30 days</span>`, '30 days')); }
        if (tab === 'Orders') { B.push(fold('hm-ord', 'Latest orders', 'cart', ordCard(), x0(tab, all), h`<b>${fmt.num(todayO)}</b> today`));
          const S30 = orders.filter(x => oAt(x) >= m30).map(x => [x.item_title || 'Store order', 1]); if (!short && S30.length) B.push(fold('hm-sold', 'Most ordered', 'layers', rank(S30, g => fmt.num(g.v)), h`<span class="mut sm hm-30">30 days</span>`, '30 days')); }
        if (tab === 'Students') { const L = f => students.filter(x => x[f]).sort((x, y) => ms_(y[f]) - ms_(x[f])).slice(0, 5), row = (x, f, w) => h`<button type="button" class="li click" data-act="stu" data-id="${x.id}">${UI.avatar(x.name || 'Student', x.mobile || x.id, 'sm')}<div class="grow"><div class="t ell">${x.name || 'Student'}</div><div class="s ell">${w} ${fmt.ago(ms_(x[f]))}</div></div>${icon('chevR', 16)}</button>`, N1 = L('created'), S1 = L('last_seen');
          B.push(fold('hm-new', 'Newest students', 'userPlus', h`<div class="list hm-ol">${N1.length ? join(N1, x => row(x, 'created', 'Joined')) : none('users', 'No students yet')}</div>`, x0(tab, all), h`<b>${fmt.num(regs.filter(q => q.at >= +t0).length)}</b> today`));
          if (S1.length) B.push(fold('hm-seen', 'Last online', 'activity', h`<div class="list hm-ol">${join(S1, x => row(x, 'last_seen', 'Seen'))}</div>`, all('#/students?s=today', 'Today'))); }
        const pend = fold('hm-pend', 'Needs your attention', 'bell', h`<div class="list" id="hm-att">${pendHtml(AX.getAttention ? AX.getAttention() : [], N, tab)}</div>`, h`<button class="btn xs ghost" data-act="ref" aria-label="Refresh">${icon('refresh', 13)}</button>`, h`<span id="hm-an">${attN(AX.getAttention ? AX.getAttention() : [])}</span>`), tst = tab === 'Tests' || !has('Tests');
        return h`${tst ? liveBar() : ''}${pend}${B}${tst && cat && cat.ok ? fold('hm-ex', 'Examinations', 'calendar', exCard(), AX.can('content') ? all('#/tests', 'All tests') : '', soon.length ? h`<b>${fmt.num(soon.length)}</b> upcoming` : '') : ''}${tst ? topCard(fold) : ''}${tst && !canRes ? att7(fold) : ''}${a || orders.length ? fold('hm-act', 'Recent activity', 'activity', actCard(), '', feed.length ? fmt.ago(feed[0].at) : '') : ''}`; };
      const x0 = (tab, all) => { const x = T.find(y => y.tab === tab); return x && x.go ? all(x.go) : ''; };
      V.low = low;
      // another grouping or view: only the graph is drawn again, the strip glides
      const car = document.getElementById('hm-car');
      if (part === 'top' && N && car) { AX.set(car, slides()); deal(); strip(); dress('draw'); move(); return; }
      AX.set(ctx.el, h`
        ${N ? h`${top3()}${T.length ? h`<div class="kpis hm-k ${an}" id="hm-kc" aria-live="polite">${V.K[V.s]}</div>` : ''}<div class="hm-g" id="hm-low">${low(T.length ? T[V.s].tab : '')}</div>` : h`${a ? h`<div class="hm-strip"><span class="hm-sc"><span class="live-dot"></span><b>${fmt.num(a.writing || 0)}</b><span class="mut sm">writing a test now</span></span><span class="hm-sc"><b>${fmt.num(a.online || 0)}</b><span class="mut sm">online in the last 10 min</span></span>${canRes && !liveNow.length ? h`<a class="btn xs ghost" href="#/live">${icon('live', 14)} Live monitor</a>` : ''}</div>` : ''}
        ${liveBox}`}
        ${K.length ? h`<div class="kpis hm-k">${K}</div>` : ''}
        ${N ? '' : h`<div class="hm-g mt16">
          <div class="hm-col">
          ${!N && (canStore || canPay) ? card('hm-rev', 'Revenue', 'chart', revCard(), h`<div class="seg sm" role="radiogroup" aria-label="Group by">${join(GRAN, ([v, l]) => h`<button type="button" data-act="gran" data-v="${v}" class="${V.g === v ? 'on' : ''}" role="radio" aria-checked="${V.g === v ? 'true' : 'false'}">${l}</button>`)}</div>`, 'hm-revc') : ''}
            <div class="hm-pair">
          ${!N && canStu ? card('hm-gr', 'Student growth', 'users', grCard(), h`<div class="seg sm">${join([['new', 'New'], ['total', 'Total']], ([v, l]) => h`<button type="button" data-act="gm" data-v="${v}" class="${V.gm === v ? 'on' : ''}">${l}</button>`)}</div>`) : ''}
          ${canStore ? card('hm-ord', N ? 'Latest orders' : 'Orders overview', 'cart', ordCard(), h`<a class="btn xs ghost" href="#/orders/all">View all ${icon('chevR', 13)}</a>`) : ''}
            </div>
          ${a || orders.length ? card('hm-act', 'Recent activity', 'activity', actCard(), '') : ''}
          ${topCard()}
          ${att7()}
          </div>
          <div class="hm-col">
          ${card('hm-pend', N ? 'Needs your attention' : 'Pending actions', 'bell', h`<div class="list" id="hm-att">${pendHtml(AX.getAttention ? AX.getAttention() : [], N)}</div>`, h`<button class="btn xs ghost" data-act="ref" aria-label="Refresh">${icon('refresh', 13)}</button>`)}
          ${cat && cat.ok ? card('hm-ex', 'Examinations', 'calendar', exCard(), AX.can('content') ? h`<a class="btn xs ghost" href="#/tests">All tests ${icon('chevR', 13)}</a>` : '') : ''}
          </div>
        </div>`}
        ${!o && !a && !K.length && !T.length ? h`<div class="card mt16">${UI.empty({ icon: 'lock', tone: 'lock', title: 'Welcome', text: 'Your access is limited. Use the menu to open the parts you can work on.' })}</div>` : ''}`);
      loadLive(false, liveNow);
      if (N) { wireTop(an); reveal(); if (short) loadAll(); }
    };
    const mark = () => { const i = V.s; ctx.el.querySelectorAll('.hm-tt button').forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-selected', j === i ? 'true' : 'false'); }); ctx.el.querySelectorAll('.hm-ta').forEach(b => { b.disabled = V.n > 2 ? false : b.dataset.d < 0 ? i <= 0 : i >= V.n - 1; }); };
    const strip = () => ctx.el.querySelectorAll('.hm-tr span').forEach((sp, k) => { const L = [...sp.querySelectorAll('button')], i = L.findIndex(b => b.dataset.v === (k ? V.v : V.g)); L.forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-checked', j === i ? 'true' : 'false'); }); sp.querySelector('.hm-pl').style.transform = 'translateX(' + i * 100 + '%)'; });
    // while a finger moves the pages: the line under the names goes along, the page that leaves fades and shrinks a little
    const AC = { Revenue: '#6B52C9', Orders: '#2F67D1', Students: '#12805C', Tests: '#BF5510' }, tabs = () => [...ctx.el.querySelectorAll('.hm-sl')].map(x => AC[x.dataset.t]);
    // the pages go round: the open one always has one neighbour on each side (three pages or more). DOM order stays, only the places change:
    // V.ord[place] = page. Once a swipe has come to rest the places are dealt again around the open page, which nobody sees
    const ring = () => V.n > 2, seat = () => V.ord.indexOf(V.s), deal = () => { const c = document.getElementById('hm-car'), n = V.n; if (!c) return; V.ord = Array.from({ length: n }, (_, k) => ring() ? (V.s - 1 + k + n) % n : k); c.style.scrollSnapType = 'none'; [...c.children].forEach((x, i) => { x.style.order = V.ord.indexOf(i); }); c.scrollLeft = seat() * c.clientWidth; void c.offsetWidth; c.style.scrollSnapType = ''; void c.offsetWidth; };
    const rest = () => { clearTimeout(V.rt); V.rt = setTimeout(() => { const c = document.getElementById('hm-car'); if (!c || !ring()) return; if (V.tch || V.pinch || V.H) return rest(); if (Math.abs(c.scrollLeft - seat() * c.clientWidth) > 1.5) return; if (seat() !== 1) { deal(); move(); } }, 90); };
    const move = () => { const c = document.getElementById('hm-car'); if (!c) return; const p = c.scrollLeft / Math.max(1, c.clientWidth), B = [...ctx.el.querySelectorAll('.hm-tt button')], u = ctx.el.querySelector('.hm-ul'), a = Math.max(0, Math.floor(p)), C0 = tabs(), C = (V.ord || []).map(i => C0[i]), top = ctx.el.querySelector('.hm-top');
      // the names are a wheel: the open one stands large in the middle, one waits on each side at the same distance, small and faint. A fourth is behind and comes round
      const O = V.ord || [], at = i => O.indexOf(i) - p, sd = c.clientWidth * .33;
      B.forEach((b, i) => { const o = at(i), d = Math.abs(o), k = Math.min(1, d), h = Math.max(0, Math.min(1, d - 1)); b.style.transform = 'translateX(calc(-50% + ' + (Math.sign(o) * (k + h * .45) * sd).toFixed(1) + 'px)) scale(' + (1 - k * .32 - h * .2).toFixed(3) + ')'; b.style.opacity = ((1 - k * .55) * (1 - Math.min(1, h * 1.6))).toFixed(3); b.style.pointerEvents = h > .6 ? 'none' : ''; });
      if (u) u.style.transform = 'translateX(-50%) scaleX(' + (1 - Math.sin(Math.PI * (p - a)) * .7) + ')';
      // each page has its own colour; it blends into the next one under the finger
      if (top && C[a]) top.style.setProperty('--ac', p - a > .002 && C[a + 1] ? 'color-mix(in oklab,' + C[a + 1] + ' ' + Math.round((p - a) * 100) + '%,' + C[a] + ')' : C[a]);
      if (V.T) V.T.forEach((x, i) => { if (x.tab === 'Tests' && x.wait && Math.abs(at(i)) < .92) loadRes(); });
      if (!calm) [...c.children].forEach((sl, i) => { const x = sl.firstElementChild, o = at(i), d = Math.min(1, Math.abs(o)); x.style.opacity = 1 - d * .75; x.style.transform = 'scale(' + (1 - d * .07) + ')'; x.querySelector('.v').style.transform = d ? 'translateX(' + (o * 24).toFixed(1) + 'px)' : '';
        if (d < .92 && V.fresh && V.fresh[i]) { const f = V.fresh[i]; V.fresh[i] = 0; draw(chart(i)); if (f > 1) roll(sl.querySelector('.v')); } }); };
    // the graph. V.z = what is in view: sp days wide, ending `off` days ago. Two fingers zoom and move it; the grouping follows (days, weeks, months, years)
    const HH = 214, PL = 42, PT = 14, BS = HH - 28, NS = 'http://www.w3.org/2000/svg', ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const nice = m => { const q = Math.max(1, m / 4), g = Math.pow(10, Math.floor(Math.log10(q))), f = q / g; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 && g >= 10 ? 2.5 : f <= 5 ? 5 : 10) * g * 4; };
    const short$ = (v, rs) => { const c = (d, u) => +(v / d).toFixed(v / d < 10 ? 2 : 1) + u; return (rs ? '₹' : '') + (v >= 1e7 ? c(1e7, 'Cr') : v >= 1e5 ? c(1e5, 'L') : v >= 1e3 ? c(1e3, 'k') : Math.round(v)); };
    const chart = i => (V.C || [])[i], PR = () => 16 + 6 * (V.bf || 0);
    const render = (c, now) => { const Z = V.z, W = c.W, PW = W - PL - PR(), xr = PL + PW, sp = Z.sp, off = Z.off, S = c.x.ser, X = a => xr - (a - off) / sp * PW;
      if (c.g !== V.zg) { c.g0 = c.g || V.zg; c.g = V.zg; c.mix = now ? 1 : 0; }
      const g = c.g, L = GL[g], A = S[g], k0 = Math.max(0, Math.ceil(off / L - .02)), k1 = Math.min(A.length - 1, Math.floor((off + sp) / L + .02)); let mx = 0; for (let k = k0; k <= k1; k++) mx = Math.max(mx, A[k].v); if (k1 < k0) mx = S.at(g, off / L);
      c.to = nice(mx); if (now || !c.ym) c.ym = c.to; const Yv = v => BS - v * (BS - PT) / c.ym, e = ease(c.mix), bf = V.bf || 0;
      let gr = '', b = '', xl = '', pt = ''; for (let f = 0; f <= 4; f++) { const v = c.to * f / 4, y = Yv(v); if (y < PT - 8) continue; gr += '<line x1="' + PL + '" x2="' + xr + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"' + (f ? '' : ' class="b"') + '/><text x="' + (PL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + (f ? short$(v, c.x.money) : '0') + '</text>'; }
      const slot = L / sp * PW, step = Math.max(1, Math.ceil((g === 'y' ? 44 : 56) / slot)); for (let k = k0; k <= k1; k++) { const x = X(k * L); if (k % step === 0 && x > PL - 6 && (!k || off > .5 * L || x < xr - 66)) xl += '<text x="' + Math.min(x, W - 2).toFixed(1) + '" y="' + (HH - 6) + '" text-anchor="' + (x > W - 34 ? 'end' : 'middle') + '">' + A.lab(k) + '</text>'; if (slot > 20 && !bf && A[k].v) pt += '<circle cx="' + x.toFixed(1) + '" cy="' + Yv(A[k].v).toFixed(1) + '" r="2.6"/>'; }
      if (bf) { const w = Math.min(24, slot * .66); for (let k = Math.max(0, k0 - 1); k <= k1 + 1 && k < A.length; k++) { const x = X(k * L); if (x < PL + w / 2 - 1 || x > W) continue; const hh = Math.max(A[k].v ? 3 : 2, (BS - Yv(A[k].v)) * bf * c.in * (c.mix < 1 ? e : 1)); b += '<rect x="' + (x - w / 2).toFixed(1) + '" y="' + (BS - hh).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="' + Math.min(6, w / 3, hh / 2).toFixed(1) + '"' + (A[k].v ? '' : ' class="z"') + '/>'; } }
      let d = ''; const old = c.mix < 1; for (let x = PL; ; x += 2) { if (x > xr) x = xr; const a = off + (xr - x) / PW * sp, v = S.at(g, a / L), u = old ? S.at(c.g0, a / GL[c.g0]) * (1 - e) + v * e : v; d += (d ? 'L' : 'M') + x.toFixed(1) + ' ' + Math.max(PT - 12, Yv(u)).toFixed(1); if (x >= xr) break; }
      c.gr.innerHTML = gr; c.xl.innerHTML = xl; c.pt.innerHTML = pt; c.ba.innerHTML = b; c.ln.setAttribute('d', d); c.ar.setAttribute('d', d + 'L' + xr + ' ' + BS + 'L' + PL + ' ' + BS + 'Z'); c.li.style.opacity = 1 - bf; c.pt.style.opacity = Math.max(0, e * 3 - 2);
      const end = off < sp * .02 ? 1 - bf : 0; c.dot.style.opacity = end; if (end) { const y = Yv(old ? S.at(c.g0, off / GL[c.g0]) * (1 - e) + A[0].v * e : A[0].v); c.dot.setAttribute('transform', 'translate(' + X(off < .02 ? off : 0).toFixed(1) + ' ' + y.toFixed(1) + ')'); }
    };
    // the line of words under the total: what is in view now
    const words = c => { const Z = V.z, g = V.zg, el = c.sl.querySelector('.s'); if (V.H) return; if (Z.preset) { const q = c.x.head(V.g); AX.set(el, h`${delta(q.d)}${q.sub}`); return; } const L = GL[g], a = Math.max(0, Math.ceil(Z.off / L - .02)), b = Math.min(c.x.ser[g].length - 1, Math.floor((Z.off + Z.sp) / L + .02)), lab = k => c.x.ser[g].full(k).split(' – '); el.textContent = lab(b)[0] + ' – ' + lab(a).pop() + ' · ' + c.x.f(c.x.ser.sum(g, a, b + 1)); };
    const say = t => { const e = ctx.el.querySelector('.hm-hint'); if (!e) return; if (t) e.textContent = t; e.classList.toggle('on', !!t); if (!t) e.textContent = ''; };
    const regroup = () => { const g = gOf(V.z.sp); if (g === V.zg) return; V.zg = g; if (V.z.preset) return; V.g = g; AX.ls.set('hm_grp', g); strip(); if (V.pinch && navigator.vibrate) try { navigator.vibrate(8); } catch (e) {} };
    // one loop moves everything on the open page: zoom, scale, shape; the hidden pages are redrawn once at the end
    const kick = () => { if (V.run) return; V.run = 1; let t0 = performance.now(); const step = () => { const c = chart(V.s); if (!c || !c.svg.isConnected || !ctx.alive()) { V.run = 0; return; } const t = performance.now(), dt = Math.min(60, t - t0); t0 = t; let go = false;
        if (V.zt) { const q = V.zt, k = Math.min(1, (t - q.t) / 520), e = ease(k); V.z.sp = Math.exp(Math.log(q.sp) + (Math.log(q.sp1) - Math.log(q.sp)) * e); V.z.off = q.off * (1 - e); if (k < 1) go = true; else V.zt = null; regroup(); }
        if (V.bf !== V.bt) { V.bf += Math.sign(V.bt - V.bf) * dt / 320; if (Math.abs(V.bt - V.bf) < dt / 320) V.bf = V.bt; go = true; }
        if (c.in < 1) { c.in = Math.min(1, c.in + dt / 500); go = true; } if (c.g === V.zg && c.mix < 1) { c.mix = Math.min(1, c.mix + dt / 380); go = true; } if (c.g !== V.zg) go = true;
        if (Math.abs(c.ym - c.to) > c.to * .002) { c.ym += (c.to - c.ym) * (1 - Math.exp(-dt / 85)); go = true; } else c.ym = c.to;
        render(c); words(c); if (Math.abs(c.ym - c.to) > c.to * .002) go = true;
        if (go || V.pinch) requestAnimationFrame(step); else { V.run = 0; V.C.forEach((o, i) => { if (o && i !== V.s) { o.in = 1; render(o, true); words(o); } }); } }; requestAnimationFrame(step); };
    const still = () => { V.zt = null; V.bf = V.bt; regroup(); (V.C || []).forEach(o => { if (o) { o.in = 1; render(o, true); words(o); } }); };
    const zoomTo = g => { V.z.preset = 1; if (calm) { V.z.sp = spanOf(g); V.z.off = 0; return still(); } V.zt = { t: performance.now(), sp: V.z.sp, sp1: spanOf(g), off: V.z.off }; kick(); };
    const draw = c => { if (!c || calm) return; if (V.bt) { c.in = 0; render(c, true); return kick(); } const L = c.ln.getTotalLength();
      c.ln.animate([{ strokeDasharray: L + ' ' + L, strokeDashoffset: L }, { strokeDasharray: L + ' ' + L, strokeDashoffset: 0 }], { duration: 1150, easing: 'cubic-bezier(.45,.05,.15,1)' });
      c.ar.animate([{ opacity: 0 }, { opacity: 0, offset: .35 }, { opacity: 1 }], { duration: 1400, easing: 'ease-out' }); [c.dot.firstChild.parentNode, c.pt].forEach(x => x.animate([{ opacity: 0 }, { opacity: 0, offset: .85 }, { opacity: 1 }], { duration: 1250 })); };
    const dress = how => { if (!V.z) V.z = { sp: spanOf(V.g), off: 0, preset: 1 }; if (V.z.preset && !V.zt) { V.z.sp = spanOf(V.g); V.z.off = 0; } V.zg = gOf(V.z.sp); V.bt = V.v === 'bars' ? 1 : 0; V.bf = V.bt;
      V.C = [...ctx.el.querySelectorAll('.hm-sl')].map((sl, i) => { const box = sl.querySelector('.hm-z'); if (!box) return null; const W = Math.max(280, box.clientWidth), id = 'hz' + i, svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'hm-gz'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + HH); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', V.T[i].cap);
        svg.innerHTML = '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--pri)" stop-opacity=".24"/><stop offset="1" stop-color="var(--pri)" stop-opacity="0"/></linearGradient><linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--pri)"/><stop offset="1" stop-color="var(--pri)" stop-opacity=".5"/></linearGradient></defs><rect width="' + W + '" height="' + HH + '" fill="transparent"/><g class="gr"></g><g class="ba" fill="url(#' + id + 'b)"></g><g class="li"><path class="ar" fill="url(#' + id + ')"/><path class="ln"/></g><g class="pp"></g><g class="xl"></g><g class="hm-dot"><circle class="r" r="5"/><circle class="c" r="4.5"/></g>';
        box.replaceChildren(svg); const q = k => svg.querySelector('.' + k), c = { sl, svg, W, x: V.T[i], in: 1, mix: 1, gr: q('gr'), ba: q('ba'), li: q('li'), ar: q('ar'), ln: q('ln'), pt: q('pp'), xl: q('xl'), dot: q('hm-dot') }; render(c, true); words(c); return c; });
      V.fresh = V.C.map(() => calm ? 0 : how === 'open' ? 2 : how === 'draw' ? 1 : 0); };
    // fingers on the graph. Two: zoom. One, held: the big number becomes that day's and follows the finger. A tap shows it for a moment
    const hold = () => { const car = document.getElementById('hm-car'); if (!car) return; let tm = 0, tt = 0, x0 = 0, y0 = 0, P = null;
      const on = t => { const g = t && t.closest && t.closest('.hm-gz'); return g ? (V.C || []).find(c => c && c.svg === g) : null; };
      const at = x => { const H = V.H, c = H.c, r = c.svg.getBoundingClientRect(), PW = c.W - PL - PR(), xr = PL + PW, px = (x - r.left) * c.W / r.width, L = GL[c.g], A = c.x.ser[c.g], Z = V.z, k = clamp(Math.round((Z.off + (xr - px) / PW * Z.sp) / L), Math.ceil(Z.off / L - .02), Math.min(A.length - 1, Math.floor((Z.off + Z.sp) / L + .02))); if (k === H.k) return; H.k = k;
        const X = (xr - (k * L - Z.off) / Z.sp * PW).toFixed(1), y = BS - A[k].v * (BS - PT) / c.ym; H.cap.textContent = A.full(k); H.v.textContent = c.x.f(A[k].v); H.m.innerHTML = '<line x1="' + X + '" x2="' + X + '" y1="' + (y + 8).toFixed(1) + '" y2="' + BS + '"/><circle cx="' + X + '" cy="' + y.toFixed(1) + '" r="6"/>'; if (navigator.vibrate && !H.tap) try { navigator.vibrate(5); } catch (e) {} };
      const off = () => { clearTimeout(tm); clearTimeout(tt); const H = V.H; if (!H) return; H.cap.textContent = H.c0; H.v.textContent = H.v0; H.c.sl.classList.remove('hm-hold'); H.m.remove(); V.H = null; };
      const start = (c, x, tap) => { off(); if (V.run) return; const v = c.sl.querySelector('.v'), cap = c.sl.querySelector('.c'); if (v._end) { v.textContent = v._end; v._end = ''; } const m = document.createElementNS(NS, 'g'); m.setAttribute('class', 'hm-m'); c.svg.append(m); V.H = { c, v, cap, m, tap, v0: v.textContent, c0: cap.textContent, k: -1 }; c.sl.classList.add('hm-hold'); at(x); };
      const two = e => { const [a, b] = e.touches; return { d: Math.max(24, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), x: (a.clientX + b.clientX) / 2 }; };
      const begin = (e, c) => { const r = c.svg.getBoundingClientRect(), q = two(e), PW = c.W - PL - PR(); V.zt = null; P = { c, d: q.d, sp: V.z.sp, f: r => (PL + PW - (r - c.svg.getBoundingClientRect().left) * c.W / r0) / PW }; const r0 = r.width; P.ago = V.z.off + P.f(q.x) * V.z.sp; };
      car.addEventListener('touchstart', e => { const c = on(e.target); off(); if (!c) return; if (e.touches.length === 2) { if (e.cancelable) e.preventDefault(); begin(e, c); V.pinch = 1; V.z.preset = 0; car.style.overflowX = 'hidden'; say('By ' + GA[V.zg]); return kick(); } if (e.touches.length > 1) return;
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; tm = setTimeout(() => start(c, x0), 240); }, { passive: false });
      car.addEventListener('touchmove', e => { if (P && e.touches.length > 1) { if (e.cancelable) e.preventDefault(); const q = two(e), sp = clamp(P.sp * P.d / q.d, ZMIN, ZMAX); V.z.sp = sp; V.z.off = clamp(P.ago - P.f(q.x) * sp, 0, Math.max(0, P.c.x.ser.first - sp)); regroup(); say('By ' + GA[V.zg]); if (calm) still(); return; }
        if (P) { if (e.cancelable) e.preventDefault(); return; } const t = e.touches[0]; if (V.H && !V.H.tap) { if (e.cancelable) e.preventDefault(); at(t.clientX); } else if (Math.abs(t.clientX - x0) + Math.abs(t.clientY - y0) > 8) clearTimeout(tm); }, { passive: false });
      const end = e => { if (P) { if (e.cancelable) e.preventDefault(); if (e.touches.length) return; P = null; V.pinch = 0; car.style.overflowX = ''; AX.ls.set('hm_zm', 1); setTimeout(() => { if (!V.pinch) say(''); }, 900); return; } if (V.H && !V.H.tap) { if (e.cancelable) e.preventDefault(); off(); } clearTimeout(tm); };
      car.addEventListener('touchend', end, { passive: false }); car.addEventListener('touchcancel', end); car.addEventListener('contextmenu', e => { if (e.target.closest('.hm-gz')) e.preventDefault(); });
      car.addEventListener('click', e => { const c = on(e.target); if (!c) return; start(c, e.clientX, 1); tt = setTimeout(off, 1800); }); car.addEventListener('scroll', () => { if (V.H) off(); }, { passive: true }); V.tch = 0; ['touchstart', 'touchend', 'touchcancel'].forEach(k => car.addEventListener(k, e => { V.tch = e.touches.length; }, { passive: true })); };
    // cards further down come up softly the first time they are seen
    const reveal = () => { if (calm || V.rv || !window.IntersectionObserver) return; V.rv = 1; const io = new IntersectionObserver(L => L.forEach(x => { if (!x.isIntersecting) return; io.unobserve(x.target); if (x.boundingClientRect.top > innerHeight * .6) x.target.animate([{ opacity: 0, transform: 'translateY(26px) scale(.975)' }, { opacity: 1, transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.2,.85,.25,1)' }); }), { threshold: .04 }); ctx.el.querySelectorAll('.hm-g .card').forEach(x => io.observe(x)); };
    // the open number counts up once; every step is a whole number, nothing is cut off
    const roll = b => { if (!b || calm || b._end) return; const end = b.textContent, n = +end.replace(/\D/g, ''), rs = end.startsWith('₹'); if (!n) return; b._end = end; const t0 = performance.now();
      const f = () => { if (!b._end || !b.isConnected) return; const k = Math.min(1, (performance.now() - t0) / 1000), v = Math.round(n * (1 - Math.pow(1 - k, 4))); if (k < 1) { b.textContent = rs ? fmt.inr(v) : fmt.num(v); requestAnimationFrame(f); } else { b.textContent = end; b._end = ''; } }; f(); };
    const wireTop = an => { const c = document.getElementById('hm-car'); if (!c) return; deal(); mark(); strip(); dress(an || V.pop ? 'open' : ''); V.pop = 0; move(); hold(); let q = 0; c.addEventListener('scroll', () => { if (!q) q = requestAnimationFrame(() => { q = 0; move(); }); rest(); const q1 = Math.max(0, Math.min(V.n - 1, Math.round(c.scrollLeft / Math.max(1, c.clientWidth)))), i = V.ord[q1]; if (i !== V.s) { const dir = q1 > seat() ? 1 : -1; V.s = i; mark(); const k = document.getElementById('hm-kc'); if (k && V.K[i]) { k.classList.toggle('an', !calm); k.style.setProperty('--dx', dir * 46 + 'px'); AX.set(k, h`${V.K[i]}`); } LAST = V.T[i].tab; lower(dir); } }, { passive: true }); };
    // the part under the cards changes with the page
    const lower = dir => { const el = document.getElementById('hm-low'); if (!el || !V.low || !V.T[V.s]) return; AX.set(el, V.low(V.T[V.s].tab)); if (el.querySelector('[data-lc]')) loadLive(false); if (!calm) [...el.children].slice(0, 4).forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateX(' + dir * 40 + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 90 + i * 45, fill: 'backwards', easing: 'cubic-bezier(.2,.85,.25,1)' })); };
    // the open name, tapped again when the pages stand still, opens its full page (the number does the same)
    const still3 = () => { const c = document.getElementById('hm-car'); return !!c && Math.abs(c.scrollLeft - seat() * c.clientWidth) < 2; };
    // the screen changed its size (turned, address bar in or out): the open page stays the open page
    const fit = () => { if (!ctx.alive()) return removeEventListener('resize', fit); if (document.getElementById('hm-car') && V.ord && !V.tch && !V.pinch) { deal(); move(); } }; addEventListener('resize', fit);
    const slide = i => { const c = document.getElementById('hm-car'); if (c) c.scrollTo({ left: Math.max(0, Math.min(V.n - 1, i)) * c.clientWidth, behavior: 'smooth' }); };
    // new numbers never redraw the page under a moving finger: wait until the pages stand still
    const still2 = async () => { let last = -1, n = 0; for (let i = 0; i < 80 && n < 2; i++) { const c = document.getElementById('hm-car'); if (!c) return; const x = c.scrollLeft; n = x === last && !V.pinch && !V.H && !V.tch ? n + 1 : 0; last = x; if (n < 2) await new Promise(r => setTimeout(r, 90)); } };
    const loadRes = async () => { if (V.rl || V.res) return; V.rl = 1; const r = await AX.data.results().catch(() => null); await still2(); V.rl = 0; if (!ctx.alive()) return; const ok = r && r.ok && Array.isArray(r.results), t0 = new Date().setHours(12, 0, 0, 0), D = (o && o.days) || [];
      V.resBad = !ok; V.resMax = ok && r.results.length >= 3000; V.res = ok ? r.results.map(x => ({ at: ms(x.at), p: +x.max ? Math.max(0, x.score * 100 / x.max) : null })) : D.map((d, i) => ({ at: Math.min(Date.now(), t0 - (D.length - 1 - i) * DAY), n: d.n || 0 })).filter(x => x.n); TRY = ok ? { t: Date.now(), L: V.res, max: V.resMax } : null; if (phone()) { V.pop = 1; paint(); } };
    const loadAll = async () => { if (V.al || !AX.sto || !AX.sto.all) return; V.al = true; const [L] = await Promise.all([AX.sto.all().catch(() => null), new Promise(r => setTimeout(r, 1500))]); await still2(); V.al = false; if (!ctx.alive()) return; V.all = L || sto.orders || []; if (phone()) paint(); };
    // live numbers: each live test once, from the cache the Live monitor uses (nothing is polled on Home)
    const fillLive = (t) => {
      const c = AX.live && AX.live.get(t.id), el = ctx.el.querySelector('[data-lc="' + t.id + '"]'); if (!c || !el) return;
      const n = AX.live.counts(c.x, t.id), set = (k, v) => { const b = el.querySelector('[data-lcn=' + k + ']'); if (b) b.textContent = fmt.num(v); };
      set('writing', n.writing); set('done', n.done); set('waiting', n.waiting);
      const bd = el.querySelector('[data-lcb=done]'), bw = el.querySelector('[data-lcb=writing]');
      if (bd) bd.style.width = (n.el ? n.done * 100 / n.el : 0) + '%'; if (bw) bw.style.width = (n.el ? n.writing * 100 / n.el : 0) + '%';
    };
    const loadLive = async (force, liveNow) => { V.live = liveNow || V.live || []; if (canRes && AX.live && V.live.length) { await AX.live.prep(cat); if (!ctx.alive()) return; V.live.slice(0, 6).forEach(t => { fillLive(t); if (force || !AX.live.fresh(t.id, 30000)) AX.live.pull(t.id).then(() => { if (ctx.alive()) fillLive(t); }); }); } };
    paint();
    const handlers = {
      rng(b) { V.r = b.dataset.v; V.g = autoGran(V.r); AX.ls.set('hm_rng', V.r); head(); paint(); },
      trg(b) { AX.ls.set('hm_grp', b.dataset.v); setR(); V.tn = false; if (V.v === 'num' || !V.z) { if (V.z) V.z.preset = 1; return paint('top'); } strip(); zoomTo(b.dataset.v); },
      tvw(b) { const was = V.v; V.v = b.dataset.v; V.tn = false; AX.ls.set('hm_view', V.v); if (was === V.v) return; if (was === 'num' || V.v === 'num') return paint('top'); strip(); V.bt = V.v === 'bars' ? 1 : 0; if (calm) return still(); V.C.forEach(c => { if (c) c.in = 1; }); kick(); },
      tsl(b) { const i = +b.dataset.i, x = V.T[i]; if (i === V.s && x && x.go) { if (still3()) location.hash = x.go; } else slide(V.ord.indexOf(i)); },
      fold(b, e) { if (e && e.target.closest('a')) return; const c = b.closest('.hm-f'), on = !c.classList.contains('on'); c.classList.toggle('on', on); c.querySelector('.hm-fb').setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) V.op[c.id] = 1; else delete V.op[c.id]; AX.ls.set('hm_op', V.op); },
      pay(b) { if (b.dataset.code && canStore && AX.openOrder) AX.openOrder(b.dataset.code); else if (b.dataset.sid && canStu && AX.openStudent) AX.openStudent(b.dataset.sid, 'payments'); else location.hash = '#/payments?seg=all'; },
      stu(b) { if (AX.openStudent) AX.openStudent(b.dataset.id); else location.hash = '#/students/' + b.dataset.id; }, tmv(b) { slide(seat() + +b.dataset.d); }, tn() { V.tn = !V.tn; paint('top'); },
      lvo() { const el = ctx.el.querySelector('.hm-live'), open = !el.classList.contains('on'), h0 = el.offsetHeight, go = () => { V.lo = open; paint(); }, E = { duration: 340, easing: 'cubic-bezier(.3,.9,.25,1)' }; if (calm) return go();
        if (open) { go(); const n = ctx.el.querySelector('.hm-live'), l = n.querySelector('.hm-ll'); if (l) l.classList.add('an'); n.animate([{ height: h0 + 'px' }, { height: n.offsetHeight + 'px' }], E); }
        else { el.classList.remove('on'); el.animate([{ height: h0 + 'px' }, { height: '54px' }], Object.assign({ fill: 'forwards' }, E, { duration: 260 })).onfinish = go; } },
      am() { V.am = !V.am; paint(); },
      gran(b) { V.g = b.dataset.v; paint(); },
      gm(b) { V.gm = b.dataset.v; paint(); },
      async refresh(b) { await UI.busy(b, async () => { V.all = null; if (phone()) AX.cache.drop('allorders'); V.res = TRY = null; await load(true); if (ctx.alive()) { paint(); AX.refreshAttention && AX.refreshAttention(); UI.toast('Updated'); } }); },
      newTest() { if (AX.openTest) AX.openTest(null); else AX.go('tests'); },
      lvref() { loadLive(true); },
      async ref(b) { if (phone()) return handlers.refresh(b); await UI.busy(b, () => AX.refreshAttention()); },
      ord(b) { if (AX.openOrder) AX.openOrder(b.dataset.code); else AX.go('orders/all'); },
      // tap a bar: show that day's number above the chart
      pick(el) {
        const card = el.closest('.card'), i = +el.dataset.pick;
        card.querySelectorAll('.bc').forEach((b, j) => { b.classList.toggle('sel', j === i); b.setAttribute('aria-pressed', j === i ? 'true' : 'false'); });
        const d = ((o && o.days) || [])[i]; if (d) AX.set(card.querySelector('#hm-ar'), h`<span class="mut sm">${d.d}</span><b>${fmt.num(d.n)}</b><span class="mut sm">attempts</span>`);
      },
      ana(el) { if (canRes && AX.openAnalytics) AX.openAnalytics(el.dataset.id); else if (canRes) AX.go('results'); },
      test(el, e) { if (AX.openTest && AX.can('content', 'manage')) { e.preventDefault(); AX.openTest(el.dataset.id); } }
    };
    AX.act(ctx.el, handlers);
    // the header (range, refresh, quick buttons) stays when the page is redrawn in place: one listener, the latest handlers
    PH = handlers; const ph = document.getElementById('ax-ph'); if (ph && !ph.__hm) { ph.__hm = 1; AX.act(ph, new Proxy({}, { get: (o, k) => PH && PH[k] })); }
    // turned to dark / a wider window: draw the page that belongs there
    let was = phone(); const flip = () => { if (!ctx.alive()) { MQ.removeEventListener('change', flip); mo.disconnect(); ctx.el.classList.remove('hm-n'); return; } if (phone() !== was) { was = phone(); setR(); head(); paint(); } };
    const mo = new MutationObserver(flip); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); MQ.addEventListener('change', flip);
    const off = AX.on('attention', list => { if (!ctx.alive()) return off(); const box = document.getElementById('hm-att'); const cn = document.getElementById('hm-an'); if (cn) AX.set(cn, attN(list)); if (box) AX.set(box, pendHtml(list, phone(), phone() && V.T && V.T[V.s] ? V.T[V.s].tab : '')); });
  }
});
// on phones the open page's own rows stand first; what waits on the other pages stays in one line, so it is never hidden
const MINE = { '#/orders/verify': 'Revenue Orders', '#/students/requests': 'Students', '#/doubts': 'Students', '#/reports': 'Tests', '#/reviews': 'Tests' };
function pendHtml(att, N, tab) {
  att = att || []; const used = new Set(), clear = [], rest = [], away = go => N && tab && !(MINE[go] || '').includes(tab);
  const rows = PEND.filter(p => !p[4] || (AX.mods[p[4]] && AX.allowed(AX.mods[p[4]]))).map(([t, sub, go, ic]) => {
    const M = att.filter(a => goPath(a.go) === go || goPath(a.go).startsWith(go + '/') || (go === '#/orders/verify' && goPath(a.go) === '#/orders/verify')); M.forEach(a => used.add(a));
    const n = M.reduce((s, a) => s + (a.count || 0), 0);
    if (n && away(go)) { rest.push([t.replace(/^Pending |^Unresolved /, ''), go, n]); return ''; }
    if (N && !n) { if (!away(go)) clear.push([t.replace(/^Pending |^Unresolved /, ''), go]); return ''; }
    return h`<a class="li click hm-pr" href="${go}" style="color:var(--tx);text-decoration:none"><span class="av sm" style="--c:${n ? '#d97706' : '#10b981'}">${icon(ic, 15)}</span><div class="grow"><div class="t">${t}</div><div class="s">${n ? sub : 'All clear'}</div></div>${n ? h`<span class="pill gold">${n}</span>` : ''}${icon('chevR', 16)}</a>`;
  });
  let other = att.filter(a => !used.has(a) && a.count); if (N && tab) { other.forEach(a => rest.push([a.title, a.go, a.count])); other = []; }
  if (N && !clear.length && !rest.length && !other.length && !rows.some(r => r)) return h`<div class="hm-ok">${icon('checkCircle', 16)}<span>Nothing is waiting.</span></div>`;
  return h`${rows}${other.length ? h`${N ? '' : h`<div class="md-g" style="padding:10px 14px 2px">Also waiting</div>`}${attHtml(other)}` : ''}${clear.length ? h`<div class="hm-ok">${icon('checkCircle', 16)}<span>${(clear.length === rows.length || N && tab && !rows.some(r => r)) && !other.length ? 'Nothing is waiting. ' : 'All clear: '}${join(clear, ([t, go], i) => h`${i ? ', ' : ''}<a href="${go}">${t}</a>`)}</span></div>` : ''}${rest.length ? h`<div class="hm-ok hm-rest">${icon('bell', 16)}<span>Also waiting: ${join(rest, ([t, go, n], i) => h`${i ? ', ' : ''}<a href="${go}">${t} <b>${n}</b></a>`)}</span></div>` : ''}`;
}
function attHtml(att) {
  return att && att.length ? join(att, x => h`<a class="li click" href="${x.go}" style="color:var(--tx);text-decoration:none"><span class="av sm" style="--c:${x.tone === 'bad' ? '#ef4444' : x.tone === 'gold' ? '#c9a45c' : '#14b8a6'}">${icon(x.icon || 'bell', 15)}</span><div class="grow"><div class="t">${x.title}</div>${x.sub ? h`<div class="s">${x.sub}</div>` : ''}</div><span class="pill ${x.tone || 'pri'}">${x.count}</span>${icon('chevR', 16)}</a>`)
    : UI.empty({ icon: 'checkCircle', title: 'All clear', text: 'Payments to verify, access requests and reports will appear here.' });
}

AX.css('home-live', `
.ph-lead{margin-top:4px;font-size:13.5px;color:var(--mut);font-weight:450}
.hm-strip{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:16px;font-size:13px}
.hm-sc{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border-radius:999px;background:var(--glass);border:1px solid var(--glass-brd);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:var(--shadow-sm)}
.hm-sc b{font-variant-numeric:tabular-nums}
/* KPI row: the first card is the black hero, the rest are soft pastels */
.hm-k .kpi{border:0}
.hm-k .kpi:nth-child(2){background:var(--p-lav)}.hm-k .kpi:nth-child(3){background:var(--p-yel)}.hm-k .kpi:nth-child(4){background:var(--p-pink)}.hm-k .kpi:nth-child(5){background:var(--p-blue)}.hm-k .kpi:nth-child(6){background:var(--p-grn)}
.hm-k .kpi:not(.hero) .k-l .ax-ic{background:#fff;box-shadow:var(--shadow-tile)}
html[data-theme="dark"] .hm-k .kpi:not(.hero) .k-l .ax-ic{background:rgba(255,255,255,.08)}
.hm-g .card{border-radius:var(--r-2)}
.hm-stats>div{border-radius:14px;padding:12px}
.hm-stats>div:nth-child(2){background:var(--p-grn)}.hm-stats>div:nth-child(3){background:var(--p-yel)}.hm-stats>div:nth-child(4){background:var(--p-pink)}
.hm-lc{border-radius:var(--r-2)}
.hm-lbar{height:8px;border:0;background:var(--solid-3)}
.hm-strip .btn{margin-left:auto}
.hm-k{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}
@media (max-width:759px){.hm-k{grid-template-columns:repeat(2,minmax(0,1fr))}.hm-k>:last-child:nth-child(odd){grid-column:1/-1}}
.hm-g{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:16px;align-items:start}
.hm-col{display:flex;flex-direction:column;gap:16px;min-width:0}
.hm-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:stretch}
.hm-pair>.hm-c{height:100%}
.hm-pair>:only-child{grid-column:1/-1}
@media (max-width:1100px){.hm-g,.hm-pair{grid-template-columns:minmax(0,1fr)}}
@media (max-width:759px){.hm-qa{display:none}}
.hm-c{min-width:0}
.hm-c .list .li{padding-left:0;padding-right:0}
.hm-big{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px;margin:2px 0 10px}
.hm-big b{font-size:32px;font-weight:600;letter-spacing:-.04em}
.hm-d{font-size:12px;font-weight:650;padding:2px 7px;border-radius:999px}
.hm-d.up{color:var(--ok);background:var(--ok-soft)}.hm-d.down{color:var(--bad);background:var(--bad-soft)}
.hm-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:8px}
.hm-stats>div{display:flex;flex-direction:column;gap:2px;padding:10px;border-radius:10px;background:var(--solid-2);min-width:0}
.hm-stats b{font-size:20px;font-weight:650}.hm-stats b.ok{color:var(--ok)}.hm-stats b.warn{color:var(--warn)}.hm-stats b.bad{color:var(--bad)}.hm-stats b.info{color:var(--info)}
.hm-stats span{font-size:11.5px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hm-ol .li{width:100%;border:0;background:none;text-align:left;gap:10px}
.hm-rng button{min-width:0}
.ph .pa{flex-wrap:wrap;justify-content:flex-end}
@media (max-width:759px){.ph .pa .hm-rng{flex:1}}
.legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:8px;font-size:12px;color:var(--mut)}
.legend i{display:inline-block;width:10px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
.lchart{height:auto}

.hm-livebox{margin-bottom:16px}
.hm-lhead{display:flex;align-items:center;gap:10px;margin-bottom:10px;white-space:nowrap}
.hm-lhead .btn{flex:none}
@media (max-width:759px){.hm-lsr{display:none}}
.hm-lg{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
@media (min-width:760px){.hm-lg:not([data-c="1"]){grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:1100px){.hm-lg:not([data-c="1"]):not([data-c="2"]){grid-template-columns:repeat(3,minmax(0,1fr))}}
.hm-lc{display:flex;flex-direction:column;gap:4px;padding:14px 16px;color:var(--tx);text-decoration:none!important;min-width:0;transition:transform .15s,border-color .15s}
.hm-lc:hover{border-color:var(--pri-line);transform:translateY(-2px)}
.hm-lser{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:var(--pri);min-width:0}
.hm-lser .ax-ic{flex:none}
.hm-lt{display:flex;align-items:center;gap:8px;min-width:0;font-size:16px}
.hm-lnums{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:8px}
.hm-lnums span{display:flex;flex-direction:column;align-items:flex-start;min-width:0}
.hm-lnums b{font-family:var(--font-display);font-size:22px;font-weight:600;line-height:1.1;font-variant-numeric:lining-nums tabular-nums}
.hm-lnums em{font-style:normal;font-size:11.5px;color:var(--mut);font-weight:600}
.hm-lbar{display:flex;height:6px;border-radius:4px;background:var(--hover);overflow:hidden;margin-top:8px;border:1px solid var(--line)}
.hm-lbar i{display:block;height:100%;width:0;transition:width .6s var(--ease)}
.hm-lbar .done{background:var(--ok)}.hm-lbar .writing{background:var(--grad-pri)}
/* ---- phones, light theme only (.hm-n) ---- */
.ph:has(.hm-hh){position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%)}
.hm-top{margin:0 0 24px}
.hm-tt{position:relative;height:52px;margin:0 -12px 12px;overflow:hidden}.hm-tt button{position:absolute;left:50%;top:-8px;height:60px;padding:0 10px;border:0;background:none;color:var(--tx);font:700 23px/60px var(--font);letter-spacing:-.025em;white-space:nowrap;transform:translateX(-50%);will-change:transform,opacity}
.hm-ul{position:absolute;left:50%;bottom:0;width:26px;height:3.5px;border-radius:4px;background:var(--pri);transform:translateX(-50%)}
.hm-tw{position:relative}.hm-car{display:flex;align-items:flex-start;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain}.hm-car::-webkit-scrollbar{display:none}
.hm-sl{flex:0 0 100%;min-width:0;scroll-snap-align:start;scroll-snap-stop:always}.hm-si{display:flex;flex-direction:column;align-items:center;text-align:center}
.hm-sl .c{font-size:14px;color:var(--tx-2)}.hm-sl .v{margin:4px 0 6px;font-size:50px;font-weight:650;line-height:1.1;letter-spacing:-.045em}.hm-sl .s{display:flex;align-items:center;gap:8px;min-height:22px;font-size:13px;color:var(--mut)}
.hm-tg{width:100%;margin-top:18px;min-height:200px;text-align:left}.hm-t0{padding:76px 0;margin:0;text-align:center;color:var(--mut)}
.hm-ta{position:absolute;z-index:2;top:22px;display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:50%;background:none;color:var(--tx-2)}.hm-ta.l{left:-4px}.hm-ta.r{right:-4px}.hm-ta[disabled]{opacity:.2}
.hm-si{will-change:transform,opacity}
@keyframes hm-up{from{opacity:0;transform:translateY(14px) scale(.98)}}
/* own colour of the open page, and a soft light behind the number */
.hm-top{--ac:#6B52C9;position:relative}.hm-top:before{content:"";position:absolute;z-index:-1;inset:-110px -16px auto;height:560px;pointer-events:none;background:radial-gradient(49% 46% at 50% 46%,color-mix(in srgb,color-mix(in srgb,var(--ac) 42%,#fff) 62%,transparent),transparent);animation:hm-br 7s ease-in-out infinite alternate}
.hm-tr{--pri:var(--ac);--pri-soft:color-mix(in srgb,var(--ac) 13%,#fff)}.hm-ul{background:var(--ac)}
.hm-sl{--pri:#6B52C9}.hm-sl[data-t=Orders]{--pri:#2F67D1}.hm-sl[data-t=Students]{--pri:#12805C}.hm-sl[data-t=Tests]{--pri:#BF5510}
@keyframes hm-br{from{transform:scale(.94);opacity:.75}to{transform:scale(1.08) translateY(8px);opacity:1}}
.hm-z{height:214px}.hm-gz{display:block;width:100%;height:214px;overflow:visible;touch-action:pan-x pan-y;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}.hm-gz text{font:500 11.5px var(--font);fill:var(--mut);font-variant-numeric:tabular-nums}.hm-gz .gr line{stroke:var(--line-2);stroke-width:1;stroke-dasharray:2 5}.hm-gz .gr .b{stroke-dasharray:none}.hm-gz .ln{fill:none;stroke:var(--pri);stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round}.hm-gz .pp circle{fill:#fff;stroke:var(--pri);stroke-width:1.8}.hm-gz .z{opacity:.35}
.hm-hint{height:18px;margin:6px 0 -8px;text-align:center;font-size:12px;color:var(--mut);transition:color .2s}.hm-hint.on{color:var(--ac);font-weight:600}
.ax-page.enter .hm-n .hm-k .chart{animation:none}
.hm-go{display:flex;flex-direction:column;align-items:center;color:var(--tx);text-decoration:none!important;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;transition:transform .15s}.hm-go:active{transform:scale(.97)}
.hm-go .c{display:inline-flex;align-items:center;gap:7px}.hm-go .c:after{content:"";width:6px;height:6px;margin-left:-1px;border:solid var(--pri);border-width:1.8px 1.8px 0 0;transform:rotate(45deg)}.hm-hold .hm-go .c:after{opacity:0}
.hm-n #hm-low{margin-top:20px}.hm-n #hm-low>.card{order:0;margin:0}
.hm-rk i{display:block;height:5px;margin-top:8px;border-radius:5px;background:var(--solid-3);overflow:hidden}.hm-rk i b{display:block;height:100%;border-radius:5px;background:var(--pri)}.hm-rk .grow{min-width:0}.hm-rk>.num{flex:none;min-width:64px;text-align:right}
.hm-f{padding-top:0;padding-bottom:0}.hm-f>.card-h{min-height:56px;margin:0;padding:0;border:0;cursor:pointer;-webkit-tap-highlight-color:transparent;gap:10px}
.hm-n #hm-low{gap:12px}.hm-f h3{white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis}.hm-30{white-space:nowrap}.hm-fs{font-size:13px;color:var(--mut);white-space:nowrap}.hm-fs b{color:var(--tx-2);font-weight:600;font-variant-numeric:tabular-nums}.hm-fx{display:none}.hm-f.on .hm-fx{display:block}.hm-fx{flex:none}.hm-f .hm-fx .btn{padding:0 4px}.hm-f.on .hm-fs{display:none}
.hm-fb{flex:none;display:grid;place-items:center;width:44px;height:44px;margin-right:-12px;border:0;background:none;color:var(--mut);cursor:pointer}.hm-fb .ax-ic{transition:transform .28s cubic-bezier(.3,.9,.25,1)}.hm-f.on .hm-fb .ax-ic{transform:rotate(180deg)}
.hm-fw{display:grid;grid-template-rows:0fr;opacity:0;visibility:hidden;transition:grid-template-rows .34s cubic-bezier(.3,.9,.25,1),opacity .22s,visibility 0s .34s}.hm-f.on .hm-fw{grid-template-rows:1fr;opacity:1;visibility:visible;transition-delay:0s}.hm-fw>.hm-cb{min-height:0;overflow:hidden}.hm-fw>.hm-cb:after{content:"";display:block;height:14px}
.hm-rest .ax-ic{color:#d97706}.hm-rest a{white-space:nowrap}.hm-rest b{font-variant-numeric:tabular-nums}
/* the bars below: the numbers stand on the bars, so no line runs through them (the average is written under the bars) */
.hm-n .bars .gl{display:none}.hm-n .bars{--gw:0px!important}
/* the bar on top ends clean: no fade and no line over the cards that pass under it */
html:has(.hm-n) .ax-top::after{display:none}html:has(.hm-n) .ax-top::before{background:color-mix(in srgb,var(--canvas) 95%,transparent);border-bottom-color:transparent}
.hm-dot .c{fill:var(--pri);stroke:#fff;stroke-width:2.5}.hm-dot .r{fill:var(--pri);transform-box:fill-box;transform-origin:center;animation:hm-pu 2.2s ease-out infinite}.hm-dot,.hm-m{pointer-events:none}@keyframes hm-pu{0%{transform:scale(1);opacity:.45}80%,100%{transform:scale(3.6);opacity:0}}
.hm-m line{stroke:var(--pri);stroke-width:1.2;stroke-dasharray:3 4;opacity:.7}.hm-m circle{fill:var(--pri);stroke:#fff;stroke-width:3}.hm-sl .c,.hm-sl .s{transition:color .2s,opacity .2s}.hm-hold .s,.hm-hold .hm-dot{opacity:0}.hm-hold .c{color:var(--pri);font-weight:600}
.hm-sl .v{font-variant-numeric:tabular-nums lining-nums;white-space:nowrap}
.hm-n .kpi{overflow:hidden;transition:transform .35s cubic-bezier(.3,1.5,.5,1)}.hm-n a.kpi:active{transform:scale(.96)}.hm-tr button:active{transform:scale(.94)}
.hm-sp{position:absolute;right:0;bottom:0;width:52%;height:44px;color:#B9A9FF;opacity:.75;-webkit-mask:linear-gradient(90deg,transparent,#000 45%);mask:linear-gradient(90deg,transparent,#000 45%)}.hm-sp svg{width:100%;height:100%;display:block}
.hm-mt{position:absolute;left:0;right:0;bottom:0;height:4px;background:rgba(10,10,10,.06)}.hm-mt i{display:block;height:100%;border-radius:0 4px 4px 0;background:currentColor;opacity:.55}.hm-k.an .hm-mt i{transform-origin:left;animation:hm-gx .9s .2s cubic-bezier(.2,.9,.3,1) backwards}@keyframes hm-gx{from{transform:scaleX(0)}}
.hm-k.an .hero:after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(105deg,transparent 40%,rgba(255,255,255,.16) 50%,transparent 60%);transform:translateX(100%);animation:hm-sn 1.1s .35s ease-out backwards}@keyframes hm-sn{from{transform:translateX(-100%)}}
.hm-sk{display:flex;flex-direction:column;align-items:center;gap:16px;margin:16px 0 24px}.hm-sk i{display:block;margin:0}
@keyframes hm-cd{from{opacity:0;transform:translate(var(--dx,0),12px) scale(.96)}}
@media (prefers-reduced-motion:reduce){.hm-top:before,.hm-dot .r{animation:none}.hm-dot .r{opacity:0}}
.hm-top.an .hm-tt,.hm-top.an .hm-tr{animation:hm-up .5s var(--ease) backwards}.hm-top.an .hm-tr{animation-delay:.12s}
.hm-tg.an .hm-tn>div{animation:hm-up .35s var(--ease) backwards}
.hm-k.an>*{animation:hm-cd .5s cubic-bezier(.2,1.1,.3,1) backwards}.hm-k.an>:nth-child(2){animation-delay:.05s}.hm-k.an>:nth-child(3){animation-delay:.1s}.hm-k.an>:nth-child(4){animation-delay:.15s}
.hm-ll.an>*{animation:hm-up .3s var(--ease) backwards}
.hm-tn>div{display:flex;justify-content:space-between;align-items:center;min-height:44px;border-bottom:1px solid var(--line);font-size:14.5px}.hm-tn b{font-weight:600}
.hm-tr{display:flex;align-items:center;gap:4px;margin-top:18px;padding:4px;border-radius:999px;background:var(--mglass);border:1px solid var(--mglass-brd);-webkit-backdrop-filter:var(--blur);backdrop-filter:var(--blur)}
.hm-tr span{display:flex}.hm-tr span:first-child{flex:1}.hm-tr i{width:1px;height:20px;background:var(--line-2)}
.hm-tr button{flex:1;height:44px;padding:0;border:0;border-radius:999px;background:none;color:var(--tx-2);font:550 13px var(--font);letter-spacing:-.01em}.hm-tr span{position:relative}.hm-tr button{position:relative;z-index:1;transition:color .25s var(--ease)}.hm-tr .on{color:var(--on-ink)}.hm-pl{position:absolute;left:0;top:0;width:25%;height:100%;border-radius:999px;background:var(--ink);transition:transform .38s cubic-bezier(.3,1.25,.5,1)}.hm-pl.ic2{width:33.3333%;background:var(--pri-soft)}
.hm-tr .ic{flex:none;display:grid;place-items:center;width:44px;color:var(--mut)}.hm-tr .ic.on{color:var(--pri)}@media (max-width:389px){.hm-tr .ic{width:36px}.hm-tr button{font-size:12px}}
.hm-n .hm-k{gap:14px;margin-bottom:20px}
.hm-n .hm-g{display:flex;flex-direction:column;align-items:stretch;gap:20px;margin-top:0}.hm-n .hm-col,.hm-n .hm-pair{display:contents}
.hm-n #hm-pend{order:1}.hm-n #hm-rev{order:2}.hm-n #hm-ord{order:3}.hm-n #hm-ex{order:4}.hm-n #hm-gr{order:5}.hm-n #hm-att7{order:6}.hm-n #hm-top{order:7}.hm-n #hm-act{order:8}
.hm-n .hm-pair>.hm-c{height:auto}
.hm-n .hm-stats{grid-template-columns:repeat(4,minmax(0,1fr));gap:0;margin:2px 0 12px;padding-bottom:16px;border-bottom:1px solid var(--line)}
.hm-n .hm-stats>div:nth-child(n){gap:3px;padding:0 0 0 12px;border-radius:0;background:none;border-left:1px solid var(--line)}.hm-n .hm-stats>div:first-child{padding-left:0;border-left:0}
.hm-live{padding:0;margin-bottom:20px;overflow:hidden}
.hm-lb{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:0 16px;border:0;background:none;color:var(--tx);font:inherit;font-size:14.5px;text-align:left;text-decoration:none!important;cursor:pointer;white-space:nowrap}
.hm-lb>b{font-weight:600}.hm-lb .ax-ic{color:var(--mut);transition:transform .2s var(--ease)}.hm-live.on .hm-lb .ax-ic{transform:rotate(180deg)}
.hm-off{width:8px;height:8px;border-radius:50%;background:var(--faint)}
.hm-lx{font-size:13px;color:var(--mut);overflow:hidden;text-overflow:ellipsis}.hm-lx b{color:var(--tx-2);font-weight:600;font-variant-numeric:tabular-nums}.hm-lx i{font-style:normal;opacity:.6}
.hm-ll{padding:0 16px}
.hm-lr{display:flex;align-items:center;gap:14px;min-height:60px;padding:8px 0;border-top:1px solid var(--line);color:var(--tx);text-decoration:none!important}
.hm-lr .grow{min-width:0}.hm-lr .grow b,.hm-lr small{display:block}.hm-lr .grow b{font-size:14px;font-weight:600}.hm-lr small{font-size:12px;color:var(--mut)}.hm-lr>.ax-ic{flex:none;color:var(--faint)}
.hm-nn{flex:none;min-width:38px;text-align:center}.hm-nn b{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}.hm-nn small{font-size:11px}.hm-lw{display:none}
.hm-lf{display:flex;justify-content:space-between;padding:6px 8px;border-top:1px solid var(--line)}
.hm-pr{color:var(--tx);text-decoration:none!important}
.hm-ok{display:flex;gap:10px;padding:12px 0 2px;font-size:13px;line-height:1.55;color:var(--mut)}.hm-ok .ax-ic{flex:none;margin-top:2px;color:var(--ok)}.hm-ok a{color:var(--tx-2)}
.hm-more{margin-top:8px}
`);
})();
