import type { Page } from "@playwright/test";
import { messages } from "@/lib/i18n";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { previewLang, SARAH_PHONE } from "./i18n-helpers";
import { openScripted, routeChecks, SAMPLE_LINES, sampleReply, say } from "./listening-script";

// Issue 432: to make the problem card fit, the app used to remove its words, "please hang up and
// call back on a number you trust" among them. Now every word stays, at every size: each line can
// be brought into view, and so can Try again. If the card's end is hidden, "More below" says so.
const SIZES = [
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [412, 732],
  [844, 390],
] as const;

const problem = (page: Page, kind: "c" | "d") =>
  page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem(k), kind);

for (const lang of ["en", "fr", "es"] as const)
  for (const kind of ["c", "d"] as const)
    test(`every word of card ${kind} can be read, and Try again reached, ${lang}`, async ({ page }) => {
      test.setTimeout(120_000);
      const t = messages(lang).problems;
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH_PHONE });
      await say(page, SAMPLE_LINES[0]);
      await problem(page, kind);
      const card = page.getByTestId(`problem-${kind}`);
      await expect(card).toBeVisible();
      for (const step of [0, 1, 2, 3, 4]) {
        await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
        for (const [width, height] of SIZES) {
          const cell = `${width}x${height} ${100 + step * 25}%`;
          await page.setViewportSize({ width, height });
          await page.evaluate(() => (document.querySelector("[data-listening-body]")!.scrollTop = 0));
          await page.waitForTimeout(250);
          // innerText leaves out what CSS hides.
          const words = (await card.innerText()).replace(/\s+/g, " ").trim();
          expect.soft(words, `${cell}: every word is on the card`).toBe(`${t[kind].title} ${t[kind].text} ${t.tryAgain}`.replace(/\s+/g, " "));
          const m = await card.evaluate((el) => {
            const body = document.querySelector<HTMLElement>("[data-listening-body]")!;
            const floor = () => {
              const bar = document.querySelector('[data-testid="listen-bar"]')?.getBoundingClientRect();
              return Math.min(bar?.height ? bar.top : innerHeight, body.getBoundingClientRect().bottom, innerHeight);
            };
            const rects = () => {
              const out: DOMRect[] = [];
              const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
              const range = document.createRange();
              for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                range.selectNodeContents(n);
                out.push(...[...range.getClientRects()].filter((r) => r.width > 2));
              }
              out.push(el.querySelector("button")!.getBoundingClientRect());
              return out;
            };
            const below = Math.max(...rects().map((r) => r.bottom)) - floor();
            // Issue 444: once the whole card shows, the pill may read "Notes below" instead.
            const pill = !!document.querySelector('[data-testid="more-below"][data-shown="true"][data-kind="card"]');
            const canScroll = /auto|scroll/.test(getComputedStyle(body).overflowY);
            const stuck: number[] = [];
            for (let i = 0; i < rects().length; i += 1) {
              if (canScroll) {
                body.scrollTop = 0;
                body.scrollTop = Math.max(0, rects()[i].bottom - floor() + 2);
              }
              const r = rects()[i];
              const top = body.getBoundingClientRect().top;
              if (r.top < top - 1 || r.bottom > floor() + 1 || r.left < 0 || r.right > innerWidth) stuck.push(i);
            }
            body.scrollTop = 0;
            return { below, pill, stuck };
          });
          expect.soft(m.stuck, `${cell}: lines that can't be brought into view`).toEqual([]);
          if (m.below > 4) expect.soft(m.pill, `${cell}: ${Math.round(m.below)}px is hidden, so the pill shows`).toBe(true);
          if (m.below < -4) expect.soft(m.pill, `${cell}: all of it shows, so no More below`).toBe(false);
        }
      }
      // From the smallest screen at the largest text, the pill leads to Try again.
      await page.setViewportSize({ width: 320, height: 568 });
      const pill = page.locator('[data-testid="more-below"][data-kind="card"] button');
      await expect(pill).toBeVisible();
      for (let i = 0; i < 6 && (await pill.isVisible()); i += 1) {
        await pill.click();
        await page.waitForTimeout(300);
      }
      await expect(card.getByRole("button")).toBeInViewport({ ratio: 0.99 });
      await expect(pill).toBeHidden();
    });

test("More below never sits over a STOP that arrives while a problem card is up", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH_PHONE });
  await say(page, SAMPLE_LINES[0]);
  await problem(page, "d");
  await expect(page.getByTestId("problem-d")).toBeVisible();
  const pill = page.getByTestId("more-below").locator("button");
  await expect(pill).toBeVisible();
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible();
  // Issue 413: STOP may have its own button here, never the problem card's, and never on its headline.
  await expect(page.locator('.listen-more[data-for^="problem"]')).toHaveCount(0);
  await expect(page.locator(".v4-stop-hangup")).toBeInViewport({ ratio: 0.99 });
  if (await pill.isVisible()) {
    const headline = (await page.locator(".v4-stop-hangup").boundingBox())!;
    expect((await pill.boundingBox())!.y).toBeGreaterThanOrEqual(headline.y + headline.height);
  }
});

test("a problem card that comes while the notes are being read is shown from its top", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH_PHONE });
  await say(page, SAMPLE_LINES[0]);
  await page.evaluate(() => document.querySelector("[data-listening-body]")!.scrollTo(0, 1e6));
  await problem(page, "d");
  await expect(page.getByTestId("problem-d").locator("h2")).toBeInViewport({ ratio: 0.99 });
});
