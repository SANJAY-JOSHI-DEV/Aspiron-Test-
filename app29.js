/* app29: the landing page (home page before sign-in) and the "Get the app" pop-up.
   - Shown to everyone who is not signed in, before the sign-in screen: top bar (menu · logo · links · Login / Register),
     eight full-screen parts told by one 3D picture (landing/scene.js), then exams, Get the app, social links, policies.
   - NO server calls from this page (owner's rule, saves egress): nothing is asked from Supabase. The screens on the phones
     are small image files in landing/img. The 3D file and the images are loaded only when this page is shown, once per
     ?v= number (sw.js keeps them on the phone). Raise LP3V when a file in landing/ changes.
   - Phones without 3D or too slow for it, data saver and "reduce motion" get the same page with still pictures.
   - Login / Register opens the usual sign-in (app28). The ✕ on the sign-in screen (and the phone's Back) comes back here.
   - The sign-in screen shows at once (no landing) when the student comes back from Google, has a link to open
     (cbt_after) or a sign-in message to read.
   - "Get the app" pop-up: on every opening or refresh in a browser tab (never in the installed app): Install App / Continue on Web.
   Theme: graphite + gold, light / dark, styles in landing.css. */
IC.menu=IC.menu||'<path d="M4 7h16M4 12h16M4 17h16"/>';
IC.headset=IC.headset||'<path d="M4 14v-2a8 8 0 0116 0v2"/><rect x="3" y="14" width="4" height="6" rx="2"/><rect x="17" y="14" width="4" height="6" rx="2"/><path d="M19 20a3 3 0 01-3 3h-3"/>';
IC.install=IC.install||'<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>';
IC.bag=IC.bag||'<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 016 0v2"/>';
IC.shield=IC.shield||'<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/>';
IC.bolt='<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>';
IC.lang='<path d="M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c0 4-3 8-7 9"/><path d="M13 21l4-9 4 9M14.5 18h5"/>';
IC.chart='<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>';
IC.note='<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5M9 8h3"/>';
IC.bookmark='<path d="M6 3h12v18l-6-4-6 4z"/>';
IC.wand='<path d="M15 4V2M15 10V8M11 6h2M17 6h2M4 20l10-10"/>';
IC.pulse='<path d="M3 12h4l3-8 4 16 3-8h4"/>';
IC.phone=IC.phone||'<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M11 18.5h2"/>';
IC.mail=IC.mail||'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>';
IC.qa='<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01"/>';

let LPGO=false;
const lpStd=()=>typeof isStandalone==='function'&&!!isStandalone();
const lpIOS=()=>/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
// only the phone's own "reduce motion": lite mode (4 cores or fewer, low battery) is not used here, the 3D picture tests the
// graphics chip itself and picks its quality, or gives up and shows still pictures
const lpRM=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const lpMark=(c)=>`<svg class="${c||''}" viewBox="285 335 510 465" aria-hidden="true"><use href="#bSw"/><use href="#bA"/><use href="#bCap"/><use href="#bArc"/><use href="#bTas"/><use href="#bSt"/></svg>`;
const lpWord=()=>`<svg class="lp-wm" viewBox="63 821 954.5 130.7" aria-hidden="true"><use href="#bWord"/></svg>`;
const lpLogo=()=>`<span class="lp-logo" aria-label="Aspiron Education">${lpMark('lp-mk')}<span class="lp-lt">${lpWord()}<i>EDUCATION</i></span></span>`;

