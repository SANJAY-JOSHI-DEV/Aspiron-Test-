/* =====================================================================
   Reading the files of a paper (phone look of the test builder, cx/m-bphone.js). No page, no server: text in, questions out.
   One paper usually comes as 5–6 .txt files: questions, answer key and solutions, each in English and in Hindi.
   TBRead.decode(bytes)            → text (UTF-8, UTF-16, old Windows text; no BOM, one kind of line end)
   TBRead.sort(text, fileName)     → [{kind:'q'|'key'|'sol'|'?', lang:'en'|'hi'|'', text, n, data}]   one entry per part found in the file
   TBRead.questions(text, hi)      → {questions, ans:{i:0-3}, sol:{i:text}, miss:[numbers], dups:[numbers], stop}
   TBRead.key(text, hi)            → {map:{n:0-3}, count}
   TBRead.solutions(text, hi)      → {map:{n:text}, ans:{n:0-3}, count}
   Built on parser.js (CBTParser), which stays as it is; the text is only made clear for it first.
   ===================================================================== */
(function (root) {
'use strict';
const P = typeof module !== 'undefined' && module.exports ? require('../parser.js') : root.CBTParser;
const J = '\u2060';   // an invisible mark: "this number does not start a question"; taken out again after reading
const strip = t => String(t || '').split(J).join('');
const deva = t => { const d = (t.match(/[\u0900-\u097F]/g) || []).length, l = (t.match(/[A-Za-z]/g) || []).length; return d + l ? d / (d + l) : 0; };
const tidy = t => String(t || '').replace(/^\uFEFF/, '').replace(/[\u200B\uFEFF]/g, '').replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ');

function decode(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), n = Math.min(b.length, 4000);
  let enc = '';
  if (b[0] === 0xFF && b[1] === 0xFE) enc = 'utf-16le'; else if (b[0] === 0xFE && b[1] === 0xFF) enc = 'utf-16be';
  else { let e = 0, o = 0; for (let i = 0; i < n; i++) if (b[i] === 0) { if (i % 2) o++; else e++; } if (o > n / 8) enc = 'utf-16le'; else if (e > n / 8) enc = 'utf-16be'; }
  if (enc) return tidy(new TextDecoder(enc).decode(b));
  try { return tidy(new TextDecoder('utf-8', { fatal: true }).decode(b)); } catch (e) { return tidy(new TextDecoder('windows-1252').decode(b)); }
}

/* ---------- where each question starts ---------- */
const QH = /^\s*(?:Q(?:ue(?:s(?:tion)?)?)?|Question|प्रश्न|प्र\.?)\s*[.:]?\s*(?:no\.?|संख्या|सं\.?)?\s*[-–:.]?\s*(\d{1,3})\s*(?:[.):\-–]\s*|\s+|$)(.*)$/i;
const BH = /^\s*(\d{1,3})\s*[.)]\s*(.*)$/;
const OPT = /(?:^|\s)[([]?\s*([A-Da-d1-4अबसदकखगघ])\s*[)\].](?=\s|\S)/g;
const hasOpts = t => { const s = new Set((t.match(OPT) || []).map(x => x.replace(/[^A-Da-d1-4अबसदकखगघ]/g, '').toUpperCase())); return ['ABCD', '1234', 'अबसद', 'कखगघ'].some(k => [...k].filter(c => s.has(c)).length >= 3); };
const digits = t => t.replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966));

