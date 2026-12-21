import fs from "node:fs";
import { expect, test } from "./fixtures";
import { midWordBreaks, seedSettings, waitForHydration } from "./helpers";

// Slice 45 (issue 140; PM ruling 01:03Z): no word on Welcome breaks mid-word, down to a 320px
// phone at 200% text. Spacing and width give way first; a button label may wrap between words.
// No smaller text, no new words, targets 44px or more. Above 360px or below 150% nothing changes.

const WELCOME = "/welcome";
const PCT = [100, 125, 150, 175, 200] as const;
// When set, each cell's Welcome element boxes are written here (the 360px before/after check).
const BOXES_OUT = process.env.WELCOME_BOXES_OUT;

test.use({ returningVisitor: false });

for (const size of [
  { w: 320, h: 568 },
  { w: 360, h: 640 },
] as const)
  for (const mode of ["first", "edit"] as const)
    for (const contrast of ["normal", "high"] as const)
      for (const [step, pct] of PCT.entries())
        test(`Welcome ${mode} ${size.w}x${size.h} ${pct}% ${contrast}: no word breaks mid-word`, async ({ page }) => {
          await page.setViewportSize({ width: size.w, height: size.h });
          await seedSettings(page, { textStep: step, contrast });
          if (mode === "edit") {
            await page.goto(WELCOME);
            await waitForHydration(page);
            await page.evaluate(async () => {
              window.localStorage.setItem("mch.firstVisitDone", "1");
              const db = (window as unknown as { __myCallHelperDb: { setHelper(h: object): Promise<void> } }).__myCallHelperDb;
              await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
            });
            await page.goto(`${WELCOME}?mode=edit`);
          } else {
            await page.goto(WELCOME);
          }
          await waitForHydration(page);
          if (mode === "edit") {
            await page.getByRole("heading", { name: /Who should I tell you to call/ }).waitFor();
            await expect(page.getByLabel("Their name")).toHaveValue("Sarah");
          } else {
            // The first-visit Welcome screen at /welcome (the #320 front page lives at /).
            await page.getByRole("heading", { level: 1, name: "I warn you when a phone call is a scam." }).waitFor();
          }

          // Owner order 2026-12-21: the #320 front page is exempt from restyling; skip its elements.
          expect(await midWordBreaks(page, '[class*="front_"]'), "words broken mid-word").toEqual([]);

          if (mode === "first") {
            for (const name of ["Try a sample call"]) {
              const el = page.getByRole("link", { name }).or(page.getByRole("button", { name }));
              const b = (await el.boundingBox())!;
              expect(b.height, `${name} is 44px or taller`).toBeGreaterThanOrEqual(44);
              expect(b.x, `${name} starts on screen`).toBeGreaterThanOrEqual(-0.5);
              expect(b.x + b.width, `${name} ends on screen`).toBeLessThanOrEqual(size.w + 0.5);
            }
          } else {
            const saveName = "Save";
            const save = page.getByRole("button", { name: saveName });
            const sb = (await save.boundingBox())!;
            expect(sb.height, `${saveName} is 44px or taller`).toBeGreaterThanOrEqual(44);
            expect(sb.x, `${saveName} starts on screen`).toBeGreaterThanOrEqual(-0.5);
            expect(sb.x + sb.width, `${saveName} ends on screen`).toBeLessThanOrEqual(size.w + 0.5);
          }

          if (BOXES_OUT) {
            const boxes = await page.evaluate(() =>
              Array.from(document.querySelectorAll<HTMLElement>("main *"))
                .filter((e) => e.getClientRects().length)
                .map((e, i) => {
                  const r = e.getBoundingClientRect();
                  return `${i} ${e.tagName} ${r.x.toFixed(1)},${(r.y + window.scrollY).toFixed(1)} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`;
                }),
            );
            fs.mkdirSync(BOXES_OUT, { recursive: true });
            fs.writeFileSync(`${BOXES_OUT}/${mode}-${size.w}-${pct}-${contrast}.txt`, boxes.join("\n") + "\n");
          }
        });
