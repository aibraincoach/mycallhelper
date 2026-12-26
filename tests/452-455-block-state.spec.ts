// Issues 452 + 455, allow-microphone with Block: the blocked view's buttons
// ("Try again", "I pressed Block by mistake", Back) never split a word.
// Needs the denied prompt, so it lives in its own file with the DENY flags.
// Code and tests, no runs yet.

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { FAKE_DEVICE, FAKE_UI_DENY, noPaidCalls } from "./no-paid-calls";

test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_DENY] } });

const WIDTHS = [
  { name: "320x568", width: 320, height: 568 },
  { name: "390x844", width: 390, height: 844 },
] as const;

const LANGS = ["en", "fr", "es"] as const;
type Lang = (typeof LANGS)[number];
const STEPS = [0, 2, 4] as const;

async function wordFaults(page: Page): Promise<{ bad: string[]; checked: number }> {
  return page.evaluate(() => {
    const bad: string[] = [];
    let checked = 0;
    const root = document.querySelector('[data-testid="allow-microphone-screen"]') ?? document;
    for (const el of [...root.querySelectorAll("button, a")] as HTMLElement[]) {
      const bb = el.getBoundingClientRect();
      if (bb.width === 0 || bb.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      if (el.tagName === "A") {
        const btnLike = cs.textDecorationLine === "none" || parseFloat(cs.minHeight) >= 40;
        if (!btnLike) continue;
      }
      const label = (el.innerText ?? "").replace(/\s+/g, " ").trim();
      if (!label) continue;
      checked += 1;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node: Text | null;
      while ((node = walker.nextNode() as Text | null)) {
        const text = node.textContent ?? "";
        let at = 0;
        for (const w of text.split(/\s+/)) {
          if (!w) continue;
          const start = text.indexOf(w, at);
          const r = document.createRange();
          r.setStart(node, start);
          r.setEnd(node, start + w.length);
          const wr = r.getBoundingClientRect();
          if (r.getClientRects().length !== 1) {
            bad.push(`${label} :: word "${w}" is split over lines`);
          } else if (wr.left < bb.left - 1 || wr.right > bb.right + 1) {
            bad.push(
              `${label} :: word "${w}" sticks out (${Math.round(wr.width)}px in ${Math.round(bb.width)}px)`,
            );
          }
          at = start + w.length;
        }
      }
    }
    return { bad, checked };
  });
}

for (const c of WIDTHS) {
  for (const lang of LANGS) {
    for (const step of STEPS) {
      test(`allow-microphone Block ${c.name} ${100 + step * 25}% ${lang}: every word on one line, inside its button`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await noPaidCalls(page);
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        await page.getByTestId("start-card").getByRole("button").first().click();
        await expect(page).toHaveURL(/\/allow-microphone$/);
        await page.getByTestId("allow-continue").click();
        await expect(page.getByTestId("allow-blocked")).toBeVisible();
        const { bad, checked } = await wordFaults(page);
        expect(checked, "at least one button checked").toBeGreaterThan(0);
        expect(bad, `Block ${c.name} ${lang} step ${step}`).toEqual([]);
      });
    }
  }
}
