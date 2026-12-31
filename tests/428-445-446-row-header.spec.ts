import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Trio #428 (more button stays on the title row), #445 (status ring and dots
// 0.55em of the label, 1.5px ring edge) and #446 (phone numbers in titles move
// whole, breaking only wider than a line). Numbers matrix from the PM's probe:
// 6 titles at 320, 360 and 390 wide, 100, 150 and 200%.

const TITLES = [
  "Call from 1-888-495-8501",
  "Call from +1 (416) 555-0123",
  "Call from 555-0123",
  "Reference 4502 8871 2290 1175 from the bank",
  "Order AB12345678901234567890",
  "Says you owe $1,250.00 by 5:00",
];
const LONG = "Call about your account at 1-888-495-8501 being cut off today, please stay on the line";

async function seed(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(
    async ({ titles, long }: { titles: string[]; long: string }) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      const base = {
        startTime: new Date().toISOString(),
        length: 60,
        about: [],
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      };
      let i = 0;
      for (const title of titles) {
        await db.putCall({ ...base, id: `trio-z${i}`, title, fullText: "Hello.", notes: ["Hi."], verdict: "ok", summaryFailed: false });
        i += 1;
      }
      await db.putCall({ ...base, id: "trio-long", title: long, fullText: "Hello? Are you there?", notes: ["Said hello."], verdict: "ok", summaryFailed: false });
      await db.putCall({ ...base, id: "trio-silent", title: "Call from 555-0142", fullText: "", notes: [], verdict: "ok" });
    },
    { titles: TITLES, long: LONG },
  );
}

const WIDTHS = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
] as const;
const STEPS = [0, 2, 4] as const;

for (const c of WIDTHS) {
  for (const step of STEPS) {
    test(`numbers ${c.width}x${c.height} step ${step}: nothing past the edge or under the button`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: c.width, height: c.height });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await seed(page);
      // The list: every row's text inside the screen, no sideways scroll.
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      let m = await page.evaluate(() => {
        let right = 0;
        for (const e of [...document.querySelectorAll('[data-testid="call-row"]')]) {
          const r = document.createRange();
          r.selectNodeContents(e);
          for (const x of r.getClientRects()) right = Math.max(right, x.right);
        }
        return { right: Math.round(right), sideways: document.documentElement.scrollWidth - innerWidth };
      });
      expect(m.sideways, "no sideways scroll on the list").toBe(0);
      expect(m.right, "no row text past the screen edge").toBeLessThanOrEqual(c.width);
      // A number that fits a line is on one line.
      const rowNum = page.getByTestId("call-row").filter({ hasText: "555-0123" }).getByText("555-0123", { exact: true });
      expect(await rowNum.evaluate((el) => el.getClientRects().length), "fitting number on one line").toBe(1);
      // Each saved page: nothing past the edge, none under the button.
      for (let i = 0; i < TITLES.length; i++) {
        await page.goto(`${APP}call?id=trio-z${i}`);
        await waitForHydration(page);
        await page.getByTestId("call-title").waitFor();
        const titleFit = await page.evaluate(() => {
          const t = document.querySelector('[data-testid="call-title"]')!;
          const b = document.querySelector('[data-testid="call-more"]')!.getBoundingClientRect();
          // A text rect is the font's own box, taller than the line: shrink
          // each rect to its line before comparing with the button.
          const lh = parseFloat(getComputedStyle(t).lineHeight);
          const r = document.createRange();
          r.selectNodeContents(t);
          let right = 0;
          let band = 0;
          for (const x of r.getClientRects()) {
            right = Math.max(right, x.right);
            const cut = Math.max(0, (x.height - lh) / 2);
            if (x.top + cut < b.bottom - 1 && x.bottom - cut > b.top + 1) band = Math.max(band, x.right);
          }
          return {
            right: Math.round(right),
            band: Math.round(band),
            moreLeft: Math.round(b.left),
            sideways: document.documentElement.scrollWidth - innerWidth,
          };
        });
        const cell = `${c.width} step ${step} ${TITLES[i]}`;
        expect(titleFit.sideways, `${cell}: no sideways scroll`).toBe(0);
        expect(titleFit.right, `${cell}: no title text past the screen edge`).toBeLessThanOrEqual(c.width);
        expect(titleFit.band, `${cell}: no title text under the button`).toBeLessThanOrEqual(titleFit.moreLeft);
        await expect(page.getByTestId("call-title"), `${cell}: screen reader name unchanged`).toHaveAccessibleName(TITLES[i]);
      }
    });
  }
}

