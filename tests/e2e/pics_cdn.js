// v143 (supabase_v143_pics_from_cloudflare.sql + heavy() in media.js): the pictures of a test, a schedule ... come from the
// Cloudflare Worker, not inside the Supabase answer. The REAL pages in Chromium and the real Worker code; Supabase is the
// throw-away test database. Run by hand: PGDATABASE=e2e node tests/e2e/pics_cdn.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8791, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const db = new Client();
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg + (info === undefined ? '' : ' ' + JSON.stringify(info))); if (!cond) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
const CDN = /MEDIA_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const pad = n => 'data:image/svg+xml;base64,'.replace('svg+xml', 'png') + Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'), Buffer.alloc(3000, n)]).toString('base64');
const Q1 = pad(1), Q2 = pad(2), O1 = pad(3), E1 = pad(4), PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n' + 'x'.repeat(4000)).toString('base64');
const TID = 'aaaaaaaa-0000-0000-0000-00000000e143', MOB = '9000000001', ITEM = 'cccccccc-0000-0000-0000-000000000001';
const DATA = [{ q: 'Pic one?', img: Q1, options: ['w', 'x', 'y', 'z'], oimg: [O1, '', '', ''], answer: 2, explanation: 'y', eimg: E1 }, { q: 'Pic two?', img: Q2, options: ['a', 'b', 'c', 'd'], answer: 1, explanation: 'b' }];
let calls = [], bytes = 0, cdn = 0, cdnUp = true, lite = true;
async function call(fn, body) {
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => body[k] == null ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  return JSON.stringify((await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals))[0].r);
}
async function rpcRoute(route) {
  const fn = route.request().url().split('/rpc/')[1].split('?')[0]; if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let b = {}; try { b = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
  if (!lite && fn === 'cbt_lite') return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  try { const t = await call(fn, b); calls.push(b.p_fn ? fn + ':' + b.p_fn : fn); if (/cbt_start|cbt_pic|cbt_store_schedule$/.test(b.p_fn || fn)) bytes += t.length; return route.fulfill({ status: 200, contentType: 'application/json', body: t }); }
  catch (e) { return route.fulfill({ status: /does not exist/.test(e.message) ? 404 : 400, contentType: 'application/json', body: '{}' }); }
}
const n = f => calls.filter(c => c === f).length;
(async () => {
  await db.connect(); await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.143"}', false)`);
  const kv = new Map(), env = { MEDIA: { get: async k => kv.get(k) ?? null, put: async (k, d) => { kv.set(k, d); } } };
  const worker = (await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(ROOT, 'cloudflare/media-worker.js'), 'utf8')))).default;
  globalThis.fetch = async (u, o) => { const t = await call(String(u).split('/rpc/')[1], JSON.parse(o.body)); return new Response(t); };
  const cdnRoute = async r => { cdn++; if (!cdnUp) return r.abort(); const w = [], x = await worker.fetch(new Request(r.request().url()), env, { waitUntil: p => w.push(p) }); await Promise.all(w);
    return r.fulfill({ status: x.status, headers: { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }, body: await x.text() }); };
  await q(`delete from cbt_private.tests where id = $1`, [TID]);
  await q(`insert into cbt_private.tests(id, series_id, title, duration, data, question_count, active, practice, result_at)
           select $1, series_id, 'Pics E2E', 10, $2::jsonb, 2, true, true, result_at from cbt_private.tests where id = (select id from cbt_private.tests where series_id = 'aaaaaaaa-0000-0000-0000-00000000000f' or true order by id limit 1)`, [TID, JSON.stringify(DATA)]);
  await q(`update cbt_private.series set is_free = true, active = true where id = (select series_id from cbt_private.tests where id = $1)`, [TID]);
  await q(`insert into public.cbt_store_files(item_id, name, mime, size, data) values ($1, 'Sched', 'application/pdf', 4000, $2) on conflict (item_id) do update set data = excluded.data`, [ITEM, PDF]);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), errs = [];
  async function open(url) {
    const c = await br.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA) && !u.href.startsWith(CDN), r => r.abort());
    await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute); await p.route(CDN + '/**', cdnRoute); await p.goto(BASE + url); return [c, p];
  }
  const start = async () => {
    await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = $1`, [MOB]); await q(`delete from cbt_private.rate_hits`);
    await q(`delete from cbt_private.sessions where test_id = $1`, [TID]);
    await q(`update cbt_private.sessions set submitted = true where student_id = (select id from cbt_private.students where mobile = $1)`, [MOB]);
    const [c, p] = await open('index.html'); await p.waitForSelector('#lp'); await p.evaluate(() => { lpLogin(); login('code'); });
    await p.fill('#ph', MOB); await p.fill('#cd', 'AAAA1111'); await p.click('#lbtn'); await p.waitForFunction(() => typeof AUTH !== 'undefined' && AUTH && typeof CAT !== 'undefined' && CAT, null, { timeout: 15000 });
    calls = []; bytes = 0; cdn = 0;
    await p.evaluate(id => { startTest(id); }, TID);
    await p.waitForFunction(() => INTEST === true && T && T.questions, null, { timeout: 15000 }).catch(() => {});
    const same = await p.evaluate(([a, b, o]) => !!T && T.questions[0].img === a && T.questions[1].img === b && T.questions[0].oimg[0] === o && !JSON.stringify(T).includes('pic:'), [Q1, Q2, O1]);
    const key = await p.evaluate(e => JSON.stringify(T || '').includes(e), E1.slice(0, 3000));
    return [c, p, same, key];
  };
  let [c, p, same, key] = await start();
  ok(same, 'test start: every question / option picture is right');
  ok(!key, 'test start: the answer picture is not sent before the question is locked');
  ok(n('cbt_lite:cbt_start') === 1 && n('cbt_start') === 0 && n('cbt_pic') === 0 && cdn === 3, 'pictures came from Cloudflare, not from Supabase', { calls, cdn, supabaseBytes: bytes });
  ok(bytes < 3000, 'the Supabase answer is small', bytes); await c.close();
  [c, p, same] = await start(); ok(same && kv.size >= 3 && n('cbt_pic') === 0, 'a second student: pictures from the Cloudflare copy'); await c.close();
  // v155: the same phone opens the same test and the list again: nothing that did not change is sent again
  [c, p, same] = await start(); const first = await p.evaluate(() => JSON.stringify(T.questions)), cat1 = await p.evaluate(() => JSON.stringify([CAT.tests, CAT.series]));
  const sizes = {}; p.on('response', async r => { if (/rpc\/cbt_lite/.test(r.url())) try { const b = JSON.parse(r.request().postData()); sizes[b.p_fn] = (await r.text()).length } catch (e) {} });
  bytes = 0; cdn = 0; const again = await p.evaluate(async id => { const r = await rpc('cbt_start', { p_test: id }); return JSON.stringify(r.test.questions) }, TID); await p.evaluate(() => loadCat(true));
  const cat2 = await p.evaluate(() => JSON.stringify([CAT.tests.map(x => x.id), CAT.series])), ids = JSON.stringify([JSON.parse(cat1)[0].map(x => x.id), JSON.parse(cat1)[1]]);
  await p.waitForTimeout(300); const full = (await call('cbt_catalog', await p.evaluate(() => ({ p_mobile: AUTH.mobile, p_code: AUTH.code, p_device: DEV })))).length;
  ok(again === first && cdn === 0 && cat2 === ids && sizes.cbt_start < 900, 'the test again on the same phone: the same questions, not sent again', { sizes, cdn });
  await p.evaluate(() => loadCat(true)); await p.waitForTimeout(300);
  ok(sizes.cbt_catalog * 5 < full, 'the list again: only the fingerprints come', { now: sizes.cbt_catalog, full });
  await p.evaluate(() => cbtLite.forget()); ok(!(await p.evaluate(() => caches.has('cbt-media-ans-v1'))), 'signing out removes the kept answers'); await c.close();
  cdnUp = false; [c, p, same] = await start(); ok(same && n('cbt_pic') === 3, 'Cloudflare down: the pictures come from Supabase', calls); await c.close(); cdnUp = true;
  lite = false; [c, p, same] = await start(); ok(same && n('cbt_start') === 1, 'v143 not installed: the old full answer', calls); await c.close(); lite = true;
  calls = []; cdn = 0; [c, p] = await open('store.html'); await p.waitForTimeout(2500); calls = []; cdn = 0;
  const f = await p.evaluate(async id => (await big('cbt_store_schedule', { p_item: id })).data, ITEM);
  ok(f === PDF && n('cbt_lite:cbt_store_schedule') === 1 && cdn === 1, 'store: the schedule PDF comes from Cloudflare', { calls, cdn }); await c.close();
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await q(`delete from cbt_private.sessions where test_id = $1`, [TID]); await q(`delete from cbt_private.tests where id = $1`, [TID]); await q(`delete from public.cbt_store_files where item_id = $1`, [ITEM]);
  await br.close(); server.close(); await db.end(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
