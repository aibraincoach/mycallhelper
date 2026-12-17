const {chromium}=require('playwright');
const sets={LapStopFit:[3,[630,600,570,540,510,480]],LapStopFitXL:[3,[630,600,570,540,510,480]],LapCalmFit:[1,[630,600,570,540,510,480]],LapSayFit:[2,[630,600,570,540,510,480]],LapSayFitXL:[2,[630,600,570,540,510,480]],LapCalmFitXL:[1,[630,600,570,540,510,480]],PhoneStopFitXL:[1,[700,680,660,640]]};
(async()=>{const b=await chromium.launch();const res={};
for(const [n,[max,hs]] of Object.entries(sets)){res[n]={};
 const p=await b.newPage({viewport:{width:1400,height:800}});await p.goto(`file://${process.cwd()}/out_${n}.dc.html`);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
 for(const H of hs){let got='NOFIT',m;
  for(let lv=0;lv<=max;lv++){
   m=await p.evaluate(([H,lv])=>{const r=document.querySelector('[data-root]');r.style.height=H+'px';
    document.querySelectorAll('[data-drop]').forEach(e=>e.style.display=(+e.dataset.drop<=lv)?'none':'');
    const sh=document.querySelector('[data-shrink]');if(sh){sh.setAttribute('width',lv>=3?56:76);sh.setAttribute('height',lv>=3?56:76);document.querySelector('[data-shrinkw]').style.fontSize=(lv>=3?46:61)+'px';}
    document.querySelectorAll('[data-undrop]').forEach(e=>e.style.display=(+e.dataset.undrop<=lv)?'':'none');
    const a=document.querySelector('section[aria-label=Advice]');const li=[...document.querySelectorAll('section[aria-label=Notes] li')].pop();
    let liOk=true;if(li){const box=li.parentElement.parentElement.getBoundingClientRect(),lr=li.getBoundingClientRect();liOk=lr.top>=box.top-1&&lr.bottom<=box.bottom+1;}
    const ar=a.getBoundingClientRect(),rr=r.getBoundingClientRect();
    return {clip:a.scrollHeight-a.clientHeight,advBottom:Math.round(ar.bottom-rr.top),liOk,side:r.scrollWidth-r.clientWidth,spare:Math.round(a.clientHeight-[...a.children].filter(c=>getComputedStyle(c).display!='none').reduce((s,c)=>Math.max(s,c.getBoundingClientRect().bottom),0)+ar.top)}},[H,lv]);
   if(m.clip<=1&&m.advBottom<=H&&m.liOk&&m.side<=0){got=lv;break;}}
  res[n][H]=got+(got==='NOFIT'?' clip '+m.clip:' spare '+m.spare);
  if(H==hs[0]||H==hs[hs.length-1]) await (await p.$('[data-root]')).screenshot({path:`out/${n}-${H}.png`});}
 await p.close();}
console.log(JSON.stringify(res,null,1));await b.close()})();
