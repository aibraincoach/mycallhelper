import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { expect,test } from './fixtures';
import { seedSettings,waitForHydration } from './helpers';
import { previewLang } from './i18n-helpers';
import { openScripted,routeChecks,sampleReply,SAMPLE_LINES,say,SARAH } from './listening-script';
import { mintInviteToken } from '../lib/server/helper-email/consent';

const output=process.env.MCH_STYLE_PROOF;
const baseline=process.env.MCH_STYLE_BASELINE==='1';
const recheck=process.env.MCH_STYLE_RECHECK==='1';
const savedOnly=process.env.MCH_STYLE_SAVED_ONLY==='1';
test.use({allowedConsoleErrors:[/404|503|502|Failed to load resource/]});
for(const lang of ['en','fr','es'] as const) for(const contrast of ['normal','high'] as const) for(const width of [390,1366]) {
  test(`computed styles ${lang} ${contrast} ${width}`,async({page})=>{
    test.skip(!output,'explicit computed-style proof run');
    test.setTimeout(240000);
    const height=width===390?844:768;
    await page.setViewportSize({width,height});
    await seedSettings(page,{textStep:0,contrast});
    await previewLang(page,lang);
    await page.addInitScript(()=>{
      const Original=window.AudioContext;
      window.AudioContext=class extends Original {
        constructor(options?:AudioContextOptions){super(options);void super.suspend();}
        get state():AudioContextState{return "suspended";}
        resume():Promise<void>{return new Promise(()=>{});}
      } as typeof AudioContext;
    });
    fs.mkdirSync(output!,{recursive:true});
    const capture=async(name:string)=>{
      await page.evaluate(()=>document.fonts.ready);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const snapshot=await page.evaluate(()=>{
        const out:Record<string,unknown>={};
        const walk=(el:Element,key:string)=>{
          const read=(pseudo:null|'::before'|'::after')=>{const css=getComputedStyle(el,pseudo);const styles:Record<string,string>={};for(let i=0;i<css.length;i++)styles[css[i]]=css.getPropertyValue(css[i]);return styles;};
          const r=el.getBoundingClientRect();
          out[key]={testId:el.getAttribute('data-testid'),role:el.getAttribute('role'),text:[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim(),rect:{x:r.x,y:r.y,w:r.width,h:r.height},style:read(null),before:read('::before'),after:read('::after')};
          const counts:Record<string,number>={};
          for(const child of el.children){const tag=child.tagName.toLowerCase();const index=counts[tag]=(counts[tag]??0)+1;walk(child,`${key}/${tag}[${index}]`);}
        };
        walk(document.body,'body');return out;
      });
      fs.writeFileSync(path.join(output!,`${lang}-${contrast}-${width}-${name}.json.gz`),zlib.gzipSync(JSON.stringify(snapshot)));
      if(!baseline&&lang==='en'&&contrast==='normal'&&['saved-careful','saved-stop','saved-unchecked','saved-words-lost','real-calm','microphone','sample-start','helper-expired','helper-agree','privacy'].includes(name)) {
        const file=`proof/v5/step-6/final-${name}-${width}x${height}`;
        await page.screenshot({path:`${file}.png`});
        if(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight+1)){
          await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
          await page.waitForTimeout(150);
          await page.screenshot({path:`${file}-end.png`});
        }
      }
    };
    const visit=async(url:string,name:string,id:string)=>{await page.goto(url);if(url.includes("#"))await page.reload();await waitForHydration(page);await expect(page.getByTestId(id)).toBeVisible();await capture(name);};
    if(!savedOnly) { await visit('/','front','front-page');
    if(!recheck) { await page.getByTestId('text-size-trigger').click();await expect(page.getByTestId('readability-controls')).toHaveAttribute('data-open','true');await capture('text-size');
    await page.getByTestId('display-close').click(); }
    await visit('/allow-microphone','microphone','allow-microphone-screen');
    if(!recheck) { await page.getByTestId('allow-continue').focus();await capture('microphone-focus'); }
    await visit('/demo','sample-start','demo-start-screen');
    await visit('/my-calls','my-calls-empty','call-list-empty'); } else { await page.goto('/my-calls'); await waitForHydration(page); }
    await page.evaluate(async()=>{const db=(window as any).__myCallHelperDb;const base={title:'A call from the bank',startTime:'2026-12-29T12:00:00Z',length:120,about:['They asked about the account.'],fullText:'They asked about the account. Read me the code.',segments:[{at:14,text:'They asked about the account.'},{at:41,text:'Read me the code.'}],notes:['They asked about the account.','Asked for the code.'],noteTimes:[12,45],checked:true,checkedUpTo:49,reasons:[],todoStates:{},falseAlarm:false,hungUp:true};for(const [id,verdict,reasons] of [['careful','careful',[{quote:'They asked about the account.',why:'Real companies do not rush you.'}]],['stop','stop',[{quote:'Read me the code.',why:'A real bank never asks you for a code.'}]],['ok','ok',[]],['unchecked','ok',[]],['words-lost','ok',[]],['no-reason','careful',[]]])await db.putCall({...base,id:`style-${id}`,verdict,reasons,...(id==='unchecked'?{checked:undefined,checkedUpTo:undefined,summaryFailed:true}:id==='words-lost'?{checked:false,checkedUpTo:0,summaryFailed:true}: {})});});
    await visit('/my-calls','my-calls','call-list');
    for(const id of ['careful','stop','ok','unchecked','words-lost','no-reason']){
      await visit(`/call?id=style-${id}`,`saved-${id}`,'verdict-card');
      if(id==='words-lost'&&!baseline) {
        const card=page.getByTestId('summary-failed-card');
        const gap=await card.evaluate(el=>el.querySelector('button')!.getBoundingClientRect().top-el.querySelector('p')!.getBoundingClientRect().bottom);
        expect(gap).toBe(16);
      }
      if(id==='stop') {await page.getByTestId('call-more').click();await capture('saved-menu'); await page.keyboard.press('Escape');}
    }
    if(savedOnly) return;
    await visit('/?mode=edit','person','helper-form');
    if(!recheck) { await page.locator('input').first().focus();await capture('person-focused'); }
    if(!recheck) await visit('/help#recorded','help-recorded','help-screen');
    for(const kind of ['a','b','c','d','e']) await visit(`/problem?kind=${kind}`,`problem-${kind}`,'problem-page');
    await visit('/call?id=unknown','call-not-found','call-not-found');
    if(!recheck) await visit('/missing-style','not-found','not-found');
    await visit('/helper/confirm','helper-expired','helper-confirm');
    const token=mintInviteToken({email:'helper@example.test',helperName:'Helper',personFirstName:'Sarah'},Date.now(),'playwright-test-session-secret');
    await visit(`/helper/confirm#t=${encodeURIComponent(token)}&a=agree`,'helper-agree','helper-confirm-yes');
    await visit('/privacy','privacy','privacy-page');
    if(recheck && (lang!=='en'||contrast!=='normal')) return;
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:SARAH,reminder:true});await capture('recording-reminder');
    await page.waitForTimeout(650);await page.getByTestId('said-it').click();
    await say(page,SAMPLE_LINES[0]);await expect(page.getByTestId('note')).toHaveCount(1);await page.waitForTimeout(1200);await capture('real-calm');
    if(recheck) return;
    await say(page,SAMPLE_LINES[1]);await expect(page.getByTestId('status-careful')).toBeVisible();await capture('real-careful');
    await say(page,SAMPLE_LINES[4]);await expect(page.getByTestId('status-stop')).toBeVisible();await capture('real-stop');

  });
}
