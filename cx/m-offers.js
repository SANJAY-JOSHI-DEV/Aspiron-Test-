/* =====================================================================
   Coupons & Refer — the store's offers.
   Tabs: Coupons (one coupon per test series: code, % or ₹ off, start / end; the same code on many series with its own
         discount each; remove at any time) · Refer & earn (reward per referred buyer, on / off, every referrer with
         joined / bought / earned / used / wallet balance, wallet changes by hand).
   Server: cbt_admin_coupons (get, set, bulk, remove, remove_code) · cbt_admin_refer (get, detail, settings, adjust)
           Free gift (v139): cbt_admin_store_gift (get, save, switch, remove), supabase_v139_free_gift.sql
           Has all series (28 Dec, #/offers/gift/set): students who have every chosen series, a gift given by hand
           Gift not received (v141): cbt_admin_gift_missed (get, set), supabase_v141_gift_missed.sql
           Several gifts with one order (v142): supabase_v142_all_gifts.sql
   SQL: supabase_v52_coupons_refer.sql (then supabase_v35_admin_team.sql again)
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const DAY = 864e5;
const O = { tab: 'coupons', c: null, r: null, g: null, q: '' };
const can = () => AX.can('store', 'manage');
const SQL = 'supabase_v52_coupons_refer.sql';
const ERR = { code: 'Code: 3–24 letters or numbers (A–Z, 0–9, - or _), e.g. DIWALI.', ends_at: 'Choose an end time in the future (after the start).', item: 'Series not found. Refresh the page.',
  kind: 'Choose % or ₹.', value: 'Discount: 1–100 for %, or ₹1 up to the price for ₹.', reward: 'Reward: a whole number from 0 to 10000.', mobile: 'Enter a valid 10-digit mobile number.',
  amount: 'Enter the amount: a whole number, more than 0.', too_much: 'The wallet would go below ₹0.', missing: 'Run ' + SQL + ' in Supabase first (then supabase_v35_admin_team.sql again).', network: 'No internet. Try again.' };
const errText = r => ERR[r && r.error] || AX.errText(r);
const off = (c, price) => c.kind === 'pct' ? Math.floor(price * c.value / 100) : Math.min(c.value, price);
const offTxt = c => c.kind === 'pct' ? c.value + '% off' : fmt.inr(c.value) + ' off';
const state = (c, now) => !c.active ? 'off' : now < c.starts_at ? 'soon' : now >= c.ends_at ? 'ended' : 'live';
const STATE = { live: ['Active', 'ok'], soon: ['Starts later', 'info'], ended: ['Ended', 'warn'], off: ['Off', ''] };
const storeBase = () => (AX.sto && AX.sto.siteBase ? AX.sto.siteBase() : location.href.replace(/[#?].*$/, '').replace(/[^/]*\.html$/, ''));

async function loadC(force) { if (!force && O.c) return { ok: true }; const r = await AX.api.call('cbt_admin_coupons', 'get'); if (r.ok) O.c = r; return r; }
async function loadR(force) {
  if (!force && O.r) return { ok: true };
  const [r, mp] = await Promise.all([AX.api.call('cbt_admin_refer', 'get'), AX.api.call('cbt_admin_refer_min', 'get')]);
  if (r.ok) { O.r = r; O.r.min_paid = mp.ok ? mp.min_paid : null; }   // min_paid: supabase_v53_refer_fixes.sql
  return r;
}
let VIEW = null;
const repaint = async () => { O.c = null; O.r = null; O.g = null; AX.cache.drop('store'); if (VIEW && VIEW.alive()) VIEW.reload(); };

AX.mod({
  id: 'offers', title: 'Coupons & refer', short: 'Offers', icon: 'gift', group: 'Sales & billing', order: 25, perm: 'store',
  sub: 'Coupon codes for the store and the Refer & earn wallet.',
  async render(ctx) {
    O.tab = ['refer', 'gift'].includes(ctx.parts[0]) ? ctx.parts[0] : 'coupons';
    const SQLT = O.tab === 'gift' ? GSQL : SQL;
    const m = can();
    ctx.head({ title: 'Coupons & refer', sub: 'As many coupon codes as you want, on any series, each with its own discount, limit and end date. Refer & earn: wallet money for every new student a student brings.',
      tabs: [{ id: 'coupons', title: 'Coupons', icon: 'tag', href: '#/offers/coupons' }, { id: 'gift', title: 'Free gift', icon: 'gift', href: '#/offers/gift' }, { id: 'refer', title: 'Refer & earn', icon: 'users', href: '#/offers/refer' }], tab: O.tab,
      actions: m && O.tab === 'coupons' ? h`<button class="btn pri" data-act="new">${icon('plus', 16)} New coupon</button>` : m && O.tab === 'gift' ? h`<button class="btn pri" data-act="gnew">${icon('plus', 16)} New gift offer</button>` : '' });
    const ph = document.getElementById('ax-ph'); if (ph) AX.act(ph, { new: () => editCode(null), gnew: () => O.g && editGift(null) });
    AX.set(ctx.el, UI.skeleton(3));
    if (O.tab === 'gift' && ctx.parts[1] === 'set') return setPage(ctx);
    const r = O.tab === 'coupons' ? await loadC(true) : O.tab === 'gift' ? await loadG() : await loadR(true);
    if (!ctx.alive()) return;
    if (!r.ok) {
      AX.set(ctx.el, r.error === 'missing' ? h`<div class="card">${UI.empty({ tone: 'lock', icon: 'db', title: 'One-time setup needed', text: 'Open Supabase → SQL Editor, run ' + SQLT + ' once, then run supabase_v35_admin_team.sql again. Then refresh.', action: h`<button class="btn sm" data-act="retry">${icon('refresh', 15)} Try again</button>` })}</div>` : UI.errorBox(r, SQLT));
      AX.act(ctx.el, { retry: () => ctx.reload() }); return;
    }
    VIEW = { alive: ctx.alive, reload: () => ctx.reload() };
    if (O.tab === 'coupons') coupons(ctx.el); else if (O.tab === 'gift') gifts(ctx.el); else refer(ctx.el);
  }
});
AX.creates.push({ label: 'Coupon', icon: 'tag', perm: ['store', 'manage'], async run() { AX.go('offers/coupons'); await loadC(false); setTimeout(() => editCode(null), 300); } });

/* ---------- Coupons ---------- */
function groupsOf(d) {
  const G = new Map();
  for (const c of d.coupons || []) { if (!G.has(c.code)) G.set(c.code, []); G.get(c.code).push(c); }
  return [...G.entries()].map(([code, L]) => ({ code, L, ends: Math.max(...L.map(c => c.ends_at)), starts: Math.min(...L.map(c => c.starts_at)) }))
    .sort((a, b) => b.ends - a.ends);
}
function coupons(el) {
  const d = O.c, now = d.now || Date.now(), m = can();
  const item = id => (d.items || []).find(i => i.id === id) || { title: 'Removed series', price: 0 };
  const G = groupsOf(d), live = (d.coupons || []).filter(c => state(c, now) === 'live');
  const paid = (d.coupons || []).reduce((s, c) => s + (+c.paid || 0), 0), given = (d.coupons || []).reduce((s, c) => s + (+c.off_total || 0), 0);
  const none = (d.items || []).filter(i => !(d.coupons || []).some(c => c.item_id === i.id));
  AX.set(el, h`<div class="card of-sw ${d.on === false ? 'off' : ''}"><span class="of-swi">${icon('tag', 20)}</span><div class="grow"><b>Coupon box on the store</b><div class="xs mut">${d.on === false ? 'Off — students do not see “Have a coupon code?” and no code works.' : 'On — students see “Have a coupon code?” at checkout.'}</div></div>
      ${raw(String(AX.f.switch({ name: 'cpn_on', value: d.on !== false, label: d.on === false ? 'Off' : 'On', disabled: !m })).replace('name="cpn_on"', 'name="cpn_on" data-act="cpnsw" aria-label="Coupon box on the store"'))}</div>
    <div class="kpis mt16">
      ${UI.kpi({ label: 'Coupons working now', value: fmt.num(live.length), icon: 'tag', hero: true, foot: fmt.plural(G.length, 'code') + ' · ' + fmt.plural((d.coupons || []).length, 'series', 'series') })}
      ${UI.kpi({ label: 'Paid with a coupon', value: fmt.num(paid), icon: 'cart', tone: 'ok', foot: 'approved orders' })}
      ${UI.kpi({ label: 'Discount given', value: fmt.inr(given), icon: 'percent', tone: 'gold', foot: 'on approved orders' })}
      ${UI.kpi({ label: 'No coupon', value: fmt.num(none.length), icon: 'layers', tone: 'info', foot: 'series without a coupon' })}
    </div>
    <div class="callout info sm mt16">${icon('info', 16)}<div>Make as many codes as you want. Every code works on every series you put it on, with its own discount. Each code can have a <b>limit</b> (how many orders it is valid for), an end time, and can be edited or deleted any time. Students see <b>how many are left</b> on the store, never the code itself.</div></div>
    ${G.length ? h`<div class="of-grid mt16">${join(G, g => {
      const st = state(g.L[0], now), [lab, tone] = STATE[st];
      return h`<article class="card of-card ${st === 'live' ? '' : 'dim'}">
        <header class="row top"><span class="of-code mono">${g.code}</span><div class="grow"><div class="row gap6 wrap">${UI.pill(lab, tone, st === 'live')}${g.L[0].scratch === false ? UI.pill('Private', 'vio') : ''}<span class="xs mut">${st === 'soon' ? 'from ' + fmt.dt(g.starts) + ' · ' : ''}${st === 'ended' ? 'ended ' : 'till '}${fmt.dt(g.ends)}${st === 'live' ? ' · ' + left(g.ends - now) : ''}</span></div></div>
          ${m ? h`<button class="ibtn sm line" data-act="edit" data-code="${g.code}" title="Edit" aria-label="Edit ${g.code}">${icon('edit', 15)}</button>` : ''}</header>
        <div class="xs mut">${g.L[0].max_uses != null ? h`<b class="tx">${fmt.num(g.L[0].used || 0)}</b> used of ${fmt.num(g.L[0].max_uses)} · <b class="${g.L[0].left ? 'ok' : 'bad'}">${fmt.num(g.L[0].left || 0)} left</b>` : h`${fmt.num(g.L[0].used || 0)} used · no limit`}</div>
        <div class="list of-list">${join(g.L, c => { const it = item(c.item_id); return h`<div class="li"><div class="grow"><b class="ell">${it.title}</b><div class="xs mut">${fmt.inr(it.price)} → <b class="tx">${fmt.inr(Math.max(0, it.price - off(c, it.price)))}</b> · ${offTxt(c)}</div></div>${m ? h`<button class="ibtn sm line" data-act="rmone" data-code="${g.code}" data-item="${c.item_id}" title="Remove this code from this series" aria-label="Remove from ${it.title}">${icon('x', 13)}</button>` : ''}<div class="xs mut of-use">${fmt.plural(+c.used || 0, 'order')}<br>${+c.paid || 0} paid</div></div>`; })}</div>
        <footer class="row gap8 wrap">${UI.copyBtn(g.code, 'Copy code')}<button class="btn xs ghost" data-act="msg" data-code="${g.code}">${icon('msg', 13)} Message</button><span class="sp grow"></span>${m ? h`<button class="btn xs ghost" data-act="rmcode" data-code="${g.code}">${icon('trash', 13)} Remove</button>` : ''}</footer>
      </article>`; })}</div>`
    : h`<div class="card mt16">${UI.empty({ icon: 'tag', title: 'No coupons yet', text: 'Make one for a festival or an offer — e.g. DIWALI: Biology ₹100 off, Chemistry 20% off, till Sunday night.', action: m ? h`<button class="btn pri" data-act="new">${icon('plus', 16)} New coupon</button>` : '' })}</div>`}`);
  AX.act(el, {
    async cpnsw(inp) {
      const on = !!inp.checked;
      if (!on && !(await UI.confirm({ title: 'Turn the coupon box off?', text: 'Students will not see “Have a coupon code?” on the store, and no coupon code works until you turn it on again. Your coupons are kept.', yes: 'Turn off' }))) { inp.checked = true; return; }
      inp.disabled = true;
      const r = await AX.api.call('cbt_admin_coupons', 'switch', { on });
      if (!r.ok) { inp.checked = !on; inp.disabled = false; return UI.toast(r.error === 'action' ? 'Run supabase_v52_coupons_refer.sql again, then supabase_v35_admin_team.sql' : errText(r), { tone: 'bad' }); }
      UI.toast(on ? 'Coupon box is on' : 'Coupon box is off'); repaint();
    }
  }, 'change');
  AX.act(el, {
    new: () => editCode(null),
    edit: b => editCode(b.dataset.code),
    msg: b => {
      const g = G.find(x => x.code === b.dataset.code); if (!g) return;
      const t = `🎉 Use coupon *${g.code}* on our store till ${fmt.dt(g.ends)}:\n` + g.L.map(c => `• ${item(c.item_id).title} — ${offTxt(c)}`).join('\n') + `\n${storeBase()}store`;
      AX.u.copy(t).then(() => UI.toast('Message copied'));
    },
    async rmone(b) {
      const it = (d.items || []).find(x => x.id === b.dataset.item);
      if (!(await UI.confirm({ title: 'Remove ' + b.dataset.code + ' from ' + (it ? it.title : 'this series') + '?', text: 'Only this series. The code keeps working on its other series.', yes: 'Remove', tone: 'danger' }))) return;
      const r = await AX.api.call('cbt_admin_coupons', 'remove_one', { item_id: b.dataset.item, code: b.dataset.code });
      if (!r.ok) return UI.toast(errText(r), { tone: 'bad' });
      UI.toast('Removed from ' + (it ? it.title : 'the series')); repaint();
    },
    async rmcode(b) {
      const code = b.dataset.code;
      if (!(await UI.confirm({ title: 'Remove coupon ' + code + '?', text: 'It stops working at once on every series. Orders already made keep their discount.', yes: 'Remove', tone: 'danger' }))) return;
      const r = await AX.api.call('cbt_admin_coupons', 'remove_code', { code });
      if (!r.ok) return UI.toast(errText(r), { tone: 'bad' });
      UI.toast('Coupon removed'); repaint();
    }
  });
}
const left = ms => ms > DAY ? Math.ceil(ms / DAY) + ' days left' : Math.max(1, Math.round(ms / 36e5)) + ' h left';

