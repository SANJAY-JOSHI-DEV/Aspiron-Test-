/* ===== xguard.js: a LIVE test is a closed-book screen =====
   Strict only for a live-window attempt: a test that is not practice and whose result time (or "Live ends" when there is
   no result time) has not come yet. Practice tests, and re-attempts after the result time, are not restricted.

   While a strict test runs:
   - the student may leave the screen 3 times (another app, home button, a call, the screen locking, a reload, or a floating /
     split-screen app for more than 3 s). Each time the questions are covered by a warning that says how many chances are left, until
     "Resume test" is tapped, however long they were away. The test's own time keeps running. Leaving again while the warning
     is still open does not use another chance. The count is kept with the attempt (P.xo; P.xw = the warning is still open).
   - the 4th time the test is submitted at once with the answers on the phone (a keepalive request that outlives the page); when the
     student is back they see the result or "result later" page and a short notice.
   - Back (button or gesture) -> a small "Leave test?" popup first: Stay or Submit.
   - copy, cut, paste, select, drag, long-press menu, print and the usual copy / save / print keys are blocked; links do not open.
   - the screen is kept awake (Wake Lock) so the phone does not lock while the student reads.
   Nothing here changes the server: it uses the same cbt_submit (safe to send twice: the client id returns the same result). */
