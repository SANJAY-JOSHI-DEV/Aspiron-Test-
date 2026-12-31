// Buttons without code in the page (acts.js): every button of the student app is understood, its function exists, no code is left in
// the pages, and text that slipped into the page cannot run anything.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), PORT = +process.env.E2E_PORT || 8791, BASE = `http://127.0.0.1:${PORT}/`;
const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const files = ['index.html', ...new Set([...html.matchAll(/<script src="([\w.-]+\.js)/g)].map(m => m[1])), 'teach.js', 'ptable.js', 'lab3d.js'].filter(f => fs.existsSync(path.join(ROOT, f)));
const EV = 'click|input|change|keydown|scroll|touchstart|touchend|mouseenter|mouseleave';

// 1. the text of every button, with a sample in place of each ${…}
const sample = s => {   // ${…} inside quotes → x, outside → 1; a JSON value → "x"
  let out = '', i = 0, q = false;
  while (i < s.length) {
    if (s.startsWith('${', i)) {
      let d = 0, j = i + 1; for (; j < s.length; j++) { if (s[j] === '{') d++; if (s[j] === '}' && !--d) break; }
      const e = s.slice(i + 2, j); out += q ? 'x' : /JSON\.stringify/.test(e) ? '"x"' : '1'; i = j + 1; continue;
    }
    if (s[i] === "'") q = !q;
    out += s[i++];
  }
  return out;
};
const left = [], steps = [];
for (const f of files) {
  if (f === 'acts.js') continue;
  const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of t.matchAll(/<[a-z][^<>]{0,900}?\son[a-z]+=\\?["'`]/g)) left.push(f + ':' + t.slice(0, m.index).split('\n').length);
  const re = new RegExp(`data-(?:${EV})="`, 'g'); let m;
  while ((m = re.exec(t))) {
    let j = re.lastIndex, d = 0; for (; j < t.length; j++) { if (t.startsWith('${', j)) { d++; j++; continue; } if (d && t[j] === '{') d++; else if (d && t[j] === '}') d--; else if (!d && t[j] === '"') break; }
    const v = t.slice(re.lastIndex, j), at = f + ':' + t.slice(0, m.index).split('\n').length;
    if (!v.startsWith('${')) steps.push([at, sample(v)]);
    else for (const x of v.matchAll(/[`']((?:[a-zA-Z]\w*\([^`]*?\);?)+)[`']/g)) steps.push([at, sample(x[1])]);
  }
  // steps given to a helper that draws the button:  it('user','Me','openProfile()')
  if (f !== 'v3.js') for (const x of t.matchAll(/(["'`])((?:[a-z]\w*\((?:'[^'"`]*'|\d*)\);?)+)\1/g)) if (!/^(esc|String|url|rotate|translate|scale|var|name)\w*\(/.test(x[2])) steps.push([f + ':' + t.slice(0, x.index).split('\n').length, sample(x[2])]);
}
ok(!left.length, 'no code in an attribute (onclick="…", onerror="…") is left ' + left.join(' '));
ok(steps.length > 400, 'buttons found in the files: ' + steps.length);
const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1], ss = /script-src ([^;]*)/.exec(csp)[1];
ok(!/unsafe-inline|unsafe-eval/.test(ss) && !/script-src-(attr|elem)/.test(csp), 'the page allows no inline code');

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const br = await chromium.launch(), p = await br.newPage({ viewport: { width: 390, height: 844 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (/Content Security|acts\.js/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await p.route(u => !u.href.startsWith(BASE), r => r.abort());
  await p.goto(BASE); await p.waitForSelector('#lp', { timeout: 20000 }); await p.waitForTimeout(800);
  ok(!errs.length, 'the app starts with no page error and nothing blocked ' + errs.join(' | '));
  const bad = await p.evaluate(l => l.map(([at, s]) => { try { const m = ACT.check(s); return m.length ? at + ' no function ' + m : 0; } catch (e) { return at + ' ' + e.message; } }).filter(Boolean), steps);
  ok(!bad.length, 'every button is understood and its function exists ' + bad.join(' | '));

  errs.length = 0;
  const r = await p.evaluate(async () => {
    const wait = () => new Promise(r => setTimeout(r, 60)), out = {};
    const d = document.createElement('div'); document.body.appendChild(d);
    window.__x = 0; window.__n = [];
    d.innerHTML = `<img src="nope.png" onerror="window.__x++"><b id="t1" onclick="window.__x++">x</b><svg onload="window.__x++"></svg><a id="t2" href="javascript:window.__x++">y</a><iframe srcdoc="<script>parent.__x++<\/script>"></iframe>`;
    await wait(); d.querySelector('#t1').click(); d.querySelector('#t2').click(); await wait(); out.ran = window.__x;
    const er = console.error; let said = 0; console.error = () => said++;
    for (const s of ['alert(1)', 'eval("1")', 'fetch("https://x.example")', 'constructor("x")', '__proto__()', 'openTest(document.cookie)', 'window.__x++', 'closeModal(', "nav('javascript:__x=9')", "openPage('https://x.example')"]) { d.innerHTML = '<i></i>'; d.firstChild.setAttribute('data-click', s); d.innerHTML = d.innerHTML; await wait(); d.firstChild.click(); }
    console.error = er; out.said = said; out.x = window.__x; out.here = location.href;
    ACT({ t_n(...a) { window.__n.push([this.tagName, ...a]); } });
    d.innerHTML = `<div data-click="self;t_n('outer')"><p data-click="t_n('p')"><b id="a" data-click="stop;t_n('it\\'s',-2,true,null)">a</b><b id="c" data-click='t_n("q\\&quot;,1")'>c</b></p></div><input data-input="t_n(this.value)" data-keydown="enter;t_n('enter')">`;
    await wait(); d.querySelector('#a').click(); d.querySelector('#c').click(); d.firstChild.click();
    const i = d.querySelector('input'); i.value = '7'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    d.innerHTML = `<b data-click="t_n('old')">z</b>`; d.firstChild.onclick = () => window.__n.push('new'); await wait(); d.firstChild.click();
    out.n = JSON.stringify(window.__n); d.remove(); return out;
  });
  ok(r.ran === 0, 'injected onerror / onclick / onload / javascript: link / frame script: none ran (' + r.ran + ')');
  ok(r.x === 0 && r.said === 8 && r.here.startsWith(BASE), 'a button with an unknown name or code does nothing (' + r.said + ' refused) ' + r.here);
  const want = JSON.stringify([['B', "it's", -2, true, null], ['B', 'q",1'], ['P', 'p'], ['DIV', 'outer'], ['INPUT', '7'], ['INPUT', 'enter'], 'new']);
  ok(r.n === want, 'values, stop, self, enter, bubbling and a later el.onclick work as before ' + (r.n === want ? '' : r.n));
  await br.close(); server.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.stack); process.exit(1); });
