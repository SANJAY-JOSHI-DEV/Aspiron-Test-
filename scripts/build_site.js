// Builds the folder dist/ that Cloudflare serves (wrangler.jsonc runs this on every deploy).
//   1. copies ONLY the public website files: notes, SQL, tests, tools and reports are never copied
//   2. downloads the store pictures (store items, banners, poster: public, shown to every visitor) once, so visitors get
//      them from Cloudflare and not from Supabase (that was most of the Supabase egress). media.js knows which pictures
//      are here; a picture changed after this build still comes from Supabase until the next deploy.
//      Review photos (students) and test pictures (paid) are NOT copied.
// Uses only the public key of config.js. If Supabase does not answer, the build stops and Cloudflare keeps the old site;
// ALLOW_NO_MEDIA=1 publishes without the pictures.
//   3. makes the scripts and styles smaller (spaces, comments, local names) with esbuild, one fixed version, downloaded by
//      npx during the build. The repository keeps the readable files. If esbuild fails, the readable files are published.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'dist');

const DIRS = new Set(['blog', 'cx', 'hi', 'landing', 'lib', 'lvl-img', 'pyq-data', 'store-img', '.well-known']);
const EXT = new Set(['.html', '.css', '.js', '.png', '.jpg', '.webp', '.svg', '.ico', '.webmanifest', '.xml', '.txt', '.json', '.woff2']);
const isPublic = f => {
  const top = f.split('/');
  if (top.length > 1 ? !DIRS.has(top[0]) : f.startsWith('.')) return false;
  return EXT.has(path.extname(f)) || path.basename(f) === 'LICENSE';
};

function copyFiles() {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT }).toString().split('\0').filter(f => f && isPublic(f));
  for (const f of files) {
    const to = path.join(OUT, f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), to);
  }
  return files;
}

const conf = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8');
const pick = k => { const m = new RegExp(k + ':\\s*"([^"]+)"').exec(conf); if (!m) throw new Error(k + ' not found in config.js'); return m[1]; };
const URL_ = process.env.BUILD_SUPABASE_URL || pick('SUPABASE_URL'), KEY = pick('SUPABASE_KEY');   // the env name is for the test only

