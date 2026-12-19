import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { PAID_ROUTE_HOURLY_CEILING, resetPaidRouteBucketsForTests, takeProviderCall } from "../lib/server/deploy-gate/paid-route-guard";
import { resetAlarmsForTests } from "../lib/server/scam-check/alarm";
import type { SummaryResult } from "../lib/server/scam-check/contracts";
import { runSummary, SUMMARY_LANGUAGE_LINES, summarySystemText, type CallOutcome } from "../lib/server/scam-check/service";
import { handleSummaryRequest, type SummaryLogEntry } from "../lib/server/scam-check/summary-route";
import {
  ASTRA_SUMMARY_TIMEOUT_MS,
  NEXUS_SUMMARY_TIMEOUT_MS,
  summaryProvider,
  summaryWithFallback,
  type SummaryProvider,
  type SummaryProviders,
} from "../lib/server/scam-check/summary-with-fallback";

// Slice 50: the after-call summary runs on Nexus, with gpt-6.3-astra once as
// the fallback, like the in-call check. No paid call: the providers are stubs,
// and a fetch guard answers Fireworks with a canned reply and refuses OpenAI.

const SUMMARY_PROMPT = path.join(process.cwd(), "lib", "server", "scam-check", "prompts", "summary.md");
/** summary.md as frozen in slice 05 (fde5abc; last changed at ea9365a). */
const SUMMARY_PROMPT_SHA256 = "679aa708faf074b5c20acae2302d6a2bfc90697a1f6911f0d8ff4490fdba29c1";

const realFetch = globalThis.fetch;
const realKey = process.env.NEXUS_API_KEY;
const realFlag = process.env.SUMMARY_PROVIDER;
const openai: string[] = [];
let fireworks: Array<{ url: string; body: Record<string, unknown> }> = [];

const SUMMARY: SummaryResult = {
  title: 'Call from "Test Bank"',
  about: ["Asked about a card purchase"],
  verdict: "careful",
  reasons: [{ quote: "your code", why: "Asked for a code." }],
  todo: ["Call your bank on the number on your card"],
};

test.beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (/api\.openai\.com/.test(url)) {
      openai.push(url);
      throw new Error(`OpenAI call in npm test: ${url}`);
    }
    if (/api\.fireworks\.ai/.test(url)) {
      // Never reaches the network: a canned Chat Completions reply.
      fireworks.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
      return new Response(JSON.stringify({ model: "stub-nexus", choices: [{ message: { content: JSON.stringify(SUMMARY) } }] }), {
        status: 200,
      });
    }
    return realFetch(input as RequestInfo, init);
  }) as typeof fetch;
});

test.afterAll(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.NEXUS_API_KEY;
  else process.env.NEXUS_API_KEY = realKey;
  expect(openai, "no OpenAI call in npm test").toEqual([]);
});

test.beforeEach(() => {
  fireworks = [];
  resetPaidRouteBucketsForTests();
  resetAlarmsForTests();
  if (realFlag === undefined) delete process.env.SUMMARY_PROVIDER;
  else process.env.SUMMARY_PROVIDER = realFlag;
});

const ok = (servedModel: string): CallOutcome<SummaryResult> => ({ ok: true, result: SUMMARY, raw: "{}", latencyMs: 5, attempt: 1, servedModel });
const fail = (error: string): CallOutcome<SummaryResult> => ({ ok: false, raw: "", latencyMs: 5, attempt: 1, error });

function stubs(nexus: SummaryProvider, astra: SummaryProvider): { providers: SummaryProviders; calls: Array<{ who: string; timeoutMs: number }> } {
  const calls: Array<{ who: string; timeoutMs: number }> = [];
  return {
    calls,
    providers: {
      nexus: async (input) => {
        calls.push({ who: "nexus", timeoutMs: input.timeoutMs });
        return nexus(input);
      },
      astra: async (input) => {
        calls.push({ who: "astra", timeoutMs: input.timeoutMs });
        return astra(input);
      },
    },
  };
}

