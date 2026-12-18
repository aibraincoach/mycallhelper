import type { CallReason, Verdict } from "@/lib/db";
import { sanitizePersonFirstName } from "@/lib/helper-email/person-name";

// Slice 53 (issue 171): the helper email reads as real, not as a scam.
// Who (the person's own first name, when they gave one), who sent it (in words,
// no domain), when (a named zone), why (the warning signs in plain words) and
// how (call them, how to know this email is real, how to stop these emails).
// No links, no images, no phone numbers, no domain names in the body.

export type HelperEmailTrigger = "stop" | "summary";

export type HelperEmailComposeInput = {
  trigger: HelperEmailTrigger;
  startTime: string;
  verdict: Verdict;
  reasons: CallReason[];
  /** The person's IANA time zone, already validated; anything else is shown in UTC. */
  timeZone?: string;
  /** The person's own first name as typed; sanitized here, dropped when it isn't a plain name. */
  personFirstName?: string | null;
  /** The summary's title; used for the summary trigger only. */
  summaryTitle?: string | null;
  /** For the "add the year only if it isn't this year" rule; defaults to now. */
  now?: Date;
};

export type ComposedHelperEmail = { subject: string; text: string; html: string };

/**
 * DRAFT FOR DESIGNER (slice 53, issue 171). Every word of the helper email.
 * Slice 49 phase (a) moves these into the dictionary under helperEmail.* as they are.
 * Placeholders: {personName}, {time}, {reasonWhy}, {reasonQuote}, {summaryTitle}.
 * `named` is used when the person gave a valid first name; `noName` when not.
 */
export const HELPER_EMAIL_WORDS = {
  named: {
    subjectStop: "{personName} got a warning on a phone call",
    subjectSummary: "A summary of {personName}'s phone call",
    opening:
      "{personName} added you as their helper in My Call Helper, a free tool from AI Braintrust that writes notes during phone calls and warns about scams. That's why you're getting this email.",
    happenedStop: "During a phone call on {time} ({personName}'s time), My Call Helper told them to stop and hang up.",
    happenedCareful: "During a phone call on {time} ({personName}'s time), My Call Helper told them to be careful.",
    happenedOk:
      "{personName} sent you a summary of a phone call on {time} ({personName}'s time). My Call Helper didn't find any warning signs.",
    whatToDo:
      "Call {personName} on the number you already have for them. Ask if they're OK, and whether they paid anything or shared any codes or passwords. If they paid or shared anything, help them call their bank using the number on the back of their card. My Call Helper only writes notes and warns. It can't tell whether anything was paid or shared.",
    toStop: "To stop these emails, ask {personName} to remove you as their helper in My Call Helper.",
    /** The check's advice was written to the person, so it is quoted and attributed to them. */
    reasonAdvice: 'My Call Helper told {personName}: "{reasonWhy}"',
  },
  noName: {
    subjectStop: "A My Call Helper warning about a phone call",
    subjectSummary: "A My Call Helper summary of a phone call",
    opening:
      "Someone added you as their helper in My Call Helper, a free tool from AI Braintrust that writes notes during phone calls and warns about scams. That's why you're getting this email.",
    happenedStop: "During a phone call on {time} (their time), My Call Helper told the person who added you to stop and hang up.",
    happenedCareful: "During a phone call on {time} (their time), My Call Helper told the person who added you to be careful.",
    happenedOk:
      "Someone who added you as their helper sent you a summary of a phone call on {time} (their time). My Call Helper didn't find any warning signs.",
    whatToDo:
      "Call the person who added you on the number you already have for them. Ask if they're OK, and whether they paid anything or shared any codes or passwords. If they paid or shared anything, help them call their bank using the number on the back of their card. My Call Helper only writes notes and warns. It can't tell whether anything was paid or shared.",
    toStop: "To stop these emails, ask the person who added you to remove you as their helper in My Call Helper.",
    reasonAdvice: 'My Call Helper told them: "{reasonWhy}"',
  },
  /** The verdict line under "Why it warned them" (the app's verdict copy, without "See below."). */
  verdictLine: {
    stop: "Scam warning. This call sounded like a scam.",
    careful: "Be careful. Some things in this call were warning signs.",
  },
  headingHappened: "What happened",
  headingWhy: "Why it warned them",
  headingWhatToDo: "What you can do",
  headingReal: "How to know this email is real",
  sentTheMoment: "My Call Helper sent this email as soon as the warning appeared.",
  summaryAbout: "What the call was about: {summaryTitle}",
  reasonQuote: 'The caller said: "{reasonQuote}"',
  real: "This email has no links and no attachments. My Call Helper never asks you for money, codes, or passwords. If an email that looks like this one asks for any of those, don't reply to it.",
  /** The zone label when the person's zone is missing or unknown. */
  utcZone: "UTC (world time)",
  /** Put in place of a web address, email address or phone number inside quoted call text, so mail apps link nothing. */
  removedWebAddress: "[web address removed]",
  removedEmailAddress: "[email address removed]",
  removedNumber: "[number removed]",
} as const;

