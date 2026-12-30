// Level Up and My profile (v183): the four tabs, the league, ranks and medals, the profile set-up (3D avatar, background,
// frame, own photo, goal), the share card and the daily box, for a new student, one in the middle and an Aspiron Doctor.
// XP, league and ranks are made up here (stubs), everything else is answered by the throw-away test database; the last part
// uses the real functions (supabase_v153_avatars.sql): the chosen avatar comes back on another phone and another student
// sees it, never the photo. Run by hand (not in CI):   PGDATABASE=e2e node tests/e2e/levelup.js     SHOTS=<folder> for pictures
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8793, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const SHOTS = process.env.SHOTS || '', PART = process.env.PART || '', DPR = +process.env.DPR || 1;
const db = new Client();
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0; const missing = new Set();
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { missing.add(p); res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
/* ---------- made-up numbers ---------- */
const NM = 'Aarav S.,Diya P.,Kabir M.,Isha R.,Rohan K.,Meera J.,Vihaan T.,Anaya G.,Arjun B.,Sara D.,Dev N.,Tara V.,Yash L.,Naina C.,Harsh W.,Pari O.,Ishaan F.,Zoya A.,Manav H.,Kiara E.,Reyansh U.,Tanvi Q.,Ayaan I.,Mahi Z.,Karan Y.,Simran X.,Neel S.,Ritika P.,Om M.,Avni R.,Samar K.,Gauri J.,Laksh T.,Myra G.,Veer B.,Aditi D.,Parth N.,Jiya V.,Aryan L.,Khushi C.,Tejas W.,Rhea O.,Nikhil F.,Fatima A.'.split(',');
const base = { ok: true, tests: 1, live: 0, full: 0, correct: 12, attempted: 20, practice: 0, acc90: 0, parts: { live: 0, first: 24, re: 0, bonus: 0, practice: 18 }, series: 'NEET Test Series' };
const ME = {
  fresh: { ...base, xp: 42, week_xp: 0, streak: 0, best_streak: 1, shields: 1, week: ['none', 'none', 'today', 'next', 'next', 'next', 'next'], today: { qs: 0, test_qs: 0, practice_qs: 0, done: false }, level: 1, dr: false, promos: 0, top3: 0, wins: 0 },
  mid: { ...base, xp: 1180, week_xp: 214, tests: 18, live: 7, full: 9, correct: 640, attempted: 900, practice: 388, acc90: 2, parts: { live: 420, first: 330, re: 60, bonus: 110, practice: 260 }, streak: 9, best_streak: 12, shields: 1, week: ['done', 'shield', 'today', 'next', 'next', 'next', 'next'], today: { qs: 18, test_qs: 0, practice_qs: 18, done: false }, level: 3, dr: false, promos: 2, top3: 1, wins: 0 },
  dr: { ...base, xp: 21840, week_xp: 612, tests: 120, live: 40, full: 61, correct: 4310, attempted: 7000, practice: 2900, acc90: 18, parts: { live: 9000, first: 6000, re: 900, bonus: 2040, practice: 3900 }, streak: 64, best_streak: 64, shields: 2, week: ['done', 'done', 'done', 'next', 'next', 'next', 'next'], today: { qs: 40, test_qs: 20, practice_qs: 20, done: true }, level: 10, dr: true, promos: 9, top3: 3, wins: 1 } };
const AV = ['m1', 'f1', 'm2', 'f2', 'm3', 'f3', 'm4', 'f4', 'm5', 'f5'];
function league(w) { const me = ME[w], rank = { fresh: 0, mid: 6, dr: 2 }[w]; if (!rank) return { ok: true, me, in: false, level: 1, n: 0, third: 0, next_mark: 250, members: [], history: [], ends_at: Date.now() + 4.6 * 864e5 };
  let k = 0; const M = Array.from({ length: 45 }, (_, i) => { const r = i + 1, m = r === rank, xp = m ? me.week_xp : r < rank ? me.week_xp + (rank - r) * 38 : Math.max(3, Math.round(me.week_xp * Math.pow((46 - r) / (46 - rank), 1.5)) - 2);
    return { rank: r, name: m ? 'Free S.' : NM[k], xp, me: m, dr: w === 'dr', series: r % 3 ? 'NEET Test Series' : 'Rank Booster 2027, Class 12 full syllabus', streak: (r * 7) % 11, zone: r <= 15 ? (w === 'dr' ? 'stay' : r % 4 === 2 ? 'ready' : 'up') : r > 30 ? 'down' : 'stay', ...(m || r % 5 === 0 ? {} : { av: AV[k % 10], bg: k % 14, fr: k % 5 }), ...(m ? {} : { z: k++ }) } });
  return { ok: true, me, in: true, level: me.level, n: 45, third: 15, next_mark: 1500, members: M, history: [{ week: '2026-12-21', level: me.level, rank: 4, zone: 'up', xp: 320 }, { week: '2026-12-14', level: me.level, rank: 18, zone: 'stay', xp: 130 }], ends_at: Date.now() + 4.6 * 864e5 } }
function board(w, per) { const me = ME[w], T = NM.slice(0, 40).map((n, i) => ({ name: n, pts: Math.round((per === 'week' ? 640 : 21000) * Math.pow(.93, i)), rank: i + 1, me: false, series: 'NEET Test Series', tests: 30, live: 10, full: 12, correct: 900, attempted: 1200, practice: 500, acc90: 5, streak: i % 9, best_streak: 20, level: Math.max(1, 9 - Math.floor(i / 4)), dr: i === 0, promos: 5, top3: 1, wins: 1, xp: 9000 - i * 90, av: AV[i % 10], bg: i % 8, fr: i % 5 }));
  const mine = w === 'fresh' ? null : { ...me, name: 'Free S.', me: true, pts: per === 'week' ? me.week_xp : me.xp, rank: w === 'dr' ? 2 : 61, level: me.level }; if (w === 'dr') T.splice(1, 1, mine);
  return { ok: true, period: per, total: 300, top: T, mine, me } }
let WHO = 'mid', REAL = false; const DOWN = {};
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0]; let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const J = (o, s) => route.fulfill({ status: s || 200, contentType: 'application/json', body: JSON.stringify(o) });
  if (!/^[a-z0-9_]+$/.test(fn)) return J({}, 400);
  if (DOWN[fn]) return DOWN[fn] === 404 ? J({ code: 'PGRST202' }, 404) : route.abort();
  if (!REAL) { if (fn === 'cbt_xp_me') return J(ME[WHO]); if (fn === 'cbt_league') return J(league(WHO)); if (fn === 'cbt_xp_board') return J(board(WHO, body.p_period)); }
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k)), vals = keys.map(k => body[k] == null ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try { return J((await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals))[0].r); }
  catch (e) { if (!/does not exist/.test(e.message)) console.log('SQL ERROR in', fn, ':', e.message); return J({ code: 'PGRST202', message: e.message }, 404); }
}
const S = (p, fn, a) => p.evaluate(([f, a]) => new Function('root', 'a', f)(document.getElementById('v3host').shadowRoot, a), [fn, a]);
const click = (p, sel) => S(p, 'const e=root.querySelector(a);if(!e)return false;e.click();return true', sel);
const text = (p, sel) => S(p, 'const e=root.querySelector(a);return e?e.innerText:""', sel || '#scrB');
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, n = 40) => { for (let i = 0; i < n; i++) { if (await f()) return true; await wait(150); } return false; };
const shot = async (p, n) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await wait(1300); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
/* pictures are not squashed, nothing is wider than the screen, every picture came */
const LOOK = `const W=innerWidth,b=root.querySelector('#scrB'),o=[];if(b.scrollWidth>b.clientWidth+1)o.push('page is '+b.scrollWidth+' wide');
 const sheet=root.querySelector('#sheet.open');for(const i of (sheet||b).querySelectorAll('img')){const r=i.getBoundingClientRect(),s=getComputedStyle(i);if(!i.complete||!i.naturalWidth)o.push('not loaded '+i.src.slice(-30));else if(r.width&&s.objectFit==='fill'&&Math.abs(r.width/r.height-i.naturalWidth/i.naturalHeight)>.04)o.push('squashed '+i.src.slice(-30))}
 if(sheet&&sheet.scrollWidth>sheet.clientWidth+1)o.push('sheet is '+sheet.scrollWidth+' wide');return o`;
