import { waitForWarningScrollHold } from "./helpers";
// Checked against V5: all 22 existing lifecycle and recovery tests pass unchanged.
import { previewLang } from "./i18n-helpers";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type ReplyFor, settledCallPress } from "./listening-script";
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

/** Issue 281: the text of the transcript rows in the listening Everything said view. */
async function transcriptText(page: Page): Promise<string> {
  return (await page.getByTestId("live-finished").innerText()).trim();
}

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
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
}

test.describe("startup failures and slow network", () => {
  test("a failed SDP exchange closes the RTCPeerConnection it opened and shows the connecting failed card", async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await page.route("https://api.openai.com/v1/realtime/calls", (route) => route.abort());
    await gotoListening(page);
    const failed = page.getByTestId("listen-connect-failed");
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed.getByRole("heading")).toHaveText("I couldn't start listening");
    await expect(failed).toContainText("Check your internet, then press Try again.");
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    await expect(page.getByTestId("session-stopped")).toHaveCount(0);
    // V5 Title grows at every text step; no old font cap.
    for (const [width, want] of [[390, [26, 32.5, 39, 45.5, 52]], [430, [26, 32.5, 39, 45.5, 52]], [1366, [26, 32.5, 39, 45.5, 52]]] as const)
      for (const [step, size] of want.entries()) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
        const got = await failed.getByRole("heading").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(got, `heading ${width} step ${step}`).toBeCloseTo(size, 1);
      }
    const list = await pcs(page);
    expect(list).toHaveLength(1);
    expect(list[0].closed, "the failed start closed its connection").toBe(true);
  });

  test("an SDP exchange that never answers times out: the connecting failed card, the connection is closed, Try again connects", async ({ page }) => {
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
    // Not connected yet: the connecting state shows, never a timer or "Listening".
    await expect(page.getByTestId("listen-connecting")).toBeVisible();
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    await page.clock.fastForward(16_000);
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 5_000 });
    const list = await pcs(page);
    expect(list).toHaveLength(1);
    expect(list[0].closed, "the timed-out start closed its connection").toBe(true);
    const releaseTimedOutStart = releaseFirst as (() => void) | null;
    releaseTimedOutStart?.();

    await settledCallPress(page.getByTestId("connect-try-again"));
    await waitConnected(page, 2);
    await expect(page.getByTestId("listen-connect-failed")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId("listening-pill")).toContainText("Listening");
    expect(offers).toBe(2);
  });

  test("a session token mint that never answers times out with the connecting failed card; Try again connects", async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    let holding = true;
    let releaseAll: (() => void) | null = null;
    const gate = new Promise<void>((r) => (releaseAll = r));
    let mints = 0;
    await page.route("**/api/session", async (route) => {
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
    await expect(page.getByTestId("listen-connecting")).toBeVisible();
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    await page.clock.fastForward(11_000);
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 5_000 });
    holding = false;
    const releaseHeldMint = releaseAll as (() => void) | null;
    releaseHeldMint?.();

    await settledCallPress(page.getByTestId("connect-try-again"));
    await waitConnected(page, 1);
    await expect(page.getByTestId("listen-connect-failed")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId("listening-pill")).toContainText("Listening");
    expect(mints).toBeGreaterThanOrEqual(2);
  });

  test("a secret route that never answers times out with the connecting failed card; Try Again mints a secret and connects", async ({ page }) => {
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
    await expect(page.getByTestId("listen-connecting")).toBeVisible();
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    expect(await pcs(page)).toHaveLength(0);
    await page.clock.fastForward(16_000);
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 5_000 });
    expect(await pcs(page), "no connection was opened with a missing secret").toHaveLength(0);
    const releaseHeldSecret = releaseFirst as (() => void) | null;
    releaseHeldSecret?.();

    await settledCallPress(page.getByTestId("connect-try-again"));
    await waitConnected(page, 1);
    await expect(page.getByTestId("listen-connect-failed")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId("listening-pill")).toContainText("Listening");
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

    await settledCallPress(page.getByTestId("listening-try-again"));
    await waitConnected(page, 2);
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
    expect(await activeCallId(page)).toBe(id);
    await expect(page.getByTestId("note")).toHaveCount(1);
  });
});

