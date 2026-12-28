// Admin home on phones (light theme): totals of revenue, orders and students side by side, the strip, the cards that follow, the live
// bar. Computers and the dark theme keep the earlier page. By hand (not in CI):  PGDATABASE=e2e node tests/e2e/home_phone.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8790, BASE = `http://127.0.0.1:${PORT}/`;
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
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') { const s = body.toString(), a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a); body = Buffer.from(s.slice(0, a) + s.slice(b + 9)); }   // test only: no admin key gate
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (/cbt_admin[23]/.test(fn) && /overview/.test(req.postData()||'')) return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,active7:210,students:416,week:120,top:[],days:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d,i)=>({d,n:[8,34,39,17,21,17,7][i]}))})});
  if (/cbt_admin[23]/.test(fn) && /activity/.test(req.postData()||'')) return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,writing:5,online:12,items:[]})});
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

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.46","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await q(`delete from public.cbt_store_orders`);
  const Y=[[8.2,799],[9.1,799],[10.1,799],[10.4,799],[10.8,799],[11.3,799],[13.1,799],[13.3,499],[13.9,499],[16.5,799],[18.2,199],[20.3,799],[21.6,699]], N=['Aarav S','Diya P','Kabir M','Isha R','Rohan K','Meera J','Vihaan T','Anaya G','Arjun B','Sara D','Dev N','Tara V','Yash L'];
  for (let i=0;i<13;i++) await q(`insert into public.cbt_store_orders (code,item_title,amount,name,mobile,status,payer,utr,paid_at,created_at) select 'DM-'||$1::int,$2,$3::int,$4,'90000146'||(10+$1::int),'paid','P','UTRD'||$1::int,t,t from (select (date_trunc('day',now() at time zone 'Asia/Kolkata')-interval '1 day'+$5::float8*interval '1 hour') at time zone 'Asia/Kolkata' t) z`,[i,i%3?'NEET RANKERS TEST SERIES':'NEET ASPIRON TEST SERIES',Y[i][1],N[i],Y[i][0]]);
  for (const [i,n,v] of [[1,'Aarav S',799],[2,'Diya P',799],[3,'Kabir M',499]]) await q(`insert into public.cbt_store_orders (code,item_title,amount,name,mobile,status,payer,utr,paid_at,created_at) values ('DT-'||$1::int,'NEET RANKERS TEST SERIES',$2::int,$3,'90000147'||(10+$1::int),'paid','P','UTRT'||$1::int,now()-$1::int*interval '9 minutes',now()-$1::int*interval '9 minutes')`,[i,v,n]);
  await q(`insert into public.cbt_store_orders (code,item_title,amount,name,mobile,status,payer,utr,paid_at,created_at) select 'DX-'||i,'NEET RANKERS TEST SERIES',case when i%3=0 then 499 else 799 end,'Student '||i,'9'||lpad(i::text,9,'0'),case when i%9=0 then 'pending' else 'paid' end,'P','UTRX'||i,t,t from (select i, now()-interval '2 days'-((i*37%331)+(i*13%24)/24.0)*interval '1 day'*(i%5+1)/5.0 t from generate_series(1,420) i) z`);
  await q(`insert into cbt_private.students (name,mobile,status,salt,code_hash,created_at) select 'S'||i,'8'||lpad(i::text,9,'0'),'approved','x','x',now()-((i*29%300)*(i%4+1)/4.0)*interval '1 day' from generate_series(1,240) i`);
  // four live tests and two that come later
  await q(`do $$ declare s1 uuid; s2 uuid; now_ bigint:=(extract(epoch from now())*1000)::bigint; st uuid[]; begin
select id into s1 from cbt_private.series order by title limit 1; select id into s2 from cbt_private.series order by title desc limit 1;
insert into cbt_private.tests(series_id,title,opens_at,closes_at,active,duration) values
(s1,'PRO TEST 15 - STRUCTURE ORGANISATION IN ANIMAL',now_-3600000,now_+7200000,true,60),(s2,'CUMULATIVE TEST 03',now_-3600000,now_+7200000,true,60),(s1,'MEGA TEST 04',now_-3600000,now_+9000000,true,180),(s2,'ULTRA TEST 02',now_-3600000,now_+9000000,true,200),
(s1,'PRO TEST 09 - ELECTROCHEMISTRY',now_+86400000,now_+126400000,true,60),(s2,'CUMULATIVE TEST 04',now_+186400000,now_+206400000,true,60);
end $$;`);
  await q(`insert into cbt_private.results (student_id,test_id,test_title,score,max_score,correct,wrong,skipped,used_seconds,answers,created_at) select (select id from cbt_private.students order by mobile offset i%200 limit 1),(select id from cbt_private.tests order by title offset i%3 limit 1),'T',120+(i*37)%500,720,30,10,5,3000,'{}',now()-((i*29%76)*(i%4+1)/4.0)*interval '1 day' - (i%9)*interval '1 minute' from generate_series(1,420) i`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), errs = [];
  try { for (const [w, hh, theme] of process.env.PART === '2' ? [] : [[412, 915, 'light'], [412, 915, 'dark'], [1366, 900, 'light']]) {   // PART=1 or 2 runs one half, so both can run side by side on two databases
    const tag = w + ' ' + theme + ': ', p = await (await br.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: 'Asia/Kolkata' })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(t => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', JSON.stringify(t)); } catch (e) {} }, theme);
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    let ranges = 0; const asked = []; await p.route(SUPA + '/rest/v1/rpc/**', r => { try { asked.push(JSON.parse(r.request().postData()).p_action); } catch (e) {} if (/"range"/.test(r.request().postData() || '')) ranges++; return rpcRoute(r); });
    await p.goto(BASE + 'cp-dt764twzf54s5m.html'); await p.waitForSelector('#lg-p'); await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#ax-page');
    const shot = n => SHOTS ? p.screenshot({ path: path.join(SHOTS, `${n}_${w}_${theme}.png`) }) : null;
    const full = () => p.locator('.modal.full'), txt = () => full().innerText(), shut = async () => { await p.locator('.modal.full [data-close]').first().click(); await p.waitForTimeout(300); };
    const tile = async k => { await p.locator(`[data-sheet="${k}"]`).first().click(); await full().waitFor({ timeout: 5000 }); await p.waitForTimeout(400); };
    const range = async v => { await p.locator(`.modal.full [data-cp="r"][data-v="${v}"]`).click(); await p.waitForTimeout(150); };

    await p.waitForSelector('.hm-g .card h3',{timeout:9000}).catch(()=>{}); await p.waitForTimeout(1800);
    if (SHOTS) await p.screenshot({path:path.join(SHOTS,`home_${w}_${theme}.png`),fullPage:true});
    if ((w!==412||theme==='dark')) ok(await p.locator('.hm-lc').count()===4 && await p.locator('.hm-live,.hm-n').count()===0, tag+'the page is as before');
    if (w===412 && theme==='dark') { await p.evaluate(()=>AX.theme.set('light')); await p.waitForTimeout(500); ok(await p.locator('.hm-n').count()===1, 'turning to light draws the phone page'); await p.evaluate(()=>AX.theme.set('dark')); await p.waitForTimeout(500); ok(await p.locator('.hm-live,.hm-n').count()===0, 'back to dark draws the old page'); }
    if (w===412 && theme==='light') {
      { const g = await p.locator('#ax-ph').boundingBox(); ok(!g || g.height <= 2, tag+'no greeting and no refresh button on top'); }
      ok(await p.evaluate(() => { const u = document.querySelector('.hm-ul').getBoundingClientRect(), b = document.querySelector('.hm-tt .on').getBoundingClientRect(); return Math.abs(u.x + u.width / 2 - b.x - b.width / 2) < 3; }), tag+'the line is under the open name');
      ok(await p.locator('.hm-gz .hm-dot').count()===3, tag+'the graphs have their dot');
      const wheel = () => p.evaluate(() => { const B = [...document.querySelectorAll('.hm-tt button')].map(b => { const r = b.getBoundingClientRect(); return { on: b.classList.contains('on'), o: +getComputedStyle(b).opacity, h: r.height, x: r.x, e: r.right, c: r.x + r.width / 2 }; }), on = B.find(b => b.on), side = B.filter(b => !b.on && b.o > .05).sort((a, b) => a.c - b.c), m = innerWidth / 2; return Math.abs(on.c - m) < 2 && on.o === 1 && side.length === 2 && Math.abs((m - side[0].c) - (side[1].c - m)) < 2 && Math.abs(side[0].o - side[1].o) < .02 && side.every(b => b.o < .5 && b.h < on.h * .7 && b.x > 0 && b.e < innerWidth) && side[0].e < on.x && side[1].x > on.e; });
      ok(await wheel(), tag+'the open name is large in the middle, one faint name on each side at the same distance');
      const car = () => p.evaluate(() => { const L = [...document.querySelectorAll('.hm-sl')]; return L.findIndex(x => Math.abs(x.getBoundingClientRect().x - document.getElementById('hm-car').getBoundingClientRect().x) < 2); });
      ok(/Total revenue/.test(await p.innerText('.hm-sl >> nth=0')) && (await p.innerText('.hm-sl >> nth=0')).replace(/,/g,'').includes('₹'+(await q(`select sum(amount)::int s from public.cbt_store_orders where status='paid'`))[0].s), tag+'top: the total of all payments');
      await p.click('.hm-ta.r'); await p.waitForTimeout(900); ok(await car()===1 && /Orders/.test(await p.innerText('.hm-tt .on')), tag+'arrow: orders'); ok(await wheel(), tag+'the names turn with the page'); ok(await p.evaluate(() => { const b = document.querySelectorAll('.hm-sl .v')[1].getBoundingClientRect(); return Math.abs(b.x + b.width / 2 - innerWidth / 2) < 2; }), tag+'the page stops exactly in the middle'); ok(/Orders today/.test(await p.innerText('#hm-kc')) && !/Collected/.test(await p.innerText('#hm-kc')), tag+'the cards change to orders'); ok((await p.innerText('.hm-sl >> nth=1')).includes((await q(`select count(*)::int s from public.cbt_store_orders`))[0].s), tag+'all orders are counted, not only 300'); await shot('s2');
      await p.click('.hm-tt button:nth-child(3)'); await p.waitForTimeout(900); ok(await car()===2, tag+'name: students'); ok(await wheel(), tag+'the last name in the middle'); ok(/Access requests/.test(await p.innerText('#hm-kc')), tag+'the cards change to students'); await shot('s3');
      ok(!asked.includes('results'), tag+'the attempts are not read before their page is open');
      await p.click('.hm-ta.r'); await p.waitForTimeout(2600); { const n = (await q(`select count(*)::int n from cbt_private.results`))[0].n; ok(await car()===3 && (await p.innerText('.hm-sl >> nth=3')).includes(String(n)) && asked.filter(x => x==='results').length===1 && await wheel(), tag+'Tests: all ' + n + ' attempts, read once'); } ok(/Attempts today/.test(await p.innerText('#hm-kc')) && /Live now\s+4/.test(await p.innerText('#hm-kc')) && await p.locator('#hm-att7').count()===0, tag+'the cards change to tests, the lower graph is gone'); await shot('tests');
      ok(await p.locator('.hm-lr').count()===0 && /4 tests live/.test(await p.innerText('.hm-lb')), tag+'live tests are one closed bar');
      await p.click('.hm-lb'); await p.waitForTimeout(900); ok(await p.locator('.hm-lr').count()===4, tag+'tap opens the four tests'); await p.evaluate(()=>document.querySelectorAll('.hm-lr').forEach((r,i)=>{r.querySelector('[data-lcn=writing]').textContent=[3,1,0,1][i];r.querySelector('[data-lcn=done]').textContent=[3,1,6,2][i]})); await shot('open'); await p.click('.hm-lb'); await p.waitForTimeout(500); ok(await p.locator('.hm-lr').count()===0, tag+'tap closes');
      await p.evaluate(() => { scrollTo(0, 0); }); await p.click('.hm-ta.r'); await p.waitForTimeout(900); ok(/Revenue/.test(await p.innerText('.hm-tt .on')), tag+'after Tests comes Revenue again'); ok(await wheel(), tag+'both sides stay equal');
      for (const g of ['Weekly','Monthly','Yearly','Daily']) { await p.click('.hm-tr >> text='+g); await p.waitForTimeout(900); ok((await p.innerText('.hm-tr .on >> nth=0'))===g && await p.locator('#hm-car .hm-sl').count()===4, tag+g); { const n = { Daily: 30, Weekly: 12, Monthly: 12, Yearly: 3 }[g], want = (await q(`select coalesce(sum(amount),0)::int s from public.cbt_store_orders where status='paid' and paid_at >= ${g==='Yearly' ? "date_trunc('year', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' - interval '2 years'" : g==='Monthly' ? "(date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '11 months') at time zone 'Asia/Kolkata'" : "(date_trunc('day', now() at time zone 'Asia/Kolkata') - interval '" + (g==='Weekly' ? 83 : 29) + " days') at time zone 'Asia/Kolkata'"}`))[0].s; ok((await p.innerText('.hm-sl .s')).replace(/,/g,'').includes('₹' + want), tag+g+': the sum is the database’s'); } }
      { // a held finger reads the graph, and the total comes back
        const tot = await p.innerText('.hm-sl .v'), b = await p.locator('.hm-sl .hm-gz').first().boundingBox(), c = await p.context().newCDPSession(p), t = (type, x) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: b.y + 90 }] });
        await t('touchStart', b.x + 200); await p.waitForTimeout(400); await t('touchMove', b.x + 260); await p.waitForTimeout(150); await shot('hold');
        ok(/^\d+ Dec$/.test(await p.innerText('.hm-sl .c')) && await p.innerText('.hm-sl .v') !== tot && await car()===0, tag+'a held finger shows that day'); await t('touchEnd'); await p.waitForTimeout(100); ok(await p.innerText('.hm-sl .v') === tot && /Total revenue/.test(await p.innerText('.hm-sl .c')), tag+'the total comes back'); }
      { // two fingers: apart shows days, together weeks, months, years; the strip and the words follow, the pages stay
        const b = await p.locator('.hm-gz').first().boundingBox(), c = await p.context().newCDPSession(p), y = b.y + 100, mid = b.x + 230, pinch = async (d0, d1) => { const t = (type, d) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: mid - d / 2, y, id: 1 }, { x: mid + d / 2, y, id: 2 }] }); await t('touchStart', d0); for (let i = 1; i <= 12; i++) { await t('touchMove', d0 + (d1 - d0) * i / 12); await p.waitForTimeout(16); } await t('touchEnd'); await p.waitForTimeout(700); }, on = () => p.innerText('.hm-tr .on >> nth=0');
        const seen = [await on()]; for (let i = 0; i < 5; i++) { await pinch(260, 90); seen.push(await on()); if (!i) await shot('zoom_w'); } await shot('zoom_y'); ok(['Daily','Weekly','Monthly','Yearly'].every(g => seen.includes(g)), tag+'fingers together: days, weeks, months, years (' + seen.join(' ') + ')');
        for (let i = 0; i < 6; i++) await pinch(90, 260); await shot('zoom_d'); ok(await on()==='Daily' && / – .* · ₹[1-9]/.test(await p.innerText('.hm-sl .s')) && await car()===0, tag+'fingers apart: back to days, ' + await p.innerText('.hm-sl .s'));
        ok(!/NaN|undefined/.test(await p.innerHTML('#hm-car')), tag+'the graph has no broken numbers'); await p.click('.hm-tr >> text=Daily'); await p.waitForTimeout(900); ok(/Last 30 days/.test(await p.innerText('.hm-sl .s')), tag+'the button brings the 30 days back'); ok(!(await p.innerText('.hm-hint')).trim(), tag+'no old words stay under the graph'); }
      await p.click('.hm-tr [data-v=bars]'); await p.waitForTimeout(900); ok(await p.locator('.hm-gz').first().locator('.ba rect').count()>=29, tag+'bars'); await shot('bars'); await p.click('.hm-tr [data-v=num]'); await p.waitForTimeout(300); await shot('num'); ok(/₹2,097/.test(await p.innerText('.hm-tn')), tag+'numbers'); await p.click('.hm-tr [data-v=line]'); await p.waitForTimeout(300);
      await p.click('#hm-act .hm-fb'); await p.waitForTimeout(450); if (await p.locator('#hm-act .hm-more').count()) { const n=await p.locator('#hm-act .li').count(); await p.click('#hm-act .hm-more'); await p.waitForTimeout(200); ok(await p.locator('#hm-act .li').count()>n, tag+'show more activity'); }
      for (const [n, y] of [['top', 470]]) { await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(700); if (n === 'top') ok(await p.evaluate(() => getComputedStyle(document.querySelector('.ax-top'), '::after').display === 'none'), tag+'no fade under the top bar'); await shot(n); } await p.evaluate(() => scrollTo(0, 0));
      ok(!(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth)), tag+'nothing wider than the screen'); }
    }
    // what follows belongs to the open page, and every name, number, card and row opens the right place
    if (process.env.PART !== '1') { const c = await br.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: 'Asia/Kolkata', hasTouch: true }), p = await c.newPage(), asked = []; p.on('pageerror', e => errs.push(e.message)); const t = 'parts: ';
      await p.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', '"light"'); } catch (e) {} });
      await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
      await p.route(SUPA + '/rest/v1/rpc/**', r => { try { asked.push(JSON.parse(r.request().postData()).p_action); } catch (e) {} return rpcRoute(r); });
      await p.goto(BASE + 'cp-dt764twzf54s5m.html'); await p.waitForSelector('#lg-p'); await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#hm-low .card'); await p.waitForTimeout(3200);
      const ids = () => p.evaluate(() => [...document.querySelectorAll('#hm-low>*')].map(x => x.id || 'live').join(' ')), at = () => p.evaluate(() => location.hash), home = async () => { await p.evaluate(() => { location.hash = '#/home'; }); await p.waitForSelector('#hm-low .card'); await p.waitForTimeout(1500); }, open = () => p.evaluate(() => document.querySelector('.hm-tt .on').textContent);
      const WANT = [['Revenue', 'hm-pend hm-pay hm-earn hm-act', /^#\/payments/], ['Orders', 'hm-pend hm-ord hm-sold hm-act', /^#\/orders\/all/], ['Students', 'hm-pend hm-new hm-act', /^#\/students/], ['Tests', 'live hm-pend hm-ex hm-act', /^#\/results/]];
      for (const [i, [n, w, go]] of WANT.entries()) {
        if (i) { await p.click('.hm-ta.r'); await p.waitForTimeout(i === 3 ? 2600 : 1100); }
        const g = await ids(); ok(await open() === n && g.replace(' hm-seen', '') === w, t + n + ' shows its own parts (' + g + ')');
        const F = p.locator('.hm-f'), H = () => p.evaluate(() => [...document.querySelectorAll('.hm-f')].map(x => Math.round(x.getBoundingClientRect().height)).join(' ')), h0 = await H();
        ok(await F.count() >= 3 && await p.locator('.hm-f.on').count() === 0 && h0.split(' ').every(x => +x < 70) && !(await p.locator('.hm-f .hm-cb').first().isVisible()), t + n + ': every part is one closed line with an arrow (' + h0 + ')');
        if (SHOTS) { await p.evaluate(() => scrollTo(0, 560)); await p.waitForTimeout(700); await p.screenshot({ path: path.join(SHOTS, 'shut' + i + '.png') }); }
        for (let k = 0; k < await F.count(); k++) await F.nth(k).locator('.hm-fb').click(); await p.waitForTimeout(500);
        const cut = await p.evaluate(() => [...document.querySelectorAll('.hm-f')].filter(f => { const b = f.querySelector('.hm-cb'), h = f.querySelector('.card-h'); return !f.classList.contains('on') || b.clientHeight < 40 || b.scrollHeight > b.clientHeight + 1 || h.scrollWidth > h.clientWidth + 13 || f.querySelector('h3').scrollHeight > 30; }).map(f => f.id).join(' ')); ok(!cut, t + n + ': the arrows open every part in full ' + cut);
        await p.setViewportSize({ width: 360, height: 800 }); await p.waitForTimeout(150); const nar = await p.evaluate(() => { const X = [...document.querySelectorAll('.hm-fb')].map(b => Math.round(b.getBoundingClientRect().right)); return new Set(X).size === 1 && [...document.querySelectorAll('.hm-f h3')].every(x => x.scrollWidth <= x.clientWidth) && document.documentElement.scrollWidth <= innerWidth; }); await p.setViewportSize({ width: 412, height: 915 }); await p.waitForTimeout(150); ok(nar, t + n + ': the arrows stand in one line on a 360 phone, no name is cut');
        if (SHOTS) { await p.evaluate(() => scrollTo(0, 560)); await p.waitForTimeout(900); await p.screenshot({ path: path.join(SHOTS, 'low' + i + '.png') }); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); }
        await p.click('.hm-tt .on'); await p.waitForTimeout(500); const a = await at(); await home(); const back = await open();
        await p.locator('.hm-go').nth(i).click(); await p.waitForTimeout(500); const b = await at(); await home();
        ok(go.test(a) && go.test(b) && back === n && await open() === n, t + n + ': the name and the number open ' + a + ', coming back stays on ' + n); ok(await p.locator('.hm-f.on').count() === await F.count(), t + n + ': open parts stay open'); await p.locator('.hm-f h3').first().click(); await p.waitForTimeout(450); ok(await p.locator('.hm-f').first().evaluate(x => !x.classList.contains('on') && x.offsetHeight < 70), t + n + ': a tap on the name closes it'); await p.evaluate(() => { localStorage.removeItem('cx_hm_op'); localStorage.removeItem('hm_op'); [...document.querySelectorAll('.hm-f.on .hm-fb')].forEach(b => b.click()); });
      }
      await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
      { const cdp = await c.newCDPSession(p), sw = async (dx, n) => { for (let k = 0; k < n; k++) { const T = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y: 215 }] }), x0 = 206 - dx / 2; await T('touchStart', x0); for (let m = 1; m <= 8; m++) { await T('touchMove', x0 + dx * m / 8); await p.waitForTimeout(12); } await T('touchEnd'); } await p.waitForTimeout(700); }, seen = [], even = () => p.evaluate(() => { const L = [...document.querySelectorAll('.hm-tt button')].filter(b => +getComputedStyle(b).opacity > .05).map(b => { const r = b.getBoundingClientRect(); return r.x + r.width / 2 - innerWidth / 2; }).sort((a, b) => a - b); return L.length === 3 && Math.abs(L[0] + L[2]) < 2 && Math.abs(L[1]) < 2; });
        const N4 = WANT.map(x => x[0]), i0 = N4.indexOf(await open()); let good = true; for (let k = 1; k <= 5; k++) { await sw(-230, 1); const o = await open(); seen.push(o); good = good && o === N4[(i0 + k) % 4] && await even(); } for (let k = 4; k >= -1; k--) { await sw(230, 1); const o = await open(); seen.push(o); good = good && o === N4[(i0 + k + 8) % 4] && await even(); } ok(good, t + 'swiping goes round both ways, always equal: ' + seen.join(' ')); { const o = await open(); for (const [w, h] of [[412, 860], [412, 2000], [360, 800], [412, 915]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400); good = good && await open() === o && await even(); } ok(good, t + 'a changed screen size keeps the page'); }
        const kc = { Revenue: /Collected today/, Orders: /Orders today/, Students: /New today/, Tests: /Attempts today/ }, o = await open(); ok(kc[o].test(await p.innerText('#hm-kc')) && new RegExp('Total ' + (o === 'Tests' ? 'test' : o.toLowerCase())).test(await p.evaluate(() => { const c = document.getElementById('hm-car').getBoundingClientRect(); return [...document.querySelectorAll('.hm-sl')].find(x => Math.abs(x.getBoundingClientRect().x - c.x) < 2).textContent; })), t + 'name, page and cards still belong together'); }
      ok(asked.filter(x => x === 'results').length <= 2, t + 'the attempts are not downloaded again on every return (' + asked.filter(x => x === 'results').length + ')');
      for (const [i, sel, h1] of [[0, '#hm-pay .li', ''], [1, '#hm-ord .li', ''], [2, '#hm-new .li', '']]) { for (let k = 0; k < 4 && await open() !== WANT[i][0]; k++) { await p.click('.hm-ta.r'); await p.waitForTimeout(900); } await p.click(sel.split(' ')[0] + ' .hm-fb'); await p.waitForTimeout(450); const nm = (await p.locator(sel + ' .t').first().innerText()).trim(); await p.locator(sel).first().click(); await p.waitForTimeout(1200); const m = p.locator('.modal,.drawer').last(); ok(await m.count() === 1 && (await m.innerText()).includes(nm), t + 'a row of ' + sel.slice(1, 7) + ' opens ' + nm); await p.keyboard.press('Escape'); await p.waitForTimeout(500); }
      const K = await p.evaluate(() => [...document.querySelectorAll('#hm-kc a')].map(a => a.getAttribute('href'))); for (const k of K) { await p.evaluate(k => { location.hash = k; }, k); await p.waitForTimeout(700); if (await p.locator('text=This page hit a problem').count()) ok(false, t + k + ' has a problem'); } await home(); ok(K.length === 4, t + 'the cards lead to ' + K.join(' '));
      ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), t + 'nothing wider than the screen'); }
    ok(!errs.length, '17 no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } catch (e) { console.log('FAIL stopped:', e.message.slice(0, 400)); fails++; }
  await q(`delete from public.cbt_store_orders where code like 'MF-%'`);
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