const look = async (p, n) => { await until(async () => !(await S(p, LOOK)).some(x => /not loaded/.test(x)), 20); const o = await S(p, LOOK); ok(!o.length, n + ' looks right' + (o.length ? ': ' + o.slice(0, 4).join('; ') : '')); };
let br; const errs = [];
async function open(vw, mob, code, init) {
  const c = await br.newContext({ viewport: vw, deviceScaleFactor: DPR, isMobile: vw.width < 700, hasTouch: vw.width < 700 });
  await c.addInitScript(i => { Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }); try { localStorage.setItem('cbt_v3', 'true'); localStorage.setItem('cbt_v3_lvintro', '1'); Object.keys(i || {}).forEach(k => localStorage.setItem(k, i[k])); } catch (e) {} }, init);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load|ERR_/.test(m.text())) errs.push(m.text()); });
  await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA) && !/^(data|blob):/.test(u.href), r => r.abort());
  await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  await p.goto(BASE + 'index.html'); await p.waitForSelector('#lp'); await p.evaluate(() => { lpLogin(); login('code'); }); await p.waitForSelector('#ph');
  await p.fill('#ph', mob); await p.fill('#cd', code); await p.click('#lbtn'); await until(() => p.evaluate(() => { const h = document.getElementById('v3host'); return !!(h && h.shadowRoot && h.shadowRoot.querySelector('.hb-sc')); }), 80); await wait(900);
  return p;
}
const go = async (p, h) => { await p.evaluate(h => { location.hash = '#/'; }, h); await wait(100); await p.evaluate(h => { location.hash = h; }, h); await until(() => S(p, 'return root.querySelector(".scr").classList.contains("open")')); await wait(500); };
const tab = async (p, k) => { await click(p, `.lu-tabs [data-k=${k}]`); await wait(500); };
const reset = mob => q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}', keep=$2::jsonb where mobile=$1`, [mob, JSON.stringify({ pf: { cls: 'Class 12', exam: 'NEET' } })]);
const A1 = ['9000000001', 'AAAA1111'], B2 = ['9000000002', 'BBBB2222'], PHONE = { width: 390, height: 844 };