test.describe("commit boundaries and saving", () => {
  test("530 high contrast: disabling the secondary Stop keeps its edge and size", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "high" });
    await routeChecks(page, growingReply);
    await openScripted(page, { helper: SARAH });
    await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
    const stop = page.getByTestId("stop-listening");
    await expect(stop).toBeEnabled();
    for (const step of [0, 4]) {
      await page.evaluate((n) => { document.documentElement.dataset.textStep = String(n); }, step);
      const boxes = await stop.evaluate((el: HTMLButtonElement) => {
        const size = () => {
          const rect = el.getBoundingClientRect();
          const styles = getComputedStyle(el);
          return { width: rect.width, height: rect.height, edge: styles.borderTopWidth };
        };
        const enabled = size();
        // Isolate the saving control's disabled styling with the same label and viewport.
        // The ordinary end-call flow replaces the Stop bar with the after-call bar at once.
        el.disabled = true;
        const disabled = size();
        el.disabled = false;
        return { enabled, disabled };
      });
      expect(parseFloat(boxes.enabled.edge)).toBeGreaterThanOrEqual(1);
      await expect(stop).toHaveCSS("border-top-color", "rgb(0, 0, 0)");
      expect(boxes.disabled, `text step ${step}: disabling Stop preserves the edge and box`).toEqual(boxes.enabled);
    }
  });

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
    await expect(page.getByTestId("live-finished")).toContainText("First words.");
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
    // The final words are STOP: the completed-call warning stays on screen
    // until the person chooses to see the summary.
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    await settledCallPress(page.getByTestId("after-see"));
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
    await expect(page.getByTestId("live-finished")).toContainText("Hello there.");
    await page.evaluate(() => {
      const pc = (window as unknown as { __fake: { pcs: FakePc[] } }).__fake.pcs.at(-1)!;
      pc.emit({ type: "conversation.item.input_audio_transcription.delta", item_id: "item_late", delta: " Extra words." });
    });
    await page.waitForTimeout(400);
    const text = await transcriptText(page);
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
    // V4-5: the after-call card shows at once (the save runs in parallel) and the Stop pill
    // is replaced by Stay here / Open now.
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("stop-listening")).toHaveCount(0);
    await page.evaluate(() => {
      const track = (window as unknown as { __fake: { tracks: MediaStreamTrack[] } }).__fake.tracks.at(-1)!;
      track.stop();
      track.dispatchEvent(new Event("ended"));
    });
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid^="problem-"]')).toHaveCount(0);
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Call ended");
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
    await settledCallPress(page.getByTestId("listening-try-again"));
    await expect(page.getByTestId("problem-f")).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __fake: { gum: number } }).__fake.gum)).toBe(gumBefore + 1);
    await expect(page.getByTestId("problem-f").locator("p")).toHaveText("It didn't start again — I'm sorry. Please press Try again.", { timeout: 10_000 });
    const state = await page.evaluate(() => {
      const fake = (window as unknown as { __fake: { tracks: MediaStreamTrack[] } }).__fake;
      return fake.tracks.map((t) => t.readyState);
    });
    expect(state.at(-1), "the new microphone is stopped after the failed retry").toBe("ended");
  });
});

/** Hold every SDP offer until released, one resolver per offer (index from 0). */
async function holdOffers(page: Page): Promise<{ offers: () => number; release: (i?: number) => void }> {
  const releases: Array<() => void> = [];
  let count = 0;
  await page.route("https://api.openai.com/v1/realtime/calls", async (route) => {
    const i = count;
    count += 1;
    await new Promise<void>((r) => {
      releases[i] = r;
    });
    await route.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake-answer" }).catch(() => {});
  });
  return {
    offers: () => count,
    release: (i = 0) => releases[i]?.(),
  };
}

