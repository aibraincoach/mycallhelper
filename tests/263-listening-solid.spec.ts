import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type ReplyFor } from "./listening-script";
import {
  cleanCompletedTranscript,
  collapseLeadingRepeat,
  collapseRepeatedWordSentence,
  dropStrayTrailingChar,
} from "../lib/listening/transcript-clean";
import {
  hear,
  installFakeCall,
  openRealListening,
  routeFakeCall,
  setConnection,
  waitConnected,
} from "./73-real-path";

// Slice 263 (listening and transcription solid): regression tests for the real
// defects found in the listening lifecycle audit. All keyless: the real path is
// driven through tests/73-real-path.ts (fake microphone, fake WebRTC, local
// routes); no paid call is made.

test.use({
  // The fake microphone is an oscillator through Web Audio; let the AudioContext run
  // without a user gesture so the commit policy hears it.
  launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  // Several tests abort or time out a network request on purpose; the browser logs it.
  allowedConsoleErrors: [/Failed to load resource|Failed to fetch|net::ERR_|ERR_INTERNET_DISCONNECTED|status of 5\d\d/],
});

const growingReply: ReplyFor = (text) => {
  const reply = sampleReply(text);
  if (reply.level === "stop") return reply;
  const heard = SAMPLE_LINES.filter((line) => text.includes(line)).length;
  return { ...reply, notes: SAMPLE_NOTES.slice(0, Math.max(1, heard)) };
};

type FakePc = {
  connectionState: string;
  closed: boolean;
  dc: { readyState: string; sent: string[]; onclose: ((e: Event) => void) | null };
  setState(s: string): void;
  emit(data: unknown): void;
};

const pcs = (page: Page) => page.evaluate(() => {
  const fake = (window as unknown as { __fake: { pcs: FakePc[] } }).__fake;
  return fake.pcs.map((p) => ({ closed: p.closed, state: p.connectionState }));
});

const activeCallId = (page: Page) => page.evaluate(() => sessionStorage.getItem("mch.activeCall"));

const storedCall = (page: Page, id: string) =>
  page.evaluate(async (callId) => {
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ fullText: string; notes: string[] } | undefined> } }).__myCallHelperDb;
    return db.getCall(callId);
  }, id);

/** Issue 205 pattern: readwrite saves commit, but their "complete" waits for releaseSaves. */
async function holdSaves(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __releaseSave?: () => void };
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    w.__releaseSave = open;
    const desc = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      configurable: true,
      get() {
        return desc.get!.call(this);
      },
      set(fn: ((this: IDBTransaction, ev: Event) => unknown) | null) {
        if (fn && (this as IDBTransaction).mode === "readwrite") {
          desc.set!.call(this, function (this: IDBTransaction, ev: Event) {
            void gate.then(() => fn.call(this, ev));
          });
        } else desc.set!.call(this, fn);
      },
    });
  });
}
const releaseSaves = (page: Page) => page.evaluate(() => (window as unknown as { __releaseSave: () => void }).__releaseSave());

async function gotoListening(page: Page): Promise<void> {
  await page.goto(APP);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
}

async function startListeningPage(page: Page): Promise<void> {
  await gotoListening(page);
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 20_000 });
}

