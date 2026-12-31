
const $=s=>document.querySelector(s);
const LS={get(k,d){try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}},set(k,v){let t;try{t=JSON.stringify(v)}catch(e){return false}
    try{localStorage.setItem(k,t);return true}catch(e){
      // storage full: drop only what can be downloaded again (series covers, store list, PYQ summaries), then try once more
      try{const ks=[];for(let i=0;i<localStorage.length;i++){const n=localStorage.key(i);if(n&&/^(cbt_cov_|cbt_shop$|cbt_pq_sum_)/.test(n))ks.push(n)}ks.forEach(n=>localStorage.removeItem(n));localStorage.setItem(k,t);return true}catch(e2){return false}}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=sec=>{sec=Math.max(0,Math.round(sec));const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;return (h?h+':':'')+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')};
const uuid=()=>(crypto.randomUUID?crypto.randomUUID():'id-'+Date.now()+'-'+Math.random().toString(16).slice(2));
const IC={
 search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
 palette:'<circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1.2"/><circle cx="12" cy="7.5" r="1.2"/><circle cx="16" cy="10" r="1.2"/><path d="M12 21a2.5 2.5 0 01-.5-4.9c1-.2 1.5-.8 1.5-1.6 0-.9.7-1.5 1.6-1.5H18"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
 moon:'<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 file:'<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
 right:'<path d="M9 6l6 6-6 6"/>',left:'<path d="M15 6l-6 6 6 6"/>',
 trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0z"/><path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3"/>',
 play:'<path d="M7 4l13 8-13 8z"/>',check:'<path d="M5 12l5 5L20 7"/>',
 lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 back:'<path d="M19 12H5M12 19l-7-7 7-7"/>',
 folder:'<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
 logout:'<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
 book:'<path d="M4 19.5A2.5 2.5 0 016.5 17H20V3H6.5A2.5 2.5 0 004 5.5z"/><path d="M4 19.5V21h16"/>',
 crown:'<path d="M3 7l4 4 5-7 5 7 4-4-2 12H5z"/>',
 msg:'<path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>',
 wifi:'<path d="M1 1l22 22M16.7 11.1A10.9 10.9 0 0119 12.6M5 12.6a10.9 10.9 0 015.2-2.5M8.5 16.1a6 6 0 016.9 0M12 20h.01"/>',
 eye:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
 star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
 download:'<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
 home:'<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
 x:'<path d="M6 6l12 12M18 6L6 18"/>',
 key:'<circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L21 2M16 7l3 3M14 9l2 2"/>'
};
const ic=(n,s)=>`<svg class="i" viewBox="0 0 24 24"${s?` style="width:${s}px;height:${s}px"`:''}>${IC[n]}</svg>`;
const L='ABCD';
const CFG=window.CBT_CONFIG||{};
const API=String(CFG.SUPABASE_URL||'').replace(/\/$/,'');
const cloud=!!(API&&CFG.SUPABASE_KEY);

/* ---------- device id ---------- */
// The id must stay the same on one phone, or every lost storage counts as a "new device" and the
// 2-device limit fills up. If storage was wiped (iPhone clears site data after 7 idle days, in-app
// browsers and the home-screen app keep separate storage), rebuild the SAME id from stable phone traits.
function devFp(){
  const n=navigator,s=screen||{},ua=String(n.userAgent||'');
  const os=/iphone/i.test(ua)?'iphone':/ipad/i.test(ua)||(n.platform==='MacIntel'&&n.maxTouchPoints>1)?'ipad':/android/i.test(ua)?'android':/windows/i.test(ua)?'windows':/mac/i.test(ua)?'mac':/linux/i.test(ua)?'linux':'other';
  const model=(ua.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build[^;)]*)?[;)]/i)||[])[1]||'';
  let tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){}
  const w=Math.min(s.width||0,s.height||0),h=Math.max(s.width||0,s.height||0);
  const key=[os,model.trim().toLowerCase(),w,h,Math.round((window.devicePixelRatio||1)*100),n.hardwareConcurrency||0,n.deviceMemory||0,n.maxTouchPoints||0,tz].join('|');
  // FNV-1a, two different seeds → 20 hex characters (same format as the old random ids)
  const f=seed=>{let x=seed>>>0;for(let i=0;i<key.length;i++){x^=key.charCodeAt(i);x=Math.imul(x,16777619)>>>0}return x.toString(16).padStart(8,'0')};
  return ('f'+f(2166136261)+f(0x9e3779b9)+f(0x85ebca6b)).slice(0,20);
}
function devId(){
  let d=LS.get('cbt_dev',null);
  if(!d||String(d).length<8){d=devFp();LS.set('cbt_dev',d)}
  return d;
}
// ask the browser not to clear our data (helps keep the login on Android / installed app)
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persisted().then(p=>{if(!p)navigator.storage.persist()})}catch(e){}
const DEV=devId();

