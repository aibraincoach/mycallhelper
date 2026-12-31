import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperConfirmRequest, HELPER_CONFIRM_MAX_BODY_BYTES } from "@/lib/server/helper-email/confirm-handler";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const gate = guardPaidRoute(request, "helper_confirm", { maxBodyBytes: HELPER_CONFIRM_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperConfirmRequest(request, gate.clientKey);
}

export async function POST(request: Request): Promise<Response> {
  const gate = guardPaidRoute(request, "helper_confirm", { maxBodyBytes: HELPER_CONFIRM_MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperConfirmRequest(request, gate.clientKey);
}
