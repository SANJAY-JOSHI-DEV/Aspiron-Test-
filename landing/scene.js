/* The 3D picture behind the landing page and the sign-in screen (app29.js starts it, only for people who are not signed in).
   One stage, one timeline. P runs from 0 to 7, one unit per section; every object's place is worked out from P,
   so scrolling back and forth always gives the same picture. No server calls: only the image files in landing/img.
   This is the source. The site loads landing/scene.min.js: build it again after a change (landing/README.md). */
import * as T from 'three';
import {SVGLoader} from 'three/examples/jsm/loaders/SVGLoader.js';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
/* keeps colours true (white paper stays white) and only rolls off the brightest metal */
T.ShaderChunk.tonemapping_pars_fragment=T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }','vec3 CustomToneMapping(vec3 c){c=max(c,0.)*toneMappingExposure;float p=max(c.r,max(c.g,c.b));if(p>.8){float n=1.-.04/(p-.6);c*=n/p;c=mix(c,vec3(n),1.-1./(.12*(p-n)+1.));}return c;}');
/* host: the fixed box the canvas goes into. UI: the state object of app29.js (LP3). Resolves when the first picture is up. */
export async function start(host,UI){
const RM=!!UI.still,coarse=matchMedia('(pointer:coarse)').matches,IMG=UI.img,V=UI.v;
const cv=document.createElement('canvas');cv.id='lp3c';host.appendChild(cv);
let dead=false,W=1,H=1,port=false,short=false;const off=[],on=(o,e,f,q)=>{o.addEventListener(e,f,q);off.push(()=>o.removeEventListener(e,f,q))};
const shape=()=>{const w=host.clientWidth||innerWidth,h=host.clientHeight||innerHeight;port=w/h<1.02||w<=560;short=!port&&h<=520;return[w,h]};shape();
const small=()=>port,isLight=()=>document.documentElement.dataset.theme!=='dark',tick=()=>new Promise(r=>setTimeout(r));
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),seg=(x,a,b)=>cl((x-a)/(b-a)),sm=t=>t*t*(3-2*t),ss=t=>t*t*t*(t*(t*6-15)+10),out=t=>1-Math.pow(1-t,4),mix=(a,b,t)=>a+(b-a)*t;
const bump=(p,a,b,c,d)=>sm(seg(p,a,b))*(1-sm(seg(p,c,d)));
const FLOOR=-3;
const R=new T.WebGLRenderer({canvas:cv,antialias:true,alpha:false,stencil:false,powerPreference:'high-performance'});R.toneMapping=T.CustomToneMapping;R.autoClear=false;
const S=new T.Scene(),stage=new T.Group(),BG=new T.Scene(),FL=new T.Scene();S.add(stage);S.fog=new T.Fog('#070709',14,30);
const cam=new T.PerspectiveCamera(30,1,2,90);

/* ---------- light: one studio for dark, one for light ---------- */
function studio(light){const e=new T.Scene(),box=(w,h,x,y,z,c,i)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(i),side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);e.add(m);return m};
 const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,128,128);(light?[[0,'#fff'],[.5,'#e9e4da'],[1,'#6f6a62']]:[[0,'#fff'],[.42,'#c9b797'],[.7,'#4a4034'],[1,'#15120f']]).forEach(([o,k])=>g.addColorStop(o,k));x.fillStyle=g;x.fillRect(0,0,128,128);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
 const p=box(17,13,0,2,11.5,'#fff',light?1.15:1.35);p.material.map=t;
 if(light){e.background=new T.Color('#b9b6b0');box(12,5,0,9,2,'#fff',5);box(2,11,-9,2,3,'#fff',4);box(1.2,11,-7,2,6,'#141414',1);box(1.4,11,9,2,1,'#fff',4);box(1.2,11,7.5,2,5,'#1a1814',1);box(16,2,0,-6,6,'#4c4740',1);box(6,6,0,2,-10,'#fff',2)}
 else{e.background=new T.Color('#050506');box(9,3,0,9,2,'#fff6e6',9);box(1.6,11,-9,2,3,'#fff',9);box(1.1,11,9,2,1,'#ffe2b0',10);box(8,1,2,3,10,'#fff',3);box(5,5,-6,4,-9,'#8fa3ff',2.2);box(14,.5,0,-3,9,'#ffd9a0',1.4)}
 const g2=new T.PMREMGenerator(R),r=g2.fromScene(e,.025).texture;g2.dispose();e.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});t.dispose();return r}
const ENV=[];ENV[isLight()?1:0]=studio(isLight());await tick();if(dead)return;
const key=new T.DirectionalLight('#fff1dc',1.1);key.position.set(-5,7,7);const rim=new T.DirectionalLight('#9fb0ff',1);rim.position.set(6,4,-7);const cur=new T.PointLight('#fff0da',8,16,1.4);S.add(key,rim,cur);
const phys=(c,m,r,o={})=>{if(coarse){const{clearcoat,clearcoatRoughness,...k}=o;return new T.MeshStandardMaterial({color:c,metalness:m,roughness:r,...k})}return new T.MeshPhysicalMaterial({color:c,metalness:m,roughness:r,...o})};
const flatM=o=>new T.MeshBasicMaterial({toneMapped:false,fog:false,...o});
const gold=phys('#f0c067',1,.2,{clearcoat:.35,clearcoatRoughness:.2,envMapIntensity:1.3}),goldD=phys('#f0c067',1,.26,{envMapIntensity:1.3,side:T.DoubleSide});
const ivory=phys('#f6f3ec',0,.3,{clearcoat:1,clearcoatRoughness:.1}),pearl=phys('#f6f3ec',0,.28,{clearcoat:1,clearcoatRoughness:.1}),steel=phys('#c9c5bd',1,.24),black=phys('#0d0e12',0,.36,{clearcoat:.4}),dark=phys('#141418',.75,.24,{clearcoat:1});
const glow=(c,i)=>new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(i)});

/* ---------- screens: small image files, loaded once, kept by the browser ---------- */
const TX={},upq=[],blank=new T.DataTexture(new Uint8Array([20,20,24,255]),1,1);blank.needsUpdate=true;
function shot(n){const k=(isLight()?'light-':'dark-')+n;let x=TX[k];if(!x){x=TX[k]={t:blank};
 fetch(IMG+k+'.webp?v='+V).then(r=>{if(!r.ok)throw 0;return r.blob()}).then(b=>createImageBitmap(b,{imageOrientation:'flipY',premultiplyAlpha:'none'})).then(im=>{if(dead)return;const t=new T.Texture(im);t.flipY=false;t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(8,R.capabilities.getMaxAnisotropy());t.needsUpdate=true;upq.push([x,t]);wake()}).catch(()=>{})}x.need=true;return x.t}
