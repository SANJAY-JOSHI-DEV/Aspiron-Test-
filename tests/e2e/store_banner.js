// 27 Dec: the notices at the top of the store (Did you pay / being checked / approved / not approved): each can be closed, approved and
// not approved show during one visit only, and an unpaid order of a series that was bought anyway is not shown.
// Run by hand: PGDATABASE=e2e node tests/e2e/store_banner.js (needs a fresh tests/db/build.sh database). SHOTS=dir for screenshots.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8787, BASE = `http://127.0.0.1:${PORT}/`;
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
const U = n => `13913913-0000-0000-0000-00000000000${n}`, V = n => `13913913-0000-0000-0000-0000000000a${n}`, MOB = '9000001390';
const wait = ms => new Promise(r => setTimeout(r, ms));
const M = '9000000002', AUTH = { mobile: M, code: 'BBBB2222', name: 'Paid Student' };   // a student of tests/db with a sign-in
(async () => {
  await db.connect(); await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.7"}', false)`); await q(`delete from cbt_private.rate_hits`);
  await q(`insert into public.cbt_store_items (id, title, price, mrp, active, features, sort_order, course) values ($1, 'Banner Series', 799, 1999, true, '[]', -20, 'neet') on conflict (id) do nothing`, [U(1)]);
  const order = (code, status, amount) => q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, payer, utr, paid_at) values ($1, $2, 'Banner Series', $3, 'Paid Student', $4, $5, $6, $6, $7)`, [code, U(1), amount, M, status, status === 'paid' ? 'UTR123456' : '', status === 'paid' ? new Date() : null]);
  const set = (code, st) => q(`update public.cbt_store_orders set status = $2, paid_at = case when $2 = 'paid' then now() end where code = $1`, [code, st]);
  await order('ASP-BN001', 'pending', 799); await order('ASP-BN002', 'pending', 799);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), errs = [];
  const open = async ls => { const c = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await c.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await c.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await c.addInitScript(o => { if (location.protocol === 'about:' || localStorage.getItem('bn')) return; localStorage.setItem('bn', '1'); Object.keys(o).forEach(k => localStorage.setItem(k, JSON.stringify(o[k]))); }, ls);
    const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); await go(p); return p; };
  const go = async (p, h) => { await p.goto('about:blank'); await p.goto(BASE + 'store.html' + (h || '')); await p.waitForSelector(`#p_${U(1)}`, { state: 'attached' }); await wait(1800); };
  const top = p => p.evaluate(() => { const b = [...document.querySelectorAll('.obans')].find(x => !x.closest('#ordbox')); return b && !b.hidden ? b.innerText : ''; });
  const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const me = { store_me: { name: 'Paid Student', mobile: M, course: 'neet' } }, at = Date.now() - 36e5;
  const ord = c => ({ item: U(1), code: c, amount: 799, title: 'Banner Series', name: 'Paid Student', mobile: M, at }), sent = (c, st) => ({ [c]: { item: U(1), title: 'Banner Series', amount: 799, mobile: M, via: 'wa', at, st } });
  try {
    // 1. an unfinished order: asked, and it can be closed for good
    let p = await open({ ...me, store_ord: ord('ASP-BN002') });
    ok(/Did you pay ₹799/.test(await top(p)), '1 an unpaid order asks "Did you pay"'); await shot(p, 'bn1');
    await p.click('.oban.open .ob-x'); ok(!await top(p), '2 X closes it'); await go(p); ok(!await top(p), '3 and it does not come back at the next opening'); await p.context().close();
    // 2. waiting: X; then the approval is news again, for one visit
    p = await open({ ...me, store_sent: sent('ASP-BN001', 'pending') });
    ok(/being checked/.test(await top(p)), '4 a payment that waits says so'); await shot(p, 'bn2'); await p.click('.oban.pend .ob-x'); ok(!await top(p), '5 X closes it'); await go(p); ok(!await top(p), '6 it stays closed');
    await go(p, '#/orders'); await wait(400); ok(/being checked/.test(await p.innerText('#ordbox')), '7 My orders still has it');
    await set('ASP-BN001', 'paid'); await go(p, '#/home'); ok(/Subscription approved/.test(await top(p)), '8 the approval is shown'); await shot(p, 'bn3');
    await wait(2800); await p.evaluate(() => { location.hash = '#/orders'; }); await wait(700); await p.evaluate(() => { location.hash = '#/home'; }); await wait(700); ok(/Subscription approved/.test(await top(p)), '9 it stays during this visit'); await go(p); ok(!await top(p) && /Bought/.test(await p.innerText('body')), '10 at the next opening it is gone; the series says Bought');
    await p.evaluate(o => localStorage.setItem('store_ord', JSON.stringify(o)), ord('ASP-BN002')); await go(p); ok(!await top(p), '11 bought: no "Did you pay" for another unpaid order of the same series'); await p.context().close();
    // 3. Shreya: the approval is not on this phone, only the second, unpaid order; the student app is signed in
    p = await open({ ...me, cbt_auth: AUTH, cbt_dev: 'dev-ban0001', store_ord: ord('ASP-BN002') });
    const t = await top(p); ok(!/Did you pay/.test(t) && /Subscription approved/.test(t), '12 signed in: the server says it is bought → "approved", not "Did you pay" (' + t.replace(/\n/g, ' ') + ')'); await wait(1500); await go(p); ok(!await top(p), '13 and that is gone at the next opening');
    await p.context().close();
    // 4. not signed in: a stranger who types the number learns nothing about the other order
    p = await open({ ...me, store_ord: ord('ASP-BN002') }); ok(/Did you pay/.test(await top(p)), '14 without the sign-in nothing about other orders is told'); await p.context().close();
    // 5. refused: one visit on Home, then only in My orders
    await set('ASP-BN001', 'rejected'); p = await open({ ...me, store_sent: sent('ASP-BN001', 'pending') });
    ok(/not approved/.test(await top(p)) && await p.locator('.oban.bad .ob-x').count() > 0, '15 not approved is shown, with an X'); await shot(p, 'bn4'); await wait(1500); await go(p); ok(!await top(p), '16 gone at the next opening');
    await go(p, '#/orders'); ok(/not approved/.test(await p.innerText('#ordbox')), '17 My orders keeps it'); await p.click('#ordbox .oban.bad .ob-m'); await p.waitForSelector('.cko[data-k=bad]'); ok(true, '18 a tap opens the card'); await p.context().close();
    // 6. the open order itself: approved or removed by the admin
    await set('ASP-BN002', 'paid'); p = await open({ ...me, store_ord: ord('ASP-BN002') }); ok(/Subscription approved/.test(await top(p)), '19 the open order was approved: said so'); await p.context().close();
    await q(`delete from public.cbt_store_orders where code = 'ASP-BN002'`); p = await open({ ...me, store_ord: ord('ASP-BN002') }); ok(!await top(p), '20 the open order was removed: nothing'); await p.context().close();
    ok(!errs.length, '21 no page errors ' + errs.join(' | '));
  } catch (e) { ok(false, 'stopped: ' + e.message.slice(0, 300)); }
  await q(`delete from public.cbt_store_orders where code like 'ASP-BN0%'`); await q(`delete from public.cbt_store_items where id = $1`, [U(1)]);
  await br.close(); server.close(); await db.end(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
