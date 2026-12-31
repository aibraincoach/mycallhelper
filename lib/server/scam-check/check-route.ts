import type { AdmissionContext } from "@/lib/server/deploy-gate/admission-context";
// The /api/check handler, as a function with injectable dependencies so tests
// can stub the providers (npm test never calls a paid API). The Next route
// (app/api/check/route.ts) is a thin wrapper.
//
// - POST only, JSON body { text, lastLevel, seq }.
// - Same-origin only.
// - Body capped: text at most MAX_TEXT_CHARS (413 above that).
// - Calls check-with-fallback (Nexus, then Astra on a 429 or timeout).
// - Logs ONE structured line per check: { t, seq, provider, servedModel,
//   latencyMs, status, fellBack, nexusStatus }. Never the call text or notes (§6).
// - Both providers down -> 503 { ok: false, error: "service_unavailable" },
//   the signal for the §4.8 d screen.

import { breakerResponse, takeProviderCall } from "@/lib/server/deploy-gate/paid-route-guard";
import { sameOrigin } from "../deploy-gate/origin";
import { checkWithFallback, type CheckProviders, type FallbackResult } from "./check-with-fallback";
import type { CheckLang } from "./service";
import { isLevel, isQuoteInText, type Level } from "./rules";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { attachFacts, disabledFacts } from "@/lib/facts/attach";

if (typeof window !== "undefined") {
  throw new Error("lib/server/scam-check/check-route.ts is server-only.");
}

export const MAX_TEXT_CHARS = 20_000;
/** The request body cap in bytes (#82): the text plus room for the other fields. */
/** #103 R6: 4 bytes per character covers any language, so the character cap is the one that binds. */
export const CHECK_MAX_BODY_BYTES = 4 * MAX_TEXT_CHARS + 4096;

export type CheckLogEntry = {
  t: string;
  seq: number;
  provider: string | null;
  servedModel: string | null;
  latencyMs: number;
  status: string;
  fellBack: boolean;
  /** What Nexus did on this check, so every 429/402 is visible after the one-time alarm. */
  nexusStatus: string | null;
  outputTokens?: number;
  reasoningTokens?: number;
  capExceeded?: boolean;
  capTruncated?: boolean;
};

export type CheckRouteDeps = {
  safetyId?: string;
  admission?: AdmissionContext;
  validPass?: boolean;
  providers?: CheckProviders;
  /** Replace the whole check (tests of the route alone). */
  check?: (input: { text: string; lastLevel: Level; seq: number; lang?: CheckLang; safetyId?: string }) => Promise<FallbackResult>;
  log?: (entry: CheckLogEntry) => void;
  now?: () => number;
};

function defaultLog(entry: CheckLogEntry): void {
  console.log(JSON.stringify(entry));
}

function statusOf(result: FallbackResult): string {
  if (result.ok) return "ok";
  if (/HTTP 429\b/.test(result.error ?? "")) return "rate_limited";
  if (/HTTP 402\b/.test(result.error ?? "")) return "usage_cap";
  if (/^timeout\b/.test(result.error ?? "")) return "timeout";
  return "error";
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function handleCheckRequest(request: Request, deps: CheckRouteDeps = {}): Promise<Response> {
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!sameOrigin(request)) return json({ ok: false, error: "forbidden" }, 403);

  // #82: the byte cap holds whether or not Content-Length is sent.
  const read = await readJsonBody(request, CHECK_MAX_BODY_BYTES);
  if (!read.ok) return read.status === 413 ? json({ ok: false, error: "too_long" }, 413) : json({ ok: false, error: "bad_request" }, 400);
  const body: unknown = read.value;
  if (typeof body !== "object" || body === null) return json({ ok: false, error: "bad_request" }, 400);
  const { text, lastLevel, seq, lang } = body as Record<string, unknown>;
  if (typeof text !== "string" || !text.trim()) return json({ ok: false, error: "bad_request" }, 400);
  if (text.length > MAX_TEXT_CHARS) return json({ ok: false, error: "too_long" }, 413);
  if (!isLevel(lastLevel)) return json({ ok: false, error: "bad_request" }, 400);
  if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 0) return json({ ok: false, error: "bad_request" }, 400);
  // Slice 49 phase (c): the call's language; absent means en (the English request is unchanged).
  if (lang !== undefined && lang !== "en" && lang !== "fr" && lang !== "es") return json({ ok: false, error: "bad_request" }, 400);

  const log = deps.log ?? defaultLog;
  const now = deps.now ?? Date.now;
  const check = deps.check ?? ((input) => checkWithFallback({ ...input, providers: deps.providers, now, admission:deps.admission, validPass:deps.validPass }));

  if (!takeProviderCall("check", now())) return breakerResponse();
  if (deps.admission && deps.admission.mode !== "off" && !deps.validPass && await deps.admission.admit() !== "granted") return breakerResponse();
  const reqLang = (lang as CheckLang | undefined) ?? "en";
  const result = await check({ text, lastLevel, seq, lang: reqLang, ...(deps.safetyId ? { safetyId: deps.safetyId } : {}) });
  // Issue 384 (designer, 2026-12-26): a quote that is not in the text this check was given is
  // never sent back — the model's own words never become a quote. The reason and level stay.
  const verbatim = (rs: NonNullable<typeof result.reasons>) =>
    rs.map((r) => (r.quote && isQuoteInText(r.quote, text) ? r : { ...r, quote: "" }));
  // #326: after validation, in English, attach checked facts to the warnings.
  // French and Spanish replies come back unchanged, so a card never mixes languages.
  const reasons =
    result.ok && reqLang === "en" && result.level !== undefined
      ? attachFacts(result.level, verbatim(result.reasons ?? []), text, disabledFacts())
      : verbatim(result.reasons ?? []);
  log({
    t: new Date(now()).toISOString(),
    seq,
    provider: result.provider,
    servedModel: result.servedModel ?? null,
    latencyMs: result.latencyMs,
    status: statusOf(result),
    fellBack: result.fellBack,
    nexusStatus: result.nexusStatus ?? null,
    ...(result.capExceeded!==undefined?{capExceeded:result.capExceeded}:{}),
    ...(result.capTruncated!==undefined?{capTruncated:result.capTruncated}:{}),
    ...(result.provider === "astra" && result.usage ? { outputTokens:result.usage.outputTokens, reasoningTokens:result.usage.reasoningTokens } : {}),
  });

  if (!result.ok) return json({ ok: false, seq, error: "service_unavailable" }, 503);
  return json({
    ok: true,
    seq: result.seq,
    level: result.level,
    notes: result.notes ?? [],
    reasons,
    highlight: result.highlight ?? null,
    provider: result.provider,
    servedModel: result.servedModel ?? null,
    latencyMs: result.latencyMs,
    fellBack: result.fellBack,
  });
}
