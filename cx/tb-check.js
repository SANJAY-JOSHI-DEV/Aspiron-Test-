/* =====================================================================
   Finding mistakes in a paper (phone look of the test builder, cx/m-bphone.js). Runs on the phone itself: no server, no AI, no cost.
   TBCheck.run(Q) → [{k, lv:'must'|'look'|'tip', i (0-based question, -1 = whole paper), f (box to open: q|o0-o3|x|hq|ho0-ho3|hx|a|sec|img), t (what is wrong), fix, h}]
     fix = a safe one-tap repair, done by TBCheck.fix(q, finding); h = hash of the text it is about: "It's fine" is kept in q.ok[k] = h
           and comes back only when that text changes.
   TBCheck.NAME[k] → the heading of a kind. Q = the builder's questions (normQ in m-builder.js); nothing in Q is changed by run().
   ===================================================================== */
(function (root) {
'use strict';
const L = 'ABCD';
const NAME = {
  noans: 'No answer', empty: 'Something is empty', key: 'Answer and solution do not match', hikey: 'Hindi key is different', stuck: 'Two questions joined', leak: 'Answer visible to students', tail: 'Answer key stuck in an option',
  optin: 'Options are inside the question', same: 'Same option twice', num: 'Numbers differ in Hindi', order: 'Hindi options in another order', box: 'Text in the wrong language', broken: 'Broken letters',
  nohi: 'Hindi is missing', twice: 'Same question twice', pic: 'Picture may be missing', five: 'Extra option (E)', two: 'Two solutions joined', power: 'Power may be lost', long: 'Very long option', last: 'Solution ends with another option',
  nums: 'Numbers differ in the Hindi solution', nosol: 'No solution', sec: 'Subjects', bal: 'Answer pattern'
};
const RANK = ['noans', 'empty', 'key', 'hikey', 'stuck', 'tail', 'leak', 'optin', 'same', 'num', 'order', 'box', 'broken', 'nohi', 'twice', 'pic', 'five', 'two', 'power', 'last', 'long', 'nums', 'nosol', 'sec', 'bal'];
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const LET = { A: 0, B: 1, C: 2, D: 3, a: 0, b: 1, c: 2, d: 3, 1: 0, 2: 1, 3: 2, 4: 3, 'अ': 0, 'ब': 1, 'स': 2, 'द': 3, 'क': 0, 'ख': 1, 'ग': 2, 'घ': 3 };
const dig = t => t.replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966));
const dev = t => (t.match(/[\u0900-\u097F]/g) || []).length, lat = t => (t.match(/[A-Za-z]/g) || []).length;