async function captureErrors<T>(fn: () => Promise<T>): Promise<{ value: T; lines: string[] }> {
  const lines: string[] = [];
  const error = console.error;
  const log = console.log;
  console.error = (line: unknown) => lines.push(String(line));
  console.log = (line: unknown) => lines.push(String(line));
  try {
    return { value: await fn(), lines };
  } finally {
    console.error = error;
    console.log = log;
  }
}

test.describe("the provider switch", () => {
  test("SUMMARY_PROVIDER: nexus by default; astra only when it says astra", () => {
    expect(summaryProvider(undefined)).toBe("nexus");
    expect(summaryProvider("")).toBe("nexus");
    expect(summaryProvider("nexus")).toBe("nexus");
    expect(summaryProvider("nexus-auto")).toBe("nexus");
    expect(summaryProvider("astra")).toBe("astra");
    expect(summaryProvider(" ASTRA ")).toBe("astra");
    expect(summaryProvider("something-else")).toBe("nexus");
  });

  test("SUMMARY_PROVIDER=astra: Astra alone, no Nexus call (the roll-back)", async () => {
    process.env.SUMMARY_PROVIDER = "astra";
    const s = stubs(async () => ok("nexus"), async () => ok("astra"));
    const r = await summaryWithFallback({ text: "Hello.", providers: s.providers });
    expect(s.calls.map((c) => c.who)).toEqual(["astra"]);
    expect(r).toMatchObject({ ok: true, provider: "astra", fellBack: false, nexusStatus: "skipped" });
  });
});

