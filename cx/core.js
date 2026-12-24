/* =====================================================================
   Aspiron Control — core
   AX.h (safe HTML) · AX.api (Supabase RPC + session) · AX.me / AX.can (permissions)
   AX.mod (modules) · router · AX.cache · events · AX.fmt · AX.u utilities · AX.icon
   Every module file registers itself with AX.mod({...}); see cx/README.md.
   ===================================================================== */
(function () {
'use strict';
const CFG = window.CBT_CONFIG || {};
const AX = window.AX = window.AX || {};
AX.cfg = CFG;
AX.url = String(CFG.SUPABASE_URL || '').replace(/\/+$/, '');
// R9: the page allows no inline script (CSP), so forms never submit (no onsubmit="return false" needed)
// and buttons marked data-reload reload the page
document.addEventListener('submit', e => e.preventDefault(), true);
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-reload]')) location.reload(); });

/* ---------- safe HTML: AX.h`<b>${name}</b>` escapes every value; AX.raw() / nested AX.h are kept ---------- */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
const esc = v => String(v == null ? '' : v).replace(/[&<>"'`]/g, c => ESC[c]);
const val = v => v == null || v === false ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(val).join('') : esc(v);
AX.esc = esc;
AX.raw = s => new Safe(String(s == null ? '' : s));
AX.h = (strs, ...vals) => { let o = strs[0]; for (let i = 0; i < vals.length; i++) o += val(vals[i]) + strs[i + 1]; return new Safe(o); };
AX.join = (arr, fn) => new Safe((arr || []).map((x, i) => val(fn ? fn(x, i) : x)).join(''));
AX.html = v => val(v);                               // to a string (for innerHTML)
AX.$ = (s, r) => (r || document).querySelector(s);
AX.$$ = (s, r) => [...(r || document).querySelectorAll(s)];
AX.set = (el, v) => { if (typeof el === 'string') el = AX.$(el); if (el) el.innerHTML = val(v); return el; };

/* ---------- events (data-act) ---------- */
// AX.act(root, {save(el, ev){…}, open(el){…}}) — one delegated listener; elements carry data-act="save".
// Use data-act on inputs too with type 'input' / 'change'.
AX.act = (root, map, type = 'click') => {
  if (!root) return;
  root.addEventListener(type, ev => {
    const el = ev.target.closest('[data-act]');
    if (!el || !root.contains(el)) return;
    const fn = map[el.dataset.act];
    if (!fn) return;
    if (type === 'click' && el.tagName === 'A' && (el.getAttribute('href') || '#') === '#') ev.preventDefault();
    fn(el, ev);
  });
};
const BUS = {};
AX.on = (name, fn) => { (BUS[name] = BUS[name] || []).push(fn); return () => { BUS[name] = BUS[name].filter(f => f !== fn); }; };
AX.emit = (name, data) => { (BUS[name] || []).slice().forEach(f => { try { f(data); } catch (e) { console.error(e); } }); };

/* ---------- storage (never throws) ---------- */
AX.ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
AX.ss = {
  get(k, d) { try { const v = sessionStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { sessionStorage.removeItem(k); } catch (e) {} }
};

/* ---------- session ---------- */
// token: "as1.…" (v35 session) or, before supabase_v35_admin_team.sql is run, the owner password itself (legacy).
const S = AX.session = {
  token: '', legacy: false, me: null, id: null,
  load() {
    const t = AX.ls.get('cx_tok', null) || AX.ss.get('cx_tok', null);
    if (t && t.token) { S.token = t.token; S.legacy = !!t.legacy; S.me = t.me || null; }
    return !!S.token;
  },
  save(remember) {
    const t = { token: S.token, legacy: S.legacy, me: S.me };
    AX.ls.del('cx_tok'); AX.ss.del('cx_tok');
    // a legacy password is never kept beyond this tab
    // the legacy token IS the admin password: it stays in memory only (a reload asks for it again)
    if (S.legacy) return;
    if (remember) AX.ls.set('cx_tok', t); else AX.ss.set('cx_tok', t);
  },
  clear() { S.token = ''; S.legacy = false; S.me = null; S.id = null; AX.ls.del('cx_tok'); AX.ss.del('cx_tok'); AX.cache.clear(); }
};
AX.MODS = ['students', 'payments', 'content', 'results', 'integrity', 'store', 'promotions', 'messaging', 'reviews', 'contacts'];
AX.MOD_INFO = {
  students:   { t: 'Students',            d: 'Student list, profiles, access codes, devices, series unlocks, access requests' },
  payments:   { t: 'Payments',            d: 'Money received, adding old payments, payment history' },
  content:    { t: 'Tests & content',     d: 'Series, folders, tests, questions, files, PYQ bank, question reports' },
  results:    { t: 'Results & analytics', d: 'Results, live test monitor, test analytics, insights' },
  integrity:  { t: 'Integrity',           d: 'Cheating tags and account suspensions' },
  store:      { t: 'Store & orders',      d: 'Orders, payment verification, store items, layout and settings' },
  promotions: { t: 'Promotions',          d: 'Promotion links, commissions and payouts' },
  messaging:  { t: 'Messaging',           d: 'Banners, notices and phone notifications' },
  reviews:    { t: 'Reviews',             d: 'Ratings and reviews on the store' },
  contacts:   { t: 'Contact details',     d: 'Full phone numbers and e-mails of students. Without this the database sends them cut (98•••••210) and the call / WhatsApp buttons do not work. Take it away from accounts that do not need it' }
};
// AX.can('students') → may view; AX.can('students','manage') → may change. The owner can do everything.
AX.can = (mod, lvl = 'view') => {
  const me = S.me; if (!me) return false;
  if (me.owner) return true;
  if (mod === 'owner') return false;
  if (mod === 'any') return true;
  const p = (me.perms || {})[mod];
  return p === 'manage' || (p === 'view' && lvl === 'view');
};
AX.isOwner = () => !!(S.me && S.me.owner);

/* ---------- API ---------- */
const AUTH_ERR = ['invalid', 'signed_out', 'expired', 'disabled', 'not_set', 'need_2fa', 'reauth'];
AX.api = {
  // raw PostgREST RPC. args = the function's named parameters. Adds p_pw unless auth:false.
  async rpc(fn, args, opt = {}) {
    if (!AX.url) return { ok: false, error: 'config' };
    const body = Object.assign({}, args || {});
    if (opt.auth !== false) body.p_pw = S.token;
    let res;
    try {
      res = await fetch(AX.url + '/rest/v1/rpc/' + fn, {
        method: 'POST',
        headers: { apikey: CFG.SUPABASE_KEY, Authorization: 'Bearer ' + CFG.SUPABASE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    } catch (e) { return { ok: false, error: 'network' }; }
    let j = null;
    try { j = await res.json(); } catch (e) { j = null; }
    if (!res.ok) {
      if (res.status === 404 || (j && j.code === 'PGRST202')) return { ok: false, error: 'missing', fn };
      return { ok: false, error: 'server', status: res.status, detail: j && (j.message || j.hint) || '' };
    }
    if (j == null || typeof j !== 'object') return { ok: true, data: j };
    // v116: the store page keeps its lists on this phone for 10 minutes; a store / banner / coupon change saved here
    // clears that copy, so the owner sees the change at once (other phones within 10 minutes)
    if (j.ok !== false && /^cbt_admin_(store|banners|coupons|promos|refer)/.test(fn) && !/^(get|list)$/.test(String(body.p_action || ''))) {
      try { localStorage.removeItem('store_cache'); localStorage.removeItem('store_cache2'); localStorage.removeItem('cbt_shop'); localStorage.removeItem('v3_extras'); Object.keys(localStorage).filter(k => k.startsWith('cbt_lite_')).forEach(k => localStorage.removeItem(k)); } catch (e) {}
    }
    if (j.ok === false && opt.auth !== false && AUTH_ERR.includes(j.error)) AX.emit('auth:lost', j.error);
    // 'locked' from a password check inside Team & access (wrong current password) is not a lost sign-in
    if (j.ok === false && j.error === 'locked' && opt.auth !== false && fn !== 'cbt_admin_team') AX.emit('auth:lost', 'locked');
    return j;
  },
  // cbt_admin-style call: AX.api.call('cbt_admin_store', 'get', {…})
  call(fn, action, data, extra) { return AX.api.rpc(fn, Object.assign({ p_action: action, p_data: data || {} }, extra || {})); },
  // the main admin function
  admin(action, data) { return AX.api.call('cbt_admin', action, data); },
  // phone notification through the send-push Edge Function (the admin session/password is checked there).
  // Sent page by page (limit / after), so a long list of phones is never cut off part-way; onStep(totals) after each page.
  // payload.series = test series ids → only those students (needs the v2 function; refused before anything is sent otherwise).
  async push(payload, onStep) {
    if (payload && payload.series && payload.series.length) {
      const inf = await AX.api.pushInfo();
      if (!inf.ok || inf.v !== 2) return { ok: false, error: inf.error === 'network' ? 'network' : 'old_push' };
    }
    const tot = { ok: true, sent: 0, failed: 0, removed: 0, total: 0, codes: {}, sample: [], hint: '' };
    let after = '';
    for (let page = 0; page < 1000; page++) {
      let r, j = null;
      try {
        r = await fetch(AX.url + '/functions/v1/Send-push', {
          method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.SUPABASE_KEY },
          body: JSON.stringify(Object.assign({ pw: S.token }, payload, { limit: 150, after }))
        });
        try { j = await r.json(); } catch (e) {}
      } catch (e) { return page ? Object.assign(tot, { ok: false, partial: true, error: 'network' }) : { ok: false, error: 'network' }; }
      if (!r.ok || !j || j.ok === false) {
        const e = { ok: false, error: r.status === 404 ? 'missing' : (j && j.error) || 'server', detail: j && (j.detail || j.message) };
        return page ? Object.assign(tot, e, { partial: true }) : e;
      }
      tot.sent += j.sent || 0; tot.failed += j.failed || 0; tot.removed += j.removed || 0; tot.total += j.total || 0;
      Object.keys(j.codes || {}).forEach(k => { tot.codes[k] = (tot.codes[k] || 0) + j.codes[k]; });
      (j.sample || []).forEach(s => { if (tot.sample.length < 3) tot.sample.push(s); });
      if (j.hint) tot.hint = j.hint;
      if (onStep) onStep(tot);
      if (j.v !== 2 || j.done !== false || !j.next) return tot;    // an old function sends everything in one call
      after = j.next;
    }
    return tot;
  },
  // is the send-push function the new one (v: 2), and does it use the same key as config.js? (no password needed)
  async pushInfo() {
    try {
      const r = await fetch(AX.url + '/functions/v1/Send-push', {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.SUPABASE_KEY },
        body: JSON.stringify({ mode: 'info', vapid: CFG.VAPID_PUBLIC || '' })
      });
      let j = null; try { j = await r.json(); } catch (e) {}
      if (r.status === 404) return { ok: false, error: 'missing' };
      return j && j.ok ? j : { ok: false, error: 'old' };
    } catch (e) { return { ok: false, error: 'network' }; }
  }
};
// a readable sentence for any error code
AX.errText = (r, what) => {
  const e = r && r.error;
  const map = {
    network: 'No internet connection. Check the connection and try again.',
    forbidden: 'You do not have permission for this. Ask the owner for access.',
    missing: 'This part of the database is not set up yet' + (what ? ' (' + what + ')' : '') + '. Run the SQL file mentioned in README.md.',
    server: 'The server could not do this' + (r && r.detail ? ': ' + r.detail : '.'),
    config: 'The Supabase address is missing in config.js.',
    invalid: 'Wrong password.', locked: 'Too many wrong attempts. Try again in 15 minutes.',
    signed_out: 'You were signed out.', expired: 'Your sign-in expired. Please sign in again.',
    reauth: 'For this change, please sign in again (security check).',
    disabled: 'This team account is paused by the owner.', not_set: 'The admin password is not set yet.',
    need_2fa: 'Two-step sign-in is on: sign in with your password and code.', current_pw: 'The password is wrong.',
    otp_invalid: 'Wrong code. Use the newest code in your authenticator app.', otp_locked: 'Too many wrong codes. Try again in 15 minutes.',
    need_2fa_setup: 'The owner requires two-step sign-in. Turn it on in Settings → Two-step sign-in first.',
    session: 'Sign out and sign in again first.', setup_expired: 'The set-up took too long. Please start again.',
    pw_locked: 'Too many wrong passwords. Try again in 15 minutes.',
    bad_request: 'The server rejected this request' + (r && r.detail ? ': ' + r.detail : '.')
  };
  return map[e] || (e ? 'Could not save (' + e + ').' : 'Something went wrong.');
};

/* ---------- cache: AX.cache.get('students', () => AX.api.admin('students'), 30000) ---------- */
const C = new Map();
AX.cache = {
  async get(key, loader, ttl = 30000, force = false) {
    const c = C.get(key);
    if (!force && c && (Date.now() - c.at < ttl)) return c.p;
    const p = Promise.resolve().then(loader).then(r => { if ((!r || r.ok === false) && C.get(key) && C.get(key).p === p) C.delete(key); return r; });
    C.set(key, { at: Date.now(), p });
    return p;
  },
  peek(key) { const c = C.get(key); return c ? c.p : null; },
  drop(prefix) { [...C.keys()].forEach(k => { if (k === prefix || k.startsWith(prefix + ':')) C.delete(k); }); },
  clear() { C.clear(); }
};
// shared data many modules use
AX.data = {
  catalog(force) {
    return AX.cache.get('catalog', async () => {
      const [r, p] = await Promise.all([AX.api.admin('catalog'), AX.api.call('cbt_admin_practice', 'list')]);
      if (r.ok) r.practice = new Set(((p && p.ok && p.ids) || []).map(String));
      return r;
    }, 60000, force);
  },
  students(force) { return AX.cache.get('students', () => AX.api.admin('students'), 30000, force); },
  results(force) { return AX.cache.get('results', () => AX.api.admin('results'), 30000, force); },
  payments(force) { return AX.cache.get('payments', () => AX.api.call('cbt_admin_payments', 'get'), 30000, force); },
  // v138 egress: 2 minutes (was 30 s); any change made in the panel still drops it at once (data:changed below)
  store(force) { return AX.cache.get('store', () => AX.api.call('cbt_admin_store', 'get'), 120000, force); }
};
/* ---------- one store photo (supabase_v138_admin_light_store.sql) ----------
   cbt_admin_store('get') sends image = '__keep' + img_v (version) instead of the picture. AX.storeImg(id, v) gives the picture:
   from this phone (Cache Storage) when this version is kept, else ONE call ('image') and then kept. Saving '__keep' keeps the photo. */
AX.storeImg = (() => {
  const CN = 'cx-media-v1', mem = new Map(), busy = new Map(), dir = id => location.origin + '/__cx/store/' + encodeURIComponent(id) + '/';
  return (id, v) => {
    if (!id || !v) return Promise.resolve('');
    const key = dir(id) + v;
    if (mem.has(key)) return Promise.resolve(mem.get(key));
    if (busy.has(key)) return busy.get(key);
    const job = (async () => {
      let c = null; try { c = self.caches ? await caches.open(CN) : null; } catch (e) { c = null; }
      try { if (c) { const hit = await c.match(key); if (hit) { const d = await hit.text(); if (d) { mem.set(key, d); return d; } } } } catch (e) {}
      const r = await AX.api.call('cbt_admin_store', 'image', { id });
      const d = r && r.ok && /^data:image\//.test(r.image || '') ? r.image : '';
      if (!d) return '';
      mem.set(key, d);
      try { if (c) { const old = (await c.keys()).filter(q => q.url.startsWith(dir(id)) && q.url !== key); await Promise.all(old.map(q => c.delete(q))); await c.put(key, new Response(d)); } } catch (e) {}
      return d;
    })().finally(() => busy.delete(key));
    busy.set(key, job);
    return job;
  };
})();
// any <img data-sti="<item id>" data-stv="<version>"> put on the page gets its photo by itself
new MutationObserver(() => {
  document.querySelectorAll('img[data-sti]:not([data-stl])').forEach(im => {
    im.dataset.stl = '1';
    AX.storeImg(im.dataset.sti, im.dataset.stv).then(d => { if (d) im.src = d; else im.remove(); });
  });
}).observe(document.documentElement, { childList: true, subtree: true });
// one store for the money and people data: any change anywhere (payment approved, access unlocked, payment added, student edited)
// makes the next read of all three fresh, so dashboard, students, payments, store and reports never show old numbers
AX.on('data:changed', () => ['store', 'payments', 'students'].forEach(k => AX.cache.drop(k)));
AX.on('orders:changed', x => { if (!(x && x.soft)) ['store', 'payments', 'students'].forEach(k => AX.cache.drop(k)); });
// module-specific CSS, injected once: AX.css('orders', '.ocard{…}')
AX.css = (id, text) => { if (document.getElementById('css-' + id)) return; const s = document.createElement('style'); s.id = 'css-' + id; s.textContent = text; document.head.appendChild(s); };

/* ---------- modules & router ---------- */
// AX.mod({ id, title, icon, group, order, perm, nav:true, tabs:[{id,title,perm?}], render(ctx), search(q), attention(), badge() })
AX.mods = {};
AX.creates = [];   // the "+" menu: {label, icon, perm:[mod, lvl], run()}
AX.actions = [];   // command palette commands: {label, icon, perm:[mod, lvl], run()}
AX.mod = m => { AX.mods[m.id] = Object.assign({ nav: true, order: 50, perm: 'any' }, m); AX.emit('mods:changed'); return AX.mods[m.id]; };
AX.allowed = m => !m.perm || m.perm === 'any' ? true : m.perm === 'owner' ? AX.isOwner() : AX.can(m.perm);
AX.parseHash = () => {
  const h = (location.hash || '').replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const q = {}; new URLSearchParams(qs || '').forEach((v, k) => q[k] = v);
  return { mod: parts[0] || 'home', parts: parts.slice(1), q };
};
AX.go = (path, q) => {
  const qs = q ? '?' + new URLSearchParams(q).toString() : '';
  const h = '#/' + String(path || '').replace(/^#?\/?/, '') + qs;
  if (location.hash === h) AX.emit('route'); else location.hash = h;
};
AX.link = (path, q) => '#/' + String(path).replace(/^#?\/?/, '') + (q ? '?' + new URLSearchParams(q).toString() : '');

/* ---------- formatting ---------- */
const IN = 'en-IN';
AX.fmt = {
  inr: n => '₹' + Math.round(Number(n) || 0).toLocaleString(IN),
  num: n => (Number(n) || 0).toLocaleString(IN),
  pct: (a, b) => b ? Math.round(a * 100 / b) + '%' : '—',
  short: n => { n = Number(n) || 0; return n >= 1e7 ? (n / 1e7).toFixed(1).replace(/\.0$/, '') + 'Cr' : n >= 1e5 ? (n / 1e5).toFixed(1).replace(/\.0$/, '') + 'L' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(n); },
  ms: t => t == null || t === '' ? null : typeof t === 'number' ? t : /^\d+$/.test(String(t)) ? Number(t) : Date.parse(t),
  date: t => { t = AX.fmt.ms(t); return t ? new Date(t).toLocaleDateString(IN, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; },
  day: t => { t = AX.fmt.ms(t); return t ? new Date(t).toLocaleDateString(IN, { weekday: 'short', day: 'numeric', month: 'short' }) : '—'; },
  time: t => { t = AX.fmt.ms(t); return t ? new Date(t).toLocaleTimeString(IN, { hour: 'numeric', minute: '2-digit' }) : '—'; },
  dt: t => { t = AX.fmt.ms(t); if (!t) return '—'; const d = new Date(t), y = d.getFullYear() !== new Date().getFullYear();
    return d.toLocaleDateString(IN, { weekday: 'short', day: 'numeric', month: 'short', year: y ? 'numeric' : undefined }) + ' · ' + d.toLocaleTimeString(IN, { hour: 'numeric', minute: '2-digit' }); },
  ago: t => {
    t = AX.fmt.ms(t); if (!t) return 'never';
    const s = Math.round((Date.now() - t) / 1000), f = Math.abs(s), fut = s < 0;
    const o = f < 45 ? 'just now' : f < 3600 ? Math.round(f / 60) + ' min' : f < 86400 ? Math.round(f / 3600) + ' h' : f < 86400 * 30 ? Math.round(f / 86400) + ' d' : AX.fmt.date(t);
    return o === 'just now' || o.includes(' ') && /\d{4}/.test(o) ? o : fut ? 'in ' + o : o + ' ago';
  },
  dur: sec => { sec = Math.round(Number(sec) || 0); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? h + 'h ' + m + 'm' : m ? m + 'm ' + (s ? s + 's' : '') : s + 's'; },
  bytes: b => { b = Number(b) || 0; return b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b >= 1024 ? Math.round(b / 1024) + ' KB' : b + ' B'; },
  plural: (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's')),
  mobile: m => { m = String(m || ''); return m.length === 10 ? m.slice(0, 5) + ' ' + m.slice(5) : m; }
};

/* ---------- utilities ---------- */
AX.u = {
  debounce(fn, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; },
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  uid: () => Math.random().toString(36).slice(2, 10),
  initials: n => { const p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); },
  hue(seed) { let h = 0; for (const c of String(seed || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ['#14b8a6', '#6366f1', '#0ea5e9', '#d946ef', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#ec4899', '#0891b2'][h % 10]; },
  async copy(text) {
    try { await navigator.clipboard.writeText(String(text)); return true; } catch (e) {
      const t = document.createElement('textarea'); t.value = String(text); t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} t.remove(); return ok;
    }
  },
  download(name, data, mime = 'text/plain;charset=utf-8') {
    const b = data instanceof Blob ? data : new Blob([data], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  },
  // CSV: cells that start with = + - @ (or tab/CR) are prefixed with ' so spreadsheets never run them as formulas
  csv(rows) {
    const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n');
  },
  csvDownload(name, rows) { AX.u.download(name, AX.u.csv(rows), 'text/csv;charset=utf-8'); },
  // image → data URL (JPEG/WebP), longest side ≤ max px
  compressImage(file, { max = 1280, quality = 0.82, type = 'image/jpeg' } = {}) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('read'));
      r.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('image'));
        img.onload = () => {
          let w = img.naturalWidth, h = img.naturalHeight; const s = Math.min(1, max / Math.max(w, h));
          w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s));
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const x = c.getContext('2d'); if (type === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); }
          x.drawImage(img, 0, 0, w, h); resolve(c.toDataURL(type, quality));
        };
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
  },
  // poster / banner / cover → exactly 16:9 JPEG (default 1280 × 720), kept under `limit` characters.
  // A picture that is already about 16:9 is only resized. Any other shape is NOT cut: the whole picture is
  // placed in the middle and the empty sides are filled with a blurred, darker copy of it.
  poster(file, { w = 1280, h = 720, limit = 260000 } = {}) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('read'));
      r.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('image'));
        img.onload = () => {
          const iw = img.naturalWidth || 1, ih = img.naturalHeight || 1;
          const draw = (W, H) => {
            const c = document.createElement('canvas'); c.width = W; c.height = H;
            const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
            x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
            if (Math.abs(iw / ih - W / H) / (W / H) <= 0.03) { x.drawImage(img, 0, 0, W, H); return c; }
            // background: the picture covering the frame, shrunk to a tiny size and blown up again (= blur)
            const cs = Math.max(W / iw, H / ih), t = document.createElement('canvas'); t.width = 32; t.height = Math.max(1, Math.round(32 * H / W));
            const tx = t.getContext('2d'), k = t.width / W;
            tx.drawImage(img, (W - iw * cs) / 2 * k, (H - ih * cs) / 2 * k, iw * cs * k, ih * cs * k);
            x.drawImage(t, 0, 0, W, H); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, W, H);
            const fs = Math.min(W / iw, H / ih), dw = iw * fs, dh = ih * fs;
            x.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
            return c;
          };
          let c = draw(w, h), q = 0.85, out = c.toDataURL('image/jpeg', q);
          while (out.length > limit && q > 0.45) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
          if (out.length > limit) { c = draw(Math.round(w * 0.7), Math.round(h * 0.7)); out = c.toDataURL('image/jpeg', 0.6); }
          resolve(out);
        };
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
  },
  fileToDataURL(file) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('read')); r.readAsDataURL(file); }); },
  pickFile(accept, multiple) {
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; if (multiple) i.multiple = true;
      i.onchange = () => res(multiple ? [...i.files] : i.files[0] || null); i.click();
    });
  },
  // device label for the sessions list, e.g. "Chrome · Android"
  device() {
    const u = navigator.userAgent || '';
    const os = /Android/i.test(u) ? 'Android' : /iPhone|iPad|iPod/i.test(u) ? 'iPhone / iPad' : /Windows/i.test(u) ? 'Windows' : /Mac OS X/i.test(u) ? 'Mac' : /CrOS/i.test(u) ? 'Chromebook' : /Linux/i.test(u) ? 'Linux' : 'Device';
    const br = /EdgA?\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : /FBAN|FBAV|Instagram/.test(u) ? 'In-app browser' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser';
    const app = window.matchMedia && matchMedia('(display-mode: standalone)').matches ? ' (app)' : '';
    return br + ' · ' + os + app;
  },
  // links for messaging a student (mobile = 10 digits)
  wa: (mobile, text) => /•/.test(mobile) ? '#' : 'https://wa.me/91' + String(mobile || '').replace(/\D/g, '').slice(-10) + (text ? '?text=' + encodeURIComponent(text) : ''),
  tg: mobile => /•/.test(mobile) ? '#' : 'https://t.me/+91' + String(mobile || '').replace(/\D/g, '').slice(-10),
  sms: (mobile, text) => /•/.test(mobile) ? '#' : 'sms:+91' + String(mobile || '').replace(/\D/g, '').slice(-10) + (text ? '?body=' + encodeURIComponent(text) : ''),
  tel: mobile => /•/.test(mobile) ? '#' : 'tel:+91' + String(mobile || '').replace(/\D/g, '').slice(-10),
  site: () => String(CFG.SHORT_URL || '').replace(/\/?$/, '/'),
  storeUrl: () => AX.u.site() + 'store'
};

