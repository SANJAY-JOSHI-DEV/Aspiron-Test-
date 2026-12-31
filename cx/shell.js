/* =====================================================================
   Aspiron Control — shell
   sign-in · layout (sidebar / top bar / phone tab bar) · router · command palette · attention centre
   session heartbeat · quick create · profile menu
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI } = AX;
const S = AX.session;
/* ---------- menu: 7 sections. Every page appears once and opens an existing page (its #/ link).
   Item: [title, link]. A link starting with '!' runs a shell action. The first item that opens a module names its section. ---------- */
const DEPTS = [
  ['Home', 'home', [['Command centre', '#/home'], ['Notifications', '!attention']]],
  ['Students', 'users', [['All students', '#/students'], ['Verification', '#/students/verify'], ['Access requests', '#/students/requests'], ['Segments', '#/students/segments'], ['Access check', '#/access'], ['Deletion requests', '#/delreq']]],
  ['Content', 'book', [['Test studio', '#/series'], ['Question bank', '#/qbank'], ['PYQ bank', '#/pyq'], ['Flash cards', '#/flash'], ['Question of the day', '#/qotd']]],
  ['Exams', 'live', [['Live monitor', '#/live'], ['Results', '#/results'], ['Analytics', '#/results/overview'], ['Question reports', '#/reports'], ['Integrity', '#/integrity']]],
  ['Sales', 'store', [['Orders', '#/orders'], ['Payments', '#/payments'], ['Wallets', '#/wallets'], ['Store', '#/store'], ['Tests page', '#/look'], ['Series page', '#/seriespage'], ['Plans', '#/plans'], ['Coupons & refer', '#/offers'], ['Promotions', '#/promos']]],
  ['Messages', 'megaphone', [['Broadcasts', '#/messages'], ['Push', '#/messages/push'], ['Doubts', '#/doubts'], ['Reviews', '#/reviews'], ['Test feedback', '#/testfb'], ['Social', '#/social']]],
  ['Admin', 'settings', [['Team', '#/team'], ['Roles', '#/team/roles'], ['Activity log', '#/team/activity'], ['Security', '#/team/alerts'], ['Storage', '#/storage'], ['Billing & costs', '#/billing'], ['Settings', '#/settings']]]
];
const DSUB = { 'Home': 'Dashboard and what needs you', 'Students': 'Students, verification, access', 'Content': 'Tests, questions, PYQs, cards',
  'Exams': 'Live tests, results, reports, integrity', 'Sales': 'Orders, payments, wallets, store, coupons', 'Messages': 'Notices, push, doubts, reviews', 'Admin': 'Team, security, storage, settings' };
// All tests and the calendar are tabs of Test studio (31 Dec): they open it in the menu, they have no row of their own
const HOME_OF = { tests: 'series' };
const modOf = go => go && go[0] === '#' ? go.slice(2).split(/[/?]/)[0] : '';
const itemOk = it => !(it[1] === '#/seriespage' && AX.can('content')) &&   // that page is inside Test series now
  ( it[1][0] === '!' || (AX.mods[modOf(it[1])] && AX.allowed(AX.mods[modOf(it[1])])));
// the sections this user can see: only those with at least one allowed page
const depts = () => DEPTS.map(([name, ic, items], i) => { const L = items.filter(itemOk); return { i, name, ic, L }; }).filter(d => d.L.length);
function regroup() {
  // each module is named after the section of its first menu item (top-left trail, search results)
  Object.values(AX.mods).forEach(m => { const d = DEPTS.find(x => x[2].some(it => modOf(it[1]) === (HOME_OF[m.id] || m.id))); m.group = m.id === 'home' ? '' : d ? d[0] : 'Admin'; });
}
// the open item: the one whose link matches the address best
function curItem() {
  const hs = (location.hash || '#/home').replace(/^#\/([a-z]+)/, (x, k) => HOME_OF[k] ? '#/' + HOME_OF[k] : x), path = hs.split('?')[0]; let best = null, bl = -1;
  DEPTS.forEach((d, di) => d[2].forEach(it => { const g = it[1]; if (!g || g[0] !== '#') return;
    const gp = g.split('?')[0], score = g === hs ? 1000 : (path === gp || path.startsWith(gp + '/')) && !g.includes('?') ? gp.length : -1;
    if (score > bl) { bl = score; best = { di, go: g }; } }));
  return best;
}
const OPEN = new Set(AX.ls.get('cx_open', []));
let ATT = [], ATT_AT = 0, CUR = null, ROUTE_N = 0, TABS = [], TITLE = '';

/* ---------- owner profile (supabase_v72_owner_profile.sql): name, mobile, e-mail the owner typed in ---------- */
let PROF = null;
const applyProf = () => { if (PROF && PROF.name && S.me && S.me.owner) S.me.name = PROF.name; };
async function loadProf() {
  if (S.legacy || !AX.isOwner()) return;
  const r = await AX.api.call('cbt_admin_profile', 'get');
  if (r.ok) { const was = S.me.name; PROF = r; applyProf(); S.save(!!AX.ls.get('cx_tok', null)); drawNav(); if (S.me.name !== was && CUR && CUR.mod === 'home' && !CUR.parts.length && !UI.top()) route(); const b = document.getElementById('ax-prof'); if (b) AX.set(b, UI.avatar(S.me.name || 'Owner', 'owner', 'sm')); }
}

/* ---------- boot ---------- */
AX.boot = async () => {
  // v13 redesign: light is the new default; a theme saved automatically by the old version is reset once
  if (!AX.ls.get('cx_th2', null)) { AX.ls.del('cx_theme'); AX.ls.set('cx_th2', 1); }
  AX.theme.set(AX.theme.mode());
  if (!AX.url) { document.body.innerHTML = '<p style="padding:24px">config.js is missing.</p>'; return; }
  if (!S.load()) return login();
  splash();
  const r = await check();
  if (r.ok) return start();
  // only a real sign-in problem forgets the session; no internet or a server hiccup keeps it for the next try
  if (['invalid', 'signed_out', 'expired', 'disabled', 'not_set', 'locked', 'need_2fa'].includes(r.error)) { S.clear(); return login(r.error); }
  return offline(r);
};
function splash() {
  document.body.innerHTML = AX.html(h`<div class="lg-wrap"><div class="col" style="align-items:center;gap:18px"><div class="lg-mark"><img src="admin-icon-192.png" alt="Aspiron" width="56" height="56"></div><span class="spin" style="color:var(--pri)"></span></div></div>`);
}
async function check() {
  if (S.legacy) return AX.api.admin('ping');
  const r = await AX.api.rpc('cbt_admin_me', {});
  if (r.ok) { const nm = S.me && S.me.owner && r.me.owner ? S.me.name : ''; S.me = r.me; if (nm) S.me.name = nm; S.id = r.session; S.save(!!AX.ls.get('cx_tok', null)); }
  return r;
}

/* ---------- sign in ---------- */
const LOST = {
  signed_out: 'You were signed out. The owner may have ended this session, or it was signed out from another device.',
  expired: 'Your sign-in expired (the panel was not used for a while, or the sign-in is more than a week old). Please sign in again.',
  reauth: 'For safety, deleting, granting, approving orders, money and team changes need a fresh sign-in. Please sign in again, then repeat the change.',
  disabled: 'This team account has been paused by the owner.',
  need_2fa: 'Two-step sign-in is on. Sign in with your password and the code from your authenticator app.',
  invalid: 'Please sign in again.', network: 'No internet connection. Check it and try again.', locked: 'Too many wrong attempts. Try again in 15 minutes.'
};
function login(reason) {
  UI.closeAll(); window.onhashchange = null;
  const mode = AX.ls.get('cx_lmode', 'owner');
  document.body.innerHTML = AX.html(h`<div class="lg-wrap"><form class="lg-card card" id="lg" autocomplete="on" novalidate>
    <div class="lg-mark"><img src="admin-icon-192.png" alt="Aspiron" width="56" height="56"></div>
    <div class="lg-t">Aspiron Control</div>
    <div class="lg-s">Sign in to the admin console</div>
    ${reason && LOST[reason] ? h`<div class="callout warn mt16">${icon('info')}<div>${LOST[reason]}</div></div>` : ''}
    <div class="seg mt24" style="width:100%" id="lgm"><button type="button" data-m="owner" class="${mode === 'owner' ? 'on' : ''}" style="flex:1">${icon('crown', 15)} Owner</button><button type="button" data-m="team" class="${mode === 'team' ? 'on' : ''}" style="flex:1">${icon('team', 15)} Team member</button></div>
    <div class="col gap16 mt16">
      <div class="fld ${mode === 'owner' ? 'hide' : ''}" id="lgu"><label for="lg-u">Username</label><div class="inp-wrap">${icon('user')}<input class="inp" id="lg-u" name="u" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="e.g. ravi.k"></div></div>
      <div class="fld"><label for="lg-p">Password</label><div class="inp-wrap">${icon('key')}<input class="inp" id="lg-p" name="p" type="password" autocomplete="current-password" placeholder="Your password" style="padding-right:46px"><button type="button" class="ibtn sm suffix" data-eye aria-label="Show password">${icon('eye', 17)}</button></div></div>
      <div class="fld hide" id="lgo"><label for="lg-o">Code from your authenticator app</label><div class="inp-wrap">${icon('shield')}<input class="inp mono" id="lg-o" inputmode="numeric" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" maxlength="11" placeholder="6-digit code"></div><div class="hint">Lost your phone? Type one of your recovery codes instead.</div></div>
      <label class="check"><input type="checkbox" id="lg-r"><span>Keep me signed in on this device<span class="xs mut" style="display:block">Only on your own phone or computer. Off = signed out when this tab closes (safer). You can sign this device out any time from Team & access.</span></span></label>
      <div class="err sm" id="lg-e" role="alert" style="min-height:20px;color:var(--bad);font-weight:650"></div>
      <button class="btn pri lg block" id="lg-go" type="submit">${icon('arrowR')} Sign in</button>
    </div>
    <div class="lg-foot">${icon('lock', 14)}<span>Protected session · every change is logged</span></div>
  </form></div>`);
  const f = document.getElementById('lg'); UI.wire(f);
  let m = mode;
  f.querySelector('#lgm').addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return; m = b.dataset.m; AX.ls.set('cx_lmode', m);
    f.querySelectorAll('#lgm button').forEach(x => x.classList.toggle('on', x === b));
    f.querySelector('#lgu').classList.toggle('hide', m === 'owner'); f.querySelector('#lgo').classList.add('hide'); f.querySelector('#lg-o').value = ''; (m === 'owner' ? f.querySelector('#lg-p') : f.querySelector('#lg-u')).focus();
  });
  setTimeout(() => (m === 'owner' ? f.querySelector('#lg-p') : f.querySelector('#lg-u')).focus(), 50);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const u = m === 'team' ? f.querySelector('#lg-u').value.trim() : '', p = f.querySelector('#lg-p').value, er = f.querySelector('#lg-e');
    er.textContent = '';
    if (m === 'team' && !u) { er.textContent = 'Enter your username.'; return; }
    if (!p) { er.textContent = 'Enter the password.'; return; }
    await UI.busy(f.querySelector('#lg-go'), async () => {
      const o = f.querySelector('#lg-o').value.trim(), args = { p_user: u, p_pw: p, p_device: AX.u.device(), p_gate: (() => { try { return localStorage.getItem('adm_k') || ''; } catch (e) { return ''; } })() };   // v62: the page key, checked by the database too
      if (o) args.p_otp = o;           // only sent once the server asked for it (older databases do not know it)
      let r = await AX.api.rpc('cbt_admin_login', args, { auth: false });
      if (r.error === 'missing') {
        // the database is not updated yet (supabase_v35_admin_team.sql): the owner can still sign in the old way
        if (m === 'team') { er.textContent = 'Team accounts are not set up yet. The owner must run supabase_v35_admin_team.sql in Supabase.'; return; }
        const c = await AX.api.rpc('cbt_admin', { p_pw: p, p_action: 'ping', p_data: {} }, { auth: false });
        if (!c.ok) { er.textContent = c.error === 'not_set' ? 'The admin password is not set yet. In Supabase → SQL Editor run: select cbt_private.set_admin_password(\'your-password\');' : AX.errText(c); return; }
        S.token = p; S.legacy = true; S.me = { owner: true, name: 'Owner', perms: {} }; S.save(false);
        return start();
      }
      if (r.error === 'gate') { er.textContent = 'This phone does not have the admin key. Open the panel once from your private link (the one with #k=…), then sign in.'; return; }
      if (['otp_required', 'otp_invalid', 'otp_locked'].includes(r.error)) {
        const of = f.querySelector('#lg-o');
        f.querySelector('#lgo').classList.remove('hide');
        er.textContent = r.error === 'otp_required' ? 'Enter the 6-digit code from your authenticator app.'
          : r.error === 'otp_invalid' ? 'Wrong code. Use the newest code in the app (and check the time on your phone).'
          : 'Too many wrong codes. Try again in 15 minutes.';
        of.value = ''; of.focus(); return;
      }
      if (!r.ok) {
        er.textContent = r.error === 'invalid' ? (m === 'team' ? 'Wrong username or password.' : 'Wrong password.')
          : r.error === 'locked' ? 'Too many wrong attempts. Try again in ' + (r.wait ? r.wait + ' min' : '15 minutes') + '.'
          : r.error === 'not_set' ? 'The admin password is not set yet. In Supabase → SQL Editor run: select cbt_private.set_admin_password(\'your-password\');'
          : AX.errText(r);
        f.querySelector('#lg-p').select(); return;
      }
      const keep = f.querySelector('#lg-r').checked;
      S.token = r.token; S.legacy = false; S.me = r.me; S.save(keep);
      // "Keep me signed in" = no 15-minute auto sign-out on this device (it can be turned on again in Settings)
      AX.ls.set('cx_autolock', !keep); AX.ls.set('cx_al2', 1);
      start();
    });
  });
}
AX.on('auth:lost', reason => { if (!S.token) return; S.clear(); login(reason); });
function offline(r) {
  document.body.innerHTML = AX.html(h`<div class="lg-wrap"><div class="lg-card glass" style="text-align:center"><div class="lg-mark" style="margin:0 auto">${icon('globe')}</div>
    <div class="lg-t">Can't reach the server</div><div class="lg-s">${AX.errText(r)} You are still signed in.</div>
    <button class="btn pri lg block mt24" id="rt">${icon('refresh')} Try again</button><button class="btn ghost block mt8" id="so">Sign in again</button></div></div>`);
  document.getElementById('rt').onclick = () => AX.boot();
  document.getElementById('so').onclick = () => { S.clear(); login(); };
}
AX.signOut = async (all) => {
  if (!S.legacy) await AX.api.rpc('cbt_admin_logout', {});
  S.clear(); KEEP.clear(); window.onhashchange = null; history.replaceState(null, '', location.pathname + location.search); login();
};

