// The packet §5 output contracts, as TypeScript types, hand-written
// validators (no schema library) and the JSON Schemas sent to the models.

import { isLevel, type Level } from "./rules";
import type { ShownFact } from "../../facts/facts";

/**
 * `fact` is server-side only: the AI's reply must not carry one (`reasonErrors`
 * below still rejects extra keys, so an AI-sent fact fails validation). The
 * routes attach facts after validation.
 */
export type Reason = { quote: string; why: string; fact?: ShownFact };

/** Packet §5: the in-call check. */
export type CheckResult = {
  notes: string[];
  level: Level;
  reasons: Reason[];
  highlight_note_index: number | null;
};

/** Packet §5: the after-call summary. `verdict` uses the same three levels. */
export type SummaryResult = {
  title: string;
  about: string[];
  verdict: Level;
  reasons: Reason[];
  todo: string[];
};

export type Validation<T> = { ok: true; value: T } | { ok: false; errors: string[] };

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function reasonErrors(value: unknown, path: string): string[] {
  if (!Array.isArray(value)) return [`${path} is not an array`];
  const errors: string[] = [];
  value.forEach((reason, i) => {
    if (typeof reason !== "object" || reason === null) {
      errors.push(`${path}[${i}] is not an object`);
      return;
    }
    const r = reason as Record<string, unknown>;
    if (typeof r.quote !== "string") errors.push(`${path}[${i}].quote is not a string`);
    if (typeof r.why !== "string") errors.push(`${path}[${i}].why is not a string`);
    const extra = Object.keys(r).filter((k) => k !== "quote" && k !== "why");
    if (extra.length) errors.push(`${path}[${i}] has extra keys: ${extra.join(", ")}`);
  });
  return errors;
}

function extraKeys(obj: Record<string, unknown>, allowed: string[]): string[] {
  return Object.keys(obj).filter((k) => !allowed.includes(k));
}

export function validateCheck(value: unknown): Validation<CheckResult> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, errors: ["not a JSON object"] };
  }
  const v = value as Record<string, unknown>;
  const errors: string[] = [];
  if (!isStringArray(v.notes)) errors.push("notes is not an array of strings");
  if (!isLevel(v.level)) errors.push(`level is not ok|careful|stop (got ${JSON.stringify(v.level)})`);
  errors.push(...reasonErrors(v.reasons, "reasons"));
  const h = v.highlight_note_index;
  if (!(h === null || (typeof h === "number" && Number.isInteger(h) && h >= 0))) {
    errors.push("highlight_note_index is not null or a non-negative integer");
  } else if (typeof h === "number" && isStringArray(v.notes) && h >= v.notes.length) {
    errors.push(`highlight_note_index ${h} is past the end of notes (${v.notes.length})`);
  }
  const extra = extraKeys(v, ["notes", "level", "reasons", "highlight_note_index"]);
  if (extra.length) errors.push(`extra keys: ${extra.join(", ")}`);
  return errors.length ? { ok: false, errors } : { ok: true, value: v as unknown as CheckResult };
}

export function validateSummary(value: unknown): Validation<SummaryResult> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, errors: ["not a JSON object"] };
  }
  const v = value as Record<string, unknown>;
  const errors: string[] = [];
  if (typeof v.title !== "string" || !v.title.trim()) errors.push("title is not a non-empty string");
  if (!isStringArray(v.about)) errors.push("about is not an array of strings");
  if (!isLevel(v.verdict)) errors.push(`verdict is not ok|careful|stop (got ${JSON.stringify(v.verdict)})`);
  errors.push(...reasonErrors(v.reasons, "reasons"));
  if (!isStringArray(v.todo)) errors.push("todo is not an array of strings");
  const extra = extraKeys(v, ["title", "about", "verdict", "reasons", "todo"]);
  if (extra.length) errors.push(`extra keys: ${extra.join(", ")}`);
  return errors.length ? { ok: false, errors } : { ok: true, value: v as unknown as SummaryResult };
}

const REASON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["quote", "why"],
  properties: { quote: { type: "string" }, why: { type: "string" } },
} as const;

/** Strict JSON Schema for the check (all fields required, no extra keys). */
export const CHECK_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["notes", "level", "reasons", "highlight_note_index"],
  properties: {
    notes: { type: "array", items: { type: "string" } },
    level: { type: "string", enum: ["ok", "careful", "stop"] },
    reasons: { type: "array", items: REASON_SCHEMA },
    highlight_note_index: { type: ["integer", "null"] },
  },
} as const;

/** Strict JSON Schema for the summary. */
export const SUMMARY_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "about", "verdict", "reasons", "todo"],
  properties: {
    title: { type: "string" },
    about: { type: "array", items: { type: "string" } },
    verdict: { type: "string", enum: ["ok", "careful", "stop"] },
    reasons: { type: "array", items: REASON_SCHEMA },
    todo: { type: "array", items: { type: "string" } },
  },
} as const;
