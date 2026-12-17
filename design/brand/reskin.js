const {chromium}=require('playwright');const fs=require('fs');
const css=fs.readFileSync('tokens.css','utf8');
(async()=>{const b=await chromium.launch();
for (const [name,url] of [['welcome','https://www.antiscamtools.tech/mycallhelper'],['demo','https://www.antiscamtools.tech/mycallhelper/demo']]){
 for (const mode of ['before','after']){
  const p=await b.newPage({viewport:{width:1180,height:820},deviceScaleFactor:1});
  await p.goto(url,{waitUntil:'networkidle'});
  if(mode==='after') await p.addStyleTag({content:css});
  await p.waitForTimeout(500);await p.screenshot({path:`app-${name}-${mode}.png`});await p.close();}}
await b.close()})();
