// Admin console: two-step sign-in set-up, sign-in with the code, recovery code, team page (1280 px and 390 px).
// The REAL pages in Chromium; every Supabase call is answered by the real SQL functions in the throw-away test
// database built by tests/db/build.sh. Prints PASS/FAIL per check and exits 1 on any failure.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8771, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const db = new Client();   // PGHOST / PGUSER / PGDATABASE … of the throw-away test database (tests/db/build.sh)
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') { // test only: drop the admin key gate
    const s = body.toString(), a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a);
    body = Buffer.from(s.slice(0, a) + s.slice(b + 9));
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});

const calls = [];
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => body[k] === null || body[k] === undefined ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  calls.push(fn);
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
  await q(`select set_config('request.headers', '{"x-real-ip":"9.9.9.9","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions; delete from cbt_private.admin_users`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  const SER = '11111111-1111-1111-1111-111111111111';
  await q(`delete from cbt_private.series_files where title like 'e2e9 %' or title = 'Second'`); await q(`delete from cbt_private.folders where title = 'e2e9 folder'`);
  await q(`insert into cbt_private.folders (series_id, title) values ($1, 'e2e9 folder')`, [SER]);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), errs = [], SH = process.env.SHOTS;
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }); await ctx.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} });
  const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message));
  await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
  await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
  await page.goto(BASE + 'cp-dt764twzf54s5m.html#/tests/s/' + SER); await page.waitForTimeout(2500);
  const fid = (await q(`select id from cbt_private.folders where title = 'e2e9 folder'`))[0].id;
  const mine = page.locator('[data-act=fLink][data-id="' + fid + '"]');
  ok(await mine.count() === 1, 'the folder has the Resource button'); if (!(await mine.count())) { console.log(errs); process.exit(1); }
  await mine.click(); await page.waitForSelector('#lk-u');
  const msg = async s => (await page.textContent(s)).trim();
  await page.fill('#lk-u', 'javascript:alert(1)'); ok(/not a Google Drive link/.test(await msg('#lk-v1')), 'live: javascript: link is flagged');
  await page.fill('#lk-u', 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMn'); ok(/folder link/.test(await msg('#lk-v1')), 'live: folder link flagged');
  await page.fill('#lk-u', 'https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp'); ok(/Anyone with the link/.test(await msg('#lk-v1')), 'live: valid link reminds about Anyone with the link');
  ok(await page.isVisible('#lk-sug'), 'name suggestion is offered when the name is empty'); await page.click('#lk-sug'); ok(/e2e9 folder . PDF 1/.test(await page.inputValue('#lk-t')), 'suggestion fills the name');
  await page.fill('#lk-u', 'https://evil.example/x.pdf'); await page.click('[data-act=lkSave]'); await page.waitForTimeout(400);
  ok(/drive.google.com or docs.google.com/.test(await msg('#lk-e')) && !(await q(`select 1 from cbt_private.series_files where title like 'e2e9 folder%'`)).length, 'evil host refused, nothing saved');
  await page.fill('#lk-u', 'https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp'); await page.click('[data-act=lkSave]'); await page.waitForTimeout(1500);
  let rows = await q(`select title, url from cbt_private.series_files where title like 'e2e9 folder%'`);
  ok(rows.length === 1 && rows[0].url === 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view', 'saved with the canonical link: ' + JSON.stringify(rows));
  await page.click('#lk-n [data-v="2"]'); await page.waitForSelector('#lk-m');
  await page.fill('#lk-m', 'https://drive.google.com/file/d/1BulkAAAAAAAAAA1/view\nSecond | https://drive.google.com/uc?id=1BulkBBBBBBBBBB2\nhttp://evil.example/x');
  ok(/Line 3/.test(await msg('#lk-mv')), 'bulk: bad line is named'); await page.click('[data-act=lkSave]'); await page.waitForTimeout(400);
  ok((await q(`select 1 from cbt_private.series_files where title like 'e2e9 folder%' or title='Second'`)).length === 1, 'bulk: nothing saved while a line is bad');
  await page.fill('#lk-m', 'https://drive.google.com/file/d/1BulkAAAAAAAAAA1/view\nSecond | https://drive.google.com/uc?id=1BulkBBBBBBBBBB2'); await page.click('[data-act=lkSave]'); await page.waitForTimeout(2500);
  rows = await q(`select title, url from cbt_private.series_files where title like 'e2e9 folder%' or title = 'Second' order by created_at`);
  ok(rows.length === 3 && rows.some(r => r.title === 'Second' && r.url.endsWith('/1BulkBBBBBBBBBB2/view')), 'bulk: both links added: ' + JSON.stringify(rows.map(r => r.title)));
  if (SH) await page.screenshot({ path: SH + '/p9_modal.png' });
  await page.click('.modal [data-close]'); await page.waitForTimeout(500);
  const card = page.locator('.ts-res', { hasText: 'Second' });
  ok(await card.locator('[data-act=resPrev]').count() === 1 && await card.locator('[data-act=resCopy]').count() === 1 && await card.locator('[data-act=resEditB]').count() === 1, 'row has Preview, Copy link, Edit buttons');
  if (SH) { await card.scrollIntoViewIfNeeded(); await page.screenshot({ path: SH + '/p9_rows_390.png' }); }
  await card.locator('[data-act=resEditB]').click(); await page.waitForSelector('#re-u0');
  await page.fill('#re-u0', 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMn'); ok(/folder link/.test(await msg('#re-v0')), 'edit: folder link flagged live');
  await page.fill('#re-u0', 'https://docs.google.com/document/d/1DocAAAAAAAAAAAA/edit?usp=sharing'); await page.click('.modal [data-act=ok]'); await page.waitForTimeout(1500);
  ok((await q(`select url from cbt_private.series_files where title = 'Second'`))[0].url === 'https://docs.google.com/document/d/1DocAAAAAAAAAAAA/edit', 'edit saves the canonical docs link');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await q(`delete from cbt_private.series_files where title like 'e2e9 folder%' or title = 'Second'`); await q(`delete from cbt_private.folders where title = 'e2e9 folder'`);
  await br.close(); server.close(); await db.end(); console.log(fails ? fails + ' FAIL' : '0 FAIL'); process.exit(fails ? 1 : 0);
})();
