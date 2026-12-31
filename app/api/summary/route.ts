import { admissionFor } from "@/lib/server/deploy-gate/admission-context";
import { verifyCallPass } from "@/lib/server/transcription-call";
import { safetyIdentifier } from "@/lib/server/deploy-gate/safety-identifier";
import { guardPaidRoute } from "@/lib/server/deploy-gate/paid-route-guard";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";
import { handleSummaryRequest, SUMMARY_MAX_BODY_BYTES } from "@/lib/server/scam-check/summary-route";

// POST /api/summary — after-call summary (#22, slice 08).
// Deploy gate (#2): session token, rate limits, same-origin (slice 10).
export const dynamic = "force-dynamic";
// Worst case is 45 s (15 s Nexus, then 30 s Astra, slice 50), so the limit is set here
// rather than left to the hosting default. 60 s is allowed on every Vercel plan.
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  // An alarm email started by this request finishes after the answer.
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "summary", {
    maxBodyBytes: SUMMARY_MAX_BODY_BYTES,
  });
  if (!gate.ok) return gate.response;
  const admission=admissionFor(request,"summary",gate.tokenId);
  const validPass=admission.mode !== "off" && !!verifyCallPass(request.headers.get("x-mch-call-pass"));
  return handleSummaryRequest(request, { safetyId: safetyIdentifier(request, gate.tokenId), admission, validPass });
}