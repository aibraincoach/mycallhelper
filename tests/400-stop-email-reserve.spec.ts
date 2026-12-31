import { expect, test } from "./fixtures";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { resetAlarmsForTests } from "../lib/server/scam-check/alarm";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

const secret = "400-fake-test-session-secret";

let previousSessionSecret: string | undefined;
test.beforeEach(() => {
  previousSessionSecret = process.env.SESSION_SECRET;
  resetPaidRouteBucketsForTests();
  resetHelperEmailCapsForTests();
  resetAlarmsForTests();
  process.env.SESSION_SECRET = secret;
  process.env.HELPER_EMAIL_ENABLED = "on";
});
test.afterEach(() => {
  if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = previousSessionSecret;
});

function fakeMail(providerStatus = 200) {
  const now = Date.now();
  let requests = 0;
  let providerCalls = 0;
  const fetchImpl: typeof fetch = async () => {
    providerCalls++;
    return new Response(JSON.stringify(providerStatus === 200 ? { id: "fake-mail" } : { message: "Daily quota exceeded" }), { status: providerStatus });
  };

  async function attempt(trigger: "summary" | "stop") {
    const n = ++requests;
    // Each is a separate valid call and recipient, so the per-recipient,
    // per-token and per-IP caps don't mask the shared instance ceiling.
    const request = new Request(`${MCH_TEST_BASE}/api/helper-email`, {
      method: "POST",
      headers: {
        host: MCH_TEST_HOST_HEADER,
        origin: MCH_TEST_BASE,
        "content-type": "application/json",
        "x-forwarded-for": `198.51.100.${n}`,
        [SESSION_HEADER]: mintSessionToken(Date.now(), secret).token,
      },
      body: JSON.stringify({
        callId: `call-${now}-${n.toString(36)}`,
        trigger,
        demo: false,
        helper: { name: "Sarah", email: `helper${n}@example.test` },
        call: { startTime: new Date(now).toISOString(), verdict: "stop", reasons: [{ quote: "gift cards", why: "A warning sign." }] },
      }),
    });
    const gate = guardPaidRoute(request, "helper_email");
    return gate.ok
      ? handleHelperEmailRequest(request, gate.clientKey, { fetchImpl, apiKey: "fake-test-key", log: () => {} })
      : gate.response;
  }

  return { attempt, providerCalls: () => providerCalls };
}

test("400 summary mail stops at 40, leaving all 20 remaining sends to STOP", async () => {
  const mail = fakeMail();
  for (let i = 0; i < 40; i++) {
    expect((await mail.attempt("summary")).status).toBe(200);
  }
  expect(mail.providerCalls()).toBe(40);
  const refused = await mail.attempt("summary");
  expect(refused.status).toBe(503);
  expect(await refused.json()).toEqual({ ok: false, error: "busy" });
  expect(mail.providerCalls()).toBe(40);

  for (let i = 0; i < 20; i++) {
    expect((await mail.attempt("stop")).status).toBe(200);
  }
  expect(mail.providerCalls()).toBe(60);
  expect((await mail.attempt("stop")).status).toBe(503);
  expect(mail.providerCalls()).toBe(60);
});

test("400 the STOP reserve starts at 40 total attempts, even with mixed triggers", async () => {
  const mail = fakeMail();
  for (let i = 0; i < 10; i++) {
    expect((await mail.attempt("stop")).status).toBe(200);
  }
  for (let i = 0; i < 30; i++) {
    expect((await mail.attempt("summary")).status).toBe(200);
  }
  expect((await mail.attempt("summary")).status).toBe(503);
  expect(mail.providerCalls()).toBe(40);
  expect((await mail.attempt("stop")).status).toBe(200);
  expect(mail.providerCalls()).toBe(41);
});

test("400 STOP alone can use all 60 provider calls in the hour", async () => {
  const mail = fakeMail();
  for (let i = 0; i < 60; i++) {
    expect((await mail.attempt("stop")).status).toBe(200);
  }
  expect((await mail.attempt("stop")).status).toBe(503);
  expect(mail.providerCalls()).toBe(60);
});

test("400 a provider daily quota refusal returns the existing failed-send result", async () => {
  const mail = fakeMail(429);
  const result = await mail.attempt("stop");
  expect(mail.providerCalls()).toBe(1);
  expect(result.status).toBe(503);
  expect(await result.json()).toEqual({ ok: false, error: "send_failed" });
});

test.describe("400 STOP email quota failure on the screen", () => {
  test.use({ allowedConsoleErrors: [/503|Failed to load resource/] });
  test("the existing email failure line and Call Sarah stay available", async ({ page }) => {
    await routeChecks(page, sampleReply);
    let posts = 0;
    await page.route("**/api/helper-email", async (route) => {
      posts++;
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "send_failed" }) });
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[4]);
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect(page.getByTestId("stop-email-status")).toHaveText("I couldn't email Sarah. Call them.");
    await expect(page.getByTestId("stop-call")).toBeVisible();
    await expect(page.getByTestId("stop-call")).toHaveAttribute("href", /^tel:/);
    expect(posts).toBe(1);
  });
});
