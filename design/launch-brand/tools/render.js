const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();for(const f of fs.readdirSync('html').filter(x=>x.endsWith('.html')).sort()){const n=f.replace('.html','');
for(const s of [1,2]){const p=await b.newPage({viewport:{width:1270,height:760},deviceScaleFactor:s});await p.goto('file://'+process.cwd()+'/html/'+f);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
if(s==1){const o=await p.evaluate(()=>({sx:document.body.scrollWidth,sy:document.body.scrollHeight,h1:document.querySelector('h1').getBoundingClientRect().bottom,d:[...document.querySelectorAll('.dev')].map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]})}));console.log(n,JSON.stringify(o));}
await p.screenshot({path:`out/${n}${s==2?'@2x':''}.png`});await p.close();}}await b.close()})();
