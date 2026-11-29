/* lab3d-models.js: the 3D models and the class / chapter / topic list of the 3D Lab (lab3d.js).
   Every model is built from a few simple shapes (balls, sticks, tubes, flat faces, ellipsoids, dots) in plain JS,
   so no 3D library is needed and nothing is downloaded from outside. A model's build(t, P) returns
   {p: shapes, l: labels}; t is the time in seconds (for moving models), P holds the topic's settings and sliders. */
(function(){
'use strict';
const PI=Math.PI,TAU=2*PI,sin=Math.sin,cos=Math.cos,sqrt=Math.sqrt;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=a=>Math.hypot(a[0],a[1],a[2]),nrm=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l,a[2]/l]},lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
const rad=d=>d*PI/180;
function rng(seed){let s=seed|0;return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function basis(d){const u=nrm(d),t=Math.abs(u[1])<.9?[0,1,0]:[1,0,0],v=nrm(cross(u,t));return [u,v,cross(u,v)]}
const rotY=(p,a)=>[p[0]*cos(a)+p[2]*sin(a),p[1],-p[0]*sin(a)+p[2]*cos(a)];
const rotX=(p,a)=>[p[0],p[1]*cos(a)-p[2]*sin(a),p[1]*sin(a)+p[2]*cos(a)];
const rotZ=(p,a)=>[p[0]*cos(a)-p[1]*sin(a),p[0]*sin(a)+p[1]*cos(a),p[2]];

/* ---------- shapes ---------- */
const S=(p,r,c,o)=>Object.assign({k:'s',p,r,c},o);            // ball
const L=(a,b,c,w,o)=>Object.assign({k:'l',p1:a,p2:b,c,w:w||.02},o); // stick / line
const T=(pts,c,w,o)=>Object.assign({k:'t',pts,c,w:w||.03},o); // tube along points
const F=(pts,c,o)=>Object.assign({k:'f',pts,c},o);           // flat face
const E=(p,ax,c,o)=>Object.assign({k:'e',p,ax,c},o);          // ellipsoid (three half-axis vectors)
const D=(pts,c,o)=>Object.assign({k:'d',pts,c},o);           // dot cloud
const lb=(p,t,d)=>({p,t,d});
const Ex=(p,rx,ry,rz,c,o)=>E(p,[[rx,0,0],[0,ry,0],[0,0,rz]],c,o);
function Eo(p,dir,a,b,c,o,b2){const [u,v,w]=basis(dir);return E(p,[mul(u,a),mul(v,b),mul(w,b2==null?b:b2)],c,o)}
function circ(c,u,v,r,n,a0,a1){a0=a0||0;a1=a1==null?TAU:a1;const o=[];for(let i=0;i<=n;i++){const a=a0+(a1-a0)*i/n;o.push(add(c,add(mul(u,r*cos(a)),mul(v,r*sin(a)))))}return o}
function arrow(P,a,b,c,w,o){const d=sub(b,a),l=len(d);if(l<1e-4)return;const B=basis(d),u=B[0],h=Math.min(.2,l*.4),hr=(w||.025)*1.6+.04,bs=sub(b,mul(u,h));
  P.push(L(a,bs,c,w||.025,o));const ring=circ(bs,B[1],B[2],hr,8);for(let i=0;i<8;i++)P.push(F([ring[i],ring[i+1],b],c,Object.assign({sh:1},o)))}
function box(P,c,s,col,o,edge){const [x,y,z]=c,[a,b,d]=s.map(v=>v/2);const V=[[x-a,y-b,z-d],[x+a,y-b,z-d],[x+a,y+b,z-d],[x-a,y+b,z-d],[x-a,y-b,z+d],[x+a,y-b,z+d],[x+a,y+b,z+d],[x-a,y+b,z+d]];
  [[0,1,2,3],[4,5,6,7],[0,1,5,4],[3,2,6,7],[0,3,7,4],[1,2,6,5]].forEach(f=>P.push(F(f.map(i=>V[i]),col,Object.assign({sh:1},o))));
  if(edge)[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(([i,j])=>P.push(L(V[i],V[j],edge,.012)));return V}
/* a solid of revolution around the y axis: prof = [[radius, y], …] */
function rev(P,prof,n,col,o){for(let j=0;j<prof.length-1;j++)for(let i=0;i<n;i++){const a0=TAU*i/n,a1=TAU*(i+1)/n,[r0,y0]=prof[j],[r1,y1]=prof[j+1];
  P.push(F([[r0*cos(a0),y0,r0*sin(a0)],[r0*cos(a1),y0,r0*sin(a1)],[r1*cos(a1),y1,r1*sin(a1)],[r1*cos(a0),y1,r1*sin(a0)]],col,Object.assign({sh:1},o)))}}
function arc3(c,u,w,r,n){const o=[];const d=dot(nrm(u),nrm(w));let p=null;if(d<-.99)p=basis(u)[1];
  for(let i=0;i<=n;i++){const t=i/n;let v;if(p){const a=PI*t;v=add(mul(nrm(u),cos(a)),mul(p,sin(a)))}else v=nrm(lerp(nrm(u),nrm(w),t));o.push(add(c,mul(v,r)))}return o}
function smooth(pts,k){let a=pts;for(let s=0;s<(k||2);s++){const b=[a[0]];for(let i=0;i<a.length-1;i++){b.push(lerp(a[i],a[i+1],.25),lerp(a[i],a[i+1],.75))}b.push(a[a.length-1]);a=b}return a}

/* ---------- molecules ---------- */
const EL={H:['#eef2f8',.15],C:['#6b7385',.23],N:['#4f8cff',.22],O:['#ff5470',.22],F:['#9be15d',.2],Cl:['#3ddc84',.26],Br:['#c2703d',.28],
  S:['#ffd84d',.27],P:['#ff9f43',.27],B:['#ffb3c1',.23],Be:['#c6f36b',.23],Xe:['#4dd9f0',.31],Na:['#b48cff',.2],Cs:['#9b7bff',.34],
  Co:['#ff6fb5',.3],Ni:['#2fd4a3',.3],Si:['#e8c26a',.25]};
function mol(P,atoms,bonds,o){o=o||{};atoms.forEach(([e,p])=>{const x=EL[e]||['#94a3b8',.25];P.push(S(p,x[1]*(o.rs||1),x[0]))});
  (bonds||[]).forEach(([i,j,n])=>{const a=atoms[i][1],b=atoms[j][1],ca=(EL[atoms[i][0]]||['#94a3b8'])[0],cb=(EL[atoms[j][0]]||['#94a3b8'])[0],m=lerp(a,b,.5),d=sub(b,a);n=n||1;
    let off=[0,0,0];if(n>1){let pp=cross(d,o.ref||[0,1,0]);if(len(pp)<1e-3)pp=cross(d,[0,0,1]);off=mul(nrm(pp),.085)}
    const w=n===1?.075:.05;for(let k=0;k<n;k++){const oo=mul(off,n===1?0:(k-(n-1)/2)*2);P.push(L(add(a,oo),add(m,oo),ca,w,{st:1}),L(add(m,oo),add(b,oo),cb,w,{st:1}))}})}
const TET=[[0,1,0],[.943,-.333,0],[-.471,-.333,.816],[-.471,-.333,-.816]];
const DIR={lin:[[1,0,0],[-1,0,0]],tri:[[1,0,0],[-.5,0,.866],[-.5,0,-.866]],tet:TET,
  tbp:[[0,1,0],[0,-1,0],[1,0,0],[-.5,0,.866],[-.5,0,-.866]],oct:[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,1,0],[0,-1,0]]};
function lonePair(P,d){const u=nrm(d),v=basis(u)[1];P.push(Eo(mul(u,.52),u,.38,.21,'#c08bff',{a:.3}));P.push(S(add(mul(u,.6),mul(v,.07)),.045,'#f3d6ff',{glow:1}),S(add(mul(u,.6),mul(v,-.07)),.045,'#f3d6ff',{glow:1}))}
function angleArc(P,Lb,a,b,t,d,r){const pts=arc3([0,0,0],a,b,r||.5,18);P.push(T(pts,'#ffe08a',.012,{a:.95}));Lb.push(lb(mul(pts[9],1.25),t,d))}

const M={};

M.vsepr={R:1.6,build(t,P){const p=[],l=[],bl=P.bl||1.1,bd=P.b.map(i=>P.dirs[i]),ld=(P.lp||[]).map(i=>P.dirs[i]);
  const atoms=[[P.c,[0,0,0]]],bonds=[];bd.forEach((d,i)=>{atoms.push([Array.isArray(P.l)?P.l[i]:P.l,mul(nrm(d),bl)]);bonds.push([0,i+1,(P.ord||[])[i]||1])});
  mol(p,atoms,bonds,{ref:P.ref});ld.forEach(d=>lonePair(p,d));
  l.push(lb([0,0,0],'Central atom: '+P.c,P.cd||'The atom in the middle. Its bond pairs and lone pairs spread out as far apart as possible (VSEPR theory).'));
  l.push(lb(atoms[1][1],(Array.isArray(P.l)?P.l[0]:P.l)+' atom','Joined to the central atom by a '+(((P.ord||[])[0]||1)===2?'double':'single')+' covalent bond.'));
  if(ld.length)l.push(lb(mul(nrm(ld[0]),.95),'Lone pair'+(ld.length>1?'s ('+ld.length+')':''),'Electron pairs not used in bonding. Repulsion order: lone pair–lone pair > lone pair–bond pair > bond pair–bond pair, so lone pairs squeeze the bond angles.'));
  if(P.ang)angleArc(p,l,bd[P.ang[0]],bd[P.ang[1]],P.ang[2],P.ang[3]||'Bond angle between these two bonds.');
  l.push(lb([0,-1.45,0],'Shape: '+P.shape,P.sd||''));return {p,l}}};

M.hybrid={R:1.5,build(t,P){const p=[],l=[],cols=['#7aa2ff','#ff7ab6','#59e0b5','#ffc760'],k=P.k,d=k==='sp3'?TET:k==='sp2'?DIR.tri:DIR.lin;
  p.push(S([0,0,0],.12,'#d9dce6'));
  d.forEach((x,i)=>{const u=nrm(x);p.push(Eo(mul(u,.62),u,.6,.3,cols[i],{a:.62}));p.push(Eo(mul(u,-.13),u,.15,.13,cols[i],{a:.5}))});
  if(k!=='sp3'){const pp=k==='sp2'?[[0,1,0]]:[[0,1,0],[0,0,1]];pp.forEach((x,i)=>{p.push(Eo(mul(x,.55),x,.5,.2,'#b8bfd1',{a:.22}),Eo(mul(x,-.55),x,.5,.2,'#b8bfd1',{a:.22}))});
    l.push(lb([0,1.1,0],k==='sp2'?'Unhybridised p orbital':'Two unhybridised p orbitals','These p orbitals are left out of hybridisation. They overlap sideways with p orbitals of the next atom to form π bonds.'))}
  l.push(lb(mul(nrm(d[0]),1.25),k+' hybrid orbital',`${k==='sp3'?'One s + three p':k==='sp2'?'One s + two p':'One s + one p'} orbitals mix to give ${d.length} equal hybrid orbitals, each with ${k==='sp3'?'25% s and 75% p':k==='sp2'?'33% s and 67% p':'50% s and 50% p'} character.`));
  l.push(lb([0,0,0],'Nucleus',P.ex||''));
  if(d.length>1)angleArc(p,l,d[0],d[1],k==='sp3'?'109.5°':k==='sp2'?'120°':'180°','Angle between two hybrid orbitals.',.45);
  return {p,l}}};

/* atomic orbitals as a cloud of dots: more dots where the electron is more likely to be; colour = sign (phase) of ψ */
const ORB={s1:(x,y,z,r)=>Math.exp(-r*3.2),s2:(x,y,z,r)=>(1-r*1.6)*Math.exp(-r*1.6),
  px:(x,y,z,r)=>x*Math.exp(-r*2.4),py:(x,y,z,r)=>y*Math.exp(-r*2.4),pz:(x,y,z,r)=>z*Math.exp(-r*2.4),
  dxy:(x,y,z,r)=>x*y*Math.exp(-r*2.4),dyz:(x,y,z,r)=>y*z*Math.exp(-r*2.4),dxz:(x,y,z,r)=>x*z*Math.exp(-r*2.4),
  dx2y2:(x,y,z,r)=>(x*x-y*y)*Math.exp(-r*2.4),dz2:(x,y,z,r)=>(3*z*z-r*r)*Math.exp(-r*2.4)};
const ORBN={s1:'1s',s2:'2s',px:'2pₓ',py:'2p_y',pz:'2p_z',dxy:'3d_xy',dyz:'3d_yz',dxz:'3d_xz',dx2y2:'3d_x²−y²',dz2:'3d_z²'};
/* chemistry axes: x right, y away from you, z up  →  world [x, z, −y] */
const cw=(x,y,z)=>[x,z,-y];
function orbCloud(key,n,seed){const f=ORB[key],R=rng(seed||7),A=[],B=[];let mx=0;
  for(let i=0;i<5000;i++){const x=(R()*2-1)*1.4,y=(R()*2-1)*1.4,z=(R()*2-1)*1.4,r=Math.hypot(x,y,z),v=f(x,y,z,r);mx=Math.max(mx,v*v)}
  for(let i=0;i<90000&&A.length+B.length<n;i++){const x=(R()*2-1)*1.4,y=(R()*2-1)*1.4,z=(R()*2-1)*1.4,r=Math.hypot(x,y,z),v=f(x,y,z,r);if(R()*mx<v*v)(v>=0?A:B).push(cw(x,y,z))}
  return [A,B]}
function axes(P,Lb,s,chem){const c=['#ff6b6b','#5ee08a','#6ba8ff'];[[1,0,0],[0,1,0],[0,0,1]].forEach((d,i)=>{const w=chem?cw(...d):d;P.push(L(mul(w,-s),mul(w,s),c[i],.01,{a:.7}));Lb.push(Object.assign(lb(mul(w,s+.12),'xyz'[i],''),{plain:1}))})}
const ORBC={};
M.orbital={R:1.5,ctl:P=>P.set?[{k:'o',t:'Orbital',opts:P.set.map(k=>ORBN[k]),v:0}]:[],build(t,P){const key=P.set?P.set[P.o|0]:P.o,p=[],l=[];
  const cl=ORBC[key]||(ORBC[key]=orbCloud(key,2600,11));p.push(D(cl[0],'#6aa8ff',{sz:2}),D(cl[1],'#ff6fae',{sz:2}));axes(p,l,1.45,1);p.push(S([0,0,0],.05,'#fff',{glow:1}));
  const sh=key[0]==='s'?'Spherical: same in every direction.':key[0]==='p'?'Dumb-bell: two lobes on one axis with a nodal plane between them.':key==='dz2'?'Two lobes on the z axis with a doughnut ring around the middle.':'Four lobes (clover leaf).';
  l.push(lb([0,1.25,0],ORBN[key]+' orbital',sh+' The dots show where the electron is most likely to be found. Blue and pink are the two signs (phases) of the wave function.'));
  if(key!=='s1')l.push(lb(key[0]==='s'?[.42,0,0]:[0,0,0],key[0]==='s'?'Radial node':'Nodal plane',key[0]==='s'?'A spherical shell where the electron is never found. Radial nodes = n − l − 1.':'A plane through the nucleus where the probability is zero. Angular nodes = l.'));
  return {p,l}}};

M.lattice={R:1.5,build(t,P){const p=[],l=[],k=P.k,a=.8,cu=[];for(let i=0;i<8;i++)cu.push([(i&1?a:-a),(i&2?a:-a),(i&4?a:-a)]);
  [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]].forEach(([i,j])=>p.push(L(cu[i],cu[j],'#cdd6ff',.012,{a:.8})));
  const A='#7aa2ff',B='#ffc760',r=P.big?.36:.2;
  if(k==='nacl'||k==='cscl'){if(k==='nacl'){for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let m=-1;m<=1;m++){const cl=(i+j+m+3)%2===0;p.push(S([i*a,j*a,m*a],cl?.27:.17,cl?'#3ddc84':'#b48cff'))}
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){p.push(L([-a,i*a,j*a],[a,i*a,j*a],'#8890b0',.006,{a:.5}),L([i*a,-a,j*a],[i*a,a,j*a],'#8890b0',.006,{a:.5}),L([i*a,j*a,-a],[i*a,j*a,a],'#8890b0',.006,{a:.5}))}
      l.push(lb([a,a,a],'Cl⁻ ion (green)','Cl⁻ ions form a face-centred cubic (fcc) lattice: 4 per unit cell.'),lb([0,0,0],'Na⁺ ion (purple)','Na⁺ ions fill all the octahedral holes: 4 per unit cell. Each ion has 6 neighbours of the other kind (6:6 coordination).'))}
    else{cu.forEach(c=>p.push(S(c,.26,'#3ddc84')));p.push(S([0,0,0],.33,'#9b7bff'));l.push(lb(cu[7],'Cl⁻ at corners','8 corners × 1/8 = 1 Cl⁻ per unit cell.'),lb([0,0,0],'Cs⁺ at body centre','1 Cs⁺ per cell. Each ion touches 8 of the other kind (8:8 coordination).'))}
    return {p,l}}
  cu.forEach(c=>p.push(S(c,r,A)));l.push(lb(cu[7],'Corner atom','Shared by 8 unit cells, so each corner gives 1/8 of an atom.'));
  if(k==='bcc'){p.push(S([0,0,0],r,B));l.push(lb([0,0,0],'Body-centre atom','Belongs wholly to this cell. Atoms per cell = 8 × 1/8 + 1 = 2. Packing efficiency 68%.'));p.push(L(cu[0],cu[7],'#ffc760',.008,{dash:1,a:.7}))}
  if(k==='fcc'){[[a,0,0],[-a,0,0],[0,a,0],[0,-a,0],[0,0,a],[0,0,-a]].forEach(c=>p.push(S(c,r,B)));l.push(lb([0,0,a],'Face-centre atom','Shared by 2 cells: 6 faces × 1/2 = 3. Atoms per cell = 1 + 3 = 4. Packing efficiency 74% (also called ccp).'))}
  if(k==='sc')l.push(lb([0,-1.2,0],'Simple cubic','Atoms per cell = 8 × 1/8 = 1. Coordination number 6, packing efficiency 52.4%.'));
  return {p,l}}};