async function rpc(fn, body) {
  let last = '';
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise(r => setTimeout(r, 1500 * i));
    try {
      const r = await fetch(URL_ + '/rest/v1/rpc/' + fn, { method: 'POST', signal: AbortSignal.timeout(30000),
        headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      if (r.ok) { const j = await r.json(); if (j && j.ok) return j; last = String(j && j.error) } else last = 'HTTP ' + r.status;
    } catch (e) { last = e.name }
  }
  throw new Error(fn + ' did not answer (' + last + ')');
}

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
async function pictures() {
  const [store, ban, look] = await Promise.all([rpc('cbt_store_lite'), rpc('cbt_banners_lite'), rpc('cbt_store_look_lite')]);
  const want = [];
  for (const x of store.items || []) if (x.img_v) want.push(['store', x.id, x.img_v]);
  for (const x of ban.items || []) if (x.img_v) want.push(['banner', x.id, x.img_v]);
  if (look.poster_v) want.push(['poster', '1', look.poster_v]);
  const list = {}; let bytes = 0;
  fs.mkdirSync(path.join(OUT, 'media'), { recursive: true });
  for (const [k, id, v] of want) {
    if (!/^[A-Za-z0-9_-]+$/.test(id) || !/^[A-Za-z0-9_-]+$/.test(v)) continue;
    const r = await rpc('cbt_media', { p_kind: k, p_id: String(id) });
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(r.data || '');
    if (!m || r.v !== v) { console.log(`skipped ${k} ${id}: ${m ? 'changed during the build' : 'not a jpg / png / webp'}`); continue; }
    const buf = Buffer.from(m[2], 'base64'), name = `${k}-${id}-${v}.${TYPES[m[1]]}`;
    fs.writeFileSync(path.join(OUT, 'media', name), buf);
    list[`${k}/${id}/${v}`] = 'media/' + name; bytes += buf.length;
  }
  console.log(`pictures: ${Object.keys(list).length} of ${want.length} (${Math.round(bytes / 1024)} KB)`);
  return list;
}

// media.js gets the list of pictures; its ?v= in the pages changes with the list, so phones do not keep an old list
function putList(list) {
  const f = path.join(OUT, 'media.js'), src = fs.readFileSync(f, 'utf8'), mark = 'const STATIC = {};';
  if (src.split(mark).length !== 2) throw new Error('media.js: the line "' + mark + '" was not found once');
  fs.writeFileSync(f, src.replace(mark, () => 'const STATIC = ' + JSON.stringify(list) + ';'));
  const h = crypto.createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0, 8);
  for (const p of ['index.html', 'store.html']) {
    const g = path.join(OUT, p), t = fs.readFileSync(g, 'utf8'), n = t.replace(/(src="media\.js\?v=\d+)"/, `$1-${h}"`);
    if (n === t) throw new Error(p + ': media.js?v= not found');
    fs.writeFileSync(g, n);
  }
}

const ESBUILD = 'esbuild@0.28.2';
function minify(files) {
  const L = files.filter(f => /\.(js|css)$/.test(f) && !f.startsWith('lib/') && !/\.min\./.test(f));
  const size = () => L.reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0), was = size(), tmp = path.join(OUT, '.min');
  try {   // no bundling: every file stays its own file and its global names stay as they are
    execFileSync('npx', ['--yes', ESBUILD, ...L, '--minify', '--charset=utf8', '--log-level=error', '--outbase=.', '--outdir=.min'], { cwd: OUT, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 });
    for (const f of L) if (!fs.statSync(path.join(tmp, f)).size) throw new Error('empty ' + f);   // all or nothing
    for (const f of L) fs.renameSync(path.join(tmp, f), path.join(OUT, f));
    console.log(`minified: ${L.length} files, ${Math.round(was / 1024)} -> ${Math.round(size() / 1024)} KB`);
  } catch (e) { console.log('WARNING: published without minifying: ' + String(e.stderr || e.message).slice(0, 400)); }
  fs.rmSync(tmp, { recursive: true, force: true });
}

// the same addresses as before: /store and /store.html, / and /blog/ all answer directly (no redirect)
function rules(files) {
  const L = [];
  for (const f of files.filter(x => x.endsWith('.html') && x !== '404.html')) {
    if (path.basename(f) === 'index.html') { const d = f.slice(0, -10); L.push(`/${d} /${f} 200`); if (d) L.push(`/${d.slice(0, -1)} /${d} 301`); }
    else L.push(`/${f.slice(0, -5)} /${f} 200`);
  }
  fs.writeFileSync(path.join(OUT, '_redirects'), L.join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, '_headers'), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Strict-Transport-Security: max-age=31536000
  Cross-Origin-Opener-Policy: same-origin-allow-popups
  Content-Security-Policy: frame-ancestors 'self'
  Permissions-Policy: camera=(), microphone=(), geolocation=()
/*.js
  Cache-Control: public, max-age=86400
/*.css
  Cache-Control: public, max-age=86400
/media/*
  Cache-Control: public, max-age=31536000, immutable
https://:name.:sub.workers.dev/*
  X-Robots-Tag: noindex
`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });   // on Cloudflare every build starts from a fresh copy, so nothing old is here
  const files = copyFiles();
  let list = {};
  try { list = await pictures(); } catch (e) {
    if (process.env.ALLOW_NO_MEDIA !== '1') throw e;
    console.log('WARNING: published without the store pictures: ' + e.message);
  }
  putList(list); minify(files); rules(files);
  console.log(`dist/ ready: ${files.length} files`);
})().catch(e => { console.error('BUILD STOPPED: ' + e.message); process.exit(1); });
