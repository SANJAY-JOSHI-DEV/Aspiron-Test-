/* =====================================================================
   Question import — paste first: paste box on the left, the parsed questions (live) on the right, with problem markers,
   quick fixes and the answer key. PDF (text layer, OCR fallback), Word .docx (text + pictures), photo (OCR),
   old .json test file and a key file sit behind "More sources". Everything is read on this device; parsing uses window.CBTParser (parser.js).
   Libraries load only when an import needs them: lib/pdfjs-3.11.174, lib/jszip-3.10.1, lib/tesseract-5.1.1.
   API (used by m-builder.js):
     AX.importQuestions({source:'paste'|'pdf'|'docx'|'image'|'json', existing:n, lang:'hi', en:[English texts], noKey}) → Promise<{questions, mode:'append'|'replace', meta, json} | null>
       lang:'hi' = the हिंदी paper of a test: its own pasted text, Hindi OCR, Hindi numbering read, each question shown
       next to the English one of the same number (en); mode 'append' then means "fill only the empty Hindi". noKey: the builder has its own key step; the key box stays (optional).
     AX.cropFromPdf({title, maxW}) → Promise<dataURL | null>     (crop a diagram from the last paper PDF, or a PDF picked now)
     AX.textEditor({title, hint, value, kind:'raw'|'key'}) → Promise<string | null>   (full-screen text editor; Esc = done)
     AX.compressDataUrl(src, maxWidth, quality) → Promise<dataURL | null>   (same rules as the old compressDataUrl)
     AX.readTextFile(file, note(text, pct)) → Promise<{text, images}>   (PDF / Word / photo / text file; used for explanations)
   ===================================================================== */
