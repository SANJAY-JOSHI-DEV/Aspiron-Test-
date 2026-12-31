/* =====================================================================
   Buttons without code in the page (security: the page's CSP runs no inline code, so text that slips into the page can never run).
   A button carries only WHAT to do, as text:   <button data-click="closeModal();openTest('ID')">
   data-click, data-input, data-change, data-keydown (and the others in EV) hold one or more steps with ; between them. A step is
     name(plain values)   a function from the CALLS list below, or one added with ACT({name(a,b){…}})
                          plain values: 'text' "text" 12 true false null, and this, event, this.value
     nav('#/page')        open a page of this app
     stop | prevent       event.stopPropagation() | event.preventDefault()
     self | enter         go on only when the tap was on this element itself | only for the Enter key
   Nothing else is understood and nothing is ever run as code (no eval). New button: use a name from the list, or add one.
   Checked by tests/e2e/acts.js (every button in the app files is understood and its name exists).
   ===================================================================== */
(function () {
'use strict';
const EV = ['click', 'input', 'change', 'keydown', 'scroll', 'touchstart', 'touchend', 'mouseenter', 'mouseleave'], SEL = EV.map(e => '[data-' + e + ']').join(',');
const CALLS = new Set(`
addCal alertToggle annMarkRead au3Tab authForgot authGoogleTap authLink authNewPw authPass authRequest authResend authSignup authSwitch bmPick
bmRemove bmSession bmTag cdDel cdEdit cdSave cdU closeModal clr devAsk doLogin doRequest doSignOut doneResult  filterSeries finish gAsk gClr
gFinish gGo gMarkNext gPalT gSaveNext gSel genCreate genDel genMove genRetake genStart go goSec histRev insGo insStep installApp jumpQ lbGo lbScroll
login lpAppClose lpGo lpHelp lpHome lpInstall lpLogin lpMenu lpTheme lpTop markNext meMobileSave meMobileSheet meSave medChoose medSheet mkDone mkKind
mkMore mkPick mkReset mkSec mkSession mkShow myDevices noteEdit noteSave npAskYes npRetry npToggle openAbout openAnn openFile openLook openMenu
openPdf openProfile openReview openSettings openTerms openTest pal pfPhoto pfRmPhoto pfSaveAll pmGo pmPick promoAuto promoGo promoScroll qbCont qbGo
qbPick qbReset qbStart qbStop rTab reportQ retryPend rfShare rfWa route rsClose rsMaster rsPick rvDel rvOpen rvSave rvSet saveNext sel sendReport
setAccent setFilter setMode setSecF setupDo shareSeries signOut sndToggle startTest submitAsk supCopy supportSheet suspCheck suspOut teachRv toggleBM
toolMarks toolTimer trkAddTask trkAddWeek trkAskOk trkCarry trkDelSubj trkDelTask trkDelWeek trkEditTask trkFlt trkGoal trkGrowth trkMenu trkQuick
trkRename trkResetAll trkResetWeek trkSel trkSubjModal trkSubjOk trkSwitch trkTargets trkTog trkUndo trkWeeks tsAsk tsBuy tsDemo tsExplore tsPick
tsSoon viewMistakes viewRefer vxTap xTab xgStay xgSubmitNow
`.split(/\s+/).filter(Boolean));
const OWN = Object.create(null);
const FLAG = { stop: (el, e) => { e.stopPropagation(); }, prevent: (el, e) => { e.preventDefault(); }, self: (el, e) => e.target === el, enter: (el, e) => e.key === 'Enter' };
const REF = { 'this': el => el, 'event': (el, e) => e, 'this.value': el => el.value };
// one step at the start of s:  name  or  name( … )
const NAME = /^\s*([A-Za-z_$][\w$]*)\s*/;
const VAL = /^\s*(?:'((?:[^'\\]|\\.)*)'|("(?:[^"\\]|\\.)*")|(-?\d+(?:\.\d+)?)|(true|false|null)|(this\.value|this|event))\s*/;
const seen = new Map();
function parse(src) {
  let r = seen.get(src); if (r) return r;
  let s = src; r = [];
  const bad = () => { throw new Error('not understood: ' + src.slice(0, 120)); };
  while (s.trim()) {
    const m = NAME.exec(s) || bad(); s = s.slice(m[0].length);
    const step = { n: m[1], a: null };
    if (s[0] === '(') {
      step.a = []; s = s.slice(1);
      if (/^\s*\)/.test(s)) s = s.replace(/^\s*\)/, '');
      else for (;;) {
        const v = VAL.exec(s) || bad(); s = s.slice(v[0].length);
        step.a.push(v[1] !== undefined ? { v: v[1].replace(/\\(.)/g, '$1') } : v[2] ? { v: JSON.parse(v[2]) } : v[3] ? { v: +v[3] } : v[4] ? { v: v[4] === 'null' ? null : v[4] === 'true' } : { r: REF[v[5]] });
        if (s[0] === ',') { s = s.slice(1); continue; }
        if (s[0] === ')') { s = s.slice(1); break; }
        bad();
      }
    }
    if (step.a ? !(step.n in OWN || CALLS.has(step.n)) : !(step.n in FLAG)) bad();
    r.push(step);
    const e = /^\s*(;|$)/.exec(s) || bad(); s = s.slice(e[0].length);
  }
  if (seen.size > 800) seen.clear();
  seen.set(src, r); return r;
}
function run(e) {
  const el = this, src = el.getAttribute('data-' + e.type); if (!src) return;
  let steps; try { steps = parse(src); } catch (x) { console.error('acts.js', x.message); return; }
  for (const s of steps) {
    if (!s.a) { if (FLAG[s.n](el, e) === false) return; continue; }
    const a = s.a.map(x => x.r ? x.r(el, e) : x.v);
    if (s.n in OWN) OWN[s.n].apply(el, a); else window[s.n](...a);
  }
}
// every element that comes into the page gets its handler as a property, exactly like the old onclick="": a later el.onclick=… still wins
const hook = el => { for (const t of EV) if (el.hasAttribute('data-' + t) && !el['on' + t]) el['on' + t] = run; };
const scan = n => { if (n.nodeType !== 1) return; if (n.matches(SEL)) hook(n); n.querySelectorAll(SEL).forEach(hook); };
new MutationObserver(l => { for (const m of l) m.addedNodes.forEach(scan); }).observe(document, { childList: true, subtree: true });
window.ACT = o => { Object.assign(OWN, o); };
window.ACT.check = src => { const l = parse(src); return l.filter(s => s.a && !(s.n in OWN) && typeof window[s.n] !== 'function').map(s => s.n); };   // for the test
ACT({
  nav(h) { h = String(h); if (h[0] === '#') location.hash = h; },
  openPage(p) { if (p === 'store') location.href = p; },
  openDoc(p) { if (p === 'terms' || p === 'privacy' || p === 'refund') window.open(p, '_blank', 'noopener'); }
});
// the text font (index.html): loaded without holding up the page, switched on when it is here
const vf = document.getElementById('v3font'); if (vf) { const on = () => { vf.media = 'all'; }; if (vf.sheet) on(); else vf.addEventListener('load', on, { once: true }); }
})();
