// v139: a free gift with a series. The owner makes the offer in the admin panel, a student taps Buy now, adds one gift in the
// window and pays, the owner approves, and both series are open. Also: the window does not come back, no extra calls, the end time.
// Run by hand: PGDATABASE=e2e node tests/e2e/gift.js (needs a fresh tests/db/build.sh database). SHOTS=dir DPR=2 DARK=1 for screenshots.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8779, BASE = `http://127.0.0.1:${PORT}/`;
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
const S = [['NEET Ranker Test Series', 999, 2499, ['20 full syllabus tests', 'NTA pattern, 180 questions each', 'All India rank']], ['NEET Biology Pro Test Series', 499, 999, ['Chapter-wise tests', 'NCERT line by line', 'Detailed solutions']],
  ['NEET Physics Booster Series', 399, 799, ['Topic-wise numericals', 'Step by step solutions']], ['NEET Chemistry NCERT Series', 399, 799, ['Organic, inorganic, physical', 'Assertion and reason questions']]];
(async () => {
  await db.connect(); await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.9"}', false)`);
  await q(`delete from cbt_private.settings where key = 'admin_gate'`); await q(`delete from cbt_private.rate_hits`);
  await q(`delete from public.cbt_store_orders where mobile = $1`, [MOB]); await q(`delete from cbt_private.students where mobile = $1`, [MOB]);
  await q(`delete from public.cbt_store_items where id::text like '13913913-%'`); await q(`delete from cbt_private.series where id::text like '13913913-%'`);
  for (let i = 0; i < 4; i++) {
    await q(`insert into cbt_private.series(id, title, active, is_free) values ($1, $2, true, false)`, [V(i + 1), S[i][0]]);
    await q(`insert into public.cbt_store_items(id, title, price, mrp, active, series_id, features, sort_order, course) values ($1, $2, $3, $4, true, $5, $6, $7, 'neet')`, [U(i + 1), S[i][0], S[i][1], S[i][2], V(i + 1), JSON.stringify(S[i][3]), i - 20]);
  }
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), errs = [];
  const ctx = async (w, h) => { const c = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +process.env.DPR || 1, isMobile: w < 700, hasTouch: w < 700, colorScheme: process.env.DARK ? 'dark' : 'light' });
    await c.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => { const u = r.request().url(), f = FC && path.join(FC, require('crypto').createHash('md5').update(u).digest('hex'));
      return f && fs.existsSync(f) ? r.fulfill({ status: 200, contentType: u.includes('googleapis') ? 'text/css' : 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(f) }) : r.abort(); });
    await c.route(SUPA + '/rest/v1/rpc/**', rpcRoute); const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); return p; };
  const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await wait(700); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  // ---------- the owner makes the offer ----------
  const a = await ctx(430, 900);
  await a.goto(BASE + 'cp-dt764twzf54s5m.html'); await a.waitForSelector('#lg-p'); await a.fill('#lg-p', 'OwnerPass2026x'); await a.click('#lg-go'); await a.waitForSelector('#ax-page');
  await a.evaluate(() => { location.hash = '#/offers/gift'; }); await a.waitForSelector('[data-act=gnew]'); await shot(a, 'a1-empty');
  await a.click('[data-act=gnew]'); await a.waitForSelector('#gf');
  await a.click('[data-act=save]'); ok(/Tick at least one series/.test(await a.innerText('#gf [data-err=item]')), 'admin: nothing ticked is refused');
  await a.check(`[name="m_${U(1)}"]`); for (const n of [2, 3, 4]) await a.check(`[name="g_${U(n)}"]`);
  await a.click('[data-act=days][data-n="2"]'); await a.selectOption('#gf-pick', '1'); await shot(a, 'a2-form');
  await a.click('[data-act=save]'); await a.waitForSelector('[data-act=gedit]'); await shot(a, 'a3-saved');
  const g = (await q(`select cardinality(gifts) n, label, ends_at > now() + interval '20 hours' far from cbt_private.store_gifts where item_id = $1`, [U(1)]))[0];
  ok(g && g.n === 3 && g.label === 'Christmas gift' && g.far, 'admin: the offer is saved with 3 gifts');
  // ---------- the student ----------
  const p = await ctx(390, 844); p.context().on('page', np => np.close().catch(() => {}));
  await p.addInitScript(m => { if (!localStorage.getItem('store_me')) localStorage.setItem('store_me', JSON.stringify({ name: 'Aryan Sharma', mobile: m, course: 'neet' })); }, MOB);
  calls.length = 0; await p.goto(BASE + 'store.html'); await p.waitForSelector(`#p_${U(1)}`); await wait(1500);
  ok(calls.filter(x => x === 'cbt_store_gifts').length === 1 && !calls.includes('cbt_store_coupons_public'), 'store: the gift list took the place of an unused call (no extra call)');
  ok(await p.isVisible(`#p_${U(1)} .gf-tag`) && !(await p.$(`#p_${U(2)} .gf-tag`)), 'store: only the series with an offer says "+ 1 series free"');
  await p.$eval(`#p_${U(1)}`, e => e.scrollIntoView({ block: 'center' })); await shot(p, 's1-card');
  calls.length = 0; await p.click(`#p_${U(1)} [data-buy]`); await p.waitForSelector('.modal.gf'); await shot(p, 's2-window');
  ok(!calls.length, 'the gift window opens without any call');
  ok(await p.$$eval('.gf-r', L => L.length) === 3 && await p.isDisabled('[data-gpay]'), 'three gifts, and Pay waits for a choice');
  await p.click(`[data-gid="${U(2)}"] [data-gdet]`); await wait(500); ok(/NCERT line by line/.test(await p.innerText(`[data-gid="${U(2)}"] .gf-x`)), 'Details open inside the window'); await shot(p, 's3-details');
  await p.click(`[data-gadd="${U(2)}"]`); await p.click(`[data-gadd="${U(3)}"]`); ok(await p.$$eval('.gf-r.on', L => L.map(x => x.dataset.gid).join()) === U(3), 'only one gift at a time');
  await p.click(`[data-gadd="${U(2)}"]`); await shot(p, 's4-added');
  await p.click('[data-gpay]'); await p.waitForSelector('[data-scrnext], .ck-pay'); if (await p.$('[data-scrnext]')) await p.click('[data-scrnext]'); await p.waitForSelector('.ck-pay');
  ok(calls.filter(x => x === 'cbt_store_gift').length === 1, 'one small call saves the choice');
  ok(/NEET Biology Pro/.test(await p.innerText('.gf-ln')), 'the pay page shows the gift'); await shot(p, 's5-pay');
  let o = (await q(`select * from public.cbt_store_orders where mobile = $1`, [MOB]));
  ok(o.length === 1 && o[0].gift_item === U(2) && +o[0].amount === 999, 'the order has the gift and the same price');
  await p.click('.cko [data-close]'); await wait(700); await p.click(`#p_${U(1)} [data-buy]`); await p.waitForSelector('.ck-pay');
  ok(!(await p.$('.modal.gf')), 'Buy now again: the window does not come back');
  await p.click('[data-gopen]'); await p.waitForSelector('.modal.gf'); ok(await p.$eval('.gf-r.on', e => e.dataset.gid) === U(2), 'Change opens the window with the gift ticked');
  await p.click(`[data-gadd="${U(4)}"]`); await p.click('[data-gpay]'); await p.waitForSelector('.ck-pay'); await wait(400);
  ok((await q(`select gift_item from public.cbt_store_orders where mobile = $1`, [MOB]))[0].gift_item === U(4) && /Chemistry/.test(await p.innerText('.gf-ln')), 'the gift is changed');
  await p.click('[data-step=paid]'); await p.fill('#py', 'Aryan Sharma'); await p.fill('#pu', '412345678901'); await p.click('[data-paidgo]'); await p.waitForSelector('[data-edit]');
  ok(/Free gift\s+NEET Chemistry/.test(await p.innerText('.sum')) && /Free gift: NEET Chemistry/.test(await p.evaluate(() => tgText())), 'the receipt and the chat message name the gift'); await shot(p, 's6-receipt');
  // a changed mobile number makes a new order: the gift goes along
  await p.click('[data-edit]'); await p.fill('#em', '9000001391'); await p.click('[data-esave]'); await p.waitForFunction(() => ORD.mobile === '9000001391' && !document.querySelector('#esave'), null, { timeout: 8000 });
  ok((await q(`select gift_item from public.cbt_store_orders where mobile = '9000001391'`))[0].gift_item === U(4), 'Edit details: the new order keeps the gift');
  await q(`delete from public.cbt_store_orders where mobile = $1`, [MOB]);
  await p.click('[data-verify]'); await p.waitForSelector('.cko[data-k=wait]');
  // ---------- the owner approves ----------
  const code = await p.evaluate(() => ORD.code);
  await a.evaluate(() => { AX.cache.drop('store'); location.hash = '#/orders'; }); await a.waitForSelector(`article [data-act=approve][data-code="${code}"]`);
  ok(/Free gift: NEET Chemistry/.test(await a.innerText(`article[data-code="${code}"]`)), 'admin: the order card shows the gift');
  await a.$eval(`article[data-code="${code}"]`, e => e.scrollIntoView({ block: 'center' })); await shot(a, 'a4-order');
  await a.click(`article [data-act=approve][data-code="${code}"]`); await a.waitForSelector('#cf-yes'); ok(/free gift NEET Chemistry/.test(await a.innerText('.modal')), 'admin: the confirm box names the gift'); await a.click('#cf-yes'); await a.waitForSelector('.oc-done', { timeout: 15000 });
  const done = await a.evaluate(() => document.querySelector('.oc-done').closest('.modal').innerText); ok(/Free gift unlocked: NEET Chemistry/.test(done), 'admin: approve unlocks the gift too'); await shot(a, 'a5-approved');
  const acc = (await q(`select string_agg(ac.series_id::text, ',' order by ac.series_id) s from cbt_private.series_access ac join cbt_private.students s on s.id = ac.student_id where s.mobile = '9000001391'`))[0].s;
  ok(acc === V(1) + ',' + V(4), 'both series are open for the student');
  await p.waitForSelector('.cko[data-k=ok]', { timeout: 20000 }); ok(/NEET Chemistry/.test(await p.innerText('.cko .gf-ln')), 'the approved card shows the gift'); await wait(2500); await shot(p, 's7-approved');
  await p.click('.cko [data-close]'); await wait(600); ok(await p.evaluate(x => OWNS.has(x), U(4)), 'the gift counts as already bought');
  // ---------- v141: bought during the offer, no gift came: the owner gives it by hand ----------
  await q(`update public.cbt_store_orders set gift_item = null, gift_items = '{}', gift_title = '' where code = $1`, [code]);
  await q(`delete from cbt_private.series_access where series_id = $1`, [V(4)]);
  await a.evaluate(() => { document.querySelectorAll('.modal [data-close]').forEach(b => b.click()); location.hash = '#/offers/gift'; }); await a.waitForSelector(`#gmiss [data-code="${code}"]`);
  ok(/1 student/.test(await a.innerText('#gmiss')) && /No gift was chosen/.test(await a.innerText('#gmiss')), 'admin: Gift not received lists the student'); await a.$eval('#gmiss', e => e.scrollIntoView({ block: 'start' })); await shot(a, 'b1-missed');
  await a.click(`#gmiss [data-act=mgive]`); ok(!(await a.$('#cf-yes')), 'admin: a gift must be chosen first');
  await a.check(`#gmiss input[value="${U(3)}"]`); await a.click(`#gmiss [data-act=mgive]`); await a.waitForSelector('#cf-yes'); await a.click('#cf-yes'); await a.waitForSelector('.oc-done'); await shot(a, 'b2-given'); await wait(600);
  ok(/free gift with/.test(await a.innerText('.modal')) && /wa\.me/.test(await a.$eval('.modal a[href*="wa.me"]', e => e.href)), 'admin: the message for the student stays open'); await a.click('.modal [data-close]');
  ok((await q(`select 1 from cbt_private.series_access ac join cbt_private.students s on s.id = ac.student_id where s.mobile = '9000001391' and ac.series_id = $1`, [V(3)])).length === 1 && (await q(`select gift_item g from public.cbt_store_orders where code = $1`, [code]))[0].g === U(3), 'admin: Give gift opens the series and writes it on the order');
  await a.waitForFunction(() => /has its gifts/.test((document.querySelector('#gmiss') || {}).innerText || '')); ok(true, 'admin: the student leaves the list');
  // the student app: My Test Series lists the gift under Free and the bought series under Paid
  await q(`update cbt_private.students set code_hash = (select code_hash from cbt_private.students where mobile = '9000000002'), salt = (select salt from cbt_private.students where mobile = '9000000002'), devices = '{}' where mobile = '9000001391'`);
  { const s = await ctx(390, 844); await s.addInitScript(() => { localStorage.setItem('cbt_v3', 'true'); localStorage.setItem('cbt_v3_onb', 'true'); });
    await s.goto(BASE + 'index.html'); await s.waitForSelector('#lp'); await s.evaluate(() => { lpLogin(); login('code'); }); await s.waitForSelector('#ph');
    await s.fill('#ph', '9000001391'); await s.fill('#cd', 'BBBB2222'); await s.click('#lbtn'); await wait(4500);
    const ck = sel => s.evaluate(x => { const e = document.getElementById('v3host').shadowRoot.querySelector(x); if (e) e.click(); return !!e; }, sel), view = () => s.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; return { t: [...r.querySelectorAll('#scr .seg button, .seg [data-a=mf]')].map(b => b.innerText.replace(/\s+/g, ' ')).join('|'), l: [...r.querySelectorAll('.bc h3')].map(x => x.textContent).join('|') }; });
    await ck('[data-ob="skip"]'); await wait(1200); await ck('#sheet.open [data-a="close"]'); await wait(400); await s.evaluate(() => { location.hash = '#/x/test'; }); await wait(700); await ck('[data-a="mySeries"]'); await wait(1500);
    const pd = await view(); await shot(s, 'm1-paid'); await ck('[data-a="mf"][data-v="free"]'); await wait(500); const fr = await view(); await shot(s, 'm2-free');
    ok(/NEET Ranker/.test(pd.l) && !/Physics/.test(pd.l) && /Physics/.test(fr.l) && !/NEET Ranker/.test(fr.l), 'student app: the bought series is under Paid, the gift under Free ' + JSON.stringify([pd, fr])); await s.context().close(); }
  // ---------- v142: the offer gives all three ----------
  const M3 = '9000001392';
  await a.evaluate(() => { document.querySelectorAll('.modal [data-close]').forEach(b => b.click()); location.hash = '#/offers/gift'; }); await a.waitForSelector('[data-act=gedit]'); await a.click('[data-act=gedit]'); await a.waitForSelector('#gf-pick'); await a.selectOption('#gf-pick', '0'); await a.click('[data-act=save]');
  await a.waitForFunction(() => /can take all of these/.test(document.body.innerText)); ok(true, 'admin: the offer now gives all of the series');
  await a.waitForSelector(`#gmiss [data-code="${code}"]`); ok(/Got 1 of 3/.test(await a.innerText('#gmiss')), 'admin: who got only one of the three is listed'); await wait(3500); await shot(a, 'c1-missed');
  await a.click('#gmiss [data-act=mgive]'); await a.waitForSelector('#cf-yes'); await a.click('#cf-yes'); await a.waitForSelector('.oc-done'); await shot(a, 'c2-given');
  ok((await q(`select count(*)::int n from cbt_private.series_access ac join cbt_private.students s on s.id = ac.student_id where s.mobile = '9000001391' and ac.series_id::text like '13913913-%'`))[0].n === 4, 'admin: Give gifts opens the other two as well'); await a.click('.modal [data-close]');
  { const p3 = await ctx(390, 844); p3.context().on('page', np => np.close().catch(() => {})); await p3.addInitScript(m => localStorage.setItem('store_me', JSON.stringify({ name: 'Riya Verma', mobile: m, course: 'neet' })), M3);
    await p3.goto(BASE + 'store.html'); await p3.waitForSelector(`#p_${U(1)}`); await wait(900);
    ok(/\+ 3 series free/.test(await p3.innerText(`#p_${U(1)}`)), 'store card: + 3 series free'); await p3.$eval(`#p_${U(1)}`, e => e.scrollIntoView({ block: 'center' })); await shot(p3, 'd1-card');
    await p3.evaluate(id => explore(id), U(1)); await p3.waitForSelector('#xp .gf-nt'); ok((await p3.$$('#xp .gf-nt b')).length === 3, 'series page: the three free series are named before Buy now'); await p3.$eval('#xp .gf-nt', e => e.scrollIntoView({ block: 'center' })); await shot(p3, 'd2-page');
    await p3.click('#xp [data-buy]'); await p3.waitForSelector('.modal.gf'); await shot(p3, 'd3-window'); ok(await p3.isDisabled('[data-gpay]'), 'nothing selected: Continue waits');
    await p3.click(`[data-gadd="${U(2)}"]`); await p3.click(`[data-gadd="${U(3)}"]`); ok(await p3.$$eval('.gf-r.on', L => L.length) === 2 && /2 free/.test(await p3.innerText('[data-gpay]')), 'two selected together');
    await p3.click(`[data-gadd="${U(3)}"]`); ok(await p3.$$eval('.gf-r.on', L => L.length) === 1, 'one can be taken off'); await p3.click('[data-gall]'); ok(await p3.$$eval('.gf-r.on', L => L.length) === 3, 'Select all 3'); await shot(p3, 'd4-all');
    await p3.click('[data-gpay]'); await p3.waitForSelector('[data-scrnext], .ck-pay'); if (await p3.$('[data-scrnext]')) await p3.click('[data-scrnext]'); await p3.waitForSelector('.ck-pay');
    ok(/3 free gifts added/.test(await p3.innerText('.ov .gf-ln')), 'pay page: 3 free gifts added'); await shot(p3, 'd5-pay');
    const o3 = (await q(`select * from public.cbt_store_orders where mobile = $1`, [M3]))[0]; ok(o3.gift_items.length === 3 && +o3.amount === 999, 'the order has three gifts and the same price');
    await p3.click('[data-step=paid]'); await p3.fill('#py', 'Riya Verma'); await p3.click('[data-paidgo]'); await p3.waitForSelector('[data-verify]'); ok(/Free gifts: .* \+ .* \+ /.test(await p3.evaluate(() => tgText())), 'the chat message names all three'); await shot(p3, 'd6-receipt');
    await a.evaluate(() => { AX.cache.drop('store'); location.hash = '#/orders'; }); await a.waitForSelector(`article [data-act=approve][data-code="${o3.code}"]`); await a.click(`article [data-act=approve][data-code="${o3.code}"]`); await a.waitForSelector('#cf-yes'); await a.click('#cf-yes'); await a.waitForSelector('.oc-done', { timeout: 15000 }); await shot(a, 'd7-approved');
    ok((await q(`select count(*)::int n from cbt_private.series_access ac join cbt_private.students s on s.id = ac.student_id where s.mobile = $1`, [M3]))[0].n === 4, 'approve opens the bought series and all three gifts');
    await p3.context().close(); await a.evaluate(() => document.querySelectorAll('.modal [data-close]').forEach(b => b.click())); }
  await q(`update cbt_private.store_gifts set pick = 1`); await p.evaluate(() => { localStorage.removeItem('store_cache3'); });
  // ---------- without a gift, and after the end ----------
  await p.evaluate(m => { localStorage.setItem('store_me', JSON.stringify({ name: 'Second Kid', mobile: m, course: 'neet' })); localStorage.removeItem('store_ord'); }, MOB);
  await p.goto(BASE + 'store.html'); await p.waitForSelector(`#p_${U(1)}`); await wait(800);
  await p.click(`#p_${U(1)} [data-buy]`); await p.waitForSelector('.modal.gf'); calls.length = 0; await p.click('[data-gno]'); await p.waitForSelector('[data-scrnext], .ck-pay'); if (await p.$('[data-scrnext]')) await p.click('[data-scrnext]'); await p.waitForSelector('.ck-pay');
  ok(!calls.includes('cbt_store_gift') && /Add your free gift/.test(await p.innerText('.gf-ln')), 'without a gift: straight to Pay, and one can still be added there'); await shot(p, 's8-skip');
  await p.click('.cko [data-close]'); await wait(600); await p.click(`#p_${U(1)} [data-buy]`); await p.waitForSelector('.ck-pay'); ok(!(await p.$('.modal.gf')), 'the window does not come back after "without a gift"');
  await q(`update cbt_private.store_gifts set starts_at = now() - interval '3 days', ends_at = now() - interval '1 minute'`);
  await p.click('[data-gopen]'); await p.click(`[data-gadd="${U(2)}"]`); await p.click('[data-gpay]'); await p.waitForSelector('.ck-pay'); await wait(300);
  ok((await q(`select gift_item from public.cbt_store_orders where mobile = $1`, [MOB]))[0].gift_item === null && /not available any more/.test(await p.innerText('body')), 'an offer that ended meanwhile is refused by the server, and the student is told');
  await p.evaluate(() => { localStorage.removeItem('store_ord'); localStorage.removeItem('store_cache3'); }); await p.goto(BASE + 'store.html'); await p.waitForSelector(`#p_${U(2)}`); await wait(800);
  ok(!(await p.$('.gf-tag')), 'after the end nothing about a gift is shown');
  await p.click(`#p_${U(1)} [data-buy]`); await p.waitForSelector('[data-scrnext], .ck-pay'); ok(!(await p.$('.modal.gf')), 'after the end Buy now goes straight to Pay');
  // ---------- v152: the gift was chosen in time, the payment comes after the end ----------
  { const M4 = '9000001393', live = `update cbt_private.store_gifts set pick = 0, active = true, off_at = null, starts_at = now() - interval '1 day', ends_at = now() + interval '1 day'`, over = `update cbt_private.store_gifts set active = false, off_at = now()`;
    const toPay = async (pg, m) => { await pg.evaluate(m => { localStorage.setItem('store_me', JSON.stringify({ name: 'Late Payer', mobile: m, course: 'neet' })); localStorage.removeItem('store_ord'); localStorage.removeItem('store_cache3'); }, m); await pg.goto(BASE + 'store.html'); await pg.waitForSelector(`#p_${U(1)}`); await wait(800);
      await pg.click(`#p_${U(1)} [data-buy]`); await pg.waitForSelector('.modal.gf'); await pg.click('[data-gall]'); await pg.click('[data-gpay]'); await pg.waitForSelector('[data-scrnext], .ck-pay'); if (await pg.$('[data-scrnext]')) await pg.click('[data-scrnext]'); await pg.waitForSelector('.ck-pay'); };
    const ord = async () => (await q(`select * from public.cbt_store_orders where mobile = $1 order by created_at desc limit 1`, [M4]))[0];
    await q(`delete from cbt_private.rate_hits`); await q(live); await toPay(p, M4); ok((await ord()).gift_items.length === 3, 'late payment: three gifts chosen in time'); await q(over);
    await p.click('[data-step=paid]'); await p.fill('#py', 'Late Payer'); await p.click('[data-paidgo]'); await p.waitForSelector('[data-verify]');
    ok((await ord()).gift_items.length === 0 && !/Free gift/.test(await p.evaluate(() => tgText())) && /offer is over/.test(await p.innerText('body')), 'paid after the end: no gift on the order or in the message, and the student is told');
    await q(`delete from public.cbt_store_orders where mobile = $1`, [M4]); await q(live); await toPay(p, M4); await q(over);
    await p.evaluate(() => localStorage.removeItem('store_cache3')); await p.goto(BASE + 'store.html'); await p.waitForSelector(`#p_${U(1)}`); await wait(800); await p.click(`#p_${U(1)} [data-buy]`); await p.waitForSelector('.ck-pay');
    ok(!(await p.$('.ov .gf-ln')) && /offer is over/.test(await p.innerText('body')), 'coming back after the end: the pay page says there is no gift, before the payment'); await shot(p, 'e1-over');
    const o4 = await ord(); await a.evaluate(() => { AX.cache.drop('store'); location.hash = '#/orders'; }); await wait(1500); await a.evaluate(c => { AX.sto.load(true).then(() => AX.sto.approve(c)); }, o4.code); await a.waitForSelector('.oc-done', { timeout: 15000 });
    ok((await q(`select count(*)::int n from cbt_private.series_access ac join cbt_private.students s on s.id = ac.student_id where s.mobile = $1`, [M4]))[0].n === 1 && (await ord()).status === 'paid' && (await ord()).gift_items.length === 0, 'admin: approving an unpaid order after the end opens only the bought series');
    await q(`delete from public.cbt_store_orders where mobile = $1`, [M4]); await q(`delete from cbt_private.students where mobile = $1`, [M4]); }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await q(`delete from public.cbt_store_orders where mobile in ($1, '9000001391', '9000001392')`, [MOB]); await q(`delete from cbt_private.students where mobile in ($1, '9000001391', '9000001392')`, [MOB]);
  await q(`delete from public.cbt_store_items where id::text like '13913913-%'`); await q(`delete from cbt_private.series where id::text like '13913913-%'`);
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
