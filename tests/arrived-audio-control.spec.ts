// Control for arrived-audio: the same recording, far end and counting, with the
// microphone sent directly (no holder). The recording starts only after the
// connection is open, because its first word is at 0.36 s and the connection
// cannot open that soon. Runs only when ARRIVED_AUDIO_CONTROL=1, so the normal
// suite does not grow. Run this file alone, with no other browser open.
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS } from "./helpers";

const WAV = path.join(__dirname, "..", "public", "demo", "sample-call.wav");
const HOP = 240; // 10 ms at 24 kHz
const DELAY = 1500;

/** Loudness per 10 ms. */
function loudness(x: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i + HOP <= x.length; i += HOP) {
    let s = 0;
    for (let k = i; k < i + HOP; k += 1) s += x[k] * x[k];
    out.push(Math.sqrt(s / HOP));
  }
  return out;
}

const file = fs.readFileSync(WAV);
const pcm = file.subarray(file.indexOf("data") + 8);
const ORIGINAL = loudness(new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~1))));
const SPEECH = Math.max(...ORIGINAL) * 0.03;

/** The recording's stretches of speech that end in its first 10 s: [from, to), split at 250 ms of quiet. */
const STRETCHES: Array<[number, number]> = [];
for (let i = 0; i < ORIGINAL.length; i += 1) {
  if (ORIGINAL[i] <= SPEECH) continue;
  let last = i;
  for (let j = i; j < ORIGINAL.length && j - last < 25; j += 1) if (ORIGINAL[j] > SPEECH) last = j;
  if (last - i >= 15 && last < 1000) STRETCHES.push([i, last + 1]);
  i = last;
}
const FIRST_WORD_S = STRETCHES[0][0] / 100;

type Arrival = { said: number; length: number; arrived: number | null; match: number; whole: number };

/**
 * Looks for each stretch after the one before it, no later than its own pause plus 0.3 s.
 * Pauses may be shorter (the holder skips quiet), speech may not. `whole` is the share of the
 * stretch's loud moments that are there.
 */
function arrivals(got: number[]): Arrival[] {
  const g = loudness(got);
  const unit = (a: number[]) => {
    const m = a.reduce((p, c) => p + c, 0) / a.length;
    const n = Math.sqrt(a.reduce((p, c) => p + (c - m) ** 2, 0)) || 1;
    return a.map((v) => (v - m) / n);
  };
  const firstSound = Math.max(0, g.findIndex((v) => v > SPEECH));
  let from = Math.max(0, firstSound - 20);
  let to = firstSound + 20;
  return STRETCHES.map(([a, b], n) => {
    const want = ORIGINAL.slice(a, b);
    const w = unit(want);
    let match = -1;
    let at = from;
    for (let k = from; k <= to && k + want.length <= g.length; k += 1) {
      const h = unit(g.slice(k, k + want.length));
      const c = w.reduce((p, v, i) => p + v * h[i], 0);
      if (c > match) [match, at] = [c, k];
    }
    const loud = want.map((v, i) => [v, g[at + i] ?? 0]).filter(([v]) => v > SPEECH);
    const whole = loud.filter(([v, h]) => h > v * 0.35).length / loud.length;
    const next = STRETCHES[n + 1];
    from = at + want.length - 5;
    to = at + want.length + (next ? next[0] - b : 0) + 30;
    return { said: a / 100, length: (b - a) / 100, arrived: match > 0 ? at / 100 : null, match: +match.toFixed(2), whole: +whole.toFixed(2) };
  });
}

const RUN = process.env.ARRIVED_AUDIO_CONTROL === "1";

test.skip(!RUN, "set ARRIVED_AUDIO_CONTROL=1 to run the direct-microphone control");