M.diamond={R:1.5,build(){const p=[],l=[],a=1.6,h=a/2,pos=[];const f=[[0,0,0],[.5,.5,0],[.5,0,.5],[0,.5,.5]];
  for(const b of f)for(let i=0;i<=1;i++)for(let j=0;j<=1;j++)for(let k=0;k<=1;k++){const q=[b[0]+i,b[1]+j,b[2]+k];if(q.every(v=>v<=1.001))pos.push(q)}
  f.forEach(b=>pos.push([b[0]+.25,b[1]+.25,b[2]+.25]));const U=[];pos.forEach(q=>{const w=q.map(v=>v*a-h);if(!U.some(u=>len(sub(u,w))<1e-3))U.push(w)});
  const bd=a*sqrt(3)/4;for(let i=0;i<U.length;i++)for(let j=i+1;j<U.length;j++)if(Math.abs(len(sub(U[i],U[j]))-bd)<.02)p.push(L(U[i],U[j],'#b9c2d9',.05,{st:1}));
  U.forEach(u=>p.push(S(u,.13,'#8f9bb8')));l.push(lb(U[U.length-1],'sp³ carbon','Each C atom is bonded to 4 others in a tetrahedron. This rigid 3D network makes diamond the hardest natural substance and a bad conductor.'));return {p,l}}};
M.graphite={R:1.6,build(){const p=[],l=[],b=.42,lay=[-.6,0,.6];lay.forEach((y,li)=>{const sh=li%2?b:0,pts=[];for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    const x0=i*b*1.5,z0=j*b*sqrt(3)+(i&1?b*sqrt(3)/2:0);const cx=x0+sh,cz=z0;
    for(let k=0;k<6;k++){const a=k*PI/3;const q=[cx+b*cos(a),y,cz+b*sin(a)];if(Math.hypot(q[0],q[2])<1.35&&!pts.some(u=>len(sub(u,q))<.01))pts.push(q)}}
    for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++)if(Math.abs(len(sub(pts[i],pts[j]))-b)<.02)p.push(L(pts[i],pts[j],'#9aa6c4',.03,{st:1}));
    pts.forEach(q=>p.push(S(q,.07,'#7f8aa6')));if(li<2)p.push(L([0,y,0],[0,y+.6,0],'#ffc760',.008,{dash:1,a:.8}))});
  l.push(lb([1.1,.6,0],'Hexagonal layer','Each C is sp² and bonded to 3 others. The fourth electron is free to move, so graphite conducts electricity.'),lb([0,.3,0],'Weak forces between layers','Layers are 340 pm apart, held by weak van der Waals forces, so they slide over each other: graphite is soft and a good lubricant.'));return {p,l}}};

M.benzene={R:1.6,build(){const p=[],l=[],C=[],H=[];for(let i=0;i<6;i++){const a=i*PI/3;C.push(['C',[.72*cos(a),0,.72*sin(a)]]);H.push(['H',[1.28*cos(a),0,1.28*sin(a)]])}
  const at=C.concat(H),bd=[];for(let i=0;i<6;i++){bd.push([i,(i+1)%6,i%2?1:2]);bd.push([i,i+6,1])}mol(p,at,bd);
  [.28,-.28].forEach(y=>p.push(T(circ([0,y,0],[1,0,0],[0,0,1],.72,36),'#b48cff',.16,{a:.22})));
  l.push(lb([0,.3,.72],'Delocalised π electron cloud','The six p electrons spread evenly above and below the ring, so all C–C bonds are equal (139 pm), between a single and a double bond.'),lb(C[0][1],'sp² carbon','Each C is sp² hybridised; bond angle 120°, the ring is flat (planar).'),lb(H[2][1],'Hydrogen',''));return {p,l}}};

M.ethane={R:1.5,ctl:[{k:'dh',t:'Rotate the C–C bond',min:0,max:120,step:1,v:60,u:'°'}],build(t,P){const p=[],l=[],dh=rad(P.dh==null?60:P.dh),c1=[-.4,0,0],c2=[.4,0,0],at=[['C',c1],['C',c2]],bd=[[0,1,1]];
  for(let i=0;i<3;i++){const f=rad(90+120*i);at.push(['H',add(c1,mul([-.34,.94*cos(f),.94*sin(f)],.9))]);bd.push([0,at.length-1,1]);
    const g=f+dh;at.push(['H',add(c2,mul([.34,.94*cos(g),.94*sin(g)],.9))]);bd.push([1,at.length-1,1])}mol(p,at,bd);
  const d=Math.round(P.dh==null?60:P.dh),st=Math.abs(d-60)<8,ec=d<8||d>112;
  l.push(lb([0,1.15,0],st?'Staggered (most stable)':ec?'Eclipsed (least stable)':'Skew form',st?'H atoms are 60° apart, as far as possible. Least torsional strain, lowest energy.':ec?'H atoms sit right behind each other. Most repulsion; about 12.5 kJ/mol higher in energy than staggered.':'Any shape between eclipsed and staggered. Rotation about the C–C σ bond is almost free.'),lb(c2,'C–C σ bond','Free rotation about this single bond gives the different conformations.'));return {p,l}}};

M.chair={R:1.5,build(){const p=[],l=[],at=[],bd=[];for(let i=0;i<6;i++){const a=i*PI/3,y=i%2?-.25:.25;at.push(['C',[.78*cos(a),y,.78*sin(a)]])}
  for(let i=0;i<6;i++){bd.push([i,(i+1)%6,1]);const c=at[i][1],up=i%2?-1:1;at.push(['H',add(c,[0,up*.62,0])]);bd.push([i,at.length-1,1]);
    const out=nrm([c[0],-up*.33,c[2]]);at.push(['H',add(c,mul(out,.6))]);bd.push([i,at.length-1,1])}mol(p,at,bd,{rs:.9});
  l.push(lb(at[6][1],'Axial H','Points straight up or down, parallel to the ring axis.'),lb(at[7][1],'Equatorial H','Points outward around the ring. Big groups prefer equatorial positions (less crowding).'),lb([0,-.6,0],'Chair form','The most stable shape of cyclohexane: all angles are about 109.5° and all bonds are staggered.'));return {p,l}}};

M.ethene={R:1.5,build(t,P){const p=[],l=[],tri=P.tri,c1=[-.38,0,0],c2=[.38,0,0];if(!tri){const at=[['C',c1],['C',c2],['H',[-.95,.55,0]],['H',[-.95,-.55,0]],['H',[.95,.55,0]],['H',[.95,-.55,0]]];
    mol(p,at,[[0,1,2],[0,2,1],[0,3,1],[1,4,1],[1,5,1]],{ref:[0,1,0]});[c1,c2].forEach(c=>{p.push(Eo(add(c,[0,0,.42]),[0,0,1],.38,.17,'#b48cff',{a:.3}),Eo(add(c,[0,0,-.42]),[0,0,1],.38,.17,'#b48cff',{a:.3}))});
    l.push(lb([0,0,.75],'π bond','Sideways overlap of the unhybridised p orbitals, above and below the plane of the molecule. Weaker than σ.'),lb([0,0,0],'σ bond (C–C)','Head-on overlap of sp² orbitals. C=C = one σ + one π, 134 pm.'),lb([-.95,.55,0],'H–C–H angle ≈ 117°','All six atoms lie in one flat plane (sp² carbons).'))}
  else{const at=[['C',c1],['C',c2],['H',[-1.05,0,0]],['H',[1.05,0,0]]];mol(p,at,[[0,1,3],[0,2,1],[1,3,1]],{ref:[0,1,0]});
    p.push(Eo([0,0,0],[1,0,0],.55,.42,'#b48cff',{a:.16},.42));
    l.push(lb([0,.45,0],'Two π bonds','Two sets of p orbitals overlap at right angles, making a cylinder of π electrons around the C–C axis.'),lb(c2,'sp carbon','Linear molecule, H–C≡C angle 180°. C≡C = one σ + two π, 120 pm.'))}
  return {p,l}}};

M.molecule={R:1.4,build(t,P){const p=[],l=[];mol(p,P.at,P.bd,{ref:P.ref});(P.lp||[]).forEach(d=>lonePair(p,d));(P.lb||[]).forEach(x=>l.push(lb(x[0],x[1],x[2])));return {p,l}}};

function complex(P,Lb,metal,lig,dirs,o){const at=[[metal,[0,0,0]]],bd=[];o=o||{};
  dirs.forEach((d,i)=>{const L0=lig[i],u=nrm(d),c=mul(u,1);if(L0==='NH3'){at.push(['N',c]);bd.push([0,at.length-1,1]);const n=at.length-1,B=basis(u);
      for(let k=0;k<3;k++){const a=k*TAU/3;at.push(['H',add(c,add(mul(u,.3),add(mul(B[1],.28*cos(a)),mul(B[2],.28*sin(a)))))]);bd.push([n,at.length-1,1])}}
    else if(L0==='Cl'){at.push(['Cl',mul(u,1.1)]);bd.push([0,at.length-1,1])}
    else if(L0==='CO'||L0==='CN'){at.push(['C',mul(u,.85)]);bd.push([0,at.length-1,1]);at.push([L0==='CO'?'O':'N',mul(u,1.35)]);bd.push([at.length-2,at.length-1,3])}});
  mol(P,at,bd,{rs:.85});return at}
M.complex={R:1.6,build(t,P){const p=[],l=[];complex(p,l,P.m,P.lig,P.dirs.map(i=>DIR[P.g][i]));(P.lb||[]).forEach(x=>l.push(lb(x[0],x[1],x[2])));return {p,l}}};

M.glucose={R:1.6,build(){const p=[],l=[],ring=[],at=[],bd=[];const names=['O','C','C','C','C','C'];
  for(let i=0;i<6;i++){const a=i*PI/3,y=i%2?-.22:.22;at.push([names[i],[.78*cos(a),y,.78*sin(a)]])}
  for(let i=0;i<6;i++)bd.push([i,(i+1)%6,1]);
  for(let i=1;i<6;i++){const c=at[i][1],up=i%2?-1:1;at.push(['H',add(c,[0,up*.5,0])]);bd.push([i,at.length-1,1]);const out=nrm([c[0],-up*.33,c[2]]);
    if(i===5){at.push(['C',add(c,mul(out,.62))]);bd.push([i,at.length-1,1]);const c6=at.length-1;at.push(['O',add(at[c6][1],[0,.5,0])]);bd.push([c6,at.length-1,1])}
    else{at.push(['O',add(c,mul(out,.58))]);bd.push([i,at.length-1,1])}}
  mol(p,at,bd,{rs:.85});
  l.push(lb(at[0][1],'Ring oxygen','A six-membered ring with five C and one O: a pyranose ring.'),lb(at[1][1],'C1 (anomeric carbon)','In β-D-glucose the –OH on C1 is on the same side as CH₂OH. In α-D-glucose it points the other way.'),lb(at[at.length-1][1],'CH₂OH group (C6)',''),lb([0,-.9,0],'β-D-glucopyranose','Chair form. All big groups (–OH and –CH₂OH) sit in equatorial positions, which makes β-glucose very stable. Formula C₆H₁₂O₆.'));return {p,l}}};

M.amino={R:1.5,build(){const p=[],l=[],ca=[0,0,0],d=TET.map(x=>mul(nrm(x),.85));const at=[['C',ca],['N',d[1]],['C',d[2]],['H',d[3]],['C',d[0]]],bd=[[0,1,1],[0,2,1],[0,3,1],[0,4,1]];
  const n=d[1],B=basis(n);at.push(['H',add(n,mul(nrm(add(n,B[1])),.5))],['H',add(n,mul(nrm(sub(n,B[1])),.5))]);bd.push([1,5,1],[1,6,1]);
  const c=d[2];at.push(['O',add(c,mul(nrm(add(c,[0,.9,0])),.55))],['O',add(c,mul(nrm(add(c,[0,-.9,-.4])),.55))]);bd.push([2,7,2],[2,8,1]);at.push(['H',add(at[8][1],[0,-.35,-.2])]);bd.push([8,9,1]);
  const r=d[0];[[.4,.3,0],[-.3,.35,.25],[-.1,.35,-.4]].forEach(o=>{at.push(['H',add(r,mul(nrm(o),.45))]);bd.push([4,at.length-1,1])});mol(p,at,bd,{rs:.9,ref:[1,0,0]});
  l.push(lb(ca,'α-carbon','The central carbon. It carries an amino group, a carboxyl group, an H and an R group. With four different groups it is chiral (except glycine).'),lb(n,'Amino group (–NH₂)','Basic group. In water it takes H⁺ and becomes –NH₃⁺ (zwitterion).'),lb(c,'Carboxyl group (–COOH)','Acidic group. Gives H⁺ to become –COO⁻.'),lb(r,'R group (here –CH₃: alanine)','The side chain. It is different in each of the 20 amino acids and decides their properties.'));return {p,l}}};

