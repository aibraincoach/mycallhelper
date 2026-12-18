import { expect, test } from "@playwright/test";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import {
  handleHelperEmailRequest,
  resetHelperEmailCapsForTests,
} from "../lib/server/helper-email/route-handler";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

const SECRET = "playwright-test-session-secret";

const validBody = {
  // Slice 17 (#82): the server accepts only the app's call id format and a recent startTime.
  callId: `call-${Date.now()}-abc123`,
  trigger: "stop" as const,
  demo: false,
  helper: { name: "Sarah", email: "delivered@resend.dev" },
  call: {
    startTime: new Date().toISOString(),
    verdict: "stop" as const,
    reasons: [{ quote: "gift cards", why: "Scam pattern." }],
  },
};

function authedRequest(body: object, origin = MCH_TEST_BASE) {
  const token = mintSessionToken(Date.now(), SECRET).token;
  return new Request(`${MCH_TEST_BASE}/mycallhelper/api/helper-email`, {
    method: "POST",
    headers: {
      host: MCH_TEST_HOST_HEADER,
      origin,
      "content-type": "application/json",
      [SESSION_HEADER]: token,
    },
    body: JSON.stringify(body),
  });
}

let resendCalls = 0;

test.beforeEach(() => {
  resetPaidRouteBucketsForTests();
  resetHelperEmailCapsForTests();
  resendCalls = 0;
  process.env.SESSION_SECRET = SECRET;
  process.env.HELPER_EMAIL_ENABLED = "on";
  process.env.RESEND_API_KEY = "test-key";
});

test("compose route: demo returns 403 without Resend fetch", async () => {
  const fetchImpl = () => {
    resendCalls += 1;
    return Promise.resolve(new Response(JSON.stringify({ id: "x" }), { status: 200 }));
  };
  const gate = guardPaidRoute(authedRequest({ ...validBody, demo: true }), "helper_email");
  expect(gate.ok).toBe(true);
  if (!gate.ok) return;
  const res = await handleHelperEmailRequest(
    authedRequest({ ...validBody, demo: true }),
    gate.clientKey,
    { fetchImpl: fetchImpl as typeof fetch },
  );
  expect(res.status).toBe(403);
  expect(resendCalls).toBe(0);
});

test("per-call cap: a same-helper stop retry is already sent; another helper is 429", async () => {
  // PM ruling on issue 204: a same-recipient retry of the same trigger on the same call
  // returns 200 alreadySent (nothing sent), for both summary and stop; a different
  // recipient on the same call is still refused. Mirrors the summary test below.
  const body = { ...validBody, callId: `call-${Date.now()}-stop204` };
  const fetchImpl = () =>
    Promise.resolve(new Response(JSON.stringify({ id: "x" }), { status: 200 }));
  const gate = guardPaidRoute(authedRequest(body), "helper_email");
  expect(gate.ok).toBe(true);
  if (!gate.ok) return;
  const first = await handleHelperEmailRequest(authedRequest(body), gate.clientKey, { fetchImpl });
  expect(first.status).toBe(200);
  const second = await handleHelperEmailRequest(authedRequest(body), gate.clientKey, { fetchImpl });
  expect(second.status).toBe(200);
  const answer = (await second.json()) as { ok: boolean; alreadySent?: boolean; sentAt?: string };
  expect(answer.ok).toBe(true);
  expect(answer.alreadySent).toBe(true);
  expect(Number.isFinite(Date.parse(answer.sentAt ?? ""))).toBe(true);
  const other = await handleHelperEmailRequest(
    authedRequest({ ...body, helper: { name: "Sarah", email: "someone-else@resend.dev" } }),
    gate.clientKey,
    { fetchImpl },
  );
  expect(other.status).toBe(429);
});

test("issue 204: two summary requests at once reach the provider once; a failed send can be retried", async () => {
  const summaryBody = { ...validBody, callId: `call-${Date.now()}-sum204`, trigger: "summary" as const };
  let providerCalls = 0;
  let fail = true;
  const fetchImpl = (() => {
    providerCalls += 1;
    if (fail) return Promise.resolve(new Response(JSON.stringify({ message: "down" }), { status: 500 }));
    return new Promise<Response>((resolve) => setTimeout(() => resolve(new Response(JSON.stringify({ id: "x" }), { status: 200 })), 50));
  }) as unknown as typeof fetch;
  const gate = guardPaidRoute(authedRequest(summaryBody), "helper_email");
  if (!gate.ok) throw new Error("gate");
  // A failed send gives its slot back, so "Try again" can still send.
  const failed = await handleHelperEmailRequest(authedRequest(summaryBody), gate.clientKey, { fetchImpl, log: () => {} });
  expect(failed.status).toBe(503);
  fail = false;
  providerCalls = 0;
  const [a, b] = await Promise.all([
    handleHelperEmailRequest(authedRequest(summaryBody), gate.clientKey, { fetchImpl, log: () => {} }),
    handleHelperEmailRequest(authedRequest(summaryBody), gate.clientKey, { fetchImpl, log: () => {} }),
  ]);
  expect([a.status, b.status].sort()).toEqual([200, 409]);
  expect(providerCalls).toBe(1);
  // Once sent, a retry to the same helper (a device that lost its record) is told it already
  // went, and when; nothing is sent. Another address for the same call is refused.
  const again = await handleHelperEmailRequest(authedRequest(summaryBody), gate.clientKey, { fetchImpl, log: () => {} });
  expect(again.status).toBe(200);
  const answer = (await again.json()) as { ok: boolean; alreadySent?: boolean; sentAt?: string };
  expect(answer.ok).toBe(true);
  expect(answer.alreadySent).toBe(true);
  expect(Number.isFinite(Date.parse(answer.sentAt ?? ""))).toBe(true);
  const other = await handleHelperEmailRequest(
    authedRequest({ ...summaryBody, helper: { name: "Sarah", email: "someone-else@resend.dev" } }),
    gate.clientKey,
    { fetchImpl, log: () => {} },
  );
  expect(other.status).toBe(429);
  expect(providerCalls).toBe(1);
});

