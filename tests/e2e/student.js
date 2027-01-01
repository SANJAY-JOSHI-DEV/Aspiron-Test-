// Student app + store: sign-in token, frame blocking, PDF reading, store orders, banner links, file viewing, access request.
// The REAL pages in Chromium; every Supabase call is answered by the real SQL functions in the throw-away test
// database built by tests/db/build.sh. Prints PASS/FAIL per check and exits 1 on any failure.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8768, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const db = new Client();   // PGHOST / PGUSER / PGDATABASE … of the throw-away test database (tests/db/build.sh)
const q = async (sql, args) => (await db.query(sql, args)).rows;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') { // test only: drop the admin key gate
    const s = body.toString(), a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a);
    body = Buffer.from(s.slice(0, a) + s.slice(b + 9));
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});

const calls = [];
// the landing page (app29.js) comes first, then Login / Register opens the email / Google screen (app28.js): open the access-code screen
const toLogin = async pg => { await pg.waitForSelector('#lp .lp-login'); await pg.evaluate(() => lpLogin()); await pg.waitForSelector('#ph'); };
const codeScreen = async pg => { await toLogin(pg); await pg.evaluate(() => login('code')); await pg.waitForSelector('#ph'); };
// a Supabase login (test only: an unsigned JWT; its "sub" goes to request.jwt.claims like PostgREST does)
const fakeJwt = (sub, email) => ['e30', Buffer.from(JSON.stringify({ sub, email, role: 'authenticated' })).toString('base64url'), 'x'].join('.');
const jwtClaims = h => { const m = /^Bearer\s+([^.]+)\.([^.]+)\.[^.]*$/.exec(h || ''); if (!m) return ''; try { return Buffer.from(m[2], 'base64url').toString(); } catch (e) { return ''; } };
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  await q(`select set_config('request.jwt.claims', $1, false)`, [jwtClaims(req.headers()['authorization'])]);
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => body[k] === null || body[k] === undefined ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  calls.push(fn);
  try {
    const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) });
  } catch (e) {
    if (!/does not exist/.test(e.message)) console.log('SQL ERROR in', fn, ':', e.message);
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) });
  }
}

