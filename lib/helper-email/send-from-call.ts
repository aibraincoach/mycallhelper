import { helperEmailLive } from "./display";
import { HELPER_EMAIL_LIMITS, NAME_CONTROL_CHARS } from "@/lib/helper-email/limits";
import { PERSON_FIRST_NAME_SEND_MAX } from "@/lib/helper-email/person-name";
import { EMAIL_PATTERN } from "@/lib/helper";
import { partlyChecked, shownVerdict, uncheckedCall } from "@/lib/summary/display";
import { heardNothing, lostCallWords } from "@/lib/calls/heard-nothing";
import { isQuoteInText } from "@/lib/server/scam-check/rules";
import {
  getCall,
  getHelper,
  markHelperEmailFailed,
  markHelperEmailed,
  type CallReason,
  type CallRecord,
  type HelperRecord,
  type Verdict,
} from "@/lib/db";
import { wasCallDeleted, wasCallSaved } from "@/lib/db";
import { postHelperEmail } from "./client";

export type HelperEmailSendResult = "sent" | "failed" | "skipped";

/**
 * Issue 328 PR (2): the server's refusal reason travels with a failed send, so
 * the screens can tell "Sarah said no" (not_confirmed) from a send that failed.
 */
export type HelperEmailSendError = "not_confirmed" | "other";

/**
 * Issue 204: the result with when it was sent. stored is false when the email went but this
 * device couldn't record it, so the screen can still say it was sent.
 */
export type HelperEmailSendDetail = {
  result: HelperEmailSendResult;
  sentAt?: string;
  stored?: boolean;
  /** Present only when the send failed: the server's reason, if it gave one. */
  error?: HelperEmailSendError;
  /** Round 2.6: which answer refused the send (no, waiting or unknown). */
  consent?: "no" | "waiting" | "unknown";
};

function canEmail(helper: HelperRecord | null | undefined): helper is HelperRecord {
  if (!helper?.name?.trim() || !helper.email?.trim()) return false;
  return EMAIL_PATTERN.test(helper.email.trim());
}

/** What the email reports. At STOP the record still holds its starting outcome, so the caller passes the in-call one (#73). */
export type HelperEmailOutcome = { verdict: Verdict; reasons: CallReason[] };

function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Issue 204: one send per call at a time on this page. A second press (or a second trigger)
 * while a send is running gets that same send's result and never posts a second email.
 */
const inFlight = new Map<string, Promise<HelperEmailSendDetail>>();
// A STOP email may have gone even while the device cannot record it. Remember
// that success for this tab so a later action cannot send it again.
const stopSentHere = new Map<string, HelperEmailSendDetail>();

const STOP_STORAGE_TIMEOUT_MS = 1000;

