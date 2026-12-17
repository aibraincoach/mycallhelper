import { expect, test } from "@playwright/test";
import { createHearingMonitor, QUIET_AFTER_MS } from "../lib/listening/hearing";
import { createSessionLimit, MAX_LISTEN_MS, QUIET_STOP_MS } from "../lib/listening/session-limit";

// Slice 37 Part B, B5 (DRAFT; the parts that don't need the listening screen). The clock is
// the test's: no timers, no browser.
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
  test("10 minutes of 'I can't hear the call' without a break ends the session", () => {
    expect(QUIET_STOP_MS).toBe(10 * MIN);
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
