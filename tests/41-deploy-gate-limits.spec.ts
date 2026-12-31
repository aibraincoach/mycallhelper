import { expect, test } from "@playwright/test";
import { GET as mintRoute } from "../app/api/session/route";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { CHECK_MAX_BODY_BYTES, handleCheckRequest } from "../lib/server/scam-check/check-route";
import { handleSummaryRequest, SUMMARY_MAX_BODY_BYTES } from "../lib/server/scam-check/summary-route";

// Slice 17 (#82): deploy gate limits. Node-level, no browser. No paid call
// and no real email: provider and send functions are stubbed in every case.

const SECRET = "playwright-test-session-secret";
const BASE = "http://127.0.0.1:3110";
const HOST = "127.0.0.1:3110";

let ipSeq = 0;
/** A fresh documentation-range IP per test, so in-memory buckets never collide across tests. */
const freshIp = () => `203.0.113.${(ipSeq = (ipSeq % 250) + 1)}`;

let previousSessionSecret: string | undefined;
test.beforeEach(() => {
  previousSessionSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = SECRET;
  process.env.HELPER_EMAIL_ENABLED = "on";
  process.env.RESEND_API_KEY = "test-key";
  delete process.env.MCH_MINT_LIMIT; // test the production limit
  resetPaidRouteBucketsForTests();
  resetHelperEmailCapsForTests();
});
test.afterEach(() => {
  if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = previousSessionSecret;
});

function mintRequest(ip: string, headers: Record<string, string> = {}) {
  return new Request(`${BASE}/api/session`, { headers: { host: HOST, "x-forwarded-for": ip, ...headers } });
}

/** A body sent as a stream: no Content-Length header. `pulled.bytes` counts what the server read. */
function streamed(text: string, pulled = { bytes: 0 }): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i >= bytes.length) return controller.close();
      const chunk = bytes.slice(i, i + 1024);
      i += chunk.length;
      pulled.bytes += chunk.length;
      controller.enqueue(chunk);
    },
  });
}

function paidRequest(path: string, body: string | ReadableStream<Uint8Array>, ip = freshIp(), tokenAt = Date.now()) {
  return new Request(`${BASE}/api/${path}`, {
    method: "POST",
    headers: {
      host: HOST,
      origin: BASE,
      "content-type": "application/json",
      "x-forwarded-for": ip,
      [SESSION_HEADER]: mintSessionToken(tokenAt, SECRET).token,
    },
    body,
    // Node requires this for a stream body.
    ...(typeof body === "string" ? {} : { duplex: "half" }),
  } as RequestInit);
}

