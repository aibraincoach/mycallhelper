// Issue 173: the test server must never reach a paid provider.
//
// Under the Playwright test server (MCH_TEST=1, set by playwright.config.ts) every
// server-side fetch to a provider host fails loudly: it logs with console.error,
// records the call in the run's guard log (checked by tests/paid-call-guard-teardown.ts,
// which fails the run), and throws before any network request is made.
//
// Installed for every server route by instrumentation.ts. A no-op in production and
// whenever MCH_TEST is not "1": the real fetch is left untouched.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Paid provider hosts: OpenAI (Astra, realtime secrets), Fireworks (Nexus), Resend (helper email). */
export const PAID_HOSTS = ["api.openai.com", "api.fireworks.ai", "api.resend.com"] as const;

export const GUARD_MESSAGE = "issue 173: paid provider call blocked under the test server";

export function testGuardActive(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.MCH_TEST === "1" && env.NODE_ENV !== "production";
}

/** The run's guard files, shared by the test server and the Playwright runner. */
export function guardFiles(runId: string): { dir: string; installed: string; blocked: string } {
  const dir = path.join(os.tmpdir(), "mch-test-guard");
  return { dir, installed: path.join(dir, `${runId}-installed`), blocked: path.join(dir, `${runId}-blocked.log`) };
}

function urlOf(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export function isPaidHost(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return PAID_HOSTS.some((paid) => host === paid);
}

type Guarded = typeof fetch & { __mchPaidCallGuard?: true };

/**
 * Wrap globalThis.fetch and WebSocket so paid hosts throw. Returns an uninstall function.
 * `blockedLog`: append each blocked call to this file (the test server passes the run's log).
 */
export function installTestFetchGuard(options: { blockedLog?: string; env?: NodeJS.ProcessEnv } = {}): () => void {
  if (!testGuardActive(options.env)) return () => {};
  const current = globalThis.fetch as Guarded;
  if (current.__mchPaidCallGuard) return () => {};
  const block = (url: string, method: string): never => {
    const { origin, pathname } = new URL(url);
    const line = `${GUARD_MESSAGE}: ${method} ${origin}${pathname}`;
    console.error(line);
    if (options.blockedLog) {
      try {
        mkdirSync(path.dirname(options.blockedLog), { recursive: true });
        appendFileSync(options.blockedLog, `${new Date().toISOString()} ${line}\n`);
      } catch {
        // The throw below still fails the call.
      }
    }
    throw new Error(line);
  };
  const guarded: Guarded = async (input, init) => {
    const url = urlOf(input);
    if (isPaidHost(url)) block(url, (init?.method ?? "GET").toUpperCase());
    return current(input, init);
  };
  const socket = globalThis.WebSocket;
  const guardedSocket = typeof socket === "function" ? new Proxy(socket, {
    construct(target, args, newTarget) {
      const url = String(args[0]);
      if (isPaidHost(url)) block(url, "WEBSOCKET");
      return Reflect.construct(target, args, newTarget);
    },
  }) : undefined;

  guarded.__mchPaidCallGuard = true;
  globalThis.fetch = guarded;
  if (guardedSocket) globalThis.WebSocket = guardedSocket;
  return () => {
    if (globalThis.fetch === guarded) globalThis.fetch = current;
    if (guardedSocket && globalThis.WebSocket === guardedSocket) globalThis.WebSocket = socket;
  };
}

/** For instrumentation.ts: install with the run's guard log and mark the server as guarded. */
export function installTestFetchGuardForServer(): void {
  if (!testGuardActive()) return;
  const runId = process.env.MCH_TEST_RUN_ID;
  const files = runId ? guardFiles(runId) : undefined;
  installTestFetchGuard({ blockedLog: files?.blocked });
  if (files) {
    mkdirSync(files.dir, { recursive: true });
    writeFileSync(files.installed, `${process.pid}\n`);
  }
}
