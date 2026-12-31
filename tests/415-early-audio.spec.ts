import { fakeStartAnswer } from "./transcription-mocks";
import { settledCallPress } from "./listening-script";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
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
  __holders: AudioContext[];
  __fake: { quiet: () => void; replaceFails: number; replaceTries: number; gum: number; tracks: MediaStreamTrack[]; pcs: { closed: boolean; sender: { track: MediaStreamTrack | null } | null }[] };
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
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
}

/** Start the way a person does: from My calls, so Cancel comes back to the same page and its records. */
async function pressStart(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Start listening" }).first().click();
}

/** Let the holder finish loading before a holder-dependent fake call opens. */
async function watchModuleSettlement(page: Page): Promise<void> {
  if (process.env.MCH_DELAY_WORKLET) await delayWorklet(page);
  await page.addInitScript(() => {
    const w = window as unknown as { __pendingWorklets: number };
    w.__pendingWorklets = 0;
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = async function (...args) {
      w.__pendingWorklets += 1;
      try {
        await add.apply(this, args);
      } finally {
        w.__pendingWorklets -= 1;
      }
    };
  });
}

async function waitForModuleSettlement(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as { __pendingWorklets: number }).__pendingWorklets === 0,
    null,
    { timeout: 8000 },
  );
}

async function holdConnectionUntilModuleSettles(page: Page): Promise<void> {
  await watchModuleSettlement(page);
  await page.route("**/api/transcription/start", async (route) => {
    await waitForModuleSettlement(page);
    await route.fallback();
  });
}

test("a start that fails drops its hold; Try again connects and hears on a fresh hold", async ({ page }) => {
  await installFakeCall(page);
  await installStopSpy(page);
  const log = await routeFakeCall(page, sampleReply);
  await watchModuleSettlement(page);
  let offers = 0;
  await page.route("**/api/transcription/start", async (route) => {
    await waitForModuleSettlement(page);
    offers += 1;
    if (offers === 1) return route.abort();
    return route.fulfill({ status: 200, json: fakeStartAnswer() });
  });

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
  expect(offers).toBe(1);
  expect(await heldStopped(page), "the failed start empties its hold").toBeGreaterThanOrEqual(1);
  expect(await micStopped(page), "the microphone stays open for Try again").toBe(0);

  await settledCallPress(page.getByTestId("connect-try-again"));
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  expect(offers, "Try again opens exactly one new session").toBe(2);
  expect(log.starts, "one server start per attempt").toBe(2);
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
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});

/** Delay the real worklet response at the browser fetch layer. */
async function delayWorklet(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*early-audio-worklet.v2.js*", requestStage: "Request" }] });
  cdp.on("Fetch.requestPaused", async (event) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await cdp.send("Fetch.continueRequest", { requestId: event.requestId }).catch(() => {});
  });
}

test("an engine that runs but delivers nothing sends the microphone directly", async ({ page }, testInfo) => {
  await installFakeCall(page);
  await installStopSpy(page);
  await page.addInitScript(() => {
    // Only the holder loads a worklet, so only its engine gets a source that delivers nothing.
    const holders = new WeakSet<AudioWorklet>();
    const w = window as unknown as { __holders: number };
    w.__holders = 0;
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = function (this: AudioWorklet, ...a: Parameters<typeof add>) {
      holders.add(this);
      return add.apply(this, a);
    };
    const orig = AudioContext.prototype.createMediaStreamSource;
    AudioContext.prototype.createMediaStreamSource = function (this: AudioContext, stream: MediaStream) {
      if (!holders.has(this.audioWorklet)) return orig.call(this, stream);
      w.__holders += 1;
      return { connect() {}, disconnect() {} } as unknown as MediaStreamAudioSourceNode;
    };
  });
  await routeFakeCall(page, sampleReply);
  await holdConnectionUntilModuleSettles(page);

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  const sent = await page.evaluate(() => {
    const w = window as unknown as SpyWindow & { __holders: number };
    const track = w.__fake.pcs.at(-1)!.sender!.track!;
    return { holders: w.__holders, mic: w.__fake.tracks.includes(track), live: track.readyState };
  });
  expect(sent.mic, "the microphone's own track is sent").toBe(true);
  expect(sent.live).toBe("live");
  expect(await heldStopped(page), "the empty holder is closed").toBeGreaterThanOrEqual(1);
  expect(await micStopped(page), "the direct microphone stays open").toBe(0);
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
  await page.screenshot({ path: testInfo.outputPath("listening.png") });
  expect(sent.holders, "the holder was there and got nothing").toBeGreaterThanOrEqual(1);
});

