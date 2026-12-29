import { HELPER_EMAIL_LIVE } from "@/lib/helper-email/switch";

/**
 * Is the helper email route on?
 * - The shared helper-email switch must be on.
 * - HELPER_EMAIL_ENABLED on/true/1 → on; off/false/0 → off (turns it off without a deploy).
 * - Unset in production (slice 38) → on exactly when RESEND_API_KEY is set, so the key is the
 *   only value production needs.
 * - Unset elsewhere → on.
 */
export function isHelperEmailEnabled(live = HELPER_EMAIL_LIVE): boolean {
  if (!live) return false;
  const flag = process.env.HELPER_EMAIL_ENABLED;
  if (flag === "on" || flag === "true" || flag === "1") return true;
  if (flag === "off" || flag === "false" || flag === "0") return false;
  if (process.env.NODE_ENV === "production") return !!process.env.RESEND_API_KEY?.trim();
  return true;
}

/** Slice 38: the owner's verified sending domain. Not a secret: every helper sees it. */
export const DEFAULT_HELPER_EMAIL_FROM = "My Call Helper <notify@updates.aibraintrust.io>";

export function helperEmailFromAddress(): string {
  return process.env.HELPER_EMAIL_FROM?.trim() || DEFAULT_HELPER_EMAIL_FROM;
}
