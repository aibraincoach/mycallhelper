import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import fs from "node:fs";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { SHOW_EVERYTHING_SAID, SUMMARY_FAILED } from "../lib/summary/display";
import { MAX_SUMMARY_TEXT_CHARS, handleSummaryRequest } from "../lib/server/scam-check/summary-route";

// Slice 22 (#77): long calls get a summary; a failed one opens the saved words on their tab; nothing said says so.
// No paid calls: the model is stubbed (node) or the route is refused (browser).

const SUMMARY_GAP_LINE = "[Part of the call is not shown here.]";
const BASE = "http://127.0.0.1:3110";
const words = (n: number, seed = "w") => Array.from({ length: n }, (_, i) => `${seed}${i % 101}`).join(" ");

async function summaryStatus(chars: number): Promise<{ status: number; reached: boolean }> {
  let reached = false;
  const res = await handleSummaryRequest(
    new Request(`${BASE}/api/summary`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, host: "127.0.0.1:3110" },
      body: JSON.stringify({ text: "a".repeat(chars) }),
    }),
    {
      summarize: async () => {
        reached = true;
        return { ok: false, latencyMs: 0 } as never;
      },
      log: () => {},
    },
  );
  return { status: res.status, reached };
}

test.describe("R1 the route takes 60,000 characters", () => {
  test("60,000 characters reach the model; 60,001 are refused", async () => {
    expect(MAX_SUMMARY_TEXT_CHARS).toBe(60_000);
    expect((await summaryStatus(20_001)).reached).toBe(true);
    expect((await summaryStatus(60_000)).reached).toBe(true);
    const over = await summaryStatus(60_001);
    expect(over.status).toBe(413);
    expect(over.reached).toBe(false);
  });
});

test.describe("R2 a longer call sends its start and its end", () => {
  test("at the limit: sent as is; over it: start, marker, end, within the limit, cut at words", async () => {
    const { summaryText, SUMMARY_MAX_CHARS } = await import("../lib/summary/summary-text");
    expect(SUMMARY_MAX_CHARS).toBe(MAX_SUMMARY_TEXT_CHARS);
    const fits = words(20_000).slice(0, 60_000);
    expect(summaryText(fits)).toBe(fits);
    for (const len of [60_001, 61_000, 250_000]) {
      const full = `Kevin from the phone company calls. ${words(Math.ceil(len / 3))}`.slice(0, len - 23) + " please install AnyDesk";
      expect(full.length).toBe(len);
      const sent = summaryText(full);
      expect(sent.length).toBeLessThanOrEqual(60_000);
      expect(sent.startsWith("Kevin from the phone company calls.")).toBe(true);
      expect(sent.endsWith("please install AnyDesk")).toBe(true);
      const [head, tail] = sent.split(`\n${SUMMARY_GAP_LINE}\n`);
      expect(tail, "the marker line is there once").toBeDefined();
      expect(head.length).toBeLessThanOrEqual(8_000);
      // Cut at word boundaries: both pieces are whole words of the original.
      expect(full.startsWith(head)).toBe(true);
      expect(full.endsWith(tail)).toBe(true);
      expect(/\s/.test(full[head.length]), "head ends before a space").toBe(true);
      expect(/\s/.test(full[full.length - tail.length - 1]), "tail starts after a space").toBe(true);
    }
  });
});

async function seed(page: Page, call: Record<string, unknown>) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (c) => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall(c);
  }, call);
}

const CALL = {
  startTime: new Date().toISOString(),
  length: 90,
  title: "",
  about: [],
  notes: [],
  verdict: "stop",
  reasons: [],
  todoStates: {},
  falseAlarm: false,
  hungUp: false,
};