// one code: start / end + a discount for each series (empty = this code is not on that series)
function editCode(code) {
  if (!can()) return UI.toast('You can view coupons but not change them.', { tone: 'warn' });
  const d = O.c || { items: [], coupons: [] }, mine = (d.coupons || []).filter(c => c.code === code);
  const by = id => mine.find(c => c.item_id === id), other = id => (d.coupons || []).find(c => c.item_id === id && c.code !== code);
  const end0 = mine.length ? Math.max(...mine.map(c => c.ends_at)) : new Date().setHours(23, 59, 0, 0) + 7 * DAY;
  const st0 = mine.length ? Math.min(...mine.map(c => c.starts_at)) : null;
  UI.modal({ title: code ? 'Edit coupon · ' + code : 'New coupon', size: 'wide',
    sub: 'Give a discount on each series that should take this code. Leave a series empty and the code is not on it. Other codes are not changed.',
    body: h`<form id="cf" class="form-grid" autocomplete="off">
      ${code ? h`<div class="fld"><label>Coupon code</label><div class="inp row" style="background:var(--hover)"><span class="mono">${code}</span></div><input type="hidden" name="code" value="${code}"></div>`
        : AX.f.input({ name: 'code', label: 'Coupon code', max: 24, placeholder: 'DIWALI', hint: 'Students type this. Letters and numbers.' })}
      ${UI.dtField({ name: 'starts_at', label: 'Starts (optional)', value: st0 && st0 > Date.now() ? st0 : null, placeholder: 'Now', hint: 'Empty = works from now' })}
      ${UI.dtField({ name: 'ends_at', label: 'Works till', value: end0, clear: false, hint: 'Stops by itself at this time' })}
      <div class="full">${AX.f.switch({ name: 'scratch', value: !mine.length || mine[0].scratch !== false, label: 'Show on the scratch card and the store', hint: 'Off = a private code (e.g. for one promoter): it works only when typed, nobody sees it on the store.' })}</div>
      ${AX.f.input({ name: 'max_uses', label: 'Valid for how many orders?', value: mine.length && mine[0].max_uses != null ? mine[0].max_uses : '', type: 'number', min: 1, inputmode: 'numeric', placeholder: 'Empty = no limit', hint: 'Once this many orders have the code, it is used up' })}
      <div class="fld"><label>Quick end</label><div class="row gap6 wrap">${join([[3, '3 days'], [7, '7 days'], [15, '15 days'], [30, '30 days']], ([n, l]) => h`<button type="button" class="btn xs" data-act="days" data-n="${n}">${l}</button>`)}</div></div>
      <div class="full"><div class="section-t" style="margin-top:4px">Discount on each series</div>
        <div class="card flat pad0 list of-ed">${join(d.items || [], it => { const c = by(it.id), o = other(it.id); return h`<div class="li of-row"><div class="of-t"><b>${it.title}</b><div class="xs mut">${fmt.inr(it.price)}${it.active === false ? ' · hidden' : ''}</div></div>
          <input class="inp of-v" name="v_${it.id}" type="number" min="1" inputmode="numeric" placeholder="—" value="${c ? c.value : ''}" aria-label="Discount for ${it.title}">
          <select class="inp of-k" name="k_${it.id}" aria-label="% or ₹"><option value="flat" ${c && c.kind === 'flat' ? raw('selected') : ''}>₹ off</option><option value="pct" ${!c || c.kind === 'pct' ? raw('selected') : ''}>% off</option></select></div>`; })}</div>
        <div class="err" data-err="items"></div></div>
    </form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="save" data-busy="Saving…">${icon('check', 16)} Save coupon</button>`,
    onOpen(el, close) {
      const f = el.querySelector('#cf'); UI.wire(f);
      AX.act(el, {
        days: b => { const btn = f.querySelector('[data-dtf=ends_at]'); UI.setDt(btn, new Date().setHours(23, 59, 0, 0) + (+b.dataset.n - 1) * DAY); },
        async save(btn) {
          AX.f.clearErrors(f); const v = AX.f.read(f), cc = String(v.code || '').trim().toUpperCase();
          if (!/^[A-Z0-9][A-Z0-9_-]{2,23}$/.test(cc)) return AX.f.error(f, 'code', ERR.code);
          if (!v.ends_at || v.ends_at <= Date.now() || (v.starts_at && v.ends_at <= v.starts_at)) return UI.toast(ERR.ends_at, { tone: 'bad' });
          const items = [], drop = [], mu = String(v.max_uses || '').trim();
          if (mu && !/^\d{1,7}$/.test(mu) || (mu && +mu < 1)) return AX.f.error(f, 'max_uses', 'Enter a whole number of 1 or more, or leave it empty.');
          for (const it of d.items || []) {
            const val = String(v['v_' + it.id] || '').trim(), kind = v['k_' + it.id];
            if (!val) { if (by(it.id)) drop.push(it.id); continue; }
            const n = +val;
            if (!/^\d+$/.test(val) || n < 1 || (kind === 'pct' && n > 100) || (kind === 'flat' && n > it.price)) { const i = f.querySelector('[name="v_' + it.id + '"]'); if (i) { i.classList.add('bad'); i.focus(); } return AX.f.error(f, 'items', it.title + ': ' + ERR.value); }
            items.push({ item_id: it.id, kind, value: String(n) });
          }
          if (!items.length && !drop.length) return AX.f.error(f, 'items', 'Give a discount on at least one series.');
          await UI.busy(btn, async () => {
            if (items.length) {
              const r = await AX.api.call('cbt_admin_coupons', 'bulk', { code: cc, ends_at: String(v.ends_at), starts_at: v.starts_at ? String(v.starts_at) : '', items, max_uses: mu || '', scratch: !!v.scratch });
              if (!r.ok) return r.error === 'code' ? AX.f.error(f, 'code', ERR.code) : UI.toast(errText(r), { tone: 'bad' });
            }
            for (const id of drop) await AX.api.call('cbt_admin_coupons', 'remove_one', { item_id: id, code: cc });
            close(); UI.toast(items.length ? 'Coupon ' + cc + ' saved on ' + fmt.plural(items.length, 'series', 'series') : 'Coupon removed', { action: items.length ? { label: 'Copy code', fn: () => AX.u.copy(cc) } : undefined });
            repaint();
          });
        }
      });
    } });
}

