// Wallets (v147): the store asks to use wallet money before it shows the QR; Admin -> Wallets; an approval never leaves wallet money over by
// mistake. Chromium + the throw-away test database. By hand (not in CI):  PGDATABASE=e2e node tests/e2e/wallets.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8791, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SHOTS = process.env.SHOTS || '';
const db = new Client();
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p === '/store' ? 'store.html' : p);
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


const MOB = '9000000001', CODE = 'AAAA1111', NEW = '9000014799', IT = n => 'cccccccc-0000-0000-0147-00000000000' + n, SER = n => 'aaaaaaaa-0000-0000-0147-00000000000' + n;
const one = async (sql, a) => (await q(sql, a))[0] || {};
const bal = async m => (await one(`select cbt_private.wallet_balance($1) b`, [m || MOB])).b;
const last = (m, n) => one(`select code, amount, wallet_used, status from public.cbt_store_orders where mobile = $1 and item_id = $2 order by created_at desc limit 1`, [m, IT(n)]);
const clean = async () => {
  await q(`delete from public.cbt_store_orders where item_id::text like 'cccccccc-0000-0000-0147-%' or code like 'WL-%'`); await q(`delete from cbt_private.wallet_txn where mobile in ($1, $2)`, [MOB, NEW]);
  await q(`delete from cbt_private.series_access where series_id::text like 'aaaaaaaa-0000-0000-0147-%'`); await q(`delete from cbt_private.students where mobile = $1`, [NEW]);
  await q(`delete from public.cbt_store_items where id::text like 'cccccccc-0000-0000-0147-%'`); await q(`delete from cbt_private.series where id::text like 'aaaaaaaa-0000-0000-0147-%'`);
};
(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.47","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await clean();
  for (const n of [1, 2]) {
    await q(`insert into cbt_private.series (id, title, is_free, active) values ($1, $2, false, true)`, [SER(n), 'Ranker ' + n]);
    await q(`insert into public.cbt_store_items (id, title, price, active, buy_on, series_id) values ($1, $2, 799, true, true, $3)`, [IT(n), 'Ranker ' + n, SER(n)]);
  }
  await q(`update public.cbt_store_settings set upi = 'aspiron@upi', payee = 'Aspiron'`).catch(() => {});
  await q(`insert into cbt_private.wallet_txn (mobile, amount, kind, note) values ($1, 699, 'admin', 'e2e'), ($2, 699, 'admin', 'e2e')`, [MOB, NEW]);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), errs = [];
  const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(700); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const page = async (init, arg, w) => {
    const p = await (await br.newContext({ viewport: { width: w || 390, height: 844 }, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(9000);
    await p.addInitScript(init, arg); await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute); return p;
  };
  const me = a => { try { if (localStorage.getItem('store_me')) return; localStorage.setItem('store_me', JSON.stringify({ name: 'Rahul Sharma', mobile: a.m, course: 'neet', cls: 'Class 12', city: 'Kota' })); localStorage.setItem('cbt_gate', '1');
    if (a.code) { localStorage.setItem('cbt_auth', JSON.stringify({ mobile: a.m, code: a.code })); localStorage.setItem('cbt_dev', JSON.stringify('dev-e2e-w')); } } catch (e) {} };
  const buy = async (p, n) => { await p.goto(BASE + 'store.html#x=' + IT(n)); await p.reload(); await p.locator('#xp [data-buy]:visible').first().click(); };
  let p;
  try {
    p = await page(me, { m: MOB, code: CODE });
    await buy(p, 1); await p.locator('[data-walyes]').waitFor();
    ok(/₹699 in your wallet/.test(await p.innerText('.ov')) && await p.locator('.qrw:visible').count() === 0, '1 store: signed in with ₹699: asked first, no QR with the wrong amount'); await shot(p, 'store_ask');
    await p.click('[data-walyes]'); await p.locator('.qrw:visible').waitFor();
    let o = await last(MOB, 1);
    ok(o.amount === 100 && o.wallet_used === 699 && await bal() === 0 && /₹100/.test(await p.innerText('.ov')), '2 store: used: ₹100 to pay, the wallet is empty at once'); await shot(p, 'store_used');
    await p.locator('[data-wal]').click(); await p.waitForTimeout(900);
    o = await last(MOB, 1);
    ok(o.amount === 799 && o.wallet_used === 0 && await p.locator('.qrw:visible').count() === 1 && await p.locator('[data-walyes]').count() === 0, '3 store: switched off by hand: full price, not asked again');
    await buy(p, 2); await p.locator('[data-walno]').click(); await p.locator('.qrw:visible').waitFor();
    ok((await last(MOB, 2)).amount === 799 && await bal() === 699, '4 store: "Keep it": full price, the money stays');
    await p.goto(BASE + 'store.html#/me'); await p.reload(); await p.waitForTimeout(1500);
    const tile = await p.evaluate(() => { const b = [...document.querySelectorAll('.pr-tile')].find(x => /Wallet/.test(x.innerText)); return b ? b.innerText : 'no tile'; });
    ok(/699/.test(tile), '5 store: the profile shows ₹699 without opening the wallet page (' + tile.replace(/\s+/g, ' ') + ')');
    p = await page(me, { m: NEW }); await buy(p, 1); await p.locator('.wsi').waitFor(); const ot = await p.innerText('.ov');
    ok(/Sign in to the app/.test(ot) && !/699/.test(ot), '6 store: not signed in: a hint to sign in, the balance is not shown');

    await q(`delete from public.cbt_store_orders where item_id::text like 'cccccccc-0000-0000-0147-%'`);
    await q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, list_price, name, mobile, status, payer, utr, paid_at) values ('WL-A', $1, 'Ranker 1', 799, 799, 'Rahul Sharma', $3, 'paid', 'R', 'UTR147901', now()), ('WL-B', $2, 'Ranker 2', 799, 799, 'New Kid', $4, 'pending', 'N', 'UTR147902', now())`, [IT(1), IT(2), MOB, NEW]);
    p = await page(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} });
    await p.goto(BASE + 'cp-dt764twzf54s5m.html#/orders'); await p.waitForSelector('#lg-p'); await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#oc-k .kpi');
    await shot(p, 'orders_tabs'); await p.locator('#ax-page a[href="#/wallets"]:visible, #ax-tabs a[href="#/wallets"]:visible').first().click(); await p.waitForSelector('#wl-l'); ok(true, '6b admin: Wallets opens from the row Orders / Payments / Wallets');
    const lost = await p.evaluate(async () => { const t = await (await fetch('cx/shell.js')).text(), menu = t.slice(t.indexOf('const DEPTS'), t.indexOf('const DSUB')); return Object.values(AX.mods).filter(m => m.nav !== false && !menu.includes("'#/" + m.id + "'")).map(m => m.id); });
    ok(!lost.length, '6c admin: every page is in the menu' + (lost.length ? ' (missing: ' + lost + ')' : ''));
    const row = m => p.locator('.wl').filter({ has: p.locator(`[data-m="${m}"]`) });
    let t = await row(MOB).innerText(), t2 = await row(NEW).innerText();
    ok(/₹699/.test(t) && /WL-A/.test(t) && /Not used on an order/.test(t) && /No login yet/.test(t2) && /WL-B/.test(t2), '7 admin: who has money, the order bought without it, and who has no login'); await shot(p, 'admin_wallets');
    await row(MOB).locator('[data-act="take"]').click(); await p.locator('.oc-opt').first().waitFor(); await shot(p, 'admin_ask');
    await p.locator('.oc-opt').filter({ hasText: '₹100 came' }).click(); await p.waitForTimeout(1200);
    o = await one(`select amount, wallet_used from public.cbt_store_orders where code = 'WL-A'`);
    ok(o.amount === 100 && o.wallet_used === 699 && await bal() === 0, '8 admin: "₹100 came": ₹699 leaves the wallet, the order is ₹100 + wallet ₹699');
    await p.locator('.wl-s [data-k="used"]').click(); ok(/used ₹699/.test(await row(MOB).innerText()) && !/WL-A/.test(await row(MOB).innerText()), '9 admin: now in the list Used');
    await p.locator('.wl-s [data-k="left"]').click(); await row(NEW).locator('[data-act="login"]').click(); await p.getByRole('button', { name: 'Make the login' }).last().click(); await p.locator('.code-big').waitFor(); await p.waitForTimeout(1500);
    ok(await p.locator('.code-big').count() === 1, '10a admin: the new code stays on the screen while the list behind it is refreshed');
    ok((await one(`select count(*)::int c from cbt_private.students where mobile = $1`, [NEW])).c === 1 && (await one(`select count(*)::int c from cbt_private.series_access a join cbt_private.students s on s.id = a.student_id where s.mobile = $1`, [NEW])).c === 0, '10 admin: Make login makes the account and opens no series'); await shot(p, 'admin_login');
    await p.locator('[data-close]').last().click(); await p.waitForTimeout(800);
    const approve = () => p.evaluate(async () => { AX.sto.changed(); await AX.sto.load(true); AX.sto.approve('WL-B'); });
    await approve(); await p.locator('.oc-opt').filter({ hasText: '₹100 came' }).waitFor(); await p.locator('.modal [data-close]').last().click(); await p.waitForTimeout(500);
    ok((await one(`select status from public.cbt_store_orders where code = 'WL-B'`)).status === 'pending' && await bal(NEW) === 699, '11 approve: asked about the wallet; Cancel changes nothing');
    await approve(); await p.locator('.oc-opt').filter({ hasText: '₹100 came' }).click(); await p.locator('.oc-opt').filter({ hasText: 'Keep the current code' }).click(); await p.getByText('Wallet checked, order marked paid').waitFor();
    o = await one(`select status, amount, wallet_used from public.cbt_store_orders where code = 'WL-B'`);
    ok(o.status === 'paid' && o.amount === 100 && o.wallet_used === 699 && await bal(NEW) === 0, '12 approve: ₹100 came: approved, the wallet is empty'); await p.locator('[data-close]').last().click(); await p.waitForTimeout(600);
    await row(NEW).count(); await p.locator('.wl-s [data-k="used"]').click(); await row(NEW).locator('[data-act="adj"]').click(); await p.fill('#af [name="amount"]', '50'); await p.locator('.modal [data-act="ok"]').click(); await p.waitForTimeout(1200);
    ok(await bal(NEW) === 50 && /₹50/.test(await row(NEW).innerText()), '13 admin: added here; the list shows it at once');
    await row(NEW).locator('[data-act="adj"]').click(); await p.locator('.modal').getByText('− Remove money', { exact: true }).click(); await p.fill('#af [name="amount"]', '50'); await p.locator('.modal [data-act="ok"]').click(); await p.waitForTimeout(1200);
    ok(await bal(NEW) === 0, '14 admin: removed here');
    await row(NEW).locator('[data-act="hist"]').click(); await p.getByText('Orders paid with the wallet').waitFor(); ok(true, '15 admin: History opens');
    // Store -> Add from your series: "Adding 1/1…" stands beside the turning circle, not inside it (27 Dec)
    await q(`insert into cbt_private.series (title, is_free, active) select 'WL PICK SERIES', false, true where not exists (select 1 from cbt_private.series where title = 'WL PICK SERIES')`); await q(`delete from public.cbt_store_items where title = 'WL PICK SERIES'`);
    await p.evaluate(() => { location.hash = '#/store/items'; }); await p.reload(); await p.waitForSelector('#ax-ph [data-act=pick]'); await p.click('#ax-ph [data-act=pick]'); await p.waitForSelector('#pk');
    await p.evaluate(() => document.querySelectorAll('#pk .st-pk').forEach(l => { const on = l.innerText.includes('WL PICK SERIES'); l.querySelector('input[type=checkbox]').checked = on; if (on) l.querySelector('input[name^=pp_]').value = '0'; }));
    await p.evaluate(() => { const f = AX.api.call; AX.api.call = async (...a) => { if (a[1] === 'save_item') await new Promise(r => setTimeout(r, 900)); return f(...a); }; });
    await p.click('.modal [data-act=go]'); await p.waitForFunction(() => /Adding 1/.test((document.querySelector('.modal [data-act=go]') || {}).innerText || ''));
    const sp = await p.evaluate(() => { const b = document.querySelector('.modal [data-act=go]'); return { in: b.querySelector('.spin').textContent, all: b.innerText.trim() }; }); await shot(p, 'adding');
    ok(sp.in === '' && sp.all === 'Adding 1/1…', '14 store: the text beside the turning circle does not turn (' + JSON.stringify(sp) + ')');
    await p.waitForSelector('#pk', { state: 'detached' }); await q(`delete from public.cbt_store_items where title = 'WL PICK SERIES'`); await q(`delete from cbt_private.series where title = 'WL PICK SERIES'`);
    ok(!errs.length, '16 no page errors ' + errs.join(' | '));
  } catch (e) { ok(false, 'stopped: ' + e.message.split('\n').slice(0, 4).join(' ')); if (p) await shot(p, 'stop'); }
  await clean(); await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
