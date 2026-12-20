import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../../tests/helpers";

// Issue 263: My calls (empty and with calls) at phone, iPad and laptop, plus phone 200%.
// Run: MCH_TEST_PORT=3124 npx playwright test -c measure/results/263/capture.config.ts
const OUT = process.env.CAPTURE_DIR ?? path.join(__dirname, "after");
const NOW = new Date("2026-12-17T11:32:00-05:00");

const SIZES = [
  { tag: "phone-360x780", width: 360, height: 780 },
  { tag: "ipad-820x1180", width: 820, height: 1180 },
  { tag: "laptop-1280x800", width: 1280, height: 800 },
] as const;

async function shot(page: import("@playwright/test").Page, name: string, fullPage = true) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, animations: "disabled" });
}

async function seedCalls(page: import("@playwright/test").Page, withHelper: boolean) {
  const now = NOW.getTime();
  await page.evaluate(
    async ({ todayIso, yesterdayIso, withHelper }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
      if (withHelper) await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "", relationship: "" });
      const base = { notes: [], reasons: [], todoStates: {}, falseAlarm: false, hungUp: true };
      await db.putCall({ ...base, id: "c-ok", startTime: todayIso, length: 360, title: 'Call from "Doctor office"', about: ["Thursday appointment confirmed"], fullText: "", verdict: "ok" });
      await db.putCall({ ...base, id: "c-careful", startTime: todayIso, length: 240, title: "Phone company billing call", about: ["Asked for a verification code"], fullText: "", verdict: "careful" });
      await db.putCall({ ...base, id: "c-stop", startTime: yesterdayIso, length: 180, title: "Bank fraud line", about: [], fullText: "They wanted gift cards immediately.", verdict: "stop" });
    },
    { todayIso: new Date(now - 60 * 60_000).toISOString(), yesterdayIso: new Date(now - 86_400_000).toISOString(), withHelper },
  );
}

test.use({ timezoneId: "America/Toronto" });

test.describe("263 My calls", () => {
  for (const size of SIZES) {
    test(`empty ${size.tag}`, async ({ page }) => {
      await page.clock.install({ time: NOW });
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(APP);
      await waitForHydration(page);
      await expect(page.getByTestId("call-list-empty")).toBeVisible();
      await shot(page, `my-calls-empty-${size.tag}`);
    });

    test(`with calls ${size.tag}`, async ({ page }) => {
      await page.clock.install({ time: NOW });
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(APP);
      await waitForHydration(page);
      await seedCalls(page, true);
      await page.reload();
      await waitForHydration(page);
      await expect(page.getByTestId("call-row")).toHaveCount(3);
      await shot(page, `my-calls-list-${size.tag}`);
    });
  }

  test("phone 200% with calls", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(APP);
    await waitForHydration(page);
    await seedCalls(page, true);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-row")).toHaveCount(3);
    await shot(page, "my-calls-list-phone-360x780-200");
  });

  for (const size of SIZES) {
    test(`allow microphone ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`${APP}allow-microphone`);
      await waitForHydration(page);
      await expect(page.getByTestId("allow-microphone-screen")).toBeVisible();
      await shot(page, `allow-microphone-${size.tag}`, false);
    });
  }

  test("allow microphone phone 200%", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await expect(page.getByTestId("allow-microphone-screen")).toBeVisible();
    await shot(page, "allow-microphone-phone-360x780-200", false);
  });

  test("laptop with 8 calls scrolls inside the list", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
      const base = { notes: [], reasons: [], todoStates: {}, falseAlarm: false, hungUp: true, about: [] };
      for (let i = 0; i < 8; i += 1) {
        await db.putCall({
          ...base,
          id: `many-${i}`,
          startTime: new Date(Date.now() - i * 3600_000).toISOString(),
          length: 180,
          title: i === 3 ? "Bank fraud line" : `Call number ${i + 1}`,
          verdict: i === 3 ? "stop" : i % 2 ? "careful" : "ok",
        });
      }
    });
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-row")).toHaveCount(8);
    const m = await page.evaluate(() => {
      const list = document.querySelector('[data-testid="call-list"]') as HTMLElement;
      const start = document.querySelector('[data-testid="start-card"]')!.getBoundingClientRect();
      return {
        doc: document.documentElement.scrollHeight - window.innerHeight,
        listScroll: list.scrollHeight - list.clientHeight,
        startTop: start.top,
        startBottom: start.bottom,
        vh: window.innerHeight,
      };
    });
    console.log("8-call laptop metrics", JSON.stringify(m));
    await shot(page, "my-calls-list-8-laptop-1280x800", false);
  });

  test("phone high contrast with calls", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 0, contrast: "high" });
    await page.goto(APP);
    await waitForHydration(page);
    await seedCalls(page, true);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-row")).toHaveCount(3);
    await shot(page, "my-calls-list-phone-360x780-high");
  });
});
