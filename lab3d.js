/* lab3d.js: Aspiron 3D Lab. A separate full-screen app inside the student app (Library → 3D models, Tools → 3D Lab,
   Ultra Learning → 3D models). Class → subject → chapter folder → topic → a 3D model you can turn, zoom and explore.
   v3.js fetches lab3d-models.js and this file the first time, then calls window.__lab3d.open({plan, upgrade}).
   Everything lives in its own Shadow DOM with its own look. The 3D models are drawn on a plain 2D canvas (no library).
   Plans: everyone can open the Lab and every model. Without Ultra the first model of each chapter is a free demo and the
   others open as a preview that only turns by itself (no rotate, zoom, labels or explanations); Ultra unlocks everything. */
(function(){
'use strict';
const LM=window.__L3M;if(!LM)return;
const {M,TP,CAT,SUBJ}=LM;
const RM=(()=>{try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){return false}})();
const ls={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CLASSES=[9,10,11,12];

/* ---------- colour ---------- */
const CC={};
function rgb(h){if(CC[h])return CC[h];let x=h.replace('#','');if(x.length===3)x=x.split('').map(c=>c+c).join('');const n=parseInt(x,16);return CC[h]=[n>>16&255,n>>8&255,n&255]}
const mix=(c,t,k)=>[c[0]+(t[0]-c[0])*k,c[1]+(t[1]-c[1])*k,c[2]+(t[2]-c[2])*k];
const css=(c,a)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a==null?1:a})`;
const WH=[255,255,255],BK=[6,7,16];

/* ---------- 3D renderer ---------- */
const LT=(()=>{const v=[-.45,.65,.62],l=Math.hypot(...v);return v.map(x=>x/l)})();
function draw(ctx,W,H,scene,cam,opt){opt=opt||{};ctx.clearRect(0,0,W,H);if(!scene)return;
  const cy=Math.cos(cam.yaw),sy=Math.sin(cam.yaw),cp=Math.cos(cam.pitch),sp=Math.sin(cam.pitch),D=6,Fs=Math.min(W,H)*(Math.min(W,H)/(opt.dpr||1)>620?1.5:1.78)*cam.zoom*(1.6/(scene.R||1.6)),ox=W/2+(opt.dx||0)*W,oy=H/2+(opt.dy||0);
  const tf=p=>{const x1=p[0]*cy+p[2]*sy,z1=-p[0]*sy+p[2]*cy,y2=p[1]*cp-z1*sp,z2=p[1]*sp+z1*cp;return [x1,y2,z2]};
  const rv=p=>{const x1=p[0]*cy+p[2]*sy,z1=-p[0]*sy+p[2]*cy;return [x1,p[1]*cp-z1*sp,p[1]*sp+z1*cp]};
  const pr=v=>{const s=Fs/(D-v[2]);return [ox+v[0]*s,oy-v[1]*s,s]};
  const items=[],P=scene.p;
  for(let i=0;i<P.length;i++){const q=P[i];
    if(q.k==='s'){const v=tf(q.p);items.push([v[2]+q.r*.3,0,q,v])}
    else if(q.k==='l'){const a=tf(q.p1),b=tf(q.p2);items.push([(a[2]+b[2])/2,1,q,a,b])}
    else if(q.k==='t'){const vs=q.pts.map(tf),K=6;for(let j=0;j<vs.length-1;j+=K){const ch=vs.slice(j,Math.min(vs.length,j+K+1));let z=0;for(const v of ch)z+=v[2];items.push([z/ch.length,5,q,ch])}}
    else if(q.k==='f'){const vs=q.pts.map(tf);let z=0;for(const v of vs)z+=v[2];items.push([z/vs.length+(q.zb||0),2,q,vs])}
    else if(q.k==='e'){const v=tf(q.p);items.push([v[2],3,q,v])}
    else if(q.k==='d'){if(!q.pts.length)continue;const vs=q.pts.map(tf);let z=0;for(const v of vs)z+=v[2];items.push([z/vs.length,4,q,vs])}}
  items.sort((a,b)=>a[0]-b[0]);
  for(const it of items){const q=it[2],c=rgb(q.c),al=q.a==null?1:q.a;ctx.globalAlpha=al;
    if(it[1]===0){const [x,y,s]=pr(it[3]),r=Math.max(.6,q.r*s);
      if(q.glow){ctx.globalCompositeOperation='lighter';const g=ctx.createRadialGradient(x,y,0,x,y,r*3.2);g.addColorStop(0,css(c,.55*al));g.addColorStop(1,css(c,0));ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r*3.2,0,6.2832);ctx.fill();ctx.globalCompositeOperation='source-over'}
      const g=ctx.createRadialGradient(x-r*.38,y-r*.42,r*.06,x,y,r);g.addColorStop(0,css(mix(c,WH,.75)));g.addColorStop(.35,css(mix(c,WH,.12)));g.addColorStop(.85,css(mix(c,BK,.35)));g.addColorStop(1,css(mix(c,BK,.6)));
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,6.2832);ctx.fill()}
    else if(it[1]===1||it[1]===5){const ps=it[1]===5?it[3].map(pr):[pr(it[3]),pr(it[4])],a=ps[0],b=ps[ps.length-1],w=Math.max(.8,q.w*(a[2]+b[2])/2);const path=(o)=>{ctx.beginPath();ps.forEach((p,i)=>i?ctx.lineTo(p[0]-o,p[1]-o):ctx.moveTo(p[0]-o,p[1]-o));ctx.stroke()};ctx.lineJoin='round';ctx.lineCap='round';if(q.dash)ctx.setLineDash([Math.max(3,w*3),Math.max(3,w*3)]);
      const shade=q.st||q.k==='t'&&q.w>.025;const fog=.82+.18*Math.max(-1,Math.min(1,(it[0])/1.6));
      if(shade&&w>2.2){ctx.strokeStyle=css(mix(c,BK,.45));ctx.lineWidth=w;path(0);
        ctx.strokeStyle=css(mix(c,WH,.05));ctx.lineWidth=w*.68;path(0);
        ctx.strokeStyle=css(mix(c,WH,.6),.85);ctx.lineWidth=w*.22;path(w*.16)}
      else{ctx.strokeStyle=css(mix(c,BK,1-fog));ctx.lineWidth=w;path(0)}
      if(q.dash)ctx.setLineDash([])}
    else if(it[1]===2){const vs=it[3],ps=vs.map(pr);let br=1;if(q.sh&&vs.length>2){const u=[vs[1][0]-vs[0][0],vs[1][1]-vs[0][1],vs[1][2]-vs[0][2]],w=[vs[2][0]-vs[0][0],vs[2][1]-vs[0][1],vs[2][2]-vs[0][2]],n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n)||1;
        br=.5+.62*Math.abs((n[0]*LT[0]+n[1]*LT[1]+n[2]*LT[2])/l)}
      ctx.fillStyle=css(br>1?mix(c,WH,br-1):mix(c,BK,1-br));ctx.beginPath();ps.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fill();if(q.fs){ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=1.2;ctx.stroke()}
      if(q.st){ctx.globalAlpha=Math.min(1,al*2.2);ctx.strokeStyle=css(rgb(q.st),.7);ctx.lineWidth=1;ctx.stroke()}}
    else if(it[1]===3){const v=it[3],ax=q.ax.map(rv);let a=0,b=0,cxy=0;for(const u of ax){a+=u[0]*u[0];b+=u[1]*u[1];cxy+=u[0]*u[1]}
      const tr=(a+b)/2,dt=Math.sqrt(Math.max(0,(a-b)*(a-b)/4+cxy*cxy)),l1=tr+dt,l2=Math.max(1e-6,tr-dt),ang=-.5*Math.atan2(2*cxy,a-b),[x,y,s]=pr(v),r1=Math.max(.7,Math.sqrt(l1)*s),r2=Math.max(.7,Math.sqrt(l2)*s);
      ctx.save();ctx.translate(x,y);ctx.rotate(ang);ctx.scale(r1,r2);const ca=Math.cos(-ang),sa=Math.sin(-ang),hx=(-.4*ca+.42*sa)*(r1+r2)/2/r1,hy=(-.4*sa-.42*ca)*(r1+r2)/2/r2;
      const g=ctx.createRadialGradient(hx,hy,.05,0,0,1);g.addColorStop(0,css(mix(c,WH,.7)));g.addColorStop(.4,css(mix(c,WH,.1)));g.addColorStop(.9,css(mix(c,BK,.38)));g.addColorStop(1,css(mix(c,BK,.6)));
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,6.2832);ctx.fill();ctx.restore()}
    else{const sz=(q.sz||2)*(opt.dpr||1)*Math.min(1.4,Math.max(.6,cam.zoom));ctx.fillStyle=css(c);for(const v of it[3]){const p=pr(v),f=.55+.45*Math.max(-1,Math.min(1,v[2]/1.3));ctx.globalAlpha=al*(.35+.65*f);ctx.fillRect(p[0]-sz/2,p[1]-sz/2,sz,sz)}}}
  ctx.globalAlpha=1;
  return (pt)=>{const v=tf(pt),p=pr(v);return [p[0],p[1],v[2]]}}

/* a model + topic settings → shapes; still models are built once */
const BC=new Map();
function ctlOf(m,P){return typeof m.ctl==='function'?m.ctl(P):(m.ctl||[])}
function sceneOf(id,t,vals){const tp=TP[id],m=M[tp[2]],P=Object.assign({},tp[3],vals||{}),key=id+'|'+JSON.stringify(vals||{});
  if(!m.anim&&BC.has(key))return BC.get(key);let r;try{r=m.build(m.anim?t:0,P)}catch(e){console.error(e);r={p:[],l:[]}}r.R=m.R;if(!m.anim){BC.set(key,r);if(BC.size>80)BC.delete(BC.keys().next().value)}return r}
function camOf(id){const m=M[TP[id][2]],c=m.cam||{};return {yaw:c.yaw==null?.55:c.yaw,pitch:c.pitch==null?.32:c.pitch,zoom:1}}

/* ---------- a live 3D stage (viewer and the home showcase) ---------- */
function Stage(cv,o){this.cv=cv;this.o=o||{};this.ctx=cv.getContext('2d');this.cam={yaw:.5,pitch:.3,zoom:1};this.t0=performance.now();this.t=0;this.auto=!RM;this.play=true;this.vel=[0,0];this.drag=0;this.hold=0;this.raf=0;this.dirty=true;this.vals={};
  this.ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>{this.size();this.kick()}):null;this.ro&&this.ro.observe(cv);this.size()}
Stage.prototype.size=function(){const r=this.cv.getBoundingClientRect(),d=Math.min(2.5,window.devicePixelRatio||1);this.dpr=d;this.W=Math.max(10,Math.round(r.width*d));this.H=Math.max(10,Math.round(r.height*d));if(this.cv.width!==this.W)this.cv.width=this.W;if(this.cv.height!==this.H)this.cv.height=this.H;this.dirty=true};
Stage.prototype.set=function(id,vals){this.id=id;this.m=M[TP[id][2]];this.vals=vals||{};const c=camOf(id);this.cam=Object.assign(this.cam,c);this.home=Object.assign({},c);this.dirty=true;this.kick()};
Stage.prototype.kick=function(){if(!this.raf&&!this.dead)this.raf=requestAnimationFrame(ts=>this.frame(ts))};
Stage.prototype.frame=function(ts){this.raf=0;if(this.dead)return;const dt=Math.min(.05,(ts-(this.last||ts))/1000);this.last=ts;let more=false;
  if(this.play&&this.m&&this.m.anim){this.t+=dt;this.dirty=true;more=true}
  if(!this.drag){if(Math.abs(this.vel[0])+Math.abs(this.vel[1])>1e-4){this.cam.yaw+=this.vel[0];this.cam.pitch=Math.max(-1.45,Math.min(1.45,this.cam.pitch+this.vel[1]));this.vel=this.vel.map(v=>v*.92);this.dirty=true;more=true}
    else if(this.auto&&ts>this.hold){this.cam.yaw+=dt*(this.o.spin||.32);this.dirty=true;more=true}else if(this.auto)more=true}
  if(this.dirty&&this.id&&!document.hidden){this.dirty=false;const sc=sceneOf(this.id,this.t,this.vals);this.sc=sc;this.proj=draw(this.ctx,this.W,this.H,sc,this.cam,{dpr:this.dpr,dx:this.o.dx||0,dy:(this.o.dy||0)*this.dpr});this.o.onDraw&&this.o.onDraw(this)}
  if(more||this.drag)this.kick()};
Stage.prototype.stop=function(){this.dead=true;cancelAnimationFrame(this.raf);this.raf=0;this.ro&&this.ro.disconnect()};
Stage.prototype.bind=function(){const cv=this.cv,pt=new Map();let pinch=0,z0=1,lastTap=0;
  const on=(e,f,o)=>cv.addEventListener(e,f,o);
  on('pointerdown',e=>{if(this.lock)return;try{cv.setPointerCapture(e.pointerId)}catch(x){}pt.set(e.pointerId,[e.clientX,e.clientY]);this.drag=pt.size;this.vel=[0,0];this.hold=performance.now()+3500;
    if(pt.size===2){const [a,b]=[...pt.values()];pinch=Math.hypot(a[0]-b[0],a[1]-b[1]);z0=this.cam.zoom}
    const now=Date.now();if(pt.size===1&&now-lastTap<280){this.reset()}lastTap=now;this.kick()});
  on('pointermove',e=>{if(!pt.has(e.pointerId))return;const p=pt.get(e.pointerId),dx=e.clientX-p[0],dy=e.clientY-p[1];pt.set(e.pointerId,[e.clientX,e.clientY]);
    if(pt.size===1){const k=.0085;this.cam.yaw+=dx*k;this.cam.pitch=Math.max(-1.45,Math.min(1.45,this.cam.pitch+dy*k));this.vel=[dx*k*.9,dy*k*.9]}
    else if(pt.size===2){const [a,b]=[...pt.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)this.cam.zoom=Math.max(.55,Math.min(3,z0*d/pinch))}this.hold=performance.now()+3500;this.dirty=true;this.kick()});
  const up=e=>{pt.delete(e.pointerId);this.drag=pt.size;if(pt.size<2)pinch=0;this.kick()};on('pointerup',up);on('pointercancel',up);
  on('wheel',e=>{if(this.lock)return;e.preventDefault();this.cam.zoom=Math.max(.55,Math.min(3,this.cam.zoom*Math.exp(-e.deltaY*.0015)));this.hold=performance.now()+2500;this.dirty=true;this.kick()},{passive:false})};
Stage.prototype.reset=function(){Object.assign(this.cam,this.home||{yaw:.5,pitch:.3,zoom:1});this.vel=[0,0];this.dirty=true;this.kick()};
Stage.prototype.zoomBy=function(f){this.cam.zoom=Math.max(.55,Math.min(3,this.cam.zoom*f));this.hold=performance.now()+2500;this.dirty=true;this.kick()};
function still(cv,id,cam){const r=cv.getBoundingClientRect(),d=Math.min(2,window.devicePixelRatio||1),W=Math.round(r.width*d),H=Math.round(r.height*d);if(!W||!H)return;cv.width=W;cv.height=H;
  const sc=sceneOf(id,1.2,{});draw(cv.getContext('2d'),W,H,sc,cam||Object.assign(camOf(id),{zoom:.9}),{dpr:d*.8})}

/* ---------- icons ---------- */
const IC={x:'<path d="M18 6 6 18M6 6l12 12"/>',back:'<path d="m15 18-6-6 6-6"/>',right:'<path d="m9 18 6-6-6-6"/>',search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  folder:'<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.6l2 2.2h7.4A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',lock:'<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  crown:'<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',play:'<path d="M7 5v14l12-7z"/>',pause:'<path d="M8 5v14M16 5v14"/>',spin:'<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
  tag:'<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.4"/>',reset:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  cube:'<path d="m12 2.5 8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3z"/><path d="m3.5 7.3 8.5 4.9 8.5-4.9M12 12.2v9.3"/>',plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',check:'<path d="m5 12.5 4.5 4.5L19 7"/>',
  spark:'<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',book:'<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5"/>',
  filter:'<path d="M4 6h16M7 12h10M10 18h4"/>',target:'<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
  hand:'<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5V4a1.5 1.5 0 0 1 3 0v6m0-4.5a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.9-2.5L5 15.5a1.6 1.6 0 0 1 2.5-2z"/>'};
const ic=(k,s)=>`<svg viewBox="0 0 24 24" width="${s||20}" height="${s||20}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]||''}</svg>`;
const SIC={phy:'<circle cx="12" cy="12" r="1.6"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(120 12 12)"/>',
  chem:'<path d="M9 3h6M10 3v6.5L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9.5V3"/><path d="M7 15h10"/>',bio:'<path d="M7 3c0 6 10 6 10 12s-10 6-10 6M17 3c0 6-10 6-10 12"/><path d="M8.5 6.5h7M8.5 17.5h7M10 12h4"/>',
  math:'<path d="M18 5H6l6 7-6 7h12"/>'};
