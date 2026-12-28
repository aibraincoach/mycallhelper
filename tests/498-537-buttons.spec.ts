import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";

const proof = process.env.BUTTON_PROOF ?? "after";

test("Start listening and Allow the microphone use the app font", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, name, size] of [["/my-calls", "Start listening", 27], ["/allow-microphone", "Allow the microphone", 18]] as const) {
    await page.goto(path);
    await waitForHydration(page);
    const button = page.getByRole("button", { name, exact: true });
    await expect(button).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await button.screenshot({ path: `proof/498-537/${proof}-${path.slice(1)}.png` });
    const style = await button.evaluate(el => {
      const css = getComputedStyle(el);
      return { family: css.fontFamily.toLowerCase(), weight: css.fontWeight, size: parseFloat(css.fontSize) };
    });
    expect.soft(style.family).toContain("atkinson");
    expect.soft(style.weight).toBe("700");
    expect.soft(style.size).toBe(size);
  }
});

test("the sample real-call button takes 24px corners when wrapped", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto("/my-calls");
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(call: object): Promise<void> } }).__myCallHelperDb;
    await db.putCall({ id: "demo-537", demo: true, startTime: "2026-12-20T10:00:00.000Z", length: 40, title: "Sample call", about: [], notes: [], fullText: "Hello.", verdict: "stop", reasons: [], todoStates: {}, falseAlarm: false, hungUp: true });
  });
  await page.goto("/call?id=demo-537");
  const button = page.getByRole("button", { name: "Start on a real call", exact: true });
  await expect(button).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await button.screenshot({ path: `proof/498-537/${proof}-wrapped.png` });
  await expect(button).toHaveCSS("border-radius", "24px");
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.evaluate(() => document.documentElement.dataset.textStep = "0");
  await expect(button).toHaveCSS("border-radius", "999px");
});
