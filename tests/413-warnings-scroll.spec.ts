import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { FACTS } from "@/lib/facts/facts";
import { en } from "@/lib/i18n/en";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, sampleReply, say } from "./listening-script";

// Issue 413: STOP is there at once. And the designer's one rule (components/useBarFit.ts): every
// word of a warning fits above the bar, or the words scroll and "More below" shows, at every size.

/** The longest fact a warning can show (issue 326): the tallest Be careful card. */
const LONGEST = FACTS.reduce((a, b) => (b.says.length > a.says.length ? b : a));
const withFact = (text: string) => {
  const reply = sampleReply(text);
  if (reply.level !== "careful") return reply;
  const { id, sourceName, sourceUrl, checkedOn } = LONGEST;
  return { ...reply, reasons: (reply.reasons ?? []).map((x) => ({ ...x, why: LONGEST.says, fact: { id, sourceName, sourceUrl, checkedOn } })) };
};

// "More below" only: once the whole card shows, the same pill may read "Notes below" (issue 444).
const pill = (page: Page) => page.locator('[data-testid="more-below"]:not([data-kind="notes"]) button');

async function open(page: Page, width: number, height: number, textStep: 0 | 1 | 2 | 3 | 4, fact = false): Promise<void> {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep, contrast: "normal" });
  await routeChecks(page, fact ? withFact : sampleReply);
  await openScripted(page, { helper: SARAH });
}

async function upTo(page: Page, level: "careful" | "stop", from = 0): Promise<void> {
  for (let i = from; i < (level === "careful" ? 2 : 5); i += 1) await say(page, SAMPLE_LINES[i]);
  await expect(page.getByTestId(`status-${level}`)).toBeVisible();
  if (level === "stop") await expect(page.getByTestId("stop-quote")).toBeVisible();
}

const px = (page: Page, sel: string): Promise<number> =>
  page.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

test("STOP does not fade in; Be careful still does", async ({ page }) => {
  await open(page, 390, 844, 0);
  await upTo(page, "careful");
  expect(await page.getByTestId("status-careful").evaluate((e) => getComputedStyle(e).animationName)).toBe("v4-fade");
  await upTo(page, "stop", 2);
  expect(
    await page.getByTestId("status-stop").evaluate((e) => [getComputedStyle(e).animationName, getComputedStyle(e).opacity]),
  ).toEqual(["none", "1"]);
});

