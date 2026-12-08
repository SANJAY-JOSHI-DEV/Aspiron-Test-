/* =====================================================================
   Question reports: problems students found in questions or answer keys, plus the most bookmarked questions.
   Server: cbt_admin reports / report_status / report_delete / bookmark_stats
   ===================================================================== */
(function () {
'use strict';
const { h, icon, join, ui: UI, fmt } = AX;
const can = () => AX.can('content', 'manage');
const KIND = { wrong_answer: 'Answer looks wrong', wrong_question: 'Question wrong / unclear', missing_option: 'Option missing / incorrect', bad_image: 'Image problem', other: 'Other' };
const KEY = n => n == null || n === '' || n < 0 ? 'not set' : 'ABCD'[n] || String(n);
const load = force => AX.cache.get('reports', () => AX.api.admin('reports'), 30000, force);
const openQ = (tid, qi) => { if (AX.openTest && can()) AX.openTest(tid, { question: qi }); else UI.toast('Open the test in Test studio to edit this question', { tone: 'warn' }); };

AX.css('m-reports', `
.rp-list{display:flex;flex-direction:column;gap:14px}
.rp{padding:16px;display:flex;flex-direction:column;gap:10px}
.rp-h{display:flex;align-items:flex-start;gap:12px;min-width:0}
.rp-ic{width:40px;height:40px;flex:none;border-radius:14px;display:grid;place-items:center;background:var(--p-yel);color:var(--p-yel-i)}
.rp.s-resolved .rp-ic{background:var(--p-grn);color:var(--p-grn-i)}.rp.s-rejected .rp-ic{background:var(--solid-3);color:var(--mut)}
.rp-t{display:block;font-size:15px;font-weight:700;letter-spacing:-.01em;overflow-wrap:anywhere}
.rp-m{font-size:12.5px;color:var(--mut);margin-top:2px}
.rp-h .pill{flex:none}
.rp-k{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.rp-n{margin:0;font-size:15px;font-weight:650;line-height:1.45}
.rp-q{white-space:pre-wrap;font-size:14px;line-height:1.55;color:var(--tx-2);padding:12px 14px;border-radius:16px;background:var(--solid-3)}
.rp-f{display:flex;align-items:center;gap:8px;padding-top:12px;border-top:1px solid var(--line)}
.rp-key{font-size:13px;color:var(--mut);display:inline-flex;align-items:center;gap:6px}
.rp-key b{min-width:28px;height:28px;padding:0 8px;border-radius:9px;display:inline-grid;place-items:center;white-space:nowrap;background:var(--ink);color:var(--on-ink);font-size:13px}
.rp-f .btn.sm{--h:40px;border-radius:999px;flex:1 1 0;min-width:0}
.rp-f .ibtn{width:40px;height:40px;border-radius:50%;flex:none}
.rp-ok{background:var(--p-grn);border-color:transparent;color:var(--p-grn-i);font-weight:650}
.rp-del:hover{color:var(--bad)}
`);

AX.mod({
  id: 'reports', title: 'Question reports', short: 'Reports', icon: 'flag', group: 'Tests & questions', order: 40, perm: 'content',
  sub: 'Problems students found in questions and answers.',
  async render(ctx) {
    const tab = ctx.parts[0] || 'reports', f = ctx.q.f || 'open';
    AX.set(ctx.el, UI.skeleton(4));
    const r = await load(true);
    if (!ctx.alive()) return;
    const all = (r.ok && r.reports) || [];
    ctx.head({ title: 'Question reports', sub: 'Problems students found in questions or answer keys. Fix the question, then mark the report resolved.',
      tabs: [{ id: 'reports', title: 'Reported questions', icon: 'flag', count: all.filter(x => x.status === 'open').length }, { id: 'bookmarks', title: 'Most bookmarked', icon: 'star' }], tab });
    if (tab === 'bookmarks') return bookmarks(ctx);
    if (!r.ok) { AX.set(ctx.el, UI.errorBox(r)); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
    const L = f === 'all' ? all : all.filter(x => x.status === f);
    const cnt = k => k === 'all' ? all.length : all.filter(x => x.status === k).length;
    AX.set(ctx.el, h`<div class="chips">${join([['open', 'Open'], ['resolved', 'Resolved'], ['rejected', 'Rejected'], ['all', 'All']], ([k, l]) => h`<a class="chip ${f === k ? 'on' : ''} ${k === 'open' && cnt('open') ? 'alert' : ''}" href="${AX.link('reports', { f: k })}">${l}<em>${cnt(k)}</em></a>`)}</div>
      <div class="rp-list mt16">${L.length ? join(L, x => h`<div class="card rp s-${x.status}">
          <div class="rp-h"><span class="rp-ic">${icon('flag', 17)}</span>
            <div class="grow"><b class="rp-t">${x.title} · Q${x.qidx + 1}</b>
              <div class="rp-m">${x.student} · ${fmt.mobile(x.mobile)} · ${fmt.ago(x.at)}</div></div>
            ${x.status === 'open' ? UI.pill('Open', 'warn') : x.status === 'resolved' ? UI.pill('Resolved', 'ok') : UI.pill('Rejected')}</div>
          <div class="rp-k">${UI.pill(KIND[x.kind] || x.kind, 'info')}<span class="grow"></span><span class="rp-key">Answer key <b>${KEY(x.answer)}</b></span></div>
          ${x.note ? h`<p class="rp-n">“${x.note}”</p>` : ''}
          <div class="rp-q">${x.q || '(question has no text)'}</div>
          <div class="rp-f">
            ${x.test_id ? h`<button class="btn sm" data-act="open" data-t="${x.test_id}" data-q="${x.qidx}" title="Open the question to fix it">${icon('edit', 14)} Open</button>` : ''}
            ${can() ? h`${x.status !== 'resolved' ? h`<button class="btn sm rp-ok" data-act="set" data-id="${x.id}" data-v="resolved" title="Mark resolved">${icon('check', 14)} Resolve</button>` : ''}${x.status === 'open' ? h`<button class="ibtn sm line" data-act="set" data-id="${x.id}" data-v="rejected" title="Reject" aria-label="Reject">${icon('x', 15)}</button>` : ''}<button class="ibtn sm line rp-del" data-act="del" data-id="${x.id}" title="Delete" aria-label="Delete">${icon('trash', 15)}</button>` : ''}</div></div>`)
        : h`<div class="card">${UI.empty({ icon: 'checkCircle', title: f === 'open' ? 'No open reports' : 'Nothing here', text: 'When a student taps “Report a problem” on a question, it shows up here.' })}</div>`}</div>`);
    AX.act(ctx.el, {
      retry: () => ctx.reload(),
      open: el => openQ(el.dataset.t, +el.dataset.q),
      async set(el) { const x = await AX.api.admin('report_status', { id: el.dataset.id, status: el.dataset.v }); if (!x.ok) return UI.err(x); UI.toast(el.dataset.v === 'resolved' ? 'Marked resolved' : 'Rejected'); AX.cache.drop('reports'); AX.emit('data:changed'); ctx.reload(); },
      async del(el) { if (!(await UI.confirm({ title: 'Delete this report?', yes: 'Delete', tone: 'danger' }))) return; const x = await AX.api.admin('report_delete', { id: el.dataset.id }); if (!x.ok) return UI.err(x); UI.toast('Deleted'); AX.cache.drop('reports'); AX.emit('data:changed'); ctx.reload(); }
    });
  },
  async attention() {
    const r = await load(); if (!r.ok) return [];
    const n = (r.reports || []).filter(x => x.status === 'open').length;
    return n ? [{ title: 'Question reports', sub: 'Students found a problem in a question', count: n, go: '#/reports', icon: 'flag', tone: 'gold', badge: true }] : [];
  }
});
async function bookmarks(ctx) {
  AX.set(ctx.el, UI.skeleton(4));
  const r = await AX.api.admin('bookmark_stats');
  if (!ctx.alive()) return;
  if (!r.ok) { AX.set(ctx.el, UI.errorBox(r)); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
  const L = r.items || [];
  AX.set(ctx.el, h`<div class="callout info">${icon('info')}<div class="sm">Questions students saved most often — usually the hard or important ones. Good material for revision tests.</div></div>
    <div class="card pad0 list mt16">${L.length ? join(L, x => h`<div class="li"><span class="pill gold" style="min-width:48px;justify-content:center">${x.count}★</span><div class="grow"><div class="t ell">${x.title} · Q${x.qidx + 1}</div><div class="s ell">${x.q || '(image question)'}</div>${(x.students || []).length ? h`<div class="xs faint ell">${x.students.join(', ')}</div>` : ''}</div><button class="btn sm" data-act="open" data-t="${x.test_id}" data-q="${x.qidx}">Open</button></div>`)
      : UI.empty({ icon: 'star', title: 'Nobody has bookmarked a question yet' })}</div>`);
  AX.act(ctx.el, { retry: () => ctx.reload(), open: el => openQ(el.dataset.t, +el.dataset.q) });
}
})();