function upload(rest){const k=rest?0:upq.findIndex(q=>q[0].need);const q=k<0?null:upq.splice(k,1)[0];if(q){R.initTexture(q[1]);q[0].t=q[1]}for(const n in TX)TX[n].need=false}

/* ---------- logo ---------- */
function dome(g,x,y,k){const p=g.attributes.position,n=g.attributes.normal;for(let i=0;i<p.count;i++){if(Math.abs(n.getZ(i))<.9)continue;const a=(p.getX(i)-x)*k,b=(p.getY(i)-y)*k,z=Math.sign(n.getZ(i)),l=Math.hypot(a,b,1);n.setXYZ(i,a/l,b/l,z/l)}}
const logo=new T.Group(),LP=[];{const seenD=[[-3.2,-1.4,4,1.5,-1.2],[1.6,-2.2,-5,-.8,1.4],[-1.4,3.2,2,1.6,1.1],[2.6,1.2,6,-1.2,2],[-4,1,5,2.4,.6],[4.2,3,3,1,3.6]];
 [['bSw',.62,-.05],['bA',.62,0],['bCap',.72,.12],['bArc',.7,.2],['bTas',.5,.32],['bSt',.42,.3]].forEach(([id,d,z],n)=>{const el=document.getElementById(id);if(!el)return;const G=new T.Group(),geos=[];
  const raw=el.outerHTML.replace(/currentColor/g,'#ffffff').replace(/url\([^)]*\)/g,'#e2a84a');let isI=false;
  for(const p of new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg">${raw}</svg>`).paths){const f=(p.userData.style.fill||'').toLowerCase();if(f==='none')continue;isI=/fff/.test(f);for(const s of SVGLoader.createShapes(p)){geos.push(new T.ExtrudeGeometry(s,{depth:d*100,bevelEnabled:true,bevelThickness:6,bevelSize:4,bevelOffset:-3,bevelSegments:5,curveSegments:20}))}}
  if(!geos.length)return;const bb=new T.Box3();geos.forEach(g=>{g.computeBoundingBox();bb.union(g.boundingBox)});const c=bb.getCenter(new T.Vector3());geos.forEach(g=>{dome(g,540,567,.0017);g.translate(-c.x,-c.y,-c.z);G.add(new T.Mesh(g,isI?ivory:gold))});
  G.userData={id,x:c.x,y:c.y,z:z*100+c.z-d*50,e:seenD[n],geos,mat:isI?ivory:gold};logo.add(G);LP.push(G)});
 const k=4.5/465;logo.scale.set(k,-k,k)}
/* the sign-in screen moves the cap as one piece, and the tassel hangs from its cord */
const CX=500,CY=452,capG=new T.Group(),capI=new T.Group(),tasH=new T.Group();capG.position.set(CX,CY,0);capI.position.set(-CX,-CY,0);capG.add(capI);logo.add(capG);
LP.forEach(g=>{if(/bCap|bArc|bTas/.test(g.userData.id))capI.add(g);if(g.userData.id==='bTas'){g.userData.geos[0].computeBoundingBox();let y=1e9;g.userData.geos.forEach(q=>{q.computeBoundingBox();y=Math.min(y,q.boundingBox.min.y)});const l=[...g.children];tasH.position.y=y;l.forEach(m=>{m.position.y=-y;tasH.add(m)});g.add(tasH)}});
const star=LP.find(g=>g.userData.id==='bSt');
const logoH=new T.Group();logoH.add(logo);logo.position.set(-540*4.5/465,567*4.5/465+.42,0);stage.add(logoH);
/* ASPIRON, standing under the mark: one mesh per letter */
const word=new T.Group(),LT=[];{const w=document.getElementById('bWord'),k=4.7/954.5;if(w)for(const p of new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg">${w.outerHTML.replace(/currentColor/g,'#ffffff').replace(/url\([^)]*\)/g,'#ffffff')}</svg>`).paths)for(const s of SVGLoader.createShapes(p)){const g=new T.ExtrudeGeometry(s,{depth:46,bevelEnabled:true,bevelThickness:3,bevelSize:1.6,bevelOffset:-1,bevelSegments:3,curveSegments:10});dome(g,540,886,.0008);g.computeBoundingBox();const c=g.boundingBox.getCenter(new T.Vector3());g.translate(-c.x,-c.y,-c.z);const m=new T.Mesh(g,ivory);m.userData={x:c.x,y:c.y};LT.push(m);word.add(m)}
 word.scale.set(k,-k,k);word.position.set(-540.2*k,886.3*k-2.56,.1);logoH.add(word)}
function explode(e){const a=e*e*(3-2*e);LP.forEach(g=>{const u=g.userData,d=u.e;g.position.set(u.x+d[0]*120*a,u.y-d[1]*120*a,u.z-(260+Math.abs(d[2])*90)*a);g.scale.setScalar(Math.max(.001,1-a));g.rotation.set(d[3]*a*.5,d[4]*a*.5,d[3]*a*.3)});LT.forEach((m,i)=>{const s=i-(LT.length-1)/2,u=m.userData,b=sm(cl(e*1.6-Math.abs(s)*.08));m.position.set(u.x+s*46*b,u.y+130*b,-300*b);m.rotation.set(-.9*b,s*.12*b,0);m.scale.setScalar(Math.max(.001,1-b))});logoH.visible=e<.995}

/* ---------- phones ---------- */
const PW=2.5,IW=2.38,IH=IW*888/390,PH=IH+.12,U=IW/390;
const rs=(w,h,r)=>{const s=new T.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.absarc(x+w-r,y+r,r,-Math.PI/2,0);s.lineTo(x+w,y+h-r);s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);s.lineTo(x+r,y+h);s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI);s.lineTo(x,y+r);s.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5);return s};
const bodyG=new T.ExtrudeGeometry(rs(PW,PH,.4),{depth:.16,bevelEnabled:true,bevelThickness:.045,bevelSize:.045,bevelSegments:5,curveSegments:28});bodyG.translate(0,0,-.08);
const faceG=new T.ShapeGeometry(rs(PW+.02,PH+.02,.4),28),scrG=new T.ShapeGeometry(rs(IW,IH,.35),28),btnG=[.7,.42,.2].map(h=>new RoundedBoxGeometry(.05,h,.09,2,.02));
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
function phone(full){const g=new T.Group(),m=new T.Mesh(scrG,flatM({map:blank}));m.position.z=.134;g.add(new T.Mesh(frameG,steel),new T.Mesh(blackG,black),m);
 if(full){const gl=new T.Mesh(scrG,glassM());gl.position.z=.142;g.add(gl);g.userData.gl=gl.material.uniforms;
  const b=new T.Group(),k=1.15/465;[gold,pearl].forEach(M=>{const l=LP.filter(p=>(p.userData.mat===gold)===(M===gold)).flatMap(p=>p.userData.geos.map(q=>at(q,p.userData.x-540,p.userData.y-567,0)));if(l.length){const x=new T.Mesh(mergeGeometries(l),M);x.scale.z=.1;b.add(x)}});b.scale.set(k,-k,k);b.rotation.y=Math.PI;b.position.set(0,-.35,-.14);g.add(b)}
 g.children.forEach(c=>{c.updateMatrix();c.matrixAutoUpdate=false});g.userData.s=m.material;g.userData.scr=m;return g}
