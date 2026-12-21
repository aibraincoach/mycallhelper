import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";

// Slice 16 Part B (#80): a browser that keeps audio suspended until the person
// presses something, as the owner's Chrome did on a direct /demo link. Whether
// headless Chromium suspends depends on timing (and Playwright's evaluate()
// grants user activation itself), so the rule is modelled here: resume() only
// works after a trusted click on the page, and stays pending before that, as
// in Chrome.
// No paid calls: transcription and check are refused.
test.use({ allowedConsoleErrors: [/502|Bad Gateway/] });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    let pressed = false;
    window.addEventListener("click", (e) => {
      if (e.isTrusted) pressed = true;
    }, true);
    const active = () => pressed;
    window.AudioContext = class extends Orig {
      constructor(options?: AudioContextOptions) {
        super(options);
        if (!active()) void super.suspend();
      }
      get state(): AudioContextState {
        return active() ? super.state : "suspended";
      }
      resume(): Promise<void> {
        return active() ? super.resume() : new Promise(() => {});
      }
    } as typeof AudioContext;
  });
});

// Issue 202: the sample plays through the real transcription path, so the secret is the
// fixture's fake one and the OpenAI call is held, never sent (issue 173). A 502 here made the
// session raise d, and a problem replaces the sample look on the pill (slice 47, issue 149).
async function blockPaid(page: Page) {
  await page.route("https://api.fireworks.ai/**", (r) => r.abort());
  await page.route("**/api/check", (r) => r.abort());
}

test("direct /demo: the start screen, and a real click starts the sample", async ({ page }) => {
  await blockPaid(page);
  await page.goto(`${APP}demo`);
  const button = page.getByRole("button", { name: "Start the practice call" });
  await expect(button).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "Try a practice call first." })).toBeVisible();
  await expect(page.getByText("It doesn't use your microphone")).toBeVisible();
  await button.click(); // a real mouse click: a user gesture
  await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true", { timeout: 15_000 });
  expect(page.url()).toContain("demoSample=1");
});

test("a pasted sample link (no press yet) shows the start screen, never the microphone", async ({ page }) => {
  await blockPaid(page);
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (md) md.getUserMedia = () => {
      sessionStorage.setItem("gum", "1");
      return Promise.reject(new Error("not in this test"));
    };
  });
  await page.goto(`${APP}listening?demoSample=1`);
  await expect(page.getByTestId("demo-start-button")).toBeVisible({ timeout: 10_000 });
  expect(await page.evaluate(() => sessionStorage.getItem("gum"))).toBeNull();
});

test("in-app 'Try a sample call' starts the sample with no start screen", async ({ page }) => {
  await blockPaid(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.getByTestId("try-sample-call").click({ timeout: 60_000 });
  await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true", { timeout: 15_000 });
  await expect(page.getByTestId("demo-start-screen")).toHaveCount(0);
});

const SHOTS = process.env.DEMO_START_SHOTS === "1";
// The artboard sizes (design/sample-start/ on PR #72's branch), at 100% and 200% text.
const BOARDS = [
  { name: "PadL", width: 1180, height: 740 },
  { name: "PadP", width: 820, height: 1100 },
  { name: "Lap", width: 1366, height: 630 },
  { name: "Phone", width: 360, height: 700 },
];
for (const b of BOARDS) {
  for (const contrast of ["normal", "high"] as const) {
    for (const step of [0, 4]) {
      test(`capture: start screen ${b.name} ${b.width}x${b.height}, ${contrast} contrast, ${step === 0 ? "100" : "200"}% text`, async ({ page }) => {
        test.skip(!SHOTS, "designer captures: DEMO_START_SHOTS=1");
        await page.setViewportSize({ width: b.width, height: b.height });
        await page.addInitScript(
          ([c, t]) => localStorage.setItem("mch.settings", JSON.stringify({ contrast: c, textStep: t })),
          [contrast, step] as const,
        );
        await page.goto(`${APP}demo`);
        await expect(page.getByTestId("demo-start-button")).toBeVisible({ timeout: 10_000 });
        await page.screenshot({
          path: `proof/demo-path/start-screen/${b.name}${step === 4 ? "XL" : ""}-${contrast}.png`,
        });
      });
    }
  }
}
