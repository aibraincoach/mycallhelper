const {chromium}=require('playwright');
const fs=require('fs');
(async()=>{const b=await chromium.launch();const out={};
for (const [f,w] of [['Brand.dc.html',1440],['HubDesktop.dc.html',1280],['HubPhone.dc.html',360],['HubPhoneXL.dc.html',360]]){
 const p=await b.newPage({viewport:{width:w,height:800},deviceScaleFactor:1});
 await p.goto('file://'+process.cwd()+'/root/project/'+f);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(800);
 const r=await p.evaluate((w)=>{const root=document.querySelector('x-dc > div')||document.body.querySelector('div');
  const H=Math.ceil(root.getBoundingClientRect().height);const bad=[];
  for(const el of root.querySelectorAll('*')){const rc=el.getBoundingClientRect();if(rc.width&&(rc.right>w+0.5||rc.left<-0.5)&&!(el.style.left==='-9999px'))bad.push(el.tagName+' '+(el.textContent||'').trim().slice(0,40)+' '+Math.round(rc.left)+'..'+Math.round(rc.right));
   if(el.scrollWidth>el.clientWidth+1&&getComputedStyle(el).overflowX!=='visible')bad.push('clip '+el.tagName+' '+(el.textContent||'').slice(0,30));}
  return {H,docW:document.documentElement.scrollWidth,bad:bad.slice(0,10)}},w);
 out[f]=r.H;console.log(f,JSON.stringify(r));
 await p.setViewportSize({width:w,height:r.H});await p.screenshot({path:'shot-'+f.replace('.dc.html','')+'.png',fullPage:true});await p.close();}
fs.writeFileSync('sizes.json',JSON.stringify(out));await b.close()})();
