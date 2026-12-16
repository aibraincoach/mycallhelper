// The in-call check with its fallback (#21, slice 07 wave B).
//
// Order: Nexus `auto` first. On a 429 (the usage cap) or a timeout, fall back
// to gpt-6.3-astra. Any other failure does not fall back: the caller reports
// the problem (§4.8 d). If both fail, ok is false.
//
// SERVER ONLY. The providers are injected so tests can stub them; the default
// providers call lib/server/scam-check/service.ts (the real APIs).

import { raiseAlarm } from "./alarm";
import type { Reason } from "./contracts";
import { runCheck, type CallOutcome, type Provider } from "./service";
import type { Level } from "./rules";

if (typeof window !== "undefined") {
  throw new Error("lib/server/scam-check/check-with-fallback.ts is server-only.");
}

/** How long Nexus gets before the check falls back to Astra. */
export const NEXUS_TIMEOUT_MS = 6000;
/** How long Astra gets as the fallback. */
export const ASTRA_TIMEOUT_MS = 15000;

export type CheckRequest = { text: string; lastLevel: Level; timeoutMs?: number };

export type CheckProvider = (input: CheckRequest) => Promise<CallOutcome<unknown>>;

export type CheckProviders = {
  nexus: CheckProvider;
  astra: CheckProvider;
};

export type FallbackInput = {
  text: string;
  lastLevel: Level;
  /** Monotonic sequence number of this check (for ordering replies). */
  seq: number;
  providers?: CheckProviders;
  timeoutMs?: number;
  /** Gate only: run one provider alone ("nexus-auto" = no fallback, "astra" = skip Nexus). */
  forced?: "nexus-auto" | "astra";
};

export type FallbackResult = {
  ok: boolean;
  level?: Level;
  notes?: string[];
  reasons?: Reason[];
  highlight?: number | null;
  /** The provider that answered, or the last one tried. */
  provider: Provider | null;
  servedModel?: string;
  /** Total latency of this check, including any fallback. */
  latencyMs: number;
  fellBack: boolean;
  seq: number;
  error?: string;
  nexusStatus?: "ok" | "rate_limited" | "timeout" | "error" | "skipped";
};

const defaultProviders: CheckProviders = {
  nexus: (input) => runCheck({ provider: "nexus-auto", ...input }),
  astra: (input) => runCheck({ provider: "astra", ...input }),
};

function classify(error: string | undefined): "rate_limited" | "timeout" | "error" {
  if (error && /HTTP 429\b/.test(error)) return "rate_limited";
  if (error && /^timeout\b/.test(error)) return "timeout";
  return "error";
}

function shape(
  outcome: CallOutcome<unknown>,
  provider: Provider,
  fellBack: boolean,
  seq: number,
  started: number,
  nexusStatus?: FallbackResult["nexusStatus"],
): FallbackResult {
  const latencyMs = Math.round(performance.now() - started);
  const result = outcome.ok ? (outcome.result as { level: Level; notes: string[]; reasons: Reason[]; highlight_note_index: number | null }) : undefined;
  return {
    ok: outcome.ok,
    level: result?.level,
    notes: result?.notes,
    reasons: result?.reasons,
    highlight: result?.highlight_note_index ?? undefined,
    provider,
    servedModel: outcome.servedModel,
    latencyMs,
    fellBack,
    seq,
    error: outcome.ok ? undefined : outcome.error ?? "check failed",
    nexusStatus,
  };
}

export async function checkWithFallback(input: FallbackInput): Promise<FallbackResult> {
  const providers = input.providers ?? defaultProviders;
  const timeoutMs = input.timeoutMs ?? NEXUS_TIMEOUT_MS;
  const started = performance.now();
  const request: CheckRequest = { text: input.text, lastLevel: input.lastLevel, timeoutMs };

  if (input.forced === "astra") {
    const astra = await providers.astra({ ...request, timeoutMs: ASTRA_TIMEOUT_MS });
    return shape(astra, "astra", false, input.seq, started, "skipped");
  }

  const nexus = await providers.nexus(request);
  if (nexus.ok) return shape(nexus, "nexus-auto", false, input.seq, started, "ok");

  const nexusStatus = classify(nexus.error);
  if (nexusStatus === "rate_limited") raiseAlarm({ kind: "nexus_429" });

  const shouldFallBack = input.forced !== "nexus-auto" && (nexusStatus === "rate_limited" || nexusStatus === "timeout");
  if (!shouldFallBack) return shape(nexus, "nexus-auto", false, input.seq, started, nexusStatus);

  const astra = await providers.astra({ ...request, timeoutMs: ASTRA_TIMEOUT_MS });
  if (astra.ok) return shape(astra, "astra", true, input.seq, started, nexusStatus);
  return shape(astra, "astra", true, input.seq, started, nexusStatus);
}
