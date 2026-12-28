// Point 1 of the 06:18Z measurement: count holder input blocks that are missing
// or all zero while the recording's speech is playing. Same recording, far end
// and counting as arrived-audio at 1500 ms. The app worklet file is unchanged;
// this test serves a copy that also counts. Runs only when ARRIVED_AUDIO_GAPS=1.
// ARRIVED_AUDIO_PLAYBACK=1 adds latencyHint "playback" on the holder's
// AudioContext only, so both sides of a pair run the same build.
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS } from "./helpers";

const WAV = path.join(__dirname, "..", "public", "demo", "sample-call.wav");
const WORKLET = path.join(__dirname, "..", "public", "early-audio-worklet.v1.js");
const HOP = 240;
const DELAY = 1500;
const FIRST_NONZERO_S = 0.3; // sample-call.wav is digital silence until 0.3 s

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

const STRETCHES: Array<[number, number]> = [];
for (let i = 0; i < ORIGINAL.length; i += 1) {
  if (ORIGINAL[i] <= SPEECH) continue;
  let last = i;
  for (let j = i; j < ORIGINAL.length && j - last < 25; j += 1) if (ORIGINAL[j] > SPEECH) last = j;
  if (last - i >= 15 && last < 1000) STRETCHES.push([i, last + 1]);
  i = last;
}

type Arrival = { said: number; length: number; arrived: number | null; match: number; whole: number };
type Gap = { t: number; kind: "missing" | "zero"; rec: number };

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

function inSpeech(rec: number): boolean {
  return STRETCHES.some(([a, b]) => rec >= a / 100 && rec < b / 100);
}

/** Original worklet, plus a count of missing or all-zero input blocks. */
function countingWorkletSource(): string {
  return `const CAP = 20;
registerProcessor("early-audio", class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.q = []; this.open = false; this.quiet = 0; this.done = false; this.heard = false;
    this.gaps = []; this.blocks = 0; this.missing = 0; this.zero = 0;
    this.firstProcess = null; this.firstHeard = null;
    this.turns = []; this.lastZero = null;
    this.port.onmessage = () => { this.open = true; };
  }
  process(inputs, outputs) {
    const ch = inputs[0];
    const i = ch && ch[0];
    const o = outputs[0][0];
    this.blocks += 1;
    if (this.firstProcess === null) this.firstProcess = currentTime;
    const missing = !i;
    let allZero = false;
    if (i) {
      allZero = true;
      for (let k = 0; k < i.length; k += 1) if (i[k] !== 0) { allZero = false; break; }
    }
    if (missing) { this.missing += 1; this.gaps.push({ t: currentTime, kind: "missing" }); }
    else if (allZero) { this.zero += 1; this.gaps.push({ t: currentTime, kind: "zero" }); }
    const silent = missing || allZero;
    if (this.lastZero === null || silent !== this.lastZero) {
      if (this.turns.length < 40) this.turns.push({ t: currentTime, silent });
      this.lastZero = silent;
    }
    if (this.blocks % 40 === 0 || this.done) {
      this.port.postMessage({ kind: "gap-count", gaps: this.gaps, blocks: this.blocks, missing: this.missing, zero: this.zero, firstProcess: this.firstProcess, firstHeard: this.firstHeard, sampleRate, turns: this.turns });
    }
    if (this.done) { if (i) o.set(i); return true; }
    if (i) { if (!this.heard) { this.heard = true; this.firstHeard = currentTime; this.port.postMessage("started"); } this.q.push(i.slice()); }
    if (this.q.length > CAP * sampleRate / 128) this.q.shift();
    if (!this.open) return true;
    let b = this.q.shift();
    while (b && this.q.length) {
      let s = 0; for (const v of b) s += v * v;
      this.quiet = Math.sqrt(s / b.length) < 0.01 ? this.quiet + 128 / sampleRate : 0;
      if (this.quiet <= 0.2) break;
      b = this.q.shift();
    }
    if (b) o.set(b);
    if (!this.q.length) { this.done = true; this.port.postMessage("caught-up"); this.port.postMessage({ kind: "gap-count", gaps: this.gaps, blocks: this.blocks, missing: this.missing, zero: this.zero, firstProcess: this.firstProcess, firstHeard: this.firstHeard, sampleRate, turns: this.turns }); }
    return true;
  }
});
`;
}

const RUN = process.env.ARRIVED_AUDIO_GAPS === "1";
const PLAYBACK = process.env.ARRIVED_AUDIO_PLAYBACK === "1";
test.skip(!RUN, "set ARRIVED_AUDIO_GAPS=1 to count missing or silent holder inputs");