test.describe("startup failures and slow network", () => {
  test("a failed SDP exchange closes the RTCPeerConnection it opened", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await page.route("https://api.openai.com/v1/realtime/calls", (route) => route.abort());
    await startListeningPage(page);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("session-stopped")).toHaveCount(0);
    const list = await pcs(page);
    expect(list).toHaveLength(1);
    expect(list[0].closed, "the failed start closed its connection").toBe(true);
  });

  test("an SDP exchange that never answers times out: problem d, the connection is closed, Try again connects", async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    let releaseFirst: (() => void) | null = null;
    let offers = 0;
    await page.route("https://api.openai.com/v1/realtime/calls", async (route) => {
      offers += 1;
      if (offers === 1) {
        await new Promise<void>((r) => (releaseFirst = r));
        await route.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake-answer" }).catch(() => {});
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake-answer" });
    });
    await gotoListening(page);
    await expect.poll(() => offers).toBe(1);
    // Not connected yet: nothing claims to listen.
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    await expect(page.getByTestId("hearing-line")).toHaveCount(0);
    await page.clock.fastForward(16_000);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 5_000 });
    const list = await pcs(page);
    expect(list).toHaveLength(1);
    expect(list[0].closed, "the timed-out start closed its connection").toBe(true);
    releaseFirst?.();

    await page.getByTestId("problem-d").getByRole("button", { name: "Try again" }).click();
    await waitConnected(page, 2);
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
    expect(offers).toBe(2);
  });

  test("a session token mint that never answers times out with problem d; Try again connects", async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    let holding = true;
    let releaseAll: (() => void) | null = null;
    const gate = new Promise<void>((r) => (releaseAll = r));
    let mints = 0;
    await page.route("**/mycallhelper/api/session", async (route) => {
      mints += 1;
      if (holding) {
        await gate;
        await route.continue().catch(() => {});
        return;
      }
      await route.continue();
    });
    // One navigation: the shell's SessionBootstrap and the listening start share the same page.
    await page.addInitScript(() => {
      try {
        sessionStorage.setItem("mch.startIntent", String(Date.now()));
      } catch {
        // about:blank: no storage
      }
    });
    await page.goto(`${APP}listening`);
    await expect.poll(() => mints).toBeGreaterThanOrEqual(1);
    // Wait until the microphone has opened and the start is waiting on the token mint.
    await expect.poll(() => page.evaluate(() => (window as unknown as { __fake: { gum: number } }).__fake.gum)).toBeGreaterThanOrEqual(1);
    await page.waitForTimeout(300);
    expect(mints, "the shell prefetch and the start share one token mint").toBe(1);
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    await page.clock.fastForward(11_000);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 5_000 });
    holding = false;
    releaseAll?.();

    await page.getByTestId("problem-d").getByRole("button", { name: "Try again" }).click();
    await waitConnected(page, 1);
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
    expect(mints).toBeGreaterThanOrEqual(2);
  });

  test("a secret route that never answers times out with problem d; Try again mints a secret and connects", async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    let releaseFirst: (() => void) | null = null;
    let secrets = 0;
    await page.route("**/api/transcription/secret", async (route) => {
      secrets += 1;
      if (secrets === 1) {
        await new Promise<void>((r) => (releaseFirst = r));
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: "first-secret" }) }).catch(() => {});
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: "retry-secret" }) });
    });
    await gotoListening(page);
    await expect.poll(() => secrets).toBe(1);
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    expect(await pcs(page)).toHaveLength(0);
    await page.clock.fastForward(16_000);
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 5_000 });
    expect(await pcs(page), "no connection was opened with a missing secret").toHaveLength(0);
    releaseFirst?.();

    await page.getByTestId("problem-d").getByRole("button", { name: "Try again" }).click();
    await waitConnected(page, 1);
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
    expect(secrets).toBe(2);
  });
});

test.describe("connection drops", () => {
  test("a failed connection whose data channel then closes stays problem d, not the stopped card; Try again carries on", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    await hear(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
    const id = (await activeCallId(page))!;

    await setConnection(page, "failed");
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 2_000 });
    // In a browser, ICE failure closes the SCTP data channel as well.
    await page.evaluate(() => {
      const pc = (window as unknown as { __fake: { pcs: FakePc[] } }).__fake.pcs.at(-1)!;
      pc.dc.readyState = "closed";
      pc.dc.onclose?.(new Event("close"));
    });
    await page.waitForTimeout(400);
    await expect(page.getByTestId("problem-d")).toBeVisible();
    await expect(page.getByTestId("session-stopped")).toHaveCount(0);
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-problem", "d");

    await page.getByTestId("problem-d").getByRole("button", { name: "Try again" }).click();
    await waitConnected(page, 2);
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
    expect(await activeCallId(page)).toBe(id);
    await expect(page.getByTestId("note")).toHaveCount(1);
  });
});

