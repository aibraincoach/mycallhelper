import type { Page } from "@playwright/test";
import { APP, waitForHydration } from "./helpers";
import { routeChecks, type ReplyFor } from "./listening-script";

// Slice 48 (issue 144): the real listening path under test, with no paid call.
//
// tests/60 and tests/61 drive the screen through ?audioSource=script, which
// replaces lib/listening/listen.ts and lib/transcription/session.ts. This
// harness keeps both in the loop and fakes only what is outside the app:
//   - the microphone: navigator.mediaDevices.getUserMedia returns an oscillator
//     through a MediaStreamDestination, and the test keeps a handle on its track
//     (to end or mute it as a phone would);
//   - the connection: RTCPeerConnection is a fake whose state the test sets
//     ("disconnected", "connected", "failed") and whose "oai-events" data channel
//     the test speaks through, with the realtime transcription events listen.ts reads;
//   - the network: our secret route answers a fake secret, the realtime calls URL
//     answers a fake SDP answer, and /api/check is answered by a scripted reply.
// Also spied: AudioContext.prototype.resume (for the audio resume on return) and
// document.visibilityState (to fake a locked screen or another app in front).

export type FakeCallLog = {
  /** Requests to our secret route (each new transcription session asks once). */
  secrets: number;
  /** SDP offers posted to the realtime calls URL (stubbed; nothing leaves the machine). */
  offers: number;
  /** x-mch-session header of each /api/check request, in order. */
  checkTokens: string[];
};

type FakeWindow = {
  __fake: {
    gum: number;
    tracks: MediaStreamTrack[];
    pcs: Array<{
      connectionState: string;
      closed: boolean;
      dc: { readyState: string; sent: string[]; onclose: ((e: Event) => void) | null };
      setState(s: string): void;
      emit(data: unknown): void;
    }>;
    /** Issue 415: silence the microphone, and refuse the next N track switches. */
    quiet: () => void;
    replaceFails: number;
    replaceTries: number;
    resumes: number;
    hidden: boolean;
    muted: boolean;
    item: number;
  };
};

/** Install the fakes before any page script runs. `wakeLock: false` removes the API (iOS before 16.4, Firefox). */
export async function installFakeCall(page: Page, options: { wakeLock?: boolean } = {}): Promise<void> {
  await page.addInitScript((withWakeLock) => {
    const w = window as unknown as FakeWindow;
    w.__fake = { quiet: () => {}, replaceFails: 0, replaceTries: 0, gum: 0, tracks: [], pcs: [], resumes: 0, hidden: false, muted: false, item: 0 };
    const fake = w.__fake;

    // Visibility, under the test's control.
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (fake.hidden ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => fake.hidden });

    if (withWakeLock) {
      Object.defineProperty(navigator, "wakeLock", {
        configurable: true,
        value: { request: async () => ({ release: async () => {} }) },
      });
    } else {
      delete (Navigator.prototype as unknown as { wakeLock?: unknown }).wakeLock;
      delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
    }

    const realResume = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function resume(this: AudioContext) {
      fake.resumes += 1;
      return realResume.call(this);
    };

    // The microphone: a quiet tone, so the level meter has something to read.
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = async () => {
        fake.gum += 1;
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.2;
        const dest = ctx.createMediaStreamDestination();
        osc.connect(gain).connect(dest);
        osc.start();
        const track = dest.stream.getAudioTracks()[0];
        Object.defineProperty(track, "muted", { configurable: true, get: () => fake.muted });
        fake.tracks.push(track);
        fake.quiet = () => {
          gain.gain.value = 0;
        };
        return dest.stream;
      };
    }

    class FakeDataChannel {
      readyState = "connecting";
      onopen: ((e: Event) => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onclose: ((e: Event) => void) | null = null;
      sent: string[] = [];
      send(data: string) {
        this.sent.push(data);
      }
      close() {
        this.readyState = "closed";
      }
    }

    class FakePeerConnection {
      connectionState = "new";
      closed = false;
      onconnectionstatechange: ((e: Event) => void) | null = null;
      dc = new FakeDataChannel();
      constructor() {
        fake.pcs.push(this);
      }
      /** What is being sent now. Every real browser's sender has replaceTrack (issue 415). */
      sender: { track: MediaStreamTrack | null; replaceTrack(t: MediaStreamTrack | null): Promise<void> } | null = null;
      addTrack(track: MediaStreamTrack) {
        const sender = {
          track: track as MediaStreamTrack | null,
          async replaceTrack(t: MediaStreamTrack | null) {
            fake.replaceTries += 1;
            if (fake.replaceFails > 0) {
              fake.replaceFails -= 1;
              throw new DOMException("refused", "InvalidModificationError");
            }
            sender.track = t;
          },
        };
        this.sender = sender;
        return sender;
      }
      createDataChannel() {
        return this.dc;
      }
      async createOffer() {
        return { type: "offer", sdp: "v=0 fake-offer" };
      }
      async setLocalDescription() {}
      async setRemoteDescription() {
        setTimeout(() => {
          this.setState("connecting");
          this.setState("connected");
          this.dc.readyState = "open";
          this.dc.onopen?.(new Event("open"));
        }, 0);
      }
      setState(state: string) {
        if (this.closed) return;
        this.connectionState = state;
        this.onconnectionstatechange?.(new Event("connectionstatechange"));
      }
      emit(data: unknown) {
        this.dc.onmessage?.({ data: JSON.stringify(data) });
      }
      close() {
        // Like the real one: close() fires no connectionstatechange.
        this.closed = true;
        this.connectionState = "closed";
        this.dc.readyState = "closed";
      }
    }
    (window as unknown as { RTCPeerConnection: unknown }).RTCPeerConnection = FakePeerConnection;
  }, options.wakeLock !== false);
}

