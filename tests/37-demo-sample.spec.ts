import { expect, test } from "./fixtures";
import { APP } from "./helpers";
import { DEMO_SAMPLE_WAV_PATH } from "../lib/listening/demo-audio";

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

  test("empty My calls shows Try a sample call", async ({ page }) => {
    await page.goto(`${APP}/`);
    await expect(page.getByTestId("try-sample-call")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("try-sample-call")).toHaveText("Try a sample call");
  });

  test("public demo WAV is served", async ({ request }) => {
    const res = await request.get(DEMO_SAMPLE_WAV_PATH);
    expect(res.ok()).toBeTruthy();
    expect(res.headers()["content-type"] ?? "").toMatch(/audio|octet-stream/i);
  });
});