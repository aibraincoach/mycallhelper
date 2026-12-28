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

test.describe("My calls phone (item 5)", () => {
  test("day sheets, hairline row splits, 14px 16px rows, 17px titles, 15px meta, dot statuses", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCalls(page, 3);
    const m = await page.evaluate(() => {
      const groups = Array.from(document.querySelectorAll('[data-testid="call-day-group"]'));
      const sheet = groups[0].querySelector("ul")!;
      const lis = Array.from(sheet.querySelectorAll("li"));
      const row = lis[0].querySelector('[data-testid="call-row"]')!;
      const title = row.querySelector('[class*="callRowTitle"]')!;
      const meta = row.querySelector('[class*="callRowMeta"]')!;
      const status = row.querySelector('[data-testid="call-row-label"]')!;
      const dot = status.querySelector('[class*="statusDot"]')!;
      const heading = groups[0].querySelector("h3")!;
      const s = getComputedStyle(sheet);
      const rs = getComputedStyle(row);
      const ss = getComputedStyle(status);
      const ds = getComputedStyle(dot);
      const hs = getComputedStyle(heading);
      const statusByVerdict = Object.fromEntries(
        Array.from(document.querySelectorAll('[data-testid="call-row-label"]')).map((el) => [
          el.getAttribute("data-verdict"),
          { color: getComputedStyle(el).color, border: getComputedStyle(el).borderTopWidth, text: (el.textContent ?? "").trim() },
        ]),
      );
      return {
        sheets: groups.map((g) => {
          const u = g.querySelector("ul")!;
          const cs = getComputedStyle(u);
          return { bg: cs.backgroundColor, border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, radius: cs.borderTopLeftRadius };
        }),
        split: lis.length > 1 ? `${getComputedStyle(lis[1]).borderTopWidth} ${getComputedStyle(lis[1]).borderTopStyle} ${getComputedStyle(lis[1]).borderTopColor}` : null,
        rowPad: rs.padding,
        title: { size: parseFloat(getComputedStyle(title).fontSize), weight: getComputedStyle(title).fontWeight },
        meta: { size: parseFloat(getComputedStyle(meta).fontSize), color: getComputedStyle(meta).color },
        status: { size: parseFloat(ss.fontSize), weight: ss.fontWeight, border: ss.borderTopWidth, radius: ss.borderTopLeftRadius },
        dot: { w: ds.width, h: ds.height, radius: ds.borderTopLeftRadius, bg: ds.backgroundColor },
        heading: { size: parseFloat(hs.fontSize), weight: hs.fontWeight, color: hs.color, marginBottom: hs.marginBottom },
        statusByVerdict,
        dateTile: !!row.querySelector('[class*="dateTile"]'),
      };
    });
    for (const sheet of m.sheets) {
      expect(sheet.bg).toBe("rgb(252, 252, 247)");
      expect(sheet.border).toBe("1px solid rgb(230, 231, 225)");
      expect(sheet.radius).toBe("16px");
    }
    expect(m.split).toBe("1px solid rgb(238, 239, 233)");
    expect(m.rowPad).toBe("14px 16px");
    expect(m.dateTile).toBe(true);
    expect(m.title.size).toBeCloseTo(17, 0);
    expect(m.title.weight).toBe("700");
    expect(m.meta.size).toBeCloseTo(15, 0);
    expect(m.meta.color).toBe("rgb(74, 75, 70)");
    // Item 10: status line is 15px or more.
    expect(m.status.size).toBeCloseTo(15, 0);
    expect(m.status.weight).toBe("700");
    expect(m.status.border).toBe("0px");
    expect(m.status.radius).toBe("0px");
    expect(parseFloat(m.dot.w), "dot is 0.55em of the label").toBeGreaterThan(m.status.size * 0.55 - 0.7);
    expect(parseFloat(m.dot.w), "dot is 0.55em of the label").toBeLessThan(m.status.size * 0.55 + 0.7);
    expect(parseFloat(m.dot.h), "dot is 0.55em of the label").toBeGreaterThan(m.status.size * 0.55 - 0.7);
    expect(parseFloat(m.dot.h), "dot is 0.55em of the label").toBeLessThan(m.status.size * 0.55 + 0.7);
    expect(m.dot.radius).toBe("50%");
    expect(m.heading.size).toBeCloseTo(15, 0);
    expect(m.heading.weight).toBe("700");
    expect(m.heading.color).toBe("rgb(74, 75, 70)");
    expect(m.heading.marginBottom).toBe("20px");
    expect(m.statusByVerdict.ok).toMatchObject({ color: "rgb(36, 64, 11)", border: "0px", text: "No warning signs" });
    expect(m.statusByVerdict.careful).toMatchObject({ color: "rgb(122, 75, 0)", border: "0px", text: "Be careful" });
    expect(m.statusByVerdict.stop).toMatchObject({ color: "rgb(158, 27, 20)", border: "0px", text: "Scam warning" });
  });
});

