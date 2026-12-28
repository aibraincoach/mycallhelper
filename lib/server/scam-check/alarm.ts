// Server-side alarms the team can see.
//
// Every alarm writes one structured log line. On the live site
// (VERCEL_ENV === "production"), when ALARM_EMAIL and RESEND_API_KEY are both
// set, the same alarm also sends one plain-text email to that address. The
// send has a 10 second limit. The subject and body are the same for one kind
// on one UTC day, and the Resend idempotency key is alarm/<kind>/<UTC date>,
// so many server instances still produce one email per kind per day. A process
// that lives past midnight UTC may fire again on the new date. A failed send,
// including a timeout, does not count as sent: that kind may try again after
// 10 minutes. On a preview, a local server, or when either value is missing,
// the log line is the only sink.

if (typeof window !== "undefined") {
  throw new Error("lib/server/scam-check/alarm.ts is server-only.");
}

import { helperEmailFromAddress } from "@/lib/server/helper-email/enabled";
import { sendViaResend } from "@/lib/server/helper-email/send";

export type AlarmKind =
  | "nexus_429"
  // A Nexus usage-cap refusal (402) is a hard billing/plan cap, not a
  // transient rate limit — its own kind so a prior 429 never swallows it.
  | "nexus_402"
  // A paid route reached its hourly ceiling on this instance.
  | "breaker_check"
  // The Astra fallback reached its hourly ceiling on this instance.
  | "breaker_check_astra"
  | "breaker_transcription_secret"
  | "breaker_summary"
  // The summary's Astra calls reached their hourly ceiling.
  | "breaker_summary_astra"
  | "breaker_helper_email"
  | "breaker_helper_invite"
  | "breaker_helper_confirm"
  | "breaker_helper_status";

/** After a failed send, the next try for that kind is no sooner than this. */
export const ALARM_RETRY_MS = 10 * 60 * 1000;

/** Alarm mail only. A hanging mail server must not keep the function open. */
export const ALARM_SEND_MS = 10_000;

const fired = new Map<AlarmKind, string>();
const retryAfter = new Map<AlarmKind, number>();
const pending = new Set<Promise<void>>();

const TEXT: Record<AlarmKind, { subject: string; text: string }> = {
  nexus_429: {
    subject: "My Call Helper: Nexus is refusing requests",
    text: [
      "Nexus refused a scam check or a call summary because it is rate limiting requests.",
      "The app is using its backup, OpenAI, which costs money.",
      "Look in the Vercel log for nexus_429, and at the Fireworks account rate limits.",
    ].join("\n"),
  },
  nexus_402: {
    subject: "My Call Helper: Nexus hit its monthly limit",
    text: [
      "Nexus refused a scam check or a call summary because the monthly limit is used up. The app is using its backup, OpenAI, which costs money.",
      "Look in the Vercel log for nexus_402, and at the Fireworks account billing and plan.",
    ].join("\n"),
  },
  breaker_check: {
    subject: "My Call Helper: scam checks hit the hourly ceiling",
    text: [
      "Scam checks reached this server's hourly ceiling, so new checks are refused until the hour turns.",
      "Look in the Vercel log for breaker_check.",
    ].join("\n"),
  },
  breaker_check_astra: {
    subject: "My Call Helper: backup scam checks hit the hourly ceiling",
    text: [
      "The OpenAI backup for scam checks reached this server's hourly ceiling. Checks that Nexus answers still work. When Nexus fails, the check fails until the hour turns.",
      "Look in the Vercel log for breaker_check_astra.",
    ].join("\n"),
  },
  breaker_transcription_secret: {
    subject: "My Call Helper: transcription starts hit the hourly ceiling",
    text: [
      "Transcription starts reached this server's hourly ceiling, so a new call cannot start listening until the hour turns.",
      "Look in the Vercel log for breaker_transcription_secret.",
    ].join("\n"),
  },
  breaker_summary: {
    subject: "My Call Helper: call summaries hit the hourly ceiling",
    text: [
      "Call summaries reached this server's hourly ceiling, so new summaries are refused until the hour turns.",
      "Look in the Vercel log for breaker_summary.",
    ].join("\n"),
  },
  breaker_summary_astra: {
    subject: "My Call Helper: backup summaries hit the hourly ceiling",
    text: [
      "The OpenAI backup for call summaries reached this server's hourly ceiling. Summaries that Nexus answers still work. When Nexus fails, the summary fails until the hour turns. With SUMMARY_PROVIDER=astra every new summary fails until then.",
      "Look in the Vercel log for breaker_summary_astra.",
    ].join("\n"),
  },
  breaker_helper_email: {
    subject: "My Call Helper: helper emails hit the hourly ceiling",
    text: [
      "Helper emails reached this server's hourly ceiling, so new helper emails are refused until the hour turns.",
      "Look in the Vercel log for breaker_helper_email.",
    ].join("\n"),
  },
  breaker_helper_invite: {
    subject: "My Call Helper: helper invitations hit the hourly ceiling",
    text: [
      "Helper invitation emails reached this server's hourly ceiling, so new invitations are refused until the hour turns.",
      "Look in the Vercel log for breaker_helper_invite.",
    ].join("\n"),
  },
  breaker_helper_confirm: {
    subject: "My Call Helper: helper yes and no answers hit the hourly ceiling",
    text: [
      "Helper yes and no answers reached this server's hourly ceiling, so new answers are refused until the hour turns.",
      "Look in the Vercel log for breaker_helper_confirm.",
    ].join("\n"),
  },
  breaker_helper_status: {
    subject: "My Call Helper: helper status checks hit the hourly ceiling",
    text: [
      "Helper status checks reached this server's hourly ceiling, so new status checks are refused until the hour turns.",
      "Look in the Vercel log for breaker_helper_status.",
    ].join("\n"),
  },
};

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function alarmRecipient(): string | null {
  const value = process.env.ALARM_EMAIL?.trim() ?? "";
  return value.length > 0 ? value : null;
}

