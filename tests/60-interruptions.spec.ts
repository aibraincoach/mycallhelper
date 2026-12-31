import { mkdirSync, writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type CheckLog, type ReplyFor, settledCallPress } from "./listening-script";

// Slice 40D Section A (issue 144): interruptions and a bad network during a call.
// Test first: this file changes no app code. Every case is judged on the plan's
// pass rule (PLAN-40D.md):
//   P1 never silent: a problem shows within 10 s when listening or the check stops;
//   P2 notes are never lost;
//   P3 it recovers, or "Try again" works and the notes continue on the same call;
//   P4 a STOP or Be careful already on screen stays on screen.
// A case that fails today is marked test.fail with its issue; the mark is the record.
// No paid calls: the scripted source, a routed /api/check and a routed summary.

const OUT = "proof/interruptions";
const FALSE_ALARM_NOTE_PATTERN = /false alarm/i;

function record(name: string, data: unknown): void {
  mkdirSync(`${OUT}/measured`, { recursive: true });
  writeFileSync(`${OUT}/measured/${name}.json`, `${JSON.stringify(data, null, 2)}\n`);
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

type StoredCall = { id: string; notes: string[]; fullText: string; hungUp: boolean; falseAlarm: boolean; startTime: string };

async function activeCallId(page: Page): Promise<string | null> {
  return page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
}

async function storedCall(page: Page, id: string): Promise<StoredCall | undefined> {
  return page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<unknown> } }).__myCallHelperDb;
    return db.getCall(callId);
  }, id) as Promise<StoredCall | undefined>;
}

async function allCalls(page: Page): Promise<StoredCall[]> {
  return page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { getAllCalls(): Promise<unknown[]> } }).__myCallHelperDb;
    return db.getAllCalls();
  }) as Promise<StoredCall[]>;
}

/** The summary route, answered offline; returns the request count. */
async function routeSummary(page: Page): Promise<{ count: number }> {
  const counter = { count: 0 };
  await page.route("**/api/summary", async (route) => {
    counter.count += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, title: "Call from the phone company", about: ["A test call"], verdict: "stop", reasons: [], todo: [] }),
    });
  });
  return counter;
}

/** sampleReply's levels, with one note per sample line heard before STOP, so each new line adds a note. */
const growingReply: ReplyFor = (text) => {
  const reply = sampleReply(text);
  if (reply.level === "stop") return reply; // all five notes, as the sample's STOP reply
  const heard = SAMPLE_LINES.filter((line) => text.includes(line)).length;
  return { ...reply, notes: SAMPLE_NOTES.slice(0, Math.max(1, heard)) };
};

/** Any listening problem on screen: a card (c or d, at calm) or (slice 47) the pill with data-problem. */
const anyProblem = (page: Page) =>
  page.locator('[data-testid="problem-c"], [data-testid="problem-d"], [data-testid="listening-pill"][data-problem]');
/** Slice 47: a problem card. During Be careful or STOP it waits; only the pill tells. */
const problemCard = (page: Page) => page.locator('[data-testid="problem-c"], [data-testid="problem-d"]');
/** How the person was told: "pill" or "card". */
const told = async (page: Page) => ((await problemCard(page).count()) ? "card" : (await anyProblem(page).count()) ? "pill" : null);

/** Milliseconds until `ready()` is true, polled every 100 ms, or null after `capMs`. */
async function msUntil(ready: () => Promise<boolean>, capMs: number): Promise<number | null> {
  const start = Date.now();
  while (Date.now() - start < capMs) {
    if (await ready()) return Date.now() - start;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

/** Careful on screen with the first two sample notes saved. */
async function toCareful(page: Page): Promise<string> {
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("note")).toHaveCount(2);
  const id = (await activeCallId(page))!;
  await expect.poll(async () => (await storedCall(page, id))?.notes.length ?? 0, { timeout: 10_000 }).toBe(2);
  return id;
}

/** STOP on screen with all five sample notes saved. */
async function toStop(page: Page): Promise<string> {
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("note")).toHaveCount(5);
  const id = (await activeCallId(page))!;
  await expect.poll(async () => (await storedCall(page, id))?.notes.length ?? 0, { timeout: 10_000 }).toBe(5);
  return id;
}

