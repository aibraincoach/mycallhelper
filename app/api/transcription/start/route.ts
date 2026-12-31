import { readJsonBody } from "@/lib/server/deploy-gate/read-body";
import { breakerResponse, guardPaidRoute, takeProviderCall } from "@/lib/server/deploy-gate/paid-route-guard";
import { safetyIdentifier } from "@/lib/server/deploy-gate/safety-identifier";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";
import { endTranscriptionPass, openTranscriptionCall, verifyCallPass } from "@/lib/server/transcription-call";

export const dynamic = "force-dynamic";
const MAX_BODY = 32_768;
const noStore = { "Cache-Control": "no-store" };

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
    if (previous) await endTranscriptionPass(previous);
    const result = await openTranscriptionCall(input.sdp, lang, safetyIdentifier(request, gate.tokenId), request.signal);
    return Response.json(result, { headers: noStore });
  } catch {
    // Never log SDP, provider identifiers, the secret, or an upstream body.
    return new Response(null, { status: 502, headers: noStore });
  }
}
