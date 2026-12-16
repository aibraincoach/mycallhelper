import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { handleHelperEmailRequest } from "@/lib/server/helper-email/route-handler";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8_192;

export async function POST(request: Request): Promise<Response> {
  const gate = guardPaidRoute(request, "helper_email", { maxBodyBytes: MAX_BODY_BYTES });
  if (!gate.ok) return gate.response;
  return handleHelperEmailRequest(request, gate.clientKey);
}