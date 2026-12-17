// Does the "Hang up if…" card still fit beside the notes in French and Spanish?
// (#14, after the #122 ruling: four items, item 2 "Your password, PIN or card number".)
//
//   npx playwright test -c design/i18n/probe/playwright.config.ts
//
// Runs the real listening screen (scripted audio and checks, no paid calls, as
// tests/24-listening-matrix.spec.ts does), swaps the card's English for the
// language under test, re-runs the app's own live fit, and records what the fit
// engine did with the card: kept the four-item list, shortened it to one
// sentence, or dropped it. It also fails if anything overflows.
import { expect, test } from "../../../tests/fixtures";
import { seedSettings } from "../../../tests/helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "../../../tests/listening-script";
import { appendFileSync } from "node:fs";
// @ts-ignore: plain ES module
import { t } from "../strings.mjs";

const SURFACES = [
  { name: "ipad-landscape", width: 1180, height: 740 },
  { name: "laptop", width: 1366, height: 630 },
  { name: "laptop-480", width: 1366, height: 480 },
  { name: "ipad-portrait", width: 820, height: 1100 },
  { name: "phone", width: 360, height: 700 },
];
const LANGS = ["en", "fr", "es"] as const;
const OUT = "design/i18n/probe/card-fit-results.tsv"; // delete before a run; each test appends one row

