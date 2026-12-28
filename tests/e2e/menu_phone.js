// The admin menu (☰) on phones, light theme: narrow, no title, cross, search or scroll bar; Settings and Help in one line at the bottom.
// The dark theme keeps the earlier menu. By hand (not in CI):  PGDATABASE=e2e node tests/e2e/menu_phone.js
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
  try { for (const [w, hh, theme] of [[412, 915, 'light'], [412, 915, 'dark'], [1366, 900, 'light']]) {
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
    if (w === 1366) continue; const M = tag + 'menu: ';
    await p.click('#ax-menu'); await p.waitForSelector('.md-drawer'); await p.waitForTimeout(900); await shot('m1');
    const box = s => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom }; }, s);
    const D = await box('.md-drawer');
    if (theme === 'dark') { ok(D.w > 300 && (await box('.md-q')).h > 30 && (await box('.md-drawer .m-h')).h > 30, M+'dark stays as before'); continue; }
    ok(D.w <= 264, M+'narrower'); ok((await box('.md-drawer .m-h')).h <= 1 && (await box('.md-q')).h === 0, M+'no title, no cross, no search');
    for (const b of await p.locator('[data-mdg]').all()) { if (await b.getAttribute('aria-expanded') !== 'true') { await b.click(); await p.waitForTimeout(80); } } await p.waitForTimeout(500);
    const F = await p.evaluate(() => { const [a, b] = [...document.querySelectorAll('.md-ft .btn')].map(e => e.getBoundingClientRect()), n = document.querySelector('#md-nav'), m = document.querySelector('.md-drawer .m-b'); return { line: Math.abs(a.y - b.y) < 1 && b.x > a.x, bottom: innerHeight - b.bottom, long: n.scrollHeight > n.clientHeight, bar: n.offsetWidth - n.clientWidth, side: m.scrollWidth > m.clientWidth || n.scrollWidth > n.clientWidth, over: n.getBoundingClientRect().bottom <= a.y + 1 }; });
    ok(F.line && F.bottom < 40 && F.over, M+'Settings and Help in one line at the bottom, never over the pages'); ok(F.long && !F.bar && !F.side, M+'a long list scrolls without a bar, nothing sideways'); await shot('m2');
    await p.evaluate(() => { document.querySelector('#md-nav').scrollTop = 200; }); const last = p.locator('[data-mdg]').nth(3); await p.evaluate(() => { const n = document.querySelector('#md-nav'); window._b = n.scrollTop; [...n.querySelectorAll('[data-mdg]')].pop().click(); }); await p.waitForTimeout(150); ok(await p.evaluate(() => document.querySelector('#md-nav').scrollTop > 0), M+'the list stays where it was when a part closes');
    await p.mouse.click(390, 500); await p.waitForTimeout(500); ok(!(await p.locator('.md-drawer').count()), M+'a tap beside it closes it');
    await p.click('#ax-menu'); await p.waitForTimeout(500); await p.click('.md-ft a[href="#/settings"]'); await p.waitForTimeout(700); ok(/settings/.test(p.url()) && !(await p.locator('.md-drawer').count()), M+'Settings opens');
    await p.click('#ax-menu'); await p.waitForTimeout(500); await p.click('#md-help'); await p.waitForTimeout(700); ok(await p.locator('.modal').count() === 1, M+'Help opens');
    }
    ok(!errs.length, '17 no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  } catch (e) { console.log('FAIL stopped:', e.message.slice(0, 400)); fails++; }
  await q(`delete from public.cbt_store_orders where code like 'MF-%'`);
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
