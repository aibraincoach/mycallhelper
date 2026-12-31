// Mints a short-lived client secret for a realtime transcription session, so
// the browser can connect over WebRTC without ever seeing the API key.
// #20's API route will call this.
//
// SERVER ONLY: reads OPENAI_API_KEY. Never import it from a client component.
//
// Body per the OpenAI realtime-transcription guide (checked 2026-12-15):
//   POST /v1/realtime/client_secrets
//   {"session":{"type":"transcription","audio":{"input":{"transcription":{"model":"gpt-live-transcribe"}}}}}
// The secret is in `value`; its expiry in `expires_at`. gpt-live-transcribe
// does not support server VAD, so no turn_detection is sent (the client
// commits; see lib/transcription/commit-policy.ts).

if (typeof window !== "undefined") {
  throw new Error("lib/server/realtime-secret.ts is server-only.");
}

export const TRANSCRIPTION_MODEL = "gpt-live-transcribe";

/** Languages sent as the transcription language hint (ISO-639-1). English sends none, as before. */
export type TranscriptionLang = "en" | "fr" | "es";

/**
 * Slice 49 (issue 14): the client_secrets body. For French and Spanish it adds
 * `audio.input.transcription.languages` (an array of ISO-639-1 codes).
 * gpt-live-transcribe takes `languages`, not the singular `language`; never send
 * both (OpenAI realtime transcription guide and Create client secret, read
 * 2026-12-28). English keeps the exact body it had.
 */
export function transcriptionSessionBody(lang: TranscriptionLang = "en") {
  const transcription: { model: string; languages?: string[] } = { model: TRANSCRIPTION_MODEL };
  if (lang === "fr" || lang === "es") transcription.languages = [lang];
  return { session: { type: "transcription", audio: { input: { transcription } } } };
}
/**
 * Slice 37 Part B (PM decision): the secret may open sessions for 60 seconds, not OpenAI's
 * default 10 minutes. The browser uses it within a second or two of minting, so a leaked secret
 * is worth one minute. It does not shorten a running session (OpenAI: "The session itself may
 * continue after that time once started"); the session length is the client's (45 minutes).
 */
export const SECRET_TTL_SECONDS = 60;

export type TranscriptionSecret = {
  /** The ephemeral bearer token for the browser. Never log it. */
  value: string;
  /** Unix seconds. */
  expiresAt: number;
};

export async function mintTranscriptionSecret(lang: TranscriptionLang = "en", safetyId?: string, signal?: AbortSignal): Promise<TranscriptionSecret> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set in the environment.");
  const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, ...(safetyId ? { "OpenAI-Safety-Identifier": safetyId } : {}) },
    body: JSON.stringify({
      expires_after: { anchor: "created_at", seconds: SECRET_TTL_SECONDS },
      ...transcriptionSessionBody(lang),
    }),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`client_secrets HTTP ${response.status}: ${(safetyId ? body.replaceAll(safetyId, "[redacted]") : body).slice(0, 400)}`);
  const data = JSON.parse(body);
  if (typeof data.value !== "string" || !data.value) throw new Error("client_secrets: no secret value in the response.");
  return { value: data.value, expiresAt: Number(data.expires_at) };
}
