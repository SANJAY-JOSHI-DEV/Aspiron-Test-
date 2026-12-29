/* =====================================================================
   Orders — the money desk: payments to verify, students who did not pay, access requests, approved / rejected.
   Approve & unlock = create / approve the student (or keep their code), unlock the series, mark the order paid,
   then hand over the access code with a ready-to-send message.
   Also defines AX.sto (shared store helpers used by m-store.js) and AX.openOrder(code).
   Server: cbt_admin_store (get, order_status) · cbt_admin_store_order (contacted, note) ·
           cbt_admin (students, student_add, student_approve, student_code, grant, student_delete)
   SQL: supabase_v13_store.sql, v17, v20 (payer), v28 (follow-up)
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const CFG = AX.cfg || {};
const DAY = 864e5;
const m10 = m => String(m || '').replace(/\D/g, '').slice(-10);
const firstName = n => String(n || '').trim().split(/\s+/)[0] || 'there';
const SITE = () => CFG.SITE_NAME || 'our test series';
const siteUrl = () => location.href.replace(/[#?].*$/, '').replace(/[^/]*\.html$/, '');
const siteBase = () => /^https:\/\//.test(CFG.SHORT_URL || '') ? String(CFG.SHORT_URL).replace(/\/?$/, '/') : siteUrl();
const storeUrl = () => siteBase() + 'store';
const ms = t => AX.fmt.ms(t) || 0;
const SEGS = [
  { id: 'verify', t: 'Payment done', d: 'Verify the UTR, then approve & unlock', icon: 'wallet' },
  { id: 'unpaid', t: 'Not paid yet', d: 'Tapped Buy now, did not finish — follow up', icon: 'clock' },
  { id: 'req', t: 'Access requests', d: 'Asked for access on the website', icon: 'userPlus' },
  { id: 'done', t: 'Approved', d: 'Paid and unlocked', icon: 'checkCircle' },
  { id: 'rej', t: 'Rejected', d: 'Payment could not be matched', icon: 'ban' },
  { id: 'all', t: 'All', d: 'Every order', icon: 'list' }
];
const SEG_PILL = { verify: ['To verify', 'vio'], unpaid: ['Not paid', 'gold'], done: ['Approved', 'ok'], rej: ['Rejected', 'bad'] };

/* ---------- shared store kit (AX.sto) ---------- */
const S = AX.sto = {};
S.m10 = m10; S.storeUrl = storeUrl; S.siteBase = siteBase; S.SITE = SITE; S.firstName = firstName;
S.seg = o => o.status === 'paid' ? 'done' : o.status === 'rejected' ? 'rej' : (o.payer || o.utr) ? 'verify' : 'unpaid';
S.cur = null;
// store data + students (if allowed). Never throws.
S.load = async (force) => {
  const [r, st, , bk] = await Promise.all([AX.data.store(force), AX.can('students') ? AX.data.students(force) : Promise.resolve(null), AX.amsg.load(force), S.books(force)]);
  if (!r || !r.ok) return r || { ok: false, error: 'server' };
  const D = { ok: true, settings: r.settings || {}, items: r.items || [], orders: r.orders || [], students: st && st.ok ? (st.students || []) : null, stErr: st && !st.ok ? st : null, bk };
  S.cur = D;
  return D;
};
// v131 Books & PDFs: { items: { item id: { kind, book, file } }, ship: { order code: address }, opts: { on, print } (the two
// switches of Store → Books & PDFs) }; null = supabase_v131 not run yet
S.books = async (force) => {
  if (!AX.can('store')) return null;
  const r = await AX.cache.get('store:books', () => AX.api.call('cbt_admin_store_book', 'get'), 30000, force).catch(() => null);
  return r && r.ok ? { items: r.items || {}, ship: r.ship || {}, opts: Object.assign({ on: true, print: false }, r.opts || {}) } : null;
};
S.bookOf = (id, D) => { const b = D && D.bk && D.bk.items && D.bk.items[id]; return b && b.kind === 'book' ? Object.assign({ book: {}, file: '' }, b) : null; };
S.shipOf = (code, D) => (D && D.bk && D.bk.ship && D.bk.ship[code]) || null;
S.shipTxt = a => a ? [a.name, a.phone ? fmt.mobile(m10(a.phone)) : '', [a.line1, a.line2].filter(Boolean).join(', '), [a.city, a.state].filter(Boolean).join(', ') + (a.pin ? ' – ' + a.pin : '')].filter(Boolean).join(' · ') : '';
// the message after approving a book: where the PDF opens, or that the printed book is posted
S.bookMsg = (o, b, ship) => b.book.format === 'print'
  ? `Hi ${firstName(o.name)}! Your payment for *${o.item_title || 'your book'}* is approved (order ${o.code}).\n\nWe will post your printed book${ship ? ' to:\n' + S.shipTxt(ship) : ' — please reply with your full delivery address and PIN code'}.\n\nThank you!\n— ${SITE()}`
  : `Hi ${firstName(o.name)}! Your payment for *${o.item_title || 'your book'}* is approved (order ${o.code}).\n\nOpen your PDF here:\n${storeUrl()}#/books\nGo to *My books* and tap *Open PDF*. Use the same mobile number you ordered with.\n\nThank you!\n— ${SITE()}`;
S.dupOrders = (o, L) => { const u = String(o.utr || '').trim(); return u ? (L || []).filter(x => x.code !== o.code && String(x.utr || '').trim() === u) : []; };
S.dupUtr = (o, L) => { const u = String(o.utr || '').trim(); return !!u && (L || []).some(x => x.code !== o.code && String(x.utr || '').trim() === u); };
// v52: the same student + series has another order with a coupon / wallet (made in 2 days) — they may have paid that amount
S.offerTwin = (o, L) => +o.coupon_off || +o.wallet_used ? null : (L || []).find(x => x.code !== o.code && (+x.coupon_off > 0 || +x.wallet_used > 0) && m10(x.mobile) === m10(o.mobile)
  && x.item_id === o.item_id && Math.abs(AX.fmt.ms(x.created_at) - AX.fmt.ms(o.created_at)) < 2 * 864e5) || null;
S.paidTwin = (o, L) => (L || []).find(x => x.code !== o.code && x.status === 'paid' && m10(x.mobile) === m10(o.mobile) && x.item_id === o.item_id) || null;
// v145: any order, old ones too (the list has the latest 300 + every waiting payment). Before supabase_v145 is run: nothing extra.
S.find = async (q) => {
  q = String(q || '').trim(); if (q.length < 3 || !AX.can('store')) return [];
  const r = await AX.api.call('cbt_admin_store', 'get', { q }).catch(() => null);
  return r && r.ok && r.found ? r.orders || [] : [];
};
// v149 (less egress): the orders stay on this phone, locked with a key that only the server gives after sign-in (the key is never
// kept here); after that only new or changed orders are asked for. No storage or a broken copy: everything is read again.
const VAULT = 'cx-orders-v1', VKEY = '/__cx/orders';
const vkey = async k => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)), 'AES-GCM', false, ['encrypt', 'decrypt']);
const vread = async () => { try { const r = await (await caches.open(VAULT)).match(VKEY); if (!r) return null; const h = JSON.parse(r.headers.get('x-h') || 'null'), b = new Uint8Array(await r.arrayBuffer()); return h && b.length > 12 ? { h, b } : null; } catch (e) { return null; } };
const vopen = async (V, k) => { try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: V.b.slice(0, 12) }, await vkey(k), V.b.slice(12)))); } catch (e) { return null; } };
const vsave = async (h, G, k) => { try { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await vkey(k), new TextEncoder().encode(JSON.stringify(G)))), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12);
  await (await caches.open(VAULT)).put(VKEY, new Response(o, { headers: { 'x-h': JSON.stringify(h) } })); } catch (e) {} };
S.forget = async () => { try { await caches.delete(VAULT); } catch (e) {} };
// every order ever made (kept 10 minutes in memory, asked again after a change). null = supabase_v146 not run yet or no connection
S.all = () => AX.cache.get('allorders', async () => {
  let V = await vread(), h = V ? V.h : {}, G = null, dirty = false;
  for (let i = 0; i < 60; i++) {
    const r = await AX.api.call('cbt_admin_store', 'get', { sync: h, range: { after: 0 } }).catch(() => null);
    if (!r || !r.ok) return { ok: false };
    if (!r.sync) return r.range ? pages(r) : { ok: false };   // supabase_v149 not run yet
    if (!G) { if (V && !(G = await vopen(V, r.key))) { V = null; h = {}; continue; } G = G || {}; }
    Object.keys(r.groups).forEach(b => { G[b] = r.groups[b].o; h[b] = r.groups[b].h; dirty = true; });
    r.gone.forEach(b => { delete G[b]; delete h[b]; dirty = true; });
    if (r.more) continue;
    if (dirty) await vsave(h, G, r.key);
    const at = o => ms(o.paid_at || o.created_at) || 0;
    return { ok: true, orders: Object.values(G).flat().sort((a, b) => at(b) - at(a)) };
  }
  return { ok: false };
}, 600000).then(r => r && r.ok ? r.orders : null);
const pages = async r => { let L = r.orders || [], after = 0;
  while (r.more) { after += 2000; r = await AX.api.call('cbt_admin_store', 'get', { range: { after } }).catch(() => null); if (!r || !r.ok || !r.range) return { ok: false }; L = L.concat(r.orders || []); }
  return { ok: true, orders: L }; };
AX.on('orders:changed', x => { if (!(x && x.soft)) AX.cache.drop('allorders'); });
// one row of the full-screen page (cx/chart.js)
S.row = (o, v, wc) => { const p = SEG_PILL[S.seg(o)], pay = Number(o.amount) || 0, a = pay + (wc || 0); return { at: ms(o.paid_at || o.created_at), v: v == null ? a : v, a, pay, k: o.item_title || 'Store order', n: o.name || 'Student', s: o.item_title, p: [p[0], p[1]], code: o.code, w: Number(o.wallet_used) || 0 }; };
S.merge = (L, more) => { const have = new Set(L.map(x => x.code)); let n = 0; more.forEach(o => { if (!have.has(o.code)) { L.push(o); n++; } }); return n; };
S.requests = D => (D.students || []).filter(s => s.status === 'pending').sort((a, b) => ms(b.created) - ms(a.created));
// after any order / student change: every view that shows money follows at once
S.changed = () => { ['allorders', 'store', 'payments', 'students'].forEach(k => AX.cache.drop(k)); AX.emit('data:changed'); AX.emit('orders:changed'); };

/* ---------- message templates (exact texts that are known to work) ---------- */
// the approval message: per test series (cx/amsg.js); sid = the series that is unlocked
S.stuMsg = o => AX.amsg.make(o);
S.sidOf = o => (((S.cur && S.cur.items) || []).find(x => x.id === o.item_id) || {}).series_id || null;
// the bought series, and the free gift with it (v139)
S.giftsOf = o => (o.gift_items && o.gift_items.length ? o.gift_items : [o.gift_item]).filter(Boolean);
// v152: an order without payment details gets its gift only while the offer runs. Asked fresh, before the gift is named or opened.
S.giftCheck = async o => { if (o.paid_at || !S.giftsOf(o).length) return true;
  const r = await AX.api.call('cbt_admin_gift_missed', 'check', { code: o.code }); if (!r.ok) return r.error === 'action' || r.error === 'missing' || (UI.err(r), false);   // action = v152 not run yet: as before
  if (r.over) { Object.assign(o, { gift_item: null, gift_items: [], gift_title: '' }); UI.toast('The gift offer is over and this order was not paid in time, so it opens without a free gift.', { tone: 'warn', ms: 6000 }); } return true; };
