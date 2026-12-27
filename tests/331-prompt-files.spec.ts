import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import nextConfig from "../next.config";
import { handleCheckRequest } from "../lib/server/scam-check/check-route";
import { runCheck, runSummary, setPromptDirForTests } from "../lib/server/scam-check/service";

// Issue 331: the check and summary prompts are read from disk, never imported.
// They must be pinned into the two functions that read them, and a prompt that
// cannot be read must come back as the existing error result, not a throw.

const ROOT = path.resolve(__dirname, "..");
const PROMPT_GLOB = "./lib/server/scam-check/prompts/*.md";

test("both prompt files exist and are not empty", () => {
  for (const file of ["check.md", "summary.md"]) {
    const text = readFileSync(path.join(ROOT, "lib/server/scam-check/prompts", file), "utf8");
    expect(text.trim().length, file).toBeGreaterThan(0);
  }
});

test("next.config pins the prompts for /api/check and /api/summary", () => {
  const includes = nextConfig.outputFileTracingIncludes;
  expect(includes?.["/api/check"]).toContain(PROMPT_GLOB);
  expect(includes?.["/api/summary"]).toContain(PROMPT_GLOB);
});

async function withMissingPrompt(run: () => Promise<void>): Promise<number> {
  const dir = mkdtempSync(path.join(tmpdir(), "mch-331-"));
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw new Error("fetch should not run when the prompt cannot be read");
  }) as typeof fetch;
  setPromptDirForTests(dir);
  try {
    await run();
    return calls;
  } finally {
    setPromptDirForTests(null);
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a prompt that cannot be read is an error result, not a throw (check)", async () => {
  let outcome: Awaited<ReturnType<typeof runCheck>> | undefined;
  const calls = await withMissingPrompt(async () => {
    outcome = await runCheck({ provider: "nexus-auto", text: "x", lastLevel: "ok" });
  });
  expect(outcome).toMatchObject({ ok: false, attempt: 1 });
  expect(outcome?.error).toMatch(/ENOENT/);
  expect(calls).toBe(0);
});

test("a prompt that cannot be read is an error result, not a throw (summary)", async () => {
  let outcome: Awaited<ReturnType<typeof runSummary>> | undefined;
  const calls = await withMissingPrompt(async () => {
    outcome = await runSummary({ provider: "nexus-auto", text: "x" });
  });
  expect(outcome).toMatchObject({ ok: false, attempt: 1 });
  expect(outcome?.error).toMatch(/ENOENT/);
  expect(calls).toBe(0);
});

test("through the route: a missing prompt is 503 service_unavailable", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "mch-331-route-"));
  setPromptDirForTests(dir);
  try {
    const res = await handleCheckRequest(
      new Request("http://localhost:3100/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json", host: "localhost:3100", origin: "http://localhost:3100" },
        body: JSON.stringify({ text: "x", lastLevel: "ok", seq: 1 }),
      }),
      { log: () => {} },
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, seq: 1, error: "service_unavailable" });
  } finally {
    setPromptDirForTests(null);
    rmSync(dir, { recursive: true, force: true });
  }
});
