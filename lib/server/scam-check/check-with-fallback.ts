import { astraCheckPause, type AstraCheckPause } from "./astra-pause";
import type { AdmissionContext } from "../deploy-gate/admission-context";
import { admitNexus, admitAstra, settleAstra } from "./admission";
// The in-call check with its fallback (#21, slice 07 wave B).
//
// Order: Nexus `auto` first. On ANY Nexus failure (429, 402, timeout, 5xx,
// network error, invalid JSON, contract failure) fall back to gpt-6.3-astra
// (SPEC req 4; PM 02:14Z). A 429 raises `nexus_429`; a 402 raises `nexus_402`
// (#245: its own kind, so a prior 429 never swallows the cap alarm). If both
// fail, ok is false and the caller shows §4.8 d. `forced` pins one provider
// for the ship gate.
//
// SERVER ONLY. The providers are injected so tests can stub them; the default
// providers call lib/server/scam-check/service.ts (the real APIs).
//
// Slice 37: every Astra call (fallback or forced) first takes the `check_astra`
// hourly breaker (lib/server/deploy-gate/paid-route-guard.ts). When it is open
// Astra is skipped: the check returns ok:false, as when both providers are down.

import { takeProviderCall } from "../deploy-gate/paid-route-guard";
import { raiseAlarm } from "./alarm";
import type { Reason } from "./contracts";
import { runCheck, type CallOutcome, type CheckLang, type Provider, type Usage } from "./service";
import type { Level } from "./rules";

if (typeof window !== "undefined") {
  throw new Error("lib/server/scam-check/check-with-fallback.ts is server-only.");
}

/** How long Nexus gets before the check falls back to Astra. */
export const NEXUS_TIMEOUT_MS = 6000;
/** How long Astra gets as the fallback. */
export const ASTRA_TIMEOUT_MS = 15000;

export type CheckRequest = { text: string; lastLevel: Level; timeoutMs?: number; lang?: CheckLang; safetyId?: string };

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
  /** Slice 49 phase (c): the call's language; fr/es append the check language line. */
  lang?: CheckLang;
  safetyId?: string;
  providers?: CheckProviders;
  admission?: AdmissionContext;
  validPass?: boolean;
  pause?: AstraCheckPause;
  timeoutMs?: number;
  /** Gate only: run one provider alone ("nexus-auto" = no fallback, "astra" = skip Nexus). */
  forced?: "nexus-auto" | "astra";
  /** The clock for the `check_astra` breaker (tests). */
  now?: () => number;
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
  usage?: Usage;
  capExceeded?: boolean;
  capTruncated?: boolean;
  /** Total latency of this check, including any fallback. */
  latencyMs: number;
  fellBack: boolean;
  seq: number;
  error?: string;
  nexusStatus?: "ok" | "rate_limited" | "usage_cap" | "timeout" | "error" | "skipped";
};

const defaultProviders: CheckProviders = {
  nexus: (input) => runCheck({ provider: "nexus-auto", ...input }),
  astra: (input) => runCheck({ provider: "astra", ...input }),
};

function classify(error: string | undefined): "rate_limited" | "usage_cap" | "timeout" | "error" {
  if (error && /HTTP 429\b/.test(error)) return "rate_limited";
  // #245: a Nexus usage-cap refusal (402) is a hard cap, not a rate limit.
  if (error && /HTTP 402\b/.test(error)) return "usage_cap";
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
    usage: outcome.usage,
    ...(outcome.capExceeded!==undefined?{capExceeded:outcome.capExceeded}:{}),
    ...(outcome.capTruncated!==undefined?{capTruncated:outcome.capTruncated}:{}),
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
  const request: CheckRequest = { text: input.text, lastLevel: input.lastLevel, timeoutMs, lang: input.lang };

  const now = input.now ?? Date.now;

  const astra = async (fellBack: boolean, nexusStatus: FallbackResult["nexusStatus"]): Promise<FallbackResult> => {
    const enforce = input.admission?.mode === "on";
    const pause = input.pause ?? astraCheckPause;
    const attempt = enforce && input.validPass ? pause.begin(now()) : null;
    if (enforce && !attempt) return shape(ASTRA_CEILING,"astra",fellBack,input.seq,started,nexusStatus);
    if (!takeProviderCall("check_astra",now()) || !await admitAstra(input.admission,"check",input.text,input.lang,input.lastLevel,input.validPass)) {
      if(attempt)pause.abandon(attempt);
      return shape(ASTRA_CEILING,"astra",fellBack,input.seq,started,nexusStatus);
    }
    const outcome = await safely(() => providers.astra({ ...request, timeoutMs: ASTRA_TIMEOUT_MS, ...(input.safetyId ? { safetyId: input.safetyId } : {}) }));
    if(attempt)pause.finish(attempt,now(),outcome.providerAnswered ?? (outcome.ok || outcome.usage !== undefined));
    await settleAstra(input.admission,outcome.usage,outcome.providerStatus);
    return shape(outcome,"astra",fellBack,input.seq,started,nexusStatus);
  };
  if (input.forced === "astra") return astra(false,"skipped");

  if (!await admitNexus(input.admission,"check",input.validPass)) return shape({ok:false,raw:"",latencyMs:0,attempt:1,error:"shared_admission"},"nexus-auto",false,input.seq,started,"skipped");
  const nexus = await safely(() => providers.nexus(request));
  if (nexus.ok) return shape(nexus, "nexus-auto", false, input.seq, started, "ok");

  const nexusStatus = classify(nexus.error);
  if (nexusStatus === "rate_limited") raiseAlarm({ kind: "nexus_429" });
  if (nexusStatus === "usage_cap") raiseAlarm({ kind: "nexus_402" });

  // SPEC req 4 (PM, 02:14Z): Astra on ANY Nexus failure — 429, timeout, 5xx,
  // network error, invalid JSON, contract failure. §4.8 d only if Astra also
  // fails. Only the gate's forced Nexus-only path never falls back.
  if (input.forced === "nexus-auto") return shape(nexus, "nexus-auto", false, input.seq, started, nexusStatus);

  return astra(true,nexusStatus);
}

/** What a check gets when the `check_astra` breaker is open: Astra was not called. */
const ASTRA_CEILING: CallOutcome<unknown> = { ok: false, raw: "", latencyMs: 0, attempt: 1, error: "astra_hourly_ceiling" };

/** A provider that throws (it should return ok:false) still counts as a failure, never an exception. */
async function safely(call: () => Promise<CallOutcome<unknown>>): Promise<CallOutcome<unknown>> {
  try {
    return await call();
  } catch (err) {
    return { ok: false, raw: "", latencyMs: 0, attempt: 1, error: err instanceof Error ? err.message : String(err) };
  }
}
