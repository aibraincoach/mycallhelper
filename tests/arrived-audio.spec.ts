import fs from "node:fs"; import path from "node:path";
import { test } from "./fixtures"; import { APP, MY_CALLS } from "./helpers";
const WAV = path.join(__dirname, "..", "public", "demo", "sample-call.wav");
const KIND = process.env.KIND!, DELAY = Number(process.env.DELAY ?? 1500), TAG = process.env.TAG ?? "now";
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream",`--use-file-for-fake-audio-capture=${WAV}%noloop`,"--autoplay-policy=no-user-gesture-required","--disable-features=WebRtcHideLocalIpsWithMdns"] } });
test("start", async ({ page }) => {
  await page.route("**/api/check", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, seq: 0, level: "ok", notes: [], reasons: [], highlight: null, provider: "t", fellBack: false }) }));
  await page.route("**/api/transcription/secret", async (r) => { await new Promise((x) => setTimeout(x, DELAY)); await r.fulfill({ contentType: "application/json", body: JSON.stringify({ value: "ek_test", expiresAt: 0 }) }); });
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
  if (KIND === "mic") { await page.goto(MY_CALLS); await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now()))); await page.goto(`${APP}listening`); }
  else { await page.goto(`${APP}demo`); await page.waitForTimeout(1500); if (await page.getByTestId("demo-start-button").isVisible()) await page.getByTestId("demo-start-button").click(); }
  await page.waitForTimeout(DELAY + 11_000);
  const o = await page.evaluate(() => { const w = window as any; return { url: location.href, marks: w.__marks, rate: w.__rate, sent: w.__sent, got: w.__got.flat() }; });
  fs.writeFileSync(`/tmp/claude-1001/s/520378957278/scratchpad/start-${KIND}-${TAG}-${DELAY}.json`, JSON.stringify(o));
  console.log("DONE", o.url, JSON.stringify(o.marks), o.rate, o.got.length, o.sent.length);
});
