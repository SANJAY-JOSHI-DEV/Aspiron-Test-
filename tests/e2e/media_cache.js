// v116 (supabase_v116_light_store_and_timer.sql + media.js): pictures are not downloaded again on every visit.
// Store page and landing page: the light lists are used, each picture comes from cbt_media once and is kept by the phone;
// the store page keeps its lists for 10 minutes; ?fresh loads them again; without v116 (light function missing) the old
// full list still works. The REAL pages in Chromium, every Supabase call answered by the throw-away test database.
// Run by hand like the other browser tests: PGDATABASE=e2e node tests/e2e/media_cache.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8771, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const db = new Client();
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const RV = '13313313-0000-0000-0000-0000000e2e01', MOB = '9000000001', CODE = 'AAAA1111';
const ITEM = 'cccccccc-0000-0000-0000-000000000001', BAN = '11611611-0000-0000-0000-0000000e2e01';

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});

let calls = [], missing = new Set(), busy = new Set();
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  calls.push(fn);
  try { const b0 = JSON.parse(req.postData() || '{}'); if (fn === 'cbt_media') calls.push('media:' + b0.p_kind); } catch (e) {}
  if (busy.has(fn)) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  if (missing.has(fn)) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'missing' }) });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => body[k] === null || body[k] === undefined ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try {
    const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) });
  } catch (e) {
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) });
  }
}
const n = fn => calls.filter(c => c === fn).length;

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.9"}', false)`);
  await q(`update public.cbt_store_items set image = $1 where id = $2`, [PIC, ITEM]);
  await q(`insert into public.cbt_banners (id, title, body, image, active) values ($1, 'E2E banner', 'x', $2, true) on conflict (id) do update set image = excluded.image, active = true`, [BAN, PIC]);
  // v133: a shown review with a profile photo (the series of the store item)
  await q(`delete from public.cbt_reviews where id = $1`, [RV]);
  await q(`insert into public.cbt_reviews (id, series_id, student_id, mobile, name, photo, rating, body, status)
           select $1, series_id, gen_random_uuid(), '', 'Photo R.', $2, 5, 'Nice series with a photo.', 'shown' from public.cbt_store_items where id = $3`, [RV, PIC, ITEM]);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}', keep=$2::jsonb where mobile = $1`, [MOB, JSON.stringify({ pf: { cls: 'Class 12', exam: 'NEET' } })]);
  await q(`delete from cbt_private.rate_hits`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
  const errs = [];
  const page = async () => {
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute); return p;
  };
  const picShown = async (p, sel) => { try { await p.waitForSelector(sel, { timeout: 15000 }); return true; } catch (e) { return false; } };

  // ---- store page: first visit
  let p = await page(); calls = [];
  await p.goto(BASE + 'store.html'); const shown1 = await picShown(p, `img[src^="data:image/png"]`);
  ok(shown1, 'store: the item picture is shown (light list + cbt_media)');
  ok(n('cbt_store_lite') === 1 && n('cbt_store') === 0, `store: the light list is used, not the full one (lite ${n('cbt_store_lite')}, full ${n('cbt_store')})`);
  ok(n('cbt_media') >= 1, `store: the picture came once from cbt_media (${n('cbt_media')})`);
  const kept = await p.evaluate(async () => { const c = await caches.open('cbt-media-v1'); return (await c.keys()).length; });
  ok(kept >= 1, `store: the picture is kept in the phone (${kept} kept)`);
  ok(n('cbt_store_reviews_lite') === 1 && n('cbt_store_reviews') === 0 && n('media:review') === 1,
     `store: the light review list is used and the review photo comes once from cbt_media (lite ${n('cbt_store_reviews_lite')}, full ${n('cbt_store_reviews')}, photo downloads ${n('media:review')})`);
  const ls = await p.evaluate(() => localStorage.getItem('store_cache3') || '');
  ok(ls.length > 0 && !ls.includes('data:image'), `store: the list is kept for 10 minutes without picture text (${ls.length} characters)`);
  await p.close();

  // ---- store page: second visit within 10 minutes = no list and no picture downloads
  p = await page(); calls = [];
  await p.goto(BASE + 'store.html'); const shown2 = await picShown(p, `img[src^="data:image/png"]`);
  ok(shown2, 'store again: the picture is still shown');
  ok(n('cbt_store_lite') === 0 && n('cbt_media') === 0 && n('cbt_store_langs') === 0,
     `store again: nothing downloaded again (lite ${n('cbt_store_lite')}, media ${n('cbt_media')}, langs ${n('cbt_store_langs')})`);
  await p.close();

  // ---- ?fresh loads the lists again (pictures still from the phone)
  p = await page(); calls = [];
  await p.goto(BASE + 'store.html?fresh=1'); await picShown(p, `img[src^="data:image/png"]`);
  ok(n('cbt_store_lite') === 1 && n('cbt_media') === 0, `store ?fresh: list loaded again, picture still from the phone (lite ${n('cbt_store_lite')}, media ${n('cbt_media')})`);
  await p.close();

  // ---- a new picture version is downloaded once
  await q(`update public.cbt_store_items set image = $1 where id = $2`, [PIC.replace('AAAASUVORK5CYII=', 'AAAASUVORK5CYIJ='), ITEM]);
  p = await page(); calls = [];
  await p.goto(BASE + 'store.html?fresh=1'); await picShown(p, `img[src^="data:image/png"]`);
  ok(n('cbt_media') === 1, `store: a changed picture is downloaded once (${n('cbt_media')})`);
  const kept2 = await p.evaluate(async () => { const c = await caches.open('cbt-media-v1'); return (await c.keys()).filter(k => k.url.includes('/store/')).length; });
  ok(kept2 === 1, `store: the old version of that picture is removed from the phone (${kept2} kept for the item)`);
  await p.close();

  // ---- landing page (logged out): no server calls (owner's rule)
  p = await page(); calls = [];
  await p.goto(BASE + 'index.html'); await p.waitForSelector('#lp');
  await p.waitForTimeout(2500);
  ok(calls.length === 0, `landing: no server call at all (${calls.length}: ${calls.join(',')})`);
  await p.close();

  // ---- v133: the student app's Home keeps its five lists for 10 minutes; review photos from the phone
  const sp = await ctx.newPage(); sp.on('pageerror', e => errs.push(e.message));
  await sp.addInitScript(() => { try { localStorage.setItem('cbt_v3', 'true'); localStorage.setItem('cbt_v3_onb', 'true'); } catch (e) {} });
  await sp.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
  await sp.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  await sp.goto(BASE + 'index.html'); await sp.waitForSelector('#lp');
  await sp.evaluate(() => { lpLogin(); login('code'); }); await sp.waitForSelector('#ph');
  calls = [];
  await sp.fill('#ph', MOB); await sp.fill('#cd', CODE); await sp.click('#lbtn'); await sp.waitForTimeout(6000);
  const ex1 = n('cbt_store_explore'), rl1 = n('cbt_store_reviews_lite');
  ok(ex1 === 1 && rl1 <= 1 && n('cbt_store_reviews') === 0 && n('cbt_store_schedules') === 1 && n('cbt_store_langs') === 1,
     `app Home: the five lists load once (explore ${ex1}, reviews lite ${rl1}, full ${n('cbt_store_reviews')}, schedules ${n('cbt_store_schedules')}, langs ${n('cbt_store_langs')})`);
  const exls = await sp.evaluate(() => localStorage.getItem('v3_extras') || '');
  ok(exls.length > 0 && !exls.includes('data:image'), `app Home: the lists are kept for 10 minutes without picture text (${exls.length} characters)`);
  await sp.close();
  const sp2 = await ctx.newPage(); sp2.on('pageerror', e => errs.push(e.message));
  await sp2.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
  await sp2.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  calls = [];
  await sp2.goto(BASE + 'index.html'); await sp2.waitForTimeout(6000);
  ok(await sp2.evaluate(() => !!document.querySelector('#v3host')) , 'app Home again: the student is still signed in and Home is drawn');
  ok(n('cbt_store_explore') === 0 && n('cbt_store_reviews_lite') === 0 && n('cbt_store_schedules') === 0 && n('cbt_store_langs') === 0 && n('cbt_media') === 0,
     `app Home again: the lists are not downloaded again within 10 minutes (explore ${n('cbt_store_explore')}, reviews ${n('cbt_store_reviews_lite')}, schedules ${n('cbt_store_schedules')}, langs ${n('cbt_store_langs')}, pictures ${n('cbt_media')})`);
  await q(`update cbt_private.students set devices='{}' where mobile = $1`, [MOB]);
  await sp2.close();

  // ---- a new visitor: pictures come from the Cloudflare copy (MEDIA_URL), nothing from cbt_media; a changed answer is not used
  const CDN = (/MEDIA_URL:\s*"([^"]*)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8')) || [])[1];
  if (CDN) for (const good of [true, false]) {
    const c = await br.newContext({ viewport: { width: 390, height: 844 } }), pc = await c.newPage(); let asked = 0;
    pc.on('pageerror', e => errs.push(e.message));
    await pc.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA) && !u.href.startsWith(CDN), r => r.abort());
    await pc.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await pc.route(CDN + '/m/**', r => { asked++; return r.fulfill({ status: good ? 200 : 503, contentType: 'text/plain', headers: { 'Access-Control-Allow-Origin': '*' }, body: good ? PIC : '' }); });
    calls = []; await pc.goto(BASE + 'store.html'); const s = await picShown(pc, `img[src^="data:image/png"]`); await pc.waitForTimeout(800);
    ok(s && asked >= 1 && (good ? n('cbt_media') === 0 : n('cbt_media') >= 1),
       `Cloudflare copy ${good ? 'works: no picture from Supabase' : 'is down: pictures from Supabase'} (Cloudflare ${asked}, Supabase ${n('cbt_media')})`);
    await c.close();
  }

  // ---- without v116 the old full list still works
  const ctx2 = await br.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await ctx2.newPage(); p2.on('pageerror', e => errs.push(e.message));
  await p2.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
  await p2.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  missing = new Set(['cbt_store_lite', 'cbt_media']); calls = [];
  await p2.goto(BASE + 'store.html'); const shown3 = await picShown(p2, `img[src^="data:image/png"]`);
  ok(shown3 && n('cbt_store') === 1, `before v116 is installed: the old full list is used and the picture shows (full ${n('cbt_store')})`);
  const ls2 = await p2.evaluate(() => localStorage.getItem('store_cache3'));
  ok(!ls2, 'before v116: the full list (with picture text) is not kept in localStorage');
  missing = new Set();

  // ---- the server is busy (503) or the network fails: never the heavy list; a phone that has a kept copy shows it
  const ctx3 = await br.newContext({ viewport: { width: 390, height: 844 } });
  const p3 = await ctx3.newPage(); p3.on('pageerror', e => errs.push(e.message));
  await p3.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
  await p3.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  busy = new Set(['cbt_store_lite', 'cbt_banners_lite', 'cbt_store_reviews_lite']); calls = [];
  await p3.goto(BASE + 'store.html'); await p3.waitForTimeout(3000);
  ok(n('cbt_store') === 0 && n('cbt_store_reviews') === 0, `server busy, nothing kept: the heavy lists are NOT asked (store full ${n('cbt_store')}, reviews full ${n('cbt_store_reviews')})`);
  busy = new Set(); calls = [];
  await p3.goto(BASE + 'store.html?fresh=1'); await picShown(p3, `img[src^="data:image/png"]`);
  busy = new Set(['cbt_store_lite', 'cbt_banners_lite', 'cbt_store_reviews_lite']); calls = [];
  await p3.evaluate(() => { Object.keys(localStorage).filter(k => k === 'store_cache3' || k.startsWith('cbt_lite_')).forEach(k => { const v = JSON.parse(localStorage.getItem(k)); if (v && typeof v.t === 'number') { v.t -= 3600000; localStorage.setItem(k, JSON.stringify(v)); } }); });
  await p3.goto(BASE + 'store.html'); const shown4 = await picShown(p3, `img[src^="data:image/png"]`);
  ok(shown4 && n('cbt_store') === 0, `server busy, an old kept copy: it is shown, the heavy list is NOT asked (store full ${n('cbt_store')}, lite ${n('cbt_store_lite')})`);
  busy = new Set(); await ctx3.close();

  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await q(`delete from public.cbt_banners where id = $1`, [BAN]);
  await q(`delete from public.cbt_reviews where id = $1`, [RV]);
  await q(`update public.cbt_store_items set image = '' where id = $1`, [ITEM]);
  await br.close(); server.close(); await db.end();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
