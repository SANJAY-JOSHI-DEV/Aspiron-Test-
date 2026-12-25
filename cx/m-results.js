/* =====================================================================
   Results & analytics: every result (search, test / date filters, sort, 🚩 cheating, delete, CSV),
   per-test performance, Insights (activity, score bands, toppers, who needs a push, student look-up)
   and one test's analytics (AX.openAnalytics(testId) → wide drawer; full page at #/results/test/<id>).
   Server: cbt_admin results / result_delete / students (v30), cbt_admin2 analytics. Cheating via AX.integrity.
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const DAY = 864e5;
const canDel = () => AX.can('results', 'manage');
const seeFlags = () => !!AX.integrity && AX.can('integrity');
const canFlag = () => !!AX.integrity && AX.can('integrity', 'manage');
const canQ = () => AX.can('content', 'manage');
// percent of one result: max ? round(score*100/max) : 0 (Insights do not clamp; the Results table clamps at 0)
const pctOf = x => x.max ? Math.round(x.score * 100 / x.max) : 0;
const pctRow = x => Math.max(0, pctOf(x));
const tone = p => p >= 60 ? 'ok' : p >= 35 ? 'warn' : 'bad';
const first = n => String(n || '').trim().split(/\s+/)[0] || '';
const mins = s => Math.round((Number(s) || 0) / 60);
const fsec = t => { t = Math.round(t || 0); return t < 60 ? t + 's' : Math.floor(t / 60) + 'm ' + String(t % 60).padStart(2, '0') + 's'; };
const dayK = t => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const avgOf = a => a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) : null;
const siteUrl = () => location.href.replace(/[#?].*$/, '').replace(/[^/]*\.html$/, '');
const stuLink = () => /^https:\/\//.test(AX.cfg.SHORT_URL || '') ? AX.cfg.SHORT_URL : siteUrl();
// CSV exactly like the old panel: every cell quoted, formula guard except plain numbers, BOM, "\n" line ends
const cq = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
const dl = (name, rows) => AX.u.download(name, '﻿' + rows.map(r => typeof r === 'string' ? r : r.map(cq).join(',')).join('\n'), 'text/csv;charset=utf-8');
const waBtn = (m, text, label) => h`<a class="btn sm soft rs-wa" data-act="wa" href="${AX.u.wa(m, text)}" target="_blank" rel="noopener" title="WhatsApp" aria-label="WhatsApp">${icon('whatsapp', 15)}${label ? h`<span>${label}</span>` : ''}</a>`;
const pctTag = p => h`<span class="rs-pct ${tone(p)}">${p}%</span>`;

/* ---------- shared data ---------- */
const S = {
  cat: null, show: 100,
  f: { q: '', t: '', range: 'all', from: null, to: null, sort: 'new' },
  tt: { q: '', range: 'all', sort: 'n' },
  ins: { range: 30, att: 'weak', q: '' }
};
async function base(force) {
  const [r, c] = await Promise.all([AX.data.results(force), AX.data.catalog()]);
  if (c && c.ok) S.cat = c;
  return r;
}
const catTests = () => (S.cat && S.cat.tests) || [];
const catTest = id => id ? catTests().find(t => t.id === id) || null : null;
const seriesTitle = t => { const s = t && ((S.cat && S.cat.series) || []).find(x => x.id === t.series_id); return s ? s.title : ''; };
const tkey = x => x.test_id || 't:' + (x.title || '');
// the result's test id: from the row, else the only test with this title
const tidOf = x => { if (x.test_id) return x.test_id; const l = catTests().filter(t => t.title === x.title); return l.length === 1 ? l[0].id : null; };
const isFlagged = x => { if (!seeFlags()) return false; const t = tidOf(x); return !!t && AX.integrity.isFlagged(x.mobile, t); };
const flagLoad = () => seeFlags() ? AX.integrity.load().catch(() => null) : Promise.resolve(null);

