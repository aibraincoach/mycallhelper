import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW } from "./no-paid-calls";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { POST as startRoute } from "../app/api/transcription/start/route";
import {
  guardPaidRoute,
  PAID_ROUTE_HOURLY_CEILING,
  resetPaidRouteBucketsForTests,
  type BreakerKind,
} from "../lib/server/deploy-gate/paid-route-guard";
import { mintSessionToken, SESSION_HEADER } from "../lib/server/deploy-gate/session-token";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { resetAlarmsForTests } from "../lib/server/scam-check/alarm";
import { handleCheckRequest } from "../lib/server/scam-check/check-route";
import type { CheckProvider } from "../lib/server/scam-check/check-with-fallback";
import { handleSummaryRequest } from "../lib/server/scam-check/summary-route";
import { SHOW_EVERYTHING_SAID, SUMMARY_FAILED } from "../lib/summary/display";

// Slice 37 Part A: the hourly ceilings set against the OpenAI budget. Each
// ceiling is driven through its real route code (gate, then handler) with every
// provider stubbed: no OpenAI, Fireworks, Astra or Resend call is ever made.
// Then the browser is shown the exact response the server gives at the ceiling,
// to confirm it lands on a path the app already has.

// "Start listening" needs a microphone; launch options can only be set per file.
test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_ALLOW] } });

const SECRET = "playwright-test-session-secret";
const BASE = "http://127.0.0.1:3110";
const HOST = "127.0.0.1:3110";
const HOUR = Date.UTC(2026, 11, 18, 10, 0, 0);

let ipSeq = 0;
const freshIp = () => `198.51.100.${(ipSeq = (ipSeq % 250) + 1)}`;

let previousSessionSecret: string | undefined;
test.beforeEach(() => {
  previousSessionSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = SECRET;
  process.env.HELPER_EMAIL_ENABLED = "on";
  process.env.RESEND_API_KEY = "test-key";
  resetPaidRouteBucketsForTests();
  resetHelperEmailCapsForTests();
  resetAlarmsForTests();
});
test.afterEach(() => {
  if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = previousSessionSecret;
});

function paidRequest(path: string, body: string, at: number): Request {
  return new Request(`${BASE}/api/${path}`, {
    method: "POST",
    headers: {
      host: HOST,
      origin: BASE,
      "content-type": "application/json",
      "x-forwarded-for": freshIp(),
      [SESSION_HEADER]: mintSessionToken(at, SECRET).token,
    },
    body,
  });
}

/** Run `fn` with Date.now fixed to `at` (the secret and email routes read the clock themselves). */
async function at<T>(when: number, fn: () => Promise<T>): Promise<T> {
  const real = Date.now;
  Date.now = () => when;
  try {
    return await fn();
  } finally {
    Date.now = real;
  }
}

/** Capture console output (log and error) during `fn`. */
async function captureConsole<T>(fn: () => Promise<T>): Promise<{ value: T; lines: string[] }> {
  const lines: string[] = [];
  const log = console.log;
  const error = console.error;
  console.log = (line: unknown) => lines.push(String(line));
  console.error = (line: unknown) => lines.push(String(line));
  try {
    return { value: await fn(), lines };
  } finally {
    console.log = log;
    console.error = error;
  }
}

const nexusOk: CheckProvider = async () => ({
  ok: true,
  raw: "",
  latencyMs: 1,
  attempt: 1,
  result: { level: "careful", notes: ["Says he is from the bank."], reasons: [], highlight_note_index: null },
});
const nexusDown: CheckProvider = async () => ({ ok: false, raw: "", latencyMs: 1, attempt: 1, error: "HTTP 500" });

type Route = { kind: BreakerKind; provider: () => number; call: (when: number, i: number) => Promise<Response> };

