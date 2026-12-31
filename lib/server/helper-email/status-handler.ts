import type { AdmissionContext } from "@/lib/server/deploy-gate/admission-context";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { takeProviderCall, breakerResponse } from "@/lib/server/deploy-gate/paid-route-guard";
import {
  CONSENT_LOOKUP_TIMEOUT_MS,
  consentSwitchState,
  readHelperConsent,
  verifyStatusTicket,
} from "./consent";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/status-handler.ts is server-only.");
}

export const HELPER_STATUS_MAX_BODY_BYTES = 8_192;

export type HelperStatusDeps = {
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

/**
 * Issue 328 PR (2): the phone learns the answer from this route, never by
 * pressing the helper's link itself. The invite answer returns the ticket;
 * the address it holds decides: yes, no, waiting (unanswered) or unknown
 * (the lookup failed). A GET, including a mail scanner, records nothing.
 * Same guard and limits as the other helper routes; no address in the logs.
 */
export async function handleHelperStatusRequest(
  request: Request,
  clientKey: string,
  deps: HelperStatusDeps = {},
): Promise<Response> {
  const log = deps.log ?? ((entry) => console.log(JSON.stringify(entry)));

  if (request.method !== "POST") {
    log({ t: new Date().toISOString(), route: "helper_status", clientKey, status: "method_not_allowed" });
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
    log({ t: new Date().toISOString(), route: "helper_status", clientKey, status: unknown ? "switch_unknown" : "switch_off" });
    return json(unknown ? 503 : 200, { ok: false, error: unknown ? "confirm_unavailable" : "disabled" });
  }

  const read = await readJsonBody(request, HELPER_STATUS_MAX_BODY_BYTES);
  if (!read.ok) {
    return read.status === 413 ? json(413, { ok: false, error: "too_long" }) : json(400, { ok: false, error: "invalid_json" });
  }
  const raw = read.value;
  if (!raw || typeof raw !== "object") return json(400, { ok: false, error: "invalid_body" });
  const ticket = (raw as Record<string, unknown>).ticket;
  if (typeof ticket !== "string" || !ticket) return json(400, { ok: false, error: "invalid_body" });

  // An invite token here is refused: it answers at /confirm, not at /status.
  const verified = verifyStatusTicket(ticket);
  if (!verified.ok) {
    log({ t: new Date().toISOString(), route: "helper_status", clientKey, status: "bad_ticket" });
    return json(401, { ok: false, error: "invalid_ticket" });
  }

  if (!takeProviderCall("helper_status")) return breakerResponse();

  const consent = await readHelperConsent(verified.claims.email, {
    fetchImpl: deps.fetchImpl,
    contactsKey: deps.contactsKey,
    signal: lookupSignal,
  });
  if (deps.admission?.mode !== "off") void deps.admission?.reserve("resend","helper_status","resend",1n,true);
  const status = consent === "yes" ? "yes" : consent === "no" ? "no" : consent === "unanswered" ? "waiting" : "unknown";
  log({ t: new Date().toISOString(), route: "helper_status", clientKey, status });
  return json(200, { ok: true, status });
}
