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

  test("partial words appear while spoken, then stay as finished rows, in order", async ({ page }) => {
    // Nothing heard yet: no strip.
    await expect(page.getByTestId("live-strip")).toHaveCount(0);
    const t0 = Date.now();
    await sayPartial(page, "Hi, this is Kevin");
    await expect(
      page.getByTestId("live-strip").getByTestId("transcript-text").filter({ hasText: "Hi, this is Kevin" }),
    ).toBeVisible({ timeout: 10_000 });
    // Words land within about a second or two of speech (issue #250).
    expect(Date.now() - t0).toBeLessThan(2000);
    await say(page, "Hi, this is Kevin from the phone company.");
    await sayPartial(page, "There is a problem");
    await expect(
      page.getByTestId("live-strip").getByTestId("transcript-text").filter({ hasText: "There is a problem" }),
    ).toBeVisible({ timeout: 10_000 });
    // Issue 281: the strip shows the last two segments as two rows, never one run-on line.
    const rows = page.getByTestId("live-strip").getByTestId("transcript-row");
    await expect(rows).toHaveCount(2);
    const lines = await rows.getByTestId("transcript-text").allInnerTexts();
    expect(lines.length).toBe(2);
    expect(lines[0]).toContain("Kevin from the phone company");
    expect(lines[1]).toContain("There is a problem");
  });

  test("the strip is the demo call's own log region", async ({ page }) => {
    await sayPartial(page, "Hello?");
    const strip = page.getByTestId("live-strip");
    await expect(strip).toBeVisible({ timeout: 10_000 });
    await expect(strip).toHaveAttribute("role", "log");
  });

  test("the strip sticks to its newest line when it overflows", async ({ page }) => {
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await sayPartial(
      page,
      "As a loyal customer you get a fifty dollar credit and I need you to confirm your full name and home address so I can update the account right now today",
    );
    const strip = page.getByTestId("live-strip");
    await expect(strip).toBeVisible({ timeout: 10_000 });
    const stuck = await strip.evaluate((el) => ({
      overflow: el.scrollHeight - el.clientHeight,
      atBottom: el.scrollTop + el.clientHeight >= el.scrollHeight - 2,
    }));
    expect(stuck.overflow).toBeGreaterThan(0);
    expect(stuck.atBottom).toBe(true);
  });

  test("V3: no date or Notes chip during a call; the live strip shows the words once", async ({ page }) => {
    await say(page, SAMPLE_LINES[0]);
    await sayPartial(page, "Still speaking right now");
    await expect(page.getByTestId("live-strip")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("date-chip")).toHaveCount(0);
    await expect(page.getByTestId("notes-chip")).toHaveCount(0);
    await expect(page.getByTestId("live-strip")).toContainText("Still speaking right now");
    // The word-for-word rows are still there for the saved call, but hidden on the live screen.
    await expect(page.getByTestId("full-text")).toBeHidden();
  });

  test("issue 281: the strip is two transcript rows in the exact row style, 1px top hairline", async ({ page }) => {
    await say(page, "Hello, this is Kevin.");
    await say(page, "I have a question about my bill.");
    await sayPartial(
      page,
      "As a loyal customer you get a fifty dollar credit and I need you to confirm your full name and home address so I can update the account right now today",
    );
    const strip = page.getByTestId("live-strip");
    await expect(strip).toBeVisible({ timeout: 10_000 });
    const m = await strip.evaluate((el) => {
      const outer = getComputedStyle(el.parentElement!);
      const rows = [...el.querySelectorAll<HTMLElement>('[data-testid="transcript-row"]')];
      const text = el.querySelector<HTMLElement>('[data-testid="transcript-text"]')!;
      const time = el.querySelector<HTMLElement>('[data-testid="transcript-time"]')!;
      const ts = getComputedStyle(text);
      const tm = getComputedStyle(time);
      return {
        rows: rows.length,
        borderTopWidth: outer.borderTopWidth,
        borderTopColor: outer.borderTopColor,
        bg: ts.backgroundColor,
        color: ts.color,
        weight: ts.fontWeight,
        fontSize: parseFloat(ts.fontSize),
        radius: ts.borderTopLeftRadius,
        timeFamily: tm.fontFamily.toLowerCase(),
        timeWeight: tm.fontWeight,
        timeSize: tm.fontSize,
        timeColor: tm.color,
        timeVariant: tm.fontVariantNumeric,
        timeWidth: time.getBoundingClientRect().width,
        overflow: el.scrollHeight - el.clientHeight,
      };
    });
    expect(m.rows).toBe(2);
    expect(m.borderTopWidth).toBe("1px");
    expect(m.borderTopColor).toBe("rgb(230, 231, 225)");
    expect(m.bg).toBe("rgb(241, 242, 237)");
    expect(m.color).toBe("rgb(19, 20, 15)");
    expect(m.weight).toBe("400");
    expect(m.fontSize).toBe(17);
    expect(m.radius).toBe("12px");
    expect(m.timeFamily).toContain("literata");
    expect(m.timeWeight).toBe("500");
    expect(m.timeSize).toBe("14px");
    expect(m.timeColor).toBe("rgb(74, 75, 70)");
    expect(m.timeVariant).toBe("tabular-nums");
    expect(m.timeWidth).toBe(40);
    expect(m.overflow).toBeGreaterThan(0);
  });

  test("designer ruling: strip is hidden under 400px wide at 175%+", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await sayPartial(page, "Hi, this is Kevin from the phone company");
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
    await expect(page.getByTestId("live-strip")).toBeHidden();
  });

  for (const height of [520, 560] as const) {
    test(`designer follow-up: strip is hidden on short landscape screens at 175%+ (1180x${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1180, height });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      await sayPartial(page, "Hi, this is Kevin from the phone company");
      await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
      await expect(page.getByTestId("live-strip")).toBeHidden();
      await expect(page.getByTestId("listen-live")).toBeHidden();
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