const sic=(k,s)=>`<svg viewBox="0 0 24 24" width="${s||18}" height="${s||18}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SIC[k]}</svg>`;

/* ---------- look ---------- */
const CSS=`
:host{all:initial;
  --bg:#f5f5f3;--bg2:#ebebe8;--surface:#fff;--surface2:#f0f0ee;--line:#e4e4e0;--tx:#17181b;--mut:#5e6066;--faint:#72757c;--ink:#1d1e22;--onInk:#fff;
  --acc:#85672c;--acc1:#e6cf9a;--acc2:#b08945;--onAcc:#1d1608;--accSoft:#f4ecdc;--hero1:#2b2d32;--hero2:#111215;--heroTx:#f4f2ec;--heroMut:rgba(244,242,236,.66);
  --glow:rgba(222,186,112,.32);--ok:#2d7a58;--scrim:rgba(12,12,14,.4);--r:20px;--sh:0 1px 2px rgba(20,20,24,.04),0 10px 30px -14px rgba(20,20,24,.14);
  --f:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--ease:cubic-bezier(.22,1,.36,1);--spring:cubic-bezier(.34,1.56,.64,1)}
*{box-sizing:border-box;margin:0;padding:0}
.app{position:fixed;inset:0;background:linear-gradient(180deg,var(--bg) 0%,var(--bg2) 100%) var(--bg);color:var(--tx);font-family:var(--f);font-size:15px;line-height:1.5;-webkit-font-smoothing:antialiased;
  overflow:hidden;-webkit-tap-highlight-color:transparent;animation:appIn .35s var(--ease)}
@keyframes appIn{from{opacity:0;transform:translate3d(0,14px,0)}to{opacity:1;transform:none}}
.bg{display:none}
.glass,.card{background:var(--surface);border:1px solid var(--line);box-shadow:var(--sh)}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:inherit}
button:focus-visible,input:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.pg{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.pg.fwd{animation:pgF .38s var(--ease)}.pg.bwd{animation:pgB .3s var(--ease)}
@keyframes pgF{from{opacity:0;transform:translate3d(20px,0,0)}to{opacity:1;transform:none}}@keyframes pgB{from{opacity:0;transform:translate3d(-16px,0,0)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.app,.pg{animation:none!important}}
.wrap{max-width:1080px;margin:0 auto;padding:calc(env(safe-area-inset-top,0px) + 10px) max(16px,env(safe-area-inset-right,0px)) calc(36px + env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:20px}
.top{display:flex;align-items:center;gap:12px;min-height:52px;position:sticky;top:0;z-index:5;margin:0 -16px;padding:6px 16px;background:color-mix(in srgb,var(--bg) 86%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
.ib{width:42px;height:42px;flex:0 0 42px;border-radius:14px;display:grid;place-items:center;color:var(--tx);transition:transform .35s var(--spring)}
.ib:active{transform:scale(.92)}
.brand{display:flex;align-items:center;gap:10px;flex:1;min-width:0}
.logo{width:38px;height:38px;flex:0 0 38px;border-radius:12px;display:grid;place-items:center;background:var(--accSoft);color:var(--acc)}
.brand b{display:block;font-size:17px;font-weight:600;letter-spacing:-.02em;line-height:1.2;white-space:nowrap}.brand b em{font-style:normal;color:var(--acc)}
.brand small{display:block;font-size:12px;color:var(--mut)}
.plc{display:inline-flex;align-items:center;gap:5px;padding:6px 9px;border-radius:8px;font-size:10.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap;background:var(--surface2);color:var(--mut)}
.plc.u{background:linear-gradient(155deg,var(--hero1),var(--hero2));color:var(--acc1)}
.tt{flex:1;min-width:0}.tt h1{font-size:18px;font-weight:600;letter-spacing:-.02em;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tt p{font-size:12.5px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hero{position:relative;overflow:hidden;color:var(--heroTx);border-radius:24px;border:0;background:radial-gradient(120% 90% at 100% 0%,var(--glow) 0%,transparent 55%),linear-gradient(155deg,var(--hero1) 0%,var(--hero2) 100%);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 18px 40px -22px rgba(0,0,0,.55)}
section.hero{min-height:420px;display:grid;align-items:end}
.hero canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y}
.htx{position:relative;z-index:1;padding:20px;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.eb{font-size:12px;font-weight:500;color:var(--acc1);display:flex;align-items:center;gap:6px}
.htx h2{font-size:30px;font-weight:600;letter-spacing:-.03em;line-height:1.1}
.grad{color:var(--acc1)}
.htx p{color:var(--heroMut);max-width:420px;font-size:13.5px}
.stats{display:flex;gap:22px;margin-top:8px;padding-top:12px;border-top:1px solid rgba(255,255,255,.1)}
.stats b{font-size:20px;font-weight:600;letter-spacing:-.02em;display:block;line-height:1.1}.stats small{font-size:12px;color:var(--heroMut)}
@media(min-width:820px){section.hero{min-height:360px;align-items:center}.htx{padding:36px;max-width:52%}.htx h2{font-size:38px}}
.ub{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:var(--r)}
.ub .ci,.lk .ci{width:42px;height:42px;flex:0 0 42px;border-radius:13px;display:grid;place-items:center;background:var(--accSoft);color:var(--acc)}
.ub div{flex:1;min-width:0}.ub b{display:block;font-size:14.5px;font-weight:600}.ub small{display:block;color:var(--mut);font-size:12.5px;line-height:1.4}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:42px;padding:0 18px;border-radius:13px;font-size:14.5px;font-weight:500;white-space:nowrap;color:var(--onInk);
  background:linear-gradient(180deg,color-mix(in srgb,var(--ink) 84%,var(--onInk)) 0%,var(--ink) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.14);transition:transform .3s var(--spring)}
.btn:active{transform:scale(.96)}
.btn.g{color:var(--onAcc);background:linear-gradient(135deg,var(--acc1) 0%,var(--acc2) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 8px 20px -10px var(--acc2)}
.btn.a{}.btn.o{color:var(--tx);background:var(--surface2);box-shadow:none}
.sb{display:flex;align-items:center;gap:10px;height:48px;padding:0 15px;border-radius:15px;color:var(--faint)}
.sb input{flex:1;min-width:0;height:100%;background:none;border:0;outline:0;color:var(--tx);font:inherit;font-size:15px}.sb input::placeholder{color:var(--faint)}
.sh{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding-inline:4px}.sh h3{font-size:17.5px;font-weight:600;letter-spacing:-.025em}.sh span{font-size:12.5px;color:var(--mut)}
.cls{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}@media(min-width:820px){.cls{grid-template-columns:repeat(4,1fr)}}
.ct{border-radius:var(--r);padding:16px;min-height:146px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;transition:transform .35s var(--spring)}
.ct:active{transform:scale(.97)}
.ct .n{font-size:40px;font-weight:600;letter-spacing:-.04em;line-height:1}.ct .n small{display:block;font-size:12.5px;font-weight:500;letter-spacing:0;color:var(--mut);margin-bottom:6px}
.ct .m{display:flex;flex-direction:column;gap:8px}.ct .m b{font-size:13px;font-weight:500;color:var(--mut)}.ct .m span{display:flex;gap:5px}
.ct .m i{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:var(--accSoft);color:var(--acc)}
.hs{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 -16px;padding:2px 16px 8px;scrollbar-width:none}.hs::-webkit-scrollbar{display:none}
.rc{flex:0 0 200px;scroll-snap-align:start;border-radius:var(--r);overflow:hidden;display:flex;flex-direction:column}
.rc canvas,.tc canvas{display:block;width:100%;background:radial-gradient(120% 90% at 100% 0%,var(--glow) 0%,transparent 55%),linear-gradient(155deg,var(--hero1) 0%,var(--hero2) 100%)}
.rc canvas{height:112px}.rc div{padding:10px 14px 14px}.rc b{font-size:14px;font-weight:600;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rc small{color:var(--mut);font-size:12px}
.tabs{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:4px;border-radius:14px;background:var(--surface2);border:0;box-shadow:none;position:sticky;top:calc(env(safe-area-inset-top,0px) + 62px);z-index:4}
.tabs button{display:flex;align-items:center;justify-content:center;gap:6px;height:38px;padding:0 6px;border-radius:10px;color:var(--mut);font-size:13.5px;font-weight:500;transition:color .25s,background .25s;min-width:0}
.tabs button.on{color:var(--tx);background:var(--surface);box-shadow:0 1px 3px rgba(0,0,0,.1)}.tabs i{display:grid}
.tabs em{display:none;font-style:normal;font-size:11.5px;color:var(--faint)}
.fg{display:grid;grid-template-columns:1fr;gap:12px}@media(min-width:620px){.fg{grid-template-columns:1fr 1fr}}@media(min-width:960px){.fg{grid-template-columns:1fr 1fr 1fr}}
.fd{border-radius:var(--r);padding:14px 16px;display:grid;grid-template-columns:46px 1fr 18px;gap:14px;align-items:center;transition:transform .35s var(--spring);text-align:left}
.fd:active{transform:scale(.98)}
.fd .fi{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;color:var(--acc);background:var(--accSoft)}
.fd small{font-size:12px;color:var(--faint)}.fd b{display:block;font-size:15px;font-weight:600;letter-spacing:-.01em;line-height:1.3;margin:1px 0 6px}
.fd .pr{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--mut)}.fd .pr i{flex:1;height:5px;border-radius:9px;background:var(--surface2);overflow:hidden;max-width:110px}.fd .pr i u{display:block;height:100%;background:linear-gradient(90deg,var(--acc1),var(--acc2));border-radius:9px}
.fd>svg{color:var(--faint)}
.tl{display:grid;grid-template-columns:1fr;gap:12px}@media(min-width:620px){.tl{grid-template-columns:1fr 1fr}}@media(min-width:960px){.tl{grid-template-columns:1fr 1fr 1fr}}
.tc{border-radius:var(--r);overflow:hidden;display:flex;flex-direction:column;transition:transform .35s var(--spring);position:relative;text-align:left}
.tc:active{transform:scale(.98)}.tc canvas{height:160px}
.tc .tx{padding:12px 16px 14px;display:flex;align-items:center;gap:12px}.tc .tx div{flex:1;min-width:0}.tc b{display:block;font-size:15px;font-weight:600;letter-spacing:-.01em}.tc small{color:var(--mut);font-size:12.5px}
.bd{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:4px 8px;border-radius:7px;white-space:nowrap}
.bd.f{color:var(--ok);background:color-mix(in srgb,var(--ok) 12%,transparent)}.bd.l{background:linear-gradient(155deg,var(--hero1),var(--hero2));color:var(--acc1)}.bd.s{background:var(--surface2);color:var(--mut)}
.tc .no{position:absolute;left:12px;top:12px;font-size:12px;font-weight:600;color:var(--heroMut);padding:4px 8px;border-radius:8px;background:rgba(255,255,255,.08)}
.sr{display:flex;flex-direction:column;border-radius:var(--r);padding:2px 16px}.sr button{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--line);text-align:left}.sr button:last-child{border-bottom:0}
.sr button div{flex:1;min-width:0}.sr b{font-size:14.5px;font-weight:600;display:block}.sr small{color:var(--mut);font-size:12px}.sr button>svg{color:var(--faint)}
.sr i{width:36px;height:36px;flex:0 0 36px;border-radius:11px;display:grid;place-items:center;color:var(--acc);background:var(--accSoft)}
.em{padding:24px;border-radius:var(--r);text-align:center;color:var(--mut)}
/* viewer: the model sits on the app's dark hero colours in every theme, so all models stay readable */
.vw{position:absolute;inset:0;overflow:hidden;color:var(--heroTx);background:radial-gradient(90% 60% at 80% 0%,var(--glow) 0%,transparent 60%),linear-gradient(165deg,var(--hero1) 0%,var(--hero2) 100%)}
.vw canvas.cv{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}.vw canvas.cv:active{cursor:grabbing}
.vw .flr{position:absolute;left:50%;bottom:20%;width:min(60vw,440px);height:50px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(ellipse,rgba(0,0,0,.35),transparent 70%);pointer-events:none}
.vt{position:absolute;left:0;right:0;top:0;z-index:3;display:flex;align-items:center;gap:10px;padding:calc(env(safe-area-inset-top,0px) + 10px) max(16px,env(safe-area-inset-right,0px)) 10px max(16px,env(safe-area-inset-left,0px));pointer-events:none}
.vt>*{pointer-events:auto}.vt .ib,.rail{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.14);box-shadow:none;color:var(--heroTx);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.vt .ttl{flex:1;min-width:0;text-align:center;background:none;border:0;box-shadow:none}
.vt .ttl small{display:block;font-size:12px;color:var(--heroMut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.vt .ttl b{display:block;font-size:16.5px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vt .plc{background:rgba(255,255,255,.1);color:var(--heroTx)}
.rail{position:absolute;right:max(12px,env(safe-area-inset-right,0px));top:50%;transform:translateY(-50%);z-index:3;display:flex;flex-direction:column;gap:4px;padding:5px;border-radius:17px}
.rail button{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;color:var(--heroMut);transition:background .2s,color .2s,transform .3s var(--spring)}.rail button:active{transform:scale(.9)}
.rail button.on{color:var(--hero2);background:var(--heroTx)}.rail hr{border:0;height:1px;background:rgba(255,255,255,.14);margin:2px 6px}
.pins{position:absolute;inset:0;z-index:2;pointer-events:none}
.pin{position:absolute;left:0;top:0;pointer-events:auto;display:flex;align-items:center;gap:7px;transform:translate3d(-9999px,0,0);transition:opacity .25s;will-change:transform;color:var(--heroTx)}
.pin i{width:12px;height:12px;flex:0 0 12px;border-radius:50%;background:var(--heroTx);box-shadow:0 0 0 4px color-mix(in srgb,var(--acc1) 40%,transparent)}
.pin span{font-size:12.5px;font-weight:500;padding:5px 9px;border-radius:9px;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.12);white-space:nowrap;max-width:46vw;overflow:hidden;text-overflow:ellipsis}
.pin.l{flex-direction:row-reverse}.pin.bk{opacity:.35}.pin.on i{background:var(--acc1)}.pin.on span{background:var(--acc1);color:var(--onAcc);border-color:transparent}
.pin.pl{pointer-events:none}.pin.pl i{display:none}.pin.pl span{background:none;border:0;padding:0;font-size:13px;font-weight:600;color:var(--heroMut)}
.pin.nm i{width:22px;height:22px;flex:0 0 22px;display:grid;place-items:center;font-size:11px;font-style:normal;font-weight:700;color:var(--hero2);background:var(--heroTx)}
.pin.nm span{display:none}.pin.nm.on span{display:block}.pin.nm.on i{background:var(--acc1);color:var(--onAcc)}
.pins.off .pin:not(.pl){opacity:0;pointer-events:none}
.dock{position:absolute;left:0;right:0;bottom:0;z-index:3;padding:0 max(16px,env(safe-area-inset-right,0px)) calc(14px + env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:10px;align-items:center;pointer-events:none}
.dock>*{pointer-events:auto;width:100%;max-width:560px}
.ctl{border-radius:var(--r);padding:12px 16px;display:flex;flex-direction:column;gap:10px;color:var(--tx)}
.ctl label{display:flex;flex-direction:column;gap:8px;font-size:13px;color:var(--mut)}.ctl label span{display:flex;justify-content:space-between}.ctl label b{color:var(--tx);font-weight:600;font-variant-numeric:tabular-nums}
.ctl input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:6px;border-radius:9px;background:linear-gradient(90deg,var(--acc2) var(--p),var(--surface2) var(--p));outline:0}
.ctl input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:var(--surface);border:1px solid var(--line);box-shadow:0 2px 8px rgba(0,0,0,.25)}
.ctl input[type=range]::-moz-range-thumb{width:22px;height:22px;border-radius:50%;background:var(--surface);border:1px solid var(--line)}
.seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:2px;padding:4px;border-radius:14px;background:var(--surface2);overflow-x:auto;scrollbar-width:none}.seg::-webkit-scrollbar{display:none}
.seg button{height:34px;padding:0 10px;border-radius:10px;font-size:13px;font-weight:500;color:var(--mut);text-align:center;white-space:nowrap}.seg button.on{color:var(--tx);background:var(--surface);box-shadow:0 1px 3px rgba(0,0,0,.1)}
.chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:2px}.chips::-webkit-scrollbar{display:none}
.chips button{flex:0 0 auto;height:36px;padding:0 13px;border-radius:99px;font-size:13px;font-weight:500;border:1px solid rgba(255,255,255,.14);background:rgba(0,0,0,.35);color:var(--heroTx);display:flex;align-items:center;gap:6px}
.chips button.on{background:var(--acc1);border-color:var(--acc1);color:var(--onAcc)}
.chips em{font-style:normal;font-size:11px;font-weight:700;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.16)}.chips button.on em{background:rgba(0,0,0,.12)}
.bar{display:flex;gap:8px;align-items:center}.bar .btn{flex:1;height:44px}.bar .ib{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.14);color:var(--heroTx)}
.bar .btn.a{color:var(--hero2);background:var(--heroTx);box-shadow:none}
.lk{border-radius:var(--r);padding:16px;display:flex;flex-direction:column;gap:12px;color:var(--tx)}
.lk .h{display:flex;gap:12px;align-items:center}.lk b{font-size:15px;font-weight:600;display:block}.lk small{color:var(--mut);font-size:12.5px;line-height:1.45;display:block}.lk .row{display:flex;gap:8px}.lk .row .btn{flex:1}
.hint{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);z-index:2;display:flex;align-items:center;gap:8px;padding:9px 13px;border-radius:12px;font-size:13px;color:var(--heroTx);background:rgba(0,0,0,.5);border:0;box-shadow:none;pointer-events:none;white-space:nowrap;animation:hint 3.2s var(--ease) forwards}
@keyframes hint{0%{opacity:0;transform:translate(-50%,-40%)}12%,75%{opacity:1;transform:translate(-50%,-50%)}100%{opacity:0}}
/* sheet: same as the app's bottom sheet */
.scrim{position:absolute;inset:0;z-index:8;background:var(--scrim);opacity:0;visibility:hidden;transition:opacity .3s,visibility 0s linear .3s}
.scrim.on{opacity:1;visibility:visible;transition:opacity .3s}
.sht{position:absolute;left:50%;bottom:0;z-index:9;width:min(100%,560px);max-height:80vh;overflow-y:auto;transform:translate3d(-50%,105%,0);transition:transform .42s var(--ease);border-radius:24px 24px 0 0;
  padding:10px 20px calc(24px + env(safe-area-inset-bottom,0px));background:var(--surface);color:var(--tx);box-shadow:0 -10px 40px -12px rgba(0,0,0,.3);overscroll-behavior:contain}
.sht.on{transform:translate3d(-50%,0,0)}
.sht .gr{width:38px;height:5px;border-radius:9px;background:var(--line);margin:0 auto 14px}
.sht h4{font-size:19px;font-weight:600;letter-spacing:-.02em;margin-bottom:4px}.sht .sub{color:var(--mut);font-size:13px;margin-bottom:12px}
.sht p{color:var(--tx);font-size:14.5px;line-height:1.6}
.kp{display:flex;flex-direction:column;gap:8px;margin:4px 0 12px;list-style:none}.kp li{display:flex;gap:10px;font-size:14px;line-height:1.5;color:var(--mut)}.kp li::before{content:'';flex:0 0 6px;height:6px;margin-top:8px;border-radius:50%;background:var(--acc)}
.pl2{display:flex;flex-direction:column}.pl2 button{display:flex;flex-direction:column;gap:2px;padding:12px 0;border-bottom:1px solid var(--line);text-align:left}.pl2 button:last-child{border-bottom:0}.pl2 b{font-size:14.5px;font-weight:600}.pl2 small{color:var(--mut);font-size:13px;line-height:1.45}
.sht .lbl{font-size:12.5px;font-weight:600;color:var(--faint);margin:14px 0 4px}
.toast{position:absolute;left:50%;bottom:calc(28px + env(safe-area-inset-bottom,0px));z-index:12;transform:translate(-50%,16px);opacity:0;padding:11px 16px;border-radius:13px;font-size:13.5px;background:var(--ink);color:var(--onInk);transition:opacity .3s,transform .3s var(--ease);pointer-events:none;max-width:90vw;text-align:center}
.toast.on{opacity:1;transform:translate(-50%,0)}
/* home: the hero runs edge to edge and up to the top, with the name, plan, search and filter on it */
.hx{position:relative;color:var(--heroTx);overflow:hidden;border-radius:0 0 28px 28px;background:radial-gradient(120% 80% at 100% 0%,var(--glow) 0%,transparent 55%),linear-gradient(160deg,var(--hero1) 0%,var(--hero2) 100%);box-shadow:0 18px 40px -24px rgba(0,0,0,.55)}
.hx-in{max-width:1080px;margin:0 auto;padding:calc(env(safe-area-inset-top,0px) + 12px) max(16px,env(safe-area-inset-right,0px)) 20px max(16px,env(safe-area-inset-left,0px));display:grid;grid-template-areas:"top" "cv" "tx" "sr";gap:12px}
.hx-top{grid-area:top;display:flex;align-items:center;gap:10px;min-height:44px}
.hx-bk{width:34px;height:34px;flex:0 0 34px;border-radius:11px;display:grid;place-items:center;color:var(--heroTx);background:rgba(255,255,255,.1)}
.hx .brand b{font-size:18px}.hx .brand b em{color:var(--acc1)}.hx .brand small{color:var(--heroMut)}
.hx .plc{background:rgba(255,255,255,.1);color:var(--heroTx)}.hx .plc.u{background:rgba(255,255,255,.1);color:var(--acc1)}
.hx-cv{grid-area:cv;position:relative;height:230px;margin:0 -16px}.hx-cv canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y}
.hx-tx{grid-area:tx}.hx-tx h2{font-size:26px;font-weight:600;letter-spacing:-.03em;line-height:1.15}.hx-tx p{margin-top:4px;color:var(--heroMut);font-size:13.5px}
.hx-sr{grid-area:sr;display:flex;gap:8px}
.hsb{flex:1;min-width:0;display:flex;align-items:center;gap:10px;height:48px;padding:0 14px;border-radius:15px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.14);color:var(--heroMut)}
.hsb input{flex:1;min-width:0;height:100%;background:none;border:0;outline:0;color:var(--heroTx);font:inherit;font-size:15px}.hsb input::placeholder{color:var(--heroMut)}
.hfl{position:relative;width:48px;height:48px;flex:0 0 48px;border-radius:15px;display:grid;place-items:center;color:var(--hero2);background:var(--heroTx);transition:transform .3s var(--spring)}.hfl:active{transform:scale(.93)}
.hfl.on::after{content:'';position:absolute;right:8px;top:8px;width:8px;height:8px;border-radius:50%;background:var(--acc2);box-shadow:0 0 0 2px var(--heroTx)}
@media(min-width:820px){.hx-in{grid-template-columns:1fr 1fr;grid-template-areas:"top top" "tx cv" "sr cv";column-gap:32px;padding-bottom:28px}.hx-cv{height:300px;margin:0}.hx-tx{align-self:end}.hx-tx h2{font-size:38px}.hx-sr{align-self:start}}
.wrap.hw{padding-top:20px}
.fsum{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:var(--r);text-align:left}.fsum>span:nth-child(2){flex:1;min-width:0}.fsum small{display:block;font-size:12px;color:var(--mut)}.fsum b{display:block;font-size:15px;font-weight:600}
.lnk{font-size:13.5px;font-weight:600;color:var(--acc)}
.sbg{display:grid;grid-template-columns:1fr;gap:10px}@media(min-width:620px){.sbg{grid-template-columns:1fr 1fr}}
.sbc{display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:var(--r);text-align:left;transition:transform .35s var(--spring)}.sbc:active{transform:scale(.98)}.sbc>span:nth-child(2){flex:1;min-width:0}
.sbc b{display:block;font-size:16px;font-weight:600;letter-spacing:-.01em}.sbc small{color:var(--mut);font-size:12.5px}.sbc>svg{color:var(--faint)}.sbc .ti{width:46px;height:46px;border-radius:14px}
.ti{width:42px;height:42px;flex:0 0 42px;border-radius:13px;display:grid;place-items:center;background:var(--surface2);color:var(--tx)}.ti.g{background:var(--accSoft);color:var(--acc)}
.ct.me{border-color:color-mix(in srgb,var(--acc) 45%,var(--line))}
.fch{display:flex;flex-wrap:wrap;gap:8px}.fch button{height:40px;padding:0 15px;border-radius:12px;font-size:14px;font-weight:500;background:var(--surface2);color:var(--tx);border:1px solid transparent}
.fch button.on{background:var(--ink);color:var(--onInk)}
.btn.blk{display:flex;width:100%;height:48px}
@media(min-width:560px){.tabs em{display:inline}}@media(min-width:820px){.pin span{max-width:260px}}
`;

