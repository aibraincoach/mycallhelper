import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Issue 444, the designer's rule for every card of a call but STOP: every word shows, or the words
// scroll with "More below". Once they do, and the newest note can't be seen, the pill reads
// "Notes below". It sits above a button in its way (issue 461). In calm, Stop listening is always on screen.
// And at every size at least two lines of the newest note can be reached: on short screens the
// notes used to be squeezed to nothing, with no way to scroll to them.

const COMMON = [[320, 568], [360, 640], [390, 844], [844, 390], [768, 1024], [1366, 768]] as const;
const SHORT = [[320, 500], [360, 560], [667, 375], [740, 360], [1366, 500]] as const;

const MORE = { en: "More below ↓", fr: "Lire la suite ↓", es: "Más abajo ↓" };
const NOTES = { en: "Notes below ↓", fr: "Notes plus bas ↓", es: "Notas abajo ↓" };
const CARDS = { calm: "tip-card", quiet: "status-quiet", problem: "problem-d", careful: "status-careful" };

type P = import("@playwright/test").Page;

const pillOf = (page: P) => page.locator('[data-testid="more-below"][data-shown="true"] button');

/** Presses the pill until it goes away, and returns what it read each time. Where it waits, over a cut
 *  button with no room clear of the card's words (PR 470), the person scrolls, and so does this. */
async function walk(page: P) {
  const labels: string[] = [];
  while (labels.length < 40 && (await pillOf(page).count())) {
    if (await page.locator('[data-testid="more-below"][data-place="wait"]').count()) {
      labels.push("(scroll)");
      await page.evaluate(() => [document.querySelector("[data-listening-body]")!, document.scrollingElement!].forEach((el) => (el.scrollTop += 40)));
      await page.waitForTimeout(80);
      continue;
    }
    labels.push((await pillOf(page).textContent())!);
    await pillOf(page).click();
    await page.waitForTimeout(400);
  }
  return labels;
}

async function measure(page: P, card: string) {
  return page.evaluate((id) => {
    const q = (t: string) => document.querySelector<HTMLElement>(`[data-testid="${t}"]`);
    const rect = (el: Element) => el.getBoundingClientRect();
    const bar = q("listen-bar");
    const unpinned = q("listening")!.dataset.barFit === "unpinned";
    // Short screens have no bottom bar: Stop listening is in the top bar there. Un-pinned, the
    // bar follows the card and the page scrolls.
    // The live words (issue 465) are pinned above the bar, unless they went under the card.
    const strip = /^[12]$/.test(q("listening")!.dataset.strip ?? "") ? q("live-strip") : null;
    const floor = unpinned ? innerHeight : strip ? rect(strip).top : bar ? rect(bar).top : innerHeight;
    const words = [...q(id)!.querySelectorAll<HTMLElement>(":is(h2, p, div, a, button, span):not([aria-hidden])")]
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()));
    const last = unpinned && bar ? rect(bar).bottom : Math.max(...words.map((el) => rect(el).bottom));
    const note = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')].pop()!;
    const pill = document.querySelector<HTMLElement>('[data-testid="more-below"] button');
    const p = pill && rect(pill);
    const stop = rect(q("stop-listening")!);
    return {
      hidden: words.filter((el) => el.getClientRects().length === 0).map((el) => el.textContent),
      sideways: words.filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
      past: last - floor,
      below: last > floor + 1.5,
      label: pill?.closest('[data-shown="true"]') ? pill.textContent : null,
      // The end of the newest note (designer, issue 465), or of the notes' own scrolling box.
      noteSeen: (() => {
        const own = note.closest<HTMLElement>('[data-testid="note-scroll"]')!;
        return (getComputedStyle(own).overflowY === "visible" ? rect(note).bottom : Math.min(rect(note).bottom, rect(own).bottom)) <= floor + 1;
      })(),
      overButton: !!p && getComputedStyle(pill!).visibility === "visible" && [...document.querySelectorAll("[data-listening-body] :is(button, a), .listen-bar :is(button, a)")]
        .map(rect).some((r) => r.width > 0 && r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top),
      stopOnScreen: stop.height > 0 && stop.bottom <= innerHeight + 1 && stop.top >= 0,
      fit: q("listening")!.dataset.barFit,
    };
  }, card);
}

