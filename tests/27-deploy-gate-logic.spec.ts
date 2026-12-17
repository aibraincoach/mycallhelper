import { expect, test } from "@playwright/test";
import { sameOrigin } from "../lib/server/deploy-gate/origin";
import { checkSlidingWindow } from "../lib/server/deploy-gate/rate-limit";
import { mintSessionToken, verifySessionToken, TOKEN_TTL_MS } from "../lib/server/deploy-gate/session-token";

const TEST_SECRET = "unit-test-session-secret";

test.describe("deploy gate helpers", () => {
  test("session token mints, verifies, and expires", () => {
    const now = 1_700_000_000_000;
    const { token, expiresAt, id } = mintSessionToken(now, TEST_SECRET);
    expect(expiresAt).toBe(now + TOKEN_TTL_MS);
    expect(verifySessionToken(token, now + 1000, TEST_SECRET)).toEqual({ ok: true, id });
    expect(verifySessionToken(token, expiresAt, TEST_SECRET).ok).toBe(false);
    expect(verifySessionToken(`${token}x`, now, TEST_SECRET).ok).toBe(false);
  });

  test("sameOrigin allows hub Origin when Host is Vercel (rewrite proxy)", () => {
    const req = new Request("https://mycallhelper.vercel.app/mycallhelper/api/transcription/secret", {
      method: "POST",
      headers: {
        origin: "https://www.antiscamtools.tech",
        host: "mycallhelper.vercel.app",
      },
    });
    expect(sameOrigin(req)).toBe(true);
  });

  test("sameOrigin rejects untrusted cross-origin", () => {
    const req = new Request("https://mycallhelper.vercel.app/mycallhelper/api/transcription/secret", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        host: "mycallhelper.vercel.app",
      },
    });
    expect(sameOrigin(req)).toBe(false);
  });

  test("sameOrigin without Origin header still allows non-cross-site fetches", () => {
    const req = new Request("http://127.0.0.1:3100/mycallhelper/api/transcription/secret", {
      method: "POST",
      headers: { host: "127.0.0.1:3100", "sec-fetch-site": "same-origin" },
    });
    expect(sameOrigin(req)).toBe(true);
  });

  test("sliding window enforces limit", () => {
    const config = { limit: 3, windowMs: 60_000 };
    let state = { timestamps: [] as number[] };
    let now = 0;
    for (let i = 0; i < 3; i++) {
      const r = checkSlidingWindow(state, config, now);
      expect(r.allowed).toBe(true);
      state = r.state;
      now += 1_000;
    }
    const blocked = checkSlidingWindow(state, config, now);
    expect(blocked.allowed).toBe(false);
    const afterWindow = checkSlidingWindow(blocked.state, config, now + 61_000);
    expect(afterWindow.allowed).toBe(true);
  });
});