(function () {
'use strict';
const { h, raw, icon, join, ui: UI, fmt } = AX;
const LIB = { pdf: 'lib/pdfjs-3.11.174/pdf.min.js', worker: 'lib/pdfjs-3.11.174/pdf.worker.min.js', zip: 'lib/jszip-3.10.1/jszip.min.js', tess: 'lib/tesseract-5.1.1/tesseract.min.js' };
const L = 'ABCD';
// kept between imports in this tab, so closing the window never loses pasted text
const IM = { raw: '', key: '', images: [], fileName: '', pdfBuf: null, pdfDoc: null, pdfDocBuf: null, lang: AX.ls.get('cx_ocr_lang', 'eng') };
// the हिंदी paper keeps its own text (so the English paste never shows up there) and its own OCR language
const IMH = { raw: '', key: '', images: [], fileName: '', lang: AX.ls.get('cx_ocr_lang_hi', 'eng+hin') };
let ocrLang = null;   // set while the Hindi import is open
AX.imp = IM;

AX.css('import', `
.im-st{display:flex;flex-direction:column;gap:8px;padding:10px 14px;border-radius:var(--r-2);background:var(--solid-2);border:1px solid var(--line);margin-bottom:12px}
.im-st.bad{background:var(--bad-soft);border-color:color-mix(in srgb,var(--bad) 35%,transparent)}
.im-st.ok{background:var(--ok-soft);border-color:color-mix(in srgb,var(--ok) 35%,transparent)}
.im-top{display:flex;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap}
.im-tabs{display:none}
.im-tabs em{font-style:normal;margin-left:6px;font-size:11.5px;min-width:18px;padding:0 5px;border-radius:9px;background:var(--solid-3);color:var(--tx-2);display:inline-block;text-align:center}
.im-more{position:relative}
.im-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:5;min-width:250px;padding:6px;border-radius:var(--r-2);background:var(--solid);border:1px solid var(--line-2);box-shadow:var(--shadow-pop);animation:ax-pop var(--std) var(--ease)}
.im-menu.hide{display:none}
.im-menu button.mi{display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border-radius:var(--r-1);border:0;background:none;color:var(--tx);font-size:13.5px;text-align:left;cursor:pointer}
.im-menu button.mi:hover{background:var(--hover)}
.im-menu .ms{padding:8px 10px 4px;border-top:1px solid var(--line);margin-top:4px;display:flex;flex-direction:column;gap:6px}
.im-wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:16px;height:min(66vh,680px)}
.im-pane{min-width:0;min-height:0;display:flex;flex-direction:column;gap:10px}
.im-p-out{border:1px solid var(--line);border-radius:var(--r-2);background:var(--solid-2);overflow:hidden;gap:0}
.im-fh{display:flex;align-items:center;gap:6px}
.im-fh label{flex:1;font-size:13px;font-weight:500;color:var(--tx-2)}
textarea.im-ta{font-family:var(--font-mono);font-size:13px;line-height:1.6;resize:none;height:auto;padding:10px 12px}
textarea.im-raw{flex:1;min-height:0}
textarea.im-key{flex:none;height:76px;min-height:0}
.im-ph{padding:10px 12px;border-bottom:1px solid var(--line);background:var(--solid);display:flex;flex-direction:column;gap:8px}
.im-ph .row{gap:8px;flex-wrap:wrap}
.im-bar{height:4px;border-radius:2px;background:var(--solid-3);overflow:hidden;flex:1;min-width:60px}
.im-bar i{display:block;height:100%;background:var(--ok);transition:width var(--std) var(--ease)}
.im-list{flex:1;min-height:0;overflow:auto;padding:10px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}
.im-empty{padding:28px 18px;text-align:center;color:var(--mut);font-size:13.5px;line-height:1.7}
.im-empty .mono{display:inline-block;padding:1px 6px;border-radius:6px;background:var(--solid-3);color:var(--tx-2)}
.imq{border-radius:var(--r-2);border:1px solid var(--line);background:var(--solid);padding:12px;display:flex;flex-direction:column;gap:8px;min-width:0;content-visibility:auto;contain-intrinsic-size:auto 190px;transition:border-color var(--fast) var(--ease),box-shadow var(--fast) var(--ease)}
.imq.bad{border-color:color-mix(in srgb,var(--warn) 55%,var(--line))}
.imq.flash{border-color:var(--pri);box-shadow:0 0 0 4px var(--pri-soft)}
.imq.drop{opacity:.55}
.imq-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:30px}
.imq .qn{width:28px;height:28px;border-radius:var(--r-1);display:grid;place-items:center;background:var(--pri-soft);color:var(--pri);font-weight:600;font-size:13px;flex:none}
.imq .qt{font-weight:500;line-height:1.55;overflow-wrap:anywhere;white-space:pre-wrap;font-size:14px}
.imq .opts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.imq .op{display:flex;gap:8px;align-items:flex-start;padding:7px 10px;border-radius:var(--r-1);background:var(--solid-2);border:1px solid var(--line);min-width:0;overflow-wrap:anywhere;font:inherit;font-size:13.5px;color:inherit;text-align:left;width:100%}
.imq button.op{cursor:pointer;transition:border-color var(--fast) var(--ease),background-color var(--fast) var(--ease)}
.imq button.op:hover{border-color:var(--pri-line)}
.imq .op b{color:var(--mut)}
.imq .op.key{border-color:color-mix(in srgb,var(--ok) 50%,transparent);background:var(--ok-soft)}
.imq .op.key b{color:var(--ok)}
.imq img{max-height:120px;max-width:100%;border-radius:var(--r-1);margin-top:6px;display:block}
.imq-slot{font-size:12px;color:var(--mut);border:1px dashed var(--line-2);border-radius:var(--r-1);padding:5px 8px}
.imq-en{padding:4px 8px;border-radius:var(--r-1);background:var(--solid-2);overflow-wrap:anywhere;font-size:12px;color:var(--mut)}
.imq-ed{display:flex;flex-direction:column;gap:6px}
.imq-ed textarea.inp{height:auto;min-height:0;padding:8px 10px;font-size:13.5px}
.imq-ed input.inp{height:34px;padding:0 10px}
.imq-eo{display:flex;align-items:center;gap:6px}
.imq-eo>b{width:16px;color:var(--mut);flex:none}
.im-sum{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px;color:var(--tx-2)}
.im-sum .im-x{display:none}
.im-c{display:inline-flex;align-items:baseline;gap:4px;padding:5px 10px;border-radius:999px;background:var(--solid-3);white-space:nowrap}
.im-c.ok b{color:var(--ok)}.im-c.warn{background:var(--warn-soft,var(--p-yel))}.im-c.warn b{color:var(--warn)}
.im-fh .btn.xs{border-radius:999px}
.im-fh .im-ib{width:32px;padding:0}
.im-sum b{color:var(--tx);font-weight:600}
.im-sum i{font-style:normal;color:var(--faint)}
.im-foot{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;width:100%}
.im-foot .sp{flex:1}
.im-crw{max-height:62vh;overflow:auto;border-radius:var(--r-2);border:1px solid var(--line);background:#fff}
.im-cri{position:relative;width:100%}
.im-cri canvas{width:100%;display:block}
.im-sel{position:absolute;border:2px solid var(--pri);background:color-mix(in srgb,var(--pri) 18%,transparent);border-radius:4px;pointer-events:none}
.te-ta{width:100%;height:min(62vh,640px);font-family:var(--font-mono);font-size:14px;line-height:1.65;resize:none}
@media (max-width:819px){
  .im-tabs{display:inline-flex}
  .im-wrap{display:block;height:auto}
  .im-wrap[data-tab=paste] .im-p-out,.im-wrap[data-tab=prev] .im-p-in{display:none}
  textarea.im-raw{min-height:44vh;flex:none}
  .im-list{overflow:visible;padding:8px}
  .im-p-out{overflow:visible}
  .imq .opts{grid-template-columns:minmax(0,1fr)}
  .te-ta{height:58vh}
}
.im-p-in.over .im-raw{border-color:var(--pri);box-shadow:0 0 0 3px var(--pri-soft)}
@media (prefers-reduced-motion:reduce){.im-menu,.im-bar i,.imq{animation:none;transition:none}}
`);

/* ---------- helpers ---------- */
function loadScript(src, test) {
  return new Promise((res, rej) => {
    if (test()) return res();
    const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load a helper library. Check your internet connection.'));
    document.head.appendChild(s);
  });
}
async function pdfOpen(buf) {
  try { await loadScript(LIB.pdf, () => window.pdfjsLib); } catch (e) { throw new Error('PDF reader could not load. Check your internet and reload.'); }
  if (!window.pdfjsLib) throw new Error('PDF reader could not load. Check your internet and reload.');
  pdfjsLib.GlobalWorkerOptions.workerSrc = LIB.worker;
  return pdfjsLib.getDocument({ data: buf.slice(0), isEvalSupported: false }).promise;
}
// Hindi PDFs often keep the glyph order of the screen, not of the text: "ि" stands before its letter ("िचत्र" = "चित्र"),
// a joined letter may come out as a blank (\u0000) and loose matras land on their own. Put "ि" back after its letter
// (with any half letters), drop the blanks and the lone matras. Text without Devanagari is not touched.
const DV = '[क-हक़-य़ॸ-ॿ]़?';
const devaFix = t => !/[ऀ-ॿ]/.test(t) ? t : t.replace(/\u0000/g, '')
  .replace(new RegExp('ि((?:' + DV + '्)*' + DV + ')', 'g'), '$1ि')
  .replace(/(^|[ \t])[ऀ-ःऺ-ॏ॑-ॗॢॣ]+(?=[ \t]|$)/gm, '$1')
  .replace(/^[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
// Devanagari text that is still broken after devaFix (many blanks) — then OCR reads it better
const devaBroken = t => { const d = (t.match(/[ऀ-ॿ]/g) || []).length; return d > 200 && (t.match(/\u0000/g) || []).length > d * 0.01; };
// PDF text in reading order. Each page: two columns (a clear empty strip down the middle) are read left, then right;
// words of one line are joined by their gap (a wide gap — side-by-side options, table cells — keeps 3 spaces);
// header / footer lines repeated on most pages are left out. withImages: pictures on the pages are cut out and a
// ⟦IMG:n⟧ mark is put where they stand in the text (same marks as Word), so they land in the right question or option.
async function pdfText(pdf, spaced, note, withImages) {
  const N = pdf.numPages, pages = [];
  const OPS = window.pdfjsLib && pdfjsLib.OPS;
  for (let p = 1; p <= N; p++) {
    const page = await pdf.getPage(p), vp = page.getViewport({ scale: 1 }), W = vp.width, H = vp.height;
    const tc = await page.getTextContent();
    const items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const t = it.transform, fh = Math.hypot(t[2], t[3]) || it.height || 10;
      items.push({ x: t[4], y: t[5], w: it.width || 0, h: fh, s: it.str });
    }
    const imgs = [];
    if (withImages && OPS) {
      try {
        const ol = await page.getOperatorList(), PI = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintJpegXObject, OPS.paintImageXObjectRepeat].filter(x => x != null));
        const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
        let ctm = [1, 0, 0, 1, 0, 0]; const st = [];
        for (let i = 0; i < ol.fnArray.length; i++) {
          const fn = ol.fnArray[i], ar = ol.argsArray[i];
          if (fn === OPS.save) st.push(ctm);
          else if (fn === OPS.restore) ctm = st.pop() || [1, 0, 0, 1, 0, 0];
          else if (fn === OPS.transform) ctm = mul(ctm, ar);
          else if (fn === OPS.paintFormXObjectBegin) { st.push(ctm); if (ar && ar[0] && ar[0].length === 6) ctm = mul(ctm, ar[0]); }
          else if (fn === OPS.paintFormXObjectEnd) ctm = st.pop() || [1, 0, 0, 1, 0, 0];
          else if (PI.has(fn)) {
            const xs = [ctm[4], ctm[0] + ctm[4], ctm[2] + ctm[4], ctm[0] + ctm[2] + ctm[4]], ys = [ctm[5], ctm[1] + ctm[5], ctm[3] + ctm[5], ctm[1] + ctm[3] + ctm[5]];
            const b = { x0: Math.max(0, Math.min(...xs)), x1: Math.min(W, Math.max(...xs)), y0: Math.max(0, Math.min(...ys)), y1: Math.min(H, Math.max(...ys)) };
            // tiny marks and page-size backgrounds / watermarks are not question pictures
            if (b.x1 - b.x0 >= 14 && b.y1 - b.y0 >= 10 && (b.x1 - b.x0) * (b.y1 - b.y0) < W * H * 0.45) imgs.push(b);
          }
        }
      } catch (e) { /* no pictures from this page */ }
    }
    pages.push({ page, W, H, items, imgs });
    note(`Reading page ${p} of ${N}…`, Math.round(p * (withImages ? 60 : 100) / N));
  }
  // the same picture at the same place on most pages = logo / watermark
  const key = b => [b.x0, b.y0, b.x1, b.y1].map(v => Math.round(v / 4)).join(',');
  const imgSeen = {}; pages.forEach(pg => new Set(pg.imgs.map(key)).forEach(k => { imgSeen[k] = (imgSeen[k] || 0) + 1; }));
  const images = [];
  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i];
    pg.imgs = pg.imgs.filter(b => !(N >= 3 && imgSeen[key(b)] >= Math.max(3, N * 0.6)));
    if (!pg.imgs.length) continue;
    const sc = 2, v2 = pg.page.getViewport({ scale: sc }), c = document.createElement('canvas');
    c.width = Math.ceil(v2.width); c.height = Math.ceil(v2.height);
    const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
    await pg.page.render({ canvasContext: cx, viewport: v2 }).promise;
    for (const b of pg.imgs) {
      const pad = 2, x = Math.max(0, (b.x0 - pad) * sc), y = Math.max(0, (pg.H - b.y1 - pad) * sc), w = Math.min(c.width - x, (b.x1 - b.x0 + 2 * pad) * sc), hh = Math.min(c.height - y, (b.y1 - b.y0 + 2 * pad) * sc);
      const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(w)); o.height = Math.max(1, Math.round(hh));
      o.getContext('2d').drawImage(c, x, y, w, hh, 0, 0, o.width, o.height);
      images.push(o.toDataURL('image/jpeg', 0.9));
      // the mark sits at the picture's middle height, so a picture beside "(1)" joins that option's line
      pg.items.push({ x: b.x0, y: (b.y0 + b.y1) / 2, w: b.x1 - b.x0, h: 8, s: ` ⟦IMG:${images.length - 1}⟧ `, img: true });
    }
    note(`Cutting out pictures… page ${i + 1} of ${N}`, 60 + Math.round((i + 1) * 40 / N));
  }
  // lines of each page in reading order: a page with two columns is read in bands — between lines that run across the
  // whole width (a title, a section heading), the left column top to bottom, then the right column
  const toLines = its => {
    const srt = [...its].sort((a, b) => b.y - a.y || a.x - b.x), lines = [];
    for (const t of srt) {
      const ln = lines[lines.length - 1];
      if (ln && Math.abs(ln.y - t.y) <= Math.max(2.5, Math.min(ln.h, t.h) * 0.45)) { ln.it.push(t); if (!t.img) ln.h = Math.max(ln.h, t.h); }
      else lines.push({ y: t.y, h: t.img ? 8 : t.h, it: [t] });
    }
    lines.forEach(ln => ln.it.sort((a, b) => a.x - b.x));
    return lines;
  };
  const join = ln => {
    let str = '', prev = null;
    for (const t of ln.it) {
      if (prev) {
        const gap = t.x - (prev.x + prev.w), fh = Math.max(4, Math.min(prev.h, t.h));
        // never split a Devanagari letter from its halant or matra
        const glue = /\u094D$/.test(str) || /^[\u0900-\u0903\u093A-\u093E\u0940-\u094F\u0951-\u0957\u0962\u0963]/.test(t.s);   // "ि" is drawn first, so it starts a word
        str += gap > fh * 1.6 ? '   ' : (gap > fh * 0.12 || spaced) && !glue && !/\s$/.test(str) && !/^\s/.test(t.s) ? ' ' : '';
      }
      str += t.s; prev = t;
    }
    return str.replace(/[ \t]+$/, '');
  };
  const out = [];
  for (const pg of pages) {
    const { W, items } = pg, tx = items.filter(t => !t.img);
    let g = null;
    if (tx.length > 20) {
      // the gutter: the x in the middle strip crossed by the fewest text items
      let best = null;
      for (let x = W * 0.3; x <= W * 0.7; x += W / 100) { const n = tx.filter(t => t.x < x && t.x + t.w > x).length; if (!best || n < best.n) best = { x, n }; }
      const L = tx.filter(t => t.x + t.w <= best.x).length, R = tx.filter(t => t.x >= best.x).length;
      if (best.n <= Math.max(2, tx.length * 0.03) && L >= tx.length * 0.2 && R >= tx.length * 0.2) g = best.x;
    }
    const res = [];
    if (g == null) toLines(items).forEach(ln => res.push({ s: join(ln), y: ln.y }));
    else {
      let band = { L: [], R: [] };
      const flush = () => { ['L', 'R'].forEach(k => toLines(band[k]).forEach(ln => res.push({ s: join(ln), y: ln.y }))); band = { L: [], R: [] }; };
      for (const ln of toLines(items)) {
        const l = ln.it.filter(t => t.x + t.w / 2 < g), r = ln.it.filter(t => t.x + t.w / 2 >= g);
        // one line across the gutter: text crosses it, or the left part runs on into the right part without a column gap
        const cross = ln.it.some(t => !t.img && t.x < g - 2 && t.x + t.w > g + 2);
        const lEnd = l.length ? Math.max(...l.map(t => t.x + t.w)) : 0, rBeg = r.length ? Math.min(...r.map(t => t.x)) : 0;
        if (cross || (l.length && r.length && rBeg - lEnd < ln.h * 1.2)) { flush(); res.push({ s: join(ln), y: ln.y }); }
        else { band.L.push(...l); band.R.push(...r); }
      }
      flush();
    }
    pg.lines = res;
  }
  // header / footer: on a page with 8+ lines, one of its 2 top (or 2 bottom) lines whose text (numbers ignored) is also
  // among the top (or bottom) lines of most pages and never inside the page body; or a bare page number there.
  // A line that starts like a question or solution ("12.", "Q12", "Sol 12") is always kept.
  const norm = x => x.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
  const qStart = x => /^\s*(?:(?:Q(?:ue(?:s(?:tion)?)?)?|Question|Sol(?:ution)?|Ans|प्रश्न|प्र)\s*[.:]?\s*)?\d{1,3}\s*(?:[.):\-–]|\s)/i.test(x);
  const seen = { t: {}, b: {} }, body = new Set();
  pages.forEach(pg => {
    const ys = [...new Set(pg.lines.map(l => Math.round(l.y)))].sort((a, b) => b - a);
    pg.pos = l => pg.lines.length < 8 ? '' : ys.slice(0, 2).includes(Math.round(l.y)) ? 't' : ys.slice(-2).includes(Math.round(l.y)) ? 'b' : '';
    const got = { t: new Set(), b: new Set() };
    pg.lines.forEach(l => { const p = pg.pos(l); if (p) got[p].add(norm(l.s)); else body.add(norm(l.s)); });
    ['t', 'b'].forEach(p => got[p].forEach(k => { seen[p][k] = (seen[p][k] || 0) + 1; }));
  });
  pages.forEach(pg => {
    const keep = pg.lines.filter(l => {
      const p = pg.pos(l); if (!p || qStart(l.s)) return true;
      const k = norm(l.s);
      if (/^(page\s*)?#(\s*(of|\/)\s*#)?$/i.test(k)) return false;
      return !(N >= 3 && !body.has(k) && seen[p][k] >= Math.ceil(N * 0.6));
    });
    out.push(keep.map(l => l.s).join('\n'));
  });
  const all = out.join('\n');
  return { text: devaFix(all) + '\n', images, broken: devaBroken(all) };
}
async function ocrRun(count, getCanvas, note) {
  await loadScript(LIB.tess, () => window.Tesseract);
  note('Starting OCR (the first time downloads the language data, please wait)…', 2);
  let pct = 0, page = 1;
  const w = await Tesseract.createWorker(ocrLang || IM.lang || 'eng', 1, { logger: m => { if (m.status === 'recognizing text' && m.progress != null) { pct = Math.round(m.progress * 100); note(`OCR: reading page ${page} of ${count}… ${pct}%`, Math.round(((page - 1) + m.progress) * 100 / count)); } } });
  let out = '';
  try {
    for (let i = 1; i <= count; i++) {
      page = i; note(`OCR: reading page ${i} of ${count}…`, Math.round((i - 1) * 100 / count));
      const c = await getCanvas(i);
      const r = await w.recognize(c); out += r.data.text + '\n';
    }
  } finally { await w.terminate(); }
  return out;
}
function pdfOcr(pdf, note) {
  return ocrRun(pdf.numPages, async i => {
    const pg = await pdf.getPage(i), vp = pg.getViewport({ scale: 2.2 }), c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; return c;
  }, note);
}
const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', 'n': 'ⁿ', 'i': 'ⁱ' };
const SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎', 'a': 'ₐ', 'e': 'ₑ', 'o': 'ₒ', 'x': 'ₓ', 'i': 'ᵢ', 'n': 'ₙ' };
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
async function docxRead(f) {
  await loadScript(LIB.zip, () => window.JSZip);
  const z = await JSZip.loadAsync(await f.arrayBuffer());
  const df = z.file('word/document.xml'); if (!df) throw new Error('This does not look like a Word (.docx) file. Old .doc files must be saved as .docx first.');
  const xml = await df.async('string');
  const rels = {}; const rf = z.file('word/_rels/document.xml.rels');
  if (rf) (await rf.async('string')).replace(/<Relationship\b[^>]*>/g, t => { const id = (t.match(/\bId="([^"]+)"/) || [])[1], tg = (t.match(/\bTarget="([^"]+)"/) || [])[1]; if (id && tg) rels[id] = tg; });
  const imgs = [], idx = {}, lines = [];
  const paras = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || [];
  for (const p of paras) {
    let line = '', va = '';
    const re = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<m:t(?:\s[^>]*)?>([^<]*)<\/m:t>|<w:br\s*\/>|<w:tab\s*\/>|<a:blip\s[^>]*?r:embed="([^"]+)"|<v:imagedata\s[^>]*?r:id="([^"]+)"|<w:vertAlign\s+w:val="(superscript|subscript)"\s*\/>|<\/w:r>/g;
    let m;
    while ((m = re.exec(p))) {
      if (m[1] != null || m[2] != null) {
        let t = unxml(m[1] != null ? m[1] : m[2]);
        if (va === 'superscript') t = [...t].map(c => SUP[c] || c).join('');
        else if (va === 'subscript') t = [...t].map(c => SUB[c] || c).join('');
        line += t;
      } else if (m[0] === '</w:r>') va = '';
      else if (m[5]) va = m[5];
      else if (m[3] || m[4]) {
        const tg = rels[m[3] || m[4]];
        if (tg && /\.(png|jpe?g|gif|webp|bmp)$/i.test(tg)) {
          const path = tg.startsWith('/') ? tg.slice(1) : 'word/' + tg.replace(/^\.\//, '');
          if (!(path in idx)) {
            const ze = z.file(path);
            if (ze) { const ext = path.split('.').pop().toLowerCase(), mime = ext === 'jpg' ? 'jpeg' : ext; try { imgs.push('data:image/' + mime + ';base64,' + await ze.async('base64')); idx[path] = imgs.length - 1; } catch (e) { idx[path] = -1; } }
            else idx[path] = -1;
          }
          if (idx[path] >= 0) line += ` ⟦IMG:${idx[path]}⟧ `;
        }
      } else line += ' ';
    }
    lines.push(line);
  }
  return { text: lines.join('\n'), images: imgs };
}
// any file → {text, images?}; PDFs without a text layer are offered OCR
async function readAny(f, isKey, note, pics = !isKey) {
  const n = f.name.toLowerCase();
  if (n.endsWith('.pdf') || f.type === 'application/pdf') {
    const buf = await f.arrayBuffer();
    if (!isKey) { IM.pdfBuf = buf; IM.pdfDoc = null; }
    const pdf = await pdfOpen(buf);
    const pr = await pdfText(pdf, isKey, note, pics);
    let t = pr.text, scanned = false;
    if (t.replace(/\s/g, '').length < 40 * pdf.numPages) {
      scanned = true;
      if (await UI.confirm({ title: 'Read this PDF with OCR?', text: 'This PDF looks like a scanned image (no typed text found). Read it with OCR? This is free but can take a few minutes.', yes: 'Read with OCR', no: 'Not now' })) t = await pdfOcr(pdf, note);
    } else if (pr.broken && !isKey && await UI.confirm({ title: 'Read the Hindi with OCR?', text: 'Some Hindi letters in this PDF cannot be read from its text (its font joins them), so words like “केंद्रक” may lose a letter. OCR reads the page like a photo and gets them right, but takes a few minutes. Pictures still come from the English paper.', yes: 'Read with OCR', no: 'Keep this text' })) {
      const keep = ocrLang; if (!ocrLang || ocrLang === 'eng') ocrLang = 'eng+hin';
      try { t = await pdfOcr(pdf, note); scanned = true; } finally { ocrLang = keep; }
    }
    return { text: t, images: scanned ? [] : pr.images, pdf: true, scanned };
  }
  if (n.endsWith('.docx')) return isKey ? { text: (await docxRead(f)).text } : docxRead(f);
  if (n.endsWith('.doc')) throw new Error('Old .doc files are not supported. Open it in Word and "Save as" .docx, or save as PDF.');
  if (f.type.startsWith('image/')) {
    const url = URL.createObjectURL(f);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not open this image')); i.src = url; });
    const sc = Math.min(2.5, 2400 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = img.width * sc; c.height = img.height * sc;
    const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    return { text: await ocrRun(1, async () => c, note), ocr: true };
  }
  return { text: await f.text() };
}
// a solutions file for the Explanations tool → {text, images, ocr?, scanned?}; Word keeps its pictures (⟦IMG:n⟧ marks)
AX.readTextFile = async (f, note) => { const n = f.name.toLowerCase(); if (n.endsWith('.docx')) return docxRead(f); const r = await readAny(f, true, note || (() => {}), true); return Object.assign({ images: [] }, r); };
// a question paper file → {text, images, pdf?, scanned?, ocr?} (the same reading as the import window)
AX.readPaperFile = (f, note) => readAny(f, false, note || (() => {}));
// width-limited JPEG; target ≤ 260,000 chars (quality steps down to .45, then a 70 % redraw at .6) — same as the old panel
function compressDataUrl(src, maxW, q) {
  return new Promise(res => {
    const im = new Image();
    im.onload = () => {
      let w = im.naturalWidth, hh = im.naturalHeight; const sc = Math.min(1, maxW / Math.max(w, 1)); w = Math.max(1, Math.round(w * sc)); hh = Math.max(1, Math.round(hh * sc));
      const c = document.createElement('canvas'); c.width = w; c.height = hh; const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, hh); cx.drawImage(im, 0, 0, w, hh);
      let qq = q || 0.8, out = c.toDataURL('image/jpeg', qq);
      while (out.length > 260000 && qq > 0.45) { qq -= 0.1; out = c.toDataURL('image/jpeg', qq); }
      if (out.length > 260000) { const c2 = document.createElement('canvas'); c2.width = Math.round(w * 0.7); c2.height = Math.round(hh * 0.7); const x2 = c2.getContext('2d'); x2.fillStyle = '#fff'; x2.fillRect(0, 0, c2.width, c2.height); x2.drawImage(c, 0, 0, c2.width, c2.height); out = c2.toDataURL('image/jpeg', 0.6); }
      res(out);
    };
    im.onerror = () => res(null); im.src = src;
  });
}
AX.compressDataUrl = compressDataUrl;
const parser = () => window.CBTParser || window.parser || null;
function liveCounts(rawText, keyText) {
  const P = parser(); if (!P || !rawText.trim() || rawText.length > 400000) return null;
  try { const r = P.parse(rawText, keyText || ''); const qs = r.questions; return { n: qs.length, full: qs.filter(q => q.q && q.options.every(Boolean)).length, ans: qs.filter(q => q.answer != null).length, key: r.keyFound, r }; } catch (e) { return null; }
}

/* ---------- full-screen text editor (old admin11) ---------- */
AX.textEditor = (o = {}) => new Promise(res => {
  let done = false;
  const kind = o.kind || '';
  UI.modal({
    title: o.title || 'Edit text', sub: o.hint || '', size: 'xwide',
    body: h`<textarea class="inp te-ta" id="te" spellcheck="false" autocapitalize="off" autocomplete="off">${o.value || ''}</textarea><div class="xs mut mt8" id="te-st"></div>`,
    foot: h`<button class="btn ghost" data-act="discard">${icon('x', 15)} Discard changes</button><span class="sp"></span><span class="xs faint">Esc or Ctrl + Enter = Done</span><button class="btn pri" data-act="ok">${icon('check', 16)} Done</button>`,
    onClose() { if (!done) { done = true; res(document.getElementById('te') ? document.getElementById('te').value : null); } },
    onOpen(el, close) {
      const ta = el.querySelector('#te'), st = el.querySelector('#te-st');
      const stat = AX.u.debounce(() => {
        const v = ta.value; let x = `${v.split('\n').length} lines · ${v.length} characters`;
        const P = parser();
        try { if (P && kind === 'key') x = `${P.parseKey(v).count} answers found · ` + x; else if (P && kind === 'raw') { const c = liveCounts(v, o.keyText || ''); if (c) x = `${c.n} questions found${c.n ? ` (${c.full} with all 4 options)` : ''} · ` + x; } } catch (e) {}
        st.textContent = x;
      }, 300);
      ta.addEventListener('input', stat); stat();
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done = true; res(ta.value); close(true); } });
      AX.act(el, {
        ok() { done = true; res(ta.value); close(true); },
        async discard() { if (ta.value !== (o.value || '') && !(await UI.confirm({ title: 'Discard your changes?', yes: 'Discard', tone: 'danger' }))) return; done = true; res(null); close(true); }
      });
      setTimeout(() => { ta.focus(); try { ta.setSelectionRange(0, 0); ta.scrollTop = 0; } catch (e) {} }, 60);
    }
  });
});

