// Slice 53 (issue 171): the person's own first name, shown in the helper email.
// Pure: shared by the server (which decides) and the client (which bounds what it sends).
//
// It is free text that ends up in an email to any address, so the server keeps
// only a plain name: 1-30 characters; letters in any script (with their marks),
// spaces, hyphens and apostrophes; at least one letter. Anything else is dropped
// silently and the email uses its no-name wording.

/** Longest first name the email will use, in characters. */
export const PERSON_FIRST_NAME_MAX = 30;

/** What the client may send at most (the server still decides). */
export const PERSON_FIRST_NAME_SEND_MAX = 80;

const ALLOWED = /^[\p{L}\p{M}' \u2019-]+$/u;
const HAS_LETTER = /\p{L}/u;

/** The sanitized first name, or null when it isn't a plain name. */
export function sanitizePersonFirstName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").trim();
  const length = [...name].length;
  if (length < 1 || length > PERSON_FIRST_NAME_MAX) return null;
  if (!ALLOWED.test(name) || !HAS_LETTER.test(name)) return null;
  return name;
}
