import { expect,test } from "./fixtures";
import { seedSettings } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted,routeChecks,sampleReply,SARAH,SAMPLE_LINES,say } from "./listening-script";

for(const [width,height,step,lang] of [
  [390,844,0,"en"],[390,844,4,"en"],[320,568,4,"en"],[360,640,4,"en"],[1366,768,0,"en"],
  [320,500,4,"en"],[320,500,4,"fr"],[320,500,4,"es"],[320,568,4,"es"],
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
