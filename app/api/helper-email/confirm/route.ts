import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperConfirmRequest, HELPER_CONFIRM_MAX_BODY_BYTES } from "@/lib/server/helper-email/confirm-handler";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "helper_confirm", { maxBodyBytes: HELPER_CONFIRM_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperConfirmRequest(request, gate.clientKey);
}

export async function POST(request: Request): Promise<Response> {
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "helper_confirm", { maxBodyBytes: HELPER_CONFIRM_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperConfirmRequest(request, gate.clientKey);
}
