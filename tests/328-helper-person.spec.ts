import { expect, test } from "@playwright/test";
import { ensureHelperInvite, refreshHelperStatus } from "../lib/helper-email/consent-client";
import type { HelperRecord } from "../lib/db";

// Issue 328 PR (2), the person's side: invite once per address per day, status
// refresh at most every 5 minutes. The store and the POST are injected; the
// client never throws and never waits on the network.

type Post = (url: string, body: object) => Promise<{ status: number; body: unknown }>;

const CONSENT_KEYS = [
  "helperConsentEmail",
  "helperConsentTicket",
  "helperConsentState",
  "helperConsentAskedAt",
  "helperConsentCheckedAt",
  "helperConsentInviteSentAt",
  "helperConsentSwitchOn",
] as const;

function memoryStore(helper: HelperRecord | undefined) {
  let current = helper;
  return {
    load: async () => current,
    save: async (next: HelperRecord) => {
      current = next;
    },
    update: async (match: { email: string; ticket?: string }, patch: Record<string, unknown>) => {
      if (!current) return false;
      if (current.email.trim().toLowerCase() !== match.email.trim().toLowerCase()) return false;
      if (match.ticket !== undefined && current.helperConsentTicket !== match.ticket) return false;
      current = { ...current, ...patch };
      return true;
    },
    clear: async () => {
      if (!current) return;
      const next = { ...current };
      for (const key of CONSENT_KEYS) delete (next as Record<string, unknown>)[key];
      current = next;
    },
    get: () => current,
  };
}

const HELPER: HelperRecord = { name: "Sarah", email: "sarah@example.test", phone: "" };

function okInvite(ticket = "ticket-1", answer?: "yes" | "no"): Post {
  return async () => ({ status: 200, body: answer ? { ok: true, answer, ticket } : { ok: true, id: "m1", ticket } });
}

test("a save with a new email invites once and stores the ticket", async () => {
  const store = memoryStore({ ...HELPER });
  let posts = 0;
  await ensureHelperInvite(store, async (url, body) => {
    posts += 1;
    expect(url).toBe("/api/helper-email/invite");
    expect((body as { helper: { email: string } }).helper.email).toBe(HELPER.email);
    return okInvite()(url, body);
  });
  expect(posts).toBe(1);
  const saved = store.get();
  expect(saved?.helperConsentEmail).toBe(HELPER.email);
  expect(saved?.helperConsentTicket).toBe("ticket-1");
  expect(saved?.helperConsentState).toBe("waiting");
  expect(typeof saved?.helperConsentAskedAt).toBe("string");
});

test("a changed email starts everything again", async () => {
  const store = memoryStore({
    ...HELPER,
    email: "new@example.test",
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "old-ticket",
    helperConsentState: "yes",
    helperConsentAskedAt: new Date().toISOString(),
  });
  let posts = 0;
  await ensureHelperInvite(store, async (...args) => {
    posts += 1;
    return okInvite("ticket-2")(...args);
  });
  expect(posts).toBe(1);
  const saved = store.get();
  expect(saved?.helperConsentEmail).toBe("new@example.test");
  expect(saved?.helperConsentTicket).toBe("ticket-2");
  expect(saved?.helperConsentState).toBe("waiting");
});

test("an invite answered yes or no stores the answer and sends nothing more", async () => {
  for (const answer of ["yes", "no"] as const) {
    const store = memoryStore({ ...HELPER });
    let posts = 0;
    await ensureHelperInvite(store, async (...args) => {
      posts += 1;
      return okInvite("t", answer)(...args);
    });
    expect(posts).toBe(1);
    expect(store.get()?.helperConsentState).toBe(answer);
    await ensureHelperInvite(store, async () => {
      posts += 1;
      return { status: 200, body: {} };
    });
    expect(posts).toBe(1);
  }
});

test("a failed invite is tried again at the next opening, at most once a day", async () => {
  const store = memoryStore({ ...HELPER });
  let posts = 0;
  const fail: Post = async () => ({ status: 503, body: { ok: false, error: "disabled" } });
  await ensureHelperInvite(store, async (...args) => {
    posts += 1;
    return fail(...args);
  });
  expect(posts).toBe(1);
  // Same opening again: no second POST.
  await ensureHelperInvite(store, async (...args) => {
    posts += 1;
    return fail(...args);
  });
  expect(posts).toBe(1);
  // Next day: tried again.
  const saved = store.get();
  if (!saved) throw new Error("no helper");
  saved.helperConsentAskedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
  await ensureHelperInvite(store, async (...args) => {
    posts += 1;
    return okInvite("t2")(...args);
  });
  expect(posts).toBe(2);
  expect(store.get()?.helperConsentTicket).toBe("t2");
});

