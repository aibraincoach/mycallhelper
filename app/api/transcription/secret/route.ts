import { admissionMode } from "@/lib/server/deploy-gate/admission-context";
import { safetyIdentifier } from "@/lib/server/deploy-gate/safety-identifier";
import { breakerResponse, guardPaidRoute, takeProviderCall } from "@/lib/server/deploy-gate/paid-route-guard";
import { mintTranscriptionSecret, type TranscriptionLang } from "@/lib/server/realtime-secret";
import { finishAlarmsAfterAnswer } from "@/lib/server/scam-check/finish-alarms-after-answer";

/** Slice 49 (issue 14): the call's language from the optional JSON body ({"lang":"fr"}); English otherwise. */
async function requestedLang(request: Request): Promise<TranscriptionLang> {
  try {
    const text = await request.text();
    if (!text) return "en";
    const lang = (JSON.parse(text) as { lang?: unknown } | null)?.lang;
    return lang === "fr" || lang === "es" ? lang : "en";
  } catch {
    return "en";
  }
}

// POST /api/transcription/secret
// Mints a short-lived client secret for one live transcription session (#20),
// so the browser connects to OpenAI over WebRTC without ever holding the API
// key. Returns ONLY the secret's value: nothing else from the key or the
// OpenAI response goes back to the browser.
// Deploy gate (#2): signed session token, rate limits, same-origin (slice 10).

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  // An alarm email started by this request finishes after the answer.
  finishAlarmsAfterAnswer();
  const gate = guardPaidRoute(request, "transcription_secret", { maxBodyBytes: 1024 });
  if (!gate.ok) return gate.response;
  // A legacy browser secret cannot be bounded to one reservation.
  if (admissionMode() === "on") return breakerResponse();
  const lang = await requestedLang(request);
  if (!takeProviderCall("transcription_secret")) return breakerResponse();
  try {
    const secret = await mintTranscriptionSecret(lang, safetyIdentifier(request, gate.tokenId));
    return Response.json({ value: secret.value }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Log the reason on the server only; never send it (or anything about the
    // key) to the browser.
    console.error("transcription secret: mint failed:", (error as Error).message.slice(0, 200));
    return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
