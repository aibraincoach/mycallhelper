import { expect,test } from "./fixtures";
import { seedSettings,waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted,routeChecks,sampleReply,SARAH,SAMPLE_LINES,say } from "./listening-script";

for(const [width,height,step,lang] of [
  [390,844,0,"en"],[390,844,4,"en"],[320,568,4,"en"],[360,640,4,"en"],[1366,768,0,"en"],
  [320,500,4,"en"],[320,500,4,"fr"],[320,500,4,"es"],[320,568,4,"es"],[320,568,3,"en"],
] as const) test(`designer careful ${width}x${height} ${step} ${lang}`,async({page})=>{
  await page.setViewportSize({width,height});
  await seedSettings(page,{textStep:step,contrast:"normal"});
  if(lang!=="en")await previewLang(page,lang);
  await routeChecks(page,sampleReply);
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);await say(page,SAMPLE_LINES[1]);
  const card=page.getByTestId("status-careful");
  await expect(card.getByRole("heading")).toBeInViewport({ratio:0.99});
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  if(process.env.MCH_DESIGNER_PICS) await page.screenshot({path:`proof/v5/step-6/careful-first-${width}x${height}-${100+step*25}${lang==="en"?"":"-"+lang}.png`});
  if(width===320&&height===500&&lang==="en"){
    await say(page,SAMPLE_LINES[4]);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect(page.getByTestId("note")).toHaveCount(5);
    if(process.env.MCH_DESIGNER_PICS)await page.screenshot({path:"proof/v5/step-6/stop-320x500-200.png"});
  }
});

for(const [width,height] of [[390,844],[1366,768]]) for(const step of [0,4]) {
  test(`designer saved unchecked link gap ${width}x${height} step ${step}`,async({page})=>{
    await page.setViewportSize({width,height});
    await seedSettings(page,{textStep:step,contrast:"normal"});
    await page.goto("/my-calls");await waitForHydration(page);
    await page.evaluate(async()=>{
      const db=(window as any).__myCallHelperDb;
      await db.putCall({id:"designer-unchecked",title:"A call from the bank",startTime:"2026-12-29T12:00:00Z",length:120,about:[],fullText:"They asked about the account. Read me the code.",segments:[{at:14,text:"They asked about the account."},{at:41,text:"Read me the code."}],notes:["They asked about the account.","Asked for the code."],noteTimes:[12,45],verdict:"ok",reasons:[],todoStates:{},falseAlarm:false,hungUp:true,summaryFailed:true});
    });
    await page.goto("/call?id=designer-unchecked");await waitForHydration(page);
    const card=page.getByTestId("verdict-card");
    await expect(card).toHaveAttribute("data-verdict","unchecked");
    await page.evaluate(()=>document.fonts.ready);
    const gaps=await page.evaluate(()=>{
      return [...document.querySelectorAll('[data-v5-card]')].flatMap(card=>{
        const link=card.querySelector<HTMLElement>(':scope > [data-testid="show-everything-said"]');
        const words=link?.previousElementSibling;
        if(!link||!words)return [];
        const a=document.createRange();a.selectNodeContents(words);
        const b=document.createRange();b.selectNodeContents(link);
        const last=[...a.getClientRects()].at(-1)!, first=[...b.getClientRects()][0];
        return [{boxGap:link.getBoundingClientRect().top-words.getBoundingClientRect().bottom,textGap:first.top-last.bottom}];
      });
    });
    console.log("SAVED CARD LINK GAP",width,height,step,JSON.stringify(gaps));
    expect(gaps.length).toBeGreaterThan(0);
    for(const gap of gaps)expect(gap.boxGap).toBeCloseTo(16,0);
    if(process.env.MCH_DESIGNER_PICS){
      const file=`proof/v5/step-6/final-saved-unchecked-${width}x${height}${step?"-200":""}`;
      await page.screenshot({path:file+".png"});
      if(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight+1)){
        await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
        await page.waitForTimeout(150);
        await page.screenshot({path:file+"-end.png"});
      }
    }
  });
}
