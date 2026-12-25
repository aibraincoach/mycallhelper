import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP } from "./helpers";
import { sampleReply, SAMPLE_LINES } from "./listening-script";
import { hear, installFakeCall, routeFakeCall } from "./73-real-path";

// Slice 415 (issue 415): the microphone hold while the connection opens.
// Keyless: the real hold, the real listen.ts and the real session run against
// the fake microphone and fake WebRTC from tests/73-real-path.ts.

test.use({
  launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  // Aborted and failed requests log browser errors on purpose.
  allowedConsoleErrors: [/Failed to load resource|Failed to fetch|net::ERR_|status of 5\d\d/],
});

type SpyWindow = {
  __stopped: MediaStreamTrack[];
  __fake: { gum: number; tracks: MediaStreamTrack[]; pcs: { closed: boolean }[] };
};

/** Record every stopped audio track, so the hold's track can be told from the microphone's. */
async function installStopSpy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as SpyWindow;
    w.__stopped = [];
    const orig = MediaStreamTrack.prototype.stop;
    MediaStreamTrack.prototype.stop = function (this: MediaStreamTrack) {
      w.__stopped.push(this);
      return orig.call(this);
    };
  });
}

/** Held tracks stopped: stopped tracks that are not the microphone's own. */
const heldStopped = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const w = window as unknown as SpyWindow;
    return w.__stopped.filter((t) => !w.__fake.tracks.includes(t)).length;
  });

/** The microphone's own tracks stopped. */
const micStopped = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const w = window as unknown as SpyWindow;
    return w.__stopped.filter((t) => w.__fake.tracks.includes(t)).length;
  });

const pcCount = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as SpyWindow).__fake.pcs.length);

async function gotoListeningWithPress(page: Page): Promise<void> {
  if (!page.url().startsWith("http")) await page.goto(APP);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
}

test("a start that fails drops its hold; Try again connects and hears on a fresh hold", async ({ page }) => {
  await installFakeCall(page);
  await installStopSpy(page);
  const log = await routeFakeCall(page, sampleReply);
  let offers = 0;
  await page.route("https://api.openai.com/v1/realtime/calls", async (route) => {
    offers += 1;
    if (offers === 1) return route.abort();
    return route.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake-answer" });
  });

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
  expect(offers).toBe(1);
  expect(await heldStopped(page), "the failed start empties its hold").toBeGreaterThanOrEqual(1);
  expect(await micStopped(page), "the microphone stays open for Try again").toBe(0);

  await page.getByTestId("connect-try-again").click();
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 20_000 });
  expect(offers, "Try again opens exactly one new session").toBe(2);
  expect(log.secrets, "one secret per attempt").toBe(2);
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});

test("without audio worklets the microphone goes straight to the connection", async ({ page }) => {
  await installFakeCall(page);
  await page.addInitScript(() => {
    Object.defineProperty(AudioContext.prototype, "audioWorklet", {
      configurable: true,
      get() {
        throw new Error("no worklets here");
      },
    });
  });
  await routeFakeCall(page, sampleReply);

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 20_000 });
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});

