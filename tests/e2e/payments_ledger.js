// Payments ledger + Orders verify drawer: by hand (not in CI). Real pages in Chromium, real SQL in the throw-away test database.
// Seeds orders in every status (one duplicate UTR, a coupon, a wallet order) and a hand-added payment, then checks the ledger
// (filters, search, chips, CSV of the filtered view), the tabs shared by Orders and Payments, and the verify drawer. Screenshots in tests/e2e/shots/.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8769, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const db = new Client();
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') { const s = body.toString(), a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a); body = Buffer.from(s.slice(0, a) + s.slice(b + 9)); }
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
  } catch (e) { return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) }); }
}
(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"9.9.9.9","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  const item = (await q(`select id, title from public.cbt_store_items limit 1`))[0];
  await q(`delete from public.cbt_store_orders where code like 'PL-%' or code = 'ASP-TOUR1'`);
  const ins = (code, amt, name, mob, st, utr, ago, extra) => q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, payer, utr, paid_at, created_at, coupon_code, coupon_off, wallet_used) values ($1,$2,$3,$4,$5,$6,$7,$8,$9, ${utr ? `now() - interval '${ago} hours'` : 'null'}, now() - interval '${ago + 1} hours', $10, $11, $12)`,
    [code, item.id, item.title, amt, name, mob, st, utr ? name : '', utr || '', (extra || {}).coupon || null, (extra || {}).off || 0, (extra || {}).wallet || 0]);
  await ins('PL-OK1', 299, 'Ravi Kumar', '9877711111', 'paid', 'UTR111111111111', 2);
  await ins('PL-VER1', 299, 'Asha Verma', '9877722222', 'pending', 'UTR222222222222', 1);
  await ins('PL-VER2', 199, 'Asha Verma', '9877722222', 'pending', 'UTR222222222222', 1, { coupon: 'SAVE100', off: 100 });
  await ins('PL-REJ1', 299, 'Mohit Jain', '9877733333', 'rejected', 'UTR333333333333', 5);
  await ins('PL-UNP1', 299, 'Neha Roy', '9877744444', 'pending', '', 3);
  await ins('PL-WAL1', 0, 'Ravi Kumar', '9877711111', 'paid', '', 30, { wallet: 299 });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const br = await chromium.launch();
  for (const theme of ['light', 'dark']) for (const vw of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const tag = vw.width + 'px ' + theme, phone = vw.width < 500;
    const ctx = await br.newContext({ viewport: vw, acceptDownloads: true });
    await ctx.addInitScript(t => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', JSON.stringify(t)); } catch (e) {} }, theme);
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA) && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u.href), r => r.abort());
    await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
    await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
    const U = x => BASE + 'cp-dt764twzf54s5m.html#/' + x, shot = n => page.screenshot({ path: path.join(__dirname, 'shots', `${n}_${vw.width}_${theme}.png`), fullPage: true });
    const ovf = () => phone ? page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1) : false;

    await page.goto(U('payments')); await page.waitForSelector('.px-row:not(.hd)'); await page.waitForTimeout(700);
    ok(!errs.length && !(await ovf()), tag + ' payments renders, no errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
    if (phone) ok((await page.$$('#px-tabs button')).length === 3, tag + ' phone tabs Ledger | Reports | Not recorded');
    else ok((await page.$$('#ax-tabs a')).length === 2, tag + ' header tabs Orders | Payments');
    ok((await page.$$('#px-kp .kpi')).length === 5, tag + ' five KPI cards');
    const cnt = async seg => +(await page.textContent(`#px-seg [data-v=${seg}] em`));
    ok(await cnt('verify') === 2 && await cnt('rej') === 1 && await cnt('unpaid') === 1, tag + ' status chips count orders (2 to verify, 1 rejected, 1 not paid)');
    ok((await page.textContent('#px-kp')).includes('₹498'), tag + ' To verify KPI sums amount (₹498)');
    await shot('payments');
    await page.click('#px-seg [data-v=verify]'); await page.waitForTimeout(150);
    ok((await page.$$('#px-list .px-row:not(.hd)')).length === 2, tag + ' To verify filter shows 2 rows');
    await page.fill('#px-q', 'SAVE100'); await page.waitForTimeout(400);
    ok((await page.$$('#px-list .px-row:not(.hd)')).length === 1, tag + ' search by coupon finds 1');
    await page.fill('#px-q', 'UTR222222222222'); await page.waitForTimeout(400);
    ok((await page.$$('#px-list .px-row:not(.hd)')).length === 2, tag + ' search by UTR finds both duplicate orders');
    const dl = page.waitForEvent('download');
    await page.evaluate(() => document.querySelector('#ax-ph [data-act=csv]').click());
    const csv = fs.readFileSync(await (await dl).path(), 'utf8');
    ok(/PL-VER1/.test(csv) && /PL-VER2/.test(csv) && !/PL-OK1/.test(csv), tag + ' CSV is the filtered view only');
    await page.click('#px-seg [data-v=all]'); await page.fill('#px-q', ''); await page.waitForTimeout(300);
    if (phone) await page.click('[data-act=filters]');
    await page.click('[data-act=fmeth]'); await page.click('.pop button:has-text("Wallet")'); await page.waitForTimeout(200);
    ok((await page.$$('#px-list .px-row:not(.hd)')).length === 1, tag + ' method filter: Wallet = 1');
    await page.click('[data-act=fclear]'); await page.waitForTimeout(200);
    if (phone) { await page.click('.modal [data-close] >> nth=-1'); await page.waitForTimeout(250); await page.click('[data-act=filters]'); await page.waitForTimeout(250); }
    await page.click('[data-act=ffrom]'); await page.waitForSelector('.modal, .dtp, [data-dtp]', { timeout: 3000 }).catch(() => {}); await shot('payments_datepick'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    if (phone) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }

    // order drawer from the ledger
    await page.click('#px-seg [data-v=verify]'); await page.waitForTimeout(150);
    await page.click('.px-row:not(.hd) >> nth=0'); await page.waitForSelector('.drawer, .drw', { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(500);
    const dtxt = await page.textContent('body');
    ok(/Check before you approve/.test(dtxt) && /also in another order/.test(dtxt) && /Timeline/.test(dtxt), tag + ' order drawer: checklist, duplicate-UTR warning, timeline');
    await shot('order_drawer');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);

    await page.goto(U('orders/verify')); await page.waitForSelector('.oc', { timeout: 5000 }); await page.waitForTimeout(500);
    ok((await page.$$(phone ? '#oc-s button' : '#ax-tabs a')).length === (phone ? 3 : 2) && !errs.length && !(await ovf()), tag + ' orders: tabs, no errors, no overflow' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await shot('orders_verify');
    // reject asks first
    await page.click('[data-act=reject] >> nth=0'); await page.waitForTimeout(300);
    ok(/Reject this payment\?/.test(await page.textContent('body')), tag + ' reject asks for a confirmation');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.click('.modal [data-close], .modal [data-act=no]').catch(() => {});
    errs.length = 0;
    await ctx.close();
  }
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAIL' : '0 FAIL'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