/** Keep the holder's engines, and optionally let no sound reach them. Only the holder loads a worklet. */
async function watchHolders(page: Page, silent: boolean): Promise<void> {
  await page.addInitScript((nothing) => {
    const w = window as unknown as SpyWindow;
    w.__holders = [];
    const loaded = new WeakSet<AudioWorklet>();
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = function (this: AudioWorklet, ...a: Parameters<typeof add>) {
      loaded.add(this);
      return add.apply(this, a);
    };
    const orig = AudioContext.prototype.createMediaStreamSource;
    AudioContext.prototype.createMediaStreamSource = function (this: AudioContext, stream: MediaStream) {
      if (!loaded.has(this.audioWorklet)) return orig.call(this, stream);
      w.__holders.push(this);
      return nothing ? ({ connect() {}, disconnect() {} } as unknown as MediaStreamAudioSourceNode) : orig.call(this, stream);
    };
  }, silent);
}

/** Refuse the next `n` switches to the microphone's own track. */
async function refuseSwitch(page: Page, n: number): Promise<void> {
  await page.addInitScript((k) => {
    (window as unknown as SpyWindow).__fake.replaceFails = k;
  }, n);
}

const sending = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as SpyWindow;
    const track = w.__fake.pcs.at(-1)!.sender!.track!;
    return { mic: w.__fake.tracks.includes(track), live: track.readyState === "live", tries: w.__fake.replaceTries, holders: w.__holders.length };
  });

/**
 * These two tests refuse the switch twice. If the fake connection opens before
 * the holder reports its first sound, session.ts sends the microphone directly
 * and both refusals fail the start with early-audio-lost. Hold the SDP answer
 * until the holder posts "started", so the test is about a holder that has sound.
 */
async function holdConnectionUntilHolderStarted(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __holderStarted: boolean };
    w.__holderStarted = false;
    const Orig = AudioWorkletNode;
    window.AudioWorkletNode = class extends Orig {
      constructor(ctx: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(ctx, name, options);
        if (name === "early-audio") {
          this.port.addEventListener("message", (event) => {
            if (event.data === "started") w.__holderStarted = true;
          });
          this.port.start();
        }
      }
    };
  });
  await page.route("**/api/transcription/start", async (route) => {
    await page.waitForFunction(() => (window as unknown as { __holderStarted: boolean }).__holderStarted);
    await route.fallback();
  });
}

