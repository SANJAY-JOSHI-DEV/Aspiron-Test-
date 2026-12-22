/* The 3D picture behind the landing page and the sign-in screen (app29.js starts it, only for people who are not signed in).
   One stage, one timeline. P runs from 0 to 7, one unit per section; every object's place is worked out from P,
   so scrolling back and forth always gives the same picture. No server calls: only the image files in landing/img.
   This is the source. The site loads landing/scene.min.js: build it again after a change (landing/README.md). */
import * as T from 'three';
import {SVGLoader} from 'three/examples/jsm/loaders/SVGLoader.js';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {Pass} from 'three/examples/jsm/postprocessing/Pass.js';
import {ShaderPass} from 'three/examples/jsm/postprocessing/ShaderPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
/* host: the fixed box the canvas goes into. UI: the state object of app29.js (LP3). Resolves when the first picture is up. */
export async function start(host,UI){
const RM=!!UI.still,coarse=matchMedia('(pointer:coarse)').matches,IMG=UI.img,V=UI.v;
const cv=document.createElement('canvas');cv.id='lp3c';host.appendChild(cv);
let dead=false,W=1,H=1,port=false,short=false;const off=[],on=(o,e,f,q)=>{o.addEventListener(e,f,q);off.push(()=>o.removeEventListener(e,f,q))};
const shape=()=>{const w=host.clientWidth||innerWidth,h=host.clientHeight||innerHeight;port=w/h<1.02||w<=560;short=!port&&h<=520;return[w,h]};shape();
const small=()=>port,isLight=()=>document.documentElement.dataset.theme!=='dark',tick=()=>new Promise(r=>setTimeout(r));
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),seg=(x,a,b)=>cl((x-a)/(b-a)),sm=t=>t*t*(3-2*t),io=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2,out=t=>1-Math.pow(1-t,4),mix=(a,b,t)=>a+(b-a)*t;
const bump=(p,a,b,c,d)=>sm(seg(p,a,b))*(1-sm(seg(p,c,d)));
const FLOOR=-3;
const R=new T.WebGLRenderer({canvas:cv,antialias:false,alpha:false,stencil:false,depth:false,powerPreference:'high-performance'});R.toneMapping=T.NoToneMapping;R.autoClear=false;
const S=new T.Scene(),stage=new T.Group(),BG=new T.Scene(),FL=new T.Scene();S.add(stage);S.fog=new T.Fog('#070709',14,30);
const cam=new T.PerspectiveCamera(30,1,.1,90);

/* ---------- light: one studio for dark, one for light ---------- */
function studio(light){const e=new T.Scene(),box=(w,h,x,y,z,c,i)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(i),side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);e.add(m);return m};
 const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,128,128);(light?[[0,'#fff'],[.5,'#e9e4da'],[1,'#6f6a62']]:[[0,'#fff'],[.42,'#c9b797'],[.7,'#4a4034'],[1,'#15120f']]).forEach(([o,k])=>g.addColorStop(o,k));x.fillStyle=g;x.fillRect(0,0,128,128);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
 const p=box(17,13,0,2,11.5,'#fff',light?1.15:1.35);p.material.map=t;
 if(light){e.background=new T.Color('#b9b6b0');box(12,5,0,9,2,'#fff',5);box(2,11,-9,2,3,'#fff',4);box(1.2,11,-7,2,6,'#141414',1);box(1.4,11,9,2,1,'#fff',4);box(1.2,11,7.5,2,5,'#1a1814',1);box(16,2,0,-6,6,'#4c4740',1);box(6,6,0,2,-10,'#fff',2)}
 else{e.background=new T.Color('#050506');box(9,3,0,9,2,'#fff6e6',9);box(1.6,11,-9,2,3,'#fff',9);box(1.1,11,9,2,1,'#ffe2b0',10);box(8,1,2,3,10,'#fff',3);box(5,5,-6,4,-9,'#8fa3ff',2.2);box(14,.5,0,-3,9,'#ffd9a0',1.4)}
 const g2=new T.PMREMGenerator(R),r=g2.fromScene(e,.025).texture;g2.dispose();e.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});t.dispose();return r}
const ENV=[];ENV[isLight()?1:0]=studio(isLight());await tick();if(dead)return;
const key=new T.DirectionalLight('#fff1dc',1.1);key.position.set(-5,7,7);const rim=new T.DirectionalLight('#9fb0ff',1);rim.position.set(6,4,-7);const cur=new T.PointLight('#fff0da',8,16,1.4);S.add(key,rim,cur);
const phys=(c,m,r,o)=>new T.MeshPhysicalMaterial({color:c,metalness:m,roughness:r,...o});
const gold=phys('#f0c067',1,.2,{clearcoat:.35,clearcoatRoughness:.2,envMapIntensity:1.3}),goldD=phys('#f0c067',1,.26,{envMapIntensity:1.3,side:T.DoubleSide});
const ivory=phys('#f6f3ec',0,.3,{clearcoat:1,clearcoatRoughness:.1}),pearl=phys('#f6f3ec',0,.28,{clearcoat:1,clearcoatRoughness:.1}),steel=phys('#8b8a8f',1,.27),black=phys('#0c0c0f',.4,.16,{clearcoat:1}),dark=phys('#141418',.75,.24,{clearcoat:1});
const glow=(c,i)=>new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(i)});

/* ---------- screens: small image files, loaded once, kept by the browser ---------- */
const TX={},upq=[],blank=new T.DataTexture(new Uint8Array([20,20,24,255]),1,1);blank.needsUpdate=true;
function shot(n){const k=(isLight()?'light-':'dark-')+n;let x=TX[k];if(!x){x=TX[k]={t:blank};const im=new Image();im.decoding='async';im.src=IMG+k+'.webp?v='+V;
 im.decode().then(()=>{if(dead)return;const t=new T.Texture(im);t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(coarse?4:8,R.capabilities.getMaxAnisotropy());t.needsUpdate=true;upq.push([x,t]);wake()}).catch(()=>{})}return x.t}
