/* =====================================================================
   Test studio — the library: series → folders → tests.
   Routes: #/tests (library) · #/tests/s/<seriesId> (one series) · #/tests/all?f=live|sched|pending|draft|practice|attention (every test)
   Server (cbt_admin, same calls as the old panel): catalog · series_save/delete · folder_save/delete · test_save (details only)
   · test_delete · series_cover (+ cbt_admin_series_cover to keep the store copy in sync) · file_put (300,000-char chunks) / file_delete
   · cbt_admin2 duplicate · cbt_admin_practice set. The builder (m-builder.js) and import (m-import.js) do the rest.
   Exposes: AX.shareTest(id), AX.shareSeries(id).
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const ms = v => { const x = AX.fmt.ms(v); return x ? Number(x) : null; };
const siteUrl = () => location.origin + location.pathname.replace(/[^/]*$/, '');
const COV = new Map();      // series id → cover data URL ('' = none)
let CUR = null, C = null, offT = null;
/* Drive links kept inside a test folder: they are series files (Google Drive link) whose Resources folder has the same name as the test folder.
   LK[seriesId] = { ok, lay } (lay = file id → {folder, sort, free, link}); loaded when a series opens, needs supabase_v89_file_access.sql */
const LK = {};
const linksOf = (sid, f) => { const d = LK[sid]; if (!d || !d.ok) return []; const nm = (f.title || '').trim().toLowerCase();
  return ((S_(sid) || {}).files || []).filter(x => d.lay[x.id] && d.lay[x.id].link && (d.lay[x.id].folder || '').trim().toLowerCase() === nm)
    .sort((a, b) => (d.lay[a.id].sort || 0) - (d.lay[b.id].sort || 0)); };
/* entries of a folder: files with the same grp are one entry (one or two PDFs) */
const entriesOf = (sid, f) => { const M = new Map(); linksOf(sid, f).forEach(x => { const g = (LK[sid].lay[x.id] || {}).grp || x.id; if (!M.has(g)) M.set(g, []); M.get(g).push(x); }); return [...M.values()]; };
async function loadLinks(sid, redraw) {
  try { const r = await AX.api.call('cbt_admin_files', 'get', { series_id: sid }); LK[sid] = { ok: !!(r && r.ok && r.v89), v107: !!(r && r.v107), v109: !!(r && r.v109), lay: (r && r.layout) || {} }; } catch (e) { LK[sid] = { ok: false, lay: {} }; }
  if (redraw && CUR && CUR.ctx.alive()) redraw();
}
const canM = () => AX.can('content', 'manage');
// folders closed by the admin on this device (Test studio › series); a search opens every folder
const SHUT = new Set(AX.ls.get('cx_fold_shut', []));
const foldShut = id => SHUT.has(String(id));
function foldToggle(id) { id = String(id); if (SHUT.has(id)) SHUT.delete(id); else SHUT.add(id); AX.ls.set('cx_fold_shut', [...SHUT].slice(-300)); }
const bySort = (a, b) => (+a.sort_order || 0) - (+b.sort_order || 0);

/* Google Drive link parser (pure). Any common form in, the SAME canonical link the student app already expects out:
   file → https://drive.google.com/file/d/<id>/view · Docs/Sheets/Slides → https://docs.google.com/<type>/d/<id>/edit.
   Only https on drive.google.com / docs.google.com is accepted (http:// on those two hosts is upgraded); folders are recognised but refused. */
