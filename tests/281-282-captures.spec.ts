import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say, type ReplyFor } from "./listening-script";

// Captures for issues 281 (transcript rows) and 282 items 2-3 (Listening phone and laptop).
// Only runs with CAPTURE_281=1 so a normal suite run never rewrites proof images.

const ON = process.env.CAPTURE_281 === "1";
const OUT = path.join(__dirname, "..", "proof", "281", "after");

const SIZES = [
  { key: "phone-360x780", width: 360, height: 780 },
  { key: "phone-390x844", width: 390, height: 844 },
  { key: "ipad-820x1180", width: 820, height: 1180 },
  { key: "laptop-1280x800", width: 1280, height: 800 },
  { key: "laptop-1440x900", width: 1440, height: 900 },
] as const;

const SAVED_CALL = {
  id: "capture-281",
  startTime: "2026-12-21T10:00:00.000Z",
  length: 90,
  title: 'Call from "the phone company"',
  about: ["A man said he was from the phone company.", "He asked for a code sent by text."],
  notes: [],
  fullText:
    "Hi, this is Kevin from the phone company. There is a problem with your account. Read me the code we just texted you.",
  segments: [
    { at: 5, text: "Hi, this is Kevin from the phone company." },
    { at: 10, text: "There is a problem with your account." },
    { at: 60, text: "Read me the code we just texted you." },
  ],
  verdict: "stop",
  reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

const calmReply: ReplyFor = (text) => ({
  level: "ok",
  notes: text.includes(SAMPLE_LINES[1])
    ? ["Says he is from the phone company.", "Says the account will be cut off."]
    : ["Says he is from the phone company."],
  reasons: [],
  highlight: null,
});

test.describe("issues 281 and 282 captures", () => {
  test.skip(!ON, "set CAPTURE_281=1 to capture");

  for (const size of SIZES)
    for (const step of [0, 4] as const) {
      const pct = step === 0 ? "100" : "200";
      test(`saved call Everything said ${size.key} ${pct}%`, async ({ page }) => {
        fs.mkdirSync(OUT, { recursive: true });
        await page.setViewportSize({ width: size.width, height: size.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        await page.evaluate(async (call) => {
          const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
          await db.putCall(call);
        }, SAVED_CALL);
        await page.goto(`${APP}call?id=${SAVED_CALL.id}`);
        await waitForHydration(page);
        await page.getByRole("tab", { name: "Everything said" }).click();
        await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
        await page.screenshot({ path: path.join(OUT, `saved-everything-${size.key}-${pct}.png`), fullPage: true });
      });

      test(`listening ${size.key} ${pct}%`, async ({ page }) => {
        fs.mkdirSync(OUT, { recursive: true });
        await page.setViewportSize({ width: size.width, height: size.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await routeChecks(page, calmReply);
        await openScripted(page, { helper: SARAH });
        await say(page, SAMPLE_LINES[0]);
        await say(page, "There is a problem with my bill.");
        await expect(page.getByTestId("note")).toHaveCount(2);
        await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
        await page.screenshot({ path: path.join(OUT, `listening-${size.key}-${pct}.png`), fullPage: true });
      });
    }
});