test("the switch is refused and the holder is empty: the start fails, Try again sends the microphone with no holder", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installFakeCall(page);
  await installStopSpy(page);
  await watchHolders(page, true);
  await refuseSwitch(page, 2);
  await routeFakeCall(page, sampleReply);
  await holdConnectionUntilModuleSettles(page);

  await gotoListeningWithPress(page);
  // Never "Listening" over a silent call.
  await expect(page.getByTestId("connect-try-again")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("listening-pill")).toHaveCount(0);
  const failed = await sending(page);
  expect(failed.tries, "tried once more").toBe(2);
  const holders = failed.holders;
  expect(await heldStopped(page), "the holder is closed").toBeGreaterThanOrEqual(1);
  expect(await micStopped(page), "the microphone stays open for Try again").toBe(0);

  await settledCallPress(page.getByTestId("connect-try-again"));
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  expect(await sending(page)).toEqual({ mic: true, live: true, tries: 2, holders });
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test("one refused switch is tried again and nobody notices", async ({ page }) => {
  await installFakeCall(page);
  await installStopSpy(page);
  await watchHolders(page, true);
  await refuseSwitch(page, 1);
  await routeFakeCall(page, sampleReply);
  await holdConnectionUntilModuleSettles(page);
  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  expect(await sending(page)).toMatchObject({ mic: true, live: true, tries: 2 });
});

test("the switch is refused while the holder passes sound: the call carries on through the holder", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installFakeCall(page);
  await installStopSpy(page);
  await watchHolders(page, false);
  await refuseSwitch(page, 2);
  await routeFakeCall(page, sampleReply);
  await holdConnectionUntilHolderStarted(page);
  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  // The holder catches up in a quiet moment, then asks for the switch.
  await page.evaluate(() => (window as unknown as SpyWindow).__fake.quiet());
  await expect.poll(async () => (await sending(page)).tries, { timeout: 15_000 }).toBe(2);
  await page.waitForTimeout(300);
  expect(await sending(page), "the holder's live track is still sent").toMatchObject({ mic: false, live: true });
  expect(await heldStopped(page)).toBe(0);
  await expect(page.getByTestId("problem-d")).toHaveCount(0);
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test("the holder stops while it catches up and the switch is refused: the call says so, Try again works", async ({ page }) => {
  await installFakeCall(page);
  await installStopSpy(page);
  await watchHolders(page, false);
  await refuseSwitch(page, 2);
  await routeFakeCall(page, sampleReply);
  await holdConnectionUntilHolderStarted(page);
  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => Promise.all((window as unknown as SpyWindow).__holders.map((c) => (c.state === "closed" ? null : c.suspend()))));
  await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 10_000 });
  const { holders } = await sending(page);
  await settledCallPress(page.getByTestId("listening-try-again"));
  await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 10_000 });
  expect(await sending(page)).toEqual({ mic: true, live: true, tries: 2, holders });
});

test("Cancel while connecting empties the hold; the next press hears at once", async ({ page }) => {
  await page.context().grantPermissions(["microphone"]);
  await installFakeCall(page);
  await installStopSpy(page);
  await routeFakeCall(page, sampleReply);
  await holdConnectionUntilModuleSettles(page);
  let secrets = 0;
  const ended: unknown[]=[];
  await page.route("**/api/transcription/end",route=>{ended.push(route.request().postDataJSON());return route.fulfill({json:{ok:true}});});
  let releaseFirst: () => void = () => {};
  const firstHeld = new Promise<void>((r) => (releaseFirst = r));
  await page.route("**/api/transcription/start", async (route) => {
    secrets += 1;
    if (secrets > 1) return route.fallback();
    await firstHeld;
    await route
      .fulfill({ status: 200, json: {sdp:"v=0 fake-answer",pass:"late-cancelled-pass"} })
      .catch(() => {});
  });

  await page.goto(MY_CALLS);
  await page.evaluate(() => ((window as unknown as { __samePage: boolean }).__samePage = true));
  await pressStart(page);
  await expect(page.getByTestId("listen-connecting")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => secrets).toBe(1);
  await waitForModuleSettlement(page);
  await settledCallPress(page.getByTestId("cancel-connecting"));
  await expect(page.getByTestId("my-calls-screen")).toBeVisible({ timeout: 10_000 });
  expect(
    await page.evaluate(() => (window as unknown as { __samePage?: boolean }).__samePage),
    "still the same page, so the counts below are real",
  ).toBe(true);
  await expect.poll(() => heldStopped(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  expect(await micStopped(page), "the microphone is let go").toBeGreaterThanOrEqual(1);

  // The abandoned answer lands after the cancel: it must open nothing.
  releaseFirst();
  await page.waitForTimeout(1000);
  expect(await pcCount(page), "one offer was allocated before the server answer").toBe(1);
  expect(await page.evaluate(()=>(window as unknown as SpyWindow).__fake.pcs.every(pc=>pc.closed)), "abandoned RTC is closed").toBe(true);
  await expect.poll(()=>ended).toContainEqual({pass:"late-cancelled-pass"});

  await pressStart(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  expect(await pcCount(page), "one fresh attempt after the closed offer").toBe(2);
  expect(await page.evaluate(()=>(window as unknown as SpyWindow).__fake.pcs.filter(pc=>!pc.closed).length), "exactly one established connection").toBe(1);
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});

/** Hold the worklet file so addModule never finishes. Preload and the holder both ask for it. */
async function holdWorkletForever(page: Page): Promise<{ held: () => number }> {
  const cdp = await page.context().newCDPSession(page);
  let held = 0;
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*early-audio-worklet*", requestStage: "Request" }] });
  cdp.on("Fetch.requestPaused", () => {
    held += 1;
  });
  return { held: () => held };
}

/** Holder engines: a context that called addModule. */
async function watchHolderContexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __holderCtx: AudioContext[] };
    w.__holderCtx = [];
    const ctxOf = new WeakMap<AudioWorklet, AudioContext>();
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = function (this: AudioWorklet, ...a: Parameters<typeof add>) {
      const ctx = ctxOf.get(this);
      if (ctx) w.__holderCtx.push(ctx);
      return add.apply(this, a);
    };
    const Orig = window.AudioContext;
    window.AudioContext = class extends Orig {
      constructor(options?: AudioContextOptions) {
        super(options);
        ctxOf.set(this.audioWorklet, this);
      }
    } as typeof AudioContext;
  });
}