// lines → [{line, n (number in the file), k (1, 2, 3 … in the paper), rest}]
function heads(L, needOpts) {
  const q = [], b = [];
  L.forEach((s, i) => { let m = s.match(QH); if (m) return q.push({ line: i, n: +m[1], rest: m[2] }); m = s.match(BH); if (m && !/^\s*\d+\.\d/.test(s)) b.push({ line: i, n: +m[1], rest: m[2] }); });
  const c = q.length >= 3 || (q.length && !b.some(x => x.n === 1 && hasOpts(L.slice(x.line).join('\n')))) ? q : b;   // "Q1." files: a bare "1." inside is a list
  const byN = {}; c.forEach((x, i) => { x.i = i; (byN[x.n] = byN[x.n] || []).push(x); });
  const seg = x => { const e = c.find(y => y.line > x.line && y.n === x.n + 1); return L.slice(x.line, e ? e.line : Math.min(L.length, x.line + 60)).join('\n'); };
  const good = x => !needOpts || c === q || (x.ok == null ? (x.ok = hasOpts(seg(x).replace(/^\s*\d+/, ''))) : x.ok);
  const out = [], miss = []; let pos = -1, want = 1, k = 0, first = true;
  const at = n => { const a = (byN[n] || []).filter(x => x.line > pos); return a.find(good) || null; };
  const chain = x => { let l = x.line, n = 0; for (let v = x.n + 1; v < x.n + 3; v++) { const y = (byN[v] || []).find(z => z.line > l && good(z)); if (!y) break; l = y.line; n++; } return n; };
  for (;;) {
    if (first) { const s = c.filter(good)[0]; if (!s) break; const one = at(1); want = one && one.line <= s.line + 40 ? 1 : s.n; first = false; }
    let x = null, skip = 0; for (; skip <= 25; skip++) { x = at(want + skip); if (x) break; }
    // each subject counts from 1 again
    const r = k >= 5 && at(1); if (r && chain(r) >= 2 && (!x || r.line < x.line)) { want = 1; pos = r.line - 1; out.push(null); continue; }
    if (!x) break;
    if (skip && c.some(y => y.line > pos && y.line < x.line && y.n === want && !good(y))) { const y = c.find(z => z.line > pos && z.n === want); if (y && y.line < x.line) { x = y; skip = 0; } }   // its options are missing, but it is there
    for (let s = 0; s < skip; s++) { k++; miss.push(k); out.push({ line: -1, k, n: want + s, rest: '' }); }
    k++; x.k = k; out.push(x); pos = x.line; want = x.n + 1; if (k > 400) break;
  }
  if (needOpts && k && c.length) { const y = (byN[want] || []).find(z => z.line > pos && c === q); void y; }
  const dups = []; if (c === q || needOpts) { const seen = new Set(out.filter(x => x && x.line >= 0).map(x => x.line)); c.forEach(x => { if (!seen.has(x.line) && good(x) && (c === q || x.ok) && x.n < want && x.n > 0 && !dups.includes(x.n)) dups.push(x.n); }); }
  return { list: out.filter(Boolean), miss, dups, bare: c === b, rest: c.filter(x => x.line > pos && good(x)).length };
}

const LET = { A: 0, B: 1, C: 2, D: 3, 1: 0, 2: 1, 3: 2, 4: 3, 'अ': 0, 'ब': 1, 'स': 2, 'द': 3, 'क': 0, 'ख': 1, 'ग': 2, 'घ': 3 };
const let2 = c => LET[String(c || '').toUpperCase()];
const ANS = /^\s*(?:correct\s*(?:answer|option)|ans(?:wer)?|key|सही\s*(?:उत्तर|विकल्प)|उत्तर)\s*(?:is|है)?\s*[:.\-–=]*\s*(?:option|विकल्प)?\s*[([]?\s*([A-Da-d1-4अबसदकखगघ])\s*[)\].]?(?=[\s.,:;\-–।]|$)\s*/i;
const SOL = /^\s*(?:sol(?:ution)?|exp(?:lanation)?|हल|व्याख्या|समाधान)\s*[:.\-–]\s*(.*)$/i;

