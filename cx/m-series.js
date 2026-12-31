/* =====================================================================
   Test studio (menu) → Test series: ONE place for everything about a test series (28 Dec; 31 Dec: the only list of series).
   #/make (the middle button on phones): the ways to make a test, as a full page.
   Routes: #/series (all of them) · #/series/new · #/series/<id> (Details: live switches, name, photo, price, store card, dates,
   points, schedule) · /tests · /files (syllabus, notes) · /page (design of the series page, upgrade plans) · /students · /messages
   · #/series/banner. Tests, Students and Messages are drawn by cx/m-tests.js. The schedule has one place: Details.
   One Save writes the app (cbt_admin series_save + cbt_admin_series_meta) and the store card (cbt_admin_store save_item +
   cbt_admin_store_layout + cbt_admin_store_launch + cbt_admin_store_explore). Schedule: supabase_v150_series_schedule.sql, supabase_v156_one_schedule.sql.
   Uses AX.ts (m-tests.js), AX.sto (m-orders.js, m-store.js), AX.seriesPage (m-seriespage.js).
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const canM = () => AX.can('content', 'manage'), canSt = () => AX.can('store', 'manage');
const COURSES = { neet: 'NEET', jee: 'JEE', cbse: 'CBSE', cuet: 'CUET' };
const lines = v => String(v || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 20);
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((n || 0) / 1024)) + ' KB';
const T = () => AX.ts, S = AX.sto;

// the same strip on every page of a series
AX.seriesTabs = id => { const a = '#/series/' + id;
  return [{ id: 'details', title: 'Details', icon: 'edit', href: a },
    { id: 'tests', title: 'Tests', icon: 'fileText', href: a + '/tests' },
    canM() && { id: 'files', title: 'Syllabus & notes', icon: 'folder', href: a + '/files' },
    AX.can('store') && { id: 'page', title: 'Page design', icon: 'image', href: a + '/page' },
    AX.can('students') && { id: 'students', title: 'Students', icon: 'users', href: a + '/students' },
    { id: 'messages', title: 'Messages', icon: 'msg', href: a + '/messages' }].filter(Boolean); };

AX.creates.push({ label: 'New series', icon: 'layers', perm: ['content', 'manage'], run() { AX.go('series/new'); } });
AX.mod({
  id: 'series', title: 'Test studio', short: 'Tests', icon: 'layers', group: 'Content', order: 9, perm: 'content',
  sub: 'Make a test series and change everything about it here: app and store together.',
  async render(ctx) {
    const [p, tab] = ctx.parts;
    if (p === 'banner') return banner(ctx);
    if (['tests', 'students', 'messages'].includes(tab)) return AX.mods.tests.render(Object.assign({}, ctx, { parts: ['s', p, tab], hub: true }));
    AX.lang.load(); if (!['files', 'page'].includes(tab)) store(false).catch(() => {});   // all asked for at once; the parts below read these same answers
    const c = await T().load(); if (!ctx.alive()) return;
    if (!c || !c.ok) { AX.set(ctx.el, UI.errorBox(c || {})); return AX.act(ctx.el, { retry: () => ctx.reload() }); }
    if (!p) return list(ctx, c);
    const s = p === 'new' ? null : c.series.find(x => x.id === p);
    if (p !== 'new' && !s) { ctx.head({ title: 'Series not found' }); return AX.set(ctx.el, h`<div class="card">${UI.empty({ icon: 'layers', title: 'This series is not here any more', action: h`<a class="btn" href="#/series">All test series</a>` })}</div>`); }
    if (!s && !canM()) return AX.set(ctx.el, UI.noAccess('New test series'));
    if (!s) return details(ctx, c, null);
    const cur = ['files', 'page'].includes(tab) ? tab : 'details';
    ctx.head({ title: s.title, crumb: s.title, tabs: AX.seriesTabs(s.id), tab: cur, crumbTab: false,
      actions: h`<button class="btn" data-act="share">${icon('link', 16)} Share</button><a class="btn" href="#/series/${s.id}/tests">${icon('fileText', 16)} Tests</a>` });
    AX.act(document.getElementById('ax-ph'), { share: () => AX.shareSeries(s.id) });
    if (cur === 'files') return files(ctx, s);
    if (cur === 'page') { AX.set(ctx.el, h`<div id="sr-page"></div>`); const el = ctx.el.querySelector('#sr-page'); return AX.seriesPage({ el, alive: ctx.alive, reload: ctx.reload, head() {} }, { sid: s.id }); }
    return details(ctx, c, s);
  }
});

/* ---------- #/make: the middle button of the phone bar, a full page with the ways to make a test ---------- */
// only what belongs to tests and study: students, sales and messages have their own pages (owner, 28 Dec)
// [Create Centre name, icon, short name, words under it (big cards), colour]
const MAKE_BIG = [['Create Test Series', 'layers', 'New test series', 'Name, price, photo and schedule', 'v'], ['Create Test', 'fileText', 'New test', 'Questions, time and marks', 'k']];
const MAKE = [['Questions and study', [['Add Questions', 'list', 'Question', 'b'], ['Add PYQ Paper', 'file', 'PYQ paper', 'o'], ['Upload Notes / PDF', 'upload', 'Notes / PDF', 'g'],
    ['Create Flashcards', 'book', 'Flash cards', 'p'], ['Create Question of the Day', 'target', 'Question of the day', 'r']]]];
