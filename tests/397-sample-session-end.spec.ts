import { expect, test } from "./fixtures";
import { APP } from "./helpers";
import { hear, installFakeCall, routeFakeCall, waitConnected } from "./73-real-path";
import { sampleReply, SAMPLE_LINES } from "./listening-script";

test("397 the local sample recording ends the listening session without a press", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);
  await page.goto(`${APP}demo`);
  await expect(page).toHaveURL(/\/listening\?demoSample=1/, { timeout: 60_000 });
  await waitConnected(page);
  // Fake transcription of the local sample, with the actual session and audio
  // graph running. No real provider traffic and no Stop or Hang-up press.
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toBeVisible();
  const sessionClosed = () => page.evaluate(() => {
    const fake = (window as unknown as { __fake: { pcs: Array<{ closed: boolean }> } }).__fake;
    return fake.pcs.at(-1)?.closed === true;
  });
  expect(await sessionClosed()).toBe(false);
  await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 30_000 });
  await expect.poll(sessionClosed, { timeout: 5000 }).toBe(true);
  await expect(page.getByTestId("stop-listening")).toHaveCount(0);
});