const callId = () => `call-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
function emailBody(over: Record<string, unknown> = {}) {
  return {
    callId: callId(),
    trigger: "stop",
    demo: false,
    helper: { name: "Sarah", email: "delivered@resend.dev" },
    call: { startTime: new Date().toISOString(), verdict: "stop", reasons: [{ quote: "gift cards", why: "Scam pattern." }] },
    ...over,
  };
}

let sends = 0;
const okSend = (() => {
  sends += 1;
  return Promise.resolve(new Response(JSON.stringify({ id: "stub" }), { status: 200 }));
}) as typeof fetch;
const slowOkSend = (() => {
  sends += 1;
  return new Promise<Response>((r) => setTimeout(() => r(new Response(JSON.stringify({ id: "stub" }), { status: 200 })), 50));
}) as typeof fetch;
const failSend = (() => {
  sends += 1;
  return Promise.resolve(new Response("{}", { status: 500 }));
}) as typeof fetch;
const quiet = { log: () => {} };

test.describe("hole 1: minting", () => {
  test("a client with no browser fetch metadata cannot mint", async () => {
    const ip = freshIp();
    let ok = 0;
    for (let i = 0; i < 50; i += 1) if ((await mintRoute(mintRequest(ip))).status === 200) ok += 1;
    expect(ok, "mints that succeeded out of 50").toBe(0);
  });

  test("a browser-like client is limited to 60 mints per 10 minutes per IP", async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 65; i += 1) statuses.push((await mintRoute(mintRequest(ip, { "sec-fetch-site": "same-origin" }))).status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(60);
    expect(statuses.slice(60)).toEqual([429, 429, 429, 429, 429]);
  });

  test("the limit is per IP: another address still mints", async () => {
    const a = freshIp();
    for (let i = 0; i < 61; i += 1) await mintRoute(mintRequest(a, { "sec-fetch-site": "same-origin" }));
    expect((await mintRoute(mintRequest(freshIp(), { "sec-fetch-site": "same-origin" }))).status).toBe(200);
  });

  test("real browsers still mint: same-origin fetch metadata, a trusted Origin, or a same-site Referer", async () => {
    expect((await mintRoute(mintRequest(freshIp(), { "sec-fetch-site": "same-origin" }))).status).toBe(200);
    expect((await mintRoute(mintRequest(freshIp(), { origin: "https://www.antiscamtools.tech" }))).status).toBe(200);
    expect((await mintRoute(mintRequest(freshIp(), { referer: `${BASE}/` }))).status).toBe(200);
    expect((await mintRoute(mintRequest(freshIp(), { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect((await mintRoute(mintRequest(freshIp(), { origin: "https://evil.example" }))).status).toBe(403);
    expect((await mintRoute(mintRequest(freshIp(), { referer: "https://evil.example/" }))).status).toBe(403);
  });
});

test.describe("hole 2: body cap counts bytes, not the header", () => {
  const big = (n: number) => JSON.stringify({ text: "a".repeat(n), lastLevel: "ok", seq: 0 });

  test("helper email: an over-cap streamed body is refused before any send", async () => {
    sends = 0;
    const body = JSON.stringify(emailBody({ call: { startTime: new Date().toISOString(), verdict: "stop", reasons: [{ quote: "x".repeat(20_000), why: "w" }] } }));
    const res = await handleHelperEmailRequest(paidRequest("helper-email", streamed(body)), "k", { fetchImpl: okSend, ...quiet });
    expect(res.status).toBe(413);
    expect(sends).toBe(0);
  });

  test("check: an over-cap streamed body is refused, reading stops at the cap, and the model is never called", async () => {
    let calls = 0;
    const pulled = { bytes: 0 };
    const res = await handleCheckRequest(paidRequest("check", streamed(big(400_000), pulled)), {
      check: async () => {
        calls += 1;
        throw new Error("must not be called");
      },
      ...quiet,
    });
    expect(res.status).toBe(413);
    expect(calls).toBe(0);
    expect(pulled.bytes, "bytes the server read from a 200 KB body").toBeLessThanOrEqual(CHECK_MAX_BODY_BYTES + 1024);
  });

  test("summary: an over-cap streamed body is refused, reading stops at the cap, and the model is never called", async () => {
    let calls = 0;
    const pulled = { bytes: 0 };
    const res = await handleSummaryRequest(paidRequest("summary", streamed(big(400_000), pulled)), {
      summarize: async () => {
        calls += 1;
        throw new Error("must not be called");
      },
      ...quiet,
    });
    expect(res.status).toBe(413);
    expect(calls).toBe(0);
    expect(pulled.bytes, "bytes the server read from a 400 KB body").toBeLessThanOrEqual(SUMMARY_MAX_BODY_BYTES + 1024);
  });

  test("#103 R6: 20,000 accented characters pass the check route; 20,001 are refused for length, not bytes", async () => {
    let calls = 0;
    const accented = (n: number) => JSON.stringify({ text: "é".repeat(n), lastLevel: "ok", seq: 0 });
    const deps = {
      check: async () => {
        calls += 1;
        throw new Error("stub: the request reached the model");
      },
      ...quiet,
    };
    const ok = await handleCheckRequest(paidRequest("check", streamed(accented(20_000))), deps).catch(() => null);
    expect(calls, "20,000 accented characters reach the model").toBe(1);
    if (ok) expect(ok.status).not.toBe(413);
    const over = await handleCheckRequest(paidRequest("check", streamed(accented(20_001))), deps);
    expect(over.status).toBe(413);
    expect(calls).toBe(1);
  });

  test("bad JSON is still 400", async () => {
    const res = await handleSummaryRequest(paidRequest("summary", streamed("{not json")), { ...quiet });
    expect(res.status).toBe(400);
  });
});

test.describe("hole 3: helper-email fields are bounded", () => {
  const send = (body: object) =>
    handleHelperEmailRequest(paidRequest("helper-email", JSON.stringify(body)), "k", { fetchImpl: okSend, ...quiet });

  test("a 10,000-character quote is refused (send stubbed)", async () => {
    sends = 0;
    const res = await send(emailBody({ call: { startTime: new Date().toISOString(), verdict: "stop", reasons: [{ quote: "q".repeat(10_000), why: "w" }] } }));
    // Refused either way: 413 (over the byte cap) or 400 (over the quote bound).
    expect([400, 413]).toContain(res.status);
    expect(sends).toBe(0);
  });

  test("each field bound is enforced", async () => {
    const now = new Date().toISOString();
    const reasons = (n: number) => Array.from({ length: n }, (_, i) => ({ quote: `q${i}`, why: "w" }));
    const cases: Array<[string, object]> = [
      ["name over 80", emailBody({ helper: { name: "n".repeat(81), email: "a@b.co" } })],
      ["name with a line break", emailBody({ helper: { name: "Sarah\nBcc: x@y.z", email: "a@b.co" } })],
      ["name with a NEL", emailBody({ helper: { name: "Sarah\u0085Bcc: x@y.z", email: "a@b.co" } })],
      ["name with a vertical tab", emailBody({ helper: { name: "Sarah\u000bBcc", email: "a@b.co" } })],
      ["email over 254", emailBody({ helper: { name: "S", email: `${"a".repeat(250)}@b.co` } })],
      ["6 reasons", emailBody({ call: { startTime: now, verdict: "stop", reasons: reasons(6) } })],
      ["why over 200", emailBody({ call: { startTime: now, verdict: "stop", reasons: [{ quote: "q", why: "w".repeat(201) }] } })],
      ["quote over 300", emailBody({ call: { startTime: now, verdict: "stop", reasons: [{ quote: "q".repeat(301), why: "w" }] } })],
      ["callId not the app's format", emailBody({ callId: "anything-i-like" })],
      ["startTime not a date", emailBody({ call: { startTime: "yesterday", verdict: "stop", reasons: [] } })],
      ["startTime in the future", emailBody({ call: { startTime: new Date(Date.now() + 60 * 60_000).toISOString(), verdict: "stop", reasons: [] } })],
    ];
    for (const [name, body] of cases) expect((await send(body)).status, name).toBe(400);
  });

  test("a body at every bound is accepted", async () => {
    const res = await send(
      emailBody({
        helper: { name: "n".repeat(80), email: `${"a".repeat(244)}@b.example` },
        call: { startTime: new Date().toISOString(), verdict: "stop", reasons: Array.from({ length: 5 }, () => ({ quote: "q".repeat(300), why: "w".repeat(200) })) },
      }),
    );
    expect(res.status).toBe(200);
  });

  test("a call from 3 days ago is accepted (slice 18: no age rule)", async () => {
    const res = await send(emailBody({ call: { startTime: new Date(Date.now() - 3 * 24 * 3600_000).toISOString(), verdict: "stop", reasons: [] } }));
    expect(res.status).toBe(200);
  });
});

test.describe("mint limit override (slice 18)", () => {
  test("MCH_MINT_LIMIT raises the limit outside production, and is ignored in production", async () => {
    const { mintLimit, MINT_LIMIT } = await import("../lib/server/deploy-gate/mint-guard");
    const env = process.env as Record<string, string | undefined>;
    const before = { limit: env.MCH_MINT_LIMIT, node: env.NODE_ENV };
    try {
      env.MCH_MINT_LIMIT = "100000";
      env.NODE_ENV = "development";
      expect(mintLimit().limit).toBe(100000);
      env.NODE_ENV = "production";
      expect(mintLimit()).toEqual(MINT_LIMIT);
      expect(mintLimit().limit).toBe(60);
    } finally {
      if (before.limit === undefined) delete env.MCH_MINT_LIMIT;
      else env.MCH_MINT_LIMIT = before.limit;
      if (before.node === undefined) delete env.NODE_ENV;
      else env.NODE_ENV = before.node;
    }
  });
});

test.describe("hole 4: the per-call cap holds under parallel requests", () => {
  test("two parallel STOP sends for one callId: only one goes out", async () => {
    sends = 0;
    const body = JSON.stringify(emailBody({ helper: { name: "S", email: "parallel-1@resend.dev" } }));
    const [a, b] = await Promise.all([
      handleHelperEmailRequest(paidRequest("helper-email", body), "k", { fetchImpl: slowOkSend, ...quiet }),
      handleHelperEmailRequest(paidRequest("helper-email", body), "k", { fetchImpl: slowOkSend, ...quiet }),
    ]);
    // Issue 204 contract: the send still running answers 409 in_progress (not 429 cap_exceeded);
    // a repeat after success answers 200 alreadySent (tests/32).
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const second = a.status === 409 ? a : b;
    expect(await second.json()).toEqual({ ok: false, error: "in_progress" });
    expect(sends).toBe(1);
  });

  test("a failed send releases the slot, so a retry can go out", async () => {
    const body = JSON.stringify(emailBody({ helper: { name: "S", email: "retry-1@resend.dev" } }));
    expect((await handleHelperEmailRequest(paidRequest("helper-email", body), "k", { fetchImpl: failSend, ...quiet })).status).toBe(503);
    expect((await handleHelperEmailRequest(paidRequest("helper-email", body), "k", { fetchImpl: okSend, ...quiet })).status).toBe(200);
  });

  test("at most 3 emails per recipient per 24 hours, across calls", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const body = JSON.stringify(emailBody({ helper: { name: "S", email: "Same.Person@resend.dev" } }));
      statuses.push((await handleHelperEmailRequest(paidRequest("helper-email", body), "k", { fetchImpl: okSend, ...quiet })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
    // Case-insensitive: the same address in other case counts too.
    const again = JSON.stringify(emailBody({ helper: { name: "S", email: "same.person@RESEND.dev" } }));
    expect((await handleHelperEmailRequest(paidRequest("helper-email", again), "k", { fetchImpl: okSend, ...quiet })).status).toBe(429);
  });
});

test.describe("breaker and eviction", () => {
  test("the breaker counts only provider calls: 503 busy and one alarm at the ceiling, until the hour rolls", async () => {
    const { PAID_ROUTE_HOURLY_CEILING, resetBreakersForTests } = await import("../lib/server/deploy-gate/paid-route-guard");
    const { resetAlarmsForTests } = await import("../lib/server/scam-check/alarm");
    resetBreakersForTests();
    resetAlarmsForTests();
    const alarms: string[] = [];
    const origError = console.error;
    console.error = (line: string) => alarms.push(String(line));
    let providerCalls = 0;
    // What the route does: the gate, then the handler (which counts at the provider call).
    const summaryAt = async (body: string, at: number) => {
      const req = paidRequest("summary", body, freshIp(), at);
      const gate = guardPaidRoute(req, "summary", { now: () => at });
      if (!gate.ok) return gate.response;
      return handleSummaryRequest(req, {
        now: () => at,
        log: () => {},
        summarize: async () => {
          providerCalls += 1;
          return { ok: false as const, latencyMs: 0 } as never;
        },
      });
    };
    try {
      const hour = Date.UTC(2026, 11, 18, 10, 0, 0);
      const ceiling = PAID_ROUTE_HOURLY_CEILING.summary;
      expect(ceiling).toBe(60);
      // Requests the handler refuses for free never count (S1): far more than the ceiling.
      for (let i = 0; i < ceiling + 50; i += 1) expect((await summaryAt("{not json", hour + i)).status).toBe(400);
      expect(providerCalls).toBe(0);
      const busy: number[] = [];
      for (let i = 0; i < ceiling + 2; i += 1) {
        const res = await summaryAt(JSON.stringify({ text: "Hello, this is the bank." }), hour + 1000 + i);
        if (res.status === 503 && (await res.json()).error === "busy") busy.push(i);
      }
      expect(providerCalls).toBe(ceiling);
      expect(busy).toEqual([ceiling, ceiling + 1]);
      expect(alarms.filter((a) => a.includes('"ALARM"') && a.includes("breaker_summary"))).toHaveLength(1);
      // Once open, the gate refuses early too.
      expect((await summaryAt(JSON.stringify({ text: "Hi" }), hour + 5000)).status).toBe(503);
      expect(providerCalls).toBe(ceiling);
      // The next clock hour starts again.
      await summaryAt(JSON.stringify({ text: "Hi" }), hour + 3600_000);
      expect(providerCalls).toBe(ceiling + 1);
    } finally {
      console.error = origError;
    }
    expect(PAID_ROUTE_HOURLY_CEILING).toEqual({ check_astra: 400, check: 1200, summary_astra: 60, transcription_secret: 60, summary: 60, helper_email: 60, helper_invite: 60, helper_confirm: 60, helper_status: 600 });
  });

  test("empty rate-limit windows are dropped", async () => {
    // The fixed clock can precede an earlier test's last sweep. Fresh stores
    // isolate both the buckets and their sweep timestamps.
    const stores = {
      token: new Map<string, { timestamps: number[] }>(),
      ip: new Map<string, { timestamps: number[] }>(),
    };
    const t0 = Date.UTC(2026, 11, 18, 11, 0, 0);
    for (let i = 0; i < 30; i += 1) guardPaidRoute(paidRequest("check", "{}", `192.0.2.${i}`, t0), "check", { now: () => t0, stores });
    expect(stores.ip.size).toBeGreaterThanOrEqual(30);
    // An hour later, one more request sweeps the expired windows.
    guardPaidRoute(paidRequest("check", "{}", "192.0.2.200", t0 + 3600_000), "check", { now: () => t0 + 3600_000, stores });
    expect(stores.ip.size).toBe(1);
  });
});
