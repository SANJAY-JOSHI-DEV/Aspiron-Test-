/* =====================================================================
   Aspiron Control — UI components
   toast · modal / sheet · drawer · confirm · prompt · menu · date-time picker · form helpers
   kpi · states (empty / error / no access / skeleton) · avatar · pill · charts
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join } = AX;
const UI = AX.ui = {};
const isPhone = () => matchMedia('(max-width:759px)').matches;
UI.isPhone = isPhone;

/* ---------- toast ---------- */
UI.toast = (msg, opt = {}) => {
  let box = document.getElementById('ax-toasts');
  if (!box) { box = document.createElement('div'); box.id = 'ax-toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const tone = opt.tone || (opt.bad ? 'bad' : 'ok');
  const t = document.createElement('div');
  t.className = 'toast ' + tone;
  t.innerHTML = AX.html(h`<span class="ti">${icon(tone === 'bad' ? 'alert' : tone === 'warn' ? 'info' : 'check', 16)}</span><div class="tb">${msg}</div>${opt.action ? h`<button class="ta">${opt.action.label}</button>` : ''}`);
  const close = () => { t.classList.add('out'); setTimeout(() => t.remove(), 220); };
  if (opt.action) t.querySelector('.ta').onclick = () => { close(); opt.action.fn(); };
  box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(close, opt.ms || (opt.action ? 6000 : 3200));
  return close;
};
UI.err = (r, what) => UI.toast(AX.errText(r, what), { tone: 'bad', ms: 5000 });

/* ---------- overlay stack ---------- */
const stack = [];
function overlay(cls, inner, opt) {
  const ov = document.createElement('div');
  ov.className = 'ov ' + (cls || '');
  ov.innerHTML = AX.html(inner);
  document.body.appendChild(ov);
  document.body.style.overflow = 'hidden';
  const item = { ov, opt, close: null };
  const close = (v) => {
    if (item.closed) return; item.closed = true;
    const i = stack.indexOf(item); if (i >= 0) stack.splice(i, 1);
    ov.classList.add('out'); setTimeout(() => ov.remove(), isPhone() ? 230 : 160);   // phones: the sheet slides all the way down
    if (!stack.length) document.body.style.overflow = '';
    if (opt && opt.onClose) opt.onClose(v);
    if (item.focus && item.focus.focus) try { item.focus.focus(); } catch (e) {}
  };
  item.close = close; item.focus = document.activeElement;
  ov.addEventListener('mousedown', e => { if (e.target === ov && !(opt && opt.sticky)) close(); });
  ov.addEventListener('click', e => { const b = e.target.closest('[data-close]'); if (b && ov.contains(b)) close(); });
  stack.push(item);
  setTimeout(() => { const f = ov.querySelector('[autofocus],input:not([type=hidden]):not([disabled]),select,textarea,button.pri'); if (f && !isPhone() && stack[stack.length - 1] === item && !ov.contains(document.activeElement)) f.focus(); }, 60);
  return item;
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && stack.length) { const top = stack[stack.length - 1]; if (!(top.opt && top.opt.sticky)) { e.preventDefault(); top.close(); } }
});
UI.closeAll = () => stack.slice().forEach(s => s.close());
UI.top = () => stack[stack.length - 1] || null;

/* ---------- modal: UI.modal({title, sub, body, foot, size:'wide'|'xwide'|'narrow', sheet:true, sticky, onOpen(el, close), onClose}) ---------- */
UI.modal = (o) => {
  const foot = o.foot === undefined ? h`<span class="sp"></span><button class="btn ghost" data-close>Close</button>` : o.foot;
  const inner = h`<div class="modal ${o.size || ''}" role="dialog" aria-modal="true" aria-label="${o.title || ''}">
    ${o.title != null ? h`<div class="m-h"><div class="grow">${o.icon ? h`<div class="row gap6">${o.icon}<h2>${o.title}</h2></div>` : h`<h2>${o.title}</h2>`}${o.sub ? h`<div class="m-s">${o.sub}</div>` : ''}</div><button class="ibtn sm" data-close aria-label="Close">${icon('x')}</button></div>` : ''}
    <div class="m-b">${o.body || ''}</div>${foot ? h`<div class="m-f">${foot}</div>` : ''}</div>`;
  const it = overlay(o.sheet === false ? '' : 'sheetable', inner, o);
  const el = it.ov.querySelector('.modal');
  const api = { el, body: el.querySelector('.m-b'), close: it.close, set(body) { AX.set(api.body, body); }, foot(f) { const x = el.querySelector('.m-f'); if (x) AX.set(x, f); } };
  if (o.onOpen) o.onOpen(el, it.close, api);
  return api;
};
/* ---------- drawer (right side; full screen on phones) ---------- */
UI.drawer = (o) => {
  const inner = h`<div class="drawer ${o.size || ''}" role="dialog" aria-modal="true" aria-label="${o.title || ''}">
    <div class="m-h"><div class="grow">${o.head || h`<h2>${o.title}</h2>${o.sub ? h`<div class="m-s">${o.sub}</div>` : ''}`}</div><button class="ibtn sm" data-close aria-label="Close">${icon('x')}</button></div>
    <div class="m-b">${o.body || ''}</div>${o.foot ? h`<div class="m-f">${o.foot}</div>` : ''}</div>`;
  const it = overlay('drawer-ov', inner, o);
  const el = it.ov.querySelector('.drawer');
  const api = { el, body: el.querySelector('.m-b'), close: it.close, set(body) { AX.set(api.body, body); }, head(x) { AX.set(el.querySelector('.m-h .grow'), x); } };
  if (o.onOpen) o.onOpen(el, it.close, api);
  return api;
};

