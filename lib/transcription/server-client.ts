import { rememberCallPass, callPassHeaders } from "./call-pass-client";
import type { Lang } from "@/lib/i18n";
import { appResponseRefusal, TranscriptionNoAnswer, TranscriptionStartRefusal } from "@/lib/session/response-error";
export { TranscriptionNoAnswer, TranscriptionStartRefusal, type StartRefusal } from "@/lib/session/response-error";
import { sessionFetch } from "@/lib/session/client";

export const START_ROUTE = "/api/transcription/start";
export const END_ROUTE = "/api/transcription/end";
const PASS_KEY = "mch.transcriptionPass";
const ENDED_PASS_KEY = "mch.transcriptionEndedPass";
const START_TIMEOUT = 30_000;
const END_TIMEOUT = 2_000;

let newestStart = 0;
const ending = new Map<string, Promise<void>>();

function storedPass(): string | undefined {
  try { return sessionStorage.getItem(PASS_KEY) ?? undefined; } catch { return undefined; }
}

function clearPass(pass: string): void {
  try {
    if (storedPass() === pass) sessionStorage.removeItem(PASS_KEY);
    if (sessionStorage.getItem(ENDED_PASS_KEY) === pass) sessionStorage.removeItem(ENDED_PASS_KEY);
  } catch {}
}

function previousEndedPass(): string | undefined {
  try {
    const pass = storedPass();
    return pass && sessionStorage.getItem(ENDED_PASS_KEY) === pass ? pass : undefined;
  } catch { return undefined; }
}

/** One request: the server mints and posts the offer; only the answer and pass come back. */
export async function openServerTranscription(sdp: string, lang: Lang = "en", signal?: AbortSignal): Promise<{sdp:string;pass:string}> {
  const generation = ++newestStart;
  let callId: string | null = null;
  try { callId = sessionStorage.getItem("mch.activeCall"); } catch {}
  const previousPass = previousEndedPass();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), START_TIMEOUT);
  try {
    if (signal?.aborted) throw new Error("Start cancelled");
    const response = await sessionFetch(START_ROUTE, {
      method:"POST",
      headers:{"Content-Type":"application/json", ...callPassHeaders(callId ?? undefined)},
      body:JSON.stringify({sdp, lang, ...(previousPass ? {previousPass} : {})}),
      signal:controller.signal,
    }).catch(error => {
      if (error instanceof TranscriptionStartRefusal || error instanceof TranscriptionNoAnswer) throw error;
      throw new TranscriptionNoAnswer();
    });
    if (!response.ok || response.redirected) {
      if (response.status === 400 && previousPass) clearPass(previousPass);
      const refusal = await appResponseRefusal(response);
      if (refusal) throw new TranscriptionStartRefusal(refusal);
      throw new TranscriptionNoAnswer();
    }
    if (/text\/html/i.test(response.headers.get("content-type") ?? "")) throw new TranscriptionNoAnswer();
    const result = await response.json() as {sdp?: unknown; pass?: unknown};
    if (typeof result.pass !== "string" || !result.pass || result.pass.length > 1024) throw new Error("Invalid transcription pass");
    if (typeof result.sdp !== "string" || !result.sdp.startsWith("v=0") || signal?.aborted || generation !== newestStart) {
      void endServerTranscription(result.pass);
      throw new Error("Transcription start abandoned");
    }
    try {
      sessionStorage.setItem(PASS_KEY, result.pass);
      sessionStorage.removeItem(ENDED_PASS_KEY);
    } catch {}
    if(callId) rememberCallPass(callId,result.pass);
    return {sdp:result.sdp, pass:result.pass};
  } finally { clearTimeout(timer); }
}

/** Pass authorizes the end even after the ordinary session token has expired.
 * Keepalive allows the browser to send it during pagehide. The caller only
 * waits two seconds; a confirmed later response can still clear its old pass.
 */
export function endServerTranscription(pass: string): Promise<void> {
  try { if (storedPass() === pass) sessionStorage.setItem(ENDED_PASS_KEY, pass); } catch {}
  const existing = ending.get(pass);
  if (existing) return existing;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const request = fetch(END_ROUTE, {
    method:"POST", credentials:"same-origin", keepalive:true,
    headers:{"Content-Type":"application/json"},body:JSON.stringify({pass}),
  }).then(response => {
    if (response.ok || response.status === 404) clearPass(pass);
  }).catch(()=>{}).finally(()=>ending.delete(pass));
  const completion = Promise.race([
    request,
    new Promise<void>(resolve=>{timeout=setTimeout(resolve, END_TIMEOUT);}),
  ]).finally(()=>clearTimeout(timeout));
  ending.set(pass,completion);
  return completion;
}