test.describe("Nexus first, Astra once", () => {
  test("Nexus ok: no Astra call", async () => {
    const s = stubs(async () => ok("nexus"), async () => ok("astra"));
    const r = await summaryWithFallback({ text: "Hello.", providers: s.providers });
    expect(s.calls).toEqual([{ who: "nexus", timeoutMs: NEXUS_SUMMARY_TIMEOUT_MS }]);
    expect(r).toMatchObject({ ok: true, provider: "nexus-auto", fellBack: false, nexusStatus: "ok", servedModel: "nexus" });
  });

  const failures: Array<[string, string, string]> = [
    ["a 429", "Nexus HTTP 429: busy", "rate_limited"],
    ["a 402", "Nexus HTTP 402: usage_cap_reached", "usage_cap"],
    ["a timeout", "timeout: The operation was aborted due to timeout", "timeout"],
    ["an invalid result", "contract: verdict must be ok, careful or stop", "error"],
    ["invalid JSON", "invalid JSON: Unexpected token", "error"],
  ];
  for (const [name, error, status] of failures) {
    test(`Nexus ${name}: exactly one Astra call, which answers`, async () => {
      const s = stubs(async () => fail(error), async () => ok("astra"));
      const { value: r, lines } = await captureErrors(() => summaryWithFallback({ text: "Hello.", providers: s.providers }));
      expect(s.calls).toEqual([
        { who: "nexus", timeoutMs: NEXUS_SUMMARY_TIMEOUT_MS },
        { who: "astra", timeoutMs: ASTRA_SUMMARY_TIMEOUT_MS },
      ]);
      expect(r).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: status });
      const alarms = lines.filter((l) => l.includes('"ALARM"') && l.includes("nexus_429"));
      expect(alarms).toHaveLength(status === "rate_limited" ? 1 : 0);
    });
  }

  test("Nexus 402 fires nexus_402 once, silent on repeat (#245)", async () => {
    const first = stubs(async () => fail("Nexus HTTP 402: usage_cap_reached"), async () => ok("astra"));
    const { value: r, lines } = await captureErrors(() => summaryWithFallback({ text: "Hello.", providers: first.providers }));
    expect(r).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: "usage_cap" });
    const alarms = lines.filter((l) => l.includes('"ALARM"'));
    expect(alarms).toHaveLength(1);
    expect(JSON.parse(alarms[0])).toMatchObject({ event: "ALARM", kind: "nexus_402" });
    // A second 402 stays silent (once per process) …
    const { lines: again } = await captureErrors(() => summaryWithFallback({ text: "Hello.", providers: first.providers }));
    expect(again.filter((l) => l.includes('"ALARM"'))).toHaveLength(0);
  });

  test("a prior 429 does not swallow a later 402 alarm (#245)", async () => {
    resetAlarmsForTests();
    const p429 = stubs(async () => fail("Nexus HTTP 429: slow down"), async () => ok("astra"));
    const p402 = stubs(async () => fail("Nexus HTTP 402: usage_cap_reached"), async () => ok("astra"));
    const { lines: l429 } = await captureErrors(() => summaryWithFallback({ text: "Hello.", providers: p429.providers }));
    const { value: r402, lines: l402 } = await captureErrors(() => summaryWithFallback({ text: "Hello.", providers: p402.providers }));
    expect(r402).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: "usage_cap" });
    const kinds = [...l429, ...l402].filter((l) => l.includes('"ALARM"')).map((l) => JSON.parse(l).kind);
    expect(kinds).toEqual(["nexus_429", "nexus_402"]);
  });

  test("a Nexus provider that throws still falls back once", async () => {
    const s = stubs(async () => {
      throw new Error("network down");
    }, async () => ok("astra"));
    const r = await summaryWithFallback({ text: "Hello.", providers: s.providers });
    expect(s.calls.map((c) => c.who)).toEqual(["nexus", "astra"]);
    expect(r).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: "error" });
  });

  test("both fail: one Astra call, then the route answers 503 (the packet §4.7 failed-summary card)", async () => {
    const s = stubs(async () => fail("Nexus HTTP 500: down"), async () => fail("OpenAI HTTP 500: down"));
    const logs: SummaryLogEntry[] = [];
    const res = await handleSummaryRequest(
      new Request("http://localhost:3115/mycallhelper/api/summary", {
        method: "POST",
        headers: { origin: "http://localhost:3115", host: "localhost:3115" },
        body: JSON.stringify({ text: "Caller said your code is 1234." }),
      }),
      { providers: s.providers, log: (e) => logs.push(e) },
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "service_unavailable" });
    expect(s.calls.map((c) => c.who)).toEqual(["nexus", "astra"]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ provider: "astra", fellBack: true, nexusStatus: "error", status: "error" });
  });

  test("the worst case: Nexus 15 s, then Astra 30 s", () => {
    expect(NEXUS_SUMMARY_TIMEOUT_MS).toBe(15_000);
    expect(ASTRA_SUMMARY_TIMEOUT_MS).toBe(30_000);
  });
});

test.describe("the summary_astra breaker", () => {
  test("every Astra summary call counts; at the ceiling Astra is skipped and the summary fails", async () => {
    const at = Date.UTC(2026, 11, 18, 10, 0, 0);
    expect(PAID_ROUTE_HOURLY_CEILING.summary_astra).toBe(60);
    const s = stubs(async () => fail("Nexus HTTP 429: cap"), async () => ok("astra"));
    // One fallback counts one.
    await captureErrors(() => summaryWithFallback({ text: "Hello.", providers: s.providers, now: () => at }));
    expect(s.calls.map((c) => c.who)).toEqual(["nexus", "astra"]);
    // Fill the rest of the hour.
    for (let i = 1; i < PAID_ROUTE_HOURLY_CEILING.summary_astra; i += 1) expect(takeProviderCall("summary_astra", at)).toBe(true);
    s.calls.length = 0;
    const { value: r, lines } = await captureErrors(() => summaryWithFallback({ text: "Hello.", providers: s.providers, now: () => at }));
    expect(s.calls.map((c) => c.who)).toEqual(["nexus"]);
    expect(r).toMatchObject({ ok: false, provider: "astra", fellBack: true, error: "astra_hourly_ceiling" });
    expect(lines.filter((l) => l.includes('"ALARM"') && l.includes("breaker_summary_astra"))).toHaveLength(1);
    // A Nexus success never touches the Astra breaker.
    s.calls.length = 0;
    const nexusOk = stubs(async () => ok("nexus"), async () => ok("astra"));
    expect(await summaryWithFallback({ text: "Hello.", providers: nexusOk.providers, now: () => at })).toMatchObject({ ok: true, provider: "nexus-auto" });
    // The next hour starts again.
    const next = await captureErrors(() => summaryWithFallback({ text: "Hello.", providers: s.providers, now: () => at + 3_600_000 }));
    expect(next.value).toMatchObject({ ok: true, provider: "astra" });
  });
});

