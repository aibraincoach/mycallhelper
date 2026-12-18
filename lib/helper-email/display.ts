import { useEffect, useState } from "react";
import { en, localeOf, type Messages } from "@/lib/i18n";
import { formatClockTime } from "@/lib/time/clock";

/**
 * Issue 6: is the helper email live? Slice 35 added this switch (off) while production could
 * not send. Slice 38 turned it on after the live check: two sends through the production route
 * answered 200 on 2026-12-17 (Resend's test inbox and a real inbox). Set it back to false to
 * return every screen to the honest "I can't email them for you yet" wording.
 */
export const HELPER_EMAIL_LIVE = true;

/**
 * The switch as the app reads it. Tests may override it by setting
 * window.__mchHelperEmailLive before the page loads; that branch exists only outside
 * production builds (Next replaces process.env.NODE_ENV at build time, so a production
 * bundle has no override and always uses HELPER_EMAIL_LIVE).
 */
export function helperEmailLive(): boolean {
  if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
    const override = (window as unknown as { __mchHelperEmailLive?: unknown }).__mchHelperEmailLive;
    if (typeof override === "boolean") return override;
  }
  return HELPER_EMAIL_LIVE;
}

/** For rendering: the server render and the first client render agree, then the switch applies. */
export function useHelperEmailLive(): boolean {
  const [live, setLive] = useState(HELPER_EMAIL_LIVE);
  useEffect(() => setLive(helperEmailLive()), []);
  return live;
}

// The words are in lib/i18n/en.ts (helperEmail); these names stay for the code that uses them.

/** While the email is off, STOP says this when the helper has no phone number. */
export const STOP_CALL_HELPER = en.helperEmail.pleaseCall;

/** Local time as on the designer artboards (e.g. 11:36). */
export function formatHelperEmailTime(iso: string, locale?: string): string {
  return formatClockTime(iso, locale);
}

export function summaryEmailedLine(helperName: string, emailedAt: string, t: Messages = en): string {
  return t.helperEmail.summaryEmailed(helperName, formatHelperEmailTime(emailedAt, localeOf(t)));
}

/** Packet §4.6: "I emailed Sarah at 11:36." */
export function stopEmailedLine(helperName: string, emailedAt: string, t: Messages = en): string {
  return t.helperEmail.stopEmailed(helperName, formatHelperEmailTime(emailedAt, localeOf(t)));
}

export const EMAILING_HELPER = en.helperEmail.emailing;

export const STOP_EMAIL_FAILED = en.helperEmail.stopFailed;

export const SUMMARY_SEND_LABEL = en.helperEmail.sendLabel;

export const SUMMARY_SENDING = en.helperEmail.sending;

export const SUMMARY_SEND_FAILED = en.helperEmail.sendFailed;