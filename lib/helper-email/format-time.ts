import { en, localeOf, type Messages } from "@/lib/i18n";

/** Longest real formatted call time measured across zones and languages, with a little room. */
export const EMAIL_WHEN_MAX = 120;

/** True when the runtime knows this IANA zone. */
export function validTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * "Thursday, December 17 at 3:42 PM Mountain Time" in the person's zone; the year only when
 * it isn't this year (in that zone). The long generic zone name holds in winter and summer.
 * A missing or unknown zone is shown in UTC as "... UTC (world time)".
 * Slice 49: French and Spanish use their own locale; English keeps the en-US format.
 */
export function formatEmailTime(startTime: string, timeZone?: string, now: Date = new Date(), t: Messages = en): string {
  const utc = !validTimeZone(timeZone) || timeZone === "UTC" || timeZone === "Etc/UTC";
  const zone = utc ? "UTC" : (timeZone as string);
  const locale = localeOf(t) || "en-US";
  const when = new Date(startTime);
  const yearOf = (d: Date) => new Intl.DateTimeFormat(locale, { timeZone: zone, year: "numeric" }).format(d);
  const options: Intl.DateTimeFormatOptions = {
    timeZone: zone,
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...(yearOf(when) !== yearOf(now) ? { year: "numeric" } : {}),
    ...(utc ? {} : { timeZoneName: "longGeneric" }),
  };
  const text = new Intl.DateTimeFormat(locale, options).format(when).replace(/\u202f/g, " ");
  return utc ? `${text} ${t.email.utcZone}` : text;
}

const WHEN_CHARS = /^[\p{L}\p{N} ,.:()'’\-]+$/u;
const DOMAINISH = /\b[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[a-z]{2,24}\b/g;

function hasForeignDomain(text: string): boolean {
  DOMAINISH.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = DOMAINISH.exec(text))) {
    if (!/^(?:a|p)\.m$/i.test(match[0])) return true;
  }
  return false;
}

/**
 * Issue 538: the device's formatted time is text from outside. Keep it only when it
 * looks like a time and fits the length bound; otherwise the caller falls back.
 */
export function acceptedEmailWhen(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const text = raw.trim();
  if (!text || text.length > EMAIL_WHEN_MAX) return undefined;
  if (!/\d/.test(text)) return undefined;
  if (!WHEN_CHARS.test(text)) return undefined;
  if (/https?:|www\.|@/i.test(text)) return undefined;
  if (hasForeignDomain(text)) return undefined;
  return text;
}