for (const [width, height] of [
  [360, 640],
  [320, 568],
] as const) {
  for (const textStep of [3, 4] as const) {
    test(`both warnings can be read to the end, ${width}x${height} at ${100 + textStep * 25}%`, async ({ page }) => {
      await open(page, width, height, textStep, true);
      for (const level of ["careful", "stop"] as const) {
        await upTo(page, level, level === "careful" ? 0 : 2);
        const head = level === "careful" ? ".v4-careful-head" : ".v4-stop-word";
        await expect(page.locator(head)).toBeInViewport({ ratio: 0.99 });
        await expect(pill(page), "part of the card is hidden").toBeVisible();
        for (let i = 0; i < 6 && (await pill(page).isVisible()); i += 1) {
          await pill(page).click();
          await page.waitForTimeout(300);
        }
        await expect(pill(page), "gone at the end of the card").toBeHidden();
        await expect(page.locator(".v4-card-end")).toBeInViewport();
      }
      // The notes follow the card and never lie under it.
      const gap = await page.evaluate(
        () =>
          document.querySelector(".notes")!.getBoundingClientRect().top -
          document.querySelector('[data-testid="status-stop"]')!.getBoundingClientRect().bottom,
      );
      expect(gap, "the card ends above the notes").toBeGreaterThanOrEqual(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
}

/** The top edge of every line of the card, and the part of the screen where words can be read. */
const readable = (page: Page, level: "careful" | "stop") =>
  page.evaluate((id) => {
    const tops: number[] = [];
    const bottoms: number[] = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(document.querySelector(`[data-testid="${id}"]`)!, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects())
        if (r.width > 2) {
          tops.push(r.top);
          bottoms.push(r.bottom);
        }
    }
    const unpinned = document.querySelector<HTMLElement>(".listening")!.dataset.barFit === "unpinned";
    const from = document.querySelector(unpinned ? '[data-testid="top-bar"]' : "[data-listening-body]")!.getBoundingClientRect();
    const more = document.querySelector('[data-testid="more-below"][data-shown="true"]:not([data-kind="notes"]) button');
    return { tops, bottoms, from: unpinned ? from.bottom : from.top, pillTop: more?.getBoundingClientRect().top ?? null };
  }, `status-${level}`);

for (const [level, width, height, textStep] of [
  ["careful", 320, 568, 4],
  ["stop", 320, 568, 4],
  ["stop", 360, 640, 2],
  ["stop", 844, 390, 4],
] as const) {
  test(`one press never scrolls past hidden words: ${level}, ${width}x${height} at ${100 + textStep * 25}%`, async ({ page }) => {
    await open(page, width, height, textStep, true);
    await upTo(page, level);
    await expect(pill(page)).toBeVisible();
    let presses = 0;
    for (; presses < 8; presses += 1) {
      const before = await readable(page, level);
      if (before.pillTop === null) break;
      const hidden = before.bottoms.flatMap((y, i) => (y > before.pillTop! ? [i] : []));
      await pill(page).click();
      await page.waitForTimeout(300);
      const after = await readable(page, level);
      for (const i of hidden) expect(after.tops[i], `line ${i} was hidden and is still ahead`).toBeGreaterThanOrEqual(after.from - 1);
    }
    expect(presses, "the pill was pressed, and the end was reached").toBeGreaterThan(0);
    await expect(pill(page)).toBeHidden();
  });
}

test("no pill when the whole Be careful card already shows", async ({ page }) => {
  await open(page, 390, 844, 1); // at 360x640, 175% the live words (issue 465) leave it a line short
  await upTo(page, "careful");
  await expect(page.locator(".v4-card-end")).toBeInViewport();
  await expect(pill(page)).toBeHidden();
});

test("choosing another text size measures again, with no resize", async ({ page }) => {
  await open(page, 412, 732, 0, true);
  await upTo(page, "stop");
  const fit = () => page.getByTestId("listening").evaluate((e) => e.dataset.barFit);
  const settle = async (step: number) => {
    await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
    await page.waitForTimeout(200);
    const chosen = await fit();
    // A resize there and back measures afresh: the choice was already right.
    await page.setViewportSize({ width: 413, height: 732 });
    await page.setViewportSize({ width: 412, height: 732 });
    await page.waitForTimeout(200);
    expect(await fit(), `at step ${step}`).toBe(chosen);
    return chosen;
  };
  expect(await fit()).toBe("fits");
  const larger = [await settle(3), await settle(4)];
  expect(larger).not.toContain("fits");
  expect(await settle(0)).toBe("fits");
});

test("a jump past the end of the card hides the pill", async ({ page }) => {
  await open(page, 320, 568, 4);
  await upTo(page, "stop");
  await expect(pill(page)).toBeVisible();
  await page.evaluate(() => document.querySelector("[data-listening-body]")!.scrollTo(0, 1e6));
  await expect(pill(page)).toBeHidden();
});

for (const level of ["careful", "stop", "problem", "quiet"] as const) {
  test(`nothing in the ${level} card is hidden without the pill, at any size`, async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, 390, 844, 0, true);
    if (level === "problem") {
      await say(page, SAMPLE_LINES[0]);
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("d"));
      await expect(page.getByTestId("problem-d")).toBeVisible();
    } else if (level === "quiet") {
      await say(page, SAMPLE_LINES[0]);
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"));
      await expect(page.getByTestId("status-quiet")).toBeVisible();
    } else await upTo(page, level);
    // Every word, at every size: nothing is dropped or shortened to make the card fit.
    const words =
      level === "careful"
        ? ["Don't give out any information. Please ask who they are and say you'll call back.", "They said:", LONGEST.says]
        : level === "stop"
          ? ["Hang up now.", "Read me the code we just texted you", "Your notes are still below.", "I emailed Sarah", "This is a false alarm"]
          : level === "quiet"
            ? [en.listening.quietCard.title, en.listening.quietCard.fix, en.listening.quietCard.why, en.help.moreHelp]
            : ["hang up and call back", "Try again"];
    const id = level === "problem" ? "problem-d" : level === "quiet" ? "status-quiet" : `status-${level}`;
    const seen = new Set<string>();
    for (const step of [0, 1, 2, 3, 4]) {
      await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
      for (const [width, height] of [
        [320, 568],
        [360, 640],
        [390, 844],
        [412, 732],
        [844, 390],
        [768, 1024],
        [1151, 691],
        [1366, 480],
      ] as const) {
        const cell = `${width}x${height} ${100 + step * 25}%`;
        await page.setViewportSize({ width, height });
        await page.evaluate(() => {
          scrollTo(0, 0);
          document.querySelector("[data-listening-body]")!.scrollTop = 0;
        });
        await page.waitForTimeout(250);
        const text = (await page.getByTestId(id).evaluate((e) => (e as HTMLElement).innerText)).replace(/\s+/g, " ").replace(/’/g, "'");
        for (const w of words) expect(text.toLowerCase(), `${cell}: the card keeps every word`).toContain(w.replace(/’/g, "'").toLowerCase());
        const m = await page.evaluate((id) => {
          const card = document.querySelector(`[data-testid="${id}"]`)!;
          // Short windows have no bar on Be careful: Stop is in the top bar there.
          const under = [...document.querySelectorAll('[data-testid="live-strip"], [data-testid="listen-bar"]')].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0);
          const bar = under.length ? new DOMRect(0, under[0].top, 1, under[under.length - 1].bottom - under[0].top) : new DOMRect(0, innerHeight, 1, 0);
          const more = document.querySelector('[data-testid="more-below"][data-shown="true"]:not([data-kind="notes"]) button');
          const fit = document.querySelector<HTMLElement>(".listening")!.dataset.barFit!;
          const body = document.querySelector("[data-listening-body]")!.getBoundingClientRect();
          const top = fit === "unpinned" ? 0 : body.top;
          const range = document.createRange();
          const ends: number[] = [];
          const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            range.selectNodeContents(n);
            for (const r of range.getClientRects()) if (r.width > 2) ends.push(r.bottom);
          }
          for (const b of card.querySelectorAll("button")) ends.push(b.getBoundingClientRect().bottom);
          const fade = document.querySelector('[data-testid="more-below"]')?.getBoundingClientRect();
          const box = card.getBoundingClientRect();
          const limit = more ? more.getBoundingClientRect().top : bar.top;
          const lines = ends.filter((y) => y > top && y <= limit + 1).sort((a, b) => a - b);
          return {
            fit,
            pill: !!more,
            over: Math.max(...ends) - Math.min(bar.top, innerHeight),
            lines: lines.filter((y, i) => i === 0 || y - lines[i - 1] > 8).length,
            barIn: bar.bottom <= innerHeight + 1,
            offCard: fade ? Math.max(Math.abs(fade.left - box.left), Math.abs(fade.right - box.right)) : 0,
            sideways: document.documentElement.scrollWidth - innerWidth,
          };
        }, id);
        seen.add(m.fit);
        if (m.fit === "unpinned") expect(m.pill, `${cell}: the pill until the bar shows`).toBe(!m.barIn);
        else {
          expect(m.barIn, `${cell}: the bar is on screen`).toBe(true);
          if (m.over > 1) expect(m.pill, `${cell}: ${m.over}px of words are hidden, so the pill shows`).toBe(true);
          // A line's box ends a few pixels below its letters.
          if (m.over < -4) expect(m.pill, `${cell}: everything shows, so no More below`).toBe(false);
        }
        if (m.fit === "pinned") expect(m.lines, `${cell}: three lines above the pill`).toBeGreaterThanOrEqual(3);
        expect(m.offCard, `${cell}: the fade is as wide as the card`).toBeLessThanOrEqual(1);
        expect(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
      }
    }
    expect(seen.has("fits") && seen.has("pinned"), [...seen].join()).toBe(true);
  });
}

