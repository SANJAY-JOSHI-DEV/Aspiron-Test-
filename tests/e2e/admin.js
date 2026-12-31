// Admin console: two-step sign-in set-up, sign-in with the code, recovery code, team page (1280 px and 390 px).
// The REAL pages in Chromium; every Supabase call is answered by the real SQL functions in the throw-away test
// database built by tests/db/build.sh. Prints PASS/FAIL per check and exits 1 on any failure.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8767, BASE = `http://127.0.0.1:${PORT}/`;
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
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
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

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"9.9.9.9","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions; delete from cbt_private.admin_users`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const code = async (sec, plus) => (await q(`select cbt_private.adm_totp($1, floor(extract(epoch from now())/30)::bigint + $2) c`, [sec, plus]))[0].c;
  const br = await chromium.launch();
  for (const vw of [{ width: 1280, height: 860 }, { width: 390, height: 844 }]) {
    await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
    const tag = vw.width + 'px';
    // v62: the sign-in needs the admin page key (the test page has no gate script, so the key is put in place here)
    await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
    const ctx = await br.newContext({ viewport: vw }); await ctx.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} }); const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push('PAGEERR ' + e.message + ' @ ' + (e.stack||'').split('\n').slice(1,3).join(' '))); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
    await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
    await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
    ok(true, tag + ' owner signs in with password (2FA off)');
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/settings'); await page.waitForSelector('#st-2fa [data-act=on]');
    await page.click('#st-2fa [data-act=on]'); await page.fill('#t1 [name=password]', 'wrong'); await page.click('.modal [data-act=next]'); await page.waitForTimeout(400);
    ok(/wrong/i.test(await page.textContent('.modal [data-err=password]')), tag + ' wrong password refused in set-up');
    await page.fill('#t1 [name=password]', 'OwnerPass2026x'); await page.click('.modal [data-act=next]'); await page.waitForSelector('#t2');
    ok(await page.$('.modal svg rect, .modal svg path') !== null, tag + ' QR code shown');
    const sec = (await q(`select pending from cbt_private.admin_totp where acct='owner'`))[0].pending;
    ok((await page.textContent('.modal')).replace(/\s/g, '').includes(sec), tag + ' setup key shown');
    await page.screenshot({ path: `../../tfa/setup_${tag}.png` });
    const ovf = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); ok(!ovf, tag + ' no horizontal scroll');
    await page.fill('#t2 [name=code]', '000000'); await page.click('.modal [data-act=confirm]'); await page.waitForTimeout(400);
    ok(/wrong code/i.test(await page.textContent('.modal [data-err=code]')), tag + ' wrong code refused');
    await page.fill('#t2 [name=code]', await code(sec, 0)); await page.click('.modal [data-act=confirm]'); await page.waitForSelector('.modal [data-act=done]');
    const codes = await page.$$eval('.modal .well span', a => a.map(x => x.textContent));
    ok(codes.length === 10, tag + ' 10 recovery codes shown');
    await page.screenshot({ path: `../../tfa/codes_${tag}.png` });
    await page.click('.modal [data-act=done]'); await page.waitForTimeout(600);
    ok(/On/.test(await page.textContent('#st-2fa .card-h')), tag + ' card says On');
    // sign out → sign in needs the code
    await page.evaluate(() => AX.signOut()); await page.waitForSelector('#lg-p');
    await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForTimeout(600);
    ok(await page.isVisible('#lg-o'), tag + ' code field appears after password');
    await page.fill('#lg-o', '123456'); await page.click('#lg-go'); await page.waitForTimeout(600);
    ok(/wrong code/i.test(await page.textContent('#lg-e')), tag + ' wrong code at sign-in refused');
    await page.screenshot({ path: `../../tfa/login_${tag}.png` });
    await page.fill('#lg-o', await code(sec, 1)); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
    ok(true, tag + ' sign-in with password + code works');
    // raw password no longer works anywhere
    const raw = (await q(`select public.cbt_admin('OwnerPass2026x','ping','{}') r`))[0].r;
    ok(raw.error === 'need_2fa', tag + ' password alone refused by the database');
    // a recovery code signs in once, in place of the authenticator code
    const rc = (await q(`select public.cbt_admin_login('', 'OwnerPass2026x', 'e2e', $1, 'e2eKey2026') r`, [codes[0]]))[0].r;
    ok(rc.ok === true && /^as1\./.test(rc.token || ''), tag + ' sign-in with a recovery code works');
    const rc2 = (await q(`select public.cbt_admin_login('', 'OwnerPass2026x', 'e2e', $1, 'e2eKey2026') r`, [codes[0]]))[0].r;
    ok(rc2.ok !== true, tag + ' the same recovery code is refused the second time');
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/team/members'); await page.waitForTimeout(1500);
    ok(/2-step on/.test(await page.textContent('#ax-page')), tag + ' team page shows owner 2-step on');
    ok(/Team sign-in/.test(await page.textContent('#ax-page')) && await page.$('[name=tlog]') !== null, tag + ' team page has the team sign-in switch');
    // R3: security alerts (the recovery code and the wrong code above), shown safely, and the bell counts them
    await q(`select cbt_private.sec_event('team_changed','high','<img src=x onerror="window.__x=1">','<b>x</b>')`);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/team/alerts?c=all'); await page.waitForTimeout(1500);   // 'all': the XSS row is an admin change
    const al = await page.textContent('#ax-page');
    ok(/Recovery code used/.test(al) && /Wrong two-step code/.test(al), tag + ' security alerts list the recovery code and wrong code');
    ok(/Get alerts on Telegram/.test(al) && await page.$('#tg-tok') !== null, tag + ' Telegram alerts set-up is offered');
    ok(!(await page.evaluate(() => window.__x)) && await page.$('#ax-page img[src=x]') === null, tag + ' alert text is shown as text, not HTML');
    await page.click('.tl-i[data-act=open]'); await page.waitForSelector('.drawer');
    const dr = await page.textContent('.drawer');
    ok(/IP address/.test(dr) && /Device/.test(dr) && /Group/.test(dr), tag + ' an alert opens with its address, device and group');
    await page.click('.drawer [data-close]'); await page.waitForTimeout(400);
    await page.click('[data-act=seen]'); await page.waitForTimeout(1200);
    ok((await q(`select count(*)::int n from cbt_private.security_events where level = 'high' and not seen`))[0].n === 0, tag + ' mark as seen works');
    // v85: Resources folders — arrange them, and choose the folder of an answer-key PDF
    await q(`delete from cbt_private.test_pdfs; update cbt_private.series_meta set res_order = '[]'`);
    await q(`insert into cbt_private.test_pdfs (test_id, url) values ('aaaaaaaa-0000-0000-0000-000000000001', 'https://drive.google.com/file/d/e2e85/view')`);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/series/11111111-1111-1111-1111-111111111111/files'); await page.waitForSelector('[data-act=arrangeRes]');
    await page.click('[data-act=arrangeRes]'); await page.waitForSelector('.modal .ts-ro');
    const rn = await page.$$eval('.modal .ts-ro .r b', a => a.map(x => x.textContent));
    ok(rn.join('|') === 'Notes and PDFs|Test answer keys', tag + ' Arrange Resources lists the folders students see (' + rn.join('|') + ')');
    await page.click('.modal [data-act=mv][data-i="0"][data-d="1"]'); await page.click('.modal [data-act=save]'); await page.waitForTimeout(1000);
    const ro = (await q(`select res_order from cbt_private.series_meta where series_id = '11111111-1111-1111-1111-111111111111'`))[0];
    ok(ro && JSON.stringify(ro.res_order) === '["Test answer keys","Notes and PDFs"]', tag + ' the new order is saved (' + JSON.stringify(ro && ro.res_order) + ')');
    await page.waitForFunction(() => !document.querySelector('.modal .ts-ro'));   // the first window must be gone: its Save matches the next click too
    await page.click('#ax-tabs a:has-text("Tests")'); await page.waitForSelector('[data-act=tMenu][data-id="aaaaaaaa-0000-0000-0000-000000000001"]');
    await page.click('[data-act=tMenu][data-id="aaaaaaaa-0000-0000-0000-000000000001"]'); await page.waitForSelector('.pop');
    await page.click('.pop button:has-text("PDF notes link")'); await page.waitForSelector('.modal #pdf-f');
    const opts = await page.$$eval('.modal #pdf-f option', a => a.map(x => x.textContent));
    ok(/Same as the test/.test(opts[0]) && opts.includes('Notes and PDFs') && /New folder/.test(opts[opts.length - 1]), tag + ' the PDF link window offers the Resources folders (' + opts.join('|') + ')');
    // the first box of a window is focused a moment after it opens: never when another box is already in use (typed text went to the wrong box)
    const foc = await page.evaluate(() => new Promise(r => { AX.ui.modal({ title: 'Focus', body: AX.h`<input id="fc-a"><input id="fc-b">` }); const b = document.querySelector('#fc-b'); b.focus(); setTimeout(() => { const id = document.activeElement.id; b.closest('.modal').querySelector('[data-close]').click(); r(id); }, 200); }));
    ok(foc === 'fc-b', tag + ' an opening window does not take the focus from a box in use (' + foc + ')'); await page.waitForFunction(() => !document.querySelector('#fc-b'));
    // what happened on this step, printed only when it fails (it failed on the CI runner and never locally)
    const seen = [], onReq = r => { if (/cbt_admin_test_pdf/.test(r.url())) seen.push('sent ' + JSON.stringify((JSON.parse(r.postData() || '{}') || {}).p_data)); }, onRes = async r => { if (/cbt_admin_test_pdf/.test(r.url())) seen.push('answer ' + r.status() + ' ' + (await r.text().catch(() => '?')).slice(0, 160)); };
    page.on('request', onReq); page.on('response', onRes);
    await page.evaluate(() => { window.__ev = []; for (const t of ['mousedown', 'mouseup', 'click']) document.addEventListener(t, e => { const b = e.target.closest && e.target.closest('button'); __ev.push(t + ' ' + (b ? b.innerText.trim() : e.target.className || e.target.tagName)); }, true); });
    await page.selectOption('.modal #pdf-f', '__new'); await page.fill('.modal #pdf-n', 'Answer keys'); await page.click('.modal [data-act=save]');
    // wait for the save itself (up to 10 s), not a fixed second: on a slow runner the save took longer and this failed
    let pf; for (let i = 0; i < 50; i++) { pf = (await q(`select url, folder from cbt_private.test_pdfs where test_id = 'aaaaaaaa-0000-0000-0000-000000000001'`))[0]; if (pf && pf.folder) break; await page.waitForTimeout(200); }
    if (!(pf && pf.folder)) console.log('  the save step: ' + JSON.stringify(seen) + ' ' + await page.evaluate(() => JSON.stringify({ events: window.__ev, folder: (document.querySelector('#pdf-f') || {}).value, name: (document.querySelector('#pdf-n') || {}).value, toasts: [...document.querySelectorAll('.toast')].map(x => x.innerText), windows: [...document.querySelectorAll('.modal')].map(x => x.innerText.slice(0, 60)) })));
    page.off('request', onReq); page.off('response', onRes);
    ok(pf && pf.folder === 'Answer keys' && /e2e85/.test(pf.url), tag + ' the PDF is saved in the new folder (' + JSON.stringify(pf) + ')');
    const ovf2 = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); ok(!ovf2, tag + ' no horizontal scroll (series page)');
    // announcements: Add link puts a [text](https://…) button into the message
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/series'); await page.waitForSelector('[data-act=sMenu]');
    await page.click('[data-act=sMenu][data-id="11111111-1111-1111-1111-111111111111"]'); await page.waitForSelector('.pop');
    await page.click('.pop button:has-text("Announcements")'); await page.waitForSelector('.drawer [data-act=addLink]'); await page.waitForFunction(() => !/…/.test(document.querySelector('.drawer .section-t').textContent));
    await q(`delete from cbt_private.series_posts where body like '%t.me/aspiron%'`);
    await page.fill('.drawer #an-b', 'Join now'); await page.click('.drawer [data-act=addLink]'); await page.waitForSelector('#lk-u');
    await page.fill('#lk-t', 'Telegram (channel)'); await page.fill('#lk-u', 'http://bad.example'); await page.click('.modal [data-act=ok]'); await page.waitForTimeout(300);
    ok(await page.$('#lk-u') !== null && !/\]\(/.test(await page.inputValue('.drawer #an-b')), tag + ' Add link refuses a link that is not https://');
    await page.fill('#lk-u', 'https://t.me/aspiron'); await page.click('.modal [data-act=ok]'); await page.waitForTimeout(400);
    const av = await page.inputValue('.drawer #an-b');
    ok(av === 'Join now [Telegram channel](https://t.me/aspiron)', tag + ' Add link puts the button into the message (' + av + ')');
    await page.click('.drawer [data-act=add]'); await page.waitForTimeout(1200);
    ok((await q(`select count(*)::int n from cbt_private.series_posts where body like '%[Telegram channel](https://t.me/aspiron)%'`))[0].n === 1, tag + ' the announcement with the link button is saved');
    // v87: Doubts — the owner sees a doubt, answers it, the student's own words are shown as text
    await q(`delete from cbt_private.doubts`);
    await q(`insert into cbt_private.doubts (student_id, test_id, series_id, test_title, qidx, qtext, subject, body) select s.id, 'aaaaaaaa-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'Open mock', 0, 'What is <b>OQ</b>?', 'Physics', 'Please explain <img src=x onerror="window.__dx=1"> step two' from cbt_private.students s where s.mobile = '9000000002'`);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/doubts'); await page.waitForSelector('#db-list .card'); await page.waitForTimeout(500);
    const dd = await page.evaluate(() => ({ cards: document.querySelectorAll('#db-list .card').length, img: document.querySelectorAll('#db-list img').length, bold: document.querySelectorAll('#db-list p b').length, x: !!window.__dx, t: document.querySelector('#db-list').innerText }));
    ok(dd.cards === 1 && dd.img === 0 && dd.bold === 0 && !dd.x && /Please explain <img src=x/.test(dd.t) && /Question 1/.test(dd.t) && /Physics/.test(dd.t), tag + ' Doubts: the doubt is listed with the student text shown as text, not HTML');
    await page.click('#db-list [data-act=ans]'); await page.waitForSelector('#pr-in'); await page.fill('#pr-in', 'Use energy conservation. [Notes](https://drive.google.com/file/d/abc/view)'); await page.click('#pr-ok'); await page.waitForTimeout(1500);
    const da = (await q(`select status, answer from cbt_private.doubts limit 1`))[0];
    ok(da && da.status === 'answered' && /energy conservation/.test(da.answer), tag + ' Doubts: the answer is saved and the doubt is answered (' + JSON.stringify(da) + ')');
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/doubts?f=answered'); await page.waitForSelector('#db-list .card'); await page.waitForTimeout(400);
    ok(/Answered/.test(await page.textContent('#db-list')), tag + ' Doubts: the Answered filter lists it');
    const ovf3 = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); ok(!ovf3, tag + ' no horizontal scroll (doubts)');
    // v114: a student's report shows with a red Report tag and its reason; the Reports filter lists only reports
    await q(`insert into cbt_private.doubts (student_id, test_id, series_id, test_title, qidx, qtext, subject, body, kind, reason) select s.id, 'aaaaaaaa-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'Open mock', 0, 'OQ', 'Physics', 'Right answer is C', 'report', 'answer' from cbt_private.students s where s.mobile = '9000000002'`);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/doubts?f=report'); await page.waitForSelector('#db-list .card'); await page.waitForTimeout(400);
    const drp = await page.evaluate(() => ({ n: document.querySelectorAll('#db-list > .card').length, t: document.querySelector('#db-list').innerText }));
    ok(drp.n === 1 && /Report · Answer key wrong/.test(drp.t) && /Right answer is C/.test(drp.t), tag + ' Doubts: the Reports filter lists the report with its reason (' + JSON.stringify(drp) + ')');
    await q(`delete from cbt_private.doubts`);
    // v90: Plans — the owner sets the Pro price and adds an add-on; text from the server is shown as text
    await q(`update cbt_private.plans set price = null, mrp = null`); await q(`delete from cbt_private.plan_addons`);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/plans'); await page.waitForSelector('[data-act=plan]');
    await page.click('[data-act=plan][data-k="pro"]'); await page.waitForSelector('#plf'); await page.fill('#plf [name=price]', '999'); await page.fill('#plf [name=mrp]', '2499'); await page.click('.modal [data-act=ok]'); await page.waitForTimeout(1200);
    const pp = (await q(`select price, mrp from cbt_private.plans where key = 'pro'`))[0];
    ok(pp && pp.price === 999 && pp.mrp === 2499, tag + ' Plans: the Pro price is saved ' + JSON.stringify(pp));
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/plans/addons'); await page.waitForSelector('[data-act=addon]');
    await page.click('[data-act=addon]'); await page.waitForSelector('#adf'); await page.fill('#adf [name=title]', 'Notes <img src=x onerror="window.__px=1">'); await page.fill('#adf [name=price]', '499'); await page.click('.modal [data-act=ok]'); await page.waitForTimeout(1200);
    const ad = await page.evaluate(() => ({ img: document.querySelectorAll('#ax-page .card img[src=x]').length, x: !!window.__px, t: document.querySelector('#ax-page').innerText }));
    ok(ad.img === 0 && !ad.x && /Notes img src=x/.test(ad.t), tag + ' Plans: the add-on is saved; markup characters are removed and nothing runs');
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/plans/compare'); await page.waitForSelector('.tbl');
    ok((await page.$$('.tbl tbody tr')).length === 13, tag + ' Plans: the compare list shows the 13 starting rows');
    const ovf4 = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); ok(!ovf4, tag + ' no horizontal scroll (plans)');
    // v91: Access & limits — the owner turns the locks on, sets a demo and gives a student Pro
    await q(`delete from cbt_private.plan_grants`); await q(`update cbt_private.plan_settings set enforce = false`);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/plans/access'); await page.waitForSelector('[data-act=sw]');
    await page.click('[data-act=sw]'); await page.waitForSelector('.modal'); await page.click('#cf-yes'); await page.waitForTimeout(1200);
    ok((await q(`select enforce from cbt_private.plan_settings`))[0].enforce === true, tag + ' Access: the locks are turned on');
    await page.waitForSelector('[data-act=feat]'); await page.click('[data-act=feat][data-k="qb"]'); await page.waitForSelector('#pff'); await page.fill('#pff [name=free]', '10'); await page.click('.modal [data-act=ok]'); await page.waitForTimeout(1200);
    ok((await q(`select free from cbt_private.plan_features where key = 'qb'`))[0].free === 10, tag + ' Access: a demo of 10 questions a day on Free is saved');
    await page.click('[data-act=grant]'); await page.waitForSelector('#pgf'); await page.fill('#pgf [name=mobile]', '9000000001'); await page.fill('#pgf [name=days]', '15'); await page.fill('#pgf [name=note]', '<i>trial</i>'); await page.click('.modal [data-act=ok]'); await page.waitForTimeout(1200);
    const gr = (await q(`select g.plan, g.note, round(extract(epoch from g.ends_at - now()) / 86400) d from cbt_private.plan_grants g join cbt_private.students s on s.id = g.student_id where s.mobile = '9000000001'`))[0];
    ok(gr && gr.plan === 'pro' && +gr.d === 15 && !/[<>]/.test(gr.note), tag + ' Access: Pro given for 15 days, the note cleaned ' + JSON.stringify(gr));
    ok(await page.evaluate(() => /Plans given by the admin[\s\S]*Pro/.test(document.querySelector('#ax-page').innerText)), tag + ' Access: the given plan is listed');
    const ovf5 = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); ok(!ovf5, tag + ' no horizontal scroll (access)');
    // v93: Question of the Day — Add asks how; write a question; take questions from a test of a series
    await q(`delete from cbt_private.qotd where show_on = cbt_private.qotd_day() + 3`); await q(`update cbt_private.tests set result_at = null where id = 'aaaaaaaa-0000-0000-0000-000000000004'`);
    const d93 = (await q(`select (cbt_private.qotd_day() + 3)::text d`))[0].d;
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/qotd'); await page.waitForSelector('[data-act=add]'); await page.waitForTimeout(500);
    await page.click('#ax-page [data-act=add], #ax-ph [data-act=add]'); await page.waitForSelector('.qa-way');
    ok((await page.$$('.qa-way')).length === 3, tag + ' QOTD: Add first asks how (write, test series, Question bank)');
    await page.click('.qa-way[data-w=write]'); await page.waitForSelector('#qw'); await page.waitForTimeout(700);
    await page.fill('#qw-d', d93); await page.selectOption('#qw-s', 'phy'); await page.fill('#qw [name=q]', 'Admin <i>wrote</i> this question?');
    for (const [i, v] of [[0, 'one'], [1, 'two'], [2, 'three'], [3, 'four']]) await page.fill(`#qw [name=o${i}]`, v);
    await page.check('#qw [name=answer][value="1"]'); await page.fill('#qw [name=explanation]', 'Because two.');
    await page.click('.modal [data-act=go]'); await page.waitForSelector('#qw', { state: 'detached', timeout: 15000 }).catch(() => {}); await page.waitForTimeout(800);
    const w93 = (await q(`select b.q, b.answer, b.subject, b.options->>3 o from cbt_private.qotd t join cbt_private.qbank b on b.id = t.qid where t.show_on = $1::date`, [d93]));
    ok(w93.length === 1 && w93[0].q === 'Admin <i>wrote</i> this question?' && w93[0].answer === 1 && w93[0].subject === 'phy' && w93[0].o === 'four', tag + ' QOTD: a written question is saved for the day ' + JSON.stringify(w93) + (w93.length ? '' : ' ' + await page.evaluate(() => [...document.querySelectorAll('[class*=toast]')].map(e => e.textContent).join('/') + ' || ' + [...document.querySelectorAll('#qw [name]')].map(e => e.name + '=' + (e.type === 'radio' ? e.checked : e.value)).join('|') + ' d=' + (document.querySelector('#qw-d') || {}).value)));
    await page.waitForTimeout(600); await page.click('#ax-page [data-act=add], #ax-ph [data-act=add]'); await page.waitForSelector('.qa-way'); await page.click('.qa-way[data-w=test]'); await page.waitForSelector('#qt-s option[value="22222222-2222-2222-2222-222222222222"]', { state: 'attached' });
    await page.fill('#qt-d', d93); await page.selectOption('#qt-s', '22222222-2222-2222-2222-222222222222'); await page.selectOption('#qt-t', 'aaaaaaaa-0000-0000-0000-000000000004');
    await page.waitForSelector('#qt-l input[data-i="0"]'); await page.check('#qt-l input[data-i="0"]'); await page.selectOption('#qt-sub', 'chem');
    await page.click('#qt-go'); await page.waitForSelector('#qt-go', { state: 'detached', timeout: 15000 }).catch(() => {}); await page.waitForTimeout(800);
    const t93 = (await q(`select count(*)::int n from cbt_private.qotd t join cbt_private.qbank b on b.id = t.qid where t.show_on = $1::date and b.src = 'test:aaaaaaaa-0000-0000-0000-000000000004:0'`, [d93]))[0].n;
    ok(t93 === 1, tag + ' QOTD: a question ticked in a test of a series is put on the day');
    ok(await page.evaluate(() => /Admin <i>wrote<\/i>/.test(document.querySelector('#ax-page').innerText) && ![...document.querySelectorAll('#ax-page i')].some(e => e.textContent === 'wrote')), tag + ' QOTD: the written question is shown as text on the day list');
    const ovf6 = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); ok(!ovf6, tag + ' no horizontal scroll (qotd)');
    await q(`delete from cbt_private.qotd where show_on = cbt_private.qotd_day() + 3`);
    // Flash cards: the "New deck" button in the page header opens the form; the deck is saved
    await q(`delete from cbt_private.flash_decks where title = 'Header deck'`);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/flash'); await page.waitForSelector('#ax-ph [data-act=add]'); await page.waitForTimeout(500);
    await page.click('#ax-ph [data-act=add]'); await page.waitForSelector('#fl-new [name=title]', { timeout: 5000 }).catch(() => {});
    ok(!!(await page.$('#fl-new [name=title]')), tag + ' Flash cards: New deck (page header) opens the form');
    if (await page.$('#fl-new [name=title]')) { await page.fill('#fl-new [name=title]', 'Header deck'); await page.fill('#fl-new [name=cards]', 'Front A || Back A'); await page.click('#fl-new [data-act=save]'); await page.waitForTimeout(1500); }
    ok(+((await q(`select count(*)::int n from cbt_private.flash_decks where title = 'Header deck'`))[0].n) === 1, tag + ' Flash cards: the new deck is saved');
    await q(`delete from cbt_private.flash_decks where title = 'Header deck'`);
    await q(`delete from cbt_private.plan_grants`); await q(`update cbt_private.plan_settings set enforce = false`); await q(`update cbt_private.plan_features set free = 0 where key = 'qb'`);
    await q(`update cbt_private.plans set price = null, mrp = null`); await q(`delete from cbt_private.plan_addons`);
    // Student profile: a row opens one page (not a drawer) with header, action bar and tabs; access, block and unblock work from it
    await page.goto(BASE + 'cp-dt764twzf54s5m.html#/students'); await page.waitForSelector(vw.width < 760 ? '.spr' : '.sx-row[data-act=open]'); await page.waitForTimeout(400);
    if (vw.width < 760) { // phones: three tabs and small tiles; a name opens a short sheet first, and taking a series away asks first
      ok((await page.$$('#ax-tabs a')).length === 3 && (await page.$$('#sx-k .spk')).length === 5 && await page.$eval('#ax-crumb .cb-ttl', e => e.textContent) === 'Students', tag + ' students on a phone: three tabs, five tiles, the name in the top bar');
      await page.waitForFunction(() => AX.cache.peek('access_check')); await page.waitForTimeout(700);
      const sw = await page.evaluate(async () => { const tb = document.getElementById('ax-tabs'), out = { grey: 0, empty: 0, pill: 0 }; for (const i of [1, 2, 0, 2, 1, 0]) { tb.querySelectorAll(':scope>a')[i].click(); for (let k = 0; k < 20; k++) { await new Promise(r => requestAnimationFrame(r)); const b = document.getElementById('ax-body'); if (k < 2) continue; if (b.querySelector('.skel')) out.grey++; if (b.offsetHeight < 60) out.empty++; if (!tb.querySelector('.thumb')) out.pill++; } } out.same = tb === document.getElementById('ax-tabs'); return out; });
      ok(sw.same && !sw.grey && !sw.empty && !sw.pill, tag + ' students on a phone: switching the tabs keeps the strip, with no grey boxes and no empty page ' + JSON.stringify(sw));
      // every other page the same way: the second visit shows the page at once (as it was left), and the fresh one takes its place unseen
      const again = await page.evaluate(async () => { const out = { grey: 0, empty: 0, bars: true, left: 0 }, dock = document.querySelector('.ax-bottom'), tb = document.getElementById('ax-tabs'), wait = ms => new Promise(r => setTimeout(r, ms));
        const L = ['#/orders', '#/results', '#/store/items', '#/messages', '#/offers', '#/home']; for (const h of L) { location.hash = h; await wait(1500); }
        for (const h of L) { location.hash = h; for (let k = 0; k < 45; k++) { await new Promise(r => requestAnimationFrame(r)); if (!k) continue; const b = document.querySelector('#ax-page>.ax-was') || document.getElementById('ax-body'), sk = [...b.querySelectorAll('.skel')].some(x => !x.closest('[data-later]')); if (sk) out.grey++; if (b.innerText.length < 20) out.empty++; } await wait(700); if (document.querySelector('.ax-was,.buf')) out.left++; }
        out.bars = dock === document.querySelector('.ax-bottom') && tb === document.getElementById('ax-tabs'); location.hash = '#/students'; return out; });
      ok(again.bars && !again.grey && !again.empty && !again.left, tag + ' every page on a phone: opened a second time it is there at once, no grey boxes and no empty page ' + JSON.stringify(again));
      await page.waitForSelector('#ax-body:not(.buf) .spr'); await page.waitForTimeout(500);
      const had = (await q(`select s.id from cbt_private.students s join cbt_private.series_access a on a.student_id = s.id where a.series_id = '11111111-1111-1111-1111-111111111111' and s.status = 'approved' limit 1`))[0].id, n0 = +(await q(`select count(*) n from cbt_private.series_access where student_id = $1`, [had]))[0].n;
      await page.click(`.spr[data-id="${had}"]`); await page.waitForSelector('.sx-peek .sw'); await page.waitForTimeout(400); await page.click('.sx-peek .r:has(input:checked) .sw'); await page.waitForTimeout(500);
      ok(await page.evaluate(() => /Remove access\?/.test(document.body.innerText)) && +(await q(`select count(*) n from cbt_private.series_access where student_id = $1`, [had]))[0].n === n0, tag + ' students on a phone: taking a series away asks first');
      const rq = (await q(`insert into cbt_private.students (id, name, mobile, status, salt, code_hash) values (gen_random_uuid(), 'Req Card', '9100000077', 'pending', 'x', 'x') returning id`))[0].id;
      await page.evaluate(() => AX.cache.drop('students'));
      await page.goto(BASE + 'cp-dt764twzf54s5m.html#/students/requests'); await page.waitForSelector('#ax-tabs a.on[href$=todo]'); ok(true, tag + ' students on a phone: the old requests link opens To do');
      const rc = `.sprq:has([data-act=approve][data-id="${rq}"])`; await page.goto('about:blank'); await page.goto(BASE + 'cp-dt764twzf54s5m.html#/students/todo'); await page.waitForSelector(rc);
      ok(await page.$eval(rc, e => !!e.querySelector('a[href^="tel:"]') && !!e.querySelector('a[href*="wa.me"]') && !!e.querySelector('[data-act=reqMore]')), tag + ' request card: call, WhatsApp and more are in the corner');
      await page.click(rc + ' [data-act=reject]'); await page.waitForTimeout(500);
      ok(await page.evaluate(() => /cannot ask again/.test(document.body.innerText)) && (await q(`select status from cbt_private.students where id = $1`, [rq]))[0].status === 'pending', tag + ' request card: Reject asks first');
      await page.goto('about:blank'); await q(`delete from cbt_private.students where id = $1`, [rq]);
      await page.goto(BASE + 'cp-dt764twzf54s5m.html#/students'); await page.waitForSelector('.spr'); await page.waitForTimeout(400); await page.click('.spr'); await page.click('.sx-peek [data-act=pkOpen]');
    } else await page.click('.sx-row[data-act=open] .sx-nm');
    await page.waitForSelector('.sp-card'); await page.waitForTimeout(500);
    const spId = (/#\/students\/([^/?]+)/.exec(await page.evaluate(() => location.hash)) || [])[1];
    ok(!!spId && !(await page.$('.drawer')) && !!(await page.$('.sp-bar [data-act=dMsgMenu]')) && (await page.$$('.s3-tabs button')).length >= 5, tag + ' student profile: a row opens the profile page with its action bar and tabs');
    ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), tag + ' student profile: no horizontal scroll');
    const spBlock = async t => { if (vw.width < 760) { await page.click('.sp-bar [data-act=dMore]'); await page.click('.sp-si:has-text("' + t + '")'); } else await page.click('.sp-bar [data-act=dBlock]'); };
    await page.click('.s3-tabs [data-v=access]'); await page.waitForSelector('[data-act=dAcc]');
    const spSer = await page.getAttribute('[data-act=dAcc]', 'data-ser'), spBefore = (await q(`select count(*)::int n from cbt_private.series_access where student_id = $1 and series_id = $2`, [spId, spSer]))[0].n;
    await page.click('[data-act=dAcc] + i'); await page.waitForTimeout(1200);
    ok((await q(`select count(*)::int n from cbt_private.series_access where student_id = $1 and series_id = $2`, [spId, spSer]))[0].n !== spBefore, tag + ' student profile: the access switch grants / removes the series');
    await page.click('[data-act=dAcc] + i'); await page.waitForTimeout(1200);
    ok((await q(`select count(*)::int n from cbt_private.series_access where student_id = $1 and series_id = $2`, [spId, spSer]))[0].n === spBefore, tag + ' student profile: and switches back');
    await spBlock('Block student'); await page.waitForSelector('#cf-yes'); await page.click('#cf-yes'); await page.waitForTimeout(1200);
    ok((await q(`select status from cbt_private.students where id = $1`, [spId]))[0].status === 'blocked', tag + ' student profile: Block asks first, then blocks');
    await spBlock('Unblock'); await page.waitForTimeout(1200);
    ok((await q(`select status from cbt_private.students where id = $1`, [spId]))[0].status !== 'blocked', tag + ' student profile: Unblock');
    await page.click('.sp-bar [data-act=dMore]'); await page.waitForTimeout(300);
    ok(!!(await page.$('.pop, .sp-sheet')), tag + ' student profile: More opens the other actions (menu on a computer, bottom sheet on a phone)'); await page.keyboard.press('Escape'); await page.mouse.click(5, 5); await page.waitForTimeout(300);
    ok(!errs.length, tag + ' no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
