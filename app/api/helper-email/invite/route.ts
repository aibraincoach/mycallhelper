import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperInviteRequest, HELPER_INVITE_MAX_BODY_BYTES } from "@/lib/server/helper-email/invite-handler";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "helper_invite", { maxBodyBytes: HELPER_INVITE_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperInviteRequest(request, gate.clientKey);
}
