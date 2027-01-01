/* =====================================================================
   Test builder — a full-screen workspace to create or edit one test, one simple step at a time:
   1 Details · 2 Questions (English paper | हिंदी paper side by side) · 3 Answer key (one key for both languages)
   · 4 Solutions (English | हिंदी) · 5 Check & edit (every question, both languages) · 6 Time & publish.
   AX.openTest(testId | null, {seriesId, folderId, step:1-6 | 'details'|'questions'|'key'|'solutions'|'check'|'publish', q:questionIndex, draft:key})
   Server (same calls as the old admin2/admin3): cbt_admin test_get · test_stage (batches of ≤40 questions / ≤450,000 chars)
   · test_save (stage_token + count, or details only) · folder_save (new folder by name) · cbt_admin_practice set.
   Question format (the student app reads it — never change it):
   {q, options:[4 strings], answer:0-3|null, explanation, sec, img:dataURL|null, oimg:[4 × dataURL|null], eimg:dataURL|null}
   A draft of every unpublished change is kept in localStorage ('cx_tdraft:<test id | new-…>').
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const L = 'ABCD', PAGE = 20, DK = 'cx_tdraft:';
const ms = v => { const x = AX.fmt.ms(v); return x ? Number(x) : null; };
const STEPS = [
  { id: 'details', t: 'Details', i: 'edit' },
  { id: 'questions', t: 'Questions', i: 'upload' },
  { id: 'key', t: 'Answer key', i: 'key' },
  { id: 'solutions', t: 'Solutions', i: 'book' },
  { id: 'check', t: 'Check & edit', i: 'list' },
  { id: 'publish', t: 'Time & publish', i: 'send' }
];
const S_DET = 1, S_Q = 2, S_KEY = 3, S_SOL = 4, S_CHECK = 5, S_PUB = 6, NSTEP = STEPS.length;
const stepNo = v => { const i = STEPS.findIndex(x => x.id === v); return i >= 0 ? i + 1 : Math.max(1, Math.min(NSTEP, +v || 1)); };

/* ---------- question kit (also used by m-import.js) ---------- */
const emptyQ = () => ({ q: '', options: ['', '', '', ''], answer: null, explanation: '', sec: '', img: null, oimg: [null, null, null, null], eimg: null });
const ansOf = a => Number.isInteger(a) && a >= 0 && a <= 3 ? a : typeof a === 'string' && /^[0-3]$/.test(a) ? Number(a) : null;
// hi = the Hindi text of the question (v41): {q, options:[4], explanation}; images and the answer key are shared
const normHi = h => h && typeof h === 'object' ? { q: String(h.q || ''), options: [0, 1, 2, 3].map(i => String((h.options && h.options[i]) || '')), explanation: String(h.explanation || '') } : null;
const hiEmpty = h => !h || (!h.q.trim() && h.options.every(o => !o.trim()) && !h.explanation.trim());
const normQ = q => ({ q: String(q.q || ''), options: [0, 1, 2, 3].map(i => String((q.options && q.options[i]) || '')), answer: ansOf(q.answer), explanation: String(q.explanation || ''),
  sec: String(q.sec || ''), img: q.img || null, oimg: [0, 1, 2, 3].map(i => (q.oimg && q.oimg[i]) || null), eimg: q.eimg || null, gap: !!q.gap, hi: hiEmpty(normHi(q.hi)) ? null : normHi(q.hi) });
// what Hindi is still missing: Hindi is needed wherever the English has text (an image-only option needs none)
function hiProblems(q) {
  const h = q.hi || { q: '', options: ['', '', '', ''], explanation: '' }, p = [];
  if (q.q.trim() && !h.q.trim()) p.push('Hindi question');
  q.options.forEach((o, j) => { if (o.trim() && !h.options[j].trim()) p.push('Hindi option ' + L[j]); });
  return p;
}
// put the saved Hindi list next to the questions; false when it does not belong to them (another number of questions)
function hiAttach(Q, hi) {
  if (!Array.isArray(hi) || hi.length !== Q.length) return false;
  Q.forEach((q, i) => { const x = normHi(hi[i]); q.hi = hiEmpty(x) ? null : x; });
  return true;
}
const hiOk = q => !hiProblems(q).length;
const hiSolMissing = q => !!q.explanation.trim() && !(q.hi && q.hi.explanation.trim());
function problems(q) {
  const p = [];
  if (q.gap && !q.q && !q.img) p.push('Question missing in the file');
  else if (!q.q.trim() && !q.img) p.push('Question text is empty');
  q.options.forEach((o, j) => { if (!o.trim() && !q.oimg[j]) p.push('Option ' + L[j] + ' is empty'); });
  if (q.answer == null) p.push('No correct answer set');
  return p;
}
const bad = q => problems(q).length > 0;
const short = p => p.replace('Question ', '').replace('is empty', 'empty').replace('No correct answer set', 'no answer');
// exactly the shape the old publish sent (the gap flag is not sent)
const outQ = q => ({ q: q.q, options: q.options, answer: q.answer, explanation: q.explanation, sec: q.sec || '', img: q.img || null, oimg: q.oimg, eimg: q.eimg || null });
AX.qkit = { emptyQ, normQ, problems, bad, short, outQ, hiProblems, hiOk };

/* ---------- live window rules (old liveCheck / liveFill) ---------- */
function liveError(m) {
  const op = m.opens_at, cl = m.closes_at, rs = m.result_at;
  if (cl && op && cl <= op) return 'Live end must be after the start time';
  if (rs && cl && rs < cl) return 'Result time must be after the live end time';
  if (rs && m.practice) return 'Practice tests show answers at once: clear the result time or turn practice off';
  return '';
}
function liveWarn(m) {
  const dur = +m.duration || 180;
  if (m.practice && m.closes_at && m.closes_at > Date.now()) return 'This test is in practice mode but has a live end time: until the live end, students get no instant answers (the answer key stays hidden like a live test).';
  return m.result_at && m.closes_at && m.result_at < m.closes_at + dur * 60000 ? `Someone who starts just before the live end will still be writing when the result comes out (the test is ${dur} min). Their attempt then does not count for rank.` : '';
}
async function liveCheck(m) {
  const e = liveError(m); if (e) return e;
  const w = liveWarn(m);
  if (w && !(await UI.confirm({ title: 'Keep these times?', text: w + ' Keep these times?', yes: 'Keep times', no: 'Change times' }))) return null;
  return '';
}
// "live till 9 PM, result 10 PM" on the day the test starts (today if no start; next day if it starts after 9 PM)
function liveFill(m) {
  const st = m.opens_at || Date.now(), e = new Date(st); e.setHours(21, 0, 0, 0);
  if (st >= e.getTime()) e.setDate(e.getDate() + 1);
  m.closes_at = e.getTime(); m.result_at = e.getTime() + 3600000;
}
AX.liveRules = { liveError, liveWarn, liveFill };

/* ---------- state ---------- */
let B = null, WS = null, savedTick = null;
const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(10))).map(b => b.toString(16).padStart(2, '0')).join('');
const series = id => (B.cat.series || []).find(s => s.id === id);
const folders = sid => (B.cat.folders || []).filter(f => f.series_id === sid);

AX.css('builder', `
.ws{color:var(--tx)}
.ws-top .bw-tt{font-weight:750;font-size:15px}
.ws-rail .step{text-align:left}
.ws-rail .step .st{display:flex;flex-direction:column;align-items:flex-start;min-width:0;line-height:1.25}
.ws-rail .step small{font-size:11.5px;font-weight:600;color:var(--faint);max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ws-rail .step.bad .n{background:var(--warn-soft);color:var(--warn)}
.bw-rf{margin-top:18px;padding:14px;border-radius:14px;border:1px solid var(--line);background:var(--solid-2);font-size:12.5px}
.bw-rf .kv{font-size:12.5px;gap:6px 12px}
.bw-h{margin:4px 0 18px}
.bw-h h2{font-family:var(--font-display);font-size:26px;font-weight:600;letter-spacing:-.02em}
.bw-h p{color:var(--mut);margin-top:6px;max-width:68ch}
.bw-nav{display:flex;gap:10px;margin-top:22px;align-items:center}
.bw-nav .sp{flex:1}
.bw-fs{border:0;margin:0;padding:0;min-width:0}
.bw-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.bw-chips button{min-height:28px;padding:4px 11px;line-height:1.35;text-align:left;border-radius:14px;border:1px solid var(--line-2);background:var(--solid-2);font-size:12.5px;font-weight:650;color:var(--tx-2)}
.bw-chips button:hover,.bw-chips button.on{border-color:var(--pri-line);color:var(--pri);background:var(--pri-soft)}
.bw-sw{display:flex;flex-direction:column;gap:14px}
.bq-tb{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.bq-tb .search{flex:1;min-width:180px}
.bq-list{display:flex;flex-direction:column;gap:12px;margin-top:14px}
.qcard{position:relative}
.qcard.bad{border-color:color-mix(in srgb,var(--warn) 45%,var(--line))}
.qcard.sel{border-color:var(--pri);box-shadow:0 0 0 3px var(--pri-soft)}
.qcard.flash{border-color:var(--pri);box-shadow:0 0 0 4px var(--pri-soft)}
.qcard .qt{cursor:pointer}
.qcard .qt.ro{cursor:default}
.qcard button.op{font:inherit;color:inherit;text-align:left;width:100%;cursor:pointer;transition:border-color var(--fast),background var(--fast)}
.qcard button.op:hover{border-color:var(--pri-line)}
.qcard button.op:disabled{cursor:default;opacity:1}
.qcard .op img{max-height:110px;margin-top:6px}
.qcard .qx{margin-top:10px;padding:9px 12px;border-radius:10px;background:var(--solid-2);border-left:3px solid var(--info);font-size:13px;color:var(--tx-2);white-space:pre-wrap;overflow-wrap:anywhere}
.qcard .qx b{color:var(--info);font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;display:block;margin-bottom:2px}
.qcard .qck{width:20px;height:20px;accent-color:var(--pri-2);margin:7px 0 0;flex:none}
.qcard .qa{display:flex;gap:2px;margin-left:auto}
.bq-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:26px}
.bq-bulk{position:sticky;bottom:12px;z-index:5;margin-top:14px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;border-radius:16px}
.bq-pg{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:14px}
.bq-ed .lblrow{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.bq-ed .lblrow label{font-size:12.5px;font-weight:700;color:var(--tx-2)}
.bq-opt{display:flex;gap:10px;align-items:flex-start;padding:10px;border-radius:14px;border:1px solid var(--line);background:var(--solid-2);transition:border-color var(--fast),background var(--fast)}
.bq-opt.key{border-color:color-mix(in srgb,var(--ok) 55%,transparent);background:var(--ok-soft)}
.bq-radio{width:38px;height:38px;flex:none;border-radius:50%;border:1.5px solid var(--line-2);background:var(--solid);font-weight:800;color:var(--mut);display:grid;place-items:center}
.bq-radio:hover{border-color:var(--ok);color:var(--ok)}
.bq-opt.key .bq-radio{background:var(--ok);border-color:var(--ok);color:#fff}
.bq-img{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px}
.bq-img img{max-height:120px;max-width:100%;border-radius:10px;border:1px solid var(--line);background:#fff}
.bq-probs{display:flex;gap:6px;flex-wrap:wrap;min-height:22px}
.kg{display:grid;grid-template-columns:repeat(auto-fill,minmax(176px,1fr));gap:6px}
.kr{display:flex;align-items:center;gap:4px;padding:4px 6px;border-radius:10px;border:1px solid var(--line);background:var(--solid-2)}
.kr.miss{border-color:color-mix(in srgb,var(--warn) 50%,transparent)}
.ex-prev{display:flex;flex-direction:column;gap:8px;font-size:13px;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--solid-2)}
.kr .num{width:34px;font-weight:800;font-size:12.5px;color:var(--mut);font-variant-numeric:tabular-nums}
.kr button{width:30px;height:30px;border-radius:8px;border:1px solid var(--line-2);background:var(--solid);font-weight:750;font-size:12.5px;color:var(--tx-2)}
.kr button.on{background:var(--ok);border-color:var(--ok);color:#fff}
.bs-tl{display:flex;flex-direction:column;gap:0;margin-top:4px}
.bs-ph{display:flex;gap:12px;padding:10px 0;position:relative}
.bs-ph .bd{width:30px;height:30px;border-radius:10px;display:grid;place-items:center;flex:none;background:var(--hover);color:var(--mut)}
.bs-ph.on .bd{background:var(--grad-pri);color:var(--pri-ink)}
.bs-ph .bd .ax-ic{width:16px;height:16px}
.bs-ph:not(:last-child)::after{content:"";position:absolute;left:14px;top:42px;bottom:-2px;width:2px;background:var(--line)}
.bs-ph .when{font-size:12px;font-weight:700;color:var(--pri)}
.bp-ck{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid var(--line)}
.bp-ck:first-child{border-top:0}
.bp-ck .ci{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;flex:none}
.bp-ck .ci.ok{background:var(--ok-soft);color:var(--ok)}.bp-ck .ci.warn{background:var(--warn-soft);color:var(--warn)}.bp-ck .ci.bad{background:var(--bad-soft);color:var(--bad)}
.bp-done{text-align:center;padding:30px 18px}
.bp-done .big{width:68px;height:68px;border-radius:22px;margin:0 auto 14px;display:grid;place-items:center;background:var(--grad-pri);color:var(--pri-ink)}
.bp-done .big .ax-ic{width:32px;height:32px;stroke-width:2.2}
.kr.diff{border-color:color-mix(in srgb,var(--warn) 60%,transparent);background:var(--warn-soft)}
.kr .kh{margin-left:auto;font-size:11px;font-weight:800;color:var(--warn);white-space:nowrap}
.bw-two{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
.bw-lp{display:flex;flex-direction:column}
.bw-lh{display:flex;gap:12px;align-items:center;margin-bottom:12px}
.bw-lg{width:40px;height:40px;flex:none;border-radius:12px;display:grid;place-items:center;font-weight:800;font-size:18px;background:var(--pri-soft);color:var(--pri)}
.bw-lg.hi{background:var(--vio-soft,var(--pri-soft));color:var(--vio,var(--pri))}
.bw-src{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
.bw-prev{font-size:13px;color:var(--tx-2);padding:10px 12px;border-radius:10px;background:var(--solid-2);border:1px solid var(--line);margin-bottom:10px;overflow-wrap:anywhere}
@media (max-width:760px){.bw-two{grid-template-columns:1fr}}
@media (max-width:900px){.ws-rail .step small{display:none}.ws-top .hide-ph{display:none}.ws-main{padding-bottom:140px}}
@media (max-width:560px){.bq-hph{display:none}.bw-h h2{font-size:22px}.bw-nav .sp{display:none}.bw-nav .btn.ghost{flex:none}.bw-nav .btn.pri{flex:1;min-width:0}.qcard{padding:12px;gap:10px}.qcard .qn{width:30px;height:30px}}

/* ---------- redesign: the builder in the app's soft pastel + glass look ---------- */
.ws{background:var(--canvas);background-image:var(--grad-side);background-attachment:fixed}
.ws-top{margin:10px 12px 0;border-radius:22px;border:1px solid var(--mglass-brd,var(--line));background:var(--mglass,var(--glass));-webkit-backdrop-filter:var(--blur,blur(18px));backdrop-filter:var(--blur,blur(18px));box-shadow:0 10px 30px -20px rgba(20,20,40,.3);padding:10px 12px}
.ws-top .ibtn[data-act=close]{width:40px;height:40px;border-radius:50%;background:var(--solid);border:1px solid var(--line-2)}
.ws-top .bw-tt{font-size:16px;font-weight:700;letter-spacing:-.01em}
.ws-top .btn.pri{--h:40px;border-radius:999px;background:var(--ink);color:var(--on-ink);padding:0 16px;box-shadow:0 10px 22px -12px rgba(16,16,24,.55)}
.ws-body{gap:0}
.ws-rail{background:transparent;border:0;padding:14px 10px 14px 12px}
.ws-rail .step{border-radius:16px;padding:8px 10px 8px 8px;margin-bottom:4px;color:var(--tx-2)}
.ws-rail .step .n{width:30px;height:30px;border-radius:50%;background:var(--solid);border:1px solid var(--line-2);color:var(--mut);font-weight:700}
.ws-rail .step.on{background:var(--ink);color:var(--on-ink)}
.ws-rail .step.on .n{background:var(--on-ink);color:var(--ink);border-color:transparent}
.ws-rail .step.on small{color:color-mix(in srgb,var(--on-ink) 65%,transparent)}
.ws-rail .step.done .n{background:var(--p-grn);color:var(--p-grn-i);border-color:transparent}
.ws-rail .step.bad .n{background:var(--p-yel);color:var(--p-yel-i);border-color:transparent}
.bw-rf{border-radius:20px;background:var(--solid);border:1px solid var(--line);box-shadow:0 8px 24px -18px rgba(20,20,40,.25)}
.ws-main{padding-top:20px}
.ws .card{border-radius:24px;background:var(--solid);border:1px solid var(--line);box-shadow:0 10px 30px -22px rgba(20,20,40,.28),0 1px 2px rgba(20,20,40,.04);padding:18px}
.ws .card-h h3{font-size:16px;font-weight:700}
.ws .card-h>.ax-ic,.ws .card-h>svg{width:34px;height:34px;padding:8px;border-radius:12px;background:var(--p-lav);color:var(--p-lav-i);flex:none}
.bw-h{margin:2px 0 18px}
.bw-h h2{font-size:28px;font-weight:700;letter-spacing:-.025em}
.bw-h p{font-size:14px;line-height:1.55}
.ws .fld label{font-size:13px;font-weight:650;color:var(--tx-2)}
.ws .inp{border-radius:16px;min-height:48px;background-color:var(--solid);border:1px solid var(--line-2);box-shadow:inset 0 1px 2px rgba(16,16,24,.03)}
.ws .inp-wrap>.ax-ic,.ws .inp-wrap>svg{z-index:1}
.ws .inp:focus{border-color:var(--ink);box-shadow:0 0 0 3px color-mix(in srgb,var(--ink) 10%,transparent)}
.bw-chips{gap:8px}
.bw-chips button{min-height:34px;padding:6px 14px;border-radius:999px;background:var(--solid);border:1px solid var(--line-2);font-size:13px;font-weight:600;color:var(--tx-2);box-shadow:0 1px 2px rgba(16,16,24,.04)}
.bw-chips button:hover{border-color:var(--faint);color:var(--tx);background:var(--solid)}
.bw-chips button.on{background:var(--ink);border-color:var(--ink);color:var(--on-ink)}
.bw-chips button .ax-ic{width:14px;height:14px;vertical-align:-2px}
.ws .pill.pri{background:var(--p-lav);color:var(--p-lav-i)}
.bw-lh{margin-bottom:14px}
.bw-lg{width:46px;height:46px;border-radius:16px;background:var(--p-lav);color:var(--p-lav-i);font-size:20px}
.bw-lg.hi{background:var(--p-pink);color:var(--p-pink-i)}
.bw-src{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:10px;margin-top:2px}
.bw-tile{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:14px;border-radius:18px;border:1px solid transparent;background:var(--b,var(--solid-3));color:var(--tx);font-weight:650;font-size:14px;text-align:left;cursor:pointer;transition:transform var(--fast) var(--ease),box-shadow var(--fast) var(--ease)}
.bw-tile:hover{transform:translateY(-1px);box-shadow:0 10px 22px -16px rgba(20,20,40,.4)}
.bw-tile:active{transform:scale(.98)}
.bw-tile[disabled]{opacity:.5;cursor:default;transform:none}
.bw-ti{width:36px;height:36px;border-radius:12px;display:grid;place-items:center;background:#fff;color:var(--i,var(--pri));box-shadow:0 2px 6px -2px rgba(20,20,40,.15)}
html[data-theme="dark"] .bw-ti{background:rgba(255,255,255,.1)}
.bw-tile.t-lav{--b:var(--p-lav);--i:var(--p-lav-i)}.bw-tile.t-pink{--b:var(--p-pink);--i:var(--p-pink-i)}.bw-tile.t-blue{--b:var(--p-blue);--i:var(--p-blue-i)}.bw-tile.t-grn{--b:var(--p-grn);--i:var(--p-grn-i)}.bw-tile.t-yel{--b:var(--p-yel);--i:var(--p-yel-i)}
.bw-type{--h:38px;border-radius:999px;background:var(--solid);border:1px dashed var(--faint);font-weight:600}
.bw-prev{border-radius:14px;background:var(--solid-3);border:0}
.bs-mode{gap:10px}
.bs-mo{position:relative;padding:16px;border-radius:20px;border:1.5px solid transparent;background:var(--solid-3);gap:6px}
.bs-mo .bs-mi{width:40px;height:40px;border-radius:14px;display:grid;place-items:center;background:var(--solid);color:var(--tx-2);margin-bottom:4px}
.bs-mo.on{background:var(--b);border-color:var(--i)}
.bs-mo.t-lav{--b:var(--p-lav);--i:var(--p-lav-i)}.bs-mo.t-grn{--b:var(--p-grn);--i:var(--p-grn-i)}
.bs-mo.on .bs-mi{color:var(--i)}
.bs-mo.on svg{color:inherit}
.bs-ck{position:absolute;top:14px;right:14px;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;border:1.5px solid var(--line-2);background:var(--solid);color:transparent}
.bs-mo.on .bs-ck{background:var(--ink);border-color:var(--ink);color:var(--on-ink)}
.bs-ph .bd{border-radius:50%;background:var(--solid-3)}
.bs-ph.on .bd{background:var(--ink);color:var(--on-ink)}
.ws .callout{border-radius:18px}
.ws .sw{padding:12px 14px;border-radius:16px;background:var(--solid-3)}
.bw-nav{position:sticky;bottom:12px;z-index:6;margin-top:24px;padding:8px;border-radius:999px;border:1px solid var(--mglass-brd,var(--line));background:var(--mglass,var(--glass));-webkit-backdrop-filter:var(--blur,blur(18px));backdrop-filter:var(--blur,blur(18px));box-shadow:0 14px 34px -20px rgba(20,20,40,.45)}
.bw-nav:not(:has(.btn.pri)){position:static;background:none;border-color:transparent;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;padding:0}
.bs-mo:not(.on) .bs-ck svg{opacity:0}
.bw-nav .btn{--h:48px;border-radius:999px;font-weight:650}
.bw-nav .btn.ghost{background:transparent;border-color:transparent;padding:0 16px}
.bw-nav .btn.pri{background:var(--ink);color:var(--on-ink);padding:0 22px;box-shadow:0 10px 22px -12px rgba(16,16,24,.55)}
.ws .btn.pri:not(.sm):not(.xs){border-radius:999px}
.qcard{border-radius:22px}
.bq-opt{border-radius:16px}
.kr{border-radius:14px;background:var(--solid)}
.kr button{border-radius:50%}
.bp-done .big{border-radius:50%;background:var(--p-grn);color:var(--p-grn-i)}
@media (max-width:900px){
  .ws-top{margin:8px 8px 0;border-radius:20px;padding:8px 10px}
  .ws-rail{padding:10px 8px 6px;border:0;background:transparent}
  .bw-ms{padding:10px 10px 8px;border-radius:22px;border:1px solid var(--mglass-brd,var(--line));background:var(--mglass,var(--glass));-webkit-backdrop-filter:var(--blur,blur(18px));backdrop-filter:var(--blur,blur(18px));box-shadow:0 10px 30px -22px rgba(20,20,40,.3)}
  .bw-dots{display:flex;align-items:center;gap:6px}
  .bw-d{flex:none;display:flex;align-items:center;gap:8px;height:38px;min-width:38px;padding:0;border-radius:999px;border:1px solid var(--line-2);background:var(--solid);color:var(--mut);font-weight:700;font-size:13px;justify-content:center;transition:background-color var(--std) var(--ease),color var(--std) var(--ease),flex-grow var(--std) var(--ease)}
  .bw-dn{width:36px;height:36px;display:grid;place-items:center;flex:none}
  .bw-d.on{flex:1;min-width:0;justify-content:flex-start;padding-right:14px;background:var(--ink);border-color:var(--ink);color:var(--on-ink)}
  .bw-d.on .bw-dn{width:28px;height:28px;margin-left:4px;border-radius:50%;background:var(--on-ink);color:var(--ink)}
  .bw-dt{font-size:14px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .bw-d.ok{background:var(--p-grn);border-color:transparent;color:var(--p-grn-i)}
  .bw-d.bad{background:var(--p-yel);border-color:transparent;color:var(--p-yel-i)}
  .bw-ms-bar{height:4px;margin-top:10px;background:var(--solid-3)}
  .bw-ms-bar i{background:var(--ink)}
  .bw-ms-m{display:flex;justify-content:space-between;margin-top:6px;font-size:11.5px;font-weight:600;color:var(--mut)}
  .ws-main{padding:12px 12px 40px}
  .bw-nav{bottom:calc(10px + env(safe-area-inset-bottom))}
}
@media (max-width:560px){
  .bw-h h2{font-size:24px}
  .ws .card{padding:16px;border-radius:22px}
  .bw-src{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .bw-tile{padding:12px 10px;font-size:13px;gap:8px}
  .bw-ti{width:32px;height:32px;border-radius:10px}
}
/* help as (i) buttons, and side-by-side layout so one screen shows more */
.bw-h h2{display:flex;align-items:center;gap:8px}
.bw-i{width:28px;height:28px;flex:none;border-radius:50%;background:var(--solid);border:1px solid var(--line-2);color:var(--mut);vertical-align:middle;margin-left:6px}
.bw-h .bw-i{width:30px;height:30px;margin-left:2px}
.fld>label{display:flex;align-items:center;gap:4px}
.fld>label .bw-i{width:22px;height:22px;margin-left:4px;border:0;background:var(--solid-3)}
.fld>label .bw-i .ax-ic{width:13px;height:13px}
label.sw>span{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
label.sw .bw-i{width:24px;height:24px;margin:0;border:0;background:var(--solid)}
.ws .sw{padding:10px 12px}
.bw-sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:10px}
.bs-mode{grid-template-columns:1fr 1fr!important}
.bs-mo span:not(.bs-ck):not(.bs-mi){font-size:12px;line-height:1.35}
.ws .dtf .v{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
@media (max-width:560px){
  .ws .form-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 10px}
  .ws .fld:has(#bd-ser),.ws .fld:has(#bd-fol),.ws .fld:has(.dtf){grid-column:1/-1}
  .ws .form-grid:has(#bd-pm){grid-template-columns:repeat(3,minmax(0,1fr))}
  .ws .fld>label{font-size:12.5px}
  .ws .dtf{padding:0 10px;gap:6px;font-size:13.5px}
  .bs-mo{padding:12px}
  .bs-mo .bs-mi{width:34px;height:34px;border-radius:12px}
  .bs-mo b{font-size:14px}
  .bs-ck{top:10px;right:10px;width:22px;height:22px}
  .bw-src{grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}
  .bw-tile{align-items:center;text-align:center;padding:10px 4px;gap:6px;font-size:11.5px;line-height:1.2;border-radius:16px}
  .bw-ti{width:32px;height:32px}
  .bw-h{margin-bottom:14px}
}
@media (max-width:360px){.bw-src{grid-template-columns:repeat(2,minmax(0,1fr))}.bw-d{min-width:34px;height:34px}.bw-dn{width:32px;height:32px}}
/* round 8: glass cards that fold, settings-style switch rows, preset cards, a bottom dock for Next */
.ws .card{background:var(--mglass);border:1px solid var(--mglass-brd);-webkit-backdrop-filter:var(--blur);backdrop-filter:var(--blur);box-shadow:0 1px 0 rgba(255,255,255,.7) inset,0 12px 32px -22px rgba(30,30,60,.3)}
html[data-theme="dark"] .ws .card{box-shadow:0 12px 32px -22px rgba(0,0,0,.6)}
.bw-fh{cursor:pointer;user-select:none;margin-bottom:0;-webkit-tap-highlight-color:transparent}
.bw-fold{flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--mglass-brd);background:var(--solid);color:var(--tx-2);box-shadow:0 2px 8px -4px rgba(20,20,40,.25);transition:transform var(--calm,.38s) var(--calm-t,cubic-bezier(.22,1,.36,1))}
.bw-fold .ax-ic{width:18px;height:18px}
.bw-fc.folded .bw-fold{transform:rotate(-90deg)}
.bw-fb{display:grid;grid-template-rows:1fr;transition:grid-template-rows var(--calm,.38s) var(--calm-t,cubic-bezier(.22,1,.36,1)),opacity var(--calm,.38s) ease}
.bw-fb>div{min-height:0;overflow:hidden;padding:0 2px 2px;margin:0 -2px}
.bw-fb>div>:first-child{margin-top:14px}
.bw-fc.folded .bw-fb{grid-template-rows:0fr;opacity:0}
.bw-sw{display:flex;flex-direction:column;gap:0;border-radius:18px;background:var(--solid);border:1px solid var(--line);overflow:hidden}
.ws .bw-sw label.sw{display:flex;align-items:center;gap:12px;width:100%;padding:14px 14px 14px 16px;border-radius:0;background:transparent;min-height:56px}
.ws .bw-sw label.sw+label.sw{border-top:1px solid var(--line)}
.bw-sw label.sw>span{order:1;flex:1;min-width:0;font-weight:600}
.bw-sw label.sw>i{order:2;margin-left:auto;width:46px;height:28px;border-radius:999px}
.bw-sw label.sw>i::after{top:3px;left:3px;width:22px;height:22px}
.bw-sw label.sw input:checked+i::after{transform:translateX(18px)}
.bw-sw label.sw .bw-i{background:var(--solid-3)}
.bw-pres{margin-top:16px}
.bw-pl{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--mut);margin-bottom:8px}
.bw-pl .ax-ic{width:13px;height:13px}
.bw-pg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.bw-pre{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:11px 12px;border-radius:16px;border:1.5px solid transparent;background:var(--b,var(--solid-3));color:var(--tx);text-align:left;cursor:pointer;min-width:0;transition:transform var(--fast) var(--ease),border-color var(--fast) var(--ease)}
.bw-pre b{font-size:14px;font-weight:700;color:var(--i,var(--tx))}
.bw-pre small{font-size:11.5px;font-weight:600;color:var(--tx-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.bw-pre:hover{border-color:var(--i,var(--line-2))}
.bw-pre:active{transform:scale(.97)}
.bw-pre.on{border-color:var(--i)}
.bw-pre.t-lav{--b:var(--p-lav);--i:var(--p-lav-i)}.bw-pre.t-blue{--b:var(--p-blue);--i:var(--p-blue-i)}.bw-pre.t-grn{--b:var(--p-grn);--i:var(--p-grn-i)}
@media (max-width:900px){
  .ws-main{padding-bottom:0}
  .bw-nav{bottom:0;margin:22px -12px 0;padding:10px 14px calc(10px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;border-bottom:0;box-shadow:0 -10px 30px -22px rgba(20,20,40,.4)}
  .bw-nav:not(:has(.btn.pri)){padding:0 12px 24px;margin-top:22px}
  .bw-nav .btn{--h:46px}
}
@media (max-width:560px){.bw-pre{padding:10px}.bw-pre b{font-size:13.5px}.bw-pre small{font-size:11px}}
@media (prefers-reduced-motion:reduce){.bw-fb,.bw-fold{transition:none}}
/* round 9: tidy action rows */
.ws textarea.mono::placeholder{font-family:var(--font);letter-spacing:0;line-height:1.6}
.bw-lp textarea{min-height:96px}
.bw-act{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.bw-act .btn{--h:42px;border-radius:999px;padding:0 18px;font-weight:600;background:var(--solid);max-width:100%}
.bw-act .btn>span,.bw-act .btn{white-space:normal;text-align:left;line-height:1.25}
.bw-tq{margin:0 0 16px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
.bw-tq .bw-pre b{display:flex;align-items:center;gap:6px}
.bw-tq .bw-pre b .ax-ic{width:14px;height:14px}
.bp-row{display:flex;gap:10px;align-items:center}
.bp-row .bp-go{flex:1;min-width:0;border-radius:999px;--h:52px}
.bp-row .bp-back{flex:none;--h:52px;border-radius:999px;padding:0 16px}
.ws .card>.bw-sw:only-of-type{margin-top:2px}
.bs-mo b{font-size:15px;line-height:1.3}
.bs-mo span:not(.bs-ck):not(.bs-mi){color:var(--tx-2)}
.ws .kv{gap:10px 16px}

`);

