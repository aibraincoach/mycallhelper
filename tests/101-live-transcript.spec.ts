import { expect, test } from "./fixtures";
import { APP, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, sayPartial, type ReplyFor } from "./listening-script";

// Slice 250 (#250): the words as they are heard land on the listening screen
// itself, line by line, newest at the bottom. Scripted source on the demo
// entry (the demo call with scripted words, so no paid calls): partial words
// appear while the turn is still being spoken, then stay as finished lines.

test.describe("live transcript strip", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
    await page.getByTestId("listening-pill").waitFor({ timeout: 30_000 });
    await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
  });

  test("finished words appear as notes, in order, none lost", async ({ page }) => {
    // V4-1 (issue 318) retired the live strip: the words heard live show up as
    // notes instead. Same promise: everything heard lands, in order, none lost.
    await expect(page.getByTestId("note")).toHaveCount(0);
    await say(page, "Hi, this is Kevin from the phone company.");
    await say(page, "There is a problem with my bill.");
    const notes = page.getByTestId("note");
    await expect(notes).toHaveCount(2, { timeout: 10_000 });
    const lines = await notes.allInnerTexts();
    expect(lines.length).toBe(2);
    expect(lines[0]).toContain("Kevin from the phone company");
    expect(lines[1]).toContain("There is a problem");
  });

  test("the notes are the demo call's own log region", async ({ page }) => {
    await say(page, "Hello?");
    const notes = page.getByTestId("notes");
    await expect(notes).toBeVisible({ timeout: 10_000 });
    await expect(notes).toContainText("Hello?");
  });

  test("the notes stick to the newest line when they overflow", async ({ page }) => {
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await sayPartial(
      page,
      "As a loyal customer you get a fifty dollar credit and I need you to confirm your full name and home address so I can update the account right now today",
    );
    const scroll = page.getByTestId("note-scroll");
    await expect(page.getByTestId("note")).toHaveCount(2, { timeout: 10_000 });
    const stuck = await scroll.evaluate((el) => ({
      overflow: el.scrollHeight - el.clientHeight,
      atBottom: el.scrollTop + el.clientHeight >= el.scrollHeight - 2,
    }));
    expect(stuck.overflow).toBeGreaterThan(0);
    expect(stuck.atBottom).toBe(true);
  });

  test("V3: no date or Notes chip during a call; the words show once, as a note", async ({ page }) => {
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("date-chip")).toHaveCount(0);
    await expect(page.getByTestId("notes-chip")).toHaveCount(0);
    // V4-1 retired the strip: the heard words show once, as a note.
    const notes = page.getByTestId("note");
    await expect(notes).toHaveCount(1, { timeout: 10_000 });
    await expect(notes.first()).toContainText(SAMPLE_LINES[0]);
    // The word-for-word rows are still there for the saved call, but hidden on the live screen.
    await expect(page.getByTestId("full-text")).toBeHidden();
  });

  test("issue 281: two finished segments are two notes in order, never one run-on line", async ({ page }) => {
    await say(page, "Hello, this is Kevin.");
    await say(page, "I have a question about my bill.");
    // V4-1 retired the strip's exact row style with it: the same promise now is
    // two notes, in order. Note styling itself is proven in the squint suites.
    const notes = page.getByTestId("note");
    await expect(notes).toHaveCount(2, { timeout: 10_000 });
    const lines = await notes.allInnerTexts();
    expect(lines.length).toBe(2);
    expect(lines[0]).toContain("Hello, this is Kevin");
    expect(lines[1]).toContain("question about my bill");
  });

  test("designer ruling: under 400px at 175%+ the words still arrive as a note", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    // V4-1 retired the strip, so there is nothing to hide: the promise is that no
    // word is lost at large text. The finished segment lands as a note.
    await say(page, "Hi, this is Kevin from the phone company.");
    const notes = page.getByTestId("note");
    await expect(notes).toHaveCount(1, { timeout: 10_000 });
    await expect(notes.first()).toContainText("Kevin from the phone company");
    await expect(page.getByTestId("live-strip")).toHaveCount(0);
  });

  for (const height of [520, 560] as const) {
    test(`designer follow-up: words still arrive as a note on short landscape screens at 175%+ (1180x${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1180, height });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      await say(page, "Hi, this is Kevin from the phone company.");
      await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
      await expect(page.getByTestId("note").first()).toContainText("Kevin from the phone company");
      await expect(page.getByTestId("live-strip")).toHaveCount(0);
      await expect(page.getByTestId("listen-live")).toHaveCount(0);
    });
  }

  for (const cell of [
    { id: "phone 100%", width: 360, height: 780, step: 0 },
    { id: "phone 200%", width: 360, height: 780, step: 4 },
    { id: "laptop 100%", width: 1280, height: 800, step: 0 },
  ] as const) {
    test(`long transcript: the page stays one viewport high, only the notes scroll, Stop and status stay on screen (${cell.id})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: cell.width, height: cell.height });
      await seedSettings(page, { textStep: cell.step, contrast: "normal" });
      const longReply: ReplyFor = (text) => {
        const n = Math.min(10, Math.max(1, Number((text.match(/(\d+)\.$/) ?? ["", "1"])[1])));
        return {
          level: "ok",
          notes: Array.from({ length: n }, (_, i) => `Note ${i + 1}: the caller talked about the appointment on Friday morning at the clinic.`),
        };
      };
      await routeChecks(page, longReply);
      await openScripted(page, { helper: SARAH });
      const neutral = "We are calling about your appointment on Friday morning at the clinic on Main Street.";
      for (let i = 0; i < 10; i += 1) await say(page, `${neutral} ${i + 1}.`);
      await expect(page.getByTestId("note")).toHaveCount(10, { timeout: 15_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const m = await page.evaluate(() => {
        const visible = (el: Element | null) => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5;
        };
        const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
        const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
        const status = document.querySelector<HTMLElement>('[data-testid="recording-reminder"], [data-testid="status-ok"]');
        return {
          page: document.documentElement.scrollHeight,
          vh: window.innerHeight,
          rootClipped: root.scrollHeight > root.clientHeight + 1,
          innerScrolls: scroll.scrollHeight > scroll.clientHeight + 1,
          stopOnScreen: visible(document.querySelector('[data-testid="stop-listening"]')),
          statusOnScreen: visible(status),
          stopCount: [...document.querySelectorAll<HTMLElement>('[data-testid="stop-listening"]')].filter(visible).length,
        };
      });
      expect(m.page, "page height equals the viewport").toBeLessThanOrEqual(m.vh + 1);
      expect(m.rootClipped, "the listening root never grows").toBe(false);
      expect(m.innerScrolls, "the notes area scrolls inside itself").toBe(true);
      expect(m.stopOnScreen, "Stop is always on screen").toBe(true);
      expect(m.stopCount).toBe(1);
      expect(m.statusOnScreen, "the status card is always on screen").toBe(true);
    });
  }

  test("phone 200%: live speech re-fits, newest note stays fully visible", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, "Hello?");
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await sayPartial(
      page,
      "Hi, this is Kevin from Public Mobile billing calling about your account being cut off today unless you pay right now",
    );
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
      const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
      const note = document.querySelector<HTMLElement>('[data-testid="note"]')!;
      const sr = scroll.getBoundingClientRect();
      const nr = note.getBoundingClientRect();
      return {
        fits: root.dataset.fits,
        visibleNotePx: Math.max(0, Math.min(nr.bottom, sr.bottom) - Math.max(nr.top, sr.top)),
        noteLineH: parseFloat(getComputedStyle(note).lineHeight),
      };
    });
    expect(m.fits).toBe("true");
    expect(m.visibleNotePx).toBeGreaterThanOrEqual(m.noteLineH + 7);
  });
});