test.describe("commit boundaries and saving", () => {
  test("Stop listening waits for the stop commit's words before saving the call", async ({ page }) => {
    test.setTimeout(60_000);
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    const id = (await activeCallId(page))!;
    const commitCount = () =>
      page.evaluate(() => {
        const pc = (window as unknown as { __fake?: { pcs: FakePc[] } }).__fake?.pcs.at(-1);
        return pc ? pc.dc.sent.filter((m) => m.includes("input_audio_buffer.commit")).length : -1;
      });
    // The fake microphone's tone reaches the commit policy: it sends its first commit.
    await expect.poll(commitCount, { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
    const firstCommits = await commitCount();
    await page.evaluate(() => {
      const pc = (window as unknown as { __fake: { pcs: FakePc[] } }).__fake.pcs.at(-1)!;
      pc.emit({ type: "input_audio_buffer.committed", item_id: "policy-1" });
      pc.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "policy-1", transcript: "First words." });
    });
    await expect(page.getByTestId("full-text")).toContainText("First words.");
    // The caller keeps talking: speech is pending again when Stop listening is pressed.
    await page.waitForTimeout(250);
    await page.getByTestId("stop-listening").click();
    await expect.poll(commitCount, { timeout: 3_000 }).toBeGreaterThanOrEqual(firstCommits + 1);

    // The stop commit's server events are slow: the screen waits for them instead of saving early.
    await page.waitForTimeout(1_200);
    expect(new URL(page.url()).pathname, "still waiting for the last words").toMatch(/\/listening$/);
    await page.evaluate(() => {
      const pc = (window as unknown as { __fake: { pcs: FakePc[] } }).__fake.pcs.at(-1)!;
      pc.emit({ type: "input_audio_buffer.committed", item_id: "stop-1" });
      pc.emit({ type: "conversation.item.input_audio_transcription.delta", item_id: "stop-1", delta: "Read me the code." });
      pc.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "stop-1", transcript: "Read me the code." });
    });
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 15_000 });
    await expect(page.getByTestId("call-title")).toBeVisible({ timeout: 15_000 });
    const saved = await storedCall(page, id);
    expect(saved?.fullText).toContain("First words.");
    expect(saved?.fullText, "the last commit's words are saved").toContain("Read me the code.");
  });

  test("a late delta for an already completed item does not duplicate its words", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    await page.evaluate(() => {
      const pc = (window as unknown as { __fake: { pcs: FakePc[] } }).__fake.pcs.at(-1)!;
      pc.emit({ type: "input_audio_buffer.committed", item_id: "item_late" });
      pc.emit({ type: "conversation.item.input_audio_transcription.delta", item_id: "item_late", delta: "Hello there." });
      pc.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "item_late", transcript: "Hello there." });
    });
    await expect(page.getByTestId("full-text")).toContainText("Hello there.");
    await page.evaluate(() => {
      const pc = (window as unknown as { __fake: { pcs: FakePc[] } }).__fake.pcs.at(-1)!;
      pc.emit({ type: "conversation.item.input_audio_transcription.delta", item_id: "item_late", delta: " Extra words." });
    });
    await page.waitForTimeout(400);
    const text = ((await page.getByTestId("full-text").textContent()) ?? "").trim();
    expect(text).toBe("Hello there.");
  });

  test("the microphone ending while a hang-up is saving shows no problem card", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    await hear(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
    await holdSaves(page);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("stop-listening")).toBeDisabled();
    await page.evaluate(() => {
      const track = (window as unknown as { __fake: { tracks: MediaStreamTrack[] } }).__fake.tracks.at(-1)!;
      track.stop();
      track.dispatchEvent(new Event("ended"));
    });
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid^="problem-"]')).toHaveCount(0);
    await expect(page.getByTestId("listening-pill")).not.toHaveAttribute("data-problem", /./);
    await releaseSaves(page);
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 15_000 });
    await expect(page.getByTestId("call-title")).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("microphone stopped", () => {
  test("a failed Try again after f closes the new microphone instead of leaving it live", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    await hear(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });

    // The phone ends the microphone, then the page comes back: problem f.
    await page.evaluate(() => {
      const fake = (window as unknown as { __fake: { hidden: boolean; tracks: MediaStreamTrack[] } }).__fake;
      fake.hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
      const track = fake.tracks.at(-1)!;
      track.stop();
      track.dispatchEvent(new Event("ended"));
      fake.hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(page.getByTestId("problem-f")).toBeVisible({ timeout: 10_000 });

    // Try again opens a new microphone, but the secret route fails: f stays with its failed text.
    await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 500, body: "" }));
    const gumBefore = await page.evaluate(() => (window as unknown as { __fake: { gum: number } }).__fake.gum);
    await page.getByTestId("problem-f").getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("problem-f")).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __fake: { gum: number } }).__fake.gum)).toBe(gumBefore + 1);
    await expect(page.getByTestId("problem-f").locator(".problem-text")).toHaveText("It didn't start again. Press Try again.", { timeout: 10_000 });
    const state = await page.evaluate(() => {
      const fake = (window as unknown as { __fake: { tracks: MediaStreamTrack[] } }).__fake;
      return fake.tracks.map((t) => t.readyState);
    });
    expect(state.at(-1), "the new microphone is stopped after the failed retry").toBe("ended");
  });
});

test.describe("show listening only once connected", () => {
  test("a real call shows the listening screen and pill only once the session is connected", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    let releaseSdp: (() => void) | null = null;
    let offers = 0;
    await page.route("https://api.openai.com/v1/realtime/calls", async (route) => {
      offers += 1;
      await new Promise<void>((r) => (releaseSdp = r));
      await route.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake-answer" }).catch(() => {});
    });
    await gotoListening(page);
    await expect.poll(() => offers).toBe(1);
    // The handshake is still running: nothing says "Listening" or "I can hear the call.".
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    await expect(page.getByTestId("listening")).toHaveCount(0);
    await expect(page.getByTestId("hearing-line")).toHaveCount(0);
    releaseSdp?.();
    await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("listening")).toBeVisible();
    await expect(page.getByTestId("hearing-line")).toBeVisible();
    await waitConnected(page, 1);
  });
});