/* ---------- student profile (used when the Students module has no AX.openStudent) ---------- */
function people(rs) {
  const by = {};
  rs.forEach(x => { (by[x.mobile] = by[x.mobile] || { mobile: x.mobile, name: x.student, list: [] }).list.push(x); });
  return Object.values(by).map(o => {
    const ps = o.list.map(pctOf); o.n = ps.length; o.avg = avgOf(ps); o.best = Math.max(...ps); o.last = Math.max(...o.list.map(x => x.at));
    const srt = [...o.list].sort((a, b) => a.at - b.at); o.trend = srt.length > 1 ? pctOf(srt[srt.length - 1]) - pctOf(srt[0]) : 0; o.now = pctOf(srt[srt.length - 1]);
    return o;
  });
}
function trendSvg(ps) {
  const w = 280, hh = 70, n = ps.length; if (n < 2) return '';
  const pts = ps.map((v, i) => [i * w / (n - 1), hh - 6 - Math.max(0, Math.min(100, v)) / 100 * (hh - 12)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  return raw(`<svg class="chart rs-trend" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="none" role="img" aria-label="Score trend"><path d="${d} L${w} ${hh} L0 ${hh}Z" fill="var(--pri-soft)"/><path d="${d}" fill="none" stroke="var(--pri)" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`);
}
async function profile(mobile) {
  const m = UI.modal({ title: 'Student', size: 'wide', body: UI.skeleton(5) });
  const [st, rr] = await Promise.all([AX.data.students(), AX.data.results()]);
  if (!m.el.isConnected) return;
  const all = (rr.ok && rr.results) || [];
  const s = ((st.ok && st.students) || []).find(x => String(x.mobile) === String(mobile)) || { name: (all.find(x => String(x.mobile) === String(mobile)) || {}).student || 'Student', mobile };
  const L = all.filter(x => String(x.mobile) === String(mobile)).sort((a, b) => a.at - b.at), ps = L.map(pctOf);
  const avg = avgOf(ps), rank = avg == null ? null : people(all).filter(p => p.avg > avg).length + 1;
  const h2 = m.el.querySelector('.m-h h2'); if (h2) h2.textContent = s.name || 'Student';
  const status = s.status === 'blocked' ? UI.pill('Blocked', 'bad') : s.status === 'pending' ? UI.pill('Pending approval', 'warn') : UI.pill('Active', 'ok');
  m.set(h`<div class="row wrap gap6 sm mut"><span class="mono">${fmt.mobile(s.mobile)}</span>${status}<span>seen ${s.last_seen ? fmt.ago(s.last_seen) : 'never'}</span>${s.devices != null ? h`<span>· ${s.devices}/${s.max_devices} devices</span>` : ''}</div>
    <div class="rs-mini mt16">${join([['Tests', L.length], ['Average', avg == null ? '–' : avg + '%'], ['Best', ps.length ? Math.max(...ps) + '%' : '–'], ['Rank', rank ? '#' + rank : '–']], x => h`<div><b>${x[1]}</b><span>${x[0]}</span></div>`)}</div>
    ${ps.length > 1 ? h`<div class="section-t" style="margin-top:18px">Score trend</div><div class="well" style="padding:10px 12px">${trendSvg(ps)}</div>` : ''}
    <div class="section-t" style="margin-top:18px">Tests · ${L.length}</div>
    <div class="card pad0 list rs-plist">${L.length ? join([...L].reverse(), x => h`<div class="li"><div class="grow"><div class="t ell">${x.title}</div><div class="s">${new Date(x.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ✓${x.correct} ✗${x.wrong} · ${mins(x.used)} min${x.late ? ' · late' : ''}</div></div>${pctTag(pctOf(x))}</div>`) : UI.empty({ icon: 'fileText', title: 'No tests yet' })}</div>`);
  m.foot(h`<a class="btn soft" href="${AX.u.wa(s.mobile, 'Hi ' + first(s.name) + ', ')}" target="_blank" rel="noopener">${icon('whatsapp', 16)} WhatsApp</a><a class="btn ghost" href="${AX.u.tel(s.mobile)}">${icon('phone', 16)} Call</a><span class="sp"></span><button class="btn ghost" data-close>Close</button>`);
}
const openStu = (mobile) => { if (AX.openStudent) AX.openStudent(String(mobile)); else profile(mobile); };

/* ---------- Results tab ---------- */
const RANGES = [['all', 'Any date'], ['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['custom', 'Custom dates…']];
const SORTS = [['new', 'Newest first'], ['old', 'Oldest first'], ['hi', 'Highest score'], ['lo', 'Lowest score'], ['name', 'Name A–Z'], ['fast', 'Fastest']];
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
function bounds(f) {
  const now = Date.now();
  if (f.range === 'today') return [startOfDay(now), null];
  if (/^\d+$/.test(f.range)) return [now - Number(f.range) * DAY, null];
  if (f.range === 'custom') return [f.from ? startOfDay(f.from) : null, f.to ? startOfDay(f.to) + DAY : null];
  return [null, null];
}
function filtered(rs) {
  const f = S.f, q = f.q.trim().toLowerCase(), [a, b] = bounds(f);
  const L = rs.filter(x => (!q || String(x.student || '').toLowerCase().includes(q) || String(x.mobile || '').includes(q))
    && (!f.t || tkey(x) === f.t) && (a == null || x.at >= a) && (b == null || x.at < b));
  const by = { new: (x, y) => y.at - x.at, old: (x, y) => x.at - y.at, hi: (x, y) => pctOf(y) - pctOf(x) || y.at - x.at, lo: (x, y) => pctOf(x) - pctOf(y) || y.at - x.at,
    name: (x, y) => String(x.student || '').localeCompare(String(y.student || '')) || y.at - x.at, fast: (x, y) => (x.used || 0) - (y.used || 0) };
  return L.sort(by[f.sort] || by.new);
}
function testOptions(rs) {
  const m = new Map();
  rs.forEach(x => { const k = tkey(x); const o = m.get(k); if (o) o.n++; else { const t = catTest(x.test_id); m.set(k, { k, title: t ? t.title : x.title || 'Test', ser: seriesTitle(t), n: 1 }); } });
  const L = [...m.values()].sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true }));
  const dup = new Set(L.filter((o, i) => L.some((p, j) => j !== i && p.title === o.title)).map(o => o.title));
  L.forEach(o => { o.label = o.title + (dup.has(o.title) && o.ser ? ' · ' + o.ser : '') + ' (' + o.n + ')'; });
  return L;
}
function csvResults(L) {
  dl('results.csv', [['Name', 'Mobile', 'Test', 'Score', 'Max', 'Correct', 'Wrong', 'Skipped', 'Time(sec)', 'Late', 'Date'],
    ...L.map(x => [x.student, x.mobile, x.title, x.score, x.max, x.correct, x.wrong, x.skipped, x.used, x.late ? 'yes' : '', new Date(x.at).toLocaleString('en-IN')])]);
}
async function tabAll(ctx) {
  AX.set(ctx.el, h`${UI.skeleton(1)}<div class="mt12">${UI.skeleton(8)}</div>`);
  const [r] = await Promise.all([base(), flagLoad()]);
  if (!ctx.alive()) return;
  if (!r.ok) { AX.set(ctx.el, UI.errorBox(r)); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
  const rs = r.results || [];
  const opts = testOptions(rs);
  if (S.f.t && !opts.some(o => o.k === S.f.t)) { const t = catTest(S.f.t); opts.unshift({ k: S.f.t, label: (t ? t.title : 'Selected test') + ' (0)' }); }
  const rangeLabel = k => k === 'custom' && S.f.range === 'custom' && (S.f.from || S.f.to) ? (S.f.from ? fmt.date(S.f.from) : 'Start') + ' – ' + (S.f.to ? fmt.date(S.f.to) : 'today') : RANGES.find(x => x[0] === k)[1];
  const sel = (act, list, cur, lbl, cls) => h`<select class="inp sm ${cls || ''}" data-act="${act}" aria-label="${lbl}">${join(list, ([v, l]) => h`<option value="${v}" ${v === cur ? raw('selected') : ''}>${l}</option>`)}</select>`;
  AX.set(ctx.el, h`<div class="rs-tools">
      <div class="inp-wrap search rs-q">${icon('search', 16)}<input class="inp sm" data-act="q" type="search" placeholder="Search student or mobile" value="${S.f.q}" aria-label="Search student or mobile" autocomplete="off"></div>
      ${sel('t', [['', 'All tests'], ...opts.map(o => [o.k, o.label])], S.f.t, 'Test', 'rs-t')}
      ${sel('range', RANGES.map(([k]) => [k, rangeLabel(k)]), S.f.range, 'Date')}
      ${sel('sort', SORTS, S.f.sort, 'Sort')}
      <button type="button" class="btn sm ${hideMob() ? 'pri' : 'ghost'}" data-act="hidemob" title="Hide mobile numbers (for screenshots)">${icon('eye', 15)} ${hideMob() ? 'Mobile hidden' : 'Hide mobile'}</button>
    </div><div id="rs-sum" class="mt12"></div><div id="rs-list" class="mt12 ${hideMob() ? 'rs-hidemob' : ''}"></div>`);
  const draw = () => {
    if (!ctx.alive()) return;
    const L = filtered(rs), any = S.f.q || S.f.t || S.f.range !== 'all';
    const ps = L.map(pctRow), stu = new Set(L.map(x => x.mobile)).size, late = L.filter(x => x.late).length, fl = seeFlags() ? L.filter(isFlagged).length : 0;
    AX.set('#rs-sum', rs.length ? h`<div class="rs-sum glass">${join([[fmt.num(L.length), L.length === rs.length ? 'Results' : 'of ' + fmt.num(rs.length) + ' results'], [fmt.num(stu), 'Students'], [ps.length ? avgOf(ps) + '%' : '–', 'Average score'], [fmt.num(late), 'Submitted late' + (fl ? ' · ' + fl + ' 🚩' : '')]], x => h`<div><b>${x[0]}</b><span>${x[1]}</span></div>`)}</div>
      ${any ? h`<div class="row mt8 xs mut"><span>Filtered view — the CSV exports these ${fmt.plural(L.length, 'row')}.</span><button class="btn xs ghost" data-act="clear">${icon('x', 12)} Clear filters</button></div>` : rs.length >= 3000 ? h`<div class="xs mut mt8">The server sends the newest 3,000 results.</div>` : ''}` : '');
    if (!rs.length) return AX.set('#rs-list', h`<div class="card">${UI.empty({ icon: 'fileText', title: 'No results yet', text: 'Results show here as soon as students submit a test.' })}</div>`);
    if (!L.length) return AX.set('#rs-list', h`<div class="card">${UI.empty({ icon: 'search', title: 'No results match', text: 'Try another name, test or date.', action: h`<button class="btn sm" data-act="clear">Clear filters</button>` })}</div>`);
    const V = L.slice(0, S.show), del = canDel(), flg = canFlag();
    const acts = (x, fl) => h`<button class="ibtn sm" data-act="sheet" data-id="${x.id}" title="Answer sheet" aria-label="Answer sheet">${icon('list', 15)}</button>${flg ? h`<button class="ibtn sm rs-fl ${fl ? 'on' : ''}" data-act="flag" data-id="${x.id}" title="${fl ? 'Tagged as cheating' : 'Report cheating'}" aria-label="Report cheating">${icon('flag', 15)}</button>` : ''}${del ? h`<button class="ibtn sm rs-del" data-act="del" data-id="${x.id}" title="Delete result" aria-label="Delete result">${icon('trash', 15)}</button>` : ''}`;
    const ans = x => h`<span class="t-ok">✓ ${x.correct}</span> <span class="t-bad">✗ ${x.wrong}</span> <span class="mut">– ${x.skipped}</span>`;
    const more = L.length > V.length ? h`<div class="row mt12" style="justify-content:center"><button class="btn sm" data-act="more">Show ${Math.min(100, L.length - V.length)} more</button><span class="xs mut">${fmt.num(V.length)} of ${fmt.num(L.length)}</span></div>` : '';
    if (UI.isPhone()) {
      AX.set('#rs-list', h`<div class="card pad0 list">${join(V, x => { const p = pctRow(x), fl = isFlagged(x); return h`<div class="rs-li">
          <div class="row top"><button class="rs-stu grow" data-act="stu" data-m="${x.mobile}">${UI.avatar(x.student, x.mobile, 'sm')}<span class="grow"><b class="ell">${x.student}</b><span class="xs mut mono rs-mob">${fmt.mobile(x.mobile)}</span></span></button>${pctTag(p)}</div>
          <div class="rs-lt"><span class="ell b">${x.title}</span>${fl ? UI.pill('🚩 Cheating', 'bad') : ''}</div>
          <div class="row"><div class="grow xs mut rs-lm"><span class="num"><b class="tx2">${x.score}</b>/${x.max}</span><span class="num">${ans(x)}</span><span>${mins(x.used)} min</span>${x.late ? UI.pill('Late', 'warn') : ''}<span>${fmt.dt(x.at)}</span></div>${acts(x, fl)}</div></div>`; })}</div>${more}`);
    } else {
      AX.set('#rs-list', h`<div class="tbl-wrap"><table class="tbl rs-tbl"><thead><tr><th>Student</th><th>Test</th><th class="r">Score</th><th>%</th><th>✓ ✗ Skipped</th><th>Time</th><th>Date</th><th class="r"><span class="sr">Actions</span></th></tr></thead><tbody>
        ${join(V, x => { const p = pctRow(x), fl = isFlagged(x); return h`<tr class="${fl ? 'rs-flagged' : ''}">
          <td><button class="rs-stu" data-act="stu" data-m="${x.mobile}">${UI.avatar(x.student, x.mobile, 'sm')}<span class="grow"><b class="ell">${x.student}</b><span class="xs mut mono rs-mob">${fmt.mobile(x.mobile)}</span></span></button></td>
          <td class="rs-tc"><div class="ell b6" title="${x.title}">${x.title}</div>${fl ? h`<div class="mt4">${UI.pill('🚩 Cheating', 'bad')}</div>` : ''}</td>
          <td class="r num nowrap"><b>${x.score}</b><span class="mut">/${x.max}</span></td><td>${pctTag(p)}</td>
          <td class="num nowrap">${ans(x)}</td><td class="nowrap">${mins(x.used)} min${x.late ? h` ${UI.pill('Late', 'warn')}` : ''}</td>
          <td class="xs tx2 nowrap">${fmt.dt(x.at)}</td><td class="r nowrap">${acts(x, fl)}</td></tr>`; })}</tbody></table></div>${more}`);
    }
  };
  draw();
  const find = id => rs.find(x => x.id === id);
  AX.act(ctx.el, {
    retry: () => ctx.reload(),
    more() { S.show += 100; draw(); },
    hidemob(b) {
      const on = !hideMob(); AX.ls.set('rs_hidemob', on);
      b.className = 'btn sm ' + (on ? 'pri' : 'ghost'); AX.set(b, h`${icon('eye', 15)} ${on ? 'Mobile hidden' : 'Hide mobile'}`);
      const l = ctx.el.querySelector('#rs-list'); if (l) l.classList.toggle('rs-hidemob', on);
    },
    clear() { S.f = { q: '', t: '', range: 'all', from: null, to: null, sort: S.f.sort }; S.show = 100; ctx.reload(); },
    stu: el => openStu(el.dataset.m),
    sheet(el) { openSheet(el.dataset.id, y => { const x = find(el.dataset.id); if (x) Object.assign(x, y); AX.cache.drop('results'); AX.emit('data:changed'); draw(); }); },
    flag(el) { const x = find(el.dataset.id); if (x) AX.integrity.report(Object.assign({}, x, { test_id: tidOf(x) })); },
    async del(el) {
      const x = find(el.dataset.id); if (!x) return;
      if (!(await UI.confirm({ title: 'Delete this result?', text: x.student + ' · ' + x.title + ' · ' + x.score + '/' + x.max + '. The student will be able to attempt the test again with a fresh score.', yes: 'Delete', tone: 'danger' }))) return;
      const y = await AX.api.admin('result_delete', { id: x.id });
      if (!y.ok) return UI.err(y);
      const i = rs.indexOf(x); if (i >= 0) rs.splice(i, 1);
      AX.cache.drop('results'); AX.emit('data:changed'); UI.toast('Deleted'); draw();
    }
  });
  AX.act(ctx.el, { q: AX.u.debounce(el => { S.f.q = el.value; S.show = 100; draw(); }, 160) }, 'input');
  AX.act(ctx.el, {
    t(el) { S.f.t = el.value; S.show = 100; draw(); },
    sort(el) { S.f.sort = el.value; draw(); },
    async range(el) {
      if (el.value !== 'custom') { S.f.range = el.value; S.show = 100; return draw(); }
      const from = await UI.pickDateTime({ time: false, title: 'From date', value: S.f.from || startOfDay(Date.now() - 7 * DAY), clear: false });
      if (from == null) { el.value = S.f.range; return; }
      const to = await UI.pickDateTime({ time: false, title: 'To date', value: Math.max(from, S.f.to || Date.now()), min: from, clear: false });
      if (to == null) { el.value = S.f.range; return; }
      Object.assign(S.f, { range: 'custom', from, to }); S.show = 100; ctx.reload();
    }
  }, 'change');
  const mq = matchMedia('(max-width:759px)'), onMq = () => { if (!ctx.alive()) return mq.removeEventListener('change', onMq); draw(); };
  mq.addEventListener('change', onMq);
  const off = AX.on('integrity:changed', () => { if (!ctx.alive()) return off(); flagLoad().then(draw); });
  const ph = document.getElementById('ax-ph');
  if (ph) AX.act(ph, { csv() { const L = filtered(rs); if (!L.length) return UI.toast('Nothing to export', { tone: 'warn' }); csvResults(L); UI.toast('Downloaded ' + fmt.plural(L.length, 'result')); } });
}

/* ---------- answer sheet of one attempt (v49): what the student chose, the key today, re-grade ---------- */
const LT = ['A', 'B', 'C', 'D'];
const hideMob = () => !!AX.ls.get('rs_hidemob', false);
async function openSheet(id, onRegrade) {
  const r = await AX.api.call('cbt_admin_sheet', 'get', { id });
  if (!r.ok) return r.error === 'missing'
    ? UI.toast('Run supabase_v49_answer_sheet.sql in Supabase first (then v35 again).', { tone: 'warn' }) : UI.err(r);
  const R = r.result, N = r.now, Q = r.questions || [], hi = R.lang === 'hi';
  const st = q => q.mine == null || q.key == null ? 'skip' : q.mine === q.key ? 'ok' : 'bad';
  const changed = N.correct !== R.correct || N.wrong !== R.wrong || +N.score !== +R.score;
  let F = 'all';
  const diag = () => h`${changed ? h`<div class="callout warn">${icon('alert')}<div class="sm"><b>The answer key or marks changed after this attempt.</b> Saved: ${R.score}/${R.max} (✓ ${R.correct} ✗ ${R.wrong}). With today's key: <b>${N.score}/${N.max}</b> (✓ ${N.correct} ✗ ${N.wrong}).${canDel() ? ' Press Re-grade to save the new score.' : ''}</div></div>`
      : h`<div class="callout ok">${icon('checkCircle')}<div class="sm"><b>The saved score matches today's answer key.</b> The options below are exactly what the student's phone sent at the submit. If the student says an answer was right, compare it with the correct option — the answer key itself may be wrong.</div></div>`}
    ${hi ? h`<div class="callout info mt8">${icon('info')}<div class="sm">Written in <b>हिंदी</b>. The answer key is shared with English: if the Hindi options are in another order than the English ones, a right Hindi answer counts as wrong. The Hindi text is shown with each question.</div></div>` : ''}
    ${(r.edits || []).length ? h`<div class="callout info mt8">${icon('history')}<div class="sm">The test was saved again after this attempt: ${join(r.edits, (e, i) => h`${i ? ', ' : ''}<span class="nowrap">${fmt.dt(e.at)} (${e.who})</span>`)}.</div></div>` : ''}`;
  const opt = (q, j, txt) => { const k = j === q.key, m = j === q.mine; return h`<div class="as-o ${k ? 'k' : ''} ${m && !k ? 'm' : ''}"><b>${LT[j]}</b><span class="grow">${txt || '—'}</span>${m ? UI.pill('Student', k ? 'ok' : 'bad') : ''}${k ? UI.pill('Correct', 'ok') : ''}</div>`; };
  const list = () => { const L = Q.map((q, i) => [q, i]).filter(([q]) => F === 'all' || st(q) === F); return L.length ? join(L, ([q, i]) => { const s = st(q); return h`<div class="as-q ${s}">
      <div class="row"><b>Q${i + 1}</b>${q.sec ? h`<span class="xs mut">${q.sec}</span>` : ''}<span class="grow"></span>${q.time != null ? h`<span class="xs mut">${q.time}s</span>` : ''}${UI.pill(s === 'ok' ? 'Right' : s === 'bad' ? 'Wrong' : q.key == null ? 'No key' : 'Skipped', s === 'ok' ? 'ok' : s === 'bad' ? 'bad' : '')}</div>
      ${hi && q.hq ? h`<div class="sm mt4">${q.hq}</div>` : ''}<div class="sm ${hi && q.hq ? 'xs mut' : ''} mt4">${q.q || (q.img ? '[picture]' : '')}</div>
      <div class="mt8">${join([0, 1, 2, 3], j => opt(q, j, hi && q.hoptions && q.hoptions[j] ? q.hoptions[j] + ' · ' + (q.options[j] || '') : q.options[j]))}</div></div>`; }) : h`<div class="xs mut">Nothing here.</div>`; };
  const cnt = k => Q.filter(q => st(q) === k).length;
  UI.modal({
    title: 'Answer sheet', sub: r.student.name + ' · ' + fmt.mobile(r.student.mobile) + ' · ' + r.test.title + ' · ' + fmt.dt(R.at) + (hi ? ' · हिंदी' : ' · English'), size: 'wide',
    body: h`<div id="as-d">${diag()}</div>
      ${(r.attempts || []).length > 1 ? h`<div class="xs mut mt8">${fmt.plural(r.attempts.length, 'attempt')} of this test: ${join(r.attempts, (a, i) => h`${i ? ' · ' : ''}<span class="nowrap ${a.id === R.id ? 'b6' : ''}">${fmt.dt(a.at)} ${a.score}/${a.max}</span>`)}</div>` : ''}
      <div class="row wrap gap6 mt12" id="as-f">${join([['all', 'All', Q.length], ['bad', 'Wrong', cnt('bad')], ['ok', 'Right', cnt('ok')], ['skip', 'Skipped', cnt('skip')]], ([k, l, n]) => h`<button type="button" class="btn xs ${k === F ? 'pri' : 'ghost'}" data-act="asf" data-k="${k}">${l} ${n}</button>`)}</div>
      <div class="as-l mt12" id="as-l">${list()}</div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Close</button>${changed && canDel() ? h`<button class="btn pri" data-act="asre">${icon('refresh', 16)} Re-grade with today's key</button>` : ''}`,
    onOpen(el, close) {
      AX.act(el, {
        asf(b) { F = b.dataset.k; el.querySelectorAll('#as-f .btn').forEach(x => x.className = 'btn xs ' + (x.dataset.k === F ? 'pri' : 'ghost')); AX.set(el.querySelector('#as-l'), list()); },
        async asre(b) {
          if (!(await UI.confirm({ title: 'Re-grade this attempt?', text: 'Score ' + R.score + ' → ' + N.score + ' (counted with today\'s answer key). Rank and the student\'s result change too.', yes: 'Re-grade' }))) return;
          await UI.busy(b, async () => {
            const y = await AX.api.call('cbt_admin_sheet', 'regrade', { id });
            if (!y.ok) return UI.err(y);
            close(); UI.toast('Re-graded: ' + y.score + '/' + y.max);
            if (onRegrade) onRegrade({ score: y.score, max: y.max, correct: y.correct, wrong: y.wrong, skipped: y.skipped });
          });
        }
      });
    }
  });
}

/* ---------- per-test stats (grouped by test id; results without one fall back to the title) ---------- */
function testStats(rs, since) {
  const g = new Map();
  rs.forEach(x => {
    if (since && x.at < since) return;
    const k = tkey(x); let t = g.get(k);
    if (!t) { const c = catTest(x.test_id); g.set(k, t = { k, id: tidOf(x), title: c ? c.title : x.title || 'Test', ser: seriesTitle(c || catTest(tidOf(x))), ps: [], stu: new Set(), last: 0 }); }
    t.ps.push(pctOf(x)); t.stu.add(x.mobile); t.last = Math.max(t.last, x.at);
  });
  return [...g.values()].map(t => ({ k: t.k, id: t.id, title: t.title, ser: t.ser, n: t.ps.length, stu: t.stu.size, avg: avgOf(t.ps), hi: Math.max(...t.ps), lo: Math.min(...t.ps), last: t.last })).sort((a, b) => b.n - a.n);
}
const miniBar = p => h`<div class="rs-mbar"><i class="${tone(p)}" style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
function testTable(L, o = {}) {
  if (UI.isPhone()) return h`<div class="card pad0 list">${join(L, t => h`<div class="li ${t.id ? 'click' : ''}" ${t.id ? raw('data-act="ana" data-id="' + AX.esc(t.id) + '"') : ''}>
      <div class="grow"><div class="t ell">${t.title}</div><div class="s">${fmt.plural(t.n, 'attempt')} · ${fmt.plural(t.stu, 'student')} · high ${t.hi}% · low ${t.lo}%</div>${miniBar(t.avg)}</div>
      <div class="col gap4" style="align-items:flex-end">${pctTag(t.avg)}${t.id ? icon('chevR', 16, 'faint') : ''}</div></div>`)}</div>`;
  return h`<div class="tbl-wrap"><table class="tbl rs-tbl"><thead><tr><th>Test</th><th class="r">Attempts</th><th class="r">Students</th><th>Avg</th><th class="r">Highest</th><th class="r">Lowest</th>${o.last ? h`<th>Last attempt</th>` : ''}<th></th></tr></thead><tbody>
    ${join(L, t => h`<tr class="${t.id ? 'click' : ''}" ${t.id ? raw('data-act="ana" data-id="' + AX.esc(t.id) + '"') : ''}><td style="min-width:200px"><b>${t.title}</b>${t.ser ? h`<div class="xs mut ell">${t.ser}</div>` : ''}${miniBar(t.avg)}</td>
      <td class="r num">${fmt.num(t.n)}</td><td class="r num">${fmt.num(t.stu)}</td><td>${pctTag(t.avg)}</td><td class="r num">${t.hi}%</td><td class="r num">${t.lo}%</td>
      ${o.last ? h`<td class="xs tx2 nowrap">${fmt.ago(t.last)}</td>` : ''}<td class="r">${t.id ? h`<span class="btn xs ghost">${icon('chart', 13)} Analytics</span>` : h`<span class="xs faint">—</span>`}</td></tr>`)}</tbody></table></div>`;
}
async function tabTests(ctx) {
  AX.set(ctx.el, UI.skeleton(8));
  const r = await base();
  if (!ctx.alive()) return;
  if (!r.ok) { AX.set(ctx.el, UI.errorBox(r)); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
  const rs = r.results || [];
  AX.set(ctx.el, h`<div class="row wrap" style="gap:12px">${AX.f.seg({ name: 'trange', value: S.tt.range, options: [{ value: 'all', label: 'All time' }, { value: '90', label: '90 days' }, { value: '30', label: '30 days' }, { value: '7', label: '7 days' }] })}
      <span class="grow"></span><select class="inp sm" style="width:auto" data-act="tsort" aria-label="Sort">${join([['n', 'Most attempts'], ['new', 'Latest attempt'], ['lo', 'Lowest average'], ['hi', 'Highest average'], ['az', 'Name A–Z']], ([v, l]) => h`<option value="${v}" ${v === S.tt.sort ? raw('selected') : ''}>${l}</option>`)}</select>
      <div class="inp-wrap search rs-tq">${icon('search', 16)}<input class="inp sm" data-act="tq" type="search" placeholder="Search tests" value="${S.tt.q}" aria-label="Search tests" autocomplete="off"></div></div>
    <div id="rs-tt" class="mt16"></div>`);
  const draw = () => {
    if (!ctx.alive()) return;
    const since = S.tt.range === 'all' ? 0 : Date.now() - Number(S.tt.range) * DAY, q = S.tt.q.trim().toLowerCase();
    const all = testStats(rs, since), L = all.filter(t => !q || t.title.toLowerCase().includes(q));
    const by = { n: (a, b) => b.n - a.n, new: (a, b) => b.last - a.last, lo: (a, b) => a.avg - b.avg, hi: (a, b) => b.avg - a.avg, az: (a, b) => a.title.localeCompare(b.title, 'en', { numeric: true }) };
    L.sort(by[S.tt.sort] || by.n);
    const untested = catTests().filter(t => !all.some(x => x.id === t.id)).length;
    AX.set('#rs-tt', !L.length ? h`<div class="card">${UI.empty({ icon: 'bars', title: rs.length ? 'No tests here' : 'No attempts yet', text: rs.length ? 'No attempts in this period, or no test matches the search.' : 'Per-test numbers show here once students submit tests.' })}</div>`
      : h`${testTable(L, { last: true })}<div class="xs mut mt12">${fmt.plural(L.length, 'test')} with attempts${untested && S.tt.range === 'all' ? ' · ' + untested + ' other test' + (untested === 1 ? ' has' : 's have') + ' no attempts yet' : ''}. Tap a test to see its question-by-question analytics.</div>`);
  };
  draw();
  AX.f.wireSeg(ctx.el, (k, v) => { if (k === 'trange') { S.tt.range = v; draw(); } });
  AX.act(ctx.el, { retry: () => ctx.reload(), ana: el => AX.openAnalytics(el.dataset.id) });
  AX.act(ctx.el, { tq: AX.u.debounce(el => { S.tt.q = el.value; draw(); }, 160) }, 'input');
  AX.act(ctx.el, { tsort(el) { S.tt.sort = el.value; draw(); } }, 'change');
  const mq = matchMedia('(max-width:759px)'), onMq = () => { if (!ctx.alive()) return mq.removeEventListener('change', onMq); draw(); };
  mq.addEventListener('change', onMq);
}

/* ---------- Insights ---------- */
function inStats(rs, sts, range) {
  const now = Date.now(), since = now - range * DAY;
  const st = sts.filter(x => x.status !== 'pending'), act = st.filter(x => x.status !== 'blocked');
  const R = rs.filter(x => x.at >= since), P = people(rs);
  const days = []; for (let i = range - 1; i >= 0; i--) { const d = new Date(now - i * DAY); days.push({ k: dayK(d), l: d.getDate(), m: d.toLocaleDateString('en-IN', { month: 'short' }), n: 0 }); }
  const dm = {}; days.forEach(d => { dm[d.k] = d; }); R.forEach(x => { const d = dm[dayK(x.at)]; if (d) d.n++; });
  const dist = Array(10).fill(0); R.forEach(x => { dist[Math.max(0, Math.min(9, Math.floor(pctOf(x) / 10)))]++; });
  const seen = d => act.filter(x => x.last_seen && now - x.last_seen < d * DAY).length;
  const attempted = new Set(R.map(x => x.mobile)).size;
  return { st, act, R, people: P, days, dist, tl: testStats(rs, since), today: rs.filter(x => dayK(x.at) === dayK(now)).length, activeToday: seen(1), active7: seen(7),
    avg: avgOf(R.map(pctOf)), attempted, part: act.length ? Math.round(attempted * 100 / act.length) : 0,
    inactive: act.filter(x => !x.last_seen || now - x.last_seen > 7 * DAY).sort((a, b) => (b.last_seen || 0) - (a.last_seen || 0)),
    never: act.filter(x => !x.attempts),
    weak: P.filter(p => p.n >= 2 && p.avg < 35).sort((a, b) => a.avg - b.avg),
    top: P.filter(p => p.n >= 1).sort((a, b) => b.avg - a.avg || b.n - a.n).slice(0, 10),
    rising: P.filter(p => p.n >= 2 && p.trend >= 10).sort((a, b) => b.trend - a.trend).slice(0, 5) };
}
// bar chart with optional count labels and per-bar tone
const barChart = (data, o = {}) => {
  const mx = Math.max(1, ...data.map(d => d.n));
  return h`<div class="rs-bars ${o.cls || ''} ${o.counts ? 'cnt' : ''}" style="height:${o.height || 160}px" role="img" aria-label="${o.label || 'Bar chart'}">${join(data, d => h`<div class="rs-bc" title="${d.title}"><div class="rs-bt">${o.counts ? h`<span class="rs-bn">${d.n || ''}</span>` : ''}<i class="${d.n ? d.tone || '' : 'z'}" style="height:${d.n ? Math.max(o.min || 4, Math.round(d.n * 100 / mx)) : 2}%"></i></div><span class="rs-bl">${d.label}</span></div>`)}</div>`;
};
const rankTag = i => h`<span class="rs-rk ${i < 3 ? 'r' + (i + 1) : ''}">${i + 1}</span>`;
async function tabInsights(ctx) {
  AX.set(ctx.el, h`${UI.skeleton(8, 'kpi')}<div class="mt16">${UI.skeleton(6)}</div>`);
  const [r, s] = await Promise.all([base(), AX.data.students()]);
  if (!ctx.alive()) return;
  if (!r.ok || !s.ok) { AX.set(ctx.el, UI.errorBox(r.ok ? s : r)); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
  const rs = r.results || [], sts = s.students || [], I = S.ins;
  let ST = null;
  AX.set(ctx.el, h`<div class="row wrap" style="gap:12px">${AX.f.seg({ name: 'irange', value: String(I.range), options: [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }] })}<span class="xs mut">Tiles, charts and the test table follow this range. Toppers and alerts use all loaded results.</span></div><div id="in-body" class="mt16"></div>`);
  const attnHtml = () => {
    const k = I.att, site = stuLink();
    const bulk = list => list.length > 1 ? h`<div class="row wrap rs-bulk">${UI.copyBtn(list.join(', '), 'Copy ' + list.length + ' numbers')}<span class="xs mut">Paste into a WhatsApp broadcast list</span></div>` : '';
    const prow = (p, lead, end, wa) => h`<div class="li click" data-act="stu" data-m="${p.mobile}">${lead}<div class="grow"><div class="t ell">${p.name}</div><div class="s mono">${fmt.mobile(p.mobile)}</div></div><div class="rs-end">${end}</div>${wa ? waBtn(p.mobile, wa) : ''}</div>`;
    if (k === 'weak') return ST.weak.length ? h`${join(ST.weak, p => prow(p, h`<span class="rs-rk bad">${p.avg}%</span>`, h`<span class="xs mut">${p.n} tests · best ${p.best}%</span>`, `Hi ${first(p.name)}, I saw your recent tests. Don't worry — revise your Mistake Notebook and attempt again. Message me if you need help 🙂 ${site}`))}${bulk(ST.weak.map(p => p.mobile))}`
      : h`<div class="rs-none">Nobody is below 35% average (2+ tests). 🎉</div>`;
    const L = k === 'inactive' ? ST.inactive : ST.never;
    const msg = x => k === 'inactive' ? `Hi ${first(x.name)}, we missed you! New tests are waiting for you. Open ${site} and keep your streak going 🔥` : `Hi ${first(x.name)}, your access is ready but you haven't taken a test yet. Start your first test today: ${site}`;
    return L.length ? h`${join(L.slice(0, 50), x => h`<div class="li click" data-act="stu" data-m="${x.mobile}">${UI.avatar(x.name, x.mobile, 'sm')}<div class="grow"><div class="t ell">${x.name}</div><div class="s"><span class="mono">${fmt.mobile(x.mobile)}</span> · ${k === 'inactive' ? 'seen ' + (x.last_seen ? fmt.ago(x.last_seen) : 'never') : 'joined ' + (x.created ? fmt.ago(x.created) : '')}</div></div>${waBtn(x.mobile, msg(x))}</div>`)}
      ${L.length > 50 ? h`<div class="rs-none" style="padding:10px 16px">+${L.length - 50} more</div>` : ''}${bulk(L.map(x => x.mobile))}`
      : h`<div class="rs-none">${k === 'inactive' ? 'Everyone was active in the last 7 days. 🎉' : 'Everyone has attempted at least one test. 🎉'}</div>`;
  };
  const findHtml = () => {
    const q = I.q.trim().toLowerCase();
    if (q.length < 2) return h`<div class="rs-none">Type at least 2 letters or digits.</div>`;
    const L = sts.filter(x => String(x.name || '').toLowerCase().includes(q) || String(x.mobile).includes(q)).slice(0, 12);
    return L.length ? join(L, x => h`<div class="li click" data-act="stu" data-m="${x.mobile}">${UI.avatar(x.name, x.mobile, 'sm')}<div class="grow"><div class="t ell">${x.name}</div><div class="s"><span class="mono">${fmt.mobile(x.mobile)}</span> · ${x.attempts || 0} tests · ${x.status === 'blocked' ? h`<span class="t-bad">blocked</span>` : x.status === 'pending' ? 'pending' : 'seen ' + (x.last_seen ? fmt.ago(x.last_seen) : 'never')}</div></div>${icon('chevR', 16, 'faint')}</div>`) : h`<div class="rs-none">No student found.</div>`;
  };
  const draw = () => {
    if (!ctx.alive()) return;
    ST = inStats(rs, sts, I.range);
    const step = Math.ceil(ST.days.length / 10);
    const days = ST.days.map((d, i) => ({ n: d.n, title: d.l + ' ' + d.m + ': ' + d.n, label: i % step === 0 || i === ST.days.length - 1 ? d.l : '' }));
    const dist = ST.dist.map((n, i) => ({ n, title: i * 10 + '-' + (i * 10 + 10) + '%: ' + n, label: i * 10, tone: i < 4 ? 'bad' : i < 6 ? 'warn' : 'ok' }));
    const k = (label, value, ic, tn, foot) => UI.kpi({ label, value, icon: ic, tone: tn, foot });
    const segs = [['weak', 'Low scores', ST.weak.length], ['inactive', 'Inactive 7+ days', ST.inactive.length], ['never', 'Never attempted', ST.never.length]];
    AX.set('#in-body', h`<div class="grid g4">
        ${k('Students', fmt.num(ST.act.length), 'users', '', 'active, not blocked')}${k('Active today', fmt.num(ST.activeToday), 'pulse', '', 'seen in the last 24 h')}
        ${k('Active 7 days', fmt.num(ST.active7), 'activity', 'info', '')}${k('Attempts today', fmt.num(ST.today), 'zap', 'gold', '')}
        ${k('Attempts (' + I.range + 'd)', fmt.num(ST.R.length), 'fileText', 'info', '')}${k('Students tested', fmt.num(ST.attempted), 'checkCircle', '', 'in ' + I.range + ' days')}
        ${k('Average score', ST.avg == null ? '–' : ST.avg + '%', 'target', 'vio', '')}${k('Participation', ST.part + '%', 'percent', ST.part >= 50 ? '' : 'warn', 'of active students tested')}</div>
      <div class="card mt16"><div class="card-h">${icon('bars')}<h3>Daily attempts</h3><span class="sub">last ${I.range} days</span><span class="grow"></span><span class="xs mut">${fmt.plural(ST.R.length, 'attempt')}</span></div>${barChart(days, { cls: 'd' + I.range, label: 'Daily attempts', min: 6 })}</div>
      <div class="grid rs-two mt16">
        <div class="card"><div class="card-h">${icon('chart')}<h3>Score distribution</h3></div>${barChart(dist, { counts: true, label: 'Score distribution', height: 170, min: 6 })}<div class="xs mut" style="text-align:center;margin-top:8px">% score bands · ${fmt.plural(ST.R.length, 'attempt')}</div></div>
        <div class="card pad0"><div class="card-h" style="padding:16px 18px 4px">${icon('trophy')}<h3>Top students</h3><span class="sub">by average</span></div>
          <div class="list">${ST.top.length ? join(ST.top, (p, i) => h`<div class="li click" data-act="stu" data-m="${p.mobile}">${rankTag(i)}<div class="grow"><div class="t ell">${p.name}</div><div class="s mono">${fmt.mobile(p.mobile)}</div></div><div class="rs-end"><b>${p.avg}%</b><span class="xs mut">${fmt.plural(p.n, 'test')}</span></div></div>`) : h`<div class="rs-none">No attempts yet.</div>`}</div></div></div>
      ${ST.rising.length ? h`<div class="card pad0 mt16"><div class="card-h" style="padding:16px 18px 4px">${icon('sparkle')}<h3>Improving fast</h3><span class="sub">first test → latest test</span></div><div class="list">${join(ST.rising, p => h`<div class="li click" data-act="stu" data-m="${p.mobile}"><span class="rs-rk up">▲</span><div class="grow"><div class="t ell">${p.name}</div><div class="s mono">${fmt.mobile(p.mobile)}</div></div><div class="rs-end"><b class="t-ok">+${p.trend}%</b><span class="xs mut">now ${p.now}%</span></div>${waBtn(p.mobile, `Great progress ${first(p.name)}! Your score went up by ${p.trend}%. Keep it up 💪`)}</div>`)}</div></div>` : ''}
      <div class="card pad0 mt16"><div class="card-h" style="padding:16px 18px 10px">${icon('alert')}<h3>Needs attention</h3><span class="pill ${ST.weak.length + ST.inactive.length + ST.never.length ? 'warn' : ''}">${ST.weak.length + ST.inactive.length + ST.never.length}</span></div>
        <div style="padding:0 16px 10px"><div class="seg" role="tablist">${join(segs, ([v, l, n]) => h`<button type="button" class="${I.att === v ? 'on' : ''}" data-act="att" data-v="${v}">${l} <b class="rs-sc">${n}</b></button>`)}</div></div>
        <div class="list rs-attn" id="in-attn">${attnHtml()}</div></div>
      <div class="section-t">Test-wise performance · ${ST.tl.length}</div>
      ${ST.tl.length ? h`${testTable(ST.tl.slice(0, 10))}${ST.tl.length > 10 ? h`<div class="mt8"><a class="btn xs ghost" href="#/results/tests">See all ${ST.tl.length} tests ${icon('chevR', 13)}</a></div>` : ''}` : h`<div class="card">${UI.empty({ icon: 'bars', title: 'No attempts in this period.' })}</div>`}
      <div class="section-t">Look up a student</div>
      <div class="card pad0"><div style="padding:14px 16px 6px"><div class="inp-wrap search">${icon('search', 16)}<input class="inp sm" data-act="find" type="search" placeholder="Name or mobile number" value="${I.q}" aria-label="Look up a student" autocomplete="off"></div></div><div class="list" id="in-find">${findHtml()}</div></div>`);
  };
  draw();
  AX.f.wireSeg(ctx.el, (k, v) => { if (k === 'irange') { I.range = Number(v); draw(); } });
  AX.act(ctx.el, {
    retry: () => ctx.reload(), wa() {}, stu: el => openStu(el.dataset.m), ana: el => AX.openAnalytics(el.dataset.id),
    att(el) { I.att = el.dataset.v; el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); AX.set('#in-attn', attnHtml()); }
  });
  AX.act(ctx.el, { find: AX.u.debounce(el => { I.q = el.value; AX.set('#in-find', findHtml()); }, 150) }, 'input');
  const ph = document.getElementById('ax-ph');
  if (ph) AX.act(ph, { incsv() { const P = [...inStats(rs, sts, I.range).people].sort((a, b) => b.avg - a.avg); dl('insights-' + I.range + 'days.csv', [['Name', 'Mobile', 'Tests', 'Average %', 'Best %', 'Change %', 'Last test'], ...P.map(p => [p.name, p.mobile, p.n, p.avg, p.best, p.trend, new Date(p.last).toLocaleDateString('en-IN')])]); UI.toast('Downloaded ' + fmt.plural(P.length, 'student')); } });
}

/* ---------- result image to post in the channel: rank, name, time, score (no mobile numbers) ---------- */
// O = { marks, time, rw, pct, ser } — what to show next to rank and name (never the mobile number)
// T = theme: { bg1, bg2, tx, ac, font, head, foot } (see PUB_THEMES)
function cardCanvas(title, ser, L, O, T) {
  T = Object.assign({}, PUB_THEMES[0], T || {});
  const W = 1080, P = 56, RH = 84, top = 250, H = top + L.length * RH + 96;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), F = (PUB_FONTS.find(f => f[0] === T.font) || PUB_FONTS[0])[2];
  const tx = a => hexA(T.tx, a);
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, T.bg1); bg.addColorStop(1, T.bg2);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const fit = (t, w, font) => { g.font = font; t = String(t || ''); if (g.measureText(t).width <= w) return t; while (t && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
  // columns from the right edge: [label, width, value, main colour?]
  const C = [];
  if (O.marks) C.push(['SCORE', 190, x => x.score + ' / ' + x.max, 1]);
  if (O.pct) C.push(['%', 110, x => (x.max ? Math.round(x.score * 100 / x.max) : 0) + '%', !O.marks]);
  if (O.rw) C.push(['✓  ✗', 150, x => x.correct + '  ' + x.wrong]);
  if (O.time) C.push(['TIME', 150, x => fsec(x.used)]);
  const xs = []; let right = W - P; C.forEach(col => { xs.push(right); right -= col[1] + 24; });
  const nameW = right - (P + 120);
  g.fillStyle = T.ac; g.fillText(fit(T.head != null ? T.head : ((window.CBT_CONFIG || {}).SITE_NAME || 'Results').toUpperCase(), W - 2 * P, '700 26px ' + F), P, 78);
  g.fillStyle = T.tx; g.fillText(fit(title, W - 2 * P, '800 50px ' + F), P, 142);
  g.fillStyle = tx(.7); g.fillText(fit('Top ' + L.length + (O.ser && ser ? ' · ' + ser : '') + ' · ' + new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }), W - 2 * P, '500 28px ' + F), P, 192);
  g.fillStyle = tx(.5); g.font = '600 22px ' + F;
  g.fillText('RANK', P, top - 16); g.fillText('NAME', P + 120, top - 16);
  g.textAlign = 'right'; C.forEach((col, i) => g.fillText(col[0], xs[i], top - 16)); g.textAlign = 'left';
  const medal = ['#fbbf24', '#cbd5e1', '#f59e0b'];
  L.forEach((x, i) => {
    const y = top + i * RH, cy = y + RH / 2;
    g.fillStyle = i % 2 ? tx(.035) : tx(.08);
    g.beginPath(); if (g.roundRect) g.roundRect(P - 16, y + 6, W - 2 * P + 32, RH - 12, 18); else g.rect(P - 16, y + 6, W - 2 * P + 32, RH - 12); g.fill();
    if (x.rank <= 3) { g.fillStyle = medal[x.rank - 1]; g.beginPath(); g.arc(P + 30, cy, 26, 0, 7); g.fill(); g.fillStyle = '#1f2937'; } else g.fillStyle = T.tx;
    g.font = '800 28px ' + F; g.textAlign = 'center'; g.fillText(String(x.rank), P + 30, cy + 10); g.textAlign = 'left';
    g.fillStyle = T.tx; g.fillText(fit(x.name, nameW, '700 31px ' + F), P + 120, cy + 11);
    g.textAlign = 'right';
    C.forEach((col, k) => { g.fillStyle = col[3] ? T.ac : tx(.75); g.font = (col[3] ? '800 31px ' : '500 27px ') + F; g.fillText(col[2](x), xs[k], cy + 10); });
    g.textAlign = 'left';
  });
  g.fillStyle = tx(.45); g.fillText(fit(T.foot != null ? T.foot : 'Congratulations to all toppers!', W - 2 * P, '500 22px ' + F), P, H - 40);
  return c;
}
const PUB_THEMES = [
  { id: 'teal', name: 'Teal night', bg1: '#0b1a2e', bg2: '#0d3b3a', tx: '#ffffff', ac: '#5eead4' },
  { id: 'royal', name: 'Royal blue', bg1: '#0f1b4d', bg2: '#1e3a8a', tx: '#ffffff', ac: '#93c5fd' },
  { id: 'purple', name: 'Purple', bg1: '#2e1065', bg2: '#6d28d9', tx: '#ffffff', ac: '#f0abfc' },
  { id: 'sunset', name: 'Sunset', bg1: '#7c2d12', bg2: '#be185d', tx: '#ffffff', ac: '#fde68a' },
  { id: 'forest', name: 'Green', bg1: '#052e16', bg2: '#166534', tx: '#ffffff', ac: '#bef264' },
  { id: 'black', name: 'Black & gold', bg1: '#0a0a0a', bg2: '#262626', tx: '#ffffff', ac: '#facc15' },
  { id: 'light', name: 'White', bg1: '#ffffff', bg2: '#e0f2fe', tx: '#0f172a', ac: '#0369a1' },
  { id: 'paper', name: 'Cream', bg1: '#fffbeb', bg2: '#fde68a', tx: '#422006', ac: '#b45309' }
];
const PUB_FONTS = [
  ['sans', 'Clean', '"Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", Arial, sans-serif'],
  ['round', 'Rounded', '"Nunito", "Varela Round", "Trebuchet MS", "Noto Sans Devanagari", sans-serif'],
  ['serif', 'Classic', 'Georgia, "Times New Roman", "Noto Serif Devanagari", serif'],
  ['mono', 'Typewriter', '"Courier New", Courier, "Noto Sans Devanagari", monospace']
];
const hexA = (hex, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 'rgba(255,255,255,' + a + ')'; const n = parseInt(m[1], 16); return 'rgba(' + (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; };
// each series keeps its own look (saved on this device)
// the picture as a one-page PDF (the canvas as JPEG inside; no library needed)
function jpegPdf(cv) {
  const jpg = atob(cv.toDataURL('image/jpeg', 0.92).split(',')[1]), w = cv.width, h = cv.height;
  const pw = 595.28, ph = Math.round(pw * h / w * 100) / 100, draw = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n' + jpg + '\nendstream',
    '<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream'];
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF';
  const b = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) b[i] = out.charCodeAt(i) & 255;
  return new Blob([b], { type: 'application/pdf' });
}
// a steady colour per series for its tests in the picker
const pubGrad = id => { let n = 0; for (const ch of String(id || '')) n = (n * 31 + ch.charCodeAt(0)) >>> 0; const t = PUB_THEMES[n % 6]; return 'linear-gradient(135deg,' + t.bg2 + ',' + t.bg1 + ')'; };
const pubThemeKey = ser => 'rs_pubtheme:' + (ser || '-');
// Public result list: pick how many toppers and what to show; the picture never has mobile numbers
function topCard(title, ser, rows) {
  if (!rows.length) return UI.toast('No students yet', { tone: 'warn' });
  const O = Object.assign({ n: 10, marks: true, time: true, rw: false, pct: false, ser: true }, AX.ls.get('rs_pub', {}));
  const T = Object.assign({}, PUB_THEMES[0], AX.ls.get(pubThemeKey(ser), {}));
  let c = null, url = '';
  const L = () => rows.slice(0, Math.max(1, Math.min(100, O.n || 10)));
  const name = () => (title || 'result').replace(/[^\w]+/g, '_') + '_top' + L().length + '.png';
  const draw = el => { AX.ls.set('rs_pub', O); AX.ls.set(pubThemeKey(ser), T); c = cardCanvas(title, ser, L(), O, T); url = c.toDataURL('image/png'); el.querySelector('#pub-img').src = url; el.querySelector('#pub-n').textContent = 'Top ' + L().length + ' of ' + rows.length; };
  const chk = (k, l) => h`<label class="pub-chip"><input type="checkbox" data-k="${k}" ${O[k] ? raw('checked') : ''}><span>${icon('check', 13)}${l}</span></label>`;
  const isTh = t => t.bg1 === T.bg1 && t.bg2 === T.bg2 && t.tx === T.tx && t.ac === T.ac;
  UI.modal({
    title: 'Public result list', sub: 'Choose how many toppers and what to show, then download the picture for your channel. Mobile numbers are never shown.', size: 'wide',
    body: h`<div class="pub-bar">
        <div class="pub-seg" role="group" aria-label="How many toppers">${join([10, 15, 25, 50, 100].filter((n, i) => !i || n <= rows.length || rows.length > [10, 15, 25, 50][i - 1]), n => h`<button type="button" class="${O.n === n ? 'on' : ''}" data-act="pn" data-n="${n}">Top ${n}</button>`)}</div>
        <label class="pub-num"><span>Custom</span><input class="inp sm num" id="pub-c" type="number" min="1" max="100" value="${O.n}" aria-label="How many toppers"></label>
        <span class="xs mut" id="pub-n"></span></div>
      <div class="pub-th" id="pub-th">
        <button type="button" class="pub-thh" data-act="pth" aria-expanded="false" aria-controls="pub-thb"><b>Design studio</b><span class="xs mut">Colours, font &amp; text</span><span class="grow"></span><span class="pub-chev">${icon('chevD', 18)}</span></button>
        <div class="pub-thb" id="pub-thb">
        <div class="pub-sec"><div class="pub-lb">Theme <span>${ser ? 'saved for ' + ser : 'saved on this device'}</span></div>
          <div class="pub-sws">${join(PUB_THEMES, t => h`<button type="button" class="pub-sw ${isTh(t) ? 'on' : ''}" data-act="pset" data-id="${t.id}"><i style="background:linear-gradient(135deg,${t.bg1},${t.bg2});color:${t.ac}">Aa<em>${icon('check', 12)}</em></i><span>${t.name}</span></button>`)}</div></div>
        <div class="pub-sec"><div class="pub-lb">Your colours</div>
          <div class="pub-cls">${join([['bg1', 'Background 1'], ['bg2', 'Background 2'], ['tx', 'Text'], ['ac', 'Highlight']], ([k, l]) => h`<label class="pub-cl"><input type="color" data-c="${k}" value="${T[k]}"><span>${l}</span></label>`)}</div></div>
        <div class="pub-sec"><div class="pub-lb">Font</div>
          <div class="pub-fns">${join(PUB_FONTS, f => h`<button type="button" class="pub-fn ${(T.font || 'sans') === f[0] ? 'on' : ''}" data-act="pfont" data-f="${f[0]}"><b style="font-family:${raw(f[2])}">Aa</b><span>${f[1]}</span></button>`)}</div></div>
        <div class="pub-sec"><div class="pub-lb">Text on the picture</div>
          <div class="pub-tx"><label><span>Top line</span><input class="inp sm" data-t="head" maxlength="60" placeholder="Your institute name" value="${T.head != null ? T.head : ''}"></label>
            <label><span>Bottom line</span><input class="inp sm" data-t="foot" maxlength="80" placeholder="Congratulations to all toppers!" value="${T.foot != null ? T.foot : ''}"></label></div></div>
        <div class="row"><span class="grow"></span><button type="button" class="btn xs ghost" data-act="preset">${icon('refresh', 13)} Reset to default</button></div></div></div>
      <div class="pub-chips"><span class="pub-lb">Show</span>${chk('marks', 'Marks')}${chk('time', 'Time taken')}${chk('rw', 'Right / wrong')}${chk('pct', 'Percentage')}${chk('ser', 'Series name')}</div>
      <div class="pub-pv"><img id="pub-img" alt="Result picture"></div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Close</button>${navigator.canShare ? h`<button class="btn" data-act="cshare">${icon('external', 16)} Share</button>` : ''}<button class="btn pri" data-act="cdl" aria-haspopup="menu">${icon('download', 16)} Download ${icon('chevD', 15)}</button>`,
    onOpen(el) {
      draw(el);
      const pick = n => { O.n = Math.max(1, Math.min(100, n || 10)); el.querySelector('#pub-c').value = O.n; el.querySelectorAll('[data-act="pn"]').forEach(b => b.classList.toggle('on', +b.dataset.n === O.n)); draw(el); };
      el.querySelector('#pub-c').addEventListener('change', e => pick(+e.target.value));
      el.querySelectorAll('input[type=checkbox][data-k]').forEach(i => i.addEventListener('change', () => { O[i.dataset.k] = i.checked; draw(el); }));
      const sync = () => { el.querySelectorAll('input[data-c]').forEach(i => { i.value = T[i.dataset.c]; });
        el.querySelectorAll('.pub-fn').forEach(b => b.classList.toggle('on', b.dataset.f === (T.font || 'sans')));
        el.querySelectorAll('.pub-sw').forEach(b => b.classList.toggle('on', isTh(PUB_THEMES.find(t => t.id === b.dataset.id))));
        el.querySelectorAll('input[data-t]').forEach(i => { i.value = T[i.dataset.t] != null ? T[i.dataset.t] : ''; }); };
      el.querySelectorAll('input[data-c]').forEach(i => i.addEventListener('input', () => { T[i.dataset.c] = i.value; sync(); draw(el); }));
      el.querySelectorAll('input[data-t]').forEach(i => i.addEventListener('input', AX.u.debounce(() => { T[i.dataset.t] = i.value.trim() ? i.value : null; draw(el); }, 200)));
      AX.act(el, {
        pn: b => pick(+b.dataset.n),
        pth(b) { const open = el.querySelector('#pub-th').classList.toggle('open'); b.setAttribute('aria-expanded', open); },
        pfont(b) { T.font = b.dataset.f; sync(); draw(el); },
        pset(b) { const t = PUB_THEMES.find(x => x.id === b.dataset.id); if (!t) return; Object.assign(T, { bg1: t.bg1, bg2: t.bg2, tx: t.tx, ac: t.ac }); sync(); draw(el); },
        preset() { Object.keys(T).forEach(k => delete T[k]); Object.assign(T, PUB_THEMES[0]); sync(); draw(el); },
        cdl(b) {
          const base = name().replace(/\.png$/, '');
          UI.menu(b, [{ head: 'Download as' },
            { label: 'Picture', hint: 'PNG', icon: 'image', fn() { const a = document.createElement('a'); a.href = url; a.download = base + '.png'; document.body.appendChild(a); a.click(); a.remove(); UI.toast('Picture downloaded'); } },
            { label: 'PDF', hint: 'PDF', icon: 'fileText', fn() { AX.u.download(base + '.pdf', jpegPdf(c), 'application/pdf'); UI.toast('PDF downloaded'); } },
            { label: 'Excel / Google Sheets', hint: 'CSV', icon: 'grid', fn() {
              dl(base + '.csv', [[title + (ser ? ' · ' + ser : '')], ['Rank', 'Name', 'Score', 'Max', 'Percentage', 'Correct', 'Wrong', 'Skipped', 'Time'],
                ...L().map(x => [x.rank, x.name, x.score, x.max, (x.max ? Math.round(x.score * 100 / x.max) : 0) + '%', x.correct, x.wrong, x.skipped, fsec(x.used)])]);
              UI.toast('Sheet downloaded'); } }]);
        },
        cshare() { c.toBlob(async bl => { const f = new File([bl], name(), { type: 'image/png' }); try { if (navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title }); else UI.toast('Sharing is not available here — use Download', { tone: 'warn' }); } catch (e) {} }, 'image/png'); }
      });
    }
  });
}

/* ---------- a test's students in rank order (r = cbt_admin2 analytics) ---------- */
async function rankedRows(id, r) {
  const rk = await AX.api.call('cbt_admin_ranks', 'get', { id }), RK = {};
  if (rk && rk.ok) (rk.ranks || []).forEach(x => { RK[x.mobile] = x; });
  const rows = [...(r.rows || [])].sort((a, b) => ((RK[a.mobile] ? RK[a.mobile].rank : 1e9) - (RK[b.mobile] ? RK[b.mobile].rank : 1e9))
      || (+b.score - +a.score) || ((+a.wrong || 0) - (+b.wrong || 0)) || ((+a.used || 0) - (+b.used || 0)) || String(a.name).localeCompare(String(b.name)))
    .map((x, i) => Object.assign({}, x, { rank: i + 1 }));
  return { rows, RK };
}
// "Public list" from the page header: straight to the picture of one test
async function publicList(id) {
  UI.toast('Loading the result…');
  const r = await AX.api.call('cbt_admin2', 'analytics', { id });
  if (!r.ok) return UI.err(r);
  const { rows } = await rankedRows(id, r), tt = catTest(id);
  topCard(r.title || (tt && tt.title) || 'Test', seriesTitle(tt), rows);
}
// pick the test first (newest attempted first; the test chosen in the Results filter comes first)
async function pickPublic() {
  const [rr] = await Promise.all([AX.data.results(), AX.data.catalog().then(c => { if (c && c.ok) S.cat = c; })]);
  const m = new Map();
  ((rr && rr.results) || []).forEach(x => { if (!x.test_id) return; const o = m.get(x.test_id); if (o) { o.n++; o.at = Math.max(o.at, x.at); } else m.set(x.test_id, { id: x.test_id, title: x.title, n: 1, at: x.at }); });
  const L = [...m.values()].sort((a, b) => (b.id === S.f.t) - (a.id === S.f.t) || b.at - a.at);
  if (!L.length) return UI.toast('No results yet', { tone: 'warn' });
  if (L.length === 1) return publicList(L[0].id);
  // series first (newest used first), then search: a long list stays easy to find in
  const serOf = x => { const t = catTest(x.id); return t ? t.series_id || '' : ''; };
  const SR = []; L.forEach(x => { const k = serOf(x); if (!SR.some(s => s.id === k)) SR.push({ id: k, title: seriesTitle(catTest(x.id)) || 'Other tests' }); });
  const P = { ser: AX.ls.get('rs_pubser', ''), q: '' };
  if (!SR.some(s => s.id === P.ser)) P.ser = SR.length > 1 ? SR[0].id : '';
  const day0 = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); })();
  const grp = at => at >= day0 ? 'Today' : at >= day0 - DAY ? 'Yesterday' : at >= day0 - 6 * DAY ? 'This week' : at >= day0 - 30 * DAY ? 'This month' : 'Older';
  const row = (x, q) => { const t = catTest(x.id), st = seriesTitle(t);
    return h`<button type="button" class="pub-row" data-act="pubt" data-id="${x.id}"><span class="pub-ic" style="background:${raw(pubGrad(t ? t.series_id : x.id))}">${icon('trophy', 17)}</span>
      <span class="grow"><b class="ell">${t ? t.title : x.title}</b><span class="pub-meta">${q && st ? h`<span class="ell">${st}</span>` : ''}<span>${icon('users', 12)} ${x.n}</span><span>${fmt.dt(x.at)}</span></span></span>${icon('chevR', 16)}</button>`; };
  const list = () => {
    const q = P.q.trim().toLowerCase();
    const F = L.filter(x => (q ? true : !P.ser || serOf(x) === P.ser) && (!q || ((catTest(x.id) || x).title || '').toLowerCase().includes(q)));
    if (!F.length) return h`<div class="pub-empty">${icon('search', 22)}<span>No test matches “${P.q}”.</span></div>`;
    const V = F.slice(0, 100), G = [];
    V.forEach(x => { const g = grp(x.at); const o = G.find(y => y.g === g); if (o) o.L.push(x); else G.push({ g, L: [x] }); });
    return h`${join(G, o => h`<div class="pub-g">${o.g} <span>${o.L.length}</span></div>${join(o.L, x => row(x, q))}`)}${F.length > 100 ? h`<div class="xs mut" style="padding:10px 4px">Showing 100 of ${F.length} — type a name to find the rest.</div>` : ''}`;
  };
  UI.modal({
    title: 'Public result list', sub: 'Pick a test series and a test — then choose the toppers and download the picture.',
    body: h`<div class="inp-wrap search">${icon('search', 16)}<input class="inp" id="pub-q" type="search" placeholder="Search a test in any series" autocomplete="off" aria-label="Search test"></div>
      ${SR.length > 1 ? h`<div class="pub-sr" id="pub-sr">${join(SR, x => h`<button type="button" class="pub-pill ${P.ser === x.id ? 'on' : ''}" data-act="pubs" data-id="${x.id}"><span class="ell">${x.title}</span><em>${L.filter(y => serOf(y) === x.id).length}</em></button>`)}</div>` : ''}
      <div class="pub-list" id="pub-l">${list()}</div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Close</button>`,
    onOpen(el, close) {
      const redraw = () => AX.set(el.querySelector('#pub-l'), list());
      el.querySelector('#pub-q').addEventListener('input', AX.u.debounce(e => { P.q = e.target.value; const sr = el.querySelector('#pub-sr'); if (sr) sr.classList.toggle('dim', !!P.q.trim()); redraw(); }, 150));
      AX.act(el, {
        pubt(b) { close(); publicList(b.dataset.id); },
        pubs(b) { P.ser = b.dataset.id; AX.ls.set('rs_pubser', P.ser); el.querySelectorAll('[data-act="pubs"]').forEach(x => x.classList.toggle('on', x.dataset.id === P.ser)); b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); redraw(); }
      });
    }
  });
}

