/* =====================================================================
   Making a test on a phone, light theme: Paper · Check · Publish, in the app's glass look.
   Paper   = the glass stack: one sheet for each file of a paper (questions, answer key, solutions; English and Hindi) and the answer sheet.
             Files and pasted text go through one tray, which says what each one is (cx/tb-read.js) and adds them all in one tap.
   Check   = mistakes found on the phone (cx/tb-check.js), and every question.
   Publish = time, live or any time, and the last look.
   Sheets over the page: settings, one file, tray, question editor, replace, "as a student".
   The test itself, drafts, undo and publishing stay in m-builder.js (AX.bwx). Its six steps are the same: 1–4 are Paper, 5 Check, 6 Publish.
   Computers and the dark theme keep the pages of m-builder.js.
   ===================================================================== */
(function () {
'use strict';
const X = AX.bwx, R = window.TBRead, C = window.TBCheck; if (!X || !R || !C) return;
const { h, raw, icon, join, ui: UI, fmt } = AX;
const L = 'ABCD', HI_L = ['अ', 'ब', 'स', 'द'], N4 = [0, 1, 2, 3];
const TABS = ['Paper', 'Check', 'Publish'], tabOf = n => n < 5 ? 0 : n - 4;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, buzz = n => { try { navigator.vibrate && navigator.vibrate(n || 6); } catch (e) {} };
const KIND = [
  { k: 'q', l: 'en', t: 'English questions', c: 'blu', ph: 'Paste the paper or add its file' }, { k: 'q', l: 'hi', t: 'Hindi questions', c: 'lav', ph: 'Same questions, same numbers' }, { k: 'key', l: 'en', t: 'Answer key', c: 'pnk', ph: 'Paste it, or tap the bubbles' },
  { k: 'sol', l: 'en', t: 'English solutions', c: 'yel', ph: 'Students see them after the result' }, { k: 'sol', l: 'hi', t: 'Hindi solutions', c: 'grn', ph: 'For Hindi students' }, { k: 'key', l: 'hi', t: 'Hindi answer key', c: 'pnk', side: 1 }
];
const kindOf = (k, l) => KIND.find(x => x.k === k && x.l === l), rank = x => KIND.findIndex(y => y.k === x.kind && y.l === x.lang) + (x.kind === '?' ? 99 : 0);

AX.css('bphone', `
.ws.nt{--sub:#4C4A5C;--amb:#6E4A00;--grn:#17613C;--red:#9A3420;--ease:cubic-bezier(.22,1,.36,1);--spr:cubic-bezier(.34,1.5,.64,1);--g:16px;display:block;background:#F1EEF4;background-image:none;isolation:isolate;overflow:hidden;overflow:clip;color:var(--tx);font-size:16px}
.nt-mesh{position:absolute;inset:-8% -20%;z-index:-1;pointer-events:none;background:radial-gradient(60% 36% at 8% 4%,#FFC9AB,transparent 72%),radial-gradient(64% 40% at 96% 16%,#BDB6FF,transparent 72%),radial-gradient(60% 34% at 4% 52%,#FFC4D6,transparent 72%),radial-gradient(64% 38% at 98% 68%,#B2D2FF,transparent 72%),radial-gradient(70% 36% at 24% 100%,#B2EACD,transparent 72%),#F1EEF4;transition:transform .7s var(--ease)}
.ws.nt[data-tab="1"]>.nt-mesh{transform:translate(-5%,1.5%)}.ws.nt[data-tab="2"]>.nt-mesh{transform:translate(-10%,-2%)}
.ws.nt :where(button:not(.btn)){color:inherit}.ws.nt button{font-family:inherit;-webkit-tap-highlight-color:transparent}
.ws.nt :is(button,input,textarea,select):focus-visible{outline:2.5px solid #5A43B5;outline-offset:2px}
.ws.nt .ws-body{display:block;position:static}
.ws.nt .ws-main{position:absolute;inset:0;padding:calc(126px + env(safe-area-inset-top)) var(--g) calc(104px + env(safe-area-inset-bottom));overflow-x:hidden;scroll-padding:130px 0 120px}
.ws.nt .ws-inner{max-width:none;margin:0;padding:0}
/* the bar at the top: questions frost under it */
.nt-top{position:absolute;top:0;left:0;right:0;height:calc(118px + env(safe-area-inset-top));z-index:5;pointer-events:none;opacity:0;transition:opacity .25s;background:rgba(255,255,255,.62);-webkit-backdrop-filter:blur(18px) saturate(1.7);backdrop-filter:blur(18px) saturate(1.7);box-shadow:inset 0 -1px 0 rgba(255,255,255,.9),0 12px 28px -24px rgba(50,40,110,.6)}
.ws.nt.sc .nt-top{opacity:1}
.ws.nt .ws-top{position:absolute;top:env(safe-area-inset-top);left:0;right:0;z-index:6;height:60px;margin:0;padding:8px 12px 0 12px;border:0;border-radius:0;background:none;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;gap:10px}
.ws.nt .ws-top>.grow{min-width:0}
.ws.nt .ws-top .bw-tt{font-size:17px;line-height:22px;font-weight:650;letter-spacing:-.01em}
.ws.nt .bw-tt .ka,.ws.nt[data-tab="0"]:not(.sc) .bw-tt .kb{display:none}.ws.nt[data-tab="0"]:not(.sc) .bw-tt .ka{display:inline}
.nt-all{color:var(--grn);background:linear-gradient(160deg,rgba(255,255,255,.8),rgba(154,227,188,.55))!important}.nt-all>.ax-ic{color:var(--grn)!important;width:22px!important;height:22px!important}
.ws.nt .ws-top #bw-s{font-size:13px;line-height:17px;color:var(--sub)}
.ws.nt .ws-top .ibtn[data-act=close],.nt-ib{width:44px;height:44px;flex:none;border:0;border-radius:50%;display:grid;place-items:center;padding:0;background:linear-gradient(#fff,rgba(255,255,255,.78));box-shadow:inset 0 1px #fff,0 0 0 1px rgba(40,36,80,.07),0 8px 16px -10px rgba(50,40,110,.5);transition:transform .15s,opacity .2s}
.nt-ib:active,.nt-go:active,.nt-q:active{transform:scale(.95)}
.nt-ib[disabled]{opacity:.38;box-shadow:inset 0 0 0 1px rgba(40,36,80,.1);background:rgba(255,255,255,.4)}
.ws.nt #bw-ta{display:flex;gap:8px}
.ws.nt .ws-rail{position:absolute;top:calc(64px + env(safe-area-inset-top));left:0;right:0;z-index:6;display:block;padding:0 var(--g);background:none;border:0;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;overflow:visible}
.nt-tabs{position:relative;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:4px;border-radius:999px;background:rgba(255,255,255,.5);box-shadow:inset 0 1px rgba(255,255,255,.95),inset 0 0 0 1px rgba(255,255,255,.6),0 10px 24px -18px rgba(50,40,110,.55)}
.nt-tabs>i{position:absolute;top:4px;bottom:4px;left:4px;width:calc((100% - 8px)/3);border-radius:999px;background:var(--ink);box-shadow:inset 0 1px rgba(255,255,255,.25),0 10px 18px -10px rgba(0,0,0,.6);transition:transform .5s cubic-bezier(.3,1.25,.5,1)}
.nt-tab{position:relative;height:38px;border:0;background:none;border-radius:999px;font-size:15px;font-weight:600;color:var(--sub)!important;display:flex;align-items:center;justify-content:center;gap:7px;padding:0;transition:color .3s}
.nt-tab.on{color:#fff!important}
.nt-tab b{min-width:20px;height:20px;padding:0 6px;border-radius:999px;font-size:12px;line-height:20px;font-weight:700;background:#FFD98A;color:#4A3200;font-variant-numeric:tabular-nums}
.nt-tab b:empty{display:none}
.nt-pg{display:flex;flex-direction:column;gap:20px;min-width:0;border:0;margin:0;padding:0}
.nt-pg.fwd{animation:ntF .34s var(--ease)}.nt-pg.back{animation:ntB .34s var(--ease)}
@keyframes ntF{from{transform:translateX(24px);opacity:0}}@keyframes ntB{from{transform:translateX(-24px);opacity:0}}
/* glass: a pane scrolls with the page and is not blurred, the colours behind it are already soft */
.nt-p{position:relative;border-radius:26px;background:linear-gradient(160deg,rgba(255,255,255,.76),rgba(255,255,255,.5));box-shadow:inset 0 1.5px #fff,inset 0 0 0 1px rgba(255,255,255,.6),inset 0 -1px rgba(80,70,150,.1),0 20px 38px -26px rgba(50,40,110,.5)}
.nt-h{font-size:17px;line-height:24px;font-weight:650;letter-spacing:-.01em;margin:0}
.nt-n{font-size:14px;line-height:20px;color:var(--sub)}.nt-n.w{color:var(--amb)}.nt-n.b{color:var(--red)}
/* the name of the test */
.nt-nm{padding:0 4px}
.nt-nm textarea{display:block;width:100%;margin:0;padding:0;border:0;background:none;outline:0!important;resize:none;overflow:hidden;font:700 27px/33px var(--font-display);letter-spacing:-.02em;color:var(--tx);caret-color:#5A43B5;field-sizing:content}
.nt-nm textarea::placeholder{color:rgba(40,36,80,.46)}
.nt-cs{display:flex;gap:8px;margin-top:12px;overflow-x:auto;scrollbar-width:none;margin-inline:calc(var(--g)*-1);padding:2px var(--g) 6px}
.nt-cs::-webkit-scrollbar{display:none}
.nt-ck{flex:none;display:inline-flex;align-items:center;gap:6px;height:38px;max-width:230px;padding:0 14px;border:0;border-radius:999px;font-size:14px;font-weight:600;background:rgba(255,255,255,.62);box-shadow:inset 0 1px #fff,inset 0 0 0 1px rgba(255,255,255,.55),0 8px 16px -13px rgba(50,40,110,.7);white-space:nowrap;transition:transform .15s,background .25s,color .25s}
.nt-ck>span{overflow:hidden;text-overflow:ellipsis}.nt-ck em{font-style:normal;color:var(--sub);font-weight:500}
.nt-ck.on{background:var(--ink);color:#fff!important}.nt-ck.on em{color:rgba(255,255,255,.75)}
.nt-ck.need{background:#FFE3A6;color:#4A3200!important}
.nt-ck .ax-ic{width:15px;height:15px}
/* the glass stack: a sheet for each file of the paper */
.nt-st{padding-top:4px}
.nt-ly{--in:0px;position:relative;display:flex;align-items:center;gap:12px;width:calc(100% - var(--in)*2);margin:0 var(--in);min-height:86px;padding:12px 20px 30px;border:0;border-radius:28px;text-align:left;overflow:hidden;isolation:isolate;background:none;box-shadow:0 -12px 24px -16px rgba(50,40,110,.42);transition:transform .2s var(--ease)}
.nt-ly::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:linear-gradient(165deg,rgba(255,255,255,.74),color-mix(in srgb,var(--a) 62%,transparent));box-shadow:inset 0 1.5px rgba(255,255,255,.98),inset 0 0 0 1px rgba(255,255,255,.62)}
.nt-ly:not(:last-child)::before{-webkit-mask:linear-gradient(#000 calc(100% - 40px),transparent calc(100% - 18px));mask:linear-gradient(#000 calc(100% - 40px),transparent calc(100% - 18px))}.nt-ly:last-child{box-shadow:0 -12px 24px -16px rgba(50,40,110,.42),0 24px 34px -28px rgba(50,40,110,.6)}
.nt-ly+.nt-ly{margin-top:-20px}.nt-ly:last-child{min-height:72px;padding-bottom:14px}
.nt-ly:nth-child(1){--in:16px}.nt-ly:nth-child(2){--in:12px}.nt-ly:nth-child(3){--in:8px}.nt-ly:nth-child(4){--in:4px}
.nt-ly:active{transform:translateY(-4px)}
.blu{--a:#D5E4FF;--b:#A9C8FF}.lav{--a:#E2DBFF;--b:#C2B2FF}.pnk{--a:#FFDCE6;--b:#FFB2C8}.yel{--a:#FFEDC2;--b:#FFD37A}.grn{--a:#D3F4E1;--b:#9AE3BC}
.nt-ly.has::before{background:radial-gradient(90% 120% at 0% 0%,rgba(255,255,255,.75),transparent 60%),linear-gradient(150deg,var(--a),color-mix(in srgb,var(--b) 92%,transparent))}
.nt-ly>span{min-width:0;flex:1}
.nt-ly b{display:block;font-size:16.5px;line-height:22px;font-weight:650;letter-spacing:-.01em}
.nt-ly small{display:block;font-size:13.5px;line-height:18px;color:#3F3C52;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nt-ly .v{flex:none;font:700 30px/34px var(--font-display);letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.nt-ly .v i{font-style:normal;font-size:16px;font-weight:600;letter-spacing:0;color:#3F3C52}
.nt-ly .ad{width:36px;height:36px;flex:none;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.75);box-shadow:inset 0 1px #fff,0 6px 12px -8px rgba(50,40,110,.6)}
.nt-ly::after{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 36%,rgba(255,255,255,.9) 50%,transparent 64%);transform:translateX(-110%);pointer-events:none}
.nt-ly.land{animation:ntL .46s var(--spr) both;animation-delay:var(--d)}
.nt-ly.land::after{animation:ntS .8s ease-out both;animation-delay:calc(var(--d) + .22s)}
@keyframes ntL{from{transform:translateY(26px) scale(.97)}}@keyframes ntS{to{transform:translateX(110%)}}
/* the answer sheet */
.nt-om{padding:16px 10px 14px;background:linear-gradient(160deg,rgba(255,250,251,.86),rgba(255,226,234,.6))}
.nt-oh{display:flex;align-items:baseline;gap:10px;padding:0 8px 10px}.nt-oh span{margin-left:auto;font-size:14px;font-weight:600;color:var(--red);font-variant-numeric:tabular-nums}
.nt-og{display:grid;grid-auto-flow:column;grid-template-columns:1fr 1fr;column-gap:12px}
.nt-or{display:flex;align-items:center;height:42px;border-radius:12px}
.nt-or:nth-child(odd){background:rgba(255,190,208,.24)}
.nt-or>span{width:30px;text-align:center;font-size:13px;font-weight:650;color:var(--red);font-variant-numeric:tabular-nums;flex:none}
.nt-or>button{flex:1;height:42px;border:0;background:none;padding:0;display:grid;place-items:center}
.nt-or i{width:27px;height:27px;border-radius:50%;border:1.5px solid #C06A58;color:var(--red);font-style:normal;font-size:12px;font-weight:600;display:grid;place-items:center;position:relative;overflow:hidden;transition:color .2s,border-color .2s}
.nt-or i::before{content:"";position:absolute;inset:-2px;border-radius:50%;background:#17151F;transform:scale(0);transition:transform .28s var(--spr)}
.nt-or .on i{border-color:#17151F;color:#fff}.nt-or .on i::before{transform:scale(1)}
.nt-or em{position:relative;font-style:normal}
.nt-or.df{box-shadow:inset 0 0 0 2px #B87900}
.nt-om.wave .on i::before{animation:ntK .3s var(--spr) both;animation-delay:var(--d)}@keyframes ntK{from{transform:scale(0)}}
.nt-op{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:12px -10px 0;padding:0 12px}
.nt-op button{flex:none;height:38px;padding:0 14px;border-radius:999px;border:0;background:rgba(255,255,255,.7);color:var(--red);font-size:13.5px;font-weight:650}.nt-op button.on{background:#17151F;color:#fff}
/* buttons */
.nt-go{display:flex;align-items:center;justify-content:center;gap:9px;flex:1;min-width:0;min-height:52px;border:0;border-radius:999px;background:linear-gradient(#2A2833,#0D0C12);color:#fff!important;font-size:16px;font-weight:650;padding:8px 18px;box-shadow:inset 0 1px rgba(255,255,255,.28),0 16px 26px -16px rgba(0,0,0,.75);transition:transform .15s,opacity .2s}
.nt-go.pub{background:linear-gradient(#21925A,#136B40)}.nt-go[disabled]{opacity:.4}
.nt-q{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;border:0;border-radius:999px;padding:8px 18px;font-size:15.5px;font-weight:650;background:linear-gradient(#fff,rgba(255,255,255,.8));box-shadow:inset 0 1px #fff,0 0 0 1px rgba(40,36,80,.08),0 8px 16px -11px rgba(50,40,110,.55);transition:transform .15s}
.nt-q.s,.nt-go.s{min-height:42px;font-size:14.5px;padding:6px 15px;flex:none}
.nt-q.red{color:var(--red)!important}
.nt-rw{display:flex;gap:10px}.nt-rw>.nt-q{flex:1}
.nt-dk{position:absolute;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:7;display:flex;align-items:center;gap:8px;padding:7px;border-radius:999px;background:rgba(255,255,255,.6);-webkit-backdrop-filter:blur(18px) saturate(1.7);backdrop-filter:blur(18px) saturate(1.7);box-shadow:inset 0 1.5px rgba(255,255,255,.95),inset 0 0 0 1px rgba(255,255,255,.6),0 24px 44px -22px rgba(50,40,110,.7);transition:transform .32s var(--ease),opacity .2s}
.nt-dk .nt-ib{width:52px;height:52px}
.nt-dk.up{border-radius:30px;flex-wrap:wrap}
.nt-dk #bp-prog{flex:0 0 100%;padding:10px 12px 6px}.nt-dk #bp-prog .progress{height:8px;border-radius:9px;background:rgba(40,36,80,.12)}.nt-dk #bp-prog .progress i{background:linear-gradient(90deg,#6B52C9,#21925A);border-radius:9px}.nt-dk #bp-st{margin-top:8px;font-size:14px;color:var(--sub)}
/* sheets */
.nt-lay{position:absolute;inset:0;z-index:20}
.nt-sc{position:absolute;inset:0;background:rgba(44,36,84,.3);animation:ax-fade .25s ease-out}
.nt-sh{position:absolute;left:0;right:0;bottom:0;max-height:calc(100% - 36px - env(safe-area-inset-top));display:flex;flex-direction:column;border-radius:32px 32px 0 0;background:rgba(251,249,255,.8);isolation:isolate;outline:0!important;box-shadow:inset 0 1.5px #fff,0 -24px 60px -30px rgba(40,30,90,.7);animation:ntU .38s var(--ease)}
.nt-sh::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;-webkit-backdrop-filter:blur(24px) saturate(1.6);backdrop-filter:blur(24px) saturate(1.6)}
@keyframes ntU{from{transform:translateY(100%)}}
.nt-lay.out .nt-sh{transform:translateY(105%);transition:transform .24s ease-in}.nt-lay.out .nt-sc{opacity:0;transition:opacity .24s}
.nt-hd{display:flex;align-items:center;gap:10px;padding:24px 16px 12px 20px;position:relative;touch-action:none}
.nt-hd::before{content:"";position:absolute;top:10px;left:50%;width:42px;height:5px;margin-left:-21px;border-radius:9px;background:rgba(40,36,80,.22)}
.nt-hd>div{flex:1;min-width:0}.nt-hd h2{font:700 22px/28px var(--font-display);letter-spacing:-.015em;margin:0}.nt-hd p{font-size:14px;line-height:20px;color:var(--sub);margin:2px 0 0}
.nt-bd{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:4px 16px 20px;display:flex;flex-direction:column;gap:16px}
.nt-bd>*{flex:none}
.nt-ft{display:flex;gap:10px;padding:10px 16px calc(14px + env(safe-area-inset-bottom))}.nt-ft:empty{display:none}
.nt-full .nt-sh{top:0;max-height:none;border-radius:0;background:none;overflow:hidden;overflow:clip}.nt-full .nt-sh::before{display:none}
.nt-full .nt-hd{padding:calc(8px + env(safe-area-inset-top)) 12px 8px;touch-action:auto;gap:8px}.nt-full .nt-hd::before{display:none}.nt-full .nt-hd h2{font:650 18px/24px var(--font)}.nt-full .nt-bd{padding-bottom:calc(110px + env(safe-area-inset-bottom))}
.ws.nt.lay .nt-top,.ws.nt.lay>.nt-dk{-webkit-backdrop-filter:none;backdrop-filter:none;background:rgba(255,255,255,.9)}
.ws.nt.lite :is(.nt-top,.nt-dk),.ws.nt.lite .nt-sh::before{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}.ws.nt.lite :is(.nt-top,.nt-dk){background:rgba(255,255,255,.95)}.ws.nt.lite .nt-lay:not(.nt-full) .nt-sh{background:#F7F4FC}
/* rows */
.nt-r{position:relative;display:flex;align-items:center;gap:12px;min-height:58px;padding:9px 18px;font-size:16px;font-weight:550;width:100%;text-align:left;border:0;background:none}
.nt-r+.nt-r,.nt-r+.nt-x,.nt-x+.nt-r,.nt-ln{border-top:1px solid rgba(40,36,80,.09)}
.nt-r>span:first-of-type{min-width:0}
.nt-r .v{margin-left:auto;min-width:0;flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--sub);font-weight:500}
.nt-r>.ax-ic{color:var(--sub);width:18px;height:18px;flex:none}
.nt-r small{display:block;font-size:13.5px;font-weight:450;color:var(--sub);line-height:18px;margin-top:1px}
.nt-r select,.nt-ty select{position:absolute;inset:0;width:100%;height:100%;opacity:0;font-size:16px}
.nt-r .t{flex:1;min-width:0;border:0;background:none;outline:0!important;text-align:right;font-size:16px;font-weight:500;padding:0;height:40px;color:var(--tx);-moz-appearance:textfield;appearance:textfield}.nt-r .t::-webkit-inner-spin-button{display:none}
.ws.nt .nt-r label.sw{display:flex;width:100%;align-items:center;gap:12px;background:none;padding:0;border-radius:0}
.nt-r label.sw>span{order:1;flex:1;min-width:0;display:block}.nt-r label.sw>i{order:2;width:48px;height:30px;border-radius:999px}
.nt-r label.sw>i::after{top:3px;left:3px;width:24px;height:24px;transition:transform .35s var(--spr)}.nt-r label.sw input:checked+i::after{transform:translateX(18px)}
.nt-x{padding:12px 18px 16px}.nt-x .nt-r{padding:0;min-height:44px;border:0}
.nt-g{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:7px}
.nt-g button,.nt-sg button{min-height:44px;border-radius:14px;border:0;background:rgba(40,36,80,.07);font-size:14px;line-height:17px;font-weight:600;padding:4px;transition:background .25s,color .25s,transform .15s}
.nt-g button.on{background:var(--ink);color:#fff}.nt-g button:active{transform:scale(.94)}
.nt-sp{display:flex;align-items:center;gap:2px;margin-left:auto;background:rgba(40,36,80,.07);border-radius:16px;padding:3px}
.nt-sp button{width:42px;height:42px;border:0;border-radius:13px;background:#fff;box-shadow:0 2px 5px -1px rgba(40,36,80,.2);display:grid;place-items:center}
.nt-sp input{width:58px;height:42px;border:0;background:none;outline:0!important;text-align:center;font-size:17px;font-weight:650;padding:0;color:var(--tx);font-variant-numeric:tabular-nums;-moz-appearance:textfield;appearance:textfield}.nt-sp input::-webkit-inner-spin-button{display:none}
.nt-pop{animation:ntO .32s var(--spr)}@keyframes ntO{from{transform:scale(.8)}}
/* English | Hindi and other switches */
.nt-sg{position:relative;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);padding:4px;border-radius:18px;background:rgba(255,255,255,.42);box-shadow:inset 0 0 0 1px rgba(255,255,255,.55),inset 0 1px 3px rgba(50,40,110,.14)}
.nt-sg>i{position:absolute;top:4px;bottom:4px;left:4px;width:calc((100% - 8px)/var(--n,2));border-radius:14px;background:#fff;box-shadow:0 6px 14px -6px rgba(50,40,110,.5);transform:translateX(calc(100%*var(--at,0)));transition:transform .42s cubic-bezier(.3,1.25,.5,1)}
.nt-sg button{position:relative;background:none;font-size:15px;color:var(--sub)}.nt-sg button.on{color:var(--tx)}.nt-sg small{font-size:13px;font-weight:600;margin-left:6px;color:inherit}
/* paste box, tray */
.nt-pa textarea,.nt-in{display:block;width:100%;border:0;border-radius:18px;background:rgba(255,255,255,.82);box-shadow:inset 0 0 0 1.5px rgba(90,80,150,.2);outline:0!important;resize:none;padding:13px 15px;font:inherit;font-size:16px;line-height:26px;color:var(--tx);transition:box-shadow .25s}
.nt-pa textarea{height:148px}.nt-pa textarea::placeholder,.nt-in::placeholder{color:#706D82}.nt-pa textarea:focus,.nt-in:focus{box-shadow:inset 0 0 0 2px #5A43B5}
.nt-in[lang=hi]{line-height:28px}
.nt-ty{position:relative;display:grid;grid-template-columns:6px minmax(0,1fr) auto 40px;gap:0 12px;align-items:center;padding:11px 8px 11px 14px;border-radius:22px;background:linear-gradient(160deg,rgba(255,255,255,.88),color-mix(in srgb,var(--a) 70%,transparent));box-shadow:inset 0 1.5px #fff,inset 0 0 0 1px rgba(255,255,255,.6),0 14px 26px -22px rgba(50,40,110,.6);animation:ntL .4s var(--spr) both}
.nt-ty>s{grid-row:1/9;align-self:stretch;border-radius:9px;background:var(--b);text-decoration:none}
.nt-ty.un{--a:#FFF0D0;--b:#E0A21C}
.nt-ty label{position:relative;display:flex;align-items:center;gap:4px;font-size:16.5px;line-height:24px;font-weight:650}.nt-ty label .ax-ic{width:16px;height:16px;color:var(--sub)}
.nt-ty>b{font:700 26px/30px var(--font-display);text-align:right;font-variant-numeric:tabular-nums;grid-column:3;grid-row:1/3}
.nt-ty p{grid-column:2/4;margin:0 0 2px;font-size:14px;line-height:20px;color:var(--amb);font-weight:550;overflow-wrap:anywhere}
.nt-ty .se{grid-column:2;border:0;background:none;padding:3px 0;min-height:34px;text-align:left;font-size:14px;line-height:19px;color:#5A43B5!important;font-weight:600;overflow-wrap:anywhere}
.nt-ty .rm{grid-column:4;grid-row:1/3;width:40px;height:44px;border:0;background:none;display:grid;place-items:center;color:var(--sub)!important}
.nt-ra{display:flex;gap:12px;width:100%;padding:13px 16px;border:0;background:none;text-align:left;align-items:flex-start}.nt-ra>i{width:22px;height:22px;flex:none;margin-top:1px;border-radius:50%;box-shadow:inset 0 0 0 2px #8D89A3;transition:box-shadow .2s}.nt-ra.on>i{box-shadow:inset 0 0 0 7px #5A43B5}.nt-ra b{display:block;font-size:16px;line-height:24px;font-weight:600}.nt-ra small{display:block;font-size:14px;line-height:20px;color:var(--sub)}
/* mistakes */
.nt-mk{overflow:hidden}.nt-mk>header{display:flex;align-items:center;gap:10px;padding:16px 18px 8px}.nt-mk>header i{width:10px;height:10px;border-radius:50%;background:#D8452B;flex:none}.nt-mk.look>header i{background:#E0A21C}.nt-mk.tip>header i{background:#8D89A3}.nt-mk>header b{margin-left:auto;font:700 20px/24px var(--font-display);font-variant-numeric:tabular-nums}
.nt-f{display:flex;align-items:center;gap:4px;padding:0 8px 0 0}.nt-f+.nt-f{border-top:1px solid rgba(40,36,80,.08)}
.nt-f>.o{flex:1;min-width:0;display:grid;grid-template-columns:40px minmax(0,1fr);gap:2px 8px;border:0;background:none;text-align:left;padding:12px 4px 12px 18px;min-height:52px;align-items:baseline}
.nt-f .o b{font:700 19px/22px var(--font-display);font-variant-numeric:tabular-nums}.nt-f .o span{font-size:15px;line-height:21px;overflow-wrap:anywhere}
.nt-f .o small{grid-column:2;font-size:13.5px;line-height:19px;color:var(--sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nt-f .k{width:44px;height:44px;flex:none;border:0;background:none;border-radius:50%;display:grid;place-items:center;color:var(--sub)!important}
.nt-fx{display:flex;flex-wrap:wrap;gap:8px;padding:0 14px 14px 66px}
.nt-f.w0>.o{grid-template-columns:minmax(0,1fr)}.nt-f.w0 .o small{grid-column:1}
.nt-nu{display:flex;flex-wrap:wrap;gap:8px;padding:4px 16px 16px}.nt-nu button{min-width:48px;height:44px;border:0;border-radius:14px;background:rgba(255,255,255,.8);box-shadow:inset 0 0 0 1px rgba(40,36,80,.08);font-size:16px;font-weight:650;font-variant-numeric:tabular-nums}
.nt-mk>.m{width:100%;min-height:46px;border:0;border-top:1px solid rgba(40,36,80,.08);background:none;font-size:14.5px;font-weight:650;color:#5A43B5!important}
.nt-gone{animation:ntG .26s var(--ease) both}@keyframes ntG{to{transform:scale(.92);opacity:0}}
.nt-ok{text-align:center;padding:34px 22px 28px}.nt-ok .c{width:74px;height:74px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;color:#fff;background:linear-gradient(#2FAA6B,#17774A);box-shadow:inset 0 1.5px rgba(255,255,255,.55),0 18px 30px -16px rgba(23,97,60,.8);animation:ntO .5s var(--spr)}.nt-ok .c .ax-ic{width:36px;height:36px;stroke-width:2.6}.nt-ok h2{font:700 24px/30px var(--font-display);margin:0 0 6px}
/* all questions */
.nt-fi{position:relative;flex:1;min-width:0}.nt-fi>.ax-ic{position:absolute;left:16px;top:14px;color:var(--sub);z-index:1}.nt-fi input{padding-left:46px;height:48px;border-radius:999px}
.ws.nt .bq-list{margin-top:0;gap:14px}.ws.nt #bq-list>.bq-pg:first-child{display:none}
.ws.nt .qcard{padding:18px;border-radius:26px;display:block;border:0;background:linear-gradient(160deg,rgba(255,255,255,.76),rgba(255,255,255,.5));box-shadow:inset 0 1.5px #fff,inset 0 0 0 1px rgba(255,255,255,.6),0 20px 38px -28px rgba(50,40,110,.5);content-visibility:auto;contain-intrinsic-size:auto 260px}
.ws.nt .qcard.bad{box-shadow:inset 0 1.5px #fff,inset 0 0 0 2px #F0BE58,0 20px 38px -28px rgba(50,40,110,.5)}.ws.nt .qcard.sel{box-shadow:inset 0 0 0 2.5px var(--ink)}.ws.nt .qcard.flash{box-shadow:0 0 0 3px #5A43B5}
.ws.nt .qcard .qn{position:absolute;left:18px;top:17px;width:auto;height:30px;min-width:30px;background:none;color:var(--tx);font:700 22px/30px var(--font-display);display:block}
.ws.nt .qcard .qck{position:absolute;right:62px;top:20px;margin:0;z-index:1;width:26px;height:26px}
.ws.nt .qcard .bq-meta{padding-left:46px;min-height:32px;margin-bottom:10px}.ws.nt .qcard .qt{font-size:16px;line-height:26px;font-weight:500}
.ws.nt .qcard .opts{margin-top:12px;display:grid;grid-template-columns:1fr;gap:3px}.ws.nt .qcard .opts:not(:has(img)):not(.lng){grid-template-columns:1fr 1fr}
.ws.nt .qcard button.op{display:flex;align-items:center;gap:10px;min-height:46px;padding:5px 10px 5px 6px;border:0;border-radius:16px;background:none;font-size:15px;line-height:20px}
.ws.nt .qcard button.op>b{width:30px;height:30px;flex:none;border-radius:50%;border:1.5px solid rgba(40,36,80,.3);display:grid;place-items:center;font-size:13px;font-weight:650;color:var(--sub);background:none;padding:0;margin:0;transition:background .25s,color .25s}
.ws.nt .qcard button.op.key{background:rgba(154,227,188,.5);font-weight:600;color:#0F4F2F}.ws.nt .qcard button.op.key>b{background:#1F8A52;border-color:#1F8A52;color:#fff}.ws.nt .qcard button.op>.ax-ic{display:none}
.ws.nt .qcard .qx{border:0;border-radius:16px;background:rgba(255,237,194,.5);color:#33303F;font-size:14px;line-height:21px;max-height:96px;overflow:hidden;-webkit-mask:linear-gradient(#000 60%,transparent);mask:linear-gradient(#000 60%,transparent)}.ws.nt .qcard .qx b{color:var(--amb);font-size:13px;letter-spacing:0;text-transform:none}
.ws.nt .qcard .pill{font-size:12.5px}
.ws.nt .bq-bulk{position:fixed;left:12px;right:12px;bottom:calc(92px + env(safe-area-inset-bottom));border-radius:26px;padding:12px 14px;font-size:14px;background:rgba(253,252,255,.98);box-shadow:inset 0 1.5px #fff,0 20px 40px -20px rgba(50,40,110,.7);-webkit-backdrop-filter:none;backdrop-filter:none}.ws.nt .bq-bulk .btn{--h:42px;font-size:14px;border-radius:999px}.ws.nt .qcard .qck input,.ws.nt .qcard input.qck{accent-color:#17151F}
.ws.nt #bq-list .card{background:none;border:0;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none}
/* question editor */
.nt-fl{display:flex;flex-direction:column;gap:8px}.nt-fl>label,.nt-lb{display:flex;align-items:center;gap:8px;font-size:15px;line-height:22px;font-weight:650;padding:0 4px;min-height:24px}
.nt-lb button{margin-left:auto;border:0;background:none;color:#5A43B5!important;font-size:14.5px;font-weight:650;min-height:40px;padding:0 4px;display:flex;align-items:center;gap:6px}.nt-lb button .ax-ic{width:17px;height:17px}
.nt-in{field-sizing:content}.nt-in.q{min-height:104px}.nt-in.mk{box-shadow:inset 0 0 0 2.5px #E0A21C}
.nt-en{font-size:14px;line-height:21px;color:var(--sub);padding:0 6px;white-space:pre-wrap;max-height:88px;overflow:auto}
.nt-eo{display:grid;grid-template-columns:48px minmax(0,1fr) 40px;gap:4px 6px;align-items:start}
.nt-eo>button.b{width:46px;height:46px;margin-top:3px;border-radius:50%;border:0;background:#fff;box-shadow:inset 0 0 0 1.5px rgba(40,36,80,.28),0 6px 12px -9px rgba(50,40,110,.6);font-size:16px;font-weight:700;color:var(--sub)!important;transition:background .25s,color .25s,transform .2s var(--spr)}
.nt-eo>button.b.on{background:linear-gradient(#2FAA6B,#17774A);color:#fff!important;box-shadow:inset 0 1px rgba(255,255,255,.5),0 8px 14px -8px rgba(23,97,60,.8);transform:scale(1.04)}
.nt-eo>button.p{width:40px;height:52px;border:0;background:none;display:grid;place-items:center;color:var(--sub)!important}
.nt-eo :is(.nt-en,.nt-im,.mkn){grid-column:2/4}.nt-eo>textarea{grid-column:2;grid-row:1}.nt-eo>button.p,.nt-eo>span{grid-column:3;grid-row:1}.mkn{padding:0 6px;font-weight:600}
.nt-im{position:relative;border-radius:18px;background:#fff;padding:8px;box-shadow:inset 0 0 0 1px rgba(40,36,80,.1);justify-self:start;align-self:flex-start;max-width:100%}.nt-im img{display:block;max-width:100%;max-height:200px;border-radius:12px}.nt-im button{position:absolute;right:6px;top:6px;width:36px;height:36px;border:0;border-radius:50%;background:rgba(20,18,30,.78);color:#fff!important;display:grid;place-items:center}
.nt-bn{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border-radius:22px;background:linear-gradient(160deg,#FFF6E0,#FFE6B3);box-shadow:inset 0 1.5px #fff,0 14px 26px -22px rgba(110,74,0,.7);font-size:15px;line-height:21px;font-weight:550;color:#4A3200}.nt-bn.must{background:linear-gradient(160deg,#FFEDE8,#FFD0C4);color:#6E2211}.nt-bn div{display:flex;flex-wrap:wrap;gap:8px}
/* as a student */
.nt-pv .nt-sh{background:#fff}.nt-pv .q{font-size:17px;line-height:28px;white-space:pre-wrap;overflow-wrap:anywhere}.nt-pv img{max-width:100%;border-radius:12px;align-self:flex-start}
.nt-po{display:flex;align-items:center;gap:14px;padding:12px 14px;border-radius:16px;box-shadow:inset 0 0 0 1.5px #DEDCE8;font-size:16px;line-height:24px;transition:box-shadow .25s,background .25s}.nt-po b{width:32px;height:32px;flex:none;border-radius:50%;display:grid;place-items:center;box-shadow:inset 0 0 0 1.5px #A7A3BA;font-size:14px}.nt-po.on{background:#E7F7EE;box-shadow:inset 0 0 0 2px #1F8A52}.nt-po.on b{background:#1F8A52;color:#fff;box-shadow:none}
/* publish */
.nt-tk{overflow:hidden;padding:20px 22px 18px;background:radial-gradient(80% 120% at 0% 0%,rgba(255,255,255,.85),transparent 62%),linear-gradient(135deg,rgba(213,228,255,.9),rgba(226,219,255,.86) 45%,rgba(255,220,230,.86))}
.nt-tk h2{font:700 25px/31px var(--font-display);letter-spacing:-.02em;margin:0;overflow-wrap:anywhere}.nt-tk p{margin:4px 0 0;font-size:14.5px;line-height:21px;color:#3F3C52}
.nt-3{display:grid;grid-template-columns:repeat(3,auto);justify-content:space-between;margin-top:18px}.nt-3 span{font-size:13.5px;line-height:18px;color:#3F3C52}.nt-3 b{display:block;font:700 25px/30px var(--font-display);letter-spacing:-.02em;color:var(--tx);font-variant-numeric:tabular-nums}
.ws.nt .nt-dt .fld{display:flex;flex-direction:row;flex-wrap:nowrap;align-items:center;gap:12px;min-height:58px;padding:6px 18px;margin:0;position:relative}.ws.nt .nt-dt .fld+.fld{border-top:1px solid rgba(40,36,80,.09)}
.nt-dt+.nt-r{border-top:1px solid rgba(40,36,80,.09)}.ws.nt .nt-dt .fld>label{margin:0;font-size:16px;font-weight:550;color:var(--tx);flex:none;display:block}.ws.nt .nt-dt .fld>.hint{display:none}.ws.nt .nt-dt .fld>:not(label):not(input){margin-left:auto;min-width:0}
.ws.nt .nt-dt .dtf{border:0;background:none;box-shadow:none;height:46px;padding:0;gap:4px;width:auto;max-width:100%;margin-left:auto;font-size:15.5px;font-weight:550;color:#5A43B5;-webkit-backdrop-filter:none;backdrop-filter:none}.ws.nt .nt-dt .dtf>.ax-ic{display:none}.ws.nt .nt-dt .dtf .v{text-align:right}.ws.nt .nt-dt .dtf .ph{color:var(--sub)!important;opacity:1}
.nt-iss i{width:10px;height:10px;border-radius:50%;background:#E0A21C;flex:none}.nt-iss.bad i{background:#D8452B}.nt-iss .ax-ic{margin-left:auto}
.nt-tl{padding:2px 18px 18px}.nt-tl div{position:relative;padding:0 0 18px 26px;font-size:14.5px;line-height:21px;color:#33303F}.nt-tl div:last-child{padding-bottom:0}.nt-tl div::before{content:"";position:absolute;left:1px;top:5px;width:12px;height:12px;border-radius:50%;background:#fff;box-shadow:inset 0 0 0 2.5px #8D89A3;z-index:1}.nt-tl div.on::before{background:#1F8A52;box-shadow:none}.nt-tl div:not(:last-child)::after{content:"";position:absolute;left:6px;top:12px;bottom:-6px;width:2px;background:rgba(40,36,80,.14)}.nt-tl b{display:block;font-weight:650;color:var(--tx)}.nt-tl small{display:block;font-size:14px;color:var(--sub)}
.nt-fo>.nt-r .c{margin-left:auto;transition:transform .35s var(--ease)}.nt-fo.open>.nt-r .c{transform:rotate(180deg)}.nt-fo>div{display:none}.nt-fo.open>div{display:block;animation:ntN .34s var(--ease)}@keyframes ntN{from{transform:translateY(-8px);opacity:0}}
/* menus and small windows of the app over this page: the same glass */
body.nt-on .pop{border-radius:24px;padding:8px;border:0;background:rgba(252,250,255,.82);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);box-shadow:inset 0 1.5px #fff,inset 0 0 0 1px rgba(255,255,255,.7),0 30px 60px -24px rgba(50,40,110,.7);transform-origin:80% 0;animation:ntM .26s var(--ease,ease-out)}@keyframes ntM{from{transform:scale(.9);opacity:0}}
body.nt-on .pop :is(button,a){min-height:46px;font-size:15.5px;border-radius:16px;padding-inline:14px}
body.nt-on .ov{background:rgba(44,36,84,.32);-webkit-backdrop-filter:none;backdrop-filter:none}
body.nt-on .ov .modal{border:0;background:rgba(251,249,255,.86);-webkit-backdrop-filter:blur(24px) saturate(1.6);backdrop-filter:blur(24px) saturate(1.6);box-shadow:inset 0 1.5px #fff,0 -24px 60px -30px rgba(40,30,90,.7)}
body.nt-on .ov.sheetable .modal{border-radius:32px 32px 0 0}body.nt-on .ov .modal :is(.m-h,.m-f){background:none;border-color:rgba(40,36,80,.09)}
body.nt-on #ax-toasts{bottom:calc(94px + env(safe-area-inset-bottom))}body.nt-on .toast:not(:last-child){display:none}body.nt-on .toast{border:0;border-radius:22px;padding:11px 14px;font-size:14.5px;background:rgba(253,252,255,.94);box-shadow:inset 0 1.5px #fff,0 20px 40px -20px rgba(50,40,110,.7)}body.nt-on .toast .ta{min-height:40px;font-size:14.5px}
/* published: the sheets close into one test, and the stamp lands on it */
.nt-en2{min-height:calc(100dvh - 250px);display:flex;flex-direction:column;justify-content:center;gap:22px}
.nt-se{position:relative;padding-top:56px}.nt-se>.nt-tk{z-index:6;animation:ntL .5s .5s var(--spr) backwards}
.nt-se>u{position:absolute;left:var(--in);right:var(--in);top:calc(var(--i)*11px);height:110px;border-radius:28px;background:linear-gradient(150deg,var(--a),var(--b));box-shadow:inset 0 1.5px rgba(255,255,255,.95),0 -10px 20px -16px rgba(50,40,110,.4);animation:ntC .48s var(--spr) both;animation-delay:calc(var(--i)*60ms)}@keyframes ntC{from{transform:translateY(calc((5 - var(--i))*-34px)) scale(.94);opacity:0}}
.nt-se>.nt-tk{padding-bottom:62px!important;background:radial-gradient(80% 120% at 0% 0%,#fff,transparent 62%),linear-gradient(135deg,#DDE9FF,#E6E0FF 45%,#FFE0EA)}.nt-stp{position:absolute;right:12px;bottom:-58px;z-index:8;width:112px;height:112px;border-radius:50%;border:3px solid #17774A;color:#17774A;display:grid;place-items:center;font:700 17px/20px var(--font-display);transform:rotate(-14deg);background:rgba(255,255,255,.82);box-shadow:inset 0 0 0 4px transparent,inset 0 0 0 5.5px #17774A,0 16px 26px -16px rgba(23,97,60,.7);animation:ntZ .42s .95s cubic-bezier(.2,1.3,.4,1) both}@keyframes ntZ{from{transform:rotate(8deg) scale(2.4);opacity:0}}
@media (max-width:374px){.ws.nt{--g:12px}.nt-or>span{width:24px}.nt-or i{width:24px;height:24px}.nt-og{column-gap:6px}.nt-om{padding-inline:6px}.nt-nm textarea{font-size:24px;line-height:30px}.nt-ly .v{font-size:26px}.nt-dk .nt-q{padding-inline:13px}.nt-dk .nt-go{padding-inline:12px}.nt-fx{padding-left:20px}}
@media (prefers-reduced-motion:reduce){.ws.nt *,.ws.nt *::before,.ws.nt *::after{animation-duration:.01ms!important;animation-delay:0s!important;transition-duration:.01ms!important}}
`);

/* ---------- small parts ---------- */
const m = () => X.B.meta, ro = () => X.B.ro, dis = () => ro() ? raw('disabled') : '', $ = s => X.WS && X.WS.querySelector(s);
const hm = n => { n = +n || 0; const a = Math.floor(n / 60), b = n % 60; return a && b ? a + ' h ' + b : a ? a + ' h' : b + ' min'; };
const runs = a => { const o = []; a.forEach(n => { const l = o[o.length - 1]; if (l && l[1] === n - 1) l[1] = n; else o.push([n, n]); }); return o.slice(0, 5).map(x => x[0] === x[1] ? x[0] : x[0] + '–' + x[1]).join(', ') + (o.length > 5 ? ' and more' : ''); };
const swr = (name, label, hint) => h`<div class="nt-r"><label class="sw"><input type="checkbox" data-m="${name}" ${m()[name] ? raw('checked') : ''}><i></i><span>${label}<small>${hint}</small></span></label></div>`;
const seg = (act, on, list) => h`<div class="nt-sg" role="group" style="--n:${list.length};--at:${Math.max(0, list.findIndex(x => x[0] === on))}"><i></i>${join(list, x => h`<button type="button" class="${x[0] === on ? 'on' : ''}" data-act="${act}" data-v="${x[0]}" aria-pressed="${x[0] === on}">${x[1]}${x[2] ? h`<small>${x[2]}</small>` : ''}</button>`)}</div>`;
const slide = (el, i) => { const s = el.closest('.nt-sg'); s.style.setProperty('--at', i); s.querySelectorAll('button').forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', k === i); }); };
const ico = (a, ic, label, extra) => h`<button type="button" class="nt-ib" data-act="${a}" aria-label="${label}" ${extra || ''}>${icon(ic, 20)}</button>`;
// "Undo" names what it takes back
const change = (note, hi) => { X.B.note = note; X.dirty(true); if (hi) X.dirtyHi(); };
let was = null, wave = -1, pg = 0, land = null, fc = null, solLang = 'en';
// the findings of the open test, worked out once for each change
const finds = () => { if (!fc || fc.b !== X.B || fc.v !== X.B.rev) fc = { b: X.B, v: X.B.rev, r: look(X.B.Q) }; return fc.r; };
// “It’s fine” is remembered on this phone for each test, by the text of the question: it stays when questions move, and comes back when the text changes
const OK = 'cx_tb_fine', okAll = () => AX.ls.get(OK, {}) || {}, okId = () => { const b = X.B, id = b.id || b.key; if (b.okk && b.okk !== id) { const o = okAll(); if (o[b.okk]) { o[id] = o[b.okk]; delete o[b.okk]; AX.ls.set(OK, o); } } return (b.okk = id); },   // a published test keeps the marks of its draft
   okSig = (f, Q) => { const t = f.i >= 0 && !f.whole && Q[f.i] ? Q[f.i].q : ''; let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0; return C.okKey(f) + '|' + f.h + '|' + h.toString(36); };
const look = Q => { const a = okAll()[okId()], st = new Set((a && a.l) || []); const F = C.run(Q); return st.size ? F.filter(f => !st.has(okSig(f, Q))) : F; };
const okSet = (sig, on) => { const o = okAll(), id = okId(), l = ((o[id] && o[id].l) || []).filter(x => x !== sig); if (on) l.push(sig); o[id] = { l: l.slice(-300), t: Date.now() }; Object.keys(o).sort((a, b) => o[b].t - o[a].t).slice(40).forEach(k => { delete o[k]; }); AX.ls.set(OK, o); fc = null; };
const real = () => finds().filter(f => f.lv !== 'tip');

/* ---------- sheets over the page ---------- */
const lays = [], topLay = () => lays[lays.length - 1];
function lay(o) {   // o: {cls, title, sub, head, body(), foot(), close(), label}
  const el = document.createElement('div'); el.className = 'nt-lay ' + (o.cls || ''); const full = /nt-full/.test(o.cls || '');
  el.innerHTML = AX.html(h`<div class="nt-sc" data-act="ntx"></div><section class="nt-sh" role="dialog" aria-modal="true" tabindex="-1" aria-label="${o.label || ''}">${full && !/nt-pv/.test(o.cls) ? raw('<div class="nt-mesh"></div>') : ''}<div class="nt-hd"></div><div class="nt-bd"></div><div class="${full ? 'nt-dk' : 'nt-ft'}"></div></section>`);
  const it = { el, o, draw(keep) { const b = el.querySelector('.nt-bd'), y = b.scrollTop, r = o.draw(); AX.set(el.querySelector('.nt-hd'), r.head || h`<div><h2>${r.title}</h2>${r.sub ? h`<p>${r.sub}</p>` : ''}</div>${ico('ntx', 'x', 'Close')}`); AX.set(b, r.body); const f = el.querySelector('.nt-sh').lastElementChild; AX.set(f, r.foot || ''); if (full) f.classList.toggle('hide', !r.foot); b.scrollTop = keep === false ? 0 : y; fitAll(el); if (o.after) o.after(el); },
    close() { const i = lays.indexOf(it); if (i < 0) return; if (o.leave) o.leave(); lays.splice(i, 1); el.classList.add('out'); setTimeout(() => el.remove(), calm() ? 0 : 250); if (X.WS) X.WS.classList.toggle('lay', lays.length > 0); if (o.closed) o.closed(); } };
  lays.push(it); X.WS.appendChild(el); X.WS.classList.add('lay'); it.draw(); if (!full) pull(it); el.querySelector('.nt-sh').focus({ preventScroll: true }); return it;
}
// pull a sheet down by its head to close it
function pull(it) {
  const hd = it.el.querySelector('.nt-hd'), sh = it.el.querySelector('.nt-sh'); let y0 = null, d = 0;
  hd.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; y0 = e.clientY; d = 0; hd.setPointerCapture(e.pointerId); });
  hd.addEventListener('pointermove', e => { if (y0 == null) return; d = Math.max(0, e.clientY - y0); sh.style.transition = 'none'; sh.style.transform = 'translateY(' + d + 'px)'; });
  const end = () => { if (y0 == null) return; y0 = null; sh.style.transition = 'transform .28s cubic-bezier(.22,1,.36,1)'; sh.style.transform = ''; if (d > 90) { sh.style.transition = ''; it.close(); } };
  hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', end);
}
// left / right on a full page: the next or the previous question
function swipe(el, go) { let x = 0, y = 0, on = false; el.addEventListener('touchstart', e => { on = e.touches.length === 1 && !e.target.closest('.nt-cs,.nt-op'); x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true }); el.addEventListener('touchend', e => { if (!on) return; on = false; const t = e.changedTouches[0], dx = t.clientX - x, dy = t.clientY - y; if (Math.abs(dx) > 80 && Math.abs(dy) < 45 && !String(getSelection())) go(dx < 0 ? 1 : -1); }, { passive: true }); }
const grows = !!(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'));
const fit = t => { if (grows) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }, fitAll = r => { if (!grows) r.querySelectorAll('.nt-nm textarea,textarea.nt-in').forEach(fit); };

/* ---------- Paper ---------- */
const nq = () => X.B.Q.length, cnt = f => X.B.Q.filter(f).length;
function stateOf(k) {   // what a sheet of the stack says
  const t = X.stats(), n = t.n;
  if (k.k === 'q' && k.l === 'en') { const s = X.secList().filter(x => x.name); return { n, s: n ? (s.length ? s.map(x => x.name + ' ' + x.n).join(', ') : 'No subjects set') : k.ph }; }
  if (k.k === 'q') return t.hiAny ? { n: t.hiDone, of: n, s: t.hiMiss ? 'Missing in question ' + runs(X.B.Q.map((q, i) => X.hiOk(q) ? 0 : i + 1).filter(Boolean)) : 'Every question has Hindi' } : { n: 0, s: k.ph };
  if (k.k === 'key') { const c = X.keyCount(), d = X.hiDiff().length, hn = X.hkN(); if (k.side) return { n: hn, s: '' }; return { n: c, of: n, s: d ? fmt.plural(d, 'answer') + (d === 1 ? ' differs' : ' differ') + ' in the Hindi key' : c && c < n ? 'No answer for ' + runs(X.B.Q.map((q, i) => q.answer == null ? i + 1 : 0).filter(Boolean)) : c ? (hn ? 'Same as the Hindi key' : 'Every question has an answer') : k.ph }; }
  const c = cnt(X.hasSol(k.l === 'hi')); return { n: c, of: n, s: c ? (c < n ? 'Missing for ' + runs(X.B.Q.map((q, i) => X.hasSol(k.l === 'hi')(q) ? 0 : i + 1).filter(Boolean)) : 'Every question has one') : k.ph };
}
function stack() {
  let d = 0; return h`<div class="nt-st" id="nt-st">${join(KIND.filter(k => !k.side), (k, i) => { const s = stateOf(k), ld = land && land.has(k.k + k.l); return h`<button type="button" class="nt-ly ${k.c} ${s.n ? 'has' : ''} ${ld ? 'land' : ''}" style="--d:${ld ? (d++) * 80 : 0}ms" data-act="ntlay" data-i="${i}" data-ly="${k.k + k.l}"><span><b>${k.t}</b><small>${s.s}</small></span>${s.n ? h`<span class="v" style="flex:none">${s.n}${s.of && s.of !== s.n ? h`<i>/${s.of}</i>` : ''}</span>` : h`<span class="ad" style="flex:none">${icon('plus', 18)}</span>`}</button>`; })}</div>`;
}
const PER = 40;
function omr() {
  const Q = X.B.Q, n = Q.length, pages = Math.max(1, Math.ceil(n / PER)); pg = Math.min(pg, pages - 1); if (!n) return '';
  const a = pg * PER, part = Q.slice(a, a + PER), df = new Set(X.hiDiff()), w = wave === pg; wave = -1; const hi = false;
  return h`<section class="nt-p nt-om ${w ? 'wave' : ''}" id="nt-om"><div class="nt-oh"><h3 class="nt-h">Answer sheet</h3><span id="nt-oc">${X.keyCount()} of ${n}</span></div>
    <div class="nt-og" style="grid-template-rows:repeat(${Math.ceil(part.length / 2)},auto)">${join(part, (q, k) => { const i = a + k; return h`<div class="nt-or ${df.has(i) ? 'df' : ''}" data-om="${i}" style="--d:${w ? Math.min(900, k * 18) + 160 : 0}ms"><span>${i + 1}</span>${join(N4, j => h`<button type="button" class="${q.answer === j ? 'on' : ''}" data-act="ntb" data-i="${i}" data-j="${j}" ${dis()} aria-label="Question ${i + 1}, answer ${L[j]}"><i><em>${hi ? HI_L[j] : L[j]}</em></i></button>`)}</div>`; })}</div>
    ${df.size ? h`<p class="nt-n w" style="padding:12px 8px 0">The Hindi key is different for ${runs([...df].map(i => i + 1))}. Tap the correct bubble there.</p>` : ''}
    ${pages > 1 ? h`<div class="nt-op">${join([...Array(pages)], (x, i) => h`<button type="button" class="${i === pg ? 'on' : ''}" data-act="ntpg" data-p="${i}">${i * PER + 1}–${Math.min(n, (i + 1) * PER)}</button>`)}</div>` : ''}</section>`;
}
// the next name and the same settings as the last test of this series
function nextName() {
  if (X.B.id || m().title.trim() || ro()) return null;
  const t = (X.B.cat.tests || []).filter(x => x.series_id === m().series_id && /\d+\s*$/.test(x.title || '')).sort((a, b) => (+b.sort_order || 0) - (+a.sort_order || 0) || String(b.created_at || '').localeCompare(String(a.created_at || '')))[0]; if (!t) return null;
  const all = new Set((X.B.cat.tests || []).map(x => String(x.title).trim().toLowerCase())), r = String(t.title).match(/^([\s\S]*?)(\d+)\s*$/); let n = +r[2], s; do { n++; s = r[1] + String(n).padStart(r[2].length, '0'); } while (all.has(s.trim().toLowerCase()) && n < +r[2] + 200);
  return { s, t };
}
const cm = t => ({ d: +t.duration || 180, c: t.correct_marks != null ? +t.correct_marks : t.correct != null ? +t.correct : 4, w: t.wrong_marks != null ? +t.wrong_marks : t.wrong != null ? +t.wrong : 1 });
function vPaper() {
  const s = X.series(m().series_id), f = (X.B.cat.folders || []).find(x => x.id === m().folder_id), nx = nextName(), tr = X.B.tray || [];
  const old = !X.B.id && !nq() && !m().title.trim() ? AX.testDrafts().filter(d => !d.id && d.key !== X.B.key && (d.count || d.title !== 'Untitled test'))[0] : null;
  return h`${old && !ro() ? h`<section class="nt-p" style="padding:16px 18px"><h3 class="nt-h">Go on with your last test?</h3><p class="nt-n" style="margin:2px 0 12px">${old.title}, ${fmt.plural(old.count, 'question')}, ${fmt.ago(old.at)}. It is not published yet.</p><button type="button" class="nt-go s" style="width:100%" data-act="ntold" data-k="${old.key}">Go on</button></section>` : ''}
  <div class="nt-nm"><textarea id="bd-title" data-m="title" rows="1" maxlength="120" placeholder="Name of the test" aria-label="Test name" autocomplete="off" enterkeyhint="done" ${dis()}>${m().title}</textarea>
    <div class="nt-cs">${nx ? h`<button type="button" class="nt-ck" data-act="ntname">${icon('sparkle')}<span>${nx.s}</span></button>` : ''}
      <button type="button" class="nt-ck ${s ? '' : 'need'}" data-act="ntset"><span>${s ? s.title : 'Choose a series'}${f ? h`<em>, ${f.title}</em>` : m().folder_id === '__new' && m().folderNew ? h`<em>, ${m().folderNew}</em>` : ''}</span></button>
      <button type="button" class="nt-ck" data-act="ntset" id="nt-cd">${hm(m().duration || 180)}</button><button type="button" class="nt-ck" data-act="ntset">+${m().correct}${+m().wrong ? ' −' + m().wrong : ', no minus'}</button>
      ${m().free_preview ? h`<button type="button" class="nt-ck" data-act="ntset">Free preview</button>` : ''}${m().active ? '' : h`<button type="button" class="nt-ck need" data-act="ntset">Hidden</button>`}<button type="button" class="nt-ck" data-act="ntset" aria-label="All settings">${icon('settings')}</button></div></div>
  ${tr.length ? h`<section class="nt-p" style="padding:16px 18px;display:flex;align-items:center;gap:12px"><div style="flex:1;min-width:0"><h3 class="nt-h">${tr.length === 1 ? 'One text is' : tr.length + ' texts are'} not added yet</h3></div><button type="button" class="nt-go s" data-act="nttray">Look and add</button></section>` : ''}
  ${stack()}${nq() || ro() ? '' : h`<p class="nt-n" style="padding:0 8px;margin-top:-4px">All files can be added together. The app finds out by itself which is which, and matches them by number.</p>`}${omr()}`;
}
const paperDock = () => ro() ? h`<button type="button" class="nt-go" data-act="step" data-s="5">See the questions</button>` : h`<button type="button" class="nt-q" data-act="ntfiles">${icon('upload', 19)} Files</button><button type="button" class="nt-go" data-act="ntpaste">${icon('copy', 19)} Paste</button>${nq() ? ico('step', 'arrowR', 'Next: Check', raw('data-s="5"')) : ''}`;

/* ---------- settings ---------- */
const stepr = (k, label, hint, d) => h`<div class="nt-r"><span>${label}${hint ? h`<small>${hint}</small>` : ''}</span><div class="nt-sp"><button type="button" data-act="ntstep" data-k="${k}" data-d="-${d}" aria-label="${label}: less">${icon('minus', 17)}</button><input type="number" inputmode="decimal" step="any" min="0" data-m="${k}" id="nt-i-${k}" value="${m()[k]}" aria-label="${label}"><button type="button" data-act="ntstep" data-k="${k}" data-d="${d}" aria-label="${label}: more">${icon('plus', 17)}</button></div></div>`;
const PRE = [['NEET, JEE', 180, 4, 1], ['Board', 180, 1, 0]];
function setSheet() {
  lay({ label: 'Settings', cls: 'nt-set', draw() {
    const ser = X.B.cat.series || [], fl = X.folders(m().series_id), s = X.series(m().series_id), f = fl.find(x => x.id === m().folder_id), M = m();
    return { title: 'Settings', body: h`<fieldset style="border:0;margin:0;padding:0;display:flex;flex-direction:column;gap:16px;min-width:0" ${dis()}>
      <div class="nt-p"><label class="nt-r"><span>Series</span><span class="v">${s ? s.title : ser.length ? 'Choose' : 'Create one in Test studio'}</span>${icon('chevD')}<select data-m="series_id" id="bd-ser" aria-label="Series">${s ? '' : h`<option value="">Choose</option>`}${join(ser, x => h`<option value="${x.id}" ${x.id === M.series_id ? raw('selected') : ''}>${x.title}${x.price > 0 || x.paid ? ' (paid)' : ''}</option>`)}</select></label>
        <label class="nt-r"><span>Folder</span><span class="v">${M.folder_id === '__new' ? 'New folder' : f ? f.title : 'None'}</span>${icon('chevD')}<select data-m="folder_id" id="bd-fol" aria-label="Folder"><option value="">None</option>${join(fl, x => h`<option value="${x.id}" ${x.id === M.folder_id ? raw('selected') : ''}>${x.title}${x.active === false ? ' (hidden)' : ''}</option>`)}<option value="__new" ${M.folder_id === '__new' ? raw('selected') : ''}>New folder…</option></select></label>
        ${M.folder_id === '__new' ? h`<label class="nt-r"><span>Folder name</span><input class="t" id="bd-fnew" data-m="folderNew" value="${M.folderNew}" placeholder="Day 1" maxlength="80" autocomplete="off"></label>` : ''}</div>
      <div class="nt-p"><div class="nt-x">${stepr('duration', 'Time', 'Minutes', 5)}<div class="nt-g" style="margin-top:10px">${join([60, 90, 120, 180, 200], x => h`<button type="button" class="${+M.duration === x ? 'on' : ''}" data-act="ntdur" data-v="${x}">${hm(x)}</button>`)}</div></div>
        ${stepr('correct', 'Correct answer', 'Marks', 1)}${stepr('wrong', 'Wrong answer', 'Marks taken away', 1)}
        <div class="nt-x nt-ln"><div class="nt-g">${join(PRE, (p, i) => h`<button type="button" class="${+M.correct === p[2] && +M.wrong === p[3] ? 'on' : ''}" data-act="ntpre" data-v="${i}">${p[0]}<br>+${p[2]}${p[3] ? ' −' + p[3] : ''}</button>`)}<button type="button" class="${+M.wrong ? '' : 'on'}" data-act="preset0">No minus marks</button></div></div></div>
      <div class="nt-p">${swr('active', 'Visible to students', 'Off keeps it hidden while you work')}${swr('free_preview', 'Free preview', 'Anyone can open it, even in a paid series')}${swr('lock_back', 'No going back', 'Students cannot return to earlier questions')}
        <label class="nt-r"><span>Place in the list<small>Smaller numbers come first</small></span><input class="t" style="flex:0 1 90px;margin-left:auto" type="number" inputmode="numeric" data-m="sort_order" id="bd-ord" value="${M.sort_order}"></label></div></fieldset>`, foot: h`<button type="button" class="nt-go" data-act="ntx">Done</button>` };
  }, closed() { if (X.B) X.render(); } });
}

/* ---------- the tray: what was pasted or picked, what each text is, and adding it all ---------- */
let TR = null;   // choices of the open tray: {mode, over}
const uid = () => Math.random().toString(36).slice(2, 9);
const item = (r, name) => Object.assign({ id: uid(), name: name || '' }, r);
const full = x => x.data || x.kind === '?' ? x : Object.assign(x, R.as(x.kind, x.lang, x.text));
function takeText(text, name) {
  const j = /^\s*[[{]/.test(text) ? (() => { try { return JSON.parse(text); } catch (e) { return null; } })() : null, qs = j && (Array.isArray(j) ? j : j.questions);
  if (Array.isArray(qs) && qs[0] && qs[0].options) return [item({ kind: 'q', lang: 'en', text, n: qs.length, data: { questions: qs.map(AX.qkit.normQ), nums: qs.map((q, i) => i + 1), miss: [], dups: [] }, sure: true, json: Array.isArray(j) ? {} : { title: j.title || '', duration: j.duration, correct: j.correct, wrong: j.wrong, lockBack: j.lockBack } }, name)];
  return R.sort(text, name).map(r => item(r, name));
}
function intake(list) { X.B.tray = (X.B.tray || []).concat(list).sort((a, b) => rank(a) - rank(b)); X.B.dirty = true; TR = null; X.saveDraft(); buzz(10); traySheet(); }
// numbers of a text → places in the paper: real numbers when they rise, else one after the other
const placeOf = d => { const a = d.nums || []; return a.length && a.every((x, i) => !i || x > a[i - 1]) ? a : a.map((x, i) => i + 1); };
function planOf() {
  const T = (X.B.tray || []).map(full), of = (k, l) => T.filter(x => x.kind === k && x.lang === l), en = of('q', 'en'), old = nq(), add = en.reduce((a, x) => a + x.n, 0), same = old && add === old && en.length === 1 && !en[0].json;
  if (!TR) TR = { mode: 'after', over: null };
  const sn = en.length === 1 && old && !same ? seen(en[0].data) : [], rep = sn.length && sn.length < old && sn.every((n, i) => n <= old && (!i || n > sn[i - 1])) ? sn : null, odd = rep && rep.some((n, i) => n !== i + 1);
  if ((TR.mode === 'text' && !same) || (TR.mode === 'rep' && !rep)) TR.mode = 'after'; if (!old) TR.mode = 'all'; else if (!TR.pick) TR.mode = same ? 'text' : odd ? 'rep' : 'after';
  const total = en.length ? (TR.mode === 'after' ? old + add : TR.mode === 'rep' ? old : add) : old, base = en.length && TR.mode === 'after' ? old : 0;
  // two question files (Physics, Chemistry) with two keys: the second key belongs to the second file
  const off = (x, list) => { const i = list.indexOf(x); return base + (en.length > 1 && list.length === en.length ? en.slice(0, i).reduce((a, y) => a + y.n, 0) : 0); };
  return { T, of, en, old, add, same, rep, total, base, off };
}
// the numbers that stand in a questions file, without the holes between them
const seen = d => (d.nums || []).filter((n, i) => d.questions[i] && !d.questions[i].gap);
const nums = x => x.kind === 'q' ? placeOf(x.data) : Object.keys(Object.assign({}, x.data.map, x.kind === 'sol' ? x.data.ans : null)).map(Number);
function notes(x, P) {   // what to know about one text before it is added
  const o = []; if (x.kind === '?') return ['Tap and choose what this is']; if (!x.n) return ['Nothing of this kind was found in it'];
  const max = P.total;
  if (x.kind === 'q') { const d = x.data; if (d.miss.length) o.push('Not in the file: ' + runs(d.miss)); if (d.dups.length) o.push('Twice in the file: ' + runs(d.dups.slice().sort((a, b) => a - b))); const e = d.questions.map((q, i) => !q.gap && (!q.q.trim() || q.options.some(z => !z.trim())) && !q.img ? i + 1 : 0).filter(Boolean); if (e.length && !x.json) o.push('Something is empty in ' + runs(e)); if (x.lang === 'hi' && max && x.n !== max && P.of('q', 'hi').length === 1) o.push('The English paper has ' + max); if (d.stop) o.push('Reading stopped after ' + d.stop); }
  else { const a = nums(x), miss = []; const lim = P.en.length > 1 && P.of(x.kind, x.lang).length === P.en.length ? Math.max(...a) : max - P.base; for (let i = 1; i <= lim; i++) if (!a.includes(i)) miss.push(i); if (miss.length && miss.length < lim) o.push('Not in the file: ' + runs(miss)); const out = a.filter(n => n > Math.max(lim, max)).length; if (out && max) o.push(fmt.plural(out, 'number') + ' higher than the paper has'); }
  if (!max && !(x.kind === 'q' && x.lang === 'en')) o.push('The English questions are needed first'); return o;
}
// one read text: what it is (tap to change), how many, its file name (tap to see the text), remove
const cntOf = x => x.kind === 'q' && x.data ? x.data.questions.filter(q => !q.gap).length : x.n;
function trow(x, sel, drop, nt) {
  const k = kindOf(x.kind, x.lang);
  return h`<div class="nt-ty ${k ? k.c : 'un'}" data-id="${x.id}"><s></s><label>${k ? k.t : 'What is this?'}${icon('chevD')}<select data-${sel}="${x.id}" aria-label="What this text is">${k ? '' : h`<option value="">Choose</option>`}${join(KIND, y => h`<option value="${y.k + '|' + y.l}" ${y === k ? raw('selected') : ''}>${y.t}</option>`)}</select></label><b>${x.kind === '?' ? '' : cntOf(x)}</b><button type="button" class="se" data-act="ntsee" data-id="${x.id}">${x.name ? join(x.name.replace(/\.txt$/i, '').split(/([_\s-]+)/), w => h`${w}${raw('<wbr>')}`) : 'See the text'}</button><button type="button" class="rm" data-act="${drop}" data-id="${x.id}" aria-label="Remove">${icon('x', 18)}</button>${join(nt, n => h`<p>${n}</p>`)}</div>`;
}
const CH = { all: 'Replace the whole paper', text: 'Change only the text', after: 'Add after question ', rep: 'Put in the place of ' };
function traySheet() {
  if (topLay() && topLay().o.tray) return topLay().draw();
  lay({ label: 'What was read', tray: 1, draw() {
    const P = planOf(), T = P.T, good = T.filter(x => x.kind !== '?' && x.n), can = good.length && (P.total > 0), some = good.some(x => x.kind === 'q' && x.lang === 'hi' ? cnt(q => q.hi && q.hi.q.trim()) : x.kind === 'key' && x.lang === 'en' ? X.keyCount() : x.kind === 'sol' ? cnt(X.hasSol(x.lang === 'hi')) : 0) && !(P.en.length && TR.mode !== 'text');
    if (TR.over == null) TR.over = !!some && good.filter(x => !(x.kind === 'q' && x.lang === 'en')).every(x => x.kind === 'q' ? X.stats().hiAll : x.kind === 'key' ? X.keyCount() === nq() : cnt(X.hasSol(x.lang === 'hi')) === nq());
    return { title: T.length === 1 ? (T[0].name ? 'One file read' : 'Text read') : T.length ? T.length + ' texts read' : 'Nothing here', sub: T.length ? 'Check that each one is what it says.' : 'Paste a text or pick files.', body: h`
      ${join(T, x => trow(x, 'tk', 'ntdrop', notes(x, P)))}
      ${P.en.length && P.old ? h`<div class="nt-p" role="radiogroup" aria-label="There are questions already">${join(['rep', 'text', 'after', 'all'].filter(v => (v !== 'text' || P.same) && (v !== 'rep' || P.rep)), (v, i) => h`<button type="button" role="radio" aria-checked="${TR.mode === v}" class="nt-ra ${TR.mode === v ? 'on' : ''} ${i ? 'nt-ln' : ''}" data-act="ntmode" data-v="${v}"><i></i><span><b>${CH[v]}${v === 'after' ? P.old : v === 'rep' ? runs(P.rep) : ''}</b><small>${v === 'rep' ? 'New questions with the old numbers' : v === 'text' ? 'Hindi, answers, solutions and pictures stay' : v === 'after' ? 'The paper then has ' + (P.old + P.add) + ' questions' : 'The ' + P.old + ' old ones go, with their Hindi, answers and solutions'}</small></span></button>`)}</div>` : ''}
      ${some ? h`<div class="nt-p"><div class="nt-r"><label class="sw"><input type="checkbox" data-tover ${TR.over ? raw('checked') : ''}><i></i><span>Replace what is there<small>${TR.over ? 'The new text takes the place of the old one' : 'Only empty places are filled'}</small></span></label></div></div>` : ''}
      <div class="nt-rw"><button type="button" class="nt-q s" data-act="ntfiles">${icon('upload', 17)} More files</button><button type="button" class="nt-q s" data-act="ntpaste">${icon('copy', 17)} Paste more</button></div>`,
      foot: T.length ? h`<button type="button" class="nt-go" data-act="ntapply" ${can ? '' : raw('disabled')}>${TR.mode === 'rep' && P.en.length ? 'Look and replace' : good.length > 1 ? 'Add all ' + good.length : 'Add'}</button>` : h`<button type="button" class="nt-go" data-act="ntx">Close</button>` };
  }, closed() { if (X.B && tabOf(X.B.step) === 0) X.render(); } });
}
// everything in one step, so that one Undo takes it all back
function apply() {
  const P = planOf(), B = X.B, good = P.T.filter(x => x.kind !== '?' && x.n), over = TR.over || !P.old || (P.en.length && TR.mode !== 'text'), touched = new Set(); let filled = 0;
  const cl = q => AX.qkit.normQ(q), said = [];
  if (P.en.length) {
    const news = P.en.flatMap(x => x.data.questions.map(cl)), j = P.en[0].json;
    if (TR.mode === 'text') news.forEach((p, i) => { const q = B.Q[i]; if (!q || p.gap) return; if (p.q) q.q = p.q; p.options.forEach((o, k) => { if (o) q.options[k] = o; }); if (p.sec) q.sec = p.sec; if (p.answer != null) q.answer = p.answer; if (p.explanation && !q.explanation) q.explanation = p.explanation; q.gap = false; });
    else B.Q = TR.mode === 'after' ? B.Q.concat(news) : news;
    if (j) { if (j.title && !m().title) m().title = j.title; if (j.duration) m().duration = j.duration; if (j.correct != null) m().correct = j.correct; if (j.wrong != null) m().wrong = j.wrong; if (j.lockBack != null) m().lock_back = !!j.lockBack; }
    touched.add('qen'); said.push(fmt.plural(news.length, 'question')); if (news.some(q => q.answer != null)) touched.add('keyen'); if (news.some(q => q.explanation)) touched.add('solen');
  }
  const Q = B.Q, at = (x, n) => Q[n - 1 + (Math.max(...nums(x)) > (P.en.length ? P.total - P.base : P.total) ? 0 : P.off(x, P.of(x.kind, x.lang)))];
  good.filter(x => x.kind === 'q' && x.lang === 'hi').forEach(x => { const pl = placeOf(x.data); x.data.questions.forEach((p, i) => { const q = at(x, pl[i]); if (!q || p.gap) return; const z = q.hi || X.blankHi(); if (p.q && (over || !z.q.trim())) z.q = p.q; p.options.forEach((o, k) => { if (o && (over || !z.options[k].trim())) z.options[k] = o; }); if (p.explanation && (over || !z.explanation.trim())) z.explanation = p.explanation; if (p.answer != null) q.hk = p.answer; if (!X.hiEmpty(z)) q.hi = z; }); touched.add('qhi'); said.push('Hindi'); });
  good.filter(x => x.kind === 'key' && x.lang === 'en').forEach(x => { Object.keys(x.data.map).forEach(n => { const q = at(x, +n); if (q && (over || q.answer == null)) q.answer = x.data.map[n]; }); touched.add('keyen'); said.push('answers'); });
  good.filter(x => x.kind === 'key' && x.lang === 'hi').forEach(x => { Object.keys(x.data.map).forEach(n => { const q = at(x, +n); if (!q) return; q.hk = x.data.map[n]; if (q.answer == null) { q.answer = q.hk; filled++; } }); touched.add('keyen'); said.push('Hindi key'); });
  ['en', 'hi'].forEach((l, hi) => good.filter(x => x.kind === 'sol' && x.lang === l).forEach(x => { nums(x).forEach(n => { const q = at(x, n), t = (x.data.map[n] || '').trim(), a = x.data.ans[n]; if (!q) return; const has = X.hasSol(!!hi)(q); if (a != null) { if (q.answer == null) { q.answer = a; filled++; } if (over || !has) { q.sa = q.sa || [null, null]; q.sa[hi] = a; } } if (!t || (has && !over)) return; if (hi) { q.hi = q.hi || X.blankHi(); q.hi.explanation = t; } else q.explanation = t; }); touched.add('sol' + l); said.push(hi ? 'Hindi solutions' : 'solutions'); }));
  if (filled) touched.add('keyen');
  B.tray = B.tray.filter(x => x.kind === '?' || !x.n); TR = null; B.view.sel.clear(); B.view.page = 0; B.view.mode = 'bad';
  if (said.length > 1 && P.en.length && /^\d/.test(said[0])) said[0] = 'questions';
  change([...new Set(said)].join(', ') + ' added', true); X.saveDraft();
  land = touched; if (touched.has('keyen')) { wave = 0; pg = 0; } buzz(14); if (B.step > 4) B.step = 2; X.render(); land = null;
  const mn = $('#bw-main'); if (mn) mn.scrollTop = 0; if (filled && !P.of('key', 'en').length) UI.toast(fmt.plural(filled, 'answer') + ' taken from the ' + (P.of('sol', 'en').length || P.of('sol', 'hi').length ? 'solutions' : 'Hindi key'));
}
async function readFile(f, note) {
  if (/\.(pdf|docx)$/i.test(f.name) || /^image\//.test(f.type)) { if (!AX.readTextFile) throw new Error('the file reader did not load'); const r = await AX.readTextFile(f, note); return String(r.text || '').replace(/[ \t]*⟦IMG:\d+⟧[ \t]*/g, ' '); }
  if (f.size > 4e6) throw new Error('the file is too big'); return R.decode(await f.arrayBuffer());
}

/* ---------- one sheet of the stack: state, paste, other ways ---------- */
const PHT = { qen: '1. Which of these is a scalar quantity?\n(A) Force  (B) Velocity\n(C) Work  (D) Momentum', qhi: '1. इनमें से अदिश राशि कौन सी है?\n(अ) बल  (ब) वेग\n(स) कार्य  (द) संवेग', keyen: '1. B  2. D  3. A  4. C', keyhi: '1. (ब)  2. (द)  3. (अ)', solen: '1. Work has size but no direction.\n2. Power is work done in one second.', solhi: '1. कार्य में दिशा नहीं होती।\n2. शक्ति प्रति सेकंड किया गया कार्य है।' };
let PB = null;   // the open paste box: {k, l} fixed kind, or null = found out by the app
function boxSheet(k) {
  PB = k || null; const cur = k;
  lay({ label: cur ? cur.t : 'Paste', box: 1, draw() {
    const s = cur ? stateOf(cur) : null, need = cur && !nq() && !(cur.k === 'q' && cur.l === 'en'), q = cur && cur.k === 'q', key = cur ? cur.k + cur.l : 'qen';
    return { title: cur ? cur.t : 'Paste', sub: s && s.n ? (s.of && s.of !== s.n ? s.n + ' of ' + s.of + '. ' : s.n + '. ') + s.s : cur && need ? 'You can add it now; it is matched once the English questions are here.' : cur ? '' : 'Long press in the box, then tap Paste.', body: ro() ? h`<p class="nt-n">You can look, but not change this test.</p>` : h`
      ${s && s.n ? h`<div class="nt-rw"><button type="button" class="nt-q s" data-act="ntsees" data-l="${cur.l}">See the questions</button><button type="button" class="nt-q s red" data-act="ntempty" data-k="${cur.k}" data-l="${cur.l}">Remove all ${s.n}</button></div>` : ''}
      <div class="nt-pa"><textarea id="nt-t" spellcheck="false" ${cur && cur.l === 'hi' ? raw('lang="hi"') : ''} aria-label="${cur ? cur.t : 'Text'}" placeholder="${PHT[key]}"></textarea></div>
      <div class="nt-rw"><button type="button" class="nt-q" data-act="ntfiles">${icon('upload', 18)} File</button><button type="button" class="nt-go" id="nt-use" data-act="ntuse2">${icon('copy', 18)} Paste</button></div>
      ${cur && cur.k !== 'key' ? h`<div class="nt-p">${join(q ? [['pdf', 'pdf', 'PDF'], ['docx', 'doc', 'Word file with pictures'], ['image', 'image', 'Photo of the paper']] : [['sol', 'image', 'PDF, Word or photo']], x => h`<button type="button" class="nt-r" data-act="ntimp" data-s="${x[0]}" data-l="${cur.l}">${icon(x[1])}<span>${x[2]}</span>${raw('<span class="v"></span>')}${icon('chevR')}</button>`)}${q && cur.l === 'en' ? h`<button type="button" class="nt-r" data-act="nttype">${icon('edit')}<span>Type a question</span><span class="v"></span>${icon('chevR')}</button>` : q ? h`<button type="button" class="nt-r" data-act="hicopy">${icon('copy')}<span>Copy the English paper<small>To translate it somewhere else</small></span></button>` : ''}</div>` : ''}
      ${cur && cur.k === 'key' ? h`<button type="button" class="nt-q s" data-act="nthk">${cur.l === 'hi' ? 'This is the English key' : 'The Hindi paper has its own key'}</button>` : ''}` };
  }, after(el) { const t = el.querySelector('#nt-t'); if (!t) return; const u = el.querySelector('#nt-use'); t.addEventListener('input', () => { const has = !!t.value.trim(); AX.set(u, has ? h`Read this text` : h`${icon('copy', 18)} Paste`); }); t.addEventListener('paste', () => setTimeout(() => { if (t.value.trim().length > 20) useText(t.value); }, 40)); }, closed() { PB = null; } });
}
function useText(text) {
  const k = PB; let list; if (k) { const r = item(R.as(k.k, k.l, text), ''); list = r.n ? [r] : takeText(text, ''); } else list = takeText(text, '');
  if (topLay() && topLay().o.box) topLay().close(); intake(list);
}

/* ---------- Check ---------- */
const SAFE = ['leak', 'tail', 'order', 'nohi', 'pic'], safe = f => f.fix && SAFE.includes(f.k);
const CHIP = ['noans', 'nosol'], sure = f => f.k === 'noans' || f.k === 'empty';
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
const fkey = f => f.k + '|' + f.i + '|' + f.f;
let open = new Set();
function acts(f, w) {   // what can be done with a finding in one tap
  const o = []; if (f.say != null && !f.fix && f.i >= 0) o.push(h`<button type="button" class="nt-q s" data-act="ntsay" data-f="${fkey(f)}" data-j="${f.say}">Change the answer to ${L[f.say]}</button>`);
  if (f.fix) o.push(h`<button type="button" class="nt-q s" data-act="ntfix" data-f="${fkey(f)}">${f.fix}</button>`); if (w) o.push(h`<button type="button" class="nt-q s" data-act="ntfine" data-f="${fkey(f)}">It’s fine</button>`); return o;
}
function vFinds() {
  const F = finds(), n = real().length; if (!n) return h`<section class="nt-p nt-ok"><div class="c">${icon('check')}</div><h2>No mistakes found</h2><p class="nt-n">${nq()} questions checked: answers, options, Hindi, solutions and numbers.</p><div class="nt-rw" style="margin-top:20px"><button type="button" class="nt-q" data-act="nteye">${icon('eye', 19)} See as a student</button></div></section>${F.length ? tips(F) : ''}`;
  const G = []; F.filter(f => f.lv !== 'tip').forEach(f => { let g = G.find(x => x.k === f.k && x.lv === f.lv); if (!g) G.push(g = { k: f.k, lv: f.lv, f: [] }); g.f.push(f); });
  return h`${join(G, group)}${tips(F)}`;
}
const tips = F => { const t = F.filter(f => f.lv === 'tip'); return t.length ? group({ k: 'tip', lv: 'tip', f: t }) : ''; };
function group(g) {
  const chip = CHIP.includes(g.k) || (g.k === 'nohi' && g.f.length > 6), all = open.has(g.k + g.lv), sh = all || g.f.length <= 4 ? g.f : g.f.slice(0, 3), sf = g.f.filter(safe);
  return h`<section class="nt-p nt-mk ${g.lv}" data-g="${g.k}"><header><i></i><h3 class="nt-h">${g.k === 'tip' ? 'Good to know' : C.NAME[g.k]}</h3><b>${g.f.length}</b></header>
    ${chip ? h`<div class="nt-nu">${join(g.f, f => h`<button type="button" data-act="ntopen" data-f="${fkey(f)}" aria-label="Question ${f.i + 1}">${f.i + 1}</button>`)}</div>` : join(sh, f => row(f, g))}
    ${!chip && g.f.length > sh.length ? h`<button type="button" class="m" data-act="ntgrp" data-g="${g.k + g.lv}">Show all ${g.f.length}</button>` : ''}
    ${sf.length > 1 && !ro() ? h`<div class="nt-x nt-ln"><button type="button" class="nt-go s" style="width:100%" data-act="ntfixall" data-k="${g.k}">${sf[0].fix}: all ${sf.length}</button></div>` : ''}</section>`;
}
function row(f, g) {
  const q = X.B.Q[f.i], hi = f.f[0] === 'h', w0 = f.i < 0 || f.whole;
  return h`<div class="nt-f ${w0 ? 'w0' : ''}" data-fr="${fkey(f)}"><button type="button" class="o" data-act="${f.i >= 0 ? 'ntopen' : ''}" data-f="${fkey(f)}">${w0 ? '' : h`<b>${f.i + 1}</b>`}<span>${g.k === 'tip' && !f.whole ? C.NAME[f.k] + '. ' : ''}${f.t}</span>${w0 || !q ? '' : h`<small>${cut(hi && q.hi && q.hi.q ? q.hi.q : q.q, 90)}</small>`}</button>${ro() || sure(f) ? '' : h`<button type="button" class="k" data-act="ntfine" data-f="${fkey(f)}" aria-label="It’s fine, hide this">${icon('check', 20)}</button>`}</div>${!ro() && !w0 && acts(f).length ? h`<div class="nt-fx">${join(acts(f), x => x)}</div>` : ''}`;
}
function vCheck() {
  const t = X.stats(), v = X.B.view, hi = X.B.lang === 'hi'; if (!t.n) return h`<section class="nt-p nt-ok"><h2>No questions yet</h2><p class="nt-n">Paste the paper or add its files. Mistakes are found here by themselves.</p><div class="nt-rw" style="margin-top:20px"><button type="button" class="nt-go" data-act="step" data-s="2">Go to Paper</button></div></section>`;
  const all = v.mode === 'all', secs = X.secList();
  return h`${seg('ntview', all ? 'all' : 'bad', [['bad', 'Mistakes', real().length || ''], ['all', 'All questions', t.n]])}
  ${!all ? vFinds() : h`<div class="nt-rw"><div class="nt-fi">${icon('search', 19)}<input class="nt-in" id="bq-find" type="search" placeholder="Find a word" value="${v.find}" autocomplete="off" aria-label="Find in questions"></div>${ro() ? '' : h`${ico('nttools', 'more', 'More tools')}${ico('qadd', 'plus', 'Add a question')}`}</div>
  <div class="nt-cs" style="margin-top:-6px"><button type="button" class="nt-ck ${hi ? '' : 'on'}" data-act="qlang" data-l="en">English</button>${t.hiAny ? h`<button type="button" class="nt-ck ${hi ? 'on' : ''}" data-act="qlang" data-l="hi">हिंदी</button>` : ''}
    ${t.nb ? h`<button type="button" class="nt-ck ${v.filter === 'bad' ? 'on' : 'need'}" data-act="qf" data-f="${v.filter === 'bad' ? 'all' : 'bad'}">Not complete <em>${t.nb}</em></button>` : ''}
    ${secs.length > 1 || (secs[0] && secs[0].name) ? join(secs, s => h`<button type="button" class="nt-ck ${v.sec === s.name ? 'on' : ''}" data-act="qsec" data-sec="${s.name}">${s.name || 'No subject'} <em>${s.n}</em></button>`) : ''}</div>
  <div id="bq-list"></div>`}`;
}

/* ---------- Publish ---------- */
function issues() {
  const t = X.stats(), o = [], add = (bad, a, b, s, set) => o.push({ bad, a, b, s, set }), M = m(), err = X.liveError(M);
  if (!M.title.trim()) add(1, 'The test has no name', 'Students see this name', 1); if (!M.series_id) add(1, 'No series chosen', 'The test needs a place', 1, 1);
  if (M.folder_id === '__new' && !M.folderNew.trim()) add(1, 'The new folder has no name', '', 1, 1); if (!t.n) add(1, 'No questions yet', 'Paste the paper first', 1); if (err) add(1, err, '', 0);
  if ((X.B.tray || []).length) add(0, fmt.plural(X.B.tray.length, 'text') + ' not added yet', 'Look and add, or remove', 1);
  if (t.n) { const mu = finds().filter(f => f.lv === 'must').length, lk = real().length - mu; if (mu) add(0, fmt.plural(mu, 'mistake') + ' in the paper', lk ? 'And ' + fmt.plural(lk, 'thing') + ' to look at' : 'See them one by one', 5); else if (lk) add(0, fmt.plural(lk, 'thing') + ' to look at', 'Open the list', 5); }
  if (t.hiAny && X.B.noLang) add(1, 'Hindi cannot be saved yet', X.B.noLang === 'missing' ? 'Run supabase_v41_medium.sql in Supabase first' : 'Could not load the Hindi part', 0);
  else if (t.hiAny && !t.hiAll) add(0, fmt.plural(t.hiMiss, 'question') + ' without Hindi', 'Until all have it, Hindi students get English', 5);
  if (X.liveWarn(M)) add(0, 'The result comes before late starters finish', 'You will be asked to confirm', 0); if (!M.active) add(0, 'Hidden from students', 'Turn on Visible to students', 1, 1); return o;
}
const card = () => { const s = X.series(m().series_id), f = (X.B.cat.folders || []).find(x => x.id === m().folder_id), t = X.stats(); return h`<h2>${m().title || 'No name yet'}</h2><p>${s ? s.title : 'No series chosen'}${f ? ', ' + f.title : m().folder_id === '__new' && m().folderNew ? ', ' + m().folderNew : ''}${t.hiAll ? '. English and Hindi' : ''}</p><div class="nt-3"><span><b>${t.n}</b>questions</span><span><b>${fmt.num(t.max)}</b>marks</span><span><b>${hm(m().duration || 180)}</b>time</span></div>`; };
const fold = (k, title, body) => h`<section class="nt-p nt-fo ${X.FOLD['n' + k] ? 'open' : ''}"><button type="button" class="nt-r" data-act="ntfold" data-k="${k}" aria-expanded="${!!X.FOLD['n' + k]}"><span>${title}</span>${raw(AX.html(icon('chevD', 18)).replace('class="', 'class="c '))}</button><div>${body}</div></section>`;
function vPub() {
  const M = m(), live = X.isLive(M), is = issues(), dt = o => UI.dtField(o);
  return h`<button type="button" class="nt-p nt-tk" style="border:0;text-align:left;width:100%" data-act="ntset" aria-label="Settings">${card()}</button>
  <fieldset style="border:0;margin:0;padding:0;min-width:0;display:flex;flex-direction:column;gap:14px" ${dis()}>
  ${seg('ntway', live ? 'live' : 'any', [['any', 'Any time'], ['live', 'Live']])}
  <div class="nt-p"><div class="nt-dt" id="bs-f">${live ? h`${dt({ name: 'opens_at', label: 'Starts', value: M.opens_at, placeholder: 'When published', title: 'When can students start?' })}${dt({ name: 'closes_at', label: 'Ends', value: M.closes_at, placeholder: 'Choose', title: 'Live ends: no new start after this', min: M.opens_at || undefined })}${dt({ name: 'result_at', label: 'Result', value: M.result_at, placeholder: 'After submitting', title: 'When do the result and answer key show?', min: M.closes_at || M.opens_at || undefined })}` : dt({ name: 'opens_at', label: 'Date on the card', value: M.opens_at, placeholder: 'Not shown', title: 'Date shown on the test card' })}</div>
    ${live ? h`<div class="nt-x nt-ln"><div class="nt-g"><button type="button" data-act="fill">Tonight 9 PM,<br>result 10 PM</button><button type="button" data-act="res1h" ${M.closes_at ? '' : raw('disabled')}>Result 1 h<br>after the end</button></div></div>` : ''}${swr('practice', 'Practice mode', 'The answer and solution show after each question')}</div>
  ${live && !M.closes_at ? h`<p class="nt-n w" style="padding:0 6px">Choose when it ends. Without that, students see a normal test, not a live one.</p>` : ''}</fieldset>
  ${is.length ? h`<section class="nt-p">${join(is, x => h`<button type="button" class="nt-r nt-iss ${x.bad ? 'bad' : ''}" ${x.set ? raw('data-act="ntset"') : x.s ? h`data-act="step" data-s="${x.s}"` : raw('disabled')}><i></i><span>${x.a}${x.b ? h`<small>${x.b}</small>` : ''}</span>${x.s ? icon('chevR') : ''}</button>`)}</section>` : h`<section class="nt-p nt-r nt-all">${icon('checkCircle')}<span>Everything is ready</span></section>`}
  ${X.B.id && X.B.qDirty && X.B.results ? h`<p class="nt-n" style="padding:0 6px">${fmt.plural(X.B.results, 'student')} already took this test. Their scores stay. If you removed or moved questions, old question reports may point to a different one.</p>` : X.B.id && !X.B.qDirty && X.B.dirty ? h`<p class="nt-n" style="padding:0 6px">The questions are unchanged. Only the details${X.B.hiDirty ? ' and the Hindi' : ''} will be saved.</p>` : ''}
  ${fold('see', 'What students will see', h`<div class="nt-tl">${join(X.phases(M), p => h`<div class="${p.on ? 'on' : ''}"><b>${p.t}</b><small>${p.when}</small>${p.d}</div>`)}</div>`)}`;
}
const pubDock = () => { const stop = issues().some(x => x.bad && x.a !== 'Hindi cannot be saved yet'), p = X.B.prog, s = X.B.saving;
  return h`<div id="bp-prog" class="${p ? '' : 'hide'}"><div class="progress"><i style="width:${p ? p.p : 0}%"></i></div><div id="bp-st">${p ? p.t : ''}</div></div>${ico('nteye', 'eye', 'See as a student')}${ro() ? h`<button type="button" class="nt-go" data-act="close">Close</button>` : h`<button type="button" class="nt-go pub ${s ? 'busy' : ''}" data-act="publish" ${stop || s ? raw('disabled') : ''}>${X.B.id ? 'Update test' : 'Publish test'}</button>`}`; };
function vEnd() {
  const p = X.B.justPublished, M = m(), r = (ic, t, a) => h`<button type="button" class="nt-r" data-act="${a}">${icon(ic)}<span>${t}</span><span class="v"></span>${icon('chevR')}</button>`;
  return h`<div class="nt-en2"><div class="nt-se">${join(['blu', 'lav', 'pnk', 'yel', 'grn'], (c, i) => h`<u class="${c}" style="--i:${i};--in:${16 - i * 3}px"></u>`)}<section class="nt-p nt-tk">${card()}</section><div class="nt-stp">${p.update ? 'Updated' : 'Published'}</div></div>
    <p class="nt-n" style="padding:0 118px 0 6px;font-size:15.5px;line-height:23px">${M.active ? (M.opens_at && M.opens_at > Date.now() ? 'It opens for students on ' + fmt.dt(M.opens_at) + '.' : 'Students can take it now.') : 'It is saved, but hidden from students.'}</p>
    <section class="nt-p">${r('link', 'Share the link', 'pubShare')}${AX.can('results') ? r('chart', 'Analytics', 'pubAna') : ''}${r('edit', 'Keep editing', 'pubEdit')}${r('plus', 'Make another test', 'pubNew')}</section></div>`;
}

/* ---------- question editor ---------- */
let E = null;   // {i, q: the question in the test, w: working copy, tab, mk: box to mark, list: from the mistakes, isNew}
const HB = () => ({ q: '', options: ['', '', '', ''], explanation: '' });
function load(i, o = {}) {
  const Q = X.B.Q, isNew = i >= Q.length, w = isNew ? Object.assign(X.emptyQ(), { sec: (Q[Q.length - 1] || {}).sec || '', hk: null, sa: null, ok: null }) : X.copyQ(Q[i]);
  w.hi = w.hi ? w.hi : HB(); Object.assign(E, { i, q: isNew ? null : Q[i], w, isNew, mk: o.mk || '', f: o.f || null }); if (o.tab) E.tab = o.tab;
}
const slim = w => { const q = X.copyQ(w); if (X.hiEmpty(q.hi)) q.hi = null; return q; };
// writes the open question into the test when something changed; one visit = one Undo step
function flush() {
  if (!E || !X.B || ro()) return; const Q = X.B.Q, n = slim(E.w), i = E.isNew ? Q.length : Q.indexOf(E.q); if (i < 0) return;
  if (E.isNew) { if (!n.q.trim() && !n.img && n.options.every(o => !o.trim()) && !n.oimg.some(Boolean)) return; Q.push(n); E.isNew = false; E.i = i; E.q = n; change('Question ' + (i + 1) + ' added', true); return; }
  const o = Q[i], hi = JSON.stringify(o.hi) !== JSON.stringify(n.hi), en = ['q', 'answer', 'explanation', 'sec', 'img', 'eimg'].some(k => o[k] !== n[k]) || o.options.some((x, j) => x !== n.options[j]) || o.oimg.some((x, j) => x !== n.oimg[j]);
  if (!hi && !en && JSON.stringify(o.ok) === JSON.stringify(n.ok) && o.hk === n.hk) return;
  if (o.explanation !== n.explanation && n.sa) n.sa[0] = null; if (((o.hi || {}).explanation || '') !== ((n.hi || {}).explanation || '') && n.sa) n.sa[1] = null;
  if (n.q.trim() || n.img) n.gap = false; Q[i] = n; E.q = n; X.B.note = 'Question ' + (i + 1) + ' edited'; if (en) X.dirty(true); if (hi || !en) X.dirtyHi();
}
const mine = () => { if (!E || E.isNew) return []; const Q = X.B.Q.slice(); const i = Q.indexOf(E.q); if (i < 0) return []; Q[i] = slim(E.w); return look(Q).filter(f => f.i === i && !f.whole && f.lv !== 'tip'); };
const pic = (v, t) => v ? h`<div class="nt-im"><img src="${v}" alt="">${E.tab === 'hi' ? '' : h`<button type="button" data-act="edrop" data-t="${t}" aria-label="Remove the picture">${icon('trash', 17)}</button>`}</div>` : '';
const bann = () => join(mine(), f => h`<div class="nt-bn ${f.lv}"><span>${sure(f) ? f.t : C.NAME[f.k] + '. ' + f.t}</span>${acts(f, !sure(f)).length ? h`<div>${join(acts(f, !sure(f)), x => x)}</div>` : ''}</div>`);
const inp = (f, v, ph, hi, cls) => h`<textarea class="nt-in ${cls || ''} ${E.mk === f ? 'mk' : ''}" rows="1" data-e="${f}" ${hi ? raw('lang="hi"') : ''} placeholder="${ph}" aria-label="${ph}">${v}</textarea>${E.mk === f && E.f && !E.f.whole ? h`<p class="nt-n w mkn">${E.f.t}</p>` : ''}`;
function drawE() {
  const w = E.w, hi = E.tab === 'hi', n = nq(), H = w.hi, left = E.list ? real().filter(f => f.i >= 0 && !f.whole).length : 0;
  const names = [...new Set(X.secList().map(s => s.name).filter(Boolean).concat(['Physics', 'Chemistry', 'Botany', 'Zoology', 'Mathematics']))].slice(0, 9);
  return { head: h`${ico('ntx', 'x', 'Close')}<div><h2>${E.isNew ? 'New question' : 'Question ' + (E.i + 1)}<span style="color:var(--sub);font-weight:500"> of ${E.isNew ? n + 1 : n}</span></h2></div>${ico('eundo', 'undo', 'Undo', X.B.undo.length ? '' : raw('disabled'))}${E.isNew ? '' : ico('emenu', 'more', 'More')}`,
    body: h`${seg('etab', E.tab, [['en', 'English'], ['hi', 'हिंदी']])}<div id="nt-bn" style="display:flex;flex-direction:column;gap:10px">${bann()}</div>
    <div class="nt-fl"><div class="nt-lb">${hi ? 'Question in Hindi' : 'Question'}${hi ? '' : h`<button type="button" data-act="epic" data-t="q">${icon('image')} ${w.img ? 'Change picture' : 'Picture'}</button>`}</div>${hi && w.q ? h`<div class="nt-en">${w.q}</div>` : ''}${hi ? inp('hq', H.q, 'यहाँ हिंदी प्रश्न', true, 'q') : inp('q', w.q, 'Type or paste the question', false, 'q')}${pic(w.img, 'q')}</div>
    <div class="nt-fl"><div class="nt-lb">Options<span style="font-weight:450;color:var(--sub);font-size:14px">Tap the letter of the correct one</span></div>${join(N4, j => h`<div class="nt-eo"><button type="button" class="b ${w.answer === j ? 'on' : ''}" data-act="ekey" data-j="${j}" aria-label="${L[j]} is correct" aria-pressed="${w.answer === j}">${L[j]}</button>${hi ? h`${inp('ho' + j, H.options[j], w.oimg[j] && !w.options[j] ? 'Picture, no Hindi needed' : 'विकल्प ' + HI_L[j], true)}<span></span>${w.options[j] && w.options[j].trim() !== H.options[j].trim() ? h`<div class="nt-en">${w.options[j]}</div>` : ''}` : h`${inp('o' + j, w.options[j], 'Option ' + L[j])}<button type="button" class="p" data-act="epic" data-t="${j}" aria-label="Picture for option ${L[j]}">${icon('image', 19)}</button>`}${pic(w.oimg[j], j)}</div>`)}</div>
    <div class="nt-fl"><div class="nt-lb">${hi ? 'Solution in Hindi' : 'Solution'}${hi ? '' : h`<button type="button" data-act="epic" data-t="e">${icon('image')} ${w.eimg ? 'Change picture' : 'Picture'}</button>`}</div>${hi && w.explanation ? h`<div class="nt-en">${w.explanation}</div>` : ''}${hi ? inp('hx', H.explanation, 'हल', true, 'x') : inp('x', w.explanation, 'Shown with the answer key', false, 'x')}${pic(w.eimg, 'e')}</div>
    ${hi ? '' : h`<div class="nt-fl"><div class="nt-lb">Subject</div><div class="nt-cs" style="margin-top:0">${join(names, s => h`<button type="button" class="nt-ck ${w.sec === s ? 'on' : ''}" data-act="esec" data-v="${s}">${s}</button>`)}</div><input class="nt-in" data-e="sec" value="${w.sec}" placeholder="Another name" maxlength="60" autocomplete="off" aria-label="Subject"></div>`}`,
    foot: h`${ico('enav', 'chevL', 'Previous question', h`data-d="-1" ${E.i > 0 ? '' : raw('disabled')}`)}${E.list && left ? h`<button type="button" class="nt-go" data-act="enext">Next mistake</button>` : h`<button type="button" class="nt-go" data-act="ntx">Done</button>`}${ico('enav', 'chevR', E.i < n - 1 ? 'Next question' : 'Add another question', raw('data-d="1"'))}` };
}
function edit(i, lang, o = {}) {
  if (ro() || !X.B) return; const hiF = o.f && /^h/.test(o.f.f); E = { tab: hiF || lang === 'hi' ? 'hi' : 'en', list: !!o.list };
  load(i, { mk: o.f ? o.f.f : '', f: o.f });
  const it = lay({ cls: 'nt-full nt-ed', label: 'Edit question', ed: 1, draw: drawE, leave: flush, closed() { E = null; if (X.B) X.render(); } });
  swipe(it.el.querySelector('.nt-bd'), d => { if (E && !(document.activeElement && document.activeElement.matches('textarea,input') && it.el.contains(document.activeElement))) nav(d); }); mark(it.el);
  it.el.addEventListener('paste', async e => { const f = [...((e.clipboardData && e.clipboardData.items) || [])].find(x => x.type && x.type.startsWith('image/')); if (!f || !E) return; e.preventDefault(); const w = E.w, d = await AX.compressDataUrl(await AX.u.fileToDataURL(f.getAsFile()), 900, .8); if (d) putPic(w, 'q', d); });
}
const mark = el => { const t = el.querySelector('.mk'); if (t) setTimeout(() => t.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }), 60); };
const edLay = () => lays.find(x => x.o.ed);
function nav(d) { const n = E.i + d; if (n < 0) return; flush(); const last = nq(); if (n > last) return; load(n); const b = edLay(); b.draw(false); slideIn(b.el, d); buzz(5); }
const slideIn = (el, d) => { const b = el.querySelector('.nt-bd'); if (!calm() && b.animate) b.animate([{ transform: 'translateX(' + d * 28 + 'px)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' }); };
// a picture goes to the question it was picked for, also when another one is open by then
function putPic(w, t, d) { if (t === 'q') w.img = d; else if (t === 'e') w.eimg = d; else w.oimg[+t] = d; if (E && E.w === w) { const b = edLay(); if (b) b.draw(); } }
const reBann = AX.u.debounce(() => { const b = $('#nt-bn'); if (!b || !E) return; AX.set(b, bann()); if (E.f && !mine().some(f => fkey(f) === fkey(E.f))) X.WS.querySelectorAll('.nt-ed .mkn').forEach(x => x.remove()); }, 500);

/* ---------- replace questions ---------- */
let RP = null;
const RK = { q: ['English', 'Hindi'], key: ['Answers', 'Answers'], sol: ['Solutions', 'Hindi solutions'] };
function readRP() {
  const list = X.numList(RP.nums, nq()), k = list.length, o = { nums: list, en: [], hi: [], key: [], sol: [], hsol: [], warn: [] }; if (!k) return o;
  RP.items.forEach(x => { full(x); if (x.kind === '?' || !x.n) return; const nm = x.kind === 'q' ? seen(x.data) : Object.keys(x.kind === 'key' ? x.data.map : Object.assign({}, x.data.map, x.data.ans)).map(Number), own = nm.length && nm.every(n => list.includes(n)) && !(k === nm.length && nm.every((n, i) => n === i + 1) && list.some((n, i) => n !== i + 1));
    const pos = n => x.kind === 'q' ? x.data.nums.indexOf(n) : nm.indexOf(n), pick = (i, get) => { const n = own ? list[i] : nm[i]; return n == null || !nm.includes(n) ? null : get(pos(n), n); };
    if (nm.length !== k) o.warn.push((x.kind === 'q' ? RK.q[+(x.lang === 'hi')] : RK[x.kind][+(x.lang === 'hi')]) + ': ' + nm.length + ' found for ' + k + (k === 1 ? ' number' : ' numbers'));
    if (x.kind === 'q') { const a = list.map((n, i) => pick(i, p => { const q = x.data.questions[p]; return q && !q.gap && q.q ? q : null; })); o[x.lang] = a; if (x.lang === 'en') { a.forEach((q, i) => { if (q && q.answer != null && o.key[i] == null) o.key[i] = q.answer; if (q && q.explanation && o.sol[i] == null) o.sol[i] = q.explanation; }); } else a.forEach((q, i) => { if (q && q.explanation) o.hsol[i] = q.explanation; }); }
    else if (x.kind === 'key') list.forEach((n, i) => { const v = pick(i, (p, z) => x.data.map[z]); if (v != null) o.key[i] = v; });
    else { const f = x.lang === 'hi' ? 'hsol' : 'sol'; list.forEach((n, i) => { const v = pick(i, (p, z) => x.data.map[z]); if (v) o[f][i] = v; const a = pick(i, (p, z) => x.data.ans[z]); if (a != null && o.key[i] == null) o.key[i] = a; }); } });
  ['en', 'hi', 'key', 'sol', 'hsol'].forEach(f => { for (let i = 0; i < k; i++) if (o[f][i] == null) o[f][i] = null; }); return o;
}
function replace(preset, items) {
  if (ro()) return; RP = { nums: preset ? String(preset) : '', items: items || [] };
  lay({ label: 'Replace questions', rp: 1, draw() {
    const r = readRP(), k = r.nums.length, ch = r.nums.filter((n, i) => r.en[i] || r.hi[i] || r.key[i] != null || r.sol[i] || r.hsol[i]).length, short = r.warn.length && RP.items.some(x => x.kind === 'q');
    return { title: k === 1 ? 'Replace question ' + r.nums[0] : 'Replace questions', sub: 'New text in the place of the old one. The numbers stay.', body: h`
      <div class="nt-fl"><label for="nt-rn">Which numbers?</label><input class="nt-in" id="nt-rn" value="${RP.nums}" placeholder="12, 45, 88-90" inputmode="text" autocomplete="off"></div>
      ${RP.items.length ? join(RP.items, x => trow(x, 'rk', 'rpdrop', [])) : h`<div class="nt-pa"><textarea id="nt-rt" spellcheck="false" aria-label="New text" placeholder="${'1. The new question?\n(A) …  (B) …  (C) …  (D) …\nAnswer: B\nSolution: …'}"></textarea></div>`}
      <div class="nt-rw"><button type="button" class="nt-q s" data-act="rpfiles">${icon('upload', 17)} Files</button><button type="button" class="nt-q s" data-act="rppaste">${icon('copy', 17)} ${RP.items.length ? 'Paste more' : 'Paste'}</button></div>
      ${short ? h`<p class="nt-n b">${r.warn.join('. ')}. The counts must be the same.</p>` : r.warn.length ? h`<p class="nt-n w">${r.warn.join('. ')}.</p>` : ''}
      ${k && RP.items.length ? h`<div class="nt-p">${join(r.nums.slice(0, 40), (n, i) => { const old = X.B.Q[n - 1], a = r.key[i], what = [r.en[i] && 'English', r.hi[i] && 'Hindi', a != null && 'answer ' + L[a], r.sol[i] && 'solution', r.hsol[i] && 'Hindi solution'].filter(Boolean); return h`<div class="nt-f" style="padding-right:16px"><div class="o" style="cursor:default"><b>${n}</b><span>${r.en[i] ? cut(r.en[i].q, 120) : r.hi[i] ? cut(r.hi[i].q, 120) : cut(old.q, 80)}</span><small style="white-space:normal">${what.length ? 'New: ' + what.join(', ') : 'Not found, stays as it is'}${r.en[i] && a == null ? '. No answer yet' : ''}</small></div></div>`; })}</div>
        ${r.en.some(Boolean) ? h`<p class="nt-n">A new English question takes the old picture, Hindi and solution away, unless new ones are here too.</p>` : ''}` : ''}`,
      foot: h`<button type="button" class="nt-go" data-act="rpgo" ${ch && !short ? '' : raw('disabled')}>${ch ? 'Replace ' + fmt.plural(ch, 'question') : 'Replace'}</button>` };
  }, after(el) { const t = el.querySelector('#nt-rt'), n = el.querySelector('#nt-rn'); n.addEventListener('input', () => { RP.nums = n.value; }); n.addEventListener('change', () => topLay().draw()); if (t) t.addEventListener('input', AX.u.debounce(() => { if (t.isConnected && t.value.trim().length > 12) rpText(t.value, ''); }, 700)); }, closed() { RP = null; } });
}
// "1." may be left out for a single question; numbers in the text fill the box above
function rpText(text, name) {
  let list = takeText(text, name); if (list.length === 1 && list[0].kind === '?' && X.numList(RP.nums, nq()).length === 1 && /\n/.test(text)) { const l = takeText('1. ' + text.trim(), name); if (l[0].kind !== '?') list = l; }
  RP.items = RP.items.filter(x => !list.some(y => y.kind === x.kind && y.lang === x.lang && y.kind !== '?')).concat(list).sort((a, b) => rank(a) - rank(b));
  if (!RP.nums.trim()) { const q = list.find(x => x.kind === 'q'), a = q ? seen(q.data) : []; if (a.length && a[a.length - 1] <= nq() && !a.every((n, i) => n === i + 1)) RP.nums = a.join(', '); }
  buzz(8); topLay().draw();
}

/* ---------- as a student ---------- */
let PV = null;
function preview(i) {
  if (!nq()) return UI.toast('Add the questions first', { tone: 'warn' }); PV = { i: Math.min(i || 0, nq() - 1), hi: X.B.lang === 'hi', key: false };
  const it = lay({ cls: 'nt-full nt-pv', label: 'As a student', pv: 1, draw() {
    const q = X.B.Q[PV.i], t = X.stats(), H = PV.hi && q.hi ? q.hi : null, tx = H && H.q.trim() ? H.q : q.q, sol = H && H.explanation.trim() ? H.explanation : q.explanation;
    return { head: h`${ico('ntx', 'x', 'Close')}<div><h2>${q.sec || 'Question'} ${PV.i + 1}<span style="color:var(--sub);font-weight:500"> of ${t.n}</span></h2></div>${t.hiAny ? h`<button type="button" class="nt-q s" data-act="pvl">${PV.hi ? 'English' : 'हिंदी'}</button>` : ''}`,
      body: h`<div class="q" ${H ? raw('lang="hi"') : ''}>${tx}</div>${q.img ? h`<img src="${q.img}" alt="">` : ''}<div style="display:flex;flex-direction:column;gap:10px">${join(N4, j => h`<div class="nt-po ${PV.key && q.answer === j ? 'on' : ''}"><b>${L[j]}</b><span style="min-width:0">${(H && H.options[j].trim() ? H.options[j] : q.options[j])}${q.oimg[j] ? h`<img src="${q.oimg[j]}" alt="">` : ''}</span></div>`)}</div>
        ${PV.key ? h`<div class="q" style="font-size:16px;line-height:26px;padding-top:6px"><b>${q.answer == null ? 'No answer set' : 'Answer: ' + L[q.answer]}</b>${sol ? '\n' + sol : ''}</div>${q.eimg ? h`<img src="${q.eimg}" alt="">` : ''}` : ''}`,
      foot: h`${ico('pvn', 'chevL', 'Previous question', h`data-d="-1" ${PV.i ? '' : raw('disabled')}`)}<button type="button" class="nt-go" data-act="pvk">${PV.key ? 'Hide the answer' : 'Show the answer'}</button>${ico('pvn', 'chevR', 'Next question', h`data-d="1" ${PV.i < t.n - 1 ? '' : raw('disabled')}`)}` };
  } });
  swipe(it.el.querySelector('.nt-bd'), d => X.ACTS.pvn({ dataset: { d } }));
}

/* ---------- drawing ---------- */
let hist = false;
const badge = AX.u.debounce(() => { const b = $('.nt-tab[data-s="5"] b'); if (b && X.B) { const n = nq() ? String(real().length || '') : ''; if (b.textContent !== n) { b.textContent = n; b.classList.remove('nt-pop'); void b.offsetWidth; b.classList.add('nt-pop'); } } }, 260);
function chrome() {
  const W = X.WS, B = X.B, tab = tabOf(B.step), rail = W.querySelector('#bw-rail'); W.dataset.tab = tab; okId();
  if (!W.querySelector(':scope>.nt-mesh')) {
    W.insertAdjacentHTML('afterbegin', '<div class="nt-mesh"></div>'); W.insertAdjacentHTML('beforeend', '<div class="nt-top"></div><div class="nt-dk"></div>'); if ((navigator.deviceMemory || 8) < 4) W.classList.add('lite');
    const mn = W.querySelector('#bw-main'); if (!mn.dataset.nt) { mn.dataset.nt = 1; mn.addEventListener('scroll', () => W.classList.toggle('sc', mn.scrollTop > 6), { passive: true }); wire(W); }
  }
  if (!hist) { hist = true; if (!(history.state && history.state.nt)) history.pushState({ nt: 1 }, ''); } document.body.classList.add('nt-on');
  { const kind = ro() ? 'View test' : B.id ? 'Edit test' : 'New test'; AX.set(W.querySelector('#bw-t'), h`<span class="ka">${kind}</span><span class="kb">${B.meta.title || kind}</span>`); }
  AX.set(W.querySelector('#bw-ta'), ro() || B.justPublished ? '' : h`${ico('ntundo', 'undo', B.undo.length ? 'Undo: ' + B.undo[B.undo.length - 1].t : 'Undo', B.undo.length ? '' : raw('disabled'))}${nq() && tab < 2 ? ico('nteye', 'eye', 'See as a student') : ''}`);
  if (!rail.querySelector('.nt-tabs')) AX.set(rail, h`<div class="nt-tabs"><i></i>${join(TABS, (x, i) => h`<button type="button" class="nt-tab" data-act="step" data-s="${[2, 5, 6][i]}">${x}${i === 1 ? raw('<b></b>') : ''}</button>`)}</div>`);
  rail.querySelector('.nt-tabs>i').style.transform = 'translateX(' + tab * 100 + '%)';
  rail.querySelectorAll('.nt-tab').forEach((b, i) => { b.classList.toggle('on', i === tab); if (i === tab) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  const cd = W.querySelector('#nt-cd'); if (cd) cd.textContent = hm(B.meta.duration || 180); badge();
}
function render() {
  const B = X.B, tab = B.justPublished && B.step === 6 ? 9 : tabOf(B.step), dir = !was || was.b !== B || was.tab === tab ? '' : tab > was.tab ? 'fwd' : 'back'; if (!was || was.b !== B) { pg = 0; open = new Set(); fc = null; } was = { b: B, tab };
  AX.set($('#bw-in'), h`<div class="nt-pg ${dir}">${tab === 9 ? vEnd() : [vPaper, vCheck, vPub][tab]()}</div>`);
  const d = X.WS.querySelector(':scope>.nt-dk'), foot = tab === 9 ? h`<button type="button" class="nt-go" data-act="pubDone">Done</button>` : tab === 0 ? paperDock() : tab === 1 ? h`${ico('step', 'arrowL', 'Back to Paper', raw('data-s="2"'))}<button type="button" class="nt-go" data-act="step" data-s="6">Next: Publish</button>` : pubDock();
  AX.set(d, foot); d.classList.toggle('up', !!(tab === 2)); fitAll(X.WS);
  lays.forEach(l => { if (/nt-set/.test(l.o.cls || '')) l.draw(); });
}
function wire(W) {
  W.addEventListener('input', e => { const t = e.target; if (t.matches('.nt-nm textarea')) { if (/\n/.test(t.value)) { t.value = t.value.replace(/\s*\n\s*/g, ' '); m().title = t.value; t.blur(); } fit(t); const s = $('[data-act=ntname]'); if (s) s.remove(); }
    if (t.dataset.e && E) { const f = t.dataset.e, w = E.w, H = w.hi, v = t.value; if (f === 'q') w.q = v; else if (f === 'x') w.explanation = v; else if (f === 'sec') w.sec = v.trim(); else if (f === 'hq') H.q = v; else if (f === 'hx') H.explanation = v; else if (f[0] === 'h') H.options[+f[2]] = v; else w.options[+f[1]] = v; t.classList.remove('mk'); if (t.tagName === 'TEXTAREA') fit(t); reBann(); } });
  W.addEventListener('change', e => { const t = e.target; if (t.dataset.tk || t.dataset.rk) { const l = t.dataset.tk ? X.B.tray : RP.items, i = l.findIndex(x => x.id === (t.dataset.tk || t.dataset.rk)), [k, g] = t.value.split('|'); if (i < 0 || !k) return; const x = l[i]; l[i] = Object.assign({ id: x.id, name: x.name }, R.as(k, g, x.text)); if (t.dataset.tk) TR = TR ? Object.assign(TR, { over: null }) : null; topLay().draw(); } if (t.dataset.tover != null) { TR.over = t.checked; topLay().draw(); } });
}
const redraw = () => { if (tabOf(X.B.step) === 1 && !lays.length) { const y = $('#bw-main').scrollTop; X.render(); $('#bw-main').scrollTop = y; } else X.render(); };
const byKey = k => finds().find(f => fkey(f) === k) || (E ? mine().find(f => fkey(f) === k) : null);
// a finding is settled: its card leaves, then the list closes up
function settled(el) { const c = el.closest('.nt-f,.nt-fx'), done = () => { if (X.B) redraw(); }; if (E) return; if (!c || calm()) return done(); const r = c.classList.contains('nt-fx') ? [c, c.previousElementSibling] : [c, c.nextElementSibling && c.nextElementSibling.matches('.nt-fx') ? c.nextElementSibling : null]; r.forEach(x => x && x.classList.add('nt-gone')); setTimeout(done, 240); }
const clip = async () => { try { return navigator.clipboard && navigator.clipboard.readText ? await navigator.clipboard.readText() : null; } catch (e) { return null; } };
const pick = async () => { const fs = await AX.u.pickFile('', true), out = [], bad = []; if (!fs || !fs.length) return []; const close = UI.toast('Reading ' + (fs.length === 1 ? fs[0].name : fs.length + ' files') + '…', { ms: 60000 }); for (const f of fs.slice(0, 12)) { try { const t = await readFile(f, () => {}); if (t.trim()) out.push([t, f.name]); else bad.push(f.name + ' is empty'); } catch (e) { bad.push(f.name + ': ' + e.message); } } close(); if (bad.length) UI.toast(bad.join('. '), { tone: 'bad', ms: 7000 }); return out; };

Object.assign(X.ACTS, {
  ntx() { const l = topLay(); if (l) l.close(); }, ntset: () => setSheet(), ntold(el) { const k = el.dataset.k; X.B.dirty = false; AX.openTest(null, { draft: k }); },
  ntname() { const n = nextName(); if (!n) return; const c = cm(n.t); Object.assign(m(), { title: n.s, duration: c.d, correct: c.c, wrong: c.w }); if (n.t.folder_id && !m().folder_id) m().folder_id = n.t.folder_id; change('Name filled in'); buzz(); X.render(); },
  ntstep(el) { const k = el.dataset.k, i = $('#nt-i-' + k), d = +el.dataset.d, v = Math.max(k === 'wrong' ? 0 : k === 'duration' ? 5 : 1, Math.min(k === 'duration' ? 600 : 100, (+i.value || 0) + d)); m()[k] = v; X.B.typing = 's:' + k; X.dirty(); buzz(4); topLay().draw(); const j = $('#nt-i-' + k); j.classList.add('nt-pop'); },
  ntdur(el) { m().duration = +el.dataset.v; X.dirty(); buzz(4); topLay().draw(); }, ntpre(el) { const p = PRE[+el.dataset.v]; Object.assign(m(), { duration: p[1], correct: p[2], wrong: p[3] }); X.dirty(); buzz(4); topLay().draw(); }, preset0() { m().wrong = 0; X.dirty(); buzz(4); topLay().draw(); },
  ntfold(el) { const k = 'n' + el.dataset.k; X.FOLD[k] = !X.FOLD[k]; el.parentElement.classList.toggle('open', X.FOLD[k]); el.setAttribute('aria-expanded', X.FOLD[k]); buzz(4); },
  ntundo() { const t = X.undo(); if (t) { fc = null; buzz(12); UI.toast('Undone: ' + t); } },
  async ntpaste() { const v = await clip(); if (!X.B) return; if (v && v.trim()) return intake(takeText(v, '')); if (v === '') UI.toast('Nothing is copied yet. Copy the text first.', { tone: 'warn' }); if (topLay() && topLay().o.tray) topLay().close(); boxSheet(null); },
  async ntuse2() { const t = $('#nt-t'); if (t.value.trim()) return useText(t.value); const v = await clip(); if (!t.isConnected) return; if (v && v.trim()) return useText(v); t.focus(); UI.toast(v === null ? 'Long press in the box, then tap Paste' : 'Nothing is copied yet. Copy the text first.', { tone: 'warn' }); },
  async ntfiles() { const a = await pick(), k = PB; if (!a.length || !X.B) return; const list = a.flatMap(([t, n]) => { if (k && a.length === 1) { const r = item(R.as(k.k, k.l, t), n); if (r.n) return [r]; } return takeText(t, n); }); if (topLay() && topLay().o.box) topLay().close(); intake(list); },
  ntlay(el) { boxSheet(KIND.filter(k => !k.side)[+el.dataset.i]); }, nthk() { const k = PB && PB.l === 'hi' ? kindOf('key', 'en') : kindOf('key', 'hi'); topLay().close(); boxSheet(k); }, nttray: () => { TR = null; traySheet(); },
  ntsees(el) { X.B.lang = el.dataset.l; X.B.view.mode = 'all'; topLay().close(); X.go(5); },
  ntempty(el) { const { k, l } = el.dataset, B = X.B, hi = l === 'hi', t = kindOf(k, l).t; if (k === 'q' && !hi) B.Q = []; else B.Q.forEach(q => { if (k === 'q') { if (q.hi) { q.hi.q = ''; q.hi.options = ['', '', '', '']; } } else if (k === 'key') { if (hi) q.hk = null; else q.answer = null; } else if (hi) { if (q.hi) q.hi.explanation = ''; if (q.sa) q.sa[1] = null; } else { q.explanation = ''; q.eimg = null; if (q.sa) q.sa[0] = null; } if (q.hi && X.hiEmpty(q.hi)) q.hi = null; }); B.view.sel.clear(); change(t + ' removed', true); topLay().close(); X.render(); UI.toast(t + ' removed', { action: { label: 'Undo', fn: () => X.ACTS.ntundo() } }); },
  ntimp(el) { const s = el.dataset.s, hi = el.dataset.l === 'hi'; topLay().close(); if (s === 'sol') return X.explainModal(hi ? 'hi' : undefined); return hi ? X.doImportHi(s) : X.doImport(s); }, nttype() { topLay().close(); edit(nq()); },
  async ntsee(el) { const T = () => RP ? RP.items : X.B.tray || [], x = T().find(y => y.id === el.dataset.id); if (!x) return; const v = AX.textEditor ? await AX.textEditor({ title: x.name || 'Text', value: x.text }) : null; if (v == null || v === x.text || !X.B) return; const l = T(), i = l.indexOf(x); if (i < 0) return; l[i] = x.kind === '?' ? item(R.sort(v, x.name)[0], x.name) : Object.assign({ id: x.id, name: x.name }, R.as(x.kind, x.lang, v)); X.saveDraft(); topLay().draw(); },
  ntdrop(el) { X.B.tray = X.B.tray.filter(x => x.id !== el.dataset.id); TR = null; X.saveDraft(); topLay().draw(); }, ntmode(el) { TR.mode = el.dataset.v; TR.pick = true; TR.over = null; buzz(4); topLay().draw(); }, ntapply() { const P = planOf(); if (P.en.length && TR.mode === 'rep') { const it = X.B.tray.filter(x => x.kind !== '?' && x.n), n = P.rep.join(', '); X.B.tray = X.B.tray.filter(x => !it.includes(x)); TR = null; topLay().close(); return replace(n, it); } apply(); topLay().close(); },
  ntb(el) { const i = +el.dataset.i, j = +el.dataset.j, q = X.B.Q[i]; if (ro() || !q) return; q.answer = q.answer === j ? null : j; if (q.hk != null && q.answer != null) q.hk = q.answer; buzz(6); X.B.note = 'Answer ' + (i + 1); X.dirty(true); const r = $('[data-om="' + i + '"]'); r.classList.remove('df'); r.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', q.answer === k)); $('#nt-oc').textContent = X.keyCount() + ' of ' + nq(); const s = document.createElement('div'); s.innerHTML = AX.html(stack()); $('#nt-st').replaceWith(s.firstElementChild); },
  ntpg(el) { pg = +el.dataset.p; wave = pg; const t = document.createElement('div'); t.innerHTML = AX.html(omr()); $('#nt-om').replaceWith(t.firstElementChild); $('#nt-om').scrollIntoView({ block: 'start' }); },
  // Check
  ntview(el) { slide(el, el.dataset.v === 'all' ? 1 : 0); X.B.view.mode = el.dataset.v; buzz(4); setTimeout(() => { if (X.B) { X.render(); $('#bw-main').scrollTop = 0; } }, calm() ? 0 : 220); }, ntgrp(el) { open.add(el.dataset.g); redraw(); },
  ntopen(el) { const f = byKey(el.dataset.f); if (!f || f.i < 0) return; if (ro()) return preview(f.i); if (f.k === 'sec') return X.secModal(); edit(f.i, null, { f, list: true }); },
  ntfine(el) { const f = byKey(el.dataset.f); if (!f) return; let Q = X.B.Q; if (E) { Q = Q.slice(); const i = Q.indexOf(E.q); if (i >= 0) Q[i] = slim(E.w); } const sig = okSig(f, Q); okSet(sig, true); buzz(8);
    if (E) AX.set($('#nt-bn'), bann()); else settled(el); badge(); UI.toast('Marked as fine', { action: { label: 'Undo', fn: () => { if (!X.B) return; okSet(sig, false); if (E) AX.set($('#nt-bn'), bann()); else redraw(); badge(); } } }); },
  ntfix(el) { const f = byKey(el.dataset.f); if (!f) return; if (E) { if (C.fix(E.w, f)) edLay().draw(); return; } if (C.fix(X.B.Q[f.i], f)) { buzz(10); change(f.fix + ', question ' + (f.i + 1), true); settled(el); } },
  ntfixall(el) { const k = el.dataset.k, a = finds().filter(f => f.k === k && safe(f)); let n = 0; a.forEach(f => { if (C.fix(X.B.Q[f.i], f)) n++; }); if (n) { buzz(12); change(a[0].fix + ' in ' + n, true); redraw(); UI.toast(fmt.plural(n, 'question') + ' fixed', { action: { label: 'Undo', fn: () => X.ACTS.ntundo() } }); } },
  ntsay(el) { const f = byKey(el.dataset.f), j = +el.dataset.j; if (!f) return; if (E) { E.w.answer = j; if (E.w.hk != null) E.w.hk = j; return edLay().draw(); } const q = X.B.Q[f.i]; q.answer = j; if (q.hk != null) q.hk = j; buzz(10); change('Answer ' + (f.i + 1) + ' is ' + L[j]); settled(el); },
  nttools: el => UI.menu(el, [{ label: 'Replace some questions', icon: 'refresh', fn: () => replace() }, { label: 'Select several', icon: 'checkCircle', fn: () => { X.B.view.selMode = !X.B.view.selMode; X.B.view.sel.clear(); X.render(); } }, { label: 'Subjects', icon: 'layers', fn: () => X.secModal() }, { label: 'Find and replace a word', icon: 'search', fn: () => X.findModal() }, { sep: true }, { label: 'Download as a TXT file', icon: 'download', fn: txt }, { label: 'Download for another test (.json)', icon: 'download', fn: () => AX.u.download(fname() + '.json', JSON.stringify({ title: m().title, duration: +m().duration || 180, correct: +m().correct, wrong: +m().wrong, lockBack: !!m().lock_back, questions: X.B.Q.map(AX.qkit.outQ) }), 'application/json') }, { sep: true }, { label: 'Delete all questions', icon: 'trash', tone: 'danger', fn: async () => { if (await UI.confirm({ title: 'Delete all ' + nq() + ' questions?', text: 'The published test changes only when you publish. Undo brings them back.', yes: 'Delete all', tone: 'danger' })) { X.B.Q = []; X.B.view.sel.clear(); change('All questions deleted', true); X.render(); } } }]),
  // editor
  etab(el) { slide(el, el.dataset.v === 'hi' ? 1 : 0); E.tab = el.dataset.v; E.mk = ''; buzz(4); setTimeout(() => { if (E) edLay().draw(); }, calm() ? 0 : 200); },
  ekey(el) { const j = +el.dataset.j, w = E.w; w.answer = w.answer === j ? null : j; if (w.hk != null && w.answer != null) w.hk = w.answer; buzz(8); edLay().el.querySelectorAll('.nt-eo .b').forEach((b, k) => { b.classList.toggle('on', w.answer === k); b.setAttribute('aria-pressed', w.answer === k); }); AX.set($('#nt-bn'), bann()); },
  esec(el) { E.w.sec = E.w.sec === el.dataset.v ? '' : el.dataset.v; buzz(4); edLay().draw(); }, enav(el) { nav(+el.dataset.d); },
  enext() { const i = E.i, k = E.f; flush(); const F = real().filter(f => f.i >= 0 && !f.whole), n = F.filter(f => f.i > i).sort((a, b) => a.i - b.i)[0] || F.sort((a, b) => a.i - b.i)[0]; void k; if (!n || (n.i === i && F.length === F.filter(f => f.i === i).length)) { edLay().close(); if (!n) UI.toast('No mistakes left'); return; } E.tab = n.f[0] === 'h' ? 'hi' : 'en'; load(n.i, { mk: n.f, f: n }); const b = edLay(); b.draw(false); slideIn(b.el, 1); mark(b.el); buzz(8); },
  eundo() { flush(); const i = E.i, t = X.undo(); if (!t) return; fc = null; buzz(12); UI.toast('Undone: ' + t); if (!nq()) return edLay().close(); load(Math.min(i, nq() - 1)); edLay().draw(); },
  epic(el) { const t = el.dataset.t, w = E.w, big = t === 'q' || t === 'e'; UI.menu(el, [{ label: 'From the phone', icon: 'image', fn: async () => { const f = await AX.u.pickFile('image/*'); if (!f) return; const d = await AX.compressDataUrl(await AX.u.fileToDataURL(f), big ? 900 : 520, .8); if (d) putPic(w, t, d); else UI.toast('Could not use this picture', { tone: 'bad' }); } }, { label: 'Cut out of a PDF', icon: 'scan', fn: async () => { if (!AX.cropFromPdf) return; const d = await AX.cropFromPdf({ title: 'Picture for question ' + (E.i + 1), maxW: big ? 900 : 520 }); if (d) putPic(w, t, d); } }]); },
  edrop(el) { putPic(E.w, el.dataset.t, null); },
  emenu(el) { const i = E.i, go = f => () => { flush(); f(X.B.Q[i]); }; UI.menu(el, [{ label: 'Replace with a new question', icon: 'refresh', fn: go(() => { edLay().close(); replace(i + 1); }) }, { label: 'See as a student', icon: 'eye', fn: go(() => preview(i)) }, { label: 'Duplicate', icon: 'copy', fn: go(q => { X.B.Q.splice(i + 1, 0, X.copyQ(q)); change('Question ' + (i + 1) + ' duplicated', true); load(i + 1); edLay().draw(false); }) }, { label: 'Move to another number', icon: 'sort', fn: go(async q => { const v = await UI.prompt({ title: 'Move question ' + (i + 1), label: 'New number (1 – ' + nq() + ')', type: 'number', value: i + 1 }); if (v == null || !E) return; const n = Math.max(1, Math.min(nq(), parseInt(v, 10) || 1)) - 1; X.B.Q.splice(i, 1); X.B.Q.splice(n, 0, q); X.B.view.sel.clear(); change('Question ' + (i + 1) + ' moved', true); load(n); edLay().draw(false); }) }, { label: 'Copy the text', icon: 'copy', fn: go(async q => { if (await AX.u.copy(q.q + '\n' + q.options.map((o, j) => '(' + L[j] + ') ' + o).join('\n'))) UI.toast('Copied'); }) }, { sep: true }, { label: 'Delete', icon: 'trash', tone: 'danger', fn: () => { X.B.Q.splice(i, 1); X.B.view.sel.clear(); change('Question ' + (i + 1) + ' deleted', true); const n = nq(); E.q = null; if (!n) return edLay().close(); load(Math.min(i, n - 1)); edLay().draw(false); UI.toast('Question ' + (i + 1) + ' deleted', { action: { label: 'Undo', fn: () => { if (E) X.ACTS.eundo(); else X.ACTS.ntundo(); } } }); } }]); },
  // replace
  async rppaste() { const v = await clip(); if (!RP) return; if (v && v.trim()) return rpText(v, ''); const t = $('#nt-rt'); if (t) t.focus(); UI.toast(v === null ? 'Long press in the box, then tap Paste' : 'Nothing is copied yet. Copy the text first.', { tone: 'warn' }); }, async rpfiles() { const a = await pick(); if (RP) a.forEach(([t, n]) => rpText(t, n)); }, rpdrop(el) { RP.items = RP.items.filter(x => x.id !== el.dataset.id); topLay().draw(); },
  rpgo() { const r = readRP(), first = r.nums[0] - 1; X.B.note = fmt.plural(r.nums.length, 'question') + ' replaced'; const x = X.replaceApply(r, i => r.key[i]); if (!x.n) return UI.toast('Nothing to change: this is already there', { tone: 'warn' }); buzz(14); topLay().close(); X.B.view.mode = 'all'; Object.assign(X.B.view, { filter: 'all', sec: null, find: '' }); X.B.view.page = Math.floor(first / 20); X.go(5); setTimeout(() => { const e = $('#bq-' + first); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1800); } }, 300); UI.toast(fmt.plural(x.n, 'question') + ' replaced', { action: { label: 'Undo', fn: () => X.ACTS.ntundo() } }); if (x.noAns) UI.toast(fmt.plural(x.noAns, 'new question') + ' without an answer', { tone: 'warn', ms: 6000 }); },
  // as a student
  nteye() { const v = X.B.view; preview(tabOf(X.B.step) === 1 && v.mode === 'all' ? v.page * 20 : 0); }, pvl() { PV.hi = !PV.hi; topLay().draw(); }, pvk() { PV.key = !PV.key; topLay().draw(); }, pvn(el) { const n = PV.i + +el.dataset.d; if (n < 0 || n >= nq()) return; PV.i = n; const l = lays.find(x => x.o.pv); l.draw(false); slideIn(l.el, +el.dataset.d); buzz(4); },
  ntway(el) { slide(el, el.dataset.v === 'live' ? 1 : 0); buzz(4); setTimeout(() => { if (X.B) X.ACTS[el.dataset.v === 'live' ? 'modeLive' : 'openNow'](); }, calm() ? 0 : 220); }
});
const fname = () => (m().title || 'test').replace(/[^\w\u0900-\u097F]+/g, '_').replace(/^_|_$/g, '') || 'test';
// one file with everything; the tray reads it again, part by part
function txt() {
  const Q = X.B.Q, hi = Q.some(q => q.hi), opt = o => o.map((x, j) => '(' + L[j] + ') ' + (x || '')).join('\n'), out = [(m().title || 'Test'), Q.map((q, i) => (i + 1) + '. ' + q.q + '\n' + opt(q.options)).join('\n\n')];
  out.push('ANSWER KEY\n\n' + Q.map((q, i) => q.answer == null ? '' : (i + 1) + '. (' + L[q.answer] + ')').filter(Boolean).join('\n')); if (Q.some(q => q.explanation)) out.push('SOLUTIONS\n\n' + Q.map((q, i) => q.explanation ? 'Q' + (i + 1) + '. ' + q.explanation : '').filter(Boolean).join('\n\n'));
  if (hi) out.push('हिंदी प्रश्न', Q.map((q, i) => q.hi ? (i + 1) + '. ' + q.hi.q + '\n' + opt(q.hi.options) : '').filter(Boolean).join('\n\n')); if (Q.some(q => q.hi && q.hi.explanation)) out.push('हल\n\n' + Q.map((q, i) => q.hi && q.hi.explanation ? 'Q' + (i + 1) + '. ' + q.hi.explanation : '').filter(Boolean).join('\n\n'));
  AX.u.download(fname() + '.txt', '\uFEFF' + out.join('\n\n') + '\n', 'text/plain;charset=utf-8');
}
// Back (the phone's button, Escape) closes the top layer first: a menu, a sheet, then it asks about the test
function back() { const p = document.querySelector('.pop'); if (p) { p.remove(); return true; } const u = UI.top(); if (u) { u.close(); return true; } if (lays.length) { topLay().close(); return true; } return false; }
let leaving = false;
addEventListener('popstate', () => {
  if (leaving) { leaving = false; if (X.B && X.WS && AX.bwPhone.on()) { history.pushState({ nt: 1 }, ''); hist = true; } return; }
  if (!hist) return; hist = false; if (!X.B || !X.WS) return; history.pushState({ nt: 1 }, ''); hist = true; if (!back()) X.ACTS.close();
});

AX.bwPhone = {
  on: () => UI.isPhone() && document.documentElement.dataset.theme !== 'dark',
  chrome, render, edit, replace, back,
  // another look is needed (turned, dark): the sheets and the colours of this one go
  off() { document.body.classList.remove('nt-on'); while (lays.length) { const l = lays.pop(); if (l.o.leave) l.o.leave(); l.el.remove(); } E = null; if (X.WS) { X.WS.classList.remove('lay', 'sc'); X.WS.querySelectorAll(':scope>.nt-mesh,:scope>.nt-top,:scope>.nt-dk').forEach(x => x.remove()); } },
  gone() { lays.length = 0; E = RP = PV = TR = PB = null; was = fc = null; document.body.classList.remove('nt-on'); hist = false; setTimeout(() => { if (!hist && history.state && history.state.nt) { leaving = true; history.back(); } }, 60); },
  saved(t) { const e = $('#bw-s'); if (e) e.textContent = X.B.ro ? 'View only' : X.B.draftFail ? 'Too big for a draft here. Publish before closing' : !X.B.dirty && X.B.id ? 'Published' : X.B.saving ? 'Saving' : 'Saved on this phone'; }
};
})();
