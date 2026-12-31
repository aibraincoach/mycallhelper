import { createHash } from "node:crypto";
import { raiseAlarm, type AlarmOperation } from "@/lib/server/scam-check/alarm";
import { checkSlidingWindow, pruneWindows, type RateLimitConfig, type RateLimitWindow } from "./rate-limit";
import { clientIp, sameOrigin } from "./origin";
import { SESSION_HEADER, verifySessionToken } from "./session-token";

if (typeof window !== "undefined") {
  throw new Error("lib/server/deploy-gate/paid-route-guard.ts is server-only.");
}

export type PaidRouteKind = "transcription_secret" | "check" | "summary" | "helper_email" | "helper_invite" | "helper_confirm" | "helper_status";

/**
 * What the hourly breakers count: each paid route, plus `check_astra` (slice
 * 37), the Astra fallback inside a check. Nexus answers most checks at no
 * OpenAI cost; only the Astra fallback spends the OpenAI credit, so it has its
 * own ceiling below the route's. Slice 50: `summary_astra` is the same for the
 * summary, which now runs on Nexus with Astra as the fallback.
 */
export type BreakerKind = PaidRouteKind | "check_astra" | "summary_astra";

const ROUTE_LIMITS: Record<PaidRouteKind, RateLimitConfig> = {
  transcription_secret: { limit: 6, windowMs: 10 * 60 * 1000 },
  check: { limit: 40, windowMs: 60 * 1000 },
  summary: { limit: 6, windowMs: 10 * 60 * 1000 },
  helper_email: { limit: 6, windowMs: 10 * 60 * 1000 },
  helper_invite: { limit: 6, windowMs: 10 * 60 * 1000 },
  helper_confirm: { limit: 6, windowMs: 10 * 60 * 1000 },
  helper_status: { limit: 6, windowMs: 10 * 60 * 1000 },
};

/** The longest rate-limit window above; windows older than this are dropped. */
const MAX_WINDOW_MS = 10 * 60 * 1000;

/**
 * Circuit breaker (#82, PM decisions): provider calls per clock hour per server
 * instance. Only requests that actually reach the provider count, so refused or
 * malformed requests (which cost nothing) cannot trip it. Past it the route
 * returns 503 until the hour rolls, and one alarm is raised. One place to raise
 * them if launch traffic needs more.
 *
 * Prices read 2026-12-28: gpt-6.3-astra Standard short context is $8.00 input,
 * $40.00 output, and $0.40 cached input per 1M tokens; gpt-live-transcribe is
 * $0.017 a minute. Saved runs costed at those Astra rates: one Astra check
 * $0.0131; one Astra summary $0.0125 to $0.0144.
 * The counts are PER SERVER INSTANCE, held in this process's memory: there is
 * no shared store, so the real worst case is these numbers times the number of
 * warm instances. That is why they are low.
 * Hourly worst case, one server instance, ceilings unchanged, measured Astra sizes:
 * - check_astra: the Astra fallback, 400 × $0.0131 = $5.24
 * - check: all checks; bounds load, no longer the money limit.
 * - summary_astra: the summary's Astra calls (fallback, or primary when
 *   SUMMARY_PROVIDER=astra); 60 × $0.0144 = $0.86. Astra together about $6.10
 *   an hour.
 * - transcription_secret: $0.017 a minute. One 60-minute session is $1.02.
 *   The ceiling counts 60 secret mints an hour.
 * - summary: the summary route's ceiling; summary_astra matches it.
 * - helper_email: not OpenAI; unchanged.
 * - helper_invite, helper_confirm and helper_status: issue 328, same hourly ceiling as helper_email.
 */
export const PAID_ROUTE_HOURLY_CEILING: Record<BreakerKind, number> = {
  check_astra: 400,
  check: 1200,
  summary_astra: 60,
  transcription_secret: 60,
  summary: 60,
  helper_email: 60,
  helper_invite: 60,
  helper_confirm: 60,
  // Round 2.8: 60 an hour is one check a minute for all people together, and
  // it sends an alarm. 600 holds a 5-minute poll for hundreds of people on
  // one instance. The per-person rate limit above does not change.
  helper_status: 600,
};

