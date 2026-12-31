/* Store page: the paid test series (managed in the admin console → Store), in the admin console's design: a menu on
   the left on computers, a menu bar at the bottom on phones, and five pages — Home (the series, one row per section),
   Search, Reviews, Help and Profile. Each series has its Explore page (description, schedule, demo tests, reviews).
   The student gives name, class, exam (NEET / JEE / CBSE / CUET), mobile and city once on the welcome screen, one
   step at a time (no Google or email sign-in). Then: Buy now → pay with UPI →
   payment details → verify on Telegram / WhatsApp (message + screenshot). Prices, UPI ID and Telegram come only
   from the database.
   v131: Books & PDFs — sample papers in the Class 10 / 12 board format, sold with the same checkout. A PDF book unlocks
   in "My books" once the order is approved (the link comes from the server only for that order code + number); a
   printed book asks for the delivery address on the payment details step. */
// never run inside someone else's page (stops look-alike sites from framing the real store)
if(window.top!==window.self){document.documentElement.style.display='none';try{window.top.location.replace(window.self.location.href)}catch(e){}}
const CFG=window.CBT_CONFIG||{},API=(CFG.SUPABASE_URL||'').replace(/\/$/,'');
const $=s=>document.querySelector(s),$$=s=>document.querySelectorAll(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const COLORS=['blue','green','purple','orange','red','dark'];
// icons: one set of line icons in store.html (<symbol id="i-…">, the admin console's shapes), used by name
const I=(n,c)=>`<svg class="i${c?' '+c:''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
// a big icon tile (empty states, payment steps); k = its colour: pri, gold, ok, bad, info, vio
const bigI=(n,k)=>`<div class="bigi ${k||'pri'}">${I(n)}</div>`;
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const inr=n=>'₹'+Number(n||0).toLocaleString('en-IN');
// v132: a price of 0 is a free enrolment (the series is for the student's exam only, one tap, no payment)
const prT=x=>+x.price===0?'Free':inr(x.price);
const isFreeEnrol=x=>!!x&&+x.price===0&&x.buy_on!==false&&x.kind!=='book';
const plural=(n,w)=>{n=Number(n)||0;return `${n} ${w}${n>1?'s':''}`};
let ST={settings:{},items:[]},ORD=null,IT=null,LOADED=0,LANGS=new Set();   // LANGS: items sold in English + हिंदी (v41)   // LOADED: 0 = loading, 1 = ready, -1 = could not load
const LSg=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(_){return d}};
const LSs=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(_){}};
const LSd=k=>{try{localStorage.removeItem(k)}catch(_){}};

// every server call: only to our own database (https), stops after 20 s on a bad network (no endless spinner),
// and anything that is not a JSON object counts as a failed call
async function rpc(fn,args){
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(API)||!/^[a-z0-9_]+$/.test(fn))return{ok:false,error:'server'};
  const ac=window.AbortController?new AbortController():null,tm=ac?setTimeout(()=>ac.abort(),20000):0;
  try{
    const r=await fetch(API+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:CFG.SUPABASE_KEY,Authorization:'Bearer '+CFG.SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify(args||{}),signal:ac?ac.signal:undefined,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});
    if(!r.ok)return{ok:false,error:r.status===404?'missing':'server'};
    const j=await r.json();
    return j&&typeof j==='object'&&!Array.isArray(j)?j:{ok:false,error:'server'};
  }catch(e){return{ok:false,error:'network'}}
  finally{clearTimeout(tm)}
}
// a schedule / demo file: from Cloudflare when possible (heavy() in media.js)
const big=(fn,args)=>window.cbtLite?cbtLite.heavy(rpc,fn,args):rpc(fn,args);
/* ---------- Books & PDFs (v131): a store item with kind 'book' ---------- */
const isBook=x=>!!x&&x.kind==='book';
const BKD=x=>(x&&x.book&&typeof x.book==='object')?x.book:{};
const bkPrint=x=>BKD(x).format==='print';
const SER=()=>(ST.items||[]).filter(x=>!isBook(x));     // the test series
/* the two switches of Admin → Store → Books & PDFs (cbt_store().books). The server already leaves out the books that are
   switched off (and refuses an order for one); here the menu items, the Books page and the words about posting follow. */
let BKO={on:true,print:false};
const bkReach=()=>BKO.on||bkList().length>0;   // with Books off, a student who bought one still opens it in My books
function bkOpts(r){
  const b=r&&r.books&&typeof r.books==='object'?r.books:null;
  BKO={on:b?b.on!==false:true,print:b?b.print===true:BOOKS().some(bkPrint)};
  document.documentElement.classList.toggle('nobk',!BKO.on);
  $$('.sd [data-go=books],.dock [data-go=books]').forEach(a=>a.hidden=!BKO.on);
  const ps=$('#bkps');if(ps)ps.textContent='Class 10 and Class 12 sample paper books — '+(BKO.print?'as a PDF on your phone or a printed book at home':'as a PDF you open on your phone, right after we approve your payment')+'. See free sample pages before you buy.';
  navUi();
  if(VW==='books'&&!bkReach())go('home');else if(VW==='books')bkDraw();
}
const BOOKS=()=>(ST.items||[]).filter(isBook);           // the books
// what is sold: "test series" or "book", for the words on buttons and messages
const what=x=>isBook(x)?(bkPrint(x)?'printed book':'PDF book'):'test series';
// safe values from this phone's storage: an order code, a uuid, a https link
const CODE_OK=c=>/^ASP-[A-Z0-9]{4,12}$/.test(String(c||''));
const UUID_OK=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(v||''));
const URL_OK=u=>/^https:\/\/[^\s"'<>\\]+$/.test(String(u||''))&&String(u).length<=500;
// a short message at the bottom (above the menu bar on phones); ic = its icon, k = 'bad' for a problem
function toast(t,ic,k){
  const w=$('#tst'),o=w.querySelector('.toast');if(o)o.remove();
  const d=document.createElement('div');d.className='toast'+(k?' '+k:'');d.setAttribute('role','status');
  d.innerHTML=`<span class="ti">${I(ic||(k==='bad'?'alert':'ok'))}</span><span class="tt"></span>`;d.lastChild.textContent=t;w.appendChild(d);
  setTimeout(()=>{d.classList.add('out');setTimeout(()=>d.remove(),RM?0:220)},2800);
}
async function copy(t,what){
  try{await navigator.clipboard.writeText(t)}catch(_){const a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();try{document.execCommand('copy')}catch(e){}a.remove()}
  toast(what||'Copied','copy');
}
// a wrong entry: the box shakes once
function shake(e){if(!e||RM)return;e.classList.remove('shake');void e.offsetWidth;e.classList.add('shake')}
// the one support account from config.js (falls back to the store's Telegram setting)
const tgUser=()=>String((CFG.SUPPORT_URL||'').replace(/^.*t\.me\//,'').replace(/[/?#].*$/,'')||ST.settings.telegram||'').replace(/^@/,'');

/* ---------- light / dark theme: the saved choice, else the phone's setting (store-theme.js applies it before the page
   is drawn). A new theme grows as a circle from the button that was tapped. ---------- */
function themeMeta(){
  const t=document.documentElement.dataset.theme;
  $$('meta[name=theme-color]').forEach(m=>{m.removeAttribute('media');m.content=t==='light'?'#f4f4f6':'#17181b'});
}
const themeSaved=()=>{try{const t=localStorage.getItem('store_theme');return t==='light'||t==='dark'?t:''}catch(_){return ''}};
const themeOs=()=>matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';
// t: 'light', 'dark' or '' (= follow the phone). ev: the tap
function themeSet(t,ev){
  const d=document.documentElement,now=t||themeOs();
  const apply=()=>{d.dataset.theme=now;try{t?localStorage.setItem('store_theme',t):localStorage.removeItem('store_theme')}catch(_){}themeMeta();themeUi()};
  if(now===d.dataset.theme||RM||!document.startViewTransition||!ev||!ev.clientX)return apply();
  const x=ev.clientX,y=ev.clientY,r=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
  const vt=document.startViewTransition(apply);
  vt.ready.then(()=>d.animate({clipPath:[`circle(0px at ${x}px ${y}px)`,`circle(${r}px at ${x}px ${y}px)`]},{duration:560,easing:'cubic-bezier(.2,.8,.2,1)',pseudoElement:'::view-transition-new(root)'})).catch(()=>{});
}
function themeToggle(ev){themeSet(document.documentElement.dataset.theme==='dark'?'light':'dark',ev)}
function themeUi(){const s=themeSaved();$$('[data-theme-set]').forEach(b=>{const on=b.dataset.themeSet===s;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)})}

/* ---------- the student: name + mobile, asked once on the welcome screen, used for every order ---------- */
let MEM=null;   // if the phone does not allow saving, keep the details for this visit
const meOk=m=>!!m&&String(m.name||'').trim().length>=2&&/^[6-9]\d{9}$/.test(m.mobile||'');
const ME=()=>{const m=LSg('store_me',null);return meOk(m)?m:meOk(MEM)?MEM:null};
const meCheck=(n,m)=>n.length<2?'Please enter your name.':!/^[6-9]\d{9}$/.test(m)?'Please enter a valid 10-digit mobile number.':'';
const meRead=(ni,mi)=>[$(ni).value.trim().replace(/\s+/g,' ').slice(0,60),$(mi).value.replace(/\D/g,'').slice(-10)];
// x = more details: class (cls) and city; kept from before when not given
function meSave(n,m,c,x){
  const old=ME(),was=course();if(!old||old.mobile!==m)LSd('store_ord');   // a new number never continues the old number's order
  const k=x||{},cls=CLS.includes(k.cls)?k.cls:(old&&old.cls)||'',city=k.city!=null?String(k.city).trim().replace(/\s+/g,' ').slice(0,40):(old&&old.city)||'';
  MEM={name:n,mobile:m,course:CN[c]?c:was,cls,city};LSs('store_me',MEM);CRS=MEM.course;
  document.documentElement.classList.add('has-me');meUi();
  // "You will be notified" belongs to a number: redraw those buttons for the new one
  $$('[data-soon]').forEach(e=>{const x=ST.items.find(i=>i.id===e.dataset.soon);if(x)e.outerHTML=buyBtn(x,e.dataset.k)});
  if(MEM.course!==was)courseGo();
  WAL=null;rfJoin();leadRef();
}
// the name everywhere: menu, menu bar, greeting, Profile
function meUi(){
  const m=ME();if(!m)return;
  $$('[data-meini]').forEach(e=>e.textContent=m.name[0].toUpperCase());$$('[data-mename]').forEach(e=>e.textContent=m.name);
  const s=$('#mesub');if(s)s.textContent=meLine(m);
  hero();if(VW==='me')meDraw();
}
/* ---------- the welcome: five steps, one at a time — name, class, exam, mobile, city. Each step slides in with its own
   icon; a class / exam tile moves on by itself; the last step ends with a tick and the store rises in. Filled in from
   the student app on this phone when it is signed in (same number), so it is mostly tapping Continue. ---------- */
const CLS=['Class 9','Class 10','Class 11','Class 12','Dropper'];
const CLSD={'Class 9':['9','Foundation'],'Class 10':['10','Boards year'],'Class 11':['11','Starting the race'],'Class 12':['12','Final year'],'Dropper':['D','Repeat year']};
const CITIES=['Delhi','Mumbai','Kota','Jaipur','Lucknow','Patna','Indore','Bhopal','Pune','Hyderabad','Kolkata','Chandigarh'];
const GS={st:0,d:{name:'',mobile:'',cls:'',exam:'',city:'',ok:false},busy:0};   // ok = the privacy / age box on the mobile step (DPDP Act 2023)
// the order of the steps: name, class, exam, then mobile and city. [key, icon, heading, line under it]
const GSTEPS=[['name','user','Let’s start with your name','We will greet you with it and print it on your order.'],
  ['cls','books','Which class are you in?','Tap one — it moves on by itself.'],
  ['exam','target','What are you preparing for?','You will see the test series made for this exam.'],
  ['mobile','phone','Your mobile number','Your test series is unlocked on this number. No OTP, no email.'],
  ['city','pin','Which city are you from?','Helps us plan live tests and local help.']];
const gsK=()=>GSTEPS[GS.st][0];
function gsFill(){   // the student app on this phone, if signed in: its name, number, class, exam and city
  try{const a=LSg('cbt_auth',null),mob=a&&String(a.mobile||'').replace(/\D/g,'').slice(-10);if(!mob)return;
    const p=LSg('cbt_pf_'+mob,{})||{},d=GS.d;d.name=d.name||String(p.name||a.name||'').trim().slice(0,60);d.mobile=d.mobile||mob;
    d.cls=d.cls||(CLS.includes(p.cls)?p.cls:'');const e=String(p.exam||'').toLowerCase();d.exam=d.exam||(CN[e]?e:'');d.city=d.city||String(p.city||'').trim().slice(0,40)}catch(_){}}
function gsTile(k,v,big,t,sm,i){const on=GS.d[k]===v;return `<button type="button" class="gs-t${on?' on':''}" role="radio" aria-checked="${on}" data-gpick="${k}" data-v="${esc(v)}" style="--i:${i}">${big}<b>${esc(t)}</b><small>${esc(sm)}</small>${I('check','ck')}</button>`}
function gsBody(){const d=GS.d;
  const k=gsK();
  if(k==='name')return `<div class="inp-wrap gs-in">${I('user')}<input class="inp" id="gn" autocomplete="name" maxlength="60" placeholder="e.g. Rahul Sharma" value="${esc(d.name)}" aria-label="Full name"></div>`;
  if(k==='mobile')return `<div class="inp-wrap gs-in gs-mob"><span class="gs-cc">+91</span><input class="inp" id="gm" type="tel" inputmode="numeric" maxlength="14" autocomplete="tel" placeholder="10-digit mobile number" value="${esc(d.mobile)}" aria-label="Mobile number"></div>
    <p class="gs-note">We use your name, mobile number, class and city only to unlock your test series and run your account. We never sell your data.</p>
    <label class="gs-ok"><input type="checkbox" id="gok"${d.ok?' checked':''}><span>I agree to the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="terms.html" target="_blank" rel="noopener">Terms</a>. I am 18 or older, or my parent / guardian knows I am using this and agrees.</span></label>`;
  if(k==='cls')return `<div class="gs-tiles cls" role="radiogroup" aria-label="Your class">${CLS.map((c,i)=>gsTile('cls',c,`<span class="gs-n">${CLSD[c][0]}</span>`,c,CLSD[c][1],i)).join('')}</div>`;
  if(k==='exam')return `<div class="gs-tiles" role="radiogroup" aria-label="Your exam">${CRSL.map(([k,ic,t],i)=>gsTile('exam',k,`<i class="gs-ic">${I(ic)}</i>`,CN[k],t,i)).join('')}</div>`;
  return `<div class="inp-wrap gs-in">${I('pin')}<input class="inp" id="gcity" autocomplete="address-level2" maxlength="40" placeholder="Type your city" value="${esc(d.city)}" aria-label="City" list="gcities"></div><datalist id="gcities">${CITIES.map(c=>`<option value="${c}">`).join('')}</datalist>
    <div class="gs-chips">${CITIES.slice(0,8).map((c,i)=>`<button type="button" class="chip${d.city===c?' on':''}" data-gcity="${c}" style="--i:${i}">${c}</button>`).join('')}</div>`}
function gsDraw(dir){
  const st=$('#gstage');if(!st)return;const [,ic,t,sub]=GSTEPS[GS.st],n=GSTEPS.length;
  st.innerHTML=`<div class="gs-step ${RM?'':dir||''}"><span class="gs-art">${I(ic)}</span><h3 class="gs-h">${GS.st===0?`Welcome to <span>${esc(CFG.SITE_NAME||'Aspiron Education')}</span>`:esc(t)}</h3><p class="gs-s">${GS.st===0?'Tell us a little about you, one step at a time. You will not be asked again.':esc(sub)}</p>${GS.st===0?`<p class="gs-q">${esc(t)}</p>`:''}${gsBody()}</div>`;
  $('#gcnt').textContent=`Step ${GS.st+1} of ${n}`;$('#gbar').style.width=((GS.st+1)/n*100)+'%';
  $('#gback').hidden=!GS.st;
  $('#ggo').innerHTML=GS.st===n-1?`Open the store ${I('next')}`:`Continue ${I('next')}`;
  $('#ger').textContent='';
  const f=st.querySelector('input');if(f&&(GS.st||matchMedia('(hover:hover)').matches))setTimeout(()=>{try{f.focus({preventScroll:true})}catch(_){}},RM?0:260);
}
// keep what was typed when moving between steps
function gsRead(){const d=GS.d,v=q=>{const e=$(q);return e?e.value:null};
  const n=v('#gn');if(n!=null)d.name=n.trim().replace(/\s+/g,' ').slice(0,60);
  const m=v('#gm');if(m!=null)d.mobile=m.replace(/\D/g,'').slice(-10);
  const ck=$('#gok');if(ck)d.ok=ck.checked;
  const c=v('#gcity');if(c!=null)d.city=c.trim().replace(/\s+/g,' ').slice(0,40)}
function gsBad(){const d=GS.d;return {name:d.name.length<2?'Please enter your name.':'',
  mobile:!/^[6-9]\d{9}$/.test(d.mobile)?'Please enter a valid 10-digit mobile number.':d.ok?'':'Please tick the box to agree and continue.',cls:d.cls?'':'Please choose your class.',
  exam:CN[d.exam]?'':'Please choose your exam — NEET, JEE, CBSE or CUET.',city:d.city.length<2?'Please enter your city.':''}[gsK()]}
function gateGo(){
  if(GS.busy)return;gsRead();const bad=gsBad();
  if(bad){$('#ger').textContent=bad;shake($('#gate .lg-card'));return}
  if(GS.st<GSTEPS.length-1){GS.st++;gsDraw('fwd');return}
  const g=$('#gate');if(g.classList.contains('out'))return;GS.busy=1;
  const d=GS.d,st=$('#gstage');
  // the finish: a tick and a hello, then the store comes up
  st.innerHTML=`<div class="gs-step gs-fin"><span class="gs-ring">${I('check')}</span><h3 class="gs-h">Welcome, ${esc(d.name.split(' ')[0])}!</h3><p class="gs-s">${esc(CN[d.exam])} · ${esc(d.cls)} · ${esc(d.city)}</p></div>`;
  $('#gbar').style.width='100%';$('#gback').hidden=true;$('#ggo').disabled=true;
  setTimeout(()=>{g.classList.add('out');setTimeout(()=>{meSave(d.name,d.mobile,d.exam,{cls:d.cls,city:d.city});g.classList.remove('out');$('#ggo').disabled=false;GS.busy=0;appIn();jump()},RM?0:420)},RM?150:1100);
}
function gateBack(){if(GS.busy||!GS.st)return;gsRead();GS.st--;gsDraw('bwd')}
function gatePick(t){const k=t.dataset.gpick;GS.d[k]=t.dataset.v;$('#ger').textContent='';
  t.parentNode.querySelectorAll('[data-gpick]').forEach(b=>{const on=b===t;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)});
  const at=GS.st;setTimeout(()=>{if(GS.st===at&&!GS.busy)gateGo()},RM?0:430)}
function gateStart(){GS.st=0;GS.busy=0;GS.d={name:'',mobile:'',cls:'',exam:'',city:'',ok:false};gsFill();gsDraw('')}
// the store behind the welcome screen: closed to taps until the student is known, then it rises in
function appIn(){
  $$('.app,.dock').forEach(e=>e.inert=false);
  requestAnimationFrame(()=>{navUi();railsInit()});
  if(RM)return;document.body.classList.add('boot');setTimeout(()=>document.body.classList.remove('boot'),1200);
}
/* ---------- course = the exam: NEET, JEE, CBSE or CUET (welcome screen, or Settings → Profile & settings). A series
   set to one exam in the admin panel shows only for it; a series with no course shows for everyone. ---------- */
const CN={neet:'NEET',jee:'JEE',cbse:'CBSE',cuet:'CUET'},other=c=>c==='neet'?'jee':'neet';
const meLine=m=>[CN[course()],m.cls,m.city].filter(Boolean).join(' · ')||m.mobile;
let CRS='';   // the course for this visit if the phone does not allow saving
const course=()=>{const m=ME(),c=(m&&m.course)||CRS;return CN[c]?c:'neet'};
const forC=(x,c)=>!x.course||x.course===(c||course());
const gcPick=box=>{const b=$(box+' [data-gc][aria-checked=true]');return b?b.dataset.gc:''};
const CRSL=[['neet','steth','Medical'],['jee','atom','Engineering'],['cbse','books','Board exams'],['cuet','target','University entrance']];
const crsIc=c=>(CRSL.find(x=>x[0]===c)||CRSL[0])[1];
// the two course tiles: in a form (a = 'gc', saved with the form) or on Profile (a = 'course', switches at once)
const crsHtml=(c,a,lid)=>`<div class="crs" role="radiogroup" aria-labelledby="${lid}">${CRSL.map(([k,i,t])=>`<button type="button" class="crsb" role="radio" aria-checked="${k===c}" data-${a}="${k}"><i>${I(i)}</i><span><b>${CN[k]}</b><small>${t}</small></span>${I('check','ck')}</button>`).join('')}</div>`;
function courseUi(){
  const c=course();document.documentElement.dataset.course=c;
  $$('[role=radio][data-course]').forEach(b=>b.setAttribute('aria-checked',b.dataset.course===c));
  $$('[data-cname]').forEach(e=>e.textContent=CN[c]);
  const q=$('#q');if(q){q.placeholder=`Search ${CN[c]} test series`;q.setAttribute('aria-label',`Search ${CN[c]} test series`)}
  const s=$('#mesub'),m=ME();if(s&&m)s.textContent=meLine(m);
}
function setCourse(c){
  if(!CN[c])return;const was=course();CRS=c;
  const m=ME();if(m&&m.course!==c){MEM=Object.assign({},m,{course:c});LSs('store_me',MEM)}
  if(c===was)return courseUi();
  courseGo(1);if(VW==='me'||VW==='help')toast(`Showing ${CN[c]} test series`,crsIc(c));
}
// the course changed: redraw the series, the search and the reviews for it
// fade = the student changed the course: the old list fades out first
function courseGo(fade){
  courseUi();
  const l=$('#list'),f=fade&&l&&ST.items.length&&!RM&&VW==='home',run=()=>{if(l)l.classList.remove('fade');draw(true);rvAllDraw();if(VW==='search')sDraw();if(VW==='me')meDraw()};
  if(f){l.classList.add('fade');setTimeout(run,170)}else run();
  if(VW==='home'&&scrollY>240)scrollTo({top:0,behavior:RM?'auto':'smooth'});
}
let AFTER=null;
const fld=(id,lab,ic,attrs)=>`<div class="fld"><label for="${id}">${lab}</label><div class="inp-wrap">${I(ic)}<input class="inp" id="${id}" ${attrs}></div></div>`;
// edit name / mobile (Profile, or "change" on the payment step); then = what to do after saving
// signed in to the student app on this phone with this same number: the number is the account's, and is changed only in the app
const meLock=()=>{const m=ME();return m&&appAuth(m.mobile)?m.mobile:''};
function meSheet(then){
  const m=ME()||{},lk=meLock();AFTER=then||null;
  ovSet(modal({t:'Your details',s:'Your series is unlocked on this mobile number.',cls:'narrow',
   body:`${fld('sn','Full name','user',`autocomplete="name" maxlength="60" value="${esc(m.name||'')}" placeholder="e.g. Rahul Sharma"`)}
    ${fld('sm','Mobile number','phone',`type="tel" inputmode="numeric" maxlength="14" autocomplete="tel" value="${esc(m.mobile||'')}" placeholder="10-digit mobile number"${lk?' readonly aria-describedby="smh"':''}`)}
    ${lk?`<p class="sm faint" id="smh" style="margin:6px 0 14px">${I('lock')} This is your account number. To change it: student app → Profile → Mobile number → Change.</p>`:''}
    ${then?'':`<div class="fld"><span class="lbl" id="mkl">Your class</span><div class="chips wrap mcls" role="radiogroup" aria-labelledby="mkl">${CLS.map(c=>`<button type="button" class="chip" role="radio" aria-checked="${m.cls===c}" data-mcls="${c}">${c}</button>`).join('')}</div></div>
    <div class="fld"><span class="lbl" id="mcl">Your exam</span>${crsHtml(course(),'gc','mcl')}</div>
    ${fld('sc','City','pin',`autocomplete="address-level2" maxlength="40" value="${esc(m.city||'')}" placeholder="Your city"`)}`}<div class="err" id="er" role="alert"></div>`,
   foot:`<button class="btn pri lg block" id="go" data-mesave>${then?`Save &amp; continue ${I('next')}`:`${I('check')}Save`}</button>`}));
}
const then0=()=>!!AFTER;
function meSaveGo(){
  const [n,m0]=meRead('#sn','#sm'),m=meLock()||m0,bad=meCheck(n,m);
  if(bad){$('#er').textContent=bad;shake($('.ov .modal'));return}
  const kb=$('.ov [data-mcls][aria-checked=true]'),ci=$('#sc');
  meSave(n,m,gcPick('.ov'),then0()?null:{cls:kb?kb.dataset.mcls:'',city:ci?ci.value:''});const a=AFTER;AFTER=null;
  if(a)a();else{closeSheet();toast('Details saved')}
}

/* ---------- pages: Home · Search · Reviews · Help · Profile. Home is the first history entry; another page goes on
   top of it (one entry), so the phone's Back button comes back to Home. ---------- */
const VIEWS={home:'Home',books:'Books & PDFs',orders:'My orders',search:'Search',reviews:'Reviews',help:'Help',me:'Profile & settings',refer:'Refer & earn'},VK=Object.keys(VIEWS);
const DK=()=>[...$$('.dock a[data-go]')].filter(a=>!a.hidden).map(a=>a.dataset.go);   // the phone's menu bar, in order (Books goes when it is off)
let VW='',VH=false;const VS={};   // the page shown; VH = it has its own history entry; VS = where each page was scrolled to
const vHash=()=>{const m=location.hash.match(/^#\/(\w+)/);return m&&VIEWS[m[1]]?m[1]:'home'};
function go(v,focus){
  if(!VIEWS[v])return;if(v==='books'&&!bkReach())v='home';
  if(v===VW){if(v==='search'&&focus)qFocus();else scrollTo({top:0,behavior:RM?'auto':'smooth'});return}
  if(v==='home'){if(VH){history.back();return}history.replaceState(null,'',location.pathname+location.search)}
  else{try{history[VW==='home'?'pushState':'replaceState']({v:1},'','#/'+v)}catch(_){}if(VW==='home')VH=true}
  show(v);
  if(v==='search'&&(focus||matchMedia('(hover:hover)').matches))qFocus();
}
function show(v){
  const was=VW,el=$('#v-'+v);if(!el)return;tipClose();
  if(was)VS[was]=scrollY;
  $$('.view').forEach(o=>{if(o!==el){o.hidden=true;o.classList.remove('vin')}});
  VW=v;document.body.dataset.v=v;el.hidden=false;
  // the new page slides in from the side of the menu item that was tapped
  if(was&&!RM){el.style.setProperty('--dx',Math.sign(VK.indexOf(v)-VK.indexOf(was))*22+'px');el.classList.remove('vin');void el.offsetWidth;el.classList.add('vin')}
  $('#crumb').textContent=VIEWS[v];
  document.title=(v==='home'?'Store':VIEWS[v]+' · Store')+' · '+(CFG.SITE_NAME||'Aspiron Education');
  navUi();
  if(v==='search')sDraw();else if(v==='me')meDraw();else if(v==='refer')rfDraw(true);else if(v==='books'){bkDraw();if(LOADED===1)bkAuto()}else if(v==='orders'){ordDraw();if(LOADED===1)bkAuto()}
  scrollTo(0,v==='home'?VS.home||0:0);
  if(v==='home')requestAnimationFrame(railsInit);
}
// the open page in the menu: the highlight slides to it
function navUi(){
  $$('.ni[data-go],.me[data-go],.dock [data-go]').forEach(a=>{const on=a.dataset.go===VW;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  const n=$('.nav .ni.on'),ind=$('.nav .ind');
  if(ind){ind.classList.toggle('on',!!n);if(n)ind.style.setProperty('--y',n.offsetTop+'px')}
  const dk=$('.dock'),k=DK().indexOf(VW==='refer'?'me':VW);if(dk){dk.style.setProperty('--n',[...$$('.dock>a')].filter(a=>!a.hidden).length);dk.style.setProperty('--k',Math.max(0,k));dk.classList.toggle('noind',k<0)}
  $$('.dock [data-go=me]').forEach(a=>a.classList.toggle('on',VW==='me'||VW==='refer'));
}
function qFocus(){const q=$('#q');if(q)q.focus({preventScroll:true})}
// a link straight to a page (#/reviews …) or a series (#x=…): Home goes under it, so Back comes to Home instead of leaving
function under(st,hash){try{history.replaceState(null,'',location.pathname+location.search);history.pushState(st,'',hash);if(st.v)VH=true;else XH=true}catch(_){}}

// v116: the store lists are kept on this phone for 10 minutes (the light list has no pictures; pictures are kept by
// media.js per version), so opening the store again does not download everything again. Prices that are paid are
// always the server's (the order's amount), never this copy. ?fresh in the address, or a change saved in the admin
// on this phone, loads them new at once.
const SC_KEY='store_cache3',SC_TTL=600000;   // v139: a new name, as the 4th list is now the free gifts (it was a coupon list nobody read)
async function storeLists(){
  const c=LSg(SC_KEY,null),fresh=/[?&]fresh\b/.test(location.search);
  let d=c&&Array.isArray(c.d)&&c.d.length===5&&!fresh&&Date.now()-c.t<SC_TTL&&c.t<=Date.now()?c.d:null;
  if(!d){
    d=await Promise.all([window.cbtLite?cbtLite.storeData(rpc):rpc('cbt_store'),rpc('cbt_store_langs'),rpc('cbt_store_offers'),rpc('cbt_store_gifts'),rpc('cbt_promo_codes_on')]);
    if(d[3]&&d[3].error==='missing')d[3]={ok:true,items:[]};   // supabase_v139 not run yet: no gifts, and the copy is still kept
    LSd('store_cache2');
    if(d.every(x=>x&&x.ok)&&d[0].lite)LSs(SC_KEY,{t:Date.now(),d});else LSd(SC_KEY);
  }
  if(d[0]&&d[0].ok&&window.cbtLite)await cbtLite.fill(rpc,'store',d[0].items,'image');
  return d;
}
async function load(){
  const nm=CFG.SITE_NAME||'Aspiron Education';$$('[data-sname]').forEach(e=>e.textContent=nm);
  const [r,lg,of,gf,pc]=await storeLists();
  PCN=!!(pc&&pc.ok&&pc.on);
  GIFTS={};GFOK=!!(gf&&gf.ok);if(gf&&gf.ok)(gf.items||[]).forEach(g=>GIFTS[g.item]=g);
  if(of&&of.ok)CPN=of.coupons!==false;
  if(lg&&lg.ok)LANGS=new Set((lg.items||[]).map(String));
  if(!r.ok){
    LOADED=-1;$('#stage').hidden=true;
    $('#list').innerHTML=emptyHtml(r.error==='network'?'alert':'rocket',r.error==='network'?'No internet':'Store is opening soon',r.error==='network'?'Check your connection and refresh.':'Please check back in a little while.',r.error==='network'?'bad':'gold');
    sDraw();rvAllDraw();bkDraw();return;
  }
  ST=r;ST.items=ST.items||[];ST.settings=ST.settings||{};LOADED=1;
  bkOpts(r);supportUi();
  if(ST.settings.payee)$$('[data-payee]').forEach(e=>e.textContent=ST.settings.payee);
  if(!ST.items.length){$('#stage').hidden=true;$('#list').innerHTML=emptyHtml('rocket','New test series coming soon','Please check back in a little while.','gold');sDraw();rvAllDraw();bkDraw();return}
  draw(true);if(VW==='search')sDraw();if(VW==='me')meDraw();if(VW==='books'){bkDraw();bkAuto()}if(VW==='orders'){ordDraw();bkAuto()}
  loadSch();loadRv();loadXp();
  if(ME()){liveCheck();jump();rfJoin();sentCheck();paidAgain(lastOrd())}
}
const emptyHtml=(ic,t,p,k,more)=>`<div class="card empty ${k||''}"><div class="e-ic">${I(ic)}</div><h4>${t}</h4><p>${p}</p>${more||''}</div>`;
// a shared link (#p=…) shows that series on Home (or opens it, if it is not there); an Explore link (#x=…) opens its page
function jump(){
  // from the student app's Buy now (#b=…): straight to the payment of that series, for the app's own number
  const b=location.hash.match(/(?:^#|&)b=([0-9a-f-]{36})/);
  if(b&&ST.items.some(i=>i.id===b[1])){history.replaceState(history.state,'',location.pathname+location.search);return buy(b[1])}
  const x=location.hash.match(/x=([0-9a-f-]{36})/);
  if(x&&ST.items.some(i=>i.id===x[1])){if(!history.state)under({xp:1},'#x='+x[1]);return explore(x[1])}
  const h=location.hash.match(/p=([0-9a-f-]{36})/);if(!h||!ST.items.some(i=>i.id===h[1]))return;
  const c=document.getElementById('p_'+h[1]);if(!c)return explore(h[1]);
  c.classList.add('hl');setTimeout(()=>c.scrollIntoView({behavior:RM?'auto':'smooth',block:'center',inline:'center'}),250);
}

/* ---------- Home: greeting, three numbers, then the course's series, one row per section, left to right ---------- */
function greet(){const h=new Date().getHours();return h>=5&&h<12?'Good morning':h>=12&&h<17?'Good afternoon':'Good evening'}
function hero(){
  const c=course(),m=ME(),n=SER().filter(x=>forC(x,c)).length;
  $('#hey').textContent=m?`${greet()}, ${m.name.split(' ')[0]}`:`${CN[c]} test series`;
  const h=$('#hh'),t=`Pick your ${CN[c]} test series`;
  if(h.dataset.t!==t){h.dataset.t=t;h.setAttribute('aria-label',t);h.innerHTML=t.split(' ').map((w,i)=>`<span class="w" aria-hidden="true"><span style="--i:${i}">${esc(w)}</span></span>`).join(' ')}
}
/* ---------- the 3D stage (v133): the course's top three series as covers standing in space. The front one is big;
   the other two lean back on each side. Swipe or tap a side cover to bring it forward; on a computer the stack tilts
   towards the mouse. It turns by itself every few seconds while nobody touches it (never with reduced motion). ---------- */
let STG={ids:[],f:0,t:0,idle:0,swiped:0};
function stageItems(){
  const c=course(),G=groups(SER().filter(x=>forC(x,c))).flatMap(g=>g.items);
  return G.filter(x=>okImg(x.image)).concat(G.filter(x=>!okImg(x.image))).slice(0,3);
}
function stage(anim){
  const box=$('#stage');if(!box||LOADED!==1)return;
  const L=stageItems();
  if(!L.length){box.hidden=true;STG.ids=[];clearInterval(STG.t);return}
  const ids=L.map(x=>x.id);
  if(!anim&&ids.join()===STG.ids.join()&&box.querySelector('.stc[data-stg]'))return stagePlate();
  STG.ids=ids;STG.f=0;box.hidden=false;
  box.innerHTML=`<div class="stg" role="group" aria-roledescription="carousel" aria-label="Top test series"><div class="stk">${L.map((x,i)=>`<button type="button" class="stc" data-stg="${i}" aria-label="${esc(x.title)}">${mediaHtml(x)}<i class="stg-sh" aria-hidden="true"></i></button>`).join('')}</div><i class="stg-fl" aria-hidden="true"></i></div>
   <div class="stp"><div class="stp-t"><b id="stpn"></b><span id="stpp"></span></div><button class="btn pri" id="stpx" data-explore="">${I('compass')}Explore</button></div>
   ${L.length>1?`<div class="sdots">${L.map((x,i)=>`<button type="button" data-stg="${i}" aria-label="Show ${esc(x.title)}"></button>`).join('')}</div>`:''}`;
  stagePos();stagePlate();
  if(anim&&!RM){box.classList.remove('in');requestAnimationFrame(()=>requestAnimationFrame(()=>box.classList.add('in')))}else box.classList.add('in');
  stageAuto();
}
// which place each cover stands in: 0 = front, 1 = right, 2 = left
function stagePos(){
  const n=STG.ids.length;
  $$('#stage .stc').forEach((b,i)=>{const p=(i-STG.f+n)%n;b.dataset.pos=p;b.tabIndex=p?-1:0;b.setAttribute('aria-hidden',p?'true':'false')});
  $$('#stage .sdots [data-stg]').forEach((b,i)=>b.setAttribute('aria-current',i===STG.f?'true':'false'));
}
function stagePlate(){
  const x=ST.items.find(i=>i.id===STG.ids[STG.f]);if(!x)return;
  const n=$('#stpn'),p=$('#stpp'),b=$('#stpx'),pl=$('#stage .stp');if(!n)return;
  const set=()=>{n.textContent=x.title;p.innerHTML=`<b>${prT(x)}</b>${offPct(x)?`<s>${inr(x.mrp)}</s>`:''}`;b.dataset.explore=x.id;b.setAttribute('aria-label',`Explore ${x.title}`)};
  if(RM||!n.textContent){set();return}
  pl.classList.add('sw');setTimeout(()=>{set();pl.classList.remove('sw')},180);
}
function stageTo(i){
  const n=STG.ids.length;if(!n)return;i=((i%n)+n)%n;if(i===STG.f)return;
  STG.f=i;stagePos();stagePlate();
}
// turns by itself only while Home is open, the stage is on screen, the tab is visible and nobody touched it for 8 s
function stageAuto(){
  clearInterval(STG.t);if(RM||STG.ids.length<2)return;
  STG.t=setInterval(()=>{
    const b=$('#stage');if(!b||VW!=='home'||document.hidden||Date.now()-STG.idle<8000||b.matches(':hover'))return;
    const r=b.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)return;
    stageTo(STG.f+1);
  },4800);
}
{ // tilt towards the mouse; with a finger the stack leans as it is dragged, and a swipe turns it
  let sx=null,sy=0;
  const box=()=>$('#stage .stg'),flat=g=>{if(g){g.classList.remove('drag');['--rx','--ry','--dx'].forEach(k=>g.style.removeProperty(k))}};
  document.addEventListener('pointermove',e=>{
    const g=box();if(!g||RM)return;
    if(e.pointerType==='mouse'){const r=g.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){if(g.style.getPropertyValue('--ry'))flat(g);return}
      g.style.setProperty('--ry',(((e.clientX-r.left)/r.width-.5)*16).toFixed(2)+'deg');g.style.setProperty('--rx',(-((e.clientY-r.top)/r.height-.5)*10).toFixed(2)+'deg');return}
    if(sx===null)return;const dx=e.clientX-sx;g.classList.add('drag');g.style.setProperty('--dx',(dx*.35).toFixed(1)+'px');g.style.setProperty('--ry',Math.max(-16,Math.min(16,dx/7)).toFixed(2)+'deg');
  },{passive:true});
  document.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'&&e.target.closest('#stage .stg')){sx=e.clientX;sy=e.clientY;STG.idle=Date.now()}},{passive:true});
  document.addEventListener('pointerup',e=>{if(sx===null)return;const dx=e.clientX-sx;sx=null;flat(box());
    if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(e.clientY-sy)){STG.swiped=Date.now();stageTo(STG.f+(dx<0?1:-1))}},{passive:true});
  document.addEventListener('pointercancel',()=>{sx=null;flat(box())},{passive:true});
}
// the jump chips under the hero: one per section of the course (the "batches" set in the admin panel), then Books, Reviews
function bjump(){
  const nav=$('#bjump');if(!nav)return;
  if(LOADED!==1){nav.hidden=true;return}
  const c=course(),G=groups(SER().filter(x=>forC(x,c))),C=G.map((g,k)=>[`s-${k}`,g.name?secIco(g.name):'spark',g.name||'All test series',g.items.length]);
  if(BOOKS().length)C.push(['s-books','bookopen','Books',BOOKS().length]);
  const r=rvStat();if(r.count&&!$('#rvhome').hidden)C.push(['rvhome','star','Reviews',r.count]);
  if(C.length<2){nav.hidden=true;nav.innerHTML='';return}
  nav.hidden=false;
  nav.innerHTML=C.map(([id,ic,l,n],i)=>`<button type="button" class="bj" data-jump="${id}" style="--i:${i}">${I(ic)}<span>${esc(l)}</span><em>${Number(n)||0}</em></button>`).join('');
}
function draw(anim){
  const A=ST.items||[];if(!A.length)return;
  const c=course(),L=SER().filter(x=>forC(x,c)),box=$('#list');
  OWNS=ownSet();banDraw();hero();stage(anim);
  box.classList.toggle('noanim',!anim);
  box.innerHTML=SER().length||!BOOKS().length?secsHtml(L,c):'';
  bkHome(anim);bjump();
  railsInit();
}
// sections in the order set in the admin panel (Store setup ↑ ↓), then any others; series without a section last
const SECI=[[/full|complete|mock|grand|all india/i,'layers'],[/subject/i,'books'],[/chapter|unit/i,'bookopen'],[/topic/i,'target'],[/pyq|previous|past/i,'file'],[/crash|revision|rapid|short/i,'zap'],[/free|demo/i,'gift']];
const secIco=n=>(SECI.find(([r])=>r.test(n))||[0,'spark'])[1];
const SECK=['pri','gold','vio','info','ok','bad'];
// the section's name as written in the admin panel (a series may have it in other capitals)
const secOf=x=>String(x.section||(isBook(x)?'Books & PDFs':'')).trim();
const secName=x=>{const n=secOf(x),k=n.toLowerCase();return (ST.settings.sections||[]).map(s=>String(s).trim()).find(s=>s.toLowerCase()===k)||n};
function groups(L){
  const S=(ST.settings.sections||[]).map(x=>String(x).trim()).filter(Boolean),ord=S.map(x=>x.toLowerCase()),G=new Map();
  for(const x of L){const n=secOf(x),k=n.toLowerCase();if(!G.has(k))G.set(k,{k,name:S[ord.indexOf(k)]||n,items:[]});G.get(k).items.push(x)}
  const rank=k=>k?(ord.includes(k)?ord.indexOf(k):1e6):2e6;
  return [...G.values()].map((g,i)=>Object.assign(g,{i})).sort((a,b)=>rank(a.k)-rank(b.k)||a.i-b.i);
}
function secsHtml(L,c){
  if(!L.length){const o=other(c),n=SER().filter(x=>forC(x,o)).length;
    return emptyHtml('rocket',`${CN[c]} test series are coming soon`,'Please check back in a little while.','gold',n?`<button class="btn pri" data-course="${o}">See ${CN[o]} test series ${I('next')}</button>`:'')}
  const G=groups(L);
  return G.map((g,k)=>{const nm=g.name||(G.length>1?'More test series':'All test series');
    return `<section class="sec" id="s-${k}" aria-label="${esc(nm)}" style="--s:${k}"><div class="sech"><span class="secic ${SECK[k%SECK.length]}" aria-hidden="true">${I(g.name?secIco(g.name):'spark')}</span><div class="grow"><h2>${esc(nm)}</h2><span class="secn">${g.items.length} test series</span></div>
     <button class="lnk" data-all aria-expanded="false" hidden><span>See all</span>${I('cr')}</button><span class="rarr" hidden><button class="ibtn line sm" data-rl="-1" aria-label="Previous">${I('cl')}</button><button class="ibtn line sm" data-rl="1" aria-label="Next">${I('cr')}</button></span></div>
     <div class="rail">${g.items.map(cardHtml).join('')}</div></section>`}).join('');
}
// "See all" and the ‹ › buttons only when a row has more than fits
function railsInit(){
  $$('#list .sec,#bkhome .sec').forEach(s=>{
    const r=s.querySelector('.rail');if(!r.clientWidth)return;   // Home is hidden: checked again when it shows
    const all=s.classList.contains('all'),over=r.scrollWidth>r.clientWidth+4,a=s.querySelector('[data-all]'),ar=s.querySelector('.rarr');
    if(a)a.hidden=!over&&!all;if(ar)ar.hidden=!over||all;railArrows(r);
  });
}
function railArrows(r){const b=r.parentNode.querySelectorAll('[data-rl]');if(b.length===2){b[0].disabled=r.scrollLeft<8;b[1].disabled=r.scrollLeft+r.clientWidth>r.scrollWidth-8}}
const okImg=u=>/^(data:image\/|https:\/\/)/.test(u||'');
const offPct=x=>x.mrp&&x.mrp>x.price?Math.round((1-x.price/x.mrp)*100):0;
const colOf=x=>COLORS.includes(x.color)?x.color:'blue';
function mediaHtml(x){
  return okImg(x.image)?`<img src="${esc(x.image)}" alt="${esc(x.title)}" loading="lazy">`
    :`<div class="phc c-${colOf(x)}"><small>${esc((CFG.SITE_NAME||'Test series').toUpperCase())}</small><b>${esc(x.title)}</b>${I('target','phi')}</div>`;
}
function priceHtml(x,short){
  const off=offPct(x);return `<div class="pr"><b>${prT(x)}</b>${off?`<s>${inr(x.mrp)}</s><span class="pill ok">Save ${inr(x.mrp-x.price)}${short?'':` · ${off}% off`}</span>`:''}</div>`;
}
// a card (v132, clean): photo (with the medium on it), name + ⓘ (the short description), rating, price, then Explore now and
// Buy now side by side in one line. Everything else is on the Explore page.
const scLang=x=>LANGS.has(x.id)?`<span class="sc-lg">${I('globe')}English + हिंदी</span>`:'';
// sr = the name is drawn on the picture (no photo): then the ⓘ sits at the end of the price line instead
const scTitle=(x,sr)=>`<div class="sc-tr"><h3 class="sc-t${sr?' sr':''}">${esc(x.title)}</h3></div>`;
function cardHtml(x,i){
  const off=offPct(x),ph=!okImg(x.image),bdg=x.badge||(x.buy_on===false?'Coming soon':'');
  return `<article class="sc" id="p_${esc(x.id)}" style="--i:${Math.min(i||0,7)}"><div class="sc-m${ph?' isph':''}" data-view="${esc(x.id)}">${bdg?`<span class="tag${x.buy_on===false&&!x.badge?' soon':''}">${esc(bdg)}</span>`:''}${mediaHtml(x)}${scLang(x)}</div>
   <div class="sc-b tipbox">${scTitle(x,ph)}<div class="rlw" data-rline="${esc(x.id)}">${rLine(x.id)}</div>
   <div class="sc-pr">${OWNS.has(x.id)?`<span class="sc-own">${I('check')}Already yours</span>`:priceHtml(x,1)}</div>${giftTag(x)}
   <div class="sc-a"><button class="btn line" data-explore="${esc(x.id)}">${I('compass')}Explore now</button>${buyBtn(x,1)}</div></div></article>`;
}
// Buy now, or — for a series not launched yet (Buy now off in the admin panel) — "Coming soon · Notify me". short = on a card
function buyBtn(x,short){
  if(OWNS.has(x.id))return `<a class="btn okb block" href="${isBook(x)?'#/books':'./'}"${isBook(x)?' data-okbooks':''}>${I('check')}${short?'Bought':'Bought · open'}</a>`;
  if(isFreeEnrol(x))return `<button class="btn pri block" data-enrol="${esc(x.id)}">${I('bag')}Enrol free</button>`;
  if(x.buy_on!==false)return `<button class="btn pri block" data-buy="${esc(x.id)}">${I('bag')}${short?'Buy now':`Buy now · ${inr(x.price)}`}</button>`;
  // coming soon with Pre-booking on in the admin panel (v54): pay now, the same checkout as Buy now
  if(x.prebook===true)return `<button class="btn pri block" data-buy="${esc(x.id)}">${I('bag')}${short?'Pre-book':`Pre-book · ${inr(x.price)}`}</button>`;
  const m=ME(),done=!!m&&LSg('store_notify',{})[x.id]===m.mobile;
  return `<button class="btn ${done?'okb':'goldl'} block" data-soon="${esc(x.id)}"${short?' data-k="1"':''}>${done?`${I('ok')}${short?'Notified':'You will be notified'}`:`${I('bell')}${short?'Notify me':'Coming soon · Notify me'}`}</button>`;
}


/* ---------- Books & PDFs: sample papers in the board format (Class 10 / 12). A book card has a book cover (the admin's
   photo, or a drawn cover with board, class, subject and number of papers); "Free sample" opens its sample pages. ---------- */
const BCLS={'9':'Class 9','10':'Class 10','11':'Class 11','12':'Class 12'};
const BLANG={en:'English',hi:'हिंदी',both:'English + हिंदी'};
const bkMeta=x=>{const b=BKD(x);return [b.cls?BCLS[b.cls]:'',b.subject,b.papers?plural(b.papers,'paper'):'',b.format==='print'?'Printed book':'PDF'].filter(Boolean)};
const bkSample=x=>((XD[x.id]||{}).demos||[]).some(d=>d.size>0);
function bookCover(x,big){
  if(okImg(x.image))return `<div class="bkc img${big?' big':''}"><img src="${esc(x.image)}" alt="${esc(x.title)}" loading="lazy"></div>`;
  const b=BKD(x),pr=b.format==='print';
  return `<div class="bkc c-${colOf(x)}${big?' big':''}" aria-hidden="true"><i class="bk-sp"></i><div class="bk-in"><small>${esc(String(b.board||'CBSE').toUpperCase())}${b.cls?` · CLASS ${esc(b.cls)}`:''}</small><b>${esc(b.subject||x.title)}</b><span class="bk-rb">${b.papers?`${Number(b.papers)||0} Sample Papers`:'Sample Papers'}</span>${b.solved?'<span class="bk-sl">with solutions</span>':''}<em>${esc(CFG.SITE_NAME||'Aspiron Education')}</em></div><span class="bk-fmt">${I(pr?'books':'file')}${pr?'Print':'PDF'}</span></div>`;
}
function bookCard(x,i){
  const off=offPct(x),bdg=x.badge||(x.buy_on===false?'Coming soon':''),hs=bkSample(x);
  return `<article class="sc bk" id="p_${esc(x.id)}" style="--i:${Math.min(i||0,7)}"><div class="sc-m bkm" data-view="${esc(x.id)}">${bdg?`<span class="tag${x.buy_on===false&&!x.badge?' soon':''}">${esc(bdg)}</span>`:''}${off?`<span class="tag off">${off}% off</span>`:''}${bookCover(x)}</div>
   <div class="sc-b tipbox"><div class="bkmeta">${bkMeta(x).map(t=>`<span>${esc(t)}</span>`).join('')}</div>${scTitle(x)}<div class="rlw" data-rline="${esc(x.id)}">${rLine(x.id)}</div>
   ${priceHtml(x,1)}
   <div class="sc-a"><button class="btn line" data-explore="${esc(x.id)}"${hs?' data-xt="r"':''}>${I(hs?'eye':'compass')}${hs?'Sample':'Explore now'}</button>${buyBtn(x,1)}</div></div></article>`;
}
// a book as a real 3D object: the cover in front, the page edges on the right (the admin's photo, or the drawn cover)
function book3d(x){
  const b=BKD(x),face=okImg(x.image)?`<img src="${esc(x.image)}" alt="" loading="lazy">`
    :`<span class="bk-in"><small>${esc(String(b.board||'CBSE').toUpperCase())}${b.cls?` · CLASS ${esc(b.cls)}`:''}</small><b>${esc(b.subject||x.title)}</b><span class="bk-rb">${b.papers?`${Number(b.papers)||0} Sample Papers`:'Sample Papers'}</span><em>${esc(CFG.SITE_NAME||'Aspiron Education')}</em></span>`;
  return `<span class="b3 c-${colOf(x)}" aria-hidden="true"><span class="b3-f">${face}</span><span class="b3-pg"></span><span class="b3-bk"></span></span>`;
}
// Home (v133): the books stand on a glass shelf (the student's class first); a tap opens the book, "See all" the Books page
function bkHome(){
  const box=$('#bkhome');if(!box)return;const B=BOOKS();
  if(!B.length){box.hidden=true;box.innerHTML='';return}
  const m=ME(),cl=m&&/^Class (9|10|11|12)$/.test(m.cls||'')?m.cls.split(' ')[1]:'';
  const L=B.slice().sort((a,b)=>(BKD(b).cls===cl)-(BKD(a).cls===cl));
  box.hidden=false;
  box.innerHTML=`<section class="sec bks" id="s-books" aria-label="Books and sample papers"><div class="sech"><div class="grow"><h2>Books &amp; sample papers</h2></div>
   <a class="lnk" href="#/books" data-go="books"><span>See all</span>${I('cr')}</a><span class="rarr" hidden><button class="ibtn line sm" data-rl="-1" aria-label="Previous">${I('cl')}</button><button class="ibtn line sm" data-rl="1" aria-label="Next">${I('cr')}</button></span></div>
   <div class="shelf"><div class="rail shf">${L.slice(0,12).map((x,i)=>`<button type="button" class="shb" data-explore="${esc(x.id)}" style="--i:${Math.min(i,7)}">${book3d(x)}<span class="shb-t">${esc(x.title)}</span><span class="shb-p"><b>${inr(x.price)}</b>${offPct(x)?`<s>${inr(x.mrp)}</s>`:''}</span></button>`).join('')}</div></div></section>`;
}
// the Books page: My books, then class / format filters and every book
let BKF={cls:'',fmt:'',init:0};
function bkDraw(){
  const box=$('#bkbox');if(!box)return;
  if(LOADED===0){box.innerHTML='<div class="bkgrid">'+'<div class="sc skel"></div>'.repeat(4)+'</div>';return}
  const B=BOOKS(),mine=bkMineHtml(!B.length);
  if(!BKO.on){box.innerHTML=mine+emptyHtml('bookopen','Books are not on sale right now','The books you bought still open here. For help, message support.','gold');return}
  if(!B.length){box.innerHTML=mine+emptyHtml('bookopen','Books are coming soon','Sample papers for Class 10 and Class 12 in the board exam format will be here. Please check back in a little while.','gold');return}
  const cls=[...new Set(B.map(x=>BKD(x).cls).filter(Boolean))].sort((a,b)=>a-b),fm=[...new Set(B.map(x=>BKD(x).format||'pdf'))];
  if(!BKF.init){BKF.init=1;const m=ME(),c=m&&String(m.cls||'').replace('Class ','');if(cls.includes(c)&&cls.length>1)BKF.cls=c}
  if(BKF.cls&&!cls.includes(BKF.cls))BKF.cls='';if(BKF.fmt&&!fm.includes(BKF.fmt))BKF.fmt='';
  const L=B.filter(x=>(!BKF.cls||BKD(x).cls===BKF.cls)&&(!BKF.fmt||(BKD(x).format||'pdf')===BKF.fmt));
  const n=k=>B.filter(x=>!k||BKD(x).cls===k).length;
  box.innerHTML=`${mine}
   <div class="bkbar">${cls.length?`<div class="chips" role="group" aria-label="Class">${[['','All classes'],...cls.map(c=>[c,BCLS[c]||c])].map(([k,l])=>`<button class="chip${BKF.cls===k?' on':''}" data-bkc="${esc(k)}" aria-pressed="${BKF.cls===k}">${esc(l)}<em>${n(k)}</em></button>`).join('')}</div>`:''}
    ${fm.length>1?`<div class="seg bkseg" role="group" aria-label="Format">${[['','All'],['pdf','PDF'],['print','Printed']].map(([k,l])=>`<button type="button" class="${BKF.fmt===k?'on':''}" data-bkf="${k}" aria-pressed="${BKF.fmt===k}">${l}</button>`).join('')}</div>`:''}</div>
   ${L.length?`<div class="bkgrid${BKF.anim?'':' noanim'}">${L.map(bookCard).join('')}</div>`:emptyHtml('search','No books here','Choose another class or format.','')}
   <div class="card bkhow"><div class="card-h"><span class="hic gold">${I('info')}</span><div class="grow"><h3>How you get your book</h3><p class="sub">Same safe checkout as the test series</p></div></div>
    <ol class="tl"><li><i>1</i><div><b>Buy now &amp; pay with UPI</b><p>Coupons and wallet balance work here too.</p></div></li>
     <li><i>2</i><div><b>Verify on Telegram or WhatsApp</b><p>Send the message with your payment screenshot.</p></div></li>
     <li><i>3</i><div><b>PDF: open it in “My books”</b><p>It unlocks on this page once we approve your payment.${BKO.print?' A printed book is posted to your address.':''}</p></div></li></ol></div>`;
  BKF.anim=0;
}
/* My books: the book orders made on this phone (store_bk). The link to a PDF comes from the server only for an approved
   order, and only for its own code + number; it is kept in memory, never saved on the phone. */
const bkList=()=>{const m=ME();return (LSg('store_bk',[])||[]).filter(o=>o&&m&&o.mobile===m.mobile&&CODE_OK(o.code)).slice(0,40)};
function bkAdd(o,x){
  x=x||ST.items.find(i=>i.id===o.item);if(!o||!CODE_OK(o.code)||(x&&!isBook(x))||(!x&&!o.title))return;
  const L=(LSg('store_bk',[])||[]).filter(z=>z&&CODE_OK(z.code)&&z.code!==o.code);
  L.unshift({code:o.code,item:UUID_OK(o.item)?o.item:'',title:String(o.title||(x&&x.title)||'Book').slice(0,120),mobile:o.mobile,at:Date.now(),print:x?bkPrint(x):!!o.print});
  LSs('store_bk',L.slice(0,40));
}
const BKS={};   // order code → {st: ready | print | pending | rejected | file_soon, url}
const BKSUB={pending:'Payment is being checked',rejected:'Not approved — please message support',file_soon:'Approved · the PDF is being added',print:'Approved · we will post it to your address',ready:'Ready to open'};
function bkRow(o){
  const s=BKS[o.code]||{};
  const btn=s.st==='ready'&&URL_OK(s.url)?`<a class="btn pri sm" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${I('bookopen')}Open PDF</a>`
   :s.st==='print'?`<span class="pill ok">${I('check')}Approved</span>`
   :`<button class="btn sm line" data-bkget="${esc(o.code)}">${I(s.st?'clock':'lock')}${s.st?'Check again':o.print?'Check status':'Get my PDF'}</button>`;
  return `<div class="li"><span class="th bkth">${I(o.print?'books':'file')}</span><span class="grow"><b>${esc(o.title)}</b><small>${esc(BKSUB[s.st]||(o.print?'Printed book':'PDF book'))} · <span class="code">${esc(o.code)}</span></small></span>${btn}</div>`;
}
function bkMineHtml(none){
  const L=bkList();if(none&&!L.length)return '';
  return `<div class="card mybk"><div class="card-h"><span class="hic vio">${I('bookopen')}</span><div class="grow"><h3>My books</h3><p class="sub">${L.length?'Your PDF opens here once your payment is approved.':'Books you buy show here. Bought on another phone? Add the order code.'}</p></div></div>
   ${L.length?`<div class="list">${L.map(bkRow).join('')}</div>`:''}
   <div class="bkadd"><div class="inp-wrap grow">${I('receipt')}<input class="inp" id="bkcode" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Order code, e.g. ASP-1A2B3" aria-label="Order code"></div><button class="btn line" data-bkadd>${I('check')}Add</button></div><div class="err" id="bker" role="alert"></div></div>`;
}
const BKERR={print_off:'Printed books are not sent right now. Please message support.',busy:'Too many tries from this phone. Please wait an hour and try again.',order:'This order code is not on your mobile number.',missing:'Books open here soon. Please message support for your book.',network:'No internet. Please try again.',not_book:'This order is a test series — it opens in the student app.'};
async function bkGet(code,btn,quiet){
  const m=ME();if(!m||!CODE_OK(code))return {ok:false,error:'order'};
  if(btn){btn.disabled=true;btn.innerHTML='<span class="spin"></span>Checking…'}
  const r=await rpc('cbt_store_book_get',{p_code:code,p_mobile:m.mobile});
  if(r.ok){BKS[code]=r.format==='print'?{st:'print'}:URL_OK(r.url)?{st:'ready',url:r.url}:{st:'file_soon'};if(BKS[code].st==='ready'&&!quiet)toast('Your book is ready — tap “Open PDF”','bookopen')}
  else if(['pending','rejected','file_soon'].includes(r.error)){BKS[code]={st:r.error};if(!quiet&&r.error==='pending')toast('Your payment is being checked. The PDF opens here once it is approved.','clock')}
  else if(!quiet)toast(BKERR[r.error]||'Something went wrong. Please try again.','alert','bad');
  if(VW==='books')bkDraw();if(VW==='orders')ordDraw();
  return r;
}
async function bkAddGo(btn){
  const i=$('#bkcode'),er=$('#bker'),v=(i?i.value:'').trim().toUpperCase().replace(/\s+/g,'');if(er)er.textContent='';
  if(!CODE_OK(v)){if(er)er.textContent='Type the order code from your payment message, like ASP-1A2B3.';shake(i);return}
  if(bkList().some(o=>o.code===v)){bkGet(v,null);return}
  btn.disabled=true;const r=await bkGet(v,null,true);btn.disabled=false;
  if(r.ok||['pending','rejected','file_soon'].includes(r.error)){const m=ME();bkAdd({code:v,title:r.title||'Book',mobile:m.mobile,print:r.format==='print'});toast('Added to My books','bookopen');if(VW==='books')bkDraw();if(VW==='orders')ordDraw()}
  else{const e=$('#bker');if(e)e.textContent=BKERR[r.error]||'Something went wrong. Please try again.';shake($('#bkcode'))}
}
// once per visit: check the open book orders by themselves, so a ready PDF shows without a tap
let BKAUTO=0;
function bkAuto(){if(BKAUTO++)return;bkList().slice(0,5).forEach((o,k)=>setTimeout(()=>{if(!BKS[o.code])bkGet(o.code,null,true)},300*k))}

