/**
 * Slice 63 (issue 119; from PR 159): the first-word step on STOP's call line keeps a leading title with
 * the next word ("Dr. Anne-Marie", not "Dr."). Titles: Dr, Mr, Mrs, Ms, Mx, Prof, with or
 * without the dot, any case. A one-word name, or a name that is only a title, stays as is.
 */
const TITLE = /^(dr|mr|mrs|ms|mx|prof)\.?$/i;

/** Splits a helper's name into what the first-word step keeps and the rest it hides. */
export function splitFirstName(name: string): { first: string; rest: string } {
  const trimmed = name.trim();
  const words = trimmed.split(/\s+/);
  const keep = words.length > 1 && TITLE.test(words[0]!) ? 2 : 1;
  const first = words.slice(0, keep).join(" ");
  // The rest keeps its original spacing (it is shown in full before the step).
  let at = 0;
  for (let i = 0; i < keep; i += 1) {
    at = trimmed.indexOf(words[i]!, at) + words[i]!.length;
  }
  return { first, rest: trimmed.slice(at) };
}