/* ---------- open / close ---------- */
AX.openTest = async (id, o = {}) => {
  if (!AX.can('content')) return UI.toast('You do not have access to tests', { tone: 'warn' });
  const qi = o.question != null ? +o.question : o.q != null ? +o.q : null;
  if (B) {
    if (id && B.id === id) { if (qi != null) focusQ(qi); else if (o.step) go(stepNo(o.step)); return; }
    if (!(await closeWs())) return;
  }
  const ro = !AX.can('content', 'manage');
  mountShell();
  const cat = await AX.data.catalog();
  if (!cat || !cat.ok) { unmount(); return UI.err(cat || {}); }
  const st = { id: id || null, ro, cat, key: id || ('new-' + Date.now().toString(36) + AX.u.uid().slice(0, 4)), step: o.step ? stepNo(o.step) : (id || qi != null ? S_CHECK : S_DET), Q: [], qDirty: false, dirty: false, published: false,
    view: { page: 0, filter: 'all', sec: null, find: '', sel: new Set(), selMode: false }, results: 0, practice0: false, savedAt: null,
    lang: 'en', hiDirty: false, hiServer: null, noLang: '' };
  if (id) {
    const r = await AX.api.admin('test_get', { id });
    if (!WS) return;
    if (!r.ok || !r.test) { unmount(); return UI.err(r.ok ? { error: 'not_found' } : r); }
    const t = r.test, row = (cat.tests || []).find(x => x.id === id) || {};
    st.practice0 = cat.practice ? cat.practice.has(String(id)) : !!t.practice;
    st.meta = { title: t.title || '', series_id: t.series_id || '', folder_id: t.folder_id || '', folderNew: '', duration: t.duration == null ? 180 : t.duration,
      correct: t.correct_marks != null ? t.correct_marks : (t.correct != null ? t.correct : 4), wrong: t.wrong_marks != null ? t.wrong_marks : (t.wrong != null ? t.wrong : 1),
      lock_back: !!t.lock_back, free_preview: !!t.free_preview, active: t.active !== false, sort_order: t.sort_order || 0,
      opens_at: ms(t.opens_at), closes_at: ms(t.closes_at), result_at: ms(t.result_at), practice: st.practice0 };
    st.Q = (t.data || []).map(normQ);
    st.results = row.results || 0;
    st.published = true;
    // v41: the Hindi text of the questions, kept next to the test
    const hr = await AX.api.call('cbt_admin_lang', 'test_get', { id });
    if (!WS) return;
    if (!hr.ok) st.noLang = hr.error || 'server';
    else if (hiAttach(st.Q, hr.hi)) {
      st.hiServer = { ready: !!hr.ready, fresh: !!hr.fresh, done: hr.done || 0 };
    } else if (hr.hi) st.hiServer = { ready: false, fresh: false, done: hr.done || 0, lost: true };
  } else {
    const sid = o.seriesId || ((cat.series || [])[0] || {}).id || '';
    const maxSort = Math.max(0, ...(cat.tests || []).filter(t => t.series_id === sid).map(t => +t.sort_order || 0));
    st.meta = { title: '', series_id: sid, folder_id: o.folderId || '', folderNew: '', duration: 180, correct: 4, wrong: 1, lock_back: false, free_preview: false, active: true,
      sort_order: maxSort + 1, opens_at: null, closes_at: null, result_at: null, practice: false, syllabus: '' };
    st.syl0 = '';
  }
  // an unsaved draft on this device?
  const dkey = o.draft || (id ? id : null);
  const d = dkey ? AX.ls.get(DK + dkey, null) : null;
  if (d && d.meta && Array.isArray(d.Q) && !ro) {
    const use = o.draft ? true : await UI.confirm({ title: 'Continue your unsaved changes?', text: 'You changed this test on this device ' + fmt.ago(d.at) + ' and did not publish. Restore those changes?', yes: 'Restore changes', no: 'Use the published test' });
    if (!WS) return;
    if (use) { st.key = d.key || dkey; st.meta = Object.assign(st.meta, d.meta); st.Q = d.Q.map(normQ); st.qDirty = !!d.qDirty || !id; st.hiDirty = !!d.hiDirty; st.hiKey = d.hiKey || null; st.dirty = true; st.savedAt = d.at; if (d.step && d.v === 2) st.step = d.step; }
    else AX.ls.del(DK + dkey);
  }
  B = st;
  render();
  if (qi != null) setTimeout(() => focusQ(qi), 60);
};
// jump to question i (0-based), highlight it and, for editors, open it
function focusQ(i) { if (!B) return; jumpQ(i); if (!B.ro && i >= 0 && i < B.Q.length) setTimeout(() => { if (B && !UI.top()) editQ(i); }, 350); }
AX.builderOpen = () => !!B;
AX.testDrafts = () => {
  const out = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(DK)) { const d = AX.ls.get(k, null); if (d && d.meta) out.push({ key: k.slice(DK.length), id: d.id || null, title: d.meta.title || 'Untitled test', at: d.at, count: (d.Q || []).length, series_id: d.meta.series_id }); } } } catch (e) {}
  return out.sort((a, b) => b.at - a.at);
};
AX.dropTestDraft = key => AX.ls.del(DK + key);

function mountShell() {
  WS = document.createElement('div');
  WS.className = 'ws'; WS.setAttribute('role', 'dialog'); WS.setAttribute('aria-modal', 'true'); WS.setAttribute('aria-label', 'Test builder');
  WS.innerHTML = AX.html(h`<div class="ws-top glass"><button class="ibtn" data-act="close" aria-label="Close builder">${icon('x')}</button>
      <div class="grow"><div class="bw-tt ell" id="bw-t">Loading…</div><div class="xs mut ell" id="bw-s"></div></div>
      <span class="xs mut hide-ph" id="bw-saved"></span><span id="bw-ta"></span></div>
    <div class="ws-body"><nav class="ws-rail glass" id="bw-rail" aria-label="Steps"></nav><main class="ws-main" id="bw-main"><div class="ws-inner" id="bw-in">${UI.skeleton(6)}</div></main></div>`);
  document.body.appendChild(WS);
  document.body.style.overflow = 'hidden';
  AX.act(WS, ACTS);
  WS.addEventListener('input', onField); WS.addEventListener('change', onField);
  UI.wire(WS);
  clearInterval(savedTick); savedTick = setInterval(savedText, 30000);
}
function unmount() {
  clearInterval(savedTick);
  if (WS) { WS.remove(); WS = null; }
  B = null;
  if (!UI.top()) document.body.style.overflow = '';
}
async function closeWs() {
  if (!B) { unmount(); return true; }
  if (B.dirty && !B.ro) {
    const ok = await UI.confirm({ title: 'Close the test builder?', tone: B.draftFail ? 'danger' : '',
      text: B.draftFail ? 'Your changes are not published, and this device could not keep a draft (the images are too big). If you close now they are lost.' : 'Your changes are not published yet. They stay saved as a draft on this device — open All tests to continue later.',
      yes: B.draftFail ? 'Close and lose changes' : 'Close', no: 'Keep editing' });
    if (!ok) return false;
  }
  unmount();
  return true;
}
AX.closeTest = closeWs;
document.addEventListener('keydown', e => {
  if (!B || !WS || UI.top()) return;
  const k = e.key.toLowerCase();
  if (e.key === 'Escape') { e.preventDefault(); closeWs(); }
  else if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); if (!B.ro) { saveDraft(); UI.toast(B.draftFail ? 'Could not keep a draft on this device' : 'Draft saved on this device', B.draftFail ? { tone: 'warn' } : {}); } }
  else if (e.altKey && /^[1-6]$/.test(e.key)) { e.preventDefault(); go(+e.key); }
});
window.addEventListener('beforeunload', e => { if (B && B.dirty && !B.ro) { saveDraft(); e.preventDefault(); e.returnValue = ''; } });

/* ---------- drafts ---------- */
const saveSoon = AX.u.debounce(() => saveDraft(), 700);
function saveDraft() {
  if (!B || B.ro || !B.dirty) return;
  const d = { v: 2, key: B.key, id: B.id, meta: B.meta, Q: B.Q, qDirty: B.qDirty, hiDirty: B.hiDirty, hiKey: B.hiKey || null, step: B.step, at: Date.now() };
  try { localStorage.setItem(DK + B.key, JSON.stringify(d)); B.savedAt = d.at; B.draftFail = false; }
  catch (e) { B.draftFail = true; }
  savedText();
}
function savedText() {
  const el = WS && WS.querySelector('#bw-saved'); if (!el || !B) return;
  el.textContent = B.ro ? '' : B.draftFail ? 'Draft too big for this device' : B.dirty ? (B.savedAt ? 'Draft saved ' + fmt.ago(B.savedAt) : 'Unsaved changes') : B.published ? 'All changes published' : '';
}
function dirty(q) {
  if (!B || B.ro) return;
  B.dirty = true; if (q) B.qDirty = true;
  saveSoon(); chrome();
}
// only the Hindi text changed: the English questions are not uploaded again
function dirtyHi() {
  if (!B || B.ro) return;
  B.dirty = true; B.hiDirty = true;
  saveSoon(); chrome();
}

