import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";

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
// A fixed clock, so the day headings (Today / Yesterday) and the times in the captures stay
// the same run to run.
const NOW = new Date("2026-12-17T11:32:00-05:00");

async function seedCalls(page: Page, withCalls: boolean) {
  const now = NOW.getTime();
  await page.evaluate(
    async ({ todayIso, yesterdayIso, withCalls }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
      if (!withCalls) return;
      const base = { notes: [], reasons: [], todoStates: {}, falseAlarm: false };
      await db.putCall({ ...base, id: "sharp-ok", startTime: todayIso, length: 360, title: 'Call from "Doctor office"', about: ["Thursday appointment confirmed"], fullText: "", verdict: "ok" });
      await db.putCall({ ...base, id: "sharp-careful", startTime: todayIso, length: 240, title: "Phone company billing call", about: ["Asked for a verification code"], fullText: "", verdict: "careful" });
      for(let i=0;i<3;i++) await db.putCall({...base,id:`extra-${i}`,startTime:yesterdayIso,length:60,title:`Extra call ${i}`,about:[],fullText:"",verdict:"ok"});
      await db.putCall({ ...base, id: "sharp-stop", startTime: yesterdayIso, length: 180, title: "Bank fraud line", about: [], fullText: "They wanted gift cards immediately.", verdict: "stop" });
    },
    { todayIso: new Date(now).toISOString(), yesterdayIso: new Date(now - 86_400_000).toISOString(), withCalls },
  );
}

/**
 * The issue 142 rule: a word may break mid-word only when it is wider than its whole line.
 * Takes midWordBreaks' "befo|re" words and returns those that would fit their line (each
 * with its width and the line's), so they should not have broken.
 */
async function breaksThatFit(page: Page, words: string[]): Promise<string[]> {
  if (!words.length) return [];
  return page.evaluate((words) => {
    const bad: string[] = [];
    for (const broken of words) {
      const word = broken.replace("|", "");
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      let widest = 0;
      let line = 0;
      while ((node = walker.nextNode())) {
        const el = node.parentElement;
        if (!el || !el.getClientRects().length || !(node.textContent ?? "").includes(word)) continue;
        let block: HTMLElement = el;
        while (block.parentElement && getComputedStyle(block).display.startsWith("inline")) block = block.parentElement;
        const bs = getComputedStyle(block);
        line = block.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
        const cs = getComputedStyle(el);
        const probe = document.createElement("span");
        for (const prop of ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "wordSpacing", "fontStretch", "textTransform"] as const)
          (probe.style as unknown as Record<string, string>)[prop] = cs[prop];
        probe.style.position = "absolute";
        probe.style.visibility = "hidden";
        probe.style.whiteSpace = "pre";
        probe.textContent = word;
        document.body.appendChild(probe);
        widest = probe.getBoundingClientRect().width;
        probe.remove();
        break;
      }
      if (!(widest > line + 0.5)) bad.push(`${broken} (${Math.round(widest)}px, line ${Math.round(line)}px)`);
    }
    return bad;
  }, words);
}

