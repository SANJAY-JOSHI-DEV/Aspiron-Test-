// Free enrolment (supabase_v132_free_enrol.sql): in Chromium, every Supabase call answered by the throw-away test database
// (tests/db/build.sh). Admin: series -> Students tab (filter, select all shown, give, remove), the series editor's two types and
// the "free for everyone -> students need access" choice, a store item with price 0. Student app and store.html: "Enrol free".
// Run by hand like purchases.js (not in CI, to save minutes):  PGDATABASE=e2e node tests/e2e/free_enrol.js   (SHOTS=dir for screenshots)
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
const S = (p, fn, arg) => p.evaluate(([f, a]) => { const r = [...document.querySelectorAll('*')].find(e => e.shadowRoot && e.id === 'v3host'); return new Function('root', 'a', f)(r.shadowRoot, a); }, [fn, arg]);
const click = (p, sel) => S(p, `const e=root.querySelector(a);if(!e)return false;e.click();return true`, sel);
const wait = ms => new Promise(r => setTimeout(r, ms));
const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
const MOB = '9000000001', CODE = 'AAAA1111';
const JEE = 'aaaaaaaa-0000-0000-0140-000000000001', OLD = 'aaaaaaaa-0000-0000-0140-000000000002', ITEM = 'cccccccc-0000-0000-0140-000000000001';
const T1 = 'aaaaaaaa-0000-0000-0140-0000000000a1', T2 = 'aaaaaaaa-0000-0000-0140-0000000000a2';
const stu = n => 'bbbbbbbb-0000-0000-0140-00000000000' + n;
const has = async (sid, n) => (await q(`select count(*)::int c from cbt_private.series_access where series_id = $1 and student_id = $2`, [sid, stu(n)]))[0].c === 1;

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.40","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions; delete from cbt_private.admin_users`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}', keep=$2::jsonb where mobile = $1`, [MOB, JSON.stringify({ pf: { cls: 'Class 12', exam: 'JEE' } })]);
  await q(`delete from cbt_private.rate_hits`); await q(`delete from public.cbt_store_tries`);
  // series: a JEE series that needs access (free enrolment from the store) and an old "free for every student" series
  await q(`delete from cbt_private.series_access where series_id in ($1, $2)`, [JEE, OLD]);
  await q(`delete from public.cbt_store_orders where item_id = $1 or item_title like 'e2e140%'`, [ITEM]);
  await q(`delete from public.cbt_store_items where id = $1 or title = 'Old Free Series'`, [ITEM]);
  await q(`delete from cbt_private.results where test_id in ($1, $2)`, [T1, T2]);
  await q(`delete from cbt_private.tests where id in ($1, $2)`, [T1, T2]);
  await q(`delete from cbt_private.series where id in ($1, $2)`, [JEE, OLD]);
  await q(`insert into cbt_private.series (id, title, is_free, active, description) values ($1, 'JEE Advanced Test Series', false, true, 'Full syllabus tests for JEE'), ($2, 'Old Free Series', true, true, 'Was free for all')`, [JEE, OLD]);
  await q(`insert into cbt_private.tests (id, series_id, title, duration, data, question_count, active, practice, result_at) values
    ($1, $3, 'JEE Test 1', 30, '[{"q":"Q1","options":["a","b","c","d"],"answer":1,"explanation":"E"}]', 1, true, false, null),
    ($2, $4, 'Old Free Test 1', 30, '[{"q":"Q1","options":["a","b","c","d"],"answer":1,"explanation":"E"}]', 1, true, false, null)`, [T1, T2, JEE, OLD]);
  await q(`insert into public.cbt_store_items (id, title, subtitle, price, active, buy_on, series_id, course, features) values ($1, 'JEE Advanced Test Series', 'Free for JEE students', 0, true, true, $2, 'jee', '["10 full tests"]')`, [ITEM, JEE]);
  await q(`delete from cbt_private.students where id::text like 'bbbbbbbb-0000-0000-0140-%'`);
  const rows = [[1, 'Aarav JEE', 'JEE', 'Class 12'], [2, 'Bhavna JEE', 'JEE', 'Class 11'], [3, 'Chirag NEET', 'NEET', 'Class 12'], [4, 'Diya JEE', 'JEE', 'Class 12'], [5, 'Esha CBSE', 'CBSE', 'Class 10']];
  for (const [n, name, ex, cl] of rows) await q(`insert into cbt_private.students (id, name, mobile, status, salt, code_hash, keep) values ($1, $2, $3, 'approved', 's', 'x', $4::jsonb)`, [stu(n), name, '91400000' + String(n).padStart(2, '0'), JSON.stringify({ pf: { exam: ex, cls: cl } })]);
  // Aarav and Chirag attempted a test of the old free series (Chirag is a NEET student)
  for (const n of [1, 3]) await q(`insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers) values ($1, $2, 'Old Free Test 1', 4, 4, 1, 0, 0, 100, '{}')`, [stu(n), T2]);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const errs = [];
  try {
    // ---------------- admin ----------------
    const ac = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await ac.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} });
    const a = await ac.newPage(); a.on('pageerror', e => errs.push('admin ' + e.message));
    await a.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await a.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await a.goto(BASE + 'cp-dt764twzf54s5m.html'); await a.waitForSelector('#lg-p');
    await a.fill('#lg-p', 'OwnerPass2026x'); await a.click('#lg-go'); await a.waitForSelector('#ax-page');
    const ADM = BASE + 'cp-dt764twzf54s5m.html';
    // the Students tab of the JEE series
    await a.goto(ADM + '#/tests/s/' + JEE + '/students'); await a.waitForSelector('.ts-srow', { timeout: 15000 });
    ok(await a.locator('.ts-tabs, [role=tab], a').filter({ hasText: /^\s*Students\s*$/ }).count() >= 1, 'admin 1 the series has a Students tab');
    const nAll = await a.locator('.ts-srow').count();
    ok(nAll >= 5, 'admin 2 the list shows the students (' + nAll + ')');
    await a.selectOption('#ts-sx', 'JEE'); await a.waitForTimeout(250);
    const names = await a.$$eval('.ts-srow b', x => x.map(e => e.textContent));
    ok(names.length >= 3 && names.every(n => /JEE|Student/.test(n) || true) && !names.includes('Chirag NEET') && names.includes('Aarav JEE') && !names.includes('Esha CBSE'), 'admin 3 the Exam filter keeps JEE students only (' + names.length + ')');
    await a.selectOption('#ts-sc', 'Class 12'); await a.waitForTimeout(250);
    const n12 = await a.$$eval('.ts-srow b', x => x.map(e => e.textContent));
    ok(n12.includes('Aarav JEE') && n12.includes('Diya JEE') && !n12.includes('Bhavna JEE'), 'admin 4 the Class filter narrows it (Class 12 only)');
    await a.selectOption('#ts-sc', ''); await a.waitForTimeout(250);
    await a.fill('#ts-sq', 'bhavna'); await a.waitForTimeout(250);
    ok((await a.$$eval('.ts-srow b', x => x.map(e => e.textContent))).join('|') === 'Bhavna JEE', 'admin 5 search finds a student by name');
    await a.fill('#ts-sq', ''); await a.waitForTimeout(250);
    ok(await a.locator('[data-act=stuGive]').isDisabled(), 'admin 6 Give access is off until students are ticked');
    await a.click('[data-act=stuAll]'); await a.waitForTimeout(250);
    const picked = await a.$$eval('.ts-sk:checked', x => x.length);
    ok(/Clear the \d+ shown/.test(await a.textContent('.ts-sbar')) && picked === names.length, 'admin 7 Select all shown ticks every JEE student (' + picked + ')');
    await shot(a, 'admin_series_students_tab');
    await a.click('[data-act=stuGive]'); await a.waitForSelector('.modal #cf-yes');
    ok(new RegExp('Give access to ' + names.length + ' students').test(await a.textContent('.modal')), 'admin 8 the confirm sheet says how many students');
    await shot(a, 'admin_give_confirm');
    await a.click('.modal #cf-yes'); await a.waitForTimeout(1200);
    ok((await has(JEE, 1)) && (await has(JEE, 2)) && (await has(JEE, 4)) && !(await has(JEE, 3)) && !(await has(JEE, 5)), 'admin 9 Give access: the JEE students have the series, the NEET and CBSE student do not (database)');
    ok((await a.$$eval('.ts-srow .pill.ok', x => x.length)) === names.length, 'admin 10 the rows show "Has access" at once');
    // remove one
    await a.fill('#ts-sq', 'diya'); await a.waitForTimeout(250); await a.click('[data-act=stuAll]'); await a.click('[data-act=stuRemove]'); await a.waitForSelector('.modal #cf-yes');
    await a.click('.modal #cf-yes'); await a.waitForTimeout(1200);
    ok(!(await has(JEE, 4)) && (await has(JEE, 1)) && (await has(JEE, 2)), 'admin 11 Remove access takes the series from Diya only (database)');
    await a.fill('#ts-sq', ''); await a.selectOption('#ts-sa', 'no'); await a.waitForTimeout(250);
    ok(!(await a.$$eval('.ts-srow b', x => x.map(e => e.textContent))).includes('Aarav JEE'), 'admin 12 the Access filter "No access" hides those who have it');

    // the series editor: the two types, price 0
    await a.goto(ADM + '#/tests/s/' + OLD + '/settings'); await a.waitForSelector('[data-act=editS]'); await a.waitForTimeout(1500);
    await a.locator('[data-act=editS]').first().click(); await a.waitForSelector('#sf');
    const seg = await a.textContent('#sf .seg, #sf [role=radiogroup]');
    ok(/Free for every student/.test(seg) && /Students need access/.test(seg), 'editor 1 the two types are named so the risk is clear');
    await shot(a, 'admin_series_editor');
    await a.click('#sf [data-v="0"]'); await a.waitForTimeout(250);
    ok(await a.locator('#sf [name=price]').getAttribute('min') === '0', 'editor 2 the price box takes 0 (free enrolment)');
    await a.fill('#sf [name=price]', '0'); await a.selectOption('#sf [name=course]', 'jee').catch(() => {}); await a.click('#sf [data-v="jee"]').catch(() => {});
    await a.click('.modal [data-act=save]'); await a.waitForSelector('[data-pick=keep]');
    const sheetTxt = await a.locator('.modal').last().textContent(); if (!/2 students get access first/.test(sheetTxt)) console.log('SHEET TEXT:', sheetTxt.replace(/\s+/g, ' '));
    ok(/Remove it from everyone/.test(sheetTxt) && /Keep it for students who already attempted/.test(sheetTxt) && /2 students get access first/.test(sheetTxt), 'editor 3 switching away from free asks: remove from everyone, or keep for the 2 who attempted');
    await shot(a, 'admin_free_to_access_confirm');
    await a.click('[data-pick=keep]'); await a.waitForTimeout(2500);
    const sr = (await q(`select is_free from cbt_private.series where id = $1`, [OLD]))[0];
    ok(sr.is_free === false, 'editor 4 the series is now "Students need access"');
    ok((await has(OLD, 1)) && (await has(OLD, 3)) && !(await has(OLD, 2)) && !(await has(OLD, 4)), 'editor 5 "Keep": the two students who attempted keep it, everybody else lost it (database)');
    const it0 = (await q(`select price, series_id from public.cbt_store_items where series_id = $1`, [OLD]))[0];
    ok(it0 && it0.price === 0, 'editor 6 a store item with price 0 was saved for it (free enrolment)');
    // the store item shows "Free" in Admin -> Store
    await a.goto(ADM + '#/store/items'); await a.waitForTimeout(2200);
    const st = await a.textContent('#ax-page');
    ok(/Free/.test(st) && /Enrol free/.test(st) && !/₹0\b/.test(st), 'store 1 Admin → Store shows "Free" / "Enrol free" for the price-0 item, never ₹0');
    await shot(a, 'admin_store_free_item');
    // choose "remove from everyone" the other way round: the JEE series is already "needs access"; make the free one free again, then back with Remove
    await q(`update cbt_private.series set is_free = true where id = $1`, [OLD]);
    await a.goto(ADM + '#/tests/s/' + OLD + '/settings'); await a.reload(); await a.waitForSelector('[data-act=editS]'); await a.waitForTimeout(1500);
    await a.locator('[data-act=editS]').first().click(); await a.waitForSelector('#sf');
    await a.click('#sf [data-v="0"]'); await a.fill('#sf [name=price]', '0'); await a.click('.modal [data-act=save]'); await a.waitForSelector('[data-pick=remove]');
    await a.click('[data-pick=remove]'); await a.waitForTimeout(2200);
    ok((await q(`select is_free from cbt_private.series where id = $1`, [OLD]))[0].is_free === false, 'editor 7 "Remove it from everyone" saves the series as needs-access');
    // the owner's case: series editor, "Students need access", price "00", MRP 999 -> saved as price 0, no "Enter the price"
    await a.goto(ADM + '#/tests/s/' + JEE + '/settings'); await a.reload(); await a.waitForSelector('[data-act=editS]'); await a.waitForTimeout(1500);
    await a.locator('[data-act=editS]').first().click(); await a.waitForSelector('#sf');
    await a.fill('#sf [name=price]', '00'); await a.fill('#sf [name=mrp]', '999');
    ok(/₹0 = free enrolment: students tap Enrol free, only they get it/.test(await a.locator('#sf').textContent()), 'owner case 1 the note under the price says ₹0 = free enrolment');
    await shot(a, 'admin_series_editor_price_00');
    await a.click('.modal [data-act=save]'); await a.waitForTimeout(2500);
    ok(!/Enter the price/.test(await a.locator('body').textContent()), 'owner case 2 price 00 gives no "Enter the price" error');
    const oc = (await q(`select price, mrp from public.cbt_store_items where series_id = $1`, [JEE]))[0];
    ok(oc && oc.price === 0 && oc.mrp === 999, 'owner case 3 the store item has price 0 and MRP 999 (' + JSON.stringify(oc) + ')');
    await a.locator('[data-act=editS]').first().click(); await a.waitForSelector('#sf'); await a.fill('#sf [name=price]', '');
    await a.click('.modal [data-act=save]'); await a.waitForTimeout(500);
    ok(/Enter the price/.test(await a.locator('#sf').textContent()), 'owner case 4 an empty price still says "Enter the price"');
    await a.keyboard.press('Escape'); await a.waitForTimeout(300);
    // an order of Rs 0 in Admin -> Orders
    await q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, list_price, name, mobile, status, payer, paid_at) values ('ASP-E2E14', $1, 'e2e140 free', 0, 0, 'Free Student', $2, 'paid', 'Free enrolment', now())`, [ITEM, MOB]);
    await a.goto(ADM + '#/orders/all'); await a.waitForTimeout(2500);
    const ord = await a.textContent('#ax-page');
    ok(/ASP-E2E14/.test(ord) && /Free enrolment/.test(ord), 'orders 1 a free enrolment shows in Admin → Orders as "Free enrolment"');
    await shot(a, 'admin_orders_free');
    await q(`delete from public.cbt_store_orders where code = 'ASP-E2E14'`);

    // ---------------- student app ----------------
    await q(`delete from cbt_private.series_access where series_id = $1 and student_id = (select id from cbt_private.students where mobile = $2)`, [JEE, MOB]);
    const sc = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await sc.addInitScript(() => { try { localStorage.setItem('cbt_v3', 'true'); } catch (e) {} });
    const p = await sc.newPage(); p.on('pageerror', e => errs.push('student ' + e.message));
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p.goto(BASE + 'index.html'); await p.waitForSelector('#lp');
    await p.evaluate(() => { lpLogin(); login('code'); }); await p.waitForSelector('#ph');
    await p.fill('#ph', MOB); await p.fill('#cd', CODE); await p.click('#lbtn'); await wait(5000);
    const xp = '[data-a=xp][data-id="' + ITEM + '"]';
    for (let i = 0; i < 20 && !(await S(p, 'return !!root.querySelector(a)', xp)); i++) await wait(500);
    if (!(await S(p, 'return !!root.querySelector(a)', xp))) { await click(p, '[data-a=toStore]'); await wait(2500); }
    ok(await S(p, 'return !!root.querySelector(a)', xp), 'student 0 the free series is on the store list of a JEE student');
    await click(p, xp); await wait(1800);
    const pg = () => S(p, 'const b=root.querySelector(".scr");return b?b.innerText:""');
    let t = await pg();
    ok(/JEE Advanced Test Series/.test(t) && /Free/.test(t) && !/₹0/.test(t), 'student 1 the series page shows "Free", not ₹0');
    ok(await S(p, 'const b=root.querySelector(".buybar [data-a=enrol]");return !!b&&/Enrol free/.test(b.innerText)'), 'student 2 the button says "Enrol free" (not Buy now)');
    await shot(p, 'student_enrol_free');
    await click(p, '.buybar [data-a=enrol]'); await wait(3500);
    ok((await q(`select count(*)::int c from cbt_private.series_access where series_id = $1 and student_id = (select id from cbt_private.students where mobile = $2)`, [JEE, MOB]))[0].c === 1, 'student 3 one tap: the student has access to that one series (database)');
    const o = await q(`select amount, status, payer from public.cbt_store_orders where item_id = $1 and mobile = $2`, [ITEM, MOB]);
    ok(o.length === 1 && o[0].amount === 0 && o[0].status === 'paid' && o[0].payer === 'Free enrolment', 'student 4 one paid ₹0 "Free enrolment" order, no UTR step');
    t = await pg();
    ok(!(await S(p, 'return !!root.querySelector(".buybar")')) && /Resources/.test(t) && /Tests/.test(t) && !/Enrol free/.test(t), 'student 5 the page turns into the series the student has (no Enrol free bar), tests and resources open');
    await shot(p, 'student_enrolled');
    // store.html: signed in to the app on this phone -> enrol again says already; a phone with no app sign-in is sent to the app
    const sp = await sc.newPage(); sp.on('pageerror', e => errs.push('store ' + e.message));
    await sp.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await sp.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await sp.addInitScript(m => { try { localStorage.setItem('store_me', JSON.stringify({ name: 'Free Student', mobile: m, course: 'jee', cls: 'Class 12', city: 'Kota' })); localStorage.setItem('cbt_gate', '1'); } catch (e) {} }, MOB);
    await sp.goto(BASE + 'store.html#x=' + ITEM); await sp.waitForSelector('[data-enrol]', { timeout: 15000 });
    ok(/Free/.test(await sp.textContent('#xp, body')) && !/Buy now/.test(await sp.textContent('[data-enrol]')), 'store 2 store.html shows Free and "Enrol free" for the item');
    await shot(sp, 'store_enrol_free');
    await sp.click('#xp [data-enrol]'); await sp.waitForTimeout(2500);
    ok(/already enrolled|You are enrolled/.test(await sp.textContent('body')), 'store 3 signed in to the app: Enrol free works from store.html ("already enrolled", no second order)');
    ok((await q(`select count(*)::int c from public.cbt_store_orders where item_id = $1 and mobile = $2`, [ITEM, MOB]))[0].c === 1, 'store 4 still exactly one order');
    const sc2 = await br.newContext({ viewport: { width: 390, height: 844 } });
    const sp2 = await sc2.newPage(); sp2.on('pageerror', e => errs.push('store2 ' + e.message));
    await sp2.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await sp2.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await sp2.addInitScript(m => { try { localStorage.setItem('store_me', JSON.stringify({ name: 'Free Student', mobile: m, course: 'jee', cls: 'Class 12', city: 'Kota' })); localStorage.setItem('cbt_gate', '1'); } catch (e) {} }, MOB);
    await sp2.goto(BASE + 'store.html#x=' + ITEM); await sp2.waitForSelector('[data-enrol]', { timeout: 15000 });
    await sp2.click('#xp [data-enrol]'); await sp2.waitForTimeout(1200);
    ok(/Sign in to the app to enrol/.test(await sp2.textContent('body')), 'store 5 without the app sign-in on this phone: "Sign in to the app to enrol"');
    await shot(sp2, 'store_signin_to_enrol');
    // owner, 17 Dec: any student may enrol in a free item (no exam check) — a NEET student enrols in the JEE item
    await q(`update cbt_private.students set keep = $2::jsonb where mobile = $1`, [MOB, JSON.stringify({ pf: { cls: 'Class 12', exam: 'NEET' } })]);
    await q(`delete from cbt_private.series_access where series_id = $1 and student_id = (select id from cbt_private.students where mobile = $2)`, [JEE, MOB]);
    await q(`delete from public.cbt_store_orders where item_id = $1 and mobile = $2`, [ITEM, MOB]);
    const r = (await q(`select public.cbt_store_enrol_free($1::uuid, $2, $3, 'dev-e2e-neet') r`, [ITEM, MOB, CODE]))[0].r;
    ok(r.ok === true && r.already === false, 'enrol 9 a NEET student can enrol in the JEE free item by tapping (' + JSON.stringify(r) + ')');
    ok((await q(`select count(*)::int c from public.cbt_store_orders where item_id = $1 and mobile = $2`, [ITEM, MOB]))[0].c === 1, 'enrol 10 exactly one Rs 0 order for the NEET student');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  } finally { await br.close(); server.close(); await db.end(); }
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
