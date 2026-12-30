import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Item 10 (planner): no visible text under 15px on any screen. Sweeps /, /my-calls, a saved
// call, Listening (calm, Be careful, STOP, after hang-up), Help and a problem screen at 390.
// EXEMPT: text inside the #320-restored front-page overview (`.front` in app/welcome/
// front.module.css) — verbatim restore of the owner's original page, owner order, no changes
// without a later written order (same exemption as tests/96-spacing-guard for #320/#321).
const MIN_PX = 15;

async function sweep(page: Page): Promise<string[]> {
  return page.evaluate((minPx: number) => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      const text = (n.textContent ?? "").trim();
      if (!text) continue;
      const el = n.parentElement;
      if (!el) continue;
      // #320-restored front page: its CSS-module classes are hashed with the "front_" prefix.
      if (el.closest('[class*="front_"]')) continue; // exempt (owner order, see #320/#321)
      // Only screen-reader-only text is skipped; aria-hidden elements are still SEEN (DEC tile,
      // top pill word, after-call ring number, step numbers), so they are swept too.
      if (el.closest(".visually-hidden")) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const size = parseFloat(cs.fontSize);
      if (size < minPx) out.push(`${size}px "${text.slice(0, 40)}" <${el.tagName.toLowerCase()} class="${(el.className || "").toString().slice(0, 40)}">`);
    }
    return [...new Set(out)];
  }, MIN_PX);
}

async function check(page: Page, name: string) {
  await page.waitForTimeout(300);
  const hits = await sweep(page);
  expect(hits, `${name}: visible text under ${MIN_PX}px`).toEqual([]);
}

async function seedCall(page: Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall({
      id: "item10-call",
      startTime: "2026-12-21T10:00:00.000Z",
      length: 120,
      title: "Tabs call",
      about: ["A call about a bill."],
      notes: ["Says he is from the phone company."],
      fullText: "Hi, this is Kevin from the phone company.",
      segments: [{ at: 5, text: "Hi, this is Kevin from the phone company." }],
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
  });
}

test.describe("item 10: no visible text under 15px at 390x844", () => {
  test("front page (restored #320 overview exempt) and My calls with calls (DEC tile)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(APP);
    await waitForHydration(page);
    await check(page, "front");
    await seedCall(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("call-list")).toBeVisible();
    await check(page, "my-calls");
  });

  test("a saved call", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page);
    await page.goto(`${APP}call?id=item10-call`);
    await waitForHydration(page);
    await expect(page.getByTestId("call-summary")).toBeVisible();
    await check(page, "saved call summary");
    if (await page.getByRole("button", { name: "Everything said", exact: true }).isVisible()) await page.getByRole("button", { name: "Everything said", exact: true }).click(); else await page.getByTestId("show-everything-said").first().click();
    await expect(page.getByTestId("saved-full-text")).toBeVisible();
    await check(page, "saved call everything said");
  });

  test("Listening: calm, Be careful, STOP and after hang-up", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await page.getByTestId("tip-card").waitFor();
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await check(page, "listening calm");
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await check(page, "listening careful");
    for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
    await check(page, "listening stop");
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
    await check(page, "listening after hang-up");
  });

  test("Help and a problem screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(`${APP}help`);
    await waitForHydration(page);
    await check(page, "help");
    await page.goto(`${APP}problem?kind=a`);
    await expect(page.getByTestId("problem-a")).toBeVisible({ timeout: 10_000 });
    await check(page, "problem-a");
  });
});

// Proof captures for the planner: 390x844 and 1440x900 of My calls with the DEC tile, the
// saved call Everything said (row times), Help (rail heading) and the call screen top bar.
for (const vp of [
  { name: "phone", width: 390, height: 844 },
  { name: "laptop", width: 1440, height: 900 },
]) {
  test(`item 10 proof ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("call-list")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: proofPath(`item10/${vp.name}-my-calls.png`) });
    await page.goto(`${APP}call?id=item10-call`);
    await waitForHydration(page);
    if (await page.getByRole("button", { name: "Everything said", exact: true }).isVisible()) await page.getByRole("button", { name: "Everything said", exact: true }).click(); else await page.getByTestId("show-everything-said").first().click();
    await expect(page.getByTestId("saved-full-text")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: proofPath(`item10/${vp.name}-saved-call-everything.png`) });
    await page.goto(`${APP}help`);
    await waitForHydration(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: proofPath(`item10/${vp.name}-help.png`) });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await page.getByTestId("tip-card").waitFor();
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.waitForTimeout(300);
    await page.screenshot({ path: proofPath(`item10/${vp.name}-call-topbar.png`) });
  });
}
