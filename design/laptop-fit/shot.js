const {chromium}=require('playwright');const made=require('./out/made.json');
(async()=>{const b=await chromium.launch();for(const [fn,w,H] of made){const p=await b.newPage({viewport:{width:1400,height:800}});await p.goto(`file://${process.cwd()}/out/${fn}.dc.html`);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
const m=await p.evaluate(()=>{const a=document.querySelector('section[aria-label=Advice]');const r=document.querySelector('[data-root]');return {clip:a.scrollHeight-a.clientHeight,side:r.scrollWidth-r.clientWidth,h:Math.round(r.getBoundingClientRect().height)}});console.log(fn,JSON.stringify(m));
await (await p.$('[data-root]')).screenshot({path:`out/${fn}.png`});await p.close();}await b.close()})();