/** Each paid route as app/api/<route>/route.ts runs it, with its provider stubbed and counted. */
function routes(): Route[] {
  let check = 0;
  let astra = 0;
  let summary = 0;
  let secret = 0;
  let email = 0;
  const gateThen = (path: string, kind: "check" | "summary" | "helper_email", body: string, when: number, handler: (req: Request, clientKey: string) => Promise<Response>) => {
    const req = paidRequest(path, body, when);
    const gate = guardPaidRoute(req, kind, { now: () => when });
    return gate.ok ? handler(req, gate.clientKey) : Promise.resolve(gate.response);
  };
  return [
    {
      kind: "check",
      provider: () => check,
      call: (when, i) =>
        gateThen("check", "check", JSON.stringify({ text: "Hello, this is the bank.", lastLevel: "ok", seq: i }), when, (req) =>
          handleCheckRequest(req, {
            now: () => when,
            log: () => {},
            providers: {
              nexus: async (input) => {
                check += 1;
                return nexusOk(input);
              },
              astra: async () => {
                throw new Error("Astra must not be called when Nexus answers");
              },
            },
          }),
        ),
    },
    {
      kind: "check_astra",
      provider: () => astra,
      call: (when, i) =>
        gateThen("check", "check", JSON.stringify({ text: "Hello, this is the bank.", lastLevel: "ok", seq: i }), when, (req) =>
          handleCheckRequest(req, {
            now: () => when,
            log: () => {},
            providers: {
              nexus: nexusDown,
              astra: async (input) => {
                astra += 1;
                return nexusOk(input);
              },
            },
          }),
        ),
    },
    {
      kind: "summary",
      provider: () => summary,
      call: (when) =>
        gateThen("summary", "summary", JSON.stringify({ text: "Hello, this is the bank." }), when, (req) =>
          handleSummaryRequest(req, {
            now: () => when,
            log: () => {},
            summarize: async () => {
              summary += 1;
              return { ok: true, raw: "", latencyMs: 1, attempt: 1, result: { title: "t", about: [], verdict: "ok", reasons: [], todo: [] } } as never;
            },
          }),
        ),
    },
    {
      kind: "transcription_secret",
      provider: () => secret,
      call: (when) =>
        at(when, async () => {
          const realFetch = globalThis.fetch;
          const realKey = process.env.OPENAI_API_KEY;
          process.env.OPENAI_API_KEY = "stub-not-a-key";
          globalThis.fetch = (async (url) => {
            if (String(url).endsWith("/calls")) return new Response("v=0 answer", {status:201, headers:{Location:"/v1/realtime/calls/rtc_test"}});
            secret += 1;
            return new Response(JSON.stringify({ value: "stub-secret", expires_at: 0 }), { status: 200 });
          }) as typeof fetch;
          try {
            return await startRoute(paidRequest("transcription/start", JSON.stringify({sdp:"v=0 test"}), when));
          } finally {
            globalThis.fetch = realFetch;
            if (realKey === undefined) delete process.env.OPENAI_API_KEY;
            else process.env.OPENAI_API_KEY = realKey;
          }
        }),
    },
    {
      kind: "helper_email",
      provider: () => email,
      call: (when, i) =>
        at(when, () =>
          gateThen(
            "helper-email",
            "helper_email",
            JSON.stringify({
              callId: `call-${when}-c${i}`,
              trigger: "stop",
              demo: false,
              helper: { name: "Sarah", email: `p${i}@resend.dev` },
              call: { startTime: new Date(when - 60_000).toISOString(), verdict: "stop", reasons: [{ quote: "gift cards", why: "Scam pattern." }] },
              timeZone: "UTC",
            }),
            when,
            (req, clientKey) =>
              handleHelperEmailRequest(req, clientKey, {
                log: () => {},
                fetchImpl: (async () => {
                  email += 1;
                  return new Response(JSON.stringify({ id: "stub" }), { status: 200 });
                }) as typeof fetch,
              }),
          ),
        ),
    },
  ];
}

test.describe("the ceilings as built", () => {
  test("the table: per hour, per server instance", () => {
    expect(PAID_ROUTE_HOURLY_CEILING).toEqual({
      check_astra: 400,
      check: 1200,
      summary_astra: 60,
      summary: 60,
      transcription_secret: 60,
      helper_email: 60,
      helper_invite: 60,
      helper_confirm: 60,
      helper_status: 600,
    });
  });

  for (const kind of ["check_astra", "check", "summary", "transcription_secret", "helper_email"] as const) {
    test(`${kind}: the call at the ceiling goes through, the next is refused without reaching the provider, one alarm, and the next hour starts again`, async () => {
      const r = routes().find((x) => x.kind === kind)!;
      const ceiling = PAID_ROUTE_HOURLY_CEILING[r.kind];
      const { lines } = await captureConsole(async () => {
        for (let i = 0; i < ceiling; i += 1) {
          const res = await r.call(HOUR + i, i);
          expect(res.status, `call ${i + 1} of ${ceiling}`).toBe(200);
        }
        expect(r.provider()).toBe(ceiling);
        // One past the ceiling, later in the same hour: refused, provider not reached.
        const over = await r.call(HOUR + 3_000_000, ceiling);
        expect(over.status).toBe(503);
        expect(r.provider()).toBe(ceiling);
        // The clock hour turns: the count starts again.
        const next = await r.call(HOUR + 3_600_000, ceiling + 1);
        expect(next.status).toBe(200);
        expect(r.provider()).toBe(ceiling + 1);
      });
      expect(lines.filter((l) => l.includes('"ALARM"') && l.includes(`"breaker_${r.kind}"`))).toHaveLength(1);
      expect(lines.some((l) => l.includes(`"route":"${r.kind}"`) && l.includes('"reason":"hourly_ceiling"'))).toBe(true);
    });
  }
});

