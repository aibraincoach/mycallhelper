// Issue 415: every word said while the connection opens must reach the transcriber.
// Two separate browsers. One runs the app with a recording as its microphone. The other stands
// in for OpenAI and unpacks what arrives itself, packet by packet, without an audio engine: an
// open speaker anywhere on the machine makes the app's own open fast and hides the fault. The
// app's browser is new each time, because its speaker is slow to open only once.
//
// The holder is judged on its own code: its output must keep at least 0.97 of each stretch
// that reached its input. A gap the browser put in that input is not the holder's fault.
// The far end is judged against the holder's output: more than 0.94 of each stretch, in order.
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS } from "./helpers";

const WAV = path.join(__dirname, "..", "public", "demo", "sample-call.wav");
const WORKLET = path.join(__dirname, "..", "public", "early-audio-worklet.v1.js");
const HOP = 240; // 10 ms at 24 kHz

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

type Arrival = { said: number; length: number; arrived: number | null; match: number; whole: number };

/**
 * Looks for each stretch after the one before it, no later than its own pause plus 0.3 s.
 * Pauses may be shorter (the holder skips quiet), speech may not. `whole` is the share of the
 * stretch's loud moments that are there.
 */
function arrivals(got: number[], wantLoud: number[] = ORIGINAL): Arrival[] {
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
    const want = wantLoud.slice(a, b);
    const w = unit(want);
    let match = -1;
    let at = from;
    for (let k = from; k <= to && k + want.length <= g.length; k += 1) {
      const h = unit(g.slice(k, k + want.length));
      const c = w.reduce((p, v, i) => p + v * h[i], 0);
      if (c > match) [match, at] = [c, k];
    }
    const loud = want.map((v, i) => [v, g[at + i] ?? 0]).filter(([v]) => v > SPEECH);
    const whole = loud.length ? loud.filter(([v, h]) => h > v * 0.35).length / loud.length : 0;
    const next = STRETCHES[n + 1];
    from = at + want.length - 5;
    to = at + want.length + (next ? next[0] - b : 0) + 30;
    return { said: a / 100, length: (b - a) / 100, arrived: match > 0 ? at / 100 : null, match: +match.toFixed(2), whole: +whole.toFixed(2) };
  });
}

/** How much of each stretch in `input` is still in `output`. */
function kept(input: number[], output: number[]): Arrival[] {
  const inn = loudness(input);
  const placed = arrivals(input);
  const g = loudness(output);
  const unit = (a: number[]) => {
    const m = a.reduce((p, c) => p + c, 0) / a.length;
    const n = Math.sqrt(a.reduce((p, c) => p + (c - m) ** 2, 0)) || 1;
    return a.map((v) => (v - m) / n);
  };
  const firstSound = Math.max(0, g.findIndex((v) => v > SPEECH));
  let from = Math.max(0, firstSound - 20);
  let to = firstSound + 20;
  return placed.map((found, n) => {
    const [a, b] = STRETCHES[n];
    const span = b - a;
    const atIn = found.arrived == null ? 0 : Math.round(found.arrived * 100);
    const want = inn.slice(atIn, atIn + span);
    const w = unit(want.length === span ? want : Array.from({ length: span }, (_, i) => want[i] ?? 0));
    let match = -1;
    let at = from;
    for (let k = from; k <= to && k + span <= g.length; k += 1) {
      const h = unit(g.slice(k, k + span));
      const c = w.reduce((p, v, i) => p + v * h[i], 0);
      if (c > match) [match, at] = [c, k];
    }
    const loud = want.map((v, i) => [v, g[at + i] ?? 0]).filter(([v]) => v > SPEECH);
    // No loud moment reached the input: the holder is not asked to invent it.
    const whole = loud.length ? loud.filter(([v, h]) => h > v * 0.35).length / loud.length : 1;
    const next = STRETCHES[n + 1];
    from = at + span - 5;
    to = at + span + (next ? next[0] - b : 0) + 30;
    return { said: a / 100, length: span / 100, arrived: match > 0 ? at / 100 : null, match: +match.toFixed(2), whole: +whole.toFixed(2) };
  });
}

