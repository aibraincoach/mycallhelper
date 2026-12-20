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
  const { area, need } = await noteSpace(page);
  expect(area).toBeGreaterThanOrEqual(need - 1);
});

test("S2: after I said it at 320x500 200% normal contrast, the note keeps two lines", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await page.waitForTimeout(400);
  const root = page.getByTestId("listening");
  await expect(root).toHaveAttribute("data-drops", /drop-hearing-calm/);
  await expect(root).toHaveAttribute("data-fits", "true");
  await expect(hearing(page)).toBeHidden();
  const { area, need } = await noteSpace(page);
  expect(area).toBeGreaterThanOrEqual(need - 1);
});

test("S2: before the first note, the hearing line stays (320x500 200%)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.getByRole("button", { name: "I said it" }).click();
  await page.waitForTimeout(400);
  await expect(page.locator('[data-testid="note"]')).toHaveCount(0);
  await expect(hearing(page)).toBeVisible();
});

test("S2: while a problem shows, the S2 step does not act (320x500 200%)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
  const root = page.getByTestId("listening");
  await expect(root).toHaveAttribute("data-problem", "on");
  await page.waitForTimeout(400);
  // The problem takes the hearing line's place anyway (globals.css); the S2 step is not in
  // the problem's drop list, and its CSS rule would not match even if the class were left.
  await expect(root).not.toHaveAttribute("data-drops", /drop-hearing-calm/);
  const s2Matches = await page.evaluate(() =>
    document.querySelector(".hearing-line")?.matches('.listening.drop-hearing-calm:not([data-problem="on"]) .hearing-line') ?? false,
  );
  expect(s2Matches).toBe(false);
  await expect(page.getByTestId("problem-d")).toBeVisible();
});

test("PR #261 designer ruling: at 320x500 200% the newest note shows from its first line", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await page.waitForTimeout(400);
  const m = await page.evaluate(() => {
    const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
    const notes = scroll.querySelectorAll<HTMLElement>('[data-testid="note"]');
    const last = notes[notes.length - 1];
    const s = scroll.getBoundingClientRect();
    const r = last.getBoundingClientRect();
    return { scrollTop: scroll.scrollTop, noteH: last.offsetHeight, areaH: scroll.clientHeight, deltaTop: r.top - s.top, text: last.innerText };
  });
  expect(m.text.length, "a note arrived").toBeGreaterThan(0);
  expect(m.noteH, "the note is taller than the panel (the ruled case)").toBeGreaterThan(m.areaH);
  expect(m.deltaTop, "the newest note starts at the top of the panel, not its end").toBeLessThanOrEqual(1);
  expect(m.deltaTop).toBeGreaterThanOrEqual(-1);
});

test("PR #261 designer ruling: the calm card tick aligns to the heading's first line", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.getByRole("button", { name: "I said it" }).click();
  await expect(page.getByTestId("status-ok")).toBeVisible();
  const m = await page.evaluate(() => {
    const row = document.querySelector<HTMLElement>(".status-title-row")!;
    const tick = row.querySelector<HTMLElement>(".status-check")!.getBoundingClientRect();
    const heading = row.getBoundingClientRect();
    return { align: getComputedStyle(row).alignItems, tickTop: tick.top, headingTop: heading.top };
  });
  expect(["flex-start", "flow-start"]).toContain(m.align);
  expect(Math.abs(m.tickTop - m.headingTop)).toBeLessThanOrEqual(1);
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