/* ---------- Free gift (v139, v142): with these series the student gets other series free, for a while ---------- */
const GSQL = 'supabase_v139_free_gift.sql';
const GERR = { item: 'Tick at least one series that brings the gift.', gifts: 'Tick at least one gift series. A series cannot be the only gift with itself.', ends_at: ERR.ends_at, fields: 'Please check the form.' };
async function loadG() {
  const [r, ms] = await Promise.all([AX.api.call('cbt_admin_store_gift', 'get'), AX.api.call('cbt_admin_gift_missed', 'get')]);
  if (r.ok) { O.g = r; O.g.missed = ms; }
  return r;
}
const gmax = o => o.pick === undefined ? 1 : Math.min(+o.pick || o.gifts.length, o.gifts.length);   // no pick = v142 not run yet
const gstate = (o, now) => !o.active ? 'off' : now < o.starts ? 'soon' : now >= o.ends ? 'ended' : 'live';
function gifts(el) {
  const d = O.g, now = d.now || Date.now(), m = can(), by = new Map((d.items || []).map(i => [i.id, i])), name = id => (by.get(id) || { title: 'Removed series' }).title;
  const live = d.offers.filter(o => gstate(o, now) === 'live').length, sum = k => (d.chosen || []).reduce((s, c) => s + (+c[k] || 0), 0);
  AX.set(el, h`${giftNav('offers')}<div class="kpis">
      ${UI.kpi({ label: 'Gift offers running now', value: fmt.num(live), icon: 'gift', hero: true, foot: fmt.plural(d.offers.length, 'offer') + ' in all' })}
      ${UI.kpi({ label: 'Orders with a gift', value: fmt.num(d.orders_n != null ? d.orders_n : sum('n')), icon: 'cart', tone: 'info', foot: 'paid and not paid yet' })}
      ${UI.kpi({ label: 'Gifts given', value: fmt.num(sum('paid')), icon: 'check', tone: 'ok', foot: 'series, on approved orders' })}</div>
    ${missedCard(d.missed)}
    ${d.offers.length ? h`<div class="grid mt16" style="gap:12px">${join(d.offers, o => { const st = STATE[gstate(o, now)], it = by.get(o.item) || {}; return h`<div class="card">
      <div class="row top gap10"><div class="grow"><b>${name(o.item)}</b><div class="xs mut">${o.label || 'Free gift'} · ${gstate(o, now) === 'soon' ? 'starts ' + fmt.dt(o.starts) + ' · ' : ''}${gstate(o, now) === 'off' && o.off ? 'turned off ' + fmt.dt(o.off) : 'till ' + fmt.dt(o.ends)}${it.active === false ? ' · hidden on the store' : ''}</div></div>${UI.pill(st[0], st[1], true)}</div>
      <div class="lbl mt12" style="margin-bottom:6px">${gmax(o) === 1 ? 'The student chooses one of these' : gmax(o) < o.gifts.length ? 'The student chooses up to ' + gmax(o) + ' of these' : 'The student can take all of these'}</div>
      <div class="card flat pad0 list">${join(o.gifts, g => { const c = (d.chosen || []).find(x => x.item === o.item && x.gift === g), i = by.get(g); return h`<div class="li"><div class="grow"><b class="sm">${name(g)}</b>${!i || !i.active || !i.linked ? h`<div class="xs" style="color:var(--warn)">${!i ? 'Removed' : !i.active ? 'Hidden on the store' : 'Not linked to a series'}, so students do not see it</div>` : ''}</div><span class="xs mut">${c ? c.n + ' chose · ' + c.paid + ' given' : 'Not chosen yet'}</span></div>`; })}</div>
      ${m ? h`<div class="row wrap gap6 mt12"><button class="btn sm" data-act="gedit" data-id="${o.item}">${icon('edit', 15)} Edit</button>${gstate(o, now) === 'ended' ? '' : h`<button class="btn sm" data-act="gsw" data-id="${o.item}" data-on="${o.active ? '' : '1'}">${o.active ? 'Turn off' : 'Turn on'}</button>`}<span class="sp"></span><button class="btn sm ghost" data-act="grm" data-id="${o.item}" style="color:var(--bad)">${icon('trash', 15)} Remove</button></div>` : ''}</div>`; })}</div>`
      : h`<div class="card mt16">${UI.empty({ icon: 'gift', title: 'No gift offer yet', text: 'Choose a series and the series a student may take free with it. It shows on the store by itself and stops at the end time.', action: m ? h`<button class="btn pri" data-act="gnew">${icon('plus', 16)} New gift offer</button>` : '' })}</div>`}`);
  AX.act(el, { gnew: () => editGift(null), gedit: b => editGift(b.dataset.id), mgive: b => giveMissed(b),
    async gsw(b) { await UI.busy(b, async () => { const on = !!b.dataset.on, r = await AX.api.call('cbt_admin_store_gift', 'switch', { item: b.dataset.id, on }); if (!r.ok) return UI.toast(GERR[r.error] || AX.errText(r), { tone: 'bad' }); UI.toast(on ? 'Gift offer is on' : 'Gift offer is off'); repaint(); }); },
    async grm(b) { if (!(await UI.confirm({ title: 'Remove this gift offer?', tone: 'danger', yes: 'Remove', text: h`Students stop getting a free gift with <b>${name(b.dataset.id)}</b>. Orders already paid keep their gift; unpaid orders lose it.` }))) return;
      const r = await AX.api.call('cbt_admin_store_gift', 'remove', { item: b.dataset.id }); if (!r.ok) return UI.toast(AX.errText(r), { tone: 'bad' }); UI.toast('Gift offer removed'); repaint(); } });
}
// ---------- 28 Dec: a gift for students who have ALL of some series (three Pro series → Rankers free) ----------
// Nothing is given by itself: the owner looks at each student and taps Give gift (the normal grant). No SQL of its own; the
// series and the gift are guessed from the names the first time, and what is chosen is kept on this device (cx_gset).
// The offer has a last date (29 Dec): who completes the series after it is not listed. The series count from the day the order was
// paid; one opened by hand has no date, so with a last date it is left out too (only counted, never offered).
const GTILL = '2026-12-27';   // the Christmas offer: the last day it ran
const tillMs = d => d ? new Date(d + 'T23:59:59.999+05:30').getTime() : Infinity;
const giftNav = on => h`<div class="seg gs-nav" role="tablist">${[['offers', 'Gift offers', '#/offers/gift'], ['set', 'Has all series', '#/offers/gift/set']].map(([k, t, go]) => h`<button type="button" role="tab" class="${on === k ? 'on' : ''}" aria-selected="${on === k}" data-gnav="${go}">${t}</button>`)}</div>`;
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-gnav]'); if (b) location.hash = b.dataset.gnav; });
const GS = { f: 'all', q: '' };
function setCfg(series) {
  const c = AX.ls.get('cx_gset', null), has = id => series.some(s => s.id === id);
  if (c && Array.isArray(c.need) && c.need.length > 1 && c.need.every(has) && has(c.gift)) return { need: c.need, gift: c.gift, till: typeof c.till === 'string' ? c.till : GTILL };
  const pro = re => (series.find(s => /\bpro\b/i.test(s.title) && re.test(s.title)) || {}).id, need = [pro(/physic/i), pro(/chemis/i), pro(/bio/i)].filter(Boolean);
  return { need: need.length === 3 ? need : [], gift: (series.find(s => /ranker/i.test(s.title)) || {}).id || '', till: GTILL };
}
async function setPage(ctx) {
  if (!AX.can('students')) return AX.set(ctx.el, h`${giftNav('set')}${UI.noAccess('Students')}`);
  const [D, cat] = await Promise.all([AX.sto.load(false), AX.data.catalog()]); if (!ctx.alive()) return;
  if (!D.ok || !D.students || !cat || !cat.ok) { AX.set(ctx.el, UI.errorBox(!D.ok ? D : D.stErr || cat || {})); return AX.act(ctx.el, { retry: () => ctx.reload() }); }
  const series = cat.series || [], title = id => (series.find(s => s.id === id) || {}).title || 'Removed series', m10 = AX.sto.m10;
  const serOf = new Map(D.items.map(i => [i.id, i.series_id])), paid = new Map();
  D.orders.forEach(o => { if (o.status === 'paid') { const k = m10(o.mobile); if (!paid.has(k)) paid.set(k, []); paid.get(k).push(o); } });
  // how a student got a series: bought it, got it as a free gift, or it was opened by hand
  const how = (s, id) => { const L = paid.get(m10(s.mobile)) || [], b = L.find(o => serOf.get(o.item_id) === id); if (b) return { k: 'buy', t: 'Bought', o: b };
    const g = L.find(o => AX.sto.giftsOf(o).some(x => serOf.get(x) === id)); return g ? { k: 'gift', t: 'Free gift', o: g } : { k: 'hand', t: 'Opened by hand' }; };
  let C = setCfg(series), edit = !(C.need.length && C.gift);
  const rows = () => D.students.filter(s => s.status !== 'pending' && C.need.length && C.need.every(id => (s.access || []).includes(id)))
    .map(s => { const src = C.need.map(id => Object.assign({ id }, how(s, id))); return { s, src, all: src.every(x => x.k === 'buy'), has: (s.access || []).includes(C.gift), late: !!C.till && !src.every(x => x.o && fmt.ms(x.o.paid_at || x.o.created_at) <= tillMs(C.till)) }; })
    .sort((a, b) => b.all - a.all || String(a.s.name).localeCompare(String(b.s.name)));
  AX.set(ctx.el, h`${giftNav('set')}<div class="card" id="gs-cfg"></div><div id="gs-list" class="mt16"></div>`);
  const $ = q => ctx.el.querySelector(q);
  const cfg = () => AX.set($('#gs-cfg'), edit ? h`<b>Who gets the gift</b><div class="xs mut mt4">Only students who have every ticked series are listed.</div>
      <div class="of-mc mt12" id="gs-need">${join(series, s => h`<label><input type="checkbox" value="${s.id}" ${C.need.includes(s.id) ? raw('checked') : ''}><span>${s.title}</span></label>`)}</div>
      <div class="fld mt16"><label for="gs-gift">Free gift</label><select class="inp" id="gs-gift"><option value="">Choose a series</option>${join(series, s => h`<option value="${s.id}" ${s.id === C.gift ? raw('selected') : ''}>${s.title}</option>`)}</select></div>
      <div class="fld mt16"><label for="gs-till">Last date (optional)</label><input class="inp" id="gs-till" type="date" value="${C.till}"><div class="xs mut mt4">Students who complete the series after this day are not listed. Empty = no last date.</div></div>
      <div class="err sm" id="gs-err"></div><button class="btn pri mt12" data-act="cfgOk">Show the students</button>`
    : h`<div class="row top gap10"><span class="gs-ic">${icon('gift', 20)}</span><div class="grow"><b>${title(C.gift)} free</b><div class="xs mut mt4">For students who have all ${C.need.length}: ${C.need.map(t => title(t).replace(/\s*test series\s*$/i, '')).join(', ')}</div><div class="xs mut mt4">${C.till ? 'Bought by ' + fmt.date(tillMs(C.till)) + (Date.now() > tillMs(C.till) ? ' · time is over' : '') : 'No last date'}</div></div><button class="btn sm" data-act="cfgEd">${icon('edit', 14)} Change</button></div>`);
  const list = () => {
    const R = edit ? [] : rows(), late = R.filter(x => !x.has && x.late).length, todo = R.filter(x => !x.has && !x.late), n = { all: todo.filter(x => x.all).length, other: todo.filter(x => !x.all).length, has: R.filter(x => x.has).length };
    const q = GS.q.trim().toLowerCase(), L = R.filter(x => (GS.f === 'has' ? x.has : !x.has && !x.late && x.all === (GS.f === 'all')) && (!q || (x.s.name + ' ' + x.s.mobile).toLowerCase().includes(q)));
    AX.set($('#gs-b'), h`<div class="seg gs-seg">${[['all', 'Bought all ' + C.need.length, n.all], ['other', 'Other way', n.other], ['has', 'Has gift', n.has]].map(([k, t, c]) => h`<button type="button" class="${GS.f === k ? 'on' : ''}" data-act="gf" data-k="${k}">${t} · ${c}</button>`)}</div>
      ${GS.f === 'other' ? h`<div class="xs mut mt8">These have all the series too, but one or more came as a free gift or was opened by hand. You decide.</div>` : ''}
      ${L.length ? h`<div class="card pad0 list mt12">${join(L, x => h`<div class="li of-ms" data-sid="${x.s.id}"><div class="grow"><b class="sm">${x.s.name}</b>${x.s.status === 'blocked' ? h` ${UI.pill('Blocked', 'bad')}` : ''}<div class="xs mut">${fmt.mobile(x.s.mobile)}</div>
          <div class="gs-src">${join(x.src, y => h`<span class="${y.k}"><b>${title(y.id)}</b> ${y.t}${y.o ? ' · ' + (y.k === 'buy' ? fmt.inr(y.o.amount) + ' · ' : '') + y.o.code : ''}</span>`)}</div></div>
          ${x.has ? UI.pill('Has the gift', 'ok') : canGive() ? h`<button class="btn pri" data-act="give" data-id="${x.s.id}" data-busy="Giving…">${icon('gift', 16)} Give gift</button>` : h`<span class="xs mut">Giving needs full access to Store and Students</span>`}</div>`)}</div>`
        : h`<div class="card mt12">${UI.empty({ icon: 'users', title: q ? 'Nobody matches' : 'Nobody here', text: q ? 'Try another name or number.' : GS.f === 'has' ? 'Nobody with all the series has the gift yet.' : 'Every student of this list has the gift.' })}</div>`}
      ${late && GS.f !== 'has' ? h`<div class="xs mut mt12" id="gs-late">${fmt.plural(late, 'more student')} ${late > 1 ? 'have' : 'has'} all the series, but after the last date or opened by hand (no date). No gift for them.</div>` : ''}`);
  };
  const draw = () => { cfg(); if (edit) return AX.set($('#gs-list'), ''); AX.set($('#gs-list'), h`<div class="inp-wrap search">${icon('search', 16)}<input class="inp" id="gs-q" type="search" placeholder="Search name or number" aria-label="Search" value="${GS.q}"></div><div id="gs-b" class="mt12"></div>`); $('#gs-q').addEventListener('input', e => { GS.q = e.target.value; list(); }); list(); };
  AX.act(ctx.el, {
    cfgEd() { edit = true; draw(); }, gf(b) { GS.f = b.dataset.k; list(); },
    cfgOk() { const need = [...ctx.el.querySelectorAll('#gs-need input:checked')].map(i => i.value), gift = $('#gs-gift').value, till = $('#gs-till').value;
      const e = need.length < 2 ? 'Tick at least two series.' : !gift ? 'Choose the free gift.' : need.includes(gift) ? 'The gift cannot be one of the ticked series.' : ''; if (e) { $('#gs-err').textContent = e; return; }
      C = { need, gift, till }; AX.ls.set('cx_gset', C); edit = false; draw(); },
    async give(b) {
      const x = rows().find(y => y.s.id === b.dataset.id); if (!x || x.has || x.late) return; const g = title(C.gift), s = x.s;
      if (!(await UI.confirm({ title: 'Give this gift?', yes: 'Give gift', text: h`<b>${g}</b> opens free for <b>${s.name}</b> (${fmt.mobile(s.mobile)}).` }))) return;
      await UI.busy(b, async () => {
        const r = await AX.api.admin('grant', { student_id: s.id, series_id: C.gift, on: true }); if (!r.ok) return UI.err(r);
        s.access = [...new Set([...(s.access || []), C.gift])]; AX.cache.drop('students');
        AX.sto.doneSheet({ title: 'Gift given', name: s.name, mobile: s.mobile, steps: [{ t: 'Opened free: ' + g, tone: 'ok' }],
          msg: `Hi ${AX.sto.firstName(s.name)} 👋\nYou have all ${C.need.length} of our series:\n${C.need.map(t => '• ' + title(t)).join('\n')}\n\nSo *${g}* is now open for you, free 🎁\nOpen the Aspiron app with your mobile number: Tests → My Test Series.` });
      });
      if (ctx.alive()) list();
    }
  });
  draw();
}

