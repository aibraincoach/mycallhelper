// The text a summary is asked for (#77, slice 22). Pure.
//
// The summary route takes up to SUMMARY_MAX_CHARS characters (about an hour of
// talk). A longer call sends its start (who called and why), one marker line,
// and its end (where a scam call gets to the point), each cut at a word.

/** Mirrors MAX_SUMMARY_TEXT_CHARS in lib/server/scam-check/summary-route.ts (a test keeps them equal). */
export const SUMMARY_MAX_CHARS = 60_000;
/** How much of the start of a long call is kept. */
export const SUMMARY_HEAD_CHARS = 8_000;
export const SUMMARY_GAP_LINE = "[Part of the call is not shown here.]";

/** The text to send for a summary: the whole call when it fits, otherwise start + marker + end. */
export function summaryText(full: string, max: number = SUMMARY_MAX_CHARS): string {
  if (full.length <= max) return full;
  // The start, cut back to the last whitespace before the limit.
  let headEnd = SUMMARY_HEAD_CHARS;
  while (headEnd > 0 && !/\s/.test(full[headEnd])) headEnd -= 1;
  const head = full.slice(0, headEnd).trimEnd();
  const gap = `\n${SUMMARY_GAP_LINE}\n`;
  // The end, moved forward to the start of a word, filling what is left.
  let tailStart = full.length - (max - head.length - gap.length);
  if (tailStart > 0 && !/\s/.test(full[tailStart - 1])) {
    while (tailStart < full.length && !/\s/.test(full[tailStart])) tailStart += 1;
  }
  while (tailStart < full.length && /\s/.test(full[tailStart])) tailStart += 1;
  return head + gap + full.slice(tailStart);
}
