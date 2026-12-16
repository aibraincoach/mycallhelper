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
    helper: { name: helper.name.replace(/[\r\n\u2028\u2029]+/g, " ").trim().slice(0, 80), email: helper.email.trim() },
    call: {
      startTime: call.startTime,
      // #85: the same shown verdict as the summary screen.
      verdict: shownVerdict(call),
      reasons: call.reasons.slice(0, 5).map((r) => ({ quote: r.quote.slice(0, 300), why: r.why.slice(0, 200) })),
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