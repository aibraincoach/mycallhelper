import { mintInviteToken } from "../lib/server/helper-email/consent";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, say, SAMPLE_LINES } from "./listening-script";

test.use({ returningVisitor: false, allowedConsoleErrors: [/404|503|Failed to load resource/] });

async function checkFixed(page: import("@playwright/test").Page, name: string) {
  // Let the scroll cue, top-bar layout and any font fit settle before taps.
  await page.waitForTimeout(650);
  const targets = await page.evaluate(() => {
    const controls = [...document.querySelectorAll<HTMLElement>("button,a[href]")];
    const modal = [...document.querySelectorAll("dialog[open], [role=dialog][aria-modal=true]")].reverse().find(el => el.getClientRects().length && getComputedStyle(el).visibility === "visible");
    (window as any).__fixedTargets=controls;
    return controls.flatMap((el, index) => {
      if (modal && !modal.contains(el)) return [];
      if (!el.getClientRects().length || getComputedStyle(el).visibility !== "visible" || el.closest("[hidden]")) return [];
      const fixed = el.closest('[data-v5-page-dock], [data-v5-header], .v5-call-actions, [data-testid="more-below"], [data-testid="listening-help-sheet"], dialog[open], [role=dialog][aria-modal=true]');
      if (!fixed) return [];
      const floating = ["fixed","sticky"].includes(getComputedStyle(fixed).position) || fixed.matches(".v5-call-actions,[data-testid=more-below],dialog[open],[role=dialog][aria-modal=true]");
      if (!floating) return [];
      const b = el.getBoundingClientRect();
      if(b.width<4||b.height<4||b.left<0||b.top<0||b.right>innerWidth||b.bottom>innerHeight) return [];
      const points=[.15,.5,.85].flatMap(x=>[.2,.5,.8].map(y=>[b.left+b.width*x,b.top+b.height*y]));
      const misses=points.flatMap(([x,y])=>{
        const hit=document.elementFromPoint(x,y);
        return hit&&(el===hit||el.contains(hit))?[]:[{x,y,hit:hit?.closest("a,button")?.textContent?.trim()??hit?.tagName}];
      });
      const label=el.getAttribute("aria-label")??el.textContent?.trim();
      return [{index,label,misses,center:points[4]}];
    });
  });
  for (const target of targets) expect.soft(target.misses, `${name}: ${target.label} fixed grid`).toEqual([]);
  // Real pointer taps on the current native target, without allowing the
  // test to navigate or open the microphone. Element references remain
  // stable if the page adds, removes or reorders another control.
  await page.evaluate(() => {
    (window as any).__fixedHits=[];
    const capture=(event: PointerEvent)=>{
      const target=(event.target as Element).closest("a,button");
      (window as any).__fixedHits.push((window as any).__fixedTargets.indexOf(target));
      event.preventDefault();event.stopImmediatePropagation();
    };
    const suppress=(event:MouseEvent)=>{event.preventDefault();event.stopImmediatePropagation();};
    (window as any).__fixedCapture=capture;
    (window as any).__fixedSuppress=suppress;
    document.addEventListener("pointerdown",capture,true);
    document.addEventListener("click",suppress,true);
  });
  const expected:number[]=[];
  for(const target of targets) {
    const center=await page.evaluate(index=>{
      const el=(window as any).__fixedTargets[index] as HTMLElement;
      if(!el.isConnected||getComputedStyle(el).visibility!=="visible")return null;
      const b=el.getBoundingClientRect();
      if(b.left<0||b.top<0||b.right>innerWidth||b.bottom>innerHeight||b.width<4||b.height<4)return null;
      const x=b.left+b.width/2,y=b.top+b.height/2;
      const hit=document.elementFromPoint(x,y);
      if(!hit||!(el===hit||el.contains(hit)))return {point:[x,y],hit:hit?.tagName??"none"};
      return {point:[x,y],hit:null};
    },target.index);
    if(!center)continue;
    expect.soft(center.hit, `${name}: ${target.label} settled center`).toBeNull();
    expected.push(target.index);
    await page.mouse.click(center.point[0],center.point[1]);
  }
  const actual=await page.evaluate(()=>{
    document.removeEventListener("pointerdown",(window as any).__fixedCapture,true);
    document.removeEventListener("click",(window as any).__fixedSuppress,true);
    return (window as any).__fixedHits;
  });
  expect.soft(actual,`${name}: real pointer target`).toEqual(expected);
}

