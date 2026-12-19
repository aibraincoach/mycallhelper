// The helper save policy, shared by Welcome (#9) and any later screen that
// edits or relies on the helper (for example the helper email on STOP, #6).
// Pure: no storage, no DOM.

import { HELPER_EMAIL_LIMITS } from "@/lib/helper-email/limits";

/** Longest helper name kept, in characters (code points): the helper email's bound (issue 233, R3). */
export const HELPER_NAME_MAX = HELPER_EMAIL_LIMITS.nameChars;

/**
 * Cut a helper name to HELPER_NAME_MAX characters (code points, so an emoji is
 * never split into half a surrogate pair). Used on the Welcome name box so a
 * 5,000-character paste becomes a name the app and the helper email can carry.
 */
export function clampHelperName(value: string): string {
  const chars = [...value];
  return chars.length > HELPER_NAME_MAX ? chars.slice(0, HELPER_NAME_MAX).join("") : value;
}

/** A simple shape check, not full RFC validation: something@something.tld, no spaces. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type HelperFields = {
  name: string;
  email: string;
  phone: string;
  /** Slice 53 (issue 171): the person's own first name, optional; kept only with a saved helper. */
  personFirstName?: string;
};

export type HelperSaveDecision =
  /** Name and a valid email: store this (every field trimmed). */
  | { kind: "save"; helper: HelperFields }
  /** Every field empty: store nothing (first visit) or remove the helper (edit mode). */
  | { kind: "none" }
  /**
   * Anything else: store nothing. `nameMissing` puts "Please add their name." on the name box;
   * `emailBad` puts "Please check the email address." on the email box (a typed email that does
   * not look right, or a blank one while the email is required).
   */
  | {
      kind: "invalid";
      nameMissing: boolean;
      emailBad: boolean;
      /** Slice 53 (issue 171): only the person's own first name was typed; the first-name box says to add the helper. */
      firstNameOnly?: boolean;
    };

export function decideHelperSave(
  raw: HelperFields,
  options: { emailRequired?: boolean; personFirstNameShown?: boolean } = {},
): HelperSaveDecision {
  const emailRequired = options.emailRequired ?? true;
  const name = raw.name.trim();
  const email = raw.email.trim();
  const phone = raw.phone.trim();
  if (!name && !email && !phone) {
    // Slice 53: a first name with no helper has no use, so say so instead of dropping it.
    if (options.personFirstNameShown && raw.personFirstName?.trim())
      return { kind: "invalid", nameMissing: false, emailBad: false, firstNameOnly: true };
    return { kind: "none" };
  }
  // Slice 35: while the helper email is off, the email is optional; one that is typed must still look right.
  const emailBad = email ? !EMAIL_PATTERN.test(email) : emailRequired;
  if (name && !emailBad) {
    const personFirstName = raw.personFirstName?.trim();
    return { kind: "save", helper: personFirstName ? { name, email, phone, personFirstName } : { name, email, phone } };
  }
  return { kind: "invalid", nameMissing: !name, emailBad };
}
