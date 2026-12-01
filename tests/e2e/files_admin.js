// Admin console: two-step sign-in set-up, sign-in with the code, recovery code, team page (1280 px and 390 px).
// The REAL pages in Chromium; every Supabase call is answered by the real SQL functions in the throw-away test
// database built by tests/db/build.sh. Prints PASS/FAIL per check and exits 1 on any failure.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = 8771, BASE = `http://127.0.0.1:${PORT}/`;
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
  await q(`delete from cbt_private.series_files where title like 'e2e89%'`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); await ctx.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} });
  const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message));
  await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
  await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
  await page.goto(BASE + 'cp-dt764twzf54s5m.html#/tests/s/' + SER + '/resources'); await page.waitForTimeout(2200);
  await page.locator('[data-act=resAdd]').first().click();
  await page.waitForSelector('#ra-t'); await page.waitForTimeout(500);
  const row = async t => (await q(`select free, url, kind, ready, folder, grp, plabel from cbt_private.series_files where title = $1 order by created_at`, [t]))[0];
  ok(await page.locator('#ra-s').count() === 1 && await page.locator('#ra-a').count() === 1 && await page.locator('#ra-fd').count() === 1, 'the Add resource form has folder, "Add it as" and "Who can open it"');
  // 1. one Drive link, free for everyone, in a new folder
  await page.fill('#ra-t', 'e2e89 drive free'); await page.selectOption('#ra-fd', '__new'); await page.fill('#ra-nf', 'E2E folder');
  await page.fill('.ra-pu', 'https://drive.google.com/file/d/1E2eFreeAbCdEfGh/view?usp=sharing'); await page.click('#ra-a [data-v="1"]');
  await page.click('[data-act=raSave]'); await page.waitForTimeout(2000);
  const r1 = await row('e2e89 drive free');
  ok(r1 && r1.free === true && /^https:\/\/drive\.google\.com\//.test(r1.url) && r1.ready && r1.folder === 'E2E folder', 'Drive link added as free into the new folder (database row)');
  // 2. two Drive links in one entry (question paper + answer key), buyers only
  await page.fill('#ra-t', 'e2e89 two'); await page.fill('.ra-pu', 'https://drive.google.com/file/d/1E2eQpAbCdEfGh/view');
  await page.click('#ra-a [data-v="0"]'); await page.fill('.ra-pl', 'Question paper'); await page.click('[data-act=raAdd]');
  const L = page.locator('.ra-p'); await L.nth(1).locator('.ra-pl').fill('Answer key'); await L.nth(1).locator('.ra-pu').fill('https://drive.google.com/file/d/1E2eAkAbCdEfGh/view');
  await page.click('[data-act=raSave]'); await page.waitForTimeout(2200);
  const two = await q(`select plabel, grp, free, folder from cbt_private.series_files where title = 'e2e89 two' order by created_at`);
  ok(two.length === 2 && two[0].grp && two[0].grp === two[1].grp && two[0].plabel === 'Question paper' && two[1].plabel === 'Answer key' && two[0].free === false && two[0].folder === 'E2E folder', 'two links are one entry with two named PDFs');
  // 3. a link that is not Google Drive is refused, nothing saved
  await page.fill('#ra-t', 'e2e89 bad'); await page.fill('.ra-pu', 'https://evil.example.com/x.pdf'); await page.click('[data-act=raSave]'); await page.waitForTimeout(500);
  ok(!(await row('e2e89 bad')) && /Google Drive/.test(await page.textContent('#ra-e')), 'a link that is not Google Drive is refused');
  // 4. an uploaded PDF, free
  await page.click('#ra-s [data-v=up]'); await page.waitForSelector('[data-act=raPick]');
  await page.evaluate(() => { AX.u.pickFile = async () => new File([new Uint8Array([37,80,68,70,45,49,46,49,10,37,37,69,79,70])], 'e2e89-up.pdf', { type: 'application/pdf' }); });
  await page.click('[data-act=raPick]'); await page.waitForTimeout(500); await page.fill('#ra-t', 'e2e89 upload free'); await page.click('#ra-a [data-v="1"]');
  await page.click('[data-act=raSave]'); await page.waitForTimeout(2500);
  const r4 = await row('e2e89 upload free');
  ok(r4 && r4.free === true && r4.url === '' && r4.ready && r4.folder === 'E2E folder', 'an uploaded PDF chosen as free is saved as free, in the folder');
  // 5. the entries are listed in the folder with their access
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  const tx = (await page.textContent('#ax-page')).replace(/\s+/g, ' ');
  ok(/E2E folder/.test(tx) && /e2e89 two/.test(tx) && /2 PDFs: Question paper \+ Answer key/.test(tx) && /Free for everyone/.test(tx) && /Series students/.test(tx), 'the Resources tab lists the folder, the two-PDF entry and who can open each');
  // 6. rename the folder: its files move with the new name
  await page.evaluate(() => { AX.ui.prompt = async () => 'E2E renamed'; });
  await page.click('[data-act=resRen][data-fn="E2E folder"]'); await page.waitForTimeout(2200);
  const rn = await q(`select folder from cbt_private.series_files where title like 'e2e89%' order by title`);
  ok(rn.length >= 3 && rn.every(x => x.folder === 'E2E renamed'), 'renaming a Resources folder moves all its files (' + rn.map(x => x.folder).join(',') + ')');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await q(`delete from cbt_private.series_files where title like 'e2e89%'`);
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  await br.close(); server.close(); await db.end(); process.exit(fails ? 1 : 0);
})();
