// Slice 17 (#82): limits on minting session tokens (GET /api/session).

import { checkSlidingWindow, pruneWindows, type RateLimitConfig, type RateLimitWindow } from "./rate-limit";
import { clientIp, sameOrigin, trustedOrigin } from "./origin";
import { hashClientKey } from "./paid-route-guard";

if (typeof window !== "undefined") {
  throw new Error("lib/server/deploy-gate/mint-guard.ts is server-only.");
}

/**
 * A page load mints once, and a tab renews about every 8 minutes. 60 per 10
 * minutes per IP (PM decision) leaves room for a shared address (a care home,
 * a library) with several people using the app.
 */
export const MINT_LIMIT: RateLimitConfig = { limit: 60, windowMs: 10 * 60 * 1000 };

/**
 * The limit in force. MCH_MINT_LIMIT overrides it for the test server only:
 * one Playwright process loads hundreds of pages from one IP. Unset in
 * production.
 */
export function mintLimit(): RateLimitConfig {
  // The test servers' override never applies in production.
  if (process.env.NODE_ENV === "production") return MINT_LIMIT;
  const override = Number(process.env.MCH_MINT_LIMIT);
  return Number.isInteger(override) && override > 0 ? { ...MINT_LIMIT, limit: override } : MINT_LIMIT;
}

const mintBuckets = new Map<string, RateLimitWindow>();

/**
 * A browser's own fetch: a trusted or same-host Origin, same-origin fetch
 * metadata, or (older browsers without fetch metadata) a same-site Referer.
 * A request with none of these is refused on this route only.
 */
function browserFetch(request: Request): boolean {
  if (!sameOrigin(request)) return false;
  if (request.headers.get("origin")) return true;
  if (request.headers.get("sec-fetch-site") === "same-origin") return true;
  if (request.headers.get("sec-fetch-site")) return false;
  const referer = request.headers.get("referer");
  if (!referer) return false;
  return trustedOrigin(referer, request.headers.get("host"));
}

function refuse(status: number, error: string, reason: string, clientKey: string): Response {
  console.log(JSON.stringify({ t: new Date().toISOString(), event: "session_mint_refusal", reason, clientKey }));
  return new Response(JSON.stringify({ ok: false, error }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** Returns a refusal Response, or null when the mint may go ahead. */
export function guardMint(request: Request, now: number = Date.now()): Response | null {
  const ip = clientIp(request);
  const clientKey = hashClientKey(ip);
  if (!browserFetch(request)) return refuse(403, "forbidden", "not_browser_fetch", clientKey);
  const limit = mintLimit();
  pruneWindows(mintBuckets, limit.windowMs, now);
  const result = checkSlidingWindow(mintBuckets.get(ip) ?? { timestamps: [] }, limit, now);
  mintBuckets.set(ip, result.state);
  if (!result.allowed) return refuse(429, "rate_limited", "rate_limited_ip", clientKey);
  return null;
}

/** Tests only. */
export function resetMintBucketsForTests(): void {
  mintBuckets.clear();
}