test("the invite never throws and saving never waits on it", async () => {
  const store = memoryStore({ ...HELPER });
  await ensureHelperInvite(store, async () => {
    throw new Error("network down");
  });
  expect(store.get()?.helperConsentTicket).toBeUndefined();
});

test("no email on file invites nothing", async () => {
  const store = memoryStore({ name: "Sarah", email: "", phone: "" });
  let posts = 0;
  await ensureHelperInvite(store, async () => {
    posts += 1;
    return { status: 200, body: {} };
  });
  expect(posts).toBe(0);
});

test("the status refresh stores yes and asks at most every 5 minutes", async () => {
  const store = memoryStore({
    ...HELPER,
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "t1",
    helperConsentState: "waiting",
    helperConsentAskedAt: new Date().toISOString(),
  });
  let posts = 0;
  await refreshHelperStatus(store, async () => {
    posts += 1;
    return { status: 200, body: { ok: true, status: "yes" } };
  });
  expect(posts).toBe(1);
  expect(store.get()?.helperConsentState).toBe("yes");
  expect(typeof store.get()?.helperConsentCheckedAt).toBe("string");
  await refreshHelperStatus(store, async () => {
    posts += 1;
    return { status: 200, body: { ok: true, status: "yes" } };
  });
  expect(posts).toBe(1);
});

test("a no becomes a yes when the server says so", async () => {
  const store = memoryStore({
    ...HELPER,
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "t1",
    helperConsentState: "no" as const,
    helperConsentAskedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  });
  let posts = 0;
  await refreshHelperStatus(store, async () => {
    posts += 1;
    return { status: 200, body: { ok: true, status: "yes" } };
  });
  expect(posts).toBe(1);
  expect(store.get()?.helperConsentState).toBe("yes");
  await refreshHelperStatus(store, async () => {
    posts += 1;
    return { status: 200, body: { ok: true, status: "yes" } };
  });
  expect(posts).toBe(1);
});

test("a rejected ticket is forgotten so the next opening invites again", async () => {
  const store = memoryStore({
    ...HELPER,
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "bad",
    helperConsentState: "waiting",
    helperConsentAskedAt: new Date().toISOString(),
  });
  await refreshHelperStatus(store, async () => ({ status: 401, body: { ok: false } }));
  expect(store.get()?.helperConsentTicket).toBeUndefined();
});

// PR (2), round 2.1: a replaced helper is never written back.
test("an answer that lands after a replacement changes nothing", async () => {
  const sarah = { ...HELPER };
  const tom = { name: "Tom", email: "tom@example.test", phone: "" };
  const store = memoryStore(sarah);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const slow: Post = async () => {
    await gate;
    return { status: 200, body: { ok: true, id: "m9", ticket: "sarah-ticket" } };
  };
  const pending = ensureHelperInvite(store, slow);
  // While the invite travels, the person replaces Sarah with Tom.
  store.save(tom);
  release();
  await pending;
  expect(store.get()).toEqual(tom);
});

test("a status that lands after a replacement changes nothing", async () => {
  const sarah = {
    ...HELPER,
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "t1",
    helperConsentState: "waiting" as const,
    helperConsentAskedAt: new Date().toISOString(),
  };
  const tom = { name: "Tom", email: "tom@example.test", phone: "" };
  const store = memoryStore(sarah);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pending = refreshHelperStatus(store, async () => {
    await gate;
    return { status: 200, body: { ok: true, status: "no" } };
  });
  store.save(tom);
  release();
  await pending;
  expect(store.get()).toEqual(tom);
});

test("a status for an old ticket changes nothing", async () => {
  const first = {
    ...HELPER,
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "t1",
    helperConsentState: "waiting" as const,
    helperConsentAskedAt: new Date().toISOString(),
  };
  const store = memoryStore(first);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pending = refreshHelperStatus(store, async () => {
    await gate;
    return { status: 200, body: { ok: true, status: "no" } };
  });
  // A newer ticket lands while the old answer travels.
  store.save({ ...first, helperConsentTicket: "t2" });
  release();
  await pending;
  const saved = store.get();
  expect(saved?.helperConsentTicket).toBe("t2");
  expect(saved?.helperConsentState).toBe("waiting");
});

