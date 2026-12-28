import type { CallReason, Verdict } from "@/lib/db";
import { sanitizePersonFirstName } from "@/lib/helper-email/person-name";
import { en, localeOf, type Messages } from "@/lib/i18n";

// Slice 53 (issue 171): the helper email reads as real, not as a scam.
// Who (the person's own first name, when they gave one), who sent it (in words,
// no domain), when (a named zone), why (the warning signs in plain words) and
// how (call them, how to know this email is real, how to stop these emails).
// No links, no images, no phone numbers, no domain names in the body.
//
// Slice 49 (issue 14): every word is in lib/i18n/en.ts (email.*); the email is
// written in the call's language once every email.* key of that language is
// reviewed (emailLang in lib/i18n/index.ts).

export type HelperEmailTrigger = "stop" | "summary";

export type HelperEmailComposeInput = {
  trigger: HelperEmailTrigger;
  startTime: string;
  verdict: Verdict;
  reasons: CallReason[];
  /** The person's IANA time zone, already validated; anything else is shown in UTC. */
  timeZone?: string;
  /** Device UTC offset at call start (#538). */
  utcOffsetMinutes?: number;
  /** The person's own first name as typed; sanitized here, dropped when it isn't a plain name. */
  personFirstName?: string | null;
  /** The summary's title; used for the summary trigger only. */
  summaryTitle?: string | null;
  /** For the "add the year only if it isn't this year" rule; defaults to now. */
  now?: Date;
  /**
   * Issue 328: a STOP email to a helper who has not answered. The no-links line
   * is left off, and the ask, Yes, and Stop words are added at the end.
   */
  consentAsk?: { yesUrl: string; stopUrl: string };
  /**
   * Issue 328 PR (2): helpers who said yes need a way out too. While the
   * switch is on, every call email without the ask block ends with this
   * muted underlined stop link. Never set together with consentAsk.
   */
  consentStopUrl?: string;
};

export type ComposedHelperEmail = { subject: string; text: string; html: string };

/** The English words, for tests that check the copy (the dictionary's email section). */
export const HELPER_EMAIL_WORDS = en.email;

/** At most this many warning signs in the email (the rest are on the person's device). */
export const HELPER_EMAIL_MAX_REASONS = 2;

/** Ink on white only (the app's ink token, about 16:1 on white). */
const INK = "#13140f";
const PAPER = "#ffffff";
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? values[key] : match));
}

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

/** Format the device's wall time when its offset differs from the server's table.
 * The ordinary formatter is the fallback for UTC, matching offsets, or unusable data.
 */
function deviceAdjustedEmailTime(startTime: string, timeZone: string | undefined, offset: number | undefined, now: Date, t: Messages): string | undefined {
  if (typeof offset !== "number" || !Number.isInteger(offset) || offset < -720 || offset > 840 ||
      !validTimeZone(timeZone) || timeZone === "UTC" || timeZone === "Etc/UTC") return undefined;
  try {
    const start = new Date(startTime);
    const zoneOffset = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(start).find(part => part.type === "timeZoneName")?.value;
    const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(zoneOffset ?? "");
    if (zoneOffset !== "GMT" && !match) return undefined;
    const serverOffset = match ? (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
    const difference = offset - serverOffset;
    if (Math.abs(difference) > 60 || difference === 0) return undefined;

    // Represent the device's wall clock as UTC. Formatting a shifted instant
    // back in the zone can cross a clock change and apply the wrong offset.
    const wall = new Date(start.getTime() + offset * 60_000);
    const wallNow = new Date(now.getTime() + offset * 60_000);
    if (!Number.isFinite(wall.getTime()) || !Number.isFinite(wallNow.getTime())) return undefined;
    const locale = localeOf(t) || "en-US";
    const options: Intl.DateTimeFormatOptions = {
      weekday: "long",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      ...(wall.getUTCFullYear() !== wallNow.getUTCFullYear() ? { year: "numeric" } : {}),
      timeZoneName: "longGeneric",
    };
    const zoneName = new Intl.DateTimeFormat(locale, { ...options, timeZone })
      .formatToParts(start).find(part => part.type === "timeZoneName")?.value;
    if (!zoneName) return undefined;
    const parts = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).formatToParts(wall);
    if (!parts.some(part => part.type === "timeZoneName")) return undefined;
    return parts.map(part => part.type === "timeZoneName" ? zoneName : part.value).join("").replace(/\u202f/g, " ");
  } catch {
    // The device offset is advisory; a bad table or formatter must not stop mail.
    return undefined;
  }
}