/* one picture per frame goes to the graphics chip, so a new screen never makes the scroll stop */
function upload(){const q=upq.shift();if(q){R.initTexture(q[1]);q[0].t=q[1]}}

/* ---------- logo ---------- */
const logo=new T.Group(),LP=[];{const seenD=[[-3.2,-1.4,4,1.5,-1.2],[1.6,-2.2,-5,-.8,1.4],[-1.4,3.2,2,1.6,1.1],[2.6,1.2,6,-1.2,2],[-4,1,5,2.4,.6],[4.2,3,3,1,3.6]];
 [['bSw',.62,-.05],['bA',.62,0],['bCap',.72,.12],['bArc',.7,.2],['bTas',.5,.32],['bSt',.42,.3]].forEach(([id,d,z],n)=>{const el=document.getElementById(id);if(!el)return;const G=new T.Group(),geos=[];
  const raw=el.outerHTML.replace(/currentColor/g,'#ffffff').replace(/url\([^)]*\)/g,'#e2a84a');let isI=false;
  for(const p of new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg">${raw}</svg>`).paths){const f=(p.userData.style.fill||'').toLowerCase();if(f==='none')continue;isI=/fff/.test(f);for(const s of SVGLoader.createShapes(p)){geos.push(new T.ExtrudeGeometry(s,{depth:d*100,bevelEnabled:true,bevelThickness:5,bevelSize:2.6,bevelOffset:-1.6,bevelSegments:coarse?4:6,curveSegments:coarse?12:18}))}}
  if(!geos.length)return;const bb=new T.Box3();geos.forEach(g=>{g.computeBoundingBox();bb.union(g.boundingBox)});const c=bb.getCenter(new T.Vector3());geos.forEach(g=>{g.translate(-c.x,-c.y,-c.z);G.add(new T.Mesh(g,isI?ivory:gold))});
  G.userData={id,x:c.x,y:c.y,z:z*100+c.z-d*50,e:seenD[n],geos,mat:isI?ivory:gold};logo.add(G);LP.push(G)});
 const k=4.5/465;logo.scale.set(k,-k,k)}