test.describe("check_astra", () => {
  async function fillAstra(): Promise<void> {
    const { takeProviderCall } = await import("../lib/server/deploy-gate/paid-route-guard");
    for (let i = 0; i < PAID_ROUTE_HOURLY_CEILING.check_astra; i += 1) expect(takeProviderCall("check_astra", HOUR + i)).toBe(true);
  }

  test("at the ceiling a Nexus-answered check still returns its level; a Nexus-failed check returns the both-failed answer and Astra's stub is never called", async () => {
    await fillAstra();
    let astraCalls = 0;
    const astra: CheckProvider = async () => {
      astraCalls += 1;
      return nexusOk({ text: "", lastLevel: "ok" });
    };
    const req = (seq: number) =>
      new Request(`${BASE}/api/check`, {
        method: "POST",
        headers: { host: HOST, origin: BASE, "content-type": "application/json" },
        body: JSON.stringify({ text: "Hello, this is the bank.", lastLevel: "ok", seq }),
      });
    const logs: Array<{ status: string; provider: string | null }> = [];
    const when = HOUR + 1_000_000;
    const { value } = await captureConsole(async () => {
      const answered = await handleCheckRequest(req(1), { now: () => when, log: (e) => logs.push(e), providers: { nexus: nexusOk, astra } });
      const failed = await handleCheckRequest(req(2), { now: () => when, log: (e) => logs.push(e), providers: { nexus: nexusDown, astra } });
      return { answered, failed };
    });
    expect(value.answered.status).toBe(200);
    expect(await value.answered.json()).toMatchObject({ ok: true, seq: 1, level: "careful" });
    // Exactly what the route gives when both providers are down (the §4.8 d signal).
    expect(value.failed.status).toBe(503);
    expect(await value.failed.json()).toEqual({ ok: false, seq: 2, error: "service_unavailable" });
    expect(astraCalls).toBe(0);
    expect(logs.map((l) => l.status)).toEqual(["ok", "error"]);
  });

  test("the gate's forced Astra run takes the same ceiling", async () => {
    const { checkWithFallback } = await import("../lib/server/scam-check/check-with-fallback");
    await fillAstra();
    let astraCalls = 0;
    const r = await captureConsole(() =>
      checkWithFallback({
        text: "x",
        lastLevel: "ok",
        seq: 1,
        forced: "astra",
        now: () => HOUR + 5,
        providers: {
          nexus: nexusOk,
          astra: async (input) => {
            astraCalls += 1;
            return nexusOk(input);
          },
        },
      }),
    );
    expect(r.value.ok).toBe(false);
    expect(astraCalls).toBe(0);
  });
});

// ---- What a visitor sees at each ceiling: the paths the app already has. ----

/** The exact status and body a route returns once its ceiling is reached. */
async function atCeiling(kind: "transcription_secret" | "summary" | "check_astra"): Promise<{ status: number; body: string }> {
  resetPaidRouteBucketsForTests();
  const r = routes().find((x) => x.kind === kind)!;
  const res = await captureConsole(async () => {
    for (let i = 0; i < PAID_ROUTE_HOURLY_CEILING[kind]; i += 1) await r.call(HOUR + i, i);
    return r.call(HOUR + 10, 9999);
  });
  const out = { status: res.value.status, body: await res.value.text() };
  expect(out.status).toBe(503);
  resetPaidRouteBucketsForTests();
  return out;
}