for (const level of ["careful", "stop"] as const)
  for (const v of [{ w: 320, h: 568, step: 4 }, { w: 360, h: 640, step: 4 }, { w: 360, h: 640, step: 0 }, { w: 844, h: 390, step: 2 }] as const)
    test(`"I can't hear the call right now" is never hidden without the pill: ${level} ${v.w}x${v.h} ${100 + v.step * 25}%`, async ({ page }) => {
      await open(page, v.w, v.h, v.step);
      await upTo(page, level);
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
      const again = page.getByTestId("not-hearing-try-again");
      await expect(again).toBeAttached();
      const more = page.getByTestId("more-below").locator("button");
      const clear = () =>
        again.evaluate((b) => {
          const bar = document.querySelector('[data-testid="listen-bar"]')?.getBoundingClientRect();
          const r = b.getBoundingClientRect();
          const end = bar && bar.top >= r.top ? Math.min(bar.top, window.innerHeight) : window.innerHeight;
          return r.top >= 0 && r.bottom <= end + 1;
        });
      await expect.poll(async () => (await clear()) || (await more.isVisible())).toBe(true);
      for (let i = 0; i < 12 && (await more.isVisible()); i += 1) {
        await more.click();
        await page.waitForTimeout(300);
      }
      await again.scrollIntoViewIfNeeded();
      expect(await clear()).toBe(true);
    });

