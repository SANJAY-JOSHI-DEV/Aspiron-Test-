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
const HCSS = `.hdf-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.hdf{position:relative;display:flex;flex-direction:column;gap:6px;padding:14px 12px 10px;border-radius:14px;background:linear-gradient(165deg,#2b2d32,#111215);color:#fff;cursor:pointer;outline:2px solid transparent;transition:outline-color .2s}
.hdf input{position:absolute;opacity:0;pointer-events:none}.hdf:has(input:checked){outline-color:var(--pri,#3f72b8)}.hdf:has(input:disabled){cursor:default}
.hdf b{font-size:24px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}.hdf small{font-size:11px;opacity:.7;text-align:center}`;
const LINK_RE = /^(https:\/\/|#\/|store\.html#)[^\s"'<>\\]*$/;
const ERR = { page: 'Check the Description page settings (video parts, How it works, Ask us link, name on the page). If it says this again, run supabase_v130_series_heading.sql once.', date: 'The end must be after the start.', upgrades: 'Pick at most 4 plans that are still in the store.', features: 'Too many lines (20 at most).', series: 'This series no longer exists.', link: 'That link does not look right', image: 'The picture is too big. Try a smaller one.', video: 'The video link must start with https://', details: 'Too many lines in Other details (20 at most).', faq: 'Too many FAQs (12 at most).', material: 'Each study material needs a picture link starting with https:// (8 at most).' };

AX.mod({
  id: 'seriespage', title: 'Series page', short: 'Series page', icon: 'layers', group: 'Sales & billing', order: 23, perm: 'store',
  sub: 'Validity, upgrade plans, syllabus and banner of each test series page (new design).',
  async render(ctx) {
    ctx.head({ title: 'Series page', sub: 'What students see when they open a test series in the new design: when it starts and ends, what it includes, the plans they can upgrade to, a syllabus for each test, and a banner on the Tests tab.' });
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
    const edit = can(), items = r.items || [];
    let promo;   // undefined = keep, '' = remove, data URL = new
    const promoNow = () => promo !== undefined ? promo : r.promo;
    const promoBox = () => promoNow()
      ? h`<img src="${promoNow()}" alt="" style="width:100%;max-width:520px;aspect-ratio:2.6/1;object-fit:cover;border-radius:14px;display:block">`
      : h`<div class="dropzone" data-act="pPick" style="max-width:520px">${icon('image', 22)}<div class="b mt8">Choose banner</div><div class="xs">JPG / PNG · 1300 × 500 px</div></div>`;
    const sCard = s => {
      const up = new Map((s.u || []).map(u => [u.item, u.label || '']));
      return h`<details class="card" data-sid="${s.id}"><summary class="row" style="cursor:pointer;gap:10px;list-style:none">
          <div class="grow"><b>${s.title}</b><div class="xs mut">${[s.is_free ? 'Free' : 'Premium', s.active ? '' : 'hidden', s.e ? 'ends ' + AX.fmt.date(s.e) : 'no end date', (s.u || []).length ? (s.u || []).length + ' plan(s)' : ''].filter(Boolean).join(' · ')}</div></div>${icon('chevR', 18)}</summary>
        <form class="col gap16 mt12" data-form="${s.id}" autocomplete="off" novalidate>
          <div class="grid g2">${UI.dtField({ name: 'starts_at', label: 'Starts on', value: s.s || null, clear: true })}${UI.dtField({ name: 'ends_at', label: 'Ends on (moves to Expired after this)', value: s.e || null, clear: true })}</div>
          ${AX.f.textarea({ name: 'features', label: 'This series includes (one per line)', value: (s.f || []).join('\n'), rows: 5, placeholder: 'Full syllabus mock tests\nAll India rank after every test\nDetailed solutions', disabled: !edit })}
          <div class="fld"><label>Upgrade plans (store items the student can move up to, at most 4)</label>
            <div class="col gap8">${items.length ? join(items, it => h`<div class="row wrap" style="gap:10px">
              <label class="check" style="flex:1 1 200px"><input type="checkbox" data-up="${it.id}" ${up.has(it.id) ? raw('checked') : ''} ${edit ? '' : raw('disabled')}><span>${it.title} <span class="xs mut">₹${it.price}${it.active ? '' : ' · hidden'}</span></span></label>
              <input class="inp" style="flex:1 1 160px" data-lab="${it.id}" maxlength="40" placeholder="Name shown (e.g. Pro)" value="${up.get(it.id) || ''}" ${edit ? '' : raw('disabled')}></div>`) : h`<span class="sm mut">No store items yet.</span>`}</div></div>
          ${edit ? h`<div class="row end"><button type="button" class="btn pri" data-act="sSave" data-sid="${s.id}">${icon('check', 16)} Save series</button></div>` : ''}
          ${extraOk ? (() => { const e = extra[s.id] || {};
            return h`<div class="col gap12"><div class="section-t">More on the Description tab</div>
            ${AX.f.input({ name: 'video', label: 'Orientation video link (YouTube or any https link)', value: e.v || '', max: 300, inputmode: 'url', disabled: !edit, placeholder: 'https://youtu.be/…' })}
            ${AX.f.textarea({ name: 'details', label: 'Other details (one per line, shown as a numbered list, 20 at most)', value: (e.d || []).join('\n'), rows: 5, placeholder: 'Two sets of faculty will be provided.\nPDF notes of every class are uploaded in the app.', disabled: !edit })}
            ${AX.f.textarea({ name: 'faq', label: 'FAQs (one per line: Question || Answer, 12 at most)', value: (e.q || []).map(x => x.q + ' || ' + x.a).join('\n'), rows: 5, placeholder: 'Can I re-attempt a test? || Yes, once more after the first attempt.', disabled: !edit })}
            ${AX.f.textarea({ name: 'material', label: 'Recommended study material (one per line: Title || picture link || open link (optional), 8 at most)', value: (e.m || []).map(x => [x.t, x.img, x.link].filter((v, i) => i < 2 || v).join(' || ')).join('\n'), rows: 4, placeholder: 'NEET Modules || https://…/modules.jpg || https://…/buy', disabled: !edit })}
            ${(() => { const P = e.p && typeof e.p === 'object' ? e.p : {}, offS = new Set(P.off || []), offT = new Set(P.tl || []),
                ord = (P.ord || []).filter(k => DSEC.some(d => d[0] === k)).concat(DSEC.map(d => d[0]).filter(k => !(P.ord || []).includes(k)));
              const H = P.hd && typeof P.hd === 'object' ? P.hd : {}, hf = HFONT.some(x => x[0] === H.f) ? H.f : 'serif', nm = bigName(s.title);
              if (!document.getElementById('spf-admin')) { const l = document.createElement('link'); l.id = 'spf-admin'; l.rel = 'stylesheet'; l.href = HFONT_URL; document.head.appendChild(l); }
              return h`<div class="section-t">Name on the series page (v130)</div><style>${raw(HCSS)}</style>
            <div class="fld"><label>Font of the name (tap one)</label><div class="hdf-g">${join(HFONT, x => h`<label class="hdf"><input type="radio" name="hdf" value="${x[0]}" ${x[0] === hf ? raw('checked') : ''} ${edit ? '' : raw('disabled')}><b style="font-family:'${x[1]}',Georgia,serif;font-weight:${x[2]}">${String(H.t || '').trim() || nm}</b><small>${x[3]}</small></label>`)}</div></div>
            <div class="grid g2">${AX.f.input({ name: 'hdt', label: 'Big name (empty = from the series title)', value: H.t || '', max: 40, disabled: !edit, placeholder: nm })}${AX.f.input({ name: 'hds', label: 'Line under the name (empty = "Test series")', value: H.s || '', max: 40, disabled: !edit, placeholder: 'Test series' })}</div>
            <div class="grid g2">${AX.f.input({ name: 'hdk', label: 'Small line above the name (optional)', value: H.k || '', max: 40, disabled: !edit, placeholder: 'Aspiron Education' })}${AX.f.select({ name: 'hdz', label: 'Size of the name', value: H.z || 'm', disabled: !edit, options: [{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }, { value: 'l', label: 'Large' }] })}</div>
            <div class="grid g2">${AX.f.select({ name: 'hdc', label: 'Colour of the name', value: H.c || 'w', disabled: !edit, options: [{ value: 'w', label: 'White with a shine' }, { value: 'g', label: 'Theme accent (gold in the default theme)' }] })}<div class="fld"><label>Numbers row</label><label class="check"><input type="checkbox" name="hdn" ${H.n === false ? '' : raw('checked')} ${edit ? '' : raw('disabled')}><span>Show papers, opened and tests under the name</span></label></div></div>
            <p class="xs mut">Colours follow each student's theme. Students see the change the next time they open the series.</p>
            <div class="section-t">Description page (v129)</div>
            <div class="grid g2">${AX.f.input({ name: 'vt', label: 'Video title', value: P.vt || '', max: 80, disabled: !edit, placeholder: 'How this series works' })}${AX.f.input({ name: 'vl', label: 'Video language (shown under the title)', value: P.vl || '', max: 30, disabled: !edit, placeholder: 'Hindi' })}</div>
            ${AX.f.textarea({ name: 'vp', label: 'Video parts (one per line: 0:00 || Part name, 12 at most; tapping one jumps there)', value: (P.vp || []).map(x => x.at + ' || ' + x.t).join('\n'), rows: 3, placeholder: '0:00 || Test day, step by step\n1:10 || How the rank works', disabled: !edit })}
            ${AX.f.textarea({ name: 'st', label: 'How it works (one per line: When || Title || One line, 5 at most)', value: (P.st || []).map(x => [x.w, x.t, x.l].join(' || ')).join('\n'), rows: 4, placeholder: 'Every Sunday · 10 AM || Give the test || 45 questions, 60 minutes\nSame evening || Result and All India rank || See where you stand', disabled: !edit })}
            ${AX.f.input({ name: 'ask', label: '"Still have a question? Ask us" link (empty = the student\'s Doubts page)', value: P.ask || '', max: 300, inputmode: 'url', disabled: !edit, placeholder: 'https://wa.me/91…' })}
            <div class="fld"><label>Tiles shown (counts and files come from Tests and Resources)</label><div class="row wrap" style="gap:14px">${join(DTILE, t => h`<label class="check"><input type="checkbox" data-tile="${t[0]}" ${offT.has(t[0]) ? '' : raw('checked')} ${edit ? '' : raw('disabled')}><span>${t[1]}</span></label>`)}</div></div>
            <div class="fld"><label>Sections: order and show (empty sections never show)</label><div class="col gap8" data-secs>${join(ord, k => { const d = DSEC.find(x => x[0] === k); return h`<div class="row" data-sec="${k}" style="gap:8px;padding:8px 10px;border-radius:10px;background:var(--surface2,#f4f5f8)">
              <label class="check grow"><input type="checkbox" data-show ${offS.has(k) ? '' : raw('checked')} ${edit ? '' : raw('disabled')}><span>${d[1]}</span></label>
              ${edit ? h`<button type="button" class="btn sm ghost" data-act="secMv" data-d="-1" aria-label="Move up">${icon('chevU', 15)}</button><button type="button" class="btn sm ghost" data-act="secMv" data-d="1" aria-label="Move down">${icon('chevD', 15)}</button>` : ''}</div>`; })}</div></div>`; })()}
            ${edit ? h`<div class="row end"><button type="button" class="btn pri" data-act="xSave" data-sid="${s.id}">${icon('check', 16)} Save page details</button></div>` : ''}</div>`; })()
            : h`<div class="callout info">${icon('info')}<div class="sm">Video, other details, FAQs and study material need <b>supabase_v104_series_extra.sql</b>: run it once in Supabase → SQL Editor, then supabase_v35_admin_team.sql again.</div></div>`}
          <div class="fld"><label>Syllabus of each test (shown under "View syllabus")</label>
            <div class="col gap12">${(s.tests || []).length ? join(s.tests, t => h`<div class="col gap8"><b class="sm">${t.title}</b>
              <textarea class="inp" rows="2" data-syl="${t.id}" maxlength="1500" placeholder="e.g. Mole concept, Atomic structure" ${edit ? '' : raw('disabled')}>${t.syllabus || ''}</textarea>
              ${edit ? h`<div class="row end"><button type="button" class="btn sm" data-act="tSave" data-tid="${t.id}">${icon('check', 14)} Save syllabus</button></div>` : ''}</div>`) : h`<span class="sm mut">No tests in this series yet.</span>`}</div></div>
        </form></details>`;
    };
    AX.set(ctx.el, h`<div class="col gap16">
      <div class="callout info">${icon('info')}<div class="sm">Students see this in the <b>new design</b> (beta): My Test Series shows the dates, and the series page has <b>Description</b> (plans, what it includes), <b>Resources</b> (the files you upload in Tests → series), <b>Tests</b> and <b>Reviews</b>. Test groups on the Tests tab are the series' folders.</div></div>
      <div class="card"><div class="card-h">${icon('image')}<h3>Banner on the Tests tab</h3><span class="grow"></span>${edit ? '' : UI.pill('View only')}</div>
        <div id="sp-prev">${promoBox()}</div>
        ${edit ? h`<div class="row wrap mt12" style="gap:8px"><button type="button" class="btn sm" data-act="pPick">${icon('image', 15)} Choose banner</button><button type="button" class="btn sm ghost" data-act="pRm">${icon('trash', 15)} Remove</button></div>` : ''}
        <form id="sp-pf" class="mt12" autocomplete="off" novalidate>${AX.f.input({ name: 'link', label: 'Link when tapped (optional)', value: r.promo_link || '', max: 300, inputmode: 'url', disabled: !edit, placeholder: 'https://… or store.html#x=<item id>' })}</form>
        ${edit ? h`<div class="row end mt12"><button type="button" class="btn pri" data-act="pSave">${icon('check', 16)} Save banner</button></div>` : ''}</div>
      <div class="section-t">Test series</div>
      ${(r.series || []).length ? join(r.series, sCard) : h`<div class="card">${UI.empty({ icon: 'layers', title: 'No test series yet' })}</div>`}</div>`);
    UI.wire(ctx.el);
    if (!edit) return;
    AX.act(ctx.el, {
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
        const features = String(d.features || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 20);
        await UI.busy(btn, async () => { const x = await AX.api.call('cbt_admin_series_meta', 'save_series', { series_id: sid, starts_at: d.starts_at || null, ends_at: d.ends_at || null, features, upgrades: ups });
          if (!x.ok) return UI.toast(ERR[x.error] || 'Could not save', { tone: 'bad' });
          UI.toast('Saved. Students see it the next time they open the series.'); AX.emit('data:changed'); }); },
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
          UI.toast('Saved. Students see it the next time they open the series.'); AX.emit('data:changed'); }); },
      secMv(btn) { const r = btn.closest('[data-sec]'), box = r && r.parentNode; if (!box) return;
        if (btn.dataset.d === '-1' && r.previousElementSibling) box.insertBefore(r, r.previousElementSibling);
        else if (btn.dataset.d === '1' && r.nextElementSibling) box.insertBefore(r.nextElementSibling, r); },
      async tSave(btn) { const tid = btn.dataset.tid, ta = ctx.el.querySelector(`[data-syl="${tid}"]`);
        await UI.busy(btn, async () => { const x = await AX.api.call('cbt_admin_series_meta', 'save_syllabus', { test_id: tid, syllabus: ta.value.trim() });
          if (!x.ok) return UI.err(x); UI.toast('Syllabus saved'); }); }
    });
  },
  async search(q) {
    const words = 'series page validity upgrade plan syllabus banner expiry ends starts'.split(' ');
    return q.length >= 3 && words.some(w => w.startsWith(q)) ? [{ g: 'Pages', title: 'Series page', sub: 'Validity, plans, syllabus, banner', icon: 'layers', go: '#/seriespage' }] : [];
  }
});
AX.actions.push({ label: 'Series page: validity, plans, syllabus', icon: 'layers', perm: ['store'], run() { AX.go('seriespage'); } });
})();