/** Layout facts for the notes: overflow, mid-word breaks, small targets, the list's rules. */
async function measure(page: Page) {
  const facts = await page.evaluate(() => {
    const px = (v: string) => Math.round(parseFloat(v) * 100) / 100;
    const targets = [...document.querySelectorAll<HTMLElement>("[data-testid='my-calls-screen'] :is(a, button, input)")]
      .filter((el) => el.getClientRects().length)
      .map((el) => {
        const r = el.getBoundingClientRect();
        const pseudo=getComputedStyle(el,"::after");
        const name = (el.textContent || el.getAttribute("aria-label") || el.id || el.tagName).trim().slice(0, 30);
        const searchAction = el.matches('[data-testid="search-button"], [data-testid="search-open"] button');
        if (searchAction) {
          const x = (r.left+r.right)/2;
          const y = (r.top+r.bottom)/2;
          const hit = (x: number,y: number) => el.contains(document.elementFromPoint(x,y));
          const width = hit(x-21.5,y) && hit(x+21.5,y);
          const height = hit(x,y-21.5) && hit(x,y+21.5);
          return { name, w: width ? Math.max(44,Math.round(r.width)) : 0, h: height ? Math.max(44,Math.round(r.height)) : 0 };
        }
        return { name, w: Math.round(Math.max(r.width,parseFloat(pseudo.width)||0)), h: Math.round(Math.max(r.height,parseFloat(pseudo.height)||0)) };
      });
    const heading = document.querySelector<HTMLElement>("[data-testid='call-day-group'] h2");
    const rowLi = document.querySelector<HTMLElement>("[data-testid='call-day-group'] li + li");
    const chip = document.querySelector<HTMLElement>("[data-testid='call-row-label']");
    const input = document.querySelector<HTMLElement>("[data-testid='call-search-input']");
    const start = document.querySelector<HTMLElement>("[data-testid='start-card'] button");
    const cs = (el: HTMLElement | null) => (el ? getComputedStyle(el) : null);
    return {
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      // Every target, the inline links included, is at least 44 by 44.
      smallTargets: targets.filter((t) => t.w < 44 || t.h < 44),
      inlineLinks: targets.filter((t) => ["How to use this", "Change", "Add a helper", "Try a sample call"].includes(t.name)),
      dayHeading: heading ? { rule: cs(heading)!.borderBottomWidth + " " + cs(heading)!.borderBottomColor, weight: cs(heading)!.fontWeight, size: px(cs(heading)!.fontSize) } : null,
      rowRule: rowLi ? cs(rowLi)!.borderTopWidth + " " + cs(rowLi)!.borderTopColor : null,
      chip: chip ? { edge: cs(chip)!.borderTopWidth, radius: cs(chip)!.borderTopLeftRadius, size: px(cs(chip)!.fontSize) } : null,
      input: input ? { edge: cs(input)!.borderTopWidth, radius: cs(input)!.borderTopLeftRadius, h: Math.round(input.getBoundingClientRect().height) } : null,
      start: start ? { h: Math.round(start.getBoundingClientRect().height), weight: cs(start)!.fontWeight, size: px(cs(start)!.fontSize), padding: cs(start)!.padding } : null,
    };
  });
  const breaks = await midWordBreaks(page);
  return { ...facts, midWordBreaks: breaks, breaksThatFit: await breaksThatFit(page, breaks) };
}

for (const vp of VIEWPORTS)
  for (const step of STEPS)
    for (const contrast of CONTRASTS) {
      const tag = `${vp.width}x${vp.height}-${step.pct}-${contrast}`;
      test(`${PHASE}: My calls ${tag}`, async ({ page, context }) => {
        if (process.env.SHARP_MYCALLS_CPU) {
          const cdp = await context.newCDPSession(page);
          await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.SHARP_MYCALLS_CPU) });
        }
        fs.mkdirSync(OUT, { recursive: true });
        await seedSettings(page, { textStep: step.textStep, contrast });
        await page.clock.install({ time: NOW });
        await page.setViewportSize(vp);
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        const metrics: Record<string, unknown> = {};
        const shot = async (state: string) => {
          await page.evaluate(() => document.fonts.ready);
          // Press-area projection is installed asynchronously after hydration.
          // Require the real 44px target, with a bounded wait for its geometry.
          await expect.poll(async () => page.evaluate(() => {
            const targets = [...document.querySelectorAll<HTMLElement>('[data-testid="search-button"], [data-testid="search-open"] button')];
            return targets.filter(el => {
              const r = el.getBoundingClientRect();
              const x = (r.left+r.right)/2, y = (r.top+r.bottom)/2;
              return ![[x-21.5,y],[x+21.5,y],[x,y-21.5],[x,y+21.5]].every(([x,y])=>el.contains(document.elementFromPoint(x,y)));
            }).map(el=>({text:el.textContent,rect:el.getBoundingClientRect().toJSON()}));
          }), { timeout: 3000, message: `${state}: Search/Clear/Close actual 44px press areas` }).toEqual([]);
          const m = await measure(page);
          metrics[state] = m;
          expect.soft(m.overflowX, `${state}: sideways overflow`).toBe(0);
          expect.soft(m.smallTargets, `${state}: targets under 44x44`).toEqual([]);
          expect.soft(m.breaksThatFit, `${state}: mid-word breaks in a word that fits its line (issue 142)`).toEqual([]);
          // From the top, so the sticky bar is drawn at the top and not mid-page.
          await page.evaluate(() => window.scrollTo(0, 0));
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
        await expect(page.getByTestId("call-row")).toHaveCount(6);
        await shot("list");

        // Designer 19:22Z: on phones the search box opens from the round header button.
        if ((await page.getByTestId("call-search-input").count()) === 0) await page.getByTestId("search-button").click();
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