/* ---------- DNA, plasmid, chromosome ---------- */
M.dna={R:1.6,cam:{pitch:.15},build(t){const p=[],l=[],n=20,rise=.14,R=.55,h0=-n*rise/2,BC={A:'#5ee08a',T:'#ff6b6b',G:'#ffd84d',C:'#6ba8ff'},PR={A:'T',T:'A',G:'C',C:'G'},seq='ATGCGTACCGATTGCAGTCA';
  const back=(s,i)=>{const a=i*TAU/10+s*rad(150);return [R*cos(a),h0+i*rise,R*sin(a)]};
  [0,1].forEach(s=>{const pts=[];for(let i=0;i<=(n-1)*4;i++)pts.push(back(s,i/4));p.push(T(pts,s?'#c08bff':'#4dd9f0',.07,{st:1}))});
  for(let i=0;i<n;i++){const a=back(0,i),b=back(1,i),m=lerp(a,b,.5),x=seq[i];p.push(L(a,m,BC[x],.05,{st:1}),L(m,b,BC[PR[x]],.05,{st:1}),S(a,.07,'#e6f9ff'),S(b,.07,'#f1e6ff'))}
  l.push(lb(back(0,3),'Sugar–phosphate backbone','Deoxyribose sugar and phosphate groups joined by phosphodiester bonds. The two strands run in opposite directions (antiparallel: 5′→3′ and 3′→5′).'),
    lb(lerp(back(0,8),back(1,8),.5),'Base pair','Purine pairs with pyrimidine: A=T (2 hydrogen bonds), G≡C (3 hydrogen bonds). This is Chargaff’s rule: A = T and G = C.'),
    lb([0,h0+n*rise+.15,0],'One turn = 3.4 nm','Right-handed double helix (Watson and Crick, 1953). 10 base pairs per turn, 0.34 nm between pairs, width 2 nm.'),
    lb(back(1,14),'Major and minor grooves','The two strands are not opposite each other, so the helix has a wide and a narrow groove where proteins can read the bases.'));return {p,l}}};

M.plasmid={R:1.5,cam:{pitch:.6},build(){const p=[],l=[],seg=[[0,.9,'#4dd9f0'],[.9,2.3,'#ff6fb5'],[2.3,3.3,'#b8bfd1'],[3.3,4.6,'#ffc760'],[4.6,TAU,'#b8bfd1']];
  seg.forEach(([a,b,c])=>p.push(T(circ([0,0,0],[1,0,0],[0,0,1],1,Math.max(4,Math.round((b-a)*10)),a,b),c,.13,{st:1})));
  const at=a=>[cos(a),0,sin(a)];p.push(S(at(2.8),.09,'#fff',{glow:1}));
  l.push(lb(at(.45),'ori (origin of replication)','Where copying of the plasmid starts. It also controls how many copies are made.'),lb(at(1.6),'ampR (selectable marker)','Gene for resistance to ampicillin. Only bacteria that took up the plasmid survive on ampicillin plates.'),lb(at(2.8),'Restriction site (e.g. EcoRI)','A restriction enzyme cuts here, leaving sticky ends. Foreign DNA cut with the same enzyme is joined in by DNA ligase.'),lb(at(3.95),'tetR (second marker)','If foreign DNA is inserted into this gene, it stops working: insertional inactivation helps pick recombinants.'),lb([0,0,0],'pBR322 cloning vector','A circular, double-stranded DNA of E. coli, separate from the chromosome.'));return {p,l}}};

function chromo(P,c,s,ang,col,sep){const R=rotZ;const arm=(dx,top)=>{const pts=[];for(let i=0;i<=8;i++){const u=i/8,y=(top?1:-1)*u*.55*s;pts.push(add(c,R([dx*(1+u*1.1)*s+(sep||0)*(dx>0?1:-1),y,0],ang)))}return pts};
  [-.06,.06].forEach(dx=>{P.push(T(arm(dx,1),col,.13*s,{st:1}),T(arm(dx,0),col,.13*s,{st:1}))});P.push(S(c,.07*s,'#ff6fb5'))}
M.chromosome={R:1.5,build(){const p=[],l=[],arm=(dx,top)=>{const pts=[];for(let i=0;i<=10;i++){const u=i/10;pts.push([dx*(1+u*.9),(top?1:-1)*(.05+u*(top?.55:1.05)),0])}return pts};
  [[-.13,'#c08bff'],[.13,'#9b6bff']].forEach(([dx,c])=>{p.push(T(arm(dx,1),c,.24,{st:1}),T(arm(dx,0),c,.24,{st:1}))});p.push(Ex([0,0,0],.22,.08,.16,'#ff6fb5'));
  l.push(lb([-.3,-1.1,0],'Sister chromatid','The two identical copies made in S phase, joined at the centromere. They separate in anaphase.'),lb([0,0,0],'Centromere','The narrow joint of the two chromatids. Kinetochores form here and spindle fibres attach to them.'),lb([.25,.62,0],'Short arm (p)',''),lb([.28,-1.12,0],'Telomere (end)','Protects the end of the chromosome.'),lb([-.4,.5,0],'Metacentric / submetacentric','Named by where the centromere is: metacentric (middle), sub-metacentric, acrocentric, telocentric (at the end).'));return {p,l}}};

M.mitosis={R:1.6,ctl:[{k:'st',t:'Stage',opts:['Prophase','Metaphase','Anaphase','Telophase'],v:1}],build(t,P){const p=[],l=[],st=P.st|0,cols=['#c08bff','#ff9f43','#4dd9f0','#5ee08a'];
  const pole=x=>[x,0,0];
  if(st<3)p.push(S([0,0,0],1.45,'#ffd6f0',{a:.08}));else{p.push(Ex([-.72,0,0],.8,1,1,'#ffd6f0',{a:.08}),Ex([.72,0,0],.8,1,1,'#ffd6f0',{a:.08}))}
  if(st===0){p.push(S([0,0,0],.72,'#b48cff',{a:.14}));[[-.3,.3,.1],[.25,.2,-.2],[-.1,-.3,.25],[.3,-.25,.05]].forEach((c,i)=>chromo(p,c,.55,i*.9,cols[i]));
    [[-.95,.55,0],[.95,-.55,0]].forEach(c=>p.push(L(add(c,[-.06,0,0]),add(c,[.06,0,0]),'#c6f36b',.06,{st:1})));
    l.push(lb([0,.72,0],'Nuclear envelope (breaking up)','Disappears by the end of prophase, along with the nucleolus.'),lb([-.3,.3,.1],'Condensed chromosomes','Chromatin coils up; each chromosome now shows two chromatids.'),lb([-.95,.55,0],'Centrioles moving to poles','Spindle fibres start to form between them.'))}
  else if(st===1){[-1.15,1.15].forEach(x=>p.push(S(pole(x),.07,'#c6f36b',{glow:1})));const ys=[-.6,-.2,.2,.6];
    ys.forEach((y,i)=>{const c=[0,y,(i%2?.15:-.15)];chromo(p,c,.5,PI/2,cols[i]);[-1.15,1.15].forEach(x=>p.push(L(pole(x),c,'#e6f0ff',.006,{a:.6})))});
    p.push(F([[0,-1,-1],[0,1,-1],[0,1,1],[0,-1,1]],'#ffe08a',{a:.07}));
    l.push(lb([0,.9,0],'Metaphase plate','All chromosomes line up at the equator. Best stage to count and study chromosomes.'),lb([-1.15,0,0],'Spindle pole',''),lb([-.55,.3,0],'Spindle fibres','Attach to the kinetochore of each chromatid from both poles.'))}
  else if(st===2){[-1.15,1.15].forEach(x=>p.push(S(pole(x),.07,'#c6f36b',{glow:1})));[-.6,-.2,.2,.6].forEach((y,i)=>{[-1,1].forEach(s=>{const c=[s*.6,y*.7,0];
      p.push(T([add(c,[s*.05,0,0]),add(c,[-s*.18,.28,0])],cols[i],.07,{st:1}),T([add(c,[s*.05,0,0]),add(c,[-s*.18,-.28,0])],cols[i],.07,{st:1}));p.push(L(pole(s*1.15),c,'#e6f0ff',.006,{a:.6}))})});
    l.push(lb([.6,.5,0],'Chromatids pulled apart','Centromeres split; sister chromatids (now daughter chromosomes) move to opposite poles, centromere first.'),lb([0,0,0],'Spindle fibres shorten',''))}
  else{[-.72,.72].forEach(x=>{p.push(S([x,0,0],.42,'#b48cff',{a:.2}));const r=rng(x>0?3:4),pts=[];let q=[x,0,0];for(let i=0;i<40;i++){q=add(q,[(r()-.5)*.14,(r()-.5)*.14,(r()-.5)*.14]);if(len(sub(q,[x,0,0]))>.32)q=lerp(q,[x,0,0],.4);pts.push(q)}p.push(T(smooth(pts,1),'#ffb3e6',.025))});
    p.push(T(circ([0,0,0],[0,1,0],[0,0,1],.7,30),'#ff6fb5',.03,{a:.7}));
    l.push(lb([.72,.45,0],'New nuclear envelope','Forms around each set of chromosomes; nucleolus reappears and chromatin uncoils.'),lb([0,.7,0],'Cleavage furrow (cytokinesis)','In animal cells the membrane pinches in from outside. Plant cells build a cell plate instead.'))}
  return {p,l}}};

/* ---------- cells ---------- */
function blobPts(c,r,n,seed){const R=rng(seed),o=[];for(let i=0;i<n;i++){const u=R()*2-1,a=R()*TAU,s=sqrt(1-u*u),k=Math.cbrt(R())*r;o.push(add(c,[k*s*cos(a),k*u,k*s*sin(a)]))}return o}
function mito(P,c,dir,s){P.push(Eo(c,dir,.28*s,.13*s,'#ff9f43',{a:.95}));const B=basis(dir);for(let i=-2;i<=2;i++)P.push(L(add(c,add(mul(B[0],i*.08*s),mul(B[1],-.1*s))),add(c,add(mul(B[0],i*.08*s),mul(B[1],.1*s))),'#ffd2a1',.012,{a:.8}))}
function golgi(P,c,s){for(let i=0;i<4;i++){const y=(i-1.5)*.07*s;P.push(E(add(c,[0,y,0]),[[.3*s*(1-i*.08),0,0],[0,.025*s,0],[0,0,.14*s]],'#ffd84d',{a:.95}))}}
function er(P,c,r,seed,col,rib){const R=rng(seed);for(let k=0;k<5;k++){const a0=R()*TAU,y=(R()-.5)*.6,pts=[];for(let i=0;i<=14;i++){const a=a0+i*.12,rr=r+.06*sin(i*1.3);pts.push(add(c,[rr*cos(a),y+.05*sin(i*.9),rr*sin(a)]))}
  P.push(T(pts,col,.05,{a:.85}));if(rib)P.push(D(pts.filter((q,i)=>i%2).map(q=>add(q,[0,.05,0])),'#f1f5ff',{sz:2.5}))}}
M.animalCell={R:1.6,build(){const p=[],l=[];p.push(S([0,0,0],1.5,'#ff9ed8',{a:.1}));p.push(S([.1,.05,0],.48,'#8f6bff',{a:.6}),S([.2,.12,.18],.16,'#4b2aa8'));
  er(p,[.1,.05,0],.66,5,'#6ba8ff',1);er(p,[.1,.05,0],.92,9,'#4dd9f0');golgi(p,[-.85,.45,.35],1);
  [[.9,-.5,.4],[-.6,-.7,-.4],[.7,.6,-.6],[-.3,.2,-1.0]].forEach((c,i)=>mito(p,c,[1,i*.4-.5,.3*i],1));
  [[-.9,-.2,.6],[.4,-.9,-.3],[1.0,.2,.6]].forEach(c=>p.push(S(c,.09,'#ff5470')));p.push(L([-.2,-.9,.7],[-.2,-.72,.7],'#c6f36b',.05,{st:1}),L([-.29,-.81,.7],[-.11,-.81,.7],'#c6f36b',.05,{st:1}));
  p.push(D(blobPts([0,0,0],1.3,120,3).filter(q=>len(sub(q,[.1,.05,0]))>.6),'#e6ecff',{sz:2}));
  l.push(lb([0,1.5,0],'Plasma membrane','Thin, flexible lipid bilayer with proteins. Selectively permeable: lets some substances in and keeps others out.'),lb([.1,.53,0],'Nucleus','Controls the cell. Holds DNA as chromatin, wrapped in a double nuclear envelope with pores.'),lb([.2,.12,.18],'Nucleolus','Makes ribosomal RNA (rRNA).'),
    lb([.75,.3,-.2],'Rough ER','Endoplasmic reticulum studded with ribosomes. Makes and carries proteins.'),lb([-.85,.62,.35],'Golgi apparatus','Stack of flat sacs (cisternae). Packages and sends out proteins; forms lysosomes.'),lb([.9,-.5,.4],'Mitochondrion','Powerhouse of the cell: aerobic respiration makes ATP.'),lb([-.9,-.2,.6],'Lysosome','Bags of digestive enzymes: "suicide bags" of the cell.'),lb([-.2,-.81,.7],'Centrosome (centrioles)','Two centrioles at right angles. Organise the spindle in cell division. Found in animal cells only.'),lb([.4,-.4,1.1],'Ribosomes','Tiny dots, the site of protein synthesis (80S in eukaryotes).'));return {p,l}}};
M.plantCell={R:1.6,build(){const p=[],l=[];box(p,[0,0,0],[2.6,1.8,1.7],'#7ddc5a',{a:.07},'#9be15d');box(p,[0,0,0],[2.45,1.66,1.56],'#ffd6f0',{a:.04});
  p.push(E([.15,-.05,0],[[.85,0,0],[0,.58,0],[0,0,.55]],'#4dd9f0',{a:.22}));p.push(S([-.88,.42,.3],.3,'#8f6bff',{a:.7}),S([-.84,.48,.42],.1,'#4b2aa8'));
  [[1.05,.6,.5],[1.05,-.6,-.5],[-.3,.75,-.6],[.5,-.75,.55],[-1.0,-.55,-.45],[.3,.75,.6],[-.5,-.72,.6]].forEach((c,i)=>{p.push(Eo(c,[1,.2*i,.3],.22,.1,'#2fbf5a',{a:.95}));p.push(D([add(c,[-.06,.03,.05]),add(c,[.06,-.02,.05]),add(c,[0,.02,.09])],'#0f5f2a',{sz:3}))});
  mito(p,[-1.0,-.1,.55],[1,-.5,0],.85);golgi(p,[-.6,-.1,-.6],.8);
  l.push(lb([1.3,.9,.85],'Cell wall','Rigid outer layer made of cellulose. Gives shape and strength. Present in plant cells, absent in animal cells.'),lb([1.2,.83,0],'Plasma membrane','Lies just inside the cell wall.'),lb([.15,.5,0],'Large central vacuole','Filled with cell sap. Keeps the cell turgid (firm). Can take up to 90% of the cell volume.'),
    lb([1.05,.6,.5],'Chloroplast','Green plastid with chlorophyll. Site of photosynthesis.'),lb([-.88,.72,.3],'Nucleus','Pushed to one side by the big vacuole.'),lb([-1.0,-.1,.55],'Mitochondrion',''));return {p,l}}};
