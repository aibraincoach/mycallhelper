import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { notesBelowOnePress, openScripted, routeChecks, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type CheckLog, type ReplyFor } from "./listening-script";
import { createHearingMonitor, QUIET_AFTER_MS } from "../lib/listening/hearing";
import { createSessionLimit, MAX_LISTEN_MS, QUIET_STOP_MS, QUIET_STOP_ON } from "../lib/listening/session-limit";

// Slice 37 Part B, B5. The rule's tests drive the clock by hand (no timers, no browser); the
// screen's tests drive the page's clock (page.clock) on the scripted source or, for the
// transport, a stubbed WebRTC connection fed by a fixture. No paid calls: OpenAI is blocked or
// stubbed in the page, and the secret route is answered by the test.
const MIN = 60_000;

test.describe("B1: 45 minutes", () => {
  test("the limit is 45 minutes", () => {
    expect(MAX_LISTEN_MS).toBe(45 * MIN);
  });

  test("a 44-minute call is untouched; at 45 minutes the session ends", () => {
    const limit = createSessionLimit(0);
    for (let t = 0; t < 45 * MIN; t += 30_000) expect(limit.step("hearing", t)).toBeNull();
    expect(limit.step("hearing", 44 * MIN + 59_000)).toBeNull();
    expect(limit.step("hearing", 45 * MIN)).toBe("max");
  });

  test("once ended it stays ended (no more audio or checks are made after it)", () => {
    const limit = createSessionLimit(0);
    expect(limit.step("hearing", 45 * MIN)).toBe("max");
    expect(limit.step("hearing", 45 * MIN + 1)).toBe("max");
  });

  test("'Start again' is a new session with a new 45 minutes", () => {
    const first = createSessionLimit(0);
    expect(first.step("hearing", 45 * MIN)).toBe("max");
    const again = createSessionLimit(45 * MIN + 5_000);
    expect(again.step("hearing", 89 * MIN)).toBeNull();
    expect(again.step("hearing", 90 * MIN + 5_000)).toBe("max");
  });
});

test.describe("B2: 10 quiet minutes (the PM may strike this)", () => {
  test("10 minutes of 'I can\u2019t hear the call yet' without a break ends the session", () => {
    expect(QUIET_STOP_MS).toBe(10 * MIN);
    expect(QUIET_STOP_ON, "PM decision 04:18Z: B2 kept (switchable)").toBe(true);
    const limit = createSessionLimit(0);
    expect(limit.step("quiet", 1 * MIN)).toBeNull();
    expect(limit.step("quiet", 10 * MIN + 59_000)).toBeNull();
    expect(limit.step("quiet", 11 * MIN)).toBe("quiet");
  });

  test("sound at minute 9 resets it", () => {
    const limit = createSessionLimit(0);
    expect(limit.step("quiet", 0)).toBeNull();
    expect(limit.step("hearing", 9 * MIN)).toBeNull();
    expect(limit.step("quiet", 9 * MIN + 1_000)).toBeNull();
    expect(limit.step("quiet", 19 * MIN)).toBeNull();
    expect(limit.step("quiet", 19 * MIN + 1_000)).toBe("quiet");
  });

  test("fed by the real hearing line: silence from the start ends it 10 minutes after the line turns quiet", () => {
    const hearing = createHearingMonitor(0);
    const limit = createSessionLimit(0);
    let ended: string | null = null;
    let at = -1;
    for (let t = 0; t <= 12 * MIN && !ended; t += 1_000) {
      ended = limit.step(hearing.step(0, t), t);
      if (ended) at = t;
    }
    expect(ended).toBe("quiet");
    expect(at).toBe(QUIET_AFTER_MS + QUIET_STOP_MS);
  });

  test("with B2 struck, only the 45 minutes apply", () => {
    const limit = createSessionLimit(0, { quietStop: false });
    expect(limit.step("quiet", 0)).toBeNull();
    expect(limit.step("quiet", 30 * MIN)).toBeNull();
    expect(limit.step("quiet", 45 * MIN)).toBe("max");
  });
});