/* ---------- confirm: await UI.confirm({title, text, yes, tone:'danger', reason:'optional'|'required', typeWord:'DELETE'}) → false | {reason} ---------- */
UI.confirm = (o) => new Promise(res => {
  let done = false;
  const m = UI.modal({
    title: o.title, size: 'narrow', icon: o.tone === 'danger' ? h`<span class="pill bad" style="height:28px;width:28px;padding:0;justify-content:center">${icon('alert', 15)}</span>` : null,
    body: h`${o.text ? h`<p class="tx2" style="line-height:1.6">${o.text}</p>` : ''}
      ${o.reason ? h`<div class="fld mt16"><label>${o.reasonLabel || 'Reason'}${o.reason === 'optional' ? ' (optional)' : ''}</label><textarea class="inp" id="cf-reason" rows="3" maxlength="300" placeholder="${o.reasonPh || ''}"></textarea></div>` : ''}
      ${o.typeWord ? h`<div class="fld mt16"><label>Type <b class="mono">${o.typeWord}</b> to confirm</label><input class="inp" id="cf-word" autocomplete="off"></div>` : ''}`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>${o.no || 'Cancel'}</button><button class="btn ${o.tone === 'danger' ? 'danger solid' : 'pri'}" id="cf-yes">${o.yes || 'Confirm'}</button>`,
    onClose() { if (!done) res(false); },
    onOpen(el, close) {
      const yes = el.querySelector('#cf-yes'), word = el.querySelector('#cf-word'), rs = el.querySelector('#cf-reason');
      const check = () => { yes.disabled = (word && word.value.trim().toUpperCase() !== String(o.typeWord).toUpperCase()) || (o.reason === 'required' && rs && !rs.value.trim()); };
      if (word) word.addEventListener('input', check); if (rs) rs.addEventListener('input', check); check();
      yes.onclick = () => { done = true; res({ reason: rs ? rs.value.trim() : '' }); close(true); };
    }
  });
});
/* ---------- prompt: await UI.prompt({title, label, value, type, placeholder, hint, required}) → string | null ---------- */
UI.prompt = (o) => new Promise(res => {
  let done = false;
  UI.modal({
    title: o.title, size: 'narrow',
    body: h`<div class="fld"><label for="pr-in">${o.label || ''}</label>${o.multiline ? h`<textarea class="inp" id="pr-in" rows="4" placeholder="${o.placeholder || ''}">${o.value || ''}</textarea>` : h`<input class="inp" id="pr-in" type="${o.type || 'text'}" value="${o.value == null ? '' : o.value}" placeholder="${o.placeholder || ''}" ${o.max ? raw('maxlength="' + Number(o.max) + '"') : ''}>`}${o.hint ? h`<div class="hint">${o.hint}</div>` : ''}</div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" id="pr-ok">${o.yes || 'Save'}</button>`,
    onClose() { if (!done) res(null); },
    onOpen(el, close) {
      const i = el.querySelector('#pr-in'), go = () => { const v = i.value.trim(); if (o.required !== false && !v) { i.classList.add('bad'); i.focus(); return; } done = true; res(v); close(true); };
      el.querySelector('#pr-ok').onclick = go;
      if (!o.multiline) i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      setTimeout(() => { i.focus(); if (i.select) i.select(); }, 80);
    }
  });
});

/* ---------- popover menu: UI.menu(anchor, [{label, icon, fn, tone:'danger', href, sep:true, head:'Title'}]) ---------- */
UI.menu = (anchor, items) => {
  document.querySelectorAll('.pop').forEach(p => p.remove());
  const p = document.createElement('div');
  p.className = 'pop'; p.setAttribute('role', 'menu');
  p.innerHTML = AX.html(join(items.filter(Boolean), (it, i) => it.sep ? raw('<hr>') : it.head ? h`<div class="ph">${it.head}</div>`
    : it.href ? h`<a href="${it.href}" target="${it.target || '_blank'}" rel="noopener" data-i="${i}" class="${it.tone || ''}">${it.icon ? icon(it.icon, 17) : ''}<span class="grow">${it.label}</span></a>`
    : h`<button data-i="${i}" class="${it.tone || ''}" role="menuitem">${it.svg ? raw(it.svg) : it.icon ? icon(it.icon, 17) : ''}<span class="grow">${it.label}</span>${it.hint ? h`<span class="xs faint">${it.hint}</span>` : ''}</button>`));
  document.body.appendChild(p);
  const r = anchor.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
  let x = Math.min(r.right - pw, innerWidth - pw - 12); x = Math.max(12, x);
  let y = r.bottom + 6; if (y + ph > innerHeight - 12) y = Math.max(12, r.top - ph - 6);
  p.style.left = x + 'px'; p.style.top = y + 'px';
  const list = items.filter(Boolean);
  const end = () => { p.remove(); document.removeEventListener('mousedown', off, true); removeEventListener('scroll', away); removeEventListener('keydown', esc, true); };
  const off = e => { if (!p.contains(e.target)) end(); }, y0 = scrollY, away = () => { if (Math.abs(scrollY - y0) > 24) end(); }, esc = e => { if (e.key === 'Escape') { e.stopPropagation(); end(); } };
  setTimeout(() => { if (!p.isConnected) return; document.addEventListener('mousedown', off, true); addEventListener('scroll', away, { passive: true }); addEventListener('keydown', esc, true); }, 0);
  p.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; const it = list[+b.dataset.i]; end(); if (it && it.fn) it.fn(); });
  return p;
};