await tick();if(dead)return;
const P1=phone(true);stage.add(P1);const ring=[P1];for(let i=1;i<UI.F.length;i++){const p=phone(false);p.visible=false;stage.add(p);ring.push(p)}

/* cards that lift off the glass: [x, y, width, height, how far, drift] in screenshot points */
const slotM=flatM({color:'#131517'}),cardM=flatM({color:'#1c1c21'}),shT=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.filter='blur(12px)';x.fillStyle='#000';x.beginPath();x.roundRect(26,26,76,76,14);x.fill();return new T.CanvasTexture(c)})();
function cards(list){return list.map(([x,y,w,h,z,dx,dy,ry])=>{y+=44;const g=new T.Group(),W=w*U,H=h*U,sh=rs(W,H,Math.min(.12,H/3)),cx=(x+w/2-195)*U,cy=(444-y-h/2)*U,f=new T.ShapeGeometry(sh,8);uvBox(f,cx,cy,IW,IH);const b=new T.ExtrudeGeometry(sh,{depth:.03,bevelEnabled:false,curveSegments:8});b.translate(0,0,-.034);
  const m=new T.Mesh(f,flatM({map:blank}));g.add(m,new T.Mesh(b,cardM));const hole=new T.Mesh(new T.ShapeGeometry(rs(W+.05,H+.05,.1),4),slotM);hole.position.set(cx,cy,.138);P1.add(hole);const s=new T.Mesh(new T.PlaneGeometry(W*1.68,H*1.68),flatM({map:shT,transparent:true,depthWrite:false,opacity:.5}));s.position.set(.03,-.07,-.06);g.add(s);P1.add(g);g.userData={w:W,cx,cy,z,dx,dy,ry,m:m.material,s,hole};return g})}
let dim=0;const C1=cards([[18,256,84,86,.42,.1,.03,0],[107,256,84,86,.42,.11,.03,0],[196,256,84,86,.42,.12,.03,0],[285,256,84,86,.42,.13,.03,0],[17,368,356,100,.42,.11,-.03,0]]);
const C3=cards([[17,151,356,152,.42,.1,.04,0],[17,415,172,113,.42,.09,.05,0],[201,415,172,113,.42,.12,.05,0],[17,541,172,112,.42,.09,.04,0],[201,541,172,112,.42,.12,.04,0]]);
function pop(C,a,t,tex){C.forEach((g,i)=>{const u=g.userData,k=out(cl(a*1.35-i*.06));g.visible=u.hole.visible=k>.003;if(!g.visible)return;const fl=Math.sin(t*1.1+i*1.7)*.03*k;g.position.set(u.cx+u.dx*k,u.cy+u.dy*k+fl,.14+u.z*k);g.rotation.y=u.ry*k;g.scale.setScalar(1+.02*k);u.m.map=tex;u.s.material.opacity=mix(.6,.3,th)*k})}

/* ---------- a gold ribbon that winds around the phone ---------- */
const RN=360;const ribbon=(()=>{const p=[],ix=[];for(let i=0;i<=RN;i++){const u=i/RN,a=u*Math.PI*2*2.6-.6,r=2.35+Math.sin(u*Math.PI)*.55,x=Math.cos(a)*r,z=Math.sin(a)*r,y=mix(-2.95,3.7,u)+Math.sin(a*.5)*.25,w=.11*Math.sin(Math.PI*cl(u*1.02))+.012;p.push(x*1.0,y-w,z,x*.985,y+w,z*.985);if(i<RN){const k=i*2;ix.push(k,k+1,k+2,k+1,k+3,k+2)}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();const m=new T.Mesh(g,goldD);m.frustumCulled=false;stage.add(m);return m})();goldD.depthWrite=false;ribbon.renderOrder=-1;

/* ---------- 3D Lab models, rising out of the lying phone ---------- */
const lab=new T.Group();lab.position.set(0,-2.55,.2);stage.add(lab);const dna=new T.Group(),atom=new T.Group(),el=[];lab.add(dna,atom);
{const n=30,sp=new T.SphereGeometry(.115,24,16),ro=new T.CylinderGeometry(.026,.026,1,10);ro.rotateZ(Math.PI/2);const A=new T.InstancedMesh(sp,pearl,n),B=new T.InstancedMesh(sp,gold,n),C=new T.InstancedMesh(ro,pearl,n),D=new T.InstancedMesh(ro,gold,n),d=new T.Object3D(),L=[[],[]];
 for(let i=0;i<n;i++){const a=i*.34,y=.35+i/(n-1)*4.3,c=Math.cos(a)*.8,s=Math.sin(a)*.8;d.scale.set(1,1,1);d.rotation.set(0,0,0);d.position.set(c,y,s);d.updateMatrix();A.setMatrixAt(i,d.matrix);L[0].push(d.position.clone());d.position.set(-c,y,-s);d.updateMatrix();B.setMatrixAt(i,d.matrix);L[1].push(d.position.clone());d.rotation.y=-a;d.scale.x=.74;d.position.set(c*.48,y,s*.48);d.updateMatrix();C.setMatrixAt(i,d.matrix);d.position.set(-c*.48,y,-s*.48);d.updateMatrix();D.setMatrixAt(i,d.matrix)}
 [A,B,C,D].forEach(m=>{m.frustumCulled=false;dna.add(m)});L.forEach((l,i)=>dna.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(l),150,.04,8),i?gold:pearl)));
 const nu=new T.Group(),g=new T.SphereGeometry(.24,28,20);const NU=[gold,dark,pearl].map(m=>new T.InstancedMesh(g,m,12)),nc=[0,0,0],nd=new T.Object3D();for(let i=0;i<24;i++){const y=1-2*(i+.5)/24,r=Math.sqrt(1-y*y),a=i*2.39996,w=i%2?0:i%4?1:2;nd.position.set(Math.cos(a)*r,y,Math.sin(a)*r).multiplyScalar(.46);nd.updateMatrix();NU[w].setMatrixAt(nc[w]++,nd.matrix)}NU.forEach((m,i)=>{m.count=nc[i];m.frustumCulled=false;nu.add(m)});atom.add(nu);atom.userData.n=nu;nu.position.y=2.6;
 for(let i=0;i<3;i++){const h=new T.Group();h.position.y=2.6;h.rotation.set(1.22,0,i*Math.PI/3+.3,'ZXY');h.add(new T.Mesh(new T.TorusGeometry(1.75,.014,8,140),steel));const e=new T.Group();e.add(Object.assign(new T.Mesh(new T.SphereGeometry(.085,18,14),glow('#ffc565',2.6))));e.children[0].position.x=1.75;const tr=new T.Mesh(new T.TorusGeometry(1.75,.022,8,50,.95),glow('#ffb64a',1.4));tr.rotation.z=-.95;e.add(tr);h.add(e);el.push(e);atom.add(h)}}
