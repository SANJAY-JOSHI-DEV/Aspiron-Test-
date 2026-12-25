/* =====================================================================
   Payments: one ledger for approved store orders + payments added by hand (students from before the store),
   the "Not recorded" helper (quick ₹250 / Free / Other…), add / edit / delete, CSV, revenue by month.
   Also provides AX.money (shared with Students: money per student) and AX.addPayment({studentId, paymentId}).
   Server: supabase_v29_payments.sql (cbt_admin_payments get/add/update/delete). Students: cbt_admin students.
   Store orders count by mobile, hand-added payments by student_id — always read fresh (AX.data.payments(force)).
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;

/* ---------- shared money helper ---------- */
const PMETH = { upi: 'UPI', cash: 'Cash', bank: 'Bank transfer', free: 'Free / friend', other: 'Other' };
const PSHORT = { upi: 'UPI', cash: 'Cash', bank: 'Bank', free: 'Free', other: 'Other' };
const z2 = n => String(n).padStart(2, '0');
const isoDay = t => { const d = new Date(t); return isNaN(d) ? '' : d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); };
// 'YYYY-MM-DD' (as the server stores paid_on) → local midnight ms (never a day early in any time zone)
const dayMs = v => { if (v == null || v === '') return null; if (typeof v === 'number') return v; const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v)); if (m) return new Date(+m[1], m[2] - 1, +m[3]).getTime(); const t = Date.parse(v); return isNaN(t) ? null : t; };
const payErr = r => r.error === 'missing' ? 'Run supabase_v29_payments.sql in Supabase first.' : r.error === 'amount' ? 'Enter a valid amount (0 to 10,00,000).' : r.error === 'date' ? 'Check the date (from 2020 up to today).' : r.error === 'student' ? 'Student not found.' : r.error === 'payment' ? 'This payment was already deleted.' : r.error === 'method' ? 'Choose how they paid.' : AX.errText(r);

// build an index from the payments response: money of each student, one row list for the ledger
function build(P, students) {
  const list = (P && P.ok && P.payments) || [], orders = (P && P.ok && P.orders) || [];
  const byId = new Map(), byMob = new Map(), stById = new Map(), stByMob = new Map();
  (students || []).forEach(s => { stById.set(s.id, s); stByMob.set(s.mobile, s); });
  list.forEach(p => { if (!byId.has(p.student_id)) byId.set(p.student_id, []); byId.get(p.student_id).push(p); });
  orders.forEach(o => { if (!byMob.has(o.mobile)) byMob.set(o.mobile, []); byMob.get(o.mobile).push(o); });
  const of = s => {
    if (!s) return { man: [], sto: [], total: 0, n: 0 };
    const man = byId.get(s.id) || [], sto = byMob.get(s.mobile) || [];
    const total = man.reduce((a, p) => a + (Number(p.amount) || 0), 0) + sto.reduce((a, o) => a + (Number(o.amount) || 0), 0);
    return { man, sto, total, n: man.length + sto.length };
  };
  const rows = () => [
    ...orders.map(o => { const s = stByMob.get(o.mobile); return { k: 'store', id: o.code, amount: Number(o.amount) || 0, at: dayMs(o.at), name: (s && s.name) || o.name || 'Buyer', mobile: o.mobile || '', sid: s && s.id, what: o.item_title || 'Store order', code: o.code }; }),
    ...list.map(p => { const s = stById.get(p.student_id); return { k: Number(p.amount) === 0 || p.method === 'free' ? 'free' : 'man', id: p.id, amount: Number(p.amount) || 0, at: dayMs(p.paid_on), name: p.name || (s && s.name) || 'Deleted student', mobile: p.mobile || (s && s.mobile) || '', sid: s ? s.id : null, what: PSHORT[p.method] || p.method || '', method: p.method, note: p.note || '', p }; })
  ].sort((a, b) => (b.at || 0) - (a.at || 0));
  return { ok: !!(P && P.ok), missing: !!(P && P.error === 'missing'), error: P && !P.ok ? P : null, list, orders, of, rows };
}
// fresh data: students + payments (force = read again from the server)
async function money(force) {
  const [S, P] = await Promise.all([AX.data.students(force), AX.can('payments') ? AX.data.payments(force) : Promise.resolve({ ok: false, error: 'forbidden' })]);
  return { S, P, students: (S.ok && S.students) || [], M: build(P, (S.ok && S.students) || []) };
}
const chip = (x) => h`<span class="pill ${x.k === 'store' ? 'info' : x.k === 'free' ? 'vio' : 'gold'}">${x.k === 'store' ? 'Store' : x.k === 'free' ? 'Free' : 'Added by you'}</span>`;
// money per day for the last n days (oldest first): [{t, label, full, value, count}] — rows from build().rows()
function daily(rows, n) {
  const out = [], t0 = new Date(); t0.setHours(0, 0, 0, 0);
  for (let i = n - 1; i >= 0; i--) { const a = new Date(t0); a.setDate(a.getDate() - i); const b = new Date(a); b.setDate(b.getDate() + 1); out.push({ t: +a, e: +b, label: i === 0 ? 'Today' : String(a.getDate()), full: a.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }), value: 0, count: 0 }); }
  (rows || []).forEach(x => { if (!x.at || !x.amount) return; const d = out.find(y => x.at >= y.t && x.at < y.e); if (d) { d.value += x.amount; d.count++; } });
  out.forEach(d => { d.title = d.full + ': ' + fmt.inr(d.value) + ' · ' + fmt.plural(d.count, 'payment'); });
  return out;
}
// money per day for one calendar month (off = 0 this month, 1 last month…); this month stops at today
function monthDays(rows, off) {
  const a = new Date(); a.setHours(0, 0, 0, 0); a.setDate(1); a.setMonth(a.getMonth() - off);
  const end = new Date(a); end.setMonth(end.getMonth() + 1);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const n = Math.round(((off ? +end : +today + 864e5) - +a) / 864e5);
  const out = [];
  for (let i = 0; i < n; i++) { const d = new Date(a); d.setDate(i + 1); const e = new Date(d); e.setDate(e.getDate() + 1); out.push({ t: +d, e: +e, label: String(i + 1), full: d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }), value: 0, count: 0 }); }
  (rows || []).forEach(x => { if (!x.at || !x.amount) return; const d = out.find(y => x.at >= y.t && x.at < y.e); if (d) { d.value += x.amount; d.count++; } });
  out.forEach(d => { d.title = d.full + ': ' + fmt.inr(d.value) + ' · ' + fmt.plural(d.count, 'payment'); });
  out.name = a.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  out.total = out.reduce((s, d) => s + d.value, 0); out.count = out.reduce((s, d) => s + d.count, 0);
  return out;
}
AX.money = { PMETH, PSHORT, isoDay, dayMs, build, load: money, err: payErr, chip, daily, monthDays };
// Orders and Payments are two routes of one place: both pages show these tabs (only the ones this person may open)
AX.money.tabs = (n) => { const T = [AX.can('store') && { id: 'orders', title: 'Orders', icon: 'cart', href: '#/orders', count: n || 0 }, AX.can('payments') && { id: 'payments', title: 'Payments', icon: 'wallet', href: '#/payments' }].filter(Boolean); return T.length > 1 ? T : []; };

/* ---------- module state ---------- */
const V = { seg: 'all', q: '', more: 0, ctx: null, D: null, day: null, mon: 0, sp: 'month', sv: null, src: 'all', meth: 'all', from: null, to: null, sort: 'new', L: [] };
// which test series a payment belongs to: a store order by the series its item unlocks (else the item name);
// a payment added by hand by the paid series the student has access to ("Biology + Chemistry" when several)
const NOSER = 'Added by you · no paid series';
const serOf = x => { const M = V.SM || {}; if (x.k === 'store') return (M.item && M.item.get(x.what)) || x.what || 'Store order'; if (x.k === 'man') return (x.sid && M.stu && M.stu.get(x.sid)) || NOSER; return null; };
function serMaps(students, C, ST) {
  const ser = ((C && C.ok && C.series) || []).filter(x => !x.is_free), byId = new Map(ser.map(x => [x.id, x.title || 'Series']));
  const stu = new Map(); (students || []).forEach(st => { const t = ser.filter(x => (st.access || []).includes(x.id)).map(x => byId.get(x.id)); if (t.length) stu.set(st.id, t.join(' + ')); });
  const all = new Map(((C && C.ok && C.series) || []).map(x => [x.id, x.title || 'Series']));
  const item = new Map(); ((ST && ST.ok && ST.items) || []).forEach(it => { if (it.series_id && all.has(it.series_id) && it.title) item.set(it.title, all.get(it.series_id)); });
  return { stu, item };
}
const activeSt = L => L.filter(s => s.status !== 'pending');
const PAGE = 60;
const DAY = 864e5;

/* ---------- the ledger: store orders (every status) + payments added by hand, one row per money event, de-duplicated by order code ---------- */
const LSEG = [['all', 'All'], ['verify', 'To verify'], ['done', 'Approved'], ['rej', 'Rejected'], ['unpaid', 'Not paid'], ['free', 'Free'], ['none', 'Not recorded']];
const LPILL = { verify: ['To verify', 'gold'], done: ['Approved', 'ok'], rej: ['Rejected', 'bad'], unpaid: ['Not paid', ''], free: ['Free', 'vio'] };
const MLAB = { upi: 'UPI', wallet: 'Wallet', cash: 'Cash', bank: 'Bank', free: 'Free', other: 'Other', manual: 'Manual' };
const SORTS = { new: 'Newest first', old: 'Oldest first', hi: 'Amount: high to low', lo: 'Amount: low to high' };
const md10 = m => String(m || '').replace(/\D/g, '').slice(-10);
// ST = AX.data.store() (all statuses, latest 300) when the person may open Store; payments.orders (approved only, all of them) fills the rest
function ledger(D, ST) {
  const so = ST && ST.ok ? (ST.orders || []) : null, rows = [], seen = new Set();
  const byMob = new Map(); (D.students || []).forEach(s => { byMob.set(String(s.mobile), s); const k = md10(s.mobile); if (k.length === 10 && !byMob.has(k)) byMob.set(k, s); });
  const stOf = mob => byMob.get(String(mob)) || byMob.get(md10(mob)) || null;
  (so || []).forEach(o => {
    seen.add(o.code);
    const sg = AX.sto.seg(o), amt = Number(o.amount) || 0, w = Number(o.wallet_used) || 0, s = stOf(o.mobile);
    const method = sg === 'unpaid' ? '' : w > 0 && amt === 0 ? 'wallet' : (o.utr || o.payer) ? 'upi' : sg === 'done' ? 'manual' : '';
    rows.push({ k: 'store', id: o.code, code: o.code, seg: sg === 'done' && !amt ? 'free' : sg, amount: amt, at: AX.fmt.ms(o.paid_at || o.created_at) || 0, name: (s && s.name) || o.name || 'Buyer', mobile: o.mobile || '', sid: s && s.id, what: o.item_title || 'Store order',
      method, utr: o.utr || '', payer: o.payer || '', coupon: o.coupon_code || '', off: Number(o.coupon_off) || 0, wallet: w, note: o.note || '' });
  });
  (D.M.orders || []).forEach(o => { if (seen.has(o.code)) return; const s = stOf(o.mobile), amt = Number(o.amount) || 0;
    rows.push({ k: 'store', id: o.code, code: o.code, seg: amt ? 'done' : 'free', amount: amt, at: dayMs(o.at) || 0, name: (s && s.name) || o.name || 'Buyer', mobile: o.mobile || '', sid: s && s.id, what: o.item_title || 'Store order', method: 'manual', utr: '', payer: '', coupon: '', off: 0, wallet: 0, note: '' }); });
  (D.M.list || []).forEach(p => { const s = D.students.find(x => x.id === p.student_id), amt = Number(p.amount) || 0, free = amt === 0 || p.method === 'free';
    rows.push({ k: free ? 'free' : 'man', id: p.id, seg: free ? 'free' : 'done', amount: amt, at: dayMs(p.paid_on) || 0, name: p.name || (s && s.name) || 'Deleted student', mobile: p.mobile || (s && s.mobile) || '', sid: s ? s.id : null, what: PSHORT[p.method] || p.method || '',
      method: p.method || 'other', utr: '', payer: '', coupon: '', off: 0, wallet: 0, note: p.note || '', p }); });
  rows.hasStore = !!so;
  return rows.sort((a, b) => b.at - a.at);
}
const hay = x => [x.name, x.mobile, x.code, x.utr, x.payer, x.coupon, x.what, x.note].join(' ').toLowerCase();
// every filter except the status chip (so the chips can show how many each status has under the other filters)
function filt(rows, skipSeg) {
  const q = V.q.trim().toLowerCase();
  return rows.filter(x => (skipSeg || V.seg === 'all' || x.seg === V.seg) && (V.src === 'all' || (V.src === 'store') === (x.k === 'store')) && (V.sv == null || serOf(x) === V.sv)
    && (V.meth === 'all' || x.method === V.meth) && (V.from == null || x.at >= V.from) && (V.to == null || x.at < V.to) && (!q || hay(x).includes(q)));
}
const sortRows = L => L.slice().sort(V.sort === 'old' ? (a, b) => a.at - b.at : V.sort === 'hi' ? (a, b) => b.amount - a.amount : V.sort === 'lo' ? (a, b) => a.amount - b.amount : (a, b) => b.at - a.at);
const pillOf = x => x.seg === 'done' && x.k === 'man' ? ['Recorded', 'ok'] : LPILL[x.seg] || ['', ''];
const filtersOn = () => V.q || V.src !== 'all' || V.sv != null || V.meth !== 'all' || V.from != null || V.to != null;

