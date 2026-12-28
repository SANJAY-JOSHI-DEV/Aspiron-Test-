// Admin → Series page → Description page (cx/m-seriespage.js, supabase_v129_description_page.sql): the SQL function keeps,
// cleans and refuses the new settings, an older admin page that does not send them keeps them, and the real admin page
// saves the video title and parts, How it works, the tiles and the order / hidden sections. Chromium at phone size,
// every Supabase call answered by the throw-away test database (tests/db/build.sh). Run by hand:
//   PGDATABASE=e2e node tests/e2e/description_admin.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8779, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const db = new Client();   // PGHOST / PGUSER / PGDATABASE … of the throw-away test database (tests/db/build.sh)
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') { // test only: drop the admin key gate
    const s = body.toString(), a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a);
    body = Buffer.from(s.slice(0, a) + s.slice(b + 9));
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});

const calls = [];
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => body[k] === null || body[k] === undefined ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  calls.push(fn);
  try {
    const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) });
  } catch (e) {
    if (!/does not exist/.test(e.message)) console.log('SQL ERROR in', fn, ':', e.message);
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) });
  }
}

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"9.9.9.8","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions; delete from cbt_private.admin_users`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  const SER = '11111111-1111-1111-1111-111111111111';
  await q(`delete from cbt_private.series_extra where series_id = $1`, [SER]);
  // ---- the SQL function ----
  const TOK = (await q(`select public.cbt_admin_login('', 'OwnerPass2026x', 'e2e') as r`))[0].r.token;
  const adm = (a, d) => q(`select public.cbt_admin_series_extra($1, $2, $3::jsonb) as r`, [TOK, a, JSON.stringify(d || {})]).then(r => r[0].r);
  const base = { series_id: SER, video: 'https://youtu.be/dQw4w9WgXcQ', details: [], faq: [], material: [] };
  ok((await q(`select public.cbt_admin_series_extra('wrong', 'save', '{}'::jsonb) as r`))[0].r.ok !== true, 'sql 1 a wrong password is refused');
  let r = await adm('save', Object.assign({}, base, { page: { vt: 'How <it> works', vl: 'Hindi', vp: [{ at: '1:10', t: 'Rank' }], st: [{ w: 'Sunday', t: 'Give the test', l: '45 Qs' }], ask: '', ord: ['faq', 'val', 'faq'], off: ['books'], tl: ['keys'] } }));
  ok(r.ok === true, 'sql 2 good Description page settings are saved');
  let pg = (await q(`select page from cbt_private.series_extra where series_id = $1`, [SER]))[0].page;
  ok(pg.vt === 'How it works' && JSON.stringify(pg.ord) === '["faq","val"]' && pg.vp[0].at === '1:10' && pg.tl[0] === 'keys', 'sql 3 they are cleaned: < > removed, repeated sections dropped');
  for (const [bad, tag] of [[{ vp: [{ at: 'soon', t: 'x' }] }, 'a part time that is not m:ss'], [{ ord: ['evil'] }, 'an unknown section'], [{ ask: 'javascript:alert(1)' }, 'an Ask us link that is not https'], [{ st: [1, 2, 3, 4, 5, 6] }, 'more than 5 steps'], [{ tl: ['all'] }, 'an unknown tile']])
    ok((await adm('save', Object.assign({}, base, { page: bad }))).error === 'page', 'sql 4 refused: ' + tag);
  r = await adm('save', base);   // an older admin page that does not send 'page'
  pg = (await q(`select page from cbt_private.series_extra where series_id = $1`, [SER]))[0].page;
  ok(r.ok === true && pg.vt === 'How it works', 'sql 5 a save without page keeps the saved page settings');
  const st = (await q(`select public.cbt_series_extra() as r`))[0].r.series[SER];
  ok(st && st.p && st.p.vt === 'How it works', 'sql 6 students read the page settings (p)');
  // ---- the admin page ----
  await new Promise(res => server.listen(PORT, '127.0.0.1', res));
  const br = await chromium.launch(), errs = [];
  try {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); await ctx.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} });
    const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message));
    await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), rt => rt.abort()); await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
    await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/series/' + SER + '/page'); await page.waitForTimeout(2500);
    const card = page.locator(`details[data-sid="${SER}"]`); await page.waitForTimeout(400);
    const f = card.locator(`form[data-form="${SER}"]`), tab = k => card.locator(`.sp-tabs [data-k="${k}"]`).click();
    ok(await f.locator('[data-pane=basic]').isVisible() && !(await f.locator('[data-pane=desc]').isVisible()), 'admin 0 a series opens on Upgrade plans, the other parts are in tabs');
    await tab('desc');
    ok(await f.locator('[name=vt]').inputValue() === 'How it works', 'admin 1 the saved video title is filled in');
    await f.locator('[name=vt]').fill('Watch this first'); await f.locator('[name=vl]').fill('Hinglish');
    await f.locator('[name=vp]').fill('0:00 || Start\n2:05 || Solutions');
    await f.locator('[name=st]').fill('Every Sunday || Give the test || 45 questions\nSame evening || Result');
    ok(await card.locator('.sp-tabs [data-k=desc]').evaluate(b => b.classList.contains('dirty')), 'admin 0b a changed tab is marked until it is saved');
    await tab('secs'); await f.locator('.sp-chip:has([data-tile=schedule])').click();
    ok(!(await f.locator('[data-tile=schedule]').isChecked()), 'admin 0c tapping a tile chip turns it off');
    await f.locator('[data-sec=about] [data-show]').uncheck();
    const order = () => f.locator('[data-sec]').evaluateAll(L => L.map(e => e.dataset.sec));
    const before = await order(); await f.locator('[data-sec=val] [data-act=secMv][data-d="1"]').click();
    const after = await order(); ok(after.indexOf('val') === before.indexOf('val') + 1, 'admin 2 the down arrow moves a section down');
    await f.locator('[data-act=xSave]').click(); await page.waitForTimeout(1200);
    pg = (await q(`select page from cbt_private.series_extra where series_id = $1`, [SER]))[0].page;
    ok(pg.vt === 'Watch this first' && pg.vl === 'Hinglish' && pg.vp.length === 2 && pg.vp[1].at === '2:05', 'admin 3 video title, language and parts are saved');
    ok(pg.st.length === 2 && pg.st[0].w === 'Every Sunday' && pg.st[1].t === 'Result', 'admin 4 How it works steps are saved');
    ok(pg.tl.includes('schedule') && pg.off.includes('about') && JSON.stringify(pg.ord) === JSON.stringify(after), 'admin 5 hidden tile, hidden section and the new order are saved');
    ok(!(await card.locator('.sp-tabs .dirty').count()), 'admin 5b after saving no tab is marked as changed');
    await tab('desc');
    await f.locator('[name=vp]').fill('soon || Start'); await f.locator('[data-act=xSave]').click(); await page.waitForTimeout(800);
    pg = (await q(`select page from cbt_private.series_extra where series_id = $1`, [SER]))[0].page;
    ok(pg.vp.length === 2, 'admin 6 a part without a time is refused (nothing saved)');
    // v130: the name on the series page
    await f.locator('[name=vp]').fill('0:00 || Start\n2:05 || Solutions');
    await tab('name'); await f.locator('label.hdf:has(input[value=cinzel])').click(); await f.locator('[name=hdt]').fill('Bio <Major>'); await f.locator('[name=hdk]').fill('Aspiron Education');
    await f.locator('[name=hdz]').selectOption('l'); await f.locator('[name=hdc]').selectOption('g'); await f.locator('[name=hdn]').uncheck();
    if (process.env.SHOTS) await f.locator('.hdf-g').screenshot({ path: process.env.SHOTS + '/admin-fonts.png' });
    await f.locator('[data-act=xSave]').click(); await page.waitForTimeout(1200);
    pg = (await q(`select page from cbt_private.series_extra where series_id = $1`, [SER]))[0].page;
    ok(pg.hd && pg.hd.f === 'cinzel' && pg.hd.t === 'Bio Major' && pg.hd.k === 'Aspiron Education' && pg.hd.z === 'l' && pg.hd.c === 'g' && pg.hd.n === false, 'admin 7 the name settings are saved (font, words cleaned, size, colour, numbers off)');
    ok(await f.locator('.hdf b').first().evaluate(e => getComputedStyle(e).fontFamily.includes('Instrument Serif')) && await f.locator('.hdf').count() === 7, 'admin 8 seven font cards, each shows the name in its own font');
    // Dates & plans tab: what it includes + an upgrade plan, saved with its own Save
    const FEAT = JSON.stringify(((await q(`select features from cbt_private.series_meta where series_id = $1`, [SER]))[0] || { features: [] }).features);
    await tab('basic'); ok(await f.locator('[data-act=sSave]').isVisible() && !(await f.locator('[data-act=xSave]').isVisible()), 'admin 9 Dates & plans shows its own Save');
    // what it includes is written in Test series -> Details (28 Dec): that tab saves the plans and must keep these lines
    ok(!(await f.locator('[name=features]').count()), 'admin 9b no second place for what it includes');
    const it0 = f.locator('.sp-up').first(); await it0.locator('input[type=checkbox]').check(); await it0.locator('[data-lab]').fill('Pro');
    await f.locator('[data-act=sSave]').click(); await page.waitForTimeout(1200);
    const sm = (await q(`select features, upgrades from cbt_private.series_meta where series_id = $1`, [SER]))[0] || {};
    ok(JSON.stringify(sm.features) === FEAT && (sm.upgrades || []).some(u => u.label === 'Pro'), 'admin 10 the upgrade plan is saved, the includes stay ' + JSON.stringify(sm));
    // Syllabus tab: one test saves on its own, no footer Save there
    await tab('syl'); ok(!(await f.locator('.sp-foot').isVisible()), 'admin 11 Syllabus has a Save on each test, not at the bottom');
    const syl = f.locator('[data-syl]').first(), tid = await syl.getAttribute('data-syl');
    await syl.fill('Mole concept, Atomic structure'); await f.locator(`[data-act=tSave][data-tid="${tid}"]`).click(); await page.waitForTimeout(1000);
    ok(((await q(`select syllabus from cbt_private.test_meta where test_id = $1`, [tid]))[0] || {}).syllabus === 'Mole concept, Atomic structure', 'admin 12 the syllabus of a test is saved');
    // Tests tab banner: its own page tab, the link is checked and saved
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/series/banner'); await page.waitForSelector('#sp-pf'); ok(await page.isVisible('#sp-pf') && !(await card.isVisible()), 'admin 13 the banner has its own tab');
    await page.fill('#sp-pf [name=link]', 'javascript:alert(1)'); await page.click('[data-act=pSave]'); await page.waitForTimeout(500);
    ok(/must start/.test(await page.textContent('#sp-pf [data-err=link]')), 'admin 14 a bad banner link is refused on the page');
    await page.fill('#sp-pf [name=link]', 'https://example.com/x'); await page.click('[data-act=pSave]'); await page.waitForTimeout(1000);
    ok((await q(`select public.cbt_series_meta() as r`))[0].r.promo_link === 'https://example.com/x', 'admin 15 the banner link is saved and students read it');
    for (const [bad, tag] of [[{ hd: { f: 'comic' } }, 'an unknown font'], [{ hd: { z: 'xl' } }, 'an unknown size'], [{ hd: { n: 'yes' } }, 'numbers that is not true/false'], [{ hd: 'x' }, 'hd that is not an object']])
      ok((await adm('save', Object.assign({}, base, { page: bad }))).error === 'page', 'sql 7 refused: ' + tag);
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } finally { await br.close(); server.close(); await db.end(); }
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
