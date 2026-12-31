import type { AdmissionContext } from "../deploy-gate/admission-context";
import { admitNexus, admitAstra, settleAstra } from "./admission";
// The after-call summary with its fallback (slice 50), the same shape as the
// in-call check (check-with-fallback.ts).
//
// Order (SUMMARY_PROVIDER=nexus, the default): Nexus `auto` first. On a 429, a
// 402, a timeout, any other error or an invalid result (validateSummary
// fails), try gpt-6.3-astra once. A Nexus 429 raises `nexus_429`; a 402 raises
// `nexus_402` (#245). If both fail,
// ok is false and the route answers 503, so the screen shows the packet §4.7
// failed-summary card.
//
// SUMMARY_PROVIDER=astra is the roll-back: Astra alone, as before slice 50.
//
// Every Astra call (fallback or primary) first takes the `summary_astra` hourly
// breaker (lib/server/deploy-gate/paid-route-guard.ts). When it is open Astra
// is skipped and the summary fails, as when both providers are down.
//
// SERVER ONLY. The providers are injected so tests can stub them; the default
// providers call lib/server/scam-check/service.ts (the real APIs).

import { takeProviderCall } from "../deploy-gate/paid-route-guard";
import { raiseAlarm } from "./alarm";
import type { SummaryResult } from "./contracts";
import { runSummary, type CallOutcome, type Provider, type SummaryLang } from "./service";

if (typeof window !== "undefined") {
  throw new Error("lib/server/scam-check/summary-with-fallback.ts is server-only.");
}

/** How long Nexus gets before the summary falls back to Astra. */
export const NEXUS_SUMMARY_TIMEOUT_MS = 15_000;
/** How long Astra gets for the summary (its timeout before slice 50). */
export const ASTRA_SUMMARY_TIMEOUT_MS = 30_000;

export type SummaryProviderName = "nexus" | "astra";

/** SUMMARY_PROVIDER: "nexus" (default) or "astra". Anything else means nexus. */
export function summaryProvider(value: string | undefined = process.env.SUMMARY_PROVIDER): SummaryProviderName {
  return value?.trim().toLowerCase() === "astra" ? "astra" : "nexus";
}

export type SummaryRequest = { text: string; timeoutMs: number; lang?: SummaryLang; safetyId?: string };

export type SummaryProvider = (input: SummaryRequest) => Promise<CallOutcome<SummaryResult>>;

export type SummaryProviders = { nexus: SummaryProvider; astra: SummaryProvider };

export type NexusStatus = "ok" | "rate_limited" | "usage_cap" | "timeout" | "error" | "skipped";

export type SummaryFallbackResult = CallOutcome<SummaryResult> & {
  /** The provider that answered, or the last one tried. */
  provider: Provider;
  fellBack: boolean;
  nexusStatus: NexusStatus;
};

const defaultProviders: SummaryProviders = {
  nexus: (input) => runSummary({ provider: "nexus-auto", ...input }),
  astra: (input) => runSummary({ provider: "astra", ...input }),
};

function classify(error: string | undefined): "rate_limited" | "usage_cap" | "timeout" | "error" {
  if (error && /HTTP 429\b/.test(error)) return "rate_limited";
  // #245: a Nexus usage-cap refusal (402) is a hard cap, not a rate limit.
  if (error && /HTTP 402\b/.test(error)) return "usage_cap";
  if (error && /^timeout\b/.test(error)) return "timeout";
  return "error";
}

/** What a summary gets when the `summary_astra` breaker is open: Astra was not called. */
const ASTRA_CEILING: CallOutcome<SummaryResult> = { ok: false, raw: "", latencyMs: 0, attempt: 1, error: "astra_hourly_ceiling" };

/** A provider that throws (it should return ok:false) still counts as a failure, never an exception. */
async function safely(call: () => Promise<CallOutcome<SummaryResult>>): Promise<CallOutcome<SummaryResult>> {
  try {
    return await call();
  } catch (err) {
    return { ok: false, raw: "", latencyMs: 0, attempt: 1, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function summaryWithFallback(input: {
  text: string;
  /** Issue 228: the call's language; fr/es append the summary language line. */
  lang?: SummaryLang;
  safetyId?: string;
  providers?: SummaryProviders;
  admission?: AdmissionContext;
  validPass?: boolean;
  /** Defaults to SUMMARY_PROVIDER. */
  primary?: SummaryProviderName;
  /** The clock for the `summary_astra` breaker (tests). */
  now?: () => number;
}): Promise<SummaryFallbackResult> {
  const providers = input.providers ?? defaultProviders;
  const primary = input.primary ?? summaryProvider();
  const now = input.now ?? Date.now;
  const started = performance.now();
  const total = (outcome: CallOutcome<SummaryResult>) => ({ ...outcome, latencyMs: Math.round(performance.now() - started) });

  const astra = async (fellBack: boolean, nexusStatus: NexusStatus): Promise<SummaryFallbackResult> => {
    if (!takeProviderCall("summary_astra", now())) return { ...total(ASTRA_CEILING), provider: "astra", fellBack, nexusStatus };
    if (!await admitAstra(input.admission,"summary",input.text,input.lang,undefined,input.validPass)) return { ...total(ASTRA_CEILING), provider:"astra",fellBack,nexusStatus };
    const outcome = await safely(() => providers.astra({ text: input.text, timeoutMs: ASTRA_SUMMARY_TIMEOUT_MS, lang: input.lang, ...(input.safetyId ? { safetyId: input.safetyId } : {}) }));
    await settleAstra(input.admission,outcome.usage,outcome.providerStatus);
    return { ...total(outcome), provider: "astra", fellBack, nexusStatus };
  };

  if (primary === "astra") return astra(false, "skipped");

  if (!await admitNexus(input.admission,"summary",input.validPass)) return {...total({ok:false,raw:"",latencyMs:0,attempt:1,error:"shared_admission"}),provider:"nexus-auto",fellBack:false,nexusStatus:"skipped"};
  const nexus = await safely(() => providers.nexus({ text: input.text, timeoutMs: NEXUS_SUMMARY_TIMEOUT_MS, lang: input.lang }));
  if (nexus.ok) return { ...total(nexus), provider: "nexus-auto", fellBack: false, nexusStatus: "ok" };

  const nexusStatus = classify(nexus.error);
  if (nexusStatus === "rate_limited") raiseAlarm({ kind: "nexus_429" });
  if (nexusStatus === "usage_cap") raiseAlarm({ kind: "nexus_402" });
  return astra(true, nexusStatus);
}