function to24k(samples: number[], rate: number): number[] {
  if (rate === 24000) return samples;
  if (rate === 48000) {
    const out: number[] = [];
    for (let i = 0; i < samples.length; i += 2) out.push(samples[i]);
    return out;
  }
  const out: number[] = [];
  const step = rate / 24000;
  for (let i = 0; i < samples.length / step; i += 1) out.push(samples[Math.min(samples.length - 1, Math.round(i * step))] ?? 0);
  return out;
}

/** The app's real worklet file, wrapped so each input block and each output block is copied. Never retyped. */
function recordingWorkletSource(): string {
  const body = fs.readFileSync(WORKLET, "utf8");
  return `(function (registerProcessor) {
${body}
})((name, C) => registerProcessor(name, class extends C {
  process(inputs, outputs, parameters) {
    const r = super.process(inputs, outputs, parameters);
    const inn = inputs[0] && inputs[0][0];
    const out = outputs[0] && outputs[0][0];
    if (!this.inBuf) { this.inBuf = []; this.outBuf = []; this.blocks = 0; }
    if (inn) for (let k = 0; k < inn.length; k += 1) this.inBuf.push(inn[k]);
    else if (out) for (let k = 0; k < out.length; k += 1) this.inBuf.push(0);
    if (out) for (let k = 0; k < out.length; k += 1) this.outBuf.push(out[k]);
    this.blocks += 1;
    if (this.blocks % 40 === 0 || this.done) {
      this.port.postMessage({ kind: "holder-io", rate: sampleRate, input: this.inBuf, output: this.outBuf });
      this.inBuf = []; this.outBuf = [];
    }
    return r;
  }
}));
`;
}

function writeDump(dir: string, delay: number, repeat: number, rate: number, input: number[], output: number[], far: number[]): void {
  fs.mkdirSync(dir, { recursive: true });
  const stem = path.join(dir, `arrived-${delay}-${repeat}`);
  fs.writeFileSync(`${stem}-meta.json`, JSON.stringify({ delay, repeat, rate, input: input.length, output: output.length, far: far.length }));
  fs.writeFileSync(`${stem}-input.f32`, Buffer.from(Float32Array.from(input).buffer));
  fs.writeFileSync(`${stem}-output.f32`, Buffer.from(Float32Array.from(output).buffer));
  fs.writeFileSync(`${stem}-far.i16`, Buffer.from(Int16Array.from(far).buffer));
}

