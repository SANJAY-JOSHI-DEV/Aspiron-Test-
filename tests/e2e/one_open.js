// v110: one open test per account. A student whose old attempt ran out (never saved) can start the next test, and a
// second test on the same phone shows "Another test is open" with a button back to the running one (no "No connection").
// The REAL pages in Chromium (the default student design); every Supabase call is answered by the throw-away test
// database (tests/db/build.sh, then supabase_v110_open_test_fix.sql is in it). Run by hand: PGDATABASE=e2e node tests/e2e/one_open.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8781, BASE = `http://127.0.0.1:${PORT}/`;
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
const sqlErrs = [];
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => body[k] === null || body[k] === undefined ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try {
    const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) });
  } catch (e) {
    if (!/does not exist/.test(e.message)) sqlErrs.push(fn + ': ' + e.message.split('\n')[0]);
    return route.fulfill({ status: /does not exist/.test(e.message) ? 404 : 400, contentType: 'application/json', body: JSON.stringify({ code: 'XX000', message: e.message }) });
  }
}
const A = 'aaaaaaaa-0000-0000-0000-000000000004', B = 'aaaaaaaa-0000-0000-0000-000000000002';
(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.9"}', false)`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000001'`);
  await q(`update cbt_private.sessions set submitted = true where student_id = (select id from cbt_private.students where mobile = '9000000001')`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch();
  const c = await br.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  await p.goto(BASE + 'index.html');
  await p.waitForSelector('#lp .lp-login'); await p.evaluate(() => lpLogin()); await p.waitForSelector('#em');
  await p.evaluate(() => login('code')); await p.waitForSelector('#ph');
  await p.fill('#ph', '9000000001'); await p.fill('#cd', 'AAAA1111'); await p.click('#lbtn'); await p.waitForTimeout(3500);
  ok(await p.evaluate(() => !!(typeof AUTH !== 'undefined' && AUTH)), 'signed in');

  // 1. an attempt of test A started on this phone, then its time ran out with nothing saved
  ok(await p.evaluate(async id => (await rpc('cbt_start', { p_test: id })).ok === true, A), 'test A started (left without saving)');
  await q(`update cbt_private.sessions set answers = null, started_at = started_at - 36000000, ends_at = ends_at - 36000000
            where not submitted and student_id = (select id from cbt_private.students where mobile = '9000000001')`);
  await p.evaluate(id => { startTest(id); }, B); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => INTEST === true), 'test B starts after the expired attempt (before v110: database error, "No connection")');
  const txt = await p.evaluate(() => document.body.innerText);
  ok(!/No connection/.test(txt), 'no "No connection" screen');

  // 2. test B is running on this phone: starting test A shows which test is open, with a way back to it
  await p.evaluate(() => { INTEST = false; P = null; document.body.classList.remove('intest'); CAT = null; });
  await p.evaluate(() => { location.hash = '#/'; return route(); }); await p.waitForTimeout(2000);
  await p.evaluate(id => openTest(id), A); await p.waitForTimeout(800);   // the instructions screen, as a tap on the test card opens it
  await p.check('#dc'); await p.click('#sb'); await p.waitForTimeout(800);
  if (await p.$('#layer .pm-go')) { await p.click('#layer .pm-go'); }   // the student design asks once more before the start
  await p.waitForTimeout(2000);
  const card = await p.evaluate(() => { const a = document.getElementById('app'); return a ? a.innerText : ''; });
  ok(/Another test is open/.test(card) && /Free Live/.test(card), 'second test on the same phone: "Another test is open" names the running test', card.slice(0, 160));
  const btn = await p.$('#app button.btn:not(.ghost)');
  ok(!!btn, 'a button opens the running test');
  ok(await p.evaluate(() => { const a = document.getElementById('app'); return !!a && a.offsetParent !== null && getComputedStyle(a).display !== 'none'; }), 'the card is visible in the student design');
  if (btn) { await btn.click(); await p.waitForTimeout(2500); }
  ok(await p.evaluate(() => INTEST === true && T && T.id), 'the running test opens again from the button');
  ok(await p.evaluate(id => T && T.id === id, B), 'it is the running test (B), not the one tapped (A)');

  // 3. the running attempt belongs to another phone: a clear message, nothing started
  await p.evaluate(() => { INTEST = false; document.body.classList.remove('intest'); });
  await q(`update cbt_private.sessions set device = 'another-phone-123' where not submitted and student_id = (select id from cbt_private.students where mobile = '9000000001')`);
  const toasts = [];
  await p.exposeFunction('__toast', m => toasts.push(m));
  await p.evaluate(() => { const o = window.toast; window.toast = function (m) { window.__toast(String(m)); return o.apply(this, arguments); };
    if (window.toast3) { const o3 = window.toast3; window.toast3 = function (m) { window.__toast(String(m)); return o3.apply(this, arguments); }; } });
  await p.evaluate(id => { startTest(id); }, A); await p.waitForTimeout(2500);
  ok(toasts.some(m => /other phone/.test(m)), 'test open on another phone: "Finish it there" message', toasts);
  ok(sqlErrs.length === 0, 'no database errors', sqlErrs);
  ok(errs.length === 0, 'no page errors', errs);
  await br.close(); server.close(); await db.end();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
