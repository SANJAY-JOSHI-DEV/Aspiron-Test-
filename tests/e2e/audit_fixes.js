// Bugs fixed in the code audit of 31 Dec 2026. In Chromium, with made-up server answers (no database needed):
//   node tests/e2e/audit_fixes.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8797, BASE = `http://127.0.0.1:${PORT}/`;
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png' };
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
const ANS = {}, CALLS = [];   // function name -> answer (an object, or 'down' = no internet)
async function page(b, url, start) {
  const c = await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 800 } }), p = await c.newPage();
  if (start) await p.addInitScript(start);
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.route(u => !u.href.startsWith(BASE), r => {
    const m = /\/rpc\/([a-z0-9_]+)/.exec(r.request().url()); if (!m) return r.abort();
    CALLS.push(m[1]); const a = ANS[m[1]]; if (a === 'down') return r.abort();
    return r.fulfill({ status: a ? 200 : 404, contentType: 'application/json', body: JSON.stringify(a || { code: 'PGRST202' }) });
  });
  await p.goto(BASE + url); await wait(1200); return p;
}
const n = f => CALLS.filter(x => x === f).length;

(async () => {
  // 1. answer key text: "13 Bonus" is not question 1 = option 3
  const P = require(path.join(ROOT, 'parser.js'));
  ok(JSON.stringify(P.parseKey('12-B 13 Bonus 14 C').map) === '{"12":1,"14":2}', 'answer key: a question number is never split in two');
  ok(P.parseKey('1. A 2. (3) 3 4 100-D').count === 4, 'answer key: the usual forms are read as before');

  await new Promise(r => server.listen(PORT, r));
  const b = await chromium.launch();

  // 2. the exam engine
  let p = await page(b, 'index.html');
  const r2 = await p.evaluate(async () => {
    const o = {}; AUTH = { mobile: '9000000001', code: 'X', name: 'Test' };
    P = null; try { await finish(false); o.again = true; } catch (e) { o.again = e.message; }
    P = { tid: 't1', cid: 'c1', ans: { 0: 1 }, times: {} }; INTEST = true; return o;
  });
  ok(r2.again === true, 'Submit tapped after the time already ended the test: no error');
  ANS.cbt_save = 'down'; await p.evaluate(() => syncBeacon()); await wait(400);
  ok(await p.evaluate(() => SYNCED === ''), 'answers that did not reach the server are sent again');
  ANS.cbt_save = { ok: true }; await p.evaluate(() => { syncBeacon(); syncBeacon(); }); await wait(400);
  ok(await p.evaluate(() => SYNCED !== '') && n('cbt_save') === 2, 'answers that did reach it are sent only once');
  const r3 = await p.evaluate(async () => {
    let c = 0; const f = window.sendPending; window.sendPending = async () => { c++; }; const it = { tid: 'old', cid: 'x' };
    INTEST = true; retryLater(it, 10); await new Promise(z => setTimeout(z, 80)); const busy = c;
    INTEST = false; retryLater(it, 10); await new Promise(z => setTimeout(z, 80)); window.sendPending = f; clearTimeout(retryT); return [busy, c];
  });
  ok(r3[0] === 0 && r3[1] === 1, 'an old test waiting to be sent does not take over the test that is running');
  await p.evaluate(() => { P = null; INTEST = false; LBC.a = { ok: false }; LBC.b = { ok: true }; lbStale('a'); lbStale('b'); });
  ok(await p.evaluate(() => !LBC.a && !!LBC.b), 'ranks that did not load are asked for again');
  await p.context().close();

  // 3. the store: an order paid fully from the wallet
  p = await page(b, 'store.html');
  const wal = a => { ANS.cbt_store_paid = a; return p.evaluate(async () => {
    ORD = { code: 'AS1', mobile: '9000000001', name: 'Test', item: 'x', title: 'X', amount: 0, wallet_used: 100 }; LSs('store_ord', ORD);
    const keep = vStep; let placed = false; vStep = () => { placed = true; }; await walGo(); vStep = keep; return { placed, saved: !!LSg('store_ord', null) };
  }); };
  let w = await wal({ ok: false, error: 'busy' }); ok(!w.placed && w.saved, 'wallet order the server did not save is not shown as placed');
  w = await wal({ ok: false, error: 'order' }); ok(!w.placed && !w.saved, 'wallet order the server does not know is dropped with a message');
  w = await wal({ ok: true }); ok(w.placed, 'wallet order that was saved goes on');
  ok(!p.errs.length, 'store: no script errors ' + p.errs.join(' | '));
  await p.context().close();

  // 4. the student app opened without internet for the store list, then the internet is back
  ANS.cbt_catalog = { ok: true, now: Date.now(), series: [], tests: [], results: [], pending: [], folders: [] };
  ANS.cbt_store = ANS.cbt_store_light = 'down';
  p = await page(b, 'index.html', () => { localStorage.setItem('cbt_auth', JSON.stringify({ mobile: '9000000001', code: 'st1.x', name: 'Test' })); localStorage.setItem('cbt_v3', 'true'); });
  await wait(6000); const st = () => CALLS.filter(x => /^cbt_store(_light)?$/.test(x)).length, before = st();
  await p.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(2500);
  ok(before > 0 && st() > before, 'store list that did not load is asked for again when the internet is back (' + before + ' then ' + st() + ')');
  const at = st(); await wait(3000); ok(st() - at <= 3, 'and it is not asked for again and again');
  ok(!p.errs.length, 'app: no script errors ' + p.errs.join(' | '));
  await b.close(); server.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
