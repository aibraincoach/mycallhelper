import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, midWordBreaks, seedSettings, waitForHydration } from "./helpers";

// Large-print look, My calls (design/sharp/SPEC.md): before (origin/main) and after
// captures of the empty list, a list with a calm, a Be careful and a STOP call across two
// days, and search with and without results. SHARP_MYCALLS_PHASE=before writes the
// "before" set (run once on main); the default writes "after". SHARP_MYCALLS_OUT moves the
// output root (the before run happens in a main checkout but writes here).
const PHASE = process.env.SHARP_MYCALLS_PHASE === "before" ? "before" : "after";
const ROOT = process.env.SHARP_MYCALLS_OUT ?? path.join(__dirname, "..", "proof", "sharp-my-calls");
const OUT = path.join(ROOT, PHASE);

test.use({ timezoneId: "America/Toronto" });

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 1180, height: 820 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0 },
  { pct: 200, textStep: 4 },
] as const;
const CONTRASTS = ["normal", "high"] as const;

async function seedCalls(page: Page, withCalls: boolean) {
  const now = Date.now();
  await page.evaluate(
    async ({ todayIso, yesterdayIso, withCalls }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
      if (!withCalls) return;
      const base = { notes: [], reasons: [], todoStates: {}, falseAlarm: false };
      await db.putCall({ ...base, id: "sharp-ok", startTime: todayIso, length: 360, title: 'Call from "Doctor office"', about: ["Thursday appointment confirmed"], fullText: "", verdict: "ok" });
      await db.putCall({ ...base, id: "sharp-careful", startTime: todayIso, length: 240, title: "Phone company billing call", about: ["Asked for a verification code"], fullText: "", verdict: "careful" });
      await db.putCall({ ...base, id: "sharp-stop", startTime: yesterdayIso, length: 180, title: "Bank fraud line", about: [], fullText: "They wanted gift cards immediately.", verdict: "stop" });
    },
    { todayIso: new Date(now).toISOString(), yesterdayIso: new Date(now - 86_400_000).toISOString(), withCalls },
  );
}

/** Layout facts for the notes: overflow, mid-word breaks, small targets, the list's rules. */
async function measure(page: Page) {
  const facts = await page.evaluate(() => {
    const px = (v: string) => Math.round(parseFloat(v) * 100) / 100;
    const targets = [...document.querySelectorAll<HTMLElement>("[data-testid='my-calls-screen'] :is(a, button, input)")]
      .filter((el) => el.getClientRects().length)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { name: (el.textContent || el.getAttribute("aria-label") || el.id || el.tagName).trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) };
      });
    const heading = document.querySelector<HTMLElement>("[data-testid='call-day-group'] h3");
    const rowLi = document.querySelector<HTMLElement>("[data-testid='call-day-group'] li + li");
    const chip = document.querySelector<HTMLElement>("[data-testid='call-row-label']");
    const input = document.querySelector<HTMLElement>("[data-testid='call-search-input']");
    const start = document.querySelector<HTMLElement>("[data-testid='start-card'] button");
    const cs = (el: HTMLElement | null) => (el ? getComputedStyle(el) : null);
    return {
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      smallTargets: targets.filter((t) => t.h < 44 && t.name !== "How to use this" && t.name !== "Change" && t.name !== "Add a helper" && t.name !== "Try a sample call"),
      inlineLinks: targets.filter((t) => ["How to use this", "Change", "Add a helper", "Try a sample call"].includes(t.name)),
      dayHeading: heading ? { rule: cs(heading)!.borderBottomWidth + " " + cs(heading)!.borderBottomColor, weight: cs(heading)!.fontWeight, size: px(cs(heading)!.fontSize) } : null,
      rowRule: rowLi ? cs(rowLi)!.borderTopWidth + " " + cs(rowLi)!.borderTopColor : null,
      chip: chip ? { edge: cs(chip)!.borderTopWidth, radius: cs(chip)!.borderTopLeftRadius, size: px(cs(chip)!.fontSize) } : null,
      input: input ? { edge: cs(input)!.borderTopWidth, radius: cs(input)!.borderTopLeftRadius, h: Math.round(input.getBoundingClientRect().height) } : null,
      start: start ? { h: Math.round(start.getBoundingClientRect().height), weight: cs(start)!.fontWeight, size: px(cs(start)!.fontSize), padding: cs(start)!.padding } : null,
    };
  });
  return { ...facts, midWordBreaks: await midWordBreaks(page) };
}

for (const vp of VIEWPORTS)
  for (const step of STEPS)
    for (const contrast of CONTRASTS) {
      const tag = `${vp.width}x${vp.height}-${step.pct}-${contrast}`;
      test(`${PHASE}: My calls ${tag}`, async ({ page }) => {
        fs.mkdirSync(OUT, { recursive: true });
        await seedSettings(page, { textStep: step.textStep, contrast });
        await page.setViewportSize(vp);
        await page.goto(APP);
        await waitForHydration(page);
        const metrics: Record<string, unknown> = {};
        const shot = async (state: string) => {
          await page.evaluate(() => document.fonts.ready);
          metrics[state] = await measure(page);
          await page.screenshot({ path: path.join(OUT, `${state}-${tag}.png`), fullPage: true });
        };

        await seedCalls(page, false);
        await page.reload();
        await waitForHydration(page);
        await expect(page.getByTestId("call-list-empty")).toBeVisible();
        await shot("empty");

        await seedCalls(page, true);
        await page.reload();
        await waitForHydration(page);
        await expect(page.getByTestId("call-row")).toHaveCount(3);
        await shot("list");

        await page.getByTestId("call-search-input").fill("doctor");
        await expect(page.getByTestId("call-row")).toHaveCount(1);
        await page.getByTestId("call-search-input").blur();
        await shot("search-hit");

        await page.getByTestId("call-search-input").fill("zzzznotfound");
        await expect(page.getByTestId("call-search-no-results")).toBeVisible();
        await page.getByTestId("call-search-input").blur();
        await shot("search-miss");

        fs.writeFileSync(path.join(OUT, `metrics-${tag}.json`), `${JSON.stringify(metrics, null, 2)}\n`);
      });
    }
