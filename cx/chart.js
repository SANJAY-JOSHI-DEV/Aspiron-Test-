/* =====================================================================
   Detailed chart: UI.chart.pro({id, title, money, unit, agg, color, rows, group, height})
   rows: [{at: ms, v: number, nt: true = only the day is known, k: 'name (optional, for the "Split" view)',
          n: 'student', s: 'line below', p: [pill text, tone], code: 'order code'}] (with n: the entries are listed under the chart, with the exact time); agg: 'sum' (default) · 'avg' · 'last' (a level, e.g. storage)
   The viewer picks the time (today … custom dates), steps back and forward, the grouping (hour … month), and the view:
   line, bars, running total, busiest days and hours, split by name, table; CSV of any of them. The choice is kept per chart on this device.
   Only draws the rows it is given: it never asks the server for anything.
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const DAY = 864e5, HOUR = 36e5, CP = new Map();
const RNG = [['d', '1D', 1], ['w', '1W', 7], ['m', '1M', 30], ['q', '3M', 90], ['h', '6M', 182], ['y', '1Y', 365], ['a', 'All', 0]];
const GRP = [['hour', 'Hour'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month']];
const VIEW = [['line', 'Line', 'activity'], ['bars', 'Bars', 'bars'], ['total', 'Running total', 'chart'], ['when', 'Busiest days and hours', 'clock'], ['split', 'Split by name', 'layers'], ['table', 'Table', 'list']];
const day0 = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return +d; };
const addD = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return +d; };
const dm = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const dmy = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const hr = H => (H % 12 || 12) + (H < 12 ? ' am' : ' pm');
const iso = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

// the open period: [a, b)
function period(o, st) {
  const end = addD(day0(Date.now()), 1);
  if (st.r === 'c' && st.a && st.b) return { a: day0(st.a), b: addD(day0(st.b), 1) };
  if (st.r === 'a') { const first = o.rows.length ? o.rows.reduce((m, r) => Math.min(m, r.at), Infinity) : end - DAY; return { a: day0(first), b: end }; }
  const n = (RNG.find(x => x[0] === st.r) || RNG[2])[2], b = addD(end, -(st.o || 0) * n);
  return { a: addD(b, -n), b };
}
const days = p => Math.round((p.b - p.a) / DAY);
const okGroups = p => { const n = days(p); return GRP.filter(([g]) => g === 'hour' ? n <= 7 : g === 'day' ? n <= 366 : g === 'week' ? n >= 14 : n >= 45); };
const autoG = p => { const n = days(p); return n <= 2 ? 'hour' : n <= 45 ? 'day' : n <= 200 ? 'week' : 'month'; };
function buckets(p, g) {
  const out = []; let t = p.a;
  while (t < p.b && out.length < 400) {
    let e; const d = new Date(t);
    if (g === 'hour') e = t + HOUR; else if (g === 'day') e = addD(t, 1); else if (g === 'week') e = addD(t, 7); else e = +new Date(d.getFullYear(), d.getMonth() + 1, 1);
    e = Math.min(e, p.b);
    out.push({ a: t, b: e, label: g === 'hour' ? (days(p) > 1 ? dm(t) + ' ' : '') + hr(d.getHours()) : g === 'month' ? d.toLocaleDateString('en-IN', { month: 'short' }) + (days(p) > 300 ? ' ' + String(d.getFullYear()).slice(2) : '') : dm(t),
      full: g === 'hour' ? dm(t) + ', ' + hr(d.getHours()) + ' to ' + hr(new Date(e).getHours()) : g === 'day' ? new Date(t).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : dm(t) + ' to ' + dmy(e - 1) });
    t = e;
  }
  return out;
}
const agg = (o, L) => !L.length ? 0 : o.agg === 'avg' ? L.reduce((s, r) => s + r.v, 0) / L.length : o.agg === 'last' ? L.reduce((m, r) => r.at >= m.at ? r : m).v : L.reduce((s, r) => s + r.v, 0);
function calc(o, st) {
  const p = period(o, st), G = okGroups(p), g = st.g && G.some(x => x[0] === st.g) ? st.g : autoG(p), B = buckets(p, g), len = days(p), now = Date.now();
  const inP = o.rows.filter(r => r.at >= p.a && r.at < p.b), pa = addD(p.a, -len), prev = st.r === 'a' ? [] : o.rows.filter(r => r.at >= pa && r.at < p.a);
  // put every row in its bucket once
  const put = (L, shift) => { const X = B.map(() => []); L.forEach(r => { const t = shift ? addD(r.at, len) : r.at; let lo = 0, hi = B.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (t < B[m].a) hi = m - 1; else if (t >= B[m].b) lo = m + 1; else { X[m].push(r); break; } } }); return X; };
  const cur = put(inP), old = put(prev, true);
  let last = 0;   // a level keeps its last known value on days without a reading
  if (o.agg === 'last') { const bef = o.rows.filter(r => r.at < p.a); last = agg(o, bef); }
  const D = B.map((b, i) => { let v = agg(o, cur[i]); if (o.agg === 'last') { if (cur[i].length) last = v; else v = last; } return { a: b.a, b: b.b, label: b.label, full: b.full, value: v, n: cur[i].length, prev: agg(o, old[i]), future: b.a > now }; });
  // the running period is compared with the same part of the one before
  const cut = now < p.b ? addD(now, -len) : p.a, prevSame = prev.filter(r => r.at < cut || now >= p.b);
  const tot = agg(o, inP), was = agg(o, prevSame);
  return { p, G, g, D, inP, prev, tot, was, ch: prevSame.length && was ? Math.round((tot - was) * 100 / Math.abs(was)) : null };
}
const num = (o, v) => o.money ? fmt.inr(Math.round(v)) : fmtN(o.agg === 'avg' ? Math.round(v * 10) / 10 : v && Math.abs(v) < 10 ? Math.round(v * 10) / 10 : Math.round(v)) + (o.unit === '%' ? '%' : '');
const fmtN = v => Number.isInteger(v) ? fmt.num(v) : String(v);
const word = o => o.agg === 'avg' ? 'Average' : o.agg === 'last' ? 'Latest' : 'Total';
function hbars(o, L, max) { return h`<div class="cp-hb">${join(L, x => h`<div><span class="ell">${x.t}</span><i><u style="width:${max ? Math.max(x.v ? 2 : 0, Math.round(x.v * 100 / max)) : 0}%"></u></i><b>${num(o, x.v)}</b></div>`)}</div>`; }
function view(o, st, c) {
  const V = st.v, n = c.D.length, H = o.height || 200;
  if (!c.inP.length && o.agg !== 'last') return h`<div class="cp-no">${icon('chart', 22)}<b>Nothing in this time</b><span>Pick a longer time or go back.</span></div>`;
  if (V === 'when') {
    const W = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((t, i) => ({ t, v: agg(o, c.inP.filter(r => (new Date(r.at).getDay() + 6) % 7 === i)) }));
    const T = [0, 3, 6, 9, 12, 15, 18, 21].map(a => ({ t: hr(a) + ' to ' + hr((a + 3) % 24), v: agg(o, c.inP.filter(r => { if (r.nt) return false; const x = new Date(r.at).getHours(); return x >= a && x < a + 3; })) }));
    return h`<div class="cp-sub">Day of the week</div>${hbars(o, W, Math.max(...W.map(x => x.v)))}<div class="cp-sub">Time of day</div>${hbars(o, T, Math.max(...T.map(x => x.v)))}`;
  }
  if (V === 'split') {
    const M = new Map(); c.inP.forEach(r => { const k = r.k || 'Other'; if (!M.has(k)) M.set(k, []); M.get(k).push(r); });
    const L = [...M].map(([t, R]) => ({ t, v: agg(o, R) })).sort((x, y) => y.v - x.v); return hbars(o, L.slice(0, 20), L.length ? L[0].v : 0);
  }
  if (V === 'table') { const L = c.D.map((d, i) => Object.assign({ i }, d)).filter(d => !d.future).reverse(), Z = o.agg === 'last' ? 0 : L.filter(d => !d.n).length, mx = Math.max(1, ...L.map(d => d.value));
    return h`<div class="cp-tb">${join(L.filter(d => st.z || d.n || !Z), d => h`<button type="button" data-cp="row" data-i="${d.i}" class="${d.n ? '' : 'z'} ${st.i === d.i ? 'on' : ''}" ${d.n ? '' : raw('disabled')}><span>${days(c.p) === 1 && c.g === 'hour' ? d.full.replace(/^[^,]*, /, '') : d.full}</span><small>${d.n ? fmt.plural(d.n, 'entry', 'entries') : ''}</small><b>${num(o, d.value)}</b><i><u style="width:${d.n ? Math.max(2, Math.round(d.value * 100 / mx)) : 0}%"></u></i></button>`)}</div>${Z ? h`<button type="button" class="cp-z" data-cp="z" aria-expanded="${st.z ? 'true' : 'false'}">${st.z ? 'Hide' : 'Show'} ${Z} empty ${Z === 1 ? c.g : c.g + 's'}${icon(st.z ? 'chevU' : 'chevD', 13)}</button>` : ''}`; }
  if (V === 'bars') return UI.chart.bars(c.D.map(d => ({ label: d.label, value: Math.round(d.value), title: d.full + ': ' + num(o, d.value) })), { money: o.money, height: H, foot: false, tip: false, pick: true, act: '_cp', sel: st.i == null ? -1 : st.i, label: o.title });
  let D = c.D.filter(d => !d.future); if (!D.length) D = c.D.slice(0, 1);
  if (V === 'total') { let s = 0, q = 0; D = D.map(d => Object.assign({}, d, { value: (s += d.value), prev: (q += d.prev) })); }
  const S = [{ name: 'This period', data: D, color: o.color }]; if (st.cmp && c.prev.length) S.push({ name: 'Period before', data: D.map(d => ({ label: d.label, value: d.prev })), color: 'var(--faint)', dash: true });
  return UI.chart.line(S, { money: o.money, height: H, label: o.title, tip: false, compact: UI.isPhone() });
}
// the entries of the open period, or of the point that is picked: newest first, with the second
const when = r => r.nt ? dmy(r.at) : dmy(r.at) + ', ' + new Date(r.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
function entries(x) {
  const { o, st, c } = x; if (!o.rows.some(r => r.n)) return '';
  const b = st.i == null ? null : c.D[st.i], L = (b ? c.inP.filter(r => r.at >= b.a && r.at < b.b) : c.inP).slice().sort((p, q) => q.at - p.at), m = st.m || 30;
  return h`<div class="cp-lh"><b>${b ? b.full : 'All in this time'}</b><span>${fmt.plural(L.length, 'entry', 'entries')}</span>${b ? h`<button type="button" class="btn xs ghost" data-cp="clr">${icon('x', 13)} Show all</button>` : ''}</div>
    ${L.length ? h`<div class="cp-le">${join(L.slice(0, m), r => h`<button type="button" ${r.code ? raw('data-cp="open" data-code="' + AX.esc(r.code) + '"') : raw('disabled')}><span class="av" data-t="${(r.n || "S").charCodeAt(0) % 4}" aria-hidden="true">${(r.n || "S").trim().slice(0, 1).toUpperCase()}</span><span class="g"><b>${r.n || 'Student'}</b><small>${r.s || r.k || ''}</small><small class="w">${days(c.p) === 1 && !r.nt ? when(r).slice(dmy(r.at).length + 2) : when(r)}${r.code ? ' · ' + r.code : ''}</small></span><span class="e"><b>${num({ money: o.list || o.money }, o.list ? r.a : r.v)}</b>${r.p ? UI.pill(r.p[0], r.p[1]) : ''}</span></button>`)}</div>` : h`<p class="sm mut">Nothing here.</p>`}
    ${L.length > m ? h`<button type="button" class="btn block" data-cp="more" style="margin-top:10px">Show more (${fmt.num(L.length - m)})</button>` : ''}`;
}
function html(x) {
  const { o, st } = x, c = x.c = calc(o, st), noSplit = !o.rows.some(r => r.k), i = st.i != null && c.D[st.i] ? st.i : null, d = i == null ? null : c.D[i];
  const V = VIEW.filter(v => !(v[0] === 'split' && noSplit) && !(v[0] === 'total' && o.agg && o.agg !== 'sum') && !(v[0] === 'when' && o.agg === 'last')); if (!V.some(v => v[0] === st.v)) st.v = 'line';
  const step = !['a', 'c'].includes(st.r), chart = ['line', 'bars', 'total'].includes(st.v);
  const cv = V.find(v => v[0] === st.v) || V[0], sub = !chart && c.inP.length;   // table, busiest and split: the bars stay on top, the rows come below
  return h`<div class="cp-c">${o.title ? h`<div class="cp-t">${o.title}</div>` : ''}
      <div class="cp-a"><div class="cp-v"><b>${!d && !c.inP.length && o.agg === 'avg' ? '—' : num(o, d ? d.value : c.tot)}</b>${d && st.cmp && c.prev.length ? h`<span>before ${num(o, d.prev)}</span>` : ''}</div>
        <div class="cp-x"><button type="button" data-cp="view" aria-label="View: ${cv[1]}">${icon(cv[2], 15)}${{ total: 'Total', when: 'Busiest', split: 'Split' }[cv[0]] || cv[1]}${icon('chevD', 13)}</button><button type="button" data-cp="grp" aria-label="Group by">${(GRP.find(q => q[0] === c.g) || GRP[1])[1]}${icon('chevD', 13)}</button></div></div>
      <div class="cp-n"><div class="grow"><span class="cp-w">${d ? d.full : (days(c.p) === 1 ? dmy(c.p.a) : (new Date(c.p.a).getFullYear() === new Date(c.p.b - 1).getFullYear() ? dm : dmy)(c.p.a) + ' to ' + dmy(c.p.b - 1))}</span><span class="cp-q">${o.agg === 'last' ? '' : fmt.plural(d ? d.n : c.inP.length, 'entry', 'entries')}</span></div>${step ? h`<button type="button" class="ibtn sm" data-cp="back" aria-label="Earlier">${icon('chevL', 18)}</button><button type="button" class="ibtn sm" data-cp="next" aria-label="Later" ${st.o ? '' : raw('disabled')}>${icon('chevR', 18)}</button>` : ''}</div>
      <div class="cp-b" ${chart ? raw('data-scrub') : ''}>${view(o, chart ? st : Object.assign({}, st, { v: 'bars' }), c)}</div>
      <div class="cp-r" role="group" aria-label="Time">${join(RNG, ([k, t]) => h`<button type="button" data-cp="r" data-v="${k}" class="${st.r === k ? 'on' : ''}">${t}</button>`)}<button type="button" data-cp="r" data-v="c" class="${st.r === 'c' ? 'on' : ''}" aria-label="Choose dates">${icon('calendar', 15)}</button></div>
      ${st.r === 'c' ? h`<div class="cp-d"><label>From<input type="date" class="inp" data-cpd="a" value="${iso(c.p.a)}" max="${iso(Date.now())}"></label><label>To<input type="date" class="inp" data-cpd="b" value="${iso(c.p.b - 1)}" max="${iso(Date.now())}"></label></div>` : ''}</div>
    ${sub ? h`<div class="cp-g">${view(o, st, c)}</div>` : ''}
    <div class="cp-l">${entries(x)}</div>`;
}
UI.chart.pro = o => {
  const id = 'cp' + AX.u.uid(), key = 'cx_cp_' + (o.id || 'x'), sv = AX.ls.get(key, null) || {};
  o = Object.assign({}, o, { rows: (o.rows || []).filter(r => r && r.at > 0).map(r => ({ at: +r.at, v: +r.v || 0, k: r.k, nt: !!r.nt, n: r.n, s: r.s, p: r.p, a: +r.a || 0, code: r.code })) });
  [...CP].forEach(([k, x]) => { if (Date.now() - x.t > 60000 && !document.getElementById(k)) CP.delete(k); });
  const st = { r: o.range || (RNG.some(x => x[0] === sv.r) ? sv.r : 'm'), g: o.range ? null : sv.g || null, v: sv.v || 'line', cmp: !!sv.cmp, o: 0, i: null };
  const x = { o, st, key, t: Date.now() }; CP.set(id, x);
  return h`<div class="cp" id="${id}">${html(x)}</div>`;
};
const csv = x => { const L = [['Period', word(x.o), 'Entries']].concat(x.c.D.filter(d => !d.future).map(d => [d.full, Math.round(d.value * 100) / 100, d.n])), u = URL.createObjectURL(new Blob(['\ufeff' + L.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n')], { type: 'text/csv' })), l = document.createElement('a'); l.href = u; l.download = (x.o.id || 'chart') + '.csv'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
const get = t => { const el = t.closest && t.closest('.cp'); return el && CP.has(el.id) ? [el, CP.get(el.id)] : null; };
const draw = (el, x) => { const { r, g, v, cmp } = x.st; AX.ls.set(x.key, { r: r === 'c' ? 'm' : r, g, v, cmp }); AX.set(el, html(x)); };
document.addEventListener('click', e => {
  const q = get(e.target); if (!q) return; const [el, x] = q, st = x.st, b = e.target.closest('[data-cp]');
  const pt = e.target.closest('.bc'); if (pt) { e.stopPropagation(); const i = [...pt.parentElement.querySelectorAll('.bc')].indexOf(pt); st.i = st.i === i ? null : i; st.m = 0; return draw(el, x); }
  if (!b) return; e.stopPropagation(); const a = b.dataset.cp;
  if (a === 'open') return void AX.openOrder(b.dataset.code);
  if (a === 'more') { st.m = (st.m || 30) + 50; return AX.set(el.querySelector('.cp-l'), entries(x)); }
  st.m = 0; if (a === 'clr') { st.i = null; return draw(el, x); }
  if (a === 'r') { if (b.dataset.v === 'c') { const p = period(x.o, st); st.a = p.a; st.b = Math.min(p.b - 1, Date.now()); } st.r = b.dataset.v; st.o = 0; st.i = null; st.g = null; }
  else if (a === 'back') { st.o = (st.o || 0) + 1; st.i = null; } else if (a === 'next') { st.o = Math.max(0, (st.o || 0) - 1); st.i = null; }
  else if (a === 'row') { st.i = st.i === +b.dataset.i ? null : +b.dataset.i; draw(el, x); if (st.i != null) el.querySelector('.cp-l').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); return; }
  else if (a === 'z') st.z = !st.z;
  else if (a === 'grp') return UI.menu(b, x.c.G.map(([k, t]) => ({ label: 'By ' + t.toLowerCase(), icon: x.c.g === k ? 'check' : 'calendar', fn: () => { st.g = k; st.i = null; draw(el, x); } })));
  else if (a === 'view') return UI.menu(b, VIEW.filter(v => !(v[0] === 'split' && !x.o.rows.some(r => r.k)) && !(v[0] === 'total' && x.o.agg && x.o.agg !== 'sum') && !(v[0] === 'when' && x.o.agg === 'last')).map(([k, t, ic]) => ({ label: t, icon: st.v === k ? 'check' : ic, fn: () => { st.v = k; st.i = null; draw(el, x); } })).concat(['line', 'total'].includes(st.v) && x.c.prev.length ? [{ label: st.cmp ? 'Stop comparing' : 'Compare with the period before', icon: 'refresh', fn: () => { st.cmp = !st.cmp; draw(el, x); } }] : []));
  draw(el, x);
}, true);
document.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.cpd; if (!k) return; const q = get(e.target); if (!q || !e.target.value) return; const st = q[1].st, t = +new Date(e.target.value + 'T00:00'); if (!t) return; st[k] = t; if (st.a > st.b) st[k === 'a' ? 'b' : 'a'] = t; st.i = null; draw(...q); });
// slide a finger along a line: the numbers on top follow it
function scrub(e) {
  const box = e.target.closest && e.target.closest('.cp-b[data-scrub]'); if (!box) return; const svg = box.querySelector('svg.lchart'); if (!svg) return;
  const q = get(box), P = [...svg.querySelectorAll('.pt')]; if (!q || !P.length) return;
  let i = 0, bd = Infinity; P.forEach((p, j) => { const r = p.querySelector('.cross').getBoundingClientRect(), d = Math.abs(r.left - e.clientX); if (d < bd) { bd = d; i = j; } });
  P.forEach((p, j) => p.classList.toggle('at', j === i)); const [el, x] = q, d = x.c.D[i]; if (!d) return;
  let v = d.value; if (x.st.v === 'total') v = x.c.D.slice(0, i + 1).reduce((s, y) => s + y.value, 0);
  el.querySelector('.cp-v').innerHTML = AX.html(h`<b>${num(x.o, v)}</b>${x.st.cmp && x.c.prev.length ? h`<span>before ${num(x.o, x.st.v === 'total' ? x.c.D.slice(0, i + 1).reduce((s, y) => s + y.prev, 0) : d.prev)}</span>` : ''}`);
  el.querySelector('.cp-w').textContent = d.full; el.querySelector('.cp-q').textContent = x.o.agg === 'last' ? '' : fmt.plural(d.n, 'entry', 'entries');
}
// the finger is lifted: the list below shows the entries of that point
document.addEventListener('pointerup', e => {
  const box = e.target.closest && e.target.closest('.cp-b[data-scrub]'); if (!box || !box.querySelector('svg.lchart')) return; const q = get(box); if (!q) return;
  const [el, x] = q, i = [...box.querySelectorAll('.pt')].findIndex(p => p.classList.contains('at')); if (i < 0) return;
  x.st.i = i; x.st.m = 0; AX.set(el.querySelector('.cp-l'), entries(x));
}, { passive: true });
document.addEventListener('pointerdown', scrub, { passive: true }); document.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons) scrub(e); }, { passive: true });

/* The full-screen page of a money / order tile: AX.sheets[key] = () => ({title, foot: 'button text', go: fn, body}) and data-sheet="key" on the tile. */
AX.openSheet = k => { const S = AX.sheets[k] && AX.sheets[k](); if (!S) return false;
  UI.modal({ title: S.title, size: 'full', sheet: false, body: h`<div class="cp-full">${S.body}</div>`, foot: S.go ? h`<button class="btn pri block" id="cp-go">${S.foot}</button>` : null,
    onOpen(el, close) { const x = el.querySelector('.m-h [data-close]'); if (x) { AX.set(x, icon('arrowL', 21)); x.setAttribute('aria-label', 'Back'); x.classList.add('cp-bk'); x.parentElement.prepend(x);
        const d = document.createElement('button'); d.type = 'button'; d.className = 'cp-csv'; d.setAttribute('aria-label', 'Download CSV'); AX.set(d, h`${icon('download', 16)}CSV`); d.onclick = () => csv(CP.get(el.querySelector('.cp').id)); x.parentElement.append(d); }
      const g = el.querySelector('#cp-go'); if (g) g.onclick = () => { close(); S.go(); }; } }); return true; };
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-sheet]'); if (b && AX.openSheet(b.dataset.sheet)) { e.preventDefault(); e.stopPropagation(); } }, true);

