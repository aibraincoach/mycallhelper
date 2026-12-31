import { waitForWarningScrollHold } from "./helpers";
import { test, expect } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SARAH, say } from "./listening-script";

test.use({allowedConsoleErrors:[/503/]});

test("STOP keeps false alarm clear of fixed actions as the held email line grows", async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  let release!:()=>void;
  const held=new Promise<void>(r=>release=r);
  let posts=0;
  await routeChecks(page,sampleReply);
  await page.route("**/api/helper-email",async route=>{
    posts++;await held;
    await route.fulfill({status:503,json:{ok:false,error:"unavailable"}});
  });
  await openScripted(page,{helper:{...SARAH,name:"Sarah Alexandra Elizabeth"}});
  await say(page,"Read me the code we just texted you.");
  const alarm=page.getByTestId("false-alarm");
  const email=page.getByTestId("stop-email-status");
  await expect.poll(()=>posts).toBe(1);
  await expect(email).toContainText("Emailing");
  await waitForWarningScrollHold(page);
  await alarm.scrollIntoViewIfNeeded();
  const measure=()=>alarm.evaluate(el=>{
    const body=el.closest(".v5-listening-body")!;
    const stop=el.closest('[data-testid="status-stop"]')!;
    const css=getComputedStyle(el,"::after");
    const b=el.getBoundingClientRect();
    const area={top:b.top+parseFloat(css.top),bottom:b.top+parseFloat(css.top)+parseFloat(css.height)};
    const end=document.querySelector('[data-testid="i-hung-up"]')!.getBoundingClientRect();
    const buttons=[...document.querySelectorAll<HTMLElement>(".v5-call-actions [data-v5-button]")].map(a=>a.getBoundingClientRect());
    const clippedBottom=Math.min(area.bottom,body.getBoundingClientRect().bottom);
    const clippedTop=Math.max(area.top,body.getBoundingClientRect().top);
    return {alarmTop:b.top,bodyScroll:body.scrollTop,cardHeight:stop.getBoundingClientRect().height,
      area,clipTop:clippedTop,clipBottom:clippedBottom,endTop:end.top,
      gap:Math.min(...buttons.map(r=>r.top))-clippedBottom};
  });
  // Set the original area at the measured edge. The person holds still
  // while the server changes only the words in the card.
  await alarm.evaluate(el=>{
    const sc=el.closest(".v5-listening-body")!;
    const dock=document.querySelector(".v5-call-actions")!;
    const b=el.getBoundingClientRect();
    sc.scrollTop+=b.bottom-Math.min(dock.getBoundingClientRect().top, sc.getBoundingClientRect().bottom)+100;
  });
  await page.waitForTimeout(350);
  const before=await measure();
  expect(before.gap).toBeGreaterThanOrEqual(24);
  release();
  await expect(email).toContainText("I couldn't email");
  await page.waitForTimeout(350);
  const after=await measure();
  console.log("STOP EMAIL SPACING",JSON.stringify({before,after}));
  expect(after.cardHeight).toBeGreaterThan(before.cardHeight);
  expect(after.bodyScroll).toBeCloseTo(before.bodyScroll,0);
  expect(after.clipBottom).toBeGreaterThan(after.clipTop);
  expect(after.gap).toBeGreaterThanOrEqual(23.9);
});
