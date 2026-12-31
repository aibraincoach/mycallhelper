import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { installFakeCall, routeFakeCall, waitConnected, hear } from "./73-real-path";

import { sampleReply, settledCallPress } from "./listening-script";
import { fakeStartAnswer } from "./transcription-mocks";

const busy = "A lot of people are using My Call Helper at the moment. Please try again later. If you're on a call now and something feels wrong, please hang up and call back on a number you trust.";
const frequent = "Listening was started many times in the last few minutes. Please wait up to 10 minutes, then press Try again. If you're on a call now and something feels wrong, please hang up and call back on a number you trust.";
const early = "My listening stopped earlier than it should have. Your notes and the words so far are kept. Please press Start again to keep going.";

test.use({allowedConsoleErrors:[/Failed to load resource/]});
for(const [status,error,body] of [[503,"busy",busy],[429,"rate_limited",frequent]] as const){
  test(`first start refusal ${status} ${error}`, async ({page})=>{
    await installFakeCall(page);
    await routeFakeCall(page,()=>({level:"ok",notes:[]}));
    await page.route("**/api/transcription/start",r=>r.fulfill({status,json:{error}}));
    await page.goto(APP+"allow-microphone");
    await waitForHydration(page);
    await page.getByTestId("allow-continue").click();
    const card=page.getByTestId("listen-connect-failed");
    await expect(card).toBeVisible();
    await expect(card.getByRole("heading")).toHaveText("I can't start listening right now");
    await expect(card).toContainText(body);
    await expect(page.getByTestId("connect-try-again")).toHaveText("Try again");
    await expect(page.getByTestId("connect-try-again")).toHaveAttribute("data-v5-button","plain");
  });
}
test("speech provider ends early",async({page})=>{
  await installFakeCall(page);
  await routeFakeCall(page,()=>({level:"ok",notes:[]}));
  await page.goto(APP+"allow-microphone");
  await waitForHydration(page);
  await page.getByTestId("allow-continue").click();
  await waitConnected(page);
  await page.evaluate(()=>{const pc=(window as any).__fake.pcs.at(-1);pc.dc.readyState="closed";pc.dc.onclose?.(new Event("close"));});
  const card=page.getByTestId("session-stopped");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-reason","closed");
  await expect(card).toContainText(early);
  await expect(page.getByTestId("start-again")).toHaveText("Start again");
});

for(const path of ["dropped","ended"] as const){
  for(const [status,error,prefix] of [[503,"busy","A lot of people are using My Call Helper at the moment. Please try again later."],[429,"rate_limited","Listening was started many times in the last few minutes. Please wait up to 10 minutes, then press Try again."]] as const){
    test(`restart ${path} refusal ${status}`,async({page})=>{
      await installFakeCall(page);
      await routeFakeCall(page,()=>({level:"ok",notes:[]}));
      await page.goto(APP+"allow-microphone");
      await waitForHydration(page);
      await page.getByTestId("allow-continue").click();
      await waitConnected(page);
      await page.evaluate(path=>{const pc=(window as any).__fake.pcs.at(-1);if(path==="ended"){pc.dc.readyState="closed";pc.dc.onclose?.(new Event("close"));}else pc.setState("failed");},path);
      const restart=page.getByTestId(path==="ended"?"start-again":"listening-try-again");
      await expect(restart).toBeVisible();
      await page.route("**/api/transcription/start",r=>r.fulfill({status,json:{error}}));
      await page.waitForTimeout(700);
      await restart.click();
      const card=page.getByRole("heading",{name:"I can't start listening again right now"});
      await expect(card).toBeVisible();
      if(path==="dropped") await expect(page.getByTestId("listening-problem-status")).toHaveText("I can't start listening again right now");
      await expect(card.locator("..")).toContainText(prefix+" I can't give advice right now. If you're not sure about this call, please hang up and call back on a number you trust.");
      await page.route("**/api/transcription/start",r=>r.fulfill({status:502,body:""}));
      await settledCallPress(page.getByTestId("listening-try-again"));
      await expect(page.getByRole("heading",{name:"I can't start listening again right now"})).toHaveCount(0);
      await expect(page.getByTestId("problem-d")).toBeVisible();
      await expect(page.getByTestId("listening-problem-status")).toHaveText("Something went wrong on our side");
      await page.route("**/api/transcription/start",r=>r.fulfill({json:fakeStartAnswer()}));
      await settledCallPress(page.getByTestId("listening-try-again"));
      await waitConnected(page,4);
      await expect(page.getByTestId("problem-d")).toHaveCount(0);
    });
  }
}