test.describe("slice 40D: interruptions during a call", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    // N2 and N5 answer our own routes with 500/503 on purpose; the browser logs those.
    // One pattern: a multi-item array here would be read as Playwright's [value, options] pair.
    allowedConsoleErrors: [/status of 50[03]|ERR_INTERNET_DISCONNECTED|Failed to fetch/],
  });

  test("N1 offline for 10 s mid-call, then back: told within 10 s, notes kept, checking resumes on the same call", async ({ page, context }) => {
    await routeChecks(page, growingReply);
    // Playwright still answers routed requests while the context is offline (probed:
    // the check succeeded offline), so while offline the routed check fails the way a
    // browser's fetch does. The scripted source has no network of its own; the real
    // source's window "offline" handler (listen.ts) is not exercised here.
    let offline = false;
    await page.route("**/api/check", (route) => (offline ? route.abort("internetdisconnected") : route.fallback()));
    await openScripted(page, { helper: SARAH });
    const id = await toCareful(page);

    offline = true;
    await context.setOffline(true);
    const offlineAt = Date.now();
    await say(page, SAMPLE_LINES[2]); // the caller keeps talking
    const toldMs = await msUntil(async () => (await anyProblem(page).count()) > 0, 12_000);
    const kind = await page.getByTestId("listening-pill").getAttribute("data-problem");
    const toldBy = await told(page);
    await shot(page, "n1-offline");
    // P4: Be careful stays; slice 47: the card waits, the pill tells.
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(problemCard(page)).toHaveCount(0);
    // P2: the notes stay on screen and in storage.
    await expect(page.getByTestId("note")).toHaveCount(2);
    expect((await storedCall(page, id))?.notes).toEqual(SAMPLE_NOTES.slice(0, 2));
    await page.waitForTimeout(Math.max(0, 10_000 - (Date.now() - offlineAt)));

    offline = false;
    await context.setOffline(false);
    const clearedMs = await msUntil(async () => (await anyProblem(page).count()) === 0, 10_000);
    await say(page, SAMPLE_LINES[3]);
    await say(page, SAMPLE_LINES[4]);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("note")).toHaveCount(5);
    expect(await activeCallId(page)).toBe(id);
    await shot(page, "n1-back-online");
    record("n1", { toldMs, kind, told: toldBy, clearedByItselfMs: clearedMs });

    // P1: told within 10 s. The plan expects c ("I've lost the internet connection");
    // on the scripted source the check's own failure shows d. The kind is recorded.
    expect(toldMs, "a problem shown within 10 s of going offline").not.toBeNull();
    expect(toldMs!).toBeLessThanOrEqual(10_000);
    // P3: it recovered by itself once the network came back.
    expect(clearedMs, "the problem clears by itself when the network is back").not.toBeNull();
  });

  test("N2 the check answers 500 three times, then ok: problem d on the first failure, clears by itself, Be careful stays", async ({ page }) => {
    await routeChecks(page, growingReply);
    let failuresLeft = 0;
    const statuses: number[] = [];
    await page.route("**/api/check", async (route) => {
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        statuses.push(500);
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false }) });
        return;
      }
      statuses.push(200);
      await route.fallback();
    });
    await openScripted(page, { helper: SARAH });
    const id = await toCareful(page);

    failuresLeft = 3;
    await say(page, SAMPLE_LINES[2]);
    const toldMs = await msUntil(async () => (await anyProblem(page).count()) > 0, 12_000);
    const toldBy = await told(page);
    await shot(page, "n2-server-error");
    await expect(page.getByTestId("status-careful")).toBeVisible(); // P4
    await expect(problemCard(page)).toHaveCount(0); // slice 47: the card waits during Be careful
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-problem", "d");
    await expect(page.getByTestId("note")).toHaveCount(2); // P2
    const clearedMs = await msUntil(async () => (await anyProblem(page).count()) === 0, 15_000);
    await expect(page.getByTestId("note")).toHaveCount(3);
    expect((await storedCall(page, id))?.notes.length).toBe(3);
    await shot(page, "n2-recovered");
    record("n2", { toldMs, told: toldBy, clearedByItselfMs: clearedMs, statuses });

    expect(toldMs).not.toBeNull();
    expect(toldMs!).toBeLessThanOrEqual(10_000);
    expect(clearedMs, "a successful check clears problem d by itself").not.toBeNull();
  });

  test("N3 a check that hangs 30 s: a STOP-worthy line still reaches STOP, or a problem shows, within 10 s", async ({ page }) => {
    test.setTimeout(120_000);
    await routeChecks(page, growingReply);
    let hangNext = false;
    await page.route("**/api/check", async (route) => {
      if (hangNext) {
        hangNext = false;
        await new Promise((r) => setTimeout(r, 30_000));
      }
      await route.fallback().catch(() => {});
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });

    hangNext = true;
    await say(page, SAMPLE_LINES[1]); // this check hangs for 30 s
    await page.waitForTimeout(500);
    const saidAt = Date.now();
    await say(page, SAMPLE_LINES[3]);
    await say(page, SAMPLE_LINES[4]); // STOP-worthy
    // Whichever comes first: STOP, or a problem card telling the person checking has stalled.
    const toldMs = await msUntil(async () => (await page.getByTestId("status-stop").count()) + (await anyProblem(page).count()) > 0, 45_000);
    const firstShown = (await page.getByTestId("status-stop").count()) ? "stop" : (await anyProblem(page).count()) ? "problem" : null;
    await shot(page, "n3-after-hang");
    record("n3", { toldMsAfterStopLine: toldMs, firstShown, sinceSaidMs: Date.now() - saidAt });

    expect(toldMs, "STOP within 45 s at all").not.toBeNull();
    expect(toldMs!, "STOP (or a problem) within 10 s of the STOP-worthy line").toBeLessThanOrEqual(10_000);
  });

  test("N4 the same line completed twice: one STOP, no duplicate notes, one helper email", async ({ page }) => {
    const log: CheckLog = [];
    await routeChecks(page, growingReply, log);
    let emails = 0;
    await page.route("**/api/helper-email", async (route) => {
      emails += 1;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
    });
    await openScripted(page, { helper: SARAH });
    await page.evaluate(() => {
      const w = window as unknown as { __levels: string[] };
      w.__levels = [];
      const root = document.querySelector('[data-testid="listening"]')!;
      const push = () => {
        const level = root.getAttribute("data-level") ?? "";
        if (w.__levels[w.__levels.length - 1] !== level) w.__levels.push(level);
      };
      push();
      new MutationObserver(push).observe(root, { attributes: true, attributeFilter: ["data-level"] });
    });
    // Each line is completed twice in the same moment, as a doubled transcription event would be.
    const twice = (text: string) =>
      page.evaluate((t) => {
        const s = (window as unknown as { __myCallHelperScript: { completed(t: string): void } }).__myCallHelperScript;
        s.completed(t);
        s.completed(t);
      }, text);
    await say(page, SAMPLE_LINES[0]);
    await twice(SAMPLE_LINES[1]); // raises Be careful
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await twice(SAMPLE_LINES[2]);
    await twice(SAMPLE_LINES[3]); // raises STOP
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(4_000); // longer than the check interval
    const id = (await activeCallId(page))!;
    const stored = await storedCall(page, id);
    const levels = await page.evaluate(() => (window as unknown as { __levels: string[] }).__levels);
    await shot(page, "n4-same-line-twice");
    record("n4", { checks: log.length, levels, emails, notes: stored?.notes });

    await expect(page.getByTestId("status-stop")).toHaveCount(1);
    expect(levels).toEqual(["ok", "careful", "stop"]);
    expect(new Set(stored!.notes).size, "no duplicate notes in storage").toBe(stored!.notes.length);
    await expect(page.getByTestId("note")).toHaveCount(5);
    expect(new Set(log.map((c) => c.seq)).size, "no check sent twice with the same seq").toBe(log.length);
    expect(emails, "one helper email").toBe(1);
  });

  test("N5 the secret route fails at the start (503, then 500): the connecting failed card, nothing claims to listen, Try again asks again", async ({ page }) => {
    // The real listening path (a fixture played as the microphone), so the secret route is used.
    // The secret never succeeds, so nothing paid can start.
    await page.route("https://api.openai.com/**", (r) => r.abort());
    await page.route("https://api.fireworks.ai/**", (r) => r.abort());
    await page.route("**/api/check", (r) => r.abort());
    const secrets: number[] = [];
    await page.route("**/api/transcription/start", async (route) => {
      const status = secrets.length === 0 ? 503 : 500;
      secrets.push(status);
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ ok: false }) });
    });
    await page.goto(`${APP}listening?audioSource=fixture:sample-call`);
    await waitForHydration(page);
    const failed = page.getByTestId("listen-connect-failed");
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed.getByRole("heading")).toHaveText("I can't start listening right now");
    await expect(failed).toContainText("Something went wrong on our side. Please try again in a few minutes. If you're on a call now and something feels wrong, please hang up and call back on a number you trust.");
    await shot(page, "n5-secret-failed");
    const claimsToHear = (await page.locator("body").innerText()).includes("I can hear the call");
    const timerShown = (await page.getByTestId("listening-pill").count()) > 0;

    await settledCallPress(page.getByTestId("connect-try-again"));
    await expect.poll(() => secrets.length, { timeout: 10_000 }).toBe(2);
    await expect(failed).toBeVisible({ timeout: 10_000 });
    record("n5", { secrets, claimsToHear, timerShown });

    // P1: nothing pretends to listen while the problem shows.
    expect(claimsToHear, '"I can hear the call." shows while connecting failed').toBe(false);
    expect(timerShown, "a timer shows while connecting failed").toBe(false);
  });

  test("N6 the page is hidden, then visible: the wake lock is asked for again; listening unchanged", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __wakeRequests: number; __hidden: boolean };
      w.__wakeRequests = 0;
      w.__hidden = false;
      Object.defineProperty(navigator, "wakeLock", {
        configurable: true,
        value: {
          request: async () => {
            w.__wakeRequests += 1;
            return { release: async () => {} };
          },
        },
      });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (w.__hidden ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => w.__hidden });
    });
    await routeChecks(page, growingReply);
    await openScripted(page, { helper: SARAH });
    await toCareful(page);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __wakeRequests: number }).__wakeRequests)).toBe(1);

    await page.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => page.evaluate(() => (window as unknown as { __wakeRequests: number }).__wakeRequests)).toBe(2);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(page.getByTestId("note")).toHaveCount(2);
    await expect(anyProblem(page)).toHaveCount(0);
    await say(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(3, { timeout: 10_000 });
    await shot(page, "n6-visible-again");
    record("n6", { wakeRequests: 2 });
  });

  test("N7 reload after five lines: the same call, notes restored, STOP back within 10 s", async ({ page }) => {
    await routeChecks(page, growingReply);
    await openScripted(page, { helper: SARAH });
    const id = await toStop(page);

    await page.reload();
    await page.getByTestId("listening-pill").waitFor();
    await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
    await shot(page, "n7-just-after-reload");
    const levelAtFirstPaint = await page.getByTestId("listening").getAttribute("data-level");
    const stopBackMs = await msUntil(async () => (await page.getByTestId("status-stop").count()) > 0, 10_000);
    await shot(page, "n7-after-reload");
    record("n7", { levelAtFirstPaint, stopBackMs });

    expect(await activeCallId(page)).toBe(id);
    await expect(page.getByTestId("note")).toHaveCount(5);
    expect(stopBackMs, "STOP back on screen within 10 s of the reload").not.toBeNull();
  });

  test("N8 back days later: a call left active 3 days ago does not reopen as a live call", async ({ page }) => {
    await routeChecks(page, growingReply);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const oldId = "call-3-days-old";
    await page.evaluate(async (id) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      const start = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      await db.putCall({
        id, startTime: start, length: 0, title: "", about: [], notes: ["Says he is Kevin from the phone company."],
        fullText: "Hi, this is Kevin from the phone company.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false,
      });
      sessionStorage.setItem("mch.activeCall", id);
    }, oldId);
    await page.goto(`${APP}listening?audioSource=script`);
    await page.getByTestId("listening-pill").waitFor();
    await page.waitForTimeout(1_500);
    const pill = (await page.getByTestId("listening-pill").innerText()).trim();
    const resumedId = await activeCallId(page);
    await shot(page, "n8-three-days-later");
    record("n8", { pill, resumedOldCall: resumedId === oldId });

    expect(resumedId, "the old call is not resumed as a live call").not.toBe(oldId);
  });

  test("N9 the tab is closed mid-call: My calls lists the call with its words and its warning, nothing is still listening", async ({ page, context }) => {
    await routeChecks(page, growingReply);
    await openScripted(page, { helper: SARAH });
    const id = await toCareful(page);
    await page.close();

    const again = await context.newPage();
    await again.goto(MY_CALLS);
    await waitForHydration(again);
    await expect(again.getByTestId("listening-pill")).toHaveCount(0);
    await expect(again.getByTestId("call-row")).toHaveCount(1);
    await shot(again, "n9-my-calls");
    const stored = await storedCall(again, id);
    expect(stored?.notes).toEqual(SAMPLE_NOTES.slice(0, 2));
    const rowVerdict = await again.getByTestId("call-row-label").getAttribute("data-verdict");
    await again.getByTestId("call-row").click();
    await expect(again).toHaveURL(/\/call\?id=/);
    await expect(again.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });
    const calmHeading = await again.getByRole("heading", { name: "No warning signs" }).count();
    await shot(again, "n9-the-call");
    // P2: everything said before the tab closed is on the call.
    await again.getByRole("button", { name: "Everything said", exact: true }).click();
    await expect(again.getByTestId("saved-full-text")).toContainText(SAMPLE_LINES[1]);
    await shot(again, "n9-everything-said");
    record("n9", { listed: true, notes: stored?.notes.length, rowVerdict, shownAsNoWarningSigns: calmHeading > 0 });

    // P4: the Be careful that was on screen when the tab closed is not lost.
    expect(rowVerdict, "My calls row shows the warning the call reached").toBe("careful");
    expect(calmHeading, '"No warning signs" on a call that reached Be careful').toBe(0);
  });

  test("N10 Back mid-call: listening is not kept running unseen, the notes are kept, Start listening resumes the same call", async ({ page }) => {
    await routeChecks(page, growingReply);
    await openScripted(page, { helper: SARAH });
    const id = await toCareful(page);
    await page.goBack();
    await waitForHydration(page);
    const url = page.url();
    const pillAfterBack = await page.getByTestId("listening-pill").count();
    await shot(page, "n10-after-back");
    const stored = await storedCall(page, id);
    const stillActive = (await activeCallId(page)) === id;
    record("n10", { url, pillAfterBack, notes: stored?.notes.length, activeKeyKept: stillActive });

    expect(stored?.notes).toEqual(SAMPLE_NOTES.slice(0, 2));
    // Either still listening (Back held) or a screen that does not claim to listen.
    if (!/\/listening/.test(url)) expect(pillAfterBack).toBe(0);
    // Coming back to listening continues the same call with its notes.
    await page.goto(`${APP}listening?audioSource=script`);
    await page.getByTestId("listening-pill").waitFor();
    expect(await activeCallId(page)).toBe(id);
    await expect(page.getByTestId("note")).toHaveCount(2);
  });

  test("N11 double tap on I hung up: one summary, one save", async ({ page }) => {
    await routeChecks(page, growingReply);
    const summary = await routeSummary(page);
    await openScripted(page, { helper: SARAH });
    const id = await toStop(page);
    await page.evaluate(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-testid="i-hung-up"]')!;
      button.click();
      setTimeout(() => button.click(), 40);
    });
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 15_000 });
    await expect(page.getByTestId("call-title")).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1_000);
    const calls = await allCalls(page);
    await shot(page, "n11-hung-up-summary");
    record("n11-hung-up", { summaries: summary.count, calls: calls.length });
    expect(new URL(page.url()).searchParams.get("id")).toBe(id);
    expect(summary.count).toBe(1);
    expect(calls.map((c) => c.id)).toEqual([id]);
    expect(calls[0].hungUp).toBe(true);
  });

  test("N11 double tap on False alarm: one false-alarm note, calm once", async ({ page }) => {
    const log: CheckLog = [];
    await routeChecks(page, growingReply, log);
    await openScripted(page, { helper: SARAH });
    const id = await toStop(page);
    // A new warning protects its actions for 600ms. Test the double press once settled.
    await page.waitForTimeout(650);
    await page.evaluate(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-testid="false-alarm"]')!;
      button.click();
      setTimeout(() => button.click(), 40);
    });
    await expect(page.getByTestId("advice")).toHaveClass(/advice-ok/, { timeout: 10_000 });
    await page.waitForTimeout(1_000);
    const stored = await storedCall(page, id);
    const falseAlarmNotes = stored!.notes.filter((n) => FALSE_ALARM_NOTE_PATTERN.test(n));
    await shot(page, "n11-false-alarm");
    record("n11-false-alarm", { falseAlarmNotes: falseAlarmNotes.length });
    expect(falseAlarmNotes).toHaveLength(1);
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
  });
});