// v141: bought while the offer was running, but no gift came: choose it here and give it
const canGive = () => can() && AX.can('students', 'manage');
function missedCard(ms) {
  if (!ms) return '';
  const head = (n, sub) => h`<div class="row top gap10"><div class="grow"><b>Gift not received</b><div class="xs mut">${sub}</div></div>${n ? UI.pill(fmt.plural(n, 'student'), 'warn') : ''}</div>`;
  if (!ms.ok) return h`<div class="card mt16" id="gmiss">${head(0, ms.error === 'missing' ? 'One-time setup: run supabase_v141_gift_missed.sql in Supabase, then supabase_v35_admin_team.sql again. Then refresh.' : 'This list could not be loaded. ' + AX.errText(ms))}</div>`;
  if (!ms.v142) return h`<div class="card mt16" id="gmiss">${head(0, 'One-time setup: run supabase_v142_all_gifts.sql in Supabase, then supabase_v35_admin_team.sql again. Then refresh.')}</div>`;
  const L = ms.list || [];
  if (!L.length) return h`<div class="card mt16" id="gmiss">${head(0, 'Every approved order placed during an offer has its gifts.')}</div>`;
  return h`<div class="card mt16" id="gmiss">${head(L.length, 'They bought while the offer was running and the order is approved, but not every free gift is open for them.')}
    <div class="card flat pad0 list mt12">${join(L, x => { const left = x.gifts.filter(g => !g.given), n = x.gifts.filter(g => g.given), free = Math.max(0, x.can - x.got);
      return h`<div class="li of-ms" data-code="${x.code}"><div class="grow"><b class="sm">${x.name}</b><div class="xs mut">${fmt.mobile(x.mobile)} · ${x.code} · ${fmt.dt(x.at)}</div><div class="xs mut">${x.title} · ${fmt.inr(x.amount)}</div>
        <div class="xs" style="color:var(--warn)">${n.length ? 'Got ' + n.length + ' of ' + x.can + ': ' + n.map(g => g.title).join(', ') : x.gift ? 'Chose ' + x.gift_title + ', but it is not open' : 'No gift was chosen'}</div></div>
        ${!x.student ? h`<span class="xs mut">No student account with this number. Add them in Students first.</span>` : !left.length ? h`<span class="xs mut">No gift series can be given now. Edit the offer.</span>`
          : canGive() ? h`<div class="of-mg"><div class="of-mc">${join(left, (g, k) => h`<label><input type="checkbox" value="${g.id}" ${(free >= left.length || g.chosen) ? raw('checked') : ''}><span>${g.title}${g.open ? h`<small> · already open, moves to Free</small>` : ''}</span></label>`)}</div><button class="btn pri" data-act="mgive" data-code="${x.code}" data-busy="Giving…">${icon('gift', 16)} Give ${left.length > 1 ? 'gifts' : 'gift'}</button></div>` : h`<span class="xs mut">Giving needs full access to Store and Students</span>`}</div>`; })}</div></div>`;
}
const MERR = { gift: 'This series cannot be given as a gift now. Choose another.', order: 'This order is not approved any more. Refresh the page.', offer: 'The offer was changed and no longer covers this order.', student: 'No student account with this number.', given: 'This student already has the gift.', many: 'That is more than this offer gives with one order.' };
async function giveMissed(b) {
  const x = ((O.g.missed && O.g.missed.list) || []).find(y => y.code === b.dataset.code); if (!x) return;
  const ids = [...b.closest('.li').querySelectorAll('.of-mc input:checked')].map(i => i.value), names = x.gifts.filter(g => ids.includes(g.id)).map(g => g.title);
  if (!ids.length) return UI.toast('Tick at least one gift.', { tone: 'warn' });
  if (ids.length > x.can - x.got) return UI.toast(`This offer gives ${fmt.plural(x.can, 'series')} with one order. Tick up to ${x.can - x.got}.`.replace('seriess', 'series'), { tone: 'warn' });
  if (!(await UI.confirm({ title: ids.length > 1 ? 'Give these gifts?' : 'Give this gift?', yes: ids.length > 1 ? 'Give gifts' : 'Give gift', text: h`<b>${names.join(', ')}</b> ${ids.length > 1 ? 'open' : 'opens'} free for <b>${x.name}</b> (${fmt.mobile(x.mobile)}), with order ${x.code}.` }))) return;
  await UI.busy(b, async () => {
    const r = await AX.api.call('cbt_admin_gift_missed', 'set', { code: x.code, gifts: ids });
    if (!r.ok) { UI.toast(MERR[r.error] || AX.errText(r), { tone: 'bad', ms: 5000 }); if (['order', 'offer', 'given', 'many'].includes(r.error)) repaint(); return; }
    for (const s of r.open || []) {
      const a = await AX.api.admin('grant', { student_id: r.student, series_id: s.series, on: true });
      if (!a.ok) { UI.toast('The gifts are saved on the order, but “' + s.title + '” could not be opened. Tap Give again. ' + AX.errText(a), { tone: 'bad', ms: 6000 }); return repaint(); }
    }
    if (AX.cache) AX.cache.drop('students');
    AX.sto.doneSheet({ title: ids.length > 1 ? 'Gifts given' : 'Gift given', name: x.name, mobile: x.mobile, code: x.code, steps: names.map(t => ({ t: 'Opened free: ' + t, tone: 'ok' })),
      msg: `Hi ${String(x.name || '').trim().split(/\s+/)[0]} 👋\nYour free ${names.length > 1 ? 'gifts' : 'gift'} with "${x.title}" (order ${x.code}) ${names.length > 1 ? 'are' : 'is'} open now 🎁\n${names.map(t => '• *' + t + '*').join('\n')}\nOpen the Aspiron app with your mobile number: My Test Series → Free.`, onClose: () => repaint() });   // the list is read again after the sheet, or the sheet would close with it
  });
}
function editGift(id) {
  if (!can()) return UI.toast('You can view gift offers but not change them.', { tone: 'warn' });
  const d = O.g, o = id && d.offers.find(x => x.item === id), pick = o ? o.gifts : [], items = d.items || [];
  const end0 = o && o.ends > Date.now() ? o.ends : new Date().setHours(23, 59, 0, 0) + DAY;
  const list = (pre, L, on) => h`<div class="card flat pad0 list of-gl">${join(L, i => h`<label class="li" style="cursor:pointer"><input type="checkbox" name="${pre}${i.id}" ${on(i) ? raw('checked') : ''} style="width:18px;height:18px;flex:none"><div class="grow"><b class="sm">${i.title}</b><div class="xs mut">${+i.price ? fmt.inr(i.price) : 'Free'}${i.active ? '' : ' · hidden on the store'}</div></div></label>`)}</div>`;
  UI.modal({ title: o ? 'Edit gift offer' : 'New gift offer', size: 'wide', sub: 'After Buy now the student selects the free series, then pays. All of them open when you approve the order.',
    body: h`<form id="gf" class="form-grid" autocomplete="off">
      ${AX.f.input({ name: 'label', label: 'Name of the gift', max: 40, value: o ? o.label : 'Christmas gift', placeholder: 'Christmas gift', hint: 'Students see “Add your Christmas gift”.' })}
      <div class="fld"><label>Quick end</label><div class="row gap6 wrap">${join([[1, 'Today'], [2, '2 days'], [3, '3 days'], [7, '7 days']], ([n, l]) => h`<button type="button" class="btn xs" data-act="days" data-n="${n}">${l}</button>`)}</div></div>
      ${UI.dtField({ name: 'starts_at', label: 'Starts (optional)', value: o && o.starts > Date.now() ? o.starts : null, placeholder: 'Now', hint: 'Empty = starts now' })}
      ${UI.dtField({ name: 'ends_at', label: 'Runs till', value: end0, clear: false, hint: 'Stops by itself at this time' })}
      ${items.length && (d.v142) ? h`<div class="fld full"><label for="gf-pick">How many can the student take?</label><select class="inp" id="gf-pick" name="pick"><option value="0">All of them</option>${join([1, 2, 3, 4], n => h`<option value="${n}" ${o && +o.pick === n ? raw('selected') : ''}>${n === 1 ? 'Only 1' : 'Up to ' + n}</option>`)}</select></div>` : ''}
      <div class="full">${o ? h`<div class="section-t" style="margin-top:4px">Series the student buys</div><div class="card flat"><b>${(items.find(i => i.id === id) || {}).title || 'Series'}</b></div>`
        : h`<div class="section-t" style="margin-top:4px">1. Series the student buys</div>${list('m_', items.filter(i => +i.price > 0), () => false)}`}<div class="err" data-err="item"></div></div>
      <div class="full"><div class="section-t" style="margin-top:4px">${o ? '' : '2. '}Free series</div>${list('g_', items.filter(i => i.linked && i.id !== id), i => pick.includes(i.id))}<div class="err" data-err="gifts"></div></div>
    </form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="save" data-busy="Saving…">${icon('check', 16)} Save offer</button>`,
    onOpen(el, close) {
      const f = el.querySelector('#gf'); UI.wire(f);
      AX.act(el, {
        days: b => UI.setDt(f.querySelector('[data-dtf=ends_at]'), new Date().setHours(23, 59, 0, 0) + (+b.dataset.n - 1) * DAY),
        async save(btn) {
          AX.f.clearErrors(f); const v = AX.f.read(f), on = p => [...f.querySelectorAll('input[name^="' + p + '"]:checked')].map(x => x.name.slice(2));
          const main = o ? [id] : on('m_'), gf = on('g_');
          if (!main.length) return AX.f.error(f, 'item', GERR.item);
          if (!gf.length || main.some(x => !gf.some(g => g !== x))) return AX.f.error(f, 'gifts', GERR.gifts);
          if (!v.ends_at || v.ends_at <= Date.now() || (v.starts_at && v.ends_at <= v.starts_at)) return UI.toast(ERR.ends_at, { tone: 'bad' });
          await UI.busy(btn, async () => {
            const r = await AX.api.call('cbt_admin_store_gift', 'save', { items: main, gifts: gf, label: String(v.label || '').trim(), starts_at: v.starts_at ? String(v.starts_at) : o && o.starts <= Date.now() ? String(o.starts) : '', ends_at: String(v.ends_at), pick: String(v.pick || '0') });
            if (!r.ok) return UI.toast(GERR[r.error] || AX.errText(r), { tone: 'bad' });
            close(); UI.toast('Gift offer saved. Students see it within 10 minutes.'); repaint();
          });
        }
      });
    } });
}