/* ---------- the option a solution names ---------- */
const ltr = String.raw`(?:[([]\s*([A-Da-d1-4अबसदकखगघ])\s*[)\]]|([A-Dअबसदकखगघ])(?![A-Za-z\u0900-\u097F]))`, OPT = String.raw`(?:options?|विकल्प)`;
const SAY = [
  new RegExp(String.raw`(?:correct|right|सही)\s*(?:answer|option|choice|उत्तर|विकल्प)\s*(?:is|are|है)?\s*[:.\-=]*\s*${OPT}?\s*${ltr}`, 'gi'),
  new RegExp(String.raw`(?:^|\n|[.।]\s*)\s*(?:ans(?:wer)?|उत्तर)\s*(?:is|है)?\s*[:.\-=]*\s*${OPT}?\s*${ltr}`, 'gi'),
  new RegExp(String.raw`(?:\b(?:hence|therefore|thus|so)\b|∴|अतः|इसलिए|इस प्रकार)[^.।\n]{0,60}?${OPT}\s*[-:]?\s*(?:${ltr}|([1-4])(?!\d))`, 'gi')
];
const SAY2 = new RegExp(String.raw`${OPT}\s*[-:]?\s*(?:${ltr}|([1-4])(?!\d))\s*(?:is\s*(?:the\s*)?)?(?:correct|right|सही)`, 'gi');
// a solution that starts with the text of an option (its first line) names that option
function starts(sol, os) { const f = flat(String(sol || '').split('\n')[0]); if (f.length < 2) return null; const a = os.map((o, j) => flat(o) === f ? j : -1).filter(j => j >= 0); return a.length === 1 ? a[0] : null; }
const NEG = /\b(?:not|incorrect|wrong|false|except|never)\b|गलत|ग़लत|असत्य|नहीं|असंगत/i;
function said(sol, neg) {   // → 0-3 or null; the last clear mention wins
  const t = dig(String(sol || '')).replace(/अत:/g, 'अतः').replace(/[–—−]/g, '-'); let at = -1, v = null;
  const take = (re, plain) => { re.lastIndex = 0; let m; while ((m = re.exec(t))) { const c = m[1] || m[2] || m[3], e = m.index + m[0].length, before = t.slice(Math.max(0, m.index - 25), m.index), after = t.slice(e, e + 28);
    if (/^\s*=/.test(after) || /^\s*(?:,|and|or|&|और|तथा|व)\s*(?:option\s*)?[([]?\s*[A-Da-d1-4]\b/i.test(after)) continue;
    if (/\b(?:some|other|old|earlier)\b|कुछ|अन्य/i.test(before)) continue;
    if (!neg && NEG.test(after.split(/[.।\n]/)[0])) continue; if (neg && plain) continue;
    if (e > at) { at = e; v = LET[c]; } } };
  SAY.forEach(re => take(re)); take(SAY2, true); return v == null ? null : v;
}

/* ---------- numbers in English and in Hindi ---------- */
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', SUB = '₀₁₂₃₄₅₆₇₈₉';
const WORD = [[/\bzero\b|शून्य/gi, 0], [/\b(?:one|single|first|once)\b|\bएक\b|(?:^|[\s(])(?:एक|प्रथम|पहल[ाीे])(?=[\s,.।)]|$)/gi, 1], [/\b(?:two|double|doubled|twice|second|both|pair)\b|(?:^|[\s(])(?:दो|दोगुन[ाीे]|दुगुन[ाीे]|द्वितीय|दूसर[ाीे]|दोनों)(?=[\s,.।)]|$)/gi, 2], [/\b(?:half|halved)\b|आध[ाीे]/gi, 2], [/\b(?:three|triple|thrice|third)\b|(?:^|[\s(])(?:तीन|तिगुन[ाीे]|तृतीय|तीसर[ाीे])(?=[\s,.।)]|$)/gi, 3], [/\b(?:four|fourth|quarter)\b|(?:^|[\s(])(?:चार|चौगुन[ाीे]|चतुर्थ|चौथ[ाीे]|चौथाई)(?=[\s,.।)]|$)/gi, 4], [/\bfive\b|(?:^|[\s(])(?:पाँच|पांच)(?=[\s,.।)]|$)/gi, 5], [/\bsix\b|(?:^|[\s(])(?:छह|छः|छ:)(?=[\s,.।)]|$)/gi, 6], [/\bseven\b|(?:^|[\s(])सात(?=[\s,.।)]|$)/gi, 7], [/\beight\b|(?:^|[\s(])आठ(?=[\s,.।)]|$)/gi, 8], [/\bnine\b|(?:^|[\s(])नौ(?=[\s,.।)]|$)/gi, 9], [/\bten\b|(?:^|[\s(])दस(?=[\s,.।)]|$)/gi, 10]];
function numsOf(s) {
  let t = dig(String(s || '')).replace(/[−–—]/g, '-').replace(/\[[^\]]*\b(?:19|20)\d\d\b[^\]]*\]|\((?:NEET|AIPMT|JEE|AIIMS)[^)]*\)/gi, ' ');
  t = t.replace(NOTES, ' ').replace(/\b(?:statement|assertion|reason|list|column|figure|fig\.?)\s*[-–]?\s*(?:\d|I{1,3}V?|IV)\b|(?:कथन|सूची|स्तम्भ|स्तंभ|चित्र)\s*[-–]?\s*(?:\d|I{1,3}V?|IV)\b/gi, ' ');
  t = t.replace(/^\s*(?:\(?\d{1,2}[.)]|\([ivx]+\))\s+/gim, ' ');
  t = t.replace(/⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => ' ^' + (m[0] === '⁻' ? '-' : '') + [...m].filter(c => c !== '⁻').map(c => SUP.indexOf(c)).join('') + ' ').replace(/[₀-₉]/g, c => '_' + SUB.indexOf(c)).replace(/_[\d+]+/g, ' ');
  t = t.replace(/\^\s*[{(]?\s*([+-]?\d+)\s*[)}]?/g, ' ^$1 ').replace(/([A-Z][a-z]?|\))\d+(?![\d.])/g, '$1 ').replace(/(\d)·(\d)/g, '$1.$2').replace(/(\d),(?=\d{2,3}(?:\D|,|$))/g, '$1');
  const n = [], p = []; t.replace(/\^([+-]?\d+)/g, (m, x) => { p.push(+x); return ' '; }).replace(/\d+(?:\.\d+)?|\.\d+/g, x => { n.push(parseFloat(x)); return x; });
  const w = []; WORD.forEach(([re, v]) => { const c = (t.match(re) || []).length; for (let i = 0; i < c; i++) w.push(v); });
  return { n, p, w };
}
const minus = (a, b) => { const c = b.slice(); return a.filter(x => { const i = c.findIndex(y => y === x); if (i < 0) return true; c.splice(i, 1); return false; }); };
function numDiff(en, hi) {   // → null (the same) | {en:[…], hi:[…]}; words like two / दो may stand for a number
  const a = numsOf(en), b = numsOf(hi), A = a.n.concat(a.p.map(x => 'e' + x)), Z = b.n.concat(b.p.map(x => 'e' + x));
  let x = minus(A, Z), y = minus(Z, A); if (!x.length && !y.length) return null;
  x = minus(x, b.w); y = minus(y, a.w); if (!x.length && !y.length) return null;
  const j = v => v.map(z => String(z).replace(/^e/, '')).join('').replace(/\D/g, '');
  return { en: x, hi: y, lost: !!(x.length && y.length && j(x) === j(y)) };
}
const showN = v => v.slice(0, 3).map(x => String(x).replace(/^e/, 'power ')).join(', ');

