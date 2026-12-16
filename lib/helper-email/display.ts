/** Local time as on the designer artboards (e.g. 11:36). */
export function formatHelperEmailTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function summaryEmailedLine(helperName: string, emailedAt: string): string {
  return `Emailed to ${helperName} at ${formatHelperEmailTime(emailedAt)}`;
}

/** STOP artboard: "Emailed Sarah at 11:36" (no "to"). */
export function stopEmailedLine(helperName: string, emailedAt: string): string {
  return `Emailed ${helperName} at ${formatHelperEmailTime(emailedAt)}`;
}

export const EMAILING_HELPER = (name: string) => `Emailing ${name}…`;

export const STOP_EMAIL_FAILED = (name: string) => `I couldn't email ${name}. Please call them.`;

export const SUMMARY_SEND_LABEL = (name: string) => `Email to ${name}`;

export const SUMMARY_SENDING = "Sending…";

export const SUMMARY_SEND_FAILED = "Couldn't send. Try again";