for (const card of ["tip-card", "status-careful", "status-stop", "problem-d"] as const) {
  test(`a phone on its side: no empty space under the words, ${card}`, async ({ page }) => {
    await open(page, 844, 390, 0);
    if (card === "status-careful") await upTo(page, "careful");
    else if (card === "status-stop") await upTo(page, "stop");
    else await say(page, SAMPLE_LINES[0]);
    if (card === "problem-d")
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("d"));
    await expect(page.getByTestId(card)).toBeVisible();
    for (const step of [0, 2, 4]) {
      await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
      await page.waitForTimeout(250);
      const empty = await page.getByTestId(card).evaluate((el) => {
        const range = document.createRange();
        let end = 0;
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) if (r.width > 2) end = Math.max(end, r.bottom);
        }
        for (const b of el.querySelectorAll("button")) end = Math.max(end, b.getBoundingClientRect().bottom);
        return el.getBoundingClientRect().bottom - end;
      });
      expect(empty, `at ${100 + step * 25}%`).toBeLessThanOrEqual(32);
    }
  });
}

// Designer, PR 439: during STOP "I hung up" stays in reach on a phone on its side. The bar un-pins
// only where fewer than three lines would really show; words side by side are one line. From 175%
// the card's words hold their 150% size, which makes the room.
test("a phone on its side: I hung up stays pinned on STOP at every text size", async ({ page }) => {
  await open(page, 844, 390, 0);
  await upTo(page, "stop");
  await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah");
  let held: number[] = [];
  for (const step of [0, 1, 2, 3, 4]) {
    await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
    await expect(page.locator('[data-testid="more-below"][data-shown="true"] button')).toBeAttached();
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => {
      const more = document.querySelector('[data-testid="more-below"][data-shown="true"] button')!.getBoundingClientRect();
      const range = document.createRange();
      const rows: DOMRect[] = [];
      const walker = document.createTreeWalker(document.querySelector('[data-testid="status-stop"]')!, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        range.selectNodeContents(n);
        for (const r of range.getClientRects())
          if (r.width > 1 && r.bottom <= more.top + 1 && !rows.some((o) => Math.min(o.bottom, r.bottom) - Math.max(o.top, r.top) > Math.min(o.height, r.height) / 2)) rows.push(r);
      }
      const button = document.querySelector('[data-testid="i-hung-up"]')!.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="listen-bar"]')!.getBoundingClientRect();
      return { fit: document.querySelector<HTMLElement>(".listening")!.dataset.barFit, rows: rows.length, button: button.bottom, buttonTop: button.top, bar: bar.height, moreBottom: more.bottom };
    });
    const at = `at ${100 + step * 25}%`;
    expect(m.fit, at).toBe("pinned");
    expect(m.rows, `${at}: lines above the pill`).toBeGreaterThanOrEqual(3);
    expect(m.button, `${at}: the whole button shows`).toBeLessThanOrEqual(390);
    expect(m.buttonTop, `${at}: the pill is clear of it`).toBeGreaterThanOrEqual(m.moreBottom);
    expect(m.bar, `${at}: the bar`).toBeLessThanOrEqual(74);
    const sizes: number[] = [];
    for (const s of [".v4-stop-word", ".v4-stop-hangup", ".v4-stop-quote-label", ".v4-stop-quote-text", ".v4-stop-why", '[data-testid="stop-email-status"]', ".v4-stop-false"]) sizes.push(await px(page, s));
    if (step === 2) held = sizes;
    if (step > 2) expect(sizes, `${at}: the 150% sizes`).toEqual(held);
  }
});

