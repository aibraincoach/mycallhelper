import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";
import { installFakeCall, routeFakeCall, waitConnected } from "./73-real-path";
import { sampleReply } from "./listening-script";

test("ordinary start sends one server offer, never receives a browser secret, and closes on Stop", async ({ page }) => {
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);
  const legacy: string[] = [];
  const starts: unknown[] = [];
  const ends: unknown[] = [];
  await page.route("**/api/transcription/secret", route => { legacy.push("secret"); return route.fallback(); });
  await page.route("https://api.openai.com/v1/realtime/calls", route => { legacy.push("offer"); return route.fallback(); });
  await page.route("**/api/transcription/start", route => {
    starts.push(route.request().postDataJSON());
    return route.fulfill({ json: { sdp: "v=0 fake-answer", pass: "test-call-pass" } });
  });
  await page.route("**/api/transcription/end", route => {
    ends.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto(APP + "allow-microphone");
  await waitForHydration(page);
  await page.getByTestId("allow-continue").click();
  await waitConnected(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible();
  expect(legacy).toEqual([]);
  expect(starts).toHaveLength(1);
  expect(starts[0]).toMatchObject({ sdp: expect.any(String) });
  await page.getByTestId("stop-listening").click();
  await expect.poll(() => ends).toEqual([{ pass: "test-call-pass" }]);
  await expect.poll(() => page.evaluate(() => (window as any).__fake.tracks.every((track: MediaStreamTrack) => track.readyState === "ended"))).toBe(true);
});

// Private timing run: same synthetic provider latency before and after; no paid call.
test("start-time sample", async ({ page }) => {
  test.skip(process.env.MCH_START_TIMING !== "1", "local comparison only");
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);
  await page.route("**/api/transcription/secret", async route => {
    await new Promise(resolve => setTimeout(resolve, 120));
    await route.fallback();
  });
  await page.route("https://api.openai.com/v1/realtime/calls", async route => {
    await new Promise(resolve => setTimeout(resolve, 120));
    await route.fallback();
  });
  await page.route("**/api/transcription/start", async route => {
    await new Promise(resolve => setTimeout(resolve, 240));
    await route.fulfill({ json: { sdp:"v=0 fake-answer",pass:"test-timing-pass" } });
  });
  await page.route("**/api/transcription/end", route => route.fulfill({ json: { ok:true } }));
  await page.goto(APP+"allow-microphone");
  await waitForHydration(page);
  const started = performance.now();
  await page.getByTestId("allow-continue").click();
  await waitConnected(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible();
  console.log("START_TIMING_MS", Math.round(performance.now()-started));
  await page.getByTestId("stop-listening").click();
});