M.bacterium={R:1.6,anim:1,build(t){const p=[],l=[];p.push(E([0,0,0],[[1.25,0,0],[0,.52,0],[0,0,.52]],'#ffd27a',{a:.12}),E([0,0,0],[[1.12,0,0],[0,.43,0],[0,0,.43]],'#ff9f43',{a:.16}));
  const R=rng(21),pts=[];let q=[0,0,0];for(let i=0;i<70;i++){q=add(q,[(R()-.5)*.2,(R()-.5)*.16,(R()-.5)*.16]);if(Math.hypot(q[0]/.6,q[1]/.24,q[2]/.24)>1)q=mul(q,.6);pts.push(q)}p.push(T(smooth(pts,1),'#b48cff',.03));
  [[.75,.15,.1],[-.7,-.12,-.1]].forEach(c=>p.push(T(circ(c,[1,0,0],[0,.6,.8],.09,14),'#ff6fb5',.022)));
  p.push(D(blobPts([0,0,0],.38,70,8).map(v=>[v[0]*2.6,v[1],v[2]]),'#f1f5ff',{sz:2}));
  const fl=[];for(let i=0;i<=40;i++){const x=1.2+i*.03;fl.push([x,.12*sin(i*.5-t*7)*(i/40),.12*cos(i*.5-t*7)*(i/40)])}p.push(T(fl,'#ffe08a',.018));
  for(let i=0;i<10;i++){const a=i*TAU/10,x=-.9+i*.2;p.push(L([x,.42*cos(a)*.9,.42*sin(a)*.9],[x,.56*cos(a),.56*sin(a)],'#ffe08a',.008,{a:.8}))}
  l.push(lb([0,.52,0],'Capsule / slime layer','Outer sticky coat. Protects the bacterium and helps it stick to surfaces.'),lb([0,-.43,.2],'Cell wall and membrane','Wall of peptidoglycan; inside it the plasma membrane. Mesosomes are folds of this membrane.'),lb([.1,.05,0],'Nucleoid','Single circular DNA, not covered by a nuclear membrane: so the cell is prokaryotic.'),
    lb([.75,.15,.1],'Plasmid','Small extra ring of DNA. Often carries genes for antibiotic resistance.'),lb([-.4,-.2,.2],'Ribosomes (70S)','Smaller than the 80S ribosomes of eukaryotes.'),lb([1.9,0,0],'Flagellum','Whip-like tail that turns like a propeller to move the cell.'),lb([-.5,.5,0],'Pili / fimbriae','Short hairs to stick to surfaces and other cells.'));return {p,l}}};
M.mito={R:1.6,build(){const p=[],l=[];p.push(E([0,0,0],[[1.4,0,0],[0,.68,0],[0,0,.68]],'#ff9f43',{a:.16}),E([0,0,0],[[1.28,0,0],[0,.58,0],[0,0,.58]],'#ffc760',{a:.14}));
  for(let i=0;i<9;i++){const x=-1+i*.25,up=i%2?1:-1,h=.58*sqrt(Math.max(0,1-(x/1.28)**2));p.push(E([x,up*h*.35,0],[[.035,0,0],[0,h*.62,0],[0,0,h*.85]],'#ffb36b',{a:.85}))}
  p.push(T(circ([.15,-.1,.15],[1,0,0],[0,1,0],.12,16),'#ff6fb5',.02),D(blobPts([0,0,0],.45,60,4).map(v=>[v[0]*2.4,v[1],v[2]]),'#fff3e0',{sz:2}));
  l.push(lb([0,.68,0],'Outer membrane','Smooth and permeable to small molecules.'),lb([-.88,.2,0],'Cristae','Folds of the inner membrane. They give a large surface for the enzymes of the electron transport chain and ATP synthase.'),lb([.4,-.25,.3],'Matrix','Gel inside. Krebs cycle happens here. Has its own circular DNA and 70S ribosomes.'),lb([.15,-.1,.15],'Mitochondrial DNA','Circular DNA: mitochondria can make some of their own proteins (semi-autonomous).'),lb([1.28,0,0],'Inner membrane',''));return {p,l}}};
M.chloro={R:1.6,build(){const p=[],l=[];p.push(E([0,0,0],[[1.4,0,0],[0,.55,0],[0,0,.8]],'#5ee08a',{a:.14}));const G=[[-.85,0,.1],[-.35,-.05,-.35],[.1,.02,.3],[.55,-.05,-.25],[.95,0,.15]];
  G.forEach(c=>{for(let i=0;i<6;i++)p.push(E(add(c,[0,-.2+i*.075,0]),[[.17,0,0],[0,.03,0],[0,0,.17]],'#1fa64a',{a:.95}))});
  for(let i=0;i<G.length-1;i++)p.push(L(G[i],G[i+1],'#8ef0a8',.025,{a:.8}));p.push(D(blobPts([0,0,0],.4,50,6).map(v=>[v[0]*3,v[1],v[2]*1.6]),'#eaffef',{sz:2}),S([.4,.28,.45],.1,'#f5f0dc'));
  l.push(lb([0,.55,0],'Double membrane envelope',''),lb([-.85,.25,.1],'Granum (stack of thylakoids)','Coin-like thylakoids piled up. Light reaction happens here: chlorophyll traps light, water splits, O₂ is released, ATP and NADPH form.'),lb([-.6,0,-.15],'Stroma lamella','Joins one granum to another.'),lb([.3,-.3,.5],'Stroma','Fluid around the grana. Dark reaction (Calvin cycle) fixes CO₂ into sugar here.'),lb([.4,.28,.45],'Starch grain',''));return {p,l}}};

M.neuron={R:1.7,anim:1,build(t){const p=[],l=[],so=[-1.05,0,0],R=rng(33);p.push(S(so,.34,'#b48cff'),S(add(so,[.05,.05,.12]),.12,'#5b3ac6'));
  const tree=(o,d,dep,w)=>{const e=add(o,mul(nrm(d),.35+R()*.15));p.push(T([o,lerp(o,e,.5),e],'#c9b6ff',w,{st:1}));if(dep>0)for(let k=0;k<2;k++)tree(e,add(d,[(R()-.5)*1.2,(R()-.5)*1.2,(R()-.5)*1.2]),dep-1,w*.65)};
  for(let k=0;k<6;k++){const a=k*TAU/6;tree(add(so,mul([cos(a)*-.6-.4,sin(a),cos(a)*.6],.3)),[-.6+cos(a)*.2,sin(a),cos(a)*.8],2,.06)}
  const ax0=[-.72,0,0],ax1=[1.25,0,0];p.push(T([ax0,ax1],'#c9b6ff',.06,{st:1}));const my=[];for(let i=0;i<5;i++){const x=-.55+i*.38;my.push(x);p.push(E([x+.14,0,0],[[.15,0,0],[0,.11,0],[0,0,.11]],'#ffe08a',{a:.95}))}
  for(let k=0;k<4;k++){const d=[.5,(k-1.5)*.45,(k%2-.5)*.4],e=add(ax1,mul(nrm(d),.42));p.push(T([ax1,e],'#c9b6ff',.035,{st:1}),S(e,.07,'#ff9ed8'))}
  const ph=(t*.9)%1,nodes=[-.6].concat(my.map(x=>x+.31)),ix=Math.min(nodes.length-1,Math.floor(ph*nodes.length));p.push(S([nodes[ix],0,0],.07,'#7df9ff',{glow:1}));
  l.push(lb([-1.5,.6,0],'Dendrites','Short branches that receive signals from other neurons and carry them to the cell body.'),lb(so,'Cell body (cyton)','Has the nucleus and Nissl granules (ribosome clusters).'),lb([-.2,.12,0],'Myelin sheath','Fatty insulating layer made by Schwann cells. Speeds up the impulse.'),
    lb([my[1]+.31,-.1,0],'Node of Ranvier','Gap between myelin sections. The impulse jumps from node to node: saltatory conduction, up to 120 m/s.'),lb([.9,0,0],'Axon','Long fibre that carries the impulse away from the cell body.'),lb([1.6,.3,0],'Axon terminals (synaptic knobs)','Release neurotransmitters (e.g. acetylcholine) into the synapse.'),lb([nodes[ix],0,0],'Nerve impulse',''));return {p,l}}};

function icosa(r){const f=(1+sqrt(5))/2,V=[];[[-1,f],[1,f],[-1,-f],[1,-f]].forEach(([a,b])=>{V.push([0,a,b],[a,b,0],[b,0,a])});const s=r/len(V[0]),W=V.map(v=>mul(v,s)),Fc=[],e=len(sub(W[0],W[0]))||0;
  let mn=9;for(let i=1;i<12;i++)mn=Math.min(mn,len(sub(W[0],W[i])));for(let i=0;i<12;i++)for(let j=i+1;j<12;j++)for(let k=j+1;k<12;k++){const d=[len(sub(W[i],W[j])),len(sub(W[j],W[k])),len(sub(W[i],W[k]))];if(d.every(x=>Math.abs(x-mn)<1e-3))Fc.push([W[i],W[j],W[k]])}return Fc}
M.phage={R:1.6,build(){const p=[],l=[],hc=[0,.85,0];icosa(.5).forEach(f=>p.push(F(f.map(v=>add(v,hc)),'#9b7bff',{a:.55,sh:1,st:'#d8ccff'})));
  const pts=[];for(let i=0;i<120;i++){const a=i*.55,r=.32*sin(i/120*PI);pts.push(add(hc,[r*cos(a),-.3+i*.005,r*sin(a)]))}p.push(T(pts,'#ff6fb5',.02));
  p.push(T([[0,.36,0],[0,-.5,0]],'#c9b6ff',.16,{st:1}));for(let i=0;i<8;i++){const y=.3-i*.1;p.push(T(circ([0,y,0],[1,0,0],[0,0,1],.1,12),'#e6dcff',.02))}
  p.push(T(circ([0,.34,0],[1,0,0],[0,0,1],.12,14),'#ffe08a',.04));const bp=circ([0,-.52,0],[1,0,0],[0,0,1],.2,6);p.push(F(bp.slice(0,6),'#c9b6ff',{sh:1}));
  for(let k=0;k<6;k++){const a=k*TAU/6+.3,o=[.2*cos(a),-.52,.2*sin(a)],m=[.65*cos(a),-.55,.65*sin(a)],e=[.8*cos(a),-1.15,.8*sin(a)];p.push(T([o,m,e],'#e6dcff',.025,{st:1}))}
  l.push(lb([0,1.35,0],'Head (capsid)','Protein coat shaped like an icosahedron (20 faces).'),lb(hc,'DNA','Genetic material packed inside the head. Injected into the bacterium during infection.'),lb([0,.34,.12],'Collar',''),lb([0,-.05,.1],'Tail sheath','Contracts to push the core into the bacterial cell, like a syringe.'),lb([0,-.52,.2],'Base plate',''),lb([.8,-1.15,0],'Tail fibres','Grip receptors on the bacterial cell wall.'),lb([0,-1.4,0],'Bacteriophage (T4)','A virus that infects bacteria. Viruses are not cells: just nucleic acid inside a protein coat.'));return {p,l}}};

M.flower={R:1.5,cam:{pitch:.45},build(){const p=[],l=[],b=[0,-.55,0];p.push(T([[0,-1.5,0],b],'#3fbf5a',.07,{st:1}),S(b,.16,'#5ee08a'));
  const leaf=(th,al,a,w,c,o)=>{const d=nrm([cos(th)*cos(al),sin(al),sin(th)*cos(al)]),tg=[-sin(th),0,cos(th)],nm=nrm(cross(d,tg));p.push(E(add(b,mul(d,a)),[mul(d,a),mul(tg,w),mul(nm,.03)],c,o))};
  for(let k=0;k<5;k++)leaf(k*TAU/5+.6,rad(-15),.42,.17,'#4fcf6a',{a:.95});for(let k=0;k<5;k++)leaf(k*TAU/5,rad(38),.62,.3,'#ff7ab6',{a:.82});
  for(let k=0;k<6;k++){const a=k*TAU/6+.3,e=[.38*cos(a),.25,.38*sin(a)];p.push(L([0,-.45,0],e,'#fff0b3',.012),Eo(e,[cos(a),0,sin(a)],.07,.04,'#ffc533'))}
  p.push(Ex([0,-.38,0],.16,.2,.16,'#7ee08f',{a:.6}),S([-.05,-.4,.03],.04,'#fff'),S([.06,-.36,-.02],.04,'#fff'),T([[0,-.2,0],[0,.4,0]],'#a5e8a0',.03,{st:1}),S([0,.45,0],.08,'#ff9f43'));
  l.push(lb([0,.45,0],'Stigma','Sticky top of the pistil that receives pollen.'),lb([0,.1,0],'Style','Tube that the pollen tube grows down.'),lb([0,-.38,.16],'Ovary with ovules','Ovules become seeds and the ovary becomes the fruit after fertilisation. Stigma + style + ovary = pistil (carpel), the female part.'),
    lb([.38*cos(.3),.25,.38*sin(.3)],'Anther','Makes pollen grains. Anther + filament = stamen, the male part.'),lb([.18,-.12,.15],'Filament',''),lb([.75,.35,0],'Petal (corolla)','Bright colours attract insects for pollination.'),lb([.4,-.7,.25],'Sepal (calyx)','Green, protects the flower bud.'),lb([0,-1.2,0],'Bisexual flower','Has both stamens and pistil (e.g. hibiscus, mustard).'));return {p,l}}};

M.stoma={R:1.5,anim:1,cam:{pitch:.85},ctl:[{k:'o',t:'Opening',min:0,max:100,step:1,v:70,u:'%'}],build(t,P){const p=[],l=[],o=(P.o==null?70:P.o)/100;
  p.push(F([[-1.5,0,-1.1],[1.5,0,-1.1],[1.5,0,1.1],[-1.5,0,1.1]],'#7ddc5a',{a:.25,sh:1}));
for(let i=-2;i<=2;i++)p.push(L([i*.6,.005,-1.1],[i*.6+.25,.005,1.1],'#b6f0a0',.008,{a:.5}));
  const g=.05+.2*o,bow=[];[-1,1].forEach(s=>{const pts=[];for(let i=0;i<=16;i++){const a=-PI/2+i*PI/16;pts.push([.55*sin(a),.06,s*(g+(.22-g*.5)*cos(a)*1.0)])}p.push(T(pts,'#28b84f',.2,{st:1}));
    pts.filter((q,i)=>i%3===1).forEach(q=>p.push(S(add(q,[0,.09,0]),.035,'#0f6f2f')))});
  const pore=[];for(let i=0;i<20;i++){const a=i*TAU/20;pore.push([.42*cos(a),.03,g*.8*sin(a)])}p.push(F(pore,'#0b1a12',{a:.9}));
  l.push(lb([0,.1,g+.12],'Guard cells','Bean-shaped cells with chloroplasts. When they take in water and swell, their thick inner walls bend and the pore opens.'),lb([0,.05,0],'Stomatal pore','Gaseous exchange (CO₂ in, O₂ out) and transpiration (water vapour out) happen through it.'),lb([1.1,0,.8],'Epidermis','Leaf surface. Most stomata are on the lower side of the leaf.'),lb([-.6,.1,-.4],o>.4?'Open: guard cells turgid':'Closed: guard cells flaccid','Water moves in → turgid → open. Water moves out → flaccid → closed (e.g. at night or when water is short).'));return {p,l}}};

