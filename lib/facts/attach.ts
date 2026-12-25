// #326: attach checked facts to warnings the AI already raised.
//
// The AI never sees, writes or picks a fact. After a successful check (or
// summary) in English, each reason keeps its quote; when a fact matches, the
// reason's sentence becomes the fact's sentence. No match means no fact, and
// the card is as today. Rules ported from `v1-simulation.py` in the slice.

import { MAX_KEPT_REASONS } from "../db";
import type { Reason } from "../server/scam-check/contracts";
import { FACTS, type ShownFact } from "./facts";

/** Lower case, accents off, punctuation to spaces, whole words only. */
export function foldText(s: string): string {
  const ascii = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return ` ${ascii.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
}

function shown(id: string, sourceName: string, sourceUrl: string, checkedOn: string): ShownFact {
  return { id, sourceName, sourceUrl, checkedOn };
}

/**
 * Reasons with facts attached. `disabled` holds lower-case fact ids (or every
 * id when `FACTS_DISABLED_IDS` is `all`); those facts never attach.
 */
export function attachFacts(
  level: string,
  reasons: Reason[],
  text: string,
  disabled: ReadonlySet<string> = new Set(),
): Reason[] {
  if (level === "ok") return reasons;
  const t = foldText(text);
  const used = new Set(disabled);
  const out: Reason[] = reasons.map((r) => ({ ...r }));
  const askAt = new Set<number>();
  const claimAt = new Set<number>();

  // What the caller is asked for: the ask words must be in the quote the AI
  // picked, the who words (when any) anywhere in the call. First match wins.
  out.forEach((r, i) => {
    if (r.fact) return;
    const q = foldText(r.quote);
    for (const f of FACTS) {
      if (used.has(f.id) || !f.ask?.length) continue;
      if (!f.ask.some((a) => q.includes(foldText(a)))) continue;
      if (f.who && !f.who.some((w) => t.includes(foldText(w)))) continue;
      r.why = f.says;
      r.fact = shown(f.id, f.sourceName, f.sourceUrl, f.checkedOn);
      used.add(f.id);
      askAt.add(i);
      break;
    }
  });

  // Who the caller claims to be: the claim-shaped pattern must match the text.
  // When a reason's quote already contains the claim the fact goes on that
  // reason; otherwise it becomes its own reason with the matched words.
  const added: Reason[] = [];
  for (const f of FACTS) {
    if (used.has(f.id) || !f.claim) continue;
    const m = f.claim.exec(text);
    if (!m) continue;
    used.add(f.id);
    const matched = foldText(m[0]);
    const at = out.findIndex((r, i) => !r.fact && !askAt.has(i) && foldText(r.quote).includes(matched));
    if (at >= 0) {
      out[at].why = f.says;
      out[at].fact = shown(f.id, f.sourceName, f.sourceUrl, f.checkedOn);
      claimAt.add(at);
    } else {
      added.push({ quote: m[0], why: f.says, fact: shown(f.id, f.sourceName, f.sourceUrl, f.checkedOn) });
    }
  }

  // Ask facts first, then claim facts, then the rest; the STOP card shows only
  // the first reason, so it shows what was asked for.
  const withAsk = out.filter((_, i) => askAt.has(i));
  const withClaim = out.filter((_, i) => claimAt.has(i));
  const rest = out.filter((_, i) => !askAt.has(i) && !claimAt.has(i));
  return [...withAsk, ...withClaim, ...added, ...rest].slice(0, MAX_KEPT_REASONS);
}

/** Fact ids from `FACTS_DISABLED_IDS` (comma-separated ids, or `all`). */
export function disabledFacts(env: Record<string, string | undefined> = process.env): ReadonlySet<string> {
  const raw = (env.FACTS_DISABLED_IDS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (raw.includes("all")) return new Set(FACTS.map((f) => f.id));
  return new Set(raw);
}
