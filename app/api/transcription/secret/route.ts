import { mintTranscriptionSecret } from "@/lib/server/realtime-secret";

// POST /mycallhelper/api/transcription/secret
// Mints a short-lived client secret for one live transcription session (#20),
// so the browser connects to OpenAI over WebRTC without ever holding the API
// key. Returns ONLY the secret's value: nothing else from the key or the
// OpenAI response goes back to the browser.
//
// Open before deploy (raised in the slice 07 plan, for #2): once public,
// anyone can call this route. It needs rate limiting or a signed session
// token before it ships.

export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
  try {
    const secret = await mintTranscriptionSecret();
    return Response.json({ value: secret.value }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Log the reason on the server only; never send it (or anything about the
    // key) to the browser.
    console.error("transcription secret: mint failed:", (error as Error).message.slice(0, 200));
    return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
