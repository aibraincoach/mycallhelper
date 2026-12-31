import { admissionFor } from "@/lib/server/deploy-gate/admission-context";
import { verifyCallPass } from "@/lib/server/transcription-call";
import { safetyIdentifier } from "@/lib/server/deploy-gate/safety-identifier";
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { CHECK_MAX_BODY_BYTES, handleCheckRequest } from "@/lib/server/scam-check/check-route";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";

// POST /api/check — the in-call check (#21, slice 07 wave B).
// Deploy gate (#2): session token, rate limits, same-origin (slice 10 / #45).
export const dynamic = "force-dynamic";
// Worst case is 21 s (6 s Nexus, then 15 s Astra), so the limit is set here rather than
// left to the hosting default. 30 s is allowed on every Vercel plan.
export const maxDuration = 30;

export async function POST(request: Request): Promise<Response> {
  // An alarm email started by this request finishes after the answer.
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "check", {
    maxBodyBytes: CHECK_MAX_BODY_BYTES,
  });
  if (!gate.ok) return gate.response;
  const admission=admissionFor(request,"check",gate.tokenId);
  const validPass=admission.mode !== "off" && !!verifyCallPass(request.headers.get("x-mch-call-pass"));
  return handleCheckRequest(request, { safetyId: safetyIdentifier(request, gate.tokenId), admission, validPass });
}
