import { waitForWarningScrollHold } from "./helpers";
import { expect, test } from "./fixtures";
import { midWordBreaks, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// All former matrix viewport/contrast cells remain. A cell follows the real
// calm → Be careful → STOP sequence; V5 replaces the former fixed-card,
// top-bar Stop, pill sizes and former colour/spacing values.
const surfaces=[
  {width:1180,heights:[820,740]},
  {width:820,heights:[1180,1100]},
  {width:1366,heights:[768,630,480]},
  {width:360,heights:[780,700,640]},
  {width:390,heights:[664]},
  {width:1024,heights:[1366]},
  {width:800,heights:[720]},
  {width:390,heights:[844]},
  {width:1151,heights:[691]},
  {width:1000,heights:[630]},
  {width:844,heights:[390]},
] as const;

for(const {width,heights} of surfaces) for(const height of heights) for(const textStep of (width<600?[0,2,3,4] as const:[0,2,4] as const)) for(const contrast of ["normal","high"] as const){
  test(`V5 listening matrix ${width}x${height} ${100+25*textStep}% ${contrast}`,async({page},info)=>{
    await page.setViewportSize({width,height});
    await seedSettings(page,{textStep,contrast});
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:SARAH});
    const stop=page.getByTestId("stop-listening");
    const card=async(id:string)=>{
      await expect(page.getByTestId(id)).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
      const actions=page.locator('[data-v5-button]:visible');
      expect(await actions.count()).toBeLessThanOrEqual(2);
      for(const action of await actions.all()){
        await expect(action).toHaveCSS("border-radius","12px");
        expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(56);
      }
      await page.screenshot({path:info.outputPath(id+".png"),animations:"disabled"});
    };
    await say(page,SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await expect(stop).toHaveCount(1);
    await card("tip-card");
    const endSlot=await stop.boundingBox();
    await say(page,SAMPLE_LINES[1]);
    await expect(page.getByTestId("note")).toHaveCount(2);
    await card("status-careful");
    expect(await stop.boundingBox()).toEqual(endSlot);
    await say(page,SAMPLE_LINES[4]);
    await card("status-stop");
    if(width===390 && height===844 && textStep===0 && contrast==="high") {
      await expect(page.getByTestId("status-stop")).toHaveCSS("background-color","rgb(152, 27, 18)");
      await page.screenshot({path:"proof/v5/step-6/stop-high-390x844.png"});
    }
    if(width>=600 && width<1024 && height>=500) {
      await expect(page.getByTestId("live-strip")).toHaveCount(0);
      await expect(page.locator(".v5-stop-word")).toBeInViewport({ratio:1});
      await expect(page.locator(".v5-stop-hangup")).toBeInViewport({ratio:1});
      const note=page.getByTestId("note").first();
      await expect(note).toHaveAttribute("data-newest","true");
      await expect(note).toHaveAttribute("data-v5-warning-note","stop");
      const geometry=await page.evaluate(()=>{
        const newest=document.querySelector('[data-newest="true"]')!.getBoundingClientRect();
        const list=document.querySelector(".note-list")!.getBoundingClientRect();
        const cue=document.querySelector('[data-testid="more-below"]')?.getBoundingClientRect();
        const actions=[...document.querySelectorAll(".v5-listening > .v5-call-actions [data-v5-button]")].map(el=>el.getBoundingClientRect());
        const body=document.querySelector("[data-listening-body]")!.getBoundingClientRect();
        const overlap=(a:DOMRect,b:DOMRect)=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
        const words=[...document.querySelectorAll("[data-v5-note]")].flatMap(el=>{
          const range=document.createRange(); range.selectNodeContents(el);
          return [...range.getClientRects()].filter(r=>r.top<body.bottom && r.bottom>body.top).map(r=>new DOMRect(r.left,Math.max(r.top,body.top),r.width,Math.min(r.bottom,body.bottom)-Math.max(r.top,body.top)));
        });
        return {newestGap:newest.top-list.top,cueMode:document.querySelector(".v5-more-wrap")?.getAttribute("data-mode"),gap:cue?Math.min(...actions.map(a=>a.top-cue.bottom)):null,overlap:cue?actions.some(a=>overlap(a,cue)):false,notesOverlap:cue?words.some(r=>overlap(r,cue)):false};
      });
      console.log("tablet STOP cue",width,height,textStep,geometry);
      expect(geometry.newestGap).toBeCloseTo(0,0);
      expect(geometry.overlap).toBe(false);
      expect(geometry.notesOverlap).toBe(false);
      if(contrast==="normal" && ((width===800 && height===720 && textStep===0)||(width===1000 && height===630 && textStep===0)||(width===820 && height===1180 && textStep===4))) {
        await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah");
        const path = `proof/v5/step-6/tablet-stop-${width}x${height}-${100+25*textStep}`;
        await page.screenshot({path:`${path}.png`});
        if (width===1000 && height===630) {
          const cue = (await page.getByTestId("more-below").boundingBox())!;
          const link = (await page.getByTestId("false-alarm").boundingBox())!;
          await page.mouse.click(link.x + link.width / 2, cue.y - 12);
          await expect(page.getByTestId("status-stop")).toBeVisible();
          await expect(page.getByTestId("more-below")).toBeVisible();
        }
        await page.getByTestId("more-below").click();
        await expect(page.getByTestId("more-below")).toHaveCount(0);
        await waitForWarningScrollHold(page);
        await note.scrollIntoViewIfNeeded();
        await expect(note).toBeInViewport({ratio:1});
        await waitForWarningScrollHold(page);
        await page.locator("[data-listening-body]").evaluate(el => el.scrollTop = el.scrollHeight);
        await page.screenshot({path:`${path}-scrolled.png`});
      }
    }
    if(width<1024 && height>=500){
      const body = page.locator("[data-listening-body]");
      const overflow = await body.evaluate(el => {
        const overflow = el.scrollHeight > el.clientHeight + 1;
        el.scrollTop = el.scrollHeight;
        return overflow;
      });
      if (overflow) {
        if (await page.getByTestId("more-below").isVisible()) {
          await body.hover();
          await page.mouse.wheel(0, 3000);
          await expect(page.getByTestId("more-below")).toHaveCount(0);
        }
        await body.evaluate(el => el.scrollTop = el.scrollHeight);
      }
      const gap = await page.evaluate(() => {
        const list = document.querySelector(".note-list")!.getBoundingClientRect();
        const first = document.querySelector(".v5-listening > .v5-call-actions [data-v5-button]")!.getBoundingClientRect();
        return first.top-list.bottom;
      });
      expect(gap, `${width}x${height} ${textStep}: last note to button`).toBeGreaterThanOrEqual(15);
      if (overflow) expect(Math.abs(gap - 16)).toBeLessThanOrEqual(textStep === 3 ? 1.5 : 1);
    }
    await expect(stop).toHaveCount(0);
    const hungUp=page.getByTestId("i-hung-up");
    await expect(hungUp).toBeInViewport({ratio:1});
    const hungSlot=await hungUp.boundingBox();
    expect(hungSlot!.x).toBeCloseTo(endSlot!.x,0);
    expect(hungSlot!.y+hungSlot!.height).toBeCloseTo(endSlot!.y+endSlot!.height,0);
    expect(hungSlot!.width).toBeCloseTo(endSlot!.width,0);
    const helper=page.getByTestId("stop-call");
    await waitForWarningScrollHold(page);
    await helper.scrollIntoViewIfNeeded();
    await expect(helper).toHaveText("Call Sarah");
    await expect(helper).toBeInViewport({ratio:1});
    const newest=page.locator('[data-newest="true"]');
    await waitForWarningScrollHold(page);
    await newest.scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath("stop-newest-note.png")});
    await expect(newest).toBeInViewport();
    await expect(page.getByTestId("stop-quote")).toBeVisible();
    const warning=page.getByTestId("status-stop");
    await expect(warning.getByText("Hang up now.",{exact:true})).toBeVisible();
    await expect(page.getByTestId("false-alarm")).toBeVisible();
    await waitForWarningScrollHold(page);
    await page.getByTestId("false-alarm").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("false-alarm")).toBeInViewport({ratio:1});
    expect.soft(await midWordBreaks(page)).toEqual([]);
    for(let key=0;key<20;key++){
      await page.keyboard.press("Tab");
      if(await hungUp.evaluate(el=>document.activeElement===el))break;
    }
    await expect(hungUp).toBeFocused();
    await expect(hungUp).toBeInViewport({ratio:1});
    expect(await hungUp.evaluate(el=>el.matches(":focus-visible")&&getComputedStyle(el).boxShadow!=="none")).toBe(true);
  });
}