/* ---------- the four tabs for three students ---------- */
async function tabs(w, vw, tag) {
  WHO = w; const p = await open(vw, ...A1); await go(p, '#/lvl');
  const n = w + ' ' + tag;
  ok(await S(p, 'return !!root.querySelector(".scr.luv.bleed .lu-tabs .on[data-k=level]")&&!!root.querySelector(".lu-scn img")'), n + ' level 1 Level Up opens on the Level tab with the 3D scene');
  const t = await text(p), D = { fresh: [/Level 1 of 10/, /Aspirant/, /Reach 250 XP/], mid: [/Level 3 of 10/, /Scholar/, /320 to go/, /You are #6/], dr: [/Level 10 of 10/, /Dr\. Aspiron/, /25,000 XP/] }[w];
  ok(D.every(r => r.test(t)), n + ' level 2 the level, the XP and what is left are the student’s own');
  ok(await S(p, 'const i=root.querySelector(".lu-ride .bar i").getBoundingClientRect(),m=root.querySelector(".lu-ride .me").getBoundingClientRect();return Math.abs(i.right-(m.left+m.width/2))<3'), n + ' level 2b the bar is filled up to the picture');
  await look(p, n + ' level'); await shot(p, `${n} level`);
  if (vw.width < 700) { await S(p, 'root.querySelector("#scrB").scrollTop=500'); await wait(400); ok(await S(p, 'return root.querySelector(".scr").classList.contains("solid")&&Math.round(root.querySelector(".lu-tabs").getBoundingClientRect().top)===62'), n + ' level 3 scrolled: the header is solid and the tabs stay on top'); await shot(p, `${n} level-2`); await S(p, 'root.querySelector("#scrB").scrollTop=9999'); await shot(p, `${n} level-3`); }
  for (const k of ['league', 'ranks', 'medals']) { await tab(p, k); if (k !== 'medals') await until(() => S(p, 'return !root.querySelector(".lu-wait")')); await look(p, n + ' ' + k); await shot(p, `${n} ${k}`);
    const x = await text(p);
    if (k === 'league') { ok(w === 'fresh' ? /Your seat is ready/.test(x) : w === 'mid' ? /You are #6 of 45/.test(x) && /Pass Rohan K\./.test(x) && /more/.test(x) : /You keep the Dr\. league/.test(x), n + ' league shows my place');
      if (w !== 'fresh') { ok((await S(p, 'return root.querySelectorAll(".lu-r").length')) < 20, n + ' league is short first'); await click(p, '[data-a=luAll]'); await wait(300); ok((await S(p, 'return root.querySelectorAll(".lu-r").length')) === 45, n + ' league shows all 45 after a tap');
        await click(p, '.lu-r:not(.me)[data-r="9"]'); await wait(600); ok(/In league/.test(await text(p, '#sheet')), n + ' league: a student opens'); await look(p, n + ' student'); await shot(p, `${n} student`); await click(p, '#sheet [data-a=close]'); await wait(500);
        await click(p, '[data-a=lgHist]'); await wait(500); ok(/Climbed/.test(await text(p, '#sheet')), n + ' league: past weeks'); await shot(p, `${n} history`); await click(p, '#sheet [data-a=close]'); await wait(500); } }
    if (k === 'ranks') { ok((await S(p, 'return root.querySelectorAll(".lu-pod button").length')) === 3, n + ' ranks: three on the podium'); ok(w === 'dr' ? !(await S(p, 'return !!root.querySelector(".lu-r.you")')) : /You/.test(await text(p, '.lu-r.you')), n + ' ranks: my own row'); await click(p, '.lu-seg [data-p=week]'); await wait(500); ok(/XP since Monday/.test(await text(p)), n + ' ranks: this week'); }
    if (k === 'medals') { ok(new RegExp({ fresh: '1', mid: '4', dr: '12' }[w] + ' of 14').test(x), n + ' medals: how many are won (' + (/\d+ of 14/.exec(x) || '')[0] + ')'); await click(p, '.lu-mg .on'); await wait(1700); ok(await S(p, 'return !!root.querySelector("#sheet .lu-spin")'), n + ' medals: a won medal turns'); await shot(p, `${n} medal`); await click(p, '#sheet [data-a=luPin]'); await wait(500); } }
  await click(p, '.lu-avb'); await wait(700); ok(/My profile/.test(await text(p, '#scrT')) && /Personal details/.test(await text(p)), n + ' profile opens from the picture'); await look(p, n + ' profile'); await shot(p, `${n} profile`);
  if (vw.width < 700) { await S(p, 'root.querySelector("#scrB").scrollTop=620'); await shot(p, `${n} profile-2`); }
  await S(p, 'root.querySelector("#scrB").scrollTop=0'); await p.evaluate(() => history.back()); await wait(600); await tab(p, 'level'); await click(p, '.lu-scn'); await wait(900); ok(/All 10 levels/.test(await text(p, '#scrT')) && await S(p, 'return root.querySelectorAll(".lu-road image").length===10&&root.querySelector("#scrB").scrollWidth<=innerWidth'), n + ' the road of all 10 levels opens'); await shot(p, `${n} road`);
  await p.context().close();
}
/* ---------- profile set-up, photo, card, box, celebration, no internet ---------- */
async function setup() {
  WHO = 'mid'; await reset(A1[0]); const p = await open(PHONE, ...A1); await go(p, '#/lvl'); await click(p, '.lu-avb'); await wait(700);
  ok(/Set up your profile/.test(await text(p)), 'setup 1 a student without a picture is asked to set up the profile');
  await click(p, '.lu-cam'); await wait(700); await look(p, 'setup picture'); await shot(p, 'setup 1');
  await click(p, '[data-a=suAv][data-k=m6]'); ok(!(await S(p, 'return root.querySelector("[data-a=suAv][data-k=m6]").classList.contains("on")')), 'setup 2 the doctor avatar stays locked below Level 10');
  await click(p, '[data-a=suAv][data-k=f4]'); await click(p, '[data-a=suBg][data-k="1"]'); await click(p, '[data-a=suBg][data-k="9"]'); await click(p, '[data-a=suFr][data-k="2"]'); await click(p, '[data-a=suFr][data-k="3"]'); await wait(200);
  ok(await S(p, 'return root.querySelector("[data-a=suAv].on").dataset.k==="f4"&&root.querySelector("[data-a=suBg].on").dataset.k==="1"&&root.querySelector("[data-a=suFr].on").dataset.k==="2"'), 'setup 3 avatar, background and frame are chosen; locked ones are not');
  await click(p, '#sheet .sv [data-a=suStep]'); await wait(200); await p.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; for (const [k, v] of [['name', 'Asha <b>Rao</b>'], ['city', 'Pune']]) { const i = r.querySelector(`#luSu [data-f=${k}]`); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } }); await shot(p, 'setup 2');
  await click(p, '#sheet .sv [data-a=suStep]'); await wait(200); await click(p, '[data-g=target][data-k="680"]'); await click(p, '[data-g=dream][data-k="JIPMER"]'); await shot(p, 'setup 3'); await click(p, '#sheet [data-a=suSave]'); await wait(900);
  let t = await text(p); ok(/680\+ in NEET/.test(t) && /JIPMER/.test(t) && /Pune/.test(t) && /<b>Rao<\/b>/.test(t), 'setup 4 saved: the goal, city and name show on the profile, the name as plain text');
  ok(await S(p, 'return /f_f4/.test(root.querySelector(".lu-cam img").src)&&/ring_2/.test(root.querySelector(".lu-cam .fr").src)&&/f_f4/.test(root.querySelector("#dav img").src)'), 'setup 5 the avatar shows on the profile and in the app header'); await shot(p, 'setup 4');
  // own photo: a wide picture, zoom, drag, save
  await click(p, '.lu-cam'); await wait(600); await click(p, '[data-a=suKind][data-k="1"]'); await wait(200);
  const png = Buffer.from((await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 500; const g = c.getContext('2d'); g.fillStyle = '#d33'; g.fillRect(0, 0, 450, 500); g.fillStyle = '#36c'; g.fillRect(450, 0, 450, 500); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
  await p.locator('#luFile').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png }); await until(() => S(p, 'return !!root.querySelector(".lu-crop img")')); await wait(300);
  const at = () => S(p, 'const i=root.querySelector(".lu-crop img"),r=i.getBoundingClientRect(),c=root.querySelector(".lu-crop").getBoundingClientRect();return [r.left-c.left,r.width,r.right-c.right,r.width/r.height]');
  const a0 = await at(), bx = await p.locator('.lu-crop').boundingBox(); await p.mouse.move(bx.x + 120, bx.y + 120); await p.mouse.down(); await p.mouse.move(bx.x + 180, bx.y + 120, { steps: 4 }); const a1 = await at(); await p.mouse.move(bx.x + 900, bx.y + 120, { steps: 6 }); const a2 = await at(); await p.mouse.up();
  ok(Math.abs(a0[3] - 1.8) < .02 && a1[0] - a0[0] > 50 && Math.abs(a2[0]) < 1, 'photo 1 the photo keeps its shape, moves with the finger and stops at its edge'); await p.locator('#luZoom').fill('1.5'); ok(Math.abs((await at())[1] / a0[1] - 1.5) < .02, 'photo 2 the zoom works'); await shot(p, 'photo 1');
  await click(p, '[data-a=suUse]'); await wait(200); await click(p, '#sheet .sv [data-a=suStep]'); await click(p, '#sheet .sv [data-a=suStep]'); await click(p, '#sheet [data-a=suSave]'); await wait(900);
  const ph = await S(p, 'return root.querySelector(".lu-cam img").src'); ok(/^data:image\/jpeg/.test(ph) && ph.length < 120000, 'photo 3 my own photo is on the profile (' + Math.round(ph.length / 1024) + ' KB)');
  const px = await p.evaluate(s => new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 320; const g = c.getContext('2d'); g.drawImage(i, 0, 0); r([...g.getImageData(60, 160, 1, 1).data, ...g.getImageData(4, 4, 1, 1).data]); }; i.src = s; }), ph); ok(px[0] > 180 && px[2] < 90 && px[4] > 180, 'photo 4 the part I chose was cut out, with no black corners'); await shot(p, 'photo 2');
  await click(p, '[data-a=luShare]'); await until(() => S(p, 'const i=root.querySelector(".lu-card");return !!(i&&i.naturalWidth===1080)')); ok(await S(p, 'const i=root.querySelector(".lu-card");return !!(i&&i.naturalHeight===1350)'), 'card 1 the share card is made'); if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'card.png'), Buffer.from((await S(p, 'return root.querySelector(".lu-card").src')).split(',')[1], 'base64')); await click(p, '#sheet [data-a=luDl]'); await S(p, 'root.querySelector("#scrim").click()'); await wait(500);
  // turn a medal by hand
  await go(p, '#/lvl'); await tab(p, 'medals'); await click(p, '.lu-mg .on'); await wait(1800); const sb = await p.locator('.lu-spin').boundingBox(), pos = () => S(p, 'return parseFloat(root.querySelector(".lu-spin").style.backgroundPositionX)'); await p.mouse.move(sb.x + 60, sb.y + 90); await p.mouse.down(); await p.mouse.move(sb.x + 62, sb.y + 90); const s0 = await pos(); await p.mouse.move(sb.x + 190, sb.y + 90, { steps: 5 }); const s1 = await pos(); await p.mouse.up(); ok(s1 - s0 > 30, 'medal turns with the finger (' + s0.toFixed() + ' to ' + s1.toFixed() + ')'); await click(p, '#sheet [data-a=luShare]'); await wait(900); await S(p, 'root.querySelector("#scrim").click()'); await wait(500);
  // the level-up screen
  await p.evaluate(() => { const o = JSON.parse(JSON.stringify(JSON.parse(localStorage.getItem('cbt_v3_xpl_' + AUTH.mobile) || '{}'))); o.wk = 'old'; localStorage.setItem('cbt_v3_xpl_' + AUTH.mobile, JSON.stringify(o)); });
  ME.mid.last = { week: '2026-12-21', zone: 'up', rank: 4, n: 45, to: 3 }; await go(p, '#/lvl'); ok(await until(() => S(p, 'return !!root.querySelector(".lvc.on .lu-spin")'), 30), 'climb 1 a new level opens the celebration with the turning badge'); await wait(1800); await shot(p, 'climb'); ok(/Scholar/.test(await text(p, '.lvc')), 'climb 2 it names the new level'); await click(p, '.lvc [data-k=ok]'); await wait(700); delete ME.mid.last;
  await p.context().close();
}
async function box() {
  WHO = 'dr'; await reset(A1[0]); await q(`delete from cbt_private.results where student_id='bbbbbbbb-0000-0000-0000-00000000000a'`);
  await q(`insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped) values ('bbbbbbbb-0000-0000-0000-00000000000a','aaaaaaaa-0000-0000-0000-000000000004','Box test',100,120,26,3,1)`);
  const p = await open(PHONE, ...A1); await go(p, '#/lvl'); if (process.env.DBG) console.log(await p.evaluate(() => JSON.stringify([CACHE_DBG = null, typeof C])).catch(e => e.message.slice(0, 80)));
  const rd = await S(p, 'return !!root.querySelector("[data-a=luBox]")'); ok(rd, 'box 1 all three done: the daily box can be opened (' + (/\d of 3 done|All done/.exec(await text(p)) || '')[0] + ')');
  if (rd) { await click(p, '[data-a=luBox]'); await wait(700); ok(/New background/.test(await text(p, '#sheet')), 'box 2 it gives a background'); await shot(p, 'box'); await click(p, '[data-a=luWear]'); await wait(700); ok(/comes tomorrow/.test(await text(p)) && !(await S(p, 'return !!root.querySelector("[data-a=luBox]")')), 'box 3 only once a day'); }
  await click(p, '.lu-avb'); await wait(600); await click(p, '.lu-cam'); await wait(600); ok(await S(p, 'return !root.querySelector("[data-a=suBg][data-k=\\"8\\"]").classList.contains("lk")&&root.querySelector("[data-a=suBg][data-k=\\"9\\"]").classList.contains("lk")&&!root.querySelector("[data-a=suAv][data-k=f6]").classList.contains("lk")'), 'box 4 the new background is open, the next one is not; a Dr. can use the doctor avatars'); await shot(p, 'box setup');
  await p.context().close();
}
async function offline() {
  WHO = 'mid'; DOWN.cbt_xp_me = 404; DOWN.cbt_league = 404; DOWN.cbt_xp_board = 404; let p = await open(PHONE, ...B2); await go(p, '#/lvl'); ok(/Level 1 of 10/.test(await text(p)), 'before the SQL 1 the Level tab works from the phone’s own results'); await tab(p, 'league'); await wait(500); ok(/start soon/.test(await text(p)), 'before the SQL 2 the league says it starts soon'); await tab(p, 'ranks'); await wait(600); ok(/open soon/.test(await text(p)), 'before the SQL 3 the ranks say they open soon'); await p.context().close();
  await reset(B2[0]); DOWN.cbt_xp_me = DOWN.cbt_league = DOWN.cbt_xp_board = 1; p = await open(PHONE, ...B2); await go(p, '#/xpb'); await until(async () => /Could not load/.test(await text(p))); ok(/Could not load your league/.test(await text(p)), 'no internet 1 the league offers Try again'); await shot(p, 'no internet'); for (const k in DOWN) delete DOWN[k]; await click(p, '[data-a=xbRe]'); ok(await until(async () => /You are #6/.test(await text(p))), 'no internet 2 Try again loads it'); await p.context().close();
}
/* ---------- the real functions: kept on the account, seen by the others, never the photo ---------- */
async function real() {
  REAL = true; await reset(A1[0]); await reset(B2[0]); const A = 'bbbbbbbb-0000-0000-0000-00000000000a', B = 'bbbbbbbb-0000-0000-0000-00000000000b';
  await q(`insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped) select s, 'aaaaaaaa-0000-0000-0000-000000000004', 'T', 40, 120, 10, 2, 0 from unnest(array['${A}','${B}']::uuid[]) s`);
  let p = await open(PHONE, ...A1); await go(p, '#/lvl'); await click(p, '.lu-avb'); await wait(600); await click(p, '.lu-cam'); await wait(600); await click(p, '[data-a=suAv][data-k=f5]'); await click(p, '[data-a=suBg][data-k="3"]'); await click(p, '[data-a=suFr][data-k="1"]'); await click(p, '#sheet .sv [data-a=suStep]'); await click(p, '#sheet .sv [data-a=suStep]'); await click(p, '[data-g=target][data-k="650"]'); await click(p, '#sheet [data-a=suSave]'); await wait(2600);
  const k = (await q(`select keep->'pf' pf from cbt_private.students where id=$1`, [A]))[0].pf; ok(k && k.av === 'f5' && k.bg === 3 && k.fr === 1 && k.target === '650', 'account 1 the avatar, background, frame and goal are on the account');
  await q(`update cbt_private.students set keep = jsonb_set(keep, '{pf,photo}', '"data:image/png;base64,AAAA"') where id=$1`, [A]); await p.context().close(); await q(`update cbt_private.students set devices='{}' where mobile=$1`, [A1[0]]);
  p = await open(PHONE, ...A1); await wait(1500); ok(await p.evaluate(() => { const o = pfGet(); return o.av === 'f5' && o.bg === 3 && o.target === '650'; }), 'account 2 a new phone gets them back'); await p.context().close();
  // v154: details typed on an old phone go up by themselves and come back on a new one
  await q(`update cbt_private.students set devices='{}' where mobile=$1`, [A1[0]]);
  p = await open(PHONE, ...A1, { cbt_pf_9000000001: JSON.stringify({ gender: 'Female', dob: '2008-05-14', state: 'Bihar' }) }); await wait(2500);
  const d2 = (await q(`select keep->'pf' pf from cbt_private.students where id=$1`, [A]))[0].pf; ok(d2.gender === 'Female' && d2.dob === '2008-05-14' && d2.state === 'Bihar' && d2.av === 'f5', 'account 3 gender, date of birth and state go to the account, nothing else is lost'); await p.context().close();
  await q(`update cbt_private.students set devices='{}' where mobile=$1`, [A1[0]]);
  p = await open(PHONE, ...A1); await wait(1500); let ups = 0; p.on('request', r => { if (/cbt_keep/.test(r.url()) && /"save"/.test(r.postData() || '')) ups++; }); await go(p, '#/lvl'); await click(p, '.lu-avb'); await wait(700); const pt = await text(p);
  ok(/Female/.test(pt) && /Bihar/.test(pt) && /14 May 2008|14\/05\/2008|2008/.test(pt), 'account 4 a new phone shows them on the profile'); ok(!ups, 'account 5 and nothing is sent again and again'); await p.context().close(); await q(`update cbt_private.students set devices='{}' where mobile=$1`, [A1[0]]);
  p = await open(PHONE, ...B2); const seen = []; p.on('response', async r => { if (/cbt_league|cbt_xp_board/.test(r.url())) try { seen.push(await r.text()); } catch (e) {} }); await go(p, '#/xpb'); await until(() => S(p, 'return root.querySelectorAll(".lu-r").length>1'));
  ok(await S(p, 'return [...root.querySelectorAll(".lu-r:not(.me) .lu-pf img")].some(i=>/f_f5/.test(i.src))'), 'others 1 another student sees the chosen avatar in the league'); await shot(p, 'real league'); await tab(p, 'ranks'); await until(() => S(p, 'return !root.querySelector(".lu-wait")')); await wait(400); ok(await S(p, 'return [...root.querySelectorAll(".lu-pod .lu-pf img")].some(i=>/f_f5/.test(i.src))'), 'others 2 and on the ranks'); await look(p, 'ranks with few students'); await shot(p, 'real ranks');
  ok(seen.length >= 2 && !seen.some(x => /data:image|"photo"|"dob"|2008-05-14|Bihar/.test(x)), 'others 3 the photo is never sent to anyone else'); await p.context().close();
}
const PARTS = { fresh: () => tabs('fresh', PHONE, 'phone'), mid: () => tabs('mid', { width: 360, height: 760 }, 'small phone'), dr: () => tabs('dr', PHONE, 'phone'), tablet: () => tabs('mid', { width: 768, height: 1024 }, 'tablet'), desk: () => tabs('mid', { width: 1366, height: 860 }, 'computer'), setup, box, offline, real };
(async () => {
  await db.connect(); await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.9"}', false)`); await reset(A1[0]); await reset(B2[0]); await q('delete from cbt_private.rate_hits').catch(() => {});
  await new Promise(r => server.listen(PORT, '127.0.0.1', r)); br = await chromium.launch();
  for (const k of (PART ? PART.split(',') : Object.keys(PARTS))) { try { await reset(A1[0]); await PARTS[k](); } catch (e) { ok(false, k + ' stopped: ' + e.message.slice(0, 300)); } }
  const lost = [...missing].filter(m => /lvl-img|v3|app/.test(m)); ok(!lost.length, 'every file of the app exists' + (lost.length ? ': ' + lost : '')); ok(!errs.length, 'no script errors' + (errs.length ? ': ' + [...new Set(errs)].slice(0, 3).join(' | ') : ''));
  await br.close(); server.close(); await db.end(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
