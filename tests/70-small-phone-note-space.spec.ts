import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Slice 44 (issue 160), S2 (PM 22:50Z): in calm on a phone under 360px at 175%+, the hearing
// line may go last, only when the newest note would otherwise be cut, never while a problem
// shows and never before the first note.

const hearing = (page: import("@playwright/test").Page) => page.locator(".hearing-line");

// With S3 (the repeated Notes title hidden), 320x568 keeps the hearing line; S2 acts on
// shorter screens, from about 500px tall.
test("S2: after I said it at 320x500 200%, the hearing line goes so the note keeps two lines", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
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

// S3 (PM 02:15Z): under 360px at 175%+ the visible "Notes" title is hidden on screen only; it
// stays the h2 in the accessibility tree. At 360px and below 175% it shows as before.
for (const cell of [
  { id: "320x568-175", w: 320, h: 568, textStep: 3, shown: false },
  { id: "320x568-200", w: 320, h: 568, textStep: 4, shown: false },
  { id: "320x568-150", w: 320, h: 568, textStep: 2, shown: true },
  { id: "360x640-200", w: 360, h: 640, textStep: 4, shown: true },
] as const)
  test(`S3: the Notes title is ${cell.shown ? "shown" : "hidden on screen, still the h2"} (${cell.id})`, async ({ page }) => {
    await page.setViewportSize({ width: cell.w, height: cell.h });
    await seedSettings(page, { textStep: cell.textStep, contrast: "high" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const heading = page.getByRole("heading", { name: "Notes", level: 2 });
    await expect(heading).toHaveCount(1);
    const box = (await heading.boundingBox())!;
    if (cell.shown) expect(box.height).toBeGreaterThan(20);
    else expect(box.height).toBeLessThanOrEqual(1);
    await expect(page.getByRole("tab", { name: "Notes" })).toBeVisible();
  });