/* ---------- state ---------- */
let AUTH=LS.get('cbt_auth',null);      // {mobile, code, name}
let SOFF=0, BM=new Set(), SEC=null, FILEURL={}, opTimer=null;
let CAT=null, T=null, P=null, timer=null, INTEST=false, palOpen=false, warned=false, RV=null, retryT=null, RET='#/', LOGINERR='';

/* ---------- api ---------- */
// When many students use the site at the same moment the server can answer "busy" (429 / 502 / 503 / 504) or drop a
// connection. Requests that are safe to send twice are then tried again after a short random wait, so the phones
// do not all come back at the same second.
const RPC_RETRY=new Set(['cbt_catalog','cbt_start','cbt_save','cbt_leaderboard','cbt_overall','cbt_insights','cbt_test_chapters','cbt_review','cbt_mistakes',
  'cbt_bookmarks','cbt_notice','cbt_banners','cbt_suspension','cbt_my_flags','cbt_pyq_summary','cbt_pyq_chapter','cbt_alert_list','cbt_cover','cbt_file_part','cbt_lite','cbt_pic']);
// answers with pictures (a test, a review, a cover ...): the pictures come from Cloudflare, see heavy() in media.js
async function rpc(fn,args,noAuth){
  const a=noAuth?args:Object.assign({p_mobile:AUTH.mobile,p_code:AUTH.code,p_device:DEV},args||{});
  const r=await(window.cbtLite&&cbtLite.heavyOn(fn)?cbtLite.heavy(rpcRaw,fn,a):rpcRaw(fn,a));
  // the number changed while this call was on its way (cbt_moved): a late "invalid" for the old number must not sign the phone out
  if(!noAuth&&r&&r.ok===false&&r.error==='invalid'&&AUTH&&AUTH.mobile!==a.p_mobile&&(!args||!args.p_mobile))return rpc(fn,args);
  return r;
}
async function rpcRaw(fn,args){
  const body=JSON.stringify(args);
  for(let n=0;;n++){
    const ac=new AbortController(),tmo=setTimeout(()=>ac.abort(),25000);let r;
    try{
      const x=await fetch(API+'/rest/v1/rpc/'+fn,{signal:ac.signal,method:'POST',headers:{apikey:CFG.SUPABASE_KEY,Authorization:'Bearer '+CFG.SUPABASE_KEY,'Content-Type':'application/json'},body});
      r=x.ok?await x.json():x.status===429?(await x.json().catch(()=>null))||{ok:false,error:'server',status:429}:{ok:false,error:'server',status:x.status};
    }catch(e){r={ok:false,error:'network',timeout:ac.signal.aborted}}finally{clearTimeout(tmo)}
    const busy=r&&r.ok===false&&((r.error==='server'&&[429,502,503,504].includes(r.status))||(r.error==='network'&&!r.timeout&&navigator.onLine!==false));
    if(!busy||n>=2||!RPC_RETRY.has(fn))return r;
    await new Promise(k=>setTimeout(k,(1500<<n)*(0.5+Math.random())));
  }
}
// The phone keeps a sign-in token (supabase_v42), not the access code. A code kept by an older version is swapped once.
const isTok=c=>/^st1\./.test(c||'');
async function upgradeAuth(){
  if(!AUTH||isTok(AUTH.code))return;
  const r=await rpc('cbt_login',{p_mobile:AUTH.mobile,p_code:AUTH.code,p_device:DEV},true);
  if(r&&r.ok&&isTok(r.token)&&AUTH){AUTH.code=r.token;LS.set('cbt_auth',AUTH)}
}
const AUTHERR=['invalid','blocked','pending','device_limit','device'];
function errText(r){
  switch(r&&r.error){
    case 'invalid':return 'Mobile number or access code is incorrect. Just asked to join? Your access code comes after the admin approves your request.';
    case 'pending':return 'Your request is waiting for approval. You will receive your access code once the admin approves it.';
    case 'blocked':return 'Your access has been blocked. Please contact the admin.';
    case 'locked':return `Too many wrong attempts. Please try again in ${r.wait||15} minutes.`;
    case 'device_limit':return 'This code is already in use on 2 devices. Sign in on one of those phones, or ask us to reset your devices.';
    case 'device':return 'You were signed out because your devices were reset. Please sign in again.';
    case 'busy':return 'Too many requests in a short time. Please wait a few minutes and try again.';
    case 'network':return 'No internet connection. Please check and try again.';
    default:return 'Something went wrong. Please try again.';
  }
}
function authErr(r){
  if(r&&!r.ok&&AUTHERR.includes(r.error)){
    LOGINERR=r.error==='invalid'?'Your session is no longer valid. Please sign in again.':errText(r);
    AUTH=null;LS.del('cbt_auth');CAT=null;INTEST=false;document.body.classList.remove('intest');login();
    return true;
  }
  return false;
}