AX.mod({
  id: 'make', title: 'Create', short: 'New', icon: 'edit', group: 'Content', order: 9, perm: 'content',
  sub: 'New series, tests and study material.',
  async render(ctx) {
    ctx.head({ title: 'What do you want to make?', bar: 'Create' });
    const A = AX.createList(), run = t => { const x = A.find(y => y.t === t); return x && x.run; };
    const big = MAKE_BIG.filter(x => run(x[0])), sets = MAKE.map(([g, L]) => [g, L.filter(x => run(x[0]))]).filter(x => x[1].length);
    if (!big.length && !sets.length) return AX.set(ctx.el, UI.noAccess('Create'));
    AX.set(ctx.el, h`${big.length ? h`<div class="mk-big">${join(big, ([k, ic, t, d, c]) => h`<button type="button" class="mk-b ${c}" data-act="mk" data-k="${k}"><i class="mk-art" aria-hidden="true">${icon(ic, 120)}</i><span class="mk-i">${icon(ic, 22)}</span><b>${t}</b><small>${d}</small><span class="mk-go">Start ${icon('chevR', 14)}</span></button>`)}</div>` : ''}
      <div id="mk-ser"></div>
      ${join(sets, ([g, L]) => h`<section class="mk-s"><h3>${g}</h3><div class="mk-g">${join(L, ([k, ic, t, c]) => h`<button type="button" class="mk-t" data-act="mk" data-k="${k}"><span class="mk-i ${c}">${icon(ic, 21)}</span><b>${t}</b></button>`)}</div></section>`)}`);
    AX.act(ctx.el, { mk: b => run(b.dataset.k)(), addT: b => AX.openTest(null, { seriesId: b.dataset.id }) });
    // a test straight into one of the series
    if (!canM()) return;
    const c = await T().load(); if (!ctx.alive() || !c || !c.ok || !c.series.length) return;
    const L = c.series.slice().sort(T().bySort), n = id => c.tests.filter(t => t.series_id === id).length;
    AX.set(ctx.el.querySelector('#mk-ser'), h`<section class="mk-s"><div class="row between"><h3>Add a test to a series</h3><a class="sm" href="#/series">See all</a></div><div class="mk-row">${join(L, s => h`<button type="button" class="mk-c" data-act="addT" data-id="${s.id}" aria-label="New test in ${s.title}"><span class="mk-cv" data-cv="${s.id}">${AX.u.initials(s.title)}</span><b>${s.title}</b><span class="mk-n">${fmt.plural(n(s.id), 'test')}<i>${icon('plus', 15)}</i></span></button>`)}</div></section>`);
    covers(ctx, L);
  }
});

/* ---------- all series ---------- */
// the same strip on All tests and Calendar (cx/m-tests.js)
const TOP = AX.studioTabs = () => [{ id: 'series', title: 'Test series', icon: 'layers', href: '#/series' }, { id: 'all', title: 'All tests', icon: 'list', href: '#/tests' }, { id: 'calendar', title: 'Calendar', icon: 'calendar', href: '#/tests/calendar' }, AX.can('store') && { id: 'banner', title: 'Tests tab banner', icon: 'image', href: '#/series/banner' }].filter(Boolean);
async function banner(ctx) {
  ctx.head({ title: 'Test studio', tabs: TOP(), tab: 'banner' });
  if (!AX.can('store')) return AX.set(ctx.el, UI.noAccess('Banner'));
  AX.set(ctx.el, h`<div id="sr-page"></div>`);
  return AX.seriesPage({ el: ctx.el.querySelector('#sr-page'), alive: ctx.alive, reload: ctx.reload, head() {} }, { banner: true });
}
// store card + schedule of every series; null = no permission or not loaded
async function store(force) {
  if (!AX.can('store')) return { items: null, sch: {}, v150: false };
  const [d, x] = await Promise.all([S.load(force), AX.cache.get('store:sched', () => AX.api.rpc('cbt_store_schedules', {}, { auth: false }), 60000, force)]);
  const sch = {}; if (x && x.ok) (x.items || []).forEach(r => { sch[r.id] = r; });
  return { items: d && d.ok ? d.items : null, settings: d && d.ok ? d.settings : {}, sch, v150: !!(x && x.v150) };
}
const itemOf = (st, id) => (st.items || []).find(i => i.series_id === id) || null;
const schedOf = s => (s.files || []).filter(f => f.kind === 'schedule');
const appPill = s => s.active === false ? UI.pill('App: hidden') : UI.pill('App: live', 'ok');
function storePill(s, it, st) {
  if (!st.items) return '';
  if (it && it.active !== false) return it.buy_on === false ? UI.pill(it.prebook ? 'Store: pre-booking' : 'Store: coming soon', 'warn') : UI.pill('Store: ' + (it.price === 0 ? 'free enrolment' : fmt.inr(it.price)), 'ok');
  return s.is_free ? UI.pill('Free for every student', 'info') : UI.pill(it ? 'Store: hidden' : 'Not in the store', it ? '' : 'warn');
}
async function covers(ctx, L) {
  for (const s of L) { if (!s.has_cover) continue; const d = await T().cover(s.id); if (!ctx.alive()) return; const e = ctx.el.querySelector('[data-cv="' + s.id + '"]'); if (d && e) { const i = document.createElement('img'); i.src = d; i.alt = ''; e.replaceChildren(i); } }
}
async function list(ctx, c) {
  const m = canM();
  ctx.head({ title: 'Test studio', sub: 'Make a test series and change everything about it here: app and store together.', tabs: TOP(), tab: 'series',
    actions: m ? h`<a class="btn pri" href="#/series/new">${icon('plus', 16)} New test series</a>` : '' });
  const st = await store(false); if (!ctx.alive()) return;
  const L = c.series.slice().sort(T().bySort), n = id => c.tests.filter(t => t.series_id === id).length, site = location.origin + location.pathname.replace(/[^/]*$/, '');
  AX.set(ctx.el, L.length ? h`<div class="row wrap between mb12"><b>${fmt.plural(L.length, 'test series', 'test series')}</b><span class="row wrap gap6"><button class="btn sm ghost" data-act="amsgAll">${icon('msg', 15)} Approval messages</button>${m && L.length > 1 ? h`<button class="btn sm ghost" data-act="ord">${icon('sort', 15)} Change the order</button>` : ''}</span></div>
    <div class="card pad0 list">${join(L, s => { const it = itemOf(st, s.id), sch = schedOf(s).length || (it && st.sch[it.id]);
      return h`<div class="li sr-li"><a class="sr-row" href="#/series/${s.id}"><span class="sr-th" data-cv="${s.id}">${AX.u.initials(s.title)}</span>
        <span class="grow"><b class="t">${s.title}</b><span class="row wrap gap6 mt4">${appPill(s)}${storePill(s, it, st)}</span>
        <span class="xs mut" style="display:block;margin-top:5px">${fmt.plural(n(s.id), 'test')} · ${sch ? 'schedule added' : 'no schedule'} · ${s.has_cover ? 'photo added' : 'no photo'}</span></span></a><button type="button" class="ibtn sm" data-act="sMenu" data-id="${s.id}" aria-label="More for ${s.title}">${icon('moreV', 16)}</button></div>`; })}</div>
    <div class="card row wrap mt16"><span class="grow"><b>Student website</b><span class="xs mut mono ell" style="display:block">${site}</span></span>${UI.copyBtn(site, 'Copy')}</div>`
    : h`<div class="card">${UI.empty({ icon: 'layers', title: 'No test series yet', text: 'Make the first one: name, price, photo and schedule on one page.', action: m ? h`<a class="btn pri" href="#/series/new">${icon('plus', 16)} New test series</a>` : '' })}</div>`);
  AX.act(ctx.el, { ord: () => T().act('reorderS'), amsgAll: () => T().act('amsgAll'), sMenu: b => T().menu(b, b.dataset.id) });
  const off = AX.on('tests:changed', () => { off(); if (ctx.alive()) ctx.reload(); });
  covers(ctx, L);
}

