import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getSessionSecret } from "./deploy-gate/session-token";
import { mintTranscriptionSecret, type TranscriptionLang } from "./realtime-secret";

if (typeof window !== "undefined") throw new Error("Transcription calls are server-only");

const CALLS = "https://api.openai.com/v1/realtime/calls";
const PASS_TTL = 60 * 60 * 1000;
const CALL_ID = /^[A-Za-z0-9_-]{1,160}$/;
type CallPass = { callId: string; operationId: string; startedAt: number; expiresAt: number };

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update("mch-transcription-call-v1:").update(payload).digest("base64url");
}

export function mintCallPass(callId: string, startedAt = Date.now(), secret = getSessionSecret(), operationId = randomBytes(32).toString("hex")): string {
  if (!CALL_ID.test(callId)) throw new Error("Invalid transcription call id");
  const value: CallPass = { callId, operationId, startedAt, expiresAt: startedAt + PASS_TTL };
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyCallPass(pass: unknown, now = Date.now(), secret = getSessionSecret()): CallPass | null {
  if (typeof pass !== "string" || pass.length > 1024) return null;
  const parts = pass.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payload, signature] = parts;
  const actual = Buffer.from(signature);
  const expected = Buffer.from(sign(payload, secret));
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<CallPass>;
    if (typeof value.callId !== "string" || !CALL_ID.test(value.callId) ||
      typeof value.operationId !== "string" || !/^[0-9a-f]{64}$/.test(value.operationId) ||
      typeof value.startedAt !== "number" || !Number.isSafeInteger(value.startedAt) ||
      typeof value.expiresAt !== "number" || value.expiresAt !== value.startedAt + PASS_TTL ||
      value.startedAt > now || now >= value.expiresAt) return null;
    return value as CallPass;
  } catch { return null; }
}

function logFailure(stage: "secret" | "call" | "answer" | "hangup", status: number | null) {
  console.warn(JSON.stringify({ event: "transcription_failure", stage, status }));
}

export async function hangupTranscriptionCall(callId: string): Promise<number | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key || !CALL_ID.test(callId)) { logFailure("hangup", null); return null; }
  try {
    const response = await fetch(`${CALLS}/${encodeURIComponent(callId)}/hangup`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) logFailure("hangup", response.status);
    return response.status;
  } catch { logFailure("hangup", null); return null; }
}

// Local protection only; independent server instances do not share this cache.
// Keep terminal results distinct (404 is not confirmation of a successful end).
const endAttempts = new Map<string, { expiresAt: number; attempts: number; terminal?: number; confirmedAt?: number; pending?: Promise<number | null> }>();
export async function endTranscriptionPass(pass: CallPass, onConfirmed?: (at: number) => Promise<void>): Promise<number | null> {
  const now = Date.now();
  for (const [id, entry] of endAttempts) if (entry.expiresAt <= now && !entry.pending) endAttempts.delete(id);
  let entry = endAttempts.get(pass.operationId);
  if (!entry) {
    if (endAttempts.size >= 4096) {
      const oldest = [...endAttempts].find(([, cached]) => !cached.pending);
      if (oldest) endAttempts.delete(oldest[0]);
      else {
        const status = await hangupTranscriptionCall(pass.callId);
        if (status === 200) await onConfirmed?.(Date.now());
        return status;
      }
    }
    entry = { expiresAt: pass.expiresAt, attempts: 0 };
    endAttempts.set(pass.operationId, entry);
  }
  const settleConfirmed = async (status: number | null) => {
    if (status === 200 && entry!.confirmedAt !== undefined) await onConfirmed?.(entry!.confirmedAt);
    return status;
  };
  if (entry.terminal !== undefined) return settleConfirmed(entry.terminal);
  if (entry.pending) return settleConfirmed(await entry.pending);
  if (entry.attempts >= 3) return null;
  entry.attempts++;
  const state = entry;
  state.pending = hangupTranscriptionCall(pass.callId).then(status => {
    if (status === 404 || (status !== null && status >= 200 && status < 300)) state.terminal = status;
    if (status === 200) state.confirmedAt=Date.now();
    return status;
  }).finally(() => { delete state.pending; });
  return settleConfirmed(await state.pending);
}

function callIdFromLocation(location: string | null): string | null {
  if (!location) return null;
  try {
    const url = new URL(location, CALLS + "/");
    if (url.origin !== "https://api.openai.com") return null;
    const match = url.pathname.match(/^\/v1\/realtime\/calls\/([A-Za-z0-9_-]{1,160})$/);
    return match?.[1] ?? null;
  } catch { return null; }
}

/** The upstream secret and SDP are never logged or returned to the browser together. */
export async function openTranscriptionCall(
  offer: string, lang: TranscriptionLang, safetyId: string | undefined, signal: AbortSignal, operationId?: string,
  onConfirmed?: (at: number, startedAt: number) => Promise<void>,
  onUnused?: () => Promise<void>,
): Promise<{ sdp: string; pass: string }> {
  if (signal.aborted) { await onUnused?.(); throw new Error("Start cancelled"); }
  let secret: Awaited<ReturnType<typeof mintTranscriptionSecret>>;
  try { secret = await mintTranscriptionSecret(lang, safetyId, AbortSignal.timeout(15_000)); }
  catch (error) { logFailure("secret", error instanceof Error ? Number(error.message.match(/^client_secrets HTTP (\d{3}):/)?.[1]) || null : null); await onUnused?.(); throw error; }
  if (signal.aborted) { await onUnused?.(); throw new Error("Start cancelled"); }
  let callId: string | null = null;
  let stage: "call" | "answer" = "call";
  let status: number | null = null;
  const startedAt = Date.now();
  try {
    // Don't abort this fetch on client disconnect: if the provider creates a
    // session, we still need its Location so it can be closed.
    const response = await fetch(CALLS, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret.value}`, "Content-Type": "application/sdp" },
      body: offer,
      signal: AbortSignal.timeout(15_000),
    });
    status = response.status;
    callId = callIdFromLocation(response.headers.get("Location"));
    if (!response.ok || !callId || signal.aborted) {
      if (!callId && response.status >= 400 && response.status < 500) await onUnused?.();
      throw new Error("Transcription call creation failed");
    }
    stage = "answer";
    const sdp = await response.text();
    if (!sdp.startsWith("v=0") || signal.aborted) throw new Error("Transcription call answer invalid");
    return { sdp, pass: mintCallPass(callId, startedAt, undefined, operationId) };
  } catch (error) {
    logFailure(stage, status);
    if (callId && await hangupTranscriptionCall(callId) === 200) await onConfirmed?.(Date.now(), startedAt);
    throw error;
  }
}