AX.css('chart-pro', `
[data-sheet]{cursor:pointer}
.ov:has(>.modal.full){padding:0!important}.ov .modal.full,.ov:not(.sheetable) .modal.full{width:100%;max-width:none;height:100vh;height:100dvh;max-height:none;border:0;border-radius:0;background:linear-gradient(165deg,color-mix(in srgb,var(--p-lav) 60%,#fff),#fbf6fc 42%,color-mix(in srgb,var(--p-grn) 45%,#fff))}
html[data-theme="dark"] .ov .modal.full{background:linear-gradient(165deg,var(--p-lav),transparent 45%,var(--p-grn)),var(--solid)}
.modal.full>.m-h{padding-top:max(16px,env(safe-area-inset-top))}.modal.full>.m-h,.modal.full>.m-f,.modal.full .cp-full{width:100%;max-width:900px;margin-left:auto;margin-right:auto}.modal.full>.m-h,.modal.full>.m-f{background:transparent}@media (min-width:948px){.modal.full>.m-h{padding-left:0;padding-right:0}.modal.full>.m-f{padding-left:0;padding-right:0}}.modal.full>.m-f{padding-bottom:calc(12px + env(safe-area-inset-bottom))}
.cp-lh{display:flex;align-items:center;gap:8px;margin:20px 0 8px;font-size:13px}.cp-lh b{font-size:15px;font-weight:600}.cp-lh span{color:var(--mut)}.cp-lh .btn{margin-left:auto}
.cp-le{border-radius:16px;overflow:hidden;background:var(--solid)}.cp-le button{display:flex;align-items:center;gap:10px;width:100%;padding:11px 13px;border:0;border-top:1px solid var(--line);background:none;color:var(--tx);font:inherit;text-align:left}.cp-le button:first-child{border-top:0}
.cp-le .g{flex:1;min-width:0}.cp-le .g b{display:block;font-size:14.5px;font-weight:600}.cp-le small{display:block;font-size:12.5px;color:var(--tx-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cp-le .w{color:var(--mut)}.cp-le .e{display:grid;justify-items:end;gap:4px;flex:none}.cp-le .e b{font-weight:600;font-variant-numeric:tabular-nums}
.cp{min-width:0}.cp-t{font-size:15px;font-weight:600;margin-bottom:2px}
.cp-v{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 9px;min-height:36px}.cp-v b{font-size:29px;font-weight:600;letter-spacing:-.035em;line-height:1.2;font-variant-numeric:tabular-nums lining-nums}.cp-v span,.cp-w{font-size:12.5px;color:var(--mut)}
.cp-r{display:flex;gap:2px;padding:4px;margin-bottom:12px;border-radius:99px;background:color-mix(in srgb,var(--tx) 6%,transparent)}.cp-r button{flex:1;min-width:0;height:36px;padding:0;border:0;border-radius:99px;background:none;color:var(--tx-2);font:550 12.5px var(--font);display:grid;place-items:center;transition:background-color .18s var(--ease),color .18s var(--ease)}.cp-r button.on{background:var(--ink);color:var(--on-ink)}
.cp-d{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}.cp-d label{font-size:12px;color:var(--mut)}.cp-d .inp{margin-top:4px;width:100%}
.cp-b{min-height:150px}.cp-b[data-scrub]{touch-action:pan-y}.cp .pt.at .cross{opacity:1;stroke:var(--tx-2)}.cp .pt.at circle{r:5}
.modal.full>.m-h{align-items:center;gap:8px;padding-left:10px}.m-h .ibtn.cp-bk{margin:0;width:44px;height:44px;flex:none}
.cp-x{display:flex;gap:6px;flex:none}
.cp-z{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:44px;border:0;border-top:1px solid var(--line);background:none;color:var(--tx-2);font:550 13px var(--font)}
.cp-x button{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 13px;border:1px solid var(--line-2);border-radius:99px;background:var(--mglass);color:var(--tx);font:550 13px var(--font)}.cp-x button.on{background:var(--ink);color:var(--on-ink);border-color:var(--ink)}
.cp-sub{font-size:13px;font-weight:600;margin:4px 0 8px}.cp-hb+.cp-sub{margin-top:16px}.cp-hb>div{display:grid;grid-template-columns:minmax(74px,34%) 1fr auto;align-items:center;gap:10px;min-height:30px;font-size:12.5px}.cp-hb i{height:9px;border-radius:9px;background:color-mix(in srgb,var(--tx) 7%,transparent);overflow:hidden}.cp-hb u{display:block;height:100%;border-radius:9px;background:var(--pri)}.cp-hb b{font-weight:600;font-variant-numeric:tabular-nums}
.cp-tb button{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:0 12px;width:100%;padding:11px 0 12px;border:0;border-top:1px solid var(--line);background:none;color:var(--tx);font:inherit;font-size:14px;text-align:left}.cp-tb button:first-child{border-top:0}.cp-tb small{font-size:12px;color:var(--mut)}.cp-tb b{min-width:58px;text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
.cp-tb i{grid-column:1/-1;height:5px;margin-top:8px;border-radius:5px;background:color-mix(in srgb,var(--tx) 6%,transparent);overflow:hidden}.cp-tb u{display:block;height:100%;border-radius:5px;background:var(--pri)}.cp-tb .z{color:var(--mut)}.cp-tb .z i{display:none}.cp-tb .on span{font-weight:650}
.cp-c,.cp-g{padding:14px;border-radius:22px;background:var(--solid);box-shadow:0 1px 2px rgba(20,16,50,.04),0 8px 24px -14px rgba(20,16,50,.18)}.cp-g{margin-top:12px;padding-top:6px}
.cp-a{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 10px}.cp-c .cp-v b{font-size:34px}.cp-n{display:flex;align-items:center;margin:0 -8px 6px 0}.cp-n .ibtn{width:44px;height:40px;flex:none}.cp-n .ibtn[disabled]{opacity:.3}.cp-n .cp-w{font-size:13px;color:var(--tx-2)}.cp-q{font-size:13px;color:var(--mut)}.cp-q:not(:empty)::before{content:"·";margin:0 6px}.cp-c .cp-r{margin:12px 0 0}.cp-d{margin-top:12px;margin-bottom:0}
.cp-csv{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 14px;border:1px solid var(--line-2);border-radius:99px;background:var(--solid);color:var(--tx);font:600 13px var(--font)}
.cp-le .av{display:grid;place-items:center;flex:none;width:38px;height:38px;border-radius:50%;font-size:15px;font-weight:650;color:var(--tx);background:var(--p-lav)}.cp-le .av[data-t="1"]{background:var(--p-grn)}.cp-le .av[data-t="2"]{background:var(--ok-soft)}.cp-le .av[data-t="3"]{background:color-mix(in srgb,var(--pri) 16%,transparent)}
.cp-no{display:grid;place-items:center;align-content:center;gap:5px;min-height:170px;color:var(--mut);font-size:13px}.cp-no b{color:var(--tx)}
@media (prefers-reduced-motion:reduce){.cp-r button{transition:none}}
`);
})();