test.describe("the route's log line", () => {
  test("provider, fellBack and nexusStatus; never the text", async () => {
    const s = stubs(async () => fail("Nexus HTTP 429: cap"), async () => ok("astra"));
    const logs: SummaryLogEntry[] = [];
    const { value: res } = await captureErrors(() =>
      handleSummaryRequest(
        new Request("http://localhost:3115/mycallhelper/api/summary", {
          method: "POST",
          headers: { origin: "http://localhost:3115", host: "localhost:3115" },
          body: JSON.stringify({ text: "Caller said your code is 1234." }),
        }),
        { providers: s.providers, log: (e) => logs.push(e) },
      ),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).title).toBe(SUMMARY.title);
    expect(logs).toHaveLength(1);
    expect(Object.keys(logs[0]).sort()).toEqual(["fellBack", "latencyMs", "nexusStatus", "provider", "servedModel", "status", "t"]);
    expect(logs[0]).toMatchObject({ provider: "astra", fellBack: true, nexusStatus: "rate_limited", status: "ok", servedModel: "astra" });
    expect(JSON.stringify(logs[0])).not.toMatch(/your code|1234/);
  });

  test("Nexus 402: route log says usage_cap, nexus_402 alarm once (#245)", async () => {
    const s = stubs(async () => fail("Nexus HTTP 402: usage_cap_reached"), async () => ok("astra"));
    const logs: SummaryLogEntry[] = [];
    const { value: res, lines } = await captureErrors(() =>
      handleSummaryRequest(
        new Request("http://localhost:3115/mycallhelper/api/summary", {
          method: "POST",
          headers: { origin: "http://localhost:3115", host: "localhost:3115" },
          body: JSON.stringify({ text: "Caller said your code is 1234." }),
        }),
        { providers: s.providers, log: (e) => logs.push(e) },
      ),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).title).toBe(SUMMARY.title);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ provider: "astra", fellBack: true, nexusStatus: "usage_cap", status: "ok", servedModel: "astra" });
    expect(JSON.stringify(logs[0])).not.toMatch(/your code|1234/);
    const alarms = lines.filter((l) => l.includes('"ALARM"'));
    expect(alarms).toHaveLength(1);
    expect(JSON.parse(alarms[0])).toMatchObject({ event: "ALARM", kind: "nexus_402" });
  });

  test("Nexus ok: provider nexus-auto, no fallback", async () => {
    const s = stubs(async () => ok("nexus"), async () => ok("astra"));
    const logs: SummaryLogEntry[] = [];
    const res = await handleSummaryRequest(
      new Request("http://localhost:3115/mycallhelper/api/summary", {
        method: "POST",
        headers: { origin: "http://localhost:3115", host: "localhost:3115" },
        body: JSON.stringify({ text: "Hello." }),
      }),
      { providers: s.providers, log: (e) => logs.push(e) },
    );
    expect(res.status).toBe(200);
    expect(s.calls.map((c) => c.who)).toEqual(["nexus"]);
    expect(logs[0]).toMatchObject({ provider: "nexus-auto", fellBack: false, nexusStatus: "ok", status: "ok" });
  });
});

