import { appResponseRefusal, TranscriptionStartRefusal } from "./response-error";
const SESSION_ROUTE = "/api/session";
const RENEW_MS = 8 * 60 * 1000;
const SKEW_MS = 30_000;
/** A mint that never answers is a failed mint: callers (check, secret, summary) show an error and can retry. */
export const SESSION_FETCH_TIMEOUT_MS = 10_000;

let safetySession: string | undefined;
let token: string | null = null;
let expiresAt = 0;
let renewTimer: ReturnType<typeof setInterval> | undefined;
let minting: Promise<void> | null = null;

function randomSafetySession(): string | undefined {
  try {
    const uuid = globalThis.crypto?.randomUUID?.();
    if (uuid) return uuid;
  } catch {
    // Try the other browser random source before falling back to the session pass.
  }
  try {
    const bytes = globalThis.crypto?.getRandomValues?.(new Uint8Array(16));
    if (!bytes) return undefined;
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  } catch {
    return undefined;
  }
}

async function fetchSession(): Promise<void> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("timed out"));
    }, SESSION_FETCH_TIMEOUT_MS);
  });
  let response: Response;
  try {
    response = await Promise.race([
      fetch(SESSION_ROUTE, { credentials: "same-origin", signal: controller.signal }),
      timeout,
    ]);
  } catch (error) {
    throw new Error(`session: ${(error as Error)?.message ?? "network error"}`);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!response.ok || response.redirected) {
    const refusal = await appResponseRefusal(response);
    if (refusal) throw new TranscriptionStartRefusal(refusal);
    throw new Error(`session: HTTP ${response.status}`);
  }
  const data = (await response.json()) as { token?: unknown; expiresAt?: unknown };
  if (typeof data.token !== "string" || typeof data.expiresAt !== "number") {
    throw new Error("session: bad payload");
  }
  token = data.token;
  expiresAt = data.expiresAt;
}

/** Mint or refresh the browser session token (deploy gate #2). */
export async function ensureSession(): Promise<string> {
  if (token && Date.now() < expiresAt - SKEW_MS) return token;
  // One mint at a time: the shell's prefetch and the first paid route share the request.
  if (!minting) {
    minting = fetchSession().finally(() => {
      minting = null;
    });
  }
  await minting;
  if (!renewTimer && typeof window !== "undefined") {
    renewTimer = setInterval(() => {
      void ensureSession().catch(() => {
        // Leave the previous token until it expires; listening will retry mint on secret failure.
      });
    }, RENEW_MS);
  }
  if (!token) throw new Error("session: empty");
  return token;
}

/** Headers paid routes expect (after ensureSession). */
export async function sessionHeaders(): Promise<HeadersInit> {
  const value = await ensureSession();
  return { "x-mch-session": value };
}

/** fetch with the session header attached. A refused pass is replaced once and that request is tried again. */
export async function sessionFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const send = async () => {
    const sent = await ensureSession();
    const headers = new Headers(init?.headers);
    headers.set("x-mch-session", sent);
    if (typeof window !== "undefined") {
      const url = new URL(input instanceof Request ? input.url : input, window.location.href);
      if (url.origin === window.location.origin &&
          ["/api/transcription/secret", "/api/transcription/start", "/api/check", "/api/summary"].includes(url.pathname)) {
        safetySession ??= randomSafetySession();
        if (safetySession) headers.set("x-mch-safety-session", safetySession);
        else headers.delete("x-mch-safety-session");
      }
    }
    const response = await fetch(input, { ...init, headers });
    return { sent, response };
  };
  const first = await send();
  if (first.response.status !== 401) return first.response;
  // A later refusal of the same old pass must keep a fresh pass another request already minted.
  if (token === first.sent) {
    token = null;
    expiresAt = 0;
  }
  const retry = await send();
  return retry.response;
}

if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  (window as unknown as { __myCallHelperSessionFetch?: typeof sessionFetch }).__myCallHelperSessionFetch = sessionFetch;
}