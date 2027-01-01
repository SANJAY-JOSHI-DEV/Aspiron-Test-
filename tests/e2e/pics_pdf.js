// Admin → test editor → Pictures PDF: one PDF of diagrams and match tables, each cut out and put into its own question, after a check list.
// By hand (not in CI):  PGDATABASE=e2e node tests/e2e/pics_pdf.js   (needs the throw-away test database, see tests/db/build.sh)
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8808, BASE = `http://127.0.0.1:${PORT}/`;
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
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
// 20 questions; the PDF is made here in the form of the Test Maker: two items per page, each under its number, no page border
const N = 20, FIG = [3, 7, 9, 12], Q = Array.from({ length: N }, (_, i) => ({ q: FIG.includes(i + 1) ? `Question ${i + 1}: study the figure and choose.` : i === 4 ? 'Question 5: match List-I with List-II.' : i === 7 ? 'Question 8: what does the graph show?' : `Question ${i + 1}: plain text only?`, options: ['a', 'b', 'c', 'd'], answer: i % 4, explanation: '', sec: '', img: null, oimg: [null, null, null, null], eimg: null }));
// every figure is one solid colour with charges Q1 and Q2 written in it, so the test can see which picture went where
const COL = { 3: [200, 30, 30], 7: [30, 140, 30], 9: [30, 30, 200], 12: [190, 120, 0], 0: [120, 0, 120] };
const fig = n => `<svg width="380" height="260" style="display:block;margin:auto"><rect x="2" y="2" width="376" height="256" fill="rgb(${COL[n]})"/><text x="60" y="130" font-size="13" fill="#fff">Q1</text><text x="290" y="130" font-size="13" fill="#fff">Q2</text></svg>`;
const TB = '<table><tr><th>List-I / सूची-I</th><th>List-II / सूची-II</th></tr><tr><td>A. Force</td><td>1. newton</td></tr><tr><td>B. Work</td><td>2. joule</td></tr></table>';
const it = (n, c) => `<div class="c">${n ? `<h3>Q${n} · प्रश्न ${n}</h3>` : ''}${c}</div>`, pg = (...a) => `<section>${a.join('')}</section>`;
const PDF = `<!doctype html><meta charset="utf-8"><style>body{margin:0;font-family:sans-serif}section{break-after:page}.c{height:125mm;overflow:hidden}h3{font-size:14pt;border-bottom:1.4px solid #c9a24a;margin:0 0 2mm}table{width:100%;border-collapse:collapse}td,th{border:1px solid #222;padding:8px;width:50%}</style>`
  + pg(it(3, fig(3)), it(5, TB)) + pg(it(7, fig(7)), it(9, fig(9))) + pg(it(9, TB), it(10, fig(12))) + pg(it(0, fig(0)), '') + pg(it(99, fig(0)), it(11, ''));