/* ---------- theme / header / helpers ---------- */
function updateTheme(){$('#thm').innerHTML=ic('palette');syncTheme()}
function themeSwap(fn){try{if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion:reduce)').matches&&document.documentElement.dataset.lite!=='1'){document.startViewTransition(fn);return}}catch(e){}fn()}
function applyMode(t){const h=document.documentElement;h.dataset.theme=t==='light'?'light':'dark';if(t==='oled')h.dataset.oled='1';else delete h.dataset.oled}
function curMode(){const D=document.documentElement.dataset;return D.theme==='light'?'light':D.oled==='1'?'oled':'dark'}
function setMode(t){LS.set('cbt_theme',t);themeSwap(()=>{applyMode(t);syncTheme();openLook(1)})}
/* design v2 (Aspiron Lux) was removed (design-v2.css deleted); everyone gets the classic look under the new design (v3.js). Each keeps its own colour choice. */
function isV2(){return document.documentElement.dataset.ds!=='classic'}
/* header logo glow: index.html defines --brand-glow (used for the glow and the shine); here the root value is set
   to the colour the student picked in Theme settings. Runs from syncTheme(), so after every colour / mode change. */
function brandGlow(){try{const h=document.documentElement,c=getComputedStyle(h).getPropertyValue('--pri').trim();if(c)h.style.setProperty('--brand-glow',c)}catch(e){}}
function setAccent(a){LS.set(isV2()?'cbt_accent_v2':'cbt_accent',a);themeSwap(()=>{document.documentElement.dataset.accent=a;syncTheme();openLook(1)})}
function updateHeader(){
  mnuUpdate();
  {const bl=document.getElementById('bell');if(bl){bl.innerHTML=ic('bell',20);bl.style.display=AUTH?'':'none'}}
  $('#lg').innerHTML=ic('target',20);
  $('#sn').textContent=CFG.SITE_NAME||'Aspiron Education';document.title=CFG.SITE_NAME||'Aspiron Education';
  pfHdr();
}
function toast(m){const t=document.createElement('div');t.className='toast';t.textContent=m;document.body.appendChild(t);setTimeout(()=>t.remove(),2800)}
function modal(h){$('#layer').innerHTML=`<div class="modal" onclick="if(event.target===this)closeModal()"><div class="box">${h}</div></div>`}
function closeModal(){$('#layer').innerHTML=''}
const NAVIT=[['dash','#/','Home','grid'],['series','#/series','Tests','file'],['mk','#/m','Mistakes','notebook'],['bm','#/b','Saved','bmark'],['results','#/r','Results','trophy'],['tr','#/t','Tracker','pulse']];
/* new design: 5 tabs. Library = Mistakes, Saved, PYQ, notes, tools. Me = results, tracker, notices, profile, theme (app21.js). Classic keeps NAVIT. */
const NAVIT2=[['dash','#/','Home','home'],['series','#/series','Tests','file'],['lib','#/lib','Library','book'],['store','store','Store','bag'],['me','#/me','Me','user']];
function navI(){return isV2()?NAVIT2:NAVIT}
function setNav(tab){
  const bn=$('#bnav');
  const N=navI(),ds=isV2()?'v2':'classic';
  if(ds==='v2'){tab={results:'me',tr:'me',mk:'lib',bm:'lib'}[tab]||tab;const hh=location.hash||'';if(/^#\/(n|t|r|me)$/.test(hh)||/^#\/h\//.test(hh))tab='me';else if(/^#\/(lib|notes|m|b)$/.test(hh)||/^#\/pyq/.test(hh))tab='lib'}
  if(!bn.children.length||bn.dataset.ds!==ds){bn.dataset.ds=ds;bn.style.setProperty('--n',N.length);bn.innerHTML=N.map(x=>`<button data-k="${x[0]}" aria-label="${x[2]}" onclick="${x[1][0]==='#'?`location.hash='${x[1]}'`:`location.href='${x[1]}'`}">${ic(x[3],22)}${ds==='v2'?`<span>${x[2]}</span>`:x[2]}</button>`).join('')}
  bn.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.k===tab));
  bn.style.setProperty('--i',Math.max(0,N.findIndex(x=>x[0]===tab)));
  document.body.classList.add('hasnav');
}
let ROUTING=0,PGDX=0;
let SOFT=0;
function setApp(h){if(!ROUTING&&!SOFT||INTEST||!AUTH)document.body.classList.remove('hasnav');clearInterval(opTimer);opTimer=null;const ap=$('#app');ap.innerHTML=h;if(SOFT){ap.classList.remove('pgf');void ap.offsetWidth;ap.classList.add('pgf')}else{window.scrollTo(0,0);pgAnim(ap)}startOp();loadCovers();countUp($('#app'));hideSplash()}
function loading(m){setApp(`<div class="loading"><div><div class="spin"></div>${esc(m||'Loading…')}</div></div>`)}
const GR=[['#1d6fe8','#12a58a'],['#0e7490','#2563eb'],['#15803d','#0ea5a4'],['#334155','#1d6fe8'],['#0f766e','#16a34a'],['#475569','#0d9488']];
function grad(id){let h=0;for(const c of String(id))h=(h*31+c.charCodeAt(0))>>>0;const g=GR[h%GR.length];return `linear-gradient(135deg,${g[0]},${g[1]})`}
const pct=(s,m)=>m?Math.max(0,Math.round(s*100/m)):0;
function ring(p,size,sw,col){
  const r=(size-sw)/2,c=2*Math.PI*r;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)"><circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="var(--surface2)" stroke-width="${sw}"/><circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${col||'var(--pri)'}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c*(1-Math.min(100,p)/100)}" style="--c:${c};animation:rg 1s cubic-bezier(.22,.8,.24,1) backwards"/></svg>`;
}
const ringCol=p=>p>=60?'var(--ok)':p>=35?'var(--warn)':'var(--bad)';
function waLink(text){
  const n=String(CFG.CONTACT_WHATSAPP||'').replace(/\D/g,'');
  return n?`https://wa.me/${n}?text=${encodeURIComponent(text)}`:'';
}

