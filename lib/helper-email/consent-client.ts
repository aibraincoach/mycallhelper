import {
  clearHelperConsent,
  getHelper,
  updateHelperConsent,
  type HelperConsentFields,
  type HelperRecord,
} from "@/lib/db";
import { sessionFetch } from "@/lib/session/client";
import { helperEmailLive } from "./display";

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

export type ConsentMatch = { email: string; ticket?: string; checkedAt?: string };

export type ConsentStore = {
  load: () => Promise<HelperRecord | undefined>;
  /** Conditional consent-field patch (round 2.1); false when the record moved on. */
  update: (match: ConsentMatch, patch: Partial<HelperConsentFields>) => Promise<boolean>;
  /** Drop all consent fields (round 2.3). */
  clear: (email: string) => Promise<boolean>;
};

export type ConsentPost = (url: string, body: object) => Promise<{ status: number; body: unknown }>;

// Round 2.5: one request at a time per address per page. A second caller waits
// for the running one, then re-evaluates against the fresh record.
const inflight = new Map<string, Promise<void>>();

async function runExclusive(email: string, body: () => Promise<void>): Promise<void> {
  let running = inflight.get(email);
  while (running) {
    try {
      await running;
    } catch {
      // The first attempt's outcome is its own; re-evaluate below.
    }
    running = inflight.get(email);
  }
  const own = Promise.resolve().then(body);
  inflight.set(email, own);
  try {
    await own;
  } finally {
    if (inflight.get(email) === own) inflight.delete(email);
  }
}

const dbStore: ConsentStore = { load: getHelper, update: updateHelperConsent, clear: clearHelperConsent };

async function defaultPost(url: string, body: object): Promise<{ status: number; body: unknown }> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Helper consent request timed out"));
      controller.abort();
    }, 15_000);
  });
  try {
    const request = async () => {
      const response = await sessionFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const parsed: unknown = await response.json().catch(() => null);
      return { status: response.status, body: parsed };
    };
    return await Promise.race([request(), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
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
  if (helper.helperConsentSwitchOn === false || helper.helperConsentStatusUnknown) return undefined;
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
  if (!helperEmailLive()) return;
  let helper: HelperRecord | undefined;
  try {
    helper = await store.load();
  } catch {
    return;
  }
  if (!helper) return;
  const email = helper.email.trim();
  if (!email) return;
  const expected = { ticket: helper.helperConsentTicket, checkedAt: helper.helperConsentCheckedAt };
  return runExclusive(normEmail(email), () => inviteOnce(store, post, email, expected));
}

async function inviteOnce(store: ConsentStore, post: ConsentPost, email: string, expected: Pick<ConsentMatch, "ticket" | "checkedAt">): Promise<void> {
  // Status-ticket renewal also reaches this path, and a queued invite may
  // become disabled while waiting for the per-address lock.
  if (!helperEmailLive()) return;
  let helper: HelperRecord | undefined;
  try {
    helper = await store.load();
  } catch {
    return;
  }
  if (!helper || normEmail(helper.email) !== normEmail(email) ||
      helper.helperConsentTicket !== expected.ticket || helper.helperConsentCheckedAt !== expected.checkedAt) return;
  if (!helperEmailLive()) return;
  const now = Date.now();
  const sameAddress = normEmail(helper.helperConsentEmail) === normEmail(email);
  if (sameAddress) {
    // Settled with its ticket: never again. Sent: once, never again. Anything
    // else: one attempt per address per day.
    if (helper.helperConsentTicket) return;
    if (helper.helperConsentInviteSentAt) return;
    if (sameDay(helper.helperConsentAskedAt, now)) return;
  } else {
    // Another address drops all consent fields first (round 2.3).
    try {
      if (!await store.clear(email)) return;
      helper = await store.load();
      if (!helper || normEmail(helper.email) !== normEmail(email) || normEmail(helper.helperConsentEmail) === normEmail(email)) return;
    } catch {
      return;
    }
  }
  if (!helperEmailLive()) return;
  const match = { email, ticket: helper.helperConsentTicket, checkedAt: helper.helperConsentCheckedAt };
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
      await store.update(match, { helperConsentEmail: email, helperConsentAskedAt: new Date(now).toISOString() });
    } catch {
      // Saving never fails because of the invite.
    }
    return;
  }
  if (answer.error === "disabled") {
    // A fresh helper stays exactly as saved. The next opening can invite as
    // soon as the switch is on. Previous consent for this address is kept.
    if (sameAddress && helper.helperConsentSwitchOn !== false) {
      try {
        await store.update(match, { helperConsentSwitchOn: false });
      } catch {
        // Saving never fails because of the invite.
      }
    }
    return;
  }
  // An attempt while enabled or unknown counts for today.
  const patch: Partial<HelperConsentFields> = {
    helperConsentEmail: email,
    helperConsentAskedAt: new Date(now).toISOString(),
  };
  if (status === 200) {
    patch.helperConsentSwitchOn = true;
    patch.helperConsentStatusUnknown = false;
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
    await store.update(match, patch);
  } catch {
    // Saving never fails because of the invite.
  }
}

