// Admin → test editor → Details → Also add to these series: one test made once, a copy in every ticked series; also for a test that is already there.
// By hand (not in CI):  PGDATABASE=e2e node tests/e2e/more_series.js   (needs the throw-away test database, see tests/db/build.sh)
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8812, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png' };
const db = new Client(), q = async (s, a) => (await db.query(s, a)).rows;
let fails = 0, calls = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') { const s = body.toString(), a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a); body = Buffer.from(s.slice(0, a) + s.slice(b + 9)); }   // test only: drop the admin key gate
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  calls.push(fn + ':' + (body.p_action || ''));
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k)), vals = keys.map(k => body[k] == null ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try { const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) }); }
  catch (e) { return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) }); }
}

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"9.9.9.6","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), SID = (await q(`select series_id, id from cbt_private.tests where active order by id limit 1`))[0], id = SID.id;
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', '"light"'); } catch (e) {} });
  const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA) && !/^(blob|data):/.test(u.href), r => r.abort());
  let failSave = '';
  await page.route(SUPA + '/rest/v1/rpc/**', r => failSave && /test_save/.test(r.request().postData() || '') && (r.request().postData() || '').includes(failSave) ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"test"}' }) : rpcRoute(r));
  const go = s => page.evaluate(s => document.querySelector(`[data-act=step][data-s="${s}"]`).click(), s);
  const pub = async () => { await go(6); await page.waitForSelector('.bp-go'); const t = await page.textContent('#bw-in'); await page.click('.bp-go'); await page.waitForSelector('.bp-done', { timeout: 20000 }); return t; };
  const open = (t, o) => page.evaluate(async ([t, o]) => { await AX.openTest(t, o); }, [t, o]);
  await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p'); await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');

  const mk = async t => (await q(`insert into cbt_private.series (title, is_free, active) values ($1, false, true) returning id`, [t]))[0].id;
  const A = await mk('Series A'), B = await mk('Series B'), C = await mk('Series C');
  const fA = (await q(`insert into cbt_private.folders (series_id, title) values ($1, 'Special') returning id`, [A]))[0].id, fB = (await q(`insert into cbt_private.folders (series_id, title) values ($1, 'special') returning id`, [B]))[0].id;
  await page.reload(); await page.waitForSelector('#ax-page');
  const rows = async t => q(`select t.id, s.title ser, t.folder_id, t.data, t.active, t.closes_at, t.opens_at, t.result_at, t.duration, t.correct_marks::float cm, (select syllabus from cbt_private.test_meta m where m.test_id = t.id) syl, (select data from cbt_private.test_hi h where h.test_id = t.id) hi from cbt_private.tests t join cbt_private.series s on s.id = t.series_id where t.title = $1 order by s.title`, [t]);
  const tick = id => page.click(`[data-also="${id}"]`);

  // a new test into three series
  await open(null, { step: 'details', seriesId: A, folderId: fA }); await page.fill('#bd-title', 'Special Test 1'); await page.fill('#bd-syl', 'All units'); await tick(B); await tick(C); await page.waitForTimeout(900);
  const key = await page.evaluate(() => AX.testDrafts().find(d => d.title === 'Special Test 1').key); await page.evaluate(() => { AX.closeTest(); }); await page.waitForTimeout(300); await page.click('text="Close"'); await page.waitForTimeout(400);
  const live = Date.now() + 864e5;
  await page.evaluate(([k, live]) => { const d = JSON.parse(localStorage.getItem('cx_tdraft:' + k)); d.meta.opens_at = live; d.meta.closes_at = live + 36e5; d.meta.result_at = live + 4 * 36e5; d.meta.duration = 60;
    d.Q = [0, 1].map(i => ({ q: 'Q' + i + '?', options: ['a', 'b', 'c', 'd'], answer: i, explanation: 'e' + i, sec: '', img: null, oimg: [null, null, null, null], eimg: null, hi: { q: 'प्रश्न ' + i, options: ['क', 'ख', 'ग', 'घ'], explanation: 'हल' } })); localStorage.setItem('cx_tdraft:' + k, JSON.stringify(d)); }, [key, live]);
  await open(null, { draft: key, step: 'details' }); await page.waitForTimeout(300); await go(1); ok(await page.isChecked(`[data-also="${B}"]`) && await page.isChecked(`[data-also="${C}"]`) && !(await page.$(`[data-also="${A}"]`)), 'the ticks stay in the draft; the own series is not in the list');
  if (process.env.SHOTS) { await page.locator('#bd-also').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(process.env.SHOTS, 'also.png') }); }
  failSave = C; const t1 = await pub(); failSave = '';
  ok(/Also goes to/.test(t1) && /Series B · Series C/.test(t1), 'the checklist names the series');
  ok(/not added to: Series C/.test(await page.textContent('body')), 'a series where it failed is said');
  let R = await rows('Special Test 1'); ok(R.map(r => r.ser).join() === 'Series A,Series B', 'the others are there: ' + R.map(r => r.ser).join());
  await page.click('[data-act=pubEdit]'); await go(1); ok(await page.isChecked(`[data-also="${C}"]`) && await page.isDisabled(`[data-also="${B}"]`), 'only the failed series is still ticked'); await pub();
  R = await rows('Special Test 1'); ok(R.map(r => r.ser).join() === 'Series A,Series B,Series C', 'Update adds the missing one, nothing twice: ' + R.map(r => r.ser).join());
  const same = k => R.every(r => JSON.stringify(r[k]) === JSON.stringify(R[0][k]));
  ok(R[0].data.length === 2 && R[0].hi.length === 2 && R[0].syl === 'All units' && ['data', 'hi', 'syl', 'opens_at', 'closes_at', 'result_at', 'duration', 'cm', 'active'].every(same), 'questions, Hindi, syllabus, marks and times are the same in every series');
  ok(R[0].folder_id === fA && R[1].folder_id === fB && R[2].folder_id === null, 'the folder of the same name, or none');
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'also_done.png') });
  await page.click('#bp-cp [data-act=cpOpen]'); await page.waitForFunction(() => /Series C/.test(document.querySelector('#bw-s').textContent)); ok(true, 'Open on the done page opens the copy'); await page.evaluate(() => AX.closeTest());

  // a test that is already there, its live time long over
  const old = Date.now() - 10 * 864e5;
  await q(`update cbt_private.tests set title = 'Old live', opens_at = $2, closes_at = $3, result_at = $4 where id = $1`, [R[0].id, old, old + 36e5, old + 4 * 36e5]); await page.evaluate(() => AX.cache.drop('catalog'));
  await open(R[0].id, { step: 'details' }); await page.waitForSelector(`[data-also="${B}"]`); ok(/live time of this test is over/.test(await page.textContent('#bd-also')), 'old live test: it is said that the copy has no live time');
  await tick(B); calls = []; await pub(); const O = await rows('Old live');
  ok(O.length === 2 && O[1].ser === 'Series B' && O[1].closes_at === null && O[1].opens_at === null && O[1].hi.length === 2 && O[1].syl === 'All units' && +O[0].closes_at === old + 36e5 && JSON.stringify(O[0].data) === JSON.stringify(O[1].data), 'the old test is in the second series too, open to students; the first one is unchanged');
  ok(calls.filter(c => c === 'cbt_admin:test_stage').length === 1, 'the questions are sent for the copy only');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await br.close(); server.close(); await db.end(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
