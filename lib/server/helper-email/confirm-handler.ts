import type { AdmissionContext } from "@/lib/server/deploy-gate/admission-context";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { takeProviderCall, breakerResponse } from "@/lib/server/deploy-gate/paid-route-guard";
import { sanitizePersonFirstName } from "@/lib/helper-email/person-name";
import {
  CONSENT_LOOKUP_TIMEOUT_MS,
  CONSENT_WRITE_TIMEOUT_MS,
  consentSwitchState,
  verifyInviteToken,
  writeHelperConsent,
} from "./consent";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/confirm-handler.ts is server-only.");
}

export const HELPER_CONFIRM_MAX_BODY_BYTES = 8_192;

export type HelperConfirmDeps = {
  admission?: AdmissionContext;
  fetchImpl?: typeof fetch;
  contactsKey?: string;
  log?: (entry: Record<string, unknown>) => void;
};

function json(status: number, body: object): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** Check a link before displaying any of its names. This never reads or
 * writes a contact, and works even while the contact switch is off. */
export async function handleHelperLinkCheckRequest(request: Request, admission?: AdmissionContext): Promise<Response> {
  const read = await readJsonBody(request, HELPER_CONFIRM_MAX_BODY_BYTES);
  if (!read.ok) return json(read.status, { ok: false, error: read.status === 413 ? "too_long" : "invalid_json" });
  const raw = read.value;
  if (!raw || typeof raw !== "object") return json(400, { ok: false, error: "invalid_body" });
  const { token, action } = raw as Record<string, unknown>;
  if (typeof token !== "string" || !token || (action !== "agree" && action !== "stop")) {
    return json(400, { ok: false, error: "invalid_body" });
  }
  if (!takeProviderCall("helper_status")) return breakerResponse();
  if (admission?.mode !== "off") void admission?.reserve("resend","helper_status","resend",1n,true);
  const verified = verifyInviteToken(token);
  if (!verified.ok) return json(403, { ok: false, error: "bad_link" });
  if (verified.expired && action === "agree") return json(410, { ok: false, error: "gone" });
  return json(200, { ok: true, personFirstName: sanitizePersonFirstName(verified.claims.personFirstName) });
}

export async function handleHelperConfirmRequest(
  request: Request,
  clientKey: string,
  deps: HelperConfirmDeps = {},
): Promise<Response> {
  const log = deps.log ?? ((entry) => console.log(JSON.stringify(entry)));

  // A GET, including a mail scanner, records nothing.
  if (request.method !== "POST") {
    log({ t: new Date().toISOString(), route: "helper_confirm", clientKey, status: "method_not_allowed" });
    return json(405, { ok: false, error: "method_not_allowed" });
  }

  const lookupSignal = AbortSignal.timeout(CONSENT_LOOKUP_TIMEOUT_MS);
  const switchState = await consentSwitchState({
    fetchImpl: deps.fetchImpl,
    contactsKey: deps.contactsKey,
    signal: lookupSignal,
  });
  if (switchState !== "on") {
    const unknown = switchState === "unknown";
    log({ t: new Date().toISOString(), route: "helper_confirm", clientKey, status: unknown ? "switch_unknown" : "switch_off" });
    return json(503, { ok: false, error: unknown ? "confirm_unavailable" : "disabled" });
  }

  const read = await readJsonBody(request, HELPER_CONFIRM_MAX_BODY_BYTES);
  if (!read.ok) {
    return read.status === 413 ? json(413, { ok: false, error: "too_long" }) : json(400, { ok: false, error: "invalid_json" });
  }
  const raw = read.value;
  if (!raw || typeof raw !== "object") return json(400, { ok: false, error: "invalid_body" });
  const o = raw as Record<string, unknown>;
  const token = typeof o.token === "string" ? o.token : "";
  const action = o.action;
  if (!token || (action !== "agree" && action !== "stop")) {
    return json(400, { ok: false, error: "invalid_body" });
  }

  const verified = verifyInviteToken(token);
  if (!verified.ok) {
    log({ t: new Date().toISOString(), route: "helper_confirm", clientKey, status: "bad_link" });
    return json(403, { ok: false, error: "bad_link" });
  }
  // An expired link with a good signature still stops, so a late Stop press
  // is honoured; it no longer agrees, so an old Yes press can't opt anyone in.
  if (verified.expired && action === "agree") {
    log({ t: new Date().toISOString(), route: "helper_confirm", clientKey, status: "expired_link" });
    return json(410, { ok: false, error: "gone" });
  }

  if (!takeProviderCall("helper_confirm")) return breakerResponse();

  const answer = action === "agree" ? "yes" : "no";
  // The answer needs up to three Resend requests behind one user press, so the
  // write gets its own limit; the 2 seconds stay for the STOP path.
  const wrote = await writeHelperConsent(verified.claims.email, answer, {
    fetchImpl: deps.fetchImpl,
    contactsKey: deps.contactsKey,
    signal: AbortSignal.timeout(CONSENT_WRITE_TIMEOUT_MS),
  });
  if (deps.admission?.mode !== "off") void deps.admission?.reserve("resend","helper_confirm","resend",1n,true);
  log({
    t: new Date().toISOString(),
    route: "helper_confirm",
    clientKey,
    status: wrote ? answer : "write_failed",
  });
  if (!wrote) return json(503, { ok: false, error: "write_failed" });
  return json(200, { ok: true, answer });
}