/* ---------- Syllabus & notes ---------- */
function files(ctx, s) {
  AX.set(ctx.el, h`<a class="card row sr-sl" href="#/series/${s.id}">${icon('calendar', 18)}<span class="grow"><b>Schedule</b><span class="xs mut" style="display:block">${schedOf(s).length ? 'Added' : 'Not added yet'} · change it in Details</span></span>${icon('chevR', 16)}</a>
    <div class="card"><div id="sr-files"></div></div>
    <div class="card pad0 ts-sec mt16"><div class="list">${join(T().sActs(s).filter(x => x.act === 'arrangeRes'), x => T().actRow(x, s.id))}
      ${canSt() ? h`<button type="button" class="li click ts-act" data-act="demo"><span class="ts-ai">${icon('fileText', 18)}</span><span class="grow"><b>Demo tests on the store</b><span class="ts-av">Two sample papers anyone can open before buying</span></span>${icon('chevR', 16)}</button>` : ''}</div></div>`);
  T().filesIn(ctx.el.querySelector('#sr-files'), s.id);
  AX.act(ctx.el, { arrangeRes: () => T().act('arrangeRes', s.id),
    async demo(b) { await UI.busy(b, async () => { const it = itemOf(await store(false), s.id); if (!it) return UI.toast('Save a price in Details first: demo tests belong to the store card.', { tone: 'warn' }); await S.explore(it.id); }); } });
}