const URLISH = /\b(?:https?:\/\/|www\.)(?:\S*[^\s.,;:!?)"'>\]])?/gi;
/*
 * Bare domains. Rule: when unsure, remove it. Over-removal is safe; a live scam domain in
 * the helper email is not.
 * - DOMAINISH: dotted parts in any case ending in ANY lowercase top-level domain of 2-24
 *   letters ("amazon-refund.support", "PayPal-Secure.click"). The top-level domain is
 *   case-sensitive on purpose, so a capitalised next word ("Mr.Smith", "no.Then", "2:30.Okay") is ordinary speech and stays.
 * - DOMAINISH_KNOWN: a second pass for well-known top-level domains in any case
 *   ("Amazon-Refund.COM", "PayPal.com").
 */
const DOMAINISH = /\b[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[a-z]{2,24}\b/g;
const TLDS = "com|net|org|io|co|info|biz|tech|app|dev|ca|us|uk|au|my|nz|in|xyz|online|site|shop|store|top|me|ly|link|cc|tv|gov|edu";
const DOMAINISH_KNOWN = new RegExp(`\\b[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${TLDS})\\b`, "gi");
const EMAILISH = /[^\s@"'(<\[]*@(?:[^\s@]*[^\s@.,;:!?)"'>\]])?/g;
const PHONEISH = /\+?\d[\d\s().-]{5,}\d/g;

/**
 * Quoted call text, reasons and titles come from speech and models. A web address,
 * email address or phone number in them would be linked by mail apps, so each is
 * replaced with words.
 */
export function defang(text: string, t: Messages = en): string {
  return text
    .replace(EMAILISH, t.email.removedEmailAddress)
    .replace(URLISH, t.email.removedWebAddress)
    .replace(DOMAINISH, t.email.removedWebAddress)
    .replace(DOMAINISH_KNOWN, t.email.removedWebAddress)
    .replace(PHONEISH, (m) => (m.replace(/\D/g, "").length >= 7 ? t.email.removedNumber : m));
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * A paragraph is one or more lines; a section has an optional bold heading.
 * A link renders as its words with the address on its own line in text, and
 * as a real link in HTML: an olive button when `button` is set (white words,
 * app colours), an underlined link otherwise.
 */
export type EmailLink = { text: string; href: string; button?: boolean };
export type Section = {
  heading?: string;
  paragraphs: string[][];
  links?: EmailLink[];
  /** Muted words, e.g. the consent ask under the STOP content. */
  muted?: boolean;
  /** A 24px gap above the block. */
  spaced?: boolean;
};

/** Olive button (white words on brand olive), and the plain underlined link. */
const OLIVE = "#46521a";
const MUTED = "#4a463d";
const WHITE = "#ffffff";

function toText(sections: Section[]): string {
  return sections
    .map((s) => {
      const linkLines = (s.links ?? []).map((l) => [l.text, l.href].join("\n"));
      return [s.heading, s.paragraphs.map((p) => p.join("\n")).join("\n\n"), linkLines.join("\n\n")]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

function linkHtml(link: EmailLink): string {
  const href = escapeHtml(link.href);
  const text = escapeHtml(link.text);
  if (link.button) {
    return (
      `<p style="margin:18px 0;">` +
      `<a href="${href}" style="display:inline-block;background:${OLIVE};color:${WHITE};` +
      `font-weight:700;text-decoration:none;border-radius:999px;padding:14px 32px;">${text}</a></p>`
    );
  }
  return `<p style="margin:0 0 18px 0;"><a href="${href}" style="color:${OLIVE};text-decoration:underline;">${text}</a></p>`;
}

function toHtml(subject: string, sections: Section[], lang: string): string {
  const p = (inner: string, extra = "") => `<p style="margin:0 0 18px 0;${extra}">${inner}</p>`;
  const body = sections
    .map((s) => {
      const heading = s.heading ? `<p style="margin:28px 0 4px 0;font-weight:bold;">${escapeHtml(s.heading)}</p>` : "";
      // Escape first, then turn every line break (including one inside a quote) into <br>.
      const content =
        heading +
        s.paragraphs.map((lines) => p(escapeHtml(lines.join("\n")).replace(/\r?\n/g, "<br>"))).join("") +
        (s.links ?? []).map(linkHtml).join("");
      if (!s.muted && !s.spaced) return content;
      const style = `${s.spaced ? "margin-top:24px;" : ""}${s.muted ? `color:${MUTED};` : ""}`;
      return `<div style="${style}">${content}</div>`;
    })
    .join("\n");
  return [
    "<!DOCTYPE html>",
    `<html lang="${lang}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light">',
    `<title>${escapeHtml(subject)}</title>`,
    "</head>",
    `<body style="margin:0;padding:0;background:${PAPER};color:${INK};">`,
    `<div style="max-width:600px;margin:0 auto;padding:24px 20px;font-family:${FONT};font-size:18px;line-height:1.5;color:${INK};background:${PAPER};">`,
    body,
    "</div>",
    "</body>",
    "</html>",
  ].join("\n");
}

/** Render shared email sections (used by the call email and the #328 invitation). */
export function renderEmail(
  subject: string,
  sections: Section[],
  lang: string,
): { subject: string; text: string; html: string } {
  return { subject, text: toText(sections), html: toHtml(subject, sections, lang) };
}

/**
 * Packet §6 (slice 53, issue 171): plain language; no transcript or notes; no links,
 * domain names or phone numbers; the helper's own name never appears. The only name is
 * the person's own first name, and only when it passes the sanitizer.
 */
export function composeHelperEmail(input: HelperEmailComposeInput, t: Messages = en): ComposedHelperEmail {
  const W = t.email;
  const name = sanitizePersonFirstName(input.personFirstName);
  const words = name ? W.named : W.noName;
  const now = input.now ?? new Date();
  const time = deviceAdjustedEmailTime(input.startTime, input.timeZone, input.utcOffsetMinutes, now, t) ??
    formatEmailTime(input.startTime, input.timeZone, now, t);
  const values = { personName: name ?? "", time };
  const say = (template: string, extra: Record<string, string> = {}) => fill(template, { ...values, ...extra });

  const summary = input.trigger === "summary";
  const title = summary ? defang((input.summaryTitle ?? "").replace(/\s+/g, " ").trim(), t) : "";
  const verdict = input.verdict;

  // The STOP trigger is sent only at STOP; a Be careful call is emailed only as a summary.
  const subject = say(summary ? words.subjectSummary : words.subjectStop);

  const happened: string[] = [
    say(verdict === "stop" ? words.happenedStop : verdict === "careful" ? words.happenedCareful : words.happenedOk),
  ];
  if (!summary && verdict !== "ok") happened.push(W.sentTheMoment);
  const happenedParagraphs: string[][] = [[happened.join(" ")]];
  if (title) happenedParagraphs.push([say(W.summaryAbout, { summaryTitle: title })]);

  const sections: Section[] = [
    { paragraphs: [[say(words.opening)]] },
    { heading: W.headingHappened, paragraphs: happenedParagraphs },
  ];

  if (verdict !== "ok") {
    // The caller's words first, then the check's advice, quoted and attributed to the person.
    // Issue 384: a reason with no quote said on the call keeps only its advice line.
    const reasons = input.reasons.slice(0, HELPER_EMAIL_MAX_REASONS).map((r) => [
      ...(r.quote.trim() ? [say(W.reasonQuote, { reasonQuote: defang(r.quote.trim(), t) })] : []),
      say(words.reasonAdvice, { reasonWhy: defang(r.why.trim(), t) }),
    ]);
    sections.push({ heading: W.headingWhy, paragraphs: [[W.verdictLine[verdict as "stop" | "careful"]], ...reasons] });
    sections.push({ heading: W.headingWhatToDo, paragraphs: [[say(words.whatToDo)]] });
  }

  // Issue 328: an unanswered STOP email carries a Yes button and a Stop link, so
  // it cannot keep "This email has no links and no attachments." Only that
  // first sentence goes; the heading and the money-codes-passwords warning
  // stay in their usual place in normal colour, ahead of the muted ask block.
  if (!input.consentAsk && !input.consentStopUrl) {
    sections.push({ heading: W.headingReal, paragraphs: [[W.real]] });
  } else {
    sections.push({ heading: W.headingReal, paragraphs: [[W.realAsk]] });
  }
  sections.push({ paragraphs: [[say(words.toStop)]] });
  if (input.consentAsk) {
    const ask = name
      ? `You haven't said yes to emails from My Call Helper yet. I sent this one because ${name}'s call looked like a scam.`
      : "You haven't said yes to emails from My Call Helper yet. I sent this one because their call looked like a scam.";
    sections.push({
      paragraphs: [[ask]],
      links: [
        { text: "Yes, email me", href: input.consentAsk.yesUrl, button: true },
        { text: "Stop these emails", href: input.consentAsk.stopUrl },
      ],
      muted: true,
      spaced: true,
    });
  } else if (input.consentStopUrl) {
    // A yes helper's way out: the last line of the email, muted, underlined.
    sections.push({
      paragraphs: [],
      links: [{ text: "Stop these emails", href: input.consentStopUrl }],
      muted: true,
      spaced: true,
    });
  }

  return { subject, text: toText(sections), html: toHtml(subject, sections, t.format.locale || "en") };
}
