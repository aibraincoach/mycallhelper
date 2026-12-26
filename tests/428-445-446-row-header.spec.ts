import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Trio #428 (more button stays on a wrapped title row), #445 (status ring and
// dots 0.55em of the label, 1.5px ring edge) and #446 (phone numbers in titles
// stay whole): 320x568 and 390x844 at 200% in en, fr and es.

const TITLE = "Call about your account at 1-888-495-8501 being cut off today, please stay on the line";

async function seed(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (title) => {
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
    await db.putCall({ ...base, id: "trio-long", title, fullText: "Hello? Are you there?", notes: ["Said hello."], verdict: "ok" });
    await db.putCall({ ...base, id: "trio-silent", title: "Call from 555-0142", fullText: "", notes: [], verdict: "ok" });
  }, TITLE);
}

const CELLS = [
  { name: "320x568", width: 320, height: 568 },
  { name: "390x844", width: 390, height: 844 },
] as const;

for (const c of CELLS) {
  for (const lang of ["en", "fr", "es"] as const) {
    test(`trio ${c.name} ${lang}: button on the title row, 0.55em dots, whole numbers`, async ({ page }) => {
      await page.setViewportSize({ width: c.width, height: c.height });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await seed(page);

      // #428 + #446 on the saved page.
      await page.goto(`${APP}call?id=trio-long`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      const title = page.getByTestId("call-title");
      const more = page.getByTestId("call-more");
      const boxes = await Promise.all([title.boundingBox(), more.boundingBox()]);
      const [tb, mb] = boxes;
      expect(tb && mb, "title and more button visible").toBeTruthy();
      const line = parseFloat(await title.evaluate((el) => getComputedStyle(el).fontSize));
      expect(tb!.height, "title wraps to two lines or more").toBeGreaterThan(line * 1.4);
      expect(mb!.y, "more button stays on the title row").toBeLessThan(tb!.y + tb!.height);
      const num = title.getByText("1-888-495-8501");
      expect(await num.evaluate((el) => el.getClientRects().length), "phone number on one line").toBe(1);

      // #445 + #446 on My calls.
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      const silent = page.getByTestId("call-row").filter({ hasText: "Call from 555-0142" });
      const label = silent.getByTestId("call-row-label");
      const dot = label.locator("span").first();
      const [dotW, labelPx, edge] = await Promise.all([
        dot.evaluate((el) => parseFloat(getComputedStyle(el).width)),
        label.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
        dot.evaluate((el) => getComputedStyle(el).borderTopWidth),
      ]);
      expect(dotW, "dot is 0.55em of the label").toBeGreaterThan(labelPx * 0.55 - 0.7);
      expect(dotW, "dot is 0.55em of the label").toBeLessThan(labelPx * 0.55 + 0.7);
      expect(edge, "ring edge is 1.5px").toBe("1.5px");
      const long = page.getByTestId("call-row").filter({ hasText: "1-888" });
      const rowNum = long.getByText("1-888-495-8501");
      expect(await rowNum.evaluate((el) => el.getClientRects().length), "row phone number on one line").toBe(1);
      await page.screenshot({ path: proofPath(`428-445-446/mycalls-${c.name}-${lang}.png`) });
      await page.goto(`${APP}call?id=trio-long`);
      await waitForHydration(page);
      await page.screenshot({ path: proofPath(`428-445-446/call-${c.name}-${lang}.png`), fullPage: true });
    });
  }
}
