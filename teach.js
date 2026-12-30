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
.sc{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;background:#f5f5f3;color:#1d1e22;font:15px/1.5 system-ui,-apple-system,sans-serif;padding:0 12px 96px;overscroll-behavior:contain}
.wr{max-width:600px;margin:0 auto}
.top{position:sticky;top:0;z-index:4;display:flex;align-items:center;gap:10px;padding:10px 0;background:#f5f5f3}
.top b{flex:1;font-size:16px}
button{font:600 14px system-ui,-apple-system,sans-serif;color:#1d1e22;background:#fff;border:1px solid #e4e4e0;border-radius:12px;height:42px;padding:0 13px;cursor:pointer}
button.on{background:#f4ecdc;border-color:#b08945}
.q{background:#fff;border:1px solid #e4e4e0;border-radius:16px;padding:12px 14px;margin-bottom:10px;white-space:pre-wrap;overflow-wrap:anywhere}
.q img{display:block;max-width:100%;max-height:220px;margin-top:8px}
.paper{position:relative;background:#fffdf8 repeating-linear-gradient(transparent 0 35px,#ece6d8 35px 36px);border:1px solid #e4e4e0;border-radius:16px;padding:14px 16px 30px;min-height:380px;font-family:AspKalam,cursive;font-weight:300;font-size:20px;line-height:36px;color:#1f3274;overflow-wrap:anywhere}
.l{min-height:36px}.gap{height:36px;min-height:0}
.w{display:inline-block;position:relative;white-space:pre;max-width:100%;clip-path:polygon(0 0,0 0,0 0)}
.h{font-weight:400;color:#8a6a2c}.red{color:#c2362b}.green{color:#1d7a4c;font-weight:400}
.math{text-align:center}
.hl .w{background:linear-gradient(transparent 55%,#f6dfa0 55% 88%,transparent 88%)}
.box{width:max-content;max-width:100%;margin:0 auto;padding:0 14px;border:1.6px solid transparent;border-radius:46% 4% 44% 5%/8% 46% 6% 44%;transition:border-color .5s}
.box.in{border-color:#c2362b}
.pic{display:block;max-width:100%;margin:6px auto;border-radius:8px}
.pen{position:absolute;left:0;top:0;width:44px;height:44px;pointer-events:none;opacity:0;z-index:3;overflow:visible}
.bar{position:absolute;left:0;right:0;bottom:0;background:#fff;border-top:1px solid #e4e4e0;padding:9px 12px calc(9px + env(safe-area-inset-bottom,0px))}
.bar div{display:flex;gap:8px;max-width:600px;margin:0 auto}
.bar .go{flex:1;background:#1d1e22;border-color:#1d1e22;color:#fff}
.note{font-size:13px;color:#5e6066;margin:0 0 8px}.note:empty{display:none}`;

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

// the explanation as it was typed -> what the pen writes
function parse(d){
  const text=String(d.explanation||'').replace(/\r/g,''),lang=hasHi(text)?'hi':isHing(text)?'hing':'en',W=WORDS[lang],L='ABCD';
  const has=j=>j!=null&&j>=0&&j<4,opt=j=>`${L[j]}${d.options&&d.options[j]?'. '+d.options[j]:''}`,out=[];
  if(has(d.answer)){
    if(!has(d.pick))out.push({t:W.skip,c:'h'});else if(d.pick!==d.answer)out.push({t:`${W.you}: ${opt(d.pick)}`,c:'red'});
    out.push({t:`${W.right}: ${opt(d.answer)}`,c:'green'},{gap:1})}
  let lines=text.split('\n');
  // one long paragraph: one sentence on a line
  lines=[].concat(...lines.map(l=>l.length>90?l.match(/.+?(?:(?:।|[.?!](?=\s|$))|$)\s*/g)||[l]:[l]));
  for(let l of lines){l=l.trim();let m;
    if(!l){if(out.length&&!out[out.length-1].gap)out.push({gap:1});continue}
    if(m=l.match(/^(?:गलती|galti|mistake)\s+([A-D])\s*:\s*(.*)$/i)){if(L.indexOf(m[1].toUpperCase())===d.pick)out.push({t:W.mist,c:'h red'},{t:nice(m[2]),c:'red'});continue}
    const t=nice(l);
    if(/^(उत्तर|uttar|answer|ans)\s*:/i.test(t))out.push({t,c:'math',box:1});
    else if(/^(याद रखो|yaad rakho|remember|trick)/i.test(t))out.push({t,c:'hl'});
    else if(t.length<60&&t.endsWith(':'))out.push({t,c:'h'});
    else out.push({t,c:t.length<40&&t.includes('=')&&!hasHi(t)?'math':''})}
  return{lang,out}}

let live=null;
function open(d){
  close(true);
  const host=document.createElement('div'),root=host.attachShadow({mode:'open'});
  root.innerHTML=`<style>${CSS}</style><div class="sc" role="dialog" aria-modal="true" aria-label="Explanation by a teacher"><div class="wr"><div class="top"><b>Q${(d.n|0)+1} · Teacher's explanation</b><button data-k="x">Close</button></div><div class="q"></div><p class="note" aria-live="polite"></p><div class="paper">${PEN}</div></div></div><div class="bar"><div><button class="go" data-k="p">Pause</button><button data-k="v" class="on">Voice</button><button data-k="s">1×</button><button data-k="a">Show all</button></div></div>`;
  const $=s=>root.querySelector(s),sc=$('.sc'),paper=$('.paper'),pen=$('.pen'),note=$('.note'),qbox=$('.q');
  qbox.textContent=d.q||'';
  if(d.img){const i=new Image();i.src=d.img;i.alt='Question picture';qbox.appendChild(i)}
  const before=document.activeElement,over=document.body.style.overflow;document.body.style.overflow='hidden';
  document.body.appendChild(host);$('[data-k=x]').focus();
  const script=parse(d),synth=window.speechSynthesis;
  let tok=0,paused=false,playing=false,voice=!!synth,sp=1,instant=false,at=null;
  const alive=t=>{if(t!==tok)throw 0};
  const frame=()=>new Promise(requestAnimationFrame);
  async function tween(ms,fn,t){ms/=sp;let e=0,l=performance.now();while(!instant){const n=await frame();alive(t);if(!paused)e+=Math.max(0,n-l);l=n;const p=Math.min(1,e/ms);fn(p);if(p>=1)return}fn(1)}
  function move(x,y,lift){const r=paper.getBoundingClientRect(),px=x-r.left,py=y-r.top;at={x:px,y:py};pen.style.opacity=instant?0:1;
    pen.style.transform=`translate(${px}px,${py-44-(lift||0)}px)`;pen.style.filter=`drop-shadow(${2+(lift||0)/2}px ${3+(lift||0)}px 2px rgba(0,0,0,.22))`}
  async function travel(x,y,t){const r=paper.getBoundingClientRect(),from=at||{x:r.width-60,y:30},tx=x-r.left,ty=y-r.top,dist=Math.hypot(tx-from.x,ty-from.y);
    await tween(Math.min(190,55+dist*.35),p=>{const e=p*p*(3-2*p),n=paper.getBoundingClientRect();move(n.left+from.x+(tx-from.x)*e,n.top+from.y+(ty-from.y)*e,Math.sin(Math.PI*p)*Math.min(7,2+dist/30))},t)}
  function follow(el){const b=el.getBoundingClientRect().bottom,max=sc.clientHeight-120;if(!instant&&b>max)sc.scrollBy({top:b-max+90,behavior:'smooth'})}
  const cx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  // where the ink of a word is: top and bottom of each column, and the Hindi head line
  function ink(el,text){const cv=cx.canvas,st=getComputedStyle(el),H=el.offsetHeight||36,W=Math.max(1,Math.ceil(el.offsetWidth)),P=10;cv.width=W+P*2;cv.height=H+P*2;
    cx.font=`${st.fontWeight} ${st.fontSize} AspKalam,cursive`;const m=cx.measureText(text),a=m.fontBoundingBoxAscent||16,base=(H-a-(m.fontBoundingBoxDescent||8))/2+a;cx.fillText(text,P,base+P);
    const px=cx.getImageData(0,0,cv.width,cv.height).data,on=(x,y)=>px[(y*cv.width+x)*4+3]>90;let head=null;
    if(/[\u0904-\u0939]/.test(text)){let best=0;for(let y=0;y<base+P-6;y++){let n=0;for(let x=0;x<cv.width;x++)n+=on(x,y);if(n>best){best=n;head=y-P}}}
    const from=Math.max(0,Math.round((head===null?-P:head+3)+P)),col=[];
    for(let x=0;x<W;x++){let lo=null,hi=0;for(let y=from;y<cv.height;y++)if(on(x+P,y)){if(lo===null)lo=y-P;hi=y-P}col.push(lo===null?null:(lo+hi)/2)}
    return{W,H,head,col,mid:base-6}}
  async function write(line,text,t){
    const spans=text.split(/(\s+)/).filter(Boolean).map(w=>{const s=document.createElement('span');s.className='w';s.textContent=w;line.appendChild(s);return s});
    for(const s of spans){const word=s.textContent;
      if(instant||!word.trim()){s.style.clipPath='none';continue}
      follow(s);const g=ink(s,word),W=g.W,H=g.H,cut=g.head===null?-12:g.head+3;let y=g.mid;
      const yAt=x=>{const c=g.col[Math.min(W-1,Math.floor(x))];if(c!=null)y+=(c-y)*.18;return y};
      const r0=s.getBoundingClientRect();await travel(r0.left,r0.top+y,t);
      await tween(40+W*3.6,p=>{const x=W*p+(p>=1?6:0),r=s.getBoundingClientRect();
        s.style.clipPath=`polygon(-5px ${cut}px,${x}px ${cut}px,${x}px ${H+12}px,-5px ${H+12}px)`;move(r.left+Math.min(W,x),r.top+yAt(W*p))},t);
      if(g.head!==null){const r=s.getBoundingClientRect();await travel(r.left,r.top+g.head,t);
        await tween(30+W,p=>{const x=W*p+(p>=1?6:0),r=s.getBoundingClientRect();
          s.style.clipPath=`polygon(-5px -12px,${x}px -12px,${x}px ${cut}px,${W+6}px ${cut}px,${W+6}px ${H+12}px,-5px ${H+12}px)`;move(r.left+Math.min(W,x),r.top+g.head)},t)}
      s.style.clipPath='none'}}
  // one line is read while it is written; the next line starts when both are done
  function say(s){if(!voice||!synth||instant)return Promise.resolve();
    const lang=hasHi(s)?'hi-IN':'en-IN',u=new SpeechSynthesisUtterance(spoken(s)),all=synth.getVoices(),mine=all.filter(v=>v.lang.replace('_','-')===lang);
    const v=mine.find(v=>/natural|neural|google/i.test(v.name))||mine[0]||all.find(v=>v.lang.slice(0,2)===lang.slice(0,2));
    u.lang=lang;if(v)u.voice=v;else if(all.length)note.textContent=`This phone has no ${lang==='hi-IN'?'Hindi':'English'} voice installed.`;
    u.rate=Math.min(2,1.05*sp);
    return new Promise(ok=>{const done=()=>{clearTimeout(tm);ok()},tm=setTimeout(done,3000+s.length*140);u.onend=u.onerror=done;synth.speak(u)})}
  const stop=()=>{synth&&synth.cancel()};
  function ui(){$('[data-k=p]').textContent=playing?(paused?'Resume':'Pause'):'Watch again'}
  async function run(){const t=++tok;stop();[...paper.children].forEach(c=>c!==pen&&c.remove());at=null;paused=false;playing=true;instant=false;sc.scrollTop=0;ui();
    try{
      try{await Promise.all([300,400].map(w=>document.fonts.load(w+' 20px AspKalam','aअ')))}catch(e){}
      alive(t);
      for(const x of script.out){
        const line=document.createElement('div');line.className=x.gap?'l gap':'l '+(x.c||'');paper.appendChild(line);if(x.gap)continue;
        let into=line;if(x.box){into=document.createElement('div');into.className='box';line.appendChild(into)}
        const said=say(x.t);await write(into,x.t,t);if(x.box)into.classList.add('in');
        if(!instant){await said;await tween(140,()=>{},t)}
        while(paused&&!instant){await frame();alive(t)}}
      if(d.eimg){const i=new Image();i.className='pic';i.alt='Explanation picture';i.src=d.eimg;i.onload=()=>follow(i);paper.appendChild(i)}
      playing=false;instant=false;pen.style.opacity=0;ui()
    }catch(e){if(e!==0)throw e}}
  function pause(v){if(!playing||paused===v)return;paused=v;if(synth)v?synth.pause():synth.resume();ui()}
  root.addEventListener('click',e=>{const b=e.target.closest('button'),k=b&&b.dataset.k;
    if(k==='x')close();
    else if(k==='p')playing?pause(!paused):run();
    else if(k==='v'){voice=!voice&&!!synth;b.classList.toggle('on',voice);if(!voice){stop();paused&&synth&&synth.resume()}}
    else if(k==='s'){sp=sp===1?1.5:sp===1.5?2:1;b.textContent=sp+'×'}
    else if(k==='a'){if(playing){instant=true;paused=false;stop();synth&&synth.resume();ui()}}
    else if(!b&&e.target.closest('.paper'))pause(!paused)});
  if(!synth){$('[data-k=v]').classList.remove('on');note.textContent='This phone cannot read aloud.'}
  const key=e=>{if(e.key==='Escape'){e.stopPropagation();close()}};
  // the phone's Back button closes this page only
  // (window.TCHPOP tells v3.js that this step back is not its own; it is cleared after every listener has run)
  const free=()=>setTimeout(()=>{if(!live)window.TCHPOP=false});
  const pop=()=>{close(true,true);free()};
  const hide=()=>{if(document.hidden)pause(true)};
  addEventListener('keydown',key,true);addEventListener('popstate',pop);document.addEventListener('visibilitychange',hide);
  history.pushState(Object.assign({},history.state,{teach:1}),'');window.TCHPOP=true;
  live={end(fromBack){tok++;stop();synth&&synth.resume();host.remove();document.body.style.overflow=over;
    removeEventListener('keydown',key,true);removeEventListener('popstate',pop);document.removeEventListener('visibilitychange',hide);
    if(!fromBack){if(history.state&&history.state.teach){addEventListener('popstate',()=>setTimeout(()=>{if(!live)window.TCHPOP=false}),{once:true});history.back()}else window.TCHPOP=false}
    before&&before.focus&&before.focus()}};
  run();
}
function close(silent,fromBack){const x=live;live=null;if(x)x.end(fromBack||(silent===true))}
window.Teach={open,close,parse};
})();
