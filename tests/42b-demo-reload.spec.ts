import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP } from "./helpers";

// Slice 16 (#80): a browser that starts audio by itself. A3: a reload mid-sample stays a sample.
// Part B: the start screen never appears here. The flag lets
// the sample's audio start with no press, so the test can reach mid-sample.
// No paid calls: the transcription and check routes are refused.
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] }, allowedConsoleErrors: [/502|Bad Gateway/] });

type Rec = { id: string; demo?: boolean };

async function activeCall(page: Page): Promise<Rec | null> {
  return page.evaluate(async () => {
    const id = sessionStorage.getItem("mch.activeCall");
    if (!id) return null;
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<Rec | undefined> } }).__myCallHelperDb;
    return (await db.getCall(id)) ?? null;
  });
}

// Issue 202: the sample plays through the real transcription path, so the secret is the
// fixture's fake one and the OpenAI call is held, never sent (issue 173). A 502 here made the
// session raise d, and a problem replaces the sample look on the pill (slice 47, issue 149).
async function blockPaid(page: Page) {
  await page.route("https://api.fireworks.ai/**", (r) => r.abort());
  await page.route("**/api/check", (r) => r.abort());
}

test("a reload stays a sample: new sample record, never the microphone", async ({ page }) => {
  await blockPaid(page);
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (!md) return;
    const orig = md.getUserMedia.bind(md);
    md.getUserMedia = (c?: MediaStreamConstraints) => {
      sessionStorage.setItem("gum", String(Number(sessionStorage.getItem("gum") ?? "0") + 1));
      return orig(c);
    };
  });
  await page.goto(`${APP}listening?demoSample=1`);
  await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true", { timeout: 30_000 });
  const first = await activeCall(page);
  await page.reload();
  await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true", { timeout: 30_000 });
  expect(page.url()).toContain("demoSample=1");
  const second = await activeCall(page);
  expect(second?.demo).toBe(true);
  expect(second?.id).not.toBe(first?.id);
  expect(await page.evaluate(() => sessionStorage.getItem("gum"))).toBeNull();
});

test("audio starts by itself: /demo never shows the start screen and the sample opens", async ({ page }) => {
  await blockPaid(page);
  let startScreenSeen = false;
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="demo-start-screen"]')) sessionStorage.setItem("startSeen", "1");
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(`${APP}demo`);
  await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true", { timeout: 30_000 });
  startScreenSeen = (await page.evaluate(() => sessionStorage.getItem("startSeen"))) === "1";
  expect(startScreenSeen).toBe(false);
});
