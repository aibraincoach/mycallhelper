import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../../tests/helpers";

// Issue 263: the saved call screen at phone, iPad and laptop, plus phone 200%, high contrast,
// the full transcript and the calm verdict.
// Run: MCH_TEST_PORT=3125 npx playwright test -c measure/results/263-saved/capture.config.ts
const OUT = process.env.CAPTURE_DIR ?? path.join(__dirname, "after");
const NOW = new Date("2026-12-17T11:32:00-05:00");

const SIZES = [
  { tag: "phone-360x780", width: 360, height: 780 },
  { tag: "ipad-820x1180", width: 820, height: 1180 },
  { tag: "laptop-1280x800", width: 1280, height: 800 },
] as const;

const STOP_CALL = {
  id: "saved-stop",
  startTime: new Date(NOW.getTime() - 60 * 60 * 1000).toISOString(),
  length: 360,
  title: 'Call from "the phone company"',
  about: ["Kevin said he was from the phone company.", "He asked for a code sent by text."],
  notes: [],
  fullText:
    'Kevin: Hi, this is Kevin from the phone company. Your account will be cut off today.\nYou: What do you need?\nKevin: Read me the code we just texted you.',
  verdict: "stop" as const,
  reasons: [
    { quote: "Read me the code we just texted you", why: "That code unlocks your account." },
    { quote: "Your account will be cut off today", why: "Real companies don't rush you like this." },
  ],
  todoStates: {
    "Call the phone company using the number on my bill.": false,
  },
  falseAlarm: false,
  hungUp: true,
};

const OK_CALL = {
  ...STOP_CALL,
  id: "saved-ok",
  title: "Dr. Patel's office",
  about: ["Appointment confirmed for Friday at 10 am."],
  verdict: "ok" as const,
  reasons: [],
  todoStates: { "Write the new time on my calendar.": false },
  hungUp: false,
};

async function shot(page: import("@playwright/test").Page, name: string, fullPage = true) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, animations: "disabled" });
}

async function seed(page: import("@playwright/test").Page) {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(
    async ({ stop, ok }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
      await db.putCall(stop);
      await db.putCall(ok);
    },
    { stop: STOP_CALL, ok: OK_CALL },
  );
}

test.use({ timezoneId: "America/Toronto" });

test.describe("263 saved call", () => {
  for (const size of SIZES) {
    test(`saved stop ${size.tag}`, async ({ page }) => {
      await page.clock.install({ time: NOW });
      await page.setViewportSize({ width: size.width, height: size.height });
      await seed(page);
      await page.goto(`${APP}call?id=${STOP_CALL.id}`);
      await waitForHydration(page);
      await expect(page.getByTestId("verdict-card")).toBeVisible();
      await shot(page, `saved-stop-${size.tag}`);
    });
  }

  test("saved stop phone 200%", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await seed(page);
    await page.goto(`${APP}call?id=${STOP_CALL.id}`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card")).toBeVisible();
    await shot(page, "saved-stop-phone-360x780-200");
  });

  test("saved stop phone high contrast", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 0, contrast: "high" });
    await seed(page);
    await page.goto(`${APP}call?id=${STOP_CALL.id}`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card")).toBeVisible();
    await shot(page, "saved-stop-phone-360x780-high");
  });

  test("saved full transcript phone", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await page.setViewportSize({ width: 360, height: 780 });
    await seed(page);
    await page.goto(`${APP}call?id=${STOP_CALL.id}`);
    await waitForHydration(page);
    await page.getByRole("tab", { name: "Everything said" }).click();
    await expect(page.getByTestId("saved-full-text")).toBeVisible();
    await shot(page, "saved-transcript-phone-360x780");
  });

  test("saved calm laptop", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page);
    await page.goto(`${APP}call?id=${OK_CALL.id}`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card")).toBeVisible();
    await shot(page, "saved-calm-laptop-1280x800");
  });
});
