import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { QUIET_CARD } from "../lib/listening/hearing";

// Wave C: the listening screen's three states, offline (scripted source,
// scripted /api/check; no paid calls).

const PEEK = process.env.PEEK_DIR;

for (const size of [
  { name: "ipad-landscape", width: 1180, height: 820 },
  { name: "phone", width: 360, height: 780 },
]) {
  test(`peek: calm -> careful -> STOP on ${size.name}`, async ({ page }) => {
    test.skip(!PEEK, "set PEEK_DIR to capture");
    await page.setViewportSize({ width: size.width, height: size.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.screenshot({ path: `${PEEK}/${size.name}-calm.png` });
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await page.screenshot({ path: `${PEEK}/${size.name}-careful.png` });
    await say(page, SAMPLE_LINES[2]);
    await say(page, SAMPLE_LINES[3]);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: `${PEEK}/${size.name}-stop.png` });
  });
}

// PM option 1 (02:46Z): on phones at 175%+ in calm, the #16 reminder takes the
// status card's place, with the full sentence if it fits with the newest note
// line visible. Measured at both big steps; the numbers go in the PR.
for (const textStep of [3, 4]) {
  test(`phone ${textStep === 3 ? 175 : 200}% calm: the reminder (measured fallback sentence) fits with the newest note line visible`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep, contrast: "high" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const reminder = page.getByTestId("recording-reminder");
    // The full sentence was measured not to fit here (2px / 0px of the newest line); the short form ships.
    // Slice 26 (decision E): one short form, the board's, with nothing in front.
    await expect(reminder.locator(".reminder-short")).toBeVisible();
    await expect(reminder.locator(".reminder-short")).toHaveText("“This call is being recorded.”");
    await expect(reminder.locator(".reminder-long")).toBeHidden();
    await expect(page.getByTestId("status-ok")).toBeHidden();
    const m = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
      const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!.getBoundingClientRect();
      const note = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')].pop()!;
      const n = note.getBoundingClientRect();
      return {
        reminder: Math.round(document.querySelector<HTMLElement>('[data-testid="recording-reminder"]')!.getBoundingClientRect().height),
        clipped: root.scrollHeight > root.clientHeight + 1,
        drops: root.dataset.drops,
        noteVisible: Math.round(Math.min(n.bottom, scroll.bottom) - Math.max(n.top, scroll.top)),
        line: parseFloat(getComputedStyle(note).lineHeight),
      };
    });
    console.log(`reminder-fit ${textStep === 3 ? 175 : 200}%: ${JSON.stringify(m)}`);
    expect(m.clipped).toBe(false);
    // The newest line itself, plus the note's 8px bottom padding below it.
    expect(m.noteVisible).toBeGreaterThanOrEqual(m.line + 8 - 1);
    // After "I said it" the status card comes back.
    await page.getByRole("button", { name: "I said it" }).click();
    await expect(page.getByTestId("status-ok")).toBeVisible();
    await expect(reminder).toHaveCount(0);
  });
}

test("phone 200% calm: the 'can't hear' message is never dropped for the reminder; the reminder steps aside until sound returns", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  const reminder = page.getByTestId("recording-reminder");
  const hearingLine = page.getByTestId("hearing-line");
  await expect(reminder).toBeVisible();
  await expect(hearingLine).toBeHidden(); // the green line gives way to the reminder
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"));
  await expect(hearingLine).toHaveAttribute("data-state", "quiet");
  await expect(reminder).toHaveCount(0);
  // Slice 57 (issue 178): in calm the quiet card shows, not "No warning signs"; the top line
  // steps aside so "I can't hear the call" isn't on screen twice.
  await expect(page.getByTestId("status-quiet")).toBeVisible();
  // Visible, not only in the markup (issue 197): the heading and the action always show.
  await expect(page.getByTestId("status-quiet").getByRole("heading")).toHaveText(QUIET_CARD.title);
  await expect(page.getByTestId("status-quiet").getByRole("heading")).toBeVisible();
  await expect(page.getByTestId("status-quiet").locator(".status-quiet-fix")).toHaveText(QUIET_CARD.fix);
  await expect(page.getByTestId("status-quiet").locator(".status-quiet-fix")).toBeVisible();
  await expect(page.getByTestId("status-ok")).toHaveCount(0);
  await expect(hearingLine).toBeHidden();
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("hearing"));
  await expect(reminder).toBeVisible();
  await expect(hearingLine).toBeHidden();
});

test("phone 175% calm: reminder hides on careful and STOP; returns after false alarm until I said it", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seedSettings(page, { textStep: 3, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  const reminder = page.getByTestId("recording-reminder");

  await say(page, SAMPLE_LINES[0]);
  await expect(reminder).toBeVisible();

  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible();
  await expect(reminder).toHaveCount(0);

  await say(page, SAMPLE_LINES[2]);
  await say(page, SAMPLE_LINES[3]);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(reminder).toHaveCount(0);

  await page.getByTestId("false-alarm").click();
  await expect(reminder).toBeVisible();
  await expect(page.getByTestId("status-ok")).toBeHidden();

  await page.getByRole("button", { name: "I said it" }).click();
  await expect(reminder).toHaveCount(0);
  await expect(page.getByTestId("status-ok")).toBeVisible();
});
