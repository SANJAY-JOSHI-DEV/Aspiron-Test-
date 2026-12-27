// Wallet orders in the admin console (9.6): undo / reject / delete ask to close the series too; a wallet order whose money is
// gone unlocks nothing. Chromium + the throw-away test database. By hand (not in CI):  PGDATABASE=e2e node tests/e2e/wallet_close.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8783, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SHOTS = process.env.SHOTS || '';
const db = new Client();
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') { const s = body.toString(), a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a); body = Buffer.from(s.slice(0, a) + s.slice(b + 9)); }   // test only: no admin key gate
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});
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
    if (!/does not exist/.test(e.message)) console.log('SQL ERROR in', fn, ':', e.message);
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) });
  }
}

const MOB = '9000000145', ST = 'bbbbbbbb-0000-0000-0145-000000000001', SER = n => 'aaaaaaaa-0000-0000-0145-00000000000' + n, IT = n => 'cccccccc-0000-0000-0145-00000000000' + n;
const has = async n => (await q(`select count(*)::int c from cbt_private.series_access where series_id = $1 and student_id = $2`, [SER(n), ST]))[0].c === 1;
const bal = async () => (await q(`select cbt_private.wallet_balance($1) b`, [MOB]))[0].b;
const status = async c => ((await q(`select status from public.cbt_store_orders where code = $1`, [c]))[0] || {}).status;
const clean = async () => {
  await q(`delete from public.cbt_store_orders where mobile = $1 or code like 'WCF-%'`, [MOB]); await q(`delete from cbt_private.wallet_txn where mobile = $1`, [MOB]);
  await q(`delete from cbt_private.series_access where student_id = $1`, [ST]); await q(`delete from cbt_private.students where id = $1 or mobile = $2`, [ST, MOB]);
  await q(`delete from public.cbt_store_items where id::text like 'cccccccc-0000-0000-0145-%'`); await q(`delete from cbt_private.series where id::text like 'aaaaaaaa-0000-0000-0145-%'`);
};
(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.45","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await clean();
  for (const n of [1, 2]) {
    await q(`insert into cbt_private.series (id, title, is_free, active) values ($1, $2, false, true)`, [SER(n), 'Wallet Series ' + n]);
    await q(`insert into public.cbt_store_items (id, title, price, active, buy_on, series_id) values ($1, $2, 100, true, true, $3)`, [IT(n), 'Wallet Series ' + n, SER(n)]);
  }
  await q(`insert into cbt_private.students (id, name, mobile, status, salt, code_hash) values ($1, 'Wallet Kid', $2, 'approved', 's', 'x')`, [ST, MOB]);
  await q(`insert into cbt_private.wallet_txn (mobile, amount, kind, note) values ($1, 100, 'admin', 'e2e')`, [MOB]);
  const order = (code, n, st) => q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, payer, paid_at, wallet_used) values ($1, $2, $3, 0, 'Wallet Kid', $4, $5, 'Wallet balance', now(), 100)`, [code, IT(n), 'Wallet Series ' + n, MOB, st]);
  await order('WC-A', 1, 'pending');
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), errs = [];
  try {
    const p = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} });
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p.goto(BASE + 'cp-dt764twzf54s5m.html'); await p.waitForSelector('#lg-p');
    await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#ax-page');
    const run = async (fn, arg) => { await p.evaluate(async () => { AX.sto.changed(); await AX.sto.load(true); }); p.evaluate(([f, a]) => { new Function('S', 'a', f)(AX.sto, a); }, [fn, arg]); };
    const list = async seg => { await p.evaluate(() => AX.sto.changed()); await p.goto(BASE + 'cp-dt764twzf54s5m.html#/orders/' + seg); await p.reload(); await p.waitForSelector('#ax-page'); };
    const act = async (seg, a, code) => { await list(seg); await p.locator(`[data-act="${a}"][data-code="${code}"]`).first().click({ timeout: 15000 }); await p.waitForTimeout(400); };
    const pick = async t => { await p.locator('.oc-opt').filter({ hasText: t }).first().click({ timeout: 8000 }); await p.waitForTimeout(900); };
    const shut = async () => { await p.locator('[data-close]').last().click(); await p.waitForTimeout(400); };

    await run(`S.approve(a)`, 'WC-A'); await pick('Keep the current code');
    await p.getByText('Wallet checked, order marked paid').waitFor({ timeout: 8000 });
    ok(await status('WC-A') === 'paid' && await has(1) && await bal() === 0, '1 normal: a wallet order is approved, the series opens, the wallet is empty'); await shut();

    await order('WC-B', 2, 'pending');   // the same ₹100 again
    await run(`S.approve(a)`, 'WC-B'); await pick('Keep the current code');
    await p.getByText('so nothing was unlocked').waitFor({ timeout: 8000 });
    ok(await status('WC-B') === 'pending' && !(await has(2)), '2 the wallet money is gone: not approved and nothing is unlocked'); await shut();
    await q(`delete from public.cbt_store_orders where code = 'WC-B'`);

    await act('done', 'undo', 'WC-A');
    ok(await p.locator('.oc-opt').count() === 2, '3 Undo asks: close the series or keep it');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'wallet_undo.png') }); }
    await pick('keep the series open');
    ok(await status('WC-A') === 'pending' && await has(1), '4 Undo + keep: the order is pending, the series stays');
    await act('verify', 'reject', 'WC-A'); await pick('Reject and close');
    ok(await status('WC-A') === 'rejected' && !(await has(1)) && await bal() === 100, '5 Reject + close: the money is back and the series is closed');

    await q(`delete from public.cbt_store_orders where code = 'WC-A'`); await order('WC-C', 1, 'paid'); await q(`insert into cbt_private.series_access (student_id, series_id) values ($1, $2)`, [ST, SER(1)]);
    await run(`S.deleteOrder(a)`, 'WC-C'); await p.locator('.oc-opt').first().waitFor(); await shut();
    ok(await status('WC-C') === 'paid' && await has(1), '6 Cancel changes nothing');
    await run(`S.deleteOrder(a)`, 'WC-C'); await pick('Delete order and close');
    ok(!(await status('WC-C')) && !(await has(1)) && await bal() === 100, '7 Delete + close: the money is back and the series is closed');

    await order('WC-D', 1, 'paid'); await q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, payer, utr) values ('WC-E', $1, 'Wallet Series 1', 100, 'Wallet Kid', $2, 'paid', 'K', 'UTR1450001')`, [IT(1), MOB]);
    await q(`insert into cbt_private.series_access (student_id, series_id) values ($1, $2)`, [ST, SER(1)]);
    await run(`S.deleteOrder(a)`, 'WC-D'); await p.getByText('Delete order WC-D?').waitFor();
    ok(await p.locator('.oc-opt').count() === 0, '8 another approved order pays for the same series: closing it is not offered');
    await p.goto(BASE + 'cp-dt764twzf54s5m.html#/students'); await p.reload(); await p.waitForSelector('#sx-q');
    await q(`update public.cbt_store_orders set code = 'ASP-85F5E' where code = 'WC-D'`); await p.evaluate(() => AX.sto.changed()); await p.waitForTimeout(1200);
    const find = async t => { await p.fill('#sx-q', t); await p.waitForTimeout(700); return p.evaluate(() => (document.getElementById('ax-page').innerText.match(/Wallet Kid/g) || []).length > 0 && !/Rahul Sharma/.test(document.getElementById('ax-page').innerText)); };
    ok(await find('ASP-85F5E') && await find('85f5e') && await find('asp-85f5') && !(await find('ASP-99999')), '10 Students: the search finds the student by order code');
    ok(await find('Wallet Kid') && await find('9000000145'), '11 Students: name and mobile search as before');
    ok((await p.evaluate(async () => (await AX.mods.students.search('85f5e')).length).catch(e => 'n/a ' + e.message.slice(0, 60))) !== 0, '12 the top search finds the student too');
    // v145: 320 newer orders; an old order that is paid now still shows, and an old one is found by its code
    await q(`insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, created_at) select 'WCF-' || g, 'Filler', 10, 'Filler', '9000014500', 'pending', now() + interval '1 minute' from generate_series(1, 320) g`);
    await q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, payer, utr, paid_at, created_at) values ('ASP-0LD01', $1, 'Wallet Series 2', 799, 'Wallet Kid', $2, 'pending', 'K', 'UTR145111', now(), now() - interval '30 days'),
      ('ASP-0LD02', $1, 'Wallet Series 2', 799, 'Wallet Kid', $2, 'rejected', 'K', 'UTR145112', now(), now() - interval '31 days')`, [IT(2), MOB]);
    await list('verify');
    ok(await p.locator('[data-act="approve"][data-code="ASP-0LD01"]').first().waitFor({ timeout: 8000 }).then(() => true, () => false), '13 an old order that is paid now shows under Payment done');
    await list('all'); await p.fill('#oc-q', 'ASP-0LD02'); await p.waitForTimeout(1800);
    ok(await p.locator('[data-code="ASP-0LD02"]').count() > 0, '14 Orders: the search finds an old order');
    await p.goto(BASE + 'cp-dt764twzf54s5m.html#/students'); await p.reload(); await p.waitForSelector('#sx-q'); await p.fill('#sx-q', '0ld02'); await p.waitForTimeout(1800);
    ok(await p.evaluate(() => /Wallet Kid/.test(document.getElementById('ax-page').innerText)), '15 Students: an old order code finds the student');
    ok(!errs.length, '9 no page errors ' + errs.join(' | '));
  } catch (e) { ok(false, 'stopped: ' + e.message.split('\n')[0]); if (SHOTS) { const pg = br.contexts()[0].pages()[0]; await pg.screenshot({ path: path.join(SHOTS, 'stop.png') }); } }
  await clean(); await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
