import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperStatusRequest, HELPER_STATUS_MAX_BODY_BYTES } from "@/lib/server/helper-email/status-handler";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "helper_status", { maxBodyBytes: HELPER_STATUS_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperStatusRequest(request, gate.clientKey);
}
