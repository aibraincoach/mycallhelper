import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SARAH, say, type ReplyFor } from "./listening-script";
import { callSegments } from "../lib/db";

// Issue 281: Everything said is one row per completed turn with its time, the same rows
// in the live "Said just now" strip and the live Everything said view. No speaker labels:
// the service gives no speaker field, so every row looks the same under one plain line.

test("callSegments: stored segments win; an old call is one row at 0:00; empty is no rows", () => {
  const segs = [
    { at: 5, text: "Hi, this is Kevin." },
    { at: 12, text: "Read me the code." },
  ];
  expect(callSegments({ segments: segs, fullText: "Hi, this is Kevin. Read me the code." })).toEqual(segs);
  expect(callSegments({ fullText: "They asked for a code." })).toEqual([{ at: 0, text: "They asked for a code." }]);
  expect(callSegments({ fullText: "   " })).toEqual([]);
});

async function seedCall(page: import("@playwright/test").Page, call: Record<string, unknown>) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (c) => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall(c);
  }, call);
}

test.describe("saved call Everything said", () => {
  test("rows, times, pause gaps, red wash on the quoted STOP line, and the plain voices line", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await seedCall(page, {
      id: "seg-saved",
      startTime: "2026-12-21T10:00:00.000Z",
      length: 120,
      title: 'Call from "the phone company"',
      about: ["Kevin called."],
      notes: [],
      fullText: "Hi, this is Kevin from the phone company. There is a problem with your account. Read me the code we just texted you.",
      segments: [
        { at: 5, text: "Hi, this is Kevin from the phone company." },
        { at: 10, text: "There is a problem with your account." },
        { at: 60, text: "Read me the code we just texted you." },
      ],
      verdict: "stop",
      reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account." }],
      todoStates: {},
      falseAlarm: false,
      hungUp: true,
    });
    await page.goto(`${APP}call?id=seg-saved`);
    await waitForHydration(page);
    await page.getByRole("tab", { name: "Everything said" }).click();
    const transcript = page.getByTestId("saved-full-text");
    await expect(transcript).toBeVisible();

    // One row per segment, in order, with its time in the 40px gutter.
    const rows = transcript.getByTestId("transcript-row");
    await expect(rows).toHaveCount(3);
    expect(await transcript.getByTestId("transcript-time").allInnerTexts()).toEqual(["0:05", "0:10", "1:00"]);
    expect(await transcript.getByTestId("transcript-text").allInnerTexts()).toEqual([
      "Hi, this is Kevin from the phone company.",
      "There is a problem with your account.",
      "Read me the code we just texted you.",
    ]);

    // No speaker names or labels anywhere in the rows.
    for (const label of ["Kevin:", "You:", "Speaker 1", "Caller:"]) await expect(transcript).not.toContainText(label);

    // The plain line above the rows.
    const voices = transcript.getByTestId("transcript-voices");
    await expect(voices).toHaveText("I can't tell voices apart on a speakerphone, so I don't say who said what.");
    expect(await voices.evaluate((el) => ({ size: getComputedStyle(el).fontSize, color: getComputedStyle(el).color }))).toEqual({
      size: "15px",
      color: "rgb(74, 75, 70)",
    });

    // Row style: time gutter Literata 500 14px muted tabular; text box list tint, radius 12,
    // padding 10px 14px, Atkinson 17px/1.45 ink.
    const style = await transcript.evaluate((el) => {
      const rowEls = [...el.querySelectorAll<HTMLElement>('[data-testid="transcript-row"]')];
      const time = getComputedStyle(rowEls[0].querySelector<HTMLElement>('[data-testid="transcript-time"]')!);
      const box = getComputedStyle(rowEls[0].querySelector<HTMLElement>('[data-testid="transcript-text"]')!);
      const quoteBox = getComputedStyle(rowEls[2].querySelector<HTMLElement>('[data-testid="transcript-text"]')!);
      return {
        timeWidth: rowEls[0].querySelector<HTMLElement>('[data-testid="transcript-time"]')!.getBoundingClientRect().width,
        timeFamily: time.fontFamily.toLowerCase(),
        timeWeight: time.fontWeight,
        timeSize: time.fontSize,
        timeColor: time.color,
        timeVariant: time.fontVariantNumeric,
        timeAlign: time.textAlign,
        boxBg: box.backgroundColor,
        boxColor: box.color,
        boxFamily: box.fontFamily.toLowerCase(),
        boxSize: box.fontSize,
        boxLine: parseFloat(box.lineHeight) / parseFloat(box.fontSize),
        boxWeight: box.fontWeight,
        boxRadius: box.borderTopLeftRadius,
        boxPadding: `${box.paddingTop} ${box.paddingRight} ${box.paddingBottom} ${box.paddingLeft}`,
        quoteBg: quoteBox.backgroundColor,
        quoteWeight: quoteBox.fontWeight,
        gap12: rowEls[1].getBoundingClientRect().top - rowEls[0].getBoundingClientRect().bottom,
        gap23: rowEls[2].getBoundingClientRect().top - rowEls[1].getBoundingClientRect().bottom,
      };
    });
    expect(style.timeWidth).toBe(40);
    expect(style.timeFamily).toContain("literata");
    expect(style.timeWeight).toBe("500");
    expect(style.timeSize).toBe("14px");
    expect(style.timeColor).toBe("rgb(74, 75, 70)");
    expect(style.timeVariant).toBe("tabular-nums");
    expect(style.timeAlign).toBe("right");
    expect(style.boxBg).toBe("rgb(241, 242, 237)");
    expect(style.boxColor).toBe("rgb(19, 20, 15)");
    expect(style.boxFamily).toContain("atkinson");
    expect(style.boxSize).toBe("17px");
    expect(style.boxLine).toBeCloseTo(1.45, 2);
    expect(style.boxWeight).toBe("400");
    expect(style.boxRadius).toBe("12px");
    expect(style.boxPadding).toBe("10px 14px 10px 14px");
    expect(style.gap12).toBeCloseTo(8, 1);
    expect(style.gap23).toBeCloseTo(20, 1);
    // The quoted STOP line: red wash and bold.
    expect(style.quoteBg).toBe("rgb(251, 227, 223)");
    expect(style.quoteWeight).toBe("700");
    await expect(rows.nth(0)).toHaveAttribute("data-quoted", "false");
    await expect(rows.nth(2)).toHaveAttribute("data-quoted", "true");
  });

  test("an old call with no segments shows fullText as one row at 0:00", async ({ page }) => {
    await seedCall(page, {
      id: "seg-old",
      startTime: "2026-12-21T10:00:00.000Z",
      length: 60,
      title: "Old call",
      about: ["A call."],
      notes: [],
      fullText: "They asked for a code.",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
    await page.goto(`${APP}call?id=seg-old`);
    await waitForHydration(page);
    await page.getByRole("tab", { name: "Everything said" }).click();
    const transcript = page.getByTestId("saved-full-text");
    await expect(transcript.getByTestId("transcript-row")).toHaveCount(1);
    await expect(transcript.getByTestId("transcript-time")).toHaveText("0:00");
    await expect(transcript.getByTestId("transcript-text")).toHaveText("They asked for a code.");
  });

  test("Summary and Everything said are a segmented control: tinted track, active white pill, 15px 700", async ({ page }) => {
    await seedCall(page, {
      id: "seg-tabs",
      startTime: "2026-12-21T10:00:00.000Z",
      length: 60,
      title: "Tabs call",
      about: ["A call."],
      notes: [],
      fullText: "Hello.",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
    await page.goto(`${APP}call?id=seg-tabs`);
    await waitForHydration(page);
    const tabs = page.getByRole("tablist");
    const summary = page.getByRole("tab", { name: "Summary" });
    const all = page.getByRole("tab", { name: "Everything said" });
    const m = await tabs.evaluate((el) => {
      const track = getComputedStyle(el);
      const active = getComputedStyle(el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!);
      const other = getComputedStyle(el.querySelector<HTMLElement>('[role="tab"][aria-selected="false"]')!);
      return {
        bg: track.backgroundColor,
        padding: track.paddingTop,
        radius: track.borderTopLeftRadius,
        activeBg: active.backgroundColor,
        activeShadow: active.boxShadow,
        activeSize: active.fontSize,
        activeWeight: active.fontWeight,
        activeRadius: active.borderTopLeftRadius,
        otherBg: other.backgroundColor,
        otherSize: other.fontSize,
        otherWeight: other.fontWeight,
      };
    });
    expect(m.bg).toBe("rgb(236, 237, 231)");
    expect(m.padding).toBe("4px");
    expect(m.radius).toBe("999px");
    expect(m.activeBg).toBe("rgb(255, 255, 255)");
    expect(m.activeShadow).not.toBe("none");
    expect(m.activeSize).toBe("15px");
    expect(m.activeWeight).toBe("700");
    expect(m.activeRadius).toBe("999px");
    expect(m.otherBg).toBe("rgba(0, 0, 0, 0)");
    expect(m.otherSize).toBe("15px");
    expect(m.otherWeight).toBe("700");
    await expect(summary).toHaveAttribute("aria-selected", "true");
    await all.click();
    await expect(all).toHaveAttribute("aria-selected", "true");
  });
});

test("a scripted call of 6 turns: 6 saved rows with 6 times, last two in the live strip, rows in the live Everything said view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const base = new Date("2026-12-21T10:00:00.000Z").getTime();
  await page.clock.install({ time: new Date(base) });
  const reply: ReplyFor = () => ({ level: "ok", notes: ["A note."] });
  await routeChecks(page, reply);
  await openScripted(page, { helper: SARAH });
  const lines = [
    "Hello, who is this?",
    "This is the phone company.",
    "What do you need?",
    "Your account will be closed.",
    "I will call back.",
    "Please read the code.",
  ];
  for (let i = 0; i < lines.length; i += 1) {
    await page.clock.setFixedTime(new Date(base + i * 7000));
    await say(page, lines[i]);
    // Let the completed turn land before the next one.
    await expect
      .poll(async () => (await page.getByTestId("full-text").getByTestId("transcript-text").allTextContents()).length)
      .toBe(i + 1);
  }
  // The live strip shows the last two segments as two rows in the same style.
  const stripRows = page.getByTestId("live-strip").getByTestId("transcript-row");
  await expect(stripRows).toHaveCount(2);
  expect(await page.getByTestId("live-strip").getByTestId("transcript-text").allInnerTexts()).toEqual([
    lines[4],
    lines[5],
  ]);

  // The live Everything said view uses the same rows, oldest first, newest at the bottom.
  await page.getByTestId("notes-chip").click();
  const liveAll = page.getByTestId("full-text");
  await expect(liveAll).toBeVisible();
  await expect(liveAll.getByTestId("transcript-row")).toHaveCount(6);
  expect(await liveAll.getByTestId("transcript-text").allInnerTexts()).toEqual(lines);
  const times = await liveAll.getByTestId("transcript-time").allInnerTexts();
  expect(times).toHaveLength(6);
  for (const t of times) expect(t).toMatch(/^\d{1,2}:\d{2}$/);
  expect(times[0]).toBe("0:00");
  const order = await liveAll.evaluate((el) => {
    const rows = [...el.querySelectorAll<HTMLElement>('[data-testid="transcript-row"]')];
    return {
      lastBottom: rows[rows.length - 1].getBoundingClientRect().bottom,
      scrollBottom: el.closest<HTMLElement>('[data-testid="note-scroll"]')!.getBoundingClientRect().bottom,
      mask: getComputedStyle(el.closest<HTMLElement>('[data-testid="note-scroll"]')!).maskImage,
    };
  });
  expect(order.lastBottom).toBeLessThanOrEqual(order.scrollBottom + 1);
  expect(order.mask).toContain("64px");

  // Stop listening: the saved call keeps the same 6 rows with 6 times, and the record keeps
  // one segment per turn in order.
  const stored = await page.evaluate(async () => {
    const id = sessionStorage.getItem("mch.activeCall");
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<unknown> } }).__myCallHelperDb;
    return id ? await db.getCall(id) : null;
  });
  expect((stored as { segments: Array<{ at: number; text: string }> }).segments).toHaveLength(6);
  expect((stored as { segments: Array<{ at: number; text: string }> }).segments.map((s) => s.text)).toEqual(lines);
  const ats = (stored as { segments: Array<{ at: number }> }).segments.map((s) => s.at);
  expect(ats[0]).toBe(0);
  for (let i = 1; i < ats.length; i += 1) expect(ats[i]).toBeGreaterThanOrEqual(ats[i - 1]);
  // Row spacing is 8px, or 20px where a pause of 6s or more separates two turns.
  const margins = await liveAll.evaluate((el) =>
    [...el.querySelectorAll<HTMLElement>('[data-testid="transcript-row"]')].map((r) => getComputedStyle(r).marginTop),
  );
  for (let i = 1; i < margins.length; i += 1) expect(["8px", "20px"]).toContain(margins[i]);

  await page.getByTestId("stop-listening").click();
  await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("tab", { name: "Everything said" }).click();
  const saved = page.getByTestId("saved-full-text");
  await expect(saved.getByTestId("transcript-row")).toHaveCount(6);
  expect(await saved.getByTestId("transcript-time").allInnerTexts()).toEqual(times);
  expect(await saved.getByTestId("transcript-text").allInnerTexts()).toEqual(lines);
  // Notes tab unchanged: the Summary tab still shows the summary sections, not the rows.
  await page.getByRole("tab", { name: "Summary" }).click();
  await expect(page.getByTestId("saved-full-text")).toHaveCount(0);
  await expect(page.getByTestId("verdict-card")).toBeVisible();
});