/* ---------- app shell ---------- */
function navItems() {
  return Object.values(AX.mods).filter(m => m.nav && AX.allowed(m));
}
const nb = n => n ? h`<span class="nb">${n > 99 ? '99+' : n}</span>` : '';
// a count shows once per module: on the first menu item that opens it
const firstOf = id => { for (const d of DEPTS) for (const it of d[2]) if (modOf(it[1]) === id) return it; return null; };
const itemBadge = it => { const id = modOf(it[1]); return id && firstOf(id) === it ? ATT.filter(a => a.badge && a.mod === id).reduce((s, a) => s + (a.count || 0), 0) : 0; };
const deptBadge = d => d.L.reduce((s, it) => s + itemBadge(it), 0);
const itemHtml = (it, cur, cls) => h`<a class="${cls} ${cur && cur.go === it[1] ? 'on' : ''}" href="${it[1][0] === '!' ? '#' : it[1]}" ${it[1][0] === '!' ? raw(`data-run="${it[1].slice(1)}"`) : ''}><span class="st">${it[0]}</span>${nb(itemBadge(it))}</a>`;
// side menu (computers): one row per section; open sections list their pages
function railHtml() {
  const cur = curItem(), mini = matchMedia('(max-width:1100px)').matches || document.documentElement.classList.contains('side-mini');
  return join(depts(), d => { const on = cur && cur.di === d.i, open = OPEN.has(d.name) || on, first = d.L.find(x => x[1] && x[1][0] === '#');
    return h`<div class="ax-sec ${on ? 'on' : ''} ${open ? 'open' : ''}"><button type="button" class="ax-sh" data-dept="${d.name}" data-go="${first ? first[1] : ''}" ${mini ? raw(`data-tip="${AX.esc(d.name)}"`) : ''} aria-expanded="${open ? 'true' : 'false'}"><span class="si">${icon(d.ic)}</span><span class="st">${d.name}</span>${open ? '' : nb(deptBadge(d))}${icon(open ? 'chevD' : 'chevR', 15)}</button>
      ${open ? h`<div class="ax-sp">${join(d.L, it => itemHtml(it, cur, ''))}</div>` : ''}</div>`; });
}
// full menu (phones, More): every section with its pages; tap a section to open or close it (remembered on this device).
// q filters by page or section name; while searching, every match is shown open
let MDOPEN = null;
const mdOpen = () => { if (!MDOPEN) { const sv = AX.ls.get('cx_md_open', null), cur = curItem(); MDOPEN = new Set(Array.isArray(sv) ? sv : cur && depts()[cur.di] ? [depts().find(x => x.i === cur.di).name] : []); } return MDOPEN; };
const TONES = ['lav', 'blue', 'vio', 'pink', 'yel', 'grn', 'lav'];
function menuHtml(q) {
  const cur = curItem(), s = String(q || '').trim().toLowerCase(), O = mdOpen();
  const L = depts().map(d => ({ d, items: !s || d.name.toLowerCase().includes(s) ? d.L : d.L.filter(it => it[0].toLowerCase().includes(s)) })).filter(x => x.items.length);
  if (!L.length) return h`<div class="empty" style="padding:28px 8px">${icon('search', 22)}<span class="sm">No page called “${q}”</span></div>`;
  return join(L, ({ d, items }) => { const n = deptBadge(d), open = !!s || O.has(d.name);
    return h`<section class="md-s t-${TONES[d.i % TONES.length]} ${open ? 'open' : ''} ${cur && cur.di === d.i ? 'cur' : ''}"><button type="button" class="md-g" data-mdg="${d.name}" aria-expanded="${open ? 'true' : 'false'}"><span class="md-gi">${icon(d.ic, 15)}</span><span class="grow"><b>${d.name}</b><small>${DSUB[d.name] || ''}</small></span>${n && !open ? nb(n) : ''}<span class="md-chev">${icon('chevD', 16)}</span></button>
      ${open ? h`<div class="md-l">${join(items, it => itemHtml(it, cur, 'md-i'))}</div>` : ''}</section>`; });
}
// strip under the top bar (phones / tablets): the working pages of the open section
function subHtml() {
  const cur = curItem(); if (!cur) return '';
  const d = depts().find(x => x.i === cur.di), L = d ? d.L.filter(it => it[1] && it[1][0] === '#') : [];
  // the section's name first (phones), then each of its pages — tap one to switch
  return L.length < 2 ? '' : h`<span class="sub-h">${icon(d.ic, 15)}<b>${d.name}</b></span><div class="sub-l">${join(L, it => { const n = itemBadge(it); return h`<a class="${cur.go === it[1] ? 'on' : ''}" href="${it[1]}" ${cur.go === it[1] ? raw('aria-current="page"') : ''}><span>${it[0]}</span>${n ? h`<em>${n > 99 ? '99+' : n}</em>` : ''}</a>`; })}</div>`;
}
function meCard() {
  const me = S.me || {};
  return h`<button class="ax-me" id="ax-me" aria-label="Account menu">${UI.avatar(me.name || 'Owner', me.username || 'owner', 'sm')}<div class="grow"><div class="b sm ell">${me.name || 'Owner'}</div><div class="xs mut ell">${me.owner ? (S.legacy ? 'Owner · basic sign-in' : 'Owner · full access') : 'Team · @' + (me.username || '')}</div></div>${icon('moreV', 16)}</button>`;
}
function start() {
  regroup();
  document.body.innerHTML = AX.html(h`<div class="ax-app">
    <aside class="ax-side"><div class="ax-side-in"><div class="ax-brandrow"><a class="ax-brand" href="#/home" title="Aspiron Education"><span class="mk"><img src="admin-icon-192.png" alt="Aspiron" width="40" height="40"></span><span class="bn"><b>Aspiron</b><span>Education</span></span></a><button class="ibtn sm ax-collapse" id="ax-collapse" aria-label="Collapse the menu" data-tip="Collapse / expand the menu">${icon('sidebar', 17)}</button></div>
      <nav class="ax-rail-nav" id="ax-nav" aria-label="Sections"></nav><div class="ax-foot"><button type="button" class="ax-fb" id="ax-shelp" data-tip="Help & shortcuts" aria-label="Help & shortcuts">${icon('info', 17)}<span>Help</span></button><a class="ax-fb" href="#/settings" data-tip="Settings" aria-label="Settings">${icon('settings', 17)}<span>Settings</span></a></div><div id="ax-mewrap">${meCard()}</div></div></aside>
    <div class="ax-main">
      <header class="ax-top glass"><button class="ibtn ax-menu-btn" id="ax-menu" aria-label="Menu: all sections">${icon('menu')}</button>
        <div class="crumb" id="ax-crumb"></div>
        <button class="ax-sbtn" id="ax-search" aria-label="Search">${icon('search', 17)}<span>Search students, orders, tests, coupons…</span><span class="kbd">Ctrl K</span></button>
        <button class="ibtn" id="ax-new" aria-label="Create">${icon('plus')}</button>
        <button class="ibtn" id="ax-bell" aria-label="Needs attention">${icon('bell')}</button>
        <button class="ibtn ax-help" id="ax-help" aria-label="Help" data-tip="Help & shortcuts">${icon('info')}</button>
        <button class="ax-prof" id="ax-prof" aria-label="Your profile">${UI.avatar((S.me || {}).name || 'Owner', (S.me || {}).username || 'owner', 'sm')}</button>
      </header>
      ${S.legacy ? h`<div class="callout gold" style="margin:14px 28px 0;border-radius:14px">${icon('info')}<div class="sm"><b>Team accounts and sign-in sessions are off.</b> Run <span class="mono">supabase_v35_admin_team.sql</span> once in Supabase → SQL Editor to add team members, permissions, the activity log and remote sign-out. Until then you are signed in with the password for this tab only.</div></div>` : ''}
      <nav class="ax-sub hide" id="ax-sub" aria-label="Pages of this section"></nav>
      <main class="ax-page" id="ax-page"></main>
    </div></div>
    <nav class="ax-bottom glass" id="ax-bottom" aria-label="Main"></nav>`);
  document.documentElement.classList.toggle('side-mini', !!AX.ls.get('cx_mini', false));
  drawNav();
  const $ = id => document.getElementById(id);
  $('ax-search').onclick = () => palette();
  $('ax-crumb').onclick = e => { const b = e.target.closest('[data-act=back]'); if (b) { e.preventDefault(); goBack(b.dataset.href); } };
  $('ax-new').onclick = () => createSheet();
  $('ax-menu').onclick = () => navSheet(true);
  $('ax-prof').onclick = profile;
  $('ax-bell').onclick = e => attention(e.currentTarget);
  $('ax-help').onclick = help; $('ax-shelp').onclick = help;
  $('ax-collapse').onclick = () => { const on = document.documentElement.classList.toggle('side-mini'); AX.ls.set('cx_mini', on); UI.tipHide && UI.tipHide(); drawNav(); };
  document.querySelector('.ax-side').addEventListener('click', e => {
    if (e.target.closest('#ax-me')) return profile();
    const sh = e.target.closest('.ax-sh[data-dept]'); if (!sh) return;
    // folded menu (tablet or collapsed): a section icon opens its first page; else it opens / closes the list
    if (matchMedia('(max-width:1100px)').matches || document.documentElement.classList.contains('side-mini')) { if (sh.dataset.go) location.hash = sh.dataset.go; return; }
    const n = sh.dataset.dept; OPEN.has(n) ? OPEN.delete(n) : OPEN.add(n); AX.ls.set('cx_open', [...OPEN]); drawNav();
  });
  document.addEventListener('click', e => { const r = e.target.closest && e.target.closest('[data-run]'); if (!r) return; e.preventDefault(); if (r.dataset.run === 'attention') { UI.closeAll(); attention(r); } });
  $('ax-nav').addEventListener('keydown', e => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const L = [...$('ax-nav').querySelectorAll('.ax-sh, .ax-sp a')], i = L.indexOf(document.activeElement); if (!L.length) return;
    e.preventDefault(); const j = e.key === 'Home' ? 0 : e.key === 'End' ? L.length - 1 : Math.max(0, Math.min(L.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    L[j].focus();
  });
  try { history.scrollRestoration = 'manual'; } catch (e) {}   // the router puts each page back where it was
  KEEP.clear(); window.onhashchange = () => route();
  // the installed app opens with ?app=control (its app id); keep the address short
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  if (!location.hash || location.hash === '#' || location.hash === '#/') history.replaceState(null, '', '#/home');
  route();
  refreshAttention(); loadProf();
  clearInterval(AX._hb); AX._hb = setInterval(() => { if (!document.hidden) heartbeat(); }, 60000);
  clearInterval(AX._att); AX._att = setInterval(() => { if (!document.hidden) refreshAttention(); }, 600000);   // v138 egress: 10 min (was 2)
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.token && document.getElementById('ax-page')) { heartbeat(); if (Date.now() - ATT_AT > 300000) refreshAttention(); } });
document.addEventListener('keydown', e => {
  if (!document.getElementById('ax-page')) return;
  const tag = (e.target.tagName || '').toLowerCase(), typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); }
  else if (e.key === '/' && !typing && !UI.top()) { e.preventDefault(); palette(); }
});
// one navigation, not two: menu pages that are already tabs of the open page are hidden in the side menu and the phone strip
const normH = x => String(x || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
function applyDup(title) {
  if (title != null) TITLE = title;
  const own = new Set(TABS.flat().map(normH));
  document.querySelectorAll('.ax-sub .sub-l a').forEach(a => a.classList.toggle('tabdup', own.has(normH(a.getAttribute('href')))));
  // side menu: keep the page you are on (so you always see where you are), hide only its other tabs
  let kept = false;
  document.querySelectorAll('.ax-sp a').forEach(a => { const dup = own.has(normH(a.getAttribute('href'))), keep = dup && !kept && (a.classList.contains('on') || !document.querySelector('.ax-sp a.on')); if (keep) kept = true; a.classList.toggle('tabdup', dup && !keep); });
  const sub = document.getElementById('ax-sub'), vis = sub ? [...sub.querySelectorAll('.sub-l a:not(.tabdup)')] : [];
  if (sub && sub.querySelector('.sub-l')) sub.classList.toggle('hide', !vis.length);
  // phones: the section strip already names this page; its title is then not repeated
  const ci = curItem(), d = ci && depts().find(x => x.i === ci.di), ph = document.getElementById('ax-ph');
  const names = d && vis.length ? [d.name].concat(vis.map(a => a.textContent)).map(x => x.trim().toLowerCase()) : [];
  if (ph) ph.classList.toggle('dup', names.includes(String(TITLE).toLowerCase()));
}
// writes only when the text is another one: a bar that stays the same is not drawn again, so nothing in it blinks
const setH = (el, v) => { el = typeof el === 'string' ? document.querySelector(el) : el; if (!el) return false; const t = AX.html(v); if (el.__h === t && el.childNodes.length) return false; el.__h = t; el.innerHTML = t; return true; };
function drawNav() {
  const nav = document.getElementById('ax-nav'); if (!nav) return;
  setH(nav, railHtml());
  const sub = document.getElementById('ax-sub'), sh = subHtml(), sx = (sub.querySelector('.sub-l') || sub).scrollLeft;
  if (setH(sub, sh)) (sub.querySelector('.sub-l') || sub).scrollLeft = sx;   // no swoosh back from the start
  sub.classList.toggle('hide', !sh);
  { // the open page is always in view in the sliding page row (phones), without moving the page itself
    const row = sub.querySelector('.sub-l') || sub, on = sub.querySelector('a.on');
    if (on && row.scrollWidth > row.clientWidth) requestAnimationFrame(() => { const x = row.scrollLeft + on.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - on.offsetWidth) / 2; row.scrollTo({ left: Math.max(0, x), behavior: 'smooth' }); });
  }
  // phones: Home · Students · New test / series · Tests (Test studio) · Orders; the ☰ button in the top bar opens every section,
  // the search lists every Create action (28 Dec: the middle button opens the page #/make, cx/m-series.js)
  const ci = curItem(), inAcad = !!(ci && DEPTS[ci.di] && (DEPTS[ci.di][0] === 'Content' || ci.go.startsWith('#/seriespage')));
  const cm = CUR && CUR.mod, badge = id => ATT.filter(a => a.mod === id && a.badge).reduce((s, a) => s + (a.count || 0), 0);
  dock([['#/home', 'home', 'Home', cm === 'home', 0], AX.can('students') && ['#/students', 'users', 'Students', ['students', 'access', 'delreq'].includes(cm), badge('students')],
    AX.can('content', 'manage') && ['#/make', 'edit', 'New test', cm === 'make'],
    AX.can('content') && ['#/series', 'layers', 'Tests', cm === 'tests' || cm === 'series' || inAcad, badge('tests')],
    AX.can('store') && ['#/orders', 'cart', 'Orders', cm === 'orders' || cm === 'payments' || cm === 'wallets', badge('orders')]].filter(Boolean));
  // the ☰ button carries no count: the bell shows the total, and the menu shows each part's count once it is open
  const mb = document.getElementById('ax-menu');
  if (mb) setH(mb, icon('menu'));
  const bell = document.getElementById('ax-bell'), tot = ATT.reduce((s, a) => s + (a.count || 0), 0);
  if (bell) setH(bell, h`${icon('bell')}${tot ? h`<span class="dot">${tot > 99 ? '99+' : tot}</span>` : ''}`);
  const mw = document.getElementById('ax-mewrap'); if (mw) setH(mw, meCard());
  applyDup();
}
AX.redrawNav = drawNav;
// the bottom bar is drawn once; after that the black pill slides to the open part and only a changed number is written
function dock(L) {
  const el = document.getElementById('ax-bottom'); if (!el) return;
  setH(el, h`<i class="dk" aria-hidden="true"></i>${join(L, ([go, ic, t]) => go === '#/make' ? h`<a href="${go}" id="ax-make" class="ax-make" aria-label="New test or test series"><span class="bi">${icon(ic)}</span><span class="bt">${t}</span></a>` : h`<a href="${go}"><span class="bi">${icon(ic)}</span><span class="bt">${t}</span></a>`)}`);
  L.forEach(([go, , , on, n]) => {
    const a = el.querySelector(':scope>a[href="' + go + '"]'), b = a.querySelector('.nb'), v = n ? (n > 99 ? '99+' : String(n)) : ''; a.classList.toggle('on', !!on);
    if (!v) { if (b) b.remove(); } else if (!b) a.querySelector('.bi').insertAdjacentHTML('beforeend', AX.html(nb(n))); else if (b.textContent !== v) b.textContent = v;
  });
  dockPill();
}
function dockPill() {
  const el = document.getElementById('ax-bottom'), d = el && el.querySelector('.dk'), on = el && el.querySelector(':scope>a.on:not(.ax-make)'); if (!d) return;
  if (!on || !on.offsetWidth) { d.style.opacity = 0; return; }
  const x = on.offsetLeft + on.offsetWidth / 2 - d.offsetWidth / 2, hid = d.style.opacity !== '1';
  if (hid) d.style.transition = 'opacity .2s ease'; d.style.setProperty('--x', x + 'px'); d.style.opacity = 1;   // it slides only when it was in sight
  if (hid) { void d.offsetWidth; d.style.transition = ''; }
}

