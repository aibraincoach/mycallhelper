import { expect, test } from "./fixtures";
import { APP } from "./helpers";
import { sampleReply, SAMPLE_LINES } from "./listening-script";
import { hear, installFakeCall, routeFakeCall } from "./73-real-path";
import { contentSecurityPolicy } from "../lib/security-headers";

// Issue 415: the holder must load under main's production policy. The policy
// itself is not loosened: no blob: in script-src or worker-src.

const WORKLET = "/early-audio-worklet.v1.js";
const PRODUCTION_CSP = contentSecurityPolicy(true, true);

test.use({
  launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  allowedConsoleErrors: [/Failed to load resource|Failed to fetch|net::ERR_|Content Security Policy|Refused to/],
});

type PolicyWindow = {
  __csp: Array<{ directive: string; blocked: string; disposition: string }>;
  __worklet: { url: string; ok: boolean; ms: number } | null;
  __holderNode: boolean;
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
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = function (this: AudioWorklet, ...a: Parameters<typeof add>) {
      const url = String(a[0]);
      const started = performance.now();
      return add.apply(this, a).then(
        () => {
          w.__worklet = { url, ok: true, ms: performance.now() - started };
        },
        (error) => {
          w.__worklet = { url, ok: false, ms: performance.now() - started };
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
  const body = await res.text();
  expect(body).toContain('registerProcessor("early-audio"');
});

test("with the production policy enforced, the worklet loads, the holder starts, and there is no security violation", async ({ page }) => {
  // Playwright serves next dev, whose live header is the development policy.
  // That policy already has worker-src 'self' and no blob:, the same worklet
  // rule as production. The production header itself cannot be put on next
  // dev: it has no 'unsafe-eval', and the page then never starts.
  expect(PRODUCTION_CSP).toContain("worker-src 'self'");
  expect(PRODUCTION_CSP).toContain("script-src 'self'");
  expect(PRODUCTION_CSP).not.toContain("blob:");
  expect(PRODUCTION_CSP).not.toContain("'unsafe-eval'");

  await collectCsp(page);
  await watchWorklet(page);
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);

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
      mic: track ? w.__fake.tracks.includes(track) : null,
      csp: w.__csp,
    };
  });
  expect(seen.worklet, "addModule ran").toBeTruthy();
  expect(seen.worklet!.url, "loaded from the app, not a blob").toContain(WORKLET);
  expect(seen.worklet!.ok, "the worklet loaded").toBe(true);
  expect(seen.holder, "the holder starts").toBe(true);
  expect(seen.csp, "no security violation").toEqual([]);
  console.log(`addModule ms: ${seen.worklet!.ms}`);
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
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*early-audio-worklet.v1.js*", requestStage: "Request" }] });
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
      mic: w.__fake.tracks.includes(track),
      live: track.readyState,
    };
  });
  expect(seen.worklet?.ok, "the worklet file did not load").toBe(false);
  expect(seen.holder, "the holder does not start").toBe(false);
  expect(seen.mic, "the microphone's own track is sent").toBe(true);
  expect(seen.live).toBe("live");
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
});