/* ---------- crop a diagram from the PDF ---------- */
AX.cropFromPdf = async (o = {}) => {
  if (!IM.pdfBuf) {
    const ok = await UI.confirm({ title: 'Choose the question paper PDF', text: 'Pick the PDF that has the diagram. You can then draw a box around it.', yes: 'Choose PDF' });
    if (!ok) return null;
    const f = await AX.u.pickFile('.pdf,application/pdf'); if (!f) return null;
    IM.pdfBuf = await f.arrayBuffer(); IM.pdfDoc = null;
  }
  let doc;
  try { doc = IM.pdfDoc && IM.pdfDocBuf === IM.pdfBuf ? IM.pdfDoc : await pdfOpen(IM.pdfBuf); IM.pdfDoc = doc; IM.pdfDocBuf = IM.pdfBuf; }
  catch (e) { UI.toast('Could not open the PDF', { tone: 'bad' }); return null; }
  return new Promise(res => {
    let done = false, page = IM.cropPage || 1, sel = null, mode = 'sel';
    UI.modal({
      title: o.title || 'Crop a diagram', sub: 'Drag on the page to draw a box around the diagram. Use Move to scroll when zoomed.', size: 'xwide',
      body: h`<div class="row wrap" style="margin-bottom:10px"><button class="ibtn sm line" data-act="pg" data-d="-1" aria-label="Previous page">${icon('chevL', 16)}</button>
        <span class="sm">Page <input class="inp sm num" id="cp-n" type="number" min="1" max="${doc.numPages}" value="${page}" style="width:70px;display:inline-block"> of ${doc.numPages}</span>
        <button class="ibtn sm line" data-act="pg" data-d="1" aria-label="Next page">${icon('chevR', 16)}</button>
        <div class="seg" id="cp-m"><button type="button" class="on" data-v="sel">Select</button><button type="button" data-v="move">Move</button></div>
        <div class="seg" id="cp-z"><button type="button" class="on" data-v="100">Fit</button><button type="button" data-v="160">160%</button><button type="button" data-v="240">240%</button></div>
        <span class="grow"></span><button class="btn xs ghost" data-act="other">${icon('pdf', 13)} Other PDF</button></div>
        <div class="im-crw" id="cp-w"><div class="im-cri" id="cp-i"><canvas id="cp-c"></canvas><div class="im-sel hide" id="cp-s"></div></div></div>`,
      foot: h`<span class="sp"></span><button class="btn ghost" data-close>Cancel</button><button class="btn pri" data-act="use">${icon('check', 16)} Use selected area</button>`,
      onClose() { if (!done) { done = true; res(null); } },
      onOpen(el, close) {
        const c = el.querySelector('#cp-c'), w = el.querySelector('#cp-w'), box = el.querySelector('#cp-s'), inner = el.querySelector('#cp-i');
        const draw = async () => { const pg = await doc.getPage(page), vp = pg.getViewport({ scale: 2 }); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; sel = null; box.classList.add('hide'); el.querySelector('#cp-n').value = page; IM.cropPage = page; };
        draw();
        w.style.touchAction = 'none';
        let st = null;
        const pos = e => { const r = c.getBoundingClientRect(); return { x: Math.min(Math.max(e.clientX - r.left, 0), r.width), y: Math.min(Math.max(e.clientY - r.top, 0), r.height), r }; };
        w.addEventListener('pointerdown', e => { if (mode !== 'sel') return; st = pos(e); try { w.setPointerCapture(e.pointerId); } catch (_) {} box.classList.remove('hide'); box.style.width = box.style.height = '0px'; });
        w.addEventListener('pointermove', e => { if (!st) return; const p = pos(e), x = Math.min(st.x, p.x), y = Math.min(st.y, p.y); Object.assign(box.style, { left: x + 'px', top: y + 'px', width: Math.abs(p.x - st.x) + 'px', height: Math.abs(p.y - st.y) + 'px' }); const k = c.width / p.r.width; sel = { x: x * k, y: y * k, w: Math.abs(p.x - st.x) * k, h: Math.abs(p.y - st.y) * k }; });
        w.addEventListener('pointerup', () => { st = null; });
        el.querySelector('#cp-n').addEventListener('change', e => { page = Math.min(doc.numPages, Math.max(1, +e.target.value || 1)); draw(); });
        const seg = (id, fn) => el.querySelector(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); });
        seg('#cp-m', v => { mode = v; w.style.touchAction = v === 'sel' ? 'none' : 'auto'; });
        seg('#cp-z', v => { inner.style.width = v + '%'; });
        AX.act(el, {
          pg(b) { page = Math.min(doc.numPages, Math.max(1, page + +b.dataset.d)); draw(); },
          async other() { const f = await AX.u.pickFile('.pdf,application/pdf'); if (!f) return; IM.pdfBuf = await f.arrayBuffer(); IM.cropPage = 1; done = true; close(true); res(await AX.cropFromPdf(o)); },
          async use(b) {
            if (!sel || sel.w < 10 || sel.h < 10) return UI.toast('Draw a box around the diagram first', { tone: 'warn' });
            await UI.busy(b, async () => {
              const t = document.createElement('canvas'); t.width = Math.round(sel.w); t.height = Math.round(sel.h);
              t.getContext('2d').drawImage(c, sel.x, sel.y, sel.w, sel.h, 0, 0, t.width, t.height);
              const d = await compressDataUrl(t.toDataURL('image/png'), o.maxW || 900, 0.82);
              done = true; res(d); close(true);
            });
          }
        });
      }
    });
  });
};

