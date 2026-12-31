import { previewLang } from "./i18n-helpers";
import { midWordBreaks } from "./helpers";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

test.use({allowedConsoleErrors:[/404/]});

// V5 replaces the former problem/404/sample layout. The current dimensions
// and colors are checked in 581-v5-front, step5, practice-short and the audit.
for(const width of [390,1366]) for(const textStep of [0,4] as const) test(`V5 problem and 404 actions are reachable ${width} ${100+25*textStep}%`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await seedSettings(page,{textStep,contrast:"normal"});
  for(const kind of ["a","b","c","d","e","f"]){
    await page.goto(`/problem?kind=${kind}`);
    await expect(page.getByTestId("problem-page")).toBeVisible();
    const actions=page.getByTestId("problem-page").locator("[data-v5-button]");
    expect(await actions.count()).toBeGreaterThan(0);
    for(const action of await actions.all()){
      await action.scrollIntoViewIfNeeded();
      await expect(action).toBeInViewport({ratio:1});
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
  }
  const response=await page.goto("/missing-page-for-v5");
  expect(response?.status()).toBe(404);
  await expect(page.getByTestId("not-found")).toBeVisible();
  await page.getByTestId("not-found-go").click();
  await expect(page).toHaveURL(/\/my-calls$/);
});

test("the sample's truthful third tick wraps without losing words at 320x568 200%",async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await seedSettings(page,{textStep:4,contrast:"normal"});
  await page.addInitScript(()=>{
    const Original=window.AudioContext;
    window.AudioContext=class extends Original{
      get state():AudioContextState{return "suspended";}
      resume():Promise<void>{return new Promise(()=>{});}
    } as typeof AudioContext;
  });
  await page.goto("/demo");
  const screen=page.getByTestId("demo-start-screen"),third=screen.locator("ul > li").nth(2);
  await expect(third).toHaveText("It's saved in My calls as a sample");
  await expect(screen.getByText("Nothing is saved",{exact:true})).toHaveCount(0);
  await third.scrollIntoViewIfNeeded();
  const metrics=await third.evaluate(row=>{
    const text=row.querySelector("span")!, mark=row.querySelector("svg")!.getBoundingClientRect(), box=row.getBoundingClientRect();
    const range=document.createRange();range.selectNodeContents(text);
    const lines=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
    return {lines:lines.length,aligned:lines.every(r=>r.left>=mark.right-.5&&r.right<=box.right+.5),fits:text.scrollWidth<=text.clientWidth+1,scale:getComputedStyle(text).fontSize};
  });
  expect(metrics.lines).toBeGreaterThan(1);
  expect(metrics.aligned&&metrics.fits).toBe(true);
  expect(metrics.scale).toBe("40px");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
});

const DEMO={id:"demo-end-1",demo:true,startTime:"2026-12-20T10:00:00.000Z",length:40,title:"Sample call",about:["Kevin called about the account."],notes:["Said he was Kevin."],fullText:"Hi, this is Kevin from the phone company.",verdict:"stop",reasons:[],todoStates:{},falseAlarm:false,hungUp:true,summaryFailed:false};
async function seedCall(page:import("@playwright/test").Page,call:Record<string,unknown>){
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async call=>await (window as any).__myCallHelperDb.putCall(call),call);
}

test("Start a real call opens the microphone step when permission is not granted yet",async({page})=>{
  await page.addInitScript(()=>{navigator.permissions.query=(async()=>({state:"prompt"}) as PermissionStatus) as typeof navigator.permissions.query;});
  await seedCall(page,DEMO);
  await page.goto(`${APP}call?id=${DEMO.id}`);
  await page.getByRole("button",{name:"Start a real call"}).click();
  await expect(page).toHaveURL(/\/allow-microphone/);
});

for(const width of [320,390,1280]) for(const contrast of ["normal","high"] as const) test(`practice result and action remain reachable ${width} ${contrast}`,async({page})=>{
  await page.setViewportSize({width,height:width===320?568:844});
  await seedSettings(page,{textStep:0,contrast});
  await seedCall(page,DEMO);
  await page.goto(`${APP}call?id=${DEMO.id}`);
  await expect(page.getByTestId("verdict-card")).toContainText("That was a practice call");
  const button=page.getByRole("button",{name:"Start a real call"});
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeInViewport({ratio:1});
  const title=page.getByTestId("call-title");
  await title.scrollIntoViewIfNeeded();
  await expect(title).toBeInViewport({ratio:1});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
});

test("a real call has no practice action",async({page})=>{
  await seedCall(page,{...DEMO,id:"real-1",demo:undefined,title:"Dr. Patel's office",verdict:"ok"});
  await page.goto("/call?id=real-1");
  await expect(page.getByTestId("call-summary")).toBeVisible();
  await expect(page.getByRole("button",{name:"Start a real call"})).toHaveCount(0);
  await expect(page.getByTestId("practice-bar")).toHaveCount(0);
});

for (const lang of ["en","fr","es"] as const) for(const contrast of ["normal","high"] as const) test(`V5 standalone problem words and controls ${lang} ${contrast} 320x568 200%`,async({page})=>{
  await page.setViewportSize({width:320,height:568}); await seedSettings(page,{textStep:4,contrast}); await previewLang(page,lang);
  for(const kind of ["a","b","c","d","e"]){
    await page.goto(`/problem?kind=${kind}`); await waitForHydration(page);
    await expect(page.getByTestId("problem-page")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
    expect(await midWordBreaks(page)).toEqual([]);
    const retry=page.getByTestId("problem-try-again");
    if(kind==="e") await expect(retry).toHaveCount(0); else {await retry.scrollIntoViewIfNeeded();await expect(retry).toBeInViewport({ratio:1});}
    const home=page.getByTestId("problem-go-to-my-calls"); await home.scrollIntoViewIfNeeded();await expect(home).toBeInViewport({ratio:1});
  }
});