function questions(text, hi) {
  let t = tidy(text); if (hi) t = digits(t);
  const cut = splitTail(t); const L = cut.q.split('\n'), H = heads(L, true), ans = {}, sol = {};
  if (!H.list.length) return { questions: [], nums: [], ans, sol, miss: [], dups: [], stop: 0 };
  const out = [], real = H.list.filter(x => x.line >= 0), headAt = new Map(real.map(x => [x.line, x]));
  let cur = null, mode = '';
  const place = [...H.list]; let pi = 0;
  L.forEach((s, i) => {
    const x = headAt.get(i);
    if (x) { while (place[pi] !== x) { out.push(place[pi].k + '. '); pi++; } pi++; cur = x.k - 1; mode = ''; s = x.rest; if (hi && P.normHi) s = P.normHi(s); out.push(x.k + '. ' + s); return; }
    if (cur != null) {
      const a = s.match(ANS), e = s.match(SOL);
      if (a && !/[A-Za-z\u0900-\u097F]{3}/.test(s.slice(a[0].length)) || (a && mode !== 'sol' && /^\s*(?:correct|ans|सही|उत्तर)/i.test(s))) { if (ans[cur] == null) ans[cur] = let2(a[1]); mode = 'after'; const r = s.slice(a[0].length).trim(); if (r && /[A-Za-z\u0900-\u097F]{3}/.test(r) && !e) sol[cur] = (sol[cur] ? sol[cur] + '\n' : '') + r; return; }
      if (e) { mode = 'sol'; sol[cur] = (sol[cur] ? sol[cur] + '\n' : '') + e[1]; return; }
      if (P.sectionName(s)) { mode = ''; out.push(s); return; }
      if (mode === 'sol') { sol[cur] += '\n' + s; return; }
      if (mode === 'after') { if (s.trim()) { mode = 'sol'; sol[cur] = (sol[cur] ? sol[cur] + '\n' : '') + s; } return; }
    }
    if (hi && P.normHi) s = P.normHi(s + '\n').replace(/\n$/, '');
    out.push(QH.test(s) || BH.test(s) ? s.replace(/^(\s*)/, '$1' + J) : s);
  });
  // the words "answers" / "answer key" inside a question must not cut the paper there
  const body = out.join('\n').replace(/answer(?=s|\s*key)/gi, m => m + J).replace(/उत्तर(?=\s*(?:कुंजी|तालिका))/g, m => m + J);
  const gaps = new Set(H.miss.map(k => k - 1));
  const qs = P.parse(body, '0').questions.slice(0, H.list.length).map((q, i) => ({ q: strip(q.q).replace(/\n{3,}/g, '\n\n').trim(), options: q.options.map(strip), answer: ans[i] == null ? null : ans[i], explanation: sol[i] ? strip(sol[i]).trim() : '', sec: q.sec || '', gap: gaps.has(i) }));
  Object.keys(sol).forEach(k => { sol[k] = strip(sol[k]).trim(); });
  if (cut.k) { const K = key(cut.k, hi); qs.forEach((q, i) => { const v = K.map[i + 1]; if (v != null) { q.answer = v; ans[i] = v; } }); }
  return { questions: qs, nums: H.list.map(x => x.n), ans, sol, miss: H.miss, dups: H.dups, stop: H.rest > 5 ? H.list.length : 0 };
}