/* ---------- Refer & earn ---------- */
function refer(el) {
  const d = O.r, s = d.settings || { reward: 25, active: true }, m = can();
  const q = O.q.trim().toLowerCase();
  const L = (d.people || []).filter(p => !q || (p.name + ' ' + p.mobile + ' ' + p.code).toLowerCase().includes(q));
  AX.set(el, h`<div class="kpis">
      ${UI.kpi({ label: 'Reward per new buyer', value: fmt.inr(s.reward), icon: 'gift', hero: true, foot: s.active ? 'Refer & earn is on' : 'Paused — no new rewards' })}
      ${UI.kpi({ label: 'Students joined by a link', value: fmt.num(d.joined), icon: 'userPlus', tone: 'info', foot: fmt.plural(d.codes, 'link') + ' made' })}
      ${UI.kpi({ label: 'Joined and bought', value: fmt.num(d.bought), icon: 'cart', tone: 'ok', foot: (d.joined ? Math.round(d.bought * 100 / d.joined) : 0) + '% of joined' })}
      ${UI.kpi({ label: 'Rewards · used', value: fmt.inr(d.earned), icon: 'wallet', tone: 'gold', foot: fmt.inr(d.spent) + ' used on approved orders' })}
    </div>
    <div class="grid of-2 mt16">
      <div class="card"><div class="card-h">${icon('settings')}<h3 class="grow">Settings</h3></div>
        <form id="rs" class="col gap12" autocomplete="off">
          ${AX.f.input({ name: 'reward', label: 'Reward for each new student who buys (₹)', type: 'number', value: s.reward, min: 0, inputmode: 'numeric', disabled: !m, hint: 'Added to the sharer\'s wallet when the new student\'s first order is approved. A new amount applies from now on.' })}
          ${d.min_paid != null ? AX.f.input({ name: 'min_paid', label: 'Reward only if the new student paid at least (₹ by UPI)', type: 'number', value: d.min_paid, min: 0, inputmode: 'numeric', disabled: !m, hint: 'Stops misuse with a nearly free order (e.g. a big coupon). 0 = any paid amount.' }) : ''}
          ${AX.f.switch({ name: 'active', value: !!s.active, label: 'Refer & earn is on', hint: 'Off = no new rewards. Wallet money already earned can still be used.', disabled: !m })}
          ${m ? h`<div class="row end"><button type="button" class="btn pri" data-act="rsave" data-busy="Saving…">${icon('check', 16)} Save</button></div>` : ''}
        </form></div>
      <div class="card"><div class="card-h">${icon('info')}<h3 class="grow">How it works</h3></div>
        <ol class="of-how"><li>Every student gets a link on the store and in the app (Me → Refer &amp; earn): <span class="mono">store?r=asp48213</span> (a short code; no name or number in it). It opens the store.</li>
          <li>A <b>new</b> number that orders from the link is counted as <b>joined</b> — no money for joining.</li>
          <li>When you approve that order (paid at least the minimum above), the sharer gets the reward in the wallet. Undo / reject / delete takes it back.</li>
          <li>The wallet is used only by its owner, signed in to the student app. An order never gets approved if the wallet money was already used elsewhere.</li>
          <li>The wallet cannot be withdrawn. It is used at checkout (part or all of the price). Orders paid from the wallet show <b>Wallet</b> in Orders.</li></ol></div>
    </div>
    <div class="row wrap gap16 of-tools mt16"><label class="inp-wrap search grow">${icon('search', 17)}<input class="inp" id="of-q" type="search" placeholder="Search name, mobile or code" value="${O.q}" aria-label="Search referrers"></label></div>
    <div id="of-l">${list(L)}</div>`);
  AX.act(el, {
    async rsave(b) {
      const f = el.querySelector('#rs'), v = AX.f.read(f), rw = String(v.reward).trim();
      if (!/^\d{1,5}$/.test(rw) || +rw > 10000) return AX.f.error(f, 'reward', ERR.reward);
      const mp = v.min_paid == null ? null : String(v.min_paid).trim();
      if (mp != null && !/^\d{1,6}$/.test(mp)) return AX.f.error(f, 'min_paid', 'A whole number of rupees.');
      await UI.busy(b, async () => {
        const r = await AX.api.call('cbt_admin_refer', 'settings', { reward: rw, active: !!v.active }); if (!r.ok) return UI.toast(errText(r), { tone: 'bad' });
        if (mp != null) { const x = await AX.api.call('cbt_admin_refer_min', 'set', { min_paid: mp }); if (!x.ok) return UI.toast(errText(x), { tone: 'bad' }); }
        UI.toast('Saved'); O.r = null; repaint();
      });
    },
    open: b => detail(b.dataset.m),
    adj: b => adjust(b.dataset.m)
  });
  const qi = el.querySelector('#of-q');
  qi.addEventListener('input', AX.u.debounce(e => { O.q = e.target.value; const s2 = O.q.trim().toLowerCase(); AX.set(el.querySelector('#of-l'), list((d.people || []).filter(p => !s2 || (p.name + ' ' + p.mobile + ' ' + p.code).toLowerCase().includes(s2)))); }, 150));
}
const anyBtn = () => can() ? h`<div class="row end mt12"><button class="btn sm" data-act="adj" data-m="">${icon('wallet', 14)} Add or remove wallet money (any number)</button></div>` : '';
function list(L) {
  if (!L.length) return h`<div class="card">${UI.empty({ icon: 'gift', title: O.q ? 'Nobody matches' : 'No referrals yet', text: O.q ? 'Try another search.' : 'When students share their link and friends join or buy, they show here.' })}</div>${anyBtn()}`;
  return h`<div class="card pad0 list">${join(L, p => h`<div class="li of-p">${UI.avatar(p.name || 'Student', p.mobile, 'sm')}<div class="grow"><div class="row gap6 wrap"><b class="ell">${p.name || 'Student'}</b><span class="pill mono">${p.code}</span></div>
      <div class="xs mut">${fmt.mobile(p.mobile)} · ${fmt.plural(+p.joined || 0, 'joined', 'joined')} · ${+p.bought || 0} bought · earned ${fmt.inr(p.earned)}${+p.adjusted ? ' · by hand ' + fmt.inr(p.adjusted) : ''} · used ${fmt.inr(p.spent)}</div></div>
      <div class="of-bal"><span class="xs mut">Wallet</span><b class="num">${fmt.inr(p.balance)}</b></div>
      <button class="btn xs" data-act="open" data-m="${p.mobile}">${icon('list', 13)} Details</button>${can() ? h`<button class="btn xs ghost" data-act="adj" data-m="${p.mobile}">${icon('rupee', 13)} Wallet</button>` : ''}</div>`)}</div>
    ${anyBtn()}`;
}
AX.walletHistory = m => detail(m);
function detail(mobile) {
  UI.drawer({ title: 'Refer & earn · ' + fmt.mobile(mobile), body: UI.skeleton(4),
    async onOpen(el, close, api) {
      const r = await AX.api.call('cbt_admin_refer', 'detail', { mobile });
      if (!el.isConnected) return;
      if (!r.ok) return api.set(h`<div class="callout bad">${icon('alert')}<div>${errText(r)}</div></div>`);
      const st = o => UI.pill(o.status === 'paid' ? 'Approved' : o.status === 'rejected' ? 'Rejected' : 'Pending', o.status === 'paid' ? 'ok' : o.status === 'rejected' ? 'bad' : '');
      api.set(h`<div class="row wrap gap6" style="margin-bottom:14px">${UI.pill('Wallet ' + fmt.inr(r.balance), 'gold')}${r.code ? h`<span class="pill mono">${r.code}</span>` : ''}${r.code ? UI.copyBtn(storeBase() + 'store?r=' + r.code, 'Copy link') : ''}</div>
        <div class="section-t">Students who joined (${r.links.length})</div>
        ${r.links.length ? h`<div class="card flat pad0 list">${join(r.links, l => h`<div class="li">${UI.avatar(l.name || 'Student', l.mobile, 'sm')}<div class="grow"><b class="ell">${l.name || 'Student'}</b><div class="xs mut">${fmt.mobile(l.mobile)} · joined ${fmt.date(l.at)}</div></div>${l.bought ? UI.pill('Bought', 'ok') : UI.pill('Not bought yet', '')}</div>`)}</div>` : h`<p class="sm mut">Nobody yet.</p>`}
        <div class="section-t">Wallet money in</div>
        ${r.txns.length ? h`<div class="card flat pad0 list">${join(r.txns, t => h`<div class="li"><span class="av sm" style="--c:${t.amount > 0 ? '#10b981' : '#ef4444'}">${icon(t.kind === 'refer' ? 'gift' : 'edit', 14)}</span><div class="grow"><b class="num">${t.amount > 0 ? '+' : '−'}${fmt.inr(Math.abs(t.amount))}</b><div class="xs mut">${fmt.date(t.at)} · ${t.kind === 'refer' ? 'Reward' + (t.order ? ' · order ' + t.order : '') : 'By ' + (t.who || 'admin')}${t.note ? ' · ' + t.note : ''}</div></div></div>`)}</div>` : h`<p class="sm mut">Nothing yet.</p>`}
        <div class="section-t">Orders paid with the wallet</div>
        ${r.orders.length ? h`<div class="card flat pad0 list">${join(r.orders, o => h`<a class="li" href="#" data-act="ord" data-code="${o.code}"><div class="grow"><b class="ell">${o.item_title}</b><div class="xs mut">${o.code} · ${fmt.date(o.at)} · wallet ${fmt.inr(o.wallet_used)} · UPI ${fmt.inr(o.amount)}</div></div>${st(o)}</a>`)}</div>` : h`<p class="sm mut">None.</p>`}`);
      AX.act(api.body, { ord: (b, e) => { if (e) e.preventDefault(); close(); if (AX.openOrder) AX.openOrder(b.dataset.code); else AX.go('orders'); } });
    } });
}
// "put it in the wallet": an overpayment or a gift, kept for the student's next purchase (never refunded, never withdrawn)
AX.walletPut = (o) => adjust(o && o.mobile ? String(o.mobile).replace(/\D/g, '').slice(-10) : '', o || {});
function adjust(mobile, pre) {
  if (!can()) return;
  pre = pre || {};
  const fromOrder = !!(pre.order || pre.put);   // a put: an extra amount, from an order or the student's page
  UI.modal({ title: pre.order ? 'Put money in the wallet' : 'Wallet: add or remove money', size: 'narrow',
    sub: pre.order ? `${pre.order ? 'Order ' + pre.order + ' · ' : ''}${pre.name || ''}. The student keeps this money in the wallet for their next test series. It cannot be withdrawn and is not refunded.`
      : `${pre.name ? pre.name + '. ' : ''}Add money (a gift, an extra payment, a correction) or remove money that was added by mistake. It shows in the student's wallet at once. A wallet never goes below ₹0.`,
    body: h`<form id="af" class="form-grid" autocomplete="off">
      ${pre.order ? '' : h`<div class="full">${AX.f.seg({ name: 'dir', options: [{ value: 'add', label: '+ Add money' }, { value: 'remove', label: '− Remove money' }], value: 'add' })}</div>`}
      ${AX.f.input({ name: 'mobile', label: 'Mobile number', value: mobile || '', type: 'tel', inputmode: 'numeric', max: 14, full: true, readonly: !!mobile })}
      ${AX.f.input({ name: 'amount', label: 'Amount (₹)', value: pre.amount || '', placeholder: 'e.g. 100', inputmode: 'numeric', full: true, hint: fromOrder ? 'The extra amount they paid' : '' })}
      ${AX.f.input({ name: 'public_note', label: 'Line the student sees', value: fromOrder ? 'Extra amount paid for your order, kept in your wallet' : '', max: 120, placeholder: 'e.g. Extra amount kept in your wallet', full: true, hint: 'Shown in their wallet history' })}
      ${AX.f.input({ name: 'note', label: 'Internal note', value: pre.order ? `Extra paid for ${pre.order}` : '', max: 300, placeholder: 'Why (the student does not see this)', full: true })}</form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="ok" data-busy="Saving…">${icon('check', 16)} Save</button>`,
    onOpen(el, close) {
      const f = el.querySelector('#af'); AX.f.wireSeg(f);
      AX.act(el, { async ok(b) {
        AX.f.clearErrors(f); const v = AX.f.read(f), mb = String(v.mobile).replace(/\D/g, '').slice(-10), amt = String(v.amount).replace(/\s|₹/g, '').replace('−', '-');
        if (!/^[6-9]\d{9}$/.test(mb)) return AX.f.error(f, 'mobile', ERR.mobile);
        if (!/^-?\d{1,6}$/.test(amt) || +amt === 0) return AX.f.error(f, 'amount', ERR.amount);
        if (pre.order && +amt <= 0) return AX.f.error(f, 'amount', 'Enter the extra amount (more than 0).');
        const n = Math.abs(+amt), remove = !pre.order && (v.dir === 'remove' || +amt < 0);
        await UI.busy(b, async () => {
          const r = remove ? await AX.api.call('cbt_admin_refer', 'adjust', { mobile: mb, amount: String(-n), note: v.note.trim() })
            : fromOrder || v.public_note.trim() ? await AX.api.call('cbt_admin_refer_put', 'add', { mobile: mb, amount: String(n), note: v.note.trim(), public_note: v.public_note.trim(), order: pre.order || '' })
            : await AX.api.call('cbt_admin_refer', 'adjust', { mobile: mb, amount: String(n), note: v.note.trim() });
          if (!r.ok) return r.error === 'amount' || r.error === 'too_much' ? AX.f.error(f, 'amount', errText(r)) : UI.toast(errText(r), { tone: 'bad' });
          close(); UI.toast((remove ? 'Removed ' : 'Added ') + fmt.inr(n) + ' · wallet now ' + fmt.inr(r.balance)); repaint(); AX.emit('wallet:changed');
          // money for a number that has no student account: it cannot see the wallet, so offer to make the login
          if (!remove && pre.name && AX.walletLogin) { const s = await AX.data.students(true); if (s.ok && !(s.students || []).some(x => String(x.mobile).replace(/\D/g, '').slice(-10) === mb)) AX.walletLogin({ mobile: mb, name: pre.name }); }
        });
      } });
    } });
}