/* Should the landing page show instead of the sign-in screen? */
function lpWanted(mode){
  if(mode||LPGO||!cloud||AUTH)return false;
  try{const s=typeof sbGet==='function'&&sbGet();if(s&&(s.at||s.err))return false}catch(e){}   // back from Google / an email link
  if(LS.get('cbt_after',null))return false;   // a link to open after sign-in
  if(typeof LOGINERR!=='undefined'&&LOGINERR)return false;   // "please sign in again" and similar
  return true;
}
{const _lg=login;login=function(mode){
  if(lpWanted(mode))return lpShow();
  const r=_lg.apply(this,arguments);
  lpCloseBtn();
  if($('#app .au3')&&!AUTH)lp3Mode(true);
  return r;
}}
// the ✕ on the sign-in screen: back to the landing page
function lpCloseBtn(){
  const a=$('#app .au3');if(!a||a.querySelector('.au3-x'))return;
  a.insertAdjacentHTML('afterbegin',`<button class="au3-x" data-click="lpHome()" aria-label="Close and go to the home page">${ic('x',20)}</button>`);
}
function lpHome(){LPGO=false;if(history.state&&history.state.lp==='login'){history.back();return}lpShow()}
// Login / Register: the sign-in screen (the phone's Back comes back here)
function lpLogin(mode){
  lpMenu(false);lpAppClose();
  LPGO=true;
  try{history.pushState({lp:'login'},'',location.pathname+location.search)}catch(e){}
  login(mode||'');
}
addEventListener('popstate',()=>{
  if(AUTH||INTEST)return;
  if($('#app .au3')&&!(history.state&&history.state.lp==='login')){LPGO=false;lpShow()}
});

/* ---------- 3D picture (landing/scene.min.js) ---------- */
const LP3V=3;
const LP3=window.LP3={img:'landing/img/',v:LP3V,pick:-1,marks:460,digits:0,login:false,model:0,g:0,paused:false,still:false,change(){},
 F:[['test','Test series','Full syllabus, part and chapter tests, live or whenever you are ready.'],['pyq','PYQ Analyzer','Previous year questions by chapter, and which chapters come most.'],['mistakes','Mistake Notebook','Every wrong or skipped question, saved until you master it.'],['lab3d','3D Lab','Models you can turn and zoom, sorted by subject and chapter.'],['ptable','Periodic table','Trends, groups and blocks, with notes on every element.'],['ranks','Ranks','Your place after each test, and overall.'],['tracker','Study tracker','A weekly plan with targets and your day streak.'],['lib','Library','Notes, question bank, flash cards and study material.'],['tools','Tools','Focus timer, marks calculator and rank estimator.'],['gen','Test generator','Pick chapters and time, and make your own test.']]};
let LP3S=null,LP3P=null,LP3NO=false;
// ?lp3=1 forces it, ?lp3=still draws it without motion (for checking), ?lp3=0 switches it off
const lp3Q=(()=>{try{return new URLSearchParams(location.search).get('lp3')}catch(e){return null}})();
function lp3Can(){
  if(lp3Q==='1'||lp3Q==='still')return true;
  if(LP3NO||lp3Q==='0'||lpRM()||(navigator.connection&&navigator.connection.saveData)||(navigator.deviceMemory&&navigator.deviceMemory<=2))return false;
  try{const g=document.createElement('canvas').getContext('webgl2',{failIfMajorPerformanceCaveat:true});if(!g)return false;
    const x=g.getExtension('WEBGL_debug_renderer_info'),n=x?String(g.getParameter(x.UNMASKED_RENDERER_WEBGL)):'';
    const e=g.getExtension('WEBGL_lose_context');if(e)e.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(n)}catch(e){return false}
}
function lp3Flat(){   // still pictures instead of the 3D stage
  LP3NO=true;document.documentElement.classList.remove('lp3on','lp3want');document.documentElement.classList.add('lp3flat');lpShots();
}
function lpShots(){
  if(!document.documentElement.classList.contains('lp3flat'))return;
  const t=document.documentElement.dataset.theme==='dark'?'dark':'light';
  document.querySelectorAll('#lp .lp-shot img').forEach(i=>{let n=i.dataset.n;if(n==='exam'&&LP3.pick>=0)n+=LP3.pick;if(n==='all')n=LP3.F[((LP3.g%10)+10)%10][0];const u=LP3.img+t+'-'+n+'.webp?v='+LP3V;if(i.getAttribute('src')!==u)i.src=u});
}
function lp3Mode(isLogin){
  LP3.login=!!isLogin;LP3.digits=0;LP3.paused=false;
  if(LP3NO){lp3Flat();return}
  if(LP3S){LP3S.bind();return}
  if(LP3P)return;
  if(!lp3Can()){lp3Flat();return}
  LP3.still=lp3Q==='still'||lpRM();LP3.force=lp3Q==='1';
  document.documentElement.classList.add('lp3want');
  const h=document.createElement('div');h.id='lp3h';h.setAttribute('aria-hidden','true');document.body.appendChild(h);
  LP3.lost=()=>{lp3Stop();lp3Flat()};
  LP3P=new Promise(r=>requestAnimationFrame(()=>setTimeout(r,60))).then(()=>h.isConnected?import('./landing/scene.min.js?v='+LP3V):null).then(m=>m&&h.isConnected?m.start(h,LP3):null).then(s=>{
    if(!s)return;
    if(!h.isConnected){s.stop();return}
    LP3S=s;s.bind();document.documentElement.classList.add('lp3on');
  }).catch(e=>{lp3Stop();lp3Flat()});
  // signed in (or another page): the stage is taken away and its memory given back
  // (the new design only hides #app and never empties it: body.v3on is the sign that the app is open)
  const mo=new MutationObserver(()=>{if(document.body.classList.contains('v3on')||!$('#app #lp')&&!$('#app .au3'))lp3Stop()});
  mo.observe($('#app'),{childList:true});mo.observe(document.body,{attributes:true,attributeFilter:['class']});LP3.mo=mo;
}
function lp3Stop(){
  const s=LP3S;LP3S=null;LP3P=null;if(LP3.mo){LP3.mo.disconnect();LP3.mo=null}
  if(s)try{s.stop()}catch(e){}
  const h=document.getElementById('lp3h');if(h)h.remove();document.documentElement.classList.remove('lp3on','lp3want');LP3.change=()=>{};
}
const lp3Pause=on=>{LP3.paused=!!on;LP3.change()};
// ten lights behind the sign-in: one for each digit of the mobile number
document.addEventListener('input',e=>{if(LP3.login&&e.target.id==='ph'){LP3.digits=Math.min(10,e.target.value.replace(/\D/g,'').replace(/^(0|91)(?=\d{10})/,'').length);LP3.change()}});

