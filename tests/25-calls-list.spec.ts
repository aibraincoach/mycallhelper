import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

test("My calls list: groups, search, clear, empty search message", async ({ page }) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  const now = Date.now();
  const today = new Date(now).toISOString();
  const yesterday = new Date(now - 86_400_000).toISOString();
  await page.evaluate(
    async ({ todayIso, yesterdayIso }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall({
        id: "list-today",
        startTime: todayIso,
        length: 360,
        title: 'Call from "Doctor office"',
        about: ["Mentioned Thursday appointment"],
        notes: [],
        fullText: "Doctor: Your appointment is Thursday.",
        verdict: "ok",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
      await db.putCall({
        id: "list-yesterday",
        startTime: yesterdayIso,
        length: 180,
        title: "Bank fraud line",
        notes: [],
        fullText: "They asked for a verification code.",
        verdict: "stop",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
      for (let i=0;i<4;i++) await db.putCall({
        id:`list-extra-${i}`,startTime:new Date(Date.parse(yesterdayIso)-86400000*(i+1)).toISOString(),
        length:120,title:`Appointment ${i}`,notes:[],about:[],fullText:"Other words",verdict:"ok",reasons:[],todoStates:{},falseAlarm:false,hungUp:false
      });
    },
    { todayIso: today, yesterdayIso: yesterday },
  );
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-day-group").filter({ hasText: "Today" })).toBeVisible();
  await expect(page.getByTestId("call-day-group").filter({ hasText: "Yesterday" })).toBeVisible();
  await expect(page.getByTestId("call-row-label").filter({ hasText: "STOP" })).toBeVisible();
  const rowTimeStyle = await page
    .getByTestId("call-row")
    .first()
    .locator("span")
    .filter({ hasText: /·/ })
    .last()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      return { family: cs.fontFamily.toLowerCase(), variant: cs.fontVariantNumeric };
    });
  expect(rowTimeStyle.family, "call row time is Atkinson").toContain("atkinson");
  expect(rowTimeStyle.family, "call row time is not mono").not.toContain("mono");
  expect(rowTimeStyle.variant, "call row time has tabular figures").toBe("tabular-nums");
  await page.getByTestId("search-button").click();
  await page.getByTestId("call-search-input").fill("Thursday");
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await page.getByTestId("call-search-clear").click();
  await expect(page.getByTestId("call-row")).toHaveCount(6);
  await page.getByTestId("call-search-input").fill("zzzznotfound");
  await expect(page.getByTestId("call-search-no-results")).toHaveText('No calls match "zzzznotfound".');
  await page.screenshot({ path: proofPath("calls-list-seeded-1180.png"), fullPage: true });

  // The saved call's date/time facts chip uses the same Atkinson tabular figures.
  await page.goto(`${APP}call?id=list-today`);
  await waitForHydration(page);
  await expect(page.getByTestId("call-facts")).toBeVisible();
  const factsStyle = await page.getByTestId("call-facts").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { family: cs.fontFamily.toLowerCase(), variant: cs.fontVariantNumeric };
  });
  expect(factsStyle.family, "call facts time is Atkinson").toContain("atkinson");
  expect(factsStyle.family, "call facts time is not mono").not.toContain("mono");
  expect(factsStyle.variant, "call facts time has tabular figures").toBe("tabular-nums");
});