/* ---------- Search: every word must match the name, short description, section, features or description ---------- */
let Q='',QT=0,SF='',SLAST='';   // the words, the section chosen above the results ('' = all), the results shown last
const norm=t=>String(t||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'');
const hay=x=>{const b=BKD(x);return norm([x.title,x.subtitle,secOf(x),x.badge,(x.features||[]).join(' '),(XD[x.id]||{}).description,CN[x.course]||'',
  isBook(x)?['book pdf ebook sample paper',b.cls?'class '+b.cls:'',b.subject,b.board,b.format==='print'?'printed':'pdf'].join(' '):''].join(' '))};
function find(q,L){const w=norm(q).split(/\s+/).filter(Boolean),t=norm(q);return L.filter(x=>{const h=hay(x);return w.every(v=>h.includes(v))}).sort((a,b)=>norm(b.title).includes(t)-norm(a.title).includes(t))}
// the words found, marked in the text
function hiLite(s,q){
  const w=String(q||'').trim().split(/\s+/).filter(v=>v.length>1).map(v=>v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  if(!w.length)return esc(s);
  return String(s).split(new RegExp('('+w.join('|')+')','ig')).map((p,i)=>i%2?`<mark>${esc(p)}</mark>`:esc(p)).join('');
}
const thumb=x=>okImg(x.image)?`<span class="th"><img src="${esc(x.image)}" alt="" loading="lazy"></span>`:`<span class="th c-${colOf(x)}">${I(secIco(x.section||''))}</span>`;
function rowHtml(x,i,q){
  const r=RV[x.id],s=secName(x),off=offPct(x);
  return `<div class="srow" style="--i:${Math.min(i,9)}"><button class="sr-main" data-view="${esc(x.id)}">${thumb(x)}<span class="grow"><b class="sr-t">${hiLite(x.title,q)}</b>
    <span class="sr-m">${r&&r.count?`<span class="rt">${I('star','fill')}${Number(r.avg).toFixed(1)}<small>(${r.count})</small></span>`:''}${s?`<span>${esc(s)}</span>`:''}${x.buy_on===false?'<span class="pill gold">Coming soon</span>':''}</span>
    ${x.subtitle?`<span class="sr-s">${hiLite(x.subtitle,q)}</span>`:''}</span><span class="sr-p"><b>${prT(x)}</b>${off?`<s>${inr(x.mrp)}</s>`:''}</span>${I('cr','sr-c')}</button><div class="sr-buy">${buyBtn(x,1)}</div></div>`;
}
function sDraw(){
  const box=$('#sres'),fl=$('#sfil');if(!box)return;
  if(LOADED===0){fl.innerHTML='';box.innerHTML='<div class="rows">'+'<div class="skel srk"></div>'.repeat(4)+'</div>';return}
  if(LOADED<0||!ST.items.length){fl.innerHTML='';box.innerHTML=emptyHtml('rocket','Nothing to search yet','Test series will show here as soon as they are added.','gold');return}
  const c=course(),L=ST.items.filter(x=>forC(x,c)),G=groups(L),gk=g=>g.k||'~';   // '~' = the series without a section ('' is "All")
  if(SF&&!G.some(g=>gk(g)===SF))SF='';
  fl.innerHTML=G.length>1?[['','All',L.length],...G.map(g=>[gk(g),g.name||'Other',g.items.length])].map(([k,n,m])=>`<button class="chip${SF===k?' on':''}" data-sf="${esc(k)}">${esc(n)}<em>${m}</em></button>`).join(''):'';
  const base=SF?L.filter(x=>(secOf(x).toLowerCase()||'~')===SF):L,q=Q.trim();
  const R=q?find(q,base):G.filter(g=>!SF||gk(g)===SF).flatMap(g=>g.items);
  // the same results as before (another letter typed): no rising in again
  if(R.length){const ids=R.map(x=>x.id).join(),still=ids===SLAST;SLAST=ids;box.innerHTML=`<p class="resh">${q?`<b>${R.length} result${R.length>1?'s':''}</b> for “${esc(q)}”`:`<b>${R.length}</b> ${CN[c]} test series`}</p><div class="rows${still?' still':''}">${R.map((x,i)=>rowHtml(x,i,q)).join('')}</div>`;return}
  SLAST='';
  const o=other(c),n=q?find(q,ST.items.filter(x=>forC(x,o))).length:0;
  box.innerHTML=emptyHtml('search',q?`No ${CN[c]} test series for “${esc(q)}”`:'No test series here',q?'Try another word — like a subject, a chapter or “full test”.':'Choose another section.','',
    `<div class="row wrap center">${n?`<button class="btn pri" data-course="${o}">See ${n} in ${CN[o]} ${I('next')}</button>`:''}${q?'<button class="btn line" data-qx>Clear search</button>':''}${SF?'<button class="btn line" data-sf="">All sections</button>':''}</div>`);
}
function qSet(v){
  clearTimeout(QT);const q=$('#q');if(q&&q.value!==v)q.value=v;
  Q=v;$('#qx').hidden=!v;sDraw();
}

/* ---------- sheets: one layer for every sheet (checkout, details, schedule, demo test, help). A bottom sheet on phones
   (pull it down to close), a dialog on bigger screens. It gets its own history entry, so the phone's Back button
   closes the sheet instead of leaving the store. ---------- */
let OVH=false,IGNPOP=false,OVF=null;
// computers: the cursor moves into a sheet or the Explore page, and back to the button that opened it when it closes
const FINE=matchMedia('(hover:hover) and (pointer:fine)').matches;
function ovEl(){
  let ov=$('.ov');
  if(!ov){
    OVF=document.activeElement;ov=document.createElement('div');ov.className='ov';ov.addEventListener('click',e=>{if(e.target===ov)closeSheet()});document.body.appendChild(ov);document.body.style.overflow='hidden';
    if(!OVH){try{history.pushState(Object.assign({},history.state,{ov:1}),'')}catch(_){}OVH=true}
  }
  return ov;
}
// put a sheet in the layer; a sheet that replaces another one (next checkout step) changes in place instead of popping up again
function ovSet(html){
  const ov=ovEl(),swap=!!ov.firstElementChild;ov.innerHTML=html;
  ov.classList.toggle('drwo',!!ov.querySelector(':scope>.drw'));
  const ck=!!ov.querySelector(':scope>.cko');ov.classList.toggle('ckov',ck);
  if(ck)$$('meta[name=theme-color]').forEach(m=>{m.removeAttribute('media');m.content=document.documentElement.dataset.theme==='dark'?'#26272c':'#17181b'});else themeMeta();
  if(swap&&ov.firstElementChild)ov.firstElementChild.classList.add('swap');
  if(FINE){const f=ov.querySelector('.m-b .inp:not(#cpi)')||ov.querySelector('[data-close]');if(f)f.focus({preventScroll:true})}
  return ov;
}
// t = title, s = small line under it (HTML), top = under the title (checkout steps), body, foot = buttons at the bottom
function modal(o){
  return `<div class="modal${o.cls?' '+o.cls:''}" role="dialog" aria-modal="true" aria-label="${esc(o.t)}"${o.attr||''}><div class="m-h"><div class="grow"><h2>${esc(o.t)}</h2>${o.s?`<p class="m-s">${o.s}</p>`:''}</div><button class="ibtn" data-close aria-label="Close">${I('x')}</button></div>${o.top||''}<div class="m-b">${o.body}</div>${o.foot?`<div class="m-f">${o.foot}</div>`:''}</div>`;
}
// from the Explore page the link opens that page (#x=…); from a card it shows the card (#p=…)
async function share(id,xp){
  const x=ST.items.find(i=>i.id===id);if(!x)return;
  const url=location.href.split('#')[0]+(xp?'#x=':'#p=')+id,text=`${x.title} — ${prT(x)}. See details${+x.price===0?' and enrol':' and buy'} here:`;
  if(navigator.share){try{await navigator.share({title:x.title,text,url});return}catch(e){if(e&&e.name==='AbortError')return}}
  copy(text+' '+url,'Link copied');
}
// an element on its way out: plays its closing animation, then goes. Its ids go at once, so nothing finds it any more.
function gone(e,cls,ms){e.className=cls;e.removeAttribute('id');e.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));setTimeout(()=>e.remove(),RM?0:ms)}
// close the sheet (it slides away). pop = the phone's Back button already took its history entry
function closeSheet(pop){
  closeEdit();const o=$('.ov');
  $$('[data-menu]').forEach(b=>b.setAttribute('aria-expanded','false'));
  if(o){const ck=o.classList.contains('ckov');gone(o,o.classList.contains('drwo')?'ovx drwo':ck?'ovx ckov':'ovx',ck?380:280);if(ck)themeMeta();if(FINE&&OVF&&OVF.isConnected&&!o.contains(OVF))OVF.focus({preventScroll:true})}
  document.body.style.overflow=$('#xp')?'hidden':'';banDraw();
  // take the sheet's history entry back, unless another sheet opened right away (it keeps the entry)
  // the checkout's steps each added an entry: go back past all of them
  if(!pop&&OVH)setTimeout(()=>{if(OVH&&!$('.ov')){OVH=false;IGNPOP=true;const c=history.state&&+history.state.ck||1;history.go(-c)}},0);
}
// phones: pull a sheet down by its top to close it
let DRAG=null;
addEventListener('touchstart',e=>{
  const h=e.target.closest('.ov .m-h');if(!h||innerWidth>759||e.target.closest('button,a,input'))return;
  DRAG={m:h.parentNode,y:e.touches[0].clientY,t:performance.now(),dy:0};
},{passive:true});
addEventListener('touchmove',e=>{
  if(!DRAG)return;DRAG.dy=Math.max(0,e.touches[0].clientY-DRAG.y);
  DRAG.m.classList.add('drag');DRAG.m.style.transform=`translate3d(0,${DRAG.dy}px,0)`;
},{passive:true});
addEventListener('touchend',()=>{
  if(!DRAG)return;const {m,dy,t}=DRAG;DRAG=null;m.classList.remove('drag');
  if(dy>110||(dy>36&&dy/(performance.now()-t)>.6))closeSheet();   // the closing slide starts where the finger left it
  else m.style.transform='';
});

