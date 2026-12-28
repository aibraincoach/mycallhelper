import {
  clearHelperConsent,
  getHelper,
  updateHelperConsent,
  type HelperConsentFields,
  type HelperRecord,
} from "@/lib/db";
import { sessionFetch } from "@/lib/session/client";

/**
 * Issue 328 PR (2): the person's side of the confirmation. The invite goes out
 * after a good Save with a new or changed email, and once for a helper saved
 * before this change, when the app opens. My calls refreshes the state while
 * waiting or yes. Saving never waits on these and never fails because of them:
 * both entry points catch everything and resolve.
 *
 * Round 2: the client never writes whole records. Every write is a consent
 * field patch through lib/db.ts, conditional on the record still holding the
 * same address (and ticket for a status), so a replaced or cleared helper is
 * never written back. One request at a time per address per page; a second
 * caller waits for the first.
 *
 * The store and the POST are parameters so the rules are testable without a
 * browser; the app passes the IndexedDB record and the session POST.
 */
export const HELPER_INVITE_ROUTE = "/api/helper-email/invite";
export const HELPER_STATUS_ROUTE = "/api/helper-email/status";

const DAY_MS = 24 * 60 * 60 * 1000;
const STATUS_MS = 5 * 60 * 1000;

export type ConsentMatch = { email: string; ticket?: string };

export type ConsentStore = {
  load: () => Promise<HelperRecord | undefined>;
  /** Conditional consent-field patch (round 2.1); false when the record moved on. */
  update: (match: ConsentMatch, patch: Partial<HelperConsentFields>) => Promise<boolean>;
  /** Drop all consent fields (round 2.3). */
  clear: () => Promise<void>;
};

export type ConsentPost = (url: string, body: object) => Promise<{ status: number; body: unknown }>;

// Round 2.5: one request at a time per address per page. A second caller waits
// for the running one, then re-evaluates against the fresh record.
const inflight = new Map<string, Promise<void>>();

async function runExclusive(email: string, body: () => Promise<void>): Promise<void> {
  const running = inflight.get(email);
  if (running) {
    try {
      await running;
    } catch {
      // The first attempt's outcome is its own; re-evaluate below.
    }
    return body();
  }
  const own = body();
  inflight.set(email, own);
  try {
    await own;
  } finally {
    if (inflight.get(email) === own) inflight.delete(email);
  }
}

const dbStore: ConsentStore = { load: getHelper, update: updateHelperConsent, clear: clearHelperConsent };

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

