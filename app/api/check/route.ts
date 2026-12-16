import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { CHECK_MAX_BODY_BYTES, handleCheckRequest } from "@/lib/server/scam-check/check-route";

// POST /mycallhelper/api/check — the in-call check (#21, slice 07 wave B).
// Deploy gate (#2): session token, rate limits, same-origin (slice 10 / #45).
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const gate = guardPaidRoute(request, "check", {
    maxBodyBytes: CHECK_MAX_BODY_BYTES,
  });
  if (!gate.ok) return gate.response;
  return handleCheckRequest(request);
}
