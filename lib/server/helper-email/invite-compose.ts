import { defang, escapeHtml } from "./compose";

if (typeof window !== "undefined") {
  throw new Error("lib/server/helper-email/invite-compose.ts is server-only.");
}

export type InviteEmailInput = {
  helperName: string;
  personFirstName: string;
  confirmUrl: string;
};

/** Designer round 1 invitation words, English only for PR (1). */
export function composeHelperInvite(input: InviteEmailInput): { subject: string; text: string; html: string } {
  const person = input.personFirstName;
  // The name goes into an email to any address, so a web address in it is
  // defanged the way the call email defangs quoted text: no mail program
  // turns it into a link, and real names like J.Smith pass through.
  const helper = defang(input.helperName);
  const subject = `${person} would like you to be their call helper`;
  const hello = `Hello ${helper}, ${person} uses My Call Helper, a free app that listens to their phone calls for signs of a scam. If a call looks like a scam, it can email you, so you can check on ${person}. Would you like these emails?`;
  const ignore = `If you don't know ${person}, please ignore this email. You won't get anything else from us.`;
  const text = [hello, "Yes, email me", input.confirmUrl, ignore].join("\n\n");
  const html = [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head><meta charset=\"utf-8\"><title>" + escapeHtml(subject) + "</title></head>",
    "<body>",
    `<p>${escapeHtml(hello)}</p>`,
    `<p><a href="${escapeHtml(input.confirmUrl)}">Yes, email me</a></p>`,
    `<p>${escapeHtml(ignore)}</p>`,
    "</body>",
    "</html>",
  ].join("");
  return { subject, text, html };
}
