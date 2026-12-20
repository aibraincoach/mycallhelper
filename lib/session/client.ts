const SESSION_ROUTE = "/mycallhelper/api/session";
const RENEW_MS = 8 * 60 * 1000;
const SKEW_MS = 30_000;
/** A mint that never answers is a failed mint: callers (check, secret, summary) show an error and can retry. */
export const SESSION_FETCH_TIMEOUT_MS = 10_000;

let token: string | null = null;
let expiresAt = 0;
let renewTimer: ReturnType<typeof setInterval> | undefined;

async function fetchSession(): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SESSION_FETCH_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(SESSION_ROUTE, { credentials: "same-origin", signal: controller.signal });
  } catch (error) {
    throw new Error(`session: ${(error as Error)?.message ?? "network error"}`);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new Error(`session: HTTP ${response.status}`);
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
  await fetchSession();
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

/** fetch with the session header attached. */
export async function sessionFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set("x-mch-session", await ensureSession());
  return fetch(input, { ...init, headers });
}