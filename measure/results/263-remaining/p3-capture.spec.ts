import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../../tests/helpers";

// Captures for the problem/error, 404, demo start and sample end screens.
const OUT = process.env.CAPTURE_DIR ?? path.join(__dirname, "after");

async function shot(page: import("@playwright/test").Page, name: string) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), animations: "disabled" });
}

const SIZES = [
  { tag: "phone-360x780", width: 360, height: 780 },
  { tag: "phone-390x844", width: 390, height: 844 },
  { tag: "ipad-820x1180", width: 820, height: 1180 },
  { tag: "laptop-1280x800", width: 1280, height: 800 },
] as const;

test.describe("problem, 404, demo start", () => {
  test.use({ returningVisitor: true, allowedConsoleErrors: [/404/] });

  for (const size of SIZES) {
    test(`problem a ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`${APP}problem?kind=a`);
      await waitForHydration(page);
      await shot(page, `problem-a-${size.tag}`);
    });
  }

  for (const step of [0, 4] as const) {
    test(`problem a phone 390x844 ${step === 0 ? "100" : "200"}%`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await page.goto(`${APP}problem?kind=a`);
      await waitForHydration(page);
      await shot(page, `problem-a-phone-390x844-${step === 0 ? "100" : "200"}`);
    });
  }

  for (const size of [SIZES[1], SIZES[3]]) {
    test(`404 ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`${APP}no-such-page`);
      await waitForHydration(page);
      await shot(page, `not-found-${size.tag}`);
    });
  }

  test("404 phone 390x844 200%", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(`${APP}no-such-page`);
    await waitForHydration(page);
    await shot(page, "not-found-phone-390x844-200");
  });

  for (const size of [SIZES[1], SIZES[3]]) {
    test(`demo start ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.addInitScript(() => {
        const Orig = window.AudioContext;
        window.AudioContext = class extends Orig {
          get state(): AudioContextState {
            return "suspended";
          }
          resume(): Promise<void> {
            return new Promise(() => {});
          }
        } as typeof AudioContext;
      });
      await page.goto(`${APP}demo`);
      await page.getByTestId("demo-start-button").waitFor({ timeout: 10_000 });
      await shot(page, `demo-start-${size.tag}`);
    });
  }
});

test.describe("sample call end", () => {
  test.use({ returningVisitor: true });
  const DEMO = {
    id: "demo-end-shot",
    demo: true,
    startTime: "2026-12-20T10:00:00.000Z",
    length: 40,
    title: "Sample call",
    about: ["Kevin called about the account."],
    notes: ["Said he was Kevin."],
    fullText: "Hi, this is Kevin from the phone company.",
    verdict: "stop",
    reasons: [{ quote: "read me the code", why: "That code unlocks your account." }],
    todoStates: {},
    falseAlarm: false,
    hungUp: true,
  };

  async function openSampleEnd(page: import("@playwright/test").Page) {
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async (c) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall(c);
    }, DEMO);
    await page.goto(`${APP}call?id=${DEMO.id}`);
    await expect(page.getByTestId("sample-end-bar")).toBeVisible();
  }

  for (const size of [SIZES[0], SIZES[1], SIZES[2], SIZES[3]]) {
    test(`sample end ${size.tag}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await openSampleEnd(page);
      await shot(page, `sample-end-${size.tag}`);
    });
  }

  for (const step of [0, 4] as const) {
    test(`sample end phone 390x844 ${step === 0 ? "100" : "200"}%`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await openSampleEnd(page);
      await shot(page, `sample-end-phone-390x844-${step === 0 ? "100" : "200"}`);
    });
  }
});