const ORIGINAL_WORKLET = fs.readFileSync(WORKLET, "utf8");
if (!ORIGINAL_WORKLET.includes("this.q.push(i.slice())") || !ORIGINAL_WORKLET.includes('this.port.postMessage("caught-up")')) {
  throw new Error("public/early-audio-worklet.v1.js no longer matches the holder this count copies");
}

test("gap count: missing or silent holder inputs while speech plays, connection after 1500 ms", async ({ playwright, baseURL }, info) => {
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
    // AudioWorklet.addModule is not visible to Playwright routing, so the counting
    // copy is served at the browser fetch layer.
    const cdp = await page.context().newCDPSession(page);
    const workletBody = Buffer.from(countingWorkletSource(), "utf8").toString("base64");
    await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*early-audio-worklet.v1.js*", requestStage: "Request" }] });
    cdp.on("Fetch.requestPaused", (event) => {
      void cdp.send("Fetch.fulfillRequest", {
        requestId: event.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: "Content-Type", value: "application/javascript" },
          { name: "Cache-Control", value: "no-store" },
        ],
        body: workletBody,
      });
    });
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
        pc.ontrack = (e) => {
          const reader = (e.receiver as any).createEncodedStreams().readable.getReader();
          void (async () => {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) return;
              if (!value.data.byteLength) continue;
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
    await page.addInitScript((playback: boolean) => {
      const w = window as any;
      w.__gapReport = null;
      w.__gumAt = null;
      w.__ctxAt = null;
      w.__caughtUpAt = null;
      w.__workletOk = null;
      w.__holderNode = false;
      w.__holderPlayback = playback;
      w.__holderCtxPatched = false;
      w.__baseLatency = null;
      w.__meterLatencyHint = undefined;
      const add = AudioWorklet.prototype.addModule;
      AudioWorklet.prototype.addModule = function (this: AudioWorklet, ...a: Parameters<typeof add>) {
        return add.apply(this, a).then(
          () => { w.__workletOk = true; },
          (error) => { w.__workletOk = false; throw error; },
        );
      };
      const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (c) => {
        const stream = await gum(c);
        w.__gumAt = performance.now();
        return stream;
      };
      const OrigAC = window.AudioContext;
      window.AudioContext = class extends OrigAC {
        constructor(o?: AudioContextOptions) {
          const sink = (o as { sinkId?: { type?: string } } | undefined)?.sinkId;
          const holderSink = !!sink && typeof sink === "object" && sink.type === "none";
          // The holder opens the first speakerless context. The level meter
          // opens the next one, and that one is left as the app made it.
          let opts = o;
          if (playback && holderSink && !w.__holderCtxPatched) {
            opts = { ...(o as AudioContextOptions), latencyHint: "playback" };
            w.__holderCtxPatched = true;
          }
          super(opts);
          if (w.__ctxAt == null) {
            w.__ctxAt = performance.now();
            w.__ctxRate = this.sampleRate;
            w.__latencyHint = (opts as { latencyHint?: unknown } | undefined)?.latencyHint ?? null;
            w.__sinkId = (opts as { sinkId?: unknown } | undefined)?.sinkId ?? null;
            w.__baseLatency = this.baseLatency;
          } else if (holderSink && w.__meterLatencyHint == null) {
            w.__meterLatencyHint = (o as { latencyHint?: unknown } | undefined)?.latencyHint ?? null;
          }
        }
      } as typeof AudioContext;
      const OrigNode = window.AudioWorkletNode;
      window.AudioWorkletNode = class extends OrigNode {
        constructor(ctx: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
          super(ctx, name, options);
          if (name !== "early-audio") return;
          w.__holderNode = true;
          const port = this.port;
          let appHandler: ((e: MessageEvent) => void) | null = null;
          Object.defineProperty(port, "onmessage", {
            configurable: true,
            get() { return appHandler; },
            set(fn) {
              appHandler = fn;
            },
          });
          port.addEventListener("message", (e: MessageEvent) => {
            if (e.data === "started" || e.data === "caught-up") {
              if (e.data === "caught-up") w.__caughtUpAt = performance.now();
              appHandler?.(e);
            } else if (e.data && e.data.kind === "gap-count") {
              w.__gapReport = e.data;
            }
          });
          port.start();
        }
      };
      const real = window.fetch.bind(window);
      window.fetch = async (i: RequestInfo | URL, init?: RequestInit) =>
        String(i).startsWith("https://api.openai.com/v1/realtime/calls")
          ? new Response(await w.__answer(String(init?.body)), { status: 200 })
          : real(i, init);
    }, PLAYBACK);
    await page.goto(MY_CALLS);
    await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
    await page.goto(`${APP}listening`);
    await page.waitForTimeout(DELAY + 12_500);
    expect(await end.evaluate(() => (window as any).failed ?? null), "the far end could unpack everything").toBeNull();
    const tap = await page.evaluate(() => {
      const w = window as any;
      return {
        report: w.__gapReport,
        gumAt: w.__gumAt,
        ctxAt: w.__ctxAt,
        ctxRate: w.__ctxRate ?? null,
        latencyHint: w.__latencyHint,
        sinkId: w.__sinkId,
        baseLatency: w.__baseLatency,
        meterLatencyHint: w.__meterLatencyHint ?? null,
        holderPlayback: w.__holderPlayback,
        caughtUpAt: w.__caughtUpAt,
        workletOk: w.__workletOk,
        holderNode: w.__holderNode,
      };
    });
    expect(tap.workletOk, "the counting worklet loaded").toBe(true);
    expect(tap.holderNode, "the holder node was created").toBe(true);
    expect(tap.report, "the counting worklet posted its gap report").toBeTruthy();
    const report = tap.report as { gaps: Array<{ t: number; kind: "missing" | "zero" }>; blocks: number; missing: number; zero: number; firstProcess: number | null; firstHeard: number | null; sampleRate: number; turns: Array<{ t: number; silent: boolean }> };
    const gumOffset = tap.gumAt != null && tap.ctxAt != null ? (tap.ctxAt - tap.gumAt) / 1000 : 0;
    // The recording's first non-zero sample is at 0.3 s. The worklet's first
    // input block can be silent zeros, and a zero-filled buffer still counts as
    // "started", so align on the first block that is not silent.
    const soundStart = report.turns.find((x) => !x.silent)?.t ?? null;
    const heardOffset = soundStart != null ? FIRST_NONZERO_S - soundStart : null;
    const mapped: Gap[] = report.gaps.map((g) => {
      const recHeard = heardOffset != null ? g.t + heardOffset : g.t - gumOffset;
      return { t: +g.t.toFixed(4), kind: g.kind, rec: +recHeard.toFixed(4) };
    });
    const speechGaps = mapped.filter((g) => inSpeech(g.rec));
    const speechGapGroups: Array<{ from: number; to: number; n: number; kind: string }> = [];
    for (const g of speechGaps) {
      const last = speechGapGroups.at(-1);
      if (last && g.kind === last.kind && g.rec - last.to < 0.01) {
        last.to = g.rec;
        last.n += 1;
      } else speechGapGroups.push({ from: g.rec, to: g.rec, n: 1, kind: g.kind });
    }
    const found = arrivals(await end.evaluate(() => (window as any).got));
    const lowest = Math.min(...found.map((f) => f.whole));
    const load = fs.readFileSync("/proc/loadavg", "utf8").trim();
    const caughtUpS = tap.caughtUpAt != null && tap.gumAt != null ? +((tap.caughtUpAt - tap.gumAt) / 1000).toFixed(3) : null;
    console.log(`GAPS #${info.repeatEachIndex} load=${load} blocks=${report.blocks} missing=${report.missing} zero=${report.zero} firstProcess=${report.firstProcess} firstHeard=${report.firstHeard} soundStart=${soundStart} gumOffset=${gumOffset.toFixed(4)} heardOffset=${heardOffset} ctxRate=${tap.ctxRate} sampleRate=${report.sampleRate} latencyHint=${JSON.stringify(tap.latencyHint)} sinkId=${JSON.stringify(tap.sinkId)} baseLatency=${tap.baseLatency} meterLatencyHint=${JSON.stringify(tap.meterLatencyHint)} playback=${tap.holderPlayback} caughtUpS=${caughtUpS} lowest=${lowest} speechGaps=${speechGaps.length} workletOk=${tap.workletOk} holderNode=${tap.holderNode}`);
    console.log(`GAPS turns #${info.repeatEachIndex} ${JSON.stringify(report.turns.map((x) => [+x.t.toFixed(4), x.silent ? "silent" : "sound"]))}`);
    console.log(`GAPS speech #${info.repeatEachIndex} ${JSON.stringify(speechGapGroups)}`);
    console.log(`GAPS arrived #${info.repeatEachIndex} ${JSON.stringify(found.map((f) => [f.said, f.length, f.arrived, f.match, f.whole]))}`);
    expect(report.blocks, "the holder processed input blocks").toBeGreaterThan(100);
    expect(soundStart, "the holder received sound from the recording").not.toBeNull();
    if (PLAYBACK) expect(tap.latencyHint, "the holder context asked for playback latency").toBe("playback");
    else expect(tap.latencyHint, "the holder context kept the browser default latency").toBeNull();
    expect(tap.meterLatencyHint, "the level meter context was not given playback").toBeNull();
  } finally {
    await near.close();
    await far.close();
  }
});