for (const width of [1280, 360]) {
  test.describe(`failed summary at ${width}`, () => {
    test.use({ viewport: { width, height: 900 }, allowedConsoleErrors: [/502|Bad Gateway|503|Service Unavailable/] });

    test("R5: nothing said: the silent card, never 'saved below'", async ({ page }) => {
      await seed(page, { ...CALL, id: `silent-${width}`, verdict: "ok", fullText: "" });
      await page.goto(`${APP}call?id=silent-${width}&writing=1`);
      const card = page.getByTestId("verdict-card");
      await expect(card.getByText("I didn't hear anything")).toBeVisible({ timeout: 15_000 });
      expect(await card.getAttribute("data-verdict")).toBe("none");
      await expect(page.getByTestId("summary-failed")).toHaveCount(0);
      await expect(page.getByText("saved below")).toHaveCount(0);
      await expect(page.getByTestId("failed-summary-full-text")).toHaveCount(0);
      await expect(page.getByRole("tab")).toHaveCount(0);
      await page.screenshot({ path: `proof/long-call-summary/nothing-heard-${width}.png`, fullPage: true });
    });
  });
}

// R4 (design/failed-summary): the card says the words are saved and a button opens
// them on their own tab; the Summary tab never shows the call's words. The designer's
// sizes and steps, and their 1,888-character call (proof/failed-summary/call.txt).
const DESIGNER_CALL = fs.readFileSync("proof/failed-summary/call.txt", "utf8").trim();
const R4_CELLS = [
  { w: 1280, h: 900, step: 0, contrast: "normal" },
  { w: 1280, h: 900, step: 4, contrast: "normal" },
  { w: 360, h: 700, step: 0, contrast: "normal" },
  { w: 360, h: 700, step: 4, contrast: "normal" },
  { w: 360, h: 700, step: 4, contrast: "high" },
] as const;

