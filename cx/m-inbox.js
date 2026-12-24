/* =====================================================================
   Inbox: everything that waits for this person, in one page. No data code of its own:
   every module answers attention() with { title, sub, count, go, icon, tone, badge, rows? };
   rows = the first few waiting things, [{ t, s, mobile, run }] (run opens that one thing).
   ===================================================================== */
(function () {
'use strict';
const { h, icon, join, ui: UI, fmt } = AX;
const RANK = { bad: 0, gold: 1 };
const rank = a => (a.rows ? 0 : 2) + (RANK[a.tone] == null ? 1 : RANK[a.tone]);
let LIST = [];

AX.mod({
  id: 'inbox', title: 'Inbox', icon: 'inbox', group: '', order: 2, perm: 'any',
  async render(ctx) {
    ctx.head({ title: 'Inbox', sub: 'Payments to verify, access requests, doubts, reports and alerts that wait for you. You see only the parts you have access to.',
      actions: h`<button class="btn" data-act="refresh">${icon('refresh', 16)} Refresh</button>` });
    const paint = L => {
      LIST = L.slice().sort((a, b) => rank(a) - rank(b) || b.count - a.count);
      const big = LIST.filter(a => a.rows && a.rows.length), rest = LIST.filter(a => !(a.rows && a.rows.length));
      AX.set(ctx.el, !LIST.length ? h`<div class="card">${UI.empty({ icon: 'checkCircle', tone: 'ok', title: 'All caught up', text: 'New payments, requests, doubts and reports show up here.' })}</div>`
        : h`<div class="ib-g">${join(big, a => { const i = LIST.indexOf(a); return h`<section class="card pad0 ib-c"><div class="card-h">${icon(a.icon || 'bell')}<h3>${a.name || a.title}</h3><em class="nb">${a.count}</em><span class="grow"></span><a class="btn xs ghost" href="${a.go}">See all ${icon('chevR', 13)}</a></div>
            <div class="list">${join(a.rows.slice(0, 5), (r, j) => h`<button type="button" class="li click" data-act="row" data-i="${i}" data-j="${j}">${UI.avatar(r.t, r.mobile || r.t, 'sm')}<div class="grow"><div class="t ell">${r.t}</div><div class="s ell">${r.s}</div></div>${r.v ? h`<b class="num">${r.v}</b>` : ''}${icon('chevR', 16)}</button>`)}</div></section>`; })}
          ${rest.length ? h`<section class="card pad0 ib-c"><div class="card-h">${icon('bell')}<h3>${big.length ? 'Also waiting' : 'Waiting'}</h3></div><div class="list">${join(rest, a => h`<a class="li click" href="${a.go}"><span class="ib-i ${a.tone === 'bad' ? 'bad' : ''}">${icon(a.icon || 'bell', 17)}</span><div class="grow"><div class="t">${a.name || a.title}</div>${a.sub ? h`<div class="s">${a.sub}</div>` : ''}</div><em class="nb">${a.count}</em>${icon('chevR', 16)}</a>`)}</div></section>` : ''}</div>`);
    };
    AX.act(ctx.el, { row: el => { const r = ((LIST[+el.dataset.i] || {}).rows || [])[+el.dataset.j]; if (r && r.run) r.run(); } });
    const ph = document.getElementById('ax-ph');
    if (ph && !ph.__ib) { ph.__ib = 1; AX.act(ph, { refresh: b => UI.busy(b, async () => { ['store', 'students', 'doubts', 'reports', 'reviews', 'delreq'].forEach(k => AX.cache.drop(k)); await AX.refreshAttention(true); }) }); }
    const off = AX.on('attention', L => { if (!ctx.alive()) return off(); paint(L); });
    const L = AX.getAttention(); if (L.length) paint(L);
    await AX.refreshAttention();
    if (ctx.alive()) paint(AX.getAttention());
  }
});

AX.css('inbox', `
.ib-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:16px;align-items:start}
.ib-c .card-h{padding:16px 16px 6px;margin:0}
.ib-c .list .li{width:100%;min-height:56px;background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;color:var(--tx);text-decoration:none}
.ib-c .li>.ax-ic{color:var(--faint)}
.ib-i{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;flex:none;background:var(--pri-soft);color:var(--pri)}
.ib-i.bad{background:var(--bad-soft);color:var(--bad)}
`);
})();