/* ---------- login / request ---------- */
function login(mode){
  INTEST=false;document.body.classList.remove('intest');clearTimeout(retryT);updateHeader();
  if(!cloud){setApp(`<div class="wrap"><div class="card empty"><b>Website is not connected yet.</b><p class="sm">The admin needs to fill in config.js.</p></div></div>`);return}
  if(mode==='request')return requestView();
  const wa=waLink('Hi, I would like to get access to '+(CFG.SITE_NAME||'the test series')+'.');
  setApp(`<div class="wrap"><div class="card login">
   <div class="logo">${ic('key',26)}</div>
   <h1 style="font-size:26px">Student login</h1>
   <p class="mut" style="margin:6px 0 0">Enter your mobile number and the access code given to you.</p>
   <label class="l">Mobile number</label><input type="tel" id="ph" inputmode="numeric" maxlength="14" autocomplete="tel" placeholder="10-digit mobile number">
   <label class="l">Access code</label><input type="text" id="cd" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="12" placeholder="e.g. A1B2-C3D4">
   <div id="er" class="sm err" style="min-height:22px;margin-top:8px">${esc(LOGINERR)}</div>
   <button class="btn block" id="lbtn" onclick="doLogin()">Sign in ${ic('right')}</button>
   <div class="divider">New student?</div>
   <button class="btn ghost block" onclick="login('request')">Request access</button>
   ${wa?`<a class="btn soft block" style="margin-top:10px;text-decoration:none" href="${wa}" target="_blank" rel="noopener">${ic('msg')} Contact on WhatsApp</a>`:''}
  </div></div>`);
  LOGINERR='';
  ['ph','cd'].forEach(id=>$('#'+id).addEventListener('keydown',e=>{if(e.key==='Enter')doLogin()}));
}
async function doLogin(){
  const m=$('#ph').value.replace(/\D/g,'').slice(-10),c=$('#cd').value.replace(/[^0-9a-zA-Z]/g,'').toUpperCase();
  if(m.length!==10){$('#er').textContent='Please enter a valid 10-digit mobile number.';return}
  if(c.length<4){$('#er').textContent='Please enter your access code.';return}
  const b=$('#lbtn');b.disabled=true;b.textContent='Checking…';$('#er').textContent='';
  const r=await rpc('cbt_login',{p_mobile:m,p_code:c,p_device:DEV},true);
  if(!r.ok){$('#er').textContent=errText(r);b.disabled=false;b.innerHTML='Sign in '+ic('right');
    if(r.error==='device_limit'&&typeof devPick==='function'&&await devPick(m,c,true))return;
    if(r.error==='device_limit'&&!$('#devhelp'))$('#er').insertAdjacentHTML('afterend',`<button id="devhelp" class="btn soft block" style="margin-bottom:10px" onclick="supportSheet('Hi, please reset the devices on my account. Mobile: ${m}')">📱 Ask for device reset</button>`);
    return}
  AUTH={mobile:m,code:isTok(r.token)?r.token:c,name:r.name};LS.set('cbt_auth',AUTH);LS.del('cbt_dping');updateHeader();CAT=null;
  await Promise.all([flushPending(),typeof au3Win==='function'?au3Win(r.name):0]);   // the sign-in screen's happy end
  location.hash='#/';route();
}
function requestView(){
  setApp(`<div class="wrap"><div class="card login" id="rq">
   <button class="btn ghost sm" onclick="login()">${ic('back')} Back</button>
   <h1 style="font-size:24px;margin-top:16px">Request access</h1>
   <p class="mut" style="margin:6px 0 0">Send your details. Once the admin approves you, you will get a personal access code.</p>
   <label class="l">Full name</label><input type="text" id="rn" autocomplete="name" placeholder="e.g. Rahul Sharma">
   <label class="l">Mobile number</label><input type="tel" id="rp" inputmode="numeric" maxlength="14" autocomplete="tel" placeholder="10-digit mobile number">
   <div id="er" class="sm err" style="min-height:22px;margin-top:8px"></div>
   <button class="btn block" id="rbtn" onclick="doRequest()">Send request</button>
  </div></div>`);
}
async function doRequest(){
  const n=$('#rn').value.trim(),m=$('#rp').value.replace(/\D/g,'').slice(-10);
  if(n.length<2){$('#er').textContent='Please enter your name.';return}
  if(m.length!==10){$('#er').textContent='Please enter a valid 10-digit mobile number.';return}
  const b=$('#rbtn');b.disabled=true;b.textContent='Sending…';
  const r=await rpc('cbt_request_access',{p_name:n,p_mobile:m},true);
  if(!r.ok){$('#er').textContent=r.error==='blocked'?'Your access has been blocked. Please contact the admin.':r.error==='busy'?'Too many pending requests right now. Please try again later.':errText(r);b.disabled=false;b.textContent='Send request';return}
  const wa=waLink(`Hi, I am ${n} (${m}). I have requested access to ${CFG.SITE_NAME||'the test series'}.`);
  // the server gives the same answer for every number (it never says whether a number already has an account)
  const msg=`<h2>Request received ✓</h2><p class="mut">If this number is new, the admin will review your request and send you an access code. If you already have an account, go back and sign in with your code; lost it? Message the admin for a new one.</p>`;
  $('#rq').innerHTML=`<div class="logo" style="background:var(--ok)">${ic('check',26)}</div>${msg}
    ${wa?`<a class="btn soft block" style="margin:8px 0;text-decoration:none" href="${wa}" target="_blank" rel="noopener">${ic('msg')} Message the admin</a>`:''}
    <button class="btn block" onclick="login()">Back to sign in</button>`;
}
function signOut(){
  modal(`<h2>Sign out?</h2><p class="mut">You can sign in again with your email, Google or access code. Tests in progress stay saved on this device.</p>
  <div class="row"><button class="btn ghost" style="flex:1" onclick="closeModal()">Cancel</button><button class="btn danger" style="flex:1" onclick="doSignOut()">Sign out</button></div>`);
}
function doSignOut(){
  // the token stops working on the server a few seconds later (the phone first turns its notifications off with it)
  // v76 (review A4): the token is ended on the server at once (right after notifications are turned off, at most
  // 2.5 s); keepalive lets the request finish even when the app is closed straight away
  if(AUTH&&isTok(AUTH.code)){const a={p_mobile:AUTH.mobile,p_code:AUTH.code,p_device:DEV};
    const out=()=>{try{fetch(API+'/rest/v1/rpc/cbt_logout',{method:'POST',keepalive:true,headers:{apikey:CFG.SUPABASE_KEY,Authorization:'Bearer '+CFG.SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify(a)}).catch(()=>{})}catch(e){}};
    Promise.race([Promise.resolve(window.__pushOff),new Promise(r=>setTimeout(r,2500))]).catch(()=>{}).then(out)}
  try{if(typeof sbOut==='function')sbOut()}catch(e){}   // an email / Google session is ended too
  try{window.cbtLite&&cbtLite.forget&&cbtLite.forget()}catch(e){}
  closeModal();MKC=null;BMC=null;PREF=0;AUTH=null;ANN=null;LS.del('cbt_auth');CAT=null;login()}

/* ---------- catalog / routing ---------- */
let CATAT=0;
async function loadCat(silent){
  const r=await rpc('cbt_catalog',{});
  if(!r.ok){
    if(authErr(r))return false;
    if(!silent)setApp(`<div class="wrap"><div class="card empty">${ic('wifi',30)}<h3 style="margin:10px 0 4px">Could not load</h3><p class="sm">${esc(errText(r))}</p><button class="btn" onclick="route()">Try again</button></div></div>`);
    return false;
  }
  CAT=r;CATAT=Date.now();SOFF=r.now-Date.now();BM=new Set((r.bookmarks||[]).map(b=>b.t+':'+b.i));if(r.name&&AUTH&&AUTH.name!==r.name){AUTH.name=r.name;LS.set('cbt_auth',AUTH);updateHeader()}
  return true;
}
// v116: coming back to the app loads the list again only when it is over 5 minutes old (was 30 s: many calls a day)
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&AUTH&&!INTEST&&CAT&&Date.now()-CATAT>300000)route()});
const navTab=h=>/^#\/(s|f)\//.test(h)||h==='#/series'?'series':isV2()&&(/^#\/(r|me|t|n)$/.test(h)||/^#\/h\//.test(h))?'me':isV2()&&/^#\/(lib|notes|m|b|pyq)(\/|$)/.test(h)?'lib':/^#\/h\//.test(h)||h==='#/r'?'results':h==='#/m'?'mk':h==='#/b'?'bm':h==='#/t'?'tr':'dash';
const NAVRK=h=>{const t=navI().findIndex(x=>x[0]===navTab(h));return /^#\/(s|f|h)\//.test(h)||h==='#/n'?t+0.5:t};
let LASTRK=null;
function pgAnim(ap){
  if(!PGDX){ap.classList.remove('pg');return}
  const d=PGDX;PGDX=0;ap.style.setProperty('--dx',(d>0?18:-18)+'px');
  ap.classList.remove('pg');void ap.offsetWidth;ap.classList.add('pg');
  clearTimeout(ap._pt);ap._pt=setTimeout(()=>ap.classList.remove('pg'),360);
}
const RMOT=()=>matchMedia('(prefers-reduced-motion:reduce)').matches||document.documentElement.dataset.lite==='1';
async function route(){
  if(INTEST||!AUTH)return;
  const h0=location.hash||'#/',rk=NAVRK(h0);let dir=0;
  if(LASTRK!==null&&rk!==LASTRK)dir=rk>LASTRK?1:-1;
  LASTRK=rk;
  ROUTING++;
  try{
    setNav(navTab(h0));
    if(CAT&&Date.now()-CATAT>30000){await loadCat(true);if(!AUTH||INTEST)return}
    let p=null;
    if(dir&&CAT&&document.startViewTransition&&!RMOT()){
      const H=document.documentElement;H.dataset.vt=dir>0?'f':'b';
      try{
        const vt=document.startViewTransition(()=>{p=route0();return Promise.race([p,new Promise(r=>setTimeout(r,40))])});
        vt.finished.then(()=>{delete H.dataset.vt},()=>{delete H.dataset.vt});
        await vt.updateCallbackDone.catch(()=>{});
      }catch(e){delete H.dataset.vt}
    }
    if(!p){if(dir)PGDX=dir;p=route0()}
    await p;
  }finally{ROUTING--}
}
async function route0(){
  annLoad();
  if(!CAT){skelPage();if(!(await loadCat()))return}
  else if(Date.now()-CATAT>30000){await loadCat(true);if(!AUTH||INTEST)return}
  const h=location.hash||'#/';let m;
  if((m=h.match(/^#\/s\/(.+)$/)))return viewSeries(m[1]);
  if((m=h.match(/^#\/f\/(.+)$/)))return viewFolder(m[1]);
  if(h==='#/r')return viewHome('results');
  if(h==='#/b')return viewBookmarks();
  if(h==='#/m')return viewMistakes();
  if(h==='#/t')return viewTracker();
  if(h==='#/n')return viewNotices();
  if((m=h.match(/^#\/h\/(.+)$/)))return viewHistory(decodeURIComponent(m[1]));
  if(h==='#/series')return viewHome('series');
  return viewHome('dash');
}
window.addEventListener('hashchange',()=>{if(!INTEST)route()});


/* ---------- time helpers / schedule ---------- */
const srvNow=()=>Date.now()+SOFF;
const fmtWhen=ms=>new Date(ms).toLocaleString('en-IN',{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true});
const fmtCd=sec=>{sec=Math.max(0,Math.floor(sec));const d=Math.floor(sec/86400),h=Math.floor(sec%86400/3600),m=Math.floor(sec%3600/60),s=sec%60;
  if(d)return d+'d '+h+'h '+m+'m';
  return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')};
const isWait=t=>t.opens_at&&t.opens_at>srvNow();
// live window over and result not out yet: no new start (an attempt already running can still finish)
const isClosed=t=>!!(t.closes_at&&t.result_at&&srvNow()>t.closes_at&&srvNow()<t.result_at&&!t.in_progress);   // v68: no result time = opens again at "Live ends" (re-attempt)
// my submitted attempt of this test whose result / answer key is not shown yet (from the catalog's pending list)
const pendOf=id=>((typeof CAT!=='undefined'&&CAT&&CAT.pending)||[]).find(x=>x.test_id===id);
let opFired=false;
function startOp(){
  opFired=false;
  if(!document.querySelector('[data-op]'))return;
  const f=()=>{
    let fire=false;
    document.querySelectorAll('[data-op]').forEach(e=>{const left=(+e.dataset.op-srvNow())/1000;if(left<=0)fire=true;else e.textContent=fmtCd(left)});
    if(fire&&!opFired&&!INTEST){opFired=true;clearInterval(opTimer);CAT=null;route()}
  };
  f();opTimer=setInterval(f,1000);
}

/* ---------- covers ---------- */
const COVQ={};
async function loadCovers(){
  document.querySelectorAll('[data-cov]').forEach(async el=>{
    const id=el.dataset.cov,v=+el.dataset.v;if(!id||!v)return;
    let d=null;
    try{const c=JSON.parse(localStorage.getItem('cbt_cov_'+id)||'null');if(c&&c.v===v)d=c.d}catch(e){}
    if(!d){
      if(!COVQ[id])COVQ[id]=rpc('cbt_cover',{p_series:id});
      const r=await COVQ[id];delete COVQ[id];
      if(r&&r.ok&&r.cover){d=r.cover;try{localStorage.setItem('cbt_cov_'+id,JSON.stringify({v:r.v,d}))}catch(e){}}
    }
    if(d)el.style.backgroundImage=`url(${d})`,el.classList.add('hascov');
  });
}

/* ---------- progress stats / profile ---------- */
const dkey=ts=>{const d=new Date(ts);return d.getFullYear()+'-'+d.getMonth()+'-'+d.getDate()};
function pstats(R){
  const days=new Set(R.map(x=>dkey(x.at)));
  let streak=0,d=new Date();
  if(!days.has(dkey(d)))d.setDate(d.getDate()-1);
  while(days.has(dkey(d))){streak++;d.setDate(d.getDate()-1)}
  const week=[];
  for(let i=6;i>=0;i--){const e=new Date();e.setDate(e.getDate()-i);const k=dkey(e);
    week.push({l:e.toLocaleDateString('en-IN',{weekday:'short'}).slice(0,2),n:R.filter(x=>dkey(x.at)===k).length})}
  const tot=R.reduce((a,x)=>a+x.correct+x.wrong,0),cor=R.reduce((a,x)=>a+x.correct,0);
  const best=R.length?Math.max(...R.map(x=>pct(x.score,x.max))):0;
  const avg=R.length?Math.round(R.reduce((a,x)=>a+pct(x.score,x.max),0)/R.length):0;
  const n=R.length,lvl=n>=25?'Champion':n>=10?'Achiever':n>=3?'Learner':'Beginner';
  const badges=[
    {i:'🚀',t:'First test',on:n>=1},{i:'📚',t:'5 tests done',on:n>=5},{i:'🏅',t:'20 tests done',on:n>=20},
    {i:'🎯',t:'Score 70%+',on:best>=70},{i:'🔥',t:'3-day streak',on:streak>=3},{i:'⭐',t:'10 bookmarks',on:BM.size>=10}];
  return{streak,week,tot,cor,acc:tot?Math.round(cor*100/tot):0,best,avg,n,lvl,badges,secs:R.reduce((a,x)=>a+(x.used||0),0)};
}
const maskMob=m=>{m=String(m||'');return m.length>=10?m.slice(0,2)+'••••••'+m.slice(-2):m};
/* ---------- home / dashboard ---------- */
function spark(vals){
  if(vals.length<2)return '';
  const w=220,h=54,mx=Math.max(100,...vals),pts=vals.map((v,i)=>[i*(w/(vals.length-1)),h-4-(v/mx)*(h-10)]);
  return `<svg viewBox="0 0 ${w} ${h}" class="spark"><polyline fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ')}"/>${pts.map(p=>`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="currentColor"/>`).join('')}</svg>`;
}
;(window.__p=window.__p||{})['app1']=1;
