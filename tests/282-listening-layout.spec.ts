import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say, type ReplyFor } from "./listening-script";

// Issue 282 items 2 and 3: the Listening screen on a phone (notes start right under the
// title block, 16px gap, newest kept in view when they overflow) and on a laptop (one
// centred 720px column, the phone's one hang-up line in 17px muted instead of the 4-bullet
// list, notes from the top, "Said just now" as transcript rows, bottom bar stays).

const calm: ReplyFor = (text) => ({
  level: "ok",
  notes: text.includes(SAMPLE_LINES[1]) ? ["A note."] : ["A note."],
  reasons: [],
  highlight: null,
});

const manyNotes: ReplyFor = () => ({
  level: "ok",
  notes: Array.from({ length: 16 }, (_, i) => `Note ${i + 1}: the caller talked about the appointment on Friday.`),
  reasons: [],
  highlight: null,
});

async function layoutGap(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden";
    };
    const prevVisible = (el: Element | null): Element | null => {
      let p = el?.previousElementSibling ?? null;
      while (p && !visible(p)) p = p.previousElementSibling;
      return p;
    };
    const notes = document.querySelector<HTMLElement>('[data-testid="notes"]')!;
    const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
    const head = document.querySelector<HTMLElement>('[data-testid="listen-head"]')!;
    let before = prevVisible(notes);
    if (!before) before = prevVisible(notes.closest("[data-listening-body]"));
    const note = document.querySelector<HTMLElement>('[data-testid="note"]');
    return {
      gap: notes.getBoundingClientRect().top - (before?.getBoundingClientRect().bottom ?? head.getBoundingClientRect().bottom),
      justify: getComputedStyle(scroll).justifyContent,
      mask: getComputedStyle(scroll).maskImage,
      scrollTop: scroll.scrollTop,
      scrollHeight: scroll.scrollHeight,
      clientHeight: scroll.clientHeight,
      noteTop: note ? note.getBoundingClientRect().top - scroll.getBoundingClientRect().top : null,
      noteStyle: note
        ? {
            size: getComputedStyle(note).fontSize,
            weight: getComputedStyle(note).fontWeight,
            color: getComputedStyle(note).color,
          }
        : null,
      noteBottom: note ? note.getBoundingClientRect().bottom : null,
      scrollBottom: scroll.getBoundingClientRect().bottom,
      head: head.getBoundingClientRect().toJSON(),
      body: notes.closest("[data-listening-body], [data-listening-body]")!.getBoundingClientRect().toJSON(),
    };
  });
}

test.describe("issue 282 item 2: Listening phone 390x844", () => {
  test("notes stack from the top right under the title block, 16px gap, no empty middle", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, calm);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await layoutGap(page);
    expect(["flex-start", "flow-start"]).toContain(m.justify);
    expect(m.gap).toBeGreaterThanOrEqual(15);
    expect(m.gap).toBeLessThanOrEqual(17);
    // The single note sits at the top of the note area, not pushed to the bottom.
    expect(m.noteTop).toBeLessThanOrEqual(12);
    expect(m.noteBottom!).toBeLessThan(m.scrollBottom - 50);
    // The newest note is the hero and is never faded: no mask at the top with no older notes.
    expect(m.noteStyle).toEqual({ size: "21px", weight: "700", color: "rgb(19, 20, 15)" });
    expect(m.mask).toBe("none");
  });

  test("once the notes reach the Said just now strip, the newest stays in view by scrolling to the bottom", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, manyNotes);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(16);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await layoutGap(page);
    expect(["flex-start", "flow-start"]).toContain(m.justify);
    expect(m.scrollHeight).toBeGreaterThan(m.clientHeight + 20);
    expect(m.scrollTop + m.clientHeight).toBeGreaterThanOrEqual(m.scrollHeight - 4);
    const last = await page.getByTestId("note").last().boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(m.scrollBottom + 1);
    // Once older notes are above, only the top edge fades (64px); the newest stays the hero.
    expect(m.mask).toContain("64px");
    expect(m.noteStyle).toEqual({ size: "21px", weight: "700", color: "rgb(19, 20, 15)" });
    const older = await page.getByTestId("note").first().evaluate((el) => {
      const cs = getComputedStyle(el);
      return { size: cs.fontSize, weight: cs.fontWeight, color: cs.color };
    });
    expect(older).toEqual({ size: "18px", weight: "400", color: "rgb(74, 75, 70)" });
  });
});