function normEmail(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

/**
 * The stored state a screen may use: only when the record's answer belongs to
 * the current address, and never while the switch is known to be off (round
 * 2.3, 2.7). Yes, unknown or switched off: every screen as today.
 */
export function consentStateFor(helper: HelperRecord | null | undefined): "waiting" | "yes" | "no" | undefined {
  if (!helper) return undefined;
  if (helper.helperConsentSwitchOn === false) return undefined;
  if (normEmail(helper.helperConsentEmail) !== normEmail(helper.email) || !helper.email.trim()) return undefined;
  const state = helper.helperConsentState;
  return state === "waiting" || state === "yes" || state === "no" ? state : undefined;
}

/**
 * Invite once per address. A sent invitation is sent once, never again; only
 * a failed or refused one is tried again, at most once a day. A settled
 * answer with its ticket is never re-invited; a 401-cleared ticket asks the
 * invite route again, once.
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
  const email = helper.email.trim();
  if (!email) return;
  return runExclusive(normEmail(email), () => inviteOnce(store, post, email));
}

async function inviteOnce(store: ConsentStore, post: ConsentPost, email: string): Promise<void> {
  let helper: HelperRecord | undefined;
  try {
    helper = await store.load();
  } catch {
    return;
  }
  if (!helper || normEmail(helper.email) !== normEmail(email)) return;
  const now = Date.now();
  const sameAddress = normEmail(helper.helperConsentEmail) === normEmail(email);
  if (sameAddress) {
    // Settled with its ticket: never again. Sent: once, never again. Anything
    // else: one attempt per address per day.
    if ((helper.helperConsentState === "yes" || helper.helperConsentState === "no") && helper.helperConsentTicket) {
      return;
    }
    if (helper.helperConsentInviteSentAt) return;
    if (sameDay(helper.helperConsentAskedAt, now)) return;
  } else {
    // Another address drops all consent fields first (round 2.3).
    try {
      await store.clear();
    } catch {
      return;
    }
  }
  let status = 0;
  let answer: Record<string, unknown> = {};
  try {
    const sent = await post(HELPER_INVITE_ROUTE, {
      helper: { name: helper.name, email },
      ...(helper.personFirstName ? { person: { firstName: helper.personFirstName } } : {}),
    });
    status = sent.status;
    answer = bodyObject(sent.body);
  } catch {
    // Tried today: the next opening tries again, at most once a day.
    try {
      await store.update({ email }, { helperConsentEmail: email, helperConsentAskedAt: new Date(now).toISOString() });
    } catch {
      // Saving never fails because of the invite.
    }
    return;
  }
  // The attempt counts for today whatever the answer, so one address is never
  // asked twice in a day.
  const patch: Partial<HelperConsentFields> = {
    helperConsentEmail: email,
    helperConsentAskedAt: new Date(now).toISOString(),
  };
  if (status === 503 && answer.error === "disabled") {
    // The switch is off: no ticket and no state, so every screen keeps
    // today's words. The next opening tries again.
    patch.helperConsentSwitchOn = false;
  } else if (status === 200) {
    patch.helperConsentSwitchOn = true;
    if (typeof answer.ticket === "string" && answer.ticket) patch.helperConsentTicket = answer.ticket;
    if (answer.answer === "yes" || answer.answer === "no") {
      patch.helperConsentState = answer.answer;
    } else {
      patch.helperConsentState = "waiting";
      // Sent (an id or Resend's same-day 409): never sent again.
      if (typeof answer.id === "string" || answer.alreadySent === true) {
        patch.helperConsentInviteSentAt = new Date(now).toISOString();
      }
    }
  }
  try {
    // Lands only if the helper still holds this address (round 2.1).
    await store.update({ email }, patch);
  } catch {
    // Saving never fails because of the invite.
  }
}

/**
 * While waiting or yes, ask for the state at most every 5 minutes. A rejected
 * ticket is forgotten (with the sent mark) so the invite route is asked again,
 * once. A 401 also reaches state "yes": the server then answers yes and sends
 * nothing.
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
  // Round 3.1: a no can become a yes, so the status is asked while waiting,
  // yes or no. The saved call uses what is stored after that.
  if (!ticket || (state !== "waiting" && state !== "yes" && state !== "no")) return;
  const email = helper.email.trim();
  if (!email) return;
  const now = Date.now();
  const checked = helper.helperConsentCheckedAt ? Date.parse(helper.helperConsentCheckedAt) : NaN;
  if (Number.isFinite(checked) && now - checked < STATUS_MS) return;
  return runExclusive(normEmail(email), () => statusOnce(store, post, email, ticket));
}

async function statusOnce(store: ConsentStore, post: ConsentPost, email: string, ticket: string): Promise<void> {
  const now = Date.now();
  let status = 0;
  let answer: Record<string, unknown> = {};
  try {
    const sent = await post(HELPER_STATUS_ROUTE, { ticket });
    status = sent.status;
    answer = bodyObject(sent.body);
  } catch {
    return;
  }
  if (status === 401) {
    // Ticket too old (or gone): forget it and the sent mark, so the invite
    // route is asked again, once. Lands only for the same ticket (round 2.1).
    try {
      await store.update(
        { email, ticket },
        {
          helperConsentTicket: undefined,
          helperConsentInviteSentAt: undefined,
          helperConsentCheckedAt: new Date(now).toISOString(),
        },
      );
    } catch {
      // A status check never breaks the screen.
    }
    return;
  }
  if (status !== 200) {
    if (status === 503 && answer.error === "disabled") {
      try {
        await store.update(
          { email, ticket },
          { helperConsentSwitchOn: false, helperConsentCheckedAt: new Date(now).toISOString() },
        );
      } catch {
        // A status check never breaks the screen.
      }
    }
    return;
  }
  const patch: Partial<HelperConsentFields> = {
    helperConsentSwitchOn: true,
    helperConsentCheckedAt: new Date(now).toISOString(),
  };
  const value = answer.status;
  if (value === "yes" || value === "no" || value === "waiting") patch.helperConsentState = value;
  try {
    await store.update({ email, ticket }, patch);
  } catch {
    // A status check never breaks the screen.
  }
}

/**
 * A 403 not_confirmed carried an answer (round 2.6): no and waiting update
 * the stored state; unknown stores nothing.
 */
export async function noteConsentAnswer(email: string, answer: "no" | "waiting"): Promise<void> {
  try {
    await updateHelperConsent(
      { email },
      { helperConsentState: answer, helperConsentCheckedAt: new Date().toISOString() },
    );
  } catch {
    // A refusal note never breaks the screen.
  }
}


