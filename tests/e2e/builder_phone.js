// Admin → making a test on a phone, light theme (cx/m-bphone.js): Paper (files and paste), Check (mistakes, editor, replace), Publish; saved for real in the test database.
// Computers and the dark theme keep the pages of cx/m-builder.js.
// By hand (not in CI):  PGDATABASE=e2e E2E_PORT=8803 node tests/e2e/builder_phone.js   (PART=1, 2 or 3: one part; SHOTS=folder: pictures)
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

// a made-up paper in the shape of the owner's six files (questions, answer key, solutions; English and Hindi); bad: with mistakes in it
const SX = [['Physics','A stone is dropped from a tower. Its speed after 3 s is (g = 10 m/s²)','एक पत्थर को मीनार से गिराया जाता है। 3 s बाद उसकी चाल होगी (g = 10 m/s²)'],['Physics','Which of these is a scalar quantity?','इनमें से अदिश राशि कौन सी है?'],['Chemistry','The number of electrons in the outer shell of sodium is','सोडियम के बाहरी कोश में इलेक्ट्रॉनों की संख्या है'],['Biology','Which cell organelle makes energy for the cell?','कोशिका में ऊर्जा बनाने वाला कोशिकांग कौन सा है?']];
const OE=[['10 m/s','20 m/s','30 m/s','40 m/s'],['Force','Velocity','Work','Momentum'],['1','2','7','8'],['Ribosome','Mitochondrion','Nucleus','Vacuole']], OH=[['10 m/s','20 m/s','30 m/s','40 m/s'],['बल','वेग','कार्य','संवेग'],['1','2','7','8'],['राइबोसोम','माइटोकॉन्ड्रिया','केन्द्रक','रिक्तिका']], A=[2,2,0,1];
const L = 'ABCD';
const it=i=>{const k=i<8?i%2:i<14?2:3;return {k,s:SX[k]};};
const num=i=>i>3?` (case ${i+1})`:'', numh=i=>i>3?` (स्थिति ${i+1})`:'';
const all=[...Array(20)].map((_,i)=>i);
const sixFiles = (o = {}) => ({
 '1_Questions_English.txt':'Pro Test 10\nEnglish questions\n\n'+all.map(i=>`Q${i+1}. ${it(i).s[1].replace(/\?$/,'')+num(i)+(/\?$/.test(it(i).s[1])?'?':'')}\n${OE[it(i).k].map((x,j)=>`(${L[j]}) ${i===6&&j===3&&o.bad?OE[it(i).k][0]:x}`).join('\n')}`).join('\n\n'),
 '2_Questions_Hindi.txt':'Pro Test 10\nहिंदी प्रश्न\n\n'+all.filter(i=>!(o.bad&&i===11)).map(i=>`Q${i+1}. ${it(i).s[2]+numh(i)}\n${OH[it(i).k].map((x,j)=>`(${L[j]}) ${o.bad&&i===4&&j===2?'35 m/s':x}`).join('\n')}`).join('\n\n'),
 '3_AnswerKey_English.txt':'Pro Test 10\nAnswer key\n\n'+all.filter(i=>!(o.bad&&i===15)).map(i=>`${i+1}. (${L[A[it(i).k]]})`).join('\n'),
 '4_AnswerKey_Hindi.txt':'Pro Test 10\nउत्तर कुंजी\n\n'+all.map(i=>`${i+1}. (${L[o.bad&&i===8?1:A[it(i).k]]})`).join('\n'),
 '5_Solutions_English.txt':'Pro Test 10\nSolutions\n\n'+all.map(i=>`Q${i+1}. Answer: (${L[o.bad&&i===2?1:A[it(i).k]]}) ${OE[it(i).k][o.bad&&i===2?1:A[it(i).k]]}\nUse the definition and put in the numbers for case ${i+1}.\nSo option (${L[o.bad&&i===2?1:A[it(i).k]]}) is correct.`).join('\n\n'),
 '6_Solutions_Hindi.txt':'Pro Test 10\nहल\n\n'+all.map(i=>`Q${i+1}. उत्तर: (${L[o.bad&&i===2?1:A[it(i).k]]}) ${OH[it(i).k][o.bad&&i===2?1:A[it(i).k]]}\nपरिभाषा लगाकर मान रखें, स्थिति ${i+1}।\nअतः विकल्प (${L[o.bad&&i===2?1:A[it(i).k]]}) सही है।`).join('\n\n')
});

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
    p.c = s => p.click('.ws ' + s); p.t = async s => ((await p.textContent('.ws ' + s)) || '').replace(/\s+/g, ' ').trim(); p.w = n => p.waitForTimeout(n); p.n = s => p.$$eval('.ws ' + s, e => e.length);
    p.shot = async n => { if (SHOTS) { await p.w(500); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
    // nothing is wider than the screen, and nothing on the page sticks out of it
    p.wide = () => p.evaluate(() => { const m = document.querySelector('.nt-lay .nt-bd') || document.querySelector('.ws-main'), W = innerWidth; return m.scrollWidth <= m.clientWidth && [...m.querySelectorAll('button,input,textarea,h2,h3,b,small')].every(e => { if (e.closest('.nt-cs,.nt-op,.nt-se,select')) return true; const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= W + 1); }); });
    p.neu = async (id, o) => { await p.evaluate(([i, x]) => { AX.openTest(i, x || (i ? { step: 1 } : {})); }, [id || null, o || null]); await p.waitForSelector('.ws #bd-title'); await p.w(150); };
    p.tab = async i => { await p.click('.nt-tab[data-s="' + [2, 5, 6][i] + '"]'); await p.w(o.calm ? 120 : 380); };
    p.pop = async t => { await p.locator('.pop button', { hasText: t }).click(); await p.w(150); };
    p.files = async (sel, list) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click(sel)]); await fc.setFiles(list.map(([n, t]) => ({ name: n, mimeType: 'text/plain', buffer: Buffer.isBuffer(t) ? t : Buffer.from(t, 'utf8') }))); await p.waitForSelector('.nt-ty'); await p.w(150); };
    p.copy = t => p.evaluate(x => navigator.clipboard.writeText(x), t);
    p.paste = async t => { await p.copy(t); await p.click('.ws [data-act=ntpaste]:visible'); await p.waitForSelector('.nt-ty'); await p.w(150); };
    p.add = async () => { await p.click('.nt-lay [data-act=ntapply]'); await p.w(o.calm ? 150 : 450); };
    p.shut = async () => { await p.locator('.nt-lay .nt-hd [data-act=ntx]').last().click(); await p.w(o.calm ? 100 : 400); };
    p.stack = () => p.$$eval('.ws .nt-ly', e => e.map(x => (x.querySelector('.v') || { textContent: '+' }).textContent.trim()).join(' '));
    p.kinds = () => p.$$eval('.nt-ty', e => e.map(x => { const s = x.querySelector('select'); return s.options[s.selectedIndex].text + ' ' + x.querySelector('b').textContent; }).join(', '));
    p.B = f => p.evaluate(new Function('return (' + f + ')(AX.bwx.B)'));
    return p;
  };
  const saved = async title => (await q(`select id, title, data, duration, correct_marks, wrong_marks, free_preview, opens_at, closes_at, result_at from cbt_private.tests where title = $1`, [title]))[0];
  const savedHi = async id => (await q(`select * from cbt_private.test_hi where test_id = $1`, [id]))[0];
  try {
    if (!PART || PART === '1') {   // six files → mistakes → published, and again
      const p = await open({ clip: true });
      await p.neu(); ok(await p.$$eval('.ws .nt-tab', e => e.map(x => x.childNodes[0].textContent).join()) === 'Paper,Check,Publish', 'three pages');
      ok(await p.$('.ws [data-act=imp]') === null && await p.$('.ws .bw-nav') === null && await p.n('#nt-t') === 0, 'the old pages and the extra answer box are gone');
      ok(await p.stack() === '+ + + + +', 'five empty sheets'); await p.shot('b1'); await p.fill('#bd-title', 'Phone Test A');
      await p.c('[data-act=ntset]'); await p.w(400); await p.click('[data-act=ntdur][data-v="60"]'); await p.click('[data-k=duration][data-d="5"]'); ok(await p.inputValue('#nt-i-duration') === '65', 'time: 1 h and five minutes more'); await p.click('[data-act=ntdur][data-v="60"]');
      await p.click('[data-k=wrong][data-d="-1"]'); await p.click('[data-k=wrong][data-d="-1"]'); ok(await p.inputValue('#nt-i-wrong') === '0', 'minus marks: never below 0'); await p.click('label.sw:has([data-m=free_preview])'); await p.shot('b2'); await p.shut(); ok(/^.*1 h ?\+4, no minus ?Free preview/.test(await p.t('.nt-cs')), 'the settings are written under the name');
      const F = sixFiles({ bad: 1 }), list = Object.keys(F).map(k => ['PhoneTest_' + k, F[k]]).reverse();
      await p.files('.ws>.nt-dk [data-act=ntfiles]', list); ok(await p.kinds() === 'English questions 20, Hindi questions 19, Answer key 19, English solutions 20, Hindi solutions 20, Hindi answer key 20', 'six files at once, last one first: each one is recognised');
      ok(/Not in the file: 12/.test(await p.t('.nt-ty:nth-of-type(2)')) && /Not in the file: 16/.test(await p.t('.nt-ty:nth-of-type(3)')), 'it says which numbers are missing'); await p.shot('b3'); await p.add();
      ok(await p.stack() === '20 19/20 20 20 20', 'all five sheets are filled; one missing answer came from the solutions'); ok(await p.t('#nt-oc') === '20 of 20' && await p.n('.nt-or .on') === 20 && await p.n('.nt-or.df') === 1, 'the answer sheet is inked, question 9 is marked'); await p.shot('b4');
      ok(await p.B('b => b.Q[15].answer') === 1 && await p.B('b => b.Q.filter(q => /^So option|^Answer/.test(q.explanation)).length') === 0, 'answer letters are not left in front of the solutions');
      await p.click('.nt-tab[data-s="5"]'); await p.w(400); const heads = await p.$$eval('.nt-mk h3', e => e.map(x => x.textContent)); ok(['Answer and solution do not match', 'Hindi key is different', 'Same option twice', 'Numbers differ in Hindi', 'Hindi is missing'].every(x => heads.includes(x)), 'Check finds all five kinds of mistakes: ' + heads.join(', ')); await p.shot('b5');
      const badge = async () => +(await p.t('.nt-tab b')); const n0 = await badge();
      await p.c('.nt-mk [data-act=ntsay][data-f^="key|2"]'); await p.w(700); ok(await p.B('b => b.Q[2].answer') === 1 && await badge() === n0 - 1, 'one tap takes the answer of the solution');
      await p.c('.ws-top [data-act=ntundo]'); await p.w(500); ok(await p.B('b => b.Q[2].answer') === 2 && await badge() === n0, 'Undo takes it back'); await p.c('.nt-mk [data-act=ntsay][data-f^="key|2"]'); await p.w(700);
      await p.c('.nt-mk [data-act=ntfine][data-f^="hikey|8"]'); await p.w(700); ok(await badge() === n0 - 2, '“It’s fine” hides a finding');
      // the editor: straight to the faulty box, everything saves itself
      await p.c('.nt-mk [data-act=ntopen][data-f^="num|4"]'); await p.w(500); ok(/^Question 5 of 20/.test(await p.t('.nt-ed h2')) && await p.n('.nt-ed [data-e=ho2].mk') === 1, 'a tap opens the question at the faulty Hindi option'); await p.shot('b6');
      await p.fill('.nt-ed [data-e=ho2]', '30 m/s'); await p.w(700); ok(await p.n('.nt-ed .nt-bn') === 0, 'the warning goes when it is right'); await p.c('.nt-ed [data-act=enext]'); await p.w(500); ok(await p.B('b => b.Q[4].hi.options[2]') === '30 m/s' && !/Question 5 /.test(await p.t('.nt-ed h2')), 'Next mistake saves and goes on: ' + await p.t('.nt-ed h2'));
      await p.goBack(); await p.w(400); ok(await p.$('.nt-lay') === null && await p.$('.ws') !== null, 'the phone’s Back closes only the editor');
      await p.c('.nt-nu [data-act=ntopen], .nt-mk [data-act=ntopen][data-f^="nohi|11"]'); await p.w(500); await p.fill('.nt-ed [data-e=hq]', 'सोडियम के बाहरी कोश में कितने इलेक्ट्रॉन हैं? (स्थिति 12)'); for (let i = 0; i < 4; i++) await p.fill('.nt-ed [data-e=ho' + i + ']', ['1', '2', '7', '8'][i]); await p.shut(); ok(await p.B('b => b.Q[11].hi.options[3]') === '8', 'Hindi typed in the editor is kept on closing');
      for (let i = 0; i < 12 && await p.n('.nt-mk:not(.tip) [data-act=ntfine]'); i++) { await p.c('.nt-mk:not(.tip) [data-act=ntfine]'); await p.w(420); } await p.w(300); ok(/No mistakes found/.test(await p.t('.nt-ok')) && await p.t('.nt-tab b') === '', 'when all is settled it says so');
      await p.tab(2); ok(/Everything is ready/.test(await p.t('.nt-all')), 'Publish: everything is ready'); await p.shot('b7');
      await p.c('[data-act=publish]'); await p.waitForSelector('.ws .nt-stp'); await p.shot('b8'); ok(await p.t('.nt-stp') === 'Published', 'the stamp lands');
      const t = await saved('Phone Test A'), h = t && await savedHi(t.id);
      ok(t && t.data.length === 20 && t.data[2].answer === 1 && t.data[1].options[2] === 'Work' && /Use the definition/.test(t.data[0].explanation) && !JSON.stringify(t.data).match(/"(hk|sa|ok)"/), 'saved: questions, answers, solutions, no helper fields'); ok(h && JSON.stringify(h).includes('स्थिति 12') && JSON.stringify(h).includes('परिभाषा'), 'saved: Hindi questions and solutions');
      ok(t && +t.duration === 60 && +t.correct_marks === 4 && +t.wrong_marks === 0 && t.free_preview === true && !t.closes_at, 'saved: 1 h, +4, 0, free preview, any time');
      await p.c('[data-act=pubDone]'); await p.w(400); ok(await p.$('.ws') === null, 'Done closes it');
      // the published test again: live; what changes during the upload stays a draft
      await p.neu(t.id); ok(await p.inputValue('#bd-title') === 'Phone Test A' && await p.stack() === '20 20 20 20 20', 'the saved test opens again, complete'); await p.w(400); ok(await p.t('.nt-tab b') === '', 'what was marked as fine stays so');
      await p.tab(2); await p.c('[data-act=ntway][data-v=live]'); await p.w(600); ok(await p.n('.nt-dt .dtf') === 3, 'Live shows start, end and result'); await p.shot('b9');
      await p.$eval('.ws [data-act=publish]', e => { e.click(); e.click(); }); const cf = p.locator('.ov .modal .btn.pri, .ov .modal [data-yes]'); await p.w(500); ok(await p.$$eval('.ov', e => e.length) <= 1, 'pressed twice: asked once'); if (await cf.count()) await cf.first().click(); await p.waitForSelector('.ws .nt-stp'); ok(await p.t('.nt-stp') === 'Updated', 'one update'); 
      const u = await saved('Phone Test A'); ok(u.closes_at && u.result_at && u.data.length === 20 && u.id === t.id && (await q(`select count(*)::int n from cbt_private.tests where title = 'Phone Test A'`))[0].n === 1, 'the same test is live now, questions kept');
      await p.c('[data-act=pubNew]'); await p.waitForSelector('.ws #bd-title'); await p.w(500); ok(await p.$('.ws.nt .nt-ly') !== null && await p.inputValue('#bd-title') === '', 'Make another test opens a new one and stays open'); ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
    }
    if (!PART || PART === '2') {   // paste, small phone, long paper, undo, replace, several papers, draft
      const p = await open({ w: 360, h: 740, calm: true, clip: true });
      await p.neu(); await p.fill('#bd-title', 'Phone Test B: Physics and Chemistry full syllabus major test'); await p.w(100); ok(await p.wide(), '360 px: the first page fits'); await p.c('[data-act=ntset]'); await p.w(150); ok(await p.wide(), '360 px: Settings fit'); await p.shut();
      await p.paste(BIG); ok(await p.kinds() === 'English questions 90', 'Paste reads the copied text: 90 questions'); ok(/Something is empty in 12/.test(await p.t('.nt-ty')), 'it says that something is empty in 12'); ok(await p.wide(), '360 px: the list of texts fits');
      await p.click('.nt-lay [data-act=ntpaste]'); await p.w(200); ok(await p.n('.nt-ty') === 2, 'the same text again is a second one'); await p.click('.nt-ty:nth-of-type(2) [data-act=ntdrop]'); await p.w(100);
      await p.add(); ok(await p.stack() === '90 + + + +' && /Physics 45, Chemistry 45/.test(await p.t('.nt-ly')), 'added, with its subjects');
      await p.paste([...Array(90)].map((_, i) => (i + 1) + '-' + (i % 4 + 1)).join(', ')); ok(await p.kinds() === 'Answer key 90', 'a pasted key is recognised'); await p.add(); await p.shot('s1');
      ok(await p.t('#nt-oc') === '90 of 90' && await p.n('.nt-or') === 40 && await p.$$eval('.ws .nt-op button', e => e.map(x => x.textContent).join()) === '1–40,41–80,81–90', 'long paper: the sheet has pages of 40'); ok(await p.wide(), '360 px: the answer sheet fits'); await p.c('[data-act=ntpg][data-p="2"]'); ok(await p.n('.nt-or') === 10, 'the last page has 10'); await p.c('[data-act=ntb][data-i="89"][data-j="3"]'); ok(await p.B('b => b.Q[89].answer') === 3, 'a tap on a bubble sets the answer');
      // Hindi for some questions only: the rest stays, and one Undo takes back only that
      await p.paste('हिंदी प्रश्न\n' + [3, 4, 5].map(i => `${i}. पेपर का प्रश्न संख्या ${i} क्या है?\n(अ) एक (ब) दो (स) तीन (द) चार`).join('\n')); ok(await p.kinds() === 'Hindi questions 3', 'three Hindi questions'); await p.add(); ok(await p.stack() === '90 3/90 90 + +' && await p.B('b => !b.Q[0].hi && /3/.test(b.Q[2].hi.q)'), 'they go to 3, 4 and 5');
      await p.paste('हिंदी प्रश्न\n6. पेपर का प्रश्न संख्या 6 क्या है?\n(अ) एक (ब) दो (स) तीन (द) चार\n7. पेपर का प्रश्न संख्या 7 क्या है?\n(अ) एक (ब) दो (स) तीन (द) चार'); await p.add(); ok(await p.stack() === '90 5/90 90 + +', 'more Hindi is added to it, nothing is lost'); await p.c('[data-act=ntundo]'); await p.w(150); ok(await p.stack() === '90 3/90 90 + +', 'one Undo takes back the last text only');
      await p.click('.nt-ly[data-ly=qhi]'); await p.w(200); ok(/3 of 90/.test(await p.t('.nt-hd p')) && await p.wide(), '360 px: one sheet opens and fits'); await p.click('[data-act=ntempty]'); await p.w(200); ok(await p.stack() === '90 + 90 + +', 'one kind can be emptied'); await p.c('[data-act=ntundo]'); await p.w(150);
      await p.tab(1); ok(/12/.test(await p.t('.nt-mk')) && await p.wide(), '360 px: Check fits'); await p.shot('s2'); await p.c('[data-act=ntview][data-v=all]'); await p.w(200); ok(await p.n('.qcard') === 20 && await p.wide(), 'all questions, 20 on a page');
      await p.fill('#bq-find', 'number 77'); await p.w(400); ok(await p.n('.qcard') === 1, 'search finds one'); await p.fill('#bq-find', ''); await p.w(300);
      await p.c('[data-act=nttools]'); await p.w(100); await p.pop('Select several'); ok(await p.$('.ws .bq-bulk') !== null && await p.$('.ws .qck') !== null, 'several can be selected'); await p.c('[data-act=seldone]');
      // replace
      await p.c('[data-act=nttools]'); await p.w(100); await p.pop('Replace some questions'); ok(await p.isDisabled('[data-act=rpgo]'), 'Replace waits for numbers and text'); await p.fill('#nt-rt', '12. Which gas do plants take in?\n(A) O2 (B) CO2 (C) N2 (D) H2\nAnswer: B\nSolution: Used in photosynthesis.\n30. Which gas do we breathe out?\n(A) O2 (B) CO2 (C) N2 (D) H2\nAnswer: B'); await p.w(1000);
      ok(await p.inputValue('#nt-rn') === '12, 30' && /Replace 2 questions/.test(await p.t('[data-act=rpgo]')) && await p.wide(), 'the numbers come from the text: ' + await p.inputValue('#nt-rn') + ' | ' + await p.t('.nt-lay .nt-bd')); await p.shot('s3'); await p.fill('#nt-rn', '12, 30, 31'); await p.press('#nt-rn', 'Tab'); await p.w(150); ok(await p.isDisabled('[data-act=rpgo]'), 'three numbers for two questions: not allowed'); await p.fill('#nt-rn', '12, 30'); await p.press('#nt-rn', 'Tab'); await p.w(150); await p.click('[data-act=rpgo]'); await p.w(500);
      ok(await p.B('b => /plants/.test(b.Q[11].q) && b.Q[11].answer === 1 && /photosynthesis/.test(b.Q[11].explanation) && /breathe/.test(b.Q[29].q) && b.Q.length === 90'), 'both are replaced, the numbers stay'); await p.c('.ws-top [data-act=ntundo]'); await p.w(200); ok(await p.B('b => /number 12/.test(b.Q[11].q) && /number 30/.test(b.Q[29].q)'), 'Undo brings the old ones back');
      // editor: new, duplicate, delete, undo
      await p.c('[data-act=qadd]'); await p.w(200); ok(/New question of 91/.test(await p.t('.nt-ed h2')) && await p.wide(), 'a new question; the editor fits'); await p.shut(); ok(await p.B('b => b.Q.length') === 90, 'an empty new question is not kept'); await p.c('[data-act=qadd]'); await p.w(150); await p.fill('.nt-ed [data-e=q]', 'Typed by hand?'); await p.click('.nt-eo:nth-of-type(2) .b'); await p.fill('.nt-ed [data-e=o0]', 'yes'); await p.shut(); ok(await p.B('b => b.Q.length === 91 && b.Q[90].q') === 'Typed by hand?', 'a typed one is added');
      await p.c('[data-act=qedit]'); await p.w(150); await p.click('[data-act=emenu]'); await p.w(100); await p.pop('Delete'); ok(await p.B('b => b.Q.length') === 90, 'delete in the editor'); await p.click('[data-act=eundo]'); await p.w(150); ok(await p.B('b => b.Q.length') === 91, '… and undo there'); await p.click('[data-act=enav][data-d="1"]'); await p.w(100); ok(/Question 2 of 91/.test(await p.t('.nt-ed h2')), 'next question'); await p.shut();
      // a second paper: after, or instead
      await p.tab(0); await p.paste(PAPER); ok(await p.n('.nt-ra') === 3 && /Add after question 91/.test(await p.t('.nt-ra.on')), 'a second paper is added after the first one, or replaces it'); await p.click('.nt-ra[data-v=all]'); await p.w(100); await p.add(); ok(/^5 /.test(await p.stack()) && await p.B('b => b.Q.length') === 5, 'the whole paper replaced'); await p.c('[data-act=ntundo]'); await p.w(150); ok(await p.B('b => b.Q.length') === 91, 'Undo: the long paper is back');
      // text that waits, the draft
      await p.paste('Some notes that are not a paper at all, only words in a line'); ok(await p.isDisabled('[data-act=ntapply]') && /What is this/.test(await p.t('.nt-ty')), 'an unknown text asks what it is'); await p.shut(); ok(/not added yet/.test(await p.t('.nt-pg')), 'a text that waits is shown on the page'); await p.tab(2); ok(/1 text not added yet/.test(await p.t('.nt-iss')) && !(await p.isDisabled('.ws [data-act=publish]')), '… and before publishing, which it does not block'); ok(await p.wide(), '360 px: Publish fits'); await p.shot('s4');
      await p.tab(0); await p.w(900); await p.c('[data-act=close]'); await p.w(300); await p.goBack(); await p.w(200); ok(await p.$('.ws') !== null && !(await p.evaluate(() => !!AX.ui.top())), 'Back answers “keep editing”'); await p.goBack(); await p.w(300); await p.locator('.modal .btn.pri, .modal [data-yes]').first().click(); await p.w(400); ok(await p.$('.ws') === null && !(await p.evaluate(() => document.body.classList.contains('nt-on'))), 'Back asks, then closes with a draft');
      await p.neu(); ok(/Go on with your last test/.test(await p.t('.nt-pg')), 'a new test offers the unfinished one'); await p.c('[data-act=ntold]'); await p.w(500); ok(await p.B('b => b.Q.length') === 91 && /not added yet/.test(await p.t('.nt-pg')), 'it opens with everything, also the waiting text'); ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
    }
    if (!PART || PART === '3') {   // other looks, downloads read again, view only, preview
      const p = await open({ clip: true, calm: true }); await p.neu(); await p.fill('#bd-title', 'Phone Test C'); const F = sixFiles(); await p.files('.ws>.nt-dk [data-act=ntfiles]', Object.keys(F).map(k => [k, F[k]])); await p.add(); ok(await p.stack() === '20 20 20 20 20', 'a clean paper'); const before = await p.B('b => JSON.stringify(b.Q.map(q => [q.q, q.options, q.answer, q.explanation, q.hi]))');
      // a new text for the same paper: Hindi, answers and solutions stay
      await p.files('.ws>.nt-dk [data-act=ntfiles]', [['1.txt', F['1_Questions_English.txt'].replace('A stone is dropped', 'A ball is dropped')]]); ok(/Change only the text/.test(await p.t('.nt-ra.on')), 'the same number of questions: only the text changes'); await p.add(); ok(await p.stack() === '20 20 20 20 20' && await p.B('b => /^A ball/.test(b.Q[0].q) && b.Q[0].answer === 2'), 'Hindi, answers and solutions stay'); await p.c('[data-act=ntundo]'); await p.w(150);
      await p.c('.ws-top [data-act=nteye]'); await p.w(150); ok(/A stone/.test(await p.t('.nt-pv .q')) && await p.n('.nt-pv .on') === 0, 'as a student: no answer is shown'); await p.c('[data-act=pvl]'); ok(/पत्थर/.test(await p.t('.nt-pv .q')), 'in Hindi'); await p.c('[data-act=pvk]'); ok(await p.n('.nt-pv .nt-po.on') === 1 && /परिभाषा/.test(await p.t('.nt-pv .nt-bd')), 'then the answer and the solution'); await p.c('[data-act=pvn][data-d="1"]'); ok(/Physics 2|Question 2/.test(await p.t('.nt-pv h2')), 'next'); await p.shut();
      await p.tab(1); await p.c('[data-act=ntview][data-v=all]'); await p.w(150); await p.c('[data-act=nttools]'); await p.w(100); const [dl] = await Promise.all([p.waitForEvent('download'), p.pop('Download as a TXT file')]); const txt = fs.readFileSync(await dl.path());
      await p.c('[data-act=nttools]'); await p.w(100); await p.pop('Delete all questions'); await p.locator('.modal .btn.danger, .modal [data-yes]').first().click(); await p.w(200); ok(await p.B('b => b.Q.length') === 0, 'delete all'); await p.tab(0); await p.files('.ws>.nt-dk [data-act=ntfiles]', [[dl.suggestedFilename(), txt]]); ok(await p.n('.nt-ty') >= 5, 'the downloaded TXT holds all parts: ' + await p.kinds()); await p.add(); const now = await p.B('b => JSON.stringify(b.Q.map(q => [q.q, q.options, q.answer, q.explanation, q.hi]))'), at = [...now].findIndex((c, i) => c !== before[i]); ok(now === before, 'and gives the same paper again' + (now === before ? '' : ': ' + now.slice(Math.max(0, at - 60), at + 60) + '  <>  ' + before.slice(Math.max(0, at - 60), at + 60)));
      // turned, dark: the sheets go, the work stays
      await p.click('.nt-ly[data-ly=qen]'); await p.w(100); await p.setViewportSize({ width: 1000, height: 700 }); await p.w(400); ok(await p.$('.ws.nt') === null && await p.$('.ws .nt-lay,.ws .nt-mesh,.ws .nt-dk') === null && await p.$('.ws .bw-h') !== null, 'turned wide: the computer page, nothing of the phone page left'); await p.setViewportSize({ width: 412, height: 915 }); await p.w(400); ok(await p.$('.ws.nt .nt-mesh') !== null && await p.$('.ws.nt .nt-dk') !== null && await p.B('b => b.Q.length') === 20, 'back again: the phone page with everything'); await p.keyboard.press('Escape'); await p.w(300); ok(await p.evaluate(() => !!AX.ui.top()), 'Escape asks before closing'); ok(!p.errs.length, 'no page errors ' + p.errs.join(' | ')); await p.context().close();
      for (const o of [{ w: 1366, h: 850, n: 'computer' }, { theme: 'dark', n: 'dark phone' }]) { const d = await open(o); await d.neu(); ok(await d.$('.ws.nt') === null && await d.$('.nt-tabs,.nt-mesh,.nt-dk') === null && !(await d.evaluate(() => document.body.classList.contains('nt-on'))) && /Test details/.test(await d.t('.bw-h h2')), o.n + ': the earlier page'); await d.fill('#bd-title', 'Old look ' + o.n); await d.evaluate(() => AX.bwx.go(2)); await d.w(200); ok(await d.$('.ws [data-act=imp]') !== null, o.n + ': its import buttons'); ok(!d.errs.length, o.n + ': no page errors ' + d.errs.join(' | ')); await d.context().close(); }
    }
  } catch (e) { console.log('FAIL stopped: ' + e.message.slice(0, 500) + (e.stack.match(/builder_phone\.js:\d+/) || [''])[0]); fails++; }
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); await br.close(); server.close(); await db.end(); process.exit(fails ? 1 : 0);
})();
