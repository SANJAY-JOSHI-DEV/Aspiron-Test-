// Flash cards (v3.js, cx/m-flash.js, supabase_v106_flash_cards.sql): the admin function (save / list / delete and bad input),
// the student's deck list and card flipping from the Library, and the "being prepared" sheet for a plan feature that has no
// page yet, in Chromium at phone size, every Supabase call answered by the throw-away test database (tests/db/build.sh).
// Run by hand like the others (not in CI):  PGDATABASE=e2e node tests/e2e/flash.js   (SHOTS=dir to save screenshots)
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8777, BASE = `http://127.0.0.1:${PORT}/`;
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
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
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
// the v3 app lives in a shadow root
const S = (p, fn, arg) => p.evaluate(([f, a]) => { const r = [...document.querySelectorAll('*')].find(e => e.shadowRoot && e.id === 'v3host'); return new Function('root', 'a', f)(r.shadowRoot, a); }, [fn, arg]);
const click = (p, sel) => S(p, `const e=root.querySelector(a);if(!e)return false;e.click();return true`, sel);
const wait = ms => new Promise(r => setTimeout(r, ms));
const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
const MOB = '9000000002', CODE = 'BBBB2222', PW = 'OwnerPass2026x', SID = '11111111-1111-1111-1111-111111111111';
// A27-01: the bare password works only through the sign-in, so the test signs in once and uses the session token
let TOK = '';
const adm = (a, d) => q(`select public.cbt_admin_flash($1, $2, $3::jsonb) as r`, [TOK, a, JSON.stringify(d || {})]).then(r => r[0].r);

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.6"}', false)`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}', keep=$2::jsonb where mobile = $1`, [MOB, JSON.stringify({ pf: { cls: 'Class 12', exam: 'NEET' } })]);
  await q(`delete from cbt_private.rate_hits`); await q(`delete from cbt_private.flash_decks`);
  await q(`delete from cbt_private.settings where key = 'admin_gate'`); await q(`delete from cbt_private.admin_totp where acct = 'owner'`); await q(`delete from cbt_private.admin_fails`);
  TOK = (await q(`select public.cbt_admin_login('', $1, 'e2e') as r`, [PW]))[0].r.token;
  await q(`delete from cbt_private.plan_rows where label = 'Zebra tools'`); await q(`insert into cbt_private.plan_rows (section, label, v_free, v_basic, v_pro, v_ultra, sort, info) values ('Ultra', 'Zebra tools', 'no', 'no', 'no', 'yes', 99, 'Something new for students.')`);
  // ---- the admin function ----
  ok((await q(`select public.cbt_admin_flash('wrong-password','list','{}'::jsonb) as r`))[0].r.ok !== true, 'admin 1 a wrong password is refused');
  ok((await adm('save', { title: '  ', cards: [] })).error === 'title', 'admin 2 a deck needs a title');
  ok((await adm('save', { title: 'X', cards: 'nope' })).error === 'cards', 'admin 3 cards must be a list');
  const sv = await adm('save', { title: 'Biology <>cells', subject: 'Biology', sort: 1, cards: [{ f: 'Powerhouse of the cell?', b: 'Mitochondria' }, { f: 'Brain of the cell?', b: 'Nucleus' }, { f: '', b: 'empty front is dropped' }] });
  ok(sv.ok === true && sv.n === 2, 'admin 4 a deck is saved; a card with an empty side is dropped');
  const ls = await adm('list'); ok(ls.items.length === 1 && ls.items[0].title === 'Biology cells' && ls.items[0].cards.length === 2, 'admin 5 the list shows it, < and > are removed from the title');
  await adm('save', { title: 'Hidden deck', cards: [{ f: 'a', b: 'b' }], active: false });
  await adm('save', { title: 'Empty deck', cards: [] });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    const c = await br.newContext({ viewport: { width: 390, height: 844 } });
    await c.addInitScript(() => { try { localStorage.setItem('cbt_v3', 'true'); } catch (e) {} });
    const p = await c.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p.goto(BASE + 'index.html'); await p.waitForSelector('#lp');
    await p.evaluate(() => { lpLogin(); login('code'); }); await p.waitForSelector('#ph');
    await p.fill('#ph', MOB); await p.fill('#cd', CODE); await p.click('#lbtn'); await wait(5000);
    const scr = () => S(p, 'const b=root.querySelector("#scrB");return b?b.innerText:""');
    const sheet = () => S(p, 'return root.querySelector("#sheet").innerText');
    // ---- student: from the Library ----
    await p.evaluate(() => { location.hash = '#/x/lib'; }); await wait(1500);
    ok(await S(p, 'return !!root.querySelector("button[data-a=f][data-k=flash]")'), 'lib 1 the Flash cards tile in the Library is a real button');
    ok(await click(p, '[data-a=f][data-k=flash]'), 'lib 2 tapping it'); await wait(1500);
    let t = await scr();
    ok(/Biology cells/.test(t) && /2 cards/.test(t) && !/Hidden deck/.test(t) && !/Empty deck/.test(t), 'deck 1 the list shows only decks that are on and have cards'); await shot(p, 'flash-list');
    ok(await click(p, '[data-a=flOpen]'), 'deck 2 open a deck'); await wait(1500);
    t = await scr(); ok(/Card 1 of 2/.test(t) && /Powerhouse of the cell\?/.test(t) && /Mitochondria/.test(t), 'deck 3 the first card (question and answer faces)'); await shot(p, 'flash-front');
    await click(p, '[data-a=flFlip]'); await wait(700);
    ok(await S(p, 'return root.querySelector(".flc").classList.contains("on")'), 'deck 4 tapping the card flips it'); await shot(p, 'flash-back');
    await click(p, '[data-a=flStep][data-v="1"]'); await wait(500);
    t = await scr(); ok(/Card 2 of 2/.test(t) && /Brain of the cell/.test(t), 'deck 5 Got it moves to the next card, face up again');
    await click(p, '[data-a=flStep][data-v="0"]'); await wait(500);
    t = await scr(); ok(/Deck finished/.test(t) && /knew 1 of 2/.test(t) && /Study the 1 to review/.test(t), 'deck 6 the end shows how many were known'); await shot(p, 'flash-end');
    await click(p, '[data-a=flAgain]'); await wait(500);
    t = await scr(); ok(/Card 1 of 1/.test(t) && /Brain of the cell/.test(t), 'deck 7 "Study the ones to review" keeps only the card marked Again');
    // ---- a plan feature that has no page yet: Ultra Learning → the card opens a friendly "being prepared" sheet ----
    await p.evaluate(() => { location.hash = '#/x/test'; }); await wait(1500);
    await click(p, '[data-a=mySeries]'); await wait(1200); await click(p, '.bc [data-a=openSD]'); await wait(1500);
    await click(p, '.utabs [data-v=p]'); await wait(1500); await click(p, '.ulseg [data-v=ultra]'); await wait(700);
    ok(await click(p, '.ulc[data-l="Zebra tools"]'), 'soon 1 the new Admin → Plans label shows as a card in Ultra Learning'); await wait(800);
    ok(/Zebra tools/.test(await sheet()) && /being prepared/.test(await sheet()) && /Something new for students/.test(await sheet()) || /comes with/.test(await sheet()), 'soon 2 a feature without a page opens a sheet (plan sheet for a locked one, "being prepared" otherwise)');
    await shot(p, 'flash-soon');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } finally { await br.close(); server.close(); await q(`delete from cbt_private.flash_decks`); await q(`delete from cbt_private.plan_rows where label = 'Zebra tools'`); await db.end(); }
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
