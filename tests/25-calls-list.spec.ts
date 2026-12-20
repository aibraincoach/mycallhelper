import { expect, test } from "./fixtures";
import { APP, proofPath, seedSettings, waitForHydration } from "./helpers";

test("My calls list: groups, search, clear, empty search message", async ({ page }) => {
  await page.goto(APP);
  await waitForHydration(page);
  const now = Date.now();
  const today = new Date(now).toISOString();
  const yesterday = new Date(now - 86_400_000).toISOString();
  await page.evaluate(
    async ({ todayIso, yesterdayIso }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall({
        id: "list-today",
        startTime: todayIso,
        length: 360,
        title: 'Call from "Doctor office"',
        about: ["Mentioned Thursday appointment"],
        notes: [],
        fullText: "Doctor: Your appointment is Thursday.",
        verdict: "ok",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
      await db.putCall({
        id: "list-yesterday",
        startTime: yesterdayIso,
        length: 180,
        title: "Bank fraud line",
        notes: [],
        fullText: "They asked for a verification code.",
        verdict: "stop",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
    },
    { todayIso: today, yesterdayIso: yesterday },
  );
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-day-group").filter({ hasText: "Today" })).toBeVisible();
  await expect(page.getByTestId("call-day-group").filter({ hasText: "Yesterday" })).toBeVisible();
  await expect(page.getByTestId("call-row-label").filter({ hasText: "Scam warning" })).toBeVisible();
  await page.getByTestId("call-search-input").fill("Thursday");
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await page.getByTestId("call-search-clear").click();
  await expect(page.getByTestId("call-row")).toHaveCount(2);
  await page.getByTestId("call-search-input").fill("zzzznotfound");
  await expect(page.getByTestId("call-search-no-results")).toHaveText('No calls match "zzzznotfound".');
  await page.screenshot({ path: proofPath("calls-list-seeded-1180.png"), fullPage: true });
});

test("empty state when no calls stored", async ({ page }) => {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
  });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-list-empty")).toContainText("No calls yet");
  await expect(page.getByTestId("start-card")).toBeVisible();
});
// Large-print look (SPEC item 6; planner, PR 192): the search hint is a line above the box,
// not a placeholder, and at 200% on small phones the whole of it shows: it wraps, nothing
// is cut off or hidden behind an ellipsis.
for (const vp of [
  { width: 320, height: 568 },
  { width: 360, height: 700 },
])
  for (const contrast of ["normal", "high"] as const)
    test(`search hint shows whole at ${vp.width}x${vp.height} 200% ${contrast}`, async ({ page }) => {
      await seedSettings(page, { textStep: 4, contrast });
      await page.setViewportSize(vp);
      await page.goto(APP);
      await waitForHydration(page);
      // Issue 263: search is hidden when there are no saved calls, so seed one first.
      await page.evaluate(async () => {
        const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
        await db.putCall({
          id: "search-hint-call",
          startTime: new Date().toISOString(),
          length: 120,
          title: "Dr. Patel's office",
          about: ["Appointment confirmed."],
          notes: [],
          fullText: "",
          verdict: "ok",
          reasons: [],
          todoStates: {},
          falseAlarm: false,
          hungUp: true,
        });
      });
      await page.reload();
      await waitForHydration(page);
      const input = page.getByTestId("call-search-input");
      await expect(input).not.toHaveAttribute("placeholder");
      await expect(input).toHaveAttribute("aria-describedby", "call-search-hint");
      const hint = page.getByTestId("call-search-hint");
      await expect(hint).toHaveText("For example, doctor");
      await expect(hint).toBeVisible();
      const box = await hint.evaluate((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          textOverflow: cs.textOverflow,
          whiteSpace: cs.whiteSpace,
          left: r.left,
          right: r.right,
          viewport: document.documentElement.clientWidth,
          fontSize: parseFloat(cs.fontSize),
          bodySize: parseFloat(getComputedStyle(document.body).fontSize),
        };
      });
      expect(box.scrollWidth, "hint wider than its box").toBeLessThanOrEqual(box.clientWidth);
      expect(box.scrollHeight, "hint taller than its box").toBeLessThanOrEqual(box.clientHeight);
      expect(box.textOverflow).not.toBe("ellipsis");
      expect(box.whiteSpace).not.toBe("nowrap");
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(box.viewport);
      // Never shrunk: the hint is body size at 200%.
      expect(box.fontSize).toBeGreaterThanOrEqual(box.bodySize);
    });
