import { HELPER_EMAIL_LIMITS, NAME_CONTROL_CHARS } from "@/lib/helper-email/limits";
import { EMAIL_PATTERN } from "@/lib/helper";
import { shownVerdict } from "@/lib/summary/display";
import {
  getCall,
  markHelperEmailFailed,
  markHelperEmailed,
  type CallRecord,
  type HelperRecord,
} from "@/lib/db";
import { postHelperEmail } from "./client";

export type HelperEmailSendResult = "sent" | "failed" | "skipped";

function canEmail(helper: HelperRecord | null | undefined): helper is HelperRecord {
  if (!helper?.name?.trim() || !helper.email?.trim()) return false;
  return EMAIL_PATTERN.test(helper.email.trim());
}

export async function sendHelperEmailForCall(
  call: CallRecord,
  helper: HelperRecord,
  trigger: "stop" | "summary",
): Promise<HelperEmailSendResult> {
  if (!canEmail(helper)) return "skipped";
  if (call.demo) return "skipped";
  if (trigger === "stop" && call.helperEmailedAt) return "skipped";

  const fresh = (await getCall(call.id)) ?? call;
  if (trigger === "stop" && fresh.helperEmailedAt) return "skipped";

  const result = await postHelperEmail({
    callId: call.id,
    trigger,
    demo: call.demo,
    // #82: the server refuses fields over its bounds; send within them.
    helper: { name: helper.name.replace(NAME_CONTROL_CHARS, " ").trim().slice(0, HELPER_EMAIL_LIMITS.nameChars), email: helper.email.trim() },
    call: {
      startTime: call.startTime,
      // #85: the same shown verdict as the summary screen.
      verdict: shownVerdict(call),
      reasons: call.reasons
        .slice(0, HELPER_EMAIL_LIMITS.reasons)
        .map((r) => ({ quote: r.quote.slice(0, HELPER_EMAIL_LIMITS.quoteChars), why: r.why.slice(0, HELPER_EMAIL_LIMITS.whyChars) })),
    },
  });

  if (result.ok) {
    const at = new Date().toISOString();
    await markHelperEmailed(call.id, at);
    return "sent";
  }
  await markHelperEmailFailed(call.id);
  return "failed";
}