const HOUR_MS = 60 * 60 * 1000;
const breakers = new Map<BreakerKind, { hour: number; count: number }>();

function breakerState(route: BreakerKind, now: number): { hour: number; count: number } {
  const hour = Math.floor(now / HOUR_MS);
  const current = breakers.get(route);
  return current && current.hour === hour ? current : { hour, count: 0 };
}

/** True when this hour's ceiling is already reached. Counts nothing. */
function breakerOpen(route: BreakerKind, now: number): boolean {
  return breakerState(route, now).count >= PAID_ROUTE_HOURLY_CEILING[route];
}

/**
 * Call immediately before the provider call (OpenAI, Resend), after every
 * check that can refuse the request for free. Counts one provider call; false
 * (with one alarm per process) when the hour's ceiling is reached, and the
 * caller then answers {@link breakerResponse} without calling the provider.
 */
export function takeProviderCall(route: BreakerKind, now: number = Date.now(), operation?: AlarmOperation): boolean {
  const state = breakerState(route, now);
  if (state.count >= PAID_ROUTE_HOURLY_CEILING[route]) {
    breakers.set(route, state);
    console.log(JSON.stringify({ t: new Date(now).toISOString(), route, status: "refused", reason: "hourly_ceiling" }));
    raiseAlarm({ kind: `breaker_${route}`, operation, at: now });
    return false;
  }
  breakers.set(route, { hour: state.hour, count: state.count + 1 });
  return true;
}

/** Issue 400: keep the last 20 shared helper-email calls in the hour for STOP. */
export const HELPER_EMAIL_STOP_RESERVE = 20;

export function takeHelperEmailProviderCall(trigger: "summary" | "stop", now: number = Date.now()): boolean {
  const count = breakerState("helper_email", now).count;
  const ceiling = PAID_ROUTE_HOURLY_CEILING.helper_email;
  if (trigger === "summary" && count >= ceiling - HELPER_EMAIL_STOP_RESERVE && count < ceiling) {
    // The STOP reserve is still available, so the hourly breaker has not opened.
    console.log(JSON.stringify({ t: new Date(now).toISOString(), route: "helper_email", status: "refused", reason: "stop_reserve" }));
    return false;
  }
  return takeProviderCall("helper_email", now, trigger === "stop" ? "helper_email_stop" : "helper_email_summary");
}

/** The 503 a route returns while its breaker is open. */
export function breakerResponse(): Response {
  return jsonError(503, "busy");
}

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
  pruneWindows(store, MAX_WINDOW_MS, now);
  const current = store.get(key) ?? { timestamps: [] };
  const result = checkSlidingWindow(current, config, now);
  store.set(key, result.state);
  return result.allowed;
}

export type GuardPaidRouteOptions = {
  alarmOperation?: AlarmOperation;
  now?: () => number;
  maxBodyBytes?: number;
  /** Test-only: replace in-memory bucket stores. */
  stores?: { token?: BucketStore; ip?: BucketStore };
};

export type GuardPaidRouteResult =
  | { ok: true; tokenId: string; clientKey: string }
  | { ok: false; response: Response; breaker?: true };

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
  // Already tripped this hour: refuse early. Counting happens at the provider call.
  if (breakerOpen(route, now)) {
    logPaidRouteRefusal(route, "hourly_ceiling", keyedClient);
    raiseAlarm({ kind: `breaker_${route}`, operation: options.alarmOperation, at: now, logOnly: route === "helper_email" });
    return { ok: false, response: jsonError(503, "busy"), breaker: true };
  }

  return { ok: true, tokenId: verified.id, clientKey: keyedClient };
}

/** Allow tests to reset process-wide buckets between cases. */
export function resetPaidRouteBucketsForTests(): void {
  tokenBuckets.clear();
  ipBuckets.clear();
  breakers.clear();
}

/** Tests only: reset the hourly breakers. */
export function resetBreakersForTests(): void {
  breakers.clear();
}

/** Tests only: how many rate-limit windows are held. */
export function bucketCountsForTests(): { token: number; ip: number } {
  return { token: tokenBuckets.size, ip: ipBuckets.size };
}