/* ---------- data helpers ---------- */
const chapters=(c,s)=>(CAT[c]&&CAT[c][s])||[];
function countC(c){let ch=0,ids=new Set();for(const s in CAT[c])for(const x of CAT[c][s]){ch++;x[1].forEach(i=>ids.add(i))}return {ch,m:ids.size}}
const ALLIDS=(()=>{const o=new Set();for(const c in CAT)for(const s in CAT[c])for(const x of CAT[c][s])x[1].forEach(i=>o.add(i));return [...o]})();
const TOTALCH=CLASSES.reduce((a,c)=>a+countC(c).ch,0);
function whereOf(id){for(const c of CLASSES)for(const s in CAT[c]){const L=CAT[c][s];for(let i=0;i<L.length;i++){const j=L[i][1].indexOf(id);if(j>=0)return {c,s,ch:i,j}}}return null}

/* ---------- the app ---------- */
let host=null,sr=null,$=null,OPT={},NAV=[],closing=null,stg=null,hero=null,seen=new Set(ls.get('l3_seen',[])),recent=ls.get('l3_recent',[]),Q='',tT=0,docOv='';
const ultra=()=>OPT.plan==='ultra';
/* the filter = the student's goal in the app (exam + class). v3 passes it in and saves changes back (opt.cat, opt.saveCat) */
const GOALS0=[{k:'NEET',t:'NEET',cls:['Class 11','Class 12','Dropper']},{k:'JEE',t:'IIT-JEE',cls:['Class 11','Class 12','Dropper']},{k:'CBSE',t:'CBSE Boards',cls:['Class 9','Class 10','Class 11','Class 12']},{k:'CUET',t:'CUET',cls:['Class 12','Dropper']}];
let FT={e:'',c:''},FD=null;
const goals=()=>(OPT.goals&&OPT.goals.length?OPT.goals:GOALS0);
const goalT=k=>((goals().find(g=>g.k===k)||{}).t)||k;
const clsNums=c=>c==='Dropper'?[11,12]:/^Class (9|10|11|12)$/.test(c||'')?[+c.slice(6)]:[];
const subjFor=e=>e==='NEET'?['phy','chem','bio']:e==='JEE'?['phy','chem','math']:['phy','chem','bio','math'];
const ftOk=()=>!!(FT.e&&clsNums(FT.c).length);
const ftTxt=()=>goalT(FT.e)+' · '+FT.c;
function isFree(w){return !!w&&w.j===0}
function canUse(st){return ultra()||(st&&st.free)}

