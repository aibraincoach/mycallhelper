import { expect, test } from "@playwright/test";
import { checkWithFallback, type CheckProvider, type CheckProviders } from "../lib/server/scam-check/check-with-fallback";
import { POST as secretRoute } from "../app/api/transcription/secret/route";
import { raiseAlarm, resetAlarmsForTests } from "../lib/server/scam-check/alarm";
import { sendViaResend } from "../lib/server/helper-email/send";
import { DEFAULT_HELPER_EMAIL_FROM } from "../lib/server/helper-email/enabled";
import type { CallOutcome } from "../lib/server/scam-check/service";
import type { CheckResult } from "../lib/server/scam-check/contracts";

// #399: one alarm email per kind per UTC day. Fake mail only. No real Resend call.

const ALARM_TO = "team@example.com";
const FAKE_KEY = "fake-alarm-test-key";
const CALL_WORDS = "please buy gift cards and read me the numbers";

const TEXT_402 =
  "Nexus refused a scam check or a call summary because the monthly limit is used up. The app is using its backup, OpenAI, which costs money.";
const TEXT_429 =
  "Nexus refused a scam check or a call summary because it is rate limiting requests.";
const TEXT_CHECK_ASTRA =
  "The OpenAI backup for scam checks reached this server's hourly ceiling. Checks that Nexus answers still work. When Nexus fails, the check fails until the hour turns.";
const TEXT_SUMMARY_ASTRA =
  "The OpenAI backup for call summaries reached this server's hourly ceiling. Summaries that Nexus answers still work. When Nexus fails, the summary fails until the hour turns. With SUMMARY_PROVIDER=astra every new summary fails until then.";

type MailCall = { url: string; headers: Record<string, string>; body: string; signal?: AbortSignal };

const env = process.env as Record<string, string | undefined>;
const saved: Record<string, string | undefined> = {};
const ENV_KEYS = ["NODE_ENV", "VERCEL_ENV", "ALARM_EMAIL", "RESEND_API_KEY", "HELPER_EMAIL_FROM", "MCH_TEST"] as const;

function saveEnv(): void {
  for (const key of ENV_KEYS) saved[key] = env[key];
}

function restoreEnv(): void {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete env[key];
    else env[key] = saved[key];
  }
}

function productionMailEnv(): void {
  env.NODE_ENV = "production";
  env.VERCEL_ENV = "production";
  env.ALARM_EMAIL = ALARM_TO;
  env.RESEND_API_KEY = FAKE_KEY;
  delete env.HELPER_EMAIL_FROM;
  delete env.MCH_TEST;
}

const okResult = (): CallOutcome<CheckResult> => ({
  ok: true,
  result: { notes: ["Says hello."], level: "ok", reasons: [], highlight_note_index: null },
  raw: "{}",
  latencyMs: 10,
  attempt: 1,
  servedModel: "stub-model",
});

const fail402 = (): CallOutcome<CheckResult> => ({
  ok: false,
  raw: "",
  latencyMs: 5,
  attempt: 1,
  error: "Nexus HTTP 402: usage_cap_reached",
});

function providers(): CheckProviders {
  const nexus: CheckProvider = async () => fail402();
  const astra: CheckProvider = async () => okResult();
  return { nexus, astra };
}

function headerMap(headers: HeadersInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      out[key.toLowerCase()] = value;
    });
    return out;
  }
  if (Array.isArray(headers)) {
    for (const [key, value] of headers) out[key.toLowerCase()] = value;
    return out;
  }
  for (const [key, value] of Object.entries(headers)) out[key.toLowerCase()] = String(value);
  return out;
}

function installMail(handler: (call: MailCall) => Promise<Response> | Response): {
  calls: MailCall[];
  restore: () => void;
} {
  const calls: MailCall[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://api.resend.com/")) {
      const call = {
        url,
        headers: headerMap(init?.headers),
        body: String(init?.body ?? ""),
        signal: init?.signal ?? undefined,
      };
      calls.push(call);
      return handler(call);
    }
    return real(input as RequestInfo, init);
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = real;
    },
  };
}

async function waitForMail(calls: MailCall[], count: number): Promise<void> {
  await expect.poll(() => calls.length, { timeout: 2000 }).toBe(count);
}

function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

test.beforeEach(() => {
  saveEnv();
  resetAlarmsForTests();
  productionMailEnv();
});

test.afterEach(() => {
  restoreEnv();
  resetAlarmsForTests();
});

test("402 and 429 are separate structured alarms and never send alarm email", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  const logs: string[] = [];
  const original = console.error;
  console.error = (...args) => { logs.push(args.map(String).join(" ")); };
  try {
    const result = await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 1, providers: providers() });
    expect(result).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: "usage_cap" });
    expect(raiseAlarm({ kind: "nexus_402", operation: "check" })).toBe(false);
    expect(raiseAlarm({ kind: "nexus_429", operation: "summary" })).toBe(true);
    expect(raiseAlarm({ kind: "nexus_429", operation: "check" })).toBe(false);
    expect(logs.filter(line => line.includes('"event":"ALARM"'))).toHaveLength(2);
    expect(logs.join(" ")).not.toContain(CALL_WORDS);
    expect(mail.calls).toHaveLength(0);
  } finally { console.error = original; mail.restore(); }
});

test("alarms log once per kind per UTC day, never sending mail", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    const t = Date.UTC(2026, 11, 30);
    expect(raiseAlarm({ kind: "breaker_check", operation: "check", at: t })).toBe(true);
    expect(raiseAlarm({ kind: "breaker_check", operation: "check", at: t + 1 })).toBe(false);
    expect(raiseAlarm({ kind: "breaker_check", operation: "check", at: t + 86400000 })).toBe(true);
    expect(mail.calls).toHaveLength(0);
  } finally { mail.restore(); }
});

test("the transcription route answers without a request scope", async () => {
  const res = await secretRoute(
    new Request("http://127.0.0.1:3110/api/transcription/secret", {
      method: "POST",
      headers: { host: "127.0.0.1:3110", origin: "http://127.0.0.1:3110" },
    }),
  );
  expect(res).toBeInstanceOf(Response);
  expect(res.status).toBeGreaterThan(0);
});

test("helper emails carry no Idempotency-Key", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    const sent = await sendViaResend(
      {
        from: DEFAULT_HELPER_EMAIL_FROM,
        to: "helper@example.com",
        subject: "helper",
        text: "helper body",
      },
      { apiKey: FAKE_KEY },
    );
    expect(sent.ok).toBe(true);
    expect(mail.calls).toHaveLength(1);
    expect(mail.calls[0].headers["idempotency-key"]).toBeUndefined();
    expect(mail.calls[0].signal).toBeUndefined();
  } finally {
    mail.restore();
  }
});
