// v185: the Results page (v3.js resHubView) and the page of one series: every segment with no data and with data, a held-back
// result with its countdown and bell, the way to a test's own page and back, long names, nothing wider than the phone, themes.
// PART=main or PART=themes runs one half (two databases, two E2E_PORTs: both at the same time).
// Run by hand (not in CI): PGDATABASE=e2e node tests/e2e/results.js. SHOTS=<folder> keeps pictures. Fresh tests/db/build.sh database.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8793, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const PART = process.env.PART || '';
const SHOTS = process.env.SHOTS || '', db = new Client(), q = async (s, a) => (await db.query(s, a)).rows;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k)), vals = keys.map(k => body[k] == null ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try { const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) }); }
  catch (e) { if (!/does not exist/.test(e.message)) console.log('SQL ERROR', fn, e.message); return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) }); }
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const S = (p, f, a) => p.evaluate(([f, a]) => new Function('root', 'a', f)(document.querySelector('#v3host').shadowRoot, a), [f, a]);
const click = (p, sel) => S(p, 'const e=root.querySelector(a);if(e)e.click();return !!e', sel);
const pane = (p, i) => S(p, 'return root.querySelectorAll("#scrB .rh-pn")[a].innerText', i);
const NAMES = ['CHEMISTRY PRO TEST SERIES', 'NEET ASPIRON TEST SERIES', 'PHYSICS PRO TEST SERIES', 'BIOLOGY PRO TEST SERIES WITH A VERY LONG NAME <b>x</b>'], TESTS = ['PRO TEST 01 :- MOLE CONCEPT', 'Cumulative Test 1', 'Pro Test 03'];
const SID = i => `33333333-3333-3333-3333-33333333330${i}`, TID = (i, j) => `bbbbbbbb-0000-0000-0000-0000000000${i}${j}`;
const clean = async () => { await q(`delete from cbt_private.results where test_id::text like 'bbbbbbbb-%'`); await q(`delete from cbt_private.tests where id::text like 'bbbbbbbb-%'`); await q(`delete from cbt_private.series where id::text like '33333333-%'`); await q(`delete from cbt_private.students where mobile like '90000001%'`); };