AX.css('payments', `
/* insights */
.px-ins{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.px-i{display:flex;flex-direction:column;gap:10px;min-width:0;padding:18px 20px;border-radius:var(--r-2);background:var(--solid);border:1px solid var(--line);transition:transform var(--std) var(--ease),box-shadow var(--std) var(--ease)}
.px-i:hover{transform:translateY(-2px);box-shadow:var(--shadow-pop)}
.px-ih{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:500;color:var(--tx-2)}
.px-ii{width:30px;height:30px;border-radius:10px;display:grid;place-items:center;background:var(--p-vio);color:var(--p-vio-i);flex:none}
.px-tg{background:var(--ink);border-color:var(--ink);color:var(--on-ink)}
.px-tg .px-ih{color:color-mix(in srgb,var(--on-ink) 70%,transparent)}
.px-tg .px-ii{background:color-mix(in srgb,var(--on-ink) 14%,transparent);color:var(--on-ink)}
.px-tg .btn.ghost{color:var(--on-ink)}.px-tg .btn.ghost:hover{background:color-mix(in srgb,var(--on-ink) 12%,transparent)}
.px-tg .px-is{color:color-mix(in srgb,var(--on-ink) 70%,transparent)}
.px-tg .progress{background:color-mix(in srgb,var(--on-ink) 16%,transparent)}
.px-tg .progress i{background:linear-gradient(90deg,#A99BEF,#7BE39A)}
.px-iv{font-size:28px;font-weight:600;letter-spacing:-.035em;line-height:1.1;font-variant-numeric:tabular-nums}
.px-iv small{font-size:13px;font-weight:500;letter-spacing:0;opacity:.7}
.px-is{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px;color:var(--mut)}
.px-tbar{height:10px}
.px-conv{font-size:20px;font-weight:600;letter-spacing:-.03em;color:var(--tx)}
.px-fun{display:flex;gap:3px;height:12px;border-radius:999px;overflow:hidden}
.px-fun i{min-width:6px;transform-origin:left}
.ax-page.enter .px-fun i{animation:ax-fill 900ms var(--ease) 150ms backwards}
.px-fun i.ok,.px-fc i.ok{background:var(--ok)}.px-fun i.warn,.px-fc i.warn{background:#E2B33C}.px-fun i.info,.px-fc i.info{background:var(--info)}.px-fun i.bad,.px-fc i.bad{background:var(--bad)}
.px-fl2{display:flex;flex-wrap:wrap;gap:6px}
.px-fc{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border:0;border-radius:999px;background:var(--solid-3);color:var(--tx-2);font:500 12.5px/1 var(--font);cursor:pointer;transition:transform var(--fast) var(--ease),background-color var(--fast) var(--ease)}
.px-fc:hover{transform:translateY(-1px);background:var(--line-2)}
.px-fc i{width:8px;height:8px;border-radius:50%}
.px-fc b{font-weight:600;color:var(--tx)}
.px-wd{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;align-items:end;height:84px}
.px-wd>div{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;height:100%}
.px-wd i{display:block;width:100%;max-width:26px;height:calc(var(--v) * .62px);border-radius:8px 8px 4px 4px;background:var(--p-lav-d);transform-origin:bottom}
.ax-page.enter .px-wd i{animation:ax-grow 700ms var(--ease) 120ms backwards}
.px-wd .on i{background:var(--ink)}
.px-wd span{font-size:11px;color:var(--faint)}
.px-wd .on span{color:var(--tx);font-weight:600}
.px-mt{display:flex;flex-direction:column;gap:10px}
.px-mt>div{display:grid;grid-template-columns:70px minmax(0,1fr) 40px;align-items:center;gap:10px;font-size:13px}
.px-mt b{text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
.px-mt .m{height:8px;border-radius:999px;background:var(--solid-3);overflow:hidden}
.px-mt .m i{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--pri),color-mix(in srgb,var(--pri) 45%,#fff));transform-origin:left}
.ax-page.enter .px-mt .m i{animation:ax-fill 900ms var(--ease) 200ms backwards}
.px-tp{display:flex;flex-direction:column;gap:2px}
.px-tr{display:flex;align-items:center;gap:10px;min-height:40px;padding:4px 6px;border:0;border-radius:12px;background:none;color:var(--tx);font:inherit;font-size:13.5px;text-align:left;min-width:0}
button.px-tr{cursor:pointer}button.px-tr:hover{background:var(--solid-2)}
.px-tr b{font-weight:600;font-variant-numeric:tabular-nums}
.px-rk{width:24px;height:24px;border-radius:8px;display:grid;place-items:center;flex:none;background:var(--solid-3);font-size:12px;font-weight:600}
.px-tr:first-child .px-rk{background:var(--ink);color:var(--on-ink)}
.px-fu{grid-column:span 3;background:var(--p-yel);border-color:transparent}
.px-fu .px-ih{color:var(--p-yel-i)}.px-fu .px-ii{background:#fff;color:var(--p-yel-i);box-shadow:var(--shadow-tile)}
html[data-theme="dark"] .px-fu .px-ii{background:rgba(255,255,255,.08)}
.px-fu .px-tp{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px}
.px-fu .px-tr{background:var(--solid);padding:8px 10px}
.ax-page.enter .px-ins>*{animation:ax-rise var(--slow) var(--ease) backwards}
.ax-page.enter .px-ins>:nth-child(2){animation-delay:45ms}.ax-page.enter .px-ins>:nth-child(3){animation-delay:90ms}.ax-page.enter .px-ins>:nth-child(4){animation-delay:135ms}.ax-page.enter .px-ins>:nth-child(5){animation-delay:180ms}.ax-page.enter .px-ins>:nth-child(n+6){animation-delay:225ms}
@media (max-width:1100px){.px-ins{grid-template-columns:repeat(2,minmax(0,1fr))}.px-fu{grid-column:1/-1}}
@media (max-width:759px){.px-ins{grid-template-columns:minmax(0,1fr);gap:10px}.px-i{padding:14px 16px}.px-iv{font-size:24px}.px-fu .px-tp{grid-template-columns:minmax(0,1fr)}}

.mb16{margin-bottom:16px}
.mm .card-h{flex-wrap:wrap}
.mm-strip{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.mm-st{display:flex;flex-direction:column;gap:3px;padding:12px 14px;border-radius:var(--r-md);background:var(--solid-2);border:1px solid var(--line);min-width:0}
.mm-st span{font-size:12px;font-weight:700;color:var(--mut)}
.mm-st b{font-family:var(--font-display);font-size:22px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.15}
.mm-st small{font-size:11.5px;color:var(--mut);overflow-wrap:anywhere}
.mm-st.hero{border-color:color-mix(in srgb,var(--ok) 35%,var(--line));background:color-mix(in srgb,var(--ok) 8%,var(--solid-2))}
.mm-st.hero b{color:var(--ok);font-size:26px}
.mm-st.hero.bad{border-color:color-mix(in srgb,var(--bad) 35%,var(--line));background:color-mix(in srgb,var(--bad) 8%,var(--solid-2))}
.mm-st.hero.bad b{color:var(--bad)}
.mm-st.info b{color:var(--pri)}
.mm-scope{display:flex;gap:8px;align-items:flex-start;margin:12px 0 0;font-size:12.5px;color:var(--mut);line-height:1.45}
.mm-scope svg{flex:none;margin-top:2px}
.mm-scope b{color:var(--tx)}
.mm-more{margin-top:12px;border-top:1px solid var(--line);padding-top:10px}
.mm-more>summary{display:flex;align-items:center;gap:8px;cursor:pointer;list-style:none;font-size:13.5px;font-weight:700;color:var(--pri);padding:4px 0;width:max-content;max-width:100%}
.mm-more>summary::-webkit-details-marker{display:none}
.mm-more>summary svg{transition:transform .2s}
.mm-more[open]>summary svg{transform:rotate(90deg)}
.mm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:12px}
.mm-h{font-size:11.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);margin-bottom:6px}
.mm-r{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);font-size:13.5px}
.mm-r span{display:flex;flex-direction:column;min-width:0}
.mm-r small{font-size:11.5px;color:var(--mut);font-weight:500}
.mm-r b{white-space:nowrap;font-variant-numeric:tabular-nums}
.mm-r.neg b{color:var(--bad)}
.mm-r.tot{font-weight:700}
.mm-r.tot b{color:var(--ok)}
.mm-r.info b{color:var(--pri)}
.mm-e{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--line)}
.mm-e small{display:block;color:var(--mut);font-size:12px}
.mm-e b.ok{color:var(--ok)}.mm-e b.bad{color:var(--bad)}
@media (max-width:900px){.mm-strip{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){#px-days .card-h .sub{display:none}.mm .card-h .sub{display:none}.mm .mon-nav{width:100%;justify-content:space-between}.mm-grid{grid-template-columns:minmax(0,1fr)}.mm-st{padding:10px 12px}.mm-st b{font-size:19px}.mm-st.hero b{font-size:22px}}

.px-hero{position:relative;overflow:hidden;isolation:isolate;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,300px);gap:18px 28px;padding:24px 26px;border-radius:var(--r-3);color:var(--p-lav-i);
  background:radial-gradient(60% 120% at 100% 0%,rgba(255,255,255,.55),transparent 60%),radial-gradient(50% 100% at 0% 100%,var(--p-pink),transparent 70%),var(--p-lav)}
html[data-theme="dark"] .px-hero::before,html[data-theme="dark"] .px-hero::after{background:rgba(255,255,255,.04)}
html[data-theme="dark"] .px-hero{color:var(--tx);background:radial-gradient(60% 120% at 100% 0%,rgba(120,90,255,.28),transparent 60%),radial-gradient(50% 100% at 0% 100%,rgba(40,150,255,.14),transparent 70%),var(--solid)}
.px-hero::before,.px-hero::after{content:"";position:absolute;z-index:-1;border-radius:50%;background:rgba(255,255,255,.25)}
.px-hero::before{width:320px;height:320px;right:-90px;top:-150px}
.px-hero::after{width:200px;height:200px;left:38%;bottom:-130px;background:rgba(255,255,255,.06)}
.px-h-main{display:flex;flex-direction:column;gap:6px;min-width:0}
.px-h-l{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;letter-spacing:.02em;opacity:.85}
.px-h-v{font-size:48px;line-height:1.05;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.04em}
.px-h-f{font-size:12.5px;opacity:.8}
.px-h-spark{display:flex;flex-direction:column;gap:6px;min-width:0;justify-self:end;width:100%}
.px-h-spark svg{width:100%;height:70px;display:block}
.px-h-stats{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.px-h-s{display:flex;flex-direction:column;gap:3px;padding:12px 14px;border-radius:var(--r-md);background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);color:#fff;text-align:left;font:inherit;min-width:0;backdrop-filter:blur(6px)}
.px-h-s span{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;opacity:.85}
.px-h-s b{font-family:var(--font-display);font-size:24px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.15}
.px-h-s small{font-size:11.5px;opacity:.85}
.px-h-s em{font-style:normal;font-weight:800;padding:1px 6px;border-radius:999px;background:rgba(255,255,255,.2)}
.px-h-s em.up{background:rgba(16,185,129,.45)}.px-h-s em.down{background:rgba(244,63,94,.5)}
button.px-h-warn{cursor:pointer;transition:transform .15s,background .15s}
button.px-h-warn:hover{transform:translateY(-2px);background:rgba(255,255,255,.2)}
button.px-h-warn:not(.zero){background:rgba(251,191,36,.22);border-color:rgba(251,191,36,.55)}
button.px-h-warn.on{outline:2px solid #fde68a;outline-offset:1px}
button.px-h-warn:focus-visible{outline:2px solid #fff;outline-offset:2px}
@media (max-width:760px){.px-hero{grid-template-columns:minmax(0,1fr);padding:18px 16px;gap:14px}.px-h-v{font-size:36px}.px-h-spark{justify-self:stretch}.px-h-spark svg{height:54px}
  .px-h-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.px-h-warn{grid-column:1/-1}.px-h-s{padding:10px 12px}.px-h-s b{font-size:20px}}
.mm-st span svg{flex:none;opacity:.8}
.mm-st span{display:flex;align-items:center;gap:6px}
.px-row.t-store{box-shadow:inset 3px 0 0 var(--info)}
.px-row.t-man{box-shadow:inset 3px 0 0 var(--gold)}
.px-row.t-free{box-shadow:inset 3px 0 0 var(--vio)}
.px-row:not(.hd):hover{background:var(--hover)}
.px-row .amt{color:var(--tx)}
.px-row.t-man .amt{color:color-mix(in srgb,var(--gold) 70%,var(--tx))}
.px-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:16px;align-items:start}
.px-g2b{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)}
@media (max-width:1000px){.px-g2,.px-g2b{grid-template-columns:minmax(0,1fr)}}
.px-src{display:flex;align-items:center;gap:20px}
.px-donut{width:132px;flex:none}
.px-legend small{display:block;font-size:11.5px;color:var(--mut);font-weight:500}
.px-legend .r{padding:6px 0;border-bottom:1px solid var(--line)}
.px-legend .r:last-child{border-bottom:0}
@media (max-width:420px){.px-src{flex-direction:column;align-items:stretch}.px-donut{align-self:center}}
.px-led{margin-top:16px}
.px-lh{padding:16px 16px 12px;border-bottom:1px solid var(--line)}
.px-lh .card-h{margin-bottom:10px}
.px-mh{display:flex;align-items:center;gap:10px;padding:9px 16px;background:var(--solid-2);border-top:1px solid var(--line);font-size:13px}
.px-mh span{color:var(--mut);font-size:12px}
.px-mh b.num{margin-left:auto;font-variant-numeric:tabular-nums;color:var(--ok)}
.px-mh+.px-row{border-top:1px solid var(--line)}
@media (min-width:760px){.px-mh b.num{margin-right:54px}}
.px-more{display:flex;justify-content:center;padding:14px;border-top:1px solid var(--line)}
.px-note{margin:14px 16px}
.px-empty{padding:18px}
.px-tools{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.px-tools .chips{flex:1 1 auto;min-width:0}
.px-tools .search{flex:0 1 340px;min-width:240px;margin-left:auto}
.px-row{display:grid;grid-template-columns:38px minmax(0,1.4fr) minmax(0,1.6fr) 120px 110px 40px;gap:14px;align-items:center;padding:12px 16px;border-top:1px solid var(--line)}
.px-row.hd{border-top:0}
.px-row.hd{background:var(--solid-2);font-size:11.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);padding:10px 16px}
.px-row .nm{font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.px-row button.nm{border:0;background:none;padding:0;text-align:left;color:var(--tx);cursor:pointer;font:inherit;font-weight:700;max-width:100%}
.px-row button.nm:hover{color:var(--pri)}
.px-row .amt{font-family:var(--font-display);font-weight:600;font-size:17px;text-align:right;font-variant-numeric:tabular-nums}
.px-row .amt.free{color:var(--vio);font-family:var(--font);font-size:13px;font-weight:800}
.px-row .det{display:flex;gap:6px;align-items:center;min-width:0;font-size:13px;color:var(--tx-2)}
.px-row .det>*{flex:none}
.px-row .det>.ell{flex:0 1 auto}
.px-row .det .mono{color:var(--mut);font-size:12px}
.px-row .dt{font-size:13px;color:var(--mut)}
.px-mdt{display:none}
.px-kpis{grid-template-columns:repeat(5,minmax(0,1fr))}
.px-kpis .kpi{text-align:left;font:inherit;color:var(--tx);cursor:default;border-radius:var(--r-lg)}
.px-kpis .kpi[data-act=kpi]{cursor:pointer;transition:transform .18s,border-color .18s}
.px-kpis .kpi[data-act=kpi]:hover{transform:translateY(-2px)}
.px-kpis .kpi.on{border-color:var(--pri-line);box-shadow:var(--shadow),0 0 0 1px var(--pri-line) inset}
.px-kpis .k-f{font-size:11.5px}
@media (max-width:1100px){.px-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:640px){.px-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (prefers-reduced-motion:reduce){.px-kpis .kpi[data-act=kpi]{transition:none}.px-kpis .kpi[data-act=kpi]:hover{transform:none}}
.px-fl{margin-top:10px}
.px-fb{display:flex;gap:6px;flex-wrap:wrap;align-items:center;min-width:0}
.px-fb .btn span{max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.px-fl .search{flex:0 1 300px;min-width:200px;margin-left:0}
.px-row.click{cursor:pointer}
.px-row .det{flex-wrap:wrap;row-gap:2px}
.px-row .amt.dim{color:var(--mut);text-decoration:line-through;text-decoration-thickness:1px}
.px-row.s-rej,.px-row.s-unpaid{opacity:.82}
@media (max-width:759px){.px-fl .search{flex-basis:100%;max-width:none}.px-fb{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;flex-basis:100%;padding-bottom:2px}.px-fb::-webkit-scrollbar{display:none}.px-fb .btn{flex:none}}
.px-un button.nm{border:0;background:none;padding:0;text-align:left;color:var(--tx);cursor:pointer;font:inherit;font-weight:700}
.px-un button.nm:hover{color:var(--pri)}
.px-un{display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid var(--line);flex-wrap:wrap}
.px-note+.px-un{border-top:1px solid var(--line)}
.px-un .acts{display:flex;gap:6px;margin-left:auto}
.px-legend{display:flex;flex-direction:column;gap:10px;font-size:13px}
.px-ser{display:flex;flex-direction:column;gap:6px}
.px-sr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:center;width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--solid-2);text-align:left;color:var(--tx);font:inherit;cursor:pointer}
.px-sr:hover{border-color:var(--pri-line)}
.px-sr.on{border-color:var(--gold);box-shadow:0 0 0 1px var(--gold) inset}
.px-sr .t{font-weight:700;font-size:14px;line-height:1.3;overflow-wrap:anywhere}
#px-seg{scroll-margin-top:84px}
.px-sr .m{height:6px;border-radius:4px;background:var(--hover);overflow:hidden}
.px-sr .m i{display:block;height:100%;border-radius:4px;background:var(--grad-pri)}
.px-sr .m i.gold{background:var(--grad-gold)}
.px-legend .r{display:flex;align-items:center;gap:10px}
.px-legend i{width:10px;height:10px;border-radius:3px;flex:none}
.px-legend b{margin-left:auto;font-variant-numeric:tabular-nums}
.px-pick{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.px-pick button{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border-radius:12px;border:1px solid var(--line);background:var(--solid-2);text-align:left;color:var(--tx)}
.px-pick button:hover{border-color:var(--pri-line)}
.px-quick{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
@media (max-width:759px){
  .px-row.hd{display:none}
  .px-row{grid-template-columns:32px minmax(0,1fr) auto;grid-template-areas:"av who amt" "av det ed";row-gap:4px;column-gap:12px;padding:12px 14px}
  .px-row>.pav{grid-area:av;align-self:start}
  .px-row>.who{grid-area:who}
  .px-row>.det{grid-area:det}
  .px-row>.dt{display:none}
  .px-row>.amt{grid-area:amt}
  .px-row>.ed{grid-area:ed;justify-self:end}
  .px-mdt{display:inline!important}
  .px-un .acts{margin-left:0;width:100%}
  .px-un .acts .btn{flex:1}
  .px-tools .search{max-width:none;min-width:0;flex-basis:100%;margin-left:0}
  .px-tools .chips{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;flex-basis:100%}
  .px-tools .chips::-webkit-scrollbar{display:none}
  .px-tools .chips .chip{flex:none}
  .px-lh{padding:14px 14px 12px}
  .px-mh{padding:8px 14px}
  .pm-led>#px-kpis,.pm-led>#px-kp,.pm-led>#px-ins,.pm-led>#px-top,.pm-led>#px-month,
  .pm-none>#px-tiles,.pm-none>#px-kpis,.pm-none>#px-kp,.pm-none>#px-ins,.pm-none>#px-top,.pm-none>#px-month,
  .pm-rep>#px-tiles,.pm-rep>.px-led{display:none}
  .pm-led>*,.pm-rep>*,.pm-none>*{margin-top:12px!important;margin-bottom:0!important}
  .pm-led>:first-child,.pm-rep>:first-child,.pm-none>:first-child{margin-top:0!important}
  #px-tiles{gap:8px}#px-tiles .pk-t{padding:11px 10px}#px-tiles .pk-t b.n{font-size:17px}
  .mf-money{padding-bottom:10px}
  .px-tg{background:var(--mglass);border-color:var(--mglass-brd);color:var(--tx)}
  .px-tg .px-ih,.px-tg .px-is{color:var(--tx-2)}.px-tg .px-ii{background:var(--p-vio);color:var(--p-vio-i)}.px-tg .btn.ghost{color:var(--tx)}
  .px-tg .progress{background:var(--solid-3)}
  .mf-mh{display:flex;align-items:center;gap:10px;font-weight:600;font-size:14px}.mf-mh .pill{margin-left:auto}
  .px-led .px-tools .px-fl{margin-top:8px}
  .px-fl{flex-wrap:nowrap;gap:8px}.px-fl .search{flex:1;min-width:0}
  .px-fb.mf-fs{flex-direction:column;align-items:stretch;overflow:visible;gap:8px}
  .px-fb.mf-fs .btn{--h:46px;justify-content:flex-start}.px-fb.mf-fs .btn span{max-width:none}
}`);

