import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { sampleReply, SAMPLE_LINES, SAMPLE_NOTES, type ReplyFor } from "./listening-script";
import {
  endMic,
  fakeCounts,
  hear,
  installFakeCall,
  muteMic,
  openRealListening,
  pcCount,
  routeFakeCall,
  setConnection,
  setHidden,
  waitConnected,
} from "./73-real-path";

// Slice 48 (issue 144): the interruption cases on the real listening path.
// lib/listening/listen.ts and lib/transcription/session.ts run for real here;
// only the microphone, the WebRTC connection and our routes are faked
// (tests/73-real-path.ts). No paid call: OpenAI and Fireworks are blocked, the
// realtime calls URL and /api/check are answered locally.
//
// The mic-stopped state is read here from the screen's data-mic attribute; problem f's
// card, its pill and its Try again are proven in tests/95-mic-stopped.spec.ts.
//
// Where a problem shows (slice 48 PLAN, PM ruling 3, following slice 47): "a card at
// calm, the pill during Be careful and STOP". So at Be careful these tests read the
// pill's data-problem (and expect no card); the cases that press Try again run in calm,
// where the card and its button are.

/** sampleReply's levels with one note per sample line heard before STOP. */
const growingReply: ReplyFor = (text) => {
  const reply = sampleReply(text);
  if (reply.level === "stop") return reply;
  const heard = SAMPLE_LINES.filter((line) => text.includes(line)).length;
  return { ...reply, notes: SAMPLE_NOTES.slice(0, Math.max(1, heard)) };
};

const anyProblem = (page: Page) => page.locator('[data-testid^="problem-"]');
const pill = (page: Page) => page.getByTestId("listening-pill");
const pillProblem = (page: Page) => pill(page).getAttribute("data-problem");
const activeCallId = (page: Page) => page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
const storedNotes = (page: Page, id: string) =>
  page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ notes: string[] } | undefined> } }).__myCallHelperDb;
    return (await db.getCall(callId))?.notes ?? [];
  }, id);

/** Be careful on screen, two notes shown and saved; returns the call id. */
async function toCareful(page: Page): Promise<string> {
  await hear(page, SAMPLE_LINES[0]);
  await hear(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("note")).toHaveCount(2);
  const id = (await activeCallId(page))!;
  await expect.poll(() => storedNotes(page, id), { timeout: 10_000 }).toHaveLength(2);
  return id;
}

/** Calm on screen, one note shown and saved; returns the call id. */
async function toCalm(page: Page): Promise<string> {
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
  await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "ok");
  const id = (await activeCallId(page))!;
  await expect.poll(() => storedNotes(page, id), { timeout: 10_000 }).toHaveLength(1);
  return id;
}

