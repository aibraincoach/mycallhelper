import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { CHECK_TIMEOUT_MS, createCheckClient, MAX_IN_FLIGHT, SUPERSEDE_AFTER_MS } from "../lib/listening/check-client";
import { canResumeCall, MAX_LISTEN_MS, RESUME_IDLE_MS } from "../lib/listening/active-call";
import type { LevelState } from "../lib/listening/level";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say } from "./listening-script";

// Slice 42: the fixes for issues 146, 147 and 148 (found by slice 40D, tests/60).
// No paid calls: injected fetch for the check client, the scripted source and a
// routed /api/check for the screen.

type StoredCall = { id: string; verdict: string; reasons: Array<{ quote: string }>; falseAlarm: boolean; notes: string[]; lastActiveAt?: string };

async function activeCallId(page: Page): Promise<string> {
  const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  if (!id) throw new Error("no active call");
  return id;
}

async function storedCall(page: Page, id: string): Promise<StoredCall | undefined> {
  return page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<unknown> } }).__myCallHelperDb;
    return db.getCall(callId);
  }, id) as Promise<StoredCall | undefined>;
}

// ---- issue 147: the check client (pure, injected fetch) ---------------------

type Sent = { text: string; seq: number };
type Pending = { body: Sent; resolve: (r: Response) => void; reject: (e: unknown) => void; signal?: AbortSignal };

/** A fetch whose replies the test releases by hand. */
function manualFetch() {
  const pending: Pending[] = [];
  const sent: Sent[] = [];
  const fetchImpl = ((_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Sent;
    sent.push(body);
    return new Promise<Response>((resolve, reject) => {
      const p: Pending = { body, resolve, reject, signal: init?.signal ?? undefined };
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      pending.push(p);
    });
  }) as typeof fetch;
  const reply = (p: Pending, level: "ok" | "careful" | "stop", notes: string[], quote = "read me the code") =>
    p.resolve(
      new Response(
        JSON.stringify({ ok: true, seq: p.body.seq, level, notes, reasons: level === "ok" ? [] : [{ quote, why: "w" }], highlight: level === "ok" ? null : 0 }),
        { status: 200 },
      ),
    );
  return { fetchImpl, pending, sent, reply };
}

const tick = (ms = 300) => new Promise((r) => setTimeout(r, ms));

