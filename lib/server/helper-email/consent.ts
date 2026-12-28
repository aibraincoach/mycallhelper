import { createHmac, timingSafeEqual } from "node:crypto";
import { getSessionSecret } from "@/lib/server/deploy-gate/session-token";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/consent.ts is server-only.");
}

/** Contact reads and writes. Sending stays on RESEND_API_KEY. */
export const RESEND_CONTACTS_API_KEY_ENV = "RESEND_CONTACTS_API_KEY";

const PROPERTIES_URL = "https://api.resend.com/contact-properties?limit=100";
const CONTACTS_URL = "https://api.resend.com/contacts";
const CONSENT_KEY = "helper_consent";
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_LABEL = "helper-invite-v1";

export type ConsentAnswer = "yes" | "no" | "unanswered" | "lookup_failed";

/**
 * The consent switch has three positions. Off = no contact key, or Resend
 * answered and helper_consent isn't in the list. On = the key is set and the
 * property exists. Unknown = the key is set but the list call failed or timed
 * out: "can't tell" is not "off", so summaries wait and invite/confirm refuse.
 */
export type ConsentSwitch = "on" | "off" | "unknown";

/** Both lookups together get at most this long; a hanging Resend must never hold up a STOP email. */
export const CONSENT_LOOKUP_TIMEOUT_MS = 2000;

/** The yes/no write gets its own limit: nothing urgent waits on it. */
export const CONSENT_WRITE_TIMEOUT_MS = 8000;

export type InviteClaims = {
  email: string;
  helperName: string;
  personFirstName: string;
};

type ConsentDeps = {
  fetchImpl?: typeof fetch;
  contactsKey?: string;
  /** Shared deadline for the lookups; an abort counts as a failed lookup. */
  signal?: AbortSignal;
};

/** A property once seen is remembered by the server instance, saving a request at STOP. */
let propertySeen = false;

/** Test-only: forget the remembered property. */
export function resetConsentCacheForTests(): void {
  propertySeen = false;
}

export function contactsApiKey(override?: string): string | undefined {
  const key = (override ?? process.env.RESEND_CONTACTS_API_KEY)?.trim();
  return key || undefined;
}

