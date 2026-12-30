// Admin → ⋮ of a test → Download as TXT: tick what is needed, all of it in one file, nothing left out, and no extra requests.
// By hand (not in CI):  PGDATABASE=e2e node tests/e2e/test_txt.js   (needs the throw-away test database, see tests/db/build.sh)
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8807, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const CP = require(path.join(ROOT, 'parser.js'));
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png' };
const db = new Client(), q = async (s, a) => (await db.query(s, a)).rows;
let fails = 0, calls = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let body = fs.readFileSync(f);
  if (p === '/cp-dt764twzf54s5m.html') { const s = body.toString(), a = s.indexOf('<script>(function(){'), b = s.indexOf('</script>', a); body = Buffer.from(s.slice(0, a) + s.slice(b + 9)); }   // test only: drop the admin key gate
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
});
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  calls.push(fn + ':' + (body.p_action || ''));
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k)), vals = keys.map(k => body[k] == null ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  try { const r = await q(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r[0].r) }); }
  catch (e) { return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: e.message }) }); }
}
// 180 questions, two subjects, line breaks, symbols, a picture, a question without an answer
const N = 180, Q = Array.from({ length: N }, (_, i) => ({ q: `English question ${i + 1}: value of x₂ + √${i} < 5 & H₂O?\nChoose the correct one:`, options: ['A', 'B', 'C', 'D'].map(l => `opt ${l}${i + 1} ×10⁻³`), answer: i === 6 ? null : i % 4, explanation: i === 9 ? '' : `Because of rule ${i + 1}.\nSo it is right.`, sec: i < 90 ? 'Physics' : 'Biology', img: i === 4 ? 'data:image/png;base64,iVBORw0KGgo=' : null, oimg: [null, null, null, null], eimg: null }));
const HI = Q.map((x, i) => ({ q: `हिंदी प्रश्न ${i + 1}: x₂ का मान क्या है?`, options: ['क', 'ख', 'ग', 'घ'].map(l => `विकल्प ${l}${i + 1}`), explanation: `नियम ${i + 1} के कारण।` }));

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"9.9.9.7","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(); let id = null;
  for (const vw of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const tag = vw.width + 'px: ', ctx = await br.newContext({ viewport: vw, acceptDownloads: true });
    await ctx.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', '"light"'); } catch (e) {} });
    const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA) && !u.href.startsWith('blob:'), r => r.abort());
    await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
    await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
    if (!id) {
      id = (await q(`select id from cbt_private.tests order by id limit 1`))[0].id;
      await q(`update cbt_private.tests set data = $2, question_count = $3, title = 'NEET Mock 1/2' where id = $1`, [id, JSON.stringify(Q), N]);
      const r = await page.evaluate(([id, data]) => AX.api.call('cbt_admin_lang', 'test_set', { id, data }), [id, HI]); ok(r.ok, 'Hindi saved ' + JSON.stringify(r).slice(0, 90));
    }
    await page.evaluate(() => AX.go('tests/all')); await page.waitForSelector(`[data-act=tMenu][data-id="${id}"]`);
    await page.click(`[data-act=tMenu][data-id="${id}"]`); await page.waitForTimeout(300); calls = [];
    await page.click('text=Download as TXT'); await page.waitForSelector('#tx-p'); await page.waitForTimeout(400);
    ok(calls.length === 2, tag + 'opening asks the server only for this test and its Hindi: ' + calls.join(', '));
    calls = [];
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `txt_${vw.width}.png`) });
    const only = async ids => { for (const b of await page.$$('#tx-p input')) await b.setChecked(ids.includes(await b.getAttribute('value'))); };
    const get = async ids => { await only(ids); const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=dl]')]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8').replace(/^\ufeff/, '') }; };
    const ALL = ['en', 'hi', 'key', 'hikey', 'sol', 'hisol'];
    ok((await page.$$('#tx-p input:checked')).length === 6, tag + 'six things, all ticked');
    const f = await get(ALL), has = s => f.text.includes(s);
    ok(/^NEET Mock 1 2 - Full test\.txt$/.test(f.name), tag + 'file name: ' + f.name);
    ok(Q.every((x, i) => has(`${i + 1}. ${x.q}`) && x.options.every(o => has(o)) && has(x.explanation)), tag + 'every English question, option and solution, letter for letter');
    ok(HI.every((x, i) => has(`${i + 1}. ${x.q}`) && x.options.every(o => has(o)) && has(x.explanation)), tag + 'every Hindi question, option and solution');
    ok((f.text.match(/^={48}\n.+\n={48}$/gm) || []).length === 6, tag + 'six headed parts in one file');
    ok(/question 7\./.test(await page.textContent('#tx-notes')) && /question 5\./.test(await page.textContent('#tx-notes')), tag + 'says what is missing: ' + (await page.textContent('#tx-notes')).trim());
    const t3 = await get(['en', 'hikey', 'sol']);
    ok((t3.text.match(/^={48}\n.+\n={48}$/gm) || []).length === 3 && /HINDI ANSWER KEY/.test(t3.text) && !/हिंदी प्रश्न/.test(t3.text) && t3.name === 'NEET Mock 1 2 - English questions + Hindi answer key + English solutions.txt', tag + 'three ticked → only those three: ' + t3.name);
    // one thing alone can be added back to a test
    const en = await get(['en']), key = await get(['key']), hi = await get(['hi']), sol = await get(['sol']), hs = await get(['hisol']), sq = s => s.replace(/\s+/g, ' ').trim();
    const A = CP.parse(en.text, key.text).questions;
    ok(A.length === N && A.every((x, i) => sq(x.q) === sq(Q[i].q + (Q[i].img ? ' [picture]' : '')) && x.options.join('|') === Q[i].options.join('|') && x.answer === Q[i].answer && x.sec === Q[i].sec), tag + 'the import reads the English file and key back the same');
    const H = CP.parse(CP.normHi(hi.text)).questions;
    ok(H.length === N && H.every((x, i) => sq(x.q) === HI[i].q + (Q[i].img ? ' [picture]' : '') && x.options.join('|') === HI[i].options.join('|')), tag + 'the import reads the Hindi file back the same');
    const E = CP.parseExplain(sol.text).map, EH = CP.parseExplain(CP.normHi(hs.text)).map;
    ok(Q.every((x, i) => (E[i + 1] || '') === x.explanation) && HI.every((x, i) => EH[i + 1] === x.explanation), tag + 'the import reads both solution files back the same');
    await only([]); ok(await page.isDisabled('[data-act=dl]'), tag + 'nothing ticked → no download');
    ok(!calls.length, tag + 'ticking and 7 downloads made no request (' + calls.length + ')');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    // the same window from inside the editor (nothing is loaded again)
    await page.evaluate(id => AX.openTest(id, { step: 'check' }), id); await page.waitForSelector('[data-act=qtools]'); await page.waitForTimeout(400); calls = [];
    await page.click('[data-act=qtools]'); await page.click('text=Download as TXT'); await page.waitForSelector('#tx-p');
    ok((await get(ALL)).text === f.text && !calls.length, tag + 'the editor gives the same file, without a request');
    ok(!errs.length, tag + 'no page errors ' + errs.join(' | ')); await ctx.close();
  }
  await br.close(); server.close(); await db.end(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
