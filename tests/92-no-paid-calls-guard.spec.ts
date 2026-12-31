import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { POST as startRoute } from "../app/api/transcription/start/route";
import { resetBreakersForTests, resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import { resetAlarmsForTests } from "../lib/server/scam-check/alarm";
import { handleCheckRequest } from "../lib/server/scam-check/check-route";
import { handleSummaryRequest } from "../lib/server/scam-check/summary-route";
import { GUARD_MESSAGE, guardFiles, installTestFetchGuard } from "../lib/server/test-fetch-guard";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";

// Issue 173: a test run never makes a paid call. The test server starts with empty keys
// and MCH_TEST=1, which installs a fetch guard (instrumentation.ts) that throws on any
// provider host, logs with console.error, and records the call so the run fails
// (tests/paid-call-guard-teardown.ts).

const SECRET = "playwright-test-session-secret";
const TEST_ENV = { MCH_TEST: "1", NODE_ENV: "test" } as NodeJS.ProcessEnv;
const env = process.env as Record<string, string | undefined>;
const KEYS = ["OPENAI_API_KEY", "NEXUS_API_KEY", "SESSION_SECRET"] as const;

function paidRequest(path: string, body: string): Request {
  return new Request(`${MCH_TEST_BASE}/api/${path}`, {
    method: "POST",
    headers: {
      host: MCH_TEST_HOST_HEADER,
      origin: MCH_TEST_BASE,
      "content-type": "application/json",
      [SESSION_HEADER]: mintSessionToken(Date.now(), SECRET).token,
    },
    body,
  });
}

test.describe("on the test server", () => {
  test("the guard is installed for this run", async ({ request }) => {
    // Any request makes sure the server has started (register() runs before routes).
    const res = await request.get(`${MCH_TEST_BASE}/api/session`, {
      headers: { referer: `${MCH_TEST_BASE}/` },
    });
    expect(res.ok()).toBeTruthy();
    const runId = process.env.MCH_TEST_RUN_ID;
    expect(runId, "playwright.config.ts sets MCH_TEST_RUN_ID").toBeTruthy();
    expect(existsSync(guardFiles(runId!).installed)).toBe(true);
  });

  test("a valid check reaches no provider: the server has no keys", async ({ request }) => {
    const session = await request.get(`${MCH_TEST_BASE}/api/session`, {
      headers: { referer: `${MCH_TEST_BASE}/` },
    });
    const { token } = (await session.json()) as { token: string };
    const res = await request.post(`${MCH_TEST_BASE}/api/check`, {
      headers: { origin: MCH_TEST_BASE, host: MCH_TEST_HOST_HEADER, [SESSION_HEADER]: token },
      data: { text: "Hello, this is your bank.", lastLevel: "ok", seq: 1 },
    });
    // Both providers fail on the missing key, before any fetch: the guard log stays empty.
    expect(res.status()).toBe(503);
    const blocked = guardFiles(process.env.MCH_TEST_RUN_ID!).blocked;
    expect(existsSync(blocked) ? readFileSync(blocked, "utf8") : "").toBe("");
  });
});

test.describe("the guard on the real provider code", () => {
  let saved: Record<string, string | undefined> = {};
  let realFetch: typeof fetch;
  let network: string[];
  let uninstall: () => void;
  let errors: string[];
  let realError: typeof console.error;
  let realLog: typeof console.log;

  test.beforeEach(() => {
    saved = Object.fromEntries(KEYS.map((k) => [k, env[k]]));
    // Placeholder keys, so the provider code gets as far as its fetch.
    env.OPENAI_API_KEY = "stub-not-a-key";
    env.NEXUS_API_KEY = "stub-not-a-key";
    env.SESSION_SECRET = SECRET;
    resetPaidRouteBucketsForTests();
    resetBreakersForTests();
    resetAlarmsForTests();
    // Stands in for the network: records every call that gets past the guard.
    realFetch = globalThis.fetch;
    network = [];
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
      network.push(String(input instanceof Request ? input.url : input));
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    uninstall = installTestFetchGuard({ env: TEST_ENV });
    errors = [];
    realError = console.error;
    realLog = console.log;
    console.error = (...args: unknown[]) => errors.push(args.map(String).join(" "));
    console.log = () => {};
  });

  test.afterEach(() => {
    console.error = realError;
    console.log = realLog;
    uninstall();
    globalThis.fetch = realFetch;
    for (const k of KEYS) {
      if (saved[k] === undefined) delete env[k];
      else env[k] = saved[k];
    }
  });

  test("a valid check is blocked at Fireworks and OpenAI, with no network call", async () => {
    const res = await handleCheckRequest(
      paidRequest("check", JSON.stringify({ text: "Hello, this is your bank.", lastLevel: "ok", seq: 1 })),
    );
    expect(res.status).toBe(503);
    expect(network).toEqual([]);
    const blocked = errors.filter((line) => line.includes(GUARD_MESSAGE));
    expect(blocked.some((line) => line.includes("https://api.fireworks.ai/"))).toBe(true);
    expect(blocked.some((line) => line.includes("https://api.openai.com/"))).toBe(true);
  });

  test("a valid summary is blocked, with no network call", async () => {
    const res = await handleSummaryRequest(paidRequest("summary", JSON.stringify({ text: "Hello, this is your bank." })));
    expect(res.status).toBe(503);
    expect(network).toEqual([]);
    expect(errors.some((line) => line.includes(GUARD_MESSAGE) && line.includes("https://api.fireworks.ai/"))).toBe(true);
  });

  test("the transcription secret is blocked, with no network call", async () => {
    const res = await startRoute(paidRequest("transcription/start", JSON.stringify({sdp:"v=0 test"})));
    expect(res.status).toBe(502);
    expect(network).toEqual([]);
    expect(errors.some((line) => line.includes(GUARD_MESSAGE) && line.includes("https://api.openai.com/"))).toBe(true);
  });

  test("other hosts still go through", async () => {
    await fetch("http://127.0.0.1:1/not-a-provider");
    expect(network).toEqual(["http://127.0.0.1:1/not-a-provider"]);
    expect(errors).toEqual([]);
  });
});

test("the guard is a no-op in production and without MCH_TEST", () => {
  const before = globalThis.fetch;
  for (const off of [{ MCH_TEST: "1", NODE_ENV: "production" }, { NODE_ENV: "development" }, { MCH_TEST: "0", NODE_ENV: "test" }]) {
    const uninstall = installTestFetchGuard({ env: off as NodeJS.ProcessEnv });
    expect(globalThis.fetch).toBe(before);
    uninstall();
  }
});

test("the session usage measurement connection guard blocks provider sockets", () => {
  const original = globalThis.WebSocket;
  const reached: string[] = [];
  class FakeSocket {
    constructor(url: string | URL) { reached.push(String(url)); }
  }
  const fake = FakeSocket as unknown as typeof WebSocket;
  const directory = mkdtempSync(join(tmpdir(), "mch-guard-socket-"));
  const blockedLog = join(directory, "blocked.log");
  globalThis.WebSocket = fake;
  const uninstall = installTestFetchGuard({env: TEST_ENV, blockedLog});
  try {
    expect(() => new WebSocket("wss://api.openai.com/v1/realtime?private=value")).toThrow(GUARD_MESSAGE);
    expect(reached).toEqual([]);
    const log = readFileSync(blockedLog, "utf8");
    expect(log).toContain("wss://api.openai.com/v1/realtime");
    expect(log).not.toContain("private=value");
    new WebSocket("ws://127.0.0.1:1234");
    expect(reached).toEqual(["ws://127.0.0.1:1234"]);
    uninstall();
    expect(globalThis.WebSocket).toBe(fake);
    const off = installTestFetchGuard({env:{MCH_TEST:"1",NODE_ENV:"production"}});
    expect(globalThis.WebSocket).toBe(fake);
    off();
  } finally {
    uninstall();
    globalThis.WebSocket = original;
    rmSync(directory,{recursive:true,force:true});
  }
});