test("empty state when no calls stored", async ({ page }) => {
  // Phone width: Start listening is pinned at the bottom, below the three steps.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
  });
  await page.reload();
  await waitForHydration(page);
  const empty = page.getByTestId("call-list-empty");
  await expect(empty).toBeVisible();
  await expect(empty).toContainText("No calls yet");
  await expect(empty).toContainText("Phone on speaker");
  await expect(empty).toContainText("I write the call down");
  await expect(empty).toContainText("Hang up on STOP");
  await expect(page.getByTestId("start-card")).toBeVisible();
  const above = await page.evaluate(() => {
    const steps = document.querySelector('[data-testid="call-list-empty"]')!.getBoundingClientRect();
    const start = document.querySelector('[data-testid="start-card"]')!.getBoundingClientRect();
    return steps.bottom <= start.top + 1;
  });
  expect(above, "three numbered steps sit above Start listening").toBe(true);
});
// Issue 282: the "Find a call / For example, doctor" block is gone. Search opens in place from
// the round button; the input is named for screen readers and scales at 200% without overflow.
for (const vp of [
  { width: 320, height: 568 },
  { width: 360, height: 700 },
])
  for (const contrast of ["normal", "high"] as const)
    test(`search opens in place at ${vp.width}x${vp.height} 200% ${contrast}: no hint block, input fits`, async ({ page }) => {
      await seedSettings(page, { textStep: 4, contrast });
      await page.setViewportSize(vp);
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      // Issue 263: search is hidden when there are no saved calls, so seed one first.
      await page.evaluate(async () => {
        const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
        await db.putCall({
          id: "search-hint-call",
          startTime: new Date().toISOString(),
          length: 120,
          title: "Dr. Patel's office",
          about: ["Appointment confirmed."],
          notes: [],
          fullText: "",
          verdict: "ok",
          reasons: [],
          todoStates: {},
          falseAlarm: false,
          hungUp: true,
        });
      });
      await page.reload();
      await waitForHydration(page);
      await expect(page.getByTestId("search-button")).toHaveCount(0);
      await page.evaluate(async()=>{
        const db=(window as any).__myCallHelperDb;
        for(let i=0;i<5;i++) await db.putCall({id:`search-extra-${i}`,startTime:new Date().toISOString(),length:120,title:`Other call ${i}`,about:[],notes:[],fullText:"",verdict:"ok",reasons:[],todoStates:{},falseAlarm:false,hungUp:false});
      });
      await page.reload();
      await waitForHydration(page);
      await expect(page.getByTestId("call-search-input")).toHaveCount(0);
      await page.getByTestId("search-button").click();
      const input = page.getByTestId("call-search-input");
      await expect(input).toBeVisible();
      await expect(input).not.toHaveAttribute("placeholder");
      await expect(input).toHaveAttribute("aria-label", "Find a call");
      await expect(page.getByTestId("call-search-hint")).toHaveCount(0);
      await expect(page.locator('label[for="call-search-input"]')).toHaveCount(0);
      const box = await input.evaluate((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          left: r.left,
          right: r.right,
          height: r.height,
          viewport: document.documentElement.clientWidth,
          fontSize: parseFloat(cs.fontSize),
          bodySize: parseFloat(getComputedStyle(document.body).fontSize),
          scrollX: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(box.viewport);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.fontSize, "search input scales with the text").toBeGreaterThanOrEqual(box.bodySize);
      expect(box.scrollX, "no sideways scroll").toBeLessThanOrEqual(0);
      await input.fill("Patel");
      await expect(page.getByTestId("call-row")).toHaveCount(1);
    });

// Issue 282 item 6: the how-to link moved to Help; My calls has no how-to link and no overlay.
test("How to use this is gone from My calls (390x844 with three calls)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
    const base = { notes: [], reasons: [], todoStates: {}, falseAlarm: false, hungUp: true, about: [] };
    const now = Date.now();
    await db.putCall({ ...base, id: "cover-1", startTime: new Date(now - 3600_000).toISOString(), length: 120, title: "First call", verdict: "ok" });
    await db.putCall({ ...base, id: "cover-2", startTime: new Date(now - 7200_000).toISOString(), length: 120, title: "Second call", verdict: "careful" });
    await db.putCall({ ...base, id: "cover-3", startTime: new Date(now - 5 * 86_400_000).toISOString(), length: 120, title: "Third call", verdict: "stop" });
  });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(3);
  await expect(page.getByTestId("how-to-use")).toHaveCount(0);
});

