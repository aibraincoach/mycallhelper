import { expect, test } from "@playwright/test";
import { mergeVerdict } from "../lib/summary/merge-verdict";
import { requestSummary } from "../lib/summary/client";
import {
  handleSummaryRequest,
  MAX_SUMMARY_TEXT_CHARS,
  type SummaryLogEntry,
} from "../lib/server/scam-check/summary-route";
import type { CallOutcome } from "../lib/server/scam-check/service";
import type { SummaryResult } from "../lib/server/scam-check/contracts";

const realFetch = globalThis.fetch;
const blocked: string[] = [];
test.beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (/api\.openai\.com|api\.fireworks\.ai/.test(url)) {
      blocked.push(url);
      throw new Error(`paid API call in npm test: ${url}`);
    }
    return realFetch(input as RequestInfo, init);
  }) as typeof fetch;
});
test.afterAll(() => {
  globalThis.fetch = realFetch;
  expect(blocked, "no paid API calls in npm test").toEqual([]);
});

const stubSummary: CallOutcome<SummaryResult> = {
  ok: true,
  result: {
    title: 'Call from "Test"',
    about: ["Billing question"],
    verdict: "careful",
    reasons: [{ quote: "your code", why: "Asked for a code." }],
    todo: ["Call bank"],
  },
  raw: "{}",
  latencyMs: 12,
  attempt: 1,
  servedModel: "gpt-6.3-astra",
};

test.describe("mergeVerdict", () => {
  test("keeps the higher of in-call and summary levels", () => {
    expect(mergeVerdict("ok", "careful")).toBe("careful");
    expect(mergeVerdict("stop", "careful")).toBe("stop");
    expect(mergeVerdict("careful", "ok")).toBe("careful");
  });
});

test.describe("summary route", () => {
  const deps = {
    summarize: async () => stubSummary,
    log: (_entry: SummaryLogEntry) => {},
  };

  test("validation: method, same-origin, body size, fields", async () => {
    expect((await handleSummaryRequest(new Request("http://localhost:3100/mycallhelper/api/summary"), deps)).status).toBe(
      405,
    );
    expect(
      (
        await handleSummaryRequest(
          new Request("http://localhost:3100/mycallhelper/api/summary", {
            method: "POST",
            headers: { origin: "http://evil.test", host: "localhost:3100" },
            body: JSON.stringify({ text: "hi" }),
          }),
          deps,
        )
      ).status,
    ).toBe(403);
    const big = "x".repeat(MAX_SUMMARY_TEXT_CHARS + 1);
    expect(
      (
        await handleSummaryRequest(
          new Request("http://localhost:3100/mycallhelper/api/summary", {
            method: "POST",
            headers: { origin: "http://localhost:3100", host: "localhost:3100" },
            body: JSON.stringify({ text: big }),
          }),
          deps,
        )
      ).status,
    ).toBe(413);
  });

  test("trusted hub Origin when Host is Vercel proxy (not 403)", async () => {
    const res = await handleSummaryRequest(
      new Request("http://localhost:3100/mycallhelper/api/summary", {
        method: "POST",
        headers: {
          origin: "https://www.antiscamtools.tech",
          host: "mycallhelper.vercel.app",
          "content-type": "application/json",
        },
        body: JSON.stringify({ text: "Caller said hello." }),
      }),
      deps,
    );
    expect(res.status).not.toBe(403);
  });

  test("stubbed success returns contract fields", async () => {
    const logs: SummaryLogEntry[] = [];
    const response = await handleSummaryRequest(
      new Request("http://localhost:3100/mycallhelper/api/summary", {
        method: "POST",
        headers: { origin: "http://localhost:3100", host: "localhost:3100" },
        body: JSON.stringify({ text: "Caller said your code is 1234." }),
      }),
      { ...deps, log: (e) => logs.push(e) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.title).toBe(stubSummary.result!.title);
    expect(logs).toHaveLength(1);
    expect(logs[0].status).toBe("ok");
    expect(JSON.stringify(logs[0])).not.toMatch(/your code/i);
  });

  test("stubbed failure → 503", async () => {
    const response = await handleSummaryRequest(
      new Request("http://localhost:3100/mycallhelper/api/summary", {
        method: "POST",
        headers: { origin: "http://localhost:3100", host: "localhost:3100" },
        body: JSON.stringify({ text: "hello" }),
      }),
      {
        summarize: async () => ({ ok: false, raw: "", latencyMs: 1, attempt: 1, error: "down" }),
      },
    );
    expect(response.status).toBe(503);
  });
});

test("summary client maps HTTP failure to service_unavailable", async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ ok: false }), { status: 503 })) as typeof fetch;
  const result = await requestSummary("text");
  expect(result).toEqual({ ok: false, error: "service_unavailable" });
  globalThis.fetch = realFetch;
});