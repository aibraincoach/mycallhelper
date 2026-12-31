// Issue 415: every word said while the connection opens must reach the transcriber.
// Two separate browsers. One runs the app with a recording as its microphone. The other stands
// in for OpenAI and unpacks what arrives itself, packet by packet, without an audio engine: an
// open speaker anywhere on the machine makes the app's own open fast and hides the fault. The
// app's browser is new each time, because its speaker is slow to open only once.
//
// Judged: the first stretch in the holder input, match more than 0.75; the holder exact, sample for sample; the far end against the holder output, whole more than 0.94 and match more than 0.75, every stretch.
// Only printed: later stretches missing in the holder input, as "input damaged before the holder: ..."; far end against the recording; holder whole against input.
// Why later input is only printed: about 1 run in 20 loses about 0.3 s in the browser before our code; where exactly isn't proven.
// The holder is judged on its own blocks: each output block that is not all zero must be the
// next input block, sample for sample, or a later one. A skipped input block must itself be
// quiet (RMS under 0.01) and lie more than 200 ms into a quiet stretch. Blocks still held at
// the end of the recording do not count. An all-zero output that matches an all-zero input is
// passed on, not skipped. Catch-up may skip quiet blocks first and then output a later
// all-zero block; those skipped blocks must still be quiet and more than 200 ms into quiet.
// An all-zero output while the next held input is not zero, and cannot be skipped, is waiting
// before the holder is opened, and a loss after it is opened with blocks held.
// Samples are compared as they are, before any rounding or resampling.
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";

const WAV = path.join(__dirname, "..", "public", "demo", "sample-call.wav");
const WORKLET = path.join(__dirname, "..", "public", "early-audio-worklet.v2.js");
const HOP = 240; // 10 ms at 24 kHz
const RED_DUMP = "/home/ubuntu/.openrig/workspace/missions/my-call-helper-launch/slices/lost-first-words/measured6-red";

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
type HolderBlock = { input: number[] | null; output: number[]; open: boolean };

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

function allZero(block: number[]): boolean {
  for (let i = 0; i < block.length; i += 1) if (block[i] !== 0) return false;
  return true;
}

