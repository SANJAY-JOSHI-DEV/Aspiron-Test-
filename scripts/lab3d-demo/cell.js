import * as T from 'three';
import {PARTS} from './data.js';
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647},rr=(a,b)=>a+(b-a)*rnd();
const V=(x,y,z)=>new T.Vector3(x,y,z);
function bumpTex(n,sz,k){const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle='#808080';x.fillRect(0,0,256,256);
  for(let i=0;i<n;i++){const X=rnd()*256,Y=rnd()*256,r=rr(sz*.5,sz);for(const a of[-256,0,256])for(const b of[-256,0,256]){const g=x.createRadialGradient(X+a,Y+b,0,X+a,Y+b,r);g.addColorStop(0,`rgba(255,255,255,${k})`);g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(X+a-r,Y+b-r,r*2,r*2)}}
  const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;return t}
export function buildCell(){
  const root=new T.Group(),P={};
  const col=Object.fromEntries(PARTS.map(p=>[p[0],p[3]]));
  const fine=bumpTex(900,7,.55),soft=bumpTex(160,26,.6);fine.repeat.set(5,3);soft.repeat.set(2,1.4);
  const mat=(c,o)=>new T.MeshPhysicalMaterial(Object.assign({color:c,roughness:.42,clearcoat:.55,clearcoatRoughness:.35,sheen:.3,sheenColor:new T.Color(c).lerp(new T.Color('#fff'),.6),bumpMap:soft,bumpScale:1.2,side:T.DoubleSide},o));
  const tint=(c,k)=>'#'+new T.Color(c).lerp(new T.Color(k<0?'#201030':'#fff'),Math.abs(k)).getHexString();
  const part=(k,pos,anchor)=>{const g=new T.Group();g.position.copy(pos||V(0,0,0));g.userData={k,home:g.position.clone(),anchor:anchor||V(0,0,0)};root.add(g);P[k]=g;return g};
  const add=(g,geo,m,p,r)=>{const o=new T.Mesh(geo,m);if(p)o.position.copy(p);if(r)o.rotation.set(...r);o.castShadow=o.receiveShadow=true;g.add(o);return o};

  /* membrane: a bowl whose opening the Cut tool moves */
  const mem=part('mem',V(0,0,0),V(-2.35,-1.75,.4)),R=3,Ri=2.86;
  const mo=mat(col.mem,{bumpMap:fine,bumpScale:2.2,roughness:.5}),mi=mat(tint(col.mem,.45),{bumpMap:soft,roughness:.6,clearcoat:.2}),mr=mat(tint(col.mem,.18),{bumpMap:null}),mr2=mat(tint(col.mem,.6),{bumpMap:null});
  const shell=[add(mem,new T.BufferGeometry(),mo),add(mem,new T.BufferGeometry(),mi),add(mem,new T.BufferGeometry(),mr),add(mem,new T.BufferGeometry(),mr2),add(mem,new T.BufferGeometry(),mr)];shell[1].castShadow=false;
  const cut=d=>{const f=Math.max(-.5,Math.min(.985,d)),z=f*R,th=Math.acos(f),ro=Math.sqrt(R*R-z*z),th2=Math.acos(Math.min(1,z/Ri)),ri=Math.sqrt(Math.max(.0001,Ri*Ri-z*z));
    const bowl=(r,t)=>new T.SphereGeometry(r,96,64,0,Math.PI*2,t,Math.PI-t).rotateX(Math.PI/2);
    const ring=(a,b)=>new T.RingGeometry(a,b,120,1).translate(0,0,z);const w=(ro-ri)/3;
    mem.userData.anchor.set(-ro*.56,-ro*.8,z);[bowl(R,th),bowl(Ri,th2),ring(ro-w,ro),ring(ri+w,ro-w),ring(ri,ri+w)].forEach((g,i)=>{shell[i].geometry.dispose();shell[i].geometry=g})};

  /* nucleus, cut open to show chromatin and nucleolus */
  const np=V(-.62,.42,-.25),nuc=part('nuc',np,V(-.55,.72,.35)),nr=1.12,open=.30*Math.PI;
  const cap=(r,t)=>new T.SphereGeometry(r,72,48,0,Math.PI*2,t,Math.PI-t).rotateX(Math.PI/2);
  const tilt=[-.12,.2,0];const nh=new T.Group();nh.rotation.set(...tilt);nuc.add(nh);
  const nm=mat(col.nuc,{bumpMap:soft}),nl=mat(tint(col.nuc,.45),{roughness:.65,clearcoat:.1});
  add(nh,cap(nr,open),nm);add(nh,cap(nr*.93,open*1.02),nl);
  add(nh,new T.TorusGeometry(nr*.965*Math.sin(open),.045,16,90),mat(tint(col.nuc,.25),{bumpMap:null}),V(0,0,nr*.965*Math.cos(open)));
  {const g=new T.TorusGeometry(.05,.02,8,16),im=new T.InstancedMesh(g,mat(tint(col.nuc,-.35),{bumpMap:null}),110),m=new T.Matrix4(),q=new T.Quaternion();let n=0;for(let i=0;i<150&&n<110;i++){const z=1-2*(i+.5)/150,a=i*2.39996,s=Math.sqrt(1-z*z),d=V(s*Math.cos(a),s*Math.sin(a),z);if(z>Math.cos(open)-.06)continue;q.setFromUnitVectors(V(0,0,1),d);m.compose(d.clone().multiplyScalar(nr+.004),q,V(1,1,1));im.setMatrixAt(n++,m)}im.count=n;nh.add(im)}
  const chm=mat(tint(col.nuc,.12),{bumpMap:null,roughness:.55});
  for(let k=0;k<9;k++){const pts=[];let p=V(rr(-.6,.6),rr(-.6,.6),rr(-.5,.1));for(let i=0;i<16;i++){p=p.clone().add(V(rr(-.3,.3),rr(-.3,.3),rr(-.2,.2)));if(p.length()>.82)p.setLength(.75);if(p.z>.42)p.z=.4;pts.push(p)}add(nh,new T.TubeGeometry(new T.CatmullRomCurve3(pts),110,.032,7),chm)}
  const nol=part('nol',np.clone().add(V(.18,-.1,.12)),V(0,0,.3));{const g=new T.SphereGeometry(.36,64,48),a=g.attributes.position;for(let i=0;i<a.count;i++){const p=V().fromBufferAttribute(a,i),n=1+.09*Math.sin(p.x*21)*Math.sin(p.y*19+1)*Math.sin(p.z*23+2);p.multiplyScalar(n);a.setXYZ(i,p.x,p.y,p.z)}g.computeVertexNormals();add(nol,g,mat(col.nol,{bumpMap:null,roughness:.5}))}

  /* curved, rounded slab: used for the rough ER and the Golgi sacs */
  const band=(r,a0,a1,w,dep,wave,ph)=>{const n=56,o=[],q=[];for(let i=0;i<=n;i++){const t=i/n,a=a0+(a1-a0)*t,rad=r+wave*Math.sin(t*15+ph),e=w*(.55+.45*Math.min(1,Math.sin(Math.PI*t)*5))+(t<.05||t>.95?w*.35:0);o.push([Math.cos(a)*(rad+e),Math.sin(a)*(rad+e)]);q.unshift([Math.cos(a)*(rad-e),Math.sin(a)*(rad-e)])}
    const s=new T.Shape(o.concat(q).map(p=>new T.Vector2(...p)));return new T.ExtrudeGeometry(s,{depth:dep,bevelEnabled:true,bevelSize:.035,bevelThickness:.05,bevelSegments:4,curveSegments:4,steps:1}).translate(0,0,-dep/2)};
  const rer=part('rer',np.clone(),V(1.35,-.78,.42)),em=mat(col.rer,{bumpMap:null}),rp=[];
  [[1.3,-1.75,.42,1.15],[1.5,-1.9,.3,1.05],[1.7,-1.72,.12,.95],[1.9,-1.5,-.12,.8]].forEach(([r,a,b,d],k)=>{add(rer,band(r,a,b,.034,d,.035,k*1.7),em);
    for(let i=0;i<120;i++){const t=rnd(),an=a+(b-a)*t,rad=r+.035*Math.sin(t*15+k*1.7)+(rnd()<.6?.085:-.085);rp.push(V(Math.cos(an)*rad,Math.sin(an)*rad,rr(-d/2,d/2+.03)))}for(let i=0;i<34;i++){const t=(i+.5)/34,an=a+(b-a)*t,rad=r+.035*Math.sin(t*15+k*1.7);rp.push(V(Math.cos(an)*rad,Math.sin(an)*rad,d/2+.06))}});
  const grains=(g,pts,s,c)=>{const im=new T.InstancedMesh(new T.IcosahedronGeometry(s,2),mat(c,{bumpMap:null,roughness:.5}),pts.length),m=new T.Matrix4();pts.forEach((p,i)=>im.setMatrixAt(i,m.makeTranslation(p.x,p.y,p.z)));im.castShadow=true;g.add(im)};
  grains(rer,rp,.034,tint(col.rib,.05));

  /* smooth ER: a branching net of tubes */
  const ser=part('ser',V(-1.75,-.95,-.05),V(-.1,-.1,.3)),sm=mat(col.ser,{bumpMap:null}),nd=[];
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)nd.push(V((i-1.5)*.37+rr(-.09,.09)+(j%2?.12:0),(j-1.5)*.32+rr(-.07,.07)+ (i-1.5)*-.12,rr(-.3,.32)));
  nd.forEach((a,i)=>{add(ser,new T.SphereGeometry(.088,18,14),sm,a);nd.slice(i+1).map(b=>[a.distanceTo(b),b]).filter(x=>x[0]<.6).slice(0,3).forEach(([,b])=>{const m=a.clone().lerp(b,.5).add(V(rr(-.08,.08),rr(-.08,.08),rr(-.08,.08)));add(ser,new T.TubeGeometry(new T.CatmullRomCurve3([a,m,b]),16,.062,12),sm)})});

  /* Golgi */
  const gol=part('gol',V(1.55,-1.32,.15),V(.12,.05,.5)),gh=new T.Group();gh.rotation.set(.15,-.2,.75);gol.add(gh);
  [[.75,.95,.75],[.9,1.02,.86],[1.05,.96,.9],[1.2,.84,.82],[1.35,.66,.66]].forEach(([r,h,d],k)=>add(gh,band(r,-h*.62,h*.62,.042,d,.012,k),mat(tint(col.gol,(k-2)*.12),{bumpMap:null}),V(-1.05,0,0)));
  for(let i=0;i<16;i++){const s=i%2?1:-1;add(gh,new T.SphereGeometry(rr(.055,.1),18,14),mat(tint(col.gol,.25),{bumpMap:null}),V(rr(-.45,.6),s*rr(.62,.86),rr(-.3,.4)))}

  /* mitochondria, each opened to show cristae */
  const mit=part('mit',V(0,0,0),V(1.72,1.42,.45));
  const mito=(pos,rot,s)=>{const g=new T.Group();g.position.copy(pos);g.rotation.set(...rot);g.scale.setScalar(s);mit.add(g);const r=.34,L=.46;
    const prof=q=>{const a=[];for(let i=0;i<=14;i++){const t=-Math.PI/2+i*Math.PI/28;a.push(new T.Vector2(Math.max(.0001,q*Math.cos(t)),-L+q*Math.sin(t)))}for(let i=0;i<=14;i++){const t=i*Math.PI/28;a.push(new T.Vector2(Math.max(.0001,q*Math.cos(t)),L+q*Math.sin(t)))}return a};
    const lath=q=>new T.LatheGeometry(prof(q),40,Math.PI/2,Math.PI);
    add(g,lath(r),mat(col.mit,{bumpMap:null}));add(g,lath(r*.86),mat(tint(col.mit,.5),{bumpMap:null}));
    const st=q=>{const x=new T.Shape();x.absarc(0,L,q,0,Math.PI);x.absarc(0,-L,q,Math.PI,Math.PI*2);x.closePath();return x};
    const rim=st(r);rim.holes.push(st(r*.86));add(g,new T.ShapeGeometry(rim,24),mat(tint(col.mit,.12),{bumpMap:null}),V(0,0,.002));
    add(g,new T.ShapeGeometry(st(r*.86),24),mat(tint(col.mit,.62),{bumpMap:null,roughness:.7}),V(0,0,-.16));
    const cm=mat(tint(col.mit,-.08),{bumpMap:null});for(let i=0;i<9;i++){const y=-.56+i*.14,sg=i%2?1:-1,hw=Math.sqrt(Math.max(.01,(r*.86)**2-Math.max(0,Math.abs(y)-L)**2)),len=hw*1.45,x=new T.Shape(),h=.027;x.moveTo(0,-h);x.lineTo(len-h,-h);x.absarc(len-h,0,h,-Math.PI/2,Math.PI/2);x.lineTo(0,h);x.closePath();
      const e=new T.ExtrudeGeometry(x,{depth:.17,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:3});add(g,e,cm,V(-sg*hw,y,-.17),sg<0?[0,Math.PI,0]:[0,0,0]).position.z=sg<0?0:-.17}};
  mito(V(1.62,1.25,.1),[-.1,-.15,-1.05],1);mito(V(-.55,-1.95,.15),[.12,.1,1.35],.95);mito(V(2.25,.05,-.25),[0,-.3,.25],.82);mito(V(-2.2,.85,0),[0,.3,-.3],.82);

  const lys=part('lys',V(0,0,0),V(.55,2.15,.3)),lm=mat(col.lys,{bumpMap:soft,bumpScale:2});[[.55,2.0,.05,.23],[1.0,-2.15,.1,.2],[-1.75,1.75,-.1,.2],[2.3,-.75,.2,.16]].forEach(([x,y,z,r])=>add(lys,new T.SphereGeometry(r,36,28),lm,V(x,y,z)));
  const rib=part('rib',V(0,0,0),V(.12,-1.62,.6)),fp=[V(.12,-1.62,.6)];while(fp.length<190){const p=V(rr(-2.6,2.6),rr(-2.6,2.6),rr(-1.2,.75));if(p.length()<2.6&&p.distanceTo(np)>2.1||(p.length()<2.6&&p.x<-.4&&p.distanceTo(np)>1.25))fp.push(p)}grains(rib,fp,.036,col.rib);
  const cen=part('cen',V(.62,1.3,.5),V(0,.05,.2)),cm=mat(col.cen,{bumpMap:null});[[0,0,0,[.25,0,.5]],[.32,-.2,.1,[1.35,.2,-.6]]].forEach(([x,y,z,r])=>{const g=new T.Group();g.position.set(x,y,z);g.rotation.set(...r);cen.add(g);for(let i=0;i<9;i++)for(let k=0;k<3;k++){const a=i*Math.PI*2/9+k*.2,q=.13+k*.028;add(g,new T.CylinderGeometry(.017,.017,.42,10),cm,V(q*Math.cos(a),0,q*Math.sin(a)))}});
  const vac=part('vac',V(-1.3,2.05,.0),V(0,0,.2));add(vac,new T.SphereGeometry(.34,40,30),mat(col.vac,{bumpMap:null,transparent:true,opacity:.72,roughness:.12,clearcoat:1,side:T.FrontSide}));
  const cyt=part('cyt',V(0,0,0),V(.05,2.62,-.35)),fm=mat(col.cyt,{bumpMap:null,roughness:.7});for(let i=0;i<20;i++){const a=i*.314+rr(-.1,.1),b=a+rr(1.4,2.4),z=rr(-1.5,-.5),q=2.62;add(cyt,new T.TubeGeometry(new T.CatmullRomCurve3([V(q*Math.cos(a),q*Math.sin(a),-.35),V(rr(-.6,.6),rr(-.6,.6),z-.6),V(q*Math.cos(b),q*Math.sin(b),-.35)]),40,.02,7),fm)}
  root.scale.set(1.08,.94,1);
  for(const k in P){P[k].traverse(o=>{if(o.isMesh){o.userData.k=k;o.material=o.material.clone();const m=o.material;m.userData={op:m.opacity,tr:m.transparent}}})}
  const dirs={mem:V(0,0,-.55),nuc:V(-.42,.3,.1),nol:V(-.2,.05,1.15),rer:V(.35,-.2,.55),ser:V(-.75,-.4,.2),gol:V(.85,-.7,.3),mit:V(0,0,.95),lys:V(0,.0,1.35),rib:V(0,0,.2),cen:V(.35,.75,.7),vac:V(-.45,.75,.3),cyt:V(0,0,-.2)};
  return {root,P,cut,spread(f){for(const k in P)P[k].position.copy(P[k].userData.home).addScaledVector(dirs[k],f*1.5)}};
}