function contactHeaders(key: string): HeadersInit {
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

/**
 * Read the consent switch. On only when the contact key is set and Resend
 * already has the helper_consent property. Off when the key is missing, or
 * Resend answers and the property isn't in the list. Unknown when the key is
 * set but the list call fails or times out.
 */
export async function consentSwitchState(deps: ConsentDeps = {}): Promise<ConsentSwitch> {
  const key = contactsApiKey(deps.contactsKey);
  if (!key) return "off";
  if (propertySeen) return "on";
  const fetchImpl = deps.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(PROPERTIES_URL, {
      method: "GET",
      headers: contactHeaders(key),
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
    if (!response.ok) return "unknown";
    // An unreadable or oddly shaped body is "can't tell", never "off": the
    // first would send a summary nobody agreed to.
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return "unknown";
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return "unknown";
    const listed = body as { data?: unknown; has_more?: unknown };
    // Off only for a well-formed complete list without the key. A partial
    // page (has_more) can't prove the property is missing: can't tell.
    if (!Array.isArray(listed.data)) return "unknown";
    const wellFormed = listed.data.every(
      (row) => typeof row === "object" && row !== null && typeof (row as { key?: unknown }).key === "string",
    );
    const present = listed.data.some((row) => (row as { key?: unknown }).key === CONSENT_KEY);
    if (present) propertySeen = true;
    if (present) return "on";
    // Off only when has_more is exactly false: anything missing or odd, and
    // a partial page, can't prove the property is missing.
    if (!wellFormed || listed.has_more !== false) return "unknown";
    return "off";
  } catch {
    return "unknown";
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
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
    if (response.status === 404) return "unanswered";
    if (!response.ok) return "lookup_failed";
    // An unreadable or oddly shaped body is "can't tell": the old fallback
    // forgot a no and treated it as unanswered.
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return "lookup_failed";
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return "lookup_failed";
    // The answer counts only if it's a contact object for the address asked
    // about, with a properties object.
    const contact = body as { object?: unknown; email?: unknown; properties?: unknown };
    if (contact.object !== "contact") return "lookup_failed";
    if (
      typeof contact.email !== "string" ||
      contact.email.trim().toLowerCase() !== email.trim().toLowerCase()
    ) {
      return "lookup_failed";
    }
    const props = contact.properties;
    // Missing, null or oddly shaped properties: can't tell. Only an absent
    // entry, null, "" or an entry whose value is null or "" is unanswered.
    if (props === undefined || props === null) return "lookup_failed";
    if (typeof props !== "object" || Array.isArray(props)) return "lookup_failed";
    const entry = (props as Record<string, unknown>)[CONSENT_KEY];
    if (entry === undefined || entry === null) return "unanswered";
    if (typeof entry === "string") {
      if (entry === "yes" || entry === "no") return entry;
      return entry === "" ? "unanswered" : "lookup_failed";
    }
    if (typeof entry === "object" && entry !== null && !Array.isArray(entry)) {
      const value = (entry as { value?: unknown }).value;
      if (value === "yes" || value === "no") return value;
      // An entry without "value" is lookup_failed; null and "" stay unanswered.
      if (value === null || value === "") return "unanswered";
    }
    return "lookup_failed";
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
  const withSignal = (init: RequestInit): RequestInit => (deps.signal ? { ...init, signal: deps.signal } : init);
  try {
    const existing = await fetchImpl(
      `${CONTACTS_URL}/${encodeURIComponent(address)}`,
      withSignal({ method: "GET", headers: contactHeaders(key) }),
    );
    if (existing.ok) {
      const patched = await fetchImpl(
        `${CONTACTS_URL}/${encodeURIComponent(address)}`,
        withSignal({ method: "PATCH", headers: contactHeaders(key), body: JSON.stringify({ properties }) }),
      );
      if (patched.ok) propertySeen = true;
      return patched.ok;
    }
    if (existing.status !== 404) return false;
    const created = await fetchImpl(
      CONTACTS_URL,
      withSignal({ method: "POST", headers: contactHeaders(key), body: JSON.stringify({ email: address, properties }) }),
    );
    if (created.ok) propertySeen = true;
    return created.ok;
  } catch {
    return false;
  }
}

/**
 * Invite links and status tickets share the shape but never each other's
 * label: a status ticket is refused at /confirm and an invite token at
 * /status, so a phone can never press its status check as an answer.
 */
const STATUS_TICKET_LABEL = "helper-status-v1";

export type StatusTicketClaims = {
  email: string;
};

function sign(label: string, payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(`${label}.${payloadB64}`).digest("base64url");
}

function mintToken(label: string, payload: Record<string, unknown>, now: number, secret: string): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${payloadB64}.${sign(label, payloadB64, secret)}`;
}

export function mintInviteToken(claims: InviteClaims, now = Date.now(), secret = getSessionSecret()): string {
  return mintToken(
    TOKEN_LABEL,
    {
      label: TOKEN_LABEL,
      email: claims.email.trim().toLowerCase(),
      helperName: claims.helperName,
      personFirstName: claims.personFirstName,
      exp: now + TOKEN_TTL_MS,
    },
    now,
    secret,
  );
}

/** The /status ticket: holds the address, never the helper's link token. */
export function mintStatusTicket(email: string, now = Date.now(), secret = getSessionSecret()): string {
  return mintToken(
    STATUS_TICKET_LABEL,
    { label: STATUS_TICKET_LABEL, email: email.trim().toLowerCase(), exp: now + TOKEN_TTL_MS },
    now,
    secret,
  );
}

type VerifiedInvite =
  | { ok: true; claims: InviteClaims; expired: boolean }
  | { ok: false };

function verifyLabeledToken(
  token: string,
  label: string,
  now: number,
  secret: string,
): { ok: true; payload: Record<string, unknown>; expired: boolean } | { ok: false } {
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false };
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return { ok: false };
  const expected = sign(label, payloadB64, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false };
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as Record<string, unknown>;
    if (payload.label !== label || typeof payload.exp !== "number") return { ok: false };
    return { ok: true, payload, expired: now >= payload.exp };
  } catch {
    return { ok: false };
  }
}

/**
 * A good signature still verifies past expiry; the handler decides: an
 * expired link still stops, but no longer agrees.
 */
export function verifyInviteToken(
  token: string,
  now = Date.now(),
  secret = getSessionSecret(),
): VerifiedInvite {
  const verified = verifyLabeledToken(token, TOKEN_LABEL, now, secret);
  if (!verified.ok) return { ok: false };
  const payload = verified.payload;
  if (
    typeof payload.email !== "string" ||
    typeof payload.helperName !== "string" ||
    typeof payload.personFirstName !== "string"
  ) {
    return { ok: false };
  }
  return {
    ok: true,
    expired: verified.expired,
    claims: {
      email: payload.email,
      helperName: payload.helperName,
      personFirstName: payload.personFirstName,
    },
  };
}

export function verifyStatusTicket(
  ticket: string,
  now = Date.now(),
  secret = getSessionSecret(),
): { ok: true; claims: StatusTicketClaims } | { ok: false } {
  const verified = verifyLabeledToken(ticket, STATUS_TICKET_LABEL, now, secret);
  // A status ticket can only read an answer. A good signature remains valid
  // across the old 30-day expiry, so a waiting helper is not invited again.
  if (!verified.ok) return { ok: false };
  if (typeof verified.payload.email !== "string") return { ok: false };
  return { ok: true, claims: { email: verified.payload.email } };
}

export function helperConfirmUrl(request: Request, token: string, action: "agree" | "stop"): string {
  // The token rides after "#": the browser never sends that part to a server,
  // so it stays out of server logs. The action only tells the page in
  // PR (2) what to show; opening the link records nothing, the answer is
  // always a press that sends a POST.
  return `${new URL(request.url).origin}/helper/confirm#t=${encodeURIComponent(token)}&a=${action}`;
}
