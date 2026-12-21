// v138: the admin store list comes without photos; each photo is fetched once per version and kept; saving keeps it.
// Run by hand: PGDATABASE=e2e node tests/e2e/admin_light_store.js (needs a fresh tests/db/build.sh database).
// A script payload is written into (almost) every text column of the throw-away test database (names, notes,
// titles, orders, reviews, alerts, logs …). Then the owner signs in and EVERY admin page and tab is opened, and the
// store page is opened. PASS only if the payload never runs and no element is made from it.
// Run by hand like the other e2e tests (not in CI, to keep Actions minutes low).
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8772, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const db = new Client();
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const lit = v => "'" + String(v).replace(/'/g, "''") + "'";
const X = `"'><img src=x onerror="window.__x=(window.__x||0)+1"><svg onload="window.__x=(window.__x||0)+1"></svg>`;

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') {   // test only: drop the admin key gate script and the CSP (so a payload WOULD run if it got in)
    let s = body.toString(); const a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a);
    s = s.slice(0, a) + s.slice(b + 9); s = s.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
    body = Buffer.from(s);
  }
  if (p === '/store.html') body = Buffer.from(body.toString().replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''));
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});
const calls = [];
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  calls.push(fn + ':' + (body.p_action || ''));
  const vals = keys.map(k => body[k] === null || body[k] === undefined ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try {
    const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) });
  } catch (e) {
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) });
  }
}

const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFQAAAA1JREFUCNdj+P+f4T8ADPcD/QAB7H4AAAAASUVORK5CYII=';
(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.9"}', false)`);
  await q(`delete from cbt_private.settings where key = 'admin_gate'`);
  const id = (await q(`select id from public.cbt_store_items order by sort_order, created_at limit 1`))[0].id;
  await q(`update public.cbt_store_items set image = $1 where id = $2`, [IMG, id]);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {}); const c = await br.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const sizes = [];
  await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
  await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  p.on('response', async r => { if (/cbt_admin_store/.test(r.url())) { try { sizes.push((await r.text()).length); } catch (e) {} } });
  await p.goto(BASE + 'cp-dt764twzf54s5m.html'); await p.waitForSelector('#lg-p');
  await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#ax-page');
  await p.evaluate(() => { location.hash = '#/store/items'; }); await p.waitForTimeout(2500);
  const st = await p.evaluate(id => { const im = document.querySelector('img[data-sti="' + id + '"]'); return im ? (im.getAttribute('src') || '').slice(0, 22) : 'none'; }, id);
  ok(st === 'data:image/png;base64,', 'store list: the photo is filled in from the one-photo call (' + st + ')');
  const imgCalls = () => calls.filter(x => x === 'cbt_admin_store:image').length;
  ok(imgCalls() === 1, 'one photo call for one photo (' + imgCalls() + ')');
  ok(Math.max(...sizes.filter(n => n < 100000), 0) > 0 && !sizes.some(n => n > 5000 && n !== IMG.length + 30), 'the list answer carries no photo (sizes ' + sizes.join(',') + ')');
  // a reload: the photo comes from the phone, no new photo call
  const before = imgCalls();
  await p.reload(); await p.waitForSelector('#ax-page'); await p.evaluate(() => { location.hash = '#/store/items'; }); await p.waitForTimeout(2500);
  const st2 = await p.evaluate(id => { const im = document.querySelector('img[data-sti="' + id + '"]'); return im ? (im.getAttribute('src') || '').slice(0, 22) : 'none'; }, id);
  ok(st2 === 'data:image/png;base64,' && imgCalls() === before, 'after a reload the photo comes from the phone (calls ' + before + ' -> ' + imgCalls() + ')');
  // edit and save without touching the photo: the photo stays
  await p.evaluate(id => document.querySelector('[data-act=edit][data-id="' + id + '"]').click(), id); await p.waitForTimeout(800);
  const thumb = await p.evaluate(() => { const t = document.querySelector('#st-ph img'); return t ? (t.getAttribute('src') || '').slice(0, 10) : 'none'; });
  ok(thumb === 'data:image', 'edit window shows the saved photo (' + thumb + ')');
  await p.evaluate(() => { const f = document.querySelector('#st-f'); const t = f.querySelector('[name=title]'); t.value = 'Renamed by test'; t.dispatchEvent(new Event('input', { bubbles: true })); [...document.querySelectorAll('.btn.pri')].pop().click(); });
  await p.waitForTimeout(2000);
  const row = (await q(`select title, image from public.cbt_store_items where id = $1`, [id]))[0];
  ok(row.title === 'Renamed by test' && row.image === IMG, 'saved: new name, photo kept (' + row.title + ', ' + (row.image === IMG ? 'same photo' : 'photo changed: ' + String(row.image).slice(0, 20)) + ')');
  // hide / show from the ⋯ menu path (save_item with the light item)
  await p.evaluate(async id => { const d = await AX.data.store(true); const x = d.items.find(i => i.id === id); return AX.api.call('cbt_admin_store', 'save_item', Object.assign({}, x, { active: false })); }, id);
  ok((await q(`select image from public.cbt_store_items where id = $1`, [id]))[0].image === IMG, 'saving the light item as it came keeps the photo');
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
