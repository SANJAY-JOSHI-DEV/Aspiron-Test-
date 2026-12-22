import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {CAT,SUB,PARTS} from './data.js';
import {buildCell} from './cell.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RM=matchMedia('(prefers-reduced-motion:reduce)').matches,wide=()=>innerWidth>=900;
const I={back:'<path d="m15 5-7 7 7 7"/>',go:'<path d="m9 5 7 7-7 7"/>',search:'<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',
 parts:'<path d="M5 5h5M5 12h5M5 19h5M14 5h5M14 12h5M14 19h5"/><path d="M7.5 5v14"/>',cut:'<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17"/><path d="M12 6.5h5M12 10h8M12 14h8M12 17.500h5"/>',
 spread:'<circle cx="12" cy="12" r="2.5"/><path d="M12 6V3M12 21v-3M6 12H3M21 12h-3M7.7 7.7 5.6 5.600M18.4 18.400l-2.1-2.100M7.7 16.300l-2.1 2.100M18.4 5.600l-2.1 2.1"/>',
 fade:'<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6" stroke-dasharray="2.5 2.5"/>',label:'<path d="M4 7h7l3 5-3 5H4z"/><path d="M14 12h6"/>',reset:'<path d="M4 12a8 8 0 1 0 2.5-5.800L4 8.5"/><path d="M4 4v4.500h4.5"/>',
 eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',off:'<path d="M4 4l16 16M9.5 5.800A9 9 0 0 1 12 5.500c6 0 9.5 6.5 9.5 6.500a16 16 0 0 1-3 3.700M6 7.700A15 15 0 0 0 2.5 12S6 18.5 12 18.500c1.5 0 2.8-.4 4-1"/>'};
const ic=(k,s=22)=>`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
const PM=Object.fromEntries(PARTS.map(p=>[p[0],p])),ORD=PARTS.map(p=>p[0]);
const CELL={sub:'bio',cls:11,ci:7};
const S={v:'home',sub:'bio',cls:11,ci:7,sel:null,mode:'explore',tool:null,labels:true,xray:false,hid:new Set(),iso:null,cut:46,spread:0,lang:'en',tour:0,q:null,find:''};
const nm=k=>S.lang==='hi'?PM[k][2]:PM[k][1];

/* ---------- 3D stage: one canvas behind every screen ---------- */
const cv=$('#cv'),re=new T.WebGLRenderer({canvas:cv,antialias:true,alpha:true,powerPreference:'high-performance'});
re.setPixelRatio(Math.min(devicePixelRatio||1,2));re.toneMapping=T.NeutralToneMapping;re.toneMappingExposure=1.02;re.shadowMap.enabled=true;re.shadowMap.type=T.PCFShadowMap;
const sc=new T.Scene(),cam=new T.PerspectiveCamera(28,1,.1,100);sc.environment=new T.PMREMGenerator(re).fromScene(new RoomEnvironment(),.04).texture;sc.environmentIntensity=.62;
const key=new T.DirectionalLight('#fff4ea',2.3);key.position.set(-4,6,8);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.radius=5;key.shadow.bias=-.0006;key.shadow.normalBias=.03;Object.assign(key.shadow.camera,{left:-4,right:4,top:4,bottom:-4,near:1,far:20});sc.add(key);
const rim=new T.DirectionalLight('#cdd6ff',1);rim.position.set(5,2,-5);sc.add(rim);
const C=buildCell();sc.add(C.root);C.cut(cutD());
function cutD(){return .92-S.cut/100*1.35}
const HOME=new T.Vector3(1.3,1.9,14.2);cam.position.copy(HOME);
const ct=new OrbitControls(cam,cv);ct.enableDamping=!RM;ct.dampingFactor=.08;ct.minDistance=3.5;ct.maxDistance=24;ct.zoomSpeed=.9;ct.rotateSpeed=.8;
let dirty=1,tw=null,reg={x:0,y:0,w:1,h:1,k:.5},cur=null,touched=0;const poke=()=>{dirty=Math.max(dirty,2)};
ct.addEventListener('change',poke);ct.addEventListener('start',()=>{touched=performance.now();tw=null;$('#hint')&&$('#hint').remove()});
/* region of the screen the model sits in, for each view */
function want(){const W=innerWidth,H=innerHeight,top=safe+58;
  if(S.v==='home')return wide()?{x:W*.46,y:top,w:W*.54,h:H-top-20}:{x:0,y:top-6,w:W,h:heroH()-top-52};
  if(S.v==='chap')return wide()?{x:W*.46,y:top,w:W*.54,h:H-top-20}:{x:0,y:top-6,w:W,h:chapH()-top-10};
  if(wide())return {x:300,y:top,w:W-300-372,h:H-top-96};
  const p=$('#dock').getBoundingClientRect();return {x:0,y:top,w:W,h:Math.max(180,p.top-top-8)}}
const heroH=()=>Math.round(innerHeight*.5),chapH=()=>Math.round(innerHeight*.36);let safe=0;
function place(j){const w=want(),lab=S.v==='view'&&S.labels&&S.mode==='explore'&&!S.iso;const narrow=w.w<560;
  const fit=Math.min(w.h*.98,w.w*(lab?(narrow?.52:.58):.94));const g={cx:w.x+w.w/2,cy:w.y+w.h/2,f:fit};
  if(!cur||j||RM)cur=g;else for(const k in g)cur[k]+=(g[k]-cur[k])*.16;
  const mv=Math.abs(g.f-cur.f)+Math.abs(g.cx-cur.cx)+Math.abs(g.cy-cur.cy)>.4;
  const W=innerWidth,H=innerHeight;cam.zoom=cur.f/H*1.13;cam.setViewOffset(W,H,W/2-cur.cx,H/2-cur.cy,W,H);reg=w;return mv}
function size(){safe=parseFloat(getComputedStyle($('#sa')).height)||0;re.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;place(1);draw();poke()}
const V3=(x,y,z)=>new T.Vector3(x,y,z);
function fly(pos,tar){if(RM){cam.position.copy(pos);ct.target.copy(tar);poke();return}tw={a:cam.position.clone(),b:pos,c:ct.target.clone(),d:tar,t:0};poke()}
const wp=k=>{const g=C.P[k];g.updateWorldMatrix(true,false);return g.localToWorld(g.userData.anchor.clone())};
function focus(k){const p=k==='mem'||k==='cyt'||k==='rib'?V3():wp(k),near={nol:6.5,cen:5.5,lys:7.5,vac:7,nuc:9,mit:8,gol:8,rer:9,ser:8}[k]||14;const d=V3(.12,.16,1).normalize();if(k==='mit')p.set(1.75,1.18,.1);fly(p.clone().addScaledVector(d,near),p)}
function home(){fly(HOME.clone(),V3())}
/* look of each part: hidden, faded, picked */
function paint(){for(const k of ORD){const g=C.P[k];const solo=S.iso&&S.iso!==k&&!(S.iso==='nuc'&&k==='nol');g.visible=!S.hid.has(k)&&!solo;
    const faint=!S.iso&&((S.xray&&S.sel!==k&&(S.sel||k==='mem'||k==='nuc'))||(S.mode==='tour'&&S.v==='view'&&TOUR[S.tour][0]!==k&&TOUR[S.tour][0]&&k!=='mem'));
    g.traverse(o=>{if(!o.isMesh)return;const m=o.material,u=m.userData,op=faint?.13:u.op,tr=faint||u.tr;if(m.transparent!==tr){m.transparent=tr;m.needsUpdate=true}m.opacity=op;m.depthWrite=!faint;o.castShadow=!faint;
      const on=S.v==='view'&&S.sel===k&&S.mode!=='test';m.emissive.set(on?'#6a4bd0':S.q&&S.q.good===k?'#2f9a5c':S.q&&S.q.bad===k?'#c23b3b':'#000');m.emissiveIntensity=on?.32:.5})}poke()}
let last=0;
function loop(t){requestAnimationFrame(loop);const dt=Math.min(.05,(t-last)/1000);last=t;if(document.hidden)return;
  let go=place();if(tw){tw.t=Math.min(1,tw.t+dt/.7);const e=1-Math.pow(1-tw.t,3);cam.position.lerpVectors(tw.a,tw.b,e);ct.target.lerpVectors(tw.c,tw.d,e);if(tw.t>=1)tw=null;go=1}
  if(S.v!=='view'&&!RM&&!tw&&showCell()){const a=Math.sin(t/3800)*.42+.1,r=14.3;cam.position.set(Math.sin(a)*r,1.9+Math.sin(t/5200)*.8,Math.cos(a)*r);ct.target.set(0,0,0);go=1}
  ct.enabled=S.v==='view';if(ct.update())go=1;if(go)poke();if(dirty>0&&showCell()){dirty--;re.render(sc,cam);if(S.v==='view')labels()}}
const showCell=()=>S.v!=='chap'||isCell();const isCell=()=>S.sub===CELL.sub&&S.cls===CELL.cls&&S.ci===CELL.ci;

/* ---------- atlas labels: names stand in the margins, a line runs to each part ---------- */
const side={};
function labels(){const box=$('#lab'),show=S.labels&&S.mode==='explore'&&!S.iso;box.hidden=!show;if(!show)return;const L=[],w=reg,cx=w.x+w.w/2,v=V3();
  for(const k of ORD){const el=box.querySelector(`[data-l="${k}"]`),vis=C.P[k].visible;el.style.display=vis?'':'none';if(!vis){lines[k].setAttribute('d','');dots[k].setAttribute('r',0);continue}
    v.copy(wp(k)).project(cam);const x=(v.x+1)/2*innerWidth,y=(1-v.y)/2*innerHeight;L.push({k,el,x,y,h:el.offsetHeight,wd:el.offsetWidth})}
  L.sort((a,b)=>a.x-b.x);const half=Math.ceil(L.length/2);L.forEach((o,i)=>{const s=i<half?0:1;if(side[o.k]==null||Math.abs(o.x-cx)>26||labels.n!==L.length)side[o.k]=s;o.s=side[o.k]});labels.n=L.length;
  for(const s of[0,1]){let G=L.filter(o=>o.s===s);while(G.length>half+1){const m=G.reduce((a,b)=>Math.abs(a.x-cx)<Math.abs(b.x-cx)?a:b);m.s=side[m.k]=1-s;G=G.filter(o=>o!==m)}}
  const cg=Math.min(cur.f*.5+(w.w<620?8:26),w.w/2-8);
  for(const s of[0,1]){const G=L.filter(o=>o.s===s).sort((a,b)=>a.y-b.y),gap=5;let y=w.y+6;G.forEach(o=>{o.t=Math.max(y,o.y-o.h/2);y=o.t+o.h+gap});let lim=w.y+w.h-2;for(let i=G.length-1;i>=0;i--){const o=G[i];if(o.t+o.h>lim)o.t=lim-o.h;lim=o.t-gap}
    G.forEach(o=>{const m=Math.max(10,w.w<560?10:cx-cg-w.x-150),lx=s?w.x+w.w-m-o.wd:w.x+m,on=S.sel===o.k;o.el.style.transform=`translate(${lx.toFixed(1)}px,${o.t.toFixed(1)}px)`;o.el.classList.toggle('on',on);o.el.classList.toggle('r',!!s);
      const ex=s?lx-5:lx+o.wd+5,ey=o.t+o.h/2,mx=ex+(s?-10:10);lines[o.k].setAttribute('d',`M${ex.toFixed(1)} ${ey.toFixed(1)}H${mx.toFixed(1)}L${o.x.toFixed(1)} ${o.y.toFixed(1)}`);lines[o.k].classList.toggle('on',on);dots[o.k].setAttribute('cx',o.x);dots[o.k].setAttribute('cy',o.y);dots[o.k].setAttribute('r',on?4:2.6)})}}
const lines={},dots={};
function mkLabels(){$('#lab').innerHTML=`<svg aria-hidden="true">${ORD.map(k=>`<path data-p="${k}"/><circle data-d="${k}"/>`).join('')}</svg>`+ORD.map(k=>`<button data-l="${k}" data-a="pick" data-k="${k}">${esc(nm(k))}</button>`).join('');ORD.forEach(k=>{lines[k]=$(`[data-p="${k}"]`);dots[k]=$(`[data-d="${k}"]`)})}

/* ---------- picking a part on the model ---------- */
const rc=new T.Raycaster();let dn=null;
cv.addEventListener('pointerdown',e=>dn=[e.clientX,e.clientY,performance.now()]);
cv.addEventListener('pointerup',e=>{if(S.v!=='view'||!dn||Math.hypot(e.clientX-dn[0],e.clientY-dn[1])>7||performance.now()-dn[2]>450)return;
  rc.setFromCamera(new T.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),cam);const h=rc.intersectObjects(ORD.filter(k=>C.P[k].visible).map(k=>C.P[k]),true).find(x=>x.object.material.opacity>.2);
  const k=h&&h.object.userData.k;if(S.mode==='test'){k&&answer(k);return}if(S.mode==='tour')return;if(k)pick(k);else{S.sel=null;paint();dock()}});
function pick(k){S.sel=S.sel===k&&!S.iso?null:k;if(S.iso&&S.sel)S.iso=S.sel;S.tool=S.sel?null:S.tool;S.hid.delete(k);paint();dock();side_()}

/* ---------- screens ---------- */
const unit={bio:{11:7},chem:{},phy:{}};
const counts=(sub,cls)=>CAT[sub][cls].reduce((a,c)=>a+c[1].length,0);
function go(v,o){Object.assign(S,o||{});const h=v==='home'?'home':v==='chap'?'chapter':'viewer';if(location.hash.slice(1)===h){S.v=v;draw()}else location.hash=h}
addEventListener('hashchange',route);
function route(){const h=location.hash.slice(1),v=h==='viewer'?'view':h==='chapter'?'chap':'home';const was=S.v;if(v==='view'&&!isCell())Object.assign(S,CELL);S.v=v;if(v==='view'&&was!=='view'){Object.assign(S,{sel:null,mode:'explore',tool:null,iso:null,xray:false,spread:0,q:null});S.hid.clear();C.spread(0);home()}draw()}
function draw(){document.body.dataset.v=S.v;document.body.classList.toggle('nocell',!showCell());$('#pg').hidden=S.v==='view';$('#vw').hidden=S.v!=='view';
  if(S.v==='home')dHome();else if(S.v==='chap')dChap();else dView();paint()}
function dHome(){const L=CAT[S.sub][S.cls],f=S.find.trim().toLowerCase();
  let list;if(f){const r=[];for(const s in CAT)for(const c in CAT[s])CAT[s][c].forEach((x,i)=>{const m=x[1].filter(n=>n.toLowerCase().includes(f));if(m.length||x[0].toLowerCase().includes(f))r.push([s,+c,i,x,m])});
    list=r.length?r.slice(0,30).map(([s,c,i,x,m])=>row(x,i,s,c,m.length?m.slice(0,3).join(', '):`${x[1].length} models`)).join(''):`<p class="none">No model or chapter matches “${esc(S.find)}”. Try heart, DNA or lens.</p>`}
  else list=L.map((x,i)=>row(x,i,S.sub,S.cls)).join('');
  const y=$('#pg').scrollTop;
  $('#pg').innerHTML=`<header class="bar"><button class="ib" data-a="exit" aria-label="Back to the app">${ic('back')}</button><b>3D Lab</b><button class="cls" data-a="cls" aria-label="Change class">Class ${S.cls}</button></header>
  <div class="sp" style="height:${wide()?0:heroH()-58}px"><button class="open" data-a="open"><span><b>Animal cell</b><small>12 parts, ready to explore</small></span><i>Open</i></button></div>
  <main class="sheet"><label class="find">${ic('search',20)}<input id="find" type="search" autocomplete="off" placeholder="Search heart, DNA, lens" value="${esc(S.find)}"></label>
   ${f?'':`<nav class="subs">${Object.keys(SUB).map(s=>`<button data-a="sub" data-k="${s}" aria-pressed="${s===S.sub}">${SUB[s]}</button>`).join('')}</nav><p class="sum">${L.length} chapters, ${counts(S.sub,S.cls)} models planned</p>`}
   <ol class="chs">${list}</ol></main>`;
  $('#pg').scrollTop=y;const q=$('#find');q.oninput=()=>{S.find=q.value;const p=q.selectionStart;dHome();const n=$('#find');n.focus();n.setSelectionRange(p,p)}}
const row=(x,i,s,c,sub)=>{const rd=s==='bio'&&c===11&&i===7;return `<li><button data-a="chap" data-s="${s}" data-c="${c}" data-i="${i}"><span class="no">${i+1}</span><span class="nm">${esc(x[0])}<small>${esc(sub?`Class ${c} ${SUB[s]}: ${sub}`:`${x[1].length} ${x[1].length===1?'model':'models'}`)}</small></span>${rd?'<em>1 ready</em>':''}${ic('go',18)}</button></li>`};
const TREE={'Animal cell':'Whole cell with 12 parts','Plant cell':'Cell wall, large vacuole, chloroplasts','Bacterial cell':'Envelope, nucleoid, plasmid, flagellum'};
function dChap(){const x=CAT[S.sub][S.cls][S.ci],c=isCell(),row2=(n,rd,lv)=>`<li class="lv${lv}"><button data-a="${rd?'open':'soon'}" data-n="${esc(n)}"><span class="nm">${esc(n)}${TREE[n]&&c?`<small>${TREE[n]}</small>`:''}</span>${rd?'<i class="op">Open</i>':'<em class="q">Not made yet</em>'}</button></li>`;
  const body=c?`<h2>Whole cells</h2><ul class="tree">${x[1].slice(0,3).map((n,i)=>row2(n,i===0,0)).join('')}</ul><h2>Go inside a part</h2><ul class="tree">${x[1].slice(3).map(n=>row2(n,false,0)).join('')}</ul>`:`<h2>Models in this chapter</h2><ul class="tree">${x[1].map(n=>row2(n,false,0)).join('')}</ul>`;
  $('#pg').innerHTML=`<header class="bar"><button class="ib" data-a="home" aria-label="All chapters">${ic('back')}</button><b>${SUB[S.sub]}, Class ${S.cls}</b><span class="ib"></span></header>
  <div class="sp" style="height:${wide()||!c?0:chapH()-58}px"></div><main class="sheet"><h1>${esc(x[0])}</h1><p class="sum">Chapter ${S.ci+1}. ${c?'1 of '+x[1].length+' models ready':x[1].length+' models planned'}</p>${body}</main>`;$('#pg').scrollTop=0}

/* ---------- viewer ---------- */
const TOUR=[[null,'The whole cell','This is an animal cell, opened from the front. The outer wall you see is the plasma membrane. Let us follow how the cell makes a protein and sends it out.'],
 ['nuc','1. The order is written','The gene for the protein is in the DNA inside the nucleus. A copy of it, the messenger RNA, leaves through a nuclear pore.'],
 ['rer','2. The protein is made','Ribosomes on the rough ER read the messenger RNA and build the protein. It enters the space inside the ER.'],
 ['gol','3. It is finished and packed','Vesicles carry the protein to the forming face of the Golgi apparatus. It is modified there and leaves from the maturing face.'],
 ['mem','4. It is sent out','A vesicle joins the plasma membrane and releases the protein outside the cell.'],
 ['mit','Where the energy comes from','Mitochondria supply the ATP that this work needs.']];
function dView(){$('#vt').textContent=S.lang==='hi'?'जन्तु कोशिका':'Animal cell';$('#lang').textContent=S.lang==='hi'?'English':'हिन्दी';mkLabels();dock();side_()}
function side_(){const el=$('#sidep');if(el)el.innerHTML=partList()}
const partList=()=>`<ul class="pl">${ORD.map(k=>{const off=S.hid.has(k);return `<li class="${S.sel===k?'on':''}${off?' off':''}"><button class="pn" data-a="pick" data-k="${k}"><i style="background:${PM[k][3]}"></i>${esc(nm(k))}</button><button class="ib" data-a="eye" data-k="${k}" aria-label="${off?'Show':'Hide'} ${esc(PM[k][1])}" aria-pressed="${!off}">${ic(off?'off':'eye',20)}</button></li>`}).join('')}</ul>`;
const TOOLS=[['parts','Parts'],['label','Labels'],['cut','Cut'],['spread','Spread'],['fade','X-ray'],['reset','Reset']];
function dock(){const m=S.mode;let p='';
  if(m==='explore'){if(S.sel){const x=PM[S.sel],i=ORD.indexOf(S.sel);p=`<div class="info"><div class="hd"><div><h2>${esc(nm(S.sel))}</h2><small>${esc(S.lang==='hi'?x[1]:x[2])}</small></div><button class="ib" data-a="unpick" aria-label="Close">${ic('x',20)}</button></div><p>${esc(x[4])}</p><ul>${x[5].map(f=>`<li>${esc(f)}</li>`).join('')}</ul>
      <div class="act"><button data-a="iso" aria-pressed="${!!S.iso}">${S.iso?'Show all':'Isolate'}</button><button data-a="eye" data-k="${S.sel}">Hide</button><button data-a="step" data-d="-1" aria-label="Previous part">${ic('back',20)}</button><button data-a="step" data-d="1" aria-label="Next part">${ic('go',20)}</button></div></div>`}
    else if(S.tool==='parts')p=`<div class="info lst"><div class="hd"><h2>Parts</h2><button class="tx" data-a="all">Show all</button><button class="ib" data-a="tool" data-k="parts" aria-label="Close">${ic('x',20)}</button></div>${partList()}</div>`;
    else if(S.tool==='cut'||S.tool==='spread')p=`<div class="info sl"><label for="rg">${S.tool==='cut'?'Cut depth':'Spread the parts apart'}<output>${S[S.tool]}%</output></label><input id="rg" type="range" min="0" max="100" value="${S[S.tool]}" style="--p:${S[S.tool]}%"></div>`;
    p+=`<div class="tools">${TOOLS.map(([k,n])=>`<button data-a="tool" data-k="${k}" aria-pressed="${k==='label'?S.labels:k==='fade'?S.xray:k==='reset'?false:S.tool===k||(S[k]>0&&k==='spread')}">${ic(k)}<span>${n}</span></button>`).join('')}</div>`}
  else if(m==='tour'){const s=TOUR[S.tour];p=`<div class="info"><div class="hd"><h2>${esc(s[1])}</h2></div><p>${esc(s[2])}</p><div class="act tr"><button data-a="tour" data-d="-1" ${S.tour?'':'disabled'}>Back</button><span class="dots">${TOUR.map((_,i)=>`<i class="${i<=S.tour?'on':''}"></i>`).join('')}</span><button class="pri" data-a="tour" data-d="1">${S.tour<TOUR.length-1?'Next':'Take the test'}</button></div></div>`}
  else{const q=S.q;p=q.done?`<div class="info"><div class="hd"><h2>${q.ok} of ${q.set.length} correct</h2></div><p>${q.miss.length?'Look at these again: '+q.miss.map(k=>esc(nm(k))).join(', ')+'.':'You found every part.'}</p><div class="act"><button class="pri" data-a="retry">Try again</button><button data-a="mode" data-k="explore">Explore</button></div></div>`
    :`<div class="info"><div class="hd"><div><small>Question ${q.i+1} of ${q.set.length}</small><h2>Tap the ${esc(nm(q.set[q.i]))}</h2></div></div><p class="fb" role="status">${q.msg||'Turn the model if you cannot see it.'}</p>${q.lock?`<div class="act"><button class="pri" data-a="nextq">${q.i<q.set.length-1?'Next question':'See the score'}</button></div>`:''}</div>`}
  $('#dock').innerHTML=`<nav class="modes">${[['explore','Explore'],['tour','Tour'],['test','Test']].map(([k,n])=>`<button data-a="mode" data-k="${k}" aria-pressed="${m===k}">${n}</button>`).join('')}</nav>${p}`;
  const r=$('#rg');if(r)r.oninput=()=>{S[S.tool]=+r.value;r.style.setProperty('--p',r.value+'%');r.parentNode.querySelector('output').textContent=r.value+'%';S.tool==='cut'?C.cut(cutD()):C.spread(S.spread/100);poke()};poke()}
function newQ(){const a=ORD.filter(k=>!['cyt','vac','rib'].includes(k)).sort(()=>Math.random()-.5).slice(0,5);S.q={set:a,i:0,ok:0,miss:[]}}
function answer(k){const q=S.q;if(!q||q.lock||q.done)return;const w=q.set[q.i];q.lock=1;q.good=w;if(k===w){q.ok++;q.msg='Correct. '+esc(PM[w][4])}else{q.bad=k;q.miss.push(w);q.msg=`That is the ${esc(nm(k))}. The ${esc(nm(w))} is now shown in green.`}paint();dock()}
let tt;const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),2600)};
const A={exit(){toast('In the app, this goes back to the Library.')},home(){go('home')},open(){go('view',CELL)},
 soon(e){toast(`${e.dataset.n} is planned. It will be built after this design is approved.`)},cls(){S.cls=S.cls===11?12:11;S.find='';dHome()},sub(e){S.sub=e.dataset.k;dHome()},
 chap(e){go('chap',{sub:e.dataset.s,cls:+e.dataset.c,ci:+e.dataset.i})},upv(){go('chap',CELL)},lang(){S.lang=S.lang==='hi'?'en':'hi';dView()},
 pick(e){pick(e.dataset.k)},unpick(){S.sel=null;S.iso=null;paint();dock();side_()},eye(e){const k=e.dataset.k;if(S.hid.has(k))S.hid.delete(k);else{S.hid.add(k);if(S.sel===k){S.sel=null;S.iso=null;toast(`${PM[k][1]} hidden. Open Parts to bring it back.`)}}paint();dock();side_()},
 all(){S.hid.clear();S.iso=null;paint();dock();side_()},iso(){S.iso=S.iso?null:S.sel;S.iso?focus(S.iso):home();paint();dock()},
 step(e){const i=(ORD.indexOf(S.sel)+ +e.dataset.d+ORD.length)%ORD.length;S.sel=ORD[i];S.hid.delete(S.sel);if(S.iso){S.iso=S.sel;focus(S.sel)}paint();dock();side_()},
 tool(e){const k=e.dataset.k;if(k==='label')S.labels=!S.labels;else if(k==='fade'){S.xray=!S.xray}else if(k==='reset'){Object.assign(S,{sel:null,tool:null,iso:null,xray:false,spread:0,cut:46,labels:true});S.hid.clear();C.cut(cutD());C.spread(0);home();side_()}else{S.sel=null;S.iso=null;S.tool=S.tool===k?null:k}paint();dock()},
 mode(e){Object.assign(S,{mode:e.dataset.k,sel:null,iso:null,tool:null,xray:false,spread:0,cut:46,q:null,tour:0});S.hid.clear();C.cut(cutD());C.spread(0);home();if(S.mode==='test')newQ();paint();dock();side_()},
 tour(e){const n=S.tour+ +e.dataset.d;if(n>=TOUR.length){A.mode({dataset:{k:'test'}});return}S.tour=n;const k=TOUR[n][0];S.sel=k;k?focus(k):home();paint();dock()},
 nextq(){const q=S.q;q.lock=0;q.good=q.bad=q.msg=null;if(++q.i>=q.set.length)q.done=1;paint();dock()},retry(){newQ();paint();dock()}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');b&&A[b.dataset.a]&&A[b.dataset.a](b)});
addEventListener('resize',size);new ResizeObserver(poke).observe($('#dock'));
$('#pg').addEventListener('scroll',()=>{const s=$('#pg .sheet'),b=$('#pg .bar');b&&b.classList.toggle('sc',s.getBoundingClientRect().top<b.offsetHeight-6)},{passive:true});
$('#upb').innerHTML=ic('back');S.v='home';route();size();requestAnimationFrame(loop);document.body.classList.add('rdy');
if(/test/.test(location.search))window.__S={S,A,C,poke,ans:answer};
