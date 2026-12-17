const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const H={};
for(const f of ['WelcomePhoneFix','WelcomePhoneFixPage','WelcomePhoneFixPageXL']){const p=await b.newPage({viewport:{width:360,height:800}});await p.goto(`file://${process.cwd()}/out/${f}.dc.html`);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
const m=await p.evaluate(()=>{const r=document.querySelector('[data-root]');const rr=r.getBoundingClientRect();const inp=document.querySelector('#pn');const save=[...document.querySelectorAll('a')].find(a=>/Save and/.test(a.innerText));
 const words=[];let mid=0;
 return {h:Math.round(rr.height),sideways:Math.max(...[...r.querySelectorAll('*')].map(e=>e.getBoundingClientRect().right))-rr.right,firstInput:Math.round(inp.getBoundingClientRect().top-rr.top),save:Math.round(save.getBoundingClientRect().top-rr.top),hintFits:[...document.querySelectorAll('[id$=-hint]')].every(h=>h.scrollWidth<=h.clientWidth)}});
console.log(f,JSON.stringify(m));H[f+'.dc.html']=m.h;await (await p.$('[data-root]')).screenshot({path:`out/${f}.png`});await p.close();}
fs.writeFileSync('welcome-h.json',JSON.stringify(H));await b.close()})();
