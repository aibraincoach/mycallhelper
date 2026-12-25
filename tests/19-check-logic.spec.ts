import { expect, test } from "@playwright/test";
import { proofPath, writeProofText } from "./helpers";
import { decideCheck, MIN_CHECK_INTERVAL_MS } from "../lib/listening/check-trigger";
import { applyReply, falseAlarm, FALSE_ALARM_NOTE, INITIAL_LEVEL_STATE } from "../lib/listening/level";
import { createCheckClient } from "../lib/listening/check-client";
import { checkWithFallback, type CheckProvider, type CheckProviders } from "../lib/server/scam-check/check-with-fallback";
import { handleCheckRequest, MAX_TEXT_CHARS, type CheckLogEntry } from "../lib/server/scam-check/check-route";
import { resetAlarmsForTests } from "../lib/server/scam-check/alarm";
import type { CallOutcome } from "../lib/server/scam-check/service";
import type { CheckResult } from "../lib/server/scam-check/contracts";

// Slice 07 wave B: pure and injected tests for the in-call check (#21). No
// browser, and no paid API: the providers are stubs, and a fetch guard fails
// the test if anything in this file tries to reach OpenAI or Fireworks.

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

const okResult = (level: CheckResult["level"] = "ok"): CallOutcome<CheckResult> => ({
  ok: true,
  result: { notes: ["Says hello."], level, reasons: level === "ok" ? [] : [{ quote: "hello", why: "Just a greeting." }], highlight_note_index: level === "ok" ? null : 0 },
  raw: "{}",
  latencyMs: 10,
  attempt: 1,
  servedModel: "stub-model",
});
const failResult = (error: string): CallOutcome<CheckResult> => ({ ok: false, raw: "", latencyMs: 5, attempt: 1, error });

function providers(nexus: CheckProvider, astra: CheckProvider): { providers: CheckProviders; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    providers: {
      nexus: async (input) => {
        calls.push("nexus");
        return nexus(input);
      },
      astra: async (input) => {
        calls.push("astra");
        return astra(input);
      },
    },
  };
}

test.describe("check trigger (option C)", () => {
  const base = { text: "Hello there", lastSentText: null, lastSentAt: null, inFlight: false, level: "ok" as const, completedLine: false, now: 10_000 };

  test("first text sends", () => {
    expect(decideCheck(base)).toBe("send");
  });
  test("no new text since the last request: skip", () => {
    expect(decideCheck({ ...base, lastSentText: "Hello there", lastSentAt: 9_000, now: 20_000 })).toBe("skip");
  });
  test(`a tick within ${MIN_CHECK_INTERVAL_MS} ms of the last send skips; after it, sends`, () => {
    const s = { ...base, lastSentText: "Hello", lastSentAt: 10_000 };
    expect(decideCheck({ ...s, text: "Hello there", now: 10_000 + MIN_CHECK_INTERVAL_MS - 1 })).toBe("skip");
    expect(decideCheck({ ...s, text: "Hello there", now: 10_000 + MIN_CHECK_INTERVAL_MS })).toBe("send");
  });
  test("a completed line sends immediately, even inside the interval", () => {
    expect(decideCheck({ ...base, lastSentText: "Hello", lastSentAt: 10_000, text: "Hello there", completedLine: true, now: 10_100 })).toBe("send");
  });
  test("nothing is sent while a request is in flight", () => {
    expect(decideCheck({ ...base, inFlight: true, text: "Hello there again" })).toBe("skip");
  });
  test("nothing is sent once the level is STOP", () => {
    expect(decideCheck({ ...base, level: "stop", completedLine: true, text: "new words" })).toBe("skip");
  });
  test("empty text is never sent", () => {
    expect(decideCheck({ ...base, text: "   " })).toBe("skip");
  });

  test("by effect: a captured timeline of the trigger (ticks, completed lines, in-flight, STOP)", () => {
    // A simulated call: each row is one decision with the state at that moment.
    type Row = { t: number; what: string; text: string; lastSentText: string | null; lastSentAt: number | null; inFlight: boolean; level: "ok" | "careful" | "stop"; completedLine: boolean };
    const rows: Row[] = [
      { t: 0, what: "completed line 1", text: "Hi", lastSentText: null, lastSentAt: null, inFlight: false, level: "ok", completedLine: true },
      { t: 500, what: "tick, new text, inside 2.5 s", text: "Hi there", lastSentText: "Hi", lastSentAt: 0, inFlight: false, level: "ok", completedLine: false },
      { t: 1000, what: "tick, no new text", text: "Hi", lastSentText: "Hi", lastSentAt: 0, inFlight: false, level: "ok", completedLine: false },
      { t: 2500, what: "tick, new text, 2.5 s passed", text: "Hi there", lastSentText: "Hi", lastSentAt: 0, inFlight: false, level: "ok", completedLine: false },
      { t: 2600, what: "tick, in flight", text: "Hi there friend", lastSentText: "Hi there", lastSentAt: 2500, inFlight: true, level: "ok", completedLine: false },
      { t: 2700, what: "completed line 2 while in flight", text: "Hi there friend", lastSentText: "Hi there", lastSentAt: 2500, inFlight: true, level: "ok", completedLine: true },
      { t: 3000, what: "completed line 3, immediate (inside 2.5 s)", text: "Hi there friend, it's me", lastSentText: "Hi there friend", lastSentAt: 2700, inFlight: false, level: "ok", completedLine: true },
      { t: 3500, what: "tick, level is STOP", text: "Read me the code", lastSentText: "Hi there friend, it's me", lastSentAt: 3000, inFlight: false, level: "stop", completedLine: true },
    ];
    const log = rows.map((r) => {
      const d = decideCheck({ text: r.text, lastSentText: r.lastSentText, lastSentAt: r.lastSentAt, inFlight: r.inFlight, level: r.level, completedLine: r.completedLine, now: r.t });
      return `${String(r.t).padStart(4)} ms  ${d.toUpperCase().padEnd(4)}  ${r.what}`;
    });
    expect(log.map((l) => l.includes("SEND"))).toEqual([true, false, false, true, false, false, true, false]);
    writeProofText("07b-trigger-log.txt", log.join("\n") + "\n");
  });
});

