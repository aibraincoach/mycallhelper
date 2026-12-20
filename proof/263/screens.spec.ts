import path from "node:path";
import { expect, test } from "../../tests/fixtures";
import { APP, waitForHydration } from "../../tests/helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "../../tests/listening-script";

// Issue 263: real captures of the Listening and STOP screens used on the front page.
// Run: npx playwright test -c proof/263/screens.config.ts
const OUT = path.resolve(__dirname, "..", "..", "public", "brand");

test.use({ allowedConsoleErrors: [/502|Bad Gateway|500|Internal Server Error/] });

test("capture real Listening screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 15_000 });
  const said = page.getByRole("button", { name: "I said it" });
  if (await said.isVisible()) await said.click();
  await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("live-strip")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("listen-bar")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.locator('[data-testid="listening"]').screenshot({
    path: path.join(OUT, "onboarding-listening.png"),
    animations: "disabled",
  });
});

test("capture real STOP screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.locator('[data-testid="listening"]').screenshot({
    path: path.join(OUT, "onboarding-stop.png"),
    animations: "disabled",
  });
});
