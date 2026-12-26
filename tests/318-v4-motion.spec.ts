import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type ReplyFor } from "./listening-script";

// V4-3 motion rules (issue 318): every change on the call screen is an opacity fade of 0.6s;
// one change at a time, at least 3 seconds apart; a warning goes before the line that came
// with it; under prefers-reduced-motion: reduce nothing fades, things just appear.

const tipMotion = (page: Page) =>
  page.getByTestId("tip-card").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { name: cs.animationName, dur: cs.animationDuration, timing: cs.animationTimingFunction };
  });

/** STOP, then "This is a false alarm": the calm card comes back. */
async function calmAfterFalseAlarm(page: Page) {
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("false-alarm").click();
  await expect(page.getByTestId("tip-card")).toBeVisible();
}

test("reduced motion: no fade on the card or the note", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.getByTestId("tip-card").waitFor();
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);
  const noteAnim = await page.getByTestId("note").first().evaluate((el) => getComputedStyle(el).animationName);
  expect(noteAnim).toBe("none");
  // After "I said it" the calm card never fades, so look where it otherwise would.
  await calmAfterFalseAlarm(page);
  expect((await tipMotion(page)).name).toBe("none");
});

test("the calm card: no fade on \"I said it\", its own 0.6s fade when it comes back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH, reminder: true });
  await page.getByTestId("said-it").click();
  await expect(page.getByTestId("tip-card")).toBeVisible();
  // Designer on issue 16: the person pressed the button, so the next card is simply there.
  expect((await tipMotion(page)).name).toBe("none");
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);
  await calmAfterFalseAlarm(page);
  expect(await tipMotion(page)).toEqual({ name: "v4-fade", dur: "0.6s", timing: "ease-out" });
});

test("motion: 0.6s opacity fade; warning first, its line 3 s later", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.getByTestId("tip-card").waitFor();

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

// The check reply grows one note per line said (like the live check).
const growingReply: ReplyFor = (text) => {
  const reply = sampleReply(text);
  const heard = SAMPLE_LINES.filter((line) => text.includes(line)).length;
  if (reply.level === "stop") return reply;
  return { ...reply, notes: SAMPLE_NOTES.slice(0, Math.max(1, heard)) };
};

test("STOP bypasses the queue and shows at once with its notes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, growingReply);
  await openScripted(page, { helper: SARAH });
  await page.getByTestId("tip-card").waitFor();
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);

  // A line lands 1 s before STOP: its change is queued behind the 3 s gap.
  await say(page, SAMPLE_LINES[2]);
  await page.waitForTimeout(1_000);
  const t0 = Date.now();
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 500 });
  expect(Date.now() - t0, "STOP shown within 500ms of its check result").toBeLessThan(500);
  // STOP takes its notes with it: the causing line is visible under the card.
  await expect(page.getByTestId("note")).toHaveCount(5);
  await expect(page.getByTestId("status-stop")).toContainText("Read me the code we just texted you");
});

test("fast talker: 10 lines 1 s apart never fall behind by more than about 3 s", async ({ page }) => {
  const lines = Array.from({ length: 10 }, (_, i) => `Line ${i + 1} is being said.`);
  const reply: ReplyFor = (text) => ({ level: "ok", notes: lines.slice(0, Math.max(1, lines.filter((l) => text.includes(l)).length)) });
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, reply);
  await openScripted(page, { helper: SARAH });
  await page.getByTestId("tip-card").waitFor();
  let t10 = 0;
  for (let i = 0; i < lines.length; i += 1) {
    await say(page, lines[i]);
    if (i === lines.length - 1) t10 = Date.now();
    await page.waitForTimeout(1_000);
  }
  await expect(page.getByTestId("note")).toHaveCount(10, { timeout: 3_500 });
  expect(Date.now() - t10, "10th line shown within ~3 s of arriving").toBeLessThanOrEqual(3_500);
  await expect(page.getByTestId("note").last()).toContainText("Line 10 is being said.");
});