function canSendAlarmEmail(): boolean {
  return process.env.VERCEL_ENV === "production" && !!alarmRecipient() && !!process.env.RESEND_API_KEY?.trim();
}

function logMail(kind: AlarmKind, result: string, http: number | null): void {
  console.error(JSON.stringify({ event: "ALARM_EMAIL", kind, result, http }));
}

async function sendAlarmEmail(kind: AlarmKind, day: string, startedAt: number): Promise<void> {
  const to = alarmRecipient();
  if (!to) {
    logMail(kind, "not_configured", null);
    return;
  }
  const copy = TEXT[kind];
  try {
    const sent = await sendViaResend({
      from: helperEmailFromAddress(),
      to,
      subject: copy.subject,
      text: copy.text,
      idempotencyKey: `alarm/${kind}/${day}`,
      signal: AbortSignal.timeout(ALARM_SEND_MS),
    });
    if (sent.ok || sent.status === 409) {
      fired.set(kind, day);
      logMail(kind, sent.ok ? "sent" : "already_sent", sent.ok ? 200 : 409);
      return;
    }
    if (fired.get(kind) === day) fired.delete(kind);
    retryAfter.set(kind, startedAt + ALARM_RETRY_MS);
    logMail(kind, "failed", sent.status ?? null);
  } catch {
    if (fired.get(kind) === day) fired.delete(kind);
    retryAfter.set(kind, startedAt + ALARM_RETRY_MS);
    logMail(kind, "failed", null);
  }
}

/** Returns true if this call fired the alarm (false if it had already fired). */
export function raiseAlarm(input: { kind: AlarmKind }): boolean {
  const now = Date.now();
  const day = utcDay(now);
  if (fired.get(input.kind) === day) return false;
  if ((retryAfter.get(input.kind) ?? 0) > now) return false;
  fired.set(input.kind, day);
  console.error(JSON.stringify({ event: "ALARM", kind: input.kind, t: new Date(now).toISOString() }));
  if (canSendAlarmEmail()) {
    const send = sendAlarmEmail(input.kind, day, now).finally(() => {
      pending.delete(send);
    });
    pending.add(send);
  }
  return true;
}

/** Route handlers wait for alarm mail after the answer has gone out. */
export function alarmsSettled(): Promise<void> {
  return Promise.all([...pending]).then(() => undefined);
}

/** Tests only: forget which alarms fired. */
export function resetAlarmsForTests(): void {
  fired.clear();
  retryAfter.clear();
  pending.clear();
}