/* ---------- chrome: top bar + rail ---------- */
function stats() {
  const n = B.Q.length, nb = B.Q.filter(bad).length, na = B.Q.filter(q => q.answer == null).length;
  const hiAny = B.Q.some(q => q.hi), hiDone = B.Q.filter(q => q.hi && hiOk(q)).length, hiMiss = hiAny ? B.Q.filter(q => !hiOk(q)).length : 0;
  return { n, nb, na, max: n * (+B.meta.correct || 0), hiAny, hiDone, hiMiss, hiAll: hiAny && !hiMiss && n > 0, hiSol: hiAny ? B.Q.filter(hiSolMissing).length : 0 };
}
function schedLine(m) {
  if (m.practice) return 'Practice mode';
  if (!m.opens_at && !m.closes_at && !m.result_at) return 'Open any time';
  return m.opens_at ? 'Opens ' + fmt.dt(m.opens_at) : m.closes_at ? 'Live till ' + fmt.dt(m.closes_at) : 'Result ' + fmt.dt(m.result_at);
}
function chrome() {
  if (!WS || !B) return;
  const m = B.meta, s = series(m.series_id), st = stats();
  const f = (B.cat.folders || []).find(x => x.id === m.folder_id);
  AX.set(WS.querySelector('#bw-t'), h`${m.title || 'Untitled test'}${B.ro ? h` <span class="pill">View only</span>` : ''}`);
  WS.querySelector('#bw-s').textContent = [s ? s.title : 'No series', f ? f.title : m.folderNew || '', fmt.plural(st.n, 'question'), B.id ? (B.published && !B.dirty ? 'Published' : 'Unpublished changes') : 'New test'].filter(Boolean).join(' · ');
  AX.set(WS.querySelector('#bw-ta'), B.ro ? '' : B.step === S_PUB ? '' : h`<button class="btn pri sm" data-act="step" data-s="${S_PUB}">${icon('send', 15)}<span>${B.id ? 'Update' : 'Publish'}</span></button>`);
  const nsol = B.Q.filter(q => q.explanation || q.eimg).length, hsol = B.Q.filter(q => q.hi && q.hi.explanation.trim()).length;
  const done = { 1: !!(m.title.trim() && m.series_id), 2: st.n > 0, 3: st.n > 0 && !st.na, 4: nsol > 0, 5: st.n > 0 && !st.nb && (!st.hiAny || st.hiAll), 6: B.published && !B.dirty };
  const warn = { 1: !(m.title.trim() && m.series_id), 3: st.n > 0 && st.na > 0, 5: st.n > 0 && (st.nb > 0 || (st.hiAny && !st.hiAll)), 6: !!liveError(m) };
  const sub = { 1: m.title.trim() ? m.title : 'Name, series, marks',
    2: st.n ? 'English ' + st.n + (st.hiAny ? ' · हिंदी ' + st.hiDone : '') : 'English + हिंदी paper',
    3: st.n ? (st.n - st.na) + ' of ' + st.n + ' answered' : 'One key for both',
    4: nsol || hsol ? 'English ' + nsol + (hsol ? ' · हिंदी ' + hsol : '') : 'Optional',
    5: st.n ? (st.nb ? st.nb + ' to fix' : 'All look complete') : 'No questions yet',
    6: B.published && !B.dirty ? 'Published' : schedLine(m) };
  B.sDone = done; B.sWarn = warn;
  const nDone = STEPS.filter((x, i) => done[i + 1]).length, cur = STEPS[B.step - 1];
  // phones and small tablets: one compact step bar (step n of 6, title, progress, back / all steps / next) instead of the sideways strip
  const mStep = h`<div class="bw-ms"><div class="bw-dots" role="list">${join(STEPS, (x, i) => { const n = i + 1, on = B.step === n, bad = warn[n] && !on && (i !== 0 || B.id), ok = done[n] && !on && !bad;
      return h`<button type="button" role="listitem" class="bw-d ${on ? 'on' : ''} ${ok ? 'ok' : ''} ${bad ? 'bad' : ''}" data-act="step" data-s="${n}" ${on ? raw('aria-current="step"') : ''} aria-label="Step ${n}: ${x.t}"><span class="bw-dn">${ok ? icon('check', 13) : n}</span>${on ? h`<span class="bw-dt">${x.t}</span>` : ''}</button>`; })}</div>
    <div class="bw-ms-bar" role="progressbar" aria-label="Steps done" aria-valuemin="0" aria-valuemax="${NSTEP}" aria-valuenow="${nDone}"><i style="width:${Math.round(nDone / NSTEP * 100)}%"></i></div><div class="bw-ms-m"><span>Step ${B.step} of ${NSTEP}</span><span>${nDone} of ${NSTEP} done</span></div></div>`;
  void cur;
  AX.set(WS.querySelector('#bw-rail'), h`${mStep}${join(STEPS, (x, i) => h`<button class="step ${B.step === i + 1 ? 'on' : ''} ${done[i + 1] && B.step !== i + 1 ? 'done' : ''} ${warn[i + 1] && B.step !== i + 1 && (i !== 0 || B.id) ? 'bad' : ''}" data-act="step" data-s="${i + 1}" ${B.step === i + 1 ? raw('aria-current="step"') : ''}>
      <span class="n">${done[i + 1] && B.step !== i + 1 ? icon('check', 14) : i + 1}</span><span class="st"><span>${x.t}</span><small>${sub[i + 1]}</small></span></button>`)}
    <div class="bw-rf rail-x"><dl class="kv"><dt>Questions</dt><dd class="num">${st.n}</dd><dt>To fix</dt><dd class="num" style="color:${st.nb ? 'var(--warn)' : 'var(--ok)'}">${st.nb || 'None'}</dd><dt>Max marks</dt><dd class="num">${fmt.num(st.max)}</dd><dt>Time</dt><dd>${+m.duration || 180} min</dd><dt>हिंदी</dt><dd class="num" style="color:${st.hiAll ? 'var(--ok)' : st.hiAny ? 'var(--warn)' : 'var(--mut)'}">${st.hiAny ? st.hiDone + ' / ' + st.n : 'Not added'}</dd></dl>
      <div class="xs faint mt12">${B.ro ? 'You can look but not change this test.' : raw('<span class="kbd-hint"><span class="kbd">Alt 1–6</span> steps · <span class="kbd">Ctrl S</span> save draft · <span class="kbd">Esc</span> close</span>')}</div></div>`);
  savedText();
}
function go(n) {
  if (!B) return;
  B.step = Math.max(1, Math.min(NSTEP, n));
  render();
  const mn = WS.querySelector('#bw-main'); if (mn) mn.scrollTop = 0;
  if (B.dirty) saveSoon();
}
function render() {
  if (!WS || !B) return;
  chrome();
  const v = [vDetails, vPaper, vKey, vSol, vQuestions, vFinal][B.step - 1]();
  AX.set(WS.querySelector('#bw-in'), v);
  tipify(WS.querySelector('#bw-in'));
  if (B.step === S_CHECK) fillList();
  if (B.step === S_KEY) wireKey();
}
// help text → a small (i) button: tap (phones) or hover (computers) shows it; nothing is lost
function tipBtn(text) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ph-tip bw-i'; b.setAttribute('data-tip', text); b.setAttribute('aria-label', 'About: ' + text.slice(0, 80)); b.innerHTML = AX.html(icon('info', 15)); return b; }
function tipify(root) {
  if (!root) return;
  const txt = el => (el.textContent || '').replace(/\s+/g, ' ').trim();
  root.querySelectorAll('.bw-h > p').forEach(p => { const t = txt(p), h2 = p.parentElement.querySelector('h2'); if (t && h2) { h2.appendChild(tipBtn(t)); p.remove(); } });
  root.querySelectorAll('.fld > .hint').forEach(n => { const t = txt(n), l = n.parentElement.querySelector(':scope > label'); if (t && l && !n.querySelector('a,button,input')) { l.appendChild(tipBtn(t)); n.remove(); } });
  root.querySelectorAll('label.sw > span > span.xs.mut').forEach(n => { const t = txt(n); if (t) { n.replaceWith(tipBtn(t)); } });
}
const navBtns = (back, next, nextLabel) => h`<div class="bw-nav glass">${back ? h`<button class="btn ghost" data-act="step" data-s="${back}">${icon('arrowL', 16)} Back</button>` : ''}<span class="sp"></span>${next ? h`<button class="btn pri" data-act="step" data-s="${next}">${nextLabel || 'Continue'} ${icon('arrowR', 16)}</button>` : ''}</div>`;
const sw = (name, on, label, hint) => h`<label class="sw"><input type="checkbox" data-m="${name}" ${on ? raw('checked') : ''}><i></i><span>${label}${hint ? h`<span class="xs mut" style="display:block;font-weight:500">${hint}</span>` : ''}</span></label>`;

/* ---------- step 1: details ---------- */
// a card header that folds the card open/closed (tap the header or the arrow); the choice is kept while the builder is open
const FOLD = {};
const foldH = (k, ic, title, extra) => h`<div class="card-h bw-fh" data-act="fold" data-k="${k}">${icon(ic)}<h3>${title}</h3><span class="grow"></span>${extra}<button type="button" class="bw-fold" aria-expanded="${FOLD[k] ? 'false' : 'true'}" aria-label="Show or hide ${title}">${icon('chevD', 18)}</button></div>`;
function vDetails() {
  const m = B.meta, fl = folders(m.series_id), st = stats();
  const ser = B.cat.series || [];
  return h`<div class="bw-h"><h2>Test details</h2><p>Give the test a clear name students will recognise, choose where it appears, and set the marking.</p></div>
  <fieldset class="bw-fs" ${B.ro ? raw('disabled') : ''}>
  <div class="card"><div class="form-grid">
    <div class="fld full"><label for="bd-title">Test name</label><input class="inp" id="bd-title" data-m="title" value="${m.title}" placeholder="e.g. NEET Mock Test 1" maxlength="120" autocomplete="off"><div class="err" id="bd-terr"></div></div>
    <div class="fld"><label for="bd-ser">Series</label><select class="inp" id="bd-ser" data-m="series_id">${ser.length ? '' : h`<option value="">No series yet</option>`}${join(ser, s => h`<option value="${s.id}" ${s.id === m.series_id ? raw('selected') : ''}>${s.title}${s.is_free ? ' · Free' : s.price_label ? ' · ' + s.price_label : ' · Paid'}</option>`)}</select>
      ${ser.length ? '' : h`<div class="hint">Create a series in Test series first.</div>`}</div>
    <div class="fld"><label for="bd-fol">Folder</label><select class="inp" id="bd-fol" data-m="folder_id"><option value="">No folder (directly in the series)</option>${join(fl, f => h`<option value="${f.id}" ${f.id === m.folder_id ? raw('selected') : ''}>${f.title}${f.active === false ? ' (hidden)' : ''}</option>`)}<option value="__new" ${m.folder_id === '__new' ? raw('selected') : ''}>+ New folder…</option></select></div>
    ${m.folder_id === '__new' ? h`<div class="fld full"><label for="bd-fnew">New folder name</label><input class="inp" id="bd-fnew" data-m="folderNew" value="${m.folderNew}" placeholder="e.g. Day 1" maxlength="80"><div class="hint">It is created when you publish. If a folder with this name already exists, the test goes into it.</div></div>` : ''}
    ${vAlso()}
    ${vSyl()}
  </div></div>
  <div class="card mt16 bw-fc ${FOLD.mark ? 'folded' : ''}">${foldH('mark', 'target', 'Marking & time', h`<span class="pill pri num">Max ${fmt.num(st.max)} marks</span>`)}<div class="bw-fb"><div>
    <div class="form-grid">
      <div class="fld full bw-dur"><label for="bd-dur">Duration (min)</label><input class="inp num" id="bd-dur" type="number" inputmode="numeric" min="1" max="600" data-m="duration" value="${m.duration}">
        <div class="bw-chips">${join([60, 90, 120, 180, 200], x => h`<button type="button" class="${+m.duration === x ? 'on' : ''}" data-act="dur" data-v="${x}">${x === 60 ? '1 h' : x === 90 ? '1 h 30' : x === 120 ? '2 h' : x === 180 ? '3 h' : '3 h 20'}</button>`)}</div></div>
      <div class="fld"><label for="bd-ord">Order in list</label><input class="inp num" id="bd-ord" type="number" inputmode="numeric" data-m="sort_order" value="${m.sort_order}"><div class="hint">Smaller numbers show first.</div></div>
      <div class="fld"><label for="bd-pm">Correct (+)</label><input class="inp num" id="bd-pm" type="number" step="0.25" inputmode="decimal" data-m="correct" value="${m.correct}"></div>
      <div class="fld"><label for="bd-nm">Wrong (−)</label><input class="inp num" id="bd-nm" type="number" step="0.25" inputmode="decimal" data-m="wrong" value="${m.wrong}"><div class="hint">Enter 1 for −1. Use 0 for no negative marking.</div></div>
    </div>
    <div class="bw-pres"><span class="bw-pl">${icon('zap', 13)} Quick presets</span><div class="bw-pg">
      <button type="button" class="bw-pre t-lav" data-act="preset" data-v="neet"><b>NEET</b><small>180 min · +4 / −1</small></button>
      <button type="button" class="bw-pre t-blue" data-act="preset" data-v="jee"><b>JEE</b><small>180 min · +4 / −1</small></button>
      <button type="button" class="bw-pre t-grn ${+m.wrong === 0 ? 'on' : ''}" data-act="preset" data-v="none"><b>No negative</b><small>Wrong = 0</small></button></div></div></div></div></div>
  <div class="card mt16 bw-fc ${FOLD.opt ? 'folded' : ''}">${foldH('opt', 'settings', 'Options', '')}<div class="bw-fb"><div><div class="bw-sw">
    ${sw('active', m.active, 'Visible to students', 'Turn off to keep it as a hidden draft while you work on it.')}
    ${sw('free_preview', m.free_preview, 'Free preview', 'Anyone can open it, even if the series is paid. Good for a demo test.')}
    ${sw('lock_back', m.lock_back, 'Lock going back', 'Students cannot return to earlier questions.')}
  </div></div></div></div></fieldset>
  ${navBtns(0, S_Q, 'Next: Questions')}`;
}

/* "Also add to these series": one test made once, put into more series with Publish / Update. Each series gets its own copy
   (own rank list, own times). Ticked series are in meta.also; a series that already has a test of this name is not offered. */
const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const inSer = (sid, title) => !!String(title || '').trim() && (B.cat.tests || []).some(t => t.series_id === sid && t.id !== B.id && sameName(t.title, title));
const alsoL = () => { const m = B.meta; return (m.also || []).filter(x => x !== m.series_id && series(x) && !inSer(x, m.title)); };
function vAlso() {
  const m = B.meta, S = (B.cat.series || []).filter(x => x.id !== m.series_id); if (!S.length) return '';
  const on = new Set(alsoL());
  return h`<div class="fld full" id="bd-also"><label>Also add to these series</label><div class="col gap6">${join(S, x => { const has = inSer(x.id, m.title);
    return h`<label class="row gap6 sm" style="min-height:36px"><input type="checkbox" data-also="${x.id}" ${on.has(x.id) ? raw('checked') : ''} ${has ? raw('disabled') : ''}><span class="grow">${x.title}${x.active === false ? ' (hidden)' : ''}${has ? h` <span class="xs mut">has a test with this name</span>` : ''}</span></label>`; })}</div>
    <div class="hint">Each series gets its own copy with ${B.id ? 'Update' : 'Publish'}, with a separate rank list. It goes into the folder of the same name, if that series has one. A later change in one copy does not change the others.</div>
    ${m.closes_at && m.closes_at <= Date.now() ? h`<div class="xs mut mt4">The live time of this test is over, so the copies open without a live time. To run one live again, open the copy and set a new time.</div>` : ''}</div>`;
}
// after the test itself is saved: one copy per ticked series. A series stays ticked when its copy could not be made.
async function addCopies(say) {
  const b = B, m = b.meta, L = alsoL(), out = { ok: [], bad: [], part: [] }; if (!L.length) { m.also = []; return out; }
  if (canSyl()) await sylLoad();
  const over = m.closes_at && m.closes_at <= Date.now(), fo = m.folder_id === '__new' ? m.folderNew : ((b.cat.folders || []).find(f => f.id === m.folder_id) || {}).title;
  for (const [i, sid] of L.entries()) {
    const name = series(sid).title; say(`Adding to ${name} (${i + 1} of ${L.length})…`);
    try {
      const token = await stageQ(() => {}), f = fo && (b.cat.folders || []).find(x => x.series_id === sid && sameName(x.title, fo));
      const r = await AX.api.admin('test_save', { id: null, series_id: sid, folder_id: f ? f.id : null, title: m.title.trim(), duration: +m.duration || 180, correct: +m.correct, wrong: +m.wrong, lock_back: !!m.lock_back, free_preview: !!m.free_preview,
        active: m.active !== false, sort_order: Math.max(0, ...(b.cat.tests || []).filter(t => t.series_id === sid).map(t => +t.sort_order || 0)) + 1,
        opens_at: over ? null : m.opens_at || null, closes_at: over ? null : m.closes_at || null, result_at: over ? null : m.result_at || null, stage_token: token, count: b.Q.length });
      if (!r.ok) throw new Error(AX.errText(r));
      m.also = (m.also || []).filter(x => x !== sid); out.ok.push({ id: r.id, name });
      // the copy is there from here on: what fails now is said, and is set in the copy itself
      const miss = [];
      if (b.Q.some(q => q.hi) && !(await AX.api.call('cbt_admin_lang', 'test_set', { id: r.id, data: b.Q.map(q => q.hi || blankHi()) })).ok) miss.push('Hindi');
      if (m.practice && !(await AX.api.call('cbt_admin_practice', 'set', { id: r.id, on: true })).ok) miss.push('practice mode');
      const sy = String(m.syllabus || '').trim();
      if (sy && canSyl()) { if (!(await AX.api.call('cbt_admin_series_meta', 'save_syllabus', { test_id: r.id, syllabus: sy })).ok) miss.push('syllabus'); else if (AX.sylMap) AX.sylMap[r.id] = sy; }
      if (miss.length) out.part.push(name + ': ' + miss.join(', '));
    } catch (e) { out.bad.push(name + ' (' + e.message + ')'); }
  }
  return out;
}
// the questions go up in parts; gives the token for test_save
async function stageQ(say) {
  const token = rnd(); let batch = [], size = 0, part = 0, sent = 0;
  const flush = async () => {
    if (!batch.length) return;
    const x = await AX.api.admin('test_stage', { token, n: part, questions: batch });
    if (!x.ok) throw new Error('upload failed (' + (x.error || '') + ')');
    part++; sent += batch.length; batch = []; size = 0; say(sent);
  };
  for (const q of B.Q) { const o = outQ(q), len = JSON.stringify(o).length; if (batch.length && (size + len > 450000 || batch.length >= 40)) await flush(); batch.push(o); size += len; }
  await flush(); return token;
}

/* the syllabus of the test (v64, test_meta): the Syllabus button under the test in the student app. It is saved by its own call
   after test_save, and only when it was changed here. AX.sylMap: what is saved, {test id: text}, read once per visit. */
const canSyl = () => AX.can('store', 'manage');
const sylHint = () => { const t = B.id && (B.cat.tests || []).find(x => x.id === B.id);
  return t && t.active === false && B.syl0 == null ? 'This test is hidden, so a syllabus saved earlier cannot be shown here. What you write replaces it.' : 'Students read it with the Syllabus button under the test.'; };
function vSyl() {
  if (!canSyl()) return '';
  setTimeout(sylLoad, 0);
  return h`<div class="fld full"><label for="bd-syl">Syllabus</label><textarea class="inp" id="bd-syl" data-m="syllabus" rows="3" maxlength="1500" placeholder="e.g. Breathing and exchange of gases: respiratory organs, transport of gases">${B.meta.syllabus || ''}</textarea><div class="hint" id="bd-sylh">${sylHint()}</div></div>`;
}
async function sylLoad() {
  const b = B; if (!b || !b.id || b.syl0 != null || b.sylBusy) return;
  const el = () => B === b && WS && WS.querySelector('#bd-syl'), note = t => { const x = el() && WS.querySelector('#bd-sylh'); if (x) x.textContent = t; };
  if (!AX.sylMap) { b.sylBusy = true; note('Loading the saved syllabus…'); const r = await AX.api.rpc('cbt_series_meta', {}, { auth: false }); b.sylBusy = false; if (r.ok && r.syl) AX.sylMap = Object.assign({}, r.syl); }
  if (B !== b) return;
  if (!AX.sylMap) return note('The saved syllabus could not be loaded. What you write replaces it.');
  const t = (b.cat.tests || []).find(x => x.id === b.id), v = AX.sylMap[b.id];
  if (v != null || !t || t.active !== false) { b.syl0 = v || ''; if (!b.meta.sylNew) { b.meta.syllabus = b.syl0; const x = el(); if (x) x.value = b.syl0; } }
  note(sylHint());
}
// after the test is saved; '' = fine, else what went wrong
async function sylSave(id) {
  const m = B.meta; if (!m.sylNew || !canSyl()) return '';
  const v = String(m.syllabus || '').replace(/[<>\\]/g, '').trim().slice(0, 1500);
  if (v !== B.syl0) { const r = await AX.api.call('cbt_admin_series_meta', 'save_syllabus', { test_id: id, syllabus: v }); if (!r.ok) return AX.errText(r); if (AX.sylMap) AX.sylMap[id] = v; }
  B.syl0 = m.syllabus = v; m.sylNew = false; return '';
}