/* ---------- privacy screen + auto sign-out after 15 minutes without use ---------- */
let LAST = Date.now();
['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(ev => addEventListener(ev, () => { LAST = Date.now(); }, { passive: true, capture: true }));
// once: forget an auto sign-out switch saved by an older version, so a device that keeps the sign-in is not signed out
if (!AX.ls.get('cx_al2', null)) { AX.ls.del('cx_autolock'); AX.ls.set('cx_al2', 1); }
AX.autoLock = {
  get() { const v = AX.ls.get('cx_autolock', null); return v == null ? (S.legacy || !AX.ls.get('cx_tok', null)) : !!v; },
  set(v) { AX.ls.set('cx_autolock', !!v); }
};
setInterval(() => {
  if (!S.token || !document.getElementById('ax-page') || !AX.autoLock.get()) return;
  if (Date.now() - LAST > 15 * 60000) { AX.signOut().then(() => UI.toast('Signed out after 15 minutes without use', { tone: 'warn', ms: 6000 })); }
}, 30000);
const priv = on => { if (S.token && document.getElementById('ax-page')) document.body.classList.toggle('privacy', on); };
document.addEventListener('visibilitychange', () => priv(document.hidden));
addEventListener('blur', () => priv(true)); addEventListener('focus', () => priv(false));
function navSheet() {
  const me = S.me || {}, dk = AX.theme.get() === 'dark';
  UI.drawer({ title: 'Menu', size: 'side left md-drawer',
    body: h`<div class="md-hero md-top"><button type="button" class="md-me" id="md-me">${UI.avatar(me.name || 'Owner', me.username || 'owner')}<span class="grow" style="min-width:0"><b class="ell">${me.name || 'Owner'}</b><small class="ell">${me.owner ? 'Owner · full access' : 'Team · @' + (me.username || '')}</small></span>${icon('chevR', 15)}</button>
        <button type="button" class="md-tt" id="md-sr" aria-label="Search students, orders and tests" title="Search">${icon('search', 18)}</button><button type="button" class="md-tt" id="md-tt" aria-label="Switch to ${dk ? 'light' : 'dark'} theme" title="Theme">${icon(dk ? 'sun' : 'moon', 18)}</button></div>
      <div class="inp-wrap search md-q">${icon('search', 16)}<input class="inp" id="md-q" type="search" placeholder="Search pages, students, orders" autocomplete="off" aria-label="Search pages, students, orders"></div><nav class="ax-md" id="md-nav" aria-label="Pages">${menuHtml()}</nav>
      <div class="md-ft"><a class="btn" href="#/settings" data-close>${icon('settings', 16)} Settings</a><button type="button" class="btn" id="md-help">${icon('info', 16)} Help</button></div>`,
    onOpen(el, close) {
      const q = el.querySelector('#md-q'), nav = el.querySelector('#md-nav');
      const tt = el.querySelector('#md-tt');   // one button: sun in dark mode, moon in light mode
      tt.addEventListener('click', () => { AX.theme.toggle(); const d = AX.theme.get() === 'dark'; AX.set(tt, icon(d ? 'sun' : 'moon', 18)); tt.setAttribute('aria-label', 'Switch to ' + (d ? 'light' : 'dark') + ' theme'); try { navigator.vibrate && navigator.vibrate(6); } catch (e) {} });
      el.querySelector('#md-me').addEventListener('click', () => { close(); setTimeout(profile, 80); });
      el.querySelector('#md-sr').addEventListener('click', () => { close(); setTimeout(palette, 80); });
      el.querySelector('#md-help').addEventListener('click', () => { close(); setTimeout(help, 80); });
      // the search of the top bar lives here on phones: pages first, then one row that searches students, orders and tests
      const all = () => { const v = q.value.trim(); return v ? h`<button type="button" class="md-all" data-all>${icon('search', 17)}<span class="grow">Search students, orders and tests for “${v}”</span>${icon('chevR', 16)}</button>` : ''; };
      q.addEventListener('input', () => AX.set(nav, h`${all()}${menuHtml(q.value)}`));
      q.addEventListener('keydown', e => { if (e.key === 'Enter') { const a = nav.querySelector('a.md-i') || nav.querySelector('[data-all]'); if (a) { e.preventDefault(); a.click(); } } });
      nav.addEventListener('click', e => { if (e.target.closest('a.md-i')) return close(); if (e.target.closest('[data-all]')) { const v = q.value.trim(); close(); return setTimeout(() => palette(v), 80); }
        const g = e.target.closest('[data-mdg]'); if (!g || q.value.trim()) return;
        const O = mdOpen(), n = g.dataset.mdg; if (O.has(n)) O.delete(n); else O.add(n);
        AX.ls.set('cx_md_open', [...O]);
        const y = el.querySelector('.m-b') || nav.parentElement, top = y ? y.scrollTop : 0, nt = nav.scrollTop;
        AX.set(nav, menuHtml('')); if (y) y.scrollTop = top; nav.scrollTop = nt; const nb2 = nav.querySelector('[data-mdg="' + CSS.escape(n) + '"]'); if (nb2) nb2.focus({ preventScroll: true }); });
      if (!UI.isPhone()) setTimeout(() => q.focus(), 60);
    } });
}
// profile: who is signed in, and everything about the own account in one place
function profile() {
  const me = S.me || {}, name = me.name || 'Owner';
  const row = (act, ic, t, sub) => h`<button class="li click pf-row" data-close data-act="${act}"><span class="si">${icon(ic)}</span><span class="grow"><span class="t">${t}</span>${sub ? h`<span class="s">${sub}</span>` : ''}</span>${icon('chevR', 16)}</button>`;
  UI.modal({ title: null, size: 'narrow', foot: null,
    body: h`<div class="pf-head">${UI.avatar(name, me.username || 'owner', 'lg')}<div class="grow"><div class="pf-n">${name}</div><div class="sm mut">${me.owner ? 'Owner · full access' : 'Team member · @' + (me.username || '')}</div></div></div>
      <div class="list pf-list">
        ${me.owner && !S.legacy ? row('edit', 'edit', 'Edit profile', PROF && PROF.mobile ? AX.fmt.mobile(PROF.mobile) + (PROF.email ? ' · ' + PROF.email : '') : 'Your name, mobile number and e-mail') : ''}
        ${!S.legacy ? row('pw', 'key', 'Password', 'Change your sign-in password') : ''}
        ${!S.legacy ? row('tfa', 'shieldCheck', 'Two-step sign-in', 'Authenticator app and recovery codes') : ''}
        ${!S.legacy ? row('dev', 'device', 'Where you are signed in', 'See and sign out your devices') : ''}
        ${row('theme', AX.theme.get() === 'dark' ? 'sun' : 'moon', AX.theme.get() === 'dark' ? 'Light theme' : 'Dark theme')}
        ${row('set', 'settings', 'Settings', 'This device, shortcuts, links')}
        ${row('site', 'external', 'Open student website')}
      </div><button class="btn danger block mt16" data-close data-act="out">${icon('logout')} Sign out</button>`,
    onOpen(el) { AX.act(el, { edit: editProfile, pw: () => AX.go('team/security'), tfa: () => AX.go('settings'), dev: () => AX.go('team/sessions'), theme() { AX.theme.toggle(); drawNav(); },
      set: () => AX.go('settings'), site: () => window.open('./', '_blank', 'noopener'), out: () => { if (AX.sto && AX.sto.forget) AX.sto.forget(); AX.signOut(); } }); } });
}
function editProfile() {
  const p = PROF || {};
  UI.modal({ title: 'Your profile', sub: 'Only shown inside this admin panel. Students never see it.', size: 'narrow',
    body: h`<form id="pf" class="col gap16" autocomplete="off" novalidate>
      ${AX.f.input({ name: 'name', label: 'Your name', value: p.name || '', max: 60, placeholder: 'e.g. Sanjay Joshi', auto: 'name' })}
      ${AX.f.input({ name: 'mobile', label: 'Mobile number', value: p.mobile || '', type: 'tel', inputmode: 'numeric', max: 14, placeholder: '10-digit number', auto: 'tel' })}
      ${AX.f.input({ name: 'email', label: 'E-mail', value: p.email || '', type: 'email', inputmode: 'email', max: 120, placeholder: 'you@example.com', auto: 'email' })}</form>`,
    foot: h`<button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="save" data-busy="Saving…">${icon('check', 16)} Save</button>`,
    onOpen(el, close) {
      const f = el.querySelector('#pf');
      AX.act(el, { async save(b) {
        AX.f.clearErrors(f); const v = AX.f.read(f), mb = String(v.mobile).replace(/\D/g, '').slice(-10);
        if (v.name.trim().length < 2) return AX.f.error(f, 'name', 'Type your name');
        if (v.mobile.trim() && !/^[6-9]\d{9}$/.test(mb)) return AX.f.error(f, 'mobile', 'Enter a 10-digit mobile number');
        if (v.email.trim() && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v.email.trim())) return AX.f.error(f, 'email', 'This e-mail does not look right');
        await UI.busy(b, async () => {
          const r = await AX.api.call('cbt_admin_profile', 'save', { name: v.name.trim(), mobile: mb, email: v.email.trim() });
          if (!r.ok) return r.detail && ['name', 'mobile', 'email'].includes(r.detail) ? AX.f.error(f, r.detail, 'Please check this') : UI.toast(AX.errText(r, 'supabase_v72_owner_profile.sql'), { tone: 'bad' });
          PROF = r; applyProf(); S.save(!!AX.ls.get('cx_tok', null)); close(); UI.toast('Profile saved'); drawNav();
          const pb = document.getElementById('ax-prof'); if (pb) AX.set(pb, UI.avatar(S.me.name, 'owner', 'sm'));
          if (CUR && CUR.mod === 'home') route();
        });
      } });
    } });
}
async function heartbeat() {
  if (!S.token || S.legacy) return;
  const r = await AX.api.rpc('cbt_admin_me', {});
  if (!r.ok) return;           // auth errors already send the user to sign-in
  const before = JSON.stringify(S.me && S.me.perms);
  S.me = r.me; applyProf(); S.id = r.session; S.save(!!AX.ls.get('cx_tok', null));
  if (JSON.stringify(r.me.perms) !== before) { UI.toast('Your access was updated by the owner'); drawNav(); route(); }
}