function toast(m){const t=$('.toast');if(!t)return;t.textContent=m;t.classList.add('on');clearTimeout(tT);tT=setTimeout(()=>t.classList.remove('on'),2400)}
function hap(){try{navigator.vibrate&&navigator.vibrate(6)}catch(e){}}
function go(st){NAV.push(st);try{history.pushState({l3:NAV.length},'',location.href)}catch(e){}render('fwd')}
function onKey(e){if(!host)return;if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();back()}}
function close(cb){if(!host)return;closing={cb};const n=NAV.length+(sheetOn()?1:0);if(n>0){try{history.go(-n)}catch(e){finish()}setTimeout(()=>{if(host&&closing)finish()},900)}else finish()}
function finish(){const cb=closing&&closing.cb;closing=null;stopStages();removeEventListener('popstate',onPop,true);removeEventListener('keydown',onKey,true);
  if(host&&host.parentNode)host.parentNode.removeChild(host);host=null;sr=null;NAV=[];document.documentElement.style.overflow=docOv;const oc=OPT.onClose;if(oc)setTimeout(()=>{try{oc()}catch(e){}},20);if(cb)setTimeout(cb,40)}
function stopStages(){if(stg){stg.stop();stg=null}if(hero){hero.stop();hero=null}}

function open(opt){OPT=opt||{};if(host){return}{const c=OPT.cat&&OPT.cat.e?OPT.cat:ls.get('l3_cat',{});FT={e:c.e||'',c:c.c||''}}docOv=document.documentElement.style.overflow;document.documentElement.style.overflow='hidden';
  host=document.createElement('div');host.id='aspiron-3d-lab';host.style.cssText='position:fixed;inset:0;z-index:2147483000';applyTheme(opt&&opt.theme);sr=host.attachShadow({mode:'open'});
  sr.innerHTML=`<style>${CSS}</style><div class="app" role="dialog" aria-label="Aspiron 3D Lab"><div class="bg"><i></i><i></i><i></i><b></b></div><div class="pg" id="pg"></div><div class="scrim" id="scrim"></div><div class="sht" id="sht" role="dialog" aria-modal="true"></div><div class="toast" role="status"></div></div>`;
  $=s=>sr.querySelector(s);document.body.appendChild(host);
  sr.addEventListener('click',onClick);$('#scrim').addEventListener('click',()=>back());
  addEventListener('popstate',onPop,true);addEventListener('keydown',onKey,true);
  NAV=[];const w=opt&&opt.topic&&TP[opt.topic]?whereOf(opt.topic):null;go({v:'home'});if(w){NAV.push({v:'cls',c:w.c,s:w.s},{v:'ch',c:w.c,s:w.s,ch:w.ch});try{history.pushState({l3:2},'',location.href);history.pushState({l3:3},'',location.href)}catch(e){}go({v:'view',id:opt.topic,c:w.c,s:w.s,ch:w.ch})}}

