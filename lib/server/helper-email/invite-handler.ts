import type { AdmissionContext } from "@/lib/server/deploy-gate/admission-context";
import { createHmac } from "node:crypto";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { takeProviderCall, breakerResponse } from "@/lib/server/deploy-gate/paid-route-guard";
import { HELPER_EMAIL_LIMITS, NAME_CONTROL_CHARS } from "@/lib/helper-email/limits";
import { sanitizePersonFirstName } from "@/lib/helper-email/person-name";
import { getSessionSecret } from "@/lib/server/deploy-gate/session-token";
import { helperEmailFromAddress, isHelperEmailEnabled } from "./enabled";
import { composeHelperInvite } from "./invite-compose";
import {
  CONSENT_LOOKUP_TIMEOUT_MS,
  consentSwitchState,
  helperConfirmUrl,
  mintInviteToken,
  mintStatusTicket,
  readHelperConsent,
} from "./consent";
import { sendViaResend } from "./send";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/invite-handler.ts is server-only.");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const HELPER_INVITE_MAX_BODY_BYTES = 8_192;

export type HelperInviteDeps = {
  admission?: AdmissionContext;
  fetchImpl?: typeof fetch;
  apiKey?: string;
  contactsKey?: string;
  log?: (entry: Record<string, unknown>) => void;
};

/**
 * At most one invitation per address per day, across servers: Resend's
 * idempotency key from a keyed hash of the address plus the UTC day. The key
 * never holds the address itself. A second invite the same day reuses the key;
 * Resend answers a different body on that key with a 409, handled above.
 */
export function inviteIdempotencyKey(email: string, now: Date = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  const hash = createHmac("sha256", getSessionSecret()).update(email.trim().toLowerCase()).digest("hex").slice(0, 32);
  return `mch-invite-v1/${day}/${hash}`;
}

function json(status: number, body: object): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function handleHelperInviteRequest(
  request: Request,
  clientKey: string,
  deps: HelperInviteDeps = {},
): Promise<Response> {
  const log = deps.log ?? ((entry) => console.log(JSON.stringify(entry)));

  if (!isHelperEmailEnabled()) {
    log({ t: new Date().toISOString(), route: "helper_invite", clientKey, status: "disabled" });
    return json(200, { ok: false, error: "disabled" });
  }

  // The switch and the contact read share one 2-second signal; a hanging
  // Resend never holds up the answer.
  const lookupSignal = AbortSignal.timeout(CONSENT_LOOKUP_TIMEOUT_MS);
  const switchState = await consentSwitchState({
    fetchImpl: deps.fetchImpl,
    contactsKey: deps.contactsKey,
    signal: lookupSignal,
  });
  if (switchState !== "on") {
    const unknown = switchState === "unknown";
    log({ t: new Date().toISOString(), route: "helper_invite", clientKey, status: unknown ? "switch_unknown" : "switch_off" });
    return json(unknown ? 503 : 200, { ok: false, error: unknown ? "confirm_unavailable" : "disabled" });
  }

  const read = await readJsonBody(request, HELPER_INVITE_MAX_BODY_BYTES);
  if (!read.ok) {
    return read.status === 413 ? json(413, { ok: false, error: "too_long" }) : json(400, { ok: false, error: "invalid_json" });
  }
  const raw = read.value;
  if (!raw || typeof raw !== "object") return json(400, { ok: false, error: "invalid_body" });
  const o = raw as Record<string, unknown>;
  const helper = o.helper && typeof o.helper === "object" ? (o.helper as Record<string, unknown>) : null;
  const person = o.person && typeof o.person === "object" ? (o.person as Record<string, unknown>) : null;
  const helperName = typeof helper?.name === "string" ? helper.name.trim() : "";
  const email = typeof helper?.email === "string" ? helper.email.trim() : "";
  // The person's first name is optional: the invitation has provisional
  // fallback words until the designer approves them.
  const personFirstName = sanitizePersonFirstName(person?.firstName);
  // No URL refusal here: the name is defanged at composition, so J.Smith gets
  // an invitation while a web address arrives unlinked.
  if (
    !helperName ||
    [...helperName].length > HELPER_EMAIL_LIMITS.nameChars ||
    new RegExp(NAME_CONTROL_CHARS.source).test(helperName) ||
    !email ||
    email.length > HELPER_EMAIL_LIMITS.emailChars ||
    !EMAIL_RE.test(email)
  ) {
    return json(400, { ok: false, error: "invalid_body" });
  }

  // Resend is asked before any email goes out. Already yes: no email,
  // answer yes. Already no: no email, answer no; a no also ends invitations,
  // so a stranger can't send one every day. Can't tell: no email, 503, the
  // phone tries again later. Only unanswered reaches the send below.
  const consent = await readHelperConsent(email, {
    fetchImpl: deps.fetchImpl,
    contactsKey: deps.contactsKey,
    signal: lookupSignal,
  });
  const ticket = mintStatusTicket(email);
  if (consent === "yes" || consent === "no") {
    log({ t: new Date().toISOString(), route: "helper_invite", clientKey, status: `already_${consent}` });
    return json(200, { ok: true, answer: consent, ticket });
  }
  if (consent === "lookup_failed") {
    log({ t: new Date().toISOString(), route: "helper_invite", clientKey, status: "consent_unknown" });
    return json(503, { ok: false, error: "confirm_unavailable" });
  }

  // The switch can turn off while the provider contact lookup is pending.
  if (!isHelperEmailEnabled()) return json(200, { ok: false, error: "disabled" });
  if (!takeProviderCall("helper_invite")) return breakerResponse();
  if (deps.admission && deps.admission.mode !== "off" && (await deps.admission.admit() !== "granted" || await deps.admission.reserve("resend","helper_invite","resend",1n) !== "granted")) return breakerResponse();

  const token = mintInviteToken({ email, helperName, personFirstName: personFirstName ?? "" });
  const confirmUrl = helperConfirmUrl(request, token, "agree");
  const mail = composeHelperInvite({ helperName, personFirstName, confirmUrl });
  const result = await sendViaResend(
    {
      from: helperEmailFromAddress(),
      to: email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      idempotencyKey: inviteIdempotencyKey(email),
    },
    { fetchImpl: deps.fetchImpl, apiKey: deps.apiKey },
  );

  // A second invitation the same day sends nothing: Resend answers the same
  // key with a different body as a 409, which counts as already sent.
  if (!result.ok && result.conflict === "different_payload") {
    log({ t: new Date().toISOString(), route: "helper_invite", clientKey, status: "already_sent" });
    return json(200, { ok: true, alreadySent: true, ticket });
  }

  log({
    t: new Date().toISOString(),
    route: "helper_invite",
    clientKey,
    resendStatus: result.ok ? "ok" : result.conflict === "in_progress" ? "in_progress" : result.error,
  });

  if (!result.ok) return json(503, { ok: false, error: "send_failed" });
  return json(200, { ok: true, id: result.id, ticket });
}