test.describe("issue 147: a hung check no longer blocks later checks", () => {
  // PR 152 review: when EVERY check hangs while the caller keeps talking, each one was
  // superseded before its own abort, and a superseded failure is not shown, so d never
  // came (70 s, 6 checks, measured). d is now based on the time since the last good reply.
  // PR 152 review (second pass): one old check hangs while every later check answers at
  // once. The later replies cover its text, so d must never show (it showed for ~2 s at 25 s).
  test("one check hangs, later checks answer at once, a line every 3 s for 40 s: d never shows", async () => {
    let clock = 0;
    const f = manualFetch();
    let unavailable = 0;
    const client = createCheckClient(
      { onLevel: () => {}, onUnavailable: () => (unavailable += 1), onRecovered: () => {} },
      { fetchImpl: f.fetchImpl, now: () => clock },
    );
    try {
      let words = "Hello.";
      client.updateText(words, true); // check 1: never answered
      const hung = f.pending[0];
      let answered = 0;
      for (let t = 3_000; t <= 40_000; t += 1_000) {
        clock = t;
        if (t % 3_000 === 0) {
          words += ` Line ${t / 1000}.`;
          client.updateText(words, true);
        }
        await tick(40);
        // Every later check answers at once.
        for (const p of f.pending) {
          if (p === hung || (p as Pending & { done?: boolean }).done) continue;
          (p as Pending & { done?: boolean }).done = true;
          f.reply(p, "ok", ["n"]);
          answered += 1;
        }
        await tick(20);
      }
      expect(answered, "the later checks were sent and answered").toBeGreaterThan(3);
      expect(unavailable, "d never shows while later checks answer").toBe(0);
    } finally {
      client.stop();
    }
  });

  test("every check hangs, a line every 2 s: d within 25 s, never more than 2 in flight, cleared by a good reply", async () => {
    let clock = 0;
    const f = manualFetch();
    let unavailable = 0;
    let recovered = 0;
    let maxPending = 0;
    const client = createCheckClient(
      { onLevel: () => {}, onUnavailable: () => (unavailable += 1), onRecovered: () => (recovered += 1) },
      { fetchImpl: f.fetchImpl, now: () => clock },
    );
    try {
      let words = "Hello.";
      client.updateText(words, true);
      let dAt: number | null = null;
      for (let t = 2_000; t <= 40_000; t += 2_000) {
        clock = t;
        words += ` Line ${t / 1000}.`;
        client.updateText(words, true);
        await tick(60);
        maxPending = Math.max(maxPending, f.pending.length);
        if (unavailable && dAt === null) dAt = t;
      }
      expect(dAt, "d is shown while every check hangs").not.toBeNull();
      expect(dAt!).toBeGreaterThanOrEqual(CHECK_TIMEOUT_MS);
      expect(dAt!).toBeLessThanOrEqual(CHECK_TIMEOUT_MS + 2_000);
      expect(unavailable, "d is reported once, not on every tick").toBe(1);
      expect(maxPending, `at most ${MAX_IN_FLIGHT} in flight`).toBeLessThanOrEqual(MAX_IN_FLIGHT);
      // Replies come back: the newest check answers, d clears.
      f.reply(f.pending[f.pending.length - 1], "ok", ["A"]);
      await tick();
      expect(recovered).toBe(1);
    } finally {
      client.stop();
    }
  });

  test("a completed line supersedes a check in flight for 4 s; never more than 2 in flight", async () => {
    let clock = 0;
    const f = manualFetch();
    const states: LevelState[] = [];
    const client = createCheckClient({ onLevel: (s) => states.push(s), onUnavailable: () => {} }, { fetchImpl: f.fetchImpl, now: () => clock });
    try {
      client.updateText("Hello.", true); // check 1, hangs
      clock += 1_000;
      client.updateText("Hello. It will be cut off today.", true);
      await tick();
      expect(f.sent.map((s) => s.seq), "under 4 s: the line waits").toEqual([1]);
      clock += SUPERSEDE_AFTER_MS; // check 1 now in flight for 5 s
      await tick(); // the next tick supersedes
      expect(f.sent.map((s) => s.seq)).toEqual([1, 2]);
      expect(f.sent[1].text).toBe("Hello. It will be cut off today.");
      clock += SUPERSEDE_AFTER_MS;
      client.updateText("Hello. It will be cut off today. Read me the code.", true);
      await tick();
      expect(f.sent, `at most ${MAX_IN_FLIGHT} in flight`).toHaveLength(MAX_IN_FLIGHT);
      // The newer check answers: STOP, with its notes.
      f.reply(f.pending[1], "stop", ["A", "B"]);
      await tick();
      expect(client.state.level).toBe("stop");
      expect(client.state.notes).toEqual(["A", "B"]);
      // The hung check answers late with an older view: notes stay, level stays.
      f.reply(f.pending[0], "ok", ["old"]);
      await tick();
      expect(client.state.level).toBe("stop");
      expect(client.state.notes).toEqual(["A", "B"]);
    } finally {
      client.stop();
    }
  });

  test("a late reply from the hung check may raise the level but not replace the notes", async () => {
    let clock = 0;
    const f = manualFetch();
    const client = createCheckClient({ onLevel: () => {}, onUnavailable: () => {} }, { fetchImpl: f.fetchImpl, now: () => clock });
    try {
      client.updateText("Install AnyDesk.", true); // check 1, hangs
      clock += SUPERSEDE_AFTER_MS + 1;
      client.updateText("Install AnyDesk. Nice weather.", true); // check 2
      await tick(50);
      f.reply(f.pending[1], "ok", ["Talks about the weather."]);
      await tick();
      expect(client.state.level).toBe("ok");
      f.reply(f.pending[0], "careful", ["Old note."], "Install AnyDesk.");
      await tick();
      expect(client.state.level, "a real warning still counts").toBe("careful");
      expect(client.state.notes).toEqual(["Talks about the weather."]);
      expect(client.state.reasons.map((r) => r.quote)).toEqual(["Install AnyDesk."]);
    } finally {
      client.stop();
    }
  });

  test("a stale reply arriving AFTER 'This is a false alarm' does not raise the level again", async () => {
    let clock = 0;
    const f = manualFetch();
    const client = createCheckClient({ onLevel: () => {}, onUnavailable: () => {} }, { fetchImpl: f.fetchImpl, now: () => clock });
    try {
      client.updateText("Read me the code.", true); // check 1
      await tick(50);
      f.reply(f.pending[0], "stop", ["Asks for the code."], "Read me the code.");
      await tick();
      expect(client.state.level).toBe("stop");
      client.falseAlarm(); // calm; checking resumes
      clock += 3_000;
      client.updateText("Read me the code. Sorry, it's my grandson.", true); // check 2, hangs
      await tick(50);
      clock += SUPERSEDE_AFTER_MS + 1;
      client.updateText("Read me the code. Sorry, it's my grandson. He wants to say hi.", true); // check 3
      await tick(50);
      expect(f.sent.map((s) => s.seq)).toEqual([1, 2, 3]);
      f.reply(f.pending[2], "ok", ["Grandson says hi."]);
      await tick();
      // The stale check 2 comes back with STOP on the OLD quote: it must not re-raise.
      f.reply(f.pending[1], "stop", ["Asks for the code."], "Read me the code.");
      await tick();
      expect(client.state.level).toBe("ok");
      expect(client.state.notes).toEqual(["Grandson says hi."]);
    } finally {
      client.stop();
    }
  });

  test("a check that never answers is aborted and shows §4.8 d; the next success clears it", async () => {
    let clock = 0;
    const f = manualFetch();
    const events: string[] = [];
    const client = createCheckClient(
      { onLevel: (s) => events.push(`level:${s.level}`), onUnavailable: () => events.push("d"), onRecovered: () => events.push("recovered") },
      { fetchImpl: f.fetchImpl, now: () => clock, timeoutMs: 200 },
    );
    try {
      client.updateText("Hello.", true);
      await tick(400); // aborted at 200 ms
      expect(events).toEqual(["d"]);
      expect(f.pending[0].signal?.aborted).toBe(true);
      clock += 3_000; // the interval passes; the next tick (every 250 ms) retries the same text
      // Answer the retry as soon as it is sent (it too would be aborted after 200 ms).
      for (let waited = 0; f.sent.length < 2 && waited < 600; waited += 10) await tick(10);
      expect(f.sent).toHaveLength(2);
      f.reply(f.pending[1], "ok", ["Says hello."]);
      await tick();
      expect(events).toEqual(["d", "level:ok", "recovered"]);
    } finally {
      client.stop();
    }
  });

  test("fast replies: no extra checks (the interval and one-in-flight rules are unchanged)", async () => {
    let clock = 0;
    const sent: string[] = [];
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Sent;
      sent.push(body.text);
      return new Response(JSON.stringify({ ok: true, seq: body.seq, level: "ok", notes: ["n"], reasons: [], highlight: null }), { status: 200 });
    }) as typeof fetch;
    const client = createCheckClient({ onLevel: () => {}, onUnavailable: () => {} }, { fetchImpl, now: () => clock });
    try {
      client.updateText("One.", true);
      await tick(50);
      client.updateText("One. Two", false); // partial inside 2.5 s: waits
      await tick(50);
      expect(sent).toEqual(["One."]);
      clock += 2_600;
      await tick();
      expect(sent).toEqual(["One.", "One. Two"]);
    } finally {
      client.stop();
    }
  });
});