const A={};
function onClick(e){const el=e.target.closest('[data-a]');if(!el||!sr.contains(el))return;const f=A[el.dataset.a];if(f){e.preventDefault();f(el,e)}}
A.close=()=>close();A.back=()=>back();
A.cls=el=>{hap();const c=+el.dataset.c;go({v:'cls',c,s:firstSubj(c)})};
A.subj=el=>{const st=NAV[NAV.length-1];st.s=el.dataset.s;render('');const pg=$('#pg');pg&&(pg.scrollTop=0)};
A.ch=el=>{hap();const st=NAV[NAV.length-1];go({v:'ch',c:el.dataset.c?+el.dataset.c:st.c,s:el.dataset.s||st.s,ch:+el.dataset.i})};
A.sub=el=>{hap();go({v:'sub',s:el.dataset.s})};
A.subj2=el=>{const st=NAV[NAV.length-1];st.s=el.dataset.s;render('');const pg=$('#pg');pg&&(pg.scrollTop=0)};
/* filter sheet: exam, then class (only the classes of that exam, like the app's goal picker) */
function fltHtml(){const g=goals().find(x=>x.k===FD.e);return `<h4>Filter</h4><p class="sub">This is your goal in the app too. Change it here and the app changes with it.</p>
  <div class="lbl">Exam</div><div class="fch">${goals().map(x=>`<button data-a="fE" data-v="${esc(x.k)}" class="${FD.e===x.k?'on':''}" aria-pressed="${FD.e===x.k}">${esc(x.t)}</button>`).join('')}</div>
  <div class="lbl">Class</div><div class="fch">${g?g.cls.map(c=>`<button data-a="fC" data-v="${esc(c)}" class="${FD.c===c?'on':''}" aria-pressed="${FD.c===c}">${esc(c)}</button>`).join(''):'<p class="sub" style="margin:0">Pick an exam first.</p>'}</div>
  <button class="btn blk" data-a="fGo" style="margin-top:20px">Show models</button>`}