test.describe("transcript cleanup (live-proof artifacts)", () => {
  test("drops a lone non-Latin character hallucinated on trailing silence, keeps real words", () => {
    expect(dropStrayTrailingChar("And we will have this sorted out in no time at all. 哦")).toBe(
      "And we will have this sorted out in no time at all.",
    );
    expect(dropStrayTrailingChar("哦")).toBe("");
    expect(dropStrayTrailingChar("J'ai à dire. y")).toBe("J'ai à dire. y");
    expect(cleanCompletedTranscript("no time at all. 哦", "en")).toBe("no time at all.");
  });

  test("collapses a lowercase one-word sentence repeated at a boundary, leaves real repeats", () => {
    expect(collapseRepeatedWordSentence("so I can fix it. it.")).toBe("so I can fix it.");
    expect(collapseRepeatedWordSentence("No. No.")).toBe("No. No.");
    expect(collapseRepeatedWordSentence("Tuesday at ten thirty. Tuesday at ten thirty.")).toBe(
      "Tuesday at ten thirty. Tuesday at ten thirty.",
    );
    expect(collapseRepeatedWordSentence("Hello. it. it.")).toBe("Hello. it. it.");
    expect(collapseLeadingRepeat("so I can fix it.", "it. We've texted you.")).toBe("We've texted you.");
    expect(collapseLeadingRepeat("so I can fix it.", "it.")).toBe("");
    expect(collapseLeadingRepeat("No.", "No. thanks")).toBe("No. thanks");
    expect(collapseLeadingRepeat("so I can fix it.", "We've texted you.")).toBe("We've texted you.");
  });

  test("the listening path cleans both artifacts before the text is shown and saved", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await openRealListening(page);
    const emit = (item_id: string, transcript: string) =>
      page.evaluate(
        ({ item_id, transcript }) => {
          const pc = (window as unknown as { __fake: { pcs: FakePc[] } }).__fake.pcs.at(-1)!;
          pc.emit({ type: "input_audio_buffer.committed", item_id });
          pc.emit({ type: "conversation.item.input_audio_transcription.completed", item_id, transcript });
        },
        { item_id, transcript },
      );
    await emit("c1", "I just need you to install AnyDesk so I can fix it. it.");
    await expect(page.getByTestId("full-text")).toHaveText("I just need you to install AnyDesk so I can fix it.");
    await emit("c2", "it. We've texted you a code.");
    await expect(page.getByTestId("full-text")).toHaveText(
      "I just need you to install AnyDesk so I can fix it. We've texted you a code.",
    );
    await emit("c3", "You need to do this in the next ten minutes. 哦");
    await expect(page.getByTestId("full-text")).toHaveText(
      "I just need you to install AnyDesk so I can fix it. We've texted you a code. You need to do this in the next ten minutes.",
    );
    await emit("c4", "哦");
    await page.waitForTimeout(300);
    await expect(page.getByTestId("full-text")).toHaveText(
      "I just need you to install AnyDesk so I can fix it. We've texted you a code. You need to do this in the next ten minutes.",
    );
  });
});

test.describe("screen wake lock", () => {
  test("released when listening stops itself, re-acquired by Start again", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __wake: { requests: number; releases: number } };
      w.__wake = { requests: 0, releases: 0 };
      Object.defineProperty(navigator, "wakeLock", {
        configurable: true,
        value: {
          request: async () => {
            w.__wake.requests += 1;
            return {
              release: async () => {
                w.__wake.releases += 1;
              },
            };
          },
        },
      });
    });
    await page.clock.install();
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 10_000 });
    const wake = () => page.evaluate(() => (window as unknown as { __wake: { requests: number; releases: number } }).__wake);
    await expect.poll(async () => (await wake()).requests).toBe(1);

    await page.clock.fastForward(45 * 60_000);
    await expect(page.getByTestId("session-stopped")).toBeVisible({ timeout: 5_000 });
    await expect.poll(async () => (await wake()).releases, "wake lock released when listening stopped").toBeGreaterThanOrEqual(1);

    await page.getByTestId("start-again").click();
    await expect(page.getByTestId("session-stopped")).toHaveCount(0, { timeout: 5_000 });
    await expect.poll(async () => (await wake()).requests).toBe(2);
  });
});