test.describe("what a visitor sees", () => {
  test.use({ allowedConsoleErrors: [/503|Service Unavailable/] });

  async function refuseSessions(page: Page) {
    const busy = await atCeiling("transcription_secret");
    await page.route("https://api.openai.com/**", (r) => r.abort());
    await page.route("https://api.fireworks.ai/**", (r) => r.abort());
    await page.route("**/api/transcription/start", (r) => r.fulfill({ status: busy.status, contentType: "application/json", body: busy.body }));
    await page.route("**/api/check", (r) => r.abort());
  }

  test("session ceiling, Start listening: the connecting failed card", async ({ page }) => {
    // The fake-device launcher may report permission already granted. This
    // case exercises the first-time microphone question explicitly.
    await page.addInitScript(() => {
      const query = navigator.permissions.query.bind(navigator.permissions);
      Object.defineProperty(navigator.permissions, "query", {
        configurable: true,
        value: (descriptor: PermissionDescriptor) => descriptor.name === "microphone"
          ? Promise.resolve({ state: "prompt" }) : query(descriptor),
      });
    });
    await refuseSessions(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByRole("button", { name: "Start listening" }).click();
    await page.getByRole("button", { name: "Allow the microphone" }).click();
    const failed = page.getByTestId("listen-connect-failed");
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed.getByRole("heading")).toHaveText("I can't start listening right now");
    await expect(failed).toContainText("A lot of people are using My Call Helper at the moment.");
    await expect(page.getByTestId("connect-try-again")).toBeVisible();
  });

  test("session ceiling, the sample call: the existing problem page", async ({ page }) => {
    await refuseSessions(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByTestId("try-sample-call").click({ timeout: 60_000 });
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("problem-d").getByRole("heading")).toHaveText("I can't start the practice call right now");
    await expect(page.getByTestId("problem-d")).toContainText("A lot of people are using My Call Helper at the moment. Please try again later.");
  });

  test("Astra ceiling mid-call: the listening problem shows and clears; notes kept and keep arriving; a STOP on screen stays", async ({ page }) => {
    const refused = await atCeiling("check_astra");
    let nexusDown = false;
    const sent: string[] = [];
    await routeChecks(page, sampleReply);
    await page.route("**/api/check", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
      sent.push(body.text);
      if (nexusDown) {
        // The route's real answer at the Astra ceiling, with this request's seq.
        await route.fulfill({ status: refused.status, contentType: "application/json", body: refused.body.replace(/"seq":\d+/, `"seq":${body.seq}`) });
        return;
      }
      await route.fallback();
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("note")).toHaveCount(2);

    // Nexus fails and Astra is at its ceiling: §4.8 d; the warning and its notes stay.
    nexusDown = true;
    await say(page, SAMPLE_LINES[2]);
    // Issue 189: during Be careful the card waits for calm (PR 138); the pill carries the problem.
    const pill = page.getByTestId("listening-pill");
    await expect(pill).toHaveAttribute("data-problem", "d", { timeout: 10_000 });
    await expect(page.getByTestId("problem-d")).toHaveCount(0);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(page.getByTestId("note")).toHaveCount(2);

    // Nexus answers again: d clears itself, notes keep arriving, STOP shows.
    nexusDown = false;
    await say(page, SAMPLE_LINES[3]);
    await say(page, SAMPLE_LINES[4]);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("problem-d")).toHaveCount(0);
    await expect(pill).not.toHaveAttribute("data-problem", /.+/);
    await expect(page.getByTestId("note")).toHaveCount(5);

    // At the ceiling again with STOP showing: nothing displaces it.
    nexusDown = true;
    const before = sent.length;
    await say(page, "Are you still there? Read me the code.");
    await page.waitForTimeout(3_000); // longer than the check interval
    const stop = page.getByTestId("status-stop");
    await expect(stop).toBeVisible();
    await expect(stop.locator(".stop-word")).toBeVisible();
    await expect(stop.locator(".stop-line").first()).toHaveText(/Hang up/);
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await expect(page.getByTestId("stop-call")).toHaveAttribute("href", `tel:${SARAH.phone.replace(/[^+\d]/g, "")}`);
    await expect(page.getByTestId("false-alarm")).toBeVisible();
    await expect(page.getByTestId("problem-d")).toHaveCount(0);
    await expect(page.getByTestId("note")).toHaveCount(5);
    // The check does not run at STOP, so the ceiling cannot reach the screen.
    expect(sent.length).toBe(before);
  });

  test("summary ceiling: the existing failed-summary card with the saved words", async ({ page }) => {
    const busy = await atCeiling("summary");
    await page.route("**/api/summary", (r) => r.fulfill({ status: busy.status, contentType: "application/json", body: busy.body }));
    const words = "Hi, this is Kevin from the phone company. Read me the code we just texted you.";
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (fullText) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall({
        id: "ceiling-summary",
        startTime: new Date().toISOString(),
        length: 90,
        title: "",
        about: [],
        notes: ["Asks me to read him the code he texted."],
        verdict: "stop",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
        fullText,
      });
    }, words);
    await page.goto(`${APP}call?id=ceiling-summary&writing=1`);
    await expect(page.getByTestId("summary-failed")).toHaveText(SUMMARY_FAILED, { timeout: 15_000 });
    const show = page.getByTestId("show-everything-said");
    await expect(show).toHaveText(SHOW_EVERYTHING_SAID);
    await show.click();
    await expect(page.getByTestId("saved-full-text")).toContainText(words.slice(0, 40));
  });
});