test.describe("R4 failed summary card", () => {
  test.use({ allowedConsoleErrors: [/502|Bad Gateway|503|Service Unavailable/] });
  for (const c of R4_CELLS) {
    const name = `${c.w}-${c.step ? 200 : 100}${c.contrast === "high" ? "-hc" : ""}`;
    test(`R4 at ${name}: the card and button; no words on the Summary tab; the button opens them`, async ({ page }) => {
      await page.setViewportSize({ width: c.w, height: c.h });
      await seedSettings(page, { textStep: c.step, contrast: c.contrast });
      await page.route("**/api/summary", (r) => r.fulfill({ status: 503, body: JSON.stringify({ ok: false, error: "service_unavailable" }) }));
      await seed(page, { ...CALL, id: `failed-${name}`, length: 540, fullText: DESIGNER_CALL });
      await page.goto(`${APP}call?id=failed-${name}&writing=1`);
      await expect(page.getByTestId("summary-failed")).toHaveText(SUMMARY_FAILED, { timeout: 15_000 });
      if(c.w<1024) await expect(page.getByRole("button", { name: "Summary" })).toHaveAttribute("aria-pressed", "true");
      else await expect(page.getByTestId("saved-full-text")).toContainText(DESIGNER_CALL.slice(0,40));
      const show = page.getByTestId("show-everything-said");
      await expect(show).toHaveText(SHOW_EVERYTHING_SAID);
      // None of the call's words on the Summary tab, and "saved below" nowhere.
      if(c.w<1024) await expect(page.getByText(DESIGNER_CALL.slice(0, 40))).toHaveCount(0);
      await expect(page.getByText("saved below")).toHaveCount(0);
      const m = await page.evaluate(() => {
        // Issue 282: Delete lives in the More menu; the More button stays near the top.
        const d = document.querySelector('[data-testid="call-more"]')!;
        const b = document.querySelector('[data-testid="show-everything-said"]')!.getBoundingClientRect();
        return {
          page: document.documentElement.scrollHeight,
          deleteTop: Math.round(d.getBoundingClientRect().top + scrollY),
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          button: { w: b.width, h: b.height },
        };
      });
      expect(m.sideways, "no sideways scroll").toBeLessThanOrEqual(0);
      expect(m.button.h).toBeGreaterThanOrEqual(24);
      await show.evaluate(el=>el.scrollIntoView({block:"center"}));
      await expect.poll(()=>show.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
      const hit=await show.evaluate(el=>{
        const r=el.getBoundingClientRect(), x=(r.left+r.right)/2,y=(r.top+r.bottom)/2;
        return {height:r.height, pseudo:parseFloat(getComputedStyle(el,"::after").height)||0,top:el.contains(document.elementFromPoint(x,y-23.5)),bottom:el.contains(document.elementFromPoint(x,y+23.5))};
      });
      expect(Math.max(hit.height,hit.pseudo)).toBeGreaterThanOrEqual(48);
      expect(hit.top&&hit.bottom).toBe(true);
      expect(m.deleteTop, "More menu remains near the top").toBeLessThan(300);
      fs.writeFileSync(`proof/failed-summary/after-${name}.json`, JSON.stringify(m));
      await page.screenshot({ path: `proof/failed-summary/after-${name}.png`, fullPage: true });

      await page.waitForTimeout(650);
      await show.click();
      if(c.w<1024) await expect(page.getByRole("button", { name: "Everything said" })).toHaveAttribute("aria-pressed", "true");
      else await expect(page.getByRole("heading",{name:"Everything said"})).toBeFocused();
      await expect(page.getByTestId("saved-full-text")).toContainText(DESIGNER_CALL.slice(0, 40));
      if(c.w<1024) {
        await expect(show).toHaveCount(0);
        expect(await page.evaluate(() => scrollY)).toBe(0);
        await page.getByRole("button",{name:"Summary"}).click();
      }
      await expect(page.getByTestId("summary-failed")).toHaveText(SUMMARY_FAILED);
      await expect(page.getByText("saved below")).toHaveCount(0);
      if (!c.step) await page.screenshot({ path: `proof/failed-summary/after-${name}-tab.png` });
    });
  }
});

test.describe("PR #115 review: keyboard", () => {
  test.use({ allowedConsoleErrors: [/502|Bad Gateway|503|Service Unavailable/] });
  test("the button has the app's focus ring, and after the press focus is on the tab it opened", async ({ page }) => {
    await page.setViewportSize({width:390,height:844});
    await page.route("**/api/summary", (r) => r.fulfill({ status: 503, body: JSON.stringify({ ok: false, error: "service_unavailable" }) }));
    await seed(page, { ...CALL, id: "failed-focus", length: 540, fullText: DESIGNER_CALL });
    await page.goto(`${APP}call?id=failed-focus&writing=1`);
    const show = page.getByTestId("show-everything-said");
    await expect(show).toBeVisible({ timeout: 15_000 });
    // Reach the button from the keyboard so :focus-visible applies.
    for (let i = 0; i < 40 && !(await show.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
    await expect(show).toBeFocused();
    await expect(show).toHaveCSS("box-shadow",/rgb\(31, 92, 70\)/);
    await page.waitForTimeout(650);
    await page.keyboard.press("Enter");
    const tab = page.getByRole("button", { name: "Everything said" });
    await expect(tab).toHaveAttribute("aria-pressed", "true"); await expect(tab).toBeFocused();
  });
});

test("R6: a call with a summary shows no saved text on the Summary tab", async ({ page }) => {
  await seed(page, { ...CALL, id: "fine", title: "Bank call", about: ["The bank called."], verdict: "ok", fullText: "Hello, this is the bank.", summaryFailed: false });
  await page.goto(`${APP}call?id=fine`);
  await expect(page.getByTestId("verdict-card")).toBeVisible();
  await expect(page.getByTestId("summary-failed")).toHaveCount(0);
  await expect(page.getByTestId("failed-summary-full-text")).toHaveCount(0);
});

test("PR #109 review: text with no spaces still sends its start and end, cut at the position", async () => {
  const { summaryText, SUMMARY_MAX_CHARS } = await import("../lib/summary/summary-text");
  const full = "x".repeat(70_000);
  const sent = summaryText(full);
  expect(sent.length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS);
  const [head, tail] = sent.split(`\n${SUMMARY_GAP_LINE}\n`);
  expect(head.length).toBe(8_000);
  expect(tail.length).toBeGreaterThan(50_000);
});
