import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";

// A real check's long reason leaves enough room for the tagged note to start
// near the lower edge, but not for every note line. No layout or CSS is mocked.
test("V5 tagged STOP note at the cue edge uses the row and keeps the end slot fixed", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, text => {
    const reply = sampleReply(text);
    if (reply.level !== "stop") return reply;
    return { ...reply, notes: ["The caller asked for the code the bank sent. He said the account would close unless I gave him the code."], highlight: 0,
      reasons: [{ quote: "Read me the code we just texted you", why: "A real bank does not need this code. The caller is trying to use it to sign in as you. Please hang up now. Call your bank using the number on your card. Don't use a number that the caller gives you." }] };
  });
  await openScripted(page, { helper: null });
  await say(page, SAMPLE_LINES[0]);
  const end = await page.getByTestId("stop-listening").boundingBox();
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible();
  await expect(page.getByTestId("note-tag-stop")).toBeVisible();
  const cue = page.getByTestId("more-below");
  await expect(cue).toBeVisible();
  const metrics = await page.evaluate(() => {
    const body = document.querySelector('[data-listening-body]')!;
    const row = document.querySelector('.v5-more-wrap')!;
    const edge = body.getBoundingClientRect().bottom + (row.getAttribute('data-mode') === 'row' ? row.getBoundingClientRect().height : 0);
    const note = document.querySelector('[data-testid="note-tag-stop"]')!.closest('li')!.getBoundingClientRect();
    const card = document.querySelector('[data-testid="status-stop"]')!.getBoundingClientRect();
    const stop = document.querySelector('.v5-stop-word')!.getBoundingClientRect();
    const hangup = document.querySelector('.v5-stop-hangup')!.getBoundingClientRect();
    return { edge, mode: row.getAttribute('data-mode'), note: note.toJSON(), card: card.toJSON(), stop: stop.toJSON(), hangup: hangup.toJSON(), body: body.getBoundingClientRect().toJSON(), row: row.getBoundingClientRect().toJSON() };
  });
  console.log('V5 tagged note edge', JSON.stringify(metrics));
  expect(metrics.card.bottom).toBeLessThanOrEqual(metrics.edge - 64);
  expect(metrics.note.bottom).toBeGreaterThan(metrics.edge - 64);
  expect(metrics.note.top).toBeLessThan(metrics.edge);
  expect(metrics.mode).toBe('row');
  expect(metrics.stop.bottom).toBeLessThanOrEqual(metrics.body.bottom);
  expect(metrics.hangup.bottom).toBeLessThanOrEqual(metrics.body.bottom);
  expect(await page.getByTestId('i-hung-up').boundingBox()).toEqual(end);
  await page.screenshot({ path: info.outputPath('tagged-stop-note-390x844-100.png'), animations: 'disabled' });
  await cue.click();
  await expect.poll(() => page.locator('[data-listening-body]').evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.getByTestId('i-hung-up').boundingBox()).toEqual(end);
});
