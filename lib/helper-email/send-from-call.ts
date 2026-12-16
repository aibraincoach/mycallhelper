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
    helper: { name: helper.name.trim(), email: helper.email.trim() },
    call: {
      startTime: call.startTime,
      // #85: the same shown verdict as the summary screen.
      verdict: shownVerdict(call),
      reasons: call.reasons,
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