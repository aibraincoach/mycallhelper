import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, pinPageToTodayNoon, seedSettings, waitForHydration } from "./helpers";

// Issue 282 items 5 and 6: My calls phone day sheets with dot statuses, and the laptop centred
// column with the title-row actions, in-place search, no Find-a-call/on-call blocks, and Help link.

const base = { notes: [], reasons: [], todoStates: {}, falseAlarm: false, about: [] as string[], fullText: "" };

async function seedCalls(page: Page, count = 3) {
  const noon = await pinPageToTodayNoon(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(
    async ({ count, noonMs }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
      await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
      const now = noonMs;
      const verdicts = ["ok", "careful", "stop"] as const;
      for (let i = 0; i < count; i += 1) {
        await db.putCall({
          id: `s282-${i}`,
          startTime: new Date(now - (i === 2 || i === 5 ? 86_400_000 : i * 3_600_000)).toISOString(),
          length: 120 + i * 60,
          title: i === 0 ? "Dr. Patel's office" : i === 1 ? "Phone company billing call" : `Bank fraud line ${i}`,
          verdict: verdicts[i % 3],
          about: ["A call."],
          notes: [],
          fullText: i % 3 === 0 ? "Hello, this is Dr. Patel's office calling about your appointment." : "",
          reasons: [],
          todoStates: {},
          falseAlarm: false,
          hungUp: false,
          ...(i % 3 === 0 ? { summaryFailed: false } : {}),
        });
      }
    },
    { count, noonMs: noon.getTime() },
  );
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(count);
}

test.describe("My calls phone (item 5, V5)", () => {
  test("day groups, hairline dividers, 20px title, 17px meta and V5 verdict dots", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCalls(page, 3);
    const m = await page.evaluate(() => {
      const groups = Array.from(document.querySelectorAll('[data-testid="call-day-group"]'));
      const sheet = groups[0].querySelector("ul")!;
      const row = sheet.querySelector('[data-testid="call-row"]')!;
      const title = row.querySelector('[class*="listTitle"]')!;
      const meta = row.querySelector('[class*="listMeta"]')!;
      const status = row.querySelector('[data-testid="call-row-label"]')!;
      const dot = status.querySelector('[class*="statusDot"]')!;
      const heading = groups[0].querySelector("h3")!;
      const border = (el: Element, edge: "top" | "bottom") => {
        const cs = getComputedStyle(el);
        return edge === "top"
          ? `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`
          : `${cs.borderBottomWidth} ${cs.borderBottomStyle} ${cs.borderBottomColor}`;
      };
      const statusByVerdict = Object.fromEntries(
        Array.from(document.querySelectorAll('[data-testid="call-row-label"]')).map(el => [
          el.getAttribute("data-verdict"),
          { color: getComputedStyle(el).color, dot: getComputedStyle(el.querySelector('[class*="statusDot"]')!).backgroundColor, text: el.textContent?.trim() },
        ]),
      );
      return {
        sheets: groups.map(g => ({ background: getComputedStyle(g.querySelector("ul")!).backgroundColor, border: border(g.querySelector("ul")!, "top"), radius: getComputedStyle(g.querySelector("ul")!).borderTopLeftRadius })),
        split: border(row.closest("li")!, "bottom"),
        rowPad: getComputedStyle(row).padding,
        title: { size: getComputedStyle(title).fontSize, weight: getComputedStyle(title).fontWeight },
        meta: { size: getComputedStyle(meta).fontSize, color: getComputedStyle(meta).color },
        status: { size: getComputedStyle(status).fontSize, weight: getComputedStyle(status).fontWeight },
        dot: { width: getComputedStyle(dot).width, height: getComputedStyle(dot).height, radius: getComputedStyle(dot).borderTopLeftRadius },
        heading: { size: getComputedStyle(heading).fontSize, weight: getComputedStyle(heading).fontWeight, color: getComputedStyle(heading).color },
        statusByVerdict,
        chevron: !!row.querySelector('[class*="chevron"]'),
      };
    });
    expect(m.sheets).toHaveLength(2);
    for (const sheet of m.sheets) {
      expect(sheet).toEqual({ background: "rgba(0, 0, 0, 0)", border: "1px solid rgb(226, 221, 211)", radius: "0px" });
    }
    expect(m.split).toBe("1px solid rgb(226, 221, 211)");
    expect(m.rowPad).toBe("16px 0px");
    expect(m.chevron).toBe(true);
    expect(m.title).toEqual({ size: "20px", weight: "700" });
    expect(m.meta).toEqual({ size: "17px", color: "rgb(90, 87, 80)" });
    expect(m.status).toEqual({ size: "17px", weight: "700" });
    expect(m.dot).toEqual({ width: "10px", height: "10px", radius: "50%" });
    expect(m.heading).toEqual({ size: "17px", weight: "700", color: "rgb(90, 87, 80)" });
    expect(m.statusByVerdict.ok).toEqual({ color: "rgb(28, 27, 24)", dot: "rgb(47, 122, 59)", text: "No warning signs" });
    expect(m.statusByVerdict.careful).toEqual({ color: "rgb(107, 74, 0)", dot: "rgb(154, 107, 0)", text: "Be careful" });
    expect(m.statusByVerdict.stop).toEqual({ color: "rgb(180, 35, 24)", dot: "rgb(180, 35, 24)", text: "STOP" });
  });
});