/* ---------- one test's analytics ---------- */
const LET = 'ABCD';
async function analytics(el, id, o) {
  AX.set(el, h`<div class="an-wrap">${UI.skeleton(6, 'kpi')}<div class="mt16">${UI.skeleton(6)}</div></div>`);
  const [r] = await Promise.all([AX.api.call('cbt_admin2', 'analytics', { id }), AX.data.catalog().then(c => { if (c && c.ok) S.cat = c; })]);
  if (!el.isConnected || (o.ctx && !o.ctx.alive())) return;
  if (!r.ok) {
    const msg = r.error === 'not_found' ? 'Test not found' : r.error === 'missing' ? 'Analytics needs the v6 SQL update' : AX.errText(r);
    if (o.drawer) { o.drawer.close(); UI.toast(msg, { tone: 'bad' }); return; }
    AX.set(el, h`<div class="card">${UI.empty({ tone: 'bad', icon: 'alert', title: msg, text: r.error === 'not_found' ? 'It may have been deleted.' : '', action: h`<a class="btn sm" href="#/results/tests">${icon('arrowL', 15)} All tests</a>` })}</div>`);
    return;
  }
  const t = catTest(id), ser = seriesTitle(t), title = r.title || (t && t.title) || 'Test';
  const A = { sort: 'no', top: 10 };
  const qs = r.questions || [], sus = qs.filter(q => q.suspect);
  // rank: higher score first, then less time; numbered 1, 2, 3 … (no repeated or missing numbers)
  // v50: the server's rank order (marks, fewer wrong, Biology, Chemistry, Physics, less time, submitted first);
  // students it does not rank (late, after the result time) follow, by marks then time. Numbered 1, 2, 3 … without ties
  const { rows, RK } = await rankedRows(id, r);
  if (!el.isConnected || (o.ctx && !o.ctx.alive())) return;
  if (o.drawer) o.drawer.head(h`<h2 class="ell">${title}</h2><div class="m-s">Test analytics${ser ? ' · ' + ser : ''}</div>`);
  if (o.onTitle) o.onTitle(title, ser);
  const csv = () => {
    const l = [['Rank', 'Name', 'Mobile', 'Score', 'Max', 'Correct', 'Wrong', 'Skipped', 'Time(sec)', 'Attempts'], ...rows.map(x => [x.rank, x.name, x.mobile, x.score, x.max, x.correct, x.wrong, x.skipped, x.used, x.attempts]),
      '', ['Question', 'Text', 'Subject', 'Answered', 'Correct', '% correct', 'A', 'B', 'C', 'D', 'Key'],
      ...qs.map(q => [q.i + 1, q.q, q.sec, q.answered, q.correct, q.answered ? Math.round(q.correct * 100 / q.answered) : 0, ...(q.opts || []), q.key == null ? '' : LET[q.key]])];
    dl((r.title || 'test').replace(/[^\w]+/g, '_') + '_analytics.csv', l); UI.toast('Downloaded');
  };
  const openQ = i => { if (AX.openTest && canQ()) { if (o.drawer) o.drawer.close(); AX.openTest(id, { question: i }); } else UI.toast('Open the test in Test studio to edit this question', { tone: 'warn' }); };
  if (!r.students) {
    AX.set(el, h`<div class="card">${UI.empty({ icon: 'chart', title: 'Nobody has attempted this test yet.', text: 'Question-by-question numbers show here after the first submission.', action: o.drawer ? h`<button class="btn sm" data-close>Close</button>` : h`<a class="btn sm" href="#/results/tests">${icon('arrowL', 15)} All tests</a>` })}</div>`);
    return { csv: () => UI.toast('Nobody has attempted this test yet', { tone: 'warn' }) };
  }
  const avg = r.avg_pct == null ? '–' : Math.round(Number(r.avg_pct) * 10) / 10 + '%';
  const qCard = q => {
    const p = q.answered ? Math.round(q.correct * 100 / q.answered) : 0, op = q.opts || [], mx = Math.max(1, ...op), tot = op.reduce((s, v) => s + (v || 0), 0);
    return h`<div class="an-q ${q.suspect ? 'sus' : ''}">
      <div class="an-qh"><span class="an-n">Q${q.i + 1}</span><div class="grow xs mut rs-lm">${q.sec ? h`<span class="pill">${q.sec}</span>` : ''}<span>${q.answered}/${q.total} answered</span><span>avg ${fsec(q.avg_t)}</span></div><span class="pill ${p >= 60 ? 'ok' : p >= 30 ? 'warn' : 'bad'}">${p}% correct</span></div>
      <p class="an-t" data-act="more" title="Tap to show the full text">${q.q || '(image question)'}</p>
      <div class="an-opts">${join(op, (n, j) => h`<div class="an-o ${q.key === j ? 'key' : ''}"><b>${LET[j] || j + 1}</b><div class="an-bar"><i style="width:${Math.round((n || 0) * 100 / mx)}%"></i></div><span class="num">${n || 0}<span class="faint"> · ${tot ? Math.round((n || 0) * 100 / tot) : 0}%</span></span>${q.key === j ? icon('check', 14) : raw('<span class="an-ck"></span>')}</div>`)}</div>
      <div class="row mt12">${q.suspect ? UI.pill('Check the answer key', 'warn') : q.key == null ? UI.pill('No answer key', 'bad') : ''}<span class="grow"></span>${AX.can('content') ? h`<button class="btn xs ghost" data-act="openq" data-i="${q.i}">${icon('edit', 13)} Open question</button>` : ''}</div></div>`;
  };
  const drawQs = () => {
    const L = [...qs];
    if (A.sort === 'hard') { const v = q => q.answered ? q.correct / q.answered : 2; L.sort((a, b) => v(a) - v(b)); }
    AX.set(el.querySelector('#an-qs'), L.length ? join(L, qCard) : h`<div class="card">${UI.empty({ icon: 'fileText', title: 'No questions' })}</div>`);
  };
  const drawTop = () => {
    const T = A.top ? rows.slice(0, A.top) : rows;
    AX.set(el.querySelector('#an-top'), T.length ? h`<div class="row wrap gap6" style="padding:4px 12px 8px">${join([[10, 'Top 10'], [50, 'Top 50'], [100, 'Top 100'], [0, 'All']].filter(([n]) => n === 10 || n < rows.length || (!n && rows.length > 10)), ([n, l]) => h`<button type="button" class="btn xs ${A.top === n ? 'pri' : 'ghost'}" data-act="topn" data-n="${n}">${l}</button>`)}<span class="grow"></span><button type="button" class="btn xs pri" data-act="card">${icon('download', 13)} Public list</button></div>
      ${join(T, x => { const pp = x.max ? Math.round(x.score * 100 / x.max) : 0; return h`<div class="li click" data-act="row" data-m="${x.mobile}" title="Open the answer sheet">${rankTag(x.rank - 1)}<div class="grow"><div class="t ell">${x.name}</div><div class="s"><span class="num">✓${x.correct} ✗${x.wrong} –${x.skipped}</span> · ${fsec(x.used)}${x.attempts > 1 ? ' · ' + x.attempts + ' attempts' : ''}</div></div><div class="rs-end"><b class="num">${x.score}<span class="mut" style="font-weight:600">/${x.max}</span></b><span class="xs ${'t-' + tone(pp)}">${pp}%</span></div></div>`; })}` : h`<div class="rs-none">No students yet.</div>`);
  };
  // a row → the answer sheet of the attempt the rank counts (the student's first in this test)
  const openRow = async m => {
    if (RK[m]) return openSheet(RK[m].result_id, () => { AX.cache.drop('results'); AX.emit('data:changed'); });
    const rr = await AX.data.results();
    const L = ((rr && rr.results) || []).filter(x => x.mobile === m && x.test_id === id).sort((a, b) => a.at - b.at);
    if (!L.length) return openStu(m);
    openSheet(L[0].id, () => { AX.cache.drop('results'); AX.emit('data:changed'); });
  };
  AX.set(el, h`<div class="an-wrap">
    <div class="an-tiles">${join([['Students', fmt.num(r.students), 'users', ''], ['Average', avg, 'target', 'vio'], ['Highest', h`${r.high}<small>/${r.max}</small>`, 'trophy', 'gold'], ['Lowest', r.low, 'minus', 'bad'], ['Avg time', fsec(r.avg_time), 'clock', 'info'], ['Attempts', fmt.num(r.attempts), 'fileText', '']], x => UI.kpi({ label: x[0], value: x[1], icon: x[2], tone: x[3] }))}</div>
    ${sus.length ? h`<div class="callout bad mt16">${icon('alert')}<div class="grow"><b>⚠ ${fmt.plural(sus.length, 'question')} may have a wrong answer key</b><div class="sm mt4">Most students picked the same other option. Check:</div><div class="chips mt8">${join(sus, q => h`<button class="chip" data-act="openq" data-i="${q.i}">Q${q.i + 1}</button>`)}</div></div></div>` : ''}
    <div class="an-grid mt16"><div class="an-main">
      <div class="row wrap" style="gap:10px;margin-bottom:12px"><div class="seg" role="tablist"><button type="button" class="on" data-act="sort" data-v="no">By number</button><button type="button" data-act="sort" data-v="hard">Hardest first</button></div><span class="grow"></span>
        <span class="xs mut">${fmt.plural(qs.length, 'question')}</span>${o.drawer ? h`<a class="btn sm ghost" href="#/results/test/${id}" data-act="full">${icon('external', 15)} Full page</a>` : ''}<button class="btn sm" data-act="csv">${icon('download', 15)} Download CSV</button></div>
      <div class="col gap16" id="an-qs"></div></div>
      <aside class="an-side"><div class="card pad0"><div class="card-h" style="padding:16px 18px 4px">${icon('trophy')}<h3>Top students</h3><span class="sub">${fmt.plural(rows.length, 'student')}</span></div><div class="list" id="an-top"></div></div></aside></div></div>`);
  drawQs(); drawTop();
  AX.act(el, {
    sort(b) { A.sort = b.dataset.v; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); drawQs(); },
    more(p) { p.classList.toggle('open'); },
    openq: b => openQ(Number(b.dataset.i)),
    topn(b) { A.top = Number(b.dataset.n); drawTop(); },
    row: b => openRow(b.dataset.m),
    card: () => topCard(title, ser, rows),
    stu: b => openStu(b.dataset.m),
    csv, full() { if (o.drawer) o.drawer.close(); }
  });
  return { csv };
}
AX.openAnalytics = (id) => {
  if (!id) return;
  if (!AX.can('results')) return UI.toast('You do not have access to results', { tone: 'warn' });
  UI.drawer({ size: 'wide an-drawer', head: h`<h2>Test analytics</h2><div class="m-s">Loading…</div>`, body: '', onOpen(el, close, api) { analytics(api.body, id, { drawer: api }); } });
};
async function pageAnalytics(ctx, id) {
  const t0 = catTest(id);
  const headFor = (title, ser) => ctx.head({ title: title || 'Test analytics', sub: 'Test analytics' + (ser ? ' · ' + ser : '') + ' — how students answered each question.', crumb: 'Test analytics',
    actions: h`<a class="btn sm ghost" href="#/results/tests">${icon('arrowL', 15)} All tests</a><button class="btn sm pri" data-act="pub">${icon('download', 15)} Public list</button>` });
  headFor(t0 && t0.title, seriesTitle(t0));
  const ph = document.getElementById('ax-ph');
  if (ph) AX.act(ph, { pub: () => publicList(id) });
  await analytics(ctx.el, id, { ctx, onTitle: headFor });
}