/**
 * While waiting, yes or no, ask at most every five minutes. A rejected ticket
 * (the signing secret changed) renews once in the same opening.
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
  const checkedAt = helper.helperConsentCheckedAt;
  return runExclusive(normEmail(email), () => statusOnce(store, post, email, ticket, checkedAt));
}

async function statusOnce(store: ConsentStore, post: ConsentPost, email: string, ticket: string, checkedAt: string | undefined): Promise<void> {
  let helper: HelperRecord | undefined;
  try {
    helper = await store.load();
  } catch {
    return;
  }
  if (!helper || normEmail(helper.email) !== normEmail(email) ||
      normEmail(helper.helperConsentEmail) !== normEmail(email) ||
      helper.helperConsentTicket !== ticket || helper.helperConsentCheckedAt !== checkedAt) return;
  const now = Date.now();
  const checked = checkedAt ? Date.parse(checkedAt) : NaN;
  if (Number.isFinite(checked) && now - checked < STATUS_MS) return;
  const match = { email, ticket, checkedAt };
  const attemptedAt = new Date(now).toISOString();
  let status = 0;
  let answer: Record<string, unknown> = {};
  try {
    const sent = await post(HELPER_STATUS_ROUTE, { ticket });
    status = sent.status;
    answer = bodyObject(sent.body);
  } catch {
    // Failed attempts count for the same five-minute interval.
  }
  if (status === 401 && answer.error !== "disabled") {
    // The signing secret changed. The old invitation link is gone too. Clear
    // its ticket and sent mark, then renew once while still holding the lock.
    try {
      const cleared = await store.update(
        match,
        {
          helperConsentTicket: undefined,
          helperConsentInviteSentAt: undefined,
          helperConsentAskedAt: undefined,
          helperConsentCheckedAt: attemptedAt,
          helperConsentStatusUnknown: true,
        },
      );
      if (cleared) await inviteOnce(store, post, email, { ticket: undefined, checkedAt: attemptedAt });
    } catch {
      // A status check never breaks the screen.
    }
    return;
  }
  const patch: Partial<HelperConsentFields> = {
    helperConsentCheckedAt: attemptedAt,
    helperConsentStatusUnknown: true,
  };
  const value = answer.status;
  if (answer.error === "disabled") patch.helperConsentSwitchOn = false;
  else if (status === 200) {
    patch.helperConsentSwitchOn = true;
    if (value === "yes" || value === "no" || value === "waiting") {
      patch.helperConsentState = value;
      patch.helperConsentStatusUnknown = false;
    }
  }
  try {
    await store.update(match, patch);
  } catch {
    // A status check never breaks the screen.
  }
}

/**
 * A 403 not_confirmed carried an answer (round 2.6): no and waiting update
 * the stored state; unknown stores nothing.
 */
export async function noteConsentAnswer(email: string, answer: "no" | "waiting", checkedAt = new Date().toISOString()): Promise<void> {
  try {
    await updateHelperConsent(
      { email },
      {
        helperConsentEmail: email,
        helperConsentState: answer,
        helperConsentSwitchOn: true,
        helperConsentStatusUnknown: false,
        helperConsentCheckedAt: checkedAt,
      },
    );
  } catch {
    // A refusal note never breaks the screen.
  }
}