/* ---------- router ---------- */
// top-left trail: a back arrow on every page but home; the group name goes home, the module name goes to its first page
const NAV = [], POS = {};   // POS: how far each page was scrolled when it was left
// tab = {title, href} of the open tab (shown when the page has tabs), sub = name of an opened item (student, test…)
// ttl, tip: the page's name in the middle of the phone's top bar; a tap on it says what the page is for
function crumb(m, sub, tab, ttl, tip) {
  // the first tab (or a tab named like the module) is the module's own page: it is not a level of its own
  if (!sub && tab && (tab.title === m.title || (TABS[0] && tab.href === TABS[0][0]))) tab = null;
  const sep = icon('chevR', 14), last = sub || (tab && tab.title) || m.title, name = ttl || last;
  // logical parent of this page: the opened item's tab or module, else the module, else Home
  let up = null;
  if (sub) up = tab ? { t: tab.title, href: tab.href } : { t: m.title, href: '#/' + m.id };
  else if (tab && tab.href !== '#/' + m.id) up = { t: m.title, href: '#/' + m.id };
  else if (CUR.parts.length && m.id !== 'home') up = { t: m.title, href: '#/' + m.id };
  const real = up && (sub || !TABS.length);                 // phones: a page inside another one has a back arrow in place of the menu button; tabs of one page do not
  if (!up && m.id !== 'home') up = { t: m.group || 'Home', href: '#/home' };
  const back = up ? h`<button type="button" class="ibtn sm line cb-back" data-act="back" data-href="${up.href}" aria-label="${'Back to ' + up.t}" title="${'Back to ' + up.t}">${icon('chevL', 16)}</button>` : '';
  const grp = m.group && m.id !== 'home' ? h`<a href="#/home" class="cb-grp">${m.group}</a>${sep}` : '';
  const trail = !sub && !tab ? h`${grp}<b class="ell" aria-current="page">${m.title}</b>`
    : h`${grp}<a href="#/${m.id}" class="cb-mod">${m.title}</a>${sep}${sub && tab ? h`<a href="${tab.href}" class="cb-tab">${tab.title}</a>${sep}` : ''}<b class="ell" aria-current="page">${last}</b>`;
  const row = real ? h`<a class="cb-up" href="${up.href}" data-act="back" data-href="${up.href}" aria-label="${'Back to ' + up.t}">${icon('chevL', 22)}<span>${up.t}</span></a>` : '';
  return h`${back}<nav class="cb-trail" aria-label="Breadcrumb">${trail}</nav><span class="cb-ttl ${String(name).length > 22 ? 'long' : ''}" ${tip ? h`data-tip="${tip}"` : ''}>${name}</span>${row}`;
}
let TTL = '';
function setCrumb(x) {
  if (!setH('#ax-crumb', x)) return;
  document.documentElement.classList.toggle('has-up', !!document.querySelector('#ax-crumb .cb-up'));
  const t = document.querySelector('#ax-crumb .cb-ttl'), v = t ? t.textContent : ''; if (t && TTL && v !== TTL) t.classList.add('new'); TTL = v;   // another name comes in softly
}
// back goes to the logical parent: real history when the previous page is that parent, else straight to it
function goBack(href) {
  if (!href) href = CUR.mod !== 'home' && CUR.parts.length ? '#/' + CUR.mod : '#/home';
  if (NAV.length > 1 && NAV[NAV.length - 2] === href) history.back(); else location.hash = href;
}
// page-header buttons other than the main one show just their icon (the name stays as the tooltip and for screen readers)
function iconify(pa) {
  if (!pa) return;
  pa.querySelectorAll('.btn').forEach(b => {
    if (b.classList.contains('ico') || b.querySelector('.bl') || !b.querySelector('svg, .ax-ic')) return;
    const name = [...b.childNodes].filter(x => x.nodeType === 3).map(x => x.textContent).join('').trim(); if (!name) return;
    [...b.childNodes].forEach(x => { if (x.nodeType === 3 && x.textContent.trim()) { const s = document.createElement('span'); s.className = 'bl'; s.textContent = x.textContent.trim(); x.replaceWith(s); } });
    if (!b.classList.contains('pri')) b.classList.add('ico'); if (!b.title) b.title = name; if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', name);
  });
}
// phones (owner, 29 Dec 2026): every page has the same top as Students: menu, the page's name, bell; below it one row with the
// tabs in a glass pill and the page's buttons as round glass buttons. More than two buttons go into one "more" button.
function fitHead() {
  const ph = document.getElementById('ax-ph'), tb = document.getElementById('ax-tabs'), page = document.getElementById('ax-page'); if (!ph || !tb || !page) return;
  const on = UI.isPhone(), pa = ph.querySelector('.pa'), rich = !!(pa && pa.querySelector('.seg,select,input'));   // rich: Home in the dark theme has its own controls here
  const cls = (e, c, v) => { if (e.classList.contains(c) !== !!v) e.classList.toggle(c, !!v); };
  cls(ph, 'hd', on && !rich); let n = 0;
  if (on && !rich && pa) {
    const up = document.querySelector('#ax-crumb .cb-up'), to = up && up.getAttribute('href'), tabs = !tb.classList.contains('hide');
    const all = [...pa.children].filter(b => b.matches('.btn') && !b.matches('.pa-more')), B = all.filter(b => { const own = !!to && b.getAttribute('href') === to; cls(b, 'mv', own); return !own; });   // the back arrow does this already
    let more = pa.querySelector('.pa-more'); const fold = tabs && B.length > 2;
    if (fold) { const main = B.find(b => b.matches('.pri')); B.forEach(b => cls(b, 'mv', b !== main)); n = main ? 2 : 1; } else n = B.length;
    if (fold && !more) { more = document.createElement('button'); more.type = 'button'; more.className = 'btn pa-more'; more.setAttribute('aria-label', 'More'); more.innerHTML = AX.html(icon('moreV', 20)); pa.append(more); }
    else if (!fold && more) more.remove();
    cls(ph, 'solo', !tabs);
  }
  cls(ph, 'none', on && !rich && !n);
  const w = n ? n * 44 + (n - 1) * 8 + 10 + 'px' : '0px'; if (tb.style.getPropertyValue('--paw') !== w) tb.style.setProperty('--paw', w);   // on the strip itself: on the page it would restyle every row
  cls(document.documentElement, 'has-tabs', on && !tb.classList.contains('hide'));
  if (!on) cls(tb, 'tight', false); else if (!tb.classList.contains('hide')) { const k = tb.clientWidth + '|' + tb.textContent; if (tb.__fit !== k) { tb.classList.remove('tight'); const over = tb.scrollWidth - tb.clientWidth; cls(tb, 'tight', over > 0 && over < tb.childElementCount * 12); tb.__fit = k; } }
}
document.addEventListener('click', e => {
  const m = e.target.closest && e.target.closest('.pa-more'); if (!m) return;
  UI.menu(m, [...m.parentElement.querySelectorAll('.btn.mv')].map(b => ({ label: b.getAttribute('aria-label') || b.textContent.trim(), svg: (b.querySelector('svg') || {}).outerHTML, fn: () => b.click() })));
});
// the same tabs again: move the mark and the numbers, keep the strip (so the black pill slides and nothing blinks)
function retab(tb, o, m) {
  const T = o.tabs.filter(t => !t.perm || AX.can(...[].concat(t.perm))), A = [...tb.querySelectorAll(':scope>a')];
  if (A.length !== T.length || T.some((t, i) => A[i].getAttribute('href') !== (t.href || '#/' + m.id + '/' + t.id))) return false;
  T.forEach((t, i) => { const a = A[i], e = a.querySelector('em'); a.classList.toggle('on', t.id === o.tab); if (!t.count) { if (e) e.remove(); } else if (e) { if (e.textContent !== String(t.count)) e.textContent = t.count; } else a.append(Object.assign(document.createElement('em'), { textContent: t.count })); });
  return true;
}
/* ---------- smooth switching ----------
   A page that was open before is shown again at once, just as it was left. The fresh one is drawn behind it, out of sight, and
   takes its place when it is complete: no grey boxes, no jump, and not one request more than before. The same happens when a page
   loads itself again after a change. Kept in memory only, for the signed-in person only, the last KEEP_MAX pages. */
