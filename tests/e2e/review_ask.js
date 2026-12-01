// v111: a rating request from the admin. While one is on, the student sees a "Rate your test series" popup by itself after
// opening the app, picks one of their unlocked series, gives stars and a comment; it is saved as Waiting for the admin,
// tagged with the request, and not asked again. The REAL pages in Chromium (the default student design); every Supabase call
// is answered by the throw-away test database (tests/db/build.sh). Run by hand: PGDATABASE=e2e node tests/e2e/review_ask.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = 8783, BASE = `http://127.0.0.1:${PORT}/`;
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
const sqlErrs = [];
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
    if (!/does not exist/.test(e.message)) sqlErrs.push(fn + ': ' + e.message.split('\n')[0]);
    return route.fulfill({ status: /does not exist/.test(e.message) ? 404 : 400, contentType: 'application/json', body: JSON.stringify({ code: 'XX000', message: e.message }) });
  }
}

const SHOT = process.env.SHOT || '';   // a folder: screenshots of the popup (phone, light) for a person to look at
(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.11"}', false)`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  await q(`delete from public.cbt_reviews where student_id = (select id from cbt_private.students where mobile = '9000000002')`);
  await q(`update cbt_private.review_asks set stopped_at = now() where stopped_at is null`);
  const ask = (await q(`insert into cbt_private.review_asks (title, msg, ends_at) values ('Rate your test series', 'Two honest lines help other students.', now() + interval '7 days') returning id`))[0].id;
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch();
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1 }); const p = await c.newPage(); const errs = [];
  // class and exam already chosen, app installed, so the welcome tour and the setup sheet do not come first
  await c.addInitScript(() => { try { localStorage.setItem('cbt_pf_9000000002', JSON.stringify({ exam: 'NEET', cls: 'Class 12' })); localStorage.setItem('cbt_installed', '1'); } catch (e) {} });
  p.on('pageerror', e => errs.push(e.message));
  await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  await p.goto(BASE + 'index.html');
  await p.waitForSelector('#lp .lp-login'); await p.evaluate(() => lpLogin()); await p.waitForSelector('#em');
  await p.evaluate(() => login('code')); await p.waitForSelector('#ph');
  await p.fill('#ph', '9000000002'); await p.fill('#cd', 'BBBB2222'); await p.click('#lbtn');
  await p.waitForTimeout(3000);
  ok(await p.evaluate(() => !!(typeof AUTH !== 'undefined' && AUTH)), 'signed in');
  // close the welcome tour / setup sheets if they come, the popup waits for them
  let host = null;
  for (let i = 0; i < 30 && !host; i++) { await p.waitForTimeout(1000); host = await p.$('#rvAsk');
    // the "Two quick things" sheet comes first; the popup waits for it, like a student tapping "Skip for now"
    const skip = p.getByText('Skip for now', { exact: true }); if (await skip.count() && await skip.first().isVisible()) await skip.first().click().catch(() => {}); }
  ok(!!host, 'the rating request popup opens by itself after sign-in');
  const txt = host ? await p.evaluate(() => document.getElementById('rvAsk').shadowRoot.textContent) : '';
  ok(/Rate your test series/.test(txt) && /Two honest lines/.test(txt), 'it shows the admin\'s title and message', txt.slice(0, 120));
  const chips = host ? await p.evaluate(() => document.getElementById('rvAsk').shadowRoot.querySelectorAll('.sp button').length) : 0;
  ok(chips >= 2, 'several unlocked series: the student picks one', chips);
  if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: SHOT + '/ask-popup.png' }); }
  // stars + comment → send
  await p.evaluate(() => { const R = document.getElementById('rvAsk').shadowRoot; R.querySelectorAll('.st button')[4].click();
    const ta = R.querySelector('textarea'); ta.value = 'Very good tests, clear solutions and real NEET level.'; ta.dispatchEvent(new Event('input')); });
  if (SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: SHOT + '/ask-filled.png' }); }
  await p.evaluate(() => document.getElementById('rvAsk').shadowRoot.querySelector('.go').click()); await p.waitForTimeout(1500);
  const ty = await p.evaluate(() => { const h = document.getElementById('rvAsk'); return h ? h.shadowRoot.textContent : ''; });
  ok(/Thank you/.test(ty) && /quick check/.test(ty), 'thank you: it shows after a quick check', ty.slice(0, 120));
  ok(/too/.test(ty), 'offers to rate the next unlocked series too');
  if (SHOT) await p.screenshot({ path: SHOT + '/ask-thanks.png' });
  const rv = await q(`select status, source, src, rating from public.cbt_reviews where source = 'ask' and student_id = (select id from cbt_private.students where mobile = '9000000002')`);
  ok(rv.length === 1 && rv[0].status === 'pending' && rv[0].src === ask && rv[0].rating === 5, 'saved as Waiting for the admin, tagged with the request', rv);
  await p.evaluate(() => document.getElementById('rvAsk').shadowRoot.querySelector('.ln').click()); await p.waitForTimeout(800);
  ok(!(await p.$('#rvAsk')), 'Done closes it');
  // coming back to the app: not asked again for this request
  const again = await p.evaluate(async () => (await rpc('cbt_review_ask', {})).ask);
  ok(again === null, 'not asked again after sending');
  const seen = await q(`select state from cbt_private.review_ask_seen where ask_id = $1`, [ask]);
  ok(seen.length === 1 && seen[0].state === 'done', 'marked done for this student', seen);
  await q(`update cbt_private.review_asks set stopped_at = now() where id = $1`, [ask]);
  ok(sqlErrs.length === 0, 'no database errors', sqlErrs);
  ok(errs.length === 0, 'no page errors', errs);
  await br.close(); server.close(); await db.end();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
