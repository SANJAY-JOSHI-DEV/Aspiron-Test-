/* =====================================================================
   Wallets — every student with wallet money, in one place: how much is left now, who used it, who paid without it.
   Add or remove money, take wallet money on an order that did not use it, make the login of a student who has none.
   AX.walletAsk(order): asked before an approval, so wallet money is never left over by mistake.
   Server: cbt_admin_refer 'get' {wallets:true} and 'take' (supabase_v147_wallets.sql) · 'adjust' / 'detail' (v52)
   ===================================================================== */
(function () {
'use strict';
const { h, icon, join, ui: UI, fmt } = AX;
const SQL = 'supabase_v147_wallets.sql';
const m10 = v => String(v || '').replace(/\D/g, '').slice(-10);
const can = () => AX.can('store', 'manage');
const W = { seg: 'left', q: '', n: 60, d: null };
const errText = r => r && r.error === 'missing' || r && r.error === 'action' ? 'Run ' + SQL + ' in Supabase first.' : r && r.error === 'too_much' ? 'The wallet does not have that much.'
  : r && r.error === 'order' ? 'This order cannot take wallet money (it is rejected, not paid yet, or not found).' : AX.errText(r);
const SEGS = [['left', 'Has money', x => x.balance > 0], ['used', 'Used', x => +x.used > 0], ['check', 'Bought without it', x => x.missed.length > 0], ['held', 'In an open order', x => +x.held > 0], ['all', 'All', () => true]];
const state = x => x.missed.length ? ['Not used on an order', 'warn'] : x.balance > 0 ? [+x.used > 0 ? 'Some used' : 'Not used', 'gold'] : +x.held > 0 ? ['In an open order', 'info'] : +x.used > 0 ? ['Used', 'ok'] : ['Empty', ''];

// takes wallet money on an order (undo: use = what it was before)
async function take(code, use) {
  const r = await AX.api.call('cbt_admin_refer', 'take', use == null ? { code } : { code, use: String(use) });
  if (r.ok) { if (AX.sto && AX.sto.changed) AX.sto.changed(); AX.emit('wallet:changed'); }
  return r;
}
// before an approval: the student has wallet money and this order does not use it. → 'take' | 'keep' | null (cancel)
AX.walletAsk = async o => {
  if (+o.wallet_used > 0 || !(+o.amount > 0)) return 'keep';
  const r = await AX.api.call('cbt_admin_refer', 'detail', { mobile: m10(o.mobile) });
  if (!r.ok) return ['missing', 'forbidden'].includes(r.error) || await UI.confirm({ title: 'The wallet could not be checked', yes: 'Approve anyway', text: 'If this student has wallet money, it stays in the wallet.' }) ? 'keep' : null;
  const bal = +r.balance || 0; if (bal <= 0) return 'keep';
  const use = Math.min(bal, +o.amount), rest = +o.amount - use;
  const v = await AX.sto.choose({ title: 'This student has ' + fmt.inr(bal) + ' in the wallet', sub: (o.name || '') + ' · order ' + o.code + ' · ' + fmt.inr(o.amount),
    text: h`This order does not use it. Look in your bank / UPI app${o.utr ? h` (UTR <b class="mono">${o.utr}</b>)` : ''}: how much money came?`,
    options: [{ v: 'take', icon: 'wallet', label: rest ? fmt.inr(rest) + ' came' : 'Nothing came', sub: 'Takes ' + fmt.inr(use) + ' from the wallet. ' + (bal - use ? fmt.inr(bal - use) + ' stays in it.' : 'The wallet is empty then.') },
      { v: 'keep', icon: 'check', label: 'The full ' + fmt.inr(o.amount) + ' came', sub: 'The ' + fmt.inr(bal) + ' stays in the wallet for the next purchase.' }] });
  if (v !== 'take') return v;
  const t = await take(o.code, use);
  if (!t.ok) { UI.toast(errText(t), { tone: 'bad', ms: 6000 }); return null; }
  o.wallet_used = t.wallet_used; o.amount = t.amount;
  return 'take';
};
// a number without a student account cannot see or use its wallet: make the login (no series is opened)
AX.walletLogin = async x => {
  if (!AX.can('students', 'manage')) return;
  if (!(await UI.confirm({ title: 'Make a login for ' + (x.name || 'this student') + '?', yes: 'Make the login', text: h`${fmt.mobile(x.mobile)} has no student account yet, so the wallet does not show for them. This makes the account and an access code. No series is opened.` }))) return;
  const r = await AX.api.admin('student_add', { name: x.name, mobile: m10(x.mobile) });
  if (!r.ok) return UI.toast(r.error === 'exists' ? 'This number has an account already. Refresh the page.' : r.error === 'name' ? 'No name for this number: add the student in Students.' : AX.errText(r), { tone: 'bad', ms: 6000 });
  if (AX.sto && AX.sto.changed) AX.sto.changed(); AX.emit('wallet:changed');
  AX.sto.doneSheet({ title: 'Login made', name: r.name || x.name, mobile: x.mobile, steps: [{ t: 'Student account made', tone: 'ok' }], acc: r.code,
    msg: `Hi ${String(x.name || '').trim().split(/\s+/)[0] || 'there'}! Your wallet money is safe in your account.\n\n1. Open ${AX.sto.siteBase()} and sign in with your mobile number and this access code: *${r.code}*\n2. In the same browser open the store and tap Buy now on your test series.\n3. Choose "Use my wallet" and pay only the rest.` });
};

AX.mod({
  id: 'wallets', title: 'Wallets', short: 'Wallets', icon: 'wallet', group: 'Sales & billing', order: 17, perm: 'store',
  sub: 'Who has wallet money now, who used it, and who bought without using it.',
  async render(ctx) {
    ctx.head({ title: 'Wallets', tabs: AX.money ? AX.money.tabs() : [], tab: 'wallets', crumbTab: false, sub: 'Wallet money goes down by itself when a student uses it on an order. Add or remove money here at any time.',
      actions: can() ? h`<button class="btn pri" data-act="add">${icon('plus', 16)} Add or remove money</button>` : '' });
    const ph = document.getElementById('ax-ph'); if (ph) AX.act(ph, { add: () => AX.walletPut({}) });
    if (!W.d) AX.set(ctx.el, UI.skeleton(4));
    const r = await AX.api.call('cbt_admin_refer', 'get', { wallets: true });
    if (!ctx.alive()) return;
    if (!r.ok || !r.wallets) {
      AX.set(ctx.el, r.ok || r.error === 'missing' ? h`<div class="card">${UI.empty({ tone: 'lock', icon: 'db', title: 'One-time setup needed', text: 'Open Supabase → SQL Editor and run ' + SQL + ' once. Then refresh.', action: h`<button class="btn sm" data-act="retry">${icon('refresh', 15)} Try again</button>` })}</div>` : UI.errorBox(r, 'wallets'));
      AX.act(ctx.el, { retry: () => ctx.reload() }); return;
    }
    W.d = r.wallets; paint(ctx); wire(ctx.el);
    // any change here or on an order: read the list again. Only the page is painted (no reload): an open window, e.g. with
    // an access code that is shown once, stays open.
    const again = AX.u.debounce(async () => { const x = await AX.api.call('cbt_admin_refer', 'get', { wallets: true }); if (x.ok && x.wallets && ctx.alive()) { W.d = x.wallets; paint(ctx); } }, 300);
    const offs = ['wallet:changed', 'orders:changed'].map(e => AX.on(e, () => ctx.alive() ? again() : offs.forEach(f => f())));
  }
});
const line = x => [+x.put ? 'added ' + fmt.inr(x.put) : '', +x.refer ? 'refer ' + fmt.inr(x.refer) : '', 'used ' + fmt.inr(x.used), +x.held ? 'in an open order ' + fmt.inr(x.held) : '', +x.removed ? 'removed ' + fmt.inr(x.removed) : ''].filter(Boolean).join(' · ');
function rows() {
  const q = W.q.trim().toLowerCase(), f = (SEGS.find(s => s[0] === W.seg) || SEGS[0])[2];
  const L = W.d.filter(x => q ? (x.name + ' ' + x.mobile + ' ' + x.missed.map(o => o.code).join(' ')).toLowerCase().includes(q) : f(x));
  if (!L.length) return h`<div class="card">${UI.empty({ icon: 'wallet', title: q ? 'Nobody matches' : 'Nobody here', text: q ? 'Try the name or the mobile number.' : W.seg === 'check' ? 'Everyone who bought with money in the wallet used it.' : 'Nothing to show in this list.' })}</div>`;
  return h`<div class="card pad0 list">${join(L.slice(0, W.n), x => { const s = state(x); return h`<div class="li wl">${UI.avatar(x.name || 'Student', x.mobile, 'sm')}<div class="grow"><div class="row gap6 wrap"><b class="ell">${x.name || 'Student'}</b>${UI.pill(s[0], s[1])}${x.student ? '' : UI.pill('No login yet', 'bad')}</div>
      <div class="xs mut">${fmt.mobile(x.mobile)} · ${line(x)} · ${fmt.ago(x.last_at)}</div></div>
      <div class="wl-b"><span class="xs mut">In the wallet</span><b class="num">${fmt.inr(x.balance)}</b></div>
      <div class="row gap6 wrap wl-a">${can() ? h`<button class="btn xs" data-act="adj" data-m="${x.mobile}">${icon('wallet', 13)} Wallet + / −</button>` : ''}<button class="btn xs ghost" data-act="hist" data-m="${x.mobile}">${icon('history', 13)} History</button>${x.student || !AX.can('students', 'manage') ? '' : h`<button class="btn xs ghost" data-act="login" data-m="${x.mobile}">${icon('key', 13)} Make login</button>`}</div>
      ${join(x.missed.slice(0, 3), o => h`<div class="callout warn sm wl-m">${icon('alert', 16)}<div class="grow">Order <a href="#" data-act="ord" data-code="${o.code}"><b class="mono">${o.code}</b></a> · ${o.title} · ${fmt.inr(o.amount)} was made without the wallet.</div>${can() ? h`<button class="btn xs" data-act="take" data-m="${x.mobile}" data-code="${o.code}">Check</button>` : ''}</div>`)}</div>`; })}</div>
    ${L.length > W.n ? h`<div class="row end mt12"><button class="btn sm" data-act="more">Show more (${L.length - W.n})</button></div>` : ''}`;
}
function paint(ctx) {
  const el = ctx.el, sum = k => W.d.reduce((s, x) => s + Math.max(0, +x[k] || 0), 0), n = f => W.d.filter(f).length;
  AX.set(el, h`<div class="kpis wl-k">
      ${UI.kpi({ label: 'In wallets now', value: fmt.inr(sum('balance')), icon: 'wallet', hero: true, foot: fmt.plural(n(x => x.balance > 0), 'student') })}
      ${UI.kpi({ label: 'Used', value: fmt.inr(sum('used')), icon: 'check', tone: 'ok', foot: fmt.plural(n(x => +x.used > 0), 'student') + ' · approved orders' })}
      ${UI.kpi({ label: 'In an open order', value: fmt.inr(sum('held')), icon: 'clock', tone: 'info', foot: 'not approved yet' })}
      ${UI.kpi({ label: 'Bought without it', value: fmt.num(n(x => x.missed.length > 0)), icon: 'alert', tone: 'warn', foot: 'check these' })}
    </div>
    <div class="seg wl-s mt16" role="tablist">${join(SEGS, s => h`<button type="button" class="${W.seg === s[0] ? 'on' : ''}" data-act="seg" data-k="${s[0]}">${s[1]} <span class="mut num">${n(s[2])}</span></button>`)}</div>
    <label class="inp-wrap search mt12">${icon('search', 17)}<input class="inp" id="wl-q" type="search" placeholder="Search name, mobile or order code" value="${W.q}" aria-label="Search wallets"></label>
    <div id="wl-l" class="mt12">${rows()}</div>`);
  el.querySelector('#wl-q').addEventListener('input', AX.u.debounce(e => { W.q = e.target.value; W.n = 60; AX.set(el.querySelector('#wl-l'), rows()); }, 150));
}
// the buttons: connected once per page (paint runs again after every change)
function wire(el) {
  const by = b => W.d.find(x => x.mobile === b.dataset.m), redo = () => AX.set(el.querySelector('#wl-l'), rows());
  AX.act(el, {
    seg(b) { W.seg = b.dataset.k; W.n = 60; el.querySelectorAll('.wl-s button').forEach(x => x.classList.toggle('on', x === b)); redo(); },
    more() { W.n += 100; redo(); },
    adj: b => { const x = by(b); if (x) AX.walletPut({ mobile: x.mobile, name: x.name }); },
    hist: b => AX.walletHistory(b.dataset.m),
    login: b => { const x = by(b); if (x) AX.walletLogin(x); },
    ord: (b, e) => { if (e) e.preventDefault(); AX.openOrder(b.dataset.code); },
    async take(b) {
      const x = by(b), o = x && x.missed.find(y => y.code === b.dataset.code); if (!o) return;
      const v = await AX.walletAsk({ code: o.code, amount: o.amount, wallet_used: 0, mobile: x.mobile, name: x.name, utr: o.utr });
      if (v === 'take') UI.toast('Taken from the wallet · order ' + o.code, { action: { label: 'Undo', fn: async () => { const r = await take(o.code, 0); UI.toast(r.ok ? 'Put back in the wallet' : errText(r), r.ok ? {} : { tone: 'bad' }); } } });
      else if (v === 'keep') UI.toast('Nothing changed: the money stays in the wallet');
    }
  });
}
AX.css('wallets', `
.wl{flex-wrap:wrap}.wl-b{display:flex;flex-direction:column;align-items:flex-end;min-width:86px}.wl-b b{font-size:18px}.wl-m{flex-basis:100%;margin:0;align-items:center}
.wl-s{max-width:100%;overflow-x:auto;scrollbar-width:none}.wl-s button{white-space:nowrap}
@media (max-width:760px){.kpis.wl-k{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.wl-k .kpi{padding:14px;min-width:0}.wl-k .k-v{font-size:22px}.wl>.grow{flex-basis:calc(100% - 50px)}.wl-b{margin-right:auto;align-items:flex-start}}
`);
})();