/* ---------- the page ---------- */
function lpShow(){
  INTEST=false;document.body.classList.remove('intest','v3on','v3old');
  if(typeof updateHeader==='function')updateHeader();
  LP3.pick=-1;LP3.g=0;LP3.model=0;LP3.marks=460;
  setApp(lpHtml());
  if(typeof webSync==='function')webSync();
  const sc=$('#lp');
  if(sc){sc.addEventListener('scroll',lpScroll,{passive:true});lpScroll();lpWire();try{sc.focus({preventScroll:true})}catch(e){}}
  if(!$('#v3font')){const f=document.createElement('link');f.id='v3font';f.rel='stylesheet';f.href='https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600;700&display=swap';document.head.appendChild(f)}
  lp3Mode(false);
  lpAppMaybe();
}
function lpHtml(){
  const year=new Date().getFullYear();
  const exam=(t,s,chips,href)=>`<a class="lp-exam" href="${href}"><h3>${t}</h3><p>${s}</p><span class="lp-chips">${chips.join(' · ')}</span><span class="lp-go">Explore ${ic('right',16)}</span></a>`;
  const step=(t,s)=>`<li><b>${t}</b>${s}</li>`;
  const fl=(t,list)=>`<div class="lp-fcol"><h4>${t}</h4>${list.map(([a,h])=>`<a href="${h}">${a}</a>`).join('')}</div>`;
  const shot=n=>`<figure class="lp-shot" aria-hidden="true"><img data-n="${n}" alt="" width="390" height="888" decoding="async"></figure>`;
  const sec=(id,cls,body,n)=>`<section class="lp-s ${cls}" id="${id}"><div class="lp-t">${body}${n?shot(n):''}</div></section>`;
  const soc=typeof socialLinksHTML==='function'?socialLinksHTML():'';
  return `<div class="lp" id="lp" tabindex="-1">
  <header class="lp-top"><div class="lp-top-in">
    <button class="lp-ib" data-click="lpMenu(true)" aria-label="Open menu">${ic('menu',20)}</button>
    <button class="lp-home" data-click="lpTop()" aria-label="Aspiron Education, back to the top">${lpLogo()}</button>
    <nav class="lp-nav" aria-label="Main"><a href="store">Test Store</a><a href="neet">NEET</a><a href="jee">JEE</a><a href="cbse">CBSE</a><button data-click="lpGo('lp-all')">Features</button><button data-click="lpGo('lp-how')">How it works</button></nav>
    <button class="lp-ib lp-th" data-click="lpTheme()" aria-label="Switch light or dark">${ic(document.documentElement.dataset.theme==='dark'?'sun':'moon',18)}</button>
    <button class="lp-login" data-click="lpLogin()">Login<span> / Register</span></button>
  </div><i class="lp-prog" id="lpProg"></i></header>
  ${sec('lp-hero','',`<h1>The exam, before the exam</h1><p>Real CBT test series for NEET, JEE and CBSE, in English and Hindi, with your All-India rank after every test.</p><div class="lp-cta"><a class="lp-btn pri" href="store">See test series</a><button class="lp-btn sec" data-click="lpGo('lp-in')">Look inside the app</button></div><div class="lp-poster" aria-hidden="true">${lpMark()}</div>`)}
  ${sec('lp-in','',`<h2>Your whole preparation, on one screen</h2><p>Your streak, your test series, doubts, results and the days left to your exam. Open the app and you know what to do next.</p>`,'home')}
  ${sec('lp-exam','r',`<h2>Answer one right here</h2><p>This is the app's own test screen. <span class="lp-3d">Tap an option on the phone, or use these buttons.</span></p><div class="lp-pick" id="lpAbcd" role="group" aria-label="Your answer">${['A','B','C','D'].map((x,i)=>`<button data-o="${i}" aria-pressed="false">${x}</button>`).join('')}</div><p class="lp-res" id="lpRes" role="status">A ball is thrown straight up at 20 m/s. How high does it go? Take g as 10 m/s².</p>`,'exam')}
  ${sec('lp-stats','',`<h2>See where your marks go</h2><p>Accuracy, best score and time per question, worked out from your own tests. Every wrong answer waits in your Mistake Notebook until you master it.</p>`,'stats')}
  ${sec('lp-lab','r',`<h2>Chapters that stand up off the page</h2><p>Open the 3D Lab and turn, zoom and explore models from Physics, Chemistry and Biology.</p><div class="lp-pick lp-3d" id="lpMod" role="group" aria-label="Choose a model"><button data-m="0" aria-pressed="true">DNA</button><button data-m="1" aria-pressed="false">Atom</button></div>`,'lab3d')}
  ${sec('lp-rank','',`<h2>Know where you stand</h2><span class="lp-pc" id="lpPc">84%</span><p class="lp-pt" id="lpPt"></p><label for="lpMk">Your marks: <span id="lpMv">460</span> of 720</label><input type="range" id="lpMk" min="60" max="700" step="10" value="460"><small>Example curve, not a real result.</small>`,'ranks')}
  ${sec('lp-all','mid',`<h2>Everything inside</h2><div class="lp-car"><button class="lp-rb" id="lpPv" aria-label="Previous feature">${ic('left',22)}</button><div aria-live="polite"><b id="lpGn"></b><p id="lpGd"></p></div><button class="lp-rb" id="lpNx" aria-label="Next feature">${ic('right',22)}</button></div>`,'all')}
  ${sec('lp-how','last',`<h2>Start in four steps</h2><ol class="lp-steps">${step('Choose a test series','Pick yours in the Test Store and pay by UPI.')}${step('Verify the payment','Send the screenshot on Telegram or WhatsApp.')}${step('Get your access code','Our team checks the payment and sends it to you.')}${step('Sign in and start','Your mobile number and the code are all you need.')}</ol><div class="lp-cta"><a class="lp-btn pri" href="store">Open Test Store</a><button class="lp-btn sec" data-click="lpLogin('code')">I have my code</button></div>`)}
  <div class="lp-tail">
    <section class="lp-sec" id="lp-exams"><h2>Choose your exam</h2>
      <div class="lp-exams">
        ${exam('NEET','Full syllabus, part tests and PYQ for medical aspirants.',['Physics','Chemistry','Biology'],'neet')}
        ${exam('JEE','JEE Main pattern tests with real marking and rank.',['Physics','Chemistry','Maths'],'jee')}
        ${exam('CBSE Boards','Board-style practice for Class 11 and 12.',['Class 11','Class 12'],'cbse')}
      </div>
      <a class="lp-more" href="test-series">View all test series ${ic('right',16)}</a>
    </section>
    <section class="lp-sec lp-app" id="lp-app"><div><h2>Keep it on your home screen</h2><p>Opens in one tap on Android, iPhone and computer. It installs straight from this website, no Play Store needed.</p>
      <div class="lp-cta">${lpStd()?`<span class="lp-okline">${ic('check',18)} You are using the app</span>`:`<button class="lp-btn pri" data-click="lpInstall(this)">${ic('install',18)} Install App</button>`}<button class="lp-btn sec" data-click="lpLogin()">Continue on Web</button></div>
      <p class="lp-ih" id="lpIH" hidden></p></div>
    </section>
    <footer class="lp-foot">
      <div class="lp-fb"><div>${lpLogo()}<p>Online CBT test series for NEET, JEE and CBSE students: real exam practice, instant results, All-India rank and a full analysis, in English and Hindi medium.</p></div>${soc?`<div class="lp-soc" data-lpsoc>${soc}</div>`:''}</div>
      <div class="lp-fcols">
        ${fl('Exams',[['NEET','neet'],['JEE','jee'],['CBSE','cbse'],['CBT Test Series','cbt'],['हिंदी: NEET','hi/neet']])}
        ${fl('Tests',[['Test Store','store'],['All Test Series','test-series'],['CBT Test Store','cbt-test-store']])}
        ${fl('Company',[['About Us','about'],['Contact Us','contact'],['FAQ','faq'],['Blog','blog/']])}
        ${fl('Policies',[['Privacy Policy','privacy'],['Terms &amp; Conditions','terms'],['Refund Policy','refund']])}
      </div>
      <div class="lp-copy"><span>© ${year} Aspiron Education. All rights reserved.</span></div>
    </footer>
  </div>
  <button class="lp-fab" data-click="lpHelp()" aria-label="Chat with support">${ic('headset',24)}</button>
  </div>`;
}
// the parts you can touch: a real question, two models, the marks slider, ten features
const lpErf=x=>{const t=1/(1+.3275911*Math.abs(x)),y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-(x*x));return x<0?-y:y};
LP3.answer=o=>{LP3.pick=o;const r=$('#lpRes');if(!r)return;document.querySelectorAll('#lpAbcd button').forEach((b,i)=>b.setAttribute('aria-pressed',i===o));
  r.textContent=(o===1?'Correct, +4. ':'Not this one, −1. The answer is B. ')+'At the top the speed is zero, so h = u² ÷ 2g = 400 ÷ 20 = 20 m.';lpShots();LP3.change()};
LP3.label=i=>{const n=LP3.F.length,f=LP3.F[((i%n)+n)%n],a=$('#lpGn');if(a&&a.textContent!==f[1]){a.textContent=f[1];$('#lpGd').textContent=f[2]}};
function lpRank(){
  const p=50*(1+lpErf((LP3.marks-360)/100/Math.SQRT2)),a=$('#lpPc');if(!a)return;
  a.textContent=(p>99.9?'99.9':p>99?p.toFixed(1):Math.round(p))+'%';$('#lpMv').textContent=LP3.marks;
  $('#lpPt').textContent=`Ahead of about ${Math.round(p*10).toLocaleString('en-IN')} of every 1,000 students.`;LP3.change();
}
function lpWire(){
  const pick=(id,k,f)=>$(id).addEventListener('click',e=>{const b=e.target.closest('button');if(b)f(+b.dataset[k])});
  pick('#lpAbcd','o',LP3.answer);
  pick('#lpMod','m',m=>{LP3.model=m;document.querySelectorAll('#lpMod button').forEach((x,i)=>x.setAttribute('aria-pressed',i===m));LP3.change()});
  $('#lpMk').addEventListener('input',e=>{LP3.marks=+e.target.value;lpRank()});lpRank();
  const go=d=>{LP3.g=Math.round(LP3.g)+d;if(!LP3S)LP3.label(LP3.g);lpShots();LP3.change()};
  $('#lpPv').addEventListener('click',()=>go(-1));$('#lpNx').addEventListener('click',()=>go(1));LP3.label(0);
}
function lpTop(){const s=$('#lp');if(s)s.scrollTo({top:0,behavior:lpRM()?'auto':'smooth'})}
function lpGo(id){lpMenu(false);const s=$('#lp'),e=document.getElementById(id);if(s&&e)s.scrollTo({top:e.offsetTop-(e.classList.contains('lp-s')?0:70)+(e.id==='lp-in'?e.offsetHeight*.12:0),behavior:lpRM()?'auto':'smooth'})}
let LPSM=0,LPSB=null;const lpKey=()=>innerWidth+'x'+innerHeight+(LP3NO?'f':'');   // the page is shorter without 3D
function lpScroll(){   // the page height is read only when it changes, so scrolling never waits for the layout
  const s=$('#lp');if(!s)return;
  if(LPSB!==s||s._w!==lpKey()){LPSB=s;s._w=lpKey();s._p=$('#lpProg');const f=s.querySelector('.lp-tail');LPSM=s.scrollHeight-s.clientHeight;s._t=f.offsetTop-s.clientHeight*.4;const x=$('#lp-exam');s._a=x.offsetTop+x.offsetHeight}
  const y=s.scrollTop;s._p.style.transform=`scaleX(${LPSM>0?Math.min(1,y/LPSM):0})`;
  if((y>4)!==s._sc){s._sc=y>4;s.classList.toggle('scrolled',s._sc)}
  if((y>s._t)!==s._en){s._en=y>s._t;s.classList.toggle('end',s._en)}
  if(y>s._a&&!s._ap){s._ap=1;lpAppAsk()}
}
function lpHelp(){
  if(typeof supportSheet==='function')return supportSheet('Hi, I want to know about the test series.');
  if(CFG.SUPPORT_URL)open(CFG.SUPPORT_URL,'_blank','noopener');
}

/* ---------- menu (slides in from the left, ✕ to close) ---------- */
function lpMenu(on){
  const old=$('#lpMenu');
  if(!on){if(old){lp3Pause(false);old.classList.add('out');setTimeout(()=>old.remove(),lpRM()?0:220)}return}
  if(old)return;
  const it=(i,t,a)=>`<${a.href?`a href="${a.href}"`:`button data-click="${a.f}"`} class="lp-mi">${ic(i,18)}<span>${t}</span></${a.href?'a':'button'}>`;
  const dark=document.documentElement.dataset.theme==='dark';
  const d=document.createElement('div');d.id='lpMenu';d.className='lp-menu';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-label','Menu');
  d.innerHTML=`<div class="lp-mbg" data-click="lpMenu(false)"></div><div class="lp-mp">
    <div class="lp-mh">${lpLogo()}<button class="lp-ib" data-click="lpMenu(false)" aria-label="Close menu">${ic('x',20)}</button></div>
    <nav class="lp-ml">
      ${it('bag','Test Store',{href:'store'})}
      ${it('file','All Test Series',{href:'test-series'})}
      <h4>Exams</h4><div class="lp-mx"><a href="neet">NEET</a><a href="jee">JEE</a><a href="cbse">CBSE</a></div>
      <h4>Explore</h4>
      ${it('star','Features',{f:"lpGo('lp-all')"})}
      ${it('key','How to get access',{f:"lpGo('lp-how')"})}
      ${lpStd()?'':it('install','Get the App',{f:'lpMenu(false);lpAppShow(1)'})}
      ${it('note','Blog',{href:'blog/'})}
      <h4>Help</h4>
      ${it('qa','FAQ',{href:'faq'})}
      ${it('msg','Contact Us',{f:'lpMenu(false);lpHelp()'})}
      ${it('info','About Us',{href:'about'})}
      ${it(dark?'sun':'moon',dark?'Light mode':'Dark mode',{f:'lpTheme()'})}
    </nav>
    <div class="lp-mf"><button class="lp-btn pri" data-click="lpLogin()">Login / Register</button><p><a href="privacy">Privacy</a><a href="terms">Terms</a><a href="refund">Refunds</a></p></div>
  </div>`;
  ($('#app .lp')||document.body).appendChild(d);setTimeout(()=>{if($('#lpMenu'))lp3Pause(true)},320);
  const k=e=>{if(e.key==='Escape'){lpMenu(false);removeEventListener('keydown',k)}};addEventListener('keydown',k);
}
function lpTheme(){
  const h=document.documentElement,t=h.dataset.theme==='dark'?'light':'dark';
  h.dataset.theme=t;delete h.dataset.oled;LS.set('cbt_theme',t);
  if(typeof syncTheme==='function')syncTheme();
  lpMenu(false);
  const b=$('.lp-th');if(b)b.innerHTML=ic(t==='dark'?'sun':'moon',18);
  lpShots();LP3.change();
}

/* ---------- Get the app ---------- */
function lpPhones(){
  const t=document.documentElement.dataset.theme==='dark'?'dark':'light',i=(n,c)=>`<div class="lp-ph1 ${c}"><img src="${LP3.img}${t}-${n}.webp?v=${LP3V}" alt="" width="390" height="888" decoding="async"></div>`;
  return `<div class="lp-phones" aria-hidden="true">${i('stats','l')}${i('home','c')}${i('test','r')}</div>`;
}
// "Get the app": a few seconds after the page opens, or once the sample question is passed. Closed with the cross it stays
// closed until the page is opened or refreshed again. Never while the question is being answered, in the menu or in the app itself.
let LPAT=0,LPAX=false;
function lpAppMaybe(){clearTimeout(LPAT);LPAT=setTimeout(lpAppAsk,document.getElementById('splash')?7000:5000)}
function lpAppAsk(){
  clearTimeout(LPAT);
  if(LPAX||lpStd()||AUTH||!$('#app .lp')||$('#lpApp')||LS.get('cbt_installed',0))return;
  const s=$('#lp'),x=$('#lp-exam'),y=s.scrollTop,at=y>x.offsetTop-s.clientHeight*.6&&y<x.offsetTop+x.offsetHeight-2;
  if(at||$('#lpMenu')||document.querySelector('#layer .modal')){LPAT=setTimeout(lpAppAsk,4000);return}
  lpAppShow();
}
function lpAppShow(force){
  if(lpStd()||$('#lpApp'))return;
  LPAX=true;clearTimeout(LPAT);
  const d=document.createElement('div');d.id='lpApp';d.className='lp-pop';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-label','Get the Aspiron app');
  d.innerHTML=`<div class="lp-pbg" data-click="lpAppClose()"></div><div class="lp-ps">
    <div class="lp-phd"><button class="lp-px" data-click="lpAppClose()" aria-label="Close">${ic('x',20)}</button>
      <div class="lp-pm">${lpMark()}</div><h2>Learn better on the <span>Aspiron App</span></h2><p>Faster, full screen, and test alerts on your phone.</p></div>
    ${lpPhones()}
    <div class="lp-pft"><button class="lp-btn pri" data-click="lpInstall(this)">${ic('install',18)} Install App</button>
    <p class="lp-ih" id="lpIH2" hidden></p>
    <button class="lp-btn txt" data-click="lpAppClose()">Continue on Web</button></div>
  </div>`;
  ($('#app .lp')||document.body).appendChild(d);setTimeout(()=>{if($('#lpApp'))lp3Pause(true)},420);
  const k=e=>{if(e.key==='Escape'){lpAppClose();removeEventListener('keydown',k)}};addEventListener('keydown',k);
}
function lpAppClose(){const d=$('#lpApp');if(!d)return;lp3Pause(false);d.classList.add('out');setTimeout(()=>d.remove(),lpRM()?0:240)}
async function lpInstall(btn){
  const hint=(btn&&btn.closest('.lp-ps')?$('#lpIH2'):$('#lpIH'));
  if(typeof DIP!=='undefined'&&DIP){
    try{DIP.prompt();const c=await DIP.userChoice;DIP=null;if(c&&c.outcome==='accepted'){lpAppClose();toast('Installing the app…');return}}catch(e){DIP=null}
    return;
  }
  if(!hint)return;
  hint.hidden=false;
  hint.innerHTML=lpIOS()
    ?`On iPhone: tap <b>Share</b> ${ic('download',15)} at the bottom of Safari, then <b>Add to Home Screen</b>.`
    :`Open your browser menu <b>⋮</b>, then tap <b>Install app</b> or <b>Add to Home screen</b>.`;
}

;(window.__p=window.__p||{})['app29']=2;
