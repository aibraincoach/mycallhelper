import { expect, test } from "@playwright/test";
import { clientIp } from "../lib/server/deploy-gate/origin";
import { guardMint, resetMintBucketsForTests } from "../lib/server/deploy-gate/mint-guard";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";

const secret = "327-fake-test-session-secret";
const savedVercel = process.env.VERCEL;
const savedMintLimit = process.env.MCH_MINT_LIMIT;
const savedSessionSecret = process.env.SESSION_SECRET;

test.beforeEach(() => {
  process.env.VERCEL = "1";
  delete process.env.MCH_MINT_LIMIT;
  process.env.SESSION_SECRET = secret;
  resetMintBucketsForTests();
  resetPaidRouteBucketsForTests();
});

test.afterEach(() => {
  if (savedVercel === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = savedVercel;
  if (savedMintLimit === undefined) delete process.env.MCH_MINT_LIMIT;
  else process.env.MCH_MINT_LIMIT = savedMintLimit;
  if (savedSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = savedSessionSecret;
});

function request(headers: Record<string, string> = {}) {
  return new Request("https://example.test/api/session", {
    headers: { host: "example.test", origin: "https://example.test", ...headers },
  });
}

test("327 uses Vercel's own single client address even if XFF starts with another address", () => {
  expect(clientIp(request({
    "x-vercel-forwarded-for": "203.0.113.10",
    "x-forwarded-for": "198.51.100.99, 203.0.113.10",
  }))).toBe("203.0.113.10");
  expect(clientIp(request({
    "x-vercel-forwarded-for": "2001:db8::10",
    "x-forwarded-for": "198.51.100.99",
  }))).toBe("2001:db8::10");
});

test("327 Vercel fallback is the valid XFF address, then unknown if both are unusable", () => {
  expect(clientIp(request({
    "x-forwarded-for": "203.0.113.11",
  }))).toBe("203.0.113.11");
  expect(clientIp(request({
    "x-vercel-forwarded-for": "not-an-address",
    "x-forwarded-for": "2001:db8::11",
  }))).toBe("2001:db8::11");
  expect(clientIp(request({
    "x-vercel-forwarded-for": "203.0.113.10, 198.51.100.99",
    "x-forwarded-for": "203.0.113.11",
  }))).toBe("203.0.113.11");
  expect(clientIp(request({
    "x-vercel-forwarded-for": "not-an-address",
    "x-forwarded-for": "198.51.100.99, 203.0.113.11",
    "x-real-ip": "198.51.100.99",
  }))).toBe("unknown");
  expect(clientIp(request({ "x-real-ip": "198.51.100.99" }))).toBe("unknown");
});

test("327 local non-Vercel requests still use a valid forwarded or real IP", () => {
  delete process.env.VERCEL;
  expect(clientIp(request({ "x-forwarded-for": "127.0.0.1" }))).toBe("127.0.0.1");
  expect(clientIp(request({ "x-real-ip": "::1" }))).toBe("::1");
  expect(clientIp(request())).toBe("unknown");
});

test("327 rotating XFF cannot change the session-mint bucket for one Vercel address", () => {
  const now = Date.now();
  for (let i = 1; i <= 60; i++) {
    expect(guardMint(request({
      "x-vercel-forwarded-for": "203.0.113.20",
      "x-forwarded-for": `198.51.100.${i}, 203.0.113.20`,
    }), now)).toBeNull();
  }
  const refused = guardMint(request({
    "x-vercel-forwarded-for": "203.0.113.20",
    "x-forwarded-for": "198.51.100.61, 203.0.113.20",
  }), now);
  expect(refused?.status).toBe(429);

  expect(guardMint(request({
    "x-vercel-forwarded-for": "203.0.113.21",
    "x-forwarded-for": "198.51.100.61, 203.0.113.21",
  }), now)).toBeNull();
});

test("327 a paid route counts new tokens with rotating XFF against the same Vercel address", () => {
  const now = Date.now();
  function paid(own: string, first: string) {
    return guardPaidRoute(request({
      "x-vercel-forwarded-for": own,
      "x-forwarded-for": `${first}, ${own}`,
      [SESSION_HEADER]: mintSessionToken(now, secret).token,
    }), "helper_email", { now: () => now });
  }

  for (let i = 1; i <= 6; i++) {
    expect(paid("203.0.113.30", `198.51.100.${i}`).ok).toBe(true);
  }
  const refused = paid("203.0.113.30", "198.51.100.7");
  expect(refused.ok).toBe(false);
  if (refused.ok) throw new Error("The IP limit was bypassed.");
  expect(refused.response.status).toBe(429);
  expect(paid("203.0.113.31", "198.51.100.7").ok).toBe(true);
});