const holderContextsClosed = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const ctxs = (window as unknown as { __holderCtx: AudioContext[] }).__holderCtx;
    return ctxs.length > 0 && ctxs.every((c) => c.state === "closed");
  });

const micSent = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as SpyWindow;
    const track = w.__fake.pcs.at(-1)?.sender?.track ?? null;
    return { mic: !!track && w.__fake.tracks.includes(track), live: track?.readyState === "live" };
  });

test("a worklet request that never finishes still starts listening, sends the microphone, and asks for the secret first", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installFakeCall(page);
  await installStopSpy(page);
  await watchHolderContexts(page);
  const log = await routeFakeCall(page, sampleReply);
  const worklet = await holdWorkletForever(page);

  await gotoListeningWithPress(page);
  await expect.poll(() => worklet.held(), { timeout: 10_000 }).toBeGreaterThan(0);
  await expect.poll(() => log.starts, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(worklet.held(), "the worklet file is still held when the server offer is sent").toBeGreaterThan(0);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  const sent = await micSent(page);
  expect(sent.mic, "the microphone's own track is sent").toBe(true);
  expect(sent.live).toBe(true);
  await expect.poll(() => holderContextsClosed(page), { timeout: 5_000 }).toBe(true);
  expect(await micStopped(page), "the direct microphone stays open").toBe(0);
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test("if the connection opens before the holder is ready, the microphone is sent then", async ({ page }) => {
  await installFakeCall(page);
  await installStopSpy(page);
  await watchHolderContexts(page);
  await routeFakeCall(page, sampleReply);
  const worklet = await holdWorkletForever(page);
  // The fake connection can open before the check below looks, so "connecting"
  // is already gone. Hold the SDP answer until the connecting screen shows and
  // the worklet file is held, then let it go.
  await page.route("**/api/transcription/start", async (route) => {
    await page.getByTestId("listen-connecting").waitFor({ state: "visible", timeout: 20_000 });
    await expect.poll(() => worklet.held(), { timeout: 10_000 }).toBeGreaterThan(0);
    await route.fallback();
  });

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  // No wall clock: the pill arrives while the worklet file is still held, so
  // listening started at the open and not after the holder (which never loads).
  expect(worklet.held(), "the pill came while the worklet file was still held").toBeGreaterThan(0);
  const sent = await micSent(page);
  expect(sent.mic, "the microphone is sent when the connection opens").toBe(true);
  await expect.poll(() => holderContextsClosed(page), { timeout: 5_000 }).toBe(true);
});

test("a secret that fails while the holder is still opening is handled at once", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installFakeCall(page);
  await installStopSpy(page);
  await watchHolderContexts(page);
  await routeFakeCall(page, sampleReply);
  await page.route("**/api/transcription/start", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "no" }) }),
  );
  const worklet = await holdWorkletForever(page);

  await gotoListeningWithPress(page);
  await expect.poll(() => worklet.held(), { timeout: 10_000 }).toBeGreaterThan(0);
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => holderContextsClosed(page), { timeout: 5_000 }).toBe(true);
  expect(errors, "no unhandled rejection").toEqual([]);
});