M.eye={R:1.7,cam:{yaw:-.5,pitch:.2},build(){const p=[],l=[];p.push(S([0,0,0],1,'#e8edf7',{a:.12}));
  const ret=[];for(let i=0;i<700;i++){const g=i*2.39996,z=1-2*(i+.5)/700,r=sqrt(1-z*z),q=[z,r*cos(g),r*sin(g)];if(q[0]<-.1)ret.push(mul(q,.97))}p.push(D(ret,'#ff6b6b',{sz:2}));
  p.push(E([.93,0,0],[[.16,0,0],[0,.48,0],[0,0,.48]],'#7fc8ff',{a:.3}));p.push(T(circ([.82,0,0],[0,1,0],[0,0,1],.29,28),'#2f8fd0',.13,{a:.95}));p.push(F(circ([.83,0,0],[0,1,0],[0,0,1],.15,20).slice(0,20),'#05070c'));
  p.push(E([.62,0,0],[[.14,0,0],[0,.34,0],[0,0,.34]],'#e0f4ff',{a:.55}));[[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].forEach(d=>p.push(L(add([.62,0,0],mul(d,.34)),add([.62,0,0],mul(d,.6)),'#ffb3c1',.02)));
  p.push(S([-.97,.02,0],.06,'#ffd84d',{glow:1}));p.push(T([[-.93,-.2,0],[-1.25,-.28,0],[-1.6,-.32,0]],'#ffc760',.15,{st:1}));
  [.25,0,-.25].forEach(y=>{p.push(L([2.2,y,0],[.95,y,0],'#fff27a',.012),L([.95,y,0],[.62,y*.92,0],'#fff27a',.012),L([.62,y*.92,0],[-.97,.02,0],'#fff27a',.012,{a:.9}))});
  l.push(lb([.98,.35,0],'Cornea','Clear front window. Most of the bending (refraction) of light happens here.'),lb([.82,.33,0],'Iris','Coloured ring of muscle. Controls the size of the pupil.'),lb([.83,0,.05],'Pupil','Opening that lets light in. Small in bright light, large in dim light.'),lb([.62,-.2,0],'Eye lens','Convex lens. Ciliary muscles change its thickness to focus near and far objects (accommodation).'),
    lb([-.85,.5,0],'Retina','Light-sensitive screen with rods (dim light) and cones (colour). A real, inverted image forms here.'),lb([-.97,.02,0],'Yellow spot (fovea)','Sharpest vision.'),lb([-1.35,-.28,0],'Optic nerve','Carries signals to the brain. Where it leaves the eye there are no rods or cones: the blind spot.'),lb([.62,.6,0],'Ciliary muscles',''));return {p,l}}};

/* ---------- physics ---------- */
function fieldLines(ch,starts,lim){const Ef=x=>{let f=[0,0,0];for(const c of ch){const d=sub(x,c.p),r=len(d)+1e-6;f=add(f,mul(d,c.q/(r*r*r)))}return f},out=[];
  for(const [s0,sg] of starts){let x=s0;const pts=[x];for(let k=0;k<420;k++){const e=Ef(x),l=len(e);if(l<1e-7)break;x=add(x,mul(e,sg*.035/l));pts.push(x);if(len(x)>lim)break;if(ch.some(c=>c.q*sg<0&&len(sub(x,c.p))<.12))break}out.push(pts)}return out}
function lineSet(P,lines,col,w,a){lines.forEach(pts=>{P.push(T(pts,col,w||.012,{a:a||.85}));const m=Math.floor(pts.length/2);if(pts.length>8)arrow(P,pts[m-1],pts[m+2],col,.006,{a:a||.85})})}
function starts(c,r,phis,ths,sg,axis){const o=[];phis.forEach(f=>ths.forEach(th=>{const d=[cos(th)*(axis||1),sin(th)*cos(f),sin(th)*sin(f)];o.push([add(c,mul(d,r)),sg])}));return o}
const FC={};
M.magnet={R:2.1,build(t,P){const p=[],l=[];box(p,[.35,0,0],[.7,.32,.32],'#ff5470',{},'#ffb3c1');box(p,[-.35,0,0],[.7,.32,.32],'#4f8cff',{},'#b3ccff');
  const ls=FC.mag||(FC.mag=fieldLines([{p:[.55,0,0],q:1},{p:[-.55,0,0],q:-1}],starts([.55,0,0],.14,[0,PI/4,PI/2,3*PI/4],[.35,.75,1.2,1.65,2.1],1),2.6));lineSet(p,ls,'#ffe08a');
  l.push(lb([.6,.2,0],'North pole (N)','Field lines come out of the N pole.'),lb([-.6,.2,0],'South pole (S)','Field lines go into the S pole. Inside the magnet they run from S to N, so every line is a closed loop.'),lb([0,1.05,0],'Magnetic field lines','Never cross each other. Where they are closer, the field is stronger (near the poles).'));return {p,l}}};
M.dipole={R:2.1,build(t,P){const p=[],l=[];if(P.single){const n=26;for(let i=0;i<n;i++){const z=1-2*(i+.5)/n,r=sqrt(1-z*z),g=i*2.39996,d=[r*cos(g),z,r*sin(g)];arrow(p,mul(d,.28),mul(d,1.45),'#ffe08a',.008,{a:.85})}
    p.push(S([0,0,0],.2,'#ff5470',{glow:1}));l.push(lb([0,0,0],'Positive point charge (+q)','Field lines point straight outward in all directions. E = kq/r², so the field weakens with distance.'),lb([0,1.5,0],'Radial field lines','For a negative charge they would point inward.'));return {p,l}}
  const ls=FC.dip||(FC.dip=fieldLines([{p:[.6,0,0],q:1},{p:[-.6,0,0],q:-1}],starts([.6,0,0],.18,[0,PI/3,2*PI/3],[.4,.8,1.2,1.6,2.0,2.4,2.8],1),2.6));lineSet(p,ls,'#ffe08a');
  p.push(S([.6,0,0],.17,'#ff5470',{glow:1}),S([-.6,0,0],.17,'#4f8cff',{glow:1}));arrow(p,[-.5,-.35,0],[.5,-.35,0],'#ff9ed8',.015);
  l.push(lb([.6,0,0],'+q','Lines start on the positive charge.'),lb([-.6,0,0],'−q','Lines end on the negative charge.'),lb([0,-.45,0],'Dipole moment p = q × 2a','A vector pointing from −q to +q.'),lb([0,.95,0],'Electric field lines','Tangent to a line gives the field direction. They never cross.'));return {p,l}}};
M.wire={R:1.6,anim:1,build(t){const p=[],l=[];p.push(T([[0,-1.5,0],[0,1.5,0]],'#ffb36b',.07,{st:1}));arrow(p,[0,.9,0],[0,1.45,0],'#ffe08a',.03);
  [-.8,0,.8].forEach(y=>[.35,.65,.95].forEach(r=>{const c=circ([0,y,0],[0,0,1],[1,0,0],r,40);p.push(T(c,'#7df9ff',.01,{a:.7}));const a=t*1.6/r;arrow(p,[r*sin(a),y,r*cos(a)],[r*sin(a+.25),y,r*cos(a+.25)],'#7df9ff',.006)}));
  l.push(lb([0,1.45,0],'Current I (upward)',''),lb([.65,0,0],'Circular field lines','Concentric circles around the wire. B = μ₀I / 2πr: weaker further away.'),lb([0,-1.4,0],'Right-hand thumb rule','Thumb along the current, curled fingers give the direction of the field (anticlockwise seen from above here).'));return {p,l}}};
M.solenoid={R:2.1,build(){const p=[],l=[],c=[];for(let i=0;i<=360;i++){const a=i*TAU/40,x=-1+i/180;c.push([x,.38*cos(a),.38*sin(a)])}p.push(T(c,'#ff9f43',.035,{st:1}));
  [[0,0],[.15,0],[-.15,0],[0,.15],[0,-.15]].forEach(([y,z])=>arrow(p,[-1.25,y,z],[1.3,y,z],'#7df9ff',.008));
  const ls=FC.sol||(FC.sol=fieldLines([{p:[1.05,0,0],q:1},{p:[-1.05,0,0],q:-1}],starts([1.05,0,0],.2,[0,PI/2],[.9,1.3,1.75],1),2.7));lineSet(p,ls,'#7df9ff',.01,.6);
  l.push(lb([1.2,.3,0],'North pole','The end where current flows anticlockwise (seen from that end) acts as N.'),lb([0,0,0],'Uniform field inside','Straight, parallel lines. B = μ₀nI (n = turns per unit length).'),lb([0,.45,0],'Coil carrying current',''),lb([0,1.2,0],'Field outside','Like a bar magnet. Put a soft iron core inside to make an electromagnet.'));return {p,l}}};
M.helix={R:1.7,anim:1,ctl:[{k:'a',t:'Angle between v and B',min:10,max:90,step:1,v:55,u:'°'}],build(t,P){const p=[],l=[],a=rad(P.a==null?55:P.a),vp=sin(a),vl=cos(a),r=.5*vp+.05,w=3.2,pitch=vl*TAU/w*1.2;
  for(let y=-.8;y<=.8;y+=.8)for(let z=-.8;z<=.8;z+=.8)if(y||z)arrow(p,[-1.7,y,z],[1.7,y,z],'#4f8cff',.006,{a:.45});
  const pt=s=>[-1.5+vl*s*1.2,r*cos(s*w),r*sin(s*w)];const pts=[];const smax=vl>.05?3/(vl*1.2):6;for(let s=0;s<=Math.min(smax,6);s+=.02)pts.push(pt(s));p.push(T(pts,'#ffe08a',.012,{a:.75}));
  const s=(t*.6)%Math.min(smax,6),q=pt(s);p.push(S(q,.07,'#ff5470',{glow:1}));
  l.push(lb([1.6,.8,.8],'Magnetic field B',''),lb(pts[Math.floor(pts.length*.5)],a>rad(85)?'Circular path':'Helical path','The part of velocity along B is not affected; the part across B makes the charge go round. r = mv⊥/qB.'),lb(q,'Moving charge (+q)','Force F = q(v × B) is always perpendicular to the velocity, so it does no work: speed stays the same.'),lb([-1.4,-.9,0],'Pitch = v∥ × T','T = 2πm/qB, the same for every speed.'));return {p,l}}};

M.emwave={R:1.8,anim:1,build(t){const p=[],l=[],k=2.2,ph=t*3,E=[],B=[];for(let i=0;i<=72;i++){const x=-1.8+i*.05,s=sin(k*x-ph);E.push([x,.7*s,0]);B.push([x,0,.7*s])}
  p.push(T(E,'#ff6b6b',.022),T(B,'#6ba8ff',.022));for(let i=0;i<72;i+=4){p.push(L([E[i][0],0,0],E[i],'#ff6b6b',.008,{a:.7}),L([B[i][0],0,0],B[i],'#6ba8ff',.008,{a:.7}))}arrow(p,[-1.9,0,0],[2.05,0,0],'#ffe08a',.012);
  l.push(lb([0,.85,0],'Electric field E','Oscillates up and down (y).'),lb([.6,0,.85],'Magnetic field B','Oscillates sideways (z), in phase with E.'),lb([2,0,0],'Direction of travel','E, B and the direction of travel are all at right angles: EM waves are transverse. Speed in vacuum c = 1/√(μ₀ε₀) = 3 × 10⁸ m/s.'),lb([-1.3,-.6,0],'E₀ / B₀ = c',''));return {p,l}}};
M.wave={R:1.8,anim:1,ctl:P=>P.stand?[{k:'n',t:'Harmonic',min:1,max:5,step:1,v:2,u:''}]:[],build(t,P){const p=[],l=[];
  if(P.stand){const n=P.n||2,L0=3.2,pts=[],env1=[],env2=[];for(let i=0;i<=80;i++){const x=-1.6+i*L0/80,s=sin(n*PI*(x+1.6)/L0);pts.push([x,.6*s*cos(t*4),0]);env1.push([x,.6*s,0]);env2.push([x,-.6*s,0])}
    p.push(T(pts,'#7df9ff',.03),T(env1,'#7df9ff',.006,{a:.3,dash:1}),T(env2,'#7df9ff',.006,{a:.3,dash:1}),S([-1.6,0,0],.06,'#fff'),S([1.6,0,0],.06,'#fff'));
    for(let j=0;j<=n;j++)p.push(S([-1.6+j*L0/n,0,0],.05,'#ff6fb5',{glow:1}));
    l.push(lb([-1.6+L0/n,0,0],'Node','Points that never move. Distance between two nodes = λ/2.'),lb([-1.6+L0/(2*n),.6,0],'Antinode','Points of largest swing.'),lb([0,-.9,0],'Harmonic '+n,'For a string fixed at both ends: L = nλ/2, so frequency fₙ = n·v/2L. n = 1 is the fundamental.'));return {p,l}}
  if(P.long){const k=TAU/1.4,w=4;let cx=null;for(let i=0;i<46;i++){const x0=-1.7+i*.075,s=.12*sin(k*x0-w*t),x=x0+s;const d=cos(k*x0-w*t);for(const [y,z] of [[0,0],[.3,.3],[-.3,.3],[.3,-.3],[-.3,-.3]])p.push(S([x,y,z],.045,d<-.5?'#ff6fb5':d>.5?'#6ba8ff':'#c9d2ea'))}
    let xc=((PI+w*t)/k)%1.4;xc=-1.7+((xc-(-1.7))%1.4+1.4)%1.4;
    l.push(lb([xc,.45,0],'Compression','Particles crowded together: high pressure, high density.'),lb([xc+.7>1.7?xc-.7:xc+.7,.45,0],'Rarefaction','Particles spread out: low pressure.'),lb([0,-.6,0],'Longitudinal wave (sound)','Particles move back and forth along the direction of travel. Sound needs a medium; it cannot travel in vacuum.'));return {p,l}}
  const k=TAU/1.6,w=3.5,pts=[];for(let i=0;i<=34;i++){const x=-1.7+i*.1,y=.5*sin(k*x-w*t);pts.push([x,y,0]);p.push(S([x,y,0],i===17?.08:.045,i===17?'#ff6fb5':'#7df9ff',i===17?{glow:1}:null))}p.push(T(pts,'#7df9ff',.012,{a:.6}));
  const xc=(((PI/2+w*t)/k+1.7)%1.6+1.6)%1.6-1.7+0;p.push(L([-1.7,0,0],[1.7,0,0],'#ffffff',.004,{a:.3,dash:1}));
  l.push(lb([xc,.5,0],'Crest',''),lb([xc+.8>1.7?xc-.8:xc+.8,-.5,0],'Trough',''),lb(pts[17],'One particle','It only moves up and down; the wave shape moves forward. Particle motion ⟂ wave direction: transverse.'),lb([0,-.85,0],'v = fλ','Wavelength λ = distance between two crests.'));return {p,l}}};
M.projectile={R:1.8,anim:1,cam:{yaw:-.15,pitch:.15},ctl:[{k:'a',t:'Launch angle',min:15,max:75,step:1,v:45,u:'°'}],build(t,P){const p=[],l=[],th=rad(P.a==null?45:P.a),o=[-1.5,-.8,0],K=3,R=K*sin(2*th),H=K*sin(th)**2/2;
  p.push(F([[-1.8,-.8,-.6],[1.8,-.8,-.6],[1.8,-.8,.6],[-1.8,-.8,.6]],'#5ee08a',{a:.1}));for(let x=-1.8;x<=1.81;x+=.4)p.push(L([x,-.8,-.6],[x,-.8,.6],'#5ee08a',.004,{a:.3}));
  const pts=[];for(let i=0;i<=60;i++){const x=R*i/60;pts.push(add(o,[x,x*Math.tan(th)-x*x/(2*K*cos(th)**2),0]))}p.push(T(pts,'#ffe08a',.012,{dash:1}));
  const Tf=1.8*sin(th)+.3,s=Math.min(1,((t*.7)%(Tf+.6))/Tf),x=R*s,q=add(o,[x,x*Math.tan(th)-x*x/(2*K*cos(th)**2),0]);
  const vx=.55*cos(th),vy=.55*sin(th)*(1-2*s);p.push(S(q,.08,'#ff6fb5',{glow:1}));arrow(p,q,add(q,[vx,0,0]),'#5ee08a',.01);arrow(p,q,add(q,[0,vy,0]),'#6ba8ff',.01);arrow(p,q,add(q,[vx,vy,0]),'#ffffff',.012);
  p.push(L(add(o,[R/2,0,0]),add(o,[R/2,H,0]),'#ff9ed8',.006,{dash:1}));
  l.push(lb(add(o,[R/2,H+.1,0]),'Max height H = u²sin²θ / 2g','At the top the vertical velocity is zero; only uₓ = u cos θ remains.'),lb(add(o,[R,0,0]),'Range R = u²sin2θ / g','Largest at 45°. Angles θ and 90° − θ give the same range.'),lb(add(q,[vx,0,0]),'Horizontal velocity (constant)','No force acts sideways, so u cos θ never changes.'),lb(add(q,[0,vy,0]),'Vertical velocity','Changes by g every second because gravity acts downward.'),lb(o,'Time of flight T = 2u sin θ / g',''));return {p,l}}};
M.circular={R:1.6,anim:1,cam:{pitch:.6},build(t){const p=[],l=[],a=t*1.2,q=[cos(a),0,sin(a)];p.push(T(circ([0,0,0],[1,0,0],[0,0,1],1,60),'#7df9ff',.012,{a:.6}),S([0,0,0],.05,'#fff'),L([0,0,0],q,'#ffffff',.006,{dash:1}),S(q,.1,'#ff6fb5',{glow:1}));
  arrow(p,q,add(q,mul([-sin(a),0,cos(a)],.7)),'#5ee08a',.012);arrow(p,q,mul(q,.45),'#ffc760',.012);
  l.push(lb(add(q,mul([-sin(a),0,cos(a)],.7)),'Velocity (tangent)','Speed is constant but direction keeps changing, so the motion is accelerated.'),lb(mul(q,.45),'Centripetal acceleration','Points to the centre: a = v²/r = ω²r.'),lb([0,0,0],'Centre',''),lb([0,-.4,0],'Uniform circular motion','v = ωr, time period T = 2πr/v.'));return {p,l}}};
M.cross={R:1.6,ctl:[{k:'a',t:'Angle between A and B',min:5,max:175,step:1,v:60,u:'°'}],build(t,P){const p=[],l=[],th=rad(P.a==null?60:P.a),A=[1.2,0,0],B=[.9*cos(th),0,-.9*sin(th)],C=mul(cross(A,B),.9);
  p.push(F([[0,0,0],A,add(A,B),B],'#b48cff',{a:.25}));arrow(p,[0,0,0],A,'#ff6b6b',.02);arrow(p,[0,0,0],B,'#6ba8ff',.02);arrow(p,[0,0,0],C,'#ffe08a',.022);angleArc(p,l,A,B,Math.round(P.a==null?60:P.a)+'°','Angle θ between A and B.',.35);
  l.push(lb(A,'A',''),lb(B,'B',''),lb(C,'A × B','Perpendicular to both A and B. |A × B| = AB sin θ. Direction by the right-hand rule. B × A points the opposite way.'),lb(mul(add(A,B),.5),'Area of parallelogram = |A × B|','Zero when A ∥ B (θ = 0° or 180°), largest at 90°. Torque τ = r × F and L = r × p are cross products.'));return {p,l}}};
M.pendulum={R:1.6,anim:1,ctl:[{k:'L',t:'String length',min:50,max:150,step:1,v:100,u:' cm'}],build(t,P){const p=[],l=[],Ln=(P.L||100)/100*1.1,w=PI/sqrt(Ln/1.1)*1.2,a=.45*cos(w*t),pv=[0,1.1,0],q=add(pv,[Ln*sin(a),-Ln*cos(a),0]);
  p.push(L([-.5,1.1,0],[.5,1.1,0],'#c9d2ea',.04,{st:1}),L(pv,q,'#e6ecff',.008),S(q,.13,'#ffc760'));const arc=[];for(let i=-10;i<=10;i++){const b=.45*i/10;arc.push(add(pv,[Ln*sin(b),-Ln*cos(b),0]))}p.push(T(arc,'#7df9ff',.006,{dash:1,a:.6}),L(pv,add(pv,[0,-Ln-.2,0]),'#ffffff',.004,{dash:1,a:.4}));
  l.push(lb(q,'Bob',''),lb(add(pv,[0,-Ln-.25,0]),'Mean position','Speed is greatest here, restoring force is zero.'),lb(arc[0],'Extreme position','Speed is zero, acceleration is greatest.'),lb([.6,1.1,0],'T = 2π√(l/g)','Longer string, slower swing. Mass of the bob does not matter. Simple harmonic for small angles.'));return {p,l}}};
M.spring={R:1.6,anim:1,ctl:[{k:'m',t:'Mass',min:50,max:200,step:1,v:100,u:' g'}],build(t,P){const p=[],l=[],m=(P.m||100)/100,w=3/sqrt(m),x=.45*cos(w*t),bx=.3+x,bs=.18+.12*Math.cbrt(m);
  box(p,[-1.55,0,0],[.1,1.2,1],'#c9d2ea',{a:.6});p.push(F([[-1.5,-.5,-.5],[1.6,-.5,-.5],[1.6,-.5,.5],[-1.5,-.5,.5]],'#c9d2ea',{a:.08}));
  const pts=[];const x0=-1.5,x1=bx-bs/2;for(let i=0;i<=200;i++){const u=i/200,a=u*TAU*12;pts.push([x0+(x1-x0)*u,.12*cos(a),.12*sin(a)])}p.push(T(pts,'#7df9ff',.018));box(p,[bx,-.5+bs/2,0],[bs,bs,bs],'#ff9f43',{},'#ffd2a1');
  p.push(L([.3,-.5,0],[.3,.5,0],'#ffffff',.004,{dash:1,a:.4}));
  l.push(lb([.3,.55,0],'Equilibrium position',''),lb([bx,-.5+bs+.05,0],'Block (mass m)','Restoring force F = −kx pulls it back towards equilibrium.'),lb([(x0+x1)/2,.15,0],'Spring (constant k)',''),lb([0,-.75,0],'T = 2π√(m/k)','Heavier block, slower oscillation.'));return {p,l}}};
M.kepler={R:1.7,anim:1,cam:{pitch:.75},build(t){const p=[],l=[],a=1.5,e=.6,b=a*sqrt(1-e*e),c=a*e,pos=E=>[a*cos(E)-c,0,b*sin(E)],kep=Mn=>{let E=Mn;for(let i=0;i<8;i++)E=E-(E-e*sin(E)-Mn)/(1-e*cos(E));return E};
  const orb=[];for(let i=0;i<=80;i++)orb.push(pos(i*TAU/80));p.push(T(orb,'#c9d2ea',.008,{a:.6}));
  [[-.35,.35,'#ffc760'],[PI-.35,PI+.35,'#b48cff']].forEach(([m0,m1,col])=>{const pts=[[0,0,0]];for(let i=0;i<=12;i++)pts.push(pos(kep(m0+(m1-m0)*i/12)));p.push(F(pts,col,{a:.3}))});
  p.push(S([0,0,0],.2,'#ffc533',{glow:1}),S(pos(kep(t*.7)),.08,'#4f8cff',{glow:1}),S([-2*c,0,0],.025,'#ffffff',{a:.6}));
  l.push(lb([0,0,0],'Sun at one focus','First law: every planet moves in an ellipse with the Sun at one focus.'),lb(pos(0),'Perihelion (closest, fastest)',''),lb(pos(PI),'Aphelion (farthest, slowest)',''),lb(pos(kep(PI)),'Equal areas in equal times','Second law: the line Sun–planet sweeps equal areas in equal times. Angular momentum is conserved.'),lb([0,0,b],'T² ∝ a³','Third law: square of the time period is proportional to the cube of the semi-major axis.'));return {p,l}}};
M.disc={R:1.5,anim:1,cam:{pitch:.5},build(t){const p=[],l=[],a=t*1.5;p.push(F(circ([0,0,0],[1,0,0],[0,0,1],1,40).slice(0,40),'#6ba8ff',{a:.3,sh:1}));
  for(let k=0;k<6;k++){const b=a+k*PI/3;p.push(L([0,0,0],[cos(b),0,-sin(b)],'#c9d2ea',.012))}const q=[cos(a),0,-sin(a)];p.push(S(q,.06,'#ff6fb5'));arrow(p,q,add(q,mul([-sin(a),0,-cos(a)],.5)),'#5ee08a',.01);
  p.push(L([0,-.6,0],[0,0,0],'#c9d2ea',.02));arrow(p,[0,0,0],[0,1.3,0],'#ffc760',.02);const cu=circ([0,.7,0],[1,0,0],[0,0,-1],.25,20,0,TAU*.8);p.push(T(cu,'#ffc760',.012));
  l.push(lb([0,1.3,0],'Angular velocity ω (vector)','Lies along the axis. Curl the fingers of your right hand in the direction of rotation: the thumb gives ω.'),lb(add(q,mul([-sin(a),0,-cos(a)],.5)),'v = ω × r','Points on the rim move fastest.'),lb([0,0,0],'Axis of rotation','Every point moves in a circle about this axis.'));return {p,l}}};
M.capacitor={R:1.6,build(){const p=[],l=[],pl=x=>[[x,-.7,-.7],[x,.7,-.7],[x,.7,.7],[x,-.7,.7]];p.push(F(pl(-.5),'#ff6b6b',{a:.35,sh:1,st:'#ffb3c1'}),F(pl(.5),'#6ba8ff',{a:.35,sh:1,st:'#b3ccff'}));
  for(let y=-.5;y<=.51;y+=.25)for(let z=-.5;z<=.51;z+=.25){p.push(S([-.53,y,z],.03,'#ff9eae'),S([.53,y,z],.03,'#9ec5ff'))}for(let y=-.45;y<=.46;y+=.3)for(let z=-.45;z<=.46;z+=.3)arrow(p,[-.45,y,z],[.42,y,z],'#ffe08a',.006,{a:.85});
  [[.7,1],[-.7,-1]].forEach(([y,s])=>p.push(T([[-.5,y,0],[-.3,y+s*.15,0],[0,y+s*.2,0],[.3,y+s*.15,0],[.5,y,0]],'#ffe08a',.006,{a:.5,dash:1})));
  l.push(lb([-.5,.75,0],'+Q plate',''),lb([.5,.75,0],'−Q plate',''),lb([0,0,0],'Uniform field E = σ/ε₀','Between the plates the field is the same everywhere. Outside it is almost zero.'),lb([0,-.9,0],'C = ε₀A / d','Bigger plates or a smaller gap give more capacitance. A dielectric multiplies C by K.'),lb([0,.95,0],'Fringing at the edges',''));return {p,l}}};
function hmap(k){const A=[29,64,175],B=[56,189,248],C=[236,252,255],m=(a,b,t)=>a.map((v,i)=>Math.round(v+(b[i]-v)*t)),c=k<.5?m(A,B,k*2):m(B,C,(k-.5)*2);return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('')}
M.interf={R:1.8,anim:1,cam:{pitch:.7},build(t){const p=[],l=[],N=30,s=3/N,k=TAU/.42,w=5,S1=[-.32,0,-1.5],S2=[.32,0,-1.5],H=(x,z)=>.06*(sin(k*Math.hypot(x-S1[0],z-S1[2])-w*t)+sin(k*Math.hypot(x-S2[0],z-S2[2])-w*t));
  const g=[];for(let i=0;i<=N;i++){g[i]=[];for(let j=0;j<=N;j++){const x=-1.5+i*s,z=-1.5+j*s;g[i][j]=[x,H(x,z),z]}}
  for(let i=0;i<N;i++)for(let j=0;j<N;j++){const q=[g[i][j],g[i+1][j],g[i+1][j+1],g[i][j+1]],h=(q[0][1]+q[2][1])/2/.12;const k2=Math.max(0,Math.min(1,(h+1)/2));p.push(F(q,hmap(k2),{fs:1}))}
  p.push(S(S1,.06,'#ffe08a',{glow:1}),S(S2,.06,'#ffe08a',{glow:1}));const lam=.42;let xd=0;for(let x=0;x<1.5;x+=.005){const d=Math.hypot(x-S1[0],1.5-S1[2])-Math.hypot(x-S2[0],1.5-S2[2]);if(Math.abs(d)>=lam/2){xd=x;break}}
  l.push(lb(S1,'S₁','Two coherent sources: same frequency and a constant phase difference.'),lb(S2,'S₂',''),lb([0,.2,1.5],'Bright fringe (constructive)','Path difference = nλ: crests meet crests.'),lb([xd,.2,1.5],'Dark fringe (destructive)','Path difference = (n + ½)λ: crest meets trough and they cancel.'),lb([1.4,.2,0],'Fringe width β = λD / d','Young’s double slit experiment.'));return {p,l}}};
M.lens={R:1.9,cam:{yaw:0,pitch:.1},ctl:[{k:'u',t:'Object distance',min:105,max:190,step:1,v:140,u:' cm'}],build(t,P){const p=[],l=[],f=.7,d=(P.u||140)/100,v=1/(1/f-1/d),ho=.42,hi=-ho*v/d,X0=-.1;
  const X=x=>x+X0;p.push(E([X(0),0,0],[[.1,0,0],[0,.85,0],[0,0,.85]],'#a5f3fc',{a:.3}),L([-2.3,0,0],[2.5,0,0],'#ffffff',.004,{a:.4}));
  [[-f,'F₁'],[f,'F₂'],[-2*f,'2F₁'],[2*f,'2F₂']].forEach(([x,n])=>{p.push(S([X(x),0,0],.035,'#ffffff'));l.push(Object.assign(lb([X(x),-.12,0],n,''),{plain:1}))});
  arrow(p,[X(-d),0,0],[X(-d),ho,0],'#ff6fb5',.018);arrow(p,[X(v),0,0],[X(v),hi,0],'#ffc760',.018);const tip=[X(-d),ho,0],im=[X(v),hi,0];
  p.push(L(tip,[X(0),ho,0],'#fff27a',.007),L([X(0),ho,0],im,'#fff27a',.007),L(tip,im,'#7df9ff',.007),L(tip,[X(0),hi,0],'#ff9ed8',.007),L([X(0),hi,0],im,'#ff9ed8',.007));
  const m=(hi/ho).toFixed(2);const where=d>2*f+.02?'between F₂ and 2F₂, real, inverted, diminished':Math.abs(d-2*f)<=.02?'at 2F₂, real, inverted, same size':'beyond 2F₂, real, inverted, magnified';
  l.push(lb([X(-d),ho+.05,0],'Object',''),lb(im,'Image',`Image ${where}. Magnification m = v/u = ${m}.`),lb([X(0),.85,0],'Convex lens (f = 70 cm in this scale)','1/v − 1/u = 1/f. A ray parallel to the axis passes through F₂ after refraction; a ray through the optical centre goes straight.'));return {p,l}}};
M.prism={R:1.7,build(){const p=[],l=[],T3=[[-.8,-.6],[.8,-.6],[0,.75]],z=.5,V=T3.map(([x,y])=>[x,y,-z]).concat(T3.map(([x,y])=>[x,y,z]));
  [[0,1,2],[3,4,5],[0,1,4,3],[1,2,5,4],[2,0,3,5]].forEach(f=>p.push(F(f.map(i=>V[i]),'#a5f3fc',{a:.16,sh:1,st:'#dff9ff'})));
  const a=[-.45,.0,0],b=[.38,.07,0];p.push(L([-2,-.55,0],a,'#ffffff',.025),L(a,b,'#ffffff',.02,{a:.7}));const C=['#ff3b3b','#ff8a00','#ffe500','#2ee05a','#2d8bff','#5b3cff','#a64dff'];
  C.forEach((c,i)=>p.push(L(b,[2,-.15-i*.13,0],c,.02)));
  l.push(lb([-1.6,-.5,0],'White light',''),lb([0,.75,0],'Glass prism','Light bends towards the base at both faces.'),lb([2,-.15,0],'Red (bends least)',''),lb([2,-.95,0],'Violet (bends most)','Each colour has a different speed in glass, so it bends by a different amount: dispersion. Order: VIBGYOR.'));return {p,l}}};
function nucleusPts(n,seed){const o=[],R=.23*Math.cbrt(n);for(let i=0;i<n;i++){const r=R*Math.cbrt((i+.5)/n),z=1-2*((i*.618)%1),q=sqrt(1-z*z),g=i*2.39996;o.push([r*q*cos(g),r*z,r*q*sin(g)])}const rr=rng(seed),idx=o.map((_,i)=>i).sort(()=>rr()-.5);return {o,idx}}
M.bohr={R:1.6,anim:1,cam:{pitch:.5},build(t,P){const p=[],l=[],sh=P.sh||[2,8,1],Z=sh.reduce((a,b)=>a+b,0),nn=P.n==null?Z:P.n,nu=nucleusPts(Math.min(Z+nn,24),Z);
  nu.o.forEach((q,i)=>p.push(S(mul(q,.6),.09,nu.idx[i]%2?'#ff6b6b':'#c9d2ea')));const R=[.5,.85,1.15,1.42];
  sh.forEach((n,i)=>{p.push(T(circ([0,0,0],[1,0,0],[0,0,1],R[i],60),'#7df9ff',.006,{a:.5}));for(let k=0;k<n;k++){const a=t*(1.4-i*.3)+k*TAU/n;p.push(S([R[i]*cos(a),0,R[i]*sin(a)],.055,'#7df9ff',{glow:1}))}});
  const nm=['K','L','M','N'];l.push(lb([0,.25,0],'Nucleus',`${Z} protons (red)${nn?' and neutrons (grey)':''}. Almost all the mass is here.`));sh.forEach((n,i)=>l.push(lb([R[i],0,0],nm[i]+' shell ('+n+' e⁻)',i===0?'Shells fill in order K, L, M… Maximum electrons in a shell = 2n².':i===sh.length-1?'Valence shell: decides the chemical properties.':'')));
  l.push(lb([0,-.4,0],P.nm||'Bohr model','Electrons move in fixed circular orbits (stationary states) without losing energy. Energy is given out or taken in only when an electron jumps between orbits: ΔE = hν.'));return {p,l}}};
M.rutherford={R:1.8,anim:1,build(t){const p=[],l=[];p.push(S([0,0,0],.12,'#ffc533',{glow:1}),F([[0,-1.2,-1.2],[0,1.2,-1.2],[0,1.2,1.2],[0,-1.2,1.2]],'#ffc533',{a:.05}));
  const P=FC.ruth||(FC.ruth=(()=>{const o=[],k=.035;[[0,0],[.06,0],[0,.12],[.22,.1],[-.35,.25],[.5,-.3],[-.6,-.4],[.75,.5],[0,-.9],[-.9,.1],[.15,.03],[-.05,-.6]].forEach(([y,z])=>{let x=[-2,y,z],v=[1.6,0,0];const pts=[x];for(let i=0;i<260;i++){const r=len(x),f=mul(x,k/(r*r*r+1e-4));v=add(v,mul(f,.02));x=add(x,mul(v,.02));pts.push(x);if(len(x)>2.3&&i>20)break}o.push(pts)});return o})());
  P.forEach((pts,i)=>{p.push(T(pts,i<2?'#ff6fb5':'#7df9ff',.006,{a:.5}));const j=Math.floor(((t*40+i*13)%pts.length));p.push(S(pts[j],.045,i<2?'#ff6fb5':'#7df9ff',{glow:1}))});
  l.push(lb([-1.8,.4,0],'α-particle beam','Fast He²⁺ nuclei fired at a very thin gold foil.'),lb([0,0,0],'Nucleus','Tiny, dense, positive centre. Radius about 10⁻¹⁵ m, about 10⁵ times smaller than the atom.'),lb([1.5,.9,.6],'Most pass straight through','So most of the atom is empty space.'),lb(P[0][Math.min(P[0].length-1,150)],'A few bounce back','About 1 in 20,000 is turned back by more than 90°: the positive charge is packed in a very small nucleus.'));return {p,l}}};
M.nucleus={R:1.3,ctl:[{k:'k',t:'Nucleus',opts:['He-4','C-12','O-16'],v:1}],build(t,P){const p=[],l=[],A=[[2,2],[6,6],[8,8]][P.k==null?1:P.k|0],n=A[0]+A[1],nu=nucleusPts(n,n);
  nu.o.forEach((q,i)=>p.push(S(mul(q,1.6),.24,nu.idx[i]<A[0]?'#ff6b6b':'#c9d2ea')));const fr=nu.idx.indexOf(0),ne=nu.idx.indexOf(A[0]);
  l.push(lb(mul(nu.o[fr],1.6),'Proton (+)',`${A[0]} protons: atomic number Z = ${A[0]}.`),lb(mul(nu.o[ne],1.6),'Neutron (no charge)',`${A[1]} neutrons. Mass number A = ${n}.`),lb([0,-1.1,0],'Strong nuclear force','Very strong, short-range attraction between nucleons that beats the repulsion between protons. Radius R = R₀A¹ᐟ³, so density is the same for all nuclei.'));return {p,l}}};
M.matter={R:1.6,anim:1,ctl:[{k:'s',t:'State',opts:['Solid','Liquid','Gas'],v:0}],build(t,P){const p=[],l=[],s=P.s|0,b=.85;box(p,[0,0,0],[2*b,2*b,2*b],'#c9d2ea',{a:.03},'#c9d2ea');const R=rng(5);
  if(s===0){for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){const q=[i*.45+.03*sin(t*9+i+j*2),j*.45+.03*sin(t*8+k*3),k*.45+.03*cos(t*10+i*2)];p.push(S(q,.17,'#6ba8ff'))}
    l.push(lb([0,1.05,0],'Solid','Particles are packed closely in fixed positions. They only vibrate. Definite shape and volume.'))}
  else if(s===1){for(let i=0;i<24;i++){const x0=(R()*2-1)*.65,z0=(R()*2-1)*.65,y0=-.65+R()*.75,f=1+R();p.push(S([x0+.12*sin(t*f+i),y0+.06*sin(t*f*1.3+i*2),z0+.12*cos(t*f+i*3)],.16,'#4dd9f0'))}
    l.push(lb([0,1.05,0],'Liquid','Particles are close but can slide past each other. Fixed volume, takes the shape of the container.'))}
  else{const tri=(x)=>{const m=((x%4)+4)%4;return m<2?m-1:3-m};for(let i=0;i<12;i++){const v=[R()*2-1,R()*2-1,R()*2-1],o=[R()*4,R()*4,R()*4];p.push(S([0,1,2].map(k=>tri(o[k]+v[k]*t*.9)*(b-.1)),.12,'#ff9ed8',{glow:1}))}
    l.push(lb([0,1.05,0],'Gas','Particles are far apart and move fast in all directions. No fixed shape or volume; easy to compress.'))}
  l.push(lb([b,-b,b],'Heating gives more kinetic energy','Solid → liquid (melting) → gas (boiling).'));return {p,l}}};

