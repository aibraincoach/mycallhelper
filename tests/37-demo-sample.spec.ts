import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath } from "./helpers";
import { DEMO_SAMPLE_WAV_PATH } from "../lib/listening/demo-audio";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";

type DestConnect = { state: string | undefined; peak: number; activeCount: number };
type AudioSpy = { destConnectCalls: number; maxConcurrent: number; active: number; details: DestConnect[] };

/**
 * Spy on real Web Audio wiring (no production test flags): every
 * AudioNode.connect records destination connections with the source's PCM
 * peak and the sender context's state; disconnect/stop retire them.
 */
async function installAudioSpy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const spy = ((window as unknown as { __audioSpy?: object }).__audioSpy = {
      destConnectCalls: 0,
      destConnects: [] as DestConnect[],
      maxConcurrent: 0,
    });
    const live = new Set<object>();
    const peakOf = (node: AudioBufferSourceNode): number => {
      try {
        const buf = node.buffer;
        if (!buf) return 0;
        const d = buf.getChannelData(0);
        let m = 0;
        for (let i = 0; i < d.length; i += 97) {
          const a = Math.abs(d[i]);
          if (a > m) m = a;
        }
        return m;
      } catch {
        return 0;
      }
    };
    const proto = AudioNode.prototype as unknown as {
      connect: (...args: unknown[]) => unknown;
      disconnect: (...args: unknown[]) => unknown;
    };
    const origConnect = proto.connect;
    proto.connect = function (this: AudioNode, ...args: unknown[]): unknown {
      const [dest] = args;
      if (typeof AudioDestinationNode !== "undefined" && dest instanceof AudioDestinationNode) {
        const s = spy as { destConnectCalls: number; destConnects: DestConnect[]; maxConcurrent: number };
        s.destConnectCalls += 1;
        live.add(this);
        s.maxConcurrent = Math.max(s.maxConcurrent, live.size);
        s.destConnects.push({
          state: (this as AudioNode).context?.state,
          peak: peakOf(this as unknown as AudioBufferSourceNode),
          activeCount: live.size,
        });
      }
      return (origConnect as (...a: unknown[]) => unknown).apply(this, args);
    };
    const origDisconnect = proto.disconnect;
    proto.disconnect = function (this: AudioNode, ...args: unknown[]): unknown {
      const [dest] = args;
      if (args.length === 0 || (typeof AudioDestinationNode !== "undefined" && dest instanceof AudioDestinationNode)) live.delete(this);
      return (origDisconnect as (...a: unknown[]) => unknown).apply(this, args);
    };
    const srcProto = AudioBufferSourceNode.prototype as unknown as { stop: (...args: unknown[]) => unknown };
    const origStop = srcProto.stop;
    srcProto.stop = function (this: AudioNode, ...args: unknown[]): unknown {
      live.delete(this);
      return (origStop as (...a: unknown[]) => unknown).apply(this, args);
    };
    Object.defineProperty(window, "__audioActive", { get: () => live.size, configurable: true });
  });
}

const audioSpy = (page: Page): Promise<AudioSpy> =>
  page.evaluate(() => {
    const w = window as unknown as {
      __audioSpy?: { destConnectCalls: number; maxConcurrent: number; destConnects: DestConnect[] };
      __audioActive?: number;
    };
    return {
      destConnectCalls: w.__audioSpy?.destConnectCalls ?? 0,
      maxConcurrent: w.__audioSpy?.maxConcurrent ?? 0,
      active: w.__audioActive ?? 0,
      details: w.__audioSpy?.destConnects ?? [],
    };
  });

// This flag lets the sample's audio start with no press, so these tests cover
// what happens after the audio opens. It also hides the no-press stall (#80):
// tests/42-demo-path.spec.ts covers that case without the flag.
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } });

