import { expect, test } from "@playwright/test";
import { consentStateFor, ensureHelperInvite, refreshHelperStatus } from "../lib/helper-email/consent-client";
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
  "helperConsentStatusUnknown",
] as const;

function memoryStore(helper: HelperRecord | undefined) {
  let current = helper;
  return {
    load: async () => current,
    save: async (next: HelperRecord) => {
      current = next;
    },
    update: async (match: { email: string; ticket?: string; checkedAt?: string }, patch: Record<string, unknown>) => {
      if (!current) return false;
      if (current.email.trim().toLowerCase() !== match.email.trim().toLowerCase()) return false;
      if ("ticket" in match && current.helperConsentTicket !== match.ticket) return false;
      if ("checkedAt" in match && current.helperConsentCheckedAt !== match.checkedAt) return false;
      current = { ...current, ...patch };
      return true;
    },
    clear: async (email?: string) => {
      if (!current) return false;
      if (email && (current.email !== email || current.helperConsentEmail === email)) return false;
      const next = { ...current };
      for (const key of CONSENT_KEYS) delete (next as Record<string, unknown>)[key];
      current = next;
      return true;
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

for (const status of [200, 503, 401]) {
  test(`a disabled invite (${status}) leaves a new record untouched; prior state and status throttling remain`, async () => {
    const newHelper = memoryStore({ ...HELPER });
    const invited: string[] = [];
    const disabled: Post = async (url) => {
      invited.push(url);
      return { status, body: { ok: false, error: "disabled" } };
    };
    await ensureHelperInvite(newHelper, disabled);
    expect(newHelper.get()).toStrictEqual(HELPER);
    expect(consentStateFor(newHelper.get())).toBeUndefined();
    await ensureHelperInvite(newHelper, disabled);
    expect(invited).toEqual(["/api/helper-email/invite", "/api/helper-email/invite"]);
    expect(newHelper.get()).toStrictEqual(HELPER);
    // As soon as the switch becomes available, the next opening can invite.
    await ensureHelperInvite(newHelper, okInvite());
    expect(newHelper.get()?.helperConsentTicket).toBe("ticket-1");

    const previous = {
      ...HELPER,
      helperConsentEmail: HELPER.email,
      helperConsentAskedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      helperConsentSwitchOn: true,
    };
    const prior = memoryStore(previous);
    await ensureHelperInvite(prior, disabled);
    expect(prior.get()).toStrictEqual({ ...previous, helperConsentSwitchOn: false });

    const stored = memoryStore({ ...HELPER, helperConsentEmail: HELPER.email, helperConsentTicket: "existing-ticket", helperConsentState: "no" });
    const checked: string[] = [];
    const off: Post = async (url) => {
      checked.push(url);
      return { status, body: { ok: false, error: "disabled" } };
    };
    await refreshHelperStatus(stored, off);
    expect(stored.get()).toMatchObject({ helperConsentSwitchOn: false, helperConsentTicket: "existing-ticket", helperConsentState: "no" });
    expect(consentStateFor(stored.get())).toBeUndefined();
    await refreshHelperStatus(stored, off);
    expect(checked).toEqual(["/api/helper-email/status"]);
  });
}

test("a failed invite is tried again at the next opening, at most once a day", async () => {
  const store = memoryStore({ ...HELPER });
  let posts = 0;
  const fail: Post = async () => ({ status: 503, body: { ok: false, error: "unknown" } });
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

test("a rejected ticket renews during the same opening", async () => {
  const store = memoryStore({
    ...HELPER,
    helperConsentEmail: HELPER.email,
    helperConsentTicket: "bad",
    helperConsentState: "waiting",
    helperConsentAskedAt: new Date().toISOString(),
  });
  await refreshHelperStatus(store, async (url) => url.endsWith("/status")
    ? { status: 401, body: { ok: false } }
    : { status: 200, body: { ok: true, id: "m1", ticket: "new" } });
  expect(store.get()?.helperConsentTicket).toBe("new");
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
  let invites = 0;
  let inviteBody: unknown = null;
  await refreshHelperStatus(store, async (url, body) => {
    if (url.endsWith("/status")) return { status: 401, body: { ok: false } };
    invites += 1;
    inviteBody = body;
    return { status: 200, body: { ok: true, answer: "yes", ticket: "fresh" } };
  });
  expect(invites).toBe(1);
  expect(store.get()?.helperConsentState).toBe("yes");
  expect(store.get()?.helperConsentTicket).toBe("fresh");
  expect(inviteBody).toBeTruthy();
  await ensureHelperInvite(store, async () => { invites++; return { status: 503, body: {} }; });
  expect(invites).toBe(1);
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

test("a conditional clear leaves a replacement's fields intact", async () => {
  const tom = { ...HELPER, name: "Tom", email: "tom@example.test", helperConsentEmail: "tom@example.test", helperConsentTicket: "tom-ticket" };
  const store = memoryStore({ ...HELPER, helperConsentEmail: "older@example.test" });
  const clear = async (email?: string) => {
    await store.save(tom);
    if (email && store.get()?.email !== email) return false;
    await store.clear();
    return true;
  };
  await ensureHelperInvite({ ...store, clear }, async () => ({ status: 503, body: {} }));
  expect(store.get()?.helperConsentTicket).toBe("tom-ticket");
});

test("two status refreshes at once recheck the new record inside the lock", async () => {
  const store = memoryStore({ ...HELPER, helperConsentEmail: HELPER.email, helperConsentState: "waiting", helperConsentTicket: "t" });
  let checks = 0;
  const post: Post = async () => {
    checks++;
    await new Promise((resolve) => setTimeout(resolve, 30));
    return { status: 200, body: { status: "yes" } };
  };
  await Promise.all([refreshHelperStatus(store, post), refreshHelperStatus(store, post)]);
  expect(checks).toBe(1);
});

test("an invitation drops its old snapshot if the last status check changed before the lock", async () => {
  const store = memoryStore({ ...HELPER, helperConsentEmail: HELPER.email });
  let loads = 0;
  let invites = 0;
  const load = async () => {
    const helper = await store.load();
    if (++loads === 1 && helper) {
      await store.save({ ...helper, helperConsentCheckedAt: new Date().toISOString(), helperConsentState: "no" });
    }
    return helper;
  };
  await ensureHelperInvite({ ...store, load }, async () => {
    invites++;
    return { status: 200, body: { ok: true, answer: "no", ticket: "new" } };
  });
  expect(invites).toBe(0);
});

for (const failure of ["network", "503", "unknown"] as const) {
  test(`a ${failure} status attempt counts for five minutes and hides the old answer`, async () => {
    const store = memoryStore({ ...HELPER, helperConsentEmail: HELPER.email, helperConsentState: "no", helperConsentTicket: "t" });
    let checks = 0;
    const post: Post = async () => {
      checks++;
      if (failure === "network") throw new Error("network");
      return failure === "503" ? { status: 503, body: {} } : { status: 200, body: { status: "unknown" } };
    };
    await refreshHelperStatus(store, post);
    expect(store.get()?.helperConsentState).toBe("no");
    expect(consentStateFor(store.get())).toBeUndefined();
    expect(store.get()?.helperConsentCheckedAt).toBeTruthy();
    await refreshHelperStatus(store, post);
    expect(checks).toBe(1);
  });
}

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

test("actual helper emails off: no invite, exact record, then normal invite when back on", async () => {
  const store = memoryStore({ ...HELPER });
  const prior = Object.getOwnPropertyDescriptor(globalThis, "window");
  const browser = { __mchHelperEmailLive: false };
  Object.defineProperty(globalThis, "window", { value: browser, configurable: true });
  try {
    const posts: string[] = [];
    const post: Post = async (url, body) => { posts.push(url); return okInvite()(url, body); };
    await ensureHelperInvite(store, post);
    expect(posts).toEqual([]);
    expect(store.get()).toStrictEqual(HELPER);
    browser.__mchHelperEmailLive = true;
    await ensureHelperInvite(store, post);
    expect(posts).toEqual(["/api/helper-email/invite"]);
    expect(store.get()?.helperConsentInviteSentAt).toBeTruthy();
  } finally {
    if (prior) Object.defineProperty(globalThis, "window", prior);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("actual helper emails off: status still reads yes/no and expired tickets do not invite until back on", async () => {
  const known = { ...HELPER, helperConsentEmail: HELPER.email, helperConsentTicket: "old-ticket", helperConsentState: "waiting" as const };
  const store = memoryStore(known);
  const prior = Object.getOwnPropertyDescriptor(globalThis, "window");
  const browser = { __mchHelperEmailLive: false };
  Object.defineProperty(globalThis, "window", { value: browser, configurable: true });
  try {
    const posts: string[] = [];
    await refreshHelperStatus(store, async url => { posts.push(url); return { status: 200, body: { status: "no" } }; });
    expect(store.get()?.helperConsentState).toBe("no");
    const stale = memoryStore(known);
    const post: Post = async (url, body) => {
      posts.push(url);
      return url.endsWith("status") ? { status: 401, body: { error: "invalid_ticket" } } : okInvite("new-ticket")(url, body);
    };
    await refreshHelperStatus(stale, post);
    expect(posts).toEqual(["/api/helper-email/status", "/api/helper-email/status"]);
    expect(stale.get()?.helperConsentInviteSentAt).toBeUndefined();
    browser.__mchHelperEmailLive = true;
    await ensureHelperInvite(stale, post);
    expect(posts.at(-1)).toBe("/api/helper-email/invite");
    expect(stale.get()?.helperConsentTicket).toBe("new-ticket");
  } finally {
    if (prior) Object.defineProperty(globalThis, "window", prior);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