/* ---------- maths ---------- */
const mw=(x,y,z)=>[y,z,x]; // maths axes: x towards you, y right, z up
M.axes3={R:1.6,cam:{yaw:-.55,pitch:.35},build(){const p=[],l=[],s=1.35,cl=['#ff6b6b','#5ee08a','#6ba8ff'];[[1,0,0],[0,1,0],[0,0,1]].forEach((d,i)=>{arrow(p,mw(...mul(d,-s)),mw(...mul(d,s)),cl[i],.01);l.push(Object.assign(lb(mw(...mul(d,s+.13)),['X','Y','Z'][i],''),{plain:1}))});
  const q=.3,P0=[2*q,3*q,4*q],W=a=>mw(...a);[[[2*q,0,0],[2*q,3*q,0]],[[0,3*q,0],[2*q,3*q,0]],[[2*q,3*q,0],P0],[[0,0,4*q],[2*q,0,4*q]],[[0,0,4*q],[0,3*q,4*q]],[[2*q,0,4*q],P0],[[0,3*q,4*q],P0],[[2*q,0,0],[2*q,0,4*q]],[[0,3*q,0],[0,3*q,4*q]]].forEach(([a,b])=>p.push(L(W(a),W(b),'#ffe08a',.006,{dash:1})));
  p.push(S(W(P0),.06,'#ff6fb5',{glow:1}),S([0,0,0],.04,'#fff'));p.push(F([W([0,0,0]),W([s,0,0]),W([s,s,0]),W([0,s,0])],'#6ba8ff',{a:.08}),F([W([0,0,0]),W([0,s,0]),W([0,s,s]),W([0,0,s])],'#ff6b6b',{a:.06}),F([W([0,0,0]),W([s,0,0]),W([s,0,s]),W([0,0,s])],'#5ee08a',{a:.06}));
  l.push(lb(W(P0),'P(2, 3, 4)','x = 2, y = 3, z = 4: the distances from the YZ, ZX and XY planes. Distance from origin = √(4 + 9 + 16) = √29.'),lb([0,0,0],'Origin O(0, 0, 0)',''),lb(W([s*.7,s*.7,0]),'XY-plane (z = 0)','The three coordinate planes divide space into 8 octants.'),lb(W([.4,.4,.4]),'Octant I (+, +, +)',''));return {p,l}}};
