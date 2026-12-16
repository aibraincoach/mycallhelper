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

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") ?? "unknown";
}