// The series page of the new design (v3.js, supabase_v104_series_extra.sql): the top bar (SP points, bell, three dots with
// Share / SP points / Receipt), Announcements opened from the bell, the Description sections the admin fills (orientation
// video, other details, FAQs, study material, compare plans) and the Pro & Ultra tab, in Chromium at phone size, every
// Supabase call answered by the throw-away test database (tests/db/build.sh). Run by hand like purchases.js (not in CI):
//   PGDATABASE=e2e node tests/e2e/seriespage.js   (SHOTS=dir to save screenshots)
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8776, BASE = `http://127.0.0.1:${PORT}/`;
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
const MOB = '9000000002', CODE = 'BBBB2222', SID = '11111111-1111-1111-1111-111111111111', ITEM = 'cccccccc-0000-0000-0000-000000000001', PRO = 'cccccccc-0000-0000-0000-0000000000b2';
const PIX = 'https://example.com/a.png';

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.7"}', false)`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}', keep=$2::jsonb where mobile = $1`, [MOB, JSON.stringify({ pf: { cls: 'Class 12', exam: 'NEET' } })]);
  await q(`delete from cbt_private.rate_hits`);
  // what the admin fills: dates, includes, a Pro upgrade plan, and the v104 extras
  await q(`delete from cbt_private.series_meta where series_id = $1`, [SID]); await q(`delete from cbt_private.series_extra where series_id = $1`, [SID]);
  await q(`delete from public.cbt_store_items where id = $1`, [PRO]);
  await q(`update public.cbt_store_items set mrp = 999, features = $2::jsonb, image = '' where id = $1`, [ITEM, JSON.stringify(['Full syllabus mock tests', 'All India rank'])]);
  await q(`insert into public.cbt_store_items(id,title,price,mrp,active,buy_on,series_id,features) values ($1,'NEET Series Pro',1499,2999,true,true,$2,$3::jsonb)`, [PRO, SID, JSON.stringify(['Full syllabus mock tests', 'All India rank', 'Video solutions'])]);
  await q(`insert into cbt_private.series_meta (series_id, starts_at, ends_at, features, upgrades) values ($1, 1788220800000, 1811731200000, $2::jsonb, $3::jsonb)`, [SID, JSON.stringify(['Full syllabus mock tests', 'All India rank']), JSON.stringify([{ item: PRO, label: 'Pro' }])]);
  await q(`insert into cbt_private.series_extra (series_id, video, details, faq, material) values ($1,'https://youtu.be/dQw4w9WgXcQ',$2::jsonb,$3::jsonb,$4::jsonb)`,
    [SID, JSON.stringify(['Two sets of faculty will be provided.', 'PDF notes of every class.']), JSON.stringify([{ q: 'Can I re-attempt a test?', a: 'Yes, once more after the first attempt.' }]), JSON.stringify([{ t: 'Modules', img: PIX, link: 'https://example.com/buy' }])]);
  await q(`update cbt_private.plans set price = 999, mrp = 1999 where key = 'pro'`); await q(`update cbt_private.plans set price = 1999, mrp = 3999 where key = 'ultra'`);
  await q(`delete from public.cbt_store_orders where code = 'SPG1'`);
  await q(`insert into public.cbt_store_orders(code,item_title,amount,name,mobile,status,list_price,coupon_code,coupon_off,paid_at) values ('SPG1','NEET Series',499,'Paid Student',$1,'paid',499,null,0,now())`, [MOB]);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    const c = await br.newContext({ viewport: { width: 390, height: 844 } });
    await c.addInitScript(() => { try { localStorage.setItem('cbt_v3', 'true'); } catch (e) {} });
    const p = await c.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') }));
    await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p.goto(BASE + 'index.html'); await p.waitForSelector('#lp');
    await p.evaluate(() => { lpLogin(); login('code'); }); await p.waitForSelector('#ph');
    await p.fill('#ph', MOB); await p.fill('#cd', CODE); await p.click('#lbtn'); await wait(5000);
    const scr = () => S(p, 'const b=root.querySelector("#scrB");return b?b.innerText:""');
    const sheet = () => S(p, 'return root.querySelector("#sheet").innerText');
    // My Test Series → Open Test Series
    await p.evaluate(() => { location.hash = '#/x/test'; }); await wait(1500);
    ok(await click(p, '[data-a=mySeries]'), 'series 0 the My Test Series tile is on the Tests page'); await wait(1200);
    await shot(p, 'my-series');
    ok(await click(p, '.bc [data-a=openSD]'), 'series 1 Open Test Series is on the card'); await wait(1500);
    // top bar
    const bar = await S(p, 'const r=root.querySelector("#scrR");return r?r.innerHTML:""');
    ok(!/spxp/.test(bar) && /data-a="annOpen"/.test(bar) && /data-a="spMore"/.test(bar), 'topbar 1 only the bell and the three dots are in the top bar (no points chip)');
    ok(await S(p, 'const b=root.querySelector("#scrR [data-a=spMore]");const s=getComputedStyle(b);return s.backgroundColor==="rgba(0, 0, 0, 0)"&&parseFloat(s.borderTopWidth)===0'), 'topbar 2 the bell and the three dots have no box behind them');
    const tabs = await S(p, 'return [...root.querySelectorAll(".utabs button")].map(b=>b.innerText.trim())');
    ok(JSON.stringify(tabs) === JSON.stringify(['Description', 'Resources', 'Tests', 'Ultra Learning', 'Reviews']), 'tabs 1 Description, Resources, Tests, Ultra Learning, Reviews (no Announcements tab): ' + tabs.join(', '));
    ok(await S(p, 'const b=root.querySelector(".utabs .ult");return !!b&&!!b.querySelector("svg")&&!!b.querySelector(".ul-t")'), 'tabs 2 Ultra Learning has the crown icon and the shining text');
    // Description
    await click(p, '.utabs [data-v=d]'); await wait(900);
    await shot(p, 'description-top');
    const d = await scr();
    ok(/Choose a plan/.test(d) && /Compare plans/.test(d) && /Pro/.test(d), 'desc 1 plans with a Compare plans button');
    ok(/Orientation video/.test(d) && await S(p, 'return !!root.querySelector(".vidc img[src*=\\"dQw4w9WgXcQ\\"]")'), 'desc 2 the orientation video card with its picture');
    ok(/Other details/.test(d) && /01/.test(d) && /Two sets of faculty/.test(d) && /02/.test(d), 'desc 3 Other details are a numbered list');
    ok(/Recommended study material/.test(d) && await S(p, 'return !!root.querySelector(".mat[href=\\"https://example.com/buy\\"] img")'), 'desc 4 study material pictures open their link');
    ok(/FAQs/.test(d) && /Can I re-attempt a test\?/.test(d), 'desc 5 FAQs');
    await S(p, 'root.querySelector("#scrB").scrollTop=700'); await wait(500); await shot(p, 'description-mid');
    await S(p, 'root.querySelector("#scrB").scrollTop=3000'); await wait(500); await shot(p, 'description-bottom');
    await S(p, 'root.querySelector("#scrB").scrollTop=0');
    await click(p, '[data-a=spCmp]'); await wait(700);
    const cm = await sheet(); ok(/Compare plans/.test(cm) && /Video solutions/.test(cm) && /Your plan/.test(cm) && /Pro/.test(cm), 'desc 6 Compare plans lists every feature per plan'); await shot(p, 'compare'); await click(p, '#sheet [data-a=close]'); await wait(400);
    // three dots
    await click(p, '#scrR [data-a=spMore]'); await wait(700);
    const mt = await sheet();
    ok(/Share test series/.test(mt) && /\d+\s*AP/.test(mt) && /Aura Points/.test(mt) && /Receipt/.test(mt), 'menu 1 the three dots hold Share, AP (Aura Points) and Receipt (paid series)'); await shot(p, 'menu');
    await click(p, '#sheet [data-a=spReceipt]'); await wait(1500);
    const rc = await scr(); ok(/NEET Series/.test(rc) && /SPG1|499/.test(rc), 'menu 2 Receipt opens this series\' receipt directly'); await shot(p, 'receipt');
    await p.goBack(); await wait(800);
    // bell → announcements page
    await click(p, '#scrR [data-a=annOpen]'); await wait(1200);
    ok(await S(p, 'return root.querySelector("#scrT").innerText==="Announcements"'), 'bell 1 the bell opens the Announcements page'); await shot(p, 'announcements'); await p.goBack(); await wait(800);
    // Ultra Learning
    await click(p, '.utabs [data-v=p]'); await wait(1500);
    let pu = await scr();
    ok(await S(p, 'return root.querySelectorAll(".ulseg button").length===2&&root.querySelector(".ulseg .on").innerText.trim()==="Pro"'), 'ultra 1 a Pro | Ultra switch, Pro is open for a Basic student');
    ok(await S(p, 'return root.querySelectorAll(".ulc").length>=3'), 'ultra 2 every feature is its own card');
    ok(/Question bank/.test(pu) && !/PYQ analyzer/.test(pu) && !/Doubt support/.test(pu), 'ultra 3 Pro shows only what Pro adds (no Ultra or Basic features)'); await shot(p, 'ultra-pro');
    await click(p, '.ulseg [data-v=ultra]'); await wait(700); pu = await scr();
    ok(/PYQ analyzer/.test(pu) && !/Question bank/.test(pu), 'ultra 4 tapping Ultra shows the Ultra features below'); await shot(p, 'ultra-ultra');
    await click(p, '.ulc'); await wait(800);
    ok(/comes with/.test(await sheet()), 'ultra 5 a feature that is not in the plan opens the plan sheet'); await click(p, '#sheet [data-a=close]'); await wait(400);
    ok(await click(p, '[data-a=lbrUp].btn.ghost'), 'ultra 6 Compare all plans opens the full list'); await wait(1200);
    ok(/Upgrade/.test(await S(p, 'return root.querySelector("#scrT").innerText')), 'ultra 7 the Upgrade (compare) page is open');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } finally { await br.close(); server.close(); await db.end(); }
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
