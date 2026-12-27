// Full-screen pages of the Orders and Payments tiles (v146): every order counts (not only the latest 300), any dates, the list with
// the exact time, an order opens. Chromium + the throw-away test database. By hand (not in CI):  PGDATABASE=e2e node tests/e2e/money_full.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8784, BASE = `http://127.0.0.1:${PORT}/`;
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

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.46","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await q(`delete from public.cbt_store_orders`);
  await q(`insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, created_at) select 'MF-U' || g, 'NEET Series', 100, 'Unpaid ' || g, '9000014600', 'pending', now() - g * interval '10 minutes' from generate_series(1, 400) g`);
  await q(`insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, payer, utr, coupon_code, coupon_off, paid_at, created_at)
    select 'MF-P' || g, case when g % 2 = 0 then 'JEE Series' else 'NEET Series' end, 749, 'Paid ' || g, '9000014601', 'paid', 'P', 'UTRP' || g, 'SAVE50', 50, now() - g * interval '1 day', now() - g * interval '1 day' - interval '1 hour' from generate_series(10, 49) g`);
  await q(`insert into public.cbt_store_orders (code, item_title, amount, name, mobile, status, payer, utr, paid_at, created_at)
    select 'MF-R' || g, 'NEET Series', 200, 'Rejected ' || g, '9000014602', 'rejected', 'R', 'UTRR' || g, now() - (20 + g) * interval '1 day', now() - (20 + g) * interval '1 day' from generate_series(1, 7) g`);
  // MF-P10: the same ₹749 paid as ₹50 by UPI + ₹699 from the wallet; every total stays the same
  await q(`update public.cbt_store_orders set amount = 50, wallet_used = 699 where code = 'MF-P10'`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), errs = [];
  try { for (const [w, hh, theme] of [[390, 844, 'light'], [390, 844, 'dark'], [1280, 860, 'light']]) {
    const tag = w + ' ' + theme + ': ', p = await (await br.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: 'Asia/Kolkata' })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(t => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', JSON.stringify(t)); } catch (e) {} }, theme);
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    let ranges = 0; await p.route(SUPA + '/rest/v1/rpc/**', r => { if (/"range"/.test(r.request().postData() || '')) ranges++; return rpcRoute(r); });
    await p.goto(BASE + 'cp-dt764twzf54s5m.html'); await p.waitForSelector('#lg-p'); await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#ax-page');
    const shot = n => SHOTS ? p.screenshot({ path: path.join(SHOTS, `${n}_${w}_${theme}.png`) }) : null;
    const full = () => p.locator('.modal.full'), txt = () => full().innerText(), shut = async () => { await p.locator('.modal.full [data-close]').first().click(); await p.waitForTimeout(300); };
    const tile = async k => { await p.locator(`[data-sheet="${k}"]`).first().click(); await full().waitFor({ timeout: 5000 }); await p.waitForTimeout(400); };
    const range = async v => { await p.locator(`.modal.full [data-cp="r"][data-v="${v}"]`).click(); await p.waitForTimeout(150); };

    await p.goto(BASE + 'cp-dt764twzf54s5m.html#/payments'); await p.waitForSelector('#px-kp .kpi'); await p.waitForTimeout(1200);
    const kp = await p.textContent('#px-kp');
    ok(kp.includes('₹2,000 coupons'), tag + '1 Wallet & coupons counts all 40 approved orders (₹2,000)');
    ok(/Rejected7₹1,400/.test(kp.replace(/\s+/g, '')) || /Rejected\s*7/.test(kp), tag + '2 Rejected counts all 7');
    await tile('pay-off'); await range('a');
    const b = await full().boundingBox();
    ok(b.x === 0 && b.y === 0 && b.width === w && b.height === hh, tag + '3 the page is full screen');
    ok((await txt()).includes('₹2,699') && /41 entries/.test(await txt()), tag + '4 All: ₹2,000 coupons + ₹699 wallet in 41 entries');
    ok(/\d{1,2}:\d\d:\d\d/.test(await p.locator('.cp-le .w').first().innerText()), tag + '5 the list shows the time with seconds');
    await shot('pay_off_all');
    ok(await p.locator('.modal.full .m-h > :first-child').getAttribute('aria-label') === 'Back' && await p.locator('.modal.full .cp-v em, .modal.full .cp-s').count() === 0, tag + '5b back button at the left; no percentage, no totals box');
    await p.click('.cp-dots'); await p.waitForTimeout(250); await p.getByText('Table', { exact: true }).last().click(); await p.waitForTimeout(250);
    ok(await p.locator('.cp-tb button').count() > 0 && await p.locator('.cp-b .bc').count() > 0, tag + '5c three dots: Table, with the bars still on top');
    { const dl = p.waitForEvent('download', { timeout: 5000 }); await p.locator('.cp-csv').first().click(); ok(/\.csv$/.test((await dl).suggestedFilename()), tag + '5d the download button gives the CSV'); }
    await p.click('.cp-dots'); await p.waitForTimeout(250); await p.getByText('Line', { exact: true }).last().click(); await p.waitForTimeout(250);
    await range('m'); const mTot = await p.locator('.cp-v b').first().innerText();
    ok(mTot === '₹1,699', tag + '6 1M: 20 coupons + the ₹699 wallet (' + mTot + ')');
    if (theme === 'light' && w < 500) { const box = await p.locator('.cp-b svg').boundingBox(); await p.mouse.click(box.x + box.width * .45, box.y + 80); await p.waitForTimeout(200);
      ok(/1 entry|0 entries/.test(await p.locator('.cp-lh').innerText()) && await p.locator('.cp-l [data-cp="clr"]').count() === 1, tag + '7 a tap on the chart lists only that day'); await shot('pay_off_day');
      await p.locator('.cp-l [data-cp="clr"]').click(); }
    await range('c'); const dts = p.locator('.modal.full input[type=date]'); const d = n => { const t = new Date(Date.now() + 198e5 - n * 864e5); return t.toISOString().slice(0, 10); };
    await dts.nth(0).fill(d(12)); await p.waitForTimeout(100); await p.locator('.modal.full input[type=date]').nth(1).fill(d(10)); await p.waitForTimeout(200);
    ok((await p.locator('.cp-v b').first().innerText()) === '₹849', tag + '8 own dates: 3 days = ₹150 + ₹699');
    ok(await p.evaluate(() => document.querySelector('.modal.full .m-b').scrollWidth <= innerWidth), tag + '9 nothing is wider than the screen');
    await p.locator('.cp-le [data-cp="open"]').first().click(); await p.waitForTimeout(500);
    if (w < 700) { const b = await p.locator('.drawer').last().evaluate(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, innerWidth - r.right, innerHeight - r.bottom, parseFloat(getComputedStyle(e).borderTopLeftRadius)].map(Math.round).join(); }); ok(b === '0,0,0,0,0', tag + '10a on a phone the order fills the screen, no gap at the sides (' + b + ')'); await shot('order'); }
    ok(/Order MF-P1[012]/.test(await p.locator('.drawer').last().innerText()), tag + '10 a row opens the order'); await p.locator('.drawer [data-close]').last().click(); await p.waitForTimeout(300);
    await shut();
    await tile('pay-all'); await range('a'); ok((await txt()).includes('₹29,960') && (await txt()).includes('₹50 paid + ₹699 from wallet'), tag + '11 Total collected: ₹29,960; ₹50 by UPI + ₹699 from the wallet counts as ₹749'); await shot('pay_all'); await shut();
    await tile('pay-rej'); await range('a'); ok(/7 entries/.test(await txt()), tag + '12 Rejected: 7 entries');
    await p.click('#cp-go'); await p.waitForTimeout(400); ok(await p.locator('.modal.full').count() === 0 && await p.locator('#px-list .px-row:not(.hd)').count() === 7, tag + '13 the button opens the ledger with those 7');
    await shot('payments');

    await q(`delete from public.cbt_payments where note = 'MF hand'`); await q(`insert into cbt_private.students (name, mobile, status) select 'MF Hand', '9000014699', 'approved' where not exists (select 1 from cbt_private.students where mobile = '9000014699')`); await q(`insert into public.cbt_payments (student_id, amount, paid_on, method, note) select id, 500, current_date - 1, 'upi', 'MF hand' from cbt_private.students where mobile = '9000014699'`); await p.evaluate(() => AX.cache.drop('payments'));
    await p.goto(BASE + 'cp-dt764twzf54s5m.html#/orders/all'); await p.waitForSelector('#oc-k .kpi'); await p.waitForTimeout(1200);
    const sum = await p.textContent('#oc-sum');
    ok(/447/.test(sum) && /29,960/.test(sum) && !/latest 300/.test(sum), tag + '14 Orders: all 447 orders and ₹29,960');
    for (const [k, n] of [['or-all', 447], ['or-unpaid', 400], ['or-paid', 40], ['or-rej', 7]]) { await tile(k); await range('a'); ok((await txt()).includes(n + ' entries'), tag + '15 ' + k + ': ' + n); if (k === 'or-all') await shot('or_all'); await shut(); }
    await tile('or-done'); await range('a'); { const t = await txt(); ok(t.includes('Total collected') && t.includes('₹30,460') && t.includes('₹50 paid + ₹699 from wallet') && /Added by you/.test(t), tag + '15b Orders: Total collected counts the payments added by hand, like the Payments page'); } await shot('or_done'); await shut();
    await q(`delete from public.cbt_payments where note = 'MF hand'`); await q(`delete from cbt_private.students where mobile = '9000014699'`); await p.evaluate(() => AX.cache.drop('payments'));
    ok(ranges === 1, tag + '16 the full list was asked only once for both pages (' + ranges + ')');
    // v149: the second opening asks only for what changed; the kept copy is locked and "Sign out" deletes it
    { const got = []; p.on('response', async r => { if (/"sync"/.test(r.request().postData() || '')) { try { const t = await r.text(); got.push([t.length, Object.keys(JSON.parse(t).groups || {}).length]); } catch (e) {} } });
      const again = async () => { got.length = 0; await p.goto(BASE + 'cp-dt764twzf54s5m.html#/orders/all'); await p.reload(); await p.waitForSelector('#oc-k .kpi'); await p.waitForFunction(() => /447/.test((document.querySelector('#oc-sum') || {}).textContent || '')); await p.waitForTimeout(300); return got.slice(); };
      const g1 = await again(); ok(g1.length === 1 && g1[0][1] === 0 && g1[0][0] < 400, tag + '19 opened again: all 447 orders, only ' + JSON.stringify(g1) + ' came from the server');
      await q(`update public.cbt_store_orders set name = 'New name' where code = 'MF-U5'`); const g2 = await again();
      ok(g2.length === 1 && g2[0][1] === 1 && await p.evaluate(async () => (await AX.sto.all()).find(o => o.code === 'MF-U5').name) === 'New name', tag + '20 one order changed: only its group came ' + JSON.stringify(g2));
      const kept = await p.evaluate(async () => new TextDecoder().decode(await (await (await caches.open('cx-orders-v1')).match('/__cx/orders')).arrayBuffer())); ok(kept.length > 1000 && !/MF-U|90000146|New name/.test(kept), tag + '21 the copy on the phone cannot be read');
      await p.evaluate(async () => { const c = await caches.open('cx-orders-v1'), r = await c.match('/__cx/orders'), b = new Uint8Array(await r.arrayBuffer()); b[40] ^= 1; await c.put('/__cx/orders', new Response(b, { headers: { 'x-h': r.headers.get('x-h') } })); });
      const g3 = await again(); ok(g3.length === 2 && g3[1][1] > 50, tag + '22 a broken copy: everything is read again');
      await p.evaluate(() => AX.sto.forget()); ok(!await p.evaluate(() => caches.has('cx-orders-v1')), tag + '23 forget deletes the copy'); await q(`update public.cbt_store_orders set name = 'Unpaid 5' where code = 'MF-U5'`); }
  }
    // chart.js missing or an old copy on the phone: Orders and Payments still open
    const nc = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await nc.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} });
    await nc.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await nc.route(SUPA + '/rest/v1/rpc/**', rpcRoute); await nc.route('**/cx/chart.js*', r => r.abort());
    await nc.goto(BASE + 'cp-dt764twzf54s5m.html#/orders/all'); await nc.waitForSelector('#lg-p'); await nc.fill('#lg-p', 'OwnerPass2026x'); await nc.click('#lg-go'); const o1 = await nc.waitForSelector('#oc-k .kpi', { timeout: 9000 }).then(() => 1, () => 0);
    await nc.evaluate(() => { location.hash = '#/payments'; }); await nc.waitForTimeout(3000);
    ok(o1 && !/hit a problem/.test(await nc.innerText('#ax-page')), '18 without chart.js the Orders and Payments pages still open');
    ok(!errs.length, '17 no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } catch (e) { console.log('FAIL stopped:', e.message.slice(0, 400)); fails++; }
  await q(`delete from public.cbt_store_orders where code like 'MF-%'`);
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