const logoH=new T.Group();logoH.add(logo);logo.position.set(-540*4.5/465,567*4.5/465+.42,0);stage.add(logoH);
/* ASPIRON, standing under the mark: one mesh per letter */
const word=new T.Group(),LT=[];{const w=document.getElementById('bWord'),k=4.7/954.5;if(w)for(const p of new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg">${w.outerHTML.replace(/currentColor/g,'#ffffff').replace(/url\([^)]*\)/g,'#ffffff')}</svg>`).paths)for(const s of SVGLoader.createShapes(p)){const g=new T.ExtrudeGeometry(s,{depth:46,bevelEnabled:true,bevelThickness:3,bevelSize:1.6,bevelOffset:-1,bevelSegments:3,curveSegments:10});g.computeBoundingBox();const c=g.boundingBox.getCenter(new T.Vector3());g.translate(-c.x,-c.y,-c.z);const m=new T.Mesh(g,ivory);m.userData={x:c.x,y:c.y};LT.push(m);word.add(m)}
 word.scale.set(k,-k,k);word.position.set(-540.2*k,886.3*k-2.56,.1);logoH.add(word)}
function explode(e){const a=e*e*(3-2*e);LP.forEach(g=>{const u=g.userData,d=u.e;g.position.set(u.x+d[0]*165*a,u.y-d[1]*150*a,u.z+d[2]*190*a);g.rotation.set(d[3]*a*1.5,d[4]*a*1.5,d[3]*a)});LT.forEach((m,i)=>{const s=i-(LT.length-1)/2,u=m.userData,b=out(cl(e*1.25));m.position.set(u.x+s*170*b,u.y+(i%2?-260:200)*b,(i%3-1)*420*b+160*b);m.rotation.set(s*.5*b,s*.7*b,(i%2?1:-1)*b)});logoH.visible=e<.995}

/* ---------- phones ---------- */
const PW=2.5,IW=2.38,IH=IW*888/390,PH=IH+.12,U=IW/390;
const rs=(w,h,r)=>{const s=new T.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.absarc(x+w-r,y+r,r,-Math.PI/2,0);s.lineTo(x+w,y+h-r);s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);s.lineTo(x+r,y+h);s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI);s.lineTo(x,y+r);s.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5);return s};
const bodyG=new T.ExtrudeGeometry(rs(PW,PH,.4),{depth:.16,bevelEnabled:true,bevelThickness:.045,bevelSize:.045,bevelSegments:5,curveSegments:18});bodyG.translate(0,0,-.08);
const faceG=new T.ShapeGeometry(rs(PW+.02,PH+.02,.4),18),scrG=new T.ShapeGeometry(rs(IW,IH,.35),18),btnG=[.7,.42,.2].map(h=>new RoundedBoxGeometry(.05,h,.09,2,.02));
const uvBox=(g,x0,y0,w,h)=>{const p=g.attributes.position,u=g.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,(p.getX(i)+x0)/w+.5,(p.getY(i)+y0)/h+.5)};uvBox(scrG,0,0,IW,IH);
const plain=g=>{const q=g.index?g.toNonIndexed():g;for(const k in q.attributes)if(!['position','normal','uv'].includes(k))q.deleteAttribute(k);return q};
const at=(g,x,y,z)=>plain(g).clone().translate(x,y,z),disc=(r,h,n)=>{const g=new T.CylinderGeometry(r,r,h,n);g.rotateX(Math.PI/2);return g};
/* polished edge around the glass, antenna lines, speaker, side keys, three lenses with rings and a flash */
const lip=(()=>{const s=rs(PW+.075,PH+.075,.43);s.holes.push(new T.Path(rs(PW-.012,PH-.012,.39).getPoints(18)));const g=new T.ExtrudeGeometry(s,{depth:.012,bevelEnabled:true,bevelThickness:.012,bevelSize:.01,bevelSegments:2,curveSegments:18});g.translate(0,0,.112);return g})();
const LENS=[[.78,2.24],[.78,1.54],[.16,1.89]];
const frameG=mergeGeometries([plain(bodyG),plain(lip),...[[1.3,.8,0],[-1.3,1.1,1],[-1.3,.5,1],[-1.3,1.62,2]].map(([x,y,i])=>at(btnG[i],x,y,0)),...LENS.map(([x,y])=>at(disc(.28,.08,36),x,y,-.155)),at(disc(.085,.05,20),.2,2.36,-.15)]);
const backG=plain(faceG).clone();backG.rotateY(Math.PI);backG.translate(0,0,-.127);const plate=plain(new RoundedBoxGeometry(1.32,1.42,.07,4,.03)).clone().translate(.47,1.89,-.13);
const bandG=[[1.262,1.95],[1.262,-1.95],[-1.262,2.15],[-1.262,-1.95]].map(([x,y])=>at(new T.BoxGeometry(.066,.028,.2),x,y,0));
const blackG=mergeGeometries([at(faceG,0,0,.127),backG,plate,...LENS.map(([x,y])=>at(disc(.205,.1,32),x,y,-.158)),...bandG]);
/* light that slides over the glass as the phone turns */
const glassM=()=>new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{o:{value:0},k:{value:.1}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 u;uniform float o,k;void main(){float d=u.x+u.y*.55-o;float a=smoothstep(.0,.015,d)*smoothstep(.34,.3,d)*.7+smoothstep(.4,.41,d)*smoothstep(.5,.49,d)*.5;gl_FragColor=vec4(vec3(1.,.98,.94)*a*k,1.);}'});
function phone(full){const g=new T.Group(),m=new T.Mesh(scrG,new T.MeshBasicMaterial({map:blank}));m.position.z=.131;g.add(new T.Mesh(frameG,steel),new T.Mesh(blackG,black),m);
 if(full){const gl=new T.Mesh(scrG,glassM());gl.position.z=.136;g.add(gl);g.userData.gl=gl.material.uniforms;
  const b=new T.Group(),k=1.15/465;[gold,pearl].forEach(M=>{const l=LP.filter(p=>(p.userData.mat===gold)===(M===gold)).flatMap(p=>p.userData.geos.map(q=>at(q,p.userData.x-540,p.userData.y-567,0)));if(l.length){const x=new T.Mesh(mergeGeometries(l),M);x.scale.z=.1;b.add(x)}});b.scale.set(k,-k,k);b.rotation.y=Math.PI;b.position.set(0,-.35,-.14);g.add(b)}
 g.children.forEach(c=>{c.updateMatrix();c.matrixAutoUpdate=false});g.userData.s=m.material;g.userData.scr=m;return g}
await tick();if(dead)return;
const P1=phone(true);stage.add(P1);const ring=[P1];for(let i=1;i<UI.F.length;i++){const p=phone(false);p.visible=false;stage.add(p);ring.push(p)}

/* cards that lift off the glass: [x, y, width, height, how far, drift] in screenshot points */
const cardM=phys('#1c1c21',.2,.4),shT=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.filter='blur(12px)';x.fillStyle='#000';x.beginPath();x.roundRect(26,26,76,76,14);x.fill();return new T.CanvasTexture(c)})();
function cards(list){return list.map(([x,y,w,h,z,dx,dy,ry])=>{y+=44;const g=new T.Group(),W=w*U,H=h*U,sh=rs(W,H,Math.min(.12,H/3)),cx=(x+w/2-195)*U,cy=(444-y-h/2)*U,f=new T.ShapeGeometry(sh,8);uvBox(f,cx,cy,IW,IH);const b=new T.ExtrudeGeometry(sh,{depth:.03,bevelEnabled:false,curveSegments:8});b.translate(0,0,-.034);
  const m=new T.Mesh(f,new T.MeshBasicMaterial({map:blank}));g.add(m,new T.Mesh(b,cardM));const s=new T.Mesh(new T.PlaneGeometry(W*1.68,H*1.68),new T.MeshBasicMaterial({map:shT,transparent:true,depthWrite:false,opacity:.5}));s.position.z=-.06;g.add(s);P1.add(g);g.userData={cx,cy,z,dx,dy,ry,m:m.material,s};return g})}
let dim=0;const C1=cards([[14,70,362,134,.55,.0,.12,0],[18,256,84,86,1.25,-.5,.05,.25],[107,256,84,86,.9,-.12,-.08,.1],[196,256,84,86,1.1,.16,.06,-.1],[285,256,84,86,1.45,.55,-.04,-.25],[17,368,356,100,.75,.1,-.12,0]]);
const C3=cards([[17,151,356,152,.6,0,.14,0],[17,415,172,113,1.35,-.5,.08,.2],[201,415,172,113,1,.42,.16,-.18],[17,541,172,112,.85,-.34,-.12,.14],[201,541,172,112,1.5,.6,-.14,-.24]]);
function pop(C,a,t,tex){C.forEach((g,i)=>{const u=g.userData,k=out(cl(a*1.35-i*.06));g.visible=k>.003;if(!g.visible)return;const fl=Math.sin(t*1.1+i*1.7)*.03*k;g.position.set(u.cx+u.dx*k,u.cy+u.dy*k+fl,.14+u.z*k);g.rotation.y=u.ry*k;g.scale.setScalar(1+.1*k);u.m.map=tex;u.m.color.setScalar(mix(1.3,1,th));u.s.material.opacity=.5*k})}