test("a laptop window 480px tall: I hung up stays pinned on STOP at every text size", async ({ page }) => {
  await open(page, 1366, 480, 0);
  await upTo(page, "stop");
  for (const step of [0, 1, 2, 3, 4]) {
    await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
    await page.waitForTimeout(250);
    expect(await page.getByTestId("listening").evaluate((e) => e.dataset.barFit), `at ${100 + step * 25}%`).not.toBe("unpinned");
    expect(await page.getByTestId("i-hung-up").evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(480);
  }
});

test("no words get smaller past 150%, headings included", async ({ page }) => {
  await open(page, 360, 640, 2);
  await upTo(page, "stop");
  await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah");
  const heads = [".v4-stop-word", ".v4-stop-hangup"];
  const words = [".v4-stop-quote-text", ".v4-stop-why", ".v4-stop-quote-label", ".v4-stop-false", '[data-testid="stop-email-status"]'];
  const at = () => Promise.all(words.map((s) => px(page, s)));
  const before = await at();
  expect(await Promise.all(heads.map((s) => px(page, s)))).toEqual([69, 34.5]);
  for (const step of ["3", "4"]) {
    await page.evaluate((s) => (document.documentElement.dataset.textStep = s), step);
    (await at()).forEach((size, i) => expect(size, `${words[i]} at step ${step}`).toBeGreaterThanOrEqual(before[i] - 0.1));
    expect(await Promise.all(heads.map((s) => px(page, s))), `headings at step ${step}`).toEqual([69, 34.5]);
    const [quote, ...rest] = await at();
    for (const size of rest) expect(size, "never larger than the quote").toBeLessThanOrEqual(quote);
  }
});

test("Be careful grows from 150% to its 40px cap", async ({ page }) => {
  await open(page, 360, 640, 2);
  await upTo(page, "careful");
  expect(await px(page, ".v4-careful-head")).toBe(40);
  for (const step of ["3", "4"]) {
    await page.evaluate((s) => (document.documentElement.dataset.textStep = s), step);
    expect(await px(page, ".v4-careful-head"), `at step ${step}`).toBe(40);
  }
});
