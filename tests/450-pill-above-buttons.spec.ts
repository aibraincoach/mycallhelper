import { expect, test, type Page } from "@playwright/test";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Designer, Dec 26 (PR 450): where a button is cut by the screen's edge, the fade stops at its top
// edge and the pill sits 12px above it, never over a button. It waits only where there is less than
// 56px to the button before.

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1366, height: 600 },
  { width: 844, height: 390 },
];

for (const size of SIZES) for(const lang of ["en","fr","es"] as const) for(const contrast of ["normal","high"] as const) {
  test(`404 cue ${size.width}x${size.height} ${lang} ${contrast}`,async({page})=>{
    await page.setViewportSize(size);
    await seedSettings(page,{textStep:4,contrast});
    if(lang!=="en") await previewLang(page,lang);
    await page.goto(`${APP}missing-page`);
    await waitForHydration(page);
    const cue=page.getByTestId("more-below").getByRole("button",{includeHidden:true});
    const buttons=[page.getByTestId("not-found-go"),page.getByTestId("not-found-sample")];
    const hidden=await page.evaluate(()=>[...document.querySelectorAll('[data-testid="not-found-band"] h1,[data-testid="not-found-band"] p,[data-testid="not-found-go"],[data-testid="not-found-sample"]')].some(el=>el.getBoundingClientRect().bottom>innerHeight+1));
    if(hidden) await expect(cue).toBeVisible();
    if(await cue.isVisible()) {
      const hit=await cue.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
      expect(hit).toBe(true);
      await cue.click();
      await expect(cue).toBeHidden();
    }
    for(const button of buttons){
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ratio:.99});
      expect(await button.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
  });
}