/* ---------- a PDF of diagrams / match tables → one cut-out picture per question number ----------
   Every picture stands under (or beside) its label: "Q12", "Q12 · प्रश्न 12", "Figure for Q12 / प्रश्न 12 हेतु चित्र".
   The page is drawn once; the picture is all ink between its label and the next one (or inside its own frame).
   Nothing is guessed: what has no readable number comes back with n = null, for the admin to place.
   → {items: [{n, img, page, cut, gap}], empty: [{n, page}], pages} */
// "Q12" with only Hindi, signs or the same number after it → 12. The Hindi letters of a PDF are often broken ("पश्न"), so only the first and last letter of प्रश्न are asked for.
function labelNo(s) {
  const t = s.replace(/\u0000/g, '').trim();
  const m = t.match(/^(?:(?:figure|fig\.?|diagram|match(?:ing)?(?:\s+the\s+following)?|(?:match\s+)?table|picture|image)\s*(?:for|of)?\s*[:\-–]?\s*)?(?:Q(?:ue(?:s(?:tion)?)?)?\s*\.?\s*(?:no\.?\s*)?|प[\u0900-\u097F\s]{0,7}न\s*)(\d{1,3})(?!\d)([\s\S]*)$/i);
  if (!m) return null;
  const rest = m[2].replace(/figure|diagram|match|table|picture|image|question|ques|que|q/gi, '');
  if (/[A-Za-z=+]/.test(rest) || (rest.match(/\d+/g) || []).some(x => +x !== +m[1])) return null;
  return +m[1];
}
AX.readDiagramPdf = async (file, note = () => {}) => {
  const pdf = await pdfOpen(await file.arrayBuffer()), N = pdf.numPages, SC = 2.5, pages = [];
  for (let p = 1; p <= N; p++) {
    note(`Finding the question numbers… page ${p} of ${N}`, Math.round(p * 25 / N));
    const page = await pdf.getPage(p), vp = page.getViewport({ scale: SC }), segs = [];
    const its = (await page.getTextContent()).items.filter(t => t.str && t.str.trim()).map(t => {
      const a = pdfjsLib.Util.transform(vp.transform, t.transform), fh = Math.hypot(a[2], a[3]) || 10;
      return { x: a[4], y: a[5], w: (t.width || 0) * SC, h: fh, s: t.str };
    }).sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    its.forEach(t => { const r = rows.find(r => Math.abs(r.y - t.y) <= Math.min(r.h, t.h) * 0.35); if (r) { r.it.push(t); r.h = Math.max(r.h, t.h); } else rows.push({ y: t.y, h: t.h, it: [t] }); });
    rows.forEach(r => { let g = null; r.it.sort((a, b) => a.x - b.x).forEach(t => {
      // a PDF gives joined Hindi letters a wrong width: the number after "प्रश्न" may seem to stand far from it
      if (g && t.x - g.x1 < g.h * (/प[\u0900-\u097F\u0000\s]*$/.test(g.s) && /^\s*\d{1,3}\b/.test(t.s) ? 5 : 1.3)) { g.s += (t.x - g.x1 > g.h * 0.15 ? ' ' : '') + t.s; g.x1 = Math.max(g.x1, t.x + t.w); g.h = Math.max(g.h, t.h); } else segs.push(g = { x: t.x, x1: t.x + t.w, y: r.y, h: t.h, s: t.s });
    }); });
    pages.push({ page, vp, segs });
  }
  // a Q with a number inside a figure (charge Q1, heat Q2) is no label: labels with प्रश्न / Figure count first, then the
  // text size that carries the most different numbers (the larger one when equal)
  const cand = pages.flatMap(pg => pg.segs.map(g => { g.n = labelNo(g.s); g.pg = pg; return g; }).filter(g => g.n != null && g.n > 0));
  const sure = cand.filter(g => /[\u0900-\u097F]|figure|diagram|match|table/i.test(g.s)), sizes = {};
  (sure.length ? sure : cand).forEach(g => { const k = Math.round(g.h / SC); (sizes[k] = sizes[k] || new Set()).add(g.n); });
  const top = +Object.keys(sizes).sort((a, b) => sizes[b].size - sizes[a].size || b - a)[0] || 0;
  pages.forEach(pg => { pg.labels = cand.filter(g => g.pg === pg && Math.abs(g.h / SC - top) <= 1); });
  // PDFs give a wrong width for joined Hindi letters, so the "12" of "Q12 · प्रश्न 12" can look like a word of its own
  pages.forEach(pg => pg.labels.forEach(l => pg.segs.forEach(g => {
    if (g === l || g.n != null || Math.abs(g.y - l.y) > l.h * 0.2 || Math.abs(g.h - l.h) > l.h * 0.1 || g.x < l.x || g.x - l.x1 > l.h * 5) return;
    if (/^[\s\d\u0900-\u097F\u0000·•|/:.()\-–—]+$/.test(g.s) && (g.s.match(/\d+/g) || []).every(x => +x === l.n)) { l.x1 = Math.max(l.x1, g.x1); l.s += ' ' + g.s; }
  })));
  // page numbers and lines repeated at the foot of the pages are not part of a picture
  const norm = x => x.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase(), foot = {};
  const low = (pg, g) => g.y > pg.vp.height * 0.93;
  pages.forEach(pg => new Set(pg.segs.filter(g => low(pg, g)).map(g => norm(g.s))).forEach(k => { foot[k] = (foot[k] || 0) + 1; }));
  const isFoot = (pg, g) => low(pg, g) && (/^(page\s*)?#(\s*(of|\/)\s*#)?$/.test(norm(g.s)) || (N >= 2 && foot[norm(g.s)] >= Math.max(2, N * 0.6)));
  const items = [], empty = [];
  for (let p = 0; p < N; p++) {
    note(`Cutting out the pictures… page ${p + 1} of ${N}`, 25 + Math.round((p + 1) * 75 / N));
    const pg = pages[p], c = document.createElement('canvas'), W = c.width = Math.ceil(pg.vp.width), H = c.height = Math.ceil(pg.vp.height), cx = c.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
    await pg.page.render({ canvasContext: cx, viewport: pg.vp }).promise;
    const wipe = (x0, y0, x1, y1) => { cx.fillStyle = '#fff'; cx.fillRect(Math.floor(x0), Math.floor(y0), Math.ceil(x1 - x0), Math.ceil(y1 - y0)); };
    pg.segs.filter(g => isFoot(pg, g)).forEach(g => wipe(g.x - 3, g.y - g.h * 1.1, g.x1 + 3, g.y + g.h * 0.45));
    const inkOf = () => { const d = cx.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H); for (let i = 0, k = 0; i < m.length; i++, k += 4) m[i] = Math.min(d[k], d[k + 1], d[k + 2]) < 240 ? 1 : 0; return m; };
    let ink = inkOf();
    // the white area a label stands in: inside a frame it ends at the frame, without one at the page edge
    const space = g => {
      const seen = new Uint8Array(W * H), st = []; let sx = Math.round(g.x - g.h * 0.25), sy = Math.round(g.y - g.h * 0.4);
      if (sx < 0 || ink[sy * W + sx]) { sx = Math.round(g.x + g.h * 0.3); sy = Math.round(g.y - g.h * 1.25); }
      if (sx < 0 || sy < 0 || sx >= W || sy >= H || ink[sy * W + sx]) return null;
      let x0 = sx, x1 = sx, y0 = sy, y1 = sy; st.push(sy * W + sx); seen[sy * W + sx] = 1;
      while (st.length) {
        const i = st.pop(), x = i % W, y = (i - x) / W;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x && !seen[i - 1] && !ink[i - 1]) { seen[i - 1] = 1; st.push(i - 1); } if (x < W - 1 && !seen[i + 1] && !ink[i + 1]) { seen[i + 1] = 1; st.push(i + 1); }
        if (y && !seen[i - W] && !ink[i - W]) { seen[i - W] = 1; st.push(i - W); } if (y < H - 1 && !seen[i + W] && !ink[i + W]) { seen[i + W] = 1; st.push(i + W); }
      }
      return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
    };
    const labels = pg.labels.slice().sort((a, b) => a.y - b.y || a.x - b.x), rows = [];
    labels.forEach(g => { const r = rows[rows.length - 1]; if (r && Math.abs(r.y - g.y) < g.h * 0.8) r.g.push(g); else rows.push({ y: g.y, g: [g] }); });
    const boxes = [];
    rows.forEach((r, ri) => { r.g.sort((a, b) => a.x - b.x).forEach((g, k) => {
      const pad = g.h * 0.6, b = { g, x0: k ? g.x - pad : 0, x1: k < r.g.length - 1 ? r.g[k + 1].x - pad : W, y0: g.y - g.h * 1.5, y1: ri < rows.length - 1 ? Math.min(...rows[ri + 1].g.map(o => o.y - o.h * 1.5)) : H, fr: space(g) };
      boxes.push(b);
    }); });
    // take the labels off the page, and the rule under a label (a thin line over the whole width; the top line of a table has sides, a rule has none)
    boxes.forEach(b => {
      const g = b.g, f = b.fr; b.edge = { r: b.x1 < W, b: b.y1 < H, l: b.x0 > 0 };
      if (f) { if (f.x0 > b.x0) { b.x0 = f.x0; b.edge.l = false; } if (f.x1 < b.x1) { b.x1 = f.x1; b.edge.r = false; } if (f.y0 > b.y0) b.y0 = f.y0; if (f.y1 < b.y1) { b.y1 = f.y1; b.edge.b = false; } }
      ['x0', 'x1', 'y0', 'y1'].forEach(k => { b[k] = Math.max(0, Math.round(b[k])); }); b.x1 = Math.min(W, b.x1); b.y1 = Math.min(H, b.y1);
      let end = Math.ceil(g.x1);
      if (/[\u0900-\u097F]/.test(g.s)) for (let x = end, gap = 0; x < b.x1 && gap < g.h * 0.45; x++) { let on = false; for (let y = Math.max(0, Math.round(g.y - g.h * 0.8)); y < g.y; y++) if (ink[y * W + x]) { on = true; break; } if (on) { end = x; gap = 0; } else gap++; }
      wipe(g.x - 3, g.y - g.h * 1.25, end + g.h * 0.3, g.y + g.h * 0.42);
      for (let y = Math.round(g.y + g.h * 0.3); y < Math.min(b.y1, g.y + g.h * 1.3); y++) {
        let a = -1, z = -1, n = 0; for (let x = b.x0; x < b.x1; x++) if (ink[y * W + x]) { if (a < 0) a = x; z = x; n++; }
        if (a < 0 || z - a < (b.x1 - b.x0) * 0.6 || n < (z - a) * 0.97) continue;
        let e = y; while (e < b.y1 - 1 && ink[e * W + ((a + z) >> 1)] && e - y < 14) e++;
        let side = false; for (let d = 2; d < 8; d++) for (let q = 0; q < 8; q++) if (ink[(e + d) * W + a + q] || ink[(e + d) * W + z - q]) side = true;
        if (e - y <= 8 && !side) wipe(a - 3, y - 2, z + 4, e + 2);
        break;
      }
    });
    ink = inkOf();
    const bbox = b => { let x0 = W, x1 = -1, y0 = H, y1 = -1; for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) if (ink[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 }; };
    const cut = k => {
      const pad = 10, o = document.createElement('canvas'); o.width = k.x1 - k.x0 + 2 * pad; o.height = k.y1 - k.y0 + 2 * pad;
      const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, k.x0, k.y0, k.x1 - k.x0, k.y1 - k.y0, pad, pad, k.x1 - k.x0, k.y1 - k.y0); return o.toDataURL('image/png');
    };
    for (const b of boxes) {
      const k = bbox(b);
      if (!k || k.x1 - k.x0 < 12 * SC || k.y1 - k.y0 < 8 * SC) { empty.push({ n: b.g.n, page: p + 1 }); continue; }
      // a wide empty band inside the cut-out: perhaps two pictures, the second with a number that could not be read
      let run = 0, gap = 0; for (let y = k.y0; y < k.y1; y++) { let on = false; for (let x = k.x0; x < k.x1; x++) if (ink[y * W + x]) { on = true; break; } run = on ? 0 : run + 1; if (run > gap) gap = run; }
      // ink on the border of two pictures: one of them may be cut through
      items.push({ n: b.g.n, page: p + 1, img: cut(k), gap: gap > H * 0.07, cut: (b.edge.b && k.y1 >= b.y1 - 1) || (b.edge.r && k.x1 >= b.x1 - 1) || (b.edge.l && k.x0 <= b.x0) });
    }
    // something large that belongs to no label (above the first one, or a page without a number)
    const rest = bbox({ x0: 0, x1: W, y0: 0, y1: boxes.length ? Math.min(...boxes.map(b => b.y0)) : H });
    if (rest && rest.y1 - rest.y0 > H * (boxes.length ? 0.15 : 0.05)) items.push({ n: null, page: p + 1, img: cut(rest), cut: false });
  }
  return { items, empty, pages: N };
};
// two pictures of the same question (a diagram and a match table) → one, below each other
AX.stackPics = async list => {
  const im = await Promise.all(list.map(src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; })));
  const c = document.createElement('canvas'), gap = 20; c.width = Math.max(...im.map(i => i.naturalWidth)); c.height = im.reduce((a, i) => a + i.naturalHeight, gap * (im.length - 1));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); let y = 0;
  im.forEach(i => { x.drawImage(i, Math.round((c.width - i.naturalWidth) / 2), y); y += i.naturalHeight + gap; });
  return c.toDataURL('image/png');
};

