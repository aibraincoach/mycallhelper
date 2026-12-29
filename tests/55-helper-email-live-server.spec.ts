import { expect, test } from "@playwright/test";
import { guardPaidRoute, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import {
  DEFAULT_HELPER_EMAIL_FROM,
  helperEmailFromAddress,
  isHelperEmailEnabled,
} from "../lib/server/helper-email/enabled";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

// Slice 38 PR A (#6): the sender is the owner's domain, and in production the route is on
// exactly when RESEND_API_KEY is set (HELPER_EMAIL_ENABLED still overrides). No real sends:
// Resend's fetch is stubbed.

const SECRET = "playwright-test-session-secret";
const env = process.env as Record<string, string | undefined>;
const KEYS = ["NODE_ENV", "HELPER_EMAIL_ENABLED", "HELPER_EMAIL_FROM", "RESEND_API_KEY", "RESEND_CONTACTS_API_KEY", "SESSION_SECRET"] as const;
let saved: Record<string, string | undefined> = {};

test.beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, env[k]]));
  for (const k of KEYS) delete env[k];
  resetPaidRouteBucketsForTests();
  resetHelperEmailCapsForTests();
});

test.afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete env[k];
    else env[k] = saved[k];
  }
});

test("the sender falls back to the owner's domain", () => {
  expect(DEFAULT_HELPER_EMAIL_FROM).toBe("My Call Helper <notify@updates.aibraintrust.io>");
  expect(helperEmailFromAddress()).toBe(DEFAULT_HELPER_EMAIL_FROM);
  env.HELPER_EMAIL_FROM = "   ";
  expect(helperEmailFromAddress()).toBe(DEFAULT_HELPER_EMAIL_FROM);
});

test("HELPER_EMAIL_FROM still overrides the sender", () => {
  env.HELPER_EMAIL_FROM = "Someone <a@example.com>";
  expect(helperEmailFromAddress()).toBe("Someone <a@example.com>");
});

test.describe("production, the four cases", () => {
  test.beforeEach(() => {
    env.NODE_ENV = "production";
  });

  test("flag unset, key set: on", () => {
    env.RESEND_API_KEY = "test-key";
    expect(isHelperEmailEnabled()).toBe(true);
  });

  test("flag unset, key unset (or blank): off", () => {
    expect(isHelperEmailEnabled()).toBe(false);
    env.RESEND_API_KEY = "  ";
    expect(isHelperEmailEnabled()).toBe(false);
  });

  test("flag off, key set: off", () => {
    env.RESEND_API_KEY = "test-key";
    for (const off of ["off", "false", "0"]) {
      env.HELPER_EMAIL_ENABLED = off;
      expect(isHelperEmailEnabled()).toBe(false);
    }
  });

  test("flag on: on, as today", () => {
    for (const on of ["on", "true", "1"]) {
      env.HELPER_EMAIL_ENABLED = on;
      expect(isHelperEmailEnabled()).toBe(true);
    }
  });
});

test("outside production nothing changes: on unless the flag says off", () => {
  env.NODE_ENV = "development";
  expect(isHelperEmailEnabled()).toBe(true);
  env.HELPER_EMAIL_ENABLED = "off";
  expect(isHelperEmailEnabled()).toBe(false);
});

function request(callId: string) {
  const body = {
    callId,
    trigger: "stop" as const,
    demo: false,
    helper: { name: "Sarah", email: "delivered@resend.dev" },
    call: {
      startTime: new Date().toISOString(),
      verdict: "stop" as const,
      reasons: [{ quote: "gift cards", why: "Scam pattern." }],
    },
  };
  return new Request(`${MCH_TEST_BASE}/api/helper-email`, {
    method: "POST",
    headers: {
      host: MCH_TEST_HOST_HEADER,
      origin: MCH_TEST_BASE,
      "content-type": "application/json",
      [SESSION_HEADER]: mintSessionToken(Date.now(), SECRET).token,
    },
    body: JSON.stringify(body),
  });
}

async function send(callId: string) {
  const sent: { from?: string }[] = [];
  const fetchImpl = ((_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body ?? "{}")));
    return Promise.resolve(new Response(JSON.stringify({ id: "stub-id" }), { status: 200 }));
  }) as unknown as typeof fetch;
  const gate = guardPaidRoute(request(callId), "helper_email");
  if (!gate.ok) throw new Error("gate refused");
  const res = await handleHelperEmailRequest(request(callId), gate.clientKey, { fetchImpl });
  return { res, sent };
}

test("in production with only the key set, the route sends from the owner's domain", async () => {
  env.NODE_ENV = "production";
  env.SESSION_SECRET = SECRET;
  env.RESEND_API_KEY = "test-key";
  const { res, sent } = await send(`call-${Date.now()}-abc123`);
  expect(res.status).toBe(200);
  expect(sent).toHaveLength(1);
  expect(sent[0].from).toBe("My Call Helper <notify@updates.aibraintrust.io>");
});

test("in production with no key, the route answers disabled and calls nobody", async () => {
  env.NODE_ENV = "production";
  env.SESSION_SECRET = SECRET;
  const { res, sent } = await send(`call-${Date.now()}-def456`);
  expect(res.status).toBe(503);
  expect(await res.json()).toMatchObject({ error: "disabled" });
  expect(sent).toHaveLength(0);
});

test("the shared helper-email switch is authoritative even when the server flag and fake key are on", () => {
  env.HELPER_EMAIL_ENABLED = "on";
  env.RESEND_API_KEY = "test-key";
  expect(isHelperEmailEnabled(false)).toBe(false);
  expect(isHelperEmailEnabled(true)).toBe(true);
});

test("both helper mail routes short-circuit before auth while the server switch is off", async () => {
  env.HELPER_EMAIL_ENABLED = "off";
  env.RESEND_API_KEY = "test-key";
  env.RESEND_CONTACTS_API_KEY = "test-contact-key";
  const invite = await import("../app/api/helper-email/invite/route");
  const call = await import("../app/api/helper-email/route");
  const request = (path: string) => new Request(`${MCH_TEST_BASE}${path}`, { method: "POST", body: "{}" });
  const disabledInvite = await invite.POST(request("/api/helper-email/invite"));
  expect(disabledInvite.status).toBe(200);
  expect(await disabledInvite.json()).toEqual({ ok: false, error: "disabled" });
  const disabledCall = await call.POST(request("/api/helper-email"));
  expect(disabledCall.status).toBe(503);
  expect(await disabledCall.json()).toEqual({ ok: false, error: "disabled" });
});
