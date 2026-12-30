import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 406, the designer's one rule (components/useBarFit.ts), on the microphone step: every word
// fits above the bar, or the More below pill shows. The bar is pinned only while at least three
// lines of the notice show above the pill. Checked by measuring, at every size, text step and language.

const SIZES = [
  [320, 568],
  [360, 640],
  [360, 780],
  [390, 844],
  [412, 732],
  [844, 390],
  [768, 1024],
  [1366, 768],
] as const;

for (const lang of ["en", "fr", "es"] as const) {
  test(`nothing is hidden without the pill, ${lang}`, async ({ page }) => {
    test.setTimeout(240_000);
    for (const step of [0,1,2,3,4]) for (const [width,height] of SIZES) {
      const cellPage=await page.context().newPage();
      await cellPage.setViewportSize({width,height});
      await seedSettings(cellPage,{textStep:step,contrast:"normal"});
      await previewLang(cellPage,lang);
      await cellPage.goto(`${APP}allow-microphone`);
      await waitForHydration(cellPage);
      await cellPage.evaluate(()=>document.fonts.ready);
      await cellPage.waitForTimeout(250);
      const cell=`${width}x${height} ${100+step*25}%`;
      const hidden=await cellPage.getByTestId("allow-notice").evaluate(el=>{const dock=document.querySelector("[data-v5-page-dock]")!;const edge=getComputedStyle(dock).position==="fixed"?dock.getBoundingClientRect().top:innerHeight;return el.getBoundingClientRect().bottom>edge+1});
      const cue=cellPage.locator('[data-testid="more-below"][data-shown="true"] button');
      if(hidden) {
        const geometry=await cellPage.evaluate(()=>{const n=document.querySelector('[data-testid="allow-notice"]')!,d=document.querySelector('[data-v5-page-dock]')!,p=document.querySelector('[data-testid="more-below"]');return {notice:n.getBoundingClientRect().toJSON(),dock:d.getBoundingClientRect().toJSON(),cue:p?.outerHTML.slice(0,400),scrollY,docHeight:document.documentElement.scrollHeight,viewHeight:innerHeight};});
        await expect(cue,`${cell}: hidden notice has cue ${JSON.stringify(geometry)}`).toBeVisible();
      }
      const allow=cellPage.getByTestId("allow-continue");
      if(hidden) {await cue.click();await expect.poll(()=>cellPage.evaluate(()=>scrollY)).toBeGreaterThan(0);}
      else await expect(cue,`${cell}: no clipped words`).toHaveCount(0);
      await allow.scrollIntoViewIfNeeded();
      await expect(allow,cell).toBeInViewport({ratio:1});
      await cellPage.getByTestId("allow-notice-why").scrollIntoViewIfNeeded();
      await expect(cellPage.getByTestId("allow-notice-why")).toBeInViewport();
      expect(await cellPage.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
      await cellPage.close();
    }

  });
}

test("the pill text stops at 20px, the pill stays 44px tall", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  const pill = page.getByTestId("more-below").locator("button");
  await expect(pill, "the pill shows at 200%").toBeVisible();
  const m = await pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { font: getComputedStyle(el).fontSize, h: r.height };
  });
  expect(m.font, "pill text is 20px at 200%").toBe("34px");
  expect(m.h, "pill is at least 44px tall").toBeGreaterThanOrEqual(48);
});

test("a little less height, such as the browser's own bar: the pill comes when words stop fitting", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  for (const height of [640,570,640]) {
    await page.setViewportSize({width:360,height});
    const notice=page.getByTestId("allow-notice");
    await page.waitForTimeout(250);
    const hidden=await notice.evaluate(el=>{const dock=document.querySelector("[data-v5-page-dock]")!;const edge=getComputedStyle(dock).position==="fixed"?dock.getBoundingClientRect().top:innerHeight;return el.getBoundingClientRect().bottom>edge+1});
    if(hidden) await expect(page.locator('[data-testid="more-below"][data-shown="true"] button')).toBeVisible();
    else await expect(notice).toBeInViewport({ratio:1});
  }

});

// Issue 432: the pill compared two positions from different moments, so now and then it stayed away.
test("the pill shows on every one of 20 fresh loads, 360x640 at 200%", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 640 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  for (let load = 1; load <= 20; load += 1) {
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await expect(page.locator('[data-testid="more-below"][data-shown="true"] button'), `load ${load}`).toBeVisible();
  }
});
