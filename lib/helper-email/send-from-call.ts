import { helperEmailLive } from "./display";
import { HELPER_EMAIL_LIMITS, NAME_CONTROL_CHARS } from "@/lib/helper-email/limits";
import { PERSON_FIRST_NAME_SEND_MAX } from "@/lib/helper-email/person-name";
import { EMAIL_PATTERN } from "@/lib/helper";
import { shownVerdict } from "@/lib/summary/display";
import {
  getCall,
  markHelperEmailFailed,
  markHelperEmailed,
  type CallReason,
  type CallRecord,
  type HelperRecord,
  type Verdict,
} from "@/lib/db";
import { postHelperEmail } from "./client";

export type HelperEmailSendResult = "sent" | "failed" | "skipped";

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

export async function sendHelperEmailForCall(
  call: CallRecord,
  helper: HelperRecord,
  trigger: "stop" | "summary",
  outcome?: HelperEmailOutcome,
): Promise<HelperEmailSendResult> {
  if (!helperEmailLive()) return "skipped";
  if (!canEmail(helper)) return "skipped";
  if (call.demo) return "skipped";
  if (trigger === "stop" && call.helperEmailedAt) return "skipped";

  const fresh = (await getCall(call.id)) ?? call;
  if (trigger === "stop" && fresh.helperEmailedAt) return "skipped";

  // Slice 53 (issue 171): the summary title says what the call was about (summary email only,
  // and never the fallback when the summary failed); the person's first name says who.
  const title = trigger === "summary" && !fresh.summaryFailed ? (fresh.title ?? "").trim().slice(0, HELPER_EMAIL_LIMITS.titleChars) : "";
  const firstName = (helper.personFirstName ?? "").replace(NAME_CONTROL_CHARS, " ").trim().slice(0, PERSON_FIRST_NAME_SEND_MAX);

  const result = await postHelperEmail({
    callId: call.id,
    trigger,
    demo: call.demo,
    // #82: the server refuses fields over its bounds; send within them.
    helper: { name: helper.name.replace(NAME_CONTROL_CHARS, " ").trim().slice(0, HELPER_EMAIL_LIMITS.nameChars), email: helper.email.trim() },
    call: {
      startTime: call.startTime,
      // #85: the same shown verdict as the summary screen; #73: at STOP, the in-call outcome.
      verdict: outcome?.verdict ?? shownVerdict(call),
      reasons: (outcome?.reasons ?? call.reasons)
        .slice(0, HELPER_EMAIL_LIMITS.reasons)
        .map((r) => ({ quote: r.quote.slice(0, HELPER_EMAIL_LIMITS.quoteChars), why: r.why.slice(0, HELPER_EMAIL_LIMITS.whyChars) })),
      ...(title ? { title } : {}),
    },
    ...(firstName ? { person: { firstName } } : {}),
    timeZone: browserTimeZone(),
    // Slice 49 (issue 14): the email is in the call's language (stored with the call).
    ...(fresh.lang && fresh.lang !== "en" ? { lang: fresh.lang } : {}),
  });

  if (result.ok) {
    const at = new Date().toISOString();
    await markHelperEmailed(call.id, at);
    return "sent";
  }
  await markHelperEmailFailed(call.id);
  return "failed";
}