test("first buffers of zeros, then the connection opens: the microphone is sent directly", async ({ page }) => {
  await installFakeCall(page);
  await installStopSpy(page);
  await page.addInitScript(() => {
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      await gum(constraints);
      const ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      // Exact zeros: a microphone that is not awake yet.
      const silent = ctx.createConstantSource();
      silent.offset.value = 0;
      silent.connect(dest);
      silent.start();
      const silentTrack = dest.stream.getAudioTracks()[0];
      (window as unknown as SpyWindow).__fake.tracks.push(silentTrack);
      return dest.stream;
    };
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __holderNode: boolean };
    w.__holderNode = false;
    const Orig = AudioWorkletNode;
    window.AudioWorkletNode = class extends Orig {
      constructor(ctx: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(ctx, name, options);
        if (name === "early-audio") w.__holderNode = true;
      }
    };
  });
  await routeFakeCall(page, sampleReply);
  await page.route("**/api/transcription/start", async (route) => {
    await page.waitForFunction(() => (window as unknown as { __holderNode: boolean }).__holderNode);
    await route.fallback();
  });

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  const sent = await micSent(page);
  expect(sent.mic, "zeros never count as the holder having sound").toBe(true);
  expect(sent.live).toBe(true);
  expect(await heldStopped(page), "the empty holder is closed").toBeGreaterThanOrEqual(1);
});

test("two presses on Try again open no more than one session", async ({ page }) => {
  await installFakeCall(page);
  const log = await routeFakeCall(page, sampleReply);
  let offers = 0;
  await page.route("**/api/transcription/start", async (route) => {
    offers += 1;
    if (offers === 1) return route.abort();
    return route.fulfill({ status: 200, json: fakeStartAnswer() });
  });

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
  const retry = page.getByTestId("connect-try-again");
  await page.waitForTimeout(650);
  // Both presses land before the screen can redraw.
  await retry.evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  expect(offers, "the double press retries once").toBe(2);
  expect(log.starts, "one server start per attempt").toBe(2);
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});

test("an early secret and late worklet keep sound until the later connection opens", async ({ page }) => {
  await installFakeCall(page);
  await watchHolderContexts(page);
  await routeFakeCall(page, sampleReply);
  await page.addInitScript(() => {
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = async function (...args) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return add.apply(this, args);
    };
  });
  await holdConnectionUntilHolderStarted(page);
  await page.route("**/api/transcription/start", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await route.fallback();
  });
  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 10_000 });
  expect(await micSent(page)).toEqual({ mic: false, live: true });
  const audible = await page.evaluate(async () => {
    const track = (window as unknown as SpyWindow).__fake.pcs.at(-1)!.sender!.track!;
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    ctx.createMediaStreamSource(new MediaStream([track])).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    await ctx.resume();
    try {
      for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        analyser.getFloatTimeDomainData(samples);
        if (samples.some((sample) => Math.abs(sample) > 0.01)) return true;
      }
      return false;
    } finally {
      await ctx.close();
    }
  });
  expect(audible, "sound held after the worklet starts reaches the sent track").toBe(true);
});

/**
 * Reviewer blocker: a holder that failed before the secret must be dropped,
 * so the microphone goes in directly as on main. The secret is held back
 * until the holder has actually failed (its engine reads closed), and it
 * arrives well before the one-second cap — so a pass proves the drop, not
 * the cap, sent the microphone. The assertions look at what addTrack itself
 * got, not at the track at the end.
 */
async function secretAfterFailure(page: Page): Promise<{ elapsedMs: () => number }> {
  let elapsed = -1;
  await routeFakeCall(page, sampleReply);
  // The offer now precedes secret minting. Hold the ordinary authorization
  // token until the worklet fails, so this still proves the pre-offer case.
  await page.route("**/api/session", async route => {
    await expect.poll(()=>page.evaluate(()=>(window as unknown as {__earlyFailed?:boolean}).__earlyFailed===true).catch(()=>false),{timeout:8000}).toBe(true);
    await route.fallback().catch(()=>{});
  });
  await page.route("**/api/transcription/start", async route => {
    const state = await page.evaluate(()=>{
      const w=window as unknown as {__earlyFailed?:boolean;__earlyFailedAt?:number};
      return {failed:w.__earlyFailed===true,elapsed:performance.now()-(w.__earlyFailedAt??0)};
    });
    expect(state.failed,"worklet failed before the offer").toBe(true);
    elapsed=state.elapsed;
    await route.fallback();
  });
  return {elapsedMs:()=>elapsed};
}

