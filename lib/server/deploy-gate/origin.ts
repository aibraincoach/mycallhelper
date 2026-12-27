import { isIP } from "node:net";

/** Same-origin check for browser-issued API calls (deploy gate + paid routes). */

const DEFAULT_TRUSTED_ORIGINS = [
  "https://www.antiscamtools.tech",
  "https://antiscamtools.tech",
  "https://mycallhelper.vercel.app",
];

function trustedOrigins(): string[] {
  const raw = process.env.TRUSTED_ORIGINS?.trim();
  if (!raw) return DEFAULT_TRUSTED_ORIGINS;
  return raw.split(",").map((part) => part.trim()).filter(Boolean);
}

function originMatchesTrusted(originUrl: URL): boolean {
  for (const entry of trustedOrigins()) {
    try {
      if (new URL(entry).origin === originUrl.origin) return true;
    } catch {
      // skip bad env entry
    }
  }
  return false;
}

function originAllowed(origin: string, host: string | null): boolean {
  try {
    const originUrl = new URL(origin);
    if (host && originUrl.host === host) return true;
    return originMatchesTrusted(originUrl);
  } catch {
    return false;
  }
}

/** True when `url`'s origin is this host or a trusted origin. */
export function trustedOrigin(url: string, host: string | null): boolean {
  return originAllowed(url, host);
}

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin) {
    return originAllowed(origin, host);
  }
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  return true;
}

function singleIp(value: string | null): string | null {
  const address = value?.trim();
  return address && isIP(address) ? address : null;
}

export function clientIp(request: Request): string {
  // Vercel's own address survives an X-Forwarded-For rewrite by a proxy.
  // Vercel also overwrites X-Forwarded-For, so a valid single address there
  // is a fallback when the platform-specific header is absent or malformed.
  const platform = singleIp(request.headers.get("x-vercel-forwarded-for"));
  if (platform) return platform;
  const forwarded = singleIp(request.headers.get("x-forwarded-for"));
  if (forwarded) return forwarded;
  if (process.env.VERCEL === "1" || request.headers.has("x-vercel-forwarded-for")) return "unknown";

  // Local servers may supply only x-real-ip.
  return singleIp(request.headers.get("x-real-ip")) ?? "unknown";
}