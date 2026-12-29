// 28 Dec: Admin -> Coupons & refer -> Free gift -> Has all series (cx/m-offers.js): students who have every chosen series get a gift by hand.
// Run by hand: PGDATABASE=e2e node tests/e2e/gift_set.js (needs a fresh tests/db/build.sh database). SHOTS=dir for screenshots.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8791, BASE = `http://127.0.0.1:${PORT}/`;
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

const ADM = BASE + 'cp-dt764twzf54s5m.html', V = n => `15115115-0000-0000-0000-0000000000a${n}`, U = n => `15115115-0000-0000-0000-00000000000${n}`, T = ['PHYSICS PRO TEST SERIES', 'CHEMISTRY PRO TEST SERIES', 'BIOLOGY PRO TEST SERIES', 'NEET RANKERS TEST SERIES'];
(async () => {
  await db.connect(); await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.7"}', false)`); await q(`delete from cbt_private.settings where key = 'admin_gate'`); await q(`delete from cbt_private.rate_hits`);
  for (let i = 1; i <= 4; i++) { await q(`insert into cbt_private.series (id, title, active, is_free) values ($1, $2, true, false)`, [V(i), T[i - 1]]); await q(`insert into public.cbt_store_items (id, title, price, active, series_id) values ($1, $2, 499, true, $3)`, [U(i), T[i - 1], V(i)]); }
  // [name, mobile, series open, series bought, gift items of the first order]
  const P = [['All Bought', '9000001511', [1, 2, 3], [1, 2, 3], []], ['One By Gift', '9000001512', [1, 2, 3], [1], [2, 3]], ['By Hand', '9000001517', [1, 2, 3], [1, 2], []], ['Only Two', '9000001513', [1, 2], [1, 2], []], ['Has Ranker', '9000001514', [1, 2, 3, 4], [1, 2, 3], []], ['<b>Html</b> Kid', '9000001515', [1, 2, 3], [1, 2, 3], []]], id = {};
  for (const [n, m, acc, buy, gift] of P) {
    id[m] = (await q(`insert into cbt_private.students (name, mobile, status) values ($1, $2, 'approved') returning id`, [n, m]))[0].id;
    for (const a of acc) await q(`insert into cbt_private.series_access (student_id, series_id) values ($1, $2)`, [id[m], V(a)]);
    for (const b of buy) await q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, list_price, name, mobile, status, payer, paid_at, gift_item, gift_items) values ($1, $2, $3, 499, 499, $4, $5, 'paid', 'x', now(), $6, $7)`, ['ASP-' + m.slice(-3) + 'E' + b, U(b), T[b - 1], n, m, gift.length ? U(gift[0]) : null, gift.map(U)]);
  }
  // everything above was bought in time (the last date is 27 Dec 2026); Late Buyer bought the third series after it
  await q(`update public.cbt_store_orders set created_at = '2026-12-20 10:00+05:30', paid_at = '2026-12-20 10:05+05:30' where mobile like '900000151%'`);
  const late = (await q(`insert into cbt_private.students (name, mobile, status) values ('Late Buyer', '9000001516', 'approved') returning id`))[0].id;
  for (const n of [1, 2, 3]) { await q(`insert into cbt_private.series_access (student_id, series_id) values ($1, $2)`, [late, V(n)]); await q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, list_price, name, mobile, status, payer, created_at, paid_at) values ($1, $2, $3, 499, 499, 'Late Buyer', '9000001516', 'paid', 'x', $4::timestamptz, $4::timestamptz)`, ['ASP-516E' + n, U(n), T[n - 1], n === 3 ? '2026-12-28 17:30+05:30' : '2026-12-01 10:00+05:30']); }
  await new Promise(r => server.listen(PORT, '127.0.0.1', r)); const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), errs = [];
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: +process.env.DPR || 1 }); await c.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await c.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(e.message)); const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await wait(500); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const names = () => p.$$eval('#gs-b .li b.sm', a => a.map(x => x.textContent).join('|')), has = async m => (await q(`select 1 from cbt_private.series_access where student_id = $1 and series_id = $2`, [id[m], V(4)])).length === 1;
  try {
    await p.goto(ADM); await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#ax-page'); await p.evaluate(() => { location.hash = '#/offers/gift'; }); await p.click('[data-gnav$="/set"]'); await p.waitForSelector('#gs-b .li');
    ok(/NEET RANKERS TEST SERIES free/.test(await p.innerText('#gs-cfg')), '1 the three Pro series and the Rankers gift are chosen by themselves'); await shot('g1-list');
    ok(await names() === '<b>Html</b> Kid|All Bought', '2 only students who bought all three, names shown as text (' + await names() + ')'); ok(/· 2/.test(await p.innerText('[data-k=all]')) && /· 1/.test(await p.innerText('[data-k=other]')) && /· 1/.test(await p.innerText('[data-k=has]')), '3 the counts; a student with two series is nowhere');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '4 phone: nothing is wider than the screen');
    await p.click('[data-k=other]'); ok(await names() === 'One By Gift' && /Free gift/.test(await p.innerText('.gs-src .gift')), '5 other ways: says which came free'); await shot('g2-other');
    await p.click('[data-k=all]'); ok(!/Late Buyer|By Hand/.test(await names()) && /2 more students have/.test(await p.innerText('#gs-late')) && /27 Dec 2026 · time is over/.test(await p.innerText('#gs-cfg')), '14 bought the last series after the last date, or opened by hand: only counted, no Give gift');
    await p.click('[data-k=has]'); ok(await names() === 'Has Ranker' && !(await p.$('[data-act=give]')), '6 who has the gift already cannot get it again');
    await p.click('[data-k=all]'); await p.fill('#gs-q', '1511'); ok(await names() === 'All Bought', '7 search by number');
    await p.click('[data-act=give]'); await p.waitForSelector('#cf-yes'); ok(!(await has('9000001511')), '8 nothing is given before Yes'); await p.click('#cf-yes'); await p.waitForSelector('.oc-done'); await shot('g3-given');
    ok(await has('9000001511') && !(await has('9000001512')) && !(await has('9000001515')), '9 the gift opens for this student only'); ok(/wa\.me\/919000001511/.test(await p.$eval('.modal a[href*="wa.me"]', e => e.href)), '10 the message for the student is ready');
    await p.click('.modal [data-close]'); await wait(500); await p.fill('#gs-q', ''); ok(await names() === '<b>Html</b> Kid' && /· 2/.test(await p.innerText('[data-k=has]')), '11 the student moves to "Already have it"');
    await p.click('[data-act=cfgEd]'); ok(await p.inputValue('#gs-till') === '2026-12-27', '15 the last date is in the form'); await p.uncheck(`#gs-need input[value="${V(3)}"]`); await p.click('[data-act=cfgOk]'); await p.waitForSelector('#gs-b'); ok(/Only Two/.test(await names()), '12 the series can be changed'); 
    await p.click('[data-act=cfgEd]'); await p.check(`#gs-need input[value="${V(3)}"]`); await p.fill('#gs-till', ''); await p.click('[data-act=cfgOk]'); await p.waitForSelector('#gs-b'); ok(/Late Buyer/.test(await names()) && /No last date/.test(await p.innerText('#gs-cfg')), '16 without a last date everybody is listed');
    await p.reload(); await p.waitForSelector('#gs-b .li'); ok(/No last date/.test(await p.innerText('#gs-cfg')), '17 the choice is kept on the device');
    ok(!errs.length, '13 no page errors ' + errs.join(' | '));
  } catch (e) { ok(false, 'stopped: ' + e.message.slice(0, 400)); await shot('gstop'); }
  await br.close(); server.close(); await db.end(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