test.describe("B4: what the server asks OpenAI for", () => {
  test("the secret opens sessions for 60 seconds only; no session length is sent (the API has none, see FINDINGS-B4)", async () => {
    let sent: { url: string; body: unknown } | null = null;
    const realFetch = globalThis.fetch;
    const realKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "test-key-not-real";
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      sent = { url, body: JSON.parse(String(init.body)) };
      return new Response(JSON.stringify({ value: "ek_test", expires_at: 1 }), { status: 200 });
    }) as typeof fetch;
    try {
      const { mintTranscriptionSecret } = await import("../lib/server/realtime-secret");
      const secret = await mintTranscriptionSecret();
      expect(secret.value).toBe("ek_test");
    } finally {
      globalThis.fetch = realFetch;
      if (realKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = realKey;
    }
    expect(sent!.url).toBe("https://api.openai.com/v1/realtime/client_secrets");
    // expires_after only bounds when the secret can open a session ("The session itself may
    // continue after that time once started"); there is no session-length field to send.
    // PM decision: 60 seconds instead of the default 600, so a leaked secret is worth a minute.
    expect(sent!.body).toEqual({
      expires_after: { anchor: "created_at", seconds: 60 },
      session: { type: "transcription", audio: { input: { transcription: { model: "gpt-live-transcribe" } } } },
    });
  });
});

// ---------------------------------------------------------------------------------------------
// The listening screen (B1-B3), on the scripted source with the page's clock.

const OUT = path.join(__dirname, "..", "proof", "session-stopped");
const MAX_TEXT = "I listen for 45 minutes at a time. Please press Start again to keep going.";
const QUIET_TEXT = "I couldn't hear a call for 10 minutes. When you're on a call, please press Start again.";

const calmReply: ReplyFor = () => ({ level: "ok", notes: SAMPLE_NOTES.slice(0, 1) });
const growingReply: ReplyFor = (text) => ({
  level: "ok",
  notes: SAMPLE_NOTES.slice(0, Math.max(1, SAMPLE_LINES.filter((l) => text.includes(l)).length)),
});

type ScriptWindow = { __myCallHelperScript?: { hearing(s: "hearing" | "quiet"): void; closed(): void } };
const scriptOpen = (page: Page) => page.evaluate(() => !!(window as unknown as ScriptWindow).__myCallHelperScript);
const hearing = (page: Page, state: "hearing" | "quiet") =>
  page.evaluate((s) => (window as unknown as ScriptWindow).__myCallHelperScript!.hearing(s), state);
const activeCallId = (page: Page) => page.evaluate(() => sessionStorage.getItem("mch.activeCall"));

/** A calm scripted call with the page's clock installed and one note heard. */
async function openCall(page: Page, reply: ReplyFor = calmReply): Promise<CheckLog> {
  await page.clock.install();
  const log = await routeChecks(page, reply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 10_000 });
  return log;
}

