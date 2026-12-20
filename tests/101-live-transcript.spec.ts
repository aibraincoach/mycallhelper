import { expect, test } from "./fixtures";
import { APP, seedSettings } from "./helpers";
import { routeChecks, sampleReply, say, sayPartial } from "./listening-script";

// Slice 250 (#250): the words as they are heard land on the listening screen
// itself, line by line, newest at the bottom. Scripted source on the demo
// entry (the demo call with scripted words, so no paid calls): partial words
// appear while the turn is still being spoken, then stay as finished lines.

test.describe("live transcript strip", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
    await page.getByTestId("listening-pill").waitFor({ timeout: 30_000 });
    await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
  });

  test("partial words appear while spoken, then stay as finished lines, in order", async ({ page }) => {
    // Nothing heard yet: no strip.
    await expect(page.getByTestId("live-strip")).toHaveCount(0);
    const t0 = Date.now();
    await sayPartial(page, "Hi, this is Kevin");
    await expect(page.getByTestId("live-line").filter({ hasText: "Hi, this is Kevin" })).toBeVisible({ timeout: 10_000 });
    const firstMs = Date.now() - t0;
    // eslint-disable-next-line no-console
    console.log(`partial visible after ${firstMs}ms`);
    await say(page, "Hi, this is Kevin from the phone company.");
    await sayPartial(page, "There is a problem");
    await expect(
      page.getByTestId("live-line").filter({ hasText: "There is a problem" }),
    ).toBeVisible({ timeout: 10_000 });
    const lines = await page.getByTestId("live-line").allInnerTexts();
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines[lines.length - 2]).toContain("Kevin from the phone company");
    expect(lines[lines.length - 1]).toContain("There is a problem");
  });

  test("the strip is the demo call's own log region", async ({ page }) => {
    await sayPartial(page, "Hello?");
    const strip = page.getByTestId("live-strip");
    await expect(strip).toBeVisible({ timeout: 10_000 });
    await expect(strip).toHaveAttribute("role", "log");
  });
});