/* ---------- date & time picker ----------
   await UI.pickDateTime({value: ms|null, title, date:true, time:true, min: ms, presets:[{label, ms}]}) → ms | null (cleared) | undefined (cancel)
   Field helper: UI.dtField({name, value, label, placeholder, time:true, clear:true}) inside a form; after render call UI.wire(root).
   Read the value with AX.f.read(form)[name] → ms number or null. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
UI.pickDateTime = (o = {}) => new Promise(res => {
  const wantTime = o.time !== false, wantDate = o.date !== false;
  const now = new Date();
  let cur = o.value ? new Date(o.value) : null;
  let sel = cur ? new Date(cur) : (() => { const d = new Date(); d.setSeconds(0, 0); if (wantTime) { d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5); } else d.setHours(0, 0, 0, 0); return d; })();
  let view = new Date(sel.getFullYear(), sel.getMonth(), 1);
  let done = false;
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const WDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const summary = () => { const H = sel.getHours();
    return h`<div class="dx-d"><span class="dx-l">${icon('calendar', 14)} ${WDAY[sel.getDay()]}</span><b>${sel.getDate()} ${MONTHS[sel.getMonth()].slice(0, 3)} ${sel.getFullYear()}</b></div>${wantTime ? h`<div class="dx-t"><span class="dx-l">${icon('clock', 14)} Time</span><b>${H % 12 || 12}:${String(sel.getMinutes()).padStart(2, '0')}<small>${H >= 12 ? 'PM' : 'AM'}</small></b></div>` : ''}`; };
  const calHtml = () => {
    const y = view.getFullYear(), m = view.getMonth(), first = new Date(y, m, 1), start = (first.getDay() + 6) % 7;
    const days = []; const d0 = new Date(y, m, 1 - start);
    for (let i = 0; i < 42; i++) { const d = new Date(d0); d.setDate(d0.getDate() + i); days.push(d); }
    const minDay = o.min ? new Date(new Date(o.min).setHours(0, 0, 0, 0)) : null;
    return h`<div class="cal-h"><b>${MONTHS[m]} ${y}</b><button class="ibtn sm line" data-nav="-1" aria-label="Previous month">${icon('chevL', 16)}</button><button class="ibtn sm line" data-nav="1" aria-label="Next month">${icon('chevR', 16)}</button></div>
      <div class="cal-g">${join(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'], x => h`<span class="dw">${x}</span>`)}${join(days, d => h`<button type="button" data-day="${d.getTime()}" class="${d.getMonth() !== m ? 'o' : ''} ${sameDay(d, now) ? 'td' : ''} ${sameDay(d, sel) ? 'on' : ''}" ${minDay && d < minDay ? raw('disabled') : ''}>${d.getDate()}</button>`)}</div>`;
  };
  // time = three scroll wheels (hour · minute · AM/PM) on a 3D drum; each wheel turns on its own and snaps to a row
  const IH = 44, LOOP = 7;            // row height (px); hour and minute lists repeat so they turn round without an end
  const W = { h: { n: 12, lab: v => String(v || 12).padStart(2, '0'), get: () => sel.getHours() % 12, set: v => sel.setHours(v + (sel.getHours() >= 12 ? 12 : 0)) },
    m: { n: 60, lab: v => String(v).padStart(2, '0'), get: () => sel.getMinutes(), set: v => sel.setMinutes(v) },
    a: { n: 2, lab: v => v ? 'PM' : 'AM', get: () => sel.getHours() >= 12 ? 1 : 0, set: v => { const H = sel.getHours(); if (v && H < 12) sel.setHours(H + 12); if (!v && H >= 12) sel.setHours(H - 12); } } };
  const cyc = k => k === 'a' ? 1 : LOOP;
  const timeHtml = () => {
    const col = k => { const w = W[k], out = []; for (let c = 0; c < cyc(k); c++) for (let v = 0; v < w.n; v++) out.push(h`<li data-v="${v}"><span>${w.lab(v)}</span></li>`);
      return h`<ul class="dx-w dx-w-${k}" data-w="${k}" tabindex="0" role="listbox" aria-label="${k === 'h' ? 'Hour' : k === 'm' ? 'Minute' : 'AM or PM'}">${join(out)}</ul>`; };
    return h`<div class="dx-th"><span class="tl">${icon('clock', 13)} Time</span><span class="dx-hint">Scroll to set</span></div>
      <div class="dx-wh"><i class="dx-band" aria-hidden="true"></i>${col('h')}<span class="dx-col" aria-hidden="true">:</span>${col('m')}${col('a')}</div>`;
  };
  const presets = o.presets || (wantTime ? (() => {
    const at = (dd, H, M) => { const d = new Date(); d.setDate(d.getDate() + dd); d.setHours(H, M, 0, 0); return d.getTime(); };
    return [{ label: 'Now', ms: Date.now() }, { label: 'Today 9 PM', ms: at(0, 21, 0) }, { label: 'Tomorrow 9 AM', ms: at(1, 9, 0) }, { label: 'Tomorrow 6 PM', ms: at(1, 18, 0) }, { label: 'Next week', ms: at(7, 9, 0) }];
  })() : (() => { const at = dd => { const d = new Date(); d.setDate(d.getDate() + dd); d.setHours(0, 0, 0, 0); return d.getTime(); }; return [{ label: 'Today', ms: at(0) }, { label: 'Tomorrow', ms: at(1) }, { label: 'In a week', ms: at(7) }, { label: 'In a month', ms: at(30) }]; })());
  const m = UI.modal({
    title: o.title || (wantTime ? 'Choose date & time' : 'Choose a date'), size: wantTime ? 'wide' : 'narrow',
    body: h`<div class="dx"><div class="dtp-sum dx-sum" id="dsum">${summary()}</div>
      <div class="dtp-q dx-q">${join(presets, (p, i) => h`<button type="button" data-p="${i}">${icon(i === 0 ? 'zap' : 'clock', 13)}${p.label}</button>`)}</div>
      <div class="dtp" style="${wantTime ? '' : 'grid-template-columns:minmax(0,1fr)'}"><div class="cal" id="dcal">${wantDate ? calHtml() : ''}</div>${wantTime ? h`<div class="tim" id="dtim">${timeHtml()}</div>` : ''}</div></div>`,
    foot: h`${o.clear !== false && cur ? h`<button class="btn ghost danger" id="dclr">${icon('trash', 15)} Clear</button>` : ''}<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" id="dok">${icon('check', 16)} Set</button>`,
    onClose() { if (!done) res(undefined); },
    onOpen(el, close) {
      const wheels = wantTime ? [...el.querySelectorAll('.dx-w')].map(ul => wheel(ul)) : [];
      const redraw = (moved) => {
        AX.set(el.querySelector('#dsum'), summary());
        if (wantDate) AX.set(el.querySelector('#dcal'), calHtml());
        if (moved) wheels.forEach(w => w.to(true));               // a preset changed the time: turn the wheels to it
      };
      function wheel(ul) {
        const k = ul.dataset.w, w = W[k], items = ul.children, mid = Math.floor(cyc(k) / 2) * w.n;
        let last = -1, user = false, raf = 0, idle = 0;
        const buzz = () => { if (user) try { navigator.vibrate && navigator.vibrate(5); } catch (e) {} };
        const paint = () => { raf = 0;
          const c = ul.scrollTop / IH, i0 = Math.max(0, Math.floor(c) - 4), i1 = Math.min(items.length - 1, Math.ceil(c) + 4);
          for (let i = i0; i <= i1; i++) { const d = i - c, a = Math.max(-80, Math.min(80, d * 21)), sp = items[i].firstChild;   // the row stays put (it is what snaps); its label turns
            const y = 120 * Math.sin(a * Math.PI / 180) - d * IH;                                                                 // rows bunch up toward the drum's edges
            sp.style.transform = 'translateY(' + y.toFixed(1) + 'px) perspective(260px) rotateX(' + (-a).toFixed(2) + 'deg)';
            sp.style.opacity = Math.max(.1, 1 - Math.abs(d) * .3).toFixed(3); }
          const n = Math.round(c); if (n !== last) { if (items[last]) items[last].classList.remove('on'); if (items[n]) items[n].classList.add('on'); if (last !== -1) buzz(); last = n; } };
        const settle = () => {
          const n = Math.max(0, Math.min(items.length - 1, Math.round(ul.scrollTop / IH))), v = n % w.n;
          if (Math.abs(ul.scrollTop - n * IH) > 1) return;                 // still gliding to its row
          if (cyc(k) > 1 && Math.floor(n / w.n) !== Math.floor(cyc(k) / 2)) { ul.scrollTop = (mid + v) * IH; }   // back to the middle copy, unseen
          if (w.get() !== v) { w.set(v); AX.set(el.querySelector('#dsum'), summary()); }
          user = false;
        };
        ul.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(paint); clearTimeout(idle); idle = setTimeout(settle, 130); }, { passive: true });
        ['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach(t => ul.addEventListener(t, () => { user = true; }, { passive: true }));
        ul.addEventListener('click', e => { const li = e.target.closest('li'); if (!li) return; user = true; ul.scrollTo({ top: [...items].indexOf(li) * IH, behavior: 'smooth' }); });
        ul.addEventListener('keydown', e => { const s = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!s) return; e.preventDefault(); ul.scrollBy({ top: s * IH, behavior: 'smooth' }); });
        const to = (smooth) => { const v = w.get(), cur = Math.round(ul.scrollTop / IH), base = cyc(k) > 1 && smooth ? cur - (cur % w.n) : mid;
          let t = base + v; if (smooth && cyc(k) > 1) { if (t - cur > w.n / 2) t -= w.n; if (cur - t > w.n / 2) t += w.n; }
          ul.scrollTo({ top: t * IH, behavior: smooth ? 'smooth' : 'auto' }); paint(); };
        return { to };
      }
      if (wantTime) requestAnimationFrame(() => wheels.forEach(w => w.to(false)));
      el.addEventListener('click', e => {
        const t = e.target.closest('button'); if (!t || t.closest('.dx-w')) return;
        if (t.dataset.nav) { view.setMonth(view.getMonth() + Number(t.dataset.nav)); redraw(false); return; }
        if (t.dataset.day) { const d = new Date(Number(t.dataset.day)); sel.setFullYear(d.getFullYear(), d.getMonth(), d.getDate()); if (d.getMonth() !== view.getMonth()) view = new Date(d.getFullYear(), d.getMonth(), 1); redraw(false); return; }
        if (t.dataset.p) { sel = new Date(presets[+t.dataset.p].ms); if (wantTime) sel.setSeconds(0, 0); view = new Date(sel.getFullYear(), sel.getMonth(), 1); redraw(true); return; }
      });
      el.querySelector('#dok').onclick = () => { done = true; res(sel.getTime()); close(true); };
      const c = el.querySelector('#dclr'); if (c) c.onclick = () => { done = true; res(null); close(true); };
    }
  });
});
UI.dtField = (o) => h`<div class="fld ${o.full ? 'full' : ''}">${o.label ? h`<label>${o.label}</label>` : ''}
  <button type="button" class="dtf" data-dtf="${o.name}" data-time="${o.time === false ? '0' : '1'}" data-clear="${o.clear === false ? '0' : '1'}" data-title="${o.title || ''}" data-ph="${o.placeholder || 'Not set'}" data-min="${o.min || ''}">
    ${icon(o.time === false ? 'calendar' : 'clock')}<span class="v ${o.value ? '' : 'ph'}">${o.value ? (o.time === false ? AX.fmt.day(o.value) + ', ' + new Date(Number(o.value)).getFullYear() : AX.fmt.dt(o.value)) : (o.placeholder || 'Not set')}</span>
    <span class="x ${o.value && o.clear !== false ? '' : 'hide'}" data-x="1" title="Clear">${icon('x', 14)}</span></button>
  <input type="hidden" name="${o.name}" value="${o.value || ''}">${o.hint ? h`<div class="hint">${o.hint}</div>` : ''}</div>`;
UI.setDt = (btn, ms) => {
  const inp = btn.parentElement.querySelector('input[name="' + btn.dataset.dtf + '"]');
  inp.value = ms ? String(ms) : '';
  const v = btn.querySelector('.v'), time = btn.dataset.time !== '0';
  v.textContent = ms ? (time ? AX.fmt.dt(ms) : AX.fmt.day(ms) + ', ' + new Date(ms).getFullYear()) : btn.dataset.ph;
  v.classList.toggle('ph', !ms);
  btn.querySelector('.x').classList.toggle('hide', !(ms && btn.dataset.clear !== '0'));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
};
// enhance fields inside root (date pickers, password eyes)
UI.wire = (root) => {
  if (!root || root.__wired) return; root.__wired = true;
  root.addEventListener('click', async e => {
    const x = e.target.closest('.dtf [data-x]');
    if (x) { e.preventDefault(); e.stopPropagation(); UI.setDt(x.closest('.dtf'), null); return; }
    const b = e.target.closest('.dtf'); if (b) {
      e.preventDefault();
      const cur = b.parentElement.querySelector('input[type=hidden]').value;
      const v = await UI.pickDateTime({ value: cur ? Number(cur) : null, time: b.dataset.time !== '0', clear: b.dataset.clear !== '0', title: b.dataset.title || undefined, min: b.dataset.min ? Number(b.dataset.min) : undefined });
      if (v !== undefined) UI.setDt(b, v);
      return;
    }
    const eye = e.target.closest('[data-eye]'); if (eye) { const i = eye.parentElement.querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; AX.set(eye, icon(i.type === 'password' ? 'eye' : 'eyeOff', 17)); }
  });
};

/* ---------- form helpers ---------- */
const F = AX.f = {};
const attrs = o => raw([o.required ? 'required' : '', o.max ? 'maxlength="' + Number(o.max) + '"' : '', o.min != null && o.type === 'number' ? 'min="' + Number(o.min) + '"' : '', o.step ? 'step="' + AX.esc(o.step) + '"' : '', o.inputmode ? 'inputmode="' + AX.esc(o.inputmode) + '"' : '', o.auto ? 'autocomplete="' + AX.esc(o.auto) + '"' : '', o.disabled ? 'disabled' : '', o.readonly ? 'readonly' : '', o.pattern ? 'pattern="' + AX.esc(o.pattern) + '"' : ''].filter(Boolean).join(' '));
F.input = o => h`<div class="fld ${o.full ? 'full' : ''}">${o.label ? h`<label for="f-${o.name}">${o.label}</label>` : ''}${o.type === 'password' ? h`<div class="inp-wrap"><input class="inp" id="f-${o.name}" name="${o.name}" type="password" value="${o.value == null ? '' : o.value}" placeholder="${o.placeholder || ''}" ${attrs(o)} style="padding-right:46px"><button type="button" class="ibtn sm suffix" data-eye aria-label="Show password">${icon('eye', 17)}</button></div>` : h`<input class="inp" id="f-${o.name}" name="${o.name}" type="${o.type || 'text'}" value="${o.value == null ? '' : o.value}" placeholder="${o.placeholder || ''}" ${attrs(o)}>`}${o.hint ? h`<div class="hint">${o.hint}</div>` : ''}<div class="err" data-err="${o.name}"></div></div>`;
F.textarea = o => h`<div class="fld ${o.full ? 'full' : ''}">${o.label ? h`<label for="f-${o.name}">${o.label}</label>` : ''}<textarea class="inp" id="f-${o.name}" name="${o.name}" rows="${o.rows || 4}" placeholder="${o.placeholder || ''}" ${attrs(o)}>${o.value == null ? '' : o.value}</textarea>${o.hint ? h`<div class="hint">${o.hint}</div>` : ''}<div class="err" data-err="${o.name}"></div></div>`;
F.select = o => h`<div class="fld ${o.full ? 'full' : ''}">${o.label ? h`<label for="f-${o.name}">${o.label}</label>` : ''}<select class="inp" id="f-${o.name}" name="${o.name}" ${attrs(o)}>${join(o.options, x => { const v = typeof x === 'object' ? x.value : x, l = typeof x === 'object' ? x.label : x; return h`<option value="${v}" ${String(v) === String(o.value == null ? '' : o.value) ? raw('selected') : ''}>${l}</option>`; })}</select>${o.hint ? h`<div class="hint">${o.hint}</div>` : ''}<div class="err" data-err="${o.name}"></div></div>`;
F.switch = o => h`<label class="sw ${o.full ? 'full' : ''}"><input type="checkbox" name="${o.name}" ${o.value ? raw('checked') : ''} ${o.disabled ? raw('disabled') : ''}><i></i><span>${o.label}${o.hint ? h`<span class="xs mut" style="display:block">${o.hint}</span>` : ''}</span></label>`;
F.check = o => h`<label class="check ${o.full ? 'full' : ''}"><input type="checkbox" name="${o.name}" ${o.value ? raw('checked') : ''}><span>${o.label}${o.hint ? h`<span class="xs mut" style="display:block">${o.hint}</span>` : ''}</span></label>`;
F.seg = o => h`<div class="seg" data-seg="${o.name}" role="tablist">${join(o.options, x => { const v = typeof x === 'object' ? x.value : x, l = typeof x === 'object' ? x.label : x; return h`<button type="button" class="${String(v) === String(o.value) ? 'on' : ''}" data-v="${v}">${l}</button>`; })}<input type="hidden" name="${o.name}" value="${o.value == null ? '' : o.value}"></div>`;
// read every named field of a form/element → object (numbers stay strings, except date fields → ms or null; checkboxes → bool)
F.read = (root) => {
  const o = {};
  root.querySelectorAll('[name]').forEach(el => {
    const n = el.name; if (!n) return;
    if (el.type === 'checkbox') o[n] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[n] = el.value; }
    else if (el.type === 'hidden' && el.parentElement && el.parentElement.querySelector('.dtf')) o[n] = el.value ? Number(el.value) : null;
    else o[n] = el.value;
  });
  return o;
};
F.error = (root, name, msg) => {
  const e = root.querySelector('[data-err="' + name + '"]'), i = root.querySelector('[name="' + name + '"]');
  if (e) e.textContent = msg || '';
  if (i) { i.classList.toggle('bad', !!msg); if (msg) i.focus(); }
};
F.clearErrors = root => root.querySelectorAll('[data-err]').forEach(e => { e.textContent = ''; const i = root.querySelector('[name="' + e.dataset.err + '"]'); if (i) i.classList.remove('bad'); });
// segmented controls inside root
F.wireSeg = (root, onChange) => root.addEventListener('click', e => {
  const b = e.target.closest('.seg[data-seg] button'); if (!b) return;
  const s = b.parentElement; s.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  const i = s.querySelector('input[type=hidden]'); if (i) i.value = b.dataset.v;
  if (onChange) onChange(s.dataset.seg, b.dataset.v);
});
// a button that shows a spinner while the promise runs
UI.busy = async (btn, fn) => {
  if (!btn) return fn();
  const old = btn.innerHTML; btn.classList.add('busy'); btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span>' + (btn.dataset.busy ? '<span>' + AX.esc(btn.dataset.busy) + '</span>' : '');
  try { return await fn(); } finally { if (btn.isConnected) { btn.innerHTML = old; btn.classList.remove('busy'); btn.disabled = false; } }
};