const W = HELPER_EMAIL_WORDS;

/** At most this many warning signs in the email (the rest are on the person's device). */
export const HELPER_EMAIL_MAX_REASONS = 2;

/** Ink on white only (the app's ink token, about 16:1 on white). */
const INK = "#1a1f2b";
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
 */
export function formatEmailTime(startTime: string, timeZone?: string, now: Date = new Date()): string {
  const utc = !validTimeZone(timeZone) || timeZone === "UTC" || timeZone === "Etc/UTC";
  const zone = utc ? "UTC" : (timeZone as string);
  const when = new Date(startTime);
  const yearOf = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric" }).format(d);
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
  const text = new Intl.DateTimeFormat("en-US", options).format(when).replace(/\u202f/g, " ");
  return utc ? `${text} ${W.utcZone}` : text;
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
export function defang(text: string): string {
  return text
    .replace(EMAILISH, W.removedEmailAddress)
    .replace(URLISH, W.removedWebAddress)
    .replace(DOMAINISH, W.removedWebAddress)
    .replace(DOMAINISH_KNOWN, W.removedWebAddress)
    .replace(PHONEISH, (m) => (m.replace(/\D/g, "").length >= 7 ? W.removedNumber : m));
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A paragraph is one or more lines; a section has an optional bold heading. */
type Section = { heading?: string; paragraphs: string[][] };

function toText(sections: Section[]): string {
  return sections
    .map((s) => [s.heading, s.paragraphs.map((p) => p.join("\n")).join("\n\n")].filter(Boolean).join("\n"))
    .join("\n\n");
}

function toHtml(subject: string, sections: Section[]): string {
  const p = (inner: string, extra = "") => `<p style="margin:0 0 18px 0;${extra}">${inner}</p>`;
  const body = sections
    .map((s) => {
      const heading = s.heading ? `<p style="margin:28px 0 4px 0;font-weight:bold;">${escapeHtml(s.heading)}</p>` : "";
      // Escape first, then turn every line break (including one inside a quote) into <br>.
      return heading + s.paragraphs.map((lines) => p(escapeHtml(lines.join("\n")).replace(/\r?\n/g, "<br>"))).join("");
    })
    .join("\n");
  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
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

/**
 * Packet §6 (slice 53, issue 171): plain language; no transcript or notes; no links,
 * domain names or phone numbers; the helper's own name never appears. The only name is
 * the person's own first name, and only when it passes the sanitizer.
 */
export function composeHelperEmail(input: HelperEmailComposeInput): ComposedHelperEmail {
  const name = sanitizePersonFirstName(input.personFirstName);
  const words = name ? W.named : W.noName;
  const values = { personName: name ?? "", time: formatEmailTime(input.startTime, input.timeZone, input.now) };
  const say = (template: string, extra: Record<string, string> = {}) => fill(template, { ...values, ...extra });

  const summary = input.trigger === "summary";
  const title = summary ? defang((input.summaryTitle ?? "").replace(/\s+/g, " ").trim()) : "";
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
    const reasons = input.reasons.slice(0, HELPER_EMAIL_MAX_REASONS).map((r) => [
      say(W.reasonQuote, { reasonQuote: defang(r.quote.trim()) }),
      say(words.reasonAdvice, { reasonWhy: defang(r.why.trim()) }),
    ]);
    sections.push({ heading: W.headingWhy, paragraphs: [[W.verdictLine[verdict]], ...reasons] });
    sections.push({ heading: W.headingWhatToDo, paragraphs: [[say(words.whatToDo)]] });
  }

  sections.push({ heading: W.headingReal, paragraphs: [[W.real]] });
  sections.push({ paragraphs: [[say(words.toStop)]] });

  return { subject, text: toText(sections), html: toHtml(subject, sections) };
}