test.describe("B1-B3 on the listening screen", () => {
  test("B1: a 44-minute call is untouched; at 45 minutes listening stops, the card shows, nothing more is sent; Start again resumes the same call", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 740 });
    const log = await openCall(page, growingReply);
    const callId = await activeCallId(page);

    await page.clock.fastForward(44 * MIN);
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("session-stopped")).toHaveCount(0);
    expect(await scriptOpen(page), "the session is still open at 44 minutes").toBe(true);
    await expect(page.locator(".listen-title")).toHaveText("Listening");

    await page.clock.fastForward(1 * MIN);
    const card = page.getByTestId("session-stopped");
    await expect(card).toBeVisible({ timeout: 5_000 });
    await expect(card).toHaveAttribute("data-reason", "max");
    await expect(card.getByRole("heading", { level: 2 })).toHaveText("I've stopped listening for now");
    await expect(card.locator(".problem-text")).toHaveText(MAX_TEXT);
    await expect(card.getByRole("button")).toHaveText(["Start again"]);
    await expect(page.getByText("Something went wrong on our side")).toHaveCount(0);
    // The connection is closed (the scripted session's bridge is gone with it).
    expect(await scriptOpen(page)).toBe(false);
    // The notes, the timer and the call are kept; no summary.
    await expect(page.getByTestId("note")).toHaveCount(1);
    await expect(page.getByTestId("listening-pill")).toBeVisible();
    await expect(page.getByTestId("stop-listening")).toHaveText("Stop");
    await expect(page).toHaveURL(/\/listening/);
    expect(await activeCallId(page)).toBe(callId);
    // No further check request (and no audio: the source is stopped; see the transport test).
    const checks = log.length;
    await page.waitForTimeout(3000);
    await page.clock.fastForward(30_000);
    await page.waitForTimeout(500);
    expect(log.length, "no check request after the stop").toBe(checks);
    await page.screenshot({ path: path.join(OUT, "flow-max-stopped.png") });

    // Start again: the same call, the notes intact, a new session and a new 45 minutes.
    await card.getByRole("button", { name: "Start again" }).click();
    await expect(page.getByTestId("session-stopped")).toHaveCount(0, { timeout: 5_000 });
    expect(await scriptOpen(page)).toBe(true);
    await expect(page.locator(".listen-title")).toHaveText("Listening");
    await expect(page.getByTestId("note")).toHaveCount(1);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("note")).toHaveCount(2, { timeout: 10_000 });
    expect(await activeCallId(page)).toBe(callId);
    await page.clock.fastForward(44 * MIN);
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("session-stopped")).toHaveCount(0);
    await page.clock.fastForward(1 * MIN);
    await expect(page.getByTestId("session-stopped")).toBeVisible({ timeout: 5_000 });

    // The top bar's "Stop listening" still ends the call and goes to the summary.
    await page.route("**/api/summary", (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, title: "A call", about: ["A test call"], verdict: "ok", reasons: [], todo: [] }) }),
    );
    await page.getByTestId("stop-listening").click();
    await expect(page).toHaveURL(/\/call\?id=/, { timeout: 10_000 });
  });

  test("B2: 10 quiet minutes stop listening; sound at minute 9 resets it", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 740 });
    await openCall(page);
    await hearing(page, "quiet");
    await page.waitForTimeout(1500); // the limit sees the quiet line (it steps every second)
    await page.clock.fastForward(9 * MIN);
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("session-stopped")).toHaveCount(0);
    // Sound at minute 9: the quiet clock starts again.
    await hearing(page, "hearing");
    await hearing(page, "quiet");
    await page.waitForTimeout(1500);
    await page.clock.fastForward(9 * MIN);
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("session-stopped")).toHaveCount(0);
    expect(await scriptOpen(page)).toBe(true);
    await page.clock.fastForward(1 * MIN + 5_000);
    const card = page.getByTestId("session-stopped");
    await expect(card).toBeVisible({ timeout: 5_000 });
    await expect(card).toHaveAttribute("data-reason", "quiet");
    await expect(card.getByRole("heading", { level: 2 })).toHaveText("I've stopped listening for now");
    await expect(card.locator(".problem-text")).toHaveText(QUIET_TEXT);
    expect(await scriptOpen(page)).toBe(false);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.screenshot({ path: path.join(OUT, "flow-quiet-stopped.png") });
    // Start again: the new session starts at "Listening" with no quiet card and a new quiet clock.
    await card.getByRole("button", { name: "Start again" }).click();
    await expect(page.getByTestId("session-stopped")).toHaveCount(0, { timeout: 5_000 });
    await expect(page.locator(".listen-title")).toHaveText("Listening");
    await expect(page.getByTestId("status-quiet")).toHaveCount(0);
    await page.clock.fastForward(11 * MIN);
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("session-stopped"), "a new session with sound is not stopped").toHaveCount(0);
  });

  test("the session closing by itself (e.g. OpenAI's 60-minute cap) shows as stopped, never a hang", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 740 });
    await openCall(page);
    await page.evaluate(() => (window as unknown as ScriptWindow).__myCallHelperScript!.closed());
    const card = page.getByTestId("session-stopped");
    await expect(card).toBeVisible({ timeout: 5_000 });
    await expect(card).toHaveAttribute("data-reason", "closed");
    await expect(card.getByRole("heading", { level: 2 })).toHaveText("I've stopped listening for now");
    await expect(card.locator(".problem-text")).toHaveText(MAX_TEXT);
    await card.getByRole("button", { name: "Start again" }).click();
    await expect(page.getByTestId("session-stopped")).toHaveCount(0, { timeout: 5_000 });
    expect(await scriptOpen(page)).toBe(true);
  });

  for (const level of ["careful", "stop"] as const) {
    test(`at the limit during ${level === "stop" ? "STOP" : "Be careful"}: listening stops, the warning keeps its place, nothing covers it`, async ({ page }) => {
      await page.setViewportSize({ width: 1180, height: 740 });
      const reply: ReplyFor = (t) =>
        (level === "stop" ? /code/i : /cut off/i).test(t)
          ? { level, notes: SAMPLE_NOTES.slice(0, 2), reasons: [{ quote: "cut off today", why: "Real companies don't rush you." }] }
          : { level: "ok", notes: SAMPLE_NOTES.slice(0, 1) };
      await openCall(page, reply);
      await say(page, level === "stop" ? SAMPLE_LINES[4] : SAMPLE_LINES[1]);
      const warning = page.getByTestId(level === "stop" ? "status-stop" : "status-careful");
      await expect(warning).toBeVisible({ timeout: 10_000 });
      await page.clock.fastForward(45 * MIN);
      await expect.poll(() => scriptOpen(page), { timeout: 5_000 }).toBe(false);
      await page.waitForTimeout(1000);
      await expect(page.getByTestId("session-stopped")).toHaveCount(0);
      await expect(warning).toBeVisible();
      if (level === "stop") {
        await expect(page.getByTestId("i-hung-up")).toBeVisible();
        await expect(page.getByTestId("false-alarm")).toBeVisible();
      }
      // Reported to the PM: what the top bar shows then (nothing new is drawn there).
      const bar = {
        pill: (await page.getByTestId("listening-pill").innerText()).replace(/\s+/g, " ").trim(),
        stopListening: await page.getByTestId("stop-listening").count(),
      };
      console.log(`top bar at the limit during ${level}: ${JSON.stringify(bar)}`);
      mkdirSync(path.join(OUT, "measured"), { recursive: true });
      writeFileSync(path.join(OUT, "measured", `top-bar-at-limit-${level}.json`), `${JSON.stringify(bar, null, 2)}\n`);
      await page.screenshot({ path: path.join(OUT, `flow-limit-during-${level}.png`) });
      if (level === "stop") {
        // A false alarm brings calm back: the stopped card then shows with Start again.
        await page.getByTestId("false-alarm").click();
        await expect(page.getByTestId("session-stopped")).toBeVisible({ timeout: 5_000 });
      }
    });
  }
});