/* ---------- display pieces ---------- */
UI.avatar = (name, seed, cls) => h`<span class="av ${cls || ''}" style="--c:${AX.u.hue(seed || name)}" aria-hidden="true">${AX.u.initials(name)}</span>`;
UI.pill = (text, tone, dot) => h`<span class="pill ${tone || ''}">${dot ? raw('<span class="d"></span>') : ''}${text}</span>`;
UI.kpi = o => {
  const tag = o.go ? 'a' : 'div';
  const inner = h`<div class="k-l">${o.icon ? icon(o.icon, 16) : ''}<span>${o.label}</span></div><div class="k-v">${o.value}</div><div class="k-f">${o.delta != null ? h`<span class="${o.delta >= 0 ? 'up' : 'down'}">${o.delta >= 0 ? '▲' : '▼'} ${Math.abs(o.delta)}${o.deltaUnit || '%'}</span>` : ''}<span>${o.foot || ''}</span></div>`;
  return tag === 'a' ? h`<a class="kpi glass ${o.tone || ''} ${o.hero ? 'hero' : ''}" href="${o.go}">${inner}</a>` : h`<div class="kpi glass ${o.tone || ''} ${o.hero ? 'hero' : ''}">${inner}</div>`;
};
UI.empty = o => h`<div class="empty ${o.tone || ''}"><div class="e-ic">${icon(o.icon || 'inbox', 26)}</div><h4>${o.title}</h4>${o.text ? h`<p class="sm" style="max-width:46ch">${o.text}</p>` : ''}${o.action || ''}</div>`;
UI.errorBox = (r, what) => h`<div class="card" data-err>${UI.empty({ tone: 'bad', icon: 'alert', title: r && r.error === 'forbidden' ? 'No access' : 'Could not load', text: AX.errText(r, what), action: h`<button class="btn sm" data-act="retry">${icon('refresh', 15)} Try again</button>` })}</div>`;
UI.noAccess = (what) => h`<div class="card">${UI.empty({ tone: 'lock', icon: 'lock', title: 'No access', text: 'Your team account cannot open ' + (what || 'this part') + '. Ask the owner to give you access.' })}</div>`;
UI.skeleton = (n = 4, kind = 'line') => kind === 'kpi' ? h`<div class="kpis">${join(Array(n).fill(0), () => raw('<div class="skel box"></div>'))}</div>` : h`<div class="card">${join(Array(n).fill(0), (x, i) => raw('<div class="skel line" style="width:' + (92 - (i * 13) % 40) + '%"></div>'))}</div>`;
UI.copyBtn = (text, label) => h`<button class="btn xs ghost" data-copy="${text}" title="Copy">${icon('copy', 13)}${label ? h`<span>${label}</span>` : ''}</button>`;
document.addEventListener('click', async e => { const b = e.target.closest('[data-copy]'); if (!b) return; e.preventDefault(); if (await AX.u.copy(b.dataset.copy)) UI.toast('Copied'); });