/* ---------- Details ---------- */
async function details(ctx, c, s) {
  const isNew = !s, m = canM(), sm = canSt();
  if (isNew) ctx.head({ title: 'New test series', crumb: 'New', sub: 'Fill it once: the student app and the store both use it.' });
  let [st, meta] = await Promise.all([store(false), sm && !isNew ? AX.api.call('cbt_admin_series_meta', 'get') : null]);
  if (!ctx.alive()) return;
  s = s || { id: '', title: '', description: '', is_free: false, price_label: '', active: false, files: [], sort_order: Math.max(0, ...c.series.map(x => +x.sort_order || 0)) + 1 };
  const sells = sm && !!st.items, metaOk = !!(meta && meta.ok), MS = metaOk ? (meta.series || []).find(x => x.id === s.id) || null : null;
  let it = isNew ? null : itemOf(st, s.id), photo = null, pend = null, dirty = false;   // photo: null = unchanged (new series: chosen photo); pend: schedule of a new series
  const items = st.items || [], v32 = !items.length || 'section' in items[0], x = it || {};
  const pm = String(s.price_label || '').replace(/,/g, '').match(/\d+/), price0 = it ? it.price : pm ? +pm[0] : '';
  const feats0 = it && (it.features || []).length ? it.features : (MS && MS.f) || [];
  const nTests = c.tests.filter(t => t.series_id === s.id).length;
  const sec = (ic, t, sub, body) => h`<section class="card sr-sec"><div class="sr-h">${icon(ic, 18)}<div class="grow"><h3>${t}</h3>${sub ? h`<div class="xs mut">${sub}</div>` : ''}</div></div>${body}</section>`;

  AX.set(ctx.el, h`${isNew ? '' : h`<div id="sr-live"></div>`}
    <div class="sr-g"><form id="sf" class="col gap16 sr-main" autocomplete="off" novalidate>
      ${sec('edit', 'Name and description', 'The same in the app and on the store', h`<div class="col gap16">
        ${AX.f.input({ name: 'title', label: 'Series name', value: s.title, max: 80, placeholder: 'NEET Test Series 2027' })}
        ${AX.f.textarea({ name: 'description', label: 'Description', value: s.description, rows: 3, max: 600, placeholder: 'What is inside, who it is for' })}</div>`)}
      ${sec('image', 'Photo', '16 : 9, for example 1280 × 720 px. Used in the app and on the store card', h`<div id="sr-ph"></div>`)}
      ${m ? sec('calendar', 'Schedule', 'One schedule: students see it in the app and on the store', h`<div id="sr-sch"></div>`) : ''}
      ${sec('tag', 'Price and who gets it', '', h`<div class="col gap16">
        <div class="fld"><label>Type</label>${AX.f.seg({ name: 'is_free', value: s.is_free ? '1' : '0', options: [{ value: '0', label: 'Students need access' }, { value: '1', label: 'Free for every student' }] })}
          <div class="hint">“Students need access”: they buy it, or enrol free when the price is 0. “Free for every student”: open for ALL students of every exam and class, without enrolling.</div></div>
        <div id="sf-pw" class="col gap16 ${s.is_free ? 'hide' : ''}">${sells ? h`<div class="form-grid">
            ${AX.f.input({ name: 'price', label: 'Price ₹ (0 = free enrolment)', type: 'number', value: price0, min: 0, inputmode: 'numeric', hint: '₹0 = free enrolment: students tap Enrol free, only they get it.' })}
            ${AX.f.input({ name: 'mrp', label: 'MRP ₹ (optional, shown struck)', type: 'number', value: x.mrp == null ? '' : x.mrp, min: 0, inputmode: 'numeric' })}</div>`
          : AX.f.input({ name: 'price_label', label: 'Price label', value: s.price_label, max: 40, placeholder: '₹499' })}</div></div>`)}
      ${sells ? h`<div id="sf-st" class="${s.is_free ? 'hide' : ''}">${sec('store', 'Store card', 'Where and how it shows on the store', h`<div class="col gap16">
        ${v32 ? h`<div class="fld"><label>Show for</label>${AX.f.seg({ name: 'course', value: x.course || '', options: [{ value: '', label: 'Everyone' }, ...Object.entries(COURSES).map(([value, l]) => ({ value, label: l + ' only' }))] })}</div>` : ''}
        <div class="form-grid">${v32 ? h`<div class="fld"><label for="sf-sec">Store section (one row)</label><input class="inp" id="sf-sec" name="section" maxlength="40" list="sf-secl" value="${x.section || ''}" placeholder="e.g. Full syllabus"><datalist id="sf-secl">${join(S.sectionNames(), t => h`<option value="${t}">`)}</datalist></div>` : ''}
          ${AX.f.input({ name: 'badge', label: 'Badge (optional)', value: x.badge || '', max: 24, placeholder: 'e.g. Bestseller' })}</div>
        <div class="fld"><label>Card colour (when there is no photo)</label><div class="st-sw" role="radiogroup">${join(S.colors, ([k, l, co]) => h`<button type="button" class="${(x.color || 'blue') === k ? 'on' : ''}" data-col="${k}" style="--cc:${co}" title="${l}" aria-label="${l}"></button>`)}</div><input type="hidden" name="color" value="${x.color || 'blue'}"></div>
        ${AX.f.switch({ name: 'buy_on', value: x.buy_on !== false, label: 'Buy now is on', hint: 'Off = not launched yet: students see “Coming soon · Notify me”.' })}
        ${AX.f.switch({ name: 'prebook', value: x.prebook === true, label: 'Pre-booking', hint: 'With Buy now off: students pay the full price now and get it when it launches.' })}</div>`)}</div>` : ''}
      ${sm ? sec('calendar', 'Dates and what students get', '', h`<div class="col gap16"><div class="grid g2">${UI.dtField({ name: 'starts_at', label: 'Starts on', value: MS ? MS.s || null : null, clear: true })}${UI.dtField({ name: 'ends_at', label: 'Ends on', value: MS ? MS.e || null : null, clear: true })}</div>
        ${AX.f.textarea({ name: 'features', label: 'What students get, one point per line', value: feats0.join('\n'), rows: 5, placeholder: '20 full-length tests\nAll-India rank after every test', hint: 'Shown on the store card, the Explore page and “This series includes”.' })}</div>`) : ''}
      <div class="sr-bar"><span class="grow sm" id="sr-d"></span><button type="button" class="btn pri lg" data-act="save" ${m ? '' : raw('disabled')}>${icon('check', 16)} ${isNew ? 'Create series' : 'Save'}</button></div>
    </form>
    <aside class="col gap16 sr-side">
      ${sells ? h`<section class="card sr-sec" id="sr-pvc"><div class="sr-h">${icon('eye', 18)}<h3>On the store</h3></div><div id="sr-pv"></div></section>` : ''}
      ${isNew ? '' : h`<section class="card pad0 ts-sec"><div class="list">${join(T().sActs(s).filter(y => ['sMedium', 'delS'].includes(y.act)), y => T().actRow(y, s.id))}</div></section>`}</aside></div>`);

  const el = ctx.el, f = el.querySelector('#sf'), $ = q => el.querySelector(q); UI.wire(f);
  const v = () => AX.f.read(f), num = n => { const k = parseInt(n, 10); return k >= 0 ? k : ''; };
  let cover = '';   // the photo shown now
  const pv = () => { const d = v(); if ($('#sr-pv')) { $('#sr-pvc').classList.toggle('hide', d.is_free === '1'); AX.set($('#sr-pv'), S.preview({ title: d.title.trim(), subtitle: String(d.description || '').trim().slice(0, 200), price: num(d.price), mrp: num(d.mrp), badge: String(d.badge || '').trim(), color: d.color, features: lines(d.features), buy_on: d.buy_on, prebook: d.prebook }, cover)); } };
  const mark = on => { dirty = on; const e = $('#sr-d'); if (e) e.textContent = on ? 'Not saved yet' : ''; };
  const ph = () => { AX.set($('#sr-ph'), h`<div class="row wrap gap12">${cover ? h`<img class="sr-cv" src="${cover}" alt="">` : h`<span class="sr-cv ph">${icon('image', 24)}</span>`}
      ${m ? h`<div class="row wrap gap6"><button type="button" class="btn sm" data-act="phUp">${icon('upload', 14)} ${cover ? 'Change photo' : 'Upload photo'}</button>${cover ? h`<button type="button" class="btn sm ghost" data-act="phRm">${icon('trash', 14)} Remove</button>` : ''}</div>` : ''}</div>`); pv(); };
  const typed = e => { if (e.target.id === 'sr-u') return; mark(true); pv(); };   // the schedule link has its own button
  f.addEventListener('input', typed); f.addEventListener('change', typed);
  f.addEventListener('submit', e => e.preventDefault());
  AX.f.wireSeg(f, (n, val) => { mark(true); if (n === 'is_free') { $('#sf-pw').classList.toggle('hide', val === '1'); if ($('#sf-st')) $('#sf-st').classList.toggle('hide', val === '1'); } pv(); });
  // leaving with changes that are not saved: ask first
  const guard = async e => { if (!ctx.alive() || !el.isConnected) return document.removeEventListener('click', guard, true); const a = e.target.closest && e.target.closest('a[href^="#/"]'); if (!a || !dirty || a.target === '_blank') return;
    e.preventDefault(); e.stopPropagation(); if (await UI.confirm({ title: 'Leave without saving?', text: 'The changes on this page are not saved yet.', yes: 'Leave', no: 'Stay here', tone: 'danger' })) { dirty = false; location.hash = a.getAttribute('href'); } };
  document.addEventListener('click', guard, true);
  // what the server has now, after a change made here; the form keeps what is typed
  const again = async () => { AX.cache.drop('catalog'); AX.cache.drop('store'); AX.emit('data:changed'); const c2 = await T().load(true); if (c2 && c2.ok) { c = c2; s = c.series.find(y => y.id === s.id) || s; } st = await store(true); it = itemOf(st, s.id); if (ctx.alive()) { live(); sch(); } };

  /* ----- live: the two switches ----- */
  function live() {
    const box = $('#sr-live'); if (!box) return;
    const inSt = !!(it && it.active !== false), inApp = s.active !== false, hasS = schedOf(s).length || (it && st.sch[it.id]);
    const row = (k, on, ic, t, sub, off) => h`<label class="sw sr-lv ${on ? 'on' : ''}"><input type="checkbox" data-act="${k}" ${on ? raw('checked') : ''} ${off ? raw('disabled') : ''} aria-label="${t}"><i></i><span class="grow"><b>${icon(ic, 15)} ${t}</b><span class="xs mut">${sub}</span></span></label>`;
    const ck = (ok, t, go) => h`<${raw(go ? 'a href="' + go + '"' : 'span')} class="sr-ck ${ok ? 'ok' : ''}">${icon(ok ? 'check' : 'clock', 13)} ${t}</${raw(go ? 'a' : 'span')}>`;
    AX.set(box, h`<section class="card sr-live"><div class="sr-lvs">
        ${row('goApp', inApp, 'users', 'Live in the app', inApp ? 'Students see it in the app' : 'Hidden: nobody sees it in the app', !m)}
        ${sells ? row('goSt', inSt, 'store', 'Live on the store', inSt ? (it.buy_on === false ? (it.prebook ? 'Shown, students can pre-book' : 'Shown as “Coming soon”') : it.price === 0 ? 'Shown, students enrol free' : 'On sale for ' + fmt.inr(it.price)) : s.is_free && !it ? 'Not needed: it is free for every student' : it ? 'Hidden on the store' : 'Save a price first', !m || (!it && s.is_free)) : ''}</div>
      <div class="row wrap gap6">${ck(!!s.has_cover, 'Photo')}${s.is_free ? '' : ck(!!it, 'Price')}${ck(!!hasS, 'Schedule')}${ck(nTests > 0, nTests ? fmt.plural(nTests, 'test') : 'No tests yet', '#/series/' + s.id + '/tests')}</div>
      ${inSt && !inApp ? h`<div class="callout warn sm">${icon('alert', 16)}<div>It is on the store but hidden in the app: a student who buys it cannot open it.</div></div>` : ''}</section>`);
  }
  AX.act(el, {
    async goApp(b) { const on = b.checked;
      if (!on && !(await UI.confirm({ title: 'Hide it from the app?', text: 'Students who have this series will not see it until you turn it on again.', yes: 'Hide', tone: 'danger' }))) { b.checked = true; return; }
      b.disabled = true; const r = await AX.api.admin('series_save', { id: s.id, active: on }); if (!r.ok) { UI.err(r); return live(); }
      UI.toast(on ? 'Live in the app' : 'Hidden from the app'); await again(); },
    async goSt(b) { const on = b.checked;
      if (!it) { b.checked = false; return UI.toast('Write the price below and press Save first.', { tone: 'warn' }); }
      b.disabled = true; const r = await AX.api.call('cbt_admin_store', 'save_item', S.itemPayload(it, { active: on })); if (!r.ok) { UI.err(r); return live(); }
      UI.toast(on ? 'Live on the store' : 'Hidden from the store'); await again(); }
  }, 'change');

  /* ----- schedule: PDF / photo or a Google Drive link; works at once (a new series: when it is created) ----- */
  let link = false, busy = false;
  function sch() {
    const box = $('#sr-sch'); if (!box) return; const L = schedOf(s), old = it && st.sch[it.id] && st.sch[it.id].src !== 'series' ? st.sch[it.id] : null;
    const row = (t, sub, act, id) => h`<div class="well sm row">${icon('fileText', 16)}<div class="grow"><b class="ell" style="display:block">${t}</b><div class="xs mut">${sub}</div></div><button type="button" class="ibtn sm" data-act="${act}" data-id="${id || ''}" aria-label="Remove ${t}">${icon('trash', 15)}</button></div>`;
    AX.set(box, h`<div class="col gap8">${pend ? row(pend.file ? pend.file.name : 'Google Drive link', 'Saved when you create the series', 'scX') : ''}
        ${join(L, z => row(z.title, (z.size > 0 ? 'PDF / photo · ' + kb(z.size) : 'Google Drive link') + (it && (st.v150 && !old) ? ' · app and store' : ' · app'), 'scRm', z.id))}
        ${old ? h`${row(old.name || 'Schedule', kb(old.size) + ' · store only', 'scOld')}<div class="callout warn sm">${icon('alert', 16)}<div>${L.length ? 'The store shows this one and the app the other one.' : 'Students do not see this one in the app.'} Run supabase_v156_one_schedule.sql once, or upload the PDF here again.</div></div>` : ''}
        ${!pend && !L.length && !old ? h`<div class="sm mut">No schedule yet.</div>` : ''}</div>
      ${link ? h`<div class="fld mt12"><label for="sr-u">Google Drive link</label><input class="inp" id="sr-u" inputmode="url" maxlength="500" placeholder="https://drive.google.com/file/d/…/view"><div class="xs mut mt4">In Drive: Share → “Anyone with the link”.</div><div class="err sm" id="sr-e"></div></div>
          <div class="row gap6 mt8"><button type="button" class="btn sm pri" data-act="scAdd">${icon('check', 14)} Add link</button><button type="button" class="btn sm ghost" data-act="scNo">Cancel</button></div>`
        : h`<div class="row wrap gap6 mt12"><button type="button" class="btn sm" data-act="scUp">${icon('upload', 14)} ${L.length || old ? 'New PDF' : 'Upload PDF'}</button><button type="button" class="btn sm" data-act="scLink">${icon('link', 14)} Drive link</button></div>
          ${L.length === 1 || old ? h`<div class="xs mut mt8">A new one takes the place of this one.</div>` : ''}`}`);
  }
  // add first, then take the old one away; gives '' or a sentence that says what did not work
  async function putSched(p, onPct) {
    const before = schedOf(s), only = before.length === 1 ? before[0] : null; let warn = '';
    if (p.file) await T().putFile(s.id, { title: 'Schedule', kind: 'schedule', file: p.file, mime: T().mimeOf(p.file) }, onPct);
    else { const r = await AX.api.call('cbt_admin_files', 'link', { series_id: s.id, title: 'Schedule', kind: 'schedule', url: p.url, free: true }); if (!r.ok) throw new Error(r.error === 'url' ? 'this link is not accepted' : AX.errText(r)); }
    if (only) await AX.api.admin('file_delete', { id: only.id });
    if (it && sm) {
      if (st.v150) { if (st.sch[it.id] && st.sch[it.id].src !== 'series') await AX.api.rpc('cbt_admin_store_schedule', { p_item: it.id, p_data: '', p_name: '' }); }   // the store shows the one of the series
      else if (p.file) { const d = await AX.u.fileToDataURL(p.file), r = await AX.api.rpc('cbt_admin_store_schedule', { p_item: it.id, p_data: d, p_name: 'Schedule' }); if (!r.ok) warn = 'Added in the app. For the store, run supabase_v150_series_schedule.sql once.'; }
      else warn = 'Added in the app. For the store, run supabase_v150_series_schedule.sql once.';
    }
    return warn;
  }
  const addSched = (b, p) => UI.busy(b, async () => { if (busy) return;
    if (isNew) { pend = p; link = false; mark(true); return sch(); }
    busy = true; try { const w = await putSched(p); link = false; UI.toast(w || 'Schedule added', w ? { tone: 'warn', ms: 7000 } : {}); await again(); } catch (e) { UI.toast('Not added: ' + e.message, { tone: 'bad' }); } finally { busy = false; } });

  AX.act(el, {
    async phUp(b) { const fl = await AX.u.pickFile('image/*'); if (!fl) return; await UI.busy(b, async () => { let d = null; try { d = await AX.u.poster(fl); } catch (e) { d = null; } if (!d) return UI.toast('Could not read the photo', { tone: 'bad' });
      if (isNew) { photo = d; mark(true); } else { const r = await T().setCover(s.id, d); if (!r.ok) return UI.toast(r.error === 'image' ? 'This photo is too large. Try a smaller one.' : AX.errText(r), { tone: 'bad' }); UI.toast('Photo saved, app and store'); await again(); }
      cover = d; }); if (ctx.alive()) ph(); },
    async phRm() { if (!isNew) { if (!(await UI.confirm({ title: 'Remove the photo?', yes: 'Remove', tone: 'danger' }))) return; const r = await T().setCover(s.id, ''); if (!r.ok) return UI.err(r); if (it) await AX.api.call('cbt_admin_store', 'save_item', S.itemPayload(it, { image: '' })); await again(); UI.toast('Photo removed'); } photo = null; cover = ''; ph(); },
    async scUp(b) { const fl = await AX.u.pickFile('application/pdf,image/png,image/jpeg,image/webp'); if (!fl) return; if (!T().mimeOf(fl)) return UI.toast('Only PDF, JPG, PNG or WebP files are allowed.', { tone: 'bad' }); if (fl.size > 5 * 1048576) return UI.toast('This file is larger than 5 MB. Use a Drive link for it.', { tone: 'bad', ms: 6000 }); await addSched(b, { file: fl }); },
    scLink() { link = true; sch(); $('#sr-u').focus(); }, scNo() { link = false; sch(); }, scX() { pend = null; sch(); },
    async scAdd(b) { const p = T().driveParse($('#sr-u').value); if (!p.ok) { $('#sr-e').textContent = p.err || 'Paste a Google Drive file link.'; return; } await addSched(b, { url: p.url }); },
    async scRm(b) { if (!(await UI.confirm({ title: 'Remove this schedule?', text: 'Students will no longer see it.', yes: 'Remove', tone: 'danger' }))) return; const r = await AX.api.admin('file_delete', { id: b.dataset.id }); if (!r.ok) return UI.err(r); UI.toast('Schedule removed'); await again(); },
    async scOld() { if (!(await UI.confirm({ title: 'Remove this schedule?', text: 'Students will no longer see it on the store.', yes: 'Remove', tone: 'danger' }))) return; const r = await AX.api.rpc('cbt_admin_store_schedule', { p_item: it.id, p_data: '', p_name: '' }); if (!r.ok) return UI.err(r); UI.toast('Schedule removed'); await again(); },
    sMedium: () => T().act('sMedium', s.id), delS: () => T().act('delS', s.id),
    save: b => save(b)
  });
  f.addEventListener('click', e => { const b = e.target.closest('[data-col]'); if (!b) return; f.querySelector('[name=color]').value = b.dataset.col; f.querySelectorAll('[data-col]').forEach(z => z.classList.toggle('on', z === b)); mark(true); pv(); });

  /* ----- one Save for the app and the store ----- */
  async function save(b) {
    AX.f.clearErrors(f); const d = v(), free = d.is_free === '1', title = d.title.trim(), desc = String(d.description || '').trim();
    if (!title) return AX.f.error(f, 'title', 'Please enter a name');
    const price = parseInt(d.price, 10), mrp = d.mrp === '' || d.mrp == null ? '' : parseInt(d.mrp, 10) || 0;
    if (sells && !free) { if (!(price >= 0)) return AX.f.error(f, 'price', 'Enter the price (0 for a free enrolment)'); if (price > 200000) return AX.f.error(f, 'price', 'Price can be at most ₹2,00,000'); if (mrp !== '' && (mrp < 0 || mrp > 1000000)) return AX.f.error(f, 'mrp', 'Check the MRP'); }
    if (sm && d.starts_at && d.ends_at && +d.ends_at <= +d.starts_at) return UI.toast('The end must be after the start.', { tone: 'bad' });
    // v132: free for every student → students need access: say what happens to the students who have it today
    if (!isNew && s.is_free && !free) { const w = await T().freeToAccessSheet(s); if (!w) return; if (w === 'keep') { const k = await T().keepAttempted(s); if (!k.ok) return UI.toast(k.msg, { tone: 'bad', ms: 7000 }); } }
    await UI.busy(b, async () => {
      const label = sells ? (free ? '' : price === 0 ? 'Free enrolment' : '₹' + price.toLocaleString('en-IN')) : d.price_label || '';
      const r = await AX.api.admin('series_save', { id: isNew ? null : s.id, title, description: d.description || '', is_free: free, price_label: label, sort_order: +s.sort_order || 0, active: isNew ? false : s.active !== false });
      if (!r.ok) return r.error === 'title' ? AX.f.error(f, 'title', 'Please enter a name') : UI.err(r);
      const sid = isNew ? r.id : s.id, warns = [], features = lines(d.features); s.id = sid;
      if (isNew && photo) { const k = await T().setCover(sid, photo); if (!k.ok) warns.push('the photo'); }
      if (sm && (isNew || metaOk)) { const k = await AX.api.call('cbt_admin_series_meta', 'save_series', { series_id: sid, starts_at: d.starts_at || null, ends_at: d.ends_at || null, features, upgrades: (MS && MS.u) || [] }); if (!k.ok) warns.push('the dates and points'); }
      if (sells && !free) {
        const image = it ? it.image || cover : cover, next = Math.max(0, ...items.map(y => y.sort_order || 0)) + 10;
        const k = await AX.api.call('cbt_admin_store', 'save_item', { id: it ? it.id : '', title, subtitle: desc.slice(0, 200), price, mrp, badge: String(d.badge || '').trim(), color: d.color || 'blue', series_id: sid, sort_order: it ? it.sort_order || next : next, active: it ? it.active !== false : false, features, image });
        if (!k.ok) warns.push('the store card (' + AX.errText(k) + ')');
        else { const iid = k.id || it.id, sect = T().clean(d.section);
          if (v32 && (!it || (d.course || '') !== (it.course || '') || sect !== (it.section || ''))) { const q = await AX.api.call('cbt_admin_store_layout', 'place', { item: iid, course: d.course || '', section: sect }); if (!q.ok) warns.push('NEET / JEE and the section'); }
          if (d.buy_on !== (it ? it.buy_on !== false : true)) { const q = await AX.api.call('cbt_admin_store_launch', 'buy', { item: iid, on: !!d.buy_on }); if (!q.ok) warns.push('Buy now'); }
          if (!!d.prebook !== (it ? it.prebook === true : false)) { const q = await AX.api.call('cbt_admin_store_launch', 'prebook', { item: iid, on: !!d.prebook }); if (!q.ok) warns.push('Pre-booking'); }
          if (desc && (!it || desc !== String(s.description || '').trim())) { const q = await AX.api.call('cbt_admin_store_explore', 'desc', { item: iid, description: desc.slice(0, 6000) }); if (!q.ok) warns.push('the description on the store'); } }
      }
      S.changed(); mark(false);
      if (isNew && pend) { st = await store(true); it = itemOf(st, sid); try { const w = await putSched(pend); if (w) warns.push('the schedule on the store: run supabase_v150_series_schedule.sql once'); } catch (e) { warns.push('the schedule (' + e.message + ')'); } }
      const bad = warns.length ? 'Saved, but not: ' + warns.join(', ') + '. Please check and save again.' : '';
      UI.toast(bad || (isNew ? 'Series created. Turn it on at the top when it is ready.' : 'Saved, app and store'), bad ? { tone: 'warn', ms: 8000 } : isNew ? { ms: 6000 } : {});
      AX.cache.drop('catalog');
      if (isNew) return AX.go('series/' + sid);
      await again(); ctx.head({ title: s.title, crumb: s.title, tabs: AX.seriesTabs(s.id), tab: 'details', crumbTab: false }); if (!f.isConnected) return; ph();
    });
  }
  if (!m) f.querySelectorAll('input,textarea,select,.seg button,[data-col]').forEach(e => { e.disabled = true; });
  live(); sch(); ph();
  if (s.has_cover) cover = await T().cover(s.id) || cover;
  if (!cover && it && it.image) cover = it.image === '__keep' ? await AX.storeImg(it.id, it.img_v) || '' : it.image;   // a photo only the store card has
  if (cover && ctx.alive()) ph();
}

