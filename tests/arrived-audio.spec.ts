import fs from "node:fs"; import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures"; import { APP, MY_CALLS } from "./helpers";
const WAV = path.join(__dirname, "..", "public", "demo", "sample-call.wav");

// Where the recording's first speech starts: the first 0.1 s window at or
// above 5% of the peak, sustained for three windows.
function firstSpeechStart(): number {
  const buf = fs.readFileSync(WAV);
  const raw = buf.subarray(44);
  const n = Math.floor(raw.length / 2);
  const peak = (() => {
    let m = 0;
    for (let i = 0; i < n; i++) { const v = Math.abs(raw.readInt16LE(i * 2)); if (v > m) m = v; }
    return m;
  })();
  const win = 2400;
  const rms = (k: number): number => {
    let s = 0;
    for (let j = 0; j < win; j++) { const v = raw.readInt16LE((k * win + j) * 2); s += v * v; }
    return Math.sqrt(s / win);
  };
  for (let k = 0; ; k++) {
    if (rms(k) >= peak * 0.05 && rms(k + 1) >= peak * 0.05 && rms(k + 2) >= peak * 0.05) {
      return Math.round(k * 0.1 * 10) / 10;
    }
  }
}
const FIRST_SPEECH_S = firstSpeechStart();

// Slice 415 (issue 415): on a real call, the first speech must arrive, not be
// lost while the connection opens. The page under test plays the sample file
// as its microphone through a looped-back fake connection; this spec reads
// what the other end heard and requires the recording's first speech to have
// arrived whole. Port of the planner's compare-arrived-audio.py method:
// 1.6 s windows of the original, first correlation >= 0.9 wins.
function firstWholeSecond(got: number[]): number | null {
  const buf = fs.readFileSync(WAV);
  const raw = buf.subarray(44); // 16-bit mono PCM
  const rec: number[] = new Array(Math.floor(raw.length / 2));
  for (let i = 0; i < rec.length; i++) rec[i] = raw.readInt16LE(i * 2);
  const env = (x: number[]): number[] => {
    const m = Math.floor(x.length / 480) * 480;
    const out: number[] = [];
    for (let i = 0; i < m; i += 480) {
      let s = 0;
      for (let j = 0; j < 480; j++) s += x[i + j] * x[i + j];
      out.push(Math.sqrt(s / 480));
    }
    return out;
  };
  const R = env(rec);
  const G = env(got);
  const norm = (a: number[]): number => Math.sqrt(a.reduce((s, v) => s + v * v, 0));
  for (let st = 0.3; st < 12; st += 0.4) {
    const i = Math.floor(st * 50);
    const t = R.slice(i, i + 80);
    const mean = t.reduce((s, v) => s + v, 0) / t.length;
    const tc = t.map((v) => v - mean);
    if (norm(tc) < 1) continue;
    let best = 0;
    for (let k = 0; k <= G.length - 80; k++) {
      const g = G.slice(k, k + 80);
      const gm = g.reduce((s, v) => s + v, 0) / g.length;
      let dot = 0;
      for (let j = 0; j < 80; j++) dot += tc[j] * (g[j] - gm);
      const gc = norm(g.map((v) => v - gm));
      const c = dot / (norm(tc) * gc + 1e-6);
      if (c > best) best = c;
    }
    if (best >= 0.9) return Math.round(st * 10) / 10;
  }
  return null;
}

async function runOnce(page: Page, delayMs: number): Promise<number[] | null> {
  await page.route("**/api/check", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, seq: 0, level: "ok", notes: [], reasons: [], highlight: null, provider: "t", fellBack: false }) }));
  await page.route("**/api/transcription/secret", async (r) => { await new Promise((x) => setTimeout(x, delayMs)); await r.fulfill({ contentType: "application/json", body: JSON.stringify({ value: "ek_test", expiresAt: 0 }) }); });
  await page.addInitScript(() => {
    const w = window as any; w.__got = []; w.__marks = {}; w.__sent = [];
    const gum = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
    if (gum) navigator.mediaDevices.getUserMedia = async (c) => { const s = await gum(c); w.__marks.mic ??= performance.now(); return s; };
    const st = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (this: any, ...a: any[]) { if (this.buffer?.duration > 5) w.__marks.play ??= performance.now(); return (st as any).apply(this, a); } as any;
    const real = window.fetch.bind(window); const PC = window.RTCPeerConnection;
    window.fetch = async (i: any, init?: any) => {
      if (!String(i).startsWith("https://api.openai.com/v1/realtime/calls")) return real(i, init);
      const pc = new PC(); w.__remote = pc;
      pc.ondatachannel = (e) => { w.__marks.open = performance.now(); e.channel.onmessage = (m) => w.__sent.push([performance.now(), JSON.parse(m.data).type]); };
      pc.ontrack = (e) => {
        const s = new MediaStream([e.track]); const a = new Audio(); a.muted = true; a.srcObject = s; void a.play().catch(() => {});
        const ctx = new AudioContext({ sampleRate: 24000 }); void ctx.resume(); w.__rate = ctx.sampleRate;
        const n = ctx.createScriptProcessor(2048, 1, 1); n.onaudioprocess = (ev) => w.__got.push(Array.from(ev.inputBuffer.getChannelData(0), (v) => Math.round(v * 32767)));
        ctx.createMediaStreamSource(s).connect(n); n.connect(ctx.destination); w.__keep = [a, ctx, n];
      };
      await pc.setRemoteDescription({ type: "offer", sdp: init.body }); await pc.setLocalDescription(await pc.createAnswer());
      await new Promise<void>((r) => { if (pc.iceGatheringState === "complete") r(); else { pc.onicegatheringstatechange = () => pc.iceGatheringState === "complete" && r(); setTimeout(r, 1500); } });
      return new Response(pc.localDescription!.sdp, { status: 200 });
    };
  });
  await page.goto(MY_CALLS); await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now()))); await page.goto(`${APP}listening`);
  await page.waitForTimeout(delayMs + 11_000);
  return page.evaluate(() => {
    const w = window as unknown as { __got: number[][] };
    return w.__got.flat();
  });
}

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream",`--use-file-for-fake-audio-capture=${WAV}%noloop`,"--autoplay-policy=no-user-gesture-required","--disable-features=WebRtcHideLocalIpsWithMdns"] } });

// The first speech of the recording must be the first speech to arrive, within
// 0.3 s of where it starts in the recording — not lost while the connection
// opens. The recording's first sustained speech is at 0.3 s; main's first
// whole second is at 7.5 s. The 6 s delay belongs to the failed-start test
// in 415-early-audio.spec.ts.
test("first speech arrives whole on a real call", async ({ page }) => {
  test.setTimeout(90_000);
  const got = await runOnce(page, 1500);
  const first = got === null ? null : firstWholeSecond(got);
  console.log(`first whole original second = ${first}`);
  expect(first, "the first speech of the recording arrived whole").not.toBeNull();
  expect(Math.abs(first! - FIRST_SPEECH_S), "first speech arrives within 0.3 s of its start").toBeLessThanOrEqual(0.3);
});