const beam=new T.Mesh(new T.CylinderGeometry(2,.75,4.9,48,1,true),new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{a:{value:0}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 u;uniform float a;void main(){gl_FragColor=vec4(1.,.72,.3,a*pow(1.-u.y,2.)*.2);}'}));beam.position.y=2.5;lab.add(beam);

/* ---------- rank bars ---------- */
const COLS=23,bg=new RoundedBoxGeometry(.22,1,.6,3,.05);bg.translate(0,.5,0);const barH=Array.from({length:COLS},(_,i)=>.2+3.5*Math.exp(-((i-11)**2)/26));
const barG=new T.InstancedMesh(bg,phys('#dba54f',1,.22),COLS),barD=new T.InstancedMesh(bg,phys('#1d1d23',.5,.22),COLS),barY=new T.Mesh(bg,phys('#ffc76a',.2,.22,{emissive:'#ff9d2e'}));[barG,barD].forEach(m=>{m.frustumCulled=false;stage.add(m)});stage.add(barY);const bo=new T.Object3D();

/* ---------- dust, floor marks ---------- */
const radial=s=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);s.forEach(([o,k])=>g.addColorStop(o,k));x.fillStyle=g;x.fillRect(0,0,128,128);return new T.CanvasTexture(c)};
const soft=radial([[0,'#fff'],[.45,'rgba(255,255,255,.4)'],[1,'rgba(255,255,255,0)']]);
const DN=coarse?180:420,dustP=new Float32Array(DN*3);for(let i=0;i<DN;i++){dustP[i*3]=(Math.random()-.5)*24;dustP[i*3+1]=Math.random()*9+FLOOR;dustP[i*3+2]=Math.random()*14-7}
const dg=new T.BufferGeometry();dg.setAttribute('position',new T.BufferAttribute(dustP,3));const dust=new T.Points(dg,new T.PointsMaterial({size:.05,map:soft,color:'#d9a94e',transparent:true,opacity:.7,depthWrite:false}));stage.add(dust);
const blob=()=>{const m=new T.Mesh(new T.PlaneGeometry(1,1),flatM({map:soft,transparent:true,depthWrite:false,depthTest:false}));m.rotation.x=-Math.PI/2;m.position.y=FLOOR+.01;m.renderOrder=2;FL.add(m);return m},bMain=blob(),bWide=blob();
const floor=new T.Mesh(new T.PlaneGeometry(140,70),new T.ShaderMaterial({transparent:true,depthTest:true,depthWrite:true,uniforms:{c:{value:new T.Color()},k:{value:.9}},vertexShader:'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',fragmentShader:'varying vec3 w;uniform vec3 c;uniform float k;void main(){gl_FragColor=vec4(c,k*smoothstep(-15.,2.,w.z));\n#include <colorspace_fragment>\n}'}));floor.rotation.x=-Math.PI/2;floor.position.y=FLOOR;FL.add(floor);
const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{a:{value:new T.Color()},b:{value:new T.Color()},m:{value:new T.Vector2(.3,.1)},r:{value:1}},vertexShader:'varying vec2 u;void main(){u=position.xy;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'varying vec2 u;uniform vec3 a,b;uniform vec2 m;uniform float r;void main(){vec2 d=(u-m)*vec2(r,1.);float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;gl_FragColor=vec4(mix(a,b,smoothstep(0.,1.5,length(d)))+n*.0018,1.);\n#include <colorspace_fragment>\n}'}));sky.frustumCulled=false;BG.add(sky);

/* ---------- picture: mirrored stage, floor over it, then the real stage ---------- */
/* Straight to the screen at the screen's own sharpness: smooth edges from the chip, no effects that soften the picture.
   The floor hides what is below it (depth), computers also get a mirror image in the floor. */
const mirror=!coarse,clip=new T.Plane(new T.Vector3(0,1,0),99);if(mirror)R.clippingPlanes=[clip];
function draw(){R.clear();if(mirror){clip.normal.set(0,1,0);clip.constant=99}R.render(BG,cam);
 if(mirror){stage.scale.y=-1;stage.position.y=2*FLOOR;clip.normal.set(0,-1,0);clip.constant=FLOOR;R.render(S,cam);stage.scale.y=1;stage.position.y=0;R.clearDepth();clip.normal.set(0,1,0);clip.constant=99}
 R.render(FL,cam);R.render(S,cam)}

/* ---------- sign-in: the mark acts ----------
   UI.focus: 'ph' | 'cd' | '' (the field in use). UI.digits: digits of the number typed so far. UI.act(kind):
   'busy' turns while the code is checked, 'no' shakes its head and loses the cap for a moment, 'ok' throws the cap, 'key' a small hop. */
const CN=90,conf=new T.InstancedMesh(new T.PlaneGeometry(.13,.2),new T.MeshStandardMaterial({color:'#ffffff',metalness:.55,roughness:.35,side:T.DoubleSide}),CN),co=new T.Object3D(),CF=[];conf.frustumCulled=false;conf.visible=false;S.add(conf);
{const c=['#f0c067','#e2a53c','#f8e3b0','#b9822b','#f6f3ec'].map(x=>new T.Color(x));for(let i=0;i<CN;i++){const a=i*2.399,r=.25+.75*((i*7919%97)/97);CF.push([Math.cos(a)*r*3.6,4.4+((i*5381%89)/89)*4.6,Math.sin(a)*r*2.6+1,a,3+(i%7)]);conf.setColorAt(i,c[i%5])}}
const RED=new T.Color('#d8432f'),A={k:'',s:0,ang:0,spd:0,hid:0,zo:0,ph:0,hop:0,hv:0,ta:0,tv:0,pr:0,st:0};let FW=null,F0=null;
UI.act=k=>{if(k==='key'){A.hv+=1.5;A.st=1}else{A.k=k;A.s=0}wake()};
function acting(dt,ez){
 const k=A.k;A.s+=dt;const s=A.s,no=k==='no',ok=k==='ok';if(no&&s>2.5||ok&&s>3.4){A.k='';}
 /* the turn while checking; it always ends facing the student */
 A.spd+=((k==='busy'?6.5:0)-A.spd)*ez(5);if(k==='busy')A.ang+=A.spd*dt;else{const g=Math.ceil(A.ang/TAU-.02)*TAU;A.ang+=(g-A.ang)*ez(9);if(g-A.ang<.002)A.ang=0}
 A.hid+=((UI.focus==='cd'&&!no&&!ok?1:0)-A.hid)*ez(6);A.ph+=((UI.focus==='ph'&&!k?1:0)-A.ph)*ez(5);A.zo+=((ok?1:no?.9:k==='busy'?.6:UI.focus==='cd'?.35:0)-A.zo)*ez(no||ok?7:3.2);
 A.hv+=(-A.hop*150-A.hv*11)*dt;A.hop+=A.hv*dt;A.st*=1-Math.min(1,dt*4);
 let ry=Math.sin(t*.45)*.2*(1-A.hid)*(1-A.ph)+A.hid*.5+A.ph*(-.42+UI.digits*.075)+A.ang,rx=A.hid*.16+A.ph*.1,rz=0,y=Math.sin(t*.8)*.06+A.hop*.6,cx=0,cy=-Math.max(0,A.hop)*30,cr=0,ck=0,red=0,big=1;
 if(no){ry+=Math.sin(s*17)*Math.exp(-s*2)*.75*seg(s,0,.06);const u=seg(s,.1,.86);cy-=4*u*(1-u)*165;ck-=TAU*sm(u);const l=seg(s,.86,1.02)*(1-ss(seg(s,1.72,2.05)));cr=l*(-.36+Math.sin((s-.86)*21)*Math.exp(-(s-.86)*5)*.2);cx=-l*26;cy+=l*20-bump(s,1.72,1.85,1.88,2.05)*46;rx+=.24*bump(s,.6,.95,1.6,2);y-=.16*bump(s,.6,.95,1.6,2);red=bump(s,0,.12,.55,1.5)}
 if(ok){y+=-.28*bump(s,0,.16,.18,.34)+.62*Math.max(0,Math.sin(PI*seg(s,.2,.85)));ry+=TAU*ss(seg(s,.16,1.15));const u=seg(s,.24,1.75);cy-=4*u*(1-u)*400;ck-=TAU*2*u;cr=Math.sin(u*PI)*.5;big=1+.06*Math.sin(PI*seg(s,.2,.9));A.st=Math.max(A.st,bump(s,.2,.4,1.4,2.4))}
 cy+=A.hid*64;cx-=A.hid*8;ck+=A.hid*.34;cr+=A.hid*.05;                       /* the cap comes down over the eyes while the code is typed */
 logoH.rotation.set(rx+sy*.18,ry+drag+sx*.7,rz);logoH.position.y=y;logoH.scale.setScalar(big);capG.position.set(CX+cx,CY+cy,0);capG.rotation.set(ck,0,cr);
 /* the tassel: a real pendulum, pushed by every move of the mark and the cap */
 const w=ry+cr*2.2+ck*.25+cy*.004,push=dt?cl((w-A.pr)/dt,-14,14):0;A.pr=w;A.tv+=(-A.ta*46-A.tv*2.6+push*4.6+Math.sin(t*1.1)*1.6)*dt;A.ta=cl(A.ta+A.tv*dt,-1.15,1.15);tasH.rotation.z=A.ta-cr;
 if(star){star.scale.multiplyScalar(1+A.st*.55);star.rotation.z=A.st*1.3+Math.sin(t*.7)*.12}
 if(red>.002){gold.color.lerp(RED,red*.85);goldD.color.copy(gold.color)}
 conf.visible=ok&&s>.2;if(conf.visible){const q=s-.2;for(let i=0;i<CN;i++){const c=CF[i],d=(1-Math.exp(-q*1.7))/1.7;co.position.set(c[0]*d*1.5,-.4+c[1]*d*1.7-1.55*q*q,c[2]*d);co.rotation.set(c[3]+q*c[4],q*c[4]*.7,c[3]);co.scale.setScalar(sm(seg(q,0,.12))*(1-seg(q,2,2.8))+.0001);co.updateMatrix();conf.setMatrixAt(i,co.matrix)}conf.instanceMatrix.needsUpdate=true}
}

/* ---------- timeline ---------- */
const PI=Math.PI,TAU=PI*2;
/* phone: x, y, z, turn x, turn y, turn z, size */
const PO=[[0,-7.4,0,0,-1.5,.06,1],[0,.12,0,-.04,-.42,.03,1],[0,.1,0,-.02,TAU+.26,-.015,1],[0,.12,0,-.04,TAU-.4,-.03,1],[0,-2.72,.35,-1.5,TAU,.42,.92],[0,.18,-2.6,0,TAU+.12,0,1],[0,0,0,0,TAU,0,.9],[0,-7.6,-2,0,TAU+1.2,0,.9]];
/* camera: x, y, z, look y, picture shift */
const CA=[[-2.4,.6,14.6,.25,.21],[2.3,.7,12.7,.05,.205],[-1.2,.3,12.6,.05,-.21],[-2.6,1.1,12.8,0,.205],[1.6,3.1,13,-.4,-.21],[-3,1.7,14.6,-.55,.21],[0,.9,18,-.05,0],[1.8,-.3,14.6,.2,.21]];
/* The picture is fitted by measuring what is really shown: the corners of the objects of each part are projected, and the
   camera steps back and shifts until they stand in the free space (upright: between the top bar and the words; else: beside the words). */
const FIT=[],fc=new T.PerspectiveCamera(30,1,2,200),fv=new T.Vector3(),fe=new T.Euler();
const boxP=(w,y0,y1,z)=>[-w,w].flatMap(x=>[y0,y1].flatMap(y=>[-z,z].map(k=>[x,y,k])));
function pts(k){if(k===0)return UI.login?boxP(2.5,-2.02,2.8,.4):boxP(2.55,-3,2.85,.5);
 if(k===5)return[...boxP(1.35,-2.6,2.95,.1).map(([x,y,z])=>[x,y,z-2.6]),...boxP(3.1,-3,-2.6,.3).map(([x,y,z])=>[x,y,z+1.1])];if(k===7)return boxP(2.6,-3,2.85,.5);
 const o=PO[k],l=boxP(PW/2+.05,-PH/2-.05,PH/2+.05,.14);if(k===1||k===3)(k===1?C1:C3).forEach(g=>{const u=g.userData;l.push([u.cx+u.dx-u.w/2,u.cy+u.dy,u.z+.2],[u.cx+u.dx+u.w/2,u.cy+u.dy,u.z+.2])});
 if(k===4)l.push(...boxP(.95,-3,2.3,.9).map(([x,y,z])=>[x,y,z,1]));
 fe.set(o[3],o[4],o[5]);return l.map(p=>{if(p[3])return p.slice(0,3);fv.set(...p).multiplyScalar(o[6]).applyEuler(fe);return[fv.x+o[0],fv.y+o[1],fv.z+o[2]]})}
function fitOne(k,x0,x1,y0,y1){const c=CA[k],L=pts(k);let f=1,X=0,Y=0;fc.aspect=W/H;fc.updateProjectionMatrix();
 for(let n=0;n<9;n++){fc.position.set(c[0],c[1],c[2]*f);fc.lookAt(0,c[3],0);fc.updateMatrixWorld();let a=9,b=-9,d=9,e=-9;for(const p of L){fv.set(p[0],p[1],p[2]).project(fc);a=Math.min(a,fv.x);b=Math.max(b,fv.x);d=Math.min(d,fv.y);e=Math.max(e,fv.y)}
  a=(a+1)/2*W;b=(b+1)/2*W;const t=(1-e)/2*H,u=(1-d)/2*H;X=(a+b)/2;Y=(t+u)/2;f*=Math.max((b-a)/(x1-x0),(u-t)/(y1-y0),.2)}
 return[f,((x0+x1)/2-X)/W,((y0+y1)/2-Y)/H]}
let box=null,secs=[],txt=[],tops=[],tail=1e9;
/* sharpness first: a phone never goes below 1.5 (2 and more on most), a slow one shows the still pictures instead */
const DP=devicePixelRatio||1,QMAX=Math.min(DP,coarse?2.6:2),TIER=[QMAX,Math.min(QMAX,2.2),Math.min(QMAX,1.85),Math.min(QMAX,1.5)].filter((v,i,a)=>!i||v<a[i-1]-.05);
let q0=0,dpr=QMAX,mx=0,my=0,sx=0,sy=0,P=0,th=isLight()?1:0,G=0,drag=0,dv=0,down=null,raf=0,last=0,t=0,intro=RM?1:0,vP=0,model=0,oW=0,oH=0,mouse=false,ref=16.7,win=[],hold=0,shown=false,FD=0;
function tier(k){q0=cl(k,0,TIER.length-1);dpr=TIER[q0];fit(true)}
function fit(force){const[w,h]=shape();if(!force&&w===oW&&h===oH)return;oW=w;oH=h;W=w;H=h;R.setPixelRatio(dpr);R.setSize(W,H,false);cam.aspect=W/H;cam.updateProjectionMatrix();measure();wake()}
/* the page is measured here only (never inside a frame): reading the layout while scrolling is what makes scrolling stutter */
function measure(){tops=secs.map(s=>[s.offsetTop,s.offsetHeight]);const x=box&&box.querySelector('.lp-tail');tail=x?x.offsetTop:1e9;
 const top=port?(W>560?84:72):short?56:86,g=port?Math.max(16,W*.05):0;
 if(UI.login){const c=document.querySelector('.au3-stage'),r=c&&c.offsetParent?c.getBoundingClientRect():null;if(r&&r.height){const w=r.width,h=r.height,x=r.left,y=r.top,T0=port?Math.min(h*.2,74):h*.14;
   FIT[0]=port&&h>250?fitOne(0,x+w*.1,x+w*1.2,y-h*.02,y+h*1.12):fitOne(0,x+w*.12,x+w*.88,y+T0*.7,y+h*.94);FW=UI.win?fitOne(0,W*.16,W*.84,H*.24,H*.6):fitOne(0,x+w*.1,x+w*.9,y+T0,y+h*.97);if(!F0)F0=FIT[0].slice();wake()}return}
 txt.forEach((x,k)=>{if(k===6||!CA[k])return;const f=x.firstElementChild,r=secs[k].classList.contains('r');
  if(port)FIT[k]=fitOne(k,g,W-g,top,Math.max(top+110,f.offsetTop-(k===5?18:k===0?26:38)));
  else{const e=[...x.children].filter(c=>c.offsetWidth),a=Math.min(...e.map(c=>c.offsetLeft)),b=Math.max(...e.map(c=>c.offsetLeft+c.offsetWidth)),m=W*.035;FIT[k]=r?fitOne(k,m,a-m,top,H-(short?14:44)):fitOne(k,b+m,W-m,top,H-(short?14:44))}});
 const f=txt[6];if(f){const e=[...f.children].filter(c=>c.offsetHeight),h=e[0],c=e[e.length-1],y0=port||!short?h.offsetTop+h.offsetHeight+14:58,y1=c.offsetTop-14,w=Math.min(port?W*.7:W*.4,(y1-y0)*.56);FIT[6]=fitOne(6,(W-w)/2,(W+w)/2,y0,y1)}}
function bind(){box=UI.login?null:document.getElementById('lp');secs=box?[...box.querySelectorAll('.lp-s')]:[];txt=secs.map(s=>s.querySelector('.lp-t'));txt.forEach(x=>x._o=-1);measure();if(box)on(box,'scroll',wake,{passive:true});P=goal();wake()}
function goal(){if(!box||!tops.length)return 0;const y=box.scrollTop;let i=tops.length-1;while(i>0&&tops[i][0]>y+1)i--;return Math.min(7,i+(i===7?0:cl((y-tops[i][0])/tops[i][1])))}
const CK={},col=k=>CK[k]||(CK[k]=new T.Color(k)),v3=new T.Vector3(),q=[],lerpC=(o,a,b)=>o.copy(col(a)).lerp(col(b),th);
const NAMES=['home','home','exam','stats','lab3d','ranks','test','test'];
function wake(){if(!raf&&!dead&&shown&&!UI.paused&&!document.hidden)raf=requestAnimationFrame(frame)}
function frame(now){raf=0;if(dead)return;const real=now-last,dt=FD||Math.min(.05,real/1000||.016);last=now;
 if(box&&box.scrollTop>tail+40&&intro===1)return;   /* the footer part covers the picture: rest */
 if(upq.length)upload(Math.abs(vP)<.02);
 if(!RM||FD)t+=dt;const ez=v=>RM&&!FD?1:1-Math.exp(-dt*v);
 const g0=goal(),p0=P;P+=(g0-P)*ez(coarse?13:9);if(Math.abs(g0-P)<.0004)P=g0;const p=P;vP+=((RM?0:(P-p0)/dt)-vP)*ez(7);const rush=cl(Math.abs(vP)*.5),lean=cl(vP*.08,-.1,.1);th+=((isLight()?1:0)-th)*ez(5);if(th>.997)th=1;if(th<.003)th=0;
 sx+=(mx-sx)*ez(4.5);sy+=(my-sy)*ez(4.5);if(!down){drag+=dv*dt;dv*=.93;drag*=1-dt*.7}intro=Math.min(1,intro+dt/2.2);const iv=out(intro),m=small();
 const i=Math.min(6,Math.floor(p)),j=i+1,L=ss(seg(p,i+.45,i+1));for(let k=0;k<7;k++)q[k]=mix(PO[i][k],PO[j][k],L);
 /* theme */
 S.environment=ENV[th>.5?1:0]||ENV[0]||ENV[1];lerpC(S.fog.color,UI.login?'#0c0c0e':'#0b0c10','#f6f6f7');lerpC(sky.material.uniforms.a.value,UI.login?'#201f1e':'#1d2029','#ffffff');lerpC(sky.material.uniforms.b.value,UI.login?'#0c0c0e':'#0b0c10',UI.login?'#f4f3f1':'#eeeff2');lerpC(floor.material.uniforms.c.value,UI.login?'#0c0c0e':'#0b0c10',UI.login?'#f6f5f3':'#f1f2f4');slotM.color.copy(col('#131517')).lerp(col('#f0f0ee'),th);floor.material.uniforms.k.value=mix(.9,.82,th);
 lerpC(ivory.color,'#f6f3ec','#17171c');ivory.metalness=.85*th;ivory.roughness=mix(.3,.2,th);ivory.envMapIntensity=mix(1,.8,th);gold.envMapIntensity=goldD.envMapIntensity=mix(1.25,.92,th);lerpC(gold.color,'#f0c067','#e2a53c');goldD.color.copy(gold.color);lerpC(cardM.color,'#2b2d33','#d9dadd');lerpC(steel.color,'#b4b1ab','#e4e5e9');rim.intensity=.6*(1-th);cur.intensity=mix(3.5,0,th)*(1-seg(p,.8,1.05));dust.material.opacity=.55*(1-th);dust.visible=th<.95;
 sky.material.uniforms.r.value=W/H*.62;const shift=mix(CA[i][4],CA[j][4],L);sky.material.uniforms.m.value.set(m?0:shift*2,m?.4:.12);
 /* logo */
 const e=UI.login?0:p<4?sm(seg(p,.1,.92)):1-out(seg(p,6.57,6.95));explode(Math.max(e,1-iv));word.visible=!UI.login;if(UI.login)acting(dt,ez);else{if(conf.visible)conf.visible=false;capG.position.set(CX,CY,0);capG.rotation.set(0,0,0);tasH.rotation.z=0;logoH.scale.setScalar(1);logoH.rotation.set(0,Math.sin(t*.45)*.2+drag+(p<4?p*.7:(p-7)*.9),0);logoH.position.y=Math.sin(t*.8)*.06}
 /* phone */
 const D=drag*(i===6||j===6&&L>.5?0:1);P1.position.set(q[0],(i===6?mix(PO[6][1],PO[7][1],ss(seg(p,6.42,6.62))):q[1])+(i===3||i===4?Math.sin(PI*L)*.8:0)+(p>.8&&p<3.6?Math.sin(t*.9)*.05:0),q[2]);P1.rotation.set(q[3]+sy*.12+lean,q[4]+D+sx*.22+(p-Math.round(p))*.22,q[5]);P1.scale.setScalar(q[6]);P1.visible=!UI.login&&p>.3;P1.userData.gl.o.value=mix(-1.2,1.6,((P1.rotation.y*.6+.62+Math.sin(t*.35)*.12)%1+1)%1);P1.userData.gl.k.value=mix(.032,.012,th)*(1-dim*.4);
 let nm=NAMES[L>.5?j:i];if(nm==='exam'&&UI.pick>=0)nm+=UI.pick;const tx=shot(nm);P1.userData.s.map=tx;
 dim=Math.max(bump(p,.82,1.02,1.48,1.66),bump(p,2.82,3.02,3.48,3.66));P1.userData.s.color.setScalar(1-dim*mix(.12,.05,th));pop(C1,bump(p,.82,1.02,1.48,1.66),t,shot('home'));if(p>2.3)pop(C3,bump(p,2.82,3.02,3.48,3.66),t,shot('stats'));else C3.forEach(g=>g.visible=g.userData.hole.visible=false);
 {const a=Math.floor(RN*out(seg(p,.5,1.1))),b=Math.floor(RN*sm(seg(p,1.45,1.85)));ribbon.visible=!UI.login&&a>b;ribbon.geometry.setDrawRange(b*6,(a-b)*6);ribbon.rotation.y=p*1.6+t*.12}
 /* lab */
 const la=bump(p,3.86,4.12,4.48,4.66);lab.visible=la>.002;model+=(UI.model-model)*ez(6);if(lab.visible){const a=out(la)*(1-sm(model)),b=out(la)*sm(model);dna.scale.set(a+.001,a+.001,a+.001);atom.scale.setScalar(b+.001);dna.visible=a>.01;atom.visible=b>.01;dna.rotation.y=t*.5+drag*2+p*2;atom.rotation.y=drag*2+p;atom.userData.n.rotation.y=t*.4;el.forEach((x,k)=>x.rotation.z=k*2.1+t*(1.2+k*.25));beam.material.uniforms.a.value=la*mix(1,.8,th)}
 /* rank */
 const ra=bump(p,4.82,5.1,5.48,5.7),youX=UI.marks,you=cl(Math.round((UI.marks-360)/100*3.6+11),0,COLS-1);barG.visible=barD.visible=barY.visible=ra>.002;if(ra>.002){let ng=0,nd=0;for(let k=0;k<COLS;k++){const h=barH[k]*out(cl(ra*1.7-Math.abs(k-11)*.055));if(h<.01)continue;bo.position.set((k-11)*.27,FLOOR,1.1);bo.scale.set(1,h,1);if(k===you){barY.position.copy(bo.position);barY.scale.copy(bo.scale)}else{bo.updateMatrix();if(k<you)barG.setMatrixAt(ng++,bo.matrix);else barD.setMatrixAt(nd++,bo.matrix)}}barG.count=ng;barD.count=nd;barG.instanceMatrix.needsUpdate=barD.instanceMatrix.needsUpdate=true;barY.material.emissiveIntensity=mix(1.5,.45,th);lerpC(barD.material.color,'#1d1d23','#c9c6bf')}
 /* ring of screens */
 const ga=sm(seg(p,5.55,6))*(1-sm(seg(p,6.42,6.62))),n=ring.length;if(p>5.4){const want=UI.g+(p>6.25?1:0);G+=(want-G)*ez(down?16:8);if(p>5.9)UI.label(Math.round(G));const Rr=6.5;ring.forEach((o,k)=>{const a=(k-G)*TAU/n,x=Math.sin(a)*Rr,z=Math.cos(a)*Rr-Rr;if(k){const v=sm(cl(ga*1.6-Math.abs(((k+5)%n)-5)*.1));o.visible=v>.01&&z>-Rr*1.15;o.position.set(x,mix(-7,.05+Math.sin(t*.8+k)*.05,v),z);o.rotation.set(0,a+(1-v)*2,0);o.scale.setScalar(.9)}else{o.position.lerp(v3.set(x,.05,z),ga);o.rotation.y=mix(o.rotation.y,TAU+a,ga)}if(o.visible){const tt=shot(k===0&&p<5.75?nm:UI.F[k][0]);o.userData.s.map=tt;}})}else ring.forEach((o,k)=>{if(k)o.visible=false});
 dust.rotation.y=t*.02+p*.5;dust.material.size=mix(.05,.075,rush);dust.position.y=Math.sin(t*.12)*.4;
 /* floor marks: warm light in the dark, soft shadow in the light */
 const near=(1-seg(Math.abs(q[1]),1.5,6))*(1-ga),lo=1-e;lerpC(bMain.material.color,'#c98f3a','#1a1713');bMain.material.opacity=mix(.4,.42,th)*Math.max(near*seg(p,.5,.9),lo);bMain.scale.set(mix(3.6,6.4,lo),mix(1.3,2,lo),1);bMain.position.z=q[2]*near;bWide.material.color.copy(bMain.material.color);bWide.material.opacity=mix(.26,.3,th)*Math.max(ra,ga*(m?.3:.7));bWide.scale.set(9,4,1);bWide.position.z=ra>0?1:0;
 /* camera */
 const A=CA[i],B=CA[j],mid=Math.sin(PI*L),fi=UI.login?login3(ez):FIT[i]||[1,0,0],fj=UI.login?fi:FIT[j]||fi,far=mix(fi[0],fj[0],L);cam.position.set(mix(A[0],B[0],L)+sx*1.4,mix(A[1],B[1],L)-sy*.8+mid*.3,(mix(A[2],B[2],L)+(1-iv)*4+rush*.35)*far);cam.lookAt(0,mix(A[3],B[3],L),0);
 S.fog.near=mix(16.5,20.5,ga)*far;S.fog.far=mix(32,38,ga)*far;cam.setViewOffset(W,H,-W*mix(fi[1],fj[1],L),-H*mix(fi[2],fj[2],L),W,H);
 cur.position.set(cam.position.x*.3+sx*9+(mouse?0:Math.sin(t*.7)*5),-sy*6+1+(mouse?0:Math.cos(t*.5)*1.5),5);
 /* words */
 for(let k=0;k<txt.length;k++){const a=k===0?1:sm(seg(p,k-.16,k-.01)),b=k===7?1:1-sm(seg(p,k+.36,k+.49)),o=Math.round(Math.min(a,b)*250)/250,x=txt[k];if(x._o===o)continue;x._o=o;x.style.opacity=o;x.style.visibility=o<.01?'hidden':'visible';if(!RM)x.style.transform=`translate3d(0,${((1-a)*46-(1-b)*46).toFixed(1)}px,0)`}
 draw();if(!RM&&intro===1)pace(real,now);
 if(!RM)wake();else if(P!==g0||Math.abs(G-UI.g)>.01&&p>5.4||upq.length||Math.abs(th-(isLight()?1:0))>0||Math.abs(UI.model-model)>.01)wake()}
/* sign-in: close up while it is calm, a step back when the whole mark has to act */
function login3(ez){const a=FIT[0]||[1,0,0],b=FW||a;if(!F0)F0=a.slice();for(let n=0;n<3;n++)F0[n]+=(mix(a[n],b[n],A.zo)-F0[n])*ez(9);return F0}
/* keeps up with the screen: 60, 90, 120, 144 or 180 pictures a second, whatever it can show. One step softer only after
   two slow stretches in a row, so a single hiccup (a message, a low battery notice) never costs sharpness */
let late=0;
function pace(real,now){if(real>300||now<hold){win.length=0;return}win.push(real);if(win.length<50)return;const s=win.slice().sort((a,b)=>a-b);win.length=0;ref=Math.max(5,Math.min(ref,s[10]));
 late=s[30]>Math.max(ref*1.5,12.5)?late+1:0;if(late>1&&q0<TIER.length-1){late=0;tier(q0+1);hold=now+900}}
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
function stop(){dead=true;UI.change=()=>{};cancelAnimationFrame(raf);later.forEach(clearTimeout);off.forEach(f=>f());ro.disconnect();S.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)[].concat(o.material).forEach(m=>m.dispose())});Object.values(TX).forEach(x=>x.t!==blank&&x.t.dispose());ENV.forEach(x=>x.dispose());R.dispose();R.forceContextLoss();cv.remove()}
/* ---------- warm up: every shader and shape is prepared before the first picture, with a short speed test ---------- */
shot('home');fit(true);await tick();if(dead)return;
const see=[];S.traverse(o=>{if(!o.visible){see.push(o);o.visible=true}});S.environment=ENV[0]||ENV[1];
cam.position.set(0,1,30);cam.lookAt(0,0,0);try{if(R.compileAsync)await R.compileAsync(S,cam)}catch(e){}if(dead)return;
draw();
/* speed test: real pictures at real sharpness, timed by the screen itself after the chip has woken up */
if(!RM){let ms=0;const beat=n=>new Promise(r=>{const d=[];let l=0,c=0;const f=x=>{if(l&&c>4)d.push(x-l);l=x;if(document.hidden||dead)return r(16);draw();++c<n?requestAnimationFrame(f):r(d.sort((a,b)=>a-b)[d.length>>1])};requestAnimationFrame(f)});
 for(;;){ms=await beat(q0?12:16);if(dead)return;if(ms<24||q0>=TIER.length-1)break;tier(q0+(ms>40?2:1))}UI.ms=ms;
 if(ms>45&&!UI.force){stop();throw new Error('too slow for 3D')}}
see.forEach(o=>o.visible=false);
shown=true;last=performance.now();hold=last+2600;bind();
await new Promise(r=>{const n=()=>{raf=0;frame(performance.now());r()};if(raf)cancelAnimationFrame(raf);raf=requestAnimationFrame(n);setTimeout(r,600)});
/* the rest of the screens and the other theme's light wait until the first picture is up */
later.push(setTimeout(()=>{['exam','stats','lab3d','ranks','test'].forEach(shot)},900));
later.push(setTimeout(()=>{const l=isLight()?0:1;if(!dead&&!ENV[l]){ENV[l]=studio(!!l);win.length=0;hold=performance.now()+600;wake()}},2600));
return{bind,wake,measure:()=>{measure();wake()},film:d=>{FD=d;frame(last+d*1000);FD=0},   /* film: one picture, d seconds later (checks) */
 info:()=>({tier:q0,dpr,ref,calls:R.info.render.calls,P,mirror,late}),
 stop}
}
