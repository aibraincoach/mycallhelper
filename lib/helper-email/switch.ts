/**
 * Issue 6: is the helper email live? Slice 35 added this switch (off) while production could
 * not send. Slice 38 turned it on after the live check: two sends through the production route
 * answered 200 on 2026-12-17 (Resend's test inbox and a real inbox). Set it back to false to
 * return every screen to the honest "I can't email them for you yet" wording.
 */
export const HELPER_EMAIL_LIVE = true;