/* ---------- the answer key ---------- */
const KH = /^\s*(?!\s*(?:Q\s*\.?\s*)?\d)(?:.{0,60}?[\s\-–—:|(])?(?:answer\s*key|answers?|key|उत्तर\s*[-–]?\s*(?:कुंजी|तालिका|माला)|उत्तरमाला|उत्तर)\s*[)\]:.\-–—*=]*\s*$/i;
const SH = /^\s*(?!\s*(?:Q\s*\.?\s*)?\d)(?:.{0,60}?[\s\-–—:|(])?(?:detailed\s*)?(?:solutions?|explanations?|hints?(?:\s*(?:and|&)\s*solutions?)?|हल|व्याख्या|समाधान)\s*[)\]:.\-–—*=]*\s*$/i;
const hiKey = t => digits(t).replace(/(^|[\s.:\-–)(])([अबसदकखगघ])(?=[\s,;)\].]|$)/gm, (m, a, c) => a + 'ABCD'[LET[c]]);
function key(text, hi) {
  let t = tidy(text); t = hiKey(t);
  const bare = t.replace(/[\s,;.\-]+/g, ''); if (bare.length >= 3 && !/\d/.test(t) && /^[A-Da-d]+$/.test(bare)) { const map = {}; [...bare].forEach((c, i) => { map[i + 1] = let2(c); }); return { map, count: bare.length }; }
  // a title above the key ("Test 12 - ANSWER KEY") is not an answer
  const L = t.split('\n'), f = L.findIndex(s => /^\s*(?:Q(?:ues)?\s*\.?\s*)?\d{1,3}\s*[.):\-–=\t ]\s*(?:ans(?:wer)?\s*[:.\-–]?\s*|उत्तर\s*[:.\-–]?\s*)?[([]?\s*[A-Da-d1-4]\s*[)\]]?(?=[\s,;.]|$)/i.test(s));
  if (f > 0) t = L.slice(f).join('\n');
  // Physics 1–45, then Chemistry 1–45: the second part goes on with 46
  const cut = []; let prev = 0; t.replace(/(^|[\s,;])((?:Q(?:ues)?\s*\.?\s*)?)(\d{1,3})\s*[.):\-–=]\s*(?:ans(?:wer)?\s*[:.\-–]?\s*)?[([]?\s*[A-Da-d1-4](?=[)\]\s,;.]|$)/gi, (m, a, q, n, i) => { if (+n === 1 && prev >= 5) cut.push(i); prev = +n; return m; });
  if (cut.length) { const map = {}; let off = 0; [0, ...cut].forEach((c, i) => { const k = key(t.slice(c, cut[i]), hi), top = Math.max(0, ...Object.keys(k.map).map(Number)); Object.keys(k.map).forEach(n => { map[+n + off] = k.map[n]; }); off += top; }); return { map, count: Object.keys(map).length }; }
  const a = P.parseKey(t.replace(/(\d)\s*[=]\s*/g, '$1. ').replace(/(\d{1,3}\s*[.):\-–]?)\s*(?:ans(?:wer)?|उत्तर)\s*[:.\-–]?\s*/gi, '$1 '));
  return { map: a.map, count: a.count };
}
/* ---------- solutions ---------- */
function solutions(text, hi) {
  // a subject heading and then number 1 again: the next subject goes on with 46
  const T = tidy(text).split('\n'), at = []; let last = 0, head = 0;
  T.forEach((s, i) => { if (P.sectionName(s)) { head = i + 1; return; } const m = s.match(QH) || s.match(BH) || s.match(/^\s*Sol(?:ution)?\s*\.?\s*(\d{1,3})\b/i); if (!m) return; if (+m[1] === 1 && last >= 5 && head && i - head <= 2) { at.push(head - 1); last = 1; } else if (+m[1] === last + 1) last++; });
  if (at.length) { const map = {}, ans = {}; let off = 0; [0, ...at].forEach((c, i) => { const r = solutions(T.slice(c, at[i]).join('\n'), hi), top = Math.max(0, ...Object.keys(r.map).concat(Object.keys(r.ans)).map(Number)); Object.keys(r.map).forEach(n => { map[+n + off] = r.map[n]; }); Object.keys(r.ans).forEach(n => { ans[+n + off] = r.ans[n]; }); off += top; }); return { map, ans, count: Object.keys(map).length }; }
  let t = tidy(text); if (hi || deva(t) > .3) { t = digits(t); if (P.normHi) t = P.normHi(t); }
  t = t.replace(/^(\s*)(?:हल|व्याख्या|समाधान)\s*[-–:.]?\s*(\d{1,3})\s*[-–:.)]/gm, '$1Sol. $2:');
  const L = t.split('\n'), Q = L.filter(s => QH.test(s) || /^\s*Sol(?:ution)?\s*\.?\s*(?:no\.?\s*)?\d{1,3}\b/i.test(s)).length;
  if (Q >= 3 || (Q && !L.some(s => /^\s*1\s*[.)]/.test(s)))) t = L.map(s => BH.test(s) ? s.replace(/^(\s*)/, '$1' + J) : s).join('\n');
  const f = P.parseExplain(t.replace(/^(\s*)(?:Question|Que)\s*\.?\s*(\d)/gmi, '$1Q$2')), map = {}, ans = Object.assign({}, f.ans);
  Object.keys(f.map).forEach(n => { let x = strip(f.map[n]); const m = x.match(ANS); if (m && /^\s*(?:correct|सही|उत्तर|ans)/i.test(x)) { if (ans[n] == null) ans[n] = let2(m[1]); x = x.slice(m[0].length); } map[n] = x.trim(); });
  return { map, ans, count: f.count };
}

