import { expect, test } from "@playwright/test";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";

const PORT = Number(process.env.MCH_TEST_PORT ?? 3100);
const HOST = "127.0.0.1";
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? `http://${HOST}:${PORT}`;
const HOST_HEADER = `${HOST}:${PORT}`;
const SECRET_URL = `${BASE}/mycallhelper/api/transcription/secret`;
const CHECK_URL = `${BASE}/mycallhelper/api/check`;
const SUMMARY_URL = `${BASE}/mycallhelper/api/summary`;
const SESSION_URL = `${BASE}/mycallhelper/api/session`;

const HUB_ORIGIN = "https://www.antiscamtools.tech";

async function mintToken(request: import("@playwright/test").APIRequestContext) {
  const tokenRes = await request.get(SESSION_URL, {
    headers: { referer: `${BASE}/mycallhelper/` },
  });
  expect(tokenRes.ok()).toBeTruthy();
  return (await tokenRes.json()) as { token: string };
}

test.describe("deploy gate on transcription secret", () => {
  test.beforeEach(() => {
    resetPaidRouteBucketsForTests();
  });

  test("cross-origin POST is 403 without calling provider", async ({ request }) => {
    const res = await request.post(SECRET_URL, {
      headers: { origin: "https://evil.example", host: HOST_HEADER },
    });
    expect(res.status()).toBe(403);
  });

  // Issue 173: these "not forbidden" checks send a body the route rejects before any
  // provider is called, so they prove the hub Origin gets past the origin check
  // without minting a real OpenAI secret or running a real model call.
  test("trusted hub Origin passes gate when Host is dev server", async ({ request }) => {
    const { token } = await mintToken(request);
    const res = await request.post(SECRET_URL, {
      headers: {
        origin: HUB_ORIGIN,
        host: HOST_HEADER,
        [SESSION_HEADER]: token,
      },
      // Over the route's 1 KB body cap: the gate answers 413 after the origin check passes.
      data: "x".repeat(2048),
    });
    expect(res.status()).not.toBe(403);
    expect(res.status()).toBe(413);
  });

  test("same-origin POST without token is 401", async ({ request }) => {
    const res = await request.post(SECRET_URL, {
      headers: { origin: BASE, host: HOST_HEADER },
    });
    expect(res.status()).toBe(401);
  });

  test("valid token but over limit is 429", () => {
    const secret = "playwright-test-session-secret";
    process.env.SESSION_SECRET = secret;
    const now = () => 1_700_000_000_000;
    const token = mintSessionToken(now(), secret).token;
    const makeReq = () =>
      new Request(`${BASE}/mycallhelper/api/transcription/secret`, {
        method: "POST",
        headers: {
          host: HOST_HEADER,
          origin: BASE,
          [SESSION_HEADER]: token,
        },
      });
    for (let i = 0; i < 6; i++) {
      const gate = guardPaidRoute(makeReq(), "transcription_secret", { now });
      expect(gate.ok).toBe(true);
    }
    const blocked = guardPaidRoute(makeReq(), "transcription_secret", { now });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.response.status).toBe(429);
  });

  test("trusted hub Origin on check route is not forbidden", async ({ request }) => {
    const { token } = await mintToken(request);
    const res = await request.post(CHECK_URL, {
      headers: {
        origin: HUB_ORIGIN,
        host: HOST_HEADER,
        [SESSION_HEADER]: token,
      },
      // A negative seq fails validation after the gate (origin, token, limits) passes.
      data: { text: "hello", lastLevel: "ok", seq: -1 },
    });
    expect(res.status()).not.toBe(403);
    expect(res.status()).toBe(400);
  });

  test("trusted hub Origin on summary route is not forbidden", async ({ request }) => {
    const { token } = await mintToken(request);
    const res = await request.post(SUMMARY_URL, {
      headers: {
        origin: HUB_ORIGIN,
        host: HOST_HEADER,
        [SESSION_HEADER]: token,
      },
      // Blank text fails validation after the gate (origin, token, limits) passes.
      data: { text: "   " },
    });
    expect(res.status()).not.toBe(403);
    expect(res.status()).toBe(400);
  });

  test("evil origin on check route is 403", async ({ request }) => {
    const { token } = await mintToken(request);
    const res = await request.post(CHECK_URL, {
      headers: {
        origin: "https://evil.example",
        host: HOST_HEADER,
        [SESSION_HEADER]: token,
      },
      data: { text: "hello", lastLevel: "ok", seq: 1 },
    });
    expect(res.status()).toBe(403);
  });

  test("summary POST without token is 401", async ({ request }) => {
    const res = await request.post(SUMMARY_URL, {
      headers: {
        origin: BASE,
        host: HOST_HEADER,
        "content-type": "application/json",
      },
      data: { text: "hello" },
    });
    expect(res.status()).toBe(401);
  });

  test("browser session mint + secret rejects bad cross-origin (integration)", async ({ page, request }) => {
    await page.goto("/mycallhelper/");
    const sessionRes = await request.get(SESSION_URL, {
      headers: { referer: `${BASE}/mycallhelper/` },
    });
    expect(sessionRes.ok()).toBeTruthy();
    const cross = await request.post(SECRET_URL, {
      headers: { origin: "https://evil.example" },
    });
    expect(cross.status()).toBe(403);
  });
});