A.flt=()=>{FD={e:FT.e,c:FT.c};openSheet(`<div id="fsb">${fltHtml()}</div>`)};
A.fE=el=>{FD.e=el.dataset.v;const g=goals().find(x=>x.k===FD.e);if(g&&!g.cls.includes(FD.c))FD.c='';hap();$('#fsb').innerHTML=fltHtml()};
A.fC=el=>{FD.c=el.dataset.v;hap();$('#fsb').innerHTML=fltHtml()};
A.fGo=()=>{if(!FD.e||!FD.c){toast(FD.e?'Pick your class':'Pick your exam');return}FT={e:FD.e,c:FD.c};ls.set('l3_cat',FT);let ok=true;
  if(OPT.saveCat){try{ok=OPT.saveCat(FT.e,FT.c)!==false}catch(e){ok=false}}closeSheet();NAV[NAV.length-1]={v:'home'};render('');toast(ok?'Now showing '+ftTxt():'Showing '+ftTxt()+' here. Could not save it in the app.')};
A.tp=el=>{hap();const id=el.dataset.id,w=el.dataset.c?{c:+el.dataset.c,s:el.dataset.s,ch:+el.dataset.ch}:whereOf(id);go({v:'view',id,c:w.c,s:w.s,ch:w.ch})};
A.up=()=>{close(()=>{OPT.upgrade&&OPT.upgrade()})};
A.sheetX=()=>back();
function firstSubj(c){return Object.keys(CAT[c])[0]}

function render(dir){stopStages();closeSheet(true);const st=NAV[NAV.length-1];if(!st)return;const pg=$('#pg');pg.className='pg'+(dir&&!RM?' '+dir:'');void pg.offsetWidth;
  if(st.v==='home')vHome(pg);else if(st.v==='sub')vSub(pg,st);else if(st.v==='cls')vCls(pg,st);else if(st.v==='ch')vCh(pg,st);else vView(pg,st);if(st.v!=='view')pg.scrollTop=st.y||0}

const planChip=()=>ultra()?`<span class="plc u">${ic('crown',12)}Ultra</span>`:`<span class="plc">${ic('lock',11)}Preview</span>`;
const topBar=(t,s)=>`<header class="top"><button class="ib glass" data-a="back" aria-label="Back">${ic('back',21)}</button><div class="tt"><h1>${esc(t)}</h1>${s?`<p>${esc(s)}</p>`:''}</div>${planChip()}</header>`;

function vHome(pg){const rec=recent.filter(i=>TP[i]).slice(0,8),on=ftOk(),cn=clsNums(FT.c),subs=subjFor(FT.e);
  const subCard=x=>{let ch=0,ids=new Set();cn.forEach(c=>chapters(c,x).forEach(y=>{ch++;y[1].forEach(i=>ids.add(i))}));if(!ch)return '';
    return `<button class="sbc card" data-a="sub" data-s="${x}"><span class="ti g">${sic(x,21)}</span><span><b>${SUBJ[x][0]}</b><small>${ch} chapters · ${ids.size} models</small></span>${ic('right',18)}</button>`};
  pg.innerHTML=`<section class="hx"><div class="hx-in">
   <div class="hx-top"><button class="hx-bk" data-a="close" aria-label="Back to the app">${ic('back',19)}</button><div class="brand"><div><b>Aspiron <em>3D Lab</em></b><small>Class 9–12 · NEET · JEE · CBSE</small></div></div>${planChip()}</div>
   <div class="hx-cv"><canvas id="hcv" aria-hidden="true"></canvas></div>
   <div class="hx-tx"><h2>See every chapter in <span class="grad">3D</span></h2><p>${ALLIDS.length} models to turn and zoom: molecules, cells, fields and waves.</p></div>
   <div class="hx-sr"><label class="hsb">${ic('search',19)}<input id="q" type="search" autocomplete="off" placeholder="Search DNA, solenoid, sp³…" value="${esc(Q)}" aria-label="Search all 3D models"></label><button class="hfl${on?' on':''}" data-a="flt" aria-label="Filter by exam and class">${ic('filter',20)}</button></div>
  </div></section>
  <div class="wrap hw"><div id="sres"></div>
  ${on?`<button class="fsum card" data-a="flt"><span class="ti g">${ic('target',19)}</span><span><small>Showing models for</small><b>${esc(ftTxt())}</b></span><span class="lnk">Change</span></button>`
     :`<button class="fsum card" data-a="flt"><span class="ti g">${ic('target',19)}</span><span><small>Set your exam and class</small><b>See the subjects for you</b></span><span class="lnk">Set</span></button>`}
  ${ultra()?'':`<div class="ub glass"><span class="ci">${ic('crown',20)}</span><div><b>You are in preview</b><small>The first model of every chapter is free. Ultra opens all ${ALLIDS.length} models.</small></div><button class="btn g" data-a="up">Get Ultra</button></div>`}
  ${on?`<div class="sh"><h3>Subjects</h3><span>${esc(FT.c)}</span></div><div class="sbg">${subs.map(subCard).join('')}</div>`:''}
  <div class="sh"><h3>${on?'All classes':'Choose your class'}</h3><span>${ALLIDS.length} models</span></div>
  <div class="cls">${CLASSES.map(c=>{const k=countC(c);return `<button class="ct glass${cn.includes(c)?' me':''}" data-a="cls" data-c="${c}"><span class="n"><small>Class${cn.includes(c)?' · yours':''}</small>${c}</span><span class="m"><b>${k.ch} chapters · ${k.m} models</b><span>${Object.keys(CAT[c]).map(s=>`<i title="${SUBJ[s][0]}">${sic(s,13)}</i>`).join('')}</span></span></button>`}).join('')}</div>
  ${rec.length?`<div class="sh"><h3>Continue exploring</h3><span>Recently opened</span></div><div class="hs">${rec.map(id=>`<button class="rc glass" data-a="tp" data-id="${id}"><canvas data-th="${id}"></canvas><div><b>${esc(TP[id][0])}</b><small>${esc(TP[id][1])}</small></div></button>`).join('')}</div>`:''}
  </div>`;
  const wide=innerWidth>=820;hero=new Stage($('#hcv'),{spin:.28});hero.set('dna');hero.cam.zoom=wide?.95:1.05;hero.kick();
  thumbs(pg);const q=$('#q');q.addEventListener('input',()=>{Q=q.value;drawSearch()});drawSearch()}