test("control: microphone sent directly, connection open before the first word", async ({ playwright, baseURL }, info) => {
  test.setTimeout(90_000);
  const far = await playwright.chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"] });
  const near = await playwright.chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${WAV}%noloop`, "--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"],
  });
  try {
    const end = await far.newPage();
    await end.route("**/*", (r) => r.fulfill({ contentType: "text/html", body: "<p>far end" }));
    await end.goto("http://localhost:9/");
    const page = await (await near.newContext({ baseURL })).newPage();
    await page.route((u) => u.hostname !== "127.0.0.1" && u.hostname !== "localhost", (r) => r.abort());
    await page.route("**/api/check", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, seq: 0, level: "ok", notes: [], reasons: [], highlight: null, provider: "test", fellBack: false }) }));
    await page.route("**/api/transcription/secret", async (r) => {
      await new Promise((x) => setTimeout(x, DELAY));
      await r.fulfill({ contentType: "application/json", body: JSON.stringify({ value: "ek_test", expiresAt: 0 }) });
    });
    await page.exposeFunction("__answer", (offer: string) =>
      end.evaluate(async (sdp) => {
        const w = window as any;
        const pc = new RTCPeerConnection({ encodedInsertableStreams: true } as RTCConfiguration);
        const got: number[] = (w.got = []);
        let first: number | null = null;
        const decoder = new AudioDecoder({
          output: (d) => {
            const x = new Float32Array(d.numberOfFrames);
            d.copyTo(x, { planeIndex: 0, format: "f32-planar" });
            const at = Math.round((d.timestamp * 24) / 1000);
            while (got.length < at) got.push(0);
            for (let i = 0; i < x.length; i += 2) got[at + i / 2] = Math.round(x[i] * 32767);
            d.close();
          },
          error: (e) => (w.failed = String(e)),
        });
        decoder.configure({ codec: "opus", sampleRate: 48000, numberOfChannels: 1 });
        w.keep = [pc, decoder];
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === "connected") w.connectedAt ??= Date.now();
        };
        pc.ontrack = (e) => {
          const reader = (e.receiver as any).createEncodedStreams().readable.getReader();
          void (async () => {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) return;
              if (!value.data.byteLength) continue;
              w.firstPacketAt ??= Date.now();
              first ??= value.timestamp as number;
              const since = (value.timestamp - first) >>> 0;
              if (since < 48000 * 120) decoder.decode(new EncodedAudioChunk({ type: "key", timestamp: Math.round((since * 1000) / 48), data: value.data }));
            }
          })();
        };
        await pc.setRemoteDescription({ type: "offer", sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        await new Promise<void>((done) => {
          pc.onicegatheringstatechange = () => pc.iceGatheringState === "complete" && done();
          setTimeout(done, 1500);
        });
        return pc.localDescription!.sdp;
      }, offer),
    );
    await page.addInitScript(() => {
      const w = window as any;
      w.__holder = false;
      w.__direct = false;
      Object.defineProperty(AudioContext.prototype, "audioWorklet", {
        configurable: true,
        get() {
          throw new Error("no worklets here");
        },
      });
      const OrigNode = window.AudioWorkletNode;
      window.AudioWorkletNode = class extends OrigNode {
        constructor(ctx: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
          super(ctx, name, options);
          if (name === "early-audio") w.__holder = true;
        }
      };
      const realGum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      w.__realGum = realGum;
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext();
        void ctx.resume().catch(() => {});
        const dest = ctx.createMediaStreamDestination();
        w.__placeholder = { ctx, dest, track: dest.stream.getAudioTracks()[0] };
        w.__placeholderAt = Date.now();
        return dest.stream;
      };
      const OrigPC = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends OrigPC {
        constructor(...args: any[]) {
          super(...args);
          w.__pc = this;
        }
      } as typeof RTCPeerConnection;
      w.__startRecording = async () => {
        const stream = await realGum({ audio: true });
        w.__micStream = stream;
        w.__recordingStartedAt = Date.now();
        const pc = w.__pc as RTCPeerConnection;
        const sender = pc.getSenders().find((s) => s.track);
        const track = stream.getAudioTracks()[0];
        if (!sender || !track) throw new Error("no sender or microphone track");
        await sender.replaceTrack(track);
        w.__direct = sender.track === track;
        w.__replacedAt = Date.now();
      };
      const real = window.fetch.bind(window);
      window.fetch = async (i: RequestInfo | URL, init?: RequestInit) =>
        String(i).startsWith("https://api.openai.com/v1/realtime/calls")
          ? new Response(await w.__answer(String(init?.body)), { status: 200 })
          : real(i, init);
    });
    await page.goto(MY_CALLS);
    await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
    await page.goto(`${APP}listening`);
    await expect
      .poll(async () => page.evaluate(() => (window as any).__pc?.connectionState ?? null), { timeout: 20_000 })
      .toBe("connected");
    const connectedAt = await page.evaluate(() => Date.now());
    await page.evaluate(() => (window as any).__startRecording());
    await page.waitForTimeout(12_500);
    expect(await end.evaluate(() => (window as any).failed ?? null), "the far end could unpack everything").toBeNull();
    const proof = await page.evaluate(() => {
      const w = window as any;
      const sender = (w.__pc as RTCPeerConnection | undefined)?.getSenders().find((s) => s.track);
      return {
        holder: w.__holder === true,
        direct: w.__direct === true && sender?.track === w.__micStream?.getAudioTracks()[0],
        placeholderAt: w.__placeholderAt ?? null,
        recordingStartedAt: w.__recordingStartedAt ?? null,
        replacedAt: w.__replacedAt ?? null,
        connectionState: w.__pc?.connectionState ?? null,
      };
    });
    const farProof = await end.evaluate(() => {
      const w = window as any;
      return { connectedAt: w.connectedAt ?? null, firstPacketAt: w.firstPacketAt ?? null };
    });
    const firstWordAt = (proof.recordingStartedAt ?? 0) + FIRST_WORD_S * 1000;
    const openBeforeFirstWord = connectedAt < firstWordAt && (farProof.connectedAt ?? 0) < firstWordAt;
    const load = fs.readFileSync("/proc/loadavg", "utf8").trim();
    console.log(
      `CONTROL #${info.repeatEachIndex} connectedAt=${connectedAt} farConnectedAt=${farProof.connectedAt} recordingStartedAt=${proof.recordingStartedAt} firstWordAt=${firstWordAt} firstWordS=${FIRST_WORD_S} openBeforeFirstWord=${openBeforeFirstWord} holder=${proof.holder} direct=${proof.direct} connection=${proof.connectionState} load=${load}`,
    );
    expect(proof.holder, "the holder does not start").toBe(false);
    expect(proof.direct, "the microphone is sent directly").toBe(true);
    expect(proof.recordingStartedAt, "the recording started").toBeTruthy();
    expect(openBeforeFirstWord, "the connection is open before the first word of the recording").toBe(true);
    const found = arrivals(await end.evaluate(() => (window as any).got));
    console.log(`ARRIVED control #${info.repeatEachIndex} ${JSON.stringify(found.map((f) => [f.said, f.length, f.arrived, f.match, f.whole]))}`);
  } finally {
    await near.close();
    await far.close();
  }
});
