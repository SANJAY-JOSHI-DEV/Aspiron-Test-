/* "Explain like a teacher": the written explanation of a result question is written out by a small pen and read aloud
   by the phone's own voice. Loaded only when the student taps the button (app4.js teachOpen). Nothing is stored or
   sent anywhere: it reads the text the result already has. No paid service. */
(function(){
'use strict';
const HI_R='U+0900-097F,U+200B-200D,U+20B9,U+25CC',EN_R='U+0000-00FF,U+0131,U+0152-0153,U+2013-2014,U+2018-201D,U+2022,U+2026,U+2212,U+2215';
const face=w=>[['latin',EN_R],['devanagari',HI_R]].map(([s,r])=>`@font-face{font-family:AspKalam;font-weight:${w};font-display:swap;src:url(lib/kalam/kalam-${s}-${w}-normal.woff2?v=1) format('woff2');unicode-range:${r}}`).join('');
const fs=document.createElement('style');fs.textContent=face(300)+face(400);document.head.appendChild(fs);

const CSS=`:host{position:fixed;inset:0;z-index:2147483000;display:block}
*{box-sizing:border-box;margin:0;padding:0}
.ap{position:absolute;inset:0;display:flex;flex-direction:column;background:#f5f5f3;color:#1d1e22;font:15px/1.5 system-ui,-apple-system,sans-serif}
.in{width:100%;max-width:620px;margin:0 auto;padding:0 12px}
button{font:600 14px system-ui,-apple-system,sans-serif;color:#1d1e22;background:#fff;border:1px solid #e4e4e0;border-radius:12px;height:42px;padding:0 13px;cursor:pointer}
button:disabled{opacity:.35;cursor:default}
.hd{flex:none;padding-top:10px}
.top{display:flex;align-items:center;gap:10px}.top b{flex:1;font-size:16px}
.lg{display:flex;gap:4px;background:#e9e9e5;border-radius:13px;padding:4px;margin-top:10px}
.lg button{flex:1;height:34px;border:0;background:none;color:#5e6066;border-radius:10px}
.lg button.on{background:#1d1e22;color:#fff}.lg[hidden],.lg button[hidden]{display:none}
.pr{display:flex;justify-content:space-between;gap:10px;font-size:13px;color:#5e6066;margin-top:10px}
.pr b{color:#1d1e22}
.tr{height:3px;background:#e4e4e0;border-radius:3px;margin-top:5px;overflow:hidden}.tr i{display:block;height:100%;width:0;background:#b08945;transition:width .35s}
.sc{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding:10px 0}
.sc>.in{min-height:100%;display:flex;flex-direction:column}
details{background:#fff;border:1px solid #e4e4e0;border-radius:14px;padding:10px 14px;margin-bottom:10px}
summary{font-weight:600;cursor:pointer}
.q{margin-top:8px;white-space:pre-wrap;overflow-wrap:anywhere}.q img{display:block;max-width:100%;max-height:220px;margin-top:8px}
.paper{position:relative;flex:1 0 auto;background:linear-gradient(90deg,transparent 26px,#efc9c4 26px 27px,transparent 27px),repeating-linear-gradient(transparent 0 35px,#ece6d8 35px 36px) #fffdf8;border:1px solid #e4e4e0;border-radius:18px;box-shadow:0 14px 30px -22px rgba(0,0,0,.35);padding:14px 16px 30px 38px;min-height:240px;font-family:AspKalam,cursive;font-weight:300;font-size:20px;line-height:36px;color:#1f3274;overflow-wrap:anywhere}
.l{min-height:36px}
.l>span:not(.w):not(.box),.box>span:not(.w){display:inline}
.paper>.l.h{margin-top:36px}.paper>.l.h:first-of-type{margin-top:0}
.w{display:inline-block;position:relative;white-space:pre;max-width:100%;clip-path:polygon(0 0,0 0,0 0)}
.h{font-weight:400;color:#8a6a2c}.red{color:#c2362b}.green{color:#1d7a4c;font-weight:400}
.math{text-align:center}
.hl .w{background:linear-gradient(transparent 55%,#f6dfa0 55% 88%,transparent 88%)}
.box{width:max-content;max-width:100%;margin:0 auto;padding:0 14px;border:1.6px solid transparent;border-radius:46% 4% 44% 5%/8% 46% 6% 44%;transition:border-color .5s}
.box.in2{border-color:#c2362b}
.pic{display:block;max-width:100%;margin:6px auto;border-radius:8px}
.pen{position:absolute;left:0;top:0;width:44px;height:44px;pointer-events:none;opacity:0;z-index:3;overflow:visible}
.ft{flex:none;background:#fff;border-top:1px solid #e4e4e0;padding:9px 0 calc(9px + env(safe-area-inset-bottom,0px))}
.cap{font-size:14.5px;line-height:1.55;max-height:96px;overflow-y:auto;margin-bottom:9px;background:#f7f1e4;border-radius:4px 14px 14px 14px;padding:9px 12px}
.cap small{display:block;font-size:12px;font-weight:700;color:#8a6a2c}.cap mark{background:#f6dfa0;color:inherit;border-radius:3px}
.cap:empty{display:none}
.ctl{display:flex;gap:8px}.ctl .go{flex:1;background:#1d1e22;border-color:#1d1e22;color:#fff;height:48px}.ctl button{height:48px}
.set{display:flex;gap:8px;margin-top:8px}.set button{height:36px;font-size:13px}.set button:last-child{margin-left:auto}
.set button.on{background:#f4ecdc;border-color:#b08945}`;

// a small ball pen; the nib is the bottom left corner
const PEN='<svg class="pen" viewBox="0 0 44 44" aria-hidden="true"><g transform="translate(0 44) rotate(45)"><path d="M0 0L-2.2-6h4.4z" fill="#4a4d55"/><path d="M-2.2-6h4.4l1.2-7h-6.8z" fill="#c9cbd0"/><rect x="-3.8" y="-25" width="7.6" height="12" fill="#23262d"/><rect x="-3.8" y="-52" width="7.6" height="27" rx="2.6" fill="#2b3f8f"/><rect x="-1.9" y="-50" width="1.8" height="23" rx=".9" fill="#7f8fd0"/><rect x="2.6" y="-48" width="2.2" height="17" rx="1.1" fill="#d9dbe0"/></g></svg>';

const hasHi=s=>/[\u0904-\u0963]/.test(s);
const isHing=s=>(s.toLowerCase().match(/\b(hai|hain|ka|ki|ke|se|mein|karo|karte|yahan|yeh|isliye|toh|aur|nahi|hoga|lagega)\b/g)||[]).length>=3;
const WORDS={hi:{you:'आपने चुना',right:'सही उत्तर',skip:'आपने इसे छोड़ दिया था',ans:'उत्तर',mist:'आपकी गलती यहाँ हुई:'},
  hing:{you:'Aapne chuna',right:'Sahi answer',skip:'Aapne ise chhod diya tha',ans:'Answer',mist:'Aapki galti yahan hui:'},
  en:{you:'You chose',right:'Correct answer',skip:'You skipped this one',ans:'Answer',mist:'Here is your mistake:'}};
const nice=x=>x.replace(/\^2(?!\d)/g,'²').replace(/\^3(?!\d)/g,'³').replace(/sqrt/g,'√').replace(/->/g,'→');
function spoken(s){const h=hasHi(s);return s.replace(/m\/s(\^2|²)/g,h?'मीटर प्रति सेकंड स्क्वेयर':'metres per second squared').replace(/m\/s\b/g,h?'मीटर प्रति सेकंड':'metres per second')
  .replace(/\^2|²/g,h?' का वर्ग ':' squared ').replace(/\^3|³/g,h?' का घन ':' cubed ').replace(/√|sqrt/g,h?' वर्गमूल ':' root of ').replace(/=/g,h?' बराबर ':' equals ').replace(/÷/g,h?' भाग ':' divided by ').replace(/×/g,h?' गुणा ':' into ').replace(/ [−-] /g,' minus ').replace(/->|→/g,h?' से ':' gives ')}

// The explanation as typed -> {hi|en|hing: text}. A line [HI], [EN] or [HINGLISH] starts that language.
function split(text){
  const out={},re=/^\s*\[\s*(hi|hindi|हिंदी|en|english|hinglish)\s*\]\s*$/i;let cur=null,head=[];
  for(const l of String(text||'').replace(/\r/g,'').split('\n')){const m=l.match(re);
    if(m){const k=/^(hi$|hindi|हिंदी)/i.test(m[1])?'hi':/^hinglish/i.test(m[1])?'hing':'en';cur=out[k]=out[k]||[]}else (cur||head).push(l)}
  if(!cur){const t=head.join('\n');return{[hasHi(t)?'hi':isHing(t)?'hing':'en']:t}}
  for(const k in out)out[k]=out[k].join('\n').trim();
  for(const k in out)if(!out[k])delete out[k];
  return out}
// open: what the teacher says first, before explaining
const TITLES={hi:{open:'देखो बेटा, इसका solution ये है।',start:'चलिए शुरू करें',step:'कदम',mist:'गलती कहाँ हुई',pic:'चित्र देखो'},
  hing:{open:'देखो बेटा, इसका solution ये है।',start:'Chalo shuru karein',step:'Step',mist:'Galti kahan hui',pic:'Picture dekho'},
  en:{open:'Look, here is how we solve this one.',start:"Let's start",step:'Step',mist:'Where it slipped',pic:'Look at this'}};
// text of one language -> steps; a step is [ {lines:[{t,c,box}], say} ]. Lines starting ">" are only spoken.
function parse(d,lang){
  const W=WORDS[lang],T=TITLES[lang],L='ABCD',has=j=>j!=null&&j>=0&&j<4,opt=j=>`${L[j]}${d.options&&d.options[j]?'. '+d.options[j]:''}`;
  const steps=[];
  if(has(d.answer)){const lines=[];if(has(d.pick)&&d.pick!==d.answer)lines.push({t:`${W.you}: ${opt(d.pick)}`,c:'red'});lines.push({t:`${W.right}: ${opt(d.answer)}`,c:'green'});
    steps.push({title:T.start,beats:[{lines,say:T.open}]})}
  let step=null,open=null,skip=false;
  const end=()=>{if(open){if(!open.say)open.auto=true,open.say=open.lines.map(x=>x.t).join(hasHi(open.lines.map(x=>x.t).join(''))?'। ':'. ');step.beats.push(open);open=null}};
  const newStep=title=>{end();if(step&&!step.beats.length)steps.pop();step={title:title||'',beats:[]};steps.push(step)};
  for(let l of (split(d.explanation)[lang]||'').split('\n')){l=l.trim();let m;
    if(!l){skip=false;if(step&&(step.beats.length||open))newStep();continue}
    if(m=l.match(/^(?:step|कदम)(?:\s*\d+)?\s*[:\-–]\s*(.*)$/i)){skip=false;newStep(m[1]);continue}
    if(m=l.match(/^(?:गलती|galti|mistake)\s+([A-D])\s*:\s*(.*)$/i)){skip=L.indexOf(m[1].toUpperCase())!==d.pick;if(skip)continue;newStep(T.mist);l=m[2];if(!l)continue;l='!'+l}
    if(skip)continue;
    if(!step)newStep();
    if(l[0]==='>'){const s=l.slice(1).trim();if(!s)continue;if(open){open.say+=(open.say?' ':'')+s;open.told=true}else{const b=step.beats[step.beats.length-1];if(b)b.say+=' '+s;else open={lines:[],say:s,told:true}}continue}
    if(open&&open.told)end();
    const mist=l[0]==='!',t=nice(mist?l.slice(1):l);
    const x=mist?{t,c:'red'}:/^(उत्तर|uttar|answer|ans)\s*:/i.test(t)?{t,c:'math',box:1}:/^(याद रखो|yaad rakho|remember|trick)/i.test(t)?{t,c:'hl'}
      :t.length<60&&t.endsWith(':')?{t,c:'h'}:{t,c:t.length<40&&t.includes('=')&&!hasHi(t)?'math':''};
    open=open||{lines:[],say:''};open.lines.push(x)}
  end();if(step&&!step.beats.length)steps.pop();
  // a step where the pen has its own ">" talk keeps it; a long plain line is its own beat
  steps.forEach((s,i)=>{if(!s.title)s.title=`${T.step} ${i+(has(d.answer)?0:1)}`});
  if(d.eimg)steps.push({title:T.pic,pic:d.eimg,beats:[]});
  return steps}
// lines with no ">" talk are read one at a time, so the voice stays with the pen
function fine(steps){steps.forEach(s=>{s.beats=[].concat(...s.beats.map(b=>b.auto&&b.lines.length>1?b.lines.map(x=>({lines:[x],say:x.t})):[b]))});return steps}

// Hinglish is spoken as a class teacher speaks: Hindi sentences, the science words in English ("atom", not "परमाणु")
const TERMS=new Map('परमाणु=atom अणु=molecule इलेक्ट्रॉन=electron प्रोटॉन=proton आयन=ion द्रव्यमान=mass ऊर्जा=energy आवेश=charge विभव=potential ऊष्मा=heat ताप=temperature दाब=pressure आयतन=volume घनत्व=density क्षेत्रफल=area त्रिज्या=radius व्यास=diameter दूरी=distance विस्थापन=displacement वेग=velocity चाल=speed त्वरण=acceleration संवेग=momentum आघूर्ण=moment घर्षण=friction गतिज=kinetic स्थितिज=potential विद्युत=electric प्रकाश=light कोण=angle रेखा=line बिंदु=point वक्र=curve अक्ष=axis समीकरण=equation सूत्र=formula अनुपात=ratio प्रतिशत=percent औसत=average गुणांक=coefficient मात्रक=unit अभिक्रिया=reaction अभिकारक=reactant उत्पाद=product अम्ल=acid क्षार=base विलयन=solution विलेय=solute सांद्रता=concentration मोलरता=molarity मोललता=molality ऑक्सीकरण=oxidation अपचयन=reduction ऑक्सीकारक=oxidising_agent अपचायक=reducing_agent आबंध=bond बंध=bond तत्व=element यौगिक=compound धातु=metal ठोस=solid द्रव=liquid मिश्रण=mixture साम्य=equilibrium एन्थैल्पी=enthalpy एन्ट्रॉपी=entropy कक्षक=orbital ऑक्सीजन=oxygen हाइड्रोजन=hydrogen नाइट्रोजन=nitrogen कार्बन=carbon वायु=air विसरण=diffusion परासरण=osmosis कोशिका=cell कोशिकाद्रव्य=cytoplasm केंद्रक=nucleus केंद्रिका=nucleolus झिल्ली=membrane भित्ति=wall गुणसूत्र=chromosome ऊतक=tissue अंग=organ रक्त=blood रुधिर=blood हृदय=heart फेफड़े=lungs फेफड़ों=lungs वृक्क=kidney यकृत=liver मस्तिष्क=brain त्वचा=skin अस्थि=bone उपास्थि=cartilage पेशी=muscle तंत्रिका=nerve धमनी=artery शिरा=vein निलय=ventricle अलिंद=atrium कपाट=valve ग्रंथि=gland मूत्र=urine श्वसन=respiration अवशोषण=absorption संश्लेषण=synthesis विभाजन=division जनन=reproduction बीजाणु=spore जीवाणु=bacteria कवक=fungi पादप=plant जंतु=animal वसा=fat वर्णक=pigment कथन=statement अभिकथन=assertion कारण=reason विकल्प=option उत्तर=answer व्याख्या=explanation चरण=step सत्य=true असत्य=false अतः=इसलिए तथा=और परंतु=लेकिन परन्तु=लेकिन'.split(' ').map(x=>x.split('=')));
const english=s=>s.replace(/[ऀ-ॣ॰-ॿ]+/g,w=>{if(TERMS.has(w))return TERMS.get(w).replace('_',' ');
  const m=/^(.+?)(ओं|एँ)$/.exec(w),t=m&&TERMS.get(m[1]);return t?t.replace('_',' ')+(/[^s]$/.test(t)?'s':''):w});

// Both solutions, no typed Hinglish: the pen writes the English one and the voice says the Hindi one. The two need not have
// the same number of lines, so the spoken parts are spread over the written ones in order.
function mix(d,en,hi){
  const get=(t,l)=>fine(parse(Object.assign({},d,{explanation:`[${l}]\n${t}`,eimg:''}),l));
  const has=d.answer!=null&&d.answer>=0&&d.answer<4,w=get(en,'en'),h=get(hi,'hi'),n=has?1:0;
  const flat=s=>[].concat(...s.slice(n).map(x=>x.beats)),wb=flat(w),says=flat(h).map(b=>b.say);
  wb.forEach((b,i)=>{const got=says.slice(Math.floor(i*says.length/wb.length),Math.floor((i+1)*says.length/wb.length));b.say=english(got.join(' '))});
  if(has)w[0].beats[0].say=parse(Object.assign({},d,{explanation:'',eimg:''}),'hing')[0].beats[0].say;
  if(d.eimg)w.push({title:TITLES.en.pic,pic:d.eimg,beats:[]});
  return w}

const LANGS=[['hi','हिंदी'],['en','English'],['hing','Hinglish']];
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
let live=null;
function open(d){
  close(true);
  const host=document.createElement('div'),root=host.attachShadow({mode:'open'});
  root.innerHTML=`<style>${CSS}</style><div class="ap" role="dialog" aria-modal="true" aria-label="Teacher explains">
<div class="hd"><div class="in"><div class="top"><b>Q${(d.n|0)+1} · Teacher explains</b><button data-k="x" aria-label="Close">✕</button></div><div class="lg">${LANGS.map(l=>`<button data-l="${l[0]}">${l[1]}</button>`).join('')}</div><div class="pr"><b class="tt"></b><span class="of"></span></div><div class="tr"><i></i></div></div></div>
<div class="sc"><div class="in"><details><summary>Question</summary><div class="q"></div></details><div class="paper">${PEN}</div></div></div>
<div class="ft"><div class="in"><div class="cap" aria-live="off"></div><div class="ctl"><button data-k="b">Back</button><button class="go" data-k="p">Pause</button><button data-k="n">Next</button></div><div class="set"><button data-k="v">Voice</button><button data-k="s">1×</button></div></div></div></div>`;
  const $=s=>root.querySelector(s),sc=$('.sc'),paper=$('.paper'),pen=$('.pen'),cap=$('.cap'),qbox=$('.q'),synth=window.speechSynthesis;
  qbox.textContent=d.q||'';
  if(d.img){const i=new Image();i.src=d.img;i.alt='Question picture';qbox.appendChild(i)}
  const before=document.activeElement,over=document.body.style.overflow;document.body.style.overflow='hidden';
  document.body.appendChild(host);$('[data-k=x]').focus();
  let texts=split(d.explanation),lang=Object.keys(texts)[0]||'en',steps=[],at=null;
  const tagged=/^\s*\[\s*(hi|hindi|हिंदी|en|english|hinglish)\s*\]\s*$/im.test(d.explanation||'');
  // the text of one language for parse(): the explanation as typed, or the other medium's solution from the server
  let mixed=false;
  const of=l=>l==='hing'&&mixed?mix(d,texts.en,texts.hi):fine(parse(tagged?d:Object.assign({},d,{explanation:`[${l==='hing'?'hinglish':l}]\n${texts[l]||''}`}),l));
  function choose(){if(texts.en&&texts.hi&&!texts.hing){texts=Object.assign({},texts,{hing:texts.en});mixed=true}
    const want=store.get('asp_tch_lang');lang=texts[want]?want:texts[d.medium]?d.medium:texts[lang]?lang:Object.keys(texts)[0]||'en';steps=of(lang)}
  let cur=0,tok=0,paused=false,playing=false,voice=!!synth,sp=1,instant=false,msPer=75,utt=null,done=false;
  const alive=t=>{if(t!==tok)throw 0};
  const frame=()=>new Promise(requestAnimationFrame);
  async function tween(ms,fn,t,pace){let e=0,l=performance.now();while(!instant){const n=await frame();alive(t);if(!paused)e+=Math.max(0,n-l)*(pace?pace():sp);l=n;const p=Math.min(1,e/ms);fn(p);if(p>=1)return}fn(1)}
  function move(x,y,lift){const r=paper.getBoundingClientRect(),px=x-r.left,py=y-r.top;at={x:px,y:py};pen.style.opacity=instant?0:1;
    pen.style.transform=`translate(${px}px,${py-44-(lift||0)}px)`;pen.style.filter=`drop-shadow(${2+(lift||0)/2}px ${3+(lift||0)}px 2px rgba(0,0,0,.22))`}
  async function travel(x,y,t,pace){const r=paper.getBoundingClientRect(),from=at||{x:r.width-60,y:30},tx=x-r.left,ty=y-r.top,dist=Math.hypot(tx-from.x,ty-from.y);
    await tween(Math.min(220,70+dist*.4),p=>{const e=p*p*(3-2*p),n=paper.getBoundingClientRect();move(n.left+from.x+(tx-from.x)*e,n.top+from.y+(ty-from.y)*e,Math.sin(Math.PI*p)*Math.min(7,2+dist/30))},t,pace)}
  function follow(el){const b=el.getBoundingClientRect().bottom,max=sc.getBoundingClientRect().bottom-30;if(!instant&&b>max)sc.scrollBy({top:b-max+60,behavior:'smooth'})}
  const cx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  // where the ink of a word is: top and bottom of each column, and the Hindi head line
  function ink(el,text){const cv=cx.canvas,st=getComputedStyle(el),H=el.offsetHeight||36,W=Math.max(1,Math.ceil(el.offsetWidth)),P=10;cv.width=W+P*2;cv.height=H+P*2;
    cx.font=`${st.fontWeight} ${st.fontSize} AspKalam,cursive`;const m=cx.measureText(text),a=m.fontBoundingBoxAscent||16,base=(H-a-(m.fontBoundingBoxDescent||8))/2+a;cx.fillText(text,P,base+P);
    const px=cx.getImageData(0,0,cv.width,cv.height).data,on=(x,y)=>px[(y*cv.width+x)*4+3]>90;let head=null;
    if(/[\u0904-\u0939]/.test(text)){let best=0;for(let y=0;y<base+P-6;y++){let n=0;for(let x=0;x<cv.width;x++)n+=on(x,y);if(n>best){best=n;head=y-P}}}
    const from=Math.max(0,Math.round((head===null?-P:head+3)+P)),col=[];
    for(let x=0;x<W;x++){let lo=null,hi=0;for(let y=from;y<cv.height;y++)if(on(x+P,y)){if(lo===null)lo=y-P;hi=y-P}col.push(lo===null?null:(lo+hi)/2)}
    return{W,H,head,col,mid:base-6}}
  // pace() lets the pen go faster or slower while it writes, to stay with the voice
  async function write(line,text,t,pace){
    const spans=text.split(/(\s+)/).filter(Boolean).map(w=>{const s=document.createElement('span');s.className='w';s.textContent=w;line.appendChild(s);return s});
    for(const s of spans){const word=s.textContent;
      if(instant||!word.trim()){s.style.clipPath='none';continue}
      follow(s);const g=ink(s,word),W=g.W,H=g.H,cut=g.head===null?-12:g.head+3;let y=g.mid;
      const yAt=x=>{const c=g.col[Math.min(W-1,Math.floor(x))];if(c!=null)y+=(c-y)*.18;return y};
      const r0=s.getBoundingClientRect();await travel(r0.left,r0.top+y,t,pace);
      await tween(70+W*6,p=>{const x=W*p+(p>=1?6:0),r=s.getBoundingClientRect();
        s.style.clipPath=`polygon(-5px ${cut}px,${x}px ${cut}px,${x}px ${H+12}px,-5px ${H+12}px)`;move(r.left+Math.min(W,x),r.top+yAt(W*p))},t,pace);
      if(g.head!==null){const r=s.getBoundingClientRect();await travel(r.left,r.top+g.head,t,pace);
        await tween(50+W*1.7,p=>{const x=W*p+(p>=1?6:0),r=s.getBoundingClientRect();
          s.style.clipPath=`polygon(-5px -12px,${x}px -12px,${x}px ${cut}px,${W+6}px ${cut}px,${W+6}px ${H+12}px,-5px ${H+12}px)`;move(r.left+Math.min(W,x),r.top+g.head)},t,pace)}
      s.style.clipPath='none'}}
  const voices=code=>{const all=synth?synth.getVoices():[];return all.filter(v=>v.lang.slice(0,2)===code).sort((a,b)=>score(b)-score(a))};
  const score=v=>(/in$/i.test(v.lang)?4:0)+(/natural|neural|online|premium|enhanced/i.test(v.name)?3:0)+(/google/i.test(v.name)?2:0);
  const code=()=>lang==='en'?'en':'hi';
  // the words being said are shown under the board, the current one marked
  function caption(text,a,n){cap.textContent='';if(!text)return;const s=document.createElement('small');s.textContent=lang==='en'?'Listen':lang==='hi'?'सुनिए':'Suniye';cap.append(s);
    if(n){const m=document.createElement('mark');m.textContent=text.slice(a,a+n);cap.append(text.slice(0,a),m,text.slice(a+n));cap.scrollTop=m.offsetTop-cap.offsetTop-30}else cap.append(text)}
  // long talk is said a sentence at a time (some phones stop a long one half way)
  const bits=s=>s.match(/.+?(?:(?:।|[.?!](?=\s|$))|$)\s*/g)||[s];
  async function say(text,t,state){
    caption(text);
    if(!text||!voice||!synth||instant){state.done=true;return}
    let base=0;
    for(const bit of bits(text)){
      alive(t);if(!voice||instant)break;
      const c=hasHi(bit)?'hi':code()==='hi'&&lang!=='en'?'hi':'en',u=new SpeechSynthesisUtterance(spoken(bit)),list=voices(c),pick=list[0];
      u.lang=c==='hi'?'hi-IN':'en-IN';if(pick)u.voice=pick;u.rate=Math.min(2,.95*sp);
      const b0=base,same=u.text===bit;u.onboundary=e=>{if(t===tok&&same&&e.name!=='sentence'){const w=/^\S+/.exec(bit.slice(e.charIndex));if(w)caption(text,b0+e.charIndex,w[0].length)}};
      const t0=performance.now();utt=u;
      await new Promise(ok=>{let waited=0;const fin=()=>{clearInterval(tm);ok()},tm=setInterval(()=>{if(!paused)waited+=250;if(waited>3000+bit.length*180||t!==tok)fin()},250);u.onend=u.onerror=fin;synth.speak(u)});
      const took=performance.now()-t0;if(!paused&&bit.length>25&&took>900)msPer=msPer*.5+took*sp/bit.length*.5;
      base+=bit.length}
    state.done=true}
  const stop=()=>{synth&&synth.cancel();synth&&synth.resume()};
  function ui(){
    const st=steps[cur];$('.tt').textContent=st?st.title:'';$('.of').textContent=steps.length?`${cur+1} / ${steps.length}`:'';
    $('.tr i').style.width=steps.length?((cur+(done?1:.5))/steps.length*100)+'%':'0';
    $('[data-k=p]').textContent=playing?(paused?'Play':'Pause'):done?'Watch again':'Play';
    $('[data-k=b]').disabled=cur<=0;$('[data-k=n]').disabled=cur>=steps.length-1;
    $('[data-k=v]').classList.toggle('on',voice);
    const many=Object.keys(texts).length>1;$('.lg').hidden=!many;root.querySelectorAll('[data-l]').forEach(b=>{b.hidden=!texts[b.dataset.l];b.classList.toggle('on',b.dataset.l===lang)})}
  function clear(){[...paper.children].forEach(c=>c!==pen&&c.remove());at=null;pen.style.opacity=0;sc.scrollTop=0}
  const newLine=x=>{const line=document.createElement('div');line.className='l '+(x.c||'');paper.appendChild(line);let into=line;if(x.box){into=document.createElement('div');into.className='box';line.appendChild(into)}return into};
  const head=i=>{if(i)newLine({c:'h'}).textContent=steps[i].title};
  const picture=src=>{const i=new Image();i.className='pic';i.alt='Explanation picture';i.src=src;paper.appendChild(i);return i};
  // the steps before the one being taught are put on the board at once
  function written(n){for(let i=0;i<n;i++){head(i);for(const b of steps[i].beats)for(const x of b.lines){const into=newLine(x);into.textContent=x.t;if(x.box)into.classList.add('in2')}}}
  async function run(from){
    const t=++tok;stop();cur=Math.max(0,Math.min(from,steps.length-1));paused=false;playing=true;done=false;instant=false;clear();caption('');ui();
    try{
      try{await Promise.all([300,400].map(w=>document.fonts.load(w+' 20px AspKalam','aअ')))}catch(e){}
      alive(t);written(cur);
      for(;cur<steps.length;cur++){
        const st=steps[cur];instant=false;ui();head(cur);if(paper.lastElementChild)follow(paper.lastElementChild);
        if(st.pic){picture(st.pic).onload=e=>follow(e.target);await tween(2500,()=>{},t,()=>sp)}
        for(const beat of st.beats){
          const state={done:false},said=say(beat.say,t,state).catch(e=>{if(e!==0)console.error(e)}),chars=beat.lines.reduce((n,x)=>n+x.t.length,0);
          // how long the talk will take against how long the pen needs: the pen slows down or speeds up to match
          const speed=voice&&synth?Math.max(.55,Math.min(2.2,chars*105/Math.max(1,beat.say.length*msPer*.85))):1;
          const pace=()=>state.done&&voice?sp*2.4:sp*speed;
          for(const x of beat.lines){
            const into=newLine(x);
            await write(into,x.t,t,pace);if(x.box)into.classList.add('in2')}
          pen.style.opacity=0;await said;
          if(!instant)await tween(voice?250:600+beat.say.length*30,()=>{},t,()=>sp);
          while(paused){await frame();alive(t)}}
        if(cur===steps.length-1)break;
        if(!instant)await tween(700,()=>{},t,()=>sp)}
      playing=false;done=true;pen.style.opacity=0;ui()
    }catch(e){if(e!==0)throw e}}
  function pause(v){if(!playing||paused===v)return;paused=v;if(synth)v?synth.pause():synth.resume();ui()}
  function setLang(l){if(!texts[l])return;lang=l;store.set('asp_tch_lang',l);steps=of(l);run(0)}
  root.addEventListener('click',e=>{const b=e.target.closest('button'),k=b&&b.dataset.k;
    if(b&&b.dataset.l){if(b.dataset.l!==lang)setLang(b.dataset.l)}
    else if(k==='x')close();
    else if(k==='p')playing?pause(!paused):run(done?0:cur);
    else if(k==='b')run(cur-1);
    else if(k==='n')run(cur+1);
    else if(k==='v'){voice=!voice&&!!synth;if(!voice)stop();run(cur)}
    else if(k==='s'){sp=sp===1?1.25:sp===1.25?1.5:sp===1.5?.8:1;b.textContent=sp+'×'}
    else if(!b&&e.target.closest('.paper'))pause(!paused)});
  if(!synth) $('[data-k=v]').disabled=true;
  const key=e=>{if(e.key==='Escape'){e.stopPropagation();close()}};
  // the phone's Back button closes this page only
  // (window.TCHPOP tells v3.js that this step back is not its own; it is cleared after every listener has run)
  const free=()=>setTimeout(()=>{if(!live)window.TCHPOP=false});
  const pop=()=>{close(true,true);free()};
  const hide=()=>{if(document.hidden)pause(true)};
  addEventListener('keydown',key,true);addEventListener('popstate',pop);document.addEventListener('visibilitychange',hide);
  try{history.pushState(Object.assign({},history.state,{teach:1}),'');window.TCHPOP=true}catch(e){}
  live={end(fromBack){tok++;stop();host.remove();document.body.style.overflow=over;
    removeEventListener('keydown',key,true);removeEventListener('popstate',pop);document.removeEventListener('visibilitychange',hide);
    if(!fromBack){if(history.state&&history.state.teach){addEventListener('popstate',()=>setTimeout(()=>{if(!live)window.TCHPOP=false}),{once:true});history.back()}else window.TCHPOP=false}
    before&&before.focus&&before.focus()}};
  // the other medium's solution is asked for once; without it (or offline) the explanation plays as it is
  const begin=()=>{choose();run(0)};
  if(tagged||!d.both)begin();
  else{const me=live,late=new Promise(ok=>setTimeout(ok,3000));
    Promise.race([Promise.resolve().then(d.both).catch(()=>null),late]).then(r=>{if(live!==me)return;
      if(r&&r.ok){const t={};for(const k of ['hi','en'])if(String(r[k]||'').trim())t[k]=r[k];
        // the same words saved in both places are one language, not two
        if(t.hi&&t.en&&t.hi.trim()===t.en.trim())delete t[hasHi(t.hi)?'en':'hi'];
        if(Object.keys(t).length)texts=t}
      begin()})}
}
function close(silent,fromBack){const x=live;live=null;if(x)x.end(fromBack||(silent===true))}
window.Teach={open,close,parse,split};
})();