test.describe("level state", () => {
  const reply = (seq: number, level: "ok" | "careful" | "stop", notes: string[] = []) => ({
    seq,
    level,
    notes,
    reasons: [],
    highlight: null,
  });

  test("the level rises and never falls on a reply", () => {
    let s = applyReply(INITIAL_LEVEL_STATE, reply(1, "careful", ["a"]));
    expect(s.level).toBe("careful");
    s = applyReply(s, reply(2, "ok", ["b"]));
    expect(s.level).toBe("careful"); // an "ok" reply cannot lower it
    s = applyReply(s, reply(3, "stop", ["c"]));
    expect(s.level).toBe("stop");
  });

  test("an out-of-order (older seq) reply never changes notes, and never lowers the level", () => {
    let s = applyReply(INITIAL_LEVEL_STATE, reply(5, "careful", ["newer"]));
    s = applyReply(s, reply(4, "ok", ["older"]));
    expect(s.notes).toEqual(["newer"]);
    expect(s.notesSeq).toBe(5);
    expect(s.level).toBe("careful");
  });

  test("a late stop reply still raises the level even if its seq is older", () => {
    let s = applyReply(INITIAL_LEVEL_STATE, reply(5, "careful", ["newer"]));
    s = applyReply(s, reply(4, "stop", ["older"]));
    expect(s.level).toBe("stop");
    expect(s.notes).toEqual(["newer"]);
  });

  test("falseAlarm lowers to ok and appends the packet note", () => {
    let s = applyReply(INITIAL_LEVEL_STATE, reply(1, "stop", ["a"]));
    s = falseAlarm(s);
    expect(s.level).toBe("ok");
    expect(s.ownNotes.map((n) => n.text)).toEqual([FALSE_ALARM_NOTE]);
    expect(FALSE_ALARM_NOTE).toBe("You said this warning was a false alarm. Thank you for letting me know.");
  });
});