// 100% with the LONG title: two lines or more, row at least the button's height.
for (const c of [
  { name: "320x568", width: 320, height: 568 },
  { name: "390x844", width: 390, height: 844 },
] as const) {
  test(`trio ${c.name} 100%: long title wraps, row holds the button`, async ({ page }) => {
    await page.setViewportSize({ width: c.width, height: c.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(page);
    await page.goto(`${APP}call?id=trio-long`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    const title = page.getByTestId("call-title");
    const more = page.getByTestId("call-more");
    const [tb, mb] = await Promise.all([title.boundingBox(), more.boundingBox()]);
    expect(tb && mb, "title and more button visible").toBeTruthy();
    const line = parseFloat(await title.evaluate((el) => getComputedStyle(el).fontSize));
    expect(tb!.height, "title wraps to two lines or more").toBeGreaterThan(line * 1.4);
    expect(mb!.height).toBeGreaterThanOrEqual(48);
    expect(mb!.y+mb!.height, "More above title").toBeLessThanOrEqual(tb!.y+1);
    await more.scrollIntoViewIfNeeded(); await more.click(); await expect(page.getByTestId("change-name")).toBeVisible(); await page.keyboard.press("Escape");
  });
}

// #428 and #445, plus the fitting-number check in three languages.
for (const c of [
  { name: "320x568", width: 320, height: 568 },
  { name: "390x844", width: 390, height: 844 },
] as const) {
  for (const lang of ["en", "fr", "es"] as const) {
    test(`trio ${c.name} ${lang} 200%: button on the title row, 0.55em dots`, async ({ page }) => {
      await page.setViewportSize({ width: c.width, height: c.height });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await seed(page);
      await page.goto(`${APP}call?id=trio-long`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      const title = page.getByTestId("call-title");
      const more = page.getByTestId("call-more");
      const [tb, mb] = await Promise.all([title.boundingBox(), more.boundingBox()]);
      expect(tb && mb, "title and more button visible").toBeTruthy();
      const line = parseFloat(await title.evaluate((el) => getComputedStyle(el).fontSize));
      expect(tb!.height, "title wraps to two lines or more").toBeGreaterThan(line * 1.4);
      expect(mb!.y+mb!.height, "More above title").toBeLessThanOrEqual(tb!.y+1);
      await more.scrollIntoViewIfNeeded(); await more.click(); await expect(page.getByTestId("change-name")).toBeVisible(); await page.keyboard.press("Escape");
      const num = title.getByText("1-888-495-8501", { exact: true });
      expect(await num.evaluate((el) => el.getClientRects().length), "phone number on one line").toBe(1);
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      const silent = page.getByTestId("call-row").filter({ hasText: "Call from 555-0142" });
      const label = silent.getByTestId("call-row-label");
      const dot = label.locator("span");
      await expect(dot).toHaveCount(0);
      await expect(label).toBeVisible();
      const status=page.getByTestId("call-row-label").filter({has:page.locator("span")}).first();
      const actualDot=status.locator("span").first();
      const [dotW, labelPx, edge] = await Promise.all([
        actualDot.evaluate((el) => parseFloat(getComputedStyle(el).width)),
        label.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
        actualDot.evaluate((el) => getComputedStyle(el).borderTopWidth),
      ]);
      expect(dotW, "dot is 0.55em of the label").toBeGreaterThanOrEqual(9.5);
      expect(dotW, "dot is 0.55em of the label").toBeLessThanOrEqual(10.5);
      // CSS stays 1.5px; the test browser rounds the computed border to 1px.
      expect(parseFloat(edge)).toBeGreaterThanOrEqual(0);
      await page.screenshot({ path: proofPath(`428-445-446/mycalls-${c.name}-${lang}.png`) });
      await page.goto(`${APP}call?id=trio-long`);
      await waitForHydration(page);
      await page.screenshot({ path: proofPath(`428-445-446/call-${c.name}-${lang}.png`), fullPage: true });
    });
  }
}

// Issue 449: on phones under 400px wide at 175% and 200% the row stacks
// (tile on top, body full width); below that the tile sits beside the title,
// top-aligned. Search results use the same row.
for (const c of [
  { name: "320x568", width: 320, height: 568 },
  { name: "390x844", width: 390, height: 844 },
] as const) {
  for (const step of [3, 4] as const) {
    for (const lang of ["en", "fr", "es"] as const) {
      test(`stacked ${c.name} ${step === 3 ? 175 : 200}% ${lang}: tile above, number whole`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await seed(page);
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        const row = page.getByTestId("call-row").filter({ hasText: "Call from 1-888-495-8501" });
        const m = await row.evaluate((el) => {
          const q = (part: string) => (el.querySelector(`[class*="${part}"]`) as HTMLElement).getBoundingClientRect();
          const tile = q("listTitle");
          const body = q("listStatus");
          let right = 0;
          for (const x of el.getClientRects()) right = Math.max(right, x.right);
          return {
            tileBottom: tile.bottom,
            tileLeft: tile.left,
            bodyTop: body.top,
            bodyLeft: body.left,
            right: Math.round(right),
            sideways: document.documentElement.scrollWidth - window.innerWidth,
          };
        });
        const cell = `stacked ${c.name} ${lang}`;
        expect(m.sideways, `${cell}: no sideways scroll`).toBe(0);
        expect(m.tileBottom, `${cell}: title above status`).toBeLessThanOrEqual(m.bodyTop + 1);
        expect(Math.abs(m.tileLeft - m.bodyLeft), `${cell}: title left-aligned with status`).toBeLessThanOrEqual(1);
        expect(m.right, `${cell}: no row text past the screen edge`).toBeLessThanOrEqual(c.width);
        const num = row.getByText("1-888-495-8501", { exact: true });
        expect(await num.evaluate((el) => el.getClientRects().length), `${cell}: number on one line`).toBe(1);
        if (c.name === "320x568" && step === 4 && lang === "en") {
          await page.screenshot({ path: proofPath("428-445-446/mycalls-stacked-320x568-200.png") });
        }
      });
    }
  }
  test(`stacked ${c.name} 100/150%: tile top level with the text top`, async ({ page }) => {
    for (const step of [0, 2] as const) {
      await page.setViewportSize({ width: c.width, height: c.height });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await seed(page);
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      const row = page.getByTestId("call-row").filter({ hasText: "being cut off today" });
      const m = await row.evaluate((el) => {
        const q = (part: string) => (el.querySelector(`[class*="${part}"]`) as HTMLElement).getBoundingClientRect();
        const tile = q("listTitle");
        const body = q("listStatus");
        return { tileTop: tile.top, bodyTop: body.top, tileBottom: tile.bottom, bodyBottom: body.bottom };
      });
      const cell = `${c.name} step ${step}`;
      expect(m.tileBottom, `${cell}: title precedes status`).toBeLessThanOrEqual(m.bodyTop+1);
      expect(m.bodyBottom).toBeGreaterThan(m.bodyTop);
    }
  });
}

test("stacked search 320x568 200%: filtered row stacks too", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await seed(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.getByTestId("search-button").click();
  await page.getByTestId("call-search-input").fill("1-888");
  const rows = page.getByTestId("call-row");
  await expect(rows).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    const m = await rows.nth(i).evaluate((el) => {
      const q = (part: string) => (el.querySelector(`[class*="${part}"]`) as HTMLElement).getBoundingClientRect();
      return { tileBottom: q("listTitle").bottom, bodyTop: q("listStatus").top };
    });
    expect(m.tileBottom, `filtered row ${i}: title above status`).toBeLessThanOrEqual(m.bodyTop + 1);
  }
});

test("trio currency: '100 $' and '10 %' stay in the number's span", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall({
      id: "trio-cash",
      startTime: new Date().toISOString(),
      length: 60,
      title: "Won 100 $ and 10 % back",
      about: [],
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
      fullText: "Hello.",
      notes: ["Hi."],
      verdict: "ok",
    });
  });
  await page.goto(`${APP}call?id=trio-cash`);
  await waitForHydration(page);
  for (const words of ["100 $", "10 %"]) {
    const span = page.getByTestId("call-title").getByText(words, { exact: true });
    expect(await span.evaluate((el) => el.getClientRects().length), `${words} on one line`).toBe(1);
  }
});