/* ---------- other patterns ---------- */
const LEAK = /[\s\n]*(?:^|\s)(?:ans(?:wer)?|उत्तर|sol(?:ution)?|हल)\s*[.:\-–]+\s*[([]?\s*([A-Da-d1-4])\s*[)\]]?(?=[\s.,]|$)[\s\S]*$/i;
const TAIL = /(?:\s|^)(?:answer\s*key\s*[:\-]?\s*)?((?:\d{1,3}\s*[.\-)]\s*[([]?[A-Da-d]\)?[\s,;]+){3,}\d{1,3}\s*[.\-)]\s*[([]?[A-Da-d]\)?)\s*$/;
const KRUTI = /(?:^|\s)(?:gS|gSa|esa|dk|dh|ds|ls|dks|fdlh|vkSj|fuEu)(?=\s|$|A)/g;
const POWER = /[×x]\s*10-\d{1,2}(?![\d.])|[×x]\s*10(?:[2-9]|[12]\d)(?![\d.,%])/;
const FIG = /\b(?:in|from) the (?:(?:given|following|adjoining|above) )?(?:figure|diagram|graph|picture)\b|\b(?:following|given|adjoining|above) (?:figure|diagram|graph|circuit)\b|\b(?:figure|diagram|graph|circuit) (?:is )?(?:shown|given|below)\b|\bas shown\b|\bsee (?:the )?(?:figure|diagram)\b|(?:दिए|दिये|दर्शाए|निम्न)\s*(?:गए|गये)?\s*(?:चित्र|आकृति|आरेख|ग्राफ|परिपथ)|(?:चित्र|आकृति|आरेख)\s*(?:में|के अनुसार)/i;
// "[See the figure for Q7 …]", "[Diagram: Question 7]", "[आरेख: Q7]", "(See diagram sheet, Q7.)": notes for the person who adds the picture, not for students
const NOTE = /[ \t]*(?:\[[^\]\n]*(?:figure|diagram|चित्र|आरेख|डायग्राम|आकृति)[^\]\n]*\]|\([^()\n]*(?:diagram (?:sheet|pdf)|figure (?:sheet|pdf)|आरेख शीट|चित्र-पत्र|डायग्राम PDF)[^()\n]*\))[ \t]*/i, NOTES = new RegExp(NOTE.source, 'gi');
const NEGQ = /\b(?:not|incorrect|wrong|false|except)\b|गलत|ग़लत|असत्य|नहीं|असंगत/i;
const AR_EN = ['both assertion (a) and reason (r) are true and r is the correct explanation of a', 'both assertion (a) and reason (r) are true but r is not the correct explanation of a', 'assertion (a) is true but reason (r) is false', 'assertion (a) is false but reason (r) is true'];
const AR_HI = ['कथन (A) और कारण (R) दोनों सत्य हैं और R, A की सही व्याख्या है', 'कथन (A) और कारण (R) दोनों सत्य हैं लेकिन R, A की सही व्याख्या नहीं है', 'कथन (A) सत्य है लेकिन कारण (R) असत्य है', 'कथन (A) असत्य है लेकिन कारण (R) सत्य है'];
const flat = o => String(o || '').replace(/\s+/g, '').replace(/[.;,।]+$/, '');
const isAR = q => q.options.every((o, j) => o.toLowerCase().replace(/\s+/g, ' ').replace(/[.;,]+$/, '').trim() === AR_EN[j]);

