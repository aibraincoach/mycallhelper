/** User-facing classification of an answered app request. Captive portals are not app responses. */
export type StartRefusal = "busy" | "rate_limited" | "fault";

export class TranscriptionNoAnswer extends Error {
  constructor() { super("No app response to transcription start"); }
}

export class TranscriptionStartRefusal extends Error {
  constructor(readonly reason: StartRefusal) {
    super("Transcription start refused");
  }
}

export async function appResponseRefusal(response: Response): Promise<StartRefusal | null> {
  const contentType = response.headers.get("content-type") ?? "";
  if (response.redirected || response.status === 511 || /text\/html/i.test(contentType)) return null;
  const body = /application\/json/i.test(contentType) ? await response.clone().json().catch(() => null) : null;
  if (response.status === 429 && body?.error === "rate_limited") return "rate_limited";
  if (response.status === 503 && body?.error === "busy") return "busy";
  if (response.status >= 500) return "fault";
  if (response.status >= 400 && response.status < 500 && body?.ok === false && typeof body.error === "string") return "fault";
  return null;
}
