import { expect, test, type Page } from "@playwright/test";
import { openScripted, routeChecks, SAMPLE_LINES, sampleReply, SARAH, say } from "./listening-script";
import { proofPath } from "./helpers";

// Issue 435 (designer): whenever the app isn't hearing the call, the screen says so at every
// level. When only the advice fails the words still come in, so the label stays "Listening".
type Level = "ok" | "careful" | "stop";
const LINES: Record<Level, number> = { ok: 1, careful: 2, stop: 5 };
const pill = (page: Page) => page.getByTestId("listening-pill");
const row = (page: Page) => page.getByTestId("not-hearing");

async function start(page: Page, level: Level, width = 390, height = 844, step = 0) {
  await page.setViewportSize({ width, height });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
  for (const line of SAMPLE_LINES.slice(0, LINES[level])) await say(page, line);
  await expect(page.getByTestId("listening")).toHaveAttribute("data-level", level, { timeout: 10_000 });
  await expect(pill(page)).toHaveText("Listening");
}
const drop = (page: Page, kind: "c" | "d") =>
  page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem(k), kind);

for (const kind of ["c", "d"] as const)
  test(`calm, ${kind}: the label, the title and the bottom bar say Not listening, and all of it goes`, async ({ page }) => {
    await start(page, "ok");
    await drop(page, kind);
    await expect(pill(page)).toHaveText("Not listening");
    await expect(page.locator(".listen-title")).toHaveText("Not listening");
    await expect(page.getByText("No warning signs")).toHaveCount(0);
    if (await page.getByTestId("bar-status").count()) await expect(page.getByTestId("bar-status")).toHaveText("Not listening");
    await expect(row(page)).toHaveCount(0);
    await page.screenshot({ path: proofPath("435-not-listening", `calm-${kind}.png`) });
    await page.getByTestId("listening-try-again").click();
    await expect(pill(page)).toHaveText("Listening");
    await expect(page.locator(".listen-title")).toHaveText("Listening");
    await expect(page.getByTestId("bar-status")).toContainText("No warning signs");
  });

test("calm, only the advice is down: still Listening, and the bottom bar says Not checking", async ({ page }) => {
  await start(page, "ok");
  await page.route("**/api/check", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }));
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 20_000 });
  await expect(pill(page)).toHaveText("Listening");
  await expect(page.locator(".listen-title")).toHaveText("Listening");
  await expect(page.getByText("No warning signs")).toHaveCount(0);
  await expect(page.getByTestId("bar-status")).toHaveText("Not checking");
  await page.screenshot({ path: proofPath("435-not-listening", "calm-not-checking.png") });
});

for (const level of ["careful", "stop"] as const)
  for (const v of [
    { width: 390, height: 844, step: 0 },
    { width: 320, height: 568, step: 4 },
    { width: 360, height: 640, step: 4 },
    { width: 844, height: 390, step: 0 },
    { width: 1151, height: 691, step: 0 },
    { width: 1280, height: 800, step: 0 },
  ])
    test(`${level} ${v.width}x${v.height} step ${v.step}: one row under the card, the warning stays put, and it goes at once`, async ({ page }) => {
      await start(page, level, v.width, v.height, v.step);
      const card = page.getByTestId(`status-${level}`);
      await page.waitForTimeout(700);
      const before = (await card.boundingBox())!;
      await drop(page, "c");
      await expect(pill(page)).toHaveText("Not listening");
      await expect(row(page)).toContainText("I can't hear the call right now.");
      await page.waitForTimeout(300);
      const after = (await card.boundingBox())!;
      expect(after, "the warning doesn't move or change size").toEqual(before);
      const box = (await row(page).boundingBox())!;
      expect(box.y - (after.y + after.height), "12px under the card").toBeCloseTo(12, 0);
      expect(box.x + box.width, "inside the screen").toBeLessThanOrEqual(v.width + 0.5);
      const button = row(page).getByRole("button", { name: "Try again" });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: proofPath("435-not-listening", `${level}-${v.width}x${v.height}-${100 + v.step * 25}.png`) });
      // The row can be brought clear of the bottom bar, and pressing it works.
      await button.scrollIntoViewIfNeeded();
      await button.click({ timeout: 3_000 });
      await expect(row(page)).toHaveCount(0);
      await expect(pill(page)).toHaveText("Listening");
      await expect(card).toBeVisible();
    });
