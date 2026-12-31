import { admissionMode } from "../deploy-gate/admission-context";
// Scam check and call summary — the one module that talks to the models.
//
// SERVER ONLY: it reads API keys from the environment. Never import it from a
// client component. It is reused by issue 21 (in-call check) and issue 22 (summary).
//
// No SDK: plain fetch to the documented endpoints.
//   - Nexus `auto` (Fireworks): OpenAI-compatible Chat Completions.
//   - gpt-6.3-astra (OpenAI): Responses API, POST /v1/responses, with
//     `text.format` = strict json_schema and `reasoning.effort`
//     (shapes checked against the current OpenAI API reference, 2026-12-15).
//
// No silent retries: every call is one attempt, and the result says whether
// that attempt returned valid JSON in the §5 contract.

import { readFileSync } from "node:fs";
import path from "node:path";
import {
  CHECK_JSON_SCHEMA,
  SUMMARY_JSON_SCHEMA,
  validateCheck,
  validateSummary,
  type CheckResult,
  type SummaryResult,
} from "./contracts";
import type { Level } from "./rules";

if (typeof window !== "undefined") {
  throw new Error("lib/server/scam-check/service.ts is server-only.");
}

export type Provider = "nexus-auto" | "astra";

export type Usage = { inputTokens: number; outputTokens: number; reasoningTokens: number };

export type CallOutcome<T> = {
  ok: boolean;
  result?: T;
  /** The model's raw text output (or the error body). Never contains keys. */
  raw: string;
  latencyMs: number;
  /** Always 1: there are no retries. */
  attempt: 1;
  error?: string;
  /** The model that served the call, when the provider reports it. */
  servedModel?: string;
  usage?: Usage;
  capExceeded?: boolean;
  capTruncated?: boolean;
  providerAnswered?: boolean;
  providerStatus?: number;
};

const NEXUS_URL = "https://api.fireworks.ai/inference/v1/chat/completions";
const NEXUS_MODEL = "auto";
const OPENAI_URL = "https://api.openai.com/v1/responses";
const ASTRA_MODEL = "gpt-6.3-astra";

const DEFAULT_TIMEOUT_MS = 30_000;

/** Tests only: read the prompts from another folder (null puts the real one back). */
let promptDirOverride: string | null = null;
export function setPromptDirForTests(dir: string | null): void {
  promptDirOverride = dir;
}

function promptDir(): string {
  return promptDirOverride ?? path.join(process.cwd(), "lib", "server", "scam-check", "prompts");
}

function loadPrompt(name: "check" | "summary"): string {
  return readFileSync(path.join(promptDir(), `${name}.md`), "utf8");
}

function requireKey(name: "NEXUS_API_KEY" | "OPENAI_API_KEY"): string {
  const key = process.env[name];
  if (!key) throw new Error(`${name} is not set in the environment.`);
  return key;
}

/** Astra's reasoning effort for the in-call check; the summary uses the API default. */
export function astraCheckEffort(): string {
  return process.env.ASTRA_CHECK_EFFORT ?? "low";
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    return { ok: false, error: `invalid JSON: ${(error as Error).message}` };
  }
}

class ProviderHttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type RawCall = { text: string; servedModel?: string; usage?: Usage; capExceeded?:boolean; capTruncated?:boolean };

async function callNexus(system: string, user: string, timeoutMs: number): Promise<RawCall> {
  const response = await fetch(NEXUS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${requireKey("NEXUS_API_KEY")}`,
    },
    body: JSON.stringify({
      model: NEXUS_MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_object" },
      temperature: 0,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Nexus HTTP ${response.status}: ${body.slice(0, 500)}`);
  const data = JSON.parse(body);
  return {
    text: data?.choices?.[0]?.message?.content ?? "",
    servedModel: typeof data?.model === "string" ? data.model : undefined,
    usage: data?.usage
      ? {
          inputTokens: data.usage.prompt_tokens ?? 0,
          outputTokens: data.usage.completion_tokens ?? 0,
          reasoningTokens: data.usage.completion_tokens_details?.reasoning_tokens ?? 0,
        }
      : undefined,
  };
}

export const ASTRA_CHECK_MAX_OUTPUT_TOKENS = 2048;
export const ASTRA_SUMMARY_MAX_OUTPUT_TOKENS = 8192;

