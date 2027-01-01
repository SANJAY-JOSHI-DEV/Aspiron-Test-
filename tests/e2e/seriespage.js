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
  await q(`insert into cbt_private.series_extra (series_id, video, details, faq, material, page) values ($1,'https://youtu.be/dQw4w9WgXcQ',$2::jsonb,$3::jsonb,$4::jsonb,$5::jsonb)`,
    [SID, JSON.stringify(['Two sets of faculty will be provided.', 'PDF notes of every class.']), JSON.stringify([{ q: 'Can I re-attempt a test?', a: 'Yes, once more after the first attempt.' }]), JSON.stringify([{ t: 'Modules', img: PIX, link: 'https://example.com/buy' }]), JSON.stringify({ vt: 'How this series works', vl: 'Hindi', vp: [{ at: '0:00', t: 'Test day, step by step' }, { at: '1:10', t: 'How the rank works' }], st: [{ w: 'Every Sunday', t: 'Give the test', l: '45 questions, 60 minutes' }, { w: 'Same evening', t: 'Result and All India rank', l: '' }], ask: '', ord: ['val', 'tiles', 'how', 'get', 'plans', 'inside', 'faq', 'books'], off: ['about'], tl: [], hd: { f: 'play', z: 'm', c: 'g', n: true, t: '', s: 'Major series', k: 'Aspiron Education' } })]);
  await q(`update cbt_private.plans set price = 999, mrp = 1999 where key = 'pro'`); await q(`update cbt_private.plans set price = 1999, mrp = 3999 where key = 'ultra'`);
  await q(`delete from public.cbt_store_orders where code = 'SPG1'`);
  // three shown reviews for the Reviews tab (v166 design A): 5★ with a reply, 4★, 2★
  await q(`delete from public.cbt_reviews where series_id = $1`, [SID]);
  await q(`insert into public.cbt_reviews (series_id, student_id, name, rating, body, status, reply, created_at) values
    ($1, gen_random_uuid(), 'Riya S.', 5, 'The questions feel exactly like NEET.', 'shown', 'Thank you Riya!', now() - interval '3 days'),
    ($1, gen_random_uuid(), 'Aman K.', 4, 'Rank list every Sunday keeps me going.', 'shown', '', now() - interval '2 days'),
    ($1, gen_random_uuid(), 'Kabir M.', 2, '', 'shown', '', now() - interval '1 day')`, [SID]);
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
    ok(JSON.stringify(tabs) === JSON.stringify(['Description', 'Resources', 'Tests', 'Premium', 'Reviews']), 'tabs 1 Description, Resources, Tests, Premium, Reviews (no Announcements tab): ' + tabs.join(', '));
    ok(await S(p, 'const b=root.querySelector(".utabs .ult");return !!b&&!!b.querySelector("svg")&&b.innerText.trim()==="Premium"'), 'tabs 2 the Premium tab has the crown icon');
    // v162: the name as the admin set it (v130), colours from the theme, the name docks into the top bar on scroll
    ok(await S(p, 'const h=root.querySelector(".spc-h");return !!h&&h.classList.contains("c-g")&&/Playfair Display/.test(h.getAttribute("style"))&&root.querySelector(".spc-k").innerText.trim().toLowerCase()==="aspiron education"&&root.querySelector(".spc-s").innerText.trim().toLowerCase()==="major series"'), 'head 1 font, colour, small line above and the line under the name come from Admin');
    ok(await S(p, 'const s=root.querySelector(".scr.spc"),h=getComputedStyle(root.host);return getComputedStyle(s).getPropertyValue("--spn").trim()===h.getPropertyValue("--hero2").trim()&&getComputedStyle(s).getPropertyValue("--spg").trim()===h.getPropertyValue("--acc1").trim()'), 'head 2 the page colours are the theme colours (hero, accent)');
    await S(p, 'root.querySelector("#scrB").scrollTop=2000'); await wait(700);
    ok(await S(p, 'const s=root.querySelector(".scr.spc"),m=root.querySelector(".spc-mt"),hd=root.querySelector(".scr-h").getBoundingClientRect(),r=m&&m.getBoundingClientRect();return s.classList.contains("sda")&&s.classList.contains("spd")&&!!r&&r.top>=hd.top-2&&r.bottom<=hd.bottom+2&&+getComputedStyle(root.querySelector(".spc-cv")).opacity===0'), 'head 3 scrolled: the name sits in the top bar and the cover is gone (scroll-tied motion on)');
    ok(await S(p, 'const c=(e,q)=>getComputedStyle(root.querySelector(e),q),b=c(".scr-h","::before"),t=c(".spc-tb");return b.backgroundColor===t.backgroundColor&&!/rgba|\\//.test(t.backgroundColor)&&b.opacity==="1"'), 'head 3b the docked top bar and the tabs are one solid card, nothing light shines through');
    { const g = await S(p, 'const q=x=>root.querySelector(x),r=x=>q(x).getBoundingClientRect(),R=(x,k)=>parseFloat(getComputedStyle(q(x))[k]),c=r(".spc-tb"),t=r(".spc-tr"),l=r(".spc-pl");return {pill:[R(".spc-pl","borderTopLeftRadius"),l.top-t.top,t.bottom-l.bottom],track:[R(".spc-tr","borderTopLeftRadius"),c.bottom-t.bottom,t.left-c.left,c.right-t.right],card:R(".spc-tb","borderBottomLeftRadius")}');
      ok(g.pill.slice(1).every(x => Math.abs(g.pill[0] + x - g.track[0]) < .6) && g.track.slice(1).every(x => Math.abs(g.track[0] + x - g.card) < .6), 'head 3c button, track and card have matching corners and even gaps (' + JSON.stringify(g) + ')'); }
    { const fit = []; for (const w of [360, 320]) { await p.setViewportSize({ width: w, height: 844 }); await wait(400); await click(p, '.spc-tb [data-v=v]'); await wait(1200);
        fit.push(await S(p, 'const c=root.querySelector(".spc-tb"),t=root.querySelector(".spc-tr"),b=root.querySelector(".spc-tb .on").getBoundingClientRect(),r=t.getBoundingClientRect();return {w:innerWidth,card:c.scrollWidth-c.clientWidth,scrolls:getComputedStyle(c).overflowX,track:t.scrollWidth-t.clientWidth,seen:b.left>=r.left&&b.right<=r.right}')); }
      ok(fit.every(x => x.seen && x.scrolls === 'visible' && x.card <= 0) && fit[0].track <= 0, 'head 3d small phones: all tabs fit at 360, at 320 the open one is moved into view, and the card itself never scrolls (' + JSON.stringify(fit) + ')');
      await p.setViewportSize({ width: 390, height: 844 }); await wait(400); await click(p, '.spc-tb [data-v=d]'); await wait(900); await S(p, 'root.querySelector("#scrB").scrollTop=2000'); await wait(600); }
    ok(await S(p, 'const m=root.querySelector(".spc-mt").getBoundingClientRect(),s=root.querySelector(".spc-ms").getBoundingClientRect();return Math.abs(s.left-m.left)<4&&s.top>=m.bottom-3&&s.top<=m.bottom+4'), 'head 4 the line under the name docks right under it, starting where the name starts');
    await S(p, 'root.querySelector("#scrB").scrollTop=0'); await wait(500);
    // Description
    await click(p, '.utabs [data-v=d]'); await wait(900);
    await shot(p, 'description-top');
    const d = await scr();
    ok(await S(p, 'const v=root.querySelector(".dz-val");return !!v&&/Valid till/.test(v.innerText)&&/DAYS?/.test(v.innerText)'), 'desc 1 the validity ring with the days left');
    ok(await S(p, 'return !!root.querySelector(".dz-vd img[src*=\\"dQw4w9WgXcQ\\"]")') && /How this series works/.test(d) && /Hindi/.test(d), 'desc 2 the video tile with its picture, the admin title and language');
    ok(await S(p, 'const t=[...root.querySelectorAll(".dz-tl .dz-k")].map(e=>e.innerText.trim().toLowerCase());return t[0]==="tests"'), 'desc 3 the Tests tile is there');
    ok(/How it works/.test(d) && /Every Sunday/i.test(d) && /Give the test/.test(d), 'desc 4 How it works shows the admin steps');
    ok(/What you get/.test(d) && /Compare plans/.test(d) && await S(p, 'const h=[...root.querySelectorAll(".dz-tb th")].map(e=>e.innerText.trim().toLowerCase());return h.includes("yours")&&h.includes("pro")') && /Video solutions/.test(d), 'desc 5 Compare plans is a table with the plan columns and every feature');
    ok(!await S(p, 'return !!root.querySelector(".sp-pane > .buybar")'), 'desc 6 no upgrade bar until a plan is picked');
    await click(p, '.dz-seg [data-i="1"]'); await wait(700);
    ok(await S(p, 'const b=root.querySelector(".sp-pane .buybar");return !!b&&/Upgrade to Pro/.test(b.innerText)&&!!root.querySelector(".dz-tb th.hl")'), 'desc 7 tapping Pro lights its column and shows Upgrade to Pro');
    await click(p, '.dz-seg [data-i="0"]'); await wait(500);
    ok(/Inside this series/.test(d) && /01/.test(d) && /Two sets of faculty/.test(d), 'desc 8 Inside this series is a numbered list');
    ok(/Recommended study material/.test(d) && await S(p, 'return !!root.querySelector(".mat[href=\\"https://example.com/buy\\"] img")'), 'desc 9 study material pictures open their link');
    ok(/Questions/.test(d) && /Can I re-attempt a test\?/.test(d) && d.indexOf('Questions') < d.indexOf('Recommended study material'), 'desc 10 FAQs, moved above study material by the admin order');
    ok(!/About this series/.test(d), 'desc 11 a section the admin hid (About) is not shown');
    await shot(p, 'description-top');
    await S(p, 'root.querySelector("#scrB").scrollTop=700'); await wait(500); await shot(p, 'description-mid');
    await S(p, 'root.querySelector("#scrB").scrollTop=3000'); await wait(500); await shot(p, 'description-bottom');
    await S(p, 'root.querySelector("#scrB").scrollTop=0');
    await click(p, '.dz-vd'); await wait(800);
    ok(await S(p, 'const f=root.querySelector("#sheet iframe.spv-f");return !!f&&/^https:\\/\\/www\\.youtube-nocookie\\.com\\/embed\\/dQw4w9WgXcQ/.test(f.src)') && /How the rank works/.test(await sheet()), 'desc 12 the video plays in the app with its parts');
    await click(p, '#sheet .dz-vp button:nth-child(2)'); await wait(300);
    ok(await S(p, 'return /start=70/.test(root.querySelector("#sheet iframe.spv-f").src)'), 'desc 13 a part jumps to its time (1:10)'); await shot(p, 'video');
    await click(p, '#scrim'); await wait(400);
    ok(await S(p, 'return !root.querySelector("#sheet iframe")'), 'desc 14 closing the sheet stops the video');
    ok(await click(p, '[data-a=spAsk]'), 'desc 15 Ask us is there'); await wait(1200);
    ok(/doubt/i.test(await S(p, 'return root.querySelector("#scrT").innerText')), 'desc 16 Ask us opens the Doubts page'); await p.goBack(); await wait(900);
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
    // Reviews tab (v166 design A)
    await click(p, '.utabs [data-v=v]'); await wait(1500);
    ok(await S(p, 'const b=root.querySelector(".rva-big b");return !!b&&b.innerText.trim()==="3.7"&&root.querySelectorAll(".rva-bars>div").length===5'), 'reviews 1 the summary shows the average and five bars');
    ok(await S(p, 'return root.querySelectorAll(".rva-t [data-a=rvStar]").length===5&&/Rate this series/.test(root.querySelector(".rva-w").innerText)'), 'reviews 2 Rate this series has five stars (the series is unlocked)');
    ok(await S(p, 'const c=[...root.querySelectorAll(".rva-c")];return c.length===3&&/Reply from Aspiron/.test(c[2].innerText)&&/Gave 2 stars/.test(c[0].innerText)'), 'reviews 3 one card per review, newest first; an empty review says Gave 2 stars; the reply shows');
    await shot(p, 'reviews');
    await click(p, '.rva-f [data-v=re]'); await wait(700);
    ok(await S(p, 'const c=root.querySelectorAll(".rva-c");return c.length===1&&/Riya/.test(c[0].innerText)'), 'reviews 4 With reply shows only the replied review');
    await click(p, '.rva-f [data-v="3"]'); await wait(700);
    ok(await S(p, 'const c=root.querySelectorAll(".rva-c");return c.length===1&&/Kabir/.test(c[0].innerText)'), 'reviews 5 3 stars & below shows only the 2-star review');
    await click(p, '.rva-f [data-v="5"]'); await wait(500); await click(p, '.rva-f [data-v=all]'); await wait(700);
    ok(await S(p, 'return root.querySelectorAll(".rva-c").length===3'), 'reviews 6 All shows every review again');
    await click(p, '.rva-t [data-r="4"]'); await wait(1500);
    ok(await p.evaluate(() => { const h = document.getElementById('rvAsk'); return !!h && h.shadowRoot.querySelectorAll('.st button.on').length === 4; }), 'reviews 7 tapping the 4th star opens the review popup with 4 stars');
    await shot(p, 'reviews-write');
    await p.evaluate(() => document.getElementById('rvAsk').shadowRoot.querySelector('.x').click()); await wait(700);
    ok(await p.evaluate(() => !document.getElementById('rvAsk')), 'reviews 8 the popup closes');
    await click(p, '.utabs [data-v=d]'); await wait(900);
    await click(p, '.utabs [data-v=p]'); await wait(1500);
    let pu = await scr();
    ok(await S(p, 'return root.querySelectorAll(".ulseg .ulpc").length===2&&root.querySelector(".ulseg .on").dataset.v==="pro"&&/₹999/.test(root.querySelector(".ulseg .on").innerText)'), 'ultra 1 two plan cards (Pro and Ultra) with their price, Pro is chosen for a Basic student');
    ok(await S(p, 'const b=root.querySelector(".ulbar");return !!b&&/₹999/.test(b.innerText)&&/Get Pro/.test(b.innerText)'), 'ultra 1b the bar at the bottom shows the Pro price and Get Pro');
    ok(await S(p, 'return root.querySelectorAll(".ulc").length>=3'), 'ultra 2 every feature is its own card');
    ok(/Question bank/.test(pu) && !/PYQ analyzer/.test(pu) && !/Doubt support/.test(pu), 'ultra 3 Pro shows only what Pro adds (no Ultra or Basic features)'); await shot(p, 'ultra-pro');
    await click(p, '.ulseg [data-v=ultra]'); await wait(700); pu = await scr();
    ok(/PYQ analyzer/.test(pu) && !/Question bank/.test(pu), 'ultra 4 tapping Ultra shows the Ultra features below');
    ok(await S(p, 'return root.querySelector(".ulseg .on").dataset.v==="ultra"&&/Get Ultra/.test(root.querySelector(".ulbar").innerText)&&/₹1,999/.test(root.querySelector(".ulbar").innerText)'), 'ultra 4b the Ultra card is chosen and the bar shows the Ultra price'); await shot(p, 'ultra-ultra');
    await click(p, '.ulc'); await wait(800);
    ok(/comes with/.test(await sheet()), 'ultra 5 a feature that is not in the plan opens the plan sheet'); await click(p, '#sheet [data-a=close]'); await wait(400);
    ok(await click(p, '[data-a=lbrUp].ulcmp'), 'ultra 6 Compare all plans opens the full list'); await wait(1200);
    ok(/Upgrade/.test(await S(p, 'return root.querySelector("#scrT").innerText')), 'ultra 7 the Upgrade (compare) page is open');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } finally { await br.close(); server.close(); await db.end(); }
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