test.describe("connecting state (designer 4:02Z)", () => {
  test("V5 at 390x844: plain connecting card, no running time, pinned Cancel; then connected", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    const sdp = await holdOffers(page);
    await gotoListening(page);
    await expect.poll(sdp.offers).toBe(1);

    // The same shell; nothing claims to hear the call yet.
    await expect(page.getByTestId("listening")).toBeVisible();
    await expect(page.getByTestId("connecting-bar-label")).toHaveText("Connecting…");
    // V4: "Say this first" is gone; the V4 pill shows "Listening" only once connected.
    await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    await expect(page.getByTestId("bar-status")).toHaveCount(0);
    await expect(page.getByTestId("status-ok")).toHaveCount(0);
    await expect(page.getByTestId("listen-bar")).toBeVisible();
    expect(await page.locator("body").innerText()).not.toContain("I can hear the call");

    const block = page.getByTestId("listen-connecting");
    await expect(block).toBeVisible();
    await expect(block).toHaveAttribute("role", "status");
    await expect(block).toHaveAttribute("aria-live", "polite");
    await expect(block).toHaveAttribute("aria-busy", "true");
    const m = await page.evaluate(() => {
      const block = document.querySelector<HTMLElement>('[data-testid="listen-connecting"]')!;
      const line = block.querySelector<HTMLElement>("h2")!;
      const hint = block.querySelector<HTMLElement>('[data-testid="connecting-hint"]')!;
      const label = document.querySelector<HTMLElement>('[data-testid="connecting-bar-label"]')!;
      const cancel = document.querySelector<HTMLElement>('[data-testid="cancel-connecting"]')!;
      const rect = cancel.getBoundingClientRect();
      const cs = (el: Element) => getComputedStyle(el);
      return {
        bars: block.querySelector('[data-testid="connecting-bars"]') !== null,
        line: { text: line.textContent, size: cs(line).fontSize, weight: cs(line).fontWeight, color: cs(line).color },
        hint: { text: hint.textContent, size: cs(hint).fontSize, color: cs(hint).color },
        label: { text: label.textContent, size: cs(label).fontSize, color: cs(label).color },
        cancel: { text: cancel.textContent, bg: cs(cancel).backgroundColor, color: cs(cancel).color, h: rect.height, box: [rect.x, rect.y, rect.width, rect.height] },
        focused: document.activeElement?.getAttribute("data-testid"),
        timer: document.querySelector('[data-testid="listening-timer"]') !== null,
        barStatus: document.querySelector('[data-testid="bar-status"]') !== null,
      };
    });
    expect(m.bars).toBe(false);
    expect(m.line).toEqual({ text: "Getting ready to listen", size: "26px", weight: "700", color: "rgb(28, 27, 24)" });
    expect(m.hint).toEqual({ text: "This takes a few seconds.", size: "20px", color: "rgb(28, 27, 24)" });
    expect(m.label).toEqual({ text: "Connecting…", size: "20px", color: "rgb(28, 27, 24)" });
    expect(m.cancel.text).toBe("Cancel");
    expect(m.cancel.bg, "secondary white").toBe("rgb(255, 255, 255)");
    expect(m.cancel.color).toBe("rgb(28, 27, 24)");
    expect(m.cancel.h).toBeGreaterThanOrEqual(56);
    expect(m.focused).toBe("cancel-connecting");
    expect(m.timer).toBe(false);
    expect(m.barStatus).toBe(false);

    // Connect: the title changes, the timer starts at 0:00, status + Stop appear, bars are green.
    sdp.release();
    await expect(page.getByTestId("listening-pill")).toContainText("Listening", { timeout: 10_000 });
    await expect(page.getByTestId("listen-connecting")).toHaveCount(0);
    await expect(page.getByTestId("recording-reminder")).toBeVisible();
    // #379 after acknowledging the reminder: no safe verdict before a check answers.
    await settledCallPress(page.getByTestId("said-it"));
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("Checking…");
    const pill = page.getByTestId("listening-pill");
    await expect(pill).toBeVisible();
    await expect(pill).toContainText("Listening");
    await expect(page.getByTestId("listening-timer")).toHaveText(/0:0[0-1]$/);
    const after = await page.evaluate(() => {
      const stop = document.querySelector<HTMLElement>('[data-testid="stop-listening"]')!;
      const r = stop.getBoundingClientRect();
      return { box: [r.x, r.y, r.width, r.height], text: stop.textContent };
    });
    expect(after.text).toBe("Stop listening");
    // Cancel sits in the Stop pill's place: same height, same right edge and vertical position
    // (the width follows the label; "Cancel" is wider than "Stop").
    expect(after.box[1]).toBe(m.cancel.box[1]);
    expect(after.box[3]).toBe(m.cancel.box[3]);
    expect(after.box[0] + after.box[2]).toBeCloseTo(m.cancel.box[0] + m.cancel.box[2], 0);
    await waitConnected(page, 1);
    await hear(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
  });

  test("after 8s the hint changes; after 15s the failed card replaces the bars; Try again is busy then connects", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    const sdp = await holdOffers(page);
    await gotoListening(page);
    await expect.poll(sdp.offers).toBe(1);
    await expect(page.getByTestId("connecting-hint")).toHaveText("This takes a few seconds.");
    await page.clock.fastForward(8_000);
    await expect(page.getByTestId("connecting-hint")).toHaveText("Still connecting. Keep this page open.");
    await page.clock.fastForward(4_000);
    await expect(page.getByTestId("listen-connecting")).toBeVisible();
    await page.clock.fastForward(4_000);
    const failed = page.getByTestId("listen-connect-failed");
    await expect(failed).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("listen-connecting")).toHaveCount(0);
    await expect(failed.getByRole("heading")).toHaveText("I couldn't start listening");
    await expect(failed).toContainText("Check your internet, then press Try again.");
    await expect(page.getByTestId("listening-status")).toHaveText("Not listening");
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);
    await expect(page.getByTestId("listen-bar")).toBeVisible();
    await expect(page.getByTestId("listening-status")).toHaveText("Not listening");
    await expect(page.getByTestId("connect-close")).toBeVisible();
    await expect(page.getByTestId("cancel-connecting")).toHaveCount(0);
    await expect(page.getByTestId("top-connecting")).toHaveCount(0);
    const card = await page.evaluate(() => {
      const tryAgain = document.querySelector<HTMLElement>('[data-testid="connect-try-again"]')!;
      const back = document.querySelector<HTMLElement>('[data-testid="connect-go-back"]');
      const r = tryAgain.getBoundingClientRect();
      return {
        tryAgain: { text: tryAgain.textContent, h: r.height, bg: getComputedStyle(tryAgain).backgroundColor, radius: getComputedStyle(tryAgain).borderRadius },
        back: back !== null,
        focused: document.activeElement?.getAttribute("data-testid"),
      };
    });
    expect(card.tryAgain.text).toBe("Try again");
    expect(card.tryAgain.h).toBeGreaterThanOrEqual(56);
    expect(card.tryAgain.bg).toBe("rgb(31, 92, 70)");
    expect(card.tryAgain.radius).toBe("12px");
    expect(card.back, "Go back leaves the card while Close is in the bar").toBe(false);
    expect(card.focused, "focus moves to Try again when the connecting bar clears").toBe("connect-try-again");

    // Try again: busy with aria-busy and "Trying again…", the card stays until it connects.
    await settledCallPress(page.getByTestId("connect-try-again"));
    await expect.poll(sdp.offers).toBe(2);
    const tryAgain = page.getByTestId("connect-try-again");
    await expect(tryAgain).toBeDisabled();
    await expect(tryAgain).toHaveAttribute("aria-busy", "true");
    await expect(tryAgain).toHaveText("Trying again…");
    await expect(failed).toBeVisible();
    sdp.release(0); // the superseded first attempt lands and closes itself
    sdp.release(1);
    await expect(page.getByTestId("listening-pill")).toContainText("Listening", { timeout: 10_000 });
    await expect(failed).toHaveCount(0);
    await expect(page.getByTestId("listening-pill")).toBeVisible();
    await waitConnected(page, 2);
  });

  test("Cancel and Close return to where they came from and stop the microphone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    const sdp = await holdOffers(page);
    await gotoListening(page);
    await expect.poll(sdp.offers).toBe(1);
    await page.evaluate(() => {
      const track = (window as unknown as { __fake: { tracks: MediaStreamTrack[] } }).__fake.tracks.at(-1)!;
      const stop = track.stop.bind(track);
      track.stop = () => {
        sessionStorage.setItem("__micStoppedOnCancel", "1");
        stop();
      };
    });
    await settledCallPress(page.getByTestId("cancel-connecting"));
    await expect(page).toHaveURL(/\/my-calls$/);
    expect(await page.evaluate(() => sessionStorage.getItem("__micStoppedOnCancel")), "the microphone is stopped on Cancel").toBe("1");
    await expect(page.getByTestId("listening-pill")).toHaveCount(0);

    // Close from the failed bar does the same.
    await page.unroute("https://api.openai.com/v1/realtime/calls");
    await page.route("https://api.openai.com/v1/realtime/calls", (route) => route.abort());
    await gotoListening(page);
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 15_000 });
    await settledCallPress(page.getByTestId("connect-close"));
    await expect(page).toHaveURL(/\/my-calls$/);
  });

  test("reduced motion: the connecting card stays still and there is no fade overlay", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    const sdp = await holdOffers(page);
    await gotoListening(page);
    await expect.poll(sdp.offers).toBe(1);
    await expect(page.getByTestId("connecting-bars")).toHaveCount(0);
    await expect(page.getByTestId("listen-connecting")).toHaveCSS("animation-name", "none");
    sdp.release();
    await expect(page.getByTestId("listening-pill")).toContainText("Listening", { timeout: 10_000 });
    await expect(page.getByTestId("listen-connect-leaving")).toBeHidden();
  });

  for (const lang of ["en", "fr", "es"] as const)
    test(`issue 466: "please tell them" shows whole while connecting, with Cancel, at every size (${lang})`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await installFakeCall(page);
      await routeFakeCall(page, growingReply);
      if (lang !== "en") await previewLang(page, lang);
      const sdp = await holdOffers(page);
      await gotoListening(page);
      await expect.poll(sdp.offers).toBe(1);
      const line = page.getByTestId("connecting-tell-them");
      await expect(line).toBeVisible();
      if (lang === "en") await expect(line).toHaveText("When it starts, please tell them the call is being recorded.");
      for (const [width, height] of [[320, 568], [360, 640], [390, 844], [844, 390], [1366, 768]])
        for (const step of [0, 2, 4]) {
          let scrolled = false;
          await page.setViewportSize({ width, height });
          await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
          await gotoListening(page);
          await expect(line).toBeVisible();
          await page.evaluate(s=>document.documentElement.dataset.textStep=String(s), step);
          await page.waitForTimeout(200);
          const cell = `${width}x${height} ${100 + step * 25}%`;
          const cancel = page.getByTestId("cancel-connecting");
          await expect.soft(cancel, `${cell}: Cancel stays pinned`).toBeInViewport({ ratio: 0.99 });
          const covered = await line.evaluate(element => {
            const own = element.getBoundingClientRect();
            const scroller = element.closest(".v5-status-scroll")!;
            const view = (getComputedStyle(scroller).overflowY === "auto" ? scroller : element.closest("[data-listening-body]")!).getBoundingClientRect();
            return own.bottom > view.bottom || own.top < view.top;
          });
          const scrollPosition = () => line.evaluate(element => {
            const inner = element.closest(".v5-status-scroll")!;
            const outer = element.closest("[data-listening-body]")!;
            return inner.scrollTop + outer.scrollTop;
          });
          const before = await scrollPosition();
          scrolled ||= before > 1;
          if (covered && !scrolled) await expect.soft(page.getByTestId("more-below"), `${cell}: scroll cue`).toBeVisible();
          const cueWasVisible = await page.getByTestId("more-below").isVisible();
          if (cueWasVisible && covered) {
            await page.getByTestId("more-below").click();
            await expect(page.getByTestId("more-below")).toHaveCount(0);
          }
          await waitForWarningScrollHold(page);
          await line.scrollIntoViewIfNeeded();
          if (Math.abs((await scrollPosition()) - before) > 1) {
            scrolled = true;
            if (cueWasVisible) await expect.soft(page.getByTestId("more-below"), `${cell}: cue dismisses on first scroll`).toHaveCount(0);
          }
          await expect.soft(line, `${cell}: recording sentence can be read`).toBeInViewport({ ratio: 0.99 });
          expect.soft(await line.evaluate(el => el.scrollWidth - el.clientWidth), cell).toBeLessThanOrEqual(1);
          await expect.soft(cancel, `${cell}: Cancel remains pinned after scrolling`).toBeInViewport({ ratio: 0.99 });
          if (process.env.SAY_SHOTS && lang === "en") await page.screenshot({ path: `${process.env.SAY_SHOTS}/connecting-${width}x${height}-${100 + step * 25}.png` });
        }
    });

  test("360x780 at 200%: connecting and failed cards scroll when needed, actions stay pinned", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 360, height: 780 });
    await page.clock.install();
    await installFakeCall(page);
    await routeFakeCall(page, growingReply);
    await page.addInitScript(() => {
      try {
        localStorage.setItem("mch.settings", JSON.stringify({ textStep: 4, contrast: "normal" }));
      } catch {
        // about:blank
      }
    });
    const sdp = await holdOffers(page);
    await gotoListening(page);
    await expect.poll(sdp.offers).toBe(1);
    await expect(page.getByTestId("listen-connecting")).toBeVisible();
    const measure = () =>
      page.evaluate(() => {
        const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
        const r = (sel: string) => {
          const el = document.querySelector<HTMLElement>(sel);
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return { in: b.top >= 0 && b.bottom <= window.innerHeight + 0.5 && b.left >= 0 && b.right <= window.innerWidth + 0.5, h: b.height };
        };
        return {
          scrollH: root.scrollHeight - root.clientHeight,
          children: [...root.children].map(el => ({class:el.className, y:el.getBoundingClientRect().y, bottom:el.getBoundingClientRect().bottom, height:el.getBoundingClientRect().height})),
          root: {y:root.getBoundingClientRect().y, bottom:root.getBoundingClientRect().bottom, height:root.clientHeight},
          scrollW: root.scrollWidth - root.clientWidth,
          card: r('[data-testid="listen-connecting"], [data-testid="listen-connect-failed"]'),
          body: r("[data-listening-body]"),
          cardScroll: document.querySelector("[data-listening-body]")!.scrollHeight - document.querySelector("[data-listening-body]")!.clientHeight,
          tryAgain: r('[data-testid="connect-try-again"]'),
          goBack: r('[data-testid="connect-go-back"]'),
          close: r('[data-testid="connect-close"]'),
          cancel: r('[data-testid="cancel-connecting"]'),
        };
      });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const connecting = await measure();
    expect(connecting.scrollH, `connecting root clips ${JSON.stringify(connecting)}`).toBeLessThanOrEqual(1);
    expect(connecting.scrollW).toBeLessThanOrEqual(1);
    expect(connecting.cancel?.in).toBe(true);
    await expect(page.getByTestId("cancel-connecting")).toBeInViewport({ ratio: 0.99 });
    if (connecting.cardScroll > 1) {
      await expect(page.getByTestId("more-below")).toBeVisible();
      await waitForWarningScrollHold(page);
      await page.getByTestId("connecting-tell-them").scrollIntoViewIfNeeded();
      await expect(page.getByTestId("connecting-tell-them")).toBeInViewport({ ratio: 0.99 });
      await expect(page.getByTestId("cancel-connecting")).toBeInViewport({ ratio: 0.99 });
    } else expect(connecting.card?.in).toBe(true);

    await page.clock.fastForward(15_100);
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 5_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const failed = await measure();
    expect(failed.scrollH, `failed root clips`).toBeLessThanOrEqual(1);
    expect(failed.scrollW).toBeLessThanOrEqual(1);
    if (failed.cardScroll > 1) await expect(page.getByTestId("more-below")).toBeVisible();
    else expect(failed.card?.in).toBe(true);
    expect(failed.tryAgain?.in).toBe(true);
    expect(failed.tryAgain?.h).toBeGreaterThanOrEqual(56);
    expect(failed.goBack).toBeNull();
    expect(failed.close?.in).toBe(true);
    expect(failed.cancel).toBeNull();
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
    await expect.poll(() => transcriptText(page)).toBe("I just need you to install AnyDesk so I can fix it.");
    await emit("c2", "it. We've texted you a code.");
    await expect.poll(() => transcriptText(page)).toBe(
      "I just need you to install AnyDesk so I can fix it. We've texted you a code.",
    );
    await emit("c3", "You need to do this in the next ten minutes. 哦");
    await expect.poll(() => transcriptText(page)).toBe(
      "I just need you to install AnyDesk so I can fix it. We've texted you a code. You need to do this in the next ten minutes.",
    );
    await emit("c4", "哦");
    await page.waitForTimeout(300);
    expect(await transcriptText(page)).toBe(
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

    await settledCallPress(page.getByTestId("start-again"));
    await expect(page.getByTestId("session-stopped")).toHaveCount(0, { timeout: 5_000 });
    await expect.poll(async () => (await wake()).requests).toBe(2);
  });
});