test.describe("check with fallback", () => {
  test("Nexus answers: no fallback", async () => {
    const { providers: p, calls } = providers(async () => okResult("careful"), async () => okResult("ok"));
    const r = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 7, providers: p });
    expect(calls).toEqual(["nexus"]);
    expect(r).toMatchObject({ ok: true, level: "careful", provider: "nexus-auto", fellBack: false, seq: 7, nexusStatus: "ok" });
  });

  test("Nexus 429: Astra answers, fellBack true, alarm logged once", async () => {
    resetAlarmsForTests();
    const { providers: p, calls } = providers(async () => failResult("Nexus HTTP 429: usage_limit_reached"), async () => okResult("careful"));
    const logs: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => logs.push(args.join(" "));
    try {
      const r = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 1, providers: p });
      expect(calls).toEqual(["nexus", "astra"]);
      expect(r).toMatchObject({ ok: true, level: "careful", provider: "astra", fellBack: true, nexusStatus: "rate_limited" });
      // A second 429 does not raise the alarm again (once per process).
      await checkWithFallback({ text: "x", lastLevel: "ok", seq: 2, providers: p });
    } finally {
      console.error = origError;
    }
    const alarms = logs.filter((l) => l.includes('"ALARM"'));
    expect(alarms).toHaveLength(1);
    expect(JSON.parse(alarms[0])).toMatchObject({ event: "ALARM", kind: "nexus_429" });
  });

  test("Nexus 402: Astra answers, fellBack true, nexus_402 alarm logged once (#245)", async () => {
    resetAlarmsForTests();
    const { providers: p, calls } = providers(async () => failResult("Nexus HTTP 402: usage_cap_reached"), async () => okResult("careful"));
    const logs: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => logs.push(args.join(" "));
    try {
      const r = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 1, providers: p });
      expect(calls).toEqual(["nexus", "astra"]);
      expect(r).toMatchObject({ ok: true, level: "careful", provider: "astra", fellBack: true, nexusStatus: "usage_cap" });
      // A second 402 does not raise the alarm again (once per process).
      await checkWithFallback({ text: "x", lastLevel: "ok", seq: 2, providers: p });
    } finally {
      console.error = origError;
    }
    const alarms = logs.filter((l) => l.includes('"ALARM"'));
    expect(alarms).toHaveLength(1);
    expect(JSON.parse(alarms[0])).toMatchObject({ event: "ALARM", kind: "nexus_402" });
  });

  test("a prior 429 does not swallow the 402 alarm (#245)", async () => {
    resetAlarmsForTests();
    const p429 = providers(async () => failResult("Nexus HTTP 429: slow down"), async () => okResult("ok"));
    const p402 = providers(async () => failResult("Nexus HTTP 402: usage_cap_reached"), async () => okResult("careful"));
    const logs: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => logs.push(args.join(" "));
    try {
      const r429 = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 1, providers: p429.providers });
      expect(r429.nexusStatus).toBe("rate_limited");
      const r402 = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 2, providers: p402.providers });
      expect(r402).toMatchObject({ ok: true, provider: "astra", fellBack: true, nexusStatus: "usage_cap" });
    } finally {
      console.error = origError;
    }
    const kinds = logs.filter((l) => l.includes('"ALARM"')).map((l) => JSON.parse(l).kind);
    expect(kinds).toEqual(["nexus_429", "nexus_402"]);
  });

  test("Nexus timeout: Astra answers", async () => {
    const { providers: p, calls } = providers(async () => failResult("timeout: The operation was aborted due to timeout"), async () => okResult("stop"));
    const r = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 2, providers: p });
    expect(calls).toEqual(["nexus", "astra"]);
    expect(r).toMatchObject({ ok: true, level: "stop", provider: "astra", fellBack: true, nexusStatus: "timeout" });
  });

  for (const [why, fail] of [
    ["HTTP 500", async () => failResult("Nexus HTTP 500: oops")],
    ["HTTP 503", async () => failResult("Nexus HTTP 503: unavailable")],
    [
      "a network error (provider throws)",
      async () => {
        throw new TypeError("fetch failed");
      },
    ],
    ["invalid JSON", async () => failResult("invalid JSON: Unexpected token < in JSON at position 0")],
    ["a contract failure", async () => failResult("contract: level must be ok, careful or stop")],
  ] as Array<[string, CheckProvider]>) {
    test(`Nexus fails with ${why}: Astra answers (SPEC req 4), no alarm`, async () => {
      resetAlarmsForTests();
      const errors: string[] = [];
      const origError = console.error;
      console.error = (...args: unknown[]) => errors.push(args.join(" "));
      try {
        const { providers: p, calls } = providers(fail, async () => okResult("careful"));
        const r = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 3, providers: p });
        expect(calls).toEqual(["nexus", "astra"]);
        expect(r).toMatchObject({ ok: true, level: "careful", provider: "astra", fellBack: true, nexusStatus: "error" });
      } finally {
        console.error = origError;
      }
      expect(errors.filter((l) => l.includes('"ALARM"'))).toHaveLength(0); // the alarm is for 429/402 only
    });
  }

  test("both down: ok false", async () => {
    const { providers: p, calls } = providers(async () => failResult("Nexus HTTP 429: cap"), async () => failResult("OpenAI HTTP 500: down"));
    const r = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 4, providers: p });
    expect(calls).toEqual(["nexus", "astra"]);
    expect(r.ok).toBe(false);
    expect(r.fellBack).toBe(true);
    expect(r.error).toContain("OpenAI HTTP 500");
  });

  test("forced nexus-auto never falls back (a pass carried by Astra does not count for Nexus)", async () => {
    resetAlarmsForTests();
    const { providers: p, calls } = providers(async () => failResult("Nexus HTTP 429: cap"), async () => okResult("ok"));
    const origError = console.error;
    console.error = () => {};
    try {
      const r = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 5, forced: "nexus-auto", providers: p });
      expect(calls).toEqual(["nexus"]);
      expect(r.ok).toBe(false);
      expect(r.fellBack).toBe(false);
    } finally {
      console.error = origError;
    }
  });

  test("forced astra skips Nexus", async () => {
    const { providers: p, calls } = providers(async () => okResult("ok"), async () => okResult("ok"));
    const r = await checkWithFallback({ text: "x", lastLevel: "ok", seq: 6, forced: "astra", providers: p });
    expect(calls).toEqual(["astra"]);
    expect(r).toMatchObject({ ok: true, provider: "astra", fellBack: false, nexusStatus: "skipped" });
  });
});