function driveParse(raw) {
  const bad = err => ({ ok: false, err, kind: '', id: '', url: '' }), t = String(raw == null ? '' : raw).trim();
  if (!t) return bad('');
  if (/\s/.test(t)) return bad('This looks like more than one link. Paste one link per box.');
  let s = /^(drive|docs)\.google\.com\//i.test(t) ? 'https://' + t : t, u;
  try { u = new URL(s); } catch (e) { return bad('This is not a Google Drive link. It should start with https://drive.google.com/'); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return bad('This is not a Google Drive link. It should start with https://drive.google.com/');
  const host = u.hostname.toLowerCase();
  if (host !== 'drive.google.com' && host !== 'docs.google.com') return bad('Only drive.google.com or docs.google.com links are accepted.');
  const ID = '([A-Za-z0-9_-]{10,})', path = u.pathname.replace(/\/u\/\d+\//, '/');
  let m;
  if (host === 'docs.google.com') {
    m = new RegExp('^/(document|spreadsheets|presentation)/d/' + ID).exec(path);
    if (!m) return bad('This Google Docs link is not a document, sheet or slides link. Open the file and copy its Share link.');
    return { ok: true, kind: 'doc', id: m[2], url: 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/edit', err: '' };
  }
  if (new RegExp('^/drive/folders/' + ID).test(path) || /^\/drive\/folders\b/.test(path)) return bad('This is a folder link. Open the PDF inside the folder and copy that file’s link.');
  if (/^\/folderview\b/.test(path)) return bad('This is a folder link. Open the PDF inside the folder and copy that file’s link.');
  m = new RegExp('^/file/d/' + ID).exec(path) || (/^\/(open|uc)$/.test(path) && new RegExp('^' + ID + '$').exec(u.searchParams.get('id') || ''));
  if (m) return { ok: true, kind: 'file', id: m[1], url: 'https://drive.google.com/file/d/' + m[1] + '/view', err: '' };
  return bad('This Drive link has no file in it. Open the file in Google Drive and copy its Share link.');
}
AX.driveParse = driveParse;
const PRIV = 'Make sure the file is shared as “Anyone with the link → Viewer”, or students cannot open it.';

/* ---------- status of a test ---------- */
function status(t, prac) {
  const now = Date.now(), o = ms(t.opens_at), c = ms(t.closes_at), r = ms(t.result_at), p = prac && prac.has(String(t.id));
  if (t.active === false) return { k: 'draft', label: 'Draft', tone: '', icon: 'eyeOff', sub: 'Hidden from students' };
  if (o && now < o) return { k: 'sched', label: 'Scheduled', tone: 'info', icon: 'calendar', sub: 'Opens ' + fmt.dt(o) };
  if (c && now < c) return { k: 'live', label: 'Live now', tone: 'ok', icon: 'live', sub: 'Live till ' + fmt.dt(c), live: true };
  if (r && now < r) return { k: 'pending', label: 'Result pending', tone: 'gold', icon: 'clock', sub: 'Result ' + fmt.dt(r) };
  if (c) return { k: 'ended', label: 'Ended', tone: '', icon: 'checkCircle', sub: r ? 'Result out ' + fmt.dt(r) : 'Live ended ' + fmt.dt(c) };
  if (p) return { k: 'practice', label: 'Practice', tone: 'vio', icon: 'zap', sub: 'Instant answers' };
  return { k: 'open', label: 'Open', tone: 'pri', icon: 'play', sub: 'Students can start any time' };
}
const stPill = s => s.live ? h`<span class="pill ok"><span class="live-dot"></span> Live now</span>` : UI.pill(s.label, s.tone);
const FILTERS = [['all', 'All'], ['live', 'Live now'], ['sched', 'Scheduled'], ['pending', 'Result pending'], ['open', 'Open'], ['ended', 'Ended'], ['draft', 'Drafts'], ['practice', 'Practice'], ['attention', 'Need attention']];
const match = (t, f) => f === 'all' ? true : f === 'attention' ? (t.problems || 0) > 0 : f === 'practice' ? C.practice.has(String(t.id)) : status(t, C.practice).k === f;

AX.css('tests', `
.ts-tool{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:22px 0 14px}
.ts-tool .search{flex:1;min-width:200px;max-width:420px}
.ts-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:16px}
.ts-sc{display:flex;flex-direction:column;cursor:pointer;transition:transform var(--std) var(--ease),border-color var(--std)}
.ts-sc:hover{transform:translateY(-3px);border-color:var(--pri-line)}
.ts-sc.off .ts-cv{filter:saturate(.35)}
.ts-cv{--c:#14b8a6;position:relative;aspect-ratio:16/9;overflow:hidden;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 16%,var(--solid));color:var(--c)}
.ts-cv img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ts-mono{font-family:var(--font-display);font-size:38px;font-weight:600;color:var(--c);letter-spacing:-.02em}
.ts-cvp{position:absolute;left:10px;top:10px;right:10px;display:flex;gap:6px;flex-wrap:wrap;z-index:1}
.ts-cvp .pill{background:rgba(6,10,20,.6);color:#fff;border-color:rgba(255,255,255,.14);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.ts-sb{padding:14px 16px 10px;flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}
.ts-t{font-size:15.5px;font-weight:750;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ts-cnt{font-size:12.5px;color:var(--mut)}
.ts-sf{display:flex;align-items:center;gap:6px;padding:10px 12px 12px 16px;border-top:1px solid var(--line)}
.ts-new{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:250px;border:1.5px dashed var(--line-2);border-radius:var(--r-lg);color:var(--mut);background:transparent;font-weight:700;transition:border-color var(--fast),color var(--fast)}
.ts-new:hover{border-color:var(--pri);color:var(--pri)}
.ts-new .e-ic{width:48px;height:48px;border-radius:16px;display:grid;place-items:center;background:var(--pri-soft);color:var(--pri)}
.ts-hero{display:grid;grid-template-columns:minmax(0,340px) minmax(0,1fr)}
.ts-hero .ts-cv{aspect-ratio:auto;min-height:190px;height:100%}
.ts-hb{padding:18px 20px;display:flex;flex-direction:column;gap:12px;min-width:0}
@media (max-width:760px){.ts-hero{grid-template-columns:minmax(0,1fr)}.ts-hero .ts-cv{aspect-ratio:16/9;min-height:0}}
.ts-fold{margin-top:16px}
.ts-fold.empty .ts-fh{border-bottom:0}
.ts-top{display:flex;gap:14px;align-items:center;padding:12px}
.ts-top .ts-thumb{width:120px;flex:none;aspect-ratio:16/9;border-radius:12px}
.ts-top .ts-thumb .ts-cvp{display:none}.ts-top .ts-thumb .ts-mono{font-size:22px}
.ts-tb{display:flex;flex-direction:column;gap:8px;min-width:0}
.ts-nums{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:var(--mut)}
.ts-nums b{font-family:var(--font-display);font-size:18px;color:var(--tx);margin-right:4px}
.ts-sec{margin-top:16px}
.ts-sec:first-child{margin-top:0}
.ts-sech{padding:14px 16px 10px;border-bottom:1px solid var(--line)}
.ts-sech h3{font-size:15px;font-weight:700}
.ts-act{width:100%;border:0;border-top:1px solid var(--line);background:none;text-align:left;color:var(--tx);align-items:center;gap:12px}
.ts-act:first-child{border-top:0}
.ts-act[disabled]{opacity:.6;cursor:default}
.ts-ai{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:var(--hover);color:var(--pri);flex:none}
.ts-act b{display:block;font-size:14px}
.ts-av{display:block;font-size:12.5px;color:var(--mut);margin-top:2px;overflow-wrap:anywhere}
.ts-act.danger b,.ts-act.danger .ts-ai{color:var(--bad)}
@media (max-width:520px){.ts-top{align-items:flex-start}.ts-top .ts-thumb{width:84px}.ts-nums{gap:12px}}
.ts-fh{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 16px;border-bottom:1px solid var(--line);background:var(--solid-2);min-width:0}
.ts-fh .fi{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;background:var(--gold-soft);color:var(--gold);flex:none}
.ts-tr{cursor:pointer;align-items:center}
.ts-ic{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;flex:none;background:var(--hover);color:var(--mut)}
.ts-ic.ok{background:var(--ok-soft);color:var(--ok)}.ts-ic.info{background:var(--info-soft);color:var(--info)}.ts-ic.gold{background:var(--gold-soft);color:var(--gold)}.ts-ic.vio{background:var(--vio-soft);color:var(--vio)}.ts-ic.pri{background:var(--pri-soft);color:var(--pri)}
.ts-ta{display:flex;gap:2px;align-items:center;flex:none}
.ts-meta{font-size:12.5px;color:var(--mut);margin-top:2px;overflow-wrap:anywhere}
.ts-none{padding:14px 16px;font-size:13px;color:var(--faint)}
.ts-ro{display:flex;flex-direction:column;gap:6px}
.ts-ro .r{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 12px;border-radius:12px;border:1px solid var(--line);background:var(--solid-2)}
.ts-ro .r b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px}
.ts-ro .r .n{width:22px;color:var(--faint);font-weight:800;font-size:12px}
.ts-cvbox{border-radius:16px;overflow:hidden;border:1px solid var(--line)}
.ts-cvbox .ts-cv{aspect-ratio:16/9}
.ts-file{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--line)}
.ts-file:first-child{border-top:0}
@media (max-width:620px){.ts-ta .wide{display:none}.ts-tool .search{max-width:none}}
`);

/* ---------- module ---------- */
AX.mod({
  id: 'tests', title: 'Test studio', short: 'Tests', icon: 'layers', group: 'Tests & questions', order: 10, perm: 'content',
  sub: 'Series, folders and tests. Changes are live for students at once.',
  async render(ctx) {
    const p = ctx.parts;
    CUR = { ctx, view: p[0] === 's' && p[1] ? 'series' : p[0] === 'all' ? 'all' : p[0] === 'calendar' ? 'calendar' : p[0] === 'drafts' ? 'drafts' : p[0] === 'new' ? 'new' : 'library', sid: p[1] || null, tab: p[0] === 's' ? p[2] || 'tests' : '', q: '' };
    if (offT) offT();
    offT = AX.on('tests:changed', () => { if (!CUR || !CUR.ctx.alive()) { if (offT) { offT(); offT = null; } return; } draw(false); });
    if (!ctx.el.__w) {
      ctx.el.__w = 1;
      AX.act(ctx.el, ACTS);
      ctx.el.addEventListener('input', e => { if (e.target.id === 'ts-q') { CUR.q = e.target.value.trim().toLowerCase(); qSoon(); } if (e.target.id === 'ts-sq') { STU.f.q = e.target.value; STU.lim = 150; stuRefresh(); } });
      ctx.el.addEventListener('change', e => {   // series → Students: filters and the row checkboxes
        const t = e.target, f = { 'ts-sx': 'exam', 'ts-sc': 'cls', 'ts-sa': 'acc', 'ts-st': 'tried' }[t.id];
        if (f) { STU.f[f] = t.value; STU.lim = 150; stuRefresh(); }
        else if (t.classList && t.classList.contains('ts-sk')) { if (t.checked) STU.sel.add(t.dataset.id); else STU.sel.delete(t.dataset.id); stuRefresh(); }
      });
    }
    await draw(true);
  },
  async search(q) {
    if (!AX.can('content')) return [];
    const c = await AX.data.catalog(); if (!c || !c.ok) return [];
    const ser = id => (c.series.find(s => s.id === id) || {}).title || '';
    const out = c.series.filter(s => String(s.title).toLowerCase().includes(q)).slice(0, 5).map(s => ({ g: 'Series', title: s.title, sub: (s.is_free ? 'Free' : s.price_label || 'Paid') + ' · ' + fmt.plural(c.tests.filter(t => t.series_id === s.id).length, 'test'), icon: 'layers', go: '#/tests/s/' + s.id }));
    c.tests.filter(t => String(t.title).toLowerCase().includes(q)).slice(0, 8).forEach(t => { const st = status(t, c.practice); out.push({ g: 'Tests', title: t.title, sub: ser(t.series_id) + ' · ' + fmt.plural(t.questions || 0, 'question'), icon: 'fileText', tag: st.label, tone: st.tone, run: () => AX.openTest(t.id) }); });
    return out;
  },
  async attention() {
    if (!AX.can('content')) return [];
    const c = await AX.data.catalog(); if (!c || !c.ok) return [];
    const n = c.tests.filter(t => t.active !== false && (t.problems || 0) > 0).length;
    return n ? [{ title: fmt.plural(n, 'test') + ' with questions missing an answer', sub: 'Students cannot score those questions', count: n, go: '#/tests/all?f=attention', icon: 'alert', tone: 'gold' }] : [];
  }
});
AX.creates.push({ label: 'New test', icon: 'fileText', perm: ['content', 'manage'], run() { AX.openTest(null, CUR && CUR.view === 'series' ? { seriesId: CUR.sid } : {}); } });
AX.creates.push({ label: 'New series', icon: 'layers', perm: ['content', 'manage'], run() { AX.newSeries(); } });
AX.actions.push({ label: 'Open Test studio · all tests', icon: 'list', perm: ['content'], run() { AX.go('tests/all'); } });

const qSoon = AX.u.debounce(() => { if (CUR && CUR.ctx.alive()) draw(false, true); }, 160);
async function draw(skel, keepFocus) {
  const ctx = CUR.ctx;
  if (skel && CUR.view === 'new') { ctx.head({ title: 'New test series', crumb: 'New test series' }); AX.set(ctx.el, UI.skeleton(4)); }
  else if (skel) AX.set(ctx.el, h`${UI.skeleton(4, 'kpi')}<div class="mt16">${UI.skeleton(5)}</div>`);
  const cat = await AX.data.catalog();
  if (!ctx.alive()) return;
  if (!cat || !cat.ok) { ctx.head({ title: 'Test studio' }); AX.set(ctx.el, UI.errorBox(cat || {})); return; }
  C = cat; if (!C.practice) C.practice = new Set();
  await AX.lang.load();   // medium of each series + Hindi of each test (v41); an error only hides the badges
  if (!ctx.alive()) return;
  if (CUR.view === 'new') { if (AX.seriesNew) await AX.seriesNew.render(ctx, C, CUR.sid); return loadCovers(); }   // the six steps of a new series (m-series.js)
  const f = document.getElementById('ts-q'), had = keepFocus && f && document.activeElement === f, pos = had ? f.selectionStart : 0;
  if (CUR.view === 'series') vSeries(ctx); else if (CUR.view === 'all') vAll(ctx); else if (CUR.view === 'calendar') vCal(ctx); else if (CUR.view === 'drafts') vDrafts(ctx); else if (UI.isPhone()) pLib(ctx); else vLib(ctx);
  if (had) { const n = document.getElementById('ts-q'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} } }
  const ph = document.getElementById('ax-ph');
  if (ph && !ph.__w) { ph.__w = 1; AX.act(ph, ACTS); }
  loadCovers();
}
const tabs = () => UI.isPhone() ? [{ id: 'library', title: 'Series', href: '#/tests' }, { id: 'all', title: 'All tests', href: '#/tests/all' }, { id: 'calendar', title: 'Calendar', href: '#/tests/calendar' }, canM() && { id: 'drafts', title: 'Drafts', href: '#/tests/drafts' }].filter(Boolean)
  : [{ id: 'library', title: 'Library', icon: 'layers', href: '#/tests' }, { id: 'all', title: 'All tests', icon: 'list', href: '#/tests/all' }, { id: 'calendar', title: 'Calendar', icon: 'calendar', href: '#/tests/calendar' }];
const testsOf = (sid, fid) => C.tests.filter(t => t.series_id === sid && (fid === undefined || (t.folder_id || null) === (fid || null))).sort(bySort);

/* ---------- library ---------- */
// a series that is hidden and was never used by a student = a draft: it opens at the step where it was left
const isDraft = s => !!s && s.active === false && !testsOf(s.id).some(t => (t.results || 0) > 0);
// phones: one tidy row per series (computers: vLib below)
const PTONE = ['lav', 'grn', 'blue', 'pink', 'yel', 'vio'];
let LF = 'all';
const LFS = [['all', 'All series'], ['live', 'Live'], ['paid', 'Paid'], ['free', 'Free'], ['draft', 'Draft or hidden']];
const lfOk = s => LF === 'live' ? s.active !== false : LF === 'paid' ? !s.is_free : LF === 'free' ? s.is_free || s.price_label === 'Free enrolment' : LF === 'draft' ? s.active === false : true;
function pRow(s, i) {
  const T = testsOf(s.id), st = T.map(t => status(t, C.practice)), live = st.filter(x => x.k === 'live').length, sch = st.filter(x => x.k === 'sched').length, fix = T.filter(t => (t.problems || 0) > 0).length, F = C.folders.filter(f => f.series_id === s.id).length, c = COV.get(s.id);
  return h`<div class="pk-c ts-pr ts-rise" style="--n:${Math.min(i, 8)}"><button type="button" class="ts-pb" data-act="openS" data-id="${s.id}"><span class="pk-i pk-${PTONE[i % 6]}" data-cv="${s.id}">${c ? h`<img src="${c}" alt="">` : h`<span class="ts-mono">${icon('layers', 21)}</span>`}</span>
      <span class="g"><b>${s.title}</b><small>${fmt.plural(T.length, 'test')}${F ? ' · ' + fmt.plural(F, 'folder') : ''}</small>
        <span class="row gap6 wrap">${s.active === false ? UI.pill(isDraft(s) ? 'Draft' : 'Hidden') : UI.pill('Live', 'ok')}${s.is_free ? UI.pill('Free') : s.price_label ? UI.pill(s.price_label) : ''}${live ? h`<span class="pill ok"><span class="live-dot"></span> ${live} live now</span>` : ''}${sch ? UI.pill(sch + ' scheduled', 'info') : ''}${fix ? UI.pill(fix + ' to fix', 'warn') : ''}${AX.lang.mode(s.id) === 'bi' ? UI.pill('+ हिंदी', 'vio') : ''}</span></span></button>
    <button type="button" class="ibtn sm" data-act="sMenu" data-id="${s.id}" aria-label="More for ${s.title}">${icon('moreV', 17)}</button></div>`;
}
function pHead(ctx, tab, lead) {
  ctx.head({ title: 'Test studio', lead, tabs: tabs(), tab,
    actions: h`<button class="ibtn line" data-act="libMore" aria-label="More">${icon('moreV', 18)}</button>${canM() ? h`<button class="btn pri" data-act="newSeries">${icon('plus', 16)} New series</button>` : ''}` });
}
function pLib(ctx) {
  const m = canM(), T = C.tests, q = CUR.q, st = T.map(t => status(t, C.practice));
  pHead(ctx, 'library', C.series.length + ' series, ' + fmt.plural(T.length, 'test'));
  const ser = C.series.slice().sort(bySort).filter(s => lfOk(s) && (!q || (s.title + ' ' + (s.description || '')).toLowerCase().includes(q) || T.some(t => t.series_id === s.id && t.title.toLowerCase().includes(q))));
  const sched = st.filter(s => s.k === 'sched').length, draftN = T.filter(t => t.active === false).length, fix = T.filter(t => (t.problems || 0) > 0).length;
  const num = (l, v, go) => h`<a class="pk-r" href="${go}"><span class="g"><b>${l}</b></span><b>${fmt.num(v)}</b>${icon('chevR', 16)}</a>`;
  AX.set(ctx.el, h`<div class="pk"><div class="ts-ps">${icon('search', 18)}<input id="ts-q" type="search" placeholder="Search series or test" value="${CUR.q}" autocomplete="off" aria-label="Search series or test"><button type="button" class="ibtn sm ${LF !== 'all' ? 'on' : ''}" data-act="libFilter" aria-label="Filter series">${icon('filter', 18)}</button></div>
    ${LF !== 'all' ? h`<div><button type="button" class="chip on" data-act="libAll">${LFS.find(x => x[0] === LF)[1]} ${icon('x', 13)}</button></div>` : ''}
    ${m && !q && AX.seriesNew && AX.seriesNew.local() ? h`<div class="pk-c ts-pr"><button type="button" class="ts-pb" data-act="newSeries"><span class="pk-i pk-yel">${icon('edit', 20)}</span><span class="g"><b>${AX.seriesNew.local()}</b><small>Not saved yet, kept on this phone</small><span class="row gap6">${UI.pill('Draft')}</span></span>${icon('chevR', 17)}</button></div>` : ''}
    ${join(ser, pRow)}
    ${ser.length ? '' : h`<div class="card">${C.series.length ? UI.empty({ icon: 'search', title: 'Nothing matches', text: 'Try another name or filter.' }) : UI.empty({ icon: 'layers', title: 'No series yet', text: 'Make your first test series. Six short steps, all in one place.', action: m ? h`<button class="btn pri" data-act="newSeries">${icon('plus', 16)} New series</button>` : '' })}</div>`}
    <details class="pk-c ts-num"><summary class="pk-h">Numbers <span class="xs mut">questions, scheduled, to fix</span>${icon('chevD', 16)}</summary>
      ${num('Questions', T.reduce((a, t) => a + (t.questions || 0), 0), '#/tests/all')}${num('Published tests', T.length - draftN, '#/tests/all')}${num('Active series', C.series.filter(s => s.active !== false).length, '#/tests')}${num('Hidden tests', draftN, '#/tests/all?f=draft')}${num('Scheduled', sched, '#/tests/calendar')}${num('Need attention', fix, '#/tests/all?f=attention')}</details></div>`);
}
const devDrafts = () => canM() ? AX.testDrafts().filter(d => !d.id || C.tests.some(t => t.id === d.id)) : [];
function vDrafts(ctx) {
  const D = devDrafts(), S = C.series.filter(s => s.active === false).sort(bySort), T = C.tests.filter(t => t.active === false), loc = AX.seriesNew && AX.seriesNew.local();
  pHead(ctx, 'drafts', 'Only you see these');
  const box = (t, b) => h`<section><div class="pk-h">${t}</div>${b}</section>`;
  AX.set(ctx.el, h`<div class="pk">${loc || S.length ? box('Series not live', h`<div class="pk">${loc ? h`<div class="pk-c ts-pr"><button type="button" class="ts-pb" data-act="newSeries"><span class="pk-i pk-yel">${icon('edit', 20)}</span><span class="g"><b>${loc}</b><small>Not saved yet, kept on this phone</small></span>${icon('chevR', 17)}</button></div>` : ''}${join(S, pRow)}</div>`) : ''}
    ${D.length ? box('Tests on this phone', h`<div class="pk-c">${join(D, d => h`<div class="pk-r"><span class="g"><b>${d.title}</b><small>${d.id ? 'Changes to a published test' : 'New test'} · ${fmt.plural(d.count, 'question')} · ${fmt.ago(d.at)}</small></span><button class="btn xs ghost" data-act="dropDraft" data-k="${d.key}">Discard</button><button class="btn xs soft" data-act="draft" data-k="${d.key}" data-id="${d.id || ''}">Continue</button></div>`)}</div>`) : ''}
    ${T.length ? box('Hidden tests', h`<div class="card pad0"><div class="list">${join(T, t => testRow(t, true))}</div></div>`) : ''}
    ${loc || S.length || D.length || T.length ? '' : h`<div class="card">${UI.empty({ icon: 'check', title: 'No drafts', text: 'Everything you made is live.' })}</div>`}</div>`);
}
AX.css('ts-phone', `
.ts-ps{display:flex;align-items:center;gap:10px;min-height:50px;padding:0 8px 0 16px;border-radius:999px;background:var(--mglass);border:1px solid var(--mglass-brd);box-shadow:var(--shadow-sm);color:var(--mut)}
.ts-ps input{flex:1;min-width:0;border:0;background:none;font:inherit;font-size:16px;color:var(--tx);outline:0}.ts-ps:focus-within{border-color:var(--ink)}.ts-ps .ibtn.on{background:var(--ink);color:var(--on-ink)}
.ts-pr{display:flex;align-items:center;padding:0 8px 0 0}.ts-pb{flex:1;min-width:0;display:flex;align-items:center;gap:13px;padding:15px 0 15px 15px;border:0;background:none;font:inherit;text-align:left;color:var(--tx);transition:opacity .16s var(--ease)}.ts-pb:active{opacity:.6}
.ts-pb .pk-i{width:48px;height:48px;border-radius:15px;overflow:hidden}.ts-pb .pk-i svg{width:21px;height:21px}.ts-pb .pk-i img{width:100%;height:100%;object-fit:cover}.ts-pb .pk-i .ts-mono{all:unset;display:grid;place-items:center}
.ts-pb .g{flex:1;min-width:0}.ts-pb .g>b{display:block;font-size:15.5px;font-weight:600;line-height:1.3;overflow-wrap:anywhere}.ts-pb .g>small{display:block;margin:1px 0 7px;font-size:13px;color:var(--mut)}
@media (max-width:759px){#ax-ph:has([data-act=libMore],[data-act=swX]){flex-wrap:nowrap}#ax-ph:has([data-act=libMore],[data-act=swX]) .pa{width:auto;flex:none;margin-left:auto;flex-wrap:nowrap}#ax-ph:has([data-act=libMore],[data-act=swX]) .pt{flex:1 1 0;min-width:0}#ax-ph:has([data-act=libMore]) h1{white-space:nowrap}#ax-ph:has([data-act=shareS]){flex-wrap:wrap}#ax-ph:has([data-act=shareS]) .pt{flex:1 1 100%}#ax-ph:has([data-act=shareS]) h1{font-size:22px}#ax-ph:has([data-act=shareS]) .pa{width:auto;margin-left:0}#ax-ph:has([data-act=libMore],[data-act=swX]) .pa .ibtn{border-radius:50%}}
.ts-num summary{list-style:none;cursor:pointer}.ts-num summary::-webkit-details-marker{display:none}.ts-num summary svg{margin-left:auto}.ts-num[open] summary svg{transform:rotate(180deg)}
@media (prefers-reduced-motion:no-preference){.ts-rise{animation:tsRise .38s var(--ease) backwards;animation-delay:calc(var(--n)*35ms)}@keyframes tsRise{from{opacity:0;transform:translateY(10px)}}}
`);
function vLib(ctx) {
  const m = canM();
  ctx.head({ title: 'Test studio', sub: 'Create, organize and maintain Aspiron’s learning and assessment content. Series → folders → tests; changes are live for students at once.', tabs: tabs(), tab: 'library',
    actions: m ? h`<button class="btn" data-act="newSeries">${icon('plus', 16)} New series</button><button class="btn pri" data-act="newTest">${icon('fileText', 16)} New test</button>` : '' });
  const T = C.tests, st = T.map(t => status(t, C.practice));
  const live = st.filter(s => s.k === 'live').length, sched = st.filter(s => s.k === 'sched').length, att = T.filter(t => (t.problems || 0) > 0).length;
  const q = CUR.q, ser = C.series.slice().sort(bySort).filter(s => !q || (s.title + ' ' + (s.description || '')).toLowerCase().includes(q) || T.some(t => t.series_id === s.id && t.title.toLowerCase().includes(q)));
  const drafts = m ? AX.testDrafts().filter(d => !d.id || T.some(t => t.id === d.id)) : [];
  const pub = T.filter(t => t.active !== false), draftN = T.length - pub.length;
  AX.set(ctx.el, h`<div class="kpis ts-k">
      ${UI.kpi({ label: 'Total Questions', value: fmt.num(T.reduce((a, t) => a + (t.questions || 0), 0)), icon: 'list', foot: 'in ' + fmt.plural(T.length, 'test') })}
      ${UI.kpi({ label: 'Published Tests', value: fmt.num(pub.length), icon: 'fileText', tone: 'info', foot: 'visible to students', go: '#/tests/all' })}
      ${UI.kpi({ label: 'Active Test Series', value: fmt.num(C.series.filter(s => s.active !== false).length), icon: 'layers', foot: C.series.filter(s => s.is_free).length + ' free · ' + C.series.filter(s => !s.is_free).length + ' paid' })}
      ${UI.kpi({ label: 'Draft Content', value: fmt.num(draftN + drafts.length), icon: 'eyeOff', tone: draftN ? 'warn' : '', foot: fmt.plural(draftN, 'hidden test') + (drafts.length ? ' · ' + drafts.length + ' on this device' : ''), go: '#/tests/all?f=draft' })}
      ${UI.kpi({ label: 'Scheduled', value: fmt.num(sched), icon: 'calendar', tone: 'vio', foot: live ? live + ' live now' : 'see the calendar', go: '#/tests/calendar' })}
      ${UI.kpi({ label: 'Need attention', value: att, icon: 'alert', tone: att ? 'bad' : '', foot: att ? 'questions without an answer' : 'all complete', go: '#/tests/all?f=attention' })}
    </div>
    ${drafts.length ? h`<div class="card pad0 mt16"><div class="card-h" style="padding:14px 16px 4px">${icon('history')}<h3>Unpublished drafts on this device</h3><span class="grow"></span><span class="xs mut">Kept automatically</span></div><div class="list">${join(drafts, d => h`<div class="li"><span class="ts-ic gold">${icon('edit', 17)}</span><div class="grow"><div class="t ell">${d.title}</div><div class="s">${d.id ? 'Changes to a published test' : 'New test'} · ${fmt.plural(d.count, 'question')} · saved ${fmt.ago(d.at)}</div></div><button class="btn xs ghost" data-act="dropDraft" data-k="${d.key}">Discard</button><button class="btn xs soft" data-act="draft" data-k="${d.key}" data-id="${d.id || ''}">Continue</button></div>`)}</div></div>` : ''}
    <div class="ts-tool"><div class="inp-wrap search">${icon('search', 16)}<input class="inp sm" id="ts-q" type="search" placeholder="Find a series or test…" value="${CUR.q}" autocomplete="off" aria-label="Find a series or test"></div><span class="grow"></span>
      <button class="btn sm ghost" data-act="amsgAll">${icon('msg', 15)} Approval messages</button>${m && C.series.length > 1 ? h`<button class="btn sm ghost" data-act="reorderS">${icon('sort', 15)} Reorder series</button>` : ''}</div>
    ${C.series.length ? h`<div class="ts-grid">${join(ser, card)}${m && !q ? h`<button class="ts-new" data-act="newSeries"><span class="e-ic">${icon('plus', 22)}</span>New series<span class="xs mut" style="font-weight:600">e.g. NEET Test Series 2027</span></button>` : ''}</div>
      ${!ser.length ? h`<div class="card">${UI.empty({ icon: 'search', title: 'Nothing matches', text: 'Try another name.' })}</div>` : ''}`
      : h`<div class="card">${UI.empty({ icon: 'layers', title: 'No series yet', text: 'Create your first series, for example “NEET Test Series”. Then add folders and tests to it.', action: m ? h`<button class="btn pri" data-act="newSeries">${icon('plus', 16)} Create a series</button>` : '' })}</div>`}
    <div class="card row wrap mt24"><span class="ts-ic pri">${icon('globe', 18)}</span><div class="grow"><b>Student website</b><div class="xs mut mono ell">${siteUrl()}</div></div>${UI.copyBtn(siteUrl(), 'Copy')}<a class="btn xs soft" href="https://wa.me/?text=${encodeURIComponent((AX.cfg.SITE_NAME || 'Test series') + '\n' + siteUrl())}" target="_blank" rel="noopener">${icon('whatsapp', 13)} WhatsApp</a></div>`);
}
AX.css('ts-cal', `
.ts-k{grid-template-columns:repeat(6,minmax(0,1fr))}@media (max-width:1280px){.ts-k{grid-template-columns:repeat(3,minmax(0,1fr))}}@media (max-width:759px){.ts-k{grid-template-columns:repeat(2,minmax(0,1fr))}}
.cal-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:10px}.cal-mt{min-width:150px;text-align:center;font-size:15px}
.cal-g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));overflow:hidden}
.cal-h{padding:8px 10px;font-size:11.5px;font-weight:600;color:var(--mut);border-bottom:1px solid var(--line)}
.cal-c{min-height:104px;padding:6px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:3px;min-width:0}
.cal-c:nth-child(7n){border-right:0}.cal-c.out{background:var(--solid-2)}.cal-c.today .cal-d{background:var(--pri);color:var(--pri-ink)}
.cal-d{align-self:flex-start;font-size:12px;font-weight:600;min-width:22px;height:22px;border-radius:11px;display:grid;place-items:center;padding:0 5px}
.cal-ev{display:flex;align-items:center;gap:5px;width:100%;border:0;background:var(--solid-2);border-radius:6px;padding:2px 6px;font-size:11.5px;color:var(--tx);cursor:pointer;text-align:left;min-width:0}
.cal-ev:hover{background:var(--hover)}.cal-ev i,.cal-k i{width:6px;height:6px;border-radius:50%;flex:none;background:var(--mut);display:inline-block}
.cal-ev.ok i,.cal-k.ok i{background:var(--ok)}.cal-ev.warn i,.cal-k.warn i{background:var(--warn)}.cal-ev.info i,.cal-k.info i{background:var(--info)}
.cal-k{display:inline-flex;align-items:center;gap:5px}
.cal-dt{display:flex;flex-direction:column;align-items:center;width:40px;flex:none}.cal-dt b{font-size:17px}.cal-dt small{font-size:11px;color:var(--mut)}
`);
function card(s) {
  const T = C.tests.filter(t => t.series_id === s.id), st = T.map(t => status(t, C.practice)), F = C.folders.filter(f => f.series_id === s.id);
  const live = st.filter(x => x.k === 'live').length, sch = st.filter(x => x.k === 'sched').length, pr = T.filter(t => (t.problems || 0) > 0).length, dr = st.filter(x => x.k === 'draft').length;
  return h`<article class="card pad0 ts-sc ${s.active === false ? 'off' : ''}" data-act="openS" data-id="${s.id}" tabindex="0" aria-label="${s.title}">
    ${cover(s)}
    <div class="ts-sb"><div class="ts-t">${s.title}</div>${s.description ? h`<div class="xs mut ell">${s.description}</div>` : ''}
      <div class="ts-cnt">${fmt.plural(F.length, 'folder')} · ${fmt.plural(T.length, 'test')} · ${fmt.num(T.reduce((a, t) => a + (t.questions || 0), 0))} questions</div>
      <div class="row gap6 wrap">${live ? h`<span class="pill ok"><span class="live-dot"></span> ${live} live</span>` : ''}${sch ? UI.pill(sch + ' scheduled', 'info') : ''}${dr ? UI.pill(dr + ' draft' + (dr > 1 ? 's' : '')) : ''}${pr ? UI.pill(pr + ' to fix', 'warn') : ''}${(s.files || []).length ? UI.pill(fmt.plural(s.files.length, 'file'), '') : ''}${AX.lang.mode(s.id) === 'bi' ? UI.pill('English + हिंदी', 'vio') : ''}</div></div>
    <div class="ts-sf">${canM() ? h`<button class="btn xs soft" data-act="newTestIn" data-sid="${s.id}">${icon('plus', 13)} Test</button>` : ''}<span class="grow"></span><span class="xs mut">Open ${icon('chevR', 13)}</span>
      <button class="ibtn sm" data-act="sMenu" data-id="${s.id}" aria-label="More for ${s.title}">${icon('moreV', 16)}</button></div></article>`;
}
function cover(s, cls) {
  const c = COV.get(s.id);
  return h`<div class="ts-cv ${cls || ''}" style="--c:${AX.u.hue(s.id)}" data-cv="${s.id}">${c ? h`<img src="${c}" alt="">` : h`<span class="ts-mono">${AX.u.initials(s.title)}</span>`}
    <div class="ts-cvp">${s.is_free ? UI.pill('Free', 'ok') : UI.pill(s.price_label || 'Paid', 'gold')}${s.active === false ? UI.pill(isDraft(s) ? 'Draft' : 'Hidden') : ''}</div></div>`;
}
let covBusy = false;
async function loadCovers() {
  if (covBusy || !C) return; covBusy = true;
  try {
    for (const s of C.series) {
      if (!s.has_cover || COV.has(s.id)) continue;
      if (!document.querySelector('[data-cv="' + s.id + '"]')) continue;
      const r = await AX.api.rpc('cbt_admin_series_cover', { p_series: s.id });
      const d = r && r.ok && typeof r.cover === 'string' && r.cover.startsWith('data:image') ? r.cover : '';
      COV.set(s.id, d);
      if (d) paintCover(s.id);
    }
  } finally { covBusy = false; }
}
function paintCover(sid) {
  const d = COV.get(sid);
  document.querySelectorAll('[data-cv="' + sid + '"]').forEach(el => {
    const old = el.querySelector('img,.ts-mono'); if (old) old.remove();
    if (d) { const i = document.createElement('img'); i.src = d; i.alt = ''; el.prepend(i); }
    else { const sp = document.createElement('span'); sp.className = 'ts-mono'; const s = C.series.find(x => x.id === sid); sp.textContent = AX.u.initials(s ? s.title : ''); el.prepend(sp); }
  });
}

/* ---------- one series ---------- */
// one list of everything you can change about a series: the Settings / Messages tabs and the ⋮ menu of a series card
// are drawn from it, so a new action shows up in both places. `val` = what it is set to now (from data already loaded).
function sActs(s) {
  const m = canM(), msg = AX.can('messaging', 'manage'), T = testsOf(s.id), L = AX.lang.last();
  const bi = AX.lang.mode(s.id) === 'bi', ready = T.filter(t => AX.lang.state(t.id) === 'ready').length, nf = (s.files || []).length;
  const todo = T.filter(t => t.active !== false && AX.lang.state(t.id) !== 'ready').length;
  return [
    m && { g: 'settings', act: 'editS', icon: 'edit', label: 'Name, price & visibility', val: [s.is_free ? 'Free for every student' : 'Students need access · ' + (s.price_label || 'unlock per student'), s.active === false ? 'hidden from students' : 'visible to students', 'order ' + (s.sort_order || 0)].join(' · ') },
    m && { g: 'settings', act: 'media', icon: 'image', label: 'Cover photo & files', val: (s.has_cover ? 'Cover photo set' : 'No cover photo') + ' · ' + (nf ? fmt.plural(nf, 'file') + ' (' + s.files.map(f => f.title).slice(0, 3).join(', ') + (nf > 3 ? '…' : '') + ')' : 'no schedule / syllabus files') },
    m && { g: 'settings', act: 'sMedium', icon: 'globe', label: 'Medium (English / हिंदी)', val: !L.ok ? (L.error === 'missing' ? 'Run supabase_v41_medium.sql in Supabase to turn it on' : 'Could not load') : (bi ? 'English + हिंदी' : 'English only') + ' · ' + ready + ' of ' + fmt.plural(T.length, 'test') + ' ready in Hindi' + (bi && todo ? ' · ' + todo + ' still English only (Hindi students get them in English)' : ''), off: !L.ok },
    m && { g: 'settings', act: 'arrangeRes', icon: 'sort', label: 'Order of Resources folders', val: 'Schedule, syllabus, notes and answer keys in the student app' },
    ...(UI.isPhone() && AX.can('store') ? [
      { g: 'sale', act: 'sPage', icon: 'compass', label: 'Series page', val: 'Dates, upgrade plans, video, FAQ, name style, syllabus' },
      { g: 'sale', act: 'sCard', icon: 'store', label: 'Store card', val: 'Short line, colour, photo, schedule, pre-booking' },
      { g: 'sale', act: 'sDemo', icon: 'fileText', label: 'Demo tests & full description', val: 'What students open before they buy' },
      { g: 'sale', act: 'sTags', icon: 'filter', label: 'Exam, class & subject', val: 'Which filters show this series' },
      { g: 'sale', act: 'sCoup', icon: 'tag', label: 'Coupons', val: 'Codes that work on this series' }] : []),
    { g: 'messages', act: 'amsg', icon: 'msg', label: 'Approval message & Telegram link', val: 'Sent to the student when you approve an order for this series' },
    { g: 'messages', act: 'ann', icon: 'bell', label: 'Announcements (buyers only)', val: 'Inside the series, seen only by students who have it' },
    msg && { g: 'messages', act: 'sNotice', icon: 'bell', label: 'Notice to this series', val: 'Shown on the Home screen of students who have it' },
    msg && { g: 'messages', act: 'sPush', icon: 'send', label: 'Phone notification', val: 'A notification on the phones of students who have it' },
    m && { g: 'danger', act: 'delS', icon: 'trash', label: 'Delete series', val: 'Deletes its folders and tests. Past results are kept.', tone: 'danger' }
  ].filter(Boolean);
}
const actRow = (x, sid) => h`<button type="button" class="li click ts-act ${x.tone || ''}" data-act="${x.act}" data-id="${sid}" ${x.off ? raw('disabled') : ''}>
  <span class="ts-ai">${icon(x.icon, 18)}</span><span class="grow"><b>${x.label}</b><span class="ts-av">${x.val}</span></span>${icon('chevR', 16)}</button>`;
const SEC = { sale: ['Store & series page', ''], settings: ['Series settings', 'What students see and how the series is sold'], messages: ['Messages to students', 'Who gets each message is said under it'], danger: ['Danger zone', ''] };
function actCards(A, sid, groups) {
  return join(groups.filter(g => A.some(x => x.g === g)), g => h`<section class="card pad0 ts-sec"><div class="ts-sech"><h3>${SEC[g][0]}</h3>${SEC[g][1] ? h`<div class="xs mut">${SEC[g][1]}</div>` : ''}</div>
    <div class="list">${join(A.filter(x => x.g === g), x => actRow(x, sid))}</div></section>`);
}

function vSeries(ctx) {
  const s = C.series.find(x => x.id === CUR.sid), m = canM();
  if (!s) { ctx.head({ title: 'Series not found', crumb: 'Not found' }); return AX.set(ctx.el, h`<div class="card">${UI.empty({ icon: 'layers', title: 'This series is not here any more', text: 'It may have been deleted.', action: h`<a class="btn" href="#/tests">${icon('arrowL', 15)} Back to the library</a>` })}</div>`); }
  const F = C.folders.filter(f => f.series_id === s.id).sort(bySort), T = testsOf(s.id), root = T.filter(t => !t.folder_id || !F.some(f => f.id === t.folder_id));
  if (!LK[s.id] && canM()) { LK[s.id] = { ok: false, lay: {}, loading: true }; loadLinks(s.id, () => vSeries(ctx)); }
  const A = sActs(s), base = '#/tests/s/' + s.id;
  const TABS = [{ id: 'tests', title: 'Tests', icon: 'fileText', href: base },
    A.some(x => x.g === 'settings') && { id: 'settings', title: 'Settings', icon: 'settings', href: base + '/settings' },
    AX.can('students') && { id: 'students', title: 'Students', icon: 'users', href: base + '/students' },
    { id: 'messages', title: 'Messages', icon: 'msg', href: base + '/messages' }].filter(Boolean);
  const tab = TABS.some(t => t.id === CUR.tab) ? CUR.tab : 'tests';
  ctx.head({ title: s.title, crumb: s.title, sub: s.description || (s.is_free ? 'Free series' : 'Needs access · ' + (s.price_label || '')), tabs: TABS, tab, crumbTab: false,   // the trail stays “Test studio › series”; the tab strip shows the tab
    actions: h`<button class="btn" data-act="shareS" data-id="${s.id}">${icon('link', 16)} Share</button>${m ? h`<button class="btn" data-act="editS" data-id="${s.id}">${icon('edit', 16)} Edit</button><button class="btn pri" data-act="newTestIn" data-sid="${s.id}">${icon('plus', 16)} New test</button>` : ''}` });
  const st = T.map(t => status(t, C.practice)), nLive = st.filter(x => x.k === 'live').length, nSch = st.filter(x => x.k === 'sched').length;
  const top = h`<div class="card ts-top">${cover(s, 'ts-thumb')}<div class="ts-tb">
      <div class="row wrap gap6">${s.is_free ? UI.pill('Free for every student', 'ok') : UI.pill('Needs access · ' + (s.price_label || 'unlock per student'), 'gold')}${s.active === false ? UI.pill('Hidden from students', 'warn') : UI.pill('Visible to students', 'pri')}${nLive ? h`<span class="pill ok"><span class="live-dot"></span> ${nLive} live now</span>` : ''}${nSch ? UI.pill(nSch + ' scheduled', 'info') : ''}</div>
      <div class="ts-nums"><span><b>${T.length}</b> tests</span><span><b>${F.length}</b> folders</span><span><b>${fmt.num(T.reduce((a, t) => a + (t.questions || 0), 0))}</b> questions</span><span><b>${fmt.num(T.reduce((a, t) => a + (t.results || 0), 0))}</b> attempts</span></div>${m && isDraft(s) ? h`<button class="btn sm pri mt12" data-act="goLive" data-id="${s.id}">${icon('zap', 15)} Finish and go live</button>` : ''}</div></div>`;
  if (tab === 'settings') return AX.set(ctx.el, actCards(A, s.id, ['settings', 'sale', 'danger']));
  if (tab === 'students') return vStudents(ctx, s);
  if (tab === 'messages') return AX.set(ctx.el, h`${actCards(A, s.id, ['messages'])}${AX.can('messaging', 'manage') ? '' : h`<div class="xs mut mt12">Notices and phone notifications need the Messages · manage permission.</div>`}`);
  const q = CUR.q, fT = list => q ? list.filter(t => t.title.toLowerCase().includes(q)) : list;
  AX.set(ctx.el, h`${top}
    <div class="ts-tool">${T.length > 3 ? h`<div class="inp-wrap search">${icon('search', 16)}<input class="inp sm" id="ts-q" type="search" placeholder="Find a test in this series…" value="${CUR.q}" autocomplete="off" aria-label="Find a test"></div>` : h`<span class="grow"></span>`}
      ${m ? h`<button class="btn sm" data-act="newFolder" data-sid="${s.id}">${icon('folder', 15)} New folder</button>${F.length > 1 ? h`<button class="btn sm ghost" data-act="reorderF" data-sid="${s.id}">${icon('sort', 15)} Reorder folders</button>` : ''}` : ''}</div>
    ${!T.length && !F.length ? h`<div class="card">${UI.empty({ icon: 'fileText', title: 'Nothing here yet', text: 'Add a folder (for example “Phase 1” or “Day 1”) or create the first test.', action: m ? h`<div class="row wrap" style="justify-content:center"><button class="btn pri" data-act="newTestIn" data-sid="${s.id}">${icon('plus', 16)} New test</button><button class="btn" data-act="newFolder" data-sid="${s.id}">${icon('folder', 16)} New folder</button></div>` : '' })}</div>` : ''}
    ${join(F, f => { const all = testsOf(s.id, f.id), ft = fT(all); if (q && !ft.length) return ''; const nr = entriesOf(s.id, f).length, shut = !q && foldShut(f.id);
      return h`<section class="card pad0 ts-fold ${all.length || nr ? '' : 'empty'} ${shut ? 'shut' : ''}"><div class="ts-fh">
        <button class="ts-fx" data-act="fToggle" data-id="${f.id}" aria-expanded="${shut ? 'false' : 'true'}" aria-label="${shut ? 'Open' : 'Close'} folder ${f.title}"><span class="ts-chev">${icon('chevD', 16)}</span><span class="fi">${icon('folder', 17)}</span>
          <span class="ts-fn"><b>${f.title}</b>${f.active === false ? UI.pill('Hidden', 'warn') : ''}<span class="xs mut">${all.length ? fmt.plural(all.length, 'test') : 'No tests yet'}${nr ? ' · ' + fmt.plural(nr, 'resource') : ''}</span></span></button>
        <span class="ts-fa">${m ? h`<button class="btn xs soft" data-act="newTestIn" data-sid="${s.id}" data-fid="${f.id}" aria-label="New test in ${f.title}" title="New test">${icon('plus', 13)}<span class="lbx">Test</span></button><button class="btn xs soft" data-act="fLink" data-id="${f.id}" aria-label="Add a resource (Google Drive PDF) to ${f.title}" title="Add a resource">${icon('link', 13)}<span class="lbx">Resource</span></button>` : ''}<button class="ibtn sm" data-act="fMenu" data-id="${f.id}" aria-label="More for folder ${f.title}">${icon('moreV', 16)}</button></span></div>
      ${shut ? '' : h`${linkRows(s.id, f, m)}${ft.length ? h`<div class="list">${join(ft, t => testRow(t))}</div>` : all.length || nr ? '' : h`<div class="ts-none">Empty folder. Add a test or a resource.</div>`}`}</section>`; })}
    ${root.length && fT(root).length ? h`<section class="card pad0 ts-fold"><div class="ts-fh"><span class="fi" style="background:var(--pri-soft);color:var(--pri)">${icon('fileText', 17)}</span><div class="grow"><b>${F.length ? 'Not in a folder' : 'Tests'}</b><div class="xs mut">${fmt.plural(root.length, 'test')}</div></div>${m && root.length > 1 ? h`<button class="btn xs ghost" data-act="reorderT" data-sid="${s.id}" data-fid="">${icon('sort', 13)} Reorder</button>` : ''}</div>
      <div class="list">${join(fT(root), t => testRow(t))}</div></section>` : ''}`);
}

/* ---------- series → Students (v132): who has this series; give or remove it for many students at once ---------- */
const STU = { sid: null, rows: null, err: null, sel: new Set(), f: { q: '', exam: '', cls: '', acc: '', tried: '' }, busy: false, lim: 150 };
const stuMatch = x => { const f = STU.f, q = f.q.trim().toLowerCase();
  return (!q || String(x.name || '').toLowerCase().includes(q) || String(x.mobile || '').includes(q.replace(/\D/g, '') || '\u0000'))
    && (!f.exam || (f.exam === '-' ? !x.exam : String(x.exam).toLowerCase() === f.exam.toLowerCase()))
    && (!f.cls || (f.cls === '-' ? !x.cls : x.cls === f.cls)) && (!f.acc || (f.acc === 'has') === !!x.has) && (!f.tried || (f.tried === 'yes') === !!x.tried); };
async function vStudents(ctx, s) {
  if (STU.sid !== s.id) Object.assign(STU, { sid: s.id, rows: null, err: null, sel: new Set(), f: { q: '', exam: '', cls: '', acc: '', tried: '' }, lim: 150 });
  if (!STU.rows) {
    AX.set(ctx.el, h`${UI.skeleton(2, 'kpi')}<div class="mt16">${UI.skeleton(6)}</div>`);
    const r = await AX.api.call('cbt_admin_access_bulk', 'list', { series_id: s.id });
    if (!ctx.alive() || CUR.tab !== 'students' || CUR.sid !== s.id) return;
    if (!r.ok) { STU.err = r; STU.rows = null; }
    else { STU.err = null; STU.rows = r.students || []; STU.total = r.total || STU.rows.length; STU.free = !!(r.series && r.series.is_free); }
  }
  if (STU.err) return AX.set(ctx.el, STU.err.error === 'missing'
    ? h`<div class="card">${UI.empty({ icon: 'db', title: 'One-time setup needed', text: 'Open Supabase → SQL Editor and run supabase_v132_free_enrol.sql, then supabase_v35_admin_team.sql again. Then refresh this page.', action: h`<button class="btn sm" data-act="retry">${icon('refresh', 15)} Try again</button>` })}</div>`
    : UI.errorBox(STU.err));
  stuDraw(ctx, s);
}
function stuDraw(ctx, s) {
  const R = STU.rows, can = AX.can('students', 'manage') && canM(), uniq = k => [...new Set(R.map(x => x[k]).filter(Boolean))].sort(),
    exams = [...new Set(['NEET', 'JEE', 'CBSE', 'CUET', ...uniq('exam')])], clss = uniq('cls'), L = R.filter(stuMatch), nHas = R.filter(x => x.has).length;
  const keepF = document.activeElement && document.activeElement.id === 'ts-sq';
  AX.set(ctx.el, h`<div class="card ts-stu-h">
      <div class="row wrap gap10"><div class="grow"><b>${s.title}</b><div class="xs mut">${s.is_free ? 'Free for every student: everyone can open it, access does not matter. Change the type in Edit to control who has it.' : fmt.plural(nHas, 'student') + ' of ' + fmt.num(STU.total || R.length) + ' have access' + (R.length < (STU.total || 0) ? ' · showing the newest ' + fmt.num(R.length) : '')}</div></div></div>
      <div class="ts-sf mt12"><div class="inp-wrap search">${icon('search', 16)}<input class="inp sm" id="ts-sq" type="search" placeholder="Name or mobile…" value="${STU.f.q}" autocomplete="off" aria-label="Search students"></div>
        <select class="inp sm" id="ts-sx" aria-label="Exam"><option value="">All exams</option>${join(exams, e => h`<option value="${e}" ${STU.f.exam === e ? raw('selected') : ''}>${e}</option>`)}<option value="-" ${STU.f.exam === '-' ? raw('selected') : ''}>Exam not set</option></select>
        <select class="inp sm" id="ts-sc" aria-label="Class"><option value="">All classes</option>${join(clss, e => h`<option value="${e}" ${STU.f.cls === e ? raw('selected') : ''}>${e}</option>`)}<option value="-" ${STU.f.cls === '-' ? raw('selected') : ''}>Class not set</option></select>
        <select class="inp sm" id="ts-sa" aria-label="Access"><option value="">Access: all</option><option value="has" ${STU.f.acc === 'has' ? raw('selected') : ''}>Has access</option><option value="no" ${STU.f.acc === 'no' ? raw('selected') : ''}>No access</option></select>
        <select class="inp sm" id="ts-st" aria-label="Attempted"><option value="">Attempted: all</option><option value="yes" ${STU.f.tried === 'yes' ? raw('selected') : ''}>Attempted a test</option><option value="no" ${STU.f.tried === 'no' ? raw('selected') : ''}>Not attempted</option></select></div></div>
    <div class="ts-sl" id="ts-sl">${stuList(L, can)}</div>`);
  if (keepF) { const n = document.getElementById('ts-sq'); if (n) { n.focus(); const e = n.value.length; try { n.setSelectionRange(e, e); } catch (x) {} } }
}
function stuList(L, can) {
  const shown = L.slice(0, STU.lim), nSel = STU.sel.size, onShown = L.length && L.every(x => STU.sel.has(x.id));
  return h`<div class="ts-sbar"><span class="xs mut">${L.length === STU.rows.length ? fmt.plural(L.length, 'student') : L.length + ' of ' + STU.rows.length + ' match'}</span><span class="grow"></span>
      ${can && L.length ? h`<button class="btn xs ghost" data-act="stuAll">${onShown ? 'Clear the ' + fmt.num(L.length) + ' shown' : 'Select all ' + fmt.num(L.length) + ' shown'}</button>` : ''}
      ${nSel ? h`<span class="pill pri">${fmt.num(nSel)} selected</span>` : ''}
      ${can ? h`<button class="btn sm pri" data-act="stuGive" ${nSel ? '' : raw('disabled')}>${icon('unlock', 15)} Give access</button><button class="btn sm" data-act="stuRemove" ${nSel ? '' : raw('disabled')}>${icon('lock', 15)} Remove access</button>` : ''}</div>
    ${L.length ? h`<div class="card pad0 list">${join(shown, x => h`<label class="li ts-srow"><input type="checkbox" class="ts-sk" data-id="${x.id}" ${STU.sel.has(x.id) ? raw('checked') : ''} ${can ? '' : raw('disabled')} aria-label="Select ${x.name}">
        <span class="grow"><b class="ell" style="display:block">${x.name || 'Student'}</b><span class="xs mut">${x.mobile || ''}${x.exam ? ' · ' + x.exam : ''}${x.cls ? ' · ' + x.cls : ''}${x.joined ? ' · joined ' + fmt.day(x.joined) : ''}</span></span>
        ${x.tried ? UI.pill('Attempted', 'info') : ''}${x.has ? UI.pill('Has access', 'ok') : UI.pill('No access', '')}</label>`)}</div>
      ${L.length > shown.length ? h`<div class="mt12" style="text-align:center"><button class="btn sm" data-act="stuMore">Show ${Math.min(150, L.length - shown.length)} more of ${fmt.num(L.length - shown.length)} left</button><div class="xs mut mt8">“Select all” already includes the students not shown yet.</div></div>` : ''}`
      : UI.empty({ icon: 'users', title: 'No student matches', text: 'Change the filters above.' })}`;
}
function stuRefresh() { const el = document.getElementById('ts-sl'); if (!el || !STU.rows) return; const can = AX.can('students', 'manage') && canM(); AX.set(el, stuList(STU.rows.filter(stuMatch), can)); }
async function stuGo(on, btn) {
  const s = S_(STU.sid), ids = [...STU.sel]; if (!s || !ids.length || STU.busy) return;
  const ok = await UI.confirm({ title: (on ? 'Give access to ' : 'Remove access from ') + fmt.plural(ids.length, 'student') + '?', yes: on ? 'Give access' : 'Remove access', tone: on ? '' : 'danger',
    text: on ? 'They can open every test in “' + s.title + '” at once.' : 'They will no longer open the tests in “' + s.title + '”. Their results stay.' });
  if (!ok) return;
  STU.busy = true; let n = 0, bad = '';
  await UI.busy(btn, async () => {
    for (let i = 0; i < ids.length; i += 2000) {
      const r = await AX.api.call('cbt_admin_access_bulk', on ? 'give' : 'remove', { series_id: s.id, student_ids: ids.slice(i, i + 2000) });
      if (!r.ok) { bad = AX.errText(r); break; } n += r.changed || 0;
    }
  });
  STU.busy = false;
  if (bad) return UI.toast(bad, { tone: 'bad', ms: 6000 });
  const set = new Set(ids); STU.rows.forEach(x => { if (set.has(x.id)) x.has = on; }); STU.sel.clear();
  UI.toast((on ? 'Access given to ' : 'Access removed from ') + fmt.plural(n, 'student') + (n < ids.length ? ' (' + (ids.length - n) + ' already had it / did not have it)' : ''));
  AX.cache.drop('catalog'); AX.emit('data:changed'); stuDraw(CUR.ctx, s);
}
async function mediumModal(s) {
  let mode = AX.lang.mode(s.id);
  const opt = (v, t, d) => h`<label class="ts-mo ${mode === v ? 'on' : ''}"><input type="radio" name="md" value="${v}" ${mode === v ? raw('checked') : ''}><span><b>${t}</b><span class="xs mut">${d}</span></span></label>`;
  UI.modal({
    title: 'Medium · ' + s.title, sub: 'Which languages this series is sold and given in.', size: 'narrow',
    body: h`<div class="col gap6">${opt('en', 'English only', 'Every student gets the tests in English. The store does not ask for a medium.')}
      ${opt('bi', 'English + हिंदी (one series, two mediums)', 'The store asks “English or हिंदी” at Buy. Each student gets the tests in their medium; add the Hindi text of each test in the test builder (Questions → हिंदी).')}</div>
      <div class="callout info mt12">${icon('info')}<div class="xs">A test without complete Hindi is given in English to everyone. The medium of a running test never changes.</div></div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="mdSave">${icon('check', 16)} Save</button>`,
    onOpen(el, close) {
      el.addEventListener('change', e => { if (e.target.name === 'md') { mode = e.target.value; el.querySelectorAll('.ts-mo').forEach(x => x.classList.toggle('on', x.querySelector('input').checked)); } });
      AX.act(el, { async mdSave(b) { await UI.busy(b, async () => { const r = await AX.lang.setSeries(s.id, mode); if (!r.ok) return UI.err(r); close(); UI.toast('Medium saved'); draw(false); }); } });
    }
  });
}
AX.css('ts-stu', `
.ts-sf{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.ts-sf .search{flex:1;min-width:180px;max-width:320px}.ts-sf select{min-width:120px}
.ts-sl{margin-top:14px}.ts-sbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 10px;min-height:32px}
.ts-srow{cursor:pointer;gap:12px;align-items:center}.ts-srow input[type=checkbox]{width:18px;height:18px;margin:0;accent-color:var(--pri-2);flex:none}
@media (max-width:620px){.ts-sf select,.ts-sf .search{flex:1 1 100%;max-width:none}}
`);
AX.css('ts-res2', `.ts-ra{display:flex;gap:2px;flex:none;margin-left:auto}.lk-v{font-size:12px;line-height:1.4;margin-top:6px;color:var(--mut)}.lk-v:empty{display:none}.lk-v.ok{color:var(--ok)}.lk-v.bad{color:var(--bad)}
.lk-p{font-size:12.5px;font-weight:600;color:var(--pri)}.lk-p.hide{display:none}
@media(max-width:560px){.ts-res .ts-ra{order:4;margin-left:auto}.ts-res .ts-acc{order:3;flex-basis:auto;padding-left:48px}}`);
AX.css('tests-medium', `.ts-mo{display:flex;gap:10px;align-items:flex-start;padding:12px;border-radius:14px;border:1px solid var(--line);background:var(--solid-2);cursor:pointer}
.ts-mo.on{border-color:var(--pri);background:var(--pri-soft)}.ts-mo input{margin-top:3px;accent-color:var(--pri-2)}.ts-mo>span{display:flex;flex-direction:column;gap:2px}`);
function testRow(t, wide) {
  const s = status(t, C.practice), m = canM(), p = C.practice.has(String(t.id));
  const ser = wide ? C.series.find(x => x.id === t.series_id) : null, fo = wide ? C.folders.find(f => f.id === t.folder_id) : null;
  return h`<div class="li ts-tr" data-act="openT" data-id="${t.id}">
    <span class="ts-ic ${s.tone}">${icon(s.icon, 18)}</span>
    <div class="grow"><div class="row gap6 wrap"><b class="ell" style="max-width:100%">${t.title}</b>${stPill(s)}${p && s.k !== 'practice' ? UI.pill('Practice', 'vio') : ''}${t.free_preview ? UI.pill('Free preview', 'pri') : ''}${AX.lang.pill(t.id)}${t.problems ? UI.pill(t.problems + ' to fix', 'warn') : ''}${t.reports ? UI.pill(fmt.plural(t.reports, 'report'), 'bad') : ''}</div>
      <div class="ts-meta">${ser ? ser.title + (fo ? ' · ' + fo.title : '') + ' · ' : ''}${fmt.plural(t.questions || 0, 'question')} · ${fmt.num((t.questions || 0) * (+t.correct || 0))} marks · ${t.duration} min · +${t.correct} / −${t.wrong} · ${fmt.plural(t.results || 0, 'attempt')} · ${s.sub}</div></div>
    <div class="ts-ta">${AX.can('results') ? h`<button class="ibtn sm wide" data-act="ana" data-id="${t.id}" aria-label="Analytics" title="Analytics">${icon('chart', 16)}</button>` : ''}${m ? h`<button class="btn xs wide" data-act="editT" data-id="${t.id}">${icon('edit', 13)} Edit</button>` : ''}<button class="ibtn sm" data-act="tMenu" data-id="${t.id}" aria-label="More for ${t.title}">${icon('moreV', 16)}</button></div></div>`;
}

/* ---------- all tests ---------- */
/* ---------- Academic calendar: the real dates of tests (opens, closes, result) — nothing else is invented ---------- */
const CAL = { m: null, ser: 'all', view: 'month' };
function calEvents() {
  const E = [];
  C.tests.forEach(t => { if (CAL.ser !== 'all' && t.series_id !== CAL.ser) return;
    [['opens_at', 'Opens', 'ok'], ['closes_at', 'Closes', 'warn'], ['result_at', 'Result', 'info']].forEach(([k, l, tn]) => { const v = ms(t[k]); if (v) E.push({ at: v, t, k: l, tn }); }); });
  return E.sort((a, b) => a.at - b.at);
}
function vCal(ctx) {
  ctx.head({ title: 'Calendar', sub: 'When tests open, close and publish results — taken from each test’s own dates.', tabs: tabs(), tab: 'calendar',
    actions: canM() ? h`<button class="btn pri" data-act="newTest">${icon('fileText', 16)} New test</button>` : '' });
  if (CAL.m == null) { const d = new Date(); CAL.m = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
  const m0 = new Date(CAL.m), y = m0.getFullYear(), mo = m0.getMonth(), m1 = new Date(y, mo + 1, 1).getTime();
  const E = calEvents(), inM = E.filter(e => e.at >= CAL.m && e.at < m1), ser = id => (S_(id) || {}).title || '';
  const day0 = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate(), today = new Date().setHours(0, 0, 0, 0);
  const cells = []; for (let i = 0; i < (day0 + 6) % 7; i++) cells.push(null); for (let d = 1; d <= days; d++) cells.push(new Date(y, mo, d).getTime());
  const ev = e => h`<button type="button" class="cal-ev ${e.tn}" data-act="calOpen" data-id="${e.t.id}" data-tip="${e.k} · ${e.t.title} · ${fmt.dt(e.at)}"><i></i><span class="ell">${e.k}: ${e.t.title}</span></button>`;
  AX.set(ctx.el, h`<div class="cal-bar"><div class="row gap6"><button class="ibtn sm line" data-act="calM" data-d="-1" aria-label="Previous month">${icon('chevL', 16)}</button><b class="cal-mt">${m0.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</b><button class="ibtn sm line" data-act="calM" data-d="1" aria-label="Next month">${icon('chevR', 16)}</button><button class="btn sm ghost" data-act="calM" data-d="0">Today</button></div>
      <span class="grow"></span><select class="inp sm" id="cal-s" aria-label="Series" style="width:auto"><option value="all">All series</option>${join(C.series.slice().sort(bySort), s => h`<option value="${s.id}" ${CAL.ser === s.id ? raw('selected') : ''}>${s.title}</option>`)}</select>
      <div class="seg"><button type="button" data-act="calV" data-v="month" class="${CAL.view === 'month' ? 'on' : ''}">Month</button><button type="button" data-act="calV" data-v="list" class="${CAL.view === 'list' ? 'on' : ''}">List</button></div></div>
    <div class="row wrap gap6 xs mut" style="margin:0 0 12px"><span class="cal-k ok"><i></i>Opens</span><span class="cal-k warn"><i></i>Closes</span><span class="cal-k info"><i></i>Result</span><span>· ${fmt.plural(inM.length, 'date')} this month</span></div>
    ${CAL.view === 'month' && !UI.isPhone() ? h`<div class="cal-g card pad0">${join(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], d => h`<div class="cal-h">${d}</div>`)}${join(cells, c => { if (c == null) return h`<div class="cal-c out"></div>`; const L = inM.filter(e => e.at >= c && e.at < c + 864e5);
        return h`<div class="cal-c ${c === today ? 'today' : ''}"><span class="cal-d">${new Date(c).getDate()}</span>${join(L.slice(0, 3), ev)}${L.length > 3 ? h`<span class="xs mut">+${L.length - 3} more</span>` : ''}</div>`; })}</div>`
      : inM.length ? h`<div class="card pad0 list">${join(inM, e => h`<button type="button" class="li click" data-act="calOpen" data-id="${e.t.id}" style="width:100%;border:0;background:none;text-align:left"><span class="cal-dt"><b>${new Date(e.at).getDate()}</b><small>${new Date(e.at).toLocaleDateString('en-IN', { weekday: 'short' })}</small></span><div class="grow"><div class="t ell">${e.t.title}</div><div class="s">${ser(e.t.series_id)} · ${fmt.time(e.at)}</div></div>${UI.pill(e.k, e.tn)}</button>`)}</div>`
      : h`<div class="card">${UI.empty({ icon: 'calendar', title: 'No test dates this month', text: 'Dates appear here when a test has an opening, closing or result time.' })}</div>`}`);
  const s = ctx.el.querySelector('#cal-s'); if (s) s.onchange = () => { CAL.ser = s.value; vCal(ctx); };
}
function vAll(ctx) {
  const f = CUR.ctx.q.f || 'all', q = CUR.q;
  ctx.head({ title: 'Test studio', sub: 'Every test in one list. Filter by what is live, scheduled or needs fixing.', tabs: tabs(), tab: 'all',
    actions: canM() ? h`<button class="btn pri" data-act="newTest">${icon('fileText', 16)} New test</button>` : '' });
  const rank = t => { const s = status(t, C.practice); return { live: 0, sched: 1, pending: 2, open: 3, practice: 3, ended: 4, draft: 5 }[s.k]; };
  const L = C.tests.filter(t => match(t, f) && (!q || t.title.toLowerCase().includes(q))).sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? ms(a.opens_at) - ms(b.opens_at) : 0) || String(a.title).localeCompare(String(b.title), 'en', { numeric: true }));
  AX.set(ctx.el, h`<div class="chips">${join(FILTERS, ([k, l]) => { const n = C.tests.filter(t => match(t, k)).length; return k !== 'all' && !n && f !== k ? '' : h`<a class="chip ${f === k ? 'on' : ''} ${k === 'attention' ? 'alert' : ''}" href="${AX.link('tests/all', k === 'all' ? null : { f: k })}">${k === 'live' ? raw('<span class="live-dot"></span>') : ''}${l}<em>${n}</em></a>`; })}</div>
    <div class="ts-tool"><div class="inp-wrap search">${icon('search', 16)}<input class="inp sm" id="ts-q" type="search" placeholder="Find a test…" value="${CUR.q}" autocomplete="off" aria-label="Find a test"></div><span class="grow"></span><span class="xs mut">${fmt.plural(L.length, 'test')}</span></div>
    <div class="card pad0"><div class="list">${L.length ? join(L, t => testRow(t, true)) : UI.empty({ icon: 'fileText', title: f === 'all' && !q ? 'No tests yet' : 'No test matches', text: f === 'attention' ? 'Every question in every test has an answer.' : 'Try another filter.', action: canM() && f === 'all' && !q ? h`<button class="btn pri" data-act="newTest">${icon('plus', 16)} New test</button>` : '' })}</div></div>`);
}