// ---------------------------------------------------------------------------------------------
// Action feedback: "Start again" is busy until the new session is really open. Sampled every 100 ms.

type Sample = {
  t: number;
  card: boolean;
  disabled: boolean | null;
  busy: string | null;
  words: string | null;
  w: number;
  h: number;
  x: number;
  y: number;
  listening: boolean;
  problemD: boolean;
};

async function sample(page: Page, t0: number): Promise<Sample> {
  const s = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-testid="session-stopped"]');
    const b = card?.querySelector<HTMLButtonElement>("button") ?? null;
    const r = b?.getBoundingClientRect();
    const hearingLine = document.querySelector<HTMLElement>('[data-testid="hearing-line"]');
    return {
      card: !!card,
      disabled: b ? b.disabled : null,
      busy: b ? b.getAttribute("aria-busy") : null,
      words: b ? (b.textContent ?? "").trim() : null,
      w: r?.width ?? 0,
      h: r?.height ?? 0,
      x: r?.x ?? 0,
      y: r?.y ?? 0,
      // "Listening" is back: the V4 calm tip card, or the old status card / reminder / hearing line.
      listening:
        !!document.querySelector('[data-testid="status-ok"], [data-testid="recording-reminder"], [data-testid="tip-card"]') ||
        (!!hearingLine && getComputedStyle(hearingLine).display !== "none"),
      problemD: !!document.querySelector('[data-testid="problem-d"], [data-testid="problem-c"]'),
    };
  });
  return { t: Date.now() - t0, ...s };
}