AX.mod({
  id: 'payments', title: 'Payments', short: 'Payments', icon: 'wallet', group: 'Sales & billing', order: 15, perm: 'payments',
  sub: 'Every payment: store orders you approved, and payments you add yourself.',
  async render(ctx) {
    V.ctx = ctx; V.more = 0;
    if (ctx.q.seg && LSEG.some(s => s[0] === ctx.q.seg)) V.seg = ctx.q.seg;
    else if (ctx.q.seg === 'store' || ctx.q.seg === 'man') V.src = ctx.q.seg;
    const can = AX.can('payments', 'manage');
    const phone = UI.isPhone();
    if (phone) { V.tab = V.seg === 'none' ? 'none' : 'led'; ctx.head({ title: 'Payments', sub: 'Every rupee in one ledger',
      actions: h`<button class="ibtn line" data-act="csv" title="Download the ledger as filtered" aria-label="Export CSV">${icon('download', 18)}</button>${can ? h`<button class="btn pri" data-act="add">${icon('plus', 17)} Add</button>` : ''}` }); }
    else ctx.head({ title: 'Payments', sub: 'Every rupee in one ledger: store orders (to verify, approved, rejected) and payments you add yourself — e.g. students who joined before the store.', tabs: AX.money.tabs(), tab: 'payments', crumbTab: false,
      actions: h`<button class="btn" data-act="csv" title="Download the list below exactly as filtered">${icon('download', 16)} Export CSV</button>${can ? h`<button class="btn pri" data-act="add">${icon('plus', 17)} Add payment</button>` : ''}` });
    const ph = document.getElementById('ax-ph');
    if (ph) AX.act(ph, { csv: () => csv(), add: () => AX.addPayment({}) });
    AX.set(ctx.el, h`${UI.skeleton(4, 'kpi')}<div class="mt16">${UI.skeleton(6)}</div>`);
    const [D, C, ST] = await Promise.all([money(true), AX.data.catalog().catch(() => null), AX.can('store') ? AX.data.store().catch(() => null) : null]);
    if (!ctx.alive()) return;
    V.SM = serMaps(D.students, C, ST);
    if (!D.S.ok) { AX.set(ctx.el, UI.errorBox(D.S)); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
    if (!D.P.ok && D.P.error !== 'missing') { AX.set(ctx.el, UI.errorBox(D.P, 'supabase_v29_payments.sql')); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
    V.D = D; V.ST = ST;
    AX.set(ctx.el, h`${D.P.error === 'missing' ? h`<div class="callout warn" style="margin-bottom:14px">${icon('db')}<div><b>One-time setup needed to add payments</b><div class="sm mt4">Open Supabase → SQL Editor, paste <b>supabase_v29_payments.sql</b> and press Run once. Then refresh this page.</div></div></div>` : ''}
      ${phone ? h`<div class="mf-tabs" id="px-tabs" role="tablist" aria-label="Payments"></div><div id="px-tiles" class="pk-g3"></div>` : ''}
      <div id="px-kpis"></div>
      <div id="px-kp" class="mt16"></div>
      <div id="px-ins" class="mt16"></div>
      <div class="card pad0 px-led">
        <div class="px-lh"><div class="card-h">${icon('list')}<h3>Ledger</h3><span class="grow"></span><span class="sub" id="px-cnt"></span></div>
          <div class="px-tools"><div class="chips" id="px-seg"></div></div>
          <div class="px-tools px-fl"><div class="inp-wrap search">${icon('search', 17)}<input class="inp" id="px-q" type="search" placeholder="Search name, mobile, UTR, order code, coupon…" value="${V.q}" autocomplete="off" aria-label="Search the ledger"></div>
            ${phone ? h`<button type="button" class="btn" data-act="filters" id="px-filt"></button>` : h`<div class="px-fb" id="px-fl"></div>`}</div></div>
        <div id="px-list"></div></div>
      <div id="px-top"></div>
      <div id="px-month" class="mt16"></div>`);
    const H = {
      ptab: el => setTab(el.dataset.t),
      filters: () => UI.modal({ title: 'Filters', size: 'narrow', body: h`<div class="px-fb mf-fs" id="px-fl"></div>`, foot: h`<span class="sp"></span><button class="btn pri" data-close>Done</button>`,
        onOpen(el) { AX.act(el, H); draw(); } }),
      seg: el => { V.seg = el.dataset.v; V.more = 0; draw(); },
      pick: el => { const d = V.T && V.T.days[+el.dataset.pick]; if (!d) return; V.day = d.t; V.from = d.t; V.to = d.t + DAY; if (V.seg === 'none') V.seg = 'all'; V.more = 0; draw(); lscroll(); },
      dayAll: () => { clearDay(true); V.more = 0; draw(); },
      fsrc: el => UI.menu(el, [['all', 'All sources'], ['store', 'Store orders'], ['man', 'Added by you']].map(([k, l]) => ({ label: l, icon: V.src === k ? 'check' : '', fn: () => { V.src = k; V.more = 0; draw(); } }))),
      fmeth: el => UI.menu(el, [['all', 'Any method'], ...Object.entries(MLAB)].map(([k, l]) => ({ label: l, icon: V.meth === k ? 'check' : '', fn: () => { V.meth = k; V.more = 0; draw(); } }))),
      fser: el => { const names = [...new Set(V.L.map(serOf).filter(Boolean))].sort(); UI.menu(el, [{ label: 'All series', icon: V.sv == null ? 'check' : '', fn: () => { V.sv = null; V.more = 0; draw(); } }, ...names.map(n => ({ label: n, icon: V.sv === n ? 'check' : '', fn: () => { V.sv = n; V.more = 0; draw(); } }))]); },
      fsort: el => UI.menu(el, Object.entries(SORTS).map(([k, l]) => ({ label: l, icon: V.sort === k ? 'check' : '', fn: () => { V.sort = k; V.more = 0; draw(); } }))),
      async ffrom() { const v = await UI.pickDateTime({ value: V.from, time: false, title: 'Payments from' }); if (v === undefined) return; V.from = v == null ? null : new Date(v).setHours(0, 0, 0, 0); V.day = null; V.more = 0; draw(); },
      async fto() { const v = await UI.pickDateTime({ value: V.to != null ? V.to - DAY : null, time: false, title: 'Payments up to' }); if (v === undefined) return; V.to = v == null ? null : new Date(v).setHours(0, 0, 0, 0) + DAY; V.day = null; V.more = 0; draw(); },
      fclear: () => { V.q = ''; V.src = 'all'; V.sv = null; V.meth = 'all'; V.from = V.to = null; V.day = null; V.more = 0; const i = document.getElementById('px-q'); if (i) i.value = ''; draw(); },
      seeS: el => AX.go('students/' + el.dataset.sid),
      sp: (el, e) => { const b = e.target.closest('button[data-v]'); if (!b) return; V.sp = b.dataset.v; draw(); },
      ser: el => { V.sv = V.sv === el.dataset.k ? null : el.dataset.k; if (V.seg === 'none') V.seg = 'all'; V.more = 0; draw(); if (V.sv) lscroll(); },
      serAll: () => { V.sv = null; V.more = 0; draw(); },
      mon: el => { const m = V.mon + (+el.dataset.d); if (m < 0 || m > MONTHS_BACK) return; V.mon = m; clearDay(); V.more = 0; draw(); },
      pickMon: el => { V.mon = 11 - (+el.dataset.pick); clearDay(); V.more = 0; draw(); const c = document.getElementById('px-days'); if (c) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); },
            open: el => AX.openStudent ? AX.openStudent(el.dataset.sid) : AX.go('students/' + el.dataset.sid),
      order: el => AX.openOrder ? AX.openOrder(el.dataset.code) : AX.go('orders', { q: el.dataset.code }),
      kpi: el => { V.seg = el.dataset.seg; V.more = 0; draw(); lscroll(); },
      edit: el => AX.addPayment({ paymentId: el.dataset.id }),
      quick: (el) => quick(el),
      other: el => AX.addPayment({ studentId: el.dataset.sid }),
      more: () => { V.more++; drawList(); },
      async tgt() { const v = await UI.prompt({ title: 'Monthly target', label: 'Money you want to collect each month (₹)', type: 'number', value: AX.ls.get('cx_pay_target', '') || '', hint: 'Kept on this device only. Leave empty to remove.' }); if (v == null) return; const n = Math.max(0, Math.round(Number(v) || 0)); AX.ls.set('cx_pay_target', n || ''); draw(); },
      fu: el => { V.seg = el.dataset.seg; V.more = 0; draw(); lscroll(); },
      add: () => AX.addPayment({})
    };
    AX.act(ctx.el, H);
    ctx.el.querySelector('#px-q').addEventListener('input', AX.u.debounce(e => { V.q = e.target.value; V.more = 0; draw(); }, 160));
    draw();
    V.mmo = V.mmo || 0; monthCard(ctx.el.querySelector('#px-month'), ctx);
    if (ctx.q.open) setTimeout(() => AX.openOrder && AX.openOrder(ctx.q.open), 0);
  },
  async search(q) {
    if (q.length < 3 || !AX.can('payments')) return [];
    const c = AX.cache.peek('payments'); if (!c) return [];
    const P = await c; if (!P || !P.ok) return [];
    return (P.orders || []).filter(o => String(o.code).toLowerCase().includes(q)).slice(0, 4).map(o => ({ g: 'Payments', title: o.code + ' · ' + fmt.inr(o.amount), sub: (o.name || '') + ' · ' + (o.item_title || ''), icon: 'wallet', go: '#/payments?seg=store' }));
  }
});
AX.creates.push({ label: 'Payment', icon: 'wallet', perm: ['payments', 'manage'], run() { AX.addPayment({}); } });
AX.actions.push({ label: 'Export payments CSV', icon: 'download', perm: ['payments'], run() { csv(); } });
AX.actions.push({ label: 'Students with no payment recorded', icon: 'wallet', perm: ['payments'], run() { AX.go('payments', { seg: 'none' }); } });

// keep the open page in step with any change (store orders approved elsewhere, a payment added from a student…)
AX.on('data:changed', AX.u.debounce(async () => {
  const c = AX.current && AX.current();
  if (!c || c.mod !== 'payments' || !V.ctx || !V.ctx.alive() || !document.getElementById('px-list')) return;
  const D = await money(true);
  if (!V.ctx.alive() || !D.S.ok || !(D.P.ok || D.P.error === 'missing')) return;
  V.D = D; draw();
}, 250));

/* ---------- one month's money: sales, discounts, returns to wallets, referrals, profit (cbt_admin_money, v59) ---------- */
const MTH = d => { const a = new Date(); a.setDate(1); a.setHours(0, 0, 0, 0); a.setMonth(a.getMonth() - d); return a; };
const mKey = a => a.getFullYear() + '-' + z2(a.getMonth() + 1);
async function monthCard(box, ctx) {
  if (!box || !AX.can('payments')) return;
  const a = MTH(V.mmo || 0), label = a.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  AX.set(box, h`<div class="card mm"><div class="card-h">${icon('wallet')}<h3 class="grow">Money this month</h3><div class="mon-nav"><button class="ibtn sm line" data-act="mmPrev" aria-label="Previous month">${icon('chevL', 16)}</button><b>${label}</b>
    <button class="ibtn sm line" data-act="mmNext" aria-label="Next month" ${V.mmo === 0 ? raw('disabled') : ''}>${icon('chevR', 16)}</button></div></div>${UI.skeleton(1, 'kpi')}</div>`);
  if (!box.__mm) { box.__mm = 1; AX.act(box, {
    mmPrev: () => { V.mmo = Math.min(MONTHS_BACK, (V.mmo || 0) + 1); monthCard(box, ctx); },
    mmNext: () => { V.mmo = Math.max(0, (V.mmo || 0) - 1); monthCard(box, ctx); }
  }); }
  const r = await AX.api.call('cbt_admin_money', 'month', { month: mKey(a) });
  if (ctx && !ctx.alive()) return;
  if (!r.ok) { AX.set(box, h`<div class="card">${UI.errorBox(r, 'supabase_v59_money_month.sql')}</div>`); return; }
  const inr = fmt.inr;
  const row = (l, v, cls, note) => h`<div class="mm-r ${cls || ''}"><span>${l}${note ? h`<small>${note}</small>` : ''}</span><b>${v}</b></div>`;
  const E = r.entries || [];
  // payments added by hand in this month are NOT in the server's month numbers (store orders only): say so, with the amount
  const m0 = +a, m1 = +new Date(a.getFullYear(), a.getMonth() + 1, 1);
  const hand = (V.D ? V.D.M.rows() : []).filter(x => x.k !== 'store' && x.amount > 0 && x.at >= m0 && x.at < m1);
  const handSum = hand.reduce((t, x) => t + x.amount, 0);
  const st = (l, v, cls, note, ic) => h`<div class="mm-st ${cls || ''}"><span>${ic ? icon(ic, 14) : ''}${l}</span><b>${v}</b>${note ? h`<small>${note}</small>` : ''}</div>`;
  AX.set(box, h`<div class="card mm">
    <div class="card-h">${icon('wallet')}<div class="grow" style="min-width:0"><h3>Money this month</h3><div class="sub">Profit after discounts, returns and rewards</div></div>
      <div class="mon-nav"><button class="ibtn sm line" data-act="mmPrev" aria-label="Previous month" title="Previous month">${icon('chevL', 16)}</button><b>${label}</b><button class="ibtn sm line" data-act="mmNext" aria-label="Next month" title="Next month" ${V.mmo === 0 ? raw('disabled') : ''}>${icon('chevR', 16)}</button></div></div>
    <div class="mm-strip">
      ${st('Profit', inr(r.profit), 'hero' + (r.profit < 0 ? ' bad' : ''), fmt.plural(r.orders || 0, 'order') + ' approved', 'chart')}
      ${st('Net sales', inr(r.net_sales), '', 'after ' + inr(r.discount) + ' discount', 'bars')}
      ${st('Cash received by UPI', inr(r.upi), 'info', inr(r.wallet_used) + ' paid from wallets', 'wallet')}
      ${st('Earnings after returns', inr(r.after_returns), '', inr(r.rewards + r.promo) + ' rewards + commission', 'checkCircle')}
    </div>
    <p class="mm-scope">${icon('info', 14)}<span>Only <b>store orders</b> approved in ${label}.${hand.length ? h` Payments you added by hand (<b>${inr(handSum)}</b> · ${fmt.plural(hand.length, 'payment')}) are not counted here — they show in Day by day and the list below.` : ' Payments you add by hand are shown in Day by day and the list below.'}</span></p>
    <details class="mm-more" ${V.mmOpen ? raw('open') : ''}><summary>${icon('chevR', 15)}<span>Full breakdown</span><span class="xs mut">· ${fmt.plural(E.length, 'wallet entry', 'wallet entries')}</span></summary>
    <div class="mm-grid">
      <div class="mm-col"><div class="mm-h">Sales</div>
        ${row('Sales at full price', inr(r.sales), '', 'list price of approved orders')}
        ${row('− Discount given', '−' + inr(r.discount), 'neg', 'coupon codes')}
        ${row('Net sales', inr(r.net_sales), 'tot')}
        ${row('Cash received by UPI', inr(r.upi), 'info', 'what the students paid us')}
        ${row('Paid from wallets', inr(r.wallet_used), 'info', 'wallet money used on these orders')}
      </div>
      <div class="mm-col"><div class="mm-h">Costs and returns</div>
        ${row(r.returned >= 0 ? '− Returned to wallets' : '+ Taken back from wallets', (r.returned >= 0 ? '−' : '+') + inr(Math.abs(r.returned)), r.returned >= 0 ? 'neg' : 'tot', r.returned_in || r.returned_out ? `added ${inr(r.returned_in)}${r.returned_out ? ' · taken back ' + inr(r.returned_out) : ''}` : 'overpayments and gifts kept as wallet money')}
        ${row('− Referral rewards', '−' + inr(r.rewards), 'neg', fmt.plural(r.reward_n || 0, 'reward'))}
        ${row('− Promotion commission', '−' + inr(r.promo), 'neg', 'to promoters, counted orders')}
        ${row('Earnings after returns', inr(r.after_returns), 'tot')}
        ${row('From referrals (sales)', inr(r.refer_sales), 'info', fmt.plural(r.refer_orders || 0, 'order') + ' by a referred student')}
      </div>
    </div>
    <div class="mm-h mt16">Wallet entries this month</div>
    ${E.length ? h`<div class="mm-list">${join(E.slice(0, 30), x => h`<div class="mm-e"><span class="grow"><b>${x.name || 'Student'}</b> <span class="mono xs mut">${fmt.mobile(x.mobile)}</span><small>${x.kind === 'refer' ? 'Referral reward' : (x.public_note || x.note || 'Added by us')}${x.order_code ? ' · ' + x.order_code : ''} · ${fmt.dt(x.at)}</small></span><b class="${x.amount > 0 ? 'ok' : 'bad'}">${x.amount > 0 ? '+' : '−'}${inr(Math.abs(x.amount))}</b></div>`)}</div>`
      : h`<p class="sm mut">No wallet entries in ${label}.</p>`}
    <p class="xs mut mt12">Profit = earnings after returns − referral rewards − promotion commission. Wallet money is used when the student buys, so it counts as sales then.</p>
    </details>
  </div>`);
  const dt = box.querySelector('details.mm-more'); if (dt) dt.addEventListener('toggle', () => { V.mmOpen = dt.open; });
}

/* ---------- page ---------- */
function stats(D) {
  const R = D.M.rows(), m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
  const lm0 = new Date(m0); lm0.setMonth(lm0.getMonth() - 1);
  const sum = L => L.reduce((a, x) => a + (x.amount || 0), 0);
  const act = activeSt(D.students);
  const none = act.filter(s => !D.M.of(s).n);
  return { R, total: sum(R), month: sum(R.filter(x => x.at >= +m0)), last: sum(R.filter(x => x.at >= +lm0 && x.at < +m0)), act, paying: act.filter(s => D.M.of(s).total > 0).length, none,
    cnt: { all: R.length, store: R.filter(x => x.k === 'store').length, man: R.filter(x => x.k === 'man').length, free: R.filter(x => x.k === 'free').length, none: none.length },
    store: sum(R.filter(x => x.k === 'store')), man: sum(R.filter(x => x.k !== 'store')) };
}
const MONTHS_BACK = 23;
// a day picked on the chart is a one-day date range; leaving it (new month, "all days") removes that range
function clearDay(force) { if (V.day != null || force) { if (V.day != null) { V.from = null; V.to = null; } V.day = null; } }
const lscroll = () => { if (UI.isPhone() && V.tab !== 'led') setTab('led'); const l = document.getElementById('px-seg'); if (l) l.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
// phones: three tabs (Ledger / Reports / Not recorded) over the same page
function setTab(t) {
  V.tab = t; V.more = 0;
  if (t === 'none') V.seg = 'none'; else if (V.seg === 'none') V.seg = 'all';
  draw();
}
function phoneTabs(T) {
  const root = document.getElementById('px-tabs'); if (!root) return;
  if (V.seg === 'none') V.tab = 'none'; else if (V.tab === 'none') V.tab = 'led';
  const wrap = root.parentElement; ['led', 'rep', 'none'].forEach(k => wrap.classList.toggle('pm-' + k, V.tab === k));
  AX.set(root, join([['led', 'Ledger'], ['rep', 'Reports'], ['none', 'Not recorded']], ([k, l]) => h`<button type="button" role="tab" class="${V.tab === k ? 'on' : ''}" data-act="ptab" data-t="${k}">${l}</button>`));
  const hs = V.L.hasStore, ver = V.L.filter(x => x.seg === 'verify'), today = daily(T.R, 1)[0];
  const tile = (cls, l, v, f, seg) => h`<button type="button" class="pk-t sm ${cls}" ${seg ? raw('data-act="kpi" data-seg="' + seg + '"') : ''}><span class="q">${l}</span><b class="n">${v}</b><small>${f}</small></button>`;
  AX.set('#px-tiles', h`${tile('pk-lav', 'Today', fmt.inr(today.value), fmt.plural(today.count, 'payment'))}${tile('pk-grn', 'This month', fmt.inr(T.month), fmt.plural(T.R.filter(x => x.at >= new Date(new Date().setDate(1)).setHours(0, 0, 0, 0)).length, 'payment'))}
    ${tile('pk-yel', 'To verify', hs ? fmt.inr(ver.reduce((t, x) => t + x.amount, 0)) : '—', hs ? fmt.plural(ver.length, 'payment') : 'needs Store access', hs ? 'verify' : '')}`);
  const n = [V.src !== 'all', V.sv != null, V.meth !== 'all', V.from != null, V.to != null, V.sort !== 'new'].filter(Boolean).length;
  const b = document.getElementById('px-filt'); if (b) { b.classList.toggle('soft', !!n); AX.set(b, h`${icon('filter', 16)} Filters${n ? ' · ' + n : ''}`); }
}
function draw() {
  const D = V.D; if (!D) return;
  const T = V.T = stats(D);
  V.L = ledger(D, V.ST);
  T.days = monthDays(T.R, V.mon);
  const today = daily(T.R, 1)[0];
  const si = V.day != null ? T.days.findIndex(d => d.t === V.day) : V.mon === 0 ? T.days.length - 1 : -1, sd = T.days[si];
  const delta = T.last ? Math.round((T.month - T.last) * 100 / T.last) : null;
  const months = [];
  for (let i = 11; i >= 0; i--) { const a = new Date(); a.setDate(1); a.setHours(0, 0, 0, 0); a.setMonth(a.getMonth() - i); const b = new Date(a); b.setMonth(b.getMonth() + 1); months.push({ a: +a, b: +b, label: a.toLocaleDateString('en-IN', { month: 'short' }), full: a.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) }); }
  const bars = months.map(m => { const v = T.R.filter(x => x.at >= m.a && x.at < m.b).reduce((s, x) => s + x.amount, 0); return { label: m.label, value: v, title: m.full + ': ' + fmt.inr(v), short: m.label + ' ' + String(new Date(m.a).getFullYear()).slice(2) + ' · ' + fmt.inr(v) }; });
  const best = bars.reduce((a, b) => b.value > a.value ? b : a, bars[0]);
  // money per test series in the chosen period (this chart's month, or all time)
  const sa = V.sp === 'all' ? 0 : T.days[0].t, sb = V.sp === 'all' ? Infinity : T.days[T.days.length - 1].e;
  const SG = {}; T.R.forEach(x => { const k = serOf(x); if (!k || !x.amount || !(x.at >= sa && x.at < sb)) return; const g = SG[k] = SG[k] || { k, v: 0, n: 0, sto: 0, man: 0 }; g.v += x.amount; g.n++; if (x.k === 'store') g.sto += x.amount; else g.man += x.amount; });
  const ser = Object.values(SG).sort((a, b) => b.v - a.v), serTot = ser.reduce((s, g) => s + g.v, 0);
  const up = delta != null && delta >= 0;
  AX.set('#px-kpis', UI.isPhone() ? h`<div class="pk-hero mf-money">
      <div class="mf-mh"><span class="pk-i">${icon('rupee', 18)}</span><span>Money received</span>${delta != null ? h`<span class="pill ${up ? 'ok' : 'bad'}">${Math.abs(delta)}% ${up ? 'up' : 'down'}</span>` : ''}</div>
      <b class="n">${fmt.inr(T.total)}</b><span class="pk-m">All time · ${fmt.plural(T.R.length, 'payment')} · ${fmt.plural(T.paying, 'paying student')}</span>
      ${UI.chart.spark(bars.map(b => b.value), { w: 280, h: 64 })}<span class="pk-m mf-foot">Last 12 months${best && best.value ? ' · best ' + best.short : ''}</span></div>`
    : h`<section class="px-hero" aria-label="Payments summary">
      <div class="px-h-main">
        <span class="px-h-l">${icon('wallet', 16)} Total collected</span>
        <b class="px-h-v">${fmt.inr(T.total)}</b>
        <span class="px-h-f">${fmt.plural(T.R.length, 'payment')} · ${fmt.plural(T.paying, 'paying student')}</span>
      </div>
      <div class="px-h-spark"><span class="px-h-l">Last 12 months</span>${UI.chart.spark(bars.map(b => b.value), { w: 280, h: 70 })}<span class="px-h-f">${best && best.value ? 'Best month · ' + best.short : 'No payments yet'}</span></div>
    </section>`);
  { const L = V.L, sm = l => l.reduce((t, x) => t + x.amount, 0), ver = L.filter(x => x.seg === 'verify'), rej = L.filter(x => x.seg === 'rej'), paidS = L.filter(x => x.k === 'store' && (x.seg === 'done' || x.seg === 'free')), hs = L.hasStore;
    const wal = paidS.reduce((t, x) => t + x.wallet, 0), off = paidS.reduce((t, x) => t + x.off, 0);
    const kp = (seg, cls, ic, label, value, foot) => h`<button type="button" class="kpi glass ${cls} ${seg && V.seg === seg ? 'on' : ''}" ${seg ? raw('data-act="kpi" data-seg="' + seg + '"') : raw('data-act="noop"')}><div class="k-l">${icon(ic, 16)}<span>${label}</span></div><div class="k-v">${value}</div><div class="k-f"><span>${foot}</span></div></button>`;
    AX.set('#px-kp', h`<div class="kpis px-kpis">
      ${kp('', '', 'clock', 'Collected today', fmt.inr(today.value), fmt.plural(today.count, 'payment'))}
      ${kp('', 'vio', 'calendar', 'This month', fmt.inr(T.month), delta == null ? 'first month' : (up ? '▲ ' : '▼ ') + Math.abs(delta) + '% vs ' + fmt.inr(T.last) + ' last month')}
      ${hs ? kp('verify', 'gold', 'wallet', 'To verify', fmt.inr(sm(ver)), fmt.plural(ver.length, 'payment') + (ver.length ? ' · tap to check' : ' · all checked')) : kp('', '', 'lock', 'To verify', '—', 'needs Store access')}
      ${hs ? kp('rej', 'bad', 'ban', 'Rejected', fmt.num(rej.length), fmt.inr(sm(rej)) + ' not matched') : kp('', '', 'lock', 'Rejected', '—', 'needs Store access')}
      ${kp('', 'info', 'tag', 'Wallet & coupons', fmt.inr(wal + off), fmt.inr(wal) + ' wallet · ' + fmt.inr(off) + ' coupons · refunds are not tracked')}
    </div>`); }
  AX.set('#px-top', h`<div class="px-g2">
    <div class="card" id="px-days"><div class="card-h">${icon('calendar')}<h3>Day by day</h3><span class="sub">store + added by you</span><span class="grow"></span>
        <div class="mon-nav"><button type="button" class="ibtn sm line" data-act="mon" data-d="1" ${V.mon >= MONTHS_BACK ? 'disabled' : ''} aria-label="Previous month" title="Previous month">${icon('chevL', 16)}</button><b>${T.days.name}</b><button type="button" class="ibtn sm line" data-act="mon" data-d="-1" ${V.mon === 0 ? 'disabled' : ''} aria-label="Next month" title="Next month">${icon('chevR', 16)}</button></div></div>
      <div class="day-read">${sd ? h`<span class="mut sm">${sd.full}</span><b>${fmt.inr(sd.value)}</b><span class="mut sm">${fmt.plural(sd.count, 'payment')}</span>` : h`<span class="mut sm">${T.days.name} total</span><b>${fmt.inr(T.days.total)}</b><span class="mut sm">${fmt.plural(T.days.count, 'payment')} · tap a day</span>`}${V.day != null ? h`<button class="btn xs ghost" data-act="dayAll">${icon('x', 13)} Show all days</button>` : ''}</div>
      ${UI.chart.bars(T.days, { money: true, height: 160, pick: true, sel: si, label: 'Money received per day, ' + T.days.name })}</div>
      ${UI.isPhone() ? h`<div class="card">${UI.chart.pro({ id: 'pay-rev', title: 'Money received', money: true, rows: V.D.M.rows().map(x => ({ at: x.at, v: x.amount, k: x.what || 'Added by hand', nt: x.k !== 'store' })) })}</div>` : ''}
      <div class="card ${UI.isPhone() ? 'hide' : ''}"><div class="card-h">${icon('bars')}<h3>Revenue by month</h3><span class="grow"></span><span class="sub">${best && best.value ? 'Best · ' + best.short : 'Last 12 months'}</span></div>${UI.chart.bars(bars, { money: true, height: 160, pick: true, act: 'pickMon', sel: 11 - V.mon, label: 'Revenue by month — tap a month to see its days' })}</div>
    </div>
    <div class="px-g2 px-g2b">
      <div class="card"><div class="card-h">${icon('chart')}<h3>Where it came from</h3><span class="grow"></span><span class="sub">All time</span></div>
        <div class="px-src"><div class="px-donut">${UI.chart.donut([{ label: 'Store', value: T.store, color: 'var(--info)' }, { label: 'Added by you', value: T.man, color: 'var(--gold)' }], { size: 132, center: fmt.short(T.total), sub: 'total ₹', label: 'Store vs added by you' })}</div>
        <div class="px-legend grow"><div class="r"><i style="background:var(--info)"></i><span>Store orders<small>${fmt.plural(T.cnt.store, 'order')}</small></span><b>${fmt.inr(T.store)}</b></div><div class="r"><i style="background:var(--gold)"></i><span>Added by you<small>${fmt.plural(T.cnt.man, 'payment')}</small></span><b>${fmt.inr(T.man)}</b></div><div class="r"><i style="background:var(--vio)"></i><span>Free<small>no money taken</small></span><b>${fmt.plural(T.cnt.free, 'student')}</b></div></div></div></div>
    <div class="card" id="px-ser"><div class="card-h">${icon('layers')}<h3>By test series</h3><span class="grow"></span>
        <div class="seg" data-act="sp">${join([['month', T.days.name], ['all', 'All time']], ([v, l]) => h`<button type="button" data-v="${v}" class="${V.sp === v ? 'on' : ''}">${l}</button>`)}</div></div>
      <div class="day-read"><span class="mut sm">Total</span><b>${fmt.inr(serTot)}</b><span class="mut sm">${fmt.plural(ser.reduce((s, g) => s + g.n, 0), 'payment')} · tap a series to see its payments</span>${V.sv ? h`<button class="btn xs ghost" data-act="serAll">${icon('x', 13)} Show all series</button>` : ''}</div>
      ${ser.length ? h`<div class="px-ser">${join(ser, g => { const pc = serTot ? Math.round(g.v * 100 / serTot) : 0; return h`<button type="button" class="px-sr ${V.sv === g.k ? 'on' : ''}" data-act="ser" data-k="${g.k}" aria-pressed="${V.sv === g.k ? 'true' : 'false'}">
          <span class="t">${g.k}</span><b class="num">${fmt.inr(g.v)}</b>
          <span class="m"><i class="${g.sto ? '' : 'gold'}" style="width:${Math.max(2, pc)}%"></i></span><span class="xs mut">${pc}% · ${fmt.plural(g.n, 'payment')}</span>${g.sto && g.man ? h`<span class="xs mut" style="grid-column:1/-1">Store ${fmt.inr(g.sto)} · added by you ${fmt.inr(g.man)}</span>` : g.man && g.k !== NOSER ? h`<span class="xs mut" style="grid-column:1/-1">Added by you · by the student’s series access</span>` : ''}</button>`; })}</div>`
        : UI.empty({ icon: 'layers', title: 'No payments in ' + (V.sp === 'all' ? 'this list' : T.days.name), text: 'Pick another month with ‹ › above, or choose All time.' })}</div>
    </div>`);
  { const base = filt(V.L, true), n = { all: base.length, none: T.none.length }; base.forEach(x => { n[x.seg] = (n[x.seg] || 0) + 1; });
    const segs = LSEG.filter(([k]) => V.L.hasStore || !['verify', 'rej', 'unpaid'].includes(k));
    AX.set('#px-seg', join(segs, ([k, l]) => h`<button type="button" class="chip ${V.seg === k ? 'on' : ''} ${(k === 'none' || k === 'verify') && n[k] ? 'alert' : ''}" data-act="seg" data-v="${k}">${l}<em>${n[k] || 0}</em></button>`));
    const btn = (act, ic, label, on) => h`<button type="button" class="btn sm ${on ? 'soft' : ''}" data-act="${act}">${icon(ic, 15)}<span>${label}</span></button>`, dl = t => fmt.date(t);
    AX.set('#px-fl', V.seg === 'none' ? '' : h`${btn('fsrc', 'layers', V.src === 'all' ? 'Source' : V.src === 'store' ? 'Store' : 'Added by you', V.src !== 'all')}${btn('fser', 'book', V.sv == null ? 'Series' : V.sv, V.sv != null)}${btn('fmeth', 'wallet', V.meth === 'all' ? 'Method' : MLAB[V.meth], V.meth !== 'all')}
      ${btn('ffrom', 'calendar', V.from == null ? 'From' : 'From ' + dl(V.from), V.from != null)}${btn('fto', 'calendar', V.to == null ? 'To' : 'To ' + dl(V.to - DAY), V.to != null)}${btn('fsort', 'sort', SORTS[V.sort], V.sort !== 'new')}
      ${filtersOn() ? h`<button type="button" class="btn sm ghost" data-act="fclear">${icon('x', 14)} Clear</button>` : ''}`); }
  if (UI.isPhone()) { phoneTabs(T); const c = document.querySelector('#px-seg [data-v=none]'); if (c) c.classList.add('hide'); }
  AX.set('#px-ins', insights());
  drawList();
}
function drawList() {
  const D = V.D, T = V.T, el = document.getElementById('px-list'); if (!D || !el) return;
  const q = V.q.trim().toLowerCase(), can = AX.can('payments', 'manage');
  const hit = (n, m) => !q || (String(n || '') + ' ' + String(m || '')).toLowerCase().includes(q);
  const cnt = document.getElementById('px-cnt');
  const more = n => n > 0 ? h`<div class="px-more"><button class="btn sm" data-act="more">Show more (${n})</button></div>` : '';
  if (V.seg === 'none') {
    const L = T.none.filter(s => hit(s.name, s.mobile)).sort((a, b) => (a.created || 0) - (b.created || 0));
    const shown = L.slice(0, PAGE * (V.more + 1));
    if (cnt) cnt.textContent = fmt.plural(L.length, 'student');
    return AX.set(el, L.length ? h`<div class="callout info px-note">${icon('info')}<div class="sm">These students have no payment recorded yet — mostly students from before the store. ${can ? h`Tap an amount to add it. The date is the day their account was made; change it with <b>Other…</b>` : 'Ask someone with full Payments access to add them.'}</div></div>
      ${join(shown, s => h`<div class="px-un">${UI.avatar(s.name, s.id || s.mobile)}<div class="grow" style="min-width:150px"><button class="nm" data-act="open" data-sid="${s.id}">${s.name}</button><div class="xs mut">${fmt.mobile(s.mobile)}${s.created ? ' · joined ' + fmt.date(s.created) : ''}${s.status === 'blocked' ? ' · blocked' : ''}</div></div>
          ${can ? h`<div class="acts"><button class="btn sm soft" data-act="quick" data-sid="${s.id}" data-amt="250" data-busy="">₹250</button><button class="btn sm" data-act="quick" data-sid="${s.id}" data-amt="0" data-busy="">Free</button><button class="btn sm ghost" data-act="other" data-sid="${s.id}">Other…</button></div>` : ''}</div>`)}
      ${more(L.length - shown.length)}`
      : h`<div class="px-empty">${UI.empty({ icon: 'checkCircle', title: q ? 'No student matches' : 'Every student has a payment recorded', text: q ? 'Try another name or number.' : 'Nice — nothing to add here.' })}</div>`);
  }
  const F = V.F = sortRows(filt(V.L)), shown = F.slice(0, PAGE * (V.more + 1));
  if (cnt) cnt.textContent = fmt.plural(F.length, 'entry', 'entries') + (F.length ? ' · ' + fmt.inr(F.filter(x => x.seg === 'done' || x.seg === 'free').reduce((t, x) => t + x.amount, 0)) + ' collected' : '');
  // month groups (newest/oldest sort only): the heading shows that month's total over every matching entry (not only the ones shown)
  const grp = V.sort === 'new' || V.sort === 'old';
  const mk = x => { if (!x.at) return '—'; const d = new Date(x.at); return d.getFullYear() + '-' + z2(d.getMonth() + 1); };
  const MG = {}; F.forEach(x => { const k = mk(x), g = MG[k] = MG[k] || { v: 0, n: 0 }; g.n++; if (x.seg === 'done' || x.seg === 'free') g.v += x.amount; });
  const mName = k => k === '—' ? 'No date' : new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  let last = null;
  const row = x => { const k = mk(x), head = grp && k !== last; last = k; const P = pillOf(x), dim = x.seg === 'rej' || x.seg === 'unpaid';
    return h`${head ? h`<div class="px-mh"><b>${mName(k)}</b><span>${fmt.plural(MG[k].n, 'entry', 'entries')}</span><b class="num">${fmt.inr(MG[k].v)}</b></div>` : ''}<div class="px-row t-${x.k} s-${x.seg} ${x.k === 'store' ? 'click' : ''} ${x.k !== 'store' && can ? 'edit' : ''}" ${x.k === 'store' ? raw('data-act="order" data-code="' + AX.esc(x.code) + '"') : ''}>
        <span class="pav">${UI.avatar(x.name, x.sid || x.mobile, 'sm')}</span>
        <div class="who" style="min-width:0">${x.sid ? h`<button class="nm" data-act="open" data-sid="${x.sid}">${x.name}</button>` : h`<div class="nm">${x.name}</div>`}<div class="xs mut ell">${x.mobile ? fmt.mobile(x.mobile) : 'Account deleted'}<span class="px-mdt"> · ${x.at ? fmt.date(x.at) : '—'}</span></div></div>
        <div class="det">${UI.pill(P[0], P[1])}<span class="ell">${x.what}</span>${x.code ? h`<span class="mono xs mut">${x.code}</span>` : ''}${x.utr ? h`<span class="mono xs mut ell" title="UTR">UTR ${x.utr}</span>` : ''}${x.method && MLAB[x.method] ? h`<span class="xs mut">· ${MLAB[x.method]}${x.wallet && x.amount ? ' + wallet' : ''}</span>` : ''}${x.coupon ? h`<span class="pill info xs">${x.coupon} −${fmt.inr(x.off)}</span>` : ''}${x.note ? h`<span class="xs mut ell" title="${x.note}">· ${x.note}</span>` : ''}</div>
        <span class="dt">${x.at ? fmt.date(x.at) : '—'}</span>
        <span class="amt ${dim ? 'dim' : ''} ${x.amount ? '' : 'free'}">${x.amount ? fmt.inr(x.amount) : 'Free'}</span>
        <span class="ed">${x.k !== 'store' && can ? h`<button class="ibtn sm" data-act="edit" data-id="${x.id}" aria-label="Edit payment">${icon('edit', 16)}</button>` : x.k === 'store' ? h`<span class="ibtn sm" aria-hidden="true">${icon('chevR', 16)}</span>` : ''}</span></div>`; };
  AX.set(el, F.length ? h`<div class="px-row hd"><span></span><span>Student</span><span>Details</span><span>Date</span><span style="text-align:right">Amount</span><span></span></div>
      ${join(shown, row)}
      ${more(F.length - shown.length)}`
    : h`<div class="px-empty">${UI.empty({ icon: 'wallet', title: filtersOn() || V.seg !== 'all' ? 'Nothing matches these filters' : 'No payments here yet', text: filtersOn() || V.seg !== 'all' ? 'Try another status or clear the filters.' : 'Store orders and payments you add show up here.', action: filtersOn() ? h`<button class="btn sm" data-act="fclear">${icon('x', 15)} Clear filters</button>` : !filtersOn() && can ? h`<button class="btn pri sm" data-act="add">${icon('plus', 15)} Add payment</button>` : '' })}</div>`);
}

/* ---------- insights: target + forecast, funnel, order value, best weekdays, methods, top payers, follow-ups (from the ledger already loaded) ---------- */
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function insights() {
  const L = V.L, T = V.T, now = Date.now(); if (!L || !T) return '';
  const paid = L.filter(x => x.seg === 'done' && x.amount > 0), sum = l => l.reduce((t, x) => t + x.amount, 0);
  const aov = paid.length ? Math.round(sum(paid) / paid.length) : 0;
  const byP = new Map(); paid.forEach(x => { const k = x.sid || md10(x.mobile) || x.name; const g = byP.get(k) || { name: x.name, sid: x.sid, v: 0, n: 0 }; g.v += x.amount; g.n++; byP.set(k, g); });
  const P = [...byP.values()], top = P.sort((a, b) => b.v - a.v).slice(0, 5), rep = P.filter(g => g.n > 1).length;
  const st = L.filter(x => x.k === 'store'), c = k => st.filter(x => x.seg === k).length;
  const F = [['done', 'Paid', 'ok', c('done') + c('free')], ['verify', 'To verify', 'warn', c('verify')], ['unpaid', 'Not paid yet', 'info', c('unpaid')], ['rej', 'Rejected', 'bad', c('rej')]].filter(f => f[3]);
  const conv = st.length ? Math.round((c('done') + c('free')) * 100 / st.length) : null;
  const wd = Array(7).fill(0); T.R.forEach(x => { if (x.amount && x.at) wd[new Date(x.at).getDay()] += x.amount; });
  const wmax = Math.max(...wd), wbest = wmax ? wd.indexOf(wmax) : -1;
  const mm = {}; paid.forEach(x => { const k = MLAB[x.method] || 'Other'; mm[k] = (mm[k] || 0) + x.amount; });
  const M = Object.entries(mm).sort((a, b) => b[1] - a[1]), mtot = M.reduce((t, m) => t + m[1], 0);
  const d = new Date(), dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), fc = d.getDate() ? Math.round(T.month / d.getDate() * dim) : 0;
  const tgt = +AX.ls.get('cx_pay_target', 0) || 0, tp = tgt ? Math.min(100, Math.round(T.month * 100 / tgt)) : 0, onTrack = tgt && fc >= tgt;
  const fu = L.filter(x => (x.seg === 'verify' || x.seg === 'unpaid') && x.at && now - x.at > DAY).sort((a, b) => a.at - b.at);
  const can = AX.can('payments', 'manage');
  return h`<section class="px-ins" aria-label="Payment insights">
    <div class="px-i px-tg"><div class="px-ih"><span class="px-ii">${icon('target', 16)}</span><span>Monthly target</span><span class="grow"></span><button class="btn xs ghost" data-act="tgt">${tgt ? 'Change' : 'Set target'}</button></div>
      ${tgt ? h`<div class="px-iv">${fmt.inr(T.month)}<small> of ${fmt.inr(tgt)}</small></div><div class="progress px-tbar"><i style="width:${tp}%"></i></div>
        <div class="px-is"><span class="pill ${onTrack ? 'ok' : 'warn'}">${onTrack ? 'On track' : 'Behind'}</span><span>Forecast ${fmt.inr(fc)} by month end · ${tp}% done</span></div>`
      : h`<div class="px-iv">${fmt.inr(fc)}<small> forecast</small></div><div class="px-is"><span>At this pace, ${d.toLocaleDateString('en-IN', { month: 'long' })} ends at ${fmt.inr(fc)}. Set a target to track it.</span></div>`}</div>
    <div class="px-i"><div class="px-ih"><span class="px-ii">${icon('filter', 16)}</span><span>Store order funnel</span><span class="grow"></span>${conv != null ? h`<b class="px-conv">${conv}%</b>` : ''}</div>
      ${st.length ? h`<div class="px-fun">${join(F, f => h`<i class="${f[2]}" style="flex:${f[3]}" title="${f[1]}: ${f[3]}"></i>`)}</div>
        <div class="px-fl2">${join(F, f => h`<button type="button" class="px-fc" data-act="fu" data-seg="${f[0]}"><i class="${f[2]}"></i>${f[1]}<b>${f[3]}</b></button>`)}</div><div class="px-is"><span>${conv}% of ${fmt.plural(st.length, 'order')} are paid</span></div>`
      : h`<div class="px-is"><span>No store orders yet.</span></div>`}</div>
    <div class="px-i"><div class="px-ih"><span class="px-ii">${icon('rupee', 16)}</span><span>Average payment</span></div><div class="px-iv">${fmt.inr(aov)}</div>
      <div class="px-is"><span>${fmt.plural(P.length, 'paying student')} · ${fmt.plural(rep, 'repeat buyer')}</span></div></div>
    <div class="px-i"><div class="px-ih"><span class="px-ii">${icon('calendar', 16)}</span><span>Best days</span><span class="grow"></span>${wbest >= 0 ? h`<span class="xs mut">${WD[wbest]} leads</span>` : ''}</div>
      <div class="px-wd">${join(wd, (v, i) => h`<div class="${i === wbest ? 'on' : ''}" title="${WD[i]}: ${fmt.inr(v)}"><i style="--v:${wmax ? Math.max(4, Math.round(v * 100 / wmax)) : 4}"></i><span>${WD[i][0]}</span></div>`)}</div></div>
    <div class="px-i"><div class="px-ih"><span class="px-ii">${icon('wallet', 16)}</span><span>How they paid</span></div>
      ${M.length ? h`<div class="px-mt">${join(M.slice(0, 4), ([k, v]) => { const pc = mtot ? Math.round(v * 100 / mtot) : 0; return h`<div><span>${k}</span><span class="m"><i style="width:${Math.max(3, pc)}%"></i></span><b>${pc}%</b></div>`; })}</div>` : h`<div class="px-is"><span>No paid entries yet.</span></div>`}</div>
    <div class="px-i"><div class="px-ih"><span class="px-ii">${icon('trophy', 16)}</span><span>Top payers</span></div>
      ${top.length ? h`<div class="px-tp">${join(top, (g, i) => h`<button type="button" class="px-tr" ${g.sid ? raw('data-act="open" data-sid="' + AX.esc(g.sid) + '"') : raw('data-act="noop"')}><span class="px-rk">${i + 1}</span><span class="ell grow">${g.name}</span><span class="xs mut">${g.n}×</span><b>${fmt.inr(g.v)}</b></button>`)}</div>` : h`<div class="px-is"><span>No paid entries yet.</span></div>`}</div>
    ${fu.length ? h`<div class="px-i px-fu"><div class="px-ih"><span class="px-ii">${icon('bell', 16)}</span><span>Follow up · waiting over a day</span><span class="grow"></span><span class="nb">${fu.length}</span></div>
      <div class="px-tp">${join(fu.slice(0, 5), x => h`<div class="px-tr"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${x.name}</b><span class="xs mut ell" style="display:block">${x.what} · ${fmt.inr(x.amount)} · ${fmt.ago(x.at)}</span></span>
        ${UI.pill(x.seg === 'verify' ? 'To verify' : 'Not paid', x.seg === 'verify' ? 'warn' : 'info')}
        ${x.mobile && !/•/.test(x.mobile) ? h`<a class="ibtn sm" href="${AX.u.wa(x.mobile, 'Hi ' + String(x.name || '').split(' ')[0] + ', about your order ' + (x.code || '') + ' (' + x.what + '): ')}" target="_blank" rel="noopener" data-act="noop" aria-label="WhatsApp ${x.name}" title="WhatsApp">${icon('whatsapp', 16)}</a>` : ''}
        ${x.code ? h`<button class="ibtn sm" data-act="order" data-code="${x.code}" aria-label="Open order" title="Open order">${icon('chevR', 16)}</button>` : ''}</div>`)}</div>
      ${fu.length > 5 ? h`<div class="px-is"><button class="btn xs ghost" data-act="fu" data-seg="verify">See all ${icon('arrowR', 13)}</button></div>` : ''}</div>` : ''}
  </section>`;
}

