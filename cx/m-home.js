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
const NR = [['d', 'Daily', '30', 'Last 30 days'], ['w', 'Weekly', '84', 'Last 12 weeks'], ['m', 'Monthly', '365', 'Last 12 months']], nr = g => NR.find(x => x[0] === g) || NR[0];
const VIEWS = [['line', 'Graph', 'activity'], ['bars', 'Bars', 'bars'], ['num', 'Numbers', 'list']];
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
const goPath = g => String(g || '').split('?')[0];
let PH = null;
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
    setR();
    const head = () => phone() ? ctx.head({ title: 'Home', actions: h`<i class="hm-hh"></i>` }) : ctx.head({ title: greet() + ', ' + first,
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

    const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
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
      if (!N && cat && cat.ok) K.push(UI.kpi({ label: 'Active Test Series', value: fmt.num(series.filter(s => s.active !== false).length), icon: 'layers', go: AX.can('content') ? '#/tests' : null, foot: liveNow.length ? liveNow.length + ' test' + (liveNow.length > 1 ? 's' : '') + ' live now' : fmt.plural(tests.filter(t => t.active).length, 'test') }));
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
      if (canStore || canPay) T.push({ tab: 'Revenue', cap: 'Total revenue', val: fmt.inr(money.reduce((t, r) => t + (r.amount || 0), 0)), d: pctCh(rev, revPrev), sub: RL + ' ' + fmt.inr(rev), money: true, data: N ? fill(tB, money, r => r.amount || 0) : [] });
      if (canStore) T.push({ tab: 'Orders', cap: 'Total orders', val: short ? '…' : fmt.num(orders.length), d: short ? null : pctCh(cntO(from, now + 1), cntO(prevFrom, from)), sub: short ? 'Counting all orders' : RL + ' ' + fmt.num(cntO(from, now + 1)), wait: short, data: N ? fill(tB, orders.map(x => ({ at: oAt(x) })), () => 1) : [] });
      if (students) { const nw = a0 => b0 => regs.filter(r => r.at >= a0 && r.at < b0).length; T.push({ tab: 'Students', cap: 'Total students', val: fmt.num(students.length), d: pctCh(nw(from)(now + 1), nw(prevFrom)(from)), sub: RL + ' +' + fmt.num(nw(from)(now + 1)), data: N ? fill(tB, regs, () => 1) : [] }); }
      // the four cards under the strip belong to the open slide
      const day = d => +t0 - d * DAY, m0 = +new Date(t0.getFullYear(), t0.getMonth(), 1), m1 = +new Date(t0.getFullYear(), t0.getMonth() - 1, 1), amt = (a0, b0) => sumIn(money, a0, b0, r => r.amount || 0), end = now + 1;
      const kc = (label, value, ic, foot, go, o) => UI.kpi(Object.assign({ label, value, icon: ic, foot, go }, o));
      const D14 = Array(14).fill(0).map((_, i) => 13 - i), mini = f => h`<i class="hm-sp">${UI.chart.spark(D14.map(d => f(day(d), d ? day(d - 1) : end)), { w: 120, h: 40, color: 'currentColor', fill: 'none' })}</i>`, meter = (n, all) => h`<i class="hm-mt"><i style="width:${all ? Math.min(100, n * 100 / all) : 0}%"></i></i>`;
      const cards = { Revenue: () => { const go = canPay ? '#/payments' : '#/store', n = money.filter(r => r.amount > 0); return [
          kc('Collected today', fmt.inr(amt(+t0, end)), 'rupee', h`yesterday ${fmt.inr(amt(day(1), +t0))}${mini(amt)}`, go, { hero: true }),
          kc('Last 7 days', fmt.inr(amt(day(6), end)), 'calendar', 'before that ' + fmt.inr(amt(day(13), day(6))), go),
          kc('This month', fmt.inr(amt(m0, end)), 'chart', 'last month ' + fmt.inr(amt(m1, m0)), go),
          kc('Average payment', fmt.inr(n.length ? Math.round(n.reduce((t, r) => t + r.amount, 0) / n.length) : 0), 'activity', fmt.num(n.length) + ' payments', go)]; },
        Orders: () => { const c = f => short ? '…' : fmt.num(orders.filter(f).length), pc = f => short || !orders.length ? '' : AX.fmt.pct(orders.filter(f).length, orders.length) + ' of all'; return [
          kc('Orders today', fmt.num(todayO), 'cart', h`yesterday ${fmt.num(yestO)}${mini(cntO)}`, '#/orders/all', { hero: true }),
          kc('Paid', c(x => oSeg(x) === 'done'), 'checkCircle', h`${pc(x => oSeg(x) === 'done')}${short ? '' : meter(orders.filter(x => oSeg(x) === 'done').length, orders.length)}`, '#/orders/all'),
          kc('To verify', c(x => oSeg(x) === 'verify'), 'clock', 'payment sent, check it', '#/orders/verify'),
          kc('Not paid yet', c(x => oSeg(x) === 'unpaid'), 'info', short ? '' : c(x => oSeg(x) === 'rej') + ' rejected', '#/orders/all')]; },
        Students: () => { const nw = (a0, b0) => regs.filter(r => r.at >= a0 && r.at < b0).length, ask = stu.students.filter(x => x.status === 'pending').length; return [
          kc('New today', fmt.num(nw(+t0, end)), 'userPlus', h`yesterday ${fmt.num(nw(day(1), +t0))}${mini(nw)}`, '#/students', { hero: true }),
          kc('New this month', fmt.num(nw(m0, end)), 'calendar', 'last month ' + fmt.num(nw(m1, m0)), '#/students'),
          o ? kc('Active students', fmt.num(o.active7), 'activity', h`last 7 days · ${AX.fmt.pct(o.active7, o.students)}${meter(o.active7, o.students)}`, '#/students') : null,
          kc('Access requests', fmt.num(ask), 'users', ask ? 'waiting for a code' : 'none waiting', '#/students/requests')].filter(Boolean); } };
      V.K = T.map(x => cards[x.tab]());
      const tNums = x => { const L = x.data.filter(d => d.value).reverse(), m = V.tn ? L.length : 6; return L.length ? h`<div class="hm-tn">${join(L.slice(0, m), d => h`<div><span>${d.label}</span><b class="num">${x.money ? fmt.inr(d.value) : fmt.num(d.value)}</b></div>`)}</div>${L.length > 6 ? h`<button type="button" class="btn ghost block hm-more" data-act="tn">${V.tn ? 'Show less' : 'Show all ' + L.length} ${icon(V.tn ? 'chevU' : 'chevD', 14)}</button>` : ''}` : h`<p class="hm-t0">Nothing in this time</p>`; };
      const tBody = x => x.wait ? UI.skeleton(3) : V.v === 'num' ? tNums(x) : V.v === 'bars' ? UI.chart.bars(x.data, { money: !!x.money, height: 200, foot: false, label: x.cap }) : UI.chart.line([{ name: x.tab, data: x.data }], { money: !!x.money, height: 200, compact: true, label: x.cap });
      V.s = Math.min(V.s, Math.max(0, T.length - 1)); V.n = T.length;
      const slides = () => h`${join(T, x => h`<div class="hm-sl" data-t="${x.tab}"><div class="hm-si"><span class="c">${x.cap}</span><b class="v num">${x.val}</b><span class="s">${delta(x.d)}${x.sub}</span><div class="hm-tg ${an}">${tBody(x)}</div></div></div>`)}`;
      const top3 = () => T.length ? h`<section class="hm-top ${an}" aria-label="Revenue, orders and students">
        ${T.length > 1 ? h`<div class="hm-tt" role="tablist">${join(T, (x, i) => h`<button type="button" role="tab" data-act="tsl" data-i="${i}" class="${i === V.s ? 'on' : ''}" aria-selected="${i === V.s ? 'true' : 'false'}">${x.tab}</button>`)}<em class="hm-ul"></em></div>` : ''}
        <div class="hm-tw">${T.length > 1 ? h`<button type="button" class="hm-ta l" data-act="tmv" data-d="-1" aria-label="Previous">${icon('chevL', 20)}</button><button type="button" class="hm-ta r" data-act="tmv" data-d="1" aria-label="Next">${icon('chevR', 20)}</button>` : ''}
        <div class="hm-car" id="hm-car">${slides()}</div></div>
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

      // another grouping or view: only the graph is drawn again, the strip glides
      const car = document.getElementById('hm-car');
      if (part === 'top' && N && car) { AX.set(car, slides()); car.scrollLeft = V.s * car.clientWidth; strip(); dress(V.how || 'draw'); V.how = ''; move(); return; }
      AX.set(ctx.el, h`
        ${N ? h`${top3()}${T.length ? h`<div class="kpis hm-k ${an}" id="hm-kc" aria-live="polite">${V.K[V.s]}</div>` : ''}${liveBar()}` : h`${a ? h`<div class="hm-strip"><span class="hm-sc"><span class="live-dot"></span><b>${fmt.num(a.writing || 0)}</b><span class="mut sm">writing a test now</span></span><span class="hm-sc"><b>${fmt.num(a.online || 0)}</b><span class="mut sm">online in the last 10 min</span></span>${canRes && !liveNow.length ? h`<a class="btn xs ghost" href="#/live">${icon('live', 14)} Live monitor</a>` : ''}</div>` : ''}
        ${liveBox}`}
        ${K.length ? h`<div class="kpis hm-k">${K}</div>` : ''}
        <div class="hm-g mt16">
          <div class="hm-col">
          ${!N && (canStore || canPay) ? card('hm-rev', 'Revenue', 'chart', revCard(), h`<div class="seg sm" role="radiogroup" aria-label="Group by">${join(GRAN, ([v, l]) => h`<button type="button" data-act="gran" data-v="${v}" class="${V.g === v ? 'on' : ''}" role="radio" aria-checked="${V.g === v ? 'true' : 'false'}">${l}</button>`)}</div>`, 'hm-revc') : ''}
            <div class="hm-pair">
          ${!N && canStu ? card('hm-gr', 'Student growth', 'users', grCard(), h`<div class="seg sm">${join([['new', 'New'], ['total', 'Total']], ([v, l]) => h`<button type="button" data-act="gm" data-v="${v}" class="${V.gm === v ? 'on' : ''}">${l}</button>`)}</div>`) : ''}
          ${canStore ? card('hm-ord', N ? 'Latest orders' : 'Orders overview', 'cart', ordCard(), h`<a class="btn xs ghost" href="#/orders/all">View all ${icon('chevR', 13)}</a>`) : ''}
            </div>
          ${a || orders.length ? card('hm-act', 'Recent activity', 'activity', actCard(), '') : ''}
          ${o && (o.top || []).length ? card('hm-top', 'Most attempted tests', 'trophy', h`<div class="list">${join(o.top.slice(0, 5), (t, i) => h`<div class="li ${canRes ? 'click' : ''}" data-act="ana" data-id="${t.id}"><span class="av sm" style="--c:${['#6366f1', '#94a3b8', '#b45309', '#14b8a6', '#8b5cf6'][i]}">${i + 1}</span><div class="grow"><div class="t ell">${t.title}</div><div class="s">${fmt.num(t.students)} students · ${fmt.num(t.attempts)} attempts</div></div><div style="width:90px"><div class="bar-meter"><i style="width:${Math.round(t.avg_pct || 0)}%"></i></div><div class="xs mut mt4" style="text-align:right">${t.avg_pct == null ? '—' : Math.round(t.avg_pct) + '% avg'}</div></div></div>`)}</div>`) : ''}
          ${o ? card('hm-att7', 'Test attempts · last 7 days', 'bars', h`<div class="day-read" id="hm-ar"><span class="mut sm">${(o.days || []).length ? o.days[o.days.length - 1].d : ''}</span><b>${fmt.num(((o.days || [])[(o.days || []).length - 1] || {}).n || 0)}</b><span class="mut sm">attempts · tap a day</span></div>${UI.chart.bars((o.days || []).map(d => ({ label: d.d, value: d.n })), { pick: true, sel: (o.days || []).length - 1, label: 'Attempts per day' })}`, h`<b class="num">${fmt.num((o.days || []).reduce((s, d) => s + (d.n || 0), 0))}</b>`) : ''}
          </div>
          <div class="hm-col">
          ${card('hm-pend', N ? 'Needs your attention' : 'Pending actions', 'bell', h`<div class="list" id="hm-att">${pendHtml(AX.getAttention ? AX.getAttention() : [], N)}</div>`, h`<button class="btn xs ghost" data-act="ref" aria-label="Refresh">${icon('refresh', 13)}</button>`)}
          ${cat && cat.ok ? card('hm-ex', 'Examinations', 'calendar', exCard(), AX.can('content') ? h`<a class="btn xs ghost" href="#/tests">Studio ${icon('chevR', 13)}</a>` : '') : ''}
          </div>
        </div>
        ${!o && !a && !K.length && !T.length ? h`<div class="card mt16">${UI.empty({ icon: 'lock', tone: 'lock', title: 'Welcome', text: 'Your access is limited. Use the menu to open the parts you can work on.' })}</div>` : ''}`);
      loadLive(false, liveNow);
      if (N) { wireTop(an); reveal(); if (short) loadAll(); }
    };
    const mark = () => { const i = V.s; ctx.el.querySelectorAll('.hm-tt button').forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-selected', j === i ? 'true' : 'false'); }); ctx.el.querySelectorAll('.hm-ta').forEach(b => { b.disabled = b.dataset.d < 0 ? i <= 0 : i >= V.n - 1; }); };
    const strip = () => ctx.el.querySelectorAll('.hm-tr span').forEach((sp, k) => { const L = [...sp.querySelectorAll('button')], i = L.findIndex(b => b.dataset.v === (k ? V.v : V.g)); L.forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-checked', j === i ? 'true' : 'false'); }); sp.querySelector('.hm-pl').style.transform = 'translateX(' + i * 100 + '%)'; });
    // while a finger moves the pages: the line under the names goes along, the page that leaves fades and shrinks a little
    const AC = { Revenue: '#6B52C9', Orders: '#2F67D1', Students: '#12805C' }, tabs = () => [...ctx.el.querySelectorAll('.hm-sl')].map(x => AC[x.dataset.t]);
    const move = () => { const c = document.getElementById('hm-car'); if (!c) return; const p = c.scrollLeft / Math.max(1, c.clientWidth), B = [...ctx.el.querySelectorAll('.hm-tt button')], u = ctx.el.querySelector('.hm-ul'), a = Math.max(0, Math.floor(p)), C = tabs(), top = ctx.el.querySelector('.hm-top');
      if (u && B.length) { const m = i => { const b = B[Math.max(0, Math.min(B.length - 1, i))]; return b.offsetLeft + b.offsetWidth / 2; }; u.style.transform = 'translateX(' + (m(a) + (m(a + 1) - m(a)) * (p - a) - 10) + 'px) scaleX(' + (1 + Math.sin(Math.PI * (p - a)) * 1.1) + ')'; }
      // each page has its own colour; it blends into the next one under the finger
      if (top && C[a]) top.style.setProperty('--ac', p - a > .002 && C[a + 1] ? 'color-mix(in oklab,' + C[a + 1] + ' ' + Math.round((p - a) * 100) + '%,' + C[a] + ')' : C[a]);
      if (!calm) [...c.children].forEach((sl, i) => { const x = sl.firstElementChild, o = i - p, d = Math.min(1, Math.abs(o)); x.style.opacity = 1 - d * .75; x.style.transform = 'scale(' + (1 - d * .07) + ')'; x.querySelector('.v').style.transform = d ? 'translateX(' + (o * 70).toFixed(1) + 'px)' : '';
        if (d < .92 && V.fresh && V.fresh[i]) { const f = V.fresh[i]; V.fresh[i] = 0; draw(sl); if (f > 1) roll(sl.querySelector('.v')); } }); };
    // the graph: a soft shadow under the line and a live dot on its last point; drawn by hand once, and bent into the next shape when Daily / Weekly / Monthly changes
    const parts = sl => { const g = sl && sl.querySelector('svg.lchart'); return g ? { g, area: g.querySelector('path[fill^=url]'), line: g.querySelector('path[stroke]:not(.hm-sh)'), sh: g.querySelector('.hm-sh'), dot: g.querySelector('.hm-dot') } : null; };
    const sample = path => { const L = path.getTotalLength(), P = []; for (let i = 0; i <= 260; i++) { const q = path.getPointAtLength(L * i / 260); P.push([q.x, q.y]); } const a = P[0][0], b = P[260][0], O = []; let k = 0; for (let i = 0; i <= 110; i++) { const x = a + (b - a) * i / 110; while (k < 259 && P[k + 1][0] < x) k++; const [x0, y0] = P[k], [x1, y1] = P[k + 1]; O.push([x, y0 + (y1 - y0) * Math.max(0, Math.min(1, (x - x0) / ((x1 - x0) || 1)))]); } return O; };
    const tween = (ms, f, done) => { const t0 = performance.now(), step = () => { const k = Math.min(1, (performance.now() - t0) / ms); if (f(k) === false) return; if (k < 1) requestAnimationFrame(step); else if (done) done(); }; requestAnimationFrame(step); };
    const draw = sl => { const P = parts(sl); if (!P || calm) return; const L = P.line.getTotalLength(), E = 'cubic-bezier(.45,.05,.15,1)';
      [P.line, P.sh].forEach(x => x.animate([{ strokeDasharray: L + ' ' + L, strokeDashoffset: L }, { strokeDasharray: L + ' ' + L, strokeDashoffset: 0 }], { duration: 1150, easing: E }));
      P.area.animate([{ opacity: 0 }, { opacity: 0, offset: .35 }, { opacity: 1 }], { duration: 1400, easing: 'ease-out' }); [P.dot, ...P.g.querySelectorAll('.pt circle')].forEach(x => x.animate([{ opacity: 0 }, { opacity: 0, offset: .85 }, { opacity: 1 }], { duration: 1250 })); };
    const dress = how => { const S = [...ctx.el.querySelectorAll('.hm-sl')], old = V.P; V.P = null; V.fresh = S.map(() => calm ? 0 : how === 'open' ? 2 : how === 'draw' ? 1 : 0);
      S.forEach((sl, i) => { const g = sl.querySelector('svg.lchart'), line = g && g.querySelector('path[stroke]'); if (!line) return; const ns = 'http://www.w3.org/2000/svg', sh = line.cloneNode(); sh.setAttribute('class', 'hm-sh'); line.before(sh);
        const m = /(-?[\d.]+) (-?[\d.]+)$/.exec(line.getAttribute('d')); const d = document.createElementNS(ns, 'g'); d.setAttribute('class', 'hm-dot'); d.innerHTML = '<circle class="r" cx="' + m[1] + '" cy="' + m[2] + '" r="5"/><circle class="c" cx="' + m[1] + '" cy="' + m[2] + '" r="4.5"/>'; g.append(d); });
      const P = parts(S[V.s]); if (!P) return; const to = sample(P.line); V.P = to;
      if (how !== 'morph' || calm || !old) return;
      const D = P.line.getAttribute('d'), A = P.area.getAttribute('d'), base = /([\d.]+)Z$/.exec(A)[1], lbl = P.g.querySelectorAll('text');
      lbl.forEach(x => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420 })); [P.dot, ...P.g.querySelectorAll('.pt circle')].forEach(x => x.animate([{ opacity: 0 }, { opacity: 0, offset: .7 }, { opacity: 1 }], { duration: 760 }));
      const put = k => { const e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, d = 'M' + to.map((q, i) => (old[i][0] + (q[0] - old[i][0]) * e).toFixed(1) + ' ' + (old[i][1] + (q[1] - old[i][1]) * e).toFixed(1)).join('L'); P.line.setAttribute('d', d); P.sh.setAttribute('d', d); P.area.setAttribute('d', d + 'L' + to[110][0] + ' ' + base + 'L' + to[0][0] + ' ' + base + 'Z'); };
      put(0); tween(620, k => P.g.isConnected ? put(k) : false, () => { P.line.setAttribute('d', D); P.sh.setAttribute('d', D); P.area.setAttribute('d', A); }); };
    // hold a finger on the graph: the big number becomes that day's, and follows the finger
    const hold = () => { const c = document.getElementById('hm-car'); if (!c) return; let tm = 0, H = null, x0 = 0, y0 = 0;
      const at = x => { const r = H.g.getBoundingClientRect(), n = H.pt.length, fx = (x - r.left) * 350 / r.width, i = Math.max(0, Math.min(n - 1, Math.round((fx - 40) / (296 / Math.max(1, n - 1))))); if (i === H.i) return; H.i = i; const e = H.pt[i], ci = e.querySelector('circle'), [d, v] = e.dataset.tip.split(' · '), X = ci.getAttribute('cx'), Y = ci.getAttribute('cy');
        H.cap.textContent = d; H.v.textContent = v; H.m.innerHTML = '<line x1="' + X + '" x2="' + X + '" y1="8" y2="174"/><circle cx="' + X + '" cy="' + Y + '" r="6"/>'; if (navigator.vibrate) try { navigator.vibrate(5); } catch (e) {} };
      const off = () => { clearTimeout(tm); if (!H) return; H.cap.textContent = H.c0; H.v.textContent = H.v0; H.sl.classList.remove('hm-hold'); H.m.remove(); H = null; };
      c.addEventListener('touchstart', e => { off(); const g = e.target.closest && e.target.closest('svg.lchart'); if (!g || e.touches.length > 1) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
        tm = setTimeout(() => { const sl = g.closest('.hm-sl'), v = sl.querySelector('.v'), cap = sl.querySelector('.c'); if (v._end) { v.textContent = v._end; v._end = ''; } const m = document.createElementNS('http://www.w3.org/2000/svg', 'g'); m.setAttribute('class', 'hm-m'); g.append(m); H = { g, sl, v, cap, m, v0: v.textContent, c0: cap.textContent, pt: [...g.querySelectorAll('.pt')], i: -1 }; sl.classList.add('hm-hold'); at(x0); }, 240); }, { passive: true });
      c.addEventListener('touchmove', e => { const t = e.touches[0]; if (H) { e.preventDefault(); at(t.clientX); } else if (Math.abs(t.clientX - x0) + Math.abs(t.clientY - y0) > 8) clearTimeout(tm); }, { passive: false });
      c.addEventListener('touchend', e => { if (H) e.preventDefault(); off(); }, { passive: false }); c.addEventListener('touchcancel', off); c.addEventListener('contextmenu', e => { if (e.target.closest('svg.lchart')) e.preventDefault(); }); };
    // cards further down come up softly the first time they are seen
    const reveal = () => { if (calm || V.rv || !window.IntersectionObserver) return; V.rv = 1; const io = new IntersectionObserver(L => L.forEach(x => { if (!x.isIntersecting) return; io.unobserve(x.target); if (x.boundingClientRect.top > innerHeight * .6) x.target.animate([{ opacity: 0, transform: 'translateY(26px) scale(.975)' }, { opacity: 1, transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.2,.85,.25,1)' }); }), { threshold: .04 }); ctx.el.querySelectorAll('.hm-g .card').forEach(x => io.observe(x)); };
    // the digits roll into place like a counter; the plain text stands there again when they stop
    const roll = b => { if (!b || calm || b._end) return; const end = b.textContent; if (!/\d/.test(end)) return; b._end = end; b.setAttribute('aria-label', end); const n = end.replace(/\D/g, '').length; let k = 0;
      b.innerHTML = [...end].map(ch => /\d/.test(ch) ? '<i class="hm-od" aria-hidden="true"><i style="--d:' + ch + ';--t:' + (700 + 420 * k++ / Math.max(1, n - 1)) + 'ms"><u>0</u><u>1</u><u>2</u><u>3</u><u>4</u><u>5</u><u>6</u><u>7</u><u>8</u><u>9</u></i></i>' : '<i aria-hidden="true">' + ch + '</i>').join('');
      setTimeout(() => { if (b._end) { b.textContent = b._end; b._end = ''; b.removeAttribute('aria-label'); } }, 1200); };
    const wireTop = an => { const c = document.getElementById('hm-car'); if (!c) return; c.scrollLeft = V.s * c.clientWidth; mark(); strip(); dress(an ? 'open' : ''); move(); hold(); let q = 0; c.addEventListener('scroll', () => { if (!q) q = requestAnimationFrame(() => { q = 0; move(); }); const i = Math.round(c.scrollLeft / Math.max(1, c.clientWidth)); if (i !== V.s) { const dir = i > V.s ? 1 : -1; V.s = i; V.P = null; { const P = parts(c.children[i]); if (P) V.P = sample(P.line); } mark(); const k = document.getElementById('hm-kc'); if (k && V.K[i]) { k.classList.toggle('an', !calm); k.style.setProperty('--dx', dir * 46 + 'px'); AX.set(k, h`${V.K[i]}`); } } }, { passive: true }); };
    const slide = i => { const c = document.getElementById('hm-car'); if (c) c.scrollTo({ left: Math.max(0, Math.min(V.n - 1, i)) * c.clientWidth, behavior: 'smooth' }); };
    const loadAll = async () => { if (V.al || !AX.sto || !AX.sto.all) return; V.al = true; const [L] = await Promise.all([AX.sto.all().catch(() => null), new Promise(r => setTimeout(r, 1500))]); V.al = false; if (!ctx.alive()) return; V.all = L || sto.orders || []; if (phone()) paint(); };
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
      trg(b) { AX.ls.set('hm_grp', b.dataset.v); setR(); V.tn = false; V.how = 'morph'; paint('top'); },
      tvw(b) { V.v = b.dataset.v; V.tn = false; AX.ls.set('hm_view', V.v); paint('top'); },
      tsl(b) { slide(+b.dataset.i); }, tmv(b) { slide(V.s + +b.dataset.d); }, tn() { V.tn = !V.tn; paint('top'); },
      lvo() { const el = ctx.el.querySelector('.hm-live'), open = !el.classList.contains('on'), h0 = el.offsetHeight, go = () => { V.lo = open; paint(); }, E = { duration: 340, easing: 'cubic-bezier(.3,.9,.25,1)' }; if (calm) return go();
        if (open) { go(); const n = ctx.el.querySelector('.hm-live'), l = n.querySelector('.hm-ll'); if (l) l.classList.add('an'); n.animate([{ height: h0 + 'px' }, { height: n.offsetHeight + 'px' }], E); }
        else { el.classList.remove('on'); el.animate([{ height: h0 + 'px' }, { height: '54px' }], Object.assign({ fill: 'forwards' }, E, { duration: 260 })).onfinish = go; } },
      am() { V.am = !V.am; paint(); },
      gran(b) { V.g = b.dataset.v; paint(); },
      gm(b) { V.gm = b.dataset.v; paint(); },
      async refresh(b) { await UI.busy(b, async () => { V.all = null; if (phone()) AX.cache.drop('allorders'); await load(true); if (ctx.alive()) { paint(); AX.refreshAttention && AX.refreshAttention(); UI.toast('Updated'); } }); },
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
    const off = AX.on('attention', list => { if (!ctx.alive()) return off(); const box = document.getElementById('hm-att'); if (box) AX.set(box, pendHtml(list, phone())); });
  }
});
function pendHtml(att, N) {
  att = att || []; const used = new Set(), clear = [];
  const rows = PEND.filter(p => !p[4] || (AX.mods[p[4]] && AX.allowed(AX.mods[p[4]]))).map(([t, sub, go, ic]) => {
    const M = att.filter(a => goPath(a.go) === go || goPath(a.go).startsWith(go + '/') || (go === '#/orders/verify' && goPath(a.go) === '#/orders/verify')); M.forEach(a => used.add(a));
    const n = M.reduce((s, a) => s + (a.count || 0), 0);
    if (N && !n) { clear.push([t.replace(/^Pending |^Unresolved /, ''), go]); return ''; }
    return h`<a class="li click hm-pr" href="${go}" style="color:var(--tx);text-decoration:none"><span class="av sm" style="--c:${n ? '#d97706' : '#10b981'}">${icon(ic, 15)}</span><div class="grow"><div class="t">${t}</div><div class="s">${n ? sub : 'All clear'}</div></div>${n ? h`<span class="pill gold">${n}</span>` : ''}${icon('chevR', 16)}</a>`;
  });
  const other = att.filter(a => !used.has(a) && a.count);
  return h`${rows}${other.length ? h`${N ? '' : h`<div class="md-g" style="padding:10px 14px 2px">Also waiting</div>`}${attHtml(other)}` : ''}${clear.length ? h`<div class="hm-ok">${icon('checkCircle', 16)}<span>${clear.length === rows.length && !other.length ? 'Nothing is waiting. ' : 'All clear: '}${join(clear, ([t, go], i) => h`${i ? ', ' : ''}<a href="${go}">${t}</a>`)}</span></div>` : ''}`;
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
.hm-tt{display:flex;justify-content:center;gap:4px;margin-bottom:14px}.hm-tt button{min-height:44px;padding:0 14px;border:0;background:none;color:var(--mut);font:550 14.5px var(--font);position:relative}.hm-tt .on{color:var(--tx);font-weight:650}.hm-tt{position:relative}.hm-tt button{transition:color .2s var(--ease)}.hm-ul{position:absolute;left:0;bottom:6px;width:20px;height:3px;border-radius:3px;background:var(--pri)}
.hm-tw{position:relative}.hm-car{display:flex;align-items:flex-start;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain}.hm-car::-webkit-scrollbar{display:none}
.hm-sl{flex:0 0 100%;min-width:0;scroll-snap-align:start;scroll-snap-stop:always}.hm-si{display:flex;flex-direction:column;align-items:center;text-align:center}
.hm-sl .c{font-size:14px;color:var(--tx-2)}.hm-sl .v{margin:4px 0 6px;font-size:50px;font-weight:650;line-height:1.1;letter-spacing:-.045em}.hm-sl .s{display:flex;align-items:center;gap:8px;min-height:22px;font-size:13px;color:var(--mut)}
.hm-tg{width:100%;margin-top:18px;min-height:200px;text-align:left}.hm-t0{padding:76px 0;margin:0;text-align:center;color:var(--mut)}
.hm-ta{position:absolute;z-index:2;top:22px;display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:50%;background:none;color:var(--tx-2)}.hm-ta.l{left:-4px}.hm-ta.r{right:-4px}.hm-ta[disabled]{opacity:.2}
.hm-si{will-change:transform,opacity}
@keyframes hm-up{from{opacity:0;transform:translateY(14px) scale(.98)}}@keyframes hm-grow{from{transform:scaleY(0)}}
/* own colour of the open page, and a soft light behind the number */
.hm-top{--ac:#6B52C9;position:relative}.hm-top:before{content:"";position:absolute;z-index:-1;inset:-110px -16px auto;height:560px;pointer-events:none;background:radial-gradient(49% 46% at 50% 46%,color-mix(in srgb,color-mix(in srgb,var(--ac) 42%,#fff) 62%,transparent),transparent);animation:hm-br 7s ease-in-out infinite alternate}
.hm-tr{--pri:var(--ac);--pri-soft:color-mix(in srgb,var(--ac) 13%,#fff)}.hm-ul{background:var(--ac)}
.hm-sl{--pri:#6B52C9}.hm-sl[data-t=Orders]{--pri:#2F67D1}.hm-sl[data-t=Students]{--pri:#12805C}
@keyframes hm-br{from{transform:scale(.94);opacity:.75}to{transform:scale(1.08) translateY(8px);opacity:1}}
.hm-sl svg.lchart{overflow:visible;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}.hm-sl .lchart path[stroke]{stroke-width:2.6}.hm-sl .lchart .hm-sh{stroke-width:7;opacity:.13;transform:translateY(7px)}
.ax-page.enter .hm-n .hm-sl .chart,.ax-page.enter .hm-n .hm-k .chart{animation:none}
.hm-dot .c{fill:var(--pri);stroke:#fff;stroke-width:2.5}.hm-dot .r{fill:var(--pri);transform-box:fill-box;transform-origin:center;animation:hm-pu 2.2s ease-out infinite}.hm-dot,.hm-m{pointer-events:none}@keyframes hm-pu{0%{transform:scale(1);opacity:.45}80%,100%{transform:scale(3.6);opacity:0}}
.hm-m line{stroke:var(--pri);stroke-width:1.2;opacity:.5}.hm-m circle{fill:var(--pri);stroke:#fff;stroke-width:3}.hm-sl .c,.hm-sl .s{transition:color .2s,opacity .2s}.hm-hold .s,.hm-hold .hm-dot{opacity:0}.hm-hold .c{color:var(--pri);font-weight:600}
.hm-sl .v{font-variant-numeric:tabular-nums lining-nums;white-space:nowrap}.hm-sl .v>i{font-style:normal}.hm-od{display:inline-block;height:1.1em;overflow:hidden;vertical-align:bottom;-webkit-mask:linear-gradient(transparent,#000 14%,#000 86%,transparent);mask:linear-gradient(transparent,#000 14%,#000 86%,transparent)}.hm-od>i{display:block;font-style:normal;transform:translateY(calc(var(--d) * -1.1em));animation:hm-od var(--t) cubic-bezier(.16,.9,.2,1) backwards}.hm-od u{display:block;height:1.1em;line-height:1.1;text-decoration:none}@keyframes hm-od{from{transform:translateY(0)}}
.hm-n .kpi{overflow:hidden;transition:transform .35s cubic-bezier(.3,1.5,.5,1)}.hm-n a.kpi:active{transform:scale(.96)}.hm-tr button:active{transform:scale(.94)}
.hm-sp{position:absolute;right:0;bottom:0;width:52%;height:44px;color:#B9A9FF;opacity:.75;-webkit-mask:linear-gradient(90deg,transparent,#000 45%);mask:linear-gradient(90deg,transparent,#000 45%)}.hm-sp svg{width:100%;height:100%;display:block}
.hm-mt{position:absolute;left:0;right:0;bottom:0;height:4px;background:rgba(10,10,10,.06)}.hm-mt i{display:block;height:100%;border-radius:0 4px 4px 0;background:currentColor;opacity:.55}.hm-k.an .hm-mt i{transform-origin:left;animation:hm-gx .9s .2s cubic-bezier(.2,.9,.3,1) backwards}@keyframes hm-gx{from{transform:scaleX(0)}}
.hm-k.an .hero:after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(105deg,transparent 40%,rgba(255,255,255,.16) 50%,transparent 60%);transform:translateX(100%);animation:hm-sn 1.1s .35s ease-out backwards}@keyframes hm-sn{from{transform:translateX(-100%)}}
.hm-sk{display:flex;flex-direction:column;align-items:center;gap:16px;margin:16px 0 24px}.hm-sk i{display:block;margin:0}
@keyframes hm-cd{from{opacity:0;transform:translate(var(--dx,0),12px) scale(.96)}}
@media (prefers-reduced-motion:reduce){.hm-top:before,.hm-dot .r{animation:none}.hm-dot .r{opacity:0}}
.hm-top.an .hm-tt,.hm-top.an .hm-tr{animation:hm-up .5s var(--ease) backwards}.hm-top.an .hm-tr{animation-delay:.12s}
.hm-tg.an .bv{transform-origin:bottom;animation:hm-grow .5s cubic-bezier(.2,.9,.3,1) backwards}.hm-tg.an .hm-tn>div{animation:hm-up .35s var(--ease) backwards}
.hm-k.an>*{animation:hm-cd .5s cubic-bezier(.2,1.1,.3,1) backwards}.hm-k.an>:nth-child(2){animation-delay:.05s}.hm-k.an>:nth-child(3){animation-delay:.1s}.hm-k.an>:nth-child(4){animation-delay:.15s}
.hm-ll.an>*{animation:hm-up .3s var(--ease) backwards}
.hm-tn>div{display:flex;justify-content:space-between;align-items:center;min-height:44px;border-bottom:1px solid var(--line);font-size:14.5px}.hm-tn b{font-weight:600}
.hm-tr{display:flex;align-items:center;gap:4px;margin-top:18px;padding:4px;border-radius:999px;background:var(--mglass);border:1px solid var(--mglass-brd);-webkit-backdrop-filter:var(--blur);backdrop-filter:var(--blur)}
.hm-tr span{display:flex}.hm-tr span:first-child{flex:1}.hm-tr i{width:1px;height:20px;background:var(--line-2)}
.hm-tr button{flex:1;height:44px;padding:0;border:0;border-radius:999px;background:none;color:var(--tx-2);font:550 13.5px var(--font)}.hm-tr span{position:relative}.hm-tr button{position:relative;z-index:1;transition:color .25s var(--ease)}.hm-tr .on{color:var(--on-ink)}.hm-pl{position:absolute;left:0;top:0;width:33.3333%;height:100%;border-radius:999px;background:var(--ink);transition:transform .38s cubic-bezier(.3,1.25,.5,1)}.hm-pl.ic2{background:var(--pri-soft)}
.hm-tr .ic{flex:none;display:grid;place-items:center;width:44px;color:var(--mut)}.hm-tr .ic.on{color:var(--pri)}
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