test.describe("check route", () => {
  const req = (body: unknown, headers: Record<string, string> = {}) =>
    new Request("http://localhost:3100/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json", host: "localhost:3100", origin: "http://localhost:3100", ...headers },
      body: JSON.stringify(body),
    });

  test("by effect: Nexus stubbed to 429 -> Astra answers, fellBack true, one log line, alarm line once", async () => {
    resetAlarms();
    const { providers: p } = providers(async () => failResult("Nexus HTTP 429: usage_limit_reached"), async () => okResult("careful"));
    const logs: CheckLogEntry[] = [];
    const errors: string[] = [];
    const origError = console.error;
    const origLog = console.log;
    console.error = (...args: unknown[]) => errors.push(args.join(" "));
    console.log = (...args: unknown[]) => {
      // Capture the route's default log line as JSON.
      try {
        logs.push(JSON.parse(args.join(" ")) as CheckLogEntry);
      } catch {
        origLog(...args);
      }
    };
    let res1: Response;
    let res2: Response;
    try {
      res1 = await handleCheckRequest(req({ text: "The caller said hello.", lastLevel: "ok", seq: 11 }), { providers: p });
      res2 = await handleCheckRequest(req({ text: "The caller said hello again.", lastLevel: "ok", seq: 12 }), { providers: p });
    } finally {
      console.error = origError;
      console.log = origLog;
    }
    expect(res1.status).toBe(200);
    const body = await res1.json();
    expect(body).toMatchObject({ ok: true, seq: 11, level: "careful", provider: "astra", fellBack: true });
    expect(res2.status).toBe(200);

    // One log line per check, with exactly the planned keys, and no call text.
    expect(logs).toHaveLength(2);
    expect(Object.keys(logs[0]).sort()).toEqual(["facts", "fellBack", "latencyMs", "nexusStatus", "provider", "seq", "servedModel", "status", "t"]);
    expect(logs[0]).toMatchObject({ seq: 11, provider: "astra", fellBack: true, status: "ok", nexusStatus: "rate_limited" });
    // Every 429 stays visible in the log after the one-time alarm.
    expect(logs[1]).toMatchObject({ seq: 12, nexusStatus: "rate_limited" });
    expect(JSON.stringify(logs)).not.toContain("caller said");
    // The alarm line fired once across both checks.
    expect(errors.filter((l) => l.includes('"ALARM"'))).toHaveLength(1);
    writeProofText(
      "07b-fallback-log.txt",
      [
        "Nexus stubbed to HTTP 429, Astra stubbed to answer (level careful). Two checks sent through handleCheckRequest.",
        "One check log line per check (the planned keys, no call text):",
        ...logs.map((l) => JSON.stringify(l)),
        "Alarm lines (once per server process):",
        ...errors.filter((l) => l.includes('"ALARM"')),
      ].join("\n") + "\n",
    );
  });

  test("by effect: Nexus stubbed to 402 -> route log says usage_cap, nexus_402 alarm once (#245)", async () => {
    resetAlarms();
    const { providers: p } = providers(async () => failResult("Nexus HTTP 402: usage_cap_reached"), async () => okResult("careful"));
    const logs: CheckLogEntry[] = [];
    const errors: string[] = [];
    const origError = console.error;
    const origLog = console.log;
    console.error = (...args: unknown[]) => errors.push(args.join(" "));
    console.log = (...args: unknown[]) => {
      try {
        logs.push(JSON.parse(args.join(" ")) as CheckLogEntry);
      } catch {
        origLog(...args);
      }
    };
    try {
      const res = await handleCheckRequest(req({ text: "The caller said hello.", lastLevel: "ok", seq: 21 }), { providers: p });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ ok: true, seq: 21, level: "careful", provider: "astra", fellBack: true });
    } finally {
      console.error = origError;
      console.log = origLog;
    }
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ seq: 21, provider: "astra", fellBack: true, status: "ok", nexusStatus: "usage_cap" });
    const alarms = errors.filter((l) => l.includes('"ALARM"'));
    expect(alarms).toHaveLength(1);
    expect(JSON.parse(alarms[0])).toMatchObject({ event: "ALARM", kind: "nexus_402" });
  });

  test("both down: the route returns the §4.8 d signal (503)", async () => {
    resetAlarmsForTests();
    const { providers: p } = providers(async () => failResult("Nexus HTTP 429: cap"), async () => failResult("OpenAI HTTP 500: down"));
    const origError = console.error;
    console.error = () => {};
    try {
      const res = await handleCheckRequest(req({ text: "x", lastLevel: "ok", seq: 1 }), { providers: p, log: () => {} });
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, seq: 1, error: "service_unavailable" });
    } finally {
      console.error = origError;
    }
  });

  test("validation: method, same-origin, body size, fields", async () => {
    const never: CheckProvider = async () => {
      throw new Error("should not be called");
    };
    const deps = { providers: providers(never, never).providers, log: () => {} };
    expect((await handleCheckRequest(new Request("http://localhost:3100/api/check"), deps)).status).toBe(405);
    expect((await handleCheckRequest(req({ text: "x", lastLevel: "ok", seq: 0 }, { origin: "http://evil.example" }), deps)).status).toBe(403);
    expect((await handleCheckRequest(req({ text: "x", lastLevel: "ok", seq: 0 }, { "sec-fetch-site": "cross-site", origin: "" }), deps)).status).toBe(403);
    expect((await handleCheckRequest(req({ text: "x".repeat(MAX_TEXT_CHARS + 1), lastLevel: "ok", seq: 0 }), deps)).status).toBe(413);
    expect((await handleCheckRequest(req({ text: "x", lastLevel: "bogus", seq: 0 }), deps)).status).toBe(400);
    expect((await handleCheckRequest(req({ text: "x", lastLevel: "ok", seq: -1 }), deps)).status).toBe(400);
    expect((await handleCheckRequest(req({ text: "   ", lastLevel: "ok", seq: 0 }), deps)).status).toBe(400);
  });

  test("trusted hub Origin when Host is Vercel proxy (not 403)", async () => {
    const ok: CheckProvider = async () => okResult("ok");
    const deps = { providers: providers(ok, ok).providers, log: () => {} };
    const res = await handleCheckRequest(
      req(
        { text: "hello", lastLevel: "ok", seq: 1 },
        { origin: "https://www.antiscamtools.tech", host: "mycallhelper.vercel.app" },
      ),
      deps,
    );
    expect(res.status).not.toBe(403);
  });
});

