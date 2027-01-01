/* v3.js: the student app's design. It is the only design: there is no switch back to the older look.
   It draws every screen; sign-in, the catalog, the exam engine (timer, saving answers, submit) and the server
   calls are the engine files app1.js … app28.js, which it calls (cbt_catalog, openTest, openReview, the store page).
   It lives inside a Shadow DOM so its styles (v3.css) and the engine's own styles never affect each other. */
(function(){
'use strict';
if(window.__v3)return;window.__v3=1;
const V3VER=189;
const lsGet=(k,d)=>{try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v)}catch(e){return d}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
/* the new design is the only design now: the old cbt_v3=false choice is ignored. cbt_v3_ci is set only by the
   automated tests (tests/e2e), which still check the exam engine's own pages; no student can reach it. */
const v3On=()=>!lsGet('cbt_v3_ci',false);

/* ---------- host + shadow root ---------- */
let host=null,root=null,booted=false;
const gStyle=document.createElement('style');gStyle.id='v3g';
gStyle.textContent=`body.v3on:not(.v3old):not(.intest) .hdr,body.v3on:not(.v3old):not(.intest):not(.x3ins) #app,body.v3on:not(.v3old):not(.intest) #bnav,body.v3on:not(.v3old):not(.intest) .instbar{display:none!important}
body.v3on:not(.v3old):not(.intest){padding:0!important;background:var(--v3bg,#f5f5f3)!important}
body.intest #v3host,body:not(.v3on) #v3host{display:none!important}
:where(html.v3c) .btn{color:var(--onpri3,#fff)}
body.v3on #layer .modal .box{border-radius:24px;background:var(--surface);color:var(--tx);font-family:Geist,system-ui,sans-serif}
body.v3on #layer .modal .btn{border-radius:14px;min-height:46px;font-weight:600}
body.v3on #layer .modal h2,body.v3on #layer .modal h3{font-family:Geist,system-ui,sans-serif;letter-spacing:-.02em;font-weight:650}`;
function ensureHost(){
  if(host)return;
  document.head.appendChild(gStyle);
  if(!document.getElementById('v3font')){const f=document.createElement('link');f.id='v3font';f.rel='stylesheet';f.href='https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600;700&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@500&display=swap';f.onload=()=>{try{document.fonts.load('56px "Instrument Serif"');document.fonts.load('500 10px "JetBrains Mono"')}catch(e){}};document.head.appendChild(f)}
  host=document.createElement('div');host.id='v3host';host.style.visibility='hidden';
  document.body.appendChild(host);
  root=host.attachShadow({mode:'open'});
  root.innerHTML=`<link rel="stylesheet" href="v3.css?v=${V3VER}"><div class="app" id="app3">${SKEL}</div>`;
  root.querySelector('link').addEventListener('load',()=>{host.style.visibility=''});
  setTimeout(()=>{host.style.visibility=''},2500);
}

/* ---------- helpers (scoped to the shadow root) ---------- */
const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
const esc3=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const DAY=864e5;
const nowMs=()=>typeof srvNow==='function'?srvNow():Date.now();
const fD=(d,o)=>new Date(d).toLocaleDateString('en-IN',o);
const fT=d=>new Date(d).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',hour12:true}).replace(/\s?(am|pm)$/i,(x,a)=>' '+a.toUpperCase());
const dS=d=>fD(d,{day:'numeric',month:'short',year:'numeric'});
const dur=m=>m>=60?`${Math.floor(m/60)} h${m%60?` ${m%60} min`:''}`:`${m} min`;
const fmtN=n=>Number(n||0).toLocaleString('en-IN');
const day0=t=>{const d=new Date(t);d.setHours(0,0,0,0);return d.getTime()};
const dayWord=t=>{const k=Math.round((day0(t)-day0(nowMs()))/DAY);return k===0?'Today':k===1?'Tomorrow':k===-1?'Yesterday':fD(t,{weekday:'short',day:'numeric',month:'short'})};
const P={zup:'<path d="m7 12 5-5 5 5"/><path d="m7 18 5-5 5 5"/>',zdn:'<path d="m7 6 5 5 5-5"/><path d="m7 12 5 5 5-5"/>',shield:'<path d="M12 3 4.5 6v5.6c0 4.5 3.1 8.1 7.5 9.4 4.4-1.3 7.5-4.9 7.5-9.4V6z"/>',steth:'<path d="M5 3v5a5 5 0 0 0 10 0V3"/><path d="M10 13v1.5a4.5 4.5 0 0 0 9 0V12"/><circle cx="19" cy="10" r="2"/>',podium:'<path d="M9 21v-9h6v9"/><path d="M3 21v-5h6"/><path d="M15 21v-7h6v7"/><path d="M2 21h20"/><path d="m12 3 1 2 2.1.3-1.5 1.5.4 2.1-2-1-2 1 .4-2.1L8.9 5.3 11 5z"/>',results:'<path d="M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2"/><rect x="9" y="2.5" width="6" height="3.5" rx="1"/><path d="M9 17v-3"/><path d="M12 17v-6"/><path d="M15 17v-4.5"/>',mistake:'<path d="M5 19.5V4.5A2.5 2.5 0 0 1 7.5 2H19v16H7.5A2.5 2.5 0 0 0 5 20.5 1.5 1.5 0 0 0 6.5 22H19"/><path d="m10 7 4 4"/><path d="m14 7-4 4"/>',tracker:'<path d="M8 2v4"/><path d="M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/><path d="m9 15.5 2 2 4-4"/>',hourglass:'<path d="M6 2h12"/><path d="M6 22h12"/><path d="M7.5 2v3.2a4 4 0 0 0 1.6 3.2L12 11l2.9-2.6a4 4 0 0 0 1.6-3.2V2"/><path d="M7.5 22v-3.2a4 4 0 0 1 1.6-3.2L12 13l2.9 2.6a4 4 0 0 1 1.6 3.2V22"/>',calPlus:'<path d="M8 2v4"/><path d="M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/><path d="M12 13.5v5"/><path d="M9.5 16h5"/>',xp:'<path d="M13 2 4.5 13.5h6.5L10 22l8.5-11.5H12z"/>',practice:'<path d="M11 6h10"/><path d="M11 12h10"/><path d="M11 18h10"/><path d="m3 6 1.6 1.6L7.8 4.4"/><path d="m3 12 1.6 1.6 3.2-3.2"/><path d="m3 18 1.6 1.6 3.2-3.2"/>',wallet:'<path d="M19 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v3.5"/><path d="M3 6v12a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-2.5"/><path d="M21 12.5h-3a2 2 0 0 0 0 4h3z"/>',trend:'<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',store:'<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',resources:'<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z"/><path d="M8.5 13h7"/><path d="M8.5 16h4.5"/>',flame:'<path d="M12 3c.5 3 3.5 4.6 4.6 7.4A6 6 0 1 1 6.3 13c.5-1.6 1.6-2.6 2.6-3.2.2 1.6 1 2.7 2.1 3.2C10.6 9.6 11 5.8 12 3z"/>',tear:'<path d="M12 3C12 3 18 9.5 18 14.2A6 6 0 0 1 6 14.2C6 9.5 12 3 12 3Z"/><path d="M9.2 15a2.9 2.9 0 0 0 2.6 2.6"/>',eye:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',folder:'<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z"/>',star:'<path d="M11.5 2.3a.6.6 0 0 1 1 0l2.6 5.4 5.9.9a.6.6 0 0 1 .3 1l-4.3 4.2 1 5.9a.6.6 0 0 1-.8.6L12 17.6l-5.3 2.8a.6.6 0 0 1-.8-.6l1-5.9-4.3-4.2a.6.6 0 0 1 .3-1l5.9-.9z"/>',
 home:'<path class="f" d="M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2h-4v-6a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v6H5a2 2 0 0 1-2-2z"/>',
 tests:'<path class="f" d="M7 3h6.5L19 8.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M13 3v4a1.5 1.5 0 0 0 1.5 1.5H19"/><path d="m8.6 14.6 2.2 2.2 4.6-4.6"/>',
 tools:'<rect class="f" x="3.5" y="3.5" width="7" height="7" rx="2"/><rect class="f" x="13.5" y="3.5" width="7" height="7" rx="2"/><rect class="f" x="3.5" y="13.5" width="7" height="7" rx="2"/><path d="M17 13.8v6.4"/><path d="M13.8 17h6.4"/>',
 lib:'<rect class="f" x="3.5" y="4" width="4.6" height="16.5" rx="1.3"/><rect class="f" x="9.7" y="4" width="4.6" height="16.5" rx="1.3"/><rect class="f" x="16.2" y="4.6" width="4.6" height="16" rx="1.3" transform="rotate(-12 18.5 12.6)"/><path d="M5.8 8h0"/><path d="M12 8h0"/>',
 stats:'<rect class="f" x="3.5" y="12" width="4.6" height="8.5" rx="1.3"/><rect class="f" x="9.7" y="7" width="4.6" height="13.5" rx="1.3"/><rect class="f" x="15.9" y="3.5" width="4.6" height="17" rx="1.3"/>',
 menu:'<path d="M4.5 6.5h15"/><path d="M8 12h8"/><path d="M4.5 17.5h15"/>',
 wifiOff:'<path d="M12 20h.01"/><path d="M8.5 16.4a5 5 0 0 1 7 0"/><path d="M5 12.9a10 10 0 0 1 5.2-2.8"/><path d="M19 12.9a10 10 0 0 0-2.3-1.7"/><path d="M2 8.8a15 15 0 0 1 4.2-2.6"/><path d="M22 8.8A15 15 0 0 0 11 5"/><path d="m2 2 20 20"/>',bell:'<path d="M10.3 21a2 2 0 0 0 3.4 0"/><path d="M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/>',
 back:'<path d="m15 18-6-6 6-6"/>',right:'<path d="m9 18 6-6-6-6"/>',down:'<path d="m6 9 6 6 6-6"/>',x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
 check:'<path d="M20 6 9 17l-5-5"/>',checks:'<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
 swap:'<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
 crown:'<path d="M11.6 3.3a.5.5 0 0 1 .8 0l2.9 4.4a1 1 0 0 0 1.5.2l3.6-3a.5.5 0 0 1 .8.5L19.1 18a1 1 0 0 1-1 .8H5.9a1 1 0 0 1-1-.8L2.8 5.4a.5.5 0 0 1 .8-.5l3.6 3a1 1 0 0 0 1.5-.2z"/><path d="M5 21h14"/>',
 cal:'<path d="M8 2v4"/><path d="M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/>',
 clock:'<circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l3.5 2"/>',
 timer:'<path d="M10 2h4"/><path d="M12 14l3-3"/><circle cx="12" cy="14" r="8"/>',
 layers:'<path d="M12.8 2.2a2 2 0 0 0-1.6 0L2.6 6.1a1 1 0 0 0 0 1.8l8.6 3.9a2 2 0 0 0 1.6 0l8.6-3.9a1 1 0 0 0 0-1.8z"/><path d="m22 17.6-9.2 4.2a2 2 0 0 1-1.6 0L2 17.6"/><path d="m22 12.6-9.2 4.2a2 2 0 0 1-1.6 0L2 12.6"/>',
 book:'<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
 dl:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
 hist:'<path d="M3 12a9 9 0 1 0 9-9 9.8 9.8 0 0 0-6.7 2.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',redo:'<path d="M3 12a9 9 0 1 0 9-9 9.8 9.8 0 0 0-6.7 2.7L3 8"/><path d="M3 3v5h5"/>',
 doubt:'<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
 qb:'<path d="M8 2.5h10a2 2 0 0 1 2 2V17"/><rect x="4" y="5.5" width="13" height="16" rx="2.2"/><path d="M8.4 11a2.1 2.1 0 1 1 2.9 2c-.5.2-.8.6-.8 1.1v.4"/><path d="M10.5 17.9h.01"/>',
 pyq:'<path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M4.3 21a2 2 0 0 0 1.7 1h12a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v3"/><path d="m9 18-1.5-1.5"/><circle cx="5" cy="14" r="3"/>',
 file:'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
 live:'<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.5"/><path d="M7.8 16.2a6 6 0 0 1 0-8.5"/><path d="M19.1 4.9a10 10 0 0 1 0 14.1"/><path d="M4.9 19.1a10 10 0 0 1 0-14.1"/>',
 trophy:'<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22"/><path d="M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8"/><path d="M18 2H6v7a6 6 0 0 0 12 0z"/>',
 mega:'<path d="m3 11 18-5v12L3 14z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
 search:'<circle cx="11" cy="11" r="7.5"/><path d="m20.5 20.5-4.2-4.2"/>',
 filter:'<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
 copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
 play:'<path d="M7 4.5v15l12.5-7.5z"/>',pause:'<rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/>',
 phone:'<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10.5 18.5h3"/>',
 lock:'<rect x="4" y="11" width="16" height="10.5" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
 spark:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 3v4"/><path d="M21 5h-4"/><path d="M5 17v4"/><path d="M7 19H3"/>',
 pen:'<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
 mind:'<circle cx="12" cy="12" r="2.5"/><circle cx="4.5" cy="5.5" r="2"/><circle cx="19.5" cy="5.5" r="2"/><circle cx="4.5" cy="18.5" r="2"/><circle cx="19.5" cy="18.5" r="2"/><path d="m10.2 10.2-4.3-3.3"/><path d="m13.8 10.2 4.3-3.3"/><path d="m10.2 13.8-4.3 3.3"/><path d="m13.8 13.8 4.3 3.3"/>',
 cards:'<rect x="3" y="7" width="13" height="14" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/>',
 calc:'<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M16 14v4"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
 target:'<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5"/>',
 trash:'<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
 bookmark:'<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
 key:'<circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
 list:'<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.3 17.7-1.4 1.4"/><path d="m19.1 4.9-1.4 1.4"/>',
 gear:'<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
 info:'<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
 mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
 user:'<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
 gift:'<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
 out:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
 flask:'<path d="M10 2v7.5a2 2 0 0 1-.2.9L4.7 20.5a1 1 0 0 0 .9 1.5h12.8a1 1 0 0 0 .9-1.5l-5.1-10.1a2 2 0 0 1-.2-.9V2"/><path d="M8.5 2h7"/><path d="M7 16h10"/>',
 leaf:'<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z"/><path d="M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12"/>',
 sigma:'<path d="M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2"/>',
 atom:'<circle cx="12" cy="12" r="1.5"/><path d="M20.2 20.2c2-2-.3-7.6-5.3-12.5S4.4 1.8 2.4 3.8s.3 7.6 5.3 12.5 10.5 5.9 12.5 3.9z"/><path d="M15.7 15.7c5-5 7.4-10.5 5.4-12.5s-7.6.4-12.6 5.4-7.4 10.6-5.4 12.6 7.6-.4 12.6-5.5z"/>',
 ruler:'<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>',
 chart:'<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
 medal:'<path d="M7.2 15 2.7 7.4A1 1 0 0 1 3 6.3l2-1.2a1 1 0 0 1 1.3.3L10 11"/><path d="m16.8 15 4.5-7.6a1 1 0 0 0-.3-1.1l-2-1.2a1 1 0 0 0-1.3.3L14 11"/><circle cx="12" cy="17" r="5"/>',
 percent:'<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
 share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4"/><path d="m15.4 6.5-6.8 4"/>'
};

P.sdown='<path d="m6 9 6 6 6-6"/>';
P.dots='<circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/>';
P.receipt='<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>';
P.warn='<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>';
P.drop='<path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"/>';
const ic=(n,w)=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"${w?` style="width:${w}px;height:${w}px"`:''}>${P[n]||''}</svg>`;

/* ---------- theme engine: tokens live on the host element only, so the classic screens keep their own theme ---------- */
const TK={bg:'--bg',bg2:'--bg2',s:'--surface',s2:'--surface2',ln:'--line',tx:'--tx',mt:'--mut',ft:'--faint',ink:'--ink',on:'--onInk',acc:'--acc',a1:'--acc1',a2:'--acc2',onA:'--onAcc',as:'--accSoft',h1:'--hero1',h2:'--hero2',glow:'--glow',ok:'--ok',warn:'--warn',err:'--err',nav:'--nav',hdr:'--hdr',pill:'--pill',scrim:'--scrim',logo:'--logo',logoE:'--logoE',sh:'--sh'};
const TBASE={
 light:{bg:'#f5f5f3',bg2:'#ebebe8',s:'#ffffff',s2:'#f0f0ee',ln:'#e4e4e0',tx:'#17181b',mt:'#5e6066',ft:'#72757c',ink:'#1d1e22',on:'#ffffff',acc:'#85672c',a1:'#e6cf9a',a2:'#b08945',onA:'#1d1608',as:'#f4ecdc',h1:'#2b2d32',h2:'#111215',glow:'rgba(222,186,112,.32)',ok:'#2d7a58',warn:'#93661f',err:'#b3433d',nav:'rgba(255,255,255,.86)',hdr:'rgba(245,245,243,.84)',pill:'rgba(29,30,34,.07)',scrim:'rgba(12,12,14,.4)',logo:'#1d1e22',logoE:'#6b6d73',sh:'0 1px 2px rgba(20,20,24,.04),0 10px 30px -14px rgba(20,20,24,.14)'},
 dark:{bg:'#161719',bg2:'#0f1011',s:'#1e1f22',s2:'#27282c',ln:'#303135',tx:'#ededee',mt:'#a3a5aa',ft:'#8b8d92',ink:'#ededee',on:'#161719',acc:'#d6b878',a1:'#ecd6a4',a2:'#b8924c',onA:'#1a1408',as:'#2c271d',h1:'#2c2d32',h2:'#18191c',glow:'rgba(214,180,110,.22)',ok:'#6cc39b',warn:'#d9a55a',err:'#e07a74',nav:'rgba(30,31,34,.86)',hdr:'rgba(22,23,25,.82)',pill:'rgba(237,237,238,.09)',scrim:'rgba(0,0,0,.6)',logo:'#f2f2f3',logoE:'#a3a5aa',sh:'none'},
 black:{bg:'#000000',bg2:'#000000',s:'#0c0c0d',s2:'#161617',ln:'#222224',tx:'#ffffff',mt:'#a0a0a5',ft:'#8a8a8f',ink:'#ffffff',on:'#000000',acc:'#d6d6da',a1:'#f2f2f4',a2:'#a8a8ad',onA:'#000000',as:'#161618',h1:'#18181a',h2:'#050505',glow:'rgba(255,255,255,.08)',ok:'#5fbf93',warn:'#d6a352',err:'#e0716a',nav:'rgba(14,14,15,.9)',hdr:'rgba(0,0,0,.84)',pill:'rgba(255,255,255,.1)',scrim:'rgba(0,0,0,.72)',logo:'#ffffff',logoE:'#a0a0a5',sh:'none'}
};
const THEMES={
 light:{name:'Light',pals:{
  A:['Premium Gray',{},'Warm grays with champagne gold'],
  B:['Pure Black & White',{bg:'#ffffff',bg2:'#f4f4f4',s2:'#f2f2f2',ln:'#e6e6e6',tx:'#000000',mt:'#4f4f4f',ft:'#767676',ink:'#000000',acc:'#000000',a1:'#3a3a3a',a2:'#000000',onA:'#ffffff',as:'#f0f0f0',h1:'#1c1c1c',h2:'#000000',glow:'rgba(255,255,255,.12)',logo:'#000000',logoE:'#4f4f4f',pill:'rgba(0,0,0,.07)'},'Only black and white, no colour'],
  C:['Silver Mist',{bg:'#f3f4f6',bg2:'#e7e9ed',s:'#fcfcfd',s2:'#eceef1',ln:'#dfe2e6',tx:'#1f2228',mt:'#5d636d',ink:'#343941',acc:'#4f5866',a1:'#dde1e7',a2:'#97a0ad',onA:'#1f2228',as:'#e9ecf0',h1:'#3b4048',h2:'#1d2025',glow:'rgba(200,210,225,.35)',logo:'#343941',pill:'rgba(52,57,65,.08)'},'Cool silver, very calm'],
  D:['Blue Gray',{bg:'#f2f4f7',bg2:'#e6eaf0',s2:'#ebeff4',ln:'#dce2ea',tx:'#1a2230',mt:'#556072',ink:'#24324a',acc:'#3b5779',a1:'#bccde3',a2:'#6d8bb2',onA:'#121b29',as:'#e5ecf5',h1:'#2a3a55',h2:'#131b29',glow:'rgba(140,175,220,.35)',logo:'#24324a',pill:'rgba(36,50,74,.08)'},'Gray with a quiet slate blue'],
  E:['Soft Sage Gray',{bg:'#f3f5f2',bg2:'#e7ebe5',s2:'#ecf0ea',ln:'#dde3da',tx:'#1c231d',mt:'#59645b',ink:'#283429',acc:'#4a6650',a1:'#c6d8c5',a2:'#7f9a80',onA:'#152016',as:'#e5ede5',h1:'#2c3a2f',h2:'#141b15',glow:'rgba(170,205,165,.3)',logo:'#283429',pill:'rgba(40,52,41,.08)'},'Gray with soft green, easy on the eyes'],
  F:['Ivory & Navy',{bg:'#f6f4ee',bg2:'#ebe7dc',s:'#fffdf8',s2:'#f0ece2',ln:'#e3ded1',tx:'#161b2a',mt:'#565d70',ink:'#1b2540',acc:'#2c4170',a1:'#c9d3ea',a2:'#7388b8',onA:'#101829',as:'#e8ebf3',h1:'#24304f',h2:'#111827',glow:'rgba(150,170,220,.32)',logo:'#1b2540',pill:'rgba(27,37,64,.08)',hdr:'rgba(246,244,238,.84)'},'Warm ivory paper with deep navy'],
  G:['Warm Sand',{bg:'#f7f3ec',bg2:'#ece5d8',s:'#fffdf9',s2:'#f1eadd',ln:'#e5dccb',tx:'#221b14',mt:'#655a4c',ink:'#33281d',acc:'#8a4f2a',a1:'#ecc9a8',a2:'#bd7a4a',onA:'#22140a',as:'#f5e8da',h1:'#3a2d21',h2:'#19130d',glow:'rgba(225,160,110,.32)',logo:'#33281d',pill:'rgba(51,40,29,.08)',hdr:'rgba(247,243,236,.84)'},'Soft sand with warm copper'],
  H:['Pearl & Emerald',{bg:'#f5f6f3',bg2:'#e9ece6',s:'#ffffff',s2:'#eef1ec',ln:'#dfe4dc',tx:'#17201b',mt:'#56635b',ink:'#17352a',acc:'#1f6b4c',a1:'#bfe0cf',a2:'#4f9a78',onA:'#0c1f16',as:'#e3f1ea',h1:'#1f3d31',h2:'#0f1d17',glow:'rgba(120,200,160,.3)',logo:'#17352a',pill:'rgba(23,53,42,.08)',hdr:'rgba(245,246,243,.84)'},'Pearl white with deep emerald'],
  I:['Lavender Mist',{bg:'#f5f4f8',bg2:'#e9e7f0',s:'#ffffff',s2:'#efedf5',ln:'#e0dde9',tx:'#1c1a26',mt:'#5c5870',ink:'#2c2845',acc:'#5a4a9a',a1:'#d6cff0',a2:'#8f80c8',onA:'#161226',as:'#ebe7f6',h1:'#322d52',h2:'#16142a',glow:'rgba(160,145,225,.3)',logo:'#2c2845',pill:'rgba(44,40,69,.08)',hdr:'rgba(245,244,248,.84)'},'Soft gray with calm violet']}},
 dark:{name:'Dark',pals:{
  A:['Graphite Gray',{},'Graphite with muted gold'],
  B:['Black & White Dark',{bg:'#121212',bg2:'#0b0b0b',s:'#1a1a1a',s2:'#242424',ln:'#2e2e2e',tx:'#f5f5f5',mt:'#a8a8a8',ink:'#f5f5f5',on:'#121212',acc:'#f5f5f5',a1:'#ffffff',a2:'#bdbdbd',onA:'#111111',as:'#262626',h1:'#2a2a2a',h2:'#141414',glow:'rgba(255,255,255,.08)'},'Dark gray and white, no colour'],
  C:['Midnight Gray',{bg:'#13151b',bg2:'#0c0d11',s:'#1a1d25',s2:'#232732',ln:'#2c313e',tx:'#e8eaf0',mt:'#9ca2b0',ink:'#e8eaf0',on:'#13151b',acc:'#aab5d2',a1:'#d3dbef',a2:'#7e8bb0',onA:'#10131b',as:'#222738',h1:'#2a2f3e',h2:'#14171f',glow:'rgba(150,170,220,.2)',nav:'rgba(26,29,37,.86)',hdr:'rgba(19,21,27,.82)'},'Deep gray with night blue'],
  D:['Blue Gray Dark',{bg:'#151a21',bg2:'#0e1217',s:'#1c222b',s2:'#252d38',ln:'#2f3844',tx:'#e6ebf1',mt:'#9ca8b7',ink:'#e6ebf1',on:'#151a21',acc:'#93afd2',a1:'#c2d5ec',a2:'#6789b3',onA:'#0f141b',as:'#1f2a38',h1:'#2b3646',h2:'#151a22',glow:'rgba(120,160,215,.22)',nav:'rgba(28,34,43,.86)',hdr:'rgba(21,26,33,.82)'},'Slate gray with soft blue'],
  E:['Silver Dark',{bg:'#19191b',bg2:'#111113',s:'#222326',s2:'#2c2d31',ln:'#37383c',tx:'#f0f0f2',mt:'#b0b2b8',ink:'#e2e4e8',on:'#19191b',acc:'#c9cdd4',a1:'#eef0f3',a2:'#9ba1aa',onA:'#151618',as:'#2c2d31',h1:'#333438',h2:'#1b1c1e',glow:'rgba(220,225,235,.14)'},'Lighter graphite with silver'],
  F:['Espresso & Copper',{bg:'#1a1614',bg2:'#110e0d',s:'#231e1b',s2:'#2d2723',ln:'#3a322d',tx:'#f1ebe6',mt:'#b0a59c',ink:'#f1ebe6',on:'#1a1614',acc:'#dc9f75',a1:'#f0c4a2',a2:'#bd7748',onA:'#1c1008',as:'#33261d',h1:'#332a24',h2:'#1b1613',glow:'rgba(220,150,100,.22)',nav:'rgba(35,30,27,.86)',hdr:'rgba(26,22,20,.82)'},'Warm dark brown with copper'],
  G:['Deep Teal',{bg:'#121a1b',bg2:'#0b1112',s:'#192324',s2:'#222e30',ln:'#2c3a3c',tx:'#e6eeee',mt:'#9bacad',ink:'#e6eeee',on:'#121a1b',acc:'#7fc6c2',a1:'#b4e0dc',a2:'#4f9a96',onA:'#081514',as:'#1c2f30',h1:'#26383a',h2:'#131c1d',glow:'rgba(110,190,185,.2)',nav:'rgba(25,35,36,.86)',hdr:'rgba(18,26,27,.82)'},'Dark slate with calm teal'],
  H:['Midnight Gold',{bg:'#10141c',bg2:'#0a0d13',s:'#171c27',s2:'#202735',ln:'#2a3242',tx:'#eceef3',mt:'#a0a8b8',ink:'#eceef3',on:'#10141c',acc:'#dcb96a',a1:'#f0d9a0',a2:'#b98f3f',onA:'#1a1305',as:'#2a2618',h1:'#232c40',h2:'#11151e',glow:'rgba(220,185,105,.2)',nav:'rgba(23,28,39,.86)',hdr:'rgba(16,20,28,.82)'},'Deep navy with gold'],
  I:['Charcoal & Wine',{bg:'#181516',bg2:'#100e0f',s:'#211d1f',s2:'#2b2628',ln:'#383133',tx:'#f1eaec',mt:'#b1a4a8',ink:'#f1eaec',on:'#181516',acc:'#d98a9c',a1:'#f0bcc8',a2:'#b05a70',onA:'#1c0a10',as:'#33202a',h1:'#3a2530',h2:'#1a1316',glow:'rgba(215,130,155,.2)',nav:'rgba(33,29,31,.86)',hdr:'rgba(24,21,22,.82)'},'Charcoal with deep wine red']}},
 black:{name:'Black',pals:{
  A:['Pure AMOLED',{},'True black, saves battery on OLED'],
  B:['Black & Gold',{acc:'#d8b46e',a1:'#f0d9a4',a2:'#b88d43',onA:'#140f05',as:'#1f1a0f',ink:'#f1e3c2',h1:'#1d180c',h2:'#050403',glow:'rgba(216,180,110,.28)',logo:'#f3e6c8',pill:'rgba(216,180,110,.14)'},'Black with Aspiron gold'],
  C:['Black & Silver',{acc:'#c9cdd3',a1:'#f4f5f7',a2:'#9da3ab',h1:'#1a1b1d',h2:'#040404',glow:'rgba(220,225,232,.14)'},'Black with cool silver'],
  D:['Black & Emerald',{acc:'#6cc09c',a1:'#a8dcc4',a2:'#3f9373',onA:'#04140d',as:'#0f1d17',h1:'#11201a',h2:'#020403',glow:'rgba(95,190,150,.22)',pill:'rgba(108,192,156,.12)'},'Black with deep muted green'],
  E:['Black & Graphite',{s:'#121213',s2:'#1c1c1e',ln:'#2a2a2c',acc:'#a6a6aa',a1:'#d7d7da',a2:'#7c7c80',h1:'#222224',h2:'#0b0b0c',glow:'rgba(255,255,255,.07)'},'Black with graphite cards'],
  F:['Black & Rose Gold',{acc:'#e0a899',a1:'#f3cfc4',a2:'#b9796a',onA:'#180a07',as:'#1f1512',ink:'#f5e3dd',h1:'#1f1512',h2:'#050303',glow:'rgba(224,168,153,.24)',logo:'#f5e3dd',pill:'rgba(224,168,153,.13)'},'Black with soft rose gold'],
  G:['Black & Sapphire',{acc:'#8fb2ea',a1:'#c3d6f5',a2:'#5b82c4',onA:'#060d18',as:'#101826',h1:'#111a2a',h2:'#030508',glow:'rgba(120,160,230,.22)',pill:'rgba(143,178,234,.12)'},'Black with deep sapphire blue'],
  H:['Black & Platinum',{acc:'#dfe3e8',a1:'#ffffff',a2:'#aeb5be',onA:'#07090b',as:'#15171a',h1:'#1c1e21',h2:'#040405',glow:'rgba(225,230,238,.16)',pill:'rgba(223,227,232,.12)'},'Black with cool platinum'],
  I:['Black & Amber',{acc:'#f0a850',a1:'#f8cf96',a2:'#c97f25',onA:'#1a0e02',as:'#1f1608',ink:'#f6e6cf',h1:'#20170a',h2:'#050402',glow:'rgba(240,168,80,.24)',logo:'#f6e6cf',pill:'rgba(240,168,80,.13)'},'Black with warm amber']}}
};
const CHL={light:['#3f72b8','#c4692e'],dark:['#4f86cc','#c97042']}; /* validated with the dataviz palette checker */

const MQ=matchMedia('(prefers-color-scheme: dark)');
const clone=o=>JSON.parse(JSON.stringify(o));
const oldMode=lsGet('cbt_theme',null);
const CPK=['bg','s','tx','ink','acc','hero'];
const DEF_TH={mode:oldMode==='light'?'light':oldMode==='oled'?'black':oldMode==='dark'?'dark':'system',pal:{light:'A',dark:'A',black:'A'},art:'none',blur:0,hue:null,font:'geist',cus:{}};
let TH=clone(DEF_TH),THP=null;
{const v=lsGet('cbt_v3_theme',null);if(v&&(v.mode==='system'||THEMES[v.mode]))TH={mode:v.mode,pal:Object.assign({},DEF_TH.pal,v.pal),art:'none',blur:0,hue:null,font:'geist',cus:{}};
  if(v){if(typeof v.art==='string')TH.art=v.art;if(v.blur===1||v.blur===2)TH.blur=v.blur;if(v.hue&&isFinite(v.hue.h)&&isFinite(v.hue.s))TH.hue={h:((Math.round(v.hue.h)%360)+360)%360,s:Math.max(20,Math.min(100,Math.round(v.hue.s)))};if(typeof v.font==='string')TH.font=v.font;
  if(v.cus&&typeof v.cus==='object')['light','dark','black'].forEach(m=>{const c=v.cus[m];if(!c||typeof c!=='object')return;const o={};CPK.forEach(k=>{if(/^#[0-9a-f]{6}$/i.test(c[k]||''))o[k]=c[k].toLowerCase()});if(Object.keys(o).length)TH.cus[m]=o})}}
const resolveMode=m=>m==='system'?(MQ.matches?'dark':'light'):m;
const tokens=(mode,pal)=>Object.assign({},TBASE[mode],(THEMES[mode].pals[pal]||THEMES[mode].pals.A)[1]);
/* ---------- v94 theme extras: picture themes, your own colour (colour wheel), fonts ----------
   All three sit on top of the chosen palette and are saved with it (cbt_v3_theme). The pictures are drawn here as small
   SVGs in the palette's own colours: no image files to download, sharp on every screen, and they follow every colour
   change. They go behind the dark hero cards only (Home top card, hero cards, profile, results), never behind text. */
const hx=n=>Math.round(Math.max(0,Math.min(255,n))).toString(16).padStart(2,'0');
function hslHex(h,s,l){s/=100;l/=100;const k=n=>(n+h/30)%12,a=s*Math.min(l,1-l),f=n=>l-a*Math.max(-1,Math.min(k(n)-3,9-k(n),1));return '#'+hx(f(0)*255)+hx(f(8)*255)+hx(f(4)*255)}
function hslA(h,s,l,a){const c=hslHex(h,s,l);return `rgba(${parseInt(c.slice(1,3),16)},${parseInt(c.slice(3,5),16)},${parseInt(c.slice(5,7),16)},${a})`}
/* your own colour: one hue + strength from the wheel, turned into the accent set for the mode (text-safe lightness) */
function ownTokens(mode,h,s){
  if(mode==='light')return {acc:hslHex(h,Math.min(s,78),30),a1:hslHex(h,s*.72,80),a2:hslHex(h,s*.66,47),onA:hslHex(h,s*.5,10),as:hslHex(h,s*.5,94),
    h1:hslHex(h,s*.32,19),h2:hslHex(h,s*.3,8),glow:hslA(h,s*.8,66,.34),logo:hslHex(h,s*.35,17),pill:hslA(h,s*.4,20,.08)};
  const blk=mode==='black';
  return {acc:hslHex(h,s*.62,72),a1:hslHex(h,s*.68,82),a2:hslHex(h,s*.52,54),onA:hslHex(h,s*.4,9),as:hslHex(h,s*.26,blk?12:18),
    h1:hslHex(h,s*.24,blk?12:20),h2:hslHex(h,s*.22,blk?3:10),glow:hslA(h,s*.75,64,blk?.2:.24),pill:hslA(h,s*.5,70,.11)};
}
function tkOf(t){const mode=resolveMode(t.mode),pal=THEMES[mode].pals[t.pal[mode]]?t.pal[mode]:'A',tk=tokens(mode,pal);
  if(t.hue)Object.assign(tk,ownTokens(mode,t.hue.h,t.hue.s));const c=t.cus&&t.cus[mode];return c?cusTokens(tk,c):tk}
/* colour maths for "Make your own": hex <-> HSL, mixing, contrast (WCAG) */
const h2r=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const r2h=a=>'#'+a.map(hx).join('');
function cmix(a,b,p){const x=h2r(a),y=h2r(b);return r2h(x.map((v,i)=>v+(y[i]-v)*p))}
function crgba(h,a){const x=h2r(h);return `rgba(${x[0]},${x[1]},${x[2]},${a})`}
function clum(h){const x=h2r(h).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*x[0]+.7152*x[1]+.0722*x[2]}
function ccr(a,b){const x=clum(a),y=clum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
const conOn=h=>ccr(h,'#ffffff')>=ccr(h,'#111111')?'#ffffff':'#111111';
function hex2hsl(h){let[r,g,b]=h2r(h).map(v=>v/255);const mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2;let H=0,S=0;
  if(mx!==mn){const d=mx-mn;S=l>.5?d/(2-mx-mn):d/(mx+mn);H=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;H*=60}
  return [Math.round(H),Math.round(S*100),Math.round(l*100)]}
const solid=v=>/^#[0-9a-f]{6}$/i.test(v||'')?v:null;
function cusTokens(tk,c){
  if(c.bg){tk.bg=c.bg;tk.bg2=cmix(c.bg,'#000000',.05);tk.hdr=crgba(c.bg,.84)}
  const bg=solid(tk.bg)||'#ffffff';
  if(c.tx){tk.tx=c.tx;tk.mt=cmix(c.tx,bg,.36);tk.ft=cmix(c.tx,bg,.56);tk.logo=c.tx;tk.logoE=cmix(c.tx,bg,.4)}
  const tx=solid(tk.tx)||'#000000';
  if(c.s){tk.s=c.s;tk.s2=cmix(c.s,tx,.06);tk.ln=cmix(c.s,tx,.13);tk.nav=crgba(c.s,.88)}
  if(c.ink){tk.ink=c.ink;tk.on=conOn(c.ink)}
  if(c.acc){tk.acc=c.acc;tk.a1=cmix(c.acc,'#ffffff',.4);tk.a2=cmix(c.acc,'#000000',.12);tk.as=cmix(c.acc,bg,.86);tk.onA=conOn(cmix(tk.a1,tk.a2,.5));tk.glow=crgba(c.acc,.3);tk.pill=crgba(c.acc,.1)}
  if(c.hero){tk.h1=c.hero;tk.h2=cmix(c.hero,'#000000',.55)}
  return tk}
const ART={none:['Plain','No picture'],wave:['Abstract Wave','Clean, flowing lines'],aurora:['Aurora Flow','Soft northern lights'],
  mount:['Mountain Night','Calm, distraction free'],orbit:['Space Orbit','A planet rising'],neon:['Neon Edge','Bold and energetic'],
  hexa:['Geometric Hexa','Sharp and modern'],dots:['Dot Wave','Fine dots in a wave'],glass:['Liquid Glass','Frosted glass shapes'],
  sunset:['Sunset Dunes','Warm sun over soft hills'],bokeh:['Soft Bokeh','Blurred city lights'],grid:['Horizon Grid','A glowing grid to the horizon'],
  rings:['Ripple Rings','Calm circles like water'],stars:['Constellation','Stars joined by fine lines'],silk:['Silk Ribbon','Smooth flowing silk']};
/* v101: blur for the picture (Off / Soft / Strong), drawn inside the picture itself */
const ART_BLUR=[0,5,11];
/* the picture for one palette: c = tokens (a1 light accent, a2 deep accent, acc). Double quotes only (it goes in url('...')) */
function artSvg(k,c,bl){
  /* v101: the picture sits on a dark card, so dark accent colours (Pure Black & White: a1 #3a3a3a, a2 black) made it
     nearly invisible. Lift every colour to a minimum brightness, so each picture stays clear in every palette. */
  const lift=(h,t)=>{let x=/^#[0-9a-f]{6}$/i.test(h||'')?h:'#bbbbbb',i=0;while(clum(x)<t&&i<12){x=cmix(x,'#ffffff',.22);i++}return x};
  const A1=lift(c.a1,.42),A2=lift(c.a2,.16),AC=lift(c.acc,.3);let b='';
  const d=`<defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${A1}" stop-opacity="0"/><stop offset=".55" stop-color="${A1}" stop-opacity=".9"/><stop offset="1" stop-color="${A2}" stop-opacity=".5"/></linearGradient>
<radialGradient id="rg" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${A1}" stop-opacity=".55"/><stop offset="1" stop-color="${A1}" stop-opacity="0"/></radialGradient>
<filter id="bl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter><filter id="bs" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter></defs>`;
  if(k==='wave'){b=`<ellipse cx="300" cy="130" rx="120" ry="70" fill="url(#rg)"/>`;
    for(let i=0;i<9;i++){const y=150+i*7,a=(.12+i*.04).toFixed(2);b+=`<path d="M120 ${y+30} C210 ${y-40} 260 ${y+60} 400 ${y-25}" fill="none" stroke="url(#g1)" stroke-width="${i===5?2.2:1}" opacity="${a}"/>`}
    b+=`<path d="M140 200 C230 120 290 230 400 140" fill="none" stroke="${A1}" stroke-width="5" opacity=".28" filter="url(#bs)"/>`}
  else if(k==='aurora'){b=`<g filter="url(#bl)" opacity=".9"><path d="M150 40 C230 120 260 20 400 90 L400 140 C280 70 250 170 150 90Z" fill="${A1}" opacity=".55"/><path d="M200 120 C270 170 320 80 400 150 L400 190 C310 130 280 220 200 160Z" fill="${A2}" opacity=".7"/><path d="M240 10 C300 60 330 0 400 30 L400 70 C330 40 300 90 240 40Z" fill="${AC}" opacity=".45"/></g>`;
    for(let i=0;i<14;i++)b+=`<circle cx="${160+((i*67)%240)}" cy="${12+((i*41)%90)}" r="${i%3?0.8:1.3}" fill="#fff" opacity=".7"/>`}
  else if(k==='mount'){b=`<rect x="120" width="280" height="240" fill="url(#rg)" opacity=".5"/><circle cx="320" cy="70" r="26" fill="${A1}" opacity=".9"/><circle cx="320" cy="70" r="46" fill="${A1}" opacity=".15" filter="url(#bs)"/>`;
    for(let i=0;i<12;i++)b+=`<circle cx="${150+((i*53)%250)}" cy="${10+((i*29)%80)}" r="${i%4?0.8:1.4}" fill="#fff" opacity=".65"/>`;
    b+=`<path d="M110 240 L190 150 L230 185 L290 115 L345 170 L400 130 L400 240Z" fill="${A2}" opacity=".35"/><path d="M90 240 L170 190 L215 210 L265 165 L320 205 L360 180 L400 200 L400 240Z" fill="#000" opacity=".38"/>`}
  else if(k==='orbit'){b=`<circle cx="360" cy="260" r="150" fill="${A2}" opacity=".18" filter="url(#bl)"/><circle cx="370" cy="270" r="140" fill="#05060a" opacity=".55"/><path d="M230 270 A140 140 0 0 1 400 132" fill="none" stroke="${A1}" stroke-width="3" opacity=".95" filter="url(#bs)"/><path d="M230 270 A140 140 0 0 1 400 132" fill="none" stroke="#fff" stroke-width="1" opacity=".8"/><ellipse cx="320" cy="200" rx="150" ry="26" fill="none" stroke="${A1}" stroke-width="1" opacity=".35" transform="rotate(-18 320 200)"/>`;
    for(let i=0;i<18;i++)b+=`<circle cx="${130+((i*71)%270)}" cy="${8+((i*37)%130)}" r="${i%5?0.8:1.5}" fill="#fff" opacity=".7"/>`}
  else if(k==='neon'){b=`<path d="M210 240 L400 40" stroke="${A1}" stroke-width="10" opacity=".35" filter="url(#bs)"/><path d="M210 240 L400 40" stroke="${A1}" stroke-width="2"/><path d="M270 240 L400 100" stroke="${A2}" stroke-width="7" opacity=".4" filter="url(#bs)"/><path d="M270 240 L400 100" stroke="${A2}" stroke-width="1.5"/><path d="M300 0 L400 110 L400 0Z" fill="${A1}" opacity=".08"/>`}
  else if(k==='hexa'){const hex=(x,y,r)=>{let p='';for(let i=0;i<6;i++){const a=Math.PI/3*i+Math.PI/6;p+=(i?' L':'M')+(x+r*Math.cos(a)).toFixed(1)+' '+(y+r*Math.sin(a)).toFixed(1)}return p+'Z'};
    [[350,60,34,1],[320,118,34,0],[380,118,34,.5],[350,176,34,0],[290,60,34,0],[260,176,22,0],[400,10,34,0]].forEach(([x,y,r,f])=>{b+=`<path d="${hex(x,y,r)}" fill="${f?A2:'none'}" fill-opacity="${f?(f===1?.45:.25):0}" stroke="${A1}" stroke-opacity="${f?.7:.35}" stroke-width="1.2"/>`});
    b=`<ellipse cx="350" cy="110" rx="90" ry="90" fill="url(#rg)" opacity=".7"/>`+b}
  else if(k==='dots'){for(let x=0;x<26;x++)for(let y=0;y<9;y++){const cx=150+x*10,cy=70+y*12+Math.sin(x/3.2)*26+y*y*.4,o=(.15+.85*(x/26)*(1-y/11)).toFixed(2);b+=`<circle cx="${cx}" cy="${cy.toFixed(1)}" r="${(1+x/26).toFixed(2)}" fill="${y<3?A1:A2}" opacity="${o}"/>`}}
  else if(k==='glass'){b=`<circle cx="330" cy="60" r="90" fill="${A2}" opacity=".35" filter="url(#bl)"/><circle cx="350" cy="190" r="70" fill="${A1}" opacity=".25" filter="url(#bl)"/>
<path d="M230 240 C240 150 300 120 400 110 L400 240Z" fill="#fff" fill-opacity=".07" stroke="#fff" stroke-opacity=".25"/><path d="M290 -10 C300 60 350 90 410 80 L410 -10Z" fill="#fff" fill-opacity=".06" stroke="#fff" stroke-opacity=".22"/><circle cx="285" cy="95" r="38" fill="#fff" fill-opacity=".06" stroke="#fff" stroke-opacity=".3"/>`}
  else if(k==='sunset'){b=`<circle cx="315" cy="118" r="62" fill="${A1}" opacity=".18" filter="url(#bl)"/><circle cx="315" cy="122" r="40" fill="url(#g1)" opacity=".95"/><circle cx="315" cy="122" r="40" fill="${A1}" opacity=".55"/>`;
    [[150,.22,A2],[176,.38,A2],[204,.6,'#000']].forEach(([y,o,f],i)=>{b+=`<path d="M70 240 C140 ${y+6} 200 ${y-30-i*6} 270 ${y-6} C320 ${y+8} 360 ${y-26} 400 ${y-20} L400 240Z" fill="${f}" opacity="${o}"/>`});
    for(let i=0;i<4;i++)b+=`<path d="M${255+i*8} ${150+i*9} H${375-i*8}" stroke="${A1}" stroke-width="1.4" opacity="${(.5-i*.1).toFixed(2)}"/>`}
  else if(k==='bokeh'){[[330,60,46,A1,.3],[262,150,30,A2,.45],[370,170,38,AC,.3],[215,60,18,A1,.35],[300,205,20,A1,.28],[385,90,22,A2,.5],[180,190,12,A1,.4],[250,25,14,AC,.35],[350,120,10,'#fff',.35],[290,110,8,'#fff',.4]].forEach(([x,y,r,f,o])=>{
      b+=`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" opacity="${o}" filter="url(#bs)"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff" stroke-opacity="${(o*.45).toFixed(2)}"/>`})}
  else if(k==='grid'){b=`<ellipse cx="300" cy="120" rx="140" ry="22" fill="${A1}" opacity=".35" filter="url(#bl)"/><path d="M150 120 H400" stroke="${A1}" stroke-width="1.6" opacity=".9"/>`;
    for(let i=1;i<9;i++){const y=120+i*i*2.1;b+=`<path d="M150 ${y.toFixed(1)} H400" stroke="${A1}" opacity="${(.5-i*.04).toFixed(2)}"/>`}
    for(let i=-8;i<=8;i++)b+=`<path d="M${300+i*6} 120 L${300+i*42} 260" stroke="${A2}" opacity=".55"/>`;
    for(let i=0;i<10;i++)b+=`<circle cx="${170+((i*61)%225)}" cy="${12+((i*37)%88)}" r="${i%3?0.8:1.3}" fill="#fff" opacity=".6"/>`}
  else if(k==='rings'){b=`<circle cx="360" cy="120" r="30" fill="${A1}" opacity=".35" filter="url(#bs)"/>`;
    for(let i=0;i<9;i++)b+=`<circle cx="360" cy="120" r="${30+i*22}" fill="none" stroke="${i%2?A2:A1}" stroke-width="${i===2?2:1}" opacity="${(.75-i*.07).toFixed(2)}"/>`}
  else if(k==='stars'){const P=[[190,60],[235,35],[280,70],[320,40],[365,75],[345,130],[290,150],[240,120],[385,180],[300,200]];
    b=`<circle cx="300" cy="100" r="90" fill="${A2}" opacity=".18" filter="url(#bl)"/>`;
    [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,2],[5,8],[6,9]].forEach(([a,z])=>{b+=`<path d="M${P[a][0]} ${P[a][1]} L${P[z][0]} ${P[z][1]}" stroke="${A1}" stroke-width=".9" opacity=".55"/>`});
    P.forEach(([x,y],i)=>{b+=`<circle cx="${x}" cy="${y}" r="${i%3?2:3}" fill="#fff" opacity=".95"/><circle cx="${x}" cy="${y}" r="${i%3?5:8}" fill="${A1}" opacity=".3" filter="url(#bs)"/>`});
    for(let i=0;i<16;i++)b+=`<circle cx="${160+((i*53)%240)}" cy="${8+((i*71)%220)}" r=".8" fill="#fff" opacity=".55"/>`}
  else if(k==='silk'){b=`<path d="M140 240 C200 150 260 210 320 120 C350 75 380 60 400 55 L400 120 C370 130 345 150 320 185 C275 245 220 210 170 240Z" fill="url(#g1)" opacity=".55"/>
<path d="M200 240 C250 190 300 230 350 160 C370 132 388 118 400 112 L400 150 C380 160 365 180 350 200 C310 250 260 225 230 240Z" fill="${A2}" opacity=".45"/>
<path d="M140 240 C200 150 260 210 320 120 C350 75 380 60 400 55" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.2"/><path d="M90 0 C180 60 260 10 400 30 L400 0Z" fill="${A1}" opacity=".12"/>`}
  else return '';
  const bv=ART_BLUR[bl]||0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240" preserveAspectRatio="xMaxYMid slice">${d.replace('</defs>',bv?`<filter id="bb" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${bv}"/></filter></defs>`:'</defs>')}${bv?`<g filter="url(#bb)">${b}</g>`:b}</svg>`}
const artUrl=(k,c,bl)=>{const s=artSvg(k,c,bl);return s?`url('data:image/svg+xml,${encodeURIComponent(s)}')`:'none'};
/* fonts: free Google Fonts (the page's CSP allows them). Only the one in use is downloaded in full; the theme page loads
   a few letters of each (&text=) for the previews. Poppins and Mukta also draw Hindi in their own style. */
const FONTS={geist:['Geist','Geist','Clean and modern (default)'],inter:['Inter','Inter','Very clear on small screens'],
  jakarta:['Plus Jakarta Sans','Plus+Jakarta+Sans','Friendly and premium'],manrope:['Manrope','Manrope','Neat and geometric'],
  outfit:['Outfit','Outfit','Round and modern'],sora:['Sora','Sora','Wide and techy'],poppins:['Poppins','Poppins','Popular, has Hindi letters'],
  lexend:['Lexend','Lexend','Made for easy reading'],mukta:['Mukta','Mukta','Hindi + English, very readable'],dmsans:['DM Sans','DM+Sans','Soft and simple']};
const fontStack=k=>`"${(FONTS[k]||FONTS.geist)[0]}",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif`;
function fontLoad(k){if(!FONTS[k]||k==='geist')return;const id='v3fn-'+k;if(document.getElementById(id))return;
  const l=document.createElement('link');l.id=id;l.rel='stylesheet';l.href=`https://fonts.googleapis.com/css2?family=${FONTS[k][1]}:wght@400;500;600;700&display=swap`;document.head.appendChild(l)}
function fontPreviews(){if(document.getElementById('v3fn-pv'))return;const l=document.createElement('link');l.id='v3fn-pv';l.rel='stylesheet';
  l.href='https://fonts.googleapis.com/css2?'+Object.keys(FONTS).filter(k=>k!=='geist').map(k=>'family='+FONTS[k][1]+':wght@600').join('&')+'&text='+encodeURIComponent('Aa NEET 2027 '+Object.values(FONTS).map(f=>f[0]).join(''))+'&display=swap';document.head.appendChild(l)}
function thExtras(t,tk){const k=ART[t.art]&&t.art!=='none'?t.art:'';
  if(k){host.style.setProperty('--art',artUrl(k,tk,t.blur));host.dataset.art=k}else{host.style.removeProperty('--art');delete host.dataset.art}
  const f=FONTS[t.font]?t.font:'geist';fontLoad(f);host.style.setProperty('--f',fontStack(f))}
/* the Results page (dark top, v185) in the theme's colours: --rh1/--rh2 = the hero colours, darkened if a hero colour of your
   own is too light for white text; --rhg = the light accent, lifted until it is clear on them (Ivory & Navy: gold) */
function rhTheme(t,mode,pal,tk){const own=t.hue||(t.cus&&t.cus[mode]&&t.cus[mode].acc),S=host.style;let a=solid(tk.h1)||'#24304f',b=solid(tk.h2)||'#111827',g=!own&&mode==='light'&&pal==='F'?'#e9cb86':solid(tk.a1)||'#e6cf9a',i=0;
  while(ccr(a,'#ffffff')<8&&i++<14){a=cmix(a,'#000000',.14);b=cmix(b,'#000000',.14)}i=0;while(ccr(g,a)<5&&i++<14)g=cmix(g,'#ffffff',.16);
  S.setProperty('--rh1',a);S.setProperty('--rh2',b);S.setProperty('--rhg',g);S.setProperty('--rhgOn',conOn(g));
  if(!own&&pal==='B'&&mode!=='black')host.dataset.mono='1';else delete host.dataset.mono}
function applyTheme(t,quick){if(!host)return;const mode=resolveMode(t.mode),pal=THEMES[mode].pals[t.pal[mode]]?t.pal[mode]:'A',tk=tkOf(t);
  for(const k in TK)host.style.setProperty(TK[k],tk[k]);thExtras(t,tk);rhTheme(t,mode,pal,tk);
  CHL[mode==='light'?'light':'dark'].forEach((c,i)=>host.style.setProperty('--c'+(i+1),c));
  host.dataset.mode=mode;host.dataset.pal=pal;document.body.style.setProperty('--v3bg',tk.bg);
  /* the few classic pieces still in use (exam engine, its pop-ups) take the same colours: no old blue anywhere */
  if(quick){clearTimeout(docT);docT=setTimeout(()=>applyDoc(t),900)}else applyDoc(t)
  if(!document.body.classList.contains('v3old')){const m=document.querySelector('meta[name="theme-color"]');m&&m.setAttribute('content',scr&&scr.classList.contains('rhx')?host.style.getPropertyValue('--rh1'):tk.bg)}
  try{if(window.__lab3d&&window.__lab3d.theme&&document.getElementById('aspiron-3d-lab'))window.__lab3d.theme(l3Theme())}catch(e){}}
/* the engine's own pages (exam, its pop-ups) read these on <html>; changing them restyles the whole document */
let docT=0;
function applyDoc(t){const mode=resolveMode(t.mode),tk=tkOf(t);
  try{const H=document.documentElement,cv={'--bg':tk.bg,'--surface':tk.s,'--surface2':tk.s2,'--bd':tk.ln,'--hair':tk.ln,'--tx':tk.tx,'--mut':tk.mt,'--pri':tk.acc,'--pri2':tk.a2,'--priSoft':tk.as,'--grad':`linear-gradient(180deg,${tk.ink},${tk.ink})`,'--glow':'rgba(0,0,0,.16)','--onpri3':tk.on,'--nav':tk.nav};
    for(const k in cv)H.style.setProperty(k,cv[k]);H.dataset.theme=mode==='light'?'light':'dark';if(mode==='black')H.dataset.oled='1';else delete H.dataset.oled;H.classList.add('v3c')}catch(e){}}
const saveTheme=()=>lsSet('cbt_v3_theme',TH);
MQ.addEventListener&&MQ.addEventListener('change',()=>{if((THP||TH).mode==='system')applyTheme(THP||TH)});
const themeLabel=()=>{const m=resolveMode(TH.mode);return `${TH.mode==='system'?'System, ':''}${THEMES[m].name}, ${THEMES[m].pals[TH.pal[m]||'A'][0]}`};

/* ---------- toast, sheets, drawer ---------- */
let tT=null,tMsg='';
var PLMUTE=0;
function toast3(m){if(Date.now()<PLMUTE)return;const t=$('#toast');if(m===tMsg&&t.classList.contains('on')){clearTimeout(tT)}else{t.textContent=m;tMsg=m;t.classList.remove('on');void t.offsetWidth;t.classList.add('on')}tT=setTimeout(()=>{t.classList.remove('on');tMsg=''},2300)}
let layer=null,lastF=null,sheet,drawer,scrim;
/* the phone's Back button closes an open sheet or the menu first (not the page behind it): opening one adds a history
   entry; closing it by a tap or a swipe goes back over that entry, and the popstate it causes is ignored. Moves that
   change the address wait until that step back is done (settled), so it can never undo them. */
let layH=false,popIgnore=0,settleQ=[],settleT=0;
function flushSettle(){popIgnore=0;clearTimeout(settleT);const q=settleQ;settleQ=[];q.forEach(f=>{try{f()}catch(e){console.error(e)}})}
function settled(fn){if(!popIgnore){fn();return}settleQ.push(fn)}
function openLayer(el){if(!layer&&!layH){try{history.pushState({v3l:1},'',location.href);layH=true}catch(e){}}if(layer&&layer!==el)layer.classList.remove('open');$('#app3').classList.add('lay');lastF=root.activeElement;layer=el;scrim.classList.add('open');el.classList.add('open');setTimeout(()=>{const f=el.querySelector('button,input');f&&f.focus({preventScroll:true})},80)}
function closeLayer(fromBack){if(!layer)return;layer.querySelectorAll('iframe.spv-f').forEach(f=>f.remove());$('#app3').classList.remove('lay');layer.classList.remove('open');scrim.classList.remove('open');layer=null;sheet.onclick=null;lastF&&lastF.focus&&lastF.focus({preventScroll:true});
  if(layH){layH=false;if(fromBack!==true){popIgnore++;clearTimeout(settleT);settleT=setTimeout(flushSettle,700);try{history.back()}catch(e){flushSettle()}}}}
function openSheet(h){sheet.onclick=null;sheet.innerHTML='<div class="grab"></div>'+h;sheet.scrollTop=0;openLayer(sheet)}
/* keyboard: lift the sheet above the on-screen keyboard (visual viewport shrinks, fixed bottom does not).
   Only the sheet itself is scrolled (never the page), and only when the keyboard goes from closed to open. */
/* v123: with a sheet or the menu open, the page behind stays still and never reacts to touches (no scroll through the sheet, no
   flicker of the blur), and anything that starts typing behind it (the search box) closes the sheet at once. */
try{const still=e=>{if(!layer)return;const el=e.target&&e.target.closest?e.target.closest('.sheet,.drawer'):null;
   if(!el){e.cancelable&&e.preventDefault();return}
   /* inside: only a part that can really scroll may scroll; otherwise the touch would pass to the page behind */
   if(el.scrollHeight<=el.clientHeight+1&&!e.target.closest('input,textarea,select,[contenteditable],.chips'))e.cancelable&&e.preventDefault()};
  root.addEventListener('touchmove',still,{passive:false});
  root.addEventListener('wheel',e=>{if(!layer)return;if(!(e.target.closest&&e.target.closest('.sheet,.drawer')))e.preventDefault()},{passive:false});
  root.addEventListener('focusin',e=>{if(!layer||layer!==sheet)return;const t=e.target;if(t&&/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)&&!sheet.contains(t)&&!drawer.contains(t))closeLayer()});
  addEventListener('keydown',e=>{if(e.key==='Escape'&&layer)closeLayer()})}catch(e){}
try{if(window.visualViewport){const vv=visualViewport;let kbUp=false,last=-1;
  const fit=()=>{try{if(!sheet.classList.contains('open'))return;const a=sheet.getRootNode().activeElement;if(!(a&&sheet.contains(a)&&/^(TEXTAREA|INPUT)$/.test(a.tagName)))return;
    sheet.scrollTop+=a.getBoundingClientRect().top-sheet.getBoundingClientRect().top-(sheet.clientHeight-a.offsetHeight)/2}catch(e){}};
  const kb=()=>{const k=Math.max(0,Math.round(innerHeight-vv.height-vv.offsetTop)),u=k>60;if(Math.abs(k-last)<3)return;last=k;sheet.style.setProperty('--kb',(u?k:0)+'px');if(u&&!kbUp)setTimeout(fit,150);kbUp=u};
  vv.addEventListener('resize',kb);sheet.addEventListener('focusin',()=>setTimeout(fit,250))}}catch(e){}

/* ---------- full-screen pages; the phone's back button closes them ---------- */
let STK=[],scr,undT=0;
const top=()=>STK[STK.length-1],scrOpen=()=>STK.length>0;
function drawScr(dir){const v=top();if(!v)return;scr.classList.toggle('bleed',!!v.bleed);scr.classList.toggle('spc',v.key==='sp');scr.classList.toggle('pfx',v.key==='res');rhBar(v.key==='rhub'||v.key==='hists');scr.classList.toggle('luv',v.key==='lvl'||v.key==='lvmap'||v.key==='prof');scr.classList.remove('pfxt','pfxf');$$('#scr .pfo-fx').forEach(e=>e.remove());PFX.m=null;if(v.key!=='sp')spFxOff();scr.classList.remove('solid','pfmini');$('#scrT').textContent=v.t;$('#scrS').textContent=v.s||'';$('#scrR').innerHTML=v.right?v.right():'';
  $('#scrB').innerHTML=`<div class="scr-in${dir?' '+dir:''}">${v.html()}</div>`;v.after&&v.after();entr($('#scrB'))}
/* Entrance: a tap (open a page, change a tab or a group) arms it; the first drawn content (no skeleton) within 2 s plays it
   once: cards rise one after another (the first 8 on screen), a series tab slides in from its side. Data that arrives
   later redraws without any animation, so nothing moves under the finger. Off with reduced motion. */
let ENT=0,ENTD='';
const arm=d=>{if(RM)return;ENT=Date.now();ENTD=d||''};
const ENTS='.sp-pane>.tbar,.sp-pane>.promo,.sp-pane .stack>.tc3,.sp-pane .rs3,.rs3r,.sp-pane>.card,.sp-pane>.stack>.card,.sp-pane .ann3,.list>.card,.list>article,.tt2,.sec>.card,.scr-in>.card,.scr-in>.stack>.card';
function entr(root){if(!ENT||!root)return;if(Date.now()-ENT>2000){ENT=0;return}if(root.querySelector('.sk'))return;ENT=0;try{countUp(root)}catch(e){}
  const pane=root.querySelector('.sp-pane');if(pane&&ENTD){pane.style.setProperty('--tx',ENTD==='l'?'-16px':'16px');pane.classList.add('tabin')}ENTD='';
  const H=window.innerHeight;let i=0;root.querySelectorAll(ENTS).forEach(el=>{if(i>=8||el.classList.contains('rv')||(el.parentElement&&el.parentElement.closest('.ent')))return;
    if(el.getBoundingClientRect().top>H)return;el.style.setProperty('--e',i++);el.classList.add('ent')})}
function push(v){if(popIgnore){settled(()=>push(v));return}const was=STK.length>0;STK.push(v);arm();try{history.pushState({v3s:STK.length},'',location.href)}catch(e){}
  drawScr(!RM?'fwd':'');try{pstSync()}catch(e){}$('#scrB').scrollTop=0;if(!scr.classList.contains('open')){scr.classList.add('open');scr.setAttribute('aria-hidden','false');clearTimeout(undT);undT=setTimeout(()=>{if(STK.length)$('#app3').classList.add('under')},260)}setTimeout(()=>$('#scrBack').focus({preventScroll:true}),60)}
var STALE3=false;
function pop(){const v=STK.pop();v&&v.leave&&v.leave();if(STK.length){drawScr(RM?'':'bwd')}else{if(STALE3){STALE3=false;setTimeout(()=>{try{softRender()}catch(e){}},0)}clearTimeout(undT);$('#app3').classList.remove('under');scr.classList.remove('open');scr.setAttribute('aria-hidden','true');$('#scrB').innerHTML='';try{pstSync()}catch(e){}}}
function back(){if(!STK.length)return;history.back()}
/* close every page first, wait for the browser history to settle, then run cb (so a hash change is never undone) */
let afterUnwind=null;
function unwind(cb){if(popIgnore){settled(()=>unwind(cb));return}if(!STK.length){cb();return}const n=STK.length;while(STK.length)pop();afterUnwind=cb;try{history.go(-n)}catch(e){const f=afterUnwind;afterUnwind=null;f()}}
addEventListener('popstate',()=>{if(document.getElementById('aspiron-3d-lab')||window.TCHPOP)return;if(popIgnore){if(!--popIgnore)flushSettle();return}if(STY){stClose(false,true);return}if(layer){closeLayer(true);return}if(afterUnwind){const f=afterUnwind;afterUnwind=null;setTimeout(f,0);return}if(STK.length)pop()});
function redraw(){const b=$('#scrB'),y=b.scrollTop;drawScr('');b.scrollTop=y}

/* ---------- actions: one delegated handler ---------- */
const A={};
function onClick(e){const sn=e.target.closest&&e.target.closest('[data-seen]');if(sn)pfMark(sn.dataset.seen);const el=e.target.closest('[data-a]');if(!el||el.disabled)return;const f=A[el.dataset.a];if(f){e.preventDefault();f(el,e)}}
addEventListener('keydown',e=>{if(e.key!=='Escape'||!host||!document.body.classList.contains('v3on')||document.body.classList.contains('v3old'))return;if(document.querySelector('#layer .modal,#layer .drw'))return;if(layer)closeLayer();else if(scrOpen())back()});
A.close=()=>closeLayer();A.back=back;
A.toast=el=>toast3(el.dataset.m);
A.copy=el=>{const c=el.dataset.v;const done=()=>toast3('Copied: '+c);try{navigator.clipboard.writeText(c).then(done,()=>toast3(c))}catch(x){toast3(c)}};

/* ---------- the classic screens: open them, show a pill to come back ---------- */
let lockHash=null;
function toOld(){document.body.classList.add('v3old');host&&host.setAttribute('data-view','old')}
function toNew(){document.body.classList.remove('v3old','x3ins');if(!INTEST){const ins=document.querySelector('#app .ins');if(ins)ins.remove()}lockHash=null;host&&host.removeAttribute('data-view');const m=document.querySelector('meta[name="theme-color"]');m&&m.setAttribute('content',getComputedStyle(host).getPropertyValue('--bg').trim()||'#f5f5f3')}
/* go to a classic page by its address (#/qb, #/m, #/s/<id> …) */
function oldHash(h){closeLayer();unwind(()=>{toOld();if(location.hash===h)_route();else location.hash=h})}
/* run a classic function that draws straight into the page (openReview …) */
function oldRun(fn){closeLayer();unwind(()=>{toOld();lockHash=location.hash||'#/';try{fn()}catch(e){toNew();toast3('Could not open this. Please try again.')}})}
/* a classic pop-up (modal) over the new design: nothing to switch */
/* the catalog could not load (no internet): say so in the new look, with Try again */
function netErr3(){if(!main)return;toNew();try{S.tab=tabOf(location.hash);main.dataset.tab=S.tab;syncDock()}catch(e){}main.innerHTML=`<div class="card empty net3"><span class="ti">${ic('wifiOff',26)}</span><b>You are offline</b><p>${navigator.onLine===false?'No internet connection. Check your data or Wi-Fi and try again.':'Could not reach Aspiron. Please try again in a moment.'}</p><button class="btn" data-a="retryNet">Try again</button></div>`}
A.retryNet=()=>{main.innerHTML='<div class="card sk" style="height:220px;margin-top:8px"></div>';route()};
addEventListener('online',()=>{if(main&&main.querySelector('.net3'))route()});
A.backNew=()=>{const t=S.tab||'home',h=t==='home'?'#/':'#/x/'+t;toNew();if(location.hash!==h)location.hash=h;else render(true)};

/* ---------- state, dock, render ---------- */
const S={tab:'home'};
const NAV=[['home','Home','home'],['test','Tests','tests'],['tools','Tools','tools'],['lib','Library','lib'],['stats','Analytics','stats']];
const VIEW={},AFTER={};
let main,dock;
const tabOf=h=>{const m=/^#\/x\/(test|tools|lib|stats)$/.exec(h||'');return m?m[1]:'home'};
const isNewHash=h=>!h||h==='#'||h==='#/'||/^#\/x\/(test|tools|lib|stats)$/.test(h);
/* ---------- social media links (Admin → Social media; config.js): menu, desktop footer, Contact sheet. "" when none is On ---------- */
const socH=()=>{try{return typeof socialLinksHTML==='function'?socialLinksHTML():''}catch(e){return ''}};
function socSync(){const e=$('#dfSoc');if(!e)return;const h=socH();if(e.innerHTML!==h)e.innerHTML=h;e.hidden=!h}
document.addEventListener('social:change',()=>{try{socSync()}catch(e){}});
/* ---------- desktop website parts (shown from 1024 px wide; phones never see them) ---------- */
const DNAV=[['home','Home'],['test','Test Series'],['tools','Tools'],['lib','Library'],['stats','Analytics']];
function deskSync(){const n=$('#dnav');if(!n)return;
  if(!n.firstChild){n.innerHTML=DNAV.map(([k,l])=>`<button data-a="tab" data-tab="${k}">${l}</button>`).join('');const th=$('#dth');if(th)th.innerHTML=ic('sun',19);
    const f=$('#dfoot');if(f)f.innerHTML=`<div class="df-in"><div class="df-b"><span class="bmk" aria-hidden="true"><i class="bmk-w"><i class="bmk-s"></i></i><span class="bmk-e"><span>EDUCATION</span></span></span><p>NEET and JEE test series with the real exam pattern, All-India rank and detailed analysis.</p><div class="df-soc" id="dfSoc" aria-label="Follow us" hidden></div></div>
     <div class="df-c"><b>Study</b><button data-a="tab" data-tab="test">Test series</button><button data-a="dk" data-k="pyq">PYQ Analyzer</button><button data-a="dk" data-k="qb">Question bank</button><button data-a="dk" data-k="gen">Test generator</button></div>
     <div class="df-c"><b>Your progress</b><button data-a="dk" data-k="ranks">Ranks</button><button data-a="dk" data-k="hist">Test history</button><button data-a="dk" data-k="mk">Mistake notebook</button><button data-a="dk" data-k="trk">Study tracker</button></div>
     <div class="df-c"><b>Help</b><button data-a="setHelp">Contact us</button><button data-a="setAbout">About us</button><button data-a="setTerms">Terms</button><a href="privacy" target="_blank" rel="noopener">Privacy</a><a href="refund" target="_blank" rel="noopener">Refund</a></div></div>
     <div class="df-bot"><span>© ${new Date().getFullYear()} Aspiron Education. All rights reserved.</span><nav><a href="privacy" target="_blank" rel="noopener">Privacy Policy</a><a href="terms" target="_blank" rel="noopener">Terms &amp; Conditions</a><a href="refund" target="_blank" rel="noopener">Refund Policy</a><a href="store">Store</a></nav></div>`}
  n.querySelectorAll('[data-tab]').forEach(b=>{const on=b.dataset.tab===S.tab;b.classList.toggle('on',on);on?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')});
  const d=$('#dav');if(d){const h=avatar('dav-i');if(d.innerHTML!==h)d.innerHTML=h}
  socSync()}
/* the profile picture in the top bar: a small menu (profile, settings, sign out); the theme has its own button */
const dmClose=()=>{const m=$('#dmenu');if(m)m.classList.remove('open');const d=$('#dav');if(d)d.setAttribute('aria-expanded','false')};
A.davM=()=>{const m=$('#dmenu');if(!m)return;if(m.classList.contains('open')){dmClose();return}
  m.innerHTML=`<div class="dm-h">${avatar('dm-av')}<span><b>${stuNameH()}</b><small>${esc3(stuMeta())}</small></span></div>
   <button role="menuitem" data-a="dmGo" data-k="profile">${ic('user',18)}Edit profile</button><button role="menuitem" data-a="dmGo" data-k="settings">${ic('gear',18)}Settings</button>
   <button role="menuitem" class="dm-out" data-a="dmGo" data-k="out">${ic('out',18)}Logout</button>`;
  m.classList.add('open');$('#dav').setAttribute('aria-expanded','true');
  setTimeout(()=>{const off=e=>{if(!e.composedPath().includes(m)&&!e.composedPath().includes($('#dav'))){dmClose();document.removeEventListener('pointerdown',off,true)}};document.addEventListener('pointerdown',off,true)},0)};
A.dmGo=el=>{dmClose();({profile:A.profile,settings:A.settings,out:A.setOut}[el.dataset.k]||(()=>{}))()};
A.theme3=()=>{dmClose();openTheme()};
addEventListener('keydown',e=>{if(e.key==='Escape')dmClose()});
/* ================= FEATURES: one list, one way to open =================
   Every place that opens a feature calls openF(key): Home (quick buttons and the tiles below), the menu, quick search,
   Library, Tools, the computer's side buttons and the Ultra Learning cards on a series page. So a feature opens the SAME
   page from everywhere: "Results" is always the Results page (Waiting, History, Leaderboard, Analysis, Mistakes),
   "Test history" is always the history list, "3D models" is always the 3D Lab.
   A NEW FEATURE: add ONE line here [name, icon, how it opens, words that name it (the Admin → Plans label too), open to all],
   then put data-a="f" data-k="<key>" on any button. Do not write a second opener for it anywhere else.
   "open to all" (1) = the feature checks the plan itself inside (3D Lab), so no plan wall is shown in front of it. */
const FEAT={
 results:['Results','results',()=>openResHub(),/^results?$|results? (&|and) ranks/i],
 history:['Test history','hist',()=>A.hist(),/history|attempts?$/i],
 ranks:['Ranks and leaderboards','podium',()=>openRanks(),/\brank|leaderboard/i],
 pyq:['PYQ Analyzer','pyq',()=>openPyq(),/pyq|previous year/i],
 qb:['Question bank','qb',()=>openQB(),/question bank|question practice/i],
 gen:['Test generator','spark',()=>openGen(),/generator/i],
 mistakes:['Mistake notebook','mistake',()=>openMistakes(),/mistake/i],
 saved:['Saved questions','bookmark',()=>openSaved(),/saved q|bookmark/i],
 tracker:['Study tracker','tracker',()=>openTracker(),/tracker/i],
 notes:['Notes and PDFs','file',()=>openNotes(),/notes|\bpdf/i],
 flash:['Flash cards','cards',()=>openFlash(),/flash/i],
 doubts:['My doubts','doubt',()=>openDoubts(),/doubt/i],
 lab3d:['3D Lab','atom',()=>openLab(),/\b3\s*-?d\b|3d|models?\b/i,1],
 ptable:['Periodic table','atom',()=>push(ptView()),/periodic/i],
 series:['My test series','layers',()=>A.mySeries(),/test series/i],
 lvl:['Level Up and streak','medal',()=>openLevel(),/level up|streak/i],
 league:['Weekly league','crown',()=>openLevel('league'),/league/i],
 medals:['Medals','medal',()=>openLevel('medals'),/\bmedals?\b/i],
 refer:['Refer and earn','gift',()=>openRefer(),/refer/i],
 purchases:['My purchases','receipt',()=>A.purchases(),/purchase|receipt/i],
 notif:['Notifications','mega',()=>A.bell(),/notification/i],
 custom:['Profile picture, avatar and goal','user',()=>openSetup(),/avatar|profile (picture|photo)/i,1],
 profile:['My profile','user',()=>A.profile(),/profile/i],
 mobile:['Change mobile number','phone',()=>openMob(),/mobile number|phone number/i,1],
 settings:['Settings','gear',()=>A.settings(),/^settings$/i],
 theme:['Theme and colours','sun',()=>openTheme(),/theme/i],
 help:['Help and contact','mail',()=>A.setHelp(),/help|contact/i]};
/* older short names used by some buttons: they open the same feature */
const FALIAS={hist:'history',mk:'mistakes',bm:'saved',trk:'tracker',dl:'notes',dbt:'doubts',xpb:'league',ultra3d:'lab3d'};
const fKey=k=>FEAT[k]?k:(FEAT[FALIAS[k]]?FALIAS[k]:'');
function openF(k){const f=FEAT[fKey(k)];if(!f)return false;try{f[2]()}catch(e){console.error(e);toast3('Could not open '+f[0]+'. Please try again.')}return true}
/* the feature a name points to (an Ultra Learning row, a plan label): the first entry whose words match */
const featOf=l=>Object.keys(FEAT).find(k=>FEAT[k][3]&&FEAT[k][3].test(String(l||'')))||'';
A.f=el=>{hap(6);openF(el.dataset.k)};
A.dk=el=>{openF(el.dataset.k)};
/* ================= QUICK SEARCH (Ctrl/⌘ K or "/"): jump to any page, tool, test series or test ================= */
const CK={el:null,i:0,L:[]};
function ckAll(){const L=[];NAV.forEach(n=>L.push([n[1],'Page',n[2],()=>go(n[0])]));
  Object.keys(FEAT).forEach(k=>L.push([FEAT[k][0],'Page',FEAT[k][1],()=>openF(k)]));
  Object.keys(TOOLS).forEach(k=>TOOLS[k].forEach(t=>{if(!FEAT[t[0]])L.push([t[2],'Tool',t[1],()=>A.tool({dataset:{k:t[0]}})])}));
  try{(C().series||[]).forEach(x=>L.push([x.title,'Test series','layers',()=>openSeriesAny(x.id,'t')]));(C().tests||[]).forEach(t=>L.push([t.title,(sOf(t.series_id)||{}).title||'Test','tests',()=>A.test({dataset:{id:t.id}})]))}catch(e){}
  return L}
function ckDraw(){const q=CK.el.querySelector('input').value.trim().toLowerCase().split(/\s+/).filter(Boolean),all=ckAll();
  CK.L=(q.length?all.filter(x=>q.every(w=>(x[0]+' '+x[1]).toLowerCase().includes(w))):all.slice(0,9)).slice(0,9);CK.i=Math.min(CK.i,Math.max(0,CK.L.length-1));
  CK.el.querySelector('.qs-l').innerHTML=CK.L.length?CK.L.map((x,i)=>`<button role="option" aria-selected="${i===CK.i}" class="${i===CK.i?'on':''}" data-i="${i}"><span class="ti">${ic(x[2],18)}</span><b>${esc3(x[0])}</b><small>${esc3(x[1])}</small></button>`).join(''):'<p class="qs-0">Nothing matches. Try a test name, a tool or a page.</p>'}
function ckClose(){const el=CK.el;if(!el)return;CK.el=null;el.classList.remove('open');setTimeout(()=>el.remove(),RM?0:220)}
function ckRun(i){const x=CK.L[i];if(!x)return;ckClose();try{x[3]()}catch(e){toast3('Could not open this. Please try again.')}}
A.ck=()=>{if(CK.el||!booted||INTEST)return;closeLayer();const el=document.createElement('div');el.className='qs';
  el.innerHTML=`<div class="qs-box" role="dialog" aria-modal="true" aria-label="Search"><label class="qs-in">${ic('search',19)}<input type="search" placeholder="Search pages, tools, series and tests" autocomplete="off" spellcheck="false" aria-label="Search"><kbd>Esc</kbd></label><div class="qs-l" role="listbox"></div><p class="qs-h"><kbd>↑</kbd><kbd>↓</kbd> to move, <kbd>Enter</kbd> to open</p></div>`;
  CK.el=el;CK.i=0;$('#app3').appendChild(el);ckDraw();requestAnimationFrame(()=>el.classList.add('open'));const inp=el.querySelector('input');setTimeout(()=>inp.focus(),30);
  inp.addEventListener('input',()=>{CK.i=0;ckDraw()});
  el.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();ckClose()}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const n=CK.L.length;if(n){CK.i=(CK.i+(e.key==='ArrowDown'?1:n-1))%n;ckDraw();const o=el.querySelector('.on');o&&o.scrollIntoView({block:'nearest'})}}else if(e.key==='Enter'){e.preventDefault();ckRun(CK.i)}});
  el.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)ckRun(+b.dataset.i);else if(!e.target.closest('.qs-box'))ckClose()})};
addEventListener('keydown',e=>{if(!booted||INTEST||!document.body.classList.contains('v3on')||document.body.classList.contains('x3ins'))return;
  const typing=()=>{const a=(root&&root.activeElement)||document.activeElement;return !!a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||!!(a&&a.isContentEditable)};
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='k'){e.preventDefault();CK.el?ckClose():A.ck()}else if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!typing()&&!document.querySelector('#layer .modal')){e.preventDefault();A.ck()}});
function syncDock(){try{deskSync()}catch(e){}dock.style.setProperty('--i',NAV.findIndex(n=>n[0]===S.tab));dock.querySelectorAll('button').forEach(b=>{const on=b.dataset.tab===S.tab;b.classList.toggle('on',on);on?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')})}
let timers=[];
const every=(fn,ms)=>{const t=setInterval(fn,ms);timers.push(t);return t};
function render(anim){timers.forEach(clearInterval);timers=[];main.dataset.tab=S.tab;if(anim&&S.tab==='test')arm();try{main.innerHTML=VIEW[S.tab]()}catch(e){console.error(e);main.innerHTML=`<div class="card empty"><b>Something went wrong</b><p>Please pull down to refresh, or tell us from Help.</p></div>`}
  main.classList.remove('in','swl','swr');if(swGhost){const g=swGhost;swGhost=null;main.style.transition='';main.style.transform='';dock&&dock.classList.remove('swp');requestAnimationFrame(()=>g.remove())}else if(anim&&!RM){void main.offsetWidth;main.classList.add(SWD==='l'?'swl':SWD==='r'?'swr':'in')}SWD='';try{AFTER[S.tab]&&AFTER[S.tab]()}catch(e){console.error(e)}try{pstSync(true)}catch(e){}countUp(main);if(S.tab==='test')entr($('#tBody'));reveal(main)}
/* content below the first screen fades up into place as it scrolls into view (once; nothing hides if the browser cannot) */
let rvIO=null;
function reveal(r){if(RM||!r||!('IntersectionObserver' in window))return;
  if(!rvIO)rvIO=new window.IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('rvin');rvIO.unobserve(e.target)}}),{rootMargin:'0px 0px -4% 0px'});
  const H=window.innerHeight;r.querySelectorAll('.list>*,.sh,.chips,.rail,.qgrid,.off3,.obtn,.sec>.card,.sec>.dots').forEach(el=>{if(el.classList.contains('rv'))return;if(el.getBoundingClientRect().top>H){el.classList.add('rv');rvIO.observe(el)}})}
function go(tab,then){closeLayer();unwind(()=>{const h=tab==='home'?'#/':'#/x/'+tab;if(tab===S.tab&&location.hash===h){scrollTo({top:0,behavior:RM?'auto':'smooth'});then&&then();return}goThen=then||null;location.hash=h})}
let goThen=null;
A.tab=el=>go(el.dataset.tab);
function countUp(r){if(RM)return;r.querySelectorAll('[data-n]').forEach(el=>{const to=+el.dataset.n,dec=(el.dataset.n.split('.')[1]||'').length,t0=performance.now(),D=900;
  const step=t=>{const k=Math.min(1,(t-t0)/D),e=1-Math.pow(1-k,3),v=to*e;el.textContent=dec?v.toFixed(dec):fmtN(Math.round(v));if(k<1)requestAnimationFrame(step)};requestAnimationFrame(step)})}
const N=(v,dec)=>`<span data-n="${v}">${dec?(+v).toFixed(dec):fmtN(+v)}</span>`;
const SKEL=`<header class="hdr" id="hdr"><i class="hdr-tint" id="hdrTint" aria-hidden="true"></i><div class="hdr-in">
  <button class="ib" data-a="menu" aria-label="Menu" id="mnu"></button>
  <a class="brand" href="#/" data-a="tab" data-tab="home" aria-label="Aspiron Education, go to Home"><span class="bmk" aria-hidden="true"><i class="bmk-w" id="bmk"><i class="bmk-s"></i></i><span class="bmk-e"><span>EDUCATION</span></span></span></a>
  <nav class="dnav" id="dnav" aria-label="Main"></nav>
  <button class="ib dsr" data-a="ck" aria-label="Search (Ctrl K)" id="dsr"></button>
  <button class="ib" data-a="bell" aria-label="Notifications" id="bell"></button>
  <button class="ib dth" data-a="theme3" aria-label="Theme and colours" id="dth"></button>
  <button class="dav" data-a="davM" aria-label="Your profile" aria-haspopup="menu" id="dav"></button>
  <div class="dmenu" id="dmenu" role="menu"></div></div></header>
 <main class="main" id="main"></main>
 <footer class="dfoot" id="dfoot"></footer>
 <nav class="dock" id="dock" aria-label="Main"></nav>
 <section class="scr" id="scr" aria-hidden="true"><div class="scr-h"><button class="ib" data-a="back" aria-label="Back" id="scrBack"></button><div><h2 id="scrT"></h2><p id="scrS"></p></div><span id="scrR"></span></div><div class="scr-b" id="scrB"></div></section>
 <div class="scrim" id="scrim" data-a="close"></div><div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetT"></div><aside class="drawer" id="drawer" aria-label="Menu"></aside>
 <div class="toast" id="toast" role="status" aria-live="polite"></div>
 <button class="back3" data-a="backNew">${'<svg class="i" viewBox="0 0 24 24" aria-hidden="true" style="width:15px;height:15px"><path d="m15 18-6-6 6-6"/></svg>'}New design</button>`;

/* ================= DATA: everything comes from the classic app (cbt_catalog, notices, store) ================= */
const C=()=>(typeof CAT!=='undefined'&&CAT)||{series:[],tests:[],results:[],pending:[],folders:[]};
const sOk=s=>!!(s&&(s.is_free||s.unlocked));
const testsOf=id=>(C().tests||[]).filter(t=>t.series_id===id).sort((a,b)=>(a.sort||0)-(b.sort||0));
const resOf=tid=>(C().results||[]).filter(r=>r.test_id===tid).sort((a,b)=>(b.at||0)-(a.at||0));
const tOf=id=>(C().tests||[]).find(t=>t.id===id);
const sOf=id=>(C().series||[]).find(s=>s.id===id);
function stOf(t){try{return tStat2(t,liveIds())}catch(e){return t.attempts?'done':'new'}}
const STL={prog:['live','In progress'],live:['live','Live'],new:['ok','Available'],wait:['','Upcoming'],held:['gold','Attempted'],done:['ok','Completed'],closed:['','Closed'],lock:['','Locked']};
const stBadge=t=>{const s=STL[stOf(t)]||['','Available'];return `<span class="st ${s[0]}">${s[1]}</span>`};
const seriesStats=s=>{const L=testsOf(s.id);return {n:L.length,done:L.filter(t=>t.attempts>0).length,live:L.filter(t=>['live','prog'].includes(stOf(t))).length}};
const mine=()=>(C().series||[]).filter(sOk);
const curSeries=()=>{const L=mine();if(!L.length)return null;const id=lsGet('cbt_v3_series',null);return L.find(s=>s.id===id)||L.slice().sort((a,b)=>seriesStats(b).done-seriesStats(a).done)[0]};
const stuName=()=>{try{return (typeof pfName==='function'&&pfName())||(AUTH&&AUTH.name)||'Student'}catch(e){return 'Student'}};
const stuProf=()=>{try{return typeof pfGet==='function'?pfGet()||{}:{}}catch(e){return {}}};
const initial=()=>esc3((stuName().trim()[0]||'S').toUpperCase());
const avatar=(cls)=>{const f=myFace();return f.photo||stuProf().av?`<span class="av ${cls||''} avp">${faceI(f)}</span>`:`<span class="av ${cls||''}">${initial()}</span>`};
const stuMeta=()=>{const o=stuProf();return [o.exam,o.cls].filter(Boolean).join(', ')||('+91 '+(typeof maskMob==='function'&&AUTH?maskMob(AUTH.mobile):''))};
/* store items (public, the same call the store page makes) */
let STORE=null,storeBusy=null;
function loadStore(){if(STORE||storeBusy)return storeBusy;storeBusy=(window.cbtLite?cbtLite.store(rpc):rpc('cbt_store',{},true)).then(r=>{STORE=r&&r.ok?(r.items||[]).filter(x=>x&&x.kind!=='book'):[];return STORE}).catch(()=>(STORE=[])).finally(()=>{storeBusy=null;if(S.tab==='test')drawT();else if(S.tab==='home')softRender()});return storeBusy}
const storeUrl=x=>'store.html#p='+encodeURIComponent(x.id);
const courseOf=x=>({neet:'NEET',jee:'JEE',cbse:'CBSE',cuet:'CUET'})[x.course]||'';
let NOTES=null;
function loadNotes(){if(typeof annLoad!=='function')return Promise.resolve([]);return annLoad().then(a=>{NOTES=a||[];syncBell();return NOTES}).catch(()=>[])}
const seenAt=()=>{try{return LS.get('cbt_ann_seen',0)}catch(e){return lsGet('cbt_ann_seen',0)}};
const unread=()=>(NOTES||[]).filter(x=>x.at>seenAt()).length;
function softRender(){if(!document.body.classList.contains('v3on')||document.body.classList.contains('v3old'))return;const y=scrollY;render(false);scrollTo(0,y)}

/* ================= HOME ================= */
/* v93: one dark card on top of Home. "QUESTIONS OF THE DAY" (when the admin set questions for today) with a small button that
   opens the story circles inside the card (the series part slides down; the choice is remembered), then "YOUR TEST SERIES":
   the series name in a white pill (tap = switch) and Upgrade plan. Both labels share one style; faint lines in the background. */
const HB_BG=`<svg class="hb-bg" viewBox="0 0 400 220" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2"><path d="M120 230C190 150 250 120 410 96"/><path d="M160 232C222 166 286 140 410 128"/><path d="M200 234C254 182 318 160 410 160"/><path d="M60 -10C150 40 260 40 410 8"/><path d="M20 -14C130 60 270 70 410 40"/></g></svg>`;
let HBO=(()=>{try{return localStorage.getItem('cbt_v3_qd_open')==='1'}catch(e){return false}})();
/* v105: while the questions of the day are folded, the top line shows small numbers (XP, streak, questions practised,
   refer wallet) instead of the title; opening swaps them for the title, then the row of subjects slides down. */
let HBRF=null,HBRL=false;   // refer wallet for the top line: loaded once per app start
function hbRefLoad(){if(HBRL)return;HBRL=true;try{rfLoad(false).then(r=>{if(r&&r.ok){HBRF=r;try{if(S.tab==='home'&&!scrOpen())softRender()}catch(e){}}}).catch(()=>{})}catch(e){}}
/* v106: XP and the streak come from Level Up (cbt_xp_me, or worked out on the phone until supabase_v97 is run) */
function hbStats(){let R=[];try{R=allRes()}catch(e){}const st=stats(R);hbRefLoad();xpLoad();
  const m=xpMe(),xp=m.xp||0,sk=m.streak||0,k=n=>n>=10000?(Math.round(n/100)/10)+'k':fmtN(n);
  const cn=n=>n>=10000?esc3(k(n)):N(n);
  const L=[['xp','xp',cn(xp),'XP','XP points: '+fmtN(xp)+', level '+myLv().n+', '+myLv().name],['streak','flame',cn(sk),'day'+(sk===1?'':'s'),sk+' day streak'],['prac','practice',cn(st.tot||0),'Qs',fmtN(st.tot||0)+' questions practised']];
  if(HBRF&&HBRF.ok)L.push(['ref','wallet',rfInr(HBRF.balance||0),'','Refer wallet: '+rfInr(HBRF.balance||0)]);
  return `<span class="hb-st" role="list">${L.map((x,i)=>`<button class="hb-sc" role="listitem" data-a="hbGo" data-k="${x[0]}" style="--i:${i}" aria-label="${esc3(x[4])}">${ic(x[1],14)}<b>${x[0]==='ref'?esc3(String(x[2])):x[2]}</b>${x[3]?`<small>${x[3]}</small>`:''}</button>`).join('')}</span>`}
A.hbGo=el=>{const k=el.dataset.k;if(k==='ref')openRefer();else if(k==='prac')A.hist();else if(k==='streak')skSheet();else openF('lvl')};
function hbQd(){qdLoad();const G=QD.ok?qdGroups():[];if(!G.length)return `<div class="hb-q" id="hbTop"><div class="hb-h nq"><span class="hb-hl">${hbStats()}</span></div></div>`;const all=QD.items.length,dn=QD.items.filter(x=>x.done).length;
  return `<div class="hb-q still${QD.fresh?' pop':''}${HBO?' open':''}" id="qdBox"><div class="hb-h" data-a="qdTg"><span class="hb-hl"><small class="hb-k">QUESTIONS OF THE DAY</small>${hbStats()}</span>
    <button class="hb-tg${HBO?' on':''}${dn<all?' new':''}" data-a="qdTg" aria-expanded="${HBO}" aria-controls="hbS" aria-label="${HBO?'Hide':'Show'} the questions of the day">${ic('down',16)}</button></div>
   <div class="hb-s${HBO?' on':''}" id="hbS"><div class="hb-si"><div class="qd-row hb-row" role="list">${G.map((g,i)=>`<button class="qd-c${g.done===g.L.length?' seen':''}" style="--i:${i}" role="listitem" data-a="qdOpen" data-s="${esc3(g.s)}" aria-label="${esc3(qbSub(g.s))}, ${g.done} of ${g.L.length} answered"${HBO?'':' tabindex="-1"'}><span class="qd-r"><span class="qd-i">${ic(QD_IC[g.s]||'book',24)}</span></span><span class="qd-l">${esc3(qbSub(g.s))}</span><small>${g.done}/${g.L.length}</small></button>`).join('')}</div></div></div>
   </div>`}
A.qdTg=()=>{const el=$('#qdBox .hb-tg');if(!el)return;HBO=!HBO;try{localStorage.setItem('cbt_v3_qd_open',HBO?'1':'0')}catch(e){}const b=$('#hbS'),q=$('#qdBox');if(q)q.classList.remove('still');if(b)b.classList.toggle('on',HBO);if(q)q.classList.toggle('open',HBO);el.classList.toggle('on',HBO);
  el.setAttribute('aria-expanded',String(HBO));el.setAttribute('aria-label',(HBO?'Hide':'Show')+' the questions of the day');if(b)b.querySelectorAll('.qd-c').forEach(c=>{if(HBO)c.removeAttribute('tabindex');else c.setAttribute('tabindex','-1')})};
function seriesHero(){const s=curSeries();
  if(!s)return `<section class="band hcd" id="serBox">${HB_BG}<div class="band-in">${hbQd()}<small class="hb-k">YOUR TEST SERIES</small><div class="hb-r"><b class="hb-ser hb-none"><span>Choose your first test series</span></b><button class="pillbtn hb-up" data-a="tab" data-tab="test">Open store</button></div></div></section>`;
  return `<section class="band hcd" id="serBox">${HB_BG}<div class="band-in">${hbQd()}<small class="hb-k">YOUR TEST SERIES</small>
   <div class="hb-r"><button class="hb-ser" data-a="switchSeries" aria-label="Change test series: ${esc3(s.title)}"><span>${esc3(s.title)}</span>${ic('down',18)}</button>
    <button class="pillbtn upg hb-up" data-a="upg" aria-label="Upgrade plan">${ic('crown',15)}<span>Upgrade plan</span></button></div></div></section>`}
/* ---------- v89: the shortcut tiles under the series band: Resources and All Tests (both need a series). My Doubts joins them with the Doubts feature.
   Everything else stays in "My study zone". Upgrade plan opens the series' plans when the admin set upgrades for it. ---------- */
const QK=[['res','Resources','resources'],['tests','All Tests','tests'],['doubts','My Doubts','doubt'],['results','Results','results']];
function quickGrid(){const s=curSeries();if(!s)return '';
  return `<section class="qk" id="qkBox" aria-label="Shortcuts"><div class="qk-g" style="--n:${QK.length}">${QK.map((x,i)=>`<button class="qk-t" data-a="qk" data-k="${x[0]}" style="--i:${i}"><span class="qk-i">${ic(x[2],21)}</span><span class="qk-l">${x[1]}</span></button>`).join('')}</div></section>`}
A.qk=el=>{const k=el.dataset.k;if(k==='doubts'||k==='results'){openF(k);return}const s=curSeries();if(!s)return;A.openSD({dataset:{id:s.id,t:el.dataset.k==='res'?'r':'t'}})};
let UPGB=false;   // one tap at a time; the page opens only if the student is still on Home with nothing open; the store after 2.5 s without the plans data
/* v90: the plans page (Basic / Pro / Ultra) when the plans are set up; the series' upgrades or the store as before otherwise */
A.upg=()=>{if(UPGB)return;UPGB=true;Promise.all([planLoad(),planMine()]).then(()=>{if(PL3.d){UPGB=false;openUpgrade();return}UPGB=false;upgOld()})};
function upgOld(){if(UPGB)return;UPGB=true;const s=curSeries(),wait=Promise.all([loadMeta(),STORE===null?loadStore():null]).catch(()=>{});
  Promise.race([wait,new Promise(r=>setTimeout(r,2500))]).then(()=>{UPGB=false;if(S.tab!=='home'||STK.length||layer)return;
    if(s&&upgradesOf(s.id).length&&!expired(s))A.openSD({dataset:{id:s.id,t:'d'}});else A.toStore()})}
/* ---------- v92: Question of the Day (stories) ----------
   Server: cbt_qotd_today / cbt_qotd_answer (supabase_v88_qotd.sql). The admin picks Question bank questions for a day; Home shows one circle per
   subject (ring = not finished, grey = all answered). Tap = one question at a time; the right answer and the explanation come after answering.
   Until that SQL file is run, or when nothing is set for today, the row is simply not shown. Loaded once (again after 20 minutes or a new day). */
const QD={ok:false,items:[],day:'',loading:false,fresh:false,sig:''};
let QDT=0,QDD='';   // when the last call was made and which day the PHONE thought it was (one call per 20 minutes or per new day, whatever the reply)
const QD_IC={phy:'atom',chem:'flask',bio:'leaf',math:'sigma',maths:'sigma'};
const istDay=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
function qdLoad(){const d=istDay();if(QD.loading||(QDT&&Date.now()-QDT<1200000&&QDD===d))return;QD.loading=true;QDT=Date.now();QDD=d;
  rpc('cbt_qotd_today',{}).then(r=>{QD.loading=false;const had=QD.items.length>0;QD.ok=!!(r&&r.ok);QD.items=QD.ok?(r.items||[]):[];QD.day=QD.ok?String(r.day||''):'';
    const sig=QD.items.map(x=>x.id+(x.done?1:0)).join();if(sig===QD.sig)return;QD.sig=sig;   // Home is redrawn only when the row changed
    QD.fresh=!had&&QD.items.length>0;try{if(S.tab==='home')softRender()}catch(e){}QD.fresh=false}).catch(()=>{QD.loading=false;QD.ok=false;QD.items=[];QD.sig=''})}
function qdGroups(){const M=new Map(),ord=['phy','chem','bio'];QD.items.forEach(q=>{const k=q.s||'';if(!M.has(k))M.set(k,[]);M.get(k).push(q)});
  const rk=s=>{const j=ord.indexOf(s);return j<0?9:j};return [...M.entries()].map(([s,L])=>({s,L,done:L.filter(x=>x.done).length})).sort((a,b)=>rk(a.s)-rk(b.s)||a.s.localeCompare(b.s))}
let QV=null;
const qdList=()=>QV?QD.items.filter(x=>(x.s||'')===QV.s):[];
const qdErr=r=>r&&r.error==='busy'?'Too many answers in a short time. Try again in a minute.':r&&r.error==='not_found'?'This question is not available any more.':'Could not save your answer. Please try again.';
function qdView(){return {t:'Question of the Day',get s(){return QV?qbSub(QV.s):''},key:'qd',leave:()=>{QV=null;try{if(S.tab==='home')softRender()}catch(e){}},html:()=>{
  const L=qdList(),n=L.length;if(!QV||!n)return `<div class="card empty"><span class="ti">${ic('info',22)}</span><b>Nothing here</b><p>There are no questions for this subject today.</p></div>`;
  const dn=L.filter(x=>x.done).length,ok=L.filter(x=>x.done&&x.right).length;
  const bar=`<div class="qd-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${dn}" aria-label="${dn} of ${n} answered">${L.map((x,j)=>`<i class="${x.done?'on':j===QV.i?'cur':''}"></i>`).join('')}</div>`;
  if(QV.i>=n){const p=n?Math.round(ok/n*100):0;
    return `${bar}<section class="mkh pr-end"><div class="mkh-ring" style="margin:0 auto">${rsRing(p,120)}<span><b>${p}%</b><small>right</small></span></div><h2>${dn===n?'You finished today\'s questions!':'Today\'s questions'}</h2><p><b>${dn}</b> of <b>${n}</b> answered, <b>${ok}</b> right.</p>
     <div class="g2" style="grid-template-columns:1fr 1fr;width:100%"><button class="btn gold" data-a="qdQb">Practise more</button><button class="btn ghost on-dark" data-a="back">Done</button></div></section>
     ${dn<n?`<button class="btn lg ghost" data-a="qdFirst">Answer the rest</button>`:''}`}
  const q=L[QV.i],done=!!q.done,pick=done?q.choice:QV.pick,tags=[qbSub(q.s),q.c?qbChap(q.s,q.c):'',q.l?qbLbl(QB_LV,q.l):''].filter(Boolean);
  return `${bar}<div class="pr-top"><span>Question <b>${QV.i+1}</b> of ${n}</span><span class="pr-sc">${ic('check',14)}${ok} right</span></div>
   <div class="pr-card"><article class="card qc3"><div class="qc3-h">${tags.map(t=>`<span class="tag">${esc3(t)}</span>`).join('')}</div><div class="qc3-q">${esc3(q.q||'')}</div>
    <div class="qc3-o">${(q.options||[]).map((o,j)=>{const cls=done?(j===q.answer?' c':j===q.choice?' w':''):(pick===j?' sel3':'');const tg=done||pick!=null?'div':'button';return `<${tg} class="opt3${cls}"${tg==='button'?` data-a="qdPick" data-j="${j}"`:''}><span class="k">${LT[j]}</span><span class="ot">${esc3(o||'')}</span></${tg}>`}).join('')}</div>
    ${done?`<p class="qc3-r ${q.right?'ok':'bad'}">${q.right?'Correct! Well done.':`Not quite. The correct answer is ${LT[q.answer]}.`}</p>${q.explanation?`<div class="exp3"><b>Explanation</b><p>${esc3(q.explanation)}</p></div>`:''}`:pick!=null?'<p class="hint">Checking…</p>':''}</article></div>
   <div class="pr-ft">${QV.i?'<button class="btn ghost" data-a="qdPrev">'+ic('back',16)+'Back</button>':'<span></span>'}<button class="btn${done?'':' ghost'}" data-a="qdNext">${done?(QV.i+1>=n?'Finish':'Next'):'Skip'}${ic('right',16)}</button></div>`}}}
A.qdOpen=el=>{const s=el.dataset.s;if(!QD.items.some(x=>(x.s||'')===s))return;QV={s,i:0,pick:null};const f=qdList().findIndex(x=>!x.done);QV.i=f<0?0:f;closeLayer();push(qdView())};
A.qdPick=async el=>{const q=qdList()[QV&&QV.i],j=+el.dataset.j;if(!q||q.done||QV.pick!=null)return;QV.pick=j;if(navigator.vibrate)navigator.vibrate(8);redraw();
  let r=null;try{r=await rpc('cbt_qotd_answer',{p_id:q.id,p_choice:j})}catch(e){}
  if(r&&r.ok)Object.assign(q,{done:true,choice:+r.choice,right:!!r.right,answer:+r.answer,explanation:String(r.explanation||'')});
  if(!QV)return;QV.pick=null;if(!(r&&r.ok))toast3(qdErr(r));redraw()};
A.qdNext=()=>{if(!QV)return;QV.pick=null;QV.i=Math.min(QV.i+1,qdList().length);$('#scrB').scrollTop=0;redraw()};
A.qdPrev=()=>{if(!QV)return;QV.pick=null;QV.i=Math.max(0,QV.i-1);$('#scrB').scrollTop=0;redraw()};
A.qdFirst=()=>{if(!QV)return;const f=qdList().findIndex(x=>!x.done);QV.i=f<0?0:f;redraw()};
A.qdQb=()=>{openQB()};
const RC=2*Math.PI*24;
function cdCard3(){let c=null;try{c=cdGet()}catch(e){}
  if(!c)return `<section class="sec"><div class="card cdc"><div class="cd-top"><span class="ti g">${ic('hourglass',22)}</span><div style="min-width:0"><h3>Exam countdown</h3><p>Set your exam date and see how much time is left.</p></div><button class="btn sm" data-a="cdEdit">Set date</button></div></div></section>`;
  const u=(id,l)=>`<div class="cu"><span class="dg" id="${id}"><span>00</span></span><small>${l}</small></div>`;
  return `<section class="sec"><div class="card cdc" id="cdBox" role="timer">
   <div class="cd-top"><div class="ring" aria-hidden="true"><svg viewBox="0 0 56 56"><circle class="tr" cx="28" cy="28" r="24"/><circle class="pg" id="cdPg" cx="28" cy="28" r="24" stroke-dasharray="${RC.toFixed(1)}" stroke-dashoffset="${RC.toFixed(1)}"/></svg><span id="cdPct">0%</span></div>
    <div style="min-width:0"><p>Exam countdown</p><h3>${esc3(c.name)}</h3><p>${fD(c.date,{weekday:'short',day:'numeric',month:'short',year:'numeric'})}</p></div>
    <button class="btn sm ghost" data-a="cdEdit">Edit</button></div>
   <div class="cdu">${u('cdD','days')}<i>:</i>${u('cdH','hours')}<i>:</i>${u('cdM','min')}<i>:</i>${u('cdS','sec')}</div></div></section>`}
function setDg(id,v,first){const el=root.getElementById(id);if(!el)return;const cur=el.querySelector('span:not(.out)');if(cur&&cur.textContent===v)return;
  if(first||RM||!cur){el.innerHTML=`<span>${v}</span>`;return}cur.className='out';setTimeout(()=>cur.remove(),430);const n=document.createElement('span');n.className='in';n.textContent=v;el.appendChild(n)}
function tick(first){let c=null;try{c=cdGet()}catch(e){}if(!c||!$('#cdBox'))return;let d=Math.max(0,new Date(c.date).getTime()-Date.now());const D=Math.floor(d/DAY);d-=D*DAY;const H=Math.floor(d/36e5);d-=H*36e5;const M=Math.floor(d/6e4),s=Math.floor((d-M*6e4)/1e3),p=n=>String(n).padStart(2,'0');
  setDg('cdD',p(D),first);setDg('cdH',p(H),first);setDg('cdM',p(M),first);setDg('cdS',p(s),first);
  let pc=0;try{pc=cdCalc(c).pc}catch(e){}const pg=$('#cdPg');if(pg){pg.style.strokeDashoffset=(RC*(1-pc/100)).toFixed(1);$('#cdPct').textContent=pc+'%'}
  $('#cdBox').setAttribute('aria-label',`${D} days, ${H} hours, ${M} minutes until ${c.name}`)}
/* upcoming and live tests from the student's own series */
function upList(){const cs=curSeries(),ok=new Set(cs?[cs.id]:[]),t0=nowMs();return (C().tests||[]).filter(t=>ok.has(t.series_id)).map(t=>({t,st:stOf(t)}))
  .filter(x=>['live','prog','held'].includes(x.st)||x.st==='wait')   // v86: 'held' = a live test already attempted: it stays on Home until its result time
  .sort((a,b)=>{const r=x=>['live','prog'].includes(x.st)?0:x.st==='held'?1:2;return (r(a)-r(b))||((a.t.opens_at||0)-(b.t.opens_at||0))})}
/* v80: the one test on Home as a card: a status pill (LIVE / LIVE TODAY / UPCOMING) with its times,
   the test's name and details, then Start now (live) or a ticking "Starts in" countdown with the alert bell */
const cdTxt=ms=>{ms=Math.max(0,ms);const d=Math.floor(ms/DAY),h=Math.floor(ms%DAY/36e5),m=Math.floor(ms%36e5/6e4),sc=Math.floor(ms%6e4/1e3),p=n=>String(n).padStart(2,'0');return d?`${d}d ${p(h)}h ${p(m)}m`:`${p(h)}:${p(m)}:${p(sc)}`};
/* v83: Home's Upcoming / Live card. Live = the dark card (LIVE pill, bell, "Ends in", title, progress bar, Start now);
   Upcoming / Live Today = the light card with the "Starts in" countdown and the bell */
function evLive(x){const t=x.t,t0=nowMs(),op=t.opens_at||t0,cl=t.closes_at||0,s=sOf(t.series_id)||{},prog=x.st==='prog',id=esc3(t.id);
  const pct=cl>op?Math.min(100,Math.max(0,Math.round((t0-op)*100/(cl-op)))):0;
  const bell=typeof alOn==='function'?`<button class="evD-bell" data-a="evBell" aria-label="Notifications">${ic('bell',18)}</button>`:'';
  return `<article class="evD"><i class="evD-glow" aria-hidden="true"></i><i class="evD-grain" aria-hidden="true"></i>
   <div class="evD-top"><span class="evD-live"><i></i>LIVE</span>${xpTag(t)}<span class="evD-r">${cl?`<span class="evD-end">Ends in <b data-cd="${cl}">${cdTxt(cl-t0)}</b></span>`:''}${bell}</span></div>
   <button class="evD-b" data-a="openSD" data-id="${esc3(t.series_id)}" data-t="t"><b>${esc3(t.title)}</b><small>${esc3(s.title||'')}</small></button>
   ${cl?`<div class="evD-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Live window used"><i style="width:${pct}%"></i></div>`:''}
   <small class="evD-t">Started ${fT(op)}${cl?` · Live till ${fT(cl)}`:''}</small>
   <button class="evD-go" data-a="test" data-id="${id}"><span>${ic('play',18)}${prog?'Resume test':'Start now'}</span></button></article>`}
// the bell on the live card: turns phone notifications on (the test alert itself is for tests that have not started)
A.evBell=()=>{try{if(typeof npSup==='function'&&(!npSup()||npInApp())){npHelp('app');return}
  if(typeof npOn==='function'&&npOn()){toast3('Notifications are on. You will get test alerts and results.');return}
  const pm=window.Notification&&window.Notification.permission;if(pm==='denied'){npHelp('blocked');return}
  if(typeof npEnable==='function')npEnable()}catch(e){toast3('Could not open notification settings')}};
/* a live test the student has already submitted: no Start; Result instead; tapping the test explains the re-attempt */
function evHeld(x){raLoad();const t=x.t,s=sOf(t.series_id)||{},ra=liveTill(t)||t.result_at||t.closes_at,when=ra?(day0(ra)===day0(nowMs())?fT(ra):dayWord(ra)+', '+fT(ra)):'';
  return `<article class="evD evD-held"><i class="evD-glow" aria-hidden="true"></i>
   <div class="evD-top"><span class="evD-live ok">${ic('check',14)}ATTEMPTED</span>${RA3.ok&&ra?raBell(t.id):''}</div>
   <button class="evD-b" data-a="heldInfo" data-id="${esc3(t.id)}"><b>${esc3(t.title)}</b><small>${esc3(s.title||'')}</small></button>
   ${when?`<p class="evD-hn">${ic('clock',15)}<span>Result &amp; answer key after <b>${when}</b></span></p>`:''}
   <button class="evD-go" data-a="hist"><span>${ic('chart',18)}Result</span></button>
   <small class="evD-t">You can re-attempt after the result.</small></article>`}
A.heldInfo=el=>{const t=tOf(el.dataset.id),ra=t&&(liveTill(t)||t.result_at||t.closes_at);
  openSheet(`<div class="lk3"><span class="lk3i">${ic('check',26)}</span><h2 id="sheetT">Already attempted</h2>
   <p class="sub">You have submitted <b>${esc3(t?t.title:'this test')}</b>. You can <b>re-attempt it as many times as you like after the result${ra?' at '+esc3(dayWord(ra)+', '+fT(ra)):' is out'}</b>.</p>
   <p class="hint">Your live result and rank stay as they are. Re-attempts are only for practice.</p></div><div class="sheet-ft"><button class="btn lg" style="width:100%" data-a="close">OK</button></div>`)};
function evCard(x){if(x.st==='held')return evHeld(x);if(['live','prog'].includes(x.st))return evLive(x);
  const t=x.t,t0=nowMs(),op=t.opens_at||t0,today=day0(op)===day0(t0),s=sOf(t.series_id)||{},id=esc3(t.id),st=today?'today':'up';
  const pill=today?'<span class="evD-live"><i></i>LIVE TODAY</span>':'<span class="evD-live up"><i></i>UPCOMING</span>';
  const when=today?`Today, ${fT(op)}`:`${dayWord(op)}, ${fT(op)}`;
  const meta=[when,t.questions?`${t.questions} questions`:'',dur(t.duration||0)].filter(Boolean).join(' · ');
  const bell=typeof alOn==='function'?`<button class="evbell${alOn3(t.id)?' on':''}" data-a="alT" data-id="${id}" aria-label="${alOn3(t.id)?'Alert on':'Notify me'}" aria-pressed="${alOn3(t.id)}">${ic('bell',18)}</button>`:'';
  return `<article class="evD evU st-${st}"><i class="evD-glow" aria-hidden="true"></i>
   <div class="evD-top"><span class="evD-l">${pill}${xpTag(t)}</span>${bell}</div>
   <button class="evD-b" data-a="openSD" data-id="${esc3(t.series_id)}" data-t="t"><b>${esc3(t.title)}</b><small>${esc3(s.title||'')}</small></button>
   <div class="evcd"><span>Starts in</span><b data-cd="${op}">${cdTxt(op-t0)}</b></div>
   <small class="evD-t">${esc3(meta)}</small></article>`}
function evTick(){const n1=nowMs();const L=root.querySelectorAll('[data-cd]');if(!L.length)return;let due=false;L.forEach(e=>{const ms=+e.dataset.cd-n1;if(ms<=0)due=true;e.textContent=cdTxt(ms)});if(due)softRender()}
// v80: the heading follows the day: Upcoming Events before the test's day, Live Today on its day, Live Now while it runs
const evHead=x=>{if(!x)return 'Upcoming Events';if(x.st==='held')return '<span class="evh ok"><i></i>Attempted</span>';const live=['live','prog'].includes(x.st),today=x.t.opens_at&&day0(x.t.opens_at)===day0(nowMs());
  return live?'<span class="evh"><i></i>Live Now</span>':today?'<span class="evh"><i></i>Live Today</span>':'Upcoming Events'};
// v78: only ONE test on Home: the one live now, else the next one; the one after it shows once this one is over
function upcoming(){const cs=curSeries(),all=upList(),L=all.slice(0,1),done=(C().tests||[]).some(t=>cs&&t.series_id===cs.id&&t.closes_at&&day0(t.closes_at)===day0(nowMs())&&t.closes_at<nowMs());
  return `<section class="sec"><div class="sh"><h2>${evHead(L[0])}</h2>${all.length>1?`<span class="aside">${all.length-1} more in the schedule</span>`:''}</div>
  ${L.length?L.map(evCard).join(''):`<div class="evnone"><span class="ti">${ic('cal',20)}</span><span>${done?'Today’s live tests have ended':'No live or upcoming tests right now'}</span></div>`}
  ${cs?'<button class="obtn" data-a="week">View Weekly Schedule</button>':''}</section>`}
/* study zone: one calm tone for every tile, two-tone line icons */
Object.assign(P,{
 zSer:'<rect class="d" x="4" y="6" width="13" height="15" rx="2.5"/><rect x="4" y="6" width="13" height="15" rx="2.5"/><path d="M8 2.8h9.5A2.5 2.5 0 0 1 20 5.3V17"/><path d="M7.8 11h5.4M7.8 15h3.6"/>',
 zQb:'<rect class="d" x="3" y="3" width="18" height="18" rx="5"/><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.3 2.4c-.6.2-.9.7-.9 1.3v.5"/><path d="M12 16.8h.01"/>',
 zPyq:'<path class="d" d="M6.5 2.8H14l5 5v12.4H6.5a2 2 0 0 1-2-2V4.8a2 2 0 0 1 2-2z"/><path d="M19 11V7.8l-5-5H6.5a2 2 0 0 0-2 2v13.4a2 2 0 0 0 2 2H10"/><path d="M14 2.8v5h5"/><circle cx="15.5" cy="16" r="3"/><path d="m17.7 18.2 2.5 2.5"/>',
 zGen:'<path d="m3.5 20.5 10-10"/><path d="m12 9 3 3"/><path class="d" d="m17.5 2.5 1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z"/><path d="m17.5 2.5 1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z"/><path d="M6.5 3.5v3M5 5h3"/>',
 zNote:'<path class="d" d="M6 2.8h9l4 4v13.4H6a1.5 1.5 0 0 1-1.5-1.5V4.3A1.5 1.5 0 0 1 6 2.8z"/><path d="M15 2.8H6a1.5 1.5 0 0 0-1.5 1.5v14.4A1.5 1.5 0 0 0 6 20.2h11.5a1.5 1.5 0 0 0 1.5-1.5V6.8z"/><path d="M15 2.8v4h4"/><path d="M8.5 11h7M8.5 14.5h7M8.5 18h4"/>',
 zMk:'<circle class="d" cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9"/><path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6"/>',
 zBm:'<path class="d" d="M6.5 3h11a1 1 0 0 1 1 1v17l-6.5-4.2L5.5 21V4a1 1 0 0 1 1-1z"/><path d="M6.5 3h11a1 1 0 0 1 1 1v17l-6.5-4.2L5.5 21V4a1 1 0 0 1 1-1z"/>',
 zRes:'<path class="d" d="M7 3.5h10V9a5 5 0 0 1-10 0z"/><path d="M7 3.5h10V9a5 5 0 0 1-10 0z"/><path d="M7 5.5H4.8a2 2 0 0 0 0 4H7.2M17 5.5h2.2a2 2 0 0 1 0 4h-2.4"/><path d="M12 14v3.5M8 21h8M9.5 21l.6-3.5h3.8l.6 3.5"/>'});
const ZONE=[['series','zSer','My Test Series'],['qb','zQb','Question Bank'],['pyq','zPyq','PYQ Analyzer'],['gen','zGen','Test Generator'],['notes','zNote','Notes & PDFs'],['mistakes','zMk','Mistakes'],['saved','zBm','Saved'],['results','zRes','Results']];
function zone(){return `<section class="sec"><div class="sh"><h2>My study zone</h2></div><div class="card qgrid zgrid">
  ${ZONE.map((z,i)=>`<button class="qi zi" data-a="zone" data-k="${z[0]}" style="--zd:${i*35}ms"><span class="zt">${ic(z[1],24)}</span><span class="zl">${z[2]}</span></button>`).join('')}</div></section>`}
function promoRail(id){let L=[];try{L=(typeof PROMO!=='undefined'&&PROMO)||[]}catch(e){}if(!L.length)return '';
  return `<section class="sec"><div class="rail" id="${id}">${L.slice(0,6).map(x=>{const u=/^https?:\/\/|^#\//i.test(x.link||'')?x.link:'',img=x.img&&/^data:image\/|^https:\/\//.test(x.img)?x.img:'';
   const body=img?`<img src="${esc3(bimg(img))}" alt="${esc3(x.title||'Offer')}">`:`<span class="bn-tx"><small class="gold">${esc3(x.label||'Aspiron')}</small><b>${esc3(x.title||'')}</b>${x.text?`<em>${esc3(x.text)}</em>`:''}</span>`;
   return `<a class="pbn${img?'':' hero'}" ${u?`href="${esc3(u)}"${/^https?:/i.test(u)?' target="_blank" rel="noopener noreferrer"':''}`:''}>${body}</a>`}).join('')}</div>
   ${L.length>1?`<div class="dots" id="${id}D" aria-hidden="true">${L.slice(0,6).map((_,i)=>`<i class="${i?'':'on'}"></i>`).join('')}</div>`:''}</section>`}
function trending(){if(!STORE){loadStore();return `<section class="sec"><div class="sh"><h2>Trending test series</h2></div><div class="card sk" style="height:190px"></div></section>`}loadExtras();return trendRail(true)}
VIEW.home=()=>seriesHero()+quickGrid()+cdCard3()+upcoming()+zone()+trending();
AFTER.home=()=>{tick(true);planMine();every(()=>{tick(false);evTick()},1000);autoRail('#trRail','#trDots')};
function autoRail(rs,ds){const c=$(rs);if(!c||!c.children.length)return;const dots=[...root.querySelectorAll(ds+' i')];let i=0,touched=false;const st=()=>c.children[0].getBoundingClientRect().width+12;
  c.addEventListener('scroll',()=>{const k=Math.round(c.scrollLeft/st());if(k!==i){i=k;dots.forEach((d,j)=>d.classList.toggle('on',j===k))}},{passive:true});
  ['pointerdown','touchstart','wheel','focusin'].forEach(ev=>c.addEventListener(ev,()=>{touched=true},{passive:true}));
  if(!RM)every(()=>{if(touched||document.hidden)return;c.scrollTo({left:((i+1)%c.children.length)*st(),behavior:'smooth'})},5000)}
A.switchSeries=()=>openSheet(`<h2 id="sheetT">Switch test series</h2><p class="sub">Home, upcoming tests and the weekly schedule follow the series you pick.</p><div>${mine().map(s=>{const k=seriesStats(s);return `<button class="opt${s.id===(curSeries()||{}).id?' on':''}" data-a="pickSeries" data-id="${esc3(s.id)}"><div><b>${esc3(s.title)}</b><small>${s.is_free?'Free':'Premium'}, ${k.done} of ${k.n} tests attempted</small></div><span class="ck">${ic('check')}</span></button>`}).join('')}</div><button class="btn lg ghost" style="margin-top:12px" data-a="toStore">${ic('tests',16)}Get more test series</button>`);
A.pickSeries=el=>{lsSet('cbt_v3_series',el.dataset.id);closeLayer();const b=$('#serBox');if(b){b.style.transition='opacity .2s';b.style.opacity=0}setTimeout(()=>{softRender();toast3('Switched to '+(curSeries()||{}).title)},200)};
A.zone=el=>{const k=el.dataset.k;if(k==='study'){go('lib');return}openF(k)};
A.test=el=>{const t=tOf(el.dataset.id);if(!t)return;if(t.locked){lockedSheet(t);return}oldRun(()=>openTest(t.id))};
/* a locked test: what it is part of, and the way to unlock it (the series page with its price and Buy) */
function lockedSheet(t){const s=sOf(t.series_id)||{},x=itemOfSeries(t.series_id),n=testsOf(t.series_id).length;
  openSheet(`<div class="lk3"><span class="lk3i">${ic('lock',26)}</span><h2 id="sheetT">This test is locked</h2>
   <p class="sub">“${esc3(t.title)}” is part of <b>${esc3(s.title||'a premium series')}</b>${n?`, ${n} test${n>1?'s':''} with All-India rank`:''}.</p>
   ${x?`<div class="lk3p">${priceH(x)}</div>`:''}<p class="hint">Every test, result and rank opens right after your payment is approved.</p></div>
   <div class="sheet-ft">${x?`<button class="btn ghost" data-a="xp" data-id="${esc3(x.id)}">See the series</button>${enrolFree(x)?`<button class="btn gold" data-a="enrol" data-id="${esc3(x.id)}">Enrol free</button>`:`<a class="btn gold" href="${buyHref(x)}">${x.price?'Unlock now':'Get it free'}</a>`}`:'<button class="btn" data-a="close">Close</button>'}</div>`)}

/* ---------- weekly schedule of the series chosen on Home: tests by the day they open; any week of any month ---------- */
const monOf=t=>{const d=new Date(t);d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d.getTime()};
const MON=()=>monOf(nowMs());
const TI=()=>(new Date(nowMs()).getDay()+6)%7;
const addDays=(t,n)=>{const d=new Date(t);d.setDate(d.getDate()+n);return d.getTime()};
let wkMon=0,wkSel=0;
const wkTests=()=>{const cs=curSeries();return cs?testsOf(cs.id).filter(t=>t.opens_at):[]};
/* v78: what was added to the series and when (files, announcements, answer-key PDFs), from cbt_series_feed */
const FEED3={};
function feedOf(sid){if(FEED3[sid]===undefined){FEED3[sid]=null;rpc('cbt_series_feed',{p_series:sid}).then(r=>{FEED3[sid]=r&&r.ok?(r.items||[]).filter(x=>x&&+x.at>0):[];if(top()&&top().key==='week')redraw()}).catch(()=>{FEED3[sid]=[]})}return FEED3[sid]||[]}
function dayFeed(a){const cs=curSeries();if(!cs)return [];const b=addDays(a,1);return feedOf(cs.id).filter(x=>x.at>=a&&x.at<b).sort((x,y)=>x.at-y.at)}
const FDL={file:'New file',post:'Announcement',pdf:'Answer key PDF'};
function feedRow(x,sid){const lk=!!x.locked,ico=x.k==='post'?'mega':x.k==='file'&&x.kind==='schedule'?'cal':'file',
  act=x.k==='file'?(lk?'data-a="resLocked"':`data-a="fileOpen" data-id="${esc3(x.id)}" data-t="${esc3(x.title)}" data-kind="${esc3(x.kind||'')}" data-link="${x.link?1:0}"`):`data-a="openSD" data-id="${esc3(sid)}" data-t="${x.k==='post'?'a':'r'}"`;
  return `<button class="it test${lk?' dim':''}" ${act} style="width:100%;text-align:left"><time>${fT(x.at)}</time><div><b>${esc3(x.title||FDL[x.k])}</b><small><em>${FDL[x.k]||'Update'}</em>${x.k==='file'?`, ${({schedule:'Schedule',syllabus:'Syllabus',notes:'Notes'})[x.kind]||'File'}`:''}${lk?', buy to open':''}</small></div>${ic(lk?'lock':'right',16)}</button>`}
function dayItems(a){const b=addDays(a,1);return wkTests().filter(t=>t.opens_at>=a&&t.opens_at<b).sort((x,y)=>x.opens_at-y.opens_at)}
const weekItems=i=>dayItems(addDays(MON(),i));
const mKey=t=>{const d=new Date(t);return d.getFullYear()*12+d.getMonth()};
function weekView(){const cs=curSeries();return {t:'Weekly schedule',s:cs?cs.title:'',key:'week',right:()=>`<button class="ib" data-a="wkMonth" aria-label="Choose a month">${ic('cal',19)}</button>`,
  html:()=>{const d=addDays(wkMon,wkSel),it=dayItems(d),fe=dayFeed(d),today=day0(nowMs());
  return `<div class="wkbar"><button class="mbtn" data-a="wkMonth" aria-label="Choose a month">${fD(d,{month:'long',year:'numeric'})}${ic('down',18)}</button>
    <span><button class="ib sm" data-a="wkStep" data-v="-1" aria-label="Previous week">${ic('back',18)}</button><button class="ib sm" data-a="wkStep" data-v="1" aria-label="Next week">${ic('right',18)}</button></span></div>
  <div class="card wk" role="tablist">${[0,1,2,3,4,5,6].map(i=>{const dd=addDays(wkMon,i);return `<button class="wd${i===wkSel?' on':''}${dd===today?' today':''}" role="tab" aria-selected="${i===wkSel}" data-a="wkDay" data-i="${i}"><small>${fD(dd,{weekday:'narrow'})}</small><b>${new Date(dd).getDate()}</b><i style="${dayItems(dd).length||dayFeed(dd).length?'':'opacity:0'}"></i></button>`}).join('')}</div>
  <div class="sh"><h2>${d===today?'Today':fD(d,{weekday:'long',day:'numeric',month:'long'})}</h2><span class="aside">${it.length} ${it.length===1?'test':'tests'}${fe.length?`, ${fe.length} new`:''}</span></div>
  ${it.length?`<div class="card rows">${it.map(t=>`<button class="it test" data-a="openSD" data-id="${esc3(t.series_id)}" style="width:100%;text-align:left"><time>${fT(t.opens_at)}</time><div><b>${esc3(t.title)}</b><small><em>Test</em>, ${dur(t.duration||0)}, ${t.questions||0} questions</small></div>${ic('right',16)}</button>`).join('')}</div>`
   :''}${fe.length?`<p class="gh">Added this day</p><div class="card rows">${fe.map(x=>feedRow(x,cs.id)).join('')}</div>`:''}${it.length||fe.length?'':`<div class="card empty"><span class="ti">${ic('cal',22)}</span><b>Nothing on this day</b><p>Pick another day or month to see what is coming in ${esc3(cs?cs.title:'your test series')}.</p></div>`}`}}}
function wkGo(t){wkMon=monOf(t);wkSel=Math.round((day0(t)-wkMon)/DAY);if(wkSel<0||wkSel>6)wkSel=0}
A.week=()=>{if(!curSeries())return;delete FEED3[curSeries().id];wkGo(nowMs());push(weekView())};
A.wkDay=el=>{wkSel=+el.dataset.i;redraw()};
A.wkStep=el=>{wkMon=addDays(wkMon,7*+el.dataset.v);wkSel=monOf(nowMs())===wkMon?TI():0;redraw()};
A.wkMonth=()=>{const T=wkTests(),now=mKey(nowMs()),ks=T.map(t=>mKey(t.opens_at)),lo=Math.min(now-2,...ks),hi=Math.max(now+6,...ks),cur=mKey(addDays(wkMon,wkSel)),L=[];
  for(let k=lo;k<=hi;k++)L.push(k);
  openSheet(`<h2 id="sheetT">Choose a month</h2><p class="sub">${esc3((curSeries()||{}).title||'')}</p><div class="mgrid">${L.map(k=>{const y=Math.floor(k/12),m=k%12,n=ks.filter(x=>x===k).length;
   return `<button class="${k===cur?'on':''}${k===now?' now':''}" data-a="wkPick" data-k="${k}"><b>${fD(new Date(y,m,1),{month:'short'})}</b><small>${y}</small><em>${n?n+(n===1?' test':' tests'):'No tests'}</em></button>`}).join('')}</div>`)};
A.wkPick=el=>{const k=+el.dataset.k,y=Math.floor(k/12),m=k%12,first=new Date(y,m,1).getTime(),next=new Date(y,m+1,1).getTime();closeLayer();
  if(k===mKey(nowMs()))wkGo(nowMs());else{const t=wkTests().filter(x=>x.opens_at>=first&&x.opens_at<next).sort((a,b)=>a.opens_at-b.opens_at)[0];wkGo(t?t.opens_at:first)}redraw()};
A.oldTracker=()=>openTracker();

/* ---------- notifications (the classic notices) ---------- */
function syncBell(){const b=$('#bell');if(!b)return;const u=unread();b.innerHTML=ic('bell',20)+`<span class="dot${u?'':' off'}">${u?(u>9?'9+':u):''}</span>`;b.setAttribute('aria-label',u?`Notifications, ${u} unread`:'Notifications')}
const grpOf=t=>{const k=Math.round((day0(nowMs())-day0(t))/DAY);return k<=0?'Today':k===1?'Yesterday':'Earlier'};
let NF='all';
const ntKind=n=>n.img?['img','Picture','file']:n.link?['link',n.label||'Link','mega']:['msg','Notice','bell'];
function notifView(){return {t:'Notifications',get s(){return unread()?`${unread()} unread`:'All caught up'},key:'notif',right:()=>`<button class="ib" data-a="readAll" aria-label="Mark all as read">${ic('checks',19)}</button>`,
  html:()=>{if(NOTES===null)return '<div class="card sk" style="height:96px"></div><div class="card sk" style="height:96px"></div><div class="card sk" style="height:96px"></div>';
  const s=seenAt(),All=(NOTES||[]).slice().sort((a,b)=>(b.at||0)-(a.at||0)),un=All.filter(n=>n.at>s).length,L=NF==='un'?All.filter(n=>n.at>s):All,G=[...new Set(L.map(n=>grpOf(n.at)))];
  if(!All.length)return `<div class="nte"><span class="nte-i">${ic('bell',30)}</span><b>You’re all caught up</b><p>Test alerts, results and notices from Aspiron will show up here.</p></div>`;
  return `<div class="ntt"><div class="seg"><button class="${NF==='all'?'on':''}" data-a="ntF" data-v="all">All<small>${All.length}</small></button><button class="${NF==='un'?'on':''}" data-a="ntF" data-v="un">Unread<small>${un}</small></button></div>${un?`<button class="lnk" data-a="readAll">${ic('checks',16)}Mark all read</button>`:''}</div>
   ${L.length?G.map(g=>`<section class="nts"><p class="gh">${g}</p>${L.filter(n=>grpOf(n.at)===g).map((n,i)=>{const k=ntKind(n),u=n.at>s;
     return `<button class="nt3 k-${k[0]}${u?' un':''}" data-a="openNote" data-id="${esc3(n.id)}" style="--d:${Math.min(i,8)*35}ms"><span class="nt3-i">${ic(k[2],19)}</span><span class="nt3-b"><span class="nt3-h"><b>${esc3(n.title||'Announcement')}</b>${u?'<i class="nt3-dot" aria-label="Unread"></i>':''}</span><p>${esc3((n.text||'').replace(/\s+/g,' ').slice(0,160))}</p><span class="nt3-m"><time>${n.at?dayWord(n.at):''}</time>${k[0]!=='msg'?`<em>${esc3(k[1])}</em>`:''}</span></span>${ic('right',16)}</button>`}).join('')}</section>`).join('')
    :`<div class="nte sm"><span class="nte-i">${ic('checks',26)}</span><b>No unread notices</b><p>You have read everything.</p></div>`}`}}}
A.ntF=el=>{NF=el.dataset.v;qbKeep()};
let bellBusy=false;
A.bell=()=>{if(bellBusy||(top()&&top().key==='notif'))return;bellBusy=true;closeLayer();const b=$('#bell');b.classList.remove('ringing');void b.offsetWidth;b.classList.add('ringing');setTimeout(()=>b.classList.remove('ringing'),700);
  setTimeout(()=>{push(notifView());bellBusy=false;loadNotes().then(()=>{if(top()&&top().key==='notif'){redraw();$('#scrS').textContent=unread()?`${unread()} unread`:'All caught up'}})},RM?0:180)};
function markSeen(at){try{LS.set('cbt_ann_seen',Math.max(seenAt(),at))}catch(e){lsSet('cbt_ann_seen',Math.max(seenAt(),at))}try{bellUpdate()}catch(e){}syncBell()}
A.readAll=()=>{if(!unread()){toast3('Nothing unread');return}markSeen(Math.max(...NOTES.map(n=>n.at||0)));redraw();$('#scrS').textContent='All caught up';toast3('All marked as read')};
A.openNote=el=>{const n=(NOTES||[]).find(x=>String(x.id)===el.dataset.id);if(!n)return;markSeen(n.at||0);redraw();$('#scrS').textContent=unread()?`${unread()} unread`:'All caught up';
  const u=/^https?:\/\//i.test(n.link||'')?n.link:'';
  openSheet(`<h2 id="sheetT">${esc3(n.title||'Announcement')}</h2><p class="sub">${n.at?dS(n.at):''}</p><p style="font-size:15px;line-height:1.65;white-space:pre-wrap">${typeof linkify==='function'?linkify(n.text||''):esc3(n.text||'')}</p>
   ${n.img?'<div class="nimg3" id="nImg"><div class="sk" style="height:180px;border-radius:16px"></div></div>':''}
   ${u?`<a class="btn gold blk" style="margin-top:16px" href="${esc3(u)}" target="_blank" rel="noopener noreferrer">${esc3(n.label||'Open link')}</a>`:''}`);
  if(n.img)noteImg(n.id).then(im=>{const b=sheet.querySelector('#nImg');if(!b)return;if(im){const i=document.createElement('img');i.src=im;i.alt='Picture with this notice';i.loading='lazy';b.innerHTML='';b.appendChild(i)}else b.innerHTML='<p class="hint">The picture could not be loaded.</p>'})};
/* the notice picture, from the classic cache (ANNIMG) or cbt_notice_img */
async function noteImg(id){try{if(typeof ANNIMG!=='undefined'&&ANNIMG[id])return ANNIMG[id]}catch(e){}let r=null;try{r=await rpc('cbt_notice_img',{p_id:id})}catch(e){}const im=r&&r.ok&&imgOk(r.image)?r.image:null;try{if(im&&typeof ANNIMG!=='undefined')ANNIMG[id]=im}catch(e){}return im}

/* ================= TESTS: store + my test series, the store's own data (photos, descriptions, reviews) ================= */
const TQ={q:'',f:{e:[],c:[],s:[]},mf:'paid',cat:'all',sf:'all',xt:'d',rf:'all',tile:'',tf:'all',ts:'all',plan:null,all:false};
let XD=null,SRV={},SCHD={},LANGS=new Set(),SMAP={},extrasBusy=null;
/* v133: the five Home lists are kept on this phone for 10 minutes (light text only: the review photos are not in them, they come from
   the picture cache); the student's own map is kept per mobile; an admin store change clears it (cx/core.js) */
const EXK='v3_extras',EXTTL=6e5;
function loadExtras(){if(extrasBusy||XD)return extrasBusy;const q=(fn,auth)=>rpc(fn,{},!auth).catch(()=>null);
  const mob=String(AUTH&&AUTH.mobile||'');let c=null;try{c=JSON.parse(localStorage.getItem(EXK)||'null')}catch(e){}
  const fresh=c&&c.m===mob&&Date.now()-c.t<EXTTL&&c.d&&c.d.length===5;
  const got=fresh?Promise.resolve(c.d):Promise.all([q('cbt_store_explore'),window.cbtLite?cbtLite.reviews(rpc).catch(()=>null):q('cbt_store_reviews'),q('cbt_store_schedules'),q('cbt_store_langs'),q('cbt_store_map',true)]);
  extrasBusy=got.then(async d=>{
   const [x,r,s,l,m]=d;
   if(fresh&&window.cbtLite&&r&&r.lite)await Promise.all((r.items||[]).map(it=>cbtLite.fill(rpc,'review',it&&it.list,'photo','photo_v')));
   if(!fresh&&d.every(v=>v&&v.ok)){try{localStorage.setItem(EXK,JSON.stringify({t:Date.now(),m:mob,d:d.map((v,k)=>k===1?stripPh(v):v)}))}catch(e){}}
   XD={};(x&&x.ok?x.items||[]:[]).forEach(i=>XD[i.id]=i);SRV={};(r&&r.ok?r.items||[]:[]).forEach(i=>SRV[i.id]=i);SCHD={};(s&&s.ok?s.items||[]:[]).forEach(i=>SCHD[i.id]=i);
   LANGS=new Set((l&&l.ok?l.items||[]:[]).map(String));SMAP=(m&&m.ok&&m.map)||{};
   if(S.tab==='test')drawT();if(scrOpen()&&top().store)redraw()}).finally(()=>{extrasBusy=null});return extrasBusy}
// the copy kept on the phone has no picture text: a photo that came as data: text is left out (its photo_v brings it back from the picture cache)
const stripPh=r=>{if(!r||!r.lite)return r;return Object.assign({},r,{items:(r.items||[]).map(it=>Object.assign({},it,{list:(it.list||[]).map(e=>/^data:/.test(e.photo||'')?Object.assign({},e,{photo:''}):e)}))})};
const okImg=u=>/^(data:image\/|https:\/\/)/.test(u||'');
const offPct=x=>x.mrp&&x.mrp>x.price?Math.round((1-x.price/x.mrp)*100):0;
const seriesOfItem=id=>Object.keys(SMAP).find(k=>SMAP[k]===id);
const itemOfSeries=sid=>(STORE||[]).find(x=>x.id===SMAP[sid]);
const owned=x=>{const sid=seriesOfItem(x.id);return sid&&mine().some(s=>s.id===sid)?sid:null};
// v77: a series this student has not bought, opened in explore mode (Description, Schedule, first test, Reviews to read)
const preview=x=>{const sid=seriesOfItem(x.id);return sid&&(C().series||[]).some(s=>s.id===sid)?sid:null};
/* "bought" = a paid series that is unlocked for this student, ended or not (the app has no renew path). A free series
   (price 0, everyone is in it) stays in the store. STORE itself is not changed: explore, the locked sheet and Home read it as before. */
const bought=x=>{const sid=seriesOfItem(x.id),s=sid&&(C().series||[]).find(v=>v.id===sid);return !!(s&&s.unlocked&&!s.is_free)};
const myCat=()=>{const p=stuProf();return {e:PF3.exam.includes(p.exam)?p.exam:'',c:PF3.cls.includes(p.cls)?p.cls:''}};
const catOk=()=>{const m=myCat();return !!(m.e&&m.c)};
const catTxt=()=>{const m=myCat();return [m.e&&(typeof goalName==='function'?goalName(m.e):m.e),m.c].filter(Boolean).join(' · ')};
/* a series is for this student when its exam / class tags (Admin → Tests page; none = everyone) include theirs */
const forMe=x=>{if(TQ.all)return true;const m=myCat(),g=tagsOf(x),has=(L,v)=>!v||!L.length||L.some(t=>String(t).toLowerCase()===v.toLowerCase());return has(g.e,m.e)&&has(g.c,m.c)};
const shop=()=>(STORE||[]).filter(x=>!bought(x)&&forMe(x));
const cats=()=>[...new Set(shop().map(x=>String(x.section||'').trim()).filter(Boolean))];
const rvOf=x=>SRV[x.id]&&SRV[x.id].count?SRV[x.id]:null;
const starRow=r=>`<span class="stars" aria-label="${(+r.avg).toFixed(1)} out of 5">${ic('star',13).replace('class="i"','class="i fill"')}<b>${(+r.avg).toFixed(1)}</b> <span class="mut">(${fmtN(r.count)})</span></span>`;
const BLOBS=new Map();
function bimg(u){if(typeof u!=='string'||u.length<30000||u.slice(0,11)!=='data:image/')return u;let b=BLOBS.get(u);if(b)return b;
  try{const i=u.indexOf(','),h=u.slice(5,i);if(i<0||!/;base64$/i.test(h))return u;const bin=atob(u.slice(i+1)),a=new Uint8Array(bin.length);for(let k=0;k<bin.length;k++)a[k]=bin.charCodeAt(k);
    b=URL.createObjectURL(new Blob([a],{type:h.split(';')[0]}));BLOBS.set(u,b);return b}catch(e){return u}}
function coverOf(x,label){return okImg(x&&x.image)?`<img src="${esc3(bimg(x.image))}" alt="${esc3(x.title)}" loading="lazy">`:`<span class="cvph"><small>${esc3(label||courseOf(x||{})||'Aspiron')}</small><b>${esc3((x&&x.title)||'')}</b></span>`}
const priceH=x=>x.price?`<span class="price"><b>₹${fmtN(x.price)}</b>${offPct(x)?`<s>₹${fmtN(x.mrp)}</s><span class="badge off">${offPct(x)}% off</span>`:''}</span>`:`<span class="price"><span class="free">Free</span>${x.mrp?`<s>₹${fmtN(x.mrp)}</s>`:''}</span>`;
const buyHref=x=>'store.html#b='+encodeURIComponent(x.id);
function actH(x){const sid=owned(x),soon=x.buy_on===false;
  if(sid)return `<button class="btn sm" data-a="openSD" data-id="${esc3(sid)}">${ic('play',14)}Open</button>`;
  if(soon&&!x.prebook)return `<a class="btn sm" href="${storeUrl(x)}">${ic('bell',15)}Notify me</a>`;
  if(!soon&&enrolFree(x))return `<button class="btn sm gold" data-a="enrol" data-id="${esc3(x.id)}">Enrol free</button>`;
  return `<a class="btn sm gold" href="${buyHref(x)}">${soon?'Pre-book':x.price?'Buy now':'Get it free'}</a>`}
/* v132: a store item with price 0 is a free enrolment: one tap gives this student that series (no checkout, no UTR).
   The server checks the sign-in, that the item is for the student's exam and that the series is not already free for everybody. */
const enrolFree=x=>!!x&&+x.price===0&&x.buy_on!==false&&x.kind!=='book';
let ENRB=false;
const ENRMSG={signin:'Please sign in again to enrol.',busy:'Too many tries. Please wait a few minutes and try again.',item:'This series is not available right now.'};
A.enrol=async el=>{const id=el.dataset.id,x=(STORE||[]).find(i=>i.id===id);if(!x||ENRB||!AUTH)return;ENRB=true;const t=el.innerHTML;el.disabled=true;el.textContent='Enrolling...';
  const r=await rpc('cbt_store_enrol_free',{p_item:id,p_mobile:AUTH.mobile,p_auth:AUTH.code,p_device:DEV},true);
  ENRB=false;
  if(!r||!r.ok){el.disabled=false;el.innerHTML=t;
    toast3(r&&r.error==='not_for_you'?`This series is for ${String(r.course||courseOf(x)||'other').trim()} students.`:r&&ENRMSG[r.error]?ENRMSG[r.error]:r&&r.status===404?'Free enrolment is not switched on yet. Please try again later.':'Could not enrol. Please try again.');return}
  await loadCat(true);const sid=r.series||seriesOfItem(id);closeLayer();
  toast3(r.already?'You are already enrolled in '+x.title:'You are enrolled in '+x.title);
  if(sid&&sOf(sid)){TQ.xt='r';TQ.tf='all';TQ.ts='all';TQ.plan=null;
    try{if(STK.length&&top()&&top().store){STK[STK.length-1]=ownedPage(sid);redraw()}else A.openSD({dataset:{id:sid,t:'r'}})}catch(e){A.openSD({dataset:{id:sid,t:'r'}})}}
  else softRender()};

/* ---------- the Tests page look (Admin → Tests page): poster, and the filter Exam / Class / Subject ---------- */
const LOOK0={poster:'',link:'',exams:['NEET','JEE','CBSE','CUET'],classes:['Class 9','Class 10','Class 11','Class 12','Dropper'],subjects:['Physics','Chemistry','Biology','Maths'],tags:{}};
let LOOK=null,lookBusy=null;
function loadLook(){if(LOOK||lookBusy)return lookBusy;lookBusy=(window.cbtLite?cbtLite.look(rpc):rpc('cbt_store_look',{},true)).then(r=>{LOOK=r&&r.ok?Object.assign({},LOOK0,r,{tags:r.tags||{}}):LOOK0}).catch(()=>{LOOK=LOOK0})
  .finally(()=>{lookBusy=null;if(S.tab==='test'&&!scrOpen())reposter()});return lookBusy}
/* the poster came after the page was drawn: swap just that section. A full redraw re-decoded the poster and every cover
   and moved the page under the finger of a student who had already started to scroll. */
function reposter(){const ps=$('#pst');if(!ps){scrOpen()||softRender();return}const t=document.createElement('div');t.innerHTML=poster();const np=t.querySelector('#pst');if(!np){scrOpen()||softRender();return}
  ps.replaceWith(np);loadPC();pstSync(true);const pi=$('#pst img');pi&&!pi.complete&&pi.addEventListener('load',()=>pstSync(true),{once:true})}
const LK=()=>LOOK||LOOK0;
/* which exams / classes / subjects a store series is for; not set in the admin yet = guessed from its course and name.
   An empty list means "all of them". */
function tagsOf(x){const t=LK().tags[x.id];if(t)return {e:t.e||[],c:t.c||[],s:t.s||[]};const n=String(x.title||'').toLowerCase();
  return {e:courseOf(x)?[courseOf(x)]:[],c:[],s:LK().subjects.filter(v=>{const w=v.toLowerCase().replace(/s$/,'');return w.length>2&&n.includes(w)})}}
const tfCount=()=>TQ.f.e.length+TQ.f.c.length+TQ.f.s.length;
function spass(x){const w=TQ.q.toLowerCase().split(/\s+/).filter(Boolean),h=[x.title,x.subtitle,x.section,courseOf(x),(x.features||[]).join(' '),(XD&&XD[x.id]||{}).description].join(' ').toLowerCase();if(!w.every(v=>h.includes(v)))return false;
  const g=tagsOf(x);return ['e','c','s'].every(k=>!TQ.f[k].length||!g[k].length||g[k].some(v=>TQ.f[k].includes(v)))}
const sorted=L=>L;
const mpass=s=>{const w=TQ.q.toLowerCase().split(/\s+/).filter(Boolean),h=[s.title,s.description,testsOf(s.id).map(t=>t.title).join(' ')].join(' ').toLowerCase();return w.every(v=>h.includes(v))};

/* ---------- the student's category on the Tests page: "For NEET · Class 12", Change, See all ---------- */
A.catAll=()=>{TQ.all=true;drawT()};A.catMine=()=>{TQ.all=false;drawT()};
/* ONE place to choose the exam goal (v121), the same on every path: Tests filter, Settings, menu, Profile.
   Step 1 "Select your goal" (NEET, IIT-JEE, CBSE Boards, CUET) → step 2 "Select your class" (only the classes that make
   sense for that exam). Tapping a class saves it at once, no Save button. Saved in the profile as exam + cls, as always. */
const GOALS=[
 {k:'NEET',t:'NEET',s:'Medical entrance',i:'steth',cls:['Class 11','Class 12','Dropper']},
 {k:'JEE',t:'IIT-JEE',s:'Engineering entrance',i:'atom',cls:['Class 11','Class 12','Dropper']},
 {k:'CBSE',t:'CBSE Boards',s:'Class 9 to 12 board exams',i:'book',cls:['Class 9','Class 10','Class 11','Class 12']},
 {k:'CUET',t:'CUET',s:'University entrance',i:'target',cls:['Class 12','Dropper']}];
const goalOf=k=>GOALS.find(g=>g.k===k);
const goalName=k=>(goalOf(k)||{}).t||k;
let GOD=null;
function goalSheet(dir){const d=GOD,cur=myCat();let h,n=0;const st=()=>`style="--i:${n++}"`;
  if(d.st===1){const row=g=>`<button type="button" class="gl-row${cur.e===g.k?' on':''}" data-a="goalPick" data-v="${g.k}" ${st()}><span class="ti g">${ic(g.i,20)}</span><span class="gl-t"><b>${g.t}</b><small>${g.s}</small></span>${ic('right',18)}</button>`;
   h=`<h2 id="sheetT">Select your goal</h2><p class="sub">The app shows the test series and tips for this. Change it any time.</p>
    ${catOk()?`<p class="gl-h">Your goal now</p><div class="gl-cur" ${st()}>${ic('check',18)}<b>${esc3(goalName(cur.e))} · ${esc3(cur.c)}</b></div>`:''}
    <p class="gl-h">Popular exams</p><div class="gl-pop">${GOALS.slice(0,2).map(g=>`<button type="button" class="gl-t2${cur.e===g.k?' on':''}" data-a="goalPick" data-v="${g.k}" ${st()}><span class="ti g">${ic(g.i,22)}</span><b>${g.t}</b></button>`).join('')}</div>
    <p class="gl-h">More exams</p><div class="gl-list">${GOALS.slice(2).map(row).join('')}</div>`}
  else{const g=goalOf(d.exam);
   h=`<div class="gl-top"><button type="button" class="gl-bk" data-a="goalBack" aria-label="Back">${ic('back',20)}</button><h2 id="sheetT">Select your class</h2></div><p class="gl-h">${esc3(g.t)}</p>
    <div class="gl-list">${g.cls.map(c=>`<button type="button" class="gl-row${cur.e===g.k&&cur.c===c?' on':''}" data-a="goalCls" data-v="${c}" ${st()}><span class="ti g">${ic(g.i,20)}</span><span class="gl-t"><b>${c}</b></span>${ic('right',18)}</button>`).join('')}</div>`}
  h=`<div class="gl-body ${dir||''}">${h}</div>`;
  if(layer===sheet){sheet.innerHTML='<div class="grab"></div>'+h;sheet.scrollTop=0}else openSheet(h)}
A.catEdit=()=>{GOD={st:1,exam:''};if(layer&&layer!==sheet)closeLayer();if(layer===sheet){closeLayer();setTimeout(goalSheet,RM?0:180)}else goalSheet()};
A.goalPick=el=>{if(!goalOf(el.dataset.v))return;GOD={st:2,exam:el.dataset.v};hap(6);goalSheet(RM?'':'fwd')};
A.goalBack=()=>{GOD={st:1,exam:''};goalSheet(RM?'':'bwd')};
A.goalCls=el=>{const g=GOD&&goalOf(GOD.exam),c=el.dataset.v;if(!g||!g.cls.includes(c)||GOD.busy)return;GOD.busy=1;hap(8);
  sheet.querySelectorAll('.gl-row').forEach(r=>r.classList.toggle('on',r===el));el.classList.add('pick');setTimeout(()=>goalSave(g,c),RM?0:280)};
function goalSave(g,c){
  const t=scrOpen()&&top();if(t&&t.key==='prof'&&PFD)pfForm();
  try{pfSave(Object.assign({},stuProf(),{cls:c,exam:g.k}));if(typeof pfHdr==='function')pfHdr()}catch(e){toast3('Could not save. Please try again.');GOD.busy=0;return}
  if(PFD){PFD.cls=c;PFD.exam=g.k}
  TQ.all=false;closeLayer();toast3('Now showing '+catTxt());setTimeout(()=>{if(S.tab==='test')drawT();if(t&&t.key==='prof'&&PFD)redraw();softRender()},300)};

/* ---------- top: the poster from Admin → Tests page, edge to edge, with the search on it and the two big buttons on its bottom ---------- */
function tabs2(){const c=myCount(),n=shop().filter(x=>x.buy_on!==false).length;
  return `<div class="tt2">
   <button class="${TQ.tile==='store'?'on':''}" data-a="toList"><span class="ti">${ic('store',22)}</span><b>Test Series Store</b><small>${STORE&&known()?(n||!STORE.some(x=>x.buy_on!==false)?n+' series':'All bought'):'Loading'}</small></button>
   <button class="${TQ.tile==='my'?'on':''}" data-a="mySeries"><span class="ti">${ic('layers',22)}</span><b>My Test Series</b><small>${c.all?c.all+' enrolled':'None yet'}</small></button></div>`}
function posterImg(){const p=LK().poster||'';return /^data:image\/(jpeg|png|webp);base64,/.test(p)?p:''}
function poster(){const L=LK(),img=posterImg(),u=/^(https:\/\/|#\/|store\.html#)[^\s"'<>\\]*$/.test(L.link||'')?L.link:'';
  const art=img?`<img src="${esc3(bimg(img))}" alt="">`:`<span class="pst-ph"><small>ASPIRON EDUCATION</small><b>Test series</b><em>NEET and JEE, exam-style tests with All India rank</em></span>`;
  return `<div class="pst-stick" id="pstStick">
   <div class="pst-top"><div class="search"><label class="sbox">${ic('search',19)}<input id="tq" type="search" autocomplete="off" placeholder="Search test series, test name or exam" value="${esc3(TQ.q)}" aria-label="Search test series, test name or exam"><button class="clr" data-a="tqClear" aria-label="Clear search"${TQ.q?'':' hidden'}>${ic('x',17)}</button></label>
   <button class="fb${tfCount()?' on':''}" data-a="tFilter" aria-label="Filter${tfCount()?`, ${tfCount()} on`:''}">${ic('filter',20)}${tfCount()?`<b>${tfCount()}</b>`:''}</button></div></div>
   <div class="pst-tabs" id="pstTabs"><div class="pst-bd" id="pstBd"></div>${tabs2()}</div></div>
   <section class="pst${img?'':' noimg'}" id="pst">${u?`<a class="pst-art" href="${esc3(u)}"${/^https:/.test(u)?' target="_blank" rel="noopener noreferrer"':''} aria-label="Offer">${art}</a>`:`<div class="pst-art">${art}</div>`}</section>`}

/* the poster's own colours, read from the picture on the phone: the top edge tints the header, a deep shade colours the
   offer boxes and the chosen button. Any poster the admin puts up gets matching colours by itself. */
let PCOL=null,pcKey='';
const lum=c=>(.2126*c[0]+.7152*c[1]+.0722*c[2])/255;
const rgb=(c,a)=>`rgba(${c.map(Math.round).join(',')},${a==null?1:a})`;
function readPC(src){return new Promise(res=>{const im=document.createElement('img');im.onload=()=>{try{const W=24,H=30,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');x.drawImage(im,0,0,W,H);const d=x.getImageData(0,0,W,H).data;
   const avg=(y0,y1,f)=>{let r=0,g=0,b=0,n=0;for(let y=y0;y<y1;y++)for(let i=0;i<W;i++){const k=(y*W+i)*4,p=[d[k],d[k+1],d[k+2]];if(f&&!f(p))continue;r+=p[0];g+=p[1];b+=p[2];n++}return n?[r/n,g/n,b/n]:null};
   const sat=p=>{const mx=Math.max(...p),mn=Math.min(...p);return mx?(mx-mn)/mx:0};
   const top=avg(0,3),viv=avg(0,H,p=>sat(p)>.35&&lum(p)>.12&&lum(p)<.8)||avg(0,H),k=Math.min(1,.3/Math.max(.05,lum(viv))),deep=viv.map(v=>v*k);
   res({top,deep})}catch(e){res(null)}};im.onerror=()=>res(null);im.src=src})}
function hexRGB(h){h=String(h||'').trim();const m=/^#?([0-9a-f]{6})$/i.exec(h);return m?[0,2,4].map(i=>parseInt(m[1].substr(i,2),16)):[43,45,50]}
function setPC(pc){PCOL=pc;if(!host)return;if(!pc){['--pcTop','--pcDeep','--pcLogo','--pcLogoE'].forEach(v=>host.style.removeProperty(v));return}
  const light=lum(pc.top)<.55;host.style.setProperty('--pcTop',rgb(pc.top,.78));host.style.setProperty('--pcDeep',rgb(pc.deep));
  host.style.setProperty('--pcLogo',light?'#ffffff':'#1d1e22');host.style.setProperty('--pcLogoE',light?'rgba(255,255,255,.72)':'#55575d');host.dataset.pcMeta=rgb(pc.top)}
function loadPC(){const img=posterImg(),key=img?img.length+img.slice(-40):'none';if(key===pcKey)return;pcKey=key;
  if(!img){const t=hexRGB(getComputedStyle(host).getPropertyValue('--hero1'));setPC({top:t,deep:t});lastQ=-1;pstSync();return}
  readPC(img).then(pc=>{if(pcKey!==key)return;setPC(pc);lastQ=-1;pstSync()})}
/* scrolling the Tests page: the search bar stays at the top, the two big buttons ride up with the poster, stop under
   the search bar and shrink to slim buttons; the poster drifts up and fades, and the header's colour goes from the
   poster's colour back to normal. Only colours, positions and the buttons' height change (the header keeps its size). */
const parseCol=v=>{v=String(v||'').trim();let m=/^#?([0-9a-f]{6})$/i.exec(v);if(m)return [0,2,4].map(i=>parseInt(m[1].substr(i,2),16)).concat(1);
  m=/rgba?\(([^)]+)\)/.exec(v);if(!m)return [245,245,243,1];const n=m[1].split(',').map(x=>parseFloat(x));return [n[0],n[1],n[2],n.length>3?n[3]:1]};
const mixC=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const TABH=116;
let pstRaf=0,lastQ=-1,lastMeta='';
/* sizes are measured once (on draw, resize, picture load), never during the scroll, so every frame only moves things */
const PM={ok:0};
function pstMeasure(){const h=$('#hdr'),ps=$('#pst');if(!h||!ps)return;PM.hh=h.offsetHeight;PM.y0=ps.offsetHeight-PM.hh-96;PM.y1=68;PM.span=Math.max(1,PM.y0-PM.y1);
  PM.bdH=Math.max(220,PM.y0+TABH+14);PM.tabs=$('#pstTabs');PM.bd=$('#pstBd');PM.slim=PM.op=PM.tf=undefined;PM.bg=parseCol(getComputedStyle(host).getPropertyValue('--bg')).slice(0,3);host.style.setProperty('--hh',PM.hh+'px');
  const bd=$('#pstBd');if(bd)bd.style.height=PM.bdH+'px';PM.ok=1;lastQ=-1}
function setMeta(c){const m=document.querySelector('meta[name="theme-color"]');if(m&&c!==lastMeta){m.setAttribute('content',c);lastMeta=c}}
function pstSync(re){if(!root)return;const h=$('#hdr');if(!h||!main)return;const st=$('#pstStick'),ps=$('#pst'),tint=$('#hdrTint'),old=document.body.classList.contains('v3old');
  const on=!!(S.tab==='test'&&!scrOpen()&&st&&ps&&!old);main.classList.toggle('pc',!!(on&&PCOL));
  h.classList.toggle('tp',on);
  if(!on){h.classList.remove('tpfull');if(tint)tint.style.opacity=0;h.classList.remove('onpst');PM.ok=0;lastQ=-1;if(!old&&host)setMeta(getComputedStyle(host).getPropertyValue('--bg').trim()||'#f5f5f3');return}
  if(re||!PM.ok)pstMeasure();
  const sy=Math.max(0,scrollY),p=Math.min(1,sy/PM.span),q=p*p*(3-2*p);
  if(q===1&&lastQ===1)return;lastQ=q;
  /* every frame only moves and fades things (no size change, so no layout while the finger moves): the buttons go
     slim once, by a short CSS transition, when the poster is half gone; the backdrop rides inside the bar */
  const sp=Math.round(p*50)/50;if(PM.slim!==sp){PM.slim=sp;st.style.setProperty('--p',sp)}
  const ty=Math.max(PM.y1,PM.y0-sy);if(!PM.tabs||!PM.tabs.isConnected){PM.tabs=$('#pstTabs');PM.bd=$('#pstBd')}
  PM.tabs.style.transform=`translate3d(0,${ty.toFixed(1)}px,0)`;if(PM.bd)PM.bd.style.opacity=Math.min(1,q*1.15).toFixed(3);
  const art=ps.firstElementChild;if(art){art.style.transform=`translate3d(0,${(Math.min(sy,PM.span+200)*.45).toFixed(2)}px,0)`;art.style.opacity=(1-.92*q).toFixed(3)}
  /* the header sits on the poster with no band of its own; its normal background fades in as the poster leaves */
  if(tint)tint.style.opacity=q.toFixed(3);const op=!!PCOL&&q<.5,tf=q>.98;if(PM.op!==op){PM.op=op;h.classList.toggle('onpst',op)}if(PM.tf!==tf){PM.tf=tf;h.classList.toggle('tpfull',tf)}
  /* the phone's status bar colour changes in a few steps only: repainting it every frame makes Android stutter */
  if(PCOL){const k=Math.round(q*4)/4,c=mixC(PCOL.top,PM.bg,k).map(Math.round);setMeta(`rgb(${c.join(',')})`)}}
addEventListener('scroll',()=>{if(!root||!main||pstRaf)return;if(S.tab!=='test'&&!PM.ok)return;pstRaf=requestAnimationFrame(()=>{pstRaf=0;pstSync()})},{passive:true});
addEventListener('resize',()=>{if(root&&S.tab==='test')pstSync(true)},{passive:true});

/* ---------- store view ---------- */
function offer3(){const ok=x=>x.buy_on!==false&&x.price,mine=shop().filter(ok).sort((a,b)=>offPct(b)-offPct(a)),ids=new Set(mine.map(x=>x.id));
  // v119: the three offer cards always show: the student's own class/exam first, then the best offers from other categories (the category filter had left only one)
  const more=(STORE||[]).filter(x=>!bought(x)&&ok(x)&&!ids.has(x.id)).sort((a,b)=>offPct(b)-offPct(a)),L=mine.concat(more).slice(0,3);if(L.length<2)return '';
  return `<section class="sec"><div class="off3">${L.map(x=>`<button class="o3" data-a="xp" data-id="${esc3(x.id)}"><span class="o3i">${ic('spark',20)}</span><b>${esc3(x.title)}</b><em>${offPct(x)?`${offPct(x)}% off, now ₹${fmtN(x.price)}`:`Now @ ₹${fmtN(x.price)}`}</em></button>`).join('')}</div></section>`}
function iCard(x){const r=rvOf(x),soon=x.buy_on===false;
  return `<article class="card ic2"><button class="cv" data-a="xp" data-id="${esc3(x.id)}" aria-label="Explore ${esc3(x.title)}">${coverOf(x)}${offPct(x)?`<span class="badge off cvb">${offPct(x)}% off</span>`:''}${soon?'<span class="badge pro cvb">Coming soon</span>':x.badge?`<span class="badge pro cvb">${esc3(x.badge)}</span>`:''}</button>
  <div class="ic2b"><span class="tag">${[courseOf(x),esc3(x.section||'')].filter(Boolean).join(', ')||'Test series'}</span><h3>${esc3(x.title)}</h3>${x.subtitle?`<p class="mut">${esc3(x.subtitle)}</p>`:''}
   <div class="meta">${r?starRow(r):''}${LANGS.has(x.id)?`<span>${ic('book')}Hindi + English</span>`:''}${owned(x)?'<span class="st ok">Enrolled</span>':''}</div>
   <div class="ft">${priceH(x)}<div class="acts"><button class="btn sm ghost" data-a="xp" data-id="${esc3(x.id)}">Explore</button>${actH(x)}</div></div></div></article>`}
function trendRail(home){const L=(home?STORE||[]:shop()).filter(x=>x.buy_on!==false).slice().sort((a,b)=>((rvOf(b)||{count:0}).count-(rvOf(a)||{count:0}).count)||(!!b.badge-!!a.badge)).slice(0,6);if(!L.length||(!home&&L.length<2))return '';
  return `<section class="sec"><div class="sh"><h2>Trending test series</h2>${home?`<button class="lnk" data-a="toStore">View all${ic('right')}</button>`:''}</div><div class="rail">${L.map(x=>`<button class="card trc" data-a="xp" data-id="${esc3(x.id)}"><span class="cv">${coverOf(x)}</span><span class="trb"><b>${esc3(x.title)}</b>${priceH(x)}</span></button>`).join('')}</div></section>`}
/* what is bought comes from the store map (extras): the list waits for it, at most 2.5 s */
let holdT0=0;
const known=()=>XD!==null||(holdT0>0&&Date.now()-holdT0>=2500);
function holding(){if(XD!==null){holdT0=0;return false}if(!holdT0){holdT0=Date.now();setTimeout(()=>{if(S.tab==='test')drawT()},2600)}return Date.now()-holdT0<2500}
function storeView(){
  if(STORE===null||holding()){loadStore();loadExtras();return `<div class="list"><div class="card sk" style="height:120px"></div><div class="card sk" style="height:320px"></div></div>`}
  if(TQ.q.trim()||tfCount()){const L=sorted(shop().filter(spass)),M=TQ.q.trim()?mine().filter(mpass):[];
   return `<section class="sec"><div class="sh"><h2>${L.length+M.length} ${L.length+M.length===1?'result':'results'}</h2><button class="lnk" data-a="tClear">Clear all</button></div>
    ${M.length?`<p class="gh">In your test series</p><div class="card rows">${M.map(s=>`<button class="row" data-a="openSD" data-id="${esc3(s.id)}"><span class="ti k">${ic('layers',19)}</span><span><b>${esc3(s.title)}</b><small>${seriesStats(s).n} tests</small></span>${ic('right',18)}</button>`).join('')}</div>`:''}
    ${L.length?`${M.length?'<p class="gh">In the store</p>':''}<div class="list">${L.map(iCard).join('')}</div>`:M.length?'':`<div class="card empty"><span class="ti">${ic('search',22)}</span><b>No test series match</b><p>Try another word, or remove a filter.</p><button class="btn sm ghost" data-a="tClear">Clear search and filters</button></div>`}</section>`}
  const C2=cats(),SH=shop(),allBought=STORE.some(x=>x.buy_on!==false)&&!SH.some(x=>x.buy_on!==false);if(TQ.cat!=='all'&&!['NEET','JEE',...C2].includes(TQ.cat))TQ.cat='all';
  const all=SH.filter(x=>x.buy_on!==false&&(TQ.cat==='all'||(TQ.cat==='NEET'||TQ.cat==='JEE'?courseOf(x)===TQ.cat:String(x.section||'').trim()===TQ.cat))),soon=SH.filter(x=>x.buy_on===false);
  if(allBought)return promoRail('tbRail')+`<section class="sec" id="allSec"><div class="card empty"><span class="ti">${ic('check',22)}</span><b>You have every test series</b><p>New series will appear here when they are added.</p><button class="btn sm gold" data-a="mySeries">Open My Test Series</button></div></section>`+(soon.length?`<section class="sec"><div class="sh"><h2>Coming soon</h2><span class="aside">${soon.length}</span></div><div class="list">${soon.map(iCard).join('')}</div></section>`:'')+`<a class="btn lg ghost" href="store.html">${ic('right',16)}Open the full store</a>`;
  return offer3()+promoRail('tbRail')+`<section class="sec" id="allSec"><div class="sh"><h2>Test series</h2><span class="aside">${all.length} series</span></div>
   <div class="chips">${['all','NEET','JEE',...C2].map(q=>`<button class="${TQ.cat===q?'on':''}" aria-pressed="${TQ.cat===q}" data-a="cat" data-v="${esc3(q)}">${q==='all'?'All':esc3(q)}</button>`).join('')}</div>
   ${all.length?`<div class="list">${all.map(iCard).join('')}</div>`:`<div class="card empty"><span class="ti">${ic('layers',22)}</span><b>Nothing in this group yet</b><p>Pick another group above.</p></div>`}</section>`+
   trendRail()+(soon.length?`<section class="sec"><div class="sh"><h2>Coming soon</h2><span class="aside">${soon.length}</span></div><div class="list">${soon.map(iCard).join('')}</div></section>`:'')+
   `<a class="btn lg ghost" href="store.html">${ic('right',16)}Open the full store</a>`}

VIEW.test=()=>poster()+`<div id="tBody" class="stack" style="gap:var(--gap)">${storeView()}</div>`;
function drawT(){const b=$('#tBody');if(!b)return;b.innerHTML=storeView();entr(b);const n=tfCount(),fb=$('[data-a="tFilter"]');if(fb){fb.className='fb'+(n?' on':'');fb.innerHTML=ic('filter',20)+(n?`<b>${n}</b>`:'')}const x=$('[data-a="tqClear"]');x&&(x.hidden=!TQ.q);const t=$('.tt2');t&&(t.outerHTML=tabs2());autoRail('#tbRail','#tbRailD');reveal(b);lastQ=-1;pstSync()}
AFTER.test=()=>{loadMeta();const q=$('#tq');q.addEventListener('input',()=>{TQ.q=q.value;drawT()});autoRail('#tbRail','#tbRailD');loadExtras();loadLook();loadPC();pstSync(true);const pi=$('#pst img');pi&&!pi.complete&&pi.addEventListener('load',()=>pstSync(true),{once:true});
  /* at most one try a minute: with no banners (or no network) the redraw below used to start the next load at once,
     an endless loop of requests and redraws that made the Tests page stutter */
  try{if(typeof promoLoad==='function'&&!(typeof PROMO!=='undefined'&&PROMO&&PROMO.length)&&Date.now()-promoAt>6e4){promoAt=Date.now();promoLoad().then(()=>{if(S.tab==='test'&&!scrOpen()&&typeof PROMO!=='undefined'&&PROMO&&PROMO.length)drawT()})}}catch(e){}};
let promoAt=0;
A.toList=()=>{TQ.tile='store';$$('.tt2 button').forEach(b=>b.classList.toggle('on',b.dataset.a==='toList'));const a=$('#allSec');a&&a.scrollIntoView({behavior:RM?'auto':'smooth',block:'start'})};
A.tqClear=()=>{TQ.q='';$('#tq').value='';drawT();$('#tq').focus()};
A.tClear=()=>{TQ.q='';TQ.f={e:[],c:[],s:[]};const q=$('#tq');if(q)q.value='';drawT()};
A.cat=el=>{TQ.cat=el.dataset.v;drawT()};
A.mf=el=>{TQ.mf=el.dataset.v;redraw()};
A.tFilter=()=>{loadLook();const G=[['s','Subject',LK().subjects]].filter(g=>g[2].length);
  /* v121: your exam goal sits at the top, one tap opens the goal picker; below it only Subject (exam and class are the goal) */
  const mine=()=>`<button type="button" class="gl-cur gl-btn" data-a="catEdit"><span class="ti g">${ic('target',18)}</span><span class="gl-t"><small>${catOk()&&STORE!==null&&TQ.all?'Showing every test series':'Your exam goal'}</small><b>${catOk()?esc3(goalName(myCat().e)+' · '+myCat().c):'Choose your exam goal'}</b></span><span class="gl-ch">Change${ic('right',16)}</span></button>
   ${catOk()&&STORE!==null?`<button class="lnk cat-all" data-ca>${TQ.all?'Show only my class and exam':'Show every test series'}</button>`:''}`;
  const draw=()=>{sheet.innerHTML=`<div class="grab"></div><h2 id="sheetT">Filter</h2><p class="sub">Your exam goal and subject.</p>${mine()}
   ${G.map(([k,l,o])=>`<div class="fg"><h3>${l}</h3><div class="chips wrap">${o.map(v=>`<button class="${TQ.f[k].includes(v)?'on':''}" aria-pressed="${TQ.f[k].includes(v)}" data-fk="${k}" data-fv="${esc3(v)}">${esc3(v)}</button>`).join('')}</div></div>`).join('')}
   <div class="sheet-ft"><button class="btn ghost" data-fc>Clear</button><button class="btn" data-fa>Show ${(STORE||[]).filter(spass).length} test series</button></div>`};
  openSheet('');draw();sheet.onclick=e=>{const c=e.target.closest('[data-fk]');if(c){const a=TQ.f[c.dataset.fk],v=c.dataset.fv,i=a.indexOf(v);i>-1?a.splice(i,1):a.push(v);const y=sheet.scrollTop;draw();sheet.scrollTop=y;drawT();return}
   if(e.target.closest('[data-ca]')){TQ.all=!TQ.all;draw();drawT();return}
   if(e.target.closest('[data-fc]')){TQ.f={e:[],c:[],s:[]};draw();drawT();return}if(e.target.closest('[data-fa]')){closeLayer();A.toList()}}};

/* ---------- one test series page: photo, Description | Resources | Reviews, buy bar ---------- */
const SF=[['all','All'],['open','Available'],['up','Upcoming'],['att','Attempted'],['done','Completed'],['closed','Closed'],['lock','Locked']];
const grp=st=>({prog:'open',live:'open',new:'open',wait:'up',held:'att',done:'done',closed:'closed',lock:'lock'}[st]||'open');
/* test alerts (classic app12.js, cbt_alert_set): a phone notification the moment an upcoming test goes live */
const alOn3=id=>{try{return typeof alOn==='function'&&alOn(id)}catch(e){return false}};
const alBtn3=id=>typeof alOn==='function'?`<button class="btn sm${alOn3(id)?'':' ghost'} albt" data-a="alT" data-id="${esc3(id)}" aria-pressed="${alOn3(id)}">${ic('bell',15)}${alOn3(id)?'Alert on':'Notify me'}</button>`:'';
let alBusy3=0;
A.alT=async el=>{const id=el.dataset.id,t=tOf(id);if(!t||alBusy3||typeof alOn!=='function')return;const on=alOn(id);
  if(!on){if(!t.opens_at||t.opens_at<=srvNow()){toast3('This test is already live. Open it now.');return}
    try{if(!npSup()||npInApp()){npHelp('app');return}let pm=window.Notification.permission;if(pm==='default'){try{pm=await window.Notification.requestPermission()}catch(e){pm=window.Notification.permission}}
      if(pm!=='granted'){npHelp('blocked');return}if(!npOn())npEnable();else await pushSync(true)}catch(e){toast3('Could not turn on notifications');return}}
  alBusy3=1;let r=null;try{r=await rpc('cbt_alert_set',{p_test:id,p_on:!on})}catch(e){}alBusy3=0;
  if(!r||!r.ok){toast3(r&&r.error==='already_live'?'This test is already live. Open it now.':r&&r.status===404?'Test alerts are not set up yet.':'Could not save. Please try again.');return}
  const m=alGet();if(on)delete m[id];else m[id]=t.opens_at;LS.set(alKey(),m);hap(8);toast3(on?'Alert off':`Done! We will notify you when “${t.title}” goes live`);
  if(scrOpen())redraw();else softRender()};
function tActs(t){const st=stOf(t),r=resOf(t.id)[0],id=esc3(t.id);let p;try{p=typeof pendOf==='function'&&pendOf(t.id)}catch(e){}
  if(st==='lock')return `<button class="btn sm gold" data-a="test" data-id="${id}">${ic('lock',14)}Unlock</button>`;
  if(st==='wait')return `<button class="btn sm ghost" disabled>${ic('clock',15)}Opens ${fD(t.opens_at,{day:'numeric',month:'short'})}, ${fT(t.opens_at)}</button>${alBtn3(t.id)}`;
  if(st==='held')return `<button class="btn sm ghost" disabled>${ic('lock',14)}Result after ${p&&p.result_at?fD(p.result_at,{day:'numeric',month:'short'})+', '+fT(p.result_at):'the test closes'}</button>`;
  if(st==='closed')return r&&!p?`<button class="btn sm ghost" data-a="review" data-r="${esc3(r.id)}">View result</button>`:`<button class="btn sm ghost" disabled>${ic('lock',14)}Closed</button>`;
  pdf3Ask();
  const pdf=PDF3&&PDF3[t.id]?`<button class="btn sm ghost" data-a="pdfOpen" data-id="${id}">${ic('file',14)}Answer key PDF</button>`:'';
  const start=pdf+`<button class="btn sm${st==='done'?' ghost':' gold'}" data-a="test" data-id="${id}">${ic('play',14)}${st==='prog'?'Resume test':st==='done'?'Re-attempt':'Start test'}</button>`;
  return (r&&!p?`<button class="btn sm" data-a="review" data-r="${esc3(r.id)}">Result and solutions</button>`:'')+start}
function tRow(t){const st=stOf(t),r=resOf(t.id)[0],fo=t.folder_id&&(C().folders||[]).find(f=>f.id===t.folder_id);
  return `<article class="card tr${['closed','lock'].includes(st)?' dim':''}"><div class="tr-h"><b>${esc3(t.title)}</b>${stBadge(t)}</div>
  <div class="meta">${t.opens_at?`<span>${ic('cal')}${fD(t.opens_at,{weekday:'short',day:'numeric',month:'short'})}</span><span>${ic('clock')}${fT(t.opens_at)}</span>`:''}<span>${dur(t.duration||0)}</span><span>${t.questions||0} questions</span>${fo?`<span>${ic('layers')}${esc3(fo.title)}</span>`:''}</div>
  ${r&&t.best!=null&&t.best_max?`<p class="tnote">Best score <b>${t.best} / ${t.best_max}</b>${t.attempts>1?`, ${t.attempts} attempts`:''}</p>`:st==='prog'?'<p class="tnote">You started this test. Your answers are saved.</p>':''}
  <div class="acts">${tActs(t)}</div></article>`}
/* the Reviews tab of a store item opened in the app: the same design A as the series page (rvList, v167) */
function rvBlock(x){return rvList(x,'')}
function descBlock(x,s){const d=String((x&&XD&&XD[x.id]||{}).description||s&&s.description||'').trim(),F=(x&&x.features)||[];
  return `${x&&x.subtitle?`<p style="font-size:15px">${esc3(x.subtitle)}</p>`:''}
  ${x&&LANGS.has(x.id)?`<div class="card p" style="display:flex;gap:12px;align-items:center"><span class="ti g">${ic('book',19)}</span><span><b style="font-size:14.5px">Available in English and हिंदी</b><br><small class="mut">Choose your medium when you buy. Every test comes in that language.</small></span></div>`:''}
  ${x&&!s?`<div class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Try before you buy</h2></div>${demoBlock(x)}</div>`:''}
  ${d?`<div class="card p stack" style="gap:8px"><b style="font-size:15px">About this test series</b><p class="mut" style="white-space:pre-wrap;font-size:14.5px;line-height:1.65">${esc3(d)}</p></div>`:''}
  ${F.length?`<div class="card p stack" style="gap:10px"><b style="font-size:15px">What you get</b><div class="feat" style="margin:0">${F.map(f=>`<span>${ic('check')}${esc3(f)}</span>`).join('')}</div></div>`:''}
  ${!d&&!F.length&&!(x&&x.subtitle)?`<div class="card empty"><span class="ti">${ic('info',22)}</span><b>No description yet</b><p>Details about this series will appear here.</p></div>`:''}`}
/* the free schedule and the two demo tests of a series on the store: anyone can open them before buying */
function demoBlock(x){const f=SCHD[x.id],D=((XD||{})[x.id]||{}).demos||[];
  const row=(ico,lab,t,ok)=>`<div class="row"><span class="ti${ok?' g':''}">${ic(ok?ico:'clock',19)}</span><span><b>${t}</b><small>${lab}</small></span>${ok?`<a class="btn sm ghost" href="${storeUrl(x).replace('#p=','#x=')}">Open</a>`:'<span class="badge n">Soon</span>'}</div>`;
  return `<div class="card rows">${row('cal','Schedule',f?esc3(f.name||'Test schedule'):'Schedule coming soon',!!f)}${[1,2].map(n=>{const d=D.find(z=>z.slot===n)||{};return row('file',`Demo test ${n}`,esc3(d.title||`Demo test ${n}`),d.size>0)}).join('')}</div>`}
function resBlock(x,sid){
  if(sid){const L=testsOf(sid),k=seriesStats(sOf(sid)),cnt=g=>L.filter(t=>grp(stOf(t))===g).length,shown=TQ.sf==='all'?L:L.filter(t=>grp(stOf(t))===TQ.sf),up=L.filter(t=>stOf(t)==='wait').sort((a,b)=>a.opens_at-b.opens_at).slice(0,4);
   return `<div class="nums"><div><b>${k.n}</b><small>Total</small></div><div><b>${k.done}</b><small>Attempted</small></div><div><b>${cnt('up')}</b><small>Upcoming</small></div></div>
   ${up.length?`<div class="stack" style="gap:10px"><p class="gh">Upcoming schedule</p><div class="card rows">${up.map(t=>`<div class="it test"><time>${fD(t.opens_at,{day:'numeric',month:'short'})}<br>${fT(t.opens_at)}</time><div><b>${esc3(t.title)}</b><small><em>Test</em>, ${dur(t.duration||0)}</small></div><span></span></div>`).join('')}</div></div>`:''}
   <div class="chips" role="tablist">${SF.filter(f=>f[0]==='all'||cnt(f[0])).map(f=>`<button class="${TQ.sf===f[0]?'on':''}" data-a="sf" data-v="${f[0]}">${f[1]}<small>${f[0]==='all'?L.length:cnt(f[0])}</small></button>`).join('')}</div>
   <div class="list">${shown.length?shown.map(tRow).join(''):`<div class="card empty"><span class="ti">${ic('tests',22)}</span><b>No tests here</b><p>Pick another group above.</p></div>`}</div>
   <button class="btn lg ghost" data-a="oldSeries" data-id="${esc3(sid)}">${ic('file',16)}Folders, notes and PDFs</button>`}
  return `${demoBlock(x)}
   <p class="hint">The full tests, results and solutions open after you get this series.</p>`}
function seriesPage(o){const x=o.item,sid=o.sid,s=sid&&sOf(sid);return {t:(x||s||{}).title||'Test series',s:sid?(s&&s.is_free?'Free series':'Your test series'):'Explore',store:1,
  html:()=>`<div class="xcv x3d">${coverOf(x||{title:s&&s.title},sid?'Your test series':'')}</div>
   <div class="stack" style="gap:8px"><span class="tag">${x?[courseOf(x),esc3(x.section||'')].filter(Boolean).join(', ')||'Test series':s&&s.is_free?'Free series':'Premium series'}</span><h2 style="font-size:22px;font-weight:600;letter-spacing:-.02em;line-height:1.25">${esc3((x||s).title)}</h2>
    <div class="meta">${x&&rvOf(x)?starRow(rvOf(x)):''}${sid?`<span class="st ok">Enrolled</span>`:''}${x&&x.buy_on===false?'<span class="st gold">Coming soon</span>':''}</div></div>
   <div class="seg" role="tablist">${[['d','Description'],['r',sid?'Tests & resources':'Resources'],['v','Reviews']].map(t=>`<button role="tab" aria-selected="${TQ.xt===t[0]}" class="${TQ.xt===t[0]?'on':''}" data-a="xt" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>
   <div class="stack" style="gap:14px;animation:rise .35s var(--out)">${TQ.xt==='d'?descBlock(x,s):TQ.xt==='r'?resBlock(x,sid):rvBlock(x)}</div>
   ${x&&!sid?`<div class="buybar"><span>${priceH(x)}</span>${actH(x)}</div>`:''}`}}
A.xp=el=>{const x=(STORE||[]).find(i=>i.id===el.dataset.id);if(!x)return;loadExtras();loadMeta();loadExt();const sid=owned(x)||preview(x);TQ.xt='d';TQ.sf='all';TQ.tf='all';TQ.ts='all';TQ.plan=null;closeLayer();push(sid?ownedPage(sid):seriesPage({item:x,sid:null}))};
A.openSD=el=>{const sid=el.dataset.id;if(!sOf(sid))return;loadExtras();loadMeta();loadExt();if(STORE===null)loadStore();TQ.xt=el.dataset.t||'r';TQ.tf='all';TQ.ts='all';TQ.plan=null;closeLayer();push(ownedPage(sid))};
A.xt=el=>{const o=UT.findIndex(t=>t[0]===TQ.xt),n=UT.findIndex(t=>t[0]===el.dataset.v),from=SPPL&&$('.spc-pl')?Object.assign({},SPPL):null;if(o!==n){arm(n<o?'l':'r');SPA=Date.now();hap(4)}TQ.xt=el.dataset.v;
  const b=$('#scrB'),y=b.scrollTop;redraw();if(SPM&&$('.spc-pl')){b.scrollTop=Math.min(y,Math.ceil(SPM.D));spDraw();if(o!==n&&from)spPill(from)}
  requestAnimationFrame(()=>{try{const t=$('.utabs .on'),w=t&&(t.closest('.spc-tr')||t.closest('.utabs'));if(w&&t){const l=t.offsetLeft-(w.clientWidth-t.offsetWidth)/2;w.scrollTo({left:Math.max(0,l),behavior:RM?'auto':'smooth'})}}catch(e){}})};
A.sf=el=>{TQ.sf=el.dataset.v;redraw()};
A.oldSeries=el=>openSeriesAny(el.dataset.id,'r');   // the series' folders, tests, notes and PDFs in the new design
A.toStore=()=>{closeLayer();unwind(()=>{if(S.tab==='test'){scrollTo({top:0,behavior:RM?'auto':'smooth'});return}go('test')})};

/* ================= MY TEST SERIES + the series page (Description | Resources | Tests | Reviews) =================
   Validity, upgrade plans, test syllabus and the Tests-tab banner come from Admin → Series page (cbt_series_meta, v64).
   Without that SQL the page still works: no dates, no plans, no syllabus. */
let META=null,metaBusy=null;
function loadMeta(){if(META||metaBusy)return metaBusy;metaBusy=rpc('cbt_series_meta',{},true).then(r=>{META=r&&r.ok?r:{series:{},syl:{},promo:'',promo_link:''}}).catch(()=>{META={series:{},syl:{},promo:'',promo_link:''}})
  .finally(()=>{metaBusy=null;if(scrOpen()&&top()&&(top().key==='my'||top().key==='sp'))redraw();if(S.tab==='test'&&!scrOpen()){const t=$('.tt2');t&&(t.outerHTML=tabs2())}});return metaBusy}
/* v104: video, other details, FAQs and study material of a series (Admin → Series page); without the SQL they are simply left out */
let EXT=null,extBusy=null;
function loadExt(){if(EXT||extBusy)return extBusy;extBusy=rpc('cbt_series_extra',{},true).then(r=>{EXT=r&&r.ok?r:{series:{}}}).catch(()=>{EXT={series:{}}})
  .finally(()=>{extBusy=null;if(scrOpen()&&top()&&top().key==='sp')redraw()});return extBusy}
const EX=sid=>((EXT||{}).series||{})[sid]||{};
const MT=sid=>((META||{}).series||{})[sid]||{};
const expired=s=>{const e=MT(s.id).e;return !!(e&&e<nowMs())};
const dLong=t=>fD(t,{day:'numeric',month:'short',year:'numeric'});
function validity(sid){const m=MT(sid);if(!m.s&&!m.e)return '';
  return `<p class="vd">${ic('cal',16)}${m.s?`<span>Starts on <b>${dLong(m.s)}</b></span>`:''}${m.s&&m.e?'<i></i>':''}${m.e?`<span>${m.e<nowMs()?'Ended on':'Ends on'} <b>${dLong(m.e)}</b></span>`:''}</p>`}
const upgradesOf=sid=>(MT(sid).u||[]).map(u=>{const it=(STORE||[]).find(x=>x.id===u.item);return it?{it,label:u.label||it.title}:null}).filter(Boolean);

/* ---------- My Test Series page ---------- */
/* v141: a series that came free with a bought one (s.gift) is listed under Free; it opens like any unlocked series */
const underFree=s=>!!(s.is_free||s.gift);
function myCount(){const L=mine(),live=L.filter(s=>!expired(s));return {paid:live.filter(s=>!underFree(s)).length,free:live.filter(underFree).length,exp:L.length-live.length,all:L.length,live:L.some(s=>seriesStats(s).live)}}
function myCard(s){const k=seriesStats(s),it=itemOfSeries(s.id),up=upgradesOf(s.id).length,ex=expired(s);
  return `<article class="card bc${ex?' dim':''}"><div class="bc-h"><h3>${esc3(s.title)}</h3>${it?`<button class="bc-sh" data-a="shareSeries" data-id="${esc3(s.id)}" aria-label="Share ${esc3(s.title)}">${ic('share',18)}</button>`:''}</div>
   <button class="bc-cv" data-a="openSD" data-id="${esc3(s.id)}" aria-label="Open ${esc3(s.title)}">${coverOf(it||{title:s.title},s.is_free?'Free series':s.gift?'Free gift':'Premium series')}<span class="bc-bd">${it&&LANGS.has(it.id)?'Hindi + English':'English'}</span></button>
   ${validity(s.id)||`<p class="vd">${ic('tests',16)}<span><b>${k.done}</b> of <b>${k.n}</b> tests attempted</span></p>`}
   <div class="bc-ft"><button class="btn ghost" data-a="openSD" data-id="${esc3(s.id)}" data-t="d">${up&&!ex?ic('crown',16)+'Upgrade':'Details'}</button><button class="btn" data-a="openSD" data-id="${esc3(s.id)}">Open Test Series</button></div></article>`}
/* Share button on a My Test Series card: the system share sheet (WhatsApp, Telegram...), or copy the message. Opens the series in the store. */
A.shareSeries=async el=>{const s=sOf(el.dataset.id),it=s&&itemOfSeries(s.id);if(!it)return;
  const url=location.origin+'/store.html#p='+encodeURIComponent(it.id),text=`${it.title} on ${CFG.SITE_NAME||'Aspiron Education'}. See details here:`;
  if(navigator.share){try{await navigator.share({title:it.title,text,url});return}catch(e){if(e&&e.name==='AbortError')return}}
  try{await navigator.clipboard.writeText(text+' '+url);toast3('Link copied')}catch(e){toast3('Could not share. Please try again.')}};
function myView(){const c=myCount(),L=mine().filter(s=>TQ.mf==='exp'?expired(s):!expired(s)&&(TQ.mf==='paid'?!underFree(s):underFree(s)));
  return `<div class="seg" role="tablist">${[['paid','Paid',c.paid],['free','Free',c.free],['exp','Expired',c.exp]].map(t=>`<button role="tab" aria-selected="${t[0]===TQ.mf}" class="${t[0]===TQ.mf?'on':''}" data-a="mf" data-v="${t[0]}">${t[1]}<small>${t[2]}</small></button>`).join('')}</div>
  <div class="list">${L.length?L.map(myCard).join(''):`<div class="card empty"><span class="ti">${ic('layers',22)}</span><b>${TQ.mf==='exp'?'No expired test series':TQ.mf==='paid'?'No paid test series yet':'No free test series yet'}</b><p>${TQ.mf==='exp'?'Series whose time has ended show up here.':'Get one from the store and it shows up here.'}</p>${TQ.mf==='exp'?'':'<button class="btn sm" data-a="toStore">Open the store</button>'}</div>`}</div>`}
function myPage(){return {t:'My Test Series',s:`${mine().length} enrolled`,key:'my',html:myView}}
A.mySeries=()=>{TQ.tile='my';$$('.tt2 button').forEach(b=>b.classList.toggle('on',b.dataset.a==='mySeries'));const c=myCount();TQ.mf=c.paid||!c.free?'paid':'free';closeLayer();if(STORE===null)loadStore();loadExtras();loadMeta();loadExt();if(top()&&top().key==='my')return;push(myPage())};

/* ---------- the series page of a series the student has ---------- */
const UT=[['d','Description'],['r','Resources'],['t','Tests'],['p','Premium'],['v','Reviews']];
/* v158: file-divider tabs. One light tab (the pill) slides to the open one; it is the same colour as the page under it. */
function utabs(){return `<div class="utabs spc-tb" role="tablist"><div class="spc-tr"><i class="spc-pl" aria-hidden="true"></i>${UT.map(t=>`<button role="tab" aria-selected="${TQ.xt===t[0]}" class="${TQ.xt===t[0]?'on':''}${t[0]==='p'?' ult':''}" data-a="xt" data-v="${t[0]}">${t[0]==='p'?ic('crown',15):''}${t[1]}</button>`).join('')}</div></div>`}
/* Description: photo, validity, plans (current + upgrades), what the series includes, about */
const featIc=f=>/schedul|planner|calendar/i.test(f)?'cal':/pdf|note|material|sheet|syllabus/i.test(f)?'file':/rank|leaderboard|all.?india|topper/i.test(f)?'trophy':/solution|analysis|report|progress|insight/i.test(f)?'chart':/doubt/i.test(f)?'doubt':/video/i.test(f)?'play':/test|mock|paper|exam|pyq/i.test(f)?'tests':'';
const featRow=f=>{const i=featIc(f);return `<div class="row"><span class="ti g">${i?ic(i,17):ic('star',17).replace('class="i"','class="i fill"')}</span><span><b style="font-weight:500">${esc3(f)}</b></span></div>`};
/* YouTube links get their own picture; any other https link is a plain video card */
const ytId=u=>{const m=/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/.exec(String(u||''));return m?m[1]:''};
const numL=i=>String(i+1).padStart(2,'0');
/* Compare plan: what the student has and what each upgrade adds, side by side */
A.spCmp=el=>{const sid=el.dataset.id,s=sOf(sid);if(!s)return;const it=itemOfSeries(sid),m=MT(sid),ups=upgradesOf(sid),F=(m.f&&m.f.length?m.f:(it&&it.features)||[]);
  const cols=[{t:'Your plan',L:F}].concat(ups.map(u=>({t:u.label,L:u.it.features||[]}))),key=x=>String(x).trim().toLowerCase(),rows=[],seen=new Set();
  cols.forEach(c=>c.L.forEach(x=>{if(!seen.has(key(x))){seen.add(key(x));rows.push(x)}}));
  openSheet(`<h2 id="sheetT">Compare plans</h2><div class="card pl-tab" style="--n:${cols.length};margin-top:10px"><div class="pl-row pl-hd"><span class="pl-l">What you get</span>${cols.map(c=>`<span class="pl-c">${esc3(c.t)}</span>`).join('')}</div>
   ${rows.length?rows.map(r=>`<div class="pl-row"><span class="pl-l">${esc3(r)}</span>${cols.map(c=>plCell(c.L.some(x=>key(x)===key(r))?'yes':'no')).join('')}</div>`).join(''):'<p class="hint" style="padding:14px">Plan details are coming soon.</p>'}</div>`)};
/* v160: the Description tab. Every section comes from Admin → Series page (v64 meta + v104/v129 extras); the admin picks
   their order and hides any of them. A section with nothing in it is not shown. */
const DSEC=['val','tiles','how','get','plans','inside','books','about','faq'];
const arrOf=x=>Array.isArray(x)?x:[];
const vSec=t=>{const p=String(t||'').split(':').map(Number);return p.some(isNaN)?0:p.reduce((a,b)=>a*60+b,0)};
function spDesc(sid){const s=sOf(sid),it=itemOfSeries(sid),m=MT(sid),ups=expired(s)?[]:upgradesOf(sid),F=(m.f&&m.f.length?m.f:(it&&it.features)||[]),d=String((it&&XD&&XD[it.id]||{}).description||s.description||'').trim(),X=EX(sid),P=X.p&&typeof X.p==='object'?X.p:{};
   if(TQ.plan==null||TQ.plan>ups.length)TQ.plan=0;const sel=TQ.plan?ups[TQ.plan-1]:null;
   pdf3Ask();const k=seriesStats(s),G=resGroups(sid),med=it&&LANGS.has(it.id)?'हि + En':'English',H=t=>`<div class="sh" style="margin:0"><h2>${t}</h2></div>`;
   const vid=X.v&&/^https:\/\//.test(X.v)?X.v:'',yt=ytId(vid),det=arrOf(X.d),mat=arrOf(X.m).filter(x=>okImg(x.img)),faq=arrOf(X.q),steps=arrOf(P.st).filter(x=>x&&x.t),tOff=new Set(arrOf(P.tl)),off=new Set(arrOf(P.off));
   const ord=arrOf(P.ord).filter(x=>DSEC.includes(x));DSEC.forEach(x=>{if(!ord.includes(x))ord.push(x)});
   const B={
    val:()=>{const now=nowMs(),e=m.e,st=m.s,left=e?Math.max(0,Math.ceil((e-now)/864e5)):0,fr=e?(st&&e>st?Math.max(0,Math.min(1,(e-now)/(e-st))):left?1:0):1;
     return `<div class="card dz-val"><span class="dz-ring" style="--p:${Math.round(fr*100)}">${e?`<b>${fmtN(left)}</b><small>${left===1?'DAY':'DAYS'}</small>`:ic('check',22)}</span>
      <div><b>${e?(e<now?'Ended on ':'Valid till ')+dLong(e):'Open now'}</b><p>${st?(st>now?'Starts on ':'Started on ')+dLong(st):e?'':'No end date'}</p></div><span class="dz-md">${med}</span></div>`},
    tiles:()=>{const up=testsOf(sid).filter(t=>tState(t)==='up'&&t.opens_at).sort((a,b)=>a.opens_at-b.opens_at)[0],sg=G.find(g=>/schedul/.test(g.k)),yg=G.find(g=>/syllab/.test(g.k)),nk=pdfT(sid).length;
     const tl=(a,i,kk,b,sm,x)=>`<button class="dz-tl" ${a}><span class="dz-ti">${ic(i,16)}</span><span class="dz-k">${kk}</span>${b}<small>${sm}</small>${x||''}</button>`,T=[];
     if(!tOff.has('tests'))T.push(tl('data-a="xt" data-v="t"','tests','Tests',`<b class="dz-big">${k.n}</b>`,`${k.done} done`,`<i class="dz-pg"><em style="width:${k.n?Math.round(k.done*100/k.n):0}%"></em></i>`));
     if(!tOff.has('schedule')&&(sg||up))T.push(tl(sg?`data-a="resOpen" data-id="${esc3(sid)}" data-k="${esc3(sg.k)}"`:'data-a="xt" data-v="t"','cal','Schedule',`<b>${up?'Next: '+fD(up.opens_at,{weekday:'short',day:'numeric'}):'Full schedule'}</b>`,up?fT(up.opens_at):sg.lk?'Buy to open':nFiles(sg.n)));
     if(!tOff.has('syllabus')&&yg)T.push(tl(`data-a="resOpen" data-id="${esc3(sid)}" data-k="${esc3(yg.k)}"`,'file','Syllabus',`<b>${yg.n===1?'Full PDF':nFiles(yg.n)}</b>`,yg.lk?'Buy to open':'Tap to open'));
     if(!tOff.has('keys')&&nk)T.push(tl('data-a="xt" data-v="r"','dl','Answer keys',`<b>${nk} PDF${nk===1?'':'s'}</b>`,'Download any time'));
     const v=vid?`<button class="dz-vd" data-a="spVid" data-id="${esc3(sid)}" aria-label="Play the video">${yt?`<img src="https://img.youtube.com/vi/${yt}/hqdefault.jpg" alt="" loading="lazy">`:''}<span class="dz-k">Watch first</span><span class="dz-pl">${ic('play',22)}</span><b>${esc3(P.vt||'How this series works')}</b>${P.vl?`<small>${esc3(P.vl)}</small>`:''}</button>`:'';
     return v||T.length?`<div class="dz-bn${v?'':' nv'}${v&&T.length<2?' t'+T.length:''}">${v}${T.join('')}</div>`:''},
    how:()=>steps.length?`<div class="stack" style="gap:12px">${H('How it works')}<div class="dz-fl">${steps.map((x,i)=>`<div class="dz-st"><span class="dz-n">${featIc(x.t+' '+(x.l||''))?ic(featIc(x.t+' '+(x.l||'')),18):numL(i)}</span><div>${x.w?`<em>${esc3(x.w)}</em>`:''}<b>${esc3(x.t)}</b>${x.l?`<small>${esc3(x.l)}</small>`:''}</div></div>`).join('')}</div></div>`:'',
    get:()=>F.length?`<div class="stack" style="gap:12px">${H('What you get')}<div class="dz-inc">${F.map(f=>`<span><i>${ic('check',13)}</i>${esc3(f)}</span>`).join('')}</div></div>`:'',
    plans:()=>{if(!ups.length)return '';const cols=[{t:'Your plan',L:F}].concat(ups.map(u=>({t:u.label,L:u.it.features||[]}))),key=x=>String(x).trim().toLowerCase(),rows=[],seen=new Set();
     cols.forEach(c=>c.L.forEach(x=>{if(!seen.has(key(x))){seen.add(key(x));rows.push(x)}}));const hl=i=>i===TQ.plan?' class="hl"':'';
     return `<div class="stack" style="gap:12px">${H('Compare plans')}<div class="card dz-cmp"><div class="dz-seg" role="tablist">${cols.map((c,i)=>`<button role="tab" aria-selected="${TQ.plan===i}" class="${TQ.plan===i?'on':''}" data-a="plan" data-i="${i}">${esc3(i?c.t:'Your plan')}</button>`).join('')}</div>
      <div class="dz-tw"><table class="dz-tb"><thead><tr><th>What you get</th>${cols.map((c,i)=>`<th${hl(i)}>${esc3(i?c.t:'Yours')}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r=>`<tr><td>${esc3(r)}</td>${cols.map((c,i)=>`<td${hl(i)}>${c.L.some(x=>key(x)===key(r))?`<span class="y">${ic('check',16)}</span>`:'<span class="n">—</span>'}</td>`).join('')}</tr>`).join('')}
      <tr class="pr"><td>Price</td>${cols.map((c,i)=>`<td${hl(i)}>${i?'₹'+fmtN(ups[i-1].it.price):'<span class="y">Active</span>'}</td>`).join('')}</tr></tbody></table></div></div></div>`},
    inside:()=>det.length?`<div class="stack" style="gap:12px">${H('Inside this series')}<div class="card dz-ls">${det.map((t,i)=>`<div><i>${numL(i)}</i><span>${esc3(t)}</span></div>`).join('')}</div></div>`:'',
    books:()=>mat.length?`<div class="stack" style="gap:10px">${H('Recommended study material')}<div class="matg">${mat.map(x=>{const im=`<img src="${esc3(x.img)}" alt="${esc3(x.t||'Study material')}" loading="lazy">`;return /^https:\/\//.test(x.link||'')?`<a class="mat" href="${esc3(x.link)}" target="_blank" rel="noopener noreferrer">${im}</a>`:`<div class="mat">${im}</div>`}).join('')}</div></div>`:'',
    about:()=>d?`<div class="stack" style="gap:12px">${H('About this series')}<div class="card dz-ab${d.length>240?' clip':''}"><p>${esc3(d)}</p>${d.length>240?`<button class="dz-more" data-a="spMore">Read more ${ic('down',15)}</button>`:''}</div></div>`:'',
    faq:()=>`<div class="stack" style="gap:10px">${faq.length?H('Questions')+faq.map(f=>`<details class="faq"><summary><b>${esc3(f.q)}</b>${ic('down',18)}</summary><p>${esc3(f.a)}</p></details>`).join(''):''}
     ${/^https:\/\//.test(P.ask||'')?`<a class="dz-ask" href="${esc3(P.ask)}" target="_blank" rel="noopener noreferrer">`:'<button class="dz-ask" data-a="spAsk">'}${ic('doubt',18)}<span>Still have a question? Ask us</span>${ic('right',16)}${/^https:\/\//.test(P.ask||'')?'</a>':'</button>'}</div>`};
   return `${ord.filter(x=>!off.has(x)).map(x=>B[x]()).join('')}
   ${sel?`<div class="buybar"><span class="price"><b>₹${fmtN(sel.it.price)}</b>${offPct(sel.it)?`<s>₹${fmtN(sel.it.mrp)}</s><span class="badge off">${offPct(sel.it)}% off</span>`:''}</span><a class="btn gold" href="${buyHref(sel.it)}">Upgrade to ${esc3(sel.label)}</a></div>`:''}`}
/* the orientation video plays inside the app (YouTube, privacy mode); the admin's parts jump to their time */
const spYt=(id,t)=>`https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1&modestbranding=1${t?'&autoplay=1&start='+t:''}`;
A.spVid=el=>{const X=EX(el.dataset.id),P=X.p&&typeof X.p==='object'?X.p:{},v=X.v&&/^https:\/\//.test(X.v)?X.v:'',id=ytId(v);if(!v)return;
  if(!id){window.open(v,'_blank','noopener');return}
  const parts=arrOf(P.vp).filter(x=>x&&x.t);hap(6);
  openSheet(`<h2 id="sheetT">${esc3(P.vt||'How this series works')}</h2>${P.vl?`<p class="sub">${esc3(P.vl)}</p>`:''}<div class="dz-fr"><iframe class="spv-f" src="${spYt(id)}" title="${esc3(P.vt||'Video')}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
   ${parts.length?`<p class="gh" style="margin-top:16px">In this video</p><div class="dz-vp">${parts.map(x=>`<button data-a="spVidAt" data-v="${esc3(id)}" data-s="${vSec(x.at)}"><span>${esc3(x.t)}</span><small>${esc3(x.at)}</small></button>`).join('')}</div>`:''}`)};
A.spVidAt=el=>{const f=sheet.querySelector('iframe.spv-f');if(!f||!/^[\w-]{11}$/.test(el.dataset.v))return;f.src=spYt(el.dataset.v,Math.max(1,+el.dataset.s||0));sheet.querySelectorAll('.dz-vp button').forEach(b=>b.classList.toggle('on',b===el))};
A.spMore=el=>{const c=el.closest('.dz-ab');if(!c)return;const o=c.classList.toggle('clip');el.innerHTML=(o?'Read more ':'Show less ')+ic('down',15)};
A.spAsk=()=>openF('doubts');
A.plan=el=>{TQ.plan=+el.dataset.i;redraw()};
/* Resources: the series' files (schedule, syllabus, notes) grouped, each group opens its own list */
/* Resources: one grid of folders. The admin's file folders (schedule, syllabus, notes) and test folders (answer keys of the
   tests inside) are shown together; a file folder and a test folder with the same name are one folder. */
const RESL={schedule:'Schedule',syllabus:'Syllabus',notes:'Notes and PDFs'};
const pdfT=sid=>sOk(sOf(sid))?testsOf(sid).filter(t=>PDF3&&PDF3[t.id]):[];   // answer-key PDFs: enrolled students only
function resGroups(sid){const G=new Map(),put=(n,o)=>{const k=n.trim().toLowerCase();if(!G.has(k))G.set(k,{k,t:n.trim(),f:[],p:[]});o(G.get(k))};
  for(const f of (sOf(sid).files||[]))put(String(f.folder||'').trim()||RESL[f.kind||'notes']||'Notes and PDFs',g=>g.f.push(f));
  const KT=pdfT(sid),F=(C().folders||[]).filter(f=>f.series_id===sid);
  const own=t=>PDF3[t.id].folder,KT2=KT.filter(t=>!own(t));   // v85: the admin chose a folder for this PDF
  for(const fo of F){const L=KT2.filter(t=>t.folder_id===fo.id);if(L.length)put(String(fo.title||'Tests'),g=>g.p.push(...L))}
  for(const t of KT)if(own(t))put(own(t),g=>g.p.push(t));
  const rest=KT2.filter(t=>!F.some(f=>f.id===t.folder_id));if(rest.length)put(F.length?'Other tests':'Test answer keys',g=>g.p.push(...rest));
  const O=(((META||{}).series||{})[sid]||{}).o,at=Array.isArray(O)?O.map(x=>String(x).trim().toLowerCase()):[],rk=g=>{const i=at.indexOf(g.k);return i<0?1e4:i};
  return [...G.values()].map((g,i)=>[g,i]).sort((a,b)=>rk(a[0])-rk(b[0])||a[1]-b[1]).map(([g])=>g).map(g=>Object.assign(g,{n:g.f.length+g.p.length,lk:!g.p.length&&g.f.length>0&&g.f.every(f=>f.locked)}))}
const rsIc=g=>g.p.length&&!g.f.length?'tests':/schedul/i.test(g.t)?'cal':/syllab/i.test(g.t)?'list':'file';
const nFiles=n=>`${n} ${n===1?'file':'files'}`;
function spRes(sid){pdf3Ask();const G=resGroups(sid),an=!RM&&Date.now()-SPA<1300,rt=spRoute(sid);
  if(!G.length)return rt+`<div class="card empty"><span class="ti">${ic('file',22)}</span><b>No study material yet</b><p>Schedules, syllabus, notes and answer keys for this series will appear here.</p></div>`;
  return `${rt}<div class="spk-w${an?' an':''}"><p class="spc-lb"><span>Folders</span><span>${G.length}</span></p><div class="spk-g">${G.map((g,i)=>spPocket(sid,g,i)).join('')}</div></div>`}
const fSize=f=>f.size?(f.size>1048576?(f.size/1048576).toFixed(1)+' MB':Math.max(1,Math.round(f.size/1024))+' KB'):'';
function resView(sid,k){if(!resGroups(sid).some(x=>x.k===k))return null;
  return {t:(resGroups(sid).find(x=>x.k===k)||{}).t||'Resources',s:sOf(sid).title,key:'res',html:()=>{const g=resGroups(sid).find(x=>x.k===k);
   if(!g)return `<div class="card empty"><b>Nothing here yet</b></div>`;return pfPage(g,(sOf(sid)||{}).title)},
   after:()=>{const b=$('#scrB');if(!b.dataset.pfx){b.dataset.pfx=1;b.addEventListener('scroll',pfxScroll,{passive:true})}pfxBuild();try{document.fonts&&document.fonts.ready.then(()=>{const t=top();if(t&&t.key==='res'&&PFX.m){pfxMeasure();pfxDraw()}})}catch(e){}}}}
/* v157: a folder of PDFs and files. Every paper is a small booklet (its number on a coloured cover) on one dotted track; the
   latest paper sits on top with Open and Download; "Opened" is kept on this phone only (nothing is sent anywhere). */
P.oarr='<path d="M7 17 17 7"/><path d="M8.5 7H17v8.5"/>';
const PFC=['#24463a','#5b6a3a','#2f4e5a','#8a5a3c','#3d3a5c','#6b2f35','#2c5a49','#4a5462'];
const PFA=new Set(['DNA','RNA','ATP','ADP','NADP','NEET','JEE','PYQ','PYQS','NCERT','CBSE','MCQ','MCQS','UV','IR','II','III','IV','VI','VII','VIII','IX','XI','XII','SHM','EMI','AC','DC','LCR','PDF','NMR','SN1','SN2']);
const PFS=new Set(['of','and','in','the','a','an','to','for','on','with','by','at','or','its','their','from','into','vs']);
/* "CELL UNIT OF LIFE" reads as "Cell Unit of Life"; a title the admin wrote in mixed case stays as it is */
function pfCase(s){s=String(s||'').replace(/\s+/g,' ').trim();if(/[a-z]/.test(s)||!/[A-Z]/.test(s))return s;
  return s.toLowerCase().split(' ').map((w,i)=>{const u=w.toUpperCase().replace(/[^A-Z0-9]/g,'');if(PFA.has(u))return w.toUpperCase();if(i>0&&PFS.has(w))return w;return w.replace(/^([^a-z]*)([a-z])/,(m,a,b)=>a+b.toUpperCase())}).join(' ')}
/* "PRO TEST 01 :- CELL UNIT OF LIFE" -> number 01, kicker PRO TEST 01, name Cell Unit of Life */
/* v171: fb = the test's own title. A link the admin named only "ROTATION MOTION" takes its number and kicker (PRO TEST 06)
   from the test title "PRO TEST 06 - Rotation Motion", so every paper of a folder reads the same way. */
/* v188: a big test has no chapter in its name, its link says only which paper it is ("PRO TEST 01 - Question Paper"):
   the test is the name then (Pro Test 01) and the paper is its part. A test with a chapter name stays as it is,
   also when the chapter is called Solutions. */
const PFDOC=/^(the )?(question ?papers?|questions?|(detailed |full )?solutions?|answer ?keys?|answers?|omr( sheet)?)((,| and| &| \+| with)+ ?(question ?papers?|questions?|(detailed )?solutions?|answer ?keys?|answers?))*( pdf)?$/i;
function pfParse(l,fb){const r=pfParse0(l,fb);return r.k&&PFDOC.test(r.name)&&(fb?!pfParse1(fb).k:!/^solutions?$/i.test(r.name))?{n:r.n,k:'',name:pfCase(r.k),part:r.name}:r}
const pfPart=l=>{const r=pfParse1(l);return r.k?r.name:pfCase(l)};
function pfParse0(l,fb){const r=pfParse1(l);if(r.k||!fb)return r;const f=pfParse1(fb);return f.k?{n:f.n,k:f.k,name:r.name||f.name}:r}
function pfParse1(l){l=String(l||'').replace(/\s+/g,' ').trim();const m=/^(.{0,40}?)(\d{1,3})\s*(?:[:\-–—.|)]\s*)+(.{2,})$/.exec(l);
  if(m)return {n:m[2].padStart(2,'0'),k:(m[1]+m[2]).trim().toUpperCase(),name:pfCase(m[3].replace(/^[\s:\-–—.|)]+/,''))};
  const e=/(\d{1,3})(?!.*\d)/.exec(l);return {n:e?e[1].padStart(2,'0'):'',k:'',name:pfCase(l)}}
const pfCol=n=>{const v=parseInt(n,10);return PFC[isFinite(v)?(((v-1)%8)+8)%8:7]};
const PFK='cbt_v3_pdfseen';let PFSEEN=lsGet(PFK,{}),PFNEW='',PFT=0,PFL=0,PFF='all';if(!PFSEEN||typeof PFSEEN!=='object'||Array.isArray(PFSEEN))PFSEEN={};
const pfSeen=id=>!!PFSEEN[id];
function pfMark(id){if(!id||PFSEEN[id])return;PFSEEN[id]=1;PFNEW=id;const K=Object.keys(PFSEEN);if(K.length>800)delete PFSEEN[K[0]];lsSet(PFK,PFSEEN);
  setTimeout(()=>{try{if(top()&&top().key==='res')redraw()}catch(e){}},400)}
/* a sheet's links (View, Download) mark the paper as opened */
const pfWatch=id=>{sheet.onclick=e=>{if(e.target.closest&&e.target.closest('a[href]'))pfMark(id)}};
function pfItems(g){const L=[];
  g.f.forEach(f=>L.push({id:f.id,lab:f.title||f.name,lk:!!f.locked,file:f}));
  g.p.forEach(t=>{const p=PDF3[t.id];L.push({p:1,id:t.id,lab:p.label||t.title,tt:t.title,x:(p.extra||[]).length,ex:p.extra||[],url:p.url})});
  L.forEach((x,i)=>{Object.assign(x,pfParse(x.lab,x.tt));x.pn=!!x.n;if(!x.n)x.n=String(i+1).padStart(2,'0');x.c=pfCol(x.n)});return L}
const pfBk=(x,L)=>`<span class="pf-bk${L?' L':''}${x.lk?' lk':''}" style="--bc:${x.lk?'#7d7f84':x.c}" aria-hidden="true">${L?`<i class="k">${esc3(x.k?x.k.replace(/\s*\d+$/,'')||'PDF':'PDF')}</i><i class="rl"></i><i class="nm">${esc3(x.name)}</i>`:'<i class="rl"></i>'}<i class="no">${x.lk?ic('lock',L?22:14):x.n?esc3(x.n):ic('file',L?22:14)}</i></span>`;
const pfAt=x=>x.lk?'data-a="resLocked"':x.p?`data-a="pdfOpen" data-id="${esc3(x.id)}" data-pn="${esc3(x.n)}"`
  :`data-a="fileOpen" data-id="${esc3(x.id)}" data-t="${esc3(x.lab)}" data-kind="${esc3(x.file.kind||'')}" data-link="${x.file.link?1:0}" data-pn="${esc3(x.n)}"`;
const pfKind=x=>x.part?[x.part].concat((x.ex||[]).map(e=>pfPart(e.label)||'PDF')).join(' + '):x.k||(x.file?(fSize(x.file)||({schedule:'Schedule',syllabus:'Syllabus',notes:'Notes'})[x.file.kind]||'File'):'PDF');
/* v167 · the folder's own header (owner's pick C): the three newest papers fanned out, the newest in the middle with its
   number, the folder name and the series under it, then papers / opened. The top bar shows the name only after it scrolls away. */
function pfHead(L,U,seen,ser,t){const S=L.slice().sort((a,b)=>(parseInt(a.n,10)||0)-(parseInt(b.n,10)||0)),k=S.slice(-3),F=k.length===3?[k[0],k[2],k[1]]:k.length===2?[k[0],k[1]]:k;
  const mid=k.length===3?1:k.length-1,nm=pfCase(t||'');
  return `<div class="pfo"><div class="pfo-fan n${F.length}" aria-hidden="true">${F.map((x,i)=>`<i class="${i===mid?'m':''}" style="--bc:${x.lk?'#7d7f84':x.c};--i:${i}">${i===mid?`<b>${x.lk?ic('lock',22):esc3(x.n)}</b>`:''}</i>`).join('')}</div>
   <div class="pfo-t" role="heading" aria-level="1">${esc3(nm)}</div>${ser?`<p class="pfo-k">${esc3(ser)}</p>`:''}
   <div class="pfo-r"><span class="pfo-p">${L.length} ${L.length===1?'paper':'papers'}</span>${U.length?`<span class="pfo-p"><i></i>${seen} opened</span>`:`<span class="pfo-p">${ic('lock',13)}Buy to open</span>`}</div></div>`}
/* v169 · scrolling up, the big name rides up with the page and stops in the top bar, smaller; the fanned papers shrink
   and sit beside it. A copy of both (.pfo-fx, above the bar) is moved; the page behind keeps scrolling. A name that
   wraps to two lines keeps the plain top-bar title instead. */
const PFX={m:null,raf:0};
const pfxE=p=>p*p*(3-2*p);
function pfxBuild(){$$('#scr .pfo-fx').forEach(e=>e.remove());PFX.m=null;scr.classList.remove('pfxf');
  const h=$('#scrB .pfo'),t=h&&h.querySelector('.pfo-t'),f=h&&h.querySelector('.pfo-fan');if(!t||!f)return;
  const rg=document.createRange();rg.selectNodeContents(t);const rr=rg.getBoundingClientRect(),lh=parseFloat(getComputedStyle(t).lineHeight)||40;
  if(!rr.width||rr.height>lh*1.5)return;   // two lines: no moving copy
  const fx=document.createElement('div');fx.className='pfo-fx'+(h.closest('.pf.an')?' an':'');fx.setAttribute('aria-hidden','true');
  fx.innerHTML=`<div class="pfo-ff">${f.outerHTML}</div><div class="pfo-ft"><span>${esc3(t.textContent)}</span></div>`;
  scr.appendChild(fx);h.classList.add('fxon');scr.classList.add('pfxf');pfxMeasure();pfxDraw()}
function pfxMeasure(){const fx=$('#scr .pfo-fx'),b=$('#scrB'),h=$('#scrB .pfo'),bk=$('#scrBack');if(!fx||!b||!h||!bk){PFX.m=null;return}
  /* layout positions (offsetLeft/Top ignore the entrance animation's transforms and the scroll) */
  const S=scr.getBoundingClientRect(),t=h.querySelector('.pfo-t'),f=h.querySelector('.pfo-fan'),off=e=>{let x=0,y=0;while(e&&e!==scr){x+=e.offsetLeft;y+=e.offsetTop;e=e.offsetParent}return {x,y}};
  const rg=document.createRange();rg.selectNodeContents(t);const tr=rg.getBoundingClientRect(),br=bk.getBoundingClientRect(),to=off(t),fo=off(f);
  const T={x:to.x+(t.offsetWidth-tr.width)/2,cy:to.y+t.offsetHeight/2,w:tr.width,h:tr.height},F={cx:fo.x+f.offsetWidth/2,cy:fo.y+f.offsetHeight/2,w:f.offsetWidth,h:f.offsetHeight};
  const bc=br.top-S.top+br.height/2,fs=.27,fw=F.w*fs*.85,mg=br.left-S.left,ts=.5,tl=S.width/2-T.w*ts/2;   /* name in the middle, papers in the far corner */
  const ft=fx.querySelector('.pfo-ft'),ff=fx.querySelector('.pfo-ff');
  ft.style.cssText=`left:0;top:0;height:${T.h}px;line-height:${T.h}px`;ff.style.cssText=`left:0;top:0;width:${F.w}px;height:${F.h}px`;
  PFX.m={T,F,bc,fs,fcx:S.width-mg-fw/2,ts,tl,D:Math.max(1,T.cy-bc)}}
function pfxDraw(){const m=PFX.m,fx=$('#scr .pfo-fx'),b=$('#scrB'),h=$('#scrB .pfo');
  if(!m||!fx||!b){const t=$('#scrB .pfo-t'),bar=$('#scr .scr-h');if(t&&bar)scr.classList.toggle('pfxt',t.getBoundingClientRect().bottom<bar.getBoundingClientRect().bottom);return}
  const y=Math.max(0,b.scrollTop),p=Math.min(1,y/m.D),e=pfxE(p),L=(a,c)=>a+(c-a)*e;
  const tcy=m.T.cy-Math.min(y,m.D),ts=L(1,m.ts),tx=L(m.T.x,m.tl);
  fx.querySelector('.pfo-ft').style.transform=`translate3d(${tx.toFixed(1)}px,${(tcy-m.T.h/2).toFixed(1)}px,0) scale(${ts.toFixed(4)})`;
  const fs=L(1,m.fs),fcx=L(m.F.cx,m.fcx),fcy=Math.max(tcy-(m.T.cy-m.F.cy)*(1-e*e),m.F.h*fs/2+6);   /* the papers stay above the name and meet it in the bar */
  fx.querySelector('.pfo-ff').style.transform=`translate3d(${(fcx-m.F.w/2).toFixed(1)}px,${(fcy-m.F.h/2).toFixed(1)}px,0) scale(${fs.toFixed(4)})`;
  fx.style.setProperty('--pp',e.toFixed(3));if(h)h.style.setProperty('--pp',p.toFixed(3));
  scr.classList.toggle('pfxt',p>=.999)}
function pfxScroll(){const t=top();if(!t||t.key!=='res'||PFX.raf)return;PFX.raf=requestAnimationFrame(()=>{PFX.raf=0;pfxDraw()})}
addEventListener('resize',()=>{const t=top();if(t&&t.key==='res'&&PFX.m){pfxMeasure();pfxDraw()}},{passive:true});
function pfPage(g,ser){const L=pfItems(g),U=L.filter(x=>!x.lk),seen=U.filter(x=>pfSeen(x.id)).length,now=Date.now(),an=!RM&&now-PFT<1500,al=!an&&!RM&&now-PFL<1500;
  const pop=PFNEW;PFNEW='';
  let lt=null;U.forEach((x,i)=>{const v=parseInt(x.n,10)||0;if(!lt||v>=lt.v)lt={x,v}});lt=U.length>2&&lt.x.pn?lt.x:null;   // a "latest" card only for numbered papers (3 or more)
  const hero=lt?`<div class="pf-hero">${pfBk(lt,1)}<div class="pf-hb"><span class="pf-lt" style="--d:0">Latest</span><b style="--d:1">${esc3(lt.name)}</b><small style="--d:2">${esc3(pfKind(lt))}${lt.p?' · PDF':''}</small>
    <div class="pf-acts" style="--d:3"><button class="btn" ${pfAt(lt)}>${ic('eye',15)}Open</button>${lt.p?`<a class="pf-dl" href="${esc3(pdfDl3(lt.url))}" target="_blank" rel="noopener noreferrer" data-seen="${esc3(lt.id)}" aria-label="Download ${esc3(lt.name)}">${ic('dl',16)}</a>`:''}</div></div></div>`:'';
  const N=U.length,prog=N>1?`<div class="pf-pg" role="img" aria-label="${seen} of ${N} opened"><span class="pf-bars">${N<=16?U.map((x,i)=>`<i class="${pfSeen(x.id)?'on':''}" style="--bc:${x.c};--d:${i}"></i>`).join(''):`<i class="on one" style="--bc:var(--ok);--w:${(seen/N*100).toFixed(1)}%"></i>`}</span><em><b>${seen}</b> of ${N} opened</em></div>`:'';
  const F=PFF==='new'?L.filter(x=>!x.lk&&!pfSeen(x.id)):L;
  const chips=L.length>=4?`<div class="pf-lh"><b>All papers</b><span class="pf-ch" role="group" aria-label="Show"><button class="${PFF==='new'?'':'on'}" data-a="pfF" data-f="all" aria-pressed="${PFF!=='new'}">All</button><button class="${PFF==='new'?'on':''}" data-a="pfF" data-f="new" aria-pressed="${PFF==='new'}">Not opened${N-seen?` · ${N-seen}`:''}</button></span></div>`:'';
  const rows=F.map((x,i)=>{const sn=!x.lk&&pfSeen(x.id);
    return `<button class="pf-it${sn?' sn':''}${sn&&pop===x.id?' pop':''}${x.lk?' lk':''}" style="--d:${Math.min(i,10)}" ${pfAt(x)} aria-label="${x.lk?'Locked, ':x.file?fileAria(x.file)+' ':'Open '}${esc3(x.name)}${sn?', opened':''}">${pfBk(x)}<span class="pf-ok">${ic('check',11)}</span>
     <span class="pf-t"><b>${esc3(x.name)}</b><small>${esc3(pfKind(x))} · ${x.lk?'Buy to open':sn?'<u>Opened</u>':x.part?(x.x?x.x+1+' PDFs':'PDF'):x.x?(x.x+1)+' PDFs':'PDF'}</small></span><span class="pf-go">${ic(x.lk?'lock':'oarr',16)}</span></button>`}).join('');
  return `<div class="pf${an?' an':al?' al':''}">${pfHead(L,U,seen,ser,g.t)}${hero}${prog}${chips}
   <div class="pf-tr">${rows||`<p class="pf-none">${ic('check',18)}You have opened every paper here.</p>`}</div></div>`}
A.pfF=el=>{if(PFF===el.dataset.f)return;PFF=el.dataset.f;PFL=Date.now();hap(6);redraw()};
A.resOpen=el=>{const v=resView(el.dataset.id,el.dataset.k);if(v){PFT=Date.now();PFF='all';hap(6);push(v)}};
A.resLocked=()=>toast3('This file opens after you buy the series.');
/* Tests: category chips (the series' folders), a status filter, the banner from the admin, then the tests in order */
const TSF=[['all','All'],['att','Attempted'],['non','Not attempted'],['res','Resume'],['up','Upcoming'],['miss','Missed']];
function tState(t){const st=stOf(t);return st==='prog'?'res':st==='live'?'live':st==='wait'?'up':st==='lock'?'lock':st==='held'?'held':(st==='done'||t.attempts>0)?'att':st==='closed'?'miss':'new'}
const TSL={live:['live','Live'],res:['live','Resume'],up:['','Upcoming'],new:['ok','Available'],held:['gold','Result soon'],att:['ok','Attempted'],miss:['err','Missed'],lock:['','Locked']};
function tCard(t){const s=tState(t),r=resOf(t.id)[0],marks=(t.questions||0)*(t.correct||4),when=t.opens_at;let p;try{p=typeof pendOf==='function'&&pendOf(t.id)}catch(e){}
  const act=s==='lock'?['lock','Unlock','test']:s==='up'?['bell',alOn3(t.id)?'Alert on':'Notify me','alT']:s==='held'?['clock','Result','']:s==='miss'?(r&&!p?['chart','Result','review']:['lock','Closed','']):s==='res'?['play','Resume','test']:s==='att'?['redo','Re-attempt','test']:['play','Start','test'];
  const L=TSL[s];
  return `<article class="card tc3${s==='miss'||s==='lock'?' dim':''}"><div class="tc3-b">
   <div class="tc3-top"><span class="st ${L[0]}">${L[1]}</span>${s!=='miss'?xpTag(t):''}${when?`<span class="mut">${s==='up'?'Opens':'Held on'} ${fD(when,{day:'numeric',month:'short'})}, ${fT(when)}</span>`:''}</div>
   <h3>${esc3(t.title)}</h3>
   <p class="tc3-m">${ic('list',15)}<span>${t.questions||0} Question${t.questions===1?'':'s'}</span><i></i><span>${fmtN(marks)} Marks</span><i></i><span>${t.duration||0} Mins</span></p>
   <p class="tc3-m">${ic('hist',15)}<span>Attempts: ${t.attempts||0}${r&&t.best!=null&&t.best_max?`, best ${t.best}/${t.best_max}`:''}</span></p>
   ${s==='held'&&p&&p.result_at?`<p class="tc3-m">${ic('clock',15)}<span>Result after ${fD(p.result_at,{day:'numeric',month:'short'})}, ${fT(p.result_at)}</span></p>`:''}</div>
   <button class="tc3-go${act[2]?'':' off'}${act[2]==='alT'&&alOn3(t.id)?' alon':''}" ${act[2]==='test'||act[2]==='alT'?`data-a="${act[2]}" data-id="${esc3(t.id)}"`:act[2]==='review'?`data-a="review" data-r="${esc3(r.id)}"`:'disabled'}><span>${ic(act[0],20)}</span><small>${act[1]}</small></button>
   <div class="tc3-f"><button data-a="syl" data-id="${esc3(t.id)}">Syllabus</button>${r&&!p&&(s==='att'||s==='miss')?`<button data-a="review" data-r="${esc3(r.id)}">${ic('chart',14)} Result</button>`:''}</div></article>`}   // the test's PDF is in Resources only
const TORD=[['live','Live now'],['res','Continue'],['up','Upcoming'],['new','Available'],['held','Waiting for result'],['att','Attempted'],['miss','Missed'],['lock','Locked']];
function spTests(sid){const all=testsOf(sid),F=(C().folders||[]).filter(f=>f.series_id===sid&&all.some(t=>t.folder_id===f.id)),loose=all.some(t=>!t.folder_id);
  if(TQ.tf!=='all'&&TQ.tf!=='none'&&!F.some(f=>f.id===TQ.tf))TQ.tf='all';
  const inF=all.filter(t=>TQ.tf==='all'||(TQ.tf==='none'?!t.folder_id:t.folder_id===TQ.tf));
  const pass=t=>{const s=tState(t);return TQ.ts==='all'||(TQ.ts==='att'?s==='att'||s==='held':TQ.ts==='non'?['new','live','up'].includes(s):TQ.ts==='res'?s==='res':TQ.ts==='up'?s==='up':TQ.ts==='miss'?s==='miss':true)};
  const L=inF.filter(pass),P=(META||{}).promo,PL=(META||{}).promo_link,pu=/^(https:\/\/|#\/|store\.html#)[^\s"'<>\\]*$/.test(PL||'')?PL:'';
  const by=k=>L.filter(t=>tState(t)===k).sort((a,b)=>k==='att'||k==='miss'?(b.opens_at||0)-(a.opens_at||0):(a.opens_at||0)-(b.opens_at||0)||(a.sort||0)-(b.sort||0));
  return `<div class="tbar"><div class="chips">${[['all','All']].concat(F.map(f=>[f.id,f.title])).concat(F.length&&loose?[['none','Other tests']]:[]).map(c=>`<button class="${TQ.tf===c[0]?'on':''}" aria-pressed="${TQ.tf===c[0]}" data-a="tf" data-v="${esc3(c[0])}">${esc3(c[1])}</button>`).join('')}</div>
   <button class="fb${TQ.ts!=='all'?' on':''}" data-a="tsF" aria-label="Filter tests">${ic('filter',19)}${TQ.ts!=='all'?'<b>1</b>':''}</button></div>
  ${P&&/^data:image\//.test(P)?`${pu?`<a class="promo" href="${esc3(pu)}"${/^https:/.test(pu)?' target="_blank" rel="noopener noreferrer"':''}>`:'<div class="promo">'}<img src="${esc3(P)}" alt="">${pu?'</a>':'</div>'}`:''}
  ${L.length?TORD.map(([k,h])=>{const g=by(k);return g.length?`<div class="stack" style="gap:12px"><p class="gh">${h} <span>${g.length}</span></p>${g.map(tCard).join('')}</div>`:''}).join('')
   :`<div class="card empty"><span class="ti">${ic('tests',22)}</span><b>No tests here</b><p>${all.length?'Try another group or filter.':'Tests of this series will appear here.'}</p>${TQ.ts!=='all'||TQ.tf!=='all'?'<button class="btn sm ghost" data-a="tfClear">Show all tests</button>':''}</div>`}`}
A.tf=el=>{if(TQ.tf!==el.dataset.v)arm();TQ.tf=el.dataset.v;redraw()};A.tfClear=()=>{arm();TQ.tf='all';TQ.ts='all';redraw()};
A.tsF=()=>openSheet(`<h2 id="sheetT">Show tests</h2><div>${TSF.map(f=>`<button class="opt${TQ.ts===f[0]?' on':''}" data-a="tsPick" data-v="${f[0]}"><div><b>${f[1]}${f[0]==='all'?' (default)':''}</b></div><span class="ck">${ic('check')}</span></button>`).join('')}</div>`);
A.tsPick=el=>{if(TQ.ts!==el.dataset.v)arm();TQ.ts=el.dataset.v;closeLayer();redraw()};
A.syl=el=>{const t=tOf(el.dataset.id),x=((META||{}).syl||{})[el.dataset.id]||'The syllabus of this test is not added yet.';openSheet(`<h2 id="sheetT">Syllabus</h2><p class="sub">${esc3(t?t.title:'')}</p><p style="font-size:15px;line-height:1.7;white-space:pre-wrap">${esc3(x)}</p>`)};
/* Reviews: the series' reviews and the student's own */
/* v166 · design A (owner's pick): the rating summary, "Rate this series" with five stars (a tap opens the review popup with
   those stars), filters All / 5 / 4 / 3 and below / With reply, and one card per review. Only this tab: the store keeps rvBlock. */
const RVF=[['all','All'],['5','5 ★'],['4','4 ★'],['3','3 ★ & below'],['re','With reply']];
const rvFit=(v,f)=>{const n=Math.round(+v.rating||0);return f==='all'||(f==='re'?!!String(v.reply||'').trim():f==='3'?n<=3:n===+f)};
function rvaCard(v){const nm=String(v.name||'Student').trim()||'Student',h=[...nm].reduce((q,c)=>(q*31+c.charCodeAt(0))%6,0),rt=Math.max(0,Math.min(5,Math.round(Number(v.rating)||0)));
  return `<article class="card rva-c"><div class="rva-h">${v.photo&&imgOk(v.photo)?`<img class="rvc2-av" src="${esc3(v.photo)}" alt="" loading="lazy">`:`<span class="rvc2-av t${h}">${esc3((nm[0]||'S').toUpperCase())}</span>`}
   <div class="rva-n"><b>${esc3(nm)}</b><div class="rva-m"><span class="rva-s" aria-label="${rt} out of 5">${'★'.repeat(rt)}<i>${'★'.repeat(5-rt)}</i></span>${v.at?`<span>${fD(v.at,{day:'numeric',month:'short'})}</span>`:''}<span class="rva-v">${ic('check',11)}Verified</span></div></div></div>
   <p class="rva-b">${v.body?esc3(v.body):`Gave ${rt} star${rt===1?'':'s'}`}</p>${v.reply?`<div class="rva-re"><b>Reply from Aspiron</b>${esc3(v.reply)}</div>`:''}</article>`}
function spRev(sid){const it=itemOfSeries(sid),ok=sOk(sOf(sid));
  const rate=ok?`<section class="card rva-w"><div><b>Rate this series</b><small>Tap a star to write</small></div><span class="rva-t" role="group" aria-label="Rate this series">${[1,2,3,4,5].map(n=>`<button data-a="rvStar" data-id="${esc3(sid)}" data-r="${n}" aria-label="${n} star${n>1?'s':''}">${ic('star',27)}</button>`).join('')}</span></section>`
   :`<section class="card rvw lk"><div class="rvw-t"><span class="rvw-i">${ic('lock',20)}</span><div><b>Reviews are for students of this series</b><small>You can read every review. Buy the series to write yours.</small></div></div></section>`;
  return rvList(it,rate)}
/* summary, then `rate` (the series page's "Rate this series"; empty elsewhere), filters, one card per review */
function rvList(it,rate){const f=RVF.some(x=>x[0]===TQ.rf)?TQ.rf:'all';
  const none=`<div class="card empty"><span class="ti">${ic('star',22)}</span><b>No reviews yet</b><p>Reviews are written by students whose series is unlocked.</p></div>`;
  if(!it)return rate+none;if(!XD)return `<div class="card sk" style="height:120px"></div>${rate}`;
  const r=rvOf(it);if(!r)return rate+none;
  const st=r.stars||[],L=(r.list||[]).slice(0,30),V=L.filter(v=>rvFit(v,f)),n=Math.round(+r.avg||0);
  return `<section class="card rva-sum"><div class="rva-big"><b>${(+r.avg).toFixed(1)}</b><span class="rva-s" aria-label="${(+r.avg).toFixed(1)} out of 5">${'★'.repeat(n)}<i>${'★'.repeat(5-n)}</i></span><small>${fmtN(r.count)} review${r.count===1?'':'s'}</small></div>
   <div class="rva-bars">${[5,4,3,2,1].map((k,i)=>`<div><span>${k}</span><i><em style="width:${r.count?Math.round((st[i]||0)*100/r.count):0}%"></em></i></div>`).join('')}</div></section>
   ${rate}<div class="chips rva-f" role="group" aria-label="Show reviews">${RVF.map(([k,l])=>`<button class="${k===f?'on':''}" data-a="rvF" data-v="${k}" aria-pressed="${k===f}">${l}</button>`).join('')}</div>
   <div class="stack" style="gap:10px">${V.length?V.map(rvaCard).join(''):`<div class="card empty"><span class="ti">${ic('star',22)}</span><b>No reviews here</b><p>Try another filter.</p></div>`}</div>`}
A.rvStar=el=>{const s=sOf(el.dataset.id),n=+el.dataset.r||0;   /* data-r, not data-n: [data-n] is the number count-up */if(!s||n<1||n>5)return;
  el.parentNode.querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.r<=n));setTimeout(()=>el.parentNode&&el.parentNode.querySelectorAll('button').forEach(b=>b.classList.remove('on')),900);
  rvAsk(s.id,s.title,true,null,n)};
A.rvF=el=>{const v=el.dataset.v;if(!RVF.some(x=>x[0]===v))return;if(TQ.rf!==v)arm();TQ.rf=v;redraw()};

/* ================= v158 · the series page cover =================
   A dark book cover: the series name in a serif, three numbers, a shelf with one spine per paper (lit = opened). Scrolling up,
   the name glides up and shrinks next to the Back button and the file tabs stick right under the top bar. Resources shows the
   schedule as a route (done · next · later) and every folder as a pocket with its papers peeking out. */
let SPA=0,SPM=null,SPPL=null,SPR=0,SPRO=null;
/* "BIOLOGY PRO TEST SERIES" -> big "Biology Pro", small "Test series"; "NEET Aspirant Test Series 2026" -> "NEET Aspirant", "Test series · 2026" */
function spName(t){t=String(t||'').replace(/\s+/g,' ').trim();const m=/^(.*?)[\s\-–—:|,·]*\btest\s*series\b[\s\-–—:|,·]*(.*)$/i.exec(t);
  if(m&&m[1].trim()){const r=m[2].trim();return {b:pfCase(m[1].trim()),s:'Test series'+(r?' · '+pfCase(r):'')}}
  return {b:pfCase(t),s:''}}
/* v162: how the name on the cover looks, set in Admin → Series page (v130): font, size, colour, own words, the small line
   above it and whether the numbers show. A font other than the default is fetched from Google Fonts only when a series uses it. */
const SPF={serif:['Instrument Serif','Instrument+Serif',400,'-.01em'],play:['Playfair Display','Playfair+Display:wght@700',700,'-.015em'],cinzel:['Cinzel','Cinzel:wght@600',600,'.02em'],
 bebas:['Bebas Neue','Bebas+Neue',400,'.03em'],pop:['Poppins','Poppins:wght@700',700,'-.03em'],rozha:['Rozha One','Rozha+One',400,'0em'],dm:['DM Serif Display','DM+Serif+Display',400,'-.01em']};
const SPZ={s:.8,m:1,l:1.2};
function spHd(sid){const s=sOf(sid),N=spName(s&&s.title),X=EX(sid),P=X.p&&typeof X.p==='object'?X.p:{},H=P.hd&&typeof P.hd==='object'?P.hd:{},f=SPF[H.f]?H.f:'serif',F=SPF[f];
  if(f!=='serif'&&!document.getElementById('spf-'+f)){try{const l=document.createElement('link');l.id='spf-'+f;l.rel='stylesheet';l.href=`https://fonts.googleapis.com/css2?family=${F[1]}&display=swap`;document.head.appendChild(l)}catch(e){}}
  const z=SPZ[H.z]?H.z:'m',fs=Math.round(40*SPZ[z]);
  return {b:String(H.t||'').trim()||N.b,s:String(H.s||'').trim()||N.s||(s&&sOk(s)?'Test series':'Explore'),k:String(H.k||'').trim(),f,fs,c:H.c==='g'?'g':'w',n:H.n!==false,
   ff:F[0],fw:F[2],css:`--spff:'${F[0]}';--spfw:${F[2]};--spfs:${fs}px;--spls:${F[3]}`}}
function spHero(sid){const s=sOf(sid),Hd=spHd(sid),k=seriesStats(s),P=[];
  if(sOk(s))resGroups(sid).forEach(g=>pfItems(g).forEach(x=>{if(!x.lk)P.push(x)}));
  const seen=P.filter(x=>pfSeen(x.id)).length,
   st=P.length?[[P.length,P.length===1?'Paper':'Papers'],[seen,'Opened'],[k.n,k.n===1?'Test':'Tests']]:[[k.n,k.n===1?'Test':'Tests'],[k.done,'Attempted'],[k.live,'Live now']];
  /* v161: a short cover (name, one small line, one row of numbers) so the tabs start high on the screen */
  return `<header class="spc-h c-${Hd.c}" style="${Hd.css}"><i class="spc-gl" aria-hidden="true"></i><div class="spc-cv">
   ${Hd.k?`<span class="spc-k">${esc3(Hd.k)}</span>`:''}<h1 class="spc-t" data-b="${esc3(Hd.b)}">${esc3(Hd.b)}</h1><p class="spc-s">${esc3(Hd.s)}</p>
   ${Hd.n?`<div class="spc-st">${st.map((x,i)=>`${i?'<i aria-hidden="true"></i>':''}<div><b data-c="${+x[0]||0}">${fmtN(+x[0]||0)}</b><small>${x[1]}</small></div>`).join('')}</div>`:''}</div></header>`}
/* the floating name (it lives on the page, over the top bar) and the small line under it when it is docked */
function spFxOff(){const f=scr&&scr.querySelector('.spc-fx');if(f)f.remove();if(scr)scr.classList.remove('sda');SPM=null;if(SPRO){SPRO.disconnect();SPRO=null}}
function spFx(sid){const s=sOf(sid),h=$('.spc-t');if(!s||!h){spFxOff();return}const N=spHd(sid);let f=scr.querySelector('.spc-fx');
  if(!f||f.dataset.id!==sid){if(f)f.remove();f=document.createElement('div');f.className='spc-fx';f.dataset.id=sid;f.setAttribute('aria-hidden','true');
   f.innerHTML=`<b class="spc-mt"><span></span></b><span class="spc-ms"><span></span></span><span class="spc-dk"><b></b><small></small></span>`;scr.appendChild(f);if(!RM)f.animate([{opacity:0},{opacity:1}],{duration:260,easing:'ease-out'})}
  f.querySelector('.spc-mt>span').textContent=N.b;f.style.cssText=N.css;f.classList.toggle('c-g',N.c==='g');f.querySelector('.spc-dk b').textContent=N.b;f.querySelector('.spc-dk small').textContent=f.querySelector('.spc-ms>span').textContent=$('.spc-s').textContent;
  const b=$('#scrB');if(!b.dataset.spc){b.dataset.spc=1;b.addEventListener('scroll',()=>{if(SPM&&!SPR)SPR=requestAnimationFrame(()=>{SPR=0;spDraw()})},{passive:true})}
  spMeasure();spPill();
  /* the cover can change size after this (a font arrives, data comes in): measure again then, so the name never sits off its place */
  try{if(window.ResizeObserver){if(SPRO)SPRO.disconnect();let t=0;SPRO=new ResizeObserver(()=>{cancelAnimationFrame(t);t=requestAnimationFrame(()=>{if(SPM&&top()&&top().key==='sp')spMeasure()})});SPRO.observe($('.spc-h'));SPRO.observe($('.spc-t'))}
   if(document.fonts&&!document.fonts.__sp){document.fonts.__sp=1;document.fonts.addEventListener('loadingdone',()=>{if(SPM&&top()&&top().key==='sp'){spMeasure();spPill()}})}}catch(e){}
  [250,900].forEach(d=>setTimeout(()=>{if(SPM&&top()&&top().key==='sp'){spMeasure();spPill()}},d));
  /* the serif name is measured in its own font: until that font is here the floating name waits (no jump) */
  try{const FF=`${N.fw} ${N.fs}px "${N.ff}"`,re=()=>{f.style.visibility='';if(SPM&&top()&&top().key==='sp'){spMeasure();spPill()}};
   if(document.fonts&&!document.fonts.check(FF)){f.style.visibility='hidden';Promise.race([document.fonts.load(FF),new Promise(r=>setTimeout(r,2500))]).then(re,re)}
   else if(document.fonts&&document.fonts.status!=='loaded')document.fonts.ready.then(re)}catch(e){}}
addEventListener('resize',()=>{if(SPM&&top()&&top().key==='sp'){spMeasure();spPill()}},{passive:true});
function spMeasure(){const f=scr.querySelector('.spc-fx'),h=$('.spc-t'),tb=$('.spc-tb'),B=$('#scrB');if(!f||!h||!tb){SPM=null;return}
  const m=f.querySelector('.spc-mt'),R=scr.getBoundingClientRect(),y=B.scrollTop,hd=$('.scr-h').getBoundingClientRect(),bk=$('#scrBack').getBoundingClientRect(),rr=$('#scrR').getBoundingClientRect();
  const av=Math.min(h.parentNode.clientWidth-36,R.width-40);f.classList.add('one');m.style.fontSize='';m.style.transform='none';let fs=parseFloat(getComputedStyle(m).fontSize)||52,w=m.offsetWidth;
  if(w>av){fs=Math.max(30,fs*av/w);m.style.fontSize=fs+'px';w=m.offsetWidth}
  const one=w<=av+1,hh=m.offsetHeight,tx=bk.right-R.left+8,room=Math.max(60,rr.left-bk.right-20),ts=Math.min(21/fs,room/w),hc=(hd.top+hd.bottom)/2-R.top;
  if(h.style.fontSize!==fs+'px')h.style.fontSize=fs+'px';h.classList.toggle('fx',one);f.classList.toggle('one',one);
  const cv=$('.spc-cv'),ct=cv&&cv.style.transform;if(cv)cv.style.transform='none';const hr=h.getBoundingClientRect();if(cv)cv.style.transform=ct;
  const dk=f.querySelector('.spc-dk'),ms=f.querySelector('.spc-ms'),sp=$('.spc-s');dk.style.left=tx+'px';dk.style.maxWidth=room+'px';dk.classList.toggle('t',!one);
  const ty=one?hc-(hh*ts+13)/2:hc-15,D=Math.max(80,$('.spc-h').getBoundingClientRect().bottom-hd.bottom+y);
  /* v163: the line under the name ("Test series") travels with the name and docks under it, its first letter in line with
     the first letter of the name. A serif letter starts a little right of its box, so that gap is measured. */
  let ink=parseFloat(getComputedStyle(m).paddingLeft)||0;try{const c=SPCX||(SPCX=document.createElement('canvas').getContext('2d')),cs=getComputedStyle(m.firstChild);c.font=`${cs.fontWeight} ${fs}px ${cs.fontFamily}`;ink+=Math.max(0,-c.measureText(m.textContent).actualBoundingBoxLeft)}catch(e){}
  let S0=null;if(one&&sp&&ms){const sr=sp.getBoundingClientRect(),mc=getComputedStyle(ms),ws=ms.offsetWidth,k=Math.min(1,8.5/(parseFloat(mc.fontSize)||9.5));
   S0={sx:sr.left-R.left+(sr.width-ws)/2,sy:sr.top-R.top+y,tx:tx+ink*ts-(parseFloat(mc.paddingLeft)||0)*k,ty:ty+hh*ts+1,k}}
  if(sp)sp.classList.toggle('fx',!!S0);
  SPM={one,fs,w,hh,sx:hr.left-R.left+(hr.width-w)/2,base:hr.top-R.top+(hr.height-hh)/2+y,tx,ts,ty,hc,D,S:S0};scr.style.setProperty('--sph',Math.round(hd.bottom-B.getBoundingClientRect().top)+'px');
  dk.style.top=(one?ty+hh*ts+2:ty)+'px';
  /* v162: where the browser can tie an animation to the scroll (Chrome / Android 115+), the name, the cover, the light and the
     top bar move on the compositor, in step with the finger: no lag, no jitter. These numbers tell the CSS where to go.
     v163: the name now takes the whole way to the top bar (not only the first part), gently, so it does not rush. */
  if(SDA){const M=SPM,Z=S0||{sx:0,sy:0,tx:0,ty:0,k:1},V={'--spB':M.base,'--spTy':M.ty,'--spSx':M.sx,'--spTx':M.tx,'--spTs':M.ts,'--spR':M.D,'--spCv':one?22:26,'--spD':M.D,'--spK0':26,'--spK1':56,
    '--spMx':Z.sx,'--spMy':Z.sy,'--spMtx':Z.tx,'--spMty':Z.ty,'--spMs':Z.k};
   for(const k in V)scr.style.setProperty(k,/Ts$|Ms$/.test(k)?(+V[k]).toFixed(4):(+V[k]).toFixed(2)+'px');scr.classList.add('sda')}
  spDraw()}
const spE=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2,spS=t=>(1-Math.cos(Math.PI*t))/2,spC=v=>Math.max(0,Math.min(1,v));let SPCX=null;
const SDA=(()=>{try{return !!(window.CSS&&CSS.supports('animation-timeline','scroll()')&&CSS.supports('animation-range','0px 10px')&&CSS.supports('timeline-scope','--a'))}catch(e){return false}})();
function spDraw(){const M=SPM,f=scr.querySelector('.spc-fx');if(!M||!f)return;const y=Math.max(0,$('#scrB').scrollTop);
  if(SDA){scr.classList.toggle('spd',y>=M.D-1);return}
  const p=spC(y/M.D),m=f.querySelector('.spc-mt'),cv=$('.spc-cv'),gl=$('.spc-gl'),dk=f.querySelector('.spc-dk');
  /* the name and the line under it glide to the top bar over the whole way there (gentle in and out) */
  const r=spS(spC(y/M.D)),ms=f.querySelector('.spc-ms'),Z=M.S;
  if(M.one){m.style.transform=`translate3d(${(M.sx+(M.tx-M.sx)*r).toFixed(2)}px,${(M.base+(M.ty-M.base)*r).toFixed(2)}px,0) scale(${(1+(M.ts-1)*r).toFixed(4)})`;m.style.opacity=1;
   if(ms&&Z)ms.style.transform=`translate3d(${(Z.sx+(Z.tx-Z.sx)*r).toFixed(2)}px,${(Z.sy+(Z.ty-Z.sy)*r).toFixed(2)}px,0) scale(${(1+(Z.k-1)*r).toFixed(4)})`}else m.style.opacity=0;
  /* the numbers (and a name on two lines) are gone before they reach the name or the top bar */
  if(cv){cv.style.opacity=spC(1-y/(M.one?22:26));cv.style.transform='none'}
  if(gl){gl.style.transform=`translate3d(0,${(y*.6).toFixed(1)}px,0) scale(${1+p*.3})`;gl.style.opacity=1-p}
  if(!M.one){const dp=spC((y-26)/30);dk.style.opacity=dp;dk.style.transform=`translate3d(${((1-dp)*-6).toFixed(2)}px,0,0)`}
  scr.style.setProperty('--cb',spC(p/.5).toFixed(3));scr.style.setProperty('--hb',spC((p-.5)/.15).toFixed(3));scr.classList.toggle('spd',y>=M.D-1)}
/* the light button under the open tab name; with "from" it glides there and stretches a little on the way */
function spPill(from){const pl=$('.spc-pl'),on=$('.spc-tb .on');if(!pl||!on)return;const x=on.offsetLeft-1,w=on.offsetWidth+2;SPPL={x,w};
  pl.style.width=w+'px';pl.style.transform=`translate3d(${x}px,0,0)`;
  if(from&&!RM&&(from.x!==x||from.w!==w))pl.animate([{transform:`translate3d(${from.x}px,0,0)`,width:from.w+'px'},{transform:`translate3d(${(from.x+x)/2}px,0,0) scaleY(.92)`,width:Math.max(from.w,w)+Math.min(40,Math.abs(x-from.x)/3)+'px',offset:.45},{transform:`translate3d(${x}px,0,0)`,width:w+'px'}],{duration:560,easing:'cubic-bezier(.3,1.15,.4,1)'})}
/* first open: the name rises out of a blur and a gold light runs over it, the numbers count */
function spIntro(){const EZ='cubic-bezier(.2,.85,.2,1)',SP='cubic-bezier(.3,1.3,.4,1)',A=(el,k,o)=>{try{el&&el.animate(k,Object.assign({easing:EZ,fill:'backwards'},o))}catch(e){}},f=scr.querySelector('.spc-fx');
  const m=f&&f.querySelector('.spc-mt>span'),t=$('.spc-t'),tg=SPM&&SPM.one?m:t;if(tg){A(tg,[{opacity:0,filter:'blur(8px)',translate:'0 12px'},{opacity:1,filter:'blur(0)',translate:'0 0'}],{duration:1000,delay:140});
   try{tg.animate([{backgroundPosition:'100% 0'},{backgroundPosition:'0% 0'}],{duration:1500,delay:850,easing:'ease-in-out'})}catch(e){}}
  [[SPM&&SPM.S&&f?f.querySelector('.spc-ms>span'):'.spc-s',2],['.spc-st',4]].forEach(([q,d])=>A(typeof q==='string'?$(q):q,[{opacity:0,transform:'translate3d(0,10px,0)'},{opacity:1,transform:'none'}],{duration:700,delay:120+d*90}));
  A($('.spc-tr'),[{opacity:0,transform:'translate3d(0,14px,0)'},{opacity:1,transform:'none'}],{duration:700,delay:620});
  $$('.spc-st b[data-c]').forEach(b=>{const n=+b.dataset.c,t0=performance.now()+520,D=900;if(!n)return;b.textContent='0';
   const f2=()=>{const k=spC((performance.now()-t0)/D);if(!b.isConnected)return;b.textContent=fmtN(Math.round(n*(1-Math.pow(1-k,3))));if(k<1)requestAnimationFrame(f2)};requestAnimationFrame(f2)})}
/* Resources, top: the schedule as a route. The last test done, the next one (it pulses) and the two after it. */
function spRoute(sid){const T=testsOf(sid).filter(t=>t.opens_at).sort((a,b)=>a.opens_at-b.opens_at);if(T.length<2)return '';
  const now=nowMs();let ni=T.findIndex(t=>{const s=tState(t);return s==='live'||s==='res'||t.opens_at>now});const nx=ni<0?null:T[ni];if(ni<0)ni=T.length;
  const a=Math.max(0,Math.min(ni-1,T.length-4)),S=T.slice(a,a+4),k=ni-a,n=S.length,st=nx?tState(nx):'',d=nx?Math.round((day0(nx.opens_at)-day0(now))/864e5):0;
  const when=!nx?'':st==='live'||st==='res'?'live now':d<=0?'today':d===1?'tomorrow':`in ${d} days`,nm=t=>{const x=pfParse(t.title);return esc3(x.k?pfCase(x.k):pfCase(t.title))};
  const fill=k>=n?(n-1)/n*100:k/n*100;
  return `<button class="spc-rt" data-a="xt" data-v="t" aria-label="Schedule. ${nx?nm(nx)+', '+when:'All tests are done'}. Open the tests"><span class="spc-rh"><span class="spc-lb0">Schedule</span><span class="spc-ra">All tests${ic('right',14)}</span></span>
   <b class="spc-rn">${nx?`${nm(nx)} <span>· ${when}</span>`:'All tests are done'}</b>
   <span class="spc-tk" style="--n:${n}"><i class="spc-fl" style="--w:${fill.toFixed(2)}%"></i>${S.map((t,i)=>{const dt=new Date(t.opens_at),c=i<k?'dn':i===k?'nx':'';
    return `<span class="spc-sp ${c}"><b>${esc3((i===k?fD(t.opens_at,{weekday:'short'})+' '+dt.getDate():fD(t.opens_at,{day:'2-digit',month:'short'})).toUpperCase())}</b><small>${nm(t)}</small></span>`}).join('')}</span></button>`}
/* a folder as a glass pocket: its newest papers stand in it and show through the front; the front has the name and the number of files */
/* each folder keeps its own colour (not the theme's) */
const SPKC=[['#2d3f60','#1a2440'],['#2a4a44','#16261f'],['#4c3240','#26171f'],['#5c4c2c','#2d2516'],['#3b3d6e','#1e1f42'],['#5a3a2e','#2b1a14']];
function spPocket(sid,g,i){const L=pfItems(g),U=L.filter(x=>!x.lk),cal=/schedul|plan/i.test(g.t)&&!g.p.length,c=SPKC[i%SPKC.length],
   B=(U.length?U:L).slice().sort((a,b)=>(parseInt(a.n,10)||0)-(parseInt(b.n,10)||0)).slice(cal?-1:-3);
  return `<button class="spk${g.lk?' lk':''}${cal?' cal':''}" style="--i:${i};--k1:${c[0]};--k2:${c[1]}" data-a="resOpen" data-id="${esc3(sid)}" data-k="${esc3(g.k)}" aria-label="${esc3(g.t)}, ${nFiles(g.n)}${g.lk?', locked':''}">
   <span class="spk-bc" aria-hidden="true"></span><span class="spk-bs" aria-hidden="true">${B.map((x,j)=>`<span class="spk-b" style="--bc:${g.lk?'#70747c':cal?'#c9a24d':x.c};--j:${j}"><i></i><em>${cal?'PLAN':g.lk?ic('lock',12):x.pn?esc3(x.n):ic('file',13)}</em></span>`).join('')}</span>
   <span class="spk-f"><b>${esc3(g.t)}</b><small>${g.lk?'Buy to open':nFiles(g.n)}</small>${g.lk?`<span class="spk-lk">${ic('lock',14)}</span>`:''}</span></button>`}

function ownedPage(sid){const s0=sOf(sid);let fresh=1,intro=0;return {t:(s0||{}).title||'Test series',s:s0&&!sOk(s0)?'Explore':'Your test series',store:1,key:'sp',right:()=>spRight(sid),
  after(){try{xpLoad();purLoad()}catch(e){}if(!sOf(sid))return;spFx(sid);if(!intro){intro=1;if(!RM)spIntro()}},leave:()=>spFxOff(),
  html:()=>{const s=sOf(sid);if(!s)return `<div class="card empty"><b>This series is not available</b></div>`;if(fresh){fresh=0;SPA=Date.now()}
   const it=!sOk(s)&&itemOfSeries(sid);   // v77: not bought → limited view + buy bar
   return spHero(sid)+utabs()+`<div class="stack sp-pane" style="gap:16px">${!sOk(s)?`<div class="card p lockn"><span class="ti">${ic('lock',18)}</span><span><b>You are exploring this series</b><small>The first test and the schedule are free. Buy the series to open every test, PDF and announcement.</small></span></div>`:''}${TQ.xt==='d'?spDesc(sid):TQ.xt==='r'?spRes(sid):TQ.xt==='t'?spTests(sid):TQ.xt==='p'?spPro(sid):spRev(sid)}${it?`<div class="buybar"><span>${priceH(it)}</span>${actH(it)}</div>`:''}</div>`}}}
/* ---- top bar of a series page: SP points (the XP crystal and the number), the announcements bell, the three dots ---- */
function spRight(sid){
  return `<button class="ib ibp" data-a="annOpen" data-id="${esc3(sid)}" aria-label="Announcements">${ic('bell',22)}</button><button class="ib ibp" data-a="spMore" data-id="${esc3(sid)}" aria-label="More options" aria-haspopup="dialog">${ic('dots',22)}</button>`}
A.annOpen=el=>{const s=sOf(el.dataset.id);if(!s)return;hap(6);push({t:'Announcements',s:s.title,key:'ann',html:()=>spAnn(s.id)})};
/* the paid order (or free access) of this series in My purchases, for its receipt */
function spOrderIx(sid){const it=itemOfSeries(sid),s=sOf(sid),ti=x=>String(x||'').trim().toLowerCase(),want=[it&&it.title,s&&s.title].filter(Boolean).map(ti);
  return purAll().findIndex(o=>want.includes(ti(o.title)))}
A.spMore=el=>{const sid=el.dataset.id,s=sOf(sid);if(!s)return;const ix=sOk(s)&&!s.is_free?spOrderIx(sid):-1,paid=sOk(s)&&!s.is_free;
  const row=(i,t,d,a,x)=>`<button class="row" data-a="${a}" data-id="${esc3(sid)}"${x||''}><span class="ti g">${ic(i,19)}</span><span><b>${t}</b>${d?`<small>${d}</small>`:''}</span>${ic('right',18)}</button>`;
  openSheet(`<h2 id="sheetT">More</h2><div class="card rows" style="margin-top:8px">${row('share','Share test series','Send the link on WhatsApp or anywhere','spShare')}${row('xp',`<span class="ap-n">${fmtN(xpMe().xp||0)}</span> AP`,'Aura Points','spXp')}${paid?(ix>=0?row('receipt','Receipt','Your payment receipt for this series','spReceipt',` data-i="${ix}"`):row('receipt','Receipt','Open My purchases','purchases')):''}</div>`)};
A.spShare=el=>{closeLayer();A.shareSeries(el)};
A.spXp=()=>{closeLayer();openF('lvl')};
A.spReceipt=el=>{closeLayer();A.purOpen(el)};

/* ---- Ultra Learning: what the Pro and Ultra plans add (the compare list the admin keeps in Admin → Plans). Pick Pro or Ultra,
   every feature is its own card and opens the feature; a feature the student's plan does not have shows the plan sheet,
   a trial (demo) feature opens for a try. ---- */
/* the card opens the same feature as the Library and Tools (the FEATURES list), matched by its name */
const ulFn=l=>{const k=featOf(l);return k?()=>openF(k):null};
const plV=(x,k)=>String((x||{})[k]||'').trim().toLowerCase();
A.ulPick=el=>{TQ.ul=el.dataset.v;const b=$('#scrB'),y=b.scrollTop;redraw();b.scrollTop=y};
A.ulOpen=el=>{const x=((PL3.d||{}).rows||[]).find(r=>r.label===el.dataset.l);if(!x)return;const cur=myPlan(),v=plV(x,cur),fk=featOf(x.label);
  /* a feature that checks the plan inside (3D Lab) opens for everyone, exactly as from the Library */
  if(fk&&FEAT[fk][4]){hap(6);openF(fk);return}
  if(!v||v==='no'){const need=['basic','pro','ultra'].find(k=>PLR[k]>PLR[cur]&&plV(x,k)&&plV(x,k)!=='no')||el.dataset.k;planWall({need,title:x.label});return}
  const f=ulFn(x.label);if(f){hap(6);f();return}
  featSoon(x.label,x.info)};
/* a plan feature with no page yet (a new label the admin added in Plans): one friendly sheet; add it to FEAT when its page exists */
function featSoon(label,info){openSheet(`<div class="lk3"><span class="lk3i">${ic(featIc(label)||'spark',26)}</span><h2 id="sheetT">${esc3(label)}</h2>${info?`<p class="sub" style="white-space:pre-wrap">${esc3(info)}</p>`:''}<p class="sub">This feature is being prepared. It will open right here as soon as it is ready.</p></div><div class="sheet-ft"><button class="btn" data-a="close">Okay</button></div>`)}
function spPro(sid){const d=PL3.d;
  if(!d){if(PL3.off)return `<div class="card empty"><span class="ti">${ic('crown',22)}</span><b>Ultra Learning is coming soon</b><p>The extra features of the Pro and Ultra plans will appear here.</p></div>`;
    planLoad().then(()=>{if(top()&&top().key==='sp'&&TQ.xt==='p')redraw()});return '<div class="card sk" style="height:56px"></div><div class="card sk" style="height:96px"></div><div class="card sk" style="height:64px"></div>'}
  const cur=myPlan(),ks=['pro','ultra'].filter(k=>plOf(k));if(!ks.length)return `<div class="card empty"><span class="ti">${ic('crown',22)}</span><b>Ultra Learning is coming soon</b><p>The extra features will appear here.</p></div>`;
  if(!ks.includes(TQ.ul))TQ.ul=ks.includes('pro')&&PLR[cur]<PLR.pro?'pro':ks[ks.length-1];
  const k=TQ.ul,p=plOf(k),pv={pro:'basic',ultra:'pro'}[k],have=PLR[cur]>=PLR[k];   // only what this plan ADDS to the one below it
  const L=(d.rows||[]).filter(x=>{const v=plV(x,k);return v&&v!=='no'&&v!==plV(x,pv)});
  /* v173: plan cards on top (tap one to choose it), the features it adds as tiles, and a bar at the bottom with its price */
  const pc=q=>{const P=plOf(q),qv={pro:'basic',ultra:'pro'}[q],own=PLR[cur]>=PLR[q],sv=P&&P.mrp&&P.price!=null&&P.mrp>P.price?P.mrp-P.price:0;
    return `<button role="radio" aria-checked="${q===k}" class="ulpc${q===k?' on':''}${q==='ultra'?' u':''}" data-a="ulPick" data-v="${q}"><span class="ulpc-rd" aria-hidden="true">${q===k?ic('check',13):''}</span><span class="ulpc-n">${ic('crown',15)}${esc3(plTitle(q))}</span><small>Everything in ${esc3(plName(qv))}, plus</small>${P&&P.price!=null?`<span class="ulpc-p"><b>${rupee(P.price)}</b>${sv?`<s>${rupee(P.mrp)}</s>`:''}</span>`:''}${own?'<i class="ulpc-b">Your plan</i>':sv?`<em>Save ${rupee(sv)}</em>`:''}${!own&&q==='ultra'&&ks.length>1?'<i class="ulpc-b">Best value</i>':''}</button>`};
  const sv=p.mrp&&p.price!=null&&p.mrp>p.price?p.mrp-p.price:0,odd=L.length%2===1;
  return `<div class="ulhd"><h3>Choose your plan</h3>${ks.length>1?'<small>Tap to choose</small>':''}</div>
   <div class="ulseg ulpk" role="radiogroup" aria-label="Plans">${ks.map(pc).join('')}</div>
   <div class="ulhd"><h3>What <em>${esc3(p.title)}</em> unlocks</h3>${L.length?`<small>${L.length} ${L.length===1?'tool':'tools'}</small>`:''}</div>
   <div class="ulg">${L.length?L.map((x,i)=>{const mine=plV(x,cur),val=String(x[k]||'').trim(),vl=val.toLowerCase(),fk=featOf(x.label),lock=!(fk&&FEAT[fk][4])&&(!mine||mine==='no'),trial=mine==='demo',ico=featIc(x.label)||'spark';
     return `<button class="ulc${lock?' lk':''}${odd&&i===L.length-1?' w':''}" style="--c:${ULC[i%ULC.length]}" data-a="ulOpen" data-l="${esc3(x.label)}" data-k="${k}"><i class="ulc-a" aria-hidden="true"></i><span class="ulc-i">${ic(ico,21)}</span><span class="ulc-x">${trial?'<em class="ulc-t">Trial</em>':lock?ic('lock',13):ic('right',14)}</span><span class="ulc-tx"><b>${esc3(x.label)}</b>${vl!=='yes'&&vl!=='demo'?`<small>${esc3(val)}</small>`:''}</span></button>`}).join(''):'<p class="hint" style="padding:6px 2px">Features are coming soon.</p>'}</div>
   <button class="ulcmp" data-a="lbrUp" data-k="${k}">${ic('list',16)}Compare all plans</button>
   ${have?'':`<div class="ulbar"><div>${p.price!=null?`<b>${rupee(p.price)}${sv?`<s>${rupee(p.mrp)}</s>`:''}</b>`:`<b>${esc3(p.title)}</b>`}<small>${esc3(p.title)}${sv?` · you save ${rupee(sv)}`:''}</small></div><button class="btn gold" data-a="lbrUp" data-k="${k}">${ic('crown',16)}Get ${esc3(p.title)}</button></div>`}`}
const ULC=['#4f6bed','#0f9d8a','#e0782a','#8a55d6','#2f8fd8','#e0485a','#b8902f'];
/* ================= FLASH CARDS (an Ultra Learning feature; decks are written in Admin → Flash cards, supabase_v106) =================
   The list of decks, then one deck: tap the card to flip it, "Again" or "Got it" moves on, and at the end the student can
   study only the cards that need another look. The plan is checked on the server (cbt_flash_decks / cbt_flash_deck). */
const FL={d:null,err:'',deck:null,order:[],i:0,res:{},flip:false};
function flErr(r){return r&&r.error==='plan'?'plan':(r&&r.status===404?'soon':'fail')}
function flLoad(){rpc('cbt_flash_decks',{}).then(r=>{if(r&&r.ok){FL.d=r.items||[];FL.err=''}else FL.err=flErr(r)}).catch(()=>{FL.err='fail'}).then(()=>{if(top()&&top().key==='flash')redraw()})}
function openFlash(){closeLayer();FL.d=null;FL.err='';push(flashView());flLoad()}
function flashView(){return {t:'Flash cards',s:'Quick revision',key:'flash',html:()=>{
  if(FL.err==='plan')return `<div class="card empty"><span class="ti">${ic('lock',22)}</span><b>Flash cards come with Ultra</b><p>Upgrade to flip through decks made by your teachers.</p><button class="btn gold" data-a="lbrUp" data-k="ultra">See plans</button></div>`;
  if(FL.err)return `<div class="card empty"><span class="ti">${ic('cards',22)}</span><b>${FL.err==='soon'?'Flash cards are coming soon':'Could not load the decks'}</b><p>${FL.err==='soon'?'This part is being set up. Please check again later.':'Check your internet and try again.'}</p>${FL.err==='soon'?'':'<button class="btn" data-a="flRetry">Try again</button>'}</div>`;
  if(!FL.d)return '<div class="card sk" style="height:72px"></div><div class="card sk" style="height:72px"></div><div class="card sk" style="height:72px"></div>';
  if(!FL.d.length)return `<div class="card empty"><span class="ti">${ic('cards',22)}</span><b>No decks yet</b><p>Flash cards made by your teachers will appear here.</p></div>`;
  return `<div class="stack" style="gap:10px">${FL.d.map(x=>`<button class="ulc" data-a="flOpen" data-id="${esc3(x.id)}"><span class="ti g">${ic('cards',19)}</span><span><b>${esc3(x.title)}</b><small>${x.subject?esc3(x.subject)+' · ':''}${x.n} card${x.n===1?'':'s'}</small></span>${ic('right',18)}</button>`).join('')}</div>`}}}
A.flRetry=()=>{FL.err='';FL.d=null;redraw();flLoad()};
function flDeckView(){return {t:(FL.deck&&FL.deck.title)||'Flash cards',s:(FL.deck&&FL.deck.subject)||'',key:'fld',html:()=>{
  if(FL.err==='plan')return `<div class="card empty"><span class="ti">${ic('lock',22)}</span><b>Flash cards come with Ultra</b><p>Upgrade to flip through decks made by your teachers.</p><button class="btn gold" data-a="lbrUp" data-k="ultra">See plans</button></div>`;
  if(FL.err)return `<div class="card empty"><span class="ti">${ic('info',22)}</span><b>Could not open this deck</b><p>Check your internet and open it again.</p></div>`;
  if(!FL.deck)return '<div class="card sk" style="height:300px"></div>';
  const C=FL.deck.cards||[],n=FL.order.length;
  if(FL.i>=n){const k=FL.order.filter(ix=>FL.res[ix]===1).length,re=n-k;
    return `<div class="card p flend"><span class="ti g">${ic('check',24)}</span><h2>Deck finished</h2><p>You knew <b>${k}</b> of <b>${n}</b> cards.</p><div class="stack" style="gap:10px;width:100%">${re?`<button class="btn gold blk" data-a="flAgain">Study the ${re} to review</button>`:''}<button class="btn ${re?'ghost ':''}blk" data-a="flAll">Study all ${C.length} again</button></div></div>`}
  const c=C[FL.order[FL.i]]||{f:'',b:''};
  return `<div class="stack" style="gap:14px"><div class="flp"><i style="width:${Math.round(FL.i/n*100)}%"></i></div><p class="flc-n">Card ${FL.i+1} of ${n}</p>
   <button class="flc${FL.flip?' on':''}" data-a="flFlip" aria-label="Flip the card"><span class="flc-in"><span class="flc-f"><small>Question</small><b>${esc3(c.f)}</b><em>Tap to flip</em></span><span class="flc-b"><small>Answer</small><b>${esc3(c.b)}</b></span></span></button>
   <div class="flb"><button class="btn ghost" data-a="flStep" data-v="0">${ic('x',16)}Again</button><button class="btn gold" data-a="flStep" data-v="1">${ic('check',16)}Got it</button></div>
   <div class="flb sm"><button class="btn ghost sm" data-a="flPrev"${FL.i?'':' disabled'}>Previous</button><button class="btn ghost sm" data-a="flShuf">Shuffle</button></div></div>`}}}
A.flOpen=el=>{FL.deck=null;FL.err='';FL.i=0;FL.res={};FL.flip=false;FL.order=[];push(flDeckView());
  rpc('cbt_flash_deck',{p_id:el.dataset.id}).then(r=>{if(r&&r.ok){FL.deck=r;FL.order=(r.cards||[]).map((_,i)=>i)}else FL.err=flErr(r)||'fail'}).catch(()=>{FL.err='fail'}).then(()=>{if(top()&&top().key==='fld')redraw()})};
A.flFlip=()=>{FL.flip=!FL.flip;const c=$('.flc');if(c)c.classList.toggle('on',FL.flip);hap(4)};
A.flStep=el=>{FL.res[FL.order[FL.i]]=+el.dataset.v;FL.i++;FL.flip=false;redraw()};
A.flPrev=()=>{if(FL.i>0){FL.i--;FL.flip=false;redraw()}};
A.flShuf=()=>{for(let i=FL.order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[FL.order[i],FL.order[j]]=[FL.order[j],FL.order[i]]}FL.i=0;FL.res={};FL.flip=false;redraw()};
A.flAgain=()=>{FL.order=FL.order.filter(ix=>FL.res[ix]!==1);FL.i=0;FL.res={};FL.flip=false;redraw()};
A.flAll=()=>{FL.order=(FL.deck.cards||[]).map((_,i)=>i);FL.i=0;FL.res={};FL.flip=false;redraw()};
/* v77: Announcements, only for students who have the series (the server refuses everyone else) */
const ANN3={};
function lockBox(t,d){return `<div class="card empty"><span class="ti">${ic('lock',22)}</span><b>${t}</b><p>${d}</p></div>`}
function spAnn(sid){const s=sOf(sid);
  if(!sOk(s))return lockBox('Announcements are for enrolled students','Buy this series to get its announcements: schedule changes, tips and important notices.');
  const a=ANN3[sid];
  if(a===undefined){ANN3[sid]=null;rpc('cbt_series_posts',{p_series:sid}).then(r=>{ANN3[sid]=r&&r.ok?(r.items||[]):(r&&r.error==='locked'?'locked':'err');if(top()&&['sp','ann'].includes(top().key))redraw()}).catch(()=>{ANN3[sid]='err';if(top()&&['sp','ann'].includes(top().key))redraw()})}
  if(!a)return '<div class="card sk" style="height:90px"></div><div class="card sk" style="height:90px"></div>';
  if(a==='locked')return lockBox('Announcements are for enrolled students','Buy this series to get its announcements.');
  if(a==='err'){delete ANN3[sid];return `<div class="card empty"><span class="ti">${ic('info',22)}</span><b>Could not load</b><p>Check your internet and open this tab again.</p></div>`}
  if(!a.length)return `<div class="card empty"><span class="ti">${ic('mega',22)}</span><b>No announcements yet</b><p>Notices from your teachers for this series will appear here.</p></div>`;
  return a.map(p=>`<article class="card p stack ann3" style="gap:6px"><div class="tc3-top">${p.pinned?'<span class="st gold">Pinned</span>':''}<span class="mut">${fD(p.at,{day:'numeric',month:'short',year:'numeric'})}, ${fT(p.at)}</span></div>${p.title?`<b style="font-size:15.5px">${esc3(p.title)}</b>`:''}${p.body?`<p class="mut" style="white-space:pre-wrap;font-size:14.5px;line-height:1.65">${linkify3(esc3(p.body))}</p>`:''}</article>`).join('')}
/* a plain https:// address is a link; [Button text](https://…) (made by the admin's "Add link" button) is a tappable button */
const linkify3=t=>t.replace(/\[([^\]\n]{1,60})\]\((https:\/\/[^\s<>"')]+)\)|https:\/\/[^\s<>"']+/g,(m,l,u)=>l?`<a class="ab" href="${u}" target="_blank" rel="noopener noreferrer">${ic('share',15)}${l}</a>`:`<a href="${m}" target="_blank" rel="noopener noreferrer">${m}</a>`);

/* ================= TOOLS (run on the phone; nothing is sent) ================= */
const FC=2*Math.PI*100,FM=2*Math.PI*28;
const FTK=()=>new Date().toDateString(),FTS=lsGet('cbt_v3_focus',{});const FT={total:25*60,left:25*60,run:false,done:FTS.d===FTK()?FTS.n||0:0,min:FTS.d===FTK()?FTS.m||0:0,iv:null};const ftSave=()=>lsSet('cbt_v3_focus',{d:FTK(),n:FT.done,m:FT.min});
const cdDays=()=>{let c=null;try{c=cdGet()}catch(e){}return c?Math.max(0,Math.floor((new Date(c.date)-Date.now())/DAY)):'Set'};
const mmss=s=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
function ftPaint(){const f=FT.left/FT.total;
  $$('[data-ft="t"]').forEach(e=>e.textContent=mmss(FT.left));$$('[data-ft="s"]').forEach(e=>e.textContent=FT.run?'Focus time':FT.left<FT.total?'Paused':'Ready');
  const pg=$('#ftPg');pg&&(pg.style.strokeDashoffset=(FC*f).toFixed(1));const pm=$('#ftMini');pm&&(pm.style.strokeDashoffset=(FM*f).toFixed(1));
  $$('[data-ft="go"]').forEach(b=>b.innerHTML=FT.run?ic('pause',16)+'Pause':ic('play',15)+(FT.left<FT.total?'Resume':'Start'));
  $$('[data-ft="done"]').forEach(e=>e.textContent=FT.done);$$('[data-ft="min"]').forEach(e=>e.textContent=FT.min);
  $$('[data-ftp]').forEach(b=>{b.classList.toggle('on',+b.dataset.ftp*60===FT.total);b.disabled=FT.run})}
A.ftGo=()=>{if(FT.run){FT.run=false;clearInterval(FT.iv)}else{FT.run=true;FT.iv=setInterval(()=>{FT.left--;if(FT.left<=0){clearInterval(FT.iv);FT.run=false;FT.done++;FT.min+=FT.total/60;ftSave();FT.left=FT.total;toast3('Session done. Take a 5 minute break.')}ftPaint()},1000)}ftPaint()};
A.ftReset=()=>{clearInterval(FT.iv);FT.run=false;FT.left=FT.total;ftPaint()};
A.ftPre=el=>{if(FT.run)return;FT.total=FT.left=+el.dataset.ftp*60;ftPaint()};
function focusView(){return {t:'Focus timer',s:'Study without breaks, then rest',html:()=>`<div class="hero ftimer">
  <div class="big-ring"><svg viewBox="0 0 220 220"><circle class="tr" cx="110" cy="110" r="100"/><circle class="pg" id="ftPg" cx="110" cy="110" r="100" stroke-dasharray="${FC.toFixed(1)}"/></svg><div><b data-ft="t"></b><small class="mut" data-ft="s"></small></div></div>
  <div class="pre">${[25,50,90].map(m=>`<button data-a="ftPre" data-ftp="${m}">${m} min</button>`).join('')}</div>
  <div class="g2"><button class="btn onhero ghost" data-a="ftReset">${ic('hist',16)}Reset</button><button class="btn onhero" data-a="ftGo" data-ft="go"></button></div>
  <div class="kv" style="border-top:1px solid var(--heroLine);padding-top:14px"><div><small>Sessions today</small><b data-ft="done"></b></div><div><small>Minutes focused</small><b data-ft="min"></b></div><div><small>Day streak</small><b>${stats(allRes()).streak}</b></div></div></div>
  <div class="card p"><div class="stack" style="gap:8px"><b style="font-size:15px">How it works</b><p class="mut" style="font-size:13.5px">Pick a length and start. Keep the phone face down until the ring empties. Every finished session counts towards your study hours in Analytics.</p></div></div>`,after:ftPaint}}
const TOOLS={
 study:[['focus','timer','Focus timer','Timed study sessions'],['planner','cal','Study tracker','Your weekly plan and tasks'],['cd','target','Exam countdown','Days to your exam']],
 exam:[['marks','calc','Marks calculator','+4 / −1 scoring'],['rank','medal','NEET rank estimator','Marks to an expected rank'],['pct','percent','JEE percentile to rank','Estimate your JEE Main rank']],
 sci:[['lab3d','layers','3D Lab','Models for every chapter'],['ptable','atom','Periodic table','Full chapter, trends, 3D'],['sci','sigma','Scientific calculator','sin, log, powers'],['conv','ruler','Unit converter','SI and common units'],['const','list','Physical constants','Values for numericals']]};
function toolTile(t){const v={planner:`<b>${weekItems(TI()).length}</b>tests today`,cd:`<b>${cdDays()}</b>${typeof cdDays()==='number'?'days left':'your exam date'}`,marks:`<b>${MK.c*4-MK.w}</b>last score`,rank:'Sample curve',pct:'Simple formula',ptable:'118 elements',lab3d:'88 models',sci:'Degrees or radians',conv:'6 categories',const:'16 constants'}[t[0]]||'';
  return `<button class="card tl" data-a="tool" data-k="${t[0]}"><span class="ti g">${ic(t[1],21)}</span><span><b>${t[2]}</b><small>${t[3]}</small></span><span class="v">${v}</span></button>`}
VIEW.tools=()=>`<div class="pt"><div><h1>Tools</h1><p>Helpers for study, exams and numericals</p></div></div>
  <button class="hero ftile tap" data-a="tool" data-k="focus"><span class="mini"><svg viewBox="0 0 62 62"><circle class="tr" cx="31" cy="31" r="28"/><circle class="pg" id="ftMini" cx="31" cy="31" r="28" stroke-dasharray="${FM.toFixed(1)}"/></svg><span data-ft="t"></span></span>
   <span><b>Focus timer</b><small class="mut">Today: <span data-ft="done"></span> done, <span data-ft="min"></span> min focused</small></span><span class="btn sm onhero">${ic('play',14)}Open</span></button>
  ${[['study','Study'],['exam','Exam'],['sci','Science']].map(([k,h])=>`<section class="sec"><div class="sh"><h2>${h}</h2><span class="aside">${TOOLS[k].length} tools</span></div><div class="tg">${TOOLS[k].filter(t=>t[0]!=='focus').map(toolTile).join('')}</div></section>`).join('')}`;
AFTER.tools=ftPaint;
A.tool=el=>{const k=el.dataset.k;({focus:()=>push(focusView()),planner:A.oldTracker,cd:A.cdEdit,marks:()=>push(marksView()),rank:()=>push(rankView()),pct:()=>push(pctView()),ptable:()=>openF('ptable'),lab3d:()=>openF('lab3d'),sci:()=>push(sciView()),conv:()=>push(convView()),const:()=>push(constView())}[k])()};

/* marks calculator */
const MKP={NEET:{n:180,r:4,w:1},'JEE Main':{n:75,r:4,w:1},Custom:{n:100,r:4,w:1}};
const MK=lsGet('cbt_v3_mk',null)||{ex:'NEET',c:132,w:24};
function marksView(){return {t:'Marks calculator',s:'Right +4, wrong −1',html:()=>{const p=MKP[MK.ex],c=Math.min(MK.c,p.n),w=Math.min(MK.w,p.n-c),sk=p.n-c-w,sc=c*p.r-w*p.w,acc=c+w?Math.round(c*100/(c+w)):0;
  return `<div class="hero p stack"><span class="tag gold">Your score</span><div class="big"><b>${sc}</b><span>/ ${p.n*p.r} marks</span></div><span class="bar"><i style="--p:${Math.max(0,sc/(p.n*p.r)).toFixed(3)}"></i></span>
   <div class="kv"><div><small>Not attempted</small><b>${sk}</b></div><div><small>Accuracy</small><b>${acc}%</b></div><div><small>Lost to minus</small><b>−${w*p.w}</b></div></div></div>
  <div class="card rows"><div class="bf"><h3>Exam</h3><div class="chips wrap">${Object.keys(MKP).map(k=>`<button class="${k===MK.ex?'on':''}" data-a="mkEx" data-v="${k}">${k}</button>`).join('')}</div></div>
   <div class="bf"><h3>Correct answers <span>out of ${p.n}</span></h3><div class="stp"><button data-a="mk" data-v="c,-1" aria-label="One less">−</button><output>${c}</output><button data-a="mk" data-v="c,1" aria-label="One more">+</button><button class="btn sm ghost" data-a="mk" data-v="c,10">+10</button></div></div>
   <div class="bf"><h3>Wrong answers</h3><div class="stp"><button data-a="mk" data-v="w,-1" aria-label="One less">−</button><output>${w}</output><button data-a="mk" data-v="w,1" aria-label="One more">+</button><button class="btn sm ghost" data-a="mk" data-v="w,5">+5</button></div></div></div>`}}}
A.mkEx=el=>{MK.ex=el.dataset.v;const p=MKP[MK.ex];MK.c=Math.min(MK.c,p.n);MK.w=Math.min(MK.w,p.n-MK.c);redraw()};
A.mk=el=>{const [k,d]=el.dataset.v.split(','),p=MKP[MK.ex],o=k==='c'?MK.w:MK.c;MK[k]=Math.max(0,Math.min(p.n-o,MK[k]+ +d));lsSet('cbt_v3_mk',MK);redraw()};

/* NEET rank estimator: sample curve, clearly labelled */
const CURVE=[[720,1],[700,150],[680,1500],[650,6000],[620,14000],[600,22000],[550,52000],[500,95000],[450,150000],[400,220000],[350,310000],[300,420000],[250,560000],[200,750000],[150,1000000],[100,1400000],[0,2200000]];
let RK=560;
function rankOf(m){for(let i=0;i<CURVE.length-1;i++){const [m1,r1]=CURVE[i],[m2,r2]=CURVE[i+1];if(m<=m1&&m>=m2){const t=(m1-m)/(m1-m2);return Math.round(Math.exp(Math.log(r1)+t*(Math.log(r2)-Math.log(r1))))}}return 2200000}
function rankView(){return {t:'NEET rank estimator',s:'Marks to an expected All India rank',html:()=>{const r=rankOf(RK),lo=Math.max(1,Math.round(r*.85)),hi=Math.round(r*1.18),pc=(100*(1-r/2200000)).toFixed(2);
  return `<div class="hero p stack"><span class="tag gold">Expected rank for ${RK} marks</span><div class="big"><b>${fmtN(lo)}</b><span>to ${fmtN(hi)}</span></div><div class="kv two"><div><small>Percentile</small><b>${pc}</b></div><div><small>Students ahead</small><b>${fmtN(Math.max(0,r-1))}</b></div></div></div>
  <div class="card p stack"><div class="bf" style="padding:0;border:0"><h3>Your marks <span>out of 720</span></h3><input class="rng" type="range" min="0" max="720" step="1" value="${RK}" id="rkIn" aria-label="Marks out of 720"><div class="stp"><button data-a="rk" data-v="-10" aria-label="10 less">−</button><output>${RK}</output><button data-a="rk" data-v="10" aria-label="10 more">+</button></div></div>
   <p class="hint">This preview uses a sample curve of about 22 lakh students. The real tool will use Aspiron's own data from past NEET results.</p></div>`},after:()=>{const r=$('#rkIn');r.oninput=()=>{RK=+r.value;const y=$('#scrB').scrollTop;redraw();$('#scrB').scrollTop=y;$('#rkIn').focus()}}}}
A.rk=el=>{RK=Math.max(0,Math.min(720,RK+ +el.dataset.v));redraw()};

/* JEE percentile to rank: rank = (100 - percentile) x candidates / 100 */
const PC={p:97.5,n:1250000};
function pctView(){return {t:'JEE percentile to rank',s:'Estimate your JEE Main rank',html:()=>{const r=Math.max(1,Math.round((100-PC.p)*PC.n/100));
  return `<div class="hero p stack"><span class="tag gold">Expected rank</span><div class="big"><b>${fmtN(r)}</b><span>at ${PC.p} percentile</span></div><p class="mut" style="font-size:13px">Rank ≈ (100 − percentile) × candidates ÷ 100</p></div>
  <div class="card form"><label for="pcP">Your percentile<input class="inp" id="pcP" type="number" inputmode="decimal" min="0" max="100" step="0.01" value="${PC.p}"></label><label for="pcN">Candidates who took the exam<input class="inp" id="pcN" type="number" inputmode="numeric" min="1000" step="1000" value="${PC.n}"></label>
  <p class="hint">Change the number of candidates when NTA publishes it. The default is a round sample figure.</p></div>`},
  after:()=>{const p=$('#pcP'),n=$('#pcN');const up=()=>{PC.p=Math.max(0,Math.min(100,+p.value||0));PC.n=Math.max(1000,+n.value||1000);const b=document.querySelector('#scrB .big');b.querySelector('b').textContent=fmtN(Math.max(1,Math.round((100-PC.p)*PC.n/100)));b.querySelector('span').textContent=`at ${PC.p} percentile`};p.oninput=up;n.oninput=up}}}

/* periodic table: a full study tool in its own files (ptable-data.js, ptable-notes.js, ptable.js), fetched the first
   time it is opened so the app itself stays light. ?v= lets the service worker keep them for offline use. */
const PTV=1;let ptLoad=null;
const PTAPI={A,push,redraw,openSheet,ic,toast3,RM,lsGet,lsSet,back,get $(){return $},get $$(){return $$},get esc3(){return esc3},get root(){return root},
  replaceTop(v){if(!STK.length)return;const o=STK[STK.length-1];o&&o.leave&&o.leave();STK[STK.length-1]=v;drawScr('');$('#scrB').scrollTop=0}};
function ptFiles(){return ptLoad||(ptLoad=['ptable-data.js','ptable-notes.js','ptable.js'].reduce((p,f)=>p.then(()=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=f+'?v='+PTV;s.onload=ok;s.onerror=()=>{s.parentNode&&s.parentNode.removeChild(s);no()};document.head.appendChild(s)})),Promise.resolve()).then(()=>{if(!window.__ptView)throw 0}).catch(e=>{ptLoad=null;throw e}))}
function ptView(){if(window.__ptView)return window.__ptView(PTAPI);
  const v={t:'Periodic table',s:'Loading',html:()=>'<div class="card sk" style="height:340px"></div>'};
  ptFiles().then(()=>{const i=STK.indexOf(v);if(i<0)return;STK[i]=window.__ptView(PTAPI);if(i===STK.length-1)redraw()},
    ()=>{const i=STK.indexOf(v);if(i<0)return;v.s='';v.html=()=>`<div class="card empty"><span class="ti">${ic('wifiOff',26)}</span><b>Could not load the periodic table</b><p>Check your internet connection and try again.</p><button class="btn" data-a="ptRetry">Try again</button></div>`;if(i===STK.length-1)redraw()});
  return v}
A.ptRetry=()=>{if(!STK.length)return;STK[STK.length-1]=ptView();redraw()};

/* 3D Lab: a separate full-screen app in its own files (lab3d-models.js, lab3d.js), fetched the first time it is opened.
   It keeps its own pages and Back button. Everyone can open it; the plan decides what is unlocked inside (Ultra = all). */
const L3V=5;let l3Load=null;
function l3Files(){return l3Load||(l3Load=['lab3d-models.js','lab3d.js'].reduce((p,f)=>p.then(()=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=f+'?v='+L3V;s.onload=ok;s.onerror=()=>{s.parentNode&&s.parentNode.removeChild(s);no()};document.head.appendChild(s)})),Promise.resolve()).then(()=>{if(!window.__lab3d)throw 0}).catch(e=>{l3Load=null;throw e}))}
function openLab(){closeLayer();settled(()=>{if(!window.__lab3d)toast3('Opening 3D Lab…');
  Promise.resolve().then(()=>planMine()).catch(()=>{}).then(()=>l3Files()).then(()=>window.__lab3d.open({plan:myPlan(),theme:l3Theme(),cat:myCat(),goals:GOALS.map(g=>({k:g.k,t:g.t,cls:g.cls.slice()})),saveCat:l3SaveCat,onClose:l3Closed,upgrade:()=>A.lbrUp({dataset:{k:'ultra'}})}),()=>toast3('Could not open 3D Lab. Check your internet connection and try again.'))})}
A.lab3d=()=>{hap(6);openLab()};
/* the Lab follows the app's theme: the same colour tokens and font as the app itself */
const L3VARS=Object.values(TK).concat(['--heroTx','--heroMut','--heroLine','--r','--f','--ease','--out','--spring']);
/* the Lab's filter is the student's goal: a change there is saved like the goal picker does, and the app redraws once the Lab closes */
let l3Dirty=false;
function l3SaveCat(e,c){const g=goalOf(e);if(!g||!g.cls.includes(c))return false;try{pfSave(Object.assign({},stuProf(),{cls:c,exam:g.k}));if(typeof pfHdr==='function')pfHdr()}catch(x){return false}
  if(typeof PFD!=='undefined'&&PFD){PFD.cls=c;PFD.exam=g.k}TQ.all=false;l3Dirty=true;return true}
function l3Closed(){if(!l3Dirty)return;l3Dirty=false;try{if(STK.length)STALE3=true;else{if(S.tab==='test')drawT();softRender()}}catch(x){}}
function l3Theme(){try{const cs=getComputedStyle($('#app3')),o={};L3VARS.forEach(k=>{const v=cs.getPropertyValue(k).trim();if(v)o[k]=v});return {vars:o,mode:host.dataset.mode||'light'}}catch(e){return null}}

/* scientific calculator */
const CAL={ex:'',res:'0',deg:true};
function evalExpr(src,deg){const s=src.replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-');let i=0;const tk=[];
  while(i<s.length){const c=s[i];if(/\s/.test(c)){i++;continue}if(/[0-9.]/.test(c)){let j=i;while(j<s.length&&/[0-9.]/.test(s[j]))j++;tk.push({n:parseFloat(s.slice(i,j))});i=j;continue}
   const fn=['sin','cos','tan','log','ln','√'].find(f=>s.startsWith(f,i));if(fn){tk.push({f:fn});i+=fn.length;continue}if(c==='π'){tk.push({n:Math.PI});i++;continue}if(c==='e'){tk.push({n:Math.E});i++;continue}
   if('+-*/^()'.includes(c)){tk.push({o:c});i++;continue}throw 0}
  let k=0;const peek=()=>tk[k],nx=()=>tk[k++];const ang=v=>deg?v*Math.PI/180:v;
  const F={sin:v=>Math.sin(ang(v)),cos:v=>Math.cos(ang(v)),tan:v=>Math.tan(ang(v)),log:Math.log10,ln:Math.log,'√':Math.sqrt};
  const startsPrimary=t=>t&&(t.n!=null||t.f||t.o==='(');
  function prim(){const t=nx();if(!t)throw 0;if(t.n!=null)return t.n;if(t.f)return F[t.f](unary());if(t.o==='('){const v=expr();if(peek()&&peek().o===')')nx();return v}throw 0}
  function pow(){let v=prim();if(peek()&&peek().o==='^'){nx();v=Math.pow(v,unary())}return v}
  function unary(){if(peek()&&peek().o==='-'){nx();return -unary()}if(peek()&&peek().o==='+'){nx();return unary()}return pow()}
  function term(){let v=unary();for(;;){const t=peek();if(t&&(t.o==='*'||t.o==='/')){nx();const r=unary();v=t.o==='*'?v*r:v/r}else if(startsPrimary(t))v*=unary();else return v}}
  function expr(){let v=term();for(;;){const t=peek();if(t&&(t.o==='+'||t.o==='-')){nx();const r=term();v=t.o==='+'?v+r:v-r}else return v}}
  const v=expr();if(k<tk.length)throw 0;return v}
const fmtR=v=>{if(!isFinite(v))return 'Not defined';const a=Math.abs(v);if(a!==0&&(a>=1e10||a<1e-6))return v.toExponential(6).replace(/\.?0+e/,'e');return String(+v.toPrecision(10))};
const KEYS=[['DEG','fn'],['sin','fn'],['cos','fn'],['tan','fn'],['AC','fn'],['log','fn'],['ln','fn'],['√','fn'],['^','ko'],['⌫','fn'],['7'],['8'],['9'],['('],[')'],['4'],['5'],['6'],['×','ko'],['÷','ko'],['1'],['2'],['3'],['+','ko'],['−','ko'],['0'],['.'],['π'],['e'],['=','eq']];
function sciView(){return {t:'Scientific calculator',s:CAL.deg?'Angles in degrees':'Angles in radians',html:()=>`<div class="hero cdisp"><small id="cEx">${esc3(CAL.ex)||'&nbsp;'}</small><b id="cRes">${esc3(CAL.res)}</b></div>
  <div class="keys">${KEYS.map(k=>`<button class="${k[1]||''}" data-a="key" data-k="${k[0]}" aria-label="${k[0]==='⌫'?'Delete':k[0]}">${k[0]==='DEG'?(CAL.deg?'DEG':'RAD'):k[0]}</button>`).join('')}</div>`}}
A.key=el=>{const k=el.dataset.k;
  if(k==='AC'){CAL.ex='';CAL.res='0'}else if(k==='⌫'){CAL.ex=CAL.ex.replace(/(sin|cos|tan|log|ln)$|.$/,'')}else if(k==='DEG'){CAL.deg=!CAL.deg;$('#scrS').textContent=CAL.deg?'Angles in degrees':'Angles in radians';el.textContent=CAL.deg?'DEG':'RAD'}
  else if(k==='='){try{CAL.res=fmtR(evalExpr(CAL.ex,CAL.deg))}catch(x){CAL.res='Check the expression'}}else{CAL.ex+=['sin','cos','tan','log','ln','√'].includes(k)?k+'(':k;try{CAL.res=fmtR(evalExpr(CAL.ex,CAL.deg))}catch(x){}}
  $('#cEx').innerHTML=esc3(CAL.ex)||'&nbsp;';$('#cRes').textContent=CAL.res};

/* unit converter */
const UNITS={Length:{m:1,cm:.01,mm:.001,km:1000,'µm':1e-6,nm:1e-9,'Å':1e-10,inch:.0254,ft:.3048},Mass:{kg:1,g:1e-3,mg:1e-6,u:1.66054e-27,lb:.453592},Energy:{J:1,kJ:1e3,cal:4.184,kcal:4184,eV:1.602177e-19,kWh:3.6e6,erg:1e-7},Pressure:{Pa:1,kPa:1e3,bar:1e5,atm:101325,mmHg:133.322,torr:133.322},Time:{s:1,min:60,h:3600,day:86400,year:3.156e7},Temperature:{'°C':1,'°F':1,K:1}};
const CV={cat:'Length',v:1,from:'m',to:'cm'};
function convVal(){const {cat,v,from,to}=CV;if(cat==='Temperature'){const c=from==='°C'?v:from==='°F'?(v-32)*5/9:v-273.15;return to==='°C'?c:to==='°F'?c*9/5+32:c+273.15}return v*UNITS[cat][from]/UNITS[cat][to]}
function convView(){return {t:'Unit converter',s:CV.cat,html:()=>{const U=Object.keys(UNITS[CV.cat]),opt=s=>U.map(u=>`<option${u===s?' selected':''}>${u}</option>`).join('');
  return `<div class="chips">${Object.keys(UNITS).map(c=>`<button class="${c===CV.cat?'on':''}" data-a="cvCat" data-v="${c}">${c}</button>`).join('')}</div>
  <div class="card form"><label for="cvV">Value<input class="inp" id="cvV" type="number" inputmode="decimal" value="${CV.v}"></label>
   <div class="conv"><select class="sel" id="cvF" aria-label="From unit">${opt(CV.from)}</select><button class="sw2b" data-a="cvSwap" aria-label="Swap units">${ic('swap',18)}</button><select class="sel" id="cvT" aria-label="To unit">${opt(CV.to)}</select></div></div>
  <div class="hero out"><small class="mut">${esc3(String(CV.v))} ${CV.from} equals</small><b id="cvOut">${fmtR(convVal())} ${CV.to}</b></div>`},
  after:()=>{const v=$('#cvV'),f=$('#cvF'),t=$('#cvT');const up=()=>{CV.v=+v.value||0;CV.from=f.value;CV.to=t.value;$('#cvOut').textContent=`${fmtR(convVal())} ${CV.to}`;$('#cvOut').previousElementSibling.textContent=`${CV.v} ${CV.from} equals`};v.oninput=up;f.onchange=up;t.onchange=up}}}
A.cvCat=el=>{CV.cat=el.dataset.v;const U=Object.keys(UNITS[CV.cat]);CV.from=U[0];CV.to=U[1];$('#scrS').textContent=CV.cat;redraw()};
A.cvSwap=()=>{[CV.from,CV.to]=[CV.to,CV.from];redraw()};

/* constants */
const CONST=[['Speed of light','c','2.998 × 10⁸','m/s'],['Planck constant','h','6.626 × 10⁻³⁴','J s'],['Gravitational constant','G','6.674 × 10⁻¹¹','N m² kg⁻²'],['Elementary charge','e','1.602 × 10⁻¹⁹','C'],['Electron mass','mₑ','9.109 × 10⁻³¹','kg'],['Proton mass','mₚ','1.673 × 10⁻²⁷','kg'],['Avogadro constant','Nₐ','6.022 × 10²³','mol⁻¹'],['Gas constant','R','8.314','J mol⁻¹ K⁻¹'],['Boltzmann constant','k','1.381 × 10⁻²³','J K⁻¹'],['Permittivity of free space','ε₀','8.854 × 10⁻¹²','F m⁻¹'],['Permeability of free space','μ₀','4π × 10⁻⁷','T m A⁻¹'],['Acceleration due to gravity','g','9.8','m s⁻²'],['Atomic mass unit','u','1.661 × 10⁻²⁷','kg'],['Faraday constant','F','96485','C mol⁻¹'],['Rydberg constant','R∞','1.097 × 10⁷','m⁻¹'],['Stefan–Boltzmann constant','σ','5.670 × 10⁻⁸','W m⁻² K⁻⁴']];
function constView(){return {t:'Physical constants',s:'Tap a value to copy it',html:()=>`<div class="card rows">${CONST.map(c=>`<button class="row" data-a="copy" data-v="${c[1]} = ${c[2]} ${c[3]}"><span class="ti g" style="font-weight:600;font-size:15px">${c[1]}</span><span><b>${c[0]}</b><small class="num">${c[2]} ${c[3]}</small></span>${ic('copy',17)}</button>`).join('')}</div>`}}

/* ================= LIBRARY: the classic study features, organised; parts not built yet say so ================= */
const LQ={q:''};
const bmCount=()=>{try{return BM?BM.size:0}catch(e){return 0}};
const pdfCount=()=>{try{return PDFS?Object.keys(PDFS).length:null}catch(e){return null}};
const LMOD=[
 {k:'gen',f:'gen',h:'#/gen',ic:'spark',t:'Test generator',d:'Build your own test from the chapters and topics you choose, then take it like a real test.',tags:['NEET or JEE','Chapters and topics','Your own timing'],cta:'Create a test',grp:'practice'},
 {k:'qb',f:'qb',h:'#/qb',ic:'qb',t:'Question bank',d:'Practice by subject, chapter and topic. Questions you have already done are skipped.',tags:['Subject, chapter, topic','Instant check','Solutions'],cta:'Start practising',grp:'practice'},
 {k:'pyq',f:'pyq',h:'#/pyq',ic:'pyq',t:'PYQ Analyzer',d:'Real NEET previous year questions: which chapters come most, year-wise trends, and practice with solutions.',tags:['Chapter weightage','Year-wise trends','Practice + solutions'],cta:'Open PYQ Analyzer',grp:'practice'},
 {k:'m',h:'#/m',ic:'pen',t:'Mistake notebook',d:'Every question you got wrong, ready to practise again.',grp:'revise'},
 {k:'b',h:'#/b',ic:'bookmark',t:'Saved questions',d:'Questions you bookmarked during tests.',grp:'revise',n:bmCount},
 {k:'dbt',h:'#/doubts',ic:'doubt',t:'My doubts',d:'Your doubts on test questions and the answers.',grp:'revise'},
 {k:'notes',h:'#/notes',ic:'file',t:'Notes & PDFs',d:'Notes and PDFs added to your test series.',grp:'material',n:pdfCount},
 {k:'trk',h:'#/trk',ic:'cal',t:'Study tracker',d:'Your weekly plan, tasks and study hours.',grp:'material'}];
const LULTRA=[['target','Question practice','Topic-wise sets by level','qb'],['cards','Flash cards','Quick revision with flip cards','flash'],['atom','3D models','Molecules, cells, fields and waves in 3D','lab3d']];
const LSOON=[['book','Books and NCERT reader','Read NCERT and reference books inside the app'],['pen','Handwritten notes and DPPs','Chapter-wise notes and daily practice problems'],['dl','Download manager','Save permitted material for offline reading']];
/* v91: the student's plan and what is left of each feature. The server decides (supabase_v91_plan_access.sql);
   while the owner keeps the locks off, everything stays open and the Library only shows the plan of each feature. */
const PLN={d:null,busy:null,off:false,at:0,who:''};
function planMine(force){const who=(typeof AUTH!=='undefined'&&AUTH&&AUTH.mobile)||'';if(who!==PLN.who){PLN.d=null;PLN.off=false;PLN.who=who;force=true}
  if(PLN.busy)return PLN.busy;if(!force&&(PLN.off||(PLN.d&&Date.now()-PLN.at<300000)))return Promise.resolve(PLN.d);if(!who)return Promise.resolve(null);
  PLN.busy=rpc('cbt_my_plan',{}).then(r=>{if(r&&r.ok&&r.v91){PLN.d=r;PLN.at=Date.now()}else if(r&&r.status===404)PLN.off=true}).catch(()=>{}).finally(()=>{PLN.busy=null});return PLN.busy}
const plFeat=k=>(PLN.d&&(PLN.d.feats||[]).find(f=>f.key===k))||null;
const PERW={day:'today',month:'this month',total:''};
const plName=k=>{const t=plTitle(k);return t===k?k.charAt(0).toUpperCase()+k.slice(1):t};
/* open (no v91) | pre (not in the plan, locks off) | unl | left | lock | out */
function plAcc(k){const f=plFeat(k);if(!f)return {s:'open'};const on=!!PLN.d.enforce;
  if(f.lim===-1)return {s:'unl',f};if(f.lim===0)return {s:on?'lock':'pre',f};
  const left=Math.max(0,f.lim-f.used);return {s:left?'left':on?'out':'pre',f,left}}
function lbrMeter(a,hero){const f=a.f;if(!f)return '';const per=PERW[f.period]||'';
  if(a.s==='unl')return `<div class="lbr-m"><span>${ic('check',14)}Unlimited in your plan</span></div>`;
  if(a.s==='left')return `<div class="lbr-m"><span class="lbr-t"><b>${a.left}</b> of ${f.lim} ${esc3(f.unit)} left${per?' '+per:''}</span><i style="--p:${(a.left/f.lim).toFixed(2)}"></i></div>`;
  if(a.s==='pre')return `<div class="lbr-m"><span>${ic('gift',14)}Open to everyone for now</span></div>`;
  if(a.s==='lock')return `<div class="lbr-m lbr-lk"><span>${ic('lock',14)}Comes with ${esc3(plName(f.need||f.min))}</span></div>`;
  return `<div class="lbr-m lbr-lk"><span>${ic('lock',14)}You used all ${f.lim} ${esc3(f.unit)}${per?' '+per:''}</span><i style="--p:0"></i></div>`}
const lbrTag=f=>f&&f.min&&f.min!=='free'&&f.min!=='basic'?`<span class="lbr-tag k-${f.min}">${esc3(plName(f.min))}</span>`:'';
function lbrPlan(){const d=PLN.d;if(!d)return '';const p=d.plan,till=d.ends_at?new Date(d.ends_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'';
  const sub=p==='ultra'?'Everything is unlocked':p==='pro'?'Ultra adds unlimited tests and more':p==='basic'?'Your test series. Pro adds the practice tools':'Question bank, PYQ and Test generator come with Pro';
  return `<section class="hero lbr-p"><div><small>YOUR PLAN</small><b>${esc3(plName(p))}</b><span>${sub}${till?` · till ${till}`:''}</span></div>${p!=='ultra'?`<button class="btn onhero sm" data-a="lbrUp" data-k="${p==='pro'?'ultra':'pro'}">${ic('crown',15)}${p==='pro'?'Go Ultra':'Upgrade'}</button>`:''}</section>`}
function libHome(){const P=LMOD.filter(m=>m.grp==='practice'),R=LMOD.filter(m=>m.grp!=='practice');
  return `${lbrPlan()}<section class="sec"><div class="sh"><h2>Practice</h2><span class="aside">Uses the Aspiron question bank</span></div><div class="list">${P.map((m,i)=>{const a=plAcc(m.f),lk=a.s==='lock'||a.s==='out',f=a.f;
    return `<article class="${i?'card':'hero'} pm"><div class="pm-h"><span class="ti${i?' g':''}" ${i?'':'style="background:rgba(255,255,255,.1);color:var(--heroTx)"'}>${ic(m.ic,22)}</span><div><b>${m.t}${lbrTag(f)}</b><small>${m.d}</small></div></div>${f?lbrMeter(a):`<div class="inc">${m.tags.map(t=>`<span>${t}</span>`).join('')}</div>`}
    ${lk?`<button class="btn gold blk" data-a="lbrUp" data-k="${esc3(f.need||f.min||'pro')}">${ic('crown',16)}Upgrade to ${esc3(plName(f.need||f.min||'pro'))}</button>`:`<button class="btn ${i?'ghost':'onhero'} blk" data-a="lmod" data-h="${m.h}">${m.cta}</button>`}</article>`}).join('')}</div></section>
  <section class="sec"><div class="sh"><h2>Revise and track</h2></div><div class="card rows">${R.map(m=>{const n=m.n?m.n():null;return `<button class="row" data-a="lmod" data-h="${m.h}"><span class="ti g">${ic(m.ic,20)}</span><span><b>${m.t}</b><small>${m.d}</small></span>${n?`<span class="badge n">${n}</span>`:ic('right',18)}</button>`}).join('')}</div></section>
  <section class="sec"><div class="sh"><h2>With Ultra</h2><span class="aside">Open to try</span></div><div class="lgrid">${LULTRA.map(s=>s[3]?`<button class="card lt lbr-u tap" data-a="f" data-k="${s[3]}"><span class="ti g">${ic(s[0],20)}</span><div><b style="font-size:15px">${s[1]}</b><small>${s[2]}</small></div><span class="n"><span class="lbr-tag k-ultra">Ultra</span><span>Open</span></span></button>`:`<div class="card lt lbr-u"><span class="ti">${ic(s[0],20)}</span><div><b style="font-size:15px">${s[1]}</b><small>${s[2]}</small></div><span class="n"><span class="lbr-tag k-ultra">Ultra</span><span>Soon</span></span></div>`).join('')}</div></section>
  <section class="sec"><div class="sh"><h2>Coming soon</h2><span class="aside">Being built</span></div><div class="card rows">${LSOON.map(s=>`<div class="row"><span class="ti">${ic(s[0],20)}</span><span><b>${s[1]}</b><small>${s[2]}</small></span><span class="badge pro">Soon</span></div>`).join('')}</div></section>`}
function libResults(){const w=LQ.q.toLowerCase().trim(),SO=LULTRA.concat(LSOON);const M=LMOD.filter(m=>(m.t+' '+m.d).toLowerCase().includes(w)),S2=SO.filter(s=>(s[1]+' '+s[2]).toLowerCase().includes(w));
  return `<section class="sec"><div class="sh"><h2>${M.length+S2.length} ${M.length+S2.length===1?'result':'results'}</h2><button class="lnk" data-a="lqClear">Clear</button></div>
  ${M.length?`<div class="card rows">${M.map(m=>`<button class="row" data-a="lmod" data-h="${m.h}"><span class="ti g">${ic(m.ic,20)}</span><span><b>${m.t}${lbrTag(plFeat(m.f))}</b><small>${m.d}</small></span>${ic('right',18)}</button>`).join('')}</div>`:''}
  ${S2.length?`<div class="card rows">${S2.map(s=>s[3]?`<button class="row" data-a="${s[3]}"><span class="ti g">${ic(s[0],20)}</span><span><b>${s[1]}</b><small>${s[2]}</small></span>${ic('right',18)}</button>`:`<div class="row"><span class="ti">${ic(s[0],20)}</span><span><b>${s[1]}</b><small>Coming soon</small></span><span></span></div>`).join('')}</div>`:''}
  ${M.length+S2.length?'':`<div class="card empty"><span class="ti">${ic('search',22)}</span><b>Nothing found</b><p>Try “questions”, “PYQ”, “notes” or “mistakes”.</p></div>`}</section>`}
VIEW.lib=()=>`<div class="pt"><div><h1>Library</h1><p>Practice, revision and study material</p></div></div>
  <div class="search"><label class="sbox">${ic('search',19)}<input id="lq" type="search" autocomplete="off" placeholder="Search practice, notes or questions" value="${esc3(LQ.q)}" aria-label="Search the library"><button class="clr" data-a="lqClear" aria-label="Clear search"${LQ.q?'':' hidden'}>${ic('x',17)}</button></label></div>
  <div id="lBody" class="stack" style="gap:var(--gap)">${LQ.q.trim()?libResults():libHome()}</div>`;
function drawL(){const b=$('#lBody');if(!b)return;b.innerHTML=LQ.q.trim()?libResults():libHome();$('[data-a="lqClear"]').hidden=!LQ.q}
AFTER.lib=()=>{const q=$('#lq');q.addEventListener('input',()=>{LQ.q=q.value;drawL()});planLoad().then(()=>planMine(true)).then(()=>{if(S.tab==='lib'&&!LQ.q)drawL()}).catch(()=>{});try{if(typeof loadPdfs==='function'&&pdfCount()===null)loadPdfs().then(()=>{if(S.tab==='lib'&&!LQ.q)drawL()})}catch(e){}};
A.lbrUp=el=>{const k=el.dataset.k;planLoad().then(()=>{if(PL3.d)openUpgrade(k);else upgOld()})};
A.lqClear=()=>{LQ.q='';const q=$('#lq');if(q)q.value='';drawL()};
A.lmod=el=>{const h=el.dataset.h,k={'#/b':'saved','#/m':'mistakes','#/notes':'notes','#/qb':'qb','#/gen':'gen','#/pyq':'pyq','#/doubts':'doubts','#/trk':'tracker'}[h];if(!(k&&openF(k)))oldHash(h)};

/* ================= ANALYTICS: from the student's own results (cbt_catalog.results) ================= */
const AN={per:'all',chart:'marks',table:false};
const PERS=[['7d','7 days'],['30d','30 days'],['month','This month'],['all','All time']];
const allRes=()=>(C().results||[]).slice().sort((a,b)=>(a.at||0)-(b.at||0));
function resIn(){const L=allRes(),t=nowMs();if(AN.per==='all')return L;if(AN.per==='month'){const d=new Date(t);d.setDate(1);d.setHours(0,0,0,0);return L.filter(r=>r.at>=d.getTime())}const days=AN.per==='7d'?7:30;return L.filter(r=>t-r.at<=days*DAY)}
const pctOf=r=>r.max?Math.max(0,Math.round(r.score*100/r.max)):0;
const accOf=r=>(r.correct+r.wrong)?Math.round(r.correct*100/(r.correct+r.wrong)):0;
const titleOf=r=>{const t=tOf(r.test_id);return t?t.title:'Test'};
const stats=R=>{try{return pstats(R)}catch(e){return {streak:0,week:[],tot:0,cor:0,acc:0,best:0,avg:0,n:R.length,lvl:'Beginner',badges:[],secs:0}}};
let vbId=0;
function vbars(pts,o){if(!pts.length)return `<div class="cempty">${o.empty||'No data in this period yet.'}</div>`;const id='vb'+(++vbId),mx=o.max||Math.max(1,...pts.map(p=>p.v));
  return `<div class="vb" id="${id}"><div class="vb-tip" aria-live="polite">${o.tip0||'Tap a bar to see its value.'}</div><div class="vb-plot" role="img" aria-label="${esc3(o.label)}">${pts.map((p,i)=>`<button class="vbar${p.hi?' hi':''}" style="--h:${(Math.max(.02,p.v/mx)*100).toFixed(1)}%" data-a="vb" data-c="${id}" data-t="${esc3(p.tip)}" aria-label="${esc3(p.tip.replace(/<[^>]+>/g,''))}"><em>${p.v}${o.unit||''}</em><i style="animation-delay:${(i*.04).toFixed(2)}s"></i></button>`).join('')}</div><div class="vb-x">${pts.map(p=>`<span>${p.l}</span>`).join('')}</div></div>`}
A.vb=el=>{const box=root.getElementById(el.dataset.c);box.querySelectorAll('.vbar').forEach(b=>b.classList.toggle('act',b===el));box.querySelector('.vb-tip').innerHTML=el.dataset.t};
const legend=items=>`<div class="lg">${items.map(i=>`<span><i style="background:${i[1]}"></i>${i[0]}${i[2]!=null?` <b>${i[2]}</b>`:''}</span>`).join('')}</div>`;
function heat(R){const days=84,end=day0(nowMs()),start=end-(days-1)*DAY,pad=(new Date(start).getDay()+6)%7,cnt={};R.forEach(r=>{const k=day0(r.at);cnt[k]=(cnt[k]||0)+1});const cells=[];
  for(let i=0;i<pad;i++)cells.push('<i style="visibility:hidden"></i>');
  for(let i=0;i<days;i++){const d=start+i*DAY,n=cnt[d]||0,l=n===0?'':n===1?'l2':n===2?'l3':'l4';cells.push(`<i class="${l}${d===end?' td':''}" title="${fD(d,{day:'numeric',month:'short'})}: ${n} test${n===1?'':'s'}"></i>`)}
  return `<div class="heat" role="img" aria-label="Tests taken per day over the last 12 weeks">${cells.join('')}</div><div class="hl2" style="justify-content:flex-end">Less <i style="background:var(--surface2)"></i><i style="background:color-mix(in srgb,var(--acc2) 55%,var(--surface2))"></i><i style="background:color-mix(in srgb,var(--acc2) 80%,var(--surface2))"></i><i style="background:var(--acc2)"></i> More</div>`}
const resPts=(R,f,u)=>R.slice(-10).map((r,i,a)=>({l:new Date(r.at).getDate()+'/'+(new Date(r.at).getMonth()+1),v:f(r),hi:i===a.length-1,tip:`${esc3(titleOf(r))}: <b>${f(r)}${u}</b>${u==='%'&&f===pctOf?` (${r.score} / ${r.max})`:''}`}));
const CHARTS={
 marks:['Test marks',()=>{const R=resIn();return {html:vbars(resPts(R,pctOf,'%'),{max:100,unit:'%',label:'Marks per test, latest 10',empty:'No tests in this period. Take a test to see it here.'}),rows:R.map(r=>[titleOf(r),`${r.score} / ${r.max} (${pctOf(r)}%)`])}}],
 acc:['Accuracy',()=>{const R=resIn();return {html:vbars(resPts(R,accOf,'%'),{max:100,unit:'%',label:'Accuracy per test, latest 10',empty:'No tests in this period.'}),rows:R.map(r=>[titleOf(r),accOf(r)+'%'])}}],
 week:['This week',()=>{const W=stats(allRes()).week||[];return {html:vbars(W.map((w,i)=>({l:w.l,v:w.n,hi:i===W.length-1,tip:`${w.l}: <b>${w.n}</b> test${w.n===1?'':'s'}`})),{label:'Tests per day this week',tip0:'Tests you took each day this week.'}),rows:W.map(w=>[w.l,w.n])}}],
 activity:['Activity',()=>{const R=allRes(),days=new Set(R.filter(r=>nowMs()-r.at<84*DAY).map(r=>day0(r.at))).size;return {html:heat(R),rows:[['Active days, last 12 weeks',`${days} of 84`],['Current streak',stats(R).streak+' days']]}}]};
/* ================= ANALYTICS, written again (v45) =================
   One page that answers: how am I doing, where do I lose marks, what should I do next.
   Everything is the student's own data: test results (cbt_catalog), subject split and time per question
   (cbt_insights), overall rank (cbt_overall), question-bank practice by chapter (cbt_qb_meta) and the mistake
   notebook counts (cbt_mistakes). Bars only: no line charts, no rings. Nothing is stored. */
const AX={t:0,ins:null,ov:null,qb:null,mk:null,tc:null,busy:false};
/* subject and chapter names from the syllabus (app25.js); an unknown id is shown as it is */
const anSN=s=>{try{return qbSub(s)}catch(e){return s||'Other'}},anCN=(s,c)=>{try{return qbChap(s,c)}catch(e){return c||'Other'}};
async function anLoad(force){if(AX.busy||(!force&&AX.t&&Date.now()-AX.t<90000))return;AX.busy=true;
  try{const [a,b,c,d,e]=await Promise.all([rpc('cbt_insights',{}),rpc('cbt_overall',{}),rpc('cbt_qb_meta',{}),rpc('cbt_mistakes',{p_offset:0,p_limit:1,p_kind:'all',p_sec:''}),rpc('cbt_test_chapters',{})]);
    if(a&&a.ok)AX.ins=a;if(b&&b.ok)AX.ov=b;if(c&&c.ok)AX.qb=c;if(d&&d.ok)AX.mk=d.counts||null;if(e&&e.ok)AX.tc=e;AX.t=Date.now()}catch(e){AX.t=Date.now()}
  AX.busy=false;if(S.tab==='stats'&&!scrOpen()){const x=$('#anLive');if(x){x.innerHTML=anLive();countUp(x)}}}
AFTER.stats=()=>{anLoad()};
const anTone=a=>a>=75?'ok':a>=50?'mid':'low';
const anBar=(p,tone)=>`<span class="ahb"><i class="${tone||''}" style="--p:${Math.max(0,Math.min(1,p)).toFixed(3)}"></i></span>`;
const anTime=s=>{s=Math.round(s||0);return s>=3600?(s/3600).toFixed(1)+' h':s>=60?Math.round(s/60)+' min':s+' s'};
const anSk=n=>Array.from({length:n},()=>'<div class="card sk" style="height:132px"></div>').join('');
const anSec=(t,aside,body)=>`<section class="sec an"><div class="sh"><h2>${t}</h2>${aside?`<span class="aside">${aside}</span>`:''}</div>${body}</section>`;
const anKpi=(l,v,u,sub)=>`<div class="card kp"><small>${l}</small><b>${v}${u?`<span class="u">${u}</span>`:''}</b>${sub?`<em>${sub}</em>`:''}</div>`;
/* the part that follows the period chips: key numbers and how the answers split */
function anPer(){const R=resIn(),P=stats(R),sk=R.reduce((a,r)=>a+(+r.skipped||0),0),wr=P.tot-P.cor,all=P.tot+sk,secs=R.reduce((a,r)=>a+(+r.used||0),0);
  let tr='';if(R.length>=4){const h=Math.floor(R.length/2),av=L=>L.reduce((a,r)=>a+pctOf(r),0)/L.length,d=Math.round(av(R.slice(h))-av(R.slice(0,h)));tr=d?`<i class="atr ${d>0?'up':'dn'}">${d>0?'+':'−'}${Math.abs(d)}%</i> than your earlier tests`:'Same as your earlier tests'}
  if(!R.length)return `<div class="card empty"><span class="ti">${ic('chart',22)}</span><b>No tests in this period</b><p>Choose a longer period, or take a test to see your numbers here.</p></div>`;
  return `<div class="kpg">${anKpi('Tests taken',N(P.n))}${anKpi('Average score',N(P.avg),'%',tr)}${anKpi('Accuracy',N(P.acc),'%',`${fmtN(P.cor)} right of ${fmtN(P.tot)} answered`)}${anKpi('Best score',N(P.best),'%')}${anKpi('Questions seen',N(all))}${anKpi('Time in tests',anTime(secs),'',all?`${Math.round(secs/all)} s per question`:'')}</div>
  <div class="card p stack" style="gap:12px"><div class="rowb"><b>How your answers split</b><small class="mut">${fmtN(all)} questions</small></div>
   <span class="astk" role="img" aria-label="${P.cor} right, ${wr} wrong, ${sk} skipped">${all?`<i class="ok" style="flex:${P.cor}"></i><i class="low" style="flex:${wr}"></i><i class="na" style="flex:${sk}"></i>`:''}</span>
   <div class="lg3"><span><i class="ok"></i>Right <b>${fmtN(P.cor)}</b></span><span><i class="low"></i>Wrong <b>${fmtN(wr)}</b></span><span><i class="na"></i>Skipped <b>${fmtN(sk)}</b></span></div></div>`}
/* tests: given, missed, still open; the latest scores; tests taken more than once */
function anTests(R){const T=(C().tests||[]).filter(t=>!t.locked&&!t.practice),t0=nowMs(),done=new Set(R.map(r=>r.test_id)),nD=T.filter(t=>done.has(t.id)||t.attempts>0).length,
    miss=T.filter(t=>!done.has(t.id)&&!t.attempts&&t.closes_at&&t.closes_at<t0),nM=miss.length,nO=Math.max(0,T.length-nD-nM),by={};
  R.forEach(r=>{(by[r.test_id]=by[r.test_id]||[]).push(r)});const re=Object.values(by).filter(L=>L.length>1).map(L=>({t:titleOf(L[0]),a:pctOf(L[0]),b:pctOf(L[L.length-1]),n:L.length})).slice(-5).reverse();
  return anSec('Tests',`${T.length} in your series`,`<div class="card p stack" style="gap:14px">
   <div class="c3n"><div><b>${N(nD)}</b><small>Attempted</small></div><div><b class="${nM?'warn':''}">${N(nM)}</b><small>Missed</small></div><div><b>${N(nO)}</b><small>Not attempted yet</small></div></div>
   ${T.length?`<span class="astk" role="img" aria-label="${nD} attempted, ${nM} missed, ${nO} not attempted yet"><i class="acc" style="flex:${nD}"></i><i class="low" style="flex:${nM}"></i><i class="na" style="flex:${nO}"></i></span>`:''}
   ${nM?`<p class="note">${ic('info',15)}<span>You missed ${nM===1?'<b>'+esc3(miss[0].title)+'</b>':`${nM} tests`}. You can still take it when it opens again: your first attempt gets a rank in that test.</span></p>`:''}</div>
  ${R.length?`<div class="card p stack" style="gap:14px"><div class="rowb"><b>Score in your latest tests</b><small class="mut">${Math.min(10,R.length)} of ${R.length}</small></div>${vbars(resPts(R,pctOf,'%'),{max:100,unit:'%',label:'Marks across your latest 10 tests',tip0:'Tap a bar to see the test.'})}
   ${re.length?`<div class="sub2"><b>Tests you took again</b>${re.map(x=>{const d=x.b-x.a;return `<div class="rt"><span>${esc3(x.t)}<small>${x.n} attempts</small></span><span class="rtv">${x.a}% <i aria-hidden="true">→</i> <b>${x.b}%</b><i class="atr ${d>0?'up':d<0?'dn':''}">${d>0?'+':d<0?'−':''}${Math.abs(d)}</i></span></div>`}).join('')}</div>`:''}</div>
   <button class="morebtn card" data-a="hist"><span>${ic('hist',19)}Test history, results and solutions</span>${ic('right',18)}</button>`
   :`<div class="card empty"><span class="ti">${ic('results',22)}</span><b>Take your first test</b><p>Your scores, accuracy and rank appear here after it.</p><button class="btn sm gold" data-a="mySeries">Open my test series</button></div>`}`)}
/* the parts that need their own server calls */
function anLive(){if(!AX.t)return anSk(3);const o=[];
  /* rank */
  const v=AX.ov;if(v&&v.my_rank){const topP=v.top&&v.top[0]?+v.top[0].pct:0,pc=v.total?Math.max(1,Math.round(v.my_rank*100/v.total)):0;
    o.push(anSec('Rank','All India, all tests',`<div class="card p stack" style="gap:14px"><div class="ark"><div><small>Your rank</small><b>#${N(v.my_rank)}</b><em>of ${fmtN(v.total)} students</em></div><span class="tagp">Top ${pc}%</span></div>
     <div class="cmp"><span>You</span>${anBar((+v.my_pct||0)/100,'acc')}<b>${+v.my_pct||0}%</b><span>Topper</span>${anBar(topP/100,'na2')}<b>${topP}%</b></div>
     <button class="btn ghost blk" data-a="ranks">${ic('podium',16)}Open leaderboards</button></div>`))}
  else o.push(anSec('Rank','',`<div class="card rows"><button class="row" data-a="ranks"><span class="ti g">${ic('podium',20)}</span><span><b>Ranks and leaderboards</b><small>Your rank shows after a ranked test</small></span>${ic('right',18)}</button></div>`));
  /* subjects (from the tests) */
  const S0=((AX.ins&&AX.ins.subjects)||[]).filter(s=>(s.correct+s.wrong+(s.skipped||0))>0),Sx=S0.length===1&&S0[0].sec==='General'?[]:S0.map(s=>Object.assign({acc:s.correct+s.wrong?Math.round(s.correct*100/(s.correct+s.wrong)):0},s));
  if(Sx.length){const wk=Sx.filter(s=>s.correct+s.wrong>=3).sort((a,b)=>a.acc-b.acc)[0],bs=Sx.filter(s=>s.correct+s.wrong>=3).sort((a,b)=>b.acc-a.acc)[0];
    o.push(anSec('Subjects','From your tests',`<div class="card p stack" style="gap:16px">${Sx.map(s=>`<div class="sb"><div class="rowb"><b>${esc3(s.sec)}</b><span class="atg ${anTone(s.acc)}">${s.acc>=75?'Strong':s.acc>=50?'Improving':'Needs work'}</span></div>
      <div class="sbl">${anBar(s.acc/100,anTone(s.acc))}<b>${s.acc}%</b></div><small class="mut">${fmtN(s.correct)} right, ${fmtN(s.wrong)} wrong, ${fmtN(s.skipped||0)} skipped${s.avg_time?`, ${Math.round(s.avg_time)} s per question`:''}</small></div>`).join('')}
     ${wk&&bs&&wk.sec!==bs.sec?`<p class="note">${ic('target',15)}<span>Give more time to <b>${esc3(wk.sec)}</b> (${wk.acc}% accuracy). <b>${esc3(bs.sec)}</b> is your strongest (${bs.acc}%).</span></p>`:''}</div>`))}
  /* chapters in tests (v69: each test question's chapter comes from its Question Bank copy) */
  const TC=anTC(),tw=TC.filter(m=>m.n>=3).sort((a,b)=>a.acc-b.acc||b.n-a.n),cov=AX.tc&&AX.tc.all?Math.round(AX.tc.tagged*100/AX.tc.all):0;
  if(TC.length)o.push(anSec('Chapters in your tests',`${TC.length} chapters`,`<div class="card p stack" style="gap:14px"><div class="rowb"><b>${tw.length&&tw[0].acc<75?'Work on these first':'Your chapters'}</b><small class="mut">Lowest accuracy first</small></div>
     ${(tw.length?tw:TC).slice(0,5).map(anChRow).join('')}
     ${cov&&cov<100?`<p class="note">${ic('info',15)}<span>Based on ${cov}% of the questions in your tests: the rest are not sorted by chapter yet.</span></p>`:''}
     <button class="btn ghost blk" data-a="anCh">All chapters</button></div>`));
  /* practice (question bank), chapter by chapter */
  const M=anPrac(),pn=M.reduce((a,m)=>a+m.n,0),pr=M.reduce((a,m)=>a+m.r,0);
  if(pn){const bySub={};M.forEach(m=>{const x=bySub[m.s]=bySub[m.s]||{n:0,r:0};x.n+=m.n;x.r+=m.r});const weak=M.filter(m=>m.n>=5).map(m=>Object.assign({acc:Math.round(m.r*100/m.n)},m)).sort((a,b)=>a.acc-b.acc).slice(0,5).filter(m=>m.acc<75);
    o.push(anSec('Practice','Question bank',`<div class="kpg">${anKpi('Questions practised',N(pn))}${anKpi('Right',N(Math.round(pr*100/pn)),'%',`${fmtN(pr)} right, ${fmtN(pn-pr)} wrong`)}</div>
     <div class="card p stack" style="gap:14px"><b>By subject</b>${Object.entries(bySub).map(([k,x])=>{const a=Math.round(x.r*100/x.n);return `<div class="sb"><div class="rowb"><span>${esc3(anSN(k))}</span><small class="mut">${fmtN(x.n)} questions</small></div><div class="sbl">${anBar(a/100,anTone(a))}<b>${a}%</b></div></div>`}).join('')}</div>
     ${weak.length?`<div class="card p stack" style="gap:14px"><div class="rowb"><b>Chapters to work on</b><small class="mut">Lowest accuracy first</small></div>${weak.map(m=>`<div class="sb"><div class="rowb"><span>${esc3(anCN(m.s,m.c))}<small class="mut" style="display:block">${esc3(anSN(m.s))}</small></span><small class="mut">${m.r} of ${m.n} right</small></div><div class="sbl">${anBar(m.acc/100,anTone(m.acc))}<b>${m.acc}%</b></div></div>`).join('')}
      <div class="g2"><button class="btn ghost" data-a="anCh">All chapters</button><button class="btn" data-a="anQb">${ic('qb',16)}Practise now</button></div></div>`
      :`<div class="g2"><button class="btn ghost" data-a="anCh">All chapters</button><button class="btn" data-a="anQb">${ic('qb',16)}Practise now</button></div>`}`))}
  else o.push(anSec('Practice','Question bank',`<div class="card empty"><span class="ti">${ic('qb',22)}</span><b>No practice yet</b><p>Practise from the question bank and your accuracy in every chapter appears here.</p><button class="btn sm" data-a="anQb">Start practising</button></div>`));
  /* mistakes */
  const k=AX.mk;if(k&&(k.wrong||k.skipped||k.mastered)){const mx=Math.max(1,...(k.secs||[]).map(x=>+x.n||0));
    o.push(anSec('Mistakes','From your tests',`<div class="card p stack" style="gap:14px"><div class="c3n"><div><b class="${k.wrong?'warn':''}">${N(k.wrong||0)}</b><small>Wrong</small></div><div><b>${N(k.skipped||0)}</b><small>Skipped</small></div><div><b class="good">${N(k.mastered||0)}</b><small>Mastered</small></div></div>
     ${(k.secs||[]).length>1?`<div class="stack" style="gap:10px">${k.secs.map(x=>`<div class="sbl"><span class="sbn">${esc3(x.sec)}</span>${anBar((+x.n||0)/mx,'low')}<b>${fmtN(+x.n||0)}</b></div>`).join('')}</div>`:''}
     <button class="btn ghost blk" data-a="oldGo" data-h="#/m">${ic('mistake',16)}Open the mistake notebook</button></div>`))}
  return o.join('')}
function anPrac(){return ((AX.qb&&AX.qb.mine)||[]).map(m=>({s:m[0]||'',c:m[1]||'',n:+m[2]||0,r:+m[3]||0})).filter(m=>m.n>0)}
function anTC(){return ((AX.tc&&AX.tc.chapters)||[]).map(x=>{const at=(+x.correct||0)+(+x.wrong||0);return {s:x.s,c:x.c,n:+x.total||0,r:+x.correct||0,w:+x.wrong||0,sk:+x.skipped||0,t:+x.avg_time||0,acc:at?Math.round((+x.correct||0)*100/at):0}}).filter(m=>m.n>0)}
const anChRow=m=>`<div class="sb"><div class="rowb"><span>${esc3(anCN(m.s,m.c))}<small class="mut" style="display:block">${esc3(anSN(m.s))}: ${m.r} right, ${m.w} wrong${m.sk?`, ${m.sk} skipped`:''}${m.t?`, ${m.t} s each`:''}</small></span><small class="mut" style="flex:none">${m.n} Qs</small></div><div class="sbl">${anBar(m.acc/100,anTone(m.acc))}<b>${m.acc}%</b></div></div>`;
/* days: this week, 12 weeks, streaks */
function anDays(R){const days=[...new Set(R.map(r=>day0(r.at)))].sort((a,b)=>a-b);let best=0,run=0,prev=0;days.forEach(d=>{run=prev&&d-prev<=DAY*1.5?run+1:1;best=Math.max(best,run);prev=d});
  const t0=nowMs(),a30=days.filter(d=>t0-d<30*DAY).length,P=stats(R),perDay={};R.forEach(r=>{const k=day0(r.at);perDay[k]=(perDay[k]||0)+1});
  return {best,a30,streak:P.streak,most:Math.max(0,...Object.values(perDay)),P}}
function anRecords(R){if(!R.length)return '';const bs=R.reduce((a,r)=>pctOf(r)>pctOf(a)?r:a),ba=R.filter(r=>r.correct+r.wrong>=5).reduce((a,r)=>!a||accOf(r)>accOf(a)?r:a,null),D=anDays(R),dt=r=>fD(r.at,{day:'numeric',month:'short',year:'numeric'});
  const row=(i,l,v,s)=>`<div class="rec"><span class="ti">${ic(i,19)}</span><span><small>${l}</small><b>${v}</b>${s?`<em>${s}</em>`:''}</span></div>`;
  return anSec('Personal bests','',`<div class="card recs">${row('trophy','Highest score',pctOf(bs)+'%',`${esc3(titleOf(bs))}, ${dt(bs)}`)}${ba?row('target','Best accuracy',accOf(ba)+'%',`${esc3(titleOf(ba))}, ${dt(ba)}`):''}${row('spark','Longest streak',D.best+(D.best===1?' day':' days'),'Days in a row with a test')}${row('cal','Most tests in a day',String(D.most),'')}</div>`)}
VIEW.stats=()=>{const R=allRes(),D=anDays(R);
  return `<div class="pt"><div><h1>Analytics</h1><p>Your preparation, from your own results</p></div></div>
  <section class="sec an"><div class="card anid"><span class="anav">${avatar('anavi')}</span><div class="anidt"><b>${stuNameH()}</b><small>${esc3(stuMeta())}</small></div><button class="btn sm ghost" data-a="profile">${ic('pen',14)}Edit</button>
   <div class="anidk"><div><b>${N(R.length)}</b><small>Tests</small></div><div><b>${N(D.streak)}</b><small>Day streak</small></div><div><b>${N(D.a30)}</b><small>Active days (30)</small></div></div></div></section>
  <section class="sec an"><div class="sh"><h2>Overview</h2></div><div class="chips" role="tablist" aria-label="Time period">${PERS.map(p=>`<button role="tab" aria-selected="${p[0]===AN.per}" class="${p[0]===AN.per?'on':''}" data-a="per" data-v="${p[0]}">${p[1]}</button>`).join('')}</div><div id="anPer" class="stack" style="gap:12px">${anPer()}</div></section>
  ${anTests(R)}
  <div id="anLive" class="anlive">${anLive()}</div>
  ${anSec('Activity',`${D.streak}-day streak`,`<div class="card p stack" style="gap:16px">${CHARTS.week[1]().html}<div class="sub2"><b>Last 12 weeks</b>${heat(R)}</div>
   <div class="c3n"><div><b>${N(D.a30)}</b><small>Active days in 30</small></div><div><b>${N(D.streak)}</b><small>Current streak</small></div><div><b>${N(D.best)}</b><small>Longest streak</small></div></div>
   <button class="btn ghost blk" data-a="oldTracker">${ic('list',16)}Open your study tracker</button></div>`)}
  ${anRecords(R)}
  ${anSec('More','',`<div class="card rows">${[['hist','Test history',`${R.length} tests`,'hist',''],['bookmark','Saved questions',`${bmCount()} saved`,'oldGo','#/b'],['tracker','Study tracker','Your weekly plans','oldGo','#/t'],['timer','Focus timer','Timed study sessions','focus',''],['gift','Refer and earn','Your code and wallet money','refer','']].map(r=>`<button class="row" data-a="${r[3]}"${r[4]?` data-h="${r[4]}"`:''}><span class="ti">${ic(r[0],20)}</span><span><b>${r[1]}</b><small>${r[2]}</small></span>${ic('right',18)}</button>`).join('')}</div>`)}`};
A.per=el=>{AN.per=el.dataset.v;$$('[data-a="per"]').forEach(x=>{const on=x===el;x.classList.toggle('on',on);x.setAttribute('aria-selected',on)});const o=$('#anPer');if(o){o.innerHTML=anPer();countUp(o)}};
A.anQb=()=>openQB();
/* every chapter practised, grouped by subject */
A.anCh=()=>{const grp=L=>{const G={};L.forEach(m=>{(G[m.s]=G[m.s]||[]).push(m)});return G},TG=grp(anTC()),PG=grp(anPrac().map(m=>Object.assign({acc:Math.round(m.r*100/m.n),w:m.n-m.r,sk:0,t:0},m)));
  const part=(G,h)=>Object.entries(G).map(([s,L])=>`<section class="sec an"><div class="sh"><h2>${esc3(anSN(s))}</h2><span class="aside">${h}, ${L.length} chapters</span></div><div class="card p stack" style="gap:14px">${L.sort((a,b)=>a.acc-b.acc).map(anChRow).join('')}</div></section>`).join('');
  push({t:'Chapters',s:'Your accuracy, chapter by chapter',html:()=>(Object.keys(TG).length||Object.keys(PG).length)?part(TG,'Tests')+part(PG,'Practice')
   :`<div class="card empty"><span class="ti">${ic('qb',22)}</span><b>No chapters yet</b><p>Take tests and practise from the question bank to see every chapter here.</p><button class="btn sm" data-a="anQb">Start practising</button></div>`})};
A.oldGo=el=>{const f={'#/m':openMistakes,'#/b':openSaved,'#/t':openTracker,'#/notes':openNotes}[el.dataset.h];if(f)f();else oldHash(el.dataset.h)};
A.focus=()=>push(focusView());
/* ---------- Test history (v87): one card per test (a playlist of its attempts); tap = chart, attempts, leaderboard.
   Results still held back (a live test waits for its result time) are on top with a ticking countdown. ---------- */
const HS3={tid:null,sel:-1};let histT=0;
const rawPct=r=>r.max?Math.round(r.score*1000/r.max)/10:0;   // can be negative
function histGroups(){const M=new Map();
  allRes().forEach(r=>{const k=r.test_id||('t:'+(r.title||''));if(!M.has(k))M.set(k,{id:r.test_id,title:r.title||titleOf(r),att:[]});M.get(k).att.push(r)});
  const G=[...M.values()];G.forEach(g=>{const t=tOf(g.id);g.t=t;g.title=(t&&t.title)||g.title||'Test';g.s=t&&sOf(t.series_id);
    g.best=Math.max(...g.att.map(rawPct));g.last=g.att[g.att.length-1];g.first=g.att[0]});
  return G.sort((a,b)=>(b.last.at||0)-(a.last.at||0))}
const attLbl=(g,i)=>i===0?(g.t&&g.t.practice?'Practice':g.first.late?'Late attempt (no rank)':liveTill(g.t)!=null&&g.first.at<=liveTill(g.t)?'Live attempt · counts for rank':'First attempt · counts for rank'):'Re-attempt '+i;
/* v88: the bell on a result that is still held back: "Result is out" notification (supabase_v79_result_alerts.sql + send-push v3).
   RA3.ok stays false (no bell) until the server has the functions. */
const RA3={ok:false,ids:new Set(),loading:false,loaded:false,busy:false};
function raLoad(){if(RA3.loading||RA3.loaded)return;RA3.loading=true;
  rpc('cbt_result_alerts_mine',{}).then(r=>{RA3.loading=false;RA3.loaded=true;if(r&&r.ok){RA3.ok=true;RA3.ids=new Set((r.ids||[]).map(String));try{if(top()&&(top().key==='hist'||top().key==='rhub'))redraw();else if(!scrOpen())softRender()}catch(e){}}}).catch(()=>{RA3.loading=false})}
const raBell=id=>RA3.ok?`<button class="hs3-bell${RA3.ids.has(id)?' on':''}" data-a="raBell" data-id="${esc3(id)}" aria-pressed="${RA3.ids.has(id)}" aria-label="${RA3.ids.has(id)?'Result alert on':'Notify me when the result is out'}">${ic('bell',17)}<span>${RA3.ids.has(id)?'Alert on':'Notify me'}</span></button>`:'';
A.raBell=async el=>{const id=el.dataset.id;if(!id||RA3.busy)return;const on=RA3.ids.has(id);
  if(!on){try{if(!npSup()||npInApp()){npHelp('app');return}let pm=window.Notification.permission;if(pm==='default'){try{pm=await window.Notification.requestPermission()}catch(e){pm=window.Notification.permission}}
    if(pm!=='granted'){npHelp('blocked');return}if(!npOn())npEnable();else await pushSync(true)}catch(e){toast3('Could not turn on notifications');return}}
  RA3.busy=true;let r=null;try{r=await rpc('cbt_result_alert_set',{p_test:id,p_on:!on})}catch(e){}RA3.busy=false;
  if(!r||!r.ok){toast3(r&&r.error==='already'?'The result is already out.':r&&r.status===404?'Result alerts are not set up yet.':'Could not save. Please try again.');if(r&&r.error==='already'){loadCat(true).then(()=>{try{redraw()}catch(e){}})}return}
  if(on)RA3.ids.delete(id);else RA3.ids.add(id);hap(8);toast3(on?'Alert off':'Done! We will notify you when the result is out');
  if(top()&&(top().key==='hist'||top().key==='rhub'))redraw();else softRender()};
function waitCard(p){const t=tOf(p.test_id),s=t&&sOf(t.series_id),ra=p.result_at||0;raLoad();
  return `<article class="card hs3-w"><div class="hs3-wt"><span class="hs3-wp">${ic('clock',14)}WAITING FOR RESULT</span>${ra?raBell(p.test_id):''}</div>
   <b class="hs3-wn">${esc3(p.title||titleOf(p))}</b><small>${s?esc3(s.title)+' · ':''}Submitted ${dayWord(p.at)}, ${fT(p.at)}</small>
   ${ra?`<div class="hs3-cd"><span>Result in</span><b data-cdw="${ra}">${cdTxt(ra-nowMs())}</b></div><p class="hint" style="margin:0">Result, rank and answer key at <b>${dayWord(ra)}, ${fT(ra)}</b>. You can re-attempt after that.</p>`:''}</article>`}
function histTick(){const n=nowMs();let due=false;root.querySelectorAll('[data-cdw]').forEach(e=>{const ms=+e.dataset.cdw-n;if(ms<=0)due=true;e.textContent=cdTxt(ms)});root.querySelectorAll('[data-cda]').forEach(e=>{const [a,b]=e.dataset.cda.split(',').map(Number);e.setAttribute('stroke-dasharray',rhPct(a,b)+' 200')});
  if(due){clearInterval(histT);histT=0;try{loadCat(true).then(()=>{if(top()&&(top().key==='hist'||top().key==='hist3'||top().key==='rhub'))redraw()})}catch(e){}}}
function histAfter(){try{carSync()}catch(e){}clearInterval(histT);histT=0;if(root.querySelector('[data-cdw]'))histT=setInterval(histTick,1000)}
const histLeave=()=>{clearInterval(histT);histT=0};
function histView(){return {t:'Test history',s:`${histGroups().length} tests`,key:'hist',after:histAfter,leave:histLeave,html:()=>{raLoad();
  const G=histGroups(),W=(C().pending||[]).filter(p=>!G.some(g=>g.id===p.test_id&&false)),n=allRes().length;
  if(!G.length&&!W.length)return `<div class="card empty"><span class="ti">${ic('hist',22)}</span><b>No tests yet</b><p>Your results appear here once you attempt a test.</p></div>`;
  return `${W.length?`<section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Waiting for result</h2><span class="aside">${W.length>1?'Swipe · ':''}${W.length}</span></div>${W.length>1?`<div class="hs3-wc">${carH('hwCar',W.map(waitCard).join(''))}</div>`:W.map(waitCard).join('')}</section>`:''}
   ${G.length?`<section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Your test series</h2><span class="aside">${n} attempt${n===1?'':'s'}</span></div>
   ${histSeries(G).map(x=>`<button class="card hs3-g hs3-s" data-a="histSer" data-id="${esc3(x.id)}"><span class="ti g">${ic('layers',20)}</span><div class="hs3-gb"><b>${esc3(x.title)}</b><small>Last attempt ${dS(x.last)}</small>
     <div class="hs3-gs"><span class="hs3-c">${x.G.length} test${x.G.length===1?'':'s'}</span><span>${x.att} attempt${x.att===1?'':'s'}</span><span>Avg best <b>${x.avg}%</b></span></div></div>${ic('right',16)}</button>`).join('')}</section>`:''}`}}}
/* v155: the history is grouped by test series: tap a series to see its tests in the order they are in the series */
function histSeries(G){const M=new Map();G.forEach(g=>{const id=(g.t&&g.t.series_id)||'__none';if(!M.has(id))M.set(id,{id,title:id==='__none'?'Other tests':((sOf(id)||{}).title||'Test series'),G:[],att:0,last:0});
  const x=M.get(id);x.G.push(g);x.att+=g.att.length;x.last=Math.max(x.last,g.last.at||0)});
  return [...M.values()].map(x=>Object.assign(x,{avg:Math.round(x.G.reduce((a,g)=>a+Math.max(0,g.best),0)/x.G.length)})).sort((a,b)=>b.last-a.last)}
function histSerView(id){const sid=id==='__none'?null:id,title=sid?((sOf(sid)||{}).title||'Test series'):'Other tests';
  return {t:title,get s(){const n=histGroups().filter(g=>((g.t&&g.t.series_id)||'__none')===id).length;return `${n} test${n===1?'':'s'} attempted`},key:'hists',leave:()=>rhBar(false),after:rhArcEnd,
   html:()=>{const order=sid?testsOf(sid).map(t=>t.id):[],G=histGroups().filter(g=>((g.t&&g.t.series_id)||'__none')===id)
      .sort((a,b)=>{const ia=order.indexOf(a.id),ib=order.indexOf(b.id);return (ia<0?9999:ia)-(ib<0?9999:ib)||(a.first.at||0)-(b.first.at||0)});
     if(!G.length)return `<section class="rh-hero">${rhNone('hist','No tests yet','Attempted tests of this series show here.')}</section><section class="rh-sheet">${rhGo1}</section>`;
     const avg=Math.round(G.reduce((a,g)=>a+Math.max(0,g.best),0)/G.length),att=G.reduce((a,g)=>a+g.att.length,0);
     return `<section class="rh-hero">${rhArc(avg,`<b>${avg}%</b>`,'Average best score')}<p class="rh-duo"><span><b>${G.length}</b> test${G.length===1?'':'s'}</span><span><b>${att}</b> attempt${att===1?'':'s'}</span></p></section>
      <section class="rh-sheet ${rhSub(title)}"><h3>Tests in this series</h3>${G.map(rhTest).join('')}</section>`}}}
A.histSer=el=>{RH.an=1;push(histSerView(el.dataset.id))};
/* one test: chart of its attempts, the attempts, the leaderboard */
function histChart(g){const att=g.att.slice(-10),off=g.att.length-att.length,P=att.map(rawPct),n=att.length,W=340,H=176,L=34,R=8,T=18,B=30,pw=W-L-R,ph=H-T-B;
  const mxp=Math.max(...P),hi=[20,40,60,80,100].find(v=>v>=mxp*1.08)||100,lo=Math.min(0,Math.floor(Math.min(...P)/20)*20);
  const y=v=>T+(hi-v)/(hi-lo)*ph,y0=y(0),slot=pw/n,bw=Math.min(30,slot*.55),ticks=[...new Set([lo,0,hi/2,hi])].filter(v=>v>=lo&&v<=hi);
  const bars=att.map((r,i)=>{const v=P[i],cx=L+slot*(i+.5),x=cx-bw/2,yy=y(v),top=Math.min(yy,y0),h=Math.max(2,Math.abs(yy-y0)),rr=4,sel=HS3.sel===i+off,gi=i+off,
    d=v>=0?`M${x},${top+h}V${top+rr}Q${x},${top} ${x+rr},${top}H${x+bw-rr}Q${x+bw},${top} ${x+bw},${top+rr}V${top+h}Z`:`M${x},${top}V${top+h-rr}Q${x},${top+h} ${x+rr},${top+h}H${x+bw-rr}Q${x+bw},${top+h} ${x+bw},${top+h-rr}V${top}Z`;
    return `<g class="hs3-b${gi===0?' a':''}${sel?' sel':''}" data-a="histAtt" data-i="${gi}" role="button" tabindex="0" aria-label="${attLbl(g,gi)}, ${v}%"><rect x="${(cx-slot/2).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${ph}" fill="transparent"/><path d="${d}"/>
     <text class="v" x="${cx.toFixed(1)}" y="${(v>=0?top-5:top+h+12).toFixed(1)}" text-anchor="middle">${v}%</text><text class="x" x="${cx.toFixed(1)}" y="${H-10}" text-anchor="middle">${gi===0?'1st':'#'+(gi+1)}</text></g>`}).join('');
  return `<svg class="hs3-ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="Score of each attempt of ${esc3(g.title)}">${ticks.map(v=>`<line class="gr${v===0?' z':''}" x1="${L}" x2="${W-R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="t" x="${L-6}" y="${(y(v)+4).toFixed(1)}" text-anchor="end">${v}%</text>`).join('')}${bars}</svg>${off?`<p class="hint" style="margin:2px 0 0;text-align:center">Showing your latest ${att.length} of ${g.att.length} attempts.</p>`:''}`}
function histDetail(g){const t=g.t,pr=t&&t.practice,i=HS3.sel>=0&&HS3.sel<g.att.length?HS3.sel:g.att.length-1,a=g.att[i],imp=g.att.length>1?Math.round((rawPct(g.last)-rawPct(g.first))*10)/10:null,lb=g.id&&!pr?LBC[g.id]:null;
  const lbHtml=pr||!g.id?'':lb===undefined||lb===null?'<div class="card sk" style="height:120px"></div>':lb.hidden?`<div class="card empty"><span class="ti">${ic('clock',22)}</span><b>Ranks come out later</b><p>Ranks will be shown after ${esc3(fmtWhen(lb.result_at))}.</p></div>`:(lb.ok&&lb.top&&lb.top.length?rsLb(lb):'');
  return `<div class="ig hs3-h"><i class="ig-glow" aria-hidden="true"></i><span class="im-s">${g.s?esc3(g.s.title):'Test'}</span><h1>${esc3(g.title)}</h1>
    <div class="ig-st"><div><b>${g.att.length}</b><span>Attempts</span></div><div><b>${Math.max(0,g.best)}%</b><span>Best</span></div><div><b>${imp==null?'–':(imp>0?'+':'')+imp+'%'}</b><span>${imp==null?'Change':'Since 1st'}</span></div></div></div>
   <section class="card p hs3-cc"><b style="font-size:15px">Your attempts</b><small class="mut" style="display:block;margin:2px 0 8px">Score as % of full marks. Tap a bar for details.</small>${histChart(g)}
    <div class="hs3-rd"><b>${attLbl(g,i)}</b><span>${dS(a.at)} · ${a.score} / ${a.max} marks · ${a.correct} right, ${a.wrong} wrong · Accuracy ${accOf(a)}%${a.used?' · '+Math.round(a.used/60)+' min':''}</span></div></section>
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Attempts</h2></div><div class="card rows">${g.att.slice().reverse().map((r,j)=>{const k=g.att.length-1-j;return `<div class="item"><span class="ti g hs3-n${k===0?' a':''}">${k===0?'1':k+1}</span><div class="bd"><div class="tt"><b>${attLbl(g,k)}</b><span class="badge n">${Math.max(0,pctOf(r))}%</span></div><small>${dS(r.at)}${r.used?', '+Math.round(r.used/60)+' min':''}</small><small>${r.score} / ${r.max} marks · ${r.correct} right · ${r.wrong} wrong</small><div class="acts"><button class="btn sm" data-a="review" data-r="${esc3(r.id)}">Result and solutions</button></div></div></div>`}).join('')}</div></section>
   ${lbHtml?`<section class="stack" style="gap:12px"><div class="sh" style="margin:0"><h2>Leaderboard</h2></div>${lbHtml}</section>`:''}
   ${t&&!pr?`<p class="hint">Your live result and rank use your first attempt only. Re-attempts are for practice.</p>`:''}`}
function histDetailView(g){return {t:'Result history',get s(){return g.title},key:'hist3',html:()=>histDetail(g),leave:()=>{HS3.sel=-1}}}
A.histOpen=async el=>{const k=el.dataset.k,g=histGroups().find(x=>(x.id||('t:'+x.title))===k);if(!g)return;HS3.sel=-1;HS3.tid=g.id;push(histDetailView(g));
  if(g.id&&!(g.t&&g.t.practice)){try{await rkLoad(g.t||{id:g.id})}catch(e){}if(top()&&top().key==='hist3')redraw()}};
A.histAtt=el=>{HS3.sel=+el.dataset.i;if(top()&&top().key==='hist3')redraw()};
A.hist=()=>push(histView());

/* ================= MY STUDY ZONE in the new design: Notes & PDFs, Saved questions, Mistakes, Results =================
   Same server calls as the classic pages (cbt_test_pdfs, cbt_file_part, cbt_bookmarks / cbt_bookmark,
   cbt_mistakes / cbt_mistake_done); only the screens are new. */
const LT='ABCD';
const imgOk=u=>/^(data:image\/(png|jpe?g|webp|gif);base64,|https:\/\/)/i.test(u||'');
const qImg=(u,cls)=>imgOk(u)?`<img class="qimg ${cls||''}" src="${esc3(u)}" alt="diagram" loading="lazy">`:'';
const clearOld=k=>{try{if(k==='bm'&&typeof BMC!=='undefined')BMC=null;if(k==='mk'&&typeof MKC!=='undefined')MKC=null;if(typeof INS!=='undefined')INS=null}catch(e){}};

/* ---------- files: download in parts, then View / Save (the same checks as the classic page) ---------- */
const FILES3={};
// Only a Schedule file offers Download (it is open to every student); notes, syllabus and PDFs show View only.
// This is the screen's rule: a file that can be viewed can still be saved from the browser's own menu.
const dlOk=f=>!!f&&f.kind==='schedule';
const fileIc=f=>ic(dlOk(f)||f.link?'dl':'eye',18),fileAria=f=>dlOk(f)?'Download':f.link?'Open':'View';   // a Google Drive file offers View and Download
const dlName=(n,t)=>fileDlName(n,t);   // shared helper in app2.js
async function fileGet(id,title,dl){
  if(FILES3[id])return fileSheet(id,dl)
  openSheet(`<h2 id="sheetT">${esc3(title||'File')}</h2><p class="sub" id="fpS">Downloading…</p><div class="fbar"><i id="fpB"></i></div>`);
  const parts=[];let n=0,total=1,name='file';
  while(n<total){let r=null;try{r=await rpc('cbt_file_part',{p_file:id,p_n:n})}catch(e){}
    if(!r||!r.ok){closeLayer();toast3(r&&r.error==='not_open'?'This file opens on '+dS(r.opens_at)+'.':r&&r.error==='locked'?'This file is part of a test series you have not joined.':'Could not download. Please try again.');return}
    total=r.parts;name=r.name||name;parts.push(r.data||'');n++;const b=$('#fpB'),s=$('#fpS');if(b)b.style.width=Math.round(n*100/total)+'%';if(s)s.textContent=`Downloading… ${Math.round(n*100/total)}%`}
  try{const bin=atob(parts.join('')),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
    const sig=Array.from(u.slice(0,12)).map(c=>c.toString(16).padStart(2,'0')).join('');
    const real=/^25504446/.test(sig)?'application/pdf':/^89504e47/.test(sig)?'image/png':/^ffd8ff/.test(sig)?'image/jpeg':/^52494646.{8}57454250/.test(sig)?'image/webp':'';
    FILES3[id]={url:URL.createObjectURL(new Blob([u],{type:real||'application/octet-stream'})),name,view:!!real,title,mime:real}}catch(e){closeLayer();toast3('This file is damaged.');return}
  fileSheet(id,dl)}
function fileSheet(id,dl){const f=FILES3[id];   // a Schedule file also has Download
  if(!f.view){toast3('This file cannot be shown.');return}
  openSheet(`<span class="ti g" style="margin-bottom:12px">${ic('check',22)}</span><h2 id="sheetT">File ready</h2><p class="sub">${esc3(f.title||f.name)}</p>
  <div class="${dl?'g2':''}" style="margin-top:14px;${dl?'grid-template-columns:1fr 1fr':''}"><a class="btn${dl?' ghost':' block'}" href="${f.url}" target="_blank" rel="noopener">${ic('eye',16)}View</a>${dl?`<a class="btn" href="${f.url}" download="${esc3(dlName(f.name,f.mime))}">${ic('dl',16)}Download</a>`:''}</div>`);pfWatch(id)}
A.fileOpen=el=>el.dataset.link==='1'?linkGet(el.dataset.id,el.dataset.t||'',el.dataset.pn):fileGet(el.dataset.id,el.dataset.t||'',el.dataset.kind==='schedule');
// v89: a file that is a Google Drive link. The link comes only from the server, after it checked the lock and the "opens at" time.
async function linkGet(id,title,n){
  let r=null;try{r=await rpc('cbt_file_link',{p_file:id})}catch(e){}
  if(!r||!r.ok||!pdfLinkOk(r.url)){toast3(r&&r.error==='not_open'?'This file opens on '+dS(r.opens_at)+'.':r&&r.error==='locked'?'This file is part of a test series you have not joined.':'Could not open this file. Please try again.');return}
  const sr=(mine()||[]).find(s=>(s.files||[]).some(f=>f.id===id));pfSheet(id,title||r.title||'File',n,r.url,[],sr&&sr.title)}

/* ---------- Notes & PDFs: notes of tests (Google Drive links) and the files of every series ---------- */
let PDF3=null,pdf3Asked=0;
function pdf3Ask(){if(PDF3===null&&!pdf3Asked){pdf3Asked=1;loadPdf3().then(()=>{if(PDF3&&Object.keys(PDF3).length){try{if(scrOpen())redraw();else softRender()}catch(e){}}})}return ''}
function notesView(){return {t:'Notes & PDFs',s:'Study material of your test series',key:'notes',html:()=>{
  const T=(C().tests||[]).filter(t=>PDF3&&PDF3[t.id]),S=mine().filter(s=>(s.files||[]).length);
  if(PDF3===null)return '<div class="card sk" style="height:90px"></div><div class="card sk" style="height:90px"></div>';
  if(!T.length&&!S.length)return `<div class="card empty"><span class="ti">${ic('file',22)}</span><b>No notes yet</b><p>When your teacher adds notes or PDFs to your test series, they show up here.</p></div>`;
  return S.map(s=>`<div class="stack" style="gap:10px"><p class="gh">${esc3(s.title)}</p><div class="card rows">${s.files.map(f=>`<button class="row" data-a="fileOpen" data-id="${esc3(f.id)}" data-t="${esc3(f.title||f.name)}" data-kind="${esc3(f.kind||'')}" data-link="${f.link?1:0}" aria-label="${fileAria(f)} ${esc3(f.title||f.name)}"><span class="ti g">${ic(f.kind==='schedule'?'cal':f.kind==='syllabus'?'list':'file',19)}</span><span><b>${esc3(f.title||f.name)}</b><small>${({schedule:'Schedule',syllabus:'Syllabus',notes:'Notes'})[f.kind]||'File'}</small></span>${fileIc(f)}</button>`).join('')}</div></div>`).join('')
   +(T.length?`<div class="stack" style="gap:10px"><p class="gh">Notes of tests</p><div class="card rows">${T.map(t=>`<div class="row"><span class="ti g">${ic('file',19)}</span><span><b>${esc3(PDF3[t.id].label||t.title)}</b><small>${esc3(t.title)}</small></span><button class="btn sm" data-a="pdfOpen" data-id="${esc3(t.id)}" aria-label="Open or download">${ic('dl',15)}Open</button></div>`).join('')}</div></div>`:'')}}}
const pdfLinkOk=u=>typeof u==='string'&&u.length<=500&&/^https:\/\/(drive|docs)\.google\.com\/[A-Za-z0-9/_?=&%.#~+-]+$/.test(u);
function loadPdf3(){return rpc('cbt_test_pdfs',{}).then(r=>{const o={};if(r&&r.ok&&r.items)for(const k in r.items){const x=r.items[k];if(/^[A-Za-z0-9_-]{1,64}$/.test(k)&&x&&pdfLinkOk(x.url))o[k]={url:x.url,label:String(x.label||''),folder:String(x.folder||'').trim(),extra:(Array.isArray(x.extra)?x.extra:[]).filter(e=>e&&pdfLinkOk(e.url)).slice(0,5).map(e=>({url:e.url,label:String(e.label||'')}))}}PDF3=o}).catch(()=>{PDF3=PDF3||{}})}
// v88: a Google Drive PDF opens a small sheet: View, or Download straight from Google (nothing is stored on our side)
A.pdfOpen=el=>{const id=el.dataset.id,p=PDF3&&PDF3[id],t=tOf(id);if(!p||!pdfLinkOk(p.url)){toast3('PDF not available');return}
  const sr=t&&sOf(t.series_id);pfSheet(id,p.label||(t&&t.title)||'PDF',el.dataset.pn,p.url,p.extra||[],sr&&sr.title,t&&t.title)};
/* v157: the sheet of a Google Drive paper: its booklet, View and Download, the paper's other PDFs (answer key, solutions) */
function pfSheet(id,label,n,url,ex,ser,tt){const x=pfParse(label,tt);if(!x.n&&n)x.n=n;x.c=pfCol(x.n);
  const a=(u,c,h,l)=>`<a class="${c}" href="${esc3(u)}" target="_blank" rel="noopener noreferrer"${l?` aria-label="${esc3(l)}"`:''}>${h}</a>`;
  openSheet(`<div class="pfz"><div class="pfz-top">${pfBk(x,1)}<div class="pfz-h">${x.k?`<span class="pfz-k">${esc3(x.k)}</span>`:''}<h2 id="sheetT">${esc3(x.name)}</h2><p class="pfz-s">${ser?esc3(ser)+' · ':''}${x.part&&ex.length?ex.length+1+' PDFs':'PDF'}</p></div></div>
   ${x.part?[{url,l:x.part}].concat(ex.map((e,k)=>({url:e.url,l:pfPart(e.label)||'PDF '+(k+2)}))).map(e=>`<p class="pfz-pt">${esc3(e.l)}</p><div class="pfz-b">${a(e.url,'btn',ic('eye',17)+'View','View '+e.l)}${a(pdfDl3(e.url),'btn ghost',ic('dl',17)+'Download','Download '+e.l)}</div>`).join(''):`<div class="pfz-b">${a(url,'btn',ic('eye',17)+'View')}${a(pdfDl3(url),'btn ghost',ic('dl',17)+'Download')}</div>`}
   ${ex.length&&!x.part?`<p class="pfz-sec">More in this paper</p>${ex.map((e,k)=>{const nm=pfCase(e.label)||'PDF '+(k+2);return `<div class="pfz-f" style="--d:${k+2}"><span class="pfz-fi">PDF</span><span class="pfz-ft"><b>${esc3(nm)}</b>${x.k?`<small>${esc3(pfCase(x.k))}</small>`:''}</span>${a(e.url,'pfz-ia',ic('eye',16),'View '+nm)}${a(pdfDl3(e.url),'pfz-ia',ic('dl',16),'Download '+nm)}</div>`}).join('')}`:''}
   </div>`);pfWatch(id)}
// v68: direct download of a Google Drive / Docs file
const pdfDl3=u=>{let m=/\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(u)||/[?&]id=([A-Za-z0-9_-]{10,})/.exec(u);
  if(m&&/^https:\/\/drive\.google\.com\//.test(u))return 'https://drive.google.com/uc?export=download&id='+m[1];
  m=/^https:\/\/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]{10,})/.exec(u);return m?'https://docs.google.com/'+m[1]+'/d/'+m[2]+'/export?format=pdf':u};
function openNotes(){push(notesView());loadPdf3().then(()=>{if(top()&&top().key==='notes')redraw()})}

/* ---------- one question card (Saved and Mistakes) ---------- */
function qCard(q,o){const rev=o.rev,pick=o.pick;
  return `<article class="card qc3" id="${o.id}"><div class="qc3-h"><b>Q${q.qidx+1}</b>${q.title||tOf(q.test_id)?`<span class="tag">${esc3(q.title||(tOf(q.test_id)||{}).title)}</span>`:''}${o.badge||''}<span style="flex:1"></span>${o.tools||''}</div>
  <div class="qc3-q">${esc3(q.q||'')}</div>${qImg(q.img)}
  <div class="qc3-o">${(q.options||[]).map((op,j)=>{if(!op&&!(q.oimg&&q.oimg[j]))return '';const cls=rev?(j===q.answer?' c':j===pick?' w':''):'';
    return `<${o.tap&&!rev?`button data-a="${o.tap}" data-n="${o.n}" data-j="${j}"`:'div'} class="opt3${cls}"><span class="k">${LT[j]}</span><span class="ot">${esc3(op||'')}${qImg(q.oimg&&q.oimg[j],'oi')}</span>${rev&&j===q.answer?ic('check',16):''}</${o.tap&&!rev?'button':'div'}>`}).join('')}</div>
  ${o.note||''}${rev&&(q.explanation||q.eimg)?`<details class="exp3 fold"><summary>Written solution</summary><p>${esc3(expText(q.explanation))}</p>${qImg(q.eimg)}</details>`:''}${o.foot||''}</article>`}

/* ---------- Saved questions ---------- */
let BM3=null;
function savedView(){return {t:'Saved questions',get s(){return BM3?`${BM3.length} saved`:''},key:'saved',html:()=>{
  if(BM3===null)return '<div class="card sk" style="height:180px"></div><div class="card sk" style="height:180px"></div>';
  if(!BM3.length)return `<div class="card empty"><span class="ti">${ic('bookmark',22)}</span><b>No saved questions yet</b><p>Tap the bookmark on any question during a test or its solutions to keep it here.</p></div>`;
  const G=new Map();BM3.forEach(x=>{if(!G.has(x.test_id))G.set(x.test_id,{title:x.title||(tOf(x.test_id)||{}).title||'Test',L:[]});G.get(x.test_id).L.push(x)});
  return [...G].map(([tid,g])=>`<div class="stack" style="gap:12px"><p class="gh">${esc3(g.title)} <span>${g.L.length}</span></p>${g.L.map(q=>qCard(q,{id:'bm'+tid+'_'+q.qidx,rev:!!q.solved,
     tools:`<button class="ib sm on" data-a="bmOff" data-t="${esc3(tid)}" data-i="${q.qidx}" aria-label="Remove from saved">${ic('bookmark',17)}</button>`,
     note:q.solved?'':`<p class="qc3-n">${ic('lock',14)}The correct answer shows here after you attempt this test.</p>`})).join('')}</div>`).join('')}}}
function openSaved(){BM3=null;push(savedView());rpc('cbt_bookmarks',{}).then(r=>{BM3=r&&r.ok?r.items||[]:[];if(!(r&&r.ok))toast3('Could not load saved questions.');if(top()&&top().key==='saved'){$('#scrS').textContent=`${BM3.length} saved`;redraw()}}).catch(()=>{BM3=[];redraw()})}
A.bmOff=async el=>{const tid=el.dataset.t,i=+el.dataset.i,card=root.getElementById('bm'+tid+'_'+i);if(card)card.classList.add('out3');
  let r=null;try{r=await rpc('cbt_bookmark',{p_test:tid,p_qidx:i,p_on:false})}catch(e){}
  if(!r||!r.ok){if(card)card.classList.remove('out3');toast3('Could not remove. Please try again.');return}
  clearOld('bm');try{if(typeof BM!=='undefined'&&BM)BM.delete(tid+':'+i)}catch(e){}
  setTimeout(()=>{BM3=BM3.filter(x=>!(x.test_id===tid&&x.qidx===i));$('#scrS').textContent=`${BM3.length} saved`;redraw();toast3('Removed from saved')},RM?0:260)};

/* ---------- Mistake notebook: what to revise, by subject, and a focused practice mode ----------
   Server: cbt_mistakes (list + counts, paged), cbt_mistake_done (mastered). Nothing new is stored. */
const MK3={kind:'all',sec:'',items:null,more:false,counts:null,st:{},open:{},n:0,busy:false};
async function mkLoad(off){if(MK3.busy)return;MK3.busy=true;let r=null;try{r=await rpc('cbt_mistakes',{p_offset:off,p_limit:15,p_kind:MK3.kind,p_sec:MK3.sec})}catch(e){}MK3.busy=false;
  if(!r||!r.ok){if(MK3.items===null)MK3.items=[];if(!MK3.counts)MK3.counts={wrong:0,skipped:0,mastered:0,secs:[]};toast3('Could not load your notebook. Please try again.');if(top()&&top().key==='mk')redraw();return}
  r.items.forEach(x=>{x._n=++MK3.n});MK3.items=off?MK3.items.concat(r.items):r.items;MK3.more=r.more;if(!MK3.sec&&MK3.kind==='all'||!MK3.counts)MK3.counts=r.counts;else MK3.counts=Object.assign({},r.counts,{secs:MK3.counts.secs});
  if(top()&&top().key==='mk'){const b=$('#scrB'),y=b.scrollTop;redraw();b.scrollTop=y}}
const mkRing=(p,sz)=>{const R=sz/2-5,Cc=2*Math.PI*R;return `<svg viewBox="0 0 ${sz} ${sz}" width="${sz}" height="${sz}" aria-hidden="true"><circle cx="${sz/2}" cy="${sz/2}" r="${R}" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="7"/><circle cx="${sz/2}" cy="${sz/2}" r="${R}" fill="none" stroke="var(--acc1)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${Cc.toFixed(1)}" stroke-dashoffset="${(Cc*(1-p)).toFixed(1)}" transform="rotate(-90 ${sz/2} ${sz/2})" class="mkr"/></svg>`};
function mkHero(){const c=MK3.counts,tot=c.wrong+c.skipped,all=tot+c.mastered,p=all?c.mastered/all:0;
  return `<section class="mkh"><div class="mkh-top"><div><small>TO REVISE</small><b>${N(tot)}</b><span>${tot===1?'question':'questions'} waiting for you</span></div>
    <div class="mkh-ring">${mkRing(p,96)}<span><b>${Math.round(p*100)}%</b><small>mastered</small></span></div></div>
   <div class="mkh-st"><div><i class="dw"></i><b>${N(c.wrong)}</b><small>Wrong</small></div><div><i class="ds"></i><b>${N(c.skipped)}</b><small>Skipped</small></div><div><i class="dm"></i><b>${N(c.mastered)}</b><small>Mastered</small></div></div>
   ${tot?`<button class="btn gold lg" data-a="mkPrac">${ic('play',17)}Practise ${MK3.sec?esc3(MK3.sec):'now'}</button>`:''}</section>`}
function mkSubjects(){const S=(MK3.counts.secs||[]).filter(s=>s.n>0);if(S.length<2)return '';const mx=Math.max(...S.map(s=>s.n));
  return `<section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>By subject</h2>${MK3.sec?'<button class="lnk" data-a="mkSec" data-v="">Show all</button>':''}</div>
   <div class="card mks">${S.map(s=>`<button class="mks-r${MK3.sec===s.sec?' on':''}" data-a="mkSec" data-v="${esc3(s.sec)}" aria-pressed="${MK3.sec===s.sec}"><span class="mks-t"><b>${esc3(s.sec)}</b><em>${s.n}</em></span><span class="mks-b"><i style="width:${Math.max(6,Math.round(s.n/mx*100))}%"></i></span></button>`).join('')}</div></section>`}
function mkRow(it){const S=MK3.st[it._n]||{},rev=S.pick!=null||!!S.show,open=MK3.open[it._n],t=it.title||(tOf(it.test_id)||{}).title||'Test';
  if(!open)return `<button class="card mkq" id="mk${it._n}" data-a="mkOpen" data-n="${it._n}"><span class="mkq-h"><b>Q${it.qidx+1}</b><span class="mut">${esc3(t)}</span>${it.sec?`<span class="tag">${esc3(it.sec)}</span>`:''}</span>
    <span class="mkq-q">${esc3(it.q||'')}</span><span class="mkq-f">${it.kind==='wrong'?`<span class="st err">You chose ${LT[it.mine]||'-'}</span>`:'<span class="st">Skipped</span>'}<span class="mut">Tap to practise</span>${ic('down',16)}</span></button>`;
  return qCard(it,{id:'mk'+it._n,n:it._n,rev,pick:S.pick,tap:'mkPick',badge:it.kind==='wrong'?`<span class="st err">You chose ${LT[it.mine]||'-'}</span>`:'<span class="st">Skipped</span>',
    tools:`<button class="ib sm" data-a="mkClose" data-n="${it._n}" aria-label="Fold">${ic('x',16)}</button>`,
    note:rev&&S.pick!=null?`<p class="qc3-r ${S.pick===it.answer?'ok':'bad'}">${S.pick===it.answer?'Correct! Well done.':`Not quite. The correct answer is ${LT[it.answer]}.`}</p>`:'',
    foot:rev?`<div class="g2 qc3-f"><button class="btn sm" data-a="mkDone" data-n="${it._n}">${ic('check',15)}Mastered</button><button class="btn sm ghost" data-a="mkAgain" data-n="${it._n}">Try again</button></div>`
     :`<div class="qc3-f row"><span class="mut" style="flex:1;font-size:13px">Pick your answer</span><button class="btn sm ghost" data-a="mkShow" data-n="${it._n}">Show answer</button></div>`})}
function mkView(){return {t:'Mistake notebook',s:'Turn every mistake into marks',key:'mk',html:()=>{const c=MK3.counts;
  if(MK3.items===null||!c)return '<div class="card sk" style="height:230px"></div><div class="card sk" style="height:140px"></div><div class="card sk" style="height:120px"></div>';
  const tot=c.wrong+c.skipped;
  if(!tot&&!MK3.items.length)return mkHero()+`<div class="card empty"><span class="ti g">${ic('check',22)}</span><b>${c.mastered?'Everything mastered!':'Your notebook is empty'}</b><p>${c.mastered?'Every question you got wrong is now mastered. Keep taking tests.':'Questions you get wrong or skip in tests collect here, so you can practise them until you get them right.'}</p></div>`;
  return mkHero()+mkSubjects()+`<div class="seg" role="tablist">${[['all','All',tot],['wrong','Wrong',c.wrong],['skipped','Skipped',c.skipped]].map(t=>`<button role="tab" aria-selected="${MK3.kind===t[0]}" class="${MK3.kind===t[0]?'on':''}" data-a="mkKind" data-v="${t[0]}">${t[1]}<small>${t[2]}</small></button>`).join('')}</div>
   <div class="stack" style="gap:10px">${MK3.items.length?MK3.items.map(mkRow).join(''):`<div class="card empty"><span class="ti">${ic('search',22)}</span><b>Nothing here</b><p>No questions match this filter.</p></div>`}</div>
   ${MK3.more?`<button class="btn lg ghost" data-a="mkMore">${MK3.busy?'Loading…':'Show more questions'}</button>`:''}`}}}
function openMistakes(){MK3.kind='all';MK3.sec='';MK3.items=null;MK3.st={};MK3.open={};push(mkView());mkLoad(0)}
const mkKeep=fn=>{const b=$('#scrB'),y=b.scrollTop;fn();redraw();b.scrollTop=y};
A.mkOpen=el=>mkKeep(()=>{MK3.open[+el.dataset.n]=1});
A.mkClose=el=>mkKeep(()=>{delete MK3.open[+el.dataset.n];delete MK3.st[+el.dataset.n]});
A.mkPick=el=>mkKeep(()=>{MK3.st[+el.dataset.n]={pick:+el.dataset.j};if(navigator.vibrate)navigator.vibrate(8)});
A.mkShow=el=>mkKeep(()=>{MK3.st[+el.dataset.n]={show:1}});
A.mkAgain=el=>mkKeep(()=>{delete MK3.st[+el.dataset.n]});
A.mkKind=el=>{MK3.kind=el.dataset.v;MK3.st={};MK3.open={};MK3.items=[];MK3.more=false;mkKeep(()=>{});mkLoad(0)};
A.mkSec=el=>{MK3.sec=el.dataset.v;MK3.st={};MK3.open={};MK3.items=[];MK3.more=false;mkKeep(()=>{});mkLoad(0)};
A.mkMore=()=>{mkLoad(MK3.items.length);mkKeep(()=>{})};
async function mkMaster(it){let r=null;try{r=await rpc('cbt_mistake_done',{p_test:it.test_id,p_qidx:it.qidx,p_on:true})}catch(e){}
  if(!r||!r.ok)return false;clearOld('mk');const c=MK3.counts;if(c){c[it.kind]=Math.max(0,c[it.kind]-1);c.mastered++;const s=(c.secs||[]).find(x=>x.sec===it.sec);if(s)s.n=Math.max(0,s.n-1)}
  if(MK3.items)MK3.items=MK3.items.filter(x=>!(x.test_id===it.test_id&&x.qidx===it.qidx));return true}
A.mkDone=async el=>{const n=+el.dataset.n,it=(MK3.items||[]).find(x=>x._n===n);if(!it)return;const card=root.getElementById('mk'+n);if(card)card.classList.add('out3');
  const ok=await mkMaster(it);if(!ok){if(card)card.classList.remove('out3');toast3('Could not save. Please try again.');return}
  setTimeout(()=>{mkKeep(()=>{});toast3('Marked as mastered')},RM?0:260)};

/* practice mode: one question at a time, instant feedback, master it or keep it, a short summary at the end */
const PR={q:[],i:0,pick:null,right:0,done:0,mastered:0};
function pracView(){return {t:'Practice',get s(){return PR.q.length?`${MK3.sec||'All subjects'}, ${PR.q.length} question${PR.q.length===1?'':'s'}`:''},key:'prac',html:()=>{
  if(!PR.q.length)return '<div class="card sk" style="height:300px"></div>';
  if(PR.i>=PR.q.length){const p=PR.done?Math.round(PR.right/PR.done*100):0;
    return `<section class="mkh pr-end"><div class="mkh-ring" style="margin:0 auto">${mkRing(p/100,120)}<span><b>${p}%</b><small>right</small></span></div>
     <h2>${p>=80?'Brilliant!':p>=50?'Good progress!':'Keep going!'}</h2><p>You answered <b>${PR.right}</b> of <b>${PR.done}</b> correctly and mastered <b>${PR.mastered}</b> ${PR.mastered===1?'question':'questions'}.</p>
     <div class="g2" style="grid-template-columns:1fr 1fr;width:100%"><button class="btn gold" data-a="mkPrac">${ic('play',16)}Practise again</button><button class="btn ghost on-dark" data-a="back">Back to notebook</button></div></section>`}
  const it=PR.q[PR.i],rev=PR.pick!=null,ok=rev&&PR.pick===it.answer;
  return `<div class="pr-top"><span>Question <b>${PR.i+1}</b> of ${PR.q.length}</span><span class="pr-sc">${ic('check',14)}${PR.right} right</span></div>
   <div class="pr-bar"><i style="width:${(PR.i/PR.q.length*100).toFixed(1)}%"></i></div>
   <div class="pr-card">${qCard(it,{id:'pr'+it._n,rev,pick:PR.pick,tap:'prPick',n:it._n,badge:it.sec?`<span class="tag">${esc3(it.sec)}</span>`:'',
     note:rev?(PR.pick<0?`<p class="qc3-r">The correct answer is ${LT[it.answer]}.</p>`:`<p class="qc3-r ${ok?'ok':'bad'}">${ok?'Correct! You have got this one.':`Not quite. The correct answer is ${LT[it.answer]}.`}</p>`):''})}</div>
   ${rev?`<div class="pr-ft"><button class="btn ghost" data-a="prNext">Keep for later</button><button class="btn" data-a="prMaster">${ic('check',16)}Mastered, next</button></div>`
    :`<div class="pr-ft one"><button class="btn ghost" data-a="prSkip">Show answer</button></div>`}`}}}
A.mkPrac=async()=>{PR.q=[];PR.i=0;PR.pick=null;PR.right=0;PR.done=0;PR.mastered=0;if(!(top()&&top().key==='prac'))push(pracView());else redraw();
  let r=null;try{r=await rpc('cbt_mistakes',{p_offset:0,p_limit:50,p_kind:MK3.kind,p_sec:MK3.sec})}catch(e){}
  if(!r||!r.ok||!r.items.length){toast3(r&&r.ok?'Nothing to practise here.':'Could not load questions. Please try again.');back();return}
  r.items.forEach(x=>{x._n=++MK3.n});PR.q=r.items.sort(()=>Math.random()-.5);$('#scrS').textContent=pracView().s;redraw()};
const prRedraw=()=>{redraw();$('#scrB').scrollTop=0};
A.prPick=el=>{if(PR.pick!=null)return;PR.pick=+el.dataset.j;PR.done++;if(PR.pick===PR.q[PR.i].answer)PR.right++;if(navigator.vibrate)navigator.vibrate(PR.pick===PR.q[PR.i].answer?8:[10,40,10]);redraw()};
A.prSkip=()=>{PR.pick=-1;PR.done++;redraw()};
A.prNext=()=>{PR.i++;PR.pick=null;prRedraw()};
A.prMaster=async el=>{el.disabled=true;const ok=await mkMaster(PR.q[PR.i]);if(ok)PR.mastered++;else toast3('Could not save, kept for later.');PR.i++;PR.pick=null;prRedraw()};

/* ================= PROFILE, SETTINGS, EXAM COUNTDOWN, HELP and SIGN OUT in the new design =================
   The data stays where it always was: profile cbt_pf_<mobile> and countdown cbt_cd_<mobile> on the phone, which the
   app also keeps on the student's account (cbt_keep, v56) on every save; sound cbt_snd; notifications cbt_np. */
/* the student's category: class and target exam. Asked on the first open (cannot be skipped), changed any time in
   Profile, Settings → Class and exam, the menu, or the bar on the Tests page. The Tests page shows that category's series. */
const PF3={cls:['Class 9','Class 10','Class 11','Class 12','Dropper'],exam:['NEET','JEE','CBSE','CUET'],
  f:[['name','Full name','text','Your name','name'],['email','Email','email','name@example.com','email'],['phone','Alternate phone','tel','Optional','tel'],['school','School / Coaching','text','School or coaching name','organization'],['city','City','text','Your city','address-level2']]};
let PFD=null;
/* v130, v183: ONE profile page. A dark studio with the picture and name; the goal, medals and details slide over it as you
   scroll (the hero fades and the photo + name move up into the top bar). Details are read-only; "Edit" opens a sheet. */
const pfHint='<i class="pf3-no">Not added</i>';
const pfDob=d=>/^\d{4}-\d\d-\d\d$/.test(d||'')?d.slice(8)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'';
function profileView(){return {t:'My profile',s:'',key:'prof',bleed:1,right:()=>`<button class="ib" data-a="pfMore" aria-label="More options" aria-haspopup="dialog">${ic('dots',20)}</button>`,html:()=>{
  const o=stuProf(),R=allRes(),st=stats(R),nm=(o.name||(AUTH&&AUTH.name)||'').trim()||'Student',v=x=>x?esc3(x):pfHint,row=(k,x)=>`<div class="pf3-r"><span>${k}</span><b>${x}</b></div>`,m=xpMe(),L=myLv(),f=myFace(),P=myPins(),goal=goalLine(o),set=o.av||o.photo,
   where=[o.exam&&goalName(o.exam),o.cls,o.city].filter(Boolean).join(', '),pins=[...P,...Array(3-P.length).fill(null)];
  return `<section class="pf3" style="--p:0"><div class="pf3-hero lu-stg pro"><div class="pf3-in">
    <button class="lu-cam${f.fr>2?' big':''}" data-a="f" data-k="custom" aria-label="Change picture">${luPf(f,118,{fr:f.fr})}<i>${ic('pen',16)}</i></button>
    <b class="pf3-n">${nmH(nm,isDr())}</b><small class="pf3-p">${where?esc3(where):'+91 '+esc3(typeof maskMob==='function'&&AUTH?maskMob(AUTH.mobile):'')}</small>
    <button class="lu-lv" data-a="f" data-k="lvl">${crest(L.i,32)}Level ${L.n}, ${esc3(L.name)}</button>
    <div class="lu-ac"><button class="btn lu-gold" data-a="f" data-k="custom">${ic('pen',17)}Customise</button><button class="btn" data-a="luShare">${ic('share',17)}Share card</button></div>
   </div></div>
   <div class="pf3-sheet lu-b">
    ${set?`<button class="card lu-nx gl" data-a="luGoal"><span class="gt">${ic('target',22)}</span><span><b>${goal?esc3(goal):'Set your goal'}</b><small>${o.dream?'My goal: '+esc3(o.dream):'Target marks and dream college'}</small></span>${ic('right',17)}</button>`
     :`<button class="card lu-nx su" data-a="f" data-k="custom"><span><b>Set up your profile</b><small>Picture, details and goal. Takes one minute.</small></span><span class="btn sm lu-gold">Start</span></button>`}
    <section class="card lu-s4" style="--n:4"><div><b>${fmtN(m.xp||0)}</b><small>XP</small></div><div><b>${fmtN(m.streak||0)}</b><small>Day streak</small></div><div><b>${st.avg!=null?Math.round(st.avg):0}%</b><small>Average</small></div><div><b>${awCount(m)}</b><small>Medals</small></div></section>
    ${luH('My best medals','<button class="lu-all" data-a="f" data-k="medals">See all</button>')}
    <section class="card lu-shw">${pins.map(a=>a?`<button data-a="awOpen" data-k="${a.k}">${medalI(a.k,104,true)}<b>${esc3(a.name)}</b></button>`:`<button data-a="f" data-k="medals"><i>${ic('medal',26)}</i><b class="mut">Win a medal</b></button>`).join('')}</section>
    ${pfMonth(R)}
    <div class="pf3-c"><div class="pf3-h"><h3>Personal details</h3><button class="pf3-ed" data-a="pfEdit">${ic('pen',14)}Edit</button></div>
     ${row('Name',esc3(nm))}<div class="pf3-r"><span>Mobile number</span><b>+91 ${esc3(AUTH?AUTH.mobile:'')} <button class="pf3-ed" data-a="f" data-k="mobile" style="display:inline-flex;margin-left:6px">Change</button></b></div>${row('E-mail',v(o.email))}${row('Gender',v(o.gender))}${row('Date of birth',v(pfDob(o.dob)))}${row('State',v(o.state))}${row('City / Village / Town',v(o.city))}</div>
    <div class="pf3-c"><div class="pf3-h"><h3>More about you</h3><button class="pf3-ed" data-a="pfEdit">${ic('pen',14)}Edit</button></div>
     ${row('School / Coaching',v(o.school))}${row('Parent / Guardian',v(o.parent))}${row('Dream college',v(o.dream))}${o.phone?row('Alternate phone',esc3(o.phone)):''}${o.about?row('About or goal',esc3(o.about)):''}</div>
    <div class="pf3-c"><div class="pf3-h"><h3>Exam goal</h3><button class="pf3-ed" data-a="catEdit">${ic('target',14)}Change</button></div>
     ${row('Preparing for',o.exam&&o.cls?esc3(goalName(o.exam)+' · '+o.cls):pfHint)}</div>
    <section class="card lu-ls">${luRow('gear','Settings','Theme, sound and notifications','f','settings')}</section>
   </div></section>`},
  after:()=>{const b=$('#scrB');if(!b.dataset.pf){b.dataset.pf=1;b.addEventListener('scroll',pfScroll,{passive:true})}pfScroll()},
  leave:()=>{scr.classList.remove('pfmini')}}}
/* this month: the days with a submitted test */
function pfMonth(R){const n=new Date(nowMs()),y=n.getFullYear(),mo=n.getMonth(),days=new Date(y,mo+1,0).getDate(),off=(new Date(y,mo,1).getDay()+6)%7,td=n.getDate(),on=new Set();R.forEach(r=>{const d=new Date(r.at);if(d.getFullYear()===y&&d.getMonth()===mo)on.add(d.getDate())});
  return `${luH(n.toLocaleDateString('en-IN',{month:'long'}),`<small>${on.size?`Tests on ${on.size} day${on.size===1?'':'s'}`:'No tests yet this month'}</small>`)}<section class="card lu-cal">${SKD.map(d=>`<small>${d}</small>`).join('')}${'<span></span>'.repeat(off)}${Array.from({length:days},(_,k)=>{const d=k+1;return `<i class="${on.has(d)?'on':d>td?'no':''}${d===td?' td':''}">${d}</i>`}).join('')}</section>`}
/* the photo and name move up into the top bar as the details cover the hero */
const PFM={on:false};
function pfScroll(){const t=top();if(!t||t.key!=='prof')return;const b=$('#scrB'),y=b.scrollTop,p=Math.max(0,Math.min(1,y/190)),R=$('.pf3');if(R)R.style.setProperty('--p',p.toFixed(3));
  const on=p>=.9;scr.classList.toggle('solid',on);if(on===PFM.on&&scr.classList.contains('pfmini')===on)return;PFM.on=on;scr.classList.toggle('pfmini',on);
  const h=$('#scrT');if(h){if(on){const o=stuProf();h.innerHTML=`<span class="pf3-mt">${luPf(myFace(),30)}<b>${esc3((o.name||(AUTH&&AUTH.name)||'Student').trim())}</b></span>`}else h.textContent='My profile'}}
A.profile=()=>{PFD=Object.assign({},stuProf());closeLayer();PFM.on=false;push(profileView())};
const pfForm=()=>{};
const IN_ST=['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry'];
const IN_CT=['Agra','Ahmedabad','Ajmer','Aligarh','Allahabad (Prayagraj)','Alwar','Amritsar','Aurangabad','Bareilly','Bengaluru','Bhilai','Bhilwara','Bhopal','Bhubaneswar','Bikaner','Chandigarh','Chennai','Coimbatore','Dehradun','Delhi','Dhanbad','Faridabad','Ghaziabad','Gorakhpur','Guwahati','Gurugram','Gwalior','Hyderabad','Indore','Jabalpur','Jaipur','Jalandhar','Jammu','Jamshedpur','Jhunjhunu','Jodhpur','Kanpur','Kochi','Kolkata','Kota','Kozhikode','Lucknow','Ludhiana','Madurai','Meerut','Mumbai','Mysuru','Nagpur','Nashik','Navi Mumbai','Noida','Patna','Pune','Raipur','Rajkot','Ranchi','Sikar','Srinagar','Surat','Thane','Thiruvananthapuram','Udaipur','Vadodara','Varanasi','Vijayawada','Visakhapatnam'];
const FOF=(n,l,v,x)=>`<label class="fo"><span>${l}</span><input name="${n}" ${x||''} maxlength="80" value="${esc3(v||'')}"></label>`;
function pfEditHtml(){const o=stuProf(),nm=(o.name||(AUTH&&AUTH.name)||'').trim(),sp=nm.indexOf(' '),fn=sp<0?nm:nm.slice(0,sp),ln=sp<0?'':nm.slice(sp+1).trim(),g=o.gender||'';
  return `<h2 id="sheetT" style="text-align:center;margin-bottom:14px">Edit profile</h2><div class="fo-g">
   <div class="fo-2">${FOF('fn','First name',fn,'autocomplete="given-name" placeholder="First name"')}${FOF('ln','Last name',ln,'autocomplete="family-name" placeholder="Last name"')}</div>
   ${FOF('email','E-mail',o.email,'type="email" autocomplete="email" placeholder="name@example.com"')}
   <div class="fo fo-ph"><span>Mobile number</span><div><b>+91</b><em>${esc3(AUTH?AUTH.mobile:'')}</em><button type="button" class="lnk" data-a="f" data-k="mobile">Change</button></div></div>
   <div class="fo-gd" role="radiogroup" aria-label="Gender">${['Male','Female'].map(x=>`<button type="button" class="${g===x?'on':''}" role="radio" aria-checked="${g===x}" data-gd="${x}"><i></i>${x}</button>`).join('')}</div>
   <div class="fo-2">${FOF('state','State',o.state,'list="dlSt" autocomplete="off" placeholder="Choose or type"')}${FOF('city','City',o.city,'list="dlCt" autocomplete="off" placeholder="Choose or type"')}</div>
   <datalist id="dlSt">${IN_ST.map(x=>`<option value="${x}">`).join('')}</datalist><datalist id="dlCt">${IN_CT.map(x=>`<option value="${x}">`).join('')}</datalist>
   <label class="fo"><span>Date of birth</span><input name="dob" type="date" min="1960-01-01" max="${new Date().toISOString().slice(0,10)}" value="${esc3(o.dob||'')}"></label>
   <p class="fo-t">Optional</p>
   ${FOF('school','School or coaching',o.school,'autocomplete="organization" placeholder="School or coaching name"')}
   <div class="fo-2">${FOF('parent','Parent / Guardian',o.parent,'placeholder="Name"')}${FOF('dream','Dream college',o.dream,'placeholder="e.g. AIIMS Delhi"')}</div>
   <label class="fo"><span>About or goal</span><textarea name="about" rows="2" maxlength="300" placeholder="e.g. Aim for 650+ in NEET">${esc3(o.about||'')}</textarea></label>
   ${o.photo?'<button class="lnk" data-a="pfRm" style="align-self:center">Remove photo</button>':''}</div>
   <button class="btn lg" data-a="pfSave" style="margin-top:16px">Update details</button>`}
A.pfEdit=()=>{openSheet(pfEditHtml());
  sheet.onclick=e=>{const b=e.target.closest('[data-gd]');if(!b)return;const on=b.classList.contains('on');sheet.querySelectorAll('[data-gd]').forEach(x=>{x.classList.remove('on');x.setAttribute('aria-checked','false')});if(!on){b.classList.add('on');b.setAttribute('aria-checked','true')}}};
/* saves the profile on the phone and on the account. nm = the name when it goes to the server too (the name and e-mail are
   the account's own, so the team sees them), '' when neither changed */
function pfStore(o,nm){try{pfSave(o);if(typeof pfHdr==='function')pfHdr()}catch(e){toast3('Could not save. Please try again.');return false}
  if(nm&&typeof meSaveAcc==='function'&&nm.length>1)meSaveAcc(nm,o.email||'').then(r=>{
    if(r&&r.ok){const k=stuProf();if(k.name===r.name){const c=Object.assign({},k);delete c.name;pfSave(c)}if(top()&&top().key==='prof'&&!layer)redraw()}
    else if(r&&r.status!==404&&!authErr(r))toast3('Name and e-mail are not on your account yet. Please save again.')}).catch(()=>{});
  return true}
A.pfSave=()=>{const o=Object.assign({},stuProf());sheet.querySelectorAll('input[name],textarea[name]').forEach(i=>{o[i.name]=i.value.trim()});
  const g=sheet.querySelector('[data-gd].on');o.gender=g?g.dataset.gd:'';
  o.name=((o.fn||'')+' '+(o.ln||'')).trim();delete o.fn;delete o.ln;if(!o.name||(AUTH&&o.name===(AUTH.name||'').trim()))delete o.name;
  if(o.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)){toast3('Please check your email');return}
  if(o.dob&&(o.dob>new Date().toISOString().slice(0,10)||o.dob<'1940-01-01')){toast3('Please check your date of birth');return}
  if(!pfStore(o,(o.name||(AUTH&&AUTH.name)||'').trim()))return;
  closeLayer();toast3('Profile saved');if(top()&&top().key==='prof'){PFM.on=false;redraw()}setTimeout(()=>softRender(),350)};
/* ---------- change my mobile number (app20.js meChangeMobile, supabase_v151) ----------
   Only here, signed in, with the access code: the store page never changes the account's number. */
const MOBC={busy:0};
function openMob(){if(!AUTH)return;MOBC.busy=0;
  openSheet(`<span class="ti g" style="margin-bottom:12px">${ic('phone',22)}</span><h2 id="sheetT">Change mobile number</h2><p class="sub">Now: <b>+91 ${esc3(AUTH.mobile)}</b>. Your tests, results, purchases and wallet move to the new number.</p>
   <label class="fl"><span>New mobile number</span><input class="inp" id="mb1" type="tel" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="10-digit mobile number"></label>
   <label class="fl" style="margin-top:12px"><span>Type it again</span><input class="inp" id="mb2" type="tel" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="10-digit mobile number"></label>
   <label class="fl" style="margin-top:12px"><span>Your access code</span><input class="inp" id="mb3" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="The code you sign in with"></label>
   <p class="hint" id="mbE" role="alert" style="color:var(--err);min-height:18px;margin:6px 0"></p>
   <p class="hint">Check the number well: after this you sign in with it. You can change it 2 times in 30 days. <button type="button" class="lnk" data-a="setHelp">Code lost? Chat with us</button></p>
   <div class="sheet-ft"><button class="btn ghost" data-a="close">Cancel</button><button class="btn" data-a="mobGo">Change number</button></div>`)}
A.mobGo=async el=>{if(MOBC.busy||!AUTH)return;const v=q=>(sheet.querySelector(q)||{}).value||'',d=x=>x.replace(/\D/g,'').slice(-10),a=d(v('#mb1')),b=d(v('#mb2')),c=v('#mb3').trim(),
   er=m=>{const e=sheet.querySelector('#mbE');if(e)e.textContent=m;else toast3(m)};
  if(!/^[6-9]\d{9}$/.test(a))return er('Please enter a valid 10-digit mobile number.');
  if(a!==b)return er('The two numbers do not match.');
  if(a===AUTH.mobile)return er('This is already your number.');
  if(c.length<4)return er('Please enter your access code.');
  er('');MOBC.busy=1;el.disabled=true;el.textContent='Changing…';let r=null;
  try{r=await meChangeMobile(a,c)}catch(e){r={ok:false,error:'network'}}
  MOBC.busy=0;
  if(!r||!r.ok){el.disabled=false;el.textContent='Change number';if(!authErr(r))er(errText(r));return}
  /* everything drawn so far belongs to the old number: Done starts the app again */
  openSheet(`<span class="ti g" style="margin-bottom:12px">${ic('check',22)}</span><h2 id="sheetT">Number changed</h2><p class="sub">Your new number is <b>+91 ${esc3(AUTH.mobile)}</b>. Sign in with it from now on, with the same access code. The store uses it too.</p>
   <button class="btn blk" data-a="mobDone" style="margin-top:6px">Done</button>`)};
A.mobDone=()=>location.reload();
A.pfRm=()=>{const o=Object.assign({},stuProf());delete o.photo;try{pfSave(o);if(typeof pfHdr==='function')pfHdr()}catch(e){}closeLayer();if(top()&&top().key==='prof'){PFM.on=false;redraw()}toast3('Photo removed')};
/* ---------- exam countdown editor ---------- */
const CDU3=[['months','Months'],['weeks','Weeks'],['days','Days'],['hours','Hours'],['minutes','Minutes'],['seconds','Seconds']];
const CDQ=[['NEET 2027','2027-05-02T14:00'],['JEE Main 2027','2027-01-22T09:00'],['JEE Advanced 2027','2027-05-23T09:00'],['CUET 2027','2027-05-15T09:00']];
let CDE3=null;
const cdk3=()=>'cbt_cd_'+(AUTH&&AUTH.mobile);
const pad2=n=>String(n).padStart(2,'0');
const dtLocal=t=>{const d=new Date(t);return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`};
function cdSheet(){const c=CDE3;openSheet(`<h2 id="sheetT">Exam countdown</h2><p class="sub">Only you see this. It is kept on your account.</p>
  <div class="fg"><h3>Quick pick</h3><div class="chips wrap">${CDQ.map(q=>`<button class="${c.name===q[0]?'on':''}" data-cq="${q[0]}" data-cqd="${q[1]}">${q[0]}</button>`).join('')}</div></div>
  <label class="fl"><span>Exam or event name</span><input class="inp" id="cdN" maxlength="30" placeholder="e.g. NEET 2027" value="${esc3(c.name)}"></label>
  <label class="fl"><span>Date and time</span><input class="inp" id="cdD" type="datetime-local" value="${c.date}"></label>
  <div class="fg"><h3>Show these</h3><div class="chips wrap">${CDU3.map(u=>`<button class="${c.units.includes(u[0])?'on':''}" aria-pressed="${c.units.includes(u[0])}" data-cu="${u[0]}">${u[1]}</button>`).join('')}</div></div>
  <div class="sheet-ft">${c.had?'<button class="btn ghost" data-cdx>Remove</button>':'<button class="btn ghost" data-a="close">Cancel</button>'}<button class="btn" data-cds>Save countdown</button></div>`);
  sheet.onclick=e=>{const read=()=>{const n=sheet.querySelector('#cdN'),d=sheet.querySelector('#cdD');if(n)c.name=n.value;if(d)c.date=d.value};
   const q=e.target.closest('[data-cq]');if(q){c.name=q.dataset.cq;c.date=q.dataset.cqd;cdSheet();return}
   const u=e.target.closest('[data-cu]');if(u){read();const i=c.units.indexOf(u.dataset.cu);i>-1?c.units.splice(i,1):c.units.push(u.dataset.cu);const y=sheet.scrollTop;cdSheet();sheet.scrollTop=y;return}
   if(e.target.closest('[data-cdx]')){try{LS.del(cdk3())}catch(e2){}closeLayer();toast3('Countdown removed');softRender();return}
   if(e.target.closest('[data-cds]')){read();const n=c.name.trim(),t=new Date(c.date).getTime();if(!n){toast3('Enter the exam name');return}if(!c.date||isNaN(t)){toast3('Pick a date');return}if(!c.units.length){toast3('Pick at least one unit');return}
    let old=null;try{old=cdGet()}catch(e2){}const iso=new Date(t).toISOString();
    try{LS.set(cdk3(),{name:n,date:iso,start:old&&old.date===iso&&old.start?old.start:Date.now(),units:CDU3.map(x=>x[0]).filter(k=>c.units.includes(k))})}catch(e2){toast3('Could not save');return}
    closeLayer();toast3('Countdown saved');softRender()}}}
A.cdEdit=()=>{let c=null;try{c=cdGet()}catch(e){}CDE3={name:c?c.name:'',date:dtLocal(c?c.date:Date.now()+30*DAY),units:c?c.units.slice():['days','hours','minutes'],had:!!c};closeLayer();setTimeout(cdSheet,RM?0:60)};

/* ---------- settings ---------- */
const sndOn3=()=>{try{return LS.get('cbt_snd',true)!==false}catch(e){return true}};
const npOn3=()=>{try{return npOn()}catch(e){return false}};
const standalone3=()=>{try{return isStandalone()}catch(e){return false}};
function setRow(i,t,d,a,right){return `<button class="row" data-a="${a}"><span class="ti g">${ic(i,19)}</span><span><b>${t}</b>${d?`<small>${d}</small>`:''}</span>${right||ic('right',18)}</button>`}
const tgl=on=>`<span class="tgl${on?' on':''}" aria-hidden="true"><i></i></span>`;
function settingsView(){return {t:'Settings',s:'Your account and the app',key:'set',html:()=>{let c=null;try{c=cdGet()}catch(e){}
  return `<div class="stack" style="gap:10px"><p class="gh">Account</p><div class="card rows">${setRow('user','Profile','Name, photo, class and target exam','profile')}${setRow('phone','Mobile number',AUTH?'+91 '+esc3(maskMob(AUTH.mobile))+', tap to change':'','f" data-k="mobile')}${setRow('book','Class and exam',catOk()?esc3(catTxt()):'Not chosen yet','catEdit')}${setRow('target','Exam countdown',c?esc3(c.name)+', '+dS(c.date):'Set your exam date','cdEdit')}${setRow('receipt','My purchases','Your orders and receipts','purchases')}${setRow('sun','Theme and colours',esc3(themeLabel()),'setTheme')}</div></div>
  <div class="stack" style="gap:10px"><p class="gh">App</p><div class="card rows">${setRow('bell','Phone notifications',npOn3()?'On, new notices appear on your phone':'Get new notices on your phone','setNp',tgl(npOn3()))}${setRow('mega','Opening sound',sndOn3()?'On, a soft sound with the opening animation':'Off, the app opens silently','setSnd',tgl(sndOn3()))}${standalone3()?'':setRow('dl','Install the app','Open it from your home screen, full screen','setInstall')}</div></div>
  <div class="stack" style="gap:10px"><p class="gh">Help</p><div class="card rows">${setRow('mail','Chat with support','WhatsApp or Telegram','setHelp')}${setRow('info','About us','','setAbout')}${setRow('file','Terms and conditions','','setTerms')}${setRow('file','Privacy policy','','setPrivacy')}${setRow('file','Refund policy','','setRefund')}</div></div>
  <div class="stack" style="gap:10px"><p class="gh">Additional settings</p><div class="card rows">${setRow('trash','Account deletion','Remove your account and data permanently','delAcc')}</div></div>
  <button class="btn lg ghost danger3" data-a="setOut">${ic('out',17)}Log out</button>`}}}
A.settings=()=>{closeLayer();push(settingsView())};
A.setTheme=()=>openTheme();
A.setSnd=()=>{const on=!sndOn3();try{LS.set('cbt_snd',on)}catch(e){}toast3(on?'Opening sound on':'Opening sound off');redraw()};
A.setNp=async()=>{try{await npToggle()}catch(e){toast3('Could not change notifications')}setTimeout(()=>{if(top()&&top().key==='set')redraw()},300)};
A.setPrivacy=()=>window.open('privacy','_blank','noopener');A.setRefund=()=>window.open('refund','_blank','noopener');
A.setInstall=()=>{if(standalone3()){toast3('The app is already installed');return}
  try{if(typeof DIP!=='undefined'&&DIP){const p=DIP;DIP=null;p.prompt();return}}catch(e){}
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent),st=ios?['Open this site in <b>Safari</b>','Tap the <b>Share</b> button','Tap <b>Add to Home Screen</b>, then <b>Add</b>']:['Tap the <b>⋮</b> menu at the top right of Chrome','Tap <b>Install app</b> (or <b>Add to Home screen</b>)','Tap <b>Install</b>, then open the app from your home screen'];
  openSheet(`<span class="ti g" style="margin-bottom:12px">${ic('dl',22)}</span><h2 id="sheetT">Install the app</h2><p class="sub">Full screen, from your home screen. No app store needed.</p><ol class="steps3">${st.map((s,i)=>`<li><b>${i+1}</b><span>${s}</span></li>`).join('')}</ol><button class="btn blk" data-a="close" style="margin-top:14px">Got it</button>`)};
/* the texts of About, Terms and support come from the classic app, so there is one copy to keep up to date */
function grabSheet(fn){let h='';try{const s=window.sheet;window.sheet=x=>{h=x};try{fn()}finally{window.sheet=s}}catch(e){}return h}
function legalPage(t,fn){const raw=grabSheet(fn),i=raw.indexOf('<div class="legal">');push({t,s:'',key:'legal',html:()=>i>-1?`<div class="card p legal3">${raw.slice(i)}</div>`:`<div class="card empty"><b>Could not open this page</b></div>`})}
A.setAbout=()=>legalPage('About us',()=>openAbout());
A.setTerms=()=>legalPage('Terms and conditions',()=>openTerms());
A.setHelp=()=>{let b='';try{SUPMSG='';b=supBtns()}catch(e){}openSheet(`<span class="ti g" style="margin-bottom:12px">${ic('mail',22)}</span><h2 id="sheetT">Chat with support</h2><p class="sub">Our student support team replies on chat. Choose where you want to talk.</p><div class="sup3">${b}</div><p class="hint" style="text-align:center">Chat only. Calls are not available.</p>${socH()?`<p class="hsoc-t">Follow us</p><div class="hsoc">${socH()}</div>`:''}`)};
A.setOut=()=>openSheet(`<span class="ti" style="margin-bottom:12px">${ic('out',22)}</span><h2 id="sheetT">Do you want to log out?</h2><p class="sub">Your tests, results and notes stay on your account. Log in again with your mobile number any time.</p><div class="sheet-ft"><button class="btn ghost" data-a="close">Cancel</button><button class="btn danger3" data-a="setOutGo">Log out</button></div>`);
A.setOutGo=()=>{closeLayer();unwind(()=>{try{doSignOut()}catch(e){location.reload()}})};

/* ================= MY PURCHASES, RECEIPT and ACCOUNT DELETION (supabase_v101_orders_delete.sql) =================
   My purchases lists the student's own PAID store orders (free ones too). An order opens as a receipt that "prints"
   out of a small machine; Download / Share make a picture of the receipt on the phone (nothing is sent anywhere).
   Account deletion is a REQUEST that the team handles; the app never deletes anything by itself. */
const PUR={d:null,at:0,busy:0,err:'',sel:-1};
function purLoad(force){if(PUR.busy||(PUR.d&&!force&&Date.now()-PUR.at<60000))return;PUR.busy=1;
  rpc('cbt_my_orders',{}).then(r=>{if(r&&r.ok&&r.v101){PUR.d=r;PUR.at=Date.now();PUR.err=''}else PUR.err=r&&r.status===404?'soon':'fail'}).catch(()=>{PUR.err='fail'})
   .then(()=>{PUR.busy=0;const k=top()&&top().key;if(k==='pur'||k==='del')redraw()})}
const purD=t=>{if(!t)return 'Earlier';try{return new Date(t).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}catch(e){return ''}};
const purP=o=>o.amount>0?rupee(o.amount):'Free';
const isFr=o=>!(o.amount>0);
/* paid and free orders, and series the team gave (v103), newest first; a grant from before v103 has no date */
const purAll=()=>{const d=PUR.d;if(!d)return [];const f=(d.free||[]).map(x=>({code:x.code,title:x.title,amount:0,list:0,coupon:'',off:0,wallet:0,at:x.at||0,given:1}));
  return (d.orders||[]).concat(f).sort((a,b)=>(b.at||0)-(a.at||0))};
function purView(){return {t:'My purchases',s:'Your orders and receipts',key:'pur',html:()=>{const d=PUR.d;
  if(!d)return PUR.err?`<div class="card empty"><span class="ti g">${ic('receipt',22)}</span><b>${PUR.err==='soon'?'Receipts are coming soon':'Could not load your purchases'}</b><p class="mut">${PUR.err==='soon'?'This part is being set up. Please check again later.':'Check your internet and try again.'}</p><button class="btn" data-a="purRetry">Try again</button></div>`
    :`<div class="stack">${'<div class="card sk" style="height:86px"></div>'.repeat(4)}</div>`;
  if(!purAll().length)return `<div class="card empty"><span class="ti g">${ic('receipt',22)}</span><b>No purchases yet</b><p class="mut">Test series you buy or get free from the store show up here, with a receipt for each.</p><a class="btn" href="store">Open the store</a></div>`;
  return `<div class="stack pur">${purAll().map((o,i)=>`<button class="card pur-c" data-a="purOpen" data-i="${i}"><span class="pur-i">${ic('receipt',20)}</span><span class="pur-t"><em class="pur-ok${isFr(o)?' fr':''}">${ic('check',11)}${isFr(o)?'Free access':'Success'}</em><b>${esc3(o.title||'Test series')}</b><small>${purD(o.at)} · <span class="${o.amount>0?'':'pur-fr'}">${purP(o)}</span></small></span>${ic('right',18)}</button>`).join('')}</div>`},
  after:()=>purLoad()}}
A.purchases=()=>{closeLayer();push(purView())};
A.purRetry=()=>{PUR.err='';PUR.d=null;redraw();purLoad(true)};
A.purOpen=el=>{PUR.sel=+el.dataset.i;RCP.st='print';RCP.busy=0;push(rcpView())};
const curO=()=>purAll()[PUR.sel];
/* v140: the receipt printer. A small POS printer sits UNDER the receipt; the slip rises out of its slot line by line,
   header first, like a real one, and the phone ticks for every printed line. Then pull it sideways: it bends at the
   cutter, tears off, follows your finger anywhere, and you drop it on Download. Nothing redraws the page: the paper
   window closes in place once the slip is saved. RCP.st: print -> ready -> torn -> saved ("Print again" starts over). */
const RCP={st:'print',t:[],raf:0,anim:null,busy:0};
const rcClr=()=>{RCP.t.forEach(clearTimeout);RCP.t=[];cancelAnimationFrame(RCP.raf);RCP.raf=0;if(RCP.anim){try{RCP.anim.cancel()}catch(e){}RCP.anim=null}};
const rcT=(f,ms)=>RCP.t.push(setTimeout(f,ms));
const buzz=p=>{try{if(navigator.vibrate)navigator.vibrate(p)}catch(e){}};
const P_HAND='<path d="M18 11V6a2 2 0 0 0-4 0v1"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>';
const purDT=t=>{if(!t)return 'Earlier';try{return new Date(t).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})}catch(e){return purD(t)}};
const rcVia=o=>o.given?'Given by the Aspiron team':o.via?(o.via==='UPI'&&o.ref?'UPI ··'+o.ref:o.via):'';
/* a barcode made from the receipt number (looks like the real thing; it is not meant to be scanned) */
function rcBars(code){let x=0,r='';const s='*'+String(code||'')+'*';for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);for(let k=0;k<4;k++){const w=1+((c>>k)&1)+((c>>(k+3))&1);r+=`<rect x="${x}" width="${w}" height="30"/>`;x+=w+1+((c>>(k+1))&1)}}
  return `<svg viewBox="0 0 ${x} 30" preserveAspectRatio="none" aria-hidden="true">${r}</svg>`}
function rcSlip(o){const CF=window.CBT_CONFIG||{},site=esc3(CF.SITE_NAME||'Aspiron Education'),web=esc3(String(CF.SHORT_URL||'').replace(/^https?:\/\//,'').replace(/\/$/,'')),fr=isFr(o),
    nm=(PUR.d&&PUR.d.name)||(AUTH&&AUTH.name)||'',em=stuProf().email||'',L=(k,v)=>v?`<div class="sl-r"><span>${k}</span><b>${v}</b></div>`:'';
  return `<div class="sl-hd"><img src="icon-192.png" alt=""><b>${site}</b>${web?`<small>${web}</small>`:''}<em>${fr?'ACCESS RECEIPT':'PAYMENT RECEIPT'}</em></div>
   <i class="sl-dash"></i><div class="sl-ok"><span>${ic('check',12)}</span>${fr?'FREE ACCESS ADDED':'PAYMENT SUCCESSFUL'}</div><b class="sl-amt">${purP(o)}</b>
   <i class="sl-dash"></i>${L('Receipt no.',esc3(o.code))}${L('Date &amp; time',purDT(o.at))}${L('Billed to',esc3(nm))}${L('Mobile',AUTH?'+91 '+esc3(maskMob(AUTH.mobile)):'')}${L('E-mail',esc3(em))}${L(fr?'Access':'Paid via',esc3(rcVia(o)))}
   <i class="sl-dash"></i><div class="sl-it"><span>ITEM</span><span>QTY</span><span>AMOUNT</span></div>
   <div class="sl-it b"><span>${esc3(o.title||'Test series')}</span><span>1</span><span>${o.list>0?rupee(o.list):'Free'}</span></div>
   <i class="sl-dash"></i>${o.off>0||o.wallet>0?L('Subtotal',o.list>0?rupee(o.list):'Free'):''}${o.off>0?L('Coupon'+(o.coupon?' '+esc3(o.coupon):''),'− '+rupee(o.off)):''}${o.wallet>0?L('Wallet used','− '+rupee(o.wallet)):''}
   <div class="sl-tot"><span>${fr?'TOTAL':'TOTAL PAID'}</span><b>${purP(o)}</b></div><p class="sl-w">${fr?'Given free of charge':'Rupees '+rcWords(o.amount)+' only'}</p>
   <i class="sl-dash"></i><div class="sl-bc">${rcBars(o.code)}<small>${esc3(o.code)}</small></div>
   <p class="sl-ft">Thank you for learning with us!<br>Computer generated receipt · no signature needed</p>`}
const rcMach=()=>`<div class="pm" aria-hidden="true"><span class="pm-slot"><i class="pm-teeth"></i><i class="pm-stub"></i></span>
  <span class="pm-face"><span class="pm-glass"><i class="pm-roll"></i></span><span class="pm-lcd"><b class="pm-txt">PRINTING</b><i class="pm-dots">...</i></span><span class="pm-led"></span></span></div>`;
function rcSect(o){const saved=RCP.st==='saved';
  return `<section class="rcp" data-st="${saved?'saved':'print'}"><div class="rcp-stage">${saved?'':`<div class="rcp-win"><div class="rcp-paper">${rcSlip(o)}<i class="rcp-zz"></i><span class="rcp-fg" aria-hidden="true"><svg viewBox="0 0 24 24">${P_HAND}</svg></span></div></div>`}${rcMach()}</div>
   <p class="rcp-tip" aria-live="polite"></p>
   ${saved?rcDoneHtml():`<button class="rcp-dz" data-a="rcDl"><span class="rcp-dz-i">${ic('dl',22)}</span><span class="rcp-dz-t"><b>Download receipt</b><small class="a">or drop the receipt here</small><small class="b">Drop it here</small></span></button>`}</section>`}
const rcDoneHtml=()=>`<div class="rcp-done"><span class="rcp-nk">${ic('check',22)}</span><b>Receipt downloaded</b><small>It is saved on your phone, in Downloads / Files.</small>
   <div class="rcp-b"><button class="btn lg" data-a="rcDl">${ic('dl',17)}Download</button><button class="btn lg ghost" data-a="rcSh">${ic('share',17)}Share</button></div><button class="lnk" data-a="rcAgain">Print it again</button></div>`;
function rcpView(){return {t:'Order details',s:'',key:'rcp',html:()=>{const o=curO();if(!o)return '<div class="card empty"><b>Order not found</b></div>';
  return `${rcSect(o)}
   <div class="card p rcp-help"><div><b>Need help?</b><small>Get in touch with us for support.</small></div><button class="btn sm" data-a="setHelp">Chat with us</button></div>`},
  after:()=>rcpInit(),leave:()=>{rcClr();RCP.busy=0;buzz(0)}}}
const rcR=()=>$('.rcp'),rcP=()=>{const R=rcR();return R&&R.querySelector('.rcp-paper')},rcB=()=>$('.rcp-dz');
function rcSet(st,tip){const R=rcR();if(!R)return;RCP.st=st;R.dataset.st=st;const l=R.querySelector('.pm-txt');if(l)l.textContent={print:'PRINTING',ready:'TEAR HERE',torn:'DROP IT',saved:'SAVED ✓'}[st]||'';
  const tp=R.querySelector('.rcp-tip');if(tp)tp.textContent=tip||''}
/* printing: the slip rises from the slot at one steady speed; one phone tick for each line as it comes out */
function rcpInit(){rcClr();const R=rcR(),P=rcP();if(!R)return;if(RCP.st==='saved'){rcSet('saved');return}
  rcSet('print');if(!P)return;
  const H=P.offsetHeight||460,T=Math.max(2200,Math.min(3600,H*6)),D=RM?0:380;
  const ready=()=>{RCP.anim=null;P.style.transform='';rcSet('ready','Pull the receipt sideways to tear it off');buzz([30,60,20]);rcDrag(R,P);rcFit()};
  if(RM||!P.animate){ready();return}
  P.style.transform='translateY(101%)';
  rcT(()=>{const lines=[...P.querySelectorAll('.sl-hd,.sl-ok,.sl-amt,.sl-r,.sl-it,.sl-tot,.sl-w,.sl-bc,.sl-ft')].map(el=>Math.round(el.offsetTop/H*T)).sort((a,b)=>a-b);
    const pat=[0];let at=0;lines.forEach(t=>{if(pat.length>1&&t-at<70)return;pat.push(Math.max(0,t-at),18);at=t+18});if(pat.length>1)buzz(pat);
    P.style.transform='';RCP.anim=P.animate([{transform:'translateY(101%)'},{transform:'translateY(0)'}],{duration:T,easing:'linear',fill:'backwards'});
    RCP.anim.onfinish=ready},D)}
/* keep the Download button on screen once the slip is out, so the slip can be dropped on it */
function rcFit(){const B=rcB(),S=$('#scrB');if(!B||!S)return;const b=B.getBoundingClientRect(),lim=innerHeight-14;if(b.bottom>lim)S.scrollBy({top:b.bottom-lim,behavior:RM?'auto':'smooth'})}
/* pull: while attached the slip bends at the cutter; past ~75 px it tears and then follows the finger freely.
   The pivot (transform-origin) moves to the finger without any jump: the offset is corrected so nothing moves on screen. */
function rcDrag(R,P){const S=$('#scrB');let g=null,x=0,y=0,r=0,k=1,ox=P.offsetWidth/2,oy=P.offsetHeight;
  const put=()=>{P.style.transformOrigin=`${ox.toFixed(1)}px ${oy.toFixed(1)}px`;P.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${k.toFixed(3)})`};
  const pivot=(nx,ny)=>{const dx=ox-nx,dy=oy-ny,a=r*Math.PI/180,c=Math.cos(a),s=Math.sin(a);x+=dx-k*(c*dx-s*dy);y+=dy-k*(s*dx+c*dy);ox=nx;oy=ny;put()};
  const local=(cx,cy)=>{const a=P.getBoundingClientRect();return [(cx-a.left)*P.offsetWidth/a.width,(cy-a.top)*P.offsetHeight/a.height]};
  const hit=(cx,cy)=>{const B=rcB();if(!B)return false;const b=B.getBoundingClientRect();return cx>b.left-26&&cx<b.right+26&&cy>b.top-30&&cy<b.bottom+26};
  const loop=()=>{if(!g)return;const h=hit(g.cx,g.cy);if(!h){if(g.cy>innerHeight-36)S.scrollTop+=6;else if(g.cy<84)S.scrollTop-=6}
    const tx=g.x0+(g.cx-g.gx),ty=g.y0+(g.cy-g.gy)+(S.scrollTop-g.s0),px=x;x+=(tx-x)*.38;y+=(ty-y)*.38;
    r+=((Math.max(-16,Math.min(16,(x-px)*1.5)))-r)*.16;k+=((h?.34:.62)-k)*.2;put();const B=rcB();if(B&&h!==B.classList.contains('hot')){B.classList.toggle('hot',h);if(h)buzz(14)}
    RCP.raf=requestAnimationFrame(loop)};
  const grab=e=>{const l=local(e.clientX,e.clientY);pivot(l[0],l[1]);g.x0=x;g.y0=y;g.gx=e.clientX;g.gy=e.clientY;g.s0=S.scrollTop;P.classList.add('lift');R.classList.add('hold');RCP.raf=requestAnimationFrame(loop)};
  P.addEventListener('pointerdown',e=>{if(RCP.busy||(RCP.st!=='ready'&&RCP.st!=='torn'))return;R.classList.add('touched');P.style.transition='';
    g={id:e.pointerId,gx:e.clientX,gy:e.clientY,cx:e.clientX,cy:e.clientY,x0:x,y0:y,s0:S.scrollTop};try{P.setPointerCapture(e.pointerId)}catch(z){}
    if(RCP.st==='torn'){buzz(10);grab(e)}});
  P.addEventListener('pointermove',e=>{if(!g||e.pointerId!==g.id)return;g.cx=e.clientX;g.cy=e.clientY;if(RCP.st!=='ready')return;
    const dx=e.clientX-g.gx,dy=e.clientY-g.gy;r=Math.max(-11,Math.min(11,dx*.085));y=Math.max(-10,Math.min(4,dy*.12));x=0;put();
    if(Math.hypot(dx,dy)>76){rcTorn();grab(e)}});
  const end=e=>{if(!g||(e&&e.pointerId!==g.id))return;const cx=g.cx,cy=g.cy;g=null;cancelAnimationFrame(RCP.raf);P.classList.remove('lift');R.classList.remove('hold');const B=rcB();if(B)B.classList.remove('hot');
    if(RCP.st==='ready'){P.style.transition='transform .45s cubic-bezier(.2,1.4,.4,1)';x=y=r=0;put();rcT(()=>{P.style.transition=''},460);return}
    if(RCP.st==='torn'){if(hit(cx,cy)){rcSave();return}
      pivot(P.offsetWidth/2,P.offsetHeight/2);void P.offsetWidth;P.style.transition='transform .55s cubic-bezier(.2,1.25,.35,1)';x=0;y=-14;r=-2.5;k=1;put();/* rests just above the cutter */buzz(8);rcT(()=>{P.style.transition=''},560);const B2=rcB();if(B2)B2.classList.add('beckon')}};
  P.addEventListener('pointerup',end);P.addEventListener('pointercancel',end);
  RCP.drag={tilt:d=>{r=d;put()},centre:()=>pivot(P.offsetWidth/2,P.offsetHeight/2),get:()=>({x,y,r,k})}}
function rcTorn(){const P=rcP();if(!P)return;P.classList.add('torn');rcSet('torn','Hold it and drop it on Download ↓');buzz([45,25,30])}
/* into Download: the slip is sucked into the button, the button bounces, the paper window closes in place */
function rcSave(){const R=rcR(),P=rcP(),B=rcB();if(!R||!P||!B||RCP.busy||RCP.st==='saved')return;RCP.busy=1;cancelAnimationFrame(RCP.raf);
  if(RCP.anim){try{RCP.anim.finish()}catch(e){}}
  const go=()=>{if(RCP.drag)RCP.drag.centre();const d=RCP.drag?RCP.drag.get():{x:0,y:0,r:0},a=P.getBoundingClientRect(),b=B.getBoundingClientRect(),dx=b.left+b.width/2-(a.left+a.width/2),dy=b.top+b.height/2-(a.top+a.height/2);
    R.classList.add('fly');B.classList.remove('beckon','hot');
    if(RM){rcDone();return}
    void P.offsetWidth;P.style.transition='transform .52s cubic-bezier(.55,0,.85,.25),opacity .4s ease-in .14s';P.style.transform=`translate(${d.x+dx}px,${d.y+dy}px) rotate(${d.r+22}deg) scale(.06)`;P.style.opacity='0';
    rcT(rcDone,520)};
  if(RCP.st==='torn')go();else{/* not torn yet (Download tapped): a quick tear first */
    P.style.transition='transform .14s ease-out';if(RCP.drag)RCP.drag.tilt(-5);rcT(()=>{rcTorn();P.style.transition='';go()},150)}}
function rcDone(){const R=rcR();buzz([20,70,35]);RCP.busy=0;if(!R)return;R.classList.remove('hold');rcSet('saved');
  const W=R.querySelector('.rcp-win');if(W){const h=W.offsetHeight;W.style.height=h+'px';void W.offsetHeight;W.classList.add('shut');W.style.height='0px';rcT(()=>{W.remove()},520)}
  const Z=R.querySelector('.rcp-dz');if(Z)Z.remove();
  if(!R.querySelector('.rcp-done'))R.insertAdjacentHTML('beforeend',rcDoneHtml());
  const o=curO();if(o)rcFile(o)}
A.rcFly=()=>rcSave();
A.rcAgain=()=>{const o=curO(),R=rcR();if(!o||!R)return;rcClr();RCP.busy=0;RCP.st='print';R.outerHTML=rcSect(o);rcpInit()};
/* the receipt as a picture, drawn on the phone: a proper invoice with the brand logo (config.js → INVOICE can add an address, GSTIN and email) */
const rcWords=n=>{n=Math.floor(+n||0);if(!n)return 'Zero';const a=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'],b=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  const t=x=>x<20?a[x]:b[Math.floor(x/10)]+(x%10?' '+a[x%10]:''),h=x=>x>99?a[Math.floor(x/100)]+' Hundred'+(x%100?' '+t(x%100):''):t(x);let r='';
  const cr=Math.floor(n/1e7),lk=Math.floor(n%1e7/1e5),th=Math.floor(n%1e5/1e3),re=n%1e3;if(cr)r+=h(cr)+' Crore ';if(lk)r+=t(lk)+' Lakh ';if(th)r+=t(th)+' Thousand ';if(re)r+=h(re);return r.trim()};
const rcLogo=()=>new Promise(res=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src='icon-192.png'});
async function rcDraw(o){const CF=window.CBT_CONFIG||{},IV=CF.INVOICE||{},site=CF.SITE_NAME||'Aspiron Education',web=String(CF.SHORT_URL||'').replace(/^https?:\/\//,'').replace(/\/$/,''),sup=String(CF.SUPPORT_URL||'').replace(/^https?:\/\//,'');
  const logo=await rcLogo(),pf=stuProf(),nm=(PUR.d&&PUR.d.name)||(AUTH&&AUTH.name)||'',mob=AUTH?'+91 '+AUTH.mobile:'',em=pf.email||'';
  const W=800,M=44,F='-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif',INK='#17181b',MUT='#6b6d73',LN='#d9d9d6',GOLD='#b08945';
  const tots=[['Subtotal',o.list>0?rupee(o.list):'Free']];if(o.off>0)tots.push(['Coupon'+(o.coupon?' ('+o.coupon+')':''),'- '+rupee(o.off)]);if(o.wallet>0)tots.push(['Wallet used','- '+rupee(o.wallet)]);
  const fl=[];if(IV.address)fl.push(String(IV.address));const gm=[];if(IV.gstin)gm.push('GSTIN: '+IV.gstin);if(IV.email)gm.push(IV.email);if(gm.length)fl.push(gm.join('   |   '));
  const bh=Math.max(150,46+(4+(rcVia(o)?1:0))*34-16),H=150+30+bh+20+40+150+tots.length*44+130+240+fl.length*30+60,K=2,c=document.createElement('canvas');c.width=W*K;c.height=H*K;const g=c.getContext('2d');g.scale(K,K);
  const rr=(x,y,w,h,r)=>{g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()};
  const T=(t,x,y,font,col,al)=>{g.font=font;g.fillStyle=col;g.textAlign=al||'left';g.fillText(t,x,y)};
  const fit=(t,max,font)=>{g.font=font;t=String(t);while(g.measureText(t).width>max&&t.length>3)t=t.slice(0,-2);return t};
  g.fillStyle='#fff';g.fillRect(0,0,W,H);
  /* header band with the logo */
  g.fillStyle='#1d1e22';g.fillRect(0,0,W,138);g.fillStyle=GOLD;g.fillRect(0,138,W,5);
  if(logo){g.save();rr(M,30,78,78,18);g.clip();g.drawImage(logo,M,30,78,78);g.restore()}
  const tx=logo?M+98:M;T(site,tx,70,'700 32px '+F,'#fff');T(web||'',tx,102,'500 20px '+F,'rgba(255,255,255,.65)');
  T(isFr(o)?'ACCESS RECEIPT':'PAYMENT RECEIPT',W-M,66,'700 22px '+F,'#e6cf9a','right');T('No. '+o.code,W-M,100,'500 20px '+F,'rgba(255,255,255,.8)','right');
  /* billed to / receipt details */
  let y=178;const bw=(W-2*M-20)/2,det=[['Receipt no.   '+o.code,'600 22px '+F,INK],['Date   '+purDT(o.at),'500 22px '+F,MUT]];
  if(rcVia(o))det.push([(isFr(o)?'Access   ':'Paid via   ')+rcVia(o),'500 22px '+F,MUT]);det.push([isFr(o)?'Status   Free access':'Status   Paid','700 22px '+F,'#1f9d55']);
  [[M,'BILLED TO',[[nm,'700 26px '+F,INK],[mob,'500 22px '+F,MUT],[em,'500 22px '+F,MUT]]],[M+bw+20,'RECEIPT DETAILS',det]].forEach(bx=>{
    g.strokeStyle=LN;g.lineWidth=1.5;rr(bx[0],y,bw,bh,12);g.stroke();T(bx[1],bx[0]+20,y+32,'700 16px '+F,GOLD);let yy=y+68;bx[2].forEach(l=>{if(l[0]){T(fit(l[0],bw-40,l[1]),bx[0]+20,yy,l[1],l[2]);yy+=34}})});
  y+=bh+36;
  /* the table */
  const cx=[M,M+64,W-M-290,W-M-230,W-M-120,W-M],tw=W-2*M;g.fillStyle='#1d1e22';rr(M,y,tw,48,8);g.fill();
  [['Sr.',cx[0]+32,'center'],['Description',cx[1]+14,'left'],['Qty',(cx[2]+cx[3])/2,'center'],['Rate',cx[4]-14,'right'],['Amount',cx[5]-16,'right']].forEach(h=>T(h[0],h[1],y+31,'600 19px '+F,'#fff',h[2]));
  y+=48;g.strokeStyle=LN;g.lineWidth=1.5;g.strokeRect(M,y,tw,92);[cx[1],cx[2],cx[3],cx[4]].forEach(x=>{g.beginPath();g.moveTo(x,y);g.lineTo(x,y+92);g.stroke()});
  const pr=o.list>0?rupee(o.list):'Free';
  T('1',cx[0]+32,y+54,'500 21px '+F,INK,'center');T(fit(o.title||'Test series',cx[2]-cx[1]-28,'600 21px '+F),cx[1]+14,y+40,'600 21px '+F,INK);T('Digital test series access',cx[1]+14,y+68,'500 16px '+F,MUT);
  T('1',(cx[2]+cx[3])/2,y+54,'500 21px '+F,INK,'center');T(pr,cx[4]-14,y+54,'500 20px '+F,INK,'right');T(pr,cx[5]-16,y+54,'600 21px '+F,INK,'right');
  y+=92+34;
  /* totals */
  const tx0=W-M-330;tots.forEach(r=>{T(r[0],tx0,y+26,'500 21px '+F,MUT);T(r[1],W-M,y+26,'600 21px '+F,INK,'right');g.strokeStyle=LN;g.beginPath();g.moveTo(tx0,y+42);g.lineTo(W-M,y+42);g.stroke();y+=44});
  g.fillStyle='#f4ecdc';rr(tx0-14,y+6,344,58,10);g.fill();T(isFr(o)?'Total':'Total paid',tx0,y+44,'700 24px '+F,INK);T(purP(o),W-M-14,y+44,'700 28px '+F,INK,'right');
  /* PAID stamp and the amount in words */
  g.save();g.translate(M+110,y+34);g.rotate(-.2);g.strokeStyle='rgba(31,157,85,.85)';g.fillStyle='rgba(31,157,85,.9)';g.lineWidth=5;rr(-78,-34,156,68,12);g.stroke();g.lineWidth=2;rr(-70,-27,140,54,8);g.stroke();T(isFr(o)?'FREE':'PAID',0,13,'800 38px '+F,'rgba(31,157,85,.9)','center');g.restore();
  y+=64+78;T(isFr(o)?'Note':'Amount in words',M,y,'700 16px '+F,GOLD);T(isFr(o)?'This test series was given free of charge.':'Rupees '+rcWords(o.amount)+' Only',M,y+30,'600 21px '+F,INK);
  y+=90;g.strokeStyle=GOLD;g.lineWidth=2;g.beginPath();g.moveTo(M,y);g.lineTo(W-M,y);g.stroke();
  T('Thank you for learning with '+site+'.',W/2,y+42,'600 21px '+F,INK,'center');
  let fy=y+78;fl.forEach(l=>{T(fit(l,W-2*M,'500 18px '+F),W/2,fy,'500 18px '+F,MUT,'center');fy+=30});
  T('This is a computer generated receipt and does not need a signature.',W/2,fy+4,'500 17px '+F,MUT,'center');
  T([web,sup].filter(Boolean).join('   |   '),W/2,fy+32,'500 17px '+F,MUT,'center');
  return new Promise(res=>c.toBlob(b=>res(b),'image/png'))}
const rcName=o=>'receipt-'+String(o.code||'order').replace(/[^\w-]/g,'')+'.png';
async function rcFile(o){try{const b=await rcDraw(o);if(!b)throw 0;const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=rcName(o);document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);toast3('Receipt downloaded')}catch(e){toast3('Could not make the receipt. Please try again.')}}
/* before it is saved, Download tears the slip and drops it in (that saves the file); afterwards it just saves it again */
A.rcDl=async el=>{const o=curO();if(!o||el.disabled)return;if(RCP.st!=='saved'){rcSave();return}el.disabled=true;await rcFile(o);el.disabled=false};
A.rcSh=async el=>{const o=curO();if(!o||el.disabled)return;el.disabled=true;try{const b=await rcDraw(o);if(!b)throw 0;const f=new File([b],rcName(o),{type:'image/png'});
  if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:'Payment receipt'})}else A.rcDl({disabled:false})}catch(e){if(!e||e.name!=='AbortError')toast3('Could not share the receipt')}el.disabled=false};

/* ---------- profile: the three-dot menu ---------- */
A.pfMore=()=>openSheet(`<h2 id="sheetT">More</h2><div class="card rows" style="margin-top:8px">${setRow('receipt','My purchases','Orders and receipts','purchases')}${setRow('target','Exam countdown','','cdEdit')}${setRow('gear','Settings','','settings')}${setRow('mail','Chat with support','','setHelp')}${setRow('trash','Account deletion','','delAcc')}</div><button class="btn lg ghost danger3" data-a="setOut" style="margin-top:12px">${ic('out',17)}Log out</button>`);

/* ---------- account deletion: read the warning, confirm, send the request ---------- */
const DELW=['I have another account','I no longer need it','Too many notifications','Privacy concerns','Something else'];const DEL={why:'',busy:0};
function delView(){return {t:'Account deletion',s:'',key:'del',html:()=>{const at=PUR.d&&PUR.d.delete_at;
  if(at)return `<div class="sp-pane stack"><div class="card p del-c ok"><span class="del-i ok">${ic('check',30)}</span><h2>Request submitted</h2><p>We received your request on ${purD(at)}. Your account and data will be deleted within 24 hours.</p>
    <p class="mut">Changed your mind? You can withdraw it any time before it is done.</p></div>
    <div class="buybar"><span class="mut" style="font-size:13px">You are still signed in</span><button class="btn ghost" data-a="delCancel">Withdraw request</button></div></div>`;
  return `<div class="sp-pane stack"><div class="card p del-c"><span class="del-i">${ic('warn',30)}</span><h2>Please read this carefully!</h2><p>You are about to submit a request for us to permanently close your ${esc3(((window.CBT_CONFIG||{}).SITE_NAME)||'Aspiron Education')} account and delete your data.</p></div>
    <div class="del-n">Note: Account closure is a permanent action.</div>
    <ul class="del-l"><li>Your profile, results, XP, streak and notes will be removed.</li><li>Test series you bought will no longer be available.</li><li>Purchases are not refunded.</li></ul>
    <div class="buybar del-b"><button class="btn ghost" data-a="delGo">Okay, continue</button><button class="btn" data-a="back">No, cancel</button></div></div>`},after:()=>purLoad()}}
A.delAcc=()=>{closeLayer();push(delView())};
A.delGo=()=>{DEL.why='';openSheet(`<span class="ti" style="margin-bottom:12px;color:var(--err)">${ic('warn',22)}</span><h2 id="sheetT">Delete your account?</h2><p class="sub">This cannot be undone once our team completes it. Tell us why you are leaving (optional).</p>
  <div class="chips wrap">${DELW.map(w=>`<button data-dw="${esc3(w)}">${w}</button>`).join('')}</div>
  <label class="fl" style="margin-top:14px"><span>Type DELETE to confirm</span><input class="inp" id="delT" autocomplete="off" autocapitalize="characters" placeholder="DELETE"></label>
  <div class="sheet-ft"><button class="btn ghost" data-a="close">Cancel</button><button class="btn danger3" id="delB" data-a="delSend" disabled>Submit request</button></div>`);
  sheet.onclick=e=>{const w=e.target.closest('[data-dw]');if(w){DEL.why=DEL.why===w.dataset.dw?'':w.dataset.dw;sheet.querySelectorAll('[data-dw]').forEach(b=>b.classList.toggle('on',b.dataset.dw===DEL.why))}};
  const t=sheet.querySelector('#delT'),b=sheet.querySelector('#delB');t.addEventListener('input',()=>{b.disabled=t.value.trim().toUpperCase()!=='DELETE'})};
A.delSend=async el=>{if(DEL.busy||el.disabled)return;DEL.busy=1;el.disabled=true;let r=null;try{r=await rpc('cbt_delete_request',{p_reason:DEL.why})}catch(e){}DEL.busy=0;
  if(r&&r.ok){PUR.d=Object.assign(PUR.d||{orders:[],v101:true},{delete_at:r.delete_at||Date.now()});closeLayer();toast3('Request submitted');if(top()&&top().key==='del')redraw()}
  else{el.disabled=false;toast3(r&&r.status===404?'This is not available yet. Please chat with support.':r&&r.error==='busy'?'Please wait a little and try again':'Could not send the request. Please try again.')}};
A.delCancel=async el=>{if(DEL.busy)return;DEL.busy=1;el.disabled=true;let r=null;try{r=await rpc('cbt_delete_cancel',{})}catch(e){}DEL.busy=0;
  if(r&&r.ok){if(PUR.d)PUR.d.delete_at=null;toast3('Request withdrawn');if(top()&&top().key==='del')redraw()}else{el.disabled=false;toast3('Could not withdraw. Please try again.')}};
/* "turn on notifications" help in the new look: the same steps as the classic npHelp (app9.js), shown in a v3 sheet
   while the new design is on screen; the classic one is used everywhere else */
if(typeof npHelp==='function'){const _nh=npHelp;npHelp=function(kind){
  if(!booted||!document.body.classList.contains('v3on')||document.body.classList.contains('v3old')||INTEST)return _nh.apply(this,arguments);
  const ua=navigator.userAgent,ios=/iphone|ipad|ipod/i.test(ua);if(kind==='app'&&ios&&!(typeof npInApp==='function'&&npInApp()))kind='ask';
  const url=location.href.split('#')[0],chrome=/android/i.test(ua)?`intent://${url.replace(/^https?:\/\//,'')}#Intent;scheme=https;package=com.android.chrome;end`:url;
  const steps=kind==='app'?(ios?['Tap <b>⋯</b> or the share button at the top','Choose <b>Open in Safari</b>','Add the site to your Home Screen, open it from there and turn notifications on']
      :['Tap <b>⋮</b> at the top right','Choose <b>Open in Chrome</b> (or “Open in browser”)','Open Settings there and turn notifications on'])
    :ios?['Add this site to your <b>Home Screen</b> (Share, then Add to Home Screen)','Open it from the Home Screen icon','Turn on Phone notifications again and tap <b>Allow</b>']
    :['Tap the <b>⋮</b> menu at the top right, then <b>Settings</b>','Tap <b>Notifications</b> and make sure <b>Site notifications</b> is on','Tap <b>Site settings</b>, then <b>Notifications</b>, find this site under <b>Blocked</b>, tap it and choose <b>Allow</b>'];
  openSheet(`<div class="lk3"><span class="lk3i np3">${ic('bell',26)}</span><h2 id="sheetT">Turn on notifications</h2>
    <p class="sub">${kind==='app'?'You opened the site inside another app (like WhatsApp or Telegram). Notifications only work in your phone’s browser.':kind==='blocked'?'Notifications were blocked for this site earlier. Only you can unblock them, and it takes 10 seconds:':'Tap <b>Allow</b> when your phone asks. If no question appeared, do this once:'}</p></div>
   <div class="card p rfo3 np3s" style="margin-top:12px">${steps.map((x,i)=>`<div><span>${i+1}</span><p>${x}</p></div>`).join('')}</div>
   <div class="sheet-ft">${kind==='app'?`<a class="btn blk" href="${esc3(chrome)}">Open in Chrome</a>`:'<button class="btn blk" data-a="npAgain">I have allowed it, check again</button>'}</div>
   <p class="hint" style="text-align:center;margin-top:10px">Notices always appear on the bell inside the app too.</p>`)}}
A.npAgain=async()=>{let r='denied';try{const N=window.Notification;r=N?N.permission:'denied';if(r==='default')r=await N.requestPermission()}catch(e){}
  if(r==='granted'){closeLayer();try{npEnable()}catch(e){}toast3('Notifications are on');setTimeout(()=>{if(top()&&top().key==='set')redraw()},300)}else toast3('Still blocked. Follow the steps above.')};

/* ================= RESULT AND SOLUTIONS in the new design =================
   Opened from any "Result" button (cbt_review) and right after a test is submitted (the classic exam screen still
   runs the test; its result is shown here). Server: cbt_review, cbt_leaderboard, cbt_bookmark. */
const RS3={rec:null,Q:[],tab:'ov',f:'all',sec:'*',lb:null,bm:new Set(),title:''};
const pct3=(s,m)=>m?Math.max(0,Math.round(s*100/m)):0;
const fsec=t=>{t=Math.round(t||0);return t<60?t+'s':Math.floor(t/60)+'m '+String(t%60).padStart(2,'0')+'s'};
const fdur=t=>{t=Math.max(0,Math.round(t||0));const h=Math.floor(t/3600),m=Math.floor(t%3600/60);return h?`${h}h ${m}m`:m?`${m}m ${String(t%60).padStart(2,'0')}s`:`${t}s`};
function rsAnalyse(){const rec=RS3.rec,Qs=RS3.Q,ans=rec.answers||{},tm=rec.times||{};
  const all=Qs.map((q,i)=>{const a=ans[i]!=null?+ans[i]:null,t=tm[i]!=null?+tm[i]:null;return {q,i,a,t,st:q.answer==null||a==null?'s':a===q.answer?'c':'w'}});
  const names=[];Qs.forEach(q=>{const s=q.sec||'';if(!names.includes(s))names.push(s)});
  const cm=Qs.length?rec.max/Qs.length:0,wm=rec.wrong?(rec.correct*cm-rec.score)/rec.wrong:0;
  return {rec,Qs,all,names,cm,wm,hasSec:names.some(x=>x),hasT:all.some(x=>x.t>0)}}
const avgT3=a=>{const v=a.filter(x=>x.t>0);return v.length?v.reduce((s,x)=>s+x.t,0)/v.length:null};
function rsRing(p,sz){const R=sz/2-8,Cc=2*Math.PI*R;return `<svg viewBox="0 0 ${sz} ${sz}" width="${sz}" height="${sz}" aria-hidden="true"><circle cx="${sz/2}" cy="${sz/2}" r="${R}" fill="none" stroke="rgba(255,255,255,.13)" stroke-width="10"/><circle cx="${sz/2}" cy="${sz/2}" r="${R}" fill="none" stroke="var(--acc1)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${Cc.toFixed(1)}" stroke-dashoffset="${(Cc*(1-p/100)).toFixed(1)}" transform="rotate(-90 ${sz/2} ${sz/2})" class="mkr"/></svg>`}
function rsHero(A){const r=A.rec,p=pct3(r.score,r.max),att=r.correct+r.wrong,acc=att?Math.round(r.correct*100/att):0;let cheat=false;try{cheat=typeof CHEAT!=='undefined'&&CHEAT&&CHEAT.has(String(r.test_id))}catch(e){}
  return `${cheat?`<div class="card rs-warn">${ic('info',18)}<span><b>Marked for cheating</b><small>The admin marked this test as cheating. Your rank in it is moved to the last place.</small></span></div>`:''}
  <section class="rsh"><div class="rsh-top"><div class="mkh-ring">${rsRing(p,132)}<span><b>${r.score}</b><small>of ${r.max}</small></span></div>
    <div class="rsh-t"><small>${esc3(RS3.title||'Your result')}</small><h2>${p>=75?'Excellent work!':p>=50?'Good effort!':'Keep practising!'}</h2><p>${p}% score · ${acc}% accuracy${r.late?' · submitted late':''}${r.lang==='hi'?' · हिंदी':''}</p></div></div>
   <div class="rsh-st"><div><b class="c">${r.correct}</b><small>Correct</small></div><div><b class="w">${r.wrong}</b><small>Wrong</small></div><div><b>${r.skipped}</b><small>Skipped</small></div><div><b>${fdur(r.used)}</b><small>Time</small></div></div></section>`}
const RST=[['ov','Overview'],['sub','Subjects'],['time','Time'],['sol','Solutions'],['his','Attempts']];
function rsTabs(A){return `<div class="utabs rs-tabs" role="tablist">${RST.filter(t=>t[0]!=='sub'||A.hasSec).map(t=>`<button role="tab" aria-selected="${RS3.tab===t[0]}" class="${RS3.tab===t[0]?'on':''}" data-a="rsTab" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>`}
function rsLb(rr){const r=rr!==undefined?rr:RS3.lb;if(r===null)return '<div class="card sk" style="height:150px"></div>';if(!r||!r.ok||!r.top||!r.top.length)return '';
  const solo=r.total<2,mx=Math.max(1,...(r.dist||[0]));
  return `${r.my_rank?`<section class="card rk3"><div class="rk3-m"><small>Your rank</small><b>${fmtN(r.my_rank)}</b><span>of ${fmtN(r.total)}</span></div><div class="rk3-g">${solo?'':`<div><b>${r.percentile}</b><small>Percentile</small></div>`}<div><b>${r.my_score}</b><small>Your score</small></div><div><b>${r.avg}</b><small>Class average</small></div><div><b>${r.top_score}</b><small>Topper</small></div></div>${solo?'<p class="hint" style="margin:10px 0 0">You are the first to attempt this test. Your rank updates as others take it.</p>':''}</section>`:''}
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Top ${Math.min(10,r.top.length)}</h2><span class="aside">First attempt of each student</span></div><div class="card rows">${r.top.map(x=>`<div class="lb3${x.me?' me':''}"><span class="n${x.rank<=3?' m'+x.rank:''}">${x.rank}</span><span class="nm">${esc3(x.name)}${x.me?' (you)':''}</span><b>${x.score}</b></div>`).join('')}${r.my_rank&&r.my_rank>10?`<div class="lb3 me"><span class="n">${r.my_rank}</span><span class="nm">You</span><b>${r.my_score}</b></div>`:''}</div></section>
   ${solo||!r.dist?'':`<section class="card p"><b style="font-size:15px">Score distribution</b><div class="hist3">${r.dist.map((n,i)=>`<div class="${r.my_bucket===i?'me':''}"><i style="height:${n?Math.max(8,n/mx*100):3}%"></i><span>${i*10}</span></div>`).join('')}</div><p class="hint" style="margin:6px 0 0;text-align:center">Students by score band (% of marks). Your band is highlighted.</p></section>`}`}
function rsOv(A){const {rec,Qs,wm}=A,att=rec.correct+rec.wrong;
  return `<div class="tiles3"><div><b>${att}/${Qs.length}</b><small>Attempted</small></div><div><b>${Qs.length?fsec(rec.used/Qs.length):'-'}</b><small>Per question</small></div><div><b class="w">−${Math.round(rec.wrong*wm*100)/100}</b><small>Negative marks</small></div></div>${rsLb()}`}
function rsSub(A){const {all,names,cm,wm,hasT}=A;
  const rows=names.map(s=>{const it=all.filter(x=>(x.q.sec||'')===s),c=it.filter(x=>x.st==='c').length,w=it.filter(x=>x.st==='w').length,k=it.length-c-w;return {s:s||'General',n:it.length,c,w,k,acc:c+w?Math.round(c*100/(c+w)):0,marks:Math.round((c*cm-w*wm)*100)/100,max:Math.round(it.length*cm*100)/100,t:avgT3(it)}});
  const ok=rows.filter(r=>r.c+r.w>0).sort((a,b)=>b.acc-a.acc);
  return `${ok.length>1?`<div class="g2 rs-tip"><div class="card"><small>Strongest</small><b>${esc3(ok[0].s)}</b><span class="st ok">${ok[0].acc}% accuracy</span></div><div class="card"><small>Needs work</small><b>${esc3(ok[ok.length-1].s)}</b><span class="st err">${ok[ok.length-1].acc}% accuracy</span></div></div>`:''}
   ${rows.map(r=>`<div class="card rs-sub"><div class="rs-sub-h"><b>${esc3(r.s)}</b><span>${r.marks} / ${r.max} marks</span></div><div class="stk3"><i class="c" style="width:${r.n?r.c*100/r.n:0}%"></i><i class="w" style="width:${r.n?r.w*100/r.n:0}%"></i></div>
    <p class="rs-sub-m"><span class="c">${r.c} correct</span><span class="w">${r.w} wrong</span><span>${r.k} skipped</span><span>${r.acc}% accuracy</span>${hasT&&r.t?`<span>${fsec(r.t)} per question</span>`:''}</p></div>`).join('')}`}
function rsTime(A){const {all,hasT}=A;if(!hasT)return `<div class="card empty"><span class="ti">${ic('clock',22)}</span><b>No time data for this attempt</b><p>Time per question is recorded for tests you take from now on.</p></div>`;
  const mx=Math.max(1,...all.map(x=>x.t||0)),tc=avgT3(all.filter(x=>x.st==='c')),tw=avgT3(all.filter(x=>x.st==='w')),ta=avgT3(all),slow=all.filter(x=>x.t>0).sort((a,b)=>b.t-a.t).slice(0,5);
  let msg='Your time is spread evenly across questions.';if(tc&&tw&&tw>tc*1.3)msg='You spend more time on questions you get wrong. Skip hard ones early and come back to them at the end.';else if(tc&&tw&&tw<tc*.7)msg='You answer wrong questions faster than right ones. Slow down and check before you move on.';
  return `<div class="tiles3"><div><b>${ta?fsec(ta):'-'}</b><small>Average</small></div><div><b class="c">${tc?fsec(tc):'-'}</b><small>On correct</small></div><div><b class="w">${tw?fsec(tw):'-'}</b><small>On wrong</small></div></div>
   <section class="card p"><b style="font-size:15px">Time per question</b><p class="hint" style="margin:2px 0 0">Tap a bar to open that question</p><div class="tch3-w"><div class="tch3" style="min-width:${Math.max(100,all.length*18)}px">${all.map(x=>`<button class="${x.st}" data-a="rsJump" data-i="${x.i}" aria-label="Question ${x.i+1}, ${fsec(x.t)}"><i style="height:${x.t?Math.max(4,x.t/mx*100):2}%"></i><span>${x.i+1}</span></button>`).join('')}</div></div>
    <p class="rs-key"><span class="c">Correct</span><span class="w">Wrong</span><span class="s">Skipped</span></p></section>
   <div class="card rs-note">${ic('info',18)}<span>${msg}</span></div>
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Slowest questions</h2></div><div class="card rows">${slow.map(x=>`<button class="lb3" data-a="rsJump" data-i="${x.i}"><span class="n">${x.i+1}</span><span class="nm">${esc3((x.q.q||'').slice(0,60))}${(x.q.q||'').length>60?'…':''}</span><b class="${x.st}">${fsec(x.t)}</b></button>`).join('')}</div></section>`}
function rsSol(A){const {all,names,hasSec}=A,f=RS3.f,sf=RS3.sec,cnt=k=>all.filter(x=>k==='all'||x.st===k).length,tid=A.rec.test_id;
  const items=all.filter(x=>(f==='all'||x.st===f)&&(!hasSec||sf==='*'||(x.q.sec||'')===sf));
  return `<div class="seg" role="tablist">${[['all','All'],['c','Correct'],['w','Wrong'],['s','Skipped']].map(t=>`<button role="tab" aria-selected="${f===t[0]}" class="${f===t[0]?'on':''}" data-a="rsF" data-v="${t[0]}">${t[1]}<small>${cnt(t[0])}</small></button>`).join('')}</div>
   ${hasSec?`<div class="chips">${[['*','All sections']].concat(names.map(s=>[s,s||'General'])).map(c=>`<button class="${sf===c[0]?'on':''}" data-a="rsSec" data-v="${esc3(c[0])}">${esc3(c[1])}</button>`).join('')}</div>`:''}
   ${items.length?items.map(({q,i,a,t,st})=>qCard(Object.assign({qidx:i},q),{id:'rq'+i,rev:true,pick:a,badge:`${st==='c'?'<span class="st ok">Correct</span>':st==='w'?'<span class="st err">Wrong</span>':'<span class="st">Skipped</span>'}${q.sec?`<span class="tag">${esc3(q.sec)}</span>`:''}${t?`<span class="mut" style="font-size:12.5px">${fsec(t)}</span>`:''}`,
     tools:tid?`<button class="ib sm${RS3.bm.has(i)?' on':''}" data-a="rsBm" data-i="${i}" aria-label="${RS3.bm.has(i)?'Remove from saved':'Save this question'}">${ic('bookmark',17)}</button>`:'',
     note:q.answer==null?'<p class="qc3-n">No answer key was set for this question, so it is not marked.</p>':'',
     foot:(()=>{const te=String(q.explanation||'').trim()?`<button class="btn sm tch" data-a="rsTeach" data-i="${i}">${ic('play',15)}Explain like a teacher</button>`:'';
       return tid||te?`<div class="qc3-act">${te}${tid?`<button class="btn sm ghost" data-a="dbtAsk" data-i="${i}">${ic('doubt',16)}Ask doubt</button><button class="btn sm ghost" data-a="qrRep" data-i="${i}">${ic('flag',16)}Report</button>`:''}</div>`:''})()})).join(''):`<div class="card empty"><b>Nothing to show here</b><p>Pick another filter above.</p></div>`}`}
A.rsTeach=el=>{const i=+el.dataset.i,a=(RS3.rec.answers||{})[i];if(RS3.Q[i])teachOpen(RS3.Q[i],i,a!=null?+a:null,RS3.rec.id,RS3.rec.lang)};
function rsHis(A){const tid=A.rec.test_id,L=allRes().filter(r=>r.test_id===tid).slice().sort((a,b)=>(a.at||0)-(b.at||0));
  if(!L.length)return `<div class="card empty"><b>No other attempts</b><p>Every attempt of this test shows up here.</p></div>`;
  const P=L.map(x=>pct3(x.score,x.max)),best=Math.max(...P);
  return `<div class="card p"><div class="rs-sub-h"><b>${L.length} attempt${L.length>1?'s':''}</b><span>Best ${best}%</span></div>${L.length>1?`<div class="hist3 att">${L.map((x,i)=>`<div class="${x.id===A.rec.id?'me':''}"><i style="height:${Math.max(6,P[i])}%"></i><span>${i+1}</span></div>`).join('')}</div>`:''}</div>
   <div class="card rows">${L.slice().reverse().map((x,j)=>{const i=L.length-1-j;return `<button class="row" data-a="review" data-r="${esc3(x.id)}"${x.id===A.rec.id?' disabled':''}><span class="ti${P[i]===best?' g':''}">${ic(P[i]===best?'trophy':'hist',18)}</span><span><b>Attempt ${i+1}${x.id===A.rec.id?' (this one)':''}</b><small>${x.at?dS(x.at):''}, ${x.score} / ${x.max}</small></span><span class="tag">${P[i]}%</span></button>`}).join('')}</div>`}
function resultView(){return {t:'Result',get s(){return RS3.title||''},key:'res3',html:()=>{if(!RS3.rec)return '<div class="card sk" style="height:260px"></div><div class="card sk" style="height:160px"></div>';
  const A=rsAnalyse();return rsHero(A)+rsTabs(A)+`<div class="stack sp-pane" style="gap:14px">${RS3.tab==='sub'&&A.hasSec?rsSub(A):RS3.tab==='time'?rsTime(A):RS3.tab==='sol'?rsSol(A):RS3.tab==='his'?rsHis(A):rsOv(A)}</div>
   <button class="btn lg ghost" data-a="back">Done</button>`}}}
function rsOpen(rec,review,title){const t=tOf(rec.test_id);RS3.rec=rec;RS3.Q=review||[];RS3.tab='ov';RS3.f='all';RS3.sec='*';RS3.lb=null;RS3.title=title||rec.title||rec.test_title||(t&&t.title)||'';
  RS3.bm=new Set();try{if(typeof BM!=='undefined'&&BM)BM.forEach(k=>{const [a,b]=String(k).split(':');if(a===String(rec.test_id))RS3.bm.add(+b)})}catch(e){}
  if(top()&&top().key==='res3')redraw();else push(resultView());
  if(!rec.test_id||(t&&t.practice)){RS3.lb={ok:false};redraw();return}
  rpc('cbt_leaderboard',{p_test:rec.test_id}).then(r=>{if(RS3.rec===rec){RS3.lb=r||{ok:false};if(top()&&top().key==='res3'&&RS3.tab==='ov'){const b=$('#scrB'),y=b.scrollTop;redraw();b.scrollTop=y}}}).catch(()=>{RS3.lb={ok:false}})}
async function openResult3(id){closeLayer();RS3.rec=null;push(resultView());let r=null;try{r=await rpc('cbt_review',{p_result:id})}catch(e){}
  if(r&&!r.ok&&r.error==='hidden'){back();heldOpen('',r.result_at);return}
  if(!r||!r.ok||r.gone){back();toast3(r&&r.gone?'This test is no longer available for review.':'Could not load this result. Please try again.');return}
  rsOpen(r.result,r.review,'')}
const rsKeep=fn=>{const b=$('#scrB'),y=b.scrollTop;fn();redraw();b.scrollTop=y};
A.review=el=>openResult3(el.dataset.r);
A.rsTab=el=>{RS3.tab=el.dataset.v;redraw();const t=$('.rs-tabs');if(t){const b=$('#scrB');if(t.offsetTop<b.scrollTop)b.scrollTop=t.offsetTop-4}};
A.rsF=el=>rsKeep(()=>{RS3.f=el.dataset.v});A.rsSec=el=>rsKeep(()=>{RS3.sec=el.dataset.v});
A.rsJump=el=>{const i=+el.dataset.i;RS3.tab='sol';RS3.f='all';RS3.sec='*';redraw();setTimeout(()=>{const e=root.getElementById('rq'+i);if(e){e.scrollIntoView({behavior:RM?'auto':'smooth',block:'center'});e.classList.add('flash3')}},80)};
A.rsBm=async el=>{const i=+el.dataset.i,tid=RS3.rec.test_id,on=!RS3.bm.has(i);on?RS3.bm.add(i):RS3.bm.delete(i);el.classList.toggle('on',on);
  let r=null;try{r=await rpc('cbt_bookmark',{p_test:tid,p_qidx:i,p_on:on})}catch(e){}
  if(!r||!r.ok){on?RS3.bm.delete(i):RS3.bm.add(i);el.classList.toggle('on',!on);toast3(r&&r.error==='limit'?'You can save up to 500 questions.':'Could not save. Please try again.');return}
  clearOld('bm');try{if(typeof BM!=='undefined'&&BM){on?BM.add(tid+':'+i):BM.delete(tid+':'+i)}}catch(e){}toast3(on?'Saved':'Removed from saved')};
/* the result is not out yet (live tests): when it will be */
function heldOpen(title,at){push({t:'Test submitted',s:'',key:'held',html:()=>`<section class="rsh held"><span class="ti g">${ic('check',26)}</span><h2>Test submitted</h2>${title?`<p><b>${esc3(title)}</b></p>`:''}<p>Your answers are saved. Your result, rank and answer key will show after</p><b class="held-at">${at?fD(at,{weekday:'short',day:'numeric',month:'short'})+', '+fT(at):'the test closes'}</b></section>
  <div class="card rs-note">${ic('bell',18)}<span>We will show the result here in Test history as soon as it is out.</span></div><button class="btn lg held-done" data-a="back">Done</button>`})}
/* while answers are being sent, the classic loading page shows: hide the "New design" pill there */
(function(){const f=window.sendPending;if(typeof f!=='function')return;
  window.sendPending=function(){try{host&&host.setAttribute('data-busy','1')}catch(e){}
    const done=()=>{try{host&&host.removeAttribute('data-busy')}catch(e){}};let r;try{r=f.apply(this,arguments)}catch(e){done();throw e}
    return Promise.resolve(r).finally(done)}})();
/* after a test is submitted in the new design, show its result (or "result after …") here instead of the classic page */
(function(){const v3now=()=>document.body.classList.contains('v3on');
  ['showResult','showHeld'].forEach(n=>{const f=window[n];if(typeof f!=='function')return;window[n]=function(){const r=f.apply(this,arguments);
    if(v3now()){try{const args=arguments,R=(typeof RV!=='undefined'&&RV)||null;toNew();if(typeof loadCat==='function')loadCat(true).then(()=>{try{xpLoad(true)}catch(e){}if(!scrOpen())softRender();else STALE3=true}).catch(()=>{});
      if(n==='showResult'&&R&&R.result){let tt='';try{const T0=(typeof CAT!=='undefined'&&CAT&&CAT.tests||[]).find(x=>x.id===R.result.test_id);tt=T0?T0.title:''}catch(e){}rsOpen(R.result,R.review,tt||(typeof CURPEND!=='undefined'&&CURPEND&&CURPEND.title)||'')}else if(n==='showHeld')heldOpen(args[0],args[1])}catch(e){console.error(e)}}
    return r}})})();

/* ================= DOUBTS (v87): ask a doubt on a question of a test you took; the teacher answers; My Doubts keeps them all =================
   Server: cbt_doubt_ask, cbt_doubts_list, cbt_doubt_del (supabase_v87_doubts.sql). Text only. Private to the student and the teachers.
   Without the SQL the list says doubts are being set up and Ask says so; nothing else changes. */
const DB3={L:null,busy:null,off:false,err:false,f:'all',sub:'*',ser:'*'};
const dbKey=x=>String(x||'').trim().toLowerCase()||'general';
function loadDoubts(){if(DB3.busy)return DB3.busy;DB3.err=false;
  DB3.busy=rpc('cbt_doubts_list',{}).then(r=>{if(r&&r.ok&&Array.isArray(r.items)){DB3.L=r.items;DB3.off=false}else if(r&&r.error==='server'&&r.status===404){DB3.off=true;DB3.L=[]}else DB3.err=true}).catch(()=>{DB3.err=true})
    .finally(()=>{DB3.busy=null;if(top()&&top().key==='dbt')redraw()});return DB3.busy}
function openDoubts(){closeLayer();DB3.f='all';DB3.sub='*';DB3.ser='*';DB3.L=null;push(doubtsView())}
const dbSt={open:['gold','Waiting'],answered:['ok','Answered'],closed:['','Closed']};
function dbCard(d){const st=dbSt[d.status]||dbSt.open;
  return `<article class="card dbc"><div class="tc3-top"><span class="st ${st[0]}">${st[1]}</span><span class="mut">${dS(d.at)}</span></div>
   <p class="dbc-t">${d.kind==='report'?`<span class="st err">${ic('flag',12)}Report</span> `:''}${esc3(d.test||'Test')} · Question ${(+d.qidx||0)+1}${d.subject?` · ${esc3(d.subject)}`:''}</p>
   ${d.q?`<p class="dbc-q">${esc3(d.q)}</p>`:''}
   <p class="dbc-b">${esc3(d.body)}</p>
   ${d.answer?`<div class="dbc-a"><b>${ic('check',14)}Teacher's answer</b><p>${linkify3(esc3(d.answer))}</p>${d.ans_at?`<small>${dS(d.ans_at)}</small>`:''}</div>`
     :d.status==='closed'?'<p class="hint" style="margin:0">Closed without an answer.</p>'
     :`<div class="dbc-w"><span>${ic('clock',14)}Waiting for a teacher</span><button class="lnk" data-a="dbtDel" data-id="${esc3(d.id)}">Take back</button></div>`}</article>`}
function doubtsView(){return {t:'My Doubts',s:'',key:'dbt',right:()=>`<button class="ib${DB3.ser!=='*'?' on':''}" data-a="dbtSer" aria-label="Filter by test series">${ic('filter',20)}</button>`,
  html:()=>{
   if(DB3.L===null){loadDoubts();return '<div class="card sk" style="height:46px"></div><div class="card sk" style="height:150px"></div><div class="card sk" style="height:150px"></div>'}
   if(DB3.off)return `<div class="card empty"><span class="ti">${ic('doubt',22)}</span><b>Doubts are being set up</b><p>This will be ready soon. Please check back later.</p></div>`;
   if(DB3.err&&!DB3.L.length)return `<div class="card empty"><span class="ti">${ic('wifiOff',22)}</span><b>Could not load your doubts</b><p>Check your internet and try again.</p><button class="btn sm" data-a="dbtRetry">Try again</button></div>`;
   const all=DB3.L;
   if(!all.length)return `<div class="card empty"><span class="ti">${ic('doubt',22)}</span><b>Doubts will be visible here</b><p>Open a test result, tap the <b>?</b> on a question and ask. Your doubts and the teacher's answers stay here.</p></div>`;
   const bySer=all.filter(d=>DB3.ser==='*'||d.series_id===DB3.ser);
   const subs=[];bySer.forEach(d=>{const k=dbKey(d.subject);if(!subs.some(x=>x[0]===k))subs.push([k,String(d.subject||'').trim()||'General'])});
   if(DB3.sub!=='*'&&!subs.some(x=>x[0]===DB3.sub))DB3.sub='*';
   const bySub=bySer.filter(d=>DB3.sub==='*'||dbKey(d.subject)===DB3.sub),cnt=k=>bySub.filter(d=>k==='all'||(k==='open'?d.status==='open':d.status!=='open')).length;
   const L=bySub.filter(d=>DB3.f==='all'||(DB3.f==='open'?d.status==='open':d.status!=='open'));
   return `<div class="seg" role="tablist">${[['all','All'],['open','Waiting'],['done','Answered']].map(t=>`<button role="tab" aria-selected="${DB3.f===t[0]}" class="${DB3.f===t[0]?'on':''}" data-a="dbtF" data-v="${t[0]}">${t[1]}<small>${cnt(t[0])}</small></button>`).join('')}</div>
    ${subs.length>1?`<div class="chips">${[['*','All subjects']].concat(subs).map(c=>`<button class="${DB3.sub===c[0]?'on':''}" data-a="dbtSub" data-v="${esc3(c[0])}">${esc3(c[1])}</button>`).join('')}</div>`:''}
    ${L.length?`<div class="stack dbl" style="gap:12px">${L.map(dbCard).join('')}</div>`:`<div class="card empty"><b>Nothing here</b><p>Try another filter.</p></div>`}`}}}
A.dbtF=el=>{if(DB3.f!==el.dataset.v)arm();DB3.f=el.dataset.v;redraw()};
A.dbtSub=el=>{if(DB3.sub!==el.dataset.v)arm();DB3.sub=el.dataset.v;redraw()};
A.dbtRetry=()=>{DB3.L=null;redraw()};
A.dbtSer=()=>{const ids=[...new Set((DB3.L||[]).map(d=>d.series_id).filter(Boolean))];
  openSheet(`<h2 id="sheetT">Select a test series</h2><div>${[['*','All test series']].concat(ids.map(id=>[id,(sOf(id)||{}).title||'Test series'])).map(x=>`<button class="opt${DB3.ser===x[0]?' on':''}" data-a="dbtSerPick" data-v="${esc3(x[0])}"><div><b>${esc3(x[1])}</b></div><span class="ck">${ic('check')}</span></button>`).join('')}</div>`)};
A.dbtSerPick=el=>{DB3.ser=el.dataset.v;DB3.sub='*';closeLayer();redraw()};
A.dbtDel=async el=>{const id=el.dataset.id;el.disabled=true;let r=null;try{r=await rpc('cbt_doubt_del',{p_id:id})}catch(e){}
  if(r&&r.ok){DB3.L=(DB3.L||[]).filter(d=>d.id!==id);redraw();toast3('Doubt removed')}else{el.disabled=false;toast3(r&&r.error==='not_found'?'This doubt was already answered.':'Could not remove. Please try again.')}};
/* ask: from a question of a result */
let DBA=null;
A.dbtAsk=el=>{const i=+el.dataset.i,rec=RS3.rec,q=(RS3.Q||[])[i]||{};if(!rec||!rec.test_id)return;
  const sec=String(q.sec||'').trim(),subs=[...new Set([sec].concat(LK().subjects||[]).filter(Boolean))];
  DBA={tid:rec.test_id,i,sub:sec};
  openSheet(`<h2 id="sheetT">Ask a doubt</h2><p class="sub">${esc3(RS3.title||'')} · Question ${i+1}</p>
   <div class="dbq">${esc3(String(q.q||'').replace(/\s+/g,' ').slice(0,200))}</div>
   <div class="fg"><h3>Subject</h3><div class="chips wrap">${subs.map(c=>`<button type="button" class="${c===sec?'on':''}" aria-pressed="${c===sec}" data-a="dbtPick" data-v="${esc3(c)}">${esc3(c)}</button>`).join('')}</div></div>
   <label class="fl"><span>Your doubt</span><textarea class="inp" id="dbtTx" rows="3" maxlength="1200" placeholder="What did you not understand? Write the step or the idea."></textarea></label>
   <div class="sheet-ft"><button class="btn ghost" data-a="dbtMine">My doubts</button><button class="btn" id="dbtGo" data-a="dbtSend">${ic('check',16)}Send doubt</button></div>`)};
A.dbtPick=el=>{if(!DBA)return;DBA.sub=DBA.sub===el.dataset.v?'':el.dataset.v;sheet.querySelectorAll('[data-a="dbtPick"]').forEach(b=>{const on=b.dataset.v===DBA.sub;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)})};
A.dbtMine=()=>openDoubts();
A.dbtSend=async el=>{if(!DBA)return;const tx=($('#dbtTx')||{}).value||'';if(tx.trim().length<5){toast3('Write a little more about your doubt.');return}
  el.disabled=true;let r=null;try{r=await rpc('cbt_doubt_ask',{p_test:DBA.tid,p_qidx:DBA.i,p_subject:DBA.sub||'',p_body:tx})}catch(e){}
  if(r&&r.ok){DBA=null;DB3.L=null;closeLayer();toast3('Doubt sent. The answer will come in My Doubts.');return}
  el.disabled=false;const e=r&&r.error;
  toast3(e==='busy'?'You have asked many doubts today. Please try again later.':e==='waiting'?'This question already has 3 doubts waiting.':e==='hidden'||e==='not_taken'?'Doubts open when your result is out.':e==='short'?'Write a little more about your doubt.':(r&&r.status===404)?'Doubts are not available yet.':'Could not send. Please try again.')};
/* v114: report a problem in a question of a result (wrong key, mistake in the question / an option / the solution).
   Server: cbt_q_report. The report and the teacher's reply show in My Doubts. */
const QRR=[['answer','The answer key is wrong'],['question','The question has a mistake'],['options','An option is wrong or missing'],['solution','The solution is wrong or unclear'],['other','Something else']];
let QRA=null;
A.qrRep=el=>{const i=+el.dataset.i,rec=RS3.rec,q=(RS3.Q||[])[i]||{};if(!rec||!rec.test_id)return;QRA={tid:rec.test_id,i};
  openSheet(`<h2 id="sheetT">Report this question</h2><p class="sub">${esc3(RS3.title||'')} · Question ${i+1}. Our teachers check every report.</p>
   <div class="dbq">${esc3(String(q.q||'').replace(/\s+/g,' ').slice(0,200))}</div>
   <div class="pq4-rr">${QRR.map(([k,t],j)=>`<label><input type="radio" name="qrr" value="${k}"${j?'':' checked'}><span>${t}</span></label>`).join('')}</div>
   <textarea id="qrrn" class="inp" maxlength="500" rows="3" placeholder="What is wrong? E.g. the right answer is C because … (optional)"></textarea>
   <div class="sheet-ft"><button class="btn ghost" data-a="close">Cancel</button><button class="btn gold" data-a="qrRepGo">${ic('flag',16)}Send report</button></div>`)};
A.qrRepGo=async el=>{if(!QRA)return;const s=sheet.querySelector('input[name="qrr"]:checked'),n=sheet.querySelector('#qrrn');el.disabled=true;
  let r=null;try{r=await rpc('cbt_q_report',{p_test:QRA.tid,p_qidx:QRA.i,p_reason:s?s.value:'other',p_note:n?n.value:''})}catch(e){}
  if(r&&r.ok){QRA=null;DB3.L=null;closeLayer();toast3(r.already?'You already reported this question. We are checking it.':'Thank you! We will check it. The reply comes in My Doubts.');return}
  el.disabled=false;const e=r&&r.error;
  toast3(e==='busy'?'Too many reports today. Please try later.':e==='hidden'||e==='not_taken'?'Reports open when your result is out.':(r&&r.status===404)?'Reports open soon.':'Could not send. Please try again.')};

/* ================= PLANS AND UPGRADE (v90): Basic / Pro / Ultra, the compare list, the order summary =================
   Server: cbt_plans, cbt_plan_coupon, cbt_plan_notify (supabase_v90_plans.sql). The admin sets names, prices, the compare list,
   add-ons (with pictures), donation amounts and coupons. Payments are not open yet: Proceed to Buy shows a note and offers
   Notify me (it saves the choice, nothing is bought or unlocked). Basic = a paid test series; Pro and Ultra are on the account. */
const PL3={d:null,busy:null,off:false,sel:'',add:new Set(),don:0,cp:null,cpBusy:false};
const PLR={free:0,basic:1,pro:2,ultra:3};
/* v91: a feature that is not in the student's plan (or used up): one clear sheet with the way to upgrade, not an error */
function planWall(r){const need=r.need||'',out=+r.lim>0,per=PERW[r.period]||'',f=plFeat(r.feature)||{};
  openSheet(`<div class="lk3"><span class="lk3i">${ic('crown',26)}</span><h2 id="sheetT">${out?`You used all ${+r.lim} ${esc3(f.unit||'uses')}${per?' '+per:''}`:`${esc3(r.title||'This')} comes with ${esc3(plName(need||'pro'))}`}</h2>
   <p class="sub">${need?`Upgrade to <b>${esc3(plName(need))}</b> to ${out?'keep going':`use ${esc3(r.title||'it')}`}.`:'This is not part of your plan.'}</p></div>
   <div class="sheet-ft"><button class="btn ghost" data-a="close">Not now</button>${need?`<button class="btn gold" data-a="lbrUp" data-k="${esc3(need)}">See plans</button>`:''}</div>`)}
{const r0=rpc;rpc=async function(fn,a,n){const r=await r0(fn,a,n);if(r&&r.ok===false&&r.error==='plan'&&r.feature){PLMUTE=Date.now()+1500;setTimeout(()=>planWall(r),90);planMine(true)}return r}}
function planLoad(){if(PL3.d)return Promise.resolve(PL3.d);if(PL3.busy)return PL3.busy;
  PL3.busy=rpc('cbt_plans',{},true).then(r=>{if(r&&r.ok&&r.v90&&Array.isArray(r.plans)&&r.plans.length)PL3.d=r;else PL3.off=true}).catch(()=>{PL3.off=true}).finally(()=>{PL3.busy=null});return PL3.busy}
const myPlan=()=>{if(PLN.d&&PLN.d.plan)return PLN.d.plan;try{return mine().some(x=>!x.is_free&&x.unlocked&&!expired(x))?'basic':'free'}catch(e){return 'free'}};
const plOf=k=>((PL3.d||{}).plans||[]).find(p=>p.key===k);
const plTitle=k=>k==='free'?'Free':(plOf(k)||{}).title||k;
const rupee=n=>'₹'+fmtN(+n||0);
const plOff=p=>p&&p.mrp&&p.price!=null&&p.mrp>p.price?Math.round((p.mrp-p.price)/p.mrp*100):0;
function openUpgrade(pre){closeLayer();const cur=myPlan(),P=(PL3.d||{}).plans||[];
  const up=P.filter(p=>PLR[p.key]>PLR[cur]);PL3.sel=pre&&plOf(pre)?pre:(up[0]||P[P.length-1]||{}).key||'';push(upView())}
/* a cell of the compare list: yes, no, demo or a short text */
const plCell=v=>{const t=String(v||'').trim(),l=t.toLowerCase();
  return l==='yes'?`<span class="plk ok" aria-label="Included">${ic('check',17)}</span>`:l==='no'?`<span class="plk no" aria-label="Not included">${ic('x',16)}</span>`
   :l==='demo'?`<span class="plk dm">Demo</span>`:`<span class="plk tx">${esc3(t)}</span>`};
function upView(){return {t:'Upgrade',s:'Choose your plan',key:'up',html:()=>{
  const d=PL3.d;if(!d)return '<div class="card sk" style="height:120px"></div><div class="card sk" style="height:420px"></div>';
  const cur=myPlan(),P=d.plans,sel=plOf(PL3.sel)||P[0],cols=['free'].concat(P.map(p=>p.key));
  const cards=`<div class="pl-cards" role="radiogroup" aria-label="Plans">${P.map(p=>{const on=p.key===sel.key,isCur=p.key===cur;
    return `<button class="pl-card k-${esc3(p.key)}${on?' on':''}" role="radio" aria-checked="${on}" data-a="plSel" data-k="${esc3(p.key)}"><b>${esc3(p.title)}</b><small>${isCur?'Current plan':p.price!=null?rupee(p.price):'Price soon'}</small><span class="pl-dot">${on?ic('check',14):''}</span></button>`}).join('')}</div>`;
  const secs=[];(d.rows||[]).forEach(x=>{const k=x.section||'';let g=secs.find(s=>s.k===k);if(!g){g={k,L:[]};secs.push(g)}g.L.push(x)});
  const head=`<div class="pl-row pl-hd"><span class="pl-l">What you get</span>${cols.map(c=>`<span class="pl-c${c===sel.key?' sel':''}">${esc3(plTitle(c))}</span>`).join('')}</div>`;
  const table=`<div class="card pl-tab" style="--n:${cols.length}">${head}${secs.map(g=>`${g.k?`<div class="pl-sec">${esc3(g.k)}</div>`:''}${g.L.map(x=>`<div class="pl-row"><span class="pl-l">${x.info?`<button class="pl-i" data-a="plInfo" data-t="${esc3(x.label)}" data-x="${esc3(x.info)}">${esc3(x.label)}${ic('info',14)}</button>`:esc3(x.label)}</span>${cols.map(c=>`<span class="pl-c${c===sel.key?' sel':''}">${plCell(x[c])}</span>`).join('')}</div>`).join('')}`).join('')}</div>`;
  const can=PLR[sel.key]>PLR[cur],off=plOff(sel);
  const bar=`<div class="buybar pl-bar"><span class="pl-pr"><small>${esc3(sel.title)} plan</small>${sel.price!=null?`<b>${rupee(sel.price)}</b>${sel.mrp&&sel.mrp>sel.price?`<s>${rupee(sel.mrp)}</s>`:''}${off?`<span class="badge off">${off}% OFF</span>`:''}`:'<b>Price coming soon</b>'}</span>
    ${sel.key==='basic'&&cur==='free'?`<button class="btn gold" data-a="toStore">Choose a test series</button>`:!can?`<button class="btn" disabled>${PLR[sel.key]===PLR[cur]?'Your plan':'Included'}</button>`:sel.price==null?`<button class="btn" disabled>Coming soon</button>`:`<button class="btn gold" data-a="plGo">Upgrade now</button>`}</div>`;
  return `<div class="stack" style="gap:16px">${cards}${sel.tagline?`<p class="hint" style="margin:0">${esc3(sel.tagline)}</p>`:''}${table}${bar}</div>`}}}
A.plSel=el=>{PL3.sel=el.dataset.k;const b=$('#scrB'),y=b.scrollTop;redraw();b.scrollTop=y};
A.plInfo=el=>openSheet(`<h2 id="sheetT">${esc3(el.dataset.t)}</h2><p style="font-size:15px;line-height:1.65;white-space:pre-wrap">${esc3(el.dataset.x)}</p>`);
A.plGo=()=>{PL3.add=new Set();PL3.don=0;PL3.cp=null;push(ordView())};
/* the order summary: the plan, add-ons, a donation, a coupon and the bill */
function plBill(){const p=plOf(PL3.sel)||{},A2=((PL3.d||{}).addons||[]).filter(a=>PL3.add.has(a.id));
  const base=+p.price||0,mrp=p.mrp&&p.mrp>base?+p.mrp:base,adds=A2.reduce((n,a)=>n+(+a.price||0),0),addM=A2.reduce((n,a)=>n+(a.mrp&&a.mrp>a.price?+a.mrp:+a.price||0),0);
  const cp=PL3.cp?Math.min(base,PL3.cp.kind==='pct'?Math.round(base*PL3.cp.value/100):PL3.cp.value):0;
  return {p,A2,mrp:mrp+addM,disc:(mrp-base)+(addM-adds),cp,don:PL3.don,total:Math.max(0,base+adds-cp)+PL3.don}}
function ordView(){return {t:'Order summary',s:'',key:'ord',html:()=>{
  const d=PL3.d,p=plOf(PL3.sel);if(!d||!p)return `<div class="card empty"><b>Choose a plan first</b></div>`;
  const B=plBill(),nx=d.plans.find(x=>PLR[x.key]===PLR[p.key]+1&&x.price!=null),add=d.addons||[],don=d.donations||[];
  return `<div class="stack" style="gap:16px">
   <div class="sh" style="margin:0"><h2>Your plan</h2>${nx?`<button class="lnk" data-a="plSw" data-k="${esc3(nx.key)}">${ic('swap',15)} Switch to ${esc3(nx.title)}</button>`:''}</div>
   <div class="card p ord-it k-${esc3(p.key)}"><span class="ord-b">${esc3(p.title)}</span><div><b>Aspiron ${esc3(p.title)}</b><small>${esc3(p.tagline||'')}</small><small>For ${p.days||365} days on your account</small></div><div class="ord-pr"><b>${rupee(p.price)}</b>${p.mrp&&p.mrp>p.price?`<s>${rupee(p.mrp)}</s>`:''}</div></div>
   ${add.length?`<section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Add more</h2><span class="aside">Optional</span></div><div class="ord-add">${add.map(a=>{const on=PL3.add.has(a.id);return `<article class="card ord-a${on?' on':''}">${a.img?`<img src="${esc3(bimg(a.img))}" alt="">`:`<span class="ti g">${ic(a.kind==='notes'?'pen':a.kind==='pass'?'tests':'gift',22)}</span>`}<div class="ord-at"><b>${esc3(a.title)}</b>${a.body?`<small>${esc3(a.body)}</small>`:''}<span class="ord-ap"><b>${rupee(a.price)}</b>${a.mrp&&a.mrp>a.price?`<s>${rupee(a.mrp)}</s>`:''}</span></div><button class="btn sm${on?'':' ghost'}" data-a="plAdd" data-id="${esc3(a.id)}" aria-pressed="${on}">${on?ic('check',15)+'Added':'Add'}</button></article>`}).join('')}</div></section>`:''}
   ${don.length?`<section class="card p stack" style="gap:10px"><div><b>Support Aspiron</b><small class="mut" style="display:block;margin-top:2px">Add a small amount if you like. It helps us keep the app free for more students.</small></div><div class="chips wrap">${don.map(n=>`<button class="${PL3.don===n?'on':''}" aria-pressed="${PL3.don===n}" data-a="plDon" data-v="${n}">${rupee(n)}</button>`).join('')}${PL3.don?'<button data-a="plDon" data-v="0">No thanks</button>':''}</div></section>`:''}
   <section class="card p stack ord-cp" style="gap:10px"><b>${ic('gift',16)} Apply code or coupon</b>${PL3.cp?`<div class="ord-cpok"><span><b>${esc3(PL3.cp.code)}</b> applied · you save ${rupee(B.cp)}</span><button class="lnk" data-a="plCpX">Remove</button></div>`:`<div class="ord-cpf"><input class="inp" id="plCp" maxlength="24" autocomplete="off" autocapitalize="characters" placeholder="Enter coupon code"><button class="btn sm" data-a="plCp">Apply</button></div>`}</section>
   <section class="card p stack ord-sum" style="gap:8px"><b style="font-size:16px">Payment summary</b>
    <div><span>Price (${1+B.A2.length} item${B.A2.length?'s':''})</span><span>${rupee(B.mrp)}</span></div>
    ${B.disc?`<div class="ok"><span>Discount</span><span>−${rupee(B.disc)}</span></div>`:''}
    ${B.cp?`<div class="ok"><span>Coupon</span><span>−${rupee(B.cp)}</span></div>`:''}
    ${B.don?`<div><span>Support Aspiron</span><span>${rupee(B.don)}</span></div>`:''}
    <div class="tot"><span>Total amount</span><span>${rupee(B.total)}</span></div></section>
   <div class="buybar pl-bar"><span class="pl-pr"><small>Total</small><b>${rupee(B.total)}</b>${B.mrp>B.total-B.don?`<s>${rupee(B.mrp+B.don)}</s>`:''}</span><button class="btn gold" data-a="plBuy">Proceed to buy</button></div></div>`}}}
const ordKeep=fn=>{const b=$('#scrB'),y=b.scrollTop;fn();redraw();b.scrollTop=y};
A.plSw=el=>{PL3.sel=el.dataset.k;PL3.cp=null;ordKeep(()=>{})};
A.plAdd=el=>ordKeep(()=>{const id=el.dataset.id;PL3.add.has(id)?PL3.add.delete(id):PL3.add.add(id)});
A.plDon=el=>ordKeep(()=>{const v=+el.dataset.v||0;PL3.don=PL3.don===v?0:v});
A.plCpX=()=>ordKeep(()=>{PL3.cp=null});
A.plCp=async el=>{const i=$('#plCp'),code=String(i&&i.value||'').trim().toUpperCase();if(code.length<3){toast3('Enter the coupon code.');return}if(PL3.cpBusy)return;PL3.cpBusy=true;el.disabled=true;
  let r=null;try{r=await rpc('cbt_plan_coupon',{p_plan:PL3.sel,p_coupon:code})}catch(e){}PL3.cpBusy=false;
  if(r&&r.ok){PL3.cp={code:r.code,kind:r.kind,value:+r.value};ordKeep(()=>{});toast3('Coupon applied');return}
  el.disabled=false;toast3(r&&r.error==='busy'?'Too many tries. Please wait a little.':'This coupon is not valid for this plan.')};
/* payments are not open yet: say so and offer Notify me (saves the choice; nothing is bought) */
A.plBuy=()=>{const B=plBill();openSheet(`<div class="pl-soon"><span class="ti g">${ic('clock',26)}</span><h2 id="sheetT">Payments are coming soon</h2><p>We are setting up payments in the app. Tap Notify me and we will tell you as soon as you can upgrade to <b>${esc3(plTitle(PL3.sel))}</b>.</p>
  <p class="mut" style="font-size:13px">Your choice is kept: ${esc3(plTitle(PL3.sel))}${B.A2.length?` + ${B.A2.length} add-on${B.A2.length>1?'s':''}`:''}, total ${rupee(B.total)}. Nothing is charged.</p></div>
  <div class="sheet-ft"><button class="btn ghost" data-a="close">Close</button><button class="btn gold" data-a="plNotify">${ic('bell',16)}Notify me</button></div>`)};
A.plNotify=async el=>{el.disabled=true;const B=plBill();let r=null;try{r=await rpc('cbt_plan_notify',{p_plan:PL3.sel,p_addons:[...PL3.add],p_donation:PL3.don,p_coupon:PL3.cp?PL3.cp.code:'',p_total:B.total})}catch(e){}
  if(r&&r.ok){closeLayer();toast3('Done. We will tell you when payments open.');return}el.disabled=false;toast3(r&&r.error==='busy'?'Please wait a little and try again.':'Could not save. Please try again.')};

/* ================= QUESTION BANK and TEST GENERATOR in the new design =================
   Same server and data as the classic pages (cbt_qb_meta, cbt_qb_next, cbt_qb_check, cbt_gen_list,
   cbt_gen_create, cbt_gen_edit, cbt_gen_result; taking a test: cbt_gen_start / save / submit through the classic
   engine, drawn in the new look). The syllabus lists and counting helpers are the classic ones (app25.js). */
const QBX={F:null,meta:null,err:null};
const QBK=[['l','Level',()=>QB_LV],['y','Question type',()=>QB_TY],['o','Source',()=>QB_SR]];
function qbF0(){let f=null;try{f=Object.assign(qbEmptyF(),lsGet('cbt_qb_f',{}))}catch(e){f={ex:'',s:[],c:[],t:[],l:[],y:[],o:[]}}['s','c','t','l','y','o'].forEach(k=>{if(!Array.isArray(f[k]))f[k]=[]});if(f.ex!=='NEET'&&f.ex!=='JEE')f.ex=qbExamDef();return f}
function qbTidy3(F){const subs=qbEff(F).s;F.s=F.s.filter(s=>qbExSubs(F).includes(s));
  F.c=F.c.filter(c=>subs.some(s=>{const sb=qbSyl().find(x=>x.id===s);return sb&&sb.chapters.some(y=>y.id===c)}));
  const tps=new Set();F.c.forEach(c=>{const s=(qbSyl().find(x=>x.chapters.some(y=>y.id===c))||{}).id,ch=qbChapObj(s,c);if(ch)ch.topics.forEach(t=>tps.add(t.name))});F.t=F.t.filter(t=>tps.has(t))}
const qbN=(F,extra)=>{try{return qbCount(QBX.meta.rows,Object.assign({},qbEff(F),extra||{}))}catch(e){return 0}};
/* the filter: exam, subjects, chapters (sheet with search), topics, level, type, source */
function qbFilter(F,key){const subs=qbExSubs(F),E=qbEff(F);
  const chips=(g,L)=>`<div class="chips wrap">${L.map(([k,l])=>{const on=F[g].includes(k),n=qbN(F,{[g]:[k]});return `<button class="${on?'on':''}" aria-pressed="${on}" data-a="qbT" data-f="${key}" data-g="${g}" data-k="${esc3(k)}">${esc3(l)}<small>${fmtN(n)}</small></button>`}).join('')}</div>`;
  const chName=c=>{const s=(qbSyl().find(x=>x.chapters.some(y=>y.id===c))||{}).id;return qbChap(s,c)};
  return `<div class="qbf"><div class="fl"><span>Exam</span><div class="seg">${['NEET','JEE'].map(x=>`<button class="${F.ex===x?'on':''}" data-a="qbEx" data-f="${key}" data-v="${x}">${x}</button>`).join('')}</div></div>
   <div class="fl"><span>Subjects <em>none chosen = all</em></span><div class="chips wrap">${subs.map(k=>{const on=F.s.includes(k);return `<button class="${on?'on':''}" aria-pressed="${on}" data-a="qbT" data-f="${key}" data-g="s" data-k="${k}">${esc3(qbSub(k))}<small>${fmtN(qbN(F,{s:[k],c:[],t:[]}))}</small></button>`}).join('')}</div></div>
   <div class="fl"><span>Chapters</span><button class="qbpk" data-a="qbChap" data-f="${key}" data-g="c"><b>${F.c.length?`${F.c.length} chapter${F.c.length>1?'s':''} chosen`:'All chapters'}</b>${ic('right',18)}</button>
    ${F.c.length?`<div class="chips wrap qbsel">${F.c.map(c=>`<button class="on" data-a="qbT" data-f="${key}" data-g="c" data-k="${esc3(c)}">${esc3(chName(c))}${ic('x',13)}</button>`).join('')}</div>`:''}</div>
   ${F.c.length?`<div class="fl"><span>Topics</span><button class="qbpk" data-a="qbChap" data-f="${key}" data-g="t"><b>${F.t.length?`${F.t.length} topic${F.t.length>1?'s':''} chosen`:'All topics of these chapters'}</b>${ic('right',18)}</button></div>`:''}
   ${QBK.map(([g,l,L])=>`<div class="fl"><span>${l}</span>${chips(g,L())}</div>`).join('')}</div>`}
const QBFS={};   // key → {F, after}
function qbPick(key,g){const F=QBFS[key].F;let q='';
  const list=()=>{const out=[];if(g==='c'){qbEff(F).s.forEach(s=>{const sb=qbSyl().find(x=>x.id===s);if(!sb)return;[11,12].forEach(cl=>{const L=sb.chapters.filter(c=>c.cls===cl&&!c.old);if(!L.length)return;out.push(['h',`${qbSub(s)}, Class ${cl}`]);L.forEach(c=>out.push(['o',c.id,c.name,qbN(F,{c:[c.id],s:[s],t:[]})]))})})}
    else F.c.forEach(c=>{const s=(qbSyl().find(x=>x.chapters.some(y=>y.id===c))||{}).id,ch=qbChapObj(s,c);if(!ch||!ch.topics.length)return;out.push(['h',ch.name]);ch.topics.forEach(t=>out.push(['o',t.name,t.name,qbN(F,{t:[t.name]})]))});return out};
  const draw=()=>{const L=list(),qq=q.trim().toLowerCase(),vis=L.filter(x=>x[0]==='h'||!qq||String(x[2]).toLowerCase().includes(qq));
    sheet.innerHTML=`<div class="grab"></div><h2 id="sheetT">${g==='c'?'Choose chapters':'Choose topics'}</h2><p class="sub">${F[g].length} chosen. None chosen means all.</p>
     <label class="sbox qbsr">${ic('search',18)}<input id="qbQ" type="search" placeholder="Search" value="${esc3(q)}" autocomplete="off"></label>
     <div class="qbl3">${vis.map((x,i)=>x[0]==='h'?((vis[i+1]&&vis[i+1][0]==='o')?`<p class="gh">${esc3(x[1])}</p>`:''):`<button class="qbo${F[g].includes(x[1])?' on':''}" data-k="${esc3(x[1])}"><i>${ic('check',13)}</i><span>${esc3(x[2])}</span><small>${fmtN(x[3])}</small></button>`).join('')||'<p class="hint">Nothing matches.</p>'}</div>
     <div class="sheet-ft"><button class="btn ghost" data-qc>Clear</button><button class="btn" data-qd>Done</button></div>`;
    const inp=sheet.querySelector('#qbQ');inp.addEventListener('input',()=>{q=inp.value;const y=sheet.scrollTop;draw();sheet.scrollTop=y;const i2=sheet.querySelector('#qbQ');i2.focus();i2.setSelectionRange(q.length,q.length)})};
  openSheet('');draw();
  sheet.onclick=e=>{const o=e.target.closest('.qbo');if(o){const A=F[g],k=o.dataset.k,i=A.indexOf(k);i>-1?A.splice(i,1):A.push(k);o.classList.toggle('on',i<0);sheet.querySelector('.sub').textContent=`${A.length} chosen. None chosen means all.`;return}
   if(e.target.closest('[data-qc]')){F[g]=[];const y=sheet.scrollTop;draw();sheet.scrollTop=y;return}
   if(e.target.closest('[data-qd]')){closeLayer();qbTidy3(F);QBFS[key].after()}}}
A.qbChap=el=>qbPick(el.dataset.f,el.dataset.g);
A.qbT=el=>{const o=QBFS[el.dataset.f];if(!o)return;const A2=o.F[el.dataset.g],k=el.dataset.k,i=A2.indexOf(k);i>-1?A2.splice(i,1):A2.push(k);qbTidy3(o.F);o.after()};
A.qbEx=el=>{const o=QBFS[el.dataset.f];if(!o||o.F.ex===el.dataset.v)return;o.F.ex=el.dataset.v;o.F.s=[];o.F.c=[];o.F.t=[];o.after()};
const qbKeep=()=>{const b=$('#scrB'),y=b.scrollTop;redraw();b.scrollTop=y};

/* ---------- question bank home ---------- */
function qbView(){return {t:'Question bank',s:'Practise with answers and explanations',key:'qb',html:()=>{const M=QBX.meta;
  if(QBX.err)return `<div class="card empty"><span class="ti">${ic('info',22)}</span><b>${QBX.err==='soon'?'Coming soon':'Could not load'}</b><p>${QBX.err==='soon'?'The question bank is being set up. Please check again later.':esc3(QBX.err)}</p></div>`;
  if(!M)return '<div class="card sk" style="height:180px"></div><div class="card sk" style="height:300px"></div>';
  const F=QBX.F,total=M.rows.reduce((a,r)=>a+r.n,0),done=M.mine.reduce((a,r)=>a+(+r[2]||0),0),right=M.mine.reduce((a,r)=>a+(+r[3]||0),0),n=qbN(F);
  if(!total)return `<div class="card empty"><span class="ti">${ic('qb',22)}</span><b>Questions are being added</b><p>Please check again soon.</p></div>`;
  const mineS={};M.mine.forEach(r=>{const o=mineS[r[0]]=mineS[r[0]]||{n:0,r:0};o.n+=+r[2]||0;o.r+=+r[3]||0});const subs={};M.rows.forEach(r=>{subs[r.s]=(subs[r.s]||0)+r.n});
  return `<section class="mkh"><div class="mkh-top"><div><small>QUESTION BANK</small><b>${fmtN(total)}</b><span>questions to practise</span></div><span class="ti qbic">${ic('qb',30)}</span></div>
    <div class="mkh-st"><div><b>${fmtN(done)}</b><small>Practised</small></div><div><b>${done?Math.round(right/done*100):0}%</b><small>Accuracy</small></div><div><b>${fmtN(Math.max(0,total-done))}</b><small>Not tried</small></div></div></section>
   <div class="g2 qbsubs">${qbExSubs(F).map(s=>{const t=subs[s]||0,m=mineS[s]||{n:0,r:0},p=t?Math.min(100,Math.round(m.n/t*100)):0;return `<button class="card qbs" data-a="qbSub1" data-s="${esc3(s)}"><b>${esc3(qbSub(s))}</b><small>${fmtN(t)} questions, ${fmtN(m.n)} done${m.n?`, ${Math.round(m.r/m.n*100)}% right`:''}</small><span class="bar"><i style="--p:${(p/100).toFixed(3)}"></i></span></button>`}).join('')}</div>
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Choose what to practise</h2><button class="lnk" data-a="qbReset">Clear</button></div><div class="card p">${qbFilter(F,'qb')}</div></section>
   <div class="buybar"><span><b style="font-size:18px">${fmtN(n)}</b> <span class="mut" style="font-size:13px">questions match</span></span><button class="btn" data-a="qbGo"${n?'':' disabled'}>${ic('play',16)}Start practice</button></div>
   <button class="card rsc" data-a="genOpen"><span class="rsc-n">NEW</span><b>Make your own test</b><small>Pick chapters, questions, level and time, and schedule it</small>${ic('right',18)}</button>`}}}
async function openQB(){QBX.err=null;if(!QBX.F)QBX.F=qbF0();QBFS.qb={F:QBX.F,after:()=>{lsSet('cbt_qb_f',QBX.F);qbKeep()}};closeLayer();if(!(top()&&top().key==='qb'))push(qbView());
  const M=await qbMeta(true).catch(()=>null);if(!M){QBX.err='Please check your internet and try again.';redraw();return}
  if(!M.ok){QBX.err=qbMissing(M)?'soon':qbErr(M);redraw();return}QBX.meta=M;qbTidy3(QBX.F);if(top()&&top().key==='qb')redraw()}
A.qbSub1=el=>{QBX.F.s=[el.dataset.s];QBX.F.c=[];QBX.F.t=[];lsSet('cbt_qb_f',QBX.F);qbKeep();qbPick('qb','c')};
A.qbReset=()=>{QBX.F=Object.assign(qbEmptyF(),{ex:QBX.F.ex});QBFS.qb.F=QBX.F;lsSet('cbt_qb_f',QBX.F);qbKeep()};

/* ---------- practice: one question at a time ---------- */
let QR=null;
async function qrFetch(){const R=QR;if(!R||R.end||R.busy)return R&&R.busy;
  R.busy=rpc('cbt_qb_next',{p_f:R.f,p_skip:R.seen.slice(-400)}).then(r=>{if(!r||!r.ok){R.err=r||{ok:false};return}R.err=null;const it=(r.items||[]).filter(q=>qbUid(q.id)&&!R.seen.includes(q.id));it.forEach(q=>{R.q.push(q);R.seen.push(q.id)});if(!it.length)R.end=true}).catch(()=>{R.err={ok:false}}).finally(()=>{R.busy=null});return R.busy}
function qrView(){return {t:'Practice',get s(){return QR?`${QR.ok} of ${QR.n} right`:''},key:'qr',html:()=>{const R=QR;if(!R)return '';
  if(R.stop)return qrSum(false);
  if(R.i>=R.q.length){if(R.busy||(!R.end&&!R.err))return '<div class="card sk" style="height:300px"></div>';
   if(R.err&&R.err.error==='plan')return `<div class="card empty"><span class="lk3i" style="width:52px;height:52px;border-radius:16px">${ic('crown',22)}</span><b>${esc3(R.err.title||'Question bank')} comes with ${esc3(plName(R.err.need||'pro'))}</b><p>${+R.err.lim>0?`You used all ${+R.err.lim} for now.`:'Upgrade to keep practising.'}</p><button class="btn sm gold" data-a="lbrUp" data-k="${esc3(R.err.need||'pro')}">See plans</button></div>`;
   if(R.err&&!R.end)return `<div class="card empty"><span class="ti">${ic('info',22)}</span><b>Could not load questions</b><p>${esc3(qbErr(R.err))}</p><button class="btn sm" data-a="qrMore">Try again</button></div>`;
   return qrSum(true)}
  const q=R.q[R.i],a=R.ans[q.id],res=R.res[q.id],tags=[qbSub(q.s),q.c?qbChap(q.s,q.c):'',qbLbl(QB_LV,q.l),qbLbl(QB_TY,q.y),qbLbl(QB_SR,q.o)].filter(Boolean);
  return `<div class="pr-top"><span>Question <b>${R.i+1}</b></span><span class="pr-sc">${ic('check',14)}${R.ok}/${R.n} right${R.n?`, ${Math.round(R.ok/R.n*100)}%`:''}</span></div>
   <div class="pr-card"><article class="card qc3"><div class="qc3-h">${tags.map(t=>`<span class="tag">${esc3(t)}</span>`).join('')}</div><div class="qc3-q">${esc3(q.q||'')}</div>${qImg(q.img)}
    <div class="qc3-o">${(q.options||[]).map((o,j)=>{const cls=res?(j===res.answer?' c':j===a?' w':''):(a===j?' sel3':'');const tag=res||a!=null?'div':'button';return `<${tag} class="opt3${cls}"${tag==='button'?` data-a="qrPick" data-j="${j}"`:''}><span class="k">${LT[j]}</span><span class="ot">${esc3(o||'')}${qImg(q.oimg&&q.oimg[j],'oi')}</span>${res&&j===res.answer?ic('check',16):''}</${tag}>`}).join('')}</div>
    ${res?`<p class="qc3-r ${res.right?'ok':'bad'}">${res.right?'Correct! Well done.':`Not quite. The correct answer is ${LT[res.answer]}.`}</p>${res.explanation?`<div class="exp3"><b>Explanation</b><p>${esc3(res.explanation)}</p></div>`:''}`:a!=null?'<p class="hint">Checking…</p>':''}</article></div>
   <div class="pr-ft"><button class="btn ghost" data-a="qrEnd">End</button>${res?'<button class="btn" data-a="qrNext">Next'+ic('right',16)+'</button>':'<button class="btn ghost" data-a="qrNext">Skip</button>'}</div>`}}}
function qrSum(out){const R=QR,wrong=R.q.filter(q=>R.res[q.id]&&!R.res[q.id].right),p=R.n?Math.round(R.ok/R.n*100):0;
  return `<section class="mkh pr-end"><div class="mkh-ring" style="margin:0 auto">${rsRing(p,120)}<span><b>${p}%</b><small>right</small></span></div><h2>${out?'You practised every question of your choice!':'Practice finished'}</h2><p><b>${R.n}</b> answered, <b>${R.ok}</b> right, <b>${R.n-R.ok}</b> wrong.</p>
   <div class="g2" style="grid-template-columns:1fr 1fr;width:100%">${out?'':'<button class="btn gold" data-a="qrCont">Keep practising</button>'}<button class="btn ghost on-dark" data-a="back">Choose again</button></div></section>
   ${wrong.length?`<div class="sh" style="margin:0"><h2>Revise these</h2><span class="aside">${wrong.length}</span></div>${wrong.map(q=>{const r=R.res[q.id];return qCard(Object.assign({},q,{answer:r.answer,explanation:r.explanation,qidx:-1}),{id:'qw'+q.id,rev:true,pick:R.ans[q.id]}).replace('<b>Q0</b>','')}).join('')}`:''}`}
A.qbGo=()=>{QR={f:qbEff(QBX.F),q:[],seen:[],i:0,ans:{},res:{},n:0,ok:0,end:false,busy:null,err:null,stop:false};push(qrView());qrFetch().then(()=>{if(top()&&top().key==='qr')redraw()})};
A.qrPick=async el=>{const R=QR,q=R.q[R.i],j=+el.dataset.j;if(!q||R.ans[q.id]!=null)return;R.ans[q.id]=j;if(navigator.vibrate)navigator.vibrate(8);redraw();
  let r=null;try{r=await rpc('cbt_qb_check',{p_q:q.id,p_choice:j})}catch(e){}if(QR!==R)return;
  if(!r||!r.ok){delete R.ans[q.id];toast3(qbErr(r));redraw();return}
  R.res[q.id]={right:!!r.right,answer:+r.answer,explanation:String(r.explanation||'')};R.n++;if(r.right)R.ok++;try{QB.metaAt=0}catch(e){}$('#scrS').textContent=qrView().s;redraw()};
A.qrNext=()=>{const R=QR;R.i++;$('#scrB').scrollTop=0;if(R.i>=R.q.length){redraw();qrFetch().then(()=>{if(QR===R)redraw()})}else{redraw();if(R.q.length-R.i<=3)qrFetch()}};
A.qrMore=()=>{qrFetch().then(()=>redraw());redraw()};
A.qrEnd=()=>{QR.at=QR.res[(QR.q[QR.i]||{}).id]?QR.i+1:QR.i;QR.stop=true;redraw();$('#scrB').scrollTop=0;QBX.meta=null;qbMeta(true).then(M=>{if(M&&M.ok)QBX.meta=M}).catch(()=>{})};
A.qrCont=()=>{QR.stop=false;QR.i=Math.min(QR.at||0,QR.q.length);$('#scrB').scrollTop=0;redraw();if(QR.q.length-QR.i<=3)qrFetch().then(()=>{if(top()&&top().key==='qr')redraw()})};

/* ---------- test generator: your tests ---------- */
let GX=null;
function genCard3(t){const st=genState(t),f=(t.opts&&t.opts.f)||{},what=[(f.s||[]).map(qbSub).join(' + ')||'All subjects',(f.c||[]).length?`${f.c.length} chapter${f.c.length>1?'s':''}`:'',(f.l||[]).map(k=>qbLbl(QB_LV,k)).join('/')].filter(Boolean).join(', '),id=esc3(t.id);
  const top3=`<div class="tc3-top">${st==='done'?'<span class="st ok">Completed</span>':st==='run'?'<span class="st live">In progress</span>':st==='live'?'<span class="st live">Live now</span>':'<span class="st gold">Scheduled</span>'}<span class="mut">${st==='done'?qbWhen(t.done):st==='run'?'Ends '+qbWhen(t.ends):st==='live'?'Opened '+qbWhen(t.at):qbWhen(t.at)}</span></div>`;
  const act=st==='done'?['chart','Result',`data-a="genRes" data-id="${id}"`]:st==='soon'?['clock','Soon','disabled']:['play',st==='run'?'Resume':'Start',`data-a="genGo" data-id="${id}"`];
  return `<article class="card tc3"><div class="tc3-b">${top3}<h3>${esc3(t.title)}</h3><p class="tc3-m">${ic('list',15)}<span>${t.n} Questions</span><i></i><span>${t.dur} Mins</span><i></i><span>+${t.plus} / −${t.minus}</span></p><p class="tc3-m"><span>${esc3(what)}</span></p>
   ${st==='done'?`<p class="tc3-m"><span><b style="color:var(--tx)">${+t.score} / ${t.max}</b></span><span class="c" style="color:var(--ok)">${t.correct} right</span><span style="color:var(--err)">${t.wrong} wrong</span></p>`:''}</div>
   <button class="tc3-go${act[2]==='disabled'?' off':''}" ${act[2]}><span>${ic(act[0],20)}</span><small>${act[1]}</small></button>
   <div class="tc3-f">${st==='done'?`<button data-a="genAgain" data-id="${id}">Retake</button>`:''}${st==='soon'?`<button data-a="genMove" data-id="${id}">Change time</button>`:''}${st==='done'||st==='run'?'':`<button data-a="genDel" data-id="${id}">Delete</button>`}</div></article>`}
function genView(){return {t:'Test generator',s:'Make and schedule your own tests',key:'gen',html:()=>{
  if(GX&&GX.err)return `<div class="card empty"><span class="ti">${ic('info',22)}</span><b>${GX.err==='soon'?'Coming soon':'Could not load'}</b><p>${GX.err==='soon'?'The test generator is being set up. Please check again later.':esc3(GX.err)}</p></div>`;
  if(!GX)return '<div class="card sk" style="height:160px"></div><div class="card sk" style="height:200px"></div>';
  const L=QB.list||[],g={run:[],live:[],soon:[],done:[]};L.forEach(t=>g[genState(t)].push(t));g.soon.sort((a,b)=>a.at-b.at);
  const avg=g.done.length?Math.round(g.done.reduce((s,t)=>s+(t.max?Math.max(0,t.score/t.max):0),0)/g.done.length*100):0;
  return `<section class="mkh"><div class="mkh-top"><div><small>TEST GENERATOR</small><b style="font-size:26px;line-height:1.2">Your own tests</b><span>Choose chapters, questions and time. Start now or schedule it.</span></div><span class="ti qbic">${ic('spark',28)}</span></div>
    ${g.done.length?`<div class="mkh-st"><div><b>${g.done.length}</b><small>Taken</small></div><div><b>${avg}%</b><small>Average</small></div><div><b>${g.soon.length}</b><small>Scheduled</small></div></div>`:''}<button class="btn gold lg" data-a="genNew">${ic('spark',17)}Create a new test</button></section>
   ${[['run','In progress'],['live','Live now'],['soon','Scheduled'],['done','Completed']].map(([k,h])=>g[k].length?`<div class="stack" style="gap:12px"><p class="gh">${h} <span>${g[k].length}</span></p>${g[k].map(genCard3).join('')}</div>`:'').join('')}
   ${L.length?'':`<div class="card empty"><span class="ti">${ic('cal',22)}</span><b>No tests yet</b><p>Create your first test. It goes live at the time you choose, and you get a full result with solutions.</p></div>`}
   <button class="card rsc" data-a="qbOpen"><span class="rsc-n">PRACTICE</span><b>Question bank</b><small>Unlimited practice with answers and explanations</small>${ic('right',18)}</button>`}}}
async function openGen(){closeLayer();GX=null;if(!(top()&&top().key==='gen'))push(genView());else redraw();
  const r=await genList(true).catch(()=>null);if(!r){GX={err:'Please check your internet and try again.'};redraw();return}
  GX=r.ok?{}:{err:qbMissing(r)?'soon':qbErr(r)};if(top()&&top().key==='gen')redraw()}
A.genOpen=()=>openGen();A.qbOpen=()=>openQB();
A.genGo=el=>{closeLayer();unwind(()=>{genStart(el.dataset.id)})};
A.genAgain=async el=>{let r=null;try{r=await rpc('cbt_gen_create',{p_d:{copy:el.dataset.id}})}catch(e){}if(!r||!r.ok){toast3(qbErr(r));return}QB.list=null;unwind(()=>genStart(r.id))};
A.genDel=el=>{const id=el.dataset.id;openSheet(`<h2 id="sheetT">Delete this test?</h2><p class="sub">It will be removed from your list.</p><div class="sheet-ft"><button class="btn ghost" data-a="close">Keep</button><button class="btn danger3" data-a="genDelGo" data-id="${esc3(id)}">Delete</button></div>`)};
A.genDelGo=async el=>{closeLayer();let r=null;try{r=await rpc('cbt_gen_edit',{p_id:el.dataset.id,p_action:'delete',p_at:null})}catch(e){}if(!r||!r.ok){toast3(qbErr(r));return}toast3('Deleted');openGen()};
const genTimes=()=>{const o=[];for(let m=0;m<1440;m+=15){let h=Math.floor(m/60),ap=h>=12?'PM':'AM';h=h%12||12;o.push([m,`${h}:${String(m%60).padStart(2,'0')} ${ap}`])}return o};
const genDays3=()=>{const o=[],t=new Date();t.setHours(0,0,0,0);for(let i=0;i<60;i++){const d=new Date(t.getTime()+i*DAY);o.push([d.getTime(),i===0?'Today':i===1?'Tomorrow':fD(d,{weekday:'short',day:'numeric',month:'short'})])}return o};
A.genMove=el=>{const t=(QB.list||[]).find(x=>x.id===el.dataset.id);if(!t)return;const d=new Date(t.at),day=new Date(d).setHours(0,0,0,0),hm=Math.min(1425,d.getHours()*60+Math.ceil(d.getMinutes()/15)*15);
  openSheet(`<h2 id="sheetT">Change the time</h2><p class="sub">${esc3(t.title)}</p><div class="g2"><label class="fl"><span>Day</span><select class="inp" id="mvD">${genDays3().map(([v,l])=>`<option value="${v}"${v===day?' selected':''}>${esc3(l)}</option>`).join('')}</select></label><label class="fl"><span>Time</span><select class="inp" id="mvT">${genTimes().map(([v,l])=>`<option value="${v}"${v===hm?' selected':''}>${l}</option>`).join('')}</select></label></div>
   <div class="sheet-ft"><button class="btn ghost" data-a="close">Cancel</button><button class="btn" data-a="genMoveGo" data-id="${esc3(t.id)}">Save</button></div>`)};
A.genMoveGo=async el=>{const at=+sheet.querySelector('#mvD').value+(+sheet.querySelector('#mvT').value)*60000;if(at<Date.now()-60000){toast3('Choose a time in the future');return}closeLayer();
  let r=null;try{r=await rpc('cbt_gen_edit',{p_id:el.dataset.id,p_action:'reschedule',p_at:at+(QB.off||0)})}catch(e){}if(!r||!r.ok){toast3(qbErr(r));return}toast3('Moved to '+qbWhen(at));openGen()};

/* ---------- create a test ---------- */
let GF=null;
const GN=[10,20,30,45,60,90,180],GD=[15,30,45,60,90,120,180];
function genNewView(){return {t:'Create your test',s:'',key:'gnew',html:()=>{if(!QBX.meta)return '<div class="card sk" style="height:300px"></div>';const F=GF,av=qbN(F.f);
  return `<label class="fl card p"><span>Test name</span><input class="inp" id="gnT" maxlength="80" placeholder="e.g. Physics, Kinematics revision" value="${esc3(F.title)}"></label>
   <section class="stack" style="gap:10px"><p class="gh">1. What to ask</p><div class="card p">${qbFilter(F.f,'gen')}<p class="hint" style="margin:12px 0 0"><b style="color:var(--tx)">${fmtN(av)}</b> questions available</p></div></section>
   <section class="stack" style="gap:10px"><p class="gh">2. Questions, time and marks</p><div class="card p stack" style="gap:16px">
    <div class="fl"><span>Number of questions</span><div class="chips wrap">${GN.map(n=>`<button class="${F.n===n?'on':''}" data-a="gnN" data-v="${n}">${n}</button>`).join('')}</div></div>
    <div class="fl"><span>Time (minutes)</span><div class="chips wrap">${GD.map(n=>`<button class="${F.dur===n?'on':''}" data-a="gnD" data-v="${n}">${n}</button>`).join('')}</div><p class="hint" style="margin:0">${av&&av<F.n?`Only ${av} questions match, so your test will have ${av}.`:`About ${Math.round(F.dur*60/F.n)} seconds per question.`}</p></div>
    <div class="fl"><span>Marking</span><div class="seg"><button class="${F.mark==='4'?'on':''}" data-a="gnM" data-v="4">+4 / −1</button><button class="${F.mark==='1'?'on':''}" data-a="gnM" data-v="1">+1, no minus</button></div></div>
    <div class="fl"><span>Question order</span><div class="seg"><button class="${F.order==='mix'?'on':''}" data-a="gnO" data-v="mix">Mixed</button><button class="${F.order==='subject'?'on':''}" data-a="gnO" data-v="subject">Subject by subject</button></div></div></div></section>
   <section class="stack" style="gap:10px"><p class="gh">3. When</p><div class="card p stack" style="gap:14px"><div class="seg"><button class="${F.when==='now'?'on':''}" data-a="gnW" data-v="now">Start now</button><button class="${F.when==='later'?'on':''}" data-a="gnW" data-v="later">Schedule</button></div>
    ${F.when==='later'?`<div class="g2"><label class="fl"><span>Day</span><select class="inp" id="gnDay">${genDays3().map(([v,l])=>`<option value="${v}"${v===F.day?' selected':''}>${esc3(l)}</option>`).join('')}</select></label><label class="fl"><span>Time</span><select class="inp" id="gnTime">${genTimes().map(([v,l])=>`<option value="${v}"${v===F.hm?' selected':''}>${l}</option>`).join('')}</select></label></div><p class="hint" style="margin:0">It goes live at this time. Open the app then and tap Start; your timer starts when you start.</p>`:''}</div></section>
   <div class="buybar"><span><b>${Math.min(F.n,av)}</b> <span class="mut" style="font-size:13px">questions, ${F.dur} min</span></span><button class="btn" data-a="gnGo"${av<5?' disabled':''}>${ic('spark',16)}${F.when==='later'?'Schedule test':'Create and start'}</button></div>`},
  after:()=>{const t=$('#gnT');t&&t.addEventListener('input',()=>{GF.title=t.value});const d=$('#gnDay');d&&d.addEventListener('change',()=>{GF.day=+d.value});const m=$('#gnTime');m&&m.addEventListener('change',()=>{GF.hm=+m.value})}}}
async function openGenNew(){const def=new Date(Date.now()+36e5);def.setMinutes(0,0,0);
  GF=GF||{title:'',f:Object.assign(qbEmptyF(),{ex:qbExamDef()}),n:30,dur:45,durAuto:true,mark:'4',order:'mix',when:'now',day:new Date(def).setHours(0,0,0,0),hm:def.getHours()*60};
  QBFS.gen={F:GF.f,after:qbKeep};push(genNewView());if(!QBX.meta){const M=await qbMeta().catch(()=>null);if(M&&M.ok){QBX.meta=M;redraw()}else{toast3(M&&qbMissing(M)?'The test generator is being set up.':'Could not load. Please try again.');back()}}}
A.genNew=()=>openGenNew();
A.gnN=el=>{GF.n=+el.dataset.v;if(GF.durAuto)GF.dur=Math.min(360,Math.max(5,Math.round(GF.n*1.5/5)*5));qbKeep()};
A.gnD=el=>{GF.dur=+el.dataset.v;GF.durAuto=false;qbKeep()};
A.gnM=el=>{GF.mark=el.dataset.v;qbKeep()};A.gnO=el=>{GF.order=el.dataset.v;qbKeep()};A.gnW=el=>{GF.when=el.dataset.v;qbKeep()};
A.gnGo=async el=>{const F=GF;let at=Date.now();if(F.when==='later'){at=F.day+F.hm*60000;if(at<Date.now()-60000){toast3('Choose a time in the future');return}}
  el.disabled=true;const f=qbEff(F.f);if(!F.f.s.length)f.all=1;let r=null;
  try{r=await rpc('cbt_gen_create',{p_d:{title:F.title.trim()||genAutoTitle(f),f,n:F.n,dur:F.dur,plus:F.mark==='4'?4:1,minus:F.mark==='4'?1:0,order:F.order,at:F.when==='later'?at+(QB.off||0):0}})}catch(e){}
  if(!r||!r.ok){el.disabled=false;toast3(qbErr(r));return}
  GF=null;QB.list=null;try{if(AUTH)LS.set('cbt_gen_has_'+AUTH.mobile,1)}catch(e){}if(r.want&&r.n<r.want)toast3(`Only ${r.n} questions matched, so your test has ${r.n}.`);
  if(F.when==='later'){toast3('Test scheduled for '+qbWhen(at));back();setTimeout(openGen,350)}else unwind(()=>genStart(r.id))};

/* ---------- a generated test's result ---------- */
let GR=null,GRF='all';
function genResView(){return {t:'Result',get s(){return GR?GR.test.title:''},key:'gres',html:()=>{if(!GR)return '<div class="card sk" style="height:240px"></div>';
  const t=GR.test,Q=GR.questions||[],pc=t.max?Math.max(0,Math.round(t.score/t.max*100)):0,att=t.correct+t.wrong,acc=att?Math.round(t.correct/att*100):0;
  const by=(key,name)=>{const m={};Q.forEach(q=>{const k=key(q),o=m[k]=m[k]||{name:name(q),n:0,c:0,w:0};o.n++;if(q.my!=null){if(q.my===q.a)o.c++;else o.w++}});return Object.values(m)};
  const subs=by(q=>q.s,q=>qbSub(q.s)),chs=by(q=>q.s+'|'+q.c,q=>qbChap(q.s,q.c)).sort((a,b)=>a.c/a.n-b.c/b.n);
  const row=o=>`<div class="card rs-sub"><div class="rs-sub-h"><b>${esc3(o.name)}</b><span>${Math.round(o.c/o.n*100)}% right</span></div><div class="stk3"><i class="c" style="width:${o.c*100/o.n}%"></i><i class="w" style="width:${o.w*100/o.n}%"></i></div><p class="rs-sub-m"><span class="c">${o.c} correct</span><span class="w">${o.w} wrong</span><span>${o.n-o.c-o.w} skipped</span></p></div>`;
  const show=Q.map((q,i)=>[q,i]).filter(([q])=>GRF==='all'||(GRF==='c'&&q.my===q.a)||(GRF==='w'&&q.my!=null&&q.my!==q.a)||(GRF==='s'&&q.my==null));
  return `<section class="rsh"><div class="rsh-top"><div class="mkh-ring">${rsRing(pc,132)}<span><b>${+t.score}</b><small>of ${t.max}</small></span></div><div class="rsh-t"><small>${esc3(t.title)}</small><h2>${pc>=75?'Excellent work!':pc>=50?'Good effort!':'Keep practising!'}</h2><p>${pc}% score · ${acc}% accuracy</p></div></div>
    <div class="rsh-st"><div><b class="c">${t.correct}</b><small>Correct</small></div><div><b class="w">${t.wrong}</b><small>Wrong</small></div><div><b>${t.skipped}</b><small>Skipped</small></div><div><b>${t.n}</b><small>Questions</small></div></div></section>
   <div class="g2" style="grid-template-columns:1fr 1fr"><button class="btn" data-a="genAgain" data-id="${esc3(t.id)}">Retake</button><button class="btn ghost" data-a="genNew">New test</button></div>
   <div class="sh" style="margin:0"><h2>Subjects</h2></div>${subs.map(row).join('')}
   ${chs.length>1?`<div class="sh" style="margin:0"><h2>Chapters</h2><span class="aside">Weakest first</span></div>${chs.map(row).join('')}`:''}
   <div class="sh" style="margin:0"><h2>Solutions</h2></div>
   <div class="seg">${[['all','All',Q.length],['w','Wrong',t.wrong],['s','Skipped',t.skipped],['c','Correct',t.correct]].map(([k,l,n])=>`<button class="${GRF===k?'on':''}" data-a="grF" data-v="${k}">${l}<small>${n}</small></button>`).join('')}</div>
   ${show.length?show.map(([q,i])=>qCard({q:q.q,img:q.img,options:q.options,oimg:q.oimg,answer:q.a,explanation:q.e,qidx:i},{id:'gq'+i,rev:true,pick:q.my,badge:`${q.my==null?'<span class="st">Skipped</span>':q.my===q.a?'<span class="st ok">Correct</span>':'<span class="st err">Wrong</span>'}<span class="tag">${esc3(qbSub(q.s))}</span>`})).join(''):'<div class="card empty"><b>Nothing here</b></div>'}`}}}
async function openGenRes(id){if(!qbUid(id))return;GR=null;GRF='all';push(genResView());let r=null;try{r=await rpc('cbt_gen_result',{p_id:id})}catch(e){}
  if(!r||!r.ok){if(r&&r.error==='not_done'){back();unwind(()=>genStart(id));return}back();toast3(qbErr(r));return}GR=r;$('#scrS').textContent=r.test.title;redraw()}
A.genRes=el=>openGenRes(el.dataset.id);A.grF=el=>{GRF=el.dataset.v;qbKeep()};
/* classic addresses that open these pages in the new design */
const V3H=[[/^#\/qb(\/go)?$/,()=>openQB()],[/^#\/gen$/,()=>openGen()],[/^#\/gen\/new$/,()=>openGenNew()],[/^#\/gen\/r\/([0-9a-f-]{36})$/,m=>openGenRes(m[1])]];

/* ================= PYQ ANALYZER (v93) =================
   Exam → subject → chapter analysis → practice. Data: cbt_pyq_summary (counts for every chapter, open to every
   student), cbt_pyq_chapter (one chapter's questions; plan-checked, free chapters always open), cbt_pyq_attempt /
   cbt_pyq_mark / cbt_pyq_progress (the student's own answers, bookmarks and "to revise", synced to the account),
   cbt_pyq_questions (revision lists), cbt_pyq_practice (smart practice, real PYQs only), cbt_pyq_report.
   Uses the classic state PQ and helpers pqAgg, pqChap, pqSubj (app11.js). With an older server (before
   supabase_v93_pyq_analyzer.sql) it still works: progress then stays on this phone. */
const PX={ch:{},free:[],acc:null,v93:false,at:0,busy:null,fail:false};
const PG={m:null,at:0,busy:null,local:false,who:''};
const PQV={q:'',help:lsGet('cbt_pq3_help',1)};
const PQCOL=['#6d5bd0','#0f8fd1','#14966b','#d08a12','#d14848','#9b5bd0','#0f9d93'];
const SUBIC={phy:'atom',chem:'flask',bio:'leaf'};
const pqWho=()=>(typeof AUTH!=='undefined'&&AUTH&&AUTH.mobile)||'';
const pqPl=(n,w)=>`${fmtN(n)} ${w}${n===1?'':'s'}`;
const pqInfo=m=>`<button class="pq4-i" data-a="toast" data-m="${esc3(m)}" aria-label="What does this mean?">${ic('info',14)}</button>`;
/* readable maths: x^2, x^{-1}, H_2O, v_{max} → superscript / subscript (after escaping, so no HTML gets in) */
const pqTx=s=>esc3(s||'').replace(/\^\{([^}<]{1,12})\}/g,'<sup>$1</sup>').replace(/\^(-?[0-9]{1,3}|[a-zA-Z+\-])(?![a-zA-Z0-9])/g,'<sup>$1</sup>')
  .replace(/_\{([^}<]{1,12})\}/g,'<sub>$1</sub>').replace(/([A-Za-z)\]])_([0-9]{1,3})(?![0-9])/g,'$1<sub>$2</sub>').replace(/-&gt;/g,'→').replace(/&lt;-/g,'←').replace(/\bsqrt\(/g,'√(');

/* ---------- data ---------- */
function pqLoad3(force){
  if(PX.busy)return PX.busy;
  if(PQ.sum&&!force&&Date.now()-PX.at<300000)return Promise.resolve();
  if(!PQ.sum){const c=lsGet('cbt_pq_sum_'+PQ.exam+'_3',null);if(c&&Array.isArray(c.rows)){PQ.sum=c.rows;PX.ch=c.ch||{};PX.free=c.free||[]}}
  PX.busy=rpc('cbt_pyq_summary',{p_exam:PQ.exam}).then(r=>{
    if(r&&r.ok){PQ.sum=r.rows||[];PQ.sumT=Date.now();PX.ch=r.ch||{};PX.free=r.free||[];PX.acc=r.acc||null;PX.v93=!!r.v93;PX.at=Date.now();PX.fail=false;PQ.err=false;lsSet('cbt_pq_sum_'+PQ.exam+'_3',{rows:PQ.sum,ch:PX.ch,free:PX.free})}
    else{if(!PQ.sum)PQ.sum=[];PQ.err=!!(r&&r.status===404);PX.fail=!PQ.err}
  }).catch(()=>{if(!PQ.sum)PQ.sum=[];PX.fail=true}).finally(()=>{PX.busy=null});
  return PX.busy}
const pgKey=()=>'cbt_pq_prog_'+pqWho();
function pgLoad(force){const who=pqWho();if(PG.who!==who){PG.m=null;PG.who=who;force=true}
  if(PG.busy)return PG.busy;if(PG.m&&!force&&Date.now()-PG.at<120000)return Promise.resolve();
  PG.busy=rpc('cbt_pyq_progress',{p_exam:PQ.exam}).then(r=>{
    if(r&&r.ok){const m={};(r.items||[]).forEach(a=>{m[a[0]]={s:a[1],ch:a[2],c:a[3],ok:a[4],t:a[5],bm:!!a[6],rev:!!a[7],at:+a[8]||0}});PG.m=m;PG.local=false;PG.at=Date.now()}
    else if(r&&r.status===404){PG.local=true;PG.m=lsGet(pgKey(),{});PG.at=Date.now()}
    else if(!PG.m)PG.m={};
  }).catch(()=>{if(!PG.m)PG.m={}}).finally(()=>{PG.busy=null});
  return PG.busy}
const pgSave=()=>{if(PG.local)lsSet(pgKey(),PG.m)};
const pgGet=id=>(PG.m&&PG.m[id])||null;
const pgSet=(q,o)=>{if(!PG.m)PG.m={};const X=pqChap(q.c||PQ.cid);const p=PG.m[q.id]||(PG.m[q.id]={s:q.s||(X?X.s.id:''),ch:q.c||PQ.cid||'',c:null,ok:null,t:0,bm:false,rev:false,at:0});Object.assign(p,o);pgSave();return p};
function pgStats(){const S={at:0,ok:0,wr:0,bm:0,rev:0,sub:{},ch:{}};const M=PG.m||{};
  for(const id in M){const p=M[id];if(p.bm)S.bm++;if(p.rev)S.rev++;if(p.c==null)continue;S.at++;if(p.ok)S.ok++;else S.wr++;
    const s=S.sub[p.s]||(S.sub[p.s]={a:0,o:0});s.a++;if(p.ok)s.o++;
    const c=S.ch[p.ch]||(S.ch[p.ch]={a:0,o:0,at:0});c.a++;if(p.ok)c.o++;c.at=Math.max(c.at,p.at||0)}
  return S}
const pqAcc=(o,a)=>a?Math.round(o*100/a):0;
/* Strong 75%+ right, Improving 50–74%, Needs practice below 50% (at least 3 answered) */
const pqLvl=c=>!c||c.a<3?null:pqAcc(c.o,c.a)>=75?['ok','Strong']:pqAcc(c.o,c.a)>=50?['mid','Improving']:['bad','Needs practice'];
const pqLvlTag=c=>{const l=pqLvl(c);return l?`<span class="pq4-lv ${l[0]}">${l[1]}</span>`:''};

/* ---------- access (plans) ---------- */
const pqLocked=cid=>!!(PX.acc&&PX.acc.open===false&&!PX.free.includes(cid));
const pqNeed=()=>{const f=plFeat('pyq');return (f&&f.need)||'ultra'};
function pqPlanCard(){if(!PX.acc||PX.acc.open!==false)return '';const n=PX.free.length,nd=plName(pqNeed());
  return `<section class="card pq4-pl"><span class="lk3i" style="width:44px;height:44px;border-radius:14px;margin:0">${ic('crown',20)}</span><div><b>${n?`${n} chapter${n===1?' is':'s are'} free to practise`:'Analysis is free for you'}</b><small>All chapter analysis, trends and weightage are open. ${esc3(nd)} unlocks every chapter's questions.</small></div><button class="btn gold sm" data-a="lbrUp" data-k="${esc3(pqNeed())}">${ic('crown',14)}${esc3(nd)}</button></section>`}

/* ---------- numbers ---------- */
function pqYearSpan(){const have=new Set((PQ.sum||[]).map(r=>+r[3]).filter(Boolean));const pl=((PYQ_SYL[PQ.exam]||{}).papers||[]).map(pqYear).filter(Boolean);
  const lo=Math.min(2002,...have),hi=Math.max(...pl,...have,2002);const Y=[];for(let y=lo;y<=hi;y++)Y.push(y);return {Y,have}}
function pqSubPapers(sid){const s=new Set();(PQ.sum||[]).forEach(r=>{if(!sid||r[0]===sid)s.add(r[4])});return s.size}
const pqDiff=cid=>{const x=PX.ch[cid];if(!x)return null;const e=+x[0],m=+x[1],h=+x[2];
  if(e+m+h>=3)return h>=m&&h>=e?'hard':m>=e?'medium':'easy';const t=+x[7],r=+x[8];if(t>=30){const a=r/t;return a>=.7?'easy':a>=.45?'medium':'hard'}return null};
const DIFN={easy:'Easy',medium:'Medium',hard:'Hard'};
const pqDiffTag=cid=>{const d=pqDiff(cid);return d?`<span class="pq4-df d-${d}">${DIFN[d]}</span>`:''};
function pqWts(chs){const t=chs.map(x=>x.o?x.o.n:0).filter(Boolean).sort((a,b)=>b-a);return {hi:t[Math.floor(t.length*.25)]||1,lo:t[Math.floor(t.length*.7)]||0}}
const pqWtTag=(n,W)=>!n?'':n>=W.hi?'<span class="pq4-wt h">High weightage</span>':n>W.lo?'<span class="pq4-wt m">Medium</span>':'<span class="pq4-wt l">Low</span>';
const pqSyl=(c,q)=>{const s=q&&q.sy;if(s)return s;return c&&c.old?'removed':'current'};
const SYLN={current:'In current syllabus',partial:'Partly in syllabus',removed:'Not in current syllabus'};
/* numerical or conceptual: the admin's tag when there is one, else a careful guess from the text */
const pqIsNum=q=>q.ty?q.ty==='numerical':/\b(calculate|find the value|how much|how many|what is the (value|magnitude)|ratio of)\b/i.test(q.q||'')||((q.o||[]).filter(o=>/^\s*[-+]?[0-9.]+\s*(×|x)?\s*10?/.test(String(o||''))).length>=3);

/* ================= 1. HOME ================= */
function pqChRow(c,o,W,showSub){const lk=pqLocked(c.id),ys=o?Object.keys(o.y).length:0;
  return `<button class="pq4-r" data-a="pqCh" data-id="${esc3(c.id)}"><span class="pq4-rt"><b>${esc3(c.name)}</b><small>${showSub?`${esc3(pqChap(c.id).s.name)} · `:''}${o?`${pqPl(o.n,'question')} · ${pqPl(ys,'year')}`:'No questions added yet'}</small>
    <span class="pq4-tg">${pqWtTag(o&&o.n,W)}${pqDiffTag(c.id)}${c.old?'<span class="pq4-old">Not in current syllabus</span>':''}</span></span>${lk?`<span class="pq4-lk" aria-label="Locked">${ic('lock',15)}</span>`:''}${ic('right',16)}</button>`}
function pqRanges(L){const o=[];let a=null,b=null;L.forEach(y=>{if(a===null){a=b=y}else if(y===b+1)b=y;else{o.push(a===b?a:a+'–'+b);a=b=y}});if(a!==null)o.push(a===b?a:a+'–'+b);return o.join(', ')}
/* search: any chapter or topic of any subject of the exam */
function pqSearchList(){const E=PYQ_SYL[PQ.exam],A=pqAgg(),q=PQV.q.trim().toLowerCase();if(!q)return '';
  const hits=[];E.subjects.forEach(s=>s.chapters.forEach(c=>{const tp=c.topics.filter(t=>t.name.toLowerCase().includes(q));if(c.name.toLowerCase().includes(q)||tp.length)hits.push({c,o:A.ch[c.id],tp})}));
  const W=pqWts(hits);
  return hits.length?`<p class="gh">${hits.length} chapter${hits.length===1?'':'s'} found</p><div class="card pq4-l">${hits.map(x=>pqChRow(x.c,x.o,W,1)).join('')}</div>`
    :`<div class="card empty"><span class="ti">${ic('search',22)}</span><b>No chapter found</b><p>Try a shorter word, like “motion”, “cell” or “bond”.</p></div>`}
const pqSearchBox=()=>`<label class="sbox pq4-s">${ic('search',18)}<input id="pq4q" type="search" autocomplete="off" placeholder="Search any chapter or topic" value="${esc3(PQV.q)}" aria-label="Search chapters"><button class="clr" id="pq4qx" data-a="pqQx" aria-label="Clear search"${PQV.q?'':' hidden'}>${ic('x',16)}</button></label>`;
const pqSearchAfter=()=>{const i=$('#pq4q');if(i)i.addEventListener('input',()=>{PQV.q=i.value;const b=$('#pq4L');if(b){b.innerHTML=pqSearchList();b.hidden=!PQV.q.trim()}const r=$('#pq4R');if(r)r.hidden=!!PQV.q.trim();const x=$('#pq4qx');if(x)x.hidden=!PQV.q})};
const PQEX=['NEET','JEE','JEEA'];   // the exams shown on the first page
const EXSUB={NEET:'Physics · Chemistry · Biology',JEE:'Physics · Chemistry · Maths',JEEA:'Physics · Chemistry · Maths'};
function pqCover(){const A=pqAgg(),total=(PQ.sum||[]).reduce((a,r)=>a+r[5],0),{Y,have}=pqYearSpan(),hv=[...have].sort((a,b)=>a-b);return {A,total,Y,have,hv,miss:Y.filter(y=>!have.has(y))}}
const pqGap=C=>C.miss.length&&C.total?`<details class="card p pq4-gap"><summary>${ic('info',15)} Data coverage: ${C.hv.length} of ${C.Y.length} years added</summary><p>We only show real papers. Years not added yet: <b>${pqRanges(C.miss)}</b>. Their numbers appear when the papers are added.</p></details>`:'';

/* ================= 1. HOME: how much data + choose the exam ================= */
function pyqView(){return {t:'PYQ Analyzer',s:'Previous year questions',key:'pyq',html:()=>{
  if(!PQ.sum)return '<div class="card sk" style="height:220px"></div><div class="card sk" style="height:110px"></div><div class="card sk" style="height:110px"></div>';
  const C=pqCover(),E=PYQ_SYL;
  return `<section class="mkh pq4-hero"><div class="mkh-top"><div><small>PYQ ANALYZER</small><b>${C.hv.length}</b><span>${C.hv.length===1?'year':'years'} of real papers${C.hv.length?` · ${C.hv[0]}–${C.hv[C.hv.length-1]}`:''}</span></div><span class="ti qbic">${ic('pyq',30)}</span></div>
     <div class="mkh-st"><div><b>${fmtN(C.total)}</b><small>Questions</small></div><div><b>${C.A.papers.size}</b><small>Papers</small></div><div><b>${(PYQ_SYL.NEET.subjects||[]).reduce((a,s)=>a+s.chapters.length,0)}</b><small>Chapters</small></div></div>
     <p class="pq4-hp">See which chapters come most, year by year, and practise the real questions.</p></section>
   ${PQ.err?'<div class="card empty"><b>Being set up</b><p>PYQ data is being added. Please check back soon.</p></div>':''}
   ${PX.fail&&!C.total?`<div class="card empty"><span class="ti">${ic('wifiOff',22)}</span><b>Could not load</b><p>Check your internet and try again.</p><button class="btn sm" data-a="pqRe">Try again</button></div>`:''}
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Choose your exam</h2></div>
    <div class="pq4-ex">${PQEX.filter(k=>E[k]).map(k=>{const x=E[k],on=!x.soon;return `<button class="card${on?'':' soon'}" ${on?`data-a="pqEx" data-v="${k}"`:'disabled'}><span class="pq4-exi">${esc3(x.name.replace(/ \(.*/,'').replace('JEE Advanced','JEE Adv'))}</span><span class="pq4-rt"><b>${esc3(x.name)}</b><small>${EXSUB[k]||''}</small>${on&&k==='NEET'?`<small class="pq4-exn">${fmtN(C.total)} questions · ${C.A.papers.size} papers</small>`:''}</span>${on?ic('right',18):'<span class="badge pro">Coming soon</span>'}</button>`}).join('')}</div></section>
   ${pqGap(C)}`}}}
async function openPyq(exam){closeLayer();if(exam&&PYQ_SYL[exam]&&!PYQ_SYL[exam].soon){PQ.exam=exam;return openPyqExam(exam)}
  if(!(top()&&top().key==='pyq'))push(pyqView());else redraw();
  planMine().catch(()=>{});pgLoad().catch(()=>{});await pqLoad3().catch(()=>{});if(top()&&top().key==='pyq')qbKeep()}
A.pyqOpen=()=>openPyq();
A.pqRe=()=>{pqLoad3(true).then(()=>{if(top())qbKeep()});};

/* ================= 2. EXAM (NEET): subjects + your practice ================= */
function pyqExamView(){return {get t(){return (PYQ_SYL[PQ.exam]||{}).name||'PYQ'},s:'Choose a subject',key:'pyqe',after:pqSearchAfter,html:()=>{
  if(!PQ.sum)return '<div class="card sk" style="height:180px"></div><div class="card sk" style="height:260px"></div>';
  const C=pqCover(),E=PYQ_SYL[PQ.exam],A=C.A,st=pgStats(),last=Object.entries(st.ch).sort((a,b)=>b[1].at-a[1].at)[0],lastC=last&&pqChap(last[0]);
  const order=['bio','chem','phy'],subs=order.map(id=>E.subjects.find(s=>s.id===id)).filter(Boolean);
  return `<section class="mkh pq4-hero"><div class="mkh-top"><div><small>${esc3(E.name)} · PYQ</small><b>${fmtN(C.total)}</b><span>real questions from ${pqPl(A.papers.size,'paper')}${C.hv.length?` · ${C.hv[0]}–${C.hv[C.hv.length-1]}`:''}</span></div><span class="ti qbic">${ic('pyq',30)}</span></div></section>
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Subjects</h2></div>
    <div class="pq4-sj">${subs.map(s=>{const n=A.sub[s.id]||0,top=s.chapters.map(c=>({c,o:A.ch[c.id]})).filter(x=>x.o).sort((a,b)=>b.o.n-a.o.n)[0],me=st.sub[s.id];
      return `<button class="card pq4-sjc s-${s.id}" data-a="pqSub" data-v="${s.id}"><span class="ti g">${ic(SUBIC[s.id]||'book',22)}</span><span class="pq4-rt"><b>${esc3(s.name)}</b><small>${pqPl(n,'question')} · ${s.chapters.length} chapters</small>${top?`<small>Most asked: ${esc3(top.c.name)}</small>`:''}${me&&me.a?`<small class="pq4-sjm">You: ${pqAcc(me.o,me.a)}% right</small>`:''}</span>${ic('right',18)}</button>`}).join('')}</div></section>
   ${PQV.help?`<section class="card p pq4-help"><div class="sh" style="margin:0"><h2>How to use</h2><button class="lnk" data-a="pqHelpX">Got it</button></div>
     <ol><li><b>Pick a subject</b>, then Class 11 or Class 12.</li><li><b>Open a chapter</b> to see how often it comes and its important topics.</li><li><b>Practise</b> the real questions with solutions.</li></ol></section>`:''}
   ${pqSearchBox()}<div id="pq4L" class="stack" style="gap:10px"${PQV.q.trim()?'':' hidden'}>${pqSearchList()}</div>
   <div id="pq4R" class="stack" style="gap:var(--gap)"${PQV.q.trim()?' hidden':''}>
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Your practice</h2><span class="aside">${st.at?`${fmtN(st.at)} answered · ${pqAcc(st.ok,st.at)}% right`:'Saved to your account'}</span></div>
    ${lastC?`<button class="card pq4-cont" data-a="pqCh" data-id="${esc3(lastC.c.id)}"><span class="ti g">${ic('play',18)}</span><span><small>Continue where you left off</small><b>${esc3(lastC.c.name)}</b></span>${ic('right',18)}</button>`:''}
    <div class="pq4-qa">
     <button class="card" data-a="pqGen"><span class="ti g">${ic('target',20)}</span><b>Smart practice</b><small>Make your own set</small></button>
     <button class="card" data-a="pqMe"><span class="ti g">${ic('chart',20)}</span><b>My performance</b><small>${st.at?`${pqAcc(st.ok,st.at)}% right · ${fmtN(st.at)} done`:'Start practising'}</small></button>
     <button class="card" data-a="pqRev" data-k="wrong"><span class="ti g">${ic('redo',20)}</span><b>Wrong answers</b><small>${st.wr?`${fmtN(st.wr)} to fix`:'None yet'}</small></button>
     <button class="card" data-a="pqRev" data-k="bm"><span class="ti g">${ic('bookmark',20)}</span><b>Saved questions</b><small>${st.bm?`${fmtN(st.bm)} saved`:'None yet'}</small></button></div></section>
   ${pqPlanCard()}${pqGap(C)}</div>`}}}
async function openPyqExam(k){if(k&&PYQ_SYL[k]&&!PYQ_SYL[k].soon&&PQ.exam!==k){PQ.exam=k;PQ.sum=null;PQ.ch={};PX.at=0}PQV.q='';
  push(pyqExamView());planMine().catch(()=>{});
  await Promise.all([pqLoad3(),pgLoad()]).catch(()=>{});if(top()&&top().key==='pyqe')qbKeep()}
A.pqEx=el=>openPyqExam(el.dataset.v);
A.pqQx=()=>{PQV.q='';const i=$('#pq4q');if(i){i.value='';i.focus()}const b=$('#pq4L');if(b){b.innerHTML='';b.hidden=true}const r=$('#pq4R');if(r)r.hidden=false;const x=$('#pq4qx');if(x)x.hidden=true};
A.pqHelpX=()=>{PQV.help=0;lsSet('cbt_pq3_help',0);qbKeep()};

/* ================= 3. SUBJECT: Class 11 / 12, units (Biology) or chapters ================= */
const PQU={open:lsGet('cbt_pq3_units',{})};
function pyqSubView(){return {get t(){return pqSubj().name},get s(){return (PYQ_SYL[PQ.exam]||{}).name||''},key:'pyqs',html:()=>{
  if(!PQ.sum)return '<div class="card sk" style="height:160px"></div><div class="card sk" style="height:320px"></div>';
  const A=pqAgg(),S=pqSubj(),cls=PQ.cls||11,chs=S.chapters.filter(c=>c.cls===cls).map(c=>({c,o:A.ch[c.id]})),W=pqWts(S.chapters.map(c=>({c,o:A.ch[c.id]})));
  const n=x=>x.reduce((a,y)=>a+(y.o?y.o.n:0),0),nc=k=>n(S.chapters.filter(c=>c.cls===k).map(c=>({o:A.ch[c.id]})));
  const top=chs.filter(x=>x.o).sort((a,b)=>b.o.n-a.o.n).slice(0,5),tmx=Math.max(1,...top.map(x=>x.o.n));
  const U=((window.PYQ_UNITS||{})[S.id]||[]).map((u,i)=>({no:i+1,cls:u[0],name:u[1],ids:u[2]})).filter(u=>u.cls===cls);
  let list;
  if(PQ.sort==='most')list=`<div class="card pq4-l">${[...chs].sort((a,b)=>(b.o?b.o.n:0)-(a.o?a.o.n:0)).map(x=>pqChRow(x.c,x.o,W)).join('')}</div>`;
  else if(U.length)list=U.map(u=>{const L=u.ids.map(id=>S.chapters.find(c=>c.id===id)).filter(Boolean).map(c=>({c,o:A.ch[c.id]})),k=S.id+'-'+u.no,op=!!PQU.open[k],q=n(L),act=L.filter(x=>!x.c.old).length;
    return `<section class="card pq4-u${op?' open':''}"><button class="pq4-uh" data-a="pqUnit" data-k="${k}" aria-expanded="${op}"><span class="pq4-un">${u.no}</span><span class="pq4-rt"><small>Unit ${u.no}</small><b>${esc3(u.name)}</b><small>${act} chapter${act===1?'':'s'}${L.length>act?` (+${L.length-act} removed)`:''} · ${pqPl(q,'question')}</small></span><span class="pq4-uc">${ic('down',18)}</span></button>
      ${op?`<div class="pq4-ub">${L.map(x=>pqChRow(x.c,x.o,W)).join('')}</div>`:''}</section>`}).join('');
  else list=`<div class="card pq4-l">${chs.map(x=>pqChRow(x.c,x.o,W)).join('')}</div>`;
  return `<section class="mkh pq4-hero"><div class="mkh-top"><div><small>${esc3((PYQ_SYL[PQ.exam]||{}).name||'')} · ${esc3(S.name).toUpperCase()}</small><b>${fmtN(A.sub[S.id]||0)}</b><span>questions · ${S.chapters.length} chapters</span></div><span class="ti qbic">${ic(SUBIC[S.id]||'book',30)}</span></div>
     <div class="pq4-cl">${[11,12].map(k=>`<button class="${cls===k?'on':''}" data-a="pqCls" data-v="${k}" aria-pressed="${cls===k}"><b>Class ${k}</b><small>${pqPl(nc(k),'question')}</small></button>`).join('')}</div></section>
   ${top.length?`<section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Most asked in Class ${cls}</h2>${pqInfo('Chapters with the most questions in all the papers we have. High weightage = asked a lot.')}</div>
     <div class="card p pq4-top">${top.map((x,i)=>{const ys=Object.keys(x.o.y).length;return `<button data-a="pqCh" data-id="${esc3(x.c.id)}"><span class="pqt3-n">${i+1}</span><span class="pqt3-b"><b>${esc3(x.c.name)}</b><small>${pqPl(x.o.n,'question')} · ${pqPl(ys,'year')}</small><span class="bar"><i style="--p:${(x.o.n/tmx).toFixed(3)}"></i></span></span><span class="pq4-tg col">${pqWtTag(x.o.n,W)}${pqDiffTag(x.c.id)}</span></button>`}).join('')}</div></section>`:''}
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0;align-items:center"><h2>${U.length&&PQ.sort!=='most'?'Units':'Chapters'}</h2><div class="seg pqs3"><button class="${PQ.sort!=='most'?'on':''}" data-a="pqSort" data-v="ncert">${U.length?'By unit':'NCERT order'}</button><button class="${PQ.sort==='most'?'on':''}" data-a="pqSort" data-v="most">Most asked</button></div></div>
    ${list}</section>`}}}
async function openPyqSub(sid){PQ.sub=sid;lsSet('cbt_pq_sub',sid);PQ.cls=+lsGet('cbt_pq3_cls_'+sid,11)||11;
  if(window.PYQ_UNITS&&PYQ_UNITS[sid]&&!Object.keys(PQU.open).some(k=>k.startsWith(sid+'-'))){PQU.open[sid+'-1']=1;PQU.open[sid+'-6']=1}
  push(pyqSubView());if(!PQ.sum){await pqLoad3().catch(()=>{});if(top()&&top().key==='pyqs')qbKeep()}}
A.pqSub=el=>openPyqSub(el.dataset.v);
A.pqCls=el=>{PQ.cls=+el.dataset.v;lsSet('cbt_pq3_cls_'+PQ.sub,PQ.cls);qbKeep()};
A.pqUnit=el=>{const k=el.dataset.k;if(PQU.open[k])delete PQU.open[k];else PQU.open[k]=1;lsSet('cbt_pq3_units',PQU.open);qbKeep()};
A.pqSort=el=>{PQ.sort=el.dataset.v;qbKeep()};
A.pqCh=el=>openPyqCh(el.dataset.id);

/* ================= 2. CHAPTER ANALYSIS ================= */
let PQC=null;
const PQF0=()=>({t:'',y:'',rep:0,st:'',q:''});
function pqChStats(X){const A=pqAgg(),o=A.ch[X.c.id]||{n:0,y:{},t:{},p:new Set()},L=PQ.ch[X.c.id];
  const papers=pqSubPapers(X.s.id),ys=Object.keys(o.y).map(Number).sort((a,b)=>a-b);
  const rep=L?new Set(L.filter(q=>q.rep&&q.rep.length>1).map(q=>q.k)).size:(PX.ch[X.c.id]?+PX.ch[X.c.id][6]||0:null);
  return {o,L,papers,ys,rep,avg:papers?(o.n/papers):0}}
function pqYearChart(X,o){const {Y,have}=pqYearSpan(),span=PQ.span||'10',hi=Y[Y.length-1],Yv=span==='all'?Y:Y.filter(y=>y>hi-(+span)),mx=Math.max(1,...Yv.map(y=>o.y[y]||0)),f=PQ.f;
  const sel=f.y?`<b>${f.y}</b>: ${have.has(+f.y)?pqPl(o.y[f.y]||0,'question'):'paper not added yet'}`:'Tap a bar to see that year';
  return `<section class="stack" style="gap:10px"><div class="sh" style="margin:0;align-items:center"><h2>Year-wise questions</h2><div class="seg pqs3">${[['5','5 yrs'],['10','10 yrs'],['all','All']].map(([k,t])=>`<button class="${span===k?'on':''}" data-a="pqSpan" data-v="${k}">${t}</button>`).join('')}</div></div>
   <div class="card p"><div class="pq4-y${Yv.length>14?' many':''}" role="group" aria-label="Questions asked each year">${Yv.map(y=>{const n=o.y[y]||0,g=!have.has(y);
     return `<button class="${f.y==y?'on':''}${n?'':' z'}${g?' gap':''}" data-a="pqYr" data-v="${y}" aria-label="${y}: ${g?'paper not added':pqPl(n,'question')}"><b>${g?'':n||'0'}</b><i style="--h:${n?Math.max(.08,n/mx).toFixed(2):g?.22:.03}"></i><span>${Yv.length>14?"'"+String(y).slice(2):y}</span></button>`}).join('')}</div>
    <p class="pq4-yt">${sel}</p><div class="pq4-lg"><span><i></i>Questions asked</span><span><i class="z"></i>None that year</span><span><i class="g"></i>Paper not added</span></div></div></section>`}
function pqInsights(X,st){const c=X.c,o=st.o,L=st.L,tl=Object.entries(o.t).sort((a,b)=>b[1]-a[1]),rows=[];
  if(tl.length)rows.push(['target',`Most asked topic: <b>${esc3(tl[0][0])}</b>`,`${pqPl(tl[0][1],'question')}, ${pqAcc(tl[0][1],o.n)}% of this chapter`]);
  const ys=st.ys,rec=ys.slice(-3);
  if(rec.length){const rt=new Set();(PQ.sum||[]).forEach(r=>{if(r[1]===c.id&&rec.includes(+r[3]))rt.add(r[2]||'Other')});rows.push(['cal',`Asked recently in <b>${rec.join(', ')}</b>`,`Topics: ${esc3([...rt].slice(0,4).join(', '))}`])}
  if(ys.length){const {have}=pqYearSpan(),cnt=[...have].length;rows.push(['chart',`Came in <b>${ys.length} of ${cnt}</b> papers' years`,ys.length>=cnt*.7?'Almost every year — very important':ys.length>=cnt*.4?'Comes often':'Comes now and then'])}
  if(st.rep)rows.push(['swap',`<b>${st.rep}</b> question${st.rep===1?' was':'s were'} asked again`,'Same question in more than one paper']);
  if(L&&L.length){const nu=L.filter(pqIsNum).length,co=L.length-nu,tagged=L.some(q=>q.ty);
    rows.push(['calc',`Numerical <b>${pqAcc(nu,L.length)}%</b> · Theory <b>${pqAcc(co,L.length)}%</b>`,`${nu} numerical, ${co} theory questions${tagged?'':' (estimated from the question text)'}`]);
    const fm=[...new Set(L.map(q=>q.fm).filter(Boolean))].slice(0,4);
    if(fm.length)rows.push(['sigma','Important formulas',fm.map(f=>`<span class="pq4-fm">${pqTx(f)}</span>`).join('')]);
    const cn={};L.forEach(q=>{if(q.cn)cn[q.cn]=(cn[q.cn]||0)+1});const cl=Object.entries(cn).sort((a,b)=>b[1]-a[1]).slice(0,4);
    if(cl.length)rows.push(['mind','Most asked concepts',esc3(cl.map(x=>x[0]+(x[1]>1?` (${x[1]})`:'')).join(', '))])}
  if(!rows.length)return '';
  return `<section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Key insights</h2></div><div class="card pq4-in">${rows.map(r=>`<div><span class="ti g">${ic(r[0],17)}</span><span><b>${r[1]}</b><small>${r[2]}</small></span></div>`).join('')}</div></section>`}
function pqQRow(q,i){const p=pgGet(q.id),stt=p&&p.c!=null?(p.ok?'ok':'bad'):'';
  return `<button class="card pq4-qr" data-a="pqPlayAt" data-i="${i}"><span class="pq4-qh"><span class="tag">${esc3(q.p)}${q.n?' · Q'+q.n:''}</span>${q.rep&&q.rep.length>1?`<span class="st gold">Asked ${q.rep.length}×</span>`:''}${p&&p.bm?`<span class="pq4-bmi">${ic('bookmark',13)}</span>`:''}<span class="pq4-dot ${stt}" aria-label="${stt==='ok'?'Answered right':stt==='bad'?'Answered wrong':'Not tried'}"></span></span>
    <span class="pq4-qt">${pqTx(q.q)}</span><small>${esc3(q.t||'Other')}</small></button>`}
function pqShown(L){const f=PQ.f,w=(f.q||'').trim().toLowerCase();
  return L.filter(q=>{const p=pgGet(q.id);return (!f.t||(q.t||'Other')===f.t)&&(!f.y||q.y==f.y)&&(!f.rep||(q.rep&&q.rep.length>1))
    &&(!f.st||(f.st==='new'?!(p&&p.c!=null):f.st==='wrong'?p&&p.c!=null&&!p.ok:f.st==='right'?p&&p.ok:f.st==='bm'?p&&p.bm:true))&&(!w||String(q.q||'').toLowerCase().includes(w))})}
function pqChQs(X,st){const L=st.L,f=PQ.f;
  if(pqLocked(X.c.id))return `<section class="card pq4-lock"><span class="lk3i">${ic('lock',24)}</span><b>Questions of this chapter are locked</b><p>You can see the full analysis above. ${esc3(plName(pqNeed()))} unlocks the ${pqPl(st.o.n,'question')} of this chapter for practice.</p>
    <button class="btn gold blk" data-a="lbrUp" data-k="${esc3(pqNeed())}">${ic('crown',16)}Unlock with ${esc3(plName(pqNeed()))}</button>${PX.free.length?`<button class="btn ghost blk" data-a="pqFree">See the free chapters</button>`:''}</section>`;
  if(!L)return st.o.n?'<div class="card sk" style="height:220px"></div>':'';
  if(!L.length)return '';
  const shown=pqShown(L),lim=PQ.lim||20,tl=[...new Set(L.map(q=>q.t||'Other'))],ys=[...new Set(L.map(q=>q.y))].sort((a,b)=>b-a),act=[];
  if(f.t)act.push(['t',f.t]);if(f.y)act.push(['y',String(f.y)]);if(f.rep)act.push(['rep','Repeated']);if(f.st)act.push(['st',{new:'Not tried',wrong:'Wrong',right:'Right',bm:'Saved'}[f.st]]);if(f.q)act.push(['q','“'+f.q+'”']);
  return `<section class="stack" id="pq4qs" style="gap:10px"><div class="sh" style="margin:0"><h2>Questions</h2><span class="aside">${shown.length} of ${L.length}</span></div>
   <label class="sbox pq4-s">${ic('search',18)}<input id="pq4qq" type="search" autocomplete="off" placeholder="Search questions in this chapter" value="${esc3(f.q)}" aria-label="Search questions"></label>
   <div class="pq4-fl"><select data-k="t" aria-label="Topic"><option value="">All topics</option>${tl.map(t=>`<option ${f.t===t?'selected':''} value="${esc3(t)}">${esc3(t)}</option>`).join('')}</select>
    <select data-k="y" aria-label="Year"><option value="">All years</option>${ys.map(y=>`<option ${f.y==y?'selected':''}>${y}</option>`).join('')}</select>
    <select data-k="st" aria-label="Status"><option value="">All questions</option>${[['new','Not tried'],['wrong','Got wrong'],['right','Got right'],['bm','Saved']].map(([k,t])=>`<option value="${k}" ${f.st===k?'selected':''}>${t}</option>`).join('')}</select>
    <button class="chip4${f.rep?' on':''}" data-a="pqRep">Repeated</button></div>
   ${act.length?`<div class="pq4-act"><span>Filters:</span>${act.map(([k,t])=>`<button data-a="pqFx" data-k="${k}">${esc3(t)}${ic('x',12)}</button>`).join('')}<button class="lnk" data-a="pqFx" data-k="all">Clear all</button></div>`:''}
   ${shown.length?`<button class="btn gold blk" data-a="pqPlayAt" data-i="0">${ic('play',16)}Practise ${shown.length===L.length?'all':'these'} ${shown.length}</button>`+shown.slice(0,lim).map(pqQRow).join('')+(shown.length>lim?`<button class="btn ghost" data-a="pqMore">Show more (${shown.length-lim} left)</button>`:'')
     :'<div class="card empty"><b>No questions here</b><p>No question matches these filters.</p><button class="btn sm ghost" data-a="pqFx" data-k="all">Clear filters</button></div>'}</section>`}
function pyqChView(){return {get t(){return PQC?PQC.c.name:'Chapter'},get s(){return PQC?`Class ${PQC.c.cls} · ${PQC.s.name}`:''},key:'pyqc',
 after:()=>{const yc=$('.pq4-y');if(yc)yc.scrollLeft=yc.scrollWidth;const i=$('#pq4qq');if(i){let tm=0;i.addEventListener('input',()=>{clearTimeout(tm);tm=setTimeout(()=>{PQ.f.q=i.value;PQ.lim=20;const p=i.selectionStart;qbKeep();const j=$('#pq4qq');if(j){j.focus();try{j.setSelectionRange(p,p)}catch(e){}}},250)})}
   root.querySelectorAll('.pq4-fl select').forEach(s=>s.addEventListener('change',()=>{PQ.f[s.dataset.k]=s.value;PQ.lim=20;qbKeep()}))},
 html:()=>{const X=PQC;if(!X)return '';if(!PQ.sum)return '<div class="card sk" style="height:200px"></div><div class="card sk" style="height:220px"></div>';
  const c=X.c,st=pqChStats(X),o=st.o,lk=pqLocked(c.id),sy=pqSyl(c),me=pgStats().ch[c.id];
  const tl=Object.entries(o.t).sort((a,b)=>b[1]-a[1]),tmx=Math.max(1,...tl.map(x=>x[1])),allT=c.topics.map(t=>t.name).filter(n=>!o.t[n]);
  const yl=st.ys.length?st.ys[st.ys.length-1]:null;
  return `<section class="mkh pq4-hero"><div class="mkh-top"><div><small>CHAPTER ANALYSIS</small><b class="pq4-cn">${esc3(c.name)}</b><span>${yl?`Last asked in ${yl}`:'Not asked in the papers added so far'}</span></div></div>
    <div class="pq4-hb"><span class="pq4-sy s-${sy}">${SYLN[sy]}</span>${pqDiffTag(c.id)}${me&&me.a?`<span class="pq4-me">You: ${pqAcc(me.o,me.a)}% right of ${me.a}</span>`:''}</div>
    <div class="mkh-st pq4-k"><div><b>${o.n}</b><small>Questions</small></div><div><b>${st.avg?st.avg.toFixed(1):'0'}</b><small>Per paper</small></div><div><b>${st.ys.length}</b><small>Years</small></div><div><b>${o.p.size}</b><small>Papers</small></div><div><b>${st.rep==null?'–':st.rep}</b><small>Repeated</small></div></div>
    ${o.n?(lk?`<button class="btn onhero lg" data-a="lbrUp" data-k="${esc3(pqNeed())}">${ic('lock',17)}Unlock practice</button>`:`<button class="btn gold lg" data-a="pqPlayAt" data-i="0" data-all="1"${st.L?'':' disabled'}>${ic('play',17)}Practice chapter PYQs</button>`):''}</section>
   ${o.n?pqYearChart(X,o):`<div class="card empty"><span class="ti">${ic('pyq',22)}</span><b>No questions yet</b><p>No question from this chapter is in the papers added so far.</p></div>`}
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Topic weightage</h2>${pqInfo('How the questions of this chapter are spread over its topics. Tap a topic to see its questions.')}</div>
    <div class="card p pq4-tp">${tl.map(([n,v],i)=>`<button class="${PQ.f.t===n?'on':''}" data-a="pqTp" data-v="${esc3(n)}"><span><b>${esc3(n)}</b><em>${pqPl(v,'question')} · ${pqAcc(v,o.n)}%</em></span><span class="bar"><i style="--p:${(v/tmx).toFixed(3)};background:${PQCOL[i%PQCOL.length]}"></i></span></button>`).join('')}
     ${allT.length?`<p class="pq4-nt">Not asked yet: ${esc3(allT.join(', '))}</p>`:''}</div></section>
   ${pqInsights(X,st)}
   ${pqChQs(X,st)}`}}}
async function openPyqCh(cid){const X=pqChap(cid);if(!X){toast3('Chapter not found');return}
  PQ.sub=X.s.id;if(PQ.cid!==cid){PQ.cid=cid;PQ.f=PQF0();PQ.open={};PQ.lim=20}PQC=X;push(pyqChView());
  const p=[];if(!PQ.sum)p.push(pqLoad3());if(!PG.m)p.push(pgLoad());await Promise.all(p).catch(()=>{});if(top()&&top().key==='pyqc'&&PQC===X)qbKeep();
  if(pqLocked(cid))return;
  if(!PQ.ch[cid]){let r=null;try{r=await rpc('cbt_pyq_chapter',{p_exam:PQ.exam,p_chapter:cid})}catch(e){}
    if(!r||!r.ok){if(r&&r.error==='plan'){PX.acc=Object.assign({},PX.acc||{},{open:false});}else toast3(r&&r.error==='busy'?'Too many chapters opened. Please wait a little.':'Could not load the questions. Please try again.');if(top()&&top().key==='pyqc')qbKeep();return}
    PQ.ch[cid]=r.items||[]}
  if(top()&&top().key==='pyqc'&&PQC===X)qbKeep()}
A.pqYr=el=>{const v=el.dataset.v;PQ.lim=20;PQ.f.y=(v===''||PQ.f.y==v)?'':+v;qbKeep()};
A.pqSpan=el=>{PQ.span=el.dataset.v;qbKeep()};
A.pqTp=el=>{const v=el.dataset.v;PQ.lim=20;PQ.f.t=PQ.f.t===v?'':v;qbKeep();if(PQ.f.t){const s=$('#pq4qs');if(s)s.scrollIntoView({behavior:RM?'auto':'smooth',block:'start'})}};
A.pqRep=()=>{PQ.lim=20;PQ.f.rep=PQ.f.rep?0:1;qbKeep()};
A.pqFx=el=>{const k=el.dataset.k;if(k==='all')PQ.f=PQF0();else PQ.f[k]=k==='rep'?0:'';PQ.lim=20;qbKeep()};
A.pqMore=()=>{PQ.lim=(PQ.lim||20)+20;qbKeep()};
A.pqFree=()=>{const n=PX.free.map(id=>pqChap(id)).filter(Boolean);openSheet(`<h2 id="sheetT">Free chapters</h2><p class="sub">You can practise these chapters on your plan.</p><div class="card rows">${n.map(x=>`<button class="row" data-a="pqFreeGo" data-id="${esc3(x.c.id)}"><span class="ti g">${ic(SUBIC[x.s.id]||'book',18)}</span><span><b>${esc3(x.c.name)}</b><small>${esc3(x.s.name)} · Class ${x.c.cls}</small></span>${ic('right',16)}</button>`).join('')}</div>`)};
A.pqFreeGo=el=>{closeLayer();setTimeout(()=>openPyqCh(el.dataset.id),60)};

/* ================= 3. PRACTICE (one question at a time) ================= */
let PP=null;
function pqPlay(list,title,o){if(!list||!list.length){toast3('No questions to practise');return}
  PP=Object.assign({list,title,i:0,pick:{},res:{},sol:{},done:false},o||{});push(pqPlayView())}
const ppCur=()=>PP&&PP.list[PP.i];
function ppCard(q){const r=PP.res[q.id],pk=PP.pick[q.id],p=pgGet(q.id),reps=(q.rep||[]).filter(Boolean),X=pqChap(q.c||PQ.cid);
  const opts=(q.o||[]).map((o,j)=>{if(o==null||o==='')return '';const cls=r?(j===q.a?' c':j===r.pick?' w':''):(pk===j?' sel3':'');
    return r?`<div class="opt3${cls}"><span class="k">${LT[j]}</span><span class="ot">${pqTx(o)}</span>${j===q.a?ic('check',16):''}</div>`
      :`<button class="opt3${cls}" data-a="ppPick" data-j="${j}" aria-pressed="${pk===j}"><span class="k">${LT[j]}</span><span class="ot">${pqTx(o)}</span></button>`}).join('');
  const sec=(k,t,b)=>b?`<details class="pq4-sol"${PP.sol[q.id+k]!=null?(PP.sol[q.id+k]?' open':''):(k==='a'||k==='e')?' open':''} data-k="${k}"><summary>${t}</summary><div>${b}</div></details>`:'';
  return `<article class="card qc3 pq4-pc"><div class="qc3-h"><span class="tag">${esc3(q.p)}${q.n?' · Q'+q.n:''}</span>${q.t?`<span class="tag mutd">${esc3(q.t)}</span>`:''}${q.v?`<span class="st ok">Verified</span>`:''}${reps.length>1?`<span class="st gold">Asked ${reps.length}×</span>`:''}</div>
   ${PP.mix&&X?`<p class="hint">${esc3(X.s.name)} · ${esc3(X.c.name)}</p>`:''}
   <div class="qc3-q">${pqTx(q.q)}</div>${q.img?'<p class="hint">This question has a diagram. See the original paper.</p>':''}
   <div class="qc3-o">${opts}</div>
   ${r?`<p class="qc3-r ${r.right?'ok':'bad'}">${r.right?'Correct! Well done.':q.a==null?'The answer key for this question is not available.':`Not quite. The correct answer is ${LT[q.a]}.`}</p>
     <div class="pq4-sols">${q.a!=null?sec('a','Correct answer',`<b>${LT[q.a]}.</b> ${pqTx((q.o||[])[q.a])}`):''}${sec('e','Step-by-step solution',q.e?`<p>${pqTx(q.e)}</p>`:'')}${sec('f','Formula',q.fm?`<p class="pq4-fm">${pqTx(q.fm)}</p>`:'')}
      ${sec('c','Concept',q.cn||q.t?`<p>${esc3(q.cn||q.t)}${X?` · ${esc3(X.c.name)}`:''}</p>`:'')}${sec('n','NCERT reference',q.nr?`<p>${esc3(q.nr)}</p>`:'')}
      ${sec('r','Related PYQs',reps.length>1?`<p>Also asked in ${reps.filter(x=>x!==q.p).map(x=>`<b>${esc3(x)}</b>`).join(', ')}</p>`:'')}</div>
     ${q.e?'':'<p class="hint">A written solution for this question is being added.</p>'}
     <button class="btn ghost blk" data-a="ppSim">${ic('target',16)}Practice similar questions</button>`:''}
   <div class="pq4-tools"><button data-a="ppBm" aria-pressed="${!!(p&&p.bm)}" class="${p&&p.bm?'on':''}">${ic('bookmark',16)}${p&&p.bm?'Saved':'Save'}</button><button data-a="ppRv" aria-pressed="${!!(p&&p.rev)}" class="${p&&p.rev?'on':''}">${ic('redo',16)}${p&&p.rev?'To revise':'Revise later'}</button><button data-a="ppRep">${ic('info',16)}Report error</button></div></article>`}
function pqPlayView(){return {get t(){return PP?PP.title:'Practice'},get s(){if(!PP)return '';const n=Object.keys(PP.res).length,ok=Object.values(PP.res).filter(r=>r.right).length;return `${n} done · ${ok} right`},key:'pyqp',
 right:()=>PP&&!PP.done?`<button class="ib" data-a="ppNav" aria-label="All questions">${ic('list',20)}</button>`:'',
 after:()=>{const q=ppCur();if(!q)return;root.querySelectorAll('.pq4-sol').forEach(d=>d.addEventListener('toggle',()=>{PP.sol[q.id+d.dataset.k]=d.open}))},
 html:()=>{const R=PP;if(!R)return '';if(R.done)return ppSum();
  const q=ppCur(),n=R.list.length,r=R.res[q.id],pk=R.pick[q.id],dn=Object.keys(R.res).length;
  return `<div class="pq4-pt"><span>Question <b>${R.i+1}</b> of ${n}</span><span>${dn} answered</span></div><span class="bar pq4-pb"><i style="--p:${(dn/n).toFixed(3)}"></i></span>
   ${R.limited?`<p class="hint">Only free chapters are included on your plan.</p>`:''}
   ${ppCard(q)}
   <div class="pr-ft pq4-ft"><button class="btn ghost" data-a="ppGo" data-d="-1"${R.i?'':' disabled'}>${ic('back',16)}Previous</button>
    ${r?`<button class="btn" data-a="ppGo" data-d="1">${R.i===n-1?'Finish':'Next'}${ic('right',16)}</button>`:pk!=null?`<button class="btn gold" data-a="ppCheck">Submit answer</button>`:`<button class="btn ghost" data-a="ppGo" data-d="1">${R.i===n-1?'Finish':'Skip'}${ic('right',16)}</button>`}</div>`}}}
function ppSum(){const R=PP,dn=Object.values(R.res),ok=dn.filter(r=>r.right).length,p=pqAcc(ok,dn.length),wr=R.list.filter(q=>R.res[q.id]&&!R.res[q.id].right);
  return `<section class="mkh pr-end"><div class="mkh-ring" style="margin:0 auto">${rsRing(p,120)}<span><b>${p}%</b><small>right</small></span></div><h2>Practice finished</h2>
   <p><b>${dn.length}</b> answered, <b>${ok}</b> right, <b>${dn.length-ok}</b> wrong${R.list.length-dn.length?`, <b>${R.list.length-dn.length}</b> skipped`:''}.</p>
   <div class="g2" style="grid-template-columns:1fr 1fr;width:100%">${wr.length?`<button class="btn gold" data-a="ppWrong">Practise the ${wr.length} wrong</button>`:`<button class="btn gold" data-a="ppAgain">Practise again</button>`}<button class="btn ghost on-dark" data-a="back">Done</button></div></section>
   ${wr.length?`<div class="sh" style="margin:0"><h2>Revise these</h2><span class="aside">${wr.length}</span></div>${wr.map(q=>`<button class="card pq4-qr" data-a="ppJump" data-i="${R.list.indexOf(q)}"><span class="pq4-qh"><span class="tag">${esc3(q.p)}${q.n?' · Q'+q.n:''}</span><span class="pq4-dot bad"></span></span><span class="pq4-qt">${pqTx(q.q)}</span><small>Correct answer: ${q.a!=null?LT[q.a]:'–'}</small></button>`).join('')}`:''}`}
A.ppPick=el=>{const q=ppCur();if(!q||PP.res[q.id])return;PP.pick[q.id]=+el.dataset.j;qbKeep()};
A.ppCheck=()=>{const R=PP,q=ppCur();if(!q||R.res[q.id]||R.pick[q.id]==null)return;const j=R.pick[q.id],right=q.a!=null&&j===q.a;
  R.res[q.id]={right,pick:j};if(navigator.vibrate)navigator.vibrate(right?8:[10,40,10]);
  if(q.a!=null){const p=pgGet(q.id)||{};pgSet(q,{c:j,ok:right,t:(p.t||0)+1,at:Date.now()})}
  $('#scrS').textContent=pqPlayView().s;qbKeep();
  if(q.a!=null&&!PG.local)rpc('cbt_pyq_attempt',{p_q:q.id,p_choice:j}).then(r=>{if(r&&r.status===404){PG.local=true;pgSave()}}).catch(()=>{})};
A.ppGo=el=>{const R=PP,d=+el.dataset.d,n=R.list.length;if(d>0&&R.i>=n-1){R.done=true;redraw();$('#scrB').scrollTop=0;return}
  R.i=Math.max(0,Math.min(n-1,R.i+d));redraw();$('#scrB').scrollTop=0};
A.ppJump=el=>{PP.done=false;PP.i=+el.dataset.i;drawScr('');$('#scrB').scrollTop=0};
A.ppNav=()=>{const R=PP;openSheet(`<h2 id="sheetT">All questions</h2><p class="sub">${Object.keys(R.res).length} of ${R.list.length} answered</p>
  <div class="pq4-nav">${R.list.map((q,i)=>{const r=R.res[q.id];return `<button class="${r?(r.right?'ok':'bad'):''}${i===R.i?' cur':''}" data-a="ppNavGo" data-i="${i}" aria-label="Question ${i+1}${r?(r.right?', right':', wrong'):', not answered'}">${i+1}</button>`}).join('')}</div>
  <div class="pq4-lg"><span><i class="ok"></i>Right</span><span><i class="bad"></i>Wrong</span><span><i></i>Not answered</span></div>`)};
A.ppNavGo=el=>{closeLayer();PP.i=+el.dataset.i;setTimeout(()=>{redraw();$('#scrB').scrollTop=0},40)};
A.ppWrong=()=>{const R=PP,wr=R.list.filter(q=>R.res[q.id]&&!R.res[q.id].right);PP=Object.assign({},R,{list:wr,i:0,pick:{},res:{},sol:{},done:false,title:'Wrong answers'});$('#scrT').textContent=PP.title;drawScr('');$('#scrB').scrollTop=0};
A.ppAgain=()=>{const R=PP;PP=Object.assign({},R,{i:0,pick:{},res:{},sol:{},done:false});drawScr('');$('#scrB').scrollTop=0};
async function ppMark(k){const q=ppCur();if(!q)return;const p=pgGet(q.id)||{},v=!p[k];pgSet(q,{[k]:v});qbKeep();
  toast3(k==='bm'?(v?'Saved to your questions':'Removed from saved'):(v?'Added to Revise later':'Removed from Revise later'));
  if(PG.local)return;let r=null;try{r=await rpc('cbt_pyq_mark',k==='bm'?{p_q:q.id,p_bm:v,p_rev:null}:{p_q:q.id,p_bm:null,p_rev:v})}catch(e){}
  if(r&&r.status===404){PG.local=true;pgSave()}else if(!r||!r.ok){pgSet(q,{[k]:!v});qbKeep();toast3('Could not save. Please try again.')}}
A.ppBm=()=>ppMark('bm');A.ppRv=()=>ppMark('rev');
const REPR=[['answer','The answer is wrong'],['question','The question has a mistake'],['options','An option is wrong or missing'],['solution','The solution is wrong or unclear'],['chapter','Wrong chapter or topic'],['other','Something else']];
A.ppRep=()=>{openSheet(`<h2 id="sheetT">Report an error</h2><p class="sub">Tell us what is wrong. Our team checks every report.</p>
  <div class="pq4-rr">${REPR.map(([k,t],i)=>`<label><input type="radio" name="pqrr" value="${k}"${i?'':' checked'}><span>${t}</span></label>`).join('')}</div>
  <textarea id="pqrn" class="inp" maxlength="500" rows="3" placeholder="Add details (optional)"></textarea>
  <div class="sheet-ft"><button class="btn ghost" data-a="close">Cancel</button><button class="btn gold" data-a="ppRepGo">Send report</button></div>`)};
A.ppRepGo=async el=>{const q=ppCur();if(!q)return;const s=sheet.querySelector('input[name="pqrr"]:checked'),n=sheet.querySelector('#pqrn');el.disabled=true;
  let r=null;try{r=await rpc('cbt_pyq_report',{p_q:q.id,p_reason:s?s.value:'other',p_note:n?n.value:''})}catch(e){}
  el.disabled=false;if(r&&r.ok){closeLayer();toast3(r.already?'You already reported this question. We are checking it.':'Thank you! We will check it.')}
  else toast3(r&&r.status===404?'Reports open soon.':r&&r.error==='busy'?'Too many reports today. Please try tomorrow.':'Could not send. Please try again.')};
A.ppSim=async()=>{const q=ppCur();if(!q)return;const cid=q.c||PQ.cid,L=PQ.ch[cid];
  if(L&&L.length){const same=L.filter(x=>x.id!==q.id&&(x.t||'Other')===(q.t||'Other'));if(same.length){pqPlay(same,q.t||'Similar questions');return}}
  const r=await pqFetchSet({exam:PQ.exam,chapters:[cid],topics:q.t?[q.t]:[],n:20});if(r)pqPlay(r.items.filter(x=>x.id!==q.id),q.t||'Similar questions',{limited:r.limited})};
A.pqPlayAt=el=>{const L=PQ.ch[PQ.cid];if(!L)return;const list=el.dataset.all?L:pqShown(L);pqPlay(list,PQC?PQC.c.name:'Practice');PP.i=Math.min(+el.dataset.i||0,list.length-1);redraw()};

/* ================= 4. SMART PRACTICE ================= */
const GEN0=()=>({mode:'mix',s:PQ.sub||'',ch:'',tp:'',n:20,d:'',yr:'all',y:'',cur:true});
let PGEN=GEN0();
const GMODES=[['ch','book','Chapter-wise','One chapter'],['tp','target','Topic-wise','One topic'],['yr','cal','Year-wise','One year\'s paper'],['rep','swap','Repeated','Asked more than once'],
  ['weak','chart','Weak chapters','Where you score low'],['wrong','redo','Wrong answers','Fix your mistakes'],['mix','layers','Mixed','From everywhere']];
async function pqFetchSet(f){let r=null;try{r=await rpc('cbt_pyq_practice',{p_f:f})}catch(e){}
  if(!r||!r.ok){if(!(r&&r.error==='plan'))toast3(r&&r.status===404?'Smart practice opens soon.':r&&r.error==='busy'?'Too many sets made. Please wait a little.':'Could not make the set. Please try again.');return null}
  return {items:r.items||[],limited:!!r.limited}}
function pyqGenView(){return {t:'Smart practice',s:'Real previous-year questions only',key:'pyqg',
 after:()=>{root.querySelectorAll('.pq4-g select').forEach(s=>s.addEventListener('change',()=>{const k=s.dataset.k;PGEN[k]=s.value;if(k==='s'){PGEN.ch='';PGEN.tp=''}if(k==='ch')PGEN.tp='';qbKeep()}));
   const c=$('#pgCur');if(c)c.addEventListener('change',()=>{PGEN.cur=c.checked})},
 html:()=>{const G=PGEN,E=PYQ_SYL[PQ.exam],{have}=pqYearSpan(),yrs=[...have].sort((a,b)=>b-a),subs=E.subjects,S=subs.find(s=>s.id===G.s),X=G.ch?pqChap(G.ch):null;
  const needCh=G.mode==='ch'||G.mode==='tp',needTp=G.mode==='tp',needYr=G.mode==='yr',hasD=Object.values(PX.ch).some(x=>+x[0]+ +x[1]+ +x[2]>0);
  const chSel=`<label><span>Chapter</span><select data-k="ch"><option value="">${needCh?'Choose a chapter':'All chapters'}</option>${(S?[S]:subs).map(s=>`<optgroup label="${esc3(s.name)}">${s.chapters.map(c=>`<option value="${esc3(c.id)}"${G.ch===c.id?' selected':''}>${esc3(c.name)}${pqLocked(c.id)?' 🔒':''}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
  const ok=(!needCh||G.ch)&&(!needTp||G.tp)&&(!needYr||G.y);
  return `<section class="card p pq4-g"><div class="sh" style="margin:0 0 10px"><h2>1. What do you want to practise?</h2></div>
    <div class="pq4-gm">${GMODES.map(([k,i,t,d])=>`<button class="${G.mode===k?'on':''}" data-a="pgMode" data-v="${k}" aria-pressed="${G.mode===k}"><span class="ti g">${ic(i,18)}</span><b>${t}</b><small>${d}</small></button>`).join('')}</div></section>
   <section class="card p pq4-g"><div class="sh" style="margin:0 0 10px"><h2>2. Choose</h2></div><div class="pq4-gf">
    <label><span>Subject</span><select data-k="s"><option value="">All subjects</option>${subs.map(s=>`<option value="${s.id}"${G.s===s.id?' selected':''}>${esc3(s.name)}</option>`).join('')}</select></label>
    ${G.mode!=='yr'?chSel:''}
    ${needTp||(X&&G.mode!=='yr')?`<label><span>Topic</span><select data-k="tp"><option value="">${needTp?'Choose a topic':'All topics'}</option>${X?X.c.topics.map(t=>`<option${G.tp===t.name?' selected':''}>${esc3(t.name)}</option>`).join(''):''}</select></label>`:''}
    ${needYr?`<label><span>Year</span><select data-k="y"><option value="">Choose a year</option>${yrs.map(y=>`<option${G.y==y?' selected':''}>${y}</option>`).join('')}</select></label>`
      :`<label><span>Years</span><select data-k="yr">${[['all','All years'],['5','Last 5 years'],['10','Last 10 years']].map(([k,t])=>`<option value="${k}"${G.yr===k?' selected':''}>${t}</option>`).join('')}</select></label>`}
    ${hasD?`<label><span>Difficulty</span><select data-k="d"><option value="">Any</option>${['easy','medium','hard'].map(d=>`<option value="${d}"${G.d===d?' selected':''}>${DIFN[d]}</option>`).join('')}</select></label>`:''}
   </div>
   <p class="pq4-gl">How many questions?</p><div class="chips wrap">${[10,20,30,45].map(n=>`<button class="${G.n===n?'on':''}" data-a="pgN" data-v="${n}">${n}</button>`).join('')}</div>
   <label class="pq4-sw"><input type="checkbox" id="pgCur"${G.cur?' checked':''}><span><b>Only current NEET syllabus</b><small>Skip chapters that were removed</small></span></label></section>
   <button class="btn gold lg blk" data-a="pgGo"${ok?'':' disabled'}>${ic('play',17)}Start practice</button>
   <p class="hint" style="text-align:center">${ok?'Every question is a real past paper question with its year.':needYr?'Choose a year to start.':needTp?'Choose a chapter and a topic to start.':'Choose a chapter to start.'}</p>`}}}
function openPyqGen(pre){PGEN=Object.assign(GEN0(),pre||{});if(!PQ.sum)pqLoad3().then(()=>{if(top()&&top().key==='pyqg')qbKeep()});push(pyqGenView())}
A.pqGen=()=>openPyqGen();
A.pgMode=el=>{PGEN.mode=el.dataset.v;qbKeep()};A.pgN=el=>{PGEN.n=+el.dataset.v;qbKeep()};
A.pgGo=async el=>{const G=PGEN,E=PYQ_SYL[PQ.exam],{Y}=pqYearSpan(),hi=Y[Y.length-1];
  const f={exam:PQ.exam,subject:G.s,n:G.n,diff:G.d,mode:{weak:'weak',wrong:'wrong'}[G.mode]||'all',rep:G.mode==='rep'};
  if(G.ch&&G.mode!=='yr')f.chapters=[G.ch];else if(G.cur){f.chapters=[];E.subjects.forEach(s=>{if(!G.s||s.id===G.s)s.chapters.forEach(c=>{if(!c.old)f.chapters.push(c.id)})})}
  if(G.tp&&G.mode!=='yr')f.topics=[G.tp];
  if(G.mode==='yr'){f.y0=f.y1=+G.y}else if(G.yr!=='all'){f.y0=hi-(+G.yr)+1}
  el.disabled=true;const r=await pqFetchSet(f);el.disabled=false;if(!r)return;
  let L=r.items;if(G.cur)L=L.filter(q=>q.sy!=='removed');
  if(!L.length){toast3(G.mode==='wrong'?'No wrong answers yet. Great job!':G.mode==='weak'?'No weak chapters yet. Answer more questions first.':'No questions match. Try fewer choices.');return}
  if(G.mode==='yr')L.sort((a,b)=>(a.n||0)-(b.n||0));
  const t=G.mode==='yr'?`${E.name.replace(/ \(.*/,'')} ${G.y}`:G.tp||(G.ch?(pqChap(G.ch)||{c:{}}).c.name:GMODES.find(m=>m[0]===G.mode)[2]+' practice');
  pqPlay(L,t,{limited:r.limited,mix:!G.ch})};

/* ================= 5. MY PERFORMANCE + REVISION ================= */
function pyqMeView(){return {t:'My performance',s:'Only you can see this',key:'pyqm',html:()=>{
  if(!PG.m)return '<div class="card sk" style="height:200px"></div><div class="card sk" style="height:240px"></div>';
  const S=pgStats(),E=PYQ_SYL[PQ.exam],total=(PQ.sum||[]).reduce((a,r)=>a+r[5],0),A=pqAgg();
  const weak=Object.entries(S.ch).filter(([,c])=>c.a>=3).map(([id,c])=>({id,c,X:pqChap(id)})).filter(x=>x.X).sort((a,b)=>pqAcc(a.c.o,a.c.a)-pqAcc(b.c.o,b.c.a));
  const p=pqAcc(S.ok,S.at),col=[['wrong','redo','Wrong answers',S.wr],['bm','bookmark','Saved questions',S.bm],['rev','pen','Revise later',S.rev],['all','hist','All attempted',S.at]];
  return `<section class="mkh"><div class="mkh-top"><div><small>YOUR PYQ PROGRESS</small><b>${fmtN(S.at)}</b><span>questions answered${total?` of ${fmtN(total)}`:''}</span></div><div class="mkh-ring">${rsRing(p,104)}<span><b>${p}%</b><small>right</small></span></div></div>
    <div class="mkh-st"><div><i class="dm"></i><b>${fmtN(S.ok)}</b><small>Right</small></div><div><i class="dw"></i><b>${fmtN(S.wr)}</b><small>Wrong</small></div><div><i class="ds"></i><b>${fmtN(Math.max(0,total-S.at))}</b><small>Left</small></div></div>
    ${PG.local?'<p class="pq4-loc">Saved on this phone only for now.</p>':''}</section>
   ${S.at?'':`<div class="card empty"><span class="ti">${ic('target',22)}</span><b>No answers yet</b><p>Open any chapter and practise. Your progress shows here.</p><button class="btn sm" data-a="back">Choose a chapter</button></div>`}
   ${S.at?`<section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Subjects</h2></div><div class="card pq4-sb">${E.subjects.map(s=>{const x=S.sub[s.id]||{a:0,o:0},tot=A.sub[s.id]||0;
     return `<div><span class="ti g">${ic(SUBIC[s.id]||'book',18)}</span><span class="grow"><b>${esc3(s.name)}</b><small>${x.a?`${pqAcc(x.o,x.a)}% right · ${fmtN(x.a)} of ${fmtN(tot)} done`:'Not started'}</small><span class="bar"><i style="--p:${tot?(x.a/tot).toFixed(3):0}"></i></span></span>${pqLvlTag(x)}</div>`}).join('')}</div></section>`:''}
   ${weak.length?`<section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Chapter strength</h2>${pqInfo('Strong: 75% or more right. Improving: 50–74%. Needs practice: below 50%. Shown after 3 answers in a chapter.')}</div>
     <div class="card pq4-l">${weak.slice(0,12).map(x=>`<button class="pq4-r" data-a="pqCh" data-id="${esc3(x.id)}"><span class="pq4-rt"><b>${esc3(x.X.c.name)}</b><small>${esc3(x.X.s.name)} · ${pqAcc(x.c.o,x.c.a)}% right of ${x.c.a}</small></span>${pqLvlTag(x.c)}${ic('right',16)}</button>`).join('')}</div></section>`:''}
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Revision</h2></div>
    <div class="card rows">${col.map(([k,i,t,n])=>`<button class="row" data-a="pqRev" data-k="${k}"${n?'':' disabled'}><span class="ti g">${ic(i,18)}</span><span><b>${t}</b><small>${n?`${fmtN(n)} question${n===1?'':'s'}`:'None yet'}</small></span>${n?`<span class="pq4-pa">Practice again${ic('right',14)}</span>`:''}</button>`).join('')}</div></section>`}}}
function openPyqMe(){push(pyqMeView());const p=[pgLoad(true)];if(!PQ.sum)p.push(pqLoad3());Promise.all(p).then(()=>{if(top()&&top().key==='pyqm')qbKeep()}).catch(()=>{})}
A.pqMe=()=>openPyqMe();
A.pqRev=async el=>{const k=el.dataset.k;if(!PG.m)await pgLoad().catch(()=>{});const M=PG.m||{};
  const ids=Object.keys(M).filter(id=>{const p=M[id];return k==='wrong'?p.c!=null&&!p.ok:k==='bm'?p.bm:k==='rev'?p.rev:p.c!=null}).sort((a,b)=>(M[b].at||0)-(M[a].at||0)).slice(0,100);
  if(!ids.length){toast3(k==='wrong'?'No wrong answers yet':k==='bm'?'No saved questions yet':k==='rev'?'Nothing marked to revise':'Nothing practised yet');return}
  el.disabled=true;let r=null;try{r=await rpc('cbt_pyq_questions',{p_ids:ids})}catch(e){}el.disabled=false;
  let L=r&&r.ok?r.items||[]:null;
  if(!L){const all=[].concat(...Object.values(PQ.ch||{}));L=all.filter(q=>ids.includes(q.id));if(!L.length){toast3('Could not load the questions. Please try again.');return}}
  const ord={};ids.forEach((id,i)=>{ord[id]=i});L.sort((a,b)=>ord[a.id]-ord[b.id]);
  pqPlay(L,{wrong:'Wrong answers',bm:'Saved questions',rev:'Revise later',all:'Attempted questions'}[k],{mix:true})};

V3H.push([/^#\/pyq\/practice$/,()=>openPyqGen()],[/^#\/pyq\/me$/,()=>openPyqMe()],
  [/^#\/pyq\/([A-Z0-9]+)\/s\/(phy|chem|bio)$/,m=>{if(PYQ_SYL[m[1]]&&!PYQ_SYL[m[1]].soon)PQ.exam=m[1];openPyqSub(m[2])}],
  [/^#\/pyq(\/([A-Z0-9]+))?$/,m=>openPyq(m[2])],[/^#\/pyq\/([A-Z0-9]+)\/([\w-]+)$/,m=>{if(PYQ_SYL[m[1]]&&!PYQ_SYL[m[1]].soon)PQ.exam=m[1];openPyqCh(m[2])}]);

/* ================= STUDY TRACKER in the new design =================
   The same tracker data as the classic page (app6.js / app9.js): weeks, subjects and tasks in cbt_trk_<mobile>,
   ticks per day in cbt_trkd_<mobile>, read and written through the classic helpers (trkLoad, trkSave, trkStats,
   trkW, trkId, trkDays, trkStreak, tDay). */
const TR3={sel:-1,flt:'all',undo:null,ut:0};
const TREM=['📘','⚡','🧪','📐','🌿','🧬','🌍','💻','📊','📖','🧠','🔬','📝','🎨','🔢','🗣️','⚖️','🏛️','💰','🎯'];
const TRCO=['#10b981','#6366f1','#f59e0b','#ec4899','#14b8a6','#f97316','#8b5cf6','#06b6d4','#ef4444','#84cc16','#3b82f6','#a855f7'];
const trSafe=c=>/^#[0-9a-f]{6}$/i.test(c||'')?c:'#6366f1';
function trRing(p,sz){const R=sz/2-7,C=2*Math.PI*R;return `<svg viewBox="0 0 ${sz} ${sz}" width="${sz}" height="${sz}" aria-hidden="true"><circle cx="${sz/2}" cy="${sz/2}" r="${R}" fill="none" stroke="rgba(255,255,255,.13)" stroke-width="8"/><circle cx="${sz/2}" cy="${sz/2}" r="${R}" fill="none" stroke="var(--acc1)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C*(1-p/100)).toFixed(1)}" transform="rotate(-90 ${sz/2} ${sz/2})" class="mkr"/></svg>`}
function trTip(w){const s=trkStats(w);if(!w.subjects.length||!s.total)return '';let low=null,lp=101;
  w.subjects.forEach(x=>{const t=x.tasks.length;if(!t)return;const p=Math.round(x.tasks.filter(k=>k.done).length*100/t);if(p<lp){lp=p;low=x}});
  const nm=x=>`<b>${esc3(x.emoji+' '+x.name)}</b>`;
  return s.pct===100?['ok',`Week complete. All ${s.total} tasks done. Great work!`]:s.done===0?['',`${s.total} tasks are waiting. Start with ${nm(w.subjects.find(x=>x.tasks.length)||w.subjects[0])}.`]
   :low&&lp<30?['warn',`${nm(low)} needs attention. Only ${lp}% done.`]:s.pct>=75?['',`Almost there. Only ${s.total-s.done} task${s.total-s.done>1?'s':''} left.`]:['',`${s.pct}% done. Focus on ${low?nm(low):'pending tasks'} next.`]}
function trView(){return {t:'Study tracker',get s(){try{return trkW().label}catch(e){return ''}},key:'trk',right:()=>`<button class="ib" data-a="trMenu" aria-label="Tracker options">${ic('gear',19)}</button>`,html:()=>{
  const T=trkLoad(),w=T.weeks[T.cur],st=trkStats(w),o=trkDays(),td=o[tDay()]||0,sk=trkStreak(),wk=[];
  for(let k=6;k>=0;k--){const d=new Date();d.setDate(d.getDate()-k);wk.push({l:d.toLocaleDateString('en-IN',{weekday:'narrow'}),n:o[tDay(d)]||0,t:k===0})}const mx=Math.max(1,...wk.map(x=>x.n)),tip=trTip(w);
  let h=`<section class="mkh trh"><div class="trh-top"><div class="mkh-ring">${trRing(st.pct,104)}<span><b>${st.pct}%</b><small>done</small></span></div>
     <div class="trh-t"><button class="trwn" data-a="trRename"><b>${esc3(w.label)}</b>${ic('pen',14)}</button><p><b>${st.done}</b> done · <b>${st.total-st.done}</b> left · <b>${st.total}</b> tasks</p>
      <div class="trday"><span><b>${td}</b> today</span><span><b>${sk}</b> day streak</span></div></div></div>
    <div class="trwk">${wk.map(x=>`<div class="${x.t?'t':''}"><i class="${x.n?'':'z'}" style="--h:${x.n?Math.max(.16,x.n/mx).toFixed(2):.06}"></i><span>${x.l}</span></div>`).join('')}</div>
    <div class="trq"><button data-a="trGrowth">${ic('trend',17)}<span>Growth</span></button><button data-a="trTargets">${ic('target',17)}<span>Targets</span></button><button data-a="trWeeks">${ic('cal',17)}<span>Weeks</span></button><button data-a="trAddWeek">${ic('calPlus',17)}<span>New week</span></button></div></section>
   ${tip?`<div class="trtip ${tip[0]}">${ic(tip[0]==='ok'?'trophy':tip[0]==='warn'?'info':'target',18)}<p>${tip[1]}</p></div>`:''}
   <div class="chips trwks">${T.weeks.map((x,i)=>`<button class="${i===T.cur?'on':''}" data-a="trWeek" data-i="${i}">${esc3(x.label)}<small>${trkStats(x).pct}%</small></button>`).join('')}<button data-a="trAddWeek">${ic('spark',14)} Add</button></div>`;
  if(!w.subjects.length)return h+`<div class="card empty"><span class="ti">${ic('book',22)}</span><b>Add your subjects</b><p>Pick one to start, or add your own.</p>
    <div class="chips wrap" style="justify-content:center">${['Physics','Chemistry','Maths','Biology','English','Reasoning'].map(n=>`<button data-a="trQuick" data-v="${n}">${n}</button>`).join('')}</div><button class="btn" data-a="trSubj">Add a subject</button></div>`;
  h+=`<div class="chips"><button class="${TR3.sel===-1?'on':''}" data-a="trSel" data-i="-1">All subjects</button>${w.subjects.map((s,i)=>`<button class="${TR3.sel===i?'on':''}" data-a="trSel" data-i="${i}">${esc3(s.emoji)} ${esc3(s.name)}</button>`).join('')}<button data-a="trSubj">${ic('spark',14)} Subject</button></div>
   <div class="seg">${[['all','All'],['pending','Pending'],['done','Done']].map(([k,l])=>`<button class="${TR3.flt===k?'on':''}" data-a="trFlt" data-v="${k}">${l}</button>`).join('')}</div>`;
  w.subjects.forEach((s,si)=>{if(TR3.sel!==-1&&TR3.sel!==si)return;
    const d=s.tasks.filter(x=>x.done).length,t=s.tasks.length,p=t?Math.round(d*100/t):0,goal=T.goals[s.id];
    const rows=s.tasks.map((x,ti)=>({x,ti})).filter(r=>TR3.flt==='all'||(TR3.flt==='done'?r.x.done:!r.x.done));
    h+=`<article class="card trs" style="--sc:${trSafe(s.color)}"><div class="trs-h"><span class="trem">${esc3(s.emoji)}</span><span class="trs-t"><b>${esc3(s.name)}</b><small>${d} of ${t} done${goal?` · target ${goal}`:''}</small></span><em>${p}%</em><button class="trib" data-a="trDelSubj" data-i="${si}" aria-label="Remove ${esc3(s.name)}">${ic('trash',17)}</button></div>
     <span class="trbar"><i style="--p:${(p/100).toFixed(3)}"></i></span>
     <div class="trl">${rows.length?rows.map(r=>`<div class="trt${r.x.done?' dn':''}"><button class="trck" data-a="trTog" data-s="${si}" data-t="${r.ti}" aria-pressed="${!!r.x.done}" aria-label="Done">${ic('check',14)}</button><button class="trtx" data-a="trEdit" data-s="${si}" data-t="${r.ti}">${esc3(r.x.text)}</button><button class="trx" data-a="trDel" data-s="${si}" data-t="${r.ti}" aria-label="Delete task">${ic('x',15)}</button></div>`).join(''):`<p class="hint">${t?'Nothing here for this filter.':'No tasks yet. Add your first one below.'}</p>`}</div>
     <form class="tradd" data-s="${si}"><input class="inp" maxlength="120" placeholder="Add a task" aria-label="New task for ${esc3(s.name)}"><button class="btn sm">Add</button></form></article>`});
  return h},
  after:()=>{$$('#scrB .tradd').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();const i=f.querySelector('input'),v=i.value.trim();if(!v)return;
    trkW().subjects[+f.dataset.s].tasks.push({id:trkId(),text:v.slice(0,120),done:false});trkSave();const si=f.dataset.s;qbKeep();const n=$(`#scrB .tradd[data-s="${si}"] input`);n&&n.focus({preventScroll:true})}));
    const a=$('#scrB .trwks .on');if(a)try{a.parentNode.scrollLeft=a.offsetLeft-a.parentNode.clientWidth/2+a.clientWidth/2}catch(e){}}}}
function openTracker(){closeLayer();trkLoad();TR3.sel=-1;TR3.flt='all';if(!(top()&&top().key==='trk'))push(trView());else redraw()}
const trDraw=()=>{if(top()&&top().key==='trk'){qbKeep();$('#scrS').textContent=trkW().label}};
A.trSel=el=>{TR3.sel=+el.dataset.i;qbKeep()};A.trFlt=el=>{TR3.flt=el.dataset.v;qbKeep()};
A.trWeek=el=>{const i=+el.dataset.i;if(i===trkLoad().cur)return;trkLoad().cur=i;TR3.sel=-1;trkSave();trDraw()};
A.trTog=el=>{const s=trkW().subjects[+el.dataset.s],t=s&&s.tasks[+el.dataset.t];if(!t)return;t.done=!t.done;
  if(t.done){t.at=Date.now();trkDays(1);if(navigator.vibrate)navigator.vibrate(12)}else{if(t.at&&tDay(new Date(t.at))===tDay())trkDays(-1);delete t.at}
  trkSave();trDraw();if(t.done){const all=trkStats(trkW());if(all.total&&all.done===all.total)toast3('Week complete! Amazing work');else if(s.tasks.every(x=>x.done))toast3(`${s.name} done for this week!`)}};
A.trDel=el=>{const s=trkW().subjects[+el.dataset.s],ti=+el.dataset.t,t=s&&s.tasks.splice(ti,1)[0];if(!t)return;TR3.undo={sid:s.id,ti,t};trkSave();trDraw();
  const b=$('#trUndo');if(b)b.remove();const u=document.createElement('div');u.id='trUndo';u.className='undo3';u.innerHTML='<span>Task deleted</span><button data-a="trUndo">Undo</button>';root.querySelector('#app3').appendChild(u);
  clearTimeout(TR3.ut);TR3.ut=setTimeout(()=>{u.remove();TR3.undo=null},4500)};
A.trUndo=()=>{const u=TR3.undo;TR3.undo=null;const b=$('#trUndo');if(b)b.remove();if(!u)return;const s=trkW().subjects.find(x=>x.id===u.sid);if(!s)return;s.tasks.splice(Math.min(u.ti,s.tasks.length),0,u.t);trkSave();trDraw()};
function trAsk(title,val,ph,cb){openSheet(`<h2 id="sheetT">${esc3(title)}</h2><form id="trAskF" class="stack" style="gap:14px;margin-top:6px"><input class="inp" id="trAskI" maxlength="120" value="${esc3(val||'')}" placeholder="${esc3(ph||'')}"><div class="sheet-ft" style="margin:0"><button type="button" class="btn ghost" data-a="close">Cancel</button><button class="btn">Save</button></div></form>`);
  const f=sheet.querySelector('#trAskF'),i=sheet.querySelector('#trAskI');setTimeout(()=>{i.focus();i.select()},120);f.addEventListener('submit',e=>{e.preventDefault();const v=i.value.trim();if(!v)return;closeLayer();cb(v)})}
function trConfirm(title,msg,ok,cb){openSheet(`<h2 id="sheetT">${esc3(title)}</h2><p class="sub">${msg}</p><div class="sheet-ft"><button class="btn ghost" data-a="close">No, keep it</button><button class="btn danger3" id="trYes">${esc3(ok)}</button></div>`);sheet.querySelector('#trYes').addEventListener('click',()=>{closeLayer();cb()})}
A.trEdit=el=>{const si=+el.dataset.s,ti=+el.dataset.t,t=trkW().subjects[si].tasks[ti];if(!t)return;trAsk('Edit task',t.text,'',v=>{t.text=v.slice(0,120);trkSave();trDraw()})};
A.trRename=()=>trAsk('Rename this week',trkW().label,'e.g. Week 3, Revision week',v=>{trkW().label=v.slice(0,30);trkSave();trDraw()});
A.trAddWeek=()=>{closeLayer();const prev=trkW(),n=trkLoad().weeks.length+1;trkLoad().weeks.push({id:'w'+trkId(),label:'Week '+n,subjects:prev.subjects.map(s=>({id:s.id,name:s.name,emoji:s.emoji,color:s.color,tasks:[]}))});trkLoad().cur=trkLoad().weeks.length-1;TR3.sel=-1;trkSave();trDraw();toast3('Week '+n+' added')};
A.trDelWeek=el=>{const i=+el.dataset.i,w=trkLoad().weeks[i];if(i<1||!w)return;const s=trkStats(w);
  trConfirm(`Delete ${w.label}?`,`This week${s.total?` and its <b>${s.total} task${s.total>1?'s':''}</b>`:''} will be deleted. This cannot be undone.`,'Yes, delete',()=>{trkLoad().weeks.splice(i,1);if(trkLoad().cur>=trkLoad().weeks.length)trkLoad().cur=trkLoad().weeks.length-1;else if(trkLoad().cur>i)trkLoad().cur--;trkSave();trDraw();toast3(w.label+' deleted')})};
A.trDelSubj=el=>{const si=+el.dataset.i,s=trkW().subjects[si];if(!s)return;trConfirm(`Remove ${s.name}?`,`It will be removed from this week${s.tasks.length?` with its <b>${s.tasks.length} task${s.tasks.length>1?'s':''}</b>`:''}.`,'Yes, remove',()=>{trkW().subjects.splice(si,1);TR3.sel=-1;trkSave();trDraw()})};
A.trQuick=el=>{const n=el.dataset.v,i=trkW().subjects.length,e=['⚡','🧪','📐','🌿','📖','🧠'],s={id:'s'+trkId(),name:n,emoji:e[i%e.length],color:TRCO[i%TRCO.length]};trkLoad().weeks.forEach(w=>w.subjects.push(Object.assign({tasks:[]},s)));trkSave();trDraw()};
let TRN=null;
function trSubjDraw(){const n=TRN;sheet.innerHTML=`<div class="grab"></div><h2 id="sheetT">Add a subject</h2>
  <div class="trprev" style="--sc:${n.color}"><span class="trem">${esc3(n.emoji)}</span><b id="trPn">${esc3(n.name||'Subject name')}</b></div>
  <input class="inp" id="trSn" maxlength="24" placeholder="e.g. Biology, Physics" value="${esc3(n.name)}">
  <p class="gh" style="margin:14px 0 8px">Icon</p><div class="trpick">${TREM.map(e=>`<button class="${e===n.emoji?'on':''}" data-e="${e}">${e}</button>`).join('')}</div>
  <p class="gh" style="margin:14px 0 8px">Colour</p><div class="trpick col">${TRCO.map(c=>`<button class="${c===n.color?'on':''}" data-c="${c}" style="background:${c}" aria-label="Colour"></button>`).join('')}</div>
  <button class="row trall" data-all><span><b>Add to every week</b><small>Otherwise only this week</small></span><span class="sw${n.all?' on':''}" aria-hidden="true"></span></button>
  <div class="sheet-ft"><button class="btn ghost" data-a="close">Cancel</button><button class="btn" data-ok>Add subject</button></div>`;
  const i=sheet.querySelector('#trSn');i.addEventListener('input',()=>{n.name=i.value;sheet.querySelector('#trPn').textContent=i.value||'Subject name'})}
A.trSubj=()=>{TRN={name:'',emoji:TREM[0],color:TRCO[0],all:trkLoad().weeks.length>1};openSheet('');trSubjDraw();
  sheet.onclick=e=>{const n=TRN;if(!n)return;const b=e.target.closest('button');if(!b)return;
    if(b.dataset.e){n.emoji=b.dataset.e;trSubjDraw();return}if(b.dataset.c){n.color=b.dataset.c;trSubjDraw();return}
    if(b.hasAttribute('data-all')){n.all=!n.all;trSubjDraw();return}
    if(b.hasAttribute('data-ok')){const nm=(n.name||'').trim();if(!nm){toast3('Enter a subject name');return}const id='s'+trkId(),mk=()=>({id,name:nm,emoji:n.emoji,color:n.color,tasks:[]});
      if(n.all)trkLoad().weeks.forEach(w=>w.subjects.push(mk()));else trkW().subjects.push(mk());TRN=null;trkSave();closeLayer();trDraw();toast3('Subject added')}}};
A.trTargets=()=>{const T=trkLoad(),w=trkW();if(!w.subjects.length){toast3('Add a subject first');return}
  openSheet(`<h2 id="sheetT">Weekly targets</h2><p class="sub">How many tasks do you want to finish in each subject this week?</p><div class="stack" style="gap:10px">${w.subjects.map(s=>{const d=s.tasks.filter(x=>x.done).length,g=T.goals[s.id]||10,p=Math.min(100,Math.round(d*100/g));
    return `<div class="card p trg" style="--sc:${trSafe(s.color)}"><div class="trg-h"><span class="trem">${esc3(s.emoji)}</span><b>${esc3(s.name)}</b><input class="inp" type="number" min="1" max="999" inputmode="numeric" value="${g}" data-g="${esc3(s.id)}" aria-label="Target for ${esc3(s.name)}"></div><span class="trbar"><i style="--p:${(p/100).toFixed(3)}"></i></span><small>${d} of ${g} done</small></div>`}).join('')}</div>
    <div class="sheet-ft"><button class="btn" data-a="close">Done</button></div>`);
  sheet.querySelectorAll('[data-g]').forEach(i=>i.addEventListener('change',()=>{T.goals[i.dataset.g]=Math.max(1,Math.min(999,parseInt(i.value)||1));i.value=T.goals[i.dataset.g];trkSave();trDraw()}))};
A.trGrowth=()=>{const T=trkLoad(),W=T.weeks,cw=trkW(),P=W.map(w=>trkStats(w).pct),best=P.indexOf(Math.max(...P)),avg=Math.round(P.reduce((a,b)=>a+b,0)/Math.max(W.length,1));
  openSheet(`<h2 id="sheetT">Your growth</h2><p class="sub">How much of each week you finished</p>
   <div class="trgw">${W.map((w,i)=>`<div class="${i===T.cur?'on':''}"><b>${P[i]?P[i]+'%':''}</b><i style="--h:${Math.max(.04,P[i]/100).toFixed(2)}"></i><span>W${i+1}</span></div>`).join('')}</div>
   <div class="mkh-st trgs"><div><b>${W.length}</b><small>Weeks</small></div><div><b>${avg}%</b><small>Average</small></div><div><b>W${best+1}</b><small>Best week</small></div></div>
   <p class="gh" style="margin:16px 0 8px">Subjects · ${esc3(cw.label)}</p>${cw.subjects.map(s=>{const d=s.tasks.filter(x=>x.done).length,t=s.tasks.length,p=t?Math.round(d*100/t):0;return `<div class="trgr" style="--sc:${trSafe(s.color)}"><span class="trem">${esc3(s.emoji)}</span><span class="trgr-b"><b>${esc3(s.name)}</b><span class="trbar"><i style="--p:${(p/100).toFixed(3)}"></i></span></span><em>${p}%</em></div>`}).join('')||'<p class="hint">No subjects yet.</p>'}
   <div class="sheet-ft"><button class="btn" data-a="close">Close</button></div>`)};
A.trWeeks=()=>{const T=trkLoad();openSheet(`<h2 id="sheetT">All weeks</h2><div class="stack" style="gap:8px;margin-top:8px">${T.weeks.map((w,i)=>{const s=trkStats(w);return `<div class="trwr${i===T.cur?' on':''}"><button data-a="trWeekGo" data-i="${i}"><b>${esc3(w.label)}</b><span class="trbar"><i style="--p:${(s.pct/100).toFixed(3)}"></i></span><small>${s.done} of ${s.total} done</small></button>${i>0?`<button class="trib" data-a="trDelWeek" data-i="${i}" aria-label="Delete ${esc3(w.label)}">${ic('trash',17)}</button>`:''}</div>`}).join('')}</div>
  <div class="sheet-ft"><button class="btn ghost" data-a="close">Close</button><button class="btn" data-a="trAddWeek">New week</button></div>`)};
A.trWeekGo=el=>{closeLayer();A.trWeek(el)};
A.trCarry=()=>{closeLayer();const T=trkLoad(),i=T.cur;if(i<1){toast3('There is no previous week');return}const prev=T.weeks[i-1],cur=T.weeks[i];let n=0;
  prev.subjects.forEach(ps=>{const p=ps.tasks.filter(t=>!t.done);if(!p.length)return;let cs=cur.subjects.find(x=>x.id===ps.id);if(!cs){cs={id:ps.id,name:ps.name,emoji:ps.emoji,color:ps.color,tasks:[]};cur.subjects.push(cs)}
    p.forEach(t=>{if(!cs.tasks.some(x=>x.text===t.text)){cs.tasks.push({id:trkId(),text:t.text,done:false});n++}})});
  trkSave();trDraw();toast3(n?`${n} pending task${n>1?'s':''} moved from ${prev.label}`:'No pending tasks in '+prev.label)};
A.trResetWeek=()=>{closeLayer();setTimeout(()=>trConfirm('Reset this week?','All tasks of this week will be marked as pending again.','Yes, reset',()=>{trkW().subjects.forEach(s=>s.tasks.forEach(t=>{t.done=false;delete t.at}));trkSave();trDraw();toast3('Week reset')}),250)};
A.trResetAll=()=>{closeLayer();setTimeout(()=>trConfirm('Delete everything?','<b>All weeks, subjects and tasks</b> will be deleted. This cannot be undone.','Yes, delete all',()=>{const T=trkLoad();LS.del(trkDayKey());T.cur=0;T.nid=1;T.weeks=[{id:'w1',label:'Week 1',subjects:[]}];T.goals={};trkSave();TR3.sel=-1;trDraw();toast3('Tracker reset')}),250)};
A.trMenu=()=>{const it=(a,i,t,s,c)=>`<button class="row${c?' '+c:''}" data-a="${a}"><span class="ti">${ic(i,19)}</span><span><b>${t}</b><small>${s}</small></span></button>`;
  openSheet(`<h2 id="sheetT">Tracker options</h2><div class="list trmn">${it('trRename','pen','Rename this week','Change the week name')}${trkLoad().cur>0?it('trCarry','swap','Carry over pending tasks','Copy unfinished tasks from '+esc3(trkLoad().weeks[trkLoad().cur-1].label)):''}${it('trAddWeek','cal','Add a new week','Copies your subjects with empty tasks')}${it('trSubj','book','Add a subject','In this week or every week')}${it('trTargets','target','Set targets','A task goal for each subject')}${it('trGrowth','chart','Growth','Progress across all weeks')}${it('trResetWeek','clock','Reset this week','Mark all tasks as pending')}${it('trResetAll','trash','Delete everything','All weeks, subjects and tasks','bad')}</div>`)};
['trSubj','trTargets','trGrowth','trRename'].forEach(k=>{const f=A[k];A[k]=el=>{if(layer){closeLayer();setTimeout(()=>f(el),250)}else f(el)}});
V3H.push([/^#\/t$/,()=>openTracker()]);
/* the account's copy arrived (another phone was newer): show it */
addEventListener('cbt-keep',()=>{try{if(top()&&top().key==='trk'){TR3.sel=-1;trDraw()}}catch(e){}});

/* ================= RANKS AND LEADERBOARDS in the new design =================
   Same server and cache as the classic Results page (app10.js): cbt_overall for the overall rank (average score
   over all tests), cbt_leaderboard for each test (first attempt per student), cached in the classic LBC with lbStale,
   and the classic list of tests that have ranks (lbTests). */
const RK3={ov:null,i:0,busy:0};
const rkFirst=x=>String(x.name||x.student||'Student').split(' ')[0];
const rkVal=x=>x.pct!=null?x.pct+'%':(x.score!=null?String(x.score):'');
function rkPod(top,me){const p=[top[1],top[0],top[2]];
  return `<div class="rkpod">${p.map((x,i)=>{if(!x)return '<div class="rkp z"></div>';const r=x.rank||(i===1?1:i===0?2:3),m=x.me||r===me;
    return `<div class="rkp r${Math.min(r,3)}${m?' me':''}"><span class="rkav">${esc3((rkFirst(x)[0]||'?').toUpperCase())}${r===1?`<i>${ic('crown',14)}</i>`:''}</span><b>${esc3(rkFirst(x))}${m?' (you)':''}</b><small>${esc3(rkVal(x))}</small>${x.cheat?'<em>Flagged</em>':''}<span class="rkst"><span>${r}</span></span></div>`}).join('')}</div>`}
function rkRows(top,me,mine){const rest=top.slice(3,10);
  return `${rest.length?`<div class="card rkl">${rest.map((x,i)=>{const r=x.rank||i+4,m=x.me||r===me;return `<div class="rkr${m?' me':''}"><span class="rkn">${r}</span><span class="rkav sm">${esc3((rkFirst(x)[0]||'?').toUpperCase())}</span><b>${esc3(x.name||x.student||'Student')}${m?' (you)':''}${x.cheat?' <em>Flagged</em>':''}</b><span class="rkv">${esc3(rkVal(x))}</span></div>`}).join('')}</div>`:''}
   ${me&&me>Math.min(top.length,10)?`<div class="card rkl"><div class="rkr me"><span class="rkn">${me}</span><span class="rkav sm">${esc3(((AUTH&&AUTH.name)||'Y')[0].toUpperCase())}</span><b>You</b><span class="rkv">${esc3(mine)}</span></div></div>`:''}`}
function rkOverall(){const b=RK3.ov;
  if(!b)return '<div class="card sk" style="height:180px"></div><div class="card sk" style="height:220px"></div>';
  if(!b.ok||!b.top||!b.top.length)return `<div class="card empty"><span class="ti">${ic('podium',22)}</span><b>No ranks yet</b><p>Take a test to get your overall rank.</p></div>`;
  const tot=b.total||1,beat=b.my_rank?(tot>1?Math.round((tot-b.my_rank)*100/(tot-1)):100):null;
  return `<section class="mkh rkh"><div class="mkh-top"><div><small>OVERALL RANK · AVERAGE OF ALL TESTS</small><b>${b.my_rank?'#'+b.my_rank:'–'}</b><span>${b.my_rank?`Ahead of ${beat}% of ${fmtN(tot)} students`:`${fmtN(tot)} students ranked`}</span></div><span class="ti qbic">${ic('podium',28)}</span></div>
    ${b.my_rank?`<span class="bar"><i style="--p:${(beat/100).toFixed(3)}"></i></span><div class="mkh-st"><div><b>${b.my_pct}%</b><small>Your average</small></div><div><b>${b.top[0].pct}%</b><small>Topper</small></div><div><b>${fmtN(tot)}</b><small>Students</small></div></div>`:''}</section>
   ${rkPod(b.top,b.my_rank)}${rkRows(b.top,b.my_rank,(b.my_pct!=null?b.my_pct+'%':''))}`}
function rkTest(t){const r=LBC[t.id];
  if(!r)return '<div class="card sk" style="height:150px"></div><div class="card sk" style="height:200px"></div>';
  const go=t.attempts||(typeof isClosed==='function'&&isClosed(t))?'':`<button class="btn sm" data-a="test" data-id="${esc3(t.id)}">Attempt now</button>`;
  if(r.ok&&r.hidden)return `<div class="card empty"><span class="ti">${ic('clock',22)}</span><b>Ranks come out later</b><p>Ranks will be shown after ${esc3(fmtWhen(r.result_at))}.</p>${go}</div>`;
  if(!r.ok||!r.top||!r.top.length)return `<div class="card empty"><span class="ti">${ic('podium',22)}</span><b>No ranks yet</b><p>Nobody has a rank in this test yet.</p>${go}</div>`;
  const solo=r.total<2;
  return `${r.my_rank?`<section class="mkh rkh"><div class="mkh-top"><div><small>YOUR RANK</small><b>#${r.my_rank}<em> of ${fmtN(r.total)}</em></b><span>${esc3(t.title)}</span></div><span class="ti qbic">${ic('medal',28)}</span></div>
     <div class="mkh-st rk4"><div><b>${r.my_score}</b><small>Your score</small></div><div><b>${solo?'–':r.percentile}</b><small>Percentile</small></div><div><b>${r.avg}</b><small>Average</small></div><div><b>${r.top_score}</b><small>Topper</small></div></div></section>`
    :`<div class="card rkna"><p>${t.attempts?'Only a first attempt submitted on time gets a rank.':'You have not taken this test yet.'}</p>${t.attempts?'':go}</div>`}
   ${rkPod(r.top,r.my_rank)}${rkRows(r.top,r.my_rank,r.my_score)}<p class="hint" style="text-align:center">${fmtN(r.total)} student${r.total===1?'':'s'} ranked · first attempt per student</p>`}
function rkView(){return {t:'Ranks and leaderboards',s:'Overall and for every test',key:'rank',html:()=>{let T=[];try{T=lbTests()}catch(e){}RK3.i=Math.min(RK3.i,T.length);
  return `<div class="chips rktabs"><button class="${RK3.i===0?'on':''}" data-a="rkTab" data-i="0">${ic('podium',14)} Overall</button>${T.map((t,i)=>`<button class="${RK3.i===i+1?'on':''}" data-a="rkTab" data-i="${i+1}">${esc3(t.title)}</button>`).join('')}</div>
   <div class="rkbody">${RK3.i===0?rkOverall():rkTest(T[RK3.i-1])}</div>`},
  after:()=>{const a=$('#scrB .rktabs .on');if(a)try{a.parentNode.scrollLeft=a.offsetLeft-a.parentNode.clientWidth/2+a.clientWidth/2}catch(e){}}}}
async function rkLoad(t){if(!t)return;try{lbStale(t.id)}catch(e){}if(LBC[t.id])return;let r=null;try{r=await rpc('cbt_leaderboard',{p_test:t.id})}catch(e){}LBC[t.id]=r&&r.ok?r:{ok:false}}
async function openRanks(){closeLayer();RK3.i=0;if(!(top()&&top().key==='rank'))push(rkView());else redraw();
  let r=null;try{r=await rpc('cbt_overall',{})}catch(e){}RK3.ov=r||{ok:false};if(r&&r.ok){try{if(typeof INS!=='undefined'&&INS)INS.b=r}catch(e){}}
  if(top()&&top().key==='rank'&&RK3.i===0)qbKeep()}
A.rkTab=async el=>{RK3.i=+el.dataset.i;qbKeep();if(!RK3.i)return;let T=[];try{T=lbTests()}catch(e){}const t=T[RK3.i-1],k=RK3.i;await rkLoad(t);if(top()&&top().key==='rank'&&RK3.i===k)qbKeep()};
A.ranks=()=>openRanks();
V3H.push([/^#\/r$/,()=>openRanks()]);
V3H.push([/^#\/h$/,()=>A.hist()]);   // the "Result is out" notification opens Test history

/* ================= RESULTS (Home tile): one page, segments side by side =================
   Waiting · History · Leaderboard · Analysis · Mistakes. The tabs on top and a left-right swipe move between them (no
   long page); each segment is a short preview with a button to its full page. Same data as Test history and Ranks.
   v185: every segment is one design, not small boxes: a dark top in the theme's hero colours (gauge, podium or graph)
   and one sheet below with plain rows. Subjects have a quiet colour of their own (rhSub, from the series name).
   The page of one series (histSerView) is made of the same parts. */
const RH={i:0,an:0};
const RH_SEG=[['wait','Waiting'],['hist','History'],['lb','Leaderboard'],['ana','Analysis'],['mk','Mistakes']];
const rhPct=(a,b)=>b>a?Math.max(0,Math.min(100,(nowMs()-a)/(b-a)*100)).toFixed(1):0;
const rhKey=t=>{t=String(t||'').toLowerCase();const k=[['chem',/chem/],['phy',/phys/],['bio',/bio|botan|zoolog/],['math',/math/]].filter(x=>x[1].test(t));return k.length===1?k[0][0]:''};   // two subjects in the name = a mixed series
const rhSub=t=>'sj-'+(rhKey(t)||'all');
/* the navy (hero colour) bar: header of the page and the phone's status bar */
function rhBar(on){const was=scr.classList.contains('rhx');scr.classList.toggle('rhx',on);if(on||was)try{setMeta(getComputedStyle($('#app3')).getPropertyValue(on?'--rh1':'--bg').trim())}catch(e){}}
/* the gauge sweeps once, when the page is opened; later redraws keep it still */
const rhArcEnd=()=>{if(RH.an)setTimeout(()=>{RH.an=0},1000)};
function rhArc(p,mid,cap,cd){p=Math.max(0,Math.min(100,p||0));const d='M16 144A134 134 0 0 1 284 144';
  return `<div class="rh-arc"><svg viewBox="0 0 300 160" aria-hidden="true"><path class="t" d="${d}"/>${p>0||cd?`<path class="v${RH.an&&!RM?' an':''}" d="${d}" pathLength="100" stroke-dasharray="${p} 200"${cd?` data-cda="${cd}"`:''}/>`:''}</svg><div>${mid}${cap?`<p>${cap}</p>`:''}</div></div>`}
const rhNone=(i,t,p)=>`${rhArc(0,`<i class="rh-ic">${ic(i,40)}</i><strong>${t}</strong>`,'')}<p class="rh-hint">${p}</p>`;
const rhRing=(title,p)=>{const k=rhKey(title);return `<span class="rh-ring ${rhSub(title)}"><svg viewBox="0 0 56 56" aria-hidden="true"><circle class="t" cx="28" cy="28" r="25.5"/>${p>0?`<circle class="v" cx="28" cy="28" r="25.5" pathLength="100" stroke-dasharray="${Math.min(100,p)} 200" transform="rotate(-90 28 28)"/>`:''}</svg>${ic(k?QD_IC[k]:'layers',22)}</span>`};
const rhRow=(act,ring,b,small,em,side)=>`<${act?'button':'div'} class="rh-row"${act?' '+act:''}>${ring}<span class="rh-nm"><b>${b}</b><small>${small}</small></span><span class="rh-pc"><b>${em}</b><small>${side}</small></span></${act?'button':'div'}>`;
const rhMore=(act,i,t)=>`<button class="rh-more" ${act}>${ic(i,18)}<span>${t}</span>${ic('right',16)}</button>`;
const rhGo1=`<button class="btn blk" data-a="tab" data-tab="test">${ic('tests',16)}Go to your tests</button>`;
const rhDay=d=>fD(d,{day:'numeric',month:'short'});
const rhOpen=g=>`data-a="histOpen" data-id="${esc3(g.id||'')}" data-k="${esc3(g.id||('t:'+g.title))}"`;
/* one test of a series: its best score on a bar, best and latest, and how far it moved since the first attempt */
function rhTest(g){const n=g.att.length,best=Math.max(0,g.best),last=Math.max(0,rawPct(g.last)),up=n>1?Math.round((rawPct(g.last)-rawPct(g.first))*10)/10:0;
  return `<button class="rh-test" ${rhOpen(g)}><span class="a"><b>${esc3(g.title)}</b><em>${best}%</em></span><small>${dS(g.last.at)}, ${n} attempt${n===1?'':'s'}</small><span class="rh-bar"><i style="width:${Math.min(100,best)}%"></i></span>
   <span class="c">${n>1?`<span>Latest <b>${last}%</b></span>${up?`<span class="${up>0?'up':'dn'}">${up>0?'+':''}${up}% since 1st</span>`:''}`:'<span>Best score so far</span>'}<u>See result${ic('right',14)}</u></span></button>`}
function rhWait(){const W=C().pending||[];raLoad();
  if(!W.length){const G=histGroups().slice(0,3);
    return `<section class="rh-hero">${rhNone('check','No result is waiting','When a live test holds its result back, its countdown runs here.')}</section>
     <section class="rh-sheet">${G.length?`<h3>Your latest results</h3>${G.map(g=>{const p=Math.max(0,rawPct(g.last)),s=(g.s&&g.s.title)||'';return rhRow(rhOpen(g),rhRing(s||g.title,p),esc3(g.title),esc3(s||'Test'),p+'%',rhDay(g.last.at))}).join('')}${rhMore('data-a="hist"','hist','Full test history')}`:rhGo1}</section>`}
  const L=W.slice().sort((a,b)=>(a.result_at||9e15)-(b.result_at||9e15)),f=L[0],ra=f.result_at||0;   // the next result to come out is in the gauge
  return `<section class="rh-hero">${ra?rhArc(+rhPct(f.at,ra),`<small>Result in</small><b class="cd" data-cdw="${ra}">${cdTxt(ra-nowMs())}</b>`,`${dayWord(ra)}, ${fT(ra)}`,`${+f.at||0},${ra}`):rhArc(0,`<i class="rh-ic">${ic('clock',40)}</i><strong>Result is on its way</strong>`,'')}<p class="rh-hint"><b>${esc3(f.title||titleOf(f))}</b></p></section>
   <section class="rh-sheet"><h3>Waiting for result</h3>${L.slice(0,4).map(p=>{const r=p.result_at||0,t=tOf(p.test_id),se=t&&sOf(t.series_id),s=(se&&se.title)||'';
     return `<div class="rh-w">${rhRing(s||p.title,0)}<div><b>${esc3(p.title||titleOf(p))}</b>${s?`<small>${esc3(s)}</small>`:''}<small>Submitted ${dayWord(p.at)}, ${fT(p.at)}</small>${r?`<small>Result, rank and answer key: <b>${dayWord(r)}, ${fT(r)}</b></small>${raBell(p.test_id)}`:''}</div></div>`}).join('')}
   ${rhMore('data-a="hist"','hist',W.length>4?`See all ${W.length} waiting`:'Full test history')}</section>`}
function rhHist(){const G=histGroups();
  if(!G.length)return `<section class="rh-hero">${rhNone('hist','No tests yet','Your results appear here once you attempt a test.')}</section><section class="rh-sheet">${rhGo1}</section>`;
  const S=histSeries(G),att=allRes().length,avg=Math.round(G.reduce((a,g)=>a+Math.max(0,g.best),0)/G.length);
  return `<section class="rh-hero">${rhArc(avg,`<b>${avg}%</b>`,'Average best score')}<p class="rh-duo"><span><b>${fmtN(G.length)}</b> test${G.length===1?'':'s'}</span><span><b>${fmtN(att)}</b> attempt${att===1?'':'s'}</span></p></section>
   <section class="rh-sheet"><h3>Your test series</h3>${S.slice(0,5).map(x=>rhRow(`data-a="histSer" data-id="${esc3(x.id)}"`,rhRing(x.title,x.avg),esc3(x.title),`${x.G.length} test${x.G.length===1?'':'s'}, ${x.att} attempt${x.att===1?'':'s'}`,x.avg+'%',rhDay(x.last))).join('')}
   ${rhMore('data-a="hist"','hist','Full test history'+(S.length>5?` (${S.length} series)`:''))}</section>`}
function rhLb(){const b=RK3.ov;
  if(!b)return '<section class="rh-hero"><div class="rh-load"></div></section><section class="rh-sheet"><div class="card sk" style="height:180px"></div></section>';
  const btn=`<button class="btn blk" data-a="f" data-k="league">${ic('crown',16)}My weekly league</button>${rhMore('data-a="ranks"','medal','Ranks for every test')}`;
  if(!b.ok||!b.top||!b.top.length)return `<section class="rh-hero">${rhNone('podium','No ranks yet','Take a test to get your overall rank.')}</section><section class="rh-sheet">${btn}</section>`;
  const me=(x,r)=>x.me||r===b.my_rank,tot=b.total||1;
  return `<section class="rh-hero"><div class="rh-pod">${[b.top[1],b.top[0],b.top[2]].map((x,i)=>{const r=x?x.rank||[2,1,3][i]:0;return x?`<div class="p${[2,1,3][i]}"><span class="pa">${i===1?ic('crown',20):''}${esc3((rkFirst(x)[0]||'?').toUpperCase())}</span><b>${me(x,r)?'You':esc3(rkFirst(x))}</b><small>${esc3(rkVal(x))}</small><i>${r}</i></div>`:'<div></div>'}).join('')}</div></section>
   <section class="rh-sheet">${b.my_rank?`<div class="rh-me"><em>${fmtN(b.my_rank)}</em><span><b>You</b><small>${tot>1?(b.my_rank<tot?`Ahead of ${Math.round((tot-b.my_rank)*100/(tot-1))}% of ${fmtN(tot)} students`:`Out of ${fmtN(tot)} students`):'The only student ranked so far'}</small></span><strong>${b.my_pct!=null?b.my_pct+'%':''}</strong></div>`:'<h3>Overall ranks</h3>'}
   ${b.top.slice(3,6).map((x,i)=>{const r=x.rank||i+4;return me(x,r)?'':`<div class="rh-lr"><em>${r}</em><b>${esc3(x.name||x.student||'Student')}</b><span>${esc3(rkVal(x))}</span></div>`}).join('')}${btn}</section>`}
/* the last 8 scores as one gold line */
function rhLine(P){const n=P.length,mx=Math.max(20,...P)*1.05,X=i=>n===1?180:24+i*312/(n-1),Y=p=>150-p/mx*116,pt=P.map((p,i)=>`${X(i).toFixed(1)} ${Y(p).toFixed(1)}`);
  return `<svg class="rh-line" viewBox="0 0 360 176" role="img" aria-label="Your last ${n} scores: ${P.map(p=>p+'%').join(', ')}"><path class="b" d="M24 150H336"/>${n>1?`<path class="f" d="M${X(0)} 150L${pt.join('L')}L${X(n-1)} 150Z"/><path class="l" d="M${pt.join('L')}"/>`:''}<circle cx="${X(n-1)}" cy="${Y(P[n-1])}" r="5.5"/>${P.map((p,i)=>{const lo=(i===0||P[i-1]>p)&&(i===n-1||P[i+1]>p)&&n>1;return `<text x="${X(i).toFixed(1)}" y="${(Y(p)+(lo?20:-12)).toFixed(1)}"${i===n-1?' class="on"':''}>${Math.round(p)}</text>`}).join('')}</svg>`}
function rhAna(){const R=allRes();
  if(!R.length)return `<section class="rh-hero">${rhNone('chart','Nothing to analyse yet','Attempt a test to see your scores and trend.')}</section><section class="rh-sheet">${rhGo1}</section>`;
  const P=R.map(rawPct),avg=Math.max(0,Math.round(P.reduce((a,b)=>a+b,0)/P.length*10)/10),best=Math.max(0,...P),L=P.slice(-8).map(p=>Math.max(0,p)),S=histSeries(histGroups()).sort((a,b)=>b.avg-a.avg);
  return `<section class="rh-hero"><div class="rh-top"><b>${avg}%</b><p><strong>Average score</strong><span>Best ${best}%, ${fmtN(R.length)} attempt${R.length===1?'':'s'}</span></p></div>${rhLine(L)}<p class="rh-hint">${L.length>1?`Your last ${L.length} scores in %, newest on the right`:'Your first score. The graph grows with every attempt.'}</p></section>
   <section class="rh-sheet"><h3>Average best by series</h3>${S.slice(0,5).map(x=>`<div class="rh-sb ${rhSub(x.title)}"><b>${esc3(x.title)}</b><em>${x.avg}%</em><span class="rh-bar"><i style="width:${Math.min(100,x.avg)}%"></i></span></div>`).join('')}
   ${rhMore('data-a="tab" data-tab="stats"','chart','Open Analytics')}</section>`}
function rhMk(){const S=histSeries(histGroups()).map(x=>({t:x.title,n:x.G.reduce((a,g)=>a+(+g.last.wrong||0),0)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n),n=S.reduce((a,x)=>a+x.n,0),btn='<button class="btn blk" data-a="rhMk">'+ic('mistake',16)+'Open Mistake notebook</button>';
  if(!n)return `<section class="rh-hero">${rhNone('mistake','Mistake notebook','Every wrong and skipped question from your tests, to revise before the exam.')}</section><section class="rh-sheet">${btn}</section>`;
  return `<section class="rh-hero"><div class="rh-top"><b>${fmtN(n)}</b><p><strong>Wrong answer${n===1?'':'s'}</strong><span>In the latest attempt of each test</span></p></div><p class="rh-hint l">Revise them before the exam: every wrong and skipped question is in your notebook.</p></section>
   <section class="rh-sheet"><h3>Where they come from</h3>${S.slice(0,5).map(x=>`<div class="rh-sb ${rhSub(x.t)}"><b>${esc3(x.t)}</b><em>${fmtN(x.n)}</em><span class="rh-bar"><i style="width:${(x.n/S[0].n*100).toFixed(0)}%"></i></span></div>`).join('')}${btn}</section>`}
function rhSet(k){k=Math.max(0,Math.min(RH_SEG.length-1,k));if(k===RH.i)return;RH.i=k;
  $('#scrB').querySelectorAll('.rh-tabs button').forEach((b,j)=>{b.classList.toggle('on',j===RH.i);b.setAttribute('aria-selected',String(j===RH.i))});
  const a=$('#scrB .rh-tabs .on');if(a)try{a.parentNode.scrollTo({left:a.offsetLeft-a.parentNode.clientWidth/2+a.clientWidth/2,behavior:RM?'auto':'smooth'})}catch(e){}}
/* the top chip follows the page while it is still moving (rAF), not after it stops; a tap on a chip jumps the chip first and ignores the pages in between */
let rhGo=-1,rhGoT=0;
function rhSync(){const p=$('#scrB .rh-pg');if(!p)return;const w=Math.max(1,p.clientWidth),x=p.scrollLeft/w;
  if(rhGo>=0){if(Math.abs(x-rhGo)<.02){rhGo=-1;clearTimeout(rhGoT)}return}
  rhSet(Math.round(x))}
function resHubView(){return {t:'Results',s:'',key:'rhub',leave:()=>{histLeave();rhBar(false)},html:()=>{const W=(C().pending||[]).length,F={wait:rhWait,hist:rhHist,lb:rhLb,ana:rhAna,mk:rhMk};
  return `<div class="rh-tabs" role="tablist"><div>${RH_SEG.map((x,i)=>`<button role="tab" aria-selected="${i===RH.i}" class="${i===RH.i?'on':''}" data-a="rhTab" data-i="${i}">${x[1]}${x[0]==='wait'&&W?`<small>${W}</small>`:''}</button>`).join('')}</div></div>
   <div class="rh-pg">${RH_SEG.map((x,i)=>`<div class="rh-pn" role="tabpanel" aria-label="${x[1]}">${F[x[0]]()}</div>`).join('')}</div>`},
  after:()=>{histAfter();rhArcEnd();const p=$('#scrB .rh-pg');if(!p)return;p.scrollLeft=RH.i*p.clientWidth;rhGo=-1;let raf=0;p.addEventListener('scroll',()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;rhSync()})},{passive:true});
    const a=$('#scrB .rh-tabs .on'),b=$('#scrB .rh-tabs>div');if(a&&b)try{b.scrollLeft=a.offsetLeft-b.clientWidth/2+a.clientWidth/2}catch(e){}}}}
async function openResHub(){closeLayer();RH.i=(C().pending||[]).length?0:1;RH.an=1;push(resHubView());
  let r=null;try{r=await rpc('cbt_overall',{})}catch(e){}RK3.ov=r||{ok:false};
  if(top()&&top().key==='rhub'){const e=$$('#scrB .rh-pn')[2];if(e)e.innerHTML=rhLb()}}   // only the Leaderboard part: the rest does not move
A.rhTab=el=>{const i=+el.dataset.i,p=$('#scrB .rh-pg');if(!p)return;rhGo=i;clearTimeout(rhGoT);rhGoT=setTimeout(()=>{rhGo=-1},900);rhSet(i);p.scrollTo({left:i*p.clientWidth,behavior:RM?'auto':'smooth'})};
A.rhMk=()=>openMistakes();

/* ================= LEVEL UP (v109): weekly leagues, daily streak with Streak Shields, 10 levels, awards =================
   XP comes from the student's real work (supabase_v97_levelup.sql: cbt_xp_me). The LEVEL comes from the weekly league
   (supabase_v98_leagues.sql: cbt_league): leagues of up to 45 students at the same level, whatever test series; at the
   end of the week the top third climbs a level (100+ XP that week), the bottom third drops one, the middle holds.
   Level 10 is Aspiron Doctor: a golden "Dr." before the name, kept for good. Before v98 is run everyone shows level 1
   and the league says "starts soon"; before v97 the test XP is worked out here (xpLocal). */
const LVL3=[ // [XP Mark (total XP needed), name, line, colour 1, colour 2]
 [0,'Aspirant','Every topper started here','#c99366','#7a4a26'],
 [250,'Seeker','Curious and showing up','#a9b4c8','#5a6680'],
 [750,'Scholar','Basics getting stronger','#f0c24f','#a8731a'],
 [1500,'Achiever','Scores are climbing','#4cc8bf','#1d6f73'],
 [2500,'Ranker','In the rank race now','#a07cf0','#5634ad'],
 [4000,'Topper','Among the best of the batch','#f07cb6','#a3336f'],
 [6000,'Elite','Discipline few can match','#6c86f5','#2b3aa3'],
 [9000,'Legend','Others follow your lead','#8fd15a','#3d7a1d'],
 [13000,'Mastermind','One step from the white coat','#6fd3f5','#2272b3'],
 [20000,'Aspiron Doctor','The golden Dr. title and the Stethoscope','#ffe08a','#b27a1c']];
const DR3=LVL3.length-1,LG_MIN=100;
const lvAt=n=>{const i=Math.max(0,Math.min(DR3,(+n||1)-1)),L=LVL3[i],N=LVL3[i+1];return {i,n:i+1,name:L[1],line:L[2],c1:L[3],c2:L[4],mark:L[0],nextName:N?N[1]:null,nextMark:N?N[0]:null}};
const ZN3={up:['Climb zone','zup','Finish here to go one level up'],stay:['Hold zone','shield','Finish here to keep your level'],down:['Drop zone','zdn','Finish here and you go one level down'],ready:['Ready to climb','lock','In the Climb zone, but the XP Mark is not reached yet']};
const zSec=z=>z==='ready'?'up':z;   // "ready" rows sit in the Climb zone part of the list
/* awards: [key, name, what to do, tier 1 bronze · 2 silver · 3 gold · 4 platinum, icon, [have, need]] */
const AW3=[
 ['first','First Step','Submit your first test',1,'play',m=>[m.tests,1]],
 ['climb1','First Climb','Finish a week in the Climb zone',1,'zup',m=>[m.promos,1]],
 ['s7','Week on Fire','Keep a 7-day streak',2,'flame',m=>[m.best_streak,7]],
 ['top3','Podium Finish','Finish a week in the top 3 of your league',2,'medal',m=>[m.top3,1]],
 ['live10','Live Warrior','Take 10 live tests',2,'live',m=>[m.live,10]],
 ['p500','PYQ Hunter','Get 500 practice questions right',2,'pyq',m=>[m.practice,500]],
 ['champ','League Champion','Finish a week 1st in your league',3,'crown',m=>[m.wins,1]],
 ['acc5','Sharpshooter','90%+ accuracy in 5 tests (30+ answered)',3,'target',m=>[m.acc90,5]],
 ['full25','Marathoner','Finish 25 full tests',3,'timer',m=>[m.full,25]],
 ['s30','Unstoppable','Keep a 30-day streak',3,'flame',m=>[m.best_streak,30]],
 ['climb5','High Flyer','Climb 5 times',3,'spark',m=>[m.promos,5]],
 ['c5000','Question Crusher','5000 right answers in tests',4,'check',m=>[m.correct,5000]],
 ['s100','Iron Will','Keep a 100-day streak',4,'flame',m=>[m.best_streak,100]],
 ['dr','Golden Stethoscope','Reach Level 10, Aspiron Doctor',4,'steth',m=>[m.dr?1:0,1]]];
const TIER3=['','Bronze','Silver','Gold','Platinum'];
const awList=m=>AW3.map(a=>{const [h,n]=a[5](m||{});return {k:a[0],name:a[1],how:a[2],tier:a[3],ic:a[4],have:Math.min(+h||0,n),need:n,on:(+h||0)>=n}});
const awCount=m=>awList(m).filter(a=>a.on).length;

/* v183: level badges, medals, profile frames and scenes are 3D pictures made in Blender (folder lvl-img/), the same on every
   screen. b_<level 0-9> badge, b_…_l the locked one, m_<award key> medal, f_<key> avatar, ring_<1-4> frame, tall_<0-9> the
   scene on the Level page. The …_s files are 15 turned angles in one strip; they load only when a medal is opened. */
const LIM=n=>`lvl-img/${n}.webp?v=1`;
function crest(i,sz,o){i=Math.max(0,Math.min(DR3,i|0));o=o||{};
  return `<img class="crest${o.cls?' '+o.cls:''}" src="${LIM('b_'+i+(o.lock&&i?'_l':''))}" width="${sz}" height="${sz}" alt="Level ${i+1}, ${esc3(LVL3[i][1])}" draggable="false">`}
const medalI=(k,sz,on)=>`<img class="lu-md" src="${LIM('m_'+k+(on?'':'_l'))}" width="${sz}" height="${sz}" alt="" draggable="false">`;
/* a badge or a medal that turns: drag it left or right (touch, mouse, or the arrow keys) */
const spinH=(k,sz,label)=>l5Lite()?`<img class="lu-md" src="${LIM(k)}" width="${sz}" height="${sz}" alt="${esc3(label||'')}" draggable="false">`
  :`<div class="lu-spin" data-noswipe tabindex="0" role="img" aria-label="${esc3(label||'')}. Drag to turn it" style="--s:${sz}px;background-image:url(${LIM(k+'_s')})"></div>`;
function spinRun(box){if(!box)return;box.querySelectorAll('.lu-spin').forEach(e=>{if(e.dataset.r)return;e.dataset.r=1;let f=5,hand=false,sx=0,sf=0;
  const set=v=>{f=Math.max(0,Math.min(14,v));e.style.backgroundPositionX=(Math.round(f)/14*100)+'%'};
  e.addEventListener('pointerdown',ev=>{hand=true;sx=ev.clientX;sf=f;try{e.setPointerCapture(ev.pointerId)}catch(x){}});
  e.addEventListener('pointermove',ev=>{if(hand&&(ev.buttons||ev.pointerType==='touch'))set(sf+(ev.clientX-sx)/14)});
  e.addEventListener('keydown',ev=>{if(ev.key==='ArrowLeft'||ev.key==='ArrowRight'){ev.preventDefault();hand=true;set(f+(ev.key==='ArrowRight'?1:-1))}});
  if(RM){set(5);return}
  const t0=performance.now(),go=t=>{if(hand||!e.isConnected)return;const k=(t-t0)/1000;set(k<1.3?14-9*(1-Math.pow(1-k/1.3,3)):5+3.2*Math.sin((k-1.3)*.9));requestAnimationFrame(go)};set(14);requestAnimationFrame(go)})}

/* ---- profile picture: a 3D avatar with a background, or the student's own photo; and a frame that opens with the level ----
   Kept in the profile (cbt_pf_<mobile>): av (avatar), bg (background 0-13), fr (frame 0-4), pins (medals on the profile),
   target (marks), box (how many daily boxes were opened: each one opens a new background). A photo is shown only to the student. */
const AV3=[['m1','Boy, short curls'],['f1','Girl, long hair'],['m2','Boy, glasses'],['f2','Girl, bun and glasses'],['m3','Boy, curly hair'],['f3','Girl, hijab'],['m4','Boy, turban'],['f4','Girl, braid'],['m5','Boy, short hair'],['f5','Girl, ponytail'],['m6','Doctor, boy'],['f6','Doctor, girl']];
const AVDR=['m6','f6'],AVB={m:['m1','m2','m3','m5'],f:['f1','f2','f4','f5']};
const BG3=[['#dfe5ee'],['#f1e4c8'],['#d7e6dc'],['#ecd9d3'],['#dcd6ea'],['#cfd3da'],['#1f2128'],['#8d1f2e'],['#f3dca0','#b5822a'],['#a9e0cf','#1f7a62'],['#bcd3f7','#2d4f9e'],['#f7c0a4','#b3432f'],['#d9c2f3','#5b3a9c'],['#f4f0e6','#3a3d46']],BGFREE=8,BOXN=BG3.length-BGFREE;
const FR3=['None','Bronze','Silver','Gold laurel','Doctor'],FRLV=[1,1,3,5,10];
const bgCss=b=>{const c=BG3[b]||BG3[0];return c[1]?`linear-gradient(150deg,${c[0]},${c[1]})`:c[0]};
const l5Hash=s=>{let h=7;for(const c of String(s||''))h=(h*31+c.charCodeAt(0))>>>0;return h};
/* nobody chose yet: an avatar worked out from the name (from the profile's gender for the student), always the same one */
const avAuto=(n,g)=>{const h=l5Hash(n),L=g==='Female'?AVB.f:g==='Male'?AVB.m:AVB.m.concat(AVB.f);return {av:L[h%L.length],bg:(h>>4)%6,fr:0}};
/* values from the server or an old phone are checked: a known avatar, background and frame, and only what the level allows */
function faceFix(x,auto,lv,photo){const av=AV3.some(a=>a[0]===x.av)&&(!AVDR.includes(x.av)||lv>=10)?x.av:'',bg=+x.bg,fr=+x.fr;
  return {photo:photo||'',av:av||auto.av,bg:Number.isInteger(bg)&&BG3[bg]&&av?bg:auto.bg,fr:FR3[fr]&&lv>=FRLV[fr]?fr:0}}
const shortNm=n=>{const w=String(n||'').trim().split(/\s+/);return w.length>1?w[0]+' '+w[w.length-1][0].toUpperCase()+'.':w[0]};
const myFace=()=>{const o=stuProf(),p=o.photo&&/^data:image\/(jpeg|png|webp);base64,/.test(o.photo)?o.photo:'';return faceFix(o,avAuto(shortNm(stuName()),o.gender),xpMe().dr?10:myLv().n,p)};
const faceOf=x=>x&&x.me?myFace():faceFix(x||{},avAuto(x&&x.name),x&&x.dr?10:(x&&x.level)||1,'');
const faceI=f=>f.photo?`<img src="${esc3(f.photo)}" alt="" draggable="false">`:`<img src="${LIM('f_'+f.av)}" alt="" draggable="false" style="background:${bgCss(f.bg)}">`;
/* the picture, its frame (o.fr) and the level badge on its side (o.lv = level index) */
const luPf=(f,sz,o)=>{o=o||{};return `<span class="lu-pf${o.cls?' '+o.cls:''}" style="--s:${sz}px">${faceI(f)}${o.fr?`<img class="fr" src="${LIM('ring_'+o.fr)}" alt="">`:''}${o.lv!=null?`<span class="bd">${crest(o.lv,Math.round(sz*.66))}</span>`:''}</span>`};

/* ---- data ---- */
const XP3={me:lsGet('cbt_v3_xp',null),at:0,busy:false,off:false,bp:'all',B:{all:null,week:null},bAt:{all:0,week:0},L:null,lAt:0,lOff:false};
const xpKey=()=>'cbt_v3_xpl_'+((AUTH&&AUTH.mobile)||'');
const weekStart=()=>{const d=new Date(nowMs());d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d.getTime()};
function skWalk(days){const D=[...days].sort((a,b)=>a-b),today=day0(nowMs()),ws=weekStart(),wk=[];let st=0,best=0,sh=1,miss=0,i=0;
  let d=D.length?D[0]:today;for(let x=ws;x<Math.min(d,ws+7*DAY);x+=DAY)wk.push('none');
  for(;d<=today;d=day0(d+DAY*1.5)){let s;if(i<D.length&&D[i]===d){i++;st++;miss=0;s='done';if(st%7===0&&sh<2)sh++;best=Math.max(best,st)}
    else if(d<today){miss++;if(st>0&&miss===1&&sh>0){sh--;s='shield'}else{s=st>0?'broke':'miss';st=0}}else s='today';if(d>=ws)wk.push(s)}
  while(wk.length<7)wk.push('next');return {streak:st,best_streak:best,shields:sh,week:wk.slice(0,7)}}
function xpLocal(){const R=allRes(),T={},ws=weekStart(),today=day0(nowMs());R.forEach(r=>{(T[r.test_id]=T[r.test_id]||[]).push(r)});
  const m={ok:true,local:true,xp:0,week_xp:0,tests:0,live:0,full:0,correct:0,attempted:0,practice:0,acc90:0,parts:{live:0,first:0,re:0,bonus:0,practice:0}};
  Object.keys(T).forEach(id=>{const t=tOf(id)||{};T[id].sort((a,b)=>a.at-b.at).forEach((r,j)=>{const c=r.correct||0,w=r.wrong||0,sk=r.skipped||0,n=j+1;
    const lv=n===1&&!t.practice&&!!t.closes_at&&!r.late&&r.at<=t.closes_at&&r.at>=(t.opens_at||0),base=lv?3*c:n===1?2*c:n===2?c:0,
      bonus=n===1&&c+w+sk>=10&&c+w>=.9*(c+w+sk)?(lv?20:10):0;
    m.xp+=base+bonus;if(r.at>=ws)m.week_xp+=base+bonus;m.parts[lv?'live':n===1?'first':'re']+=base;m.parts.bonus+=bonus;
    if(n===1){m.tests++;m.attempted+=c+w;if(bonus)m.full++;if(c+w>=30&&c>=.9*(c+w))m.acc90++}if(lv)m.live++;if(n<=2)m.correct+=c})});
  const per={};R.forEach(r=>{const d=day0(r.at);per[d]=(per[d]||0)+(r.correct||0)+(r.wrong||0)});
  const days=new Set(Object.keys(per).filter(d=>per[d]>=SKGOAL).map(Number)),td=per[today]||0;
  return Object.assign(m,skWalk(days),{today:{qs:td,test_qs:td,practice_qs:0,done:td>=SKGOAL},series:(curSeries()||{}).title||''})}
const xpMe=()=>{const m=XP3.me&&XP3.me.ok?XP3.me:xpLocal();return Object.assign({level:1,dr:false,promos:0,top3:0,wins:0},m)};
const xpNow=()=>xpMe().xp||0;
const myLv=()=>lvAt(xpMe().level);
const isDr=()=>!!xpMe().dr;
/* a name with the golden Dr. title in front and the stethoscope badge after it (HTML; the name itself is escaped) */
const nmH=(n,dr)=>`${dr?'<span class="drp">Dr.</span> ':''}<span class="nmt">${esc3(n||'Student')}</span>${dr?`<i class="drb" aria-label="Golden Stethoscope">${ic('steth',11)}</i>`:''}`;
const stuNameH=()=>nmH(stuName(),isDr());
function xpLoad(force){if(XP3.busy||XP3.off||typeof AUTH==='undefined'||!AUTH)return;if(!force&&Date.now()-XP3.at<45000)return;XP3.busy=true;XP3.at=Date.now();
  rpc('cbt_xp_me',{}).then(r=>{XP3.busy=false;if(r&&r.ok){XP3.me=r;lsSet('cbt_v3_xp',r);xpSeen(r)}else if(r&&r.error==='server'&&(r.status===404||r.status===400))XP3.off=true;
    xpRedraw()}).catch(()=>{XP3.busy=false})}
function xpRedraw(){try{const v=top();if(v&&v.key==='lvl')qbKeep();else if(!scrOpen()&&S.tab==='home')softRender()}catch(e){}}
/* what happened since the last look: last week's league result (climb = celebration, drop = a sheet, hold = a line),
   else the XP gained (+N pill). The first look only remembers. */
function xpSeen(m){const k=xpKey(),was=lsGet(k,null),xp=m.xp||0,lw=m.last&&m.last.week||'';lsSet(k,{xp,wk:lw,lv:m.level||1});if(!was)return;
  if(lw&&lw!==was.wk){const z=m.last.zone;if(z==='up')lvWhenFree(()=>lvCelebrate(lvAt(m.last.to).i,m.last));else if(z==='down')lvWhenFree(()=>lgDropSheet(m.last));else if(z==='ready')lvWhenFree(()=>toast3(`Climb zone last week (#${m.last.rank})! Reach the XP Mark to climb next time.`));else lvWhenFree(()=>toast3(`Last week: #${m.last.rank} in your league. You hold Level ${m.last.to}.`));return}
  if(xp>was.xp)lvWhenFree(()=>xpPill(xp-was.xp))}
let LVW=null;
function lvWhenFree(fn){const t0=Date.now();clearInterval(LVW);const ok=()=>{try{return document.visibilityState==='visible'&&!layer&&!OB.el&&!(typeof INTEST!=='undefined'&&INTEST)&&!document.body.classList.contains('intest')&&!root.querySelector('.lvc,.ob3,.qs')}catch(e){return false}};
  if(ok()){setTimeout(fn,500);return}LVW=setInterval(()=>{if(ok()){clearInterval(LVW);setTimeout(fn,500)}else if(Date.now()-t0>180000)clearInterval(LVW)},1200)}
function cuRun(box){if(!box)return;box.querySelectorAll('[data-cu]').forEach(el=>{const to=+el.dataset.cu||0;if(RM||to<=0){el.textContent=fmtN(to);return}
  const t0=performance.now(),dur=Math.min(1400,500+to/8);const f=t=>{const k=Math.min(1,(t-t0)/dur),e=1-Math.pow(1-k,3);el.textContent=fmtN(Math.round(to*e));if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)})}
/* XP earned: a pill pops up at the bottom, flies up to the XP number at the top of Home, the number bumps and counts up.
   It waits until the "Test submitted" screen is closed and Home is showing; without the XP chip it stays a small pill at the top. */
function xpPill(n,tries){if(!root||n<=0)return;tries=tries||0;
  const chip=S.tab==='home'&&!scrOpen()&&!layer?root.querySelector('.hb-sc[data-k="xp"]'):null;
  if(!chip&&tries<150&&(scrOpen()||layer||S.tab!=='home')){setTimeout(()=>xpPill(n,tries+1),1200);return}
  const p=document.createElement('div');p.className='xp-pill';p.innerHTML=`${ic('xp',16)}<b>+${fmtN(n)} XP</b><small>earned</small>`;
  root.appendChild(p);p.addEventListener('click',()=>{p.remove();openF('lvl')});
  const r=chip&&chip.getBoundingClientRect();
  if(!chip||RM||!p.animate||r.bottom<0||r.top>innerHeight){setTimeout(()=>p.classList.add('out'),2600);setTimeout(()=>p.remove(),3200);return}
  p.classList.add('fly');p.innerHTML=`<i class="xhex">${ic('xp',16)}</i><b>+${fmtN(n)} XP</b>`;
  const w=p.offsetWidth,h=p.offsetHeight,x0=innerWidth/2-w/2,y0=innerHeight-170-h,x1=r.left+r.width/2-w/2,y1=r.top+r.height/2-h/2,
    b=chip.querySelector('b'),to=xpNow(),from=Math.max(0,to-n),k=v=>v>=10000?(Math.round(v/100)/10)+'k':fmtN(v),
    ease=u=>u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2,sw=(x1<innerWidth/2?-1:1)*Math.min(70,innerWidth*.16);   // a gentle curve, not a straight line
  p.style.left='0px';p.style.top='0px';if(b)b.textContent=k(from);
  const T=4200,K=[],pt=(x,y,sc,o,off)=>K.push({transform:`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${sc})`,opacity:o,offset:off});
  pt(x0,y0+36,.6,0,0);pt(x0,y0-4,1.07,1,.13);pt(x0,y0,1,1,.2);pt(x0,y0-6,1,1,.36);   // rises in softly, rests, floats a little
  for(let q=1;q<=30;q++){const u=q/30,e=ease(u),cx=(x0+x1)/2+sw,cy=(y0+y1)/2,   // then glides up to the XP number, shrinking
    x=(1-e)*(1-e)*x0+2*(1-e)*e*cx+e*e*x1,y=(1-e)*(1-e)*(y0-6)+2*(1-e)*e*cy+e*e*y1;pt(x,y,1-.58*e,u>.9?(1-u)*8+.2:1,.36+.56*u)}
  pt(x1,y1,.3,0,1);
  const a=p.animate(K,{duration:T,easing:'linear',fill:'forwards'});
  const land=()=>{if(!chip.isConnected)return;chip.classList.add('xp-hit');setTimeout(()=>chip.classList.remove('xp-hit'),1300);
    const t0=performance.now(),d=Math.min(2400,900+n*7),f=t=>{const q=Math.min(1,(t-t0)/d);if(b&&b.isConnected)b.textContent=k(Math.round(from+(to-from)*(1-Math.pow(1-q,3))));if(q<1)requestAnimationFrame(f)};requestAnimationFrame(f)};
  setTimeout(land,T*.9);a.onfinish=()=>p.remove()}

/* ---- climb celebration: rays, the new crest, confetti (not in lite mode / reduced motion) ---- */
function lvCelebrate(i,last){if(!root)return;const L=lvAt(i+1),dr=i===DR3,lite=l5Lite();
  const o=document.createElement('div');o.className='lvc'+(dr?' dr':'');o.setAttribute('role','dialog');o.setAttribute('aria-label','Level up');
  o.style.setProperty('--c1',L.c1);o.style.setProperty('--c2',L.c2);
  o.innerHTML=`<canvas class="lvc-cf"></canvas><div class="lvc-in"><div class="lvc-cr">${i&&!RM&&!lite?`<span class="a">${crest(i-1,210)}</span>`:''}<span class="b">${spinH('b_'+i,240,'Level '+L.n+' badge')}</span></div>
   <b class="lvc-n">${dr?`<span class="drp">Dr.</span> ${esc3(stuName())}`:esc3(L.name)}</b>
   <p>${dr?'You reached Aspiron Doctor. The golden <b>Dr.</b> now shows before your name, and the Golden Stethoscope is yours for good.':`${last&&last.rank?`You finished #${last.rank} of ${last.n} in your league and reached Level ${L.n}. `:`You reached Level ${L.n}. `}A new league starts now.`}</p>
   <div class="lvc-b"><button class="btn ghost" data-k="board">${ic('trophy',16)}My league</button><button class="btn" data-k="ok">${dr?'Wear it proudly':'Continue'}</button></div></div>`;
  root.appendChild(o);requestAnimationFrame(()=>o.classList.add('on'));setTimeout(()=>spinRun(o),RM||lite||!i?0:750);
  const shut=k=>{o.classList.remove('on');o.classList.add('off');setTimeout(()=>o.remove(),450);if(k==='board')openF('league')};
  o.addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(b)shut(b.dataset.k)});
  setTimeout(()=>{const f=o.querySelector('[data-k="ok"]');f&&f.focus({preventScroll:true})},500);
  if(!RM&&!lite)confetti(o.querySelector('canvas'),dr?['#ffe08a','#f7c948','#fff4cf','#b27a1c']:['#f3dca0','#c9973a','#fff3cf',L.c1])}
function lgDropSheet(l){const L=lvAt(l.to);
  openSheet(`<div class="lgd"><span class="lgd-c">${crest(L.i,84)}</span><b>Back to Level ${L.n} · ${esc3(L.name)}</b><p>You finished #${l.rank} of ${l.n} last week, in the Drop zone. A fresh league starts now: finish in the top third to climb back.</p>
   <div class="sheet-ft"><button class="btn ghost" data-a="close">Close</button><button class="btn" data-a="skGo">${ic('play',16)}Start now</button></div></div>`)}
function confetti(cv,cols){try{const W=cv.width=innerWidth,H=cv.height=innerHeight,g=cv.getContext('2d'),N=Math.min(140,Math.round(W/3));
  const P2=Array.from({length:N},()=>({x:W/2+(Math.random()-.5)*40,y:H*.42,vx:(Math.random()-.5)*14,vy:-Math.random()*15-5,r:Math.random()*6+4,a:Math.random()*6,va:(Math.random()-.5)*.3,c:cols[Math.random()*cols.length|0],s:Math.random()<.5}));
  const t0=performance.now();const f=t=>{const k=(t-t0)/1000;g.clearRect(0,0,W,H);P2.forEach(p=>{p.vy+=.38;p.vx*=.99;p.x+=p.vx;p.y+=p.vy;p.a+=p.va;g.save();g.translate(p.x,p.y);g.rotate(p.a);g.globalAlpha=Math.max(0,1-k/2.6);g.fillStyle=p.c;
    if(p.s)g.fillRect(-p.r/2,-p.r/4,p.r,p.r/2);else{g.beginPath();g.arc(0,0,p.r/2.6,0,7);g.fill()}g.restore()});if(k<2.6&&cv.isConnected)requestAnimationFrame(f);else g.clearRect(0,0,W,H)};requestAnimationFrame(f)}catch(e){}}

/* ---- streak pieces ---- */
const SKD=['M','T','W','T','F','S','S'],SKGOAL=25;   // daily goal: 25 questions answered (same as supabase_v97)
const skIc={done:'flame',shield:'shield',broke:'x',miss:'',today:'',next:'',none:''};
function skWeek(m){const W=m.week||[],td=(new Date(nowMs()).getDay()+6)%7;return `<div class="skw">${SKD.map((d,i)=>{const s=W[i]||'next';return `<span class="skd ${s}${i===td?' td':''}" style="--i:${i}"><small>${d}</small><i>${skIc[s]?ic(skIc[s],s==='done'?18:15):''}</i></span>`}).join('')}</div>`}
function skCard(m){const t=m.today||{},prog=t.done?1:Math.min(1,(t.qs||0)/SKGOAL),sh=m.shields||0,on=(m.streak||0)>0;
  return `<button class="card skc${on?' on':''}" data-a="skOpen" aria-label="Streak ${m.streak||0} days, open details">
   <div class="skc-t"><span class="skf${t.done?' lit':''}">${ic('flame',20)}</span><div><b><span data-cu="${m.streak||0}">${fmtN(m.streak||0)}</span> day streak</b><small>${t.done?'Today’s goal done':on?'Do today\'s goal to keep it':'Start a streak today'}</small></div>
    <span class="skc-sh" aria-label="${sh} Streak Shield${sh===1?'':'s'}">${[0,1].map(k=>`<i class="${k<sh?'on':''}">${ic('shield',15)}</i>`).join('')}</span></div>
   ${skWeek(m)}
   <div class="skg"><span class="bar"><i style="--p:${prog.toFixed(3)}"></i></span><small>${t.done?`Goal done · ${fmtN(t.qs||0)} questions today`:`Today: ${Math.min(SKGOAL,t.qs||0)}/${SKGOAL} questions`}</small></div></button>`}
function skSheet(){const m=xpMe(),t=m.today||{},sh=m.shields||0,q=Math.min(SKGOAL,t.qs||0),sk=m.streak||0;
  const h=t.done?`${sk} day streak, safe today!`:sk>0?`Keep your ${sk}-day streak!`:(m.best_streak||0)>0?'Restart your streak!':'Start your streak!';
  const sub=t.done?'Goal done for today. Come back tomorrow and keep the fire going.':`Answer ${SKGOAL-q} more question${SKGOAL-q===1?'':'s'} today. Tests and practice both count.`;
  openSheet(`<div class="sk4${t.done?' done':''}"><div class="sk4-r">${ringSvg(q/SKGOAL,'run')}<div class="sk4-c"><b><span data-cu="${q}">${q}</span><em>/${SKGOAL}</em></b><small>Questions today</small></div>${t.done?`<i class="sk4-fl">${ic('flame',28)}</i>`:''}</div>
   <h2>${h}</h2><p>${sub}</p>
   ${skWeek(m)}
   <div class="sk4-s"><span>${[0,1].map(k=>`<i class="${k<sh?'on':''}">${ic('shield',15)}</i>`).join('')}</span><small><b>${sh} Streak Shield${sh===1?'':'s'}</b> · saves one missed day</small><em>${ic('flame',13)}Best ${fmtN(m.best_streak||0)}</em></div>
   <button class="btn blk sk4-go" data-a="skGo">${ic('play',16)}${t.done?'Keep practising':'Complete my streak'}</button>
   <button class="btn ghost blk" data-a="skHow">${ic('info',16)}What’s a streak?</button></div>`);
  cuRun(sheet)}
A.skOpen=()=>skSheet();
A.skGo=()=>{closeLayer();setTimeout(()=>go('test'),200)};


/* ---- full-screen stories (v111): bars on top, tap right / Next to go on, tap left / Back to go back; the phone's Back closes ---- */
let STY=null;
function story(slides,o){o=o||{};if(!root)return;if(STY)stClose(true);
  const el=document.createElement('div');el.className='sty'+(o.cls?' '+o.cls:'');el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label',o.label||'How it works');
  el.innerHTML=`<i class="sty-bg"></i><i class="sty-orb a"></i><i class="sty-orb b"></i><div class="sty-top"><div class="sty-bars">${slides.map(()=>'<i><b></b></i>').join('')}</div><button class="sty-x" data-k="x" aria-label="Close">${ic('x',20)}</button></div>
   <div class="sty-st" aria-live="polite"></div><div class="sty-tap" aria-hidden="true"><span data-k="prev"></span><span data-k="next"></span></div>
   <div class="sty-ft"><button class="btn ghost" data-k="prev">${ic('back',16)}Back</button><button class="btn" data-k="next">Next${ic('right',16)}</button></div>`;
  root.appendChild(el);const S={el,slides,i:-1,o,t:0,h:false};STY=S;
  try{history.pushState({v3sty:1},'',location.href);S.h=true}catch(e){}
  requestAnimationFrame(()=>el.classList.add('on'));
  el.addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(!b||STY!==S)return;const k=b.dataset.k;
    if(k==='x')stClose();else if(k==='prev'){if(S.i>0)stGo(S.i-1)}else if(S.i>=slides.length-1)stClose();else stGo(S.i+1)});
  stGo(o.start||0)}
function stGo(i){const S=STY;if(!S)return;i=Math.max(0,Math.min(S.slides.length-1,i));const dir=i>=S.i?'f':'b';S.i=i;const s=S.slides[i],last=i===S.slides.length-1;
  S.el.style.setProperty('--sc',s.c||'#d6a23a');S.el.style.setProperty('--sd',(S.o.auto||0)+'ms');
  const st=S.el.querySelector('.sty-st');st.innerHTML=`<div class="sty-s ${dir}"><div class="sty-art">${s.art}</div>${s.k?`<small class="sty-k">${s.k}</small>`:''}<h2>${s.h}</h2><p>${s.p}</p></div>`;
  S.el.querySelectorAll('.sty-bars>i').forEach((b,j)=>{b.className=j<i?'done':j===i?(S.o.auto&&!RM&&!last?'on run':'on'):''});
  const pb=S.el.querySelector('.sty-ft [data-k="prev"]'),nb=S.el.querySelector('.sty-ft [data-k="next"]');pb.style.visibility=i?'':'hidden';
  nb.innerHTML=last?`${S.o.last||'Got it'}${ic('check',16)}`:`Next${ic('right',16)}`;
  clearTimeout(S.t);if(S.o.auto&&!RM&&!last)S.t=setTimeout(()=>{if(STY===S&&S.i===i)stGo(i+1)},S.o.auto);
  try{s.run&&s.run(st)}catch(e){}}
function stClose(now,fromPop){const S=STY;if(!S)return;clearTimeout(S.t);STY=null;
  if(S.h&&!fromPop){popIgnore++;clearTimeout(settleT);settleT=setTimeout(flushSettle,700);try{history.back()}catch(e){flushSettle()}}
  if(now){S.el.remove();return}S.el.classList.remove('on');S.el.classList.add('off');setTimeout(()=>S.el.remove(),420);try{S.o.done&&S.o.done()}catch(e){}}
addEventListener('keydown',e=>{if(!STY)return;if(e.key==='Escape')stClose();else if(e.key==='ArrowRight')stGo(STY.i+1);else if(e.key==='ArrowLeft')stGo(STY.i-1)});
const cuTo=(el,to,ms)=>{if(!el)return;if(RM){el.textContent=to;return}const t0=performance.now();const f=t=>{const k=Math.min(1,(t-t0)/ms);el.textContent=Math.round(to*(1-Math.pow(1-k,3)));if(k<1&&el.isConnected)requestAnimationFrame(f)};requestAnimationFrame(f)};
const ringSvg=(p,cls)=>`<svg class="rg ${cls||''}" viewBox="0 0 120 120" aria-hidden="true"><circle class="rg-b" cx="60" cy="60" r="52"/><circle class="rg-f" cx="60" cy="60" r="52" pathLength="100" style="--p:${(Math.max(0,Math.min(1,p))*100).toFixed(1)}"/></svg>`;
/* the XP crystal */
const xpGem=sz=>`<svg class="gem" viewBox="0 0 100 100" width="${sz}" height="${sz}" aria-hidden="true"><defs><linearGradient id="gmA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f7ff"/><stop offset=".5" stop-color="#c9d4f2"/><stop offset="1" stop-color="#8592c4"/></linearGradient></defs>
  <path d="M50 4 90 27v46L50 96 10 73V27z" fill="url(#gmA)" stroke="#fff" stroke-width="2"/><path d="M50 4 50 50 10 27z" fill="#fff" opacity=".5"/><path d="M50 4 90 27 50 50z" fill="#fff" opacity=".2"/><path d="M10 73 50 50 50 96z" fill="#3a4680" opacity=".18"/><path d="M90 73 50 50 50 96z" fill="#3a4680" opacity=".3"/><path d="M10 27 50 50 10 73z" fill="#fff" opacity=".12"/>
  <text x="50" y="61" text-anchor="middle" font-family="Geist,system-ui,sans-serif" font-weight="800" font-size="30" fill="#3d4878">XP</text><path class="gem-sp" d="M76 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fff"/></svg>`;
const wkCell=(d,s,extra)=>`<span class="sa-c ${s}" style="--i:${extra||0}"><small>${d}</small><i>${s==='done'?ic('flame',18):s.startsWith('shield')?ic('shield',18):s==='miss'?ic('x',14):''}</i></span>`;

/* the streak story */
function streakStory(){const n=SKGOAL;
  story([
   {c:'#f0592b',k:'HOW IT WORKS',h:'The daily streak rule',p:`Answer <b>${n} questions</b> in a day: in tests, PYQ, Question bank or Question of the Day. The ring fills and your streak grows by one.`,
    art:`<div class="sa-ring">${ringSvg(1,'run')}<div class="sa-ring-c"><b class="sa-n">0</b><small>/${n} Questions</small></div><i class="sa-fl">${ic('flame',30)}</i></div>`,
    run:st=>cuTo(st.querySelector('.sa-n'),n,1500)},
   {c:'#3d6fe0',k:'MISSED ONE DAY',h:'Streak Shield saves you',p:'Miss one day and a Streak Shield is used: your streak is safe (it does not grow that day). You start with 1 shield.',
    art:`<div class="sa-wk">${wkCell('T','done',0)}${wkCell('W','done',1)}${wkCell('T','shield sh-drop',2)}${wkCell('F','today',3)}</div><div class="sa-note">${ic('shield',16)}Shield used, streak safe</div>`},
   {c:'#1f9a5c',k:'EARN MORE',h:'7 days in a row = +1 shield',p:'Every 7 days in a row earns one more Streak Shield. You can keep 2 at a time, so your streak is safer the longer it gets.',
    art:`<div class="sa-wk sm">${['M','T','W','T','F','S','S'].map((d,i)=>wkCell(d,'done',i)).join('')}</div><div class="sa-gain"><i>${ic('shield',26)}</i><b>+1</b></div>`},
   {c:'#d9443a',k:'MISSED TWO DAYS',h:'The streak breaks',p:'Two days missed in a row (or one day with no shield) and the streak starts again from 0. Answer 25 questions tomorrow to start a new one!',
    art:`<div class="sa-wk">${wkCell('T','done',0)}${wkCell('W','done',1)}${wkCell('T','miss',2)}${wkCell('F','miss',3)}</div><div class="sa-broke">${ic('flame',44)}<i></i></div>`}
  ],{label:'What is a streak',cls:'sty-sk',last:'Start my streak'})}

/* the Level Up story: XP, league, levels, the two keys */
function lvStory(start){const L=myLv();
  story([
   {c:L.c1,k:'INTRODUCING',h:'Aspiron Level Up',p:'Practise, earn XP, climb weekly leagues and become an <span class="drp">Dr.</span> Aspiron Doctor. Here is how, in one minute.',
    art:`<div class="sa-hero"><i class="sa-rays"></i>${crest(L.i,130,{cls:'float'})}</div>`},
   {c:'#6c86f5',k:'WHAT IS XP?',h:'XP = Experience Points',p:'You earn XP for every <b>right answer</b>. XP decides your rank in your league, and your total XP opens the next level.',
    art:`<div class="sa-gem">${xpGem(130)}<i class="sa-shadow"></i></div>`},
   {c:'#ef5a50',k:'XP IN TESTS',h:'Every right answer counts',p:'Submit the test to get your XP. Flagged tests give none.',
    art:`<div class="sa-tbl">${[['live','Live test','3 XP','each right answer'],['play','First attempt','2 XP','each right answer'],['redo','Re-attempt','1 XP','one re-attempt per test'],['trophy','Full test bonus','+20','+10 when not live']].map((x,i)=>`<div class="sa-tr" style="--i:${i}"><span>${ic(x[0],18)}</span><div><b>${x[1]}</b><small>${x[3]}</small></div><em>${x[2]}</em></div>`).join('')}</div>`},
   {c:'#1d9c8f',k:'XP IN PRACTICE',h:'1 XP per question you get right',p:'PYQ Analyzer, Question bank and Question of the Day: each question gives XP once, the first time you get it right.',
    art:`<div class="sa-chips">${[['pyq','PYQ'],['qb','Question bank'],['spark','Question of the Day']].map((x,i)=>`<span style="--i:${i}">${ic(x[0],18)}${x[1]}<b>+1</b></span>`).join('')}</div>`},
   {c:'#34a86b',k:'WEEKLY LEAGUE',h:'45 students, one week',p:'Every Monday you play with up to 45 students at your level, from every test series. On Sunday night: <b class="zu">top 15 climb</b>, <b class="zs">middle 15 hold</b>, <b class="zd">bottom 15 drop</b>.',
    art:`<div class="sa-dots">${Array.from({length:45},(_,j)=>`<i class="${j<15?'u':j<30?'s':'d'}" style="--i:${j}"></i>`).join('')}</div>`},
   {c:'#d99a2b',k:'10 LEVELS',h:'From Aspirant to Dr.',p:'Each level has its own crest. At Level 10 a golden <span class="drp">Dr.</span> shines before your name, with the Golden Stethoscope.',
    art:`<div class="sa-crests">${LVL3.map((_,j)=>`<span style="--i:${j}">${crest(j,j===DR3?62:46)}</span>`).join('')}</div>`},
   {c:'#8a63e8',k:'HOW YOU CLIMB',h:'Two keys open the next level',p:'1. Your total XP reaches the level’s <b>XP Mark</b>.<br>2. You finish the week in the <b>Climb zone</b>.<br>Both done on Sunday night = one level up!',
    art:`<div class="sa-keys"><span class="k1">${ic('xp',26)}<b>XP Mark</b></span><em>+</em><span class="k2">${ic('zup',26)}<b>Climb zone</b></span><i class="sa-eq">${ic('right',18)}</i><span class="k3">${crest(Math.min(DR3,L.i+1),58)}</span></div>`}
  ],{label:'How Level Up works',auto:6500,start:start||0,last:'Let’s climb',done:()=>lsSet('cbt_v3_lvintro',1)})}
A.lvHow=el=>lvStory(+(el&&el.dataset&&el.dataset.s)||0);
A.skHow=()=>{closeLayer();setTimeout(streakStory,250)};

/* XP on a test card: what this student gets for each right answer here */
function xpTag(t){if(!t)return '';const n=nowMs(),a=t.attempts||0,live=!t.practice&&!!t.closes_at&&n<=t.closes_at;
  const v=live&&!a?3:a===0?2:a===1?1:0;if(!v)return '';
  const q=+t.questions||0;   // total XP this test can give = questions x XP per right answer (live 3, first 2, re-attempt 1)
  if(!q)return `<span class="xpt${v===3?' hot':''}" title="XP for every right answer">${ic('xp',12)}${v} XP<small>/right</small></span>`;
  return `<span class="xpt${v===3?' hot':''}" title="${q} questions x ${v} XP = ${q*v} XP">${ic('xp',12)}${fmtN(q*v)} XP</span>`}

/* ---- a row that slides left-right, with ‹ › buttons ---- */
const carH=(id,inner)=>`<div class="car"><div class="car-t" id="${id}" data-noswipe>${inner}</div></div>`;
const carNav=(id,label)=>`<span class="car-n"><button class="car-b l" data-a="carGo" data-c="${id}" data-d="-1" aria-label="Previous ${label}">${ic('back',16)}</button><button class="car-b r" data-a="carGo" data-c="${id}" data-d="1" aria-label="Next ${label}">${ic('right',16)}</button></span>`;
A.carGo=el=>{const t=root.getElementById(el.dataset.c);if(!t)return;const c=t.firstElementChild,w=c?c.getBoundingClientRect().width+12:t.clientWidth*.8;t.scrollBy({left:(+el.dataset.d)*w,behavior:RM?'auto':'smooth'})};
/* each row keeps its place when the page is drawn again (new data); the first time it starts on the given card */
let CARS={};
function carSync(first){$$('.car').forEach(c=>{const t=c.querySelector('.car-t');if(!t||t.dataset.sy)return;t.dataset.sy=1;const id=t.id;
  if(CARS[id]!=null)t.scrollLeft=CARS[id];else if(first&&first[id]){const e=t.querySelector(first[id]);if(e){t.scrollLeft=e.offsetLeft-(t.clientWidth-e.offsetWidth)/2;CARS[id]=t.scrollLeft}}
  const f=()=>{CARS[id]=t.scrollLeft;$$(`.car-b[data-c="${id}"]`).forEach(b=>{b.disabled=b.dataset.d<0?t.scrollLeft<4:t.scrollLeft+t.clientWidth>=t.scrollWidth-4})};t.addEventListener('scroll',f,{passive:true});f()})}

/* ---- v183: Level Up, new design ----
   ONE page with four tabs: Level, League, Ranks, Medals. Every tab opens on a dark studio that fills the top of the screen,
   behind the header; the rest is a sheet over it. The profile page (My profile) has the same top. The pictures are in lvl-img/. */
const l5An=()=>!!ENT&&Date.now()-ENT<2000&&!RM;   // play the entrance only on the first draw after a tap
const l5Lite=()=>document.documentElement.hasAttribute('data-lite');
const LU={tab:'level',all:false,sd:null,step:1};
const LUT=[['level','Level'],['league','League'],['ranks','Ranks'],['medals','Medals']];
const XPWAYS=[['live','Live test','3 XP','Each right answer'],['play','First attempt','2 XP','Each right answer, any day after'],['redo','Re-attempt','1 XP','Each right answer, one re-attempt per test'],['trophy','Full test bonus','+20 / +10','Answer 90% of a test: +20 live, +10 otherwise'],['pyq','Practice','1 XP','Each PYQ, Question bank or Question of the Day you get right']];
const cdTo=ms=>{const s=Math.max(0,ms-nowMs())/1000,d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return d?`${d} day${d===1?'':'s'} ${h} hour${h===1?'':'s'}`:h?`${h} hour${h===1?'':'s'} ${m} min`:`${m} min`};
const lgMine=()=>{const L=XP3.L;return L&&L.ok&&L.in?(L.members||[]).find(x=>x.me)||null:null};
const DRSTAR=5000;   // after Dr. (20,000 XP) one golden star for every 5,000 XP more
const drStars=xp=>Math.max(0,Math.floor(((xp||0)-LVL3[DR3][0])/DRSTAR));
const lvNameH=i=>i===DR3?'<span class="drp">Dr.</span> Aspiron':esc3(LVL3[i][1]);
const luStg=(h,k)=>`<section class="lu-stg ${k||''}${l5An()?' in':''}">${h}</section>`;
const luH=(t,s)=>`<div class="lu-sh"><h2>${t}</h2>${s||''}</div>`;
const luRow=(i,t,s,a,k)=>`<button class="lu-row" data-a="${a}"${k?` data-k="${k}"`:''}><span class="t">${ic(i,19)}</span><span><b>${t}</b><small>${s}</small></span>${ic('right',17)}</button>`;
const luMsg=(t,b,btn)=>`<h1>${t}</h1><p>${b}</p>${btn||''}`;
const luWait='<div class="lu-wait" aria-label="Loading"></div>';

/* ---- tab 1: Level ---- */
function luProg(m){const L=myLv(),dr=L.i===DR3,xp=m.xp||0,st=drStars(xp),from=dr?LVL3[DR3][0]+st*DRSTAR:L.mark,to=dr?from+DRSTAR:L.nextMark;return {L,dr,xp,st,to,p:Math.max(.05,Math.min(.95,(xp-from)/Math.max(1,to-from)))}}
function luKeys(m){const {L,dr,xp,st,to}=luProg(m),r=lgMine(),z=r&&r.zone,okC=z==='up'||z==='ready',wk=m.week_xp||0,th=(XP3.L&&XP3.L.third)||15,at=r?`You are #${r.rank}`:XP3.lOff?'Starts soon':'Not joined yet';
  const K=dr?[[1,'star',`Next Dr. star at ${fmtN(to)} XP`,fmtN(to-xp)+' to go'],[r&&z!=='down','check','Stay out of the Drop zone',at]]
   :[[xp>=to,'check',`Reach ${fmtN(to)} XP`,xp>=to?'Done':fmtN(to-xp)+' to go'],[wk>=LG_MIN,'check',`Earn ${LG_MIN} XP this week`,`${fmtN(Math.min(wk,LG_MIN))} of ${LG_MIN}`],[okC,'check',`Finish the week in the top ${th}`,at]];
  return `<div class="lu-keys">${K.map(k=>`<div><span class="ck${k[0]?' on':''}">${k[0]?ic(k[1],15):''}</span><span>${k[2]}</span><em>${k[3]}</em></div>`).join('')}</div>`}
/* today: three things to do, all counted from the student's real work; all three done = the daily box opens */
function luToday(m){const t=m.today||{},d0=day0(nowMs());let full=false;try{full=allRes().some(r=>{const c=(r.correct||0)+(r.wrong||0),n=c+(r.skipped||0);return day0(r.at)===d0&&n>=10&&c>=.9*n})}catch(e){}
  const q=t.done?SKGOAL:Math.min(SKGOAL,t.qs||0),pq=Math.min(15,t.practice_qs||0);
  return [['flame',`Answer ${SKGOAL} questions`,'Keeps your streak alive',q/SKGOAL,'skGo',''],['pyq','Practise 15 questions','PYQs and Question bank, 1 XP for each right answer',pq/15,'f','pyq'],['play','Finish one full test','Answer 90% of it for the bonus XP',full?1:0,'skGo','']]}
const boxKey=()=>'cbt_v3_box_'+((AUTH&&AUTH.mobile)||''),boxDay=()=>{const d=new Date(nowMs());return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()};
const boxN=()=>{const n=+stuProf().box;return Number.isInteger(n)&&n>0?Math.min(BOXN,n):0};
function luBox(left){const got=lsGet(boxKey(),'')===boxDay(),n=boxN(),all=n>=BOXN,rd=!left&&!got&&!all;
  return `<div class="lu-box${rd?' rd':''}"><img src="${LIM('gift')}" width="72" height="72" alt=""><div><b>Daily box</b><small>${all?`All ${BOXN} box backgrounds are yours.`:got?'Opened. A new box comes tomorrow.':left?`Finish ${left} more to open it`:'Ready. A new background for your avatar.'}</small></div>${rd?'<button class="btn sm lu-gold" data-a="luBox">Open</button>':''}</div>`}
A.luBox=()=>{const m=xpMe();if(luToday(m).some(q=>q[3]<1)||lsGet(boxKey(),'')===boxDay()||boxN()>=BOXN)return;const n=boxN()+1,o=Object.assign({},stuProf(),{box:n});try{pfSave(o)}catch(e){toast3('Could not save. Please try again.');return}
  lsSet(boxKey(),boxDay());hap(10);qbKeep();const f=Object.assign(myFace(),{bg:BGFREE+n-1,photo:''});
  openSheet(`<div class="lu-c"><span class="pop">${luPf(f,130,{fr:f.fr})}</span><h2 id="sheetT">New background</h2><p>${stuProf().photo?'You use your own photo now. The background shows behind a 3D avatar.':'Use it behind your avatar any time.'}</p></div><div class="lu-two"><button class="btn ghost" data-a="close">Later</button><button class="btn" data-a="luWear" data-k="${BGFREE+n-1}">${stuProf().photo?'Choose an avatar':'Wear it now'}</button></div>`)};
A.luWear=el=>{const b=+el.dataset.k,o=stuProf();if(o.photo){closeLayer();setTimeout(()=>openF('custom'),220);return}const f=myFace();try{pfSave(Object.assign({},o,{av:f.av,bg:b}))}catch(e){}pfFresh();closeLayer();qbKeep();toast3('Looking good')};
function luLevel(m){const {L,dr,xp,to,p}=luProg(m),Q=luToday(m),left=Q.filter(q=>q[3]<1).length;
  return `${luStg(`<button class="lu-scn" data-a="lvRoad" aria-label="See all 10 levels"><img src="${LIM('tall_'+L.i)}" alt="Level ${L.n} badge${dr?'':`, next is ${esc3(L.nextName)}`}"><span class="lu-chip">${ic('layers',16)}All levels</span></button>
   <div class="lu-hb"><div class="lu-hn"><div><small>Level ${L.n} of ${LVL3.length}</small><h1>${lvNameH(L.i)}</h1></div><div><b data-cu="${xp}">${fmtN(xp)}</b><small>${dr?'total XP':`of ${fmtN(to)} XP`}</small></div></div>
    <div class="lu-ride"><span class="bar"><i style="--p:${p.toFixed(3)}"></i></span><span class="me" style="left:${(p*100).toFixed(1)}%">${luPf(myFace(),38)}</span></div>
    ${luKeys(m)}<button class="btn lu-gold blk" data-a="luEarn">${ic('xp',18)}Earn XP now</button></div>`,'top')}
   <div class="lu-b">${luH('Today',`<small>${left?`${3-left} of 3 done`:'All done'}</small>`)}
    <section class="card lu-ls">${Q.map(q=>{const d=q[3]>=1;return `<button class="lu-q${d?' dn':''}" data-a="${q[4]}"${q[5]?` data-k="${q[5]}"`:''}><span class="t">${ic(q[0],21)}</span><span><b>${q[1]}</b>${q[3]>0&&!d?`<span class="bar"><i style="--p:${q[3].toFixed(3)}"></i></span>`:`<small>${q[2]}</small>`}</span>${d?`<span class="ok">${ic('check',17)}</span>`:'<span class="btn sm ghost">Go</span>'}</button>`}).join('')}${luBox(left)}</section>
    ${skCard(m)}
    <section class="card lu-ls">${luRow('layers','All 10 levels','See the full road to Dr.','lvRoad')}${luRow('chart','Where your XP came from','Live tests, other tests and practice','luSrc')}${luRow('info','How Level Up works','XP, leagues and levels in one minute','lvHow')}</section></div>`}
A.luEarn=()=>{openSheet(`<h2 id="sheetT">Earn XP</h2><p class="sub">Every right answer counts.</p><div class="card lu-ls">${XPWAYS.map(x=>`<div class="lu-q"><span class="t">${ic(x[0],20)}</span><span><b>${x[1]}</b><small>${x[3]}</small></span><b class="n">${x[2]}</b></div>`).join('')}</div><div class="sheet-ft"><button class="btn ghost" data-a="close">Close</button><button class="btn" data-a="skGo">${ic('play',16)}See my tests</button></div>`)};
/* where the XP came from, and how long the next level takes at this week's pace */
A.luSrc=()=>{const m=xpMe(),p=m.parts||{},{L,dr,xp,st}=luProg(m),wk=m.week_xp||0,K=[['Live tests','live','#d9584a'],['First attempts','first','#4f6fc0'],['Practice','practice','#2b9a92'],['Full test bonus','bonus','#d9a02c'],['Re-attempts','re','#8a63cc']].map(k=>[k[0],+p[k[1]]||0,k[2]]).sort((a,b)=>b[1]-a[1]),mx=Math.max(1,K[0][1]),tot=K.reduce((a,k)=>a+k[1],0),
   wks=v=>{const n=Math.max(1,Math.ceil(v/Math.max(1,wk)));return n+' week'+(n===1?'':'s')};
  const pace=dr?(wk?`At this pace your next Dr. star comes in about ${wks(LVL3[DR3][0]+(st+1)*DRSTAR-xp)}.`:'Every 5,000 XP more gives you a golden Dr. star.'):wk?(xp>=L.nextMark?`You have the XP for ${esc3(L.nextName)}. Finish the week in the Climb zone.`:`At ${fmtN(wk)} XP a week you reach ${esc3(L.nextName)} in about ${wks(L.nextMark-xp)}.`):'Take one test this week. Every right answer is 2 XP, in a live test 3 XP.';
  openSheet(`<h2 id="sheetT">Where your XP came from</h2><p class="sub">${fmtN(xp)} XP in total, ${fmtN(wk)} this week</p>${tot?`<div class="lu-src">${K.map(k=>`<div><span>${k[0]}</span><b>${fmtN(k[1])}</b><span class="bar"><i style="--p:${(k[1]/mx).toFixed(3)};background:${k[2]}"></i></span></div>`).join('')}</div>`:'<p class="hint">No XP yet. Your first right answer shows up here.</p>'}<p class="lu-note">${ic('trend',18)}<span>${pace}</span></p><div class="sheet-ft"><button class="btn ghost" data-a="close">Close</button><button class="btn" data-a="skGo">${ic('play',16)}Take a test</button></div>`)};
/* all 10 levels as one road, from the bottom to the top */
function roadView(){return {t:'All 10 levels',s:'',key:'lvmap',bleed:1,html:()=>{const m=xpMe(),cur=myLv().i,W=360,g=132,H=g*10+170,X=i=>i%2?238:122,Y=i=>H-110-i*g,st=drStars(m.xp||0);let p='',q='',l='';
   for(let i=1;i<10;i++){const s=`C${X(i-1)} ${(Y(i-1)-g*.55).toFixed(1)} ${X(i)} ${(Y(i)+g*.55).toFixed(1)} ${X(i)} ${Y(i)}`;p+=s;if(i<=cur)q+=s}
   LVL3.forEach((L,i)=>{const lk=i>cur,r=i%2,x=X(i),y=Y(i),tx=x+(r?-71:71),an=r?'end':'start',b=i>4?150:124;
    l+=`<image href="${LIM('b_'+i+(lk&&i<DR3?'_l':''))}" width="${b}" height="${b}" x="${x-b/2}" y="${y-(i>4?80:66)}"/><text x="${tx}" y="${y-4}" text-anchor="${an}" class="n">${i===DR3?'Dr. Aspiron':esc3(L[1])}</text><text x="${tx}" y="${y+15}" text-anchor="${an}">${i===cur?'You are here':i<cur?'Passed':fmtN(L[0])+' XP'}</text>`;
    if(i===cur)l+=`<foreignObject x="${x+(r?34:-84)}" y="${y-62}" width="50" height="50"><div class="lu-here">${luPf(myFace(),44)}</div></foreignObject>`});
   return `<section class="lu-road"><p>Each level needs its XP and a Climb zone finish in your weekly league.${cur===DR3?` You have ${st} Dr. star${st===1?'':'s'}: one for every ${fmtN(DRSTAR)} XP after ${fmtN(LVL3[DR3][0])}.`:` After Dr. you get one golden star for every ${fmtN(DRSTAR)} XP more.`}</p>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="The 10 levels. You are at level ${cur+1}"><defs><linearGradient id="luGd" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#a97a2a"/><stop offset="1" stop-color="#f3dca0"/></linearGradient></defs><g fill="none" stroke-linecap="round"><path d="M${X(0)} ${Y(0)}${p}" stroke="#000" stroke-opacity=".5" stroke-width="15"/><path d="M${X(0)} ${Y(0)}${p}" stroke="#2f3037" stroke-width="11"/><path d="M${X(0)} ${Y(0)}${q}" stroke="url(#luGd)" stroke-width="11"/></g>${l}</svg></section>`},
  after:()=>{const b=$('#scrB'),s=b.querySelector('.lu-road svg');luSolid(b);if(s&&!b.dataset.rd){b.dataset.rd=1;requestAnimationFrame(()=>{const r=s.getBoundingClientRect(),y=r.top-b.getBoundingClientRect().top+b.scrollTop+r.height*(1-(110+myLv().i*132)/1490);b.scrollTop=Math.max(0,y-b.clientHeight*.55)})}},leave:()=>{const b=$('#scrB');b&&delete b.dataset.rd}}}
A.lvRoad=()=>{const b=$('#scrB');if(b)delete b.dataset.rd;push(roadView())};

/* ---- tab 2: League (this week) ---- */
const luZone=(lv,up,dn)=>({up:[lv===10?`Top ${up}`:'Climb zone',lv===10?'Dr. league':`Up to Level ${lv+1}`,'zup'],stay:['Hold zone',`Stay at Level ${lv}`,'shield'],down:['Drop zone',`Down to Level ${lv-1}`,'zdn']});
const lgSay=(b,me,lv)=>{const t=b.third||0,xp=xpMe().xp||0;if(lv.n===10)return me.zone==='down'?'Earn more XP to get out of the Drop zone and keep the Dr. league.':'You keep the Dr. league this week.';
  if(!t)return `${b.n===1?'You are the first one here.':`${b.n} students so far.`} The Climb zone opens with 3 students in the league.`;
  if(me.zone==='ready')return `Climb zone! Reach ${fmtN(b.next_mark||0)} XP by Sunday night to climb to ${esc3(lv.nextName)}. <b>${fmtN(Math.max(0,(b.next_mark||0)-xp))} XP to go.</b>`;
  if(me.zone==='up')return `Both done. Stay in the Climb zone and you become ${esc3(lv.nextName)} on Sunday night.`;
  if(me.zone==='down')return 'Earn more XP to get out of the Drop zone.';
  if(me.rank<=t&&me.xp<LG_MIN)return `Climbing needs ${LG_MIN} XP this week too. <b>${fmtN(LG_MIN-me.xp)} XP to go.</b>`;
  return `The top ${t} climb to Level ${lv.n+1} on Sunday night.`};
function luRowS(x,lg,lvI){return `<button class="lu-r${x.me?' me':''}" data-a="${lg?'lgOpen':'xbOpen'}" data-r="${x.rank}"><span class="n${x.rank<=3?' n'+x.rank:''}">${x.rank}</span>${luPf(faceOf(lg?Object.assign({level:lvI+1},x):x),42,{lv:lg?null:lvAt(x.level).i})}<span class="w"><b><span>${nmH(x.name,x.dr)}</span>${x.me?'<em>You</em>':''}${x.zone==='ready'?`<em class="k">${ic('lock',10)}XP</em>`:''}</b><small>${x.streak?`<span class="fm">${ic('flame',13)}${x.streak}</span>`:''}<span>${esc3(x.series||(lg?'Aspiron':lvAt(x.level).name))}</span></small></span><span class="x">${fmtN(lg?x.xp:x.pts)}<small>XP</small></span></button>`}
function luLeague(m){const b=XP3.L,me0=myLv(),hist=b&&b.ok?`<button class="ib lu-hist" data-a="lgHist" aria-label="Past weeks">${ic('hist',20)}</button>`:'',how=`<section class="card lu-ls"><button class="lu-row" data-a="lvHow" data-s="4"><span class="t">${ic('info',19)}</span><span><b>How leagues work</b><small>45 students, one week, three zones</small></span>${ic('right',17)}</button></section>`;
  if(XP3.lOff)return luStg(crest(me0.i,168)+luMsg('Weekly leagues start soon','They open as soon as the update is switched on. Your XP and streak are already counting.'),'mid')+`<div class="lu-b">${how}</div>`;
  if(!b)return luStg(crest(me0.i,168)+luWait,'mid')+`<div class="lu-b">${how}</div>`;
  if(!b.ok)return luStg(crest(me0.i,168)+luMsg('Could not load your league','Check the internet and try again.','<button class="btn lu-gold" data-a="xbRe">Try again</button>'),'mid')+`<div class="lu-b">${how}</div>`;
  const lv=lvAt(b.level),M=b.members||[],me=M.find(x=>x.me),n=b.n||M.length,t=b.third||0,up=t,dn=lv.n>1?t:0,Z=luZone(lv.n,up,dn),end=`<small>Ends in ${cdTo(b.ends_at)}</small>`;
  if(!b.in||!me)return `${luStg(`${hist}${crest(lv.i,168)}${luMsg('Your seat is ready',`Get one answer right to enter this week’s ${lv.i===DR3?'Dr.':esc3(lv.name)} league.`)}${end}`,'mid')}<div class="lu-b">${luH('Enter now')}<section class="card lu-ls">${[['live','Join a live test','3 XP for every right answer','skGo',''],['play','Take any test','2 XP for every right answer','skGo',''],['pyq','Practise PYQs','1 XP for every right answer','f','pyq']].map(q=>`<button class="lu-q" data-a="${q[3]}"${q[4]?` data-k="${q[4]}"`:''}><span class="t">${ic(q[0],21)}</span><span><b>${q[1]}</b><small>${q[2]}</small></span><span class="btn sm ghost">Start</span></button>`).join('')}</section>${how}</div>`;
  const ab=me.rank>1?M[me.rank-2]:null,need=ab?ab.xp-me.xp+1:0,ra=Math.ceil(need/2);
  const trk=n>1&&t?`<div class="lu-trk"><i style="--x:${((me.rank-1)/(n-1)).toFixed(3)}">${luPf(myFace(),36)}</i><span class="up" style="--w:${up}">${lv.n===10?'Top':'Climb'}</span><span class="stay" style="--w:${Math.max(1,n-up-dn)}">Hold</span>${dn?`<span class="down" style="--w:${dn}">Drop</span>`:''}</div>`:'';
  const show=LU.all||n<=15?M:M.filter(x=>x.rank<=5||Math.abs(x.rank-me.rank)<=2||x.rank===up+1||x.rank>n-2);let z0='',h='',pr=0;
  const gap=x=>x.rank>pr+1?`<button class="lu-more" data-a="luAll">${x.rank-pr-1} more</button>`:'';
  show.forEach(x=>{const z=lv.n===10&&x.rank<=up?'up':zSec(x.zone);if(z!==z0){if(z0)h+=gap(x);h+=`${z0?'</section>':''}<section class="card lu-ls lu-zn"><div class="lu-zh ${z}">${ic(Z[z][2],17)}<b>${Z[z][0]}</b><small>${Z[z][1]}</small></div>`;z0=z}else h+=gap(x);h+=luRowS(x,1,lv.i);pr=x.rank});h+='</section>';
  return `${luStg(`${hist}${crest(lv.i,168)}<h1>${lv.i===DR3?'<span class="drp">Dr.</span> league':esc3(lv.name)+' league'}</h1>${end}${trk}<p>You are #${me.rank} of ${n}. ${lgSay(b,me,lv)}</p>`,'mid')}<div class="lu-b">
   ${ab?`<button class="card lu-nx" data-a="lgOpen" data-r="${ab.rank}">${luPf(faceOf(Object.assign({level:lv.n},ab)),46)}<span><b>Pass ${nmH(ab.name,ab.dr)}</b><small>#${ab.rank} in your league</small></span><span class="g"><b>+${fmtN(need)} XP</b><small>${fmtN(ra)} right answer${ra===1?'':'s'}</small></span></button>`:M[1]?`<div class="card lu-nx">${luPf(myFace(),46)}<span><b>You lead the league</b><small>${fmtN(me.xp-M[1].xp)} XP ahead of #2</small></span></div>`:''}
   ${h}${n>15?`<button class="btn ghost blk" data-a="luAll">${LU.all?'Show fewer':`Show all ${n} students`}</button>`:''}${how}<p class="hint" style="text-align:center">Students at your level from every Aspiron test series. New leagues every Monday.</p></div>`}
A.luAll=()=>{LU.all=!LU.all;qbKeep()};

/* ---- tab 3: Ranks (all students, this week or all time) ---- */
function luPod(T){const P=[T[1],T[0],T[2]];return `<section class="lu-pod"><img class="base" src="${LIM('podium')}" alt="">${P.map((x,j)=>x?`<button class="p${x.rank}" data-a="xbOpen" data-r="${x.rank}">${j===1?`<img class="cr" src="${LIM('crown')}" width="58" height="58" alt="">`:''}${luPf(faceOf(x),j===1?80:64,{lv:lvAt(x.level).i})}<b>${nmH(x.name,x.dr)}</b><small>${fmtN(x.pts)} XP</small></button>`:'').join('')}</section>`}
function luRanks(){const b=XP3.B[XP3.bp],seg=`<div class="lu-seg" role="tablist">${[['week','This week'],['all','All time']].map(p=>`<button role="tab" aria-selected="${XP3.bp===p[0]}" class="${XP3.bp===p[0]?'on':''}" data-a="xbBp" data-p="${p[0]}">${p[1]}</button>`).join('')}</div>`,msg=(t,p,x)=>luStg(`${seg}<div class="lu-em">${luMsg(t,p,x)}</div>`,'rk')+'<div class="lu-b"></div>';
  if(XP3.off)return msg('Ranks open soon','They open as soon as the update is switched on.');
  if(!b)return luStg(seg+luWait,'rk')+'<div class="lu-b"></div>';
  if(!b.ok)return msg('Could not load the ranks','Check the internet and try again.','<button class="btn lu-gold" data-a="xbRe">Try again</button>');
  const T=b.top||[],my=b.mine,last=T[T.length-1],me=xpMe(),mv=XP3.bp==='week'?(me.week_xp||0):(me.xp||0);
  if(!T.length)return msg('Nobody here yet',XP3.bp==='week'?'Take a test now and be the first this week.':'Take a test now and be the first.');
  const mine=my?(my.rank>3?`<button class="lu-r you" data-a="xbMe" data-r="${my.rank}"><span class="n">#${fmtN(my.rank)}</span>${luPf(myFace(),42)}<span class="w"><b><span>You</span></b><small><span>${my.rank<=T.length?`${fmtN(Math.max(1,T[my.rank-2].pts-my.pts+1))} XP to pass #${my.rank-1}`:last?`${fmtN(Math.max(1,last.pts-my.pts+1))} XP to the Top ${T.length}`:''}</span></small></span><span class="x">${fmtN(my.pts)}<small>XP</small></span></button>`:'')
   :`<div class="lu-r you"><span class="n">–</span>${luPf(myFace(),42)}<span class="w"><b><span>You</span></b><small><span>${XP3.bp==='week'&&!mv?'Earn XP this week to get a rank':'Take a test to get a rank'}</span></small></span><span class="x">${fmtN(mv)}<small>XP</small></span></div>`;
  return `${luStg(seg+luPod(T),'rk')}<div class="lu-b">${T.length>3?`<section class="card lu-ls lu-zn">${T.slice(3).map(x=>luRowS(x,0)).join('')}</section>`:''}<p class="hint" style="text-align:center">Top ${T.length} of every Aspiron test series, ${XP3.bp==='week'?'XP since Monday':'XP of all time'}</p>${mine}</div>`}

/* ---- tab 4: Medals ---- */
function luMedals(m){const L=awList(m),on=L.filter(a=>a.on),lk=L.filter(a=>!a.on).sort((a,b)=>b.have/b.need-a.have/a.need),c=lk[0];
  const cell=a=>`<button class="${a.on?'on':'lk'}" data-a="awOpen" data-k="${a.k}" aria-label="${esc3(a.name)}, ${a.on?'won':'not won yet'}">${medalI(a.k,a.on?104:98,a.on)}<b>${esc3(a.name)}</b><small>${a.on?TIER3[a.tier]:`${fmtN(a.have)} / ${fmtN(a.need)}`}</small></button>`;
  return `${luStg(c?`<button class="lu-mf" data-a="awOpen" data-k="${c.k}">${medalI(c.k,176,false)}<small>Closest to you</small><h1>${esc3(c.name)}</h1><span>${esc3(c.how)}</span><span class="bar"><i style="--p:${(c.have/c.need).toFixed(3)}"></i></span><small>${fmtN(c.have)} of ${fmtN(c.need)}</small></button>`:`${medalI('dr',176,true)}<h1>All ${L.length} medals won</h1>`,'mid')}
   <div class="lu-b">${luH('Your medals',`<small>${on.length} of ${L.length}</small>`)}${on.length?`<section class="lu-mg">${on.map(cell).join('')}</section>`:'<section class="card lu-none">Your first medal comes with your first test.</section>'}
   ${lk.length>1?`${luH('Still to win','<small>Tap to see how</small>')}<section class="lu-mg">${lk.slice(1).map(cell).join('')}</section>`:''}</div>`}
const myPins=()=>{const L=awList(xpMe()),p=stuProf().pins;return Array.isArray(p)?p.map(k=>L.find(a=>a.k===k&&a.on)).filter(Boolean).slice(0,3):L.filter(a=>a.on).sort((a,b)=>b.tier-a.tier).slice(0,3)};
A.awOpen=el=>{const a=awList(xpMe()).find(x=>x.k===el.dataset.k);if(!a)return;const pin=myPins().some(x=>x.k===a.k);
  openSheet(`<div class="lu-c">${a.on?`${spinH('m_'+a.k,230,a.name)}${l5Lite()?'':'<small>Drag to turn it</small>'}`:medalI(a.k,190,false)}<h2 id="sheetT">${esc3(a.name)}</h2><small>${TIER3[a.tier]} medal</small><p>${esc3(a.how)}</p>${a.on?'':`<span class="bar"><i style="--p:${(a.have/a.need).toFixed(3)}"></i></span><small>${fmtN(a.have)} of ${fmtN(a.need)}</small>`}</div>
   <div class="lu-two">${a.on?`<button class="btn ghost" data-a="luPin" data-k="${a.k}">${pin?'Remove from profile':'Show on profile'}</button><button class="btn" data-a="luShare">${ic('share',18)}Share</button>`:`<button class="btn ghost" data-a="close">Close</button><button class="btn" data-a="luWork" data-k="${a.k}">Work on it</button>`}</div>`);spinRun(sheet)};
A.luWork=el=>{closeLayer();setTimeout(()=>el.dataset.k==='p500'?openF('pyq'):go('test'),200)};
A.luPin=el=>{const k=el.dataset.k,p=myPins().map(a=>a.k),i=p.indexOf(k);if(i>=0)p.splice(i,1);else{if(p.length>2)p.pop();p.unshift(k)}try{pfSave(Object.assign({},stuProf(),{pins:p}))}catch(e){toast3('Could not save. Please try again.');return}closeLayer();qbKeep();toast3(i>=0?'Removed from your profile':'Now on your profile')};

/* ---- the page ---- */
const luTabs=()=>`<nav class="lu-tabs" aria-label="Level Up">${LUT.map(t=>`<button class="${LU.tab===t[0]?'on':''}" data-a="luTab" data-k="${t[0]}"${LU.tab===t[0]?' aria-current="page"':''}>${t[1]}</button>`).join('')}</nav>`;
/* the header turns solid as soon as the page moves; the level scene moves a little slower than the page */
function luSolid(b){if(!b.dataset.lu){b.dataset.lu=1;b.addEventListener('scroll',()=>{const t=top();if(!t||(t.key!=='lvl'&&t.key!=='lvmap'))return;const y=b.scrollTop;scr.classList.toggle('solid',y>24);if(!RM){const i=b.querySelector('.lu-scn>img');if(i)i.style.translate=`0 ${(Math.min(y,420)*.22).toFixed(1)}px`}},{passive:true})}scr.classList.toggle('solid',b.scrollTop>24)}
function levelView(){return {t:'Level Up',s:'',key:'lvl',bleed:1,right:()=>{const f=myFace();return `<button class="ib lu-avb" data-a="f" data-k="profile" aria-label="My profile">${luPf(f,36,{fr:f.fr})}</button>`},
  html:()=>{const m=xpMe();return luTabs()+(LU.tab==='league'?luLeague(m):LU.tab==='ranks'?luRanks():LU.tab==='medals'?luMedals(m):luLevel(m))},
  after:()=>{const b=$('#scrB');luSolid(b);if(LU.tab==='level'&&!XP3.cu){XP3.cu=1;cuRun(b);if(!lsGet('cbt_v3_lvintro',0))setTimeout(()=>{if(top()&&top().key==='lvl'&&!STY&&!layer)lvStory()},650)}}}}
function luLoad(force){if(LU.tab==='ranks')xbLoad(force);else lgLoad(force)}
function openLevel(tab){closeLayer();LU.tab=LUT.some(t=>t[0]===tab)?tab:'level';XP3.cu=0;LU.all=false;if(!(top()&&top().key==='lvl'))push(levelView());else{arm();redraw();$('#scrB').scrollTop=0}xpLoad(true);luLoad()}
A.lvl=()=>openF('lvl');
A.luTab=el=>{const k=el.dataset.k;if(k===LU.tab)return;LU.tab=k;LU.all=false;arm();redraw();$('#scrB').scrollTop=0;luSolid($('#scrB'));luLoad()};

/* ---- data of the league and of the ranks ---- */
async function lgLoad(force){if(XP3.lOff||typeof AUTH==='undefined'||!AUTH)return;if(!force&&XP3.L&&Date.now()-XP3.lAt<45000)return;XP3.lAt=Date.now();
  let r=null;try{r=await rpc('cbt_league',{})}catch(e){}
  if(r&&r.error==='server'&&(r.status===404||r.status===400))XP3.lOff=true;
  else{XP3.L=r&&r.ok?r:(XP3.L&&XP3.L.ok?XP3.L:{ok:false});if(r&&r.ok&&r.me){XP3.me=Object.assign({},XP3.me||{},r.me);lsSet('cbt_v3_xp',XP3.me);xpSeen(XP3.me)}}
  xpRedraw()}
async function xbLoad(force){if(XP3.off)return;const p=XP3.bp;if(!force&&XP3.B[p]&&Date.now()-(XP3.bAt[p]||0)<60000)return;
  let r=null;try{r=await rpc('cbt_xp_board',{p_period:p})}catch(e){}
  if(r&&r.error==='server'&&(r.status===404||r.status===400)){XP3.off=true}else{XP3.B[p]=r&&r.ok?r:(XP3.B[p]&&XP3.B[p].ok?XP3.B[p]:{ok:false});XP3.bAt[p]=Date.now();
    if(r&&r.ok&&r.me){XP3.me=Object.assign({},XP3.me||{},r.me);lsSet('cbt_v3_xp',XP3.me);xpSeen(XP3.me)}}
  if(top()&&top().key==='lvl'&&LU.tab==='ranks'&&XP3.bp===p)qbKeep()}
A.xbBp=el=>{const p=el.dataset.p==='week'?'week':'all';if(XP3.bp===p)return;XP3.bp=p;arm();qbKeep();xbLoad()};
A.xbRe=()=>{if(LU.tab==='ranks')XP3.B[XP3.bp]=null;else XP3.L=null;qbKeep();luLoad(true)};
A.xbMe=el=>{const r=$(`#scrB .lu-zn .lu-r[data-r="${el.dataset.r}"]`);if(r)r.scrollIntoView({behavior:RM?'auto':'smooth',block:'center'});else A.xbOpen(el)};
A.lgHist=()=>{const H=(XP3.L&&XP3.L.history)||[],W={up:'Climbed',stay:'Stayed',down:'Dropped',ready:'Stayed'};
  openSheet(`<h2 id="sheetT">Past weeks</h2><p class="sub">Your league finishes, newest first.</p>${H.length?`<div class="card lu-ls">${H.map(h=>{const L=lvAt(h.level);return `<div class="lu-q">${crest(L.i,52)}<span><b>#${h.rank}, ${fmtN(h.xp||0)} XP</b><small>${esc3(fmtWk(h.week))}, Level ${L.n}</small></span><b class="n ${W[h.zone]?h.zone:''}">${W[h.zone]||''}</b></div>`}).join('')}</div>`:'<p class="hint">No finished weeks yet. Your first result comes on Sunday night.</p>'}
   <div class="lu-two one"><button class="btn" data-a="close">Close</button></div>`)};
/* a student's card, from the league (this week) or the ranks */
const stuCard=(x,L,S,extra)=>openSheet(`<div class="lu-c">${(f=>luPf(f,104,{fr:f.fr}))(faceOf(Object.assign({level:L.n},x)))}<h2 id="sheetT">${nmH(x.name,x.dr)}${x.me?' (you)':''}</h2><span class="lu-lv">${crest(L.i,30)}Level ${L.n}, ${esc3(L.name)}</span>${x.series?`<small>${esc3(x.series)}</small>`:''}</div>
   <section class="card lu-s4" style="--n:${S.length}">${S.map(s=>`<div><b>${s[0]}</b><small>${s[1]}</small></div>`).join('')}</section>${extra}<div class="lu-two"><button class="btn ghost" data-a="close">Close</button>${x.me?`<button class="btn" data-a="luMe">${ic('user',16)}My profile</button>`:`<button class="btn" data-a="lvlFromSheet">${ic('medal',16)}My level</button>`}</div>`);
A.lgOpen=el=>{const b=XP3.L;if(!b||!b.ok)return;const x=(b.members||[]).find(y=>y.rank===+el.dataset.r);if(!x)return;
  stuCard(x,lvAt(b.level),[['#'+x.rank,'In league'],[fmtN(x.xp),'XP this week'],[fmtN(x.streak||0),'Day streak']],`<span class="lgs-pill ${ZN3[x.zone]?x.zone:''}">${ZN3[x.zone]?`${ic(ZN3[x.zone][1],14)}${ZN3[x.zone][0]}. ${ZN3[x.zone][2]}`:''}</span>`)};
A.xbOpen=el=>{const b=XP3.B[XP3.bp];if(!b||!b.ok)return;const r=+el.dataset.r,x=(b.top||[]).find(y=>y.rank===r)||(b.mine&&b.mine.rank===r?b.mine:null);if(!x)return;const on=awList(x).filter(a=>a.on);
  stuCard(x,lvAt(x.level),[[fmtN(x.xp),'Total XP'],[fmtN(x.tests),'Tests'],[fmtN((x.attempted||0)+(x.practice||0)),'Questions'],[fmtN(x.best_streak),'Best streak']],`<p class="lu-lb">${on.length} medal${on.length===1?'':'s'}</p>${on.length?`<div class="lu-mr" data-noswipe>${on.map(a=>`<span>${medalI(a.k,72,true)}<small>${esc3(a.name)}</small></span>`).join('')}</div>`:'<p class="hint">No medals yet.</p>'}`)};
A.lvlFromSheet=()=>{closeLayer();setTimeout(()=>openF('lvl'),200)};
A.luMe=()=>{closeLayer();setTimeout(()=>openF('profile'),200)};
const fmtWk=s=>{try{const d=new Date(s+'T00:00:00'),e=new Date(d.getTime()+6*DAY),o={day:'numeric',month:'short'};return d.toLocaleDateString('en-IN',o)+' to '+e.toLocaleDateString('en-IN',o)}catch(e){return ''}};
V3H.push([/^#\/lvl$/,()=>openF('lvl')]);
V3H.push([/^#\/xpb$/,()=>openF('league')]);

/* ---- set up my profile: picture (3D avatar or my photo, background, frame), about me, my goal ---- */
const GOAL3={NEET:['Target marks',['550','600','650','680','700'],g=>g+'+ in NEET',['AIIMS Delhi','MAMC Delhi','JIPMER','KGMU Lucknow']],JEE:['Target percentile',['90','95','98','99','99.5'],g=>g+' percentile in JEE',['IIT Bombay','IIT Delhi','IIT Madras','NIT Trichy']],CBSE:['Target percent',['80','85','90','95'],g=>g+'% in CBSE Boards',[]],CUET:['Target percentile',['85','90','95','99'],g=>g+' percentile in CUET',['SRCC Delhi','Hindu College','BHU','JNU']]};
const goalLine=o=>{const G=GOAL3[o.exam];return G&&o.target&&/^[\d.]{1,5}$/.test(o.target)?G[2](o.target):''};
/* everything on the screen that shows the picture (header, menu) */
const pfFresh=()=>{try{if(typeof pfHdr==='function')pfHdr();const d=$('#dav');if(d)d.innerHTML=avatar('dav-i')}catch(e){}};
function openSetup(){const o=stuProf(),f=myFace(),st=LU.step||1;LU.step=1;LU.sd={k:st,ph:!!f.photo,photo:f.photo,av:f.av,bg:f.bg,fr:f.fr,crop:null,p:{name:stuName()==='Student'?'':stuName(),city:o.city||'',exam:o.exam||'',cls:o.cls||'',target:o.target||'',dream:o.dream||''}};
  openSheet('<div id="luSu"></div>');const E=sheet.querySelector('#luSu');let dg=null;psDraw();
  E.addEventListener('input',e=>{const D=LU.sd;if(!D)return;const f=e.target.dataset.f;if(f)D.p[f]=e.target.value;if(e.target.id==='luZoom'&&D.crop){const q=D.crop,z=+e.target.value,k=z/q.z;q.x=280-(280-q.x)*k;q.y=280-(280-q.y)*k;q.z=z;psCrop()}});
  E.addEventListener('change',e=>{if(e.target.id==='luFile')psFile(e.target)});
  E.addEventListener('pointerdown',e=>{const c=e.target.closest('.lu-crop');if(!c)return;dg={x:e.clientX,y:e.clientY};try{c.setPointerCapture(e.pointerId)}catch(x){}});
  E.addEventListener('pointermove',e=>{const q=LU.sd&&LU.sd.crop;if(!dg||!q)return;q.x+=(e.clientX-dg.x)*560/240;q.y+=(e.clientY-dg.y)*560/240;dg={x:e.clientX,y:e.clientY};psCrop()});
  ['pointerup','pointercancel'].forEach(n=>E.addEventListener(n,()=>{dg=null}))}
const psChips=(t,f,L)=>L.length?`<p class="lu-lb">${t}</p><div class="lu-chs">${L.map(v=>`<button type="button" class="${LU.sd.p[f]===v[0]?'on':''}" aria-pressed="${LU.sd.p[f]===v[0]}" data-a="suChip" data-g="${f}" data-k="${esc3(v[0])}">${esc3(v[1])}</button>`).join('')}</div>`:'';
function psDraw(same){const D=LU.sd,E=sheet.querySelector('#luSu');if(!D||!E)return;const y=sheet.scrollTop,lv=isDr()?10:myLv().n,f={photo:D.ph?D.photo:'',av:D.av,bg:D.bg},k=D.k,fx=E.querySelector('.lu-op.fr'),bx=E.querySelector('.lu-op.bg'),sx=[fx?fx.scrollLeft:0,bx?bx.scrollLeft:0],bn=BGFREE+boxN();
  const nav=`<h2 id="sheetT" class="lu-sr">Set up my profile</h2><div class="lu-stp" role="tablist">${['Picture','About me','My goal'].map((t,i)=>`<button type="button" role="tab" aria-selected="${k===i+1}" class="${k===i+1?'on':''}" data-a="suStep" data-k="${i+1}">${t}</button>`).join('')}</div>`;
  let h='';
  if(k===1)h=`${D.ph&&D.crop?'<div style="height:16px"></div>':`<div class="lu-c" style="padding:22px 0 18px">${luPf(f,122,{fr:D.fr})}</div>`}<div class="lu-seg in" role="tablist">${[[0,'3D avatar'],[1,'My photo']].map(t=>`<button type="button" role="tab" aria-selected="${+D.ph===t[0]}" class="${+D.ph===t[0]?'on':''}" data-a="suKind" data-k="${t[0]}">${t[1]}</button>`).join('')}</div>
   ${!D.ph?`<div class="lu-avg">${AV3.map(a=>{const l=AVDR.includes(a[0])&&lv<10;return `<button type="button" class="${D.av===a[0]?'on':''}${l?' lk':''}" data-a="suAv" data-k="${a[0]}" aria-label="${a[1]}${l?', opens at Level 10':''}">${faceI({av:a[0],bg:D.bg})}${l?'<small>Level 10</small>':''}</button>`}).join('')}</div>
    <p class="lu-lb">Background</p><div class="lu-op bg" data-noswipe>${BG3.map((c,i)=>{const l=i>=bn;return `<button type="button" class="${D.bg===i?'on':''}${l?' lk':''}" data-a="suBg" data-k="${i}" aria-label="Background ${i+1}${l?', opens with a daily box':''}"><i style="background:${bgCss(i)}">${l?ic('lock',14):''}</i></button>`}).join('')}</div>`
   :D.crop?`<div class="lu-crop" data-noswipe><img src="${esc3(D.crop.im.src)}" alt="Your photo" draggable="false"></div><label class="lu-zm">Zoom<input id="luZoom" type="range" min="1" max="3" step=".01" value="${D.crop.z}"></label><div class="lu-two"><label class="btn ghost" for="luFile">Other photo</label><button type="button" class="btn" data-a="suUse">Use this photo</button></div>`
   :`<label class="lu-up" for="luFile">${ic('user',28)}<b>${D.photo?'Change photo':'Choose a photo'}</b><small>From your gallery or camera</small></label><p class="hint">Only you see your photo. Other students see your 3D avatar.</p>`}<input id="luFile" type="file" accept="image/*" hidden>
   <p class="lu-lb">Frame</p><div class="lu-op fr" data-noswipe>${FR3.map((n,i)=>{const l=lv<FRLV[i];return `<button type="button" class="${D.fr===i?'on':''}${l?' lk':''}" data-a="suFr" data-k="${i}" aria-label="${n} frame${l?', opens at Level '+FRLV[i]:''}"><span>${luPf(f,44,{fr:i})}</span><small>${l?'Level '+FRLV[i]:n}</small></button>`}).join('')}</div>`;
  else if(k===2){const g=goalOf(D.p.exam);h=`<label class="lu-fd">Name<input data-f="name" maxlength="60" autocomplete="name" value="${esc3(D.p.name)}"></label>${psChips('Exam','exam',GOALS.map(x=>[x.k,x.t]))}${psChips('Class','cls',(g?g.cls:PF3.cls).map(c=>[c,c]))}<label class="lu-fd">City<input data-f="city" maxlength="60" autocomplete="address-level2" placeholder="Your city" value="${esc3(D.p.city)}"></label>`}
  else{const G=GOAL3[D.p.exam];h=G?`${psChips(G[0],'target',G[1].map(v=>[v,v]))}<label class="lu-fd">Dream college<input data-f="dream" maxlength="60" placeholder="Write the name" value="${esc3(D.p.dream)}"></label>${psChips('Popular choices','dream',G[3].map(v=>[v,v]))}`:'<p class="hint" style="padding:24px 0">Choose your exam in About me first.</p>'}
  E.innerHTML=`${nav}${h}<div class="lu-two sv"><button type="button" class="btn ghost" data-a="close">Cancel</button><button type="button" class="btn lu-gold" data-a="${k<3?'suStep':'suSave'}" data-k="${k+1}">${k<3?'Next':'Save profile'}</button></div>`;
  if(D.crop&&D.ph&&k===1)psCrop();const a=E.querySelector('.lu-op.fr'),b=E.querySelector('.lu-op.bg');if(a)a.scrollLeft=sx[0];if(b)b.scrollLeft=sx[1];sheet.scrollTop=same?y:0}
/* the photo is moved with margins inside a round window (the window is 240 px on screen, 560 in these numbers) */
function psCrop(){const c=sheet.querySelector('.lu-crop'),q=LU.sd&&LU.sd.crop;if(!q)return;const W=560,b=Math.max(W/q.im.width,W/q.im.height)*q.z;q.w=q.im.width*b;q.h=q.im.height*b;q.x=Math.min(0,Math.max(W-q.w,q.x));q.y=Math.min(0,Math.max(W-q.h,q.y));const k=240/W;if(c)c.firstElementChild.style.cssText=`width:${q.w*k}px;height:${q.h*k}px;margin:${q.y*k}px 0 0 ${q.x*k}px`}
function psFile(inp){const f=inp.files&&inp.files[0];if(!f)return;const r=new FileReader(),bad=()=>toast3('This file did not open. Try a JPG or PNG photo.');r.onerror=bad;
  r.onload=()=>{const im=document.createElement('img');im.onload=()=>{const D=LU.sd;if(!D)return;if(!im.width||!im.height){bad();return}const b=Math.max(560/im.width,560/im.height);D.crop={im,z:1,x:(560-im.width*b)/2,y:(560-im.height*b)/2};psDraw(1)};im.onerror=bad;im.src=r.result};r.readAsDataURL(f)}
function psUse(){const D=LU.sd,q=D&&D.crop;if(!q)return;psCrop();const c=document.createElement('canvas'),k=320/560,g=c.getContext('2d');c.width=c.height=320;g.fillStyle='#fff';g.fillRect(0,0,320,320);g.drawImage(q.im,q.x*k,q.y*k,q.w*k,q.h*k);
  let u='';for(const z of [.86,.75,.6]){u=c.toDataURL('image/jpeg',z);if(u.length<=110000)break}D.photo=u;D.crop=null}
A.suUse=()=>{psUse();psDraw(1)};
A.suStep=el=>{if(LU.sd.crop&&LU.sd.ph)psUse();LU.sd.k=+el.dataset.k;psDraw()};
A.suKind=el=>{LU.sd.ph=el.dataset.k==='1';psDraw(1)};
A.suAv=el=>{if(el.classList.contains('lk')){toast3('The doctor avatars open at Level 10');return}LU.sd.av=el.dataset.k;psDraw(1)};
A.suBg=el=>{if(el.classList.contains('lk')){toast3('Finish the 3 tasks of the day: the daily box opens a new background');return}LU.sd.bg=+el.dataset.k;psDraw(1)};
A.suFr=el=>{if(el.classList.contains('lk')){toast3('This frame opens at Level '+FRLV[+el.dataset.k]);return}LU.sd.fr=+el.dataset.k;psDraw(1)};
A.suChip=el=>{const D=LU.sd,f=el.dataset.g,v=el.dataset.k;D.p[f]=D.p[f]===v&&f!=='exam'&&f!=='cls'?'':v;if(f==='exam'){D.p.target='';const g=goalOf(v);if(g&&!g.cls.includes(D.p.cls))D.p.cls=''}psDraw(1)};
A.suSave=()=>{const D=LU.sd;if(!D)return;if(D.crop&&D.ph)psUse();const p=D.p,nm=p.name.trim(),back=(k,t)=>{D.k=k;psDraw();toast3(t)};
  if(!nm)return back(2,'Please write your name');if(p.exam&&!p.cls)return back(2,'Please choose your class');if(D.ph&&!D.photo)return back(1,'Choose a photo, or use a 3D avatar');
  const was=stuProf(),o=Object.assign({},was,{av:D.av,bg:D.bg,fr:D.fr,city:p.city.trim(),dream:p.dream.trim(),target:p.target}),ch=was.exam!==p.exam||was.cls!==p.cls,ren=nm!==stuName();
  if(p.exam&&p.cls){o.exam=p.exam;o.cls=p.cls}if(D.ph)o.photo=D.photo;else delete o.photo;if(ren)o.name=nm;
  if(!pfStore(o,ren?nm:''))return;if(ch)TQ.all=false;LU.sd=null;closeLayer();pfFresh();toast3('Profile saved');const t=top();if(t&&(t.key==='prof'||t.key==='lvl')){PFM.on=false;redraw()}setTimeout(()=>{if(S.tab==='test')drawT();softRender()},350)};
A.luGoal=()=>{LU.step=3;openF('custom')};

/* ---- share my card: one picture (1080 x 1350) for WhatsApp, Telegram or the gallery ---- */
const luImg=s=>new Promise(res=>{const i=document.createElement('img');i.onload=()=>res(i);i.onerror=()=>res(null);i.src=s});
async function luCard(){const m=xpMe(),L=myLv(),f=myFace(),P=myPins().slice(0,2),dr=isDr(),W=1080,H=1350,c=document.createElement('canvas'),g=c.getContext('2d'),F='Geist,system-ui,sans-serif';c.width=W;c.height=H;try{await document.fonts.ready}catch(e){}
  const [bg,fc,fr,cr,...md]=await Promise.all([LIM('stage'),f.photo||LIM('f_'+f.av),f.fr?LIM('ring_'+f.fr):'',LIM('b_'+L.i),...P.map(a=>LIM('m_'+a.k))].map(s=>s?luImg(s):null));
  const T=(t,x,y,s,w,col)=>{g.font=`${w} ${s}px ${F}`;g.fillStyle=col;g.textAlign='center';g.fillText(t,x,y)},fit=(t,s,w,mx)=>{while(s>28){g.font=`${w} ${s}px ${F}`;if(g.measureText(t).width<=mx)break;s-=2}return s};
  g.fillStyle='#0d0e10';g.fillRect(0,0,W,H);if(bg)g.drawImage(bg,0,0,W,W);const sh=g.createLinearGradient(0,W*.55,0,W);sh.addColorStop(0,'rgba(13,14,16,0)');sh.addColorStop(1,'#0d0e10');g.fillStyle=sh;g.fillRect(0,0,W,W+2);
  const R=130,cy=270;g.save();g.beginPath();g.arc(W/2,cy,R,0,7);g.clip();const b=BG3[f.bg]||BG3[0],bl=g.createLinearGradient(W/2-R,cy-R,W/2+R,cy+R);bl.addColorStop(0,b[0]);bl.addColorStop(1,b[1]||b[0]);g.fillStyle=bl;g.fillRect(W/2-R,cy-R,2*R,2*R);if(fc)g.drawImage(fc,W/2-R,cy-R,2*R,2*R);g.restore();if(fr)g.drawImage(fr,W/2-R*1.87,cy-R*1.87,R*3.74,R*3.74);
  const nm=(dr?'Dr. ':'')+stuName();T(nm,W/2,540,fit(nm,72,'700',960),'700','#fff');T(`Level ${L.n}, ${L.name}`,W/2,602,38,'500','rgba(255,255,255,.72)');
  const n=md.filter(Boolean).length;if(cr)g.drawImage(cr,W/2-190-(n?170:0),640,380,380);md.filter(Boolean).forEach((i,k)=>g.drawImage(i,n===1?W/2+60:W/2+30+k*210,n===1?690:720,n===1?300:230,n===1?300:230));
  g.fillStyle='rgba(255,255,255,.16)';g.fillRect(90,1070,900,2);[[fmtN(m.xp||0),'XP'],[fmtN(m.streak||0),'Day streak'],[String(awCount(m)),'Medals']].forEach((s,k)=>{T(s[0],240+k*300,1160,64,'700','#f3dca0');T(s[1],240+k*300,1208,32,'500','rgba(255,255,255,.7)')});
  T((typeof CFG!=='undefined'&&CFG.SITE_NAME)||'Aspiron Education',W/2,1300,32,'600','rgba(255,255,255,.8)');return new Promise(res=>c.toBlob(res,'image/png'))}
let LUB=null;
A.luShare=async el=>{if(el&&el.disabled)return;if(el)el.disabled=true;let b=null;try{b=await luCard()}catch(e){}if(el)el.disabled=false;if(!b){toast3('Could not make the card. Please try again.');return}LUB=b;const r=new FileReader();
  r.onload=()=>openSheet(`<h2 id="sheetT" class="lu-sr">Share my card</h2><img class="lu-card" src="${r.result}" alt="My Aspiron card"><div class="lu-two"><button class="btn ghost" data-a="luDl">Save picture</button><button class="btn lu-gold" data-a="luSend">${ic('share',18)}Share</button></div>`);r.readAsDataURL(b)};
A.luDl=()=>{if(!LUB)return;const u=URL.createObjectURL(LUB),a=document.createElement('a');a.href=u;a.download='aspiron-card.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);toast3('Picture saved')};
A.luSend=async()=>{if(!LUB)return;const f=new File([LUB],'aspiron-card.png',{type:'image/png'}),L=myLv(),text=`I am Level ${L.n}, ${L.name}, on ${(typeof CFG!=='undefined'&&CFG.SITE_NAME)||'Aspiron Education'}. ${location.origin}`;
  try{if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],text});return}}catch(e){if(e&&e.name==='AbortError')return}A.luDl()};

/* ================= REFER AND EARN in the new design =================
   Same server as the classic page (app22.js): cbt_refer_app through the classic rfLoad; the link and the message
   are the classic rfLink / rfText (the link opens the store). */
let RF3=null;
const rfInr=n=>'₹'+Number(n||0).toLocaleString('en-IN');
function rfCopy3(t,m){const ok=()=>toast3(m||'Copied');const old=()=>{const a=document.createElement('textarea');a.value=t;a.setAttribute('readonly','');a.style.position='fixed';a.style.opacity='0';document.body.appendChild(a);a.select();try{document.execCommand('copy')}catch(e){}a.remove()};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(ok,()=>{old();ok()});else{old();ok()}}
function rfView(){return {t:'Refer and earn',s:'Wallet money for every friend who buys',key:'refer',html:()=>{const r=RF3;
  if(!r)return '<div class="card sk" style="height:220px"></div><div class="card sk" style="height:120px"></div>';
  if(!r.ok)return `<div class="card empty"><span class="ti">${ic('gift',22)}</span><b>${r.error==='missing'?'Coming soon':'Could not load'}</b><p>${r.error==='missing'?'Refer and earn will open here soon.':'Please check your internet and try again.'}</p>${r.error==='missing'?'':'<button class="btn sm" data-a="rfAgain">Try again</button>'}</div>`;
  const rw=rfInr(r.reward||25),L=r.list||[],H=r.history||[],link=rfLink(r.code);
  return `<section class="mkh rfh3"><div class="mkh-top"><div><small>${r.active===false?'PAUSED FOR NOW':'REFER AND EARN'}</small><b style="font-size:26px;line-height:1.2">Get ${rw} for every friend who buys</b><span>Share your link. When a new student buys any test series on our store, ${rw} comes to your wallet.</span></div><span class="ti qbic">${ic('gift',28)}</span></div>
    <div class="rfl3"><span>${esc3(link.replace(/^https?:\/\//,''))}</span><button data-a="rfCopyLink">${ic('copy',15)}Copy</button></div>
    <div class="rfb3"><button class="btn gold" data-a="rfShare">${ic('share',16)}Share link</button><button class="btn ghost on-dark" data-a="rfWa">WhatsApp</button></div>
    <p class="rfc3">Your code <b>${esc3(r.code)}</b> · the link opens our store, so your friend can see the series and buy.</p></section>
   <div class="g2 rfk3"><div class="card"><small>Friends joined</small><b>${fmtN(r.joined||0)}</b></div><div class="card"><small>Friends bought</small><b class="ok">${fmtN(r.bought||0)}</b></div><div class="card"><small>Total earned</small><b>${rfInr(r.earned)}</b></div><div class="card"><small>Wallet balance</small><b class="acc">${rfInr(r.balance)}</b></div></div>
   <a class="card rsc" href="store"><span class="rsc-n">WALLET</span><b>Use your wallet in the store</b><small>At checkout turn on “Use wallet balance”. It cannot be withdrawn to a bank or UPI.</small>${ic('right',18)}</a>
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Your friends</h2><span class="aside">${L.length}</span></div>
    ${L.length?`<div class="card rkl">${L.map(x=>`<div class="rkr"><span class="rkav sm">${esc3(String(x.name||'S')[0].toUpperCase())}</span><b>${esc3(x.name||'Student')}<small>${esc3(x.mobile||'')} · joined ${fD(x.at,{day:'numeric',month:'short'})}</small></b><span class="st${x.bought?' ok':''}">${x.bought?'Bought · +'+rw:'Not bought yet'}</span></div>`).join('')}</div>`
      :'<div class="card empty"><b>Nobody yet</b><p>Share your link. Friends who join show here.</p></div>'}</section>
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>Wallet history</h2></div>
    ${H.length?`<div class="card rkl">${H.map(x=>`<div class="rkr"><span class="rkav sm ${x.amount>0?'pos':''}">${x.amount>0?'+':'−'}</span><b>${esc3(x.note||'')}<small>${x.order?esc3(x.order)+' · ':''}${fD(x.at,{day:'numeric',month:'short',year:'numeric'})}</small></b><span class="rkv ${x.amount>0?'ok':''}">${x.amount>0?'+':'−'}${rfInr(Math.abs(x.amount))}</span></div>`).join('')}</div>`
      :'<div class="card empty"><b>Nothing yet</b><p>Referral rewards show here.</p></div>'}</section>
   <section class="stack" style="gap:10px"><div class="sh" style="margin:0"><h2>How it works</h2></div>
    <div class="card p rfo3">${[['share','Share your link','On WhatsApp, Telegram or anywhere.'],['bag','A new friend buys','Any test series on the store. Joining alone gives nothing; the purchase does.'],['gift',`${rw} comes to your wallet`,'After we approve their payment, once per friend.'],['check','Use it at checkout','For your next test series. Wallet money cannot be withdrawn.']].map(([i,t,d],k)=>`<div><span>${k+1}</span><p><b>${t}</b>${d}</p></div>`).join('')}</div></section>`}}}
async function openRefer(){closeLayer();RF3=null;if(!(top()&&top().key==='refer'))push(rfView());else redraw();let r=null;try{r=await rfLoad(true)}catch(e){}if(!r)r={ok:false,error:'network'};RF3=r;if(top()&&top().key==='refer')redraw()}
A.refer=()=>openRefer();A.rfAgain=()=>openRefer();
A.rfCopyLink=()=>{if(RF3&&RF3.code)rfCopy3(rfLink(RF3.code),'Link copied')};
A.rfShare=async()=>{if(!RF3||!RF3.code)return;const t=rfText(RF3.code);if(navigator.share){try{await navigator.share({title:'Aspiron Education',text:t});return}catch(e){if(e&&e.name==='AbortError')return}}rfCopy3(t,'Message copied. Paste it in WhatsApp or Telegram.')};
A.rfWa=()=>{if(!RF3||!RF3.code)return;const w=window.open('https://wa.me/?text='+encodeURIComponent(rfText(RF3.code)),'_blank','noopener,noreferrer');if(w)w.opener=null};
V3H.push([/^#\/refer$/,()=>openRefer()]);
/* every other classic address opens its page in the new design (links in notices, notifications, shared links) */
function openSeriesAny(sid,tab){const s=sOf(sid);if(!s){go('test');return}loadExtras();loadMeta();loadExt();if(STORE===null)loadStore();TQ.tf='all';TQ.ts='all';TQ.plan=null;closeLayer();
  TQ.xt=sOk(s)?(tab||'t'):'d';push(ownedPage(sid))}
V3H.push([/^#\/s\/([^/?#]+)$/,m=>openSeriesAny(decodeURIComponent(m[1]),'t')],
  [/^#\/f\/([^/?#]+)$/,m=>{const f=((C().folders)||[]).find(x=>x.id===decodeURIComponent(m[1]));if(f)openSeriesAny(f.series_id,'t');else go('test')}],
  [/^#\/m$/,()=>openMistakes()],[/^#\/b$/,()=>openSaved()],[/^#\/notes$/,()=>openNotes()],[/^#\/n$/,()=>A.bell()],
  [/^#\/h\/.+$/,()=>A.hist()],[/^#\/(series|my)$/,()=>A.mySeries()],
  [/^#\/lib$/,()=>go('lib')],[/^#\/me$/,()=>go('stats')]);

/* ================= FIRST-TIME SETUP in the new design (cannot be skipped) =================
   Shown after sign-in while the profile has no class or target exam from the lists in PF3 (cbt_pf_<mobile>, kept on
   the account by cbt_keep, so a new phone does not ask again). Five steps: welcome, how the app works, class, exam,
   then "all set" with notifications and install. There is no Skip until the class and exam are saved; on every app
   open (and on every page) it comes back until they are. Everything can be changed later (Profile, Settings, menu,
   the bar on the Tests page). */
const OB={st:0,d:null,el:null,t:0};
const obKey=()=>'cbt_v3_onb_'+((AUTH&&AUTH.mobile)||'');
const OBN=5;
const OBC={'Class 9':['9','Foundation'],'Class 10':['10','Boards year'],'Class 11':['11','Starting the race'],'Class 12':['12','Final year'],'Dropper':['D','Repeat year']};
const OBE={NEET:['steth','Medical'],JEE:['atom','Engineering'],CBSE:['book','Board exams'],CUET:['target','University entrance']};
function maybeOnb(){try{clearTimeout(OB.t);if(!AUTH||OB.el||document.body.classList.contains('v3old'))return;
  if(catOk()){lsSet(obKey(),1);return}
  /* the profile from the account is still on its way, or a test / page is open: look again a little later */
  const kb=typeof KEEP!=='undefined'&&KEEP&&KEEP.busy;
  if(INTEST||kb||layer||scrOpen()){OB.t=setTimeout(maybeOnb,kb?700:1500);return}
  openOnb()}catch(e){}}
function obStep(){const d=OB.d,nm=String((AUTH&&AUTH.name)||'').trim().split(' ')[0]||'there',k=`<small class="ob-k">STEP ${OB.st} OF ${OBN-1}</small>`;
  if(OB.st===0)return `<div class="ob-hero"><span class="ob-orb ob-o1"></span><span class="ob-orb ob-o2"></span><span class="ob-orb ob-o3"></span><div class="ob-art">${ic('spark',38)}</div></div>
    <small class="ob-k">WELCOME TO ASPIRON</small><h1>Hi ${esc3(nm)}, let’s set up your study space</h1>
    <p>A quick tour, then two choices: your class and your exam. The app shows the test series, tips and ranks made for you.</p>`;
  if(OB.st===1)return `${k}<h1>How the app works</h1><p>Everything you need for your exam, in one place.</p>
    <div class="ob-guide">${[['layers','Test series','Full syllabus, chapter-wise and mock tests in the real exam pattern'],['trophy','Live tests and All-India rank','Attempt with everyone at the same time and see where you stand'],['chart','Result analysis','Score, accuracy and time for each subject, and a mistake notebook'],['pyq','PYQ and question bank','Past year questions, chapter by chapter, to practise any time']].map((g,i)=>`<div class="ob-g" style="--i:${i}"><span class="ti g">${ic(g[0],20)}</span><span><b>${g[1]}</b><small>${g[2]}</small></span></div>`).join('')}</div>`;
  if(OB.st===3)return `${k}<h1>Which class are you in?</h1><p>Tap one. You can change it later.</p>
    <div class="ob-tiles cls" role="radiogroup" aria-label="Your class">${(goalOf(d.exam)||{cls:PF3.cls}).cls.map((c,i)=>`<button role="radio" class="ob-t${d.cls===c?' on':''}" aria-checked="${d.cls===c}" data-ob="cls" data-v="${c}" style="--i:${i}"><span class="ob-n">${OBC[c][0]}</span><b>${c}</b><small>${OBC[c][1]}</small><i class="ob-ck">${ic('check',14)}</i></button>`).join('')}</div>`;
  if(OB.st===2)return `${k}<h1>What are you preparing for?</h1><p>Your test series and ranks follow this exam.</p>
    <div class="ob-tiles ex" role="radiogroup" aria-label="Target exam">${PF3.exam.map((c,i)=>`<button role="radio" class="ob-t${d.exam===c?' on':''}" aria-checked="${d.exam===c}" data-ob="exam" data-v="${c}" style="--i:${i}"><span class="ti g">${ic(OBE[c][0],22)}</span><b>${esc3(goalName(c))}</b><small>${OBE[c][1]}</small><i class="ob-ck">${ic('check',14)}</i></button>`).join('')}</div>`;
  const np=npOn3(),inst=standalone3();
  return `<div class="ob-done"><span class="ob-ring">${ic('check',34)}</span></div><small class="ob-k">ALL SET</small><h1>Your app is ready for ${esc3(goalName(d.exam))} · ${esc3(d.cls)}</h1>
    <p>Turn on alerts so you never miss a live test or a result.</p>
    <div class="card rows ob-rows"><button class="row" data-ob="np"><span class="ti g">${ic('bell',20)}</span><span><b>Phone notifications</b><small>${np?'On. You are all set.':'Test alerts, results and notices'}</small></span><span class="sw${np?' on':''}" aria-hidden="true"></span></button>
     ${inst?'':`<button class="row" data-ob="inst"><span class="ti g">${ic('dl',20)}</span><span><b>Install the app</b><small>Open it from your home screen</small></span>${ic('right',18)}</button>`}</div>`}
function obDraw(dir){const el=OB.el;if(!el)return;const last=OB.st===OBN-1,ok=OB.st===2?!!OB.d.exam:OB.st===3?!!OB.d.cls:true;
  el.innerHTML=`<div class="ob-in"><div class="ob-top"><div class="ob-dots" aria-hidden="true">${[...Array(OBN)].map((_,i)=>`<i class="${i===OB.st?'on':i<OB.st?'done':''}"></i>`).join('')}</div>${last?'<button class="ob-skip" data-ob="skip">Close</button>':'<span class="ob-need">Takes 1 minute</span>'}</div>
   <div class="ob-b ${dir||''}" aria-live="polite">${obStep()}</div>
   <div class="ob-ft">${OB.st?'<button class="btn ghost" data-ob="back">Back</button>':''}<button class="btn ${OB.st===0||last?'gold lg':''}" data-ob="next"${ok?'':' disabled'}>${OB.st===0?'Let’s start':last?'Go to my dashboard':OB.st===1?'Got it':'Continue'}${ic('right',16)}</button></div></div>`}
function obNext(){if(OB.st===2&&!OB.d.exam||OB.st===3&&!OB.d.cls)return;
  if(OB.st===3){try{pfSave(Object.assign({},stuProf(),{cls:OB.d.cls,exam:OB.d.exam}));if(typeof pfHdr==='function')pfHdr()}catch(err){toast3('Could not save. Please try again.');return}lsSet(obKey(),1);TQ.all=false}
  if(OB.st===OBN-1){obClose(true);return}OB.st++;obDraw(RM?'':'fwd')}
function openOnb(){const p=stuProf();OB.d={cls:PF3.cls.includes(p.cls)?p.cls:'',exam:PF3.exam.includes(p.exam)?p.exam:p.exam==='Boards'?'CBSE':''};OB.st=0;
  const el=document.createElement('div');el.className='ob3';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Set up your study space');OB.el=el;root.querySelector('#app3').appendChild(el);obDraw('');
  requestAnimationFrame(()=>el.classList.add('open'));
  el.addEventListener('click',async e=>{const b=e.target.closest('[data-ob]');if(!b)return;const k=b.dataset.ob;
    /* a tile: tick it, then move on by itself after a short beat */
    if(k==='cls'||k==='exam'){OB.d[k]=b.dataset.v;if(k==='exam'&&OB.d.cls&&!(goalOf(OB.d.exam).cls.includes(OB.d.cls)))OB.d.cls='';hap(8);el.querySelectorAll(`[data-ob="${k}"]`).forEach(t=>{const on=t===b;t.classList.toggle('on',on);t.setAttribute('aria-checked',on)});
      const nx=el.querySelector('[data-ob="next"]');nx&&(nx.disabled=false);const st=OB.st;setTimeout(()=>{if(OB.el&&OB.st===st)obNext()},RM?0:420);return}
    if(k==='skip'){if(catOk())obClose(true);return}
    if(k==='back'){OB.st=Math.max(0,OB.st-1);obDraw(RM?'':'bwd');return}
    if(k==='next'){obNext();return}
    if(k==='np'){try{await npToggle()}catch(err){}setTimeout(()=>{if(OB.el&&OB.st===OBN-1)obDraw('')},400);return}
    if(k==='inst'){try{A.setInstall()}catch(err){}}})}
/* ================= "TWO QUICK THINGS" on every app open (new design) =================
   Install the app and turn on phone notifications: only what is still missing is shown (the classic setupNeed:
   installed = opened as the app, or Chrome says it is on the phone, or installed here before). Nothing when both are
   done. Skip hides it for this open only; it comes back on the next open until both are done. */
let SU3=false;
async function maybeSetup(){try{if(SU3||!AUTH||INTEST||OB.el||layer||scrOpen()||document.body.classList.contains('v3old')||typeof setupNeed!=='function')return;
  if(typeof npInApp==='function'&&npInApp())return;SU3=true;const need=await setupNeed();if(!need.length||layer||scrOpen()||INTEST)return;suDraw(need)}catch(e){}}
function suDraw(need){const row=(k,i,t,d,b)=>`<div class="su-r"><span class="ti g">${ic(i,20)}</span><span class="su-t"><b>${t}</b><small>${d}</small></span><button class="btn sm" data-a="${k}">${b}</button></div>`;
  let blocked=false;try{blocked=window.Notification&&window.Notification.permission==='denied'}catch(e){}
  openSheet(`<h2 id="sheetT">Two quick things</h2><p class="sub">So you never miss a test or a result. Each takes one tap.</p>
   <div class="su-l">${need.includes('install')?row('suInst','dl','Install the app','Open it from your home screen, like an app','Install'):''}${need.includes('notify')?row('suNp','bell','Turn on notifications','Test alerts and results, even when the app is closed',blocked?'How?':'Turn on'):''}</div>
   <button class="btn ghost blk" data-a="close" style="margin-top:14px">Skip for now</button>`)}
const suAgain=()=>setTimeout(async()=>{try{const n=await setupNeed();if(!n.length){closeLayer();toast3('All set!');return}if(layer===sheet&&sheet.querySelector('.su-l'))suDraw(n)}catch(e){}},700);
A.suInst=()=>{closeLayer();setTimeout(()=>{A.setInstall()},200)};
A.suNp=async()=>{let r='denied';try{const N=window.Notification;r=N?N.permission:'denied';if(r==='default')r=await N.requestPermission()}catch(e){}
  if(r==='granted'){try{npEnable()}catch(e){}hap(8);suAgain()}else{closeLayer();setTimeout(()=>npHelp(r==='denied'?'blocked':'ask'),200)}};
function obClose(done){if(!catOk())return;lsSet(obKey(),1);const el=OB.el;OB.el=null;if(!el)return;setTimeout(maybeSetup,900);el.classList.remove('open');setTimeout(()=>el.remove(),RM?0:420);if(done)toast3('All set. You can change these in your profile.');try{softRender()}catch(e){}}

/* ================= MENU: the classic menu's look (profile on top, grouped list, NEW tags, Logout last) =================
   About two thirds of the screen wide, the page behind blurred, and the items come in one after another from the top. */
A.menu=()=>{const u=unread();let n=0;const web=!standalone3();
  const mi=(i,t,k,on,extra,cls)=>`<button class="mi${on?' on':''}${cls||''}${n<14?' ma':''}" data-a="m" data-k="${k}" style="--i:${n++}">${ic(i)}<span>${t}</span>${extra||''}</button>`;
  const nw='<em class="mnew">NEW</em>',gh=t=>`<p class="mgh${n<14?' ma':''}" style="--i:${n++}">${t}</p>`;
  drawer.innerHTML=`<div class="mtop ma" style="--i:${n++}"><button class="mx" data-a="close" aria-label="Close menu">${ic('x',18)}</button><span class="mavw${isDr()?' dr':''}">${avatar('mav')}${isDr()?`<i class="mav-st">${ic('steth',16)}</i>`:''}</span><b>${stuNameH()}</b><button class="mlv" data-a="m" data-k="lvl">${crest(myLv().i,18)}Level ${myLv().n} · ${esc3(myLv().name)}</button><button class="mcat" data-a="m" data-k="cat">${esc3(catOk()?catTxt():'Choose class and exam')}${ic('pen',12)}</button><button class="mvp" data-a="m" data-k="profile">View Profile <span aria-hidden="true">→</span></button></div>
  <div class="mlist">${gh('Study')}${mi('home','Home','home',S.tab==='home')}${mi('tests','Test Series','series',S.tab==='test')}${mi('lib','Library','lib',S.tab==='lib')}${mi('pyq','PYQ Analysis','pyq',0,nw)}${mi('qb','Question Bank','qb',0,nw)}${mi('spark','Test Generator','gen',0,nw)}
   ${gh('My progress')}${mi('medal','Level Up & Streak','lvl',0,nw)}${mi('crown','Weekly League','xpb',0,nw)}${mi('podium','Results & Ranks','results')}${mi('hist','Test History','history')}${mi('mistake','Mistake Notebook','mistakes')}${mi('bookmark','Saved Questions','saved')}${mi('tracker','Study Tracker','tracker')}
   ${gh('Explore')}${mi('store','Store','store')}${mi('gift','Refer & Earn','refer')}${mi('receipt','My Purchases','purchases')}${mi('bell','Notifications','notif',0,u?`<em class="mcnt">${u}</em>`:'')}${mi('hourglass','Exam Countdown','cd')}
   ${gh('Help & settings')}${mi('sun','Theme Settings','theme',0,`<em class="mval">${THEMES[resolveMode(TH.mode)].name}</em>`)}${mi('gear','Settings','settings')}${mi('info','About Us','about')}${mi('mail','Contact Us','contact')}
   ${web?gh('Policies')+mi('file','Terms & Conditions','terms')+mi('file','Privacy Policy','privacy')+mi('file','Refund Policy','refund'):''}
   ${socH()?gh('Follow us')+`<div class="msoc" style="--i:${n++}">${socH()}</div>`:''}
   <div class="mdiv" style="--i:${n++}"></div>${mi('out','Logout','logout',0,'',' mout')}</div>`;
  /* the list is built and laid out first; the slide starts on the next frame, so its first frame is never the heavy one */
  drawer.scrollTop=0;void drawer.offsetHeight;if(RM)openLayer(drawer);else requestAnimationFrame(()=>requestAnimationFrame(()=>openLayer(drawer)))};
A.m=el=>{const k=el.dataset.k;closeLayer();
  /* features open through openF (the FEATURES list), so the menu opens the same page as Home and search */
  const M={cat:()=>A.catEdit(),home:()=>go('home'),series:()=>go('test'),lib:()=>go('lib'),store:()=>{location.href='store'},cd:A.cdEdit,
   about:A.setAbout,terms:A.setTerms,privacy:()=>window.open('privacy','_blank','noopener'),refund:()=>window.open('refund','_blank','noopener'),contact:A.setHelp,
   logout:A.setOut};
  setTimeout(()=>{if(M[k])M[k]();else openF(k)},140)};

/* ---------- theme page: preview live, apply to keep, reset to default ---------- */
function themeHtml(){const mode=resolveMode(THP.mode),P=THEMES[mode].pals,cur=P[THP.pal[mode]]?THP.pal[mode]:'A',tk=tkOf(THP),art=ART[THP.art]?THP.art:'none',fnt=FONTS[THP.font]?THP.font:'geist';
  return `<div class="th-top"><span><b>Appearance</b><small class="th-sv">Saved automatically</small></span><button class="btn sm ghost" data-a="thReset">${ic('hist',15)}Reset</button></div>
  <div class="seg th-seg" role="group" aria-label="Mode">${[['system','System'],['light','Light'],['dark','Dark'],['black','Black']].map(m=>`<button class="${THP.mode===m[0]?'on':''}" data-a="thm" data-v="${m[0]}" aria-pressed="${THP.mode===m[0]}">${m[1]}</button>`).join('')}</div>
  ${THP.mode==='system'?`<p class="hint" style="margin-top:-6px">Follows your phone. It is ${mode} right now.</p>`:''}
  <section class="th-sec" style="--i:0"><div class="sh"><h2>Picture theme</h2><button class="th-more" data-a="thArtAll">See all ${Object.keys(ART).length-1}${ic('right',14)}</button></div>
  <div class="artr" data-noswipe>${artCards(tk,art)}</div>
  ${thBlurRow(art)}
  <p class="hint">Shows on the dark cards: the top of Home, results, profile and tools.</p></section>
  <section class="th-sec" style="--i:1"><div class="sh"><h2>${THEMES[mode].name} themes</h2><button class="th-more" data-a="thPalAll">See all ${Object.keys(P).length}${ic('right',14)}</button></div>
  <div class="pals palr" data-noswipe>${palCards(mode,cur)}</div></section>
  <section class="th-sec" style="--i:2"><div class="sh"><h2>Your own colour</h2><span class="aside">${THP.hue?'On':'Off'}</span></div>
  <div class="card cwc${THP.hue?' on':''}"><div class="cw" role="slider" tabindex="0" aria-label="Your colour" aria-valuemin="0" aria-valuemax="359" aria-valuenow="${THP.hue?THP.hue.h:0}" aria-valuetext="${THP.hue?'Hue '+THP.hue.h:'Off'}"><i class="cw-k"></i></div>
   <div class="cw-s"><span class="cw-sw"></span><b>${THP.hue?'Your colour':'Drag on the circle'}</b><small>Buttons, highlights and the dark cards take this colour. Light, Dark and Black all keep it.</small>
   <button class="btn sm ghost cw-off" data-a="thHueOff"${THP.hue?'':' hidden'}>Use theme colours</button></div></div>
  <div class="cwq" data-noswipe>${[[214,70],[250,62],[275,58],[330,62],[350,70],[12,72],[28,80],[44,82],[150,52],[172,60],[192,64],[0,20]].map(([h,sat])=>`<button class="cwd" data-a="thHue" data-h="${h}" data-s="${sat}" aria-label="Colour ${h}" style="--c:${hslHex(h,sat*.8,mode==='light'?42:62)}"></button>`).join('')}</div></section>
  ${cpHtml(mode)}
  <section class="th-sec" style="--i:4"><div class="sh"><h2>Font</h2><span class="aside">${FONTS[fnt][0]}</span></div>
  <div class="fnts">${Object.entries(FONTS).map(([k,v])=>`<button class="fnt${fnt===k?' on':''}" data-a="thf" data-v="${k}" aria-pressed="${fnt===k}" style="--ff:${fontStack(k).replace(/"/g,"'")}"><span class="fa">Aa</span><span class="fnm"><b>${v[0]}</b><small>${v[2]}</small></span><span class="ck">${ic('check',13)}</span></button>`).join('')}</div>
  <p class="hint">Tap a theme to use it. It is used everywhere in the app, the exam screen too.</p></section>`}
/* v101: the picture and palette cards are shared by the theme page (one left-right row each) and their "See all" pages (a grid) */
const artCards=(tk,art)=>Object.entries(ART).map(([k,v])=>`<button class="artc${art===k?' on':''}" data-a="tha" data-v="${k}" aria-pressed="${art===k}"><span class="artv${k==='none'?' plain':''}" data-k="${k}" style="--av:${artUrl(k,tk,THP.blur)}"><i></i><i></i></span><b>${v[0]}</b><small>${v[1]}</small><span class="ck">${ic('check',13)}</span></button>`).join('');
function palCards(mode,cur){const P=THEMES[mode].pals;return Object.entries(P).map(([k,v])=>{const t=tokens(mode,k);
   const pon=cur===k&&!THP.hue&&!(THP.cus&&THP.cus[mode]);return `<button class="pal${pon?' on':''}" data-a="thp" data-v="${k}" aria-pressed="${pon}"><span class="pv" style="background:${t.bg}"><i class="pv-h" style="background:linear-gradient(155deg,${t.h1},${t.h2})"></i><i class="pv-c" style="background:${t.s};border-color:${t.ln}"><b style="background:${t.tx}"></b><b style="background:${t.mt}"></b></i><i class="pv-a" style="background:linear-gradient(135deg,${t.a1},${t.a2})"></i></span><span class="pn"><b>${v[0]}</b><small>${v[2]}</small></span><span class="ck">${ic('check',14)}</span></button>`}).join('')}
const thBlurRow=art=>`<div class="thblur${art==='none'?' off':''}"><span>${ic('tear',16)}<b>Blur the picture</b></span><div class="seg" role="group" aria-label="Blur the picture">${['Off','Soft','Strong'].map((x,i)=>`<button class="${(THP.blur||0)===i?'on':''}" data-a="thb" data-v="${i}" aria-pressed="${(THP.blur||0)===i}"${art==='none'?' disabled':''}>${x}</button>`).join('')}</div></div>`;
function thArtAllView(){return {t:'Picture themes',s:`${Object.keys(ART).length-1} pictures`,key:'thart',html:()=>{const tk=tkOf(THP),art=ART[THP.art]?THP.art:'none';
  return `${thBlurRow(art)}<div class="artg">${artCards(tk,art)}</div><p class="hint">Tap a picture to use it. It shows on the dark cards of the app.</p>`}}}
function thPalAllView(){const mode=()=>resolveMode(THP.mode);return {t:THEMES[mode()].name+' themes',s:`${Object.keys(THEMES[mode()].pals).length} to choose`,key:'thpal',html:()=>{const m=mode(),P=THEMES[m].pals,cur=P[THP.pal[m]]?THP.pal[m]:'A';
  return `<div class="pals">${palCards(m,cur)}</div>`}}}
A.thArtAll=()=>{if(THP)push(thArtAllView())};
A.thPalAll=()=>{if(THP)push(thPalAllView())};
A.thb=el=>{if(!THP||el.disabled)return;const v=+el.dataset.v;if((THP.blur||0)===v)return;THP.blur=v;$$('[data-a="thb"]').forEach(b=>{const on=+b.dataset.v===v;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  thBuzz();artPv();thVT(()=>{applyTheme(THP,true);thKeep()})};
function openTheme(){THP=clone(TH);CPO='';fontPreviews();cwArm();cpArm();setTimeout(cwPaint,0);push({t:'Theme & colours',s:'Tap a theme to use it',html:themeHtml,leave:()=>{if(thRaf){window.cancelAnimationFrame(thRaf);thRaf=0;if(THP){TH=clone(THP);saveTheme()}}THP=null;clearTimeout(docT);applyTheme(TH)}})}
/* Theme page: a tap is the choice. It is applied and saved at once (no Apply button); Reset sits in the page header.
   Light <-> Dark is a big jump, so a soft veil in the new background colour covers the swap for a moment (opacity
   only). A palette change inside the same mode is small and simply changes, with no redraw of the page. */
function thKeep(){TH=clone(THP);saveTheme()}
let thRaf=0;
/* the tap is answered at once (tick, pressed state, a short buzz); the colours follow on the next frame. Many quick
   taps are merged into one colour change, so the page never queues up work and never stops answering */
function thSoon(redrawPage){if(thRaf)window.cancelAnimationFrame(thRaf);thRaf=requestAnimationFrame(()=>{thRaf=0;if(!THP)return;applyTheme(THP,true);thKeep();if(redrawPage){redraw();cwPaint()}})}
function thNow(redrawPage){if(thRaf){window.cancelAnimationFrame(thRaf);thRaf=0}if(!THP)return;applyTheme(THP,true);thKeep();if(redrawPage){redraw();cwPaint()}}
function thBuzz(){try{navigator.vibrate&&navigator.vibrate(8)}catch(e){}}
A.thm=el=>{if(!THP||THP.mode===el.dataset.v)return;THP.mode=el.dataset.v;$$('[data-a="thm"]').forEach(b=>{const on=b===el;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});thBuzz();thSoon(true)};
A.thp=el=>{if(!THP)return;const m=resolveMode(THP.mode),own=!!THP.hue,hadC=!!(THP.cus&&THP.cus[m]);if(THP.pal[m]===el.dataset.v&&!own&&!hadC)return;THP.pal[m]=el.dataset.v;THP.hue=null;if(hadC){delete THP.cus[m];CPO=''}
  $$('.pal').forEach(b=>{const on=b===el;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});thBuzz();if(own||hadC)thVT(()=>thNow(true));else{thSoon(false);setTimeout(artPv,40)}};
A.thReset=()=>{if(!THP)return;THP=clone(DEF_TH);CPO='';thVT(()=>thNow(true));toast3('Default theme is back.')};
/* picture themes, fonts and the colour wheel (v94). A picture or font change cross-fades the whole screen (View
   Transitions where the phone has them, else it simply changes); dragging on the wheel recolours live, frame by frame. */
function thVT(fn){if(!RM&&document.startViewTransition){try{document.startViewTransition(fn);return}catch(e){}}fn()}
function artPv(){if(!THP)return;const tk=tkOf(THP);$$('.artv').forEach(e=>{e.style.setProperty('--av',artUrl(e.dataset.k,tk,THP.blur))})}
A.tha=el=>{if(!THP||THP.art===el.dataset.v)return;THP.art=el.dataset.v;$$('.artc').forEach(b=>{const on=b.dataset.v===THP.art;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  $$('.thblur').forEach(r=>r.classList.toggle('off',THP.art==='none'));$$('[data-a="thb"]').forEach(b=>{b.disabled=THP.art==='none'});
  thBuzz();thVT(()=>{applyTheme(THP,true);thKeep()})};
A.thf=el=>{if(!THP||THP.font===el.dataset.v)return;THP.font=el.dataset.v;$$('.fnt').forEach(b=>{const on=b===el;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  const sec=el.closest('.th-sec'),a=sec&&sec.querySelector('.aside');if(a)a.textContent=FONTS[THP.font][0];thBuzz();thVT(()=>{applyTheme(THP,true);thKeep()})};
function cwSet(h,s,fin){if(!THP)return;const was=!!THP.hue;THP.hue={h:Math.round((h%360+360)%360),s:Math.round(Math.max(20,Math.min(100,s)))};cwPaint();
  if(!was)$$('.pal').forEach(b=>{b.classList.remove('on');b.setAttribute('aria-pressed',false)});thSoon(false);if(fin)setTimeout(artPv,60)}
A.thHue=el=>{thBuzz();cwSet(+el.dataset.h,+el.dataset.s,true)};
A.thHueOff=()=>{if(!THP||!THP.hue)return;THP.hue=null;thBuzz();thVT(()=>thNow(true))};
/* paint the wheel's knob, the sample dot and the on / off texts from THP.hue (no redraw of the page) */
function cwPaint(){const w=$('.cw');if(!w||!THP)return;const c=w.closest('.cwc'),h=THP.hue,k=w.querySelector('.cw-k'),R=w.clientWidth/2||90,sw=c.querySelector('.cw-sw');
  c.classList.toggle('on',!!h);const off=c.querySelector('.cw-off');if(off)off.hidden=!h;const t=c.querySelector('.cw-s b');if(t)t.textContent=h?'Your colour':'Drag on the circle';
  const sec=c.closest('.th-sec'),as=sec&&sec.querySelector('.aside');if(as)as.textContent=h?'On':'Off';
  if(!h){k.style.opacity='0';sw.style.background='conic-gradient(from 0deg,#e5484d,#f5a524,#30a46c,#0091ff,#8e4ec6,#e5484d)';w.setAttribute('aria-valuetext','Off');$$('.cwd').forEach(d=>d.classList.remove('on'));return}
  const r=(h.s-20)/80*(R-14),a=h.h*Math.PI/180;k.style.opacity='1';k.style.transform=`translate(${(Math.sin(a)*r).toFixed(1)}px,${(-Math.cos(a)*r).toFixed(1)}px)`;
  const col=hslHex(h.h,h.s*.8,resolveMode(THP.mode)==='light'?42:62);k.style.background=col;sw.style.background=col;
  w.setAttribute('aria-valuenow',h.h);w.setAttribute('aria-valuetext','Hue '+h.h+', strength '+h.s+' percent');
  $$('.cwd').forEach(d=>d.classList.toggle('on',+d.dataset.h===h.h&&+d.dataset.s===h.s))}

/* ---------- Make your own: every part of the screen, any colour ----------
   Starts from the theme picked above. Each part has three sliders (colour, strength, dark <-> light), the phone's own
   colour picker for any colour, and a hex box; the shades that belong to it (hover, borders, grey text, menu bar)
   follow by themselves. Saved per mode: Light, Dark and Black each keep their own. A warning shows when text would
   be hard to read. Everything changes live; the page itself is the preview. */
const CP={bg:['Background','The page behind everything','var(--bg)'],s:['Cards & boxes','Cards, tiles, sheets, the menu bar','var(--surface)'],
  tx:['Text','Headings and main text (grey text follows it)','var(--tx)'],ink:['Main buttons','Start test, Save and other main buttons','var(--ink)'],
  acc:['Highlights','Selected items, links, rings, gold buttons','var(--acc)'],hero:['Dark cards','Home top card, results, profile','linear-gradient(155deg,var(--hero1),var(--hero2))']};
let CPO='';
const cpVal=(k,tk)=>k==='hero'?tk.h1:tk[k];
function cpWarn(tk){const w={},bg=solid(tk.bg),s=solid(tk.s),tx=solid(tk.tx),ink=solid(tk.ink),h1=solid(tk.h1);
  if(tx&&bg&&ccr(tx,bg)<4.5)w.tx=w.bg='Text is hard to read on this background.';
  if(tx&&s&&ccr(tx,s)<4.5){w.s='Text is hard to read on the cards.';w.tx=w.tx||w.s}
  if(ink&&ccr(ink,conOn(ink))<4.5)w.ink='Button text may be hard to read.';
  if(h1&&ccr(h1,'#ffffff')<3.5)w.hero='Too light: the white text on these cards is hard to read.';
  return w}
function cpEd(k,v){const [h,sa,l]=hex2hsl(v);
  return `<div class="cpe" data-k="${k}" style="--h:${h};--s:${sa}%;--l:${l}%">
   <label class="cpl"><span>Colour</span><input type="range" class="cpr-h" min="0" max="360" value="${h}" aria-label="${CP[k][0]}: colour"></label>
   <label class="cpl"><span>Strength</span><input type="range" class="cpr-s" min="0" max="100" value="${sa}" aria-label="${CP[k][0]}: strength"></label>
   <label class="cpl"><span>Dark · Light</span><input type="range" class="cpr-l" min="0" max="100" value="${l}" aria-label="${CP[k][0]}: dark or light"></label>
   <div class="cpf"><label class="cpp"><input type="color" class="cpc" value="${v}" aria-label="Pick any colour">${ic('drop',15)}<span>Any colour</span></label>
   <input class="cph" value="${v}" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Colour code">
   <button class="btn sm ghost" data-a="cpRe" data-k="${k}">${ic('hist',14)}Reset</button></div><p class="cpw" role="status"></p></div>`}
function cpHtml(mode){const tk=tkOf(THP),c=(THP.cus&&THP.cus[mode])||{},n=Object.keys(c).length,w=cpWarn(tk);
  return `<section class="th-sec cpsec" style="--i:3"><div class="sh"><h2>Make your own</h2><span class="aside">${n?n+' changed':'All parts'}</span></div>
  <div class="card cpbox"><div class="cpv" aria-hidden="true"><i class="cpv-h"></i><i class="cpv-c"><b></b><b></b></i><i class="cpv-b"></i><i class="cpv-a"></i></div>
   <p class="cpi">Pick a colour for each part. These are for <b>${THEMES[mode].name}</b>; the other modes keep their own.</p>
   ${CPK.map(k=>{const v=cpVal(k,tk),on=CPO===k,own=!!c[k];return `<div class="cpr${on?' on':''}" data-k="${k}"><button class="cpb" data-a="cpo" data-k="${k}" aria-expanded="${on}"><span class="cps" style="background:${CP[k][2]}"></span><span class="cpn"><b>${CP[k][0]}</b><small>${CP[k][1]}</small></span><em class="cpx${own?' own':''}">${own?esc3(c[k]):'Theme'}</em>${ic('down',16)}</button>
    <p class="cpw0"${w[k]?'':' hidden'}>${ic('warn',13)}<span>${w[k]||''}</span></p>${on&&solid(v)?cpEd(k,v):''}</div>`}).join('')}
   ${n?`<button class="btn ghost cpall" data-a="cpAll">${ic('hist',15)}Use the theme's colours again</button>`:''}</div></section>`}
function cpRedraw(){const sec=$('.cpsec');if(!sec||!THP)return;const t=document.createElement('div');t.innerHTML=cpHtml(resolveMode(THP.mode));const n=t.firstElementChild;n.style.animation='none';sec.replaceWith(n)}
A.cpo=el=>{const k=el.dataset.k;CPO=CPO===k?'':k;thBuzz();cpRedraw();if(CPO){const r=$('.cpr.on');r&&setTimeout(()=>r.scrollIntoView({block:'nearest',behavior:RM?'auto':'smooth'}),60)}};
function cpSet(k,v,from){if(!THP||!solid(v))return;const m=resolveMode(THP.mode);THP.cus=THP.cus||{};THP.cus[m]=Object.assign({},THP.cus[m],{[k]:v.toLowerCase()});
  const r=$('.cpr[data-k="'+k+'"]');if(r){const e=r.querySelector('.cpe'),[h,sa,l]=hex2hsl(v);
    if(e){e.style.setProperty('--h',h);e.style.setProperty('--s',sa+'%');e.style.setProperty('--l',l+'%');
      if(from!=='rng'){e.querySelector('.cpr-h').value=h;e.querySelector('.cpr-s').value=sa;e.querySelector('.cpr-l').value=l}
      if(from!=='pick')e.querySelector('.cpc').value=v;if(from!=='hex')e.querySelector('.cph').value=v}
    const x=r.querySelector('.cpx');x.textContent=v;x.classList.add('own')}
  const a=$('.cpsec .aside');if(a)a.textContent=Object.keys(THP.cus[m]).length+' changed';
  thSoon(false);cpWarnPaint()}
function cpWarnPaint(){if(!THP)return;const w=cpWarn(tkOf(THP));$$('.cpr').forEach(r=>{const p=r.querySelector('.cpw0'),t=w[r.dataset.k];p.hidden=!t;p.querySelector('span').textContent=t||''})}
A.cpRe=el=>{if(!THP)return;const m=resolveMode(THP.mode),c=THP.cus&&THP.cus[m];if(!c||!c[el.dataset.k])return;delete c[el.dataset.k];if(!Object.keys(c).length)delete THP.cus[m];thBuzz();thSoon(false);setTimeout(cpRedraw,30)};
A.cpAll=()=>{if(!THP)return;delete THP.cus[resolveMode(THP.mode)];CPO='';thBuzz();thVT(()=>{thNow(false);cpRedraw()});toast3("The theme's colours are back.")};
let cpArmed=false;
function cpArm(){if(cpArmed||!root)return;cpArmed=true;
  root.addEventListener('input',e=>{const t=e.target,ed=t.closest&&t.closest('.cpe');if(!ed)return;const k=ed.dataset.k;
    if(t.type==='range'){const h=+ed.querySelector('.cpr-h').value,sa=+ed.querySelector('.cpr-s').value,l=+ed.querySelector('.cpr-l').value;cpSet(k,hslHex(h,sa,l),'rng')}
    else if(t.classList.contains('cpc'))cpSet(k,t.value,'pick');
    else if(t.classList.contains('cph')){let v=t.value.trim();if(v[0]!=='#')v='#'+v;if(/^#[0-9a-f]{3}$/i.test(v))v='#'+v.slice(1).split('').map(x=>x+x).join('');if(solid(v))cpSet(k,v,'hex')}})}
let cwArmed=false;
function cwArm(){if(cwArmed||!root)return;cwArmed=true;
  const at=(w,e)=>{const r=w.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,R=r.width/2-14;
    return [Math.atan2(dx,-dy)*180/Math.PI,20+80*Math.min(1,Math.hypot(dx,dy)/R)]};
  root.addEventListener('pointerdown',e=>{const w=e.target.closest&&e.target.closest('.cw');if(!w)return;e.preventDefault();try{w.setPointerCapture(e.pointerId)}catch(x){}
    w.classList.add('drag');cwSet(...at(w,e));thBuzz();
    const mv=ev=>cwSet(...at(w,ev)),up=()=>{w.classList.remove('drag');w.removeEventListener('pointermove',mv);w.removeEventListener('pointerup',up);w.removeEventListener('pointercancel',up);artPv()};
    w.addEventListener('pointermove',mv);w.addEventListener('pointerup',up);w.addEventListener('pointercancel',up)});
  root.addEventListener('keydown',e=>{const w=e.target.closest&&e.target.closest('.cw');if(!w||!THP)return;const h=THP.hue||{h:214,s:70},d={ArrowRight:[5,0],ArrowLeft:[-5,0],ArrowUp:[0,5],ArrowDown:[0,-5]}[e.key];
    if(!d)return;e.preventDefault();cwSet(h.h+d[0],h.s+d[1],true)})}



/* ================= SWIPE BETWEEN TABS, and SLIDE ALONG THE DOCK =================
   Like a phone's home screens: drag the screen left / right to go to the next / previous tab (the page follows the
   finger; a short flick is enough). Tapping the dock works as before. On the dock, keep the finger down and slide it:
   each tab it passes is shown, with a light buzz on every step. Inner rows that scroll sideways (chips, posters,
   carousels) keep their own swipe; vertical scrolling is untouched. */
const hap=ms=>{try{navigator.vibrate&&navigator.vibrate(ms||8)}catch(e){}};
const tabIx=()=>Math.max(0,NAV.findIndex(n=>n[0]===S.tab));
let SWD='',swGhost=null;
function hScroller(el){for(let e=el;e&&e!==main;e=e.parentElement){if(e.closest&&e.closest('[data-noswipe],input,textarea,select,[contenteditable]'))return true;
  if(e.scrollWidth>e.clientWidth+4){const o=getComputedStyle(e).overflowX;if(o==='auto'||o==='scroll')return true}}return false}
function swipeInit(){if(swipeInit.done)return;swipeInit.done=true;
  /* ---- the screen: the next / previous tab is drawn beside the page and comes in with the finger ---- */
  let x0=0,y0=0,t0=0,dx=0,mode='',w=1,swF=0,gh=null,gd=0,gtop=0;
  const GAP=14,ease='cubic-bezier(.22,1,.36,1)';
  const ghostFor=d=>{const n=tabIx()+d;if(n<0||n>=NAV.length)return null;const g=document.createElement('div');g.className='main swg';g.setAttribute('aria-hidden','true');
    const keep=S.tab;S.tab=NAV[n][0];try{g.innerHTML=VIEW[S.tab]()}catch(e){g.innerHTML=''}S.tab=keep;
    const r=main.getBoundingClientRect(),hd=$('#hdr');gtop=hd?Math.max(0,hd.getBoundingClientRect().bottom):0;
    g.style.cssText=`position:fixed;top:${gtop}px;left:${r.left}px;width:${r.width}px;height:${window.innerHeight-gtop}px;overflow:hidden;margin:0;z-index:4;pointer-events:none;will-change:transform`;
    main.parentElement.appendChild(g);return g};
  const dropGhost=()=>{if(gh){gh.remove();gh=null}gd=0};
  const paint=()=>{main.style.transform=`translate3d(${dx}px,0,0)`;if(gh)gh.style.transform=`translate3d(${dx+gd*(w+GAP)}px,0,0)`;
    dock.style.setProperty('--i',Math.max(0,Math.min(NAV.length-1,tabIx()-dx/w*(gh?1:.25))))};
  const settle=(cb,ms)=>{main.style.transition=gh?`transform ${ms}ms ${ease}`:'';if(gh)gh.style.transition=`transform ${ms}ms ${ease}`;dock.classList.add('swp');setTimeout(cb,RM?0:ms)};
  main.addEventListener('touchstart',e=>{mode='';dx=0;if(e.touches.length!==1||STK.length||layer||INTEST||hScroller(e.target)){mode='no';return}
    const p=e.touches[0];x0=p.clientX;y0=p.clientY;t0=Date.now();w=main.clientWidth||window.innerWidth},{passive:true});
  main.addEventListener('touchmove',e=>{if(mode==='no'||mode==='v'||e.touches.length!==1)return;const p=e.touches[0],mx=p.clientX-x0,my=p.clientY-y0;
    if(!mode){if(Math.abs(mx)<10&&Math.abs(my)<10)return;mode=Math.abs(mx)>Math.abs(my)*1.15?'h':'v';if(mode==='v')return;dock.classList.add('swp')}
    const d=mx<0?1:-1;if(d!==gd){dropGhost();if(!RM){gh=ghostFor(d);gd=gh?d:0}}
    dx=gh||RM?mx:mx*.25;
    if(!RM&&!swF){swF=requestAnimationFrame(()=>{swF=0;if(mode!=='h')return;main.style.transition='';paint()})}},{passive:true});
  const back=()=>{dx=0;if(RM){dropGhost();main.style.transform='';dock.classList.remove('swp');syncDock();return}
    main.style.transition=`transform .34s ${ease}`;if(gh)gh.style.transition=`transform .34s ${ease}`;main.style.transform='';if(gh)gh.style.transform=`translate3d(${gd*(w+GAP)}px,0,0)`;syncDock();
    setTimeout(()=>{main.style.transition='';dropGhost();dock.classList.remove('swp')},360)};
  const end=()=>{if(mode!=='h'){mode='';return}mode='';const v=Math.abs(dx)/Math.max(1,Date.now()-t0),i=tabIx(),go2=Math.abs(dx)>Math.min(90,w*.22)||(v>.45&&Math.abs(dx)>30);
    const n=dx<0?i+1:i-1;
    if(!(go2&&n>=0&&n<NAV.length&&(gh||RM))){back();return}
    if(RM){dropGhost();SWD='';hap(8);go(NAV[n][0]);return}
    const ms=Math.max(160,Math.min(300,Math.round((w-Math.abs(dx))/Math.max(.9,v)))),g=gh;
    main.style.transition=`transform ${ms}ms ${ease}`;g.style.transition=`transform ${ms}ms ${ease}`;main.style.transform=`translate3d(${-gd*(w+GAP)}px,0,0)`;g.style.transform='translate3d(0,0,0)';
    dock.style.setProperty('--i',n);hap(8);
    setTimeout(()=>{SWD='';swGhost=g;gh=null;gd=0;go(NAV[n][0])},ms)};
  main.addEventListener('touchend',end,{passive:true});main.addEventListener('touchcancel',()=>{if(mode==='h'){mode='';back()}},{passive:true});
  /* ---- the dock: slide the finger along it ---- */
  let dk=false,moved=false,cur=-1,tmr=0,sx=0;
  const ixAt=x=>{const r=dock.getBoundingClientRect();return Math.max(0,Math.min(NAV.length-1,Math.floor((x-r.left)/(r.width/NAV.length))))};
  dock.addEventListener('touchstart',e=>{if(e.touches.length!==1)return;dk=true;moved=false;sx=e.touches[0].clientX;cur=ixAt(sx)},{passive:true});
  dock.addEventListener('touchmove',e=>{if(!dk)return;const x=e.touches[0].clientX;if(!moved&&Math.abs(x-sx)<8)return;moved=true;e.preventDefault();
    const i=ixAt(x);if(i===cur)return;cur=i;hap(6);dock.classList.add('drag');dock.style.setProperty('--i',i);
    dock.querySelectorAll('button').forEach((b,j)=>b.classList.toggle('hov',j===i));
    clearTimeout(tmr);tmr=setTimeout(()=>{if(NAV[cur][0]!==S.tab){SWD='';go(NAV[cur][0])}},110)},{passive:false});
  const dEnd=()=>{if(!dk)return;dk=false;dock.classList.remove('drag');dock.querySelectorAll('button.hov').forEach(b=>b.classList.remove('hov'));
    if(moved){clearTimeout(tmr);if(NAV[cur]&&NAV[cur][0]!==S.tab){SWD='';go(NAV[cur][0])}else syncDock();
      const stop=ev=>{ev.stopPropagation();ev.preventDefault()};dock.addEventListener('click',stop,{capture:true,once:true});setTimeout(()=>dock.removeEventListener('click',stop,{capture:true}),400)}};
  dock.addEventListener('touchend',dEnd,{passive:true});dock.addEventListener('touchcancel',dEnd,{passive:true})}
/* ================= WIRING INTO THE CLASSIC APP ================= */
function boot(){if(booted)return;ensureHost();booted=true;
  main=$('#main');dock=$('#dock');scr=$('#scr');sheet=$('#sheet');drawer=$('#drawer');scrim=$('#scrim');
  root.addEventListener('click',onClick);
  root.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('.fc')){e.preventDefault()}});
  dock.innerHTML=NAV.map(n=>`<button data-a="tab" data-tab="${n[0]}" aria-label="${n[1]}">${ic(n[2])}<span>${n[1]}</span></button>`).join('');
  $('#mnu').innerHTML=ic('menu',22);$('#dsr').innerHTML=ic('search',20);$('#scrBack').innerHTML=ic('back',20);syncBell();
  /* the header looks the same at every scroll position (no class toggled on scroll) */
  if(!RM){const w=$('#bmk');const sh=()=>{if(document.hidden||document.body.classList.contains('v3old')||!document.body.classList.contains('v3on'))return;w.classList.remove('go');void w.offsetWidth;w.classList.add('go')};setTimeout(sh,900);setInterval(sh,9000)}
  /* computers: a soft light follows the pointer over the dark hero cards and tool cards (one write per frame) */
  if(!RM&&matchMedia('(hover:hover) and (pointer:fine)').matches){let sp=null,raf=0;root.addEventListener('pointermove',e=>{sp=e;if(raf)return;raf=requestAnimationFrame(()=>{raf=0;const c=sp.target.closest&&sp.target.closest('.hero,.tl,.scard,.pc');if(!c)return;const r=c.getBoundingClientRect();c.style.setProperty('--mx',(sp.clientX-r.left)+'px');c.style.setProperty('--my',(sp.clientY-r.top)+'px')})},{passive:true})}
  applyTheme(TH);syncDock();try{swipeInit()}catch(e){}}
const _route=route;
route=async function(){
  if(!v3On()||typeof AUTH==='undefined'||!AUTH||INTEST){if(!AUTH)document.body.classList.remove('v3on','v3old');return _route.apply(this,arguments)}
  boot();document.body.classList.add('v3on');
  let h=location.hash||'#/';
  if(lockHash!==null){if(h===lockHash)return;lockHash=null}
  /* classic addresses of pages that now live in the new design (question bank, test generator) */
  const m3=V3H.map(([re,f])=>[h.match(re),f]).find(x=>x[0]);
  if(m3){closeLayer();while(STK.length)pop();try{history.replaceState(null,'','#/')}catch(e){}h='#/';const f=goThen;goThen=()=>{f&&f();m3[1](m3[0])}}
  if(!isNewHash(h)){try{history.replaceState(null,'','#/')}catch(e){}h='#/'}
  toNew();
  /* the profile, countdown and study tracker kept on the account (cbt_keep): fetched once per page load, as the classic pages do */
  try{if(typeof keepPull==='function')setTimeout(keepPull,0)}catch(e){}
  if(!CAT||Date.now()-CATAT>30000){if(!CAT)main.innerHTML='<div class="card sk" style="height:220px;margin-top:8px"></div><div class="card sk" style="height:160px"></div><div class="card sk" style="height:200px"></div>';
    const ok=await loadCat(!!CAT);if(!ok){if(AUTH)netErr3();return}if(INTEST||!AUTH)return}
  if(NOTES===null)loadNotes();
  const tab=tabOf(h),changed=tab!==S.tab||!main.children.length||main.querySelector('.sk');S.tab=tab;syncDock();if(changed)scrollTo(0,0);render(changed);if(!goThen)setTimeout(maybeOnb,tab==='home'?1100:600);if(tab==='home'&&!goThen)setTimeout(maybeSetup,1700);
  if(goThen){const f=goThen;goThen=null;setTimeout(f,0)}};
if(typeof login==='function'){const _login=login;login=function(){document.body.classList.remove('v3on','v3old');return _login.apply(this,arguments)}}
if(typeof cdRefresh==='function'){const _cdr=cdRefresh;cdRefresh=function(){const r=_cdr.apply(this,arguments);if(booted&&document.body.classList.contains('v3on')&&!document.body.classList.contains('v3old')&&(S.tab==='home'||S.tab==='tools'))softRender();return r}}
window.v3BackNew=()=>{document.body.classList.remove('x3ins');A.backNew()};
window.v3Enable=function(){lsSet('cbt_v3',true)};
window.v3Disable=function(){lsSet('cbt_v3',true)};
/* already signed in and the new design chosen: take over the first screen */
if(v3On()&&typeof AUTH!=='undefined'&&AUTH&&!INTEST){boot();document.body.classList.add('v3on');route()}

/* ================= REVIEW REQUEST after a test (both designs) =================
   After every submitted test the student is asked to rate THAT TEST (v66: cbt_test_review_save, private to the admin;
   before v66 is run, the test series is asked for instead): stars AND a short comment (at least 15
   letters) are needed to send. Closing once shows a gentle "just 20 seconds" note; closing again lets them go.
   Not asked again once they have written a review with a comment. Saved with cbt_review_save (v23), one review per
   series, which the student can change any time from the series page (Reviews). */
const RVMIN=15;
let rvHost=null;
function rvDark(){try{if(document.body.classList.contains('v3on')&&!document.body.classList.contains('v3old')&&host)return host.dataset.mode!=='light';return document.documentElement.dataset.theme==='dark'}catch(e){return false}}
const RVCSS=`:host{all:initial}*{box-sizing:border-box;margin:0;padding:0;font:inherit;color:inherit}
.w{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:flex-end;justify-content:center;font-family:Geist,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.bg{position:absolute;inset:0;background:rgba(10,10,12,.45);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);opacity:0;transition:opacity .35s ease}
.w{touch-action:none}.c{touch-action:pan-y}
.c{position:relative;width:100%;max-width:460px;background:var(--s);color:var(--tx);border-radius:28px 28px 0 0;padding:22px 20px calc(22px + env(safe-area-inset-bottom,0px));box-shadow:0 -20px 60px -20px rgba(0,0,0,.4);transform:translateY(105%);transition:transform .5s cubic-bezier(.2,.9,.25,1)}
.on .bg{opacity:1}.on .c{transform:none}
.c{max-height:100%;overflow-y:auto;overscroll-behavior:contain}
.x{position:absolute;top:14px;right:14px;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:var(--s2);border:0;cursor:pointer}
.x svg{width:18px;height:18px}
.ic{width:52px;height:52px;border-radius:16px;display:grid;place-items:center;background:var(--soft);color:var(--acc);margin-bottom:14px}
.ic svg{width:26px;height:26px}
h2{font-size:21px;font-weight:600;letter-spacing:-.02em;line-height:1.25;padding-right:40px}
p.s{margin-top:6px;font-size:14.5px;line-height:1.55;color:var(--mut)}
.st{display:flex;gap:8px;justify-content:center;margin:20px 0 6px}
.st button{width:48px;height:48px;border:0;background:none;cursor:pointer;color:var(--line2);transition:transform .25s cubic-bezier(.3,1.6,.5,1),color .2s}
.st button svg{width:44px;height:44px}.st button.on{color:#e3a72f}.st button:active{transform:scale(.85)}
.st button.pop{transform:scale(1.18)}
.lb{text-align:center;font-size:13.5px;font-weight:500;color:var(--mut);min-height:20px}
textarea{display:block;width:100%;margin-top:14px;min-height:104px;resize:none;border-radius:16px;border:1.5px solid var(--line);background:var(--s2);padding:13px 14px;font-size:15px;line-height:1.5;outline:none;transition:border-color .2s}
textarea:focus{border-color:var(--acc)}
.ft{display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:12.5px;color:var(--mut)}
.ft .ok{color:#2d8a5e;font-weight:600}
.go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:52px;margin-top:16px;border:0;border-radius:16px;background:var(--ink);color:var(--on);font-size:16px;font-weight:600;cursor:pointer;transition:opacity .2s,transform .2s}
.go:disabled{opacity:.35;cursor:default}.go:not(:disabled):active{transform:scale(.98)}
.ln{display:block;width:100%;margin-top:10px;height:44px;border:0;background:none;font-size:14.5px;font-weight:500;color:var(--mut);cursor:pointer}
.er{margin-top:10px;font-size:13.5px;color:#c0453e;text-align:center;min-height:0}
.ty{text-align:center;padding:18px 0 8px}.ty .ic{margin:0 auto 14px}.ty h2{padding:0}
@media (prefers-reduced-motion: reduce){.c,.bg{transition:none}}`;
const RVI={star:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.5 2.3a.6.6 0 0 1 1 0l2.6 5.4 5.9.9a.6.6 0 0 1 .3 1l-4.3 4.2 1 5.9a.6.6 0 0 1-.8.6L12 17.6l-5.3 2.8a.6.6 0 0 1-.8-.6l1-5.9-4.3-4.2a.6.6 0 0 1 .3-1l5.9-.9z"/></svg>',
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  heart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 5.6 5 5 0 0 1 21.2 11C19 15.6 12 20 12 20z"/></svg>'};
const RVW=['','Poor','Could be better','Good','Very good','Excellent'];
function rvClose(){if(!rvHost)return;const h=rvHost;rvHost=null;try{if(h._lock){document.documentElement.style.overflow=h._lock[0];document.body.style.overflow=h._lock[1]}}catch(e){}try{if(h._vvf){visualViewport.removeEventListener('resize',h._vvf);visualViewport.removeEventListener('scroll',h._vvf)}}catch(e){}const w=h.shadowRoot.querySelector('.w');w.classList.remove('on');setTimeout(()=>h.remove(),RM?0:420)}
async function rvAsk(sid,title,manual,test,pre){
  if(rvHost||(!sid&&!test)||typeof rpc!=='function')return;
  if(!manual&&document.body.classList.contains('intest'))return;
  let mine=null;
  /* one test (v66); if the server does not have it yet, the series as before */
  if(test&&test.id){try{const r=await rpc('cbt_test_review_mine',{p_test:test.id});if(r&&r.ok)mine=r.review;else if(r&&r.error==='server'&&r.status===404){test=null}else return}catch(e){return}
    if(!test&&!sid)return}
  if(!test){try{const r=await rpc('cbt_review_mine',{p_series:sid});if(!r||!r.ok){if(manual&&typeof toast==='function')toast('Could not open reviews. Please try again.');return}mine=r.review}catch(e){return}}
  if(!manual&&mine&&String(mine.body||'').trim().length>=RVMIN)return;
  if(rvHost||(!manual&&document.body.classList.contains('intest')))return;
  const d=rvDark(),T=d?{s:'#1e1f22',s2:'#27282c',tx:'#ededee',mut:'#a3a5aa',line:'#34353a',line2:'#45464c',ink:'#ededee',on:'#161719',acc:'#d6b878',soft:'#2c271d'}
    :{s:'#ffffff',s2:'#f3f3f1',tx:'#17181b',mut:'#5e6066',line:'#e2e2de',line2:'#d4d4cf',ink:'#1d1e22',on:'#ffffff',acc:'#85672c',soft:'#f4ecdc'};
  rvHost=document.createElement('div');rvHost.id='rvAsk';document.body.appendChild(rvHost);const R=rvHost.attachShadow({mode:'open'});
  let rating=pre>=1&&pre<=5?Math.round(pre):mine?mine.rating:0,nudged=false;
  R.innerHTML=`<style>${RVCSS}:host{--s:${T.s};--s2:${T.s2};--tx:${T.tx};--mut:${T.mut};--line:${T.line};--line2:${T.line2};--ink:${T.ink};--on:${T.on};--acc:${T.acc};--soft:${T.soft}}</style>
   <div class="w" role="dialog" aria-modal="true" aria-labelledby="rvT"><div class="bg"></div><div class="c"><button class="x" aria-label="Close">${RVI.x}</button><div class="body"></div></div></div>`;
  const W=R.querySelector('.w'),B=R.querySelector('.body');
  /* keyboard: the popup is pinned to the visible part of the screen (above the keyboard); only the card scrolls,
     once when the keyboard opens and once after a star tap. The page behind is never scrolled by this code. */
  const C=R.querySelector('.c');let kbUp=false,lk=-1,lt=-1;
  const fit=()=>{if(!kbUp)return;try{const ta=B.querySelector('textarea');if(ta)C.scrollTop+=ta.getBoundingClientRect().top-C.getBoundingClientRect().top-(C.clientHeight-ta.offsetHeight)/2}catch(e){}};
  const vvf=()=>{const vv=window.visualViewport;if(!vv)return;const k=Math.max(0,Math.round(innerHeight-vv.height-vv.offsetTop)),t=Math.round(vv.offsetTop);
    if(Math.abs(k-lk)<3&&Math.abs(t-lt)<3)return;lk=k;lt=t;const was=kbUp;kbUp=k>60;W.style.top=t+'px';W.style.height=Math.round(vv.height)+'px';W.style.bottom='auto';if(kbUp&&!was)setTimeout(fit,150)};
  if(window.visualViewport){visualViewport.addEventListener('resize',vvf);visualViewport.addEventListener('scroll',vvf);rvHost._vvf=vvf}
  /* the page behind stays still: no scrolling it, no drifting when the keyboard opens */
  const de=document.documentElement,bo=document.body;rvHost._lock=[de.style.overflow,bo.style.overflow];de.style.overflow='hidden';bo.style.overflow='hidden';
  W.addEventListener('touchmove',e=>{if(!C.contains(e.target)||C.scrollHeight<=C.clientHeight+1)e.preventDefault()},{passive:false});
  W.addEventListener('wheel',e=>{if(!C.contains(e.target))e.preventDefault()},{passive:false});
  const form=()=>{B.innerHTML=`<div class="ic">${RVI.star}</div><h2 id="rvT">${manual?'Your review':'How was your test?'}</h2>
    <p class="s">${test?`Rate <b>${esc3(test.title||'this test')}</b>. Tell us about the questions, the level and the time. It goes straight to our team.`:`Rate <b>${esc3(title||'this test series')}</b>. Your words help other students choose, and help us make every test better.`}</p>
    <div class="st" role="radiogroup" aria-label="Your rating">${[1,2,3,4,5].map(n=>`<button role="radio" aria-checked="${rating===n}" aria-label="${n} star${n>1?'s':''}" data-n="${n}" class="${n<=rating?'on':''}">${RVI.star}</button>`).join('')}</div>
    <p class="lb">${rating?RVW[rating]:'Tap a star'}</p>
    <textarea maxlength="600" placeholder="What did you like? What can we do better? (at least ${RVMIN} letters)" aria-label="Your review">${esc3(mine&&mine.body||'')}</textarea>
    <div class="ft"><span class="hn"></span><span class="ct"></span></div>
    <button class="go" disabled>Submit review</button><p class="er" role="alert"></p>`;wire()};
  const sync=()=>{const ta=B.querySelector('textarea');if(!ta)return;const n=ta.value.trim().length,ok=rating&&n>=RVMIN;B.querySelector('.go').disabled=!ok;B.querySelector('.ct').textContent=ta.value.length+' / 600';
    const hn=B.querySelector('.hn');hn.className='hn'+(n>=RVMIN?' ok':'');hn.textContent=!rating?'Choose your stars':n>=RVMIN?'Ready to send':`${RVMIN-n} more letter${RVMIN-n===1?'':'s'} please`};
  const wire=()=>{B.querySelectorAll('.st button').forEach(b=>b.addEventListener('click',()=>{rating=+b.dataset.n;B.querySelectorAll('.st button').forEach(x=>{const on=+x.dataset.n<=rating;x.classList.toggle('on',on);x.setAttribute('aria-checked',String(+x.dataset.n===rating))});
      b.classList.add('pop');setTimeout(()=>b.classList.remove('pop'),220);B.querySelector('.lb').textContent=RVW[rating];sync();const ta=B.querySelector('textarea');if(!ta.value.trim())ta.focus({preventScroll:true});setTimeout(fit,350)}));
    B.querySelector('textarea').addEventListener('input',sync);B.querySelector('.go').addEventListener('click',send);sync()};
  const send=async()=>{const ta=B.querySelector('textarea'),go=B.querySelector('.go'),er=B.querySelector('.er'),body=ta.value.trim();if(!rating||body.length<RVMIN)return;
    go.disabled=true;go.textContent='Sending…';er.textContent='';let r=null;
    try{r=test?await rpc('cbt_test_review_save',{p_test:test.id,p_rating:rating,p_body:body}):await rpc('cbt_review_save',{p_series:sid,p_rating:rating,p_body:body,p_photo:''})}catch(e){}
    if(!r||!r.ok){go.textContent='Submit review';sync();er.textContent=r&&r.error==='busy'?'Please wait a few seconds and try again.':r&&r.error==='not_unlocked'?'Reviews open once this series is unlocked for you.':r&&r.error==='short'?`Please write at least ${RVMIN} letters.`:'Could not send. Please check your internet and try again.';return}
    if(!test){try{SRV&&delete SRV[(itemOfSeries(sid)||{}).id];XD=null}catch(e){}}
    B.innerHTML=`<div class="ty"><div class="ic">${RVI.heart}</div><h2>Thank you!</h2><p class="s">${test?'Your feedback has reached our team. It helps us make every test better.':r.status==='pending'?'Your review will show after a quick check.':'Your review is live on the series page.'}</p></div>`;
    setTimeout(rvClose,1800);if(scrOpen()&&top()&&top().key==='sp')setTimeout(()=>{loadExtras();redraw()},400)};
  const nudge=()=>{nudged=true;B.innerHTML=`<div class="ty"><div class="ic">${RVI.heart}</div><h2 id="rvT">Just 20 seconds?</h2><p class="s">${test?'Two lines from you tell us what to improve in the next test.':'Two lines from you help hundreds of students pick the right test series, and tell us what to improve next.'}</p></div>
    <button class="go">Write my review</button><button class="ln">Not now</button>`;B.querySelector('.go').addEventListener('click',form);B.querySelector('.ln').addEventListener('click',rvClose)};
  R.querySelector('.x').addEventListener('click',()=>{const ta=B.querySelector('textarea');if(!manual&&!nudged&&!(ta&&ta.value.trim().length>=RVMIN))nudge();else rvClose()});
  R.querySelector('.bg').addEventListener('click',()=>{if(manual)rvClose()});
  form();requestAnimationFrame(()=>requestAnimationFrame(()=>W.classList.add('on')))}
/* after a test is submitted (result shown, or "result after …"): ask once the screen has settled */
(function(){if(typeof sendPending!=='function')return;let just=null;
  const _sp=sendPending;sendPending=function(it){try{const L=(typeof CAT!=='undefined'&&CAT)||null,t=L&&(L.tests||[]).find(x=>x.id===(it&&it.tid)),s=t&&(L.series||[]).find(x=>x.id===t.series_id);
    just=t?{sid:s&&s.unlocked?s.id:null,title:s&&s.title,test:{id:t.id,title:t.title},at:Date.now()}:null}catch(e){just=null}return _sp.apply(this,arguments)};
  const after=()=>{if(window.XG&&XG.noRev){XG.noRev=false;just=null;return}if(!just||Date.now()-just.at>120000)return;   /* no review prompt right after an auto-submit (xguard.js) */const j=just;just=null;setTimeout(()=>rvAsk(j.sid,j.title,false,j.test),1400)};
  ['showHeld','showResult'].forEach(n=>{const f=window[n];if(typeof f!=='function')return;window[n]=function(){const r=f.apply(this,arguments);try{after()}catch(e){}return r}})})();
})();

/* ================= THE EXAM SCREEN in the new design =================
   Runs outside the v3 bubble on purpose: the exam engine stays the classic one (cbt_start, timer, answers saved on
   the phone every change and online every few seconds, offline resume, leave warnings, Hindi / English, submit and
   the pending queue). Only the screen is drawn here, with the same actions (sel, clr, go, goSec, saveNext,
   markNext, pal, submitAsk). With the classic design on, nothing here runs. */
(function(){'use strict';
if(typeof draw!=='function'||typeof T==='undefined')return;
const on=()=>document.body.classList.contains('v3on');
const XV=['bg','surface','surface2','line','tx','mut','faint','ink','onInk','acc','acc1','acc2','onAcc','accSoft','ok','err','warn','hero1','hero2','heroTx','heroMut','glow'];
function xSync(){const h=document.getElementById('v3host');if(!h)return;const cs=getComputedStyle(h),b=document.body.style;XV.forEach(v=>{const x=cs.getPropertyValue('--'+v).trim();if(x)b.setProperty('--x-'+v,x)});
  b.setProperty('--x-dark',(h.dataset.mode&&h.dataset.mode!=='light')?'1':'0');document.body.classList.toggle('x3dark',!!h.dataset.mode&&h.dataset.mode!=='light')}
const xs=i=>{const has=P.ans[i]!=null,mk=P.mark[i];return mk?(has?'mans':'mark'):has?'ans':P.vis[i]?'na':'nv'};
const LBL={nv:'Not visited',na:'Not answered',ans:'Answered',mark:'Marked',mans:'Answered & marked'};
function xCounts(idx){const c={nv:0,na:0,ans:0,mark:0,mans:0};idx.forEach(i=>c[xs(i)]++);return c}
function xPal(){const lock=!!T.lock_back,cur=SEC.of(P.cur),idx=SEC.has?T.questions.map((_,i)=>i).filter(i=>SEC.of(i)===cur):T.questions.map((_,i)=>i),c=xCounts(idx);
  return `${SEC.has?`<p class="x3ps">${esc(SEC.label(cur))}</p>`:''}<div class="x3pal">${idx.map(i=>`<button class="${xs(i)}${i===P.cur?' cur':''}" ${lock?'disabled':''} data-click="go(${i})" aria-label="Question ${i+1}, ${LBL[xs(i)]}">${i+1}</button>`).join('')}</div>
  <div class="x3leg">${['ans','na','nv','mark','mans'].map(k=>`<span><i class="${k}">${c[k]}</i>${LBL[k]}</span>`).join('')}</div>`}
const _draw=draw;
draw=function(){if(!on()||!T||!P)return _draw.apply(this,arguments);
  document.body.classList.remove('x3ins');xSync();const n=T.questions.length,q=T.questions[P.cur],a=P.ans[P.cur],lock=!!T.lock_back,all=xCounts(T.questions.map((_,i)=>i)),done=all.ans+all.mans;
  P.vis[P.cur]=1;const hi=T.lang==='hi';
  const opt=(o,i)=>(o||(q.oimg&&q.oimg[i]))?`<button class="x3op ${pracCls(q,a,i)}" ${T.practice&&a!=null?'':`data-click="sel(${i})"`} aria-pressed="${a===i}"><span class="k">${L[i]}</span><span class="t">${esc(o)}${imgTag(q.oimg&&q.oimg[i],'oi')}</span></button>`:'';
  document.getElementById('app').innerHTML=`<div class="x3">
   <header class="x3h cbtbar"><div class="x3t"><b class="tb-title">${esc(T.title)}${hi?' <span class="lgb">हिंदी</span>':''}</b><small>${esc((AUTH&&AUTH.name)||'')}</small></div>
    <div class="timer x3tm" id="tm">${ic('clock',16)}<span>--:--</span></div><button class="x3sub" data-click="submitAsk()">Submit</button></header>
   <div class="x3bar" aria-hidden="true"><i style="width:${(done/n*100).toFixed(1)}%"></i></div>
   ${SEC.has?`<nav class="x3sec">${SEC.names.map(s=>`<button class="${s===SEC.of(P.cur)?'on':''}" ${lock?'disabled':''} data-click="goSec(${esc(JSON.stringify(s))})">${esc(SEC.label(s))}</button>`).join('')}</nav>`:''}
   <div class="x3m"><section class="qcard x3q"${hi?' lang="hi"':''}>
     <div class="x3qm"><span class="x3qn">Question ${P.cur+1}<small> of ${n}</small></span><span class="x3mk"><i class="g">+${T.correct}</i><i class="b">−${T.wrong}</i></span>${P.mark[P.cur]?'<span class="x3chip">Marked</span>':''}<span style="flex:1"></span>${bmBtn(P.tid,P.cur)}${rpBtn(P.tid,P.cur)}</div>
     <div class="x3qt">${esc(q.q)}</div>${imgTag(q.img)}
     <div class="x3os">${q.options.map(opt).join('')}</div>${pracFb(q,a)}
     ${a!=null&&!T.practice?'<button class="x3clr" data-click="clr()">Clear response</button>':''}</section>
    <aside class="x3side"><div class="x3who"><span>${esc(((AUTH&&AUTH.name)||'?').trim()[0].toUpperCase())}</span><div><b>${esc((AUTH&&AUTH.name)||'')}</b><small>Candidate</small></div></div>${xPal()}<button class="x3sub blk" data-click="submitAsk()">Submit test</button></aside></div>
   <footer class="x3f">${lock?'':`<button class="x3nav" ${P.cur===0?'disabled':''} data-click="go(${P.cur-1})" aria-label="Previous question">${ic('back',20)}</button>`}
    <button class="x3pb" data-click="pal(true)" aria-label="Question palette">${ic('grid',18)}<span>${done}/${n}</span></button>
    <button class="x3mn" data-click="markNext()">${ic('flag',16)}<span>Mark &amp; Next</span></button>
    <button class="x3sn" data-click="saveNext()"><span>${P.cur===n-1?'Save':'Save &amp; Next'}</span>${ic('right',18)}</button></footer>
   <div class="sheet x3sh ${typeof palOpen!=='undefined'&&palOpen?'open':''}" data-click="self;pal(false)"><div class="in"><div class="grab"></div><div class="x3shh"><b>Question palette</b><button data-click="pal(false)" aria-label="Close">${ic('x',18)}</button></div>${xPal()}<button class="x3sub blk" data-click="submitAsk()">Submit test</button></div></div></div>`;
  tick()};
/* the instructions page and the exam pop-ups take the new look too (CSS below); keep the colours in step */
if(typeof instr==='function'){const _in=instr;instr=function(){const r=_in.apply(this,arguments);if(on()){xSync();document.body.classList.add('x3ins');
    const b=document.querySelector('#app .ins .im-top > button.btn.ghost,#app .ins > button.btn.ghost');if(b&&window.v3BackNew){b.removeAttribute('data-click');b.addEventListener('click',e=>{e.preventDefault();window.v3BackNew()})}}return r}}
addEventListener('hashchange',()=>{if(!document.querySelector('#app .ins'))document.body.classList.remove('x3ins')});
/* a test you made with the test generator: the same classic engine (cbt_gen_start / save / submit), drawn like the exam above */
if(typeof gDraw==='function'&&typeof gSt==='function'){const _gd=gDraw;
  const gPal3=()=>{const c={nv:0,na:0,ans:0,mark:0,mans:0};GT.q.forEach((_,i)=>c[gSt(i)]++);
    return `<div class="x3pal">${GT.q.map((_,i)=>`<button class="${gSt(i)}${i===GP.cur?' cur':''}" data-click="gGo(${i})" aria-label="Question ${i+1}, ${LBL[gSt(i)]}">${i+1}</button>`).join('')}</div>
    <div class="x3leg">${['ans','na','nv','mark','mans'].map(k=>`<span><i class="${k}">${c[k]}</i>${LBL[k]}</span>`).join('')}</div>`};
  gDraw=function(){if(!on()||!GT)return _gd.apply(this,arguments);
    document.body.classList.remove('x3ins');xSync();const n=GT.q.length,q=GT.q[GP.cur],a=GP.ans[q.id],L=['A','B','C','D'];GP.vis[q.id]=1;
    const done=GT.q.filter(x=>GP.ans[x.id]!=null).length;
    document.getElementById('app').innerHTML=`<div class="x3">
     <header class="x3h cbtbar"><div class="x3t"><b class="tb-title">${esc(GT.title)}</b><small>${esc(qbSub(q.s))}${q.c?' · '+esc(qbChap(q.s,q.c)):''}</small></div>
      <div class="timer x3tm" id="tm">${ic('clock',16)}<span>--:--</span></div><button class="x3sub" data-click="gAsk()">Submit</button></header>
     <div class="x3bar" aria-hidden="true"><i style="width:${(done/n*100).toFixed(1)}%"></i></div>
     <div class="x3m"><section class="qcard x3q">
       <div class="x3qm"><span class="x3qn">Question ${GP.cur+1}<small> of ${n}</small></span><span class="x3mk"><i class="g">+${GT.plus}</i>${GT.minus?`<i class="b">−${GT.minus}</i>`:''}</span>${GP.mark[q.id]?'<span class="x3chip">Marked</span>':''}<span style="flex:1"></span><span class="x3chip">${esc(qbLbl(QB_LV,q.l))}</span></div>
       <div class="x3qt">${esc(q.q)}</div>${imgTag(q.img)}
       <div class="x3os">${(q.options||[]).map((o,i)=>`<button class="x3op${a===i?' sel':''}" data-click="gSel(${i})" aria-pressed="${a===i}"><span class="k">${L[i]}</span><span class="t">${esc(o)}${imgTag(q.oimg&&q.oimg[i],'oi')}</span></button>`).join('')}</div>
       ${a!=null?'<button class="x3clr" data-click="gClr()">Clear response</button>':''}</section>
      <aside class="x3side"><div class="x3who"><span>${esc(((AUTH&&AUTH.name)||'?').trim()[0].toUpperCase())}</span><div><b>${esc((AUTH&&AUTH.name)||'')}</b><small>Candidate</small></div></div>${gPal3()}<button class="x3sub blk" data-click="gAsk()">Submit test</button></aside></div>
     <footer class="x3f"><button class="x3nav" ${GP.cur===0?'disabled':''} data-click="gGo(${GP.cur-1})" aria-label="Previous question">${ic('back',20)}</button>
      <button class="x3pb" data-click="gPalT(true)" aria-label="Question palette">${ic('grid',18)}<span>${done}/${n}</span></button>
      <button class="x3mn" data-click="gMarkNext()">${ic('flag',16)}<span>Mark &amp; Next</span></button>
      <button class="x3sn" data-click="gSaveNext()"><span>${GP.cur===n-1?'Save':'Save &amp; Next'}</span>${ic('right',18)}</button></footer>
     <div class="sheet x3sh ${typeof palOpen!=='undefined'&&palOpen?'open':''}" data-click="self;gPalT(false)"><div class="in"><div class="grab"></div><div class="x3shh"><b>Question palette</b><button data-click="gPalT(false)" aria-label="Close">${ic('x',18)}</button></div>${gPal3()}<button class="x3sub blk" data-click="gAsk()">Submit test</button></div></div></div>`;
    gTick(true)}}
const css=document.createElement('style');css.id='x3css';css.textContent=`
body.v3on.intest{background:var(--x-bg)!important;font-family:Geist,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
body.v3on.intest #app{max-width:none;padding:0}
.x3{min-height:100vh;background:var(--x-bg);color:var(--x-tx);padding-bottom:calc(96px + env(safe-area-inset-bottom,0px))}
.x3 button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;-webkit-tap-highlight-color:transparent}
.x3h{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:10px;padding:10px 14px;padding-top:calc(10px + env(safe-area-inset-top,0px));background:color-mix(in srgb,var(--x-bg) 88%,transparent);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border-bottom:1px solid var(--x-line);box-shadow:none;margin:0;border-radius:0}
.x3t{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.x3t b{font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.x3t small{font-size:12px;color:var(--x-mut)}
.x3tm{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 12px;border-radius:12px;background:var(--x-surface2);font-weight:600;font-variant-numeric:tabular-nums;font-size:15px;color:var(--x-tx);border:0}
.x3tm.low{background:color-mix(in srgb,var(--x-err) 14%,transparent);color:var(--x-err);animation:x3p 1s ease-in-out infinite}
@keyframes x3p{50%{opacity:.6}}
.x3sub{height:38px;padding:0 14px;border-radius:12px;background:var(--x-ink)!important;color:var(--x-onInk)!important;font-weight:600;font-size:14px}
.x3sub.blk{width:100%;height:48px;margin-top:16px;border-radius:14px;font-size:15px}
.x3bar{height:3px;background:var(--x-surface2)}.x3bar i{display:block;height:100%;background:var(--x-acc1);transition:width .4s ease}
.x3sec{display:flex;gap:8px;overflow-x:auto;padding:12px 14px 0;scrollbar-width:none}.x3sec::-webkit-scrollbar{display:none}
.x3sec button{flex:none;height:36px;padding:0 14px;border-radius:99px;border:1.5px solid var(--x-line)!important;font-size:13.5px;font-weight:500;background:var(--x-surface)!important}
.x3sec button.on{background:var(--x-ink)!important;color:var(--x-onInk)!important;border-color:transparent!important}
.x3m{max-width:1080px;margin:0 auto;padding:14px;display:grid;grid-template-columns:1fr;gap:14px}
@media(min-width:900px){.x3m{grid-template-columns:1fr 320px;align-items:start}}
.x3q{background:var(--x-surface)!important;border:1px solid var(--x-line)!important;border-radius:22px!important;padding:18px!important;box-shadow:0 12px 30px -22px rgba(0,0,0,.35)!important;margin:0!important}
.x3qm{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.x3qn{font-size:15px;font-weight:600}.x3qn small{font-weight:400;color:var(--x-mut)}
.x3mk{display:inline-flex;gap:4px}.x3mk i{font-style:normal;font-size:12px;font-weight:600;padding:3px 8px;border-radius:8px}
.x3mk .g{background:color-mix(in srgb,var(--x-ok) 13%,transparent);color:var(--x-ok)}.x3mk .b{background:color-mix(in srgb,var(--x-err) 12%,transparent);color:var(--x-err)}
.x3chip{font-size:12px;font-weight:600;padding:3px 9px;border-radius:8px;background:var(--x-accSoft);color:var(--x-acc)}
.x3qt{font-size:16.5px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}
.x3q img.qi{max-width:100%;height:auto;border-radius:12px;margin-top:12px;background:#fff}
.x3os{display:flex;flex-direction:column;gap:10px;margin-top:18px}
.x3op{display:flex;align-items:flex-start;gap:12px;width:100%;padding:14px!important;border-radius:16px!important;border:1.5px solid var(--x-line)!important;background:var(--x-surface)!important;text-align:left;font-size:15.5px;line-height:1.5;transition:border-color .2s,background .2s,transform .2s}
.x3op:active{transform:scale(.99)}
.x3op .k{flex:none;width:30px;height:30px;border-radius:10px;display:grid;place-items:center;font-weight:600;font-size:14px;background:var(--x-surface2)}
.x3op .t{flex:1;min-width:0;overflow-wrap:anywhere}
.x3op.sel{border-color:var(--x-ink)!important;background:color-mix(in srgb,var(--x-ink) 6%,var(--x-surface))!important}
.x3op.sel .k{background:var(--x-ink);color:var(--x-onInk)}
.x3op.ok{border-color:var(--x-ok)!important;background:color-mix(in srgb,var(--x-ok) 10%,var(--x-surface))!important}.x3op.ok .k{background:var(--x-ok);color:#fff}
.x3op.bad{border-color:var(--x-err)!important;background:color-mix(in srgb,var(--x-err) 9%,var(--x-surface))!important}.x3op.bad .k{background:var(--x-err);color:#fff}
.x3q .pfb{margin-top:14px;padding:14px;border-radius:14px;background:var(--x-surface2);font-size:14.5px;line-height:1.55}
.x3clr{margin-top:12px;height:38px;padding:0 14px;border-radius:12px;background:var(--x-surface2)!important;font-size:13.5px;font-weight:500}
.x3side{display:none;background:var(--x-surface);border:1px solid var(--x-line);border-radius:22px;padding:16px;position:sticky;top:80px}
@media(min-width:900px){.x3side{display:block}}
.x3who{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.x3who>span{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-weight:600;background:var(--x-surface2)}
.x3who b{display:block;font-size:14.5px}.x3who small{font-size:12px;color:var(--x-mut)}
.x3ps{font-size:13px;font-weight:600;margin:0 0 10px}
.x3pal{display:grid;grid-template-columns:repeat(auto-fill,minmax(42px,1fr));gap:8px}
.x3pal button{height:42px;border-radius:12px!important;font-size:14px;font-weight:600;border:1.5px solid transparent!important;transition:transform .2s}
.x3pal button:active{transform:scale(.92)}
.x3pal .nv{background:var(--x-surface2)!important;color:var(--x-mut)!important}
.x3pal .na{background:color-mix(in srgb,var(--x-err) 12%,var(--x-surface))!important;color:var(--x-err)!important}
.x3pal .ans{background:var(--x-ok)!important;color:#fff!important}
.x3pal .mark{background:#8a6fd1!important;color:#fff!important}
.x3pal .mans{background:#8a6fd1!important;color:#fff!important;box-shadow:inset 0 -4px 0 var(--x-ok)}
.x3pal .cur{border-color:var(--x-ink)!important;box-shadow:0 0 0 2px var(--x-surface),0 0 0 4px var(--x-ink)}
.x3leg{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px;font-size:12.5px;color:var(--x-mut)}
.x3leg span{display:flex;align-items:center;gap:7px}.x3leg span:last-child{grid-column:1/-1}
.x3leg i{font-style:normal;min-width:24px;height:24px;padding:0 5px;border-radius:7px;display:grid;place-items:center;font-size:12px;font-weight:600}
.x3leg .nv{background:var(--x-surface2)}.x3leg .na{background:color-mix(in srgb,var(--x-err) 12%,var(--x-surface));color:var(--x-err)}.x3leg .ans{background:var(--x-ok);color:#fff}.x3leg .mark,.x3leg .mans{background:#8a6fd1;color:#fff}
.x3f{position:fixed;left:0;right:0;bottom:0;z-index:25;display:flex;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));background:color-mix(in srgb,var(--x-surface) 92%,transparent);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border-top:1px solid var(--x-line)}
.x3f button{height:50px;border-radius:15px;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-weight:600;font-size:14.5px}
.x3nav{flex:none;width:50px;background:var(--x-surface2)!important}.x3nav:disabled{opacity:.4}
.x3pb{flex:none;padding:0 12px;background:var(--x-surface2)!important;font-size:13.5px!important}
.x3mn span,.x3sn span{white-space:nowrap}
@media(max-width:430px){.x3mn svg{display:none}.x3mn{font-size:13.5px!important}}
body.x3ins .hdr,body.x3ins #bnav{display:none!important}
body.x3ins #v3host{display:none!important}
body.v3on.x3ins{padding-top:env(safe-area-inset-top,0px)}
.x3mn{flex:1;background:color-mix(in srgb,#8a6fd1 14%,var(--x-surface))!important;color:#7a5fc4!important}
.x3sn{flex:1.4;background:var(--x-ink)!important;color:var(--x-onInk)!important}
body.x3dark .x3mn{color:#c3b2f2!important}
.x3sh{position:fixed;inset:0;z-index:40;background:rgba(10,10,12,.45);opacity:0;pointer-events:none;transition:opacity .3s}
.x3sh.open{opacity:1;pointer-events:auto}
.x3sh .in{position:absolute;left:0;right:0;bottom:0;max-height:82vh;overflow:auto;background:var(--x-surface);color:var(--x-tx);border-radius:26px 26px 0 0;padding:10px 18px calc(18px + env(safe-area-inset-bottom,0px));transform:translateY(100%);transition:transform .45s cubic-bezier(.2,.9,.25,1)}
.x3sh.open .in{transform:none}
.x3sh .grab{width:40px;height:4px;border-radius:4px;background:var(--x-line);margin:0 auto 12px}
.x3shh{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}.x3shh b{font-size:17px}
.x3shh button{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:var(--x-surface2)!important}
.x3 .iconbtn{width:36px;height:36px;border-radius:11px;background:var(--x-surface2);border:0;color:var(--x-tx)}
.x3 .iconbtn.on{color:var(--x-acc);background:var(--x-accSoft)}
body.v3on.intest #layer .modal .box,body.v3on.v3old #layer .modal .box{border-radius:24px;background:var(--x-surface);color:var(--x-tx);font-family:Geist,system-ui,sans-serif}
body.v3on.intest #layer .modal .btn,body.v3on.v3old #layer .modal .btn{border-radius:14px;min-height:46px;font-weight:600}
body.v3on.v3old #app .ins.im{font-family:Geist,system-ui,sans-serif}
body.v3on.v3old #app .ins.im .im-hero{background:radial-gradient(120% 90% at 100% 0%,var(--x-glow),transparent 60%),linear-gradient(155deg,var(--x-hero1),var(--x-hero2));color:var(--x-heroTx);border-radius:24px;box-shadow:0 24px 50px -28px rgba(0,0,0,.5)}
body.v3on.v3old #app .ins.im .im-hero h1{color:var(--x-heroTx)}
body.v3on.v3old #app .ins.im #sb{background:var(--x-ink);color:var(--x-onInk);border-radius:16px;min-height:52px;font-weight:600}
body.v3on.v3old #app .ins.im #sb:disabled{opacity:.4}
`;document.head.appendChild(css);
})();