/* ---------- a gold ribbon that winds around the phone ---------- */
const RN=360;const ribbon=(()=>{const p=[],ix=[];for(let i=0;i<=RN;i++){const u=i/RN,a=u*Math.PI*2*2.6-.6,r=2.35+Math.sin(u*Math.PI)*.55,x=Math.cos(a)*r,z=Math.sin(a)*r,y=mix(-2.95,3.7,u)+Math.sin(a*.5)*.25,w=.11*Math.sin(Math.PI*cl(u*1.02))+.012;p.push(x*1.0,y-w,z,x*.985,y+w,z*.985);if(i<RN){const k=i*2;ix.push(k,k+1,k+2,k+1,k+3,k+2)}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();const m=new T.Mesh(g,goldD);m.frustumCulled=false;stage.add(m);return m})();

/* ---------- 3D Lab models, rising out of the lying phone ---------- */
const lab=new T.Group();lab.position.set(0,-2.55,.2);stage.add(lab);const dna=new T.Group(),atom=new T.Group(),el=[];lab.add(dna,atom);
{const n=30,sp=new T.SphereGeometry(.115,24,16),ro=new T.CylinderGeometry(.026,.026,1,10);ro.rotateZ(Math.PI/2);const A=new T.InstancedMesh(sp,pearl,n),B=new T.InstancedMesh(sp,gold,n),C=new T.InstancedMesh(ro,pearl,n),D=new T.InstancedMesh(ro,gold,n),d=new T.Object3D(),L=[[],[]];
 for(let i=0;i<n;i++){const a=i*.34,y=.35+i/(n-1)*4.3,c=Math.cos(a)*.8,s=Math.sin(a)*.8;d.scale.set(1,1,1);d.rotation.set(0,0,0);d.position.set(c,y,s);d.updateMatrix();A.setMatrixAt(i,d.matrix);L[0].push(d.position.clone());d.position.set(-c,y,-s);d.updateMatrix();B.setMatrixAt(i,d.matrix);L[1].push(d.position.clone());d.rotation.y=-a;d.scale.x=.74;d.position.set(c*.48,y,s*.48);d.updateMatrix();C.setMatrixAt(i,d.matrix);d.position.set(-c*.48,y,-s*.48);d.updateMatrix();D.setMatrixAt(i,d.matrix)}
 [A,B,C,D].forEach(m=>{m.frustumCulled=false;dna.add(m)});L.forEach((l,i)=>dna.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(l),150,.04,8),i?gold:pearl)));
 const nu=new T.Group(),g=new T.SphereGeometry(.24,28,20);const NU=[gold,dark,pearl].map(m=>new T.InstancedMesh(g,m,12)),nc=[0,0,0],nd=new T.Object3D();for(let i=0;i<24;i++){const y=1-2*(i+.5)/24,r=Math.sqrt(1-y*y),a=i*2.39996,w=i%2?0:i%4?1:2;nd.position.set(Math.cos(a)*r,y,Math.sin(a)*r).multiplyScalar(.46);nd.updateMatrix();NU[w].setMatrixAt(nc[w]++,nd.matrix)}NU.forEach((m,i)=>{m.count=nc[i];m.frustumCulled=false;nu.add(m)});atom.add(nu);atom.userData.n=nu;nu.position.y=2.6;
 for(let i=0;i<3;i++){const h=new T.Group();h.position.y=2.6;h.rotation.set(1.22,0,i*Math.PI/3+.3,'ZXY');h.add(new T.Mesh(new T.TorusGeometry(1.75,.014,8,140),steel));const e=new T.Group();e.add(Object.assign(new T.Mesh(new T.SphereGeometry(.085,18,14),glow('#ffc565',2.6))));e.children[0].position.x=1.75;const tr=new T.Mesh(new T.TorusGeometry(1.75,.022,8,50,.95),glow('#ffb64a',1.4));tr.rotation.z=-.95;e.add(tr);h.add(e);el.push(e);atom.add(h)}}
const beam=new T.Mesh(new T.CylinderGeometry(2,.75,4.9,48,1,true),new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{a:{value:0}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 u;uniform float a;void main(){gl_FragColor=vec4(1.,.72,.3,a*pow(1.-u.y,2.)*.3);}'}));beam.position.y=2.5;lab.add(beam);

/* ---------- rank bars ---------- */
const COLS=23,bg=new RoundedBoxGeometry(.22,1,.6,3,.05);bg.translate(0,.5,0);const barH=Array.from({length:COLS},(_,i)=>.2+3.5*Math.exp(-((i-11)**2)/26));
const barG=new T.InstancedMesh(bg,phys('#dba54f',1,.22),COLS),barD=new T.InstancedMesh(bg,phys('#1d1d23',.5,.22),COLS),barY=new T.Mesh(bg,phys('#ffc76a',.2,.22,{emissive:'#ff9d2e'}));[barG,barD].forEach(m=>{m.frustumCulled=false;stage.add(m)});stage.add(barY);const bo=new T.Object3D();

/* ---------- sign-in arcs, dust, floor marks ---------- */
const arcsG=new T.Group(),arcs=[];for(let i=0;i<10;i++){const a=Math.PI/5,m=new T.Mesh(new T.TorusGeometry(3.4,.035,10,24,a*.84),glow('#fff',.09));m.rotation.z=Math.PI/2-(i+1)*a+a*.08;m.userData.v=0;arcs.push(m);arcsG.add(m)}arcsG.position.set(0,.3,-1.1);stage.add(arcsG);
const radial=s=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);s.forEach(([o,k])=>g.addColorStop(o,k));x.fillStyle=g;x.fillRect(0,0,128,128);return new T.CanvasTexture(c)};
const soft=radial([[0,'#fff'],[.45,'rgba(255,255,255,.4)'],[1,'rgba(255,255,255,0)']]);
const DN=coarse?180:420,dustP=new Float32Array(DN*3);for(let i=0;i<DN;i++){dustP[i*3]=(Math.random()-.5)*24;dustP[i*3+1]=Math.random()*9+FLOOR;dustP[i*3+2]=Math.random()*14-7}
const dg=new T.BufferGeometry();dg.setAttribute('position',new T.BufferAttribute(dustP,3));const dust=new T.Points(dg,new T.PointsMaterial({size:.05,map:soft,color:'#d9a94e',transparent:true,opacity:.7,depthWrite:false}));stage.add(dust);
const blob=()=>{const m=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false,depthTest:false}));m.rotation.x=-Math.PI/2;m.position.y=FLOOR+.01;m.renderOrder=2;FL.add(m);return m},bMain=blob(),bWide=blob();
const floor=new T.Mesh(new T.PlaneGeometry(140,70),new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:false,uniforms:{c:{value:new T.Color()},k:{value:.9}},vertexShader:'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',fragmentShader:'varying vec3 w;uniform vec3 c;uniform float k;void main(){gl_FragColor=vec4(c,k*smoothstep(-15.,2.,w.z));}'}));floor.rotation.x=-Math.PI/2;floor.position.y=FLOOR;FL.add(floor);
const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{a:{value:new T.Color()},b:{value:new T.Color()},m:{value:new T.Vector2(.3,.1)},r:{value:1}},vertexShader:'varying vec2 u;void main(){u=position.xy;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'varying vec2 u;uniform vec3 a,b;uniform vec2 m;uniform float r;void main(){vec2 d=(u-m)*vec2(r,1.);float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;gl_FragColor=vec4(mix(a,b,smoothstep(0.,1.5,length(d)))+n*.0025,1.);}'}));sky.frustumCulled=false;BG.add(sky);