for (const lang of ["en", "fr", "es"] as const) for (const contrast of ["normal", "high"] as const) {
  test(`V5 search field has room and stable typing at 320x568 200% ${lang} ${contrast}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast });
    if (lang !== "en") await previewLang(page, lang);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: object): Promise<void> } }).__myCallHelperDb;
      for(let i=0;i<6;i++) await db.putCall({id:`search-layout-${i}`, title:`Call ${i}`, startTime:new Date().toISOString(), length:60, about:[], notes:[], fullText:"", verdict:"ok", reasons:[], todoStates:{}, falseAlarm:false, hungUp:true});
    });
    await page.reload();
    await waitForHydration(page);
    await page.getByTestId("search-button").click();
    const input=page.getByTestId("call-search-input");
    await expect(input).toBeFocused();
    const before=(await input.boundingBox())!;
    await input.pressSequentially("Call");
    await expect(input).toBeFocused();
    const after=(await input.boundingBox())!;
    const header=(await page.getByTestId("search-open").boundingBox())!;
    const clear=page.getByTestId("call-search-clear");
    const close=page.getByTestId("search-open").getByRole("button").last();
    const clearBox=(await clear.boundingBox())!, closeBox=(await close.boundingBox())!;
    console.log("SEARCH",lang,contrast,{before,after,header,clearBox,closeBox});
    expect(after.width).toBeGreaterThanOrEqual(200);
    expect(Math.abs(before.width-after.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(before.y-after.y)).toBeLessThanOrEqual(1);
    expect(after.width).toBeCloseTo(header.width,0);
    expect(clearBox.y).toBeGreaterThanOrEqual(after.y+after.height+7);
    expect(Math.abs(closeBox.y-clearBox.y)).toBeLessThanOrEqual(1);
    expect(closeBox.x-clearBox.x-clearBox.width).toBeGreaterThanOrEqual(7);
    for(const button of [clear,close]) {
      await expect(button).toBeVisible();
      expect(await button.evaluate(el=>{
        const r=el.getBoundingClientRect();
        return [[r.x+r.width/2,r.y+r.height/2-23.5],[r.x+r.width/2,r.y+r.height/2+23.5],[r.x+r.width/2-23.5,r.y+r.height/2],[r.x+r.width/2+23.5,r.y+r.height/2]].every(([x,y])=>el.contains(document.elementFromPoint(x,y)));
      })).toBe(true);
    }
    await page.keyboard.press("Tab");
    await expect(clear).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(clear).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(input).toHaveValue("");
    expect((await input.boundingBox())!.width).toBeCloseTo(before.width,0);
  });
}

for (const width of [320, 390] as const) {
  test(`V5 open search follows Aa size changes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 568 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: object): Promise<void> } }).__myCallHelperDb;
      for(let i=0;i<6;i++) await db.putCall({id:`search-aa-${i}`,title:i===0?"Earlier call":`Call ${i}`,startTime:new Date().toISOString(),length:60,about:[],notes:[],fullText:"",verdict:"ok",reasons:[],todoStates:{},falseAlarm:false,hungUp:true});
    });
    await page.reload();
    await waitForHydration(page);
    await page.getByTestId("search-button").click();
    const input=page.getByTestId("call-search-input");
    await expect(input).toBeFocused();
    const same=await input.elementHandle();
    const fieldWidth=()=>input.evaluate(el=>el.getBoundingClientRect().width);
    const headerWidth=()=>page.getByTestId("search-open").evaluate(el=>el.getBoundingClientRect().width);
    const initial=await fieldWidth();
    if(width===320)expect(initial).toBeCloseTo(await headerWidth(),0);
    else expect(initial).toBeLessThan(await headerWidth());
    await page.getByTestId("text-size-trigger").click();
    for(let i=0;i<4;i++) await page.getByRole("button",{name:"Bigger",exact:true}).click();
    await page.getByTestId("display-close").click();
    await expect(page.locator("html")).toHaveAttribute("data-text-step","4");
    await expect.poll(fieldWidth).toBeCloseTo(await headerWidth(),0);
    await expect(input).toHaveValue("");
    expect(await input.evaluate((el,previous)=>el===previous,same)).toBe(true);
    await expect(page.getByTestId("text-size-trigger")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    if(width===320)await page.screenshot({path:"/tmp/mch-final-look/search-empty-320.png"});
    await input.pressSequentially("Earlier");
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("Earlier");
    await expect(page.getByTestId("call-row")).toHaveCount(1);
    if(width===320)await page.screenshot({path:"/tmp/mch-final-look/search-earlier-320.png"});
    await page.getByTestId("text-size-trigger").click();
    for(let i=0;i<4;i++) await page.getByRole("button",{name:"Smaller",exact:true}).click();
    await page.getByTestId("display-close").click();
    await expect(page.locator("html")).toHaveAttribute("data-text-step","0");
    await expect(input).toHaveValue("Earlier");
    expect(await input.evaluate((el,previous)=>el===previous,same)).toBe(true);
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    await page.keyboard.press("End");
    await input.pressSequentially(" call");
    await expect(input).toHaveValue("Earlier call");
    if(width===390)expect(await fieldWidth()).toBeLessThan(await headerWidth());
    else {
      expect(await fieldWidth()).toBeCloseTo(await headerWidth(),0);
      const clear=page.getByTestId("call-search-clear");
      const close=page.getByTestId("search-open").getByRole("button").last();
      for(const button of [clear,close]){
        expect(await button.evaluate(el=>{
          const r=el.getBoundingClientRect();
          return [[r.x+r.width/2,r.y+r.height/2-23.5],[r.x+r.width/2,r.y+r.height/2+23.5],[r.x+r.width/2-23.5,r.y+r.height/2],[r.x+r.width/2+23.5,r.y+r.height/2]].every(([x,y])=>el.contains(document.elementFromPoint(x,y)));
        })).toBe(true);
      }
      expect(await input.evaluate(el=>{
        const r=el.getBoundingClientRect();
        return [r.left+10,r.left+r.width/2,r.right-10].every(x=>el.contains(document.elementFromPoint(x,r.bottom-.5)));
      })).toBe(true);
    }
  });
}

