import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Slice 44 (issue 160), S2 (PM 22:50Z): in calm on a phone under 360px at 175%+, the hearing
// line may go last, only when the newest note would otherwise be cut, never while a problem
// shows and never before the first note.

const hearing = (page: import("@playwright/test").Page) => page.locator(".hearing-line");

test("S2: after I said it at 320x568 200%, the hearing line goes so the note keeps two lines", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await page.waitForTimeout(400);
  const root = page.getByTestId("listening");
  await expect(root).toHaveAttribute("data-drops", /drop-hearing-calm/);
  await expect(root).toHaveAttribute("data-fits", "true");
  await expect(hearing(page)).toBeHidden();
});

test("S2: before the first note, the hearing line stays (320x568 200%)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.getByRole("button", { name: "I said it" }).click();
  await page.waitForTimeout(400);
  await expect(page.locator('[data-testid="note"]')).toHaveCount(0);
  await expect(hearing(page)).toBeVisible();
});

test("S2: while a problem shows, the S2 step does not act (320x568 200%)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
  const root = page.getByTestId("listening");
  await expect(root).toHaveAttribute("data-problem", "on");
  await page.waitForTimeout(400);
  // While a problem shows, the problem takes the hearing line's place anyway ("I can hear the
  // call." is not true then; globals.css, B2). The S2 step itself must not be what hides it:
  // its rule only matches with data-problem="off".
  const s2Matches = await page.evaluate(() =>
    document.querySelector(".hearing-line")?.matches('.listening.drop-hearing-calm[data-problem="off"]:has([data-testid="note"]) .hearing-line') ?? false,
  );
  expect(s2Matches).toBe(false);
  await expect(page.getByTestId("problem-d")).toBeVisible();
});

test("S2 is scoped: at 360x640 200% the hearing line is not dropped in calm", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await page.waitForTimeout(400);
  await expect(hearing(page)).toBeVisible();
});
