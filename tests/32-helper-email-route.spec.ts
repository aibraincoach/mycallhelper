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
  return new Request(`${MCH_TEST_BASE}/api/helper-email`, {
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

let previousSessionSecret: string | undefined;
test.beforeEach(() => {
  previousSessionSecret = process.env.SESSION_SECRET;
  resetPaidRouteBucketsForTests();
  resetHelperEmailCapsForTests();
  resendCalls = 0;
  process.env.SESSION_SECRET = SECRET;
  process.env.HELPER_EMAIL_ENABLED = "on";
  process.env.RESEND_API_KEY = "test-key";
});
test.afterEach(() => {
  if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = previousSessionSecret;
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
  const req = new Request(`${MCH_TEST_BASE}/api/helper-email`, {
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
// Independent module instances model separate route-worker lifetimes. Only
// the fake provider registry is shared between workers.
function freshRouteWorker(): typeof import("../lib/server/helper-email/route-handler") {
  const modulePath = require.resolve("../lib/server/helper-email/route-handler");
  const original = require.cache[modulePath];
  delete require.cache[modulePath];
  try {
    return require(modulePath);
  } finally {
    if (original) require.cache[modulePath] = original;
    else delete require.cache[modulePath];
  }
}

function fakeIdempotentProvider() {
  const accepted = new Map<string, { body: string; id: string; pending: boolean }>();
  const requests: { key: string | null; body: string }[] = [];
  let sends = 0;
  const fetchImpl: typeof fetch = async (_url, init) => {
    const key = new Headers(init?.headers).get("Idempotency-Key");
    const body = String(init?.body);
    requests.push({ key, body });
    const prior = key ? accepted.get(key) : undefined;
    if (prior) {
      if (prior.pending) return new Response(JSON.stringify({ name: "concurrent_idempotent_requests" }), { status: 409 });
      if (prior.body !== body) return new Response(JSON.stringify({ name: "invalid_idempotent_request" }), { status: 409 });
      return new Response(JSON.stringify({ id: prior.id }));
    }
    const record = { body, id: "mail-" + ++sends, pending: true };
    if (key) accepted.set(key, record);
    await new Promise(resolve => setTimeout(resolve, 50));
    record.pending = false;
    return new Response(JSON.stringify({ id: record.id }));
  };
  return { fetchImpl, requests, accepted, sends: () => sends };
}

test("600 two route workers cannot send the same STOP twice", async () => {
  const first = freshRouteWorker();
  const second = freshRouteWorker();
  const provider = fakeIdempotentProvider();
  const body = { ...validBody, callId: `call-${Date.now()}-s1` };
  const deps = { fetchImpl: provider.fetchImpl, log: () => {} };
  const results = await Promise.all([
    first.handleHelperEmailRequest(authedRequest(body), "worker-1", deps),
    second.handleHelperEmailRequest(authedRequest(body), "worker-2", deps),
  ]);
  expect(provider.sends()).toBe(1);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  const conflict = results.find(r => r.status === 409)!;
  expect(await conflict.json()).toEqual({ ok: false, error: "in_progress" });
  const replay = await freshRouteWorker().handleHelperEmailRequest(authedRequest(body), "worker-3", deps);
  expect(await replay.json()).toEqual({ ok: true, id: "mail-1" });
  expect(provider.sends()).toBe(1);
  expect(new Set(provider.requests.map(r => r.key)).size).toBe(1);
  const key = provider.requests[0].key!;
  expect(key).toMatch(/^mch-call-mail-v1\/[a-f0-9]{64}$/);
  expect(key.length).toBeLessThanOrEqual(256);
  expect(key).not.toContain(body.callId);
  expect(key).not.toContain(body.helper.email);
});

test("600 same normalized recipient with changed payload is never a successful receipt", async () => {
  const provider = fakeIdempotentProvider();
  const body = { ...validBody, callId: `call-${Date.now()}-changed` };
  const deps = { fetchImpl: provider.fetchImpl, log: () => {} };
  expect((await freshRouteWorker().handleHelperEmailRequest(authedRequest(body), "first", deps)).status).toBe(200);
  const worker = freshRouteWorker();
  for (const changed of [
    { ...body, helper: { ...body.helper, email: body.helper.email.toUpperCase() } },
    { ...body, call: { ...body.call, reasons: [{ quote: "changed words", why: "changed reason" }] } },
  ]) {
    const reply = await worker.handleHelperEmailRequest(authedRequest(changed), "other", deps);
    expect(reply.status).toBe(503);
    expect(await reply.json()).toEqual({ ok: false, error: "send_failed" });
  }
  expect(provider.sends()).toBe(1);
  expect(new Set(provider.requests.map(r => r.key)).size).toBe(1);
  const original = await worker.handleHelperEmailRequest(authedRequest(body), "other", deps);
  expect(await original.json()).toEqual({ ok: true, id: "mail-1" });
});

test("600 separate trigger and call slots remain separate; provider expiry is bounded", async () => {
  const provider = fakeIdempotentProvider();
  const body = { ...validBody, callId: `call-${Date.now()}-slots` };
  const deps = { fetchImpl: provider.fetchImpl, log: () => {} };
  for (const request of [
    body,
    { ...body, trigger: "summary" as const },
    { ...body, callId: `call-${Date.now()}-other` },
  ]) {
    expect((await freshRouteWorker().handleHelperEmailRequest(authedRequest(request), "worker", deps)).status).toBe(200);
  }
  expect(provider.sends()).toBe(3);
  expect(new Set(provider.requests.map(r => r.key)).size).toBe(3);
  // Model the provider's 24-hour expiry; there is no durable app receipt yet.
  provider.accepted.clear();
  expect((await freshRouteWorker().handleHelperEmailRequest(authedRequest(body), "worker", deps)).status).toBe(200);
  expect(provider.sends()).toBe(4);
  expect(provider.requests[3].key).toBe(provider.requests[0].key);
});

test("600 bounded STOP retry reuses the exact key and body", async () => {
  const body = { ...validBody, callId: `call-${Date.now()}-retry` };
  const observed: { key: string | null; body: string }[] = [];
  const fetchImpl: typeof fetch = async (_url, init) => {
    observed.push({ key: new Headers(init?.headers).get("Idempotency-Key"), body: String(init?.body) });
    return observed.length === 1
      ? new Response(JSON.stringify({ name: "rate_limit_exceeded" }), { status: 429, headers: { "retry-after": "0" } })
      : new Response(JSON.stringify({ id: "retried" }));
  };
  const response = await handleHelperEmailRequest(authedRequest(body), "worker", { fetchImpl, log: () => {} });
  expect(await response.json()).toEqual({ ok: true, id: "retried" });
  expect(observed).toHaveLength(2);
  expect(observed[0].key).toBeTruthy();
  expect(observed[1]).toEqual(observed[0]);
});

test("600 lost provider response can replay the same accepted mail", async () => {
  const provider = fakeIdempotentProvider();
  const body = { ...validBody, callId: `call-${Date.now()}-lost` };
  const fetchImpl: typeof fetch = async (url, init) => {
    await provider.fetchImpl(url, init);
    throw new Error("response lost");
  };
  const first = await freshRouteWorker().handleHelperEmailRequest(authedRequest(body), "worker", { fetchImpl, log: () => {} });
  expect(await first.json()).toEqual({ ok: false, error: "send_failed" });
  const again = await freshRouteWorker().handleHelperEmailRequest(authedRequest(body), "worker", { fetchImpl: provider.fetchImpl, log: () => {} });
  expect(await again.json()).toEqual({ ok: true, id: "mail-1" });
  expect(provider.sends()).toBe(1);
  expect(provider.requests[1]).toEqual(provider.requests[0]);
});

test("600 invitation keys keep their exact daily namespace", async () => {
  const { inviteIdempotencyKey } = await import("../lib/server/helper-email/invite-handler");
  const { createHmac } = await import("node:crypto");
  const address = "Sarah@example.test";
  const hash = createHmac("sha256", SECRET).update(address.toLowerCase()).digest("hex").slice(0, 32);
  expect(inviteIdempotencyKey(address, new Date("2026-12-31T23:59:59Z"))).toBe(`mch-invite-v1/2026-12-31/${hash}`);
  expect(inviteIdempotencyKey("  SARAH@example.test ", new Date("2026-12-31T00:00:00Z"))).toBe(`mch-invite-v1/2026-12-31/${hash}`);
  expect(inviteIdempotencyKey(address, new Date("2027-01-01T00:00:00Z"))).toBe(`mch-invite-v1/2027-01-01/${hash}`);
});

test("600 corrected address can send after an uncertain first response", async () => {
  const provider = fakeIdempotentProvider();
  const body = { ...validBody, callId: `call-${Date.now()}-corrected` };
  const worker = freshRouteWorker();
  const lostResponse: typeof fetch = async (url, init) => {
    await provider.fetchImpl(url, init);
    throw new Error("response lost");
  };
  const first = await worker.handleHelperEmailRequest(authedRequest(body), "worker", { fetchImpl: lostResponse, log: () => {} });
  expect(await first.json()).toEqual({ ok: false, error: "send_failed" });
  const corrected = { ...body, helper: { ...body.helper, email: "corrected@example.test" } };
  const second = await worker.handleHelperEmailRequest(authedRequest(corrected), "worker", { fetchImpl: provider.fetchImpl, log: () => {} });
  expect(await second.json()).toEqual({ ok: true, id: "mail-2" });
  expect(provider.sends()).toBe(2);
  expect(new Set(provider.requests.map(r => r.key)).size).toBe(2);
  expect(provider.requests[1].key).not.toContain(corrected.helper.email);
});
