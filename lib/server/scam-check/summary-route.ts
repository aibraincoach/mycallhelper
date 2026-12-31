import type { AdmissionContext } from "@/lib/server/deploy-gate/admission-context";
// POST /api/summary — injectable handler for tests (npm test never calls a paid API).

import { breakerResponse, takeProviderCall } from "@/lib/server/deploy-gate/paid-route-guard";
import { sameOrigin } from "../deploy-gate/origin";
import type { CallOutcome, SummaryLang } from "./service";
import { summaryWithFallback, type SummaryFallbackResult, type SummaryProviders } from "./summary-with-fallback";
import type { SummaryResult } from "./contracts";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { attachFacts, disabledFacts } from "@/lib/facts/attach";

if (typeof window !== "undefined") {
  throw new Error("lib/server/scam-check/summary-route.ts is server-only.");
}

/** #77: about an hour of talk; the client cuts longer calls (lib/summary/summary-text.ts). */
export const MAX_SUMMARY_TEXT_CHARS = 60_000;
/** The request body cap in bytes (#82): the text plus room for the other fields. */
/** #103 R6: 4 bytes per character covers any language, so the character cap is the one that binds. */
export const SUMMARY_MAX_BODY_BYTES = 4 * MAX_SUMMARY_TEXT_CHARS + 4096;

/** One line per summary, like the check's. Never the call text (§6). */
export type SummaryLogEntry = {
  t: string;
  provider: string | null;
  servedModel: string | null;
  latencyMs: number;
  status: string;
  fellBack: boolean;
  /** What Nexus did on this summary, so every 429/402 is visible after the one-time alarm. */
  nexusStatus: string | null;
  outputTokens?: number;
  reasoningTokens?: number;
  capExceeded?: boolean;
  capTruncated?: boolean;
};

export type SummaryRouteDeps = {
  safetyId?: string;
  admission?: AdmissionContext;
  validPass?: boolean;
  /** Stub the providers inside the fallback (Nexus, then Astra). */
  providers?: SummaryProviders;
  /** Replace the whole summary (tests of the route alone). */
  summarize?: (input: { text: string; lang?: SummaryLang; safetyId?: string }) => Promise<CallOutcome<SummaryResult> & Partial<Omit<SummaryFallbackResult, keyof CallOutcome<SummaryResult>>>>;
  log?: (entry: SummaryLogEntry) => void;
  now?: () => number;
};

function defaultLog(entry: SummaryLogEntry): void {
  console.log(JSON.stringify(entry));
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function statusOf(outcome: CallOutcome<SummaryResult>): string {
  if (outcome.ok) return "ok";
  if (/HTTP 429\b/.test(outcome.error ?? "")) return "rate_limited";
  if (/HTTP 402\b/.test(outcome.error ?? "")) return "usage_cap";
  if (/^timeout\b/.test(outcome.error ?? "")) return "timeout";
  return "error";
}

export async function handleSummaryRequest(request: Request, deps: SummaryRouteDeps = {}): Promise<Response> {
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!sameOrigin(request)) return json({ ok: false, error: "forbidden" }, 403);

  // #82: the byte cap holds whether or not Content-Length is sent.
  const read = await readJsonBody(request, SUMMARY_MAX_BODY_BYTES);
  if (!read.ok) return read.status === 413 ? json({ ok: false, error: "too_long" }, 413) : json({ ok: false, error: "bad_request" }, 400);
  const body: unknown = read.value;
  if (typeof body !== "object" || body === null) return json({ ok: false, error: "bad_request" }, 400);
  const { text, lang } = body as Record<string, unknown>;
  if (typeof text !== "string" || !text.trim()) return json({ ok: false, error: "bad_request" }, 400);
  if (text.length > MAX_SUMMARY_TEXT_CHARS) return json({ ok: false, error: "too_long" }, 413);
  // Issue 228: the call's language; absent means en (the English request is unchanged).
  if (lang !== undefined && lang !== "en" && lang !== "fr" && lang !== "es") return json({ ok: false, error: "bad_request" }, 400);

  const log = deps.log ?? defaultLog;
  const now = deps.now ?? Date.now;
  const summarize = deps.summarize ?? ((input) => summaryWithFallback({ ...input, providers: deps.providers, now, admission:deps.admission, validPass:deps.validPass }));

  if (!takeProviderCall("summary", now())) return breakerResponse();
  if (deps.admission && deps.admission.mode !== "off" && !deps.validPass && await deps.admission.admit() !== "granted") return breakerResponse();
  const reqLang = (lang as SummaryLang | undefined) ?? "en";
  const outcome = await summarize({ text, lang: reqLang, ...(deps.safetyId ? { safetyId: deps.safetyId } : {}) });
  // #326: the summary's reasons replace the live ones, so facts attach here too.
  const reasons =
    outcome.ok && outcome.result && reqLang === "en"
      ? attachFacts(outcome.result.verdict, outcome.result.reasons ?? [], text, disabledFacts())
      : (outcome.result?.reasons ?? []);
  log({
    t: new Date(now()).toISOString(),
    provider: outcome.provider ?? null,
    servedModel: outcome.servedModel ?? null,
    latencyMs: outcome.latencyMs,
    status: statusOf(outcome),
    fellBack: outcome.fellBack ?? false,
    nexusStatus: outcome.nexusStatus ?? null,
    ...(outcome.capExceeded!==undefined?{capExceeded:outcome.capExceeded}:{}),
    ...(outcome.capTruncated!==undefined?{capTruncated:outcome.capTruncated}:{}),
    ...(outcome.provider === "astra" && outcome.usage ? { outputTokens:outcome.usage.outputTokens, reasoningTokens:outcome.usage.reasoningTokens } : {}),
  });

  if (!outcome.ok || !outcome.result) return json({ ok: false, error: "service_unavailable" }, 503);
  const result = outcome.result;
  return json({
    ok: true,
    title: result.title,
    about: result.about,
    verdict: result.verdict,
    reasons,
    todo: result.todo,
    servedModel: outcome.servedModel ?? null,
    latencyMs: outcome.latencyMs,
  });
}