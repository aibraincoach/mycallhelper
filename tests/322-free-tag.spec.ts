import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";

// Issue #322: the Free tag reads ink-on-lime in normal mode and white-on-black in high
// contrast, at the 15px project floor, the same pill size in both modes (the pill is
// 24px on main too; the plan proves the size did not change). No extra border.
test.describe("free tag contrast (#322)", () => {
  for (const contrast of ["normal","high"] as const) for (const textStep of [0,4] as const) {
    test(`V5 free privacy line ${contrast} step ${textStep}`, async ({page})=>{
      await page.setViewportSize({width:390,height:844});
      await seedSettings(page,{textStep,contrast});
      await page.goto(APP);
      await waitForHydration(page);
      const privacy=page.getByText("Free. No sign-in. I don't keep a recording. Your notes are saved on your device.",{exact:true});
      await expect(privacy).toBeVisible();
      await expect(privacy).toHaveCSS("font-size",`${17*(1+textStep/4)}px`);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    });
  }
});