/* ---------- step 5: check & edit every question ---------- */
function secList() {
  const out = []; B.Q.forEach(q => { const n = q.sec || ''; const x = out.find(y => y.name === n); if (x) x.n++; else out.push({ name: n, n: 1 }); });
  return out;
}
function vis() {
  const v = B.view, f = v.find.trim().toLowerCase();
  const out = [];
  B.Q.forEach((q, i) => {
    if (v.filter === 'bad' && !bad(q)) return;
    if (v.filter === 'nohi' && hiOk(q)) return;
    if (v.sec != null && (q.sec || '') !== v.sec) return;
    if (f && !(q.q + '\n' + q.options.join('\n') + '\n' + q.explanation + '\n' + q.sec + (q.hi ? '\n' + q.hi.q + '\n' + q.hi.options.join('\n') + '\n' + q.hi.explanation : '')).toLowerCase().includes(f)) return;
    out.push(i);
  });
  return out;
}
function vQuestions() {
  const st = stats(), v = B.view, secs = secList();
  if (!st.n) return h`<div class="bw-h"><h2>Check & edit</h2><p>No questions yet. Add the paper in step 2, or type the questions here one by one.</p></div>
    <div class="card">${UI.empty({ icon: 'list', title: 'No questions yet', text: 'Import the question paper in one go — the questions, options and answer key are found for you. Or type them in.',
      action: B.ro ? '' : h`<div class="row wrap" style="justify-content:center"><button class="btn pri" data-act="step" data-s="${S_Q}">${icon('upload', 16)} Add the paper</button><button class="btn" data-act="qadd">${icon('plus', 16)} Add a question</button></div>` })}</div>${navBtns(S_SOL, S_PUB, 'Next: Time & publish')}`;
  return h`<div class="bw-h"><h2>Check & edit</h2><p>Look through every question once. Tap a question to change it; switch to हिंदी to see the Hindi. ${fmt.plural(st.n, 'question')} · ${st.nb ? h`<b style="color:var(--warn)">${st.nb} need attention</b>` : h`<b style="color:var(--ok)">all look complete</b>`}${st.na ? ' · ' + st.na + ' without an answer' : ''}. ${B.ro ? '' : 'Tap an option to mark it correct.'}</p></div>
    <div class="card tight"><div class="bq-tb">
      <div class="inp-wrap search">${icon('search', 16)}<input class="inp sm" id="bq-find" type="search" placeholder="Find in questions…" value="${v.find}" autocomplete="off" aria-label="Find in questions"></div>
      ${B.ro ? '' : h`<button class="btn sm pri" data-act="qadd">${icon('plus', 15)} Add</button>
      <button class="btn sm" data-act="picspdf">${icon('image', 15)} <span>Pictures PDF</span></button>
      <button class="btn sm" data-act="repmodal">${icon('refresh', 15)} <span>Replace</span></button>
      <button class="btn sm" data-act="secmodal">${icon('layers', 15)} <span>Sections</span></button>
      <button class="ibtn sm line" data-act="qtools" aria-label="More tools">${icon('more', 17)}</button>`}
    </div>
    <div class="row wrap gap6 mt12 bq-lg"><div class="seg" role="group" aria-label="Show questions in">${join([['en', 'English'], ['hi', 'हिंदी']], x => h`<button type="button" class="${B.lang === x[0] ? 'on' : ''}" data-act="qlang" data-l="${x[0]}">${x[1]}</button>`)}</div>
      <span class="xs mut grow">${st.hiAll ? h`<b style="color:var(--ok)">Hindi ready ✓</b> — Hindi-medium students get this test in Hindi.${st.hiSol ? ' ' + fmt.plural(st.hiSol, 'solution') + ' still only in English.' : ''}` : st.hiAny ? h`<b style="color:var(--warn)">Hindi ${st.hiDone} of ${st.n}</b> — until every question has Hindi, Hindi-medium students get the whole test in English.` : 'No Hindi yet. Switch to हिंदी to type it, or use the हिंदी button to import a Hindi paper.'}</span></div>
    <div class="chips mt12">
      <button class="chip ${v.filter === 'all' && v.sec == null ? 'on' : ''}" data-act="qf" data-f="all">All<em>${st.n}</em></button>
      ${st.nb ? h`<button class="chip alert ${v.filter === 'bad' ? 'on' : ''}" data-act="qf" data-f="bad">Need attention<em>${st.nb}</em></button>` : ''}
      ${st.hiMiss || (B.lang === 'hi' && !st.hiAll) ? h`<button class="chip alert ${v.filter === 'nohi' ? 'on' : ''}" data-act="qf" data-f="nohi">Hindi missing<em>${st.hiAny ? st.hiMiss : st.n}</em></button>` : ''}
      ${secs.length > 1 || (secs[0] && secs[0].name) ? join(secs, s => h`<button class="chip ${v.sec === s.name ? 'on' : ''}" data-act="qsec" data-sec="${s.name}">${s.name || 'No section'}<em>${s.n}</em></button>`) : ''}
    </div></div>
    <div id="bq-list"></div>
    ${navBtns(S_SOL, S_PUB, 'Next: Time & publish')}`;
}
function cardHtml(i) {
  const q = B.Q[i], pr = problems(q), v = B.view, ro = B.ro;
  if (B.lang === 'hi') return cardHi(i);
  return h`<div class="qcard ${pr.length ? 'bad' : ''} ${v.sel.has(i) ? 'sel' : ''}" id="bq-${i}" data-i="${i}">
    ${v.selMode ? h`<input type="checkbox" class="qck" data-act="qsel" data-i="${i}" ${v.sel.has(i) ? raw('checked') : ''} aria-label="Select question ${i + 1}">` : ''}
    <div class="qn">${i + 1}</div>
    <div class="grow">
      <div class="bq-meta">${q.sec ? UI.pill(q.sec, 'info') : ''}${join(pr, p => UI.pill(short(p), 'warn'))}${B.Q.some(x => x.hi) && !hiOk(q) ? UI.pill('No Hindi', 'warn') : ''}
        <span class="qa">${ro ? '' : h`<button class="ibtn sm" data-act="qedit" data-i="${i}" aria-label="Edit question ${i + 1}" title="Edit">${icon('edit', 16)}</button>`}<button class="ibtn sm" data-act="qmenu" data-i="${i}" aria-label="More for question ${i + 1}">${icon('moreV', 16)}</button></span></div>
      <div class="qt ${ro ? 'ro' : ''}" data-act="${ro ? '' : 'qedit'}" data-i="${i}">${q.q || (q.img ? '' : h`<span class="faint">${q.gap ? 'Question missing in the file — tap to type it' : 'No question text'}</span>`)}</div>
      ${q.img ? h`<img src="${q.img}" alt="Diagram for question ${i + 1}" loading="lazy">` : ''}
      <div class="opts">${join(q.options, (o, j) => h`<button type="button" class="op ${q.answer === j ? 'key' : ''}" data-act="qkey" data-i="${i}" data-j="${j}" ${ro ? raw('disabled') : ''} title="${ro ? '' : 'Mark ' + L[j] + ' as the correct answer'}"><b>${L[j]}</b><span class="grow">${o || (q.oimg[j] ? '' : h`<span class="faint">empty</span>`)}${q.oimg[j] ? h`<img src="${q.oimg[j]}" alt="Option ${L[j]} image" loading="lazy">` : ''}</span>${q.answer === j ? icon('checkCircle', 16) : ''}</button>`)}</div>
      ${q.explanation || q.eimg ? h`<div class="qx"><b>Explanation</b>${q.explanation}${q.eimg ? h`<img src="${q.eimg}" alt="Explanation image" loading="lazy">` : ''}</div>` : ''}
    </div></div>`;
}
// the same card with the Hindi text (images and answer from the English question)
function cardHi(i) {
  const q = B.Q[i], hp = hiProblems(q), v = B.view, ro = B.ro, hq = q.hi || { q: '', options: ['', '', '', ''], explanation: '' };
  return h`<div class="qcard ${hp.length ? 'bad' : ''} ${v.sel.has(i) ? 'sel' : ''}" id="bq-${i}" data-i="${i}" lang="hi">
    ${v.selMode ? h`<input type="checkbox" class="qck" data-act="qsel" data-i="${i}" ${v.sel.has(i) ? raw('checked') : ''} aria-label="Select question ${i + 1}">` : ''}
    <div class="qn">${i + 1}</div>
    <div class="grow">
      <div class="bq-meta">${q.sec ? UI.pill(q.sec, 'info') : ''}${hp.length ? UI.pill(hp.length === 1 ? hp[0].replace('Hindi ', 'Hindi: ') : 'Hindi: ' + hp.length + ' missing', 'warn') : UI.pill('हिंदी ✓', 'ok')}${hiSolMissing(q) ? UI.pill('Solution only English', '') : ''}
        <span class="qa">${ro ? '' : h`<button class="ibtn sm" data-act="qedit" data-i="${i}" aria-label="Edit question ${i + 1}" title="Edit">${icon('edit', 16)}</button>`}<button class="ibtn sm" data-act="qmenu" data-i="${i}" aria-label="More for question ${i + 1}">${icon('moreV', 16)}</button></span></div>
      <div class="qt ${ro ? 'ro' : ''}" data-act="${ro ? '' : 'qedit'}" data-i="${i}">${hq.q || (q.q ? h`<span class="faint">हिंदी प्रश्न नहीं है — tap to add. English: ${q.q.slice(0, 140)}${q.q.length > 140 ? '…' : ''}</span>` : '')}</div>
      ${q.img ? h`<img src="${q.img}" alt="Diagram for question ${i + 1}" loading="lazy">` : ''}
      <div class="opts">${join(q.options, (o, j) => h`<button type="button" class="op ${q.answer === j ? 'key' : ''}" data-act="qkey" data-i="${i}" data-j="${j}" ${ro ? raw('disabled') : ''}><b>${L[j]}</b><span class="grow">${hq.options[j] || (o ? h`<span class="faint">${o}</span>` : '')}${q.oimg[j] ? h`<img src="${q.oimg[j]}" alt="Option ${L[j]} image" loading="lazy">` : ''}</span>${q.answer === j ? icon('checkCircle', 16) : ''}</button>`)}</div>
      ${hq.explanation || q.eimg ? h`<div class="qx"><b>हल · Solution</b>${hq.explanation}${q.eimg ? h`<img src="${q.eimg}" alt="Explanation image" loading="lazy">` : ''}</div>` : ''}
    </div></div>`;
}
function fillList() {
  const box = WS && WS.querySelector('#bq-list'); if (!box) return;
  const v = B.view, list = vis(), pages = Math.max(1, Math.ceil(list.length / PAGE));
  if (v.page >= pages) v.page = pages - 1;
  const sl = list.slice(v.page * PAGE, v.page * PAGE + PAGE);
  const pg = pages > 1 ? h`<div class="bq-pg"><button class="btn sm ghost" data-act="qpage" data-p="${v.page - 1}" ${v.page ? '' : raw('disabled')}>${icon('chevL', 15)} Previous</button><span class="sm mut num">Page ${v.page + 1} of ${pages} · ${list.length} shown</span><button class="btn sm ghost" data-act="qpage" data-p="${v.page + 1}" ${v.page < pages - 1 ? '' : raw('disabled')}>Next ${icon('chevR', 15)}</button></div>` : '';
  AX.set(box, h`${pg}<div class="bq-list">${sl.length ? join(sl, cardHtml) : h`<div class="card">${UI.empty({ icon: 'search', title: 'No question matches', text: 'Try another word or clear the filter.', action: h`<button class="btn sm" data-act="qf" data-f="all">Show all questions</button>` })}</div>`}</div>${pg}
    ${!B.ro && !v.selMode ? h`<div class="row mt16" style="justify-content:center"><button class="btn soft" data-act="qadd">${icon('plus', 16)} Add a question</button></div>` : ''}
    ${v.selMode ? h`<div class="bq-bulk glass"><b class="sm">${v.sel.size} selected</b><button class="btn xs ghost" data-act="selall">Select all shown</button><span class="grow"></span>
      <button class="btn xs" data-act="bulksec" ${v.sel.size ? '' : raw('disabled')}>${icon('layers', 13)} Set section</button><button class="btn xs danger" data-act="bulkdel" ${v.sel.size ? '' : raw('disabled')}>${icon('trash', 13)} Delete</button><button class="btn xs pri" data-act="seldone">Done</button></div>` : ''}`);
}
function refreshQ() { if (!B || !WS) return; if (B.step === S_CHECK) { const f = WS.querySelector('#bq-find'), had = f && document.activeElement === f; render(); if (had) { const n = WS.querySelector('#bq-find'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); } } else if (B.step === S_DET || B.step === S_PUB) chrome(); else render(); }
function jumpQ(i) {
  if (!B || i < 0 || i >= B.Q.length) { if (B && B.step !== S_CHECK) go(S_CHECK); return; }
  const v = B.view;
  if (!vis().includes(i)) { v.filter = 'all'; v.sec = null; v.find = ''; }
  v.page = Math.floor(vis().indexOf(i) / PAGE);
  B.step = S_CHECK; render();
  const e = WS.querySelector('#bq-' + i);
  if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1800); }
}
function qMenu(el, i) {
  const q = B.Q[i];
  UI.menu(el, [{ head: 'Question ' + (i + 1) },
    !B.ro && { label: 'Edit', icon: 'edit', fn: () => editQ(i) },
    !B.ro && { label: 'Duplicate', icon: 'copy', fn: () => { B.Q.splice(i + 1, 0, normQ(JSON.parse(JSON.stringify(q)))); dirty(true); refreshQ(); UI.toast('Question ' + (i + 1) + ' duplicated'); } },
    !B.ro && i > 0 && { label: 'Move up', icon: 'chevU', fn: () => moveQ(i, i - 1) },
    !B.ro && i < B.Q.length - 1 && { label: 'Move down', icon: 'chevD', fn: () => moveQ(i, i + 1) },
    !B.ro && { label: 'Move to number…', icon: 'sort', fn: async () => { const v = await UI.prompt({ title: 'Move question ' + (i + 1), label: 'New number (1 – ' + B.Q.length + ')', type: 'number', value: i + 1 }); if (v == null) return; const n = Math.max(1, Math.min(B.Q.length, parseInt(v, 10) || 1)) - 1; moveQ(i, n); } },
    !B.ro && { label: 'Replace this question…', icon: 'refresh', fn: () => replaceModal(i + 1) },
    !B.ro && { label: 'Set section…', icon: 'layers', fn: () => setSection([i]) },
    { label: 'Copy question text', icon: 'copy', fn: async () => { if (await AX.u.copy(q.q + '\n' + q.options.map((o, j) => '(' + L[j] + ') ' + o).join('\n'))) UI.toast('Copied'); } },
    !B.ro && { sep: true },
    !B.ro && { label: 'Delete', icon: 'trash', tone: 'danger', fn: () => delQ([i]) }
  ]);
}
function moveQ(a, b) {
  const [x] = B.Q.splice(a, 1); B.Q.splice(b, 0, x); dirty(true); B.view.sel.clear();
  jumpQ(b);
}
function delQ(idx) {
  const keep = idx.slice().sort((a, b) => a - b).map(i => ({ i, q: B.Q[i] }));
  for (let k = keep.length - 1; k >= 0; k--) B.Q.splice(keep[k].i, 1);
  B.view.sel.clear(); dirty(true); refreshQ();
  UI.toast(keep.length === 1 ? 'Question ' + (keep[0].i + 1) + ' deleted' : fmt.plural(keep.length, 'question') + ' deleted', { action: { label: 'Undo', fn: () => { if (!B) return; keep.forEach(x => B.Q.splice(x.i, 0, x.q)); dirty(true); refreshQ(); } } });
}
async function setSection(idx) {
  const names = secList().map(s => s.name).filter(Boolean);
  const v = await UI.prompt({ title: idx.length === 1 ? 'Section for question ' + (idx[0] + 1) : 'Section for ' + idx.length + ' questions', label: 'Section / subject name', value: idx.length === 1 ? B.Q[idx[0]].sec : '', hint: names.length ? 'Used now: ' + names.join(', ') + '. Leave empty for no section.' : 'e.g. Physics. Leave empty for no section.', required: false });
  if (v == null) return;
  idx.forEach(i => { B.Q[i].sec = v.trim(); });
  dirty(true); refreshQ();
}
function qTools(el) {
  UI.menu(el, [
    { label: 'Replace questions (EN + हिंदी + key + solution)', icon: 'refresh', fn: () => replaceModal() },
    { label: 'Add pictures from a PDF (diagrams, match tables)', icon: 'image', fn: picsPdf },
    { label: 'Find & replace', icon: 'search', fn: findModal },
    { label: B.view.selMode ? 'Stop selecting' : 'Select several', icon: 'checkCircle', fn: () => { B.view.selMode = !B.view.selMode; B.view.sel.clear(); fillList(); } },
    { label: 'Add more questions (import)', icon: 'upload', fn: () => go(S_Q) },
    { label: 'Download as TXT (EN + हिंदी + key + solution)', icon: 'fileText', fn: () => txtModal(B.meta.title, B.Q, B.noLang && B.noLang !== 'missing' ? 'load' : B.hiServer && B.hiServer.lost && !stats().hiAny ? 'lost' : '') },
    { label: 'Download as .json file', icon: 'download', fn: () => AX.u.download((B.meta.title || 'test').replace(/[^\w]+/g, '_') + '.json', JSON.stringify({ title: B.meta.title, duration: +B.meta.duration || 180, correct: +B.meta.correct, wrong: +B.meta.wrong, lockBack: !!B.meta.lock_back, questions: B.Q.map(outQ) }), 'application/json') },
    { sep: true },
    { label: 'Delete all questions', icon: 'trash', tone: 'danger', fn: async () => { if (await UI.confirm({ title: 'Delete all ' + B.Q.length + ' questions?', text: 'The questions are removed from this editor. The published test changes only when you publish.', yes: 'Delete all', tone: 'danger' })) delQ(B.Q.map((q, i) => i)); } }
  ]);
}

/* ---------- question editor ---------- */
function editQ(i, lang) {
  if (B.ro) return;
  const isNew = i >= B.Q.length;
  const w = isNew ? Object.assign(emptyQ(), { sec: (B.Q[B.Q.length - 1] || {}).sec || '' }) : normQ(JSON.parse(JSON.stringify(B.Q[i])));
  if (!w.hi) w.hi = { q: '', options: ['', '', '', ''], explanation: '' };
  const names = secList().map(s => s.name).filter(Boolean);
  let changed = false, changedHi = false, tab = lang === 'hi' ? 'hi' : 'en';
  const imgCtl = (t, label) => { const v = t === 'q' ? w.img : t === 'e' ? w.eimg : w.oimg[t]; return h`<div class="bq-img">${v ? h`<img src="${v}" alt=""><button type="button" class="btn xs ghost danger" data-act="imgRm" data-t="${t}">${icon('trash', 13)} Remove image</button>` : h`<button type="button" class="btn xs ghost" data-act="imgAdd" data-t="${t}">${icon('image', 13)} ${label}</button><button type="button" class="btn xs ghost" data-act="imgCrop" data-t="${t}">${icon('scan', 13)} Crop from PDF</button>`}</div>`; };
  const optHtml = j => h`<div class="bq-opt ${w.answer === j ? 'key' : ''}" data-oj="${j}"><button type="button" class="bq-radio" data-act="ans" data-j="${j}" aria-label="Mark ${L[j]} correct" title="Mark ${L[j]} as the correct answer">${L[j]}</button>
    <div class="grow"><input class="inp" name="o${j}" value="${w.options[j]}" placeholder="Option ${L[j]}" aria-label="Option ${L[j]}"><div data-slotw="${j}">${imgCtl(j, 'Option image')}</div></div></div>`;
  const hiOptHtml = j => h`<div class="bq-opt ${w.answer === j ? 'key' : ''}" data-oj="${j}"><span class="bq-radio" aria-hidden="true">${L[j]}</span>
    <div class="grow"><input class="inp" name="ho${j}" lang="hi" value="${w.hi.options[j]}" placeholder="${w.options[j] ? 'English: ' + w.options[j].slice(0, 90) : w.oimg[j] ? 'Image option — Hindi not needed' : 'विकल्प ' + L[j]}" aria-label="Hindi option ${L[j]}">${w.oimg[j] ? h`<div class="bq-img"><img src="${w.oimg[j]}" alt=""></div>` : ''}</div></div>`;
  const probsHtml = () => {
    const p = problems(w), hp = tab === 'hi' || !hiEmpty(w.hi) ? hiProblems(w) : [];
    return p.length || hp.length ? h`${join(p, x => UI.pill(x, 'warn'))}${join(hp, x => UI.pill(x + ' missing', 'warn'))}` : UI.pill(hiEmpty(w.hi) ? 'Looks complete' : 'English + हिंदी complete', 'ok');
  };
  const m = UI.modal({
    title: isNew ? 'New question ' + (i + 1) : 'Question ' + (i + 1), sub: isNew ? 'Type the question, the four options and tap the correct one.' : fmt.plural(B.Q.length, 'question') + ' in this test', size: 'wide', sticky: true,
    body: h`<div class="bq-ed col gap16">
      <div class="row wrap gap6"><div class="seg" id="be-lg" role="tablist" aria-label="Language">${join([['en', 'English'], ['hi', 'हिंदी (Hindi)']], x => h`<button type="button" role="tab" data-v="${x[0]}" class="${tab === x[0] ? 'on' : ''}" aria-selected="${tab === x[0] ? 'true' : 'false'}">${x[1]}</button>`)}</div><span class="grow"></span></div>
      <div class="bq-probs" id="be-pr">${probsHtml()}</div>
      <div id="be-hi" class="col gap16 ${tab === 'hi' ? '' : 'hide'}">
        <div class="callout info">${icon('info')}<div class="sm">Hindi-medium students see this text. The images, the section and the correct answer are the same as in English — set them on the English tab.</div></div>
        <div><div class="lblrow"><label for="be-hq">प्रश्न · Question in Hindi</label></div>
          ${w.q ? h`<div class="well xs mut" style="margin-bottom:6px;white-space:pre-wrap;max-height:110px;overflow:auto">${w.q}</div>` : ''}
          <textarea class="inp" id="be-hq" name="hq" rows="5" lang="hi" placeholder="यहाँ हिंदी में प्रश्न लिखें या paste करें">${w.hi.q}</textarea>${w.img ? h`<div class="bq-img"><img src="${w.img}" alt=""></div>` : ''}</div>
        <div class="col gap6"><div class="lbl">विकल्प · Options in Hindi${w.answer != null ? ' · correct: ' + L[w.answer] : ''}</div>${join([0, 1, 2, 3], hiOptHtml)}</div>
        <div><div class="lblrow"><label for="be-hx">हल · Solution in Hindi (optional)</label></div>
          ${w.explanation ? h`<div class="well xs mut" style="margin-bottom:6px;white-space:pre-wrap;max-height:90px;overflow:auto">${w.explanation}</div>` : ''}
          <textarea class="inp" id="be-hx" name="hx" rows="3" lang="hi" placeholder="${w.explanation ? 'Empty = Hindi students see the English solution' : 'हल यहाँ लिखें'}">${w.hi.explanation}</textarea></div>
      </div>
      <div id="be-en" class="col gap16 ${tab === 'hi' ? 'hide' : ''}">
      <div><div class="lblrow"><label for="be-q">Question</label><span class="grow"></span><button type="button" class="btn xs ghost" data-act="expand" data-f="q">${icon('external', 13)} Full screen</button></div>
        <textarea class="inp" id="be-q" name="q" rows="5" placeholder="Type or paste the question. You can also paste a screenshot here.">${w.q}</textarea><div data-slotw="q">${imgCtl('q', 'Add diagram')}</div></div>
      <div class="col gap6"><div class="lbl">Options · tap a letter to mark the correct answer</div>${join([0, 1, 2, 3], optHtml)}</div>
      <div class="fld"><label for="be-sec">Section / subject</label><input class="inp" id="be-sec" name="sec" value="${w.sec}" list="be-secl" placeholder="e.g. Physics (optional)" maxlength="60"><datalist id="be-secl">${join(names, n => h`<option value="${n}">`)}</datalist></div>
      <div><div class="lblrow"><label for="be-x">Explanation (optional)</label><span class="grow"></span><button type="button" class="btn xs ghost" data-act="expand" data-f="explanation">${icon('external', 13)} Full screen</button></div>
        <textarea class="inp" id="be-x" name="explanation" rows="3" placeholder="Shown with the answer key and in practice mode">${w.explanation}</textarea><div data-slotw="e">${imgCtl('e', 'Explanation image')}</div></div>
      </div>
    </div>`,
    foot: h`${!isNew ? h`<button class="btn ghost danger" data-act="del">${icon('trash', 16)}<span class="bq-hph">Delete</span></button>` : ''}
      <button class="ibtn line" data-act="prev" ${i > 0 ? '' : raw('disabled')} aria-label="Previous question">${icon('chevL')}</button><button class="ibtn line" data-act="next" aria-label="Next question">${icon('chevR')}</button>
      <span class="sp"></span><button class="btn ghost" data-act="cancel">Cancel</button><button class="btn pri" data-act="save" title="Ctrl + Enter">${icon('check', 16)} Save</button>`,
    onOpen(el, close) {
      const pr = el.querySelector('#be-pr');
      const upd = () => { AX.set(pr, probsHtml()); };
      const slot = t => { const x = el.querySelector('[data-slotw="' + t + '"]'); AX.set(x, imgCtl(t === 'q' || t === 'e' ? t : +t, t === 'q' ? 'Add diagram' : t === 'e' ? 'Explanation image' : 'Option image')); upd(); };
      const setImg = (t, v) => { if (t === 'q') w.img = v; else if (t === 'e') w.eimg = v; else w.oimg[+t] = v; changed = true; slot(t); };
      el.querySelector('#be-lg').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return; tab = b.dataset.v;
        el.querySelectorAll('#be-lg button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
        el.querySelector('#be-hi').classList.toggle('hide', tab !== 'hi'); el.querySelector('#be-en').classList.toggle('hide', tab === 'hi');
        upd();
        setTimeout(() => { if (!UI.isPhone()) el.querySelector(tab === 'hi' ? '#be-hq' : '#be-q').focus(); }, 30);
      });
      el.addEventListener('input', e => {
        const n = e.target.name; if (!n) return;
        if (n === 'hq' || n === 'hx' || /^ho[0-3]$/.test(n)) {
          changedHi = true;
          if (n === 'hq') w.hi.q = e.target.value; else if (n === 'hx') w.hi.explanation = e.target.value; else w.hi.options[+n[2]] = e.target.value;
          upd(); return;
        }
        changed = true;
        if (n === 'q' || n === 'explanation' || n === 'sec') w[n] = e.target.value;
        else if (/^o[0-3]$/.test(n)) w.options[+n[1]] = e.target.value;
        upd();
      });
      el.querySelector('#be-q').addEventListener('paste', async e => {
        const it = [...((e.clipboardData && e.clipboardData.items) || [])].find(x => x.type && x.type.startsWith('image/'));
        if (!it) return; e.preventDefault();
        const d = AX.compressDataUrl ? await AX.compressDataUrl(await AX.u.fileToDataURL(it.getAsFile()), 900, 0.8) : null;
        if (d) { setImg('q', d); UI.toast('Image added to the question'); } else UI.toast('Could not use this image', { tone: 'bad' });
      });
      el.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save() && close(true); } });
      const save = () => {
        const q = normQ(w); q.gap = w.gap && !w.q && !w.img;
        if (isNew) { if (!q.q.trim() && !q.img && q.options.every(o => !o.trim())) return true; B.Q.push(q); }
        else B.Q[i] = q;
        if (changed || isNew) dirty(true);
        if (changedHi) dirtyHi();
        return true;
      };
      const leave = async () => { if ((changed || changedHi) && !(await UI.confirm({ title: 'Discard changes to this question?', yes: 'Discard', tone: 'danger', no: 'Keep editing' }))) return; close(true); };
      AX.act(el, {
        ans(b) { const j = +b.dataset.j; w.answer = w.answer === j ? null : j; changed = true; el.querySelectorAll('[data-oj]').forEach(o => o.classList.toggle('key', +o.dataset.oj === w.answer)); upd(); },
        async imgAdd(b) {
          const t = b.dataset.t, f = await AX.u.pickFile('image/*'); if (!f) return;
          await UI.busy(b, async () => { const d = AX.compressDataUrl ? await AX.compressDataUrl(await AX.u.fileToDataURL(f), t === 'q' || t === 'e' ? 900 : 520, 0.8) : null; if (d) setImg(t, d); else UI.toast('Could not use this image', { tone: 'bad' }); });
        },
        async imgCrop(b) { const t = b.dataset.t; if (!AX.cropFromPdf) return; const d = await AX.cropFromPdf({ title: 'Crop for question ' + (i + 1) + (t === 'e' ? ' · explanation' : t === 'q' ? '' : ' · option ' + L[+t]), maxW: t === 'q' || t === 'e' ? 900 : 520 }); if (d) { setImg(t, d); UI.toast('Image added'); } },
        imgRm(b) { setImg(b.dataset.t, null); },
        async expand(b) {
          const f = b.dataset.f, ta = el.querySelector(f === 'q' ? '#be-q' : '#be-x');
          const v = AX.textEditor ? await AX.textEditor({ title: 'Question ' + (i + 1) + (f === 'q' ? ' text' : ' explanation'), value: ta.value }) : null;
          if (v != null && v !== ta.value) { ta.value = v; w[f] = v; changed = true; upd(); }
        },
        save() { if (save()) { close(true); refreshQ(); if (isNew) setTimeout(() => jumpQ(B.Q.length - 1), 30); } },
        cancel: leave,
        del() { close(true); delQ([i]); },
        prev() { save(); close(true); refreshQ(); editQ(i - 1, tab); },
        next() { save(); close(true); refreshQ(); editQ(isNew ? B.Q.length : i + 1, tab); }
      });
      el.closest('.ov').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); leave(); } });
      setTimeout(() => { if (!UI.isPhone()) el.querySelector(tab === 'hi' ? '#be-hq' : '#be-q').focus(); }, 80);
    }
  });
  return m;
}