/** Milliseconds until `ready()` is true, polled every 100 ms, or null after `capMs`. */
async function msUntil(ready: () => Promise<boolean>, capMs: number): Promise<number | null> {
  const start = Date.now();
  while (Date.now() - start < capMs) {
    if (await ready()) return Date.now() - start;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

test.use({
  viewport: { width: 390, height: 844 },
  // The 5xx check case answers /api/check with 500 on purpose; the browser logs it.
  allowedConsoleErrors: [/status of 500|ERR_INTERNET_DISCONNECTED|Failed to fetch/],
});

test.describe("issue 144: the real path is under test", () => {
  test("the harness: listen.ts and session.ts run (one secret, one SDP offer, the fake mic), and heard lines become notes", async ({ page }) => {
    await installFakeCall(page);
    const log = await routeFakeCall(page, growingReply);
    await openRealListening(page);
    expect(log.secrets).toBe(1);
    expect(log.offers).toBe(1);
    expect((await fakeCounts(page)).gum).toBe(1);
    await toCareful(page);
    await expect(anyProblem(page)).toHaveCount(0);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-mic", "on");
  });
});

test.describe("issue 144 case 5: network switch (Wi-Fi to mobile data)", () => {
  test("5a a drop that recovers within 3 s shows nothing; notes and level unchanged", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    const id = await toCareful(page);

    await setConnection(page, "disconnected");
    await page.waitForTimeout(2_000);
    await expect(anyProblem(page)).toHaveCount(0);
    await setConnection(page, "connected");
    // Past the 3 s mark from the drop: the grace timer was cancelled, nothing shows.
    await page.waitForTimeout(2_500);
    await expect(anyProblem(page)).toHaveCount(0);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await hear(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(3, { timeout: 10_000 });
    expect(await activeCallId(page)).toBe(id);
  });

  test("5a/5b a drop still down after 3 s shows c (not d) within 10 s; back to connected, c clears by itself", async ({ page }) => {
    await installFakeCall(page);
    const log = await routeFakeCall(page, growingReply);
    await openRealListening(page);
    const id = await toCareful(page);

    await setConnection(page, "disconnected");
    // Be careful: the pill shows the problem; no card (the plan rule above).
    const toldMs = await msUntil(async () => (await pillProblem(page)) === "c", 10_000);
    expect(toldMs, "c within 10 s of the drop").not.toBeNull();
    expect(toldMs!, "not before the 3 s grace").toBeGreaterThanOrEqual(2_900);
    await expect(pill(page)).toHaveAttribute("data-problem", "c");
    await expect(anyProblem(page)).toHaveCount(0);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(page.getByTestId("note")).toHaveCount(2);

    await setConnection(page, "connected");
    await expect(pill(page)).not.toHaveAttribute("data-problem", /./, { timeout: 5_000 });
    await expect(anyProblem(page)).toHaveCount(0);
    // The same session carried on: no new secret, no new connection.
    expect(log.secrets).toBe(1);
    expect(await pcCount(page)).toBe(1);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await hear(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(3, { timeout: 10_000 });
    expect(await activeCallId(page)).toBe(id);
  });

  test("5c failed straight from connected shows d at once; Try again starts a new session on the same call, notes and level kept", async ({ page }) => {
    await installFakeCall(page);
    const log = await routeFakeCall(page, growingReply);
    await openRealListening(page);
    // Calm: the card and its Try again (the plan rule above).
    const id = await toCalm(page);

    await setConnection(page, "failed");
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 1_000 });
    await expect(pill(page)).toHaveAttribute("data-problem", "d");
    await page.waitForTimeout(650);
    await page.getByTestId("listening-try-again").click();
    await waitConnected(page, 2);
    await expect(anyProblem(page)).toHaveCount(0);
    expect(log.secrets).toBe(2);
    expect(await activeCallId(page)).toBe(id);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "ok");
    await expect(page.getByTestId("note")).toHaveCount(1);
    await hear(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(2, { timeout: 10_000 });
  });

  test("5c at Be careful: failed straight from connected shows d on the pill at once, no card; level and notes kept", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    const id = await toCareful(page);

    await setConnection(page, "failed");
    await expect(pill(page)).toHaveAttribute("data-problem", "d", { timeout: 1_000 });
    await expect(anyProblem(page)).toHaveCount(0);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(page.getByTestId("note")).toHaveCount(2);
    expect(await activeCallId(page)).toBe(id);
  });

  test("5c a drop that ends in failed stays c (a lost connection), and Try again carries on", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    // Calm: the card and its Try again (the plan rule above).
    const id = await toCalm(page);

    await setConnection(page, "disconnected");
    await expect(page.getByTestId("problem-c")).toBeVisible({ timeout: 10_000 });
    await setConnection(page, "failed");
    await page.waitForTimeout(300);
    await expect(page.getByTestId("problem-c")).toBeVisible();
    await expect(page.getByTestId("problem-d")).toHaveCount(0);
    await page.waitForTimeout(650);
    await page.getByTestId("listening-try-again").click();
    await waitConnected(page, 2);
    await expect(anyProblem(page)).toHaveCount(0);
    expect(await activeCallId(page)).toBe(id);
    await expect(page.getByTestId("note")).toHaveCount(1);
  });

  test("5d offline for 2 s: nothing shows", async ({ page, context }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    await toCareful(page);

    await context.setOffline(true);
    await setConnection(page, "disconnected");
    await page.waitForTimeout(2_000);
    await expect(anyProblem(page)).toHaveCount(0);
    await context.setOffline(false);
    await setConnection(page, "connected");
    await page.waitForTimeout(2_500);
    await expect(anyProblem(page)).toHaveCount(0);
    await hear(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(3, { timeout: 10_000 });
  });

  test("5d offline for more than 3 s: c within 10 s; online again, c clears by itself on the same call", async ({ page, context }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    const id = await toCareful(page);

    // The browser's offline event alone (the connection has not noticed yet).
    await context.setOffline(true);
    // Be careful: the pill shows the problem; no card (the plan rule above).
    const toldMs = await msUntil(async () => (await pillProblem(page)) === "c", 10_000);
    expect(toldMs, "c within 10 s of going offline").not.toBeNull();
    expect(toldMs!).toBeGreaterThanOrEqual(2_900);
    await expect(anyProblem(page)).toHaveCount(0);
    await context.setOffline(false);
    await expect(pill(page)).not.toHaveAttribute("data-problem", /./, { timeout: 5_000 });
    await expect(anyProblem(page)).toHaveCount(0);
    expect(await activeCallId(page)).toBe(id);
    await expect(page.getByTestId("note")).toHaveCount(2);
    await hear(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(3, { timeout: 10_000 });
  });

  test("a 5xx on the check is still d (a failure on our side), the connection untouched", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply, { checkStatus: 500 });
    await openRealListening(page);
    await hear(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 40_000 });
    await expect(page.getByTestId("problem-c")).toHaveCount(0);
  });
});