// ---- issue 148: when an active call may be resumed ---------------------------

test.describe("issue 148: an idle call is not resumed", () => {
  const MIN = 60_000;
  const at = (msAgo: number, now: number) => new Date(now - msAgo).toISOString();

  test("the rule: last activity under 10 minutes resumes; records without it fall back to 45 minutes from the start", () => {
    const now = Date.parse("2026-12-17T12:00:00Z");
    expect(RESUME_IDLE_MS).toBe(10 * MIN);
    expect(MAX_LISTEN_MS).toBe(45 * MIN);
    expect(canResumeCall({ startTime: at(44 * MIN, now), lastActiveAt: at(1 * MIN, now) }, now)).toBe(true);
    expect(canResumeCall({ startTime: at(5 * MIN, now), lastActiveAt: at(11 * MIN, now) }, now)).toBe(false);
    expect(canResumeCall({ startTime: at(90 * MIN, now), lastActiveAt: at(9 * MIN, now) }, now)).toBe(true);
    expect(canResumeCall({ startTime: at(44 * MIN, now) }, now)).toBe(true);
    expect(canResumeCall({ startTime: at(46 * MIN, now) }, now)).toBe(false);
    expect(canResumeCall({ startTime: "not a date" }, now)).toBe(false);
  });

  async function seedActive(page: Page, id: string, startedMsAgo: number, lastActiveMsAgo: number, verdict = "careful") {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(
      async ({ id, startedMsAgo, lastActiveMsAgo, verdict }) => {
        const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
        const now = Date.now();
        await db.putCall({
          id,
          startTime: new Date(now - startedMsAgo).toISOString(),
          lastActiveAt: new Date(now - lastActiveMsAgo).toISOString(),
          length: 0,
          title: "",
          about: [],
          notes: ["Says he is Kevin from the phone company.", "Says my account will be cut off today."],
          fullText: "Hi, this is Kevin from the phone company. There is a problem with your account and it will be cut off today.",
          verdict,
          reasons: verdict === "ok" ? [] : [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }],
          todoStates: {},
          falseAlarm: false,
          hungUp: false,
        });
        sessionStorage.setItem("mch.activeCall", id);
      },
      { id, startedMsAgo, lastActiveMsAgo, verdict },
    );
  }

  test("a 44-minute call active 1 minute ago resumes, with its notes and its Be careful", async ({ page }) => {
    await routeChecks(page, () => ({ level: "careful", notes: SAMPLE_NOTES.slice(0, 2) }));
    await seedActive(page, "call-44-min", 44 * 60_000, 60_000);
    await page.goto(`${APP}listening?audioSource=script`);
    await page.getByTestId("listening-pill").waitFor();
    expect(await activeCallId(page)).toBe("call-44-min");
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(page.getByTestId("note")).toHaveCount(2);
  });

  test("a 5-minute call idle 11 minutes starts fresh; the old call stays on My calls with its notes and warning", async ({ page }) => {
    await routeChecks(page, sampleReply);
    await seedActive(page, "call-idle-11", 5 * 60_000, 11 * 60_000);
    await page.goto(`${APP}listening?audioSource=script`);
    await page.getByTestId("listening-pill").waitFor();
    const fresh = await activeCallId(page);
    expect(fresh).not.toBe("call-idle-11");
    await expect(page.getByTestId("note")).toHaveCount(0);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "ok");
    const old = await storedCall(page, "call-idle-11");
    expect(old?.notes).toHaveLength(2);
    expect(old?.verdict).toBe("careful");
  });
});