// PR (2), round 2.2: a sent invitation is sent once; only failures retry daily.
test("a sent invitation is never sent again, even the next day", async () => {
  const store = memoryStore({
    ...HELPER,
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "t1",
    helperConsentState: "waiting" as const,
    helperConsentAskedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
    helperConsentInviteSentAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
  });
  let posts = 0;
  await ensureHelperInvite(store, async () => {
    posts += 1;
    return { status: 200, body: {} };
  });
  expect(posts).toBe(0);
});

test("a failed invite without a ticket is tried again the next day", async () => {
  const store = memoryStore({
    ...HELPER,
    helperConsentEmail: HELPER.email,
    helperConsentAskedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
  });
  let posts = 0;
  await ensureHelperInvite(store, async () => {
    posts += 1;
    return okInvite("t9")("x", {});
  });
  expect(posts).toBe(1);
  expect(store.get()?.helperConsentTicket).toBe("t9");
});

test("an old ticket asks the invite route again, once; a yes sends nothing", async () => {
  const store = memoryStore({
    ...HELPER,
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "expired-ticket",
    helperConsentState: "yes" as const,
    helperConsentAskedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
    helperConsentInviteSentAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
  });
  await refreshHelperStatus(store, async () => ({ status: 401, body: { ok: false } }));
  expect(store.get()?.helperConsentTicket).toBeUndefined();
  let invites = 0;
  let inviteBody: unknown = null;
  await ensureHelperInvite(store, async (url, body) => {
    invites += 1;
    inviteBody = body;
    return { status: 200, body: { ok: true, answer: "yes", ticket: "fresh" } };
  });
  expect(invites).toBe(1);
  expect(store.get()?.helperConsentState).toBe("yes");
  expect(store.get()?.helperConsentTicket).toBe("fresh");
  expect(inviteBody).toBeTruthy();
});

// PR (2), round 2.3: a new address drops the old answer first.
test("a failed invite for a new address keeps no old state and no old ticket", async () => {
  const store = memoryStore({
    ...HELPER,
    email: "new@example.test",
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "old-ticket",
    helperConsentState: "yes" as const,
    helperConsentAskedAt: new Date().toISOString(),
    helperConsentInviteSentAt: new Date().toISOString(),
  });
  await ensureHelperInvite(store, async () => ({ status: 503, body: { ok: false, error: "send_failed" } }));
  const saved = store.get();
  expect(saved?.helperConsentEmail).toBe("new@example.test");
  expect(saved?.helperConsentTicket).toBeUndefined();
  expect(saved?.helperConsentState).toBeUndefined();
  expect(saved?.helperConsentInviteSentAt).toBeUndefined();
});

// PR (2), round 2.5: one request at a time per address.
test("two invites at once send a single request", async () => {
  const store = memoryStore({ ...HELPER });
  let posts = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const slow: Post = async () => {
    posts += 1;
    await gate;
    return { status: 200, body: { ok: true, id: "m1", ticket: "t" } };
  };
  const both = Promise.all([ensureHelperInvite(store, slow), ensureHelperInvite(store, slow)]);
  await new Promise((r) => setTimeout(r, 50));
  release();
  await both;
  expect(posts).toBe(1);
});

// PR (2), round 2.11: French and Spanish drafts, still unreviewed.
test("fr uses fraude and es uses usted in the confirm words", async () => {
  const { fr } = await import("../lib/i18n/fr");
  const { es } = await import("../lib/i18n/es");
  const frWords = Object.values(fr.helperConfirm).map((v) => (typeof v === "function" ? v("X") : v));
  for (const w of frWords) expect(w).not.toMatch(/arnaque/i);
  const esWords = Object.values(es.helperConfirm).map((v) => (typeof v === "function" ? v("X") : v));
  for (const w of esWords) expect(w).not.toMatch(/escríbeme|recibirás|tienes/i);
  expect(es.helperConfirm.yesButton).toBe("Sí, escríbame");
  // Round 3.2: the reviewed wording of every such button, and the invitation
  // sentence says to open it again, in both variants.
  expect(es.helperConfirm.tryAgain).toBe("Intentar de nuevo");
  expect(es.helperConfirm.stoppedLine("X")).toContain("de nuevo");
  expect(es.helperConfirm.stoppedLineNoName).toContain("de nuevo");
  expect(fr.helperConfirm.stoppedLine("X")).toContain("de nouveau");
  expect(fr.helperConfirm.stoppedLineNoName).toContain("de nouveau");
});