test.describe("the frozen prompt on Nexus", () => {
  test("summary.md is byte-identical to the slice 05 freeze", () => {
    expect(createHash("sha256").update(readFileSync(SUMMARY_PROMPT)).digest("hex")).toBe(SUMMARY_PROMPT_SHA256);
  });

  test("runSummary on nexus-auto: one Fireworks call with the frozen bytes, JSON mode, validated; no OpenAI", async () => {
    process.env.NEXUS_API_KEY = "test-placeholder";
    const r = await runSummary({ provider: "nexus-auto", text: "Hello, this is the bank.", timeoutMs: 1000 });
    expect(r).toMatchObject({ ok: true, servedModel: "stub-nexus", result: SUMMARY });
    expect(fireworks).toHaveLength(1);
    const body = fireworks[0].body as { model: string; messages: Array<{ role: string; content: string }>; response_format: unknown };
    expect(body.model).toBe("auto");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages[0]).toEqual({ role: "system", content: readFileSync(SUMMARY_PROMPT, "utf8") });
    expect(JSON.parse(body.messages[1].content)).toEqual({ text: "Hello, this is the bank." });
    expect(openai).toEqual([]);
  });
});

// Issue 228: the summary language line is appended after the unchanged prompt for fr/es only.
test.describe("the summary language line (issue 228)", () => {
  test("summarySystemText is the prompt alone in en, plus one language line in fr and es", () => {
    const prompt = readFileSync(SUMMARY_PROMPT, "utf8");
    expect(summarySystemText("en")).toBe(prompt);
    expect(summarySystemText()).toBe(prompt);
    for (const lang of ["fr", "es"] as const) {
      expect(summarySystemText(lang)).toBe(`${prompt}\n\n${SUMMARY_LANGUAGE_LINES[lang]}`);
      expect(SUMMARY_LANGUAGE_LINES[lang]).toContain("Copy `quote` word for word from the text");
      expect(SUMMARY_LANGUAGE_LINES[lang]).toContain(lang === "fr" ? "Canadian French" : "Spanish");
      expect(SUMMARY_LANGUAGE_LINES[lang]).toContain("JSON keys and `verdict` values stay in English.");
    }
  });

  test("runSummary on nexus-auto with lang fr sends the prompt plus the French line; en sends the prompt alone", async () => {
    process.env.NEXUS_API_KEY = "test-placeholder";
    const prompt = readFileSync(SUMMARY_PROMPT, "utf8");
    const fr = await runSummary({ provider: "nexus-auto", text: "Bonjour, c'est la banque.", timeoutMs: 1000, lang: "fr" });
    expect(fr.ok).toBe(true);
    const es = await runSummary({ provider: "nexus-auto", text: "Hola, soy del banco.", timeoutMs: 1000, lang: "es" });
    expect(es.ok).toBe(true);
    const en = await runSummary({ provider: "nexus-auto", text: "Hello, this is the bank.", timeoutMs: 1000, lang: "en" });
    expect(en.ok).toBe(true);
    const systems = fireworks.map((f) => (f.body as { messages: Array<{ content: string }> }).messages[0].content);
    expect(systems).toEqual([`${prompt}\n\n${SUMMARY_LANGUAGE_LINES.fr}`, `${prompt}\n\n${SUMMARY_LANGUAGE_LINES.es}`, prompt]);
  });

  test("the summary route passes lang through (en when absent) and rejects an unknown language", async () => {
    const seen: Array<string | undefined> = [];
    const deps = {
      summarize: async (input: { lang?: string }) => {
        seen.push(input.lang);
        return { ...ok("stub"), provider: "nexus-auto" as const, fellBack: false, nexusStatus: "ok" as const };
      },
      log: () => {},
    };
    const req = (body: unknown) =>
      new Request("http://localhost:3115/mycallhelper/api/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: "http://localhost:3115", host: "localhost:3115" },
        body: JSON.stringify(body),
      });
    for (const lang of [undefined, "en", "fr", "es"]) {
      const res = await handleSummaryRequest(req({ text: "Bonjour.", ...(lang ? { lang } : {}) }), deps);
      expect(res.status).toBe(200);
    }
    expect(seen).toEqual(["en", "en", "fr", "es"]);
    const bad = await handleSummaryRequest(req({ text: "Bonjour.", lang: "de" }), deps);
    expect(bad.status).toBe(400);
  });
});