async function callAstra(
  instructions: string,
  input: string,
  schemaName: string,
  schema: object,
  effort: string | undefined,
  timeoutMs: number,
  safetyId?: string,
): Promise<RawCall> {
  const mode=admissionMode();
  const cap=schemaName === "scam_check" ? ASTRA_CHECK_MAX_OUTPUT_TOKENS : ASTRA_SUMMARY_MAX_OUTPUT_TOKENS;
  const response = await fetch(OPENAI_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${requireKey("OPENAI_API_KEY")}`,
    },
    body: JSON.stringify({
      model: ASTRA_MODEL,
      ...(mode === "on" ? { max_output_tokens: cap } : {}),
      instructions,
      input,
      ...(effort ? { reasoning: { effort } } : {}),
      text: { format: { type: "json_schema", name: schemaName, strict: true, schema } },
      store: false,
      ...(safetyId ? { safety_identifier: safetyId } : {}),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = response.ok ? await response.text() : await response.text().catch(() => "");
  if (!response.ok) throw new ProviderHttpError(response.status, `OpenAI HTTP ${response.status}: ${(safetyId ? body.replaceAll(safetyId, "[redacted]") : body).slice(0, 500)}`);
  let data: any;
  try { data = JSON.parse(body); } catch { return { text:"" }; }
  const text =
    (Array.isArray(data?.output) ? data.output : [])
      .filter((item: { type?: string }) => item?.type === "message")
      .flatMap((item: { content?: Array<{ type?: string; text?: string }> }) => item.content ?? [])
      .filter((part: { type?: string }) => part?.type === "output_text")
      .map((part: { text?: string }) => part.text ?? "")
      .join("") || (typeof data?.output_text === "string" ? data.output_text : "");
  return {
    text,
    ...(mode === "count" && typeof data?.usage?.output_tokens === "number" ? { capExceeded:data.usage.output_tokens > cap } : {}),
    ...(mode === "on" ? { capTruncated:data?.status === "incomplete" && data?.incomplete_details?.reason === "max_output_tokens" } : {}),
    servedModel: typeof data?.model === "string" ? data.model : undefined,
    usage: Number.isSafeInteger(data?.usage?.input_tokens) && data.usage.input_tokens >= 0 &&
      Number.isSafeInteger(data?.usage?.output_tokens) && data.usage.output_tokens >= 0
      ? {
          inputTokens: data.usage.input_tokens,
          outputTokens: data.usage.output_tokens,
          reasoningTokens: Number.isSafeInteger(data.usage.output_tokens_details?.reasoning_tokens) && data.usage.output_tokens_details.reasoning_tokens >= 0 ? data.usage.output_tokens_details.reasoning_tokens : 0,
        }
      : undefined,
  };
}

async function timed<T>(
  run: () => Promise<RawCall>,
  validate: (value: unknown) => { ok: true; value: T } | { ok: false; errors: string[] },
): Promise<CallOutcome<T>> {
  const started = performance.now();
  try {
    const raw = await run();
    const latencyMs = Math.round(performance.now() - started);
    const capFlags={providerAnswered:true,providerStatus:200,...(raw.capExceeded!==undefined?{capExceeded:raw.capExceeded}:{}),...(raw.capTruncated!==undefined?{capTruncated:raw.capTruncated}:{})};
    if (raw.capTruncated) return {ok:false,raw:raw.text,latencyMs,attempt:1,error:"output_cap",servedModel:raw.servedModel,usage:raw.usage,...capFlags};
    const parsed = parseJson(raw.text);
    if (!parsed.ok) {
      return { ok: false, raw: raw.text, latencyMs, attempt: 1, error: parsed.error, servedModel: raw.servedModel, usage: raw.usage, ...capFlags };
    }
    const checked = validate(parsed.value);
    if (!checked.ok) {
      return {
        ok: false,
        raw: raw.text,
        latencyMs,
        attempt: 1,
        error: `contract: ${checked.errors.join("; ")}`,
        servedModel: raw.servedModel,
        usage: raw.usage,
        ...capFlags,
      };
    }
    return { ok: true, result: checked.value, raw: raw.text, latencyMs, attempt: 1, servedModel: raw.servedModel, usage: raw.usage, ...capFlags };
  } catch (error) {
    const err = error as Error;
    return {
      ok: false,
      raw: "",
      latencyMs: Math.round(performance.now() - started),
      attempt: 1,
      ...(error instanceof ProviderHttpError ? {providerStatus:error.status,providerAnswered:false} : {}),
      // A timeout has its own name, so callers can tell it from other errors.
      error: err?.name === "TimeoutError" ? `timeout: ${err.message}` : err.message,
    };
  }
}

/**
 * Slice 49 phase (c), issue 14: the one system line appended after the frozen
 * check prompt for a French or Spanish call. The prompt bytes stay unchanged;
 * English appends nothing. The app does not send it yet: it turns on for a
 * language only after that language's $0 eval passes (PLAN, owner rulings 03:47Z).
 */
export const CHECK_LANGUAGE_LINES = {
  fr:
    'Write `notes` and `reasons[].why` in Canadian French, using "vous". Keep `quote` exactly as said. ' +
    "JSON keys and `level` values stay in English. " +
    'Never use the words "IA", "transcription", "session" or "analyse".',
  es:
    'Write `notes` and `reasons[].why` in Spanish, using "usted". ' +
    "Copy `quote` word for word from the text, exactly as written, without changing any word. " +
    "JSON keys and `level` values stay in English. " +
    "A stated debt or unpaid tax amount is not by itself a warning sign. " +
    'Never use the words "IA", "transcripción", "sesión" or "análisis".',
} as const;

export type CheckLang = "en" | keyof typeof CHECK_LANGUAGE_LINES;

/**
 * Issue 228: the one system line appended after the frozen summary prompt for
 * a French or Spanish call. The prompt bytes stay unchanged; English appends
 * nothing. Turned on only after that language's summary eval passes.
 */
export const SUMMARY_LANGUAGE_LINES = {
  fr:
    'Write `title`, `about`, `reasons[].why` and `todo` in Canadian French, using "vous". ' +
    "Copy `quote` word for word from the text, exactly as written, without changing any word. " +
    "JSON keys and `verdict` values stay in English. " +
    'Never use the words "IA", "transcription", "session", "analyse" or "synchronisation".',
  es:
    'Write `title`, `about`, `reasons[].why` and `todo` in Spanish, using "usted". ' +
    "Copy `quote` word for word from the text, exactly as written, without changing any word. " +
    "JSON keys and `verdict` values stay in English. " +
    'Never use the words "IA", "transcripción", "sesión", "análisis" or "sincronización".',
} as const;

export type SummaryLang = "en" | keyof typeof SUMMARY_LANGUAGE_LINES;

/** The system text for a summary: the frozen prompt, plus the language line for fr/es. */
export function summarySystemText(lang: SummaryLang = "en"): string {
  const prompt = loadPrompt("summary");
  return lang === "en" ? prompt : `${prompt}\n\n${SUMMARY_LANGUAGE_LINES[lang]}`;
}

/** The system text for a check: the frozen prompt, plus the language line for fr/es. */
export function checkSystemText(lang: CheckLang = "en"): string {
  const prompt = loadPrompt("check");
  return lang === "en" ? prompt : `${prompt}\n\n${CHECK_LANGUAGE_LINES[lang]}`;
}

/** The in-call check (packet §5): the full text so far plus the last level. */
export function runCheck(input: {
  provider: Provider;
  text: string;
  lastLevel: Level;
  /** Per-call timeout; the in-call check passes a short one so it can fall back. */
  timeoutMs?: number;
  /** Slice 49 phase (c): the call's language; only the eval passes fr/es for now. */
  lang?: CheckLang;
  safetyId?: string;
}): Promise<CallOutcome<CheckResult>> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const user = JSON.stringify({ text: input.text, last_level: input.lastLevel });
  return timed(async () => {
    // Issue 331: inside timed(), so a prompt that cannot be read is an error result, not a throw.
    const system = checkSystemText(input.lang);
    return input.provider === "astra"
      ? callAstra(system, user, "scam_check", CHECK_JSON_SCHEMA, astraCheckEffort(), timeoutMs, input.safetyId)
      : callNexus(system, user, timeoutMs);
  }, validateCheck);
}

/**
 * The after-call summary (packet §5). Slice 50: Nexus `auto` runs it by
 * default, with the same frozen prompt bytes and the same validateSummary;
 * gpt-6.3-astra is the fallback (summary-with-fallback.ts). One call to the
 * named provider, never the other: the fallback lives in the caller.
 */
export function runSummary(input: {
  provider: Provider;
  text: string;
  timeoutMs?: number;
  /** Issue 228: the call's language; fr/es append the summary language line. */
  lang?: SummaryLang;
  safetyId?: string;
}): Promise<CallOutcome<SummaryResult>> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const user = JSON.stringify({ text: input.text });
  return timed(async () => {
    // Issue 331: inside timed(), so a prompt that cannot be read is an error result, not a throw.
    const system = summarySystemText(input.lang);
    return input.provider === "astra"
      ? callAstra(system, user, "call_summary", SUMMARY_JSON_SCHEMA, undefined, timeoutMs, input.safetyId)
      : callNexus(system, user, timeoutMs);
  }, validateSummary);
}
