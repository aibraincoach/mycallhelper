import { admissionFor, SPEECH_RESERVATION, speechCost } from "@/lib/server/deploy-gate/admission-context";
import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { breakerResponse, guardPaidRoute, takeProviderCall } from "@/lib/server/deploy-gate/paid-route-guard";
import { safetyIdentifier } from "@/lib/server/deploy-gate/safety-identifier";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";
import { endTranscriptionPass, openTranscriptionCall, verifyCallPass } from "@/lib/server/transcription-call";

export const dynamic = "force-dynamic";
const MAX_BODY = 32_768;
const noStore = { "Cache-Control": "no-store" };

function admissionRefusal(decision: string): Response {
  return decision === "unavailable"
    ? Response.json({ ok: false, error: "unavailable" }, { status: 503, headers: noStore })
    : breakerResponse();
}

export async function POST(request: Request): Promise<Response> {
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "transcription_secret", { maxBodyBytes: MAX_BODY });
  if (!gate.ok) return gate.response;
  let input: { sdp?: unknown; lang?: unknown; previousPass?: unknown };
  try {
    const body = await readJsonBody(request, MAX_BODY);
    if (!body.ok) return Response.json({ok:false,error:body.status===413?"too_long":"bad_request"}, {status:body.status,headers:noStore});
    input = body.value as typeof input;
    if (!input || typeof input.sdp !== "string" || !input.sdp.startsWith("v=0")) return Response.json({ok:false,error:"bad_request"}, {status:400,headers:noStore});
  } catch { return Response.json({ok:false,error:"bad_request"}, {status:400,headers:noStore}); }
  const lang = input.lang === "fr" || input.lang === "es" ? input.lang : "en";
  try {
    const previous = input.previousPass === undefined ? null : verifyCallPass(input.previousPass);
    if (request.signal.aborted) return new Response(null, { status: 502, headers: noStore });
    if (!takeProviderCall("transcription_secret")) return breakerResponse();
    const admission = admissionFor(request,"transcription_secret",gate.tokenId);
    const running = !!previous || (admission.mode !== "off" && !!verifyCallPass(request.headers.get("x-mch-call-pass")));
    if (previous) await endTranscriptionPass(previous, async at => {
      admission.resetWaitBudget(500);
      await admission.settle(previous.operationId,speechCost(previous.startedAt,at));
    });
    admission.resetWaitBudget(running ? 500 : 2000);
    const speech = admission.operation("speech");
    if (admission.mode !== "off") {
      const allowed = (decision: string) => decision === "granted" || (running && decision === "unavailable");
      if (!running) {
        const decision = await admission.admit();
        if (decision === "denied") return Response.json({ok:false,error:"rate_limited"},{status:429,headers:noStore});
        if (!allowed(decision)) return admissionRefusal(decision);
      }
      const speechDecision = await admission.reserve("speech","transcription_secret","openai",SPEECH_RESERVATION);
      if (!allowed(speechDecision)) {
        if (!running && speech && admission.outcomeUnknown("speech")) void admission.settle(speech, 0n, true);
        return admissionRefusal(speechDecision);
      }
      if (running) void admission.reserve("nexus","check","nexus",1n,true);
      else {
        const decision = await admission.reserve("nexus","check","nexus",1n);
        if (!allowed(decision)) {
          if (speech) await admission.settle(speech,0n,true);
          return admissionRefusal(decision);
        }
      }
    }
    const result = await openTranscriptionCall(input.sdp, lang, safetyIdentifier(request, gate.tokenId), request.signal, speech,
      async (at,startedAt) => { if(speech) await admission.settle(speech,speechCost(startedAt,at),true); },
      async () => { if(speech) await admission.settle(speech,0n,true); });
    return Response.json(result, { headers: noStore });
  } catch {
    // Never log SDP, provider identifiers, the secret, or an upstream body.
    return new Response(null, { status: 502, headers: noStore });
  }
}