for (const lang of ["en","fr","es"] as const) for (const step of [0,2] as const) for (const width of [320,360] as const) {
  test(`V5 Clear press area appears after typing ${lang} ${100+step*25}% ${width}px`, async ({ page }) => {
    await page.setViewportSize({width,height:width===320?568:700});
    await seedSettings(page,{textStep:step,contrast:"normal"});
    if(lang!=="en") await previewLang(page,lang);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async()=>{
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: object): Promise<void> } }).__myCallHelperDb;
      for(let i=0;i<6;i++)await db.putCall({id:`clear-hit-${i}`,title:`Call ${i}`,startTime:new Date().toISOString(),length:60,about:[],notes:[],fullText:"",verdict:"ok",reasons:[],todoStates:{},falseAlarm:false,hungUp:true});
    });
    await page.reload();
    await waitForHydration(page);
    await page.getByTestId("search-button").click();
    const input=page.getByTestId("call-search-input");
    const initial=(await input.boundingBox())!;
    for(const offset of [-22,22]){
      await input.fill("a");
      await expect(page.getByTestId("call-row")).toHaveCount(6);
      const clear=page.getByTestId("call-search-clear");
      await expect(clear).toBeVisible();
      const rect=(await clear.boundingBox())!;
      const target={x:rect.x+rect.width/2,y:rect.y+rect.height/2+offset};
      await expect.poll(()=>clear.evaluate((el,{x,y})=>el.contains(document.elementFromPoint(x,y)),target)).toBe(true);
      const field=(await input.boundingBox())!;
      expect(field).toEqual(initial);
      const close=page.getByTestId("search-open").getByRole("button").last();
      const closeRect=(await close.boundingBox())!;
      const gap=rect.y-field.y-field.height;
      console.log("SEARCH HIT",lang,step,width,{field,clear:rect,close:closeRect,gap});
      if(gap>0) {
        expect(gap).toBeCloseTo(8,0);
        expect(target.y).toBeGreaterThanOrEqual(field.y+field.height);
        expect(await close.evaluate(el=>{
          const r=el.getBoundingClientRect();
          return [-22,22].every(offset=>el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2+offset)));
        })).toBe(true);
      }
      await page.mouse.click(target.x,target.y);
      await expect(input).toHaveValue("");
      expect(await input.boundingBox()).toEqual(initial);
    }
  });
}