test.describe("My calls laptop (item 6, V5)", () => {
  test("centred 840px column, title-row actions, no Find-a-call/on-call blocks, Help link", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCalls(page, 6);
    await expect(page.getByTestId("helper-line")).toContainText("Your person · Sarah");
    await expect(page.getByText("For example, doctor")).toHaveCount(0);
    await expect(page.getByText("On a call?")).toHaveCount(0);
    await expect(page.locator('label[for="call-search-input"]')).toHaveCount(0);
    await expect(page.getByTestId("top-bar-help")).toBeVisible();
    const m = await page.evaluate(() => {
      const shell = document.querySelector('[data-testid="my-calls-screen"]')!;
      const title = shell.querySelector("h1")!;
      const topRow = title.parentElement!;
      const search = document.querySelector('[data-testid="search-button"]')!;
      const start = shell.querySelector('[data-v5-button="main"]')!;
      const person = document.querySelector('[data-testid="helper-line"]')!;
      const list = document.querySelector('[data-testid="call-list"]')!;
      const rect = topRow.getBoundingClientRect();
      return {
        column: { width: rect.width, left: rect.left },
        rows: [...list.querySelectorAll('[data-testid="call-row"]')].map(row => {
          const r = row.getBoundingClientRect();
          return { width: r.width, left: r.left };
        }),
        title: { family: getComputedStyle(title).fontFamily.toLowerCase(), size: getComputedStyle(title).fontSize },
        search: { inTop: topRow.contains(search), text: search.textContent, decoration: getComputedStyle(search).textDecorationLine },
        personFirst: list.firstElementChild === person,
        start: { inTop: topRow.contains(start), text: start.textContent, background: getComputedStyle(start).backgroundColor, radius: getComputedStyle(start).borderRadius },
        howCount: document.querySelectorAll('[data-testid="how-to-use"]').length,
        aside: document.querySelectorAll("aside").length,
      };
    });
    expect(m.column).toEqual({ width: 840, left: 220 });
    expect(m.rows).toHaveLength(6);
    for (const row of m.rows) expect(row).toEqual({ width: 840, left: 220 });
    expect(m.title.family).toContain("atkinson hyperlegible next");
    expect(m.title.size).toBe("44px");
    expect(m.search).toEqual({ inTop: true, text: "Search", decoration: "underline" });
    expect(m.personFirst).toBe(true);
    expect(m.start).toEqual({ inTop: true, text: "Start listening", background: "rgb(31, 92, 70)", radius: "12px" });
    expect(m.howCount).toBe(0);
    expect(m.aside).toBe(0);
    // V5 scrolls the page rather than a clipped inner list; the pinned app bar stays visible.
    await page.getByTestId("delete-all-calls").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("delete-all-calls")).toBeInViewport();
    await expect(page.getByTestId("top-bar-help")).toBeInViewport();
  });

  test("Search appears at six calls, opens in place, and Close restores the list", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedCalls(page, 2);
    await expect(page.getByTestId("search-button")).toHaveCount(0);
    await seedCalls(page, 6);
    await expect(page.getByTestId("call-search")).toHaveCount(0);
    await page.getByTestId("search-button").click();
    await expect(page.getByTestId("search-open")).toBeVisible();
    await expect(page.getByTestId("call-search")).toBeVisible();
    await expect(page.getByTestId("call-search-input")).toBeFocused();
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
    await page.getByTestId("call-search-input").fill("Patel");
    await expect(page.getByTestId("call-row")).toHaveCount(2);
    await expect(page.getByTestId("call-row").filter({ hasText: "Dr. Patel's office" })).toHaveCount(1);
    await expect(page.getByTestId("call-row").filter({ hasText: "Bank fraud line 3" })).toHaveCount(1);
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByTestId("search-button")).toBeFocused();
    await expect(page.getByTestId("call-search")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
    await expect(page.getByTestId("call-row")).toHaveCount(6);
  });
});