test("programmatic scroll updates cue and a real scroll dismisses it",async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,sampleReply);
  await openScripted(page,{helper:SARAH});
  for(const line of SAMPLE_LINES.slice(0,5))await say(page,line);
  await expect(page.getByTestId("status-stop")).toBeVisible();
  await expect(page.getByTestId("note")).toHaveCount(5);
  await expect(page.getByTestId("stop-email-status")).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  await expect.poll(async()=>{const first=await page.locator(".v5-listening-body").evaluate(el=>el.scrollHeight);await page.waitForTimeout(100);return (await page.locator(".v5-listening-body").evaluate(el=>el.scrollHeight))===first;}).toBe(true);
  const cue=page.getByTestId("more-below");
  const body=page.locator(".v5-listening-body");
  await expect(cue).toBeVisible();
  await body.evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(cue).toHaveCount(0);
  const frames=await page.evaluate(async()=>{
    const result:boolean[]=[];
    for(let i=0;i<20;i++){await new Promise(resolve=>requestAnimationFrame(resolve));result.push(!!document.querySelector('[data-testid="more-below"]'));}
    return result;
  });
  expect(frames).toEqual(Array(20).fill(false));
  await body.evaluate(el=>el.scrollTop=0);
  await expect(cue).toBeVisible();
  const bounds=(await body.boundingBox())!;
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  await page.mouse.wheel(0,160);
  await expect(cue).toHaveCount(0);
  await body.evaluate(el=>el.scrollTop=0);
  await expect(cue).toHaveCount(0);
});