/** How much of the newest note shows once scrolled to, against two of its lines. */
const noteReach = (page: P) =>
  page.getByTestId("note").last().evaluate((el) => {
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    let top = Math.max(0, r.top);
    let bottom = Math.min(innerHeight, r.bottom);
    for (let p = el.parentElement; p; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (c.display === "contents" || c.overflowY === "visible" || p === document.body || p === document.documentElement) continue;
      top = Math.max(top, p.getBoundingClientRect().top);
      bottom = Math.min(bottom, p.getBoundingClientRect().bottom);
    }
    const at = document.elementFromPoint(r.left + r.width / 2, (top + bottom) / 2);
    const lines = 2 * (parseFloat(getComputedStyle(el).lineHeight) || 24);
    return { shows: Math.round(bottom - top), needs: Math.floor(Math.min(r.height, lines)) - 1, onTop: !!at && (el.contains(at) || at.contains(el)) };
  });

for (const lang of ["en", "fr", "es"] as const)
  for (const state of ["calm", "quiet", "problem", "careful"] as const)
    for (const [group, sizes] of [["common", COMMON], ["short", SHORT]] as const)
      test(`${state}: words, pill and newest note, ${lang}, ${group} sizes`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width: 390, height: 844 });
        await seedSettings(page, { textStep: 0, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await routeChecks(page, sampleReply);
        await openScripted(page, { helper: SARAH });
        await say(page, SAMPLE_LINES[0]);
        await expect(page.getByTestId("note").first()).toBeAttached({ timeout: 10_000 });
        if (state === "careful") await say(page, SAMPLE_LINES[1]);
        if (state === "quiet" || state === "problem")
          await page.evaluate((s) => {
            const script = (window as unknown as { __myCallHelperScript: { hearing(s: string): void; problem(k: string): void } }).__myCallHelperScript;
            if (s === "quiet") script.hearing("quiet");
            else script.problem("d");
          }, state);
        const card = CARDS[state];
        await expect(page.getByTestId(card)).toBeVisible({ timeout: 10_000 });
        if (state === "careful") await expect(page.getByTestId("note")).toHaveCount(2);
        await page.evaluate(() => document.fonts.ready);
        for (const step of [0, 1, 2, 3, 4])
          for (const [width, height] of sizes) {
            const cell = `${state} ${lang} ${width}x${height} ${100 + step * 25}%`;
            await page.setViewportSize({ width, height });
            await page.evaluate((s) => {
              document.documentElement.dataset.textStep = String(s);
              document.querySelector("[data-listening-body]")!.scrollTop = 0;
              scrollTo(0, 0);
            }, step);
            await page.waitForTimeout(250);
            const m = await measure(page, card);
            expect.soft(m.hidden, `${cell}: no word is removed`).toEqual([]);
            expect.soft(m.sideways, `${cell}: no word is cut at the side`).toEqual([]);
            // The end mark lies on the card's last pixels, so within 4px of the edge either answer is right.
            if (Math.abs(m.past) <= 4 && m.label === MORE[lang]) m.below = true;
            const want = m.below ? MORE[lang] : !m.noteSeen ? NOTES[lang] : null;
            expect.soft(m.overButton, `${cell}: the pill lies over no button`).toBe(false);
            expect.soft(m.label, `${cell}: the pill says what is hidden`).toBe(want);
            if (state === "calm") expect.soft(m.stopOnScreen, `${cell}: Stop listening is on screen`).toBe(true);
            const labels = m.label ? await walk(page) : [];
            const end = await measure(page, card);
            expect.soft(end.label, `${cell}: pressing the pill gets to the end`).toBe(null);
            expect.soft(end.noteSeen, `${cell}: the pill leads to the newest note`).toBe(true);
            const note = await noteReach(page);
            expect.soft(note.shows, `${cell}: two lines of the newest note can be reached`).toBeGreaterThanOrEqual(note.needs);
            expect.soft(note.onTop, `${cell}: nothing lies over the note`).toBe(true);
            console.log("444", cell, m.fit, labels.join(", ") || "-", `${note.shows}/${note.needs}`);
          }
      });

// At 200% the live words (issue 465) leave the card short: "More below" comes first there.
test("calm at 390x844, 175%: no pill before the first note, Notes below with it, gone when it is scrolled to", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 3, contrast: "high" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await expect(page.getByTestId("tip-card")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("note")).toHaveCount(0);
  await expect(pillOf(page)).toHaveCount(0);
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").last()).toBeAttached({ timeout: 10_000 });
  await expect(pillOf(page)).toHaveText(NOTES.en);
  await page.getByTestId("note").last().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(pillOf(page)).toHaveCount(0);
});

test("STOP never says Notes below", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(pillOf(page)).toHaveText(MORE.en);
  await expect(page.getByText("Notes below")).toHaveCount(0);
});