/* ---------- icons: the shapes are in cx/icons.js (loaded right after this file) ---------- */
AX.ICONS = {};
AX.icon = (name, size, cls) => AX.raw('<svg class="ax-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 256 256"' + (size ? ' style="width:' + size + 'px;height:' + size + 'px"' : '') + ' aria-hidden="true">' + (AX.ICONS[name] || AX.ICONS.info || '') + '</svg>');

/* ---------- theme ---------- */
// Light, Dark or System. The choice is saved on this device in "cx_theme"; <html data-theme> is always the one in use.
const DARKQ = matchMedia('(prefers-color-scheme: dark)');
const THEMES = ['light', 'dark', 'system'];
const paint = () => {
  const el = document.documentElement, mode = AX.theme.mode(), t = mode === 'system' ? (DARKQ.matches ? 'dark' : 'light') : mode;
  if (el.dataset.theme !== t) el.dataset.theme = t;
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'dark' ? '#080A14' : '#EEEBE6';
  return t;
};
AX.theme = {
  mode() { const v = AX.ls.get('cx_theme', 'light'); return THEMES.includes(v) ? v : 'light'; },   // what the person chose
  get() { return document.documentElement.dataset.theme || 'light'; },                              // what is showing: light | dark
  apply: paint,
  set(t) { if (!THEMES.includes(t)) t = 'light'; AX.ls.set('cx_theme', t); AX.emit('theme', paint()); },
  toggle() { AX.theme.set(AX.theme.get() === 'dark' ? 'light' : 'dark'); }
};
DARKQ.addEventListener('change', () => { if (AX.theme.mode() === 'system') AX.emit('theme', paint()); });
})();
