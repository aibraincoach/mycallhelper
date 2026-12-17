const {chromium}=require('playwright');const {execSync}=require('child_process');
const names=['PadLListen','PadLListenXL','PadPListen','PadPListenXL','LapListen','LapListenXL','PhoneListen','PhoneListenXL'];
(async()=>{const b=await chromium.launch();const res={};
for(const n of names){const max=n.startsWith('Phone')?4:3;let ok=false;
 for(let lv=0;lv<=max&&!ok;lv++){execSync(`python3 careful.py ${n} ${lv}`);const out=n.replace('Listen','Careful');
  const p=await b.newPage({viewport:{width:1400,height:1300}});await p.goto(`file://${process.cwd()}/out/${out}.dc.html`);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
  const m=await p.evaluate(()=>{const root=document.querySelector('[data-root]');const adv=document.querySelector('section[aria-label=Advice]');const li=[...document.querySelectorAll('section[aria-label=Notes] li')].pop();const box=li.parentElement.parentElement;
   const r=root.getBoundingClientRect(),lr=li.getBoundingClientRect(),br=box.getBoundingClientRect(),ar=adv.getBoundingClientRect();
   return {advClip:adv.scrollHeight-adv.clientHeight,advBottom:Math.round(ar.bottom-r.top),rootH:Math.round(r.height),liVisible:lr.top>=br.top-1&&lr.bottom<=br.bottom+1&&lr.bottom<=r.bottom+1,liH:Math.round(lr.height),boxH:Math.round(br.height),sideways:root.scrollWidth-root.clientWidth}});
  ok=m.advClip<=1&&m.liVisible&&m.sideways<=0&&m.advBottom<=m.rootH;
  console.log(n,'level',lv,ok?'FITS':'no',JSON.stringify(m));
  if(ok){res[n]=lv;await (await p.$('[data-root]')).screenshot({path:`out/${out}.png`});}
  await p.close();}
 if(!ok)res[n]='NOFIT';}
console.log(JSON.stringify(res));require('fs').writeFileSync('careful-levels.json',JSON.stringify(res));await b.close()})();
