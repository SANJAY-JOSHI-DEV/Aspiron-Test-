// 28 Dec: Admin -> Test series (cx/m-series.js): one page makes a series, its store card, photo and schedule, turns the app and the
// store on, and every old place leads to it; the store page shows the same schedule (supabase_v150_series_schedule.sql).
// Run by hand: PGDATABASE=e2e node tests/e2e/series_hub.js (needs a fresh tests/db/build.sh database). SHOTS=dir for screenshots.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8789, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const SHOTS = process.env.SHOTS || '', FC = process.env.FCACHE || '';
const db = new Client(), q = async (sql, a) => (await db.query(sql, a)).rows;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') {   // test only: drop the admin key gate script
    let s = body.toString(); const a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a); s = s.slice(0, a) + s.slice(b + 9);
    body = Buffer.from(s.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''));
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});
const calls = [];
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  calls.push(fn);
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k)), vals = keys.map(k => body[k] == null ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try { const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) }); }
  catch (e) { if (!/does not exist/.test(e.message)) console.log('SQL ERROR', fn, e.message); return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) }); }
}

const wait = ms => new Promise(r => setTimeout(r, ms));
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'), N = 'HUB <b>JEE</b> SERIES', ADM = BASE + 'cp-dt764twzf54s5m.html';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
(async () => {
  await db.connect(); await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.8"}', false)`);
  await q(`delete from cbt_private.settings where key = 'admin_gate'`); await q(`delete from cbt_private.rate_hits`);
  const clean = async () => { await q(`delete from public.cbt_store_items where title like 'HUB %'`); await q(`delete from cbt_private.series where title like 'HUB %'`); }; await clean();
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), errs = [];
  const ctx = async w => { const c = await br.newContext({ viewport: { width: w, height: w < 700 ? 844 : 1000 }, isMobile: w < 700, hasTouch: w < 700, deviceScaleFactor: +process.env.DPR || 1 });
    await c.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await c.route(SUPA + '/rest/v1/rpc/**', rpcRoute); const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(e.message)); return p; };
  const shot = async (p, n, full) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await wait(500); await p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: !!full }); } };
  const pick = async (p, sel, f) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click(sel)]); await fc.setFiles(f); };
  const ser = async () => (await q(`select * from cbt_private.series where title like 'HUB %'`))[0], item = async () => (await q(`select * from public.cbt_store_items where title like 'HUB %'`))[0];
  let p;
  try {
    p = await ctx(1280); await p.goto(ADM); await p.waitForSelector('#lg-p'); await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#ax-page');
    await p.evaluate(() => { location.hash = '#/series'; }); await p.waitForSelector('.sr-row'); await wait(800); await shot(p, 'h1-list');
    await wait(800); ok(await p.$$eval('a[href="#/series"]', a => a.some(x => /Test studio/.test(x.textContent + x.getAttribute('aria-label') + x.title))) && !(await p.$('a[href="#/seriespage"]')), '1 menu: Test studio is there once, the old Series page is not');
    await p.click('#ax-ph a[href="#/series/new"]'); await p.waitForSelector('#sf');
    await p.click('[data-act=save]'); ok(/enter a name/.test(await p.innerText('#sf')), '2 no name: says so');
    await p.fill('#sf [name=title]', N); await p.fill('#sf [name=description]', 'Full syllabus tests for JEE'); await p.fill('#sf [name=price]', '799'); await p.fill('#sf [name=mrp]', '1999'); await p.click('#sf [data-v=jee]');
    await p.fill('#sf [name=section]', 'Full syllabus'); await p.fill('#sf [name=badge]', 'New'); await p.fill('#sf [name=features]', '20 tests\nRank');
    await pick(p, '[data-act=phUp]', { name: 'a.png', mimeType: 'image/png', buffer: PNG }); await p.waitForSelector('#sr-ph img');
    await p.click('[data-act=scLink]'); await p.fill('#sr-u', 'https://example.com/x'); await p.click('[data-act=scAdd]'); ok((await p.innerText('#sr-e')).length > 5, '3 schedule: a link that is not Google Drive is refused');
    await p.fill('#sr-u', 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing'); await p.click('[data-act=scAdd]'); await p.waitForSelector('#sr-sch .well'); await shot(p, 'h2-new', true);
    await p.click('[data-act=save]'); await p.waitForSelector('#sr-live .sr-lv'); await wait(1200);
    let s = await ser(), it = await item(), fl = await q(`select * from cbt_private.series_files where series_id = $1`, [s.id]);
    ok(s.active === false && s.is_free === false && s.price_label === '₹799' && it.active === false && it.price === 799 && it.mrp === 1999 && it.course === 'jee' && it.section === 'Full syllabus' && it.badge === 'New' && it.series_id === s.id && it.features.length === 2, '4 created once: the series and its store card, both hidden, everything saved');
    ok(/^data:image/.test(s.cover || '') && it.image === s.cover, '5 the photo is on both'); ok(fl.length === 1 && fl[0].kind === 'schedule' && /drive\.google\.com/.test(fl[0].url), '6 the Drive schedule is in the series');
    ok(!(await q(`select public.cbt_store_schedules() r`))[0].r.items.some(x => x.id === it.id), '7 hidden on the store: its schedule is not sent');
    await shot(p, 'h3-details', true);
    await p.click('[data-act=goApp] + i'); await p.waitForFunction(() => document.querySelector('[data-act=goApp]').checked && !document.querySelector('[data-act=goApp]').disabled); await wait(700);
    await p.click('[data-act=goSt] + i'); await p.waitForFunction(() => /On sale for/.test(document.querySelector('#sr-live').innerText)); await wait(700);
    s = await ser(); it = await item(); ok(s.active === true && it.active === true && it.price === 799 && it.image === s.cover && it.badge === 'New' && it.course === 'jee', '8 two switches: live in the app and on the store, nothing else changed'); await shot(p, 'h4-live');
    // change something: one Save, both places
    await p.fill('#sf [name=price]', '699'); await p.fill('#sf [name=title]', 'HUB JEE SERIES 2'); ok(/Not saved/.test(await p.innerText('#sr-d')), '9 a change says "Not saved yet"');
    await p.click('#ax-tabs a:has-text("Tests")'); await p.waitForSelector('.modal'); ok(/Leave without saving/.test(await p.innerText('.modal')), '10 leaving asks first'); await p.click('.modal [data-close]'); await wait(400);
    await p.click('[data-act=save]'); await p.waitForFunction(() => document.querySelector('#sr-d').textContent === ''); await wait(1500);
    s = await ser(); it = await item(); ok(s.title === 'HUB JEE SERIES 2' && it.title === s.title && it.price === 699 && s.price_label === '₹699' && s.active && it.active && it.image === s.cover, '11 one Save changes both, still live, photo kept');
    // a PDF takes the place of the link
    await pick(p, '[data-act=scUp]', { name: 'Plan.pdf', mimeType: 'application/pdf', buffer: PDF }); await p.waitForFunction(() => /PDF \/ photo/.test(document.querySelector('#sr-sch').innerText)); await wait(600);
    fl = await q(`select * from cbt_private.series_files where series_id = $1`, [s.id]); const one = (await q(`select public.cbt_store_schedule($1) r`, [it.id]))[0].r;
    ok(fl.length === 1 && !fl[0].url && one.ok && Buffer.from(one.data.split(',')[1], 'base64').equals(PDF), '12 a PDF replaces the link; the store sends the same file');
    // dates and points are kept when Page design saves the plans
    await p.evaluate(() => { location.hash = '#/series/' + location.hash.split('/')[2] + '/page'; }); await p.waitForSelector('[data-act=sSave]'); ok(!(await p.$('#sr-page [name=features]')) && !(await p.isVisible('#sr-page .sp-sum')), '13 Page design: only this series, without the fields of Details'); await p.click('[data-act=sSave]'); await wait(900);
    ok(JSON.stringify((await q(`select features from cbt_private.series_meta where series_id = $1`, [s.id]))[0].features) === '["20 tests","Rank"]', '14 saving the plans keeps the points'); await shot(p, 'h5-page');
    await p.click('#ax-tabs a:has-text("Syllabus")'); await p.waitForSelector('#mf-src'); await wait(600); ok(!(await p.$('#sr-files .ts-file')) && !(await p.$('#mf-k [data-v=schedule]')) && /Added/.test(await p.innerText('.sr-sl')), '15 Syllabus & notes: the schedule is not a second time here, a row leads to Details'); await shot(p, 'h6-files');
    // one place: the tabs of a series and of Test studio
    await p.click('#ax-tabs a:has-text("Tests")'); await p.waitForSelector('.ts-top'); ok(p.url().endsWith('#/series/' + s.id + '/tests'), '28 the tests of a series open inside the series');
    await p.evaluate(id => { location.hash = '#/tests/s/' + id + '/messages'; }, s.id); await p.waitForSelector('[data-act=ann]'); ok(p.url().endsWith('#/series/' + s.id + '/messages'), '29 old links of Test studio lead to the same series');
    await p.evaluate(() => { location.hash = '#/tests'; }); await p.waitForSelector('#ts-q'); await wait(400); ok((await p.$$eval('#ax-tabs a', a => a.map(x => x.textContent.trim()).join())) === 'Test series,All tests,Calendar,Tests tab banner' && !(await p.$('.sr-row')), '30 Test studio: one strip, the series are listed in one tab only'); await shot(p, 'h13-all-tests');
    // old places lead here
    await p.evaluate(id => { location.hash = '#/tests/s/' + id + '/settings'; }, s.id); await p.waitForSelector('#sf'); ok(/#\/series\//.test(p.url()), '16 Test studio settings lead here');
    await p.evaluate(() => { location.hash = '#/store/items'; }); await p.waitForSelector(`[data-act=edit][data-id="${it.id}"]`); await p.click(`[data-act=edit][data-id="${it.id}"]`); await p.waitForSelector('#sf'); ok(p.url().includes('#/series/' + s.id), '17 Edit on the store card leads here');
    await p.evaluate(() => { location.hash = '#/seriespage'; }); await p.waitForSelector('.sr-row'); ok(/#\/series$/.test(p.url()), '18 the old Series page leads here');
    await p.click('#ax-tabs a:has-text("banner")'); await p.waitForSelector('#sp-prev'); ok(await p.isVisible('#sp-prev') && !(await p.isVisible('.sp-s').catch(() => false)), '19 the banner has its own tab');
    await p.evaluate(() => { location.hash = '#/store/items'; }); await p.waitForSelector('#ax-ph [data-act=addbk]'); await p.click('#ax-ph [data-act=addbk]'); await p.waitForSelector('#st-f'); ok(await p.isVisible('#st-f [name=bk_file]'), '20 Store: Add book still works'); await p.context().close();
    // the store page: the Drive link opens Google Drive, a PDF opens in the page
    await q(`delete from cbt_private.series_files where series_id = $1`, [s.id]); await q(`insert into cbt_private.series_files (series_id, title, kind, file_name, mime, size, parts, ready, url) values ($1, 'Plan', 'schedule', '', '', 0, 0, true, 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view')`, [s.id]);
    // v156: a schedule put on the store card (an old page) is the schedule of the series; the student app gets the same one
    await q(`delete from cbt_private.series_files where series_id = $1`, [s.id]); await q(`insert into public.cbt_store_files (item_id, name, mime, size, data) values ($1, 'Card plan', 'application/pdf', 40, $2)`, [it.id, 'data:application/pdf;base64,' + PDF.toString('base64')]);
    fl = await q(`select * from cbt_private.series_files where series_id = $1`, [s.id]); ok(fl.length === 1 && fl[0].title === 'Card plan' && !(await q(`select 1 from public.cbt_store_files where item_id = $1`, [it.id])).length, '27 a schedule saved on the store card goes into the series');
    await q(`delete from cbt_private.series_files where series_id = $1`, [s.id]); await q(`insert into cbt_private.series_files (series_id, title, kind, file_name, mime, size, parts, ready, url) values ($1, 'Plan', 'schedule', '', '', 0, 0, true, 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view')`, [s.id]);
    p = await ctx(390); await p.addInitScript(() => localStorage.setItem('store_me', JSON.stringify({ name: 'Hub Kid', mobile: '9000001500', course: 'jee' }))); await p.goto(BASE + 'store.html#x=' + it.id); await p.click('#xp :text-is("Resources")'); const a = `a[href^="https://drive.google.com/file/"]`; await p.waitForSelector(a, { state: 'attached' });
    ok(await p.$eval(a, e => e.target === '_blank' && /noopener/.test(e.rel)) && /Google Drive/.test(await p.evaluate(() => document.querySelector('#xp').innerText)), '21 store: the schedule opens the Drive link'); await p.$eval(a, e => e.scrollIntoView({ block: 'center' })); await shot(p, 'h7-store');
    await p.context().close();
    // phone
    p = await ctx(390); await p.goto(ADM); await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#ax-page'); await p.evaluate(id => { location.hash = '#/series/' + id; }, s.id); await p.waitForSelector('#sf'); await wait(900);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '22 phone: nothing is wider than the screen'); await shot(p, 'h8-phone'); await shot(p, 'h9-phone', true);
    await p.evaluate(() => { location.hash = '#/series'; }); await p.waitForSelector('.sr-row'); await shot(p, 'h10-phone-list');
    ok((await p.$$eval('#ax-bottom .bt', a => a.map(x => x.textContent).join())) === 'Home,Students,New test,Tests,Orders', '24 phone bottom bar: the middle button makes tests'); await p.click('#ax-make'); await p.waitForSelector('.mk-row .mk-c'); await wait(700); await shot(p, 'h11-bottom'); await shot(p, 'h11-make-full', true);
    ok(p.url().endsWith('#/make') && !(await p.$('.modal')) && (await p.$$eval('.mk-b b', a => a.map(x => x.textContent).join())) === 'New test series,New test' && (await p.$$eval('.mk-t b', a => a.map(x => x.textContent).join())) === 'Question,PYQ paper,Notes / PDF,Flash cards,Question of the day' && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '25 it opens a full page: test series, test and study material, no sales');
    await p.click('.mk-b.v'); await p.waitForFunction(() => location.hash === '#/series/new' && document.querySelector('#sf')); await wait(500);
    await p.click('#ax-make'); await p.waitForSelector('.mk-row .mk-c'); await p.click(`.mk-c[data-id="${s.id}"]`); await p.waitForSelector('.ws'); await wait(1200); ok(/HUB JEE SERIES 2/.test(await p.innerText('.ws')) && !(await p.evaluate(() => /hit a problem/.test(document.body.innerText))), '26 a series card starts a test in that series'); await shot(p, 'h12-newtest');
    ok(!errs.length, '23 no page errors ' + errs.join(' | '));
  } catch (e) { ok(false, 'stopped: ' + e.message.slice(0, 400)); if (p) await shot(p, 'hstop'); }
  await clean(); await br.close(); server.close(); await db.end(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