/* ---------- the import window: paste on the left, the questions as they will be added on the right ---------- */
const clean = s => String(s == null ? '' : s).replace(/⟦IMG:\d+⟧/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
const marksOf = s => { const ks = []; String(s == null ? '' : s).replace(/⟦IMG:(\d+)⟧/g, (_, k) => { ks.push(+k); return ''; }); return ks; };
// a key written as plain letters ("B D A C …" / "BDAC…") becomes "1. B  2. D  3. A …"; anything else is left as it is
const normKey = t => { t = String(t || ''); const s = t.replace(/[\s,;.\-]+/g, ''); return s.length >= 2 && !/\d/.test(t) && /^[A-Da-d]+$/.test(s) ? [...s].map((c, i) => (i + 1) + '. ' + c.toUpperCase()).join('  ') : t; };
// question numbers that start a line twice ("7." again) — the reader then keeps the second one inside the first. 1-4 are skipped: "1) … 2) …" are usually options
function dupNums(P, text) {
  const seen = {}, dup = new Set(), re = /^\s*(?:Q\.?\s*)?(\d{1,3})\s*[.)]\s*[A-Za-z(\[ऀ-ॿ]/i;
  let top = 0;
  for (const ln of P.splitKey(String(text).replace(/\r/g, '')).q.split('\n')) {
    const m = ln.match(re); if (!m) continue;
    const n = +m[1];
    if (n <= top && n > 4 && seen[n]) dup.add(n); else if (n === top + 1 || (n > top && n <= top + 3)) top = n;
    seen[n] = (seen[n] || 0) + 1;
  }
  return dup;
}
const wantsPic = q => /\b(figure|diagram|shown|graph|circuit|picture|image)\b|चित्र|आकृति/i.test(q.q || '');
const langPill = q => { const t = q.q + q.options.join(''), d = (t.match(/[ऀ-ॿ]/g) || []).length, l = (t.match(/[A-Za-z]/g) || []).length; return d ? UI.pill(l > d ? 'English + हिंदी' : 'हिंदी', 'vio') : ''; };

AX.importQuestions = (o = {}) => new Promise(res => {
  const P = parser();
  if (!P) { UI.toast('The question reader (parser.js) did not load. Reload the page.', { tone: 'bad' }); return res(null); }
  const K = AX.qkit, HI = o.lang === 'hi', S = HI ? IMH : IM, EN = o.en || [];
  // Hindi: read Devanagari numbers, "प्रश्न 1", (अ)…(द) / (क)…(घ) options; the key is never asked here
  const prep = t => HI && P.normHi ? P.normHi(t) : t;
  if (HI) ocrLang = S.lang;
  let done = false, mode = 'append', busy = false, hasPdfText = false, src = 'text', jsonData = null, editing = -1, pcur = -1;
  let base = [], keyN = 0, dups = new Set(), tooLong = false, skipped = 0;
  const ov = {}, drops = new Set();   // quick fixes made on the cards: {from, to} per field (kept only while the pasted text still has that "from"), and questions left out
  const ACC = { pdf: '.pdf,application/pdf', docx: '.docx', image: 'image/*', json: '.json,application/json', any: '.pdf,.docx,.txt,.md,.json,image/*,application/pdf' };

  /* ----- what the pasted text means ----- */
  const toBase = q => {
    const b = K.normQ(q), one = txt => { const ks = marksOf(txt); skipped += Math.max(0, ks.length - 1); return { t: clean(txt), pic: ks.length && S.images[ks[0]] ? S.images[ks[0]] : null }; };
    let x = one(b.q); b.q = x.t; b.img = x.pic;
    b.options = b.options.map((v, j) => { x = one(v); b.oimg[j] = x.pic; return x.t; });
    x = one(b.explanation); b.explanation = x.t; b.eimg = x.pic;
    b._c = true;   // pictures cut from the file: made smaller when the questions are added
    return b;
  };
  const reparse = () => {
    skipped = 0; tooLong = false;
    if (src === 'json') return;
    const text = prep(S.raw);
    if (!text.trim()) { base = []; keyN = 0; dups = new Set(); return; }
    if (text.length > 600000) { tooLong = true; base = []; keyN = 0; dups = new Set(); return; }
    try {
      const key = normKey(S.key), r = P.parse(text, key);
      base = r.questions.map(toBase); keyN = key.trim() ? P.parseKey(key).count : r.keyFound; dups = HI ? new Set() : dupNums(P, text);
    } catch (e) { base = []; keyN = 0; dups = new Set(); }
  };
  const eff = i => {
    const b = base[i], v = ov[i]; if (!v) return b;
    const f = (k, x) => v[k] && v[k].from === x ? v[k].to : x;
    return Object.assign({}, b, { q: f('q', b.q), options: b.options.map((x, j) => f('o' + j, x)), answer: f('a', b.answer) });
  };
  const setOv = (i, k, from, to) => { const v = ov[i] || (ov[i] = {}); if (to === from) delete v[k]; else v[k] = { from, to }; };
  const dkey = i => i + '|' + String(base[i] ? base[i].q : '').slice(0, 30);
  const isDrop = i => drops.has(dkey(i));
  // problems that stop a question from being usable (a missing answer is counted on its own)
  const issues = (q, i) => {
    const p = [], noq = !q.q.trim() && !q.img;
    if (q.gap && noq) p.push('Question missing in the file'); else if (noq) p.push('No question text');
    const em = [0, 1, 2, 3].filter(j => !q.options[j].trim() && !q.oimg[j]);
    if (em.length === 4) p.push('No options found'); else em.forEach(j => p.push('Option ' + L[j] + ' missing'));
    if (dups.has(i + 1)) p.push('Number ' + (i + 1) + ' appears twice');
    if (/(?:^|\s)\(\s*[Ee5]\s*\)/.test(q.options[3] || '')) p.push('5 options? Option D has an (E)');
    if (HI && EN[i] == null) p.push('No English question ' + (i + 1));
    return p;
  };
  const stats = () => {
    const idx = base.map((_, i) => i).filter(i => !isDrop(i)), bad = [], noans = []; let ans = 0;
    idx.forEach(i => { const q = eff(i); if (q.answer != null) ans++; else noans.push(i); if (issues(q, i).length) bad.push(i); });
    return { idx, n: idx.length, ans, bad, noans, prob: bad.length };
  };

  /* ----- the screen ----- */
  const more = [['pdf', 'pdf', 'PDF file'], ['docx', 'doc', 'Word file (.docx)'], ['image', 'image', 'Photo (OCR)'], ['json', 'db', 'Old .json test file']];
  const bodyHtml = () => h`
    <div class="im-top">
      <div class="seg im-tabs" id="im-tabs"><button type="button" class="on" data-act="tab" data-v="paste">Paste</button><button type="button" data-act="tab" data-v="prev">Preview<em id="im-tabn">0</em></button></div>
      <span class="grow"></span>
      <div class="im-more"><button type="button" class="btn sm ghost" id="im-more" data-act="more" aria-haspopup="true" aria-expanded="false">More sources ${icon('chevD', 14)}</button>
        <div class="im-menu hide" id="im-menu" role="menu">
          ${join(more, ([k, ic, t]) => h`<button type="button" class="mi" role="menuitem" data-act="pick" data-k="${k}">${icon(ic, 17)}<span>${t}</span></button>`)}
          ${HI ? '' : h`<button type="button" class="mi" role="menuitem" data-act="keyfile">${icon('key', 17)}<span>Answer key from a file</span></button>`}
          <div class="ms"><label class="xs mut" for="im-lang">OCR language (photos and scans)</label><select class="inp sm" id="im-lang">${HI ? h`<option value="eng+hin" ${S.lang === 'eng+hin' ? raw('selected') : ''}>Hindi + English</option><option value="hin" ${S.lang === 'hin' ? raw('selected') : ''}>Hindi only</option>` : h`<option value="eng" ${IM.lang === 'eng' ? raw('selected') : ''}>English</option><option value="eng+hin" ${IM.lang === 'eng+hin' ? raw('selected') : ''}>English + Hindi</option>`}</select>
            <button type="button" class="btn xs ${hasPdfText ? '' : 'hide'}" id="im-ocr" data-act="ocr">${icon('scan', 13)} Read this PDF with OCR instead</button></div>
        </div></div>
    </div>
    <div id="im-st" class="im-st hide" role="status"></div>
    <div class="im-wrap" id="im-wrap" data-tab="paste">
      <section class="im-pane im-p-in" aria-label="Paste">
        <div class="im-fh"><label for="im-raw">${HI ? 'हिंदी paper' : 'Question paper'}</label><button type="button" class="btn xs ghost" data-act="clip" title="Paste from the clipboard">${icon('copy', 13)} Paste</button><button type="button" class="btn xs ghost" data-act="expand" data-f="raw" aria-label="Full screen" title="Full screen">${icon('external', 13)}</button><button type="button" class="btn xs ghost im-ib" data-act="clear" title="Clear" aria-label="Clear">${icon('trash', 14)}</button></div>
        <textarea class="inp im-ta im-raw" id="im-raw" spellcheck="false" ${HI ? raw('lang="hi"') : ''} placeholder="${HI ? 'हिंदी paper यहाँ paste करें, जैसे:\n\n1. कोशिका का ऊर्जा केंद्र कौन सा है?\n(अ) केंद्रक  (ब) माइटोकॉन्ड्रिया  (स) राइबोसोम  (द) लाइसोसोम\n\n2. …' : 'Paste the paper here, for example:\n\n1. Which of these is a scalar quantity?\n(A) Force  (B) Velocity  (C) Work  (D) Momentum\n\n2. …'}">${S.raw}</textarea>
        ${HI ? '' : h`<div class="im-fh"><label for="im-key">Answer key <span class="faint">(only if it is separate)</span></label><button type="button" class="btn xs ghost" data-act="expand" data-f="key" aria-label="Full screen">${icon('external', 13)}</button></div>
        <textarea class="inp im-ta im-key" id="im-key" spellcheck="false" placeholder="1. B  2. D  3. A …   or   1-2, 2-4 …   or   BDACB…">${S.key}</textarea>`}
      </section>
      <section class="im-pane im-p-out" aria-label="Preview"><div class="im-ph" id="im-ph"></div><div class="im-list" id="im-list"></div></section>
    </div>`;
  const $q = id => document.getElementById(id);
  const cardCls = i => 'imq' + (isDrop(i) ? ' drop' : issues(eff(i), i).length ? ' bad' : '');
  const pills = (q, i) => { const is = issues(q, i); return h`${q.sec ? UI.pill(q.sec, 'info') : ''}${langPill(q)}${join(is, p => UI.pill(p, 'warn'))}${!HI && q.answer == null ? UI.pill('No answer', 'gold') : ''}`; };
  const cardInner = i => {
    const q = eff(i);
    if (isDrop(i)) return h`<div class="imq-top"><span class="qn">${i + 1}</span><span class="sm mut grow">Left out</span><button type="button" class="btn xs ghost" data-act="undrop" data-i="${i}">${icon('undo', 13)} Put back</button></div>`;
    const ed = editing === i;
    return h`<div class="imq-top"><span class="qn">${i + 1}</span><span class="row gap6 wrap grow imq-pills" style="min-width:0">${pills(q, i)}</span>
        <button type="button" class="ibtn sm" data-act="${ed ? 'edok' : 'edit'}" data-i="${i}" aria-label="${ed ? 'Done editing' : 'Edit question ' + (i + 1)}" title="${ed ? 'Done' : 'Edit'}">${icon(ed ? 'check' : 'edit', 15)}</button>
        ${HI ? '' : h`<button type="button" class="ibtn sm" data-act="drop" data-i="${i}" aria-label="Leave out question ${i + 1}" title="Leave this one out">${icon('x', 15)}</button>`}</div>
      ${HI ? h`<div class="imq-en">${EN[i] != null ? h`English ${i + 1}: ${String(EN[i] || '[image]').slice(0, 120)}` : h`<span style="color:var(--warn)">No English question ${i + 1} — this one is left out</span>`}</div>` : ''}
      ${ed ? h`<div class="imq-ed"><textarea class="inp" rows="3" data-act="fq" data-i="${i}" aria-label="Question ${i + 1} text">${q.q}</textarea>
          ${join(q.options, (x, j) => h`<div class="imq-eo"><b>${L[j]}</b><input class="inp" data-act="fo" data-i="${i}" data-j="${j}" value="${x}" aria-label="Option ${L[j]}">${HI ? '' : h`<button type="button" class="chip ${q.answer === j ? 'on' : ''}" data-act="setans" data-i="${i}" data-j="${j}" aria-pressed="${q.answer === j}">Correct</button>`}</div>`)}</div>`
      : h`<div lang="${HI ? 'hi' : 'en'}"><div class="qt">${q.q || h`<span class="faint">${q.gap ? 'Question missing in the file' : 'No question text'}</span>`}</div>${q.img ? h`<img src="${q.img}" alt="Picture in question ${i + 1}">` : ''}</div>
        ${!q.img && wantsPic(q) ? h`<div class="imq-slot">This question mentions a figure, but no picture came with it. Add it later in Check &amp; edit.</div>` : ''}
        <div class="opts" lang="${HI ? 'hi' : 'en'}">${join(q.options, (x, j) => {
          const inner = h`<b>${L[j]}</b><span class="grow">${x || (q.oimg[j] ? '' : h`<span class="faint">empty</span>`)}${q.oimg[j] ? h`<img src="${q.oimg[j]}" alt="Picture in option ${L[j]}">` : ''}</span>`;
          return HI ? h`<div class="op">${inner}</div>` : h`<button type="button" class="op ${q.answer === j ? 'key' : ''}" data-act="setans" data-i="${i}" data-j="${j}" aria-pressed="${q.answer === j}" title="Tap to mark ${L[j]} as the correct answer">${inner}</button>`;
        })}</div>`}`;
  };
  const refreshCard = i => { const e = $q('imq-' + i); if (!e) return; e.className = cardCls(i); AX.set(e, cardInner(i)); };
  const softCard = i => { const e = $q('imq-' + i); if (!e) return; e.className = cardCls(i); const p = e.querySelector('.imq-pills'); if (p) AX.set(p, pills(eff(i), i)); };

  const headHtml = () => {
    const s = stats(), jsn = src === 'json', jm = jsonData && jsonData.meta || {};
    const pct = s.n ? Math.round(s.ans * 100 / s.n) : 0;
    const note = HI ? (s.n ? h`<div class="callout ${s.n === EN.length ? 'ok' : 'warn'}">${icon(s.n === EN.length ? 'checkCircle' : 'alert')}<div class="sm">${s.n === EN.length ? h`<b>${s.n} हिंदी questions — same as the ${EN.length} English questions.</b> Check that each one matches the English one of the same number.` : h`<b>${s.n} हिंदी questions found, but the English paper has ${EN.length}.</b> Question numbers must match: a missing number or a question split in two moves all the next ones.`}</div></div>` : '')
      : jsn ? h`<div class="callout info">${icon('info')}<div class="sm">Old test file${jm.title ? h` “<b>${jm.title}</b>”` : ''}: its name, time and marks are filled in too. <button type="button" class="btn xs ghost" data-act="unjson">Use the pasted text instead</button></div></div>`
      : !s.n ? '' : keyN ? (keyN === base.length ? h`<div class="xs" style="color:var(--ok)">${icon('checkCircle', 13)} Answer key found: ${fmt.plural(keyN, 'answer')}.</div>` : h`<div class="callout warn">${icon('alert')}<div class="sm"><b>The key has ${fmt.plural(keyN, 'answer')}, the paper ${fmt.plural(base.length, 'question')}.</b> Answers are matched by number — check the numbers.</div></div>`)
      : h`<div class="xs mut">No answer key yet. Paste it in the box on the left (like <span class="mono">1. B  2. D  3. A</span>), or tap the right option in each card.</div>`;
    return h`<div class="row"><b class="sm">Preview</b>${s.n ? UI.pill(fmt.plural(s.n, 'question'), 'pri') : ''}<span class="grow"></span>
        ${s.prob ? h`<button type="button" class="btn xs" data-act="nextbad">${icon('alert', 13)} Next problem</button>` : ''}${!HI && s.noans.length && s.noans.length < s.n ? h`<button type="button" class="btn xs ghost" data-act="nextno">First without answer</button>` : ''}</div>
      ${!HI && s.n ? h`<div class="row"><span class="xs b" id="im-ans" style="color:${s.ans === s.n ? 'var(--ok)' : 'var(--tx-2)'}">${s.ans}/${s.n} answered</span><div class="im-bar"><i style="width:${pct}%"></i></div></div>` : ''}
      ${s.prob ? h`<div class="row wrap" style="gap:6px">${join(s.bad.slice(0, 10), i => h`<button type="button" class="chip alert" data-act="jump" data-i="${i}" title="${issues(eff(i), i).join(' · ')}">${i + 1} · ${K.short(issues(eff(i), i)[0])}</button>`)}${s.bad.length > 10 ? h`<span class="xs mut">+${s.bad.length - 10} more</span>` : ''}</div>` : ''}
      ${note}
      ${skipped ? h`<div class="xs" style="color:var(--warn)">${fmt.plural(skipped, 'extra picture')} inside questions left out — add them by hand.</div>` : ''}`;
  };
  const emptyHtml = () => tooLong ? h`<div class="im-empty">The text is very long. Paste one paper at a time.</div>`
    : h`<div class="im-empty">${icon('fileText', 26)}<div style="font-weight:600;color:var(--tx);margin:8px 0 4px">The questions show here as you paste</div>
        Each question starts with its number: <span class="mono">1.</span> <span class="mono">1)</span> <span class="mono">Q1.</span><br>
        Options as <span class="mono">(A) (B) (C) (D)</span>, <span class="mono">A. B. C. D.</span> or <span class="mono">(1) (2) (3) (4)</span>${HI ? raw(', <span class="mono">(अ) (ब) (स) (द)</span>') : ''}<br>
        A line like <i>Physics</i> or <i>Section A</i> starts a subject.${HI ? '' : h`<br>A key after “Answer key” in the same text is found by itself.`}</div>`;
  const footHtml = () => {
    const s = stats();
    const pb = h`<span class="im-c ${s.prob ? 'warn' : 'ok'}"><b>${s.prob}</b> ${s.prob === 1 ? 'problem' : 'problems'}</span>`;
    const sum = HI ? h`<span class="im-c"><b>${s.n}</b> हिंदी</span><i class="im-x"> · </i><span class="im-c"><b>${EN.length}</b> English</span><i class="im-x"> · </i>${pb}`
      : h`<span class="im-c"><b>${s.n}</b> ${s.n === 1 ? 'question' : 'questions'}</span><i class="im-x"> · </i><span class="im-c"><b>${s.ans}</b> with ${s.ans === 1 ? 'answer' : 'answers'}</span><i class="im-x"> · </i>${pb}`;
    const lab = HI ? 'Add Hindi to ' + fmt.plural(Math.min(s.n, EN.length), 'question') : (mode === 'replace' && o.existing ? 'Replace with ' : 'Add ') + fmt.plural(s.n, 'question');
    return h`<div class="im-foot"><div class="im-sum" id="im-sum" role="status">${sum}</div><span class="sp"></span>
      ${o.existing ? h`<div class="seg" id="im-mode" title="${HI ? fmt.plural(o.existing, 'question') + ' already have Hindi' : 'This test already has ' + fmt.plural(o.existing, 'question')}"><button type="button" class="${mode === 'append' ? 'on' : ''}" data-act="mode" data-v="append">${HI ? 'Fill only the empty ones' : 'Add after them'}</button><button type="button" class="${mode === 'replace' ? 'on' : ''}" data-act="mode" data-v="replace">${HI ? 'Replace all Hindi' : 'Replace them'}</button></div>` : ''}
      <button type="button" class="btn ghost" data-close>Cancel</button><button type="button" class="btn pri" data-act="add" ${s.n && !busy ? '' : raw('disabled')}>${icon('check', 16)} ${lab}</button></div>`;
  };

  const m = UI.modal({
    title: HI ? 'हिंदी paper' : 'Add questions', sub: HI ? 'Paste the Hindi paper. Each question is matched to the English one of the same number.' : 'Paste the paper — the questions appear on the right as you type. Nothing leaves this device.', size: 'xwide', sticky: true,
    body: bodyHtml(), foot: h`<span class="sp"></span>`,
    onClose() { ocrLang = null; if (!done) { done = true; res(null); } },
    onOpen(el, close, api) {
      const $ = s => el.querySelector(s);
      const status = (text, pct, tone) => {
        const s = $('#im-st'); if (!s) return;
        s.className = 'im-st ' + (tone || ''); s.classList.toggle('hide', !text);
        AX.set(s, h`<div class="row gap6">${tone === 'bad' ? icon('alert', 16) : tone === 'ok' ? icon('checkCircle', 16) : h`<span class="spin" style="color:var(--pri)"></span>`}<span class="sm grow">${text}</span></div>${pct != null && !tone ? h`<div class="progress"><i style="width:${pct}%"></i></div>` : ''}`);
      };
      const foot = () => api.foot(footHtml());
      const renderHead = () => { const e = $('#im-ph'); if (e) AX.set(e, headHtml()); const t = $('#im-tabn'); if (t) t.textContent = stats().n; foot(); };
      const renderAll = () => {
        const l = $('#im-list'); if (!l) return;
        AX.set(l, base.length ? join(base.map((_, i) => i), i => h`<div class="imq ${isDrop(i) ? 'drop' : issues(eff(i), i).length ? 'bad' : ''}" id="imq-${i}">${cardInner(i)}</div>`) : emptyHtml());
        renderHead();
      };
      const setTab = v => { const w = $('#im-wrap'); if (!w) return; w.dataset.tab = v; el.querySelectorAll('#im-tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); };
      const rebuild = () => { reparse(); renderAll(); };
      const rebuildSoon = AX.u.debounce(rebuild, 280);
      const onText = () => {
        S.raw = $('#im-raw').value; const k = $('#im-key'); S.key = k ? k.value : S.key;
        if (src === 'json') { src = 'text'; jsonData = null; }
        rebuildSoon();
      };
      const flash = i => {
        const c = $q('imq-' + i); if (!c) return; setTab('prev');
        c.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1400);
      };
      const step = (list, dir = 1) => { if (!list.length) return; const nx = list.find(i => i > pcur); pcur = nx != null ? nx : list[0]; flash(pcur); };
      const menu = on => { const mn = $('#im-menu'); mn.classList.toggle('hide', on === false || (on === undefined && !mn.classList.contains('hide'))); $('#im-more').setAttribute('aria-expanded', String(!mn.classList.contains('hide'))); };

      /* ----- reading a file ----- */
      const takeText = (text, fileName) => {
        S.raw = text; S.fileName = fileName || ''; src = 'text'; jsonData = null; editing = -1;
        Object.keys(ov).forEach(k => delete ov[k]); drops.clear();
        $('#im-raw').value = text; rebuild();
      };
      const readPaper = async f => {
        if (busy) return;
        if (/\.json$/i.test(f.name) || f.type === 'application/json') return readJson(f);
        busy = true; foot(); hasPdfText = false; $('#im-ocr').classList.add('hide');
        status('Reading ' + f.name + '…', 0);
        try {
          const r = await readAny(f, false, (t, p) => status(t, p));
          if (!el.isConnected) return;
          S.images = r.images || [];
          takeText(r.text, f.name);
          hasPdfText = !!(r.pdf && !r.scanned); $('#im-ocr').classList.toggle('hide', !hasPdfText);
          const n = base.length;
          status(r.text.trim() ? 'Done. ' + fmt.plural(n, 'question') + ' found. ' + (r.ocr || r.scanned ? 'OCR can make mistakes, so please check the text. ' : 'Please check the questions. ') + (S.images.length ? S.images.length + ' picture(s) found — they go into their questions and options.' : '') : 'No text was found in this file. If it is a scan, try a clearer photo or paste the text.', null, r.text.trim() ? 'ok' : 'bad');
          if (r.text.trim() && UI.isPhone()) setTab('prev');
        } catch (err) { status('Could not read this file: ' + err.message, null, 'bad'); }
        finally { busy = false; foot(); }
      };
      const readJson = async f => {
        try {
          const j = JSON.parse(await f.text()); const qs = Array.isArray(j) ? j : j.questions;
          if (!Array.isArray(qs) || !qs.length) throw new Error('no questions');
          jsonData = { questions: qs.map(K.normQ), meta: Array.isArray(j) ? {} : { title: j.title || '', duration: j.duration, correct: j.correct, wrong: j.wrong, lockBack: j.lockBack } };
          src = 'json'; base = jsonData.questions; keyN = 0; dups = new Set(); skipped = 0; editing = -1;
          Object.keys(ov).forEach(k => delete ov[k]); drops.clear(); status('');
          renderAll(); if (UI.isPhone()) setTab('prev');
        } catch (e) { UI.toast('Could not read this file', { tone: 'bad' }); }
      };

      /* ----- putting the questions together ----- */
      const finish = async () => {
        const s = stats(), cache = new Map(), out = [];
        const comp = async v => { if (!v) return null; if (!cache.has(v)) cache.set(v, await compressDataUrl(v, 900, 0.8)); return cache.get(v); };
        const pics = src === 'text' && S.images.length;
        if (pics) status('Preparing the pictures…', 5);
        for (let n = 0; n < s.idx.length; n++) {
          const i = s.idx[n], q = K.normQ(eff(i));
          if (pics && base[i]._c) { q.img = await comp(q.img); q.oimg = await Promise.all(q.oimg.map(comp)); q.eimg = await comp(q.eimg); if (n % 10 === 0) status('Preparing the pictures…', Math.round(n * 100 / s.idx.length)); }
          out.push(q);
        }
        if (pics) status('');
        return out;
      };

      /* ----- wiring ----- */
      $('#im-raw').addEventListener('input', onText);
      if ($('#im-key')) $('#im-key').addEventListener('input', onText);
      $('#im-lang').addEventListener('change', e => { if (HI) { S.lang = ocrLang = e.target.value; AX.ls.set('cx_ocr_lang_hi', S.lang); } else { IM.lang = e.target.value; AX.ls.set('cx_ocr_lang', IM.lang); } });
      const dz = $('.im-p-in');
      dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('over'));
      dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) readPaper(f); });
      el.addEventListener('click', e => { if (!e.target.closest('.im-more')) menu(false); });
      AX.act(el, {
        tab(b) { setTab(b.dataset.v); },
        more() { menu(); },
        async pick(b) { menu(false); const f = await AX.u.pickFile(ACC[b.dataset.k] || ACC.any); if (f) readPaper(f); },
        async clip() {
          const t = $('#im-raw'); t.focus();
          try { const v = navigator.clipboard && navigator.clipboard.readText ? await navigator.clipboard.readText() : ''; if (v && v.trim()) { t.value = v; src = 'text'; onText(); rebuild(); if (UI.isPhone()) setTab('prev'); UI.toast('Pasted from the clipboard'); } else UI.toast('The clipboard is empty — paste with Ctrl + V or a long press', { tone: 'warn' }); }
          catch (e) { UI.toast('Paste with Ctrl + V or a long press in the box', { tone: 'warn' }); }
        },
        async keyfile() {
          menu(false);
          const f = await AX.u.pickFile(ACC.any); if (!f) return;
          status('Reading the key…', 0);
          try { const r = await readAny(f, true, (t, p) => status(t, p)); const v = r.text.replace(/⟦IMG:\d+⟧/g, ''); $('#im-key').value = v; S.key = v; const n = P.parseKey(v).count; status(n ? `Done. Found ${n} answers in the key.` : 'No answers found. If this is a scan, try again with OCR or paste the key text.', null, n ? 'ok' : 'bad'); }
          catch (err) { status('Could not read this file: ' + err.message, null, 'bad'); }
          rebuild();
        },
        async ocr() {
          menu(false);
          if (!IM.pdfBuf || busy) return; busy = true; foot();
          try { status('Starting OCR…', 0); const pdf = await pdfOpen(IM.pdfBuf); const t = await pdfOcr(pdf, (x, p) => status(x, p)); takeText(t, S.fileName); status('OCR finished. OCR can make mistakes, so please check the questions.', null, 'ok'); }
          catch (err) { status('OCR failed: ' + err.message, null, 'bad'); }
          finally { busy = false; foot(); }
        },
        async expand(b) {
          const f = b.dataset.f, ta = $(f === 'raw' ? '#im-raw' : '#im-key');
          const v = await AX.textEditor({ title: f === 'raw' ? 'Question paper text' : 'Answer key', kind: f, keyText: S.key,
            hint: f === 'raw' ? 'Fix or paste the paper here. Each question starts with its number (1. or Q1.), options as (1)…(4) or (A)…(D).' : 'One answer per number, e.g. 1. B  2. D  3. A  — or 1-2, 2-4 …', value: ta.value });
          if (v != null) { ta.value = v; onText(); rebuild(); }
        },
        async clear() {
          if (($('#im-raw').value || S.images.length || src === 'json') && !(await UI.confirm({ title: 'Clear the text?', yes: 'Clear', tone: 'danger' }))) return;
          $('#im-raw').value = ''; if ($('#im-key')) $('#im-key').value = ''; S.raw = ''; S.key = ''; S.images = []; S.fileName = ''; src = 'text'; jsonData = null; editing = -1;
          Object.keys(ov).forEach(k => delete ov[k]); drops.clear(); status(''); rebuild(); setTab('paste');
        },
        unjson() { src = 'text'; jsonData = null; rebuild(); },
        jump(b) { pcur = +b.dataset.i; flash(pcur); },
        nextbad() { step(stats().bad); },
        nextno() { step(stats().noans); },
        setans(b) { const i = +b.dataset.i, j = +b.dataset.j, cur = eff(i).answer; setOv(i, 'a', base[i].answer, cur === j ? null : j); refreshCard(i); renderHead(); },
        edit(b) { const p = editing, i = +b.dataset.i; editing = i; if (p >= 0 && p !== i) refreshCard(p); refreshCard(i); const t = $('#imq-' + i + ' textarea'); if (t) t.focus(); },
        edok(b) { const i = +b.dataset.i; editing = -1; refreshCard(i); },
        drop(b) { const i = +b.dataset.i; if (editing === i) editing = -1; drops.add(dkey(i)); refreshCard(i); renderHead(); },
        undrop(b) { const i = +b.dataset.i; drops.delete(dkey(i)); refreshCard(i); renderHead(); },
        mode(b) { mode = b.dataset.v; foot(); },
        async add(b) {
          if (busy) return;
          await UI.busy(b, async () => {
            busy = true;
            try {
              const questions = await finish();
              done = true;
              res({ questions, mode: o.existing ? mode : 'append', meta: src === 'json' ? (jsonData.meta || {}) : { title: S.fileName ? S.fileName.replace(/\.[a-z0-9]+$/i, '') : '' }, json: src === 'json' });
              if (src !== 'json') { S.raw = ''; S.key = ''; S.images = []; S.fileName = ''; }
              close(true);
            } finally { busy = false; }
          });
        }
      });
      AX.act(el, {
        fq(t) { const i = +t.dataset.i; setOv(i, 'q', base[i].q, t.value); softCard(i); renderHead(); },
        fo(t) { const i = +t.dataset.i, j = +t.dataset.j; setOv(i, 'o' + j, base[i].options[j], t.value); softCard(i); renderHead(); }
      }, 'input');
      reparse(); renderAll();
      if (o.source && o.source !== 'paste') setTimeout(() => { const f = AX.u.pickFile(ACC[o.source] || ACC.any); f.then(x => { if (x && el.isConnected) readPaper(x); }); }, 0);
      else setTimeout(() => { if (!UI.isPhone()) $('#im-raw').focus(); }, 80);
    }
  });
  return m;
});
})();