/* ---------- actions ---------- */
const T_ = id => C.tests.find(t => t.id === id), S_ = id => C.series.find(s => s.id === id), F_ = id => C.folders.find(f => f.id === id);
function changed(msg) { AX.cache.drop('catalog'); AX.emit('data:changed'); if (msg) UI.toast(msg); AX.emit('tests:changed'); }
const ACTS = {
  retry: () => { STU.rows = null; STU.err = null; if (CUR) CUR.ctx.reload(); },
  stuAll() { if (!STU.rows) return; const L = STU.rows.filter(stuMatch), on = L.length && L.every(x => STU.sel.has(x.id)); L.forEach(x => on ? STU.sel.delete(x.id) : STU.sel.add(x.id)); stuRefresh(); },
  stuMore() { STU.lim += 150; stuRefresh(); },
  stuGive: (el) => stuGo(true, el),
  stuRemove: (el) => stuGo(false, el),
  newSeries: () => AX.newSeries(),
  goLive: el => AX.newSeries(el.dataset.id),
  libFilter: el => UI.menu(el, LFS.map(([k, l]) => ({ label: l, icon: LF === k ? 'check' : 'layers', fn: () => { LF = k; draw(false); } }))),
  libAll() { LF = 'all'; draw(false); },
  libMore: el => UI.menu(el, [canM() && { label: 'New test', icon: 'fileText', fn: () => AX.openTest(null, {}) }, { label: 'Approval messages', icon: 'msg', fn: () => AX.amsg.manage() },
    canM() && C.series.length > 1 && { label: 'Reorder series', icon: 'sort', fn: () => ACTS.reorderS() }, { sep: true }, { head: 'Student website' },
    { label: 'Copy link', icon: 'copy', fn: () => AX.u.copy(siteUrl()) }, { label: 'Send on WhatsApp', icon: 'whatsapp', fn: () => window.open('https://wa.me/?text=' + encodeURIComponent((AX.cfg.SITE_NAME || 'Test series') + '\n' + siteUrl()), '_blank', 'noopener') }].filter(Boolean)),
  sPage: el => openPage(el.dataset.id), sCard: el => openCard(el.dataset.id), sDemo: () => AX.go('store/explore'), sTags: () => AX.go('look'), sCoup: () => AX.go('offers/coupons'),
  calM: el => { const d = +el.dataset.d, m = new Date(CAL.m); CAL.m = d ? new Date(m.getFullYear(), m.getMonth() + d, 1).getTime() : new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime(); vCal(CUR.ctx); },
  calV: el => { CAL.view = el.dataset.v; vCal(CUR.ctx); },
  calOpen: el => { if (AX.openTest && canM()) AX.openTest(el.dataset.id); else AX.go('tests/all'); },
  newTest: () => AX.openTest(null, CUR && CUR.view === 'series' ? { seriesId: CUR.sid } : {}),
  newTestIn: el => AX.openTest(null, { seriesId: el.dataset.sid, folderId: el.dataset.fid || '' }),
  openS: el => canM() && isDraft(S_(el.dataset.id)) ? AX.newSeries(el.dataset.id) : AX.go('tests/s/' + el.dataset.id),
  openT: el => AX.openTest(el.dataset.id),
  editT: el => AX.openTest(el.dataset.id, { step: 'check' }),
  ana: el => openAna(el.dataset.id),
  shareS: el => AX.shareSeries(el.dataset.id),
  editS: el => seriesModal(S_(el.dataset.id)),
  amsg: el => AX.amsg.edit(el.dataset.id),
  sMedium: el => mediumModal(S_(el.dataset.id)),
  amsgAll: () => AX.amsg.manage(),
  sNotice: el => AX.newNotice({ series: [el.dataset.id] }),
  sPush: el => AX.pushTo({ series: [el.dataset.id] }),
  media: el => mediaDrawer(el.dataset.id),
  ann: el => annDrawer(S_(el.dataset.id)),
  delS: el => delSeries(S_(el.dataset.id)),
  arrangeRes: el => arrangeRes(el.dataset.id),
  newFolder: el => folderModal(el.dataset.sid, null),
  fLink: el => { const f = F_(el.dataset.id); if (f) linkModal(f); },
  fToggle(el) { foldToggle(el.dataset.id); if (CUR && CUR.ctx) vSeries(CUR.ctx); const n = document.querySelector('[data-act=fToggle][data-id="' + el.dataset.id + '"]'); if (n) n.focus(); },
  resMenu(el) { resMenu(el, el.dataset.sid, el.dataset.ids.split(','), el.dataset.fid); },
  delLink: el => delLink(el.dataset.sid, el.dataset.ids),
  resPrev(el) { if (!LK[el.dataset.sid] || !LK[el.dataset.sid].v109) return needV109(); pickPart(el, el.dataset.sid, el.dataset.ids.split(','), 'Preview', resPreview); },
  resCopy(el) { if (!LK[el.dataset.sid] || !LK[el.dataset.sid].v109) return needV109(); pickPart(el, el.dataset.sid, el.dataset.ids.split(','), 'Copy link', resCopy); },
  resEditB(el) { const sid = el.dataset.sid, f = F_(el.dataset.fid); if (!f || !LK[sid]) return; if (!LK[sid].v109) return needV109(); const E = entriesOf(sid, f).find(E => E[0].id === el.dataset.ids.split(',')[0]); if (E) resEdit(sid, f, E); },
  reorderS: () => reorder('Reorder series', C.series.slice().sort(bySort).map(s => ({ id: s.id, t: s.title, s: s.sort_order })), (x, n) => AX.api.admin('series_save', { id: x.id, sort_order: n })),
  reorderF: el => reorder('Reorder folders', C.folders.filter(f => f.series_id === el.dataset.sid).sort(bySort).map(f => ({ id: f.id, t: f.title, s: f.sort_order })), (x, n) => AX.api.admin('folder_save', { id: x.id, sort_order: n })),
  reorderT: el => reorderTests(el.dataset.sid, el.dataset.fid || null),
  sMenu: el => sMenu(el, S_(el.dataset.id)),
  fMenu: el => fMenu(el, F_(el.dataset.id)),
  tMenu: el => tMenu(el, T_(el.dataset.id)),
  draft: el => AX.openTest(el.dataset.id || null, { draft: el.dataset.k }),
  async dropDraft(el) { if (!(await UI.confirm({ title: 'Discard this draft?', text: 'The unpublished changes on this device are deleted. The published test (if any) stays as it is.', yes: 'Discard', tone: 'danger' }))) return; AX.dropTestDraft(el.dataset.k); draw(false); }
};
// keyboard: Enter on a focused series card opens it
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('ts-sc')) ACTS.openS(e.target); });
function openAna(id) { if (AX.openAnalytics) AX.openAnalytics(id); else AX.go('results'); }

