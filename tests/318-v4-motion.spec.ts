import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// V4-3 motion rules (issue 318): every change on the call screen is an opacity fade of 0.6s;
// one change at a time, at least 3 seconds apart; a warning goes before the line that came
// with it; under prefers-reduced-motion: reduce nothing fades, things just appear.

test("reduced motion: no fade on the card or the note", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.getByTestId("tip-card").waitFor();
  const tipAnim = await page.getByTestId("tip-card").evaluate((el) => getComputedStyle(el).animationName);
  expect(tipAnim).toBe("none");
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);
  const noteAnim = await page.getByTestId("note").first().evaluate((el) => getComputedStyle(el).animationName);
  expect(noteAnim).toBe("none");
});

test("motion: 0.6s opacity fade; warning first, its line 3 s later", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.getByTestId("tip-card").waitFor();
  const tipStyle = await page.getByTestId("tip-card").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { name: cs.animationName, dur: cs.animationDuration, timing: cs.animationTimingFunction };
  });
  expect(tipStyle.name).toBe("v4-fade");
  expect(tipStyle.dur).toBe("0.6s");
  expect(tipStyle.timing).toBe("ease-out");

  // First line: note appears at once (no earlier change to wait for).
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);
  const tNote1 = Date.now();

  // Second line brings Be careful AND a new note together: the warning goes first...
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  const tWarn = Date.now();
  expect(tWarn - tNote1, "warning at least 3 s after the previous change").toBeGreaterThanOrEqual(2700);
  // ...and the new line is not on screen with it.
  await expect(page.getByTestId("note")).toHaveCount(1);

  // ...the line follows at least 3 s later.
  await expect(page.getByTestId("note")).toHaveCount(2, { timeout: 10_000 });
  const tNote2 = Date.now();
  expect(tNote2 - tWarn, "line at least 3 s after the warning").toBeGreaterThanOrEqual(2700);

  // The new card fades (opacity only), 0.6s.
  const cardStyle = await page.getByTestId("status-careful").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { name: cs.animationName, dur: cs.animationDuration };
  });
  expect(cardStyle.name).toBe("v4-fade");
  expect(cardStyle.dur).toBe("0.6s");
  // No moving keyframes anywhere on the call screen's cards or notes.
  const names = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".v4-card, .note, .v4-note-tag")].map((el) => getComputedStyle(el).animationName),
  );
  for (const n of names) expect(["v4-fade", "none"]).toContain(n);
});
