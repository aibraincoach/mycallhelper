import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply } from "./listening-script";

async function seedCalls(page:import("@playwright/test").Page){
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async()=>{
    for(let i=0;i<6;i++)await (window as any).__myCallHelperDb.putCall({id:`edges-${i}`,title:"Sky call",startTime:new Date().toISOString(),length:20,about:["Hello"],notes:[],fullText:"Hello",verdict:"ok",checked:true,summaryFailed:false,reasons:[],todoStates:{},falseAlarm:false,hungUp:true});
  });
}

for(const contrast of ["normal","high"] as const) test(`V5 control edges in ${contrast} contrast`,async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await seedSettings(page,{textStep:0,contrast});
  await seedCalls(page);
  const edge=contrast==="normal"?"rgb(140, 135, 125)":"rgb(0, 0, 0)";
  const check=async(locator:import("@playwright/test").Locator)=>{
    await expect(locator).toBeVisible();
    await expect(locator).toHaveCSS("border-top-color",edge);
    expect(parseFloat(await locator.evaluate(el=>getComputedStyle(el).borderTopWidth))).toBeGreaterThanOrEqual(1);
  };
  await page.goto("/?mode=edit&lang=fr");
  await expect(page.getByTestId("helper-form")).toBeVisible();
  for(const input of await page.locator("form input").all())await check(input);
  await page.getByTestId("text-size-trigger").click();
  await check(page.getByTestId("readability-controls").locator("select"));
  await page.getByTestId("display-close").click();
  await page.goto(MY_CALLS);
  await page.getByTestId("search-button").click();
  await check(page.getByTestId("call-search-input"));
  await page.goto("/call?id=edges-0");
  await page.getByTestId("call-more").click();
  await page.getByTestId("change-name").click();
  await check(page.getByTestId("call-title-input"));
  await check(page.getByTestId("call-title-cancel"));
  await page.getByTestId("call-title-cancel").click();
  await page.getByTestId("call-more").click();
  await page.getByTestId("delete-call").click();
  await check(page.getByTestId("delete-confirm"));
  await page.keyboard.press("Escape");
  await routeChecks(page,sampleReply);
  await openScripted(page);
  await check(page.getByTestId("stop-listening"));
});

test("text step limits stay pressable and explain why without changing the size",async({page})=>{
  await seedSettings(page,{textStep:0,contrast:"normal"});
  await page.goto(APP);
  await waitForHydration(page);
  await page.getByTestId("text-size-trigger").click();
  const smaller=page.getByRole("button",{name:"Smaller",exact:true});
  await expect(smaller).toHaveAttribute("data-limit","true");
  await smaller.click();
  await expect(page.getByTestId("text-size-limit")).toHaveText("This is the smallest size.");
  await expect(page.getByTestId("text-size-value")).toHaveText("Size 1 of 5");
  for(let i=0;i<4;i++)await page.getByRole("button",{name:"Bigger",exact:true}).click();
  await page.getByRole("button",{name:"Bigger",exact:true}).click();
  await expect(page.getByTestId("text-size-limit")).toHaveText("This is the largest size.");
});

test("contrast switch preserves the V5 track, thumb placement and size",async({page})=>{
  await seedSettings(page,{textStep:0,contrast:"normal"});
  await page.goto(APP);
  await waitForHydration(page);
  await page.getByTestId("text-size-trigger").click();
  const toggle=page.getByTestId("high-contrast-switch");
  const track=toggle.locator('[class*="v5SwitchTrack"]'),thumb=toggle.locator('[class*="v5SwitchThumb"]');
  await expect(toggle).toHaveAttribute("aria-checked","false");
  await expect(track).toHaveCSS("border-top-color","rgb(140, 135, 125)");
  const before=await thumb.boundingBox(),size=await track.boundingBox();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked","true");
  await expect(track).toHaveCSS("background-color","rgb(31, 92, 70)");
  await expect(thumb).toHaveCSS("background-color","rgb(255, 255, 255)");
  expect((await thumb.boundingBox())!.x).toBeGreaterThan(before!.x+10);
  expect((await track.boundingBox())!.width).toBe(size!.width);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked","false");
  expect((await thumb.boundingBox())!.x).toBeCloseTo(before!.x,0);
});

test("a focused field and a failed rename retain focus and show the error",async({page})=>{
  await seedCalls(page);
  await page.goto("/?mode=edit");
  const field=page.getByLabel("Their name",{exact:true});
  for(let n=0;n<12;n++){
    await page.keyboard.press("Tab");
    if(await field.evaluate(el=>document.activeElement===el))break;
  }
  await expect(field).toBeFocused();
  await expect(field).toHaveCSS("box-shadow",/rgb\(31, 92, 70\)/);
  await page.goto("/call?id=edges-0");
  await page.getByTestId("call-more").click();
  await page.getByTestId("change-name").click();
  await page.getByTestId("call-title-input").fill("Will not save");
  await page.evaluate(()=>{
    const original=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(this:IDBDatabase,...args:Parameters<IDBDatabase["transaction"]>){
      if(args[1]==="readwrite")throw new DOMException("Injected write failure","QuotaExceededError");
      return original.apply(this,args);
    } as IDBDatabase["transaction"];
  });
  await page.getByTestId("call-title-save").click();
  await expect(page.getByTestId("call-title-error")).toBeVisible();
  await expect(page.getByTestId("call-title-input")).toBeFocused();
  await expect(page.getByTestId("call-title-input")).toHaveAttribute("aria-invalid","true");
});

for(const contrast of ["normal","high"] as const) for(const step of [0,4]){
  test(`320px person field reached by Tab at step ${step} ${contrast}`,async({page})=>{
    await page.setViewportSize({width:320,height:568});
    await seedSettings(page,{textStep:step,contrast});
    await seedCalls(page);
    await page.goto("/?mode=edit");await waitForHydration(page);
    const field=page.getByLabel("Their name",{exact:true});
    await expect(field).toBeVisible();
    for(let n=0;n<12;n++){
      await page.keyboard.press("Tab");
      if(await field.evaluate(el=>document.activeElement===el))break;
    }
    await expect(field).toBeFocused();
    await expect(field).toBeInViewport({ratio:1});
    expect(await field.evaluate(el=>el.matches(":focus-visible")&&getComputedStyle(el).boxShadow!=="none")).toBe(true);
  });
}