// ---- issue 146: the level is saved as it rises, and restored on reload -------

test.describe("issue 146: the warning level is saved as it rises", () => {
  test("Be careful and STOP are in the call record while still listening", async ({ page }) => {
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    const id = await activeCallId(page);
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await storedCall(page, id))?.verdict, { timeout: 10_000 }).toBe("careful");
    expect((await storedCall(page, id))?.reasons.map((r) => r.quote)).toEqual(["it will be cut off today"]);
    for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await storedCall(page, id))?.verdict, { timeout: 10_000 }).toBe("stop");
    expect((await storedCall(page, id))?.lastActiveAt, "lastActiveAt is written with the notes and text").toBeTruthy();
  });

  test("a false alarm is saved at once: falseAlarm, the highest level, the warning signs heard", async ({ page }) => {
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    const id = await activeCallId(page);
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    // The warning action settles for 600ms before accepting a press.
    await page.waitForTimeout(650);
    await page.getByTestId("false-alarm").click();
    await expect.poll(async () => (await storedCall(page, id))?.falseAlarm, { timeout: 10_000 }).toBe(true);
    const call = await storedCall(page, id);
    expect(call?.verdict).toBe("stop");
    // Issue 477, designer Dec 26 on PR #484: the saved call keeps every reason of the warning.
    expect(call?.reasons.map((r) => r.quote)).toEqual(["Read me the code we just texted you", "it will be cut off today"]);
  });

  test("146b: a reload at STOP shows STOP and its reason at once, even when the check then fails", async ({ page }) => {
    await routeChecks(page, sampleReply);
    let failing = false;
    await page.route("**/api/check", (route) => (failing ? route.fulfill({ status: 500, body: "" }) : route.fallback()));
    await openScripted(page, { helper: SARAH });
    const id = await activeCallId(page);
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await storedCall(page, id))?.verdict, { timeout: 10_000 }).toBe("stop");

    failing = true;
    await page.reload();
    await page.getByTestId("listening-pill").waitFor();
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect(page.getByTestId("status-stop")).toContainText("That code unlocks your account. Keep it private.");
    await page.waitForTimeout(3_000); // longer than the check interval
    await expect(page.getByTestId("status-stop")).toBeVisible();
    expect(await activeCallId(page)).toBe(id);
  });

  test("146b: a reload after a false alarm stays calm; the old warning can't come back from old words", async ({ page }) => {
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    const id = await activeCallId(page);
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    // The warning action settles for 600ms before accepting a press.
    await page.waitForTimeout(650);
    await page.getByTestId("false-alarm").click();
    await expect.poll(async () => (await storedCall(page, id))?.falseAlarm, { timeout: 10_000 }).toBe(true);

    await page.reload();
    await page.getByTestId("listening-pill").waitFor();
    await page.waitForTimeout(3_000); // the saved text is checked again; its old quote doesn't count
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "ok");
    await expect(page.getByTestId("status-stop")).toHaveCount(0);
  });
});

