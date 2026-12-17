/** Production stays off until PM enables domain + HELPER_EMAIL_ENABLED=on. */
export function isHelperEmailEnabled(): boolean {
  const flag = process.env.HELPER_EMAIL_ENABLED;
  if (flag === "on" || flag === "true" || flag === "1") return true;
  if (flag === "off" || flag === "false" || flag === "0") return false;
  if (process.env.NODE_ENV === "production") return false;
  return true;
}

export function helperEmailFromAddress(): string {
  return process.env.HELPER_EMAIL_FROM?.trim() || "onboarding@resend.dev";
}