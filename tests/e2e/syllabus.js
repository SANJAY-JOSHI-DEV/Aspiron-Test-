// Admin → test editor → Details: the syllabus of a test, for a new test and an old one; the student app shows it as text.
// By hand (not in CI):  PGDATABASE=e2e node tests/e2e/syllabus.js   (needs the throw-away test database, see tests/db/build.sh)
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8810, BASE = `http://127.0.0.1:${PORT}/`;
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
  let failSyl = false;
  await page.route(SUPA + '/rest/v1/rpc/**', r => failSyl && /save_syllabus/.test(r.request().postData() || '') ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"test"}' }) : rpcRoute(r));
  const sylOf = async t => ((await q(`select syllabus from cbt_private.test_meta where test_id = $1`, [t]))[0] || {}).syllabus;
  const open = (t, step) => page.evaluate(async ([t, step, s]) => { await AX.openTest(t, { step, seriesId: s }); }, [t, step, SID.series_id]);
  const pub = async () => { await page.evaluate(() => document.querySelector('[data-act=step][data-s="6"]').click()); await page.waitForSelector('.bp-go'); const t = await page.textContent('#bw-in'); await page.click('.bp-go'); await page.waitForSelector('.bp-done', { timeout: 20000 }); return t; };
  await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p'); await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');

  await q(`insert into cbt_private.test_meta (test_id, syllabus) values ($1, 'Old text') on conflict (test_id) do update set syllabus = excluded.syllabus`, [id]);
  await open(id, 'details'); await page.waitForFunction(() => document.querySelector('#bd-syl').value === 'Old text'); ok(true, 'old test: the saved syllabus is in the box');
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'syl_admin.png') });
  calls = []; await pub(); ok(!calls.some(c => /series_meta/.test(c)) && await sylOf(id) === 'Old text', 'not touched: nothing is sent, the text stays');
  await page.evaluate(() => AX.closeTest()); await open(id, 'details'); await page.waitForFunction(() => document.querySelector('#bd-syl').value === 'Old text');
  const TXT = 'Breathing and exchange of gases\n• श्वसन अंग\n• Transport of O₂ and CO₂'; await page.fill('#bd-syl', TXT);
  failSyl = true; await pub(); ok(/syllabus could not be saved/.test(await page.textContent('body')) && await sylOf(id) === 'Old text', 'a failed save is said');
  ok(await page.evaluate(id => !!localStorage.getItem('cx_tdraft:' + id), id), 'and the new text stays as a draft'); failSyl = false;
  await page.click('[data-act=pubEdit]'); await pub(); ok(await sylOf(id) === TXT, 'old test: the new syllabus is saved, with its lines and Hindi');
  await page.evaluate(() => AX.closeTest()); await open(id, 'details'); await page.waitForFunction(t => document.querySelector('#bd-syl').value === t, TXT); ok(true, 'opened again: the new text is there');
  await page.fill('#bd-syl', ''); ok(/No syllabus yet/.test(await pub()) && await sylOf(id) === '', 'an emptied syllabus is removed, and the checklist says so');
  await page.evaluate(() => AX.closeTest());

  await open(null, 'details'); ok(await page.inputValue('#bd-syl') === '', 'new test: an empty box on the first page');
  await page.fill('#bd-title', 'Syllabus test'); await page.fill('#bd-syl', 'Cell cycle'); await page.waitForTimeout(900);
  const key = await page.evaluate(() => AX.testDrafts().find(d => d.title === 'Syllabus test').key); await page.evaluate(() => { AX.closeTest(); }); await page.waitForTimeout(300); await page.click('text="Close"');
  await page.waitForTimeout(400);
  // one question, put into the draft
  await page.evaluate(k => { const d = JSON.parse(localStorage.getItem('cx_tdraft:' + k)); d.Q = [{ q: 'One?', options: ['a', 'b', 'c', 'd'], answer: 0, explanation: '', sec: '', img: null, oimg: [null, null, null, null], eimg: null }]; localStorage.setItem('cx_tdraft:' + k, JSON.stringify(d)); }, key);
  await page.evaluate(k => AX.openTest(null, { draft: k, step: 'details' }), key); await page.waitForSelector('#bd-syl'); ok(await page.inputValue('#bd-syl') === 'Cell cycle', 'new test: kept in the draft');
  await pub();
  const nt = (await q(`select id from cbt_private.tests where title = 'Syllabus test'`))[0]; ok(nt && await sylOf(nt.id) === 'Cell cycle', 'new test: published together with its syllabus');
  const pubd = (await q(`select public.cbt_series_meta() -> 'syl' ->> $1 as s`, [nt.id]))[0].s; ok(pubd === 'Cell cycle', 'the student app gets it as text');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await br.close(); server.close(); await db.end(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
