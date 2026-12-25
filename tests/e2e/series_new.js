// New test series in six steps (cx/m-series.js), on a phone, against the throw-away test database: the draft is hidden, a failed save
// blocks going live, Go live shows series and card, the old form keeps a hidden card hidden, free / delete switch the card off.
// Run by hand like free_enrol.js (not in CI, to save minutes):  PGDATABASE=e2e node tests/e2e/series_new.js   (SHOTS=dir for screenshots)
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8783, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SHOTS = process.env.SHOTS || '';
const db = new Client();
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0, block = null;   // block = { fn, act }: this save fails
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
  if (block && fn === block.fn && (!block.act || body.p_action === block.act)) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'e2e: save refused' }) });
  try {
    const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) });
  } catch (e) {
    if (!/does not exist/.test(e.message)) console.log('SQL ERROR in', fn, ':', e.message);
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) });
  }
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
const NAME = 'E2E Six Steps 2027';
const one = async (sql, a) => (await q(sql, a))[0];
const ser = () => one(`select id::text, active, is_free, price_label, title from cbt_private.series where title = $1`, [NAME]);
const card = id => one(`select id::text, active, price, mrp, subtitle, features, title from public.cbt_store_items where series_id = $1`, [id]);

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.41","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions; delete from cbt_private.admin_users`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await q(`delete from public.cbt_store_items where title = $1`, [NAME]); await q(`delete from cbt_private.series where title = $1`, [NAME]);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), errs = [];
  try {
    const ac = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await ac.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} });
    const a = await ac.newPage(); a.on('pageerror', e => errs.push(e.message));
    await a.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await a.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    const ADM = BASE + 'cp-dt764twzf54s5m.html', lead = () => a.textContent('#ax-ph');
    const next = async n => { await a.click('.sw-nav [data-act=swNext]'); await a.waitForFunction(k => document.querySelector('#ax-ph').textContent.includes('Step ' + k + ' of 6'), n, { timeout: 15000 }); await wait(400); };
    const inStore = async () => JSON.stringify((await one(`select public.cbt_store() r`)).r).includes(NAME);
    await a.goto(ADM); await a.waitForSelector('#lg-p'); await a.fill('#lg-p', 'OwnerPass2026x'); await a.click('#lg-go'); await a.waitForSelector('#ax-page');

    await a.goto(ADM + '#/tests'); await a.waitForSelector('.ts-sc'); await wait(SHOTS ? 1200 : 0); await shot(a, 'studio');
    await a.click('#ax-ph [data-act=newSeries]'); await a.waitForSelector('#sw-f [name=title]'); await wait(SHOTS ? 1200 : 0); await shot(a, 'step1');
    ok(/Step 1 of 6: Details/.test(await lead()), 'new 1 "New series" opens step 1 of 6');
    await a.click('.sw-nav [data-act=swNext]'); await wait(300);
    ok(/Please enter a name/.test(await a.textContent('#sw-f')) && !(await ser()), 'new 2 without a name nothing is made');
    await a.fill('#sw-f [name=title]', NAME); await a.fill('#sw-f [name=subtitle]', 'Short line one');
    // the store card cannot be saved: the step stays, Retry is offered, and a second try does not make a second series
    block = { fn: 'cbt_admin_store', act: 'save_item' };
    await a.click('.sw-nav [data-act=swNext]'); await a.waitForSelector('#sw-fail');
    ok(/Step 1 of 6/.test(await lead()) && /Retry/.test(await a.textContent('#sw-fail')), 'fail 1 a failed save stays on the step and shows Retry');
    block = null; await next(2);
    ok((await q(`select 1 from cbt_private.series where title = $1`, [NAME])).length === 1 && (await q(`select 1 from public.cbt_store_items where title = $1`, [NAME])).length === 1, 'fail 2 Retry works: one series and one card, no doubles');
    let s = await ser(), c = await card(s.id);
    ok(s.active === false && s.is_free === false && c.active === false && c.subtitle === 'Short line one', 'draft 1 series and store card are both hidden after the first save');

    // price: a failed save left for later blocks going live
    await a.fill('#sw-f [name=price]', '499'); await a.fill('#sw-f [name=mrp]', '999'); await shot(a, 'step2');
    ok(/₹499/.test(await a.textContent('#sw-pv')) && /₹999/.test(await a.textContent('#sw-pv')), 'price 1 "Students will see" follows what is typed');
    block = { fn: 'cbt_admin_store', act: 'save_item' };
    await a.click('.sw-nav [data-act=swNext]'); await a.waitForSelector('#sw-fail'); await a.click('#sw-fail [data-act=swSkip]'); await wait(300);
    await next(4); await next(5); await next(6);
    ok(await a.locator('[data-act=swLive]').isDisabled() && /Not saved/.test(await a.textContent('.srw')), 'fail 3 step 6: "Go live now" is off while the price is not saved');
    await a.reload(); await a.waitForSelector('[data-act=swLive]', { timeout: 15000 });
    ok(await a.locator('[data-act=swLive]').isDisabled(), 'fail 4 it is still blocked after a reload (what was typed is kept)');
    block = null; await a.click('[data-act=swRetry]'); await a.waitForFunction(() => { const b = document.querySelector('[data-act=swLive]'); return b && !b.disabled && !document.querySelector('[data-act=swRetry]'); }, null, { timeout: 15000 });
    c = await card(s.id); s = await ser();
    ok(c.price === 499 && c.mrp === 999 && s.price_label === '₹499' && !c.active && !s.active, 'price 2 Retry saves the price; still hidden');

    // leave early: listed as a draft, opens at the same step
    await a.click('.sw-nav [data-act=swX]'); await a.waitForSelector('.ts-sc');
    const row = a.locator('.ts-sc', { hasText: NAME }); ok(/Draft/.test(await row.textContent()), 'draft 2 the list shows it as Draft');
    ok(!(await inStore()), 'draft 3 students do not see it in the store');
    await row.click({ position: { x: 60, y: 60 } }); await a.waitForSelector('[data-act=swLive]'); ok(/Step 6 of 6/.test(await lead()), 'draft 4 it opens again at the step where it was left'); await shot(a, 'step6');

    // going live: the card fails → the series is live, the card is tried again
    block = { fn: 'cbt_admin_store', act: 'save_item' }; await a.click('[data-act=swLive]'); await a.waitForSelector('#sw-half');
    ok((await ser()).active && !(await card(s.id)).active, 'live 1 the series goes first; a card that fails is said and can be tried again');
    block = null; await a.click('[data-act=swLive]'); await a.waitForFunction(() => location.hash.startsWith('#/tests/s/'), null, { timeout: 15000 });
    c = await card(s.id); ok((await ser()).active && c.active && (await inStore()), 'live 2 "Go live now" shows the series and the store card to students');

    // the old form changes only what was changed: a hidden card stays hidden, its own line and points stay
    await q(`update public.cbt_store_items set active = false, subtitle = 'Own card line', features = '["Card point"]' where id = $1::uuid`, [c.id]);
    const edit = async () => { await a.goto(ADM + '#/tests/s/' + s.id + '/settings'); await a.reload(); await a.waitForSelector('[data-act=editS]'); await wait(1200); await a.locator('[data-act=editS]').first().click(); await a.waitForSelector('#sf'); };
    await edit(); await a.fill('#sf [name=price]', '599'); await a.fill('#sf [name=description]', 'New words'); await a.click('.modal [data-act=save]'); await wait(2500);
    c = await card(s.id); ok(c.price === 599 && !c.active && c.subtitle === 'Own card line' && JSON.stringify(c.features) === '["Card point"]', 'form 1 price saved; the hidden card stays hidden and keeps its own line and points ' + JSON.stringify(c));
    // free → the card is off; if that fails nothing is saved and it says so
    await q(`update public.cbt_store_items set active = true where id = $1::uuid`, [c.id]);
    await edit(); await a.click('#sf [data-v="1"]'); block = { fn: 'cbt_admin_store', act: 'save_item' }; await a.click('.modal [data-act=save]'); await wait(1800);
    ok(!(await ser()).is_free && /could not be switched off/.test(await a.textContent('body')), 'free 1 the card cannot be switched off: said, and the series is not made free');
    block = null; await a.click('.modal [data-act=save]'); await wait(2500);
    c = await card(s.id); ok((await ser()).is_free && c && !c.active && !(await inStore()), 'free 2 made free: its store card is off (and still there)');
    // delete → the card is off, not deleted
    await q(`update public.cbt_store_items set active = true where id = $1::uuid`, [c.id]);
    await a.goto(ADM + '#/tests/s/' + s.id + '/settings'); await a.reload(); await a.waitForSelector('.ts-act[data-act=delS]'); await wait(1000); await a.click('.ts-act[data-act=delS]'); await a.fill('#cf-word', 'DELETE'); await a.click('#cf-yes'); await wait(3000);
    c = await card(s.id); ok(!(await ser()) && c && !c.active, 'delete 1 the series is gone, its store card is off and still there');

    // computers: the same six steps
    const w = await ac.newPage(); w.on('pageerror', e => errs.push('wide ' + e.message)); await w.setViewportSize({ width: 1360, height: 860 });
    await w.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await w.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await w.goto(ADM + '#/tests'); await wait(1500); if (await w.$('#lg-p')) { await w.fill('#lg-p', 'OwnerPass2026x'); await w.click('#lg-go'); }
    await w.waitForSelector('#ax-ph [data-act=newSeries]', { timeout: 15000 }); await w.click('#ax-ph [data-act=newSeries]'); await w.waitForSelector('#sw-f [name=title]'); await wait(SHOTS ? 1200 : 0); await shot(w, 'wide');
    ok(/Step 1 of 6/.test(await w.textContent('#ax-ph')), 'wide 1 "New series" opens the same six steps on a computer');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  } finally { await q(`delete from public.cbt_store_items where title = $1`, [NAME]).catch(() => {}); await br.close(); server.close(); await db.end(); }
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