for(const [width,height] of [[390,844],[390,568],[320,568],[844,390]]) for(const step of [0,4] as const) {
  for(const path of ["","allow-microphone","demo","?mode=edit","missing-page","problem?kind=a","call?id=missing","my-calls","help"]) {
    test(`fixed controls win every press ${width}x${height} ${100+step*25}% on ${path||"front"}`,async({page})=>{
      await page.setViewportSize({width,height});
      await seedSettings(page,{textStep:step,contrast:"normal"});
      await page.goto(APP+path);await waitForHydration(page);
      for(const fraction of [0,.5,1]){
        await page.evaluate(f=>window.scrollTo(0,(document.documentElement.scrollHeight-innerHeight)*f),fraction);
        await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
        await checkFixed(page,`${path||"front"} ${fraction}`);
      }
    });
  }
  test(`fixed controls win every press ${width}x${height} ${100+step*25}% during saved and live flows`, async ({page})=>{
    await page.setViewportSize({width,height});
    await seedSettings(page,{textStep:step,contrast:"normal"});
    await page.goto(APP+"help");await waitForHydration(page);
    await page.getByTestId("text-size-trigger").click();
    await checkFixed(page,"text size sheet");
    await page.getByRole("button",{name:"Done",exact:true}).click();
    await page.goto(APP+"my-calls");
    await waitForHydration(page);
    await page.evaluate(async()=>{
      const db=(window as any).__myCallHelperDb;
      await db.putCall({id:"fixed-practice",demo:true,title:"Sample call",startTime:new Date().toISOString(),length:40,about:["Caller discussed an account."],notes:[],fullText:"Caller discussed an account.",verdict:"stop",checked:true,summaryFailed:false,reasons:[{why:"Keep the code private."}],todoStates:{},falseAlarm:false,hungUp:true});
      await db.putCall({id:"fixed-real",title:"Saved call",startTime:new Date().toISOString(),length:40,about:["Caller discussed an account."],notes:[],fullText:"Caller discussed an account.",verdict:"ok",checked:true,summaryFailed:false,reasons:[],todoStates:{},falseAlarm:false,hungUp:true});
    });
    await page.goto(APP+"call?id=fixed-practice");
    await expect(page.getByTestId("practice-bar")).toBeVisible();
    for(const f of [0,.5,1]) {
      await page.evaluate(f=>window.scrollTo(0,(document.documentElement.scrollHeight-innerHeight)*f),f);
      await checkFixed(page,`saved practice ${f}`);
    }
    await page.goto(APP+"my-calls");
    await page.getByTestId("delete-all-calls").click();
    await expect(page.getByTestId("delete-all-dialog")).toHaveAttribute("open", "");
    await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    await checkFixed(page,"delete all dialog");
    await page.keyboard.press("Escape");
    const token=mintInviteToken({email:"helper@example.test",helperName:"Helper",personFirstName:"Sarah"},Date.now(),"playwright-test-session-secret");
    await page.route("**/api/helper-email/check-link",route=>route.fulfill({json:{ok:true,personFirstName:"Sarah"}}));
    await page.goto(APP+`helper/confirm#t=${encodeURIComponent(token)}&a=agree`);
    await expect(page.getByTestId("helper-confirm-yes")).toBeVisible();
    for(const f of [0,.5,1]) {
      await page.evaluate(f=>window.scrollTo(0,(document.documentElement.scrollHeight-innerHeight)*f),f);
      await checkFixed(page,`helper answer ${f}`);
    }
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:null});
    await checkFixed(page,"calm call");
    for(const line of SAMPLE_LINES)await say(page,line);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await checkFixed(page,"STOP");
  });
}
