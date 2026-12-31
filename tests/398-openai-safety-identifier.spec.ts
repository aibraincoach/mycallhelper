import { createHmac } from "node:crypto";
import { expect, test } from "./fixtures";
import { POST as start } from "../app/api/transcription/start/route";
import { POST as check } from "../app/api/check/route";
import { POST as summary } from "../app/api/summary/route";
import { mintSessionToken } from "../lib/server/deploy-gate/session-token";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { MCH_TEST_BASE, MCH_TEST_HOST_HEADER } from "./test-server";
import { mintTranscriptionSecret } from "../lib/server/realtime-secret";
import { runCheck, runSummary } from "../lib/server/scam-check/service";
import { checkWithFallback } from "../lib/server/scam-check/check-with-fallback";
import { summaryWithFallback } from "../lib/server/scam-check/summary-with-fallback";
import { waitForHydration } from "./helpers";

test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 401/] });

const nonce = "12345678-abcd-4abc-8abc-123456789abc";
const secretKey = "398-test-session-secret";
const derive = (kind: string, value: string) =>
  createHmac("sha256", secretKey).update(`mch-openai-safety-${kind}:v1:${value}`).digest("hex");

test("all three routes send the same derived safety identifier", async () => {
  const keys = ["SESSION_SECRET", "OPENAI_API_KEY", "NEXUS_API_KEY", "SUMMARY_PROVIDER"];
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const realFetch = globalThis.fetch;
  let nexusSucceeds = false;
  const captured: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  globalThis.fetch = async (url, init) => {
    const address = String(url);
    if (address.endsWith("/calls")) return new Response("v=0 answer", {status:201, headers:{Location:"/v1/realtime/calls/rtc_test"}});
    captured.push({ url: address, headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    if (address === "https://api.openai.com/v1/realtime/client_secrets") return Response.json({ value: "stub-secret", expires_at: 0 });
    if (address === "https://api.fireworks.ai/inference/v1/chat/completions") {
      if (!nexusSucceeds) return new Response("unavailable", { status: 500 });
      const result = JSON.parse(String(init?.body)).messages[1].content.includes("last_level")
        ? { level: "ok", notes: ["Says hello."], reasons: [], highlight_note_index: null }
        : { title: "Call", about: ["A call."], verdict: "ok", reasons: [], todo: [] };
      return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
    }
    if (address === "https://api.openai.com/v1/responses") return Response.json({ output_text: JSON.stringify(JSON.parse(String(init?.body)).text.format.name === "scam_check" ? { level: "ok", notes: ["Says hello."], reasons: [], highlight_note_index: null } : { title: "Call", about: ["A call."], verdict: "ok", reasons: [], todo: [] }) });
    throw new Error("Unexpected provider URL");
  };
  try {
    process.env.SESSION_SECRET = secretKey;
    process.env.OPENAI_API_KEY = "stub";
    process.env.NEXUS_API_KEY = "stub";
    process.env.SUMMARY_PROVIDER = "nexus";
    const first = mintSessionToken();
    const second = mintSessionToken();
    for (const [value, pass, expected] of [
      [nonce.toUpperCase(), first, derive("session", nonce)],
      [nonce, second, derive("session", nonce)],
      ["12345678-abcd-4abc-8abc-123456789abd", first, derive("session", "12345678-abcd-4abc-8abc-123456789abd")],
      ["192.0.2.1", first, derive("pass", first.id)],
      ["a".repeat(129), first, derive("pass", first.id)],
      ["12345678-abcd-1abc-8abc-123456789abc", first, derive("pass", first.id)],
      ["invalid@example.com", first, derive("pass", first.id)],
      ["", second, derive("pass", second.id)],
    ] as const) {
      resetPaidRouteBucketsForTests();
      captured.length = 0;
      for (const [path, route, body] of [
        ["transcription/start", start, {sdp:"v=0 test"}],
        ["check", check, { text: "Hello", lastLevel: "ok", seq: 1 }],
        ["summary", summary, { text: "Hello" }],
      ] as const) {
        const response = await route(new Request(`${MCH_TEST_BASE}/api/${path}`, {
          method: "POST",
          headers: { host: MCH_TEST_HOST_HEADER, origin: MCH_TEST_BASE, "content-type": "application/json", "x-mch-session": pass.token, "x-mch-safety-session": value, "OpenAI-Safety-Identifier": "untrusted" },
          body: JSON.stringify(body),
        }));
        expect(response.status).toBe(200);
        const responseBody = await response.text();
        expect(responseBody).not.toContain(expected);
        expect(responseBody).not.toContain(nonce);
        if (path === "transcription/start") expect(JSON.parse(responseBody)).toEqual({ sdp: "v=0 answer", pass: expect.any(String) });
      }
      const realtime = captured.find(c => c.url.endsWith("client_secrets"))!;
      expect.soft(realtime.headers.get("OpenAI-Safety-Identifier")).toBe(expected);
      expect(realtime.body).toEqual({
        expires_after: { anchor: "created_at", seconds: 60 },
        session: { type: "transcription", audio: { input: { transcription: { model: "gpt-live-transcribe" } } } },
      });
      for (const request of captured) {
        const wire = JSON.stringify({ body: request.body, headers: Array.from(request.headers) });
        expect(wire).not.toContain(nonce);
        expect(wire).not.toContain(pass.token);
        expect(wire).not.toContain("untrusted");
      }
      const responses = captured.filter(c => c.url.endsWith("/responses"));
      expect(responses).toHaveLength(2);
      for (const response of responses) {
        expect.soft(response.body.safety_identifier).toBe(expected);
        expect(response.body.store).toBe(false);
      }
      for (const request of captured.filter(c => c.url.includes("fireworks"))) {
        expect(JSON.stringify(request.body)).not.toContain(expected);
        expect(request.headers.has("OpenAI-Safety-Identifier")).toBe(false);
      }
    }
    const nexusBefore = captured.filter(c => c.url.includes("fireworks")).map(c => c.body);
    nexusSucceeds = true;
    captured.length = 0;
    for (const [route, body] of [
      [check, { text: "Hello", lastLevel: "ok", seq: 1 }],
      [summary, { text: "Hello" }],
    ] as const) {
      const res = await route(new Request(MCH_TEST_BASE, {
        method: "POST",
        headers: { host: MCH_TEST_HOST_HEADER, origin: MCH_TEST_BASE, "x-mch-session": first.token, "x-mch-safety-session": nonce },
        body: JSON.stringify(body),
      }));
      expect(res.status).toBe(200);
      const result = await res.json();
      if (route === check) expect(result).toMatchObject({ ok: true, provider: "nexus-auto", fellBack: false });
      else expect(result).toMatchObject({ ok: true, title: "Call", verdict: "ok" });
    }
    expect(captured).toHaveLength(2);
    expect(captured.every(c => c.url.includes("fireworks"))).toBe(true);
    expect(captured.map(c => c.body)).toEqual(nexusBefore);
    captured.length = 0;
    for (const route of [start, check, summary]) {
      const refused = await route(new Request(MCH_TEST_BASE, {
        method: "POST",
        headers: { host: MCH_TEST_HOST_HEADER, origin: MCH_TEST_BASE, "x-mch-session": "bad-pass", "x-mch-safety-session": nonce },
      }));
      expect(refused.status).toBe(401);
    }
    expect(captured).toHaveLength(0);
  } finally {
    globalThis.fetch = realFetch;
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    resetPaidRouteBucketsForTests();
  }
});

for (const withoutRandomUUID of [false, true]) {
  test(`page nonce survives retry and changes on reload (randomUUID ${withoutRandomUUID ? "missing" : "available"})`, async ({ page }) => {
    if (withoutRandomUUID) await page.addInitScript(() => {
      Object.defineProperty(crypto, "randomUUID", { value: undefined });
    });
    const seen: (string | undefined)[] = [];
    let passes = 0;
    await page.route("**/api/session", route => route.fulfill({ json: { token: "test-pass-" + ++passes, expiresAt: Date.now() + 600000 } }));
    await page.route(/\/api\/(transcription\/start|check|summary|helper-email)$/, route => {
      seen.push(route.request().headers()["x-mch-safety-session"]);
      expect(route.request().postData()).toBe("{}");
      return route.fulfill({ status: seen.length === 1 ? 401 : 200, json: {} });
    });
    await page.goto("/my-calls");
    await waitForHydration(page);
    const send = async (path: string) => page.evaluate(async path => {
      const sessionFetch = (window as unknown as { __myCallHelperSessionFetch: typeof fetch }).__myCallHelperSessionFetch;
      await sessionFetch(path, { method: "POST", body: "{}" });
    }, path);
    for (const route of ["transcription/start", "check", "summary", "helper-email"]) await send("/api/" + route);
    expect(seen[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(seen.slice(0, 4)).toEqual(Array(4).fill(seen[0]));
    expect(seen[4]).toBeUndefined();
    expect(passes).toBeGreaterThanOrEqual(2);
    const persisted = await page.evaluate(async () => JSON.stringify({
      local: { ...localStorage }, session: { ...sessionStorage }, cookies: document.cookie,
      calls: await (window as unknown as { __myCallHelperDb: { getAllCalls(): Promise<unknown> } }).__myCallHelperDb.getAllCalls(),
    }));
    expect(persisted).not.toContain(seen[0]!);
    await page.reload();
    await waitForHydration(page);
    await send("/api/check");
    expect(seen[5]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(seen[5]).not.toBe(seen[0]);
  });
}

for (const failure of ["missing crypto", "missing methods", "throwing randomUUID", "throwing methods"] as const) {
  test(`paid routes still answer with ${failure}`, async ({ page }) => {
    await page.addInitScript(failure => {
      const fail = () => { throw new Error("crypto unavailable"); };
      if (failure === "missing crypto") {
        Object.defineProperty(window, "crypto", { value: undefined });
      } else {
        Object.defineProperty(crypto, "randomUUID", {
          value: failure === "missing methods" ? undefined : fail,
        });
        if (failure !== "throwing randomUUID") {
          Object.defineProperty(crypto, "getRandomValues", {
            value: failure === "missing methods" ? undefined : fail,
          });
        }
      }
    }, failure);
    const seen: (string | undefined)[] = [];
    await page.route("**/api/session", route => route.fulfill({
      json: { token: "test-pass", expiresAt: Date.now() + 600000 },
    }));
    await page.route(/\/api\/(transcription\/start|check|summary)$/, route => {
      seen.push(route.request().headers()["x-mch-safety-session"]);
      expect(route.request().headers()["x-mch-session"]).toBe("test-pass");
      return route.fulfill({ json: { ok: true } });
    });
    await page.goto("/my-calls");
    await waitForHydration(page);
    for (const path of ["transcription/start", "check", "summary"]) {
      const result = await page.evaluate(async path => {
        const sessionFetch = (window as unknown as { __myCallHelperSessionFetch: typeof fetch }).__myCallHelperSessionFetch;
        const response = await sessionFetch("/api/" + path, { method: "POST", body: "{}" });
        return { status: response.status, body: await response.json() };
      }, path);
      expect(result).toEqual({ status: 200, body: { ok: true } });
    }
    if (failure === "throwing randomUUID") {
      expect(seen[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(seen).toEqual(Array(3).fill(seen[0]));
    } else {
      expect(seen).toEqual(Array(3).fill(undefined));
    }
  });
}

test("Astra-only calls redact echoed IDs and legacy direct calls omit them", async () => {
  const realFetch = globalThis.fetch;
  const realKey = process.env.OPENAI_API_KEY;
  const realSessionSecret = process.env.SESSION_SECRET;
  const realNexusKey = process.env.NEXUS_API_KEY;
  const realSummaryProvider = process.env.SUMMARY_PROVIDER;
  const realLog = console.log;
  const realError = console.error;
  const logs: string[] = [];
  const safetyId = derive("session", nonce);
  const seen: (string | null | undefined)[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url) === "https://api.openai.com/v1/realtime/client_secrets") {
      seen.push(new Headers(init?.headers).get("OpenAI-Safety-Identifier"));
    } else if (String(url) === "https://api.openai.com/v1/responses") {
      seen.push(JSON.parse(String(init?.body)).safety_identifier);
    } else if (String(url) === "https://api.fireworks.ai/inference/v1/chat/completions") {
      return new Response("unavailable", { status: 500 });
    } else {
      throw new Error("Unexpected provider URL");
    }
    return new Response("provider refused " + safetyId, { status: 400 });
  };
  try {
    process.env.OPENAI_API_KEY = "stub";
    resetPaidRouteBucketsForTests();
    await expect(mintTranscriptionSecret("en", safetyId)).rejects.toThrow("client_secrets HTTP 400: provider refused [redacted]");
    const checkOutcome = await checkWithFallback({ text: "Hello", lastLevel: "ok", seq: 1, forced: "astra", safetyId });
    const summaryOutcome = await summaryWithFallback({ text: "Hello", primary: "astra", safetyId });
    for (const outcome of [checkOutcome, summaryOutcome]) {
      expect(outcome.ok).toBe(false);
      expect(outcome.error).toBe("OpenAI HTTP 400: provider refused [redacted]");
    }
    await expect(mintTranscriptionSecret()).rejects.toThrow("HTTP 400");
    await runCheck({ provider: "astra", text: "Hello", lastLevel: "ok" });
    await runSummary({ provider: "astra", text: "Hello" });
    expect(seen).toEqual([safetyId, safetyId, safetyId, null, undefined, undefined]);
    process.env.SESSION_SECRET = secretKey;
    process.env.NEXUS_API_KEY = "stub";
    process.env.SUMMARY_PROVIDER = "nexus";
    console.log = (...args) => { logs.push(args.join(" ")); };
    console.error = (...args) => { logs.push(args.join(" ")); };
    const pass = mintSessionToken();
    for (const [route, body, status] of [
      [start, {sdp:"v=0 test"}, 502],
      [check, { text: "Hello", lastLevel: "ok", seq: 1 }, 503],
      [summary, { text: "Hello" }, 503],
    ] as const) {
      const res = await route(new Request(MCH_TEST_BASE, {
        method: "POST",
        headers: { host: MCH_TEST_HOST_HEADER, origin: MCH_TEST_BASE, "x-mch-session": pass.token, "x-mch-safety-session": nonce },
        body: JSON.stringify(body),
      }));
      expect(res.status).toBe(status);
      expect(await res.text()).not.toContain(safetyId);
    }
    expect(logs.join("\n")).not.toContain(safetyId);
    expect(logs.join("\n")).not.toContain(nonce);
    expect(logs.join("\n")).not.toContain("provider refused");
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
    console.error = realError;
    for (const [key, value] of Object.entries({ OPENAI_API_KEY: realKey, SESSION_SECRET: realSessionSecret, NEXUS_API_KEY: realNexusKey, SUMMARY_PROVIDER: realSummaryProvider })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetPaidRouteBucketsForTests();
  }
});

test("Help privacy notice is readable on phone and tablet including large type", async ({ page }, testInfo) => {
  const sentence = "I also send OpenAI a random code for each time you open the app, so they can help stop misuse. The code doesn't say who you are.";
  for (const [width, height, textStep] of [[390, 844, 0], [820, 1180, 0], [390, 844, 4]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/my-calls");
    await waitForHydration(page);
    await page.evaluate(step => localStorage.setItem("mch.settings", JSON.stringify({ textStep: step, contrast: "normal" })), textStep);
    await page.goto("/help#recorded");
    await waitForHydration(page);
    await expect(page.locator("html")).toHaveAttribute("data-text-step", String(textStep));
    await page.evaluate(() => document.fonts.ready);
    const notice = page.getByText(/^The sound goes to OpenAI/).filter({ visible: true });
    await expect(notice).toBeVisible();
    const changed = (await notice.textContent())?.includes(sentence);
    await notice.evaluate(element => element.scrollIntoView({ block: "end" }));
    await page.screenshot({ path: testInfo.outputPath(`398-${changed ? "after" : "before"}-help-${width}-${textStep}.png`), fullPage: textStep === 4 });
    expect.soft(await notice.textContent()).toContain(sentence);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