const KEEP = new Map(), KEEP_MAX = 10, KEEP_WAIT = 6000;   // KEEP: address → {el, head, cls, who}
const whoAmI = () => S.token + '|' + JSON.stringify((S.me || {}).perms || '') + ((S.me || {}).owner ? 1 : 0);
let LIVE_BODY = null, HEAD_O = null, FRESH = false;         // the body in use, its last header, and whether it is complete
const isForm = i => i.type === 'checkbox' || i.type === 'radio' ? i.checked !== i.defaultChecked : i.tagName === 'SELECT' ? i.options.length && i.selectedIndex !== Math.max(0, [...i.options].findIndex(o => o.defaultSelected)) : i.type !== 'file' && i.value !== i.defaultValue;
const touched = el => [...el.querySelectorAll('input,select,textarea')].some(isForm);   // something typed or picked: never shown again as if it were still there
AX.on('auth:lost', () => KEEP.clear());
const waits = el => [...el.querySelectorAll('.skel')].some(x => !x.closest('[data-later]'));   // [data-later]: a part that loads only when it is looked at
function putAway(hs) {
  if (!hs || !LIVE_BODY || !FRESH || LIVE_BODY.querySelector('[data-err]') || waits(LIVE_BODY) || touched(LIVE_BODY)) return;
  const ph = document.getElementById('ax-ph'), scr = []; for (const e of LIVE_BODY.getElementsByTagName('*')) if (e.scrollLeft || e.scrollTop) scr.push([e, e.scrollLeft, e.scrollTop]);   // rows that were moved sideways stay moved
  KEEP.delete(hs); KEEP.set(hs, { el: LIVE_BODY, head: HEAD_O, cls: ph ? ph.className : 'ph', who: whoAmI(), scr });
  if (KEEP.size > KEEP_MAX) KEEP.delete(KEEP.keys().next().value);
}
// the page shown again is a picture of itself: links work, any other tap waits for the fresh page and is made there
function still(el, body) {
  el.classList.remove('enter', 'arr'); el.classList.add('ax-was'); el.setAttribute('aria-hidden', 'true');
  if (el.__still) { el.__still.to = body; el.__still.tap = null; return; }
  const st = el.__still = { to: body, tap: null }, stop = e => { if (el.classList.contains('ax-was')) { e.stopPropagation(); return true; } };
  ['mousedown', 'touchstart', 'pointerdown', 'pointerup', 'input', 'change', 'keydown', 'submit'].forEach(t => el.addEventListener(t, e => { if (stop(e) && t === 'mousedown' && e.target.closest('input,select,textarea')) e.preventDefault(); }, { capture: true, passive: t === 'touchstart' }));
  el.addEventListener('click', e => {
    if (!stop(e)) return; const a = e.target.closest('a[href]'); if (a && !a.dataset.act) return;
    e.preventDefault(); const b = e.target.closest('[data-act],button,input,select,textarea,summary'); if (b) st.tap = { b, at: Date.now() };
  }, true);
}
// the same button on the fresh page: same action, same row (its data), same part of the page, same words; if several are alike, the one at the same place
const twin = (b, was, body) => { const d = o => { const up = o.parentElement.closest('[id]:not(#ax-body):not(#ax-page)'); return JSON.stringify([o.tagName, o.id, o.name || '', Object.assign({}, o.dataset), up ? up.id : '', o.textContent.trim().slice(0, 80)]); };
  const k = d(b), f = r => [...r.querySelectorAll(b.tagName)].filter(o => d(o) === k), A = f(was), B = f(body); return A.length === B.length || B.length === 1 ? B[B.length === 1 ? 0 : A.indexOf(b)] : null; };
