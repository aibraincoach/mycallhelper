import { getHelper, setHelper, type HelperRecord } from "@/lib/db";
import { sessionFetch } from "@/lib/session/client";

/**
 * Issue 328 PR (2): the person's side of the confirmation. The invite goes out
 * after a good Save with a new or changed email, and once for a helper saved
 * before this change, when the app opens. My calls refreshes the state while
 * waiting or yes. Saving never waits on these and never fails because of them:
 * both entry points catch everything and resolve.
 *
 * The store and the POST are parameters so the rules are testable without a
 * browser; the app passes the IndexedDB record and the session POST.
 */
export const HELPER_INVITE_ROUTE = "/api/helper-email/invite";
export const HELPER_STATUS_ROUTE = "/api/helper-email/status";

const DAY_MS = 24 * 60 * 60 * 1000;
const STATUS_MS = 5 * 60 * 1000;

export type ConsentStore = {
  load: () => Promise<HelperRecord | undefined>;
  save: (helper: HelperRecord) => Promise<void>;
};

export type ConsentPost = (url: string, body: object) => Promise<{ status: number; body: unknown }>;

const dbStore: ConsentStore = { load: getHelper, save: setHelper };

async function defaultPost(url: string, body: object): Promise<{ status: number; body: unknown }> {
  const response = await sessionFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }
  return { status: response.status, body: parsed };
}

function sameDay(a: string | undefined, now: number): boolean {
  if (!a) return false;
  const at = Date.parse(a);
  if (!Number.isFinite(at)) return false;
  return now - at < DAY_MS;
}

function bodyObject(body: unknown): Record<string, unknown> {
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

/**
 * Invite once per address per day. A settled answer (yes or no) is never
 * re-invited; a failed invite is tried again at the next opening.
 */
export async function ensureHelperInvite(
  store: ConsentStore = dbStore,
  post: ConsentPost = defaultPost,
): Promise<void> {
  let helper: HelperRecord | undefined;
  try {
    helper = await store.load();
  } catch {
    return;
  }
  if (!helper) return;
  const email = helper.email.trim().toLowerCase();
  if (!email) return;
  const now = Date.now();
  const sameAddress = helper.helperConsentEmail?.trim().toLowerCase() === email;
  if (sameAddress) {
    // One attempt per address per day: a settled answer is never re-invited,
    // and a failed invite waits for the next opening.
    if (helper.helperConsentState === "yes" || helper.helperConsentState === "no") return;
    if (sameDay(helper.helperConsentAskedAt, now)) return;
  }
  let status = 0;
  let answer: Record<string, unknown> = {};
  try {
    const sent = await post(HELPER_INVITE_ROUTE, {
      helper: { name: helper.name, email: helper.email.trim() },
      ...(helper.personFirstName ? { person: { firstName: helper.personFirstName } } : {}),
    });
    status = sent.status;
    answer = bodyObject(sent.body);
  } catch {
    // Tried today: the next opening tries again, at most once a day.
    try {
      await store.save({
        ...helper,
        helperConsentEmail: helper.email.trim(),
        helperConsentAskedAt: new Date(now).toISOString(),
      });
    } catch {
      // Saving never fails because of the invite.
    }
    return;
  }
  // The attempt counts for today whatever the answer, so one address is never
  // asked twice in a day.
  const next: HelperRecord = {
    ...helper,
    helperConsentEmail: helper.email.trim(),
    helperConsentAskedAt: new Date(now).toISOString(),
  };
  if (status === 503 && answer.error === "disabled") {
    // The switch is off: no ticket and no state, so every screen keeps
    // today's words. The next opening tries again.
    next.helperConsentSwitchOn = false;
  } else if (status === 200) {
    next.helperConsentSwitchOn = true;
    if (typeof answer.ticket === "string" && answer.ticket) next.helperConsentTicket = answer.ticket;
    if (answer.answer === "yes" || answer.answer === "no") next.helperConsentState = answer.answer;
    else next.helperConsentState = "waiting";
  }
  try {
    await store.save(next);
  } catch {
    // Saving never fails because of the invite.
  }
}

/**
 * While waiting or yes, ask for the state at most every 5 minutes. A rejected
 * ticket is forgotten so the next opening invites again.
 */
export async function refreshHelperStatus(
  store: ConsentStore = dbStore,
  post: ConsentPost = defaultPost,
): Promise<void> {
  let helper: HelperRecord | undefined;
  try {
    helper = await store.load();
  } catch {
    return;
  }
  if (!helper) return;
  const ticket = helper.helperConsentTicket;
  const state = helper.helperConsentState;
  if (!ticket || (state !== "waiting" && state !== "yes")) return;
  const now = Date.now();
  const checked = helper.helperConsentCheckedAt ? Date.parse(helper.helperConsentCheckedAt) : NaN;
  if (Number.isFinite(checked) && now - checked < STATUS_MS) return;
  let status = 0;
  let answer: Record<string, unknown> = {};
  try {
    const sent = await post(HELPER_STATUS_ROUTE, { ticket });
    status = sent.status;
    answer = bodyObject(sent.body);
  } catch {
    return;
  }
  const next: HelperRecord = { ...helper, helperConsentCheckedAt: new Date(now).toISOString() };
  if (status === 401) {
    delete next.helperConsentTicket;
  } else if (status === 200) {
    next.helperConsentSwitchOn = true;
    const value = answer.status;
    if (value === "yes" || value === "no" || value === "waiting") next.helperConsentState = value;
  } else if (status === 503 && answer.error === "disabled") {
    next.helperConsentSwitchOn = false;
  }
  try {
    await store.save(next);
  } catch {
    // A status check never breaks the screen.
  }
}