function sMenu(el, s) {
  const m = canM(), A = sActs(s), go = x => ({ label: x.label, icon: x.icon, tone: x.tone, fn: () => ACTS[x.act]({ dataset: { id: s.id } }) });
  UI.menu(el, [{ head: s.title },
    m && isDraft(s) && { label: 'Continue the six steps', icon: 'edit', fn: () => AX.newSeries(s.id) },
    { label: 'Open', icon: 'arrowR', fn: () => AX.go('tests/s/' + s.id) },
    m && { label: 'New test in this series', icon: 'plus', fn: () => AX.openTest(null, { seriesId: s.id }) },
    m && { label: 'New folder', icon: 'folder', fn: () => folderModal(s.id, null) },
    { label: 'Share link', icon: 'link', fn: () => AX.shareSeries(s.id) },
    A.some(x => x.g === 'settings') && { head: 'Settings' }, ...A.filter(x => x.g === 'settings').map(go),
    A.some(x => x.g === 'sale') && { head: 'Store & series page' }, ...A.filter(x => x.g === 'sale').map(go),
    { head: 'Messages' }, ...A.filter(x => x.g === 'messages').map(go),
    A.some(x => x.g === 'danger') && { sep: true }, ...A.filter(x => x.g === 'danger').map(go)
  ]);
}
function linkRows(sid, f, m) {
  const L = entriesOf(sid, f); if (!L.length) return '';
  const lay = x => LK[sid].lay[x.id] || {}, files = (S_(sid) || {}).files || [], at = x => { const y = files.find(z => z.id === x.id); return y && y.at ? fmt.date(y.at) : ''; };
  return h`<div class="ts-links">${join(L, (E, k) => { const x = E[0], free = E.every(y => lay(y).free), d = at(x), ids = E.map(y => y.id).join(',');
    return h`<div class="ts-res"><span class="ts-ic drive" title="Google Drive PDF">${icon(E.length > 1 ? 'copy' : 'pdf', 17)}</span><div class="grow"><b>${x.title}</b>
      <div class="ts-rm"><span class="ts-tag drive">Google Drive</span><span>${E.length > 1 ? E.length + ' PDFs: ' + E.map(y => lay(y).plabel || 'PDF').join(' + ') : '1 PDF'}</span>${d ? h`<span>Added ${d}</span>` : ''}</div></div>
      <span class="ts-acc ${free ? 'ok' : ''}" title="Who can open it">${icon(free ? 'globe' : 'lock', 13)}<span>${free ? 'Free for everyone' : 'Series students'}</span></span>
      <span class="ts-ra"><button class="ibtn sm" data-act="resPrev" data-sid="${sid}" data-ids="${ids}" aria-label="Preview ${x.title}" title="Preview">${icon('eye', 16)}</button><button class="ibtn sm" data-act="resCopy" data-sid="${sid}" data-ids="${ids}" aria-label="Copy link of ${x.title}" title="Copy link">${icon('copy', 16)}</button>
      ${m ? h`<button class="ibtn sm" data-act="resEditB" data-sid="${sid}" data-fid="${f.id}" data-ids="${ids}" aria-label="Edit ${x.title}" title="Edit">${icon('edit', 16)}</button><button class="ibtn sm" data-act="resMenu" data-sid="${sid}" data-fid="${f.id}" data-ids="${ids}" aria-label="More for ${x.title}" title="Move, order, delete">${icon('moreV', 16)}</button>` : ''}</span></div>`; })}</div>`;
}
/* Preview / Copy link: the stored link is read from the server (cbt_admin_files 'url', needs supabase_v109) and checked before use */
const needV109 = () => UI.toast('Run supabase_v109_resource_edit.sql in Supabase first, then supabase_v35_admin_team.sql again.', { tone: 'warn', ms: 6000 });
function pickPart(el, sid, ids, label, fn) {
  const f0 = id => (LK[sid].lay[id] || {}).plabel || '';
  if (ids.length < 2) return fn(ids[0]);
  UI.menu(el, ids.map((id, j) => ({ label: label + ': ' + (f0(id) || 'PDF ' + (j + 1)), icon: label === 'Preview' ? 'eye' : 'copy', fn: () => fn(id) })));
}
async function resCopy(id) {
  const r = await AX.api.call('cbt_admin_files', 'url', { id });
  if (!(r && r.ok && /^https:\/\/(drive|docs)\.google\.com\//.test(r.url || ''))) return UI.err(r && !r.ok ? r : { ok: false, error: 'This link could not be read.' });
  if (await AX.u.copy(r.url)) UI.toast('Link copied');
}
/* one resource (a Drive entry of one or two PDFs) inside a test folder: preview, edit, who can open it, folder, order, delete */
function resMenu(el, sid, ids, fid) {
  const f = F_(fid); if (!f || !LK[sid]) return;
  const L = entriesOf(sid, f), k = L.findIndex(E => E[0].id === ids[0]), E = L[k] || [], lay = id => LK[sid].lay[id] || {}, free = ids.every(id => lay(id).free);
  const v109 = !!LK[sid].v109, need = () => UI.toast('Run supabase_v109_resource_edit.sql in Supabase first, then supabase_v35_admin_team.sql again.', { tone: 'warn', ms: 6000 });
  const others = C.folders.filter(x => x.series_id === sid && x.id !== fid).sort(bySort);
  UI.menu(el, [{ head: (E[0] || {}).title || 'Resource' },
    ...ids.map((id, j) => ({ label: ids.length > 1 ? 'Preview: ' + (lay(id).plabel || 'PDF ' + (j + 1)) : 'Preview link', icon: 'eye', fn: () => v109 ? resPreview(id) : need() })),
    ...ids.map((id, j) => ({ label: ids.length > 1 ? 'Copy link: ' + (lay(id).plabel || 'PDF ' + (j + 1)) : 'Copy link', icon: 'copy', fn: () => v109 ? resCopy(id) : need() })),
    { label: 'Edit name or link…', icon: 'edit', fn: () => v109 ? resEdit(sid, f, E) : need() },
    { label: free ? 'Only students with the series' : 'Free for everyone', icon: free ? 'lock' : 'globe', fn: () => resFree(sid, ids, !free) },
    { head: 'Organise' },
    others.length && { label: 'Move to folder…', icon: 'folder', fn: () => resMove(sid, f, ids, others) },
    k > 0 && { label: 'Move up', icon: 'chevU', fn: () => resOrder(sid, f, k, -1) },
    k >= 0 && k < L.length - 1 && { label: 'Move down', icon: 'chevD', fn: () => resOrder(sid, f, k, 1) },
    { head: 'Danger zone' },
    { label: 'Delete', icon: 'trash', tone: 'danger', fn: () => delLink(sid, ids.join(',')) }
  ]);
}
async function resAfter(sid, msg) { AX.cache.drop('catalog'); const c = await AX.data.catalog(true); if (c && c.ok) C = c; await loadLinks(sid, null); AX.emit('data:changed'); AX.emit('tests:changed'); if (CUR && CUR.ctx.alive()) vSeries(CUR.ctx); if (msg) UI.toast(msg); }
async function resPreview(id) {
  const w = window.open('about:blank', '_blank');   // opened now (on the tap), so the browser does not block it
  if (w) w.opener = null;
  const r = await AX.api.call('cbt_admin_files', 'url', { id });
  const ok = r && r.ok && /^https:\/\/(drive|docs)\.google\.com\//.test(r.url || '');
  if (!ok) { if (w) w.close(); return UI.err(r && !r.ok ? r : { ok: false, error: 'This link could not be opened.' }); }
  if (w) w.location.href = r.url; else window.open(r.url, '_blank', 'noopener');
}
async function resFree(sid, ids, free) {
  for (const id of ids) { const r = await AX.api.call('cbt_admin_files', 'free', { id, free }); if (!r.ok) return UI.err(r); }
  resAfter(sid, free ? 'Now free for everyone' : 'Now only for students with the series');
}
async function resOrder(sid, f, k, d) {
  const L = entriesOf(sid, f), j = k + d; if (j < 0 || j >= L.length) return;
  [L[k], L[j]] = [L[j], L[k]];
  const items = []; L.forEach((E, i) => E.forEach((x, n) => items.push({ id: x.id, folder: f.title, sort: (i + 1) * 10 + n })));
  const r = await AX.api.call('cbt_admin_files', 'arrange', { series_id: sid, items }); if (!r.ok) return UI.err(r);
  resAfter(sid, 'Order saved');
}
function resMove(sid, f, ids, others) {
  UI.modal({ title: 'Move to another folder', sub: f.title, size: 'narrow',
    body: h`<div class="fld"><label for="rm-f">Folder</label><select class="inp" id="rm-f">${join(others, x => h`<option value="${x.id}">${x.title}</option>`)}</select></div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="ok">${icon('folder', 16)} Move</button>`,
    onOpen(el, close) { AX.act(el, { async ok(b) { const to = F_(el.querySelector('#rm-f').value); if (!to) return;
      await UI.busy(b, async () => { const n = entriesOf(sid, to).length;
        const r = await AX.api.call('cbt_admin_files', 'arrange', { series_id: sid, items: ids.map((id, i) => ({ id, folder: to.title, sort: (n + 1) * 10 + i })) });
        if (!r.ok) return UI.err(r); close(true); resAfter(sid, 'Moved to “' + to.title + '”'); }); } }); } });
}
function resEdit(sid, f, E) {
  const lay = id => LK[sid].lay[id] || {}, URL_RE = /^https:\/\/(drive|docs)\.google\.com\/[A-Za-z0-9/_?=&%.#~+-]+$/;
  UI.modal({ title: 'Edit resource', sub: f.title, size: 'narrow',
    body: h`<form class="col gap12" id="re-f" autocomplete="off" novalidate><div class="fld"><label for="re-t">Name students will see</label><input class="inp" id="re-t" maxlength="80" value="${E[0].title}"></div>
      ${join(E, (x, j) => h`${E.length > 1 ? h`<div class="fld"><label for="re-l${j}">Button ${j + 1} name</label><input class="inp" id="re-l${j}" maxlength="40" value="${lay(x.id).plabel || ''}"></div>` : ''}
        <div class="fld"><label for="re-u${j}">${E.length > 1 ? 'Google Drive link ' + (j + 1) : 'Google Drive link'}</label><input class="inp" id="re-u${j}" maxlength="500" inputmode="url" placeholder="Leave empty to keep the link"><div class="hint">Leave empty to keep the current link. Any Drive share link works.</div><div class="lk-v" id="re-v${j}" aria-live="polite"></div></div>`)}
      <div class="err sm" id="re-e"></div></form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="ok">${icon('check', 16)} Save</button>`,
    onOpen(el, close) { let busy = false; liveCheck(el, E.map((x, j) => ['#re-u' + j, '#re-v' + j]), true); AX.act(el, { async ok(b) {
      if (busy) return; const v = id => (el.querySelector(id) || {}).value || '', er = el.querySelector('#re-e'), title = v('#re-t').trim(); er.textContent = '';
      if (!title) { er.textContent = 'Please type the name students will see.'; return; }
      const bad = E.map((x, j) => v('#re-u' + j).trim()).map(u => u && driveParse(u)).find(p => p && !p.ok);
      if (bad) { er.textContent = bad.err; return; }
      busy = true;
      await UI.busy(b, async () => { try {
        for (const [j, x] of E.entries()) { const d = { id: x.id, title }, u = v('#re-u' + j).trim(); if (u) d.url = driveParse(u).url; if (E.length > 1) d.plabel = v('#re-l' + j).trim() || lay(x.id).plabel || '';
          const r = await AX.api.call('cbt_admin_files', 'edit', d); if (!r.ok) { er.textContent = r.error === 'url' ? 'This link is not accepted. Use a drive.google.com or docs.google.com link.' : AX.errText(r); return; } }
        close(true); resAfter(sid, 'Resource saved');
      } finally { busy = false; } }); } }); } });
}
/* live check of Drive link boxes: pairs = [[input selector, message selector], …]; returns refresh() */
function liveCheck(el, pairs) {
  const refresh = () => pairs.forEach(([i, m]) => { const inp = el.querySelector(i), box = el.querySelector(m); if (!inp || !box) return;
    const p = driveParse(inp.value), has = !!inp.value.trim();
    box.className = 'lk-v ' + (!has ? '' : p.ok ? 'ok' : 'bad');
    box.textContent = !has ? '' : p.ok ? (p.kind === 'doc' ? 'Google Docs file found. ' : 'Google Drive file found. ') + PRIV : p.err;
    inp.setAttribute('aria-invalid', has && !p.ok ? 'true' : 'false'); });
  const mine = t => t && t.matches && pairs.some(x => t.matches(x[0]));
  el.addEventListener('input', e => { if (mine(e.target)) refresh(); });
  el.addEventListener('change', e => { if (mine(e.target)) { const p = driveParse(e.target.value); if (p.ok) e.target.value = p.url; refresh(); } });   // tidy to the canonical link
  el.addEventListener('paste', e => { const t = e.target; if (!mine(t)) return; setTimeout(() => { const p = driveParse(t.value); if (p.ok) t.value = p.url; refresh(); }, 0); });
  refresh(); return refresh;
}
const NO_FILE = 'Nothing is added until every line is a valid file link.';
function linkModal(f) {
  const sid = f.series_id;
  if (LK[sid] && LK[sid].loading) return UI.toast('Please wait a moment and try again.', { tone: 'warn' });
  if (LK[sid] && !LK[sid].ok) return UI.toast('Run supabase_v89_file_access.sql in Supabase first, then supabase_v35_admin_team.sql again.', { tone: 'warn' });
  if (LK[sid] && !LK[sid].v107) return UI.toast('Run supabase_v107_folder_cards.sql in Supabase first, then supabase_v35_admin_team.sql again.', { tone: 'warn' });
  let free = false, mode = 0;   // mode 0 = one PDF, 1 = two PDFs, 2 = several links at once
  const two = () => mode === 1, many = () => mode === 2;
  const seg = (id, items, cur) => h`<div class="seg" id="${id}">${join(items, ([v, l]) => h`<button type="button" class="${cur === v ? 'on' : ''}" data-v="${v}">${l}</button>`)}</div>`;
  const nextName = () => f.title + ' · PDF ' + (entriesOf(sid, f).length + 1);
  const body = () => h`<form class="col gap12" id="lk-f" autocomplete="off" novalidate>
      <div class="fld"><label>How many PDFs?</label>${seg('lk-n', [[0, 'One PDF'], [1, 'Two PDFs'], [2, 'Many at once']], mode)}
        <div class="xs mut mt4">${many() ? 'Paste one link per line. Each line becomes its own resource with one PDF. To name it yourself write: Name | link' : two() ? 'Two buttons on the card, for example “Question paper” and “Answer key & solution” (for big tests).' : 'One “View PDF” button (for small tests, notes, syllabus, notices).'}</div></div>
      ${many() ? h`<div class="fld"><label for="lk-m">Google Drive links (one per line)</label><textarea class="inp" id="lk-m" rows="6" maxlength="20000" placeholder="https://drive.google.com/file/d/…/view&#10;Syllabus | https://drive.google.com/open?id=…"></textarea><div class="lk-v" id="lk-mv" aria-live="polite"></div></div>` : h`
      <div class="fld"><label for="lk-t">Name students will see</label><input class="inp" id="lk-t" maxlength="80" placeholder="${nextName()}"><button type="button" class="btn xs ghost mt4 hide" id="lk-sug" data-act="lkSug"></button></div>
      ${two() ? h`<div class="fld"><label for="lk-l1">Button 1 name</label><input class="inp" id="lk-l1" maxlength="40" value="Question paper"></div>` : ''}
      <div class="fld"><label for="lk-u">${two() ? 'Google Drive link 1' : 'Google Drive link'}</label><input class="inp" id="lk-u" maxlength="500" inputmode="url" placeholder="https://drive.google.com/file/d/…/view"><div class="lk-v" id="lk-v1" aria-live="polite"></div></div>
      ${two() ? h`<div class="fld"><label for="lk-l2">Button 2 name</label><input class="inp" id="lk-l2" maxlength="40" value="Answer key & solution"></div>
        <div class="fld"><label for="lk-u2">Google Drive link 2</label><input class="inp" id="lk-u2" maxlength="500" inputmode="url" placeholder="https://drive.google.com/file/d/…/view"><div class="lk-v" id="lk-v2" aria-live="polite"></div></div>` : ''}`}
      <div class="fld"><label>Who can open it</label>${seg('lk-a', [[0, 'Students with the series'], [1, 'Everyone (free)']], free ? 1 : 0)}</div>
      <div class="xs mut">Paste any Google Drive share link; it is tidied up for you. Only links are saved here, not the files. Students see it inside the folder “${f.title}”.</div>
      <div class="lk-p hide" id="lk-p" role="status"></div><div class="err sm" id="lk-e"></div></form>`;
  UI.modal({
    title: 'Add to “' + f.title + '”', sub: (S_(sid) || {}).title || '', size: 'narrow', body: body(),
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Close</button><button class="btn pri" data-act="lkSave">${icon('plus', 16)} Add</button>`,
    onOpen(el) {
      const val = id => { const e = el.querySelector(id); return e ? e.value : ''; };
      const refresh = liveCheck(el, [['#lk-u', '#lk-v1'], ['#lk-u2', '#lk-v2']]);   // bound to the modal once; boxes are looked up on each refresh
      const sug = () => { const b = el.querySelector('#lk-sug'); if (!b) return; const show = !val('#lk-t').trim() && driveParse(val('#lk-u')).ok; b.classList.toggle('hide', !show); if (show) b.textContent = 'Use “' + nextName() + '” as the name'; };
      const parseLines = txt => { const rows = [], bad = [], seen = new Set();
        String(txt).split(/\r?\n/).forEach((ln, i) => { ln = ln.trim(); if (!ln) return; let t = '', u = ln; const k = ln.indexOf('|'); if (k >= 0) { t = ln.slice(0, k).trim(); u = ln.slice(k + 1).trim(); }
          const p = driveParse(u); if (!p.ok) return bad.push({ n: i + 1, err: p.err || 'This is not a Google Drive link.' });
          if (seen.has(p.id)) return bad.push({ n: i + 1, err: 'This link is already in the list.' }); seen.add(p.id); rows.push({ t: t.slice(0, 80), url: p.url }); });
        return { rows, bad }; };
      const bulkMsg = () => { const box = el.querySelector('#lk-mv'); if (!box) return; const L = parseLines(val('#lk-m')), n = L.rows.length;
        box.className = 'lk-v ' + (!n && !L.bad.length ? '' : L.bad.length ? 'bad' : 'ok');
        box.textContent = !n && !L.bad.length ? '' : L.bad.length ? 'Line ' + L.bad[0].n + ': ' + L.bad[0].err + (L.bad.length > 1 ? ' (and ' + (L.bad.length - 1) + ' more to fix)' : '') + ' ' + NO_FILE : n + (n === 1 ? ' file link' : ' file links') + ' ready. ' + PRIV; };
      el.addEventListener('input', e => { if (e.target.id === 'lk-m') bulkMsg(); if (e.target.id === 'lk-t' || e.target.id === 'lk-u') sug(); });
      el.addEventListener('paste', () => setTimeout(() => { sug(); bulkMsg(); }, 0)); el.addEventListener('change', () => setTimeout(sug, 0));
      el.addEventListener('click', e => { const b = e.target.closest('#lk-n button, #lk-a button'); if (!b) return;
        const keep = { t: val('#lk-t'), u: val('#lk-u'), l1: val('#lk-l1'), l2: val('#lk-l2'), u2: val('#lk-u2'), m: val('#lk-m') };
        if (b.closest('#lk-n')) mode = +b.dataset.v; else free = b.dataset.v === '1';
        AX.set(el.querySelector('#lk-f'), body());
        const nf = el.querySelector('#lk-f'); if (nf) { Object.entries({ '#lk-t': keep.t, '#lk-u': keep.u, '#lk-u2': keep.u2, '#lk-m': keep.m }).forEach(([k, v]) => { const x = nf.querySelector(k); if (x) x.value = v; }); if (keep.l1 && nf.querySelector('#lk-l1')) nf.querySelector('#lk-l1').value = keep.l1; if (keep.l2 && nf.querySelector('#lk-l2')) nf.querySelector('#lk-l2').value = keep.l2; }
        refresh(); sug(); bulkMsg(); });
      let busy = false;
      const progress = txt => { const p = el.querySelector('#lk-p'); if (p) { p.textContent = txt; p.classList.toggle('hide', !txt); } };
      AX.act(el, {
        lkSug() { const t = el.querySelector('#lk-t'); if (t) { t.value = nextName(); sug(); } },
        async lkSave(b) {
          if (busy) return;
          const er = el.querySelector('#lk-e'); er.textContent = ''; progress('');
          let items;   // one item = one resource: { title, parts: [[url, plabel], …] }
          if (many()) {
            const L = parseLines(val('#lk-m'));
            if (!L.rows.length && !L.bad.length) { er.textContent = 'Paste at least one Google Drive link.'; return; }
            if (L.bad.length) { er.textContent = 'Line ' + L.bad[0].n + ': ' + L.bad[0].err + ' ' + NO_FILE; return; }
            if (L.rows.length > 50) { er.textContent = 'Add up to 50 links at a time.'; return; }
            const n0 = entriesOf(sid, f).length; items = L.rows.map((r, i) => ({ title: r.t || f.title + ' · PDF ' + (n0 + i + 1), parts: [[r.url, '']] }));
          } else {
            const p1 = driveParse(val('#lk-u')), p2 = two() ? driveParse(val('#lk-u2')) : { ok: true };
            const title = val('#lk-t').trim() || (p1.ok ? nextName() : '');
            if (!p1.ok || !p2.ok) { er.textContent = (!p1.ok ? p1 : p2).err || 'Please paste ' + (two() ? 'both Google Drive links' : 'a Google Drive link') + '.'; return; }
            const l1 = two() ? (val('#lk-l1').trim() || 'Question paper') : '', l2 = two() ? (val('#lk-l2').trim() || 'Answer key & solution') : '';
            items = [{ title, parts: two() ? [[p1.url, l1], [p2.url, l2]] : [[p1.url, '']] }];
          }
          busy = true;
          await UI.busy(b, async () => {
            const ids = []; let done = 0, stopped = false;
            try {
              for (const it of items) {
                if (items.length > 1) progress('Adding ' + (done + 1) + ' of ' + items.length + '…');
                const grp = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('');
                for (const [url, plabel] of it.parts) {
                  const r = await AX.api.call('cbt_admin_files', 'link', { series_id: sid, title: it.title, kind: 'notes', url, free, grp, plabel });
                  if (!r.ok) { er.textContent = (items.length > 1 ? 'Stopped at ' + (done + 1) + ' of ' + items.length + ': ' : '') + (r.error === 'url' ? 'This link is not accepted. Use a drive.google.com or docs.google.com link.' : r.error === 'many' ? 'This series already has 200 files.' : AX.errText(r)); stopped = true; break; }
                  ids.push(r.id);
                }
                if (stopped) break; done++;
              }
              if (ids.length) {
                const n = entriesOf(sid, f).length;
                const a = await AX.api.call('cbt_admin_files', 'arrange', { series_id: sid, items: ids.map((id, k) => ({ id, folder: f.title, sort: (n + 1) * 10 + k })) });
                if (!a.ok) er.textContent = 'Saved, but it could not be put in this folder: ' + AX.errText(a);
                AX.cache.drop('catalog'); const c = await AX.data.catalog(true); if (c && c.ok) C = c;
                await loadLinks(sid, null); AX.emit('data:changed'); AX.emit('tests:changed');
                if (a.ok && !stopped) { ['#lk-t', '#lk-u', '#lk-u2', '#lk-m'].forEach(k => { const x = el.querySelector(k); if (x) x.value = ''; }); refresh(); sug(); bulkMsg(); progress(''); UI.toast(items.length > 1 ? 'Added ' + items.length + ' resources.' : 'Added. Add another one if you like.'); }
                else if (stopped && items.length > 1) { progress(done + ' added and saved. The lines left in the box were not added.'); const m = el.querySelector('#lk-m'); if (m) { m.value = String(m.value).split(/\r?\n/).filter(x => x.trim()).slice(done).join('\n'); bulkMsg(); } }
              }
            } finally { busy = false; }
          });
        }
      });
    }
  });
}
async function delLink(sid, ids) {
  if (!(await UI.confirm({ title: 'Delete this entry?', text: 'Students will no longer see it.', yes: 'Delete', tone: 'danger' }))) return;
  for (const id of String(ids).split(',')) { const r = await AX.api.admin('file_delete', { id }); if (!r.ok) return UI.err(r); }
  AX.cache.drop('catalog'); const c = await AX.data.catalog(true); if (c && c.ok) C = c;
  await loadLinks(sid, null); changed('Deleted');
}
function fMenu(el, f) {
  if (!canM()) return UI.menu(el, [{ head: f.title }, { label: 'Share link', icon: 'link', fn: () => share(f.title, siteUrl() + '#/f/' + f.id, f.title + '\n' + ((S_(f.series_id) || {}).title || '') + '\n\nOpen: ' + siteUrl() + '#/f/' + f.id, '#/f/' + f.id) }]);
  UI.menu(el, [{ head: f.title },
    { label: 'New test in this folder', icon: 'plus', fn: () => AX.openTest(null, { seriesId: f.series_id, folderId: f.id }) },
    { label: 'Add Google Drive link', icon: 'link', fn: () => linkModal(f) },
    { label: 'Edit folder', icon: 'edit', fn: () => folderModal(f.series_id, f) },
    testsOf(f.series_id, f.id).length > 1 && { label: 'Reorder tests', icon: 'sort', fn: () => reorderTests(f.series_id, f.id) },
    { label: f.active === false ? 'Show to students' : 'Hide from students', icon: f.active === false ? 'eye' : 'eyeOff', fn: async () => { const r = await AX.api.admin('folder_save', { id: f.id, series_id: f.series_id, active: f.active === false }); if (!r.ok) return UI.err(r); changed(f.active === false ? 'Folder is visible' : 'Folder hidden'); } },
    { label: 'Share link', icon: 'link', fn: () => share(f.title, siteUrl() + '#/f/' + f.id, f.title + '\n' + ((S_(f.series_id) || {}).title || '') + '\n\nOpen: ' + siteUrl() + '#/f/' + f.id, '#/f/' + f.id) },
    { sep: true },
    { label: 'Delete folder', icon: 'trash', tone: 'danger', fn: () => delFolder(f) }
  ]);
}
function tMenu(el, t) {
  const m = canM(), p = C.practice.has(String(t.id));
  UI.menu(el, [{ head: t.title },
    { head: 'Edit' },
    { label: m ? 'Edit questions' : 'View questions', icon: m ? 'edit' : 'eye', fn: () => AX.openTest(t.id, { step: 'check' }) },
    m && { label: 'Details & marking', icon: 'settings', fn: () => AX.openTest(t.id, { step: 'details' }) },
    m && { label: 'Time & publish', icon: 'calendar', fn: () => AX.openTest(t.id, { step: 'publish' }) },
    m && isLiveT(t) && { label: 'Remove live · put in the test list', icon: 'list', fn: () => removeLive(t) },
    m && !isLiveT(t) && { label: 'Make it a live test…', icon: 'live', fn: () => AX.openTest(t.id, { step: 'publish' }) },
    m && !isLiveT(t) && { label: t.opens_at ? 'Change the date shown…' : 'Show a date on the card…', icon: 'calendar', fn: () => showDate(t) },
    { head: 'Analytics & sharing' },
    AX.can('results') && { label: 'Analytics', icon: 'chart', fn: () => openAna(t.id) },
    { label: 'Share link', icon: 'link', fn: () => AX.shareTest(t.id) },
    AX.isOwner() && { label: 'PDF notes link', icon: 'fileText', fn: () => pdfLink(t) },
    m && { head: 'Organise' },
    m && { label: p ? 'Turn practice mode off' : 'Turn practice mode on', icon: 'zap', fn: () => setPractice(t, !p) },
    m && { label: t.active === false ? 'Show to students' : 'Hide from students', icon: t.active === false ? 'eye' : 'eyeOff', fn: async () => { const r = await metaSave(t, { active: t.active === false }); if (!r.ok) return UI.err(r); changed(t.active === false ? 'Visible to students' : 'Hidden from students'); } },
    m && { label: 'Move to folder…', icon: 'folder', fn: () => moveModal(t) },
    m && testsOf(t.series_id, t.folder_id || null).length > 1 && { label: 'Reorder tests here', icon: 'sort', fn: () => reorderTests(t.series_id, t.folder_id || null) },
    m && { label: 'Duplicate…', icon: 'copy', fn: () => dupModal(t) },
    m && { head: 'Danger zone' },
    m && { label: 'Delete test', icon: 'trash', tone: 'danger', fn: () => delTest(t) }
  ]);
}
// details-only test_save (no questions → the server keeps the questions). Every field is sent because missing ones fall back to defaults.
function metaSave(t, patch) {
  return AX.api.admin('test_save', Object.assign({ id: t.id, series_id: t.series_id, folder_id: t.folder_id || null, opens_at: ms(t.opens_at), closes_at: ms(t.closes_at), result_at: ms(t.result_at),
    title: t.title, duration: t.duration, correct: t.correct, wrong: t.wrong, sort_order: +t.sort_order || 0, lock_back: !!t.lock_back, free_preview: !!t.free_preview, active: t.active !== false }, patch || {}));
}
// no live window: the test sits in the series' test list and students can start it any time (result straight after submitting)
const isLiveT = t => !!(ms(t.closes_at) || ms(t.result_at) || (ms(t.opens_at) && ms(t.opens_at) > Date.now()));
// a test in the list: the date on its card ("Held on …"), e.g. yesterday's date for a test uploaded again today
async function showDate(t) {
  const v = await UI.pickDateTime({ value: ms(t.opens_at) || Date.now() - 86400000, title: 'Date shown on the test card' });
  if (v === undefined) return;
  if (v && v > Date.now()) return UI.toast('Pick a past date. A future date would make the test “Upcoming” until then.', { tone: 'warn', ms: 6000 });
  const r = await metaSave(t, { opens_at: v || null, closes_at: null, result_at: null });
  if (!r.ok) return UI.err(r);
  changed(v ? 'Card shows: Held on ' + fmt.dt(v) : 'Date removed from the card');
}
async function removeLive(t) {
  const c = ms(t.closes_at), r0 = ms(t.result_at), now = Date.now();
  const ok = await UI.confirm({ title: 'Remove live from “' + t.title + '”?', yes: 'Put in test list', no: 'Cancel',
    text: 'The start, live-end and result times are cleared. The test stays in its series’ test list and students can start it any time; each one sees the result and answer key right after submitting.'
      + (r0 && r0 > now && t.results ? ' ' + fmt.plural(t.results, 'student') + ' who already wrote it will see their result now.' : '') + (c && c > now ? ' It is live right now: it stops being a live test at once.' : '') });
  if (!ok) return;
  const r = await metaSave(t, { opens_at: null, closes_at: null, result_at: null });
  if (!r.ok) return UI.err(r);
  changed('Live removed: the test is in the test list');
}
async function setPractice(t, on) {
  if (on && t.result_at) return UI.toast('Practice tests show answers at once: clear the result time or turn practice off', { tone: 'bad', ms: 6000, action: { label: 'Edit schedule', fn: () => AX.openTest(t.id, { step: 'publish' }) } });
  if (on && ms(t.closes_at) > Date.now() && !(await UI.confirm({ title: 'Practice mode on a live test?', text: 'Until the live end (' + fmt.dt(t.closes_at) + ') students get no instant answers: the answer key stays hidden like a live test.', yes: 'Turn on', no: 'Cancel' }))) return;
  const r = await AX.api.call('cbt_admin_practice', 'set', { id: t.id, on });
  if (!r.ok) return on ? UI.toast('Practice mode needs the v5 SQL update in Supabase', { tone: 'bad' }) : UI.err(r);
  changed(on ? 'Practice mode on: answers show after each question' : 'Practice mode off');
}
async function delTest(t) {
  const ok = await UI.confirm({ title: 'Delete “' + t.title + '”?', tone: 'danger', typeWord: 'DELETE', yes: 'Delete test',
    text: 'Students’ past scores are kept, but they can no longer review the questions.' + (t.results ? ' ' + fmt.plural(t.results, 'attempt') + ' so far.' : '') });
  if (!ok) return;
  const r = await AX.api.admin('test_delete', { id: t.id });
  if (!r.ok) return UI.err(r);
  AX.dropTestDraft(t.id);
  changed('Test deleted');
}
async function delSeries(s) {
  const n = C.tests.filter(t => t.series_id === s.id).length;
  const ok = await UI.confirm({ title: 'Delete “' + s.title + '”?', tone: 'danger', typeWord: 'DELETE', yes: 'Delete series',
    text: `This deletes the series with all its folders and ${fmt.plural(n, 'test')}. Students’ past results are kept, but they will no longer be able to review these tests. It also stops selling in the store.` });
  if (!ok) return;
  const off = await cardsOff(s.id);   // the store card first: a deleted series must never stay on sale
  if (!off.ok) return UI.toast('Nothing was deleted: its store card could not be switched off. ' + AX.errText(off), { tone: 'bad', ms: 8000 });
  const r = await AX.api.admin('series_delete', { id: s.id });
  if (!r.ok) { if (off.n) UI.toast('The series was not deleted, but its store card is now hidden. ' + AX.errText(r), { tone: 'bad', ms: 8000 }); else UI.err(r); return; }
  if (AX.seriesNew) AX.seriesNew.forget(s.id);
  UI.closeAll();
  if (off.skip) setTimeout(() => UI.toast(NOSTORE, { tone: 'warn', ms: 8000 }), 900);
  if (CUR && (CUR.view === 'series' || CUR.view === 'new')) { AX.cache.drop('catalog'); AX.emit('data:changed'); UI.toast('Series deleted'); AX.go('tests'); } else changed('Series deleted');
}
async function delFolder(f) {
  const ok = await UI.confirm({ title: 'Delete the folder “' + f.title + '”?', tone: 'danger', yes: 'Delete folder', text: 'Its tests stay in the series; they move out of the folder.' + (entriesOf(f.series_id, f).length ? ' Its ' + fmt.plural(entriesOf(f.series_id, f).length, 'resource') + ' (Drive PDFs) stay in Series › Settings › Cover photo & files.' : '') });
  if (!ok) return;
  const r = await AX.api.admin('folder_delete', { id: f.id });
  if (!r.ok) return UI.err(r);
  UI.closeAll(); changed('Folder deleted');
}

/* ---------- series / folder forms ---------- */
document.addEventListener('submit', e => { if (e.target.closest && e.target.closest('.modal,.drawer')) e.preventDefault(); }, true);
const SCOURSES = { neet: 'NEET', jee: 'JEE', cbse: 'CBSE', cuet: 'CUET' };
const lines = v => String(v || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 20);
/* ---------- the store card(s) of a series ---------- */
const NOSTORE = 'You have no Store permission: ask the owner to check that this series is not on sale in the store.';
const cardsOf = (SD, sid) => ((SD && SD.items) || []).filter(i => i.series_id === sid);
const cardOf = (SD, sid) => { const L = cardsOf(SD, sid); return L.find(i => i.active !== false) || L[0] || null; };   // the one students get
// save_item writes the whole row: send the card as it is now + only what changed (the photo stays: '__keep')
const cardSave = (it, patch) => AX.api.call('cbt_admin_store', 'save_item', Object.assign({ id: it.id || '', title: it.title, subtitle: it.subtitle || '', price: it.price, mrp: it.mrp == null ? '' : it.mrp, badge: it.badge || '',
  color: it.color || 'blue', series_id: it.series_id, sort_order: it.sort_order || 0, active: it.active !== false, features: it.features || [], image: it.image || '' }, patch || {}));
// free or deleted series: every card of it is switched off (orders and the card itself stay)
async function cardsOff(sid) {
  if (!AX.can('store', 'manage')) return { ok: true, n: 0, skip: true };
  const SD = await AX.sto.load(true);
  if (!SD || !SD.ok) return SD && SD.error === 'missing' ? { ok: true, n: 0 } : SD || { ok: false, error: 'server' };
  let n = 0;
  for (const it of cardsOf(SD, sid)) { if (it.active === false) continue; const r = await cardSave(it, { active: false }); if (!r.ok) return r; n++; }
  if (n) AX.sto.changed();
  return { ok: true, n };
}
// dates, points and plans are one row on the server: read it fresh, change only `patch`, leave out plans whose card is gone
async function metaPatch(sid, patch, items) {
  const m = await AX.api.call('cbt_admin_series_meta', 'get'); if (!m || !m.ok) return m || { ok: false, error: 'server' };
  const x = (m.series || []).find(y => y.id === sid) || {}, p = typeof patch === 'function' ? patch(x) : patch;
  if (!p) return { ok: true };
  const u = (x.u || []).filter(y => !items || items.some(i => i.id === y.item));
  return AX.api.call('cbt_admin_series_meta', 'save_series', Object.assign({ series_id: sid, starts_at: x.s || null, ends_at: x.e || null, features: x.f || [], upgrades: u }, p));
}
const newCard = (SD, sid) => ({ id: '', title: '', subtitle: '', price: 0, mrp: '', badge: '', color: 'blue', series_id: sid, sort_order: Math.max(0, ...((SD && SD.items) || []).map(x => x.sort_order || 0)) + 10, active: false, features: [], image: '' });
function openPage(sid) {   // Series page (Store) with this series already open
  AX.go('seriespage'); let n = 0;
  const t = setInterval(() => { const d = document.querySelector('details.sp-s[data-sid="' + sid + '"]'); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); } if (d || ++n > 40 || !location.hash.startsWith('#/seriespage')) clearInterval(t); }, 200);
}
async function openCard(sid) {   // today's store card editor of this series
  const SD = await AX.sto.load(false), it = SD && SD.ok ? cardOf(SD, sid) : null;
  if (!it) { AX.go('store/items'); return UI.toast('This series has no store card yet.', { tone: 'warn' }); }
  AX.go('store/items'); const L = await AX.mods.store.search(String(it.title).toLowerCase()); const x = L.find(y => y.title === it.title); if (x) x.run();
}
AX.srs = { cardsOf, cardOf, cardSave, cardsOff, metaPatch, newCard, openPage, openCard, isDraft: s => isDraft(s), row: t => testRow(t), move: (t, to) => moveModal(t, to), dup: (t, to) => dupModal(t, to), status: t => status(t, C.practice), cover: id => COV.get(id) || '' };
AX.newSeries = sid => AX.go('tests/new' + (sid ? '/' + sid : ''));   // the one place to make a series (m-series.js)

// Edit an existing series: the app and the store card. Only the fields that were changed here are saved.
async function seriesModal(s) {
  if (!canM() || !s) return;
  const st = AX.can('store', 'manage');
  let SD = null, MS = null, metaOk = false;
  if (st) {
    const [a, m] = await Promise.all([AX.sto.load(false), AX.api.call('cbt_admin_series_meta', 'get')]);
    SD = a && a.ok ? a : null; metaOk = !!(m && m.ok); MS = metaOk ? (m.series || []).find(x => x.id === s.id) || null : null;
  }
  const items = SD ? SD.items : [], it = SD ? cardOf(SD, s.id) : null;
  const v32 = !items.length || 'section' in items[0], sells = st && !!SD;
  const secs = [...new Set([...(SD ? SD.settings.sections || [] : []), ...items.map(x => x.section), 'Full syllabus', 'Subject-wise', 'Chapter-wise', 'Topic-wise'].map(x => String(x || '').trim()).filter(Boolean))];
  const pm = String(s.price_label || '').replace(/,/g, '').match(/\d+/);
  const price0 = it ? it.price : pm ? +pm[0] : '', feats0 = it && (it.features || []).length ? it.features : (MS && MS.f) || [];
  UI.modal({
    title: 'Edit series', sub: s.title, size: 'wide',
    body: h`<form id="sf" class="col gap16" autocomplete="off">
      ${AX.f.input({ name: 'title', label: 'Series name', value: s.title, max: 120, placeholder: 'NEET Test Series 2027' })}
      ${AX.f.textarea({ name: 'description', label: 'Description', value: s.description, rows: 3, max: 600, placeholder: 'What is inside, who it is for', hint: sells ? 'Shown on the series page, the store card and the Explore page.' : '' })}
      <div class="fld"><label>Type</label>${AX.f.seg({ name: 'is_free', value: s.is_free ? '1' : '0', options: [{ value: '1', label: 'Free for every student (NEET, JEE, all — no enrolment)' }, { value: '0', label: 'Students need access (paid, or free enrolment from the store)' }] })}
        <div class="hint">“Free for every student” opens this series for ALL students, any exam and class. For a free series that students take themselves, choose “Students need access” and set the price to 0: any student (any exam, any class) can tap Enrol free; nobody gets it without enrolling.</div></div>
      <div id="sf-pw" class="col gap16 ${s.is_free ? 'hide' : ''}">${sells
        ? h`<div class="form-grid">${AX.f.input({ name: 'price', label: 'Price ₹ (0 = free enrolment)', type: 'number', value: price0, min: 0, inputmode: 'numeric', hint: '₹0 = free enrolment: students tap Enrol free, only they get it. The MRP can stay and shows struck through.' })}${AX.f.input({ name: 'mrp', label: 'MRP ₹ (optional, shown struck)', type: 'number', value: it && it.mrp != null ? it.mrp : '', min: 0, inputmode: 'numeric' })}${AX.f.input({ name: 'badge', label: 'Badge (optional)', value: it ? it.badge : '', max: 24, placeholder: 'e.g. Bestseller' })}</div>`
        : AX.f.input({ name: 'price_label', label: 'Price label', value: s.price_label, max: 40, placeholder: '₹499' })}
        ${sells && v32 ? h`<div class="form-grid"><div class="fld"><label>Show for</label>${AX.f.seg({ name: 'course', value: it ? it.course || '' : '', options: [{ value: '', label: 'Everyone' }, ...Object.entries(SCOURSES).map(([value, l]) => ({ value, label: l + ' only' }))] })}</div>
          <div class="fld"><label for="sf-sec">Store section (one row)</label><input class="inp" id="sf-sec" name="section" maxlength="40" list="sf-secl" value="${it ? it.section || '' : ''}" placeholder="e.g. Full syllabus"><datalist id="sf-secl">${join(secs, t => h`<option value="${t}">`)}</datalist></div></div>` : ''}
        ${sells ? AX.f.switch({ name: 'buy_on', value: it ? it.buy_on !== false : true, label: 'Buy now is on', hint: 'Turn off for a series that is not launched yet: students see “Coming soon”.' }) : ''}</div>
      ${st ? h`<div class="grid g2">${UI.dtField({ name: 'starts_at', label: 'Starts on', value: MS ? MS.s || null : null, clear: true })}${UI.dtField({ name: 'ends_at', label: 'Ends on', value: MS ? MS.e || null : null, clear: true })}</div>
        ${AX.f.textarea({ name: 'features', label: 'What students get — one point per line', value: feats0.join('\n'), rows: 4, placeholder: '20 full-length tests\nAll-India rank after every test', hint: 'Shown on the store card, the Explore page and “This series includes”.' })}` : ''}
      ${AX.f.input({ name: 'sort_order', label: 'Order', type: 'number', value: s.sort_order || 0, hint: 'Smaller numbers show first.' })}
      ${AX.f.switch({ name: 'active', value: s.active !== false, label: 'Visible to students', hint: 'Hidden series do not show in the student app or on the store.' })}
      <div class="xs mut">Cover photo: Series → Settings. It is used on the store card too.</div></form>`,
    foot: h`<button class="btn ghost danger" data-act="del">${icon('trash', 16)} Delete</button><span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="save">${icon('check', 16)} Save</button>`,
    onOpen(el, close) {
      const f = el.querySelector('#sf'); UI.wire(f); const d0 = AX.f.read(f);
      AX.f.wireSeg(f, (n, v) => { if (n === 'is_free') f.querySelector('#sf-pw').classList.toggle('hide', v === '1'); });
      AX.act(el, {
        del() { close(); delSeries(s); },
        async save(b) {
          AX.f.clearErrors(f); const d = AX.f.read(f), free = d.is_free === '1';
          if (!String(d.title || '').trim()) return AX.f.error(f, 'title', 'Please enter a name');
          const price = parseInt(d.price, 10), mrp = d.mrp === '' || d.mrp == null ? '' : parseInt(d.mrp, 10) || 0;
          if (sells && !free) { if (!(price >= 0)) return AX.f.error(f, 'price', 'Enter the price (0 for a free enrolment)'); if (price > 200000) return AX.f.error(f, 'price', 'Price can be at most ₹2,00,000'); if (mrp !== '' && (mrp < 0 || mrp > 1000000)) return AX.f.error(f, 'mrp', 'Check the MRP'); }
          if (st && d.starts_at && d.ends_at && +d.ends_at <= +d.starts_at) return UI.toast('The end must be after the start.', { tone: 'bad' });
          const val = v => v == null ? '' : String(v).trim(), ch = k => val(d[k]) !== val(d0[k]), typeCh = free !== !!s.is_free, same = (a, b) => val(a) === val(b);
          // hiding or making it free switches the card off; showing it again asks about a card that is hidden
          let cardOn = false;
          if (sells && !free && it && it.active === false && d.active && (typeCh || ch('active'))) cardOn = await UI.confirm({ title: 'Show it in the store too?', text: 'The store card of this series is hidden now. Without it students cannot buy or enrol.', yes: 'Show in store', no: 'Keep it hidden' });
          // v132: free for every student → students need access: say what happens to the students who have it today
          if (s.is_free && !free) { const c = await freeToAccessSheet(s); if (!c) return; if (c === 'keep') { const k = await keepAttempted(s); if (!k.ok) return UI.toast(k.msg, { tone: 'bad', ms: 7000 }); } }
          await UI.busy(b, async () => {
            const sid = s.id, title = d.title.trim(), desc = val(d.description), features = lines(d.features), feats = ch('features'); let warn = '', touched = false;
            // 1. the store card first: it decides what students pay, and it must be off before the series is free or hidden
            if (free || (!d.active && ch('active'))) {
              const o = await cardsOff(sid);
              if (!o.ok) return UI.toast('Nothing was saved: the store card could not be switched off. ' + AX.errText(o), { tone: 'bad', ms: 8000 });
              if (o.skip && (typeCh || ch('active'))) warn = NOSTORE;
            }
            let cur = null;
            if (sells && !free) {
              const F = await AX.sto.load(true); if (!F || !F.ok) return UI.err(F || {});
              cur = cardOf(F, sid);
              const p = {};
              if (cur) {
                if (ch('title') && same(cur.title, String(s.title).trim().slice(0, 80))) p.title = title;   // a card with its own name or line keeps it
                if (ch('description') && same(cur.subtitle, val(s.description).slice(0, 200))) p.subtitle = desc.slice(0, 200);
                if (price !== +cur.price && (ch('price') || typeCh)) p.price = price;
                if (ch('mrp')) p.mrp = mrp;
                if (ch('badge')) p.badge = val(d.badge);
                if (feats) p.features = features;
                if (Object.keys(p).length) { const r = await cardSave(cur, p); touched = true; if (!r.ok) return UI.toast('Nothing was saved. Store card: ' + AX.errText(r), { tone: 'bad', ms: 7000 }); }
              }
            }
            // 2. the series: changed fields only
            const S = { id: sid };
            if (ch('title')) S.title = title; if (ch('description')) S.description = d.description || ''; if (typeCh) S.is_free = free; if (ch('sort_order')) S.sort_order = +d.sort_order || 0; if (ch('active')) S.active = !!d.active;
            if (!sells) { if (ch('price_label')) S.price_label = d.price_label || ''; }
            else if (free ? typeCh : ch('price') || typeCh) S.price_label = free ? '' : price === 0 ? 'Free enrolment' : '₹' + price.toLocaleString('en-IN');
            if (Object.keys(S).length > 1) { const r = await AX.api.admin('series_save', S); if (!r.ok) { if (touched) AX.sto.changed(); return r.error === 'title' ? AX.f.error(f, 'title', 'Please enter a name') : UI.err(r); } }
            // 3. a new card (the series was never in the store), or the hidden one shown again
            if (sells && !free) {
              const want = typeCh || ['price', 'mrp', 'badge', 'course', 'section', 'buy_on', 'features'].some(ch), made = !cur && want; let r = { ok: true };
              if (made) { const c = await AX.api.rpc('cbt_admin_series_cover', { p_series: sid }); r = await cardSave(newCard(AX.sto.cur, sid), { title, subtitle: desc.slice(0, 200), price, mrp, badge: val(d.badge), features, image: c && c.ok && c.cover ? c.cover : '', active: !!d.active }); touched = true; }
              else if (cur && cardOn) { const F = await AX.sto.load(true); r = await cardSave(cardOf(F, sid) || cur, { active: true }); touched = true; }
              if (!r.ok) warn = 'Series saved — but the store card could not be saved. ' + AX.errText(r);
              const iid = cur ? cur.id : made && r.ok ? r.id : '';
              if (iid) {
                const x = async (go, fn, act, data, msg) => { if (!go) return; const p = await AX.api.call(fn, act, data); touched = true; if (!p.ok) warn = warn || msg + ' ' + AX.errText(p); };
                await x(v32 && (made ? d.course || clean(d.section) : ch('course') || ch('section')), 'cbt_admin_store_layout', 'place', { item: iid, course: d.course || '', section: clean(d.section) }, 'Saved — but NEET / JEE and the section could not be saved.');
                await x(made ? !d.buy_on : ch('buy_on'), 'cbt_admin_store_launch', 'buy', { item: iid, on: !!d.buy_on }, 'Saved — but Buy now could not be changed.');
                await x(desc && (made || (ch('description') && same(cur.description, val(s.description)))), 'cbt_admin_store_explore', 'desc', { item: iid, description: desc.slice(0, 6000) }, 'Saved — but the Explore page text could not be saved.');
              }
            }
            // 4. dates and points of the series page (points written there on their own stay)
            if (st && metaOk && (ch('starts_at') || ch('ends_at') || feats)) {
              const m = await metaPatch(sid, x => { const p = {}, fx = (x.f || []).join('\n'); if (ch('starts_at')) p.starts_at = d.starts_at || null; if (ch('ends_at')) p.ends_at = d.ends_at || null; if (feats && (!fx || fx === feats0.join('\n'))) p.features = features; return Object.keys(p).length ? p : null; }, SD ? (AX.sto.cur || SD).items : null);
              touched = true; if (!m.ok) warn = warn || 'Saved — but the dates and points could not be saved. ' + AX.errText(m, 'supabase_v64_series_page.sql');
            }
            if (touched) AX.sto.changed();
            close(true); changed(warn ? undefined : 'Saved'); if (warn) UI.toast(warn, { tone: 'warn', ms: 7000 });
          });
        }
      });
    }
  });
}
/* ---------- Free for every student → Students need access (v132) ----------
   Every student has this series today (is_free). After the switch only students with access keep it. Two choices:
   remove it from everyone, or keep it for the students who already attempted a test of it (they get access first, then the series is saved). */
async function freeToAccessSheet(s) {
  const L = AX.can('students', 'view') ? await AX.api.call('cbt_admin_access_bulk', 'list', { series_id: s.id }) : null;
  const rows = L && L.ok ? L.students : null, tried = rows ? rows.filter(x => x.tried && !x.has).length : null;
  const canKeep = !!rows && AX.can('students', 'manage');
  return new Promise(res => {
    let done = false;
    UI.modal({ title: 'Stop this series being free for everyone?', sub: s.title, size: 'narrow', sheet: true,
      body: h`<p class="tx2" style="line-height:1.6">Today <b>every student</b> can open this series (NEET, JEE, all). After you save, only students who have <b>access</b> can open it. Choose what happens to the students who have it now.</p>
        <div class="col gap10 mt12">
          <button type="button" class="btn lg" data-pick="remove" style="justify-content:flex-start;text-align:left;height:auto;padding:12px 14px"><span>${icon('lock', 18)}</span><span><b>Remove it from everyone</b><span class="xs mut" style="display:block;white-space:normal">Nobody has it until you give it (Students tab) or they enrol / buy in the store.</span></span></button>
          <button type="button" class="btn lg" data-pick="keep" ${canKeep ? '' : raw('disabled')} style="justify-content:flex-start;text-align:left;height:auto;padding:12px 14px"><span>${icon('unlock', 18)}</span><span><b>Keep it for students who already attempted a test of it</b><span class="xs mut" style="display:block;white-space:normal">${canKeep ? (tried ? fmt.plural(tried, 'student') + ' get access first; everybody else loses it.' : 'No student has attempted a test yet, so this is the same as removing it from everyone.') : 'Not available: run supabase_v132_free_enrol.sql (then supabase_v35_admin_team.sql) and sign in with the Students · manage permission.'}</span></span></button>
        </div>`,
      foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button>`,
      onClose() { if (!done) res(null); },
      onOpen(el, close) { el.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b || b.disabled) return; done = true; res(b.dataset.pick); close(true); }); } });
  });
}
async function keepAttempted(s) {
  const L = await AX.api.call('cbt_admin_access_bulk', 'list', { series_id: s.id });
  if (!L.ok) return { ok: false, msg: 'Could not list the students. ' + AX.errText(L, 'supabase_v132_free_enrol.sql') + ' Nothing was changed.' };
  const ids = L.students.filter(x => x.tried && !x.has).map(x => x.id);
  for (let i = 0; i < ids.length; i += 2000) {
    const g = await AX.api.call('cbt_admin_access_bulk', 'give', { series_id: s.id, student_ids: ids.slice(i, i + 2000) });
    if (!g.ok) return { ok: false, msg: 'Could not give access to the students who attempted it. ' + AX.errText(g) + ' The series was not changed.' };
  }
  return { ok: true, n: ids.length };
}
const clean = v => String(v || '').replace(/[<>"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
function folderModal(sid, fo) {
  if (!canM()) return;
  const isNew = !fo;
  const fs = ((C && C.folders) || []).filter(f => f.series_id === sid);
  fo = fo || { title: '', sort_order: Math.max(0, ...fs.map(x => +x.sort_order || 0)) + 1, active: true };
  UI.modal({
    title: isNew ? 'New folder' : 'Edit folder', sub: (S_(sid) || {}).title || '', size: 'narrow',
    body: h`<form id="ff" class="col gap16">${AX.f.input({ name: 'title', label: 'Folder name', value: fo.title, max: 80, placeholder: 'Day 1' })}
      ${AX.f.input({ name: 'sort_order', label: 'Order', type: 'number', value: fo.sort_order || 0, hint: 'Smaller numbers show first.' })}
      ${AX.f.switch({ name: 'active', value: fo.active !== false, label: 'Visible to students' })}
      ${!isNew ? h`<div class="xs mut">Deleting a folder keeps its tests; they move to the series itself.</div>` : ''}</form>`,
    foot: h`${!isNew ? h`<button class="btn ghost danger" data-act="del">${icon('trash', 16)} Delete</button>` : ''}<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="save">${icon('check', 16)} Save</button>`,
    onOpen(el, close) {
      const f = el.querySelector('#ff');
      f.querySelector('[name=title]').addEventListener('keydown', e => { if (e.key === 'Enter') el.querySelector('[data-act=save]').click(); });
      AX.act(el, {
        del() { close(); delFolder(fo); },
        async save(b) {
          AX.f.clearErrors(f); const d = AX.f.read(f);
          if (!String(d.title || '').trim()) return AX.f.error(f, 'title', 'Please enter a name');
          const nm = String(d.title).trim().toLowerCase();
          if (fs.some(x => (isNew || x.id !== fo.id) && String(x.title || '').trim().toLowerCase() === nm)) return AX.f.error(f, 'title', 'This series already has a folder with this name');
          const moveRes = !isNew && LK[sid] && LK[sid].ok && String(fo.title).trim() !== String(d.title).trim() ? linksOf(sid, fo) : [];   // its Drive resources follow the new name
          await UI.busy(b, async () => {
            const r = await AX.api.admin('folder_save', { id: isNew ? null : fo.id, series_id: sid, title: d.title.trim(), sort_order: +d.sort_order || 0, active: !!d.active });
            if (!r.ok) return r.error === 'title' ? AX.f.error(f, 'title', 'Please enter a name') : UI.err(r);
            if (moveRes.length) { const a = await AX.api.call('cbt_admin_files', 'arrange', { series_id: sid, items: moveRes.map(x => ({ id: x.id, folder: d.title.trim(), sort: (LK[sid].lay[x.id] || {}).sort || 0 })) }); if (!a.ok) UI.err(a); else await loadLinks(sid, null); }
            close(true); changed(isNew ? 'Folder created' : 'Saved');
          });
        }
      });
    }
  });
}
/* ---------- reorder ---------- */
function reorderTests(sid, fid) {
  const list = testsOf(sid, fid);
  reorder('Reorder tests', list.map(t => ({ id: t.id, t: t.title, s: t.sort_order })), (x, n) => metaSave(T_(x.id), { sort_order: n }));
}
function reorder(title, items, saveOne) {
  if (!canM()) return;
  let L = items.slice();
  const rows = () => h`<div class="ts-ro">${join(L, (x, i) => h`<div class="r" draggable="true" data-di="${i}"><span class="grip" aria-hidden="true">${icon('menu', 14)}</span><span class="n">${i + 1}</span><b>${x.t}</b><button class="ibtn sm" data-act="mv" data-i="${i}" data-d="-1" ${i ? '' : raw('disabled')} aria-label="Move up">${icon('chevU', 16)}</button><button class="ibtn sm" data-act="mv" data-i="${i}" data-d="1" ${i < L.length - 1 ? '' : raw('disabled')} aria-label="Move down">${icon('chevD', 16)}</button></div>`)}</div>`;
  UI.modal({
    title, sub: 'Students see them in this order. Drag a row (computer) or use the arrows.', size: 'narrow',
    body: h`<div id="ro">${rows()}</div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="save">${icon('check', 16)} Save order</button>`,
    onOpen(el, close) {
      // computer: drag a row to its place (the arrows stay for phones and keyboards)
      let from = -1;
      el.addEventListener('dragstart', e => { const r = e.target.closest('[data-di]'); if (!r) return; from = +r.dataset.di; r.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(from)); } catch (x) {} });
      el.addEventListener('dragover', e => { const r = e.target.closest('[data-di]'); if (from < 0 || !r) return; e.preventDefault(); el.querySelectorAll('.r.over').forEach(x => x.classList.remove('over')); r.classList.add('over'); });
      el.addEventListener('dragend', () => { from = -1; el.querySelectorAll('.r.drag,.r.over').forEach(x => x.classList.remove('drag', 'over')); });
      el.addEventListener('drop', e => { const r = e.target.closest('[data-di]'); if (from < 0 || !r) return; e.preventDefault(); const to = +r.dataset.di; if (to !== from) { const [x] = L.splice(from, 1); L.splice(to, 0, x); } from = -1; AX.set(el.querySelector('#ro'), rows()); });
      AX.act(el, {
        mv(b) { const i = +b.dataset.i, j = i + +b.dataset.d; [L[i], L[j]] = [L[j], L[i]]; AX.set(el.querySelector('#ro'), rows()); const nb = el.querySelector('[data-act=mv][data-i="' + j + '"][data-d="' + b.dataset.d + '"]'); if (nb && !nb.disabled) nb.focus(); },
        async save(b) {
          const todo = L.map((x, i) => ({ x, n: i + 1 })).filter(y => +y.x.s !== y.n);
          if (!todo.length) return close(true);
          await UI.busy(b, async () => {
            for (const y of todo) { const r = await saveOne(y.x, y.n); if (!r.ok) { UI.err(r); changed(); return; } }
            close(true); changed('Order saved');
          });
        }
      });
    }
  });
}
/* ---------- move / duplicate ---------- */
function folderSelect(sid, cur) {
  return h`<option value="">No folder</option>${join(C.folders.filter(f => f.series_id === sid).sort(bySort), f => h`<option value="${f.id}" ${f.id === cur ? raw('selected') : ''}>${f.title}</option>`)}<option value="__new">+ New folder…</option>`;
}
function moveModal(t, to) {
  const at = to || t.series_id;
  UI.modal({
    title: 'Move “' + t.title + '”', size: 'narrow',
    body: h`<form id="mvf" class="col gap16">
      <div class="fld"><label for="mv-s">Series</label><select class="inp" id="mv-s">${join(C.series.slice().sort(bySort), s => h`<option value="${s.id}" ${s.id === at ? raw('selected') : ''}>${s.title}</option>`)}</select></div>
      <div class="fld"><label for="mv-f">Folder</label><select class="inp" id="mv-f">${folderSelect(at, at === t.series_id ? t.folder_id : '')}</select></div>
      <div class="fld hide" id="mv-nw"><label for="mv-n">New folder name</label><input class="inp" id="mv-n" maxlength="80" placeholder="e.g. Day 1"></div></form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="go">${icon('check', 16)} Move</button>`,
    onOpen(el, close) {
      const s = el.querySelector('#mv-s'), f = el.querySelector('#mv-f'), nw = el.querySelector('#mv-nw');
      s.addEventListener('change', () => { AX.set(f, folderSelect(s.value, '')); nw.classList.add('hide'); });
      f.addEventListener('change', () => nw.classList.toggle('hide', f.value !== '__new'));
      AX.act(el, { async go(b) {
        await UI.busy(b, async () => {
          let fid = f.value || null;
          if (fid === '__new') {
            const name = el.querySelector('#mv-n').value.trim(); if (!name) return UI.toast('Type the folder name', { tone: 'warn' });
            const ex = C.folders.find(x => x.series_id === s.value && x.title.trim().toLowerCase() === name.toLowerCase());
            if (ex) fid = ex.id; else { const r = await AX.api.admin('folder_save', { series_id: s.value, title: name }); if (!r.ok) return UI.err(r); fid = r.id; }
          }
          const r = await metaSave(t, { series_id: s.value, folder_id: fid });
          if (!r.ok) return UI.err(r);
          close(true); changed('Moved');
        });
      } });
    }
  });
}
function dupModal(t, to) {
  const at = to || t.series_id;
  UI.modal({
    title: 'Duplicate test', size: 'narrow', sub: t.title,
    body: h`<div class="callout info">${icon('info')}<div class="sm">Makes a copy with all questions. The copy is <b>hidden</b> until you show it, so you can edit it first. To <b>move</b> a test instead, use “Move to…”.</div></div>
      <form id="df" class="col gap16 mt16">${AX.f.input({ name: 'title', label: 'Name of the copy', value: t.title + ' (copy)', max: 120 })}
      <div class="fld"><label for="f-dser">Series</label><select class="inp" id="f-dser" name="series_id">${join(C.series.slice().sort(bySort), s => h`<option value="${s.id}" ${s.id === at ? raw('selected') : ''}>${s.title}</option>`)}</select></div>
      ${t.opens_at || t.closes_at || t.result_at ? h`<label class="row gap6 sm" style="align-items:flex-start"><input type="checkbox" id="f-dlive" style="margin-top:3px"><span><b>Keep it a live test</b> (copy the start, live-end and result times). Off = the copy goes straight into the test list, no live.</span></label>` : ''}</form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="go" data-busy="Copying…">${icon('copy', 16)} Create copy</button>`,
    onOpen(el, close) {
      AX.act(el, { async go(b) {
        const f = el.querySelector('#df'), d = AX.f.read(f);
        if (!String(d.title || '').trim()) return AX.f.error(f, 'title', 'Please enter a name');
        await UI.busy(b, async () => {
          const r = await AX.api.call('cbt_admin2', 'duplicate', { id: t.id, title: d.title.trim(), series_id: d.series_id });
          if (!r.ok) return ['unknown', 'unknown_action', 'missing', 'server'].includes(r.error) ? UI.toast('Duplicating needs the v6 SQL update in Supabase', { tone: 'bad' }) : UI.err(r);
          const lv = el.querySelector('#f-dlive');
          if (lv && !lv.checked && r.id) {   // the copy must not go live again by itself
            const r2 = await metaSave(Object.assign({}, t, { id: r.id, series_id: d.series_id, folder_id: d.series_id === t.series_id ? t.folder_id : null, title: d.title.trim(), active: false }), { opens_at: null, closes_at: null, result_at: null });
            if (!r2.ok) UI.toast('Copy made, but its live times could not be cleared: open it → Time & publish → “Straight to the test list”', { tone: 'warn', ms: 8000 });
          }
          close(true); AX.cache.drop('catalog'); AX.emit('data:changed'); AX.emit('tests:changed');
          UI.toast('Copy created (hidden)', r.id ? { action: { label: 'Open', fn: () => AX.openTest(r.id) } } : {});
        });
      } });
    }
  });
}
/* ---------- share ---------- */
function share(title, url, msg, tip) {
  UI.modal({
    title: 'Share “' + title + '”', size: 'narrow',
    body: h`<p class="sm tx2">Send this link anywhere — WhatsApp, Telegram, Instagram bio, banners. It opens this directly in the student app. New students can tap “Request access” and you approve them.</p>
      <div class="row mt16"><input class="inp mono sm grow" value="${url}" readonly aria-label="Link">${UI.copyBtn(url, 'Copy')}</div>
      <div class="well sm mt16" style="white-space:pre-wrap">${msg}</div>
      ${tip ? h`<p class="xs mut mt12">Tip: use <span class="mono">${tip}</span> as the link of a Home banner.</p>` : ''}`,
    foot: h`<a class="btn soft" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${icon('whatsapp', 16)} WhatsApp</a><a class="btn" href="https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}" target="_blank" rel="noopener">${icon('telegram', 16)} Telegram</a>${navigator.share ? h`<button class="btn" data-act="native">${icon('send', 16)} More</button>` : ''}<span class="sp"></span><button class="btn pri" data-close>Done</button>`,
    onOpen(el) { AX.act(el, { async native() { try { await navigator.share({ title, text: msg, url }); } catch (e) {} } }); }
  });
}
AX.shareSeries = async id => {
  const c = C || await AX.data.catalog(); const s = (c.series || []).find(x => x.id === id); if (!s) return;
  const url = siteUrl() + '#/s/' + id;
  share(s.title, url, `${s.title}\n${s.description ? s.description + '\n' : ''}\nOpen: ${url}`, '#/s/' + id);
};
AX.shareTest = async id => {
  const c = (C && C.tests.some(t => t.id === id)) ? C : await AX.data.catalog(true); const t = ((c && c.tests) || []).find(x => x.id === id); if (!t) return;
  const s = (c.series || []).find(x => x.id === t.series_id) || {}, st = status(t, c.practice || new Set());
  const path = t.folder_id ? '#/f/' + t.folder_id : '#/s/' + t.series_id, url = siteUrl() + path;
  const when = st.k === 'sched' ? '🗓 ' + st.sub : st.k === 'live' ? '🔴 Live now · till ' + fmt.dt(t.closes_at) : '';
  share(t.title, url, `📝 ${t.title}\n${s.title || ''}\n${fmt.plural(t.questions || 0, 'question')} · ${t.duration} min${when ? '\n' + when : ''}\n\nOpen: ${url}`, path);
};