export async function stopStorage<T>(operation: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), STOP_STORAGE_TIMEOUT_MS); }),
    ]);
  } catch {
    return undefined;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function sendHelperEmailForCallDetailed(
  call: CallRecord,
  helper: HelperRecord,
  trigger: "stop" | "summary",
  outcome?: HelperEmailOutcome,
  checkRecipient = false,
): Promise<HelperEmailSendDetail> {
  const running = inFlight.get(call.id);
  if (running) return running;
  const sent = stopSentHere.get(call.id);
  if (sent) return Promise.resolve(sent);
  const send = sendOnce(call, helper, trigger, outcome, checkRecipient)
    .then((detail) => {
      if (trigger === "stop" && detail.result === "sent") stopSentHere.set(call.id, detail);
      return detail;
    })
    .finally(() => inFlight.delete(call.id));
  inFlight.set(call.id, send);
  return send;
}

export async function sendHelperEmailForCall(
  call: CallRecord,
  helper: HelperRecord,
  trigger: "stop" | "summary",
  outcome?: HelperEmailOutcome,
): Promise<HelperEmailSendResult> {
  return (await sendHelperEmailForCallDetailed(call, helper, trigger, outcome)).result;
}

async function sendOnce(
  call: CallRecord,
  helper: HelperRecord,
  trigger: "stop" | "summary",
  outcome?: HelperEmailOutcome,
  checkRecipient = false,
): Promise<HelperEmailSendDetail> {
  const skipped: HelperEmailSendDetail = { result: "skipped" };
  if (!helperEmailLive()) return skipped;
  if (!canEmail(helper)) return skipped;
  if (call.demo) return skipped;
  if (checkRecipient) {
    const current = await stopStorage(getHelper().then(helper => helper ?? null));
    if (current === null || (current && current.email.trim().toLowerCase() !== helper.email.trim().toLowerCase())) return skipped;
  }
  if (trigger === "summary" && lostCallWords(call)) return skipped;
  // Issue 420: a summary email for a call with no words would say "no warning
  // signs", which is untrue. The menu hides the item; this guards other paths. A saved
  // warning is still sent.
  if (trigger === "summary" && shownVerdict(call) === "ok" && heardNothing(call)) return skipped;
  // Issue 378: a summary email for a call that was never checked would say "no warning
  // signs", which is untrue. A saved warning is still sent.
  if (trigger === "summary" && uncheckedCall(call)) return skipped;
  // A summary email for a call that was only partly checked would say "no warning signs".
  if (trigger === "summary" && partlyChecked(call)) return skipped;
  // Issue 204: an email already sent for this call is never sent again, from either trigger
  // (the stored helperEmailedAt is read fresh, so a stale screen can't send a second one).
  if (call.helperEmailedAt) return { ...skipped, sentAt: call.helperEmailedAt };

  // Issue 334: a STOP is urgent. Use a fresh record when it answers promptly
  // (including a saved send); otherwise send once from the in-memory call.
  // A late read cannot start another send: this race settles only once.
  const read = getCall(call.id).then(record => record ?? null);
  const stored = await (trigger === "stop" ? stopStorage(read) : read);
  // Missing storage alone must not suppress an urgent live STOP.
  if (wasCallDeleted(call.id) || ((trigger === "summary" || (checkRecipient && wasCallSaved(call.id))) && stored === null)) return skipped;
  const fresh = stored ?? call;
  if (fresh.helperEmailedAt) return { ...skipped, sentAt: fresh.helperEmailedAt };
  // Recheck the stored failure marker after the fresh read. A stale page
  // must not send a partial summary; live STOP delivery still takes priority.
  if (trigger === "summary" && lostCallWords(fresh)) return skipped;

  // Slice 53 (issue 171): the summary title says what the call was about (summary email only,
  // and never the fallback when the summary failed); the person's first name says who.
  const title = trigger === "summary" && !fresh.summaryFailed ? (fresh.title ?? "").trim().slice(0, HELPER_EMAIL_LIMITS.titleChars) : "";
  const firstName = (helper.personFirstName ?? "").replace(NAME_CONTROL_CHARS, " ").trim().slice(0, PERSON_FIRST_NAME_SEND_MAX);

  const result = await postHelperEmail({
    callId: call.id,
    trigger,
    demo: call.demo,
    // #82: the server refuses fields over its bounds; send within them.
    helper: {
      // Issue 233 (R3): cut by code point so an emoji at the edge is never split in half.
      name: [...helper.name.replace(NAME_CONTROL_CHARS, " ").trim()].slice(0, HELPER_EMAIL_LIMITS.nameChars).join(""),
      email: helper.email.trim(),
    },
    call: {
      startTime: call.startTime,
      // #85: the same shown verdict as the summary screen; #73: at STOP, the in-call outcome.
      verdict: outcome?.verdict ?? shownVerdict(call),
      reasons: (outcome?.reasons ?? call.reasons)
        .slice(0, HELPER_EMAIL_LIMITS.reasons)
        // Issue 384: a saved quote must be in its saved words. At live STOP,
        // the check already verified the quote against the text it judged;
        // the transcription may have reworded that partial since then.
        .map((r) => ({
          quote:
            r.quote && (trigger === "stop" || isQuoteInText(r.quote, fresh.fullText))
              ? r.quote.slice(0, HELPER_EMAIL_LIMITS.quoteChars)
              : "",
          why: r.why.slice(0, HELPER_EMAIL_LIMITS.whyChars),
        })),
      ...(title ? { title } : {}),
    },
    ...(firstName ? { person: { firstName } } : {}),
    timeZone: browserTimeZone(),
    // Subtract from zero so UTC retains positive zero before JSON encoding.
    utcOffsetMinutes: 0 - new Date(call.startTime).getTimezoneOffset(),
    // Slice 49 (issue 14): the email is in the call's language (stored with the call).
    ...(fresh.lang && fresh.lang !== "en" ? { lang: fresh.lang } : {}),
  });

  if (result.ok) {
    // Issue 204: the server says it sent this email earlier; record its time, not now.
    const at = result.alreadySent && result.sentAt && Number.isFinite(Date.parse(result.sentAt)) ? result.sentAt : new Date().toISOString();
    const recording = markHelperEmailed(call.id, at);
    if (trigger === "stop") {
      const stored = await stopStorage(recording.then(() => true));
      return { result: "sent", sentAt: at, stored: stored === true };
    }
    try {
      await recording;
    } catch {
      // The email went; only this device's record of it failed. Still sent, never "failed".
      return { result: "sent", sentAt: at, stored: false };
    }
    return { result: "sent", sentAt: at, stored: true };
  }
  // A refused send is not a failed send: nothing is marked for retry, and the
  // screens show the refusal words instead of the failure line.
  if (result.error === "not_confirmed") {
    const consent = result.answer === "no" || result.answer === "waiting" ? result.answer : "unknown";
    return { result: "failed", error: "not_confirmed", consent };
  }
  const recording = markHelperEmailFailed(call.id);
  if (trigger === "stop") await stopStorage(recording);
  else await recording;
  return { result: "failed", error: "other" };
}