/* ---------- module ---------- */
const SUB = {
  overview: 'Business analytics from real records: students, learners, enrolments, revenue and test attempts. Hover or tap a number for how it is counted.',
  all: 'Every submitted attempt. Search, filter by test or date, report cheating and export.',
  tests: 'How each test went — attempts, averages, highs and lows. Tap a test for question-by-question analytics.',
  insights: 'How your students are doing — activity, scores, who needs a push and who is topping.'
};
AX.mod({
  id: 'results', title: 'Results', short: 'Results', icon: 'chart', group: 'Analytics', order: 10, perm: 'results',
  sub: SUB.all,
  async render(ctx) {
    const p0 = ctx.parts[0] || 'all';
    if (p0 === 'test' && ctx.parts[1]) return pageAnalytics(ctx, ctx.parts[1]);
    const tab = ['all', 'tests', 'insights', 'overview'].includes(p0) ? p0 : 'all';
    if (tab === 'all') { if (ctx.q.t != null) { S.f.t = ctx.q.t; S.show = 100; } if (ctx.q.q != null) { S.f.q = ctx.q.q; S.show = 100; } }
    const refresh = h`<button class="btn sm ghost" data-act="refresh">${icon('refresh', 15)} Refresh</button>`;
    ctx.head({ title: tab === 'overview' ? 'Analytics' : 'Results', sub: SUB[tab], tab,
      tabs: [{ id: 'overview', title: 'Overview', icon: 'chart' }, { id: 'all', title: 'Results', icon: 'list', href: '#/results' }, { id: 'tests', title: 'Tests', icon: 'bars' }, { id: 'insights', title: 'Insights', icon: 'sparkle' }],
      actions: tab === 'all' ? h`${refresh}<button class="btn sm" data-act="csv">${icon('download', 15)} Export CSV</button><button class="btn sm pri" data-act="pub">${icon('download', 15)} Public list</button>` : tab === 'insights' ? h`${refresh}<button class="btn sm" data-act="incsv">${icon('download', 15)} Report CSV</button><button class="btn sm pri" data-act="pub">${icon('download', 15)} Public list</button>` : h`${refresh}<button class="btn sm pri" data-act="pub">${icon('download', 15)} Public list</button>` });
    const ph = document.getElementById('ax-ph');
    if (ph) AX.act(ph, { refresh() { AX.cache.drop('results'); if (tab === 'insights') AX.cache.drop('students'); ctx.reload(); }, pub: () => pickPublic() });
    if (tab === 'tests') return tabTests(ctx);
    if (tab === 'insights') return tabInsights(ctx);
    if (tab === 'overview') return tabOverview(ctx);
    return tabAll(ctx);
  },
  async search(q) {
    const c = await AX.data.catalog(); if (!c || !c.ok) return [];
    S.cat = c;
    return (c.tests || []).filter(t => String(t.title || '').toLowerCase().includes(q)).slice(0, 5)
      .map(t => ({ g: 'Test analytics', title: t.title, sub: (seriesTitle(t) || 'Test') + ' · question-by-question analytics', icon: 'chart', go: '#/results/test/' + encodeURIComponent(t.id) }));
  }
});
/* ---------- Overview / Business analytics (P10): every number from real records, with its definition ---------- */
const OVR = { r: '30' };
async function tabOverview(ctx) {
  AX.set(ctx.el, h`${UI.skeleton(6, 'kpi')}<div class="mt16">${UI.skeleton(6)}</div>`);
  const canS = AX.can('students'), canO = AX.can('store'), canP = AX.can('payments') && AX.money;
  const [R, St, So, Pa] = await Promise.all([base(), canS ? AX.data.students() : null, canO ? AX.data.store() : null, canP ? AX.data.payments() : null]);
  if (!ctx.alive()) return;
  if (!R || !R.ok) { AX.set(ctx.el, UI.errorBox(R || {})); return; }
  const at = new Date();
  const draw = () => {
    const D = +OVR.r, now = Date.now(), from = now - D * 864e5, prev = from - D * 864e5, inR = x => x >= from, inP = x => x >= prev && x < from;
    const res = (R.results || []).map(x => ({ at: AX.fmt.ms(x.at), p: pctRow(x), m: x.mobile, t: x.title || '' }));
    const stu = St && St.ok ? (St.students || []).filter(s => s.status !== 'pending') : null;
    const ord = So && So.ok ? (So.orders || []).filter(o => o.status === 'paid').map(o => ({ at: AX.fmt.ms(o.paid_at || o.created_at), amt: +o.amount || 0, item: o.item_title || 'Other' })) : null;
    const money = Pa && Pa.ok ? AX.money.build(Pa, []).rows().map(x => ({ at: x.at, amt: x.amount || 0, item: x.what || 'Added by hand', nt: x.k !== 'store' })) : ord;
    const pc = (a, b) => b ? Math.round((a - b) * 100 / b) : null;
    const uniq = L => new Set(L.map(x => x.m)).size;
    const resR = res.filter(x => inR(x.at)), resP = res.filter(x => inP(x.at));
    const K = [];
    if (stu) { const a = stu.filter(s => inR(s.created || 0)).length, b = stu.filter(s => inP(s.created || 0)).length; K.push(['Students acquired', fmt.num(a), pc(a, b), 'userPlus', 'Accounts created in the range (access requests not yet approved are not counted).']); }
    K.push(['Active learners', fmt.num(uniq(resR)), pc(uniq(resR), uniq(resP)), 'activity', 'Different students who submitted at least one test in the range. Signing in alone does not count.']);
    if (ord) { const a = ord.filter(o => inR(o.at)).length, b = ord.filter(o => inP(o.at)).length; K.push(['Enrolments', fmt.num(a), pc(a, b), 'layers', 'Store orders approved (paid) in the range.']); }
    if (money) { const a = money.filter(x => inR(x.at)).reduce((s, x) => s + x.amt, 0), b = money.filter(x => inP(x.at)).reduce((s, x) => s + x.amt, 0); K.push(['Revenue', fmt.inr(a), pc(a, b), 'rupee', canP ? 'Money received in the range: approved store orders plus payments added by hand (same as the Payments page).' : 'Approved store orders in the range (by payment date).']); }
    K.push(['Test attempts', fmt.num(resR.length), pc(resR.length, resP.length), 'fileText', 'Submitted attempts in the range.']);
    K.push(['Average score', resR.length ? Math.round(resR.reduce((s, x) => s + x.p, 0) / resR.length) + '%' : '—', null, 'target', 'Average percentage of the submitted attempts in the range.']);
    // phones: a tap on a tile opens a sheet with the detailed chart
    const SH = { 'Students acquired': stu && ['res-stu', stu.map(s => ({ at: s.created || 0, v: 1 }))], Enrolments: ord && ['res-enr', ord.map(o => ({ at: o.at, v: 1, k: o.item }))], Revenue: money && ['res-rev', money.map(x => ({ at: x.at, v: x.amt, k: x.item, nt: x.nt })), { money: true }],
      'Test attempts': ['res-att', res.map(x => ({ at: x.at, v: 1, k: x.t }))], 'Average score': ['res-avg', res.map(x => ({ at: x.at, v: x.p, k: x.t })), { agg: 'avg', unit: '%' }] };
    Object.entries(SH).forEach(([t, x]) => { if (x) AX.sheets[x[0]] = () => ({ title: t, body: UI.chart.pro(Object.assign({ id: x[0], rows: x[1] }, x[2] || {})) }); });
    // daily (≤31 days) or weekly buckets ending today
    const wk = D > 31, n = wk ? Math.ceil(D / 7) : D, t0 = new Date(); t0.setHours(0, 0, 0, 0); const end = +t0 + 864e5, step = (wk ? 7 : 1) * 864e5;
    const B = Array.from({ length: n }, (_, i) => { const b = end - (n - 1 - i) * step; return { a: b - step, b, label: new Date(b - step).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) }; });
    const series = (L, f) => B.map(k => ({ label: k.label, value: L.filter(x => x.at >= k.a && x.at < k.b).reduce((s, x) => s + f(x), 0) }));
    const hist = Array.from({ length: 10 }, (_, i) => ({ label: i * 10 + '–' + (i * 10 + 10), value: resR.filter(x => Math.min(9, Math.floor(Math.max(0, x.p) / 10)) === i).length }));
    const prod = ord ? Object.values(ord.filter(o => inR(o.at)).reduce((m, o) => { (m[o.item] = m[o.item] || { label: o.item.length > 14 ? o.item.slice(0, 13) + '…' : o.item, title: o.item + ': ' + fmt.inr(0), value: 0 }).value += o.amt; return m; }, {})).sort((a, b) => b.value - a.value).slice(0, 8) : [];
    prod.forEach(p => { p.title = p.title.replace(/₹0$/, fmt.inr(p.value)); });
    const RL = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days' }[OVR.r];
    AX.set(ctx.el, h`<div class="row wrap between" style="margin-bottom:12px;gap:8px"><div class="seg">${join([['7', '7 days'], ['30', '30 days'], ['90', '90 days']], ([v, l]) => h`<button type="button" data-act="ovr" data-v="${v}" class="${OVR.r === v ? 'on' : ''}">${l}</button>`)}</div><span class="xs mut">${RL} vs the ${D} days before · generated ${at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })} · your time zone</span></div>
      <div class="kpis ovr-k">${join(K, ([l, v, d, ic, tip]) => h`<div class="kpi" ${SH[l] ? raw('data-sheet="' + SH[l][0] + '"') : ''} data-tip="${tip}"><div class="k-l">${icon(ic, 16)}<span>${l}</span></div><div class="k-v">${v}</div><div class="k-f">${d != null ? h`<span class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}%</span>` : ''}<span>${d != null ? 'vs previous' : ''}</span></div></div>`)}</div>
      <div class="grid g2 mt16" style="align-items:start">
        <div class="card"><div class="card-h">${icon('activity')}<h3>Test attempts over time</h3><span class="grow"></span><span class="xs mut">${wk ? 'weekly' : 'daily'}</span></div>${UI.chart.line([{ name: 'Attempts', data: series(resR.concat([]), () => 1) }], { height: 210, label: 'Attempts over time' })}</div>
        <div class="card"><div class="card-h">${icon('bars')}<h3>Score distribution</h3><span class="grow"></span><span class="xs mut">% score · ${fmt.plural(resR.length, 'attempt')}</span></div>${resR.length ? UI.chart.bars(hist, { height: 170, label: 'Score distribution', foot: false }) : UI.empty({ icon: 'bars', title: 'No attempts in this range' })}</div>
        ${money ? h`<div class="card"><div class="card-h">${icon('rupee')}<h3>Revenue trend</h3><span class="grow"></span><a class="btn xs ghost" href="#/orders/all">Orders ${icon('chevR', 13)}</a></div>${UI.chart.line([{ name: 'Revenue', data: series(money.filter(x => inR(x.at)), x => x.amt) }], { money: true, height: 210, label: 'Revenue trend' })}</div>` : ''}
        ${prod.length ? h`<div class="card"><div class="card-h">${icon('layers')}<h3>Revenue by product</h3><span class="grow"></span><span class="xs mut">approved orders</span></div>${UI.chart.bars(prod, { money: true, height: 170, label: 'Revenue by product' })}</div>` : ''}
      </div>
      <p class="xs mut mt12">${icon('info', 13)} Sources: submitted results${stu ? ', student accounts' : ''}${ord ? ', approved store orders' : ''}${canP ? ', payments' : ''}. Retention, batch and question analytics are not shown here: use Insights and each test's analytics.</p>`);
  };
  draw();
  if (!ctx.el.__ovr) { ctx.el.__ovr = 1; AX.act(ctx.el, { ovr: b => { OVR.r = b.dataset.v; draw(); } }); }
}
AX.actions.push({ label: 'Export results CSV', icon: 'download', perm: ['results'], async run() {
  const r = await base(); if (!r.ok) return UI.err(r);
  const L = filtered(r.results || []); if (!L.length) return UI.toast('Nothing to export', { tone: 'warn' });
  csvResults(L); UI.toast('Downloaded ' + fmt.plural(L.length, 'result'));
} });