function one(q, i, next, hiPaper) {
  const out = [], h = q.hi, add = (k, lv, f, t, about, o) => out.push(Object.assign({ k, lv, i, f, t, h: hash(about) }, o)), all4 = q.options.join('\u0001');
  const noText = !q.q.trim() && !q.img;
  /* two questions joined comes first: what follows from it is not said again */
  let joined = false;
  { const re = new RegExp(String.raw`(?:^|\n|\s)\s*(?:Q(?:ue(?:s(?:tion)?)?)?\s*\.?\s*|प्रश्न\s*)?(${i + 2}|${i + 3})\s*[.):]\s*(?=[A-Za-z(\u0900-\u097F])`), d = q.options[3], a = q.q.match(new RegExp('\\n' + re.source.slice(re.source.indexOf(')') + 1))), b = next && next.gap ? d.match(re) : null;
    if (b || (a && next && next.gap)) { joined = true; add('stuck', 'must', b ? 'o3' : 'q', 'Question ' + (b || a)[1] + ' is inside question ' + (i + 1), q.q + d); } }
  if (noText) add('empty', 'must', 'q', 'The question text is empty', 'q');
  const eo = q.options.map((o, j) => o.trim() || q.oimg[j] ? -1 : j).filter(j => j >= 0);
  if (eo.length === 4 && /(?:^|\s)[([]\s*(?:A|a|1)\s*[)\]][\s\S]+[([]\s*(?:D|d|4)\s*[)\]]/.test(q.q)) add('optin', 'must', 'q', 'Take the options out of the question text', q.q);
  else if (eo.length && !joined && !(noText && eo.length === 4)) add('empty', 'must', 'o' + eo[0], eo.length === 4 ? 'All four options are empty' : 'Option ' + eo.map(j => L[j]).join(', ') + (eo.length === 1 ? ' is empty' : ' are empty'), all4);
  if (q.answer == null) add('noans', 'must', 'a', 'Tap the correct option', 'a');
  /* the answer against the solutions and the Hindi key */
  if (q.answer != null) {
    const neg = NEGQ.test(q.q) || (h && NEGQ.test(h.q)), sa = q.sa || [], e = said(q.explanation, neg), hh = h ? said(h.explanation, neg) : null, e1 = starts(q.explanation, q.options), h1 = h ? starts(h.explanation, h.options) : null, pick = (a, b, c) => { const v = [a, b, c].filter(z => z != null), w = v.find(z => z !== q.answer); return w != null ? w : v[0]; }, es = pick(e, sa[0], e1), hs = pick(hh, sa[1], h1), x = [];
    if (es != null && es !== q.answer) x.push('the solution says ' + L[es]); if (hs != null && hs !== q.answer) x.push(x.length && hs === es ? 'the Hindi one too' : 'the Hindi solution says ' + L[hs]);
    if (x.length) add('key', 'must', 'a', 'The key says ' + L[q.answer] + ', ' + x.join(', '), q.answer + '|' + es + '|' + hs + q.q, { say: es != null && es !== q.answer ? es : hs });
    if (q.hk != null && q.hk !== q.answer) add('hikey', 'must', 'a', 'English key ' + L[q.answer] + ', Hindi key ' + L[q.hk], q.answer + '|' + q.hk, { say: q.hk });
  }
  [['o', q.options], ['ho', h ? h.options : []]].forEach(([p, os]) => { os.forEach((o, j) => {
    const t = o.match(TAIL); if (t && !/^\s*(?:\d\s*[.\-)]\s*[A-Da-d][\s,;]*){4}\s*$/.test(o)) { add('tail', 'must', p + j, 'A part of the answer key is in option ' + L[j], o, { fix: 'Cut it off' }); return; }
    const k = o.match(LEAK); if (k && k.index > 0) add('leak', 'must', p + j, 'Option ' + L[j] + ' shows “' + k[0].trim().slice(0, 28) + '”', o, { fix: 'Cut it off', say: LET[k[1]] });
  }); const d = os[3] || '', f = d.match(/(?:^|\s)\(\s*[Ee5]\s*\)\s*\S/); if (f && f.index > 0) add('five', 'look', p + 3, 'Option D has an (E) in it', d); });
  const sm = os => { for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) if (flat(os[a]) && flat(os[a]) === flat(os[b]) && !(q.oimg[a] || q.oimg[b])) return [a, b]; return null; };
  const s1 = sm(q.options), s2 = h && !s1 ? sm(h.options) : null;
  if (s1) add('same', 'must', 'o' + s1[1], 'Options ' + L[s1[0]] + ' and ' + L[s1[1]] + ' are the same', all4); else if (s2) add('same', 'must', 'ho' + s2[1], 'Hindi options ' + L[s2[0]] + ' and ' + L[s2[1]] + ' are the same', h.options.join('\u0001'));
  /* Hindi */
  if (h && h.q.trim()) {
    const D = numDiff(q.q, h.q);
    if (D && D.lost) add('power', 'look', 'hq', 'Numbers are joined differently in Hindi: ' + showN(D.hi.length ? D.hi : D.en), q.q + h.q);
    else if (D) add('num', D.en.length && D.hi.length ? 'must' : 'look', 'hq', D.en.length && D.hi.length ? 'English has ' + showN(D.en) + ', Hindi has ' + showN(D.hi) : D.en.length ? showN(D.en) + ' is only in English' : showN(D.hi) + ' is only in Hindi', q.q + h.q);
    const os = q.options.map(o => { const n = numsOf(o); return n.n.concat(n.p.map(x => 'e' + x)).sort().join(' '); }), hs = h.options.map(o => { const n = numsOf(o); return n.n.concat(n.p.map(x => 'e' + x)).sort().join(' '); });
    if (os.every(Boolean) && hs.every(Boolean) && new Set(os).size === 4 && os.join('|') !== hs.join('|') && os.slice().sort().join('|') === hs.slice().sort().join('|')) add('order', 'must', 'ho0', 'The same four values, but not under the same letters', all4 + h.options.join('\u0001'), { fix: 'Use the English order', map: os.map(x => hs.indexOf(x)) });
    else { const bad = q.options.map((o, j) => o.trim() && h.options[j].trim() ? numDiff(o, h.options[j]) : null), j = bad.findIndex(x => x && !x.lost && x.en.length && x.hi.length); if (j >= 0) add('num', 'must', 'ho' + j, 'Option ' + L[j] + ': English has ' + showN(bad[j].en) + ', Hindi has ' + showN(bad[j].hi), q.options[j] + h.options[j]); }
    if (q.explanation.trim() && h.explanation.trim()) { const S = numDiff(q.explanation, h.explanation); if (S && !S.lost && S.en.length && S.hi.length) add('nums', 'tip', 'hx', 'English has ' + showN(S.en) + ', Hindi has ' + showN(S.hi), q.explanation + h.explanation); }
    const en4 = t => lat(t) > 24 && !dev(t) && (t.match(/\b[a-z]{3,}\b/g) || []).length >= 4; if (en4(h.q)) add('box', 'must', 'hq', 'The Hindi box has English text', h.q); else if (en4(h.explanation)) add('box', 'look', 'hx', 'The Hindi solution is in English', h.explanation);
  }
  if (h && (h.q.trim() || h.options.some(o => o.trim()))) { const m = []; if (q.q.trim() && !h.q.trim()) m.push('the question'); const o = q.options.map((x, j) => x.trim() && !h.options[j].trim() ? L[j] : '').filter(Boolean); if (o.length) m.push(o.length === 4 ? 'the options' : 'option ' + o.join(', '));
    if (m.length) add('nohi', 'must', m[0] === 'the question' ? 'hq' : 'ho' + L.indexOf(o[0]), 'Hindi has no text for ' + m.join(' and '), all4 + h.options.join(), o.length === 4 && isAR(q) ? { fix: 'Fill the usual four lines' } : null); }
  else if (hiPaper && (q.q.trim() || q.options.some(o => o.trim()))) add('nohi', 'must', 'hq', 'This question has no Hindi', q.q, isAR(q) ? null : null);
  if (!hiPaper.en) { const d = dev(q.q), l = lat(q.q); if (d > 8 && d > (d + l) * .3) add('box', 'must', 'q', 'The English box has Hindi text', q.q, !h || !h.q.trim() ? { fix: 'Move it to Hindi' } : null); }
  [['q', q.q + '\n' + all4 + '\n' + q.explanation], ['hq', h ? h.q + '\n' + h.options.join(' ') + '\n' + h.explanation : '']].forEach(([f, t]) => { if (/[\uFFFD\uE000-\uF8FF]|à¤|à¥|â€|Ã[\u0080-\u00BF]/.test(t) || (f === 'hq' && (t.match(KRUTI) || []).length >= 3)) add('broken', 'must', f, 'Some letters did not come through. Paste this one again', t); });
  /* worth a look */
  const pw = [['q', q.q], ...q.options.map((o, j) => ['o' + j, o])].find(x => POWER.test(x[1])); if (pw) add('power', 'look', pw[0], '“' + pw[1].match(POWER)[0].trim() + '” may need a small raised number', pw[1], { fix: 'Raise it' });
  if (!q.img && !q.oimg.some(Boolean) && (FIG.test(q.q) || NOTE.test(q.q) || (h && NOTE.test(h.q)))) add('pic', 'look', 'img', 'The text speaks of a figure, but there is no picture', q.q); else if (q.img && (NOTE.test(q.q) || (h && NOTE.test(h.q)))) add('pic', 'look', 'q', 'Students see the note “' + ((q.q.match(NOTE) || h.q.match(NOTE))[0].trim().slice(0, 34)) + '”. The picture is already there', q.q + (h ? h.q : ''), { fix: 'Remove the note' });
  const ln = q.options.map(o => o.trim().length), mx = Math.max(ln[0], ln[1], ln[2]); if (ln[3] > 120 && ln[3] > 4 * mx && !joined) add('long', 'look', 'o3', 'Option D is much longer than the others', q.options[3]);
  [['x', q.explanation], ['hx', h ? h.explanation : '']].forEach(([f, t]) => { const m = t.match(new RegExp(String.raw`\n\s*(?:Q\s*\.?\s*|Sol(?:ution)?\.?\s*|हल\s*)?(${i + 2}|${i + 3})\s*[.):]\s*\S`)); if (m && i >= 5) add('two', 'look', f, 'Solution ' + m[1] + ' may be inside this one', t); });
  if (q.answer != null && q.explanation && !NEGQ.test(q.q)) { const m = dig(q.explanation).trim().match(/=\s*([+-]?\d+(?:\.\d+)?)\s*[^\s=\d+\-−×*\/][^=\n\d+−×*]{0,10}$|=\s*([+-]?\d+(?:\.\d+)?)\s*[.।]?$/); if (m) { const v = parseFloat(m[1] || m[2]), hit = q.options.map((o, j) => { return /^[+-]?\d+(?:\.\d+)?\s*[^\s\d+\-−×*\/=]{0,4}(?:\s?[^\s\d+\-−×*=]{1,6})?$/.test(dig(o).trim()) && parseFloat(dig(o)) === v ? j : -1; }).filter(j => j >= 0); if (hit.length === 1 && hit[0] !== q.answer && said(q.explanation) == null) add('last', 'look', 'a', 'It ends with ' + v + ', which is option ' + L[hit[0]] + '. The key says ' + L[q.answer], q.explanation + q.answer, { say: hit[0] }); } }
  return out;
}

