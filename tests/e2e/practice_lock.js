// v120: a practice test's answer key stays on the server until the student's answer is locked (cbt_check).
// The REAL exam screen in Chromium, in the classic and the new (v3) design: no key in the start payload, picking an
// option locks it and shows the right answer and solution, the answer cannot be changed, a resume shows it again,
// and the result counts the locked answer. Every Supabase call is answered by the throw-away test database
// (tests/db/build.sh). Run by hand like the others (not in CI): PGDATABASE=e2e node tests/e2e/practice_lock.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8781, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const db = new Client();
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg + (info === undefined ? '' : ' ' + JSON.stringify(info))); if (!cond) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
const sqlErrs = [], starts = [];
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => body[k] === null || body[k] === undefined ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try {
    const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    if (fn === 'cbt_start' || body.p_fn === 'cbt_start') starts.push(JSON.stringify(r[0].r));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) });
  } catch (e) {
    if (!/does not exist/.test(e.message)) sqlErrs.push(fn + ': ' + e.message.split('\n')[0]);
    return route.fulfill({ status: /does not exist/.test(e.message) ? 404 : 400, contentType: 'application/json', body: JSON.stringify({ code: 'XX000', message: e.message }) });
  }
}
const TID = 'aaaaaaaa-0000-0000-0000-00000000e120', MOB = '9000000001';
const DATA = [{ q: 'Which is right?', options: ['w', 'x', 'y', 'z'], answer: 2, explanation: 'Because y.' }, { q: 'Second?', options: ['a', 'b', 'c', 'd'], answer: 1, explanation: 'Because b.' }];
const fb = p => p.evaluate(() => { const e = document.querySelector('#app .pfb'); return e ? e.innerText : (document.querySelector('#app .qcard') || {}).innerText || ''; });
const OPT = v3 => v3 ? '#app button.x3op' : '#app button.opt';
const locked = async () => (await q(`select locked from cbt_private.sessions where test_id = $1 and not submitted`, [TID]))[0];

async function run(br, v3) {
  const tag = v3 ? '[new design] ' : '[classic] ';
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = $1`, [MOB]);
  await q(`update cbt_private.sessions set submitted = true where student_id = (select id from cbt_private.students where mobile = $1)`, [MOB]);
  await q(`delete from cbt_private.results where test_id = $1`, [TID]);
  await q(`delete from cbt_private.rate_hits`);
  const c = await br.newContext({ viewport: { width: 390, height: 844 } });
  await c.addInitScript(() => { try { localStorage.setItem('cbt_v3', 'true'); localStorage.setItem('cbt_v3_onb', 'true'); } catch (e) {} });
  const p = await c.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  await p.goto(BASE + 'index.html');
  await p.waitForSelector('#lp'); await p.evaluate(() => { lpLogin(); login('code'); }); await p.waitForSelector('#ph');
  await p.fill('#ph', MOB); await p.fill('#cd', 'AAAA1111'); await p.click('#lbtn'); await p.waitForTimeout(4000);
  ok(await p.evaluate(() => !!(typeof AUTH !== 'undefined' && AUTH)), tag + 'signed in');

  // the classic exam screen is drawn when the new design is off (v3.js draws its own screen otherwise)
  if (!v3) await p.evaluate(() => document.body.classList.remove('v3on'));
  starts.length = 0;
  await p.evaluate(id => { startTest(id); }, TID); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => INTEST === true && T && T.practice), tag + 'the practice test runs');
  ok(starts.length === 1 && !/"(answer|explanation)"/.test(starts[0]), tag + 'no answer key or solution in the start payload');
  ok(await p.evaluate(() => T.questions.every(x => !('answer' in x))), tag + 'the phone holds no answer before an option is picked');
  ok(/Choose an option to see the answer/.test(await fb(p)), tag + 'before a pick: "Choose an option to see the answer"');

  // pick B (wrong): locked on the server, then the key and the solution show
  await p.click(OPT(v3) + ' >> nth=1'); await p.waitForTimeout(1500);
  const f1 = await fb(p);
  ok(/correct answer is C/.test(f1) && /Because y\./.test(f1), tag + 'after the pick: correct answer and solution show', f1.slice(0, 120));
  ok(await p.evaluate(o => document.querySelectorAll(o + '.ok').length === 1 && document.querySelectorAll(o + '.bad').length === 1, OPT(v3)), tag + 'right option green, picked option red');
  ok(JSON.stringify((await locked() || {}).locked) === '{"0":1}', tag + 'the answer is locked on the server', await locked());

  // try to change it: the app refuses, and the server keeps the first choice
  await p.evaluate(() => sel(2)); await p.waitForTimeout(300);
  const again = await p.evaluate(async id => rpc('cbt_check', { p_test: id, p_q: 0, p_choice: 2 }), TID);
  ok(await p.evaluate(() => P.ans[0] === 1) && again.choice === 1, tag + 'the locked answer cannot be changed', again);

  // reopen the app: the locked answer and its key come back from the server (question 2 still has no key)
  await p.evaluate(() => { localStorage.removeItem(tdKey(T.id)); INTEST = false; });
  await p.evaluate(id => { startTest(id); }, TID); await p.waitForTimeout(2500);
  ok(/correct answer is C/.test(await fb(p)) && await p.evaluate(() => !('answer' in T.questions[1])), tag + 'resume: question 1 shows its key again, question 2 still has none');

  // question 2: pick B (right), then submit; the result counts the locked answers
  await p.evaluate(() => go(1)); await p.waitForTimeout(300);
  await p.click(OPT(v3) + ' >> nth=1'); await p.waitForTimeout(1500);
  ok(/Correct!/.test(await fb(p)), tag + 'a right pick shows "Correct!"');
  await p.evaluate(() => { P.ans[0] = 2; saveProg(); finish(false); }); await p.waitForTimeout(2500);   // a phone that edits its own copy
  const r = (await q(`select correct, wrong, answers from cbt_private.results where test_id = $1`, [TID]))[0] || {};
  ok(r.correct === 1 && r.wrong === 1 && r.answers && r.answers['0'] === 1, tag + 'the result counts the locked answers', r);
  ok(errs.length === 0, tag + 'no page errors', errs);
  await c.close();
}

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.9"}', false)`);
  await q(`insert into cbt_private.tests(id,series_id,title,duration,data,question_count,active,practice) values
           ($1,'22222222-2222-2222-2222-222222222222','Practice lock e2e',30,$2::jsonb,2,true,true)
           on conflict (id) do update set data = excluded.data, practice = true, result_at = null, closes_at = null`, [TID, JSON.stringify(DATA)]);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch();
  try { await run(br, false); await run(br, true); }
  finally { await br.close(); server.close(); }
  ok(sqlErrs.length === 0, 'no database errors', sqlErrs);
  await q(`delete from cbt_private.results where test_id = $1`, [TID]);
  await q(`delete from cbt_private.sessions where test_id = $1`, [TID]);
  await q(`delete from cbt_private.tests where id = $1`, [TID]);
  await db.end();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