/* ---------- tooltips: any [data-tip] shows its text on hover (computers) or on tap (phones) ---------- */
let TIP = null;
const tipHide = () => { if (TIP) { TIP.remove(); TIP = null; } };
const tipShow = el => {
  tipHide(); const t = el.getAttribute('data-tip'); if (!t) return;
  TIP = document.createElement('div'); TIP.className = 'ax-tip'; TIP.setAttribute('role', 'tooltip'); TIP.textContent = t; TIP._for = el; document.body.appendChild(TIP);
  const r = el.getBoundingClientRect(), w = TIP.offsetWidth, hh = TIP.offsetHeight;
  const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)); let y = r.top - hh - 8; if (y < 8) y = r.bottom + 8;
  TIP.style.left = x + 'px'; TIP.style.top = y + 'px';
};
UI.tipHide = tipHide;
document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const el = e.target.closest && e.target.closest('[data-tip]'); if (el) { if (!TIP || TIP._for !== el) tipShow(el); } else tipHide(); });
document.addEventListener('click', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (!el) return tipHide(); if (el.classList.contains('ph-tip')) e.preventDefault(); if (TIP && TIP._for === el && el.classList.contains('ph-tip')) tipHide(); else tipShow(el); }, true);
addEventListener('scroll', tipHide, { passive: true, capture: true }); addEventListener('hashchange', tipHide);

