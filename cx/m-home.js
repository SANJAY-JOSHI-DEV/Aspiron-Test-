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

AX.mod({
  id: 'home', title: 'Command centre', short: 'Home', icon: 'home', group: '', order: 1, perm: 'any',
  async render(ctx) {
    const me = AX.session.me || {};
    const first = String(me.name || 'Owner').split(' ')[0];
    const V = { r: RANGES.some(x => x[0] === AX.ls.get('hm_rng', '30')) ? AX.ls.get('hm_rng', '30') : '30', g: null, gm: 'new' };
    V.g = autoGran(V.r);
    const head = () => ctx.head({ title: greet() + ', ' + first,
      lead: new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + (UI.isPhone() ? '' : ' · Here’s what’s happening across Aspiron Education today.'),
      actions: UI.isPhone() ? h`<button class="btn keep hm-rgb" data-act="rngs">${(RANGES.find(x => x[0] === V.r) || RANGES[1])[1]} ${icon('chevD', 14)}</button>` : h`<div class="seg hm-rng" role="radiogroup" aria-label="Date range">${join(RANGES, ([v, l]) => h`<button type="button" data-act="rng" data-v="${v}" class="${V.r === v ? 'on' : ''}" role="radio" aria-checked="${V.r === v ? 'true' : 'false'}">${l}</button>`)}</div>
        <button class="btn hm-rf" data-act="refresh" data-busy="Refreshing…" aria-label="Refresh" data-tip="Refresh the numbers">${icon('refresh', 16)}</button>
        <span class="hm-qa">${AX.can('content', 'manage') ? h`<button class="btn" data-act="newTest">${icon('plus', 16)} New test</button>` : ''}${AX.can('store') ? h`<a class="btn pri" href="#/orders/verify">${icon('checkCircle', 16)} Verify payments</a>` : ''}</span>` });
    head();
    AX.set(ctx.el, h`<div id="hm-live"></div>${UI.skeleton(6, 'kpi')}<div class="hm-g mt16"><div class="card">${UI.skeleton(5)}</div><div class="card">${UI.skeleton(5)}</div></div>`);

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

    const paint = () => {
      const now = Date.now(), R = +V.r, from = now - R * DAY, prevFrom = now - 2 * R * DAY;
      const orders = sto && sto.ok ? (sto.orders || []) : [];
      const paid = orders.filter(x => x.status === 'paid');
      // all money received (approved orders + payments added by hand) by the day it was paid — same as the Payments page
      const money = pay && pay.ok ? AX.money.build(pay, []).rows().map(x => ({ at: x.at, amount: x.amount, k: x.what || 'Added by hand', nt: x.k !== 'store' })) : paid.map(x => ({ at: ms_(x.paid_at || x.created_at), amount: Number(x.amount) || 0, k: x.item_title }));
      const sumIn = (L, a0, b0, f) => L.reduce((s, r) => s + (r.at >= a0 && r.at < b0 ? f(r) : 0), 0);
      const rev = sumIn(money, from, now + 1, r => r.amount || 0), revPrev = sumIn(money, prevFrom, from, r => r.amount || 0);
      const students = stu && stu.ok ? (stu.students || []).filter(s => s.status !== 'pending') : null;
      const regs = students ? students.map(s => ({ at: ms_(s.created) })) : [];
      const t0 = new Date(); t0.setHours(0, 0, 0, 0);
      const oAt = x => ms_(x.created_at), todayO = orders.filter(x => oAt(x) >= +t0).length, yestO = orders.filter(x => oAt(x) >= +t0 - DAY && oAt(x) < +t0).length;
      const tests = (cat && cat.ok ? cat.tests : []) || [], series = (cat && cat.ok ? cat.series : []) || [];
      const liveNow = tests.filter(t => t.active && t.opens_at && ms_(t.opens_at) <= now && t.closes_at && ms_(t.closes_at) > now);   // no end = "Open" in Test studio, not live
      const soon = tests.filter(t => t.active && t.opens_at && ms_(t.opens_at) > now).sort((x, y) => ms_(x.opens_at) - ms_(y.opens_at));
      const done = tests.filter(t => t.active && t.closes_at && ms_(t.closes_at) <= now);
      const resWait = tests.filter(t => t.result_at && ms_(t.result_at) > now && (!t.opens_at || ms_(t.opens_at) <= now));
      const RL = (RANGES.find(x => x[0] === V.r) || [0, ''])[1];

      // B — six KPIs (only those this user may see; no made-up numbers)
      const K = [];
      if (canStu || o) { const tot = students ? students.length : o ? o.students : null, nw = students ? regs.filter(r => r.at >= from).length : null, nwP = students ? regs.filter(r => r.at >= prevFrom && r.at < from).length : null;
        K.push(UI.kpi({ hero: true, label: 'Total Students', value: tot == null ? '—' : fmt.num(tot), icon: 'users', go: canStu ? '#/students' : null, delta: nw != null ? pctCh(nw, nwP) : null, foot: nw != null ? '+' + fmt.num(nw) + ' new · ' + RL : '' })); }
      if (o) K.push(UI.kpi({ label: 'Active Students', value: fmt.num(o.active7), icon: 'activity', tone: 'info', go: canStu ? '#/students' : null, foot: 'last 7 days · ' + AX.fmt.pct(o.active7, o.students) + ' of all' }));
      if (canStore || canPay) K.push(UI.kpi({ label: 'Total Revenue', value: fmt.inr(rev), icon: 'rupee', go: canPay ? '#/payments' : '#/store', delta: pctCh(rev, revPrev), foot: RL + (revPrev ? ' · vs previous' : '') }));
      if (canStore) K.push(UI.kpi({ label: 'Today’s Orders', value: fmt.num(todayO), icon: 'cart', tone: 'vio', go: '#/orders/all', delta: yestO ? pctCh(todayO, yestO) : null, foot: yestO ? 'vs yesterday (' + yestO + ')' : 'none yesterday' }));
      if (cat && cat.ok) K.push(UI.kpi({ label: 'Active Test Series', value: fmt.num(series.filter(s => s.active !== false).length), icon: 'layers', go: AX.can('content') ? '#/tests' : null, foot: liveNow.length ? liveNow.length + ' test' + (liveNow.length > 1 ? 's' : '') + ' live now' : fmt.plural(tests.filter(t => t.active).length, 'test') }));
      if (doubts != null) K.push(UI.kpi({ label: 'Pending Doubts', value: fmt.num(doubts), icon: 'msg', tone: doubts ? 'warn' : '', go: '#/doubts?f=open', foot: doubts ? 'waiting for an answer' : 'all answered' }));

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
      const ordCard = () => h`<div class="hm-stats">${join([['Total', inR.length, ''], ['Completed', inR.filter(x => seg(x) === 'done').length, 'ok'], ['Pending', inR.filter(x => seg(x) === 'pend').length, 'warn'], ['Failed', inR.filter(x => seg(x) === 'rej').length, 'bad']], ([l, v, tn]) => h`<div><b class="num ${tn}">${fmt.num(v)}</b><span>${l}</span></div>`)}</div>
        <div class="list hm-ol">${orders.length ? join(orders.slice().sort((x, y) => oAt(y) - oAt(x)).slice(0, 5), x => h`<button type="button" class="li click" data-act="ord" data-code="${x.code}"><div class="grow"><div class="t ell">${x.name || 'Student'}</div><div class="s ell">${x.item_title || ''} · ${fmt.ago(oAt(x))}</div></div><b class="num sm">${fmt.inr(x.amount)}</b>${UI.pill(seg(x) === 'done' ? 'Paid' : seg(x) === 'rej' ? 'Failed' : oSeg(x) === 'verify' ? 'To verify' : 'Pending', seg(x) === 'done' ? 'ok' : seg(x) === 'rej' ? 'bad' : 'gold')}</button>`) : UI.empty({ icon: 'cart', title: 'No orders yet' })}</div>`;
      // F — examinations
      const testRow = (t, kind) => h`<a class="li click" href="#/tests" style="color:var(--tx);text-decoration:none" data-act="test" data-id="${t.id}">
        <span class="av sm" style="--c:${kind === 'live' ? '#10b981' : kind === 'res' ? '#d97706' : '#6366f1'}">${icon(kind === 'live' ? 'live' : kind === 'res' ? 'clock' : 'calendar', 15)}</span>
        <div class="grow"><div class="t ell">${t.title}</div><div class="s">${kind === 'live' ? 'Live now' + (t.closes_at ? ' · ends ' + fmt.time(t.closes_at) : '') : kind === 'res' ? 'Result & answer key ' + fmt.dt(t.result_at) : fmt.dt(t.opens_at)}</div></div>
        ${kind === 'live' ? h`<span class="pill ok"><span class="live-dot"></span> Live</span>` : kind === 'res' ? UI.pill('Result pending', 'gold') : UI.pill('Upcoming', 'info')}</a>`;
      const exCard = () => h`<div class="hm-stats">${join([['Upcoming', soon.length, 'info'], ['Live', liveNow.length, 'ok'], ['Completed', done.length, ''], ['Attempts · 7d', o ? o.week : '—', '']], ([l, v, tn]) => h`<div><b class="num ${tn}">${typeof v === 'number' ? fmt.num(v) : v}</b><span>${l}</span></div>`)}</div>
        <div class="list">${liveNow.length + soon.length + resWait.length ? h`${join(liveNow.slice(0, 3), t => testRow(t, 'live'))}${join(resWait.slice(0, 3), t => testRow(t, 'res'))}${join(soon.slice(0, 5), t => testRow(t, 'soon'))}` : UI.empty({ icon: 'calendar', title: 'Nothing scheduled', text: 'Scheduled and live tests show up here.' })}</div>`;
      // H — recent activity: student activity + orders and payments, newest first
      const actIcon = { result: 'trophy', start: 'play', request: 'userPlus', join: 'user', report: 'flag', order: 'cart', paid: 'checkCircle' };
      const actText = it => it.k === 'result' ? h`<b>${it.name}</b> finished <b>${it.title}</b> · ${it.score}/${it.max}${it.late ? ' (late)' : ''}`
        : it.k === 'start' ? h`<b>${it.name}</b> started <b>${it.title}</b>` : it.k === 'request' ? h`<b>${it.name}</b> asked for access`
        : it.k === 'join' ? h`New student registered: <b>${it.name}</b>` : it.k === 'report' ? h`<b>${it.name}</b> reported Q${it.q} in <b>${it.title}</b>`
        : it.k === 'order' ? h`New order: <b>${it.name}</b> · ${it.title} · ${fmt.inr(it.amount)}` : it.k === 'paid' ? h`Payment completed: <b>${it.name}</b> · ${fmt.inr(it.amount)}` : h`<b>${it.name || ''}</b> ${it.k}`;
      const feed = [...((a && a.items) || []).map(x => Object.assign({}, x, { at: ms_(x.at) })),
        ...orders.slice(0, 60).map(x => ({ k: 'order', name: x.name, title: x.item_title || '', amount: x.amount, at: oAt(x) })),
        ...paid.slice(0, 60).filter(x => x.paid_at).map(x => ({ k: 'paid', name: x.name, amount: x.amount, at: ms_(x.paid_at) }))].filter(x => x.at).sort((x, y) => y.at - x.at).slice(0, 10);
      const actCard = () => h`<div class="list">${feed.length ? join(feed, it => h`<div class="li"><span class="av sm" style="--c:${AX.u.hue(it.k)}">${icon(actIcon[it.k] || 'activity', 15)}</span><div class="grow sm">${actText(it)}</div><span class="xs mut" style="white-space:nowrap">${fmt.ago(it.at)}</span></div>`) : UI.empty({ icon: 'activity', title: 'Quiet for now' })}</div>`;

      const card = (id, title, ic, body, extra, cls) => h`<section class="card hm-c ${cls || ''}" id="${id}"><div class="card-h">${icon(ic)}<h3>${title}</h3><span class="grow"></span>${extra || ''}</div><div class="hm-cb">${body}</div></section>`;
      const liveCard = t => h`<a class="card hm-lc" style="color:var(--tx)" href="${canRes ? '#/live/' + encodeURIComponent(t.id) : '#/tests'}" data-lc="${t.id}">
        <div class="hm-lser ell">${icon('layers', 13)} <span class="ell">${(series.find(y => y.id === t.series_id) || {}).title || 'Test'}</span></div>
        <div class="hm-lt"><span class="live-dot"></span><b class="ell" title="${t.title}">${t.title}</b></div>
        <div class="xs mut">${t.closes_at ? 'Ends ' + fmt.time(t.closes_at) : 'Open now'}${t.duration ? ' · ' + t.duration + ' min' : ''}</div>
        ${canRes ? h`<div class="hm-lnums"><span><b data-lcn="writing">–</b><em>Writing</em></span><span><b data-lcn="done">–</b><em>Submitted</em></span><span><b data-lcn="waiting">–</b><em>Not started</em></span></div><div class="hm-lbar"><i class="done" data-lcb="done"></i><i class="writing" data-lcb="writing"></i></div>` : ''}</a>`;
      const liveBox = liveNow.length ? h`<div class="hm-livebox"><div class="hm-lhead"><span class="live-dot"></span><b class="hm-ln">Live now</b><span class="mut sm hm-lc2">${fmt.plural(liveNow.length, 'test')}<span class="hm-lsr"> · ${fmt.plural(new Set(liveNow.map(t => t.series_id)).size, 'series', 'series')}</span></span><span class="grow"></span>${canRes ? h`<button class="btn xs ghost" data-act="lvref" title="Refresh the numbers" aria-label="Refresh the live numbers">${icon('refresh', 13)}</button><a class="btn xs ghost" href="#/live">Live monitor ${icon('chevR', 13)}</a>` : ''}</div><div class="hm-lg" data-c="${liveNow.length}">${join(liveNow.slice(0, 6), liveCard)}</div>${liveNow.length > 6 ? h`<div class="row center mt8"><a class="btn xs" href="#/live">+${liveNow.length - 6} more in Live monitor ${icon('chevR', 13)}</a></div>` : ''}</div>` : '';

      if (UI.isPhone()) {
        // phones: tiles on one screen; each tile opens the full block in a sheet
        const att = AX.getAttention ? AX.getAttention() : [], wait = att.reduce((s, x) => s + (x.count || 0), 0), note = AX.attNote ? AX.attNote() : '';
        const nw = students ? regs.filter(r => r.at >= from).length : null, tot = students ? students.length : o ? o.students : null;
        const sp = fill(buckets(V.g, R), money, r => r.amount || 0), mx = Math.max(1, ...sp.map(d => d.value)), X = i => (i * 320 / Math.max(1, sp.length - 1)).toFixed(1), Y = v => (58 - v * 50 / mx).toFixed(1);
        const ln = sp.map((d, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(d.value)).join('');
        const tile = (act, c, ic, l, v, sub, id) => h`<button type="button" class="pk-t pk-${c}" data-act="sheet" data-k="${act}"><span class="q"><i>${icon(ic)}</i>${l}</span><b class="n" ${id ? raw(`id="${id}"`) : ''}>${v}</b><small ${id ? raw(`id="${id}s"`) : ''}>${sub}</small></button>`;
        const small = (act, c, l, v) => h`<button type="button" class="pk-t sm pk-${c}" data-act="sheet" data-k="${act}"><small>${l}</small><b class="n">${v}</b></button>`;
        const row = (act, c, ic, t, sub) => h`<button type="button" class="pk-r" data-act="sheet" data-k="${act}"><span class="pk-i pk-${c}">${icon(ic)}</span><span class="g"><b>${t}</b><small>${sub}</small></span>${icon('chevR', 16)}</button>`;
        const f0 = feed[0], nx = soon[0] || resWait[0];
        V.sheets = {
          rev: ['Revenue', () => UI.chart.pro({ id: 'home-rev', money: true, rows: money.map(x => ({ at: x.at, v: x.amount || 0, k: x.k, nt: x.nt })) }), canPay ? ['#/payments', 'Open Payments'] : ['#/store', 'Open Store']],
          live: [liveNow.length ? fmt.plural(liveNow.length, 'test') + ' live' : 'Live tests', () => h`<p class="pk-m" style="margin-bottom:8px">${a ? fmt.num(a.writing || 0) + ' writing · ' + fmt.num(a.online || 0) + ' online in the last 10 min' : ''}</p>${liveNow.length ? h`<div class="pk-c">${join(liveNow, t => h`<a class="pk-r" style="display:block" href="${canRes ? '#/live/' + encodeURIComponent(t.id) : '#/tests'}" data-close data-lc="${t.id}"><span style="display:flex;align-items:center;gap:8px"><span class="g"><b>${t.title}</b><small>${[(series.find(y => y.id === t.series_id) || {}).title, 'ends ' + fmt.time(t.closes_at)].filter(Boolean).join(' · ')}</small></span>${icon('chevR', 16)}</span>${canRes ? h`<span class="pk-meter"><i data-lcb="writing"></i><u data-lcb="done"></u></span><span class="pk-m" style="display:flex;gap:12px;margin-top:6px"><span><b data-lcn="writing">–</b> writing</span><span><b data-lcn="done">–</b> submitted</span><span><b data-lcn="waiting">–</b> not started</span></span>` : ''}</a>`)}</div>` : UI.empty({ icon: 'live', title: 'No test is live', text: nx ? 'Next: ' + nx.title : '' })}`, canRes ? ['#/live', 'Open Live monitor'] : null],
          pend: ['Pending work', () => h`<div class="list" id="hm-att">${pendHtml(AX.getAttention ? AX.getAttention() : [])}</div>`, null],
          stu: ['Students', () => h`<div class="pk-g2" style="margin-bottom:12px"><div class="pk-t sm pk-lav"><small>Total</small><b class="n">${tot == null ? '—' : fmt.num(tot)}</b></div><div class="pk-t sm pk-grn"><small>Active, last 7 days</small><b class="n">${o ? fmt.num(o.active7) : '—'}</b></div></div>${students ? UI.chart.pro({ id: 'home-stu', title: 'New students', rows: regs.map(x => ({ at: x.at, v: 1 })) }) : grCard()}`, canStu ? ['#/students', 'Open Students'] : null],
          ord: ['Orders', () => h`${UI.chart.pro({ id: 'home-ord', title: 'Orders', rows: orders.map(x => ({ at: oAt(x), v: 1, k: x.item_title })) })}<div class="mt16">${ordCard()}</div>`, ['#/orders/all', 'Open Orders']],
          att: ['Test attempts', () => o ? h`<div class="card"><div class="day-read" id="hm-ar"><span class="mut sm">${(o.days || []).length ? o.days[o.days.length - 1].d : ''}</span><b>${fmt.num(((o.days || [])[(o.days || []).length - 1] || {}).n || 0)}</b><span class="mut sm">attempts · tap a day</span></div>${UI.chart.bars((o.days || []).map(d => ({ label: d.d, value: d.n })), { pick: true, sel: (o.days || []).length - 1, label: 'Attempts per day' })}</div>${(o.top || []).length ? h`<div class="pk-h">Most attempted tests</div><div class="pk-c">${join(o.top.slice(0, 5), (t, i) => h`<button type="button" class="pk-r" data-act="ana" data-id="${t.id}"><span class="pk-i pk-vio">${i + 1}</span><span class="g"><b>${t.title}</b><small>${fmt.num(t.students)} students · ${fmt.num(t.attempts)} attempts</small></span><b>${t.avg_pct == null ? '—' : Math.round(t.avg_pct) + '%'}</b></button>`)}</div>` : ''}` : '', canRes ? ['#/results', 'Open Results'] : null],
          exam: ['Examinations', exCard, AX.can('content') ? ['#/tests', 'Open Test studio'] : null],
          act: ['Recent activity', actCard, null]
        };
        const minis = [tot != null ? small('stu', 'lav', 'Students', fmt.num(tot)) : '', canStore ? small('ord', 'pink', 'Orders today', fmt.num(todayO)) : '', o ? small('att', 'blue', 'Attempts, 7 d', fmt.num((o.days || []).reduce((s, d) => s + (d.n || 0), 0))) : ''].filter(Boolean);
        const rows = [cat && cat.ok ? row('exam', 'vio', 'calendar', nx ? (soon[0] ? 'Next: ' : 'Result: ') + nx.title : 'Examinations', nx ? fmt.dt(soon[0] ? nx.opens_at : nx.result_at) : fmt.plural(tests.filter(t => t.active).length, 'test') + ', nothing scheduled') : '',
          f0 ? row('act', 'yel', actIcon[f0.k] || 'activity', actText(f0), fmt.ago(f0.at)) : '',
          doubts != null ? h`<a class="pk-r" href="#/doubts?f=open"><span class="pk-i pk-blue">${icon('msg')}</span><span class="g"><b>${doubts ? fmt.plural(doubts, 'doubt') + ' to answer' : 'Doubts'}</b><small>${doubts ? 'Students are waiting' : 'All answered'}</small></span>${icon('chevR', 16)}</a>` : '',
          cat && cat.ok && AX.can('content') ? h`<a class="pk-r" href="#/tests"><span class="pk-i pk-grn">${icon('layers')}</span><span class="g"><b>${fmt.plural(series.filter(s => s.active !== false).length, 'active series', 'active series')}</b><small>Open Test studio</small></span>${icon('chevR', 16)}</a>` : ''].filter(Boolean);
        AX.set(ctx.el, h`<div class="pk hm-ph">
          ${canStore || canPay ? h`<button type="button" class="pk-hero" data-act="sheet" data-k="rev"><span class="pk-h" style="padding:0">Revenue<span class="grow"></span>${delta(pctCh(rev, revPrev))}</span><b class="n">${fmt.inr(rev)}</b><span class="pk-m">${RL}${revPrev ? ' · previous ' + fmt.inr(revPrev) : ''}</span><svg class="sp" viewBox="0 0 320 60" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="hmg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--pri)" stop-opacity=".28"/><stop offset="1" stop-color="var(--pri)" stop-opacity="0"/></linearGradient></defs><path d="${ln}L320 60L0 60Z" fill="url(#hmg)"/><path d="${ln}" fill="none" stroke="var(--pri)" stroke-width="2.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg></button>` : ''}
          <div class="pk-g2">${cat && cat.ok ? tile('live', 'grn', 'live', 'Live tests', fmt.num(liveNow.length), a ? fmt.num(a.writing || 0) + ' writing now' : liveNow.length ? 'Tap to see' : 'None now') : ''}${tile('pend', 'yel', 'bell', 'Pending', fmt.num(wait), wait ? 'Tap to see' : note || 'All clear', 'hm-pw')}</div>
          ${minis.length ? h`<div class="pk-g3" style="grid-template-columns:repeat(${minis.length},minmax(0,1fr))">${minis}</div>` : ''}
          ${rows.length ? h`<div class="pk-c">${rows}</div>` : ''}
        </div>`);
        V.liveNow = liveNow; return;
      }
      AX.set(ctx.el, h`
        ${a ? h`<div class="hm-strip"><span class="hm-sc"><span class="live-dot"></span><b>${fmt.num(a.writing || 0)}</b><span class="mut sm">writing a test now</span></span><span class="hm-sc"><b>${fmt.num(a.online || 0)}</b><span class="mut sm">online in the last 10 min</span></span>${canRes && !liveNow.length ? h`<a class="btn xs ghost" href="#/live">${icon('live', 14)} Live monitor</a>` : ''}</div>` : ''}
        ${liveBox}
        ${K.length ? h`<div class="kpis hm-k">${K}</div>` : ''}
        <div class="hm-g mt16">
          <div class="hm-col">
          ${canStore || canPay ? card('hm-rev', 'Revenue', 'chart', revCard(), h`<div class="seg sm" role="radiogroup" aria-label="Group by">${join(GRAN, ([v, l]) => h`<button type="button" data-act="gran" data-v="${v}" class="${V.g === v ? 'on' : ''}" role="radio" aria-checked="${V.g === v ? 'true' : 'false'}">${l}</button>`)}</div>`, 'hm-revc') : ''}
            <div class="hm-pair">
          ${canStu ? card('hm-gr', 'Student growth', 'users', grCard(), h`<div class="seg sm">${join([['new', 'New'], ['total', 'Total']], ([v, l]) => h`<button type="button" data-act="gm" data-v="${v}" class="${V.gm === v ? 'on' : ''}">${l}</button>`)}</div>`) : ''}
          ${canStore ? card('hm-ord', 'Orders overview', 'cart', ordCard(), h`<a class="btn xs ghost" href="#/orders/all">View all ${icon('chevR', 13)}</a>`) : ''}
            </div>
          ${a || orders.length ? card('hm-act', 'Recent activity', 'activity', actCard(), '') : ''}
          ${o && (o.top || []).length ? card('hm-top', 'Most attempted tests', 'trophy', h`<div class="list">${join(o.top.slice(0, 5), (t, i) => h`<div class="li ${canRes ? 'click' : ''}" data-act="ana" data-id="${t.id}"><span class="av sm" style="--c:${['#6366f1', '#94a3b8', '#b45309', '#14b8a6', '#8b5cf6'][i]}">${i + 1}</span><div class="grow"><div class="t ell">${t.title}</div><div class="s">${fmt.num(t.students)} students · ${fmt.num(t.attempts)} attempts</div></div><div style="width:90px"><div class="bar-meter"><i style="width:${Math.round(t.avg_pct || 0)}%"></i></div><div class="xs mut mt4" style="text-align:right">${t.avg_pct == null ? '—' : Math.round(t.avg_pct) + '% avg'}</div></div></div>`)}</div>`) : ''}
          ${o ? card('hm-att7', 'Test attempts · last 7 days', 'bars', h`<div class="day-read" id="hm-ar"><span class="mut sm">${(o.days || []).length ? o.days[o.days.length - 1].d : ''}</span><b>${fmt.num(((o.days || [])[(o.days || []).length - 1] || {}).n || 0)}</b><span class="mut sm">attempts · tap a day</span></div>${UI.chart.bars((o.days || []).map(d => ({ label: d.d, value: d.n })), { pick: true, sel: (o.days || []).length - 1, label: 'Attempts per day' })}`, h`<b class="num">${fmt.num((o.days || []).reduce((s, d) => s + (d.n || 0), 0))}</b>`) : ''}
          </div>
          <div class="hm-col">
          ${card('hm-pend', 'Pending actions', 'bell', h`<div class="list" id="hm-att">${pendHtml(AX.getAttention ? AX.getAttention() : [])}</div>`, h`<button class="btn xs ghost" data-act="ref" aria-label="Refresh">${icon('refresh', 13)}</button>`)}
          ${cat && cat.ok ? card('hm-ex', 'Examinations', 'calendar', exCard(), AX.can('content') ? h`<a class="btn xs ghost" href="#/tests">Studio ${icon('chevR', 13)}</a>` : '') : ''}
          </div>
        </div>
        ${!o && !a && !K.length ? h`<div class="card mt16">${UI.empty({ icon: 'lock', tone: 'lock', title: 'Welcome', text: 'Your access is limited. Use the menu to open the parts you can work on.' })}</div>` : ''}`);
      loadLive(false, liveNow);
    };
    // live numbers: each live test once, from the cache the Live monitor uses (nothing is polled on Home)
    const fillLive = (t) => {
      const c = AX.live && AX.live.get(t.id), el = document.querySelector('[data-lc="' + t.id + '"]'); if (!c || !el) return;
      const n = AX.live.counts(c.x, t.id), set = (k, v) => { const b = el.querySelector('[data-lcn=' + k + ']'); if (b) b.textContent = fmt.num(v); };
      set('writing', n.writing); set('done', n.done); set('waiting', n.waiting);
      const bd = el.querySelector('[data-lcb=done]'), bw = el.querySelector('[data-lcb=writing]');
      if (bd) bd.style.width = (n.el ? n.done * 100 / n.el : 0) + '%'; if (bw) bw.style.width = (n.el ? n.writing * 100 / n.el : 0) + '%';
    };
    const openSheet = k => {
      const S = V.sheets && V.sheets[k]; if (!S) return;
      const [title, body, link] = S;
      const m = UI.modal({ title, size: 'narrow', body: h`<div class="hm-sh">${body()}</div>`, foot: link ? h`<a class="btn pri block" href="${link[0]}" data-close>${link[1]}</a>` : null,
        onOpen(el) { AX.act(el, Object.assign({}, handlers, { gran(b) { V.g = b.dataset.v; paint(); AX.set(el.querySelector('.hm-sh'), V.sheets[k][1]()); }, gm(b) { V.gm = b.dataset.v; paint(); AX.set(el.querySelector('.hm-sh'), V.sheets[k][1]()); } })); } });
      if (k === 'live') loadLive(false, V.liveNow);
      return m;
    };
    const loadLive = async (force, liveNow) => { V.live = liveNow || V.live || []; if (canRes && AX.live && V.live.length) { await AX.live.prep(cat); if (!ctx.alive()) return; V.live.slice(0, UI.isPhone() ? 20 : 6).forEach(t => { fillLive(t); if (force || !AX.live.fresh(t.id, 30000)) AX.live.pull(t.id).then(() => { if (ctx.alive()) fillLive(t); }); }); } };
    paint();
    const handlers = {
      sheet(b) { openSheet(b.dataset.k); },
      rngs(b) { UI.menu(b, RANGES.map(([v, l]) => ({ label: l, icon: V.r === v ? 'check' : 'calendar', fn: () => handlers.rng({ dataset: { v } }) })).concat({ label: 'Refresh numbers', icon: 'refresh', fn: () => handlers.refresh(b) })); },
      rng(b) { V.r = b.dataset.v; V.g = autoGran(V.r); AX.ls.set('hm_rng', V.r); head(); paint(); },
      gran(b) { V.g = b.dataset.v; paint(); },
      gm(b) { V.gm = b.dataset.v; paint(); },
      async refresh(b) { await UI.busy(b, async () => { await load(true); if (ctx.alive()) { paint(); AX.refreshAttention && AX.refreshAttention(); UI.toast('Updated'); } }); },
      newTest() { if (AX.openTest) AX.openTest(null); else AX.go('tests'); },
      lvref() { loadLive(true); },
      async ref(b) { await UI.busy(b, () => AX.refreshAttention()); },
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
    const off = AX.on('attention', list => { if (!ctx.alive()) return off(); const box = document.getElementById('hm-att'); if (box) AX.set(box, pendHtml(list)); const w = document.getElementById('hm-pw'); if (w) { const n = list.reduce((s, x) => s + (x.count || 0), 0); w.textContent = fmt.num(n); const ws = document.getElementById('hm-pws'); if (ws) ws.textContent = n ? 'Tap to see' : (AX.attNote && AX.attNote()) || 'All clear'; } });
  }
});
function pendHtml(att) {
  att = att || []; const used = new Set();
  const rows = PEND.filter(p => !p[4] || (AX.mods[p[4]] && AX.allowed(AX.mods[p[4]]))).map(([t, sub, go, ic]) => {
    const M = att.filter(a => goPath(a.go) === go || goPath(a.go).startsWith(go + '/') || (go === '#/orders/verify' && goPath(a.go) === '#/orders/verify')); M.forEach(a => used.add(a));
    const n = M.reduce((s, a) => s + (a.count || 0), 0);
    return h`<a class="li click hm-pr" href="${go}" style="color:var(--tx);text-decoration:none"><span class="av sm" style="--c:${n ? '#d97706' : '#10b981'}">${icon(ic, 15)}</span><div class="grow"><div class="t">${t}</div><div class="s">${n ? sub : (AX.attNote && AX.attNote()) || 'All clear'}</div></div>${n ? h`<span class="pill gold">${n}</span>` : ''}${icon('chevR', 16)}</a>`;
  });
  const other = att.filter(a => !used.has(a) && a.count);
  return h`${rows}${other.length ? h`<div class="md-g" style="padding:10px 14px 2px">Also waiting</div>${attHtml(other)}` : ''}`;
}
function attHtml(att) {
  return att && att.length ? join(att, x => h`<a class="li click" href="${x.go}" style="color:var(--tx);text-decoration:none"><span class="av sm" style="--c:${x.tone === 'bad' ? '#ef4444' : x.tone === 'gold' ? '#c9a45c' : '#14b8a6'}">${icon(x.icon || 'bell', 15)}</span><div class="grow"><div class="t">${x.title}</div>${x.sub ? h`<div class="s">${x.sub}</div>` : ''}</div><span class="pill ${x.tone || 'pri'}">${x.count}</span>${icon('chevR', 16)}</a>`)
    : UI.empty({ icon: 'checkCircle', title: 'All clear', text: 'Payments to verify, access requests and reports will appear here.' });
}

AX.css('home-live', `
.hm-rgb{border-radius:999px}.hm-ph{padding-bottom:8px}.hm-sh .chart{max-width:100%}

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
`);
})();
