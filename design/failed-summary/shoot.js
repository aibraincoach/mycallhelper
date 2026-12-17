const {chromium}=require('playwright');const fs=require('fs');
const text=fs.readFileSync('call.txt','utf8').trim();
const mode=process.argv[2]||'built';
(async()=>{const b=await chromium.launch();const res=[];
for(const [w,h] of [[1280,900],[360,700]]) for(const step of [0,4]) for(const hc of (w==360&&step==4?['normal','high']:['normal'])){
 const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:2});const p=await ctx.newPage();
 await p.route('**/api/summary**',r=>r.abort());
 await p.goto('http://localhost:3100/mycallhelper/');
 await p.evaluate(([s,c])=>localStorage.setItem('mch.settings',JSON.stringify({textStep:s,contrast:c})),[step,hc]);
 await p.goto('http://localhost:3100/mycallhelper/');
 await p.locator('[data-testid="top-bar-title"], [data-testid="top-bar-my-calls"]').first().waitFor();
 const id=`f${w}${step}${hc}`;
 await p.evaluate(async(c)=>{await window.__myCallHelperDb.putCall(c)},{id,startTime:new Date().toISOString(),length:540,title:'',about:[],notes:[],verdict:'stop',reasons:[],todoStates:{},falseAlarm:false,hungUp:false,fullText:text});
 await p.goto(`http://localhost:3100/mycallhelper/call?id=${id}&writing=1`);
 await p.getByTestId('summary-failed').waitFor({timeout:20000});await p.addStyleTag({content:'nextjs-portal{display:none!important}'});await p.waitForTimeout(500);
 if(mode!=='built'){await p.evaluate(fs=>{eval(fs)},fs.readFileSync(mode+'.js','utf8'));await p.waitForTimeout(300);}
 const m=await p.evaluate(()=>{const d=[...document.querySelectorAll('button,a')].find(x=>/Delete this call/.test(x.textContent));const r=d.getBoundingClientRect();return {page:document.documentElement.scrollHeight,deleteTop:Math.round(r.top+scrollY),sideways:document.documentElement.scrollWidth-document.documentElement.clientWidth}});
 const name=`${mode}-${w}-${step?200:100}${hc=='high'?'-hc':''}`;res.push({name,...m});
 await p.screenshot({path:`${name}.png`,fullPage:true});if(mode!=='built'&&step==0){await p.getByText('Show everything that was said').click();await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent==='Show everything that was said');b.remove()});await p.waitForTimeout(400);await p.screenshot({path:`${name}-tab.png`});}await ctx.close();}
console.log(JSON.stringify(res,null,0));await b.close()})();
