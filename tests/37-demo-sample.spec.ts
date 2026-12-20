import { expect, test } from "./fixtures";
import { APP, proofPath } from "./helpers";
import { DEMO_SAMPLE_WAV_PATH } from "../lib/listening/demo-audio";
import { HEARING_COPY } from "../lib/listening/hearing";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";

// This flag lets the sample's audio start with no press, so these tests cover
// what happens after the audio opens. It also hides the no-press stall (#80):
// tests/42-demo-path.spec.ts covers that case without the flag.
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } });

test.describe("slice 11 sample demo", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("mch.firstVisitDone", "1");
    });
  });

  test("/demo starts a demo call on the listening screen", async ({ page }) => {
    await page.goto(`${APP}/demo`);
    await expect(page).toHaveURL(/\/listening/, { timeout: 60_000 });
    await expect(page.getByTestId("listening")).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () =>
        page.evaluate(() => (window as unknown as { __mchListeningBarStore?: { get(): { sampleDemo?: boolean } | null } }).__mchListeningBarStore?.get()?.sampleDemo),
      )
      .toBe(true);
    const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    expect(id).toBeTruthy();
    const call = await page.evaluate(async (callId) => {
      const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ demo?: boolean; title: string }> } })
        .__myCallHelperDb;
      return db.getCall(callId!);
    }, id);
    expect(call).toMatchObject({ demo: true, title: "Sample call" });
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true");
  });

  test("sample playback never blames the phone on silent gaps", async ({ page }) => {
    await page.goto(`${APP}/demo`);
    await expect(page).toHaveURL(/\/listening/, { timeout: 60_000 });
    const line = page.getByTestId("hearing-line");
    await expect(line).toHaveAttribute("data-state", "hearing", { timeout: 60_000 });
    await line.screenshot({ path: proofPath("demo-hearing-after-fix.png") });
    await page.waitForTimeout(11_000);
    await expect(line).toHaveAttribute("data-state", "hearing");
    await expect(line).toHaveText(HEARING_COPY.hearing);
    await expect(line).not.toContainText("Turn up your phone");
  });

  test("empty My calls shows Try a sample call", async ({ page }) => {
    await page.goto(`${APP}/`);
    await expect(page.getByTestId("try-sample-call")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("try-sample-call")).toHaveText("Try a sample call");
  });

  test("demo sample connects to the speakers; other sources do not (#248)", async ({ page }) => {
    await page.goto(`${APP}/demo`);
    await expect(page).toHaveURL(/\/listening/, { timeout: 60_000 });
    await expect(page.getByTestId("listening")).toBeVisible({ timeout: 60_000 });
    // The demo graph wired the sample to the output: the flag is set only by
    // the source.connect(ctx.destination) line in openDemoSampleCall (which
    // throws unless the context reaches running, so the flag means live audio).
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __demoAudible?: boolean }).__demoAudible), { timeout: 60_000 })
      .toBe(true);
  });

  test("scripted (non-demo) listening never wires the speakers (#248)", async ({ page }) => {
    await routeChecks(page, sampleReply);
    await openScripted(page, {});
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 60_000 });
    expect(await page.evaluate(() => (window as unknown as { __demoAudible?: boolean }).__demoAudible)).toBeUndefined();
  });

  test("public demo WAV is served", async ({ request }) => {
    const res = await request.get(DEMO_SAMPLE_WAV_PATH);
    expect(res.ok()).toBeTruthy();
    expect(res.headers()["content-type"] ?? "").toMatch(/audio|octet-stream/i);
  });
});