for (const delay of [0,1]) test(`new STOP wins over cue end scroll after ${delay} frames`,async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,sampleReply);
  await openScripted(page,{helper:SARAH});
  await say(page,SAMPLE_LINES[0]);
  await say(page,SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible();
  await expect(page.getByTestId("more-below")).toBeVisible();
  await page.evaluate(async delay=>{
    const body=document.querySelector(".v5-listening-body")!;
    body.scrollTop=body.scrollHeight;
    if(delay)await new Promise(resolve=>requestAnimationFrame(resolve));
    window.__myCallHelperScript!.completed("Read me the code.");
  },delay);
  await expect(page.getByTestId("status-stop").locator(".v5-stop-word")).toBeInViewport({ratio:0.99});
  await expect.poll(()=>page.locator(".v5-listening-body").evaluate(el=>el.scrollTop)).toBe(0);
});
test("upward wheel after reaching the end is never pulled back",async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await routeChecks(page,sampleReply);
  await openScripted(page,{helper:SARAH});
  for(const line of SAMPLE_LINES.slice(0,5))await say(page,line);
  await expect(page.getByTestId("note")).toHaveCount(5);
  const body=page.locator(".v5-listening-body");
  await waitForWarningScrollHold(page);
  await body.evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(page.getByTestId("more-below")).toHaveCount(0);
  await expect.poll(()=>body.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThanOrEqual(1);
  const end=await body.evaluate(el=>el.scrollTop);
  const bounds=(await body.boundingBox())!;
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  await page.mouse.wheel(0,-150);
  await expect.poll(()=>body.evaluate(el=>el.scrollTop)).toBeLessThan(end-20);
  const top=await body.evaluate(el=>el.scrollTop);
  await page.waitForTimeout(350);
  expect(await body.evaluate(el=>el.scrollTop)).toBeLessThanOrEqual(top+1);
});
