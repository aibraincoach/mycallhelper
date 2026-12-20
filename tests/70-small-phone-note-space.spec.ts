import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Slice 62 (issue 160), S2, ported from slice 44 onto the large-print look: in calm on a phone
// under 360px at 175%+, the hearing line may go last, only when the newest note would
// otherwise be cut, never while a problem or the quiet card shows and never before the first
// note. S3 (the repeated Notes title) is the large-print look's rule from PR 176: the h2 is
// visually hidden at every size.

const hearing = (page: import("@playwright/test").Page) => page.locator(".hearing-line");

// The note area against two of the Notes line-heights (plus the note's 8px bottom padding),
// as lib/listening/use-live-fit.ts measures it.
async function noteSpace(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const notes = document.querySelector<HTMLElement>("[data-notes]")!;
    const scroll = notes.querySelector<HTMLElement>("[data-testid=note-scroll]")!;
    const line = parseFloat(getComputedStyle(notes).lineHeight);
    return { area: scroll.clientHeight, need: 2 * line + 8 };
  });
}

test("at 320x500 200% after I said it, the note keeps two lines and fits", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await page.waitForTimeout(400);
  const root = page.getByTestId("listening");
  await expect(root).toHaveAttribute("data-fits", "true");
  const { area, need } = await noteSpace(page);
  expect(area).toBeGreaterThanOrEqual(need - 1);
});

test("before the first note, the Say this first box stays and the screen fits (320x500 200%)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await expect(page.getByTestId("note")).toHaveCount(0);
  await expect(page.getByTestId("recording-reminder")).toBeVisible();
  await expect(page.getByTestId("listening")).toHaveAttribute("data-fits", "true");
});

test("while a problem shows, the quiet hearing state does not displace the problem card (320x500 200%)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
  const root = page.getByTestId("listening");
  await expect(root).toHaveAttribute("data-problem", "on");
  await expect(page.getByTestId("problem-d")).toBeVisible();
  await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
});

test("at 360x640 200% calm fits with the newest note visible", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await page.waitForTimeout(400);
  await expect(page.getByTestId("listening")).toHaveAttribute("data-fits", "true");
  await expect(page.getByTestId("note")).toBeVisible();
});

// S3 (PR 176's rule): the Notes h2 exists and is visually hidden at every size; the tabs say it.
for (const cell of [
  { id: "320x500-200", w: 320, h: 500, textStep: 4 },
  { id: "320x568-150", w: 320, h: 568, textStep: 2 },
  { id: "360x640-200", w: 360, h: 640, textStep: 4 },
  { id: "1280x800-100", w: 1280, h: 800, textStep: 0 },
] as const)
  test(`S3: the Notes h2 is there and visually hidden (${cell.id})`, async ({ page }) => {
    await page.setViewportSize({ width: cell.w, height: cell.h });
    await seedSettings(page, { textStep: cell.textStep, contrast: "high" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const heading = page.getByRole("heading", { name: "Notes", level: 2 });
    await expect(heading).toHaveCount(1);
    const box = (await heading.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(1);
  });
