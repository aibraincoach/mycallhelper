const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const boards=JSON.parse(fs.readFileSync('boards.json'));
for(const f of Object.keys(boards)){const p=await b.newPage({viewport:{width:1400,height:1200}});
await p.goto('file://'+process.cwd()+'/root/project/'+f);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(600);
const r=await p.evaluate(()=>{const m=document.querySelector('main');const a=document.querySelector('[data-root] a[href="PhoneListenSample.dc.html"]');const root=document.querySelector('[data-root]');const rr=root.getBoundingClientRect();const ar=a.getBoundingClientRect();
 const words=[];return {overflowY:m.scrollHeight-m.clientHeight,overflowX:Math.max(root.scrollWidth-root.clientWidth,document.querySelector('header').scrollWidth-document.querySelector('header').clientWidth),btnBottom:Math.round(ar.bottom-rr.top),h:Math.round(rr.height),btnLines:Math.round(ar.height)}});
console.log(f,JSON.stringify(r));const el=await p.$('[data-root]');await el.screenshot({path:f.replace('.dc.html','.png')});await p.close();}
await b.close()})();
