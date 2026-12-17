// POST /api/summary — injectable handler for tests (npm test never calls a paid API).

import { breakerResponse, takeProviderCall } from "@/lib/server/deploy-gate/paid-route-guard";
import { sameOrigin } from "../deploy-gate/origin";
import { runSummary, type CallOutcome } from "./service";
import type { SummaryResult } from "./contracts";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";

if (typeof window !== "undefined") {
  throw new Error("lib/server/scam-check/summary-route.ts is server-only.");
}

/** #77: about an hour of talk; the client cuts longer calls (lib/summary/summary-text.ts). */
export const MAX_SUMMARY_TEXT_CHARS = 60_000;
/** The request body cap in bytes (#82): the text plus room for the other fields. */
/** #103 R6: 4 bytes per character covers any language, so the character cap is the one that binds. */
export const SUMMARY_MAX_BODY_BYTES = 4 * MAX_SUMMARY_TEXT_CHARS + 4096;

export type SummaryLogEntry = {
  t: string;
  provider: string;
  servedModel: string | null;
  latencyMs: number;
  status: string;
};

export type SummaryRouteDeps = {
  summarize?: (input: { text: string }) => Promise<CallOutcome<SummaryResult>>;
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
  const { text } = body as Record<string, unknown>;
  if (typeof text !== "string" || !text.trim()) return json({ ok: false, error: "bad_request" }, 400);
  if (text.length > MAX_SUMMARY_TEXT_CHARS) return json({ ok: false, error: "too_long" }, 413);

  const log = deps.log ?? defaultLog;
  const now = deps.now ?? Date.now;
  const summarize = deps.summarize ?? ((input) => runSummary(input));

  if (!takeProviderCall("summary", now())) return breakerResponse();
  const outcome = await summarize({ text });
  log({
    t: new Date(now()).toISOString(),
    provider: "astra",
    servedModel: outcome.servedModel ?? null,
    latencyMs: outcome.latencyMs,
    status: statusOf(outcome),
  });

  if (!outcome.ok || !outcome.result) return json({ ok: false, error: "service_unavailable" }, 503);
  const result = outcome.result;
  return json({
    ok: true,
    title: result.title,
    about: result.about,
    verdict: result.verdict,
    reasons: result.reasons,
    todo: result.todo,
    servedModel: outcome.servedModel ?? null,
    latencyMs: outcome.latencyMs,
  });
}