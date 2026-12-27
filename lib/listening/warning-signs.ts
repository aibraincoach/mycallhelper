// Issue 477: Be careful shows one reason. This keeps every reason heard since the warning began:
// which one is on the card, and which notes carry the "Be careful" tag. Pure: no I/O, no timers.
//
//   - A reason with a checked fact goes on the card and stays; only a newer one with its own
//     checked fact replaces it (designer, issue 477; the owner's order in issue 326).
//   - With no checked fact, the reason said last in the call is on the card. The reply's own order
//     says nothing about that, so it goes by the quote's place in the text.
//   - The same words quoted a little differently in a later reply are the same reason.

import type { Reason } from "@/lib/server/scam-check/contracts";
import { normalizeForQuote } from "@/lib/server/scam-check/rules";

export type Sign = {
  id: number;
  reason: Reason;
  /** Where its quote is in the call's text (normalized). */
  start: number;
  end: number;
  /** Every wording it was quoted in. */
  quotes: string[];
  /** How many notes there were when it came: the place of its own line. */
  after: number;
  /** When it came (ms); null when not known. */
  seen: number | null;
  /** The note that tells it, if the check marked one. */
  note: string | null;
};

export type Signs = { signs: Sign[]; onCard: number | null };

export const NO_SIGNS: Signs = { signs: [], onCard: null };

const clean = (quote: string) => normalizeForQuote(quote).replace(/^["']+|["']+$/g, "").trim();

/** Words that say nothing about which fact a note tells, in the three languages. */
const COMMON = new Set("says said they them your you're have will with that this from what about caller asks wants dit votre vous avec pour dans cette appelant demande dice usted para este esta quien llama pide the and for you has was are his her its une les des est qui que con por los las del una".split(" "));
const words = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => w.length > 2 && !COMMON.has(w)));

/** How much two sentences tell the same: the share of the shorter one's words that both have; 0 under two words. */
export function alike(a: string, b: string): number {
  const [x, y] = [words(a), words(b)];
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared < 2 ? 0 : shared / Math.min(x.size, y.size);
}

/** Where the note `text` is now: the same words, or else the note most like it. -1: gone. */
export function findNote(notes: string[], text: string): number {
  const same = notes.indexOf(text);
  if (same >= 0) return same;
  let best = -1;
  let most = 0.5;
  notes.forEach((note, i) => {
    const score = alike(note, text);
    if (score >= most) [best, most] = [i, score];
  });
  return best;
}

/** The later in the call of two reasons, one with a checked fact first. */
const better = (a: Sign, b: Sign) => (!!a.reason.fact !== !!b.reason.fact ? (a.reason.fact ? a : b) : b.start > a.start ? b : a);

/**
 * Add one reply's reasons. `from`: only words after this place in `text` count (the last false alarm).
 */