const STOP = new Set('the of a an is are in to and or for with on by which following that this be as at from it its will if then than what correct incorrect statement statements option among given'.split(' '));
function whole(Q) {
  const out = [], n = Q.length, add = (k, lv, i, t, about, o) => out.push(Object.assign({ k, lv, i, f: 'q', t, h: hash(about) }, o));
  /* the same question twice */
  const key = q => (q.q + ' ' + q.options.slice().sort().join(' ')).toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim(), seen = new Map(), W = [], hit = new Set();
  Q.forEach((q, i) => { const s = key(q); W.push(new Set(s.split(' ').filter(w => w.length > 1 && !STOP.has(w)))); if (s.length < 12 || q.img) return; if (seen.has(s)) { hit.add(i); add('twice', 'must', i, 'The same as question ' + (seen.get(s) + 1), s); } else seen.set(s, i); });
  const df = new Map(); W.forEach(s => s.forEach(w => df.set(w, (df.get(w) || 0) + 1))); const by = new Map(), done = new Set();
  Q.forEach((q, i) => { if (hit.has(i) || q.img || W[i].size < 6) return; const cnt = new Map(); [...W[i]].sort((a, b) => df.get(a) - df.get(b)).slice(0, 8).forEach(w => { if (df.get(w) > 12) return; const a = by.get(w) || []; a.forEach(j => cnt.set(j, (cnt.get(j) || 0) + 1)); a.push(i); by.set(w, a); });
    cnt.forEach((c, j) => { if (c < 2 || done.has(i)) return; let x = 0; W[i].forEach(w => { if (W[j].has(w)) x++; }); if (x / (W[i].size + W[j].size - x) >= .85) { done.add(i); const same = !numDiff(q.q, Q[j].q); add('twice', same ? 'look' : 'tip', i, 'Nearly the same as question ' + (j + 1), key(q) + key(Q[j])); } }); });
  /* subjects */
  const S = []; Q.forEach((q, i) => { const s = q.sec || '', l = S[S.length - 1]; if (l && l.s === s) l.n++; else S.push({ s, n: 1, i }); });
  if (S.some(x => x.s)) { const no = Q.filter(q => !q.sec).length; if (no) add('sec', 'look', Q.findIndex(q => !q.sec), no + (no === 1 ? ' question has' : ' questions have') + ' no subject', S.map(x => x.s + x.n).join(), { whole: 1 });
    const c = new Map(); S.forEach(x => c.set(x.s, (c.get(x.s) || 0) + 1)); const tw = [...c].find(x => x[0] && x[1] > 1); if (tw) add('sec', 'look', S.filter(x => x.s === tw[0])[1].i, tw[0] + ' is in two places', S.map(x => x.s + x.n).join(), { whole: 1 });
    else if (S.length > 2 && !no) { const m = {}; S.forEach(x => { m[x.n] = (m[x.n] || 0) + 1; }); const top = +Object.keys(m).sort((a, b) => m[b] - m[a])[0], odd = S.filter(x => x.n !== top && Math.abs(x.n - top) <= 3); if (m[top] >= 2 && odd.length === 1) add('sec', 'look', odd[0].i, odd[0].s + ' has ' + odd[0].n + ' questions, the others ' + top, S.map(x => x.s + x.n).join(), { whole: 1 }); } }
  /* solutions: some have one, some do not */
  const has = Q.filter(q => q.explanation.trim() || q.eimg).length; if (has && has < n) Q.forEach((q, i) => { if (!q.explanation.trim() && !q.eimg) add('nosol', 'look', i, 'This one has no solution, ' + has + ' others have', 's', { f: 'x' }); });
  /* the pattern of the answers */
  const A = Q.map(q => q.answer).filter(a => a != null);
  if (A.length >= 20) { const c = [0, 0, 0, 0]; A.forEach(a => c[a]++); const e = A.length / 4, lim = 3 * Math.sqrt(3 * A.length / 16), j = c.findIndex(x => Math.abs(x - e) > lim); if (j >= 0) add('bal', 'tip', -1, L[j] + ' is the answer ' + c[j] + ' times out of ' + A.length, c.join(), { whole: 1 });
    let r = 1, b = 1, at = 0; for (let i = 1; i < n; i++) { r = Q[i].answer != null && Q[i].answer === Q[i - 1].answer ? r + 1 : 1; if (r > b) { b = r; at = i - r + 1; } } if (b >= 7) add('bal', 'tip', at, b + ' answers in a row are ' + L[Q[at].answer] + ', from question ' + (at + 1), b + '|' + at, { whole: 1 }); }
  /* solutions that belong to the next number: many disagree */
  return out;
}