const MINI_PDF = Buffer.from('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 44>>stream\nBT /F1 18 Tf 20 100 Td (Hello PDF) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"4.4.4.4"}', false)`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile in ('9000000001','9000000002')`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch();
  // these checks cover the classic pages: the new design is the default now, so they choose the classic design first
  const mk = async (vw) => { const c = await br.newContext({ viewport: vw || { width: 390, height: 844 } }); await c.addInitScript(() => { try { if (localStorage.getItem('cbt_v3') === null) localStorage.setItem('cbt_v3_ci', 'true'); } catch (e) {} }); const p = await c.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute); return { c, p, errs }; };
  // 1. student login keeps a token, not the code
  let { c, p, errs } = await mk();
  await p.goto(BASE + 'index.html'); await codeScreen(p);
  await p.fill('#ph', '9000000002'); await p.fill('#cd', 'BBBB2222'); await p.click('#lbtn'); await p.waitForTimeout(2500);
  let au = await p.evaluate(() => JSON.parse(localStorage.getItem('cbt_auth')));
  ok(au && /^st1\./.test(au.code), 'login stores a token (not the code)');
  ok(!(await p.content()).includes('BBBB2222'), 'code not in the page');
  await p.reload(); await p.waitForTimeout(2500);
  ok(await p.$('#ph') === null && await p.$('#em') === null, 'still signed in after reload (token works)');
  const tok = au.code;
  await p.evaluate(() => doSignOut()); await p.waitForTimeout(6500);
  const after = (await q(`select public.cbt_catalog('9000000002', $1, 'x-device-1') r`, [tok]))[0].r;
  ok(after.error === 'invalid', 'token stops after sign-out');
  ok(!errs.length, 'no page errors (login) ' + errs.join(' | ')); await c.close();
  // 2. a phone that still keeps the old code is switched to a token on open
  ({ c, p, errs } = await mk());
  await p.addInitScript(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.setItem('cbt_auth', JSON.stringify({ mobile: '9000000002', code: 'BBBB2222', name: 'Paid Student' })); } });
  await p.goto(BASE + 'index.html'); await p.waitForTimeout(3000);
  au = await p.evaluate(() => JSON.parse(localStorage.getItem('cbt_auth')));
  ok(au && /^st1\./.test(au.code), 'old saved code swapped for a token');
  ok(await p.$('#ph') === null && await p.$('#em') === null, 'stays signed in during the swap');
  ok(!errs.length, 'no page errors (swap) ' + errs.join(' | ')); await c.close();
  // 3. frame blocking
  ({ c, p, errs } = await mk());
  await p.route('http://evil.test/', r => r.fulfill({ contentType: 'text/html', body: `<iframe sandbox="allow-scripts allow-same-origin" src="${BASE}index.html" width=300 height=300></iframe>` }));
  await p.goto('http://evil.test/'); await p.waitForTimeout(2000);
  const fr = p.frames().find(f => f.url().startsWith(BASE));
  const disp = fr ? await fr.evaluate(() => document.documentElement.style.display) : 'navigated-away';
  ok(disp === 'none' || disp === 'navigated-away' || !p.url().startsWith('http://evil.test'), 'page hides itself inside another site\'s frame (' + disp + ')');
  await c.close();
  // 4. pdf.js with isEvalSupported:false still reads a PDF
  ({ c, p, errs } = await mk());
  await p.route(BASE + 'pdftest.html', r => r.fulfill({ contentType: 'text/html', body: '<script src="lib/pdfjs-3.11.174/pdf.min.js"></script>' }));
  await p.goto(BASE + 'pdftest.html');
  const txt = await p.evaluate(async (b64) => { pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdfjs-3.11.174/pdf.worker.min.js';
    const buf = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0)); const d = await pdfjsLib.getDocument({ data: buf, isEvalSupported: false }).promise;
    const pg = await d.getPage(1); const t = await pg.getTextContent(); return t.items.map(i => i.str).join(''); }, MINI_PDF.toString('base64'));
  ok(txt.includes('Hello PDF'), 'PDF still reads with eval off: ' + txt); await c.close();
  // 5. store: buy gives a new code, order page works
  ({ c, p, errs } = await mk());
  await p.addInitScript(() => { localStorage.setItem('store_me', JSON.stringify({ name: 'Test Buyer', mobile: '9876543210', course: 'neet' })); });
  await p.goto(BASE + 'store.html'); await p.waitForTimeout(2500);
  const r1 = await p.evaluate(async () => await rpc('cbt_store_order', { p_item: 'cccccccc-0000-0000-0000-000000000001', p_name: 'Test Buyer', p_mobile: '9876543210' }));
  const r2 = await p.evaluate(async () => await rpc('cbt_store_order', { p_item: 'cccccccc-0000-0000-0000-000000000001', p_name: 'Other', p_mobile: '9876543210' }));
  ok(r1.ok && r2.ok && r1.code !== r2.code, 'store: an existing order code is never handed out again');
  const pd = await p.evaluate(async (code) => await rpc('cbt_store_paid', { p_code: code, p_mobile: '9876543210', p_payer: 'Test Buyer', p_utr: 'UTR123456' }), r1.code);
  ok(pd.ok && pd.status === 'pending', 'store: buyer can still save payer + UTR');
  ok(!errs.length, 'no page errors (store) ' + errs.join(' | ')); await c.close();
  // 5b. v52: referral link, coupon box and wallet at checkout (the price is set on the server only)
  const rcode = (await q(`select public.cbt_refer_me('9811100001','Priya Verma') r`))[0].r.code;
  await q(`insert into cbt_private.store_coupons(item_id,code,kind,value,ends_at) values ('cccccccc-0000-0000-0000-000000000001','DIWALI','pct',20,now()+interval '5 days')
           on conflict (code,item_id) do update set code='DIWALI', kind='pct', value=20, starts_at=now()-interval '1 minute', ends_at=now()+interval '5 days', active=true`);
  ({ c, p, errs } = await mk());
  await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', 1); localStorage.setItem('store_me', JSON.stringify({ name: 'Aman Gupta', mobile: '9822200002', course: 'neet' })); } });
  await p.goto(BASE + 'store.html?r=' + rcode); await p.waitForTimeout(2500);
  ok((await q(`select referrer from cbt_private.refer_links where mobile='9822200002'`)).length === 0, 'refer: opening the link alone joins nobody (v53)');
  await p.click('[data-buy]'); await p.waitForTimeout(700); if (await p.$('[data-scrnext]')) await p.click('[data-scrnext]'); await p.waitForSelector('#cpi'); await p.waitForTimeout(800);
  ok((await q(`select referrer from cbt_private.refer_links where mobile='9822200002'`)).length === 1
     && (await q(`select refer_code from public.cbt_store_orders where mobile='9822200002' and refer_code is not null`)).length === 1, 'refer: the new student\'s own order from the link joins them to the sharer');
  await p.fill('#cpi', 'WRONG1'); await p.click('[data-cpgo]'); await p.waitForTimeout(800);
  ok(/does not work/.test(await p.textContent('#cper')), 'coupon: a wrong code is refused');
  await p.fill('#cpi', 'diwali'); await p.press('#cpi', 'Enter'); await p.waitForTimeout(1200);
  ok((await p.textContent('.amt b')).includes('400'), 'coupon: DIWALI 20% takes ₹499 to ₹400');
  await q(`insert into cbt_private.wallet_txn(mobile,amount,kind,note) values ('9822200002',450,'admin','e2e')`);
  // v53: without the student app's sign-in the wallet is not offered
  await p.evaluate(() => { WAL = null; payStep(); }); await p.waitForTimeout(1200);
  ok(!(await p.$('[data-wal]')), 'wallet: not offered without the student app sign-in');
  await q(`insert into cbt_private.students(name,mobile,status,salt,code_hash,devices) values ('Aman Gupta','9822200002','approved','sa',cbt_private.hash_code('sa','AMAN2222'),'{dev-aman0002}') on conflict do nothing`);
  await p.evaluate(() => { localStorage.setItem('cbt_auth', JSON.stringify({ mobile: '9822200002', code: 'AMAN2222', name: 'Aman Gupta' })); localStorage.setItem('cbt_dev', JSON.stringify('dev-aman0002')); });
  await p.evaluate(() => { WAL = null; payStep(); }); await p.waitForSelector('[data-walyes]');   // v147: asked before the QR shows
  ok(!(await p.$('.qrw')) && /₹450 in your wallet/.test(await p.textContent('.ov')) && /pay ₹0/.test(await p.textContent('[data-walyes]')), 'wallet: with the sign-in the student is asked before the QR shows');
  await p.click('[data-walyes]'); await p.waitForSelector('[data-walgo]');
  const wo = (await q(`select amount, wallet_used, coupon_off from public.cbt_store_orders where mobile='9822200002' order by created_at desc limit 1`))[0];
  ok(wo.amount === 0 && wo.wallet_used === 400 && wo.coupon_off === 99, 'wallet: pays the rest of the order (₹0 left to pay)');
  await p.click('[data-close]'); await p.waitForTimeout(500); await p.evaluate(() => go('refer')); await p.waitForTimeout(1500);
  ok(/asp\d{5,7}/.test(await p.textContent('#rfbox')) && /₹50/.test(await p.textContent('#rfbox')), 'refer page: own link and wallet balance');
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'refer page: no sideways scroll on a phone');
  ok(!errs.length, 'no page errors (coupon / wallet / refer) ' + errs.join(' | ')); await c.close();
  // 5c. Edit name on the summary makes a new order: the coupon stays on it (same amount in the summary and in Orders)
  ({ c, p, errs } = await mk());
  await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', 1); localStorage.setItem('store_me', JSON.stringify({ name: 'Janvi', mobile: '9988360846', course: 'neet' })); } });
  await p.goto(BASE + 'store.html'); await p.waitForTimeout(2500);
  await p.click('[data-buy]'); await p.waitForTimeout(700); if (await p.$('[data-scrnext]')) await p.click('[data-scrnext]'); await p.waitForSelector('#cpi'); await p.fill('#cpi', 'DIWALI'); await p.click('[data-cpgo]'); await p.waitForFunction(() => ORD.coupon_code === 'DIWALI');   // wait for the server's answer, not for a fixed time
  await p.click('[data-step=paid]'); await p.waitForSelector('#py'); await p.fill('#py', 'janvi'); await p.click('[data-paidgo]'); await p.waitForSelector('[data-edit]');
  await p.click('[data-edit]'); await p.waitForSelector('#en'); await p.fill('#en', 'Janvi Sharma'); await p.click('#esave'); await p.waitForSelector('#esave', { state: 'detached' }); await p.waitForTimeout(500);
  const eo = (await q(`select amount, coupon_off from public.cbt_store_orders where mobile='9988360846' and name='Janvi Sharma'`))[0];
  ok(eo && eo.amount === 400 && eo.coupon_off === 99 && (await p.textContent('.sum')).includes('₹400'), 'coupon: kept on the new order after Edit name (summary and order ₹400)');
  ok(!errs.length, 'no page errors (edit keeps coupon) ' + errs.join(' | ')); await c.close();
  // 6. checklist C/D in the app: banner link, file view, access request message
  ({ c, p, errs } = await mk());
  await p.goto(BASE + 'index.html'); await codeScreen(p);
  await p.fill('#ph', '9000000002'); await p.fill('#cd', 'BBBB2222'); await p.click('#lbtn'); await p.waitForTimeout(3000);
  const hrefs = await p.$$eval('a[href]', a => a.map(x => x.getAttribute('href')));
  ok(!hrefs.some(h => /^javascript:/i.test(h)), 'no javascript: link from a banner (' + hrefs.filter(h => /example|javascript/.test(h)).join(',') + ')');
  await p.evaluate(() => openFile('ffffffff-0000-0000-0000-000000000002')); await p.waitForTimeout(1500);
  const view = await p.$$eval('.modal a', a => a.map(x => x.textContent.trim()));
  ok(!view.some(t => /View/.test(t)), 'HTML file offered only as a download, never opened: ' + view.join('|'));
  await p.evaluate(() => { try { closeModal(); } catch (e) {} location.hash = '#/refer'; }); await p.waitForTimeout(2000);
  ok(/store\?r=asp\d{5,7}$/.test(await p.textContent('.rfu span')), 'app refer page: the link opens the store with the student\'s code');
  ok(!errs.length, 'no page errors (checklist C/D) ' + errs.join(' | ')); await c.close();
  ({ c, p, errs } = await mk());
  await p.goto(BASE + 'index.html'); await codeScreen(p);
  await p.evaluate(() => login('request')); await p.waitForTimeout(500);
  ok(await p.$('#rq') === null && (await p.$$('.au3-steps li')).length === 4 && !!(await p.$('a.au3-btn[href="store"]')), 'no access request any more: buy → verify → code → sign in, with a link to the store');
  await p.click('.au3-btn.sec'); await p.waitForSelector('#cd');
  ok(true, 'buy screen: "I have my access code" opens the code sign-in');
  await c.close();
  // landing page: before sign-in, with the menu and the app pop-up; ✕ on the sign-in screen comes back
  const lpCalls = calls.length;
  ({ c, p, errs } = await mk());
  await p.goto(BASE + 'index.html'); await p.waitForSelector('#lp'); await p.waitForTimeout(2000);
  ok(await p.$('#lpApp') === null, 'landing: no pop-up over the opening');
  ok(calls.length === lpCalls, 'landing: no server call (' + (calls.length - lpCalls) + ')');
  ok(!(await p.$('#lp-founder')) && !/founded by/i.test(await p.textContent('#lp .lp-foot')) && (await p.$$('#lp .lp-foot a[href="privacy"], #lp .lp-foot a[href="terms"], #lp .lp-foot a[href="refund"]')).length === 3, 'landing: footer with privacy, terms and refund, no founder card');
  await p.click('#lpAbcd [data-o="1"]'); ok(/^Correct/.test(await p.textContent('#lpRes')), 'landing: the sample question answers');
  await p.evaluate(() => { const l = document.querySelector('#lp'); l.scrollTop = innerHeight * 3; }); await p.waitForSelector('#lpApp', { timeout: 5000 }).catch(() => {});
  ok(!!(await p.$('#lpApp')), 'landing: "Get the app" pop-up shows after a look around, in a browser tab');
  await p.click('#lpApp .lp-btn.txt'); await p.waitForTimeout(400);
  ok(await p.$('#lpApp') === null, 'landing: Continue on Web closes the pop-up');
  await p.click('.lp-top .lp-ib'); await p.waitForSelector('#lpMenu');
  await p.click('#lpMenu .lp-mh .lp-ib'); await p.waitForTimeout(400);
  ok(await p.$('#lpMenu') === null, 'landing: the menu opens and ✕ closes it');
  await p.reload(); await p.waitForSelector('#lp'); await p.waitForSelector('#lpApp', { timeout: 20000 }).catch(() => {});
  ok(!!(await p.$('#lpApp')), 'landing: closed once, the "Get the app" pop-up comes again after a refresh');
  await p.click('#lpApp .lp-btn.txt'); await p.waitForTimeout(400);
  await p.click('.lp-login'); await p.waitForSelector('#ph');
  await p.fill('#ph', '+91 98765 43210'); ok((await p.textContent('#au3num')) === '9876543210', 'sign-in: the mobile number is written on the student pass');
  await p.fill('#cd', 'SECRET12'); ok(await p.evaluate(() => $('#au3pass').classList.contains('back') && document.querySelectorAll('#au3dots i.on').length === 8 && !/SECRET12/.test($('#au3pass').textContent)), 'sign-in: the pass turns for the access code and shows only dots');
  await p.evaluate(() => { CBT_CONFIG.EMAIL_LOGIN = false; login(); }); await p.waitForSelector('#au3lock', { state: 'attached' });
  await p.click('.au3-btn.g'); await p.waitForTimeout(300);
  ok((await p.$$('.au3-steps li')).length === 4 && /coming soon/i.test(await p.textContent('.au3-note')), 'Google (switched off): shows how to get an access code');
  await p.click('.au3-x'); await p.waitForSelector('#lp');
  ok(true, 'sign-in ✕: back to the landing page');
  ok(!errs.length, 'no page errors (landing) ' + errs.join(' | ')); await c.close();
  // 7. profile + exam countdown kept on the account (v56): a fresh browser gets them back, a removed countdown stays removed
  await q(`update cbt_private.students set keep='{}', devices='{}', fail_count=0, locked_until=0 where mobile='9000000002'`);
  const signIn = async pg => { await pg.goto(BASE + 'index.html'); await codeScreen(pg); await pg.fill('#ph', '9000000002'); await pg.fill('#cd', 'BBBB2222'); await pg.click('#lbtn'); await pg.waitForTimeout(3000); };
  let c2, p2, errs2;
  ({ c, p, errs } = await mk()); await signIn(p);
  await p.evaluate(() => { pfSave({ school: 'Aspiron Coaching', city: 'Kota', exam: 'NEET', photo: 'data:image/jpeg;base64,/9j/4AAQ' });
    LS.set(cdKey(), { name: 'NEET 2027', date: '2027-05-03T00:00:00.000Z', start: Date.now(), units: ['days', 'hours'] }); });
  await p.waitForTimeout(3000);
  const kp = (await q(`select keep from cbt_private.students where mobile='9000000002'`))[0].keep;
  ok(kp.pf && kp.pf.city === 'Kota' && kp.cd && kp.cd.name === 'NEET 2027', 'profile + countdown: saved on the account');
  ({ c: c2, p: p2, errs: errs2 } = await mk()); await signIn(p2); await p2.waitForTimeout(1500);
  const back = await p2.evaluate(() => ({ pf: pfGet(), cd: cdGet() }));
  ok(back.pf.city === 'Kota' && /^data:image\/jpeg/.test(back.pf.photo || '') && back.cd && back.cd.name === 'NEET 2027', 'profile + countdown: a fresh browser gets them back after sign-in');
  await p2.evaluate(() => LS.del(cdKey())); await p2.waitForTimeout(2500);
  await p.reload(); await p.waitForSelector('#app'); await p.waitForTimeout(3500);
  ok(!(await p.evaluate(() => cdGet())), 'countdown: removed on one phone, it is gone on the other too (and not sent back)');
  ok(!errs.length && !errs2.length, 'no page errors (profile + countdown) ' + errs.concat(errs2).join(' | ')); await c.close(); await c2.close();

  // 8. email + password login (app28.js + supabase_v65): join with the access code once, then the login alone signs in
  await q(`delete from auth.users where email in ('e2e@example.com')`);
  await q(`insert into auth.users(id,email,email_confirmed_at) values ('e2e00000-0000-0000-0000-000000000001','e2e@example.com',now())`);
  await q(`update cbt_private.students set auth_uid=null, devices='{}', fail_count=0, locked_until=0 where mobile='9000000001'`);
  await q(`delete from cbt_private.auth_link_tries`);
  const authRoute = async (route) => {
    const u = route.request().url(), b = JSON.parse(route.request().postData() || '{}');
    if (/token\?grant_type=password/.test(u)) {
      if (b.email === 'e2e@example.com' && b.password === 'Right1234') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: fakeJwt('e2e00000-0000-0000-0000-000000000001', b.email), refresh_token: 'r', expires_in: 3600 }) });
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) });
    }
    if (/logout/.test(u)) { calls.push('sb_logout'); return route.fulfill({ status: 204, body: '' }); }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  };
  ({ c, p, errs } = await mk()); await p.route(SUPA + '/auth/v1/**', authRoute);
  await p.goto(BASE + 'index.html'); await toLogin(p);
  ok(await p.$('#cd') !== null && await p.$('#lbtn') !== null, 'login screen: the access code form is shown first');
  // the lock is checked with the email login switched off (the live setting is EMAIL_LOGIN: true in config.js)
  await p.evaluate(() => { CBT_CONFIG.EMAIL_LOGIN = false; login(); }); await p.waitForSelector('#au3lock', { state: 'attached' });
  ok(await p.evaluate(() => [...document.querySelectorAll('#au3lock input, #au3lock button')].every(e => e.disabled)), 'email + Google block: locked (every field and button disabled)');
  await p.evaluate(() => authPass()); await p.waitForTimeout(300);
  ok(!(await p.evaluate(() => localStorage.getItem('cbt_auth'))), 'locked: the email sign-in cannot be used');
  // email + Google are switched on for these checks
  await p.evaluate(() => { CBT_CONFIG.EMAIL_LOGIN = true; login(); }); await p.click('.au3-tabs [data-t="email"]'); await p.waitForSelector('#em');
  ok(!!(await p.$('.lgo')) && /Continue with Google/.test(await p.textContent('.lgo')), 'login screen: Google button shown (switched on)');
  await p.fill('#em', 'e2e@example.com'); await p.fill('#pw', 'Wrong1234'); await p.click('#abtn'); await p.waitForTimeout(800);
  ok(/incorrect/.test(await p.textContent('#er')), 'email login: wrong password is refused');
  await p.fill('#pw', 'Right1234'); await p.click('#abtn'); await p.waitForSelector('#cd', { timeout: 5000 }).catch(() => {});
  ok(/e2e@example\.com/.test(await p.textContent('.au3-mail').catch(() => '')), 'email login: a new login is asked to join a student account');
  await p.fill('#ph', '9000000001'); await p.fill('#cd', 'WRONG999'); await p.click('#abtn'); await p.waitForTimeout(1200);
  ok(/incorrect/i.test(await p.textContent('#er')) && !(await p.evaluate(() => localStorage.getItem('cbt_auth'))), 'join: a wrong code is refused');
  await p.fill('#cd', 'AAAA1111'); await p.click('#abtn'); await p.waitForTimeout(3000);
  au = await p.evaluate(() => JSON.parse(localStorage.getItem('cbt_auth')));
  ok(au && au.mobile === '9000000001' && /^st1\./.test(au.code), 'join: the right code signs in with a normal token');
  ok(!(await p.evaluate(() => sessionStorage.getItem('cbt_sb'))) && calls.includes('sb_logout'), 'join: the Supabase session is ended, only the app token is kept');
  ok((await q(`select auth_uid from cbt_private.students where mobile='9000000001'`))[0].auth_uid === 'e2e00000-0000-0000-0000-000000000001', 'join: the login is joined to the student');
  ok(!errs.length, 'no page errors (email login) ' + errs.join(' | ')); await c.close();
  ({ c, p, errs } = await mk()); await p.route(SUPA + '/auth/v1/**', authRoute);
  await p.goto(BASE + 'index.html'); await toLogin(p);
  await p.evaluate(() => { CBT_CONFIG.EMAIL_LOGIN = true; login(); }); await p.click('.au3-tabs [data-t="email"]'); await p.waitForSelector('#em');
  await p.fill('#em', 'e2e@example.com'); await p.fill('#pw', 'Right1234'); await p.click('#abtn'); await p.waitForTimeout(3000);
  au = await p.evaluate(() => JSON.parse(localStorage.getItem('cbt_auth')));
  ok(au && au.mobile === '9000000001' && await p.$('#cd') === null, 'email login: next time the login alone signs in (no code)');
  ok(!errs.length, 'no page errors (email login again) ' + errs.join(' | ')); await c.close();
  // 9. back from Google: the login in the address is taken and the address cleaned
  ({ c, p, errs } = await mk()); await p.route(SUPA + '/auth/v1/**', authRoute);
  await p.goto(BASE + 'index.html#access_token=' + fakeJwt('e2e00000-0000-0000-0000-000000000001', 'e2e@example.com') + '&refresh_token=r&expires_in=3600&token_type=bearer');
  await p.waitForTimeout(3500);
  au = await p.evaluate(() => JSON.parse(localStorage.getItem('cbt_auth')));
  ok(au && au.mobile === '9000000001' && !/access_token/.test(p.url()), 'Google return: signed in, token gone from the address');
  ok(!errs.length, 'no page errors (Google return) ' + errs.join(' | ')); await c.close();
  ({ c, p, errs } = await mk());
  await p.goto(BASE + 'index.html#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await p.waitForSelector('#ph'); await p.waitForTimeout(500);
  ok(/expired/.test(await p.textContent('#er')) && !/error=/.test(p.url()), 'expired email link: clear message on the login screen');
  ok(!errs.length, 'no page errors (expired link) ' + errs.join(' | ')); await c.close();
  // the new design is the default: a student who never chose a design gets it right after signing in
  // the new design asks for the class and exam first and cannot be skipped (tests/e2e/onboarding.js checks that): these
  // students have chosen already, on their account, so the checks below start on Home
  await q(`update cbt_private.students set keep = keep || '{"pf":{"cls":"Class 12","exam":"NEET"}}'::jsonb where mobile in ('9000000001','9000000002')`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  { const c2 = await br.newContext({ viewport: { width: 390, height: 844 } }); const p2 = await c2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message));
    await p2.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p2.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p2.goto(BASE + 'index.html'); await codeScreen(p2); await p2.fill('#ph', '9000000002'); await p2.fill('#cd', 'BBBB2222'); await p2.click('#lbtn'); await p2.waitForTimeout(3500);
    const st = await p2.evaluate(() => [document.body.classList.contains('v3on'), document.body.classList.contains('v3old'), !!document.getElementById('v3host')]);
    ok(st[0] && !st[1] && st[2], 'new design is the default after sign-in (' + st.join(',') + ')');
    const vp = await p2.getAttribute('meta[name=viewport]', 'content'); ok(/user-scalable=no/.test(vp) && /maximum-scale=1/.test(vp), 'no pinch / double-tap zoom: ' + vp);
    // quick search (Ctrl K) opens a tool by name
    const sr = () => p2.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('[data-ob="skip"]'); if (x) x.click(); return [(r.querySelector('.hi3 h1') || {}).textContent || '', !!r.querySelector('.qs.open'), (r.querySelector('#scr.open #scrT') || {}).textContent || '']; });
    let h3 = await sr(); ok(!h3[0], 'Home has no greeting block on top');
    await p2.waitForTimeout(2600); await p2.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('#sheet.open [data-a="close"]'); if (x) x.click(); }); await p2.waitForTimeout(500);
    await p2.keyboard.press('Control+k'); await p2.waitForTimeout(500); h3 = await sr(); ok(h3[1], 'Ctrl K opens quick search');
    await p2.keyboard.type('marks calc'); await p2.waitForTimeout(300); await p2.keyboard.press('Enter'); await p2.waitForTimeout(900);
    h3 = await sr(); ok(!h3[1] && /Marks calculator/.test(h3[2]), 'quick search opens the page that was typed: ' + h3[2]);
    ok(!e2.length, 'no page errors (new design default) ' + e2.join(' | ')); await c2.close(); }
  // Analytics: the new page draws with no data, has no badges and no ring charts, and never scrolls sideways
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  { const c4 = await br.newContext({ viewport: { width: 390, height: 844 } }); const p4 = await c4.newPage(); const e4 = []; p4.on('pageerror', e => e4.push(e.message));
    await p4.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p4.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p4.goto(BASE + 'index.html'); await codeScreen(p4); await p4.fill('#ph', '9000000002'); await p4.fill('#cd', 'BBBB2222'); await p4.click('#lbtn'); await p4.waitForTimeout(3500);
    await p4.evaluate(() => { location.hash = '#/x/stats'; }); await p4.waitForTimeout(2500);
    const an = await p4.evaluate(() => { const r = document.getElementById('v3host').shadowRoot, m = r.querySelector('#main'); return { id: !!m.querySelector('.anid'), secs: m.querySelectorAll('.sec.an').length, live: !m.querySelector('#anLive .sk'), badges: m.querySelectorAll('.bdgs,.bdx,.lvl').length, rings: m.querySelectorAll('svg circle.pg').length, wide: document.documentElement.scrollWidth, text: m.textContent }; });
    ok(an.id && an.secs >= 6, 'Analytics: the new page is drawn (' + an.secs + ' sections)');
    ok(an.live, 'Analytics: rank, subjects, practice and mistakes are loaded from the server');
    ok(an.badges === 0 && an.rings === 0 && !/Badges|tests done/.test(an.text), 'Analytics: no badges and no ring charts');
    ok(an.wide <= 390, 'Analytics: no sideways scroll on a phone (' + an.wide + ' px)');
    ok(!e4.length, 'no page errors (analytics) ' + e4.join(' | ')); await c4.close(); }
  // Tests tab: a series the student already bought is not offered again (store list, trending, offers, count); a student who
  // bought nothing still sees it; Home keeps showing it; and the page is not rebuilt as the store data arrives
  for (const who of [['9000000002', 'BBBB2222', true], ['9000000001', 'AAAA1111', false]]) {
    await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = $1`, [who[0]]);
    const c7 = await br.newContext({ viewport: { width: 390, height: 844 } }); const p7 = await c7.newPage(); const e7 = [];
    p7.on('pageerror', e => e7.push(e.message));
    await p7.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p7.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p7.goto(BASE + 'index.html'); await codeScreen(p7); await p7.fill('#ph', who[0]); await p7.fill('#cd', who[1]); await p7.click('#lbtn'); await p7.waitForTimeout(3500);
    await p7.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('[data-ob="skip"]'); if (x) x.click(); }); await p7.waitForTimeout(2600);
    await p7.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('#sheet.open [data-a="close"]'); if (x) x.click(); }); await p7.waitForTimeout(600);
    await p7.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; window.__rb = 0; new MutationObserver(l => { l.forEach(x => { if (x.addedNodes.length > 1) window.__rb++; }); }).observe(r.querySelector('#main'), { childList: true }); });
    await p7.evaluate(() => { location.hash = '#/x/test'; }); await p7.waitForTimeout(4000);
    const st = await p7.evaluate(() => { const r = document.getElementById('v3host').shadowRoot, b = r.querySelector('#tBody'); return { cards: b.querySelectorAll('.ic2').length, trend: b.querySelectorAll('.trc').length, empty: (b.querySelector('.empty b') || {}).textContent || '', count: (r.querySelector('.tt2 button small') || {}).textContent || '', rebuilds: window.__rb }; });
    if (who[2]) { ok(st.cards === 0 && st.trend === 0 && st.empty === 'You have every test series' && st.count === 'All bought', 'Tests: a bought series is not in the store, trending or the count (' + JSON.stringify(st) + ')'); }
    else { ok(st.cards === 1 && st.empty === '' && st.count === '1 series', 'Tests: a student who bought nothing still sees the series (' + JSON.stringify(st) + ')'); }
    ok(st.rebuilds <= 1, 'Tests: the whole page is built once, not again for each answer from the server (' + st.rebuilds + ' builds)');
    await p7.evaluate(() => { location.hash = '#/'; }); await p7.waitForTimeout(2500);
    const home = await p7.evaluate(() => document.getElementById('v3host').shadowRoot.querySelectorAll('#main .trc').length);
    ok(home >= 1, 'Home still lists the series in Trending (' + home + ')');
    ok(!e7.length, 'no page errors (Tests store filter) ' + e7.join(' | ')); await c7.close();
  }
  // Tests tab: the list must not stay a skeleton when the store data arrives while a full-screen page is open
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  { const c8 = await br.newContext({ viewport: { width: 390, height: 844 } }); const p8 = await c8.newPage(); const e8 = [];
    p8.on('pageerror', e => e8.push(e.message));
    await p8.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p8.route(SUPA + '/rest/v1/rpc/**', async r => { if (/cbt_store_(explore|reviews|schedules|langs|map)/.test(r.request().url())) await new Promise(z => setTimeout(z, 1500)); return rpcRoute(r); });
    await p8.goto(BASE + 'index.html'); await codeScreen(p8); await p8.fill('#ph', '9000000002'); await p8.fill('#cd', 'BBBB2222'); await p8.click('#lbtn'); await p8.waitForTimeout(3500);
    const ck8 = sel => p8.evaluate(x => { const e = document.getElementById('v3host').shadowRoot.querySelector(x); if (e) e.click(); return !!e; }, sel);
    await ck8('[data-ob="skip"]'); await p8.waitForTimeout(2600); await ck8('#sheet.open [data-a="close"]'); await p8.waitForTimeout(600);
    await p8.evaluate(() => { location.hash = '#/x/test'; }); await p8.waitForTimeout(300);
    ok(await ck8('[data-a="mySeries"]'), 'My Test Series opens before the store data has arrived'); await p8.waitForTimeout(3200);
    ok(await ck8('#scrBack'), 'Back closes it'); await p8.waitForTimeout(1200);
    const sk = await p8.evaluate(() => { const b = document.getElementById('v3host').shadowRoot.querySelector('#tBody'); return [b.querySelectorAll('.sk').length, (b.querySelector('.empty b') || {}).textContent || '', (document.getElementById('v3host').shadowRoot.querySelector('.tt2 button small') || {}).textContent]; });
    ok(sk[0] === 0 && sk[1] === 'You have every test series' && sk[2] === 'All bought', 'the store list is drawn after Back, not left as a skeleton (' + sk.join(' | ') + ')');
    ok(!e8.length, 'no page errors (store data under an open page) ' + e8.join(' | ')); await c8.close(); }
  // Big pictures (poster, store covers, banners) are shown through short blob: links and really draw
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000001'`);
  { const pg0 = await br.newPage(); await pg0.setContent('<canvas id="c" width="170" height="170"></canvas>');
    const PNG = await pg0.evaluate(() => { const c = document.getElementById('c'), x = c.getContext('2d'), d = x.createImageData(170, 170); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = Math.random() * 255; d.data[i + 1] = Math.random() * 255; d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c.toDataURL('image/png'); }); await pg0.close();
    const c9 = await br.newContext({ viewport: { width: 390, height: 844 } }); const p9 = await c9.newPage(); const e9 = [];
    p9.on('pageerror', e => e9.push(e.message));
    await p9.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p9.route(SUPA + '/rest/v1/rpc/**', async r => { const u = r.request().url(), J = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (/rpc\/cbt_store(_lite)?(\?|$)/.test(u)) { const rows = (await q('select public.cbt_store() as r'))[0].r;   // v116: the app asks for cbt_store_lite
      rows.items.forEach(x => { x.image = PNG; }); return J(rows); }
      if (/rpc\/cbt_store_look/.test(u)) return J({ ok: true, poster: PNG, link: '', tags: {} });
      if (/rpc\/cbt_banners/.test(u)) return J({ ok: true, items: [{ id: 'b1', title: 'Offer', img: PNG, link: '#/series' }] });
      return rpcRoute(r); });
    await p9.goto(BASE + 'index.html'); await codeScreen(p9); await p9.fill('#ph', '9000000001'); await p9.fill('#cd', 'AAAA1111'); await p9.click('#lbtn'); await p9.waitForTimeout(3500);
    await p9.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('[data-ob="skip"]'); if (x) x.click(); }); await p9.waitForTimeout(2600);
    await p9.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('#sheet.open [data-a="close"]'); if (x) x.click(); }); await p9.waitForTimeout(600);
    await p9.evaluate(() => { location.hash = '#/x/test'; }); await p9.waitForTimeout(4500);
    const mw = await p9.evaluate(() => { const r = document.getElementById('v3host').shadowRoot, m = r.querySelector('#main'); return [getComputedStyle(m).display, Math.round(m.getBoundingClientRect().width), innerWidth]; });
    ok(mw[0] !== 'inline-grid' && mw[1] >= mw[2] - 2, 'Tests tab: the page keeps the full width (no class clash) ' + JSON.stringify(mw));
    const im = sel => p9.evaluate(s => { const e = document.getElementById('v3host').shadowRoot.querySelector(s); return e ? [e.src.slice(0, 5), e.naturalWidth] : null; }, sel);
    const [cv, ps, bn] = [await im('#tBody .ic2 .cv img'), await im('#pst img'), await im('#tbRail img')];
    ok(cv && cv[0] === 'blob:' && cv[1] > 0, 'store cover: a blob: link that draws (' + JSON.stringify(cv) + ')');
    ok(ps && ps[0] === 'blob:' && ps[1] > 0, 'poster: a blob: link that draws (' + JSON.stringify(ps) + ')');
    ok(bn && bn[0] === 'blob:' && bn[1] > 0, 'banner: a blob: link that draws (' + JSON.stringify(bn) + ')');
    await p9.evaluate(() => { location.hash = '#/'; }); await p9.waitForTimeout(2500);
    const hm = await im('#main .trc .cv img'); ok(hm && hm[1] > 0, 'Home Trending cover draws (' + JSON.stringify(hm) + ')');
    ok(!e9.length, 'no page errors (pictures) ' + e9.join(' | ')); await c9.close(); }
  // Series page: an attempted test says Re-attempt (a new one says Start); answer-key PDFs sit in the admin's test folders
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  { const SID = '11111111-1111-1111-1111-111111111111', FO = [['f0000000-0000-0000-0000-000000000001', 'Problem series'], ['f0000000-0000-0000-0000-000000000002', 'Cumulative']];
    const TX = [['e0000000-0000-0000-0000-000000000001', 'Pro Test 01', FO[0][0], 1], ['e0000000-0000-0000-0000-000000000002', 'Cumulative Test 1', FO[1][0], 1], ['e0000000-0000-0000-0000-000000000003', 'Pro Test 03', null, 0]];
    const c10 = await br.newContext({ viewport: { width: 360, height: 800 } }); const p10 = await c10.newPage(); const e10 = [];
    p10.on('pageerror', e => e10.push(e.message));
    await p10.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p10.route(SUPA + '/rest/v1/rpc/**', async r => { const u = r.request().url(), J = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
      // v155: the list comes through cbt_lite; asked here without p_have, so the whole list comes and the test items can be added
      const pb = r.request().postData() || '{}', viaLite = /rpc\/cbt_lite(\?|$)/.test(u) && JSON.parse(pb).p_fn === 'cbt_catalog';
      if (viaLite || /rpc\/cbt_catalog(\?|$)/.test(u)) { const rs = await new Promise(z => { const b = JSON.parse(pb); if (b.p_args) delete b.p_args.p_have;
          const f = { fulfill: o => z(JSON.parse(o.body)), request: () => ({ url: () => u, headers: () => r.request().headers(), postData: () => JSON.stringify(b) }) }; rpcRoute(f); });
        rs.folders = (rs.folders || []).concat(FO.map(([id, title], i) => ({ id, series_id: SID, title, sort_order: i, active: true })));
        rs.tests = (rs.tests || []).concat(TX.map(([id, title, folder_id, n], i) => ({ id, series_id: SID, folder_id, title, questions: 45, duration: 45, correct: 4, wrong: 1, attempts: n, best: n ? 10 : null, best_max: n ? 180 : null, sort: i, opens_at: Date.now() - 86400000 * (3 - i) })));
        rs.results = (rs.results || []).concat({ id: 'e1000000-0000-0000-0000-000000000001', test_id: TX[0][0], title: TX[0][1], score: 10, max: 180, at: Date.now() - 3600000 });
        return J(rs); }
      if (/rpc\/cbt_test_pdfs/.test(u)) return J({ ok: true, items: Object.fromEntries(TX.map(x => [x[0], { url: 'https://drive.google.com/file/d/' + x[0] + '/view', label: x[1], folder: x[2] ? '' : 'notes and pdfs' }])) });
      if (/rpc\/cbt_series_meta/.test(u)) { const m = (await q('select public.cbt_series_meta() as r'))[0].r; m.series[SID] = Object.assign(m.series[SID] || {}, { o: ['Cumulative', '<b>'] }); return J(m); }
      return rpcRoute(r); });
    await p10.goto(BASE + 'index.html'); await codeScreen(p10); await p10.fill('#ph', '9000000002'); await p10.fill('#cd', 'BBBB2222'); await p10.click('#lbtn'); await p10.waitForTimeout(3500);
    const ev = f => p10.evaluate(f);
    await ev(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('[data-ob="skip"]'); if (x) x.click(); }); await p10.waitForTimeout(2600);
    await ev(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('#sheet.open [data-a="close"]'); if (x) x.click(); }); await p10.waitForTimeout(600);
    await ev(() => { location.hash = '#/s/11111111-1111-1111-1111-111111111111'; }); await p10.waitForTimeout(2500);
    const lb = await ev(() => { const r = document.getElementById('v3host').shadowRoot; const o = {}; r.querySelectorAll('.tc3').forEach(c => { o[c.querySelector('h3').textContent] = [c.querySelector('.tc3-go small').textContent, c.querySelector('.tc3-go').scrollWidth <= c.querySelector('.tc3-go').clientWidth + 1]; }); return o; });
    ok(lb['Pro Test 01'] && lb['Pro Test 01'][0] === 'Re-attempt' && lb['Cumulative Test 1'][0] === 'Re-attempt', 'Series tests: an attempted test says Re-attempt (' + JSON.stringify(lb) + ')');
    ok(lb['Pro Test 03'] && lb['Pro Test 03'][0] === 'Start', 'Series tests: a test not taken yet says Start');
    ok(Object.values(lb).every(x => x[1]), 'Series tests: the button label fits at 360 px');
    const ft = await ev(() => { const r = document.getElementById('v3host').shadowRoot; const o = {}; r.querySelectorAll('.tc3').forEach(c => { o[c.querySelector('h3').textContent] = [...c.querySelectorAll('.tc3-f button')].map(b => b.textContent.trim()).join('+'); }); return o; });
    ok(ft['Pro Test 01'] === 'Syllabus+Result' && ft['Pro Test 03'] === 'Syllabus' && !/PDF/.test(Object.values(ft).join()), 'Series tests: Syllabus under every test, Result after the attempt, no PDF (' + JSON.stringify(ft) + ')');
    if (process.env.SHOTS) await p10.screenshot({ path: path.join(process.env.SHOTS, 'tests_tab.png') });
    await ev(() => { const r = document.getElementById('v3host').shadowRoot; [...r.querySelectorAll('.tc3')].find(c => c.querySelector('h3').textContent === 'Pro Test 03').querySelector('[data-a="syl"]').click(); }); await p10.waitForTimeout(700);
    ok(await ev(() => /not added yet/.test(document.getElementById('v3host').shadowRoot.querySelector('#sheet.open').textContent)), 'Series tests: Syllabus says so when the admin has not written one');
    await ev(() => document.getElementById('v3host').shadowRoot.querySelector('#scrim').click()); await p10.waitForTimeout(500);
    await ev(() => { const r = document.getElementById('v3host').shadowRoot; r.querySelector('[data-a="xt"][data-v="r"]').click(); }); await p10.waitForTimeout(1500);
    const fd = await ev(() => { const r = document.getElementById('v3host').shadowRoot; return [...r.querySelectorAll('[data-a="resOpen"]')].map(b => b.querySelector('b').textContent + ':' + b.querySelector('small').textContent); });
    ok(fd.join('|') === 'Cumulative:1 file|Notes and PDFs:2 files|Problem series:1 file', 'Resources: the admin\'s folder order first; a PDF in the folder the admin chose (' + fd.join('|') + ')');
    await ev(() => { const r = document.getElementById('v3host').shadowRoot; r.querySelector('[data-a="resOpen"][data-k="cumulative"]').click(); }); await p10.waitForTimeout(1500);
    const ins = await ev(() => { const r = document.getElementById('v3host').shadowRoot; return [...r.querySelectorAll('.pf-it[data-a="pdfOpen"]')].map(b => b.dataset.id); });
    ok(ins.length === 1 && ins[0] === 'e0000000-0000-0000-0000-000000000002', 'Resources: a folder opens its own PDFs (' + ins.join(',') + ')');
    // entrance animation: a tab tap plays it once; nothing replays afterwards (data redraws stay still)
    await ev(() => { const r = document.getElementById('v3host').shadowRoot; window.__an = 0; r.addEventListener('animationstart', e => { if (/entUp|tabIn/.test(e.animationName)) window.__an++; }); r.querySelector('#scrBack').click(); }); await p10.waitForTimeout(900);
    await ev(() => { window.__an = 0; document.getElementById('v3host').shadowRoot.querySelector('[data-a="xt"][data-v="t"]').click(); }); await p10.waitForTimeout(900);
    const an1 = await ev(() => window.__an); await p10.waitForTimeout(2500); const an2 = await ev(() => window.__an);
    ok(an1 > 0 && an2 === an1, 'Series page: a tab tap plays the entrance once, nothing replays later (' + an1 + ', ' + an2 + ')');
    // announcement with a link button: [text](https://…) is a tap button, a plain https:// address stays a link, nothing else becomes HTML
    await q(`insert into cbt_private.series_posts (series_id, title, body) values ('11111111-1111-1111-1111-111111111111', 'Link news', $1)`, ['Join: [Telegram channel](https://t.me/abc?x=1&y=2) and https://example.com/plain [bad](javascript:alert(1)) <b>x</b>']);
    await ev(() => { const r = document.getElementById('v3host').shadowRoot; (r.querySelector('[data-a="annOpen"]') || r.querySelector('[data-a="xt"][data-v="a"]')).click();   /* v104: announcements open from the bell on the series page */ }); await p10.waitForTimeout(1800);
    const lk = await ev(() => { const r = document.getElementById('v3host').shadowRoot; return [...r.querySelectorAll('.ann3 a')].map(a => [a.className, a.textContent.trim(), a.getAttribute('href')]).concat([[r.querySelectorAll('.ann3 p b').length]]); });
    ok(lk[0][0] === 'ab' && lk[0][1] === 'Telegram channel' && lk[0][2] === 'https://t.me/abc?x=1&y=2' && lk[1][0] === '' && lk[1][2] === 'https://example.com/plain' && !lk.some(x => /javascript/.test(x[2] || '')) && lk[lk.length - 1][0] === 0, 'Announcements: [text](https://…) is a link button, a plain address stays a link, javascript: and HTML stay text (' + JSON.stringify(lk) + ')');
    ok(!e10.length, 'no page errors (folders, re-attempt) ' + e10.join(' | ')); await c10.close(); }
  // Doubts (v87): ask on a question of a result, see it in My Doubts, the teacher's answer; without the SQL the page says so
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  await q(`delete from cbt_private.doubts`);
  for (const off of [false, true]) {
    const c12 = await br.newContext({ viewport: { width: 390, height: 844 } }); const p12 = await c12.newPage(); const e12 = [];
    p12.on('pageerror', e => e12.push(e.message));
    await p12.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p12.route(SUPA + '/rest/v1/rpc/**', async r => { if (off && /rpc\/cbt_doubt/.test(r.request().url())) return r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function' }) }); return rpcRoute(r); });
    await p12.goto(BASE + 'index.html'); await codeScreen(p12); await p12.fill('#ph', '9000000002'); await p12.fill('#cd', 'BBBB2222'); await p12.click('#lbtn'); await p12.waitForTimeout(3500);
    const ck12 = sel => p12.evaluate(x => { const e = document.getElementById('v3host').shadowRoot.querySelector(x); if (e) e.click(); return !!e; }, sel);
    const tx12 = sel => p12.evaluate(x => { const e = document.getElementById('v3host').shadowRoot.querySelector(x); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, sel);
    await ck12('[data-ob="skip"]'); await p12.waitForTimeout(2600); await ck12('#sheet.open [data-a="close"]'); await p12.waitForTimeout(900);
    const tiles = await p12.evaluate(() => [...document.getElementById('v3host').shadowRoot.querySelectorAll('#qkBox .qk-t')].map(x => x.textContent.trim()));
    ok(tiles.join('|') === 'Resources|All Tests|My Doubts|Results', 'Home: My Doubts is the third shortcut tile, Results the fourth (' + tiles.join('|') + ')');
    await ck12('#qkBox [data-k="doubts"]'); await p12.waitForTimeout(1500);
    if (off) {
      ok(/being set up/.test(await tx12('#scrB') || ''), 'Doubts: without the SQL the page says doubts are being set up');
      ok(!e12.length, 'no page errors (doubts, no SQL) ' + e12.join(' | ')); await c12.close(); continue;
    }
    ok(/Doubts will be visible here/.test(await tx12('#scrB') || ''), 'My Doubts: an empty state before any doubt');
    await ck12('#scrBack'); await p12.waitForTimeout(700);
    await q(`insert into cbt_private.results (student_id, test_id, test_title, score, max_score, correct, wrong, skipped, used_seconds, answers)
             select id, 'aaaaaaaa-0000-0000-0000-000000000004', 'Open mock', 4, 8, 1, 0, 1, 60, '{}' from cbt_private.students s where mobile = '9000000002'
              and not exists (select 1 from cbt_private.results r where r.student_id = s.id and r.test_id = 'aaaaaaaa-0000-0000-0000-000000000004')`);
    const rid = (await q(`select r.id from cbt_private.results r join cbt_private.students s on s.id = r.student_id where s.mobile = '9000000002' and r.test_id = 'aaaaaaaa-0000-0000-0000-000000000004' limit 1`))[0].id;
    await p12.evaluate(id => { const r = document.getElementById('v3host').shadowRoot, b = document.createElement('button'); b.dataset.a = 'review'; b.dataset.r = id; b.id = 'zzrev'; r.querySelector('#main').appendChild(b); b.click(); }, rid); await p12.waitForTimeout(2500);
    await p12.evaluate(() => { const b = document.getElementById('v3host').shadowRoot.querySelector('[data-a="rsTab"][data-v="sol"]'); if (b) b.click(); }); await p12.waitForTimeout(900);
    ok(await ck12('[data-a="dbtAsk"]'), 'Result: every question has an Ask doubt button'); await p12.waitForTimeout(600);
    await ck12('#dbtGo'); await p12.waitForTimeout(400);
    ok((await q(`select count(*)::int n from cbt_private.doubts`))[0].n === 0, 'Ask doubt: an empty doubt is not sent');
    await p12.evaluate(() => { const t = document.getElementById('v3host').shadowRoot.querySelector('#dbtTx'); t.value = 'Why is option D right? <b>bold</b> I did not get step 2'; });
    await ck12('#dbtGo'); await p12.waitForTimeout(1500);
    const dr = (await q(`select body, subject, qtext, status from cbt_private.doubts`))[0];
    ok(dr && dr.status === 'open' && dr.body === 'Why is option D right? bbold/b I did not get step 2' && dr.qtext === 'OQ', 'Ask doubt: sent to the teacher, markup characters removed (' + JSON.stringify(dr) + ')');
    // v114: Report this question (next to Ask doubt), with a reason and a note
    if ((await q(`select to_regprocedure('public.cbt_q_report(text,text,text,text,integer,text,text)') is not null as y`))[0].y) {
      ok(await ck12('[data-a="qrRep"]'), 'Result: every question has a Report button'); await p12.waitForTimeout(600);
      await p12.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; r.querySelector('input[name="qrr"][value="answer"]').click(); r.querySelector('#qrrn').value = 'Right answer is C'; });
      await ck12('[data-a="qrRepGo"]'); await p12.waitForTimeout(1500);
      const rr = (await q(`select kind, reason, body, status from cbt_private.doubts where kind = 'report'`))[0];
      ok(rr && rr.reason === 'answer' && rr.body === 'Right answer is C' && rr.status === 'open', 'Report: sent with the reason and the note (' + JSON.stringify(rr) + ')');
      await q(`delete from cbt_private.doubts where kind = 'report'`);
    }
    await ck12('#scrBack'); await p12.waitForTimeout(700);
    await ck12('#qkBox [data-k="doubts"]'); await p12.waitForTimeout(1800);
    const w1 = await p12.evaluate(() => { const b = document.getElementById('v3host').shadowRoot.querySelector('#scrB'); return [b.querySelectorAll('.dbc').length, (b.querySelector('.dbc .st') || {}).textContent, b.querySelectorAll('.dbc-b b').length, (b.querySelector('.dbc-w') || {}).textContent]; });
    ok(w1[0] === 1 && /Waiting/.test(w1[1]) && w1[2] === 0 && /Waiting for a teacher/.test(w1[3] || ''), 'My Doubts: the doubt is listed as waiting (' + JSON.stringify(w1) + ')');
    await q(`update cbt_private.doubts set status = 'answered', answered_at = now(), answer = 'Use energy <script>window.__x=1</script> conservation. Notes: [Open notes](https://drive.google.com/file/d/abc/view)'`);
    await ck12('#scrBack'); await p12.waitForTimeout(500); await ck12('#qkBox [data-k="doubts"]'); await p12.waitForTimeout(1800);
    const w2 = await p12.evaluate(() => { const r = document.getElementById('v3host').shadowRoot, b = r.querySelector('#scrB'); return [(b.querySelector('.dbc .st') || {}).textContent, (b.querySelector('.dbc-a p') || {}).textContent, b.querySelectorAll('.dbc-a a.ab').length, b.querySelectorAll('script').length, !!window.__x]; });
    ok(/Answered/.test(w2[0]) && /energy <script>/.test(w2[1]) && w2[2] === 1 && w2[3] === 0 && !w2[4], 'My Doubts: the answer is shown, a link button works, HTML stays text (' + JSON.stringify(w2) + ')');
    ok(!e12.length, 'no page errors (doubts) ' + e12.join(' | ')); await c12.close();
  }
  // the doubts block made a result and doubts for student 2 (a result changes which series Home shows): take them away again
  await q(`delete from cbt_private.doubts`);
  await q(`delete from cbt_private.results where student_id = (select id from cbt_private.students where mobile = '9000000002') and test_id = 'aaaaaaaa-0000-0000-0000-000000000004' and used_seconds = 60 and score = 4 and max_score = 8`);
  // the phone's Back button closes an open sheet or the menu first, never the page behind it
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  { const c5 = await br.newContext({ viewport: { width: 390, height: 844 } }); const p5 = await c5.newPage(); const e5 = []; p5.on('pageerror', e => e5.push(e.message));
    await p5.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p5.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p5.goto(BASE + 'index.html'); await codeScreen(p5); await p5.fill('#ph', '9000000002'); await p5.fill('#cd', 'BBBB2222'); await p5.click('#lbtn'); await p5.waitForTimeout(3500);
    const ck = sel => p5.evaluate(x => { const e = document.getElementById('v3host').shadowRoot.querySelector(x); if (e) e.click(); return !!e; }, sel);
    const st = () => p5.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; return { hash: location.hash, layer: !!r.querySelector('#sheet.open,#drawer.open'), scr: r.querySelector('#scr').classList.contains('open'), t: r.querySelector('#scrT').textContent }; });
    await ck('[data-ob="skip"]'); await p5.waitForTimeout(2600); await ck('#sheet.open [data-a="close"]'); await p5.waitForTimeout(800);
    await p5.evaluate(() => { location.hash = '#/x/tools'; }); await p5.waitForTimeout(1200);
    await ck('#mnu'); await p5.waitForTimeout(500); await ck('[data-k="contact"]'); await p5.waitForTimeout(800);
    let s5 = await st(); ok(s5.layer, 'Back test: the help sheet is open');
    await p5.goBack(); await p5.waitForTimeout(800); s5 = await st(); ok(!s5.layer && s5.hash === '#/x/tools', 'Back closes the sheet and stays on the page (' + JSON.stringify(s5) + ')');
    await ck('#mnu'); await p5.waitForTimeout(500); await ck('[data-k="tracker"]'); await p5.waitForTimeout(1200); await ck('[data-a="trMenu"]'); await p5.waitForTimeout(800);
    await p5.goBack(); await p5.waitForTimeout(800); s5 = await st(); ok(!s5.layer && s5.scr && /tracker/i.test(s5.t), 'Back closes a sheet over a page, the page stays (' + JSON.stringify(s5) + ')');
    await p5.goBack(); await p5.waitForTimeout(800); s5 = await st(); ok(!s5.scr && s5.hash === '#/x/tools', 'a second Back closes the page');
    await p5.evaluate(() => { location.hash = '#/x/lib'; }); await p5.waitForTimeout(1200);
    await ck('#mnu'); await p5.waitForTimeout(500); await ck('[data-k="qb"]'); await p5.waitForTimeout(1500);
    await p5.goBack(); await p5.waitForTimeout(900); s5 = await st(); ok(!s5.scr && s5.hash === '#/x/lib', 'a page opened from the menu: Back returns to where the menu was opened (' + s5.hash + ')');
    ok(!e5.length, 'no page errors (Back button) ' + e5.join(' | ')); await c5.close(); }
  // Home shortcut tiles (v89: Resources, All Tests) and the Upgrade plan pill. Plain student first (no plans set), then with an upgrade set by the admin (v64)
  const PSER = '11111111-1111-1111-1111-111111111111', ITEM = 'cccccccc-0000-0000-0000-0000000000f1';
  await q(`delete from cbt_private.series_meta where series_id = $1`, [PSER]); await q(`delete from public.cbt_store_items where id = $1`, [ITEM]);
  const cfgs = [{ n: 'light', w: 390, h: 844, mode: 'light' }, { n: 'dark', w: 390, h: 844, mode: 'dark' }, { n: '360', w: 360, h: 800, mode: 'light' }, { n: 'palette', w: 390, h: 844, mode: 'light', pal: 'I' }, { n: 'desktop', w: 1280, h: 800, mode: 'light' }, { n: 'plans', w: 390, h: 844, mode: 'light', plans: 1 }];
  for (const cfg of cfgs) {
    await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
    if (cfg.plans) {
      await q(`insert into public.cbt_store_items (id, title, price, series_id) values ($1, 'PAID Series Pro', 899, $2) on conflict (id) do nothing`, [ITEM, PSER]);
      await q(`insert into cbt_private.series_meta (series_id, upgrades) values ($1, $2::jsonb) on conflict (series_id) do update set upgrades = excluded.upgrades`, [PSER, JSON.stringify([{ item: ITEM, label: 'Pro' }])]);
    }
    const c6 = await br.newContext({ viewport: { width: cfg.w, height: cfg.h } }); await c6.addInitScript(x => { try { localStorage.setItem('cbt_v3_theme', JSON.stringify(x.pal ? { mode: x.mode, pal: { [x.mode]: x.pal } } : { mode: x.mode })); } catch (e) {} }, cfg);
    const p6 = await c6.newPage(); const e6 = []; p6.on('pageerror', e => e6.push(e.message));
    await p6.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p6.route(SUPA + '/rest/v1/rpc/**', r => /rpc\/cbt_plans(\?|$)/.test(r.request().url()) && (cfg.n === 'light' || cfg.plans) ? r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"not found"}' }) : rpcRoute(r));   // v90 not run → the pill works as before
    await p6.goto(BASE + 'index.html'); await codeScreen(p6); await p6.fill('#ph', '9000000002'); await p6.fill('#cd', 'BBBB2222'); await p6.click('#lbtn'); await p6.waitForTimeout(3500);
    const sr = fn => p6.evaluate(f => { const r = document.getElementById('v3host').shadowRoot; return (new Function('r', 'return (' + f + ')(r)'))(r); }, fn.toString());
    await sr(r => { const b = r.querySelector('[data-ob="skip"]'); if (b) b.click(); }); await p6.waitForTimeout(2600);
    await sr(r => { const b = r.querySelector('#sheet.open [data-a="close"]'); if (b) b.click(); }); await p6.waitForTimeout(1200);
    const g = await sr(r => { const b = r.querySelector('#qkBox'); if (!b) return null; const L = [...b.querySelectorAll('.qk-t')]; return { n: L.length, labels: L.map(x => x.textContent.trim()).join('|'), clip: L.filter(x => { const l = x.querySelector('.qk-l'); return l.scrollWidth > l.clientWidth + 1; }).length, over: document.documentElement.scrollWidth > innerWidth, right: Math.max(...L.map(x => x.getBoundingClientRect().right)), w: innerWidth, up: (r.querySelector('.pillbtn.upg') || {}).textContent, zone: !!r.querySelector('.zgrid') }; });
    ok(g && g.n === 4 && g.labels === 'Resources|All Tests|My Doubts|Results' && !g.clip && !g.over && g.right <= g.w && g.up === 'Upgrade plan' && g.zone, `${cfg.n}: Home has the Resources, All Tests, My Doubts and Results tiles in one row, the Upgrade plan pill, and My study zone is still there ` + JSON.stringify(g));
    await p6.screenshot({ path: path.join(__dirname, 'shots', `student_home_${cfg.n}.png`) });
    if (cfg.n === 'light' || cfg.n === 'dark') {
      await sr(r => r.querySelector('[data-k="res"]').click()); await p6.waitForTimeout(1200);
      ok((await sr(r => { const b = r.querySelector('.utabs .on'); return b ? b.textContent.trim() : null; })) === 'Resources', `${cfg.n}: the Resources tile opens the series on its Resources tab`);
      await p6.goBack(); await p6.waitForTimeout(900);
      await sr(r => r.querySelector('[data-k="tests"]').click()); await p6.waitForTimeout(1200);
      ok((await sr(r => { const b = r.querySelector('.utabs .on'); return b ? b.textContent.trim() : null; })) === 'Tests', `${cfg.n}: the All Tests tile opens the Tests tab`);
      await p6.goBack(); await p6.waitForTimeout(900);
      // v100: the Results tile opens one page with its segments side by side (chips + swipe), not a long list
      await sr(r => r.querySelector('[data-k="results"]').click()); await p6.waitForTimeout(1500);
      const rh0 = await sr(r => { const p = r.querySelector('#scrB .rh-pg'); return { t: r.querySelector('#scrT').textContent, tabs: [...r.querySelectorAll('#scrB .rh-tabs button')].map(b => b.textContent.trim().replace(/\d+$/, '').trim()).join('|'), panes: p ? p.children.length : 0, w: p ? p.scrollWidth > p.clientWidth * 4 : false, over: document.documentElement.scrollWidth > innerWidth }; });
      ok(rh0.t === 'Results' && rh0.tabs === 'Waiting|History|Leaderboard|Analysis|Mistakes' && rh0.panes === 5 && rh0.w && !rh0.over, `${cfg.n}: Results page: five segments side by side ` + JSON.stringify(rh0));
      await sr(r => r.querySelector('#scrB .rh-tabs [data-i="2"]').click()); await p6.waitForTimeout(1300);
      const rh1 = await sr(r => { const p = r.querySelector('#scrB .rh-pg'); return { i: Math.round(p.scrollLeft / p.clientWidth), on: r.querySelector('#scrB .rh-tabs .on').textContent.trim() }; });
      ok(rh1.i === 2 && /Leaderboard/.test(rh1.on), `${cfg.n}: Results: the Leaderboard chip slides to its segment ` + JSON.stringify(rh1));
      await p6.screenshot({ path: path.join(__dirname, 'shots', `student_results_${cfg.n}.png`) });
      await p6.goBack(); await p6.waitForTimeout(900);
    }
    if (cfg.n === 'light') {
      await sr(r => r.querySelector('.pillbtn.upg').click()); await p6.waitForTimeout(1500);
      const hh = await p6.evaluate(() => location.hash); ok(hh === '#/x/test', `Upgrade plan without the plans SQL and with no series plans goes to the store (${hh})`);
    }
    if (cfg.plans) {
      await sr(r => r.querySelector('.pillbtn.upg').click()); await p6.waitForTimeout(1800);
      const on = await sr(r => { const b = r.querySelector('.utabs .on'); return b ? b.textContent.trim() : null; });
      ok(on === 'Description', `Upgrade plan without the plans SQL and with a series upgrade opens the series Description (${on})`);
    }
    ok(!e6.length, `no page errors (home ${cfg.n}) ` + e6.join(' | ')); await c6.close();
  }
  await q(`delete from cbt_private.series_meta where series_id = $1`, [PSER]); await q(`delete from public.cbt_store_items where id = $1`, [ITEM]);
  // Question of the Day stories (v90): one circle per subject on Home, one question at a time, answer + explanation after answering
  const QI = ['d1d1d1d1-0000-0000-0000-000000000001', 'd1d1d1d1-0000-0000-0000-000000000002', 'd1d1d1d1-0000-0000-0000-000000000003'];
  const qdClean = async () => { await q(`delete from cbt_private.qotd where qid = any($1::uuid[])`, [QI]); await q(`delete from cbt_private.qbank where id = any($1::uuid[])`, [QI]); };
  await qdClean();
  const qdOpen = async (cfg, tweak) => {
    await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
    const c = await br.newContext({ viewport: { width: cfg.w, height: cfg.h } }); await c.addInitScript(x => { try { localStorage.setItem('cbt_v3_theme', JSON.stringify({ mode: x.mode })); } catch (e) {} }, cfg);
    const pg = await c.newPage(); const er = []; pg.on('pageerror', e => er.push(e.message));
    await pg.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await pg.route(SUPA + '/rest/v1/rpc/**', rpcRoute); if (tweak) await tweak(pg);
    await pg.goto(BASE + 'index.html'); await codeScreen(pg); await pg.fill('#ph', '9000000002'); await pg.fill('#cd', 'BBBB2222'); await pg.click('#lbtn'); await pg.waitForTimeout(3500);
    const sr = fn => pg.evaluate(f => { const r = document.getElementById('v3host').shadowRoot; return (new Function('r', 'return (' + f + ')(r)'))(r); }, fn.toString());
    await sr(r => { const b = r.querySelector('[data-ob="skip"]'); if (b) b.click(); }); await pg.waitForTimeout(2600);
    await sr(r => { const b = r.querySelector('#sheet.open [data-a="close"]'); if (b) b.click(); }); await pg.waitForTimeout(1500);
    return { c, pg, er, sr };
  };
  { // the stories loader must not call the server in a loop: one call per 20 minutes, whatever the reply
    for (const [nm, fulfil] of [['404', { status: 404, contentType: 'application/json', body: '{"message":"not found"}' }], ['ok:false', { status: 200, contentType: 'application/json', body: '{"ok":false,"error":"x"}' }],
      ['yesterday', { status: 200, contentType: 'application/json', body: '{"ok":true,"day":"2020-01-01","items":[{"id":"d3d3d3d3-0000-0000-0000-000000000001","s":"phy","c":"","l":"easy","q":"old day","options":["a","b","c","d"],"done":false}]}' }]]) {
      let calls = 0;
      const t = await qdOpen({ w: 390, h: 844, mode: 'light' }, pg => pg.route(SUPA + '/rest/v1/rpc/cbt_qotd_today', r => { calls++; return r.fulfill(fulfil); }));
      await t.pg.waitForTimeout(5000);
      await t.pg.evaluate(() => { location.hash = '#/x/test'; }); await t.pg.waitForTimeout(1500); await t.pg.evaluate(() => { location.hash = '#/'; }); await t.pg.waitForTimeout(2500);
      ok(calls === 1 && !t.er.length, `stories loader: one server call only, also after leaving Home and coming back (${nm}: ${calls} call${calls === 1 ? '' : 's'}) ` + t.er.join('|')); await t.c.close();
    }
  }
  { // not installed (the function is missing) and nothing set for today: no row, no errors
    let t = await qdOpen({ w: 390, h: 844, mode: 'light' }, pg => pg.route(SUPA + '/rest/v1/rpc/cbt_qotd_today', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"not found"}' })));
    ok(!(await t.sr(r => !!r.querySelector('#qdBox'))) && !t.er.length && (await t.sr(r => !!r.querySelector('#serBox') && !!r.querySelector('#qkBox') && !r.querySelector('.net3') && !!r.querySelector('.zgrid'))), 'stories: SQL not installed → no row, no errors, and Home (band, tiles, study zone) is intact ' + t.er.join('|')); await t.c.close();
    t = await qdOpen({ w: 390, h: 844, mode: 'light' });
    ok(!(await t.sr(r => !!r.querySelector('#qdBox'))) && !t.er.length, 'stories: nothing set for today → no row ' + t.er.join('|'));
    ok(await t.sr(r => !!r.querySelector('#serBox #hbTop .hb-sc[data-k="xp"]') && !r.querySelector('#hbTop .hb-tg')), 'top card: without questions of the day the small numbers still show, with no fold button'); await t.c.close();
  }
  await q(`insert into cbt_private.qbank (id, subject, q, options, answer, explanation) values
    ($1, 'phy', 'QD-P1 <img src=x onerror=window.__xss=1>', '["a1","b1","c1","d1"]', 1, 'KEY-P1'), ($2, 'phy', 'QD-P2', '["a2","b2","c2","d2"]', 2, 'KEY-P2'), ($3, 'bio', 'QD-B1', '["a3","b3","c3","d3"]', 0, 'KEY-B1')`, QI);
  await q(`insert into cbt_private.qotd (qid, show_on, sort) values ($1, cbt_private.qotd_day(), 1), ($2, cbt_private.qotd_day(), 2), ($3, cbt_private.qotd_day(), 3)`, QI);
  for (const cfg of [{ n: 'light', w: 390, h: 844, mode: 'light', flow: 1 }, { n: 'dark', w: 390, h: 844, mode: 'dark' }, { n: '360', w: 360, h: 800, mode: 'light' }, { n: 'desktop', w: 1280, h: 800, mode: 'light' }]) {
    await q(`delete from cbt_private.qotd_ans`);
    const t = await qdOpen(cfg);
    const row = await t.sr(r => { const b = r.querySelector('#qdBox'); if (!b) return null; const C = [...b.querySelectorAll('.qd-c')]; return { labels: C.map(x => x.querySelector('.qd-l').textContent + ' ' + x.querySelector('small').textContent).join('|'), head: /\bdone\b/.test(b.querySelector('.hb-h').textContent) ? 'has done text' : '', dot: !!b.querySelector('.hb-tg.new'), over: document.documentElement.scrollWidth > innerWidth, above: !!(b.compareDocumentPosition(r.querySelector('#qkBox')) & 4) }; });
    ok(row && row.labels === 'Physics 0/2|Biology 0/1' && row.head === '' && row.dot && !row.over && row.above, `${cfg.n}: Home shows a circle per subject with its count, above the shortcut tiles ` + JSON.stringify(row));
    { // v93: the questions sit in the top card behind a small button; both labels look the same; the choice is remembered
      const st0 = await t.sr(r => { const k = [...r.querySelectorAll('#serBox .hb-k')].map(e => { const c = getComputedStyle(e); return [e.textContent, c.fontSize, c.fontWeight, c.color, c.letterSpacing].join('|'); }); const s = r.querySelector('#hbS'); return { k, open: s.classList.contains('on'), h: Math.round(s.getBoundingClientRect().height), inBand: !!r.querySelector('#serBox #qdBox'), meta: !!r.querySelector('#serBox .band-meta'), ser: getComputedStyle(r.querySelector('#serBox')).borderRadius }; });
      ok(st0.k.length === 2 && st0.k[0].split('|').slice(1).join() === st0.k[1].split('|').slice(1).join() && /QUESTIONS OF THE DAY/.test(st0.k[0]) && !st0.open && st0.h === 0 && st0.inBand && !st0.meta, `${cfg.n}: the questions are in the top card, closed, and both labels share one style ` + JSON.stringify(st0));
      await t.sr(r => r.querySelector('#qdBox .hb-tg').click()); await t.pg.waitForTimeout(900);
      const st1 = await t.sr(r => { const s = r.querySelector('#hbS'), b = r.querySelector('#qdBox .hb-tg'); return { open: s.classList.contains('on'), h: Math.round(s.getBoundingClientRect().height), ex: b.getAttribute('aria-expanded'), op: getComputedStyle(r.querySelector('#hbS .qd-c')).opacity }; });
      ok(st1.open && st1.h > 60 && st1.ex === 'true' && st1.op === '1', `${cfg.n}: the small button opens the circles inside the card ` + JSON.stringify(st1));
      // v105: folded = small numbers instead of the title; open = the title; the picture behind keeps its size
      const vis = r => { const k = r.querySelector('#qdBox .hb-k'), st = r.querySelector('#qdBox .hb-st'), b = r.querySelector('#serBox'), cs = getComputedStyle(b), sv = r.querySelector('#serBox .hb-bg');
        return { k: getComputedStyle(k).opacity, st: getComputedStyle(st).opacity, chips: [...st.querySelectorAll('.hb-sc')].map(x => x.dataset.k).join(','), bs: cs.backgroundSize, svh: sv ? Math.round(sv.getBoundingClientRect().height) : 0, bh: Math.round(b.getBoundingClientRect().height) }; };
      const o1 = await t.sr(vis); await t.sr(r => r.querySelector('#qdBox .hb-tg').click()); await t.pg.waitForTimeout(900); const c1 = await t.sr(vis);
      ok(o1.k === '1' && o1.st === '0' && c1.k === '0' && c1.st === '1' && /^xp,streak,prac/.test(c1.chips) && c1.bs === o1.bs && c1.svh === o1.svh && o1.bh > c1.bh + 40, `${cfg.n}: folded shows XP / streak / practised in place of the title, open shows the title; the picture keeps its size ` + JSON.stringify([c1, o1]));
      await t.sr(r => r.querySelector('#qdBox .hb-tg').click()); await t.pg.waitForTimeout(900);
      if (cfg.flow) {
        await t.pg.reload(); await t.pg.waitForTimeout(3500);
        ok(await t.sr(r => r.querySelector('#hbS').classList.contains('on')), 'stories: the open card is remembered after a reload');
        await t.sr(r => r.querySelector('#qdBox .hb-tg').click()); await t.pg.waitForTimeout(900);
        ok(await t.sr(r => { const s = r.querySelector('#hbS'); return !s.classList.contains('on') && Math.round(s.getBoundingClientRect().height) === 0 && r.querySelector('#qdBox .hb-tg').getAttribute('aria-expanded') === 'false'; }), 'stories: a second tap closes it again');
        await t.sr(r => r.querySelector('#qdBox .hb-tg').click()); await t.pg.waitForTimeout(900);
      }
    }
    await t.pg.screenshot({ path: path.join(__dirname, 'shots', `student_qd_${cfg.n}.png`) });
    if (cfg.flow) {
      await t.sr(r => r.querySelector('[data-s="phy"]').click()); await t.pg.waitForTimeout(1200);
      const v1 = await t.sr(r => ({ q: r.querySelector('.qc3-q').textContent, n: r.querySelectorAll('.opt3').length, ex: !!r.querySelector('.exp3'), xss: !!r.querySelector('.qc3-q img'), hdr: r.querySelector('.pr-top').textContent.replace(/\s+/g, ' '), flag: window.__xss === 1 }));
      ok(/QD-P1 <img src=x/.test(v1.q) && v1.n === 4 && !v1.ex && !v1.xss && !v1.flag && /Question 1 of 2/.test(v1.hdr), 'stories: the first question opens as text (HTML is not run), 4 options, no explanation yet ' + JSON.stringify(v1));
      await t.sr(r => r.querySelector('.opt3[data-j="1"]').click()); await t.pg.waitForTimeout(1200);
      const a1 = await t.sr(r => ({ res: (r.querySelector('.qc3-r') || {}).textContent, ex: (r.querySelector('.exp3') || {}).textContent, c: r.querySelector('.opt3.c .k').textContent, next: r.querySelector('[data-a="qdNext"]').textContent.trim() }));
      ok(/Correct/.test(a1.res) && /KEY-P1/.test(a1.ex) && a1.c === 'B' && a1.next === 'Next', 'stories: a right answer says so and shows the explanation ' + JSON.stringify(a1));
      await t.pg.screenshot({ path: path.join(__dirname, 'shots', 'student_qd_question.png') });
      await t.sr(r => r.querySelector('[data-a="qdNext"]').click()); await t.pg.waitForTimeout(500);
      await t.sr(r => r.querySelector('.opt3[data-j="0"]').click()); await t.pg.waitForTimeout(1200);
      const a2 = await t.sr(r => ({ res: (r.querySelector('.qc3-r') || {}).textContent, c: r.querySelector('.opt3.c .k').textContent, w: r.querySelector('.opt3.w .k').textContent, next: r.querySelector('[data-a="qdNext"]').textContent.trim() }));
      ok(/Not quite/.test(a2.res) && a2.c === 'C' && a2.w === 'A' && a2.next === 'Finish', 'stories: a wrong answer shows the right one ' + JSON.stringify(a2));
      await t.sr(r => r.querySelector('[data-a="qdNext"]').click()); await t.pg.waitForTimeout(500);
      const sm = await t.sr(r => (r.querySelector('.pr-end') || {}).textContent);
      ok(/2\s*of\s*2\s*answered/.test(sm.replace(/\s+/g, ' ')) && /1\s*right/.test(sm.replace(/\s+/g, ' ')), 'stories: the summary says 2 of 2 answered, 1 right ' + (sm || '').replace(/\s+/g, ' ').slice(0, 90));
      await t.pg.screenshot({ path: path.join(__dirname, 'shots', 'student_qd_summary.png') });
      await t.sr(r => r.querySelector('[data-a="back"]').click()); await t.pg.waitForTimeout(900);
      const row2 = await t.sr(r => { const c = r.querySelector('[data-s="phy"]'); return { seen: c.classList.contains('seen'), n: c.querySelector('small').textContent, dot: !!r.querySelector('#qdBox .hb-tg.new'), line: !!r.querySelector('#qdBox .hb-ln') }; });
      ok(row2.seen && row2.n === '2/2' && row2.dot && !row2.line, 'stories: back on Home the Physics circle is grey with 2/2 ' + JSON.stringify(row2));
      await t.pg.reload(); await t.pg.waitForTimeout(3500);
      const row3 = await t.sr(r => { const c = r.querySelector('[data-s="phy"]'); return c ? c.querySelector('small').textContent : null; });
      ok(row3 === '2/2', 'stories: the answers are kept on the server (after a reload) ' + row3);
      await t.sr(r => r.querySelector('[data-s="phy"]').click()); await t.pg.waitForTimeout(1000);
      ok(await t.sr(r => !!r.querySelector('.exp3') && /Question 1 of 2/.test(r.querySelector('.pr-top').textContent.replace(/\s+/g, ' '))), 'stories: opening a finished subject shows its first question with the answer');
    }
    ok(!t.er.length, `no page errors (stories ${cfg.n}) ` + t.er.join(' | ')); await t.c.close();
  }
  await qdClean();
  // v90: plans — the Upgrade pill opens Basic / Pro / Ultra, the order summary adds an add-on, a donation and a coupon; Proceed only offers Notify me
  await q(`update cbt_private.plans set price = 999, mrp = 2499 where key = 'pro'`); await q(`update cbt_private.plans set price = 1999, mrp = 4999 where key = 'ultra'`);
  await q(`delete from cbt_private.plan_addons`); await q(`delete from cbt_private.plan_notify`);
  await q(`insert into cbt_private.plan_addons (kind, title, body, price, mrp, sort) values ('notes', 'Notes <b>x</b>', 'All chapters', 499, 999, 1)`);
  await q(`insert into cbt_private.plan_coupons (code, kind, value, plans) values ('PRO20', 'pct', 20, '{pro,ultra}') on conflict (code) do nothing`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  { const c13 = await br.newContext({ viewport: { width: 360, height: 800 } }); const p13 = await c13.newPage(); const e13 = [];
    p13.on('pageerror', e => e13.push(e.message));
    await p13.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p13.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p13.goto(BASE + 'index.html'); await codeScreen(p13); await p13.fill('#ph', '9000000002'); await p13.fill('#cd', 'BBBB2222'); await p13.click('#lbtn'); await p13.waitForTimeout(3500);
    const sr = fn => p13.evaluate(f => { const r = document.getElementById('v3host').shadowRoot; return (new Function('r', 'return (' + f + ')(r)'))(r); }, fn.toString());
    await sr(r => { const b = r.querySelector('[data-ob="skip"]'); if (b) b.click(); }); await p13.waitForTimeout(2600);
    await sr(r => { const b = r.querySelector('#sheet.open [data-a="close"]'); if (b) b.click(); }); await p13.waitForTimeout(1200);
    await sr(r => r.querySelector('.pillbtn.upg').click()); await p13.waitForTimeout(1800);
    const u1 = await sr(r => ({ t: r.querySelector('#scrT').textContent, cards: [...r.querySelectorAll('.pl-card')].map(c => c.textContent.replace(/\s+/g, ' ').trim()), rows: r.querySelectorAll('.pl-tab .pl-row:not(.pl-hd)').length, sel: (r.querySelector('.pl-card.on b') || {}).textContent, over: document.documentElement.scrollWidth > innerWidth }));
    ok(u1.t === 'Upgrade' && u1.rows === 13 && u1.sel === 'Pro' && /Basic\s*Current plan/.test(u1.cards[0]) && /₹999/.test(u1.cards[1]) && !u1.over, 'Plans: the pill opens Upgrade with Basic as the current plan, Pro chosen, the 13-row compare list ' + JSON.stringify(u1));
    await sr(r => r.querySelector('[data-a="plGo"]').click()); await p13.waitForTimeout(1200);
    await sr(r => r.querySelector('[data-a="plAdd"]').click()); await p13.waitForTimeout(400);
    await sr(r => r.querySelector('[data-a="plDon"][data-v="25"]').click()); await p13.waitForTimeout(400);
    await sr(r => { r.querySelector('#plCp').value = 'pro20'; r.querySelector('[data-a="plCp"]').click(); }); await p13.waitForTimeout(1500);
    const o1 = await sr(r => ({ t: r.querySelector('#scrT').textContent, tot: r.querySelector('.ord-sum .tot').textContent.replace(/\s+/g, ' '), add: (r.querySelector('.ord-a b') || {}).textContent, html: r.querySelectorAll('.ord-a b b').length, cp: (r.querySelector('.ord-cpok') || {}).textContent }));
    ok(o1.t === 'Order summary' && /₹1,323/.test(o1.tot) && o1.add === 'Notes <b>x</b>' && o1.html === 0 && /PRO20/.test(o1.cp || ''), 'Plans: order summary — 999 + 499 − 20% coupon on the plan + ₹25 = ₹1,323; the add-on name is text ' + JSON.stringify(o1));
    await sr(r => r.querySelector('[data-a="plBuy"]').click()); await p13.waitForTimeout(900);
    ok(await sr(r => /Payments are coming soon/.test(r.querySelector('#sheet.open').textContent)), 'Plans: Proceed to buy says payments are coming soon (nothing is charged)');
    await sr(r => r.querySelector('[data-a="plNotify"]').click()); await p13.waitForTimeout(1500);
    const nr = (await q(`select n.plan, n.donation, n.coupon, n.total, jsonb_array_length(n.addons) a from cbt_private.plan_notify n join cbt_private.students s on s.id = n.student_id where s.mobile = '9000000002'`))[0];
    ok(nr && nr.plan === 'pro' && nr.donation === 25 && nr.coupon === 'PRO20' && nr.total === 1323 && nr.a === 1, 'Plans: Notify me keeps the choice for the admin ' + JSON.stringify(nr));
    ok(!e13.length, 'no page errors (plans) ' + e13.join(' | ')); await c13.close(); }
  await q(`update cbt_private.plans set price = null, mrp = null`); await q(`delete from cbt_private.plan_addons`); await q(`delete from cbt_private.plan_notify`);
  // v91: plan access — the Library shows the plan and what is left; with the locks on the server refuses and the app shows one Upgrade sheet
  await q(`delete from cbt_private.plan_grants`); await q(`delete from cbt_private.plan_usage`); await q(`update cbt_private.plan_settings set enforce = false`);
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  for (const cfg of [{ n: 'v91' }, { n: 'old' }]) {
    const c14 = await br.newContext({ viewport: { width: 390, height: 844 } }); const p14 = await c14.newPage(); const e14 = [];
    p14.on('pageerror', e => e14.push(e.message));
    await p14.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p14.route(SUPA + '/rest/v1/rpc/**', r => cfg.n === 'old' && /rpc\/cbt_my_plan(\?|$)/.test(r.request().url()) ? r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"not found"}' }) : rpcRoute(r));
    await p14.goto(BASE + 'index.html'); await codeScreen(p14); await p14.fill('#ph', '9000000002'); await p14.fill('#cd', 'BBBB2222'); await p14.click('#lbtn'); await p14.waitForTimeout(3500);
    const sr = fn => p14.evaluate(f => { const r = document.getElementById('v3host').shadowRoot; return (new Function('r', 'return (' + f + ')(r)'))(r); }, fn.toString());
    await sr(r => { const b = r.querySelector('[data-ob="skip"]'); if (b) b.click(); }); await p14.waitForTimeout(2600);
    await sr(r => { const b = r.querySelector('#sheet.open [data-a="close"]'); if (b) b.click(); }); await p14.waitForTimeout(1000);
    const wide = [];
    for (const tb of ['home', 'test', 'tools', 'stats', 'lib']) { await p14.evaluate(h => { location.hash = h; }, tb === 'home' ? '#/' : tb === 'lib' ? '#/lib' : tb === 'stats' ? '#/me' : '#/x/' + tb); await p14.waitForTimeout(1500);
      wide.push(await sr(r => { const m = r.querySelector('#main'); return [getComputedStyle(m).display, Math.round(m.getBoundingClientRect().width), innerWidth, document.documentElement.scrollWidth > innerWidth + 1]; })); }
    ok(wide.every(w => w[0] !== 'inline-grid' && w[1] >= w[2] - 2 && !w[3]), `Library ${cfg.n}: all five tabs keep the full width ` + JSON.stringify(wide));
    await p14.waitForTimeout(1200);
    const L = () => sr(r => ({ plan: (r.querySelector('.lbr-p b') || {}).textContent || '', tags: r.querySelectorAll('.pm .lbr-tag').length, meters: [...r.querySelectorAll('.pm .lbr-m')].map(e => e.textContent.trim()), up: r.querySelectorAll('.pm [data-a="lbrUp"]').length, open: r.querySelectorAll('.pm [data-a="lmod"]').length, trk: !!r.querySelector('[data-h="#/trk"]'), dbt: !!r.querySelector('[data-h="#/doubts"]'), ultra: r.querySelectorAll('.lbr-u').length }));
    const l1 = await L();
    if (cfg.n === 'old') { ok(!l1.plan && !l1.tags && l1.open === 3 && l1.trk && l1.ultra === 3 && !e14.length, 'Library without the v91 SQL: no plan card, every tool opens as before ' + JSON.stringify(l1) + e14.join('|')); await c14.close(); continue; }
    ok(l1.plan === 'Basic' && l1.tags === 3 && l1.open === 3 && !l1.up && l1.meters.every(m => /Open to everyone/.test(m)) && l1.trk && l1.dbt && l1.ultra === 3, 'Library, locks off: Basic plan card, PRO tags, every tool still opens; tracker, doubts and the Ultra corner are there ' + JSON.stringify(l1));
    await q(`update cbt_private.plan_settings set enforce = true`);
    await p14.evaluate(() => { location.hash = '#/'; }); await p14.waitForTimeout(800); await p14.evaluate(() => { location.hash = '#/lib'; }); await p14.waitForTimeout(2500);
    const l2 = await L();
    ok(l2.up === 3 && !l2.open && l2.meters.every(m => /Comes with Pro/.test(m)), 'Library, locks on: the three Pro tools show Upgrade to Pro ' + JSON.stringify(l2));
    await p14.evaluate(() => rpc('cbt_qb_next', { p_f: {}, p_skip: [] })); await p14.waitForTimeout(900);
    const w = await sr(r => ({ sh: (r.querySelector('#sheet.open') || {}).textContent || '', toast: (r.querySelector('#toast.on') || {}).textContent || '' }));
    ok(/Question bank comes with Pro/.test(w.sh) && /See plans/.test(w.sh) && !w.toast, 'locks on: a refused question bank call opens one "comes with Pro" sheet, no error toast ' + JSON.stringify(w));
    await sr(r => r.querySelector('#sheet.open [data-a="lbrUp"]').click()); await p14.waitForTimeout(1500);
    ok(await sr(r => r.querySelector('#scrT').textContent === 'Upgrade' && (r.querySelector('.pl-card.on b') || {}).textContent === 'Pro'), 'See plans opens Upgrade with Pro chosen');
    await q(`insert into cbt_private.plan_grants (student_id, plan, ends_at) select id, 'pro', now() + interval '30 days' from cbt_private.students where mobile = '9000000002'`);
    await q(`insert into cbt_private.plan_usage select id, 'gen', to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM'), 1 from cbt_private.students where mobile = '9000000002'`);
    await p14.evaluate(() => { location.hash = '#/'; }); await p14.waitForTimeout(800); await p14.evaluate(() => { location.hash = '#/lib'; }); await p14.waitForTimeout(2500);
    const l3 = await L();
    ok(l3.plan === 'Pro' && l3.open === 3 && /3 of 4 tests left this month/.test(l3.meters[0]) && /Unlimited/.test(l3.meters[1]), 'Library, Pro given by the admin: 3 of 4 tests left this month, the question bank unlimited ' + JSON.stringify(l3));
    await p14.evaluate(() => { location.hash = '#/'; }); await p14.reload(); await p14.waitForTimeout(3500);   // fresh app: no Library visit
    await sr(r => { const b = r.querySelector('#sheet.open [data-a="close"]'); if (b) b.click(); }); await p14.waitForTimeout(800);
    await sr(r => r.querySelector('.pillbtn.upg').click()); await p14.waitForTimeout(1800);
    const u9 = await sr(r => ({ t: r.querySelector('#scrT').textContent, cards: [...r.querySelectorAll('.pl-card')].map(c => c.textContent.replace(/\s+/g, ' ').trim()) }));
    ok(u9.t === 'Upgrade' && /Pro\s*Current plan/.test(u9.cards[1] || '') && !/Current plan/.test(u9.cards[0] || ''), 'a student given Pro opens Upgrade from Home (no Library visit): Pro is the current plan ' + JSON.stringify(u9));
    ok(!e14.length, 'no page errors (plan access) ' + e14.join(' | ')); await c14.close();
  }
  await q(`delete from cbt_private.plan_grants`); await q(`delete from cbt_private.plan_usage`); await q(`update cbt_private.plan_settings set enforce = false`);
  // Theme page with real finger taps (a touch phone): every tap must land on its button and be saved
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  { const c3 = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); const p3 = await c3.newPage(); const e3 = []; p3.on('pageerror', e => e3.push(e.message));
    await p3.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p3.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p3.goto(BASE + 'index.html'); await codeScreen(p3); await p3.fill('#ph', '9000000002'); await p3.fill('#cd', 'BBBB2222'); await p3.click('#lbtn'); await p3.waitForTimeout(3500);
    await p3.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('[data-ob="skip"]'); if (x) x.click(); }); await p3.waitForTimeout(2600);
    await p3.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; const x = r.querySelector('#sheet.open [data-a="close"]'); if (x) x.click(); }); await p3.waitForTimeout(500);
    const v3 = sel => p3.locator('#v3host').locator(sel), tap = async sel => { try { await v3(sel).tap({ timeout: 4000 }); return true; } catch (e) { return false; } };
    const ths = () => p3.evaluate(() => { const h = document.getElementById('v3host'), s = JSON.parse(localStorage.getItem('cbt_v3_theme') || '{}'); return [s.mode, (s.pal || {}).light, h.dataset.mode + '/' + h.dataset.pal, [...h.shadowRoot.querySelectorAll('.pal.on')].map(b => b.dataset.v).join(',')]; });
    ok(await tap('#mnu'), 'menu opens by a tap'); await p3.waitForTimeout(700); ok(await tap('[data-k="theme"]'), 'Theme Settings opens by a tap'); await p3.waitForTimeout(1000);
    const cover = await p3.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; return [...r.querySelectorAll('.ck')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 60 || b.height > 60; }).length; });
    ok(cover === 0, 'no tick mark covers the page (' + cover + ' large ones)');
    ok(await tap('[data-a="thm"][data-v="dark"]'), 'Dark can be tapped'); await p3.waitForTimeout(600); let ts = await ths(); ok(ts[0] === 'dark' && /^dark\//.test(ts[2]), 'Dark is shown and saved: ' + ts.join(' '));
    ok(await tap('[data-a="thm"][data-v="light"]'), 'Light can be tapped'); await p3.waitForTimeout(600); ts = await ths(); ok(ts[0] === 'light' && /^light\//.test(ts[2]), 'Light is shown and saved: ' + ts.join(' '));
    ok(await tap('[data-a="thp"][data-v="C"]'), 'a theme card can be tapped'); await p3.waitForTimeout(600); ts = await ths(); ok(ts[1] === 'C' && ts[2] === 'light/C' && ts[3] === 'C', 'the tapped theme (and no other) is shown, ticked and saved: ' + ts.join(' '));
    ok(await tap('[data-a="thp"][data-v="I"]'), 'a new theme card can be tapped'); await p3.waitForTimeout(600); ts = await ths(); ok(ts[1] === 'I' && ts[2] === 'light/I' && ts[3] === 'I', 'new theme shown, ticked and saved: ' + ts.join(' '));
    // v102: the theme rows slide left-right, "See all" pages show everything, and the picture can be blurred (saved)
    const rows = await p3.evaluate(() => { const r = document.getElementById('v3host').shadowRoot, T = L => new Set([...L].map(e => Math.round(e.getBoundingClientRect().top))).size; return { pal: T(r.querySelectorAll('.palr .pal')), art: T(r.querySelectorAll('.artr .artc')), np: r.querySelectorAll('.palr .pal').length, over: document.documentElement.scrollWidth > innerWidth }; });
    ok(rows.pal === 1 && rows.art === 1 && rows.np === 9 && !rows.over, 'theme page: pictures and light themes are one left-right row each ' + JSON.stringify(rows));
    ok(await tap('[data-a="thArtAll"]'), 'See all pictures can be tapped'); await p3.waitForTimeout(900);
    const ag = await p3.evaluate(() => { const r = document.getElementById('v3host').shadowRoot; return [r.querySelector('#scrT').textContent, r.querySelectorAll('.artg .artc').length, r.querySelectorAll('[data-a="thb"]:disabled').length]; });
    ok(ag[0] === 'Picture themes' && ag[1] === 15 && ag[2] === 3, 'See all: every picture in a grid, blur off while the picture is Plain ' + JSON.stringify(ag));
    ok(await tap('.artg [data-v="sunset"]'), 'a new picture can be tapped'); await p3.waitForTimeout(700);
    ok(await tap('[data-a="thb"][data-v="2"]'), 'Strong blur can be tapped'); await p3.waitForTimeout(700);
    const bl = await p3.evaluate(() => { const h = document.getElementById('v3host'), s = JSON.parse(localStorage.getItem('cbt_v3_theme') || '{}'); return [s.art, s.blur, h.dataset.art, /stdDeviation%3D%2211%22|stdDeviation="11"/.test(h.style.getPropertyValue('--art'))]; });
    ok(bl[0] === 'sunset' && bl[1] === 2 && bl[2] === 'sunset' && bl[3], 'picture and Strong blur are used and saved ' + JSON.stringify(bl));
    await p3.goBack(); await p3.waitForTimeout(900);
    ok(await tap('[data-a="thPalAll"]'), 'See all themes can be tapped'); await p3.waitForTimeout(900);
    ok((await p3.evaluate(() => document.getElementById('v3host').shadowRoot.querySelectorAll('#scrB .pals:not(.palr) .pal').length)) === 9, 'See all themes: all 9 light themes');
    await p3.goBack(); await p3.waitForTimeout(900);
    ok(await tap('[data-a="thReset"]'), 'Reset can be tapped'); await p3.waitForTimeout(600); ts = await ths(); ok(ts[0] === 'system' && ts[1] === 'A' && !(await p3.evaluate(() => JSON.parse(localStorage.getItem('cbt_v3_theme') || '{}').blur)), 'Reset returns to the default (no blur): ' + ts.join(' '));
    ok(!e3.length, 'no page errors (theme page by touch) ' + e3.join(' | ')); await c3.close(); }
  // the old design never comes back: not for a student who once chose it, not when the network fails, not on an unknown address
  await q(`update cbt_private.students set fail_count=0, locked_until=0, devices='{}' where mobile = '9000000002'`);
  { const c2 = await br.newContext({ viewport: { width: 390, height: 844 } }); await c2.addInitScript(() => { try { localStorage.setItem('cbt_v3', 'false'); } catch (e) {} });
    const p2 = await c2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message)); let offline = false;
    await p2.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await p2.route(SUPA + '/rest/v1/rpc/**', r => offline && /cbt_catalog/.test(r.request().url() + (r.request().postData() || '')) ? r.abort() : rpcRoute(r));
    await p2.goto(BASE + 'index.html'); await codeScreen(p2); await p2.fill('#ph', '9000000002'); await p2.fill('#cd', 'BBBB2222'); await p2.click('#lbtn'); await p2.waitForTimeout(3500);
    const cls = () => p2.evaluate(() => [document.body.classList.contains('v3on'), document.body.classList.contains('v3old')]);
    let st = await cls(); ok(st[0] && !st[1], 'old choice cbt_v3=false is ignored: new design (' + st.join(',') + ')');
    await p2.evaluate(() => { location.hash = '#/zz-unknown'; }); await p2.waitForTimeout(1200);
    st = await cls(); ok(st[0] && !st[1] && /#\/$/.test(p2.url()), 'unknown address opens Home in the new design (' + st.join(',') + ' ' + p2.url().split('#')[1] + ')');
    offline = true; await p2.evaluate(() => { CAT = null; CATAT = 0; location.hash = '#/x/lib'; });
    await p2.waitForFunction(() => !!document.getElementById('v3host').shadowRoot.querySelector('.net3') || document.body.classList.contains('v3old'), null, { timeout: 30000 }).catch(() => {});
    st = await cls(); const net = await p2.evaluate(() => !!document.getElementById('v3host').shadowRoot.querySelector('.net3'));
    ok(st[0] && !st[1] && net, 'catalog fails to load: the new design says offline, no classic page (' + st.join(',') + ',' + net + ')');
    offline = false; await p2.evaluate(() => document.getElementById('v3host').shadowRoot.querySelector('[data-a="retryNet"]').click()); await p2.waitForTimeout(2500);
    ok(!(await p2.evaluate(() => !!document.getElementById('v3host').shadowRoot.querySelector('.net3'))), 'Try again loads the page once online');
    const gr = await p2.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--grad'));
    ok(!/#1c5fe0|#3b9bff|#0891b2|#4f46e5|#0ea5c6|#6366f1/i.test(gr), 'no classic blue left for the exam pop-ups: --grad ' + gr.trim());
    ok(!e2.length, 'no page errors (old design never back) ' + e2.join(' | ')); await c2.close(); }
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