export function addReasons(
  was: Signs,
  reply: { reasons: Reason[]; notes: string[]; highlight: number | null },
  text: string,
  from = 0,
  seen: number | null = null,
): Signs {
  const base = from ? normalizeForQuote(text.slice(0, from)).length + 1 : 0;
  const heard = normalizeForQuote(text.slice(from));
  // Follow each note as the check rewords it.
  const signs = was.signs.map((s) => {
    const at = s.note === null || !reply.notes.length ? -1 : findNote(reply.notes, s.note);
    return at < 0 ? s : { ...s, note: reply.notes[at] };
  });
  const inReply: Sign[] = [];
  const fresh: Sign[] = [];
  for (const reason of reply.reasons) {
    const quote = clean(reason.quote);
    // Issue 384: a reason whose quote was not said (quote dropped) has no place in the text.
    const at = quote ? heard.indexOf(quote) : -1;
    const sameFact = (s: Sign) => !!reason.fact && s.reason.fact?.id === reason.fact.id;
    // Issue 384 (PM review): a reason with no quote is matched on its words, not on the empty
    // quote: the same or nearly the same reason is one reason (a reworded check does not stack
    // lines); clearly different words are a reason of their own.
    let known: Sign | undefined = quote
      ? signs.find((s) => s.quotes.includes(quote) || sameFact(s))
      : signs.find((s) => (!s.quotes.length && alike(s.reason.why, reason.why) >= 0.5) || sameFact(s));
    if (!known) {
      if (from && at < 0) continue;
      let start: number;
      let end: number;
      if (quote) {
        start = at < 0 ? base + heard.length : base + at;
        end = start + quote.length;
        const shared = (s: Sign) => (Math.min(end, s.end) - Math.max(start, s.start)) / Math.min(end - start, s.end - s.start);
        known = signs.find((s) => s.quotes.length > 0 && shared(s) >= 0.5);
      } else {
        start = base + heard.length;
        end = start;
      }
      // One with its own, other fact is a reason of its own.
      if (known?.reason.fact && reason.fact) known = undefined;
      if (!known) {
        const sign: Sign = { id: signs.length, reason, start, end, quotes: quote ? [quote] : [], after: reply.notes.length, seen, note: null };
        signs.push(sign);
        fresh.push(sign);
        inReply.push(sign);
        continue;
      }
    }
    // The first wording stays, so the card doesn't change for nothing; a checked fact is added to it.
    const next: Sign = {
      ...known,
      quotes: !quote || known.quotes.includes(quote) ? known.quotes : [...known.quotes, quote],
      reason: reason.fact && !known.reason.fact ? reason : known.reason,
    };
    signs[signs.indexOf(known)] = next;
    if (fresh.includes(known)) fresh[fresh.indexOf(known)] = next;
    inReply.push(next);
  }

  // The check marks one note, the one that caused the warning. It tells the reason it is most like, or
  // else the newest plain one that no note tells.
  const marked = reply.highlight === null ? undefined : reply.notes[reply.highlight];
  if (marked !== undefined && !signs.some((s) => s.note === marked)) {
    const like = (s: Sign) => Math.max(alike(s.reason.quote, marked), s.note === null ? 0 : alike(s.note, marked));
    const open = inReply
      .filter((s) => s.note === null || !reply.notes.includes(s.note))
      .sort((x, y) => like(y) - like(x) || Number(!!x.reason.fact) - Number(!!y.reason.fact) || y.start - x.start)[0];
    if (open) signs[open.id] = { ...signs[open.id], note: marked };
  }

  const now = was.onCard === null ? undefined : signs[was.onCard];
  let card = now;
  for (const { id } of now ? fresh : signs) {
    const sign = signs[id];
    if (!card) card = sign;
    else if (!now) card = better(card, sign);
    else if (sign.start > card.start && (sign.reason.fact || !card.reason.fact)) card = sign;
  }
  // A plain reason on the card gives way to one that has a checked fact, wherever it was said.
  if (card && !card.reason.fact) card = signs.filter((s) => s.reason.fact).reduce<Sign | undefined>((a, b) => (a ? better(a, b) : b), undefined) ?? card;
  return { signs, onCard: card?.id ?? null };
}

/**
 * The latest reply's reasons, then the others heard since the warning began, checked facts first. On STOP the
 * reason it shows, the first of `reasons`, stays first: a list cut short never loses it (issue 97), and a reload shows it again.
 */
export function everyReason(reasons: Reason[], signs: Sign[], stop: boolean): Reason[] {
  const now = new Set(reasons.map((r) => clean(r.quote)));
  // Issue 384: a sign with no quote is the same reason when its words match one of the reply's
  // quoteless reasons; a different quoteless reason is kept.
  const quoteless = reasons.filter((r) => !clean(r.quote));
  const all = [
    ...reasons,
    ...signs
      .filter((s) => !s.quotes.some((q) => now.has(q)) && !(!s.quotes.length && quoteless.some((r) => alike(r.why, s.reason.why) >= 0.5)))
      .map((s) => s.reason),
  ];
  const shown = stop && reasons.length ? all.splice(0, 1) : [];
  return [...shown, ...all.filter((r) => r.fact), ...all.filter((r) => !r.fact)];
}