AX.css('results', `
.ovr-k{grid-template-columns:repeat(6,minmax(0,1fr))}@media (max-width:1280px){.ovr-k{grid-template-columns:repeat(3,minmax(0,1fr))}}@media (max-width:759px){.ovr-k{grid-template-columns:repeat(2,minmax(0,1fr))}}

.rs-tools{display:grid;grid-template-columns:minmax(220px,1fr) minmax(0,260px) minmax(0,170px) minmax(0,160px);gap:10px;align-items:center}
.rs-tools .inp{width:100%}
.rs-sum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-radius:var(--r-lg);padding:4px 0}
.rs-sum>div{padding:10px 18px;border-left:1px solid var(--line);min-width:0}
.rs-sum>div:first-child{border-left:0}
.rs-sum b{display:block;font-family:var(--font-display);font-size:23px;font-weight:600;letter-spacing:-.02em;line-height:1.15;font-variant-numeric:lining-nums tabular-nums}
.rs-sum span{display:block;font-size:12px;color:var(--mut);font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rs-tbl td{padding:10px 14px}
.rs-tbl .nowrap,.rs-lm{white-space:nowrap}
.rs-tc{max-width:260px}
.b6{font-weight:650}
.rs-stu{display:flex;align-items:center;gap:10px;border:0;background:none;padding:0;text-align:left;min-width:0;max-width:240px;color:var(--tx)}
.rs-stu .grow{display:flex;flex-direction:column;min-width:0}
.rs-stu:hover b{color:var(--pri)}
.rs-pct{display:inline-flex;align-items:center;justify-content:center;min-width:48px;height:24px;padding:0 8px;border-radius:8px;font-weight:800;font-size:12.5px;font-variant-numeric:tabular-nums}
.rs-pct.ok{background:var(--ok-soft);color:var(--ok)}.rs-pct.warn{background:var(--warn-soft);color:var(--warn)}.rs-pct.bad{background:var(--bad-soft);color:var(--bad)}
.t-ok{color:var(--ok)}.t-bad{color:var(--bad)}.t-warn{color:var(--warn)}
.rs-fl{color:var(--faint)}.rs-fl:hover{color:var(--bad);background:var(--bad-soft)}.rs-fl.on{color:var(--bad);background:var(--bad-soft)}
.rs-del{color:var(--faint)}.rs-del:hover{color:var(--bad);background:var(--bad-soft)}
.rs-flagged td:first-child{box-shadow:inset 3px 0 0 var(--bad)}
.rs-li{padding:12px 14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:6px;min-width:0}
.rs-li:first-child{border-top:0}
.rs-lt{display:flex;align-items:center;gap:8px;min-width:0;font-size:13.5px;padding-left:40px}
.rs-li .rs-lm{padding-left:40px}
.rs-lm{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;min-width:0;white-space:normal}
.rs-mbar{height:5px;border-radius:3px;background:var(--hover);overflow:hidden;margin-top:7px;max-width:240px}
.rs-mbar i{display:block;height:100%;border-radius:3px}
.rs-mbar i.ok{background:var(--ok)}.rs-mbar i.warn{background:var(--warn)}.rs-mbar i.bad{background:var(--bad)}
.rs-tq{width:min(260px,100%)}
.rs-two{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}
.rs-bars{display:flex;align-items:stretch;gap:6px}
.rs-bars.d30{gap:3px}.rs-bars.d90{gap:1px}
.rs-bc{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;cursor:default}
.rs-bt{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px}
.rs-bt i{display:block;width:100%;max-width:34px;border-radius:7px 7px 3px 3px;background:var(--grad-pri);transition:filter var(--fast)}
.rs-bars.d90 .rs-bt i{border-radius:2px 2px 1px 1px}.rs-bars.d30 .rs-bt i{border-radius:4px 4px 2px 2px}
.rs-bt i.z{background:var(--hover)}
.rs-bt i.bad{background:var(--bad)}
.rs-bt i.warn{background:var(--warn)}
.rs-bt i.ok{background:var(--ok)}
.rs-bc:hover .rs-bt i{filter:brightness(1.15)}
.rs-bars.cnt .rs-bt i{max-height:calc(100% - 15px)}
.rs-bn{font-size:11px;font-weight:800;color:var(--tx-2);font-variant-numeric:tabular-nums;line-height:1}
.rs-bl{height:14px;font-size:10.5px;color:var(--faint);text-align:center;white-space:nowrap;overflow:visible;display:flex;justify-content:center;font-variant-numeric:tabular-nums}
.rs-rk{width:30px;height:30px;border-radius:10px;display:grid;place-items:center;flex:none;font-weight:800;font-size:12.5px;background:var(--hover);color:var(--tx-2);font-variant-numeric:tabular-nums}
.rs-rk.r1{background:var(--grad-gold);color:#2a1d05}.rs-rk.r2{background:#c9d1dc;color:#1d2532}.rs-rk.r3{background:#d29a6c;color:#2b1607}
.rs-rk.up{background:var(--ok-soft);color:var(--ok)}
.rs-rk.bad{width:auto;min-width:44px;padding:0 6px;background:var(--bad-soft);color:var(--bad);font-size:12px}
.rs-end{display:flex;flex-direction:column;align-items:flex-end;gap:1px;flex:none;text-align:right;font-variant-numeric:tabular-nums}
.rs-none{padding:16px 18px;color:var(--mut);font-size:13.5px}
.rs-sc{display:inline-grid;place-items:center;min-width:20px;height:18px;padding:0 5px;margin-left:4px;border-radius:9px;background:var(--hover);font-size:11px;font-weight:800}
.seg button.on .rs-sc{background:var(--pri-soft);color:var(--pri)}
.rs-bulk{gap:10px;padding:12px 16px;border-top:1px solid var(--line);background:var(--solid-2)}
.rs-wa{flex:none}
.rs-mini{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.rs-mini>div{padding:12px 14px;border-radius:var(--r-md);background:var(--solid-2);border:1px solid var(--line);min-width:0}
.rs-mini b{display:block;font-family:var(--font-display);font-size:22px;font-weight:600;line-height:1.1;font-variant-numeric:lining-nums tabular-nums}
.rs-mini span{font-size:12px;color:var(--mut);font-weight:650}
.rs-trend{height:76px}
.rs-plist{max-height:300px;overflow:auto}
.an-wrap{container-type:inline-size}
.an-tiles{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}
.an-tiles .kpi{padding:14px 14px 10px}
.an-tiles .kpi .k-v{font-size:26px}
.an-tiles .kpi .k-v small{font-size:14px;color:var(--mut);font-family:var(--font)}
.an-tiles .kpi .k-f{display:none}
.an-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
.an-q{border-radius:var(--r-lg);border:1px solid var(--line);background:var(--solid);padding:14px 16px;min-width:0;transition:border-color var(--fast)}
.an-q:hover{border-color:var(--line-2)}
.an-q.sus{border-color:color-mix(in srgb,var(--warn) 55%,transparent);box-shadow:inset 3px 0 0 var(--warn)}
.an-qh{display:flex;align-items:center;gap:10px;min-width:0}
.an-n{min-width:40px;height:30px;padding:0 8px;border-radius:10px;display:grid;place-items:center;background:var(--pri-soft);color:var(--pri);font-weight:800;font-size:12.5px;flex:none}
.an-t{margin:10px 0 2px;line-height:1.55;font-weight:550;overflow-wrap:anywhere;white-space:pre-wrap;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer}
.an-t.open{display:block;-webkit-line-clamp:unset}
.an-opts{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;margin-top:10px}
.an-o{display:grid;grid-template-columns:22px minmax(0,1fr) 74px 16px;align-items:center;gap:10px;font-size:12.5px;padding:5px 8px;border-radius:9px}
.an-o b{color:var(--mut);font-weight:800}
.an-o .num{text-align:right;font-weight:700;white-space:nowrap}
.an-bar{height:8px;border-radius:5px;background:var(--hover);overflow:hidden}
.an-bar i{display:block;height:100%;border-radius:5px;background:color-mix(in srgb,var(--mut) 55%,transparent)}
.an-o.key{background:var(--ok-soft)}
.an-o.key b,.an-o.key .ax-ic{color:var(--ok)}
.an-o.key .an-bar i{background:var(--ok)}
.an-q.sus .an-o:not(.key) .an-bar i{background:color-mix(in srgb,var(--warn) 70%,transparent)}
@container (min-width:640px){.an-opts{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:14px}}
@container (min-width:980px){.an-grid{grid-template-columns:minmax(0,1fr) 320px}.an-side{position:sticky;top:84px}}
@container (max-width:700px){.an-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container (max-width:420px){.an-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
.drawer.an-drawer .m-b{background:var(--canvas-2)}
@media (max-width:1100px){.rs-tools{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.rs-tools .rs-q{grid-column:1/-1}}
@media (max-width:900px){.rs-two{grid-template-columns:minmax(0,1fr)}}
@media (max-width:759px){
  .rs-tools .rs-t{grid-column:1/-1}
  .rs-sum>div{padding:8px 10px}.rs-sum b{font-size:18px}.rs-sum span{font-size:11px}
  .rs-mini{grid-template-columns:repeat(2,minmax(0,1fr))}
  .rs-tq{width:100%}
  .an-o{grid-template-columns:20px minmax(0,1fr) 64px 14px;gap:8px}
}
`);
})();