AX.css('offers', `
.of-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr));gap:16px;align-items:start}
.of-card{display:flex;flex-direction:column;gap:12px}
.of-sw{display:flex;align-items:center;gap:14px}
.of-sw .sw{flex:none}
.of-swi{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none;background:var(--pri-soft);color:var(--pri)}
.of-sw.off .of-swi{background:var(--hover);color:var(--mut)}
.of-card.dim{opacity:.75}
.of-code{font-size:17px;font-weight:800;letter-spacing:.06em;padding:6px 12px;border-radius:var(--r-md);border:1.5px dashed var(--pri);color:var(--pri);background:var(--pri-soft);flex:none}
.of-list .li{padding:10px 0}
.of-use{text-align:right;flex:none;line-height:1.35}
.of-ed .of-row{display:grid;grid-template-columns:minmax(0,1fr) 100px 110px;align-items:center;gap:10px}
.of-ed .of-t{min-width:0}
.of-ed .of-t b{display:block;overflow-wrap:anywhere;line-height:1.35}
.of-ed .of-v,.of-ed .of-k{width:100%;min-width:0}
@media (max-width:560px){.of-ed .of-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.of-ed .of-t{grid-column:1 / -1}}
.tx-warn{color:var(--warn)}
.of-2{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.of-how{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:8px;font-size:13.5px;color:var(--tx-2);line-height:1.5}
.of-tools .search .inp{border-radius:var(--r-pill)}
.gs-nav{margin-bottom:16px}.gs-seg{flex-wrap:wrap}.gs-ic{width:42px;height:42px;flex:none;border-radius:14px;display:grid;place-items:center;background:var(--pri-soft);color:var(--pri)}
.gs-src{display:flex;flex-direction:column;gap:3px;margin-top:8px;font-size:12.5px;color:var(--mut)}.gs-src span{padding-left:14px;position:relative}.gs-src span::before{content:"";position:absolute;left:0;top:6px;width:7px;height:7px;border-radius:50%;background:var(--ok)}.gs-src .gift::before{background:var(--pri)}.gs-src .hand::before{background:var(--warn)}.gs-src b{font-weight:600;color:var(--tx-2)}
.of-ms{flex-wrap:wrap;gap:10px}
.of-ms>.grow{min-width:220px}
.of-mg{display:flex;gap:12px;align-items:center;flex:0 1 460px;min-width:0}
.of-mc{flex:1;min-width:0;display:grid;gap:8px}
.of-mc label{display:flex;gap:9px;align-items:flex-start;font-size:13.5px;line-height:1.35;cursor:pointer}
.of-mc input{width:18px;height:18px;flex:none;margin:0}
.of-mc small{color:var(--mut)}
.of-mg .btn{flex:none}
@media (max-width:560px){.of-mg{flex-basis:100%;flex-direction:column;align-items:stretch}}
.of-p{flex-wrap:wrap}
.of-bal{display:flex;flex-direction:column;align-items:flex-end;min-width:72px}
.of-bal b{font-size:16px}
@media (max-width:760px){.of-2{grid-template-columns:minmax(0,1fr)}.of-p .grow{flex-basis:calc(100% - 50px)}.of-p .of-bal{margin-right:auto;align-items:flex-start}}
`);
})();
