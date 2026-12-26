import { expect, test } from "./fixtures";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, type ReplyFor } from "./listening-script";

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
    const notesEls = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')];
    const note = notesEls[notesEls.length - 1];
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
    expect(m.noteStyle).toEqual({ size: "18px", weight: "700", color: "rgb(26, 26, 23)" }); // V4 notes
    // Issue 465: whole above the live words, so nothing has to point to it.
    const strip = await page.getByTestId("live-strip").boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(strip!.y + 1);
    await expect(page.locator('[data-testid="more-below"][data-shown="true"]')).toHaveCount(0);
    const older = await page.getByTestId("note").first().evaluate((el) => {
      const cs = getComputedStyle(el);
      return { size: cs.fontSize, weight: cs.fontWeight, color: cs.color };
    });
    expect(older).toEqual({ size: "18px", weight: "400", color: "rgb(26, 26, 23)" });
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
        order: { titleBottom: title.bottom, ruleTop: rr.top, ruleBottom: rr.bottom, notesTop: notes.top },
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
    // V3 item 2: the date and Notes chips are gone during a call; the notes follow the rule.
    await expect(page.getByTestId("date-chip")).toHaveCount(0);
    await expect(page.getByTestId("notes-chip")).toHaveCount(0);
    expect(m.order.ruleTop).toBeGreaterThanOrEqual(m.order.titleBottom - 0.5);
    expect(m.order.notesTop).toBeGreaterThanOrEqual(m.order.ruleBottom - 0.5);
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
        cardEnd: root.querySelector(".v4-card")!.getBoundingClientRect().bottom,
        strip: root.querySelector('[data-testid="live-strip"]')!.getBoundingClientRect().top,
        cardWhole: root.dataset.barFit,
        pageScroll: document.documentElement.scrollHeight - window.innerHeight,
        headWidth: head.width,
        headCenter: (head.left + head.right) / 2,
        vw: window.innerWidth,
      };
    });
    // The card is whole. The live words (issue 465) leave the newest note too little room here, so
    // "Notes below" says so, and pressing it brings the whole note above them.
    expect(m.cardWhole).toBe("fits");
    expect(m.cardEnd).toBeLessThanOrEqual(m.strip);
    const room = () => page.getByTestId("note").last().evaluate((el) => document.querySelector('[data-testid="live-strip"]')!.getBoundingClientRect().top - el.getBoundingClientRect().bottom);
    const pill = page.locator('[data-testid="more-below"][data-shown="true"] button');
    expect(await room(), "the note does not fit").toBeLessThan(0);
    await expect(pill).toHaveText("Notes below ↓");
    await expect(pill).toBeVisible();
    await page.screenshot({ path: proofPath("282-laptop-200-notes-below.png") });
    await pill.click();
    await expect.poll(room, "the whole note above the live words").toBeGreaterThanOrEqual(-1);
    await expect(pill).toHaveCount(0);
    expect(await page.getByTestId("note").last().evaluate((el) => el.getBoundingClientRect().top - document.querySelector("[data-listening-body]")!.getBoundingClientRect().top), "from its first line").toBeGreaterThanOrEqual(0);
    expect(m.pageScroll).toBeLessThanOrEqual(1);
    expect(m.headWidth).toBeLessThanOrEqual(720.5);
    expect(Math.abs(m.headCenter - m.vw / 2)).toBeLessThanOrEqual(2);
  });
});

test.describe("V3 item 2: Say this first never returns after I said it", () => {
  test("once pressed, the card stays gone through Be careful, STOP and a false alarm", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH, reminder: true });
    await say(page, SAMPLE_LINES[0]);
    const reminder = page.getByTestId("recording-reminder");
    await expect(reminder).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "I said it" }).click();
    await expect(reminder).toHaveCount(0);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(reminder).toHaveCount(0);
    for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(reminder).toHaveCount(0);
    await page.getByTestId("false-alarm").click();
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "ok", { timeout: 10_000 });
    await expect(reminder).toHaveCount(0);
  });
});

test.describe("V3 item 3: Be careful is the calm card, never full-screen amber", () => {
  for (const view of [
    { name: "laptop", width: 1440, height: 900 },
    { name: "phone", width: 390, height: 844 },
  ] as const) {
    test(`${view.name}: card colours, 6px edge, radius 16, Atkinson 800 30/36 heading, why and 19px bold to-do`, async ({ page }) => {
      await page.setViewportSize({ width: view.width, height: view.height });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await routeChecks(page, () => ({
        level: "careful",
        notes: ["Says my account will be cut off today."],
        reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }],
        highlight: 0,
      }));
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[1]);
      await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const m = await page.evaluate(() => {
        const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
        const card = document.querySelector<HTMLElement>('[data-testid="status-careful"]')!;
        const title = card.querySelector<HTMLElement>(".careful-title")!;
        const quote = card.querySelector<HTMLElement>(".reason-quote")!;
        const why = card.querySelector<HTMLElement>(".reason-why")!;
        const todo = card.querySelector<HTMLElement>(".what-to-do")!;
        const cs = (el: Element) => getComputedStyle(el);
        const barStatus = document.querySelector<HTMLElement>('[data-testid="bar-status"]');
        return {
          rootBg: cs(root).backgroundColor,
          bodyBg: cs(document.body).backgroundColor,
          card: {
            bg: cs(card).backgroundColor,
            edgeColor: cs(card).borderLeftColor,
            edgeWidth: cs(card).borderLeftWidth,
            radius: cs(card).borderTopLeftRadius,
          },
          title: {
            family: cs(title).fontFamily.toLowerCase(),
            size: cs(title).fontSize,
            lineHeight: cs(title).lineHeight,
            weight: cs(title).fontWeight,
            color: cs(title).color,
          },
          quote: { text: quote.innerText.replace(/\s+/g, " ").trim(), color: cs(quote).color },
          why: { text: why.innerText.trim(), color: cs(why).color },
          todo: { text: todo.innerText.replace(/\s+/g, " ").trim(), size: cs(todo).fontSize, weight: cs(todo).fontWeight },
          barStatus: barStatus ? barStatus.innerText.replace(/\s+/g, " ").trim() : null,
          pageScroll: document.documentElement.scrollHeight - window.innerHeight,
        };
      });
      // Never full-screen amber: the page stays white and only the card is pale amber.
      expect(m.rootBg).toBe("rgb(255, 255, 255)");
      expect(m.bodyBg).toBe("rgb(255, 255, 255)");
      expect(m.card).toEqual({ bg: "rgb(253, 243, 220)", edgeColor: "rgb(178, 107, 0)", edgeWidth: "6px", radius: "16px" });
      expect(m.title.family).toContain("atkinson");
      const wide = view.width >= 700;
      expect(m.title).toMatchObject({ size: wide ? "36px" : "30px", lineHeight: wide ? "43.2px" : "36px", weight: "800", color: "rgb(107, 65, 0)" });
      expect(m.quote.text).toBe('They said: “it will be cut off today”');
      expect(m.why).toEqual({ text: "Real companies don't rush you like this.", color: "rgb(74, 75, 70)" });
      expect(m.todo).toEqual({
        text: "Don't give out any information. Ask who they are and say you'll call back.",
        size: "19px",
        weight: "700",
      });
      expect(m.barStatus).toBe("Be careful");
      expect(m.pageScroll).toBeLessThanOrEqual(1);
    });
  }
});
