import { breakerResponse, guardPaidRoute, takeProviderCall } from "@/lib/server/deploy-gate/paid-route-guard";
import { safetyIdentifier } from "@/lib/server/deploy-gate/safety-identifier";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";
import { hangupTranscriptionCall, openTranscriptionCall, verifyCallPass } from "@/lib/server/transcription-call";

export const dynamic = "force-dynamic";
const MAX_BODY = 32_768;
const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request): Promise<Response> {
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "transcription_secret", { maxBodyBytes: MAX_BODY });
  if (!gate.ok) return gate.response;
  let input: { sdp?: unknown; lang?: unknown; previousPass?: unknown };
  try {
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_BODY) return new Response(null, { status: 413, headers: noStore });
    input = JSON.parse(text);
    if (!input || typeof input.sdp !== "string" || !input.sdp.startsWith("v=0")) return new Response(null, { status: 400, headers: noStore });
  } catch { return new Response(null, { status: 400, headers: noStore }); }
  const lang = input.lang === "fr" || input.lang === "es" ? input.lang : "en";
  try {
    const previous = input.previousPass === undefined ? null : verifyCallPass(input.previousPass);
    if (input.previousPass !== undefined && !previous) return new Response(null, { status: 400, headers: noStore });
    if (request.signal.aborted) return new Response(null, { status: 502, headers: noStore });
    if (!takeProviderCall("transcription_secret")) return breakerResponse();
    if (previous) await hangupTranscriptionCall(previous.callId);
    const result = await openTranscriptionCall(input.sdp, lang, safetyIdentifier(request, gate.tokenId), request.signal);
    return Response.json(result, { headers: noStore });
  } catch {
    // Never log SDP, provider identifiers, the secret, or an upstream body.
    return new Response(null, { status: 502, headers: noStore });
  }
}
