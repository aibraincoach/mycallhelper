import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW } from "./no-paid-calls";

// Slice 37 Part B, B1/B5: what happens to the connection and the microphone at the limit.
// Its own file because launch options (the fake microphone) are per file.

test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_ALLOW] } });

const MIN = 60_000;

// ---------------------------------------------------------------------------------------------
// The transport: the real listening path (Chromium's fake microphone) over a stubbed WebRTC
// connection. No network to OpenAI: the SDP exchange is answered in the page and api.openai.com
// is blocked.

type RtcWindow = {
  __rtc: { pcs: Array<{ closed: boolean; tracks: MediaStreamTrack[]; dc: { sent: string[]; readyState: string; close(): void } }> };
};

async function stubWebRtc(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const rtc: RtcWindow["__rtc"] = { pcs: [] };
    (window as unknown as RtcWindow).__rtc = rtc;
    class FakeDataChannel {
      readyState = "connecting";
      sent: string[] = [];
      onopen: (() => void) | null = null;
      onclose: (() => void) | null = null;
      onmessage: ((m: { data: string }) => void) | null = null;
      send(data: string) {
        this.sent.push(data);
      }
      close() {
        if (this.readyState === "closed") return;
        this.readyState = "closed";
        this.onclose?.();
      }
      open() {
        this.readyState = "open";
        this.onopen?.();
      }
    }
    class FakePeerConnection {
      connectionState = "new";
      closed = false;
      tracks: MediaStreamTrack[] = [];
      dc = new FakeDataChannel();
      onconnectionstatechange: (() => void) | null = null;
      constructor() {
        rtc.pcs.push(this as unknown as RtcWindow["__rtc"]["pcs"][number]);
      }
      addTrack(track: MediaStreamTrack) {
        this.tracks.push(track);
        // Like a real sender: what is sent can be switched (issue 415).
        const at = this.tracks.length - 1;
        return {
          replaceTrack: async (next: MediaStreamTrack) => {
            this.tracks[at] = next;
          },
        };
      }
      createDataChannel() {
        return this.dc;
      }
      async createOffer() {
        return { type: "offer", sdp: "v=0 fake offer" };
      }
      async setLocalDescription() {}
      async setRemoteDescription() {
        setTimeout(() => {
          this.connectionState = "connected";
          this.onconnectionstatechange?.();
          this.dc.open();
        }, 0);
      }
      close() {
        if (this.closed) return;
        this.closed = true;
        this.connectionState = "closed";
        this.dc.close();
        this.onconnectionstatechange?.();
      }
    }
    (window as unknown as { RTCPeerConnection: unknown }).RTCPeerConnection = FakePeerConnection;
    const realFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).startsWith("https://api.openai.com/v1/realtime/calls")
        ? Promise.resolve(new Response("v=0 fake answer", { status: 200 }))
        : realFetch(input, init);
  });
}

test.describe("B1 transport (stubbed WebRTC, fake microphone)", () => {
  test("at 45 minutes the connection is closed and the microphone stopped; Start again mints a new secret; a close by the other side shows as stopped", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 740 });
    await page.route("https://api.openai.com/**", (r) => r.abort());
    await page.route("https://api.fireworks.ai/**", (r) => r.abort());
    await page.route("**/api/check", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, seq: 0, level: "ok", notes: [], reasons: [], highlight: null, provider: "test", fellBack: false }) }));
    let secrets = 0;
    await page.route("**/api/transcription/secret", (r) => {
      secrets += 1;
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: `ek_test_${secrets}`, expiresAt: 0 }) });
    });
    await stubWebRtc(page);
    await page.clock.install();
    // Slice 51 (issue 166): the microphone opens only after a press; leave the same one-shot intent.
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
    await page.goto(`${APP}listening`);
    await waitForHydration(page);
    const pcs = () => page.evaluate(() => (window as unknown as RtcWindow).__rtc.pcs.map((p) => ({ closed: p.closed, track: p.tracks[0]?.readyState ?? "none", dc: p.dc.readyState, sent: p.dc.sent.length })));
    await expect.poll(async () => (await pcs()).map((p) => p.dc), { timeout: 15_000 }).toEqual(["open"]);
    expect(secrets).toBe(1);

    await page.clock.fastForward(44 * MIN);
    await page.waitForTimeout(1500);
    expect((await pcs())[0], "untouched at 44 minutes").toMatchObject({ closed: false, track: "live", dc: "open" });

    await page.clock.fastForward(1 * MIN);
    await expect(page.getByTestId("session-stopped")).toBeVisible({ timeout: 5_000 });
    const atStop = (await pcs())[0];
    expect(atStop, "the connection is closed and the microphone stopped").toMatchObject({ closed: true, track: "ended", dc: "closed" });
    await page.waitForTimeout(2000);
    await page.clock.fastForward(60_000);
    await page.waitForTimeout(500);
    expect((await pcs())[0].sent, "nothing more is sent on the old channel").toBe(atStop.sent);
    expect(secrets, "no new secret until Start again").toBe(1);

    await page.getByRole("button", { name: "Start again" }).click();
    await expect(page.getByTestId("session-stopped")).toHaveCount(0, { timeout: 10_000 });
    expect(secrets, "Start again mints a new client secret").toBe(2);
    const second = (await pcs())[1];
    expect(second).toMatchObject({ closed: false, track: "live", dc: "open" });

    // The other side ends the session (e.g. OpenAI's 60-minute maximum): stopped, not a hang.
    await page.evaluate(() => (window as unknown as RtcWindow).__rtc.pcs[1].dc.close());
    const card = page.getByTestId("session-stopped");
    await expect(card).toBeVisible({ timeout: 5_000 });
    await expect(card).toHaveAttribute("data-reason", "closed");
    expect((await pcs())[1]).toMatchObject({ closed: true, track: "ended" });
  });
});