/* ---------- Explore test series: its own page (a panel from the right on computers) with Description · Resources ·
   Reviews. Description and demo tests come from supabase_v30_store_explore.sql; without it the page still opens
   (photo, features, schedule, reviews) and the demo tests show "Coming soon". The phone's Back button closes it. ---------- */
let XP=null,XD={},XH=false,XTI=0,XPF=null;
async function loadXp(){
  const r=await rpc('cbt_store_explore');if(!r.ok)return;
  XD={};(r.items||[]).forEach(x=>XD[x.id]=x);
  if(XP)xpDraw();if(VW==='search'&&Q.trim())sDraw();   // search the descriptions too
  if(BOOKS().length){bkHome();railsInit();if(VW==='books')bkDraw()}   // the "Sample" buttons need the demo list
}
const XTABS=[['d','Description'],['r','Resources'],['v','Reviews']],XTABB=[['d','Details'],['r','Free sample'],['v','Reviews']];
const xtabs=x=>isBook(x)?XTABB:XTABS;
function explore(id,tab){
  const x=ST.items.find(i=>i.id===id);if(!x)return;
  const sh=OVH;closeSheet(true);OVH=false;IT=x;   // a sheet that was open hands its history entry to this page
  if(XP&&XP.id===id){XP.tab=tab||XP.tab;return xpDraw(true,true)}
  XP={id,tab:tab||'d'};XTI=xtabs(x).findIndex(t=>t[0]===XP.tab);if(!$('#xp'))XPF=document.activeElement;
  let p=$('#xp');if(!p){p=document.createElement('div');p.id='xp';p.className='xp';p.addEventListener('click',e=>{if(e.target===p)xpBack()});document.body.appendChild(p)}
  const off=offPct(x);
  p.innerHTML=`<div class="xpd" role="dialog" aria-modal="true" aria-label="${esc(x.title)}"><div class="xtop"><div class="xph"><button class="ibtn" data-xback aria-label="Back">${I('back','xb-m')}${I('x','xb-d')}</button><b class="xpt">${esc(x.title)}</b><button class="ibtn" data-share="${esc(id)}" aria-label="Share" title="Share">${I('share')}</button></div>
    <div class="xtabs" role="tablist">${xtabs(x).map(([k,l])=>`<button role="tab" data-xtab="${k}">${l}</button>`).join('')}<span class="ink"></span></div></div>
   <div class="xbody" id="xbody"></div>
   <div class="xbar"><div class="xbp"><small>Price</small><span><b>${prT(x)}</b>${off?`<s>${inr(x.mrp)}</s>`:''}</span>${giftTag(x)}</div>${buyBtn(x,1)}</div></div>`;
  document.body.style.overflow='hidden';
  if(!/[#&]x=/.test(location.hash)){history[sh?'replaceState':'pushState']({xp:1},'','#x='+id);XH=true}
  xpDraw(true);
  requestAnimationFrame(()=>{const k=$('#xp .ink');if(k)k.classList.add('ready')});
  if(FINE)p.querySelector('[data-xback]').focus({preventScroll:true});
}
// the line under the open tab slides to it
function xpInk(){const t=$('[data-xtab].on'),k=$('#xp .ink');if(t&&k){k.style.setProperty('--x',t.offsetLeft+'px');k.style.setProperty('--w',t.offsetWidth+'px')}}
function xpDraw(top,anim){
  const b=$('#xbody');if(!b||!XP)return;const x=ST.items.find(i=>i.id===XP.id);if(!x)return xpClose();
  const n=Number((RV[x.id]||{}).count)||0,ti=xtabs(x).findIndex(t=>t[0]===XP.tab),dx=Math.sign(ti-XTI)*26;XTI=ti;
  $$('[data-xtab]').forEach(t=>{const k=t.dataset.xtab,on=k===XP.tab;t.classList.toggle('on',on);t.setAttribute('aria-selected',on);if(k==='v')t.innerHTML=n?`Reviews <em>${n}</em>`:'Reviews'});
  xpInk();
  b.innerHTML=`<div class="xin${top||anim?' go':''}" style="--dx:${dx}px">${XP.tab==='r'?xpRes(x):XP.tab==='v'?xpRv(x):xpDesc(x)}</div>`;
  if(top)b.scrollTop=0;
  xpTitle();
}
// the name in the bar shows once the big name under the photo has scrolled away
function xpTitle(){const h=$('#xp .xph'),b=$('#xbody');if(!h||!b||!XP)return;const t=b.querySelector('.xt');h.classList.toggle('show',XP.tab!=='d'||!t||b.scrollTop>t.offsetTop+t.offsetHeight-8)}
function xpClose(){
  const p=$('#xp');if(p)gone(p,'xpx',300);XP=null;if(!$('.ov'))document.body.style.overflow='';
  if(FINE&&XPF&&XPF.isConnected&&!(p&&p.contains(XPF)))XPF.focus({preventScroll:true});
}
function xpBack(){if(XH)history.back();else{xpClose();history.replaceState(null,'',location.pathname+location.search)}}
// the phone's Back button: first the open sheet, then the Explore page, then the page (Search, Reviews …) back to Home
addEventListener('popstate',e=>{
  if(IGNPOP){IGNPOP=false;return}
  // the checkout: Back goes to the step before (Verify → Payment details → Pay), and from Pay it closes
  if(OVH&&e.state&&e.state.ov&&$('.ov>.modal.cko')&&(+e.state.ck||1)<CKS&&ORD){closeEdit();const k=+e.state.ck||1;if(k===1)payStep();else paidStep();return}
  if(OVH&&!(e.state&&e.state.ov)){OVH=false;closeSheet(true)}
  if($('#xp')&&!/[#&]x=/.test(location.hash)){XH=false;closeSheet(true);xpClose()}
  if(!/[#&]x=/.test(location.hash)){const v=vHash();VH=v!=='home'&&!!(history.state&&history.state.v);if(v!==VW)show(v)}
});
// Description: the series photo, then everything about it
function xpDesc(x){
  const d=String((XD[x.id]||{}).description||'').trim(),F=x.features||[],s=secName(x);
  const B=isBook(x),b=BKD(x);
  return `${B?`<div class="ximg bkx">${bookCover(x,true)}</div>`:`<div class="ximg${okImg(x.image)?'':' isph'}">${mediaHtml(x)}</div>`}
   ${CN[x.course]||s?`<div class="xcat">${CN[x.course]?`<span class="pill pri">${CN[x.course]}</span>`:''}${s?`<span class="pill">${esc(s)}</span>`:''}</div>`:''}<h2 class="xt">${esc(x.title)}</h2>${x.subtitle?`<p class="xsub">${esc(x.subtitle)}</p>`:''}
   ${LANGS.has(x.id)?`<div class="lgx">${I('globe')}<div><b>Available in English and हिंदी</b><span>Choose your medium when you buy — every test comes in that language. · खरीदते समय माध्यम चुनें, हर टेस्ट उसी भाषा में मिलेगा।</span></div></div>`:''}
   <div data-rvmini="${esc(x.id)}">${rvMini(x.id)}</div>
   <div class="xprice">${priceHtml(x)}<p>${I('shield')}Pay with any UPI app · every order has its own code</p></div>
   ${giftNote(x)}
   ${B?bkSpecs(x,b):''}
   ${d?`<h4 class="xh">About this ${B?'book':'test series'}</h4><div class="xdesc">${esc(d)}</div>`:''}
   ${F.length?`<h4 class="xh">What you get</h4><ul class="feat">${F.map(f=>`<li>${I('check')}<span>${esc(f)}</span></li>`).join('')}</ul>`:''}`;
}
// a book: what is inside (class, board, subject, papers, pages, format, language, edition, solutions) and how it comes
function bkSpecs(x,b){
  const R=[['books','Class',BCLS[b.cls]],['shield','Board',b.board],['bulb','Subject',b.subject],['layers','Sample papers',b.papers?String(b.papers):''],
    ['file','Pages',b.pages?String(b.pages):''],[b.format==='print'?'books':'dl','Format',b.format==='print'?'Printed book':'PDF / eBook'],
    ['globe','Language',BLANG[b.lang]],['cal','Edition',b.edition],['check','Solutions',b.solved?'Included':'']].filter(r=>r[2]);
  return `<div class="bkspec">${R.map(([ic,l,v])=>`<div><span>${I(ic)}${l}</span><b>${esc(v)}</b></div>`).join('')}</div>
   <div class="callout ${b.format==='print'?'gold':'info'} mt12">${I(b.format==='print'?'books':'bookopen')}<div><b>${b.format==='print'?'Posted to your address':'Opens in “My books”'}</b><p>${b.format==='print'?'You write your delivery address after paying. We post the book once your payment is approved.':'After we approve your payment, open the store → Books → My books and tap “Open PDF”. Only your order code and number can open it.'}</p></div></div>`;
}
// Resources: the schedule and demo test 1 / 2 (an empty one shows "Coming soon"). A book: its free sample pages
const fkind=m=>m==='application/pdf'?'PDF':'Photo';
function xpRes(x){
  if(isBook(x)){const D=(XD[x.id]||{}).demos||[];
    return `<h4 class="xh">Free sample</h4><p class="sm mut">See real pages before you buy.</p>${[1,2].map(n=>{const d=D.find(z=>z.slot===n)||{};
      return d.size>0?`<div class="xres"><span class="xri vio">${I(d.mime==='application/pdf'?'file':'img')}</span><div class="grow"><small class="lab">Sample ${n}</small><b>${esc(d.title||`Sample ${n}`)}</b><small>${fkind(d.mime)} · ${fsize(d.size)}</small></div><button class="btn soft sm" data-demo="${esc(x.id)}" data-slot="${n}">${I('eye')}Open</button></div>`
       :n===1?`<div class="xres none"><span class="xri">${I('clock')}</span><div class="grow"><small class="lab">Sample</small><b>Coming soon</b></div></div>`:''}).join('')}`}
  const f=SCH[x.id],D=(XD[x.id]||{}).demos||[];
  const row=(ico,k,lab,t,sub,btn,none)=>`<div class="xres${none?' none':''}"><span class="xri ${none?'':k}">${I(none?'clock':ico)}</span><div class="grow"><small class="lab">${lab}</small><b>${t}</b>${sub?`<small>${sub}</small>`:''}</div>${btn}</div>`;
  const open=a=>`<button class="btn soft sm" ${a}>${I('eye')}Open</button>`;
  return `<h4 class="xh">Schedule</h4>
   ${f?row('cal','gold','Schedule',esc(f.name||'Schedule'),schLink(f)?'Google Drive':`${fkind(f.mime)} · ${fsize(f.size)}`,schLink(f)?`<a class="btn soft sm" href="${esc(schLink(f))}" target="_blank" rel="noopener">${I('eye')}Open</a>`:open(`data-sch="${esc(x.id)}"`)):row('cal','gold','Schedule','Coming soon','','',1)}
   <h4 class="xh">Demo tests</h4>
   ${[1,2].map(n=>{const d=D.find(z=>z.slot===n)||{};
     return d.size>0?row(d.mime==='application/pdf'?'file':'img','vio',`Demo Test ${n}`,esc(d.title||`Demo Test ${n}`),`${fkind(d.mime)} · ${fsize(d.size)}`,open(`data-demo="${esc(x.id)}" data-slot="${n}"`))
       :row('file','vio',`Demo Test ${n}`,d.title?esc(d.title):'Coming soon',d.title?'Coming soon':'','',1)}).join('')}`;
}
// Reviews: every review of this series
function xpRv(x){
  if(!RVDONE)return '<div class="skel box"></div>';
  const r=RV[x.id];
  if(!r||!r.count)return emptyHtml('chat','No reviews yet','Reviews are written by students whose series is unlocked.','gold');
  const L=(r.list||[]).slice().sort(rvSort);
  return `${rvSum(r.avg,r.count,r.stars||[])}<div class="rvlist">${L.map(v=>rvItem(v)).join('')}</div>
   ${r.count>L.length?`<p class="sm mut center mt12">Showing ${L.length} of ${Number(r.count)||0} reviews.</p>`:''}${RVNOTE}`;
}

/* ---------- Coming soon: "Notify me" saves the student's name + mobile for this series (supabase_v31_store_soon.sql);
   the admin panel lists them to message on launch ---------- */
function soonSheet(id){
  const x=ST.items.find(i=>i.id===id);if(!x)return;IT=x;
  const me=ME();if(!me)return meSheet(()=>soonSheet(id));
  const done=LSg('store_notify',{})[id]===me.mobile;
  ovSet(modal({t:x.title,s:'Coming soon',cls:'narrow',
   body:`<div class="soonbox">${done?bigI('ok','ok'):bigI('rocket','gold')}<b>${done?'You are on the list':'Launching soon'}</b>
    <p>${done?`We will message you on <b>${esc(me.mobile)}</b> as soon as this ${what(x)} is live.`:`This ${what(x)} is not available yet. Tap “Notify me” and we will message you as soon as it is live.`}</p>
    ${done?'':`<p class="for">We will message: <b>${esc(me.name)} · ${esc(me.mobile)}</b> · <a href="#" data-soonme="${esc(id)}">change</a></p>`}</div><div class="err center" id="ner" role="alert"></div>`,
   foot:done?'<button class="btn line lg block" data-close>OK</button>':`<button class="btn gold lg block" id="ngo" data-notify="${esc(id)}">${I('bell')}Notify me</button>`}));
}
async function notifyGo(id){
  const me=ME(),b=$('#ngo'),er=$('#ner');if(!me||!b)return;
  b.disabled=true;b.innerHTML='<span class="spin"></span>Please wait…';er.textContent='';
  const r=await rpc('cbt_store_notify',{p_item:id,p_name:me.name,p_mobile:me.mobile});
  if(!$('#ngo'))return;
  if(!r.ok){b.disabled=false;b.innerHTML=`${I('bell')}Notify me`;
    return er.textContent=r.error==='open'?'It is live now — refresh the page to buy it.':r.error==='busy'?'Too many tries. Please wait a while and try again.':r.error==='network'?'No internet. Please try again.':'Something went wrong. Please try again.'}
  const n=LSg('store_notify',{});n[id]=me.mobile;LSs('store_notify',n);
  const x=ST.items.find(i=>i.id===id);if(x)$$(`[data-soon="${id}"]`).forEach(e=>e.outerHTML=buyBtn(x,e.dataset.k));
  soonSheet(id);
}
// a series the student asked about is live now: say so once
function liveCheck(){
  const n=LSg('store_notify',{});let ch=false;
  for(const id of Object.keys(n)){
    const x=ST.items.find(i=>i.id===id);if(x&&x.buy_on===false)continue;
    delete n[id];ch=true;
    if(x){toast(`${x.title} is live now — tap Buy now`,'gift');const c=document.getElementById('p_'+id);if(c)c.classList.add('hl')}
  }
  if(ch)LSs('store_notify',n);
}

/* ---------- checkout: pay → payment details → verify on Telegram / WhatsApp (3 steps; name + mobile are already known) ---------- */
const STEPS=['Pay','Payment details','Verify'],STS=['Pay','Details','Verify'];
/* v135 checkout: a full screen. A dark top holds the amount (or the step's title); below it the three steps are cards:
   a done step folds into one green line, the open one is a ticket, the later ones wait with a lock. o.k names what the
   open card shows, so the same step drawn again (a coupon applied) changes in place, while a new step slides in. */
const CKH=[['Pay','By any UPI app'],['Payment details','Who paid, and the UTR'],['Verify on chat','Telegram or WhatsApp']];
let CKS=0;
function sheet(step,body,foot,o){
  o=o||{};
  const was=$('.ov>.modal.cko'),k=o.k||'s'+step,
   dir=!was?'in':step>CKS?'fwd':step<CKS?'back':was.dataset.k!==k?'fwd':'same';
  if(was&&step===CKS+1&&step>1){try{history.pushState(Object.assign({},history.state,{ov:1,ck:step}),'')}catch(_){}}
  CKS=step;
  const t=(IT&&IT.title)||(ORD&&ORD.title)||'Checkout',pre=!!IT&&IT.buy_on===false,paid=ORD&&+ORD.amount===0?'Paid from your wallet':`Paid ${ORD?inr(ORD.amount):''}`;
  const hero=o.hero||`<small>${pre?'Pre-booking · ':''}Step ${step} of 3</small><div class="ck-t">${esc(t)}</div>`;
  const done=i=>i===0?[paid,ORD&&ORD.code?`Order code <span class="code">${esc(ORD.code)}</span>`:'',step===2?'<button type="button" class="ck-chg" data-step="back1">Change</button>':'']
   :['Payment details',ORD&&ORD.payer?`From ${esc(ORD.payer)}${ORD.utr?` · UTR <span class="code">${esc(ORD.utr)}</span>`:''}`:'Saved',''];
  const cards=CKH.map(([ct,cs],i)=>{const n=i+1;
    if(o.only&&n!==step)return '';
    if(n<step){const [a,b,c]=done(i);return `<div class="ck-st done${n===step-1&&dir==='fwd'?' nw':''}" style="--d:${i}"><div class="ck-sh"><span class="ck-n">${I('check')}</span><div class="grow"><b>${a}</b>${b?`<small>${b}</small>`:''}</div>${c}</div></div>`}
    if(n===step){const h=o.head||[ct,cs,''];return `<section class="ck-st on${o.okn?' okn':''}" style="--d:${i}" aria-label="Step ${n} of 3: ${esc(ct)}"><div class="ck-sh"><span class="ck-n">${o.nic?I(o.nic):n}</span><div class="grow"><b>${h[0]}</b>${h[1]?`<small>${h[1]}</small>`:''}</div>${h[2]||''}</div><div class="ck-sb">${body}</div></section>`}
    return `<div class="ck-st lock" style="--d:${i}"><div class="ck-sh"><span class="ck-n">${n}</span><div class="grow"><b>${ct}</b><small>${cs}</small></div>${I('lock','ck-lk')}</div></div>`}).join('');
  const back=step===2?`<button type="button" class="ck-ib" data-step="back1" aria-label="Back to payment">${I('back')}</button>`:`<button type="button" class="ck-ib" data-close aria-label="Close">${I(step===3?'x':'back')}</button>`;
  const hm=`Hi, I need help with my payment.${ORD&&ORD.code?`\nOrder code: ${ORD.code}`:''}\n${IT||ORD?'Series: '+t:''}${ORD&&+ORD.amount>=0?`\nAmount: ${inr(ORD.amount)}`:''}${ORD&&ORD.mobile?`\nMobile: ${ORD.mobile}`:''}`,
   wa=waUrl(hm),sup=wa||(tgUser()?tgLink(hm):'');
  const help=sup?`<a class="ck-help${wa?'':' tg'}" href="${esc(sup)}" target="_blank" rel="noopener" aria-label="Help: chat with us on ${wa?'WhatsApp':'Telegram'}">${I(wa?'wa':'tg')}<span>Help</span></a>`:'<span class="ck-ib ph" aria-hidden="true"></span>';
  const oldN=was?+((was.querySelector('.ck-amt b')||{}).dataset||{}).n:NaN;
  // the same step drawn again (a coupon applied, a status changed): keep the place on the page and grow / shrink the card
  // smoothly from its old height, instead of jumping
  const osc=was&&was.querySelector('.ck-sc'),top=osc?osc.scrollTop:0,ocd=dir==='same'&&was.querySelector('.ck-st.on'),oh=ocd?ocd.offsetHeight:0;
  ovSet(`<div class="modal cko ck-${dir}${o.cls?' '+o.cls:''}" data-k="${k}"${o.tab?` data-tab="${o.tab}"`:''} role="dialog" aria-modal="true" aria-label="${esc(t)}, step ${step} of 3">
   <div class="m-b ck-sc"><header class="ck-hero"><div class="ck-w"><img class="ck-wm" src="store-img/wm.png" alt="" aria-hidden="true"><div class="ck-nav">${back}<span class="ck-dots" aria-hidden="true">${[1,2,3].map(n=>`<i class="${n<step||o.alldone?'ok':n===step?'on':''}"></i>`).join('')}</span>${help}</div><div class="ck-hx">${hero}</div></div></header>
    <div class="ck-steps">${cards}</div></div>
   ${foot?`<div class="m-f ck-f"><div class="ck-fi">${foot}</div></div>`:''}</div>`);
  if(dir==='same'){const sc=$('.cko .ck-sc'),cd=$('.cko .ck-st.on');if(sc)sc.scrollTop=top;if(cd&&oh)morph(cd,null,oh)}
  const b=$('.cko .ck-amt b');
  if(b&&!RM){if(!was||!was.querySelector('.ck-amt b'))ckCount(b);else if(dir==='same'&&oldN!==+b.dataset.n){ckCount(b,oldN);b.classList.add('bump')}}
  if(step===3&&dir!=='same'&&ORD&&ORD.code&&!LSg('store_ck3',{})[ORD.code]){const m=LSg('store_ck3',{});m[ORD.code]=1;LSs('store_ck3',m);setTimeout(confetti,650)}
}
// the amount counts up the first time it shows
// (from = the old amount: a coupon or the wallet changed it, so it counts down to the new one)
function ckCount(b,from){
  const to=+b.dataset.n,f0=+from||0;if(!(to>0)&&!f0)return;
  const t0=performance.now(),D=f0?560:800;b.textContent=inr(f0);
  const f=t=>{if(!b.isConnected)return;const k=Math.min(1,(t-t0)/D),e=1-Math.pow(1-k,3);b.textContent=inr(Math.round(f0+(to-f0)*e));if(k<1)requestAnimationFrame(f);else b.textContent=inr(to)};
  requestAnimationFrame(f);
}
// a card changes height smoothly (0.45 s, soft ease-out, no bounce): fn changes it, or h0 = the height it had before
function morph(el,fn,h0){
  if(!el)return;if(RM||!el.animate){if(fn)fn();return}
  h0=h0||el.offsetHeight;if(fn)fn();const h1=el.offsetHeight;if(Math.abs(h1-h0)<2)return;
  el.animate([{height:h0+'px',overflow:'hidden'},{height:h1+'px',overflow:'hidden'}],{duration:450,easing:'cubic-bezier(.22,1,.36,1)'});
}
let BUYN=0;
/* ---------- promotion link: store?ref=CODE. The last link opened is remembered for 30 days. Each new visit to a link
   counts one click; an order made after that is tied to the link on the server (the admin panel counts it there). ---------- */
const REF_OK=/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;
function captureRef(){
  const c=(new URLSearchParams(location.search).get('ref')||'').trim().toLowerCase();
  if(!REF_OK.test(c))return;
  LSs('store_ref',{c,at:Date.now()});
  try{if(!sessionStorage.getItem('ref_'+c)){sessionStorage.setItem('ref_'+c,'1');rpc('cbt_promo_click',{p_code:c})}}catch(_){}
  leadRef();
}
// v95: a student who came through a link and gave their name + number is a lead of that link (Admin → Promotions).
// Sent once per visit per number; the server keeps the first time and ignores unknown or paused links.
function leadRef(){
  const r=LSg('store_ref',null),m=ME();
  if(!m||!r||!REF_OK.test(r.c)||Date.now()-r.at>30*864e5)return;
  const k='lead_'+r.c+'_'+m.mobile;
  try{if(sessionStorage.getItem(k))return;sessionStorage.setItem(k,'1')}catch(_){}
  rpc('cbt_promo_lead',{p_code:r.c,p_name:m.name,p_mobile:m.mobile,p_course:m.course||''});
}
function attachRef(order,mobile){
  const r=LSg('store_ref',null);
  if(order&&r&&REF_OK.test(r.c)&&Date.now()-r.at<30*864e5)rpc('cbt_promo_attach',{p_order:order,p_code:r.c,p_mobile:mobile||''});
  // v53: a friend's Refer & earn link counts only for the order the buyer makes themselves
  const f=LSg('store_rc',null);
  if(order&&f&&RC_OK.test(f.c)&&Date.now()-f.at<30*864e5)rpc('cbt_refer_order',{p_order:order,p_mobile:mobile||'',p_ref:f.c});
}
// v53: the wallet is used only with the student app's sign-in on this phone (same number)
function appAuth(mobile){
  const a=LSg('cbt_auth',null),d=LSg('cbt_dev',null),m=String(mobile||'').replace(/\D/g,'').slice(-10);
  return a&&a.code&&d&&String(a.mobile||'').replace(/\D/g,'').slice(-10)===m?{p_auth:a.code,p_device:String(d)}:null;
}
/* the number was changed on another phone or by the team, and the app was not opened here yet: order on the new number.
   Asked once per visit, only when the app is signed in here; the answer needs this phone's own sign-in token. */
let MVC=0;
async function meFollow(){
  const m=ME(),au=m&&!MVC&&appAuth(m.mobile);if(!au||!/^st1\./.test(au.p_auth))return;MVC=1;
  const r=await rpc('cbt_moved',{p_mobile:m.mobile,p_code:au.p_auth,p_device:au.p_device});
  if(r&&r.ok&&/^[6-9]\d{9}$/.test(r.mobile||'')&&r.mobile!==m.mobile){meSave(m.name,r.mobile,m.course);toast('Your number is now '+r.mobile)}
}
// a series sold in English + हिंदी: the medium is asked first and kept with the order (the tests come in it)
function langSheet(id){
  const x=ST.items.find(i=>i.id===id);if(!x)return;
  ovSet(modal({t:x.title,s:'Choose your medium · अपना माध्यम चुनें',cls:'narrow',
   body:`<div class="lgo"><button class="lgb" data-lang="en" data-lid="${esc(id)}"><span class="lgl">A</span><b>English medium</b><small>All tests in English</small></button>
    <button class="lgb" data-lang="hi" data-lid="${esc(id)}"><span class="lgl">अ</span><b>हिंदी माध्यम</b><small>सभी टेस्ट हिंदी में</small></button></div>
    <p class="sm mut center mt12">One price for both. You can change the medium later in the app.</p>`}));
}

/* ---------- Enrol free (v132): a series that costs 0. Needs the student app's sign-in on this phone (same number) ---------- */
const ENRERR={signin:'Please sign in to the app again, then tap Enrol free.',busy:'Too many tries. Please wait a while and try again.',item:'This series is not available right now.',network:'No internet. Please try again.'};
let ENRB=false;
async function enrolFree(id,btn){
  const x=ST.items.find(i=>i.id===id);if(!x||ENRB)return;
  if(!MVC)await meFollow();
  const me=ME();if(!me)return meSheet(()=>enrolFree(id));
  const au=appAuth(me.mobile);
  if(!au){
    ovSet(modal({t:'Sign in to the app to enrol',s:esc(x.title),cls:'narrow',
     body:`<p class="sm">Free series are added to your account, so you must be signed in to the Aspiron app on this phone with <b>${esc(me.mobile)}</b>.</p>`,
     foot:`<a class="btn pri lg block" href="./">${I('next')}Open the app and sign in</a>`}));return;
  }
  ENRB=true;const t=btn&&btn.innerHTML;if(btn){btn.disabled=true;btn.innerHTML='<span class="spin"></span>'}
  const r=await rpc('cbt_store_enrol_free',{p_item:id,p_mobile:me.mobile,p_auth:au.p_auth,p_device:au.p_device});
  ENRB=false;if(btn&&btn.isConnected){btn.disabled=false;btn.innerHTML=t}
  if(r&&r.ok){toast(r.already?`You are already enrolled in ${x.title}`:`You are enrolled in ${x.title}`,'ok');
    ovSet(modal({t:'You are enrolled',s:esc(x.title),cls:'narrow',body:`<div class="center">${bigI('ok','ok')}<p class="lg b">It is in your app now.</p><p class="sm mut mt4">Open the app, then Tests → My tests.</p></div>`,
     foot:`<a class="btn pri lg block" href="./">${I('next')}Open the app</a>`}));return}
  toast(r&&r.error==='not_for_you'?`This series is for ${String(r.course||'other').trim()} students.`:(r&&ENRERR[r.error])||(r&&r.status===404?'Free enrolment is not switched on yet. Please try again later.':'Could not enrol. Please try again.'),'alert','bad');
}
async function buy(id,lang,gift){
  IT=ST.items.find(i=>i.id===id);if(!IT)return;
  if(IT.buy_on===false&&IT.prebook!==true)return soonSheet(id);
  if(!MVC)await meFollow();
  const me=ME();if(!me)return meSheet(()=>buy(id,lang));
  const bi=LANGS.has(id);
  if(bi&&!lang)return langSheet(id);
  const last=LSg('store_ord',null);
  // v139: this series brings a free gift now → the gift window comes first, once: the answer (a series, or "without a gift") is kept with the order
  const gf=giftOf(id),keep=last&&CODE_OK(last.code)&&last.item===id&&last.mobile===me.mobile&&Date.now()-last.at<864e5&&(!bi||last.lang===lang)&&+last.amount>=0;
  if(gf&&gift===undefined&&!(keep&&(last.gift!==undefined||last.payer)))return giftSheet(id,lang);
  // same series + same number (+ same medium) ordered in the last 24 h → continue that order instead of making a new code
  if(keep){attachRef(last.code,last.mobile);ORD=last;bkAdd(ORD);if(gift!==undefined&&!ORD.payer){giftWait();await giftSave(gift);if(ORD!==last||!$('.ov'))return}return payStep()}
  const n=++BUYN;
  sheet(1,`<div class="ld"><span class="spin"></span><span>Getting your payment details…</span></div><div class="skel qrsk"></div>`,'',
   {k:'load',hero:`<small>${IT.buy_on===false?'Pre-booking · ':''}Amount to pay</small><div class="ck-amt"><span class="ck-sk"></span></div><p class="ck-it">${esc(IT.title)}</p>`});
  let r=bi?await rpc('cbt_store_order_lang',{p_item:IT.id,p_name:me.name,p_mobile:me.mobile,p_lang:lang}):null;
  if(!r||r.error==='missing')r=await rpc('cbt_store_order',{p_item:IT.id,p_name:me.name,p_mobile:me.mobile});
  if(n!==BUYN||!$('.ov'))return;   // closed or another series tapped meanwhile
  if(!r.ok){
    if(isBook(IT)&&(r.error==='server'||r.error==='item'))LSd(SC_KEY);   // the book may have been switched off since this list was kept
    const t=r.error==='busy'?'Too many tries. Please wait a while and try again.':r.error==='network'?'No internet. Please try again.':r.error==='item'||(isBook(IT)&&r.error==='server')?`This ${what(IT)} is not available right now. Please refresh the page.`:r.error==='mobile'||r.error==='name'?'Please check your name and mobile number.':'Something went wrong. Please try again.';
    return sheet(1,`${bigI('alert','bad')}<p class="center lg b">${t}</p>
     <p class="for">For ${esc(me.name)} · ${esc(me.mobile)} · <a href="#" data-redo>change</a></p>`,`<button class="btn pri lg block" data-buy="${esc(id)}">${I('next')}Try again</button>`,{k:'err'});
  }
  if(!CODE_OK(r.code)||!(+r.amount>=0))return sheet(1,`${bigI('alert','bad')}<p class="center lg b">Something went wrong. Please try again.</p>`,`<button class="btn pri lg block" data-buy="${esc(id)}">${I('next')}Try again</button>`,{k:'err'});
  ORD={item:IT.id,code:r.code,amount:r.amount,title:r.title,name:me.name,mobile:me.mobile,at:Date.now(),lang:bi?lang:''};LSs('store_ord',ORD);attachRef(r.code,me.mobile);bkAdd(ORD,IT);
  if(gift!==undefined){const o=ORD;await giftSave(gift);if(ORD!==o||!$('.ov'))return}
  scratchOr(payStep);
}
/* ---------- Free gift (v139, supabase_v139_free_gift.sql; Admin → Coupons & refer → Free gift): for a while a series brings
   other series free (v142: all of them, or as many as the admin allows). Buy now opens this window: the series on top, the
   gifts below, each with its details; the student selects them and goes on to pay. No extra call: the offers come with the store lists (kept 10 minutes) and everything shown is
   already on the page. Only the choice is sent, once per order; the server checks it again. ---------- */
let GIFTS={},GFT=null,GFOK=false;
function giftOf(id){
  const g=GIFTS[id],now=Date.now();if(!g||now<+g.starts||now>=+g.ends)return null;
  const L=(g.gifts||[]).map(i=>ST.items.find(x=>x.id===i)).filter(x=>x&&x.id!==id&&!OWNS.has(x.id));
  return L.length?{label:String(g.label||'').trim()||'Free gift',ends:+g.ends,L,max:g.pick===undefined?1:Math.min(+g.pick||L.length,L.length)}:null;   // no "pick" = supabase_v142 not run yet: one gift
}
const gfIds=v=>String(v||'').split(',').filter(Boolean);
const giftOn=x=>!OWNS.has(x.id)&&(x.buy_on!==false||x.prebook===true)?giftOf(x.id):null;
const giftTag=x=>{const g=giftOn(x);return g?`<div class="gf-tag">${I('gift')}<span>+ ${g.max} series free</span></div>`:''};
// the page of a series: which series come free with it, before Buy now
function giftNote(x){const g=giftOn(x);return g?`<div class="gf-ln on gf-nt"><span class="gf-li">${I('gift')}</span><div class="grow"><small>${g.max<g.L.length?`Choose any ${g.max} free with this series`:`Free with this series till ${gfTill(g)}`}</small>${g.L.map(z=>`<b>${esc(z.title)}</b>`).join('')}</div></div>`:''}
const gfTill=g=>esc(new Date(g.ends).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}));
const gfImg=x=>`<span class="gf-im">${okImg(x.image)?`<img src="${esc(x.image)}" alt="">`:`<i class="phc c-${colOf(x)}">${I('target')}</i>`}</span>`;
function gfMore(x){
  const d=String((XD[x.id]||{}).description||'').trim(),F=(x.features||[]).slice(0,8);
  return `${x.subtitle?`<p class="gf-s">${esc(x.subtitle)}</p>`:''}${F.length?`<ul>${F.map(f=>`<li>${I('check')}<span>${esc(f)}</span></li>`).join('')}</ul>`:''}${d?`<p class="gf-d">${esc(d.length>420?d.slice(0,420).trim()+'…':d)}</p>`:''}${!x.subtitle&&!F.length&&!d?`<p class="gf-s">${esc(secName(x)||'Test series')}</p>`:''}`;
}
function giftSheet(id,lang){
  const g=giftOf(id),x=ST.items.find(i=>i.id===id);if(!g||!x)return buy(id,lang,'');
  GFT={id,lang,max:g.max,sel:ORD&&ORD.item===id?gfIds(ORD.gift).filter(i=>g.L.some(z=>z.id===i)).slice(0,g.max):[]};
  const on=z=>GFT.sel.includes(z.id),n=g.max,all=n===g.L.length&&n>1;
  ovSet(modal({t:`Add your ${g.label}`,s:`${n===1?'Choose any one series, free':all?`${n===2?'Both':`All ${n}`} are free with this series. Select the ones you want`:`Choose any ${n} series, free`} · till ${gfTill(g)}`,cls:'gf',
   body:`<div class="gf-main">${gfImg(x)}<div class="grow"><small>You are buying</small><b>${esc(x.title)}</b><span class="gf-p"><b>${inr(x.price)}</b>${offPct(x)?`<s>${inr(x.mrp)}</s>`:''}</span></div></div>
    <div class="gf-plus"><i aria-hidden="true">${I('plus')}</i>${all?`<button type="button" class="gf-all" data-gall></button>`:''}</div>
    <div class="gf-l">${g.L.map(z=>`<div class="gf-r${on(z)?' on':''}" data-gid="${esc(z.id)}"><div class="gf-t">${gfImg(z)}<div class="grow"><b>${esc(z.title)}</b><span class="gf-p"><em>Free</em>${+z.price>0?`<s>${inr(z.price)}</s>`:''}</span><button type="button" class="gf-dt" data-gdet aria-expanded="false">Details${I('cd')}</button></div>
      <button type="button" class="gf-add" data-gadd="${esc(z.id)}" aria-pressed="${on(z)}"><span>${I('plus')}Select</span><span>${I('check')}Selected</span></button></div><div class="gf-x" hidden>${gfMore(z)}</div></div>`).join('')}</div>`,
   foot:`<button class="btn pri lg block" data-gpay><span></span>${I('next')}</button><button type="button" class="gf-no" data-gno>Continue without a gift</button>`}));
  giftDraw();
}
function giftPick(id){
  if(!GFT)return;const S=GFT.sel,M=GFT.max;
  if(S.includes(id))GFT.sel=S.filter(i=>i!==id);
  else if(M===1)GFT.sel=[id];
  else if(S.length>=M)return toast(`You can select ${M} free series. Take one off first.`,'gift');
  else GFT.sel=S.concat(id);
  giftDraw();
}
function giftAll(){if(!GFT)return;const ids=[...$$('.gf-r')].map(r=>r.dataset.gid);GFT.sel=GFT.sel.length===ids.length?[]:ids;giftDraw()}
function giftDraw(){
  const S=GFT.sel,n=S.length;
  $$('.gf-r').forEach(r=>{const on=S.includes(r.dataset.gid);r.classList.toggle('on',on);r.querySelector('.gf-add').setAttribute('aria-pressed',on)});
  const b=$('[data-gpay]');if(b){b.disabled=!n;b.querySelector('span').textContent=n?`Continue to payment${GFT.max>1?` · ${n} free`:''}`:`Select your free ${GFT.max>1?'series':'gift'}`}
  const a=$('[data-gall]');if(a)a.textContent=n===GFT.max?'Clear all':`Select ${GFT.max===2?'both':`all ${GFT.max}`}`;
}
const giftGo=v=>{const g=GFT;GFT=null;if(g)buy(g.id,g.lang,v)};
const giftWait=()=>sheet(1,`<div class="ld"><span class="spin"></span><span>Adding your gift…</span></div><div class="skel qrsk"></div>`,'',{k:'load',hero:`<small>Amount to pay</small><div class="ck-amt"><span class="ck-sk"></span></div><p class="ck-it">${esc(ORD.title)}</p>`});
// the choice goes to the server, on this order. Not saved (no internet, offer over) → the pay page still opens and says so.
async function giftSave(v){
  const o=ORD,x=v?ST.items.find(i=>i.id===gfIds(v)[0]):null;
  if(!v&&!o.gift){o.gift='';o.gift_title='';return LSs('store_ord',o)}
  const r=await rpc('cbt_store_gift',{p_code:o.code,p_mobile:o.mobile,p_gift:v||''});
  if(r.ok){o.gift=r.gift||v||'';o.gift_title=v?(r.title||x&&x.title||''):''}
  else if(v){
    const end=['ended','gift','many','missing'].includes(r.error);if(end&&!o.gift)o.gift='';
    toast(end?'This gift is not available any more.':r.error==='locked'?'The gift cannot be changed now: your payment details are already sent.':'The gift was not saved. Tap “Add your free gift” to try again.','alert','bad');
  }
  LSs('store_ord',o);
}
// v152: a gift needs the payment while the offer runs. Over before the payment → it goes off the order, and the page says so first
const giftOff=()=>{ORD.gift='';ORD.gift_title='';LSs('store_ord',ORD);toast('The free gift offer is over, so this order has no free gift.','gift','bad')};
function giftStale(){if(!ORD||!ORD.gift||ORD.payer||!GFOK)return;const g=GIFTS[ORD.item];if(!g||Date.now()>=+g.ends)giftOff()}
// the gift on the pay page: what was added, or a way to add one while the offer runs
function giftLine(){
  if(ORD.payer)return '';const g=giftOf(ORD.item);
  const n=gfIds(ORD.gift).length,more=g?g.max-n:0;
  if(n)return `<div class="gf-ln on"><span class="gf-li">${I('gift')}</span><div class="grow"><small>${n>1?`${n} free gifts added`:'Free gift added'}</small><b>${esc(ORD.gift_title)}</b></div>${g?`<button type="button" class="gf-ch" data-gopen>${more>0?`Add ${more} more`:'Change'}</button>`:''}</div>`;
  return g?`<button type="button" class="gf-ln" data-gopen><span class="gf-li">${I('gift')}</span><span class="grow"><b>Add your free gift${g.max>1?'s':''}</b><small>${g.max>1?`${g.max} test series free with this order`:'Choose any one series, free'}</small></span>${I('cr')}</button>`:'';
}
/* ---------- scratch card (v60): a live code of the series, under a silver layer. The student scratches it, copies it,
   and pastes it in the coupon box on the next step. Scratching it all away (or most of it) bursts confetti. ---------- */
async function scratchOr(next){
  if(!CPN||OFFER===false||ORD.payer||ORD.coupon_code)return next();
  const r=await rpc('cbt_store_reveal',{p_item:IT.id});
  if(!r||!r.ok||!r.code)return next();
  scratchSheet(r,next);
}
function scratchSheet(r,next){
  const off=r.kind==='pct'?`${r.value}% off`:`${inr(r.value)} off`,left=r.left!=null?`${r.left} of ${r.total} left`:'',
   till=r.ends_at?new Date(r.ends_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'}):'';
  ovSet(modal({t:'You got an offer!',s:'Scratch the card to see your code · कोड देखने के लिए स्क्रैच करें',cls:'narrow',
   body:`<div class="scr" id="scr"><div class="scr-face"><small>${esc(off)}</small><b class="scr-code" id="scrc">${esc(r.code)}</b><small>${left?esc(left)+' · ':''}till ${esc(till)}</small></div>
     <canvas class="scr-cv" id="scrcv" aria-label="Scratch here"></canvas></div>
     <p class="sm mut center mt12" id="scrt">Scratch with your finger or mouse. Then copy the code.</p>
     <div class="row center mt12"><button class="btn line" id="scrcp" disabled>${I('copy')}Copy code</button></div>`,
   foot:`<button class="btn pri lg block" data-scrnext>${I('next')}Continue to pay</button>`}));
  ORD.scrNext=next;
  setTimeout(()=>scrInit(r.code),30);
}
function scrInit(code){
  const cv=document.getElementById('scrcv');if(!cv)return;
  const w=cv.clientWidth||300,hh=cv.clientHeight||120,dpr=Math.min(2,devicePixelRatio||1);
  cv.width=Math.round(w*dpr);cv.height=Math.round(hh*dpr);
  const g=cv.getContext('2d');g.scale(dpr,dpr);
  const gr=g.createLinearGradient(0,0,w,hh);gr.addColorStop(0,'#c9ced8');gr.addColorStop(.5,'#eef1f6');gr.addColorStop(1,'#aab2bf');
  g.fillStyle=gr;g.fillRect(0,0,w,hh);
  g.fillStyle='rgba(15,23,42,.55)';g.font='800 16px "Plus Jakarta Sans",system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.fillText('✦ SCRATCH HERE ✦',w/2,hh/2);
  g.globalCompositeOperation='destination-out';g.lineWidth=34;g.lineCap='round';g.lineJoin='round';
  let down=false,last=null,moved=0,done=false;
  const pt=e=>{const b=cv.getBoundingClientRect();return{x:e.clientX-b.left,y:e.clientY-b.top}};
  const cut=(a,b)=>{g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke()};
  cv.addEventListener('pointerdown',e=>{down=true;last=pt(e);cv.setPointerCapture(e.pointerId);cut(last,last);moved++;e.preventDefault()});
  cv.addEventListener('pointermove',e=>{if(!down||done)return;const p=pt(e);cut(last,p);last=p;moved++;e.preventDefault()});
  const end=()=>{if(!down)return;down=false;if(done)return;
    const d=g.getImageData(0,0,cv.width,cv.height).data;let clear=0,n=0;
    for(let i=3;i<d.length;i+=4*11){n++;if(d[i]<40)clear++}
    if(n&&clear/n>.45){done=true;cv.style.transition='opacity .35s';cv.style.opacity='0';setTimeout(()=>cv.remove(),400);
      const cb=document.getElementById('scrcp');if(cb)cb.disabled=false;
      const t=document.getElementById('scrt');if(t)t.textContent='Your code is open. Copy it and paste it in the coupon box.';
      confetti();}
  };
  cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);cv.addEventListener('pointerleave',end);
  const cb=document.getElementById('scrcp');
  if(cb)cb.addEventListener('click',()=>{copy(code,'Code copied · paste it in the coupon box')});
  // a student who scratches for long and does not finish still sees the code: the button turns on after the first stroke
  setTimeout(()=>{const b=document.getElementById('scrcp');if(b&&!done)b.disabled=false},6000);
}
// a few seconds of colours falling (the Diwali feel); no sound, respects "reduce motion"
function confetti(){
  if(RM)return;
  const c=document.createElement('canvas');c.className='confetti';c.setAttribute('aria-hidden','true');document.body.appendChild(c);
  const W=c.width=innerWidth,H=c.height=innerHeight,g=c.getContext('2d');
  const C=['#f59e0b','#ef4444','#22c55e','#3b82f6','#a855f7','#fde047','#ec4899'];
  const P=Array.from({length:150},()=>({x:W/2+(Math.random()-.5)*W*.5,y:H*.35,vx:(Math.random()-.5)*11,vy:-Math.random()*12-4,r:Math.random()*5+3,a:Math.random()*6,va:(Math.random()-.5)*.3,c:C[(Math.random()*C.length)|0],s:Math.random()>.5}));
  const t0=performance.now();
  (function f(t){
    g.clearRect(0,0,W,H);
    P.forEach(p=>{p.vy+=.32;p.vx*=.99;p.x+=p.vx;p.y+=p.vy;p.a+=p.va;g.save();g.translate(p.x,p.y);g.rotate(p.a);g.fillStyle=p.c;
      if(p.s)g.fillRect(-p.r,-p.r/2,p.r*2,p.r);else{g.beginPath();g.arc(0,0,p.r/1.6,0,6.3);g.fill()}g.restore()});
    if(t-t0<2600)requestAnimationFrame(f);else c.remove();
  })(t0);
}
const upiLink=()=>{const s=ST.settings,e=encodeURIComponent;return `upi://pay?pa=${s.upi}&pn=${e(s.payee||'')}&am=${ORD.amount}&cu=INR&tn=${e(ORD.code)}`};
const qrMake=t=>{const q=qrcode(0,'M');q.addData(t);q.make();return q};
// STORE_UPI in config.js (optional): the only UPI IDs this page may show. If the ID saved in the admin panel is not one of
// them (for example after someone got into the admin panel and changed it), the page stops payments instead of showing it.
const upiAllowed=()=>{const L=[].concat(CFG.STORE_UPI||[]).map(v=>String(v).trim().toLowerCase()).filter(Boolean);return !L.length||L.includes(String(ST.settings.upi||'').trim().toLowerCase())};
const upiOk=()=>/^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$/.test(ST.settings.upi||'')&&!/[<>"`]/.test(ST.settings.payee||'')&&upiAllowed();
const isIOS=()=>/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const isMob=()=>/android/i.test(navigator.userAgent)||isIOS();
const cpBtn=(v,what)=>`<button class="btn xs soft" data-copy="${esc(v)}" data-what="${what}">${I('copy')}Copy</button>`;
const cpIc=(v,what,lab)=>`<button type="button" class="ck-cp" data-copy="${esc(v)}" data-what="${what}" aria-label="${lab}">${I('copy')}</button>`;
let PAYTAB='qr';
/* step 1: the coupon box, then the two ways to pay (Scan QR · UPI ID), the payee check; at the bottom
   "Save QR" (phones, Scan QR) and "Payment done" */
function payStep(){
  giftStale();
  if(!upiOk())return sheet(1,`${bigI('alert','bad')}<p class="sm mut center">Please message support. Do not pay anywhere else.</p>`,`<a class="btn tg lg block" target="_blank" rel="noopener" href="${esc(tgLink(''))}">${I('tg')}Message support</a>`,
   {k:'paused',hero:`<small>Payment</small><div class="ck-t">Payment is paused</div>`,head:['Payment is paused','For your safety','']});
  const s=ST.settings,mob=isMob();
  if(OFFER!==false&&!ORD.payer&&!WAL)walLoad().then(()=>{if(walAsk()&&$('#offer'))return walAskStep();if($('#offer')&&(OFFER===false||WAL))offerUi()});
  if(+ORD.amount===0)return walletPaidStep();
  if(walAsk())return walAskStep();
  const a=inr(ORD.amount),T=[['qr','qr','Scan QR'],['id','phone','UPI ID']];
  sheet(1,`${giftLine()}<div id="offer">${offerHtml()}</div>
   <div class="ck-pay" data-tab="${PAYTAB}" style="--n:${T.length}">
    <div class="ck-seg" role="tablist" aria-label="How to pay"><i class="ck-pill" aria-hidden="true"></i>${T.map(([k,ic,l])=>`<button type="button" role="tab" aria-selected="${PAYTAB===k}" data-ckt="${k}">${I(ic)}${l}</button>`).join('')}</div>
    <div class="ck-pn qrp" role="tabpanel"><div class="qrw"><div class="qr"><img src="${qrMake(upiLink()).createDataURL(8,2)}" alt="UPI QR code to pay ${a}"><i class="ck-scan" aria-hidden="true"></i></div></div>
     <p class="ck-qrt">${I('qr')}<span>Scan the QR code and pay <b>${a}</b></span></p></div>
    <div class="ck-pn idp" role="tabpanel"><div class="ck-ids">
     <div><span>UPI ID</span><b>${esc(s.upi)}</b>${cpIc(s.upi,'UPI ID copied','Copy the UPI ID')}</div>
     <div><span>Amount</span><b>${a}</b>${cpIc(ORD.amount,'Amount copied','Copy the amount')}</div>
     <div><span>Order code</span><b class="code">${esc(ORD.code)}</b>${cpIc(ORD.code,'Code copied','Copy the order code')}</div></div>
     <p class="ck-note">In your UPI app: <b>Pay to UPI ID</b> → paste the ID → pay ${a}. Write the order code in the note.</p></div>
   </div>
   <p class="ck-safe">${I('shield')}<span>Pay only if your UPI app shows <b>${esc(s.payee)}</b>. Pay nowhere else.</span></p>
   ${s.note?`<p class="sm mut mt8">${esc(s.note)}</p>`:''}`,
   `<p class="ck-back">Paid? Come back here and tap <b>Payment done</b></p>`+(mob?`<div class="ck-row eq"><button class="btn line2 lg" data-saveqr>${I('dl')}Save QR</button><button class="btn pri lg" data-step="paid">Payment done ${I('next')}</button></div>`
     :`<button class="btn pri lg block" data-step="paid">Payment done ${I('next')}</button>`),
   {k:'pay',tab:PAYTAB,head:[`Pay ${a}`,'GPay, PhonePe, Paytm or any UPI app',''],hero:ckHero('Amount to pay')});
}
// a way to pay picked: the pill slides, the card grows / shrinks to the new panel, Save QR shows only with Scan QR
function ckTab(k,t){
  const w=t.closest('.ck-pay'),m=t.closest('.cko');if(!w||w.dataset.tab===k)return;PAYTAB=k;
  morph(t.closest('.ck-st'),()=>{w.dataset.tab=k;if(m)m.dataset.tab=k;w.querySelectorAll('[data-ckt]').forEach(b=>b.setAttribute('aria-selected',b===t))});
}
// the top of Pay (v137): the series first, then the medium and who it is for, a thin line, then the amount
function ckHero(lab){
  const pre=!!IT&&IT.buy_on===false,cut=(+ORD.coupon_off||0)+(+ORD.wallet_used||0),mrp=IT&&+IT.mrp>+ORD.amount?+IT.mrp:0,was=cut?Math.max(listP(),mrp):mrp;
  const chip=ORD.coupon_off?`<span class="ck-pl ok">${I('gift')}${esc(ORD.coupon_code||'Coupon')} −${inr(ORD.coupon_off)}</span>`:was>+ORD.amount?`<span class="ck-pl ok">${I('spark')}Save ${inr(was-ORD.amount)}</span>`:'';
  const pl=`${ORD.promo_uc&&ORD.promo_uc!==ORD.coupon_code?`<span class="ck-pl">${I('check')}Code ${esc(ORD.promo_uc)}</span>`:''}${ORD.wallet_used?`<span class="ck-pl">${I('card')}Wallet −${inr(ORD.wallet_used)}</span>`:''}`;
  return `<p class="ck-it">${esc(ORD.title||(IT&&IT.title)||'')}</p><div class="ck-tags">${pre?'<span>Pre-booking</span>':''}${ORD.lang?`<span>${ORD.lang==='hi'?'हिंदी माध्यम':'English medium'}</span>`:''}<span>${esc(String(ORD.name||'').split(' ')[0])} · ${esc(ORD.mobile)}</span><a href="#" data-redo>Change</a></div>
   <i class="ck-hl" aria-hidden="true"></i><small>${lab}</small><div class="amt ck-amt"><b data-n="${+ORD.amount}">${inr(ORD.amount)}</b>${was>+ORD.amount?`<s>${inr(was)}</s>`:''}${chip}</div>${pl?`<div class="ck-pls">${pl}</div>`:''}`;
}
/* ---------- coupon code + wallet (supabase_v52): applied on the server to this order; the page never sets a price ---------- */
let OFFER=null,WAL=null,CPN=true,PCN=false;   // PCN = an influencer code is on (Admin → Promotions): the box takes it too
   // CPN = the coupon box is on (Admin → Coupons & Refer → Coupons)
   // OFFER false = the server has no coupons yet (v52 not run) · WAL = {balance, code, …} of this number
async function walLoad(make){
  const m=ME();if(!m)return null;
  const au=appAuth(m.mobile);
  let r=au?await rpc('cbt_refer_wallet',{p_mobile:m.mobile,p_code:au.p_auth,p_device:au.p_device}):null;
  if(!r||!r.ok)r=await rpc('cbt_refer_me',{p_mobile:m.mobile,p_name:make?m.name:null});
  if(r.ok){WAL=r;if(OFFER===null)OFFER=true}else if(r.error==='missing'){OFFER=false;WAL=null}
  return r;
}
const listP=()=>+ORD.list_price||(+ORD.amount+(+ORD.coupon_off||0)+(+ORD.wallet_used||0));
// under the amount: the full price and what came off it
function priceSplit(){
  const cut=(+ORD.coupon_off||0)+(+ORD.wallet_used||0);if(!cut)return '';
  return `<div class="split"><s>${inr(listP())}</s>${ORD.coupon_off?`<span class="pill ok">${I('gift')}${esc(ORD.coupon_code||'Coupon')} −${inr(ORD.coupon_off)}</span>`:''}${ORD.wallet_used?`<span class="pill pri">${I('card')}Wallet −${inr(ORD.wallet_used)}</span>`:''}</div>`;
}
function offerHtml(){
  if(OFFER===false||ORD.payer)return '';
  const bal=WAL?(+WAL.balance||0):0,used=+ORD.wallet_used||0,can=bal+used;
  const box=CPN||PCN,si=!!(WAL&&WAL.signin)&&!used;
  if(!box&&!ORD.coupon_code&&!ORD.promo_uc&&can<=0&&!si)return '';
  return `<div class="offer">
   ${ORD.promo_uc&&ORD.promo_uc!==ORD.coupon_code?`<div class="cpok"><span class="cpk">${I('check')}</span><span class="grow"><b class="code">${esc(ORD.promo_uc)}</b><small>Code added</small></span></div>`:''}
   ${!box&&!ORD.coupon_code?'':ORD.coupon_code?`<div class="cpok"><span class="cpk">${I('check')}</span><span class="grow"><b class="code">${esc(ORD.coupon_code)}</b><small>Applied · you save ${inr(ORD.coupon_off)}</small></span><button type="button" class="cpx" data-cpx>Remove</button></div>`
    :`<div class="cpn"><div class="cpf">${I('gift')}<input id="cpi" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${CPN?'Have a coupon code?':'Have a code?'}" aria-label="Coupon code"><button type="button" class="cpb" data-cpgo>Apply</button></div></div>`}
   ${can>0?`<button type="button" class="walb${used?' on':''}" role="switch" aria-checked="${!!used}" data-wal><span class="hic ok">${I('card')}</span><span class="grow"><b>Use wallet balance</b><small>${used?`${inr(used)} used · ${inr(Math.max(0,can-used))} left`:`${inr(can)} available from Refer &amp; earn`}</small></span><span class="tgl" aria-hidden="true"></span></button>`:''}
   ${si?`<p class="sm mut wsi">Have wallet money? <a href="./">Sign in to the app</a> on this phone first, then come back and tap Buy now.</p>`:''}
   <div class="err" id="cper" role="alert"></div></div>`;
}
function offerUi(){const b=$('#offer');if(b)b.innerHTML=offerHtml()}
const OFERR={coupon:'This coupon code does not work for this test series.',coupon_off:'Coupons are not available right now.',coupon_expired:'This coupon has ended.',coupon_soon:'This coupon has not started yet.',coupon_used_up:'This coupon is used up — all of them are taken.',
  locked:'This order can no longer change. Close and tap Buy now again.',order:'This order was not found. Close and tap Buy now again.',busy:'Too many tries. Please wait a while and try again.',
  network:'No internet. Please try again.',item:'This series is not available right now.',
  signin:'To use your wallet, sign in to the student app on this phone with this number first.'};
async function offerGo(coupon,wallet,btn){
  const er=$('#cper');if(er)er.textContent='';
  if(btn){btn.disabled=true;btn.dataset.t=btn.innerHTML;btn.innerHTML='<span class="spin"></span>'}
  const r=await rpc('cbt_store_order_apply',Object.assign({p_code:ORD.code,p_mobile:ORD.mobile,p_coupon:coupon||'',p_wallet:!!wallet},wallet?appAuth(ORD.mobile)||{}:{}));
  if(btn&&btn.isConnected){btn.disabled=false;btn.innerHTML=btn.dataset.t}
  if(!r.ok){
    if(coupon&&PCN&&['coupon','coupon_off','missing'].includes(r.error)){
      if(r.error==='coupon_off')CPN=false;
      if(await promoGo(coupon))return;
      if(r.error!=='coupon'){offerUi();const e=$('#cper');if(e)e.textContent=OFERR.coupon;shake($('#cpi'));return}
    }
    if(r.error==='missing'){OFFER=false;offerUi();return}
    if(r.error==='coupon_off'){CPN=false;offerUi();toast(OFERR.coupon_off,'alert','bad');return}
    const e=$('#cper');if(e)e.textContent=OFERR[r.error]||'Something went wrong. Please try again.';shake($('#cpi')||$('.walb'));
    if(r.error==='order'||r.error==='locked')LSd('store_ord');
    return;
  }
  Object.assign(ORD,{amount:r.amount,list_price:r.list_price,coupon_code:r.coupon_code||'',coupon_off:r.coupon_off||0,wallet_used:r.wallet_used||0});
  if(WAL)WAL.balance=r.wallet_left;
  LSs('store_ord',ORD);
  if(coupon&&r.coupon_off)confetti();
  if(coupon&&PCN&&r.coupon_code)promoGo(r.coupon_code,true);   // a coupon with the same name as an influencer code counts for them too
  if(!(coupon&&r.coupon_off))toast(wallet?`Wallet used · ${inr(r.wallet_used)}`:'Updated',coupon?'gift':'card');   // a coupon shows as the green ticket
  payStep();
}
function cpGo(btn){const i=$('#cpi'),v=i?i.value.trim().toUpperCase():'';if(!v){const e=$('#cper');if(e)e.textContent='Type the coupon code first.';shake(i);return}
  if(!CPN&&PCN)return promoBtn(v,btn);   // coupons are off: the box takes only influencer codes
  offerGo(v,+ORD.wallet_used>0,btn)}
// v95: an influencer's code (Admin → Promotions) ties this order to them. No discount by itself.
async function promoGo(code,quiet){
  const r=await rpc('cbt_promo_use',{p_order:ORD.code,p_mobile:ORD.mobile,p_code:code});
  if(!r.ok||!r.applied)return false;
  ORD.promo_uc=code;LSs('store_ord',ORD);
  if(!quiet){toast(`Code ${code} added`,'check');payStep()}
  return true;
}
async function promoBtn(v,btn){
  const er=$('#cper');if(er)er.textContent='';
  if(btn){btn.disabled=true;btn.dataset.t=btn.innerHTML;btn.innerHTML='<span class="spin"></span>'}
  const ok=await promoGo(v);
  if(btn&&btn.isConnected){btn.disabled=false;btn.innerHTML=btn.dataset.t}
  if(!ok){const e=$('#cper');if(e)e.textContent=OFERR.coupon.replace('coupon code','code');shake($('#cpi'))}
}
/* v147: wallet money is there and this order does not use it → the student chooses first, so the QR never shows the wrong amount */
const walAsk=()=>!!(ORD&&!ORD.payer&&!ORD.wal_no&&+ORD.amount>0&&!+ORD.wallet_used&&WAL&&+WAL.balance>0);
function walAskStep(){
  const b=+WAL.balance,a=+ORD.amount,u=Math.min(a,b);
  sheet(1,`${giftLine()}<div id="offer">${offerHtml()}</div><p class="center">${bigI('card','ok')}</p><p class="center lg b">You have ${inr(b)} in your wallet</p>
   <p class="center sm mut mt4">Use it now and pay ${a-u?`only ${inr(a-u)}`:'nothing'} for this order.</p>`,
   `<button class="btn pri lg block" data-walyes>${I('check')}Use my wallet · pay ${inr(a-u)}</button><button class="btn line2 lg block mt8" data-walno>Keep it · pay ${inr(a)} by UPI</button>`,
   {k:'wask',head:['Use your wallet?','Your choice for this order',''],hero:ckHero('Amount to pay')});
}
/* the wallet pays the whole price: no UPI — the order goes to the admin for approval as it is */
function walletPaidStep(){
  sheet(1,`${giftLine()}<div class="offer"><button type="button" class="walb on" role="switch" aria-checked="true" data-wal><span class="hic ok">${I('card')}</span><span class="grow"><b>Use wallet balance</b><small>${inr(ORD.wallet_used)} used · tap to pay by UPI instead</small></span><span class="tgl" aria-hidden="true"></span></button><div class="err" id="cper" role="alert"></div></div>
   <div class="ck-perf" aria-hidden="true"></div>
   <div class="ck-kv"><div><span>Price</span><b>${inr(listP())}</b></div><div><span>Order code</span><b><span class="code">${esc(ORD.code)}</span><button type="button" class="ck-cp" data-copy="${esc(ORD.code)}" data-what="Code copied" aria-label="Copy the order code">${I('copy')}</button></b></div></div>
   <p class="ck-safe">${I('ok')}<span>${inr(listP())} ${ORD.coupon_off?`− coupon ${inr(ORD.coupon_off)} `:''}− wallet ${inr(ORD.wallet_used)} = <b>₹0 to pay</b></span></p>`,
   `<button class="btn pri lg block" id="wgo" data-walgo>${I('check')}Confirm order ${I('next')}</button>`,
   {k:'wal',head:['Paid from your wallet','Nothing to pay by UPI',''],hero:ckHero('Amount to pay')});
}
async function walGo(){
  const b=$('#wgo');if(b){b.disabled=true;b.innerHTML='<span class="spin"></span>Saving…'}
  const r=await rpc('cbt_store_paid',{p_code:ORD.code,p_mobile:ORD.mobile,p_payer:'Wallet balance',p_utr:''});
  if(!r.ok&&r.error==='network'){if(b){b.disabled=false;b.innerHTML=`${I('check')}Confirm order ${I('next')}`}return toast('No internet. Please try again.','alert','bad')}
  // v53: the wallet no longer covers this order (used elsewhere, or the order is older than 2 days): pay the rest by UPI
  if(!r.ok&&r.error==='wallet'){if(r.amount)ORD.amount=r.amount;ORD.wallet_used=r.amount?0:ORD.wallet_used;WAL=null;LSs('store_ord',ORD);toast('Your wallet does not cover this order any more. Please pay the amount shown.','alert','bad');return payStep()}
  if(r.gift_over)giftOff();
  ORD.payer='Wallet balance';ORD.utr='';LSs('store_ord',ORD);vStep();
}

/* ---------- Refer & earn: store?r=<code>. The link opens the store; a new student who buys gives the sharer the
   reward (₹25) in the wallet. The wallet cannot be withdrawn — it is used at checkout. ---------- */
const RC_OK=/^[a-z]{2,10}[0-9]{5,7}$/;
function captureRc(){
  const c=(new URLSearchParams(location.search).get('r')||'').trim().toLowerCase();
  if(RC_OK.test(c))LSs('store_rc',{c,at:Date.now()});
}
// once per number: tell the server who shared the link (it accepts only new students; it answers the same every time)
function rfJoin(){
  const m=ME(),r=LSg('store_rc',null);
  if(!m||!r||!RC_OK.test(r.c)||Date.now()-r.at>30*864e5||r.done===m.mobile)return;
  rpc('cbt_refer_join',{p_ref:r.c,p_mobile:m.mobile,p_name:m.name}).then(x=>{if(x&&x.ok){r.done=m.mobile;LSs('store_rc',r)}});
}
const rfUrl=c=>location.href.split(/[?#]/)[0]+'?r='+encodeURIComponent(c);
const rfMsg=c=>`${(CFG.SITE_NAME||'Aspiron Education')} — NEET / JEE test series with real exam pattern and All-India rank. I use it. Join with my link:\n${rfUrl(c)}`;
let RFN=0;
async function rfDraw(fetch){
  const box=$('#rfbox'),m=ME();if(!box||!m)return;
  if(fetch||!WAL||!WAL.code){
    if(!WAL||!WAL.code)box.innerHTML='<div class="skel box"></div><div class="skel box mt16"></div>';
    const n=++RFN,r=await walLoad(true);if(n!==RFN||VW!=='refer')return;
    if(!r.ok){box.innerHTML=emptyHtml(r.error==='network'?'alert':'gift',r.error==='missing'?'Refer & earn is coming soon':r.error==='network'?'No internet':'Could not load',r.error==='missing'?'Please check back in a little while.':'Please try again.',r.error==='missing'?'gold':'bad',r.error==='missing'?'':`<button class="btn pri" data-rfre>${I('next')}Try again</button>`);return}
  }
  const w=WAL,rw=inr(w.reward||25),url=rfUrl(w.code);
  box.innerHTML=`<div class="card rfhero"><span class="rfic">${I('gift')}</span><div class="grow"><span class="eyebrow">${w.active===false?'Paused for now':'Share & earn'}</span><h2>Get ${rw} for every friend who buys</h2><p>Share your link. When a new student opens it and buys any test series, ${rw} comes to your wallet. Use it to buy your next test series.</p></div></div>
   <div class="card rflink"><div class="card-h"><span class="hic">${I('share')}</span><div class="grow"><h3>Your link</h3><p class="sub">It opens this store · code <b class="code">${esc(w.code)}</b></p></div></div>
    <div class="rfu"><span class="mono">${esc(url)}</span>${cpBtn(url,'Link copied')}</div>
    <div class="row wrap rfa"><button class="btn pri" data-rfshare>${I('share')}Share link</button>${waUrlShare(rfMsg(w.code))}<button class="btn line" data-copy="${esc(rfMsg(w.code))}" data-what="Message copied">${I('copy')}Copy message</button></div></div>
   ${w.signin?`<div class="card rfn pri"><span>${I('lock')}Wallet</span><p class="sm mut mt4">To see your friends, earnings and wallet, sign in to the student app on this phone with ${esc(m.mobile)}.</p><a class="btn pri mt8" href="./">${I('next')}Open the app and sign in</a></div>`:`<div class="rfk">${[['user','Friends joined',w.joined,''],['bag','Friends bought',w.bought,'ok'],['gift','Total earned',inr(w.earned),'gold'],['card','Wallet balance',inr(w.balance),'pri']].map(([ic,l,v,k])=>`<div class="card rfn ${k}"><span>${I(ic)}${l}</span><b>${v}</b></div>`).join('')}</div>`}
   ${!w.signin&&(w.history||[]).length?`<div class="card"><div class="card-h"><span class="hic gold">${I('receipt')}</span><div class="grow"><h3>Wallet history</h3><p class="sub">Referral rewards and money we kept for you</p></div></div>
     <div class="list">${w.history.map(x=>`<div class="li"><span class="grow"><b>${esc(x.note||'')}</b><small>${x.order?esc(x.order)+' · ':''}${new Date(x.at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}</small></span><b class="${x.amount>0?'':'bad'}">${x.amount>0?'+':'−'}${inr(Math.abs(x.amount))}</b></div>`).join('')}</div>
     <p class="sm faint mt8">Wallet money is used only for test series purchases. It cannot be withdrawn.</p></div>`:''}
   <div class="card"><div class="card-h"><span class="hic vio">${I('info')}</span><h3>How it works</h3></div>
    <ol class="tl"><li><i>1</i><div><b>Share your link</b><p>On WhatsApp, Telegram or anywhere. It opens the store.</p></div></li>
     <li><i>2</i><div><b>Your friend buys a test series</b><p>Only new students count. Joining alone does not give money — the purchase does.</p></div></li>
     <li><i>3</i><div><b>${rw} comes to your wallet</b><p>After we approve their payment. One reward for each friend.</p></div></li>
     <li><i>4</i><div><b>Use it at checkout</b><p>Turn on “Use wallet balance” when you pay. Wallet money cannot be withdrawn to a bank or UPI.</p></div></li></ol></div>
   <p class="sm faint center mt16">${I('lock')} Your wallet belongs to ${esc(m.mobile)}.</p>`;
}
function waUrlShare(t){return `<a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t)}">${I('wa')}WhatsApp</a>`}
async function rfShare(){
  if(!WAL||!WAL.code)return;const t=rfMsg(WAL.code);
  if(navigator.share){try{await navigator.share({title:CFG.SITE_NAME||'Test series',text:t});return}catch(e){if(e&&e.name==='AbortError')return}}
  copy(t,'Message copied');
}
/* "Save QR to pay": the QR as a picture in the gallery. UPI apps pay a QR chosen from the gallery like a scanned one,
   while a pay link from a website to a personal UPI ID is often blocked (Google Pay: "exceeded the bank limit"). */
async function saveQr(){
  const q=qrMake(upiLink()),n=q.getModuleCount(),W=720,cell=Math.floor(560/(n+8)),qs=cell*(n+8),x0=(W-qs)/2,y0=96,c=document.createElement('canvas');
  c.width=W;c.height=y0+qs+170;
  const g=c.getContext('2d'),F='"Plus Jakarta Sans",system-ui,sans-serif';
  g.fillStyle='#fff';g.fillRect(0,0,W,c.height);g.textAlign='center';g.fillStyle='#0a1222';
  g.font='800 40px '+F;g.fillText('Scan & pay '+inr(ORD.amount),W/2,64);
  for(let r=0;r<n;r++)for(let k=0;k<n;k++)if(q.isDark(r,k))g.fillRect(x0+(k+4)*cell,y0+(r+4)*cell,cell,cell);
  g.font='700 30px '+F;g.fillText(ST.settings.payee||'',W/2,y0+qs+40);
  g.font='500 26px '+F;g.fillStyle='#475569';g.fillText('UPI ID: '+ST.settings.upi,W/2,y0+qs+86);g.fillText('Order code: '+ORD.code,W/2,y0+qs+128);
  const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));if(!blob)return toast('Could not save. Long-press the QR and save it.','alert','bad');
  const name='Pay-'+ORD.code+'.png',file=new File([blob],name,{type:'image/png'});
  let saved=false;
  // iPhone: the share sheet has "Save Image" (to Photos); a download would go to Files instead
  if(isIOS()&&navigator.canShare&&navigator.canShare({files:[file]})){
    try{await navigator.share({files:[file]});saved=true}catch(e){if(e&&e.name==='AbortError')return}
  }
  if(!saved){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)}
  toast('QR saved — open your UPI app → Scan → Gallery','qr');
  setTimeout(()=>{const b=$('[data-step=paid]');if(b)b.classList.add('nudge')},800);
}
// message for the support chat (Telegram / WhatsApp); the student sends the payment screenshot with it
// the order is a pre-booking: the series is still coming soon
const preOrd=()=>{const x=ORD&&ST.items.find(i=>i.id===ORD.item);return !!x&&x.buy_on===false}
const ordItem=()=>ORD&&ST.items.find(i=>i.id===ORD.item);
const shipTxt=a=>a?[a.name,a.phone,a.line1,a.line2,`${a.city}, ${a.state} - ${a.pin}`].filter(Boolean).join(', '):'';
function tgText(){const x=ordItem(),bk=isBook(x);return `Payment done ✅\nOrder code: ${ORD.code}\n${bk?'Book':'Series'}: ${ORD.title}${bk?` (${bkPrint(x)?'Printed book':'PDF'})`:''}${preOrd()?' (Pre-booking)':''}${ORD.gift?`\nFree gift${gfIds(ORD.gift).length>1?'s':''}: ${ORD.gift_title}`:''}${bk&&bkPrint(x)&&ORD.ship?`\nDeliver to: ${shipTxt(ORD.ship)}`:''}${ORD.lang?`\nMedium: ${ORD.lang==='hi'?'Hindi (हिंदी)':'English'}`:''}${ORD.coupon_off||ORD.wallet_used?`\nPrice: ${inr(listP())}${ORD.coupon_off?`\nCoupon: ${ORD.coupon_code} (−${inr(ORD.coupon_off)})`:''}${ORD.wallet_used?`\nWallet used: ${inr(ORD.wallet_used)}`:''}`:''}\nAmount: ${inr(ORD.amount)}\nStudent name: ${ORD.name}\nMobile: ${ORD.mobile}\nPaid from account of: ${ORD.payer||'-'}\nUTR / Transaction ID: ${ORD.utr||'-'}\n📎 Payment screenshot attached`}
/* step 2: who paid (account holder name) + UTR, saved with the order */
function paidStep(){
  sheet(2,`<div class="fld"><label for="py">Name on the account you paid from <span class="req">*</span></label><div class="inp-wrap">${I('user')}<input class="inp" id="py" maxlength="60" autocomplete="off" value="${esc(ORD.payer||'')}" placeholder="As shown in your UPI app, e.g. Ramesh Kumar"></div><span class="hint">If a parent or friend paid, write their name.</span></div>
   <div class="fld mt12"><label for="pu">UTR / Transaction ID <span class="mut">(recommended)</span></label><div class="inp-wrap">${I('receipt')}<input class="inp mono" id="pu" maxlength="30" inputmode="text" autocomplete="off" value="${esc(ORD.utr||'')}" placeholder="12-digit number in your UPI app"></div></div>
   <details class="hint2"><summary>${I('info')}Where do I find the UTR?</summary><p>Open your UPI app → payment history → tap this payment. Look for <b>UTR</b>, <b>UPI Ref No.</b> or <b>Transaction ID</b> (usually 12 digits).</p></details>
   ${bkPrint(ordItem())?shipForm():''}
   <div class="err" id="er" role="alert"></div>`,
   `<button class="btn pri lg block" id="pgo" data-paidgo>Save &amp; continue ${I('next')}</button>`,
   {head:['Payment details','Takes 20 seconds',''],hero:`<small>Step 2 of 3</small><div class="ck-t">Who paid?</div><p>This helps us find your payment quickly</p>`});
}
/* a printed book: where to post it (asked once, kept on this phone for the next order) */
const SHIPF=[['sh_n','name','Full name','user',60,'name','Who receives the book'],['sh_p','phone','Mobile number','phone',14,'tel','10-digit number for the courier'],
  ['sh_1','line1','House / street / area','home',120,'address-line1','e.g. 12, Gandhi Nagar, near post office'],['sh_2','line2','Landmark (optional)','pin',120,'address-line2',''],
  ['sh_c','city','City','pin',40,'address-level2',''],['sh_s','state','State','globe',40,'address-level1',''],['sh_z','pin','PIN code','qr',6,'postal-code','6 digits']];
function shipForm(){
  const a=ORD.ship||LSg('store_ship',null)||{name:ORD.name,phone:ORD.mobile};
  return `<div class="shipbox mt16"><div class="card-h"><span class="hic gold">${I('books')}</span><div class="grow"><h3>Delivery address</h3><p class="sub">We post your printed book here after approving the payment.</p></div></div>
   <div class="shipg">${SHIPF.map(([id,k,l,ic,mx,ac,ph])=>`<div class="fld${k==='line1'||k==='line2'?' full':''}"><label for="${id}">${l}${k==='line2'?'':' <span class="req">*</span>'}</label><div class="inp-wrap">${I(ic)}<input class="inp" id="${id}" maxlength="${mx}" autocomplete="${ac}"${k==='phone'||k==='pin'?' inputmode="numeric"':''} value="${esc((a&&a[k])||'')}" placeholder="${esc(ph)}"></div></div>`).join('')}</div></div>`;
}
function shipRead(){
  const v=k=>{const f=SHIPF.find(z=>z[1]===k),e=f&&$('#'+f[0]);return e?e.value.trim().replace(/\s+/g,' ').replace(/[<>"`\\]/g,''):''};
  const a={name:v('name').slice(0,60),phone:v('phone').replace(/\D/g,'').slice(-10),line1:v('line1').slice(0,120),line2:v('line2').slice(0,120),city:v('city').slice(0,40),state:v('state').slice(0,40),pin:v('pin').replace(/\D/g,'').slice(0,6)};
  const bad=a.name.length<2?['name','Please write the name of the person who receives the book.']:!/^[6-9]\d{9}$/.test(a.phone)?['phone','Please enter a valid 10-digit mobile number for delivery.']
    :a.line1.length<5?['line1','Please write the house, street and area.']:a.city.length<2?['city','Please write the city.']:a.state.length<2?['state','Please write the state.']:!/^[1-9]\d{5}$/.test(a.pin)?['pin','Please enter the 6-digit PIN code.']:null;
  return {a,bad};
}
async function paidGo(){
  const py=$('#py').value.trim(),pu=$('#pu').value.replace(/[^A-Za-z0-9]/g,'').toUpperCase(),er=$('#er');
  if(py.length<2){er.textContent='Please write the name on the account you paid from.';shake($('#py'));return}
  if(pu&&pu.length<6){er.textContent='This UTR looks too short. Check it, or leave it empty.';shake($('#pu'));return}
  const pr=bkPrint(ordItem()),sh=pr?shipRead():null;
  if(sh&&sh.bad){const f=SHIPF.find(z=>z[1]===sh.bad[0]);er.textContent=sh.bad[1];shake($('#'+f[0]));return}
  const b=$('#pgo');b.disabled=true;b.innerHTML='<span class="spin"></span>Saving…';er.textContent='';
  if(sh){
    const s2=await rpc('cbt_store_ship',{p_code:ORD.code,p_mobile:ORD.mobile,p_ship:sh.a});
    if(!s2.ok&&!['missing','server','locked'].includes(s2.error)){b.disabled=false;b.innerHTML=`Save &amp; continue ${I('next')}`;
      return er.textContent=s2.error==='address'?'Please check the delivery address.':s2.error==='print_off'?'Printed books are not sent right now. Please message support about this order.':s2.error==='network'?'No internet. Please try again.':s2.error==='busy'?'Too many tries. Please wait a while and try again.':'Could not save the address. Please try again.'}
    ORD.ship=sh.a;LSs('store_ship',sh.a);
  }
  const P={p_code:ORD.code,p_mobile:ORD.mobile,p_payer:py,p_utr:pu};let r=await rpc('cbt_store_paid',P);
  if(!r.ok&&(r.error==='server'||r.error==='busy'||r.error==='network')){await new Promise(z=>setTimeout(z,1500));r=await rpc('cbt_store_paid',P)}
  if(!$('#pgo'))return;
  b.disabled=false;b.innerHTML=`Save &amp; continue ${I('next')}`;
  // if the server is not updated yet, the details still go in the chat message
  if(!r.ok&&r.error!=='missing'&&r.error!=='server'){
    if(r.error==='network')return er.textContent='No internet. Please try again.';
    if(r.error==='order'){LSd('store_ord');return er.textContent='This order was not found. Please close and tap Buy again.'}
  }
  if(r.gift_over)giftOff();
  // not saved on the server (busy): the details still go in the chat message, and are sent again when the store opens or the chat button is tapped
  ORD.payer=py;ORD.utr=pu;ORD.unsv=r.ok?0:1;LSs('store_ord',ORD);vStep();
}
async function paidAgain(o){
  if(!o||!o.unsv||!o.payer)return;
  const r=await rpc('cbt_store_paid',{p_code:o.code,p_mobile:o.mobile,p_payer:o.payer,p_utr:o.utr||''});
  if(r.ok){if(r.gift_over){o.gift='';o.gift_title=''}o.unsv=0;const l=LSg('store_ord',null);if(l&&l.code===o.code)LSs('store_ord',o)}
}
const tgLink=txt=>'https://t.me/'+encodeURIComponent(tgUser())+(txt?'?text='+encodeURIComponent(txt):'');
// WhatsApp support from config.js. With the number (SUPPORT_WA_NUMBER) the message is already written in the chat,
// like Telegram; a wa.me/message link can't take a message, so then it is only copied.
const waNum=(()=>{let n=String(CFG.SUPPORT_WA_NUMBER||'').replace(/\D/g,'');if(n.length===10)n='91'+n;return n.length>=11&&n.length<=15?n:''})();
const waUrl=txt=>{const v=String(CFG.SUPPORT_WA||'').trim(),n=waNum||(/^https:\/\//.test(v)?'':v.replace(/\D/g,''));
  return n.length>=10?'https://wa.me/'+n+(txt?'?text='+encodeURIComponent(txt):''):/^https:\/\//.test(v)?v:''};
/* ---------- Help: choose WhatsApp or Telegram (chat only) ---------- */
function supHtml(){
  const wa=waUrl(''),tg=tgUser()?tgLink(''):'';
  return `<div class="supgrid">${wa?`<a class="supb wa" href="${esc(wa)}" target="_blank" rel="noopener"><span class="si">${I('wa')}</span><span class="grow"><b>WhatsApp</b><small>Chat with support</small></span>${I('ext','go')}</a>`:''}${tg?`<a class="supb tg" href="${esc(tg)}" target="_blank" rel="noopener"><span class="si">${I('tg')}</span><span class="grow"><b>Telegram</b><small>Chat with support</small></span>${I('ext','go')}</a>`:''}</div>`;
}
function helpSheet(){
  ovSet(modal({t:'Chat with support',s:'Questions about a series, payment or login',cls:'narrow',
   body:`${supHtml()}<p class="sm mut center mt12">Chat only — calls are not available.${ORD&&ORD.code?` Your order code: <b class="code">${esc(ORD.code)}</b>`:''}</p>`}));
}
/* the Menu (v131): the ☰ button at the top left of phones opens a drawer from the left — every page, My books, your
   order, your exam, the theme and the store's pages. A row goes to its page after the drawer has closed (data-mgo), so
   the phone's Back button still comes back to Home. */
function menuSheet(){
  const m=ME(),c=course(),o=lastOrd(),mb=bkList().length,nb=BOOKS().length,s=themeSaved(),r=LOADED===1?rvStat():{count:0},
   help=!!(waUrl('')||tgUser()),T=[['','auto','Auto'],['light','sun','Light'],['dark','moon','Dark']],nm=CFG.SITE_NAME||'Aspiron Education';
  const row=(at,ic,k,l,sub,on,tag)=>`<button type="button" class="dr-i${on?' on':''}" ${at}${on?' aria-current="page"':''}><span class="dr-ic ${k}">${I(ic)}</span><span class="grow"><b>${l}</b>${sub?`<small>${esc(sub)}</small>`:''}</span>${tag||''}${I('cr','dr-cr')}</button>`;
  const L=[['faq.html','FAQ'],['about.html','About'],['contact.html','Contact'],['privacy.html','Privacy'],['terms.html','Terms'],['refund.html','Refunds']];
  ovSet(`<div class="modal drw" role="dialog" aria-modal="true" aria-label="Menu">
   <div class="drw-h"><span class="grow drw-wm" aria-label="${esc(nm)} store"><span class="bmk" aria-hidden="true"><i class="bmk-w"><i class="bmk-s"></i></i><span class="bmk-e">EDUCATION</span></span></span><button class="ibtn" data-close aria-label="Close the menu">${I('x')}</button></div>
   <div class="drw-b">
    ${m?`<button type="button" class="drw-me" data-mgo="me"><span class="av">${esc(m.name[0].toUpperCase())}</span><span class="grow"><b>${esc(m.name)}</b><small>${esc([CN[c],m.cls].filter(Boolean).join(' · '))} · ${esc(m.mobile)}</small></span>${I('cr','dr-cr')}</button>`:''}
    <p class="drw-g">Store</p>
    <nav class="drw-l" aria-label="Store pages">
     ${row('data-mgo="home"','home','info','Home',CN[c]+' test series',VW==='home')}
     ${BKO.on?row('data-mgo="books"','bookopen','vio','Books &amp; PDFs',nb?plural(nb,'book')+' · Class 10 · 12':'Sample papers',VW==='books','<em class="drw-new">New</em>'):''}
     ${row('data-mgo="orders"','receipt','ok','My orders',mb?plural(mb,'book order'):'Order, books, test series',VW==='orders')}
     ${row('data-mgo="search" data-focus','search','pri','Search','Test series & books',VW==='search')}
     ${row('data-mgo="reviews"','star','gold','Reviews',r.count?r.avg.toFixed(1)+' ★ · '+plural(r.count,'review'):'From our students',VW==='reviews')}
     ${row('data-mgo="refer"','gift','rose','Refer &amp; earn',WAL&&WAL.balance?'Wallet '+inr(WAL.balance):'Earn wallet money',VW==='refer')}
    </nav>
    <p class="drw-g">Help</p>
    <nav class="drw-l" aria-label="Help">
     ${o?row('data-mgo="orders"','card','gold','Your open order',o.code+' · '+inr(o.amount),false):''}
     ${row('data-mgo="help"','help','info','Help &amp; FAQ','How to buy · payments',VW==='help')}
     ${help?row('data-help','chat','ok','Chat with us','Telegram · WhatsApp',false):''}
     ${row('data-mgo="me"','user','pri','Profile &amp; settings','Your details · sign out',VW==='me')}
    </nav>
    <p class="drw-g" id="dcl">Your exam</p>
    <div class="mcrs" role="radiogroup" aria-labelledby="dcl">${Object.keys(CN).map(k=>`<button type="button" role="radio" aria-checked="${k===c}" data-course="${k}">${CN[k]}</button>`).join('')}</div>
    <p class="drw-g" id="dtl">Theme</p>
    <div class="seg tseg" role="radiogroup" aria-labelledby="dtl">${T.map(([k,ic,l])=>`<button type="button" role="radio" class="${k===s?'on':''}" aria-checked="${k===s}" data-theme-set="${k}">${I(ic)}${l}</button>`).join('')}</div>
    <p class="drw-safe">${I('shield')}<span><b>Safe UPI payment.</b> Every order has its own code. We never ask for your UPI PIN or OTP.</span></p>
    <nav class="drw-ft" aria-label="About the store">${L.map(([h,l])=>`<a href="${h}">${l}</a>`).join('')}</nav>
   </div></div>`);
  $$('[data-menu]').forEach(b=>b.setAttribute('aria-expanded','true'));
}
/* ⓘ info buttons (v132): the store's explanations are not written out on the page any more. The line under a page's
   title, Books' points, a card's small line, the text of an empty box and the reviews note are hidden, and an ⓘ next to
   their heading shows them in a small bubble. One observer does it for every page, so text drawn later gets its ⓘ too.
   Sheets (checkout, forms, menu) keep their words on screen: they guide a payment. */
const TIPB=[['.ph','.ps,.bkpts','h1,.ph-t'],['.card-h','.sub','h3'],['.card.empty','p','h4'],['.tipbox','.tip','.tiph']];
let TIPQ=0,TIPO=null;
function tipify(){
  for(const [b,t,h] of TIPB)document.querySelectorAll(b).forEach(box=>{
    if(box.closest('.ov,.tipp'))return;
    const tips=[...box.querySelectorAll(t)].filter(e=>e.closest(b)===box),hd=box.querySelector(h);
    if(!tips.length||!hd||hd.closest('button,a'))return;
    box.dataset.tipd='';tips.forEach(e=>e.classList.add('tip'));
    if(!hd.querySelector('.ib'))hd.insertAdjacentHTML('beforeend',`<button type="button" class="ib" data-tip aria-label="More information" aria-expanded="false">${I('info')}</button>`);
  });
}
function tipOpen(b){
  const again=TIPO&&TIPO.b===b;tipClose();if(again)return;
  const box=b.closest('[data-tipd]');if(!box)return;
  const p=document.createElement('div');p.className='tipp';p.id='tipp';p.setAttribute('role','dialog');p.setAttribute('aria-label','More information');
  box.querySelectorAll('.tip').forEach(e=>{if(e.closest('[data-tipd]')!==box)return;const c=e.cloneNode(true);c.classList.remove('tip');c.removeAttribute('id');c.querySelectorAll('[id]').forEach(z=>z.removeAttribute('id'));p.appendChild(c)});
  if(!p.childNodes.length)return;
  document.body.appendChild(p);b.setAttribute('aria-expanded','true');b.setAttribute('aria-controls','tipp');TIPO={b,p};tipPlace();
}
function tipPlace(){
  if(!TIPO)return;const r=TIPO.b.getBoundingClientRect(),p=TIPO.p,W=document.documentElement.clientWidth,w=Math.min(320,W-24);
  p.style.width=w+'px';const x=Math.max(12,Math.min(r.left+r.width/2-w/2,W-w-12)),h=p.offsetHeight,up=r.bottom+10+h>innerHeight-12&&r.top-10-h>12;
  p.classList.toggle('up',up);p.style.left=x+'px';p.style.top=(up?r.top-10-h:r.bottom+10)+'px';p.style.setProperty('--ax',Math.round(r.left+r.width/2-x)+'px');
}
function tipClose(){if(!TIPO)return;TIPO.b.setAttribute('aria-expanded','false');TIPO.p.remove();TIPO=null}
new MutationObserver(()=>{if(!TIPQ)TIPQ=requestAnimationFrame(()=>{TIPQ=0;tipify()})}).observe(document.body,{childList:true,subtree:true});
addEventListener('scroll',tipClose,{passive:true});addEventListener('resize',tipClose);
// no support chat set up: hide every "Chat with support"
function supportUi(){
  const any=!!(waUrl('')||tgUser());
  $$('[data-help]').forEach(e=>e.hidden=!any);
  const s=$('#sup');if(s)s.innerHTML=any?`<div class="card supc"><div class="card-h"><span class="hic ok">${I('chat')}</span><div class="grow"><h3>Chat with support</h3><p class="sub">Questions about a series, payment or login — chat only, calls are not available.</p></div></div>${supHtml()}</div>`:'';
}
/* step 3 (last): summary of what goes in the chat message (editable), then verify on Telegram / WhatsApp.
   v137: once the message is sent, the same step shows where the order is (Waiting → Approved / Not approved). */
// the receipt lines (also under "View" on the Waiting card)
function sumHtml(){
  const v=x=>x?esc(x):'<i class="nil">—</i>',bk=isBook(ordItem());
  return `<div class="sum">
   <dl><div><dt>${bk?'Book':'Series name'}</dt><dd>${esc(ORD.title)}</dd></div>${ORD.gift?`<div><dt>Free gift${gfIds(ORD.gift).length>1?'s':''}</dt><dd>${esc(ORD.gift_title)}</dd></div>`:''}${ORD.ship&&bk?`<div><dt>Deliver to</dt><dd>${esc(shipTxt(ORD.ship))}</dd></div>`:''}${ORD.lang?`<div><dt>Medium</dt><dd>${ORD.lang==='hi'?'हिंदी':'English'}</dd></div>`:''}${ORD.coupon_off?`<div><dt>Coupon</dt><dd>${esc(ORD.coupon_code)} · −${inr(ORD.coupon_off)}</dd></div>`:''}${ORD.wallet_used?`<div><dt>Wallet used</dt><dd>${inr(ORD.wallet_used)}</dd></div>`:''}<div><dt>Amount</dt><dd>${inr(ORD.amount)}</dd></div></dl>
   <dl><div><dt>Student name</dt><dd>${v(ORD.name)}</dd></div><div><dt>Mobile no.</dt><dd>${esc(ORD.mobile)}</dd></div></dl>
   <dl><div><dt>Order code</dt><dd class="code">${esc(ORD.code)}</dd></div><div><dt>Paid from account of</dt><dd>${v(ORD.payer)}</dd></div><div><dt>UTR / Transaction ID</dt><dd class="code">${v(ORD.utr)}</dd></div></dl></div>`;
}
function vStep(){
  const sent=ORD&&ORD.code?SENT()[ORD.code]:null;
  if(sent)return waitStep(sent);
  const tg=tgUser(),wa=waUrl(''),msg=tgText(),two=!!(tg&&wa),bk=isBook(ordItem());
  sheet(3,`<div class="ck-rc"><small>Amount</small><b>${inr(ORD.amount)}</b></div>
   <div class="ck-perf" aria-hidden="true"></div>
   ${sumHtml()}
   <div class="callout gold mt12">${I('info')}<span>Is message ke saath apna <b>payment screenshot</b> zaroor bhejein — verification ke liye.</span></div>
   ${bk?`<div class="callout info mt12">${I('bookopen')}<span>${bkPrint(ordItem())?'After approval we post the book to your address. You can check the status in <b>Books → My books</b>.':'After approval your PDF opens in <b>Books → My books</b> on this phone (order code + this number).'}</span></div>`:''}`,
   `<div class="${two?'ck-two':'ck-fi1'}">${tg?`<a class="btn tg lg block vbtn" data-verify="tg" target="_blank" rel="noopener" href="${esc(tgLink(msg))}">${I('tg')}${two?'Telegram':'Verify on Telegram'}</a>`:''}${wa?`<a class="btn wa lg block vbtn" data-verify="wa" target="_blank" rel="noopener" href="${esc(waUrl(msg))}">${I('wa')}${two?'WhatsApp':'Verify on WhatsApp'}</a>`:''}</div>`,
   {head:['Your receipt','Check it once',`<button type="button" class="btn sm line" data-edit>${I('edit')}Edit</button>`],
    hero:`<small>Order placed</small><div class="ck-t">Thank you, ${esc(String(ORD.name||'').split(' ')[0])}!</div><p>Last step: send it to us on chat to verify</p>`});
}
/* v137: orders whose message was sent on chat, kept on this phone (store_sent: code → item, title, amount, mobile,
   via, at, st = pending | paid | rejected | gone, ok_at, seen). The Waiting card and the store page read it; the server
   answers with cbt_store_order_status(code, mobile) (supabase_v137_order_status.sql). */
const SENT=()=>{const m=LSg('store_sent',{});return m&&typeof m==='object'?m:{}};
function sentSet(code,o){
  if(!CODE_OK(code))return;const m=SENT();m[code]=Object.assign(m[code]||{},o);
  Object.keys(m).sort((a,b)=>(m[b].at||0)-(m[a].at||0)).slice(12).forEach(k=>delete m[k]);
  LSs('store_sent',m);
}
// the chat button was tapped: remember it, then (once the chat has opened) the step shows "Waiting for verification"
function sentMark(via){
  if(!ORD||!ORD.code)return;paidAgain(ORD);const was=SENT()[ORD.code];
  sentSet(ORD.code,{item:ORD.item,title:ORD.title,amount:+ORD.amount,mobile:ORD.mobile,lang:ORD.lang||'',gift:ORD.gift||'',gift_title:ORD.gift_title||'',via:via==='tg'?'tg':'wa',at:was&&was.at||Date.now(),st:was&&was.st||'pending'});
  if(!was)setTimeout(()=>{if($('.cko'))vStep()},700);
}
const hhmm=t=>new Date(t).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'});
const dayT=t=>(new Date(t).toDateString()===new Date().toDateString()?'Today':new Date(t).toLocaleDateString('en-IN',{day:'numeric',month:'short'}))+', '+hhmm(t);
const tkLi=(c,ic,b,sm)=>`<li class="tk ${c}"><span class="tk-d">${I(ic)}</span><div><b>${b}</b>${sm?`<small>${sm}</small>`:''}</div></li>`;
const thumbOf=t=>esc((String(t||'').trim().split(/\s+/)[0]||'A').slice(0,4).toUpperCase());
function waitStep(S){
  const st=S.st==='paid'||S.st==='rejected'?S.st:'pending',via=S.via==='tg'?'Telegram':'WhatsApp',x=ordItem(),bk=isBook(x),pr=bk&&bkPrint(x);
  const msg=tgText(),link=S.via==='tg'?(tgUser()?tgLink(msg):waUrl(msg)):(waUrl(msg)||(tgUser()?tgLink(msg):'')),lg=ORD.lang?(ORD.lang==='hi'?'हिंदी':'English'):'';
  const paidL=tkLi('ok','check',`Paid ${inr(ORD.amount)}`,[ORD.payer&&ORD.payer!=='Wallet balance'?'From '+esc(ORD.payer):ORD.payer?'Wallet balance':'',ORD.utr?'UTR '+esc(ORD.utr):''].filter(Boolean).join(' · ')),
   sentL=tkLi('ok','check',st==='pending'?`${via} opened`:`Sent on ${via}`,st==='pending'?'Press Send there and add the payment screenshot':S.at?dayT(S.at):''),
   last=bk?(pr?'Book sent to your address':'PDF ready in My books'):'Subscription active',
   lastS=bk?(pr?'We post it after approval':'Books → My books on this phone'):`Opens in the student app on ${esc(ORD.mobile)}`,
   hero=(t,ic,k)=>`${ic?`<span class="ck-big ${k||''}" aria-hidden="true">${I(ic)}</span>`:`<small>${via} opened</small>`}<div class="ck-t">${t}</div><p>Order <span class="code">${esc(ORD.code)}</span> · ${inr(ORD.amount)}</p>`;
  clearTimeout(POLL.t);
  if(st!=='pending')banHide(ORD.code);   // the card itself is the notice
  if(st==='paid'){
    sheet(3,`<div class="ck-ready"><span class="ck-th">${thumbOf(ORD.title)}</span><div class="grow"><b>${esc(ORD.title)}</b><small>${lg?lg+' · ':''}${bk?(pr?'Printed book':'PDF'):`active on ${esc(ORD.mobile)}`}</small></div></div>${ORD.gift?`<div class="gf-ln on"><span class="gf-li">${I('gift')}</span><div class="grow"><small>Your free gift${gfIds(ORD.gift).length>1?'s':''}</small><b>${esc(ORD.gift_title)}</b></div></div>`:''}
     <ol class="ck-trk">${paidL}${sentL}${tkLi('ok','check','Payment checked','')}${tkLi('ok','check',last,'')}</ol>`,
     bk?`<button class="btn okg lg block" data-okbooks>${I('bookopen')}Open My books ${I('next')}</button>`:`<a class="btn okg lg block" href="./">Open in student app ${I('next')}</a>`,
     {k:'ok',only:1,okn:1,nic:'check',alldone:1,cls:'ck-ok',head:['Ready to start',`Approved${S.ok_at?' · '+dayT(S.ok_at):''}`,''],
      hero:hero(bk?'Your order is approved!':'Your subscription is approved!','check')});
    const m=LSg('store_ckok',{});if(!m[ORD.code]){m[ORD.code]=1;LSs('store_ckok',m);setTimeout(confetti,500)}
    POLL.n=0;return pollGo(1500);
  }
  if(st==='rejected'){
    const hm=`Hi, my payment was not approved.\nOrder code: ${ORD.code}\nAmount: ${inr(ORD.amount)}\nMobile: ${ORD.mobile}`,wa=waUrl(hm),sup=wa||(tgUser()?tgLink(hm):'');
    sheet(3,`<ol class="ck-trk">${paidL}${sentL}${tkLi('bad','x','Not approved','We could not match this payment with your order')}</ol>
     <p class="ck-calm">${I('info')}<span>Do not pay again. Message support with your order code and the payment screenshot — we will sort it out.</span></p>`,
     sup?`<a class="btn ${wa?'wa':'tg'} lg block" target="_blank" rel="noopener" href="${esc(sup)}">${I(wa?'wa':'tg')}Message support</a>`:'',
     {k:'bad',only:1,nic:'alert',cls:'ck-bad',head:['Not approved','Message support',''],hero:hero('Not approved','x','bad')});
    POLL.n=0;return pollGo(1500);
  }
  sheet(3,`<ol class="ck-trk">${paidL}${sentL}${tkLi('now','clock','Checking your payment','Usually takes a few minutes')}${tkLi('off','lock',last,lastS)}</ol>
   <div class="ck-rcm"><span class="ck-rci">${I('receipt')}</span><div class="grow"><b>Your receipt</b><small>${esc(ORD.title)}${lg?' · '+lg:''}${ORD.gift?' + free gift':''}</small></div><button type="button" class="ck-lnk" data-rcv aria-expanded="false">View</button></div>
   <div class="ck-rcx" hidden>${sumHtml()}</div>
   <p class="ck-calm">${I('info')}<span>You can close this page. When it is approved you will see it in the store — <b>no need to pay again</b>.</span></p>`,
   `<div class="ck-wait" role="status"><span class="spin" aria-hidden="true"></span>Waiting for verification</div>${link?`<a class="btn ${/^https:\/\/t\.me/.test(link)?'tg':'wa'} lg block" href="${esc(link)}" target="_blank" rel="noopener">${I(/^https:\/\/t\.me/.test(link)?'tg':'wa')}Message not sent? Send again</a>`:''}`,
   {k:'wait',only:1,nic:'clock',head:['Status','Updates here by itself',''],hero:hero('We are checking it')});
  POLL.n=0;pollGo(1200);
}
// while the Waiting / Approved / Not approved card is open (and the page is on screen) it asks the server again: an
// admin can approve an order and reject it later (or the other way round), and the card follows the latest answer.
// Waiting: every 8 s, then less often; Approved / Not approved: every 30 s, then every minute
const POLL={t:0,n:0},PK='.cko[data-k=wait],.cko[data-k=ok],.cko[data-k=bad]';
function pollGo(ms){clearTimeout(POLL.t);POLL.t=setTimeout(pollTick,ms)}
async function pollTick(){
  if(!$(PK)||!ORD)return;
  if(document.hidden)return pollGo(4000);
  const code=ORD.code,r=await rpc('cbt_store_order_status',{p_code:code,p_mobile:ORD.mobile});
  if(!$(PK)||!ORD||ORD.code!==code)return;
  if(!r.ok&&(r.error==='missing'||r.error==='order'))return;   // the server is not updated yet, or the order was deleted
  if(r.ok&&sentNew(code,r.status)){OWNS=ownSet();banDraw();if(LOADED===1)draw(false);return vStep()}
  POLL.n++;pollGo($('.cko[data-k=wait]')?(POLL.n<20?8000:POLL.n<50?20000:60000):(POLL.n<10?30000:60000));
}
// the server's answer differs from what this phone remembers: keep the new one (and show its banner again)
function sentNew(code,st){
  const o=SENT()[code];st=st==='paid'||st==='rejected'?st:'pending';if(!o||o.st===st)return false;
  sentSet(code,{st,ok_at:Date.now(),seen:false});return true;
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&$(PK))pollGo(300)});
/* the store page: "Payment is being checked" (yellow), "Subscription approved" (green) or "Not approved" (red) for
   orders sent from this phone with this number; an approved series says "Bought" instead of Buy now */
let OWNS=new Set();
function ownSet(){const m=ME(),S=SENT();return new Set(Object.values(S).filter(o=>m&&o&&o.mobile===m.mobile&&o.st==='paid').flatMap(o=>[o.item,...gfIds(o.gift)]).filter(Boolean))}
/* 27 Dec: a notice is news, not a fixture. Approved / Not approved shows during ONE visit (once it was really on the
   screen, the next opening of the store does not show it again); every notice has an X. What was hidden or seen stays in
   My orders (all = true), except an approval: that series says "Bought". A waiting or refused order is not shown when the
   same series was bought with another order. A new answer of the server (sentNew) shows again, once. */
let SHOWN=[];
function banList(all){
  const m=ME(),S=SENT(),now=Date.now();if(!m)return [];
  return Object.entries(S).filter(([c,o])=>o&&o.mobile===m.mobile&&CODE_OK(c)&&(!o.seen||(all?o.st!=='paid':SHOWN.includes(c)))&&(o.st==='paid'||!OWNS.has(o.item))
    &&(o.st==='paid'||o.st==='rejected'?now-(o.ok_at||o.at||0)<14*864e5:o.st==='pending'&&now-(o.at||0)<7*864e5))
   .sort((a,b)=>(b[1].at||0)-(a[1].at||0)).slice(0,3);
}
let banT=0;
function banSeen(){
  clearTimeout(banT);
  banT=setTimeout(()=>{if(document.hidden)return;
    $$('.oban[data-bc]').forEach(b=>{const c=b.dataset.bc,o=SENT()[c],r=b.getBoundingClientRect();
      if(o&&!o.seen&&(o.st==='paid'||o.st==='rejected')&&r.height>0&&r.bottom>0&&r.top<innerHeight&&!$('.ov')){SHOWN.push(c);sentSet(c,{seen:1})}})},2500);
}
function banHide(c){SHOWN=SHOWN.filter(x=>x!==c);sentSet(c,{seen:1})}
// an order of the last 24 hours that was not finished (often: the student paid in the UPI app and the phone closed this page)
const openOrd=()=>{const o=LOADED===1?lastOrd():null;return o&&!SENT()[o.code]&&+o.amount>0&&!ordOver(o)&&!LSg('store_ox',{})[o.code]?o:null};
// this order is not needed any more: the same series was bought, or its payment is being checked, with another order
const ordOver=o=>OWNS.has(o.item)||Object.entries(SENT()).some(([c,x])=>x&&c!==o.code&&x.mobile===o.mobile&&x.item===o.item&&x.st==='pending'&&Date.now()-(x.at||0)<7*864e5);
function openHtml(){
  const o=openOrd();if(!o)return '';
  return `<div class="oban open"><span class="ob-i">${I('receipt')}</span><div class="grow"><b>${o.payer?'One step left: send us the message':`Did you pay ${inr(o.amount)}?`}</b><small>${esc(o.title)}</small>
   <div class="ob-b">${o.payer?`<button type="button" class="btn pri sm" data-oresume="msg">Send message ${I('next')}</button>`:`<button type="button" class="btn pri sm" data-oresume="paid">Yes, I have paid</button><button type="button" class="btn line sm" data-oresume="pay">Pay now</button>`}</div></div><button type="button" class="ob-x" data-obx="${esc(o.code)}" aria-label="Hide">${I('x')}</button></div>`;
}
// back into the checkout of that order, at the step that is left
function ordResume(k){
  const o=openOrd();if(!o)return banDraw();
  ORD=o;IT=ST.items.find(i=>i.id===o.item)||null;if(k==='msg'&&o.payer)return vStep();
  payStep();if(k==='paid')setTimeout(()=>{if($('.cko')&&ORD===o)paidStep()},RM?0:260);
}
function banHtml(all){
  return openHtml()+banList(all).map(([c,o])=>{const bk=isBook(ST.items.find(i=>i.id===o.item)),t=esc(o.title||'');
    if(o.st==='paid')return `<div class="oban ok" data-bc="${c}"><span class="ob-i">${I('check')}</span><div class="grow"><b>${bk?'Order approved':'Subscription approved'}</b><small>${t}</small></div>${bk?`<button class="ob-go" data-okbooks data-banx="${c}">Open</button>`:`<a class="ob-go" href="./" data-banx="${c}">Open</a>`}<button class="ob-x" data-banx="${c}" aria-label="Hide">${I('x')}</button></div>`;
    if(o.st==='rejected')return `<div class="oban bad" data-bc="${c}"><button type="button" class="ob-m" data-sentv="${c}"><span class="ob-i">${I('alert')}</span><span class="grow"><b>Payment not approved</b><small>${t} · tap to message support</small></span>${all?I('cr'):''}</button>${all?'':obX(c)}</div>`;
    return `<div class="oban pend" data-bc="${c}"><button type="button" class="ob-m" data-sentv="${c}"><span class="ob-i">${I('clock')}</span><span class="grow"><b>Payment is being checked</b><small>${t} · <span class="code">${esc(c)}</span> · ${inr(o.amount)}</small></span>${all?I('cr'):''}</button>${all?'':obX(c)}</div>`}).join('');
}
const obX=c=>`<button type="button" class="ob-x" data-banx="${c}" aria-label="Hide">${I('x')}</button>`;
function banDraw(){$$('.obans').forEach(b=>{const h=banHtml(!!b.closest('#ordbox'));b.innerHTML=h;b.hidden=!h});banSeen()}
// open the Waiting / Approved card of an order from the banner
function sentOpen(code){
  const S=SENT()[code];if(!S)return;const o=LSg('store_ord',null);
  ORD=o&&o.code===code?o:Object.assign({code,name:(ME()||{}).name||''},S);IT=ST.items.find(i=>i.id===ORD.item)||null;vStep();
}
// once when the store opens: ask the server again about the 3 newest orders of the last 30 days (waiting, approved or
// not approved), so a later change by the admin shows here too (banner, Bought)
async function sentCheck(){
  const m=ME();if(!m)return;const S=SENT(),now=Date.now();let ch=false;
  for(const [c,o] of Object.entries(S).filter(([c,o])=>o&&o.mobile===m.mobile&&o.st!=='gone'&&now-(o.at||0)<30*864e5).sort((a,b)=>(b[1].at||0)-(a[1].at||0)).slice(0,3)){
    const r=await rpc('cbt_store_order_status',{p_code:c,p_mobile:o.mobile});
    if(!r.ok&&r.error==='missing')break;
    if(r.ok){if(sentNew(c,r.status))ch=true}else if(r.error==='order'){sentSet(c,{st:'gone'});ch=true}
  }
  OWNS=ownSet();if(await openCheck())ch=true;
  OWNS=ownSet();banDraw();if(ch&&LOADED===1)draw(false);
}
// the order behind "Did you pay …?": the admin may have approved, refused or removed it, or the student bought the same
// series with another order. The second is asked only with the student app's own sign-in on this phone (nobody else's
// purchases are told to a stranger who types a number).
async function openCheck(){
  const o=openOrd();if(!o)return false;
  const r=await rpc('cbt_store_order_status',{p_code:o.code,p_mobile:o.mobile});
  if(r.ok&&(r.status==='paid'||r.status==='rejected')){sentSet(o.code,{item:o.item,title:o.title,amount:+o.amount,mobile:o.mobile,lang:o.lang||'',gift:o.gift||'',gift_title:o.gift_title||'',via:'wa',at:o.at,st:r.status,ok_at:Date.now()});return true}
  if(!r.ok&&r.error==='order'){obHide(o.code);return true}
  const a=appAuth(o.mobile);if(!a)return false;
  const l=await rpc('cbt_my_orders',{p_mobile:o.mobile,p_code:a.p_auth,p_device:a.p_device});
  const b=l&&l.ok&&(l.orders||[]).find(x=>x.title===o.title&&CODE_OK(x.code));if(!b)return false;
  if(!SENT()[b.code])sentSet(b.code,{item:o.item,title:o.title,amount:+b.amount,mobile:o.mobile,via:'wa',at:+b.at,st:'paid',ok_at:+b.at,seen:Date.now()-b.at>3*864e5});
  return true;
}
// the 12 newest hidden order codes are kept
function obHide(c){LSs('store_ox',Object.fromEntries([[c,Date.now()],...Object.entries(LSg('store_ox',{}))].slice(0,12)))}
/* Edit (small box over the summary): name, mobile, account holder, UTR. Series and order code stay as they are.
   A new name / mobile updates the order on the server (a new mobile gets its own order code, like Buy now). */
function editBox(){
  closeEdit();
  const d=document.createElement('div');d.className='ebox';d.addEventListener('click',e=>{if(e.target===d)closeEdit()});
  d.innerHTML=`<div class="modal narrow" role="dialog" aria-modal="true" aria-label="Edit details"><div class="m-h"><div class="grow"><h2>Edit details</h2><p class="m-s">Series and order code stay the same.</p></div><button class="ibtn" data-editx aria-label="Close">${I('x')}</button></div>
   <div class="m-b">${fld('en','Student name','user',`maxlength="60" autocomplete="name" value="${esc(ORD.name)}"`)}
   ${fld('em','Mobile no.','phone',`type="tel" inputmode="numeric" maxlength="14" autocomplete="tel" value="${esc(ORD.mobile)}"`)}
   ${fld('ep','Paid from account of','card',`maxlength="60" autocomplete="off" value="${esc(ORD.payer||'')}"`)}
   ${fld('eu','UTR / Transaction ID','receipt',`maxlength="30" autocomplete="off" value="${esc(ORD.utr||'')}"`)}
   <div class="err" id="eer" role="alert"></div></div><div class="m-f"><button class="btn pri lg block" id="esave" data-esave>${I('check')}Save</button></div></div>`;
  document.body.appendChild(d);
}
function closeEdit(){const d=$('.ebox');if(d)gone(d,'eboxx',220)}
async function editSave(){
  const [n,m]=meRead('#en','#em'),py=$('#ep').value.trim(),pu=$('#eu').value.replace(/[^A-Za-z0-9]/g,'').toUpperCase(),er=$('#eer');
  const bad=meCheck(n,m)||(py.length<2?'Please write the name on the account you paid from.':pu&&pu.length<6?'This UTR looks too short. Check it, or leave it empty.':'');
  if(bad){er.textContent=bad;shake($('.ebox .modal'));return}
  const b=$('#esave');b.disabled=true;b.innerHTML='<span class="spin"></span>Saving…';er.textContent='';
  const fail=t=>{if($('#esave')){b.disabled=false;b.innerHTML=`${I('check')}Save`;er.textContent=t}};
  if(n!==ORD.name||m!==ORD.mobile){
    let r=ORD.lang?await rpc('cbt_store_order_lang',{p_item:ORD.item,p_name:n,p_mobile:m,p_lang:ORD.lang}):null;
    if(!r||r.error==='missing')r=await rpc('cbt_store_order',{p_item:ORD.item,p_name:n,p_mobile:m});
    if(!r.ok)return fail(r.error==='busy'?'Too many tries. Please wait a while and try again.':r.error==='network'?'No internet. Please try again.':'Could not save. Please try again.');
    meSave(n,m);
    // a new name / number makes a new order: the coupon (and wallet) used on the old one is put on the new one too,
    // so the amount here, in the summary and in Admin → Orders stays what the student paid
    const cc=ORD.coupon_code||'',wl=+ORD.wallet_used>0,was=+ORD.amount,oc=ORD.code;
    Object.assign(ORD,{code:r.code,amount:r.amount,title:r.title,name:n,mobile:m,at:Date.now(),list_price:0,coupon_code:'',coupon_off:0,wallet_used:0});attachRef(r.code,m);
    if(ORD.gift&&r.code!==oc){const gt=ORD.gift;ORD.gift='';await giftSave(gt);if(!ORD.gift)ORD.gift_title=''}
    if(ORD.promo_uc)rpc('cbt_promo_use',{p_order:r.code,p_mobile:m,p_code:ORD.promo_uc});
    bkAdd(ORD);if(ORD.ship&&bkPrint(ordItem()))rpc('cbt_store_ship',{p_code:r.code,p_mobile:m,p_ship:ORD.ship});
    if(cc||wl){
      let x=await rpc('cbt_store_order_apply',Object.assign({p_code:r.code,p_mobile:m,p_coupon:cc,p_wallet:wl},wl?appAuth(m)||{}:{}));
      if(!x.ok&&wl&&cc)x=await rpc('cbt_store_order_apply',{p_code:r.code,p_mobile:m,p_coupon:cc,p_wallet:false});
      if(x.ok)Object.assign(ORD,{amount:x.amount,list_price:x.list_price,coupon_code:x.coupon_code||'',coupon_off:x.coupon_off||0,wallet_used:x.wallet_used||0});
    }
    if(+ORD.amount!==was)toast(`Amount is now ${inr(ORD.amount)}${cc&&!ORD.coupon_code?' — the coupon could not be kept':''}. Check it before you send.`,'alert','bad');
  }
  const r=await rpc('cbt_store_paid',{p_code:ORD.code,p_mobile:ORD.mobile,p_payer:py,p_utr:pu});
  if(!r.ok&&r.error==='network'){LSs('store_ord',ORD);return fail('No internet. Please try again.')}
  ORD.payer=py;ORD.utr=pu;LSs('store_ord',ORD);
  closeEdit();if($('.ov'))vStep();
}

/* ---------- Profile: details, course, theme, the last order (24 h) and the "Notify me" list ---------- */
const lastOrd=()=>{const o=LSg('store_ord',null),m=ME();return o&&m&&CODE_OK(o.code)&&UUID_OK(o.item)&&o.mobile===m.mobile&&Date.now()-o.at<864e5&&ST.items.some(i=>i.id===o.item)?o:null};
const ago=ms=>{const m=Math.max(1,Math.round((Date.now()-ms)/6e4));return m<60?plural(m,'minute')+' ago':plural(Math.round(m/60),'hour')+' ago'};
// the open order (made in the last 24 hours): continue paying, or verify the payment
const ordHtml=o=>`<div class="card ord"><div class="card-h"><span class="hic gold">${I('receipt')}</span><div class="grow"><h3>Your order</h3><p class="sub">Made ${ago(o.at)} · continue within 24 hours</p></div></div>
     <div class="ordb"><div class="grow"><b>${esc(o.title)}</b><span>${inr(o.amount)} · Order code <b class="code">${esc(o.code)}</b></span></div>
     ${o.payer?`<button class="btn pri" data-ordv>${I('shield')}Verify payment</button>`:(o.lang?`<button class="btn pri" data-lid="${esc(o.item)}" data-lang="${esc(o.lang)}">${I('card')}Continue payment</button>`:`<button class="btn pri" data-buy="${esc(o.item)}">${I('card')}Continue payment</button>`)}</div></div>`;
// My orders (v133, a tab of its own): the open order, My books, and where a bought test series opens
function ordDraw(){
  const box=$('#ordbox'),m=ME();if(!box||!m)return;
  const o=LOADED===1?lastOrd():null,bk=bkReach()?bkMineHtml():'';
  box.innerHTML=`<div class="obans">${banHtml(true)}</div>${o&&!SENT()[o.code]&&!ordOver(o)?ordHtml(o):''}${bk}
   <a class="card opapp" href="./"><span class="hic">${I('layers')}</span><span class="grow"><b>My test series</b><small>Bought test series open in the student app</small></span><span class="btn line sm">Open app</span></a>
   ${!o&&!bkList().length?`<div class="ordnone"><p>No orders on this phone yet.</p><a class="btn pri" href="#" data-go="home">${I('compass')}Browse test series</a></div>`:''}`;
}
let MWAL=0;   // the wallet for the profile tile: asked at most once a minute
function meDraw(){
  const box=$('#mebox'),m=ME();if(!box||!m)return;
  if(!WAL&&appAuth(m.mobile)&&Date.now()-MWAL>6e4){MWAL=Date.now();walLoad().then(r=>{if(r&&r.ok)meDraw()})}
  const c=course(),o=lastOrd(),N=LSg('store_notify',{}),soon=ST.items.filter(x=>N[x.id]===m.mobile&&x.buy_on===false);
  const T=[['','auto','Auto'],['light','sun','Light'],['dark','moon','Dark']],s=themeSaved(),nb=bkList().length,help=!!(waUrl('')||tgUser());
  const row=(at,ic,l,sub,k)=>`<button type="button" class="pr-row${k?' '+k:''}" ${at}><span class="pr-ic">${I(ic)}</span><span class="grow"><b>${l}</b>${sub?`<small>${sub}</small>`:''}</span>${k==='dng'?'':I('cr','pr-cr')}</button>`;
  const tile=(at,ic,v,l)=>`<button type="button" class="pr-tile" ${at}><span class="pr-ic">${I(ic)}</span><b>${v}</b><small>${l}</small></button>`;
  box.innerHTML=`<div class="pr-hero"><span class="pr-av" aria-hidden="true">${esc(m.name[0].toUpperCase())}</span>
    <div class="grow"><h2>${esc(m.name)}</h2><p>${esc(m.mobile)}</p><div class="pr-tags"><span>${I(crsIc(c))}${CN[c]}</span>${m.cls?`<span>${I('books')}${esc(m.cls)}</span>`:''}${m.city?`<span>${I('pin')}${esc(m.city)}</span>`:''}</div></div>
    <button class="ibtn line pr-ed" data-me aria-label="Edit your details">${I('edit')}</button></div>
   <div class="pr-tiles">${tile('data-go="orders"','receipt',o?1:nb,o?'Open order':nb===1?'Book order':'Book orders')}${tile('data-go="refer"','gift',WAL&&!WAL.signin?inr(WAL.balance||0):appAuth(m.mobile)?'…':'Sign in','Wallet')}${tile('data-go="reviews"','star',LOADED===1&&rvStat().count?rvStat().avg.toFixed(1):'—','Store rating')}</div>
   ${o?ordHtml(o):''}
   <p class="pr-g">Your store</p>
   <div class="pr-list">${row('data-go="orders"','receipt','My orders',nb?plural(nb,'book order'):'Orders, books, test series')}${row('data-go="refer"','gift','Refer &amp; earn','Wallet money for every friend who buys')}${row('data-go="reviews"','star','Reviews','What students say')}</div>
   <p class="pr-g" id="pcl">Your exam</p>
   <div class="pr-seg" role="radiogroup" aria-labelledby="pcl">${Object.keys(CN).map(k=>`<button type="button" role="radio" aria-checked="${k===c}" data-course="${k}">${I(crsIc(k))}${CN[k]}</button>`).join('')}</div>
   <p class="pr-g" id="ptl">Theme</p>
   <div class="pr-seg three" role="radiogroup" aria-labelledby="ptl">${T.map(([k,ic,l])=>`<button type="button" role="radio" class="${k===s?'on':''}" aria-checked="${k===s}" data-theme-set="${k}">${I(ic)}${l}</button>`).join('')}</div>
   ${soon.length?`<p class="pr-g">We will message you</p><div class="pr-list">${soon.map(x=>`<button type="button" class="pr-row" data-view="${esc(x.id)}"><span class="pr-ic">${I('bell')}</span><span class="grow"><b>${esc(x.title)}</b><small>Coming soon</small></span>${I('cr','pr-cr')}</button>`).join('')}</div>`:''}
   <p class="pr-g">Help</p>
   <div class="pr-list">${row('data-go="help"','help','Help &amp; FAQ','How to buy, payments')}${help?row('data-help','chat','Chat with us','Telegram or WhatsApp'):''}</div>
   <p class="pr-g">Account</p>
   <div class="pr-list">${row('data-signout','logout','Sign out','Of this phone')}${row('data-delacct','trash','Delete account','Remove your saved details','dng')}</div>
   <p class="sm faint center mt16 tipbox"><span class="tiph">${I('lock')} Your privacy</span><span class="tip">Your name and mobile number are kept on this phone and on our server, only to run your orders. <a href="privacy.html">Privacy Policy</a></span></p>`;
}
// sign out (everything of this person on this phone) or delete (also the "Notify me" list and referral link). The student
// app's own sign-in (cbt_auth) is a separate thing and stays. Orders and payments live on the server and stay there.
function acctSheet(del){
  const m=ME();if(!m)return;
  const who=`${esc(m.name)} · ${esc(m.mobile)}`,o=lastOrd(),
   warn=o?`<div class="callout warn">${I('alert')}<span>You have an open order <b class="code">${esc(o.code)}</b>. Note the code first — after this you cannot continue it here. If you already paid, verify it on Telegram / WhatsApp before you go.</span></div>`:'';
  ovSet(modal({t:del?'Delete account?':'Sign out?',s:who,cls:'narrow',
   body:del?`<div class="soonbox">${bigI('trash','bad')}<b>Delete everything saved on this phone</b>
    <p>Your name, mobile number, course, open order, “My books” list, delivery address, “Notify me” list and referral link are removed. You will go back to the welcome screen.</p>${warn}
    <p>Paid orders and payment records stay with ${esc(CFG.SITE_NAME||'us')} — they are needed to unlock your test series. To have your data removed from our server too, message support.</p>
    ${tgUser()?`<a class="btn line block mt12" target="_blank" rel="noopener" href="${esc(tgLink(`Please delete my data. Name: ${m.name}, mobile: ${m.mobile}`))}">${I('tg')}Ask support to delete my data</a>`:''}</div>`
     :`<div class="soonbox">${bigI('logout','info')}<b>Sign out of the store on this phone</b>
    <p>Your name and mobile number are removed from this phone. Your orders and unlocked tests stay safe on your mobile number — enter it again any time to come back.</p>${warn}</div>`,
   foot:`<button class="btn ${del?'dng':'pri'} lg block" ${del?'data-delgo':'data-signoutgo'}>${I(del?'trash':'logout')}${del?'Delete account':'Sign out'}</button><button class="btn line lg block" data-close>Cancel</button>`}));
}
function accountWipe(del){
  ['store_me','store_ord','store_sent','store_ckok'].forEach(k=>LSd(k));
  if(del){['store_notify','store_ref','store_rc','store_bk','store_ship'].forEach(k=>LSd(k));try{Object.keys(sessionStorage).filter(k=>k.indexOf('ref_')===0).forEach(k=>sessionStorage.removeItem(k))}catch(_){}}
  MEM=null;CRS='';ORD=null;IT=null;AFTER=null;WAL=null;OFFER=null;BUYN++;
  document.documentElement.classList.remove('has-me');document.body.classList.remove('boot');
  $$('.app,.dock').forEach(e=>e.inert=true);
  closeSheet();courseUi();
  const mb=$('#mebox');if(mb)mb.innerHTML='';
  $$('[data-meini],[data-mename]').forEach(e=>e.textContent='');const sb=$('#mesub');if(sb)sb.textContent='';
  gateStart();
  const g=$('#gate');if(g){g.classList.remove('out');g.scrollTop=0}
  if(LOADED===1)draw(true);
  setTimeout(()=>{go('home');const n=$('#gn');if(n&&matchMedia('(hover:hover)').matches)n.focus()},160);   // after the sheet has given its history entry back
}

/* ---------- schedule and demo tests (PDF / photo) ---------- */
let SCH={};
const fsize=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
async function loadSch(){
  const r=await rpc('cbt_store_schedules');if(!r.ok)return;
  SCH={};(r.items||[]).forEach(x=>SCH[x.id]=x);
  if(XP)xpDraw();
}
// only a PDF or a photo (the admin panel allows nothing else); anything else is not opened, so a wrong file can never
// run as a page of the store
const FILET=['application/pdf','image/jpeg','image/png','image/webp'];
function dataToBlob(d){
  const m=String(d||'').match(/^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]*)$/);if(!m||!FILET.includes(m[1]))return null;
  try{const b=atob(m[2].replace(/\s+/g,'')),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new Blob([u],{type:m[1]})}catch(_){return null}
}
let SCHURL=null,FILEN=0;
// a schedule or demo test file: PDF (open / download) or photo
async function fileSheet(id,o){
  const x=ST.items.find(i=>i.id===id);if(!x)return;IT=x;
  const n=++FILEN,box=(body,foot)=>ovSet(modal({t:o.name,s:esc(x.title),body,foot,attr:` data-file="${n}"`}));
  box('<div class="skel box"></div>');
  const r=await o.load();
  if(n!==FILEN||!$(`.ov [data-file="${n}"]`))return;   // closed, or another file opened meanwhile
  const blob=r.ok&&r.data?dataToBlob(r.data):null;
  if(!blob)return box(emptyHtml('alert','Could not open it','Please try again.','bad'));
  if(SCHURL)URL.revokeObjectURL(SCHURL);SCHURL=URL.createObjectURL(blob);
  const pdf=blob.type==='application/pdf',fname=((o.name||'').replace(/[^\w\- ]+/g,'').trim()||'File')+(pdf?'.pdf':blob.type==='image/png'?'.png':blob.type==='image/webp'?'.webp':'.jpg');
  box(pdf?`<div class="pdfbox">${bigI(o.icon,o.k)}<b>${esc(o.name)}</b><small>PDF · ${fsize(o.size)}</small></div>`
    :`<img class="fimg" src="${esc(r.data)}" alt="${esc(o.name)}">`,   // a checked photo (data: — what the page may show)
    `${pdf?`<a class="btn pri lg block" href="${esc(SCHURL)}" target="_blank" rel="noopener">${I('eye')}${o.open}</a>`:''}<a class="btn line lg block" href="${esc(SCHURL)}" download="${esc(fname)}">${I('dl')}Download</a>${buyBtn(x)}`);
}
// v150: the schedule can be a Google Drive link (only drive / docs links are opened)
const schLink=f=>f&&/^https:\/\/(drive|docs)\.google\.com\/[^\s"'<>\\]*$/.test(f.link||'')?f.link:'';
function schedule(id){const f=SCH[id];if(schLink(f))return void window.open(schLink(f),'_blank','noopener');if(f)fileSheet(id,{icon:'cal',k:'gold',name:f.name||'Schedule',size:f.size,open:'Open schedule',load:()=>big('cbt_store_schedule',{p_item:id})})}
function demo(id,n){const d=((XD[id]||{}).demos||[]).find(z=>z.slot===n),bk=isBook(ST.items.find(i=>i.id===id));if(d&&d.size)fileSheet(id,{icon:'file',k:'vio',name:d.title||(bk?`Sample ${n}`:`Demo Test ${n}`),size:d.size,open:bk?'Open sample':'Open demo test',load:()=>big('cbt_store_demo',{p_item:id,p_slot:n})})}

/* ---------- ratings & reviews (from students whose series is unlocked; managed in the admin panel) ---------- */
let RV={};
// stars filled to the exact rating (4.5 → four and a half stars)
const stars=(n,cls)=>{const v=Math.max(0,Math.min(5,Number(n)||0));return `<span class="stars ${cls||''}" role="img" aria-label="${v.toFixed(1)} out of 5 stars"><i class="s0">★★★★★</i><i class="s1" style="width:${(v*20).toFixed(1)}%">★★★★★</i></span>`};
const rvDate=ms=>new Date(ms).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
const rvWhen=ms=>{const d=Math.floor((Date.now()-ms)/864e5);return d<1?'Today':d<2?'Yesterday':d<7?d+' days ago':d<28?Math.floor(d/7)+(d<14?' week ago':' weeks ago'):rvDate(ms)};
// pinned first, then written reviews, then newest (nothing is hidden)
const rvSort=(a,b)=>(b.pinned-a.pinned)||(!!b.body-!!a.body)||(b.at-a.at);
const AVC=['#3b82f6','#10b981','#8b5cf6','#f59e0b','#f43f5e','#0ea5e9'];
function rvAva(x){const n=String(x.name||'S').trim()||'S',h=[...n].reduce((a,c)=>a+c.charCodeAt(0),0);return `<span class="av sm round" style="--c:${AVC[h%AVC.length]}">${/^data:image\//.test(x.photo||'')?`<img src="${esc(x.photo)}" alt="">`:esc(n[0].toUpperCase())}</span>`}
const RVNOTE=`<p class="rvnote tipbox">${I('shield')}<span class="tiph"><b>Verified reviews</b></span><span class="tip"><b>Verified</b> = written from the student's own account after their series was unlocked. One review per student.</span></p>`;
// on each card, under the name: one thin line (stars · average · count), opens the Reviews tab
function rLine(id){const r=RV[id];return r&&r.count?`<button class="rline" data-rv="${esc(id)}">${stars(r.avg)}<b>${Number(r.avg).toFixed(1)}</b><span>(${plural(r.count,'review')})</span></button>`:''}
// on the Explore page: stars · average · count, opens the Reviews tab
function rvMini(id){const r=RV[id];return r&&r.count?`<button class="rvmini" data-rv="${esc(id)}">${stars(r.avg)}<b>${Number(r.avg).toFixed(1)}</b><span>· ${plural(r.count,'review')}</span><u>Read</u>${I('cr')}</button>`:''}
function rvItem(x,withTitle){
  const long=(x.body||'').length>170;
  return `<article class="rv${long?' clip':''}"><div class="rvt">${rvAva(x)}<div class="grow"><div class="rvn"><b>${esc(x.name||'Student')}</b><span class="vb" title="This student's series is unlocked">${I('ok')}Verified</span></div><div class="rvm">${stars(x.rating)}<span title="${esc(rvDate(x.at))}">${rvWhen(x.at)}</span>${x.pinned?`<span class="pin">${I('pin')}Pinned</span>`:''}</div></div></div>
    ${x.body?`<p class="rvb">${esc(x.body)}</p>${long?'<button class="rvx" data-rvx aria-expanded="false">Read more</button>':''}`:`<p class="rvb rvno">Gave ${Number(x.rating)||0} star${x.rating>1?'s':''} · no written review</p>`}${x.reply?`<div class="rvr"><b><img src="icon-192.png" alt="">Reply from ${esc(CFG.SITE_NAME||'the team')}</b><p>${esc(x.reply)}</p></div>`:''}${withTitle&&x.title?`<button class="rvon" data-view="${esc(x.item)}">on <b>${esc(x.title)}</b>${I('cr')}</button>`:''}</article>`;
}
function rvSum(avg,count,S){
  count=Number(count)||0;S=[0,1,2,3,4].map(i=>Number((S||[])[i])||0);
  return `<div class="rvsum"><div class="rvbig"><b>${Number(avg).toFixed(1)}</b>${stars(avg)}<span>${plural(count,'review')}</span></div>
    <div class="rvbars">${[5,4,3,2,1].map((n,i)=>`<div><span>${n}${I('star','fill')}</span><i><em style="width:${count?Math.round((S[i]||0)*100/count):0}%"></em></i><span>${S[i]||0}</span></div>`).join('')}</div></div>`;
}
let RVDONE=false;
async function loadRv(){
  const r=await (window.cbtLite?cbtLite.reviews(rpc):rpc('cbt_store_reviews'));RVDONE=true;if(!r.ok){rvAllDraw();if(XP)xpDraw();return}
  RV={};(r.items||[]).forEach(x=>RV[x.id]=x);
  $$('[data-rvmini]').forEach(e=>e.innerHTML=rvMini(e.dataset.rvmini));
  $$('[data-rline]').forEach(e=>e.innerHTML=rLine(e.dataset.rline));
  rvAllDraw();if(XP)xpDraw();if(VW==='search')sDraw();
}
/* ---------- the Reviews page and the reviews on Home: every review of the student's course ---------- */
let RVF='',RVN=8;
function rvAll(){
  const L=[];for(const x of ST.items){const r=RV[x.id];if(forC(x)&&r&&r.list)r.list.forEach(v=>L.push(Object.assign({item:x.id,title:x.title},v)))}
  return L.sort(rvSort);
}
// all reviews of the course: count, star counts and the exact average (each series' avg from the server is already rounded)
function rvStat(){
  const its=ST.items.filter(x=>forC(x)&&RV[x.id]&&RV[x.id].count),count=its.reduce((a,x)=>a+RV[x.id].count,0);
  const S=[0,1,2,3,4].map(i=>its.reduce((a,x)=>a+((RV[x.id].stars||[])[i]||0),0));
  const avg=!count?0:S.reduce((a,b)=>a+b,0)===count?(5*S[0]+4*S[1]+3*S[2]+2*S[3]+S[4])/count:its.reduce((a,x)=>a+RV[x.id].avg*RV[x.id].count,0)/count;
  return {its,count,avg,stars:S};
}
function rvAllDraw(){
  const st=rvStat(),nb=$('#nrv');
  if(nb){nb.hidden=!st.count;nb.textContent=st.count}
  rvHome(st);bjump();
  const box=$('#rvall');if(!box)return;
  if(!RVDONE&&LOADED>=0){box.innerHTML='<div class="skel box"></div>';return}
  if(!st.count){box.innerHTML=emptyHtml('chat','No reviews yet',`Reviews of ${CN[course()]} test series are written by students whose series is unlocked.`,'gold');return}
  if(RVF&&!st.its.some(x=>x.id===RVF))RVF='';
  const R=RVF?RV[RVF]:st,L=rvAll().filter(v=>!RVF||v.item===RVF),show=L.slice(0,RVN),more=L.length-show.length;
  box.innerHTML=`<div class="rvhead">${rvSum(R.avg,R.count,R.stars||[])}${RVNOTE}</div>
   ${st.its.length>1?`<div class="chips">${[['','All',st.count],...st.its.map(x=>[x.id,x.title,RV[x.id].count])].map(([k,l,c])=>`<button class="chip${RVF===k?' on':''}" data-rvf="${esc(k)}">${esc(l)}<em>${Number(c)||0}</em></button>`).join('')}</div>`:''}
   <div class="rvgrid">${show.map(v=>rvItem(v,!RVF&&st.its.length>1)).join('')}</div>
   ${more>0?`<div class="more"><button class="btn line" data-rvmore>See ${plural(more,'more review')} ${I('cd')}</button></div>`:''}`;
}
// Home: the average and the newest written reviews, then "See all"
function rvHome(st){
  const sec=$('#rvhome');if(!sec)return;
  if(!st.count){sec.hidden=true;return}
  const L=rvAll().filter(v=>v.body).slice(0,6);
  sec.hidden=false;
  sec.innerHTML=`<div class="bh"><div class="grow"><span class="eyebrow">Student reviews</span><h2>What students say</h2></div><a class="lnk" href="#/reviews" data-go="reviews">See all ${st.count} ${I('cr')}</a></div>
   <div class="rvh"><div class="rvbig card"><b>${st.avg.toFixed(1)}</b>${stars(st.avg)}<span>${plural(st.count,'review')} · verified</span></div>
   ${L.length?`<div class="rvrail">${L.map(v=>rvItem(v,1)).join('')}</div>`:''}</div>`;
}

/* ---------- taps, keys ---------- */
document.addEventListener('click',e=>{
  if(TIPO&&!e.target.closest('.tipp,[data-tip]'))tipClose();
  const t=e.target.closest('button,a,[data-view]');if(!t)return;
  const d=t.dataset;
  if('tip' in d){e.preventDefault();tipOpen(t);return}
  if('help' in d){e.preventDefault();helpSheet();return}
  if('menu' in d){e.preventDefault();menuSheet();return}
  if(d.mgo){e.preventDefault();const v=d.mgo,f='focus' in d;closeSheet();setTimeout(()=>go(v,f),RM?60:300);return}
  if(d.go){e.preventDefault();go(d.go,'focus' in d);return}
  if('themeToggle' in d)themeToggle(e);
  else if('themeSet' in d)themeSet(d.themeSet,e);
  else if(d.gc){t.parentNode.querySelectorAll('[data-gc]').forEach(b=>b.setAttribute('aria-checked',b===t));if(t.closest('#gate'))$('#ger').textContent=''}
  else if(d.course)setCourse(d.course);
  else if(d.stg){const i=+d.stg;STG.idle=Date.now();if(STG.swiped&&Date.now()-STG.swiped<400)return;
    if(t.classList.contains('stc')&&t.dataset.pos==='0')explore(STG.ids[i]);else stageTo(i)}
  else if(d.jump){const s=document.getElementById(d.jump);if(s){s.scrollIntoView({behavior:RM?'auto':'smooth',block:'start'});s.classList.remove('flash');void s.offsetWidth;s.classList.add('flash')}}
  else if('qx' in d){qSet('');qFocus()}
  else if('sf' in d){SF=d.sf;sDraw()}
  else if('all' in d){const s=t.closest('.sec');if(s){const on=s.classList.toggle('all');t.firstChild.textContent=on?'Show less':'See all';t.setAttribute('aria-expanded',on);railsInit();if(!on)s.scrollIntoView({behavior:RM?'auto':'smooth',block:'start'})}}
  else if(d.rl){const r=t.closest('.sec').querySelector('.rail');r.scrollBy({left:(+d.rl)*r.clientWidth*.85,behavior:RM?'auto':'smooth'})}
  else if('gate' in d)gateGo();
  else if('gback' in d)gateBack();
  else if(d.gpick)gatePick(t);
  else if(d.gcity){const i=$('#gcity');if(i)i.value=d.gcity;GS.d.city=d.gcity;$$('#gate [data-gcity]').forEach(b=>b.classList.toggle('on',b===t));setTimeout(()=>{if(GS.st===GSTEPS.length-1)gateGo()},RM?0:300)}
  else if(d.mcls)t.parentNode.querySelectorAll('[data-mcls]').forEach(b=>b.setAttribute('aria-checked',b===t));
  else if('me' in d)meSheet();
  else if('signout' in d)acctSheet(false);
  else if('delacct' in d)acctSheet(true);
  else if('signoutgo' in d)accountWipe(false);
  else if('delgo' in d)accountWipe(true);
  else if('mesave' in d)meSaveGo();
  else if(d.enrol){closeSheet();enrolFree(d.enrol,t)}
  else if(d.buy){closeSheet();buy(d.buy)}
  else if(d.lang&&d.lid){closeSheet();buy(d.lid,d.lang)}
  else if('ordv' in d){const o=lastOrd();if(o){ORD=o;IT=ST.items.find(i=>i.id===o.item);vStep()}}
  else if(d.explore)explore(d.explore,d.xt);
  else if('bkc' in d){BKF.cls=d.bkc;BKF.anim=1;bkDraw()}
  else if('bkf' in d){BKF.fmt=d.bkf;BKF.anim=1;bkDraw()}
  else if(d.bkget)bkGet(d.bkget,t);
  else if('bkadd' in d)bkAddGo(t);
  else if(d.soon)soonSheet(d.soon);
  else if(d.notify)notifyGo(d.notify);
  else if(d.soonme){e.preventDefault();const id=d.soonme;meSheet(()=>soonSheet(id))}
  else if(d.view)explore(d.view,'d');
  else if(d.rv)explore(d.rv,'v');
  else if(d.xtab){if(XP){XP.tab=d.xtab;xpDraw(true)}}
  else if('xback' in d)xpBack();
  else if(d.sch)schedule(d.sch);
  else if(d.demo)demo(d.demo,+d.slot);
  else if('rvf' in d){RVF=d.rvf;RVN=8;rvAllDraw()}
  else if('rvmore' in d){RVN+=8;rvAllDraw()}
  else if('rvx' in d){const c=t.closest('.rv');if(c){const o=c.classList.toggle('open');t.textContent=o?'Show less':'Read more';t.setAttribute('aria-expanded',o)}}
  else if(d.share)share(d.share,!!t.closest('.xp'));
  else if('close' in d)closeSheet();
  else if('redo' in d){e.preventDefault();const id=IT.id,lg=ORD&&ORD.lang||undefined;meSheet(()=>{LSd('store_ord');closeSheet();buy(id,lg)})}
  else if(d.copy){copy(d.copy,d.what);t.classList.remove('cpd');void t.offsetWidth;t.classList.add('cpd');setTimeout(()=>t.classList.remove('cpd'),1400)}
  else if(d.ckt)ckTab(d.ckt,t);
  else if('rcv' in d){const x=$('.ck-rcx');if(x){const on=x.hidden;morph(t.closest('.ck-st'),()=>{x.hidden=!on});t.textContent=on?'Hide':'View';t.setAttribute('aria-expanded',on)}}
  else if(d.oresume)ordResume(d.oresume);
  else if(d.sentv)sentOpen(d.sentv);
  else if(d.obx){obHide(d.obx);banDraw()}
  else if(d.banx&&!('okbooks' in d)){banHide(d.banx);if(t.tagName!=='A')banDraw()}
  else if('okbooks' in d){e.preventDefault();if(d.banx)banHide(d.banx);closeSheet();go('books');banDraw()}
  else if('saveqr' in d)saveQr();
  else if('verify' in d){try{navigator.clipboard.writeText(tgText()).catch(()=>{})}catch(_){}sentMark(d.verify)}
  else if('edit' in d)editBox();
  else if('editx' in d)closeEdit();
  else if('esave' in d)editSave();
  else if(d.step==='paid')paidStep();
  else if(d.step==='back1'){if(history.state&&+history.state.ck>1)history.back();else payStep()}
  else if('paidgo' in d)paidGo();
  else if('cpgo' in d)cpGo(t);
  else if(d.gadd)giftPick(d.gadd);
  else if('gall' in d)giftAll();
  else if('gdet' in d){const w=t.closest('.gf-r'),b=w&&w.querySelector('.gf-x');if(b){const on=b.hidden;morph(w,()=>{b.hidden=!on;w.classList.toggle('open',on)});t.setAttribute('aria-expanded',on)}}
  else if('gpay' in d){if(GFT&&GFT.sel.length)giftGo(GFT.sel.join(','))}
  else if('gno' in d)giftGo('');
  else if('gopen' in d){if(ORD)giftSheet(ORD.item,ORD.lang||undefined)}
  else if('scrnext' in d){const n=ORD&&ORD.scrNext;if(n){ORD.scrNext=null;n()}}
  else if('cpx' in d)offerGo('',+ORD.wallet_used>0,t);
  else if('wal' in d){if(+ORD.wallet_used>0)ORD.wal_no=1;offerGo(ORD.coupon_code||'',!(+ORD.wallet_used>0),null)}
  else if('walyes' in d)offerGo(ORD.coupon_code||'',true,t);
  else if('walno' in d){ORD.wal_no=1;LSs('store_ord',ORD);payStep()}
  else if('walgo' in d)walGo();
  else if('rfshare' in d)rfShare();
  else if('rfre' in d)rfDraw(true);
});
const hasMe=()=>document.documentElement.classList.contains('has-me');
document.addEventListener('keydown',e=>{
  if(e.target&&e.target.id==='q'){if(e.key==='Enter'){e.preventDefault();qSet(e.target.value);e.target.blur()}else if(e.key==='Escape'&&e.target.value){e.preventDefault();qSet('')}return}
  if(e.key==='Escape'&&TIPO){tipClose();return}
  if(e.key==='Escape'){if($('.ebox'))closeEdit();else if($('.ov'))closeSheet();else if($('#xp'))xpBack();return}
  // "/" opens Search (computers)
  if(e.key==='/'&&!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)&&!$('.ov')&&!$('#xp')&&hasMe()){e.preventDefault();go('search',1);return}
  if(e.key!=='Enter'||/^(BUTTON|A|SUMMARY)$/.test(e.target.tagName))return;   // a focused button: its own tap does it
  if(e.target&&e.target.id==='cpi'){e.preventDefault();cpGo($('[data-cpgo]'));return}
  if(e.target&&e.target.id==='bkcode'){e.preventDefault();const b=$('[data-bkadd]');if(b)bkAddGo(b);return}
  if($('#esave'))editSave();
  else if(!hasMe()&&$('#gate'))gateGo();
  else if($('#go'))meSaveGo();
  else if($('#pgo'))paidGo();
});
document.addEventListener('input',e=>{if(e.target&&e.target.id==='cpi'){const f=e.target.closest('.cpf');if(f)f.classList.toggle('has',!!e.target.value.trim())}});
$('#q').addEventListener('input',e=>{const v=e.target.value;$('#qx').hidden=!v;clearTimeout(QT);QT=setTimeout(()=>qSet(v),140)});
// typing on a phone: the menu bar steps aside while the keyboard is open (the screen got shorter), and comes back when
// the keyboard closes, even if the box still has the cursor
{const vv=window.visualViewport;let H=0;
 const kb=()=>{const h=vv?vv.height:innerHeight,t=document.activeElement;H=Math.max(H,h);document.body.classList.toggle('typing',!!t&&t.matches('input,textarea')&&h<H*.8)};
 if(vv)vv.addEventListener('resize',kb);addEventListener('resize',kb);
 document.addEventListener('focusin',()=>setTimeout(kb,350));document.addEventListener('focusout',()=>setTimeout(kb,60));
 addEventListener('orientationchange',()=>{H=0;setTimeout(kb,500)});}
// a row scrolled by hand: update its ‹ › buttons; the Explore page scrolled: its name shows in the bar
document.addEventListener('scroll',e=>{const r=e.target;if(r.classList&&r.classList.contains('rail'))railArrows(r);else if(r.id==='xbody')xpTitle()},{capture:true,passive:true});
addEventListener('scroll',()=>{
  const t=$('#tb');if(t)t.classList.toggle('stuck',scrollY>4);
  if(VW==='search'){const w=$('.qwrap');w.classList.toggle('stuck',scrollY>0&&w.getBoundingClientRect().top<=parseFloat(getComputedStyle(w).top)+1)}
},{passive:true});
{let t=0;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(()=>{railsInit();navUi();if(XP)xpInk()},150)})}
// "Auto" theme: follow the phone when its setting changes
{const mq=matchMedia('(prefers-color-scheme: light)'),f=()=>{if(!themeSaved())themeSet('')};try{mq.addEventListener('change',f)}catch(_){try{mq.addListener(f)}catch(e){}}}

themeMeta();themeUi();courseUi();meUi();
captureRef();captureRc();
{const v=vHash();if(v!=='home'){if(!history.state)under({v:1},'#/'+v);else VH=!!history.state.v}show(v)}   // the page from the link, else Home
if(!ME()){$$('.app,.dock').forEach(e=>e.inert=true);gateStart()}
else if(!RM){document.body.classList.add('boot');setTimeout(()=>document.body.classList.remove('boot'),1200)}
// blocks further down rise into view as the page scrolls to them
if('IntersectionObserver' in window&&!RM){
  document.documentElement.classList.add('anim');
  const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{rootMargin:'0px 0px -6% 0px'});
  $$('.rvl').forEach(e=>io.observe(e));
}
// v134 touches: a ripple where a finger lands, a dock you can slide along, the wordmark's shine, cards that lean to the mouse
if(!RM){
  const RP='.btn,.bj,.pr-tile,.pr-row,.pr-seg button,.dock a';
  document.addEventListener('pointerdown',e=>{
    const b=e.target.closest&&e.target.closest(RP);if(!b||b.disabled)return;
    const r=b.getBoundingClientRect(),s=Math.max(r.width,r.height)*2.2,d=document.createElement('span');
    d.className='rpl';d.style.cssText=`--x:${e.clientX-r.left}px;--y:${e.clientY-r.top}px;--s:${s}px`;
    if(getComputedStyle(b).position==='static')b.style.position='relative';
    b.appendChild(d);setTimeout(()=>d.remove(),650);
  },{passive:true});
  const shine=w=>{if(!w)return;w.classList.remove('go');void w.offsetWidth;w.classList.add('go')};
  setTimeout(()=>$$('.bmk-w').forEach(shine),700);
  document.addEventListener('click',e=>{const m=e.target.closest&&e.target.closest('.tbwm,.brand.wm');if(m)shine(m.querySelector('.bmk-w'))});
  if(matchMedia('(hover:hover) and (pointer:fine)').matches){
    document.addEventListener('pointermove',e=>{
      const c=e.target.closest&&e.target.closest('.sc');
      $$('.sc.tilt').forEach(x=>{if(x!==c){x.classList.remove('tilt');x.style.removeProperty('--tx2');x.style.removeProperty('--ty2')}});
      if(!c)return;const r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
      c.classList.add('tilt');c.style.setProperty('--ty2',(x*6).toFixed(2)+'deg');c.style.setProperty('--tx2',(-y*6).toFixed(2)+'deg');
    },{passive:true});
  }
}
// the dock: press and slide along it, the pill follows the finger, let go to open that tab (like the student app)
{const dk=$('.dock');let st=null;
 const tabs=()=>[...$$('.dock>a')].filter(a=>!a.hidden),at=x=>{const t=tabs(),r=dk.getBoundingClientRect();return Math.max(0,Math.min(t.length-1,Math.floor((x-r.left-6)/((r.width-12)/t.length))))};
 if(dk){
  dk.addEventListener('pointerdown',e=>{if(e.button)return;st={x:e.clientX,id:e.pointerId,moved:false,k:at(e.clientX)}});
  dk.addEventListener('pointermove',e=>{
    if(!st||e.pointerId!==st.id)return;
    if(!st.moved&&Math.abs(e.clientX-st.x)<10)return;
    if(!st.moved){st.moved=true;dk.classList.add('drag');dk.classList.remove('noind');try{dk.setPointerCapture(e.pointerId)}catch(_){}}
    const k=at(e.clientX);st.k=k;dk.style.setProperty('--k',k);tabs().forEach((a,i)=>a.classList.toggle('hov',i===k));
  });
  const end=e=>{
    if(!st)return;const s=st;st=null;dk.classList.remove('drag');tabs().forEach(a=>a.classList.remove('hov'));
    if(!s.moved)return;
    const a=tabs()[s.k],eat=x=>{x.preventDefault();x.stopPropagation()};
    dk.addEventListener('click',eat,{capture:true,once:true});setTimeout(()=>dk.removeEventListener('click',eat,{capture:true}),400);
    if(e.type==='pointerup'&&a&&a.dataset.go)go(a.dataset.go);else navUi();
  };
  dk.addEventListener('pointerup',end);dk.addEventListener('pointercancel',end);
 }}
load();
