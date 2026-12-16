import { createHash } from "node:crypto";
import { checkSlidingWindow, type RateLimitConfig, type RateLimitWindow } from "./rate-limit";
import { clientIp, sameOrigin } from "./origin";
import { SESSION_HEADER, verifySessionToken } from "./session-token";

if (typeof window !== "undefined") {
  throw new Error("lib/server/deploy-gate/paid-route-guard.ts is server-only.");
}

export type PaidRouteKind = "transcription_secret" | "check" | "summary" | "helper_email";

const ROUTE_LIMITS: Record<PaidRouteKind, RateLimitConfig> = {
  transcription_secret: { limit: 6, windowMs: 10 * 60 * 1000 },
  check: { limit: 40, windowMs: 60 * 1000 },
  summary: { limit: 6, windowMs: 10 * 60 * 1000 },
  helper_email: { limit: 6, windowMs: 10 * 60 * 1000 },
};

const DEFAULT_MAX_BODY_BYTES = 32_768;

type BucketStore = Map<string, RateLimitWindow>;

const tokenBuckets: BucketStore = new Map();
const ipBuckets: BucketStore = new Map();

export function hashClientKey(ip: string, tokenId?: string): string {
  return createHash("sha256").update(`${ip}|${tokenId ?? ""}`).digest("hex").slice(0, 16);
}

export function logPaidRouteRefusal(route: PaidRouteKind, reason: string, clientKey: string): void {
  console.log(
    JSON.stringify({
      t: new Date().toISOString(),
      event: "paid_route_refusal",
      route,
      reason,
      clientKey,
    }),
  );
}

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ ok: false, error }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function bumpBucket(store: BucketStore, key: string, config: RateLimitConfig, now: number): boolean {
  const current = store.get(key) ?? { timestamps: [] };
  const result = checkSlidingWindow(current, config, now);
  store.set(key, result.state);
  return result.allowed;
}

export type GuardPaidRouteOptions = {
  now?: () => number;
  maxBodyBytes?: number;
  /** Test-only: replace in-memory bucket stores. */
  stores?: { token?: BucketStore; ip?: BucketStore };
};

export type GuardPaidRouteResult =
  | { ok: true; tokenId: string; clientKey: string }
  | { ok: false; response: Response };

/**
 * Deploy gate (#2, #26): origin, optional body cap, session token, per-token and per-IP limits.
 * On refusal: structured log, no provider call.
 */
export function guardPaidRoute(
  request: Request,
  route: PaidRouteKind,
  options: GuardPaidRouteOptions = {},
): GuardPaidRouteResult {
  const nowFn = options.now ?? Date.now;
  const now = nowFn();
  const ip = clientIp(request);
  const clientKey = hashClientKey(ip);

  if (!sameOrigin(request)) {
    logPaidRouteRefusal(route, "forbidden_origin", clientKey);
    return { ok: false, response: jsonError(403, "forbidden") };
  }

  const maxBody = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const len = Number(contentLength);
    if (Number.isFinite(len) && len > maxBody) {
      logPaidRouteRefusal(route, "body_too_large", clientKey);
      return { ok: false, response: jsonError(413, "too_long") };
    }
  }

  const rawToken = request.headers.get(SESSION_HEADER);
  if (!rawToken) {
    logPaidRouteRefusal(route, "missing_token", clientKey);
    return { ok: false, response: jsonError(401, "unauthorized") };
  }

  const verified = verifySessionToken(rawToken, now);
  if (!verified.ok) {
    logPaidRouteRefusal(route, `invalid_token_${verified.reason}`, clientKey);
    return { ok: false, response: jsonError(401, "unauthorized") };
  }

  const keyedClient = hashClientKey(ip, verified.id);
  const limits = ROUTE_LIMITS[route];
  const tokenStore = options.stores?.token ?? tokenBuckets;
  const ipStore = options.stores?.ip ?? ipBuckets;
  const tokenKey = `${route}:token:${verified.id}`;
  const ipKey = `${route}:ip:${ip}`;

  if (!bumpBucket(tokenStore, tokenKey, limits, now)) {
    logPaidRouteRefusal(route, "rate_limited_token", keyedClient);
    return { ok: false, response: jsonError(429, "rate_limited") };
  }
  if (!bumpBucket(ipStore, ipKey, limits, now)) {
    logPaidRouteRefusal(route, "rate_limited_ip", keyedClient);
    return { ok: false, response: jsonError(429, "rate_limited") };
  }

  return { ok: true, tokenId: verified.id, clientKey: keyedClient };
}

/** Allow tests to reset process-wide buckets between cases. */
export function resetPaidRouteBucketsForTests(): void {
  tokenBuckets.clear();
  ipBuckets.clear();
}