import { expect, test } from "@playwright/test";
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