S.titleOf = o => o.item_title + (o.gift_item && o.gift_title ? ' + ' + o.gift_title + (S.giftsOf(o).length > 1 ? ' (free gifts)' : ' (free gift)') : '');
S.ordMsg = o => {
  const f = firstName(o.name), sg = S.seg(o);
  if (sg === 'done') return S.stuMsg({ sid: S.sidOf(o), name: o.name, title: S.titleOf(o), order: o.code, mobile: o.mobile });
  if (sg === 'verify') return `Hi ${f} 👋\nWe have received your payment details for "${o.item_title}" (order ${o.code}).\nWe are checking it now and will send your login details shortly. 🙏`;
  if (sg === 'rej') return `Hi ${f}, we could not match your payment for "${o.item_title}" (order ${o.code}).\nPlease send the payment screenshot and the UTR number again, and we will check it at once.`;
  return `Hi ${f} 👋\nYou started buying "${o.item_title}" (${fmt.inr(o.amount)}) on ${SITE()}, but the payment is not complete yet.\nAny doubt about the series or the payment? Just reply here — we are happy to help. 😊\nComplete it here: ${storeUrl()}#p=${o.item_id || ''}\nOrder code: ${o.code}`;
};
S.reqMsg = s => `Hi ${firstName(s.name)} 👋\nWe received your request to join ${SITE()}. Which test series would you like? Reply here and we will help you get started.`;
// WhatsApp-style preview: *bold*, _italic_ (escaped first)
S.msgHtml = m => raw(AX.esc(m).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1<i>$2</i>'));
S.links = (mobile, msg) => { const m = m10(mobile); return { tel: 'tel:+91' + m, sms: 'sms:+91' + m + '?&body=' + encodeURIComponent(msg || ''), wa: 'https://wa.me/91' + m + (msg ? '?text=' + encodeURIComponent(msg) : ''), tg: 'https://t.me/+91' + m }; };
// call / SMS / WhatsApp / Telegram buttons. count = log a follow-up on the order code
S.contactBar = (mobile, msg, code) => {
  const L = S.links(mobile, msg), c = code && AX.can('store', 'manage') ? code : '';
  return h`<a class="ibtn line" href="${L.tel}" data-act="contact" data-code="${c}" title="Call" aria-label="Call">${icon('phone', 17)}</a>
    <a class="ibtn line" href="${L.sms}" data-act="contact" data-code="${c}" title="SMS" aria-label="SMS">${icon('msg', 17)}</a>
    <a class="ibtn line ic-wa" href="${L.wa}" target="_blank" rel="noopener" data-act="contact" data-code="${c}" title="WhatsApp" aria-label="WhatsApp">${icon('whatsapp', 18)}</a>
    <a class="ibtn line ic-tg" href="${L.tg}" target="_blank" rel="noopener" data-act="contact" data-tg="1" data-msg="${msg}" data-code="${c}" title="Telegram (message is copied first)" aria-label="Telegram">${icon('telegram', 17)}</a>`;
};
let FOLWARN = false;
S.contacted = async (code) => {
  const r = await AX.api.rpc('cbt_admin_store_order', { p_code: code, p_action: 'contacted', p_data: {} });
  if (!r.ok) { if (r.error === 'missing' && !FOLWARN) { FOLWARN = true; UI.toast('To count follow-ups, run supabase_v28_store_followup.sql once in Supabase', { tone: 'warn' }); } return; }
  const o = S.cur && S.cur.orders.find(x => x.code === code);
  if (o) { o.contact_n = r.contact_n; o.contacted_at = r.contacted_at; }
  setTimeout(() => AX.emit('orders:changed', { soft: true }), 400);
};
// one delegated handler for contact links (Telegram copies the message first — it cannot be prefilled)
S.onContact = (el) => {
  if (el.dataset.tg && el.dataset.msg) { AX.u.copy(AX.u.tgText(el.dataset.msg)).then(ok => { if (ok) UI.toast('Message copied — paste it in Telegram'); }); }
  if (el.dataset.code) S.contacted(el.dataset.code);
};

/* ---------- choice dialog: two (or more) clear options, never a silent default ---------- */
S.choose = (o) => new Promise(res => {
  let done = false;
  UI.modal({
    title: o.title, sub: o.sub, size: 'narrow',
    body: h`${o.text ? h`<p class="tx2 sm" style="line-height:1.6;margin-bottom:14px">${o.text}</p>` : ''}<div class="col gap6">${join(o.options, (x, i) => h`<button type="button" class="oc-opt ${x.tone || ''}" data-i="${i}"><span class="oc-oi">${icon(x.icon || 'arrowR', 18)}</span><span class="grow"><b>${x.label}</b>${x.rec ? h` <span class="pill pri">Recommended</span>` : ''}<span class="xs mut" style="display:block;margin-top:2px">${x.sub || ''}</span></span>${icon('chevR', 16)}</button>`)}</div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button>`,
    onClose() { if (!done) res(null); },
    onOpen(el, close) { el.addEventListener('click', e => { const b = e.target.closest('.oc-opt'); if (!b) return; done = true; res(o.options[+b.dataset.i].v); close(true); }); }
  });
});

/* ---------- v144: an order is undone / rejected / deleted: close what it opened too ---------- */
S.walletWhy = o => 'This order uses ' + fmt.inr(o.wallet_used) + ' from the wallet. If that money was already used on another order, reject this one or ask for the rest by UPI. If not, check the internet and try again';
S.walletMsg = o => `Hi ${firstName(o.name)}! Your order ${o.code} for *${o.item_title || 'your series'}* is not complete yet: the ${fmt.inr(o.wallet_used)} from your wallet could not be used for it.\n\nPlease reply here and we will help you finish it.\n— ${SITE()}`;
// the series this order opened (bought + free gifts) that the student still has and no other approved order pays for
S.openBy = (o, D) => {
  if (!D || !D.students || !S.canApprove()) return null;
  const st = D.students.find(s => m10(s.mobile) === m10(o.mobile)); if (!st) return null;
  const ids = x => [x.item_id, ...S.giftsOf(x)].map(id => (D.items.find(i => i.id === id) || {}).series_id).filter(Boolean);
  const other = new Set((D.orders || []).filter(x => x.code !== o.code && x.status === 'paid' && m10(x.mobile) === m10(o.mobile)).flatMap(ids));
  const L = [...new Set(ids(o))].filter(id => (st.access || []).includes(id) && !other.has(id));
  return L.length ? { st, ids: L, names: L.map(id => (D.items.find(i => i.series_id === id) || {}).title || 'Series') } : null;
};
// asks; null = cancelled, else { close } (close = what to close, or null)
S.askClose = async (o, D, t) => {
  if (D && S.openBy(o, D)) S.merge(D.orders, await S.find(m10(o.mobile)));   // an older approved order may pay for the same series
  const op = S.openBy(o, D);
  if (!op) return (await UI.confirm({ title: t.title, text: t.text, yes: t.yes, tone: t.tone })) ? { close: null } : null;
  const what = op.names.join(' + ');
  const v = await S.choose({ title: t.title, sub: (o.name || 'Student') + ' · ' + o.code,
    text: h`${t.short} ${+o.wallet_used > 0 ? h`<b>${fmt.inr(o.wallet_used)}</b> of this order was paid from the wallet${t.back ? ' and goes back to the wallet' : ''}. ` : ''}The student still has <b>${what}</b>.`,
    options: [{ v: 'close', icon: 'lock', label: t.yes + ' and close the series', sub: 'The student can no longer open ' + what + '. Their results stay.', rec: true },
      { v: 'keep', icon: 'unlock', label: t.yes + ', keep the series open', sub: +o.wallet_used > 0 && t.back ? 'The student keeps the series and also gets the wallet money back.' : 'The student keeps the series.', tone: 'warn' }] });
  return v ? { close: v === 'close' ? op : null } : null;
};
S.closeSeries = async (op) => {
  if (!op) return true;
  let bad = 0;
  for (const id of op.ids) { const r = await AX.api.admin('grant', { student_id: op.st.id, series_id: id, on: false }); if (!r.ok) bad++; }
  S.changed();
  if (bad) UI.toast('Could not close the series. Remove it on the student’s page.', { tone: 'bad', ms: 7000 });
  return !bad;
};

/* ---------- approve & unlock ---------- */
S.canApprove = () => AX.can('store', 'manage') && AX.can('students', 'manage');
S.approve = async (code) => {
  if (!AX.can('store', 'manage')) return UI.toast('You can view orders but not change them.', { tone: 'warn' });
  const D = S.cur && S.cur.orders.some(x => x.code === code) ? S.cur : await S.load(false);
  if (!D.ok) return UI.err(D);
  const o = D.orders.find(x => x.code === code);
  if (!o) return UI.toast('This order is not in the list any more. Refresh the page.', { tone: 'warn' });
  const bk = S.bookOf(o.item_id, D);
  if (bk) return approveBook(o, bk, D);
  if (!(await S.giftCheck(o))) return;
  if (!AX.can('students', 'manage')) return UI.toast('Approving creates the student and unlocks the series, so it needs full access to Students. Ask the owner.', { tone: 'warn', ms: 6000 });
  const [cat] = await Promise.all([AX.data.catalog(), AX.amsg.load()]);
  const it = D.items.find(x => x.id === o.item_id), sid = it && it.series_id;
  const ser = sid && cat && cat.ok ? (cat.series || []).find(s => s.id === sid) : null;
  const twin = S.paidTwin(o, D.orders);
  if (twin && !(await UI.confirm({ title: 'Already approved for this series', tone: 'danger', yes: 'Approve anyway',
    text: h`<b>${o.name}</b> already has an approved order for <b>${o.item_title}</b> (order ${twin.code} · ${fmt.inr(twin.amount)}). Approving this one too counts the money twice. If it is the same payment, cancel and <b>Reject</b> this order.` }))) return;
  if (!sid && !(await UI.confirm({ title: 'Not linked to a series', yes: 'Continue without unlocking',
    text: h`“${o.item_title}” is not linked to a series in the store, so no series can be unlocked. Continue and only create the student and access code? You can link it in Store → Items.` }))) return;
  if (S.dupUtr(o, D.orders) && !(await UI.confirm({ title: 'This UTR is also in another order', tone: 'danger', yes: 'Approve anyway',
    text: h`UTR <b class="mono">${o.utr}</b> appears in another order too. Check the payment carefully in your bank / UPI app before you approve.` }))) return;

  if (AX.walletAsk && !(await AX.walletAsk(o))) return;   // v147: wallet money left while this order does not use it

  const steps = []; let acc = null;
  const ok = t => steps.push({ t, tone: 'ok' }), warn = t => steps.push({ t, tone: 'bad' });
  const sr = await AX.data.students(true);
  if (!sr.ok) return UI.err(sr);
  let st = (sr.students || []).find(s => m10(s.mobile) === m10(o.mobile));
  if (st && st.status === 'blocked') return UI.toast('This student is blocked. Unblock them in Students first.', { tone: 'bad', ms: 5000 });
  if (!st) {
    const r = await AX.api.admin('student_add', { name: o.name, mobile: m10(o.mobile) });
    if (!r.ok) return UI.toast(r.error === 'exists' ? 'A student with this mobile already has a code. Refresh and try again.' : r.error === 'mobile' ? 'The mobile number on this order is not valid.' : r.error === 'name' ? 'The name on this order is too short.' : 'Could not create the student. ' + AX.errText(r), { tone: 'bad', ms: 5000 });
    acc = r.code || null; ok('New student created');
    if (r.id) st = { id: r.id, name: r.name || o.name };
    else { const s2 = await AX.data.students(true); st = s2.ok ? (s2.students || []).find(s => m10(s.mobile) === m10(o.mobile)) : null; }
  } else if (st.status === 'pending') {
    const r = await AX.api.admin('student_approve', { id: st.id });
    if (!r.ok) return UI.toast('Could not approve the student. ' + AX.errText(r), { tone: 'bad', ms: 5000 });
    acc = r.code || null; ok('Access request approved');
  } else {
    const ch = await S.choose({ title: st.name + ' already has an account', sub: fmt.mobile(st.mobile) + ' · has an access code',
      text: 'Choose what happens to their access code.',
      options: [{ v: 'keep', icon: 'key', label: 'Keep the current code', sub: 'They stay signed in. The message says “your current code”.', rec: true },
        { v: 'new', icon: 'refresh', label: 'Make a new code', sub: 'They are signed out on all phones and need the new code.', tone: 'warn' }] });
    if (!ch) return;
    if (ch === 'keep') ok('Existing account — current code kept');
    else { const r = await AX.api.admin('student_code', { id: st.id }); if (r.ok && r.code) { acc = r.code; ok('New access code made'); } else warn('Could not make a new code — the current code still works'); }
  }
  // v144: an order that uses the wallet is marked paid FIRST: the server checks the wallet there. If that money was already
  // used on another order nothing is unlocked. If the unlock fails after it, the order goes back to “Payment done”.
  const wal = +o.wallet_used > 0;
  if (wal) {
    const r = await AX.api.call('cbt_admin_store', 'order_status', { code: o.code, status: 'paid' });
    if (!r.ok) {
      warn('Could not mark the order paid, so nothing was unlocked'); warn(S.walletWhy(o));
      S.changed();
      return S.doneSheet({ title: 'Not approved', name: o.name, mobile: o.mobile, code: o.code, steps, acc, msg: S.walletMsg(o) });
    }
    ok('Wallet checked, order marked paid');
  }
  let unlocked = !sid, gift = '';
  if (sid && st) {
    const r = await AX.api.admin('grant', { student_id: st.id, series_id: sid, on: true });
    if (r.ok) { unlocked = true; ok('Unlocked: ' + (ser ? ser.title : o.item_title)); } else warn('Could not unlock the series — unlock it in Students, then approve again');
  } else if (sid && !st) warn('Student not found after creating — unlock the series in Students');
  // v139: the free gift the student chose with this order. Not unlocked → the order stays “Payment done”, so Approve can be tried again.
  // v142: an order can carry several gifts (gift_items)
  const gifts = unlocked ? S.giftsOf(o) : [], given = [];
  if (gifts.length && !st) { unlocked = false; warn('Student not found — the free gift is not unlocked'); }
  else for (const id of gifts) {
    const g = D.items.find(x => x.id === id), gs = g && g.series_id, t = g ? g.title : o.gift_title;
    if (!gs) { warn('Free gift “' + t + '” is not in the store or not linked to a series — unlock it in Students'); continue; }
    const r = await AX.api.admin('grant', { student_id: st.id, series_id: gs, on: true });
    if (r.ok) { given.push(t); ok('Free gift unlocked: ' + t); } else { unlocked = false; warn('Could not unlock the free gift “' + t + '” — tap Approve again'); }
  }
  gift = given.join(' + ');
  if (wal) {
    if (unlocked) o.status = 'paid';
    else {
      const r = await AX.api.call('cbt_admin_store', 'order_status', { code: o.code, status: 'pending' });
      warn(r.ok ? 'Order left as “Payment done” so you can try again' : 'The order is marked paid but the series is not unlocked — unlock it in Students');
    }
  } else if (unlocked) {
    const r = await AX.api.call('cbt_admin_store', 'order_status', { code: o.code, status: 'paid' });
    if (r.ok) { o.status = 'paid'; ok('Order marked paid'); } else warn('Could not mark the order paid — tap Approve again');
  } else warn('Order left as “Payment done” so you can try again');
  S.changed();
  S.doneSheet({ title: unlocked ? 'Approved' : 'Partly done', name: o.name, mobile: o.mobile, code: o.code, steps, acc,
    msg: S.stuMsg({ sid, name: o.name, title: o.item_title + (gift ? ' + ' + gift + ' (free gift)' : ''), order: o.code, mobile: o.mobile, code: acc, keep: !acc }) });
};
// v131: a book order — check the payment, mark it paid; the PDF then opens for the student in the store (My books)
async function approveBook(o, bk, D) {
  const pr = bk.book.format === 'print', ship = S.shipOf(o.code, D);
  const twin = S.paidTwin(o, D.orders);
  if (twin && !(await UI.confirm({ title: 'Already approved for this book', tone: 'danger', yes: 'Approve anyway',
    text: h`<b>${o.name}</b> already has an approved order for <b>${o.item_title}</b> (order ${twin.code} · ${fmt.inr(twin.amount)}). If it is the same payment, cancel and <b>Reject</b> this order.` }))) return;
  if (S.dupUtr(o, D.orders) && !(await UI.confirm({ title: 'This UTR is also in another order', tone: 'danger', yes: 'Approve anyway',
    text: h`UTR <b class="mono">${o.utr}</b> appears in another order too. Check the payment carefully in your bank / UPI app before you approve.` }))) return;
  if (!pr && !bk.file && !(await UI.confirm({ title: 'No PDF link on this book yet', yes: 'Approve anyway',
    text: 'The student will see “Approved · the PDF is being added” until you add the PDF link in Store → Items → Edit. Approve now?' }))) return;
  if (pr && !ship && !(await UI.confirm({ title: 'No delivery address yet', yes: 'Approve anyway',
    text: 'The student has not written a delivery address for this printed book. Ask for the full address and PIN code in the message. Approve now?' }))) return;
  if (AX.walletAsk && !(await AX.walletAsk(o))) return;
  const steps = [];
  const r = await AX.api.call('cbt_admin_store', 'order_status', { code: o.code, status: 'paid' });
  if (r.ok) { o.status = 'paid'; steps.push({ t: 'Order marked paid', tone: 'ok' }); steps.push({ t: pr ? (ship ? 'Post the book to the address in the message' : 'Ask the student for the delivery address') : bk.file ? 'The PDF now opens in the store → Books → My books' : 'Add the PDF link in Store → Items → Edit', tone: pr || bk.file ? 'ok' : 'bad' }); }
  else steps.push({ t: 'Could not mark the order paid — tap Approve again', tone: 'bad' });
  S.changed();
  S.doneSheet({ title: r.ok ? 'Approved' : 'Not done', name: o.name, mobile: o.mobile, code: o.code, steps, msg: S.bookMsg(o, bk, ship) });
}
// result sheet: steps, the new code (shown once), message + WhatsApp / Telegram / Copy
S.doneSheet = ({ title, name, mobile, code, steps, acc, msg, sub, onClose }) => {
  const L = S.links(mobile, msg), bad = (steps || []).some(s => s.tone === 'bad');
  UI.modal({ title, sub: sub || [name, fmt.mobile(m10(mobile)), code].filter(Boolean).join(' · '), sticky: true, size: 'oc-dm', onClose,
    icon: h`<span class="oc-done ${bad ? 'bad' : ''}">${icon(bad ? 'alert' : 'check', 16)}</span>`,
    body: h`${steps && steps.length ? h`<ul class="oc-steps">${join(steps, s => h`<li class="${s.tone}">${icon(s.tone === 'bad' ? 'alert' : 'check', 15)}<span>${s.t}</span></li>`)}</ul>` : ''}
      ${acc ? h`<div class="code-big mt16">${acc.slice(0, 4)}-${acc.slice(4)}</div><p class="xs mut mt8" style="text-align:center">Send this code now — for safety it is stored scrambled and cannot be shown again.</p>` : ''}
      <div class="lbl mt16" style="margin-bottom:6px">Message for the student</div>
      <div class="well oc-msg">${S.msgHtml(msg)}</div>
      <p class="xs faint mt8">Telegram cannot fill in the message, so it is copied first (with Telegram's bold, no stars) — paste it in the chat that opens.</p>`,
    foot: h`<button class="btn" data-act="copy">${icon('copy', 16)} Copy</button><a class="btn soft" href="${L.wa}" target="_blank" rel="noopener">${icon('whatsapp', 16)} WhatsApp</a><a class="btn soft" href="${L.tg}" target="_blank" rel="noopener" data-act="tg">${icon('telegram', 16)} Telegram</a><span class="sp"></span><button class="btn pri" data-close>Done</button>`,
    onOpen(el) { AX.act(el, { copy() { AX.u.copy(msg).then(x => UI.toast(x ? 'Message copied' : 'Copy failed', x ? {} : { tone: 'bad' })); }, tg() { AX.u.copy(AX.u.tgText(msg)).then(x => UI.toast(x ? 'Message copied — paste it in Telegram' : 'Copy failed', x ? {} : { tone: 'bad' })); } }); }
  });
};
S.setStatus = async (code, status, opt = {}) => {
  const D = S.cur; const o = D && D.orders.find(x => x.code === code); const before = o ? o.status : 'pending';
  const r = await AX.api.call('cbt_admin_store', 'order_status', { code, status });
  if (!r.ok) { UI.err(r); return false; }
  if (o) o.status = status;
  if (opt.close) { const c = await S.closeSeries(opt.close); if (c) UI.toast((opt.msg || 'Saved') + ' · series closed'); return true; }
  S.changed();
  UI.toast(opt.msg || 'Saved', opt.undo === false ? {} : { action: { label: 'Undo', fn: () => S.setStatus(code, before, { msg: 'Change undone', undo: false }) } });
  return true;
};

/* ---------- access requests (pending students) ---------- */
S.approveReq = async (id) => {
  if (!AX.can('students', 'manage')) return UI.toast('Approving needs full access to Students.', { tone: 'warn' });
  const r = await AX.api.admin('student_approve', { id });
  if (!r.ok) return UI.toast('Could not approve. ' + AX.errText(r), { tone: 'bad' });
  S.changed();
  S.doneSheet({ title: 'Approved', name: r.name, mobile: r.mobile, steps: [{ t: 'Access request approved', tone: 'ok' }, { t: 'Access code made', tone: 'ok' }], acc: r.code,
    msg: S.stuMsg({ name: r.name, mobile: r.mobile, code: r.code }), sub: (r.name || '') + ' · ' + fmt.mobile(r.mobile || '') + ' · give the paid series from an order or the student’s page' });
};
S.rejectReq = async (s) => {
  if (AX.rejectRequest) return AX.rejectRequest([s.id]);   // Students: Reject stops the number from asking again (v44)
  if (!(await UI.confirm({ title: 'Reject ' + (s.name || 'this request') + '?', text: 'The request is removed. They can ask again from the website.', yes: 'Reject request', tone: 'danger' }))) return;
  const r = await AX.api.admin('student_delete', { id: s.id });
  if (!r.ok) return UI.err(r);
  UI.toast('Request removed'); S.changed();
};

/* ---------- correct an order's amount (v44): e.g. ₹399 in the order, ₹250 really paid ---------- */
S.editAmount = async (code) => {
  if (!AX.can('store', 'manage')) return UI.toast('Needs full access to Store & orders.', { tone: 'warn' });
  const D = S.cur && S.cur.orders.some(x => x.code === code) ? S.cur : await S.load(false);
  const o = D && D.ok && D.orders.find(x => x.code === code);
  if (!o) return UI.toast('Order ' + code + ' was not found.', { tone: 'warn' });
  UI.modal({ title: 'Correct the amount', sub: (o.item_title || 'Order') + ' · ' + o.code + ' · ' + (o.name || ''), size: 'narrow',
    body: h`<form id="oa" class="col gap16">${AX.f.input({ name: 'amount', label: 'Amount really paid (₹)', type: 'tel', inputmode: 'numeric', value: o.amount, max: 8 })}
      ${AX.f.input({ name: 'note', label: 'Note (optional)', value: o.amount_note || '', placeholder: 'e.g. paid ₹250 on UPI, discount', max: 200 })}
      <p class="xs mut">${o.amount_was != null ? 'First amount: ' + fmt.inr(o.amount_was) + '. ' : ''}Totals in Payments, Students and Promotions use the new amount at once. The first amount is kept and shown crossed out.</p></form>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="go" data-busy="Saving…">${icon('check', 16)} Save amount</button>`,
    onOpen(el, close) { AX.act(el, { async go(b) {
      const f = el.querySelector('#oa'); AX.f.clearErrors(f);
      const d = AX.f.read(f), amt = String(d.amount || '').replace(/\D/g, '');
      if (!amt || Number(amt) > 1000000) return AX.f.error(f, 'amount', 'Enter the amount in rupees (0 to 10,00,000).');
      await UI.busy(b, async () => {
        const r = await AX.api.call('cbt_admin_edit', 'order_edit', { code: o.code, amount: Number(amt), note: String(d.note || '').trim() });
        if (!r.ok) return r.error === 'amount' ? AX.f.error(f, 'amount', 'Enter a valid amount.') : UI.err(r, 'supabase_v44_edit_details.sql');
        close(); UI.toast('Amount saved · ' + fmt.inr(Number(amt))); S.changed();
      });
    } }); } });
};
AX.editOrderAmount = code => S.editAmount(code);

/* ---------- delete an order for good (v44), whatever its status ---------- */
S.deleteOrder = async (code) => {
  if (!AX.can('store', 'manage')) return UI.toast('Needs full access to Store & orders.', { tone: 'warn' });
  const o = S.cur && S.cur.orders.find(x => x.code === code); if (!o) return;
  const paid = o.status === 'paid', full = (o.name || 'Student') + ' · ' + (o.item_title || '') + ' · ' + fmt.inr(o.amount) + '. The order is removed for good.' + (paid ? ' Its payment stops counting in Payments and totals.' : '');
  const a = await S.askClose(paid || +o.wallet_used > 0 ? o : Object.assign({}, o, { item_id: null, gift_item: null, gift_items: null }), S.cur, { title: 'Delete order ' + o.code + '?', tone: 'danger', yes: 'Delete order', short: 'The order is removed for good.', back: o.status !== 'rejected',
    text: full + (paid && !S.canApprove() ? ' The series stays unlocked: it can be removed on the student’s page.' : '') });
  if (!a) return;
  const r = await AX.api.call('cbt_admin_edit', 'order_delete', { code: o.code });
  if (!r.ok) return UI.err(r.error === 'action' ? { ok: false, error: 'missing' } : r, 'supabase_v44_edit_details.sql');
  S.cur.orders = S.cur.orders.filter(x => x.code !== o.code);
  if (await S.closeSeries(a.close)) UI.toast('Order ' + o.code + ' deleted' + (a.close ? ' · series closed' : ''));
  S.changed();
};
AX.deleteOrder = code => S.deleteOrder(code);

/* ---------- note ---------- */
S.note = async (code) => {
  const o = S.cur && S.cur.orders.find(x => x.code === code); if (!o) return;
  const v = await UI.prompt({ title: 'Note · ' + o.name, label: 'Only your team sees this', value: o.note || '', multiline: true, required: false, yes: 'Save note', hint: 'e.g. “Will pay after 6 pm”, “Wants the schedule first”. Max 500 letters.' });
  if (v == null) return;
  const r = await AX.api.rpc('cbt_admin_store_order', { p_code: code, p_action: 'note', p_data: { note: v.slice(0, 500) } });
  if (!r.ok) return r.error === 'missing' ? UI.toast('Run supabase_v28_store_followup.sql once in Supabase first', { tone: 'warn' }) : UI.err(r);
  o.note = r.note != null ? r.note : v; UI.toast(v ? 'Note saved' : 'Note removed'); AX.emit('orders:changed', { soft: true });
};
S.openStudent = (mobile) => { if (AX.openStudent) AX.openStudent(m10(mobile)); else AX.go('students', { q: m10(mobile) }); };

/* ---------- order card ---------- */
let OLANG = {};
// desktop table (phones see it as cards): one row per order, tap a row for the full order
// v132: a free enrolment (the student tapped “Enrol free”): a paid order of ₹0, never counted as money
const isFreeEnrol = o => o.payer === 'Free enrolment' && !(+o.amount > 0);
const amtTxt = o => isFreeEnrol(o) ? UI.pill('Free', 'ok') : fmt.inr(o.amount);
const payMethod = o => isFreeEnrol(o) ? 'Free enrolment' : !(o.payer || o.utr || S.seg(o) === 'done') ? '—' : +o.wallet_used > 0 && +o.wallet_used >= +o.amount ? 'Wallet' : (o.utr ? 'UPI' : 'Manual') + (+o.wallet_used > 0 ? ' + wallet' : '') + (+o.coupon_off > 0 ? ' · coupon' : '');
function accessOf(o, D) {
  if (!D.students) return '';
  const st = D.students.find(s => m10(s.mobile) === m10(o.mobile)), it = D.items.find(x => x.id === o.item_id);
  if (!st) return UI.pill('No account', ''); if (!it || !it.series_id) return UI.pill('Not linked', 'warn');
  return (st.access || []).includes(it.series_id) ? UI.pill('Unlocked', 'ok') : UI.pill('Locked', '');
}
function orderTable(L, D) {
  const sh = (k, l, cls) => h`<th class="${cls || ''}"><button type="button" class="oc-th" data-act="osort" data-k="${k}">${l}${V.sort.startsWith(k) ? icon(V.sort.endsWith('-r') ? 'chevU' : 'chevD', 13) : ''}</button></th>`;
  return h`<div class="tbl-wrap"><table class="tbl oc-tbl"><thead><tr><th>Order ID</th><th>Student</th><th>Product</th>${sh('date', 'Order date')}${sh('amount', 'Amount', 'r')}<th>Method</th><th>Payment</th>${D.students ? h`<th>Access</th>` : ''}</tr></thead>
    <tbody>${join(L, o => { const P = SEG_PILL[S.seg(o)]; return h`<tr class="click" data-act="open" data-code="${o.code}"><td class="mono">${o.code}</td><td><b>${o.name || 'Student'}</b><div class="xs mut mono">${fmt.mobile(m10(o.mobile))}</div></td>
      <td>${o.item_title || '—'}${o.gift_item ? h`<div class="xs" style="color:var(--ok)">+ ${o.gift_title} (free gift)</div>` : ''}</td><td>${fmt.dt(o.created_at)}</td><td class="r num">${amtTxt(o)}${+o.coupon_off > 0 ? h`<div class="xs mut">−${fmt.inr(o.coupon_off)} coupon</div>` : ''}</td><td>${payMethod(o)}</td><td>${UI.pill(P[0], P[1])}</td>${D.students ? h`<td>${accessOf(o, D)}</td>` : ''}</tr>`; })}</tbody></table></div>`;
}
function orderCard(o, D, full) {
  const sg = S.seg(o), P = SEG_PILL[sg], man = AX.can('store', 'manage'), apv = S.canApprove();
  const dup = S.dupUtr(o, D.orders), twin = sg !== 'done' && S.paidTwin(o, D.orders), msg = S.ordMsg(o);
  const it = D.items.find(x => x.id === o.item_id), bk = S.bookOf(o.item_id, D), ship = bk && S.shipOf(o.code, D);
  const acts = !man ? '' : sg === 'verify' ? h`<button class="btn sm oc-b bad" data-act="reject" data-code="${o.code}">${icon('x', 15)} Reject</button><button class="btn sm pri oc-b main" data-act="approve" data-code="${o.code}" data-busy="Approving…" ${apv || bk ? '' : raw('disabled title="Needs full access to Students"')}>${icon(bk ? 'check' : 'unlock', 15)} ${bk ? 'Approve' : 'Approve & unlock'}</button>`
    : sg === 'unpaid' ? h`<button class="btn sm oc-b bad" data-act="remove" data-code="${o.code}">${icon('trash', 15)} Remove</button><button class="btn sm oc-b main" data-act="anyway" data-code="${o.code}" data-busy="Approving…" title="Use only if the payment reached you another way" ${apv ? '' : raw('disabled')}>${icon('unlock', 15)} Approve anyway</button>`
    : sg === 'done' ? h`<button class="btn sm oc-b" data-act="undo" data-code="${o.code}">${icon('undo', 15)} Undo</button><button class="btn sm oc-b" data-act="login" data-code="${o.code}">${icon('copy', 15)} Login message</button><button class="btn sm oc-b main" data-act="student" data-m="${o.mobile}">${icon('user', 15)} Student</button>`
    : h`<button class="btn sm oc-b" data-act="undo" data-code="${o.code}">${icon('undo', 15)} Undo</button>`;
  return h`<article class="card oc s-${sg}" data-code="${o.code}">
    <header class="row top">${UI.avatar(o.name, o.mobile || o.code)}<div class="grow"><button class="oc-name ell" data-act="open" data-code="${o.code}">${o.name || 'Student'}</button><div class="xs mut ell">${fmt.mobile(m10(o.mobile))} · ${fmt.ago(o.created_at)}</div></div>${UI.pill(P[0], P[1], true)}</header>
    <div class="oc-item"><div class="grow"><div class="oc-ih"><span class="xs mut">${bk ? h`${icon('book', 13)} Book · ${bk.book.format === 'print' ? 'Printed' : 'PDF'}${bk.book.format !== 'print' && !bk.file ? h` · <span style="color:var(--warn)">no PDF link</span>` : ''}` : h`${icon('book', 13)} Series${it && !it.series_id ? h` · <span style="color:var(--warn)">not linked</span>` : ''}`}</span><span class="oc-code mono">${o.code}</span></div><b class="oc-t">${o.item_title || '—'}</b>${o.prebook ? h` <span class="pill gold" title="Paid before the series launched (Pre-booking on) — approve & unlock when it launches">${icon('calendar', 12)} Pre-booking</span>` : ''}${(o.lang || OLANG[o.code]) ? h` <span class="pill ${(o.lang || OLANG[o.code]) === 'hi' ? 'vio' : ''}" title="Medium chosen at Buy — set for the student when you unlock">${icon('globe', 12)} ${(o.lang || OLANG[o.code]) === 'hi' ? 'हिंदी medium' : 'English medium'}</span>` : ''}</div><div class="oc-pr"><div class="oc-amt">${amtTxt(o)}${o.amount_was != null ? h`<div class="xs mut" style="font-weight:600;text-decoration:line-through" title="${o.amount_note || 'Amount corrected'}">${fmt.inr(o.amount_was)}</div>` : ''}</div>${man ? h`<div class="oc-ab"><button class="btn xs oc-mini" data-act="amt" data-code="${o.code}" title="Correct the amount">${icon('edit', 13)} Amount</button><button class="btn xs oc-mini" data-act="wallet" data-code="${o.code}" title="Student paid more: keep the extra in their wallet">${icon('wallet', 13)} To wallet</button></div>` : ''}</div></div>
    ${o.gift_item ? h`<div class="callout ok sm">${icon('gift', 16)}<div>Free gift: <b>${o.gift_title}</b><div class="xs mut">${sg === 'done' ? 'Chosen with this order.' : o.paid_at ? 'Unlocked together with the series when you approve.' : 'Opens only if the student pays while the offer is running.'}</div></div></div>` : ''}
    ${bk && bk.book.format === 'print' ? (ship ? h`<div class="callout info sm">${icon('home', 16)}<div><b>Deliver to</b> · ${S.shipTxt(ship)}</div></div>` : h`<div class="callout warn sm">${icon('home', 16)}<div>Printed book — no delivery address yet. Ask the student for it.</div></div>`) : ''}
    ${o.payer || o.utr ? h`<div class="oc-pay"><div><div class="k">Paid from</div><div class="v">${o.payer || '—'}</div></div><div><div class="k">UTR</div><div class="v row gap4"><span class="mono ell">${o.utr || '—'}</span>${o.utr ? UI.copyBtn(o.utr) : ''}</div></div></div>` : ''}
    ${o.paid_at || full ? h`<div class="xs mut row wrap gap6">${o.paid_at ? h`<span>Details sent ${fmt.ago(o.paid_at)}</span>` : ''}${full ? h`<span>${o.paid_at ? '· ' : ''}Ordered ${fmt.dt(o.created_at)}</span>` : ''}</div>` : ''}
    ${(+o.coupon_off || +o.wallet_used) ? h`<div class="callout ${+o.wallet_used ? 'gold' : 'info'} sm">${icon(+o.wallet_used ? 'wallet' : 'tag', 16)}<div>Price ${fmt.inr(o.list_price || (+o.amount + (+o.coupon_off || 0) + (+o.wallet_used || 0)))}${+o.coupon_off ? h` · coupon <b class="mono">${o.coupon_code}</b> −${fmt.inr(o.coupon_off)}` : ''}${+o.wallet_used ? h` · <b>wallet −${fmt.inr(o.wallet_used)}</b>` : ''} · UPI ${fmt.inr(o.amount)}${+o.wallet_used ? h`<div class="xs mut">Wallet money comes from Refer &amp; earn. Approve only if the student is the owner of ${fmt.mobile(m10(o.mobile))} (e.g. they message you from that number).</div>` : ''}</div></div>` : ''}
    ${dup ? h`<div class="callout bad sm">${icon('alert', 16)}<div>This UTR is also in another order — check carefully: ${join(S.dupOrders(o, D.orders), x => h`<a href="#" data-act="open" data-code="${x.code}" class="mono">${x.code}</a> <span class="xs">(${x.name || 'student'} · ${fmt.inr(x.amount)} · ${SEG_PILL[S.seg(x)] ? SEG_PILL[S.seg(x)][0] : ''})</span> `)}</div></div>` : ''}
    ${(() => { const t = sg !== 'done' && S.offerTwin(o, D.orders); return t ? h`<div class="callout warn sm">${icon('tag', 16)}<div>This order is at the full price. The same student also has order <b class="mono">${t.code}</b> at <b>${fmt.inr(t.amount)}</b>${+t.coupon_off ? h` with coupon <b class="mono">${t.coupon_code}</b>` : ''}${+t.wallet_used ? h` · wallet ${fmt.inr(t.wallet_used)}` : ''}. If they paid ${fmt.inr(t.amount)}, tap <b>Amount</b> and set ${fmt.inr(t.amount)}, or approve that order instead.</div></div>` : ''; })()}
    ${twin ? h`<div class="callout warn sm">${icon('info', 16)}<div>Already approved for this series in order <b class="mono">${twin.code}</b>. Approving again counts the money twice.</div></div>` : ''}
    ${o.contact_n || o.note ? h`<div class="oc-fol">${o.contact_n ? h`<div class="row gap6">${icon('phone', 14)}<span>Contacted ${o.contact_n}× · last ${fmt.ago(o.contacted_at)}</span></div>` : ''}${o.note ? h`<div class="row top gap6">${icon('edit', 14)}<span class="oc-note">${o.note}</span></div>` : ''}</div>` : ''}
    <footer class="oc-f"><div class="oc-con">${S.contactBar(o.mobile, msg, o.code)}${man ? h`<span class="oc-sp"></span><button class="ibtn line" data-act="note" data-code="${o.code}" title="Note" aria-label="Note">${icon('edit', 17)}</button><button class="ibtn line oc-del" data-act="odel" data-code="${o.code}" title="Delete this order" aria-label="Delete this order" style="color:var(--bad)">${icon('trash', 17)}</button>` : ''}</div><div class="oc-act">${acts}</div></footer>
  </article>`;
}
function reqCard(s, D) {
  const o = D.orders.find(x => m10(x.mobile) === m10(s.mobile) && x.status !== 'rejected'), man = AX.can('students', 'manage');
  return h`<article class="card oc s-req">
    <header class="row top">${UI.avatar(s.name, s.mobile)}<div class="grow"><b class="oc-name ell">${s.name || 'Student'}</b><div class="xs mut">${fmt.mobile(m10(s.mobile))} · asked ${fmt.ago(s.created)}</div></div>${UI.pill('Access request', 'info', true)}</header>
    ${o ? h`<div class="callout info sm">${icon('cart', 16)}<div>Also has a store order: <b>${o.item_title}</b> · ${fmt.inr(o.amount)} · ${o.status === 'paid' ? 'approved' : (o.payer || o.utr) ? 'payment done' : 'not paid'} <a href="#" data-act="open" data-code="${o.code}">Open</a></div></div>` : h`<p class="sm mut">New student from the website. Approve to make their access code, then give the paid series from an order or their page.</p>`}
    <footer class="oc-f"><div class="oc-con">${S.contactBar(s.mobile, S.reqMsg(s), '')}</div><div class="oc-act">${man ? h`<button class="btn sm oc-b" data-act="rdel" data-id="${s.id}" title="Remove the request (they can ask again)">${icon('trash', 15)} Delete</button><button class="btn sm oc-b bad" data-act="rreject" data-id="${s.id}" title="Remove and stop this number from asking again">${icon('ban', 15)} Reject</button><button class="btn sm pri oc-b main" data-act="rapprove" data-id="${s.id}" data-busy="Approving…">${icon('key', 15)} Approve & get code</button>` : ''}</div></footer>
  </article>`;
}
// actions shared by the list and the order drawer
function cardActs(root, after) {
  const find = code => S.cur && S.cur.orders.find(x => x.code === code);
  AX.act(root, {
    contact: el => S.onContact(el),
    open: el => S.openOrder(el.dataset.code),
    async approve(el) {
      const o = find(el.dataset.code); if (!o) return;
      const bk = S.bookOf(o.item_id, S.cur);
      if (!(await UI.confirm({ title: 'Approve this payment?', yes: bk ? 'Approve' : 'Approve & unlock',
        text: h`<b>${o.name || 'Student'}</b> · <b>${fmt.inr(o.amount)}</b> for <b>${o.item_title || 'this series'}</b>${o.gift_item ? h` + free gift <b>${o.gift_title}</b>` : ''}${o.utr ? h` · UTR <b class="mono">${o.utr}</b>` : ''}. ${bk ? (bk.book.format === 'print' ? 'This marks the order paid; then post the printed book.' : 'This marks the order paid; the student then opens the PDF in the store → Books → My books.') : 'This creates the student if needed, makes the access code, unlocks the series and marks the order paid.'}` }))) return;
      await UI.busy(el, () => S.approve(o.code)); if (after) after();
    },
    async anyway(el) {
      const o = find(el.dataset.code); if (!o) return;
      if (!(await UI.confirm({ title: 'Approve without a payment?', text: h`Use this only if the money reached you another way (cash, bank…). <b>${o.name}</b> gets access and the order counts as paid.`, yes: 'Continue' }))) return;
      await UI.busy(el, () => S.approve(o.code)); if (after) after();
    },
    async reject(el) {
      const o = find(el.dataset.code); if (!o) return;
      const t = { title: 'Reject this payment?', tone: 'danger', yes: 'Reject', short: 'The payment is marked as not matched.', back: true,
        text: h`The payment of <b>${fmt.inr(o.amount)}</b> from <b>${o.name || 'the student'}</b> is marked as not matched. Nothing is unlocked. You can undo it from the order.` };
      const a = +o.wallet_used > 0 ? await S.askClose(o, S.cur, t) : (await UI.confirm(t)) ? { close: null } : null;
      if (!a) return;
      await S.setStatus(o.code, 'rejected', { msg: 'Order rejected', close: a.close }); if (after) after();
    },
    async remove(el) {
      const o = find(el.dataset.code); if (!o) return;
      let a = { close: null };
      if (+o.wallet_used > 0 && S.openBy(o, S.cur)) a = await S.askClose(o, S.cur, { title: 'Remove this order?', yes: 'Remove', short: 'The order leaves “Not paid yet”.', back: true });
      if (!a) return;
      await S.setStatus(o.code, 'rejected', { msg: 'Removed from “Not paid yet”', close: a.close }); if (after) after();
    },
    async undo(el) {
      const o = find(el.dataset.code); if (!o) return;
      let a = { close: null };
      if (o.status === 'paid') a = await S.askClose(o, S.cur, { title: 'Move this order back to pending?', yes: 'Undo approval', short: 'The payment stops counting. The access code does not change.',
        text: 'The payment stops counting. The access code does not change.' + (S.canApprove() ? '' : ' The series stays unlocked: it can be removed on the student’s page.') });
      if (!a) return;
      await S.setStatus(o.code, 'pending', { msg: 'Moved back to pending', undo: false, close: a.close }); if (after) after();
    },
    login(el) { const o = find(el.dataset.code); if (o) AX.u.copy(S.stuMsg({ sid: S.sidOf(o), name: o.name, title: S.titleOf(o), order: o.code, mobile: o.mobile })).then(x => UI.toast(x ? 'Login message copied — add the access code before sending' : 'Copy failed')); },
    student: el => S.openStudent(el.dataset.m),
    note: el => S.note(el.dataset.code),
    wallet: el => { const o = find(el.dataset.code); if (o && AX.walletPut) AX.walletPut({ mobile: o.mobile, order: o.code, name: o.name }); },
    amt: el => S.editAmount(el.dataset.code),
    odel: el => S.deleteOrder(el.dataset.code),
    rdel(el) { const s = (S.cur.students || []).find(x => x.id === el.dataset.id); if (!s) return; if (AX.rejectRequest) return AX.rejectRequest([s.id], 'delete'); S.rejectReq(s); },
    rapprove: el => UI.busy(el, () => S.approveReq(el.dataset.id)),
    rreject(el) { const s = (S.cur.students || []).find(x => x.id === el.dataset.id); if (s) S.rejectReq(s); }
  });
}

/* ---------- one order (drawer), from anywhere ---------- */
S.openOrder = async (code) => {
  code = String(code || '').trim().toUpperCase();
  const D = S.cur && S.cur.orders.some(x => x.code === code) ? S.cur : await S.load(false);
  if (!D.ok) return UI.err(D);
  if (!D.orders.some(x => x.code === code)) S.merge(D.orders, await S.find(code));
  if (!D.orders.some(x => x.code === code)) return UI.toast('Order ' + code + ' was not found.', { tone: 'warn' });
  let off = null;
  const paint = (api) => {
    const o = S.cur.orders.find(x => x.code === code); if (!o) return api.close();
    const sg = S.seg(o), others = S.cur.orders.filter(x => x.code !== o.code && m10(x.mobile) === m10(o.mobile));
    const st = (S.cur.students || []).find(x => m10(x.mobile) === m10(o.mobile) && m10(o.mobile).length === 10), tg = String((S.cur.settings || {}).telegram || '').trim();
    const paidSum = others.filter(x => x.status === 'paid').reduce((t, x) => t + (Number(x.amount) || 0), 0);
    api.set(h`${orderCard(o, S.cur, true)}
      <div class="section-t">Student</div>
      <div class="card"><div class="row gap10">${UI.avatar(st ? st.name : o.name, o.mobile || o.code)}<div class="grow"><b>${st ? st.name : o.name || 'Student'}</b><div class="xs mut">${fmt.mobile(m10(o.mobile))} · ${st ? 'has an account' : 'no account yet — approving makes one'}${others.length ? ' · ' + fmt.plural(others.length, 'other order') + (paidSum ? ' · ' + fmt.inr(paidSum) + ' paid before' : '') : ' · first order'}</div></div>${st ? h`<a class="btn sm" href="#/students/${st.id}" data-act="goStu">${icon('user', 15)} Open profile</a>` : ''}</div></div>
      ${sg === 'verify' ? h`<div class="section-t">Check before you approve</div><div class="card"><ul class="oc-steps">
        <li>${icon('check', 15)}<span>Amount in your bank / UPI app is <b>${fmt.inr(o.amount)}</b>${+o.coupon_off || +o.wallet_used ? ' (after the coupon / wallet shown above)' : ''}.</span></li>
        <li>${icon('check', 15)}<span>The paid-from name is <b>${o.payer || '—'}</b> and the UTR is <b class="mono">${o.utr || '—'}</b>.</span></li>
        <li class="${S.dupUtr(o, S.cur.orders) ? 'bad' : ''}">${icon(S.dupUtr(o, S.cur.orders) ? 'alert' : 'check', 15)}<span>${S.dupUtr(o, S.cur.orders) ? 'This UTR is also on another order — see the red box above.' : 'This UTR is not on any other order.'}</span></li>
        <li>${icon('image', 15)}<span>The payment screenshot arrives on Telegram${tg ? h` (<b>${tg}</b>)` : ''} — match it by the order code <b class="mono">${o.code}</b>. It is not stored here.</span></li></ul></div>` : ''}
      <div class="section-t">Timeline</div>
      <div class="card"><div class="timeline">
        <div class="tl-i mut"><b>Order created</b><div class="xs mut">${fmt.dt(o.created_at)}${o.coupon_code ? ' · coupon ' + o.coupon_code : ''}</div></div>
        ${o.paid_at ? h`<div class="tl-i gold"><b>Student sent payment details</b><div class="xs mut">${fmt.dt(o.paid_at)}${o.payer ? ' · from ' + o.payer : ''}${o.utr ? ' · UTR ' + o.utr : ''}</div></div>` : ''}
        ${o.contact_n ? h`<div class="tl-i"><b>Contacted ${o.contact_n}×</b><div class="xs mut">last ${fmt.dt(o.contacted_at)}</div></div>` : ''}
        ${o.amount_was != null ? h`<div class="tl-i"><b>Amount corrected</b><div class="xs mut">${fmt.inr(o.amount_was)} → ${fmt.inr(o.amount)}${o.amount_note ? ' · ' + o.amount_note : ''}</div></div>` : ''}
        ${sg === 'done' ? h`<div class="tl-i"><b>Approved & unlocked</b><div class="xs mut">The server does not record who approved it or when.</div></div>` : sg === 'rej' ? h`<div class="tl-i bad"><b>Rejected</b><div class="xs mut">The server does not record who rejected it or when.</div></div>` : h`<div class="tl-i mut"><b class="mut">Waiting for you</b></div>`}
      </div></div>
      ${others.length ? h`<div class="section-t">Other orders from this number</div><div class="card pad0 list">${join(others, x => h`<a class="li click" href="#" data-act="open" data-code="${x.code}" style="color:var(--tx);text-decoration:none"><div class="grow"><div class="t ell">${x.item_title}</div><div class="s">${x.code} · ${fmt.ago(x.created_at)}</div></div><b class="num">${fmt.inr(x.amount)}</b>${UI.pill(SEG_PILL[S.seg(x)][0], SEG_PILL[S.seg(x)][1])}</a>`)}</div>` : ''}`);
  };
  const o0 = D.orders.find(x => x.code === code);
  UI.drawer({ title: 'Order ' + code, sub: (o0.item_title || '') + ' · ' + fmt.inr(o0.amount), body: '',
    onClose() { if (off) off(); },
    onOpen(el, close, api) {
      paint(api);
      cardActs(api.body, null);
      AX.act(api.body, { goStu: () => close() });
      api.body.addEventListener('click', e => { const a = e.target.closest('[data-act=open]'); if (a && a.dataset.code !== code) close(); }, true);
      off = AX.on('orders:changed', async (x) => { if (!el.isConnected) return off(); if (!(x && x.soft)) await S.load(false); if (el.isConnected) paint(api); });
    } });
};
AX.openOrder = S.openOrder;

/* ---------- page ---------- */
const V = { seg: 'verify', q: '', d: 'all', day: null, limit: 40, view: AX.ls.get('oc_view', 'table'), sort: 'date' };
const fromTo = () => {
  if (V.d === 'day' && V.day) return [V.day, V.day + DAY];
  if (V.d === 'all') return [0, Infinity];
  return [Date.now() - Number(V.d) * DAY, Infinity];
};
const D_LABEL = { all: 'All time', 1: 'Last 24 h', 7: 'Last 7 days', 30: 'Last 30 days' };
function counts(D) {
  const c = { all: D.orders.length, req: S.requests(D).length, verify: 0, unpaid: 0, done: 0, rej: 0 };
  D.orders.forEach(o => c[S.seg(o)]++);
  return c;
}
function listOf(D) {
  const q = V.q.trim().toLowerCase(), [a, b] = fromTo();
  let L = D.orders.filter(o => V.seg === 'all' || S.seg(o) === V.seg);
  L = L.filter(o => { const t = ms(o.created_at); return t >= a && t < b; });
  if (q) L = L.filter(o => [o.code, o.mobile, o.name, o.payer, o.utr, o.item_title, o.gift_title, o.coupon_code, o.note].join(' ').toLowerCase().includes(q));
  const key = o => V.seg === 'verify' ? ms(o.paid_at || o.created_at) : ms(o.created_at);
  if (V.sort.startsWith('amount')) { const r = V.sort.endsWith('-r') ? -1 : 1; return L.sort((x, y) => r * ((Number(y.amount) || 0) - (Number(x.amount) || 0))); }
  return L.sort((x, y) => (V.sort === 'date-r' ? -1 : 1) * (key(y) - key(x)));
}
const HINT = {
  verify: h`Match the <b>amount</b>, <b>paid-from name</b> and <b>UTR</b> with your bank / UPI app and the screenshot on Telegram, then tap <b>Approve & unlock</b> — it creates the student, makes the access code, unlocks the series and marks the order paid.`,
  unpaid: h`These students chose a series but did not pay. Call or message them to help — the message is written for you, and every contact is counted.`,
  req: h`New students who tapped “Request access” on the website. <b>Approve & get code</b> makes their access code; give the paid series from their order or the student’s page.`
};

AX.mod({
  id: 'orders', title: 'Orders', short: 'Orders', icon: 'cart', group: 'Sales & billing', order: 10, perm: 'store',
  sub: 'Verify payments, unlock series and follow up with students who did not pay.',
  async render(ctx) {
    const sg = SEGS.find(s => s.id === ctx.parts[0]); if (sg) V.seg = sg.id;
    if (ctx.q.q != null) V.q = ctx.q.q;
    V.limit = 40;
    ctx.head({ title: 'Orders', sub: 'Everyone who tapped Buy now on the store. Verify payments, unlock series and follow up with students who did not pay.', tabs: AX.money ? AX.money.tabs() : [], tab: 'orders', crumbTab: false,
      actions: h`<a class="btn ghost" href="store.html" target="_blank" rel="noopener">${icon('external', 16)} Store</a><button class="btn" data-act="csv">${icon('download', 16)} CSV</button><button class="btn" data-act="refresh">${icon('refresh', 16)} Refresh</button>` });
    const ph = document.getElementById('ax-ph');
    if (ph) AX.act(ph, { refresh: b => UI.busy(b, async () => { AX.cache.drop('allorders'); await S.load(true); if (ctx.alive()) { paint(); full(); } }), csv: () => csv() });
    const [D0, ML] = await Promise.all([S.load(true), AX.api.call('cbt_admin_lang', 'orders')]);
    if (ML && ML.ok) OLANG = ML.items || {};   // v41: medium chosen at Buy (English / हिंदी)
    if (!ctx.alive()) return;
    if (!D0.ok) { AX.set(ctx.el, UI.errorBox(D0, 'supabase_v13_store.sql')); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
    AX.set(ctx.el, h`<div id="oc-k"></div><div class="oc-segs mt16" id="oc-s" role="tablist" aria-label="Order status"></div>
      <div class="oc-tools"><label class="inp-wrap search grow">${icon('search', 17)}<input class="inp" id="oc-q" type="search" placeholder="Search name, mobile, order code, UTR, coupon…" value="${V.q}" autocomplete="off" aria-label="Search orders"></label>
        <div class="seg oc-view" role="radiogroup" aria-label="View"><button type="button" data-act="view" data-v="table" class="${V.view === 'table' ? 'on' : ''}" aria-label="Table">${icon('list', 16)}</button><button type="button" data-act="view" data-v="cards" class="${V.view === 'cards' ? 'on' : ''}" aria-label="Cards">${icon('grid', 16)}</button></div>
        <button class="btn" data-act="when" id="oc-when">${icon('calendar', 16)} <span>${V.d === 'day' && V.day ? fmt.day(V.day) : D_LABEL[V.d]}</span>${icon('chevD', 15)}</button></div>
      <div id="oc-sum"></div><div id="oc-h"></div><div id="oc-l"></div>`);
    const $ = id => ctx.el.querySelector('#' + id);
    // payments added by hand (Payments page) belong to the collected money too; null = not read yet, or no access to Payments
    let MAN = null, WC = new Map(); const wcOf = o => S.seg(o) === 'done' && WC.get(o.code) || 0, amtOf = o => (Number(o.amount) || 0) + wcOf(o), manRow = x => ({ at: x.at, v: x.amount, a: x.amount, k: 'Added by hand', nt: true, n: x.name, s: x.what, p: ['Added by you', 'gold'] });
    const manual = async () => { if (!AX.can('payments') || !AX.money) return; const P = await AX.data.payments().catch(() => null); if (!P || !P.ok || !ctx.alive()) return; const R = AX.money.build(P, (S.cur && S.cur.students) || []).rows(); MAN = R.filter(x => x.k === 'man' && x.amount); WC = new Map(R.filter(x => x.wallet).map(x => [x.code, x.wallet])); paint(); };
    const paint = () => {
      const D = S.cur, c = counts(D), now = Date.now(), t0 = new Date().setHours(0, 0, 0, 0);
      const ver = D.orders.filter(o => S.seg(o) === 'verify'), paidT = D.orders.filter(o => S.seg(o) === 'done' && ms(o.paid_at || o.created_at) >= t0);
      const manSum = from => (MAN || []).reduce((s, x) => s + (x.at >= from ? x.amount : 0), 0);
      const paid7 = D.orders.filter(o => S.seg(o) === 'done' && ms(o.created_at) >= now - 7 * DAY);
      const kp = (seg, label, value, foot, tone, ic, hero) => h`<button ${seg === 'req' ? '' : raw('data-sheet="or-' + seg + '"')} class="kpi glass ${tone} ${hero ? 'hero' : ''} ${V.seg === seg ? 'on' : ''}" data-act="seg" data-seg="${seg}"><div class="k-l">${icon(ic, 16)}<span>${label}</span></div><div class="k-v">${value}</div><div class="k-f"><span>${foot}</span></div></button>`;
      // a tap on a tile or a number opens its full-screen page: chart, any dates, every order with its time
      const sh = (key, title, seg, money, range) => { AX.sheets[key] = () => ({ title, foot: 'Open this list', go: () => { V.d = 'all'; V.day = null; syncWhen(); setSeg(seg === 'pend' ? 'verify' : seg); $('oc-s').scrollIntoView({ block: 'nearest' }); },
        body: UI.chart.pro({ id: key, money, list: true, range, height: 230, rows: S.cur.orders.filter(o => { const s = S.seg(o); return seg === 'all' || s === seg || (seg === 'pend' && (s === 'verify' || s === 'unpaid')); }).map(o => S.row(o, money ? null : 1, wcOf(o))).concat(key === 'or-done' ? (MAN || []).map(manRow) : []) }) }); };
      sh('or-verify', 'Waiting to verify', 'verify', true, 'a'); sh('or-unpaid', 'Not paid yet', 'unpaid', false); sh('or-done', MAN ? 'Total collected' : 'Collected in the store', 'done', true); sh('or-all', 'All orders', 'all', false); sh('or-paid', 'Paid orders', 'done', false); sh('or-pend', 'Pending orders', 'pend', false); sh('or-rej', 'Rejected', 'rej', false);
      AX.set($('oc-k'), h`<div class="kpis oc-kpis">
        ${kp('verify', 'Waiting to verify', fmt.inr(ver.reduce((s, o) => s + (Number(o.amount) || 0), 0)), fmt.plural(ver.length, 'payment') + (ver.length ? ' · tap to check' : ' · all checked'), '', 'wallet', ver.length > 0)}
        ${kp('req', 'Access requests', c.req, D.students ? 'new students waiting' : 'needs Students access', 'gold', 'userPlus')}
        ${kp('unpaid', 'Not paid yet', c.unpaid, 'follow up · counselling', 'info', 'clock')}
        ${kp('done', 'Collected today', fmt.inr(paidT.reduce((s, o) => s + amtOf(o), 0) + manSum(t0)), fmt.inr(paid7.reduce((s, o) => s + amtOf(o), 0) + manSum(now - 7 * DAY)) + ' in 7 days', 'vio', 'rupee')}</div>`);
      AX.set($('oc-s'), join(SEGS, s => h`<button class="chip ${V.seg === s.id ? 'on' : ''} ${(s.id === 'verify' || s.id === 'req') && c[s.id] ? 'alert' : ''}" data-act="seg" data-seg="${s.id}" role="tab" aria-selected="${V.seg === s.id ? 'true' : 'false'}">${icon(s.icon, 15)}${s.t}<em>${c[s.id]}</em></button>`));
      $('oc-when').classList.toggle('hide', V.seg === 'req');
      { const [a, b] = fromTo(), R = D.orders.filter(o => { const t = ms(o.created_at); return t >= a && t < b; }), n = sg => R.filter(o => S.seg(o) === sg).length;
        const gross = R.filter(o => S.seg(o) === 'done').reduce((s, o) => s + amtOf(o), 0);
        AX.set($('oc-sum'), V.seg === 'req' ? '' : h`<div class="oc-sum" aria-label="Orders in this period"><span class="xs mut oc-sl">${V.d === 'day' && V.day ? fmt.day(V.day) : D_LABEL[V.d]}${D.orders.length >= 300 && !D.full ? ' · latest 300 orders + waiting payments' : ''}</span>
          ${join([['Total Orders', fmt.num(R.length), '', 'or-all'], ['Paid', fmt.num(n('done')), 'ok', 'or-paid'], ['Pending', fmt.num(n('verify') + n('unpaid')), 'warn', 'or-pend'], ['Failed', fmt.num(n('rej')), 'bad', 'or-rej'], ['Gross Revenue', fmt.inr(gross), '', 'or-done']], ([l, v, tn, k]) => h`<div data-sheet="${k}" role="button" tabindex="0"><b class="num ${tn}">${v}</b><span>${l}</span></div>`)}
          <div class="oc-na" data-tip="Refunds are not set up in this panel; nothing is counted here."><b class="num">—</b><span>Refunded</span></div></div>`); }
      AX.set($('oc-h'), HINT[V.seg] ? h`<div class="callout info sm oc-hint">${icon('info', 16)}<div>${HINT[V.seg]}</div></div>` : '');
      drawList();
    };
    const drawList = () => {
      const D = S.cur, el = $('oc-l');
      if (V.seg === 'req') {
        if (!D.students) return AX.set(el, h`<div class="card">${UI.empty({ tone: 'lock', icon: 'lock', title: 'Access requests need Students access', text: D.stErr && D.stErr.error !== 'forbidden' ? AX.errText(D.stErr) : 'Ask the owner to give you access to Students to see and approve new students.' })}</div>`);
        const q = V.q.trim().toLowerCase();
        const L = S.requests(D).filter(s => !q || (s.name + ' ' + s.mobile).toLowerCase().includes(q));
        return AX.set(el, L.length ? h`<div class="oc-grid">${join(L, s => reqCard(s, D))}</div>` : h`<div class="card">${UI.empty({ icon: 'userPlus', title: q ? 'No request matches your search' : 'No new access requests', text: q ? 'Try a name or mobile number.' : 'New students who tap “Request access” on the website show up here.' })}</div>`);
      }
      const L = listOf(D), more = L.length > V.limit;
      const empty = V.q ? ['search', 'No order matches your search', 'Try a name, mobile, order code or UTR.'] : V.seg === 'verify' ? ['checkCircle', 'No payments waiting', 'When a student sends their UTR it shows up here for you to check.'] : V.seg === 'unpaid' ? ['checkCircle', 'Nobody is waiting', 'Everyone who ordered has paid.'] : ['inbox', 'No orders here', V.d !== 'all' ? 'Try a longer period.' : 'Orders from the store show up here.'];
      AX.set(el, L.length ? h`<div class="xs mut" style="margin:0 2px 10px">${fmt.plural(L.length, 'order')}${V.d !== 'all' ? ' · ' + (V.d === 'day' ? fmt.day(V.day) : D_LABEL[V.d]) : ''} · ${fmt.inr(L.reduce((s, o) => s + amtOf(o), 0))}</div>
        ${V.view === 'table' && V.seg !== 'verify' && !UI.isPhone() ? orderTable(L.slice(0, V.limit), D) : h`<div class="oc-grid">${join(L.slice(0, V.limit), o => orderCard(o, D, false))}</div>`}${more ? h`<div class="row" style="justify-content:center;margin-top:16px"><button class="btn" data-act="more">Show ${Math.min(40, L.length - V.limit)} more</button></div>` : ''}`
        : h`<div class="card">${UI.empty({ icon: empty[0], title: empty[1], text: empty[2], action: V.q || V.d !== 'all' ? h`<button class="btn sm" data-act="clear">${icon('x', 15)} Clear filters</button>` : '' })}</div>`);
    };
    const setSeg = (s) => { V.seg = s; V.limit = 40; history.replaceState(null, '', '#/orders/' + s); paint(); };
    cardActs(ctx.el, null);
    AX.act(ctx.el, {
      seg: el => setSeg(el.dataset.seg),
      more: () => { V.limit += 40; drawList(); },
      view: el => { V.view = el.dataset.v; AX.ls.set('oc_view', V.view); el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); drawList(); },
      osort: el => { V.sort = V.sort === el.dataset.k ? el.dataset.k + '-r' : el.dataset.k; drawList(); },
      clear: () => { V.q = ''; V.d = 'all'; V.day = null; $('oc-q').value = ''; paint(); syncWhen(); },
      when(el) {
        UI.menu(el, [{ head: 'Ordered' }, ...['all', '1', '7', '30'].map(k => ({ label: D_LABEL[k], icon: V.d === k ? 'check' : 'calendar', fn: () => { V.d = k; V.day = null; syncWhen(); drawList(); } })),
          { sep: true }, { label: 'Pick a day…', icon: 'calendar', fn: async () => { const v = await UI.pickDateTime({ value: V.day || Date.now(), time: false, clear: false, title: 'Orders of one day' }); if (v) { V.d = 'day'; V.day = new Date(v).setHours(0, 0, 0, 0); syncWhen(); drawList(); } } }]);
      }
    });
    const syncWhen = () => AX.set($('oc-when'), h`${icon('calendar', 16)} <span>${V.d === 'day' && V.day ? fmt.day(V.day) : D_LABEL[V.d]}</span>${icon('chevD', 15)}`);
    $('oc-q').addEventListener('input', AX.u.debounce(e => { V.q = e.target.value; V.limit = 40; drawList(); older(V.q); }, 160));
    // the search also looks in the orders that are not in the list (older ones)
    const older = AX.u.debounce(async q => { if (V.seg === 'req' || q.trim().length < 4) return; const L = await S.find(q); if (ctx.alive() && V.q === q && S.cur && S.merge(S.cur.orders, L)) drawList(); }, 500);
    const off = AX.on('orders:changed', async (x) => { if (!ctx.alive()) return off(); if (!(x && x.soft)) await S.load(false); if (ctx.alive()) { paint(); full(); manual(); } });
    // the page opens with the newest orders at once, then every other order is added
    const full = async () => { const D = S.cur, L = await S.all(); if (!L || !ctx.alive() || S.cur !== D) return; S.merge(D.orders, L); D.full = true; paint(); };
    paint(); full(); manual();
    if (ctx.q.open) S.openOrder(ctx.q.open);
    function csv() {
      const D = S.cur; if (!D) return;
      const L = V.seg === 'req' ? [] : listOf(D);
      AX.u.csvDownload('orders-' + V.seg + '.csv', [['Ordered', 'Order', 'Name', 'Mobile', 'Series', 'Free gift', 'Amount', 'Status', 'Paid from', 'UTR', 'Details sent', 'Contacted', 'Note'],
        ...L.map(o => [new Date(ms(o.created_at)).toLocaleString('en-IN'), o.code, o.name, o.mobile, o.item_title, o.gift_title || '', o.amount, (SEG_PILL[S.seg(o)] || [''])[0], o.payer || '', o.utr || '', o.paid_at ? new Date(ms(o.paid_at)).toLocaleString('en-IN') : '', o.contact_n || 0, o.note || ''])]);
    }
  },
  async search(q) {
    const r = await AX.data.store(); if (!r || !r.ok) return [];
    const hit = () => (r.orders || []).filter(o => [o.code, o.mobile, o.name, o.utr, o.payer].join(' ').toLowerCase().includes(q));
    if (!hit().length && q.trim().length >= 4) S.merge(r.orders || (r.orders = []), await S.find(q));
    return hit().slice(0, 8)
      .map(o => { const p = SEG_PILL[S.seg(o)]; return { g: 'Orders', title: (o.name || 'Student') + ' · ' + o.code, sub: (o.item_title || '') + ' · ' + fmt.inr(o.amount) + (o.utr ? ' · UTR ' + o.utr : ''), icon: 'cart', tag: p[0].split(' ·')[0], tone: p[1], go: '#/orders/all?open=' + encodeURIComponent(o.code), run: () => S.openOrder(o.code) }; });
  },
  async attention() {
    const r = await AX.data.store(); if (!r || !r.ok) return [];
    const ver = (r.orders || []).filter(o => S.seg(o) === 'verify');
    const out = [{ title: 'Payments to verify', sub: fmt.inr(ver.reduce((s, o) => s + (Number(o.amount) || 0), 0)) + ' waiting · check the UTR and approve', count: ver.length, go: '#/orders/verify', icon: 'wallet', tone: 'bad', badge: true }];
    // the Students module already lists access requests in the bell; only add them here when it is not loaded (no double count)
    if (AX.can('students') && !AX.mods.students) { const st = await AX.data.students(); if (st && st.ok) out.push({ title: 'Access requests', sub: 'New students waiting for an access code', count: (st.students || []).filter(s => s.status === 'pending').length, go: '#/orders/req', icon: 'userPlus', tone: 'gold', badge: true }); }
    return out;
  }
});
AX.actions.push({ label: 'Payments to verify', icon: 'wallet', perm: ['store'], run: () => AX.go('orders/verify') });
AX.actions.push({ label: 'Access requests', icon: 'userPlus', perm: ['store'], run: () => AX.go('orders/req') });

AX.css('orders', `
.oc-kpis .kpi{border-radius:var(--r-lg)}
.oc-kpis .kpi.on{border-color:var(--pri-line);box-shadow:var(--shadow),0 0 0 1px var(--pri-line) inset}
.oc-segs{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:2px 2px 4px;margin:18px -2px 0}
.oc-segs::-webkit-scrollbar{display:none}
.oc-segs .chip{flex:none}
.oc-segs .chip .ax-ic{width:15px;height:15px}
.oc-tools{display:flex;gap:10px;align-items:center;margin:12px 0 14px;min-width:0}
.oc-sum{display:grid;grid-template-columns:auto repeat(6,minmax(0,1fr));align-items:center;gap:8px;margin:0 0 14px}
.oc-sum>div{display:flex;flex-direction:column;gap:1px;padding:8px 12px;border-radius:10px;background:var(--solid);border:1px solid var(--line);min-width:0}
.oc-sum b{font-size:17px;font-weight:650}.oc-sum b.ok{color:var(--ok)}.oc-sum b.warn{color:var(--warn)}.oc-sum b.bad{color:var(--bad)}
.oc-sum span{font-size:11.5px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.oc-sum .oc-na{opacity:.6}
@media (max-width:1100px){.oc-sum{grid-template-columns:repeat(3,minmax(0,1fr))}.oc-sum .oc-sl{grid-column:1/-1}}
.oc-th{border:0;background:none;padding:0;font:inherit;color:inherit;display:inline-flex;align-items:center;gap:4px;cursor:pointer}
.oc-tbl td{vertical-align:top}
@media (max-width:759px){.oc-view{display:none}}
.oc-tools .search .inp{border-radius:var(--r-pill)}
.oc-hint{margin-bottom:14px}
.oc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,400px),1fr));gap:14px;align-items:start}
.oc{container-type:inline-size;position:relative;display:flex;flex-direction:column;gap:12px;padding:16px 16px 14px;overflow:hidden}
.oc::before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:0 3px 3px 0;background:var(--oc,var(--line-2))}
.oc.s-verify{--oc:var(--gold)}.oc.s-done{--oc:var(--ok)}.oc.s-rej{--oc:var(--bad)}.oc.s-req{--oc:var(--info)}.oc.s-unpaid{--oc:var(--faint)}
.oc-name{display:block;border:0;background:none;padding:0;font-weight:750;font-size:15px;color:var(--tx);text-align:left;cursor:pointer;max-width:100%}
.oc-name:hover{color:var(--pri)}
.oc-item{display:flex;align-items:flex-end;gap:12px;padding:12px 14px;border-radius:var(--r-md);background:var(--solid-2);border:1px solid var(--line);min-width:0}
.oc-item .ax-ic{width:13px;height:13px;vertical-align:-2px}
.oc-t{display:block;margin-top:2px;line-height:1.35;overflow-wrap:anywhere}
.oc-amt{font-family:var(--font-display);font-size:26px;font-weight:600;letter-spacing:-.02em;line-height:1;white-space:nowrap;font-variant-numeric:lining-nums tabular-nums}
.oc-pay{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:12px;padding:0 2px}
.oc-pay .k{font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--faint);margin-bottom:2px}
.oc-pay .v{font-weight:650;overflow-wrap:anywhere;min-width:0}
.oc-fol{display:flex;flex-direction:column;gap:6px;font-size:12.5px;color:var(--tx-2);padding:10px 12px;border-radius:var(--r-md);background:var(--gold-soft)}
.oc-fol .ax-ic{width:14px;height:14px;color:var(--gold);margin-top:2px}
.oc-note{white-space:pre-wrap;overflow-wrap:anywhere}
.oc-f{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding-top:12px;border-top:1px solid var(--line);margin-top:auto}
.oc-con{display:flex;gap:6px}
.oc-con .ibtn{width:36px;height:36px}
.oc-act{display:flex;gap:8px;margin-left:auto;flex-wrap:wrap;justify-content:flex-end}
.ibtn.ic-wa{color:#1fae55}.ibtn.ic-tg{color:#229ed9}
.oc-opt{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:14px;border-radius:var(--r-md);border:1px solid var(--line-2);background:var(--solid-2);color:var(--tx);transition:border-color var(--fast),background var(--fast)}
.oc-opt:hover{border-color:var(--pri-line);background:var(--pri-soft)}
.oc-oi{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:var(--pri-soft);color:var(--pri);flex:none}
.oc-opt.warn .oc-oi{background:var(--warn-soft);color:var(--warn)}
.oc-done{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;background:var(--ok-soft);color:var(--ok)}
.oc-done.bad{background:var(--warn-soft);color:var(--warn)}
.oc-steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.oc-steps li{display:flex;gap:10px;align-items:flex-start;font-weight:650;font-size:14px}
.oc-steps li .ax-ic{margin-top:2px;color:var(--ok)}
.oc-steps li.bad{color:var(--warn)}.oc-steps li.bad .ax-ic{color:var(--warn)}
.oc-msg{white-space:pre-wrap;font-size:13.5px;line-height:1.55;max-height:260px;overflow:auto;overflow-wrap:anywhere}
@container (max-width:470px){
  .oc-act{width:100%;margin-left:0}
  .oc-act .btn{flex:1}
  .oc-act .btn.pri{flex:1.6}
}
@media (max-width:560px){
  .oc-dm .m-f .sp{display:none}
  .oc-dm .m-f .btn{flex:1 1 28%;min-width:0;padding:0 10px}
  .oc-dm .m-f .btn.pri{flex-basis:100%}
  .oc-tools #oc-when span{max-width:84px;overflow:hidden;text-overflow:ellipsis}
  .oc-con{width:100%}
  .oc-con .ibtn{flex:1;width:auto;height:42px}
  .oc-act{width:100%;margin-left:0}
  .oc-act .btn{flex:1;--h:40px}
  .oc-amt{font-size:22px}
}
/* owner's card design (all tabs): soft white card, grey item box with the order code pill, round contact buttons, pastel / black pill actions */
.oc{border-radius:26px;padding:18px 18px 16px;gap:14px;background:var(--solid);border:1px solid var(--line);box-shadow:0 10px 30px -18px rgba(20,20,40,.22),0 1px 2px rgba(20,20,40,.04)}
.oc::before{display:none}
.oc>header{gap:12px;align-items:center}
.oc>header .av{width:48px;height:48px;font-size:16px}
.oc-name{font-size:17px;font-weight:700;letter-spacing:-.01em;color:var(--tx)}
.oc>header .pill{height:30px;padding:0 12px;font-size:13px;font-weight:650;border-radius:999px}
.oc-item{flex-direction:column;align-items:stretch;gap:10px;padding:16px;border-radius:20px;background:var(--solid-3);border:0}
.oc-item>.grow{flex:none}
.oc-item .pill:not(.vio):not(.gold){background:rgba(16,16,24,.07);color:var(--tx-2)}
html[data-theme="dark"] .oc-item .pill:not(.vio):not(.gold){background:rgba(255,255,255,.08)}
.oc-ih{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.oc-ih .xs{font-size:13px}
.oc-code{font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;background:rgba(16,16,24,.07);color:var(--tx-2);white-space:nowrap}
.oc-t{font-size:16px;font-weight:700;letter-spacing:-.005em;margin:0 0 8px}
.oc-item .pill{height:28px;padding:0 12px;font-size:13px;border-radius:999px}
.oc-pr{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:12px;border-top:1px dashed var(--line-2)}
.oc-amt{font-size:30px;font-weight:700;margin:0;display:block}
.oc-ab{display:flex;gap:8px;flex-wrap:wrap;margin-left:auto}
.oc-mini{--h:38px;padding:0 14px;border-radius:999px;background:var(--solid);border:1px solid var(--line-2);box-shadow:0 1px 2px rgba(16,16,24,.05);font-size:13.5px;font-weight:600;color:var(--tx)}
.oc-f{border-top:0;padding-top:2px;flex-direction:column;align-items:stretch;gap:14px}
.oc-con{display:flex;gap:10px;align-items:center;width:100%}
.oc-con .ibtn,.oc-con a.ibtn{width:44px;height:44px;flex:none;border-radius:50%;background:var(--solid);border:1px solid var(--line-2);box-shadow:0 1px 2px rgba(16,16,24,.05)}
.oc-sp{flex:1}
.oc-del{color:var(--bad)}
.oc-act{display:flex;gap:10px;width:100%;margin:0}
.oc-b{--h:50px;flex:1;border-radius:999px;font-size:15px;font-weight:650;justify-content:center;border:1px solid var(--line-2);background:var(--solid);color:var(--tx);box-shadow:0 1px 2px rgba(16,16,24,.05)}
.oc-b.bad{background:var(--p-pink);border-color:transparent;color:var(--p-pink-i)}
.oc-b.main{flex:1.7;background:var(--ink);color:var(--on-ink);border-color:transparent;box-shadow:0 10px 22px -12px rgba(16,16,24,.55)}
.oc-b[disabled]{opacity:.45}
.oc-act{flex-wrap:wrap}
.oc-b{min-width:0;white-space:nowrap}
.oc.s-done .oc-act .oc-b.main{flex:1 1 100%}
.oc.s-req .oc-act .oc-b.main{flex:1 1 100%}
.oc-pay{padding:0 4px}
.s-req>.callout,.s-req>p{margin:0}
html[data-theme="dark"] .oc{background:var(--solid);border-color:var(--line);box-shadow:0 10px 30px -18px rgba(0,0,0,.6)}
html[data-theme="dark"] .oc-code{background:rgba(255,255,255,.08)}
@media (max-width:560px){
  .oc{padding:16px 14px 14px;border-radius:24px}
  .oc-con .ibtn,.oc-con a.ibtn{flex:none;width:44px;height:44px}
  .oc-amt{font-size:28px}
  .oc-b{--h:48px}
}
@media (max-width:360px){.oc-con{gap:6px}.oc-con .ibtn,.oc-con a.ibtn{width:40px;height:40px}}
`);
})();