/* ---------- one file may hold the paper, its key and its solutions one after the other ---------- */
function splitTail(t) {
  const L = t.split('\n'); let best = null;
  for (let i = 1; i < L.length; i++) if (L[i].length < 80 && KH.test(L[i]) && L.slice(0, i).some(s => QH.test(s) || BH.test(s))) { const k = L.slice(i + 1).join('\n'), n = key(k).count, len = k.replace(/\s+/g, '').length; if (n >= 3 && len / n < 14) { best = i; break; } }
  return best == null ? { q: t, k: '' } : { q: L.slice(0, best).join('\n'), k: L.slice(best + 1).join('\n') };
}
function parts(t) {
  const L = t.split('\n'), cuts = [0]; let seen = false;
  L.forEach((s, i) => { if (seen && s.length < 80 && (KH.test(s) || SH.test(s)) && (L[i + 1] || '').trim() === '' | /^\s*(?:Q|Sol|हल|प्र)?[\s.]*\d/i.test(L.slice(i + 1).find(x => x.trim()) || '')) cuts.push(i); if (QH.test(s) || BH.test(s)) seen = true; });
  // the whole paper in English, then the whole paper in Hindi (numbers start again)
  const more = []; L.forEach((s, i) => { const m = s.match(QH) || s.match(BH); if (i > 8 && m && +m[1] === 1) { const a = deva(L.slice(Math.max(0, i - 25), i).join(' ')), b = deva(L.slice(i, i + 25).join(' ')); if (Math.abs(a - b) > .35) { let j = i; for (let z = i - 1; z > 0 && i - z < 6; z--) { const u = L[z].trim(); if (!u) continue; if (u.length < 80 && !/^[([]?\s*[A-Da-d1-4अबसद]\s*[)\].]|\d\s*[.)]/.test(u) && (P.sectionName(u) || (Math.abs(deva(u) - b) < .35 && Math.abs(deva(u) - a) > .35))) j = z; else break; } more.push(j); } } });
  const c = [...new Set(cuts.concat(more))].sort((a, b) => a - b); return c.map((x, i) => L.slice(x, c[i + 1] == null ? L.length : c[i + 1]).join('\n')).filter(x => x.trim());
}
const NAME = [['key', /answer[\s_-]*key|anskey|\bkey\b|_key|उत्तर/i], ['sol', /sol(?:ution)?s?|explan|हल|व्याख्या/i], ['q', /ques|paper|\bq\b|प्रश्न/i]];
const nameKind = f => { const s = String(f || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' '); const x = NAME.find(n => n[1].test(s)); return x ? x[0] : ''; };
const nameLang = f => /hindi|हिंदी|हिन्दी|(?:^|[\s_\-(])hi(?:[\s_\-).]|$)/i.test(f || '') ? 'hi' : /english|(?:^|[\s_\-(])en(?:g)?(?:[\s_\-).]|$)/i.test(f || '') ? 'en' : '';
function one(t, file, whole) {
  const d = deva(t), nl = nameLang(file), r = { kind: '?', lang: d >= .3 ? 'hi' : d < .05 ? 'en' : nl || (d > .15 ? 'hi' : 'en'), text: t, n: 0, data: null, sure: d >= .3 || d < .05 || !!nl };
  const hi = r.lang === 'hi', q = questions(t, hi), full = q.questions.filter(x => x.q && x.options.filter(o => o).length >= 3).length;
  if (full >= 1 && full >= q.questions.length * .6 && (full >= 3 || q.questions.length === full)) return Object.assign(r, { kind: 'q', n: q.questions.length, data: q });
  const k = key(t, hi), s = solutions(t, hi), here = q.questions.filter(x => !x.gap).length; if (full >= 1 && here === full && s.count <= full) return Object.assign(r, { kind: 'q', n: q.questions.length, data: q });   // only some numbers of a paper: 12, 30
  const len = t.replace(/\s+/g, '').length;
  if (k.count >= 2 && len / k.count <= 14 || (k.count >= 5 && len / k.count <= 24 && s.count < k.count * .6)) { if (!nl && whole && d > 0) r.lang = 'hi'; else if (nl) r.lang = nl; return Object.assign(r, { kind: 'key', n: k.count, data: k }); }
  const as = Object.keys(s.ans).length; if (s.count >= 2 && as === s.count && Object.values(s.map).every(x => !x)) return Object.assign(r, { kind: 'key', n: as, data: { map: s.ans, count: as } });
  if (s.count >= 2 || (s.count === 1 && nameKind(file) === 'sol')) return Object.assign(r, { kind: 'sol', n: s.count, data: s });
  return r;
}
// a file read as what the person says it is
function as(kind, lang, text) { const hi = lang === 'hi', data = kind === 'q' ? questions(text, hi) : kind === 'key' ? key(text, hi) : solutions(text, hi); return { kind, lang, text, n: kind === 'q' ? data.questions.length : data.count, data, sure: true }; }
function sort(text, file) {
  const t = tidy(text), P0 = parts(t), out = [];
  if (P0.length > 1) { P0.forEach(x => { const r = one(x, '', false); if (r.kind !== '?') out.push(r); }); const kinds = new Set(out.map(r => r.kind + r.lang)); if (out.length > 1 && kinds.size === out.length) return out; }
  const r = one(t, file, true);
  if (r.kind === '?' && nameKind(file)) { const g = as(nameKind(file), r.lang, t); if (g.n) return [g]; }
  return [r];
}
const api = { decode, sort, as, questions, key, solutions, deva, digits, let2 };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TBRead = api;
})(this);