/* ---------- charts (SVG, no library) ---------- */
UI.chart = {
  // bars([{label, value, title}], {money:true, height}) — gridlines, a max label, values on few bars, tap / hover tip on every bar
  bars(data, o = {}) {
    const max = Math.max(1, ...data.map(d => d.value || 0)), fv = v => o.money ? AX.fmt.inr(v) : AX.fmt.num(v);
    const tot = data.reduce((s, d) => s + (d.value || 0), 0), avg = data.length ? tot / data.length : 0;
    // o.pick: bars are buttons (data-act=o.act || 'pick', data-pick="<index>", wire with AX.act(root, {pick(el){…}})); o.sel: index shown as selected
    // many bars: label only every few bars (counted from the newest) and the selected one, so labels never overlap
    const n = data.length, step = n > 16 ? Math.ceil(n / 8) : 1, vals = n <= 12;
    const showL = i => step === 1 || (o.sel != null && o.sel >= 0 ? (i === o.sel || (Math.abs(i - o.sel) > 1 && (n - 1 - i) % step === 0)) : (n - 1 - i) % step === 0);
    // gridlines sit behind the bars, at the same height as the bars they stand for; their numbers get a gutter of their own on the right
    const at = f => 'bottom:calc(var(--bb) + (100% - var(--bb) - var(--bt)) * ' + f.toFixed(4) + ')', gw = Math.max(26, Math.round(fv(max).length * 6.6 + 10));
    return h`<div class="chartw"><div class="bars ${o.pick ? 'pickable' : ''} ${step > 1 ? 'dense' : ''}" style="height:${o.height || 150}px;--gw:${gw}px" ${o.pick ? '' : raw('role="img"')} aria-label="${o.label || 'Bar chart'}">
      <span class="gl" style="${at(1)}"><i>${fv(max)}</i></span><span class="gl" style="${at(.5)}"><i>${fv(Math.round(max / 2))}</i></span>${avg ? h`<span class="gl avg" style="${at(avg / max)}" data-tip="Average ${fv(Math.round(avg))}"></span>` : ''}
      ${join(data, (d, i) => { const t = d.title || (d.label + ': ' + fv(d.value)); const inner = h`<div class="bv ${d.value ? '' : 'zero'}" style="height:${d.value ? Math.max(4, Math.round(d.value * 100 / max)) : 3}%">${vals && d.value ? h`<b class="bval">${o.money ? AX.fmt.inr(d.value).replace('₹', '') : AX.fmt.num(d.value)}</b>` : ''}</div><span class="bl ${showL(i) ? '' : 'hid'}">${d.label}</span>`;
      return o.pick ? h`<button type="button" class="bc ${o.sel === i ? 'sel' : ''}" data-act="${o.act || 'pick'}" data-pick="${i}" ${o.tip === false ? '' : h`data-tip="${t}"`} aria-label="${t}" aria-pressed="${o.sel === i ? 'true' : 'false'}">${inner}</button>` : h`<div class="bc" data-tip="${t}">${inner}</div>`; })}</div>
      ${o.foot === false ? '' : h`<div class="chart-f"><span>Total <b>${fv(tot)}</b></span><span>Average <b>${fv(Math.round(avg))}</b></span><span>Best <b>${fv(max === 1 && !tot ? 0 : max)}</b></span></div>`}</div>`;
  },
  // spark([numbers], {w,h,color})
  spark(vals, o = {}) {
    const w = o.w || 120, hh = o.h || 36, n = vals.length; if (!n) return '';
    const mx = Math.max(...vals), mn = Math.min(...vals), rg = mx - mn || 1;
    const pts = vals.map((v, i) => [n === 1 ? w : i * w / (n - 1), hh - 3 - (v - mn) * (hh - 6) / rg]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    return raw(`<svg class="chart" viewBox="0 0 ${w} ${hh}" width="${w}" height="${hh}" preserveAspectRatio="none" aria-hidden="true"><path d="${d} L${w} ${hh} L0 ${hh}Z" fill="${o.fill || 'var(--pri-soft)'}"/><path d="${d}" fill="none" stroke="${o.color || 'var(--pri)'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
  },
  // area chart with axis labels: area([{label, value}], {money})
  area(data, o = {}) {
    const w = 640, hh = o.height || 180, pad = 26, n = data.length; if (!n) return '';
    const mx = Math.max(1, ...data.map(d => d.value || 0));
    const x = i => pad + (n === 1 ? (w - pad * 2) / 2 : i * (w - pad * 2) / (n - 1)), y = v => hh - 22 - (v || 0) * (hh - 40) / mx;
    const line = data.map((d, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(d.value).toFixed(1)).join(' ');
    const step = Math.ceil(n / 7);
    const id = 'g' + AX.u.uid();
    return raw(`<svg class="chart" viewBox="0 0 ${w} ${hh}" role="img" aria-label="${AX.esc(o.label || 'Chart')}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--pri)" stop-opacity=".32"/><stop offset="1" stop-color="var(--pri)" stop-opacity="0"/></linearGradient></defs>`
      + [0, .5, 1].map(f => `<line class="axis" x1="${pad}" x2="${w - pad}" y1="${(hh - 22 - f * (hh - 40)).toFixed(1)}" y2="${(hh - 22 - f * (hh - 40)).toFixed(1)}" stroke-dasharray="${f ? '3 4' : ''}"/>`).join('')
      + `<path d="${line} L${x(n - 1).toFixed(1)} ${hh - 22} L${x(0).toFixed(1)} ${hh - 22}Z" fill="url(#${id})"/><path d="${line}" fill="none" stroke="var(--pri)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`
      + data.map((d, i) => { const tip = AX.esc(d.label + ': ' + (o.money ? AX.fmt.inr(d.value) : AX.fmt.num(d.value))), cw = (w - pad * 2) / Math.max(1, n - 1); return `<g class="pt" data-tip="${tip}"><rect x="${(x(i) - cw / 2).toFixed(1)}" y="0" width="${cw.toFixed(1)}" height="${hh - 22}" fill="transparent"/><line class="cross" x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="8" y2="${hh - 22}"/><circle cx="${x(i).toFixed(1)}" cy="${y(d.value).toFixed(1)}" r="3.2" fill="var(--solid)" stroke="var(--pri)" stroke-width="2"/></g>`; }).join('')
      + data.map((d, i) => i % step === 0 || i === n - 1 ? `<text x="${x(i).toFixed(1)}" y="${hh - 4}" text-anchor="middle">${AX.esc(d.label)}</text>` : '').join('')
      + `<text x="${pad}" y="12">${AX.esc(o.money ? AX.fmt.inr(mx) : AX.fmt.num(mx))}</text><text x="${pad}" y="${(hh - 22 - .5 * (hh - 40) - 4).toFixed(1)}">${AX.esc(o.money ? AX.fmt.inr(Math.round(mx / 2)) : AX.fmt.num(Math.round(mx / 2)))}</text></svg>`);
  },
  // line([{name, color, data:[{label, value}]}], {money, height, label, area:true}) — smooth lines, y axis with nice steps,
  // a tap / hover band per point that shows every series, and a legend when there is more than one line
  line(series, o = {}) {
    series = (series || []).filter(s => s && s.data && s.data.length); if (!series.length) return '';
    const fv = v => o.money ? AX.fmt.inr(v) : AX.fmt.num(v);
    const ph = !!o.compact, w = ph ? 350 : 640, hh = o.height || 220, pl = ph ? 40 : 52, pr = ph ? 14 : 10, pt = 12, pb = 26, n = series[0].data.length, base = hh - pb;
    // y axis: 4 equal steps of a round size (1, 2, 5 × 10ⁿ), never below 1, so every label is a distinct whole number
    const raw0 = Math.max(0, ...series.flatMap(s => s.data.map(d => d.value || 0))), q = Math.max(1, raw0 / 4), mag = Math.pow(10, Math.floor(Math.log10(q))), f = q / mag;
    const mx = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag * 4;
    const x = i => pl + (n === 1 ? (w - pl - pr) / 2 : i * (w - pl - pr) / (n - 1)), y = v => base - (v || 0) * (base - pt) / mx;
    const cl = v => Math.max(pt, Math.min(base, v));
    const path = d => { const P = d.map((p, i) => [x(i), y(p.value)]); if (P.length < 3) return P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
      let s = 'M' + P[0][0].toFixed(1) + ' ' + P[0][1].toFixed(1);
      for (let i = 0; i < P.length - 1; i++) { const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
        s += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${cl(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${cl(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`; }
      return s; };
    const COL = ['var(--pri)', 'var(--ok)', 'var(--warn)', 'var(--info)'], col = (s, i) => s.color || COL[i % COL.length];
    const id = 'l' + AX.u.uid(), step = Math.max(1, Math.ceil(n / (o.ticks || (ph ? 5 : 7))));
    const grid = [0, .25, .5, .75, 1].map(f => { const yy = (base - f * (base - pt)).toFixed(1); return `<line class="axis" x1="${pl}" x2="${w - pr}" y1="${yy}" y2="${yy}" stroke-dasharray="${f ? '3 4' : ''}"/><text x="${pl - 8}" y="${(+yy + 3.5).toFixed(1)}" text-anchor="end">${AX.esc(f ? (o.money && ph ? '₹' + (mx * f >= 1000 ? +(mx * f / 1000).toFixed(1) + 'k' : Math.round(mx * f)) : o.money ? AX.fmt.inr(Math.round(mx * f)) : AX.fmt.num(Math.round(mx * f))) : '0')}</text>`; }).join('');
    const area = o.area === false ? '' : `<path d="${path(series[0].data)} L${x(n - 1).toFixed(1)} ${base} L${x(0).toFixed(1)} ${base}Z" fill="url(#${id})"/>`;
    const lines = series.map((s, si) => `<path d="${path(s.data)}" fill="none" stroke="${col(s, si)}" stroke-width="${si ? 2 : 2.4}" stroke-linejoin="round" stroke-linecap="round"${s.dash ? ' stroke-dasharray="5 5"' : ''}/>`).join('');
    const cw = (w - pl - pr) / Math.max(1, n - 1);
    const pts = series[0].data.map((d, i) => { const tip = AX.esc(d.label + ' · ' + series.map(s => (series.length > 1 ? s.name + ' ' : '') + fv((s.data[i] || {}).value || 0)).join(' · '));
      return `<g class="pt" ${o.tip === false ? '' : `data-tip="${tip}"`}><rect x="${(x(i) - cw / 2).toFixed(1)}" y="0" width="${cw.toFixed(1)}" height="${base}" fill="transparent"/><line class="cross" x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${pt}" y2="${base}"/>${series.map((s, si) => `<circle cx="${x(i).toFixed(1)}" cy="${y((s.data[i] || {}).value).toFixed(1)}" r="${n > (ph ? 14 : 40) ? 0 : 3}" fill="var(--solid)" stroke="${col(s, si)}" stroke-width="2"/>`).join('')}</g>`; }).join('');
    const xl = series[0].data.map((d, i) => (n - 1 - i) % step === 0 ? `<text x="${x(i).toFixed(1)}" y="${hh - 6}" text-anchor="${ph && i === n - 1 && n > 1 ? 'end' : 'middle'}">${AX.esc(d.label)}</text>` : '').join('');
    const svg = `<svg class="chart lchart" viewBox="0 0 ${w} ${hh}" role="img" aria-label="${AX.esc(o.label || 'Line chart')}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col(series[0], 0)}" stop-opacity=".18"/><stop offset="1" stop-color="${col(series[0], 0)}" stop-opacity="0"/></linearGradient></defs>${grid}${area}${lines}${pts}${xl}</svg>`;
    return h`${raw(svg)}${series.length > 1 || o.legend ? h`<div class="legend">${join(series, (s, i) => h`<span><i style="background:${col(s, i)}"></i>${s.name}</span>`)}</div>` : ''}`;
  },
  // donut([{label, value, color}], {size, center})
  donut(parts, o = {}) {
    const s = o.size || 132, r = s / 2 - 10, c = 2 * Math.PI * r, tot = parts.reduce((a, p) => a + (p.value || 0), 0);
    let off = 0;
    const segs = tot ? parts.filter(p => p.value).map(p => { const len = p.value / tot * c; const el = `<circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="none" stroke="${p.color}" stroke-width="14" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${s / 2} ${s / 2})"><title>${AX.esc(p.label)}: ${p.value}</title></circle>`; off += len; return el; }).join('') : '';
    return raw(`<svg class="chart" viewBox="0 0 ${s} ${s}" width="${s}" height="${s}" role="img" aria-label="${AX.esc(o.label || 'Breakdown')}"><circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="none" stroke="var(--hover)" stroke-width="14"/>${segs}<text x="50%" y="48%" text-anchor="middle" style="font-family:var(--font-display);font-size:24px;font-weight:600;fill:var(--tx)">${AX.esc(o.center != null ? o.center : tot)}</text><text x="50%" y="64%" text-anchor="middle" style="font-size:11px">${AX.esc(o.sub || '')}</text></svg>`);
  }
};
})();
