// The Cloudflare build (scripts/build_site.js + wrangler.jsonc): dist/ holds only public files, the store pictures are
// files of the website, and a new visitor downloads NO store / banner / poster picture from Supabase. A picture that is
// changed after the build still comes from cbt_media. If Supabase does not answer, the build stops (the old site stays).
// Run by hand: PGDATABASE=e2e node tests/e2e/cloudflare_build.js   (SITE=http://… tests a running "wrangler dev" instead)
const { chromium } = require('playwright');
const { Client } = require('pg');
const { spawn } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), DIST = path.join(ROOT, 'dist');
const PORT = +process.env.E2E_PORT || 8781, API = PORT + 1, BASE = (process.env.SITE || `http://127.0.0.1:${PORT}`) + '/';
const SUPA = /SUPABASE_URL:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.css': 'text/css', '.html': 'text/html', '.js': 'application/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const db = new Client(); let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const PIC2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const ITEM = 'cccccccc-0000-0000-0000-000000000001', BAN = '11611611-0000-0000-0000-0000000e2e01';

let calls = [], down = false;
async function answer(fn, text) {
  if (!/^cbt_[a-z0-9_]+$/.test(fn) || down) return [503, '{}'];
  let b = {}; try { b = JSON.parse(text || '{}'); } catch (e) {}
  calls.push(fn === 'cbt_media' ? 'media:' + b.p_kind : fn);
  const keys = Object.keys(b).filter(k => /^p_[a-z0-9_]+$/.test(k));
  const vals = keys.map(k => b[k] == null ? null : typeof b[k] === 'object' ? JSON.stringify(b[k]) : String(b[k]));
  try {
    const r = await db.query(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    return [200, JSON.stringify(r.rows[0].r)];
  } catch (e) { return [404, JSON.stringify({ code: 'PGRST202', message: e.message })]; }
}
const api = http.createServer((q, s) => {
  let t = ''; q.on('data', d => t += d);
  q.on('end', async () => { const [c, b] = await answer(q.url.split('/rpc/')[1] || '', t); s.writeHead(c, { 'Content-Type': 'application/json' }); s.end(b); });
});
// a stand-in for Cloudflare: the files of dist/ and the 200 rules of _redirects
const site = http.createServer((q, s) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  const rule = fs.readFileSync(path.join(DIST, '_redirects'), 'utf8').split('\n').map(l => l.split(' ')).find(l => l[0] === p && l[2] === '200');
  if (rule) p = rule[1];
  const f = path.join(DIST, p);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('404'); }
  s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'text/plain' }); s.end(fs.readFileSync(f));
});
const build = () => new Promise(done => {
  const c = spawn('node', ['scripts/build_site.js'], { cwd: ROOT, env: { ...process.env, BUILD_SUPABASE_URL: `http://127.0.0.1:${API}` } });
  let o = ''; c.stdout.on('data', d => o += d); c.stderr.on('data', d => o += d); c.on('close', code => done([code, o]));
});
const walk = (d, b = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), b + e.name + '/') : [b + e.name]);

(async () => {
  await db.connect();
  await db.query(`select set_config('request.headers', '{"x-real-ip":"4.4.4.8"}', false)`);
  await db.query('update public.cbt_store_items set image = $1 where id = $2', [PIC, ITEM]);
  await db.query(`insert into public.cbt_banners (id, title, body, image, active) values ($1, 'E2E banner', 'x', $2, true) on conflict (id) do update set image = excluded.image, active = true`, [BAN, PIC]);
  await new Promise(r => api.listen(API, '127.0.0.1', r));

  const [code, out] = await build(); console.log(out.trim());
  ok(code === 0, 'the build works');
  const files = walk(DIST), media = files.filter(f => f.startsWith('media/'));
  ok(!files.some(f => /\.(sql|md|yml|py|sh|toml|csv|pdf)$|^(tests|scripts|supabase|security-audit)\/|wrangler|CNAME|^\.(git|env)/.test(f)), `dist/: no SQL, notes, tests or tools (${files.length} files)`);
  ok(media.some(f => f.startsWith('media/store-')) && media.some(f => f.startsWith('media/banner-')), `dist/media: store and banner pictures (${media.length})`);
  ok(!media.some(f => /review/.test(f)) && !calls.includes('media:review') && !calls.includes('cbt_store_reviews_lite'), 'dist/media: no review (student) photo is asked or kept');
  const lost = [];
  for (const h of files.filter(f => f.endsWith('.html'))) {
    const t = fs.readFileSync(path.join(DIST, h), 'utf8');
    for (const m of t.matchAll(/(?:src|href)="([^"#?:]+\.(?:js|css|png|jpg|webp|ico|webmanifest))(?:\?[^"]*)?"/g)) {
      const f = m[1].startsWith('/') ? m[1].slice(1) : path.posix.join(path.posix.dirname(h), m[1]);
      if (!files.includes(f)) lost.push(h + ' → ' + f);
    }
  }
  const hd = fs.readFileSync(path.join(DIST, '_headers'), 'utf8');
  ok(/Strict-Transport-Security/.test(hd) && /frame-ancestors 'self'/.test(hd) && /Permissions-Policy/.test(hd), 'the security headers are sent');
  const v3 = fs.statSync(path.join(DIST, 'v3.js')).size, was = fs.statSync(path.join(ROOT, 'v3.js')).size;
  ok(v3 > was / 2 && v3 < was * 0.95 && !files.some(f => f.startsWith('.min')), `the scripts are smaller (v3.js ${was} → ${v3}) and nothing extra is published`);
  ok(!lost.length, 'every file the pages use is in dist/ ' + lost.join(', '));

  if (!process.env.SITE) await new Promise(r => site.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), errs = [];
  // every visit is a new phone (empty browser)
  const visit = async (u, sel) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.route(x => !x.href.startsWith(BASE) && !x.href.startsWith(SUPA), r => r.abort());
    await p.route(SUPA + '/rest/v1/rpc/**', async r => { const [c, b] = await answer(r.request().url().split('/rpc/')[1], r.request().postData()); await r.fulfill({ status: c, contentType: 'application/json', body: b }); });
    calls = []; await p.goto(BASE + u);
    let shown = true; try { await p.waitForSelector(sel, { timeout: 15000 }); } catch (e) { shown = false; }
    await p.waitForTimeout(1500); await ctx.close(); return shown;
  };
  const img = 'img[src^="data:image/png"]', own = () => calls.filter(c => /^media:(store|banner|poster)$/.test(c)).length;
  for (const u of ['store', 'store.html', 'store.html?ref=x']) {
    const s = await visit(u, img);
    ok(s && own() === 0 && calls.includes('cbt_store_lite'), `/${u}: a new visitor sees the picture; picture downloads from Supabase: ${own()}, all calls: ${calls.length}`);
  }
  const s1 = await visit('', 'body');
  ok(s1 && own() === 0, `/: landing page; picture downloads from Supabase: ${own()}`);
  await db.query('update public.cbt_store_items set image = $1 where id = $2', [PIC2, ITEM]);
  const s2 = await visit('store', `img[src="${PIC2}"]`);
  ok(s2 && calls.filter(c => c === 'media:store').length === 1, 'a picture changed after the build comes from Supabase, the new one is shown');
  ok(!errs.length, 'no page error ' + errs.join(' | '));
  await br.close();

  if (!process.env.SITE) {
    down = true; const [c2, o2] = await build();
    ok(c2 === 1 && /BUILD STOPPED/.test(o2), 'Supabase down: the build stops, so Cloudflare keeps the old site');
  }
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