async function quick(btn) {
  const D = V.D, s = D && D.students.find(x => x.id === btn.dataset.sid); if (!s) return;
  const amount = Number(btn.dataset.amt);
  await UI.busy(btn, async () => {
    const r = await AX.api.call('cbt_admin_payments', 'add', { student_id: s.id, amount, method: amount ? 'upi' : 'free', paid_on: s.created ? isoDay(s.created) : '', note: 'Added later (before the store)' });
    if (!r.ok) return UI.toast(payErr(r), { tone: 'bad' });
    UI.toast((amount ? fmt.inr(amount) : 'Free') + ' added for ' + s.name);
    changed();
  });
}
function changed() { AX.cache.drop('payments'); AX.emit('data:changed', { what: 'payments' }); }

/* ---------- CSV: exactly the list on the screen (filters, search, sort) — or every payment when called from another page ---------- */
const csvRows = L => [['Date', 'Status', 'Source', 'Name', 'Mobile', 'Order', 'Series / details', 'Method', 'Amount', 'Coupon', 'Coupon off', 'Wallet used', 'UTR', 'Paid from', 'Note'],
  ...L.map(x => [x.at ? isoDay(x.at) : '', pillOf(x)[0], x.k === 'store' ? 'Store' : x.k === 'free' ? 'Free' : 'Added', x.name, x.mobile, x.code || '', x.what, MLAB[x.method] || '', x.amount, x.coupon, x.off || '', x.wallet || '', x.utr, x.payer, x.note || ''])];