/* ---------- picture: mirrored stage, floor over it, then the real stage ---------- */
const clip=new T.Plane(new T.Vector3(0,1,0),99);R.clippingPlanes=[clip];let mirror=true;
class Stage extends Pass{constructor(){super();this.needsSwap=false}render(r,w,b){r.setRenderTarget(b);r.clear();clip.normal.set(0,1,0);clip.constant=99;r.render(BG,cam);
 if(mirror){stage.scale.y=-1;stage.position.y=2*FLOOR;clip.normal.set(0,-1,0);clip.constant=FLOOR;r.render(S,cam);stage.scale.y=1;stage.position.y=0;r.clearDepth()}
 clip.normal.set(0,1,0);clip.constant=99;r.render(FL,cam);clip.constant=-FLOOR;r.render(S,cam)}}
const comp=new EffectComposer(R,new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:coarse?2:4}));comp.addPass(new Stage());const bloom=new UnrealBloomPass(new T.Vector2(4,4),.32,.6,1.15);comp.addPass(bloom);
/* keeps colours true (white paper stays white) and only rolls off the brightest metal */
comp.addPass(new ShaderPass({uniforms:{tDiffuse:{value:null},ex:{value:1}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D tDiffuse;uniform float ex;varying vec2 u;void main(){vec3 c=max(texture2D(tDiffuse,u).rgb,0.)*ex;float p=max(c.r,max(c.g,c.b));if(p>.8){float n=1.-.04/(p-.6);c*=n/p;c=mix(c,vec3(n),1.-1./(.12*(p-n)+1.));}gl_FragColor=vec4(mix(c*12.92,1.055*pow(max(c,vec3(.0001)),vec3(1./2.4))-.055,step(.0031308,c)),1.);}'}));
const post=comp.passes[2];

/* ---------- timeline ---------- */
const PI=Math.PI,TAU=PI*2;
/* phone: x, y, z, turn x, turn y, turn z, size */
const PO=[[0,-7.4,0,0,-2.4,.1,1],[0,.12,0,-.05,-.46,.05,1],[0,.1,.3,-.02,TAU+.3,-.02,1.04],[0,.12,0,-.06,TAU*2-.5,-.05,1],[0,-2.72,.35,-1.5,TAU*3,.42,.92],[0,.18,-2.6,0,TAU*4+.12,0,1],[0,0,0,0,TAU*5,0,.9],[0,-7.6,-2,0,TAU*5+2,0,.9]];
/* camera: x, y, z, look y, picture shift */
const CA=[[-2.4,.6,14.6,.25,.21],[2.3,.7,12.7,.05,.205],[-1.2,.3,12.6,.05,-.21],[-2.6,1.1,12.8,0,.205],[1.6,3.1,13,-.4,-.21],[-3,1.7,14.6,-.55,.21],[0,.9,18,-.05,0],[1.8,-.3,14.6,.2,.21]];
/* upright screens: the picture is fitted into the free space above the words, whatever the phone's size.
   Per part: height, width and middle of what is shown. FIT[k] = [distance factor, shift up] */
const OB=[[6,5.7,-.1],[6.1,5.2,.1],[5.8,3,.1],[5.9,4.2,.1],[5.7,3.6,-.35],[6.3,5.3,0],null,[6,4.9,-.1]],OL=[7.6,7.2,.4],FIT=[];
function fitOne(o,top,z,look){const t=.536,head=60,av=Math.max(120,top-head-8),d=Math.max(o[0]*H/(av*t),o[1]/(t*cam.aspect),z*1.05);return[d/z,.5-(head+av/2)/H-(o[2]-look)/(d*t)]}
let box=null,secs=[],txt=[],tops=[],tail=1e9;
const QMAX=Math.min(devicePixelRatio||1,coarse?1.75:2),TIER=[[1,1,1],[.86,1,1],[.72,1,1],[.6,1,1],[.6,0,1],[.5,0,0]];
let q0=0,dpr=QMAX,mx=0,my=0,sx=0,sy=0,P=0,th=isLight()?1:0,G=0,drag=0,dv=0,down=null,raf=0,last=0,t=0,intro=RM?1:0,vP=0,model=0,oW=0,oH=0,mouse=false,ref=16.7,win=[],hold=0,shown=false;
/* picture quality: sharpness first, then the mirror floor, then the glow. Set by a short speed test, lowered if frames come late */
function tier(k){q0=Math.max(0,Math.min(TIER.length-1,k));const c=TIER[q0];dpr=Math.max(coarse?.9:.8,QMAX*c[0]);mirror=!!c[1];bloom.enabled=!!c[2];fit(true)}
function fit(force){const[w,h]=shape();if(!force&&w===oW&&h===oH)return;oW=w;oH=h;W=w;H=h;R.setPixelRatio(dpr);R.setSize(W,H,false);comp.setPixelRatio(dpr);comp.setSize(W,H);bloom.setSize(Math.round(W*dpr*.5),Math.round(H*dpr*.5));cam.aspect=W/H;cam.updateProjectionMatrix();measure();wake()}
/* the page is measured here only (never inside a frame): reading the layout while scrolling is what makes scrolling stutter */
function measure(){tops=secs.map(s=>[s.offsetTop,s.offsetHeight]);if(port){txt.forEach((x,k)=>{const f=x.firstElementChild;FIT[k]=OB[k]&&f?fitOne(OB[k],f.offsetTop,CA[k][2],CA[k][3]):[mix(1.32,1.12,seg(cam.aspect,.46,.8)),.045]});const tt=txt.map(x=>x.firstElementChild?x.firstElementChild.offsetTop:0);txt.forEach((x,k)=>x.style.setProperty('--tt',tt[k]+'px'));if(UI.login)FIT[0]=fitOne(OL,H*.42+18,CA[0][2],CA[0][3])}const x=box&&box.querySelector('.lp-tail');tail=x?x.offsetTop:1e9}
function bind(){box=UI.login?null:document.getElementById('lp');secs=box?[...box.querySelectorAll('.lp-s')]:[];txt=secs.map(s=>s.querySelector('.lp-t'));txt.forEach(x=>x._o=-1);measure();if(box)on(box,'scroll',wake,{passive:true});P=goal();wake()}
function goal(){if(!box||!tops.length)return 0;const y=box.scrollTop;let i=tops.length-1;while(i>0&&tops[i][0]>y+1)i--;return Math.min(7,i+(i===7?0:cl((y-tops[i][0])/tops[i][1])))}
const CK={},col=k=>CK[k]||(CK[k]=new T.Color(k)),v3=new T.Vector3(),q=[],lerpC=(o,a,b)=>o.copy(col(a)).lerp(col(b),th);
const NAMES=['home','home','exam','stats','lab3d','ranks','test','test'];
function wake(){if(!raf&&!dead&&shown&&!UI.paused&&!document.hidden)raf=requestAnimationFrame(frame)}
function frame(now){raf=0;if(dead)return;const real=now-last,dt=Math.min(.05,real/1000||.016);last=now;
 if(box&&box.scrollTop>tail+40&&intro===1)return;   /* the footer part covers the picture: rest */
 if(upq.length)upload();
 if(!RM)t+=dt;const ez=v=>RM?1:Math.min(1,dt*v);
 const g0=goal(),p0=P;P+=(g0-P)*ez(9);if(Math.abs(g0-P)<.0004)P=g0;const p=P;vP+=((RM?0:(P-p0)/dt)-vP)*ez(7);const rush=cl(Math.abs(vP)*.8),lean=cl(vP*.22,-.3,.3);th+=((isLight()?1:0)-th)*ez(5);if(th>.997)th=1;if(th<.003)th=0;
 sx+=(mx-sx)*ez(4.5);sy+=(my-sy)*ez(4.5);if(!down){drag+=dv*dt;dv*=.93;drag*=1-dt*.7}intro=Math.min(1,intro+dt/2.2);const iv=out(intro),m=small();
 const i=Math.min(6,Math.floor(p)),j=i+1,L=io(seg(p,i+.5,i+1));for(let k=0;k<7;k++)q[k]=mix(PO[i][k],PO[j][k],L);
 /* theme */
 S.environment=ENV[th>.5?1:0]||ENV[0]||ENV[1];lerpC(S.fog.color,'#0a0a0d','#efede8');lerpC(sky.material.uniforms.a.value,'#30303f','#ffffff');lerpC(sky.material.uniforms.b.value,'#070709','#dcd9d1');lerpC(floor.material.uniforms.c.value,'#050506','#e9e6e0');floor.material.uniforms.k.value=mix(.9,.82,th);
 lerpC(ivory.color,'#f6f3ec','#17171c');ivory.metalness=.85*th;ivory.roughness=mix(.3,.2,th);ivory.envMapIntensity=mix(1,.8,th);gold.envMapIntensity=goldD.envMapIntensity=mix(1.25,.92,th);lerpC(gold.color,'#f0c067','#e2a53c');goldD.color.copy(gold.color);lerpC(cardM.color,'#24242a','#ffffff');rim.intensity=1-th*.7;cur.intensity=mix(7,2,th)*(1-seg(p,.8,1.05));bloom.strength=mix(.34,.1,th);bloom.threshold=mix(1.05,1.6,th);post.uniforms.ex.value=mix(.92,1,th)*iv;dust.material.opacity=mix(.75,.5,th);
 sky.material.uniforms.r.value=W/H*.62;const shift=mix(CA[i][4],CA[j][4],L);sky.material.uniforms.m.value.set(m?0:shift*2,m?.4:.12);
 /* logo */
 const e=UI.login?0:p<4?sm(seg(p,.1,.92)):1-out(seg(p,6.35,7));explode(Math.max(e,1-iv));logoH.rotation.set(0,Math.sin(t*.45)*.2+drag+(p<4?p*.7:(p-7)*.9),0);logoH.position.y=Math.sin(t*.8)*.06;
 /* phone */
 const D=drag*(i===6||j===6&&L>.5?0:1);P1.position.set(q[0],q[1]+(p>.8&&p<3.6?Math.sin(t*.9)*.05:0),q[2]);P1.rotation.set(q[3]+sy*.12+lean,q[4]+D+sx*.22+(p-Math.round(p))*.22,q[5]);P1.scale.setScalar(q[6]);P1.visible=!UI.login&&p>.3;P1.userData.gl.o.value=mix(-1.2,1.6,((P1.rotation.y*.6+.62+Math.sin(t*.35)*.12)%1+1)%1);P1.userData.gl.k.value=mix(.032,.012,th)*(1-dim*.4);
 let nm=NAMES[L>.5?j:i];if(nm==='exam'&&UI.pick>=0)nm+=UI.pick;const tx=shot(nm);P1.userData.s.map=tx;
 dim=Math.max(bump(p,.82,1.02,1.48,1.66),bump(p,2.82,3.02,3.48,3.66));P1.userData.s.color.setScalar(1-dim*mix(.42,.28,th));pop(C1,bump(p,.82,1.02,1.48,1.66),t,shot('home'));if(p>2.3)pop(C3,bump(p,2.82,3.02,3.48,3.66),t,shot('stats'));else C3.forEach(g=>g.visible=false);
 {const a=Math.floor(RN*out(seg(p,.3,1.05))),b=Math.floor(RN*sm(seg(p,1.45,1.85)));ribbon.visible=a>b&&!UI.login;ribbon.geometry.setDrawRange(b*6,(a-b)*6);ribbon.rotation.y=p*1.6+t*.12}
 /* lab */
 const la=bump(p,3.86,4.12,4.48,4.66);lab.visible=la>.002;model+=(UI.model-model)*ez(6);if(lab.visible){const a=out(la)*(1-sm(model)),b=out(la)*sm(model);dna.scale.set(a+.001,a+.001,a+.001);atom.scale.setScalar(b+.001);dna.visible=a>.01;atom.visible=b>.01;dna.rotation.y=t*.5+drag*2+p*2;atom.rotation.y=drag*2+p;atom.userData.n.rotation.y=t*.4;el.forEach((x,k)=>x.rotation.z=k*2.1+t*(1.2+k*.25));beam.material.uniforms.a.value=la*mix(1,.8,th)}
 /* rank */
 const ra=bump(p,4.82,5.1,5.48,5.7),youX=UI.marks,you=cl(Math.round((UI.marks-360)/100*3.6+11),0,COLS-1);barG.visible=barD.visible=barY.visible=ra>.002;if(ra>.002){let ng=0,nd=0;for(let k=0;k<COLS;k++){const h=barH[k]*out(cl(ra*1.7-Math.abs(k-11)*.055));if(h<.01)continue;bo.position.set((k-11)*.27,FLOOR,1.1);bo.scale.set(1,h,1);if(k===you){barY.position.copy(bo.position);barY.scale.copy(bo.scale)}else{bo.updateMatrix();if(k<you)barG.setMatrixAt(ng++,bo.matrix);else barD.setMatrixAt(nd++,bo.matrix)}}barG.count=ng;barD.count=nd;barG.instanceMatrix.needsUpdate=barD.instanceMatrix.needsUpdate=true;barY.material.emissiveIntensity=mix(1.5,.45,th);lerpC(barD.material.color,'#1d1d23','#c9c6bf')}
 /* ring of screens */
 const ga=sm(seg(p,5.55,6))*(1-sm(seg(p,6.5,6.92))),n=ring.length;if(p>5.4){const want=UI.g+cl((p-6)*2.2,0,1.1);G+=(want-G)*ez(down?16:8);if(p>5.9)UI.label(Math.round(G));const Rr=6.5;ring.forEach((o,k)=>{const a=(k-G)*TAU/n,x=Math.sin(a)*Rr,z=Math.cos(a)*Rr-Rr;if(k){const v=sm(cl(ga*1.6-Math.abs(((k+5)%n)-5)*.1));o.visible=v>.01;o.position.set(x,mix(-7,.05+Math.sin(t*.8+k)*.05,v),z);o.rotation.set(0,a+(1-v)*2,0);o.scale.setScalar(.9)}else{o.position.lerp(v3.set(x,.05,z),ga);o.rotation.y=mix(o.rotation.y,TAU*5+a,ga)}if(o.visible){const tt=shot(k===0&&p<5.75?nm:UI.F[k][0]);o.userData.s.map=tt;}})}else ring.forEach((o,k)=>{if(k)o.visible=false});
 /* sign-in arcs */
 arcsG.visible=UI.login;if(UI.login)arcs.forEach((o,k)=>{const w=UI.done?1.5:k<UI.digits?1:0;o.userData.v+=(w-o.userData.v)*ez(8);const v=o.userData.v,l=mix(.09,.62,th);o.material.color.setRGB(mix(l,mix(3.2,.95,th),cl(v)),mix(l,mix(2.1,.58,th),cl(v)),mix(l,mix(.9,.12,th),cl(v)))});
 dust.rotation.y=t*.02+p*.5;dust.material.size=mix(.05,.075,rush);dust.position.y=Math.sin(t*.12)*.4;
 /* floor marks: warm light in the dark, soft shadow in the light */
 const near=(1-seg(Math.abs(q[1]),1.5,6))*(1-ga),lo=1-e;lerpC(bMain.material.color,'#c98f3a','#1a1713');bMain.material.opacity=mix(.4,.42,th)*Math.max(near*seg(p,.5,.9),lo);bMain.scale.set(mix(4.6,7,lo),mix(2.2,2.6,lo),1);bMain.position.z=q[2]*near;bWide.material.color.copy(bMain.material.color);bWide.material.opacity=mix(.26,.34,th)*Math.max(ra,ga);bWide.scale.set(9,4,1);bWide.position.z=ra>0?1:0;
 /* camera */
 const A=CA[i],B=CA[j],mid=Math.sin(PI*L),fi=FIT[UI.login?0:i]||[1.7,.19],fj=FIT[UI.login?0:j]||fi,far=m?mix(fi[0],fj[0],L):Math.max(UI.login?1.16:short?mix(1,1.22,ga):1,1.72/cam.aspect);cam.position.set(mix(A[0],B[0],L)+sx*1.4,mix(A[1],B[1],L)-sy*.8+mid*.5,(mix(A[2],B[2],L)-mid*2.2+(1-iv)*5+rush*.9)*far);cam.lookAt(0,mix(A[3],B[3],L),0);
 S.fog.near=mix(16.5,20.5,ga)*far;S.fog.far=mix(32,38,ga)*far;if(m){const g=mix(fi[1],fj[1],L);cam.setViewOffset(W,H,0,H*g,W,H)}else cam.setViewOffset(W,H,-W*(UI.login?-.2:shift),-H*0,W,H);
 cur.position.set(cam.position.x*.3+sx*9+(mouse?0:Math.sin(t*.7)*5),-sy*6+1+(mouse?0:Math.cos(t*.5)*1.5),5);
 /* words */
 for(let k=0;k<txt.length;k++){const a=k===0?1:sm(seg(p,k-.16,k-.01)),b=k===7?1:1-sm(seg(p,k+.5,k+.66)),o=Math.round(Math.min(a,b)*250)/250,x=txt[k];if(x._o===o)continue;x._o=o;x.style.opacity=o;x.style.visibility=o<.01?'hidden':'visible';if(!RM)x.style.transform=`translate3d(0,${((1-a)*46-(1-b)*46).toFixed(1)}px,0)`}
 comp.render();if(!RM&&intro===1)pace(real,now);
 if(!RM)wake();else if(P!==g0||Math.abs(G-UI.g)>.01&&p>5.4||upq.length||Math.abs(th-(isLight()?1:0))>0||Math.abs(UI.model-model)>.01)wake()}
/* keeps up with the screen: 60, 90, 120, 144 or 180 pictures a second, whatever it can show */
function pace(real,now){if(real>300||now<hold){win.length=0;return}win.push(real);if(win.length<40)return;const s=win.slice().sort((a,b)=>a-b);win.length=0;ref=Math.max(5,Math.min(ref,s[8]));
 if(s[22]>ref*1.4){if(q0<3||s[22]>21){tier(q0+1);hold=now+700}else ref=16.7}}
UI.change=wake;
const ro=new ResizeObserver(()=>{const e=document.activeElement;if(coarse&&e&&/^(INPUT|TEXTAREA)$/.test(e.tagName)&&host.clientWidth===oW)return;fit()});ro.observe(host);
on(document,'visibilitychange',()=>{last=performance.now();win.length=0;wake()});
const ray=new T.Raycaster(),rv=new T.Vector2();
function opt(e){if(UI.login||Math.abs(P-2.2)>.35)return-1;ray.setFromCamera(rv.set(e.clientX/W*2-1,1-e.clientY/H*2),cam);const h=ray.intersectObject(P1.userData.scr)[0];if(!h||!h.uv)return-1;const y=(1-h.uv.y)*888-44-265,k=Math.floor(y/70);return k>=0&&k<4&&y%70<60?k:-1}
const inPage=e=>e.target.closest&&e.target.closest('#lp,.au3')&&!e.target.closest('a,button,input,form,label,.lp-tail,.lp-top,.lp-menu,.lp-pop,.au3-card');
on(window,'pointermove',e=>{if(e.pointerType==='mouse'){mouse=true;mx=e.clientX/W-.5;my=e.clientY/H-.5;if(box&&Math.abs(P-2.2)<.4)box.style.cursor=opt(e)>=0?'pointer':'';else if(box&&box.style.cursor)box.style.cursor=''}
 if(down){const dx=e.clientX-down.x;if(P>5.7&&P<6.6)UI.g=down.g-dx/(port?150:240);else{drag=down.r+dx*.008;dv=(e.clientX-down.l)*.24}down.v=(e.clientX-down.l);down.l=e.clientX}wake()},{passive:true});
on(window,'pointerdown',e=>{if(inPage(e))down={x:e.clientX,y:e.clientY,l:e.clientX,r:drag,g:UI.g,v:0}},{passive:true});
const up=()=>{if(down&&P>5.7&&P<6.6)UI.g=Math.round(UI.g-cl(down.v*.05,-1.2,1.2));down=null;wake()};on(window,'pointercancel',up);
on(window,'pointerup',e=>{const d=down;up();if(d&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<7){const o=opt(e);if(o>=0)UI.answer(o)}});
on(cv,'webglcontextlost',e=>{e.preventDefault();UI.lost&&UI.lost()});
const later=[];
function stop(){dead=true;UI.change=()=>{};cancelAnimationFrame(raf);later.forEach(clearTimeout);off.forEach(f=>f());ro.disconnect();S.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)[].concat(o.material).forEach(m=>m.dispose())});Object.values(TX).forEach(x=>x.t!==blank&&x.t.dispose());ENV.forEach(x=>x.dispose());comp.dispose();R.dispose();R.forceContextLoss();cv.remove()}
/* ---------- warm up: every shader and shape is prepared before the first picture, with a short speed test ---------- */
shot('home');fit(true);await tick();if(dead)return;
const see=[];S.traverse(o=>{if(!o.visible){see.push(o);o.visible=true}});S.environment=ENV[0]||ENV[1];
cam.position.set(0,1,30);cam.lookAt(0,0,0);try{if(R.compileAsync)await R.compileAsync(S,cam)}catch(e){}if(dead)return;
const gl=R.getContext(),px=new Uint8Array(4),run=()=>{const a=performance.now();comp.render();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);return performance.now()-a};run();
if(!RM){const per=await new Promise(r=>{const d=[];let l=0,n=0;const f=x=>{if(l)d.push(x-l);l=x;++n<10&&!document.hidden?requestAnimationFrame(f):r(d.sort((a,b)=>a-b)[4]||16.7)};requestAnimationFrame(f)});if(dead)return;ref=Math.max(5,Math.min(16.7,per));
 let ms=0;for(let k=0;k<6;k++){run();ms=Math.min(run(),run());if(ms<Math.max(ref,8)*.8||k===5)break;tier(q0+1)}UI.ms=ms;
 if(ms>50&&!UI.force){stop();throw new Error('too slow for 3D')}}
see.forEach(o=>o.visible=false);
shown=true;last=performance.now();hold=last+2600;bind();
await new Promise(r=>{const n=()=>{raf=0;frame(performance.now());r()};if(raf)cancelAnimationFrame(raf);raf=requestAnimationFrame(n);setTimeout(r,600)});
/* the rest of the screens and the other theme's light wait until the first picture is up */
later.push(setTimeout(()=>{['exam','stats','lab3d','ranks','test'].forEach(shot)},900));
later.push(setTimeout(()=>{const l=isLight()?0:1;if(!dead&&!ENV[l]){ENV[l]=studio(!!l);win.length=0;hold=performance.now()+600;wake()}},2600));
return{bind,wake,measure,info:()=>({tier:q0,dpr,ref,calls:R.info.render.calls,P,mirror,bloom:bloom.enabled}),
 stop}
}
