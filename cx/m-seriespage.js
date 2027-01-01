/* =====================================================================
   Series page (new student design): for each test series its validity (starts / ends), the lines "This series
   includes", the upgrade plans (store items the student can move up to) and a short syllabus for each test; plus one
   banner shown on the Tests tab of every series page.
   Server: cbt_admin_series_meta (supabase_v64_series_page.sql) + cbt_admin_series_extra (supabase_v104_series_extra.sql) · permission: Store (view = look, full = save)
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI } = AX;
const can = () => AX.can('store', 'manage');
const DSEC = [['val', 'Validity'], ['tiles', 'Video and tiles'], ['how', 'How it works'], ['get', 'What you get'], ['plans', 'Compare plans'], ['inside', 'Inside this series (other details)'], ['books', 'Recommended study material'], ['about', 'About this series'], ['faq', 'Questions and Ask us']];
const DTILE = [['tests', 'Tests'], ['schedule', 'Schedule'], ['syllabus', 'Syllabus'], ['keys', 'Answer keys']];
const TIME_RE = /^[0-9]{1,2}(:[0-5][0-9]){1,2}$/;
// v130: fonts for the name on the series page (the same list is in v3.js SPF and in supabase_v130_series_heading.sql)
const HFONT = [['serif', 'Instrument Serif', 400, 'Classic serif (default)'], ['play', 'Playfair Display', 700, 'Elegant bold serif'], ['cinzel', 'Cinzel', 600, 'Royal capitals'],
  ['bebas', 'Bebas Neue', 400, 'Tall and strong'], ['pop', 'Poppins', 700, 'Bold and modern, also Hindi'], ['rozha', 'Rozha One', 400, 'Heavy serif, also Hindi'], ['dm', 'DM Serif Display', 400, 'Soft display serif']];
const HFONT_URL = 'https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Playfair+Display:wght@700&family=Cinzel:wght@600&family=Bebas+Neue&family=Poppins:wght@700&family=Rozha+One&family=DM+Serif+Display&display=swap';
// the big part of a series title, as the student page shows it ("BIOLOGY PRO TEST SERIES" -> "Biology Pro")
const bigName = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); const m = /^(.*?)[\s\-–—:|,·]*\btest\s*series\b/i.exec(t); const b = m && m[1].trim() ? m[1].trim() : t;
  return b.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()).replace(/\b(Neet|Jee|Aiims|Ncert)\b/g, w => w.toUpperCase()); };
const SPCSS = `.hdf-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.hdf{position:relative;display:flex;flex-direction:column;gap:6px;padding:14px 12px 10px;border-radius:14px;background:linear-gradient(165deg,#2b2d32,#111215);color:#fff;cursor:pointer;outline:2px solid transparent;outline-offset:2px;transition:outline-color .2s}
.hdf input{position:absolute;opacity:0;pointer-events:none}.hdf:has(input:checked){outline-color:var(--pri,#3f72b8)}.hdf:has(input:disabled){cursor:default}
.hdf b{font-size:24px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}.hdf small{font-size:11px;opacity:.7;text-align:center}
.sp-top{display:flex;align-items:center;gap:10px}
.sp-tabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;scroll-snap-type:x proximity;padding:2px}
.sp-tabs::-webkit-scrollbar{display:none}
.sp-tabs button{position:relative;flex:none;display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--line-2);background:var(--solid);color:var(--tx-2);font-size:13.5px;font-weight:550;white-space:nowrap;cursor:pointer;scroll-snap-align:start;transition:background-color .2s ease,color .2s ease,border-color .2s ease}
.sp-tabs button:hover{color:var(--tx)}
.sp-tabs button.on{background:var(--ink);border-color:var(--ink);color:var(--on-ink)}
.sp-tabs .sp-c{min-width:20px;height:20px;padding:0 6px;border-radius:10px;display:inline-grid;place-items:center;font-size:11.5px;background:var(--solid-3);color:var(--tx-2)}
.sp-tabs button.on .sp-c{background:color-mix(in srgb,var(--on-ink) 22%,transparent);color:var(--on-ink)}
.sp-tabs .sp-dot{display:none;width:6px;height:6px;border-radius:50%;background:var(--warn,#e0a100)}
.sp-tabs button.dirty .sp-dot{display:inline-block}
.sp-ptabs{flex:1;min-width:0}
.sp-s{padding:0;overflow:hidden}
.sp-sum{display:flex;align-items:center;gap:10px;padding:16px 18px;cursor:pointer;list-style:none}
.sp-sum::-webkit-details-marker{display:none}
.sp-sum b{font-size:15px}
.sp-chev{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--solid-2);color:var(--tx-2);transition:transform .25s ease}
.sp-s[open] .sp-chev{transform:rotate(180deg)}
.sp-s[open]>.sp-sum{border-bottom:1px solid var(--line)}
.sp-s>.sp-tabs{padding:12px 16px 4px;margin:0}
.sp-s .sp-tabs button{height:34px;font-size:13px}
.sp-f{padding:8px 18px 18px}
.sp-pane{display:flex;flex-direction:column;gap:14px;animation:sp-in .22s ease}
@keyframes sp-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.sp-g{display:flex;flex-direction:column;gap:12px;padding:14px;border-radius:16px;background:var(--solid-2);border:1px solid var(--line)}
.sp-gt{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:650;color:var(--tx)}
.sp-gt svg{color:var(--mut)}
.sp-g .fld{margin:0}
.sp-g .inp{background:var(--solid)}
.sp-g p{margin:0}
.sp-ups{display:flex;flex-direction:column;gap:8px}
.sp-up{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,150px);align-items:center;gap:10px;padding:8px 10px;border-radius:12px;background:var(--solid);border:1px solid var(--line)}
.sp-up .inp{min-height:36px;font-size:13.5px}
.sp-up:not(:has(input[type=checkbox]:checked)) .inp{opacity:.55}
.sp-chips{display:flex;flex-wrap:wrap;gap:8px}
.sp-chip{position:relative;display:inline-flex;align-items:center;height:34px;padding:0 14px;border-radius:999px;border:1px solid var(--line-2);background:var(--solid);font-size:13px;font-weight:550;color:var(--mut);cursor:pointer;transition:all .2s ease}
.sp-chip input{position:absolute;opacity:0;pointer-events:none}
.sp-chip:has(input:checked){background:color-mix(in srgb,var(--pri) 12%,var(--solid));border-color:color-mix(in srgb,var(--pri) 40%,transparent);color:var(--pri)}
.sp-chip:has(input:checked) span::before{content:"✓ "}
.sp-chip:has(input:focus-visible){outline:2px solid var(--pri);outline-offset:2px}
.sp-secs{display:flex;flex-direction:column;gap:6px}
.sp-sec{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 10px;border-radius:12px;background:var(--solid);border:1px solid var(--line)}
.sp-sec .check{min-width:0}
.sp-n{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:650;background:var(--solid-3);color:var(--tx-2)}
.sp-sec:first-child [data-d="-1"],.sp-sec:last-child [data-d="1"]{opacity:.3;pointer-events:none}
.sp-syl{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:12px;background:var(--solid);border:1px solid var(--line)}
.sp-syl-h{display:flex;align-items:center;gap:8px}
.sp-foot{display:flex;align-items:center;gap:12px;margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}
.sp [hidden]{display:none!important}
.sp-foot[hidden],.sp-foot [hidden],.sp-pane[hidden],.sp [data-ppane][hidden]{display:none}
.sp-ban{width:100%;max-width:560px;aspect-ratio:2.6/1;object-fit:cover;border-radius:14px;display:block}
.sp-ban-0{display:flex;flex-direction:column;align-items:center;justify-content:center}
@media (max-width:759px){.sp-sum{padding:14px}.sp-s>.sp-tabs{padding:10px 12px 2px}.sp-f{padding:6px 12px 14px}.sp-g{padding:12px}.sp-up{grid-template-columns:1fr}}
@media (prefers-reduced-motion:reduce){.sp-pane{animation:none}.sp-chev{transition:none}}`;
const LINK_RE = /^(https:\/\/|#\/|store\.html#)[^\s"'<>\\]*$/;
const ERR = { page: 'Check the Description page settings (video parts, How it works, Ask us link, name on the page). If it says this again, run supabase_v130_series_heading.sql once.', date: 'The end must be after the start.', upgrades: 'Pick at most 4 plans that are still in the store.', features: 'Too many lines (20 at most).', series: 'This series no longer exists.', link: 'That link does not look right', image: 'The picture is too big. Try a smaller one.', video: 'The video link must start with https://', details: 'Too many lines in Other details (20 at most).', faq: 'Too many FAQs (12 at most).', material: 'Each study material needs a picture link starting with https:// (8 at most).' };

AX.mod({
  id: 'seriespage', title: 'Series page', short: 'Series page', icon: 'layers', group: 'Sales & billing', order: 23, perm: 'store',
  sub: 'Validity, upgrade plans, syllabus and banner of each test series page (new design).',
  // everything is in Test series now; this address stays for a team member who has Store but not Tests
  async render(ctx) {
    if (AX.can('content')) return location.replace('#/series');
    return draw(ctx, {});
  },
  async search(q) {
    const words = 'series page validity upgrade plan syllabus banner expiry ends starts'.split(' ');
    return q.length >= 3 && words.some(w => w.startsWith(q)) ? [{ g: 'Pages', title: 'Test series', sub: 'Dates, plans, page design, syllabus, banner', icon: 'layers', go: AX.can('content') ? '#/series' : '#/seriespage' }] : [];
  }
});
// o.sid: only this series, without the parts that Test series → Details has (dates, what it includes); o.banner: only the banner
async function draw(ctx, o) {
    ctx.head({ title: 'Series page' });
    AX.css('m-seriespage', SPCSS);
    AX.set(ctx.el, UI.skeleton(4));
    const [r, xr] = await Promise.all([AX.api.call('cbt_admin_series_meta', 'get'), AX.api.call('cbt_admin_series_extra', 'get')]);
    if (!ctx.alive()) return;
    const extraOk = !!(xr && xr.ok), extra = extraOk ? (xr.items || {}) : {};
    if (!r.ok) {
      AX.set(ctx.el, r.error === 'missing'
        ? h`<div class="card">${UI.empty({ tone: 'lock', icon: 'db', title: 'One-time setup needed', text: 'Run supabase_v64_series_page.sql once in Supabase → SQL Editor, then supabase_v35_admin_team.sql again. Until then the series pages show no dates, plans or syllabus.' })}</div>`
        : UI.errorBox(r));
      AX.act(ctx.el, { retry: () => ctx.reload() }); return;
    }
    const edit = can(), items = r.items || [], series = o.sid ? (r.series || []).filter(s => s.id === o.sid) : r.series || [];
    let promo;   // undefined = keep, '' = remove, data URL = new
    const promoNow = () => promo !== undefined ? promo : r.promo;
    const promoBox = () => promoNow()
      ? h`<img class="sp-ban" src="${promoNow()}" alt="">`
      : h`<div class="dropzone sp-ban sp-ban-0" data-act="pPick">${icon('image', 22)}<div class="b mt8">Choose banner</div><div class="xs">JPG / PNG · 1300 × 500 px</div></div>`;
    const dis = edit ? '' : raw('disabled');
    const needX = h`<div class="callout info">${icon('info')}<div class="sm">This part needs <b>supabase_v104_series_extra.sql</b>: run it once in Supabase → SQL Editor, then supabase_v35_admin_team.sql again.</div></div>`;
    const pane = (k, on, body) => h`<section class="sp-pane" data-pane="${k}" ${on ? '' : raw('hidden')}>${body}</section>`;
    const sCard = s => {
      const up = new Map((s.u || []).map(u => [u.item, u.label || ''])), e = extra[s.id] || {}, tests = s.tests || [];
      const P = e.p && typeof e.p === 'object' ? e.p : {}, offS = new Set(P.off || []), offT = new Set(P.tl || []),
        ord = (P.ord || []).filter(k => DSEC.some(d => d[0] === k)).concat(DSEC.map(d => d[0]).filter(k => !(P.ord || []).includes(k)));
      const H = P.hd && typeof P.hd === 'object' ? P.hd : {}, hf = HFONT.some(x => x[0] === H.f) ? H.f : 'serif', nm = bigName(s.title);
      const meta = [s.is_free ? 'Free' : 'Premium', s.active ? '' : 'hidden', s.e ? 'ends ' + AX.fmt.date(s.e) : 'no end date', (s.u || []).length ? (s.u || []).length + ' plan' + ((s.u || []).length > 1 ? 's' : '') : '', tests.length + ' test' + (tests.length === 1 ? '' : 's')].filter(Boolean).join(' · ');
      const TABS = [['basic', o.sid ? 'Upgrade plans' : 'Dates & plans'], ['desc', 'Description'], ['name', 'Name & font'], ['secs', 'Sections'], ['syl', 'Syllabus']];
      return h`<details class="card sp-s" data-sid="${s.id}"><summary class="sp-sum" ${o.sid ? raw('hidden') : ''}>
          <div class="grow"><b>${s.title}</b><div class="xs mut">${meta}</div></div><span class="sp-chev">${icon('chevD', 18)}</span></summary>
        <div class="sp-tabs" role="tablist" aria-label="Parts of this series page">${join(TABS, (t, i) => h`<button type="button" role="tab" class="${i ? '' : 'on'}" aria-selected="${i ? 'false' : 'true'}" data-act="spTab" data-k="${t[0]}">${t[1]}<i class="sp-dot" aria-hidden="true"></i></button>`)}</div>
        <form class="sp-f" data-form="${s.id}" autocomplete="off" novalidate>
          ${pane('basic', 1, h`${o.sid ? '' : h`
            <div class="sp-g"><div class="sp-gt">${icon('calendar', 16)} When it runs</div>
              <div class="grid g2">${UI.dtField({ name: 'starts_at', label: 'Starts on', value: s.s || null, clear: true })}${UI.dtField({ name: 'ends_at', label: 'Ends on', value: s.e || null, clear: true })}</div>
              <p class="xs mut">After the end date the series moves to Expired for students.</p></div>
            <div class="sp-g"><div class="sp-gt">${icon('list', 16)} This series includes</div>
              ${AX.f.textarea({ name: 'features', value: (s.f || []).join('\n'), rows: 4, placeholder: 'Full syllabus mock tests\nAll India rank after every test\nDetailed solutions', disabled: !edit, hint: 'One line each, 20 at most.' })}</div>`}
            <div class="sp-g"><div class="sp-gt">${icon('layers', 16)} Upgrade plans <span class="xs mut">· at most 4</span></div>
              <div class="sp-ups">${items.length ? join(items, it => h`<div class="sp-up">
                <label class="check"><input type="checkbox" data-up="${it.id}" ${up.has(it.id) ? raw('checked') : ''} ${dis}><span>${it.title} <span class="xs mut">₹${it.price}${it.active ? '' : ' · hidden'}</span></span></label>
                <input class="inp" data-lab="${it.id}" maxlength="40" placeholder="Name shown (e.g. Pro)" aria-label="Name shown for ${it.title}" value="${up.get(it.id) || ''}" ${dis}></div>`) : h`<span class="sm mut">No store items yet.</span>`}</div></div>`)}
          ${pane('desc', 0, extraOk ? h`
            <div class="sp-g"><div class="sp-gt">${icon('play', 16)} Orientation video</div>
              ${AX.f.input({ name: 'video', label: 'Video link', value: e.v || '', max: 300, inputmode: 'url', disabled: !edit, placeholder: 'https://youtu.be/…', hint: 'YouTube or any https link.' })}
              <div class="grid g2">${AX.f.input({ name: 'vt', label: 'Video title', value: P.vt || '', max: 80, disabled: !edit, placeholder: 'How this series works' })}${AX.f.input({ name: 'vl', label: 'Language (under the title)', value: P.vl || '', max: 30, disabled: !edit, placeholder: 'Hindi' })}</div>
              ${AX.f.textarea({ name: 'vp', label: 'Video parts', value: (P.vp || []).map(x => x.at + ' || ' + x.t).join('\n'), rows: 3, placeholder: '0:00 || Test day, step by step\n1:10 || How the rank works', disabled: !edit, hint: 'One per line: 0:00 || Part name. 12 at most; tapping one jumps there.' })}</div>
            <div class="sp-g"><div class="sp-gt">${icon('list', 16)} How it works</div>
              ${AX.f.textarea({ name: 'st', value: (P.st || []).map(x => [x.w, x.t, x.l].join(' || ')).join('\n'), rows: 3, placeholder: 'Every Sunday · 10 AM || Give the test || 45 questions, 60 minutes\nSame evening || Result and All India rank || See where you stand', disabled: !edit, hint: 'One step per line: When || Title || One line. 5 at most.' })}</div>
            <div class="sp-g"><div class="sp-gt">${icon('book', 16)} More details</div>
              ${AX.f.textarea({ name: 'details', label: 'Other details', value: (e.d || []).join('\n'), rows: 4, placeholder: 'Two sets of faculty will be provided.\nPDF notes of every class are uploaded in the app.', disabled: !edit, hint: 'One per line, shown as a numbered list. 20 at most.' })}
              ${AX.f.textarea({ name: 'material', label: 'Recommended study material', value: (e.m || []).map(x => [x.t, x.img, x.link].filter((v, i) => i < 2 || v).join(' || ')).join('\n'), rows: 3, placeholder: 'NEET Modules || https://…/modules.jpg || https://…/buy', disabled: !edit, hint: 'One per line: Title || picture link || open link (optional). 8 at most.' })}</div>
            <div class="sp-g"><div class="sp-gt">${icon('info', 16)} Questions</div>
              ${AX.f.textarea({ name: 'faq', label: 'FAQs', value: (e.q || []).map(x => x.q + ' || ' + x.a).join('\n'), rows: 4, placeholder: 'Can I re-attempt a test? || Yes, once more after the first attempt.', disabled: !edit, hint: 'One per line: Question || Answer. 12 at most.' })}
              ${AX.f.input({ name: 'ask', label: '"Still have a question? Ask us" link', value: P.ask || '', max: 300, inputmode: 'url', disabled: !edit, placeholder: 'https://wa.me/91…', hint: 'Empty = the student\'s Doubts page.' })}</div>` : needX)}
          ${pane('name', 0, extraOk ? (() => {
            if (!document.getElementById('spf-admin')) { const l = document.createElement('link'); l.id = 'spf-admin'; l.rel = 'stylesheet'; l.href = HFONT_URL; document.head.appendChild(l); }
            return h`<div class="sp-g"><div class="sp-gt">Font of the name <span class="xs mut">· tap one</span></div>
              <div class="hdf-g">${join(HFONT, x => h`<label class="hdf"><input type="radio" name="hdf" value="${x[0]}" ${x[0] === hf ? raw('checked') : ''} ${dis}><b style="font-family:'${x[1]}',Georgia,serif;font-weight:${x[2]}">${String(H.t || '').trim() || nm}</b><small>${x[3]}</small></label>`)}</div></div>
            <div class="sp-g"><div class="sp-gt">Words</div>
              <div class="grid g2">${AX.f.input({ name: 'hdt', label: 'Big name', value: H.t || '', max: 40, disabled: !edit, placeholder: nm, hint: 'Empty = from the series title.' })}${AX.f.input({ name: 'hds', label: 'Line under the name', value: H.s || '', max: 40, disabled: !edit, placeholder: 'Test series', hint: 'Empty = "Test series".' })}</div>
              ${AX.f.input({ name: 'hdk', label: 'Small line above the name (optional)', value: H.k || '', max: 40, disabled: !edit, placeholder: 'Aspiron Education' })}</div>
            <div class="sp-g"><div class="sp-gt">Look</div>
              <div class="grid g2">${AX.f.select({ name: 'hdz', label: 'Size', value: H.z || 'm', disabled: !edit, options: [{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }, { value: 'l', label: 'Large' }] })}${AX.f.select({ name: 'hdc', label: 'Colour', value: H.c || 'w', disabled: !edit, options: [{ value: 'w', label: 'White with a shine' }, { value: 'g', label: 'Theme accent (gold by default)' }] })}</div>
              <label class="check"><input type="checkbox" name="hdn" ${H.n === false ? '' : raw('checked')} ${dis}><span>Show papers, opened and tests under the name</span></label>
              <p class="xs mut">Colours follow each student's theme.</p></div>`; })() : needX)}
          ${pane('secs', 0, extraOk ? h`
            <div class="sp-g"><div class="sp-gt">Tiles on the Description tab</div>
              <div class="sp-chips">${join(DTILE, t => h`<label class="sp-chip"><input type="checkbox" data-tile="${t[0]}" ${offT.has(t[0]) ? '' : raw('checked')} ${dis}><span>${t[1]}</span></label>`)}</div>
              <p class="xs mut">Counts and files come from Tests and Resources.</p></div>
            <div class="sp-g"><div class="sp-gt">Sections: order and show</div>
              <div class="sp-secs" data-secs>${join(ord, (k, i) => { const d = DSEC.find(x => x[0] === k); return h`<div class="sp-sec" data-sec="${k}">
                <span class="sp-n">${i + 1}</span><label class="check grow"><input type="checkbox" data-show ${offS.has(k) ? '' : raw('checked')} ${dis}><span>${d[1]}</span></label>
                ${edit ? h`<button type="button" class="ibtn sm" data-act="secMv" data-d="-1" aria-label="Move up">${icon('chevU', 16)}</button><button type="button" class="ibtn sm" data-act="secMv" data-d="1" aria-label="Move down">${icon('chevD', 16)}</button>` : ''}</div>`; })}</div>
              <p class="xs mut">Empty sections never show.</p></div>` : needX)}
          ${pane('syl', 0, h`<div class="sp-g"><div class="sp-gt">${icon('book', 16)} Syllabus of each test</div><p class="xs mut">Students see it under "View syllabus". Each test saves on its own.</p>
            ${tests.length ? join(tests, (t, i) => h`<div class="sp-syl"><div class="sp-syl-h"><span class="sp-n">${i + 1}</span><b class="sm grow">${t.title}</b>${edit ? h`<button type="button" class="btn sm" data-act="tSave" data-tid="${t.id}">${icon('check', 14)} Save</button>` : ''}</div>
              <textarea class="inp" rows="2" data-syl="${t.id}" maxlength="1500" placeholder="e.g. Mole concept, Atomic structure" aria-label="Syllabus of ${t.title}" ${dis}>${t.syllabus || ''}</textarea></div>`) : h`<span class="sm mut">No tests in this series yet.</span>`}</div>`)}
          ${edit ? h`<div class="sp-foot"><span class="xs mut grow" data-fh></span>
            <button type="button" class="btn pri" data-act="sSave" data-sid="${s.id}">${icon('check', 16)} Save</button>
            ${extraOk ? h`<button type="button" class="btn pri" data-act="xSave" data-sid="${s.id}" hidden>${icon('check', 16)} Save</button>` : ''}</div>` : ''}
        </form></details>`;
    };
    AX.set(ctx.el, h`<div class="col gap16 sp">
      <div class="sp-top" ${o.sid || o.banner ? raw('hidden') : ''}><div class="sp-tabs sp-ptabs" role="tablist" aria-label="Series page">
        <button type="button" role="tab" class="on" aria-selected="true" data-act="spPage" data-k="series">${icon('layers', 16)} Test series <span class="sp-c">${series.length}</span></button>
        <button type="button" role="tab" aria-selected="false" data-act="spPage" data-k="banner">${icon('image', 16)} Tests tab banner</button></div>
        ${edit ? '' : UI.pill('View only')}</div>
      <section data-ppane="series" class="col gap12" ${o.banner ? raw('hidden') : ''}>
        <div class="callout info fold" ${o.sid ? raw('hidden') : ''}>${icon('info')}<div class="sm">Students see this in the <b>new design</b>. Open a series and use the tabs: <b>Dates & plans</b> (validity, what it includes, upgrade plans), <b>Description</b> (video, how it works, details, FAQs), <b>Name & font</b>, <b>Sections</b> (order of the Description tab) and <b>Syllabus</b>. Files are added in Tests → series → Resources.</div><i class="fold-ch"></i></div>
        ${series.length ? join(series, sCard) : h`<div class="card">${UI.empty({ icon: 'layers', title: 'No test series yet' })}</div>`}</section>
      <section data-ppane="banner" ${o.banner ? '' : raw('hidden')}>
        <div class="card"><div class="card-h">${icon('image')}<h3>Banner on the Tests tab</h3></div>
          <p class="sm mut">One banner on the Tests tab of every series page.</p>
          <div id="sp-prev" class="mt12">${promoBox()}</div>
          ${edit ? h`<div class="row wrap mt12" style="gap:8px"><button type="button" class="btn sm" data-act="pPick">${icon('image', 15)} Choose banner</button><button type="button" class="btn sm ghost" data-act="pRm">${icon('trash', 15)} Remove</button></div>` : ''}
          <form id="sp-pf" class="mt12" autocomplete="off" novalidate>${AX.f.input({ name: 'link', label: 'Link when tapped (optional)', value: r.promo_link || '', max: 300, inputmode: 'url', disabled: !edit, placeholder: 'https://… or store.html#x=<item id>' })}</form>
          ${edit ? h`<div class="row end mt12"><button type="button" class="btn pri" data-act="pSave">${icon('check', 16)} Save banner</button></div>` : ''}</div></section></div>`);
    if (series.length === 1) { const d = ctx.el.querySelector('details.sp-s'); if (d) d.open = true; }
    const FH = { basic: o.sid ? 'Series the student can move up to.' : 'Dates, includes and plans.', desc: 'Saves Description, Name & font and Sections together.', name: 'Saves Description, Name & font and Sections together.', secs: 'Saves Description, Name & font and Sections together.' };
    const showTab = (card, k) => {
      card.querySelectorAll('.sp-tabs [data-k]').forEach(b => { const on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
      card.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== k; });
      const ft = card.querySelector('.sp-foot'); if (!ft) return;
      ft.hidden = k === 'syl'; const ss = ft.querySelector('[data-act=sSave]'), xs = ft.querySelector('[data-act=xSave]');
      ss.hidden = k !== 'basic'; if (xs) xs.hidden = k === 'basic'; else if (k !== 'basic') ft.hidden = true;
      ft.querySelector('[data-fh]').textContent = FH[k] || '';
    };
    const KEYS_OF = { sSave: ['basic'], xSave: ['desc', 'name', 'secs'] };
    const clean = (card, keys) => keys.forEach(k => { const b = card.querySelector(`.sp-tabs [data-k="${k}"]`); if (b) b.classList.remove('dirty'); });
    // mark a tab when something in it changed and is not saved yet
    ctx.el.addEventListener('input', ev => { const p = ev.target.closest && ev.target.closest('[data-pane]'), c = p && p.closest('.sp-s'); if (c && p.dataset.pane !== 'syl') c.querySelector(`.sp-tabs [data-k="${p.dataset.pane}"]`).classList.add('dirty'); });
    ctx.el.addEventListener('change', ev => { const p = ev.target.closest && ev.target.closest('[data-pane]'), c = p && p.closest('.sp-s'); if (c && p.dataset.pane !== 'syl') c.querySelector(`.sp-tabs [data-k="${p.dataset.pane}"]`).classList.add('dirty'); });
    const nav = {
      spTab(btn) { showTab(btn.closest('.sp-s'), btn.dataset.k); },
      spPage(btn) { const k = btn.dataset.k;
        ctx.el.querySelectorAll('.sp-ptabs [data-k]').forEach(b => { const on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
        ctx.el.querySelectorAll('[data-ppane]').forEach(p => { p.hidden = p.dataset.ppane !== k; }); }
    };
    ctx.el.querySelectorAll('.sp-s').forEach(c => showTab(c, 'basic'));
    UI.wire(ctx.el);
    if (!edit) return AX.act(ctx.el, nav);
    AX.act(ctx.el, { ...nav,
      async pPick() { const f = await AX.u.pickFile('image/*'); if (!f) return;
        try { promo = await AX.u.poster(f, { w: 1300, h: 500, limit: 380000 }); AX.set(ctx.el.querySelector('#sp-prev'), promoBox()); } catch (e) { UI.toast('Could not use this image', { tone: 'bad' }); } },
      pRm() { promo = ''; AX.set(ctx.el.querySelector('#sp-prev'), promoBox()); },
      async pSave(btn) { const f = ctx.el.querySelector('#sp-pf'); AX.f.clearErrors(f); const link = String(AX.f.read(f).link || '').trim();
        if (link && !LINK_RE.test(link)) return AX.f.error(f, 'link', 'Link must start with https://, #/ or store.html#');
        const data = { link }; if (promo !== undefined) data.promo = promo;
        await UI.busy(btn, async () => { const x = await AX.api.call('cbt_admin_series_meta', 'save_promo', data);
          if (!x.ok) return x.error === 'link' ? AX.f.error(f, 'link', ERR.link) : UI.toast(ERR[x.error] || 'Could not save', { tone: 'bad' });
          r.promo = promoNow(); promo = undefined; UI.toast('Banner saved'); }); },
      async sSave(btn) { const sid = btn.dataset.sid, f = ctx.el.querySelector(`[data-form="${sid}"]`), d = AX.f.read(f);
        const ups = [...f.querySelectorAll('[data-up]')].filter(c => c.checked).map(c => ({ item: c.dataset.up, label: (f.querySelector(`[data-lab="${c.dataset.up}"]`).value || '').trim() }));
        if (ups.length > 4) return UI.toast('Pick at most 4 plans', { tone: 'bad' });
        if (d.starts_at && d.ends_at && d.ends_at <= d.starts_at) return UI.toast(ERR.date, { tone: 'bad' });
        const s0 = series.find(x => x.id === sid) || {}; if (o.sid) { d.starts_at = s0.s || null; d.ends_at = s0.e || null; }   // changed in Details: kept as they are
        const features = o.sid ? s0.f || [] : String(d.features || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 20);
        await UI.busy(btn, async () => { const x = await AX.api.call('cbt_admin_series_meta', 'save_series', { series_id: sid, starts_at: d.starts_at || null, ends_at: d.ends_at || null, features, upgrades: ups });
          if (!x.ok) return UI.toast(ERR[x.error] || 'Could not save', { tone: 'bad' });
          s0.u = ups; clean(btn.closest('.sp-s'), KEYS_OF[btn.dataset.act]); UI.toast('Saved. Students see it the next time they open the series.'); AX.emit('data:changed'); }); },
      async xSave(btn) { const sid = btn.dataset.sid, f = ctx.el.querySelector(`[data-form="${sid}"]`), d = AX.f.read(f);
        const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
        const video = String(d.video || '').trim();
        if (video && !/^https:\/\/[^\s"'<>\\]+$/.test(video)) return UI.toast(ERR.video, { tone: 'bad' });
        const details = lines(d.details).slice(0, 20);
        const faq = lines(d.faq).map(l => { const i = l.indexOf('||'); return i < 0 ? null : { q: l.slice(0, i).trim(), a: l.slice(i + 2).trim() }; }).filter(x => x && x.q && x.a);
        if (lines(d.faq).length && !faq.length) return UI.toast('Write each FAQ as: Question || Answer', { tone: 'bad' });
        if (faq.length > 12) return UI.toast(ERR.faq, { tone: 'bad' });
        const material = lines(d.material).map(l => { const p = l.split('||').map(x => x.trim()); return { t: p[0] || '', img: p[1] || '', link: p[2] || '' }; });
        if (material.length > 8 || material.some(m => !/^https:\/\//.test(m.img) || (m.link && !/^https:\/\//.test(m.link)))) return UI.toast(ERR.material, { tone: 'bad' });
        const vp = lines(d.vp).map(l => { const i = l.indexOf('||'); return i < 0 ? null : { at: l.slice(0, i).trim(), t: l.slice(i + 2).trim() }; });
        if (vp.length > 12 || vp.some(x => !x || !TIME_RE.test(x.at) || !x.t)) return UI.toast('Write each video part as: 0:00 || Part name (12 at most)', { tone: 'bad' });
        const st = lines(d.st).map(l => { const p = l.split('||').map(x => x.trim()); return p.length === 1 ? { w: '', t: p[0], l: '' } : { w: p[0] || '', t: p[1] || '', l: p[2] || '' }; });
        if (st.length > 5 || st.some(x => !x.t)) return UI.toast('Write each step as: When || Title || One line (5 at most)', { tone: 'bad' });
        const ask = String(d.ask || '').trim();
        if (ask && !/^https:\/\/[^\s"'<>\\]+$/.test(ask)) return UI.toast('The Ask us link must start with https://', { tone: 'bad' });
        const secs = [...f.querySelectorAll('[data-sec]')];
        const page = { vt: String(d.vt || '').trim(), vl: String(d.vl || '').trim(), vp, st, ask,
          ord: secs.map(r => r.dataset.sec), off: secs.filter(r => !r.querySelector('[data-show]').checked).map(r => r.dataset.sec),
          tl: [...f.querySelectorAll('[data-tile]')].filter(c => !c.checked).map(c => c.dataset.tile),
          hd: { f: HFONT.some(x => x[0] === d.hdf) ? d.hdf : 'serif', t: String(d.hdt || '').trim(), s: String(d.hds || '').trim(), k: String(d.hdk || '').trim(),
            z: ['s', 'm', 'l'].includes(d.hdz) ? d.hdz : 'm', c: d.hdc === 'g' ? 'g' : 'w', n: d.hdn !== false } };
        await UI.busy(btn, async () => { const x = await AX.api.call('cbt_admin_series_extra', 'save', { series_id: sid, video, details, faq, material, page });
          if (!x.ok) return UI.toast(ERR[x.error] || 'Could not save', { tone: 'bad' });
          extra[sid] = { v: video, d: details, q: faq, m: material, p: page };
          clean(btn.closest('.sp-s'), KEYS_OF[btn.dataset.act]); UI.toast('Saved. Students see it the next time they open the series.'); AX.emit('data:changed'); }); },
      secMv(btn) { const r = btn.closest('[data-sec]'), box = r && r.parentNode; if (!box) return;
        if (btn.dataset.d === '-1' && r.previousElementSibling) box.insertBefore(r, r.previousElementSibling);
        else if (btn.dataset.d === '1' && r.nextElementSibling) box.insertBefore(r.nextElementSibling, r); },
      async tSave(btn) { const tid = btn.dataset.tid, ta = ctx.el.querySelector(`[data-syl="${tid}"]`);
        await UI.busy(btn, async () => { const x = await AX.api.call('cbt_admin_series_meta', 'save_syllabus', { test_id: tid, syllabus: ta.value.trim() });
          if (!x.ok) return UI.err(x); if (AX.sylMap) AX.sylMap[tid] = ta.value.trim(); UI.toast('Syllabus saved'); }); }
    });
  }
AX.seriesPage = draw;
})();
