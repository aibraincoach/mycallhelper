import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { en, messages, offeredLangs, REVIEWED } from "../lib/i18n";

// The V5 front-page geometry, sample illustration and action order are exercised
// by 581-v5-front and 581-v5-design-audit. These are the entry and language contracts.
test.describe("front page (first visit)", () => {
  test.use({ returningVisitor: false });

  test("Try a sample call marks the first visit done, starts the sample and stores no helper", async ({ page }) => {
    await page.goto("/welcome");
    await waitForHydration(page);
    await page.getByTestId("welcome-try-sample").click();
    await expect(page).toHaveURL(/\/(demo|listening)/);
    expect(await page.evaluate(()=>localStorage.getItem("mch.firstVisitDone"))).toBe("1");
    expect(await page.evaluate(async()=>await (window as any).__myCallHelperDb.getHelper())).toBeUndefined();
    await page.goto(MY_CALLS);
    await expect(page.getByRole("heading",{level:1,name:"My calls"})).toBeVisible();
  });

  test("the real-call action marks the first visit done and opens the microphone step", async ({ page }) => {
    await page.setViewportSize({width:390,height:780});
    await page.goto("/welcome");
    await waitForHydration(page);
    await page.getByTestId("front-open-app").click();
    await expect(page).toHaveURL(/\/allow-microphone/);
    expect(await page.evaluate(()=>localStorage.getItem("mch.firstVisitDone"))).toBe("1");
  });

  test("narrow phones at 200%: no word breaks mid-word and no sideways scroll", async ({page})=>{
    for(const width of [320,360]){
      await page.setViewportSize({width,height:700});
      await seedSettings(page,{textStep:4,contrast:"normal"});
      await page.goto(APP);
      await expect(page.getByTestId("front-page")).toBeVisible();
      await page.evaluate(()=>document.fonts.ready);
      expect.soft(await midWordBreaks(page),`${width}px words broken mid-word`).toEqual([]);
      expect.soft(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("real-call action with microphone already allowed",()=>{
  test.use({returningVisitor:false,allowedConsoleErrors:[/502|Bad Gateway|500|Internal Server Error/]});
  test("goes straight to Listening",async({page})=>{
    await page.addInitScript(()=>{
      if(navigator.mediaDevices) navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException("denied in test","NotAllowedError"));
      navigator.permissions.query=(async()=>({state:"granted"}) as PermissionStatus) as typeof navigator.permissions.query;
    });
    await page.route("**/api/transcription/secret",route=>route.fulfill({status:502,body:""}));
    await page.route("https://api.openai.com/**",route=>route.abort());
    await page.goto(APP);
    await waitForHydration(page);
    await page.getByTestId("front-open-app").click();
    await expect(page).toHaveURL(/\/listening$/);
    expect(await page.evaluate(()=>localStorage.getItem("mch.firstVisitDone"))).toBe("1");
  });
});

test("Help opens from the top bar; empty My calls hides search and the helper row",async({page})=>{
  await page.goto(MY_CALLS);
  const empty=page.getByTestId("call-list-empty");
  await expect(empty).toBeVisible();
  await expect(empty).toContainText("No calls yet");
  await expect(page.getByTestId("helper-line")).toHaveCount(0);
  await expect(page.getByTestId("search-button")).toHaveCount(0);
  await expect(page.getByTestId("start-card").getByRole("button",{name:"Start listening"})).toBeVisible();
  await expect(page.getByTestId("start-card").getByTestId("try-sample-call")).toBeVisible();
  await page.getByTestId("top-bar-help").click();
  await expect(page.getByTestId("help-screen")).toBeVisible();
});

test("a saved call shows the helper row; six calls enable search",async({page})=>{
  await page.goto(MY_CALLS);
  await expect(page.getByTestId("call-list-empty")).toBeVisible();
  const seed=async(count:number)=>page.evaluate(async count=>{
    const db=(window as any).__myCallHelperDb;
    for(let i=0;i<count;i++) await db.putCall({id:`onboarding-ok-${i}`,startTime:new Date().toISOString(),length:120,title:`Appointment ${i}`,about:["Appointment confirmed."],notes:[],fullText:"Your appointment is confirmed.",verdict:"ok",checked:true,reasons:[],todoStates:{},falseAlarm:false,hungUp:true});
  },count);
  await seed(1);
  await page.reload();
  const person=page.getByTestId("helper-line");
  await expect(person).toHaveAttribute("href","/?mode=edit");
  await expect(person).toContainText("Add someone to call");
  await expect(page.getByTestId("search-button")).toHaveCount(0);
  await seed(6);
  await page.reload();
  await page.getByTestId("search-button").click();
  await expect(page.getByTestId("call-search")).toBeVisible();
});

test("the live gate offers only English while the selector is off",()=>{
  for(const lang of ["fr","es"] as const){
    for(const key of ["welcome.front.v5.headline","welcome.front.v5.privacyLine","welcome.front.v5.startReal","welcome.front.trySample"] as const) expect(typeof REVIEWED[lang][key]).toBe("boolean");
  }
  expect(offeredLangs()).toEqual(["en"]);
});

for(const lang of ["fr","es"] as const) test(`${lang} preview shows the translated V5 front page`,async({page})=>{
  await page.setViewportSize({width:390,height:780});
  await previewLang(page,lang);
  await page.goto(APP);
  const t=messages(lang).welcome.front;
  await expect(page.locator("html")).toHaveAttribute("lang",lang);
  await expect(page.getByRole("heading",{level:1})).toHaveText(t.v5.headline);
  await expect(page.getByTestId("front-page")).toContainText(t.v5.privacyLine);
  await expect(page.getByTestId("welcome-try-sample")).toHaveText(t.trySample);
  await expect(page.getByTestId("front-open-app")).toHaveText(t.v5.startReal);
  expect(await page.locator("main").innerText()).not.toContain(en.welcome.front.v5.headline);
});