test.describe("slice 11 sample demo", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("mch.firstVisitDone", "1");
    });
  });

  test("/demo starts a demo call on the listening screen", async ({ page }) => {
    await page.goto(`${APP}demo`);
    await expect(page).toHaveURL(/\/listening/, { timeout: 60_000 });
    await expect(page.getByTestId("listening")).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () =>
        page.evaluate(() => (window as unknown as { __mchListeningBarStore?: { get(): { sampleDemo?: boolean } | null } }).__mchListeningBarStore?.get()?.sampleDemo),
      )
      .toBe(true);
    const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    expect(id).toBeTruthy();
    const call = await page.evaluate(async (callId) => {
      const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ demo?: boolean; title: string }> } })
        .__myCallHelperDb;
      return db.getCall(callId!);
    }, id);
    expect(call).toMatchObject({ demo: true, title: "Sample call" });
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true");
  });

  test("sample playback never blames the phone on silent gaps", async ({ page }) => {
    // Keep the real demo WAV and its silent gaps; fake the peer/network only.
    const { installFakeCall, routeFakeCall, waitConnected } = await import("./73-real-path");
    await installFakeCall(page);
    await routeFakeCall(page, sampleReply);
    await page.goto(`${APP}demo`);
    await expect(page).toHaveURL(/\/listening/, { timeout: 60_000 });
    await waitConnected(page);
    const bar = page.getByTestId("listening-pill");
    await expect(bar).toContainText("Sample call");
    await expect(page.getByTestId("listening-timer")).toBeVisible();
    await page.waitForTimeout(11_000);
    await expect(bar).toContainText("Sample call");
    await expect(page.getByTestId("listening-timer")).toBeVisible();
    await expect(page.getByTestId("status-quiet")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("Turn up your phone");
  });

  test("empty My calls shows Try a sample call", async ({ page }) => {
    await page.goto(MY_CALLS);
    await expect(page.getByTestId("try-sample-call")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("try-sample-call")).toHaveText("Try a sample call");
  });

  test("demo sample plays out loud once, then stops (#248)", async ({ page }) => {
    await installAudioSpy(page);
    await page.goto(`${APP}demo`);
    await expect(page).toHaveURL(/\/listening/, { timeout: 60_000 });
    await expect(page.getByTestId("listening")).toBeVisible({ timeout: 60_000 });
    // A real source with real energy reaches the speakers on a running context.
    await expect.poll(async () => (await audioSpy(page)).destConnectCalls, { timeout: 60_000 }).toBeGreaterThan(0);
    const first = await audioSpy(page);
    expect(first.details[0].state).toBe("running");
    expect(first.details[0].peak).toBeGreaterThan(0.01);
    // No double audio under StrictMode double-run: one destination connection.
    expect(first.maxConcurrent).toBe(1);
    // Stop listening (or leaving) leaves zero active destination connections.
    const stop = page.getByTestId("stop-listening").first();
    if (await stop.isVisible()) await stop.click();
    else await page.goto(MY_CALLS);
    await expect.poll(async () => (await audioSpy(page)).active, { timeout: 30_000 }).toBe(0);
    // A second demo replaces the first: still never two at once. A full
    // navigation re-runs the init script, so the spy counts the second demo alone.
    await page.goto(`${APP}demo`);
    await expect(page).toHaveURL(/\/listening/, { timeout: 60_000 });
    await expect.poll(async () => (await audioSpy(page)).destConnectCalls, { timeout: 60_000 }).toBeGreaterThan(0);
    expect((await audioSpy(page)).maxConcurrent).toBe(1);
  });

  test.describe("non-demo paths stay silent (#248)", () => {
    // The forced secret 503 logs a resource error on purpose.
    test.use({ allowedConsoleErrors: [/status of 503/] });

    test("scripted listening never wires the speakers", async ({ page }) => {
      await installAudioSpy(page);
      await routeChecks(page, sampleReply);
      await openScripted(page, {});
      await say(page, SAMPLE_LINES[0]);
      await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 60_000 });
      expect((await audioSpy(page)).destConnectCalls).toBe(0);
    });

    test("dev fixture never wires the speakers", async ({ page }) => {
      await installAudioSpy(page);
      // The secret route fails (no paid call): the fixture graph still opens and
      // reaches transcription before the problem screen.
      await page.route("**/api/transcription/secret", (route) =>
        route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false }) }),
      );
      await page.goto(`${APP}listening?audioSource=fixture:sample-call`);
      await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 30_000 });
      expect((await audioSpy(page)).destConnectCalls).toBe(0);
    });

    test("real microphone never wires the speakers", async ({ page }) => {
      await installAudioSpy(page);
      await page.context().grantPermissions(["microphone"]);
      await page.addInitScript(() => {
        const md = navigator.mediaDevices;
        if (md) md.getUserMedia = () => Promise.resolve(new MediaStream());
      });
      // The secret route fails (no paid call): the mic still opens first.
      await page.route("**/api/transcription/secret", (route) =>
        route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false }) }),
      );
      await page.goto(MY_CALLS);
      await page.getByRole("button", { name: "Start listening" }).click();
      await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 60_000 });
      expect((await audioSpy(page)).destConnectCalls).toBe(0);
    });
  });

  test("public demo WAV is served", async ({ request }) => {
    const res = await request.get(DEMO_SAMPLE_WAV_PATH);
    expect(res.ok()).toBeTruthy();
    expect(res.headers()["content-type"] ?? "").toMatch(/audio|octet-stream/i);
  });
});