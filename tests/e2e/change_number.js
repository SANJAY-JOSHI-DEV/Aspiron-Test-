// The student changes their own mobile number (v151): profile -> Change, the access code, the store follows but never changes it, the student's
// other phone follows, the admin finds them by the old number. By hand (not in CI):  PGDATABASE=e2e node tests/e2e/change_number.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8793, BASE = `http://127.0.0.1:${PORT}/`;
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

const S = (p, fn, arg) => p.evaluate(([f, a]) => { const r = document.getElementById('v3host'); return r && r.shadowRoot ? new Function('root', 'a', f)(r.shadowRoot, a) : null; }, [fn, arg]);
const click = (p, sel) => S(p, 'const e=root.querySelector(a);if(!e)return false;e.click();return true', sel);
const until = async (f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms;) { try { if (await f()) return true; } catch (e) {} await new Promise(r => setTimeout(r, 150)); } return false; };
const OLD = '9000015101', NEW = '9000015102', NEW2 = '9000015103', CODE = 'MMMM1111', ID = 'bbbbbbbb-0000-0000-0000-000000000152', IT = 'cccccccc-0000-0000-0000-000000000152';
const clean = async () => { await q(`delete from cbt_private.students where id = $1`, [ID]); await q(`delete from public.cbt_store_orders where mobile like '90000151%'`); await q(`delete from public.cbt_store_items where id = $1`, [IT]); await q(`delete from cbt_private.wallet_txn where mobile like '90000151%'`); };

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.50","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await clean();
  await q(`insert into cbt_private.students (id, name, mobile, status, salt, code_hash, keep) values ($1, 'Mover Kumar', $2, 'approved', 's152', cbt_private.hash_code('s152', $3), '{"pf":{"cls":"Class 12","exam":"NEET"}}')`, [ID, OLD, CODE]);
  await q(`insert into public.cbt_store_items (id, title, price, active, buy_on) values ($1, 'Move Series', 799, true, true)`, [IT]);
  await q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status) values ('MV-1', $1, 'Move Series', 799, 'Mover', $2, 'paid')`, [IT, OLD]);
  await q(`insert into cbt_private.wallet_txn (mobile, amount, kind) values ($1, 60, 'admin')`, [OLD]);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), errs = [];
  const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(600); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const page = async (init, arg, w) => {
    const p = await (await br.newContext({ viewport: { width: w || 390, height: 844 }, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(9000);
    await p.addInitScript(init, arg); await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute); return p;
  };
  const start = a => { try { if (localStorage.getItem('seeded')) return; localStorage.setItem('seeded', '1'); localStorage.setItem('cbt_v3', 'true'); localStorage.setItem('cbt_v3_onb', 'true');
    localStorage.setItem('cbt_dev', JSON.stringify(a.d)); localStorage.setItem('cbt_auth', JSON.stringify({ mobile: a.m, code: a.c, name: 'Mover Kumar' }));
    localStorage.setItem('store_me', JSON.stringify({ name: 'Mover Kumar', mobile: a.m, course: 'neet', cls: 'Class 12', city: 'Kota' })); localStorage.setItem('store_notify', JSON.stringify({ x: a.m })); } catch (e) {} };
  const ls = (p, k) => p.evaluate(x => JSON.parse(localStorage.getItem(x) || 'null'), k);
  const txt = p => S(p, 'const e=root.querySelector("#sheet");return e?e.innerText:""');
  const fill = (p, a, b, c) => S(p, 'a.forEach((v,i)=>root.querySelector("#mb"+(i+1)).value=v);root.querySelector("[data-a=mobGo]").click()', [a, b, c]);
  let p, p2, s;
  try {
    // two phones of the same student
    p = await page(start, { m: OLD, c: CODE, d: 'dev-e2e-mv1' }); p2 = await page(start, { m: OLD, c: CODE, d: 'dev-e2e-mv2' });
    await Promise.all([p, p2].map(async x => { await x.goto(BASE + 'index.html'); await until(async () => /^st1/.test((await ls(x, 'cbt_auth')).code)); }));
    await until(() => S(p, 'return !!root.querySelector("#dav,[data-a=davM],#mnu")')); await p.waitForTimeout(1500);
    // name and e-mail go to the account
    await p.evaluate(() => { location.hash = '#/'; }); await click(p, '#dav'); await p.waitForTimeout(400); await click(p, '#dmenu [data-k=profile]'); await p.waitForTimeout(900);
    ok(await S(p, 'return !!root.querySelector(".pf3 [data-a=f][data-k=mobile]")'), '1 the profile has Change next to the mobile number'); await shot(p, 'profile');
    await click(p, '#scrB [data-a=pfEdit]'); await p.waitForTimeout(500);
    await S(p, 'root.querySelector("#sheet [name=email]").value="mover@example.com";root.querySelector("[data-a=pfSave]").click()');
    ok(await until(async () => (await q(`select email from cbt_private.students where id = $1`, [ID]))[0].email === 'mover@example.com'), '2 the e-mail typed in the profile is on the account, so the admin sees it');
    await p.waitForTimeout(500);
    await click(p, '.pf3 [data-a=f][data-k=mobile]'); await until(async () => /Change mobile number/.test(await txt(p))); await shot(p, 'form');
    await fill(p, NEW, NEW2, CODE); ok(/do not match/.test(await txt(p)), '3 two different numbers are refused');
    await fill(p, NEW, NEW, 'XXXX9999'); ok(await until(async () => /access code is not correct/.test(await txt(p))) && !!(await ls(p, 'cbt_auth')), '4 a wrong access code: refused, and the phone stays signed in'); await shot(p, 'wrong');
    await fill(p, '9000000002', '9000000002', CODE); ok(await until(async () => /cannot be used/.test(await txt(p))), '5 the number of another student: refused');
    await fill(p, NEW, NEW, CODE); ok(await until(async () => /Number changed/.test(await txt(p))), '6 the right code: changed'); await shot(p, 'done');
    const a = await ls(p, 'cbt_auth'), m = await ls(p, 'store_me'), n = await ls(p, 'store_notify');
    ok(a.mobile === NEW && m.mobile === NEW && m.city === 'Kota' && n.x === NEW, '7 the app and the store on this phone use the new number');
    const o = (await q(`select mobile from public.cbt_store_orders where code = 'MV-1'`))[0], w = (await q(`select sum(amount) s from cbt_private.wallet_txn where mobile = $1`, [NEW]))[0];
    ok(o.mobile === NEW && +w.s === 60, '8 the order and the wallet are on the new number');
    await click(p, '[data-a=mobDone]'); await p.waitForTimeout(2500);
    ok((await ls(p, 'cbt_auth') || {}).mobile === NEW && await until(() => S(p, 'return !!root.querySelector("#dav")')), '9 after Done the app opens signed in with the new number');
    // the store: the number cannot be changed there
    await p.goto(BASE + 'store.html'); await p.waitForTimeout(1500); await p.evaluate(() => meSheet());
    ok(await p.locator('#sm').getAttribute('readonly') !== null && await p.locator('#sm').inputValue() === NEW && /student app/.test(await p.innerText('#smh')), '10 the store shows the number locked and says to change it in the app'); await shot(p, 'store');
    await p.evaluate(x => { document.querySelector('#sm').value = x; document.querySelector('[data-mesave]').click(); }, NEW2); await p.waitForTimeout(400);
    ok((await ls(p, 'store_me')).mobile === NEW && (await q(`select mobile from cbt_private.students where id = $1`, [ID]))[0].mobile === NEW, '11 forcing another number in the store changes nothing');
    // the other phone, straight to the store with the old number
    await p2.goto(BASE + 'store.html#x=' + IT); await p2.reload(); await p2.locator('#xp [data-buy]:visible').first().click();
    ok(await until(async () => (await q(`select count(*)::int c from public.cbt_store_orders where mobile = $1 and code <> 'MV-1'`, [NEW]))[0].c === 1) && (await q(`select count(*)::int c from public.cbt_store_orders where mobile = $1`, [OLD]))[0].c === 0, '12 the other phone orders on the new number by itself');
    await p2.goto(BASE + 'index.html');
    ok(await until(async () => (await ls(p2, 'cbt_auth')).mobile === NEW), '13 the other phone stays signed in and moves to the new number');
    // admin
    s = await page(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} }, null, 1200); await s.goto(BASE + 'cp-dt764twzf54s5m.html#/students'); await s.waitForSelector('#lg-p'); await s.fill('#lg-p', 'OwnerPass2026x'); await s.click('#lg-go');
    await s.locator('#sx-q').waitFor(); await s.fill('#sx-q', OLD);
    ok(await until(async () => /Mover Kumar/.test(await s.innerText('#sx-list')) && /old:/.test(await s.innerText('#sx-list'))), '14 admin: a search by the OLD number finds the student, with "old:" under the new number'); await shot(s, 'admin');
    await s.locator('#sx-list [data-act=open]').first().click(); ok(await until(async () => /Number changed/.test(await s.innerText('body')) && /mover@example\.com/.test(await s.innerText('body'))), '15 admin: the student page shows the change and the e-mail');
    ok(!errs.length, '16 no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } catch (e) { ok(false, 'stopped: ' + e.message); for (const [k, x] of Object.entries({ p, p2, s })) if (x) await shot(x, 'stop_' + k); }
  finally { await br.close(); server.close(); await clean(); await db.end(); }
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
