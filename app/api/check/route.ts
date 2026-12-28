import { after } from "next/server";
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { alarmsSettled } from "@/lib/server/scam-check/alarm";
import { CHECK_MAX_BODY_BYTES, handleCheckRequest } from "@/lib/server/scam-check/check-route";

// POST /api/check — the in-call check (#21, slice 07 wave B).
// Deploy gate (#2): session token, rate limits, same-origin (slice 10 / #45).
export const dynamic = "force-dynamic";
// Worst case is 21 s (6 s Nexus, then 15 s Astra), so the limit is set here rather than
// left to the hosting default. 30 s is allowed on every Vercel plan.
export const maxDuration = 30;

export async function POST(request: Request): Promise<Response> {
  // An alarm email started by this request finishes after the answer.
  after(() => alarmsSettled());
  const gate = guardPaidRoute(request, "check", {
    maxBodyBytes: CHECK_MAX_BODY_BYTES,
  });
  if (!gate.ok) return gate.response;
  return handleCheckRequest(request);
}
