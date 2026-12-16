// The part of a long call the in-call check is sent (#103, slice 21). Pure.
//
// The route refuses more than 20,000 characters, and a call's running text only
// grows, so the check sends a bounded segment of it instead of the whole text:
//   - A call shorter than SEGMENT_SOFT_CHARS sends exactly what it always did.
//   - After a good reply on a segment longer than SEGMENT_SOFT_CHARS, the next
//     segment starts SEGMENT_OVERLAP_CHARS before the end of what that reply
//     saw (moved forward to a word boundary), so a phrase spoken across the cut
//     is still seen; that reply's notes are pinned so they stay on screen.
//   - If no reply has come back and the segment grows past SEGMENT_MAX_CHARS (an
//     outage, a reload into a long call), the start moves to keep the last
//     SEGMENT_SOFT_CHARS characters, without pinning.

/** A segment longer than this is cut after its next good reply. */
export const SEGMENT_SOFT_CHARS = 12_000;
/** No check ever sends more than this. */
export const SEGMENT_MAX_CHARS = 18_000;
/** How much of the previous segment the next one repeats. */
export const SEGMENT_OVERLAP_CHARS = 600;

/** How far a cut looks for a space; past this (text with no spaces) it cuts where it is. */
export const WORD_SEARCH_CHARS = 100;

/** `pos`, moved forward to the start of a word (never past the end of `text`). */
export function wordStart(text: string, pos: number): number {
  const at = Math.max(0, Math.min(pos, text.length));
  if (at === 0 || /\s/.test(text[at - 1] ?? "")) return at;
  let p = at;
  const limit = Math.min(text.length, at + WORD_SEARCH_CHARS);
  while (p < limit && !/\s/.test(text[p])) p += 1;
  if (p >= limit) return at; // no space nearby: cut at the position
  while (p < text.length && /\s/.test(text[p])) p += 1;
  return p;
}

/** Before a send: the start to use, keeping a segment within SEGMENT_MAX_CHARS (R4). */
export function startForSend(text: string, start: number): number {
  if (text.length - start <= SEGMENT_MAX_CHARS) return start;
  return wordStart(text, text.length - SEGMENT_SOFT_CHARS);
}

/**
 * After a good reply on the segment [start, sentEnd): the next start, and
 * whether the reply's notes are pinned (R2, R3).
 */
export function startAfterReply(text: string, start: number, sentEnd: number): { start: number; pin: boolean } {
  if (sentEnd - start <= SEGMENT_SOFT_CHARS) return { start, pin: false };
  return { start: wordStart(text, sentEnd - SEGMENT_OVERLAP_CHARS), pin: true };
}
