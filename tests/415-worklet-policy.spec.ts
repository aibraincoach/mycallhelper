import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";
import { sampleReply, SAMPLE_LINES } from "./listening-script";
import { hear, installFakeCall, routeFakeCall } from "./73-real-path";
import { contentSecurityPolicy } from "../lib/security-headers";

// Issue 415: the holder must load under main's production policy. The policy
// itself is not loosened: no blob: in script-src or worker-src.

const WORKLET = "/early-audio-worklet.v2.js";
const PRODUCTION_CSP = contentSecurityPolicy(true, true);

test.use({
  launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  allowedConsoleErrors: [/Failed to load resource|Failed to fetch|net::ERR_|Content Security Policy|Refused to/],
});

type PolicyWindow = {
  __csp: Array<{ directive: string; blocked: string; disposition: string }>;
  __worklet: { url: string; ok: boolean; ms: number; error?: string } | null;
  __holderNode: boolean;
  __holderContext: AudioContext | null;
  __fake: { tracks: MediaStreamTrack[]; pcs: { sender: { track: MediaStreamTrack | null } | null }[] };
};

async function collectCsp(page: import("@playwright/test").Page): Promise<void> {
  await page.addInitScript(() => {
    const hits: Array<{ directive: string; blocked: string; disposition: string }> = [];
    (window as unknown as PolicyWindow).__csp = hits;
    document.addEventListener("securitypolicyviolation", (event) => {
      hits.push({
        directive: event.effectiveDirective,
        blocked: event.blockedURI,
        disposition: event.disposition,
      });
    });
  });
}

async function watchWorklet(page: import("@playwright/test").Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as PolicyWindow;
    w.__worklet = null;
    w.__holderNode = false;
    w.__holderContext = null;
    const contexts = new WeakMap<AudioWorklet, AudioContext>();
    const OriginalContext = window.AudioContext;
    window.AudioContext = class extends OriginalContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        contexts.set(this.audioWorklet, this);
      }
    } as typeof AudioContext;
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = function (this: AudioWorklet, ...a: Parameters<typeof add>) {
      const url = String(a[0]);
      const started = performance.now();
      w.__holderContext = contexts.get(this) ?? null;
      return add.apply(this, a).then(
        () => {
          w.__worklet = { url, ok: true, ms: performance.now() - started };
        },
        (error) => {
          w.__worklet = { url, ok: false, ms: performance.now() - started, error: String(error) };
          throw error;
        },
      );
    };
    const Orig = AudioWorkletNode;
    window.AudioWorkletNode = class extends Orig {
      constructor(ctx: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(ctx, name, options);
        if (name === "early-audio") w.__holderNode = true;
      }
    };
  });
}

async function gotoListeningWithPress(page: import("@playwright/test").Page): Promise<void> {
  if (!page.url().startsWith("http")) await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
}

test("the worklet file is served by the app as JavaScript, with the security headers", async ({ request, baseURL }) => {
  const origin = new URL(baseURL ?? "http://127.0.0.1:3130").origin;
  const res = await request.get(`${origin}${WORKLET}`, { maxRedirects: 0 });
  expect(res.status(), "middleware lets the worklet through").toBe(200);
  const type = (res.headers()["content-type"] ?? "").toLowerCase();
  expect(type, "JavaScript content type").toMatch(/javascript|ecmascript/);
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["content-security-policy"] ?? "").toContain("worker-src 'self'");
  expect(res.headers()["content-security-policy"] ?? "").not.toContain("blob:");
  expect(res.headers()["cache-control"] ?? "").toBe("public, max-age=31536000, immutable");
  const body = await res.text();
  expect(body).toContain('registerProcessor("early-audio"');
});

