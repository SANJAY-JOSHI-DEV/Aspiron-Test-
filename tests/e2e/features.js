// One feature, one way to open (v3.js FEATURES list + openF): "Results" on Home (quick button AND the tile lower down)
// and in the menu all open the same Results page; Test History opens the history list; the 3D Lab opens the same from
// the Library and Tools. Also a static check that every menu item opens through FEATURES. Phone size, every Supabase call
// answered by the throw-away test database (tests/db/build.sh). Run by hand like the others (not in CI, to save minutes):
//   PGDATABASE=e2e node tests/e2e/features.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8781, BASE = `http://127.0.0.1:${PORT}/`;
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
const ob = p => S(p, 'const e=root.querySelector(".ob3");return e?e.innerText:null');
const wait = ms => new Promise(r => setTimeout(r, ms));
const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
const MOB = '9000000001', CODE = 'AAAA1111';
const V3 = fs.readFileSync(path.join(ROOT, 'v3.js'), 'utf8');

(async () => {
  // 0. static: every opener goes through the FEATURES list (one place per feature)
  ok(/const FEAT=\{/.test(V3) && /function openF\(/.test(V3), 'static 1 v3.js has the FEATURES list and openF');
  ok(!/const ULO=/.test(V3), 'static 2 the Ultra Learning cards have no list of their own (they use FEATURES)');
  const menuKeys = [...V3.matchAll(/mi\('[a-z]+','[^']+','([a-z0-9]+)'/g)].map(m => m[1]);
  const feat = new Set([...V3.slice(V3.indexOf('const FEAT={'), V3.indexOf('const FALIAS')).matchAll(/^ ([a-z0-9]+):\[/gm)].map(m => m[1]));
  const own = ['cat', 'home', 'series', 'lib', 'store', 'cd', 'about', 'terms', 'privacy', 'refund', 'contact', 'logout'];
  const alias = new Set([...((/const FALIAS=\{([^}]*)\}/.exec(V3)||[0,""])[1]).matchAll(/([a-z0-9]+):'/g)].map(m => m[1]));
  const lost = menuKeys.filter(k => !feat.has(k) && !alias.has(k) && !own.includes(k));
  ok(menuKeys.length > 15 && !lost.length, 'static 3 every menu item opens a feature from FEATURES or a menu-only page' + (lost.length ? ' (missing: ' + lost + ')' : ''));

  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.9"}', false)`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}', keep=$2::jsonb where mobile = $1`, [MOB, JSON.stringify({ pf: { cls: 'Class 12', exam: 'NEET' } })]);
  await q(`delete from cbt_private.rate_hits`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch();
  try {
    const c = await br.newContext({ viewport: { width: 390, height: 844 } });
    await c.addInitScript(() => { try { localStorage.setItem('cbt_v3', 'true'); localStorage.setItem('cbt_v3_onb', 'true'); } catch (e) {} });
    const p = await c.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p.goto(BASE + 'index.html'); await p.waitForSelector('#lp');
    await p.evaluate(() => { lpLogin(); login('code'); }); await p.waitForSelector('#ph');
    await p.fill('#ph', MOB); await p.fill('#cd', CODE); await p.click('#lbtn'); await wait(5000);
    const title = () => S(p, 'const t=root.querySelector("#scrT");return t&&root.querySelector(".scr.on,.scr.open,.scr")?t.innerText.trim():""');
    const home = async () => { await p.evaluate(() => { location.hash = '#/'; }); await wait(300); for (let i = 0; i < 8; i++) { if (!(await S(p, 'return document.body.classList.contains("x3s")||!!root.querySelector("#scrB")&&root.querySelector("#app3").classList.contains("scr-on")'))) break; await p.goBack(); await wait(400); } await S(p, 'const s=root.querySelector("#scrim");s&&s.classList.contains("open")&&s.click()'); await wait(500); };
    const opened = async (sel, want, label) => {
      const hit = await click(p, sel); await wait(1300);
      const t = await title(); ok(hit && t === want, label + ' (opened: "' + t + '")'); await p.goBack(); await wait(700);
    };
    await S(p, 'const s=root.querySelector("#scrim");s&&s.classList.contains("open")&&s.click()'); await wait(400);
    await opened('[data-a=qk][data-k=results]', 'Results', 'home 1 the Results quick button opens the Results page');
    await opened('[data-a=zone][data-k=results]', 'Results', 'home 2 the Results tile lower on Home opens the SAME Results page');
    await click(p, '#mnu'); await wait(900);
    await opened('#drawer [data-a=m][data-k=results]', 'Results', 'menu 1 Results & Ranks opens the Results page');
    await click(p, '#mnu'); await wait(900);
    await opened('#drawer [data-a=m][data-k=history]', 'Test history', 'menu 2 Test History opens the history list');
    await click(p, '#mnu'); await wait(900);
    await opened('#drawer [data-a=m][data-k=mistakes]', 'Mistake notebook', 'menu 3 Mistake Notebook opens the mistake notebook');
    // 3D Lab: from the Library and from Tools it is the same full-screen Lab
    await p.evaluate(() => { location.hash = '#/x/lib'; }); await wait(1500);
    ok(await click(p, '[data-a=f][data-k=lab3d]'), 'lab 1 the Library has the 3D models card'); await wait(3000);
    ok(await p.evaluate(() => !!document.getElementById('aspiron-3d-lab')), 'lab 2 the 3D Lab opens from the Library');
    await p.goBack(); await wait(1200);
    ok(await p.evaluate(() => !document.getElementById('aspiron-3d-lab')), 'lab 3 Back closes the 3D Lab');
    await p.evaluate(() => { location.hash = '#/x/tools'; }); await wait(1500);
    await click(p, '[data-a=tool][data-k=lab3d]'); await wait(2500);
    ok(await p.evaluate(() => !!document.getElementById('aspiron-3d-lab')), 'lab 4 the 3D Lab opens from Tools too');
    await p.goBack(); await wait(1200);
    // 3D Lab from INSIDE a test series (Ultra Learning card): opens the same Lab, with no plan wall in front (the Lab checks the plan inside)
    await p.evaluate(() => { location.hash = '#/'; }); await wait(1200);
    await click(p, '[data-a=qk][data-k=tests]'); await wait(1800);
    const ut = await click(p, '[data-a=xt][data-v=p]'); await wait(2500);
    await click(p, '[data-a=ulPick][data-v=ultra]'); await wait(800);
    const card = await S(p, 'const c=[...root.querySelectorAll(".ulc")].find(b=>/3D/i.test(b.dataset.l));if(!c)return null;const lk=c.classList.contains("lk");c.click();return {lk}');
    await wait(3000);
    ok(ut && card && !card.lk, 'lab 5 the series page has an Ultra Learning card for 3D models, not shown as locked' + (card ? '' : ' (no card)'));
    ok(await p.evaluate(() => !!document.getElementById('aspiron-3d-lab')), 'lab 6 the 3D Lab opens from inside the test series, like from the Library');
    await p.goBack(); await wait(1200);
    ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } finally { await br.close(); server.close(); await db.end(); }
  console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