for (const surface of SURFACES)
  for (const said of [false, true])
    for (const lang of LANGS)
      test(`${surface.name} 200% ${said ? "after I said it" : "reminder"} ${lang}`, async ({ page }) => {
        await page.setViewportSize({ width: surface.width, height: surface.height });
        await seedSettings(page, { textStep: 4, contrast: "normal" });
        await routeChecks(page, sampleReply);
        await openScripted(page, { helper: SARAH });
        await say(page, SAMPLE_LINES[0]);
        if (said) {
          await page.getByRole("button", { name: "I said it" }).click();
          await expect(page.getByTestId("status-ok")).toBeVisible();
        }
        const strings = {
          title: t("listen.askTitle", lang),
          items: ["listen.ask1", "listen.ask2", "listen.ask3", "listen.ask4"].map((id) => t(id, lang)),
          sentence: t("listen.cardSentence", lang),
          bold: { en: "Hang up", fr: "Raccrochez", es: "Cuelgue" }[lang],
          // The rest of the calm Advice panel, so the card is measured with its real neighbours.
          text: {
            ".reminder-long": t("listen.sayThis", lang),
            ".reminder-short": t("listen.sayThisShort", lang),
            ".reminder-button": t("listen.saidIt", lang),
            ".hearing-line": t("listen.hearing", lang),
            ".calm-line": t("listen.okLine", lang),
            "[data-testid=status-ok] .wording-long": t("listen.okTitle", lang),
            "[data-testid=status-ok] .wording-short": t("listen.okTitleShort", lang),
          } as Record<string, string>,
        };
        const m = await page.evaluate(async (s) => {
          for (const [sel, text] of Object.entries(s.text)) document.querySelectorAll(sel).forEach((el) => (el.textContent = text));
          const card = document.querySelector<HTMLElement>('[data-testid="reference-card"]')!;
          card.querySelector(".ask-title")!.textContent = s.title;
          const list = card.querySelector(".ask-list")!;
          list.innerHTML = "";
          for (const item of s.items) list.appendChild(Object.assign(document.createElement("li"), { textContent: item }));
          const phone = card.querySelector(".reference-phone")!;
          phone.innerHTML = "";
          phone.append(Object.assign(document.createElement("b"), { textContent: s.bold }), s.sentence.slice(s.bold.length));
          // Re-run the app's live fit (it watches data-contrast).
          const html = document.documentElement;
          html.setAttribute("data-contrast", html.getAttribute("data-contrast") ?? "normal");
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
          const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
          const advice = root.querySelector<HTMLElement>("[data-advice]")!;
          const shown = (sel: string) => { const el = card.querySelector<HTMLElement>(sel); return !!el && el.getBoundingClientRect().height > 0 && getComputedStyle(el).display !== "none"; };
          const cardShown = card.getBoundingClientRect().height > 0 && getComputedStyle(card).display !== "none";
          const item2 = [...card.querySelectorAll<HTMLElement>(".ask-list li")][1];
          const lh = item2 ? parseFloat(getComputedStyle(item2).lineHeight) : 0;
          const scroll = root.querySelector<HTMLElement>('[data-testid="note-scroll"]');
          const notes = [...root.querySelectorAll<HTMLElement>('[data-testid="note"]')];
          let newest = "";
          if (scroll && notes.length) {
            const sr = scroll.getBoundingClientRect(), nr = notes[notes.length - 1].getBoundingClientRect();
            const nlh = parseFloat(getComputedStyle(notes[notes.length - 1]).lineHeight);
            newest = `${(Math.max(0, Math.min(nr.bottom, sr.bottom) - Math.max(nr.top, sr.top)) / nlh).toFixed(2)} of ${(nr.height / nlh).toFixed(2)} lines`;
          }
          // What is cut off at the side (the app's own clippedSideways rule), for the report.
          const clipped = [...advice.querySelectorAll<HTMLElement>("*")]
            .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
            .map((el) => `${el.className || el.tagName} "${(el.textContent ?? "").trim().slice(0, 40)}" ${el.scrollWidth}/${el.clientWidth}px`);
          const notesBox = root.querySelector<HTMLElement>("[data-notes]");
          if (notesBox && notesBox.scrollHeight > notesBox.clientHeight + 1) clipped.push(`Notes box squeezed ${notesBox.scrollHeight}/${notesBox.clientHeight}px`);
          if (scroll) {
            const line = parseFloat(getComputedStyle(notesBox!).lineHeight);
            if (scroll.clientHeight + 1 < line + 8) clipped.push(`note area ${scroll.clientHeight}px, under one line (${line + 8}px)`);
          }
          if (root.scrollWidth > root.clientWidth + 1) clipped.push(`screen ${root.scrollWidth}/${root.clientWidth}px wide`);
          for (const el of advice.querySelectorAll<HTMLElement>("*"))
            if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) clipped.push(`${el.className} scrolls ${el.scrollHeight}/${el.clientHeight}px`);
          return {
            clipped: clipped.join("; "),
            newest,
            drops: root.dataset.drops ?? "",
            fits: root.dataset.fits,
            card: !cardShown ? "dropped" : shown(".reference-wide") ? "four-item list" : shown(".reference-phone") ? "one sentence" : "hidden",
            item2Lines: item2 && item2.getBoundingClientRect().height > 0 ? Math.round(item2.getBoundingClientRect().height / lh) : 0,
            adviceOver: advice.scrollHeight - advice.clientHeight,
            screenOver: root.scrollHeight - root.clientHeight,
          };
        }, strings);
        if (process.env.CANDIDATES) {
          const tries = await page.evaluate((list: string[]) => {
            const card = document.querySelector<HTMLElement>('[data-testid="reference-card"]')!;
            const p = card.querySelector(".reference-phone")!;
            return list.map((c) => { p.textContent = c; return `${card.scrollHeight}/${card.clientHeight} ${c.length}ch ${c}`; });
          }, JSON.parse(process.env.CANDIDATES));
          appendFileSync("/tmp/candidates.txt", tries.join("\n") + "\n");
        }
        appendFileSync(OUT, `${surface.name}\t${said ? "said" : "reminder"}\t${lang}\t${m.card}\t${m.card === "four-item list" ? m.item2Lines + " lines" : "-"}\tdrops: ${m.drops || "none"}\tfits: ${m.fits}\tadvice over: ${m.adviceOver}px\tnewest note shows ${m.newest}${m.clipped ? "\tclipped: " + m.clipped : ""}\n`);
        expect(m.adviceOver, "advice overflows").toBeLessThanOrEqual(1);
        expect(m.screenOver, "screen overflows").toBeLessThanOrEqual(1);
        expect(m.fits).toBe("true");
      });