test.describe("issue 282 item 3: Listening laptop 1440x900", () => {
  test("one centred 720px column, the phone's one hang-up line, notes from the top, transcript rows in the strip, bottom bar stays", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, calm);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(() => {
      const head = document.querySelector<HTMLElement>('[data-testid="listen-head"]')!.getBoundingClientRect();
      const body = document.querySelector<HTMLElement>('[data-listening-body]')!.getBoundingClientRect();
      const rule = document.querySelector<HTMLElement>('[data-testid="hangup-rule"]')!;
      const title = document.querySelector<HTMLElement>(".listen-title")!.getBoundingClientRect();
      const chips = document.querySelector<HTMLElement>(".listen-chips")!.getBoundingClientRect();
      const notes = document.querySelector<HTMLElement>('[data-testid="notes"]')!.getBoundingClientRect();
      const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
      const note = document.querySelector<HTMLElement>('[data-testid="note"]')!;
      const rs = getComputedStyle(rule);
      const rr = rule.getBoundingClientRect();
      const stripRows = [...document.querySelectorAll<HTMLElement>('[data-testid="live-strip"] [data-testid="transcript-row"]')];
      const stripText = stripRows[0]?.querySelector<HTMLElement>('[data-testid="transcript-text"]');
      const stripTime = stripRows[0]?.querySelector<HTMLElement>('[data-testid="transcript-time"]');
      const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]');
      const label = document.querySelector<HTMLElement>(".live-label");
      return {
        titleText: document.querySelector<HTMLElement>(".listen-title")!.innerText.trim(),
        labelSize: label ? getComputedStyle(label).fontSize : null,
        noteStyle: {
          size: getComputedStyle(note).fontSize,
          weight: getComputedStyle(note).fontWeight,
          color: getComputedStyle(note).color,
        },
        vw: window.innerWidth,
        vh: window.innerHeight,
        headWidth: head.width,
        headCenter: (head.left + head.right) / 2,
        bodyWidth: body.width,
        bodyCenter: (body.left + body.right) / 2,
        ruleText: rule.innerText.replace(/\s+/g, " ").trim(),
        ruleSize: rs.fontSize,
        ruleColor: rs.color,
        ruleLines: rr.height / parseFloat(rs.lineHeight),
        ruleVisible: rr.width > 0 && rr.height > 0,
        order: { titleBottom: title.bottom, ruleTop: rr.top, ruleBottom: rr.bottom, chipsTop: chips.top, chipsBottom: chips.bottom, notesTop: notes.top },
        justify: getComputedStyle(scroll).justifyContent,
        noteTop: note.getBoundingClientRect().top - scroll.getBoundingClientRect().top,
        stripRows: stripRows.length,
        stripTexts: [...document.querySelectorAll<HTMLElement>('[data-testid="live-strip"] [data-testid="transcript-text"]')].map((e) => e.innerText),
        stripBg: stripText ? getComputedStyle(stripText).backgroundColor : null,
        stripFont: stripText ? getComputedStyle(stripText).fontSize : null,
        stripTimeWidth: stripTime ? stripTime.getBoundingClientRect().width : null,
        barVisible: !!bar && bar.getBoundingClientRect().height > 0,
        pageScroll: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    // Issue 282 audit item 2: the live title is "Listening" when the caller is not known.
    expect(m.titleText).toBe("Listening");
    // Hero note: Atkinson 700 24px ink on laptop; the Said just now label is 15px.
    expect(m.noteStyle).toEqual({ size: "24px", weight: "700", color: "rgb(19, 20, 15)" });
    expect(m.labelSize).toBe("15px");
    expect(m.headWidth).toBeLessThanOrEqual(720.5);
    expect(Math.abs(m.headCenter - m.vw / 2)).toBeLessThanOrEqual(2);
    expect(m.bodyWidth).toBeLessThanOrEqual(720.5);
    expect(Math.abs(m.bodyCenter - m.vw / 2)).toBeLessThanOrEqual(2);
    // The phone's one line replaces the 4-bullet list: exact words, 17px muted, one line.
    expect(m.ruleVisible).toBe(true);
    expect(m.ruleText).toBe("Hang up if they ask for a code, a password, a card number, gift cards, or your screen.");
    expect(m.ruleSize).toBe("17px");
    expect(m.ruleColor).toBe("rgb(74, 75, 70)");
    expect(m.ruleLines).toBeLessThan(1.5);
    await expect(page.getByTestId("reference-card")).toHaveCount(0);
    // Title, then the rule, then the date and Notes chips, then the notes from the top.
    expect(m.order.ruleTop).toBeGreaterThanOrEqual(m.order.titleBottom - 0.5);
    expect(m.order.chipsTop).toBeGreaterThanOrEqual(m.order.ruleBottom - 0.5);
    expect(m.order.notesTop).toBeGreaterThanOrEqual(m.order.chipsBottom);
    expect(["flex-start", "flow-start"]).toContain(m.justify);
    expect(m.noteTop).toBeLessThanOrEqual(12);
    // "Said just now" uses the issue 281 rows (two rows, time gutter + list-tint box).
    expect(m.stripRows).toBe(2);
    expect(m.stripTexts).toEqual([SAMPLE_LINES[0], SAMPLE_LINES[1]]);
    expect(m.stripBg).toBe("rgb(241, 242, 237)");
    expect(m.stripFont).toBe("17px");
    expect(m.stripTimeWidth).toBe(40);
    expect(m.barVisible).toBe(true);
    expect(m.pageScroll).toBeLessThanOrEqual(1);
  });

  test("laptop 1440x900 at 200% still fits one screen with the 720px column", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, calm);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
      const head = document.querySelector<HTMLElement>('[data-testid="listen-head"]')!.getBoundingClientRect();
      return {
        fits: root.dataset.fits,
        pageScroll: document.documentElement.scrollHeight - window.innerHeight,
        headWidth: head.width,
        headCenter: (head.left + head.right) / 2,
        vw: window.innerWidth,
      };
    });
    expect(m.fits).toBe("true");
    expect(m.pageScroll).toBeLessThanOrEqual(1);
    expect(m.headWidth).toBeLessThanOrEqual(720.5);
    expect(Math.abs(m.headCenter - m.vw / 2)).toBeLessThanOrEqual(2);
  });
});
