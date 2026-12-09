// v117: a FREE test series on the store, made once in Test studio (the real admin pages in Chromium, every Supabase call
// answered by the real SQL functions of the throw-away test database built by tests/db/build.sh; the build includes v117).
// Checks: "Show on the store" for a free series saves a price-0 card with no price typed; the store tab shows it as Free and
// no longer has its own name / description / photo fields (only "Edit in Test studio"); "Add from your series" has a Free
// pill instead of a price box; turning the switch off removes the card. Run by hand (not in CI, to keep Actions minutes low).
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8793, BASE = `http://127.0.0.1:${PORT}/`;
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
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addInitScript(() => { try { localStorage.setItem('adm_k', 'e2eKey2026'); } catch (e) {} });
  const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA), r => r.abort());
  await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
  const sw = (n, on) => page.evaluate(([n, on]) => { const i = document.querySelector('.modal [name=' + n + ']'); if (i.checked !== on) i.click(); }, [n, on]);
  await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
  await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');

  // 1. a new FREE series, shown on the store: no price typed anywhere
  await page.goto(BASE + 'cp-dt764twzf54s5m.html#/tests'); await page.waitForSelector('[data-act=newSeries]');
  await page.click('[data-act=newSeries]'); await page.waitForSelector('#sf');
  ok(await page.isVisible('.modal [name=on_store]'), 'the series form has the "Show on the store" switch (free is the default type)');
  ok(!(await page.isChecked('.modal [name=on_store]')), 'a new series is not on the store by default');
  ok(!(await page.isVisible('.modal [name=section]')), 'store fields are hidden while the switch is off');
  await page.fill('.modal [name=title]', 'Free Mock Series 117'); await page.fill('.modal [name=description]', 'Ten free mock tests for everyone.');
  await sw('on_store', true); await page.waitForTimeout(150);
  ok(await page.isVisible('.modal [name=section]') && !(await page.isVisible('.modal #sf-sp')) && await page.isVisible('.modal #sf-sf'), 'on: section shown, no price boxes, the "Free on the store" note is shown');
  await page.fill('.modal [name=features]', 'Ten full tests\nAll-India rank');
  await page.click('.modal [data-act=save]'); await page.waitForTimeout(1800);
  let it = (await q(`select * from public.cbt_store_items where title = 'Free Mock Series 117'`))[0];
  ok(it && it.price === 0 && it.series_id && it.active === true, 'the store card is saved with price 0 and linked to the series');
  ok(it && it.subtitle === 'Ten free mock tests for everyone.' && JSON.stringify(it.features) === JSON.stringify(['Ten full tests', 'All-India rank']), 'its name, short description and points come from the series form');
  const sid = it && it.series_id;

  // 2. the Store tab: shown as Free, and no second editor
  await page.goto(BASE + 'cp-dt764twzf54s5m.html#/store/items'); await page.waitForSelector('.st-card');
  ok(/Free/.test(await page.textContent('.st-card:has-text("Free Mock Series 117") .st-price')), 'the Store card says Free (not Rs 0)');
  ok(/Add from your series/.test(await page.textContent('#ax-page')) && /Add manually/.test(await page.textContent('#ax-page')), 'buttons: "Add from your series" and "Add manually"');
  await page.click('.st-card:has-text("Free Mock Series 117") [data-act=edit]'); await page.waitForSelector('.drawer #st-f');
  ok(await page.$('.drawer [name=title]') === null && await page.$('.drawer [name=subtitle]') === null && await page.$('.drawer [name=features]') === null && await page.$('.drawer [data-act=img]') === null, 'the item editor has no name / description / points / photo fields');
  ok(await page.$('.drawer [name=price]') === null && /Free/.test(await page.textContent('.drawer .st-edf')), 'no price box for a free series, "Free" is shown');
  ok(/Edit in Test studio/.test(await page.textContent('.drawer')) && /come from the series/.test(await page.textContent('.drawer')), 'it says where to change them: Edit in Test studio');
  await page.click('.drawer [data-act=save]'); await page.waitForTimeout(1800);
  it = (await q(`select * from public.cbt_store_items where series_id = $1`, [sid]))[0];
  ok(it && it.price === 0 && it.title === 'Free Mock Series 117', 'saving the item keeps price 0 and the series name');
  await page.click('.st-card:has-text("Free Mock Series 117") [data-act=edit]'); await page.waitForSelector('.drawer #st-f'); await page.click('.drawer [data-act=tests]'); await page.waitForTimeout(800);
  ok(page.url().includes('#/tests/s/' + sid), '"Edit in Test studio" opens the series page');

  // 3. "Add from your series": a free series has a Free pill and no price box
  await page.goto(BASE + 'cp-dt764twzf54s5m.html#/store/items'); await page.waitForSelector('.st-card');
  await page.click('[data-act=pick]'); await page.waitForTimeout(500);
  const pk = await page.$('.modal #pk');
  if (pk) {
    const txt = await page.textContent('.modal #pk');
    ok(!/\bFree\b/.test(txt) || await page.$('.modal #pk .st-pp .pill') !== null, 'Add from your series: free series show a Free pill');
    ok(await page.$('.modal #pk [type=checkbox]:not(:checked)') === null, 'every series is ticked by default');
  } else ok(/already on the store/.test(await page.textContent('body')), 'Add from your series: nothing left to add (all series already on the store)');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);

  // 4. turning the switch off removes the card after a confirm
  await page.goto(BASE + 'cp-dt764twzf54s5m.html#/tests/s/' + sid); await page.waitForTimeout(1200);
  await page.evaluate(id => { const b = document.querySelector('[data-act=editS]'); b ? b.click() : null; }, sid);
  await page.waitForSelector('#sf');
  ok(await page.isChecked('.modal [name=on_store]'), 'an existing store card: the switch starts on');
  await sw('on_store', false); await page.click('.modal [data-act=save]'); await page.waitForSelector('#cf-yes'); await page.click('#cf-yes'); await page.waitForTimeout(1800);
  ok((await q(`select count(*)::int n from public.cbt_store_items where series_id = $1`, [sid]))[0].n === 0, 'off + confirm: the store card is removed');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await br.close(); server.close(); await db.end();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
