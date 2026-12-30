import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 467: on the empty My calls page the three steps scrolled in a box of their own, and nothing
// said that step 3, "Hang up on STOP", was below. At every size: every word shows, or the pill does.

const SIZES = [[320, 568], [360, 640], [360, 780], [375, 667], [390, 844], [430, 932], [560, 800], [667, 375], [844, 390], [768, 1024], [1151, 691], [1366, 768]] as const;

async function openEmpty(page: Page, lang: string, person: boolean, contrast: "normal" | "high" = "normal", step=0) {
  await seedSettings(page, { textStep: step, contrast });
  if (lang !== "en") await previewLang(page, lang as "fr" | "es");
  await page.goto(`${APP}my-calls`);
  await waitForHydration(page);
  if (person) {
    await page.evaluate(() =>
      (window as unknown as { __myCallHelperDb: { setHelper(h: object): Promise<void> } }).__myCallHelperDb.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "" }),
    );
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("helper-line")).toHaveCount(0);
    expect(await page.evaluate(async () => (await (window as any).__myCallHelperDb.getHelper()).name)).toBe("Sarah");
  }
  await expect(page.getByTestId("empty-step-stop")).toBeAttached();
}

const size = async (page: Page, width: number, height: number, step: number) => {
  await page.setViewportSize({ width, height });
  await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
  await page.waitForTimeout(120);
};

const read = (page: Page) => page.evaluate(() => {
  const steps = [...document.querySelectorAll('[data-testid^="empty-step-"]')];
  const controls = [...document.querySelectorAll('[data-testid="start-card"] [data-v5-button]')];
  const target = document.querySelector<HTMLElement>('[data-testid="more-below"][data-shown="true"]');
  const p = target?.querySelector("button")?.getBoundingClientRect();
  const dock = document.querySelector('[data-testid="start-card"]')!;
  const fixed = /fixed|sticky/.test(getComputedStyle(dock).position);
  const limit = fixed ? Math.min(innerHeight,dock.getBoundingClientRect().top) : innerHeight;
  const r = [...steps,...controls].map(el => el.getBoundingClientRect());
  return { hidden: r.some((r,i) => r.bottom > (i < steps.length ? limit : innerHeight)+1), pill: !!p,
    overlap: !!p && controls.some(el => { 
      const r=el.getBoundingClientRect();
      const left=Math.max(r.left,p.left), right=Math.min(r.right,p.right), top=Math.max(r.top,p.top), bottom=Math.min(r.bottom,p.bottom);
      if(right<=left || bottom<=top) return false;
      const hit=document.elementFromPoint((left+right)/2,(top+bottom)/2);
      return hit!==null && el.contains(hit);
    }), sideways: document.documentElement.scrollWidth-innerWidth };
});

for (const lang of ["en", "fr", "es"])
  for (const person of [false, true])
    test(`empty My calls: every word or the pill, ${lang}, ${person ? "a person saved" : "nobody saved"}`, async ({ context }) => {
      test.setTimeout(240_000);
      let pills = 0;
      for (const [width,height] of SIZES) for (const step of [0,1,2,3,4]) {
        const page=await context.newPage();
        await page.setViewportSize({width,height});
        await openEmpty(page,lang,person,"normal",step);
        const cell = `${lang} ${width}x${height} ${100+25*step}%`;
        const m = await read(page);
        pills += Number(m.pill);
        if(m.hidden) {
          const cue=page.locator('[data-testid="more-below"][data-shown="true"] button');
          await expect(cue).toBeVisible();
          await cue.click();
        }
        expect.soft(m.overlap,cell).toBe(false);
        expect.soft(m.sideways,cell).toBeLessThanOrEqual(0);
        if(m.hidden) expect.soft(m.pill,`${cell}: cue for clipped content`).toBe(true);
        for(const id of ["empty-step-speaker","empty-step-notes","empty-step-stop","try-sample-call"]) {
          const target=page.getByTestId(id);
          await target.scrollIntoViewIfNeeded();
          await expect.soft(target,`${cell}: ${id} reachable`).toBeInViewport();
        }
        await page.locator('[data-testid="start-card"] button').scrollIntoViewIfNeeded();
        await expect.soft(page.locator('[data-testid="start-card"] button')).toBeInViewport();
        await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
        await expect(page.locator('[data-testid="more-below"][data-shown="true"]')).toHaveCount(0);
        await page.close();
      }
      expect(pills).toBeGreaterThan(0);
    });

test("pressing the pill walks down to step 3 and the sample link", async ({ page }) => {
  await openEmpty(page, "en", false);
  await size(page, 320, 568, 2);
  const pill = page.locator('[data-testid="more-below"][data-shown="true"] button');
  for (let i = 0; i < 6 && (await pill.count()); i += 1) {
    await pill.click();
    await page.waitForTimeout(400);
  }
  await expect(page.getByTestId("try-sample-call")).toBeInViewport({ ratio: 0.99 });
  await expect(pill).toHaveCount(0);
});

// For the designer: EMPTY_SHOTS=<folder>.
test("pictures", async ({ page }) => {
  const dir = process.env.EMPTY_SHOTS;
  test.skip(!dir, "only when asked for");
  test.setTimeout(240_000);
  mkdirSync(dir!, { recursive: true });
  await openEmpty(page, "en", false);
  for (const [w, h, step] of [[360, 640, 0], [390, 844, 0], [320, 568, 2], [360, 640, 2], [375, 667, 2], [320, 568, 4], [390, 844, 4], [844, 390, 2]] as const) {
    await size(page, w, h, step);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/empty-${w}x${h}-${100 + step * 25}.png` });
  }
});