function sameBlock(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

function blockRms(block: number[]): number {
  let s = 0;
  for (let i = 0; i < block.length; i += 1) s += block[i] * block[i];
  return Math.sqrt(s / block.length);
}

/**
 * Exact holder check on the recorded blocks. No tolerance, no alignment.
 * `openedAt` is the first process call where the holder was open, or -1 if it never opened.
 */
function holderExact(blocks: HolderBlock[], rate: number, openedAt: number): { ok: boolean; why: string } {
  if (openedAt < 0) return { ok: false, why: "the holder was never opened" };
  const queue: number[][] = [];
  let quiet = 0;
  let heard = false;
  const take = (skipped: boolean): string | null => {
    const block = queue.shift();
    if (!block) return "the holder output a block with nothing held";
    if (blockRms(block) < 0.01) quiet += block.length / rate;
    else quiet = 0;
    if (!skipped) return null;
    if (blockRms(block) >= 0.01) return `a skipped input block was not quiet (RMS ${blockRms(block)})`;
    if (quiet <= 0.2) return `a skipped input block lay only ${quiet.toFixed(4)} s into a quiet stretch`;
    return null;
  };
  for (let t = 0; t < blocks.length; t += 1) {
    const step = blocks[t];
    if (step.input && (heard || !allZero(step.input))) {
      heard = true;
      queue.push(step.input);
    }
    const opened = t >= openedAt;
    if (!opened) {
      if (!allZero(step.output)) return { ok: false, why: `output block ${t} was not silent before the holder opened` };
      continue;
    }
    if (allZero(step.output)) {
      // Passed-on silence: the next held input is itself all zero, and the samples match.
      // A later all-zero match is allowed only when every skipped block is a legal quiet skip.
      let foundZero = -1;
      for (let k = 0; k < queue.length; k += 1) {
        if (sameBlock(step.output, queue[k])) {
          foundZero = k;
          break;
        }
      }
      if (foundZero < 0) {
        if (queue.length && !allZero(queue[0])) {
          return { ok: false, why: `silence while open at output block ${t}: the next held input is not zero` };
        }
        if (queue.length && allZero(queue[0])) {
          return { ok: false, why: `all-zero output block ${t} did not match the next held all-zero input` };
        }
        continue;
      }
      for (let k = 0; k < foundZero; k += 1) {
        const err = take(true);
        if (err) return { ok: false, why: `${err} before output block ${t}` };
      }
      const err = take(false);
      if (err) return { ok: false, why: `${err} at output block ${t}` };
      continue;
    }
    let found = -1;
    for (let k = 0; k < queue.length; k += 1) {
      if (sameBlock(step.output, queue[k])) {
        found = k;
        break;
      }
    }
    if (found < 0) return { ok: false, why: `output block ${t} matched no held input block, sample for sample` };
    for (let k = 0; k < found; k += 1) {
      const err = take(true);
      if (err) return { ok: false, why: `${err} before output block ${t}` };
    }
    const err = take(false);
    if (err) return { ok: false, why: `${err} at output block ${t}` };
  }
  return { ok: true, why: "every passed block matched, and every skipped block was quiet" };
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
    const input = inn ? Array.from(inn) : null;
    const output = out ? Array.from(out) : [];
    this.port.postMessage({ kind: "holder-io", rate: sampleRate, blocks: [{ input, output, open: !!this.open }] });
    return r;
  }
}));
`;
}

function flattenBlocks(blocks: HolderBlock[], side: "input" | "output"): number[] {
  const out: number[] = [];
  for (const b of blocks) {
    const src = side === "input" ? b.input : b.output;
    if (!src) {
      const n = b.output.length || 128;
      for (let k = 0; k < n; k += 1) out.push(0);
    } else {
      for (let k = 0; k < src.length; k += 1) out.push(Math.round(src[k] * 32767));
    }
  }
  return out;
}

function writeDump(dir: string, delay: number, repeat: number, rate: number, blocks: HolderBlock[], far: number[], openedAt: number, why: string): void {
  fs.mkdirSync(dir, { recursive: true });
  const stem = path.join(dir, `arrived-${delay}-${repeat}`);
  const input: number[] = [];
  const output: number[] = [];
  for (const b of blocks) {
    if (b.input) for (const v of b.input) input.push(v);
    else for (let k = 0; k < (b.output.length || 128); k += 1) input.push(0);
    for (const v of b.output) output.push(v);
  }
  fs.writeFileSync(`${stem}-meta.json`, JSON.stringify({ delay, repeat, rate, openedAt, why, blocks: blocks.length, input: input.length, output: output.length, far: far.length }));
  fs.writeFileSync(`${stem}-input.f32`, Buffer.from(Float32Array.from(input).buffer));
  fs.writeFileSync(`${stem}-output.f32`, Buffer.from(Float32Array.from(output).buffer));
  fs.writeFileSync(`${stem}-far.i16`, Buffer.from(Int16Array.from(far).buffer));
  fs.writeFileSync(`${stem}-blocks.json`, JSON.stringify(blocks));
}

// Run this file alone, with no other browser open. NO_SINK=1 takes the no-speaker option away, as in
// Safari and Firefox: on a machine whose speaker is slow to open it must then fail.
for (const delay of [1500, 2000, 6000, 2001]) {
  const reconnect = delay === 2001;
  test(reconnect ? "running call reconnect retains audio during two second hangup" : `every word said while connecting arrives, connection after ${delay} ms`, async ({ playwright, baseURL }, info) => {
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
      await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*early-audio-worklet.v2.js*", requestStage: "Request" }] });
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
      if (delay === 2000) await page.addInitScript(() => {
        sessionStorage.setItem("mch.transcriptionPass", "previous-ended-pass");
        sessionStorage.setItem("mch.transcriptionEndedPass", "previous-ended-pass");
      });
      let starts = 0;
      await page.route("**/api/transcription/start", async (r) => {
        starts++;
        if(reconnect) console.log("RECONNECT_START",starts,r.request().postDataJSON().previousPass);
        if (delay === 2000) expect(r.request().postDataJSON().previousPass).toBe("previous-ended-pass");
        // Simulate the server waiting two seconds for the previous hangup before SDP.
        if (!reconnect || starts === 2) await new Promise((x) => setTimeout(x, reconnect ? 2000 : delay));
        if (reconnect && starts === 2) expect(r.request().postDataJSON().previousPass).toBe("fake-local-audio-pass-1");
        const offer = r.request().postDataJSON().sdp;
        const answer = await page.evaluate(sdp => (window as any).__answer(sdp), offer);
        await r.fulfill({ json: { sdp: answer, pass: `fake-local-audio-pass-${starts}` } });
      });
      await page.route("**/api/transcription/end", async r=>{if(reconnect) await new Promise(resolve=>setTimeout(resolve,2000)); await r.fulfill({json:{ok:true}}).catch(()=>{});});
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
      await page.addInitScript(({noOption,reconnect}) => {
        const w = window as any;
        w.__holderBlocks = [];
        w.__holderRate = 0;
        w.__holderNode = false;
        if (reconnect) {
          const RealPC=window.RTCPeerConnection;
          window.RTCPeerConnection=class extends RealPC { constructor(config?:RTCConfiguration){super(config);w.__nearPC=this;} };
          w.__drop=()=>{Object.defineProperty(w.__nearPC,"connectionState",{configurable:true,value:"failed"});w.__nearPC.dispatchEvent(new Event("connectionstatechange"));};
        }
        const OrigNode = window.AudioWorkletNode;
        window.AudioWorkletNode = class extends OrigNode {
          constructor(ctx: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
            super(ctx, name, options);
            if (name !== "early-audio") return;
            w.__holderNode = true;
            if(reconnect) w.__holderBlocks=[];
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
                for (const b of e.data.blocks) w.__holderBlocks.push(b);
              }
            });
            port.start();
          }
        };
        if (noOption) {
          const AC = window.AudioContext;
          window.AudioContext = class extends AC { constructor(o?: AudioContextOptions) { super(o?.sampleRate ? { sampleRate: o.sampleRate } : undefined); } } as typeof AudioContext;
        }
      }, {noOption:process.env.NO_SINK === "1",reconnect});
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
      await page.goto(`${APP}listening`);
      if(reconnect){
        await expect(page.getByTestId("listening-timer")).toBeVisible({timeout:20000});
        await page.evaluate(()=>(window as any).__drop());
        await expect(page.getByTestId("problem-d")).toBeVisible();
        await page.waitForTimeout(650);
        await page.getByTestId("listening-try-again").click();
        await expect(page.getByTestId("problem-d")).toHaveCount(0,{timeout:20000});
        expect(starts).toBe(2);
        await page.waitForTimeout(10000);
      } else await page.waitForTimeout(delay + 12_500);
      expect(await end.evaluate(() => (window as any).failed ?? null), "the far end could unpack everything").toBeNull();
      const tap = await page.evaluate(() => {
        const w = window as any;
        return { node: w.__holderNode as boolean, rate: w.__holderRate as number, blocks: w.__holderBlocks as HolderBlock[] };
      });
      expect(tap.node, "the holder node was created").toBe(true);
      expect(tap.blocks.length, "the holder blocks were recorded").toBeGreaterThan(100);
      const openedAt = tap.blocks.findIndex((b) => b.open);
      const inputRaw = flattenBlocks(tap.blocks, "input");
      const outputRaw = flattenBlocks(tap.blocks, "output");
      expect(inputRaw.length, "the holder input was recorded").toBeGreaterThan(24000);
      expect(outputRaw.length, "the holder output was recorded").toBeGreaterThan(24000);
      const input = to24k(inputRaw, tap.rate);
      const output = to24k(outputRaw, tap.rate);
      const farGot = await end.evaluate(() => (window as any).got as number[]);
      if(reconnect){
        const exact=holderExact(tap.blocks,tap.rate,openedAt);
        const voicedBefore=tap.blocks.slice(0,openedAt).filter(b=>b.input && blockRms(b.input)>0.01).length;
        const voicedOut=tap.blocks.filter(b=>blockRms(b.output)>0.01).length;
        console.log("RECONNECT_AUDIO",JSON.stringify({openedAt,voicedBefore,voicedOut,exact,farSamples:farGot.length}));
        expect(voicedBefore).toBeGreaterThan(0);
        expect(exact.ok,exact.why).toBe(true);
        expect(voicedOut).toBeGreaterThanOrEqual(voicedBefore);
        expect(farGot.length).toBeGreaterThan(24000);
        return;
      }
      const fromRecording = arrivals(input);
      const held = kept(input, output);
      const farHeld = kept(output, farGot);
      const found = arrivals(farGot);
      const exact = holderExact(tap.blocks, tap.rate, openedAt);
      const row = (items: Arrival[]) => JSON.stringify(items.map((f) => [f.said, f.length, f.arrived, f.match, f.whole]));
      console.log(`ARRIVED ${delay} #${info.repeatEachIndex} openedAt ${openedAt} exact ${exact.ok} ${exact.why}`);
      console.log(`ARRIVED ${delay} #${info.repeatEachIndex} input-vs-recording ${row(fromRecording)}`);
      console.log(`ARRIVED ${delay} #${info.repeatEachIndex} output-vs-input ${row(held)}`);
      console.log(`ARRIVED ${delay} #${info.repeatEachIndex} far-vs-output ${row(farHeld)}`);
      console.log(`ARRIVED ${delay} #${info.repeatEachIndex} far ${row(found)}`);
      const first = fromRecording[0];
      const laterDamaged = fromRecording.slice(1).filter((f) => !(f.match > 0.75));
      if (laterDamaged.length) {
        console.log(
          `input damaged before the holder: ${laterDamaged.map((f) => `speech at ${f.said} s match ${f.match} whole ${f.whole}`).join(", ")}`,
        );
      }
      const chainRed =
        !(first && first.match > 0.75) ||
        !exact.ok ||
        farHeld.some((f) => !(f.whole > 0.94) || !(f.match > 0.75));
      const dump = process.env.ARRIVED_AUDIO_DUMP;
      if (dump) writeDump(dump, delay, info.repeatEachIndex, tap.rate, tap.blocks, farGot, openedAt, exact.why);
      if (chainRed) writeDump(RED_DUMP, delay, info.repeatEachIndex, tap.rate, tap.blocks, farGot, openedAt, exact.why);
      expect(first?.match, "speech at 0.36 s reaches the holder from the recording, in order").toBeGreaterThan(0.75);
      expect(exact.ok, exact.why).toBe(true);
      for (const f of farHeld) {
        expect.soft(f.whole, `speech at ${f.said} s reaches the far end from the holder output`).toBeGreaterThan(0.94);
        expect.soft(f.match, `speech at ${f.said} s reaches the far end from the holder output, in order`).toBeGreaterThan(0.75);
      }
    } finally {
      await near.close();
      await far.close();
    }
  });
}