let memo = [];
function run(Q) {
  const hiN = Q.filter(q => q.hi && q.hi.q.trim()).length, hp = hiN ? { on: 1 } : null, enHi = Q.filter(q => dev(q.q) > lat(q.q)).length > Q.length * .8, ctx = Object.assign({}, hp || {}, { en: enHi }), tag = (hiN ? 'h' : '') + (enHi ? 'e' : ''), out = [];
  const m2 = Q.map((q, i) => { const h = q.hi, s = [i, tag, q.q, q.options.join('\u0001'), q.answer, q.explanation, q.hk, (q.sa || []).join(), !!q.img, q.oimg.map(x => x ? 1 : 0).join(), !!q.eimg, q.gap, Q[i + 1] && Q[i + 1].gap, h ? h.q + '\u0002' + h.options.join('\u0001') + '\u0002' + h.explanation : ''].join('\u0003'), old = memo[i]; return old && old.s === s ? old : { s, r: one(q, i, Q[i + 1], hiN ? ctx : { en: enHi, off: 1 }) }; });
  memo = m2; m2.forEach(x => x.r.forEach(f => { if (f.k === 'nohi' && !hiN) return; out.push(f); })); if (Q.length) whole(Q).forEach(f => out.push(f));
  const k = out.filter(f => f.k === 'key' && f.say != null).length, ans = Q.filter(q => q.answer != null && (said(q.explanation) != null || (q.sa && q.sa.some(x => x != null)))).length;
  if (k >= 5 && k > ans * .3) out.push({ k: 'key', lv: 'must', i: -1, f: 'q', t: k + ' of ' + ans + ' solutions name another answer. The solutions or the key may belong to another paper, or have moved by one number', h: 'w' + k, whole: 1 });
  const live = out.filter(f => { const q = f.i >= 0 && !f.whole ? Q[f.i] : Q[0]; return !(q && q.ok && q.ok[(f.whole ? 'w-' : '') + f.k + (f.k === 'empty' || f.k === 'num' || f.k === 'box' ? f.f : '')] === f.h); });
  const lv = { must: 0, look: 1, tip: 2 }; return live.sort((a, b) => lv[a.lv] - lv[b.lv] || RANK.indexOf(a.k) - RANK.indexOf(b.k) || a.i - b.i);
}
const okKey = f => (f.whole ? 'w-' : '') + f.k + (f.k === 'empty' || f.k === 'num' || f.k === 'box' ? f.f : '');
const SUPS = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
// the one-tap repair of a finding; true when something changed
function fix(q, f) {
  const h = q.hi, get = () => /^h?o\d$/.test(f.f) ? [f.f[0] === 'h' ? h.options : q.options, +f.f.slice(-1)] : null, g = get();
  if (f.k === 'tail' && g) { g[0][g[1]] = g[0][g[1]].replace(TAIL, '').trim(); return true; }
  if (f.k === 'leak' && g) { g[0][g[1]] = g[0][g[1]].replace(LEAK, '').trim(); if (q.answer == null && f.say != null) q.answer = f.say; return true; }
  if (f.k === 'order' && f.map && h) { h.options = f.map.map(j => h.options[j]); return true; }
  if (f.k === 'nohi' && h) { h.options = AR_HI.slice(); return true; }
  if (f.k === 'box' && f.f === 'q') { q.hi = q.hi || { q: '', options: ['', '', '', ''], explanation: '' }; q.hi.q = q.q; q.q = ''; q.options.forEach((o, j) => { if (dev(o)) { if (!q.hi.options[j].trim()) q.hi.options[j] = o; q.options[j] = ''; } }); return true; }
  if (f.k === 'power') { const up = t => t.replace(POWER, m => m.replace(/10(-?\d{1,2})$/, (x, e) => '10' + [...e].map(c => SUPS[c]).join(''))); if (g) g[0][g[1]] = up(g[0][g[1]]); else q.q = up(q.q); return true; }
  if (f.k === 'pic') { const cut = t => t.replace(NOTES, ' ').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim(); q.q = cut(q.q); if (h) h.q = cut(h.q); return true; }
  return false;
}
const api = { run, fix, okKey, NAME, said, numDiff, hash, dev, lat };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TBCheck = api;
})(this);