test.describe("My calls laptop (item 6)", () => {
  test("centred 720 column, title-row actions, no Find-a-call/on-call blocks, Help link", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCalls(page, 6);
    await expect(page.getByText("For example, doctor")).toHaveCount(0);
    await expect(page.getByText("On a call?")).toHaveCount(0);
    await expect(page.locator('label[for="call-search-input"]')).toHaveCount(0);
    const m = await page.evaluate(() => {
      const shell = document.querySelector('[data-testid="my-calls-screen"]')!;
      const title = shell.querySelector("h1")!;
      const tcs = getComputedStyle(title);
      const topRow = title.parentElement!.getBoundingClientRect();
      const searchBtn = document.querySelector('[data-testid="search-button"]')!;
      const face = searchBtn.getBoundingClientRect();
      const start = shell.querySelector("button[class*='startButton']")!;
      const scs = getComputedStyle(start);
      const probe = document.createElement("span");
      probe.style.backgroundColor = "var(--color-brand)";
      document.body.append(probe);
      const brand = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const person = document.querySelector('[data-testid="helper-line"]')!;
      const firstGroup = document.querySelector('[data-testid="call-day-group"]')!;
      const list = document.querySelector('[data-testid="call-list"]') as HTMLElement;
      return {
        column: { w: topRow.width, left: topRow.left },
        callRows: Array.from(list.querySelectorAll('[data-testid="call-row"]'), (row) => {
          const rect = row.getBoundingClientRect();
          return { w: rect.width, left: rect.left };
        }),
        title: { family: tcs.fontFamily.toLowerCase(), size: parseFloat(tcs.fontSize) },
        search: { w: face.width, h: face.height, radius: getComputedStyle(searchBtn).borderTopLeftRadius, inTop: title.parentElement!.contains(searchBtn) },
        person: { firstInList: list.firstElementChild === person, line1: person.querySelector('[class*="personLine1"]')?.textContent?.trim() },
        brand,
        start: {
          inTop: title.parentElement!.contains(start),
          bg: scs.backgroundColor,
          radius: scs.borderTopLeftRadius,
          text: start.textContent?.trim(),
        },
        topH: topRow.height,
        listGap: firstGroup.getBoundingClientRect().top - topRow.bottom,
        howCount: document.querySelectorAll('[data-testid="how-to-use"]').length,
        scrollArea: { overflowY: getComputedStyle(list).overflowY, mask: getComputedStyle(list).maskImage || getComputedStyle(list).webkitMaskImage },
        shellOverflow: getComputedStyle(shell).overflow,
        aside: document.querySelectorAll("aside").length,
        docScroll: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    expect(m.column.w).toBeCloseTo(720, 0);
    expect(m.column.left).toBeCloseTo((1280 - 720) / 2, 0);
    // The call rows sit inside the sheet's 1px border on each side.
    expect(m.callRows).toHaveLength(6);
    for (const row of m.callRows) {
      expect(row.w).toBeCloseTo(718, 0);
      expect(row.left).toBeCloseTo((1280 - 718) / 2, 0);
    }
    expect(m.title.family).toContain("literata");
    expect(m.title.size).toBeCloseTo(40, 0);
    expect(m.search.w).toBeCloseTo(44, 0);
    expect(m.search.radius).toBe("50%");
    expect(m.search.inTop).toBe(true);
    expect(m.person.firstInList, "the person row is the first item of the scrolling list").toBe(true);
    expect(m.person.line1).toBe("Sarah");
    expect(m.start.inTop).toBe(true);
    // Missing-C frame 7: Start listening is the olive brand pill (compared to the token).
    expect(m.start.bg).toBe(m.brand);
    expect(m.start.radius).toBe("999px");
    expect(m.start.text).toBe("Start listening");
    // The person row is the first item of the scrolling list. Title row bottom to
    // first group top at 1280px: 8 (24px laptop shell gap minus the list's 16px
    // top pull) + 16 list padding + 8 row margin + 72 row (22.5 + 4 + 21.6 words
    // + 24 padding) + 4 row margin + 16 list gap + 0 (first heading margin-top
    // 0) = 124. Nothing to do with the call count: the row is ~72px either way.
    expect(m.listGap).toBeCloseTo(124, 0);
    expect(m.howCount).toBe(0);
    expect(m.scrollArea.overflowY).toBe("auto");
    expect(m.scrollArea.mask).toContain("linear-gradient");
    expect(m.shellOverflow).toBe("hidden");
    expect(m.aside).toBe(0);
    expect(m.docScroll).toBeLessThanOrEqual(0);

    // Only the list scrolls; the title row stays fixed.
    const before = await page.evaluate(() => {
      const list = document.querySelector('[data-testid="call-list"]') as HTMLElement;
      const title = document.querySelector('[data-testid="my-calls-screen"] h1')!;
      return { scrollable: list.scrollHeight > list.clientHeight, top: title.getBoundingClientRect().top };
    });
    expect(before.scrollable).toBe(true);
    await page.evaluate(() => {
      (document.querySelector('[data-testid="call-list"]') as HTMLElement).scrollTop = 120;
    });
    const after = await page.evaluate(() => ({
      top: document.querySelector('[data-testid="my-calls-screen"] h1')!.getBoundingClientRect().top,
      scrollTop: (document.querySelector('[data-testid="call-list"]') as HTMLElement).scrollTop,
      docY: window.scrollY,
    }));
    expect(after.scrollTop).toBeGreaterThan(0);
    expect(after.top).toBeCloseTo(before.top, 0);
    expect(after.docY).toBe(0);
  });

  test("search opens in place from the round button; Cancel brings the title row back", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedCalls(page, 2);
    await expect(page.getByTestId("call-search")).toHaveCount(0);
    await page.getByTestId("search-button").click();
    await expect(page.getByTestId("search-open")).toBeVisible();
    await expect(page.getByTestId("call-search")).toBeVisible();
    await expect(page.getByTestId("call-search-input")).toBeFocused();
    await expect(page.getByTestId("my-calls-screen").getByRole("heading", { level: 1 })).toHaveCount(0);
    await page.getByTestId("call-search-input").fill("Patel");
    await expect(page.getByTestId("call-row")).toHaveCount(1);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("call-search")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
    await expect(page.getByTestId("call-row")).toHaveCount(2);
  });
});
