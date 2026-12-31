import { admissionFor } from "@/lib/server/deploy-gate/admission-context";
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperLinkCheckRequest, HELPER_CONFIRM_MAX_BODY_BYTES } from "@/lib/server/helper-email/confirm-handler";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "helper_status", { maxBodyBytes: HELPER_CONFIRM_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperLinkCheckRequest(request, admissionFor(request,"helper_status",gate.tokenId));
}
