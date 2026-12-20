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
  const rowTimeStyle = await page
    .getByTestId("call-row")
    .first()
    .locator("span")
    .filter({ hasText: /·/ })
    .last()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      return { family: cs.fontFamily.toLowerCase(), variant: cs.fontVariantNumeric };
    });
  expect(rowTimeStyle.family, "call row time is Atkinson").toContain("atkinson");
  expect(rowTimeStyle.family, "call row time is not mono").not.toContain("mono");
  expect(rowTimeStyle.variant, "call row time has tabular figures").toBe("tabular-nums");
  await page.getByTestId("call-search-input").fill("Thursday");
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await page.getByTestId("call-search-clear").click();
  await expect(page.getByTestId("call-row")).toHaveCount(2);
  await page.getByTestId("call-search-input").fill("zzzznotfound");
  await expect(page.getByTestId("call-search-no-results")).toHaveText('No calls match "zzzznotfound".');
  await page.screenshot({ path: proofPath("calls-list-seeded-1180.png"), fullPage: true });

  // The saved call's date/time facts chip uses the same Atkinson tabular figures.
  await page.goto(`${APP}call?id=list-today`);
  await waitForHydration(page);
  await expect(page.getByTestId("call-facts")).toBeVisible();
  const factsStyle = await page.getByTestId("call-facts").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { family: cs.fontFamily.toLowerCase(), variant: cs.fontVariantNumeric };
  });
  expect(factsStyle.family, "call facts time is Atkinson").toContain("atkinson");
  expect(factsStyle.family, "call facts time is not mono").not.toContain("mono");
  expect(factsStyle.variant, "call facts time has tabular figures").toBe("tabular-nums");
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
  const empty = page.getByTestId("call-list-empty");
  await expect(empty).toBeVisible();
  await expect(empty).not.toContainText("No calls yet");
  await expect(empty).toContainText("Put the call on speaker");
  await expect(empty).toContainText("Read the notes as you talk");
  await expect(empty).toContainText("Hang up on STOP");
  await expect(page.getByTestId("start-card")).toBeVisible();
  const above = await page.evaluate(() => {
    const steps = document.querySelector('[data-testid="call-list-empty"]')!.getBoundingClientRect();
    const start = document.querySelector('[data-testid="start-card"]')!.getBoundingClientRect();
    return steps.bottom <= start.top + 1;
  });
  expect(above, "three numbered steps sit above Start listening").toBe(true);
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
      // Designer 19:22Z: on phones the round header button opens the search box.
      if ((await page.getByTestId("call-search-input").count()) === 0) await page.getByTestId("search-button").click();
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

// Designer 19:22Z: "How to use this" scrolls at the end of the list and never covers a call row.
test("How to use this does not cover any call row (390x844 with three calls)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
    const base = { notes: [], reasons: [], todoStates: {}, falseAlarm: false, hungUp: true, about: [] };
    const now = Date.now();
    await db.putCall({ ...base, id: "cover-1", startTime: new Date(now - 3600_000).toISOString(), length: 120, title: "First call", verdict: "ok" });
    await db.putCall({ ...base, id: "cover-2", startTime: new Date(now - 7200_000).toISOString(), length: 120, title: "Second call", verdict: "careful" });
    await db.putCall({ ...base, id: "cover-3", startTime: new Date(now - 5 * 86_400_000).toISOString(), length: 120, title: "Third call", verdict: "stop" });
  });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(3);
  const overlaps = await page.evaluate(() => {
    const how = document.querySelector('[data-testid="how-to-use"]')!.getBoundingClientRect();
    return [...document.querySelectorAll('[data-testid="call-row"]')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => how.left < r.right && r.left < how.right && how.top < r.bottom && r.top < how.bottom).length;
  });
  expect(overlaps).toBe(0);
});