function takeOver(body) {   // the fresh page is complete: it takes the place of the one shown meanwhile
  const was = document.querySelector('#ax-page>.ax-was'); tidy(); fitHead(); body.classList.remove('buf'); if (!was) return;
  const t = was.__still && was.__still.tap, to = t && Date.now() - t.at < 1500 && twin(t.b, was, body); was.remove(); thumbs();
  if (to) { if (to.matches('input:not([type=checkbox]):not([type=radio]),select,textarea')) to.focus({ preventScroll: true }); else to.click(); }
}
function route(opt) {
  const keep = !!(opt && opt.keep), y0 = keep ? scrollY : 0;   // keep = refresh the open page in place (after a change elsewhere)
  const p = AX.parseHash();
  let m = AX.mods[p.mod];
  if (!m) { history.replaceState(null, '', '#/home'); m = AX.mods.home; p.mod = 'home'; p.parts = []; }
  UI.closeAll();
  const n = ++ROUTE_N;
  const PREV = CUR, hs = location.hash, left = NAV[NAV.length - 1];
  // soft: a switch inside one section (the module says so). Only the content changes; the bar, the header and the tab strip stay as they are.
  const soft = !keep && !!(PREV && m.soft && AX.allowed(m) && document.getElementById('ax-body') && m.soft(PREV));
  const y1 = scrollY; if (left && left !== hs) POS[left] = y1;
  const viaTab = TABS.some(t => t.includes(location.hash));   // opened from the page's own tab strip (it may be another module, e.g. Orders ↔ Payments)
  const page = document.getElementById('ax-page'), tb = document.getElementById('ax-tabs');
  if (!keep && left) putAway(left);
  CUR = { mod: m.id, parts: p.parts, q: p.q }; TABS = [];
  drawNav();
  const wentBack = NAV[NAV.length - 2] === hs; if (wentBack) NAV.pop(); else if (NAV[NAV.length - 1] !== hs) NAV.push(hs);
  // which way the page slides in: deeper = from the right, back = from the left, another tab or section = by its place in the strip or menu
  const secOf = id => depts().findIndex(d => d.L.some(it => it[1] && (it[1] === '#/' + id || it[1].startsWith('#/' + id + '/') || it[1].startsWith('#/' + id + '?'))));
  const tabAt = f => tb ? [...tb.querySelectorAll(':scope>a')].findIndex(f) : -1;
  const side = (a, b) => a < 0 || b < 0 || a === b ? 'tab' : b > a ? 'right' : 'left';
  const dir = !PREV ? '' : viaTab || soft ? side(tabAt(a => a.classList.contains('on')), tabAt(a => a.getAttribute('href') === hs)) : wentBack ? 'back' : PREV.mod === m.id ? (p.parts.length > PREV.parts.length ? 'fwd' : p.parts.length < PREV.parts.length ? 'back' : 'tab') : side(secOf(PREV.mod), secOf(m.id));
  const oldBody = document.getElementById('ax-body'), holdH = oldBody ? Math.min(oldBody.offsetHeight, innerHeight) : 0;
  let body = oldBody, was = null;
  if (soft) {
    clearTimeout(ENTER_T); page.classList.remove('enter');
    const ph = document.getElementById('ax-ph'), nh = document.createElement('div'), nb = document.createElement('div');   // new nodes: the listeners of the page before go with the old ones
    nh.id = 'ax-ph'; nh.className = ph.className; ph.replaceWith(nh);
    nb.id = 'ax-body'; page.dataset.dir = dir; if (PREV.mod !== m.id || PREV.parts.join('/') !== p.parts.join('/')) { nb.className = 'enter'; nb.addEventListener('animationend', e => { if (e.target === nb) nb.classList.remove('enter'); }); }
    page.querySelectorAll(':scope>.ax-was').forEach(e => e.remove()); oldBody.replaceWith(nb); body = nb;
  } else if (!keep || !oldBody) {
    const seen = page.querySelector(':scope>.ax-was'), K = KEEP.get(hs), again = left === hs && oldBody;   // again: the page loads itself once more after a change
    was = !AX.allowed(m) ? null : again ? (seen || (oldBody.querySelector('.skel') || !oldBody.childElementCount ? null : oldBody)) : K && K.who === whoAmI() ? K.el : null;
    const nh = document.createElement('div'); nh.id = 'ax-ph'; nh.className = 'ph'; if (K && was === K.el) nh.className = K.cls;
    body = document.createElement('div'); body.id = 'ax-body';
    let strip = tb; if (!strip) { page.innerHTML = ''; strip = document.createElement('nav'); strip.className = 'ptabs hide'; strip.id = 'ax-tabs'; page.append(strip); }
    const at = again && scrollY;
    [...page.children].forEach(e => { if (e !== strip && e !== was) e.remove(); });   // the strip itself is never taken out: its pill slides
    strip.before(nh); strip.after(body);
    page.classList.remove('enter'); page.dataset.dir = again ? '' : dir;
    if (was) {
      body.className = 'buf'; still(was, body); if (!again) was.classList.add('enter');
      if (!was.isConnected) { body.after(was); (K.scr || []).forEach(([e, x, y]) => { e.scrollLeft = x; e.scrollTop = y; }); }
      window.scrollTo(0, again ? at : wentBack ? POS[hs] || 0 : 0);
    } else {
      window.scrollTo(0, 0); void page.offsetWidth; page.classList.add('enter'); body.className = 'enter';
      if (holdH) body.style.minHeight = holdH + 'px';   // the page below does not jump up while this one loads
      clearTimeout(ENTER_T); ENTER_T = setTimeout(() => { if (n === ROUTE_N) { page.classList.remove('enter'); const b = document.getElementById('ax-body'); if (b) { b.style.minHeight = ''; b.classList.remove('enter'); } } }, 2600);
    }
  } else page.classList.remove('enter');
  LIVE_BODY = body; FRESH = false; const kept = was && KEEP.get(hs) && KEEP.get(hs).head, t0 = performance.now(); if (!keep) HEAD_O = null;
  const ctx = {
    el: body, mod: m, parts: p.parts, q: p.q, again: !!was,   // again: the page is on the screen already, so the fresh one must not play its opening effects
    alive: () => n === ROUTE_N,
    head(o, first) {
      if (n !== ROUTE_N) return;
      if (!first) HEAD_O = o;
      AX.set('#ax-ph', h`<div class="pt"><h1>${o.title || m.title}${o.sub ? h`<button type="button" class="ph-tip" data-tip="${o.sub}" aria-label="About this page">${icon('info', 15)}</button>` : ''}</h1>${o.lead ? h`<p class="ph-lead">${o.lead}</p>` : ''}</div>${o.actions || o.sub ? h`<div class="pa">${o.sub ? h`<button type="button" class="ph-tip ph-tip-m" data-tip="${o.sub}" aria-label="About this page">${icon('info', 15)}</button>` : ''}${o.actions || ''}</div>` : ''}`);
      iconify(document.querySelector('#ax-ph .pa'));
      const tb = document.getElementById('ax-tabs'), T = (o.tabs || []).filter(t => !t.perm || AX.can(...[].concat(t.perm)));
      if (T.length && !tb.classList.contains('hide') && retab(tb, o, m)) { /* the same strip: only the mark and the numbers moved */ }
      else if (T.length) { tb.classList.remove('hide', 'has-thumb'); tb.scrollLeft = 0; AX.set(tb, join(T, t => h`<a href="${t.href || '#/' + m.id + '/' + t.id}" class="${t.id === o.tab ? 'on' : ''}">${t.icon ? icon(t.icon, 16) : ''}${t.title}${t.count ? h`<em>${t.count}</em>` : ''}</a>`)); }
      else if (first && viaTab) tb.querySelectorAll(':scope>a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === hs));   // the tab just tapped is marked at once
      else tb.classList.add('hide');
      TABS = T.map((t, i) => [t.href || '#/' + m.id + '/' + t.id].concat(i ? [] : '#/' + m.id));
      const ot = o.crumbTab !== false && o.tabs && o.tab != null && o.tabs.find(t => t.id === o.tab), tab = ot ? { title: ot.title, href: ot.href || '#/' + m.id + '/' + ot.id } : null;
      if (first && viaTab) TABS = [[hs]];
      setCrumb(crumb(m, o.crumb, tab, o.bar || (o.crumb && o.crumb !== o.title && !o.title ? o.crumb : o.title || m.title), o.sub));
      fitHead(); thumbs();
      { const on = tb.querySelector('a.on'); if (on && tb.scrollWidth > tb.clientWidth) requestAnimationFrame(() => { const r = on.getBoundingClientRect(), c = tb.getBoundingClientRect(); if (r.left < c.left || r.right > c.right) tb.scrollTo({ left: Math.max(0, tb.scrollLeft + r.left - c.left - (tb.clientWidth - on.offsetWidth) / 2), behavior: 'smooth' }); }); }
      applyDup(o.title || m.title);
      document.title = (o.title || m.title) + ' · Aspiron Control';
    },
    reload: () => route(),
    refresh: () => route({ keep: true })
  };
  if (!AX.allowed(m)) { ctx.head({ title: m.title }); AX.set(body, UI.noAccess(m.title)); return; }
  if (!soft && !keep) { if (kept) ctx.head(kept); else ctx.head({ title: m.title, sub: m.sub }, true); }
  if (!keep && !soft) {
    AX.set(body, UI.skeleton(5));
    if (!was) { const mo = new MutationObserver(() => { if (body.querySelector('.skel') && !body.textContent.trim()) return; mo.disconnect(); tidy(); if (performance.now() - t0 > 60) { body.classList.remove('enter'); void body.offsetWidth; body.classList.add('arr'); } }); mo.observe(body, { childList: true }); }   // the content comes in softly over the grey boxes
  }
  const unhold = () => { if (n === ROUTE_N) requestAnimationFrame(() => { body.style.minHeight = ''; }); };
  // done: everything is there (some pages draw in two steps: then the last grey box decides)
  const done = () => {
    if (n !== ROUTE_N) return; const late = performance.now() - t0;
    if (waits(body) && late < KEEP_WAIT) return setTimeout(done, 60);
    FRESH = true; if (!body.classList.contains('buf')) return;
    const gap = page.dataset.dir ? 240 - late : 0;   // never in the middle of the page's own coming in
    if (gap > 0) setTimeout(() => { if (n === ROUTE_N) takeOver(body); }, gap); else takeOver(body);
  };
  if (body.classList.contains('buf')) setTimeout(() => { if (n === ROUTE_N && body.classList.contains('buf')) takeOver(body); }, KEEP_WAIT);
  // the page shown again is painted first, only then the fresh one is worked out (a long list would hold up the tap for half a second on a slow phone)
  const first = was ? new Promise(r => { const t = setTimeout(r, 90); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); })); }) : Promise.resolve();
  first.then(() => n === ROUTE_N && m.render(ctx)).then(() => { unhold(); if (keep && n === ROUTE_N) scrollTo(0, y0); else if (soft && n === ROUTE_N) scrollTo(0, wentBack ? POS[hs] || 0 : left === hs ? y1 : 0); else if (!was && wentBack && POS[hs] && n === ROUTE_N && scrollY < 2) scrollTo(0, POS[hs]); done(); }).catch(err => {
    console.error(err); unhold();
    if (n === ROUTE_N) { AX.set(body, h`<div class="card" data-err>${UI.empty({ tone: 'bad', icon: 'alert', title: 'This page hit a problem', text: String(err && err.message || err), action: h`<button class="btn sm" data-reload>${icon('refresh', 15)} Reload</button>` })}</div>`); done(); }
  });
}
AX.route = route;

