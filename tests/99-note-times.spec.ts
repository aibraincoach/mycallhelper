import { expect, test } from "./fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";
import { formatNoteTime } from "../lib/listening/top-bar-store";

test("note time format: no leading zero on minutes, hours past an hour", () => {
  expect(formatNoteTime(0)).toBe("0:00");
  expect(formatNoteTime(42)).toBe("0:42");
  expect(formatNoteTime(252)).toBe("4:12");
  expect(formatNoteTime(725)).toBe("12:05");
  expect(formatNoteTime(3725)).toBe("1:02:05");
});

// Issue 242: each note shows the time it appeared (mm:ss from the call start), and the call
// record keeps the same elapsed seconds aligned with its notes.
test("note timestamps: notes show mm:ss and the call record keeps them", async ({ page }) => {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: null });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);
  await expect(page.getByTestId("note-time").first()).toHaveText(/^\d{1,2}:\d{2}$/);
  const listeningTimes = await page.evaluate(() => {
    const read = (sel: string) => {
      const el = document.querySelector<HTMLElement>(sel)!;
      const cs = getComputedStyle(el);
      return { family: cs.fontFamily.toLowerCase(), weight: cs.fontWeight, variant: cs.fontVariantNumeric };
    };
    return {
      noteTime: read('[data-testid="note-time"]'),
      pill: read('[data-testid="listening-pill"]'),
      dateChip: read('[data-testid="date-chip"]'),
    };
  });
  // Issue 278: note times and timers use Literata 500 tabular-nums; body digits use Inter Digits + Atkinson.
  for (const name of ["noteTime", "pill"] as const) {
    const style = listeningTimes[name];
    expect(style.family, `${name}: Literata`).toContain("literata");
    expect(style.weight, `${name}: weight 500`).toBe("500");
    expect(style.family, `${name}: not a mono face`).not.toContain("mono");
    expect(style.variant, `${name}: tabular figures`).toBe("tabular-nums");
  }
  expect(listeningTimes.dateChip.family, "dateChip: Inter Digits + Atkinson").toContain("inter digits");
  expect(listeningTimes.dateChip.family, "dateChip: Atkinson").toContain("atkinson");
  expect(listeningTimes.dateChip.family, "dateChip: not a mono face").not.toContain("mono");
  expect(listeningTimes.dateChip.variant, "dateChip: tabular figures").toBe("tabular-nums");

  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("note")).toHaveCount(2);
  const times = await page.getByTestId("note-time").allInnerTexts();
  expect(times).toHaveLength(2);
  for (const t of times) expect(t).toMatch(/^\d{1,2}:\d{2}$/);

  const stored = await page.evaluate(async () => {
    const id = sessionStorage.getItem("mch.activeCall");
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ notes: string[]; noteTimes?: number[] } | undefined> } }).__myCallHelperDb;
    return id ? ((await db.getCall(id)) ?? null) : null;
  });
  expect(stored?.notes).toHaveLength(2);
  expect(stored?.noteTimes).toHaveLength(2);
  for (const n of stored!.noteTimes!) expect(typeof n === "number" && n >= 0).toBe(true);
});