// every palette, and a very light hero colour of your own: white and the accent stay clear on the dark top (runs the theme code of v3.js itself)
function palettes() {
  const V = fs.readFileSync(path.join(ROOT, 'v3.js'), 'utf8'), cut = (a, b) => V.slice(V.indexOf(a), V.indexOf(b, V.indexOf(a)));
  const code = cut('const TBASE=', 'const CHL=') + cut('const clone=', 'const oldMode=') + cut('const resolveMode=', '/* ---------- v94 theme extras') + cut('const hx=', 'const ART=') + cut('function rhTheme(', 'function applyTheme(');
  return new Function(code + `;const out=[];let n=0;for(const m in THEMES)for(const k of [...Object.keys(THEMES[m].pals),'own']){const v={},host={style:{setProperty:(a,b)=>v[a]=b},dataset:{}},own=k==='own',t={mode:m,pal:{[m]:own?'A':k},hue:null,cus:own?{[m]:{hero:'#ffe9a8',acc:'#ffee00'}}:{}};
    globalThis.host=host;rhTheme(t,m,own?'A':k,tkOf(t));n++;if(ccr(v['--rh1'],'#ffffff')<7||ccr(v['--rhg'],v['--rh1'])<4.5||ccr(v['--rhgOn'],v['--rhg'])<4.5)out.push(m+k)}return {n,out}`)();
}
(async () => {
  const pl = palettes(); ok(pl.n > 25 && !pl.out.length, `0 all ${pl.n} palettes: the dark top is readable ` + pl.out);
  await db.connect(); await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.7"}', false)`); await clean();
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}', keep=$1::jsonb`, [JSON.stringify({ pf: { cls: 'Class 12', exam: 'NEET' } })]); await q(`delete from cbt_private.rate_hits`);
  await q(`delete from cbt_private.results`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), errs = [];
  const open = async (w, th) => {
    const c = await br.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 }, deviceScaleFactor: +process.env.DPR || 1, hasTouch: w < 700 });
    await c.addInitScript(th => { try { localStorage.setItem('cbt_v3', 'true'); localStorage.setItem('cbt_v3_onb', 'true'); localStorage.setItem('cbt_v3_theme', JSON.stringify(th)); } catch (e) {} }, th);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await q(`update cbt_private.students set devices='{}'`); await p.goto(BASE + 'index.html'); await p.waitForSelector('#lp'); await p.evaluate(() => { lpLogin(); login('code'); }); await p.waitForSelector('#ph');
    await p.fill('#ph', '9000000001'); await p.fill('#cd', 'AAAA1111'); await p.click('#lbtn');
    await p.waitForFunction(() => { const h = document.querySelector('#v3host'); return h && h.shadowRoot.querySelector('[data-a=qk][data-k=results]'); }, null, { timeout: 20000 }); await wait(1200);
    await S(p, 'const s=root.querySelector("#scrim");s&&s.classList.contains("open")&&s.click()'); await wait(400); return p;
  };
  const results = async p => { await click(p, '[data-a=qk][data-k=results]'); await wait(1500); };
  const tab = async (p, i) => { await click(p, `.rh-tabs [data-i="${i}"]`); await wait(900); };
  const wide = p => S(p, 'const w=innerWidth;return [...root.querySelectorAll("#scrB .rh-pn")].flatMap((n,i)=>{const L=n.getBoundingClientRect().left;return [...n.querySelectorAll("*")].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.right-L>n.clientWidth+1||r.left-L<-1)}).map(e=>i+":"+(e.className.baseVal??e.className))})');
  const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const F = { mode: 'light', pal: { light: 'F' } };
  try {
    let p, x; if (PART !== 'themes') { p = await open(390, F); await results(p);
    ok(/No result is waiting/.test(await pane(p, 0)) && /No tests yet/.test(await pane(p, 1)) && /No ranks yet/.test(await pane(p, 2)) && /Nothing to analyse/.test(await pane(p, 3)) && /Mistake notebook/.test(await pane(p, 4)), '1 a new student: every segment says what comes here'); await shot(p, '0-new'); await p.context().close(); }
    // data: 4 series, 11 tests, a second attempt, a negative score, other students for the ranks
    const me = (await q(`select id from cbt_private.students where mobile='9000000001'`))[0].id, he = (await q(`select id from cbt_private.students where mobile='9000000002'`))[0].id;
    for (let i = 0; i < 4; i++) {
      await q(`insert into cbt_private.series select (jsonb_populate_record(s, jsonb_build_object('id',$1::text,'title',$2::text))).* from cbt_private.series s where is_free limit 1`, [SID(i), NAMES[i]]);
      for (let j = 0; j < 3; j++) await q(`insert into cbt_private.tests select (jsonb_populate_record(t, jsonb_build_object('id',$1::text,'title',$2::text,'series_id',$3::text,'sort_order',$4::int))).* from cbt_private.tests t where id='aaaaaaaa-0000-0000-0000-000000000004'`, [TID(i, j), TESTS[j], SID(i), j]);
    }
    const add = (st, i, j, sc, wr, h) => q(`insert into cbt_private.results (student_id,test_id,test_title,score,max_score,correct,wrong,skipped,used_seconds,answers,created_at) values ($1,$2,$3,$4,180,2,$5,3,600,'{}',now()-$6*interval '1 hour')`, [st, TID(i, j), TESTS[j], sc, wr, h]);
    const D = [[0, 0, 0, 12, 90], [0, 1, 8, 9, 80], [1, 0, 40, 20, 300], [1, 0, 72, 11, 70], [1, 1, 96, 8, 60], [2, 0, -6, 15, 250], [2, 1, 55, 6, 240], [3, 0, 120, 5, 260], [3, 1, 101, 7, 230], [3, 2, 140, 4, 20]];
    for (const d of D) await add(me, ...d); await add(he, 0, 0, 150, 3, 50);
    for (let i = 0; i < 5; i++) { const id = (await q(`insert into cbt_private.students select (jsonb_populate_record(s, jsonb_build_object('id',gen_random_uuid(),'mobile',$1::text,'name',$2::text))).* from cbt_private.students s where mobile='9000000002' returning id`, ['900000010' + i, ['Riya Sharma', 'Kabir Mehta', 'Neha Patel', 'Venkatanarasimharajuvaripeta Rao', 'Zoya Khan'][i]]))[0].id; await add(id, 0, 0, 145 - i * (i > 3 ? 30 : 6), 3, 49); }
    await q(`delete from cbt_private.rank_built`);   // the server keeps the overall ranks for 30 s
    if (PART !== 'themes') {
    p = await open(390, F); await results(p);
    const h = await pane(p, 1); ok(/YOUR TEST SERIES|Your test series/.test(h) && NAMES.every(n => h.includes(n)) && /10 attempts/.test(h) && /9 tests/.test(h), '2 History: the four series in full, 9 tests, 10 attempts');
    ok(!(await S(p, 'return !!root.querySelector("#scrB .rh-nm b b")')), '3 a name with HTML in it is shown as text');
    ok(await S(p, 'return root.querySelector(".scr").classList.contains("rhx")'), '4 the page has its dark top');
    x = await wide(p); ok(!x.length, '5 nothing is wider than the phone (390) ' + x.slice(0, 4)); await wait(600); await shot(p, '1-history');
    for (const [i, n] of [[0, 'waiting-empty'], [2, 'leaderboard'], [3, 'analysis'], [4, 'mistakes']]) { await tab(p, i); ok(await S(p, 'return root.querySelector(".rh-tabs .on").dataset.i===String(a)&&Math.abs(root.querySelector(".rh-pg").scrollLeft-a*innerWidth)<2', i), '6 tab ' + n); await shot(p, '2-' + n); }
    ok(/Your latest results/.test(await pane(p, 0)), '7 Waiting with nothing waiting: the latest results');
    ok(/Ahead of 17% of 7 students/.test(await pane(p, 2)), '8 Leaderboard: my own row'); ok(/3 wrong|Wrong answers/.test(await pane(p, 4)) && /^\s*77/.test(await pane(p, 4)), '9 Mistakes: wrong answers of the latest attempts (77)');
    await tab(p, 1); await click(p, `[data-a=histSer][data-id="${SID(1)}"]`); await wait(1400);
    let t = await S(p, 'return root.querySelector("#scrT").innerText+"\\n"+root.querySelector("#scrB").innerText'); ok(/NEET ASPIRON/.test(t) && /\+17\.8% since 1st/.test(t) && /47%/.test(t), '10 one series: average, tests, the change since the first attempt'); await shot(p, '3-series');
    await click(p, '[data-a=histOpen]'); await wait(1300); ok(await S(p, 'return /Result history/.test(root.querySelector("#scrT").innerText)&&!root.querySelector(".scr").classList.contains("rhx")'), '11 a test opens its own page, with the normal header'); await shot(p, '4-test');
    await p.goBack(); await wait(700); await p.goBack(); await wait(700); ok(await S(p, 'return root.querySelector("#scrT").innerText==="Results"&&root.querySelector(".rh-tabs .on").innerText==="History"'), '12 back, back: History again');
    await p.goBack(); await wait(700); const mc = await p.evaluate(() => document.querySelector('meta[name=theme-color]').content); ok(mc === '#f6f4ee', '13 closed: the status bar has the page colour again (' + mc + ')'); await p.context().close();
    }
    // a held-back result, 1 h ago, out in 2 h
    await q(`update cbt_private.tests set opens_at=cbt_private.now_ms()-7200000, closes_at=cbt_private.now_ms()+600000, result_at=cbt_private.now_ms()+7200000 where id=$1`, [TID(0, 2)]); await add(me, 0, 2, 50, 5, 1);
    if (PART !== 'themes') { p = await open(390, F); await results(p); const a = await pane(p, 0); await wait(2100); const b = await pane(p, 0);
    ok(/Result in/.test(a) && /01:5\d:\d\d|02:00:00/.test(a) && a !== b, '14 Waiting: the countdown runs'); ok(await S(p, 'const v=root.querySelector("[data-cda]");return v&&parseFloat(v.getAttribute("stroke-dasharray"))>30&&parseFloat(v.getAttribute("stroke-dasharray"))<36'), '15 the gauge shows a third of the wait'); ok(await S(p, 'return !!root.querySelector("#scrB [data-a=raBell]")'), '16 the bell is there'); await shot(p, '5-waiting'); await p.context().close(); }
    // small phone, dark, black, computer
    if (PART !== 'main') for (const [w, th, n] of [[320, F, 'small'], [390, { mode: 'dark', pal: { dark: 'A' } }, 'dark'], [390, { mode: 'black', pal: { black: 'A' } }, 'black'], [390, { mode: 'light', pal: { light: 'F' }, art: 'wave' }, 'art'], [390, { mode: 'light', pal: { light: 'B' } }, 'bw'], [390, { mode: 'light', pal: { light: 'A' }, hue: { h: 330, s: 80 } }, 'pink'], [1280, F, 'wide']]) {
      p = await open(w, th); await results(p); await tab(p, 1); await wait(500); x = await wide(p); ok(!x.length, `17 ${n}: nothing is cut or too wide ` + x.slice(0, 4)); await shot(p, '6-' + n); if (n !== 'art') { await tab(p, 2); await shot(p, '7-' + n + '-lb'); } await p.context().close();
    }
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  } catch (e) { fails++; console.log('FAIL', e.message); } finally { await clean(); await br.close(); server.close(); await db.end(); }
  console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