AX.current = () => CUR;

/* ---------- every page, every module: long guide boxes fold to one line (tap to read), tables become cards on phones ---------- */
function tidy() {
  document.querySelectorAll('.callout.info:not([data-tidy])').forEach(c => {
    c.dataset.tidy = 1;
    if ((c.textContent || '').trim().length < 110 || c.querySelector('input,select,textarea')) return;
    c.classList.add('fold'); c.setAttribute('role', 'button'); c.setAttribute('aria-expanded', 'false'); c.tabIndex = 0;
    c.insertAdjacentHTML('beforeend', '<span class="fold-ch" aria-hidden="true"></span>');
  });
  document.querySelectorAll('table.tbl tbody tr:not([data-tidy])').forEach(tr => {
    tr.dataset.tidy = 1; const tb = tr.closest('table'); tb.classList.add('cardify');
    const heads = [...tb.querySelectorAll('thead th')].flatMap(th => Array(+th.colSpan || 1).fill((th.textContent || '').trim()));
    let i = 0; [...tr.children].forEach(td => { if (!td.hasAttribute('data-label') && heads[i]) td.setAttribute('data-label', heads[i]); i += +td.colSpan || 1; });
  });
}
let ENTER_T = 0;
// phones: the page title is big at the top; once it scrolls away the bar shows it small, on frosted glass
addEventListener('scroll', () => { const d = document.documentElement.classList; d.toggle('scrolled', scrollY > 56); d.toggle('scrolled-1', scrollY > 2); }, { passive: true });   // scrolled-1: the top bar's glass fades in at once, so nothing slides under bare buttons
// motion (premium skill): a black pill that slides between tabs, and numbers that count up on a page's first paint
const THUMB = {}, RM = matchMedia('(prefers-reduced-motion: reduce)');
function thumbs() {
  const seen = {};
  document.querySelectorAll('.ptabs:not(.hide), .seg, .s3-tabs').forEach(c => {
    const base = (c.id || c.classList[0]) + ':' + (CUR && CUR.mod), nth = seen[base] = (seen[base] || 0) + 1;   // each switch on the page keeps its own place
    const on = c.querySelector(':scope>.on, :scope>[aria-selected="true"]');
    let t = c.querySelector(':scope>.thumb');
    if (!on || !on.offsetWidth) { if (t) t.style.opacity = '0'; return; }
    const key = base + ':' + nth, r = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight };
    const put = v => { t.style.setProperty('--x', v.x + 'px'); t.style.setProperty('--y', v.y + 'px'); t.style.setProperty('--w', v.w + 'px'); t.style.setProperty('--h', v.h + 'px'); };
    if (!t) {
      if (getComputedStyle(c).position === 'static') c.style.position = 'relative';   // the pill is placed against its own strip
      t = document.createElement('span'); t.className = 'thumb'; t.setAttribute('aria-hidden', 'true'); c.prepend(t); c.classList.add('has-thumb');
      const was = c.matches('.s3-tabs,.ptabs') ? null : THUMB[key]; /* a new strip is another page: no sliding in */ t.style.transition = 'none'; put(was || r); void t.offsetWidth; t.style.transition = '';
    }
    t.style.opacity = '1'; put(r); THUMB[key] = r;
  });
  dockPill();
}
AX.thumbs = thumbs;
function countUp() {
  const page = document.getElementById('ax-page'); if (!page || !page.classList.contains('enter')) return;
  page.querySelectorAll('.k-v:not([data-cu]), .pc-v:not([data-cu]), .s3-tile .v:not([data-cu]), [data-count]:not([data-cu])').forEach(el => {
    el.dataset.cu = 1; if (RM.matches || navigator.webdriver || el.children.length) return;   // automated checks read the final number at once
    const txt = el.textContent, m = /^(\D*?)(\d[\d,]*(?:\.\d+)?)(\D*)$/.exec(txt.trim()); if (!m) return;
    const to = parseFloat(m[2].replace(/,/g, '')), dec = (m[2].split('.')[1] || '').length, comma = m[2].includes(',');
    if (!(to > 0) || to > 1e9) return;
    const fmt = v => m[1] + (comma ? v.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v.toFixed(dec)) + m[3];
    let last = fmt(0); el.textContent = last; const t0 = performance.now();
    const tick = now => {
      if (el.textContent !== last) return; // the page changed it: leave the new value alone
      const p = Math.min((now - t0) / 1000, 1); last = p < 1 ? fmt(to * (1 - Math.pow(1 - p, 4))) : txt; el.textContent = last;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
// a count badge pops when its number changes
function bumps() {
  document.querySelectorAll('.nb, .ibtn .dot, .ax-bottom .bi .nb').forEach(b => {
    const v = b.textContent; if (b.dataset.v !== undefined && b.dataset.v !== v && !RM.matches) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    b.dataset.v = v;
  });
}
const tidyLater = AX.u.debounce(() => { tidy(); fitHead(); thumbs(); countUp(); bumps(); }, 40);
addEventListener('resize', AX.u.debounce(() => { fitHead(); thumbs(); }, 120));
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.has-thumb')) requestAnimationFrame(() => requestAnimationFrame(thumbs)); });
// new content is folded and carded before it is painted (no jump a moment later); the rest can wait 40 ms
new MutationObserver(L => { if (L.some(m => [...m.addedNodes].some(n => n.nodeType === 1))) { tidy(); countUp(); } tidyLater(); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('click', e => {
  const c = e.target.closest && e.target.closest('.callout.fold'); if (!c || e.target.closest('a,button,input,select,textarea,label')) return;
  const on = c.classList.toggle('open'); c.setAttribute('aria-expanded', on ? 'true' : 'false');
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('fold')) { e.preventDefault(); e.target.click(); } });

/* ---------- attention centre ---------- */
async function refreshAttention() {
  ATT_AT = Date.now();
  const mods = Object.values(AX.mods).filter(m => m.attention && AX.allowed(m));
  const res = await Promise.all(mods.map(m => Promise.resolve().then(() => m.attention()).then(a => (a || []).map(x => Object.assign({ mod: m.id }, x))).catch(() => [])));
  ATT = res.flat().filter(a => a.count);
  drawNav();
  AX.emit('attention', ATT);
}
AX.refreshAttention = refreshAttention;
AX.getAttention = () => ATT.slice();
AX.on('data:changed', AX.u.debounce(refreshAttention, 800));
const LIVE = ['home'];   // pages without their own listener: redrawn in place after a change made anywhere
AX.on('data:changed', AX.u.debounce(() => { if (CUR && LIVE.includes(CUR.mod) && !CUR.parts.length && !UI.top() && !document.hidden) route({ keep: true }); }, 900));
function attention(anchor) {
  const tot = ATT.reduce((s, a) => s + (a.count || 0), 0);
  UI.modal({
    title: 'Needs attention', sub: tot ? AX.fmt.plural(tot, 'item') + ' waiting for you' : 'All clear', size: 'narrow',
    body: ATT.length ? h`<div class="list card pad0 flat">${join(ATT.sort((a, b) => (b.tone === 'bad') - (a.tone === 'bad')), a => h`<a class="li click" href="${a.go}" data-close style="color:var(--tx);text-decoration:none"><span class="av sm" style="--c:${a.tone === 'bad' ? '#ef4444' : a.tone === 'gold' ? '#c9a45c' : '#14b8a6'}">${icon(a.icon || 'bell', 15)}</span><div class="grow"><div class="t">${a.title}</div>${a.sub ? h`<div class="s">${a.sub}</div>` : ''}</div><span class="pill ${a.tone || 'pri'}">${a.count}</span>${icon('chevR', 16)}</a>`)}</div>`
      : UI.empty({ icon: 'checkCircle', title: 'Nothing waiting', text: 'Payments to verify, access requests, question reports and new reviews show up here.' }),
    foot: h`<button class="btn ghost sm" data-act="ref">${icon('refresh', 15)} Refresh</button><span class="sp"></span><button class="btn ghost" data-close>Close</button>`,
    onOpen(el, close) { AX.act(el, { async ref(b) { await UI.busy(b, refreshAttention); close(); attention(anchor); } }); }
  });
}

/* ---------- quick create ---------- */
/* Create Centre (P03): one launcher for the + button (computers) and Create (+) (phones). Each action opens its existing form or page.
   [title, icon, description, how] — how: {c: label of an AX.creates entry} · {m: module id to open} · {f: AX function, p: permission} */
const CC = [
  ['Academic', [['Create Test', 'fileText', 'Open the test editor', { c: 'New test' }], ['Create Test Series', 'layers', 'Name, price, photo and schedule, for the app and the store', { c: 'New series' }],
    ['Add Questions', 'list', 'Add a question to the question bank', { c: 'Bank question' }], ['Create Flashcards', 'book', 'Open Flash cards to write a deck', { m: 'flash' }],
    ['Create Question of the Day', 'target', 'Open Question of the Day', { m: 'qotd' }]]],
  ['Content', [['Upload Notes / PDF', 'upload', 'Choose a series, then upload to its Resources', { f: 'uploadResource', p: ['content', 'manage'] }],
    ['Add Video / Learning Resource', 'link', 'Choose a series, then add a Google Drive link', { f: 'uploadResource', p: ['content', 'manage'] }],
    ['Add PYQ Paper', 'file', 'A previous-year paper for the PYQ bank', { c: 'PYQ paper' }]]],
  ['Student', [['Add Student', 'userPlus', 'Create a student and an access code', { c: 'Student' }]]],
  ['Commerce', [['Create Coupon / Discount', 'percent', 'A coupon code for the store', { c: 'Coupon' }], ['Add Book / PDF', 'book', 'A book or PDF to sell on the store', { c: 'Store item' }],
    ['Record a Payment', 'wallet', 'A payment received outside the store', { c: 'Payment' }], ['Create Promotion Link', 'link', 'A link that tracks sales for a promoter', { c: 'Promotion link' }]]],
  ['Communication', [['Send Announcement', 'megaphone', 'A notice on students’ Home screen', { c: 'Notice' }], ['Send Push Notification', 'send', 'A notification on students’ phones', { c: 'Phone notification' }]]],
  ['Team', [['Add Team Member', 'team', 'Give someone access to this panel', { c: 'Team member' }]]]
];
// the actions this person may use (others are hidden)
function ccList() {
  const used = new Set(), out = [];
  CC.forEach(([g, L]) => L.forEach(([t, ic, d, how]) => {
    let run = null;
    if (how.c) { const c = AX.creates.find(x => x.label === how.c); if (c) used.add(c); if (c && (!c.perm || AX.can(...c.perm))) run = c.run; else return; }
    else if (how.m) { const m = AX.mods[how.m]; if (!m || !AX.allowed(m)) return; run = () => AX.go(how.m); }
    else if (how.f) { if (!AX[how.f] || (how.p && !AX.can(...how.p))) return; run = () => AX[how.f](); }
    out.push({ g, t, ic, d, run });
  }));
  AX.creates.filter(c => !used.has(c) && (!c.perm || AX.can(...c.perm))).forEach(c => out.push({ g: 'Other', t: c.label, ic: c.icon || 'plus', d: '', run: c.run }));
  return out;
}
AX.createList = ccList;   // the page #/make (m-series.js) shows the same actions
const ccRecent = () => { const r = AX.ls.get('cx_cc_recent', []); return Array.isArray(r) ? r : []; };
function createSheet() {
  const L = ccList(); if (!L.some(x => x.run)) return UI.toast('Nothing to create with your access', { tone: 'warn' });
  const rows = (q) => {
    const s = String(q || '').trim().toLowerCase(), M = L.filter(x => !s || (x.t + ' ' + x.d + ' ' + x.g).toLowerCase().includes(s));
    if (!M.length) return h`<div class="empty" style="padding:24px 8px">${icon('search', 22)}<span class="sm">No action matches “${q}”</span></div>`;
    const rec = s ? [] : ccRecent().map(t => L.find(x => x.t === t && x.run)).filter(Boolean).slice(0, 3);
    const groups = [...new Set(M.map(x => x.g))].map(g => [g, M.filter(x => x.g === g)]);
    const row = (x, tn) => h`<button type="button" class="cc-r t-${tn}" data-t="${x.t}"><span class="si">${icon(x.ic, 18)}</span><span class="grow"><b>${x.t}</b>${x.d ? h`<small>${x.d}</small>` : ''}</span></button>`;
    return h`${rec.length ? h`<div class="cc-g">Recently used</div><div class="cc-rec">${join(rec, x => h`<button type="button" class="cc-r cc-chip" data-t="${x.t}">${icon(x.ic, 15)}<b>${x.t}</b></button>`)}</div>` : ''}${join(groups, ([g, X], gi) => h`<div class="cc-g">${g}</div><div class="cc-grid">${join(X, x => row(x, TONES[gi % TONES.length]))}</div>`)}`;
  };
  UI.modal({ title: 'Create new', sub: 'Pick what to make — it opens the usual form.', size: 'cc-modal', foot: null,
    body: h`<div class="inp-wrap search cc-q">${icon('search', 16)}<input class="inp" id="cc-q" type="search" placeholder="Search actions…" autocomplete="off" aria-label="Search actions"></div><div class="cc-list" id="cc-list" role="list">${rows('')}</div>`,
    onOpen(el, close) {
      const q = el.querySelector('#cc-q'), box = el.querySelector('#cc-list');
      const go = b => { const x = L.find(y => y.t === b.dataset.t); if (!x || !x.run) return; AX.ls.set('cx_cc_recent', [x.t, ...ccRecent().filter(t => t !== x.t)].slice(0, 6)); close(); setTimeout(() => x.run(), 80); };
      q.addEventListener('input', () => AX.set(box, rows(q.value)));
      box.addEventListener('click', e => { const b = e.target.closest('button.cc-r'); if (b) go(b); });
      el.addEventListener('keydown', e => {
        const B = [...box.querySelectorAll('button.cc-r')], i = B.indexOf(document.activeElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!B.length) return; const j = i < 0 ? (e.key === 'ArrowDown' ? 0 : B.length - 1) : Math.max(0, Math.min(B.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))); B[j].focus(); }
        else if (e.key === 'Enter' && document.activeElement === q && B[0]) { e.preventDefault(); go(B[0]); }
      });
      if (!UI.isPhone()) setTimeout(() => q.focus(), 60);
    } });
}
AX.createSheet = createSheet;
function help() {
  UI.modal({ title: 'Help & shortcuts', size: 'narrow',
    body: h`<dl class="kv"><dt><span class="kbd">Ctrl K</span> or <span class="kbd">/</span></dt><dd>Search students, orders, tests and run commands</dd><dt><span class="kbd">Esc</span></dt><dd>Close a window</dd><dt>${icon('info', 14)} next to a title</dt><dd>What the page is for</dd><dt>${icon('bell', 14)}</dt><dd>Everything waiting for you</dd></dl>
      <div class="col gap6 mt16"><a class="btn sm ghost" style="justify-content:flex-start" href="./" target="_blank" rel="noopener">${icon('external', 15)} Student website / app</a><a class="btn sm ghost" style="justify-content:flex-start" href="#/settings" data-close>${icon('settings', 15)} Settings · light or dark theme</a></div>` });
}

/* ---------- command palette ---------- */
function palette(q0) {
  if (document.querySelector('.cmdk')) return;
  let items = [], sel = 0, seq = 0;
  const it = UI.modal({ title: null, foot: null, size: '', body: '', sheet: false });
  const ov = it.el.parentElement; it.el.remove();
  const box = document.createElement('div'); box.className = 'cmdk'; ov.appendChild(box);
  box.innerHTML = AX.html(h`<div class="ci">${icon('search', 20)}<input id="ck" placeholder="Search students, orders, tests, or type a command…" autocomplete="off" spellcheck="false"><button class="ibtn sm" data-close aria-label="Close">${icon('x')}</button></div><div class="cr" id="ckr"></div><div class="cf"><span><span class="kbd">↑↓</span> move</span><span><span class="kbd">Enter</span> open</span><span><span class="kbd">Esc</span> close</span></div>`);
  const inp = box.querySelector('#ck'), res = box.querySelector('#ckr');
  const base = () => {
    const nav = [];
    depts().forEach(d => d.L.forEach(it => { if (it[1] && it[1][0] === '#') nav.push({ g: 'Go to', title: it[0], sub: d.name, icon: d.ic, go: it[1] }); }));
    navItems().forEach(m => { if (!nav.some(x => modOf(x.go) === m.id)) nav.push({ g: 'Go to', title: m.title, sub: m.group || '', icon: m.icon, go: '#/' + m.id }); });
    const acts = AX.actions.concat(AX.creates).filter(a => !a.perm || AX.can(...a.perm)).map(a => ({ g: 'Actions', title: a.label, icon: a.icon || 'zap', run: a.run }));
    return { nav, acts };
  };
  const draw = () => {
    let g = null;
    AX.set(res, items.length ? join(items, (x, i) => { const head = x.g !== g ? (g = x.g, h`<div class="cg">${x.g}</div>`) : ''; return h`${head}<button class="co ${i === sel ? 'on' : ''}" data-i="${i}"><span class="ic">${icon(x.icon || 'arrowR', 17)}</span><span class="grow"><div class="b ell">${x.title}</div>${x.sub ? h`<div class="xs mut ell">${x.sub}</div>` : ''}</span>${x.tag ? UI.pill(x.tag, x.tone) : ''}</button>`; })
      : h`<div class="empty" style="padding:30px">${icon('search', 22)}<span class="sm">No match. Try a name, mobile number, order code, UTR or test title.</span></div>`);
    const on = res.querySelector('.co.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const search = AX.u.debounce(async () => {
    const q = inp.value.trim().toLowerCase(), n = ++seq, { nav, acts } = base();
    const lx = x => x.title.toLowerCase().includes(q) || (x.sub || '').toLowerCase().includes(q);
    items = q ? nav.filter(lx).concat(acts.filter(lx)) : nav.slice(0, 8).concat(acts.slice(0, 6));
    sel = 0; draw();
    if (q.length < 2) return;
    const prov = Object.values(AX.mods).filter(m => m.search && AX.allowed(m));
    const found = (await Promise.all(prov.map(m => Promise.resolve().then(() => m.search(q)).catch(() => [])))).flat();
    if (n !== seq) return;
    items = found.slice(0, 30).concat(items); sel = 0; draw();
  }, 180);
  const open = x => { if (!x) return; it.close(); if (x.run) x.run(); else if (x.go) location.hash = x.go; };
  inp.addEventListener('input', search);
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); open(items[sel]); }
  });
  res.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) open(items[+b.dataset.i]); });
  box.addEventListener('click', e => { if (e.target.closest('[data-close]')) it.close(); });
  if (typeof q0 === 'string') inp.value = q0;
  search(); setTimeout(() => inp.focus(), 30);
}
AX.palette = palette;

// installable app: the browser offers "Install app" only when a service worker controls the page (sw.js, network-first)
if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => AX.boot());
else setTimeout(() => AX.boot(), 0);
})();