M.conic={R:1.7,cam:{yaw:.5,pitch:.25},ctl:[{k:'c',t:'Cut',opts:['Circle','Ellipse','Parabola','Hyperbola'],v:1}],build(t,P){const p=[],l=[],H=1.3,ta=1/1.3,al=Math.atan(ta),ci=P.c==null?1:P.c|0,beta=[0,rad(22),PI/2-al,rad(80)][ci],c0=.55;
  for(let i=0;i<24;i++){const f=i*TAU/24,d=[ta*cos(f),1,ta*sin(f)];p.push(L(mul(d,-H),mul(d,H),'#c9d2ea',.004,{a:.45}))}[H,-H].forEach(y=>p.push(T(circ([0,y,0],[1,0,0],[0,0,1],H*ta,40),'#c9d2ea',.006,{a:.6})));
  const n=[sin(beta),cos(beta),0],u=[cos(beta),-sin(beta),0],w=[0,0,1],o=[0,c0,0],sz=1.5;p.push(F([add(o,add(mul(u,-sz),mul(w,-sz))),add(o,add(mul(u,sz),mul(w,-sz))),add(o,add(mul(u,sz),mul(w,sz))),add(o,add(mul(u,-sz),mul(w,sz)))],'#b48cff',{a:.18}));
  let run=[],runs=[],ps=null;for(let i=0;i<=240;i++){const f=i*TAU/240,d=[ta*cos(f),1,ta*sin(f)],den=dot(n,d),s=den?dot(n,o)/den:1e9,ok=Math.abs(s)<=H;if(ok&&(ps===null||Math.sign(s)===Math.sign(ps))){run.push(mul(d,s))}else{if(run.length>1)runs.push(run);run=ok?[mul(d,s)]:[]}ps=ok?s:null}if(run.length>1)runs.push(run);
  runs.forEach(r=>p.push(T(r,'#ffc533',.03,{glow:1})));const nm=['Circle','Ellipse','Parabola','Hyperbola'][ci],ex=['e = 0. Plane is perpendicular to the axis.','0 < e < 1. Plane is tilted less than the cone’s side.','e = 1. Plane is parallel to one generator (side line) of the cone.','e > 1. Plane cuts both nappes, giving two branches.'][ci];
  l.push(lb(runs.length?runs[0][Math.floor(runs[0].length/2)]:[0,c0,0],nm,ex),lb([0,H,0],'Double-napped cone','Made by turning a line (generator) about the axis at a fixed angle α.'),lb(add(o,mul(u,1.2)),'Cutting plane',''));return {p,l}}};
M.lines3={R:1.6,build(){const p=[],l=[],a1=[-1.4,-.4,-.3],b1=[1.4,-.4,-.3],a2=[0,.45,-1.4],b2=[0,.45,1.4];p.push(L(a1,b1,'#ff6b6b',.02,{st:1}),L(a2,b2,'#6ba8ff',.02,{st:1}),L([0,-.4,-.3],[0,.45,-.3],'#ffc533',.012,{dash:1}),S([0,-.4,-.3],.05,'#ffc533'),S([0,.45,-.3],.05,'#ffc533'));
  l.push(lb(b1,'Line 1: r = a₁ + λb₁',''),lb(b2,'Line 2: r = a₂ + μb₂',''),lb([0,0,-.3],'Shortest distance','Perpendicular to both lines. d = |(a₂ − a₁) · (b₁ × b₂)| / |b₁ × b₂|.'),lb([0,-.9,0],'Skew lines','Not parallel and they never meet: they lie in different planes.'));return {p,l}}};
M.plane={R:1.6,build(){const p=[],l=[],n=nrm([.3,1,.2]),[u0,v,w]=basis(n);p.push(F([add(mul(v,-1.2),mul(w,-1.2)),add(mul(v,1.2),mul(w,-1.2)),add(mul(v,1.2),mul(w,1.2)),add(mul(v,-1.2),mul(w,1.2))],'#6ba8ff',{a:.22,sh:1,st:'#b3ccff'}));
  arrow(p,[0,0,0],mul(n,1.1),'#ffc533',.02);const A=add(mul(v,.6),mul(w,-.3));p.push(S(A,.05,'#ff6fb5'),S([0,0,0],.05,'#ffffff'));arrow(p,[0,0,0],A,'#5ee08a',.012);
  l.push(lb(mul(n,1.1),'Normal vector n','Perpendicular to every line in the plane.'),lb(A,'Any point P on the plane','(r − a) · n = 0, or ax + by + cz = d with n = (a, b, c).'),lb([0,0,0],'Point A on the plane',''));return {p,l}}};
M.solid={R:1.5,cam:{pitch:.35},ctl:P=>[{k:'k',t:'Solid',opts:P.set.map(x=>x[0]),v:0}],build(t,P){const p=[],l=[],it=P.set[P.k|0],k=it[1],n=28,col='#7aa2ff';let pr;
  if(k==='cyl')pr=[[0,-.8],[.65,-.8],[.65,.8],[0,.8]];else if(k==='cone')pr=[[0,-.8],[.75,-.8],[0,.9]];else if(k==='sph'){pr=[];for(let i=0;i<=14;i++){const a=-PI/2+i*PI/14;pr.push([.9*cos(a),.9*sin(a)])}}
  else if(k==='hemi'){pr=[[0,-.4]];for(let i=0;i<=8;i++){const a=i*PI/16;pr.push([.9*cos(a),-.4+.9*sin(a)])}}
  else if(k==='frus')pr=[[0,-.7],[.8,-.7],[.4,.7],[0,.7]];else if(k==='cap'){pr=[];for(let i=0;i<=6;i++){const a=-PI/2+i*PI/12;pr.push([.5*cos(a),-.6+.5*sin(a)])}for(let i=0;i<=6;i++){const a=i*PI/12;pr.push([.5*cos(a),.6+.5*sin(a)])}}
  else if(k==='toy'){pr=[];for(let i=0;i<=7;i++){const a=-PI/2+i*PI/14;pr.push([.6*cos(a),.6*sin(a)])}pr.push([0,1.0])}
  rev(p,pr,n,col,{a:.75});const rm=Math.max(...pr.map(x=>x[0])),y0=Math.min(...pr.map(x=>x[1])),y1=Math.max(...pr.map(x=>x[1]));
  p.push(L([0,y0,0],[rm,y0,0],'#ffc533',.01),L([0,y0,0],[0,y1,0],'#ff6fb5',.008,{dash:1}));l.push(lb([rm/2,y0,0],'r (radius)',''),lb([0,y1,0],it[0],it[2]));return {p,l}}};

