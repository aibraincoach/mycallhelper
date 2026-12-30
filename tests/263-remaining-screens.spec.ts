import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Former Granola layout checks are covered by V5 step 4/5 and the V5 design
// audit. Keep the input, microphone and sheet interactions here.
for(const {width,height} of [{width:390,height:844},{width:1366,height:768}]){
  test(`helper form controls remain reachable ${width}x${height}`,async({page})=>{
    await page.setViewportSize({width,height});
    await page.goto("/welcome?mode=edit");
    await expect(page.getByTestId("helper-form")).toBeVisible();
    for(const field of await page.locator("form input").all()){
      await field.scrollIntoViewIfNeeded();
      await expect(field).toBeInViewport({ratio:1});
    }
    await expect(page.getByTestId("welcome-save")).toBeInViewport({ratio:1});
    await expect(page.getByTestId("welcome-not-now")).toBeInViewport({ratio:1});
  });
  for(const textStep of [0,4] as const) test(`Text size sheet and contrast switch ${width}x${height} step ${textStep}`,async({page})=>{
    await page.setViewportSize({width,height});
    await seedSettings(page,{textStep,contrast:"normal"});
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByTestId("text-size-trigger").click();
    const sheet=page.getByTestId("readability-controls");
    await expect(sheet).toHaveAttribute("data-open","true");
    await expect(sheet).toBeInViewport({ratio:1});
    const contrast=page.getByRole("switch",{name:"High contrast"});
    await expect(contrast).toHaveAttribute("aria-checked","false");
    await contrast.click();
    await expect(contrast).toHaveAttribute("aria-checked","true");
    await expect(page.locator("html")).toHaveAttribute("data-contrast","high");
    await page.getByTestId("display-backdrop").click({position:{x:10,y:10}});
    await expect(sheet).toHaveAttribute("data-open","false");
    await expect(page.getByTestId("text-size-trigger")).toBeFocused();
  });
}
