import { admissionFor } from "@/lib/server/deploy-gate/admission-context";
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { isHelperEmailEnabled } from "@/lib/server/helper-email/enabled";
import { contactsApiKey } from "@/lib/server/helper-email/consent";
import { handleHelperInviteRequest, HELPER_INVITE_MAX_BODY_BYTES } from "@/lib/server/helper-email/invite-handler";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  // Off-state invitations and missing contact keys never enter the paid-route gate.
  if (!isHelperEmailEnabled() || !contactsApiKey()) {
    return Response.json({ ok: false, error: "disabled" }, { headers: { "Cache-Control": "no-store" } });
  }
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "helper_invite", { maxBodyBytes: HELPER_INVITE_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperInviteRequest(request, gate.clientKey, {admission:admissionFor(request,"helper_invite",gate.tokenId)});
}