async function csv() {
  const here = V.ctx && V.ctx.alive() && document.getElementById('px-list') && V.F && V.seg !== 'none';
  if (here) { AX.u.csvDownload('payments' + (V.seg !== 'all' ? '-' + V.seg : '') + '.csv', csvRows(V.F)); UI.toast('Downloaded ' + fmt.plural(V.F.length, 'row') + ' as shown'); return; }
  const [D, ST] = await Promise.all([money(true), AX.can('store') ? AX.data.store().catch(() => null) : null]);
  if (!D.P.ok) return UI.err(D.P, 'supabase_v29_payments.sql');
  const all = ledger(D, ST); AX.u.csvDownload('payments.csv', csvRows(all)); UI.toast('Payments CSV downloaded');
}
AX.paymentsCsv = csv;

/* ---------- add / edit a payment: AX.addPayment({studentId, paymentId, onSaved}) ---------- */
AX.addPayment = async (o = {}) => {
  if (!AX.can('payments', 'manage')) return UI.toast('You can only view payments. Ask the owner for full Payments access.', { tone: 'warn' });
  const D = await money(false);
  if (!D.S.ok) return UI.err(D.S);
  if (!D.P.ok) return UI.err(D.P, 'supabase_v29_payments.sql');
  const p = o.paymentId ? D.M.list.find(x => x.id === o.paymentId) : null;
  if (o.paymentId && !p) return UI.toast('This payment was already deleted.', { tone: 'warn' });
  const all = activeSt(D.students);
  let sel = D.students.find(x => x.id === (o.studentId || (p && p.student_id))) || null;
  const on = p ? dayMs(p.paid_on) : sel && sel.created ? dayMs(isoDay(sel.created)) : dayMs(isoDay(Date.now()));
  const selHtml = s => s ? h`<div class="well row">${UI.avatar(s.name, s.id || s.mobile, 'sm')}<div class="grow"><b class="ell" style="display:block">${s.name}</b><div class="xs mut">${fmt.mobile(s.mobile)}${s.created ? ' · joined ' + fmt.date(s.created) : ''}</div></div>${!p ? h`<button type="button" class="btn xs ghost" data-act="change">Change</button>` : ''}</div>`
    : p ? h`<div class="well sm mut">${p.name || 'Deleted student'}</div>`
    : h`<div class="inp-wrap">${icon('search', 17)}<input class="inp" id="pf-q" type="search" placeholder="Type name or mobile…" autocomplete="off" aria-label="Find the student"></div><div class="px-pick" id="pf-res"></div>`;
  UI.modal({
    title: p ? 'Edit payment' : 'Add payment', sub: p ? 'Store orders cannot be edited here; this one was added by hand.' : 'For money a student paid you directly — for example before the store existed.',
    icon: h`<span class="pill gold" style="height:28px;width:28px;padding:0;justify-content:center">${icon('wallet', 15)}</span>`,
    body: h`<form id="pf" class="col gap16" autocomplete="off">
      <div class="fld"><label>Student</label><div id="pf-sel">${selHtml(sel)}</div><div class="err" data-err="student"></div></div>
      <div class="fld"><label for="f-amount">Amount ₹</label><input class="inp" id="f-amount" name="amount" type="number" min="0" step="1" inputmode="numeric" placeholder="e.g. 250" value="${p ? p.amount : ''}">
        <div class="px-quick">${join([250, 199, 299, 499], v => h`<button type="button" class="btn xs" data-act="amt" data-v="${v}">₹${v}</button>`)}<button type="button" class="btn xs" data-act="amt" data-v="0">Free (₹0)</button></div><div class="err" data-err="amount"></div></div>
      <div class="form-grid">
        ${UI.dtField({ name: 'paid_on', label: 'Date paid', value: on, time: false, clear: false, title: 'When did they pay?' })}
        ${AX.f.select({ name: 'method', label: 'How', value: p ? p.method : 'upi', options: Object.entries(PMETH).map(([value, label]) => ({ value, label })) })}
      </div>
      <div class="err" data-err="paid_on" style="margin-top:-10px"></div>
      ${AX.f.input({ name: 'note', label: 'Note (only for you)', value: p ? p.note : '', max: 300, placeholder: 'e.g. Paid in cash at the coaching' })}
    </form>`,
    foot: h`${p ? h`<button class="btn ghost danger" data-act="del">${icon('trash', 16)} Delete</button>` : ''}<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="save">${icon('check', 16)} Save</button>`,
    onOpen(el, close) {
      const f = el.querySelector('#pf'); UI.wire(f);
      const find = () => {
        const i = el.querySelector('#pf-q'), res = el.querySelector('#pf-res'); if (!i || !res) return;
        const q = i.value.trim().toLowerCase();
        const L = q.length < 2 ? [] : all.filter(s => s.mobile.includes(q.replace(/\D/g, '') || '\u0000') || String(s.name || '').toLowerCase().includes(q)).slice(0, 6);
        AX.set(res, L.length ? join(L, s => h`<button type="button" data-act="pick" data-id="${s.id}">${UI.avatar(s.name, s.id, 'sm')}<span class="grow"><b class="ell" style="display:block">${s.name}</b><span class="xs mut">${fmt.mobile(s.mobile)}</span></span><span class="xs" style="color:var(--pri);font-weight:700">Choose</span></button>`) : q.length >= 2 ? h`<div class="sm mut">No student found.</div>` : '');
      };
      el.addEventListener('input', e => { if (e.target.id === 'pf-q') find(); });
      AX.act(el, {
        change() { sel = null; AX.set(el.querySelector('#pf-sel'), selHtml(null)); setTimeout(() => { const i = el.querySelector('#pf-q'); if (i) i.focus(); }, 30); },
        pick(b) { sel = all.find(s => s.id === b.dataset.id); AX.set(el.querySelector('#pf-sel'), selHtml(sel)); AX.f.error(f, 'student', ''); if (sel && sel.created) UI.setDt(f.querySelector('.dtf'), dayMs(isoDay(sel.created))); },
        amt(b) { f.querySelector('[name=amount]').value = b.dataset.v; if (b.dataset.v === '0') f.querySelector('[name=method]').value = 'free'; else if (f.querySelector('[name=method]').value === 'free') f.querySelector('[name=method]').value = 'upi'; },
        async del() {
          const ok = await UI.confirm({ title: 'Delete this payment?', text: fmt.inr(p.amount) + ' · ' + fmt.date(dayMs(p.paid_on)) + ' · ' + (p.name || 'Student') + '. Totals update at once.', yes: 'Delete', tone: 'danger' });
          if (!ok) return;
          const r = await AX.api.call('cbt_admin_payments', 'delete', { id: p.id });
          if (!r.ok) return UI.toast(payErr(r), { tone: 'bad' });
          close(); UI.toast('Payment deleted'); changed(); if (o.onSaved) o.onSaved();
        },
        async save(btn) {
          AX.f.clearErrors(f); AX.f.error(f, 'student', ''); const ep = el.querySelector('[data-err=paid_on]'); ep.textContent = '';
          const d = AX.f.read(f);
          if (!p && !sel) { el.querySelector('[data-err=student]').textContent = 'Choose the student'; const i = el.querySelector('#pf-q'); if (i) i.focus(); return; }
          const amount = String(d.amount).trim() === '' ? NaN : Number(d.amount);
          if (!(Number.isInteger(amount) && amount >= 0 && amount <= 1000000)) return AX.f.error(f, 'amount', 'Enter the amount in whole rupees (0 for free)');
          const end = new Date(); end.setHours(23, 59, 59, 999);
          if (!d.paid_on) { ep.textContent = 'Choose the date'; return; }
          if (d.paid_on > +end) { ep.textContent = 'The date cannot be in the future'; return; }
          if (d.paid_on < new Date(2020, 0, 1).getTime()) { ep.textContent = 'The date must be after 1 Jan 2020'; return; }
          const data = { amount, paid_on: isoDay(d.paid_on), method: amount === 0 ? 'free' : d.method, note: String(d.note || '').trim() };
          await UI.busy(btn, async () => {
            const r = p ? await AX.api.call('cbt_admin_payments', 'update', Object.assign({ id: p.id }, data)) : await AX.api.call('cbt_admin_payments', 'add', Object.assign({ student_id: sel.id }, data));
            if (!r.ok) { if (r.error === 'amount') return AX.f.error(f, 'amount', payErr(r)); if (r.error === 'date') { ep.textContent = payErr(r); return; } return UI.toast(payErr(r), { tone: 'bad' }); }
            close(); UI.toast(p ? 'Payment saved' : (amount ? fmt.inr(amount) : 'Free') + ' added for ' + sel.name); changed(); if (o.onSaved) o.onSaved();
          });
        }
      });
      if (!sel && !p) setTimeout(() => { const i = el.querySelector('#pf-q'); if (i && !UI.isPhone()) i.focus(); }, 80);
    }
  });
};
})();