(function(){
'use strict';
const CHANCES=3;   // how many times the student may leave a live test; the next time submits it
const XG={on:false,hi:false,wl:null,blurT:0,popup:false,show:false,it:null,reason:''};
window.XG=XG;
const liveEnd=t=>t?(t.result_at||t.closes_at||0):0;
// is this attempt a live-window attempt? (decided once when it starts, then kept with the attempt)
function isStrict(){
  try{
    if(!P||!T||T.practice)return false;
    if(typeof P.strict==='boolean')return P.strict;
    const t=(typeof CAT!=='undefined'&&CAT&&CAT.tests||[]).find(x=>x.id===P.tid),e=liveEnd(t);
    const s=!!(t&&!t.practice&&e&&srvNow()<e);
    P.strict=s;try{saveProg()}catch(x){}
    return s;
  }catch(e){return false}
}

/* ---------- styles ---------- */
const css=document.createElement('style');
css.textContent=`
body.xg-on #app,body.xg-on #app *{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}
body.xg-on img{-webkit-user-drag:none;user-drag:none}
@media print{body.xg-on{display:none!important}}
#xgBlur,#xgWarn{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;text-align:center;background:rgba(12,14,20,.96);font-family:inherit;overflow:auto}
#xgWarn{z-index:100000}
/* the test stays behind the card, blurred so strongly that a question cannot be read (no blur in this browser: dark instead) */
@supports ((-webkit-backdrop-filter:blur(1px)) or (backdrop-filter:blur(1px))){#xgBlur,#xgWarn{background:rgba(12,14,20,.45);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}}
#xgBlur div,#xgWarn .xgc{box-sizing:border-box;width:100%;max-width:340px;margin:auto;padding:24px 20px 20px;border-radius:20px;background:#fff;color:#0c0e14;box-shadow:0 20px 60px rgba(0,0,0,.35)}
#xgWarn .xgi{display:grid;place-items:center;width:52px;height:52px;margin:0 auto 12px;border-radius:50%;background:#fff1e0;color:#b45309}
#xgBlur b,#xgWarn b{display:block;font-size:20px;line-height:1.35;margin-bottom:6px}
#xgBlur p,#xgWarn p{margin:0 0 12px;font-size:15px;line-height:1.5;color:#4b5563}
#xgBlur p{margin:0}
#xgWarn .xgd{display:flex;gap:8px;justify-content:center;margin:0 0 12px}
#xgWarn .xgd i{width:36px;height:6px;border-radius:3px;background:#1c9c5b}
#xgWarn .xgd i.u{background:#dc2626}
#xgWarn .xgl{color:#b42318;font-weight:700}
#xgWarn button{width:100%;min-height:48px;margin-top:4px;border:0;border-radius:12px;background:#0c0e14;color:#fff;font-size:16px;font-weight:700;font-family:inherit;cursor:pointer}
html[data-theme=dark] #xgBlur div,html[data-theme=dark] #xgWarn .xgc{background:#1b1f2a;color:#fff}
html[data-theme=dark] #xgBlur p,html[data-theme=dark] #xgWarn p{color:#c3cad6}
html[data-theme=dark] #xgWarn .xgl{color:#ffb4ab}
html[data-theme=dark] #xgWarn button{background:#fff;color:#0c0e14}
#xgWarn button:focus-visible{outline:3px solid #7db4ff;outline-offset:3px}
.xgp h2{margin:0 0 4px}.xgp p{margin:0 0 14px}
`;
document.head.appendChild(css);

/* ---------- start / stop ---------- */
async function wake(){try{if('wakeLock' in navigator){XG.wl=await navigator.wakeLock.request('screen')}}catch(e){}}
function unwake(){try{if(XG.wl){XG.wl.release();XG.wl=null}}catch(e){}}
function xgStart(){
  if(!isStrict()){xgStop();return}
  if(XG.on)return;
  XG.on=true;XG.hi=(T&&T.lang==='hi');XG.popup=false;
  document.body.classList.add('xg-on');wake();
  try{history.pushState({xg:1},'',location.href)}catch(e){}   // one guard entry: Back lands on it first
  if(P.xw)xgWarn();   // the page was closed or reloaded while away: the warning is still waiting
}
function xgStop(){
  XG.on=false;document.body.classList.remove('xg-on');
  clearBlur();unwarn();unwake();
}
window.xgStrictNow=()=>XG.on;

/* ---------- leaving: a warning for the first 3 times, then submit ---------- */
function xgOut(reason){
  if(!XG.on||!INTEST||!P||P.xw)return;   // P.xw: this leaving is already counted (hidden + pagehide, or not resumed yet)
  clearBlur();
  P.xo=(Number(P.xo)||0)+1;
  if(P.xo>CHANCES)return xgLeave(reason);
  P.xw=1;try{saveProg()}catch(e){}
  xgWarn();
}
function unwarn(){const o=document.getElementById('xgWarn');if(o)o.remove()}
function xgWarn(){
  if(!P||document.getElementById('xgWarn'))return;
  const hi=XG.hi,n=Math.min(CHANCES,Number(P.xo)||1),left=CHANCES-n;
  const o=document.createElement('div');o.id='xgWarn';o.setAttribute('role','alertdialog');o.setAttribute('aria-modal','true');o.setAttribute('aria-labelledby','xgWh');
  o.innerHTML=`<div class="xgc"><div class="xgi">${ic('info',26)}</div><b id="xgWh">${hi?`चेतावनी ${n} / ${CHANCES}`:`Warning ${n} of ${CHANCES}`}</b>
    <p>${hi?'आप टेस्ट स्क्रीन से बाहर गए थे।':'You left the test screen.'}</p>
    <div class="xgd" aria-hidden="true">${Array.from({length:CHANCES},(_,i)=>`<i class="${i<n?'u':''}"></i>`).join('')}</div>
    <p class="xgl">${left?(hi?`आपके पास ${left} ${left>1?'मौके':'मौका'} और ${left>1?'हैं':'है'}।`:`You have ${left} more chance${left>1?'s':''}.`):(hi?'यह आखिरी चेतावनी है। अब बाहर गए तो टेस्ट अपने आप submit हो जाएगा।':'This is the last warning. If you leave again, your test will be submitted automatically.')}</p>
    <p>${hi?'आपके उत्तर सेव हैं। टेस्ट का समय चलता रहता है।':'Your answers are saved. The test time keeps running.'}</p>
    <button type="button">${hi?'टेस्ट जारी रखें':'Resume test'}</button></div>`;
  o.querySelector('button').onclick=()=>{if(P){delete P.xw;try{saveProg()}catch(e){}}unwarn();if(XG.on)wake()};
  document.body.appendChild(o);
  try{o.querySelector('button').focus()}catch(e){}
}

/* ---------- the chances are used up: submit at once ---------- */
function xgLeave(reason){
  if(!XG.on||!INTEST||!P)return;
  XG.on=false;
  try{flushT()}catch(e){}
  const it={tid:P.tid,cid:P.cid,ans:P.ans,times:P.times||{},title:(T&&T.title)||P.title,ts:Date.now()};
  const hi=XG.hi;
  try{addPend(it)}catch(e){}
  try{   // the same request the page makes, sent so that it outlives the page
    fetch(API+'/rest/v1/rpc/cbt_submit',{method:'POST',keepalive:true,headers:{apikey:CFG.SUPABASE_KEY,Authorization:'Bearer '+CFG.SUPABASE_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({p_mobile:AUTH.mobile,p_code:AUTH.code,p_device:DEV,p_test:it.tid,p_answers:subAns(it),p_client_id:it.cid})});
  }catch(e){}
  try{LS.del(progKey(it.tid));LS.del(tdKey(it.tid))}catch(e){}
  try{clearInterval(timer);window.onbeforeunload=null}catch(e){}
  INTEST=false;P=null;T=null;document.body.classList.remove('intest');
  xgStop();
  XG.it=it;XG.reason=reason;XG.hi=hi;XG.suppress=(reason!=='blur');   // the 'please stay' warning would only repeat the notice
  if(document.hidden)XG.show=true;else xgShow();
}
async function xgShow(){
  const it=XG.it;if(!it)return;XG.it=null;XG.show=false;
  const hi=XG.hi;
  XG.noRev=true;
  try{await sendPending(it)}catch(e){}
  setTimeout(()=>{XG.noRev=false},4000);
  try{closeModal()}catch(e){}
  modal(`<div class="xgp"><div class="logo" style="background:var(--warn,#e8750a)">${ic('info',24)}</div>
    <h2>${hi?'टेस्ट submit हो गया':'Test submitted'}</h2>
    <p class="mut">${hi?`आप ${CHANCES} चेतावनियों के बाद भी टेस्ट स्क्रीन से बाहर गए, इसलिए आपका टेस्ट अपने आप submit हो गया।`:`You left the test screen again after ${CHANCES} warnings, so your test was submitted automatically.`}</p>
    <button class="btn block" onclick="closeModal()">OK</button></div>`);
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(XG.on)xgOut('hidden')}
  else if(XG.show){XG.show=false;xgShow()}
  else if(XG.on)wake();   // the phone drops the wake lock when the page is hidden
});
addEventListener('pagehide',()=>{if(XG.on)xgOut('pagehide')});

/* ---------- a floating or split-screen app: the window is not in focus ---------- */
function clearBlur(){clearTimeout(XG.blurT);XG.blurT=0;const o=document.getElementById('xgBlur');if(o)o.remove()}
addEventListener('blur',()=>{
  if(!XG.on||document.hidden||XG.blurT||!P||P.xw)return;
  const hi=XG.hi,o=document.createElement('div');o.id='xgBlur';   // covers the questions; back within 3 s uses no chance
  o.innerHTML=`<div><b>${hi?'टेस्ट पर वापस आएँ':'Come back to the test'}</b><p>${hi?'दूसरी विंडो बंद करें और यहाँ टैप करें।':'Close the other window and tap here.'}</p></div>`;
  document.body.appendChild(o);
  XG.blurT=setTimeout(()=>xgOut('blur'),3000);
});
addEventListener('focus',()=>{if(XG.blurT)clearBlur()});

/* ---------- Back: a small popup first ---------- */
addEventListener('popstate',()=>{
  if(!XG.on||!INTEST)return;
  try{history.pushState({xg:1},'',location.href)}catch(e){}   // keep the guard in place
  if(XG.popup)return;XG.popup=true;
  const hi=XG.hi;
  modal(`<div class="xgp"><h2>${hi?'टेस्ट छोड़ें?':'Leave test?'}</h2><p class="mut">${hi?'छोड़ने पर टेस्ट submit हो जाएगा।':'Leaving submits your test.'}</p>
    <div class="row"><button class="btn" style="flex:1" onclick="xgStay()">${hi?'रुकें':'Stay'}</button><button class="btn danger" style="flex:1" onclick="xgSubmitNow()">${hi?'Submit करें':'Submit'}</button></div></div>`);
});
window.xgStay=()=>{XG.popup=false;closeModal()};
window.xgSubmitNow=()=>{XG.popup=false;closeModal();xgStop();finish(false)};

/* ---------- no copying, selecting, printing, opening links ---------- */
const stop=e=>{if(XG.on){e.preventDefault();e.stopPropagation()}};
['copy','cut','paste','contextmenu','selectstart','dragstart'].forEach(ev=>document.addEventListener(ev,stop,true));
document.addEventListener('keydown',e=>{
  if(!XG.on)return;
  const k=(e.key||'').toLowerCase(),c=e.ctrlKey||e.metaKey;
  if(c&&['c','x','a','p','s','u','v'].includes(k)||e.key==='F12'||(c&&e.shiftKey&&['i','j','c','s'].includes(k))||e.key==='PrintScreen'){e.preventDefault();e.stopPropagation()}
},true);
document.addEventListener('keyup',e=>{if(XG.on&&e.key==='PrintScreen'){try{navigator.clipboard.writeText(' ')}catch(x){}}},true);
document.addEventListener('click',e=>{if(!XG.on)return;const a=e.target.closest&&e.target.closest('a[href]');if(a){e.preventDefault();e.stopPropagation()}},true);

/* ---------- hooks into the exam ---------- */
{const _run=run;run=function(){const r=_run.apply(this,arguments);xgStart();return r}}
{const _fin=finish;finish=function(){xgStop();return _fin.apply(this,arguments)}}
{const _lw=leaveWarn;leaveWarn=function(){if(XG.on)return;if(XG.suppress){XG.suppress=false;return}return _lw.apply(this,arguments)}}
})();
