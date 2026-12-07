/* =====================================================================
   Flash cards (an Ultra Learning feature on the student app): decks of front / back cards. The admin types the cards, one per
   line: Front || Back. Students flip them in Ultra Learning → Flash cards (also Library and quick search).
   Server: cbt_admin_flash (supabase_v106_flash_cards.sql) · permission: Content (view = look, full = save)
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI } = AX;
const can = () => AX.can('content', 'manage');
const call = (a, d) => AX.api.call('cbt_admin_flash', a, d || {});
const missing = r => r && (r.error === 'missing' || (r.error === 'server' && (r.status === 404 || r.status === 400)));
const ERR = { title: 'Give the deck a title.', cards: 'A deck can have 300 cards at most.', sort: 'The order must be a number.', limit: 'You can have 100 decks at most.', deck: 'This deck no longer exists.' };
const toLines = cards => (cards || []).map(c => c.f + ' || ' + c.b).join('\n');
const parse = t => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf('||'); return i < 0 ? null : { f: l.slice(0, i).trim(), b: l.slice(i + 2).trim() }; });

AX.mod({
  id: 'flash', title: 'Flash cards', short: 'Flash cards', icon: 'layers', group: 'Tests & questions', order: 47, perm: 'content',
  sub: 'Decks of flip cards for Ultra Learning: you type the cards, students flip them.',
  async render(ctx) {
    ctx.head({ title: 'Flash cards', sub: 'Students open these in Ultra Learning → Flash cards. Type one card per line as Front || Back. Who may open them (Ultra only, or everyone) is set in Plans → Access (Flash cards).',
      actions: can() ? h`<button class="btn pri" data-act="add">${icon('plus', 16)} New deck</button>` : '' });
    AX.set(ctx.el, UI.skeleton(3));
    const r = await call('list');
    if (!ctx.alive()) return;
    if (missing(r)) { AX.set(ctx.el, h`<div class="card">${UI.empty({ tone: 'lock', icon: 'db', title: 'One-time setup needed', text: 'Run supabase_v106_flash_cards.sql once in Supabase → SQL Editor, then supabase_v35_admin_team.sql again.' })}</div>`); return; }
    if (!r || !r.ok) { AX.set(ctx.el, UI.errorBox(r || {})); AX.act(ctx.el, { retry: () => ctx.reload() }); return; }
    const edit = can(), decks = r.items || [];
    const form = (d, open) => h`<details class="card" data-deck="${d.id || ''}" ${open ? raw('open') : ''}>
      <summary class="row" style="cursor:pointer;gap:10px;list-style:none"><div class="grow"><b>${d.title || 'New deck'}</b>
        <div class="xs mut">${[d.subject, d.id ? (d.cards || []).length + ' card' + ((d.cards || []).length === 1 ? '' : 's') : 'not saved yet', d.active === false ? 'hidden from students' : ''].filter(Boolean).join(' · ')}</div></div>${icon('chevR', 18)}</summary>
      <form class="col gap16 mt12" autocomplete="off" novalidate>
        <div class="grid g2">${AX.f.input({ name: 'title', label: 'Deck title', value: d.title || '', max: 80, disabled: !edit, placeholder: 'e.g. Biology: cell organelles' })}${AX.f.input({ name: 'subject', label: 'Subject (optional)', value: d.subject || '', max: 40, disabled: !edit, placeholder: 'e.g. Biology' })}</div>
        ${AX.f.textarea({ name: 'cards', label: 'Cards (one per line: Front || Back, 300 at most)', value: toLines(d.cards), rows: 8, disabled: !edit, placeholder: 'Powerhouse of the cell? || Mitochondria\nSI unit of force? || Newton' })}
        <div class="grid g2">${AX.f.input({ name: 'sort', label: 'Order (smaller comes first)', value: String(d.sort || 0), max: 6, inputmode: 'numeric', disabled: !edit })}
          <label class="check" style="align-self:end"><input type="checkbox" name="active" ${d.active === false ? '' : raw('checked')} ${edit ? '' : raw('disabled')}><span>Show to students</span></label></div>
        ${edit ? h`<div class="row wrap end" style="gap:8px">${d.id ? h`<button type="button" class="btn ghost danger" data-act="del" data-id="${d.id}">${icon('trash', 15)} Delete deck</button>` : ''}<button type="button" class="btn pri" data-act="save" data-id="${d.id || ''}">${icon('check', 16)} Save deck</button></div>` : ''}
      </form></details>`;
    AX.set(ctx.el, h`<div class="col gap16">
      <div class="callout info">${icon('info')}<div class="sm">A student sees a deck only when it has at least one card and "Show to students" is on. Lines without <b>||</b> are ignored.</div></div>
      <div id="fl-new"></div>
      ${decks.length ? join(decks, d => form(d, false)) : h`<div class="card">${UI.empty({ icon: 'layers', title: 'No decks yet', text: 'Press New deck to make the first one.' })}</div>`}</div>`);
    UI.wire(ctx.el);
    if (!edit) return;
    const save = async (btn, box) => {
      const f = box.querySelector('form'), d = AX.f.read(f), rows = parse(d.cards), id = btn.dataset.id || '';
      const bad = String(d.cards || '').split('\n').map(l => l.trim()).filter(Boolean).length - rows.filter(Boolean).length;
      if (bad > 0) return UI.toast('Write each card as: Front || Back (' + bad + ' line' + (bad === 1 ? ' has' : 's have') + ' no ||)', { tone: 'bad' });
      const cards = rows.filter(c => c && c.f && c.b);
      if (cards.length > 300) return UI.toast(ERR.cards, { tone: 'bad' });
      await UI.busy(btn, async () => {
        const x = await call('save', { id: id || undefined, title: String(d.title || '').trim(), subject: String(d.subject || '').trim(), cards, active: !!f.querySelector('[name=active]').checked, sort: String(d.sort || '0').trim() });
        if (!x.ok) return UI.toast(ERR[x.error] || 'Could not save', { tone: 'bad' });
        UI.toast('Saved. Students see it the next time they open Flash cards.'); ctx.reload();
      });
    };
    const addDeck = () => { const box = ctx.el.querySelector('#fl-new'); AX.set(box, form({}, true)); UI.wire(box); const b = box.querySelector('[data-act=save]'); b && b.scrollIntoView({ block: 'center', behavior: 'smooth' }); const t = box.querySelector('[name=title]'); if (t && !UI.isPhone()) t.focus(); };
    // "New deck" is in the page header (#ax-ph), outside ctx.el: wire it there as well (once per header)
    const ph = document.getElementById('ax-ph');
    if (ph) { ph.__flAdd = addDeck; if (!ph.__fl) { ph.__fl = 1; AX.act(ph, { add: () => ph.__flAdd && ph.__flAdd() }); } }
    AX.act(ctx.el, {
      add: addDeck,
      async save(btn) { await save(btn, btn.closest('details')); },
      async del(btn) {
        if (!(await UI.confirm({ title: 'Delete this deck?', text: 'Its cards are removed. Students will not see it any more.', yes: 'Delete', tone: 'danger' }))) return;
        await UI.busy(btn, async () => { const x = await call('delete', { id: btn.dataset.id }); if (!x.ok) return UI.toast(ERR[x.error] || 'Could not delete', { tone: 'bad' }); UI.toast('Deck deleted'); ctx.reload(); });
      }
    });
  },
  async search(q) {
    const words = 'flash cards deck revision flip ultra'.split(' ');
    return q.length >= 3 && words.some(w => w.startsWith(q)) ? [{ g: 'Pages', title: 'Flash cards', sub: 'Decks of flip cards for Ultra Learning', icon: 'layers', go: '#/flash' }] : [];
  }
});
})();
