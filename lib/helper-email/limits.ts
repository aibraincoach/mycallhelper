// Helper-email bounds (#82), shared by the server route and the client.

export const HELPER_EMAIL_LIMITS = {
  nameChars: 80,
  emailChars: 254,
  reasons: 5,
  quoteChars: 300,
  whyChars: 200,
  /** Slice 53 (issue 171): the summary title, shown as "What the call was about". */
  titleChars: 160,
  /** Slice 53: the person's own first name as sent (the server keeps at most 30 characters of a plain name). */
  personNameChars: 80,
  /** A call's startTime may not be in the future beyond this clock skew. */
  clockSkewMs: 5 * 60 * 1000,
  /** Per-call send counters older than this are dropped (memory only; not a validation rule). */
  callSlotEvictMs: 24 * 60 * 60 * 1000,
  /** Emails to one recipient address per 24 hours (per instance). */
  perRecipient: { limit: 3, windowMs: 24 * 60 * 60 * 1000 },
} as const;

/** Control characters (C0, DEL, C1 incl. NEL, line/paragraph separators): never allowed in a helper's name. */
export const NAME_CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
