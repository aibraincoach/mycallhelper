import { expect, test } from "@playwright/test";
import { ensureHelperInvite, refreshHelperStatus } from "../lib/helper-email/consent-client";
import type { HelperRecord } from "../lib/db";

// Issue 328 PR (2), the person's side: invite once per address per day, status
// refresh at most every 5 minutes. The store and the POST are injected; the
// client never throws and never waits on the network.

type Post = (url: string, body: object) => Promise<{ status: number; body: unknown }>;

function memoryStore(helper: HelperRecord | undefined) {
  let current = helper;
  return {
    load: async () => current,
    save: async (next: HelperRecord) => {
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
