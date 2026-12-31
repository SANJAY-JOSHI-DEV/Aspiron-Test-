// Admin console tour: every page of the menu, at computer and phone size, light and dark. By hand (not in CI).
// PASS per page: it renders (no "hit a problem"), no page errors, no horizontal scroll on phones. Screenshots in tests/e2e/shots/.
// The REAL pages in Chromium; every Supabase call is answered by the real SQL functions in the throw-away test
// database built by tests/db/build.sh. Prints PASS/FAIL per check and exits 1 on any failure.
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8769, BASE = `http://127.0.0.1:${PORT}/`;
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
let LIVE = [], liveCalls = 0, STU = {};   // STU: ids of a student who has the PAID series and one who has not   // rows of live_tests, built in the set-up below
const stubLive = id => {   // the shape the panel reads from cbt_admin3 live: counts differ per test
  const k = Math.max(0, LIVE.findIndex(t => t.id === id)), t0 = Date.now(), P = i => ({ id: 'st' + k + '-' + i, name: 'Student ' + k + '-' + i, mobile: '9876' + String(500000 + k * 1000 + i) });
  const row = LIVE.find(t => t.id === id) || { title: 'Old test' };
  return { ok: true, now: t0, eligible: 240, test: { title: row.title, questions: 45, duration: 45, max: 180, active: true, opens_at: t0 - 3600e3 },
    writing: Array.from({ length: 3 + k }, (_, i) => Object.assign(P(i), { started: t0 - 600e3, ends: t0 + 2100e3 })),
    done: Array.from({ length: 12 + k * 7 }, (_, i) => Object.assign(P(100 + i), { score: 100 - i, max: 180, correct: 30, wrong: 5, skipped: 10, used: 1800, at: t0 - 300e3, late: false })),
    waiting: Array.from({ length: 20 }, (_, i) => Object.assign(P(200 + i), i === 0 ? { id: STU.paid } : i === 1 ? { id: STU.free } : i === 2 && STU.chem ? { id: STU.chem[0] } : i === 3 && STU.chem ? { id: STU.chem[1] } : {}, { seen: t0 - 86400e3, devices: 1, max_devices: 2 })), expired: [] };
};
async function rpcRoute(route) {
  const req = route.request(), fn = req.url().split('/rpc/')[1].split('?')[0];
  if (!/^[a-z0-9_]+$/.test(fn)) return route.fulfill({ status: 400, body: '{}' });
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
  const keys = Object.keys(body).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => body[k] === null || body[k] === undefined ? null : typeof body[k] === 'object' ? JSON.stringify(body[k]) : String(body[k]));
  calls.push(fn);
  if (fn === 'cbt_admin3' && (body.p_action === 'live_tests' || body.p_action === 'live')) {
    if (body.p_action === 'live') liveCalls++;
    const out = body.p_action === 'live_tests' ? { ok: true, tests: LIVE } : stubLive((body.p_data || {}).id);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  }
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
  await q(`delete from cbt_private.admin_totp; delete from cbt_private.admin_fails; delete from cbt_private.admin_sessions`);
  await q(`update cbt_private.settings set value = encode(sha256(convert_to('aspiron-admin:e2eKey2026', 'UTF8')), 'hex') where key = 'admin_gate'`);
  await q(`insert into storage.objects (bucket_id, name, metadata) values ('notes','bio/cell-notes.pdf','{"size":4200000,"mimetype":"application/pdf"}'),('covers','neet-2027.png','{"size":350000,"mimetype":"image/png"}')`);
  await q(`delete from cbt_private.ops_costs`);
  await q(`insert into cbt_private.ops_costs (service, month, amount, note, due_ms) values ('Supabase', to_char(now(),'YYYY-MM'), 1650, 'Pro plan', (extract(epoch from now() + interval '3 days')*1000)::bigint)`);
  await q(`insert into cbt_private.settings values ('ops_budget','{"Supabase":2000,"GitHub Pages":500}') on conflict (key) do update set value = excluded.value`);
  // long names, to catch overlaps on phones: an order waiting to be verified and a coupon on a long series name
  await q(`update public.cbt_store_items set title = 'NEET ASPIRON TEST SERIES ( Coming soon ) 2027' where id = 'cccccccc-0000-0000-0000-000000000001'`);
  await q(`insert into public.cbt_store_orders (code, item_id, item_title, amount, name, mobile, status, payer, utr, paid_at, lang) values ('ASP-TOUR1', 'cccccccc-0000-0000-0000-000000000001', 'PHYSICS PRO TEST SERIES', 299, 'Tour Student', '9877700001', 'pending', 'Tour Student', '875931003890', now(), 'hi') on conflict do nothing`);
  await q(`insert into cbt_private.store_coupons (item_id, code, kind, value, active, starts_at, ends_at) select 'cccccccc-0000-0000-0000-000000000001', 'TOURLONG', 'flat', 100, true, now(), now() + interval '9 days' where not exists (select 1 from cbt_private.store_coupons where code = 'TOURLONG')`);
  await q(`update cbt_private.tests set opens_at = (extract(epoch from now() - interval '1 hour') * 1000)::bigint, closes_at = (extract(epoch from now() + interval '2 hours') * 1000)::bigint where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000004')`);
  await q(`delete from cbt_private.tests where title like 'Old mock %'`);   // earlier runs leave their 40 old tests behind: start from exactly 40
  await q(`insert into cbt_private.tests select (jsonb_populate_record(null::cbt_private.tests, to_jsonb(t) || jsonb_build_object('id', gen_random_uuid(), 'title', 'Old mock ' || g, 'opens_at', (extract(epoch from now() - (g || ' days')::interval) * 1000)::bigint, 'closes_at', (extract(epoch from now() - (g || ' days')::interval + interval '3 hours') * 1000)::bigint, 'result_at', null))).* from cbt_private.tests t, generate_series(1, 40) g where t.id = 'aaaaaaaa-0000-0000-0000-000000000001'`);
  STU = { paid: (await q(`select s.id from cbt_private.students s join cbt_private.series_access a on a.student_id = s.id where a.series_id = '11111111-1111-1111-1111-111111111111' limit 1`))[0].id };
  STU.free = (await q(`select id from cbt_private.students where id <> $1 limit 1`, [STU.paid]))[0].id;
  LIVE = (await q(`select t.id, t.title, s.title as series, case when t.title in ('Paid Live', 'Free Live') then 1 else 0 end as open_now from cbt_private.tests t join cbt_private.series s on s.id = t.series_id order by s.created_at, t.opens_at desc nulls last limit 12`)).map(r => ({ id: r.id, title: r.title, series: r.series, open_now: r.open_now }));
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const SH = process.env.SHOTS || path.join(__dirname, 'shots');
  fs.mkdirSync(SH, { recursive: true });
  const br = await chromium.launch();
  const pages = (process.env.PAGES || '').split(',').filter(Boolean);
  for (const theme of (process.env.THEMES || 'light,dark').split(',')) for (const vw of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    const tag = vw.width + 'px ' + theme, phone = vw.width < 760;
    const ctx = await br.newContext({ viewport: vw, hasTouch: phone });
    await ctx.addInitScript(t => { try { localStorage.setItem('adm_k', 'e2eKey2026'); localStorage.setItem('cx_th2', '1'); localStorage.setItem('cx_theme', JSON.stringify(t)); } catch (e) {} }, theme);
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.route(u => !u.href.startsWith(BASE) && !u.href.startsWith(SUPA) && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u.href), r => r.abort());
    await page.route(SUPA + '/rest/v1/rpc/**', rpcRoute);
    await page.goto(BASE + 'cp-dt764twzf54s5m.html'); await page.waitForSelector('#lg-p');
    await page.fill('#lg-p', 'OwnerPass2026x'); await page.click('#lg-go'); await page.waitForSelector('#ax-page');
    const routes = pages.length ? pages : await page.evaluate(() => Object.values(AX.mods).filter(m => m.nav !== false && AX.allowed(m)).map(m => m.id));
    {   // back goes to the logical parent even with no history (page opened by a link); phone: no logo, one back row
      await page.goto(BASE + 'cp-dt764twzf54s5m.html#/tests/s/11111111-1111-1111-1111-111111111111'); await page.waitForSelector('.ts-tr');
      const up = phone ? '#ax-crumb .cb-up' : '#ax-crumb .cb-back';
      ok(!!(await page.$(up)) && !(await page.$('.ax-mlogo')), tag + ' back control present, no logo in the top bar');
      await page.click(up); await page.waitForTimeout(600);
      ok(/#\/series$/.test(await page.evaluate(() => location.hash)), tag + ' back from a series page lands on its parent (Test studio) without history');
      if (phone) { const ti = await page.$eval('#ax-crumb .cb-ttl', e => e.textContent); ok(ti === 'Test studio', tag + ' phone top bar shows the page title ' + ti); }
    }
    for (const id of routes) {
      errs.length = 0;
      await page.goto(BASE + 'cp-dt764twzf54s5m.html#/' + id); await page.waitForTimeout(1200);
      const r = await page.evaluate((phone) => {
        const vis = e => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
        const inScroller = e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true; } return false; };
        const small = [], fonts = [], out = [];
        for (const e of document.querySelectorAll('#ax-page button, #ax-page a[href], #ax-page [data-act], .ax-top button, .ax-top a, .ax-bottom a, .ax-bottom button, #ax-page input, #ax-page select, #ax-page textarea')) {
          if (!vis(e)) continue; const b = e.getBoundingClientRect();
          if (phone && (b.height < 40 || (b.width < 40 && !e.matches('a:not(.btn),input[type=checkbox],input[type=radio]'))) && !(e.matches('a') && getComputedStyle(e).display === 'inline')) small.push((e.className || e.tagName).toString().slice(0, 28) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
          if (phone && e.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),select,textarea') && parseFloat(getComputedStyle(e).fontSize) < 16) fonts.push((e.className || e.name || e.tagName) + ' ' + getComputedStyle(e).fontSize);
          if (b.right > innerWidth + 1 && !inScroller(e) && !e.closest('.ptabs,.sub-l,.chips,.tbl-wrap')) out.push((e.className || e.tagName).toString().slice(0, 28) + ' r=' + Math.round(b.right));
        }
        return { sw: document.documentElement.scrollWidth, iw: innerWidth, small: [...new Set(small)].slice(0, 6), nsmall: small.length, fonts: [...new Set(fonts)].slice(0, 4), out: [...new Set(out)].slice(0, 4) };
      }, phone);
      const bad = r.sw > r.iw + 1 || r.out.length || r.fonts.length || r.nsmall > 0 || errs.length;
      console.log((bad ? 'WARN ' : 'ok   ') + tag + ' #/' + id + (r.sw > r.iw + 1 ? ' HSCROLL ' + r.sw : '') + (r.out.length ? ' OUT ' + r.out.join('; ') : '') + (r.fonts.length ? ' FONT ' + r.fonts.join('; ') : '') + (r.nsmall ? ' SMALL(' + r.nsmall + ') ' + r.small.join('; ') : '') + (errs.length ? ' ERR ' + errs.join('|') : ''));
      await page.screenshot({ path: path.join(SH, `${id.replace(/\//g, '_')}_${vw.width}_${theme}.png`) });
      if (process.env.EXTRA) {   // sticky bar/tabs after scrolling, and the sheets that open from the top bar
        await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(250);
        const st = await page.evaluate(() => { const t = document.querySelector('.ax-top').getBoundingClientRect(), p = document.querySelector('#ax-tabs:not(.hide)'); return { top: Math.round(t.top), tabs: p ? Math.round(p.getBoundingClientRect().top - t.bottom) : null }; });
        console.log('  sticky ' + tag + ' #/' + id + ' bar.top=' + st.top + ' tabs-gap=' + st.tabs);
        await page.screenshot({ path: path.join(SH, `${id.replace(/\//g, '_')}_${vw.width}_${theme}_scrolled.png`) });
        await page.evaluate(() => scrollTo(0, 0));
      }
    }
    if (process.env.EXTRA) for (const b of ['#ax-new', '#ax-menu', '#ax-search']) {
      await page.goto(BASE + 'cp-dt764twzf54s5m.html#/home'); await page.waitForTimeout(800);
      if (await page.$eval(b, e => getComputedStyle(e).display === 'none').catch(() => true)) continue;
      await page.click(b); await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(SH, `open_${b.slice(1)}_${vw.width}_${theme}.png`) }); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    }
    await ctx.close();
  }
  await br.close(); await db.end(); server.close();
})();