AX.css('series', `
.mk-big{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;max-width:860px}
.mk-b{position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:flex-start;min-height:196px;padding:16px;border:0;border-radius:24px;color:#fff;text-align:left;font:inherit;cursor:pointer;transition:transform .2s}
.mk-b.v{background:linear-gradient(150deg,#8468DC,#5A3FB0)}.mk-b.k{background:linear-gradient(150deg,#34343C,#121216)}
.mk-b:active,.mk-t:active,.mk-c:active{transform:scale(.97)}
.mk-b .mk-i{width:44px;height:44px;border-radius:14px;background:rgba(255,255,255,.18);color:#fff}
.mk-b b{margin-top:auto;padding-top:18px;font-size:18px;line-height:1.2}.mk-b small{margin-top:4px;font-size:12.5px;line-height:1.4;color:rgba(255,255,255,.86)}
.mk-go{display:inline-flex;align-items:center;gap:3px;margin-top:12px;padding:6px 10px 6px 13px;border-radius:99px;background:#fff;color:#1B1B20;font-size:12.5px;font-weight:650}
.mk-art{position:absolute;right:-30px;top:-22px;opacity:.13;transform:rotate(-12deg)}
.mk-i{display:grid;place-items:center;flex:none}
.mk-s{margin-top:24px;max-width:860px}.mk-s h3{margin:0 0 12px;font-size:16px}
.mk-g{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}.mk-t{grid-column:span 2}.mk-t:nth-child(3n+1):nth-last-child(2),.mk-t:nth-child(3n+2):last-child{grid-column:span 3}
.mk-t{display:flex;flex-direction:column;align-items:center;gap:10px;min-height:112px;padding:16px 6px 12px;border:1px solid var(--line);border-radius:20px;background:var(--solid);color:var(--tx);font:inherit;text-align:center;cursor:pointer;transition:transform .2s}
.mk-t b{font-size:13px;font-weight:600;line-height:1.25}.mk-t .mk-i{width:46px;height:46px;border-radius:15px;background:color-mix(in srgb,var(--c) 15%,transparent);color:var(--c)}
.mk-t .v,.mk-t .p{--c:#7C5CE0}.mk-t .b{--c:#2F6FE4}.mk-t .g{--c:#16895A}.mk-t .o{--c:#C26A0A}.mk-t .r{--c:#D23F5E}
html[data-theme="dark"] .mk-t .p{--c:#B4A0FF}html[data-theme="dark"] .mk-t .b{--c:#86AEFF}html[data-theme="dark"] .mk-t .g{--c:#5FD3A0}html[data-theme="dark"] .mk-t .o{--c:#F3B061}html[data-theme="dark"] .mk-t .r{--c:#FF8FA6}
.mk-row{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x proximity;margin:0 -12px;padding:2px 12px 8px;scrollbar-width:none}.mk-row::-webkit-scrollbar{display:none}
.mk-c{flex:none;width:168px;scroll-snap-align:start;scroll-margin-left:12px;display:flex;flex-direction:column;padding:8px 8px 10px;border:1px solid var(--line);border-radius:20px;background:var(--solid);color:var(--tx);font:inherit;text-align:left;cursor:pointer;transition:transform .2s}
.mk-cv{aspect-ratio:16/9;border-radius:14px;overflow:hidden;display:grid;place-items:center;background:var(--pri-soft);color:var(--pri);font-weight:700}.mk-cv img{width:100%;height:100%;object-fit:cover}
.mk-c b{margin:9px 4px 0;font-size:13.5px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mk-n{display:flex;align-items:center;justify-content:space-between;margin:auto 2px 0 4px;padding-top:6px;color:var(--mut);font-size:12.5px}.mk-n i{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--ink);color:var(--on-ink)}
@media (prefers-reduced-motion:reduce){.mk-b,.mk-t,.mk-c{transition:none}}
.sr-li{align-items:center}.sr-row{flex:1;min-width:0;display:flex;align-items:center;gap:12px;text-decoration:none!important;color:var(--tx)}.sr-sl{margin-bottom:16px;text-decoration:none!important;color:var(--tx)}
.sr-th{width:88px;aspect-ratio:16/9;border-radius:10px;overflow:hidden;flex:none;display:grid;place-items:center;background:var(--solid-3);color:var(--tx-2);font-weight:650}
.sr-th img{width:100%;height:100%;object-fit:cover}
.sr-g{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;align-items:start}
.sr-side{position:sticky;top:84px}
.sr-h{display:flex;align-items:center;gap:10px;margin-bottom:14px}.sr-h h3{margin:0;font-size:15.5px}
.sr-cv{width:208px;max-width:100%;aspect-ratio:16/9;border-radius:12px;object-fit:cover}.sr-cv.ph{display:grid;place-items:center;background:var(--solid-3);color:var(--mut)}
.sr-live{display:flex;flex-direction:column;gap:12px;margin-bottom:16px}
.sr-lvs{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}
.sr-lv{padding:14px;border:1px solid var(--line);border-radius:14px;align-items:center;gap:12px}.sr-lv.on{border-color:color-mix(in srgb,var(--ok) 45%,transparent);background:color-mix(in srgb,var(--ok) 7%,transparent)}
.sr-lvs .sr-lv>span.grow{display:flex;flex-direction:column;align-items:flex-start!important;text-align:left}.sr-lv b{display:flex;align-items:center;gap:6px}.sr-lv .xs{display:block;margin-top:2px}.sr-lv input:checked+i{background:var(--ok)}
.sr-ck{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:99px;background:var(--solid-3);color:var(--mut);font-size:12.5px;text-decoration:none!important}.sr-ck.ok{color:var(--ok)}
.sr-bar{position:sticky;bottom:12px;z-index:5;display:flex;align-items:center;gap:12px;padding:10px 12px 10px 16px;border-radius:16px;background:var(--solid);border:1px solid var(--line-2);box-shadow:0 6px 24px rgba(0,0,0,.08)}
.sr-main .seg{flex-wrap:wrap}
@media (max-width:900px){.sr-g{grid-template-columns:minmax(0,1fr)}.sr-side{position:static}.sr-bar{bottom:92px}}
`);
})();