for(const level of ["stop","careful"] as const){
  for(const path of ["dropped","ended"] as const){
    test(`${level} stays during ${path} refusal`,async({page})=>{
      await installFakeCall(page);
      await routeFakeCall(page,sampleReply);
      await page.goto(APP+"allow-microphone");
      await waitForHydration(page);
      await page.getByTestId("allow-continue").click();
      await waitConnected(page);
      await hear(page,level==="stop"?"Please install AnyDesk or read me the code.":"Your account will be cut off today.");
      const warning=page.getByTestId("status-"+level);
      await expect(warning).toBeVisible();
      await page.evaluate(path=>{const pc=(window as any).__fake.pcs.at(-1);if(path==="ended"){pc.dc.readyState="closed";pc.dc.onclose?.(new Event("close"));}else pc.setState("failed");},path);
      await page.route("**/api/transcription/start",r=>r.fulfill({status:503,json:{error:"busy"}}));
      const restart=page.getByTestId("not-hearing-try-again");
      await expect(restart).toBeVisible();
      await settledCallPress(restart);
      await expect(restart).not.toHaveAttribute("aria-disabled","true");
      await expect(warning).toBeVisible();
      await expect(page.getByTestId("listening-problem-status")).toHaveText("I can't start listening again right now");
      await expect(page.getByRole("heading",{name:"I can't start listening again right now"})).toHaveCount(0);
    });
  }
}

for(const [width,height,step] of [[390,844,0],[320,568,4],[1366,768,0]] as const){
  for(const kind of ["early","busy","rate_limited","restart-busy","restart-rate_limited"] as const){
    test(`picture ${kind} ${width} step ${step}`,async({page})=>{
      await page.setViewportSize({width,height});
      await seedSettings(page,{textStep:step,contrast:"normal"});
      await installFakeCall(page);
      await routeFakeCall(page,()=>({level:"ok",notes:[]}));
      const refuse=()=>page.route("**/api/transcription/start",r=>r.fulfill({status:kind.endsWith("busy")?503:429,json:{error:kind.endsWith("busy")?"busy":"rate_limited"}}));
      if(kind==="busy"||kind==="rate_limited")await refuse();
      await page.goto(APP+"allow-microphone");
      await waitForHydration(page);
      await page.getByTestId("allow-continue").click();
      if(kind==="early"||kind.startsWith("restart-")){
        await waitConnected(page);
        await page.evaluate(()=>{const pc=(window as any).__fake.pcs.at(-1);pc.dc.readyState="closed";pc.dc.onclose?.(new Event("close"));});
        await expect(page.getByTestId("session-stopped")).toBeVisible();
        if(kind.startsWith("restart-")){
          await refuse();
          await settledCallPress(page.getByTestId("start-again"));
          await expect(page.getByRole("heading",{name:"I can't start listening again right now"})).toBeVisible();
        }
      }else await expect(page.getByTestId("listen-connect-failed")).toBeVisible();
      await page.evaluate(()=>document.fonts.ready);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
      await page.screenshot({path:`/tmp/mch-next/600-refusal-cards/${kind}-${width}-step${step}.png`});
      if(width===320){
        await page.mouse.move(160,240);
        await page.mouse.wheel(0,3000);
        await page.waitForTimeout(400);
        await page.screenshot({path:`/tmp/mch-next/600-refusal-cards/${kind}-320-step4-end.png`});
      }
    });
  }
}

test("a hung new attempt clears the previous refusal when retry becomes available",async({page})=>{
  await installFakeCall(page);
  await routeFakeCall(page,()=>({level:"ok",notes:[]}));
  await page.route("**/api/transcription/start",r=>r.fulfill({status:503,json:{error:"busy"}}));
  await page.goto(APP+"allow-microphone");
  await waitForHydration(page);
  await page.getByTestId("allow-continue").click();
  await expect(page.getByRole("heading",{name:"I can't start listening right now"})).toBeVisible();
  await page.route("**/api/transcription/start",()=>{});
  await page.clock.install();
  await settledCallPress(page.getByTestId("connect-try-again"));
  await page.clock.fastForward(16000);
  await expect(page.getByRole("heading",{name:"I couldn't start listening"})).toBeVisible();
});

for(const [width,height,kind] of [[390,844,"stop"],[1366,768,"stop"],[390,844,"busy"],[390,844,"rate_limited"]] as const){
  test(`extra picture ${kind} ${width}`,async({page})=>{
    await page.setViewportSize({width,height});
    await installFakeCall(page);
    await routeFakeCall(page,sampleReply);
    await page.goto(APP+"allow-microphone");
    await waitForHydration(page);
    await page.getByTestId("allow-continue").click();
    await waitConnected(page);
    await hear(page,kind==="stop"?"Please install AnyDesk or read me the code.":"Hello, this is Kevin from the phone company.");
    await expect(page.getByTestId("note").first()).toBeVisible();
    if(kind==="stop")await expect(page.getByTestId("status-stop")).toBeVisible();
    await page.evaluate(()=>{const pc=(window as any).__fake.pcs.at(-1);pc.dc.readyState="closed";pc.dc.onclose?.(new Event("close"));});
    await page.route("**/api/transcription/start",r=>r.fulfill({status:kind==="rate_limited"?429:503,json:{error:kind==="rate_limited"?"rate_limited":"busy"}}));
    await settledCallPress(page.getByTestId(kind==="stop"?"not-hearing-try-again":"start-again"));
    if(kind==="stop"){
      await expect(page.getByTestId("status-stop")).toBeVisible();
      await expect(page.getByTestId("listening-problem-status")).toHaveText("I can't start listening again right now");
    }else await expect(page.getByRole("heading",{name:"I can't start listening again right now"})).toBeVisible();
    await expect(page.getByTestId("note").first()).toBeVisible();
    await page.screenshot({path:`/tmp/mch-next/600-refusal-cards/extra-${kind}-${width}.png`});
  });
}