test("a refused worklet file before the secret drops the holder: addTrack gets the microphone, replaceTrack never runs", async ({
  page,
}) => {
  await installFakeCall(page);
  await watchHolders(page, false);
  // The file refusal is deterministic: addModule rejects at once, exactly as
  // on a network failure, instead of racing the dev server under load. The
  // flag marks the refusal itself, which the holder's close follows directly.
  await page.addInitScript(() => {
    const w = window as unknown as { __earlyFailed?: boolean; __earlyFailedAt?:number };
    AudioWorklet.prototype.addModule = (url: string) =>
      Promise.reject(new Error("worklet file refused")).catch((error: unknown) => {
        if (typeof url === "string" && url.includes("early-audio")) { w.__earlyFailed = true; w.__earlyFailedAt=performance.now(); }
        throw error;
      });
  });
  const secret = await secretAfterFailure(page);
  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  expect(secret.elapsedMs(), "the server offer followed the failure within the one-second cap").toBeLessThan(
    1000,
  );
  const sent = await sending(page);
  expect(sent.mic, "addTrack itself got the microphone").toBe(true);
  expect(sent.live).toBe(true);
  expect(sent.tries, "replaceTrack never ran").toBe(0);
});

test("a throwing worklet constructor before the secret drops the holder: addTrack gets the microphone, replaceTrack never runs", async ({
  page,
}) => {
  await installFakeCall(page);
  await watchHolders(page, false);
  await page.addInitScript(() => {
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(ctx: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(ctx, name, options);
        if (name === "early-audio") {
          const w=window as unknown as {__earlyFailed?:boolean;__earlyFailedAt?:number};
          w.__earlyFailed=true;w.__earlyFailedAt=performance.now();
          throw new Error("worklet constructor failed");
        }
      }
    };
  });
  const secret = await secretAfterFailure(page);
  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 20_000 });
  expect(secret.elapsedMs(), "the server offer followed the failure within the one-second cap").toBeLessThan(
    1000,
  );
  const sent = await sending(page);
  expect(sent.mic, "addTrack itself got the microphone").toBe(true);
  expect(sent.live).toBe(true);
  expect(sent.tries, "replaceTrack never ran").toBe(0);
});

test("a throwing worklet constructor closes the holder and sends the microphone", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await installFakeCall(page);
  await watchHolderContexts(page);
  await page.addInitScript(() => {
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(ctx: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(ctx, name, options);
        if (name === "early-audio") throw new Error("worklet constructor failed");
      }
    };
  });
  await routeFakeCall(page, sampleReply);
  await holdConnectionUntilModuleSettles(page);
  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-timer")).toBeVisible();
  expect(await micSent(page)).toEqual({ mic: true, live: true });
  await expect.poll(() => holderContextsClosed(page)).toBe(true);
  expect(errors).toEqual([]);
});

test("a hung microphone switch with an empty holder fails promptly and Try again listens", async ({ page }) => {
  await installFakeCall(page);
  await watchHolders(page, true);
  await page.addInitScript(() => {
    const add = RTCPeerConnection.prototype.addTrack;
    RTCPeerConnection.prototype.addTrack = function (...args) {
      const sender = add.apply(this, args);
      sender.replaceTrack = () => new Promise<void>(() => {});
      return sender;
    };
  });
  await routeFakeCall(page, sampleReply);
  await holdConnectionUntilModuleSettles(page);
  await gotoListeningWithPress(page);
  await expect(page.getByTestId("connect-try-again")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("listening-pill")).toHaveCount(0);
  await settledCallPress(page.getByTestId("connect-try-again"));
  await expect(page.getByTestId("listening-timer")).toBeVisible();
  expect(await micSent(page)).toEqual({ mic: true, live: true });
});