/* one subject of the student's class: every chapter folder (a dropper sees Class 11 and Class 12) */
function vSub(pg,st){const cn=clsNums(FT.c).length?clsNums(FT.c):[11,12],subs=subjFor(FT.e).filter(x=>cn.some(c=>chapters(c,x).length));if(!subs.includes(st.s))st.s=subs[0]||st.s;
  pg.innerHTML=`<div class="wrap">${topBar(SUBJ[st.s][0],(ftOk()?ftTxt():'Class 11 and 12'))}
  <nav class="tabs glass" role="tablist">${subs.map(x=>`<button role="tab" aria-selected="${x===st.s}" class="${x===st.s?'on':''}" data-a="subj2" data-s="${x}"><i>${sic(x,17)}</i>${SUBJ[x][0]}</button>`).join('')}</nav>
  ${cn.map(c=>{const L=chapters(c,st.s);if(!L.length)return '';return `${cn.length>1?`<div class="sh"><h3>Class ${c}</h3><span>${L.length} chapters</span></div>`:''}<div class="fg">${L.map((x,i)=>folder(x,i,c,st.s)).join('')}</div>`}).join('')}</div>`}
function folder(x,i,c,s){const n=x[1].length,d=x[1].filter(id=>seen.has(id)).length;return `<button class="fd glass" data-a="ch" data-i="${i}" data-c="${c}" data-s="${s}"><span class="fi">${ic('folder',24)}</span><span><small>Chapter folder</small><b>${esc(x[0])}</b><span class="pr">${n} ${n===1?'model':'models'}<i><u style="width:${Math.round(d*100/n)}%"></u></i>${d?d+' seen':''}</span></span>${ic('right',18)}</button>`}
function drawSearch(){const b=$('#sres');if(!b)return;const w=Q.trim().toLowerCase();if(!w){b.innerHTML='';return}
  const hits=ALLIDS.filter(id=>(TP[id][0]+' '+TP[id][1]).toLowerCase().includes(w)).slice(0,24);
  b.innerHTML=hits.length?`<div class="sr card">${hits.map(id=>{const x=whereOf(id);return `<button data-a="tp" data-id="${id}"><i style="--c:${SUBJ[x.s][1]}">${sic(x.s,17)}</i><div><b>${esc(TP[id][0])}</b><small>Class ${x.c} · ${esc(CAT[x.c][x.s][x.ch][0])}</small></div>${ic('right',17)}</button>`}).join('')}</div>`:`<div class="em glass">Nothing found for “${esc(Q)}”. Try “cell”, “lens” or “orbital”.</div>`}

function vCls(pg,st){const c=st.c,subs=Object.keys(CAT[c]);if(!CAT[c][st.s])st.s=subs[0];const L=chapters(c,st.s),col=SUBJ[st.s][1];
  pg.innerHTML=`<div class="wrap">${topBar('Class '+c,countC(c).ch+' chapter folders · '+countC(c).m+' models')}
  <nav class="tabs glass" role="tablist">${subs.map(s=>`<button role="tab" aria-selected="${s===st.s}" class="${s===st.s?'on':''}" data-a="subj" data-s="${s}" style="--c:${SUBJ[s][1]}"><i>${sic(s,17)}</i>${SUBJ[s][0]}<em>${chapters(c,s).length}</em></button>`).join('')}</nav>
  <div class="fg">${L.map((x,i)=>{const n=x[1].length,d=x[1].filter(id=>seen.has(id)).length;return `<button class="fd glass" data-a="ch" data-i="${i}" style="--c:${col}"><span class="fi">${ic('folder',26)}</span><span><small>Chapter folder</small><b>${esc(x[0])}</b><span class="pr">${n} ${n===1?'model':'models'}<i><u style="width:${Math.round(d*100/n)}%"></u></i>${d?d+' seen':''}</span></span>${ic('right',18)}</button>`}).join('')}</div></div>`}

function vCh(pg,st){const x=CAT[st.c][st.s][st.ch],col=SUBJ[st.s][1];
  pg.innerHTML=`<div class="wrap">${topBar(x[0],'Class '+st.c+' · '+SUBJ[st.s][0]+' · '+x[1].length+' '+(x[1].length===1?'model':'models'))}
  ${ultra()?'':`<div class="ub glass"><span class="ci">${ic('crown',20)}</span><div><b>First model is free</b><small>Others open as a preview. Get Ultra to rotate, zoom and read every label.</small></div><button class="btn g" data-a="up">Ultra</button></div>`}
  <div class="tl">${x[1].map((id,j)=>{const free=j===0,ok=ultra()||free;return `<button class="tc glass" data-a="tp" data-id="${id}" data-c="${st.c}" data-s="${st.s}" data-ch="${st.ch}" style="--c:${col}"><canvas data-th="${id}" aria-hidden="true"></canvas><span class="no">${String(j+1).padStart(2,'0')}</span>
    <span class="tx"><div><b>${esc(TP[id][0])}</b><small>${esc(TP[id][1])}</small></div>${ultra()?(seen.has(id)?`<span class="bd s">${ic('check',12)}Seen</span>`:''):ok?`<span class="bd f">Free</span>`:`<span class="bd l">${ic('lock',11)}Ultra</span>`}</span></button>`}).join('')}</div></div>`;
  thumbs(pg)}
function thumbs(pg){const cvs=[...pg.querySelectorAll('canvas[data-th]')];let i=0;const step=()=>{if(!host)return;const t0=performance.now();while(i<cvs.length&&performance.now()-t0<12){const c=cvs[i++];if(c.isConnected)still(c,c.dataset.th)}if(i<cvs.length)requestAnimationFrame(step)};requestAnimationFrame(step)}

