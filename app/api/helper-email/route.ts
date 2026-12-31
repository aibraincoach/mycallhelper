import { admissionFor } from "@/lib/server/deploy-gate/admission-context";
import { isHelperEmailEnabled } from "@/lib/server/helper-email/enabled";
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperEmailRequest, HELPER_EMAIL_MAX_BODY_BYTES } from "@/lib/server/helper-email/route-handler";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!isHelperEmailEnabled()) {
    return Response.json({ ok: false, error: "disabled" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  // An alarm email started by this request finishes after the answer.
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "helper_email", { maxBodyBytes: HELPER_EMAIL_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperEmailRequest(request, gate.clientKey, {admission:admissionFor(request,"helper_email",gate.tokenId)});
}