test("issue 204: a request while the call's send is still running is \"in progress\", never \"already sent\"", async () => {
  const body = { ...validBody, callId: `call-${Date.now()}-run204`, trigger: "summary" as const };
  let providerCalls = 0;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const fetchImpl = (async () => {
    providerCalls += 1;
    await held;
    return new Response(JSON.stringify({ id: "x" }), { status: 200 });
  }) as unknown as typeof fetch;
  const gate = guardPaidRoute(authedRequest(body), "helper_email");
  if (!gate.ok) throw new Error("gate");
  const first = handleHelperEmailRequest(authedRequest(body), gate.clientKey, { fetchImpl, log: () => {} });
  // Let the first request reach the held provider call.
  await expect.poll(() => providerCalls).toBe(1);
  const second = await handleHelperEmailRequest(authedRequest(body), gate.clientKey, { fetchImpl, log: () => {} });
  expect(second.status).toBe(409);
  const secondBody = (await second.json()) as { ok: boolean; error?: string; alreadySent?: boolean };
  expect(secondBody).toEqual({ ok: false, error: "in_progress" });
  release();
  expect((await first).status).toBe(200);
  expect(providerCalls).toBe(1);
  // Only now that the provider accepted it does a retry hear "already sent".
  const third = await handleHelperEmailRequest(authedRequest(body), gate.clientKey, { fetchImpl, log: () => {} });
  expect(((await third.json()) as { alreadySent?: boolean }).alreadySent).toBe(true);
  expect(providerCalls).toBe(1);
});

test("issue 204: a failed send never answers \"already sent\"; the retry sends", async () => {
  const body = { ...validBody, callId: `call-${Date.now()}-fail204`, trigger: "summary" as const };
  let providerCalls = 0;
  let ok = false;
  const fetchImpl = (async () => {
    providerCalls += 1;
    return ok ? new Response(JSON.stringify({ id: "x" }), { status: 200 }) : new Response("{}", { status: 500 });
  }) as unknown as typeof fetch;
  const gate = guardPaidRoute(authedRequest(body), "helper_email");
  if (!gate.ok) throw new Error("gate");
  expect((await handleHelperEmailRequest(authedRequest(body), gate.clientKey, { fetchImpl, log: () => {} })).status).toBe(503);
  ok = true;
  const retry = await handleHelperEmailRequest(authedRequest(body), gate.clientKey, { fetchImpl, log: () => {} });
  expect(retry.status).toBe(200);
  expect(((await retry.json()) as { alreadySent?: boolean }).alreadySent).toBeUndefined();
  expect(providerCalls).toBe(2);
});

test("disabled flag returns 503 without Resend", async () => {
  process.env.HELPER_EMAIL_ENABLED = "off";
  const fetchImpl = () => {
    resendCalls += 1;
    return Promise.resolve(new Response("{}", { status: 200 }));
  };
  const gate = guardPaidRoute(authedRequest(validBody), "helper_email");
  if (!gate.ok) throw new Error("gate");
  const res = await handleHelperEmailRequest(authedRequest(validBody), gate.clientKey, {
    fetchImpl: fetchImpl as typeof fetch,
  });
  expect(res.status).toBe(503);
  expect(resendCalls).toBe(0);
});

test("cross-origin gate refuses helper_email", () => {
  const req = authedRequest(validBody, "https://evil.example");
  const gate = guardPaidRoute(req, "helper_email");
  expect(gate.ok).toBe(false);
});

test("trusted hub Origin passes helper_email gate when Host is Vercel proxy", () => {
  const token = mintSessionToken(Date.now(), SECRET).token;
  const req = new Request(`${MCH_TEST_BASE}/mycallhelper/api/helper-email`, {
    method: "POST",
    headers: {
      host: "mycallhelper.vercel.app",
      origin: "https://www.antiscamtools.tech",
      "content-type": "application/json",
      [SESSION_HEADER]: token,
    },
    body: JSON.stringify(validBody),
  });
  const gate = guardPaidRoute(req, "helper_email");
  expect(gate.ok).toBe(true);
});