test.describe("check client", () => {
  test("one request in flight; new text during a request sends once after the reply with the latest text", async () => {
    const sent: Array<{ text: string; seq: number }> = [];
    let release: (() => void) | null = null;
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { text: string; seq: number };
      sent.push({ text: body.text, seq: body.seq });
      if (sent.length === 1) await new Promise<void>((r) => (release = r));
      return new Response(
        JSON.stringify({ ok: true, seq: body.seq, level: "ok", notes: ["n"], reasons: [], highlight: null }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;
    const states: unknown[] = [];
    const client = createCheckClient({ onLevel: (s) => states.push(s), onUnavailable: () => {} }, { fetchImpl, now: () => 1_000 });
    try {
      client.updateText("Hello", true); // sends
      client.updateText("Hello there", true); // in flight: skipped, pending
      client.updateText("Hello there friend", false); // in flight: skipped
      await new Promise((r) => setTimeout(r, 10));
      expect(sent).toEqual([{ text: "Hello", seq: 1 }]);
      release!();
      await new Promise((r) => setTimeout(r, 20));
      // One follow-up request with the latest text, not a queue.
      expect(sent).toEqual([
        { text: "Hello", seq: 1 },
        { text: "Hello there friend", seq: 2 },
      ]);
      expect(states.length).toBe(2);
    } finally {
      client.stop();
    }
  });

  test("a failed check shows §4.8 d but never pauses: the next tick retries, a success clears it", async () => {
    let clock = 1_000;
    const sent: string[] = [];
    let failNext = 2; // the first two checks fail
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { text: string; seq: number };
      sent.push(body.text);
      if (failNext > 0) {
        failNext -= 1;
        return new Response(JSON.stringify({ ok: false, error: "service_unavailable" }), { status: 503 });
      }
      return new Response(JSON.stringify({ ok: true, seq: body.seq, level: "careful", notes: ["n"], reasons: [], highlight: 0 }), { status: 200 });
    }) as typeof fetch;
    const events: string[] = [];
    const client = createCheckClient(
      { onLevel: (s) => events.push(`level:${s.level}`), onUnavailable: () => events.push("d"), onRecovered: () => events.push("recovered") },
      { fetchImpl, now: () => clock },
    );
    const settle = () => new Promise((r) => setTimeout(r, 400)); // longer than one 250 ms tick
    try {
      client.updateText("It will be cut off today", true);
      await settle();
      expect(sent).toEqual(["It will be cut off today"]);
      expect(events).toEqual(["d"]);
      // Inside 2.5 s the tick does not retry (the interval holds; no hammering).
      clock += 1_000;
      await settle();
      expect(sent).toHaveLength(1);
      // After 2.5 s the tick retries the SAME text with no "Try again" pressed. It fails again; d is not repeated.
      clock += 1_600;
      await settle();
      expect(sent).toEqual(["It will be cut off today", "It will be cut off today"]);
      expect(events).toEqual(["d"]);
      // New speech meanwhile; the next tick sends the latest text and succeeds: the level applies and d clears.
      client.updateText("It will be cut off today. Install AnyDesk", false);
      clock += 2_600;
      await settle();
      expect(sent[2]).toBe("It will be cut off today. Install AnyDesk");
      expect(events).toEqual(["d", "level:careful", "recovered"]);
    } finally {
      client.stop();
    }
  });

  test('"Try again" on §4.8 d sends the current text at once', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ ok: false, error: "service_unavailable" }), { status: 503 });
    }) as typeof fetch;
    const client = createCheckClient({ onLevel: () => {}, onUnavailable: () => {} }, { fetchImpl, now: () => 1_000 });
    try {
      client.updateText("Hello", true);
      await new Promise((r) => setTimeout(r, 20));
      expect(calls).toBe(1);
      client.resume();
      await new Promise((r) => setTimeout(r, 20));
      expect(calls).toBe(2);
    } finally {
      client.stop();
    }
  });

  test("nothing is sent once the level is STOP", async () => {
    let calls = 0;
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      calls += 1;
      const body = JSON.parse(String(init?.body)) as { seq: number };
      return new Response(JSON.stringify({ ok: true, seq: body.seq, level: "stop", notes: ["n"], reasons: [], highlight: null }), { status: 200 });
    }) as typeof fetch;
    const client = createCheckClient({ onLevel: () => {}, onUnavailable: () => {} }, { fetchImpl, now: () => 1_000 });
    try {
      client.updateText("Read me the code", true);
      await new Promise((r) => setTimeout(r, 10));
      expect(calls).toBe(1);
      expect(client.state.level).toBe("stop");
      client.updateText("Read me the code now", true);
      await new Promise((r) => setTimeout(r, 10));
      expect(calls).toBe(1);
    } finally {
      client.stop();
    }
  });
});

function resetAlarms() {
  resetAlarmsForTests();
}
