import { createHmac, timingSafeEqual } from "node:crypto";
import { getSessionSecret } from "@/lib/server/deploy-gate/session-token";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/consent.ts is server-only.");
}

/** Contact reads and writes. Sending stays on RESEND_API_KEY. */
export const RESEND_CONTACTS_API_KEY_ENV = "RESEND_CONTACTS_API_KEY";

const PROPERTIES_URL = "https://api.resend.com/contact-properties";
const CONTACTS_URL = "https://api.resend.com/contacts";
const CONSENT_KEY = "helper_consent";
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_LABEL = "helper-invite-v1";

export type ConsentAnswer = "yes" | "no" | "unanswered" | "lookup_failed";

export type InviteClaims = {
  email: string;
  helperName: string;
  personFirstName: string;
};

type ConsentDeps = {
  fetchImpl?: typeof fetch;
  contactsKey?: string;
};

export function contactsApiKey(override?: string): string | undefined {
  const key = (override ?? process.env.RESEND_CONTACTS_API_KEY)?.trim();
  return key || undefined;
}

function contactHeaders(key: string): HeadersInit {
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

function propertyValue(raw: unknown): string | undefined {
  if (typeof raw === "string") return raw;
  if (raw && typeof raw === "object" && "value" in raw && typeof (raw as { value: unknown }).value === "string") {
    return (raw as { value: string }).value;
  }
  return undefined;
}

/**
 * The consent switch is on only when the contact key is set and Resend already
 * has the helper_consent property. A missing key, a failed property list, or a
 * missing property leaves the switch off, so STOP emails still go out as today.
 */
export async function isHelperConsentSwitchOn(deps: ConsentDeps = {}): Promise<boolean> {
  const key = contactsApiKey(deps.contactsKey);
  if (!key) return false;
  const fetchImpl = deps.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(PROPERTIES_URL, { method: "GET", headers: contactHeaders(key) });
    if (!response.ok) return false;
    const body = (await response.json().catch(() => ({}))) as { data?: { key?: string }[] };
    return Array.isArray(body.data) && body.data.some((row) => row?.key === CONSENT_KEY);
  } catch {
    return false;
  }
}

export async function readHelperConsent(email: string, deps: ConsentDeps = {}): Promise<ConsentAnswer> {
  const key = contactsApiKey(deps.contactsKey);
  if (!key) return "lookup_failed";
  const fetchImpl = deps.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(`${CONTACTS_URL}/${encodeURIComponent(email.trim().toLowerCase())}`, {
      method: "GET",
      headers: contactHeaders(key),
    });
    if (response.status === 404) return "unanswered";
    if (!response.ok) return "lookup_failed";
    const body = (await response.json().catch(() => ({}))) as {
      properties?: Record<string, unknown>;
    };
    const value = propertyValue(body.properties?.[CONSENT_KEY]);
    if (value === "yes" || value === "no") return value;
    return "unanswered";
  } catch {
    return "lookup_failed";
  }
}

export async function writeHelperConsent(
  email: string,
  answer: "yes" | "no",
  deps: ConsentDeps = {},
): Promise<boolean> {
  const key = contactsApiKey(deps.contactsKey);
  if (!key) return false;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const address = email.trim().toLowerCase();
  const properties = { [CONSENT_KEY]: answer };
  try {
    const existing = await fetchImpl(`${CONTACTS_URL}/${encodeURIComponent(address)}`, {
      method: "GET",
      headers: contactHeaders(key),
    });
    if (existing.ok) {
      const patched = await fetchImpl(`${CONTACTS_URL}/${encodeURIComponent(address)}`, {
        method: "PATCH",
        headers: contactHeaders(key),
        body: JSON.stringify({ properties }),
      });
      return patched.ok;
    }
    if (existing.status !== 404) return false;
    const created = await fetchImpl(CONTACTS_URL, {
      method: "POST",
      headers: contactHeaders(key),
      body: JSON.stringify({ email: address, properties }),
    });
    return created.ok;
  } catch {
    return false;
  }
}

function sign(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(`${TOKEN_LABEL}.${payloadB64}`).digest("base64url");
}

export function mintInviteToken(claims: InviteClaims, now = Date.now(), secret = getSessionSecret()): string {
  const payloadB64 = Buffer.from(
    JSON.stringify({
      email: claims.email.trim().toLowerCase(),
      helperName: claims.helperName,
      personFirstName: claims.personFirstName,
      exp: now + TOKEN_TTL_MS,
    }),
  ).toString("base64url");
  return `${payloadB64}.${sign(payloadB64, secret)}`;
}

export function verifyInviteToken(
  token: string,
  now = Date.now(),
  secret = getSessionSecret(),
): { ok: true; claims: InviteClaims } | { ok: false } {
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false };
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return { ok: false };
  const expected = sign(payloadB64, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false };
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      email?: string;
      helperName?: string;
      personFirstName?: string;
      exp?: number;
    };
    if (
      typeof payload.email !== "string" ||
      typeof payload.helperName !== "string" ||
      typeof payload.personFirstName !== "string" ||
      typeof payload.exp !== "number" ||
      now >= payload.exp
    ) {
      return { ok: false };
    }
    return {
      ok: true,
      claims: {
        email: payload.email,
        helperName: payload.helperName,
        personFirstName: payload.personFirstName,
      },
    };
  } catch {
    return { ok: false };
  }
}

export function helperConfirmUrl(request: Request, token: string): string {
  return `${new URL(request.url).origin}/helper/confirm?t=${encodeURIComponent(token)}`;
}