test("under the development policy, the worklet loads and the holder starts", async ({ page }, testInfo) => {
  // Playwright serves next dev, whose live header is the development policy.
  // That policy already has worker-src 'self' and no blob:, the same worklet
  // rule as production. The production header itself cannot be put on next
  // dev: it has no 'unsafe-eval', and the page then never starts.
  expect(PRODUCTION_CSP).toContain("worker-src 'self'");
  expect(PRODUCTION_CSP).toContain("script-src 'self'");
  expect(PRODUCTION_CSP).not.toContain("blob:");
  expect(PRODUCTION_CSP).not.toContain("'unsafe-eval'");

  await watchWorklet(page);
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);

  // Warm the actual file before starting. The fake connection opens much faster
  // than a real call, so let the worklet settle before returning its SDP answer.
  // Otherwise the intended direct-microphone fallback can close the context
  // while addModule is still fetching, even when the policy allows it.
  await page.goto(APP);
  await page.evaluate(async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Worklet warm-up failed: ${response.status}`);
    await response.arrayBuffer();
  }, WORKLET);
  await page.route("https://api.openai.com/v1/realtime/calls", async (route) => {
    await page.waitForFunction(() => {
      const w = window as unknown as PolicyWindow;
      return w.__worklet !== null;
    });
    await route.fallback();
  });

  const listening = page.waitForResponse((res) => res.url().includes("/listening") && res.request().resourceType() === "document");
  await gotoListeningWithPress(page);
  const live = (await listening).headers()["content-security-policy"] ?? "";
  expect(live, "live policy keeps worker-src self").toContain("worker-src 'self'");
  expect(live, "live policy has no blob").not.toContain("blob:");
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 20_000 });

  const seen = await page.evaluate(() => {
    const w = window as unknown as PolicyWindow;
    const track = w.__fake.pcs.at(-1)?.sender?.track ?? null;
    return {
      worklet: w.__worklet,
      holder: w.__holderNode,
      holderState: w.__holderContext?.state ?? null,
      mic: track ? w.__fake.tracks.includes(track) : null,
    };
  });
  const details = JSON.stringify(seen);
  expect(seen.worklet, `addModule ran: ${details}`).toBeTruthy();
  expect(seen.worklet!.url, `loaded from the app, not a blob: ${details}`).toContain(WORKLET);
  expect(seen.worklet!.ok, `the worklet loaded: ${details}`).toBe(true);
  expect(seen.holder, `the holder starts: ${details}`).toBe(true);
  console.log(`addModule ms: ${seen.worklet!.ms}`);
  await page.screenshot({ path: testInfo.outputPath("after.png") });
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});

test("if the worklet file cannot be loaded, the microphone is sent directly", async ({ page }) => {
  await collectCsp(page);
  await watchWorklet(page);
  // AudioWorklet.addModule is not visible to Playwright routing, so the file
  // is refused at the browser fetch layer instead.
  const cdp = await page.context().newCDPSession(page);
  let refused = 0;
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*early-audio-worklet.v2.js*", requestStage: "Request" }] });
  cdp.on("Fetch.requestPaused", (event) => {
    refused += 1;
    void cdp.send("Fetch.failRequest", { requestId: event.requestId, errorReason: "Failed" });
  });
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 20_000 });
  expect(refused, "the worklet request was refused").toBeGreaterThan(0);
  const seen = await page.evaluate(() => {
    const w = window as unknown as PolicyWindow;
    const track = w.__fake.pcs.at(-1)!.sender!.track!;
    return {
      worklet: w.__worklet,
      holder: w.__holderNode,
      holderState: w.__holderContext?.state ?? null,
      mic: w.__fake.tracks.includes(track),
      live: track.readyState,
    };
  });
  expect(seen.worklet?.ok, `the worklet file did not load: ${JSON.stringify(seen)}`).toBe(false);
  expect(seen.holder, "the holder does not start").toBe(false);
  expect(seen.mic, "the microphone's own track is sent").toBe(true);
  expect(seen.live).toBe("live");
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});

test("if the worklet file is slow, the microphone is sent directly and listening starts", async ({ page }, testInfo) => {
  await watchWorklet(page);
  const cdp = await page.context().newCDPSession(page);
  let delayed = 0;
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*early-audio-worklet.v2.js*", requestStage: "Request" }] });
  cdp.on("Fetch.requestPaused", async (event) => {
    delayed += 1;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    // The holder may already have closed and cancelled its request.
    await cdp.send("Fetch.continueRequest", { requestId: event.requestId }).catch(() => {});
  });
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);

  await gotoListeningWithPress(page);
  await expect(page.getByTestId("listening-pill")).toBeVisible({ timeout: 20_000 });
  expect(delayed, "the worklet request was delayed").toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => (window as unknown as PolicyWindow).__worklet)).not.toBeNull();
  const seen = await page.evaluate(() => {
    const w = window as unknown as PolicyWindow;
    const track = w.__fake.pcs.at(-1)!.sender!.track!;
    return {
      worklet: w.__worklet,
      holder: w.__holderNode,
      holderState: w.__holderContext?.state ?? null,
      mic: w.__fake.tracks.includes(track),
      live: track.readyState,
    };
  });
  const details = JSON.stringify(seen);
  expect(seen.worklet?.ok, `the delayed worklet did not load: ${details}`).toBe(false);
  expect(seen.holder, `the holder does not start: ${details}`).toBe(false);
  expect(seen.holderState, `the holder closes: ${details}`).toBe("closed");
  expect(seen.mic, "the microphone's own track is sent").toBe(true);
  expect(seen.live).toBe("live");
  await page.screenshot({ path: testInfo.outputPath("before.png") });
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});
