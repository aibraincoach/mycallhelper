// Helper-email bounds (#82), shared by the server route and the client, so the
// summary screen never offers a send the server will refuse.

export const HELPER_EMAIL_LIMITS = {
  nameChars: 80,
  emailChars: 254,
  reasons: 5,
  quoteChars: 300,
  whyChars: 200,
  /** A call's startTime must be within this long ago (and not in the future, beyond clock skew). */
  callAgeMs: 24 * 60 * 60 * 1000,
  clockSkewMs: 5 * 60 * 1000,
  /** Emails to one recipient address per 24 hours (per instance). */
  perRecipient: { limit: 3, windowMs: 24 * 60 * 60 * 1000 },
} as const;

/** Control characters (C0, DEL, C1 incl. NEL, line/paragraph separators): never allowed in a helper's name. */
export const NAME_CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

/** True when a call started too long ago for the server to accept a helper email for it. */
export function tooOldToEmail(startTime: string, now: number = Date.now()): boolean {
  const started = Date.parse(startTime);
  return !Number.isFinite(started) || now - started > HELPER_EMAIL_LIMITS.callAgeMs;
}