/* ---------- answer key / sections / find & replace ---------- */
/* ---------- step 3: answer key — one key for both languages ---------- */
// shown before the questions exist in steps 3–5
const needQ = t => h`<div class="bw-h"><h2>${t}</h2></div><div class="card">${UI.empty({ icon: 'upload', title: 'Add the questions first', text: 'Put the English paper in step 2 (Questions), then come back here.',
  action: h`<button class="btn pri" data-act="step" data-s="${S_Q}">${icon('arrowL', 16)} Go to Questions</button>` })}</div>${navBtns(B.step - 1, B.step + 1, 'Skip')}`;
const keyCount = () => B.Q.filter(q => q.answer != null).length;
// a key printed in the Hindi paper (B.hiKey, 0-based) is only compared: the answer of a question is one for both
const hiDiff = () => B.hiKey ? B.Q.map((q, i) => i).filter(i => B.hiKey[i] != null && B.Q[i].answer != null && B.hiKey[i] !== B.Q[i].answer) : [];
const keyRow = (q, i) => { const hk = B.hiKey && B.hiKey[i], df = hk != null && q.answer != null && hk !== q.answer;
  return h`<div class="kr ${q.answer == null ? 'miss' : ''} ${df ? 'diff' : ''}" data-kr="${i}"><span class="num">${i + 1}</span>${join([0, 1, 2, 3], j => h`<button type="button" class="${q.answer === j ? 'on' : ''}" data-act="ka" data-i="${i}" data-j="${j}" ${B.ro ? raw('disabled') : ''} aria-label="Question ${i + 1} answer ${L[j]}">${L[j]}</button>`)}${df ? h`<span class="kh" title="The Hindi key says ${L[hk]}">हिं ${L[hk]}</span>` : ''}</div>`; };
function vKey() {
  const st = stats(); if (!st.n) return needQ('Answer key');
  const c = keyCount(), df = hiDiff(), hn = B.hiKey ? Object.keys(B.hiKey).length : 0;
  const box = (id, act, lbl, ph, note) => h`<div class="card bw-lp"><div class="bw-lh"><span class="bw-lg ${id === 'kth' ? 'hi' : ''}">${id === 'kth' ? 'अ' : 'A'}</span><div class="grow"><b>${lbl}</b><div class="xs mut">${note}</div></div></div>
    ${B.ro ? '' : h`<textarea class="inp mono" id="${id}" rows="3" placeholder="${ph}"></textarea>
    <div class="row wrap gap6 mt8"><span class="hint grow" id="${id}-c">Matched by question number.</span><button class="btn sm ${id === 'kt' ? 'pri' : ''}" data-act="${act}">${icon('check', 15)} Apply</button></div>`}</div>`;
  return h`<div class="bw-h"><h2>Answer key</h2><p>Each question has <b>one correct answer for both English and हिंदी</b> (question 1 in English and in Hindi is the same question). Paste the English key; if the Hindi paper has its own key, paste it on the right — it is checked against the English one.</p></div>
  <div class="bw-two">
    ${box('kt', 'kapply', 'English answer key', '1. B  2. D  3. A  4. C …\nor  1-2, 2-4, 3-1 …', 'Sets the answers')}
    ${box('kth', 'kapplyhi', 'हिंदी answer key', '1. B  2. D …\nor  1. (ब)  2. (द) …', hn ? fmt.plural(hn, 'answer') + ' from the Hindi paper' : 'Optional · only checks')}
  </div>
  ${df.length ? h`<div class="callout warn mt16">${icon('alert')}<div class="sm"><b>${fmt.plural(df.length, 'question')} where the Hindi key is different:</b> ${df.slice(0, 12).map(i => (i + 1) + ' (EN ' + L[B.Q[i].answer] + ' · हिं ' + L[B.hiKey[i]] + ')').join(', ')}${df.length > 12 ? ' …' : ''}. Tap the correct letter below for each (that settles it) — if many differ, the Hindi paper may have the questions in another order.</div></div>`
    : hn ? h`<div class="callout ok mt16">${icon('checkCircle')}<div class="sm">The Hindi key matches the English key${st.na ? ' (questions without an answer were filled from it)' : ''}.</div></div>` : ''}
  <div class="card mt16"><div class="card-h">${icon('key')}<h3>Answers</h3><span class="grow"></span><span class="pill ${c === st.n ? 'ok' : 'warn'}" id="kcount">${c} of ${st.n} answered</span></div>
    ${B.ro ? '' : h`<p class="sm mut" style="margin:-4px 0 10px">Tap the correct letter. It is saved at once; tap again to clear.</p>`}
    <div class="kg">${join(B.Q, keyRow)}</div></div>
  ${navBtns(S_Q, S_SOL, 'Next: Solutions')}`;
}
function wireKey() {
  const hint = (id, txt) => { const r = window.CBTParser ? CBTParser.parseKey(id === 'kth' && CBTParser.normHi ? hiKeyText(txt) : txt) : { count: 0 }; WS.querySelector('#' + id + '-c').textContent = r.count ? r.count + ' answers found. Press Apply.' : 'No answers found yet. One per number, e.g. 1. B 2. D'; };
  ['kt', 'kth'].forEach(id => { const t = WS && WS.querySelector('#' + id); if (t) t.addEventListener('input', () => hint(id, t.value)); });
}
// a Hindi key may use (अ)(ब)(स)(द) / (क)(ख)(ग)(घ) and Hindi digits
const hiKeyText = t => CBTParser.normHi(String(t || '').replace(/(^|[\s.:\-–)(])(अ|क)(?=[\s,;)]|$)/g, '$1A').replace(/(^|[\s.:\-–)(])(ब|ख)(?=[\s,;)]|$)/g, '$1B').replace(/(^|[\s.:\-–)(])(स|ग)(?=[\s,;)]|$)/g, '$1C').replace(/(^|[\s.:\-–)(])(द|घ)(?=[\s,;)]|$)/g, '$1D'));
function keyCnt() { const p = WS.querySelector('#kcount'); if (!p) return; const c = keyCount(); p.textContent = c + ' of ' + B.Q.length + ' answered'; p.className = 'pill ' + (c === B.Q.length ? 'ok' : 'warn'); }