/* ---------- viewer ---------- */
function vView(pg,st){const id=st.id,tp=TP[id],m=M[tp[2]],w={c:st.c,s:st.s,ch:st.ch,j:CAT[st.c][st.s][st.ch][1].indexOf(id)};st.free=isFree(w);const ok=canUse(st),col=SUBJ[st.s][1],chName=CAT[st.c][st.s][st.ch][0];
  st.vals=st.vals||{};const P=Object.assign({},tp[3]),ctl=ctlOf(m,P);ctl.forEach(c=>{if(st.vals[c.k]==null)st.vals[c.k]=c.v});
  if(ok){seen.add(id);ls.set('l3_seen',[...seen]);recent=[id].concat(recent.filter(x=>x!==id)).slice(0,12);ls.set('l3_recent',recent)}
  const L=CAT[st.c][st.s][st.ch][1],j=L.indexOf(id);
  pg.innerHTML=`<div class="vw" style="--c:${col}"><div class="flr"></div><canvas class="cv" id="cv" aria-label="3D model of ${esc(tp[0])}. Drag to turn, pinch or scroll to zoom."></canvas><div class="pins${ok?'':' off'}" id="pins"></div>
   <header class="vt"><button class="ib glass" data-a="back" aria-label="Back">${ic('back',21)}</button><div class="ttl glass"><small>Class ${st.c} · ${esc(SUBJ[st.s][0])} · ${esc(chName)}</small><b>${esc(tp[0])}</b></div>${ok?`<button class="ib glass" data-a="info" aria-label="About this model">${ic('info',20)}</button>`:planChip()}</header>
   ${ok?`<div class="rail glass" role="toolbar" aria-label="Model tools"><button data-a="auto" class="${RM?'':'on'}" aria-label="Turn by itself" aria-pressed="${!RM}">${ic('spin',19)}</button><button data-a="lbl" class="on" aria-label="Show labels" aria-pressed="true">${ic('tag',19)}</button>${m.anim?`<button data-a="play" class="on" aria-label="Pause the motion" aria-pressed="true">${ic('pause',19)}</button>`:''}<hr><button data-a="zin" aria-label="Zoom in">${ic('plus',19)}</button><button data-a="zout" aria-label="Zoom out">${ic('minus',19)}</button><button data-a="reset" aria-label="Reset view">${ic('reset',18)}</button></div>`:''}
   <div class="dock">${ok?`${ctl.length?`<div class="ctl glass" id="ctl">${ctl.map(ctlHtml(st)).join('')}</div>`:''}<div class="chips" id="chips"></div>
     <div class="bar"><button class="ib" data-a="nav" data-d="-1" aria-label="Previous model"${j>0?'':' disabled style="opacity:.35"'}>${ic('back',20)}</button><button class="btn a" data-a="info">${ic('book',17)}Key points</button><button class="ib" data-a="nav" data-d="1" aria-label="Next model"${j<L.length-1?'':' disabled style="opacity:.35"'}>${ic('right',20)}</button></div>`
     :`<div class="lk glass"><div class="h"><span class="ci">${ic('lock',20)}</span><div><b>Preview of an Ultra model</b><small>You can watch it turn. Rotate, zoom, ${m.anim?'play, ':''}labels and key points open with Ultra.</small></div></div><div class="row"><button class="btn o" data-a="back">Free models</button><button class="btn g" data-a="up">${ic('crown',16)}Unlock with Ultra</button></div></div>`}</div>
   ${ok&&!ls.get('l3_hint',0)?`<div class="hint glass">${ic('hand',17)}Drag to turn · pinch to zoom · tap a glowing point</div>`:''}</div>`;
  if(ok)ls.set('l3_hint',1);
  const pins=$('#pins');let pinEls=[],selPin=-1,numMode=false;
  stg=new Stage($('#cv'),{dy:ok?-30:-50,spin:ok?.22:.35,onDraw:s=>placePins(s)});stg.lock=!ok;stg.set(id,st.vals);if(!ok){stg.auto=true}stg.bind();
  function buildPins(){const ls2=stg.sc?stg.sc.l:[];let n=0;const num=ls2.filter(l=>!l.plain).length>5;numMode=num;pins.innerHTML=ls2.map((l,i)=>`<button class="pin${l.plain?' pl':''}${num&&!l.plain?' nm':''}" data-a="pin" data-i="${i}" aria-label="${esc(l.t)}"><i>${num&&!l.plain?++n:''}</i><span>${esc(l.t)}</span></button>`).join('');pinEls=[...pins.children];
    const ch=$('#chips');if(ch){const real=ls2.map((l,i)=>[l,i]).filter(x=>!x[0].plain&&x[0].d);let n2=0;const nums=ls2.map(l=>l.plain?0:++n2);ch.innerHTML=real.map(([l,i])=>`<button data-a="pin" data-i="${i}">${numMode?`<em>${nums[i]}</em>`:''}${esc(l.t)}</button>`).join('');ch.style.display=real.length?'':'none'}}
  function placePins(s){if(!s.sc)return;if(pinEls.length!==s.sc.l.length||s._pk!==s.sc){s._pk=s.sc;if(pinEls.length!==s.sc.l.length||!m.anim)buildPins()}
    const d=s.dpr,W=s.W/d;s.sc.l.forEach((l,i)=>{const e=pinEls[i];if(!e)return;const p=s.proj(l.p),x=p[0]/d,y=p[1]/d,left=x>W*.62;
      e.classList.toggle('l',left);e.classList.toggle('bk',p[2]<-.25);e.classList.toggle('on',i===selPin);const ox=l.plain?-6:left?-(e.offsetWidth-6):-6;e.style.transform=`translate3d(${(x+ox).toFixed(1)}px,${(y-e.offsetHeight/2).toFixed(1)}px,0)`;
      if(m.anim&&e.lastChild.textContent!==l.t){e.lastChild.textContent=l.t;e.setAttribute('aria-label',l.t)}})}
  A.pin=el=>{const i=+el.dataset.i,l=stg&&stg.sc&&stg.sc.l[i];if(!l)return;hap();selPin=i;stg.dirty=true;stg.kick();
    [...($('#chips')||{children:[]}).children].forEach(b=>b.classList.toggle('on',+b.dataset.i===i));
    openSheet(`<h4>${esc(l.t)}</h4><p class="sub">${esc(tp[0])}</p>${l.d?`<p>${esc(l.d)}</p>`:'<p>Part of this model.</p>'}`,()=>{selPin=-1;[...($('#chips')||{children:[]}).children].forEach(b=>b.classList.remove('on'));if(stg){stg.dirty=true;stg.kick()}})};
  A.auto=el=>{stg.auto=!stg.auto;stg.hold=0;el.classList.toggle('on',stg.auto);el.setAttribute('aria-pressed',stg.auto);stg.kick();toast(stg.auto?'Turning by itself':'Turning stopped')};
  A.lbl=el=>{const on=!pins.classList.toggle('off');el.classList.toggle('on',on);el.setAttribute('aria-pressed',on)};
  A.play=el=>{stg.play=!stg.play;el.classList.toggle('on',stg.play);el.innerHTML=ic(stg.play?'pause':'play',19);el.setAttribute('aria-label',stg.play?'Pause the motion':'Play the motion');stg.kick()};
  A.reset=()=>stg.reset();A.zin=()=>stg.zoomBy(1.2);A.zout=()=>stg.zoomBy(1/1.2);
  A.nav=el=>{const k=j+ +el.dataset.d;if(k<0||k>=L.length)return;hap();const nst={v:'view',id:L[k],c:st.c,s:st.s,ch:st.ch};NAV[NAV.length-1]=nst;render(+el.dataset.d>0?'fwd':'bwd')};
  A.info=()=>{const pts=(stg.sc?stg.sc.l:[]).filter(l=>!l.plain&&l.d);openSheet(`<h4>${esc(tp[0])}</h4><p class="sub">Class ${st.c} · ${esc(chName)} · ${esc(tp[1])}</p>
    <div class="lbl">Parts and key points</div><div class="pl2">${pts.map(l=>`<button data-a="pin" data-i="${stg.sc.l.indexOf(l)}"><b>${esc(l.t)}</b><small>${esc(l.d)}</small></button>`).join('')||'<p>Turn the model to explore it.</p>'}</div>
    <div class="lbl">How to use</div><ul class="kp"><li>Drag with one finger to turn the model. Pinch or scroll to zoom. Double-tap to reset.</li><li>Tap a glowing point or a chip below the model to read about that part.</li>${ctl.length?'<li>Use the controls at the bottom to change the model and watch what happens.</li>':''}</ul>`)};
  const cel=$('#ctl');if(cel){cel.addEventListener('input',e=>{const r=e.target;if(r.type!=='range')return;st.vals[r.dataset.k]=+r.value;const c=ctl.find(x=>x.k===r.dataset.k);r.style.setProperty('--p',((r.value-c.min)*100/(c.max-c.min))+'%');r.closest('label').querySelector('b').textContent=r.value+(c.u||'');stg.vals=Object.assign({},st.vals);stg.dirty=true;stg.kick()});
    A.seg=el=>{st.vals[el.dataset.k]=+el.dataset.v;[...el.parentNode.children].forEach(b=>{b.classList.toggle('on',b===el);b.setAttribute('aria-pressed',b===el)});stg.vals=Object.assign({},st.vals);stg.dirty=true;pinEls=[];stg.kick()}}
  stg.kick()}
const ctlHtml=st=>c=>c.opts?`<div class="seg" role="group" aria-label="${esc(c.t)}">${c.opts.map((o,i)=>`<button data-a="seg" data-k="${c.k}" data-v="${i}" class="${st.vals[c.k]===i?'on':''}" aria-pressed="${st.vals[c.k]===i}">${esc(o)}</button>`).join('')}</div>`
  :`<label><span>${esc(c.t)}<b>${st.vals[c.k]}${esc(c.u||'')}</b></span><input type="range" min="${c.min}" max="${c.max}" step="${c.step||1}" value="${st.vals[c.k]}" data-k="${c.k}" style="--p:${(st.vals[c.k]-c.min)*100/(c.max-c.min)}%" aria-label="${esc(c.t)}"></label>`;

/* ---------- sheet ---------- */
let shOnClose=null;
const sheetOn=()=>!!(sr&&$('#sht')&&$('#sht').classList.contains('on'));
function openSheet(h,onClose){const s=$('#sht'),was=sheetOn();if(was&&shOnClose){const f=shOnClose;shOnClose=null;f()}s.innerHTML=`<div class="gr"></div>${h}`;s.scrollTop=0;s.classList.add('on');$('#scrim').classList.add('on');shOnClose=onClose||null;
  if(!was){try{history.pushState({l3s:1},'',location.href)}catch(e){}}setTimeout(()=>{const b=s.querySelector('button');b&&b.focus({preventScroll:true})},60)}

/* history: every page and the open sheet own one entry, so the phone's Back closes the sheet first, then the page */
let sheetPopIgnore=0;
function back(){if(sheetOn()){closeSheet();return}try{history.back()}catch(e){}}
function onPop(e){if(!host)return;if(e)e.stopImmediatePropagation();if(closing){finish();return}if(sheetPopIgnore){sheetPopIgnore--;return}
  if(sheetOn()){closeSheet(true);return}NAV.pop();if(!NAV.length){finish();return}render('bwd')}
function closeSheet(fromPop){if(!sr)return;const s=$('#sht');if(!s||!s.classList.contains('on'))return;s.classList.remove('on');$('#scrim').classList.remove('on');const f=shOnClose;shOnClose=null;f&&f();
  if(fromPop!==true){sheetPopIgnore++;try{history.back()}catch(e){sheetPopIgnore--}}}

/* the app's theme: v3 passes its colour and font variables, so the Lab follows light/dark, the palette and the font */
function applyTheme(th){if(!host||!th||!th.vars)return;for(const k in th.vars)if(/^--[a-zA-Z0-9]+$/.test(k))host.style.setProperty(k,String(th.vars[k]));host.style.colorScheme=th.mode==='dark'?'dark':'light'}
function theme(th){OPT.theme=th;applyTheme(th)}
window.__lab3d={open,close,theme,v:2};
})();
