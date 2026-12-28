import { defang, renderEmail, type Section } from "./compose";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/invite-compose.ts is server-only.");
}

export type InviteEmailInput = {
  helperName: string;
  /** The person's own first name; null when they didn't give one. */
  personFirstName: string | null;
  confirmUrl: string;
};

/**
 * PROVISIONAL (designer pending): the fallback words when the person gave no
 * first name. The invitation isn't used on the live site before the designer
 * has approved these words.
 */
const NO_NAME_SUBJECT = "Someone you know would like you to be their call helper";

/** Designer round 1 invitation words, English only for PR (1). */
export function composeHelperInvite(input: InviteEmailInput): { subject: string; text: string; html: string } {
  const person = input.personFirstName;
  // The name goes into an email to any address, so a web address in it is
  // defanged the way the call email defangs quoted text: no mail program
  // turns it into a link, and real names like J.Smith pass through.
  const helper = defang(input.helperName);
  const subject = person ? `${person} would like you to be their call helper` : NO_NAME_SUBJECT;
  const hello = person
    ? `Hello ${helper}, ${person} uses My Call Helper, a free app that listens to their phone calls for signs of a scam. If a call looks like a scam, it can email you, so you can check on ${person}. Would you like these emails?`
    : `Hello ${helper}, someone you know uses My Call Helper, a free app that listens to their phone calls for signs of a scam. If a call looks like a scam, it can email you, so you can check on them. Would you like these emails?`;
  const ignore = person
    ? `If you don't know ${person}, please ignore this email. You won't get anything else from us.`
    : "If you don't know who this could be, please ignore this email. You won't get anything else from us.";
  const sections: Section[] = [
    { paragraphs: [[hello]] },
    { paragraphs: [], links: [{ text: "Yes, email me", href: input.confirmUrl, button: true }] },
    { paragraphs: [[ignore]], muted: true },
  ];
  return renderEmail(subject, sections, "en");
}
