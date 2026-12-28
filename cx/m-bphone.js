/* =====================================================================
   Making a test on a phone, light theme: Basics · Paper · Check · Publish.
   Only the look and the paste boxes are here. The test itself, drafts and publishing stay in m-builder.js (AX.bwx);
   its six steps are the same: Paper holds 2 questions, 3 answer key and 4 solutions, and B.step says which box is open.
   Computers and the dark theme keep the pages of m-builder.js.
   ===================================================================== */
(function () {
'use strict';
const X = AX.bwx; if (!X) return;
const { h, raw, icon, join, ui: UI, fmt } = AX;
const L = 'ABCD', HI_L = ['अ', 'ब', 'स', 'द'];
const TABS = [{ t: 'Basics', s: [1] }, { t: 'Paper', s: [2, 3, 4] }, { t: 'Check', s: [5] }, { t: 'Publish', s: [6] }];
const tabOf = n => TABS.findIndex(x => x.s.includes(n));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const buzz = n => { try { navigator.vibrate && navigator.vibrate(n || 6); } catch (e) {} };
// what is pasted but not added yet; belongs to the open test only
let T = null, was = null, wave = -1;
const st8 = () => { if (!T || T.k !== X.B) T = { k: X.B, lang: 'en', txt: {}, again: {}, pg: 0 }; return T; };
const slot = () => ({ 2: 'q', 3: 'key', 4: 'sol' })[X.B.step] || 'q';
const tk = k => st8().lang + k;

AX.css('bphone', `
.ws.nt{--n1:255,205,178;--n2:211,205,255;--g1:#D9D6FB;--g2:#FBDDD8;background:var(--canvas);background-image:none;isolation:isolate}
.ws.nt[data-tab="1"]{--n1:186,218,255;--n2:226,210,255;--g1:#CFE4FB;--g2:#DDD6FB}
.ws.nt[data-tab="2"]{--n1:255,222,170;--n2:255,206,206;--g1:#FBE8C6;--g2:#FBDAD2}
.ws.nt[data-tab="3"]{--n1:190,240,212;--n2:198,222,255;--g1:#CBF1DC;--g2:#D3E2FB}
.nt-glow{position:absolute;inset:0;z-index:-1;pointer-events:none;overflow:hidden}
.nt-glow i{position:absolute;inset:0;opacity:0;transition:opacity .7s ease}
.nt-glow i.on{opacity:1}
.nt-glow::after{content:"";position:absolute;inset:0;background:radial-gradient(80% 26% at 10% 100%,rgba(196,238,214,.5),transparent 72%),radial-gradient(70% 26% at 100% 92%,rgba(255,214,226,.45),transparent 72%)}
.nt-glow i:nth-child(1){background:radial-gradient(70% 34% at 0% 0%,rgba(255,205,178,.75),transparent 72%),radial-gradient(70% 40% at 100% 12%,rgba(208,202,255,.8),transparent 72%)}
.nt-glow i:nth-child(2){background:radial-gradient(70% 34% at 0% 0%,rgba(178,214,255,.8),transparent 72%),radial-gradient(70% 40% at 100% 12%,rgba(226,206,255,.75),transparent 72%)}
.nt-glow i:nth-child(3){background:radial-gradient(70% 34% at 0% 0%,rgba(255,222,166,.75),transparent 72%),radial-gradient(70% 40% at 100% 12%,rgba(255,204,204,.72),transparent 72%)}
.nt-glow i:nth-child(4){background:radial-gradient(70% 34% at 0% 0%,rgba(180,238,206,.85),transparent 72%),radial-gradient(70% 40% at 100% 12%,rgba(194,218,255,.8),transparent 72%)}
.ws.nt .ws-top{margin:0;padding:10px 14px 6px;border:0;border-radius:0;background:none;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;gap:12px}
.ws.nt .ws-top .ibtn[data-act=close]{width:42px;height:42px;background:var(--mglass);border:1px solid var(--mglass-brd);box-shadow:0 4px 14px -8px rgba(20,20,40,.35)}
.ws.nt .ws-top .bw-tt{font-size:16px}
.ws.nt .ws-rail{display:block;padding:6px 14px 10px;background:none;border:0;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;overflow:visible}
.nt-tabs{position:relative;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:4px;border-radius:999px;background:var(--mglass);border:1px solid var(--mglass-brd);box-shadow:0 8px 24px -18px rgba(20,20,40,.4)}
.nt-tabs>i{position:absolute;top:4px;bottom:4px;left:4px;width:calc((100% - 8px)/4);border-radius:999px;background:var(--ink);box-shadow:0 8px 16px -8px rgba(0,0,0,.5);transition:transform .5s cubic-bezier(.3,1.3,.5,1)}
.nt-tab{position:relative;height:42px;border:0;background:none;border-radius:999px;font-size:13.5px;font-weight:600;color:var(--mut);display:flex;align-items:center;justify-content:center;gap:5px;padding:0;transition:color .3s ease}
.nt-tab.on{color:var(--on-ink)}
.nt-tab b{width:7px;height:7px;border-radius:50%;background:transparent;flex:none;display:none}
.nt-tab.ok b,.nt-tab.bad b{display:block}
.nt-tab.ok b{background:#2FA566}.nt-tab.bad b{background:#D98E04}
.ws.nt .ws-main{padding:6px 14px 0;overflow-x:hidden}
.ws.nt .ws-inner{display:flex;flex-direction:column;min-height:100%;padding:0;margin:0;max-width:none}
.nt-pg{flex:1;display:flex;flex-direction:column;gap:14px;padding-bottom:20px;min-width:0;border:0;margin:0;padding-inline:0;padding-top:0}
.nt-pg.fwd{animation:ntF .42s cubic-bezier(.22,1,.36,1)}
.nt-pg.back{animation:ntB .42s cubic-bezier(.22,1,.36,1)}
@keyframes ntF{from{transform:translateX(44px);opacity:0}}
@keyframes ntB{from{transform:translateX(-44px);opacity:0}}
/* the admit card: the test as one object, from its name to the stamp */
.nt-tk{position:relative;border-radius:26px;background:linear-gradient(125deg,var(--g1),#F3E9FA 52%,var(--g2));box-shadow:0 20px 40px -28px rgba(50,40,110,.55);-webkit-mask:radial-gradient(circle 11px at 0 calc(100% - 78px),transparent 10.5px,#000 11px) left/51% 100% no-repeat,radial-gradient(circle 11px at 100% calc(100% - 78px),transparent 10.5px,#000 11px) right/51% 100% no-repeat;mask:radial-gradient(circle 11px at 0 calc(100% - 78px),transparent 10.5px,#000 11px) left/51% 100% no-repeat,radial-gradient(circle 11px at 100% calc(100% - 78px),transparent 10.5px,#000 11px) right/51% 100% no-repeat}
.nt-tk-a{padding:20px 22px 22px;min-height:96px}
.nt-tk textarea,.nt-tk h2{display:block;width:100%;margin:0;padding:0;border:0;background:none;outline:0;resize:none;overflow:hidden;font-family:var(--font-display);font-size:27px;line-height:1.18;font-weight:600;letter-spacing:-.02em;color:var(--tx);overflow-wrap:anywhere}
.nt-tk textarea::placeholder{color:rgba(40,36,80,.42)}
.nt-tk textarea{caret-color:var(--pri)}
.nt-tk-s{margin-top:8px;font-size:13.5px;font-weight:500;color:rgba(30,28,60,.72);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nt-tk-b{height:78px;display:grid;grid-template-columns:repeat(3,1fr);align-items:center;padding:0 22px;background:linear-gradient(90deg,rgba(40,36,80,.3) 50%,transparent 0) 16px 0/9px 1.5px repeat-x;background-clip:content-box;background-origin:content-box}
.nt-tk-b span{font-size:12px;font-weight:500;color:rgba(30,28,60,.68);line-height:1.25}
.nt-tk-b b{display:block;font-family:var(--font-display);font-size:21px;font-weight:600;letter-spacing:-.015em;color:var(--tx);font-variant-numeric:tabular-nums}
/* lists of settings */
.nt-c{border-radius:22px;background:var(--mglass);border:1px solid var(--mglass-brd);box-shadow:0 1px 0 rgba(255,255,255,.7) inset,0 12px 30px -24px rgba(30,30,60,.35);overflow:hidden}
.nt-r{position:relative;display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 16px;font-size:15px;font-weight:550;width:100%;text-align:left;border:0;background:none}
.nt-r+.nt-r,.nt-r+.nt-x,.nt-x+.nt-r{border-top:1px solid rgba(20,20,40,.07)}
.nt-r>span:first-child{flex:none}
.nt-r .v{margin-left:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mut);font-weight:500}
.nt-r>.ax-ic{color:var(--faint);width:16px;height:16px}
.nt-r select{position:absolute;inset:0;width:100%;height:100%;opacity:0;font-size:16px}
.nt-r:focus-within{background:rgba(255,255,255,.6)}
.nt-r .t{flex:1;min-width:0;border:0;background:none;outline:0;text-align:right;font-size:16px;font-weight:500;padding:0;height:40px}
.nt-r small{display:block;font-size:12.5px;font-weight:450;color:var(--mut);line-height:1.35;margin-top:1px}
.nt-r label.sw,.nt-c label.sw{display:flex;width:100%;align-items:center;gap:12px;background:none;padding:0;border-radius:0}
.ws.nt .nt-c label.sw{padding:0;background:none}
.nt-c label.sw>span{order:1;flex:1;min-width:0;display:block}
.nt-c label.sw>i{order:2;width:46px;height:28px;border-radius:999px}
.nt-c label.sw>i::after{top:3px;left:3px;width:22px;height:22px;transition:transform .35s var(--spring)}
.nt-c label.sw input:checked+i::after{transform:translateX(18px)}
.nt-x{padding:12px 16px 14px}
.nt-lh{display:flex;align-items:center;font-size:15px;font-weight:550}
.nt-lh .v{margin-left:auto}
.nt-chips{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px;margin-top:10px}
.nt-chips button{height:38px;border-radius:12px;border:0;background:rgba(20,20,40,.055);font-size:13.5px;font-weight:600;color:var(--tx-2);padding:0;transition:background .25s,color .25s,transform .15s}
.nt-chips button.on{background:var(--ink);color:var(--on-ink)}
.nt-chips button:active,.nt-st button:active{transform:scale(.93)}
.nt-st{display:flex;align-items:center;gap:2px;margin-left:auto;background:rgba(20,20,40,.055);border-radius:14px;padding:3px}
.nt-st button{width:38px;height:36px;border:0;border-radius:11px;background:var(--solid);box-shadow:0 1px 3px rgba(20,20,40,.12);display:grid;place-items:center;transition:transform .15s}
.nt-st button .ax-ic{width:16px;height:16px}
.nt-st input{width:58px;height:36px;border:0;background:none;outline:0;text-align:center;font-size:16px;font-weight:650;padding:0;font-variant-numeric:tabular-nums;-moz-appearance:textfield;appearance:textfield}
.nt-st input::-webkit-inner-spin-button{display:none}
.nt-pop{animation:ntPop .32s var(--spring)}
@keyframes ntPop{from{transform:scale(.8)}}
.nt-fold{display:grid;grid-template-rows:0fr;transition:grid-template-rows .4s cubic-bezier(.22,1,.36,1)}
.nt-fold>div{min-height:0;overflow:hidden;visibility:hidden;transition:visibility .4s}
.nt-c.open>.nt-fold,.nt-sl.open>.nt-fold{grid-template-rows:1fr}
.nt-c.open>.nt-fold>div,.nt-sl.open>.nt-fold>div{visibility:visible}
.nt-ch{transition:transform .4s cubic-bezier(.22,1,.36,1)}
.nt-c.open>.nt-r .nt-ch{transform:rotate(180deg)}
/* paper */
.nt-lang{position:relative;display:grid;grid-template-columns:1fr 1fr;padding:4px;border-radius:16px;background:rgba(20,20,40,.06)}
.nt-lang>i{position:absolute;top:4px;bottom:4px;left:4px;width:calc(50% - 4px);border-radius:12px;background:var(--solid);box-shadow:0 3px 10px -4px rgba(20,20,40,.3);transition:transform .45s cubic-bezier(.3,1.25,.5,1)}
.nt-lang.hi>i{transform:translateX(100%)}
.nt-lang button{position:relative;height:40px;border:0;background:none;font-size:14.5px;font-weight:600;color:var(--mut);padding:0}
.nt-lang button.on{color:var(--tx)}
.nt-lang small{font-size:12.5px;font-weight:500;color:var(--mut);margin-left:5px}
.nt-sl{position:relative;border-radius:22px;background:rgba(255,255,255,.42);border:1px solid var(--mglass-brd);transition:background .35s,box-shadow .35s}
.nt-sl.open{background:var(--mglass);box-shadow:0 22px 44px -32px rgba(40,40,90,.6)}
.nt-sh{display:flex;align-items:center;gap:12px;width:100%;min-height:62px;padding:8px 16px 8px 12px;border:0;background:none;text-align:left}
.nt-si{width:40px;height:40px;border-radius:13px;display:grid;place-items:center;flex:none;background:var(--b);color:var(--i);transition:background .3s,color .3s}
.nt-sl.t-q{--b:var(--p-blue);--i:var(--p-blue-i)}.nt-sl.t-key{--b:var(--p-pink);--i:var(--p-pink-i)}.nt-sl.t-sol{--b:var(--p-yel);--i:var(--p-yel-i)}
.nt-sl.full .nt-si{background:#1F8A52;color:#fff}
.nt-sh b{display:block;font-size:15.5px;font-weight:650}
.nt-sh small{display:block;font-size:13px;color:var(--mut);line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nt-sh .nt-ch{margin-left:auto;color:var(--faint)}
.nt-sl.open .nt-ch{transform:rotate(180deg)}
.nt-sb{padding:2px 14px 14px}
.nt-pa{position:relative;border-radius:18px;background:var(--solid);border:1.5px dashed rgba(60,60,110,.24);transition:border-color .3s}
.nt-pa:focus-within{border-color:var(--ink);border-style:solid}
.nt-pa textarea{display:block;width:100%;height:168px;border:0;background:none;outline:0;resize:none;padding:14px 16px;font-size:16px;line-height:1.5;color:var(--tx)}
.nt-pa.sm textarea{height:116px}
.nt-pa textarea::placeholder{color:var(--faint)}
.nt-pa.has{border-style:solid;border-color:rgba(60,60,110,.16)}
.nt-pa.has textarea{height:112px;font-size:14px}
.nt-pb{display:flex;gap:8px;padding:0 10px 10px}
.nt-go{display:flex;align-items:center;justify-content:center;gap:8px;flex:1;min-width:0;height:48px;border:0;border-radius:14px;background:var(--ink);color:var(--on-ink);font-size:15px;font-weight:600;padding:0 14px;transition:transform .15s,opacity .2s}
.nt-go:active,.nt-qt:active{transform:scale(.97)}
.nt-go[disabled]{opacity:.35}
.nt-qt{height:48px;flex:none;border:0;border-radius:14px;background:rgba(20,20,40,.06);font-size:14px;font-weight:600;color:var(--tx-2);padding:0 15px;display:flex;align-items:center;justify-content:center;gap:6px;transition:transform .15s}
.nt-found{margin-top:12px;animation:ntUp .4s cubic-bezier(.22,1,.36,1)}
@keyframes ntUp{from{transform:translateY(12px);opacity:0}}
.nt-fn{display:flex;align-items:baseline;gap:8px;padding:0 4px 10px}
.nt-fn b{font-family:var(--font-display);font-size:30px;line-height:1;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.nt-fn span{font-size:14px;color:var(--tx-2);line-height:1.4}
.nt-note{font-size:13px;line-height:1.45;color:var(--mut);padding:0 4px 10px}
.nt-note.warn{color:var(--warn)}
.nt-2{display:flex;gap:8px}
/* the answer sheet */
.nt-omr{border-radius:22px;background:#FFFDFC;border:1px solid #F3D9D3;box-shadow:0 22px 44px -34px rgba(120,50,40,.6);padding:14px 12px 12px}
.nt-oh{display:flex;align-items:center;gap:10px;padding:0 4px 10px;font-size:15.5px;font-weight:650}
.nt-oh span{margin-left:auto;font-size:13px;font-weight:550;color:#A2493B;font-variant-numeric:tabular-nums}
.nt-og{display:grid;grid-auto-flow:column;grid-template-columns:1fr 1fr;column-gap:14px}
.nt-om{display:flex;align-items:center;gap:0;height:38px;border-radius:9px}
.nt-om:nth-child(odd){background:#FCEFEC}
.nt-om>span{width:32px;text-align:center;font-size:12.5px;font-weight:650;color:#8E4A3E;font-variant-numeric:tabular-nums;flex:none}
.nt-om>button{flex:1;height:38px;border:0;background:none;padding:0;display:grid;place-items:center}
.nt-om>button i{width:25px;height:25px;border-radius:50%;border:1.4px solid #E3A598;color:#B5695B;font-style:normal;font-size:11px;font-weight:600;display:grid;place-items:center;position:relative;overflow:hidden;transition:color .2s,border-color .2s}
.nt-om>button i::before{content:"";position:absolute;inset:-1px;border-radius:50%;background:#1B1B26;transform:scale(0);transition:transform .28s cubic-bezier(.3,1.4,.5,1)}
.nt-om>button.on i{border-color:#1B1B26;color:#fff}
.nt-om>button.on i::before{transform:scale(1)}
.nt-om>button i em{position:relative;font-style:normal}
.nt-om.df{box-shadow:inset 0 0 0 1.5px #D98E04}
.nt-omr.wave .nt-om>button.on i::before{animation:ntInk .34s cubic-bezier(.3,1.5,.5,1) both;animation-delay:var(--d)}
@keyframes ntInk{from{transform:scale(0)}}
.nt-omr.ghost{opacity:.55;-webkit-mask:linear-gradient(#000 20%,transparent 95%);mask:linear-gradient(#000 20%,transparent 95%);pointer-events:none}
.nt-op{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:12px -12px 0;padding:0 12px}
.nt-op::-webkit-scrollbar,.nt-fl::-webkit-scrollbar{display:none}
.nt-op button{flex:none;height:34px;padding:0 13px;border-radius:999px;border:0;background:#FCEFEC;color:#8E4A3E;font-size:12.5px;font-weight:650}
.nt-op button.on{background:#1B1B26;color:#fff}
/* check */
.nt-tb{display:flex;gap:8px}
.nt-fi{position:relative;flex:1;min-width:0}
.nt-fi>.ax-ic{position:absolute;left:15px;top:14px;color:var(--mut)}
.nt-fi input{width:100%;height:46px;border-radius:999px;border:1px solid var(--mglass-brd);background:var(--mglass);padding:0 16px 0 42px;font-size:16px;outline:0}
.nt-fi input:focus{border-color:var(--ink)}
.nt-ib{width:46px;height:46px;flex:none;border-radius:50%;border:1px solid var(--mglass-brd);background:var(--mglass);display:grid;place-items:center}
.nt-ib.ink{background:var(--ink);color:var(--on-ink);border-color:var(--ink)}
.nt-fl{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;margin:0 -14px;padding:0 14px}
.nt-fl button{flex:none;height:36px;padding:0 14px;border-radius:999px;border:0;background:rgba(255,255,255,.6);font-size:13.5px;font-weight:600;color:var(--tx-2)}
.nt-fl button em{font-style:normal;color:var(--mut);margin-left:5px;font-weight:500}
.nt-fl button.on{background:var(--ink);color:var(--on-ink)}.nt-fl button.on em{color:inherit;opacity:.7}
.nt-fl button.al{background:var(--p-yel);color:var(--p-yel-i)}.nt-fl button.al em{color:inherit}
.nt-fl button.al.on{background:var(--p-yel-i);color:#fff}
.ws.nt .bq-list{margin-top:0;gap:14px}
.ws.nt #bq-list>.bq-pg:first-child{display:none}
.ws.nt .qcard{padding:16px;border-radius:22px;background:var(--mglass);border:1px solid var(--mglass-brd);box-shadow:0 14px 34px -28px rgba(30,30,60,.5);display:block}
.ws.nt .qcard.sel{box-shadow:0 0 0 2px var(--ink)}
.ws.nt .qcard.flash{box-shadow:0 0 0 3px var(--pri)}
.ws.nt .qcard .qn{position:absolute;left:16px;top:17px;width:auto;height:30px;min-width:30px;background:none;color:var(--tx);font-family:var(--font-display);font-size:21px;font-weight:600;display:flex;align-items:center;justify-content:flex-start}
.ws.nt .qcard .qck{position:absolute;right:62px;top:18px;margin:0;z-index:1;width:24px;height:24px}
.ws.nt .qcard .bq-meta{padding-left:44px;min-height:32px;margin-bottom:8px}
.ws.nt .qcard .qt{font-size:15.5px;line-height:1.5;font-weight:500}
.ws.nt .qcard .opts{margin-top:12px;display:grid;grid-template-columns:1fr;gap:2px}
.ws.nt .qcard .opts:not(:has(img)):not(.lng){grid-template-columns:1fr 1fr}
.ws.nt .qcard button.op{display:flex;align-items:center;gap:10px;min-height:42px;padding:5px 8px 5px 5px;border:0;border-radius:14px;background:none;font-size:14.5px;line-height:1.35}
.ws.nt .qcard button.op>b{width:28px;height:28px;flex:none;border-radius:50%;border:1.5px solid rgba(20,20,40,.2);display:grid;place-items:center;font-size:12px;font-weight:650;color:var(--mut);background:none;padding:0;margin:0;transition:background .25s,color .25s}
.ws.nt .qcard button.op.key{background:var(--p-grn);color:#0F4F2F;font-weight:600}
.ws.nt .qcard button.op.key>b{background:#1F8A52;border-color:#1F8A52;color:#fff}
.ws.nt .qcard button.op>.ax-ic{display:none}
.ws.nt .qcard .qx{border:0;border-radius:14px;background:rgba(20,20,40,.045);color:var(--tx-2);max-height:92px;overflow:hidden;-webkit-mask:linear-gradient(#000 60%,transparent);mask:linear-gradient(#000 60%,transparent)}
.ws.nt .qcard .qx b{color:var(--tx);font-size:12.5px;letter-spacing:0;text-transform:none}
.ws.nt .bq-bulk{bottom:92px}
.ws.nt #bq-list .card{background:none;border:0;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none}
/* publish */
.nt-way{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.nt-way button{text-align:left;border:1.5px solid var(--mglass-brd);border-radius:22px;background:rgba(255,255,255,.42);padding:14px;display:block;transition:background .3s,border-color .3s,transform .15s}
.nt-way button:active{transform:scale(.97)}
.nt-way .ax-ic{width:22px;height:22px;color:var(--mut)}
.nt-way b{display:block;font-size:15.5px;font-weight:650;margin-top:10px}
.nt-way small{display:block;font-size:12.5px;line-height:1.4;color:var(--mut);margin-top:2px}
.nt-way button.on{background:var(--solid);border-color:var(--ink)}
.nt-way button.on .ax-ic{color:var(--tx)}
.ws.nt .nt-dt .fld{display:flex;flex-direction:row;flex-wrap:nowrap;align-items:center;gap:12px;min-height:56px;padding:6px 16px;margin:0;position:relative}
.ws.nt .nt-dt .fld+.fld{border-top:1px solid rgba(20,20,40,.07)}
.ws.nt .nt-dt .fld>label{margin:0;font-size:15px;font-weight:550;color:var(--tx);flex:none;display:block}
.ws.nt .nt-dt .fld>.hint{display:none}
.ws.nt .nt-dt .fld>:not(label):not(input){margin-left:auto;min-width:0}
.ws.nt .nt-dt .dtf{border:0;background:none;box-shadow:none;height:44px;padding:0;gap:4px;width:auto;max-width:100%;margin-left:auto;font-size:15px;font-weight:500;-webkit-backdrop-filter:none;backdrop-filter:none}
.ws.nt .nt-dt .dtf>.ax-ic{display:none}
.ws.nt .nt-dt .dtf .v{text-align:right}
.nt-iss{display:flex;align-items:center;gap:12px;padding:12px 16px;width:100%;border:0;background:none;text-align:left;min-height:56px}
.nt-iss+.nt-iss{border-top:1px solid rgba(20,20,40,.07)}
.nt-iss i{width:9px;height:9px;border-radius:50%;background:#D98E04;flex:none}.nt-iss.bad i{background:var(--bad)}
.nt-iss b{display:block;font-size:15px;font-weight:600}.nt-iss small{display:block;font-size:13px;color:var(--mut);line-height:1.4}
.nt-iss .ax-ic{margin-left:auto;color:var(--faint);width:16px;height:16px}
.nt-all{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:22px;background:var(--p-grn);color:#0F4F2F;font-size:15px;font-weight:600}
.nt-all .ax-ic{width:22px;height:22px}
.nt-tl{padding:4px 16px 16px}
.nt-tl div{position:relative;padding:0 0 16px 24px;font-size:14px;line-height:1.45;color:var(--tx-2)}
.nt-tl div:last-child{padding-bottom:0}
.nt-tl div::before{content:"";position:absolute;left:1px;top:5px;width:11px;height:11px;border-radius:50%;border:2px solid #B9B9C4;background:var(--solid);z-index:1}
.nt-tl div.on::before{background:#1F8A52;border-color:#1F8A52}
.nt-tl div:not(:last-child)::after{content:"";position:absolute;left:6px;top:12px;bottom:-6px;width:2px;background:rgba(20,20,40,.1)}
.nt-tl b{display:block;color:var(--tx);font-weight:650}
.nt-tl small{display:block;font-size:13px;color:var(--mut)}
/* the bar at the bottom */
.nt-dock{position:sticky;bottom:0;z-index:8;margin:0 -14px;padding:22px 14px calc(12px + env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;gap:10px;background:linear-gradient(rgba(247,247,246,0),rgba(247,247,246,.94) 46%)}
.nt-dock .nt-bk{width:54px;height:54px;flex:none;border-radius:50%;border:1px solid var(--mglass-brd);background:var(--solid);display:grid;place-items:center;box-shadow:0 10px 24px -16px rgba(20,20,40,.5)}
.nt-dock .nt-go{height:54px;border-radius:999px;font-size:16px;box-shadow:0 16px 28px -16px rgba(0,0,0,.6)}
.nt-dock .nt-go.pub{background:#17774A}
.nt-dock #bp-prog{flex:0 0 100%;padding:12px 16px;border-radius:18px;background:var(--solid);margin:0}
.nt-dock #bp-prog .xs{margin-top:8px}
/* published */
.nt-end{flex:1;display:flex;flex-direction:column;justify-content:center;gap:18px;padding:10px 0 20px}
.nt-end .nt-tk h2{padding-right:92px}
.nt-stw{position:relative}
.nt-stp{position:absolute;right:14px;top:-40px;z-index:2;width:108px;height:108px;border-radius:50%;border:3px solid #17774A;color:#17774A;display:grid;place-items:center;font-family:var(--font-display);font-weight:700;font-size:17px;transform:rotate(-14deg);background:rgba(255,255,255,.72);box-shadow:inset 0 0 0 4px transparent,inset 0 0 0 5.5px #17774A;animation:ntSt .5s .25s cubic-bezier(.2,1.3,.4,1) both}
@keyframes ntSt{from{transform:rotate(8deg) scale(2.6);opacity:0}}
.nt-bu{position:absolute;right:70px;top:30px;width:0;height:0}
.nt-bu i{position:absolute;width:15px;height:15px;margin:-7px;border-radius:50%;background:var(--c);opacity:0;animation:ntBu .95s .5s cubic-bezier(.15,.8,.3,1) both}
@keyframes ntBu{0%{transform:none;opacity:1}70%{opacity:1}100%{transform:translate(var(--x),var(--y)) scale(.5);opacity:0}}
.nt-end p{font-size:15px;line-height:1.5;color:var(--tx-2);padding:0 6px}
.nt-end .nt-c .nt-r>.ax-ic:first-child{width:20px;height:20px;color:var(--tx)}
@media (max-width:374px){.nt-tab{font-size:12.5px}.nt-tk textarea,.nt-tk h2{font-size:24px}.nt-om>span{width:26px}.nt-om>button i{width:22px;height:22px}.nt-og{column-gap:8px}.nt-omr{padding:12px 8px}.nt-way b{font-size:14.5px}}
@media (prefers-reduced-motion:reduce){.nt-pg,.nt-found,.nt-pop,.nt-stp,.nt-bu i,.nt-omr.wave .nt-om>button.on i::before{animation:none!important}.nt-tabs>i,.nt-lang>i,.nt-fold,.nt-ch,.nt-glow i,.nt-om>button i::before{transition:none!important}}
`);

/* ---------- small parts ---------- */
const m = () => X.B.meta, ro = () => X.B.ro, dis = () => ro() ? raw('disabled') : '';
const hm = n => { n = +n || 0; const a = Math.floor(n / 60), b = n % 60; return a && b ? a + ' h ' + b : a ? a + ' h' : b + ' min'; };
const ticket = edit => { const s = X.series(m().series_id), f = (X.B.cat.folders || []).find(x => x.id === m().folder_id), t = X.stats();
  return h`<div class="nt-tk"><div class="nt-tk-a">${edit ? h`<textarea id="bd-title" data-m="title" rows="1" maxlength="120" placeholder="Name of the test" aria-label="Test name" autocomplete="off" enterkeyhint="done">${m().title}</textarea>` : h`<h2>${m().title || 'Untitled test'}</h2>`}
    <div class="nt-tk-s">${s ? s.title : 'No series chosen'}${f ? ', ' + f.title : m().folder_id === '__new' && m().folderNew ? ', ' + m().folderNew : ''}</div></div>
    <div class="nt-tk-b"><span><b id="nt-n">${t.n}</b>questions</span><span><b id="nt-m">${fmt.num(t.max)}</b>marks</span><span><b id="nt-d">${hm(m().duration || 180)}</b>time</span></div></div>`; };
const swr = (name, label, hint) => h`<div class="nt-r"><label class="sw"><input type="checkbox" data-m="${name}" ${m()[name] ? raw('checked') : ''}><i></i><span>${label}<small>${hint}</small></span></label></div>`;
const step = (k, label, hint) => h`<div class="nt-r"><span>${label}<small id="nt-h-${k}">${hint}</small></span><div class="nt-st"><button type="button" data-act="ntstep" data-k="${k}" data-d="-1" aria-label="${label}: less">${icon('minus')}</button><input type="number" inputmode="decimal" step="0.25" min="0" data-m="${k}" id="nt-i-${k}" value="${m()[k]}" aria-label="${label}"><button type="button" data-act="ntstep" data-k="${k}" data-d="1" aria-label="${label}: more">${icon('plus')}</button></div></div>`;
const wrongHint = () => +m().wrong ? '−' + m().wrong + ' for a wrong answer' : 'No negative marking';
const dock = (back, next, label) => h`<div class="nt-dock">${back ? h`<button type="button" class="nt-bk" data-act="step" data-s="${back}" aria-label="Back">${icon('arrowL', 20)}</button>` : ''}<button type="button" class="nt-go" data-act="step" data-s="${next}">${label}</button></div>`;
const foldC = (k, title, val, body) => h`<div class="nt-c ${X.FOLD['n' + k] ? 'open' : ''}"><button type="button" class="nt-r" data-act="ntfold" data-k="${k}" aria-expanded="${!!X.FOLD['n' + k]}"><span>${title}</span><span class="v">${val}</span>${raw(AX.html(icon('chevD', 16)).replace('class="', 'class="nt-ch '))}</button><div class="nt-fold"><div>${body}</div></div></div>`;

/* ---------- Basics ---------- */
function vBasics() {
  const ser = X.B.cat.series || [], fl = X.folders(m().series_id), s = X.series(m().series_id), f = fl.find(x => x.id === m().folder_id);
  const off = [m().active ? '' : 'Hidden', m().free_preview ? 'Free preview' : '', m().lock_back ? 'No going back' : ''].filter(Boolean).join(', ');
  return h`${ticket(true)}
  <div class="nt-c">
    <label class="nt-r"><span>Series</span><span class="v">${s ? s.title : ser.length ? 'Choose' : 'Create one in Test studio first'}</span>${icon('chevD', 16)}<select data-m="series_id" id="bd-ser" aria-label="Series">${s ? '' : h`<option value="">Choose</option>`}${join(ser, x => h`<option value="${x.id}" ${x.id === m().series_id ? raw('selected') : ''}>${x.title}</option>`)}</select></label>
    <label class="nt-r"><span>Folder</span><span class="v">${m().folder_id === '__new' ? 'New folder' : f ? f.title : 'None'}</span>${icon('chevD', 16)}<select data-m="folder_id" id="bd-fol" aria-label="Folder"><option value="">None</option>${join(fl, x => h`<option value="${x.id}" ${x.id === m().folder_id ? raw('selected') : ''}>${x.title}${x.active === false ? ' (hidden)' : ''}</option>`)}<option value="__new" ${m().folder_id === '__new' ? raw('selected') : ''}>New folder…</option></select></label>
    ${m().folder_id === '__new' ? h`<label class="nt-r"><span>Folder name</span><input class="t" id="bd-fnew" data-m="folderNew" value="${m().folderNew}" placeholder="Day 1" maxlength="80" autocomplete="off"></label>` : ''}
  </div>
  <div class="nt-c">
    <div class="nt-x"><div class="nt-lh">Time<div class="nt-st"><button type="button" data-act="ntstep" data-k="duration" data-d="-5" aria-label="5 minutes less">${icon('minus')}</button><input type="number" inputmode="numeric" min="1" max="600" data-m="duration" id="bd-dur" value="${m().duration}" aria-label="Minutes"><button type="button" data-act="ntstep" data-k="duration" data-d="5" aria-label="5 minutes more">${icon('plus')}</button></div></div>
      <div class="nt-chips">${join([60, 90, 120, 180, 200], x => h`<button type="button" class="${+m().duration === x ? 'on' : ''}" data-act="ntdur" data-v="${x}">${x === 90 ? '1 h 30' : x === 200 ? '3 h 20' : hm(x)}</button>`)}</div></div>
    ${step('correct', 'Correct answer', 'Marks for each')}
    ${step('wrong', 'Wrong answer', wrongHint())}
  </div>
  ${foldC('opt', 'More options', off || (m().active ? 'Visible to students' : ''), h`${swr('active', 'Visible to students', 'Off keeps it hidden while you work')}${swr('free_preview', 'Free preview', 'Anyone can open it, even in a paid series')}${swr('lock_back', 'No going back', 'Students cannot return to earlier questions')}
    <label class="nt-r"><span>Place in the list<small>Smaller numbers come first</small></span><input class="t" type="number" inputmode="numeric" data-m="sort_order" id="bd-ord" value="${m().sort_order}"></label>`)}`;
}

/* ---------- Paper ---------- */
const PHT = {
  enq: '1. Which of these is a scalar quantity?\n(A) Force  (B) Velocity\n(C) Work  (D) Momentum', hiq: '1. इनमें से अदिश राशि कौन सी है?\n(अ) बल  (ब) वेग\n(स) कार्य  (द) संवेग',
  enkey: '1. B  2. D  3. A  4. C', hikey: '1. (ब)  2. (द)  3. (अ)', ensol: '1. Work has size but no direction.\n2. Power is work done in one second.', hisol: '1. कार्य में दिशा नहीं होती।\n2. शक्ति प्रति सेकंड किया गया कार्य है।'
};
const NAME = { q: 'Questions', key: 'Answer key', sol: 'Solutions' };
const parseSol = (t, hi) => { const P = window.CBTParser; return P && P.parseExplain ? P.parseExplain(hi && P.normHi ? P.normHi(t) : t) : { map: {}, ans: {}, count: 0 }; };
function state(k) {   // what a closed box says
  const t = X.stats(), hi = st8().lang === 'hi', Q = X.B.Q;
  if (k === 'q') return hi ? (t.hiDone ? { full: t.hiAll, s: t.hiDone + ' of ' + t.n + ' in Hindi' } : { s: 'Paste the Hindi paper' }) : t.n ? { full: true, s: t.n + ' added' + (t.nb - t.na > 0 ? ', some to check' : '') } : { s: 'Paste the English paper' };
  if (k === 'key') { const c = X.keyCount(); if (hi) { const n = X.B.hiKey ? Object.keys(X.B.hiKey).length : 0, d = X.hiDiff().length; return n ? { full: !d, s: d ? fmt.plural(d, 'answer') + (d === 1 ? ' differs' : ' differ') + ' from English' : 'Same as English' } : { s: 'Only if the Hindi paper has its own' }; }
    return c ? { full: c === t.n, s: c + ' of ' + t.n + ' answered' } : { s: t.n ? 'One answer per number' : 'After the questions' }; }
  const n = Q.filter(X.hasSol(hi)).length; return n ? { full: n === t.n, s: n + ' of ' + t.n + ' added' } : { s: 'Optional' };
}
function boxBody(k) {
  const hi = st8().lang === 'hi', t = X.stats(), key = tk(k), txt = T.txt[key] || '', full = state(k).full;
  if (ro()) return h`<div class="nt-note">You can look, but not change this test.</div>`;
  if (!t.n && (k !== 'q' || hi)) return h`<div class="nt-note">Add the English questions first. ${hi ? 'The Hindi is matched to them by number.' : 'Everything else is matched to them by number.'}</div><button type="button" class="nt-go" data-act="nten">Add the English questions</button>`;
  const some = k === 'q' ? (hi ? t.hiDone : t.n) : k === 'sol' ? X.B.Q.filter(X.hasSol(hi)).length : 0;
  if (some && !txt && !T.again[key] && (full || k === 'q')) return h`<div class="nt-2"><button type="button" class="nt-qt" style="flex:1" data-act="ntagain">${k === 'q' && !hi ? 'Add or replace' : 'Paste again'}</button>${k === 'q' && !hi ? h`<button type="button" class="nt-qt" style="flex:1" data-act="step" data-s="5">See questions</button>` : ''}${k === 'q' && hi ? h`<button type="button" class="nt-qt" data-act="hicopy">Copy English</button>` : ''}</div>`;
  const more = k !== 'key';
  return h`<div class="nt-pa ${k === 'key' ? 'sm' : ''} ${txt ? 'has' : ''}" id="nt-pa"><textarea id="nt-t" data-nk="${k}" spellcheck="false" ${hi ? raw('lang="hi"') : ''} aria-label="${NAME[k]}${hi ? ' in Hindi' : ''}" placeholder="${PHT[key]}">${txt}</textarea>
    <div class="nt-pb"><button type="button" class="nt-go ${txt ? 'hide' : ''}" id="nt-ps" data-act="ntpaste">${icon('copy', 17)} Paste ${k === 'q' ? 'paper' : k === 'key' ? 'key' : 'solutions'}</button><button type="button" class="nt-qt ${txt ? '' : 'hide'}" id="nt-cl" data-act="ntclear" style="flex:1">Clear</button>${more ? h`<button type="button" class="nt-qt" data-act="ntmore" aria-label="Other ways to add">${icon('more', 18)}</button>` : ''}</div></div>
    <div id="nt-f">${found(k)}</div>`;
}
const runs = a => { const o = []; a.forEach(n => { const l = o[o.length - 1]; if (l && l[1] === n - 1) l[1] = n; else o.push([n, n]); }); return o.slice(0, 6).map(x => x[0] === x[1] ? x[0] : x[0] + '–' + x[1]).join(', ') + (o.length > 6 ? ' and more' : ''); };
// what was understood from the pasted text, and the button that adds it
function found(k) {
  const hi = st8().lang === 'hi', txt = T.txt[tk(k)] || '', n = X.B.Q.length; if (!txt.trim()) return '';
  const none = x => h`<div class="nt-found"><div class="nt-note warn">${x}</div></div>`, big = (a, b) => h`<div class="nt-fn"><b>${a}</b><span>${b}</span></div>`;
  if (k === 'q') {
    const r = AX.readPaper(txt, hi), q = r.questions; T.r = r;
    if (r.tooLong) return none('This text is very long. Paste one paper at a time.');
    if (!q.length) return none('No questions found. Start each one with its number, like 1. or Q1.');
    const sec = []; q.forEach(x => { if (x.sec && !sec.includes(x.sec)) sec.push(x.sec); });
    const inc = q.map((x, i) => x.gap && !x.q || !x.q.trim() || x.options.some(o => !o.trim()) ? i + 1 : 0).filter(Boolean), dup = [...r.dups].sort((a, b) => a - b), ans = q.filter(x => x.answer != null).length;
    return h`<div class="nt-found">${big(q.length, (q.length === 1 ? 'question' : 'questions') + ' found' + (sec.length ? ': ' + sec.join(', ') : '') + (!hi && ans ? '. ' + ans + ' with the answer' : ''))}
      ${hi && q.length !== n ? h`<div class="nt-note warn">The English paper has ${n}. A missing number moves all the next ones, so check the numbers.</div>` : ''}
      ${inc.length ? h`<div class="nt-note warn">Something is missing in question ${runs(inc)}. You can add it and fix it in Check.</div>` : ''}
      ${dup.length ? h`<div class="nt-note warn">Number ${runs(dup)} appears twice.</div>` : ''}
      ${hi ? h`<div class="nt-2">${X.stats().hiDone ? h`<button type="button" class="nt-qt" data-act="ntadd" data-v="append">Only empty ones</button>` : ''}<button type="button" class="nt-go" data-act="ntadd" data-v="replace">Add Hindi</button></div>`
      : n ? h`<div class="nt-2"><button type="button" class="nt-qt" style="flex:1" data-act="ntadd" data-v="replace">Replace all ${n}</button><button type="button" class="nt-go" data-act="ntadd" data-v="append">Add after ${n}</button></div>`
      : h`<button type="button" class="nt-go" style="width:100%" data-act="ntadd" data-v="append">Add ${fmt.plural(q.length, 'question')}</button>`}</div>`;
  }
  if (k === 'key') {
    const P = window.CBTParser, r = P ? P.parseKey(hi ? X.hiKeyText(txt) : txt) : { count: 0, map: {} }, ok = Object.keys(r.map || {}).filter(i => +i >= 1 && +i <= n).length;
    if (!ok) return none('No answers found. Write one per number, like 1. B 2. D');
    const miss = []; for (let i = 1; i <= n; i++) if (r.map[i] == null) miss.push(i);
    return h`<div class="nt-found">${big(ok, 'of ' + n + ' answers found')}${miss.length ? h`<div class="nt-note warn">No answer for ${runs(miss)}.</div>` : ''}<button type="button" class="nt-go" style="width:100%" data-act="ntkey">${hi ? 'Compare with English' : 'Fill the answer sheet'}</button></div>`;
  }
  const r = parseSol(txt, hi), nums = Object.keys(r.map).map(Number).filter(i => X.B.Q[i - 1]), has = X.B.Q.filter(X.hasSol(hi)).length;
  if (!nums.length) return none('No solutions found. Start each one on a new line with its question number, like 1. or Sol. 1');
  return h`<div class="nt-found">${big(nums.length, 'of ' + n + ' solutions found')}<div class="nt-2">${has ? h`<button type="button" class="nt-qt" data-act="ntsol" data-v="empty">Only empty ones</button>` : ''}<button type="button" class="nt-go" data-act="ntsol" data-v="all">${has ? 'Replace' : 'Add ' + fmt.plural(nums.length, 'solution')}</button></div></div>`;
}
const PER = 40;
function sheet() {
  const Q = X.B.Q, n = Q.length, pages = Math.max(1, Math.ceil(n / PER)); T.pg = Math.min(T.pg, pages - 1);
  const a = T.pg * PER, part = Q.slice(a, a + PER), rows = Math.ceil((n ? part.length : 8) / 2), df = new Set(X.hiDiff()), hi = T.lang === 'hi', w = wave === T.pg; if (w) wave = -1;
  const row = (q, i) => h`<div class="nt-om ${df.has(i) ? 'df' : ''}" data-om="${i}" style="--d:${w ? Math.round((i - a) * 18 + 120) : 0}ms"><span>${i + 1}</span>${join([0, 1, 2, 3], j => h`<button type="button" class="${q && q.answer === j ? 'on' : ''}" data-act="ntb" data-i="${i}" data-j="${j}" ${!n || ro() ? raw('disabled') : ''} aria-label="Question ${i + 1}, answer ${L[j]}"><i><em>${hi ? HI_L[j] : L[j]}</em></i></button>`)}</div>`;
  return h`<div class="nt-omr ${n ? '' : 'ghost'} ${w ? 'wave' : ''}" ${n ? '' : raw('aria-hidden="true"')}><div class="nt-oh">Answer sheet${n ? h`<span id="nt-oc">${X.keyCount()} of ${n}</span>` : ''}</div>
    <div class="nt-og" style="grid-template-rows:repeat(${rows},auto)">${n ? join(part, (q, i) => row(q, a + i)) : join([...Array(8)], (x, i) => row(null, i))}</div>
    ${df.size ? h`<div class="nt-note warn" style="padding:10px 4px 0">The Hindi key is different for ${runs([...df].map(i => i + 1))}. Tap the correct bubble there.</div>` : ''}
    ${pages > 1 ? h`<div class="nt-op">${join([...Array(pages)], (x, i) => h`<button type="button" class="${i === T.pg ? 'on' : ''}" data-act="ntpg" data-p="${i}">${i * PER + 1}–${Math.min(n, (i + 1) * PER)}</button>`)}</div>` : ''}</div>`;
}
function vPaper() {
  st8(); const t = X.stats(), cur = slot(), hi = T.lang === 'hi';
  const box = (k, n, ic) => { const s = state(k), on = cur === k && !T.shut; return h`<div class="nt-sl t-${k} ${s.full ? 'full' : ''} ${on ? 'open' : ''}" data-box="${k}"><button type="button" class="nt-sh" data-act="ntbox" data-s="${n}" aria-expanded="${on}"><span class="nt-si">${icon(s.full ? 'check' : ic, 19)}</span><span style="min-width:0"><b>${NAME[k]}</b><small>${s.s}</small></span>${raw(AX.html(icon('chevD', 18)).replace('class="', 'class="nt-ch '))}</button><div class="nt-fold"><div><div class="nt-sb">${on ? boxBody(k) : ''}</div></div></div></div>`; };
  return h`<div class="nt-lang ${hi ? 'hi' : ''}" role="group" aria-label="Language of the paper"><i></i><button type="button" class="${hi ? '' : 'on'}" data-act="ntlang" data-l="en" aria-pressed="${!hi}">English${t.n ? h`<small>${t.n}</small>` : ''}</button><button type="button" class="${hi ? 'on' : ''}" data-act="ntlang" data-l="hi" aria-pressed="${hi}">हिंदी${t.hiAny ? h`<small>${t.hiDone}</small>` : ''}</button></div>
  <div style="display:flex;flex-direction:column;gap:10px">${box('q', X.S_Q, 'fileText')}${box('key', X.S_KEY, 'key')}${box('sol', X.S_SOL, 'book')}</div>
  ${sheet()}`;
}

/* ---------- Check ---------- */
function vCheck() {
  const t = X.stats(), v = X.B.view, secs = X.secList(), hi = X.B.lang === 'hi';
  if (!t.n) return h`<div class="nt-end" style="text-align:center"><h2 style="font-size:22px">No questions yet</h2><p>Paste the paper and every question shows here, ready to check.</p><button type="button" class="nt-go" style="flex:none" data-act="step" data-s="2">Paste the paper</button></div>`;
  return h`<div class="nt-tb"><div class="nt-fi">${icon('search', 18)}<input id="bq-find" type="search" placeholder="Find in ${t.n} questions" value="${v.find}" autocomplete="off" aria-label="Find in questions"></div>${ro() ? '' : h`<button type="button" class="nt-ib" data-act="nttools" aria-label="More tools">${icon('more', 20)}</button><button type="button" class="nt-ib ink" data-act="qadd" aria-label="Add a question">${icon('plus', 20)}</button>`}</div>
  <div class="nt-lang ${hi ? 'hi' : ''}"><i></i><button type="button" class="${hi ? '' : 'on'}" data-act="qlang" data-l="en">English</button><button type="button" class="${hi ? 'on' : ''}" data-act="qlang" data-l="hi">हिंदी${t.hiAny && !t.hiAll ? h`<small>${t.hiDone} of ${t.n}</small>` : ''}</button></div>
  <div class="nt-fl"><button type="button" class="${v.filter === 'all' && v.sec == null ? 'on' : ''}" data-act="qf" data-f="all">All<em>${t.n}</em></button>
    ${t.nb ? h`<button type="button" class="al ${v.filter === 'bad' ? 'on' : ''}" data-act="qf" data-f="bad">To fix<em>${t.nb}</em></button>` : ''}
    ${t.hiAny && t.hiMiss ? h`<button type="button" class="al ${v.filter === 'nohi' ? 'on' : ''}" data-act="qf" data-f="nohi">No Hindi<em>${t.hiMiss}</em></button>` : ''}
    ${secs.length > 1 || (secs[0] && secs[0].name) ? join(secs, s => h`<button type="button" class="${v.sec === s.name ? 'on' : ''}" data-act="qsec" data-sec="${s.name}">${s.name || 'No section'}<em>${s.n}</em></button>`) : ''}</div>
  <div id="bq-list"></div>`;
}

/* ---------- Publish ---------- */
function issues() {
  const t = X.stats(), o = [], add = (bad, a, b, s) => o.push({ bad, a, b, s }), M = m(), err = X.liveError(M);
  if (!M.title.trim()) add(1, 'The test has no name', 'Students see this name', 1);
  if (!M.series_id) add(1, 'No series chosen', 'The test needs a place', 1);
  if (M.folder_id === '__new' && !M.folderNew.trim()) add(1, 'The new folder has no name', '', 1);
  if (!t.n) add(1, 'No questions yet', 'Paste the paper first', 2);
  if (err) add(1, err, '', 0);
  if (t.n && t.na) add(0, fmt.plural(t.na, 'question') + ' without an answer', 'Fill the answer sheet', 3);
  const inc = X.B.Q.filter(q => X.problems(q).some(p => !/No correct answer/.test(p))).length;
  if (inc) add(0, fmt.plural(inc, 'question') + ' with something missing', 'An option or the text is empty', 5);
  if (t.hiAny && X.B.noLang) add(1, 'Hindi cannot be saved yet', X.B.noLang === 'missing' ? 'Run supabase_v41_medium.sql in Supabase first' : 'Could not load the Hindi part', 0);
  else if (t.hiAny && !t.hiAll) add(0, fmt.plural(t.hiMiss, 'question') + ' without Hindi', 'Until all have it, Hindi students get English', 5);
  if (X.liveWarn(M)) add(0, 'The result comes before late starters finish', 'You will be asked to confirm', 0);
  if (!M.active) add(0, 'Hidden from students', 'Turn on Visible to students in Basics', 1);
  return o;
}
function vPub() {
  const M = m(), live = X.isLive(M), is = issues(), dt = o => UI.dtField(o);
  return h`${ticket()}
  <fieldset style="border:0;margin:0;padding:0;min-width:0;display:flex;flex-direction:column;gap:14px" ${dis()}>
  <div class="nt-way" role="radiogroup" aria-label="When can students take it"><button type="button" role="radio" aria-checked="${!live}" class="${live ? '' : 'on'}" data-act="openNow">${icon('unlock')}<b>Any time</b><small>Result right after submitting</small></button><button type="button" role="radio" aria-checked="${!!live}" class="${live ? 'on' : ''}" data-act="modeLive">${icon('live')}<b>Live</b><small>Fixed time, rank and result together</small></button></div>
  <div class="nt-c nt-dt" id="bs-f">${live ? h`${dt({ name: 'opens_at', label: 'Starts', value: M.opens_at, placeholder: 'When published', title: 'When can students start?' })}${dt({ name: 'closes_at', label: 'Ends', value: M.closes_at, placeholder: 'Choose', title: 'Live ends: no new start after this', min: M.opens_at || undefined })}${dt({ name: 'result_at', label: 'Result', value: M.result_at, placeholder: 'After submitting', title: 'When do the result and answer key show?', min: M.closes_at || M.opens_at || undefined })}` : dt({ name: 'opens_at', label: 'Date on the card', value: M.opens_at, placeholder: 'Not shown', title: 'Date shown on the test card' })}</div>
  ${live && !M.closes_at ? h`<div class="nt-note warn" style="padding-bottom:0">Choose when it ends. Without that, students see a normal test, not a live one.</div>` : ''}
  <div class="nt-c">${swr('practice', 'Practice mode', 'The answer and solution show after each question')}</div></fieldset>
  ${is.length ? h`<div class="nt-c">${join(is, x => h`<button type="button" class="nt-iss ${x.bad ? 'bad' : ''}" ${x.s ? h`data-act="step" data-s="${x.s}"` : raw('disabled')}><i></i><span style="min-width:0"><b>${x.a}</b>${x.b ? h`<small>${x.b}</small>` : ''}</span>${x.s ? icon('chevR', 16) : ''}</button>`)}</div>` : h`<div class="nt-all">${icon('checkCircle')} Everything is ready</div>`}
  ${X.B.id && X.B.qDirty && X.B.results ? h`<div class="nt-note" style="padding-bottom:0">${fmt.plural(X.B.results, 'student')} already took this test. Their scores stay. If you removed or moved questions, old question reports may point to a different one.</div>` : ''}
  ${foldC('see', 'What students will see', '', h`<div class="nt-tl">${join(X.phases(M), p => h`<div class="${p.on ? 'on' : ''}"><b>${p.t}</b><small>${p.when}</small>${p.d}</div>`)}</div>`)}`;
}
const pubDock = () => { const stop = issues().some(x => x.bad && x.a !== 'Hindi cannot be saved yet');
  return h`<div class="nt-dock"><div id="bp-prog" class="hide"><div class="progress"><i style="width:0%"></i></div><div class="xs mut" id="bp-st"></div></div><button type="button" class="nt-bk" data-act="step" data-s="5" aria-label="Back">${icon('arrowL', 20)}</button>${ro() ? '' : h`<button type="button" class="nt-go pub" data-act="publish" ${stop ? raw('disabled') : ''}>${X.B.id ? 'Update test' : 'Publish test'}</button>`}</div>`; };
function vEnd() {
  const p = X.B.justPublished, M = m(), C = ['#6B52C9', '#E58A72', '#2FA566', '#E0A92E', '#4C8FD6'], r = (ic, t, a) => h`<button type="button" class="nt-r" data-act="${a}">${icon(ic)}<span>${t}</span><span class="v"></span>${icon('chevR', 16)}</button>`;
  return h`<div class="nt-end"><div class="nt-stw">${ticket()}<div class="nt-bu" aria-hidden="true">${join([...Array(16)], (x, i) => { const a = i / 16 * 6.283, d = 90 + (i * 37) % 80; return h`<i style="--c:${C[i % 5]};--x:${Math.round(Math.cos(a) * d)}px;--y:${Math.round(Math.sin(a) * d)}px"></i>`; })}</div><div class="nt-stp">${p.update ? 'Updated' : 'Published'}</div></div>
    <p>${M.active ? (M.opens_at && M.opens_at > Date.now() ? 'It opens for students on ' + fmt.dt(M.opens_at) + '.' : 'Students can take it now.') : 'It is saved, but hidden from students.'}</p>
    <div class="nt-c">${r('link', 'Share the link', 'pubShare')}${AX.can('results') ? r('chart', 'Analytics', 'pubAna') : ''}${r('edit', 'Keep editing', 'pubEdit')}${r('plus', 'Make another test', 'pubNew')}</div></div>`;
}

/* ---------- drawing ---------- */
const grow = () => { const t = X.WS && X.WS.querySelector('.nt-tk textarea'); if (t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } };
function chrome() {
  const W = X.WS, B = X.B, tab = tabOf(B.step), t = X.stats(), rail = W.querySelector('#bw-rail'); st8();
  W.dataset.tab = tab;
  if (!W.querySelector('.nt-glow')) { const g = document.createElement('div'); g.className = 'nt-glow'; g.innerHTML = '<i></i><i></i><i></i><i></i>'; W.appendChild(g); }
  W.querySelectorAll('.nt-glow i').forEach((x, i) => x.classList.toggle('on', i === tab));
  AX.set(W.querySelector('#bw-t'), h`${B.meta.title || (B.id ? 'Untitled test' : 'New test')}`); AX.set(W.querySelector('#bw-ta'), '');
  // drawn once, so that the black pill slides
  if (!rail.querySelector('.nt-tabs')) AX.set(rail, h`<div class="nt-tabs"><i></i>${join(TABS, x => h`<button type="button" class="nt-tab" data-act="step" data-s="${x.s[0]}"><b></b>${x.t}</button>`)}</div>`);
  rail.querySelector('.nt-tabs>i').style.transform = 'translateX(' + tab * 100 + '%)';
  const D = B.sDone, ok = [D[1], D[2] && D[3], D[5], D[6]], bad = [B.id && B.sWarn[1], t.n > 0 && t.na > 0, B.sWarn[5], B.sWarn[6]];
  rail.querySelectorAll('.nt-tab').forEach((b, i) => { b.className = 'nt-tab' + (i === tab ? ' on' : '') + (bad[i] ? ' bad' : ok[i] ? ' ok' : ''); if (i === tab) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  // numbers on the admit card, without drawing the page again (the keyboard stays)
  const put = (id, v) => { const e = W.querySelector(id); if (e && e.textContent !== String(v)) { e.textContent = v; e.classList.remove('nt-pop'); void e.offsetWidth; e.classList.add('nt-pop'); } };
  put('#nt-n', t.n); put('#nt-m', fmt.num(t.max)); put('#nt-d', hm(B.meta.duration || 180));
  W.querySelectorAll('[data-act=ntdur]').forEach(b => b.classList.toggle('on', +b.dataset.v === +B.meta.duration));
  const wh = W.querySelector('#nt-h-wrong'); if (wh) wh.textContent = wrongHint();
}
function render() {
  const B = X.B, tab = B.justPublished && B.step === 6 ? 9 : tabOf(B.step), box = X.WS.querySelector('#bw-in'); st8();
  const dir = !was || was.b !== B || was.tab === tab ? '' : tab > was.tab ? 'fwd' : 'back'; if (dir && tab === 1) T.shut = false;   // coming from another page (a link to the answer key, say): its box is open
  was = { b: B, tab };
  const body = tab === 9 ? vEnd() : [vBasics, vPaper, vCheck, vPub][tab]();
  const foot = tab === 9 ? h`<div class="nt-dock"><button type="button" class="nt-go" data-act="pubDone">Done</button></div>` : tab === 0 ? dock(0, 2, 'Next: Paper') : tab === 1 ? dock(1, 5, 'Next: Check') : tab === 2 ? dock(X.S_Q, 6, 'Next: Publish') : pubDock();
  AX.set(box, h`<${raw(tab === 0 ? 'fieldset' : 'div')} class="nt-pg ${dir}" ${tab === 0 ? dis() : ''}>${body}</${raw(tab === 0 ? 'fieldset' : 'div')}>${foot}`);
  grow(); if (tab === 1) wire();
}
function redrawPaper() { const p = X.WS && X.WS.querySelector('.nt-pg'); if (!p || tabOf(X.B.step) !== 1) return X.render(); AX.set(p, vPaper()); p.classList.remove('fwd', 'back'); wire(); }
function wire() {
  const ta = X.WS.querySelector('#nt-t'); if (!ta) return;
  const k = ta.dataset.nk, key = tk(k), upd = AX.u.debounce(() => { if (!ta.isConnected) return; const f = X.WS.querySelector('#nt-f'); if (f) AX.set(f, found(k)); }, 220);
  ta.addEventListener('input', () => { T.txt[key] = ta.value; const has = !!ta.value.trim(); X.WS.querySelector('#nt-pa').classList.toggle('has', has); X.WS.querySelector('#nt-ps').classList.toggle('hide', has); X.WS.querySelector('#nt-cl').classList.toggle('hide', !has); upd(); });
  ta.addEventListener('paste', () => setTimeout(() => { ta.blur(); const f = X.WS && X.WS.querySelector('#nt-f'); if (f) { AX.set(f, found(k)); showFound(); } }, 30));
}
const showFound = () => setTimeout(() => { const f = X.WS && X.WS.querySelector('.nt-found'); if (f) f.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); }, 60);
// open one box, close the other: the boxes move, the page is not drawn again
function openBox(n) {
  const same = X.B.step === n && !T.shut; T.shut = same; X.B.step = n;
  X.WS.querySelectorAll('.nt-sl').forEach(e => { const k = e.dataset.box, on = !T.shut && slot() === k; e.classList.toggle('open', on); e.querySelector('.nt-sh').setAttribute('aria-expanded', on); if (on) AX.set(e.querySelector('.nt-sb'), boxBody(k)); });
  wire(); chrome();
}
const nextBox = () => { const t = X.stats(), hi = T.lang === 'hi', nosol = !X.B.Q.some(X.hasSol(hi)); T.shut = false;
  if (!hi && t.na) X.B.step = 3; else if (nosol) X.B.step = 4; else T.shut = true; };
const done = (k, text) => { T.txt[tk(k)] = ''; T.again[tk(k)] = false; buzz(12); if (text) UI.toast(text); };

Object.assign(X.ACTS, {
  ntstep(el) { const k = el.dataset.k, i = X.WS.querySelector(k === 'duration' ? '#bd-dur' : '#nt-i-' + k), d = +el.dataset.d, lo = k === 'wrong' ? 0 : k === 'duration' ? 5 : 1, v = Math.max(lo, Math.min(k === 'duration' ? 600 : 100, (+i.value || 0) + d)); i.value = v; m()[k] = v; i.classList.remove('nt-pop'); void i.offsetWidth; i.classList.add('nt-pop'); buzz(4); X.dirty(); },
  ntdur(el) { m().duration = +el.dataset.v; X.WS.querySelector('#bd-dur').value = el.dataset.v; buzz(4); X.dirty(); },
  ntfold(el) { const k = 'n' + el.dataset.k; X.FOLD[k] = !X.FOLD[k]; el.parentElement.classList.toggle('open', X.FOLD[k]); el.setAttribute('aria-expanded', X.FOLD[k]); buzz(4); },
  ntbox(el) { buzz(4); openBox(+el.dataset.s); },
  ntlang(el) { if (T.lang === el.dataset.l) return; T.lang = el.dataset.l; T.shut = false; X.B.step = 2; const s = X.WS.querySelector('.nt-lang'); s.classList.toggle('hi', T.lang === 'hi'); s.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); buzz(4); setTimeout(() => { if (X.B) { redrawPaper(); chrome(); } }, calm() ? 0 : 300); },
  nten() { T.lang = 'en'; T.shut = false; X.B.step = 2; redrawPaper(); chrome(); },
  ntagain() { T.again[tk(slot())] = true; redrawPaper(); },
  async ntpaste() {
    const ta = X.WS.querySelector('#nt-t'); let v = '';
    try { v = navigator.clipboard && navigator.clipboard.readText ? await navigator.clipboard.readText() : ''; } catch (e) { v = null; }
    if (!ta.isConnected) return;
    if (v && v.trim()) { ta.value = v; ta.dispatchEvent(new Event('input', { bubbles: true })); buzz(10); AX.set(X.WS.querySelector('#nt-f'), found(ta.dataset.nk)); showFound(); }
    else { ta.focus(); UI.toast(v === null ? 'Long press in the box, then tap Paste' : 'Nothing is copied yet. Copy the text first.', { tone: 'warn' }); }
  },
  ntclear() { T.txt[tk(slot())] = ''; redrawPaper(); },
  ntmore(el) {
    const k = slot(), hi = T.lang === 'hi', go = s => () => hi ? X.doImportHi(s) : X.doImport(s);
    UI.menu(el, k === 'sol' ? [{ label: 'From a file or photo', icon: 'upload', fn: () => X.explainModal(hi ? 'hi' : undefined) }]
      : [{ label: 'PDF', icon: 'pdf', fn: go('pdf') }, { label: 'Word file', icon: 'doc', fn: go('docx') }, { label: 'Photo', icon: 'image', fn: go('image') }, { label: 'Old test file', icon: 'db', fn: go('json') }, hi ? { label: 'Copy the English paper', icon: 'copy', fn: () => X.ACTS.hicopy() } : { label: 'Type a question', icon: 'edit', fn: () => X.ACTS.qadd() }]);
  },
  ntadd(el) {
    const hi = T.lang === 'hi', r = T.r; if (!r || !r.questions.length) return; const mode = el.dataset.v;
    if (hi) X.takeHi({ questions: r.questions, mode }, X.B.Q.filter(q => q.hi && q.hi.q.trim()).length);
    else X.takeEn({ questions: r.questions, mode, meta: {}, json: false });
    T.txt[tk('q')] = ''; T.again[tk('q')] = false; T.r = null; if (X.keyCount()) wave = T.pg = 0; buzz(12);
    nextBox(); redrawPaper(); chrome();
  },
  ntkey() {
    const hi = T.lang === 'hi', ta = X.WS.querySelector('#nt-t'), r = window.CBTParser.parseKey(hi ? X.hiKeyText(ta.value) : ta.value);
    if (hi) { const hk = {}; Object.keys(r.map).forEach(k => { const i = +k - 1; if (!X.B.Q[i]) return; hk[i] = r.map[k]; if (X.B.Q[i].answer == null) X.B.Q[i].answer = r.map[k]; }); X.B.hiKey = hk; const d = X.hiDiff().length; done('key', d ? fmt.plural(d, 'answer') + (d === 1 ? ' differs' : ' differ') + ' from English' : 'The Hindi key is the same'); }
    else { Object.keys(r.map).forEach(k => { const i = +k - 1; if (X.B.Q[i]) X.B.Q[i].answer = r.map[k]; }); done('key'); }
    X.dirty(true); T.pg = wave = 0; T.shut = true; redrawPaper(); chrome();
    const o = X.WS.querySelector('.nt-omr'); if (o) o.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  },
  async ntsol(el) { const hi = T.lang === 'hi', ta = X.WS.querySelector('#nt-t'); await X.takeSol(parseSol(ta.value, hi), { HI: hi, over: el.dataset.v === 'all', takeAns: !hi }); if (!X.B) return; done('sol'); T.shut = true; redrawPaper(); chrome(); },
  ntb(el) {
    const i = +el.dataset.i, j = +el.dataset.j, B = X.B, q = B.Q[i]; if (ro() || !q) return; q.answer = q.answer === j ? null : j; buzz(6);
    if (B.hiKey && B.hiKey[i] != null && q.answer != null) { const d = X.hiDiff().length; B.hiKey[i] = q.answer; if (d !== X.hiDiff().length) { X.dirty(true); return redrawPaper(); } }
    X.WS.querySelectorAll('[data-om="' + i + '"] button').forEach((b, k) => b.classList.toggle('on', q.answer === k)); X.dirty(true);
    X.WS.querySelector('#nt-oc').textContent = X.keyCount() + ' of ' + B.Q.length;
    const e = X.WS.querySelector('.nt-sl[data-box=key]'), s = state('key'); e.classList.toggle('full', !!s.full); e.querySelector('small').textContent = s.s; AX.set(e.querySelector('.nt-si'), icon(s.full ? 'check' : 'key', 19));
  },
  ntpg(el) { T.pg = +el.dataset.p; const o = X.WS.querySelector('.nt-omr'), t = document.createElement('div'); wave = T.pg; t.innerHTML = AX.html(sheet()); o.replaceWith(t.firstElementChild); X.WS.querySelector('.nt-omr').scrollIntoView({ block: 'start' }); },
  nttools: el => UI.menu(el, [{ label: 'Select several', icon: 'checkCircle', fn: () => { X.B.view.selMode = !X.B.view.selMode; X.B.view.sel.clear(); X.render(); } }, { label: 'Subjects and sections', icon: 'layers', fn: () => X.secModal() }, { label: 'Replace some questions', icon: 'refresh', fn: () => X.replaceModal() }, { label: 'Find and replace, download, delete all', icon: 'more', fn: () => X.qTools(el) }])
});
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('.nt-tk textarea')) { if (/\n/.test(e.target.value)) { e.target.value = e.target.value.replace(/\s*\n\s*/g, ' '); m().title = e.target.value; } grow(); } });

AX.bwPhone = {
  on: () => UI.isPhone() && document.documentElement.dataset.theme !== 'dark',
  chrome, render,
  saved(t) { const e = X.WS && X.WS.querySelector('#bw-s'); if (e) e.textContent = X.B.ro ? 'View only' : t || 'Saved on this phone as you go'; }
};
})();