async function sampleUntil(page: Page, done: (s: Sample) => boolean, capMs = 8000): Promise<Sample[]> {
  const t0 = Date.now();
  const out: Sample[] = [];
  while (Date.now() - t0 < capMs) {
    const s = await sample(page, t0);
    out.push(s);
    if (done(s)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  return out;
}

/** Hold (or fail) the next scripted session's opening for `ms` of real time. */
async function holdNextOpen(page: Page, ms: number, fail: boolean): Promise<void> {
  await page.evaluate(
    ([holdMs, shouldFail]) => {
      const w = window as unknown as { __myCallHelperScriptStart?: () => Promise<void> };
      // The page's clock is installed and flows with real time.
      w.__myCallHelperScriptStart = () =>
        new Promise<void>((resolve, reject) => {
          const until = Date.now() + holdMs;
          const poll = () => {
            if (Date.now() >= until) {
              delete w.__myCallHelperScriptStart;
              if (shouldFail) reject(new Error("held session failed to open"));
              else resolve();
            } else setTimeout(poll, 50);
          };
          poll();
        });
    },
    [ms, fail] as const,
  );
}

test.describe("Start again: action feedback (100 ms samples)", () => {
  for (const outcome of ["opens", "fails"] as const) {
    test(`busy until the session ${outcome === "opens" ? "is open" : "fails"}; same words and size; no flash to listening`, async ({ page }) => {
      await page.setViewportSize({ width: 1180, height: 740 });
      await openCall(page);
      await page.clock.fastForward(45 * MIN);
      const card = page.getByTestId("session-stopped");
      await expect(card).toBeVisible({ timeout: 5_000 });
      const before = await sample(page, Date.now());
      expect(before.disabled).toBe(false);
      expect(before.busy).not.toBe("true");
      expect(before.h, "target at least 44px tall").toBeGreaterThanOrEqual(44);
      expect(before.w, "target at least 44px wide").toBeGreaterThanOrEqual(44);

      await holdNextOpen(page, 1500, outcome === "fails");
      await card.getByRole("button", { name: "Start again" }).click();
      const samples = await sampleUntil(page, (s) => !s.card);
      const held = samples.filter((s) => s.card);
      const after = samples.filter((s) => !s.card);
      mkdirSync(path.join(OUT, "measured"), { recursive: true });
      writeFileSync(path.join(OUT, "measured", `start-again-${outcome}-samples.json`), `${JSON.stringify({ before, samples }, null, 2)}\n`);
      console.log(`start again (${outcome}): ${samples.length} samples at 100 ms, ${held.length} busy, first after at ${after[0]?.t ?? "-"} ms`);

      expect(held.length, "at least a second of 100 ms samples while the session opens").toBeGreaterThanOrEqual(10);
      for (const s of held) {
        expect(s.disabled, `disabled at ${s.t} ms`).toBe(true);
        expect(s.busy, `aria-busy at ${s.t} ms`).toBe("true");
        expect(s.words, `same words at ${s.t} ms`).toBe("Start again");
        expect([s.w, s.h, s.x, s.y], `same size and place at ${s.t} ms`).toEqual([before.w, before.h, before.x, before.y]);
        expect(s.listening, `no flash to listening at ${s.t} ms`).toBe(false);
        expect(s.problemD, `no problem card while busy at ${s.t} ms`).toBe(false);
      }
      expect(after.length).toBe(1);
      if (outcome === "opens") {
        expect(after[0].listening, "listening once the session is open").toBe(true);
        expect(await scriptOpen(page)).toBe(true);
      } else {
        // The existing failure state: §4.8 d (or c offline) in the same slot, with Try again enabled.
        expect(after[0].problemD).toBe(true);
        expect(after[0].listening, "no flash to listening on failure").toBe(false);
        const tryAgain = page.getByRole("button", { name: "Try again" });
        await expect(tryAgain).toBeEnabled();
        await tryAgain.click();
        await expect(page.locator('[data-testid="problem-d"], [data-testid="problem-c"]')).toHaveCount(0, { timeout: 5_000 });
        expect(await scriptOpen(page)).toBe(true);
        await expect(page.getByTestId("note")).toHaveCount(1);
      }
    });
  }

  // Review of PR 226 (critical): the bar's stopped flag must follow the screen's state.
  test("the pill follows the session: Stopped -> Start again -> Listening; a failed Start again -> Problem -> Try again -> Listening", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 740 });
    const pill = page.getByTestId("listening-pill");
    await openCall(page);
    await expect(pill).not.toHaveAttribute("data-stopped", "true");
    await page.clock.fastForward(45 * MIN);
    await expect(page.getByTestId("session-stopped")).toBeVisible({ timeout: 5_000 });
    await expect(pill).toHaveAttribute("data-stopped", "true");
    await expect(pill).toHaveText("Not listening");
    // Start again opens: the black Listening pill is back, no stopped mark.
    await page.getByTestId("start-again").click();
    await expect(page.getByTestId("session-stopped")).toHaveCount(0, { timeout: 5_000 });
    await expect(pill).not.toHaveAttribute("data-stopped", "true");
    await expect(pill).toContainText("Listening");
    // 45 more minutes: stopped again; this time Start again fails.
    await page.clock.fastForward(45 * MIN);
    await expect(page.getByTestId("session-stopped")).toBeVisible({ timeout: 5_000 });
    await expect(pill).toHaveAttribute("data-stopped", "true");
    await holdNextOpen(page, 300, true);
    await page.getByTestId("start-again").click();
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 5_000 });
    await expect(pill).not.toHaveAttribute("data-stopped", "true");
    // Issue 435: a failed Start again is still not hearing the call.
    await expect(pill).toHaveAttribute("data-problem", "d");
    await expect(pill).toHaveText("Not listening");
    // Try again succeeds: back to Listening, never stuck on Problem or Stopped.
    await page.getByTestId("problem-d").getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 5_000 });
    await expect(pill).not.toHaveAttribute("data-stopped", "true");
    await expect(pill).not.toHaveAttribute("data-problem");
    await expect(pill).toContainText("Listening");
  });
});

