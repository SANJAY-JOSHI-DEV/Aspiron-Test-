// Admin → question import window (cx/m-import.js): paste first, live preview, problems, quick fixes, answer key, Hindi pairing.
// By hand (not in CI):  E2E_PORT=8802 node tests/e2e/import_paste.js   (needs the throw-away test database, see tests/db/build.sh)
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

const PAPER3 = '1. Which of these is a scalar quantity?\n(A) Force (B) Velocity (C) Work (D) Momentum\n2. The SI unit of power is\n(A) Joule (B) Watt (C) Newton (D) Pascal\n3. Which organelle makes ATP?\n(A) Ribosome (B) Mitochondria (C) Golgi (D) Nucleus\n';
const SHOT = path.join(__dirname, 'shots');

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"9.9.9.7","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  fs.mkdirSync(SHOT, { recursive: true });
  const br = await chromium.launch();
  for (const vw of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const phone = vw.width < 500, tag = vw.width + 'px: ';
    for (const theme of phone ? ['light'] : ['light', 'dark']) {
      const ctx = await br.newContext({ viewport: vw });
      await ctx.addInitScript(t => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', JSON.stringify(t)); } catch (e) {} }, theme);
      const page = await ctx.newPage(), errs = [];
      page.on('pageerror', e => errs.push(e.message)); page.on('dialog', d => d.accept());
      await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
      await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
      await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
      await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
      const open = async opts => { await page.evaluate(o => { window.__r = undefined; AX.importQuestions(o).then(r => { window.__r = r; }); }, opts || {}); await page.waitForSelector('#im-raw'); await page.waitForTimeout(150); };
      const count = () => page.$$eval('#im-list .imq', e => e.length);
      const T = async s => (await page.textContent(s)) || '';
      const tab = async v => { if (phone) await page.click(`#im-tabs [data-v=${v}]`); };

      // 1. paste 3 questions + the key → preview shows 3, all answered, Add inserts 3
      await open({ existing: 0 });
      ok(await page.isVisible('#im-raw') && await page.$('#im-dz') === null, tag + 'opens on the paste box (no tiles, no review step)');
      await page.fill('#im-raw', PAPER3); await page.fill('#im-key', '1. C  2. B  3. B'); await page.waitForTimeout(600);
      await tab('prev');
      ok(await count() === 3, tag + 'live preview shows 3 questions');
      ok(/3\/3 answered/.test(await T('#im-ph')), tag + 'answer key: 3/3 answered (' + (await T('#im-ans')) + ')');
      ok(/3 questions\s*·\s*3 with answers\s*·\s*0 problems/.test((await T('#im-sum')).replace(/\s+/g, ' ')), tag + 'summary bar: 3 questions · 3 with answers · 0 problems (' + (await T('#im-sum')).replace(/\s+/g, ' ') + ')');
      ok(/Add 3 questions/.test(await T('[data-act=add]')), tag + 'primary button says Add 3 questions');
      await page.screenshot({ path: path.join(SHOT, `import_${vw.width}_${theme}_ok.png`) });
      await page.click('[data-act=add]'); await page.waitForTimeout(600);
      const r = await page.evaluate(() => window.__r);
      ok(r && r.questions.length === 3 && r.mode === 'append' && r.json === false && r.meta && 'title' in r.meta, tag + 'Add returns {questions:3, mode, meta, json}');
      ok(r && r.questions.map(x => x.answer).join() === '2,1,1' && r.questions[0].options[2] === 'Work', tag + 'answers from the key (C,B,B) and the options are right');
      await open({});
      ok((await page.inputValue('#im-raw')) === '', tag + 'after Add the box is empty again');
      await page.keyboard.press('Escape'); await page.click('.modal [data-close]').catch(() => {});

      // 2. problems: missing option, no key, duplicate number, jump + quick fixes in the card, tap to answer, leave out
      await page.waitForTimeout(250);
      await open({ existing: 2 });
      ok(/Add after them/.test(await T('#im-mode')), tag + 'append / replace choice kept');
      await page.fill('#im-raw', '1. Which is a vector?\n(A) Mass (B) Speed (C) Velocity (D)\n2. Unit of work?\n(A) Joule (B) Watt (C) Newton (D) Pascal\n3. Third question here?\n(A) a (B) b (C) c (D) d (E) e\n4. Fourth one?\n(A) p (B) q (C) r (D) s\n5. Fifth one?\n(A) p (B) q (C) r (D) s\n5. Fifth again?\n(A) p (B) q (C) r (D) s\n'); await page.waitForTimeout(600);
      await tab('prev');
      const pt = await T('#im-ph');
      ok(await page.$('#imq-0.bad') !== null && /Option D missing/.test(await T('#imq-0')), tag + 'question 1 is marked: Option D missing');
      ok(/5 options/.test(await T('#imq-2')), tag + 'question 3 is marked: 5 options');
      ok(/appears twice/.test(await T('#im-list')), tag + 'duplicate number is marked');
      ok(/0\/\d+ answered/.test(pt) && /No answer/.test(await T('#imq-1')), tag + 'no key: 0 answered, "No answer" on the cards');
      await page.click('#im-ph [data-act=jump]'); await page.waitForTimeout(200);
      ok(await page.$('#imq-0.flash') !== null, tag + 'a problem chip jumps to its card');
      await page.click('#imq-1 .op[data-j="1"]'); await page.waitForTimeout(100);
      ok(await page.$('#imq-1 .op.key[data-j="1"]') !== null && /1\/\d+ answered/.test(await T('#im-ph')), tag + 'tapping an option sets the answer and the count moves');
      await page.click('#imq-0 [data-act=edit]'); await page.fill('#imq-0 [data-act=fo][data-j="3"]', 'Force'); await page.click('#imq-0 [data-j="2"][data-act=setans]'); await page.click('#imq-0 [data-act=edok]'); await page.waitForTimeout(100);
      ok(!/Option D missing/.test(await T('#imq-0')) && await page.$('#imq-0.bad') === null && await page.$('#imq-0 .op.key[data-j="2"]') !== null, tag + 'inline fix: option D typed, answer C set, the marker is gone');
      await page.click('#imq-3 [data-act=drop]'); await page.waitForTimeout(100);
      ok(/Left out/.test(await T('#imq-3')), tag + 'a question can be left out (and put back)');
      await page.screenshot({ path: path.join(SHOT, `import_${vw.width}_${theme}_problems.png`) });
      await tab('paste');
      await page.fill('#im-raw', '1. Which is a vector?\n(A) Mass (B) Speed (C) Velocity (D) Time\n'); await page.waitForTimeout(600);
      ok(/Force/.test(await T('#im-list')) === false, tag + 'quick fixes are dropped when the pasted text under them changes');
      await page.click('.modal [data-close]'); await page.waitForTimeout(250);
      // text kept between imports in the tab
      await open({}); ok((await page.inputValue('#im-raw')).startsWith('1. Which is a vector?'), tag + 'pasted text is kept for the next import');
      await page.click('.modal [data-close]'); await page.waitForTimeout(250);

      // 3. More sources menu holds PDF / Word / photo / old json
      await open({ existing: 0 });
      await page.click('#im-more'); await page.waitForTimeout(150);
      ok((await page.$$('#im-menu [data-act=pick]')).length === 4 && await page.isVisible('#im-menu'), tag + 'More sources: PDF, Word, Photo (OCR), old .json');
      await page.screenshot({ path: path.join(SHOT, `import_${vw.width}_${theme}_menu.png`) });
      await page.click('.modal .m-h h2'); await page.waitForTimeout(100);
      ok(!(await page.isVisible('#im-menu')), tag + 'the menu closes on an outside click');
      await page.click('.modal [data-close]'); await page.waitForTimeout(250);

      // 4. Hindi paper, paired with the English one
      const EN = ['Which of these is a scalar quantity?', 'The SI unit of power is', 'Which organelle makes ATP?'];
      await page.evaluate(() => { try { AX.imp.raw = ''; } catch (e) {} });
      await open({ lang: 'hi', noKey: true, en: EN, existing: 0 });
      ok(await page.$('#im-key') === null, tag + 'Hindi: no key box');
      await page.fill('#im-raw', 'प्रश्न 1. निम्न में से अदिश राशि कौन सी है?\n(अ) बल (ब) वेग (स) कार्य (द) संवेग\nप्रश्न 2. शक्ति का SI मात्रक है\n(अ) जूल (ब) वाट (स) न्यूटन (द) पास्कल\nप्रश्न 3. कौन सा अंगक ATP बनाता है?\n(अ) राइबोसोम (ब) माइटोकॉन्ड्रिया (स) गॉल्जी (द) केंद्रक\n'); await page.waitForTimeout(600);
      await tab('prev');
      ok(await count() === 3 && /English 2: The SI unit/.test(await T('#imq-1')), tag + 'Hindi: 3 questions, each next to its English one');
      ok(/Add Hindi to 3 questions/.test(await T('[data-act=add]')), tag + 'Hindi: button says Add Hindi to 3 questions');
      await page.screenshot({ path: path.join(SHOT, `import_${vw.width}_${theme}_hindi.png`) });
      await page.click('[data-act=add]'); await page.waitForTimeout(600);
      const h = await page.evaluate(() => window.__r);
      ok(h && h.questions.length === 3 && h.questions[1].options[1] === 'वाट' && h.questions[0].q.startsWith('निम्न'), tag + 'Hindi: returned questions are in the English order');
      ok(errs.length === 0, tag + 'no page errors ' + errs.join(' | '));
      await ctx.close();
    }
  }
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL IMPORT CHECKS PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
