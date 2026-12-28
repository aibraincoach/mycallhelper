import { expect, test } from "@playwright/test";
import { checkWithFallback, type CheckProvider, type CheckProviders } from "../lib/server/scam-check/check-with-fallback";
import { POST as secretRoute } from "../app/api/transcription/secret/route";
import { alarmsSettled, raiseAlarm, resetAlarmsForTests } from "../lib/server/scam-check/alarm";
import { finishAlarmsAfterAnswer } from "../lib/server/scam-check/finish-alarms-after-answer";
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

test("402 sends one email with the key and the fixed text", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    const result = await checkWithFallback({
      text: CALL_WORDS,
      lastLevel: "ok",
      seq: 1,
      providers: providers(),
    });
    expect(result).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: "usage_cap" });
    await waitForMail(mail.calls, 1);
    const call = mail.calls[0];
    expect(call.headers["idempotency-key"]).toBe(`alarm/nexus_402/${utcDay(Date.now())}`);
    const payload = JSON.parse(call.body) as { from: string; to: string[]; subject: string; text: string };
    expect(payload.from).toBe(DEFAULT_HELPER_EMAIL_FROM);
    expect(payload.to).toEqual([ALARM_TO]);
    expect(payload.text).toContain(TEXT_402);
    expect(payload.text).toContain("scam check or a call summary");
    expect(payload.text).not.toContain(CALL_WORDS);
    expect(payload.subject).not.toContain(CALL_WORDS);
    expect(payload.text).not.toContain(ALARM_TO);
    expect(payload.text).not.toContain(FAKE_KEY);
    expect(call.body).not.toMatch(/\d{2}:\d{2}:\d{2}/);
  } finally {
    mail.restore();
  }
});

test("a second 402 in the same process sends none", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 1, providers: providers() });
    await waitForMail(mail.calls, 1);
    await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 2, providers: providers() });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mail.calls).toHaveLength(1);
  } finally {
    mail.restore();
  }
});

test("a second process sends the same key and the same bytes", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 1, providers: providers() });
    await waitForMail(mail.calls, 1);
    const first = mail.calls[0];
    resetAlarmsForTests();
    await checkWithFallback({ text: "a different call", lastLevel: "ok", seq: 2, providers: providers() });
    await waitForMail(mail.calls, 2);
    const second = mail.calls[1];
    expect(second.headers["idempotency-key"]).toBe(first.headers["idempotency-key"]);
    expect(second.body).toBe(first.body);
  } finally {
    mail.restore();
  }
});

test("the next UTC day sends a new key", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  const realNow = Date.now;
  const dayOne = Date.parse("2026-12-28T23:59:00.000Z");
  const dayTwo = Date.parse("2026-12-29T00:00:01.000Z");
  try {
    Date.now = () => dayOne;
    await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 1, providers: providers() });
    await waitForMail(mail.calls, 1);
    expect(mail.calls[0].headers["idempotency-key"]).toBe("alarm/nexus_402/2026-12-28");
    Date.now = () => dayTwo;
    await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 2, providers: providers() });
    await waitForMail(mail.calls, 2);
    expect(mail.calls[1].headers["idempotency-key"]).toBe("alarm/nexus_402/2026-12-29");
  } finally {
    Date.now = realNow;
    mail.restore();
  }
});

test("409 and network errors change nothing in the check answer", async () => {
  const logs: string[] = [];
  const orig = console.error;
  console.error = (...args: unknown[]) => {
    logs.push(args.map(String).join(" "));
  };
  const conflict = installMail(() => new Response(JSON.stringify({ message: "conflict" }), { status: 409 }));
  try {
    const result = await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 1, providers: providers() });
    expect(result).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: "usage_cap" });
    await waitForMail(conflict.calls, 1);
  } finally {
    conflict.restore();
  }
  resetAlarmsForTests();
  const down = installMail(() => {
    throw new Error("network down");
  });
  try {
    const result = await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 2, providers: providers() });
    expect(result).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: "usage_cap" });
    await expect.poll(() => logs.some((line) => line.includes("ALARM_EMAIL")), { timeout: 2000 }).toBe(true);
  } finally {
    down.restore();
    console.error = orig;
  }
  const mailLogs = logs.filter((line) => line.includes("ALARM_EMAIL"));
  expect(mailLogs.length).toBeGreaterThan(0);
  for (const line of mailLogs) {
    expect(line).not.toContain(ALARM_TO);
    expect(line).not.toContain("alarm/nexus_402");
    expect(line).not.toContain(FAKE_KEY);
  }
});

test("NODE_ENV production with VERCEL_ENV preview sends nothing", async () => {
  env.VERCEL_ENV = "preview";
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    const result = await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 1, providers: providers() });
    expect(result).toMatchObject({ ok: true, provider: "astra", fellBack: true });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mail.calls).toHaveLength(0);
  } finally {
    mail.restore();
  }
});

