import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

if (typeof window !== "undefined") {
  throw new Error("lib/server/deploy-gate/session-token.ts is server-only.");
}

export const SESSION_HEADER = "x-mch-session";
export const TOKEN_TTL_MS = 10 * 60 * 1000;

export function getSessionSecret(): string {
  const value = process.env.SESSION_SECRET;
  if (!value) throw new Error("SESSION_SECRET is not set");
  return value;
}

function sign(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function mintSessionToken(now = Date.now(), secret = getSessionSecret()): { token: string; expiresAt: number; id: string } {
  const id = randomBytes(16).toString("hex");
  const exp = now + TOKEN_TTL_MS;
  const payloadB64 = Buffer.from(JSON.stringify({ id, iat: now, exp })).toString("base64url");
  const token = `${payloadB64}.${sign(payloadB64, secret)}`;
  return { token, expiresAt: exp, id };
}

export function verifySessionToken(
  token: string,
  now = Date.now(),
  secret = getSessionSecret(),
): { ok: true; id: string } | { ok: false; reason: "malformed" | "bad_sig" | "expired" } {
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false, reason: "malformed" };
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return { ok: false, reason: "malformed" };
  const expected = sign(payloadB64, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "bad_sig" };
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as { id?: string; exp?: number };
    if (typeof payload.id !== "string" || typeof payload.exp !== "number" || now >= payload.exp) {
      return { ok: false, reason: "expired" };
    }
    return { ok: true, id: payload.id };
  } catch {
    return { ok: false, reason: "malformed" };
  }
}