/* ---------- v77: announcements of a series, shown only to students who bought it (cbt_admin_series_posts) ---------- */
function annDrawer(s) {
  const m = canM(); let L = null, err = '';
  const body = () => h`<div class="callout info mb16">${icon('info')}<div class="sm">Only students who have this series see these, in its <b>Announcements</b> tab. Students who have not bought it see the tab locked.</div></div>
    ${m ? h`<div class="card flat"><div class="col gap16">
      <div class="fld"><label for="an-t">Title</label><input class="inp" id="an-t" maxlength="120" placeholder="e.g. Test 05 moved to Sunday"></div>
      <div class="fld"><label for="an-b">Message</label><textarea class="inp" id="an-b" rows="5" maxlength="3000" placeholder="Write the announcement. Use Add link for a button students can tap."></textarea>
        <div class="row gap8 mt8"><button type="button" class="btn sm soft" data-act="addLink">${icon('link', 15)} Add link</button><span class="xs mut">Puts a tap button in the message.</span></div></div>
      <label class="row gap8 sm"><input type="checkbox" id="an-p"> Pin to the top</label>
      <button class="btn pri" data-act="add">${icon('send', 15)} Post announcement</button></div></div>` : ''}
    <div class="section-t">Posted · ${L ? L.length : '…'}</div>
    ${err ? h`<div class="callout warn">${icon('info')}<div class="sm">${err}</div></div>` : !L ? UI.skeleton(2)
      : L.length ? h`<div class="col gap12">${join(L, a => h`<div class="card flat"><div class="row top"><div class="grow">${a.pinned ? UI.pill('Pinned', 'warn') : ''} <span class="xs mut">${fmt.dt(a.at)}</span>${a.title ? h`<div><b>${a.title}</b></div>` : ''}<p class="sm mt4" style="white-space:pre-wrap">${a.body}</p></div>
          ${m ? h`<div class="col gap6"><button class="btn xs" data-act="pin" data-id="${a.id}">${a.pinned ? 'Unpin' : 'Pin'}</button><button class="btn xs danger" data-act="del" data-id="${a.id}">${icon('trash', 13)} Delete</button></div>` : ''}</div></div>`)}</div>`
      : UI.empty({ icon: 'bell', title: 'No announcements yet' })}`;
  UI.drawer({
    title: 'Announcements', sub: s.title, body: body(),
    onOpen(el, close, api) {
      const redraw = () => api.set(body());
      const load = async () => { const r = await AX.api.call('cbt_admin_series_posts', 'get', { series_id: s.id });
        if (r.ok) { L = r.items || []; err = ''; } else err = r.error === 'missing' ? 'Run supabase_v77_free_vs_paid.sql and then supabase_v35_admin_team.sql in Supabase first.' : AX.errText(r);
        if (el.isConnected) redraw(); };
      load();
      const save = async (d) => { const r = await AX.api.call('cbt_admin_series_posts', 'save', d); if (!r.ok) { UI.toast(r.error === 'empty' ? 'Write a title or a message' : AX.errText(r), { tone: 'bad' }); return false; } await load(); return true; };
      AX.act(el, {
        async add(b) {
          const t = el.querySelector('#an-t').value.trim(), m2 = el.querySelector('#an-b').value.trim(), p = el.querySelector('#an-p').checked;
          await UI.busy(b, async () => { if (await save({ series_id: s.id, title: t, body: m2, pinned: p })) UI.toast('Announcement posted'); });
        },
        addLink() {
          const ta = el.querySelector('#an-b');
          UI.modal({ title: 'Add a link button', size: 'narrow',
            body: h`<form class="col gap16"><div class="fld"><label for="lk-t">Button text</label><input class="inp" id="lk-t" maxlength="40" placeholder="e.g. Join Telegram channel"></div>
              <div class="fld"><label for="lk-u">Link</label><input class="inp" id="lk-u" maxlength="400" inputmode="url" placeholder="https://t.me/…"></div>
              <div class="xs mut">The link must start with https://. Students see a button with this text.</div></form>`,
            foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="ok">${icon('check', 16)} Add</button>`,
            onOpen(m, close) { AX.act(m, { ok() {
              const t = m.querySelector('#lk-t').value.replace(/[\[\]()<>\\\r\n]/g, '').trim(), u = m.querySelector('#lk-u').value.trim();
              if (!t) return UI.toast('Write the button text', { tone: 'warn' });
              if (!/^https:\/\/[^\s<>"'()\\]{3,380}$/.test(u)) return UI.toast('The link must start with https:// and have no spaces or brackets', { tone: 'warn' });
              const tag = '[' + t + '](' + u + ')', a = ta.selectionStart == null ? ta.value.length : ta.selectionStart, z = ta.selectionEnd == null ? a : ta.selectionEnd, pre = ta.value.slice(0, a);
              ta.value = pre + (a && !/\s$/.test(pre) ? ' ' : '') + tag + ta.value.slice(z); close(true); ta.focus(); } }); } });
        },
        async pin(b) { const a = L.find(x => x.id === b.dataset.id); if (a) await save({ id: a.id, series_id: s.id, title: a.title, body: a.body, pinned: !a.pinned }); },
        async del(b) {
          if (!(await UI.confirm({ title: 'Delete this announcement?', yes: 'Delete', tone: 'danger' }))) return;
          const r = await AX.api.call('cbt_admin_series_posts', 'delete', { id: b.dataset.id }); if (!r.ok) return UI.err(r); UI.toast('Deleted'); await load();
        }
      });
    }
  });
}

/* ---------- cover & files ---------- */
// Create Centre: upload notes / a PDF or add a Drive link (video, notes) — choose the series, then the usual Resources form
AX.uploadResource = async () => {
  if (!canM()) return UI.toast('You can view tests but not change them.', { tone: 'warn' });
  const c = await AX.data.catalog(); if (!c || !c.ok) return UI.err(c || {});
  C = c; if (!C.practice) C.practice = new Set();
  const L = C.series.slice().sort(bySort); if (!L.length) return UI.toast('Create a test series first', { tone: 'warn' });
  if (L.length === 1) return mediaDrawer(L[0].id);
  UI.modal({ title: 'Add to which series?', sub: 'Students find it in that series under Resources.', size: 'narrow', foot: null,
    body: h`<div class="list">${join(L, s => h`<button type="button" class="li click" data-close data-sid="${s.id}" style="width:100%;border:0;background:none;text-align:left">${icon('layers', 16)}<span class="grow t">${s.title}</span>${icon('chevR', 15)}</button>`)}</div>`,
    onOpen(el) { el.addEventListener('click', e => { const b = e.target.closest('[data-sid]'); if (b) setTimeout(() => mediaDrawer(b.dataset.sid), 80); }); } });
};
function mediaDrawer(sid) {
  if (!canM()) return;
  let kind = 'syllabus', file = null, busy = false, OPENS = {}, LAY = null, R89 = false, src = 'up', acc = 'paid';   // R89: supabase_v89_file_access.sql is run (free / paid per file, Drive links)
  // v77: folders and order of the files (supabase_v77_free_vs_paid.sql); students see them in this order, grouped by folder
  const ordered = () => { const L = (S_(sid) || {}).files || []; return L.map((f, i) => [f, i]).sort((a, b) => ((LAY && LAY[a[0].id] ? LAY[a[0].id].sort : 0) - (LAY && LAY[b[0].id] ? LAY[b[0].id].sort : 0)) || a[1] - b[1]).map(x => x[0]); };
  const folderOf = f => (LAY && LAY[f.id] && LAY[f.id].folder) || '';
  let NEWF = [];   // folders made here that have no file yet
  // sections in the order students see them: [{name, files}] ('' = no folder: shown under Schedule / Syllabus / Notes)
  const sections = () => { const M = new Map(); ordered().forEach(f => { const k = folderOf(f); if (!M.has(k)) M.set(k, []); M.get(k).push(f); });
    NEWF = NEWF.filter(n => !M.has(n)); NEWF.forEach(n => M.set(n, [])); return [...M].map(([name, files]) => ({ name, files })); };
  const kindName = k => ({ schedule: 'Schedule', syllabus: 'Syllabus', notes: 'Notes' })[k] || 'Notes';
  const L89 = f => (LAY && LAY[f.id]) || {};   // v89: {free, link} of a file
  const fileRow = (f, sec) => { const S = sec ? sections() : null, me = sec ? sec.files : null, i = me ? me.indexOf(f) : -1;
    return h`<div class="ts-file"><span class="ts-ic ${L89(f).link ? 'drive' : f.kind === 'schedule' ? 'info' : f.kind === 'notes' ? 'vio' : 'gold'}">${icon(L89(f).link ? 'link' : /\.pdf$/i.test(f.name || '') ? 'pdf' : 'image', 18)}</span><div class="grow"><b class="ell" style="display:block">${f.title}</b><div class="ts-rm">${L89(f).link ? h`<span class="ts-tag drive">Google Drive</span>` : h`<span class="ts-tag up">Uploaded · ${(f.size || 0) >= 1048576 ? ((f.size || 0) / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((f.size || 0) / 1024)) + ' KB'}</span>`}<span>${kindName(f.kind)}${f.kind === 'schedule' ? ' · free for everyone' : ''}</span></div>${R89 && f.kind !== 'schedule' ? h`<div class="row gap6 mt4" style="align-items:center">${UI.pill(L89(f).free ? 'Free for everyone' : 'Students with the series', L89(f).free ? 'ok' : 'warn')}<button class="btn xs ghost" data-act="fFree" data-id="${f.id}" data-free="${L89(f).free ? 0 : 1}">${L89(f).free ? 'Make buyers only' : 'Make free'}</button></div>` : ''}${OPENS[f.id] ? h`<div class="xs mt4">${UI.pill((OPENS[f.id] > Date.now() ? 'Opens ' : 'Opened ') + fmt.dt(OPENS[f.id]), OPENS[f.id] > Date.now() ? 'warn' : 'ok')}</div>` : ''}
      ${sec ? h`<div class="row gap6 mt8" style="flex-wrap:nowrap;align-items:center"><button class="btn xs ghost" data-act="mvU" data-id="${f.id}" ${i === 0 ? raw('disabled') : ''} title="Move up" aria-label="Move up">↑</button><button class="btn xs ghost" data-act="mvD" data-id="${f.id}" ${i === me.length - 1 ? raw('disabled') : ''} title="Move down" aria-label="Move down">↓</button>
        <select class="inp xs fmv" data-id="${f.id}" aria-label="Move to folder" style="flex:1;min-width:0;height:30px;padding:0 8px"><option value="" disabled selected>Folder…</option>${join(S.filter(x => x.name !== sec.name), x => h`<option value="${x.name || '#none#'}">${x.name ? '📁 ' + x.name : 'No folder'}</option>`)}<option value="#new#">+ New folder…</option></select>
        <button class="btn xs ghost" data-act="fOpen" data-id="${f.id}" title="Students can open it only from this time" aria-label="Opens at">${icon('clock', 14)}</button><button class="btn xs danger" data-act="fDel" data-id="${f.id}" aria-label="Delete">${icon('trash', 13)}</button></div>` : ''}</div>
      ${sec ? '' : h`<button class="btn xs" data-act="fOpen" data-id="${f.id}" title="Students can open it only from this time">${icon('clock', 13)} ${OPENS[f.id] ? 'Change' : 'Opens at'}</button><button class="btn xs danger" data-act="fDel" data-id="${f.id}">${icon('trash', 13)}</button>`}</div>`; };
  const folderBox = () => { const S = sections();
    return h`<div class="callout info mb12">${icon('info')}<div class="sm">Students see the folders in this order, then the files inside in this order. Use <b>↑ ↓</b> to change the order and <b>Folder…</b> to put a file in a folder. Files with no folder are grouped by type. Students who have not bought the series can open only <b>Schedule</b> files.</div></div>
      <div class="row wrap gap8 mb12"><button class="btn sm soft" data-act="fNew">${icon('folder', 15)} New folder</button></div>
      <div class="col gap12">${join(S, (sec, k) => h`<div class="card flat tight fdsec"><div class="row" style="gap:8px;padding:4px 0 8px;border-bottom:1px solid var(--line)"><span class="ts-ic gold">${icon('folder', 18)}</span>
          <div class="grow"><b>${sec.name || 'No folder'}</b><div class="xs mut">${sec.name ? sec.files.length + ' file' + (sec.files.length === 1 ? '' : 's') : 'Shown under Schedule / Syllabus / Notes'}</div></div>
          <button class="btn xs ghost" data-act="sU" data-k="${k}" ${k === 0 ? raw('disabled') : ''} title="Move folder up">↑</button><button class="btn xs ghost" data-act="sD" data-k="${k}" ${k === S.length - 1 ? raw('disabled') : ''} title="Move folder down">↓</button>
          ${sec.name ? h`<button class="btn xs" data-act="sRen" data-k="${k}">${icon('edit', 13)} Rename</button>` : ''}</div>
        ${sec.files.length ? join(sec.files, f => fileRow(f, sec)) : h`<div class="xs mut" style="padding:10px 2px">Empty folder: use <b>Folder…</b> on a file to put it here. Students do not see empty folders.</div>`}</div>`)}</div>`; };
  const body = () => {
    const s = S_(sid); if (!s) return UI.empty({ icon: 'layers', title: 'Series not found' });
    const cv = COV.get(sid);
    return h`<div class="section-t" style="margin-top:0">Cover photo</div>
      <div class="ts-cvbox">${cover(s)}</div>
      <p class="xs mut mt8">Shown on the series card for students and in the store. Use a 16 : 9 photo (1280 × 720 px). Other shapes are fitted into 16 : 9 without cutting, and compressed automatically.</p>
      <div class="row wrap mt12"><button class="btn soft" data-act="cvUp">${icon('upload', 16)} ${s.has_cover ? 'Change photo' : 'Upload photo'}</button>${s.has_cover ? h`<button class="btn ghost danger" data-act="cvRm">${icon('trash', 15)} Remove</button>${cv === undefined ? '' : UI.pill('Cover set', 'ok')}` : ''}</div>
      <div class="section-t">Syllabus, schedule & notes</div>
      ${(s.files || []).length ? (LAY ? folderBox() : h`<div class="card flat tight">${join(ordered(), f => fileRow(f, null))}</div>`) : h`<div class="card flat tight"><div class="xs mut">No files yet. Students can open these from the series page.</div></div>`}
      <div class="card flat mt12"><div class="card-h">${icon('upload')}<h3>${R89 ? "Add a file" : "Upload a file"}</h3></div><div class="col gap16">
        <div class="fld"><label for="mf-t">Name shown to students</label><input class="inp" id="mf-t" maxlength="80" placeholder="e.g. Full syllabus"></div>
        ${R89 ? h`<div class="fld"><label>Add it as</label><div class="seg" id="mf-src">${join([['up', 'Upload a file'], ['link', 'Google Drive link']], ([v, l]) => h`<button type="button" class="${src === v ? 'on' : ''}" data-v="${v}">${l}</button>`)}</div></div>` : ''}
        <div class="fld"><label>Type</label><div class="seg" id="mf-k">${join([['syllabus', 'Syllabus'], ['schedule', 'Schedule'], ['notes', 'Notes']], ([v, l]) => h`<button type="button" class="${kind === v ? 'on' : ''}" data-v="${v}">${l}</button>`)}</div></div>
        ${R89 && kind !== 'schedule' ? h`<div class="fld"><label>Who can open it</label><div class="seg" id="mf-a">${join([['paid', 'Students with the series'], ['free', 'Everyone (free)']], ([v, l]) => h`<button type="button" class="${acc === v ? 'on' : ''}" data-v="${v}">${l}</button>`)}</div><div class="xs mut mt4">${acc === 'free' ? 'Every student can open this file, even without buying the series.' : 'Only students who have this series can open it.'}</div></div>` : ''}
        ${R89 && src === 'link' ? h`<div class="fld"><label for="mf-u">Google Drive link</label><input class="inp" id="mf-u" maxlength="500" inputmode="url" placeholder="https://drive.google.com/file/d/…/view"><div class="xs mut mt4">Share the file as "Anyone with the link". Only the link is saved here, not the file.</div></div>` : h`<div class="dropzone" data-act="fPick" id="mf-dz">${file ? h`${icon('fileText', 18)} <b>${file.name}</b> · ${fmt.bytes(file.size)} <span class="xs">(tap to change)</span>` : h`${icon('upload', 18)} <b>Choose a PDF or image</b> · up to 6 MB`}</div>`}
        <div id="mf-p" class="hide"><div class="progress"><i style="width:0%"></i></div><div class="xs mut mt8" id="mf-s"></div></div>
        <div class="err sm" id="mf-e"></div>
        <button class="btn pri" data-act="fUp" ${file || (R89 && src === 'link') ? '' : raw('disabled')}>${icon('upload', 16)} ${R89 && src === 'link' ? 'Add link' : 'Upload file'}</button></div></div>`;
  };
  UI.drawer({
    title: 'Cover & files', sub: (S_(sid) || {}).title || '', body: body(),
    onOpen(el, close, api) {
      const redraw = () => { api.set(body()); };
      const refresh = async () => { AX.cache.drop('catalog'); const c = await AX.data.catalog(true); if (c && c.ok) C = c; redraw(); AX.emit('data:changed'); AX.emit('tests:changed'); };
      if (S_(sid) && S_(sid).has_cover && !COV.has(sid)) loadCovers().then(() => { if (el.isConnected) redraw(); });
      // v43: when each file opens for students (e.g. solutions only after the test)
      const loadLay = () => AX.api.call('cbt_admin_files', 'get', { series_id: sid }).then(r => { if (r && r.ok) { OPENS = r.files || {}; if (r.layout) LAY = r.layout; R89 = !!r.v89; if (el.isConnected) redraw(); } });
      loadLay();
      const arrange = async (list) => {
        const items = list.map((f, i) => ({ id: f.id, folder: folderOf(f), sort: i }));
        const r = await AX.api.call('cbt_admin_files', 'arrange', { series_id: sid, items });
        if (!r.ok) { UI.toast(r.error === 'action' ? 'Run supabase_v77_free_vs_paid.sql in Supabase first' : AX.errText(r), { tone: 'bad' }); return false; }
        items.forEach(x => { LAY[x.id] = Object.assign({}, LAY[x.id], { folder: x.folder, sort: x.sort }); }); /* keep free / link */ redraw(); AX.cache.drop('catalog'); return true;
      };
      // save sections in order: every file gets its folder and a running number
      const save = async (S) => { const L = []; S.forEach(sec => sec.files.forEach(f => { LAY[f.id] = Object.assign({}, LAY[f.id], { folder: sec.name, sort: 0 }); L.push(f); })); return arrange(L); };
      const move = async (id, d) => { const S = sections(), sec = S.find(x => x.files.some(f => f.id === id)); if (!sec) return; const i = sec.files.findIndex(f => f.id === id), j = i + d; if (j < 0 || j >= sec.files.length) return; [sec.files[i], sec.files[j]] = [sec.files[j], sec.files[i]]; await save(S); };
      const moveSec = async (k, d) => { const S = sections(), j = k + d; if (j < 0 || j >= S.length) return; [S[k], S[j]] = [S[j], S[k]];
        NEWF = S.filter(x => !x.files.length).map(x => x.name); await save(S); };
      const askName = async (title, value) => { const v = await UI.prompt({ title, label: 'Folder name', value: value || '', max: 60, placeholder: 'e.g. Premium notes' }); return v == null ? null : v.replace(/[<>\\]/g, '').trim().slice(0, 60) || null; };
      const toFolder = async (id, name) => { const S = sections(); let src = null, f = null; S.forEach(x => { const i = x.files.findIndex(y => y.id === id); if (i >= 0) { src = x; f = x.files.splice(i, 1)[0]; } });
        if (!f) return; let dst = S.find(x => x.name === name); if (!dst) { dst = { name, files: [] }; S.push(dst); } dst.files.push(f);
        if (await save(S)) UI.toast(name ? 'Moved to ' + name : 'Removed from the folder'); };
      el.addEventListener('change', async e => { const sel = e.target.closest('select.fmv'); if (!sel) return; let v = sel.value; if (v === '') return;
        if (v === '#new#') { v = await askName('New folder'); if (!v) { sel.value = ''; return; } } else if (v === '#none#') v = '';
        await toFolder(sel.dataset.id, v); });
      el.addEventListener('click', e => { const b = e.target.closest('#mf-k button, #mf-src button, #mf-a button'); if (!b) return; const t = el.querySelector('#mf-t'), u = el.querySelector('#mf-u'), tv = t ? t.value : '', uv = u ? u.value : '';
        if (b.closest('#mf-k')) kind = b.dataset.v; else if (b.closest('#mf-src')) src = b.dataset.v; else acc = b.dataset.v;
        redraw(); const t2 = el.querySelector('#mf-t'), u2 = el.querySelector('#mf-u'); if (t2) t2.value = tv; if (u2) u2.value = uv; });
      AX.act(el, {
        mvU: b => move(b.dataset.id, -1),
        mvD: b => move(b.dataset.id, 1),
        sU: b => moveSec(+b.dataset.k, -1),
        sD: b => moveSec(+b.dataset.k, 1),
        async fNew() { const v = await askName('New folder'); if (!v) return; if (!sections().some(x => x.name === v)) NEWF.push(v); redraw(); UI.toast('Folder made. Use "Folder…" on a file to put it in.'); },
        async sRen(b) { const S = sections(), sec = S[+b.dataset.k]; if (!sec || !sec.name) return; const v = await askName('Rename folder', sec.name); if (!v || v === sec.name) return;
          if (!sec.files.length) { NEWF = NEWF.map(n => n === sec.name ? v : n); redraw(); return; } sec.name = v; if (await save(S)) UI.toast('Folder renamed'); },
        async cvUp(b) {
          const f = await AX.u.pickFile('image/*'); if (!f) return;
          await UI.busy(b, async () => {
            let d = null;
            try { d = await AX.u.poster(f); } catch (e) { d = null; }
            if (!d) return UI.toast('Could not save the photo', { tone: 'bad' });
            const r = await AX.api.admin('series_cover', { id: sid, cover: d });
            if (!r.ok) return r.error === 'image' ? UI.toast('This photo is too large. Try a smaller one.', { tone: 'bad' }) : UI.err(r);
            AX.api.rpc('cbt_admin_series_cover', { p_series: sid, p_set: d }).catch(() => {});   // keep the store copy in step
            COV.set(sid, d); UI.toast('Cover saved'); await refresh(); paintCover(sid);
          });
        },
        async cvRm(b) {
          if (!(await UI.confirm({ title: 'Remove the cover photo?', yes: 'Remove', tone: 'danger' }))) return;
          await UI.busy(b, async () => {
            const r = await AX.api.admin('series_cover', { id: sid, cover: '' });
            if (!r.ok) return UI.err(r);
            AX.api.rpc('cbt_admin_series_cover', { p_series: sid, p_set: '' }).catch(() => {});
            COV.set(sid, ''); UI.toast('Cover removed'); await refresh(); paintCover(sid);
          });
        },
        async fFree(b) {
          await UI.busy(b, async () => {
            const r = await AX.api.call('cbt_admin_files', 'free', { id: b.dataset.id, free: b.dataset.free === '1' });
            if (!r.ok) return UI.err(r);
            UI.toast(b.dataset.free === '1' ? 'Free for everyone' : 'Only students with the series'); await loadLay();
          });
        },
        async fOpen(b) {
          const v = await UI.pickDateTime({ value: OPENS[b.dataset.id] || null, title: 'Students can open this file from', clear: true });
          if (v === undefined) return;
          await UI.busy(b, async () => {
            const r = await AX.api.call('cbt_admin_files', 'set', { id: b.dataset.id, at: v });
            if (!r.ok) return r.error === 'missing' ? UI.toast('Run supabase_v43_test_rules.sql in Supabase first', { tone: 'bad' }) : UI.err(r);
            if (v) OPENS[b.dataset.id] = v; else delete OPENS[b.dataset.id];
            UI.toast(v ? 'Opens ' + fmt.dt(v) : 'Opens at once'); redraw();
          });
        },
        async fDel(b) {
          if (!(await UI.confirm({ title: 'Delete this file?', text: 'Students will no longer see it on the series page.', yes: 'Delete', tone: 'danger' }))) return;
          await UI.busy(b, async () => { const r = await AX.api.admin('file_delete', { id: b.dataset.id }); if (!r.ok) return UI.err(r); UI.toast('File deleted'); await refresh(); });
        },
        async fPick() { const f = await AX.u.pickFile('application/pdf,image/png,image/jpeg,image/webp'); if (!f) return; const t = el.querySelector('#mf-t').value; file = f; redraw(); el.querySelector('#mf-t').value = t || f.name.replace(/\.[a-z0-9]+$/i, ''); },
        async fUp(b) {
          if (busy) return;
          if (R89 && src === 'link') {   // v89: a Google Drive link instead of an upload
            const er = el.querySelector('#mf-e'), url = (el.querySelector('#mf-u').value || '').trim(), title = el.querySelector('#mf-t').value.trim();
            er.textContent = '';
            if (!title) { er.textContent = 'Please type the name students will see.'; return; }
            if (!/^https:\/\/(drive|docs)\.google\.com\//.test(url)) { er.textContent = 'Please paste a Google Drive link (it starts with https://drive.google.com/).'; return; }
            busy = true;
            await UI.busy(b, async () => {
              try {
                const r = await AX.api.call('cbt_admin_files', 'link', { series_id: sid, title, kind, url, free: kind === 'schedule' || acc === 'free' });
                if (!r.ok) { er.textContent = r.error === 'url' ? 'This link is not accepted. Use a drive.google.com or docs.google.com link.' : r.error === 'many' ? 'This series already has 200 files.' : AX.errText(r); return; }
                UI.toast('Link added'); el.querySelector('#mf-u').value = ''; el.querySelector('#mf-t').value = ''; await refresh(); await loadLay();
              } finally { busy = false; }
            });
            return;
          }
          const er = el.querySelector('#mf-e'), set = (p, t) => { el.querySelector('#mf-p').classList.remove('hide'); el.querySelector('#mf-p i').style.width = p + '%'; el.querySelector('#mf-s').textContent = t; };
          er.textContent = '';
          if (!file) { er.textContent = 'Please choose a file.'; return; }
          if (file.size > 6 * 1024 * 1024) { er.textContent = 'This file is larger than 6 MB. Please compress it first.'; return; }
          const mime = file.type === 'application/pdf' ? 'application/pdf' : /^image\/(jpeg|png|webp)$/.test(file.type) ? file.type : '';
          if (!mime) { er.textContent = 'Only PDF, JPG, PNG or WebP files are allowed.'; return; }
          busy = true;
          await UI.busy(b, async () => {
            try {
              const b64 = (await AX.u.fileToDataURL(file)).split(',')[1], CH = 300000, n = Math.ceil(b64.length / CH);
              const title = el.querySelector('#mf-t').value.trim() || file.name.replace(/\.[a-z0-9]+$/i, '');
              let id = null;
              for (let k = 0; k < n; k++) {
                set(Math.round(k * 100 / n), `Uploading… ${Math.round(k * 100 / n)}%`);
                const r = await AX.api.admin('file_put', { id, series_id: sid, title, kind, name: file.name, mime, size: file.size, n: k, data: b64.slice(k * CH, (k + 1) * CH), last: k === n - 1 });
                if (!r.ok) throw new Error(r.error === 'too_big' ? 'file too big' : r.error === 'type' ? 'this file type is not allowed' : AX.errText(r));
                id = r.id;
              }
              set(100, 'Done');
              let note = 'File uploaded';
              if (R89 && acc === 'free' && kind !== 'schedule') { const fr = await AX.api.call('cbt_admin_files', 'free', { id, free: true }); if (!fr.ok) note = 'File uploaded, but it could not be made free. Use "Make free" on it.'; }
              file = null; UI.toast(note); await refresh(); await loadLay();
            } catch (e) { er.textContent = 'Upload failed: ' + e.message; }
            finally { busy = false; }
          });
        }
      });
    }
  });
}
/* v85 (supabase_v85_resource_folders.sql): the folders students see in Resources, in their order (before the saved order):
   file folders (Cover & files), test folders with an answer key, folders chosen for an answer key, then 'Other tests' */
const RES_KIND = { schedule: 'Schedule', syllabus: 'Syllabus', notes: 'Notes and PDFs' };
function resNames(sid, lay, pdfs) {
  const M = new Map(), put = n => { n = String(n || '').trim(); if (n && !M.has(n.toLowerCase())) M.set(n.toLowerCase(), n); };
  ((S_(sid) || {}).files || []).map((f, i) => [f, i]).sort((a, b) => (((lay || {})[a[0].id] || {}).sort || 0) - (((lay || {})[b[0].id] || {}).sort || 0) || a[1] - b[1])
    .forEach(([f]) => put(((lay || {})[f.id] || {}).folder || RES_KIND[f.kind || 'notes'] || 'Notes and PDFs'));
  const T = C.tests.filter(t => t.series_id === sid), F = C.folders.filter(f => f.series_id === sid).sort(bySort);
  const pf = t => pdfs[String(t.id)] && String(pdfs[String(t.id)].folder || '').trim(), keyIn = t => pdfs[String(t.id)] && !pf(t);
  F.forEach(f => { if (T.some(t => t.folder_id === f.id && keyIn(t))) put(f.title); });
  T.forEach(t => { if (pf(t)) put(pf(t)); });
  if (T.some(t => keyIn(t) && !F.some(f => f.id === t.folder_id))) put(F.length ? 'Other tests' : 'Test answer keys');
  return [...M.values()];
}
const sortByOrder = (names, order) => { const at = (order || []).map(x => String(x).trim().toLowerCase()), rk = n => { const i = at.indexOf(n.toLowerCase()); return i < 0 ? 1e4 : i; };
  return names.map((n, i) => [n, i]).sort((a, b) => rk(a[0]) - rk(b[0]) || a[1] - b[1]).map(x => x[0]); };
async function resData(sid) {
  const [fg, pg] = await Promise.all([AX.api.call('cbt_admin_files', 'get', { series_id: sid }), AX.isOwner() ? AX.api.call('cbt_admin_test_pdf', 'get') : Promise.resolve(null)]);
  return { ok: !!(fg && fg.ok), v85: !!(fg && fg.v85), lay: (fg && fg.layout) || {}, order: (fg && fg.order) || [], pdfs: (pg && pg.ok && pg.items) || {} };
}
async function arrangeRes(sid) {
  if (!canM()) return;
  const d = await resData(sid);
  if (!d.ok) return UI.toast('Could not load the folders. Try again.', { tone: 'bad' });
  if (!d.v85) return UI.toast('Run supabase_v85_resource_folders.sql in Supabase first, then supabase_v35_admin_team.sql again.', { tone: 'warn' });
  let L = sortByOrder(resNames(sid, d.lay, d.pdfs), d.order);
  if (!L.length) return UI.toast('This series has no Resources folders yet: add files (Cover & files) or answer-key PDF links first.', { tone: 'warn' });
  const rows = () => h`<div class="ts-ro">${join(L, (x, i) => h`<div class="r"><span class="n">${i + 1}</span><b>${x}</b><button class="ibtn sm" data-act="mv" data-i="${i}" data-d="-1" ${i ? '' : raw('disabled')} aria-label="Move up">${icon('chevU', 16)}</button><button class="ibtn sm" data-act="mv" data-i="${i}" data-d="1" ${i < L.length - 1 ? '' : raw('disabled')} aria-label="Move down">${icon('chevD', 16)}</button></div>`)}</div>`;
  UI.modal({
    title: 'Arrange Resources folders', sub: ((S_(sid) || {}).title || '') + ' · students see the folders of the Resources tab in this order', size: 'narrow',
    body: h`<div id="ro">${rows()}</div><p class="xs mut mt8">Files and answer keys inside a folder keep their own order. A new folder goes to the end until you arrange it.</p>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="save">${icon('check', 16)} Save order</button>`,
    onOpen(el, close) {
      AX.act(el, {
        mv(b) { const i = +b.dataset.i, j = i + +b.dataset.d; [L[i], L[j]] = [L[j], L[i]]; AX.set(el.querySelector('#ro'), rows()); const nb = el.querySelector('[data-act=mv][data-i="' + j + '"][data-d="' + b.dataset.d + '"]'); if (nb && !nb.disabled) nb.focus(); },
        async save(b) {
          await UI.busy(b, async () => {
            const r = await AX.api.call('cbt_admin_files', 'order', { series_id: sid, names: L });
            if (!r || !r.ok) return UI.err(r);
            close(true); UI.toast('Order saved');
          });
        }
      });
    }
  });
}
/* ---------- PDF notes link per test (Google Drive) — supabase_v51_test_pdf.sql, owner only; v85: + its Resources folder ---------- */
const PDF_RE = /^https:\/\/(drive|docs)\.google\.com\/[A-Za-z0-9/_?=&%.#~+-]+$/;
async function pdfLink(t) {
  const g = await AX.api.call('cbt_admin_test_pdf', 'get');
  if (!g || !g.ok) { if (g && g.error === 'missing') UI.toast('Run supabase_v51_test_pdf.sql in Supabase first.', { tone: 'warn' }); else UI.err(g); return; }
  const cur = (g.items || {})[String(t.id)] || {}, v85 = !!g.v85;
  const fg = v85 ? await AX.api.call('cbt_admin_files', 'get', { series_id: t.series_id }) : null;
  const tf = C.folders.find(f => f.id === t.folder_id), own = tf ? tf.title : (C.folders.some(f => f.series_id === t.series_id) ? 'Other tests' : 'Test answer keys');
  const names = sortByOrder(resNames(t.series_id, (fg && fg.layout) || {}, g.items || {}), (fg && fg.order) || []).filter(n => n.toLowerCase() !== own.toLowerCase());
  const curF = String(cur.folder || '').trim();
  if (curF && !names.some(n => n.toLowerCase() === curF.toLowerCase())) names.push(curF);
  const rows0 = [{ label: cur.label || '', url: cur.url || '' }].concat(Array.isArray(cur.extra) ? cur.extra.map(x => ({ label: x.label || '', url: x.url || '' })) : []);
  const rowHtml = (x, i) => h`<div class="card flat tight pdf-r" data-i="${i}"><div class="row gap8" style="align-items:center"><input class="inp sm grow pl" maxlength="60" placeholder="Name, e.g. Question paper" value="${x.label}" aria-label="Link name"><button type="button" class="btn xs danger" data-act="pdfDel" aria-label="Remove this link">${icon('trash', 13)}</button></div>
    <input class="inp sm mt8 pu" maxlength="500" inputmode="url" placeholder="https://drive.google.com/file/d/…/view" value="${x.url}" aria-label="Google Drive link"></div>`;
  function linkRowsHtml() { return join(rows0, rowHtml); }
  UI.modal({
    title: 'Result & answer key PDF', sub: t.title, size: 'narrow',
    body: h`<form id="pdff" class="col gap16">
      <div class="fld"><label>Google Drive links</label><div id="pdf-ls" class="col gap8">${linkRowsHtml()}</div>
        <button type="button" class="btn sm soft mt8" data-act="pdfAdd" id="pdf-add">${icon('plus', 15)} Add another link</button>
        <div class="xs mut mt4">Give each link a name, for example “Question paper”, “Answer key”, “Solutions”. Share every file as "Anyone with the link → Viewer". Leave all empty to remove.</div></div>
      ${v85 ? h`<div class="fld"><label for="pdf-f">Folder in Resources</label><select class="inp" id="pdf-f"><option value="">Same as the test: ${own}</option>${join(names, n => h`<option value="${n}" ${curF && n.toLowerCase() === curF.toLowerCase() ? raw('selected') : ''}>${n}</option>`)}<option value="__new">+ New folder…</option></select></div>
      <div class="fld hide" id="pdf-nw"><label for="pdf-n">New folder name</label><input class="inp" id="pdf-n" maxlength="60" placeholder="e.g. Answer keys"></div>`
      : h`<div class="xs mut">To choose the folder of this PDF in Resources, run supabase_v85_resource_folders.sql in Supabase.</div>`}
      <div class="xs mut">Students see it on this test (after its result time) and in the Resources tab of the series.</div></form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="save">${icon('check', 16)} Save</button>`,
    onOpen(el, close) {
      const sel = el.querySelector('#pdf-f'), nw = el.querySelector('#pdf-nw');
      if (sel) sel.addEventListener('change', () => nw.classList.toggle('hide', sel.value !== '__new'));
      const box = el.querySelector('#pdf-ls'), addB = el.querySelector('#pdf-add');
      const read = () => [...box.querySelectorAll('.pdf-r')].map(r => ({ label: r.querySelector('.pl').value.trim(), url: r.querySelector('.pu').value.trim() }));
      const paint = L => { rows0.length = 0; L.forEach(x => rows0.push(x)); AX.set(box, linkRowsHtml()); addB.classList.toggle('hide', rows0.length >= 6); };
      AX.act(el, {
        pdfAdd() { const L = read(); if (L.length >= 6) return; L.push({ label: '', url: '' }); paint(L); const u = box.querySelectorAll('.pu'); u[u.length - 1].focus(); },
        pdfDel(b) { const k = [...box.querySelectorAll('.pdf-r')].indexOf(b.closest('.pdf-r')), L = read(); L.splice(k, 1); paint(L.length ? L : [{ label: '', url: '' }]); },
        async save(b) {
        const L = read().filter(x => x.url || x.label);
        if (L.some(x => !x.url)) { UI.toast('Every name needs a Google Drive link', { tone: 'warn' }); return; }
        if (L.some(x => x.url.length > 500 || !PDF_RE.test(x.url))) { UI.toast('Only drive.google.com or docs.google.com links.', { tone: 'bad' }); return; }
        if (L.length > 1 && !g.v108) { UI.toast('Run supabase_v108_test_pdf_links.sql in Supabase first, then supabase_v35_admin_team.sql again.', { tone: 'warn' }); return; }
        const url = L.length ? L[0].url : '', label = L.length ? L[0].label : '', extra = L.slice(1);
        let folder = sel ? sel.value : '';
        if (folder === '__new') { folder = String(el.querySelector('#pdf-n').value || '').trim(); if (!folder) { UI.toast('Type the folder name', { tone: 'warn' }); return; } }
        await UI.busy(b, async () => {
          const r = await AX.api.call('cbt_admin_test_pdf', url ? 'set' : 'remove', url ? Object.assign({ id: String(t.id), url, label }, v85 ? { folder } : {}, g.v108 ? { extra } : {}) : { id: String(t.id) });
          if (!r || !r.ok) return UI.err(r);
          close(true); UI.toast(url ? (L.length > 1 ? L.length + ' PDF links saved' : 'PDF link saved') : 'PDF link removed');
        });
      } });
    }
  });
}
})();
