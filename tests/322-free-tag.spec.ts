import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";

// Issue #322: the Free tag reads ink-on-lime in normal mode and white-on-black in high
// contrast, at the 15px project floor, the same pill size in both modes (the pill is
// 24px on main too; the plan proves the size did not change). No extra border.
test.describe("free tag contrast (#322)", () => {
  test("390px: normal ink-on-lime, high-contrast white-on-black, same pill size", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(APP);
    await waitForHydration(page);
    const tag = page.getByTestId("front-page").getByText("Free", { exact: true });
    await expect(tag).toBeVisible();
    expect(await tag.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(178, 194, 72)");
    expect(await tag.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(26, 26, 23)");
    expect(await tag.evaluate((el) => getComputedStyle(el).fontSize)).toBe("15px");
    const h = await tag.evaluate((el) => el.getBoundingClientRect().height);

    await seedSettings(page, { textStep: 0, contrast: "high" });
    await page.reload();
    await waitForHydration(page);
    const hc = page.getByTestId("front-page").getByText("Free", { exact: true });
    await expect(hc).toBeVisible();
    expect(await hc.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(0, 0, 0)");
    expect(await hc.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(255, 255, 255)");
    const hh = await hc.evaluate((el) => el.getBoundingClientRect().height);
    expect(hh, "the pill is the same size in high contrast").toBeGreaterThanOrEqual(h - 0.5);
    expect(hh, "the pill is the same size in high contrast").toBeLessThanOrEqual(h + 0.5);
  });

  test("390px at 200%: the tag scales from the 15px floor", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(APP);
    await waitForHydration(page);
    const tag = page.getByTestId("front-page").getByText("Free", { exact: true });
    await expect(tag).toBeVisible();
    expect(await tag.evaluate((el) => getComputedStyle(el).fontSize)).toBe("30px");
  });
});