test("an engine that runs but delivers nothing sends the microphone directly", async ({ page }) => {
  await installFakeCall(page);
  await installStopSpy(page);
  await page.addInitScript(() => {
    // The engine runs, but nothing at all reaches the holder: only the holder
    // loads a worklet, so only its context gets a source that delivers no
    // frames. The session's own level meter is left alone.
    const w = window as unknown as {
      __holders: WeakSet<AudioWorklet>;
      __started: boolean;
    };
    w.__holders = new WeakSet();
    w.__started = false;
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = function (this: AudioWorklet, ...a: [string]) {
      w.__holders.add(this);
      return add.apply(this, a as unknown as [string, Record<string, string>?]);
    };
    const orig = AudioContext.prototype.createMediaStreamSource;
    AudioContext.prototype.createMediaStreamSource = function (this: AudioContext, stream: MediaStream) {
      if (w.__holders.has(this.audioWorklet))
        return { connect() {}, disconnect() {} } as unknown as MediaStreamAudioSourceNode;
      return orig.call(this, stream);
    };
    // The holder flips its own flag on this message; record it too, so the
    // run log shows whether the holder ever counted as started.
    const desc = Object.getOwnPropertyDescriptor(MessagePort.prototype, "onmessage")!;
    Object.defineProperty(MessagePort.prototype, "onmessage", {
      configurable: true,
      get(this: MessagePort) { return desc.get!.call(this); },
      set(this: MessagePort, handler: ((e: MessageEvent) => void) | null) {
        const wrapped = handler
          ? (e: MessageEvent) => {
              if (e.data === "started") w.__started = true;
              return handler.call(this, e);
            }
          : null;
        desc.set!.call(this, wrapped);
      },
    });
  });
  await routeFakeCall(page, sampleReply);
  // The fake sender records nothing, so give it a replaceTrack that does:
  // the direct path swaps the hold's track for the microphone's own.
  await page.evaluate(() => {
    const w = window as unknown as { __senderTracks: MediaStreamTrack[] };
    w.__senderTracks = [];
    const proto = window.RTCPeerConnection.prototype as unknown as {
      addTrack(t: MediaStreamTrack, s: MediaStream): unknown;
    };
    const origAdd = proto.addTrack;
    proto.addTrack = function (t: MediaStreamTrack, s: MediaStream) {
      const sender = origAdd.call(this, t, s);
      return {
        ...(typeof sender === "object" && sender !== null ? sender : {}),
        replaceTrack: (nt: MediaStreamTrack) => {
          w.__senderTracks.push(nt);
          return Promise.resolve();
        },
      };
    };
  });

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 20_000 });
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
  expect(await micStopped(page), "the direct microphone stays open").toBe(0);
  const proof = await page.evaluate(() => {
    const w = window as unknown as {
      __senderTracks: MediaStreamTrack[];
      __fake: { tracks: MediaStreamTrack[] };
      __started: boolean;
    };
    const last = w.__senderTracks.at(-1);
    return { direct: !!last && w.__fake.tracks.includes(last), started: w.__started };
  });
  console.log(`2b started=${proof.started} direct=${proof.direct}`);
  expect(proof.direct, "the microphone's own track is sent").toBe(true);
});

test("Cancel while connecting empties the hold; the next press hears at once", async ({ page }) => {
  await installFakeCall(page);
  await installStopSpy(page);
  await routeFakeCall(page, sampleReply);
  let secrets = 0;
  let releaseSecret: (() => void) | null = null;
  await page.route("**/api/transcription/secret", async (route) => {
    secrets += 1;
    await new Promise<void>((r) => (releaseSecret = r));
    await route
      .fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: "late-secret" }) })
      .catch(() => {});
  });

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listen-connecting")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => secrets).toBe(1);
  await page.getByTestId("cancel-connecting").click();
  await expect(page.getByTestId("listen-connect-area")).toHaveCount(0, { timeout: 10_000 });
  await expect
    .poll(() => heldStopped(page), { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);

  // The abandoned fetch lands after the cancel: it must open nothing.
  (releaseSecret as (() => void) | null)?.();
  await page.waitForTimeout(1000);
  expect(await pcCount(page), "the cancelled start never opens a connection").toBe(0);

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 20_000 });
  expect(await pcCount(page), "exactly one connection").toBe(1);
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});

test("two presses on Try again open no more than one session", async ({ page }) => {
  await installFakeCall(page);
  const log = await routeFakeCall(page, sampleReply);
  let offers = 0;
  await page.route("https://api.openai.com/v1/realtime/calls", async (route) => {
    offers += 1;
    if (offers === 1) return route.abort();
    return route.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake-answer" });
  });

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
  const retry = page.getByTestId("connect-try-again");
  await retry.click();
  await retry.click({ force: true }).catch(() => {});
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 20_000 });
  expect(offers, "the double press retries once").toBe(2);
  expect(log.secrets, "one secret per attempt").toBe(2);
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});