// ---- issue 150: a check recovery never clears a problem the session raised ---

test.describe("issue 150: the session's own problem stays until the session is back", () => {
  test.use({ allowedConsoleErrors: [/status of 500/] });

  for (const kind of ["d", "c"] as const) {
    test(`session ${kind}, then a check fails, then a check succeeds: ${kind} must stay`, async ({ page }) => {
      await routeChecks(page, sampleReply);
      let failing = false;
      await page.route("**/api/check", (route) => (failing ? route.fulfill({ status: 500, body: "" }) : route.fallback()));
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[0]);
      await say(page, SAMPLE_LINES[1]);
      await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });

      // The transcription session drops (Wi-Fi to data: d; offline: c).
      await page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem(k), kind);
      // Issue 186: during Be careful the card waits for calm (PR 138); the pill carries the problem.
      const pill = page.getByTestId("listening-pill");
      await expect(pill).toHaveAttribute("data-problem", kind);
      await expect(page.getByTestId(`problem-${kind}`)).toHaveCount(0);

      // A check fails, then one succeeds. The session is still dead: the problem stays.
      failing = true;
      await say(page, SAMPLE_LINES[2]);
      await page.waitForTimeout(1_000);
      failing = false;
      await page.waitForTimeout(3_500); // the next tick retries and succeeds
      await expect(pill).toHaveAttribute("data-problem", kind);
      await expect(page.getByTestId("status-careful")).toBeVisible();
    });
  }
});
