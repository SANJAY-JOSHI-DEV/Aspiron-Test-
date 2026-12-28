// Admin → making a test on a phone, light theme (cx/m-bphone.js): Basics, Paper (paste), Check, Publish; saved for real in the test database.
// Computers and the dark theme keep the pages of cx/m-builder.js.
// By hand (not in CI):  PGDATABASE=e2e E2E_PORT=8803 node tests/e2e/builder_phone.js   (PART=1 or PART=2: one half; SHOTS=folder: pictures)
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8802, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const db = new Client();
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
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => body[k] === null || body[k] === undefined ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try {
    const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) });
  } catch (e) { return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) }); }
}


const SHOTS = process.env.SHOTS || '', PART = process.env.PART || '';
const PAPER=['Physics','1. Which of these is a scalar quantity?','(A) Force (B) Velocity (C) Work (D) Momentum','2. The SI unit of power is','(A) Joule (B) Watt (C) Newton (D) Pascal','3. A body falls freely from rest. Its speed after 2 s is (g = 10 m/s²)','(A) 5 m/s (B) 10 m/s (C) 20 m/s (D) 40 m/s','Biology','4. Which organelle makes ATP?','(A) Ribosome (B) Mitochondria (C) Golgi (D) Nucleus','5. The basic unit of life is','(A) Tissue (B) Organ (C) Cell (D) Organ system'].join('\n');
const HINDI=['1. इनमें से अदिश राशि कौन सी है?','(अ) बल (ब) वेग (स) कार्य (द) संवेग','2. शक्ति का SI मात्रक है','(अ) जूल (ब) वाट (स) न्यूटन (द) पास्कल','3. एक वस्तु विराम से मुक्त रूप से गिरती है। 2 s बाद चाल है','(अ) 5 m/s (ब) 10 m/s (स) 20 m/s (द) 40 m/s','4. ATP कौन सा कोशिकांग बनाता है?','(अ) राइबोसोम (ब) माइटोकॉन्ड्रिया (स) गॉल्जी (द) केंद्रक','5. जीवन की मूल इकाई है','(अ) ऊतक (ब) अंग (स) कोशिका (द) अंग तंत्र'].join('\n');