/* ---------- step 4: solutions — English and हिंदी side by side (optional) ---------- */
function vSol() {
  const st = stats(); if (!st.n) return needQ('Solutions');
  const ne = B.Q.filter(q => q.explanation || q.eimg).length, nh = B.Q.filter(q => q.hi && q.hi.explanation.trim()).length;
  return h`<div class="bw-h"><h2>Solutions <span class="pill">Optional</span></h2><p>Students see the solutions with the answer key after the result (and at once in practice mode). Each solution starts with its question number: <span class="mono">1.</span> <span class="mono">Sol. 1</span> …</p></div>
  <div class="bw-two">
    <div class="card bw-lp"><div class="bw-lh"><span class="bw-lg">A</span><div class="grow"><b>English solutions</b><div class="xs mut">${ne ? ne + ' of ' + st.n + ' questions' : 'Not added'}</div></div>${UI.pill(ne + ' / ' + st.n, ne === st.n ? 'ok' : ne ? 'warn' : '')}</div>
      <div class="bw-act"><button class="btn sm" data-act="expmodal" ${B.ro ? raw('disabled') : ''}>${icon('upload', 15)} Paste or upload solutions</button></div></div>
    <div class="card bw-lp"><div class="bw-lh"><span class="bw-lg hi">अ</span><div class="grow"><b>हिंदी solutions</b><div class="xs mut">${st.hiAny ? (nh ? nh + ' of ' + st.n + ' questions' : 'Not added — Hindi students then see the English solution') : 'Add the Hindi paper first (step 2)'}</div></div>${st.hiAny ? UI.pill(nh + ' / ' + st.n, nh === st.n ? 'ok' : nh ? 'warn' : '') : ''}</div>
      <div class="bw-act">${st.hiAny ? h`<button class="btn sm" data-act="expmodal" data-l="hi" ${B.ro ? raw('disabled') : ''}>${icon('upload', 15)} Paste or upload हिंदी solutions</button>` : h`<button class="btn sm ghost" data-act="step" data-s="${S_Q}">${icon('arrowL', 15)} Add the Hindi paper</button>`}</div></div>
  </div>
  <div class="xs mut mt12">You can also type or fix one solution inside each question in step 5 (Check & edit).</div>
  ${navBtns(S_KEY, S_CHECK, 'Next: Check & edit')}`;
}
/* ---------- explanations: paste or read a solutions file, matched to questions by number ---------- */
function explainModal(lang) {
  const HI = lang === 'hi';
  let text = '', images = [], over = false, takeAns = false;
  const hasOne = q => HI ? !!(q.hi && q.hi.explanation.trim()) : !!(q.explanation || q.eimg);
  const has = () => B.Q.filter(hasOne).length;
  const parse = () => window.CBTParser && CBTParser.parseExplain ? CBTParser.parseExplain(HI && CBTParser.normHi ? CBTParser.normHi(text) : text) : { map: {}, ans: {}, count: 0 };
  const clean = x => x.replace(/\s*⟦IMG:\d+⟧\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
  const sumHtml = () => {
    const r = parse(), nums = Object.keys(r.map).map(Number).filter(n => B.Q[n - 1]);
    const out = Object.keys(r.map).length - nums.length, fill = nums.filter(n => over || !hasOne(B.Q[n - 1])).length;
    const an = Object.keys(r.ans).filter(n => B.Q[n - 1] && B.Q[n - 1].answer == null).length;
    if (!text.trim()) return h`<div class="hint">Paste the solutions, or read them from a file. Each one starts with its question number: <span class="mono">1.</span> <span class="mono">Q1)</span> <span class="mono">Sol. 1</span> …</div>`;
    if (!nums.length) return h`<div class="callout warn">${icon('info')}<div class="sm">No explanations found yet. Start each one on a new line with its question number, e.g. <span class="mono">1. Because …</span></div></div>`;
    return h`<div class="callout ok">${icon('checkCircle')}<div class="sm"><b>${fmt.plural(nums.length, 'explanation')} found</b> (questions ${nums[0]}–${nums[nums.length - 1]}). ${fill} will be added${over ? '' : ' to questions that have none yet'}.${out ? ' ' + out + ' have no matching question and are skipped.' : ''}${!HI && takeAns && an ? ' ' + fmt.plural(an, 'missing answer') + ' will be filled from them too.' : ''}</div></div>
      <div class="ex-prev mt12">${join(nums.slice(0, 4), n => h`<div><b>Q${n}</b>${r.ans[n] != null ? h` <span class="pill ok">${L[r.ans[n]]}</span>` : ''} <span class="tx2">${clean(r.map[n]).slice(0, 160) || '—'}${clean(r.map[n]).length > 160 ? '…' : ''}</span>${/⟦IMG:\d+⟧/.test(r.map[n]) ? h` <span class="pill info">picture</span>` : ''}</div>`)}${nums.length > 4 ? h`<div class="xs mut">…and ${nums.length - 4} more</div>` : ''}</div>`;
  };
  UI.modal({
    title: HI ? 'हिंदी solutions' : 'English solutions', sub: 'Add the solution of every question at once. They are matched by question number.', size: 'wide',
    body: h`<div class="row between wrap" style="margin-bottom:12px"><span class="pill ${has() === B.Q.length ? 'ok' : 'warn'}">${has()} of ${B.Q.length} have ${HI ? 'a Hindi' : 'a'} solution</span>
        <button type="button" class="btn sm" data-act="exfile">${icon('upload', 15)} From a file (PDF, Word, photo, text)</button></div>
      <div class="im-st hide" id="ex-st" style="margin-bottom:12px"></div>
      <div class="fld"><label for="ex-t">${HI ? 'हिंदी solutions text' : 'Solutions text'}</label><textarea class="inp" id="ex-t" rows="10" ${HI ? raw('lang="hi"') : ''} placeholder="${HI ? '1. माइटोकॉन्ड्रिया ATP बनाता है, इसलिए …&#10;2. क्योंकि …&#10;3. …' : '1. (B) Mitochondria make ATP, so …&#10;2. Ans: C — Because …&#10;3. …'}"></textarea></div>
      <div class="col gap6 mt8"><label class="row gap6 sm" style="align-items:flex-start"><input type="checkbox" id="ex-over" style="margin-top:3px"><span>Replace solutions that are already there</span></label>
        <label class="row gap6 sm ${HI ? 'hide' : ''}" style="align-items:flex-start"><input type="checkbox" id="ex-ans" style="margin-top:3px"><span>Also fill a missing answer when the solution says it, e.g. 1. (B) … (the answer key is in step 3)</span></label>
        ${HI ? h`<div class="xs mut">A picture in the solution stays the English one (pictures are shared).</div>` : ''}</div>
      <div class="mt12" id="ex-sum">${sumHtml()}</div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="exapply">${icon('check', 16)} Add ${HI ? 'हिंदी ' : ''}solutions</button>`,
    onOpen(el, close) {
      const ta = el.querySelector('#ex-t'), sum = () => AX.set(el.querySelector('#ex-sum'), sumHtml());
      const st = (t, tone) => { const b = el.querySelector('#ex-st'); b.className = 'im-st ' + (tone || ''); b.textContent = t; };
      ta.addEventListener('input', () => { text = ta.value; if (!/⟦IMG:\d+⟧/.test(text)) images = []; sum(); });
      el.querySelector('#ex-over').addEventListener('change', e => { over = e.target.checked; sum(); });
      el.querySelector('#ex-ans').addEventListener('change', e => { takeAns = e.target.checked; sum(); });
      AX.act(el, {
        async exfile() {
          if (!AX.readTextFile) return UI.toast('The file reader did not load. Reload the page.', { tone: 'bad' });
          const f = await AX.u.pickFile('.pdf,.docx,.txt,.md,image/*,application/pdf'); if (!f) return;
          st('Reading ' + f.name + '…');
          try {
            const r = await AX.readTextFile(f, (t, p) => st(t + (p != null ? ' ' + Math.round(p * 100) + '%' : '')));
            text = r.text || ''; images = r.images || []; ta.value = text;
            const n = parse().count;
            st(n ? 'Done. Found ' + fmt.plural(n, 'explanation') + '. Check below, then press Add.' + (r.ocr || r.scanned ? ' OCR can make mistakes.' : '') : 'No numbered explanations found in this file. You can fix the text below.', n ? 'ok' : 'bad');
          } catch (err) { st('Could not read this file: ' + err.message, 'bad'); }
          sum();
        },
        async exapply(b) {
          const r = parse(); if (!r.count) return UI.toast('No explanations found in the text', { tone: 'warn' });
          await UI.busy(b, async () => {
            let n = 0, a = 0;
            for (const k of Object.keys(r.map)) {
              const q = B.Q[+k - 1]; if (!q) continue;
              if (!HI && takeAns && r.ans[k] != null && q.answer == null) { q.answer = r.ans[k]; a++; }
              if (!over && hasOne(q)) continue;
              const raw0 = r.map[k], im = raw0.match(/⟦IMG:(\d+)⟧/), t = clean(raw0);
              if (HI) { if (!t) continue; q.hi = q.hi || blankHi(); q.hi.explanation = t; n++; continue; }
              if (!t && !im) continue;
              q.explanation = t;
              if (im && images[+im[1]]) q.eimg = (AX.compressDataUrl ? await AX.compressDataUrl(images[+im[1]], 900) : null) || images[+im[1]];
              n++;
            }
            if (HI) dirtyHi(); else dirty(true);
            close();
            UI.toast(fmt.plural(n, HI ? 'हिंदी solution' : 'solution') + ' added' + (a ? ' · ' + fmt.plural(a, 'answer') + ' filled' : ''));
          });
        }
      });
    },
    onClose() { refreshQ(); }
  });
}
/* ---------- pictures from a PDF: one file with all diagrams and match tables, each put into its own question ----------
   AX.readDiagramPdf (m-import.js) cuts them out on this device. Nothing changes before the admin has seen the list and pressed Add. */
const WANTS = /\b(figure|diagram|shown|graph|circuit|picture|image|plot|curve|match|column|list)\b|चित्र|आकृति|आरेख|ग्राफ|आलेख|परिपथ|सुमेल|मिलान|मिलाइए|सूची|स्तंभ|स्तम्भ|कॉलम/i;
const wantsPic = q => WANTS.test(q.q) || !!(q.hi && WANTS.test(q.hi.q));
AX.css('dgpdf', `
.dg-it{display:flex;gap:14px;padding:14px;border:1px solid var(--line);border-radius:16px;background:var(--solid);margin-top:10px;align-items:flex-start}
.dg-it.warn{border-color:color-mix(in srgb,var(--warn) 55%,var(--line))}
.dg-it.off{opacity:.55}
.dg-it .pic{width:230px;flex:none;background:#fff;border:1px solid var(--line);border-radius:10px;padding:4px;cursor:zoom-in}
.dg-it .pic img{display:block;width:100%;max-height:190px;object-fit:contain}
.dg-it .pic.big{width:100%}.dg-it .pic.big img{max-height:none}
.dg-it:has(.pic.big){flex-direction:column}
.dg-it .qx{font-size:13px;color:var(--tx-2);overflow-wrap:anywhere;margin-top:8px}
@media (max-width:600px){.dg-it{flex-direction:column}.dg-it .pic{width:100%}}
`);
async function picsPdf() {
  if (!B || B.ro) return;
  if (!B.Q.length) return UI.toast('Add the questions first. The pictures are matched to them by question number.', { tone: 'warn' });
  if (!AX.readDiagramPdf) return UI.toast('The PDF reader did not load. Reload the page.', { tone: 'bad' });
  const f = await AX.u.pickFile('.pdf,application/pdf'); if (!f || !B) return;
  const at = B;
  let close0 = null, stop = false, R = null;
  UI.modal({ title: 'Reading the PDF', sub: f.name, size: 'narrow', body: h`<div class="im-st" id="dg-st">Opening…</div>`, foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button>`,
    onOpen(el, close) { close0 = close; }, onClose() { stop = true; } });
  try { R = await AX.readDiagramPdf(f, t => { const e = document.getElementById('dg-st'); if (e) e.textContent = t; if (stop) throw new Error('stopped'); }); }
  catch (e) { if (stop) return; close0(true); return UI.toast('Could not read this PDF: ' + e.message, { tone: 'bad', ms: 7000 }); }
  if (stop || B !== at) return;
  close0(true);
  if (!R.items.length) return UI.toast('No pictures were found in this PDF', { tone: 'warn', ms: 7000 });
  picsReview(f.name, R);
}
function picsReview(name, R) {
  const N = B.Q.length, at = B;
  const I = R.items.map(x => ({ n: x.n >= 1 && x.n <= N ? x.n : null, was: x.n, img: x.img, page: x.page, cut: x.cut, gap: x.gap, on: true }));
  const use = () => I.filter(x => x.on && x.n);
  const nums = () => new Set(use().map(x => x.n));
  const warns = x => !x.n ? [x.was ? 'The PDF says Q' + x.was + ', but this test has ' + fmt.plural(N, 'question') + '. Type the right number.' : 'No question number could be read here. Type the number, or leave it out.'] : [
    x.on && I.some(y => y !== x && y.on && y.n === x.n) && 'Question ' + x.n + ' has more than one picture. They are joined into one, below each other.',
    x.cut && 'This picture touches the next one. Check that nothing is cut off.',
    x.gap && 'There is a wide empty space in this picture. Check that it is not two pictures.',
    !wantsPic(B.Q[x.n - 1]) && 'This question does not mention a figure or a match table. Check the number.',
    B.Q[x.n - 1].img && 'This question already has a picture. It will be replaced.'].filter(Boolean);
  const item = (x, i) => { const w = warns(x), q = x.n && B.Q[x.n - 1]; return h`<div class="dg-it ${w.length ? 'warn' : ''} ${x.on ? '' : 'off'}" id="dg-${i}">
    <div class="pic" data-act="zoom" title="Tap to enlarge"><img src="${x.img}" alt="Picture from page ${x.page}"></div>
    <div class="grow"><div class="row gap6 wrap"><label class="b sm" for="dg-n${i}">Question</label><input class="inp sm" id="dg-n${i}" data-i="${i}" type="number" min="1" max="${N}" value="${x.n || ''}" style="width:84px"><span class="xs mut">page ${x.page}</span><span class="grow"></span>
      <label class="row gap6 sm"><input type="checkbox" data-on="${i}" ${x.on ? raw('checked') : ''}> Use</label></div>
      ${q ? h`<div class="qx"><b>${x.n}.</b> ${(q.q || (q.hi && q.hi.q) || '').slice(0, 220)}${q.q.length > 220 ? '…' : ''}</div>` : ''}
      ${join(w, t => h`<div class="xs mt8" style="color:var(--warn)">${icon('alert', 13)} ${t}</div>`)}</div></div>`; };
  const list = a => a.slice(0, 15).join(', ') + (a.length > 15 ? ' … (' + a.length + ')' : '');
  const head = () => {
    const S = nums(), miss = B.Q.map((q, i) => i + 1).filter(n => { const q = B.Q[n - 1]; return !q.img && !S.has(n) && /\b(figure|diagram|graph)\b|चित्र|आकृति|आरेख|ग्राफ|आलेख/i.test(q.q + ' ' + (q.hi ? q.hi.q : '')); });
    const chk = I.filter(x => x.on && warns(x).length).length, none = I.filter(x => x.on && !x.n).length;
    return h`<div class="callout ${chk || miss.length || R.empty.length ? 'warn' : 'ok'}">${icon(chk || miss.length || R.empty.length ? 'alert' : 'checkCircle')}<div class="sm"><div><b>${fmt.plural(S.size, 'question')} will get a picture.</b> ${chk ? chk + ' of the pictures below need a look.' : 'Look through them once, then press Add.'}</div>
      ${none ? h`<div>${fmt.plural(none, 'picture')} without a question number will not be added.</div>` : ''}
      ${R.empty.length ? h`<div>The PDF has a number but no picture for question ${list(R.empty.map(x => x.n))}.</div>` : ''}
      ${miss.length ? h`<div>These questions mention a figure but have no picture: ${list(miss)}.</div>` : ''}</div></div>`;
  };
  UI.modal({
    title: 'Check the pictures', sub: name, size: 'wide', sticky: true,
    body: h`<div id="dg-h">${head()}</div><div id="dg-l">${join(I, item)}</div>`,
    foot: h`<button class="btn ghost" data-close>Cancel</button><span class="sp"></span><button class="btn pri" data-act="add" ${use().length ? '' : raw('disabled')}>${icon('check', 16)} <span id="dg-c">Add to ${fmt.plural(nums().size, 'question')}</span></button>`,
    onOpen(el, close) {
      // a changed number can change the notes of other pictures too; the field being typed in is not drawn again
      const paint = () => { I.forEach((x, i) => { const o = el.querySelector('#dg-' + i), t = document.createElement('div'); AX.set(t, item(x, i)); o.replaceWith(t.firstElementChild); }); AX.set(el.querySelector('#dg-h'), head()); el.querySelector('#dg-c').textContent = 'Add to ' + fmt.plural(nums().size, 'question'); el.querySelector('[data-act=add]').disabled = !use().length; };
      el.addEventListener('change', e => {
        const d = e.target.dataset;
        if (d.on != null) I[+d.on].on = e.target.checked;
        else if (d.i != null) { const v = Number(e.target.value); I[+d.i].n = Number.isInteger(v) && v >= 1 && v <= N ? v : null; if (e.target.value && !I[+d.i].n) UI.toast('This test has questions 1 to ' + N, { tone: 'warn' }); }
        else return;
        paint();
      });
      AX.act(el, {
        zoom: b => b.classList.toggle('big'),
        async add(b) {
          if (B !== at) return close(true);
          await UI.busy(b, async () => {
            const done = [];
            try {
              for (const n of [...nums()].sort((x, y) => x - y)) {
                const P = use().filter(x => x.n === n).map(x => x.img), src = P.length > 1 ? await AX.stackPics(P) : P[0], d = await AX.compressDataUrl(src, 900, 0.85);
                if (!d) throw new Error('question ' + n);
                done.push({ q: B.Q[n - 1], d, old: B.Q[n - 1].img });
              }
            } catch (e) { return UI.toast('A picture could not be prepared (' + e.message + '). Nothing was changed.', { tone: 'bad', ms: 7000 }); }
            if (B !== at) return;
            done.forEach(x => { x.q.img = x.d; });
            dirty(true); close(true); refreshQ();
            UI.toast('Pictures added to ' + fmt.plural(done.length, 'question') + '. Press “' + (B.id ? 'Update test' : 'Publish test') + '” in Time & publish to save them for students.', { ms: 9000, action: { label: 'Undo', fn: () => { if (B !== at) return; done.forEach(x => { x.q.img = x.old; }); dirty(true); refreshQ(); } } });
          });
        }
      });
    }
  });
}
/* ---------- the test as TXT (admin only): tick what is needed, everything ticked goes into one file.
   The text is written exactly as it is saved. One thing alone is in the form the import (parser.js) reads.
   No request is made here: ticking and downloading again use the test that is already loaded. ---------- */
const picTxt = u => /^https?:/i.test(u) ? '[picture: ' + u + ']' : '[picture]';
const withPic = (t, u, sep) => [String(t || '').trim(), u ? picTxt(u) : ''].filter(Boolean).join(sep);
function txtPaper(Q, hi, mark) {
  let sec = '';
  return Q.map((q, i) => {
    const x = hi ? q.hi : q, out = [];
    if (q.sec && q.sec !== sec) out.push(q.sec, '');
    sec = q.sec;
    if (!x) out.push((i + 1) + '. ' + (mark ? '[हिंदी नहीं है]' : ''));
    else {
      out.push((i + 1) + '. ' + withPic(x.q, q.img, '\n'));
      x.options.forEach((o, j) => out.push('(' + L[j] + ') ' + withPic(o, q.oimg[j], ' ')));
    }
    return out.join('\n');
  }).join('\n\n') + '\n';
}
function txtKey(Q) {
  const rows = [];
  for (let i = 0; i < Q.length; i += 5) rows.push(Q.slice(i, i + 5).map((q, k) => (i + k + 1) + '. ' + (q.answer == null ? '-' : L[q.answer])).join('   '));
  return rows.join('\n') + '\n';
}
// every number is written, also without a solution: the import stops at a long gap in the numbers
const txtSol = (Q, hi) => Q.map((q, i) => (i + 1) + '. ' + withPic(hi ? q.hi && q.hi.explanation : q.explanation, q.eimg, '\n')).join('\n\n') + '\n';
function txtParts(Q) {
  const hi = Q.some(q => q.hi), n = Q.length;
  return [
    { id: 'en', name: 'English questions', head: 'ENGLISH QUESTIONS', n, text: m => txtPaper(Q, false, m) },
    { id: 'hi', name: 'हिंदी questions', head: 'HINDI QUESTIONS (हिंदी प्रश्न)', n: Q.filter(q => q.hi).length, text: m => txtPaper(Q, true, m) },
    { id: 'key', name: 'English answer key', head: 'ENGLISH ANSWER KEY', n: Q.filter(q => q.answer != null).length, text: () => txtKey(Q) },
    { id: 'hikey', name: 'हिंदी answer key', head: 'HINDI ANSWER KEY (हिंदी उत्तर कुंजी)', n: hi ? Q.filter(q => q.answer != null).length : 0, text: () => txtKey(Q) },
    { id: 'sol', name: 'English solutions', head: 'ENGLISH SOLUTIONS', n: Q.filter(q => q.explanation.trim() || q.eimg).length, text: () => txtSol(Q, false) },
    { id: 'hisol', name: 'हिंदी solutions', head: 'HINDI SOLUTIONS (हिंदी हल)', n: Q.filter(q => q.hi && q.hi.explanation.trim()).length, text: () => txtSol(Q, true) }
  ];
}
function txtFile(title, Q, P) {
  if (P.length === 1) return P[0].text(false);
  const bar = '='.repeat(48);
  return (title || 'Test') + '\nTotal questions: ' + Q.length + '\n\n' + P.map(p => bar + '\n' + p.head + '\n' + bar + '\n\n' + p.text(true)).join('\n\n');
}
const numText = a => a.slice(0, 12).join(', ') + (a.length > 12 ? ' … (' + a.length + ')' : '');
function txtModal(title, Q, hiState) {
  if (!Q.length) return UI.toast('This test has no questions yet', { tone: 'warn' });
  const P = txtParts(Q), base = (String(title || '').replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || 'Test').slice(0, 80);
  const nums = f => Q.map((q, i) => f(q) ? i + 1 : 0).filter(Boolean);
  const links = nums(q => [q.img, q.eimg, ...q.oimg].some(u => u && /^https?:/i.test(u))), pics = nums(q => [q.img, q.eimg, ...q.oimg].some(u => u && !/^https?:/i.test(u)));
  const noAns = nums(q => q.answer == null), noHi = Q.some(q => q.hi) ? nums(q => !hiOk(q)) : [];
  const notes = [
    hiState === 'load' && 'The Hindi could not be loaded. Close this and try again.',
    hiState === 'lost' && 'The saved Hindi does not match the questions of this test, so it cannot be downloaded.',
    noHi.length && 'Hindi is not complete in question ' + numText(noHi) + '.',
    noAns.length && 'No answer is set in question ' + numText(noAns) + '.',
    links.length && 'Pictures are written as a link: question ' + numText(links) + '.',
    pics.length && 'A TXT file cannot hold pictures. [picture] marks the place in question ' + numText(pics) + '.'
  ].filter(Boolean);
  UI.modal({
    title: 'Download as TXT', sub: title, size: 'narrow',
    body: h`<p class="sm mut">Tick what you need. Everything ticked comes in one TXT file.</p>
      <div class="bw-sw mt12" id="tx-p">${join(P, p => h`<label class="row gap6" style="padding:11px 14px;min-height:46px;${p.n ? '' : 'opacity:.5'}"><input type="checkbox" value="${p.id}" ${p.n ? raw('checked') : raw('disabled')}><span class="grow">${p.name}</span><span class="xs mut">${p.n ? p.n + ' of ' + Q.length : 'Not added'}</span></label>`)}</div>
      ${notes.length ? h`<div class="callout ${hiState ? 'warn' : 'info'} mt12" id="tx-notes">${icon(hiState ? 'alert' : 'info')}<div class="sm">${join(notes, n => h`<div>${n}</div>`)}</div></div>` : ''}`,
    foot: h`<button class="btn ghost" data-act="cp">${icon('copy', 16)} Copy</button><span class="sp"></span><button class="btn pri" data-act="dl">${icon('download', 16)} Download TXT</button>`,
    onOpen(el) {
      const btns = el.querySelectorAll('[data-act=cp],[data-act=dl]'), picked = () => P.filter(p => { const c = el.querySelector('#tx-p input[value="' + p.id + '"]'); return c && c.checked; });
      el.querySelector('#tx-p').addEventListener('change', () => { const no = !picked().length; btns.forEach(b => { b.disabled = no; }); });
      AX.act(el, {
        dl() { const S = picked(); if (!S.length) return; AX.u.download(base + ' - ' + (S.length === P.filter(p => p.n).length && S.length > 1 ? 'Full test' : S.map(p => p.name.replace('हिंदी', 'Hindi')).join(' + ')) + '.txt', '\ufeff' + txtFile(title, Q, S)); UI.toast('TXT downloaded'); },
        async cp() { const S = picked(); if (!S.length) return; const y = await AX.u.copy(txtFile(title, Q, S)); UI.toast(y ? 'Copied' : 'Could not copy. Use the download button.', y ? {} : { tone: 'bad' }); }
      });
    }
  });
}
// from the ⋮ menu of a test: the published questions and Hindi are read from the server
let txtBusy = false;
AX.testTxt = async t => {
  if (txtBusy || !AX.can('content', 'manage')) return;
  txtBusy = true; UI.toast('Preparing the test…');
  try {
    const [r, hr] = await Promise.all([AX.api.admin('test_get', { id: t.id }), AX.api.call('cbt_admin_lang', 'test_get', { id: t.id })]);
    if (!r.ok || !r.test) return UI.err(r.ok ? { error: 'not_found' } : r);
    const Q = (r.test.data || []).map(normQ), fits = hr.ok && hiAttach(Q, hr.hi);
    txtModal(r.test.title || t.title, Q, !hr.ok ? (hr.error === 'missing' ? '' : 'load') : hr.hi && !fits ? 'lost' : '');
  } finally { txtBusy = false; }
};
/* ---------- replace questions: new English + हिंदी question, answer and solution for chosen numbers, in one go ---------- */
// "41-45, 50" → [41,42,43,44,45,50] (only numbers this test has, each once)
function numList(s, max) {
  const out = [];
  String(s || '').split(/[,\s]+/).forEach(p => { const m = p.match(/^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/); if (!m) return; const a = +m[1], b = m[2] ? +m[2] : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b) && out.length < 300; n++) if (n >= 1 && n <= max && !out.includes(n)) out.push(n); });
  return out;
}
// pasted text that carries the real numbers (41., 42., 50.) is renumbered 1., 2., 3. so the readers take it; text already 1, 2, 3 stays
function renum(text, nums) {
  let t = String(text || '').replace(/\r/g, ''), pos = 0, hit = 0;
  for (let i = 0; i < nums.length; i++) {
    const re = new RegExp('^([ \\t]*(?:(?:Q(?:ues(?:tion)?)?|Sol(?:ution)?|Exp(?:lanation)?|Ans(?:wer)?)\\s*\\.?\\s*(?:no\\.?\\s*)?)?)' + nums[i] + '(?=\\s*[.):\\-–]|\\s+\\S)', 'gim');
    re.lastIndex = pos; const m = re.exec(t); if (!m) break;
    const lab = String(i + 1); t = t.slice(0, m.index) + m[1] + lab + t.slice(m.index + m[0].length); pos = m.index + m[1].length + lab.length; hit++;
  }
  return hit === nums.length ? t : String(text || '').replace(/\r/g, '');
}
function replaceModal(preset) {
  if (!window.CBTParser) return UI.toast('The question reader did not load. Reload the page.', { tone: 'bad' });
  const P = CBTParser, F = { nums: preset ? String(preset) : '', en: '', hi: '', key: '', sol: '', hsol: '' };
  const hiT = t => P.normHi ? P.normHi(t) : t;
  // everything read from the boxes, one entry per chosen number (null = that box is empty: the old one stays)
  const read = () => {
    const nums = numList(F.nums, B.Q.length), k = nums.length, R = { nums, en: [], hi: [], key: [], sol: [], hsol: [], solAns: [], warn: [] };
    if (!k) return R;
    if (F.en.trim()) { const qs = P.parse(renum(F.en, nums), '').questions; R.en = nums.map((n, i) => qs[i] && (qs[i].q || qs[i].options.some(Boolean)) ? qs[i] : null); if (qs.length !== k) R.warn.push('English: ' + qs.length + ' questions found for ' + k + ' numbers'); }
    if (F.hi.trim()) { const qs = P.parse(renum(hiT(F.hi), nums), '').questions; R.hi = nums.map((n, i) => qs[i] && (qs[i].q || qs[i].options.some(Boolean)) ? qs[i] : null); if (qs.length !== k) R.warn.push('हिंदी: ' + qs.length + ' questions found for ' + k + ' numbers'); }
    if (F.key.trim()) { const m = P.parseKey(hiKeyText(F.key)).map, real = nums.some(n => m[n] != null); R.key = nums.map((n, i) => { const v = real ? m[n] : m[i + 1]; return v == null ? null : v; }); }
    const ex = (txt, hi) => { const r = P.parseExplain(renum(hi ? hiT(txt) : txt, nums)); return { s: nums.map((n, i) => r.map[i + 1] != null ? r.map[i + 1].replace(/\s*⟦IMG:\d+⟧\s*/g, ' ').trim() : null), a: nums.map((n, i) => r.ans[i + 1] != null ? r.ans[i + 1] : null) }; };
    if (F.sol.trim()) { const r = ex(F.sol); R.sol = r.s; R.solAns = r.a; }
    if (F.hsol.trim()) R.hsol = ex(F.hsol, true).s;
    return R;
  };
  const ansOfR = (R, i) => R.key[i] != null ? R.key[i] : R.en[i] && R.en[i].answer != null ? R.en[i].answer : R.solAns[i] != null ? R.solAns[i] : null;
  const sumHtml = () => {
    const R = read(), k = R.nums.length;
    if (!F.nums.trim()) return h`<div class="hint">Type the question numbers to replace, e.g. <span class="mono">41-45, 50</span>. Then paste only what changes — an empty box keeps the old one.</div>`;
    if (!k) return h`<div class="callout warn">${icon('info')}<div class="sm">No valid numbers. This test has questions 1 – ${B.Q.length}.</div></div>`;
    const any = (F.en + F.hi + F.key + F.sol + F.hsol).trim();
    const yes = v => v ? h`<span class="pill ok">✓</span>` : h`<span class="mut">—</span>`;
    return h`${R.warn.length ? h`<div class="callout warn">${icon('alert')}<div class="sm">${R.warn.join(' · ')}. Check that each question starts with its number.</div></div>` : ''}
      <div class="tbl-wrap mt8"><table class="tbl sm"><thead><tr><th>Q</th><th>English</th><th>हिंदी</th><th>Answer</th><th>Solution</th><th>हिं Sol</th></tr></thead><tbody>
      ${join(R.nums.slice(0, 60), (n, i) => { const a = ansOfR(R, i), old = B.Q[n - 1];
        return h`<tr><td><b>${n}</b></td><td>${R.en[i] ? h`<span class="ell" style="max-width:180px;display:inline-block">${R.en[i].q.slice(0, 60) || '[options only]'}</span>` : yes(false)}</td><td>${yes(R.hi[i])}</td>
          <td>${a != null ? h`<b>${L[a]}</b>${old.answer != null && old.answer !== a ? h` <span class="xs mut">was ${L[old.answer]}</span>` : ''}` : R.en[i] ? h`<span style="color:var(--warn)">needed</span>` : yes(false)}</td><td>${yes(R.sol[i] != null)}</td><td>${yes(R.hsol[i] != null)}</td></tr>`; })}
      </tbody></table></div>${k > 60 ? h`<div class="xs mut">…and ${k - 60} more</div>` : ''}
      ${any ? '' : h`<div class="hint mt8">Paste at least one box.</div>`}`;
  };
  const box = (id, lbl, ph, hi) => h`<div class="fld"><label for="rp-${id}">${lbl}</label><textarea class="inp ${id === 'key' ? 'mono' : ''}" id="rp-${id}" data-f="${id}" rows="${id === 'key' ? 2 : 5}" ${hi ? raw('lang="hi"') : ''} placeholder="${ph}"></textarea></div>`;
  UI.modal({
    title: 'Replace questions', sub: 'New question (English + हिंदी), answer and solution for the numbers you choose — all at once.', size: 'wide',
    body: h`<div class="fld"><label for="rp-nums">Question numbers to replace</label><input class="inp" id="rp-nums" data-f="nums" value="${F.nums}" placeholder="e.g. 41-45, 50" autocomplete="off" inputmode="numeric"><div class="xs mut">This test has ${B.Q.length} questions. Paste the new ones in the same order, numbered 1, 2, 3 … or with their own numbers (41, 42 …).</div></div>
      <div class="grid g2 mt12" style="align-items:start">
        ${box('en', 'English questions', '1. New question …&#10;(A) …  (B) …  (C) …  (D) …&#10;2. …')}
        ${box('hi', 'हिंदी questions', '1. नया प्रश्न …&#10;(अ) …  (ब) …  (स) …  (द) …', true)}
        ${box('sol', 'English solutions', '1. (B) Because …&#10;2. …')}
        ${box('hsol', 'हिंदी solutions', '1. क्योंकि …&#10;2. …', true)}
      </div>
      ${box('key', 'Answer key', '1. B  2. D  3. A …   or   41-B, 42-D …')}
      <div class="callout info mt8">${icon('info')}<div class="xs">An empty box keeps the old one. A new English question clears that question’s old pictures, old solution and old हिंदी (they belonged to the old question) unless you paste new ones here. Students’ old scores do not change.</div></div>
      <div class="mt12" id="rp-sum">${sumHtml()}</div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="rpgo">${icon('check', 16)} Replace</button>`,
    onOpen(el, close) {
      const sum = AX.u.debounce(() => AX.set(el.querySelector('#rp-sum'), sumHtml()), 250);
      el.addEventListener('input', e => { const f = e.target.dataset && e.target.dataset.f; if (f) { F[f] = e.target.value; sum(); } });
      setTimeout(() => { const x = el.querySelector(preset ? '#rp-en' : '#rp-nums'); if (x) x.focus(); }, 60);
      AX.act(el, {
        rpgo() {
          const R = read(), k = R.nums.length;
          if (!k) return UI.toast('Type the question numbers first, e.g. 41-45', { tone: 'warn' });
          if (!(F.en + F.hi + F.key + F.sol + F.hsol).trim()) return UI.toast('Paste at least one box', { tone: 'warn' });
          let n = 0, noAns = 0, hiCh = false, enCh = false;
          R.nums.forEach((num, i) => {
            const q = B.Q[num - 1], e = R.en[i], hq = R.hi[i], a = ansOfR(R, i); let ch = false;
            if (e) { q.q = e.q; q.options = e.options.slice(); q.img = null; q.oimg = [null, null, null, null]; q.gap = false; enCh = ch = true;
              if (R.sol[i] == null) { q.explanation = ''; q.eimg = null; }
              if (q.hi) { if (!hq) { q.hi.q = ''; q.hi.options = ['', '', '', '']; } if (R.hsol[i] == null) q.hi.explanation = ''; hiCh = true; }
              if (a == null) { q.answer = null; noAns++; } }
            if (a != null && q.answer !== a) { q.answer = a; enCh = ch = true; }
            if (R.sol[i] != null) { q.explanation = R.sol[i]; q.eimg = null; enCh = ch = true; }
            if (hq || R.hsol[i] != null) { const x = q.hi || blankHi(); if (hq) { x.q = hq.q; x.options = hq.options.slice(); } if (R.hsol[i] != null) x.explanation = R.hsol[i]; q.hi = x; hiCh = ch = true; }
            if (q.hi && hiEmpty(q.hi)) q.hi = null;
            if (ch) n++;
          });
          if (!n) return UI.toast('Nothing to change: the boxes match what is there', { tone: 'warn' });
          if (enCh) dirty(true); if (hiCh) dirtyHi();
          close(); B.view = Object.assign(B.view, { filter: 'all', sec: null, find: '', page: 0 });
          if (B.step === S_CHECK) refreshQ(); else go(S_CHECK);
          UI.toast(fmt.plural(n, 'question') + ' replaced. Press “' + (B.id ? 'Update test' : 'Publish test') + '” in Time & publish to save it for students.', { ms: 7000, action: { label: 'Go there', fn: () => go(S_PUB) } });
          if (noAns) UI.toast(fmt.plural(noAns, 'new question') + ' without an answer — set it in Answer key', { tone: 'warn', ms: 7000 });
          setTimeout(() => jumpQ(R.nums[0] - 1), 300);
        }
      });
    }
  });
}
/* ---------- Hindi helpers ---------- */
const blankHi = () => ({ q: '', options: ['', '', '', ''], explanation: '' });
function enPaper() {
  return B.Q.map((q, i) => (i + 1) + '. ' + (q.q || '[image]') + '\n' + q.options.map((o, j) => '(' + L[j] + ') ' + (o || '[image]')).join('\n') + (q.explanation ? '\nSolution: ' + q.explanation : '')).join('\n\n');
}
function secModal() {
  let S = [];
  { let cur = null; B.Q.forEach(q => { const n = q.sec || ''; if (cur && cur.name === n) cur.count++; else S.push(cur = { name: n, count: 1 }); }); if (!S.some(x => x.name)) S = []; else S = S.map(x => ({ name: x.name || 'General', count: x.count })); }
  const rows = () => S.length ? h`${join(S, (s, i) => h`<div class="row" style="margin-bottom:8px"><input class="inp sm" style="flex:2" value="${s.name}" placeholder="Section name" data-si="${i}" data-k="name" aria-label="Section name"><input class="inp sm num" style="flex:1;max-width:110px" type="number" min="0" value="${s.count}" data-si="${i}" data-k="count" aria-label="Questions"><span class="xs mut">questions</span><button class="ibtn sm" data-act="rm" data-i="${i}" aria-label="Remove">${icon('x', 15)}</button></div>`)}
    <div class="sm mut" id="ssum">Total ${S.reduce((a, x) => a + (+x.count || 0), 0)} of ${B.Q.length} questions</div>` : h`<div class="well sm mut">No sections. The test shows all questions together. For NEET or JEE, students see subject tabs when sections are set.</div>`;
  UI.modal({
    title: 'Subjects / sections', sub: 'Students see one tab per section, in this order. Sections are given to questions from the top, by count.', size: 'wide',
    body: h`<div class="bw-chips" style="margin:0 0 14px"><button type="button" data-act="pre" data-v="neet">NEET · Physics, Chemistry, Botany, Zoology (45 each)</button><button type="button" data-act="pre" data-v="jee">JEE · Physics, Chemistry, Mathematics (30 each)</button></div><div id="sr">${rows()}</div>
      <button class="btn sm ghost mt8" data-act="add">${icon('plus', 15)} Add section</button>`,
    foot: h`<button class="btn ghost danger" data-act="none">No sections</button><span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="apply">${icon('check', 16)} Apply to questions</button>`,
    onOpen(el, close) {
      const redraw = () => AX.set(el.querySelector('#sr'), rows());
      el.addEventListener('input', e => { const t = e.target; if (t.dataset.si == null) return; const s = S[+t.dataset.si]; if (t.dataset.k === 'count') s.count = +t.value || 0; else s.name = t.value; const x = el.querySelector('#ssum'); if (x) x.textContent = `Total ${S.reduce((a, y) => a + (+y.count || 0), 0)} of ${B.Q.length} questions`; });
      AX.act(el, {
        pre(b) { S = b.dataset.v === 'neet' ? [{ name: 'Physics', count: 45 }, { name: 'Chemistry', count: 45 }, { name: 'Botany', count: 45 }, { name: 'Zoology', count: 45 }] : [{ name: 'Physics', count: 30 }, { name: 'Chemistry', count: 30 }, { name: 'Mathematics', count: 30 }]; redraw(); },
        add() { S.push({ name: '', count: 0 }); redraw(); },
        rm(b) { S.splice(+b.dataset.i, 1); redraw(); },
        none() { B.Q.forEach(q => q.sec = ''); dirty(true); close(true); refreshQ(); UI.toast('Sections removed'); },
        apply() {
          if (!B.Q.length) return UI.toast('Add the questions first', { tone: 'warn' });
          let i = 0;
          for (const s of S) { const n = Math.max(0, +s.count || 0); for (let k = 0; k < n && i < B.Q.length; k++) B.Q[i++].sec = (s.name || '').trim(); }
          if (i < B.Q.length) { const last = S.length ? (S[S.length - 1].name || '').trim() : ''; for (; i < B.Q.length; i++) B.Q[i].sec = last; }
          dirty(true); close(true); B.view.sec = null; refreshQ(); UI.toast('Sections applied');
        }
      });
    }
  });
}
function findModal() {
  const count = (f, cs) => { if (!f) return 0; let n = 0; const re = new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs ? 'g' : 'gi'); B.Q.forEach(q => [q.q, ...q.options, q.explanation].forEach(t => { n += (String(t).match(re) || []).length; })); return n; };
  UI.modal({
    title: 'Find & replace', sub: 'Changes the question text, options and explanations of every question.', size: 'narrow',
    body: h`<div class="col gap16"><div class="fld"><label for="fr-f">Find</label><input class="inp" id="fr-f" autocomplete="off" value="${B.view.find}"><div class="hint" id="fr-n"></div></div>
      <div class="fld"><label for="fr-r">Replace with</label><input class="inp" id="fr-r" autocomplete="off"></div>
      <label class="check"><input type="checkbox" id="fr-c"><span>Match upper / lower case</span></label></div>`,
    foot: h`<span class="sp"></span><button class="btn ghost" data-close>Close</button><button class="btn pri" data-act="go">Replace all</button>`,
    onOpen(el, close) {
      const f = el.querySelector('#fr-f'), r = el.querySelector('#fr-r'), c = el.querySelector('#fr-c'), n = el.querySelector('#fr-n');
      const upd = () => { const x = count(f.value, c.checked); n.textContent = f.value ? (x ? x + ' matches' : 'No match') : ''; };
      f.addEventListener('input', upd); c.addEventListener('change', upd); upd();
      AX.act(el, { go() {
        const x = count(f.value, c.checked); if (!x) return UI.toast('Nothing to replace', { tone: 'warn' });
        const re = new RegExp(f.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), c.checked ? 'g' : 'gi'), to = r.value;
        B.Q.forEach(q => { q.q = q.q.replace(re, () => to); q.options = q.options.map(o => o.replace(re, () => to)); q.explanation = q.explanation.replace(re, () => to); });
        dirty(true); close(true); refreshQ(); UI.toast(fmt.plural(x, 'match', 'matches') + ' replaced');
      } });
    }
  });
}

/* ---------- step 2: questions — English paper | हिंदी paper ---------- */
function vPaper() {
  const st = stats(), q0 = B.Q[0], dis = B.ro ? raw('disabled') : '';
  const TONE = { paste: 'lav', pdf: 'pink', docx: 'blue', image: 'grn', json: 'yel' };
  const src = (k, ic, t, act) => h`<button class="bw-tile t-${TONE[k]}" data-act="${act || 'imp'}" data-src="${k}" ${dis}><span class="bw-ti">${icon(ic, 18)}</span><span>${t}</span></button>`;
  const srcs = act => h`${src('paste', 'fileText', 'Paste text', act)}${src('pdf', 'pdf', 'PDF', act)}${src('docx', 'doc', 'Word', act)}${src('image', 'image', 'Photo', act)}${src('json', 'db', 'Old test file', act)}`;
  const h0 = B.Q.find(q => q.hi && q.hi.q);
  return h`<div class="bw-h"><h2>Questions</h2><p>Only the questions and options here. Put the <b>English paper</b> on the left; if Hindi-medium students also take this test, put the <b>हिंदी paper</b> on the right — the same questions in the same order (1, 2, 3 …). The answer key comes in step 3 and the solutions in step 4.</p></div>
  <div class="bw-two">
    <div class="card bw-lp"><div class="bw-lh"><span class="bw-lg">A</span><div class="grow"><b>English paper</b><div class="xs mut">Needed</div></div>${st.n ? UI.pill(fmt.plural(st.n, 'question'), 'ok') : UI.pill('Not added', 'warn')}</div>
      ${q0 ? h`<div class="bw-prev"><b>1.</b> ${(q0.q || '[image]').slice(0, 150)}${q0.q.length > 150 ? '…' : ''}</div>` : ''}
      <div class="bw-src">${srcs()}</div>
      <div class="row wrap gap6 mt12">${B.ro ? '' : h`<button class="btn sm bw-type" data-act="qadd">${icon('plus', 15)} Type a question</button>`}${st.n ? h`<span class="xs mut">Adding again asks: after these, or replace them.</span>` : ''}</div></div>
    <div class="card bw-lp"><div class="bw-lh"><span class="bw-lg hi">अ</span><div class="grow"><b>हिंदी paper</b><div class="xs mut">Optional · for Hindi-medium students</div></div>${st.hiAny ? UI.pill(st.hiDone + ' of ' + st.n, st.hiAll ? 'ok' : 'warn') : UI.pill('Not added')}</div>
      ${!st.n ? h`<div class="callout info">${icon('info')}<div class="sm">Add the English paper first. The Hindi is matched to it by question number.</div></div>` : h`
        ${h0 ? h`<div class="bw-prev" lang="hi"><b>${B.Q.indexOf(h0) + 1}.</b> ${h0.hi.q.slice(0, 150)}${h0.hi.q.length > 150 ? '…' : ''}</div>` : ''}
        <div class="bw-src">${srcs('imphi')}</div>
        <div class="row wrap gap6 mt12"><button class="btn sm bw-type" data-act="hicopy">${icon('copy', 15)} Copy English paper (to translate)</button>${st.hiAny ? h`<span class="xs mut">Adding again asks: fill only the empty ones, or replace.</span>` : ''}</div>
        ${st.hiAny && !st.hiAll ? h`<div class="xs mt8" style="color:var(--warn)">${fmt.plural(st.hiMiss, 'question')} still without Hindi. Until every question has Hindi, Hindi-medium students get this test in English. Fix them in step 5.</div>` : ''}`}</div>
  </div>
  ${st.n && !B.ro ? h`<div class="card mt16"><div class="bw-lh" style="margin-bottom:0"><span class="bw-lg">${icon('image', 20)}</span><div class="grow"><b>Diagrams and match tables</b><div class="xs mut">One PDF with all of them. Each goes into its own question by the number written with it (Q12). You check them before they are added.</div></div>${UI.pill(fmt.plural(B.Q.filter(q => q.img).length, 'picture'))}</div>
    <div class="bw-act"><button class="btn sm" data-act="picspdf">${icon('upload', 15)} Upload the pictures PDF</button></div></div>` : ''}
  <div class="callout info mt16">${icon('info')}<div class="sm"><b>What works best</b><br>Each question starts with its number (<span class="mono">1.</span> or <span class="mono">Q1.</span>), options are <span class="mono">(A)…(D)</span>, <span class="mono">(1)…(4)</span> or <span class="mono">(अ)…(द)</span>, and subject headings like <i>Physics</i> start a section. A key after the words “Answer key” is picked up too.</div></div>
  ${navBtns(S_DET, S_KEY, 'Next: Answer key')}`;
}
// the हिंदी paper: the same importer as English (paste, PDF, Word, photo, old file); question n gets the Hindi of n
async function doImportHi(src) {
  if (!B.Q.length) return UI.toast('Add the English paper first — the Hindi is matched to it by question number', { tone: 'warn' });
  if (!AX.importQuestions) return UI.toast('The import tool did not load. Reload the page.', { tone: 'bad' });
  const had = B.Q.filter(q => q.hi && q.hi.q.trim()).length;
  const r = await AX.importQuestions({ source: src, lang: 'hi', noKey: true, en: B.Q.map(q => q.q), existing: had });
  if (!r || !B) return;
  const qs = r.questions || [], all = r.mode === 'replace' || !had, hk = {};
  let n = 0;
  B.Q.forEach((q, i) => {
    const p = qs[i], x = q.hi || blankHi();
    if (!p) { if (r.mode === 'replace' && q.hi) { x.q = ''; x.options = ['', '', '', '']; q.hi = hiEmpty(x) ? null : x; } return; }
    let ch = false;
    if (p.q && (all || !x.q.trim())) { x.q = p.q; ch = true; }
    p.options.forEach((o, j) => { if (o && (all || !x.options[j].trim())) { x.options[j] = o; ch = true; } });
    if (ch) { q.hi = x; n++; }
    if (p.answer != null) hk[i] = p.answer;
  });
  if (Object.keys(hk).length) B.hiKey = hk;   // a key printed in the Hindi paper: compared with the English one in step 3
  dirtyHi(); render();
  UI.toast(fmt.plural(n, 'question') + ' got Hindi' + (B.hiKey && Object.keys(hk).length ? ' · the Hindi paper’s answer key is checked in step 3' : ''));
  if (qs.length !== B.Q.length) UI.toast('The Hindi paper has ' + qs.length + ' questions, the English paper ' + B.Q.length + '. Check the numbers in step 5.', { tone: 'warn', ms: 8000 });
}
async function doImport(src) {
  if (src === 'exp') {
    if (!B.Q.length) return UI.toast('Add or import the questions first, then the explanations', { tone: 'warn' });
    return explainModal();
  }
  if (src === 'key') return go(S_KEY);
  if (!AX.importQuestions) return UI.toast('The import tool did not load. Reload the page.', { tone: 'bad' });
  const r = await AX.importQuestions({ source: src, existing: B.Q.length, noKey: true });
  if (!r || !B) return;
  const qs = (r.questions || []).map(normQ);
  if (r.mode === 'replace') B.Q = qs; else B.Q = B.Q.concat(qs);
  const j = r.meta || {};
  if (j.title && (!B.meta.title || r.json)) B.meta.title = j.title;
  if (r.json) { if (j.duration) B.meta.duration = j.duration; if (j.correct != null) B.meta.correct = j.correct; if (j.wrong != null) B.meta.wrong = j.wrong; if (j.lockBack != null) B.meta.lock_back = !!j.lockBack; }
  B.view = Object.assign(B.view, { filter: 'all', sec: null, find: '', page: 0 });
  dirty(true);
  UI.toast(fmt.plural(qs.length, 'question') + (r.mode === 'replace' ? ' imported (replaced the old ones)' : ' added') + '. Add the हिंदी paper too, or press Next.');
  go(S_Q);
}

/* ---------- step 4: schedule & access ---------- */
function phases(m) {
  const dur = +m.duration || 180, now = Date.now(), out = [];
  if (m.opens_at) out.push({ ic: 'lock', t: 'Before it opens', d: 'Students see the test with “Opens ' + fmt.dt(m.opens_at) + '” and cannot start it.', on: now < m.opens_at, when: 'until ' + fmt.dt(m.opens_at) });
  out.push({ ic: 'play', t: m.closes_at ? 'Live' : 'Open', d: (m.closes_at ? 'Students can start until ' + fmt.dt(m.closes_at) + '.' : 'Students can start any time.') + ' Each attempt gets the full ' + dur + ' minutes.' + (m.practice ? ' Practice mode: the correct answer and explanation show right after each question.' : ''),
    on: (!m.opens_at || now >= m.opens_at) && (!m.closes_at || now < m.closes_at), when: (m.opens_at ? fmt.dt(m.opens_at) : 'From publishing') + (m.closes_at ? ' → ' + fmt.dt(m.closes_at) : '') });
  if (m.closes_at) out.push({ ic: 'clock', t: 'Live has ended', d: m.result_at ? 'No new start. Students who wrote it see only “Submitted” — no score, rank or answer key yet.' : 'No new start after the live end. Scores show straight after each attempt (no result time set).', on: now >= m.closes_at && (!m.result_at || now < m.result_at), when: 'from ' + fmt.dt(m.closes_at) });
  else if (m.result_at) out.push({ ic: 'clock', t: 'Waiting for the result', d: 'Students who finish see only “Submitted” until the result time.', on: now < m.result_at, when: 'until ' + fmt.dt(m.result_at) });
  if (m.result_at) out.push({ ic: 'trophy', t: 'Result & answer key', d: 'Score, rank and the answer key with explanations show by themselves. Rank counts each student’s first attempt.', on: now >= m.result_at, when: fmt.dt(m.result_at) });
  else if (!m.closes_at) out.push({ ic: 'trophy', t: 'Result', d: m.practice ? 'Answers are shown during the test.' : 'Each student sees the score, rank and answer key as soon as they submit.', on: false, when: 'Straight away' });
  return out;
}
// live = a live end or result time, or a start still to come; a past start alone is only the date shown on the card
const isLive = m => !!(m.closes_at || m.result_at || (m.opens_at && m.opens_at > Date.now()));
function vSchedule() {
  const m = B.meta, err = liveError(m), warn = liveWarn(m), live = isLive(m);
  return h`<div class="bw-h"><h2>Time & publish</h2><p>Choose when students can start and when the result comes (or leave it open any time), check the list, then publish. Times are as per this device.</p></div>
  <fieldset class="bw-fs" ${B.ro ? raw('disabled') : ''}>
  <div class="card"><div class="card-h">${icon('send')}<h3>How do students get this test?</h3></div>
    <div class="bs-mode" role="radiogroup" aria-label="Live or test list">
      <button type="button" role="radio" aria-checked="${!!live}" class="bs-mo t-lav ${live ? 'on' : ''}" data-act="modeLive"><span class="bs-ck">${icon('check', 14)}</span><span class="bs-mi">${icon('live', 20)}</span><b>Live test</b><span>A fixed time window, live rank, result at a set time.</span></button>
      <button type="button" role="radio" aria-checked="${!live}" class="bs-mo t-grn ${live ? '' : 'on'}" data-act="openNow"><span class="bs-ck">${icon('check', 14)}</span><span class="bs-mi">${icon('list', 20)}</span><b>Straight to the test list</b><span>No live. Students start it any time; result and answer key right after submitting.</span></button>
    </div>
    ${live ? '' : h`<div class="form-grid mt16" id="bs-f">${UI.dtField({ name: 'opens_at', label: 'Date shown to students (optional)', value: m.opens_at, placeholder: 'Not shown', title: 'Date shown on the test card', hint: 'Shown on the test card as “Held on …”. Use a past date, e.g. yesterday when a test is uploaded again. Empty = no date.', full: true })}</div>`}</div>
  ${live ? h`<div class="card mt16"><div class="card-h">${icon('calendar')}<h3>Times</h3><span class="grow"></span>${m.opens_at || m.closes_at || m.result_at ? h`<button type="button" class="btn xs ghost" data-act="clrTimes">${icon('x', 13)} Clear all</button>` : ''}</div>
    <div class="bw-pg bw-tq"><button type="button" class="bw-pre t-lav" data-act="fill"><b>${icon('zap', 14)} Tonight</b><small>Live till 9 PM · result 10 PM</small></button><button type="button" class="bw-pre t-grn" data-act="openNow"><b>${icon('list', 14)} Open now</b><small>No live window</small></button>${m.closes_at && !m.result_at ? h`<button type="button" class="bw-pre t-blue" data-act="res1h"><b>${icon('clock', 14)} +1 h result</b><small>1 h after live ends</small></button>` : ''}</div>
    <div id="bs-f" class="form-grid">
      ${UI.dtField({ name: 'opens_at', label: 'Opens at', value: m.opens_at, placeholder: 'Open now', title: 'When can students start?', hint: 'Empty = students can start as soon as you publish.' })}
      ${UI.dtField({ name: 'closes_at', label: 'Live ends', value: m.closes_at, placeholder: 'No end', title: 'Live ends — no new start after', hint: 'No new start after this time. Empty = never closes.', min: m.opens_at || undefined })}
      ${UI.dtField({ name: 'result_at', label: 'Result & answer key at', value: m.result_at, placeholder: 'Straight after submitting', title: 'When do results and the answer key show?', hint: 'Until then students only see “Submitted”.', full: true, min: m.closes_at || m.opens_at || undefined })}
    </div>
    ${err ? h`<div class="callout bad mt16">${icon('alert')}<div class="sm"><b>${err}</b></div></div>` : warn ? h`<div class="callout warn mt16">${icon('info')}<div class="sm">${warn}</div></div>` : ''}
    ${!m.closes_at ? h`<div class="callout warn mt16">${icon('info')}<div class="sm">Set a <b>Live ends</b> time. Without it students see this as a normal test in the list, not live.</div></div>` : ''}
  </div>` : ''}
  <div class="card mt16"><div class="card-h">${icon('zap')}<h3>Practice mode</h3></div>
    <div class="bw-sw">${sw('practice', m.practice, 'Instant answers (practice)', 'After each question students see the correct answer and the explanation. Not for ranked live tests.')}</div>
    ${m.practice && m.result_at ? h`<div class="callout bad mt12">${icon('alert')}<div class="sm">Practice tests show answers at once: clear the result time or turn practice off.</div></div>` : ''}
  </div></fieldset>
  <div class="card mt16"><div class="card-h">${icon('eye')}<h3>What students will see</h3></div>
    <div class="bs-tl">${join(phases(m), p => h`<div class="bs-ph ${p.on ? 'on' : ''}"><span class="bd">${icon(p.ic)}</span><div class="grow"><div class="row wrap gap6"><b>${p.t}</b>${p.on ? UI.pill('Now', 'pri') : ''}</div><div class="when">${p.when}</div><div class="sm tx2">${p.d}</div></div></div>`)}</div>
    <div class="xs mut mt8">${m.active ? 'Visible to students' : 'Hidden from students (turn on “Visible to students” in Details)'}${m.free_preview ? ' · Free preview: open even if the series is paid' : ''}${m.lock_back ? ' · Going back is locked' : ''}</div>
  </div>
`;
}

/* ---------- step 6: time & publish ---------- */
function vFinal() { return B.justPublished ? vPublish() : h`${vSchedule()}<div class="mt24"></div>${vPublish()}`; }
function vPublish() {
  const m = B.meta, st = stats(), s = series(m.series_id), err = liveError(m);
  const f = (B.cat.folders || []).find(x => x.id === m.folder_id);
  if (B.justPublished) {
    const p = B.justPublished;
    return h`<div class="card bp-done"><div class="big">${icon('check')}</div><h2 class="disp" style="font-size:28px">${p.update ? 'Test updated' : 'Test published'}</h2>
      <p class="mut mt8">“${m.title}” ${m.active ? (m.opens_at && m.opens_at > Date.now() ? 'opens for students on ' + fmt.dt(m.opens_at) : 'is live for students now') : 'is saved but hidden from students'}.${p.metaOnly ? ' Questions were unchanged, so only the details and schedule were saved.' : ''}</p>
      ${(p.copies || []).length ? h`<div class="col gap6 mt16" id="bp-cp"><div class="sm"><b>Also added to</b></div>${join(p.copies, c => h`<div class="row gap6" style="justify-content:center"><span class="sm">${c.name}</span><button class="btn xs ghost" data-act="cpOpen" data-id="${c.id}">Open</button></div>`)}</div>` : ''}
      <div class="row wrap mt24" style="justify-content:center"><button class="btn" data-act="pubShare">${icon('link', 16)} Share link</button>${AX.can('results') ? h`<button class="btn" data-act="pubAna">${icon('chart', 16)} Analytics</button>` : ''}<button class="btn" data-act="pubEdit">${icon('edit', 16)} Keep editing</button><button class="btn" data-act="pubNew">${icon('plus', 16)} New test</button><button class="btn pri" data-act="pubDone">${icon('check', 16)} Done</button></div></div>`;
  }
  const secs = secList();
  const ck = (tone, t, d, s2) => h`<div class="bp-ck"><span class="ci ${tone}">${icon(tone === 'ok' ? 'check' : tone === 'warn' ? 'info' : 'alert', 15)}</span><div class="grow"><b>${t}</b>${d ? h`<div class="xs mut">${d}</div>` : ''}</div>${s2 ? h`<button class="btn xs ghost" data-act="step" data-s="${s2}">Fix</button>` : ''}</div>`;
  const missing = B.Q.filter(q => q.answer == null).length, other = B.Q.filter(q => bad(q) && q.answer != null).length + B.Q.filter(q => q.answer == null && problems(q).length > 1).length;
  const blockers = !m.title.trim() || !m.series_id || !st.n || !!err || (m.folder_id === '__new' && !m.folderNew.trim());
  return h`<div class="grid g2" style="align-items:start">
    <div class="card"><div class="card-h">${icon('shieldCheck')}<h3>Checklist</h3></div>
      ${m.title.trim() ? ck('ok', 'Test name', m.title) : ck('bad', 'Add a test name', 'Students see this name', 1)}
      ${m.series_id ? ck('ok', 'Series', (s ? s.title : '') + (f ? ' · ' + f.title : m.folder_id === '__new' ? ' · new folder “' + (m.folderNew || '') + '”' : '')) : ck('bad', 'Choose a series', 'Create one in Test series first', 1)}
      ${alsoL().length ? ck('ok', 'Also goes to', alsoL().map(x => series(x).title).join(' · ')) : ''}
      ${m.folder_id === '__new' && !m.folderNew.trim() ? ck('bad', 'Name the new folder', '', 1) : ''}
      ${st.n ? ck('ok', fmt.plural(st.n, 'question'), secs.some(x => x.name) ? secs.map(x => (x.name || 'No section') + ' ' + x.n).join(' · ') : 'No sections') : ck('bad', 'Add at least one question', '', S_Q)}
      ${st.n ? (missing ? ck('warn', missing + ' without a correct answer', 'They are counted as wrong for nobody — fix them before students attempt.', S_KEY) : ck('ok', 'Every question has an answer')) : ''}
      ${st.n && st.nb - missing > 0 ? ck('warn', (st.nb - missing) + ' with an empty option or text', 'You can still publish.', S_CHECK) : ''}
      ${err ? ck('bad', err, '') : ck('ok', 'Schedule', schedLine(m) + (m.closes_at ? ' · live till ' + fmt.dt(m.closes_at) : '') + (m.result_at ? ' · result ' + fmt.dt(m.result_at) : ''))}
      ${liveWarn(m) ? ck('warn', 'Result comes out before late starters finish', 'You will be asked to confirm.') : ''}
      ${!m.active ? ck('warn', 'Hidden from students', 'Turn on “Visible to students” in Details when ready.', 1) : ''}
      ${canSyl() && (B.syl0 != null || m.sylNew) ? (String(m.syllabus || '').trim() ? ck('ok', 'Syllabus', 'Shown under the test in the app') : ck('warn', 'No syllabus yet', 'Students see a Syllabus button under the test. Write it in Details.', 1)) : ''}
      ${hiCheck(ck, st)}
    </div>
    <div class="col gap16"><div class="card"><div class="card-h">${icon('fileText')}<h3>Summary</h3></div>
      <dl class="kv"><dt>Questions</dt><dd>${st.n}</dd><dt>Marking</dt><dd>+${m.correct} / −${m.wrong} · max ${fmt.num(st.max)}</dd><dt>Duration</dt><dd>${+m.duration || 180} min</dd>
        <dt>Opens</dt><dd>${m.opens_at ? fmt.dt(m.opens_at) : 'When published'}</dd><dt>Live ends</dt><dd>${m.closes_at ? fmt.dt(m.closes_at) : '—'}</dd><dt>Result</dt><dd>${m.result_at ? fmt.dt(m.result_at) : 'Straight after submitting'}</dd>
        <dt>Mode</dt><dd>${m.practice ? 'Practice (instant answers)' : 'Normal test'}</dd><dt>Medium</dt><dd>${st.hiAll ? 'English + हिंदी' : st.hiAny ? 'English (Hindi ' + st.hiDone + '/' + st.n + ')' : 'English only'}</dd><dt>Access</dt><dd>${[m.active ? 'Visible' : 'Hidden', m.free_preview ? 'Free preview' : '', m.lock_back ? 'No going back' : ''].filter(Boolean).join(' · ')}</dd>
        ${B.id ? h`<dt>Attempts</dt><dd>${B.results}</dd>` : ''}</dl></div>
      ${B.ro ? h`<div class="callout info">${icon('lock')}<div class="sm">View access only — you cannot publish.</div></div>` : h`<div class="card glass" id="bp-box">
        ${B.id && !B.qDirty ? h`<div class="xs mut" style="margin-bottom:10px">Questions are unchanged, so only the details and schedule${B.hiDirty ? ' and the Hindi text' : ''} will be saved.</div>` : B.id && B.results ? h`<div class="callout warn" style="margin-bottom:12px">${icon('info')}<div class="xs">${fmt.plural(B.results, 'student')} already attempted it. Their scores stay. If you removed or reordered questions, old question reports may point to a different question.</div></div>` : ''}
        <div class="bp-row"><button class="btn ghost bp-back" data-act="step" data-s="${S_CHECK}" aria-label="Back to Check & edit">${icon('arrowL', 16)} Back</button><button class="btn pri lg bp-go" data-act="publish" ${blockers ? raw('disabled') : ''}>${icon('send', 18)} ${B.id ? 'Update test' : 'Publish test'}</button></div>
        <div id="bp-prog" class="hide mt12"><div class="progress"><i style="width:0%"></i></div><div class="xs mut mt8" id="bp-st"></div></div>
        ${blockers ? h`<div class="xs mut mt8" style="text-align:center">Fix the red items first.</div>` : ''}</div>`}
    </div></div>
  ${B.ro ? navBtns(S_CHECK, 0) : ''}`;
}
// the Hindi line of the checklist
function hiCheck(ck, st) {
  if (st.hiAny && B.noLang) return ck('bad', 'Hindi cannot be saved yet', B.noLang === 'missing' ? 'Run supabase_v41_medium.sql in Supabase, then publish again. The English test is saved.' : 'Could not load the Hindi part (' + B.noLang + ').');
  if (!st.hiAny) return ck('ok', 'English only', 'Hindi-medium students also get this test in English. To add Hindi: Questions → हिंदी.');
  if (st.hiAll) return ck('ok', 'Hindi ready · हिंदी ✓', 'Hindi-medium students get every question in Hindi.' + (st.hiSol ? ' ' + fmt.plural(st.hiSol, 'solution') + ' only in English (shown in English to them).' : ''));
  return ck('warn', 'Hindi ' + st.hiDone + ' of ' + st.n, 'Incomplete Hindi is never shown: Hindi-medium students get the whole test in English until every question has Hindi.', S_CHECK);
}
// save the Hindi text next to the test (after the test itself, so it fits the questions just saved)
async function saveHi(id, metaOnly) {
  const any = B.Q.some(q => q.hi);
  if (B.noLang === 'missing' && !any) return { ok: true, skip: true };
  const need = B.hiDirty || (!metaOnly && (any || B.hiServer)) || (B.hiServer && !B.hiServer.fresh && any);
  if (!need) return { ok: true, skip: true };
  const r = any ? await AX.api.call('cbt_admin_lang', 'test_set', { id, data: B.Q.map(q => q.hi || blankHi()) }) : await AX.api.call('cbt_admin_lang', 'test_clear', { id });
  if (r.ok) { B.hiDirty = false; B.noLang = ''; B.hiServer = any && !r.cleared ? { ready: !!r.ready, fresh: true, done: r.done || 0 } : null; AX.cache.drop('lang'); }
  return r;
}
async function resolveFolder(sid, m) {
  if (m.folder_id && m.folder_id !== '__new') return (B.cat.folders || []).some(f => f.id === m.folder_id && f.series_id === sid) ? m.folder_id : null;
  const name = (m.folder_id === '__new' ? m.folderNew : '').trim(); if (!name) return null;
  const f = (B.cat.folders || []).find(x => x.series_id === sid && String(x.title).trim().toLowerCase() === name.toLowerCase());
  if (f) return f.id;
  const r = await AX.api.admin('folder_save', { series_id: sid, title: name });
  if (!r.ok) throw new Error('Could not create the folder');
  return r.id;
}
async function publish(btn) {
  if (!B || B.ro) return;
  const m = B.meta;
  if (!B.Q.length) return UI.toast('No questions yet', { tone: 'warn' });
  const title = m.title.trim(), sid = m.series_id;
  if (!title) return UI.toast('Please enter a test name', { tone: 'warn' });
  if (!sid) return UI.toast('Please choose a series', { tone: 'warn' });
  const n = B.Q.filter(bad).length;
  if (B.qDirty || !B.id) { if (n && !(await UI.confirm({ title: 'Publish with problems?', text: `${n} question(s) have problems (missing answer or option). Publish anyway?`, yes: 'Publish anyway', no: 'Fix first' }))) return; }
  const dur = +m.duration || 180;
  const lw = await liveCheck(Object.assign({}, m, { duration: dur }));
  if (lw === null) return; if (lw) return UI.toast(lw, { tone: 'bad' });
  const prog = WS.querySelector('#bp-prog'), bar = prog.querySelector('i'), st = WS.querySelector('#bp-st');
  prog.classList.remove('hide'); btn.disabled = true; btn.classList.add('busy');
  const set = (p, t) => { bar.style.width = p + '%'; st.textContent = t; };
  const metaOnly = !!B.id && !B.qDirty;
  try {
    set(3, 'Preparing…');
    const fid = await resolveFolder(sid, m);
    const base = { id: B.id || null, series_id: sid, folder_id: fid, title, duration: dur, correct: +m.correct, wrong: +m.wrong, lock_back: !!m.lock_back, free_preview: !!m.free_preview,
      active: m.active !== false, sort_order: parseInt(m.sort_order, 10) || 0, opens_at: m.opens_at || null, closes_at: m.closes_at || null, result_at: m.result_at || null };
    let r;
    if (metaOnly) {
      set(40, 'Saving details…');
      r = await AX.api.admin('test_save', base);
    } else {
      const token = await stageQ(sent => set(5 + Math.round(sent * 85 / B.Q.length), `Uploading… ${sent} of ${B.Q.length}`));
      set(93, 'Saving the test…');
      r = await AX.api.admin('test_save', Object.assign(base, { stage_token: token, count: B.Q.length }));
    }
    if (!r.ok) throw new Error(r.error === 'incomplete' ? 'upload was incomplete, please try again' : r.error === 'questions' ? 'add at least one question' : r.error === 'result_before_close' ? 'result time must be after the live end time' : r.error === 'title' ? 'please enter a test name' : r.error === 'series' ? 'the series no longer exists' : r.error === 'forbidden' ? 'you do not have permission' : (r.detail || AX.errText(r)));
    // practice mode is a separate call, after test_save (as before)
    if (!B.id || !!m.practice !== B.practice0) {
      const p = await AX.api.call('cbt_admin_practice', 'set', { id: r.id, on: !!m.practice });
      if (p.ok) B.practice0 = !!m.practice; else if (m.practice) UI.toast('Practice mode needs the v5 SQL update in Supabase', { tone: 'warn', ms: 6000 });
    }
    set(97, 'Saving the Hindi…');
    const hr = await saveHi(r.id, metaOnly);
    if (!hr.ok) { B.noLang = hr.error || 'server'; UI.toast('The test is saved, but the Hindi text could not be saved' + (hr.error === 'missing' ? ': run supabase_v41_medium.sql in Supabase' : ' (' + AX.errText(hr) + ')') + '. Publish again to retry.', { tone: 'bad', ms: 9000 }); }
    const sy = await sylSave(r.id); if (sy) UI.toast('The test is saved, but the syllabus could not be saved (' + sy + '). Press Update again to retry.', { tone: 'bad', ms: 9000 });
    const wasNew = !B.id; B.id = r.id;
    const cp = await addCopies(t => set(98, t));
    if (cp.bad.length) UI.toast('The test is saved, but not added to: ' + cp.bad.join(', ') + '. Press Update again to retry.', { tone: 'bad', ms: 9000 });
    if (cp.part.length) UI.toast('Added, but this part is missing in the copy: ' + cp.part.join(' · ') + '. Open the copy to set it.', { tone: 'warn', ms: 9000 });
    set(100, 'Done');
    AX.ls.del(DK + B.key);
    B.key = r.id; B.qDirty = false; B.dirty = !hr.ok || !!sy || !!cp.bad.length; B.published = true; B.draftFail = false;
    if (!hr.ok) B.hiDirty = true; if (B.dirty) saveDraft();
    m.folder_id = fid || ''; m.folderNew = '';
    AX.cache.drop('catalog'); AX.emit('data:changed'); AX.emit('tests:changed', { id: r.id });
    const cat = await AX.data.catalog(true); if (cat && cat.ok && B) B.cat = cat;
    if (!B) return;
    B.justPublished = { update: !wasNew, metaOnly, copies: cp.ok };
    UI.toast(wasNew ? 'Published ✓' : 'Updated ✓');
    render();
  } catch (err) {
    UI.toast('Could not publish: ' + err.message, { tone: 'bad', ms: 6000 });
    if (st) st.textContent = 'Failed: ' + err.message;
    bar.style.width = '0%';
  } finally { if (btn.isConnected) { btn.disabled = false; btn.classList.remove('busy'); } }
}

/* ---------- events ---------- */
function onField(e) {
  if (!B || B.ro) return;
  const el = e.target;
  if (el.dataset && el.dataset.also) { if (e.type === 'change') { const A = new Set(alsoL()); if (el.checked) A.add(el.dataset.also); else A.delete(el.dataset.also); B.meta.also = [...A]; dirty(); } return; }
  if (el.id === 'bq-find') { if (e.type === 'input') { B.view.find = el.value; B.view.page = 0; findSoon(); } return; }
  if (el.type === 'hidden' && e.type === 'change' && ['opens_at', 'closes_at', 'result_at'].includes(el.name)) {
    B.meta[el.name] = el.value ? Number(el.value) : null; dirty(); render(); return;
  }
  const k = el.dataset && el.dataset.m; if (!k) return;
  if (el.type === 'checkbox') { if (e.type !== 'change') return; B.meta[k] = el.checked; dirty(); if (k === 'practice') render(); else chrome(); return; }
  if (el.tagName === 'SELECT' && e.type !== 'change') return;
  B.meta[k] = el.value; if (k === 'syllabus') B.meta.sylNew = true;
  dirty();
  if (k === 'series_id') { B.meta.folder_id = ''; render(); }
  else if (k === 'folder_id') { render(); if (el.value === '__new') setTimeout(() => { const x = WS.querySelector('#bd-fnew'); if (x) x.focus(); }, 30); }
  else if (k === 'correct' || k === 'duration') { const p = WS.querySelector('.card-h .pill.num'); if (p) p.textContent = 'Max ' + fmt.num(stats().max) + ' marks'; WS.querySelectorAll('[data-act=dur]').forEach(b => b.classList.toggle('on', +b.dataset.v === +B.meta.duration)); }
}
const findSoon = AX.u.debounce(() => { if (B && B.step === S_CHECK) fillList(); }, 200);
const ACTS = {
  close: () => closeWs(),
  cpOpen: el => AX.openTest(el.dataset.id, { step: 'publish' }),
  step: el => go(+el.dataset.s),
  stepMenu(el) { UI.menu(el, STEPS.map((x, i) => ({ label: (i + 1) + '. ' + x.t, icon: B.step === i + 1 ? 'arrowR' : B.sDone && B.sDone[i + 1] ? 'check' : B.sWarn && B.sWarn[i + 1] ? 'alert' : x.i, hint: B.step === i + 1 ? 'Now' : B.sDone && B.sDone[i + 1] ? 'Done' : '', fn: () => go(i + 1) }))); },
  dur(el) { B.meta.duration = +el.dataset.v; dirty(); render(); },
  fold(el) { const k = el.dataset.k, c = el.closest('.card'); FOLD[k] = !FOLD[k]; c.classList.toggle('folded', FOLD[k]); const b = el.querySelector('.bw-fold'); if (b) b.setAttribute('aria-expanded', FOLD[k] ? 'false' : 'true'); try { navigator.vibrate && navigator.vibrate(6); } catch (e) {} },
  preset(el) { const v = el.dataset.v; if (v === 'none') B.meta.wrong = 0; else Object.assign(B.meta, { duration: 180, correct: 4, wrong: 1 }); dirty(); render(); },
  qadd: () => editQ(B.Q.length),
  qedit: el => editQ(+el.dataset.i, B.lang),
  qlang(el) { B.lang = el.dataset.l === 'hi' ? 'hi' : 'en'; if (B.view.filter === 'nohi' && B.lang === 'en' && !B.Q.some(q => q.hi)) B.view.filter = 'all'; refreshQ(); },
  imphi: el => doImportHi(el.dataset.src),
  qkey(el) { if (B.ro) return; const i = +el.dataset.i, j = +el.dataset.j, q = B.Q[i]; q.answer = q.answer === j ? null : j; dirty(true); const c = WS.querySelector('#bq-' + i); if (c) { const t = document.createElement('div'); t.innerHTML = AX.html(cardHtml(i)); c.replaceWith(t.firstElementChild); } chrome(); },
  qmenu: el => qMenu(el, +el.dataset.i),
  qtools: el => qTools(el),
  picspdf: () => picsPdf(),
  qf(el) { B.view.filter = el.dataset.f; B.view.sec = null; B.view.page = 0; if (el.dataset.f === 'all') B.view.find = ''; refreshQ(); },
  qsec(el) { B.view.sec = B.view.sec === el.dataset.sec ? null : el.dataset.sec; B.view.filter = 'all'; B.view.page = 0; refreshQ(); },
  qpage(el) { B.view.page = Math.max(0, +el.dataset.p); fillList(); const l = WS.querySelector('#bq-list'); if (l) l.scrollIntoView({ block: 'start' }); },
  qsel(el) { const i = +el.dataset.i; if (el.checked) B.view.sel.add(i); else B.view.sel.delete(i); const c = WS.querySelector('#bq-' + i); if (c) c.classList.toggle('sel', el.checked); const b = WS.querySelector('.bq-bulk b'); if (b) b.textContent = B.view.sel.size + ' selected'; WS.querySelectorAll('.bq-bulk [data-act=bulksec],.bq-bulk [data-act=bulkdel]').forEach(x => { x.disabled = !B.view.sel.size; }); },
  selall() { vis().forEach(i => B.view.sel.add(i)); fillList(); },
  seldone() { B.view.selMode = false; B.view.sel.clear(); fillList(); },
  bulksec() { setSection([...B.view.sel]); },
  async bulkdel() { const n = B.view.sel.size; if (!(await UI.confirm({ title: 'Delete ' + fmt.plural(n, 'question') + '?', text: 'They are removed from this editor. You can undo right after.', yes: 'Delete', tone: 'danger' }))) return; delQ([...B.view.sel]); },
  ka(el) {
    if (B.ro) return; const i = +el.dataset.i, j = +el.dataset.j; B.Q[i].answer = B.Q[i].answer === j ? null : j; dirty(true);
    // a tapped answer on a row the Hindi key disagrees with is your decision: that row no longer counts as different
    if (B.hiKey && B.hiKey[i] != null) { if (B.Q[i].answer != null) B.hiKey[i] = B.Q[i].answer; return render(); }
    const r = WS.querySelector('[data-kr="' + i + '"]'); if (r) { r.classList.toggle('miss', B.Q[i].answer == null); r.querySelectorAll('button').forEach((x, k) => x.classList.toggle('on', B.Q[i].answer === k)); }
    keyCnt();
  },
  kapply() {
    const t = WS.querySelector('#kt'); if (!t || !window.CBTParser) return;
    const r = CBTParser.parseKey(t.value); if (!r.count) return UI.toast('No answers found in the text', { tone: 'warn' });
    let n = 0; Object.keys(r.map).forEach(k => { const i = +k - 1; if (B.Q[i]) { B.Q[i].answer = r.map[k]; n++; } });
    dirty(true); render(); UI.toast(fmt.plural(n, 'answer') + ' applied');
  },
  kapplyhi() {
    const t = WS.querySelector('#kth'); if (!t || !window.CBTParser) return;
    const r = CBTParser.parseKey(hiKeyText(t.value)); if (!r.count) return UI.toast('No answers found in the text', { tone: 'warn' });
    const hk = {}; let f = 0;
    Object.keys(r.map).forEach(k => { const i = +k - 1; if (!B.Q[i]) return; hk[i] = r.map[k]; if (B.Q[i].answer == null) { B.Q[i].answer = r.map[k]; f++; } });
    B.hiKey = hk; if (f) dirty(true);
    render(); const d = hiDiff().length;
    UI.toast(d ? fmt.plural(d, 'question') + (d === 1 ? ' differs' : ' differ') + ' from the English key — see the list' : 'The Hindi key matches' + (f ? ' · ' + fmt.plural(f, 'answer') + ' filled' : ''), d ? { tone: 'warn' } : {});
  },
  async hicopy() { if (await AX.u.copy(enPaper())) UI.toast('English paper copied — translate it, keep the numbers, and paste it in “हिंदी paper”'); },
  expmodal: el => explainModal(el.dataset.l),
  secmodal: () => secModal(),
  repmodal: () => replaceModal(),
  imp: el => doImport(el.dataset.src),
  fill() { liveFill(B.meta); dirty(); render(); UI.toast('Live till ' + fmt.dt(B.meta.closes_at) + ', result ' + fmt.time(B.meta.result_at)); },
  modeLive() { if (!isLive(B.meta)) { if (B.meta.opens_at && B.meta.opens_at <= Date.now()) B.meta.opens_at = null; liveFill(B.meta); UI.toast('Live till ' + fmt.dt(B.meta.closes_at) + ', result ' + fmt.time(B.meta.result_at) + ' — change the times below'); } dirty(); render(); },
  openNow() { B.meta.opens_at = null; B.meta.closes_at = null; B.meta.result_at = null; dirty(); render(); },
  clrTimes() { B.meta.opens_at = null; B.meta.closes_at = null; B.meta.result_at = null; dirty(); render(); },
  res1h() { B.meta.result_at = B.meta.closes_at + 3600000; dirty(); render(); },
  publish: el => publish(el),
  pubShare() { if (AX.shareTest) AX.shareTest(B.id); },
  pubAna() { const id = B.id; unmount(); if (AX.openAnalytics) AX.openAnalytics(id); else AX.go('results'); },
  pubEdit() { B.justPublished = null; go(S_CHECK); },
  pubNew() { const sid = B.meta.series_id, fid = B.meta.folder_id; unmount(); AX.openTest(null, { seriesId: sid, folderId: fid }); },
  pubDone() { unmount(); }
};
})();
