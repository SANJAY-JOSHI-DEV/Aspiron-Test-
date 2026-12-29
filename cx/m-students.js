/* =====================================================================
   Students: directory (KPIs, segments, search, sort, batch filter, bulk access), access requests (approve / reject,
   one by one or many), add students (one or many) with the exact access-code message, CSV exports and the
   student profile page (#/students/<id>): header card + action bar, tabs Overview / Series & access / Tests & results /
   Payments / Devices / Activity / Account. AX.openStudent opens the same profile in a side view for other modules.
   Server: cbt_admin (students, student_add/approve/code/block/devices_reset/update/delete, grant, results,
   result_delete), cbt_admin2 students_export, cbt_admin_payments get (money), cbt_admin_cheat (suspension).
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const CFG = AX.cfg || {};
const DAY = 864e5, PAGE = 80;
const V = { es: 'all', esrc: 'all', eq: '', s: 'all', q: '', o: 'new', b: 'all', more: 0, sel: new Set(), rsel: new Set(), ctx: null, D: null, tab: 'all' };
let DR = null;   // the open 360 drawer: {api, id, tab}

/* ---------- helpers ---------- */
let MOVES = new Map();   // student id → number changes, newest first
const movesOf = s => MOVES.get(s.id) || [];
const wasNum = (s, qd) => movesOf(s).some(c => String(c.old).includes(qd));   // found by a number they had before
const nameOf = s => String((s && s.name) || '').trim() || 'Unnamed';
const first = s => nameOf(s).split(' ')[0];
const pct = r => r.max ? Math.round(r.score * 100 / r.max) : 0;
const tone = p => p >= 60 ? 'ok' : p >= 35 ? 'warn' : 'bad';
const seenCls = s => !s.last_seen ? 'never' : Date.now() - s.last_seen < 15 * 60e3 ? 'live' : Date.now() - s.last_seen < DAY ? 'today' : Date.now() - s.last_seen < 7 * DAY ? 'week' : 'old';
const seenTxt = s => !s.last_seen ? 'Never opened' : seenCls(s) === 'live' ? 'Online now' : 'Seen ' + fmt.ago(s.last_seen);
const fmtCode = c => String(c || '').slice(0, 4) + '-' + String(c || '').slice(4);
const siteUrl = () => location.href.replace(/[#?].*$/, '').replace(/[^/]*\.html$/, '');
const stuLink = () => /^https:\/\//.test(CFG.SHORT_URL || '') ? CFG.SHORT_URL : siteUrl();
// the message sent to a student with their login (cx/amsg.js: per test series when a series is unlocked)
const stuMsg = o => AX.amsg.make(o);
AX.stuMsg = stuMsg;
const msgHtml = m => raw(AX.esc(m).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1<i>$2</i>'));
const remindMsg = s => `Hi ${first(s)}, a new test is waiting for you. Open ${stuLink()} and attempt it today. All the best! 💪`;

/* ---------- data ---------- */
// the lists stay in memory: a switch between the tabs draws at once from them, and fresh data comes in quietly behind.
// Only for the same signed-in person with the same rights.
const who = () => AX.session.token + JSON.stringify((AX.session.me || {}).perms || '') + !!(AX.session.me || {}).owner;
const warm = () => !!(V.D && V.D.who === who());
// set the HTML only when it is different: an update that brings nothing new touches nothing on the screen
function put(el, html, always) { if (typeof el === 'string') el = document.querySelector(el); if (!el) return false; const t = AX.html(html); if (!always && el.__h === t) return false; el.innerHTML = t; el.__h = t; return true; }
// the shared answers these lists were made from: when another page dropped or replaced one (a new series, an approved order), ask again at once
const srcs = () => ['students', 'catalog', 'payments', 'store'].map(k => AX.cache.peek(k));
let QUIET = null;
async function quiet(ctx, draw) {
  if (Date.now() - V.D.at < 20000 && srcs().every((p, i) => p === V.D.src[i])) return;
  const [r] = await (QUIET = QUIET || Promise.all([load(true), loadDel(true)]).finally(() => { QUIET = null; }));
  if (!ctx.alive()) return;
  if (!r.ok) return UI.err(r.r);
  const a = document.activeElement; if (a && a.id === 'sx-eq') return;   // someone is typing in the search of the enrolments
  draw();
}
const skelP = () => h`<div class="sp4">${join([1, 2, 3, 4, 5], () => h`<div class="skel" style="height:56px"></div>`)}</div><div class="skel" style="height:44px;margin-top:12px"></div><div class="card pad0 spl" style="margin-top:44px">${join([1, 2, 3, 4, 5, 6, 7], () => h`<div class="spr"><span class="skel" style="width:40px;height:40px;border-radius:50%;flex:none"></span><span class="m"><span class="skel" style="display:block;height:13px;width:55%"></span><span class="skel" style="display:block;height:11px;width:38%;margin-top:8px"></span></span></div>`)}</div>`;
async function load(force) {
  const canR = AX.can('results'), canP = AX.can('payments'), canO = AX.can('store');
  const all = Promise.all([
    AX.data.students(force), AX.data.catalog(),
    canR ? AX.data.results() : Promise.resolve({ ok: false, error: 'forbidden' }),
    canP ? AX.data.payments(force) : Promise.resolve({ ok: false, error: 'forbidden' }),
    AX.amsg.load(force),
    canO ? AX.data.store(force) : Promise.resolve(null),
    AX.api.call('cbt_admin_edit', 'info', { moves: true })   // v151: every number change; without v151 the list is just empty
  ]);
  const src = srcs(), [S, C, R, P, , O, MV] = await all;
  MOVES = new Map(); ((MV && MV.ok && MV.moves) || []).forEach(c => { if (!MOVES.has(c.id)) MOVES.set(c.id, []); MOVES.get(c.id).push(c); });
  if (!S.ok) return { ok: false, r: S };
  // store orders waiting for a payment check, by mobile — shown on the student row and at the top of the profile
  const pend = new Map(), m10 = m => String(m || '').replace(/\D/g, '').slice(-10);
  const orders = (O && O.ok && O.orders) || [], items = (O && O.ok && O.items) || [];
  ((O && O.ok && O.orders) || []).forEach(o => { if (o.status !== 'paid' && o.status !== 'rejected' && (o.payer || o.utr)) { const k = m10(o.mobile); if (!pend.has(k)) pend.set(k, []); pend.get(k).push(o); } });
  const students = S.students || [];
  const series = (C.ok && C.series) || [];
  const paid = series.filter(x => !x.is_free);
  const paidSet = new Set(paid.map(x => x.id));
  const perf = new Map(), byMob = new Map();
  ((R.ok && R.results) || []).forEach(r => {
    if (!byMob.has(r.mobile)) byMob.set(r.mobile, []); byMob.get(r.mobile).push(r);
    const p = perf.get(r.mobile) || { n: 0, sum: 0, best: -Infinity, last: 0 }, x = pct(r);
    p.n++; p.sum += x; p.best = Math.max(p.best, x); if (r.at > p.last) { p.last = r.at; p.lt = r.title; p.lp = x; }
    perf.set(r.mobile, p);
  });
  perf.forEach(p => { p.avg = Math.round(p.sum / p.n); });
  // rank of one result among everyone who took the same test (from the results already loaded; no new server call)
  const byTest = new Map();
  ((R.ok && R.results) || []).forEach(r => { if (r.test_id) { if (!byTest.has(r.test_id)) byTest.set(r.test_id, []); byTest.get(r.test_id).push(r); } });
  byMob.forEach(l => l.sort((a, b) => b.at - a.at));
  const M = AX.money ? AX.money.build(P, students) : null;
  V.D = { students, series, paid, paidSet, perf, byTest, results: byMob, resultsOk: !!R.ok, M, payOk: !!P.ok, payMissing: P.error === 'missing', pend, orders, items, storeOk: !!(O && O.ok), at: Date.now(), who: who(), src };
  return { ok: true };
}
const isPaid = s => (s.access || []).some(id => V.D.paidSet.has(id));
const money = s => V.D && V.D.M && V.D.payOk ? V.D.M.of(s) : null;
const pendOf = s => (V.D && V.D.pend && V.D.pend.get(String(s.mobile || '').replace(/\D/g, '').slice(-10))) || [];
const SEGS = [['all', 'All'], ['today', 'Active today'], ['active', 'Active 7d'], ['inactive', 'Inactive'], ['new', 'New this week'], ['month', 'New this month'], ['paid', 'Paid'], ['free', 'Free'], ['blocked', 'Blocked'], ['moved', 'Number changed']];
function segTest(k, s) {
  const now = Date.now();
  switch (k) {
    case 'today': return s.last_seen && now - s.last_seen < DAY;
    case 'active': return s.last_seen && now - s.last_seen < 7 * DAY;
    case 'inactive': return s.status !== 'blocked' && (!s.last_seen || now - s.last_seen >= 7 * DAY);
    case 'new': return s.created && now - s.created < 7 * DAY;
    case 'month': { const m = new Date(); m.setDate(1); m.setHours(0, 0, 0, 0); return s.created && s.created >= +m; }
    case 'paid': return isPaid(s);
    case 'free': return !isPaid(s);
    case 'blocked': return s.status === 'blocked';
    case 'moved': return movesOf(s).length > 0;
    default: return true;
  }
}
const members = () => V.D.students.filter(s => s.status !== 'pending');
const pending = () => V.D.students.filter(s => s.status === 'pending').sort((a, b) => (b.created || 0) - (a.created || 0));
// "ASP-8515E", "8515E" or the start with ASP ("ASP-8515") → the mobiles of those orders (needs Store access; none = empty set)
function byOrder(q, orders) {
  const u = q.trim().toUpperCase(), pre = /^ASP-?/.test(u), c = u.replace(/^ASP-?/, '');
  if (!/^[A-Z0-9]{4,12}$/.test(c) || !(pre || c.length === 5 || (/\d/.test(c) && /[A-Z]/.test(c)))) return new Set();
  return new Set((orders || []).filter(o => { const x = String(o.code || '').toUpperCase().replace(/^ASP-/, ''); return c.length >= 5 ? x === c : x.startsWith(c); }).map(o => AX.sto.m10(o.mobile)));
}
// an old order code is not in the loaded orders: ask the server (v145), then draw again
async function olderOrder(q) {
  if (!AX.can('store') || !byOrder(q, [{ code: q }]).size || byOrder(q, V.D.orders).size) return;
  const L = await AX.sto.find(q.trim()); if (V.q === q && V.D && AX.sto.merge(V.D.orders, L)) { drawList(); drawSegs(); }
}
function shown() {
  const q = V.q.trim().toLowerCase(), qd = q.replace(/\D/g, '');
  const oc = byOrder(q, V.D.orders);
  let L = members().filter(s => segTest(V.s, s) && (V.b === 'all' || (s.access || []).includes(V.b)) && (!q || nameOf(s).toLowerCase().includes(q) || (qd && !/[a-z]/.test(q) && (String(s.mobile).includes(qd) || wasNum(s, qd))) || oc.has(AX.sto.m10(s.mobile))));
  const P = V.D.perf, avg = (s, d) => { const p = P.get(s.mobile); return p ? p.avg : d; };
  const cmp = {
    new: (a, b) => (b.created || 0) - (a.created || 0), name: (a, b) => nameOf(a).localeCompare(nameOf(b)),
    seen: (a, b) => (b.last_seen || 0) - (a.last_seen || 0), tests: (a, b) => (b.attempts || 0) - (a.attempts || 0),
    hi: (a, b) => avg(b, -1) - avg(a, -1), lo: (a, b) => avg(a, 999) - avg(b, 999),
    money: (a, b) => ((money(b) || {}).total || 0) - ((money(a) || {}).total || 0)
  }[V.o] || ((a, b) => 0);
  return L.sort(cmp);
}
// after a change: drop what changed, tell everyone (the listener below reloads and redraws)
function changed(what) { AX.cache.drop('students'); if (what) [].concat(what).forEach(k => AX.cache.drop(k)); AX.emit('data:changed', { what: 'students' }); }
async function act(action, data) { const r = await AX.api.admin(action, data); if (!r.ok) UI.err(r); return r; }

/* ---------- CSS ---------- */
AX.css('students', `
.sx-k{grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
.sx-k .kpi .k-l span,.sx-k .kpi .k-f span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.sx-k .kpi{padding:14px 14px 12px}
.sx-k .kpi .k-v{font-size:27px}
.sx-k .kpi{border:0;text-align:left}
.sx-k>:nth-child(1){background:var(--p-lav)}.sx-k>:nth-child(2){background:var(--p-blue)}.sx-k>:nth-child(3){background:var(--p-vio)}.sx-k>:nth-child(4){background:var(--p-yel)}.sx-k>:nth-child(5){background:var(--p-pink)}
.sx-k .kpi .k-l .ax-ic{background:#fff;box-shadow:var(--shadow-tile)}
html[data-theme="dark"] .sx-k .kpi .k-l .ax-ic{background:rgba(255,255,255,.08)}
.sx-k .kpi.btnk{cursor:pointer;font:inherit}
.sx-k .kpi.btnk:hover,.sx-k a.kpi:hover{transform:translateY(-3px);box-shadow:var(--shadow-pop);text-decoration:none}
.sx-k .kpi.btnk.on{background:var(--ink);color:var(--on-ink);box-shadow:var(--shadow-pop)}
.sx-k .kpi.btnk.on .k-v{color:var(--on-ink)}
.sx-k .kpi.btnk.on .k-l,.sx-k .kpi.btnk.on .k-f{color:color-mix(in srgb,var(--on-ink) 70%,transparent)}
.sx-k .kpi.btnk.on .k-l .ax-ic{background:color-mix(in srgb,var(--on-ink) 14%,transparent);color:var(--on-ink);box-shadow:none}
@media (max-width:1100px){.sx-k{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:759px){.sx-k{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.sx-k .kpi.hero{grid-column:1/-1}.sx-k .kpi .k-v{font-size:24px}.sx-k .kpi .k-f{display:none}.sx-k .kpi.hero .k-f{display:flex}}
.sx-req{display:flex;align-items:center;gap:12px;margin-top:14px;padding:12px 16px;border-radius:var(--r-lg);border:1px solid color-mix(in srgb,var(--gold) 40%,transparent);background:var(--gold-soft);color:var(--tx);text-decoration:none!important}
.sx-req:hover{border-color:var(--gold)}
.sx-tools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:18px 0 12px}
.sx-tools .search{flex:1 1 260px;min-width:0}
.sx-tools select.inp{width:auto;min-width:0;max-width:220px}
.sx-lh{display:flex;align-items:center;gap:10px;margin:0 0 8px;font-size:12.5px;color:var(--mut);min-height:28px}
.sx-row{display:grid;grid-template-columns:26px minmax(0,2.1fr) minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.5fr) 112px 76px;gap:14px;align-items:center;padding:11px 16px;border-top:1px solid var(--line);cursor:pointer;transition:background var(--fast)}
.sx-row:first-child{border-top:0}
.sx-row:hover{background:var(--hover)}
.sx-row.on{background:var(--pri-soft)}
.sx-row.hd{cursor:default;background:var(--solid-2);font-size:11.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);padding:10px 16px}
.sx-row.hd:hover{background:var(--solid-2)}
.sx-row input[type=checkbox],.sx-rq input[type=checkbox],.sx-lh input[type=checkbox]{width:18px;height:18px;margin:0;accent-color:var(--pri-2);cursor:pointer}
.sx-stu{display:flex;align-items:center;gap:12px;min-width:0}
.sx-avw{position:relative;flex:none}
.sx-avw .sd{position:absolute;right:-2px;bottom:-2px;width:11px;height:11px;border-radius:50%;border:2px solid var(--solid);background:var(--faint)}
.sx-avw .sd.live{background:var(--ok)}.sx-avw .sd.today{background:var(--pri)}.sx-avw .sd.week{background:var(--gold)}.sx-avw .sd.never{display:none}
.sx-nm{font-weight:700;display:flex;align-items:center;gap:6px;min-width:0}
.sx-nm .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.sx-nm .pill{height:19px;font-size:10.5px;padding:0 7px}
.sx-sub{font-size:12.5px;color:var(--mut)}
.sx-act{font-size:13px;min-width:0}
.sx-act .live{color:var(--ok);font-weight:700}
.sx-sc{min-width:0;white-space:nowrap}
@media (max-width:1400px) and (min-width:760px){.sx-best{display:none}}
.sx-sc .bar-meter{height:6px;margin-top:5px;max-width:120px}
.sx-sc .bar-meter i{background:var(--c)}
.sx-acc{display:flex;gap:6px;flex-wrap:wrap;min-width:0}
.sx-ac{display:inline-flex;align-items:center;gap:4px;height:24px;max-width:100%;padding:0 9px;border-radius:999px;border:1px dashed var(--line-2);background:transparent;color:var(--mut);font-size:11.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sx-ac.on{border-style:solid;border-color:transparent;background:var(--ok-soft);color:var(--ok)}
button.sx-ac:hover{border-color:var(--pri);color:var(--pri)}
button.sx-ac.on:hover{background:var(--bad-soft);color:var(--bad)}
.sx-ac .ax-ic{width:12px;height:12px;stroke-width:2.4}
.sx-pay{justify-self:start}
.sx-ops{display:flex;gap:2px;justify-content:flex-end}
.sx-bulk{position:sticky;bottom:16px;z-index:20;margin-top:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px 10px 16px;border-radius:18px;background:var(--solid);border:1px solid var(--pri-line);box-shadow:var(--shadow)}
.sx-bulk select.inp{width:auto;max-width:200px}
.sx-rq{display:flex;align-items:center;gap:12px;padding:14px 16px;border-top:1px solid var(--line);flex-wrap:wrap}
.sx-rq:first-child{border-top:0}
.sx-rq .ops{display:flex;gap:6px;margin-left:auto}
/* 360 drawer */
.s3-hd{display:flex;gap:14px;align-items:flex-start;min-width:0}
.s3-hd h2{font-family:var(--font-display);font-size:23px;font-weight:600;letter-spacing:-.01em}
.s3-ct{display:flex;gap:4px;flex-wrap:wrap;margin-top:8px}
.s3-tabs{position:sticky;top:-18px;z-index:3;display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;margin:-18px -20px 18px;padding:8px 14px;background:var(--solid);border-bottom:1px solid var(--line)}
.s3-tabs::-webkit-scrollbar{display:none}
.s3-tabs button{position:relative;z-index:1;display:flex;align-items:center;gap:7px;height:38px;padding:0 14px;border:0;border-radius:999px;background:transparent;color:var(--tx-2);font-weight:500;font-size:13.5px;white-space:nowrap;flex:none;transition:color var(--std) var(--ease),background-color var(--fast) var(--ease)}
.s3-tabs button:hover{color:var(--tx);background:var(--solid-3)}
.s3-tabs button.on{color:var(--on-ink);background:var(--ink)}
.s3-tabs button em{font-style:normal;font-size:10.5px;font-weight:600;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--ink);color:var(--on-ink);display:grid;place-items:center}
.s3-tabs button.on em{background:var(--on-ink);color:var(--ink)}

.s3-tl{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.s3-tl li{display:flex;align-items:flex-start;gap:12px;padding:10px 0;border-bottom:1px solid var(--line)}
.s3-tl li:last-child{border-bottom:0}
.sx-sg{display:flex;align-items:center;gap:12px;color:var(--tx);text-decoration:none!important;padding:14px 16px}
.sx-sg:hover{border-color:var(--pri-line)}
.sx-sg .si{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--pri-soft);color:var(--pri);flex:none}
.sx-sgn{display:flex;flex-direction:column;align-items:flex-end}
.sx-sgn b{font-size:20px;font-weight:650}
.sx-sgg{gap:12px}
.sx-vr{align-items:center;flex-wrap:wrap}
.sx-fb{display:none}
@media (max-width:759px){.sx-fb{display:inline-flex}#sx-seg,#sx-o,#sx-b{display:none!important}.sx-vr .row{width:100%;justify-content:flex-end}}
.s3-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.s3-tile{border-radius:14px;background:var(--solid-2);border:1px solid var(--line);padding:12px 14px;min-width:0}
.s3-tile .l{font-size:11.5px;font-weight:700;color:var(--mut)}
.s3-tile .v{font-family:var(--font-display);font-size:24px;font-weight:600;margin-top:4px;line-height:1.1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.s3-tile .v.sm{font-family:var(--font);font-size:15px;font-weight:700;margin-top:8px}
.s3-li{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--line);min-width:0}
.s3-li:first-child{border-top:0}
.s3-amt{font-family:var(--font-display);font-size:17px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.s3-step{display:inline-flex;align-items:center;gap:6px}
.s3-step b{min-width:42px;text-align:center;font-family:var(--font-display);font-size:24px}
.s3-dz{border:1px solid color-mix(in srgb,var(--bad) 35%,transparent);background:color-mix(in srgb,var(--bad-soft) 50%,transparent)}
.s3-msg{white-space:pre-wrap;font-size:13px;line-height:1.55;max-height:220px;overflow:auto}
@media (max-width:759px){
  .sx-hp{display:none!important}
  .sx-tools .search{flex-basis:100%}
  .sx-tools select.inp{flex:1;max-width:none}
  .sx-row.hd{display:none}
  .sx-row{grid-template-columns:22px minmax(0,1fr) auto;grid-template-areas:"ck stu pay" "ck act sc" "ck acc acc";row-gap:8px;column-gap:12px;padding:13px 14px}
  .sx-row>.ck{grid-area:ck;align-self:start;padding-top:10px}
  .sx-row>.sx-stu{grid-area:stu}.sx-row>.sx-act{grid-area:act}.sx-row>.sx-sc{grid-area:sc;justify-self:end;text-align:right}
  .sx-row>.sx-acc{grid-area:acc}.sx-row>.sx-pay{grid-area:pay;justify-self:end;align-self:start;margin-top:4px}.sx-row>.sx-ops{display:none}
  .sx-row>.sx-acc:empty{display:none}
  .sx-sc .bar-meter{display:none}
  .sx-bulk{bottom:calc(86px + env(safe-area-inset-bottom));padding:10px 12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .sx-bulk>b{order:0;align-self:center}
  .sx-bulk>[data-act=clear]{order:1;justify-self:end}
  .sx-bulk select.inp{order:2;grid-column:1/-1;max-width:none;width:100%}
  .sx-bulk>[data-act=bulk]{order:3}
  .sx-bulk>[data-act=copyNums],.sx-bulk>[data-act=selCsv]{order:4}
  .sx-rq .ops{margin-left:0;width:100%;flex-wrap:wrap}.sx-rq .ops .btn{flex:1}.sx-rq .ops [data-act=approve]{flex-basis:100%}
  .s3-tabs{display:flex;overflow-x:auto;scrollbar-width:none;padding:4px 6px 0;margin:-18px -20px 16px}
  .s3-tabs::-webkit-scrollbar{display:none}
  .s3-tabs button{flex-direction:column;gap:2px;height:52px;padding:0 10px;font-size:10.5px;flex:none;min-width:64px}
  .s3-tabs button em{display:none}
  .s3-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}
  .s3-hd h2{font-size:20px}
  .s3-hd{gap:12px}
  .s3-hd>.av.lg{width:44px;height:44px;border-radius:14px;font-size:17px}
  .s3-ct{gap:4px}
  .s3-ct .ibtn.sm{width:30px;height:30px}
}
/* student profile page (also used inside the quick side view) — premium layout: big header, 3 stat cards, pastel cards, two panels */
.sp-page{max-width:1120px;margin:0 auto}
.sp-card{margin-bottom:22px;padding:4px 0 0}
.sp-top{display:flex;gap:18px;align-items:center;min-width:0;flex-wrap:wrap}
.sp-top .av.lg{width:72px;height:72px;border-radius:50%;font-size:26px;box-shadow:0 0 0 4px var(--panel),0 0 0 5px var(--line),var(--shadow-tile)}
.sp-id{min-width:0;flex:1 1 320px}
.sp-nm{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;min-width:0}
.sp-nm h2{font-size:30px;font-weight:600;letter-spacing:-.03em;line-height:1.15;margin:0;overflow-wrap:anywhere}
.sp-bd{display:inline-flex;gap:6px;flex-wrap:wrap}
.sp-ct{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;margin-top:6px;min-width:0;color:var(--tx-2);font-size:14px}
.sp-em{display:inline-flex;align-items:center;gap:5px;font-size:13.5px;color:var(--mut);overflow-wrap:anywhere}
.sp-fx{display:flex;gap:6px 18px;flex-wrap:wrap;margin-top:8px;font-size:13px;color:var(--mut)}
.sp-fx span{display:inline-flex;align-items:center;gap:6px}
.sp-fx .live{color:var(--ok);font-weight:600}
.sp-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-left:auto}
.sp-bar .btn{flex:none}
.sp-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.sp-st{position:relative;display:flex;flex-direction:column;min-width:0;padding:18px 20px;border-radius:var(--r-2);background:var(--solid);border:1px solid var(--line);overflow:hidden;transition:transform var(--std) var(--ease),box-shadow var(--std) var(--ease)}
.sp-st:hover{transform:translateY(-2px);box-shadow:var(--shadow-pop)}
.sp-st-h{display:flex;align-items:center;gap:10px;font-size:13.5px;color:var(--tx-2);font-weight:500}
.sp-st-i{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;background:var(--p-vio);color:var(--p-vio-i)}
.sp-st.tests .sp-st-i{background:var(--p-yel);color:var(--p-yel-i)}
.sp-st.act .sp-st-i{background:var(--p-blue);color:var(--p-blue-i)}
.sp-st-v{font-size:34px;font-weight:600;letter-spacing:-.04em;line-height:1.1;margin-top:16px;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sp-st.act .sp-st-v{font-size:26px}
.sp-st-s{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px;font-size:12.5px;color:var(--mut);min-width:0}
.ok-t{color:var(--ok)}.warn-t{color:var(--warn)}.bad-t{color:var(--bad)}
.sp-spark{margin:14px -20px -18px;padding:0 0 0;-webkit-mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent);mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent)}
.sp-spark svg{width:100%;height:64px;display:block}
.sp-mb{display:flex;align-items:flex-end;gap:5px;height:56px;margin-top:auto;padding-top:14px}
.sp-mb i{flex:1;min-width:4px;height:calc(var(--v) * 1%);border-radius:6px 6px 3px 3px;background:var(--p-vio-d)}
.sp-mb i.ok{background:color-mix(in srgb,var(--ok) 55%,var(--p-grn))}.sp-mb i.warn{background:color-mix(in srgb,var(--warn) 45%,var(--p-yel))}.sp-mb i.bad{background:color-mix(in srgb,var(--bad) 45%,var(--p-pink))}
.sp-mb i:last-child{box-shadow:0 0 0 2px var(--solid),0 0 0 3px var(--ink)}
.sp-lt{display:flex;align-items:center;gap:8px;margin-top:auto;padding:10px 12px;border-radius:12px;background:var(--solid-2);font-size:12.5px;color:var(--tx-2);min-width:0}
.sp-lt>.ax-ic{flex:none;color:var(--faint)}
.sp-pcs{margin-top:14px;grid-template-columns:repeat(4,minmax(0,1fr))}
.sp-two{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:14px;margin-top:14px;align-items:start}
.sp-rl .s3-li{padding:12px 0}
.sp-acl{display:flex;flex-direction:column;gap:6px}
.sp-ac{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:var(--solid-2);min-width:0;font-size:13.5px;font-weight:500}
.sp-ac>.ax-ic{color:var(--ok);flex:none}
.sp-ac-i{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--c) 16%,transparent);color:var(--c)}
.sp-sheet{display:flex;flex-direction:column;margin:-6px -4px}
.sp-sheet hr{border:0;border-top:1px solid var(--line);margin:6px 0}
.sp-sh{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);padding:10px 12px 4px}
.sp-si{display:flex;align-items:center;gap:14px;min-height:48px;padding:0 12px;border:0;background:transparent;border-radius:12px;color:var(--tx);font:inherit;font-weight:500;text-align:left;text-decoration:none!important;width:100%}
.sp-si:hover,.sp-si:active{background:var(--hover)}
.sp-si.danger{color:var(--bad)}
.sp-page .s3-tabs{position:relative;top:auto;margin:0 0 16px;padding:4px;background:var(--solid-3);border:0;border-radius:999px;width:max-content;max-width:100%}
.sp-page.in-dr .sp-card{margin-bottom:16px}
.sp-page.in-dr .sp-stats,.sp-page.in-dr .sp-two{grid-template-columns:minmax(0,1fr)}
.sp-page.in-dr .sp-pcs{grid-template-columns:repeat(2,minmax(0,1fr))}
.sp-page.in-dr .sp-bar{margin-left:0;width:100%}
#s3-tab>*{animation:spIn var(--slow) var(--ease) backwards}
#s3-tab.still>*{animation:none}
#s3-tab>:nth-child(2){animation-delay:60ms}#s3-tab>:nth-child(3){animation-delay:120ms}#s3-tab>:nth-child(n+4){animation-delay:160ms}
.sp-stats>*,.sp-pcs>*{animation:spIn var(--slow) var(--ease) backwards}
.sp-stats>:nth-child(2),.sp-pcs>:nth-child(2){animation-delay:45ms}.sp-stats>:nth-child(3),.sp-pcs>:nth-child(3){animation-delay:90ms}.sp-pcs>:nth-child(4){animation-delay:135ms}
.sp-mb i{transform-origin:bottom;animation:spGrow 700ms var(--ease) backwards}
.sp-mb i:nth-child(2n){animation-delay:40ms}.sp-mb i:nth-child(3n){animation-delay:80ms}
.sp-spark{animation:ax-draw 1.1s var(--ease) 150ms backwards}
@keyframes spIn{from{opacity:0;transform:translateY(10px)}}
@keyframes spGrow{from{transform:scaleY(0)}}
@media (max-width:1100px){
  .sp-pcs{grid-template-columns:repeat(2,minmax(0,1fr))}
  .sp-bar{margin-left:0;width:100%}
}
@media (max-width:900px){
  .sp-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .sp-stats>.act{grid-column:1/-1}
  .sp-two{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:759px){
  #ax-ph:has(+ #ax-tabs + #ax-body > .sp-page){display:none}
  .sp-card{margin-bottom:14px}
  .sp-top{gap:14px;align-items:flex-start}
  .sp-id{flex:1 1 0}
  .sp-top .av.lg{width:56px;height:56px;font-size:20px}
  .sp-nm h2{font-size:24px}
  .sp-bar{flex-wrap:nowrap;gap:8px;margin-top:4px}
  .sp-bar .btn{flex:1;justify-content:center;padding:0 8px}
  .sp-bar .sp-blk,.sp-bar [data-act=tab][data-v=account]{display:none}
  .sp-more{flex:none!important}.sp-more span{display:none}
  .sp-page .s3-tabs{margin:0 0 16px;width:auto;border-radius:999px}
  .sp-page .s3-tabs button{flex-direction:row;gap:6px;height:36px;min-width:0;padding:0 12px;font-size:13px}
  .sp-page .s3-tabs button em{display:grid}
  .sp-stats{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
  .sp-st{padding:14px}
  .sp-st-h{font-size:12.5px;gap:8px}
  .sp-st-i{width:28px;height:28px}
  .sp-st-s{font-size:11.5px}
  .sp-st-v{font-size:26px;margin-top:12px}
  .sp-st.act .sp-st-v{font-size:20px}
  .sp-spark{margin:10px -16px -14px}
  .sp-pcs{gap:10px}
  .pc .pc-b{padding:12px}
  .pc .pc-v{font-size:17px}
}
`);

/* ---------- module ---------- */
AX.mod({
  soft: from => warm() && AX.studentsSoft(from),
  id: 'students', title: 'Students', short: 'Students', icon: 'users', group: 'Students & accounts', order: 10, perm: 'students',
  sub: 'Everyone who can use the test series: access, codes, devices, results and payments.',
  async render(ctx) {
    V.ctx = ctx; V.more = 0;
    const sub = ctx.parts[0] || '';
    if (sub && !PTABS.includes(sub)) return profilePage(ctx, sub);
    DR = null;
    V.tab = PTABS.includes(sub) ? sub : 'all';
    if (!UI.isPhone()) V.tab = V.tab === 'todo' ? 'verify' : V.tab === 'access' ? 'enrol' : V.tab;   // To do and Access are the phone's names
    V.pick = V.rpick = false; document.body.classList.remove('sx-picking');
    if (ctx.q.s && SEGS.some(x => x[0] === ctx.q.s)) V.s = ctx.q.s;
    if (ctx.q.b) V.b = ctx.q.b;
    if (ctx.q.q != null) V.q = ctx.q.q;
    head(ctx);
    if (warm()) { wire(ctx); drawTab(); quiet(ctx, () => { head(ctx); drawTab(true); }); return; }
    V.D = null; AX.set(ctx.el, UI.isPhone() ? skelP() : h`${UI.skeleton(7, 'kpi')}<div class="mt16">${UI.skeleton(7)}</div>`);
    const [r] = await Promise.all([load(true), loadDel()]);
    if (!ctx.alive()) return;
    if (!r.ok) { AX.set(ctx.el, UI.errorBox(r.r)); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
    head(ctx);
    wire(ctx);
    drawTab();
    // the numbers of the Access tab, ready before it is opened (once; later that tab asks by itself)
    if (UI.isPhone() && AX.isOwner() && !AX.cache.peek('access_check')) AX.cache.get('access_check', () => AX.api.call('cbt_admin_access_check', 'get'), 60000);
  },
  async search(q) {
    const r = await AX.data.students(); if (!r.ok) return [];
    const qd = q.replace(/\D/g, ''), st = AX.can('store') && byOrder(q, [{ code: q }]).size ? await AX.data.store() : null, own = st && st.ok ? st.orders || [] : [];
    let oc = byOrder(q, own); if (st && !oc.size) oc = byOrder(q, await AX.sto.find(q.trim()));
    return (r.students || []).filter(s => nameOf(s).toLowerCase().includes(q) || (qd.length >= 3 && !/[a-z]/.test(q) && (String(s.mobile).includes(qd) || wasNum(s, qd))) || oc.has(AX.sto.m10(s.mobile))).slice(0, 8)
      .map(s => ({ g: 'Students', title: nameOf(s), sub: fmt.mobile(s.mobile) + ' · ' + seenTxt(s), icon: 'user', go: '#/students/' + s.id, tag: s.status === 'pending' ? 'Request' : s.status === 'blocked' ? 'Blocked' : '', tone: s.status === 'pending' ? 'gold' : 'bad' }));
  },
  async attention() {
    const r = await AX.data.students(); if (!r.ok) return [];
    const n = (r.students || []).filter(s => s.status === 'pending').length;
    return n ? [{ title: fmt.plural(n, 'access request'), sub: 'Students waiting to join', count: n, go: '#/students/requests', icon: 'userPlus', tone: 'gold', badge: true }] : [];
  }
});
AX.creates.push({ label: 'Student', icon: 'userPlus', perm: ['students', 'manage'], run() { addStudent(); } });
AX.actions.push({ label: 'Export students CSV', icon: 'download', perm: ['students'], run() { exportCsv(); } });
AX.actions.push({ label: 'New access code for a student', icon: 'key', perm: ['students', 'manage'], run() { codeFor(); } });
AX.actions.push({ label: 'Access requests', icon: 'userPlus', perm: ['students'], run() { AX.go('students/requests'); } });

// keep the page and the open 360 drawer in step with every change, from any module
AX.on('data:changed', AX.u.debounce(async () => {
  const c = AX.current && AX.current();
  const here = c && c.mod === 'students' && V.ctx && V.ctx.alive();
  const page = here && document.getElementById('sx-body');
  if (DR && DR.page && !(here && document.getElementById('s3-head'))) DR = null;   // the profile page was left
  if (!page && !DR) return;
  const r = await load(true);
  if (!r.ok) return;
  if (page && V.ctx.alive()) { head(V.ctx); drawTab(true); }
  if (DR) { drawDrawer(true); loadInfo(); }
}, 200));

const PTABS = ['verify', 'requests', 'enrol', 'segments', 'todo', 'access'];
function drawTab(keep) { if (V.tab === 'todo') drawTodo(); else if (V.tab === 'access') drawAccess(); else if (V.tab === 'requests') drawRequests(); else if (V.tab === 'verify') drawVerify(); else if (V.tab === 'enrol') drawEnrol(); else if (V.tab === 'segments') drawSegments(); else drawDirectory(keep); }
function head(ctx) {
  if (UI.isPhone()) return headP(ctx);
  const can = AX.can('students', 'manage'), D = V.D;
  const req = D ? pending().length : 0, ver = D ? verifyList().length : 0;
  ctx.head({ title: 'Students', sub: 'Manage student records, enrolments, access and engagement.',
    tabs: [{ id: 'all', title: 'Directory', icon: 'users', href: '#/students' }, { id: 'verify', title: 'Verification', icon: 'checkCircle', count: ver, href: '#/students/verify' },
      { id: 'requests', title: 'Access requests', icon: 'userPlus', count: req, href: '#/students/requests' }, { id: 'enrol', title: 'Enrolments', icon: 'layers', href: '#/students/enrol' },
      { id: 'segments', title: 'Segments', icon: 'filter', href: '#/students/segments' }], tab: V.tab,
    actions: h`${V.tab === 'all' ? h`<button class="btn sx-fb" data-act="filters">${icon('filter', 16)} Filters</button>` : ''}<button class="btn" data-act="exp">${icon('download', 16)} Export</button>${can ? h`<button class="btn pri" data-act="add">${icon('userPlus', 16)} Add Student</button>` : ''}` });
  headWire();
}
function headWire() {
  const ph = document.getElementById('ax-ph');
  if (ph && !ph.__sx) {
    ph.__sx = 1;
    AX.act(ph, {
      add: () => addStudent(),
      filters: () => filterSheet(),
      exp: el => UI.menu(el, [{ head: 'Download' }, { label: 'All students (CSV)', icon: 'users', fn: exportCsv },
        V.sel.size ? { label: 'Selected students (' + V.sel.size + ')', icon: 'check', fn: selCsv } : null,
        AX.can('payments') ? { label: 'Payments (CSV)', icon: 'wallet', fn: () => AX.paymentsCsv ? AX.paymentsCsv() : AX.go('payments') } : null])
    });
  }
}

/* ---------- page wiring (one listener per page body) ---------- */
function wire(ctx) {
  const el = ctx.el;
  AX.set(el, h`<div id="sx-body"></div>`);
  AX.act(el, {
    seg: b => { V.s = b.dataset.v; V.more = 0; drawDirectory(); },
    open: (b, ev) => { if (ev.target.closest('a,input,button:not([data-act=open])')) return; goStudent(b.dataset.id); },
    noop: () => {},
    filters: () => filterP(), toTodo: () => AX.go('students/todo'), peek: b => peek(b.dataset.id),
    pick: () => { V.pick = true; drawListP(); }, pickEnd: () => { V.pick = false; V.sel.clear(); drawListP(); },
    tick: b => { const id = b.dataset.id; if (V.sel.has(id)) V.sel.delete(id); else V.sel.add(id); drawListP(); },
    pickAll: () => { const L = shown(); if (L.every(x => V.sel.has(x.id))) V.sel.clear(); else L.forEach(x => V.sel.add(x.id)); drawListP(); },
    rpick: () => { V.rpick = true; V.rsel.clear(); drawTodo(); }, rpickEnd: () => { V.rpick = false; drawTodo(); },
    rtick: b => { const id = b.dataset.id; if (V.rsel.has(id)) V.rsel.delete(id); else V.rsel.add(id); drawTodo(); },
    rtickAll: () => { const L = pending(); if (L.every(x => V.rsel.has(x.id))) V.rsel.clear(); else L.forEach(x => V.rsel.add(x.id)); drawTodo(); },
    bulkP: b => bulkP(b.dataset.on === '1'), reqMore: b => reqMore(b), delOpen: () => AX.go('delreq'),
    sel: b => { b.checked ? V.sel.add(b.dataset.id) : V.sel.delete(b.dataset.id); drawList(); },
    selAll: b => { const L = shown().slice(0, PAGE * (V.more + 1)); if (b.checked) L.forEach(s => V.sel.add(s.id)); else L.forEach(s => V.sel.delete(s.id)); drawList(); },
    clear: () => { V.sel.clear(); drawList(); },
    vOrder: b => AX.openOrder ? AX.openOrder(b.dataset.code) : AX.go('orders/verify'),
    openS: b => goStudent(b.dataset.id),
    emore: () => { V.emore = (V.emore || 0) + 1; drawEnrol(); },
    retryTab: async () => { await load(true); drawTab(); },
    acc: b => toggleAccess(b.dataset.id, b.dataset.ser, b),
    more: () => { V.more++; drawList(); },
    bulk: b => bulkAccess(b.dataset.on === '1', b),
    copyNums: async () => { const l = V.D.students.filter(s => V.sel.has(s.id)).map(s => s.mobile); if (await AX.u.copy(l.join(', '))) UI.toast(fmt.plural(l.length, 'number') + ' copied'); },
    selCsv: () => selCsv(),
    reset: () => { V.s = 'all'; V.q = ''; V.b = 'all'; V.more = 0; drawDirectory(); },
    add: () => addStudent(),
    // requests
    approve: b => approve(b.dataset.id, b),
    reject: b => reject([b.dataset.id]),
    rdel: b => reject([b.dataset.id], 'delete'),
    rdelMany: () => reject([...V.rsel], 'delete'),
    allow: b => allowNum(b.dataset.m, b),
    showBlocked: () => { V.showBl = !V.showBl; drawRequests(); },
    rsel: b => { b.checked ? V.rsel.add(b.dataset.id) : V.rsel.delete(b.dataset.id); drawRequests(); },
    rselAll: b => { pending().forEach(s => b.checked ? V.rsel.add(s.id) : V.rsel.delete(s.id)); drawRequests(); },
    approveMany: b => approveMany(b.dataset.all ? pending().map(s => s.id) : [...V.rsel], b),
    rejectMany: () => reject([...V.rsel])
  });
  el.addEventListener('input', AX.u.debounce(e => { if (e.target.id === 'sx-q') { V.q = e.target.value; V.more = 0; drawList(); drawSegs(); olderOrder(V.q); }
    if (e.target.id === 'sx-eq') { V.eq = e.target.value; V.emore = 0; drawEnrol(); const i = document.getElementById('sx-eq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } }, 160));
  el.addEventListener('change', e => {
    if (e.target.id === 'sx-o') { V.o = e.target.value; drawList(); }
    if (e.target.id === 'sx-b') { V.b = e.target.value; V.more = 0; drawList(); drawSegs(); }
    if (e.target.id === 'sx-es') { V.es = e.target.value; V.emore = 0; drawEnrol(); }
    if (e.target.id === 'sx-esrc') { V.esrc = e.target.value; V.emore = 0; drawEnrol(); }
  });
}

/* ---------- directory ---------- */
function counts() {
  const L = members(), c = {};
  SEGS.forEach(([k]) => { c[k] = L.filter(s => segTest(k, s)).length; });
  return c;
}
function kbtn(o) {
  return h`<button type="button" class="kpi glass btnk ${o.tone || ''} ${o.hero ? 'hero' : ''} ${o.on ? 'on' : ''}" ${o.href ? '' : raw('data-act="seg"')} data-v="${o.v || ''}"><div class="k-l">${icon(o.icon, 16)}<span>${o.label}</span></div><div class="k-v">${o.value}</div><div class="k-f"><span>${o.foot || ''}</span></div></button>`;
}
function drawDirectory(keepTools) {
  if (UI.isPhone()) return drawDirP(keepTools);
  const body = document.getElementById('sx-body'); if (!body) return;
  const D = V.D, c = counts(), req = pending().length;
  if (!keepTools || !document.getElementById('sx-q')) {
    AX.set(body, h`<div class="kpis sx-k" id="sx-k"></div><div id="sx-rq"></div>
      <div class="sx-tools"><div class="inp-wrap search">${icon('search', 17)}<input class="inp" id="sx-q" type="search" value="${V.q}" placeholder="Search name, mobile or order code…" autocomplete="off" aria-label="Search students"></div>
        <select class="inp" id="sx-o" aria-label="Sort">${join([['new', 'Newest first'], ['name', 'Name A–Z'], ['seen', 'Last seen'], ['tests', 'Most tests'], ['hi', 'Highest score'], ['lo', 'Lowest score']].concat(D.payOk ? [['money', 'Paid the most']] : []), ([v, l]) => h`<option value="${v}" ${V.o === v ? raw('selected') : ''}>${l}</option>`)}</select>
        ${D.paid.length ? h`<select class="inp" id="sx-b" aria-label="Batch"><option value="all">All batches</option>${join(D.paid, x => h`<option value="${x.id}" ${V.b === x.id ? raw('selected') : ''}>${x.title} (${members().filter(s => (s.access || []).includes(x.id)).length})</option>`)}</select>` : ''}</div>
      <div class="chips" id="sx-seg" style="margin-bottom:14px"></div>
      <div id="sx-list"></div>`);
    const q = document.getElementById('sx-q');
    if (q && !UI.isPhone() && !UI.top()) setTimeout(() => { if (document.activeElement === document.body) q.focus({ preventScroll: true }); }, 30);
  }
  const ver = verifyList().length;
  AX.set('#sx-k', h`${kbtn({ label: 'Total Students', value: fmt.num(c.all), icon: 'users', v: 'all', on: V.s === 'all', foot: c.new ? '+' + c.new + ' this week' : 'none new this week' })}
    ${kbtn({ label: 'Active Students', value: fmt.num(c.active), icon: 'activity', tone: 'info', v: 'active', on: V.s === 'active', foot: 'seen in 7 days · ' + AX.fmt.pct(c.active, c.all) })}
    ${kbtn({ label: 'New This Month', value: fmt.num(c.month), icon: 'userPlus', v: 'month', on: V.s === 'month', foot: 'joined since the 1st' })}
    <a class="kpi glass ${ver ? 'gold' : ''}" href="#/students/verify"><div class="k-l">${icon('checkCircle', 16)}<span>Pending Verification</span></div><div class="k-v">${fmt.num(ver)}</div><div class="k-f"><span>${ver ? 'payments to check →' : D.storeOk ? 'all checked' : 'needs Store access'}</span></div></a>
    ${kbtn({ label: 'Inactive Students', value: fmt.num(c.inactive), icon: 'clock', tone: 'warn', v: 'inactive', on: V.s === 'inactive', foot: 'not seen for 7+ days' })}`);
  AX.set('#sx-rq', req ? h`<a class="sx-req" href="#/students/requests"><span class="av sm" style="--c:#c9a45c">${icon('userPlus', 15)}</span><div class="grow"><b>${fmt.plural(req, 'new access request')}</b><div class="xs mut">${join(pending().slice(0, 3), (s, i) => h`${i ? ', ' : ''}${nameOf(s)}`)}${req > 3 ? ' and ' + (req - 3) + ' more' : ''}</div></div><span class="btn sm gold">Review</span></a>` : '');
  drawSegs(); drawList();
}
function drawSegs() {
  if (UI.isPhone()) return drawTilesP();
  const c = counts();
  AX.set('#sx-seg', join(SEGS.filter(([k]) => k === 'all' || c[k] || V.s === k), ([k, l]) => h`<button type="button" class="chip ${V.s === k ? 'on' : ''}" data-act="seg" data-v="${k}">${l}<em>${c[k]}</em></button>`));
  AX.$$('#sx-k .btnk').forEach(b => b.classList.toggle('on', b.dataset.v === V.s));
}
function payChip(s) {
  const pv = pendOf(s); if (pv.length) return h`<button type="button" class="pill gold" data-act="vOrder" data-code="${pv[0].code}" title="Payment sent — check and approve">${icon('wallet', 12)} To verify</button>`;
  const m = money(s); if (!m) return '';
  return m.total > 0 ? UI.pill(fmt.inr(m.total), 'ok') : m.n ? UI.pill('Free', 'vio') : UI.pill('Not recorded', 'warn');
}
function accChips(s, can) {
  return join(V.D.paid, x => { const on = (s.access || []).includes(x.id), t = x.title.length > 22 ? x.title.slice(0, 21) + '…' : x.title;
    return can ? h`<button type="button" class="sx-ac ${on ? 'on' : ''}" data-act="acc" data-id="${s.id}" data-ser="${x.id}" title="${on ? 'Remove access to ' : 'Give access to '}${x.title}">${icon(on ? 'check' : 'plus')}${t}</button>`
      : on ? h`<span class="sx-ac on" title="${x.title}">${icon('check')}${t}</span>` : ''; });
}
function avatarW(s, size) { return h`<span class="sx-avw">${UI.avatar(nameOf(s), s.id || s.mobile, size)}<span class="sd ${seenCls(s)}"></span></span>`; }
function row(s, can) {
  const p = V.D.perf.get(s.mobile), isNew = s.created && Date.now() - s.created < 7 * DAY, live = seenCls(s) === 'live';
  return h`<div class="sx-row ${V.sel.has(s.id) ? 'on' : ''}" data-act="open" data-id="${s.id}">
    <span class="ck"><input type="checkbox" data-act="sel" data-id="${s.id}" ${V.sel.has(s.id) ? raw('checked') : ''} aria-label="Select ${nameOf(s)}"></span>
    <div class="sx-stu">${avatarW(s)}<div style="min-width:0"><div class="sx-nm"><span class="t">${nameOf(s)}</span>${s.status === 'blocked' ? UI.pill('Blocked', 'bad') : ''}${isNew ? UI.pill('New', 'info') : ''}</div><div class="sx-sub mono">${fmt.mobile(s.mobile)}</div>${movesOf(s).length ? h`<div class="xs" style="color:var(--gold)" title="Number changed ${fmt.dt(movesOf(s)[0].at)} by ${movesOf(s)[0].by === 'student' ? 'the student' : 'admin'}">old: <span class="mono">${fmt.mobile(movesOf(s)[0].old)}</span></div>` : ''}</div></div>
    <div class="sx-act"><div class="${live ? 'live' : ''}">${seenTxt(s)}</div><div class="xs mut">${fmt.plural(p ? p.n : (s.attempts || 0), 'test')} · ${s.devices || 0}/${s.max_devices || 2} phones${s.created ? ' · joined ' + fmt.date(s.created) : ''}</div></div>
    <div class="sx-sc" title="${p ? 'Average ' + p.avg + '% · best ' + p.best + '%' : ''}">${p ? h`<div class="sm"><b>${p.avg}%</b> <span class="mut xs">avg</span><span class="xs faint sx-best"> · best ${p.best}%</span></div><div class="bar-meter" style="--c:var(--${tone(p.avg)})"><i style="width:${Math.max(3, Math.min(100, p.avg))}%"></i></div>` : h`<span class="xs faint">No tests yet</span>`}</div>
    <div class="sx-acc">${accChips(s, can)}</div>
    <div class="sx-pay">${payChip(s)}</div>
    <div class="sx-ops"><a class="ibtn sm" href="${AX.u.wa(s.mobile, 'Hi ' + first(s) + ', ')}" target="_blank" rel="noopener" data-act="noop" aria-label="WhatsApp ${nameOf(s)}" title="WhatsApp">${icon('whatsapp', 17)}</a><button class="ibtn sm" data-act="open" data-id="${s.id}" aria-label="Open ${nameOf(s)}">${icon('chevR', 17)}</button></div>
  </div>`;
}
function drawList() {
  if (UI.isPhone()) return drawListP();
  const el = document.getElementById('sx-list'); if (!el) return;
  const can = AX.can('students', 'manage'), L = shown(), lim = PAGE * (V.more + 1), S = L.slice(0, lim);
  [...V.sel].forEach(id => { if (!V.D.students.some(s => s.id === id && s.status !== 'pending')) V.sel.delete(id); });
  const allOn = S.length && S.every(s => V.sel.has(s.id));
  if (!members().length) {
    return AX.set(el, h`<div class="card">${UI.empty({ icon: 'users', title: 'No students yet', text: 'Add a student, or share the website link so students can request access.', action: can ? h`<button class="btn pri sm" data-act="add">${icon('userPlus', 15)} Add student</button>` : '' })}</div>`);
  }
  AX.set(el, h`<div class="sx-lh"><input type="checkbox" data-act="selAll" ${allOn ? raw('checked') : ''} aria-label="Select all shown"><span>${L.length === members().length ? fmt.plural(L.length, 'student') : L.length + ' of ' + members().length + ' shown'}</span><span class="grow"></span>${V.sel.size ? h`<span class="pill pri">${V.sel.size} selected</span>` : ''}</div>
    ${L.length ? h`<div class="card pad0"><div class="sx-row hd"><span></span><span>Student</span><span>Activity</span><span>Score</span><span>Series access</span><span>${V.D.payOk ? 'Paid' : ''}</span><span></span></div>${join(S, s => row(s, can))}</div>
      ${L.length > S.length ? h`<div class="row mt12" style="justify-content:center"><button class="btn sm" data-act="more">Show ${Math.min(PAGE, L.length - S.length)} more · ${L.length - S.length} left</button></div>` : ''}`
    : h`<div class="card">${UI.empty({ icon: 'search', title: 'No students match', text: 'Try another filter, or clear the search.', action: h`<button class="btn sm" data-act="reset">${icon('x', 15)} Clear filters</button>` })}</div>`}
    ${V.sel.size ? h`<div class="sx-bulk" role="region" aria-label="Selected students"><b class="sm">${V.sel.size} selected</b>
      ${can && V.D.paid.length ? h`<select class="inp sm" id="sx-bs" aria-label="Series">${join(V.D.paid, x => h`<option value="${x.id}">${x.title}</option>`)}</select><button class="btn sm pri" data-act="bulk" data-on="1" data-busy="Working…">${icon('unlock', 15)} Give access</button><button class="btn sm" data-act="bulk" data-on="0" data-busy="Working…">${icon('lock', 15)} Remove</button>` : ''}
      <button class="btn sm ghost" data-act="copyNums">${icon('copy', 15)} Copy numbers</button><button class="btn sm ghost" data-act="selCsv">${icon('download', 15)} CSV</button><button class="btn sm ghost" data-act="clear">${icon('x', 15)} Clear</button></div>` : ''}`);
}
// the login message with the current code; with a series: that series' approval message and Telegram link
async function msgSheet(s, sid) {
  await AX.amsg.load();
  const ser = sid && V.D ? V.D.series.find(x => x.id === sid) : null;
  const msg = stuMsg({ sid, name: nameOf(s), title: ser ? ser.title : '', mobile: s.mobile, keep: true });
  UI.modal({ title: ser ? 'Message for ' + ser.title : 'Login message', sub: 'Uses their current code — they already know it.', size: 'narrow', body: h`<div class="well s3-msg">${msgHtml(msg)}</div>`,
    foot: h`<a class="btn soft" href="${AX.u.wa(s.mobile, msg)}" target="_blank" rel="noopener">${icon('whatsapp', 16)} WhatsApp</a><a class="btn" href="${AX.u.tg(s.mobile)}" target="_blank" rel="noopener" data-act="tg">${icon('telegram', 16)} Telegram</a><button class="btn" data-act="cp">${icon('copy', 16)} Copy</button><span class="sp"></span><button class="btn pri" data-close>Done</button>`,
    onOpen(m) { AX.act(m, { async cp() { if (await AX.u.copy(msg)) UI.toast('Message copied'); }, tg() { AX.u.copy(AX.u.tgText(msg)); UI.toast('Message copied — paste it in Telegram'); } }); } });
}
async function toggleAccess(id, ser, btn) {
  if (!AX.can('students', 'manage')) return;
  const s = V.D.students.find(x => x.id === id); if (!s) return;
  const on = !(s.access || []).includes(ser);
  if (btn) btn.disabled = true;
  const r = await act('grant', { student_id: id, series_id: ser, on });
  if (btn) btn.disabled = false;
  if (!r.ok) return;
  s.access = on ? [...new Set([...(s.access || []), ser])] : (s.access || []).filter(x => x !== ser);
  const t = (V.D.series.find(x => x.id === ser) || {}).title || 'series';
  UI.toast(on ? 'Access to ' + t + ' given to ' + first(s) : 'Access to ' + t + ' removed', on ? { action: { label: 'Send message', fn: () => msgSheet(s, ser) } } : {});
  if (document.getElementById('sx-list')) drawList();
  if (DR && DR.id === id) drawDrawer();
  changed();
}
async function bulkAccess(on, btn) {
  const sel = document.getElementById('sx-bs'); if (!sel) return;
  const ser = sel.value, ids = [...V.sel], t = (V.D.series.find(x => x.id === ser) || {}).title;
  const ok = await UI.confirm({ title: (on ? 'Give access to ' : 'Remove access from ') + fmt.plural(ids.length, 'student') + '?', text: (on ? 'They can open every test in ' : 'They will no longer open the tests in ') + t + '.', yes: on ? 'Give access' : 'Remove access', tone: on ? '' : 'danger' });
  if (!ok) return;
  let n = 0, i = 0;
  await UI.busy(btn, async () => {
    for (const id of ids) {
      i++; btn.innerHTML = '<span class="spin"></span><span>' + i + ' of ' + ids.length + '</span>';
      const r = await AX.api.admin('grant', { student_id: id, series_id: ser, on });
      if (r.ok) { n++; const s = V.D.students.find(x => x.id === id); if (s) s.access = on ? [...new Set([...(s.access || []), ser])] : (s.access || []).filter(x => x !== ser); }
    }
  });
  V.sel.clear();
  UI.toast((on ? 'Access given to ' : 'Access removed from ') + fmt.plural(n, 'student') + (n < ids.length ? ' · ' + (ids.length - n) + ' failed' : ''), { tone: n < ids.length ? 'warn' : 'ok' });
  drawDirectory(true); changed();
}
function selCsv() {
  const l = V.D.students.filter(s => V.sel.has(s.id));
  AX.u.csvDownload('selected-students.csv', [['Name', 'Mobile', 'Status', 'Tests', 'Average %', 'Last seen'], ...l.map(s => { const p = V.D.perf.get(s.mobile); return [s.name, s.mobile, s.status, s.attempts, p ? p.avg : '', s.last_seen ? new Date(s.last_seen).toLocaleString('en-IN') : 'never']; })]);
}
async function exportCsv() {
  UI.toast('Preparing students CSV…');
  const r = await AX.api.call('cbt_admin2', 'students_export');
  if (!r.ok) return UI.err(r, 'supabase_v6_update.sql');
  AX.u.csvDownload('students.csv', [['Name', 'Mobile', 'Status', 'Batches / paid series', 'Tests taken', 'Attempts', 'Average %', 'Joined', 'Last seen'], ...(r.rows || []).map(x => [x.name, x.mobile, x.status, x.batches, x.tests, x.attempts, x.avg_pct == null ? '' : x.avg_pct, x.joined, x.last_seen])]);
  UI.toast('Students CSV downloaded');
}

/* ---------- access requests ---------- */
async function drawRequests() {
  if (UI.isPhone()) return drawTodo();
  const body = document.getElementById('sx-body'); if (!body) return;
  const L = pending(), can = AX.can('students', 'manage');
  [...V.rsel].forEach(id => { if (!L.some(s => s.id === id)) V.rsel.delete(id); });
  let orders = null;
  if (AX.can('store') && L.length) { const c = AX.cache.peek('store'); if (c) { const st = await c; if (st && st.ok) orders = st.orders || []; } else AX.data.store().then(st => { if (st && st.ok && document.getElementById('sx-reqs')) drawRequests(); }); }
  if (!document.getElementById('sx-body')) return;
  const hasOrder = s => orders && orders.some(o => o.mobile === s.mobile);
  const allOn = L.length && L.every(s => V.rsel.has(s.id));
  AX.set(body, h`<div id="sx-reqs">${L.length ? h`<div class="callout info" style="margin-bottom:14px">${icon('info')}<div class="sm">These students asked for access on the website. <b>Approve</b> gives them an access code to send on WhatsApp or Telegram. <b>Delete</b> removes the request (they can ask again). <b>Reject</b> removes it and stops that number from asking again.</div></div>
      ${can ? h`<div class="sx-lh"><input type="checkbox" data-act="rselAll" ${allOn ? raw('checked') : ''} aria-label="Select all requests"><span>${fmt.plural(L.length, 'request')}</span><span class="grow"></span>
        ${V.rsel.size ? h`<button class="btn sm ghost" data-act="rdelMany">${icon('trash', 15)} Delete ${V.rsel.size}</button><button class="btn sm danger" data-act="rejectMany">${icon('ban', 15)} Reject ${V.rsel.size}</button><button class="btn sm pri" data-act="approveMany" data-busy="Approving…">${icon('check', 15)} Approve ${V.rsel.size}</button>` : L.length > 1 ? h`<button class="btn sm soft" data-act="approveMany" data-all="1" data-busy="Approving…">${icon('check', 15)} Approve all ${L.length}</button>` : ''}</div>` : ''}
      <div class="card pad0">${join(L, s => h`<div class="sx-rq">${can ? h`<input type="checkbox" data-act="rsel" data-id="${s.id}" ${V.rsel.has(s.id) ? raw('checked') : ''} aria-label="Select ${nameOf(s)}">` : ''}
        ${UI.avatar(nameOf(s), s.id)}<div class="grow" style="min-width:150px"><div class="row gap6 wrap"><b>${nameOf(s)}</b>${hasOrder(s) ? UI.pill('Has a store order', 'info') : ''}</div><div class="xs mut"><span class="mono">${fmt.mobile(s.mobile)}</span> · requested ${fmt.ago(s.created)}</div></div>
        <div class="ops"><a class="btn sm ghost" href="${AX.u.wa(s.mobile, 'Hi ' + first(s) + ', ')}" target="_blank" rel="noopener" aria-label="WhatsApp">${icon('whatsapp', 15)}</a><button class="btn sm ghost" data-act="open" data-id="${s.id}">${icon('user', 15)} Profile</button>
          ${can ? h`<button class="btn sm ghost" data-act="rdel" data-id="${s.id}" title="Remove from the list (they can ask again)">${icon('trash', 15)} Delete</button><button class="btn sm danger" data-act="reject" data-id="${s.id}" title="Remove and stop this number from asking again">${icon('ban', 15)} Reject</button><button class="btn sm pri" data-act="approve" data-id="${s.id}" data-busy="">${icon('check', 15)} Approve & get code</button>` : ''}</div></div>`)}</div>`
    : h`<div class="card">${UI.empty({ icon: 'checkCircle', title: 'No access requests', text: 'When a student asks for access on the website, they show up here. You can also add a student yourself.', action: can ? h`<button class="btn pri sm" data-act="add">${icon('userPlus', 15)} Add student</button>` : '' })}</div>`}
    ${blockedHtml(can)}</div>`);
  if (V.blocked === undefined) {
    V.blocked = null;
    AX.api.call('cbt_admin_edit', 'req_blocked').then(r => { V.blocked = r.ok ? r.blocked || [] : { _err: r.error }; if (document.getElementById('sx-reqs')) drawRequests(); });
  }
}
/* ---------- Verification: store orders whose payment was sent and is waiting for a check (approve & unlock happens in the order) ---------- */
const verifyList = () => !V.D ? [] : (V.D.orders || []).filter(o => o.status !== 'paid' && o.status !== 'rejected' && (o.payer || o.utr)).sort((a, b) => AX.fmt.ms(a.paid_at || a.created_at) - AX.fmt.ms(b.paid_at || b.created_at));
const stuByMob = m => { const d = String(m || '').replace(/\D/g, '').slice(-10); return V.D.students.find(s => s.mobile === d) || null; };
function drawVerify() {
  if (UI.isPhone()) return drawTodo();
  const body = document.getElementById('sx-body'); if (!body) return;
  if (!AX.can('store')) return AX.set(body, h`<div class="card">${UI.empty({ tone: 'lock', icon: 'lock', title: 'Needs Store access', text: 'Payment checks are part of Orders. Ask the owner for Store access.' })}</div>`);
  if (!V.D.storeOk) return AX.set(body, h`<div class="card">${UI.empty({ tone: 'bad', icon: 'alert', title: 'Could not load orders', action: h`<button class="btn sm" data-act="retryTab">${icon('refresh', 15)} Try again</button>` })}</div>`);
  const L = verifyList(), req = pending().length;
  AX.set(body, h`<div class="sx-vq">
    <div class="row wrap between" style="margin-bottom:12px;gap:8px"><b>${L.length ? fmt.plural(L.length, 'payment') + ' waiting for a check' : 'No payments waiting'}</b>${req ? h`<a class="btn sm" href="#/students/requests">${icon('userPlus', 15)} ${fmt.plural(req, 'access request')} →</a>` : ''}</div>
    ${L.length ? h`<div class="card pad0 list">${join(L, o => { const s = stuByMob(o.mobile);
      return h`<div class="li sx-vr">${UI.avatar(o.name || 'Student', o.mobile, 'sm')}<div class="grow"><div class="t">${o.name || 'Student'} ${s ? '' : UI.pill('New student', 'info')}</div>
        <div class="s">${o.item_title || 'Order'} · <b>${fmt.inr(o.amount)}</b>${o.utr ? h` · UTR <span class="mono">${o.utr}</span>` : ''}${o.payer ? ' · paid by ' + o.payer : ''}</div><div class="xs mut">Sent ${fmt.ago(o.paid_at || o.created_at)} · order ${o.code}</div></div>
        <div class="row gap6">${s ? h`<button class="btn sm ghost" data-act="openS" data-id="${s.id}">${icon('user', 15)} Profile</button>` : ''}<button class="btn sm pri" data-act="vOrder" data-code="${o.code}">${icon('checkCircle', 15)} Check & approve</button></div></div>`; })}</div>`
      : h`<div class="card">${UI.empty({ icon: 'checkCircle', title: 'All payments checked', text: 'When a student pays and sends the UTR, it waits here until you approve it.' })}</div>`}</div>`);
}
/* ---------- Enrolments: who has which paid series and how it came (a store order, or given here) — from real orders and access ---------- */
function enrolRows() {
  const D = V.D, itemSer = new Map((D.items || []).map(i => [i.id, i.series_id])), out = [];
  (D.orders || []).filter(o => o.status === 'paid').forEach(o => { const s = stuByMob(o.mobile), sid = itemSer.get(o.item_id) || '';
    out.push({ s, name: o.name || (s ? nameOf(s) : 'Student'), mobile: o.mobile, ser: sid, title: o.item_title || ((D.series.find(x => x.id === sid) || {}).title) || 'Series', at: AX.fmt.ms(o.paid_at || o.created_at), src: +o.coupon_off > 0 ? 'Store · coupon' : +o.wallet_used > 0 ? 'Store · wallet' : 'Store order', amt: +o.amount || 0, has: s ? (s.access || []).includes(sid) : null, code: o.code }); });
  members().forEach(s => (s.access || []).forEach(sid => { if (!D.paidSet.has(sid) || out.some(r => r.s === s && r.ser === sid)) return;
    out.push({ s, name: nameOf(s), mobile: s.mobile, ser: sid, title: (D.series.find(x => x.id === sid) || {}).title || 'Series', at: 0, src: 'Given in admin', amt: null, has: true }); }));
  return out.sort((a, b) => (b.at || 0) - (a.at || 0));
}
// one enrolment on a phone (also the latest ones under Access)
const enrolP = e => h`<button type="button" class="spr" ${e.s ? raw('data-act="peek" data-id="' + AX.esc(e.s.id) + '"') : raw('disabled')}>${UI.avatar(e.name, e.s ? e.s.id : e.mobile)}<span class="m"><span class="n"><span class="ell">${e.name}</span></span><span class="d ell">${e.title}</span></span><span class="e">${e.amt == null ? UI.pill('Given in admin', 'vio') : UI.pill(fmt.inr(e.amt), 'ok')}<span class="w ${e.has === false ? 'wn' : ''}">${e.has === false ? 'Not unlocked' : e.at ? dShort(e.at) : ''}</span></span></button>`;
function drawEnrol() {
  const body = document.getElementById('sx-body'); if (!body) return;
  const all = enrolRows(), q = (V.eq || '').toLowerCase(), qd = q.replace(/\D/g, '');
  const L = all.filter(r => (V.es === 'all' || r.ser === V.es) && (V.esrc === 'all' || (V.esrc === 'store' ? r.src !== 'Given in admin' : r.src === 'Given in admin')) && (!q || r.name.toLowerCase().includes(q) || (qd.length > 2 && String(r.mobile).includes(qd))));
  const shownL = L.slice(0, 100 * ((V.emore || 0) + 1));
  AX.set(body, h`${UI.isPhone() ? h`<div class="spk-h"><a class="spk-b" href="#/students/access" aria-label="Back to Access">${icon('chevL', 20)}</a><b>All enrolments</b></div>` : ''}<div class="sx-tools"><div class="inp-wrap search">${icon('search', 17)}<input class="inp" id="sx-eq" type="search" value="${V.eq || ''}" placeholder="Search name or mobile…" autocomplete="off" aria-label="Search enrolments"></div>
      <select class="inp" id="sx-es" aria-label="Series"><option value="all">All series</option>${join(V.D.paid, x => h`<option value="${x.id}" ${V.es === x.id ? raw('selected') : ''}>${x.title}</option>`)}</select>
      <select class="inp" id="sx-esrc" aria-label="Source">${join([['all', 'Every source'], ['store', 'Store orders'], ['admin', 'Given in admin']], ([v, l]) => h`<option value="${v}" ${V.esrc === v ? raw('selected') : ''}>${l}</option>`)}</select></div>
    <div class="xs mut" style="margin:-4px 0 10px">${fmt.plural(L.length, 'enrolment')}${!V.D.storeOk && AX.can('store') ? ' · store orders could not be loaded' : !AX.can('store') ? ' · store orders need Store access' : ''}</div>
    ${L.length ? h`${UI.isPhone() ? h`<div class="card pad0 spl">${join(shownL, enrolP)}</div>` : h`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Student</th><th>Series</th><th>Enrolled</th><th>Source</th><th class="r">Amount</th><th>Access</th></tr></thead><tbody>${join(shownL, r => h`<tr class="${r.s ? 'click' : ''}" ${r.s ? raw(`data-act="openS" data-id="${AX.esc(r.s.id)}"`) : ''}>
        <td><b>${r.name}</b><div class="xs mut mono">${fmt.mobile(r.mobile)}</div></td><td>${r.title}</td><td>${r.at ? fmt.date(r.at) : h`<span class="mut">—</span>`}</td><td>${r.src}</td><td class="r">${r.amt == null ? '—' : fmt.inr(r.amt)}</td>
        <td>${r.has === true ? UI.pill('Unlocked', 'ok') : r.has === false ? UI.pill('Not unlocked', 'warn') : UI.pill('No account', '')}</td></tr>`)}</tbody></table></div>`}
      ${L.length > shownL.length ? h`<div class="row mt12" style="justify-content:center"><button class="btn sm" data-act="emore">Show 100 more · ${L.length - shownL.length} left</button></div>` : ''}`
      : h`<div class="card">${UI.empty({ icon: 'layers', title: 'No enrolments match', text: 'Paid store orders and series access given here show up in this list.' })}</div>`}`);
}
/* ---------- Segments: groups from real fields (activity, joining date, payment, batch); tap one to open the directory with it ---------- */
function drawSegments() {
  const body = document.getElementById('sx-body'); if (!body) return;
  const c = counts(), all = members().length || 1;
  const SG = [['active', 'Active', 'Seen in the last 7 days', 'activity'], ['today', 'Active today', 'Seen in the last 24 hours', 'live'], ['inactive', 'Inactive', 'Not seen for 7 days or more', 'clock'],
    ['new', 'Recently joined', 'Joined in the last 7 days', 'userPlus'], ['month', 'New this month', 'Joined since the 1st', 'calendar'], ['paid', 'Paid', 'Have at least one paid series', 'crown'], ['free', 'Free only', 'No paid series yet', 'gift'], ['blocked', 'Blocked', 'Cannot sign in', 'ban']];
  const card = (go, ic, t, d, n) => h`<a class="card sx-sg" href="${go}"><span class="si">${icon(ic, 17)}</span><div class="grow"><b>${t}</b><div class="xs mut">${d}</div></div><div class="sx-sgn"><b class="num">${fmt.num(n)}</b><span class="xs mut">${AX.fmt.pct(n, all)}</span></div></a>`;
  AX.set(body, h`${UI.isPhone() ? h`<div class="spk-h"><b class="ell">Tap a group to see its students</b></div>` : ''}<div class="section-t" style="margin-top:0">By activity and joining</div><div class="grid g3 sx-sgg">${join(SG, ([k, t, d, ic]) => card('#/students?s=' + k, ic, t, d, c[k] || 0))}</div>
    ${V.D.paid.length ? h`<div class="section-t">By batch (paid series)</div><div class="grid g3 sx-sgg">${join(V.D.paid, x => card('#/students?b=' + x.id, 'layers', x.title, 'Students with this series', members().filter(s => (s.access || []).includes(x.id)).length))}</div>` : ''}
    <p class="xs mut mt12">${icon('info', 13)} Segments are worked out live from the student list; they are not saved.</p>`);
}
/* ---------- phones: all directory filters in one bottom sheet ---------- */
function filterSheet() {
  if (!V.D) return; const c = counts();
  UI.modal({ title: 'Filters', size: 'narrow', foot: h`<button class="btn ghost" data-act="fReset">Clear</button><span class="sp"></span><button class="btn pri" data-close>Show students</button>`,
    body: h`<div class="col gap16"><div class="fld"><label>Show</label><div class="chips">${join(SEGS.filter(([k]) => k === 'all' || c[k] || V.s === k), ([k, l]) => h`<button type="button" class="chip ${V.s === k ? 'on' : ''}" data-fs="${k}">${l}<em>${c[k]}</em></button>`)}</div></div>
      ${V.D.paid.length ? h`<div class="fld"><label for="fs-b">Batch</label><select class="inp" id="fs-b"><option value="all">All batches</option>${join(V.D.paid, x => h`<option value="${x.id}" ${V.b === x.id ? raw('selected') : ''}>${x.title}</option>`)}</select></div>` : ''}
      <div class="fld"><label for="fs-o">Sort</label><select class="inp" id="fs-o">${join([['new', 'Newest first'], ['name', 'Name A–Z'], ['seen', 'Last seen'], ['tests', 'Most tests'], ['hi', 'Highest score'], ['lo', 'Lowest score']], ([v, l]) => h`<option value="${v}" ${V.o === v ? raw('selected') : ''}>${l}</option>`)}</select></div></div>`,
    onOpen(el) {
      const sync = () => { V.more = 0; const o = document.getElementById('sx-o'), bb = document.getElementById('sx-b'); if (o) o.value = V.o; if (bb) bb.value = V.b; drawSegs(); drawList(); };
      el.addEventListener('click', e => { const b = e.target.closest('[data-fs]'); if (b) { V.s = b.dataset.fs; el.querySelectorAll('[data-fs]').forEach(x => x.classList.toggle('on', x === b)); sync(); }
        if (e.target.closest('[data-act=fReset]')) { V.s = 'all'; V.b = 'all'; V.o = 'new'; el.querySelectorAll('[data-fs]').forEach(x => x.classList.toggle('on', x.dataset.fs === 'all')); const fb = el.querySelector('#fs-b'); if (fb) fb.value = 'all'; el.querySelector('#fs-o').value = 'new'; sync(); } });
      el.addEventListener('change', e => { if (e.target.id === 'fs-b') V.b = e.target.value; if (e.target.id === 'fs-o') V.o = e.target.value; sync(); });
    } });
}
// numbers whose request was rejected (v44): they cannot ask again until allowed
function blockedHtml(can) {
  const B = V.blocked;
  if (!B || B._err) return B && B._err === 'missing' ? h`<p class="xs mut mt12">${icon('info', 13)} Run <b>supabase_v44_edit_details.sql</b> so that Reject stops a number from asking again.</p>` : '';
  if (!B.length) return '';
  return h`<div class="row mt16"><button class="btn sm ghost" data-act="showBlocked">${icon(V.showBl ? 'chevD' : 'chevR', 15)} Rejected numbers (${B.length})</button></div>
    ${V.showBl ? h`<p class="xs mut" style="margin:6px 0 8px">These numbers cannot send a new request. Allow again to let them ask.</p><div class="card pad0">${join(B, x => h`<div class="sx-rq">${UI.avatar(x.name || x.mobile, x.mobile)}<div class="grow" style="min-width:150px"><b>${x.name || 'Unknown'}</b><div class="xs mut"><span class="mono">${fmt.mobile(x.mobile)}</span> · rejected ${fmt.ago(x.at)}${x.note ? ' · ' + x.note : ''}</div></div>
      ${can ? h`<div class="ops"><button class="btn sm" data-act="allow" data-m="${x.mobile}" data-busy="">${icon('undo', 15)} Allow again</button></div>` : ''}</div>`)}</div>` : ''}`;
}
async function allowNum(mobile, btn) {
  await UI.busy(btn, async () => {
    const r = await AX.api.call('cbt_admin_edit', 'req_allow', { mobile });
    if (!r.ok) return UI.err(r);
    if (Array.isArray(V.blocked)) V.blocked = V.blocked.filter(x => x.mobile !== mobile);
    UI.toast(fmt.mobile(mobile) + ' can ask for access again');
    drawRequests();
  });
}
async function approve(id, btn) {
  const go = async () => {
    const r = await AX.api.admin('student_approve', { id });
    if (!r.ok) return UI.err(r);
    V.rsel.delete(id); changed();
    showCode(r.name, r.mobile, r.code, 'Approved ✓');
  };
  return btn ? UI.busy(btn, go) : go();
}
// mode 'reject' (default): remove + stop the number from asking again (v44) · 'delete': only remove
async function reject(ids, mode) {
  ids = (ids || []).filter(Boolean); if (!ids.length) return;
  if (!V.D) { const r = await load(false); if (!r.ok) return UI.err(r.r); }
  const stop = mode !== 'delete';
  const one = ids.length === 1 && V.D.students.find(s => s.id === ids[0]);
  const who = one ? 'the request from ' + nameOf(one) : ids.length + ' requests';
  const ok = await UI.confirm(stop
    ? { title: 'Reject ' + who + '?', text: 'The request is removed and ' + (one ? 'this number' : 'these numbers') + ' cannot ask again. You can allow it again under “Rejected numbers”.', yes: 'Reject', tone: 'danger' }
    : { title: 'Delete ' + who + '?', text: 'The request is removed from the list. They can still ask again from the website — use Reject to stop that.', yes: 'Delete', tone: 'danger' });
  if (!ok) return;
  let n = 0, miss = false;
  for (const id of ids) {
    let r = stop && !miss ? await AX.api.call('cbt_admin_edit', 'req_reject', { id }) : { ok: false, error: 'missing' };
    if (!r.ok && r.error === 'missing') { if (stop) miss = true; r = await AX.api.admin('student_delete', { id }); }
    if (r.ok) { n++; V.rsel.delete(id); } else if (ids.length === 1) UI.err(r);
  }
  if (n) UI.toast(stop && !miss ? (n === 1 ? 'Request rejected · this number cannot ask again' : n + ' requests rejected') : (n === 1 ? 'Request deleted' : n + ' requests deleted'));
  if (miss) UI.toast('Run supabase_v44_edit_details.sql so that Reject stops a number from asking again.', { tone: 'warn' });
  V.blocked = undefined;
  if (DR && ids.includes(DR.id)) DR.api.close();
  changed();
}
AX.rejectRequest = reject;
async function approveMany(ids, btn) {
  ids = ids.filter(Boolean); if (!ids.length) return;
  const ok = await UI.confirm({ title: 'Approve ' + fmt.plural(ids.length, 'request') + '?', text: 'Each student gets an access code. You will see all the codes next, with a button to send each one.', yes: 'Approve all' });
  if (!ok) return;
  const out = [];
  await UI.busy(btn, async () => {
    let i = 0;
    for (const id of ids) {
      i++; btn.innerHTML = '<span class="spin"></span><span>' + i + ' of ' + ids.length + '</span>';
      const s = V.D.students.find(x => x.id === id), r = await AX.api.admin('student_approve', { id });
      out.push(r.ok ? { name: r.name, mobile: r.mobile, code: r.code } : { name: nameOf(s), mobile: s ? s.mobile : '', error: AX.errText(r) });
      V.rsel.delete(id);
    }
  });
  changed();
  codesModal('Approved ' + out.filter(x => x.code).length + ' of ' + out.length, out);
}

/* ---------- codes: one code, or a list of codes ---------- */
function showCode(name, mobile, code, title) {
  const msg = stuMsg({ name, mobile, code });
  UI.modal({ title: title || 'Access code ready', sub: name + ' · ' + fmt.mobile(mobile),
    icon: h`<span class="pill gold" style="height:28px;width:28px;padding:0;justify-content:center">${icon('key', 15)}</span>`,
    body: h`<div class="code-big" aria-label="Access code">${fmtCode(code)}</div>
      <p class="sm mut mt12" style="line-height:1.55">Save or send this code now. For safety it is stored only in scrambled form, so it cannot be shown again. If it is lost, create a new code.</p>
      <div class="section-t" style="margin-top:16px">Message preview</div><div class="well s3-msg">${msgHtml(msg)}</div>
      <p class="xs mut mt8">Telegram: the message is copied first — paste it in the chat that opens.</p>`,
    foot: h`<a class="btn soft" href="${AX.u.wa(mobile, msg)}" target="_blank" rel="noopener">${icon('whatsapp', 16)} WhatsApp</a><a class="btn" href="${AX.u.tg(mobile)}" target="_blank" rel="noopener" data-act="tg">${icon('telegram', 16)} Telegram</a><button class="btn" data-act="copy">${icon('copy', 16)} Copy message</button><span class="sp"></span><button class="btn pri" data-close>Done</button>`,
    sticky: true,
    onOpen(el) { AX.act(el, { async copy() { if (await AX.u.copy(msg)) UI.toast('Message copied'); }, tg() { AX.u.copy(AX.u.tgText(msg)); UI.toast('Message copied — paste it in Telegram'); } }); }
  });
}
function codesModal(title, rows) {
  const okRows = rows.filter(x => x.code), all = okRows.map(x => x.name + ' | ' + x.mobile + ' | ' + fmtCode(x.code)).join('\n');
  UI.modal({ title, sub: okRows.length ? 'Copy this list now — the codes cannot be shown again.' : '', size: 'wide', sticky: true,
    body: h`<div class="card pad0 flat">${join(rows, (x, i) => h`<div class="s3-li" style="padding:12px 16px">${UI.avatar(x.name, x.mobile, 'sm')}<div class="grow"><b class="ell" style="display:block">${x.name}</b><div class="xs mut mono">${fmt.mobile(x.mobile)}</div></div>
        ${x.code ? h`<span class="mono b" style="color:var(--gold);letter-spacing:.08em">${fmtCode(x.code)}</span><a class="ibtn sm line" href="${AX.u.wa(x.mobile, stuMsg({ name: x.name, mobile: x.mobile, code: x.code }))}" target="_blank" rel="noopener" aria-label="Send on WhatsApp" title="Send on WhatsApp">${icon('whatsapp', 16)}</a><button class="ibtn sm line" data-act="cp" data-i="${i}" aria-label="Copy message" title="Copy message">${icon('copy', 16)}</button>` : UI.pill(x.error || 'Failed', 'bad')}</div>`)}</div>`,
    foot: h`${okRows.length ? h`<button class="btn" data-act="all">${icon('copy', 16)} Copy all codes</button>` : ''}<span class="sp"></span><button class="btn pri" data-close>Done</button>`,
    onOpen(el) { AX.act(el, { async all() { if (await AX.u.copy(all)) UI.toast('All codes copied'); }, async cp(b) { const x = rows[+b.dataset.i]; if (await AX.u.copy(stuMsg({ name: x.name, mobile: x.mobile, code: x.code }))) UI.toast('Message for ' + x.name + ' copied'); } }); }
  });
}

/* ---------- add students ---------- */
function addStudent() {
  if (!AX.can('students', 'manage')) return UI.toast('You can only view students.', { tone: 'warn' });
  let mode = 'one';
  UI.modal({ title: 'Add students', sub: 'They get an access code at once. Send it on WhatsApp or Telegram.', size: 'wide',
    body: h`<div class="seg" style="margin-bottom:16px" id="am-seg"><button type="button" class="on" data-m="one">${icon('user', 15)} One student</button><button type="button" data-m="many">${icon('users', 15)} Many at once</button></div>
      <form id="am1" class="form-grid" autocomplete="off">${AX.f.input({ name: 'name', label: 'Full name', placeholder: 'Rahul Sharma', max: 60 })}${AX.f.input({ name: 'mobile', label: 'Mobile number', type: 'tel', inputmode: 'numeric', placeholder: '10-digit number', max: 16 })}</form>
      <form id="am2" class="hide">${AX.f.textarea({ name: 'lines', label: 'One student per line: name, mobile', rows: 7, placeholder: 'Rahul Sharma, 9876543210\nPriya Singh, 9123456780' })}<div class="hint xs mut mt8" id="am2c">Paste from a spreadsheet or WhatsApp. Each line needs a name and a 10-digit number.</div></form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="go" data-busy="Creating…">${icon('key', 16)} <span id="am-go">Create & get code</span></button>`,
    onOpen(el, close) {
      const f1 = el.querySelector('#am1'), f2 = el.querySelector('#am2');
      el.querySelector('#am-seg').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m; el.querySelectorAll('#am-seg button').forEach(x => x.classList.toggle('on', x === b)); f1.classList.toggle('hide', mode !== 'one'); f2.classList.toggle('hide', mode === 'one'); AX.set(el.querySelector('#am-go'), mode === 'one' ? 'Create & get code' : 'Create all & get codes'); (mode === 'one' ? f1.querySelector('input') : f2.querySelector('textarea')).focus(); });
      const parse = () => String(f2.querySelector('textarea').value || '').split('\n').map(l => l.trim()).filter(Boolean).map(line => { const m = line.match(/(\+?\d[\d\s\-]{8,}\d)/); if (!m) return { line, error: 'no mobile number found' }; return { line, mobile: m[1].replace(/\D/g, '').slice(-10), name: line.replace(m[1], '').replace(/^[\s,;:|\-–]+|[\s,;:|\-–]+$/g, '') }; });
      f2.addEventListener('input', () => { const L = parse(); AX.set(el.querySelector('#am2c'), L.length ? h`<b>${L.filter(x => !x.error).length}</b> ready${L.some(x => x.error) ? h` · <span style="color:var(--bad)">${L.filter(x => x.error).length} without a number</span>` : ''}` : 'Paste from a spreadsheet or WhatsApp. Each line needs a name and a 10-digit number.'); });
      f1.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('[data-act=go]').click(); } });
      AX.act(el, { async go(btn) {
        if (mode === 'one') {
          AX.f.clearErrors(f1);
          const d = AX.f.read(f1), name = String(d.name || '').trim().replace(/\s+/g, ' '), mobile = String(d.mobile || '').replace(/\D/g, '').slice(-10);
          if (name.length < 2) return AX.f.error(f1, 'name', 'Please enter a name.');
          if (mobile.length !== 10) return AX.f.error(f1, 'mobile', 'Please enter a valid 10-digit mobile number.');
          await UI.busy(btn, async () => {
            const r = await AX.api.admin('student_add', { name, mobile });
            if (!r.ok) {
              if (r.error === 'exists') return AX.f.error(f1, 'mobile', 'This mobile number already has an account. Use the student’s Account → New access code.');
              if (r.error === 'name') return AX.f.error(f1, 'name', 'Please enter a name.');
              if (r.error === 'mobile') return AX.f.error(f1, 'mobile', 'Please enter a valid 10-digit mobile number.');
              return UI.err(r);
            }
            close(); changed(); showCode(r.name || name, r.mobile || mobile, r.code, 'Access code ready');
          });
        } else {
          const L = parse(); if (!L.length) return UI.toast('Paste at least one line: name, mobile', { tone: 'warn' });
          const out = [];
          await UI.busy(btn, async () => {
            let i = 0;
            for (const x of L) {
              i++; btn.innerHTML = '<span class="spin"></span><span>Creating ' + i + ' of ' + L.length + '…</span>';
              if (x.error) { out.push({ name: x.line, mobile: '', error: x.error }); continue; }
              const r = await AX.api.admin('student_add', { name: x.name, mobile: x.mobile });
              out.push(r.ok ? { name: r.name || x.name, mobile: r.mobile || x.mobile, code: r.code } : { name: x.name || x.line, mobile: x.mobile, error: r.error === 'exists' ? 'already has an account' : r.error === 'name' || r.error === 'mobile' ? 'invalid' : AX.errText(r) });
            }
          });
          close(); changed();
          codesModal(out.filter(x => x.code).length + ' created, ' + out.filter(x => !x.code).length + ' skipped', out);
        }
      } });
      setTimeout(() => { if (!UI.isPhone()) f1.querySelector('input').focus(); }, 60);
    }
  });
}
// "New code for a student" — find anyone by name or number
async function codeFor() {
  const r = await AX.data.students(); if (!r.ok) return UI.err(r);
  UI.modal({ title: 'New code for a student', sub: 'A new code signs the student out of all their phones. Use it only if they lost their code.', size: 'narrow',
    body: h`<div class="inp-wrap">${icon('search', 17)}<input class="inp" id="cf-q" type="search" placeholder="Type to search…" autocomplete="off"></div><div class="list mt12" id="cf-r"><div class="sm mut">Type at least 2 letters or digits.</div></div>`,
    onOpen(el, close) {
      const i = el.querySelector('#cf-q');
      i.addEventListener('input', () => { const q = i.value.trim().toLowerCase(), qd = q.replace(/\D/g, '');
        const L = q.length < 2 ? [] : (r.students || []).filter(s => (qd && s.mobile.includes(qd)) || nameOf(s).toLowerCase().includes(q)).slice(0, 8);
        AX.set(el.querySelector('#cf-r'), q.length < 2 ? h`<div class="sm mut">Type at least 2 letters or digits.</div>` : L.length ? join(L, s => h`<div class="s3-li">${UI.avatar(nameOf(s), s.id, 'sm')}<div class="grow"><b class="ell" style="display:block">${nameOf(s)}</b><div class="xs mut">${fmt.mobile(s.mobile)} · ${s.status}</div></div><button class="btn sm" data-act="nc" data-id="${s.id}">${icon('key', 14)} New code</button></div>`) : h`<div class="sm mut">No student found.</div>`); });
      AX.act(el, { nc(b) { close(); newCode((r.students || []).find(s => s.id === b.dataset.id)); } });
      setTimeout(() => i.focus(), 60);
    } });
}
async function newCode(s) {
  if (!s) return;
  if (s.status === 'pending') return approve(s.id);
  const ok = await UI.confirm({ title: 'Create a new access code for ' + nameOf(s) + '?', text: 'The old code and all their devices will stop working. They sign in again with the new code.', yes: 'Create new code' });
  if (!ok) return;
  const r = await act('student_code', { id: s.id });
  if (!r.ok) return;
  changed(); showCode(r.name || nameOf(s), r.mobile || s.mobile, r.code, 'New access code');
}

/* ---------- student 360° drawer ---------- */
const TABS0 = [['overview', 'Overview', 'grid'], ['access', 'Series & access', 'unlock'], ['results', 'Tests & results', 'trophy'], ['payments', 'Payments', 'wallet', 'payments'], ['devices', 'Devices', 'smartphone'], ['activity', 'Activity', 'history'], ['account', 'Account', 'settings']];
// a tab that needs another permission is not shown to people without it
const tabsFor = () => TABS0.filter(t => !t[3] || AX.can(t[3]));
const TABS = TABS0;
const cheat = force => AX.can('integrity') ? AX.cache.get('cheat', () => AX.api.call('cbt_admin_cheat', 'get'), 30000, force) : Promise.resolve({ ok: false, error: 'forbidden' });
function findStudent(x) {
  if (!V.D || x == null) return null;
  const k = String(x), d = k.replace(/\D/g, '').slice(-10);
  return V.D.students.find(s => s.id === k) || (/^[\d\s+()-]{10,}$/.test(k) ? V.D.students.find(s => s.mobile === d) : null);
}
const goStudent = (id, tab) => AX.go('students/' + id, tab && tab !== 'overview' ? { tab } : undefined);
const tabOf = t => TABS.some(x => x[0] === t) ? t : 'overview';
// the profile is one page: #/students/<id>[?tab=access]. DR is its state (also used by the quick drawer other modules open)
async function profilePage(ctx, x) {
  DR = null;
  ctx.head({ title: 'Student profile', crumb: 'Student', bar: 'Student' });
  const had = warm() && findStudent(x);
  if (!had) AX.set(ctx.el, UI.skeleton(6));
  const r = had ? { ok: true } : await load(true);
  if (!ctx.alive()) return;
  if (!r.ok) { AX.set(ctx.el, UI.errorBox(r.r)); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
  const s = findStudent(x);
  if (!s) { AX.set(ctx.el, h`<div class="card">${UI.empty({ icon: 'user', title: 'Student not found', text: 'They may have been deleted.', action: h`<a class="btn sm" href="#/students">${icon('chevL', 15)} All students</a>` })}</div>`); return; }
  ctx.head({ title: 'Student profile', crumb: nameOf(s), bar: 'Student' });
  AX.set(ctx.el, h`<div class="sp-page"><div id="s3-head"></div><div id="s3-body"></div></div>`);
  const root = ctx.el.firstElementChild;
  DR = { id: s.id, tab: tabOf(ctx.q.tab), cheat: null, page: true, api: { el: root, close() { AX.go('students'); } } };
  wireDrawer(root);
  drawDrawer(); loadInfo();
  if (had) quiet(ctx, () => { if (DR && DR.id === s.id) drawDrawer(true); });
  if (AX.can('integrity')) cheat().then(c => { if (DR && DR.id === s.id && c.ok) { DR.cheat = c; drawDrawer(true); } });
}
// other modules (access check, payments, orders, results) open a quick side view so their own list keeps its place
async function openStudent(x, tab) {
  const c0 = AX.current && AX.current();
  if (c0 && c0.mod === 'students') { if (!V.D || Date.now() - V.D.at > 30000) await load(false); const s0 = findStudent(x); return s0 ? goStudent(s0.id, tab) : AX.go('students/' + x); }
  if (!V.D || Date.now() - V.D.at > 30000) { const r = await load(false); if (!r.ok) return UI.err(r.r); }
  let s = findStudent(x);
  if (!s) { const r = await load(true); if (!r.ok) return UI.err(r.r); s = findStudent(x); }
  if (!s) return UI.toast('This student was not found. They may have been deleted.', { tone: 'warn' });
  if (UI.isPhone()) return tab && tab !== 'overview' ? goStudent(s.id, tab) : peek(s.id);   // phones: the same short sheet as in the Students list
  if (DR && !DR.page) DR.api.close();
  DR = { id: s.id, tab: tabOf(tab), cheat: null };
  DR.api = UI.drawer({ size: 'wide', title: nameOf(s), head: h`<div class="row gap8"><b class="ell">${nameOf(s)}</b><a class="btn xs soft" href="#/students/${s.id}" data-close>${icon('user', 13)} Full profile</a></div>`, body: h`<div class="sp-page in-dr"><div id="s3-head"></div><div id="s3-body"></div></div>`,
    onClose() { DR = null; },
    onOpen(el) { wireDrawer(el); }
  });
  drawDrawer();
  loadInfo();
  if (AX.can('integrity')) cheat().then(r => { if (DR && r.ok) { DR.cheat = r; drawDrawer(true); } });
}
AX.openStudent = (x, tab) => openStudent(x, tab);
// v44: email, mobile number history and corrected store orders of the open student
async function loadInfo() {
  if (!DR) return;
  const id = DR.id, r = await AX.api.call('cbt_admin_edit', 'info', { id });
  if (!DR || DR.id !== id) return;
  DR.info = r.ok ? r : { _err: r.error || 'server' };
  drawDrawer(true);
}
const infoOk = () => DR && DR.info && !DR.info._err;

function statusPill(s, su) {
  return su ? UI.pill('Suspended', 'bad', true) : s.status === 'blocked' ? UI.pill('Blocked', 'bad', true) : s.status === 'pending' ? UI.pill('Access request', 'gold', true) : seenCls(s) === 'live' ? h`<span class="pill ok"><span class="live-dot"></span> Online now</span>` : UI.pill('Active', 'ok', true);
}
const suspOf = s => DR && DR.cheat && DR.cheat.ok ? (DR.cheat.suspended || []).find(x => x.mobile === s.mobile) : null;
const unmasked = s => /^\d{10}$/.test(String(s.mobile || ''));   // the server sends a cut number (98•••••210) without the Contacts permission: never undo that here
function rankOf(x) {   // 1 + the people who scored higher in the same test (results already loaded)
  const L = x.test_id && V.D.byTest.get(x.test_id); if (!L || L.length < 2) return null;
  return { r: 1 + L.filter(y => y.score > x.score).length, n: L.length };
}
// still: nothing was tapped, new data came in. Then only what is different is drawn, without the entrance movement.
function drawDrawer(still) {
  if (!DR) return;
  const el = DR.api.el, s = V.D.students.find(x => x.id === DR.id);
  if (!s) { DR.api.close(); return; }
  const su = suspOf(s), M = money(s), R = V.D.results.get(s.mobile) || [], can = AX.can('students', 'manage'), isNew = s.created && Date.now() - s.created < 7 * DAY;
  const pv = pendOf(s), ok10 = unmasked(s);
  if (UI.isPhone()) put(el.querySelector('#s3-head'), h`<div class="sp-card">
    <div class="pk-h">${UI.avatar(nameOf(s), s.id, 'lg')}<div class="grow"><h2 class="ell">${nameOf(s)}</h2><div class="pk-c"><span class="mono">${fmt.mobile(s.mobile)}</span>${ok10 ? h` <button type="button" class="ibtn xs" data-copy="${s.mobile}" aria-label="Copy number">${icon('copy', 14)}</button>` : ''}</div></div></div>
    <div class="sp-pl">${statusPill(s, su)}${isNew ? UI.pill('New', 'info') : ''}${isPaid(s) ? UI.pill('Paid', 'gold') : ''}<span>Joined ${s.created ? fmt.date(s.created) : '–'}</span></div>
    ${infoOk() && DR.info.email ? h`<div class="sp-em mt8">${icon('inbox', 13)} ${DR.info.email}</div>` : ''}
    ${infoOk() && (DR.info.changes || []).length ? h`<div class="xs mt8" style="color:var(--gold)">${icon('refresh', 12)} Number changed ${fmt.ago(DR.info.changes[0].at)} · old: <span class="mono">${fmt.mobile(DR.info.changes[0].old)}</span></div>` : ''}
    ${s.status === 'pending' ? '' : h`<div class="sp-bar pk-a">${ok10 ? h`<a class="t-blue" href="${AX.u.tel(s.mobile)}"><i>${icon('phone', 18)}</i>Call</a><a class="t-grn" href="${AX.u.wa(s.mobile, 'Hi ' + first(s) + ', ')}" target="_blank" rel="noopener"><i>${icon('whatsapp', 18)}</i>WhatsApp</a>` : ''}<button type="button" class="t-vio" data-act="dMsgMenu"><i>${icon('msg', 18)}</i>Message</button><button type="button" class="t-yel" data-act="dMore"><i>${icon('more', 18)}</i>More</button></div>`}
  </div>`);
  else put(el.querySelector('#s3-head'), h`<div class="sp-card">
    <div class="sp-top">${avatarW(s, 'lg')}<div class="sp-id">
      <div class="sp-nm"><h2>${nameOf(s)}</h2><span class="sp-bd">${statusPill(s, su)}${isNew ? UI.pill('New', 'info') : ''}${isPaid(s) ? UI.pill('Paid', 'gold') : ''}</span></div>
      <div class="sp-ct"><span class="mono">${fmt.mobile(s.mobile)}</span>${ok10 ? h`<button class="ibtn xs" data-copy="${s.mobile}" aria-label="Copy number" title="Copy number">${icon('copy', 14)}</button>` : ''}
        ${infoOk() && DR.info.email ? h`<span class="sp-em">${icon('inbox', 13)} ${DR.info.email}</span>` : ''}</div>
      <div class="sp-fx"><span>${icon('calendar', 13)} Joined ${s.created ? fmt.date(s.created) : '—'}</span><span class="${seenCls(s) === 'live' ? 'live' : ''}">${icon('clock', 13)} ${seenTxt(s)}</span><span>${icon('smartphone', 13)} ${s.devices || 0}/${s.max_devices || 2} phones</span></div>
      ${infoOk() && (DR.info.changes || []).length ? h`<div class="xs mt8" style="color:var(--gold)">${icon('refresh', 12)} Number changed ${fmt.ago(DR.info.changes[0].at)} · old: <span class="mono">${fmt.mobile(DR.info.changes[0].old)}</span></div>` : ''}
    </div>
    ${s.status === 'pending' ? '' : h`<div class="sp-bar"><button class="btn sm" data-act="dMsgMenu">${icon('msg', 15)} Message</button>
      ${can && V.D.paid.length ? h`<button class="btn sm pri" data-act="tab" data-v="access">${icon('unlock', 15)} Give access</button>` : ''}
      ${can ? h`<button class="btn sm" data-act="tab" data-v="account">${icon('edit', 15)} Edit</button>` : ''}
      ${can ? h`<button class="btn sm ${s.status === 'blocked' ? 'soft' : 'danger'} sp-blk" data-act="dBlock">${icon(s.status === 'blocked' ? 'unlock' : 'ban', 15)} ${s.status === 'blocked' ? 'Unblock' : 'Block'}</button>` : ''}
      <button class="btn sm sp-more" data-act="dMore" aria-label="More actions">${icon('more', 16)}<span>More</span></button></div>`}</div>
  </div>`);
  const counts = { results: R.length || '', payments: M ? M.n || '' : '' };
  const bd = el.querySelector('#s3-body');
  if (!bd.querySelector('.s3-tabs')) AX.set(bd, h`<nav class="s3-tabs" role="tablist"></nav><div id="s3-note"></div><div id="s3-tab"></div>`);
  // the strip stays: only its mark moves (the black pill slides), so nothing blinks when a tab is tapped
  const nav = bd.querySelector('.s3-tabs'), built = !nav.childElementCount, key = JSON.stringify(counts) + tabsFor().map(t => t[0]);
  if (nav.dataset.k !== key) { nav.dataset.k = key; AX.set(nav, h`${join(tabsFor(), ([k, l, ic]) => h`<button type="button" role="tab" class="${DR.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}" aria-selected="${DR.tab === k ? 'true' : 'false'}">${UI.isPhone() ? h`<span>${{ access: 'Access', results: 'Tests' }[k] || l}</span>` : h`${icon(ic, 16)}<span>${l}</span>`}${counts[k] ? h`<em>${counts[k]}</em>` : ''}</button>`)}`); }
  nav.querySelectorAll('button').forEach(b => { const on = b.dataset.v === DR.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
  put(bd.querySelector('#s3-note'), h`${s.status === 'pending' ? h`<div class="callout gold" style="margin-bottom:16px">${icon('userPlus')}<div class="grow"><b>Access request</b><div class="sm">Requested ${fmt.ago(s.created)}. Approve to create their access code.</div>${can ? h`<div class="row mt8"><button class="btn sm pri" data-act="dApprove" data-busy="">${icon('check', 15)} Approve & get code</button><button class="btn sm ghost" data-act="dDelReq">${icon('trash', 15)} Delete</button><button class="btn sm danger" data-act="dReject">${icon('ban', 15)} Reject</button></div>` : ''}</div></div>` : ''}
    ${pv.length ? h`<div class="callout gold" style="margin-bottom:16px">${icon('wallet')}<div class="grow"><b>${pv.length > 1 ? pv.length + ' payments to verify' : 'Payment to verify'}</b>${join(pv, o => h`<div class="row wrap mt8" style="gap:8px"><span class="sm grow">${o.item_title || 'Order'} · <b>${fmt.inr(o.amount)}</b>${o.utr ? h` · UTR <span class="mono">${o.utr}</span>` : ''}</span><button class="btn sm pri" data-act="dOrder" data-code="${o.code}">${icon('checkCircle', 15)} Check & approve</button></div>`)}</div></div>` : ''}`);
  const tb = bd.querySelector('#s3-tab'); tb.classList.toggle('still', !!still);
  put(tb, tabHtml(s, DR.tab, su, M, R), !still);
  if (UI.isPhone()) { const on = nav.querySelector('.on'); if (on && !still) nav.scrollTo({ left: on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2, behavior: built ? 'auto' : 'smooth' }); }   // the open tab is always in view
  if (built && AX.thumbs) AX.thumbs();
}
function tabHtml(s, tab, su, M, R) {
  const can = AX.can('students', 'manage'), p = V.D.perf.get(s.mobile);
  if (tab === 'overview') {
    const acc = V.D.paid.filter(x => (s.access || []).includes(x.id)), n = p ? p.n : s.attempts || 0;
    // score trend: the last 3 tests against the 3 before them (R is newest first)
    const sc = R.map(pct), a3 = sc.slice(0, 3), b3 = sc.slice(3, 6), av = l => l.reduce((t, v) => t + v, 0) / l.length;
    const diff = a3.length && b3.length ? Math.round(av(a3) - av(b3)) : null;
    const lr = R.length ? rankOf(R[0]) : null, pr = R.length > 1 ? rankOf(R[1]) : null;
    const last10 = sc.slice(0, 10).reverse();
    const stat = (cls, ic, l, v, sub, foot) => h`<div class="sp-st ${cls}"><div class="sp-st-h"><span class="sp-st-i">${icon(ic, 16)}</span>${l}</div><div class="sp-st-v">${v}</div>${sub ? h`<div class="sp-st-s">${sub}</div>` : ''}${foot || ''}</div>`;
    const dchip = diff == null ? '' : h`<span class="pill ${diff > 0 ? 'ok' : diff < 0 ? 'bad' : ''}">${diff > 0 ? '▲ +' : diff < 0 ? '▼ ' : '● '}${diff}%</span>`;
    const pc = (cls, ic, v, l, f, tb) => {
      const inner = h`<span class="pc-b"><span class="pc-t">${icon(ic, 18)}</span><span class="grow" style="min-width:0"><span class="pc-v" style="display:block">${v}</span><span class="pc-l" style="display:block">${l}</span></span></span><span class="pc-f">${f}${tb ? h`<span class="pc-go">${icon('chevR', 14)}</span>` : ''}</span>`;
      return tb ? h`<button type="button" class="pc ${cls}" data-act="tab" data-v="${tb}">${inner}</button>` : h`<div class="pc ${cls}">${inner}</div>`;
    };
    return h`<div class="sp-stats">
        ${stat('perf', 'chart', 'Average score', p ? h`<span class="${tone(p.avg)}-t">${p.avg}%</span>` : '—', h`${dchip}<span>${p ? 'Best ' + p.best + '%' : 'No tests yet'}${diff == null && p ? ' · trend needs 4+ tests' : diff != null ? ' · last 3 vs 3 before' : ''}</span>`,
          sc.length > 1 ? h`<div class="sp-spark spark-in">${UI.chart.spark(sc.slice(0, 20).reverse(), { w: 260, h: 56 })}</div>` : '')}
        ${stat('tests', 'trophy', 'Tests taken', n, lr ? h`<span>Latest rank <b>#${lr.r}</b> of ${lr.n}${pr ? ' · before #' + pr.r : ''}</span>` : p && p.lt ? h`<span class="ell">Last: ${p.lt}</span>` : '',
          last10.length ? h`<div class="sp-mb" aria-label="Last ${last10.length} scores">${join(last10, v => h`<i class="${tone(v)}" style="--v:${Math.max(4, v)}" title="${v}%"></i>`)}</div>` : '')}
        ${stat('act', 'activity', 'Last activity', !s.last_seen ? 'Never' : seenCls(s) === 'live' ? 'Online now' : fmt.ago(s.last_seen), p && p.last ? h`<span>Last test ${fmt.ago(p.last)}${p.lt ? ' · ' + p.lp + '%' : ''}</span>` : h`<span>Joined ${s.created ? fmt.ago(s.created) : '—'}</span>`,
          p && p.lt ? h`<div class="sp-lt">${icon('trophy', 14)}<span class="ell">${p.lt}</span></div>` : '')}
      </div>
      <div class="pcs sp-pcs">
        ${pc('lav', 'unlock', acc.length, 'Series owned', V.D.paid.length ? 'of ' + V.D.paid.length + ' paid' : 'No paid series', 'access')}
        ${M ? pc('yel', 'wallet', M.total ? fmt.inr(M.total) : M.n ? 'Free' : '—', 'Total paid', M.n ? fmt.plural(M.n, 'payment') : 'No payment recorded', AX.can('payments') ? 'payments' : '') : ''}
        ${pc('blue', 'smartphone', (s.devices || 0) + '/' + (s.max_devices || 2), 'Phones', 'Signed-in devices', 'devices')}
        ${pc('grn', 'target', lr ? '#' + lr.r : R.length || '—', lr ? 'Latest rank' : 'Results', lr ? 'of ' + lr.n + ' students' : fmt.plural(R.length, 'result'), 'results')}
      </div>
      <div class="sp-two">
        <div class="card sp-res"><div class="card-h"><h3>Recent results</h3><span class="grow"></span>${R.length > 5 ? h`<button class="btn xs ghost" data-act="tab" data-v="results">All ${R.length} ${icon('arrowR', 13)}</button>` : ''}</div>
          ${!AX.can('results') ? h`<div class="sm mut">Needs Results access.</div>` : R.length ? h`<div class="sp-rl">${join(R.slice(0, 5), x => resRow(x))}</div>` : h`<div class="sm mut">No tests taken yet.</div>`}</div>
        <div class="card sp-acc"><div class="card-h"><h3>Series access</h3><span class="grow"></span><button class="btn xs ghost" data-act="tab" data-v="access">Manage ${icon('arrowR', 13)}</button></div>${acc.length ? h`<div class="sp-acl">${join(acc, x => h`<div class="sp-ac"><span class="sp-ac-i" style="--c:${AX.u.hue(x.id)}">${icon('layers', 14)}</span><span class="ell grow">${x.title}</span>${icon('checkCircle', 15)}</div>`)}</div>` : h`<div class="sm mut">${V.D.paid.length ? 'No paid series unlocked yet.' : 'No paid series yet.'}</div>`}</div>
      </div>`;
  }
  if (tab === 'access') {
    const free = V.D.series.filter(x => x.is_free), how = new Map();
    enrolRows().filter(r => r.s && r.s.id === s.id).forEach(r => { if (!how.has(r.ser)) how.set(r.ser, r); });
    return h`<p class="sm mut" style="margin-bottom:12px">Switch on a paid series to unlock all its tests for ${first(s)}. ${can ? '' : 'You can only view this.'}</p>
      ${V.D.paid.length ? h`<div class="card flat" style="padding:4px 16px">${join(V.D.paid, x => { const on = (s.access || []).includes(x.id); return h`<div class="s3-li"><span class="av sm" style="--c:${AX.u.hue(x.id)}">${icon('layers', 15)}</span><div class="grow"><b class="ell" style="display:block">${x.title}</b><div class="xs mut">${on && how.get(x.id) ? how.get(x.id).src + (how.get(x.id).at ? ' · ' + fmt.date(how.get(x.id).at) : '') + (how.get(x.id).amt ? ' · ' + fmt.inr(how.get(x.id).amt) : '') : on ? 'Given in admin' : (x.price_label || 'Paid series')}${x.active === false ? ' · hidden' : ''}</div></div>
          <label class="sw"><input type="checkbox" data-act="dAcc" data-ser="${x.id}" ${on ? raw('checked') : ''} ${can ? '' : raw('disabled')} aria-label="Access to ${x.title}"><i></i></label></div>`; })}</div>`
        : h`<div class="card flat">${UI.empty({ icon: 'layers', title: 'No paid series yet', text: 'Create one in Test studio. Free series are open to everyone.' })}</div>`}
      ${free.length ? h`<div class="xs mut mt12">${icon('info', 13)} Open to everyone: ${free.map(x => x.title).join(', ')}</div>` : ''}
      ${mediumHtml(s, can)}`;
  }
  if (tab === 'results') {
    if (!AX.can('results')) return h`<div class="card flat">${UI.empty({ tone: 'lock', icon: 'lock', title: 'Needs Results access', text: 'Ask the owner for Results access to see this student’s scores.' })}</div>`;
    if (!V.D.resultsOk) return h`<div class="card flat">${UI.empty({ tone: 'bad', icon: 'alert', title: 'Could not load results' })}</div>`;
    return R.length ? h`<div class="card flat" style="padding:4px 16px">${join(R, x => resRow(x, true))}</div><p class="xs mut mt8">Deleting a result lets the student attempt that test again.</p>`
      : h`<div class="card flat">${UI.empty({ icon: 'trophy', title: 'No results yet', text: first(s) + ' has not finished a test.' })}</div>`;
  }
  if (tab === 'payments') {
    if (!AX.can('payments')) return h`<div class="card flat">${UI.empty({ tone: 'lock', icon: 'lock', title: 'Needs Payments access' })}</div>`;
    if (V.D.payMissing) return h`<div class="callout warn">${icon('db')}<div class="sm">Run <b>supabase_v29_payments.sql</b> once in Supabase to record payments.</div></div>`;
    if (!M) return h`<div class="card flat">${UI.empty({ tone: 'bad', icon: 'alert', title: 'Could not load payments' })}</div>`;
    const pm = AX.can('payments', 'manage'), L = [...M.sto.map(o => ({ k: 'store', o, at: AX.money.dayMs(o.at) })), ...M.man.map(x => ({ k: Number(x.amount) === 0 || x.method === 'free' ? 'free' : 'man', x, at: AX.money.dayMs(x.paid_on) }))].sort((a, b) => b.at - a.at);
    return h`<div class="row wrap" style="margin-bottom:12px"><div class="grow"><div class="xs mut">Total paid</div><div class="s3-amt" style="font-size:28px">${M.total ? fmt.inr(M.total) : M.n ? 'Free' : '₹0'}</div></div>${pm ? h`<button class="btn pri sm" data-act="dPay">${icon('plus', 15)} Add payment</button>` : ''}${AX.can('store', 'manage') && AX.walletPut ? h`<button class="btn sm" data-act="dWallet" title="Add money to this student's wallet, or remove money added by mistake">${icon('wallet', 15)} Wallet + / −</button>` : ''}${unmasked(s) && AX.can('store') ? h`<a class="btn sm ghost" href="#/orders?q=${s.mobile}">${icon('cart', 15)} Store orders</a>` : ''}</div>
      ${L.length ? h`<div class="card flat" style="padding:4px 16px">${join(L, r => r.k === 'store'
          ? h`<div class="s3-li"><div class="grow"><div class="row gap6 wrap">${AX.money.chip(r)}<b class="ell">${r.o.item_title || 'Store order'}</b></div><div class="xs mut mt4">${fmt.date(r.at)} · <button class="btn xs ghost mono" style="height:20px;padding:0 4px" data-act="dOrder" data-code="${r.o.code}">${r.o.code}</button>${ordFix(r.o.code) ? h` · <span style="color:var(--gold)">was ${fmt.inr(ordFix(r.o.code).amount_was)}${ordFix(r.o.code).amount_note ? ' · ' + ordFix(r.o.code).amount_note : ''}</span>` : ''}</div></div><span class="s3-amt">${fmt.inr(r.o.amount)}</span>${AX.can('store', 'manage') ? h`<button class="ibtn sm" data-act="dOrdAmt" data-code="${r.o.code}" aria-label="Correct the amount" title="Correct the amount">${icon('edit', 16)}</button>` : ''}</div>`
          : h`<div class="s3-li"><div class="grow"><div class="row gap6 wrap">${AX.money.chip(r)}<b>${AX.money.PSHORT[r.x.method] || r.x.method}</b></div><div class="xs mut mt4">${fmt.date(r.at)}${r.x.note ? ' · ' + r.x.note : ''}</div></div><span class="s3-amt">${Number(r.x.amount) ? fmt.inr(r.x.amount) : 'Free'}</span>${pm ? h`<button class="ibtn sm" data-act="dPayEdit" data-id="${r.x.id}" aria-label="Edit payment">${icon('edit', 16)}</button>` : ''}</div>`)}</div>`
        : h`<div class="card flat">${UI.empty({ icon: 'wallet', title: 'No payment recorded', text: 'Joined before the store? Add what they paid.', action: pm ? h`<button class="btn sm" data-act="dPay">${icon('plus', 15)} Add payment</button>` : '' })}</div>`}`;
  }
  if (tab === 'activity') {
    // only events the panel has dates for: joining, number change, tests finished, payments and store orders
    const E = [];
    if (s.created) E.push({ at: s.created, ic: 'userPlus', t: 'Joined', d: '' });
    if (infoOk()) (DR.info.changes || []).forEach(c => E.push({ at: AX.fmt.ms(c.at), ic: 'refresh', t: 'Mobile number changed', d: 'old: ' + fmt.mobile(c.old) }));
    R.forEach(x => E.push({ at: x.at, ic: 'trophy', t: 'Finished ' + x.title, d: x.score + '/' + x.max + ' · ' + pct(x) + '%' }));
    if (M) { M.sto.forEach(o => E.push({ at: AX.money.dayMs(o.at), ic: 'cart', t: 'Store order · ' + (o.item_title || 'series'), d: fmt.inr(o.amount) })); M.man.forEach(x => E.push({ at: AX.money.dayMs(x.paid_on), ic: 'wallet', t: 'Payment added', d: Number(x.amount) ? fmt.inr(x.amount) : 'Free' })); }
    pendOf(s).forEach(o => E.push({ at: AX.fmt.ms(o.paid_at || o.created_at), ic: 'clock', t: 'Payment sent, waiting for a check', d: (o.item_title || '') + ' · ' + fmt.inr(o.amount) }));
    if (s.last_seen) E.push({ at: s.last_seen, ic: 'eye', t: 'Last seen in the app', d: '' });
    E.sort((a, b) => (b.at || 0) - (a.at || 0));
    const Dq = doubtsOf(s);
    const dbt = Dq && Dq.length ? h`<div class="section-t">${icon('msg', 15)} Doubts asked</div><div class="card flat" style="padding:4px 16px">${join(Dq, x => h`<div class="s3-li"><div class="grow"><div class="row gap6 wrap">${UI.pill(x.status === 'open' ? 'Waiting' : 'Answered', x.status === 'open' ? 'gold' : 'ok')}<b class="ell">${x.test || 'Test'} · Q${(+x.qidx || 0) + 1}</b></div><div class="sm mt4" style="white-space:pre-wrap">${x.body || ''}</div><div class="xs mut mt4">${fmt.dt(x.at)}</div></div></div>`)}</div><div class="row mt12"><a class="btn sm" href="#/doubts">${icon('msg', 15)} Open Doubts</a></div>` : '';
    return E.length ? h`<ol class="s3-tl">${join(E.slice(0, 80), e => h`<li><span class="av sm" style="--c:${AX.u.hue(e.ic)}">${icon(e.ic, 14)}</span><div class="grow"><b class="sm">${e.t}</b>${e.d ? h`<div class="xs mut">${e.d}</div>` : ''}</div><span class="xs mut" style="white-space:nowrap">${e.at ? fmt.dt(e.at) : ''}</span></li>`)}</ol>${!AX.can('payments') ? h`<p class="xs mut mt8">Payments are not shown (needs Payments access).</p>` : ''}${dbt}`
      : h`<div class="card flat">${UI.empty({ icon: 'history', title: 'Nothing yet' })}</div>${dbt}`;
  }
  if (tab === 'devices') {
    const d = s.devices || 0, mx = s.max_devices || 2;
    return h`<div class="card flat"><div class="row"><span class="av" style="--c:#0ea5e9">${icon('smartphone', 18)}</span><div class="grow"><div class="b lg">${d} of ${mx} phones in use</div><div class="xs mut">A phone counts once the student signs in on it with their code.</div></div></div>
        <div class="bar-meter mt12 ${d >= mx ? 'gold' : ''}"><i style="width:${Math.min(100, Math.round(d / (mx || 1) * 100))}%"></i></div>
        ${can ? h`<div class="row mt16 wrap"><button class="btn" data-act="dReset" data-busy="Resetting…">${icon('refresh', 16)} Reset devices</button><span class="xs mut grow" style="min-width:180px">Signs out every phone. They sign in again with the same code.</span></div>` : ''}</div>
      <div class="card flat mt16"><div class="card-h">${icon('device', 16)}<h3>Maximum phones</h3></div><p class="sm mut">How many phones can use this account at the same time (1–10).</p>
        <div class="row mt12 wrap"><div class="s3-step"><button class="ibtn line" data-act="dMax" data-v="-1" ${can ? '' : raw('disabled')} aria-label="Fewer">${icon('minus')}</button><b id="s3-max">${mx}</b><button class="ibtn line" data-act="dMax" data-v="1" ${can ? '' : raw('disabled')} aria-label="More">${icon('plus')}</button></div><span class="grow"></span>${can ? h`<button class="btn pri sm hide" id="s3-maxsave" data-act="dMaxSave">${icon('check', 15)} Save</button>` : ''}</div>
        <p class="xs faint mt12">The code message tells students it works on up to 2 phones.</p></div>`;
  }
  // account
  const I = infoOk() ? DR.info : null, v44 = !(DR.info && DR.info._err === 'missing');
  return h`${can ? h`<form class="card flat" id="s3-name"><div class="card-h">${icon('user', 16)}<h3>Details</h3></div>
      <div class="form-grid">${AX.f.input({ name: 'name', label: 'Full name', value: nameOf(s), max: 60 })}
        ${v44 ? AX.f.input({ name: 'mobile', label: 'Mobile number', type: 'tel', inputmode: 'numeric', value: s.mobile, max: 16 }) : ''}
        ${v44 ? AX.f.input({ name: 'email', label: 'Email (optional)', type: 'email', value: I ? I.email : '', placeholder: I ? 'name@example.com' : 'Loading…', max: 120, disabled: !I }) : ''}</div>
      <p class="xs mut mt8">${v44 ? 'A new mobile number changes everywhere at once — app, store orders, payments, notifications. Their phones stay signed in and the access code stays the same.' : 'Run supabase_v44_edit_details.sql to change the mobile number and email here.'}</p>
      <div class="row mt12"><span class="grow"></span><button class="btn pri" data-act="dName" data-busy="Saving…">${icon('check', 16)} Save details</button></div></form>` : ''}
    ${I && I.changes.length ? h`<div class="card flat mt16"><div class="card-h">${icon('refresh', 16)}<h3>Mobile number history</h3></div>${join(I.changes, c => h`<div class="s3-li"><div class="grow"><div class="mono sm"><span class="mut" style="text-decoration:line-through">${fmt.mobile(c.old)}</span> → <b>${fmt.mobile(c.new)}</b></div><div class="xs mut">${fmt.dt(c.at)} · changed by ${c.by === 'student' ? 'the student (app)' : 'admin'}</div></div><button class="ibtn sm" data-copy="${c.old}" aria-label="Copy old number" title="Copy old number">${icon('copy', 15)}</button></div>`)}</div>` : ''}
    <div class="card flat mt16"><div class="card-h">${icon('key', 16)}<h3>Access code</h3></div>
      <p class="sm mut">Codes are stored scrambled, so the current one cannot be shown. A new code signs ${first(s)} out of all phones.</p>
      <div class="row wrap mt12">${can ? h`<button class="btn" data-act="dCode">${icon('key', 16)} ${s.status === 'pending' ? 'Approve & get code' : 'New access code'}</button>` : ''}<button class="btn ghost" data-act="dMsg">${icon('whatsapp', 16)} Send login message (current code)</button></div></div>
    <div class="card flat mt16"><div class="card-h">${icon('ban', 16)}<h3>${s.status === 'blocked' ? 'Blocked' : 'Block'}</h3></div>
      <p class="sm mut">${s.status === 'blocked' ? first(s) + ' cannot sign in. Unblock to let them use their code again.' : 'A blocked student cannot sign in. Nothing is deleted.'}</p>
      ${can && s.status !== 'pending' ? h`<div class="row mt12"><button class="btn ${s.status === 'blocked' ? 'pri' : 'danger'}" data-act="dBlock" data-busy="">${icon(s.status === 'blocked' ? 'unlock' : 'ban', 16)} ${s.status === 'blocked' ? 'Unblock' : 'Block student'}</button></div>` : ''}</div>
    ${AX.can('integrity') ? h`<div class="card flat mt16" style="${su ? 'border-color:var(--bad)' : ''}"><div class="card-h">${icon('shield', 16)}<h3>${su ? 'Suspended' : 'Suspension'}</h3></div>
      ${!DR.cheat ? h`<div class="skel line"></div>` : !DR.cheat.ok ? h`<p class="sm mut">${AX.errText(DR.cheat, 'supabase_v24_cheating.sql')}</p>` : su ? h`<p class="sm">${su.until ? 'Until ' + fmt.dt(su.until) : 'Until you lift it'}${su.reason ? h` · <span class="mut">${su.reason}</span>` : ''}</p>${AX.can('integrity', 'manage') ? h`<div class="row mt12"><button class="btn pri" data-act="dLift" data-busy="">${icon('checkCircle', 16)} Lift suspension</button></div>` : ''}`
        : h`<p class="sm mut">Block the app with a notice and a Support button (e.g. for cheating).</p>${AX.can('integrity', 'manage') ? h`<div class="row mt12"><button class="btn danger" data-act="dSusp">${icon('shield', 16)} Suspend…</button></div>` : ''}`}</div>` : ''}
    ${can ? h`<div class="card flat mt16 s3-dz"><div class="card-h" style="color:var(--bad)">${icon('trash', 16)}<h3>Delete student</h3></div><p class="sm mut">Deletes ${nameOf(s)} permanently. Their results are deleted too. Payments stay in the ledger.</p><div class="row mt12"><button class="btn danger solid" data-act="dDel">${icon('trash', 16)} Delete permanently</button></div></div>` : ''}`;
}
// the student's doubts (only with Messaging access, only shown when there are any); loaded once per open profile
function doubtsOf(s) {
  if (!AX.can('messaging') || !DR) return null;
  if (DR.doubts === undefined) { DR.doubts = null; const id = DR.id; AX.cache.get('doubts', () => AX.api.call('cbt_admin_doubts', 'get', {}), 30000).then(r => { if (!DR || DR.id !== id) return; DR.doubts = r && r.ok ? (r.items || []) : []; if (DR.tab === 'activity') drawDrawer(); }); }
  return Array.isArray(DR.doubts) ? DR.doubts.filter(x => String(x.mobile || '').replace(/\D/g, '').slice(-10) === s.mobile).sort((a, b) => AX.fmt.ms(b.at) - AX.fmt.ms(a.at)) : null;
}
const ordFix = code => infoOk() ? (DR.info.orders || []).find(o => o.code === code) : null;
function resRow(x, full) {
  const p = pct(x), rk = full ? rankOf(x) : null;
  return h`<div class="s3-li"><span class="pill ${tone(p)}" style="min-width:52px;justify-content:center">${p}%</span><div class="grow"><b class="ell" style="display:block">${x.title}</b><div class="xs mut">${fmt.dt(x.at)} · ${x.score}/${x.max}${rk ? ' · rank #' + rk.r + ' of ' + rk.n : ''}${full ? ' · ✓' + x.correct + ' ✗' + x.wrong + ' –' + x.skipped + ' · ' + Math.round((x.used || 0) / 60) + ' min' : ''}</div></div>
    ${x.late ? UI.pill('Late', 'warn') : ''}${full && AX.openAnalytics && x.test_id ? h`<button class="ibtn sm" data-act="dAna" data-id="${x.test_id}" aria-label="Test analytics" title="Test analytics">${icon('chart', 16)}</button>` : ''}${full && AX.can('results', 'manage') ? h`<button class="ibtn sm" data-act="dResDel" data-id="${x.id}" aria-label="Delete result" title="Delete result">${icon('trash', 16)}</button>` : ''}</div>`;
}
// v41: the student's medium (English / हिंदी) per series; a test already running keeps its language
function mediumHtml(s, can) {
  if (!DR) return '';
  if (DR.media === undefined) {
    DR.media = null;
    Promise.all([AX.api.call('cbt_admin_lang', 'student_get', { id: s.id }), AX.lang.load()]).then(([r]) => { if (DR && DR.id === s.id) { DR.media = r.ok ? r.media || {} : { _err: r.error || 'server' }; if (DR.tab === 'access') drawDrawer(); } });
  }
  const M = DR.media;
  const ser = V.D.series.filter(x => AX.lang.mode(x.id) === 'bi' || (M && M[x.id]));
  const head = h`<div class="section-t">${icon('globe', 15)} Medium · English / हिंदी</div>`;
  if (!M) return h`${head}<div class="card flat tight sm mut">Loading…</div>`;
  if (M._err) return h`${head}<div class="card flat tight sm mut">${M._err === 'missing' ? 'Run supabase_v41_medium.sql in Supabase to use Hindi medium.' : 'Could not load the medium.'}</div>`;
  const sel = (k, v, label) => h`<select class="inp sm" style="max-width:150px" data-md="${k}" ${can ? '' : raw('disabled')} aria-label="Medium for ${label}"><option value="" ${!v ? raw('selected') : ''}>Not chosen</option><option value="en" ${v === 'en' ? raw('selected') : ''}>English</option><option value="hi" ${v === 'hi' ? raw('selected') : ''}>हिंदी</option></select>`;
  return h`${head}<p class="xs mut" style="margin:0 0 8px">Chosen by the student on the store or in the app. A test is given in Hindi only when all its questions have Hindi; a running test never changes language.</p>
    <div class="card flat" style="padding:4px 16px">
      ${join(ser, x => h`<div class="s3-li"><span class="av sm" style="--c:${AX.u.hue(x.id)}">${icon('layers', 15)}</span><div class="grow"><b class="ell" style="display:block">${x.title}</b><div class="xs mut">${AX.lang.mode(x.id) === 'bi' ? 'English + हिंदी series' : 'English series'}</div></div>${sel(x.id, M[x.id], x.title)}</div>`)}
      <div class="s3-li"><span class="av sm" style="--c:#0ea5e9">${icon('globe', 15)}</span><div class="grow"><b style="display:block">Default</b><div class="xs mut">For a series without its own choice</div></div>${sel('default', M.default, 'default')}</div></div>`;
}
function wireDrawer(el) {
  el.addEventListener('change', async e => {
    const t = e.target; if (!t.dataset || t.dataset.md == null || !DR) return;
    const k = t.dataset.md, lang = t.value; t.disabled = true;
    const r = await AX.api.call('cbt_admin_lang', 'student_set', { id: DR.id, k, lang });
    t.disabled = false;
    if (!r.ok) { UI.err(r); drawDrawer(); return; }
    if (DR.media && !DR.media._err) { if (lang) DR.media[k] = lang; else delete DR.media[k]; }
    UI.toast('Medium saved' + (lang ? ' · ' + AX.lang.NAME[lang] : ''));
  });
  const cur = () => V.D.students.find(x => x.id === (DR && DR.id));
  let max = null;
  const H = {
    tab(b) {
      DR.tab = tabOf(b.dataset.v); max = null; drawDrawer();
      const mb = el.querySelector('.m-b'); if (mb) mb.scrollTop = 0;
      if (DR.page) { history.replaceState(null, '', '#/students/' + DR.id + (DR.tab !== 'overview' ? '?tab=' + DR.tab : '')); const t = el.querySelector('.s3-tabs'); if (t && t.getBoundingClientRect().top < 0) t.scrollIntoView({ block: 'start' }); }
    },
    dMsgMenu(b) { const s = cur(); if (s) pick(b, 'Message ' + first(s), msgItems(s)); },
    dMore(b) { const s = cur(); if (s) pick(b, nameOf(s), moreItems(s)); },
    dApprove: b => approve(DR.id, b),
    dReject: () => reject([DR.id]),
    dDelReq: () => reject([DR.id], 'delete'),
    dOrdAmt: b => AX.editOrderAmount && AX.editOrderAmount(b.dataset.code),
    dAcc: b => { b.checked = !b.checked; toggleAccess(DR.id, b.dataset.ser); },
    dPay: () => AX.addPayment && AX.addPayment({ studentId: DR.id }),
    dWallet: () => { const x = cur(); if (x && AX.walletPut) AX.walletPut({ put: true, mobile: x.mobile, name: nameOf(x) }); },
    dPayEdit: b => AX.addPayment && AX.addPayment({ paymentId: b.dataset.id }),
    dOrder: b => AX.openOrder ? AX.openOrder(b.dataset.code) : AX.go('orders', { q: b.dataset.code }),
    dAna: b => AX.openAnalytics(b.dataset.id),
    async dResDel(b) {
      const R = V.D.results.get((cur() || {}).mobile) || [], x = R.find(r => r.id === b.dataset.id); if (!x) return;
      if (!(await UI.confirm({ title: 'Delete this result?', text: x.title + ' · ' + x.score + '/' + x.max + '. The student can attempt the test again.', yes: 'Delete result', tone: 'danger' }))) return;
      const r = await act('result_delete', { id: x.id }); if (!r.ok) return;
      UI.toast('Result deleted'); changed('results');
    },
    async dReset(b) {
      const s = cur(); if (!s) return;
      if (!(await UI.confirm({ title: 'Reset devices for ' + nameOf(s) + '?', text: 'Every phone is signed out. They sign in again with the same code.', yes: 'Reset devices' }))) return;
      await UI.busy(b, async () => { const r = await act('student_devices_reset', { id: s.id }); if (r.ok) { s.devices = 0; UI.toast('Devices reset'); drawDrawer(); changed(); } });
    },
    dMax(b) { const s = cur(); if (max == null) max = s.max_devices || 2; max = Math.max(1, Math.min(10, max + Number(b.dataset.v))); AX.set(el.querySelector('#s3-max'), String(max)); const sv = el.querySelector('#s3-maxsave'); if (sv) sv.classList.toggle('hide', max === (s.max_devices || 2)); },
    async dMaxSave(b) {
      const s = cur(); if (!s || max == null) return;
      await UI.busy(b, async () => { const r = await act('student_update', { id: s.id, name: nameOf(s), max_devices: max }); if (r.ok) { s.max_devices = max; max = null; UI.toast('Saved · up to ' + s.max_devices + ' phones'); drawDrawer(); changed(); } });
    },
    async dName(b) {
      const s = cur(), f = el.querySelector('#s3-name'); AX.f.clearErrors(f);
      const d = AX.f.read(f), name = String(d.name || '').trim().replace(/\s+/g, ' ');
      if (name.length < 2) return AX.f.error(f, 'name', 'Enter a name');
      if (d.mobile == null) {   // v44 not installed: name only, as before
        return UI.busy(b, async () => { const r = await act('student_update', { id: s.id, name, max_devices: s.max_devices || 2 }); if (r.ok) { s.name = name; UI.toast('Saved'); drawDrawer(); changed(); } });
      }
      const mobile = String(d.mobile || '').replace(/\D/g, '').slice(-10), email = String(d.email || '').trim();
      if (!/^[6-9]\d{9}$/.test(mobile)) return AX.f.error(f, 'mobile', 'Enter a valid 10-digit mobile number.');
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return AX.f.error(f, 'email', 'Enter a valid email, or leave it empty.');
      const other = mobile !== s.mobile && V.D.students.find(x => x.mobile === mobile && x.id !== s.id);
      if (other && other.status !== 'pending') return AX.f.error(f, 'mobile', 'This number belongs to ' + nameOf(other) + '. Delete or change that account first.');
      if (mobile !== s.mobile && !(await UI.confirm({ title: 'Change the mobile number?', text: fmt.mobile(s.mobile) + ' → ' + fmt.mobile(mobile) + '. It changes everywhere: sign-in, store orders, payments and notifications. The old number is kept in the history.' + (other ? ' The waiting access request from this number is removed.' : ''), yes: 'Change number' }))) return;
      await UI.busy(b, async () => {
        const r = await AX.api.call('cbt_admin_edit', 'student_save', Object.assign({ id: s.id, name, mobile }, infoOk() ? { email } : {}));
        if (!r.ok) {
          if (r.error === 'taken') return AX.f.error(f, 'mobile', 'This number already has another account.');
          if (r.error === 'mobile') return AX.f.error(f, 'mobile', 'Enter a valid 10-digit mobile number.');
          if (r.error === 'email') return AX.f.error(f, 'email', 'Enter a valid email, or leave it empty.');
          if (r.error === 'name') return AX.f.error(f, 'name', 'Enter a name');
          return UI.err(r);
        }
        const moved = r.mobile && r.mobile !== s.mobile;
        s.name = r.name || name; if (r.mobile) s.mobile = r.mobile;
        UI.toast(moved ? 'Saved · new number ' + fmt.mobile(s.mobile) : 'Saved', moved ? { action: { label: 'Send message', fn: () => msgSheet(s) } } : {});
        changed(['payments', 'store']); loadInfo();
      });
    },
    dCode: () => newCode(cur()),
    dMsg: () => msgSheet(cur()),
    async dBlock(b) {
      const s = cur(), block = s.status !== 'blocked';
      if (block && !(await UI.confirm({ title: 'Block ' + nameOf(s) + '?', text: 'They cannot sign in until you unblock them. Their results and access stay.', yes: 'Block', tone: 'danger' }))) return;
      await UI.busy(b, async () => { const r = await act('student_block', { id: s.id, block }); if (r.ok) { s.status = block ? 'blocked' : s.has_code === false ? 'pending' : 'approved'; UI.toast(block ? 'Student blocked' : 'Student unblocked'); drawDrawer(); changed(); } });
    },
    dSusp: () => suspendForm(cur()),
    async dLift(b) {
      const s = cur();
      if (!(await UI.confirm({ title: 'Lift suspension?', text: nameOf(s) + ' can use the app and website again at once. The suspension notice goes away on their phone.', yes: 'Yes, lift it' }))) return;
      await UI.busy(b, async () => { const r = await AX.api.call('cbt_admin_cheat', 'lift', { mobile: s.mobile }); if (!r.ok) return UI.err(r); UI.toast('Suspension lifted'); AX.cache.drop('cheat'); DR.cheat = await cheat(true); changed('cheat'); });
    },
    async dDel() {
      const s = cur();
      if (!(await UI.confirm({ title: 'Delete ' + nameOf(s) + ' permanently?', text: 'Their account, access and results are deleted. This cannot be undone.', yes: 'Delete', tone: 'danger', typeWord: 'DELETE' }))) return;
      const r = await act('student_delete', { id: s.id }); if (!r.ok) return;
      DR.api.close(); if (DR && DR.page) DR = null; UI.toast('Student deleted'); V.sel.delete(s.id); changed('results');
    }
  };
  AX.act(el, H);
  // the same actions in a menu (desktop) or a bottom sheet (phone); each runs the handler above, so the server call and the confirm dialog are the same
  const msgItems = s => {
    const ok = unmasked(s);
    return [ok ? { label: 'WhatsApp', icon: 'whatsapp', href: AX.u.wa(s.mobile, 'Hi ' + first(s) + ', ') } : null,
      ok ? { label: 'Remind to study (WhatsApp)', icon: 'bell', href: AX.u.wa(s.mobile, remindMsg(s)) } : null,
      ok ? { label: 'Telegram', icon: 'telegram', href: AX.u.tg(s.mobile) } : null,
      s.status !== 'pending' ? { label: 'Login message (current code)', icon: 'key', fn: () => H.dMsg() } : null,
      ok ? { label: 'Call', icon: 'phone', href: AX.u.tel(s.mobile), target: '_self' } : null].filter(Boolean);
  };
  const moreItems = s => {
    const can = AX.can('students', 'manage'), su = suspOf(s), ok = unmasked(s);
    return [{ head: 'Contact' }, ...msgItems(s), ok ? { label: 'Copy number', icon: 'copy', fn: async () => { if (await AX.u.copy(s.mobile)) UI.toast('Number copied'); } } : null,
      can ? { head: 'Manage' } : null,
      can ? { label: 'Edit details', icon: 'edit', fn: () => H.tab({ dataset: { v: 'account' } }) } : null,
      can && V.D.paid.length ? { label: 'Give or remove series access', icon: 'unlock', fn: () => H.tab({ dataset: { v: 'access' } }) } : null,
      can ? { label: s.status === 'blocked' ? 'Unblock' : 'Block student', icon: s.status === 'blocked' ? 'unlock' : 'ban', fn: () => H.dBlock(null) } : null,
      can && s.status !== 'pending' ? { label: 'New access code', icon: 'key', fn: () => H.dCode() } : null,
      can ? { label: 'Reset devices', icon: 'refresh', fn: () => H.dReset(null) } : null,
      AX.can('store', 'manage') && AX.walletPut ? { label: 'Wallet + / −', icon: 'wallet', fn: () => H.dWallet() } : null,
      AX.can('integrity', 'manage') && DR && DR.cheat && DR.cheat.ok ? (su ? { label: 'Lift suspension', icon: 'checkCircle', fn: () => H.dLift(null) } : { label: 'Suspend…', icon: 'shield', fn: () => H.dSusp() }) : null,
      can ? { sep: true } : null,
      can ? { label: 'Delete student…', icon: 'trash', tone: 'danger', fn: () => H.dDel() } : null].filter(Boolean);
  };
  function pick(anchor, title, items) {
    if (!matchMedia('(max-width:759px)').matches) return UI.menu(anchor, items);
    UI.modal({ title, size: 'narrow', foot: '',
      body: h`<div class="sp-sheet">${join(items, (it, i) => it.sep ? raw('<hr>') : it.head ? h`<div class="sp-sh">${it.head}</div>` : it.href ? h`<a class="sp-si ${it.tone || ''}" href="${it.href}" target="${it.target || '_blank'}" rel="noopener" data-close>${it.icon ? icon(it.icon, 18) : ''}<span>${it.label}</span></a>` : h`<button type="button" class="sp-si ${it.tone || ''}" data-act="pk" data-i="${i}">${it.icon ? icon(it.icon, 18) : ''}<span>${it.label}</span></button>`)}</div>`,
      onOpen(m, close) { AX.act(m, { pk(b) { const it = items[+b.dataset.i]; close(); if (it && it.fn) it.fn(); } }); } });
  }
}
function suspendForm(s) {
  const DUR = [['', 'Until I lift it'], ['24', '24 hours'], ['72', '3 days'], ['168', '7 days'], ['720', '30 days']];
  UI.modal({ title: 'Suspend ' + nameOf(s), sub: 'The app and website show a full-screen notice with a Support button instead of the tests. Nothing else is deleted.', size: 'narrow',
    body: h`<form id="sf" class="col gap16">${AX.f.select({ name: 'hours', label: 'How long', value: '', options: DUR.map(([value, label]) => ({ value, label })) })}${AX.f.textarea({ name: 'reason', label: 'Message the student sees', rows: 4, max: 500, value: 'You were found cheating in the test "". Your ID is suspended. Talk to the support team within 24 hours to solve this.' })}</form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn danger solid" data-act="go" data-busy="Suspending…">${icon('shield', 16)} Suspend now</button>`,
    onOpen(el, close) { AX.act(el, { async go(b) {
      const d = AX.f.read(el.querySelector('#sf'));
      await UI.busy(b, async () => { const r = await AX.api.call('cbt_admin_cheat', 'suspend', { mobile: s.mobile, hours: d.hours, reason: String(d.reason || '').trim() }); if (!r.ok) return UI.err(r); close(); UI.toast('Suspended'); AX.cache.drop('cheat'); if (DR) DR.cheat = await cheat(true); changed('cheat'); });
    } }); } });
}

/* =====================================================================
   PHONE LAYOUT (28 Dec 2026): same theme, same data and server calls, fewer layers:
   one tab strip (Directory · To do · Access), five small tiles, two-line rows grouped by joining day,
   a quick sheet for one student, and ticks only while choosing several.
   ===================================================================== */
const DELQ = { items: [] };   // account deletion requests (the same answer the Deletion requests page uses)
async function loadDel(force) { const r = await AX.cache.get('delreq', () => AX.api.call('cbt_admin_delreq', 'get', {}), 30000, force); DELQ.items = (r && r.ok && r.items) || []; }
const delWait = () => DELQ.items.filter(x => x.status === 'pending').sort((a, b) => a.at - b.at);
const nSer = s => (s.access || []).filter(id => V.D.paidSet.has(id)).length;
const dShort = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const whenP = s => !s.last_seen ? 'Never opened' : seenCls(s) === 'live' ? 'Online now' : Date.now() - s.last_seen < 30 * DAY ? fmt.ago(s.last_seen) : dShort(s.last_seen);
const filteredP = () => V.s !== 'all' || V.b !== 'all' || !!V.q.trim();
function dayGroup(t) {
  const d = new Date(); d.setHours(0, 0, 0, 0); const d0 = +d; d.setDate(1);
  return t >= d0 ? 'Joined today' : t >= d0 - DAY ? 'Joined yesterday' : t >= d0 - 6 * DAY ? 'Joined this week' : t >= +d ? 'Earlier in ' + d.toLocaleDateString('en-IN', { month: 'long' }) : new Date(t).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}
function headP(ctx, at, acts) {   // at: the tab that is on · acts: other buttons than Add and Export (Access check)
  // Segments is a page of its own: no tabs above it, so it never looks like the Directory
  if (!at && V.tab === 'segments') {
    return ctx.head({ title: 'Segments', crumb: 'Segments' });
  }
  const can = AX.can('students', 'manage'), n = V.D ? verifyList().length + pending().length + delWait().length : 0;
  ctx.head({ title: 'Students',
    tabs: [{ id: 'all', title: 'Directory', href: '#/students' }, { id: 'todo', title: 'To do', count: n, href: '#/students/todo' }, { id: 'access', title: 'Access', href: '#/students/access' }], tab: at || { verify: 'todo', requests: 'todo', enrol: 'access', segments: 'all' }[V.tab] || V.tab,
    actions: acts || h`${can ? h`<button class="btn" data-act="add">${icon('plus', 20)} Add student</button>` : ''}<button class="btn" data-act="exp">${icon('download', 19)} Export</button>` });
  headWire();
}
function drawDirP(keep) {
  const body = document.getElementById('sx-body'); if (!body) return;
  if (!keep || !document.getElementById('sx-q')) AX.set(body, h`<div class="sp4" id="sx-k"></div>
    <div class="spf"><div class="inp-wrap search">${icon('search', 17)}<input class="inp" id="sx-q" type="search" value="${V.q}" placeholder="Search name, mobile or order code" autocomplete="off" aria-label="Search name, mobile or order code"></div>
      <button type="button" class="spf-b" data-act="filters" aria-label="Filter and sort"><svg class="ax-ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M7.5 12h9M10.5 17h3"/></svg><em id="sx-fn" class="hide"></em></button></div>
    <div id="sx-list"></div>`);
  drawTilesP(); drawListP();
}
function drawTilesP() {
  const c = counts(), T = [['all', 'Total', 'lav'], ['active', 'Active', 'blue'], ['inactive', 'Inactive', 'pink'], AX.can('store') ? ['wait', 'Pending', 'yel'] : null, ['month', 'New · ' + new Date().toLocaleDateString('en-IN', { month: 'short' }), 'vio']].filter(Boolean);
  c.wait = verifyList().length;   // payments waiting for a check: this tile opens To do, the others filter the list
  put('#sx-k', join(T, ([k, l, t]) => h`<button type="button" class="spk t-${t} ${V.s === k ? 'on' : ''}" ${k === 'wait' ? raw('data-act="toTodo"') : raw('data-act="seg" data-v="' + k + '" aria-pressed="' + (V.s === k) + '"')}><b>${fmt.num(c[k])}</b><span class="l">${l}</span></button>`));
  const n = (T.some(t => t[0] === V.s) ? 0 : 1) + (V.b !== 'all' ? 1 : 0) + (V.o !== 'new' ? 1 : 0), e = document.getElementById('sx-fn');
  if (e) { e.classList.toggle('hide', !n); e.textContent = n; }
}
function payP(s) {
  if (pendOf(s).length) return UI.pill('To check', 'gold');
  const m = money(s); if (!m) return '';
  return m.total > 0 ? UI.pill(fmt.inr(m.total), 'ok') : nSer(s) && !m.n ? UI.pill('Not recorded', 'warn') : '';
}
function rowP(s) {
  const on = V.sel.has(s.id), n = nSer(s), p = V.D.perf.get(s.mobile);
  // the small line on the right follows the order of the list: last seen, or the score / number of tests it is sorted by
  const r = V.o === 'tests' ? fmt.plural(p ? p.n : s.attempts || 0, 'test') : (V.o === 'hi' || V.o === 'lo') ? (p ? p.avg + '% average' : 'No tests') : whenP(s);
  const mv = movesOf(s)[0], qd = V.q.replace(/\D/g, ''), old = mv && (V.s === 'moved' || (qd && wasNum(s, qd) && !String(s.mobile).includes(qd)));
  return h`<button type="button" class="spr ${on ? 'on' : ''}" data-act="${V.pick ? 'tick' : 'peek'}" data-id="${s.id}" ${V.pick ? raw('aria-pressed="' + on + '"') : ''}>
    ${V.pick ? h`<span class="tk">${on ? icon('check', 14) : ''}</span>` : ''}${UI.avatar(nameOf(s), s.id)}
    <span class="m"><span class="n"><span class="ell">${nameOf(s)}</span>${s.status === 'blocked' ? UI.pill('Blocked', 'bad') : ''}</span><span class="d"><span class="mono">${fmt.mobile(s.mobile)}</span> · ${old ? h`old <span class="mono">${fmt.mobile(mv.old)}</span>` : n ? n + ' series' : 'Free'}</span></span>
    <span class="e">${payP(s)}<span class="w ${r === 'Online now' ? 'live' : ''}">${r}</span></span></button>`;
}
function drawListP() {
  const el = document.getElementById('sx-list'); if (!el) return;
  const can = AX.can('students', 'manage'), L = shown(), S = L.slice(0, PAGE * (V.more + 1)), all = members().length;
  [...V.sel].forEach(id => { if (!V.D.students.some(s => s.id === id && s.status !== 'pending')) V.sel.delete(id); });
  document.body.classList.toggle('sx-picking', !!V.pick);
  if (!all) return AX.set(el, h`<div class="card mt12">${UI.empty({ icon: 'users', title: 'No students yet', text: 'Add a student, or share the website link so students can request access.', action: can ? h`<button class="btn pri sm" data-act="add">${icon('userPlus', 15)} Add student</button>` : '' })}</div>`);
  const byDay = V.o === 'new' && !filteredP(), G = [];
  S.forEach(s => { const t = byDay ? dayGroup(s.created) : '', g = G[G.length - 1]; if (g && g.t === t) g.l.push(s); else G.push({ t, l: [s] }); });
  // the chosen group and series by name, so a filtered list never looks like the whole one
  const group = [{ today: 'Active today', active: 'Active this week', inactive: 'Inactive', new: 'New this week', month: 'New this month', paid: 'Paid', free: 'Free', blocked: 'Blocked', moved: 'Number changed' }[V.s], V.b !== 'all' ? (V.D.series.find(x => x.id === V.b) || {}).title : ''].filter(Boolean).join(' · ');
  const line = V.pick ? h`<b>${V.sel.size} selected</b><span class="grow"></span><button type="button" class="sptx" data-act="pickAll">${L.length && L.every(s => V.sel.has(s.id)) ? 'Clear all' : 'Select all ' + L.length}</button><button type="button" class="sptx" data-act="pickEnd">Done</button>`
    : h`<b class="ell">${byDay ? G[0].t : (group ? group + ' · ' : '') + fmt.plural(L.length, 'student')}</b><span class="grow"></span>${group ? h`<button type="button" class="sptx" data-act="reset">Clear</button>` : ''}${L.length ? h`<button type="button" class="sptx" data-act="pick">Select</button>` : ''}`;
  put(el, h`<div class="spg first">${line}</div>
    ${L.length ? join(G, (g, i) => h`${i ? h`<div class="spg"><b>${g.t}</b></div>` : ''}<div class="card pad0 spl">${join(g.l, rowP)}</div>`)
      : h`<div class="card">${UI.empty({ icon: 'search', title: 'No students match', text: 'Try another filter, or clear the search.', action: h`<button class="btn sm" data-act="reset">${icon('x', 15)} Clear filters</button>` })}</div>`}
    ${L.length > S.length ? h`<div class="row mt12" style="justify-content:center"><button class="btn sm" data-act="more">Show ${Math.min(PAGE, L.length - S.length)} more</button></div>` : ''}
    ${V.pick ? h`<div class="spb" role="toolbar" aria-label="Selected students">${can && V.D.paid.length ? h`<button type="button" data-act="bulkP" data-on="1" ${V.sel.size ? '' : raw('disabled')}>${icon('unlock', 20)}<span>Give access</span></button><button type="button" data-act="bulkP" data-on="0" ${V.sel.size ? '' : raw('disabled')}>${icon('lock', 20)}<span>Remove access</span></button>` : ''}
      <button type="button" data-act="copyNums" ${V.sel.size ? '' : raw('disabled')}>${icon('copy', 20)}<span>Copy numbers</span></button><button type="button" data-act="selCsv" ${V.sel.size ? '' : raw('disabled')}>${icon('download', 20)}<span>CSV</span></button></div>` : ''}`);
}
/* one student, without leaving the list: contact, how active, and the paid series with a switch */
function peek(id) {
  const cur = () => V.D.students.find(x => x.id === id); if (!cur()) return;
  const can = AX.can('students', 'manage');
  const body = () => {
    const s = cur(), p = V.D.perf.get(s.mobile), ok = unmasked(s), pv = pendOf(s), how = new Map();
    enrolRows().filter(r => r.s && r.s.id === s.id).forEach(r => { if (!how.has(r.ser)) how.set(r.ser, r); });
    const st = (l, v) => h`<div><span>${l}</span><b>${v}</b></div>`;
    return h`<div class="pk-h">${UI.avatar(nameOf(s), s.id, 'lg')}<div class="grow"><h2 class="ell">${nameOf(s)}</h2><div class="pk-c"><span class="mono">${fmt.mobile(s.mobile)}</span> · joined ${dShort(s.created)}</div></div><button class="ibtn sm" data-close aria-label="Close">${icon('x')}</button></div>
      ${ok ? h`<div class="pk-a"><a class="t-blue" href="${AX.u.tel(s.mobile)}"><i>${icon('phone', 18)}</i>Call</a><a class="t-grn" href="${AX.u.wa(s.mobile, 'Hi ' + first(s) + ', ')}" target="_blank" rel="noopener"><i>${icon('whatsapp', 18)}</i>WhatsApp</a><button type="button" class="t-vio" data-act="pkMsg"><i>${icon('key', 18)}</i>Send login</button><button type="button" class="t-yel" data-act="pkCopy"><i>${icon('copy', 18)}</i>Copy</button></div>` : ''}
      ${pv.length ? h`<button type="button" class="pk-v" data-act="pkOrder" data-code="${pv[0].code}">${icon('wallet', 18)}<span class="grow"><b>${fmt.inr(pv[0].amount)} payment to check</b><small>${pv[0].item_title || 'Order'}</small></span>${icon('chevR', 16)}</button>` : ''}
      <div class="pk-s">${st('Last seen', whenP(s))}${st('Tests', p ? p.n : s.attempts || 0)}${st('Average', p ? p.avg + '%' : '–')}${st('Phones', (s.devices || 0) + ' of ' + (s.max_devices || 2))}</div>
      ${V.D.paid.length ? h`<div class="pk-t">Series access</div><div class="pk-l">${join(V.D.paid, x => { const on = (s.access || []).includes(x.id), r = how.get(x.id);
        return h`<div class="r"><div class="grow"><b>${x.title}</b><small>${!on ? 'Not given' : r && r.at ? r.src + (r.amt ? ' · ' + fmt.inr(r.amt) : '') + ' · ' + dShort(r.at) : 'Given in admin'}</small></div><label class="sw"><input type="checkbox" data-act="pkAcc" data-ser="${x.id}" ${on ? raw('checked') : ''} ${can ? '' : raw('disabled')} aria-label="Access to ${x.title}"><i></i></label></div>`; })}</div>` : ''}`;
  };
  UI.modal({ title: null, size: 'narrow sx-peek', body: body(), foot: h`<button class="btn pri" data-act="pkOpen">Open full profile</button>`,
    onOpen(el, close, api) {
      AX.act(el, {
        pkOpen() { close(); goStudent(id); }, pkMsg() { msgSheet(cur()); }, pkOrder(b) { close(); if (AX.openOrder) AX.openOrder(b.dataset.code); else AX.go('orders/verify'); },
        async pkCopy() { if (await AX.u.copy(cur().mobile)) UI.toast('Number copied'); },
        async pkAcc(b) {
          const ser = b.dataset.ser, on = b.checked, t = (V.D.series.find(x => x.id === ser) || {}).title; b.checked = !on;
          // giving is one tap; taking away asks first (today one wrong tap in the list removes it)
          if (!on && !(await UI.confirm({ title: 'Remove access?', text: nameOf(cur()) + ' will no longer open the tests in ' + t + '.', yes: 'Remove access', tone: 'danger' }))) return;
          await toggleAccess(id, ser); api.set(body());
        }
      });
    } });
}
/* give or remove one series for everyone selected */
function bulkP(on) {
  if (!V.sel.size) return;
  UI.modal({ title: (on ? 'Give access to ' : 'Remove access from ') + fmt.plural(V.sel.size, 'student'), size: 'narrow', body: h`<div class="fld"><label for="sx-bs">Series</label><select class="inp" id="sx-bs">${join(V.D.paid, x => h`<option value="${x.id}">${x.title}</option>`)}</select></div>`,
    foot: h`<button class="btn ghost" data-close>Cancel</button><button class="btn ${on ? 'pri' : 'danger solid'}" data-act="go">Continue</button>`,
    onOpen(el, close) { AX.act(el, { async go(b) { await bulkAccess(on, b); if (V.sel.size) return;   /* Cancel in the question: the ticks stay */ V.pick = false; close(); drawDirP(true); } }); } });
}
/* ---------- To do: everything that waits for the owner, in one list ---------- */
// Access check and Deletion requests are pages of their own, reached from these tabs: on a phone they keep the same header
AX.studentsSoft = from => UI.isPhone() && ['students', 'access', 'delreq'].includes(from.mod);   // one section on phones: a switch between them keeps the header
AX.studentsHead = async (ctx, at, acts) => {
  if (warm()) return headP(ctx, at, acts);
  V.D = null; headP(ctx, at, acts);
  await Promise.all([load(false), loadDel()]); if (ctx.alive()) headP(ctx, at, acts);   // the To do number
};
function drawTodo() {
  const body = document.getElementById('sx-body'); if (!body) return;
  const can = AX.can('students', 'manage'), pay = AX.can('store') ? verifyList() : [], req = pending().slice().reverse(), del = delWait();
  if (req.length < 2) V.rpick = false;
  [...V.rsel].forEach(id => { if (!V.rpick || !req.some(s => s.id === id)) V.rsel.delete(id); });
  document.body.classList.toggle('sx-picking', !!V.rpick);
  const left = x => { const m = x.at + DAY - Date.now(); return m <= 0 ? 'Overdue' : Math.floor(m / 36e5) + ' h left to answer'; };
  const hasOrder = s => (V.D.orders || []).some(o => o.mobile === s.mobile);
  const sec = (t, n, act, rows, cards) => h`<div class="spg"><b>${t}</b><em>${n}</em><span class="grow"></span>${act}</div>${cards ? h`<div class="col gap10">${rows}</div>` : h`<div class="card pad0 spl">${rows}</div>`}`;
  const li = (name, seed, l1, l2, right, pill) => h`<div class="spd">${UI.avatar(name, seed)}<div class="m"><span class="n"><span class="ell">${name}</span>${pill || ''}</span><span class="d">${l1}</span><span class="d">${l2}</span></div><div class="e">${right}</div></div>`;
  const reqRow = s => { const on = V.rsel.has(s.id), pill = hasOrder(s) ? UI.pill('Has a store order', 'info') : '';
    return V.rpick ? h`<button type="button" class="spr ${on ? 'on' : ''}" data-act="rtick" data-id="${s.id}" aria-pressed="${on ? 'true' : 'false'}"><span class="tk">${on ? icon('check', 14) : ''}</span>${UI.avatar(nameOf(s), s.id)}<span class="m"><span class="n"><span class="ell">${nameOf(s)}</span>${pill}</span><span class="d"><span class="mono">${fmt.mobile(s.mobile)}</span></span></span><span class="e"><span class="w">${fmt.ago(s.created)}</span></span></button>`
      // one card for each request: ways to reach the student in the corner, the two answers below
      : h`<div class="card sprq"><div class="t">${UI.avatar(nameOf(s), s.id)}<div class="m"><span class="n"><span class="ell">${nameOf(s)}</span></span><span class="d"><span class="mono">${fmt.mobile(s.mobile)}</span></span><span class="d">Asked ${fmt.ago(s.created)}</span></div>${can ? h`<div class="c"><a class="ibtn cl" href="${AX.u.tel(s.mobile)}" aria-label="Call ${nameOf(s)}">${icon('phone', 18)}</a><a class="ibtn wa" href="${AX.u.wa(s.mobile, 'Hi ' + first(s) + ', ')}" target="_blank" rel="noopener" aria-label="WhatsApp ${nameOf(s)}">${icon('whatsapp', 19)}</a><button type="button" class="ibtn" data-act="reqMore" data-id="${s.id}" aria-label="More for ${nameOf(s)}">${icon('more', 18)}</button></div>` : ''}</div>${pill ? h`<div class="o">${pill}</div>` : ''}
        ${can ? h`<div class="b"><button type="button" class="btn no" data-act="reject" data-id="${s.id}">${icon('x', 17)} Reject</button><button type="button" class="btn pri" data-act="approve" data-id="${s.id}">${icon('check', 17)} Approve</button></div>` : ''}</div>`; };
  const reqAct = !can || req.length < 2 ? '' : V.rpick ? h`<button type="button" class="sptx" data-act="rtickAll">${req.every(s => V.rsel.has(s.id)) ? 'Clear all' : 'Select all'}</button><button type="button" class="sptx" data-act="rpickEnd">Done</button>`
    : h`${req.length > 2 ? h`<button type="button" class="sptx" data-act="rpick">Select</button>` : ''}<button type="button" class="sptx" data-act="approveMany" data-all="1">Approve all</button>`;
  const off = V.rsel.size ? '' : raw('disabled');
  put(body, h`${pay.length + req.length + del.length === 0 ? h`<div class="card">${UI.empty({ icon: 'checkCircle', title: 'Nothing to do', text: 'Payments to check, access requests and deletion requests show up here.' })}</div>` : h`<div class="spt">
    ${pay.length ? sec('Payments to check', pay.length, '', join(pay, o => { const s = stuByMob(o.mobile); return li(o.name || 'Student', s ? s.id : o.mobile, o.item_title || 'Order', h`UTR <span class="mono">${o.utr || '–'}</span> · ${fmt.ago(o.paid_at || o.created_at)}`, h`<b class="amt">${fmt.inr(o.amount)}</b><button class="btn sm pri" data-act="vOrder" data-code="${o.code}">Check</button>`, s ? '' : UI.pill('New student', 'info')); })) : ''}
    ${req.length ? sec(V.rpick ? V.rsel.size + ' selected' : 'Access requests', req.length, reqAct, join(req, reqRow), !V.rpick) : ''}
    ${del.length ? sec('Deletion requests', del.length, '', join(del, x => li(x.name || 'Student', (stuByMob(x.mobile) || {}).id || x.mobile, h`<span class="mono">${fmt.mobile(x.mobile)}</span>`, left(x), h`<button class="btn sm" data-act="delOpen">Review</button>`))) : ''}</div>`}
    ${blockedHtml(can)}
    ${V.rpick ? h`<div class="spb" role="toolbar" aria-label="Selected requests"><button type="button" data-act="approveMany" ${off}>${icon('check', 20)}<span>Approve</span></button><button type="button" data-act="rdelMany" ${off}>${icon('trash', 20)}<span>Delete</span></button><button type="button" data-act="rejectMany" ${off}>${icon('ban', 20)}<span>Reject</span></button></div>` : ''}`);
  if (V.blocked === undefined) {
    V.blocked = null;
    AX.api.call('cbt_admin_edit', 'req_blocked').then(r => { V.blocked = r.ok ? r.blocked || [] : { _err: r.error }; if (document.getElementById('sx-body') && /^(todo|verify|requests)$/.test(V.tab)) drawTodo(); });
  }
}
/* ---------- Access: who has each paid series and how they got it (today: Enrolments + Access check) ---------- */
async function drawAccess() {
  // the last answer first, so the page is there at once; an old one is asked again behind it
  const get = () => AX.cache.get('access_check', () => AX.api.call('cbt_admin_access_check', 'get'), 60000), old = AX.cache.peek('access_check');
  const body = document.getElementById('sx-body'); if (!body) return;
  if (!body.childElementCount) AX.set(body, skelP());   // seen only while the first answer is on its way
  const E = enrolRows(), r = AX.isOwner() ? await (old || get()) : null, by = new Map(((r && r.ok && r.series) || []).map(x => [x.id, x]));
  if (!document.getElementById('sx-body') || V.tab !== 'access') return;
  const L = E.slice(0, 12);
  document.body.classList.remove('sx-picking');
  put(body, h`<div class="spt">${join(V.D.paid, x => { const n = members().filter(s => (s.access || []).includes(x.id)).length, a = by.get(x.id), t = a ? Math.max(1, a.access) : 1;
      return h`<a class="card spc" href="#/access/${x.id}"><span class="h"><b class="grow">${x.title}</b><b class="num">${fmt.num(n)}</b>${icon('chevR', 16)}</span>${a ? h`<span class="bar" role="img" aria-label="${a.order} with a paid order, ${a.other} with a payment but no series named, ${a.none} with no payment record"><i style="width:${a.order * 100 / t}%;background:var(--ok)"></i><i style="width:${a.other * 100 / t}%;background:var(--warn)"></i><i style="width:${a.none * 100 / t}%;background:var(--bad)"></i></span>
        <span class="k"><span class="ok"><b>${a.order}</b> Paid order</span><span class="wn"><b>${a.other}</b> Gift / other</span><span class="bd"><b>${a.none}</b> No record</span></span>` : ''}</a>`; })}
    <div class="spg"><b>Latest enrolments</b><span class="grow"></span><a class="sptx" href="#/students/enrol">See all ${E.length}</a></div>
    <div class="card pad0 spl">${join(L, enrolP)}</div></div>`);
  if (old) get().then(n => { if (n !== r && n && n.ok && body.isConnected && V.tab === 'access') drawAccess(); });
}
/* ---------- filter and sort in one sheet (today's Segments page and batch list are in here, with their numbers) ---------- */
// every choice sits in a grid, so all edges line up: the lists in two columns (name left, number right), the order in rows of four and three
function filterP() {
  if (!V.D) return; const M = members();
  // "NEET ASPIRON TEST SERIES" is "NEET ASPIRON" under the heading Test series; the full name stays when two would look the same
  const cut = s => String(s || '').replace(/\s*\btest\s+series\b\s*/i, ' ').trim(), P = V.D.paid, C0 = P.map(x => cut(x.title)), nm = (x, i) => C0[i] && C0.filter(y => y.toLowerCase() === C0[i].toLowerCase()).length === 1 ? C0[i] : x.title;
  const c0 = counts();
  const SHOW = [['all', 'All students'], ['inactive', 'Inactive'], ['today', 'Active today'], ['active', 'Active this week'], ['new', 'New this week'], ['month', 'New this month'], ['paid', 'Paid'], ['free', 'Free']].concat(c0.blocked ? [['blocked', 'Blocked']] : [], c0.moved ? [['moved', 'Number changed']] : []);
  const SORT = [['new', 'Newest'], ['seen', 'Last seen'], ['name', 'Name'], ['tests', 'Most tests'], ['hi', 'Top score'], ['lo', 'Low score']].concat(V.D.payOk ? [['money', 'Paid most']] : []);
  const cell = (a, k, l, n, on, full) => h`<button type="button" class="fp-c ${on ? 'on' : ''} ${n === 0 ? 'nil' : ''} ${String(l).length > 15 ? 'lg' : ''}" data-${a}="${k}" aria-pressed="${on ? 'true' : 'false'}" ${full ? h`title="${full}"` : ''}><span>${l}</span>${n == null ? '' : h`<em>${fmt.num(n)}</em>`}</button>`;
  const set = (t, cls, L) => h`<section class="fp-s"><h3>${t}</h3><div class="fp-g ${cls}">${L}</div></section>`;
  const body = h`${set('Show', '', join(SHOW, ([k, l]) => cell('fs', k, l, c0[k], V.s === k)))}
    ${P.length ? set('Test series', '', h`${cell('fb', 'all', 'All series', null, V.b === 'all')}${join(P, (x, i) => cell('fb', x.id, nm(x, i), M.filter(s => (s.access || []).includes(x.id)).length, V.b === x.id, x.title))}`) : ''}
    ${set('Sort by', 'n' + SORT.length, join(SORT, ([k, l]) => cell('fo', k, l, null, V.o === k)))}`;
  const label = () => 'Show ' + fmt.plural(shown().length, 'student');
  UI.modal({ title: 'Filter and sort', size: 'narrow sx-peek fp', body, foot: h`<button class="btn" data-act="fReset">Clear</button><button class="btn pri" id="fp-go" data-close>${label()}</button>`,
    onOpen(el) {
      const mark = (a, v) => el.querySelectorAll('[data-' + a + ']').forEach(b => { const on = b.dataset[a] === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      const sync = () => {   // the sheet stays as it is: only the mark moves and the numbers change
        V.more = 0; mark('fs', V.s); mark('fb', V.b); mark('fo', V.o); const c = counts();
        el.querySelectorAll('[data-fs]').forEach(b => { const n = c[b.dataset.fs], e = b.querySelector('em'); if (e && n != null) { e.textContent = fmt.num(n); b.classList.toggle('nil', !n); } });
        el.querySelector('[data-act=fReset]').disabled = V.s === 'all' && V.b === 'all' && V.o === 'new'; el.querySelector('#fp-go').textContent = label(); drawTilesP(); drawListP();
      };
      el.querySelector('[data-act=fReset]').disabled = V.s === 'all' && V.b === 'all' && V.o === 'new';
      el.addEventListener('click', e => { const b = e.target.closest('[data-fs],[data-fb],[data-fo],[data-act=fReset]'); if (!b) return; if (b.dataset.fs) V.s = b.dataset.fs; else if (b.dataset.fb) V.b = b.dataset.fb; else if (b.dataset.fo) V.o = b.dataset.fo; else { V.s = 'all'; V.b = 'all'; V.o = 'new'; } sync(); });
    } });
}
function reqMore(b) {
  const s = V.D.students.find(x => x.id === b.dataset.id); if (!s) return;
  UI.menu(b, [{ label: 'Open profile', icon: 'user', fn: () => goStudent(s.id) }, { label: 'Copy number', icon: 'copy', fn: async () => { if (await AX.u.copy(s.mobile)) UI.toast('Number copied'); } }, { sep: true }, { label: 'Delete, can ask again', icon: 'trash', fn: () => reject([s.id], 'delete') }]);
}
AX.css('students-phone', `
@media (max-width:759px){
  /* five tiles in one row: the number, and what it is below */
  .sp4{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:7px}
  .spk{--b:var(--p-lav);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;height:56px;padding:0 2px;border:1px solid var(--mglass-brd);border-radius:17px;background:var(--b);color:var(--tx);text-align:center;font:inherit;min-width:0;transition:transform var(--std) var(--ease),box-shadow var(--std) var(--ease)}
  .spk.t-blue{--b:var(--p-blue)}.spk.t-pink{--b:var(--p-pink)}.spk.t-vio{--b:var(--p-vio)}.spk.t-yel{--b:var(--p-yel)}
  .spk b{font-size:19px;font-weight:600;letter-spacing:-.03em;line-height:1.2;font-variant-numeric:tabular-nums}
  .spk .l{font-size:12px;line-height:1.3;color:var(--tx-2);white-space:nowrap}
  .spk.on{background:var(--ink);color:var(--on-ink);box-shadow:var(--shadow-pill)}
  .spk.on .l{color:color-mix(in srgb,var(--on-ink) 78%,transparent)}
  .spk:active{transform:scale(.97)}
  .spf .inp{text-overflow:ellipsis}
  .spf{display:flex;gap:8px;margin-top:12px}
  .spf .search{flex:1;min-width:0}
  .spf .inp{border-radius:16px;font-size:16px}
  @media (max-width:380px){.spk .l{font-size:11.5px;letter-spacing:-.02em}}
  .spf-b{position:relative;flex:none;width:44px;height:44px;display:grid;place-items:center;border-radius:16px;border:1px solid var(--line-2);background:color-mix(in srgb,var(--solid) 80%,transparent);color:var(--tx)}
  .spf-b em,.spg em{font-style:normal;font-size:11px;font-weight:600;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--ink);color:var(--on-ink);display:grid;place-items:center}
  .spf-b em{position:absolute;top:-3px;right:-3px}
  .spf-b em.hide{display:none}
  .spg{display:flex;align-items:center;gap:8px;min-height:44px;padding:8px 4px 0;font-size:13.5px;color:color-mix(in srgb,var(--tx-2) 84%,transparent)}
  .spg.first{margin-top:2px}
  .spg b{font-weight:500}
  .sptx{display:inline-flex;align-items:center;min-height:40px;margin:-2px 0;text-decoration:none!important;padding:0 4px;border:0;background:transparent;color:color-mix(in srgb,var(--pri) 88%,var(--tx));font:inherit;font-weight:600}
  .sptx+.sptx{margin-left:10px}
  .spl{overflow:hidden}
  .spr,.spd{display:flex;align-items:center;gap:12px;width:100%;padding:11px 14px;border:0;border-top:1px solid var(--mglass-line);background:transparent;color:var(--tx);font:inherit;text-align:left}
  .spr:first-child,.spd:first-child{border-top:0}
  .spr:active{background:var(--hover)}
  .spr.on{background:color-mix(in srgb,var(--p-vio) 60%,transparent)}
  .spr .av,.spd .av{width:40px;height:40px;font-size:13.5px}
  .spr .m,.spd .m{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
  .spr .n,.spd .n{display:flex;align-items:center;gap:6px;min-width:0;font-size:15px;font-weight:600;letter-spacing:-.01em;line-height:1.35}
  .spr .n .pill{height:20px;font-size:11px;padding:0 8px}
  .spr .d,.spd .d{font-size:12.5px;color:var(--mut);line-height:1.4}
  .spr .e,.spd .e{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:4px;min-height:42px;justify-content:flex-end}
  .spr .w{font-size:12.5px;color:var(--mut);line-height:1.4}
  .spr .w.live{color:var(--ok);font-weight:600}
  .spr .pill{height:22px;padding:0 9px}
  .tk{flex:none;width:22px;height:22px;border-radius:7px;display:grid;place-items:center;border:1.5px solid var(--faint);background:var(--solid);color:var(--on-ink)}
  .spr.on .tk{background:var(--ink);border-color:var(--ink)}
  /* while choosing: the actions take the place of the bottom bar, in the same glass */
  body.sx-picking:has(#sx-body) .ax-bottom{display:none}
  .spb{position:fixed;z-index:41;left:12px;right:12px;bottom:calc(10px + env(safe-area-inset-bottom));height:var(--dock);display:flex;padding:0 6px;border-radius:var(--r-pill);background:var(--mglass);border:1px solid var(--mglass-brd);-webkit-backdrop-filter:var(--blur);backdrop-filter:var(--blur);box-shadow:var(--shadow-pop),var(--rim)}
  .spb button{flex:1 1 auto;min-width:0;padding:0 6px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:0;background:transparent;color:var(--tx);font:inherit;font-size:11.5px;font-weight:500;white-space:nowrap}
  .spb button[disabled]{opacity:.4}
  /* the quick sheet: frosted like the side menu */
  .modal.sx-peek{position:relative;background:var(--grad-mist),color-mix(in srgb,var(--panel) 93%,transparent);-webkit-backdrop-filter:var(--blur);backdrop-filter:var(--blur);border:1px solid var(--mglass-brd);border-bottom:0}
  .sx-peek .m-h{align-items:center;padding-bottom:4px}
  /* filter and sort: equal boxes in straight columns */
  .fp .m-h{padding-bottom:0}
  .fp-s+.fp-s{margin-top:16px}
  .fp-s h3{margin:0 2px 7px;font-size:13.5px;font-weight:500;color:var(--mut)}
  .fp-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
  .fp-g.n7,.fp-g.n6{grid-template-columns:repeat(12,minmax(0,1fr))}
  .fp-g.n7>*{grid-column:span 3}.fp-g.n7>:nth-child(n+5),.fp-g.n6>*{grid-column:span 4}
  .fp-c{display:flex;align-items:center;gap:8px;min-width:0;height:40px;padding:0 12px;border:1px solid var(--mglass-line);border-radius:14px;background:color-mix(in srgb,var(--solid) 78%,transparent);color:var(--tx);font:inherit;font-size:14px;font-weight:500;letter-spacing:-.01em;text-align:left;-webkit-tap-highlight-color:transparent;transition:background-color 200ms var(--calm),color 200ms var(--calm),border-color 200ms var(--calm)}
  .fp-c span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .fp-c.lg span{font-size:12.5px;line-height:1.2;white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
  .fp-c em{flex:none;font-style:normal;font-size:13px;font-weight:500;color:var(--mut);font-variant-numeric:tabular-nums}
  .fp-c.nil{color:var(--mut)}
  .fp-c.on{background:var(--ink);border-color:var(--ink);color:var(--on-ink)}
  .fp-c.on em{color:color-mix(in srgb,var(--on-ink) 74%,transparent)}
  .fp-g.n7 .fp-c,.fp-g.n6 .fp-c{justify-content:center;padding:0 4px;text-align:center;font-size:13.5px}
  .fp .m-f{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding-top:12px}
  .fp .m-f .btn{height:48px;width:100%;border-radius:var(--r-pill)}
  .fp .m-f .btn[disabled]{opacity:.45}
  .sx-peek .chip em{min-width:0;height:auto;padding:0;background:none;color:var(--mut)}.sx-peek .chip.on em{background:none;color:color-mix(in srgb,var(--on-ink) 74%,transparent)}
  .sx-peek .m-f{background:transparent;border-top:0;padding-top:4px}
  .sx-peek .m-f .btn.pri{flex:1;height:48px}
  .sx-peek:not(:has(.m-h))::before{content:"";position:absolute;left:50%;top:8px;transform:translateX(-50%);width:36px;height:4px;border-radius:2px;background:var(--line-2)}
  .sx-peek:not(:has(.m-h)) .m-b{padding-top:26px}
  .pk-h{display:flex;align-items:center;gap:12px;min-width:0}
  .pk-h h2{font-size:19px;letter-spacing:-.02em}
  .pk-c{font-size:13px;color:color-mix(in srgb,var(--tx-2) 84%,transparent);margin-top:2px}
  .pk-a{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:18px}
  .pk-a>*{--b:var(--p-blue);--i:var(--p-blue-i);display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px 2px 11px;border:0;border-radius:18px;background:var(--b);color:var(--tx);font:inherit;font-size:12px;font-weight:500;text-decoration:none!important;white-space:nowrap}
  .pk-a .t-grn{--b:var(--p-grn);--i:var(--p-grn-i)}.pk-a .t-vio{--b:var(--p-vio);--i:var(--p-vio-i)}.pk-a .t-yel{--b:var(--p-yel);--i:var(--p-yel-i)}
  .pk-a i{width:36px;height:36px;border-radius:12px;display:grid;place-items:center;background:#fff;color:var(--i);box-shadow:var(--shadow-tile)}
  html[data-theme="dark"] .pk-a i{background:rgba(255,255,255,.08)}
  .pk-v{display:flex;align-items:center;gap:12px;width:100%;margin-top:12px;padding:11px 14px;border:0;border-radius:18px;background:var(--p-yel);color:var(--p-yel-i);font:inherit;text-align:left}
  .pk-v b{display:block;font-size:14px;font-weight:600}.pk-v small{font-size:12.5px}
  .pk-s{display:flex;margin-top:18px}
  .pk-s>div{flex:1 1 auto;min-width:0;padding:0 12px;border-left:1px solid var(--line-2)}
  .pk-s>div:first-child{padding-left:2px;border-left:0}
  .pk-s span{display:block;font-size:12.5px;color:var(--mut)}
  .pk-s b{display:block;margin-top:2px;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
  .pk-t{margin:20px 2px 8px;font-size:13.5px;font-weight:500;color:var(--mut)}
  .pk-l{border-radius:18px;background:color-mix(in srgb,var(--solid) 70%,transparent);border:1px solid var(--mglass-line)}
  .pk-l .r{display:flex;align-items:center;gap:12px;padding:12px 14px;border-top:1px solid var(--mglass-line)}
  .pk-l .r:first-child{border-top:0}
  .pk-l b{display:block;font-size:14.5px;font-weight:500}.pk-l small{display:block;font-size:12.5px;color:var(--mut);margin-top:1px}
  .pk-l .sw{padding:8px 0 8px 8px}
  .pk-l .sw i{width:42px;height:24px;border-radius:12px;background:#CFCFCB}.pk-l .sw i::after{width:20px;height:20px}
  .pk-l .sw input:checked+i{background:var(--ink)}.pk-l .sw input:checked+i::after{transform:translateX(18px)}
  /* to do and access */
  .spt>.spg:first-child{margin-top:-6px}
  .spg em{background:var(--solid);color:var(--tx-2);box-shadow:inset 0 0 0 1px var(--line-2)}
  .spd{padding:13px 14px;align-items:center}
  .spk-h{display:flex;align-items:center;gap:10px;margin:0 0 12px;min-width:0}
  .spk-b{flex:none;width:40px;height:40px;display:grid;place-items:center;border-radius:50%;border:1px solid var(--mglass-brd);background:var(--mglass);color:var(--tx);text-decoration:none!important}
  .spk-h b{font-size:17px;font-weight:600;letter-spacing:-.02em;min-width:0}
  .sprq{padding:14px}
  /* the student page: the same header, buttons and glass as the short sheet */
  .sp-page .pk-h h2{font-size:20px;line-height:1.25;margin:0}
  .sp-page .pk-h .av.lg{width:52px;height:52px;font-size:18px}
  .sp-page .pk-h .grow{min-width:0}
  .sp-page .pk-c{display:flex;align-items:center;gap:2px}
  .sp-page .pk-c .ibtn{margin:-9px 0}
  .drawer .section-t{font-size:13.5px;font-weight:500;letter-spacing:0;text-transform:none}
  .sp-pl{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:12px}
  .sp-pl>span:last-child{margin-left:auto;font-size:12.5px;color:var(--mut)}
  .sp-card .sp-bar.pk-a{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);margin-top:14px;display:grid}
  .sp-page .s3-tabs{background:var(--mglass);border:1px solid var(--mglass-brd);box-shadow:none;-webkit-backdrop-filter:var(--blur);backdrop-filter:var(--blur)}
  .sp-page .s3-tabs button{height:38px;padding:0 13px;font-size:14px}
  .sp-page .sp-st{background:var(--mglass);border-color:var(--mglass-brd)}
  .sp-page .sp-lt,.sp-page .sp-ac{background:color-mix(in srgb,var(--solid) 60%,transparent)}
  #sx-body .section-t,.sp-page .section-t{font-size:13.5px;font-weight:500;letter-spacing:0;text-transform:none;color:color-mix(in srgb,var(--tx-2) 84%,transparent)}
  .sprq .t{display:flex;align-items:flex-start;gap:12px}
  .sprq .m{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}
  .sprq .n{display:flex;min-width:0;font-size:15.5px;font-weight:600;letter-spacing:-.01em}
  .sprq .d{font-size:12.5px;color:var(--mut);line-height:1.4}
  .sprq .c{flex:none;display:flex;gap:6px;margin:-2px -2px 0 0}
  .sprq .c .ibtn{position:relative;width:38px;height:38px;border-radius:50%;border:1px solid var(--line-2);background:var(--solid);color:var(--tx)}
  .sprq .c .ibtn::after{content:"";position:absolute;inset:-4px -3px}
  .sprq .c .cl{background:var(--p-blue);border-color:transparent}
  .sprq .c .wa{background:var(--p-grn);border-color:transparent}
  .sprq .o{margin-top:10px}
  .sprq .b{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px}
  .sprq .b .btn{--h:44px;width:100%;justify-content:center;font-size:14.5px}
  .sprq .b .no{color:var(--bad)}
  .spd .e{gap:6px}
  .spd .amt{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}
  .spd .btn.sm{--h:36px;padding:0 15px}
  .spd .btn.sm::after,.spd .ibtn.sm::after{content:"";position:absolute;inset:-4px 0}
  .spd .ibtn.sm{width:36px;height:36px;border-radius:50%}
  .spc{display:flex;flex-direction:column;gap:10px;padding:14px 16px;color:var(--tx);text-decoration:none!important}
  .spc+.spc{margin-top:10px}
  .spc .h{display:flex;align-items:center;gap:6px;font-size:15px}.spc .h b{font-weight:600}.spc .h .ax-ic{color:var(--faint)}
  .spc .bar{display:flex;gap:2px;height:8px;border-radius:4px;overflow:hidden}
  .spc .bar i{display:block;height:100%;min-width:4px}
  .spc .k{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--mut)}.spc .k b{font-weight:600}.spc .k .ok b{color:var(--ok)}.spc .k .wn b,.spr .w.wn{color:var(--warn)}.spc .k .bd b{color:var(--bad)}
}
`);
// the phone turned on its side (or a window made narrow): draw the layout that fits the new width
matchMedia('(max-width:759px)').addEventListener('change', () => {
  if (!V.ctx || !V.ctx.alive() || !document.getElementById('sx-body')) return;
  document.body.classList.remove('sx-picking'); V.pick = V.rpick = false; V.ctx.reload();
});
})();
