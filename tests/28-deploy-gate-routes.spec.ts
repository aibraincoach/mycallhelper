import { expect, test } from "@playwright/test";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";

const PORT = Number(process.env.MCH_TEST_PORT ?? 3100);
const HOST = "127.0.0.1";
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? `http://${HOST}:${PORT}`;
const HOST_HEADER = `${HOST}:${PORT}`;
const SECRET_URL = `${BASE}/mycallhelper/api/transcription/secret`;
const SUMMARY_URL = `${BASE}/mycallhelper/api/summary`;
const SESSION_URL = `${BASE}/mycallhelper/api/session`;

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

  test("trusted hub Origin passes gate when Host is dev server", async ({ request }) => {
    const tokenRes = await request.get(SESSION_URL, {
      headers: { referer: `${BASE}/mycallhelper/` },
    });
    expect(tokenRes.ok()).toBeTruthy();
    const { token } = (await tokenRes.json()) as { token: string };
    const res = await request.post(SECRET_URL, {
      headers: {
        origin: "https://www.antiscamtools.tech",
        host: HOST_HEADER,
        [SESSION_HEADER]: token,
      },
    });
    expect(res.status()).not.toBe(403);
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