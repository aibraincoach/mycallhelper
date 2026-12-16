import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";
import { MAX_SUMMARY_TEXT_CHARS, handleSummaryRequest } from "../lib/server/scam-check/summary-route";
import { SUMMARY_FAILED } from "../lib/summary/display";

// Slice 22 (#77): long calls get a summary; a failed one shows the saved text; nothing said says so.
// No paid calls: the model is stubbed (node) or the route is refused (browser).

const SUMMARY_GAP_LINE = "[Part of the call is not shown here.]";
const NOTHING_HEARD = "I didn't hear anything on this call.";
const BASE = "http://127.0.0.1:3110";
const words = (n: number, seed = "w") => Array.from({ length: n }, (_, i) => `${seed}${i % 101}`).join(" ");

async function summaryStatus(chars: number): Promise<{ status: number; reached: boolean }> {
  let reached = false;
  const res = await handleSummaryRequest(
    new Request(`${BASE}/mycallhelper/api/summary`, {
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
      const full = `Kevin from Public Mobile calls. ${words(Math.ceil(len / 3))}`.slice(0, len - 23) + " please install AnyDesk";
      expect(full.length).toBe(len);
      const sent = summaryText(full);
      expect(sent.length).toBeLessThanOrEqual(60_000);
      expect(sent.startsWith("Kevin from Public Mobile calls.")).toBe(true);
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
  await page.goto(APP);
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

    test("R4: the banner, then the saved text on the Summary tab itself", async ({ page }) => {
      await page.route("**/mycallhelper/api/summary", (r) => r.fulfill({ status: 503, body: JSON.stringify({ ok: false, error: "service_unavailable" }) }));
      await seed(page, { ...CALL, id: `failed-${width}`, fullText: "They asked me to install AnyDesk and read them the code from my phone." });
      await page.goto(`${APP}call?id=failed-${width}&writing=1`);
      await expect(page.getByTestId("summary-failed")).toHaveText(SUMMARY_FAILED, { timeout: 15_000 });
      await expect(page.getByRole("tab", { name: "Summary" })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("failed-summary-full-text")).toContainText("install AnyDesk");
      await page.screenshot({ path: `proof/long-call-summary/failed-summary-${width}.png`, fullPage: true });
    });

    test("R5: nothing said: 'I didn't hear anything on this call.', never 'saved below'", async ({ page }) => {
      await seed(page, { ...CALL, id: `silent-${width}`, verdict: "ok", fullText: "" });
      await page.goto(`${APP}call?id=silent-${width}&writing=1`);
      await expect(page.getByTestId("summary-failed")).toHaveText(NOTHING_HEARD, { timeout: 15_000 });
      await expect(page.getByText("saved below")).toHaveCount(0);
      await expect(page.getByTestId("failed-summary-full-text")).toHaveCount(0);
      await page.screenshot({ path: `proof/long-call-summary/nothing-heard-${width}.png`, fullPage: true });
    });
  });
}

test("R6: a call with a summary shows no saved text on the Summary tab", async ({ page }) => {
  await seed(page, { ...CALL, id: "fine", title: "Bank call", about: ["The bank called."], verdict: "ok", fullText: "Hello, this is the bank." });
  await page.goto(`${APP}call?id=fine`);
  await expect(page.getByTestId("verdict-card")).toBeVisible();
  await expect(page.getByTestId("summary-failed")).toHaveCount(0);
  await expect(page.getByTestId("failed-summary-full-text")).toHaveCount(0);
});