/* ---------- catalogue: class → subject → chapter (folder) → topics ---------- */
const DV=DIR;
const V=(c,l,dirs,b,lp,ang,shape,sd,o)=>Object.assign({c,l,dirs:DV[dirs],b,lp,ang,shape,sd},o||{});
const TP={
 /* chemistry: shapes */
 co2:['CO₂: linear','2 bond pairs, 0 lone pairs','vsepr',V('C','O','lin',[0,1],[],[0,1,'180°'],'Linear','Two double bonds on opposite sides. Bond angle 180°. Non-polar: the two C=O dipoles cancel.',{ord:[2,2],ref:[0,1,0]})],
 bf3:['BF₃: trigonal planar','3 bond pairs, 0 lone pairs','vsepr',V('B','F','tri',[0,1,2],[],[0,1,'120°'],'Trigonal planar','sp² boron. All four atoms in one plane, angles 120°. Boron has only 6 electrons: electron deficient.')],
 ch4:['CH₄: tetrahedral','4 bond pairs, 0 lone pairs','vsepr',V('C','H','tet',[0,1,2,3],[],[1,2,'109.5°'],'Tetrahedral','sp³ carbon. The H atoms sit at the corners of a regular tetrahedron.')],
 nh3:['NH₃: pyramidal','3 bond pairs, 1 lone pair','vsepr',V('N','H','tet',[1,2,3],[0],[1,2,'107°'],'Trigonal pyramidal','The lone pair pushes the N–H bonds closer: 107° instead of 109.5°.')],
 h2o:['H₂O: bent','2 bond pairs, 2 lone pairs','vsepr',V('O','H','tet',[1,2],[0,3],[0,1,'104.5°'],'Bent (V-shape)','Two lone pairs squeeze the angle to 104.5°. Water is polar.')],
 pcl5:['PCl₅: trigonal bipyramidal','5 bond pairs','vsepr',V('P','Cl','tbp',[0,1,2,3,4],[],[0,2,'90°','Axial–equatorial angle 90°; equatorial–equatorial 120°.'],'Trigonal bipyramidal','sp³d. Axial bonds (240 pm) are longer than equatorial (202 pm) because they face more repulsion.',{bl:1.15})],
 sf4:['SF₄: see-saw','4 bond pairs, 1 lone pair','vsepr',V('S','F','tbp',[0,1,3,4],[2],[2,3,'≈ 102°'],'See-saw','The lone pair takes an equatorial position, where it has less repulsion.',{bl:1.1})],
 clf3:['ClF₃: T-shaped','3 bond pairs, 2 lone pairs','vsepr',V('Cl','F','tbp',[0,1,2],[3,4],[0,2,'≈ 87.5°'],'T-shaped','Both lone pairs are equatorial.',{bl:1.1})],
 xef2:['XeF₂: linear','2 bond pairs, 3 lone pairs','vsepr',V('Xe','F','tbp',[0,1],[2,3,4],[0,1,'180°'],'Linear','Three lone pairs around the equator, two F atoms on the axis. sp³d xenon.',{bl:1.15})],
 sf6:['SF₆: octahedral','6 bond pairs','vsepr',V('S','F','oct',[0,1,2,3,4,5],[],[0,4,'90°'],'Octahedral','sp³d². All six S–F bonds are equal and every angle is 90°.')],
 brf5:['BrF₅: square pyramidal','5 bond pairs, 1 lone pair','vsepr',V('Br','F','oct',[0,1,2,3,4],[5],[0,4,'≈ 85°'],'Square pyramidal','The lone pair sits below the square base.')],
 xef4:['XeF₄: square planar','4 bond pairs, 2 lone pairs','vsepr',V('Xe','F','oct',[0,1,2,3],[4,5],[0,2,'90°'],'Square planar','Two lone pairs, one above and one below the plane, as far apart as possible. sp³d² xenon.',{bl:1.15})],
 sp:['sp hybridisation','BeCl₂, C₂H₂','hybrid',{k:'sp',ex:'Linear, 180°: BeCl₂, CO₂, ethyne.'}],
 sp2:['sp² hybridisation','BF₃, C₂H₄','hybrid',{k:'sp2',ex:'Trigonal planar, 120°: BF₃, ethene, benzene.'}],
 sp3:['sp³ hybridisation','CH₄, NH₃, H₂O','hybrid',{k:'sp3',ex:'Tetrahedral, 109.5°: CH₄, ethane, diamond.'}],
 sigpi:['σ and π bonds in ethene','C=C double bond','ethene',{}],
 ethyne:['Ethyne (C₂H₂)','C≡C triple bond','ethene',{tri:1}],
 ethene:['Ethene (C₂H₄)','Planar, C=C','ethene',{}],
 ethane:['Conformations of ethane','Staggered and eclipsed','ethane',{}],
 benzene:['Benzene','Aromatic ring, delocalised π','benzene',{}],
 chair:['Cyclohexane: chair form','Axial and equatorial H','chair',{}],
 methane:['Methane (CH₄)','Simplest hydrocarbon','vsepr',V('C','H','tet',[0,1,2,3],[],[1,2,'109.5°'],'Tetrahedral','Carbon shares its 4 valence electrons with 4 H atoms: 4 single covalent bonds.')],
 water9:['Water (H₂O)','A molecule of a compound','vsepr',V('O','H','tet',[1,2],[0,3],[0,1,'104.5°'],'Bent','Two H atoms and one O atom. Mass ratio H : O = 1 : 8.')],
 co29:['Carbon dioxide (CO₂)','A triatomic molecule','vsepr',V('C','O','lin',[0,1],[],null,'Linear','One carbon atom joined to two oxygen atoms. Mass ratio C : O = 3 : 8.',{ord:[2,2]})],
 nh39:['Ammonia (NH₃)','A molecule with 4 atoms','vsepr',V('N','H','tet',[1,2,3],[0],null,'Pyramidal','One N and three H atoms. Atomicity 4.')],
 s1:['s orbitals','1s and 2s','orbital',{set:['s1','s2']}],
 p3:['p orbitals','pₓ, p_y, p_z','orbital',{set:['px','py','pz']}],
 d5:['d orbitals','All five shapes','orbital',{set:['dxy','dyz','dxz','dx2y2','dz2']}],
 sc:['Simple cubic cell','1 atom per cell','lattice',{k:'sc'}],bcc:['Body-centred cubic','2 atoms per cell','lattice',{k:'bcc'}],fcc:['Face-centred cubic','4 atoms per cell','lattice',{k:'fcc'}],
 nacl:['NaCl structure','Rock salt, 6:6','lattice',{k:'nacl'}],cscl:['CsCl structure','8:8 coordination','lattice',{k:'cscl'}],
 diamond:['Diamond','3D network of sp³ carbon','diamond',{}],graphite:['Graphite','Layers of sp² carbon','graphite',{}],
 coNH3:['[Co(NH₃)₆]³⁺','Octahedral, d²sp³','complex',{m:'Co',g:'oct',lig:['NH3','NH3','NH3','NH3','NH3','NH3'],dirs:[0,1,2,3,4,5],lb:[[[0,0,0],'Co³⁺ (central metal ion)','Coordination number 6. Inner-orbital (d²sp³), low-spin, diamagnetic complex.'],[[1,0,0],'NH₃ ligand','Neutral, unidentate. Donates the lone pair on N.'],[[0,-1.5,0],'Octahedral geometry','Hexaamminecobalt(III) ion.']]}],
 cis:['cis-[Co(NH₃)₄Cl₂]⁺','Geometrical isomer','complex',{m:'Co',g:'oct',lig:['Cl','NH3','Cl','NH3','NH3','NH3'],dirs:[0,1,2,3,4,5],lb:[[[.8,0,.8],'cis isomer','The two Cl⁻ ligands are next to each other (90° apart). Violet colour.'],[[0,0,0],'Co³⁺','']]}],
 trans:['trans-[Co(NH₃)₄Cl₂]⁺','Geometrical isomer','complex',{m:'Co',g:'oct',lig:['NH3','NH3','NH3','NH3','Cl','Cl'],dirs:[0,1,2,3,4,5],lb:[[[0,1.1,0],'trans isomer','The two Cl⁻ ligands are opposite each other (180° apart). Green colour.'],[[0,0,0],'Co³⁺','']]}],
 nico:['[Ni(CO)₄]','Tetrahedral, sp³','complex',{m:'Ni',g:'tet',lig:['CO','CO','CO','CO'],dirs:[0,1,2,3],lb:[[[0,0,0],'Ni(0)','sp³ hybridised. Diamagnetic: the CO ligands pair up the 3d electrons.'],[[0,1.35,0],'CO (carbonyl)','Bonds through carbon; also back-bonding from metal d into CO π* orbitals.']]}],
 nicn:['[Ni(CN)₄]²⁻','Square planar, dsp²','complex',{m:'Ni',g:'oct',lig:['CN','CN','CN','CN'],dirs:[0,1,2,3],lb:[[[0,0,0],'Ni²⁺','dsp² hybridised, square planar, diamagnetic (CN⁻ is a strong field ligand).'],[[1.35,0,0],'CN⁻ ligand','']]}],
 glucose:['Glucose (β-D-glucopyranose)','Ring form of glucose','glucose',{}],
 amino:['Amino acid (alanine)','Building block of proteins','amino',{}],
 dna:['DNA double helix','Watson–Crick model','dna',{}],
 states:['States of matter','Solid, liquid, gas','matter',{}],
 bohrNa:['Bohr model of sodium','2, 8, 1','bohr',{sh:[2,8,1],n:12,nm:'Sodium (Z = 11)'}],
 bohrH:['Bohr model of hydrogen','One electron, n = 1','bohr',{sh:[1],n:0,nm:'Hydrogen (Z = 1)'}],
 bohrC:['Bohr model of carbon','2, 4','bohr',{sh:[2,4],n:6,nm:'Carbon (Z = 6)'}],
 ruth:['Rutherford’s α-scattering','Discovery of the nucleus','rutherford',{}],
 nucleus:['Atomic nucleus','Protons and neutrons','nucleus',{}],
 /* physics */
 sound:['Sound: a longitudinal wave','Compressions and rarefactions','wave',{long:1}],
 kepler:['Kepler’s laws','Elliptical orbits','kepler',{}],
 circ:['Uniform circular motion','Velocity and centripetal acceleration','circular',{}],
 proj:['Projectile motion','Path of a thrown ball','projectile',{}],
 cross:['Vector (cross) product','A × B','cross',{}],
 disc:['Angular velocity','Right-hand rule','disc',{}],
 pend:['Simple pendulum','SHM of a bob','pendulum',{}],
 spring:['Spring–mass system','SHM with a spring','spring',{}],
 trans:['Transverse wave','Crests and troughs','wave',{}],
 stand:['Standing waves on a string','Nodes and antinodes','wave',{stand:1}],
 lens:['Image by a convex lens','Ray diagram in 3D','lens',{}],
 prism:['Dispersion by a prism','White light into VIBGYOR','prism',{}],
 eye:['Human eye','Parts and image formation','eye',{}],
 magnet:['Bar magnet field lines','N to S outside','magnet',{}],
 wire:['Field of a straight wire','Right-hand thumb rule','wire',{}],
 sol:['Solenoid','Field inside and outside','solenoid',{}],
 point:['Field of a point charge','Radial field lines','dipole',{single:1}],
 dipole:['Electric dipole','Field lines from + to −','dipole',{}],
 cap:['Parallel plate capacitor','Uniform field between plates','capacitor',{}],
 helix:['Charge in a magnetic field','Circular and helical paths','helix',{}],
 em:['Electromagnetic wave','E ⟂ B ⟂ direction','emwave',{}],
 ydse:['Interference of waves','Young’s double slit','interf',{}],
 /* biology */
 animal:['Animal cell','Organelles in 3D','animalCell',{}],plant:['Plant cell','Cell wall, vacuole, chloroplasts','plantCell',{}],bact:['Prokaryotic cell (bacterium)','No nuclear membrane','bacterium',{}],
 mito:['Mitochondrion','Powerhouse of the cell','mito',{}],chloro:['Chloroplast','Site of photosynthesis','chloro',{}],
 neuron:['Neuron','Structure and impulse','neuron',{}],phage:['Bacteriophage','A virus of bacteria','phage',{}],flower:['Parts of a flower','Bisexual flower','flower',{}],
 stoma:['Stomata','Opening and closing','stoma',{}],chromo:['Chromosome','Chromatids and centromere','chromosome',{}],mitosis:['Mitosis','Stages of cell division','mitosis',{}],plasmid:['Plasmid vector (pBR322)','Tool of genetic engineering','plasmid',{}],
 /* maths */
 axes:['Coordinate axes and octants','A point in space','axes3',{}],conic:['Conic sections','Cutting a double cone','conic',{}],skew:['Skew lines','Shortest distance','lines3',{}],plane:['Plane and its normal','Vector equation of a plane','plane',{}],
 sol9:['Cones and spheres','Surface area and volume','solid',{set:[['Cone','cone','Curved surface = πrl, volume = ⅓πr²h.'],['Sphere','sph','Surface area = 4πr², volume = ⁴⁄₃πr³.'],['Hemisphere','hemi','Total surface = 3πr², volume = ⅔πr³.']]}],
 sol10:['Combination of solids','Cylinder, capsule, toy','solid',{set:[['Cylinder','cyl','Curved surface = 2πrh, volume = πr²h.'],['Capsule','cap','A cylinder with a hemisphere on each end: add the parts that are on the outside.'],['Toy (cone on hemisphere)','toy','Surface = curved cone + curved hemisphere; volume = ⅓πr²h + ⅔πr³.'],['Frustum of a cone','frus','Volume = ⅓πh(r₁² + r₂² + r₁r₂).']]}]
};
const CAT={
 9:{phy:[['Motion',['circ']],['Gravitation',['kepler']],['Sound',['sound']]],
    chem:[['Matter in Our Surroundings',['states']],['Atoms and Molecules',['water9','co29','nh39']],['Structure of the Atom',['bohrNa','ruth','bohrC']]],
    bio:[['The Fundamental Unit of Life',['animal','plant','bact']],['Tissues',['neuron']]],
    math:[['Surface Areas and Volumes',['sol9']]]},
 10:{phy:[['Light: Reflection and Refraction',['lens']],['The Human Eye and the Colourful World',['eye','prism']],['Magnetic Effects of Electric Current',['magnet','wire','sol']]],
    chem:[['Carbon and its Compounds',['methane','ethene','ethyne','benzene','diamond','graphite']]],
    bio:[['Life Processes',['stoma']],['Control and Coordination',['neuron']],['How do Organisms Reproduce?',['flower']],['Heredity',['chromo']]],
    math:[['Surface Areas and Volumes',['sol10']]]},
 11:{phy:[['Motion in a Plane',['proj','circ']],['System of Particles and Rotational Motion',['cross','disc']],['Gravitation',['kepler']],['Oscillations',['pend','spring']],['Waves',['trans','sound','stand']]],
    chem:[['Structure of Atom',['s1','p3','d5','bohrH']],['Chemical Bonding and Molecular Structure',['co2','bf3','ch4','nh3','h2o','pcl5','sf4','clf3','xef2','sf6','brf5','xef4','sp','sp2','sp3','sigpi']],['Hydrocarbons',['ethane','ethene','ethyne','benzene','chair']]],
    bio:[['Biological Classification',['bact','phage']],['Morphology of Flowering Plants',['flower']],['Cell: The Unit of Life',['animal','plant','bact','mito','chloro']],['Biomolecules',['amino','glucose']],['Cell Cycle and Cell Division',['chromo','mitosis']],['Neural Control and Coordination',['neuron']]],
    math:[['Introduction to Three Dimensional Geometry',['axes']],['Conic Sections',['conic']]]},
 12:{phy:[['Electric Charges and Fields',['point','dipole']],['Electrostatic Potential and Capacitance',['cap']],['Moving Charges and Magnetism',['helix','wire','sol']],['Magnetism and Matter',['magnet']],['Electromagnetic Waves',['em']],['Ray Optics and Optical Instruments',['lens','prism']],['Wave Optics',['ydse']],['Atoms',['ruth','bohrH']],['Nuclei',['nucleus']]],
    chem:[['Solid State',['sc','bcc','fcc','nacl','cscl']],['The d- and f-Block Elements',['d5']],['Coordination Compounds',['coNH3','cis','trans','nico','nicn']],['Biomolecules',['glucose','amino','dna']]],
    bio:[['Sexual Reproduction in Flowering Plants',['flower']],['Molecular Basis of Inheritance',['dna','chromo']],['Biotechnology: Principles and Processes',['plasmid','bact']]],
    math:[['Vector Algebra',['cross']],['Three Dimensional Geometry',['skew','plane','axes']]]}};
const SUBJ={phy:['Physics','#38bdf8'],chem:['Chemistry','#a78bfa'],bio:['Biology','#34d399'],math:['Maths','#fbbf24']};
window.__L3M={M,TP,CAT,SUBJ,v:1};
})();