/** Route our own APIs and the realtime calls URL. Call after installFakeCall, before opening the page. */
export async function routeFakeCall(page: Page, replyFor: ReplyFor, options: { checkStatus?: number } = {}): Promise<FakeCallLog> {
  const log: FakeCallLog = { secrets: 0, offers: 0, checkTokens: [] };
  // routeChecks blocks OpenAI and Fireworks and answers /api/check; the routes below,
  // registered later, take precedence where they overlap.
  await routeChecks(page, replyFor);
  await page.route("**/api/transcription/secret", (route) => {
    log.secrets += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: `test-secret-${log.secrets}` }) });
  });
  await page.route("https://api.openai.com/v1/realtime/calls", (route) => {
    log.offers += 1;
    return route.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake-answer" });
  });
  await page.route("**/api/check", (route) => {
    log.checkTokens.push(route.request().headers()["x-mch-session"] ?? "");
    if (options.checkStatus) return route.fulfill({ status: options.checkStatus, body: "" });
    return route.fallback();
  });
  return log;
}

/** Open /listening on the real path and wait until the fake connection is up. */
export async function openRealListening(page: Page): Promise<void> {
  // Slice 51 (issue 166): the microphone opens only after a press. Leave the same
  // one-shot token a Start listening press leaves (lib/listening/start-intent.ts),
  // so this opens the real path the way a press does.
  if (!page.url().startsWith("http")) await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
  await page.getByTestId("listening-pill").waitFor();
  await waitConnected(page);
}

/** Wait until the newest fake connection is "connected" (a session is up). */
export async function waitConnected(page: Page, count?: number): Promise<void> {
  await page.waitForFunction(
    (n) => {
      const pcs = (window as unknown as FakeWindow).__fake.pcs;
      return (n === undefined || pcs.length >= n) && pcs.at(-1)?.connectionState === "connected";
    },
    count,
  );
}

export async function pcCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as FakeWindow).__fake.pcs.length);
}

/** Set the newest connection's state; fires connectionstatechange as the browser does. */
export async function setConnection(page: Page, state: "connected" | "disconnected" | "failed"): Promise<void> {
  await page.evaluate((s) => (window as unknown as FakeWindow).__fake.pcs.at(-1)!.setState(s), state);
}

/** One finished turn from the transcription service, as realtime events on the data channel. */
export async function hear(page: Page, text: string): Promise<void> {
  await page.evaluate((line) => {
    const fake = (window as unknown as FakeWindow).__fake;
    const pc = fake.pcs.at(-1)!;
    const item_id = `item_${(fake.item += 1)}`;
    pc.emit({ type: "input_audio_buffer.committed", item_id });
    pc.emit({ type: "conversation.item.input_audio_transcription.delta", item_id, delta: line });
    pc.emit({ type: "conversation.item.input_audio_transcription.completed", item_id, transcript: line });
  }, text);
}

/** Fake the page going to the background (or the screen locking), or coming back. */
export async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((h) => {
    (window as unknown as FakeWindow).__fake.hidden = h;
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

/** The phone ends the microphone track (it is stopped, then "ended" fires). */
export async function endMic(page: Page): Promise<void> {
  await page.evaluate(() => {
    const track = (window as unknown as FakeWindow).__fake.tracks.at(-1)!;
    track.stop();
    track.dispatchEvent(new Event("ended"));
  });
}

/** The phone mutes (or unmutes) the microphone track. */
export async function muteMic(page: Page, muted: boolean): Promise<void> {
  await page.evaluate((m) => {
    const fake = (window as unknown as FakeWindow).__fake;
    fake.muted = m;
    fake.tracks.at(-1)!.dispatchEvent(new Event(m ? "mute" : "unmute"));
  }, muted);
}

export async function fakeCounts(page: Page): Promise<{ gum: number; resumes: number; pcs: number }> {
  return page.evaluate(() => {
    const f = (window as unknown as FakeWindow).__fake;
    return { gum: f.gum, resumes: f.resumes, pcs: f.pcs.length };
  });
}