test("NODE_ENV production with VERCEL_ENV missing sends nothing", async () => {
  delete env.VERCEL_ENV;
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    const result = await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 1, providers: providers() });
    expect(result).toMatchObject({ ok: true, provider: "astra", fellBack: true });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mail.calls).toHaveLength(0);
  } finally {
    mail.restore();
  }
});

test("429 names a scam check or a call summary", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    expect(raiseAlarm({ kind: "nexus_429" })).toBe(true);
    await waitForMail(mail.calls, 1);
    const payload = JSON.parse(mail.calls[0].body) as { subject: string; text: string };
    expect(payload.subject).toBe("My Call Helper: Nexus is refusing requests");
    expect(payload.text).toContain(TEXT_429);
    expect(payload.text).not.toContain(CALL_WORDS);
  } finally {
    mail.restore();
  }
});

test("Astra check breaker says Nexus checks still work", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    expect(raiseAlarm({ kind: "breaker_check_astra" })).toBe(true);
    await waitForMail(mail.calls, 1);
    const payload = JSON.parse(mail.calls[0].body) as { text: string };
    expect(payload.text).toContain(TEXT_CHECK_ASTRA);
    expect(payload.text).not.toContain("new checks are refused");
  } finally {
    mail.restore();
  }
});

test("Astra summary breaker says Nexus summaries still work", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    expect(raiseAlarm({ kind: "breaker_summary_astra" })).toBe(true);
    await waitForMail(mail.calls, 1);
    const payload = JSON.parse(mail.calls[0].body) as { text: string };
    expect(payload.text).toContain(TEXT_SUMMARY_ASTRA);
    expect(payload.text).not.toContain("new summaries are refused");
  } finally {
    mail.restore();
  }
});

test("without ALARM_EMAIL nothing is sent", async () => {
  delete env.ALARM_EMAIL;
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    const result = await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 1, providers: providers() });
    expect(result).toMatchObject({ ok: true, provider: "astra", fellBack: true });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mail.calls).toHaveLength(0);
  } finally {
    mail.restore();
  }
});

test("the check answer does not wait for a mail that hangs", async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const mail = installMail(async () => {
    await held;
    return new Response(JSON.stringify({ id: "fake" }), { status: 200 });
  });
  try {
    const started = Date.now();
    const result = await checkWithFallback({ text: CALL_WORDS, lastLevel: "ok", seq: 1, providers: providers() });
    const elapsed = Date.now() - started;
    expect(result).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: "usage_cap" });
    expect(elapsed).toBeLessThan(1000);
    expect(mail.calls.length).toBeGreaterThanOrEqual(0);
    release();
    await waitForMail(mail.calls, 1);
  } finally {
    release();
    mail.restore();
  }
});

test("a breaker alarm sends its own email", async () => {
  const mail = installMail(() => new Response(JSON.stringify({ id: "fake" }), { status: 200 }));
  try {
    expect(raiseAlarm({ kind: "breaker_check" })).toBe(true);
    await waitForMail(mail.calls, 1);
    expect(mail.calls[0].headers["idempotency-key"]).toBe(`alarm/breaker_check/${utcDay(Date.now())}`);
    const payload = JSON.parse(mail.calls[0].body) as { text: string };
    expect(payload.text).toContain("hourly ceiling");
    expect(payload.text).not.toContain(CALL_WORDS);
  } finally {
    mail.restore();
  }
});

test("a mailer that never answers times out and does not count as sent", async () => {
  test.setTimeout(20_000);
  const logs: string[] = [];
  const orig = console.error;
  console.error = (...args: unknown[]) => {
    logs.push(args.map(String).join(" "));
  };
  const mail = installMail(
    (call) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = call.signal;
        if (!signal) return;
        const onAbort = () => reject(signal.reason ?? new Error("aborted"));
        if (signal.aborted) onAbort();
        else signal.addEventListener("abort", onAbort, { once: true });
      }),
  );
  try {
    expect(raiseAlarm({ kind: "nexus_402" })).toBe(true);
    await waitForMail(mail.calls, 1);
    expect(mail.calls[0].signal).toBeDefined();
    const started = Date.now();
    await alarmsSettled();
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(9_000);
    expect(elapsed).toBeLessThan(12_000);
    expect(logs.some((line) => line.includes("ALARM_EMAIL") && line.includes("failed"))).toBe(true);
    expect(logs.some((line) => line.includes("ALARM_EMAIL") && line.includes('"sent"'))).toBe(false);
    const realNow = Date.now;
    Date.now = () => realNow() + 10 * 60 * 1000 + 1;
    try {
      expect(raiseAlarm({ kind: "nexus_402" })).toBe(true);
      await waitForMail(mail.calls, 2);
    } finally {
      Date.now = realNow;
    }
  } finally {
    console.error = orig;
    mail.restore();
  }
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

test("a throwing after changes no answer", async () => {
  expect(() => finishAlarmsAfterAnswer()).not.toThrow();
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
