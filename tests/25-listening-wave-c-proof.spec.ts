import { expect, test } from "./fixtures";
import { APP, proofPath, seedSettings } from "./helpers";
import {
  openScripted,
  routeChecks,
  sampleReply,
  SAMPLE_LINES,
  SAMPLE_NOTES,
  SARAH,
  say,
  type ReplyFor,
} from "./listening-script";

async function activeCallId(page: import("@playwright/test").Page): Promise<string> {
  const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  if (!id) throw new Error("no active call");
  return id;
}

async function storedCall(page: import("@playwright/test").Page, id: string) {
  return page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<unknown> } }).__myCallHelperDb;
    return db.getCall(callId);
  }, id);
}

test("reload mid-call keeps notes and text from storage", async ({ page }) => {
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible();
  const id = await activeCallId(page);
  await expect
    .poll(async () => ((await storedCall(page, id)) as { notes: string[] }).notes.length, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(2);

  await page.reload();
  await page.getByTestId("listening-pill").waitFor();
  await expect(page.getByTestId("note").first()).toBeVisible();
  await expect(page.getByTestId("note")).toHaveCount(2);
  expect(await activeCallId(page)).toBe(id);
});

test("after I hung up at a STOP raised again after a false alarm, the call is a Scam warning, not a false alarm", async ({ page }) => {
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH, reminder: true });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(650);
  await page.getByTestId("false-alarm").click();
  // Calm again. Slice 26 (decision B): the reminder is back and takes the status card's place.
  await expect(page.getByTestId("advice")).toHaveClass(/advice-ok/);
  await expect(page.getByTestId("recording-reminder")).toBeVisible();
  for (const line of ["Install AnyDesk again.", "Read me the code we just texted you."]) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  const id = await activeCallId(page);
  await page.waitForTimeout(650);
  await page.getByTestId("i-hung-up").click();
  // V4-5: the summary opens after a countdown, or at once.
  await page.getByTestId("after-open").click();
  await expect(page).toHaveURL(/\/call\?id=/);
  const call = (await storedCall(page, id)) as {
    verdict: string;
    falseAlarm: boolean;
    reasons: unknown[];
    notes: string[];
    fullText: string;
  };
  expect(call.verdict).toBe("stop");
  // Slice 19 (#85, SPEC R4): falseAlarm is true only if the level did not
  // rise again after the press. Here it rose to STOP again, so it is false.
  expect(call.falseAlarm).toBe(false);
  expect(call.fullText.length).toBeGreaterThan(20);
  expect(call.notes.length).toBeGreaterThan(0);
});

test("scripted listening never plays audio or uses speech synthesis", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __speakCount: number }).__speakCount = 0;
    const orig = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = (u) => {
      (window as unknown as { __speakCount: number }).__speakCount += 1;
      return orig(u);
    };
    (window as unknown as { __mediaStarts: number }).__mediaStarts = 0;
    for (const tag of ["audio", "video"] as const) {
      const proto = window[tag === "audio" ? "HTMLAudioElement" : "HTMLVideoElement"].prototype;
      const play = proto.play;
      proto.play = function (this: HTMLMediaElement, ...args: []) {
        (window as unknown as { __mediaStarts: number }).__mediaStarts += 1;
        return play.apply(this, args);
      };
    }
  });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES) await say(page, line);
  const counts = await page.evaluate(() => ({
    speak: (window as unknown as { __speakCount: number }).__speakCount ?? 0,
    media: (window as unknown as { __mediaStarts: number }).__mediaStarts ?? 0,
  }));
  expect(counts).toEqual({ speak: 0, media: 0 });
});

test("scrolling back to the end returns follow mode after the person scrolls up", async ({ page }) => {
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  const longNotes = Array.from({ length: 16 }, (_, i) => `Note ${i + 1}: ${"detail ".repeat(12)}`);
  const manyNotes: ReplyFor = () => ({
    level: "ok",
    notes: longNotes,
    reasons: [],
    highlight: null,
  });
  await routeChecks(page, manyNotes);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(longNotes.length);
  const scroll = page.getByTestId("note-scroll");
  await expect
    .poll(async () => scroll.evaluate((el) => el.scrollHeight > el.clientHeight + 8))
    .toBe(true);
  await scroll.focus();
  await page.keyboard.press("Home");
  // V5 dismisses the cue on scrolling; follow resumes on reaching the end.
  await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBe(0);
  await page.keyboard.press("End");
  await expect.poll(()=>scroll.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThanOrEqual(4);
  const newest = "A new note after returning to the end";
  longNotes.push(newest);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("note")).toHaveCount(longNotes.length);
  await expect(page.getByTestId("note").filter({ hasText: newest })).toBeInViewport({ ratio: 0.99 });
});

test("phone 360x780 100% calm: at least three full note lines are visible", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  const three: ReplyFor = () => ({
    level: "ok",
    notes: SAMPLE_NOTES.slice(0, 3),
    reasons: [],
    highlight: null,
  });
  await routeChecks(page, three);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(3);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const m = await page.evaluate(() => {
    const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
    const note = document.querySelector<HTMLElement>('[data-testid="note"]')!;
    const lineH = parseFloat(getComputedStyle(note).lineHeight);
    return { viewport: scroll.clientHeight, lineH };
  });
  // Packet §7 / PM: on phone calm 100% the notes panel keeps room for three full body lines.
  expect(m.viewport).toBeGreaterThanOrEqual(3 * m.lineH + 8 - 1);
  await page.screenshot({ path: proofPath("07c-phone-calm-three-notes.png") });
});