const BIG = [...Array(90)].map((_, i) => (i === 0 ? 'Physics\n' : i === 45 ? 'Chemistry\n' : '') + (i + 1) + '. Question number ' + (i + 1) + ' of the paper?\n(A) one (B) ' + (i % 3 ? 'two' : 'a much longer second option') + ' (C) three (D) ' + (i === 11 ? '' : 'four')).join('\n');

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"9.9.9.8","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r)); if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const open = async (o = {}) => {
    const w = o.w || 412, ctx = await br.newContext({ viewport: { width: w, height: o.h || 915 }, hasTouch: w < 900, isMobile: w < 900, reducedMotion: o.calm ? 'reduce' : 'no-preference' });
    await ctx.addInitScript(t => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', JSON.stringify(t)); } catch (e) {} }, o.theme || 'light');
    if (o.clip) await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE.slice(0, -1) });
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); p.setDefaultTimeout(8000);
    await p.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort()); await p.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await p.goto(BASE + 'cp-dt764twzf54s5m.html'); await p.waitForSelector('#lg-p'); await p.fill('#lg-p', 'OwnerPass2026x'); await p.click('#lg-go'); await p.waitForSelector('#ax-page'); await p.waitForTimeout(500);
    p.c = s => p.click('.ws ' + s); p.t = async s => ((await p.textContent('.ws ' + s)) || '').replace(/\s+/g, ' ').trim(); p.w = n => p.waitForTimeout(n);
    p.paste = async txt => { await p.fill('#nt-t', txt); await p.w(400); };
    p.shot = async n => { if (SHOTS) { await p.w(500); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
    p.wide = () => p.evaluate(() => { const m = document.querySelector('.ws-main'), W = innerWidth; return m.scrollWidth <= m.clientWidth && [...m.querySelectorAll('button,input,select,h2,b,small')].every(e => { if (e.closest('.nt-fl,.nt-op,.nt-end')) return true; const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= W + 1); }); });
    p.neu = async id => { await p.evaluate(i => { AX.openTest(i, i ? { step: 1 } : {}); }, id || null); await p.waitForSelector('.ws #bd-title'); await p.w(150); };
    return p;
  };
  const saved = async title => (await q(`select id, title, data, duration, correct_marks, wrong_marks, free_preview, opens_at, closes_at, result_at from cbt_private.tests where title = $1`, [title]))[0];
  try {
    if (PART !== '2') {
      const p = await open({ clip: true });
      await p.neu();
      ok(await p.$$eval('.ws .nt-tab', e => e.map(x => x.textContent).join()) === 'Basics,Paper,Check,Publish', 'four steps');
      ok(await p.$('.ws [data-act=imp]') === null && await p.$('.ws .bw-nav') === null, 'the old pages are not there');
      await p.shot('b1'); await p.fill('#bd-title', 'Phone Test A');
      await p.c('[data-act=ntdur][data-v="60"]'); ok(await p.inputValue('#bd-dur') === '60' && /1 h/.test(await p.t('#nt-d')), 'time 1 h, also on the admit card');
      await p.c('[data-k=duration][data-d="5"]'); ok(await p.inputValue('#bd-dur') === '65', '+ gives five minutes more');
      await p.c('[data-act=ntdur][data-v="60"]');
      await p.c('[data-k=wrong][data-d="-1"]'); ok(/No negative/.test(await p.t('#nt-h-wrong')), 'wrong answer 0: says no negative marking');
      await p.c('[data-k=wrong][data-d="-1"]'); ok(await p.inputValue('#nt-i-wrong') === '0', 'never below 0');
      await p.c('[data-act=ntfold]'); await p.w(450); await p.c('label.sw:has([data-m=free_preview])');
      await p.c('.nt-dock .nt-go'); await p.w(500);
      ok(await p.$$eval('.ws textarea', e => e.filter(x => x.offsetParent && x.getBoundingClientRect().height > 20).length) === 1, 'one paste box at a time, no answer box under the questions');
      await p.shot('b2'); await p.evaluate(t => navigator.clipboard.writeText(t), PAPER); await p.c('#nt-ps'); await p.w(400);
      ok(/^5 ?questions found: Physics, Biology/.test(await p.t('.nt-found')), 'the Paste button reads the paper: 5 found with both subjects'); await p.shot('b3');
      await p.c('[data-act=ntadd]'); await p.w(200);
      ok(await p.$('.ws .nt-sl.open[data-box=key]') !== null, 'after the questions the answer key opens by itself');
      await p.paste('hello'); ok(/No answers found/.test(await p.t('.nt-found')), 'text without answers is said plainly');
      await p.paste('1. C 2. B 3. C 4. B'); ok(/No answer for 5/.test(await p.t('.nt-found')), 'says which answer is missing');
      await p.c('[data-act=ntkey]'); await p.w(300); ok(await p.t('#nt-oc') === '4 of 5' && await p.$$eval('.ws .nt-om .on', e => e.length) === 4, 'the answer sheet fills: 4 of 5');
      await p.c('[data-act=ntb][data-i="4"][data-j="2"]'); ok(await p.t('#nt-oc') === '5 of 5' && /5 of 5/.test(await p.t('.nt-sl[data-box=key] small')), 'a tap on a bubble sets the last one'); await p.shot('b4');
      await p.c('[data-act=ntbox][data-s="4"]'); await p.w(450); await p.paste('1. Work has only size.\n2. Watt is joule per second.'); ok(/^2 ?of 5 solutions/.test(await p.t('.nt-found')), 'solutions found by number'); await p.c('[data-act=ntsol]'); await p.w(200);
      await p.c('[data-act=ntlang][data-l=hi]'); await p.w(500); await p.paste(HINDI); ok(/^5 ?questions found/.test(await p.t('.nt-found')), 'the Hindi paper is read'); await p.c('[data-act=ntadd][data-v=replace]'); await p.w(200);
      ok(/5 of 5 in Hindi/.test(await p.t('.nt-sl[data-box=q] small')) && await p.t('.nt-om em') === 'अ', 'all five have Hindi; the sheet shows अ ब स द');
      await p.c('[data-act=ntbox][data-s="3"]'); await p.w(450); await p.paste('1. (स) 2. (अ) 3. (स) 4. (ब) 5. (स)'); await p.c('[data-act=ntkey]'); await p.w(200);
      ok(await p.$$eval('.ws .nt-om.df', e => e.map(x => x.dataset.om).join()) === '1', 'a different Hindi key is marked at its question'); await p.c('[data-act=ntb][data-i="1"][data-j="0"]'); await p.w(100); await p.c('[data-act=ntb][data-i="1"][data-j="1"]'); await p.w(150);
      ok(await p.$('.ws .nt-om.df') === null, 'the tapped answer settles it');
      await p.c('.nt-dock .nt-go'); await p.w(500); ok(await p.$$eval('.ws .qcard', e => e.length) === 5 && await p.$('.ws .qcard.bad') === null, 'Check: five complete questions'); await p.shot('b5');
      await p.c('#bq-2 .op:nth-child(1)'); await p.c('#bq-2 .op:nth-child(3)'); ok(/key/.test(await p.getAttribute('.ws #bq-2 .op:nth-child(3)', 'class')), 'a tap marks the right option');
      await p.fill('#bq-find', 'organelle'); await p.w(400); ok(await p.$$eval('.ws .qcard', e => e.length) === 1, 'search finds one'); await p.fill('#bq-find', ''); await p.w(300);
      await p.c('.nt-dock .nt-go'); await p.w(500); ok(/Everything is ready/.test(await p.t('.nt-all')), 'Publish: everything is ready'); await p.shot('b6');
      await p.c('[data-act=publish]'); await p.waitForSelector('.ws .nt-stp'); await p.w(1200); await p.shot('b7');
      const t = await saved('Phone Test A');
      ok(t && t.data.length === 5 && t.data.map(x => x.answer).join() === '2,1,2,1,2' && t.data[0].options[2] === 'Work' && t.data[0].sec === 'Physics' && /only size/.test(t.data[0].explanation), 'saved: questions, answers, subject, solution');
      ok(t && +t.duration === 60 && +t.correct_marks === 4 && +t.wrong_marks === 0 && t.free_preview === true && !t.closes_at, 'saved: 1 h, +4, 0, free preview, any time');
      await p.c('[data-act=pubDone]'); await p.w(200); ok(await p.$('.ws') === null, 'Done closes it');
      // the published test again: change it to live
      await p.neu(t.id); ok(await p.inputValue('#bd-title') === 'Phone Test A' && await p.t('#nt-n') === '5', 'the saved test opens again');
      await p.c('.nt-tab[data-s="5"]'); await p.w(500); await p.c('[data-act=qlang][data-l=hi]'); await p.w(200); ok(/अदिश/.test(await p.t('#bq-0 .qt')), 'its Hindi was saved');
      await p.c('.nt-tab[data-s="6"]'); await p.w(500); await p.c('[data-act=modeLive]'); await p.w(200); ok(await p.$$eval('.ws .nt-dt .dtf', e => e.length) === 3, 'Live shows start, end and result'); await p.shot('b8');
      await p.c('[data-act=publish]'); await p.waitForSelector('.ws .nt-stp'); ok(await p.t('.nt-stp') === 'Updated', 'the stamp says Updated');
      const u = await saved('Phone Test A'); ok(u.closes_at && u.result_at && u.data.length === 5 && u.id === t.id, 'the same test is live now, questions kept'); ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
    }
    if (PART !== '1') {
      const p = await open({ w: 360, h: 740, calm: true });
      await p.neu(); await p.fill('#bd-title', 'Phone Test B: Physics and Chemistry full syllabus major test'); ok(await p.wide(), '360 px: Basics fits');
      await p.c('.nt-tab[data-s="2"]'); await p.w(150);
      await p.paste(BIG); ok(/^90 ?questions found: Physics, Chemistry ?Something is missing in question 12\./.test(await p.t('.nt-found')), '90 questions, and it says 12 is not complete'); ok(await p.wide(), '360 px: Paper fits');
      await p.c('[data-act=ntadd]'); await p.w(150); await p.paste([...Array(90)].map((_, i) => (i + 1) + '-' + (i % 4 + 1)).join(', ')); await p.c('[data-act=ntkey]'); await p.w(200); await p.shot('s1');
      ok(await p.t('#nt-oc') === '90 of 90' && await p.$$eval('.ws .nt-om', e => e.length) === 40 && await p.$$eval('.ws .nt-op button', e => e.map(x => x.textContent).join()) === '1–40,41–80,81–90', 'long paper: the sheet has pages of 40'); ok(await p.wide(), '360 px: the answer sheet fits');
      await p.c('[data-act=ntpg][data-p="2"]'); ok(await p.$$eval('.ws .nt-om', e => e.length) === 10, 'the last page has 10');
      await p.c('.nt-tab[data-s="5"]'); await p.w(150); ok(await p.t('.nt-fl .al') === 'To fix1', 'Check: one to fix'); await p.c('.nt-fl .al'); await p.w(100); ok(await p.$$eval('.ws .qcard', e => e.map(x => x.dataset.i).join()) === '11', 'and it is question 12'); ok(await p.wide(), '360 px: Check fits'); await p.shot('s2');
      await p.c('[data-act=nttools]'); await p.w(200); await p.getByText('Select several').click(); await p.w(200); ok(await p.$('.ws .bq-bulk') !== null && await p.$('.ws .qck') !== null, 'several can be selected'); await p.c('[data-act=seldone]');
      await p.c('.nt-tab[data-s="6"]'); await p.w(150); ok(/something missing/.test(await p.t('.nt-iss')) && !(await p.isDisabled('.ws [data-act=publish]')), 'Publish names the open point, but does not block'); await p.c('[data-act=modeLive]'); await p.w(150); ok(await p.wide(), '360 px: Publish fits'); await p.shot('s3');
      // paste again: after them or replace
      await p.c('.nt-tab[data-s="2"]'); await p.w(150); await p.c('[data-act=ntagain]'); await p.w(100); await p.paste(PAPER); ok(/Replace all 90.*Add after 90/.test(await p.t('.nt-found')), 'a second paper asks: replace or after'); await p.c('[data-act=ntadd][data-v=replace]'); await p.w(150); ok(/^5 added/.test(await p.t('.nt-sl[data-box=q] small')), 'replaced');
      await p.c('[data-act=ntbox][data-s="2"]'); await p.w(100); await p.c('[data-act=ntagain]'); await p.w(100); await p.c('[data-act=ntmore]'); await p.w(200); ok(await p.getByText('Word file').count() === 1, 'PDF, Word, photo are behind the ⋯ button'); await p.mouse.click(180, 40); await p.w(300);
      // the draft comes back
      await p.w(900); const key = await p.evaluate(() => AX.testDrafts()[0].key); await p.c('[data-act=close]'); await p.w(300); await p.locator('.modal .btn.pri, .modal [data-yes]').first().click(); await p.w(400); ok(await p.$('.ws') === null, 'closed with a draft');
      await p.evaluate(k => { AX.openTest(null, { draft: k }); }, key); await p.waitForSelector('.ws .nt-tabs'); await p.w(400); ok(await p.t('.nt-lang') === 'English5हिंदी' && await p.$('.ws .nt-pg') !== null, 'the draft opens at the same place'); ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
      for (const o of [{ w: 1366, h: 850, n: 'computer' }, { theme: 'dark', n: 'dark phone' }]) { const d = await open(o); await d.neu(); ok(await d.$('.ws.nt') === null && await d.$('.nt-tabs') === null && /Test details/.test(await d.t('.bw-h h2')), o.n + ': the earlier page'); await d.evaluate(() => document.querySelector('.ws [data-act=step][data-s="2"]').click()); await d.w(200); await d.c('[data-act=imp][data-src=paste]'); await d.waitForSelector('#im-raw'); ok(await d.$('#im-key') !== null, o.n + ': the import window as before'); ok(!d.errs.length, o.n + ': no page errors'); await d.context().close(); }
    }
  } catch (e) { console.log('FAIL stopped: ' + e.message.slice(0, 500)); fails++; }
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await br.close(); server.close(); await db.end(); process.exit(fails ? 1 : 0);
})();