// Run this file alone, with no other browser open. NO_SINK=1 takes the no-speaker option away, as in
// Safari and Firefox: on a machine whose speaker is slow to open it must then fail.
for (const delay of [1500, 6000]) {
  test(`every word said while connecting arrives, connection after ${delay} ms`, async ({ playwright, baseURL }, info) => {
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
      // Nothing leaves this machine.
      await page.route((u) => u.hostname !== "127.0.0.1" && u.hostname !== "localhost", (r) => r.abort());
      // AudioWorklet.addModule is not visible to Playwright routing, so the wrapped
      // real file is served at the browser fetch layer. The holder's own steps are unchanged.
      const cdp = await page.context().newCDPSession(page);
      const workletBody = Buffer.from(recordingWorkletSource(), "utf8").toString("base64");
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
        await new Promise((x) => setTimeout(x, delay));
        await r.fulfill({ contentType: "application/json", body: JSON.stringify({ value: "ek_test", expiresAt: 0 }) });
      });
      await page.exposeFunction("__answer", (offer: string) =>
        end.evaluate(async (sdp) => {
          const w = window as any;
          const pc = new RTCPeerConnection({ encodedInsertableStreams: true } as RTCConfiguration);
          // Unpack each packet itself and place it by its own timestamp: 48 kHz, then every second sample.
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
                if (!value.data.byteLength) continue; // one empty packet comes when the track is swapped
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
      await page.addInitScript((noOption) => {
        const w = window as any;
        w.__holderIn = [];
        w.__holderOut = [];
        w.__holderRate = 0;
        w.__holderNode = false;
        const real = window.fetch.bind(window);
        window.fetch = async (i: RequestInfo | URL, init?: RequestInit) =>
          String(i).startsWith("https://api.openai.com/v1/realtime/calls")
            ? new Response(await w.__answer(String(init?.body)), { status: 200 })
            : real(i, init);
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
              set(fn) { appHandler = fn; },
            });
            port.addEventListener("message", (e: MessageEvent) => {
              if (e.data === "started" || e.data === "caught-up") appHandler?.(e);
              else if (e.data && e.data.kind === "holder-io") {
                w.__holderRate = e.data.rate;
                for (const v of e.data.input) w.__holderIn.push(Math.round(v * 32767));
                for (const v of e.data.output) w.__holderOut.push(Math.round(v * 32767));
              }
            });
            port.start();
          }
        };
        if (noOption) {
          const AC = window.AudioContext;
          window.AudioContext = class extends AC { constructor(o?: AudioContextOptions) { super(o?.sampleRate ? { sampleRate: o.sampleRate } : undefined); } } as typeof AudioContext;
        }
      }, process.env.NO_SINK === "1");
      await page.goto(MY_CALLS);
      await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
      await page.goto(`${APP}listening`);
      await page.waitForTimeout(delay + 12_500);
      expect(await end.evaluate(() => (window as any).failed ?? null), "the far end could unpack everything").toBeNull();
      const tap = await page.evaluate(() => {
        const w = window as any;
        return { node: w.__holderNode as boolean, rate: w.__holderRate as number, input: w.__holderIn as number[], output: w.__holderOut as number[] };
      });
      expect(tap.node, "the holder node was created").toBe(true);
      expect(tap.input.length, "the holder input was recorded").toBeGreaterThan(24000);
      expect(tap.output.length, "the holder output was recorded").toBeGreaterThan(24000);
      const input = to24k(tap.input, tap.rate);
      const output = to24k(tap.output, tap.rate);
      const farGot = await end.evaluate(() => (window as any).got as number[]);
      const fromRecording = arrivals(input);
      const held = kept(input, output);
      const farHeld = kept(output, farGot);
      const found = arrivals(farGot);
      const dump = process.env.ARRIVED_AUDIO_DUMP;
      if (dump) writeDump(dump, delay, info.repeatEachIndex, tap.rate, tap.input, tap.output, farGot);
      const row = (items: Arrival[]) => JSON.stringify(items.map((f) => [f.said, f.length, f.arrived, f.match, f.whole]));
      console.log(`ARRIVED ${delay} #${info.repeatEachIndex} input-vs-recording ${row(fromRecording)}`);
      console.log(`ARRIVED ${delay} #${info.repeatEachIndex} output-vs-input ${row(held)}`);
      console.log(`ARRIVED ${delay} #${info.repeatEachIndex} far-vs-output ${row(farHeld)}`);
      console.log(`ARRIVED ${delay} #${info.repeatEachIndex} far ${row(found)}`);
      for (const f of held) {
        expect.soft(f.whole, `holder output keeps speech at ${f.said} s from its input`).toBeGreaterThanOrEqual(0.97);
      }
      for (const f of farHeld) {
        expect.soft(f.whole, `speech at ${f.said} s reaches the far end from the holder output`).toBeGreaterThan(0.94);
      }
      for (const f of found) {
        expect.soft(f.match, `speech at ${f.said} s arrives, in order`).toBeGreaterThan(0.75);
      }
    } finally {
      await near.close();
      await far.close();
    }
  });
}
