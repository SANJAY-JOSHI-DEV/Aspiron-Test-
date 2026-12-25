/* =====================================================================
   Aspiron Control — cx/m-series.js
   "New test series": the ONE place to make a series, in six steps (#/tests/new, #/tests/new/<series id>):
   Details · Price · Tests · Series page · Messages · Check & go live.
   - The first save makes the series AND its store card, both hidden (active = false). That hidden series is the draft:
     it is in the series list and opens here again at the step where it was left.
   - Only "Go live now" shows them: the series first, then the card. Anything typed but not saved (a failed save) blocks it.
   - What was typed and not saved is kept on this device (localStorage cx_srs_<id>), nothing is lost by leaving early.
   Loads after m-tests.js, which draws the page (view 'new') and gives AX.srs (store card helpers, test rows, move / copy).
   Exposes: AX.seriesNew { render(ctx, catalog, id), local(), forget(id) }
   ===================================================================== */
(function () {
'use strict';
const { h, raw, join, icon, ui: UI, fmt } = AX, R = AX.srs;
const STEPS = ['Details', 'Price', 'Tests', 'Series page', 'Messages', 'Check & go live'];
const KEY = id => 'cx_srs_' + (id || 'new');
const COURSE = { neet: 'NEET', jee: 'JEE', cbse: 'CBSE', cuet: 'CUET' };
const lines = v => String(v || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 20);
const clean = v => String(v || '').replace(/[<>"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
const store = () => AX.can('store', 'manage');
const eq = (a, b) => JSON.stringify(a == null ? '' : a) === JSON.stringify(b == null ? '' : b);
let W = null;   // the series being made

AX.css('m-series', `
.srw{max-width:720px;margin:0 auto;display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.srw .card{border-radius:22px}.sw-f{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
.sw-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.srw .seg.full{display:flex;width:100%}.srw .seg.full button{flex:1;min-width:0}
.sw-more>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:8px;font-weight:600;font-size:14px;min-height:40px}.sw-more>summary::-webkit-details-marker{display:none}.sw-more>summary svg{margin-left:auto;transition:transform .2s var(--ease)}.sw-more[open]>summary svg{transform:rotate(180deg)}
.sw-pv{display:flex;align-items:center;gap:13px;margin-top:8px}.sw-pv .pk-i{width:52px;height:52px;border-radius:15px;overflow:hidden}.sw-pv img{width:100%;height:100%;object-fit:cover}.sw-pv b{display:block;font-size:15px;overflow-wrap:anywhere}.sw-pv .p{font-size:20px;font-weight:600}.sw-pv s{font-size:13px;color:var(--mut);margin-left:6px;font-weight:400}
.srw .pk-r .g b,.srw .pk-r .g small{white-space:normal;overflow-wrap:anywhere}
.sw-cv{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:16px;display:block}
.sw-nav{display:flex;gap:10px}.sw-nav .btn{flex:1;min-height:48px;justify-content:center}
.sw-go{width:100%;min-height:50px;justify-content:center}
.srw>*{animation:swIn .32s var(--ease) backwards}.srw.still>*{animation:none}@keyframes swIn{from{opacity:0;transform:translateY(10px)}}
@media (prefers-reduced-motion:reduce){.srw>*{animation:none}}
`);

/* ---------- what is typed and not saved yet ---------- */
function keep() {
  if (!W) return;
  const has = Object.values(W.un).some(u => Object.keys(u).length);
  if (!W.sid && !has) return AX.ls.del(KEY(null));
  AX.ls.set(KEY(W.sid), { step: W.step, show: W.d.show, half: W.half || undefined, un: W.un });
}
const dirty = k => !!W.un[k] && Object.keys(W.un[k]).length > 0;
const pending = () => [1, 2, 4].filter(dirty);
function type(k, v) { W.d[k] = v; const s = W.step; (W.un[s] = W.un[s] || {})[k] = v; keep(); }
function collect() {
  const f = document.getElementById('sw-f'); if (!f) return;
  const v = AX.f.read(f); Object.keys(v).forEach(k => { if (k in W.d && !eq(v[k], W.d[k])) type(k, v[k]); });
}
const cache = () => { AX.cache.drop('catalog'); AX.emit('data:changed'); };

/* ---------- load ---------- */
async function load(ctx, C, sid) {
  const s = sid ? C.series.find(x => x.id === sid) : null, sells0 = store();
  const [SD, meta, look, coup] = await Promise.all([sells0 ? AX.sto.load(true) : null, sells0 ? AX.api.call('cbt_admin_series_meta', 'get') : null, sells0 ? AX.api.call('cbt_admin_store_look', 'get') : null, sells0 ? AX.api.call('cbt_admin_coupons', 'get') : null, AX.amsg.load(false)]);
  if (SD && !SD.ok && SD.error !== 'missing') return SD;
  const sells = !!(SD && SD.ok), it = sells && s ? R.cardOf(SD, s.id) : null, m = meta && meta.ok && s ? (meta.series || []).find(x => x.id === s.id) || {} : {};
  const tg = it && look && look.ok ? (look.items || []).find(x => x.id === it.id) || {} : {}, cs = coup && coup.ok ? coup.coupons || [] : [], mine = it ? cs.find(c => c.item_id === it.id) : null;
  const codes = []; cs.filter(c => c.ends_at > Date.now()).forEach(c => { if (!codes.some(x => x.code === c.code)) codes.push(c); });
  const pd = !!(s && (s.is_free || s.price_label)), lb = AX.ls.get(KEY(sid), null) || {};
  const d = { title: s ? s.title : '', description: s ? s.description || '' : '', subtitle: it ? it.subtitle || '' : '', course: it ? it.course || '' : '', medium: s && AX.lang.mode(s.id) === 'bi' ? 'bi' : 'en', cls: tg.c || [], subj: tg.s || [],
    kind: s && pd && (s.is_free || (it && !+it.price)) ? 'free' : 'paid', free: s && s.is_free ? 'all' : 'enrol', price: pd && it && +it.price ? String(it.price) : '', mrp: it && it.mrp != null ? String(it.mrp) : '', price_label: s ? s.price_label || '' : '',
    starts_at: m.s || null, ends_at: m.e || null, badge: it ? it.badge || '' : '', section: it ? it.section || '' : '', buy_on: it ? it.buy_on !== false : true, show: lb.show !== false, coupon: mine ? mine.code : '',
    features: ((it && (it.features || []).length ? it.features : m.f) || []).join('\n') };
  W = { ctx, C, sid: s ? s.id : null, d, saved: JSON.parse(JSON.stringify(d)), un: {}, fail: {}, step: 1, sells, metaOk: !!(meta && meta.ok), look: look && look.ok ? look : null, codes, coupOk: !!(coup && coup.ok), half: lb.half || '', back: false,
    secs: sells ? [...new Set([...(SD.settings.sections || []), ...SD.items.map(x => x.section), 'Full syllabus', 'Subject-wise', 'Chapter-wise', 'Topic-wise'].map(x => String(x || '').trim()).filter(Boolean))] : [] };
  Object.entries(lb.un || {}).forEach(([k, u]) => { if (u && Object.keys(u).length) { W.un[k] = u; Object.assign(W.d, u); W.back = true; } });
  W.step = lb.step >= 1 && lb.step <= 6 ? lb.step : !s ? 1 : !pd ? 2 : tests().length ? 6 : 3;
  if (!s) W.step = 1;
  return { ok: true };
}
const ser = () => W.C.series.find(x => x.id === W.sid) || null;
const tests = () => W && W.sid ? W.C.tests.filter(t => t.series_id === W.sid).sort((a, b) => (+a.sort_order || 0) - (+b.sort_order || 0)) : [];
const all4 = () => W.d.kind === 'free' && W.d.free === 'all';   // free for every student: no store card on sale
const priced = () => { const s = ser(); return !!(s && (s.is_free || s.price_label)); };
const inStore = () => W.sells && !all4() && W.d.show !== false;

async function render(ctx, C, sid) {
  if (!AX.can('content', 'manage')) { ctx.head({ title: 'New test series' }); return AX.set(ctx.el, UI.noAccess('New test series')); }
  if (W && W.ctx === ctx) { collect(); W.C = C; return draw(true); }   // a test, photo or message was saved in its own editor
  const s = sid ? C.series.find(x => x.id === sid) : null, half = (AX.ls.get(KEY(sid), null) || {}).half;
  if (sid && (!s || (s.active !== false && !half))) { AX.ls.del(KEY(sid)); return AX.go('tests/s/' + sid); }   // live (or gone): the normal page
  const r = await load(ctx, C, sid); if (!ctx.alive()) return;
  if (!r.ok) { ctx.head({ title: 'New test series' }); return AX.set(ctx.el, UI.errorBox(r)); }
  if (!ctx.el.__sw) { ctx.el.__sw = 1; AX.act(ctx.el, ACTS); ctx.el.addEventListener('input', onType); ctx.el.addEventListener('change', onType); }
  const ph = document.getElementById('ax-ph'); if (ph && !ph.__sw) { ph.__sw = 1; AX.act(ph, { swX: b => leave(b) }); }
  draw();
}
function onType(e) {
  if (!W || !W.ctx.alive() || !e.target.closest('#sw-f')) return;
  collect(); const p = document.getElementById('sw-pv'); if (p) AX.set(p, preview());
}

/* ---------- draw ---------- */
function draw(still) {
  const k = W.step, more = document.querySelector('.sw-more'), open = still && more && more.open;
  W.ctx.head({ title: 'New test series', crumb: W.d.title || 'New test series', lead: 'Step ' + k + ' of 6: ' + STEPS[k - 1], tabs: AX.srs.tabs(), tab: 'new', actions: h`<button class="ibtn line" data-act="swX" aria-label="Close, keep the draft">${icon('x', 18)}</button>` });
  AX.set(W.ctx.el, h`<div class="srw ${still ? 'still' : ''}"><div class="pk-steps" role="img" aria-label="Step ${k} of 6">${join(STEPS, (x, i) => h`<i class="${i < k ? 'on' : ''}"></i>`)}</div>
    ${W.back && !W.fail[k] ? h`<div class="callout warn sm">${icon('history', 16)}<div class="grow">Something you typed is not saved yet. It is back in the form.</div>${W.sid ? '' : h`<button type="button" class="btn xs" data-act="swFresh">Start fresh</button>`}</div>` : ''}
    ${W.fail[k] ? h`<div class="callout bad sm" id="sw-fail">${icon('alert', 16)}<div class="grow"><b>Not saved.</b> ${W.fail[k]}</div><span class="row gap6"><button type="button" class="btn xs pri" data-act="swNext">Retry</button>${W.sid ? h`<button type="button" class="btn xs" data-act="swSkip">Later</button>` : ''}</span></div>` : ''}
    ${[s1, s2, s3, s4, s5, s6][k - 1]()}
    ${k < 6 ? h`<div class="sw-nav">${k > 1 ? h`<button type="button" class="btn" data-act="swBack">Back</button>` : ''}<button type="button" class="btn pri" data-act="swNext" data-busy="Saving…">Next: ${STEPS[k]}</button></div>` : ''}</div>`);
  const f = document.getElementById('sw-f'); if (f) { UI.wire(f); AX.f.wireSeg(f, (n) => { collect(); if (n === 'kind' || n === 'free') draw(true); }); }
  if (open) { const m = document.querySelector('.sw-more'); if (m) m.open = true; }
}
const go = k => { W.step = k; W.back = false; keep(); draw(); window.scrollTo(0, 0); };
const chips = (key, L, label) => L && L.length ? h`<div class="fld"><label>${label}</label><div class="chips">${join(L, v => h`<button type="button" class="chip ${(W.d[key] || []).includes(v) ? 'on' : ''}" data-act="swTag" data-k="${key}" data-v="${v}">${v}</button>`)}</div></div>` : '';

function s1() { const d = W.d; return h`<form id="sw-f" class="card sw-f" autocomplete="off">
  ${AX.f.input({ name: 'title', label: 'Series name', value: d.title, max: 120, placeholder: 'NEET Test Series 2027' })}
  ${AX.f.textarea({ name: 'description', label: 'Description (optional)', value: d.description, rows: 3, max: 600, placeholder: 'What is inside, who it is for' })}
  ${W.sells ? h`${AX.f.input({ name: 'subtitle', label: 'Short line on the store card (optional)', value: d.subtitle, max: 200, placeholder: '20 chapter tests + 5 full tests' })}
  <div class="fld"><label>Exam</label>${AX.f.seg({ name: 'course', value: d.course, options: [{ value: '', label: 'All' }, ...Object.entries(COURSE).map(([value, label]) => ({ value, label }))] })}</div>
  ${W.look ? h`${chips('cls', W.look.classes, 'Class')}${chips('subj', W.look.subjects, 'Subject (none = all)')}` : ''}` : ''}
  ${AX.lang.last().ok ? h`<div class="fld"><label>Medium</label>${AX.f.seg({ name: 'medium', value: d.medium, options: [{ value: 'en', label: 'English' }, { value: 'bi', label: 'English + हिंदी' }] })}</div>` : ''}</form>`; }

const money = v => '₹' + (+v || 0).toLocaleString('en-IN');
function preview() {
  const d = W.d, c = W.sid && R.cover(W.sid), p = d.kind === 'free' ? 'Free' : d.price ? money(d.price) : '₹ …';
  return h`<div class="xs mut">Students will see</div><div class="sw-pv"><span class="pk-i pk-lav">${c ? h`<img src="${c}" alt="">` : icon('book', 22)}</span><div style="min-width:0"><b>${d.title || 'Series name'}</b>${d.subtitle ? h`<div class="xs mut">${d.subtitle}</div>` : ''}<span class="p">${p}</span>${+d.mrp > 0 && !all4() ? h`<s>${money(d.mrp)}</s>` : ''}${d.badge && !all4() ? h` ${UI.pill(d.badge, 'gold')}` : ''}</div></div>`;
}
function s2() {
  const d = W.d, paid = d.kind === 'paid', off = c => c.kind === 'pct' ? c.value + '% off' : money(c.value) + ' off';
  const L = W.codes.map(c => ({ value: c.code, label: c.code + ', ' + off(c) })); if (d.coupon && !L.some(x => x.value === d.coupon)) L.push({ value: d.coupon, label: d.coupon + ' (ended)' });
  return h`<form id="sw-f" class="card sw-f" autocomplete="off">
    <div class="sw-full">${raw(String(AX.html(AX.f.seg({ name: 'kind', value: d.kind, options: [{ value: 'paid', label: 'Paid' }, { value: 'free', label: 'Free' }] }))).replace('class="seg"', 'class="seg full"'))}</div>
    ${paid ? (W.sells ? h`<div class="sw-2">${AX.f.input({ name: 'price', label: 'Price ₹', type: 'number', value: d.price, min: 1, inputmode: 'numeric', placeholder: '499' })}${AX.f.input({ name: 'mrp', label: 'Old price ₹', type: 'number', value: d.mrp, min: 0, inputmode: 'numeric', placeholder: 'Optional' })}</div>`
      : AX.f.input({ name: 'price_label', label: 'Price shown to students', value: d.price_label, max: 40, placeholder: '₹499' }))
      : h`<div class="fld"><label>Who gets it</label>${AX.f.seg({ name: 'free', value: d.free, options: [{ value: 'enrol', label: 'Those who enrol' }, { value: 'all', label: 'Every student' }] })}<div class="hint">${d.free === 'all' ? 'Every student gets it at once, any exam and class. It has no store card.' : 'Students tap “Enrol free” in the store. Nobody gets it without that.'}</div></div>`}
    ${W.metaOk ? UI.dtField({ name: 'ends_at', label: 'Access until', value: d.ends_at || null, clear: true, placeholder: 'No end date' }) : ''}
    ${paid && W.coupOk ? h`<div>${AX.f.select({ name: 'coupon', label: 'Coupon', value: d.coupon, options: [{ value: '', label: 'No coupon' }, ...L] })}<button type="button" class="btn xs ghost mt8" data-act="swCoup">${icon('plus', 13)} Make a new code</button></div>` : ''}
    ${W.sells && !all4() ? AX.f.switch({ name: 'show', value: d.show !== false, label: 'Show in store', hint: 'Only after you go live. Off = you give access by hand.' }) : ''}
    ${W.metaOk || W.sells ? h`<details class="sw-more"><summary>More ${icon('chevD', 16)}</summary><div class="sw-f mt8">${W.metaOk ? UI.dtField({ name: 'starts_at', label: 'Starts on', value: d.starts_at || null, clear: true, placeholder: 'Not set' }) : ''}
      ${W.sells && !all4() ? h`${AX.f.input({ name: 'badge', label: 'Badge on the card', value: d.badge, max: 24, placeholder: 'e.g. Bestseller' })}
      <div class="fld"><label for="sw-sec">Store section</label><input class="inp" id="sw-sec" name="section" maxlength="40" list="sw-secl" value="${d.section}" placeholder="e.g. Full syllabus"><datalist id="sw-secl">${join(W.secs, t => h`<option value="${t}">`)}</datalist></div>
      ${AX.f.switch({ name: 'buy_on', value: d.buy_on !== false, label: 'Buy now is on', hint: 'Off = students see “Coming soon”.' })}` : ''}</div></details>` : ''}</form>
    <div class="card" id="sw-pv">${preview()}</div>`;
}
function s3() {
  const T = tests(), F = W.C.folders.filter(f => f.series_id === W.sid);
  return h`<div class="card"><b>${T.length ? fmt.plural(T.length, 'test') + ' added' : 'No tests yet'}</b><div class="xs mut">${F.length ? 'Folders: ' + F.map(f => f.title).join(', ') : 'You can also add tests after going live.'}</div>
      <div class="row wrap gap6 mt12"><button type="button" class="btn sm pri" data-act="newTestIn" data-sid="${W.sid}">${icon('plus', 15)} New test</button><button type="button" class="btn sm" data-act="swAdd">${icon('copy', 15)} Add a test I have</button><button type="button" class="btn sm" data-act="newFolder" data-sid="${W.sid}">${icon('folder', 15)} New folder</button></div></div>
    ${T.length ? h`<div class="card pad0"><div class="list">${join(T, R.row)}</div></div>` : ''}`;
}
const rowBtn = (act, ic, tone, t, sub, id) => h`<button type="button" class="pk-r" data-act="${act}" data-id="${id || W.sid}"><span class="pk-i pk-${tone}">${icon(ic, 19)}</span><span class="g"><b>${t}</b><small>${sub}</small></span>${icon('chevR', 16)}</button>`;
function s4() {
  const s = ser() || {}, c = R.cover(W.sid), n = (s.files || []).length;
  return h`<div class="card sw-f">${c ? h`<img class="sw-cv" src="${c}" alt="Cover photo">` : ''}<span hidden data-cv="${W.sid}"></span><button type="button" class="btn" data-act="media" data-id="${W.sid}">${icon('image', 16)} ${s.has_cover ? 'Change cover photo or files' : 'Add cover photo and files'}</button><div class="xs mut">${n ? fmt.plural(n, 'file') + ' added. ' : ''}16 : 9 photo. Schedule and syllabus PDFs go here too.</div></div>
    ${W.sells || W.metaOk ? h`<form id="sw-f" class="card sw-f" autocomplete="off">${AX.f.textarea({ name: 'features', label: 'What students get, one point per line', value: W.d.features, rows: 5, placeholder: '20 full-length tests\nAll-India rank after every test' })}</form>` : ''}
    ${AX.can('store') ? h`<div class="pk-c">${rowBtn('sPage', 'compass', 'vio', 'Series page editor', 'Video, FAQ, how it works, plans, name style')}${W.sells && !all4() ? h`${rowBtn('sCard', 'store', 'blue', 'Store card editor', 'Colour, own photo, schedule, pre-booking')}${rowBtn('sDemo', 'fileText', 'yel', 'Demo tests', 'What students can open before they buy')}` : ''}</div><div class="xs mut">These open their own page. Your draft stays; come back from Test studio.</div>` : ''}`;
}
const msgSet = () => { const D = AX.amsg.D, i = D && D.items && D.items[W.sid]; return !!(i && i.body); };
function s5() {
  return h`<div class="pk-c">${rowBtn('amsg', 'msg', 'grn', 'Approval message', msgSet() ? 'Own message for this series' : 'The default message is used')}${rowBtn('amsg', 'send', 'blue', 'Telegram link', AX.amsg.tgFor(W.sid) || 'Not set')}${rowBtn('ann', 'bell', 'yel', 'Announcement', 'Seen inside the series by its students')}</div>
    <div class="xs mut">Notices and phone notifications open in the series after you go live.</div>`;
}
function checks() {
  const d = W.d, s = ser() || {}, T = tests(), pts = lines(d.features).length, bad = T.filter(t => (t.problems || 0) > 0).length, hid = T.filter(t => t.active === false).length;
  const first = T.map(t => fmt.ms(t.opens_at)).filter(x => x > Date.now()).sort((a, b) => a - b)[0], late = d.ends_at && d.ends_at <= Date.now();
  const un = k => dirty(k) || W.fail[k];
  return [
    { k: 1, ok: !!s.title && !un(1), must: true, t: un(1) ? 'Not saved' : [COURSE[d.course] || (W.sells ? 'All exams' : ''), (d.cls || []).join(', '), d.medium === 'bi' ? 'English and Hindi' : 'English'].filter(Boolean).join(', ') },
    { k: 2, ok: priced() && !un(2) && !late, must: true, t: un(2) ? 'Not saved' : !priced() ? 'Choose paid or free' : late ? 'The end date is over' : [d.kind === 'free' ? (all4() ? 'Free for every student' : 'Free enrolment') : W.sells ? money(d.price) : d.price_label, d.ends_at ? 'access until ' + fmt.date(d.ends_at) : 'no end date', W.sells && !all4() ? (d.show !== false ? 'shown in store' : 'not in store') : ''].filter(Boolean).join(', ') },
    { k: 3, ok: T.length > 0 && !bad && hid < T.length, t: !T.length ? 'No tests yet' : fmt.plural(T.length, 'test') + ' added' + (first ? ', first on ' + fmt.day(first) : '') + (hid ? ', ' + hid + ' hidden' : '') + (bad ? ', ' + bad + ' with a missing answer' : '') },
    { k: 4, ok: !!s.has_cover && !un(4), must: !!un(4), t: un(4) ? 'Not saved' : (s.has_cover ? 'Cover photo' : 'No cover photo') + ' and ' + fmt.plural(pts, 'point') },
    { k: 5, ok: true, t: (msgSet() ? 'Own approval message' : 'Default approval message') + (AX.amsg.tgFor(W.sid) ? '' : ', no Telegram link') }];
}
function s6() {
  const L = checks(), block = L.some(x => x.must && !x.ok);
  return h`<div class="pk-c">${join(L, x => h`<button type="button" class="pk-r" data-act="swGo" data-k="${x.k}"><span class="pk-i pk-${x.ok ? 'grn' : x.must ? 'pink' : 'yel'}">${icon(x.ok ? 'check' : 'alert', 19)}</span><span class="g"><b>${STEPS[x.k - 1]}</b><small>${x.t}</small></span><span class="sm mut">${x.must && !x.ok ? 'Fix' : 'Edit'}</span></button>`)}</div>
    ${W.half ? h`<div class="callout bad sm" id="sw-half">${icon('alert', 16)}<div class="grow"><b>The series is live, its store card is not.</b> ${W.liveErr || ''} Tap Retry.</div></div>`
      : W.liveErr ? h`<div class="callout bad sm" id="sw-fail">${icon('alert', 16)}<div class="grow"><b>Not live yet.</b> ${W.liveErr}</div></div>`
      : h`<div class="pk-c"><div class="pk-r"><span class="pk-i pk-yel">${icon('eyeOff', 19)}</span><span class="g"><b>Hidden until you go live</b><small>${block ? 'Fix the marked steps first' : 'No student can see it yet'}</small></span></div></div>`}
    <div class="sw-nav"><button type="button" class="btn" data-act="swPrev">${icon('eye', 16)} Preview</button><button type="button" class="btn" data-act="swX">${W.half ? 'Later' : 'Save draft'}</button></div>
    ${pending().length ? h`<button type="button" class="btn sw-go" data-act="swRetry" data-busy="Saving…">${icon('refresh', 16)} Retry saving</button>` : ''}
    <button type="button" class="btn pri sw-go" data-act="swLive" data-busy="Going live…" ${block ? raw('disabled') : ''}>${icon('zap', 17)} ${W.half || W.liveErr ? 'Retry' : 'Go live now'}</button>`;
}

/* ---------- save ---------- */
class Bad extends Error {}   // the form itself is wrong (nothing was sent)
const formErr = (n, msg) => { const f = document.getElementById('sw-f'); if (f && f.querySelector('[name="' + n + '"]')) AX.f.error(f, n, msg); else UI.toast(msg, { tone: 'bad' }); throw new Bad(msg); };
const need = (r, what) => { if (!r || !r.ok) throw new Error(what + ': ' + AX.errText(r || {})); return r; };
// the hidden store card of this series: made at the first save, always active = false here
async function card(patch) {
  const SD = need(await AX.sto.load(true), 'Store card'), it = R.cardOf(SD, W.sid) || Object.assign(R.newCard(SD, W.sid), { title: W.d.title.trim() });
  const r = need(await R.cardSave(it, Object.assign({}, patch, { active: false })), 'Store card'); AX.cache.drop('store');
  return Object.assign({}, it, { id: r.id || it.id });
}
async function place(id) { need(await AX.api.call('cbt_admin_store_layout', 'place', { item: id, course: W.d.course || '', section: clean(W.d.section) }), 'Exam and store section'); }
async function create(title) {
  // a try that failed half way (network) may have made it: look before making another one
  if (W.tried) { AX.cache.drop('catalog'); const c = await AX.data.catalog(true); need(c, 'Series'); const x = c.series.find(s => s.active === false && s.title === title && !W.tried.includes(s.id)); if (x) return x.id; }
  else { AX.cache.drop('catalog'); const c = need(await AX.data.catalog(true), 'Series'); W.tried = c.series.map(s => s.id); }
  const ord = Math.max(0, ...W.C.series.map(x => +x.sort_order || 0)) + 1;
  return need(await AX.api.admin('series_save', { id: null, title, description: W.d.description || '', is_free: false, price_label: '', sort_order: ord, active: false }), 'Series').id;
}
async function save(k) {
  const d = W.d, v = W.saved, ch = (...a) => a.some(x => !eq(d[x], v[x]));
  if (k === 1) {
    const title = String(d.title || '').trim(); if (!title) formErr('title', 'Please enter a name');
    const isNew = !W.sid;
    if (isNew) { const sid = await create(title); AX.ls.del(KEY(null)); W.sid = sid; W.un[1] = W.un[1] || { title }; keep(); history.replaceState(null, '', '#/tests/new/' + sid); }
    else if (ch('title', 'description')) need(await AX.api.admin('series_save', { id: W.sid, title, description: d.description || '' }), 'Series');
    AX.cache.drop('catalog');
    if (W.sells) {
      const it = await card(Object.assign({ title: title.slice(0, 80) }, ch('subtitle') ? { subtitle: String(d.subtitle).trim().slice(0, 200) } : {}));
      if (ch('course')) await place(it.id);
      if (ch('description')) { const x = await AX.api.call('cbt_admin_store_explore', 'desc', { item: it.id, description: String(d.description || '').trim() }); if (!x.ok && x.error !== 'missing') need(x, 'Description in the store'); }
      if (W.look && ch('cls', 'subj')) {   // the tags of every series are one list: read it fresh, change only this one
        const l = need(await AX.api.call('cbt_admin_store_look', 'get'), 'Class and subject'), tags = {}; (l.items || []).forEach(i => { tags[i.id] = { e: i.e || [], c: i.c || [], s: i.s || [] }; });
        tags[it.id] = Object.assign(tags[it.id] || { e: [] }, { c: d.cls, s: d.subj });
        need(await AX.api.call('cbt_admin_store_look', 'save', { link: l.link || '', exams: l.exams || [], classes: l.classes || [], subjects: l.subjects || [], tags }), 'Class and subject');
      }
    }
    if (ch('medium')) need(await AX.lang.setSeries(W.sid, d.medium), 'Medium');
  } else if (k === 2) {
    const paid = d.kind === 'paid', price = paid ? parseInt(d.price, 10) : 0, mrp = d.mrp === '' ? '' : parseInt(d.mrp, 10) || 0;
    if (paid && W.sells) { if (!(price >= 1)) formErr('price', 'Enter the price (or choose Free)'); if (price > 200000) formErr('price', 'Price can be at most ₹2,00,000'); }
    if (paid && !W.sells && !String(d.price_label).trim()) formErr('price_label', 'Enter the price students see');
    if (mrp !== '' && (mrp < 0 || mrp > 1000000)) formErr('mrp', 'Check the old price');
    if (d.ends_at && d.ends_at <= Date.now()) formErr('-', 'The end date is already over.');
    if (d.starts_at && d.ends_at && d.ends_at <= d.starts_at) formErr('-', 'The end must be after the start.');
    let it = null;
    if (W.sells) {
      it = await card({ price, mrp, badge: String(d.badge || '').trim() });
      if (ch('section')) await place(it.id);
      if (ch('buy_on')) need(await AX.api.call('cbt_admin_store_launch', 'buy', { item: it.id, on: d.buy_on !== false }), 'Buy now');
    }
    need(await AX.api.admin('series_save', { id: W.sid, is_free: all4(), price_label: all4() ? '' : !paid ? 'Free enrolment' : W.sells ? money(price) : String(d.price_label).trim() }), 'Price'); AX.cache.drop('catalog');
    if (W.metaOk && ch('starts_at', 'ends_at')) need(await R.metaPatch(W.sid, { starts_at: d.starts_at || null, ends_at: d.ends_at || null }, AX.sto.cur && AX.sto.cur.items), 'Dates');
    const want = paid ? d.coupon : '';
    if (it && W.coupOk && want !== v.coupon) {
      if (want) { const c = W.codes.find(x => x.code === want); if (c) need(await AX.api.call('cbt_admin_coupons', 'bulk', { code: c.code, starts_at: c.starts_at ? String(c.starts_at) : '', ends_at: String(c.ends_at), max_uses: c.max_uses == null ? '' : String(c.max_uses), scratch: c.scratch !== false, note: c.note || '', items: [{ item_id: it.id, kind: c.kind, value: String(c.value) }] }), 'Coupon'); }
      if (v.coupon) need(await AX.api.call('cbt_admin_coupons', 'remove_one', { item_id: it.id, code: v.coupon }), 'Coupon');
      d.coupon = want;
    }
  } else if (k === 4) {
    const features = lines(d.features);
    if (W.sells) await card({ features });
    if (W.metaOk) need(await R.metaPatch(W.sid, { features }, AX.sto.cur && AX.sto.cur.items), 'Points');
  }
  delete W.un[k]; delete W.fail[k]; W.back = false; W.saved = JSON.parse(JSON.stringify(Object.assign({}, W.saved, pick(k)))); keep();
}
const FIELDS = { 1: ['title', 'description', 'subtitle', 'course', 'medium', 'cls', 'subj'], 2: ['kind', 'free', 'price', 'mrp', 'price_label', 'starts_at', 'ends_at', 'badge', 'section', 'buy_on', 'show', 'coupon'], 4: ['features'] };
const pick = k => { const o = {}; FIELDS[k].forEach(x => { o[x] = W.d[x]; }); return o; };
// true = saved (or nothing to save); 'bad' = the form needs a fix; false = the server / network said no
async function trySave(k) {
  if (![1, 2, 4].includes(k)) return true;
  if (!dirty(k) && !(k === 1 && !W.sid) && !(k === 2 && !priced())) return true;
  const w = W;
  try { await save(k); const c = await AX.data.catalog(true); if (c && c.ok) { if (!c.practice) c.practice = new Set(); w.C = c; } AX.emit('data:changed'); return true; }
  catch (e) { if (e instanceof Bad) return 'bad'; w.fail[k] = e.message || 'Something went wrong.'; if (!dirty(k)) w.un[k] = pick(k); if (w === W) keep(); return false; }
}
let saving = false;
async function once(b, fn) { if (saving) return; saving = true; try { await UI.busy(b, fn); } finally { saving = false; } }
async function leave(b) {
  collect();
  if (saving) return;
  if (W.half) return AX.go('tests');
  if (!W.sid && !String(W.d.title || '').trim()) { AX.ls.del(KEY(null)); return AX.go('tests'); }
  await once(b, async () => {
    const k = W.step, r = dirty(k) || !W.sid ? await trySave(k) : true; keep();
    AX.go('tests');
    UI.toast(r === true && !pending().length ? 'Draft saved. Students cannot see it.' : 'Draft kept. Some typed text is saved on this device only.', r === true ? {} : { tone: 'warn', ms: 6000 });
  });
}
async function goLive() {
  W.liveErr = '';
  const stop = r => { W.liveErr = AX.errText(r || {}); keep(); draw(true); };
  let it = null;
  if (inStore()) {   // get the card ready while everything is still hidden
    const SD = await AX.sto.load(true); if (!SD.ok) return stop(SD);
    it = R.cardOf(SD, W.sid); if (!it) { W.un[2] = pick(2); W.fail[2] = 'The store card is missing.'; W.liveErr = 'The store card is missing: save the Price step again.'; keep(); return draw(true); }
    if (!it.image) { const c = await AX.api.rpc('cbt_admin_series_cover', { p_series: W.sid }); if (c && c.ok && c.cover) it = Object.assign({}, it, { image: c.cover }); }
  }
  if (W.half !== 'card') { const r = await AX.api.admin('series_save', { id: W.sid, active: true }); if (!r.ok) return stop(r); cache(); }
  if (it) { const r = await R.cardSave(it, { active: true }); if (!r.ok) { W.half = 'card'; return stop(r); } AX.sto.changed(); }
  const id = W.sid, name = W.d.title; AX.ls.del(KEY(id)); W = null; AX.cache.drop('catalog');
  AX.go('tests/s/' + id); UI.toast('“' + name + '” is live', { action: { label: 'Share', fn: () => AX.shareSeries(id) } });
}

/* ---------- buttons ---------- */
const ACTS = {
  swX: b => leave(b),
  swBack() { collect(); go(W.step - 1); },
  swSkip() { collect(); go(W.step + 1); },
  swGo: b => go(+b.dataset.k),
  swFresh() { AX.ls.del(KEY(null)); const { ctx, C } = W; W = null; render(ctx, C, null); },
  swTag(b) { const L = (W.d[b.dataset.k] || []).slice(), i = L.indexOf(b.dataset.v); if (i < 0) L.push(b.dataset.v); else L.splice(i, 1); type(b.dataset.k, L); b.classList.toggle('on', i < 0); },
  swCoup() { collect(); keep(); AX.go('offers/coupons'); UI.toast('Your draft is kept. Come back from Test studio.'); },
  async swNext(b) { collect(); await once(b, async () => { const k = W.step, w = W; const f = document.getElementById('sw-f'); if (f) AX.f.clearErrors(f); const r = await trySave(k); if (w !== W || !W.ctx.alive()) return; if (r === true) go(k + 1); else if (r === false) { draw(true); window.scrollTo(0, 0); } }); },
  async swRetry(b) { await once(b, async () => { const w = W; for (const k of pending()) { const r = await trySave(k); if (r === 'bad') { if (w === W) go(k); return; } } if (w === W && W.ctx.alive()) draw(true); }); },
  async swLive(b) { if (pending().length || checks().some(x => x.must && !x.ok)) return draw(true); await once(b, goLive); },
  swPrev() {
    const d = W.d, T = tests().filter(t => t.active !== false), c = R.cover(W.sid);
    UI.modal({ title: 'Preview', sub: 'How students see it after you go live', size: 'narrow', body: h`<div class="srw">${c ? h`<img class="sw-cv" src="${c}" alt="">` : ''}<div>${preview()}</div>${d.description ? h`<p class="sm">${d.description}</p>` : ''}${lines(d.features).length ? h`<ul class="sm" style="padding-left:18px;margin:0">${join(lines(d.features), x => h`<li>${x}</li>`)}</ul>` : ''}
      <div><b>${fmt.plural(T.length, 'test')}</b>${join(T.slice(0, 20), t => h`<div class="sm mut">${t.title}</div>`)}</div></div>`, foot: h`<span class="sp"></span><button class="btn" data-close>Close</button>` });
  },
  swAdd() {
    const sid = W.sid, name = id => (W.C.series.find(s => s.id === id) || {}).title || '', L = W.C.tests.filter(t => t.series_id !== sid);
    const rows = q => { const X = L.filter(t => !q || (t.title + ' ' + name(t.series_id)).toLowerCase().includes(q)); return X.length ? join(X.slice(0, 80), t => h`<button type="button" class="pk-r" data-act="pick" data-id="${t.id}"><span class="g"><b>${t.title}</b><small>${name(t.series_id)} · ${fmt.plural(t.questions || 0, 'question')}</small></span>${icon('chevR', 16)}</button>`) : h`<div class="sm mut" style="padding:14px 0">No test found.</div>`; };
    UI.modal({ title: 'Add a test I have', sub: 'Copy keeps the old one where it is. Move takes it out of its series.', size: 'narrow', body: h`<input class="inp" id="sw-q" type="search" placeholder="Search tests" aria-label="Search tests"><div id="sw-l" class="mt8">${rows('')}</div>`,
      onOpen(el, close) {
        el.querySelector('#sw-q').addEventListener('input', e => AX.set(el.querySelector('#sw-l'), rows(e.target.value.trim().toLowerCase())));
        AX.act(el, { pick(b) { const t = L.find(x => x.id === b.dataset.id); UI.menu(b, [{ head: t.title }, { label: 'Copy it here', icon: 'copy', fn: () => { close(true); R.dup(t, sid); } }, { label: 'Move it here', icon: 'arrowR', fn: () => { close(true); R.move(t, sid); } }]); } });
      } });
  }
};
AX.on('amsg:changed', () => { if (W && W.ctx.alive() && W.step === 5) draw(true); });

AX.seriesNew = {
  render,
  local() { const x = AX.ls.get(KEY(null), null); return (x && x.un && x.un[1] && String(x.un[1].title || '').trim()) || ''; },   // a series typed on this device that never reached the server
  forget(id) { AX.ls.del(KEY(id)); }
};
})();