test.describe("issue 144 case 4: background and lock", () => {
  test("4a back from the background: the session's audio is resumed, listening carries on, no problem", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    const id = await toCareful(page);

    await setHidden(page, true);
    await page.waitForTimeout(500);
    const before = (await fakeCounts(page)).resumes;
    await setHidden(page, false);
    await expect.poll(async () => (await fakeCounts(page)).resumes).toBeGreaterThan(before);
    await expect(anyProblem(page)).toHaveCount(0);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-mic", "on");
    await hear(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(3, { timeout: 10_000 });
    expect(await activeCallId(page)).toBe(id);
  });

  test("4b the phone ends the microphone track: the mic-stopped state (f) is raised within 10 s; notes kept, same call", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    const id = await toCareful(page);

    await setHidden(page, true);
    await endMic(page);
    await setHidden(page, false);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-mic", "stopped", { timeout: 10_000 });
    expect(await activeCallId(page)).toBe(id);
    await expect(page.getByTestId("note")).toHaveCount(2);
    expect(await storedNotes(page, id)).toHaveLength(2);
  });

  test("4b a mute while hidden that is still there after the page is back: f within 10 s of the return", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    await toCareful(page);

    await setHidden(page, true);
    await muteMic(page, true);
    await setHidden(page, false);
    const ms = await msUntil(async () => (await page.getByTestId("listening").getAttribute("data-mic")) === "stopped", 10_000);
    expect(ms, "f within 10 s of the page coming back").not.toBeNull();
    await expect(page.getByTestId("note")).toHaveCount(2);
  });

  test("4c a mute while hidden that lifts on return, or a mute while visible: no f", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    await toCareful(page);

    await setHidden(page, true);
    await muteMic(page, true);
    await setHidden(page, false);
    await muteMic(page, false);
    await muteMic(page, true); // a temporary OS mute while visible
    await page.waitForTimeout(4_000);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-mic", "on");
    await expect(anyProblem(page)).toHaveCount(0);
  });

  test("4d no wake lock API: the tip shows once across two calls, and the audio still resumes on return", async ({ page }) => {
    await installFakeCall(page, { wakeLock: false });
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    await expect(page.getByTestId("wake-tip")).toBeVisible();
    const first = await activeCallId(page);
    const before = (await fakeCounts(page)).resumes;
    await setHidden(page, true);
    await setHidden(page, false);
    await expect.poll(async () => (await fakeCounts(page)).resumes).toBeGreaterThan(before);

    // A second call (the first one is no longer the active one).
    await page.evaluate(() => sessionStorage.removeItem("mch.activeCall"));
    await openRealListening(page);
    expect(await activeCallId(page)).not.toBe(first);
    await page.waitForTimeout(500);
    await expect(page.getByTestId("wake-tip")).toHaveCount(0);
  });
});

test.describe("issue 144 case 6: a listening tab reopened days later", () => {
  test("6a a tab left on /listening for 3 days, then woken: c, nothing stuck; Try again uses a fresh session token on the same call", async ({ page }) => {
    await page.clock.install();
    await installFakeCall(page);
    const log = await routeFakeCall(page, growingReply);
    await openRealListening(page);
    // Calm: the card and its Try again (the plan rule above).
    const id = await toCalm(page);
    const firstToken = log.checkTokens.at(-1);
    expect(firstToken).toBeTruthy();

    // The phone sleeps with the tab in the background; the connection drops and dies.
    await setHidden(page, true);
    await setConnection(page, "disconnected");
    // Slice 37 Part B (issue 225): a session ends itself at 45 minutes, so the tab sleeps 30.
    await page.clock.fastForward(30 * 60 * 1000);
    await setConnection(page, "failed");
    await setHidden(page, false);
    await expect(page.getByTestId("problem-c")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("note")).toHaveCount(1);

    await page.clock.fastForward(650);
    await page.getByTestId("listening-try-again").click();
    await waitConnected(page, 2);
    await expect(anyProblem(page)).toHaveCount(0);
    expect(await activeCallId(page)).toBe(id);
    const checks = log.checkTokens.length;
    await hear(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(2, { timeout: 10_000 });
    expect(log.checkTokens.length).toBeGreaterThan(checks);
    expect(log.checkTokens.at(-1), "the check after 3 days carries a new session token").not.toBe(firstToken);
    await expect(page.getByTestId("problem-d")).toHaveCount(0);
  });

  // Issue 166 (filed by slice 48, fixed by slice 51): /listening opened cold (a bookmark,
  // history, a new tab) must not start the microphone without the person's press.
  test("6b /listening opened cold with no active call does not start the microphone by itself (issue 166)", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.goto(`${APP}listening`);
    await page.waitForTimeout(2_000);
    const { gum } = await fakeCounts(page);
    expect(gum, "the microphone is not opened without the person's Continue").toBe(0);
  });
});