// ---------------------------------------------------------------------------------------------
// B5 matrix: the stopped card on the four surfaces at 100% and 200%.

const SURFACES = [
  { name: "PadL", width: 1180, height: 740 },
  { name: "PadP", width: 820, height: 1100 },
  { name: "Lap", width: 1366, height: 630 },
  { name: "Phone", width: 360, height: 700 },
  { name: "Phone-h780", width: 360, height: 780 },
] as const;

function luminance(rgb: string): number {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ["0", "0", "0"]).slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test.describe("stopped card matrix", () => {
  for (const s of SURFACES)
    for (const xl of [false, true])
      for (const tone of xl ? (["normal", "high"] as const) : (["normal"] as const)) {
        const id = `${s.name}Stopped${xl ? "XL" : ""}-${tone}`;
        test(id, async ({ page }) => {
          await page.setViewportSize({ width: s.width, height: s.height });
          await seedSettings(page, { textStep: xl ? 4 : 0, contrast: tone });
          await openCall(page, () => ({ level: "ok", notes: SAMPLE_NOTES.slice(0, 4) }));
          await page.clock.fastForward(45 * MIN);
          await expect(page.getByTestId("session-stopped")).toBeVisible({ timeout: 5_000 });
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          const m = await page.evaluate(() => {
            const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
            const advice = root.querySelector<HTMLElement>("[data-advice]")!;
            const card = root.querySelector<HTMLElement>('[data-testid="session-stopped"]')!;
            const button = card.querySelector<HTMLElement>("button")!;
            const inScreen = (el: HTMLElement) => {
              const r = el.getBoundingClientRect();
              return r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.left >= 0 && r.right <= window.innerWidth + 0.5;
            };
            const bg = (el: HTMLElement | null): string => {
              for (let e = el; e; e = e.parentElement) {
                const c = getComputedStyle(e).backgroundColor;
                if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c;
              }
              return "rgb(255, 255, 255)";
            };
            const text = card.querySelector<HTMLElement>(".problem-text")!;
            const title = card.querySelector<HTMLElement>(".problem-title")!;
            const br = button.getBoundingClientRect();
            const hearingLine = root.querySelector<HTMLElement>(".hearing-line");
            const body = root.querySelector<HTMLElement>("[data-listening-body]")!;
            return {
              pageScroll: document.documentElement.scrollHeight - window.innerHeight,
              screen: { ch: root.clientHeight, sh: root.scrollHeight, cw: root.clientWidth, sw: root.scrollWidth },
              advice: { ch: advice.clientHeight, sh: advice.scrollHeight },
              body: { ch: body.clientHeight, sh: body.scrollHeight, oy: getComputedStyle(body).overflowY },
              titleIn: inScreen(title),
              buttonIn: inScreen(button),
              button: { w: br.width, h: br.height },
              onTop: button.contains(document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2)),
              textShown: getComputedStyle(text).display !== "none",
              hearing: !!hearingLine && getComputedStyle(hearingLine).display !== "none",
              colors: {
                title: [getComputedStyle(title).color, bg(title)],
                text: [getComputedStyle(text).color, bg(text)],
                button: [getComputedStyle(button).color, getComputedStyle(button).backgroundColor],
                edge: [getComputedStyle(card).borderTopColor, bg(card.parentElement)],
              },
              drops: root.dataset.drops ?? "",
              fits: root.dataset.fits ?? "",
            };
          });
          mkdirSync(OUT, { recursive: true });
          await page.screenshot({ path: path.join(OUT, `${id}.png`) });
          const ratios = Object.fromEntries(Object.entries(m.colors).map(([k, [a, b]]) => [k, Math.round(contrast(a, b) * 100) / 100]));
          console.log(`${id} | drops: ${m.drops || "none"} | fits ${m.fits} | text shown ${m.textShown} | button ${m.button.w}x${m.button.h} | contrast ${JSON.stringify(ratios)}`);

          expect(m.pageScroll, "the page does not scroll").toBeLessThanOrEqual(1);
          expect(m.screen.sw).toBeLessThanOrEqual(m.screen.cw + 1);
          expect(m.button.h).toBeGreaterThanOrEqual(44);
          expect(m.button.w).toBeGreaterThanOrEqual(44);
          if (!xl) {
            expect(m.screen.sh, "nothing cut off").toBeLessThanOrEqual(m.screen.ch + 1);
            expect(m.advice.sh, "the advice does not scroll").toBeLessThanOrEqual(m.advice.ch + 1);
            expect(m.titleIn, "the title is inside the screen").toBe(true);
            expect(m.buttonIn, '"Start again" is inside the screen').toBe(true);
            expect(m.onTop, "nothing covers Start again").toBe(true);
            if (m.fits !== "true") expect(await notesBelowOnePress(page)).toBe("");
          } else {
            // V4: at 200% the call body scrolls under the fixed header and bar, so data-fits is
            // false and the card grows; the title and Start again are reachable by scroll and
            // Start again is never behind the bottom bar.
            expect(m.body.oy, "the call body scrolls at 200%").toMatch(/auto|scroll/);
            await page.evaluate(() => {
              const body = document.querySelector<HTMLElement>("[data-listening-body]")!;
              body.scrollTop = 0;
            });
            const titleIn = await page.evaluate(() => {
              const r = document.querySelector<HTMLElement>('[data-testid="session-stopped"] .problem-title')!.getBoundingClientRect();
              return r.top >= 0 && r.bottom <= window.innerHeight + 0.5;
            });
            expect(titleIn, "the title is reachable (scrolled to top)").toBe(true);
            const btn = page.getByTestId("session-stopped").getByRole("button", { name: "Start again" });
            await btn.scrollIntoViewIfNeeded();
            // Issues #444 and #465: once the card ends, "More below" is gone, but
            // "Notes below" must show if the newest note is still beyond the visible edge.
            await expect(page.locator('[data-testid="more-below"][data-kind="card"][data-shown="true"]')).toHaveCount(0);
            const notesPill = page.locator('[data-testid="more-below"][data-kind="notes"][data-shown="true"]');
            const noteBelow = () => page.getByTestId("note").last().evaluate((note) => {
              const body = document.querySelector("[data-listening-body]")!.getBoundingClientRect();
              const strip = document.querySelector('[data-testid="live-strip"]');
              const edge = strip?.getClientRects().length ? strip.getBoundingClientRect().top : body.bottom;
              return note.getBoundingClientRect().bottom > Math.min(edge, innerHeight) + 1;
            });
            await expect.poll(async () => (await notesPill.count()) === Number(await noteBelow())).toBe(true);
            if (await notesPill.count()) await expect(notesPill.locator("button")).toHaveText("Notes below ↓");
            const b = await page.evaluate(() => {
              const el = document.querySelector<HTMLElement>('[data-testid="session-stopped"] button')!;
              const r = el.getBoundingClientRect();
              const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]');
              const barTop = bar ? bar.getBoundingClientRect().top : window.innerHeight;
              return {
                inScreen: r.top >= 0 && r.bottom <= window.innerHeight + 0.5,
                aboveBar: r.bottom <= barTop + 0.5,
                onTop: el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)),
              };
            });
            expect(b.inScreen, '"Start again" is reachable by scroll').toBe(true);
            expect(b.aboveBar, '"Start again" is never hidden behind the bottom bar').toBe(true);
            expect(b.onTop, "nothing covers Start again").toBe(true);
          }
          expect(m.hearing, '"I can hear the call." is hidden').toBe(false);
          expect(ratios.title).toBeGreaterThanOrEqual(7);
          if (m.textShown) expect(ratios.text).toBeGreaterThanOrEqual(7);
          expect(ratios.button).toBeGreaterThanOrEqual(7);
          expect(ratios.edge, "the card's edge, 3:1").toBeGreaterThanOrEqual(3);
        });
      }
});