(async () => {
  await db.connect();
  await q(`select set_config('request.headers', '{"x-real-ip":"9.9.9.7","user-agent":"e2e"}', false)`);
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), mk = await br.newPage(); await mk.setContent(PDF);
  const buffer = await mk.pdf({ format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' } }); await mk.close();
  const id = (await q(`select id from cbt_private.tests order by id limit 1`))[0].id;
  for (const vw of [{ width: 1440, height: 900 }, { width: 390, height: 844 }].filter(v => !process.env.WIDTH || v.width === +process.env.WIDTH)) {
    await q(`update cbt_private.tests set data = $2, question_count = $3, title = 'Pictures test' where id = $1`, [id, JSON.stringify(Q), N]);
    const tag = vw.width + 'px: ', ctx = await br.newContext({ viewport: vw });
    await ctx.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', '"light"'); } catch (e) {} });
    const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (/Content Security/.test(m.text())) errs.push(m.text().slice(0, 200)); });
    await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA) && !/^(blob|data):/.test(u.href), r => r.abort());
    await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
    await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
    await page.evaluate(id => AX.openTest(id, { step: 'check' }), id); await page.waitForSelector('[data-act=picspdf]'); await page.waitForTimeout(400); calls = [];
    const up = async () => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act=picspdf]')]); await fc.setFiles({ name: 'Diagrams.pdf', mimeType: 'application/pdf', buffer }); await page.waitForSelector('#dg-l', { timeout: 30000 }); await page.waitForTimeout(300); };
    await up();
    const val = () => page.$$eval('#dg-l input[type=number]', e => e.map(x => x.value).join()), card = n => page.textContent('#dg-' + n), top = () => page.textContent('#dg-h');
    ok(await val() === '3,5,7,9,9,10,,', tag + 'numbers read from the PDF, unknown ones left empty: ' + await val());
    ok(/more than one picture/.test(await card(3)) && /more than one picture/.test(await card(4)), tag + 'the same number twice is said');
    ok(/does not mention a figure/.test(await card(5)) && !/does not mention/.test(await card(1)), tag + 'a picture on a question without a figure is marked');
    ok(/No question number could be read/.test(await card(6)) && /PDF says Q99/.test(await card(7)), tag + 'no number, or one outside the test, is never guessed');
    const t = await top(); ok(/no picture for question 11/.test(t) && /have no picture: 8, 12/.test(t) && /5 questions will get a picture/.test(t), tag + 'what is missing is said: ' + t.trim().replace(/\s+/g, ' '));
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `pics_${vw.width}.png`) });
    ok(!(await page.$$('.qcard img')).length && !calls.length, tag + 'nothing is changed or sent before Add');
    await page.fill('#dg-n5', '12'); await page.press('#dg-n5', 'Tab'); await page.waitForTimeout(150);
    ok(!/does not mention/.test(await card(5)) && /have no picture: 8\./.test(await top()), tag + 'a corrected number is checked again');
    await page.click('[data-act=add]'); await page.waitForSelector('#bq-2 img'); await page.waitForTimeout(300);
    const got = await page.evaluate(async () => { const o = {}; for (const c of document.querySelectorAll('.qcard')) { const s = c.querySelector('img'); if (!s) continue; const i = new Image(); i.src = s.src; await i.decode(); const v = document.createElement('canvas'); v.width = i.naturalWidth; v.height = i.naturalHeight; const x = v.getContext('2d'); x.drawImage(i, 0, 0); o[+c.dataset.i + 1] = { w: v.width, h: v.height, c: [...x.getImageData(v.width >> 1, Math.min(v.height >> 1, 120), 1, 1).data].slice(0, 3), kb: Math.round(i.src.length / 1024) }; } return o; });
    const near = (a, b) => a && a.c.every((v, i) => Math.abs(v - b[i]) < 30);
    ok(Object.keys(got).join() === '3,5,7,9,12' && near(got[3], COL[3]) && near(got[7], COL[7]) && near(got[9], COL[9]) && near(got[12], COL[12]), tag + 'every picture is in its own question ' + JSON.stringify(got));
    ok(got[5].w > got[5].h * 3 && got[9].h > 470, tag + 'the match table is cut close, two pictures of Q9 are joined');
    ok(!calls.length, tag + 'reading and adding made no request');
    await page.click('text=Undo'); await page.waitForTimeout(300); ok(!(await page.$$('.qcard img')).length, tag + 'Undo takes them out again');
    await up(); await page.click('[data-on="5"]'); await page.waitForTimeout(150); await page.click('[data-act=add]'); await page.waitForSelector('#bq-2 img');
    await page.evaluate(id => AX.openTest(id, { step: 'publish' }), id); await page.waitForSelector('.bp-go'); await page.click('.bp-go'); await page.waitForSelector('.bp-done', { timeout: 20000 });
    const db1 = (await q(`select data from cbt_private.tests where id = $1`, [id]))[0].data.map((x, i) => x.img ? i + 1 : 0).filter(Boolean).join();
    ok(db1 === '3,5,7,9', tag + 'after Update the saved test has them (Q10 was unticked): ' + db1);
    ok(!errs.length, tag + 'no page errors ' + errs.join(' | ')); await ctx.close();
  }
  await br.close(); server.close(); await db.end(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
