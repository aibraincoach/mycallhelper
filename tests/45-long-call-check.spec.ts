import { expect, test } from "@playwright/test";
import { createCheckClient } from "../lib/listening/check-client";
import type { LevelState } from "../lib/listening/level";

// Slice 21 (#103): the in-call check on a long call. Node-level: a fake route
// that refuses text over 20,000 characters with 413, as the real one does.
// No timers to wait on: the clock is fake and each update triggers a check.

const ROUTE_MAX = 20_000;
type Sent = { text: string; lastLevel: string; seq: number };

function words(n: number, seed = "talk"): string {
  return Array.from({ length: n }, (_, i) => `${seed}${i % 97}`).join(" ");
}

/** A fake model: notes per request, STOP when a trigger phrase is in the text it was sent. */
function fakeRoute(sent: Sent[], opts: { triggers?: Record<string, "careful" | "stop"> } = {}) {
  return async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Sent;
    sent.push(body);
    if (body.text.length > ROUTE_MAX) return new Response(JSON.stringify({ ok: false, error: "too_long" }), { status: 413 });
    let level: "ok" | "careful" | "stop" = "ok";
    const reasons: { quote: string; why: string }[] = [];
    for (const [phrase, lvl] of Object.entries(opts.triggers ?? {})) {
      if (body.text.includes(phrase)) {
        level = [level, lvl].includes("stop") ? "stop" : "careful";
        reasons.push({ quote: phrase, why: "A warning sign." });
      }
    }
    const notes = [`note for request ${body.seq}`];
    return new Response(JSON.stringify({ ok: true, seq: body.seq, level, notes, reasons, highlight: reasons.length ? 0 : null }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
}

/** Feed text in steps, waiting for each check to settle. Returns the callbacks seen. */
async function run(steps: string[], fetchImpl: typeof fetch, extra: { onBefore?: (c: ReturnType<typeof createCheckClient>) => void } = {}) {
  let clock = 0;
  let unavailable = 0;
  let last: LevelState | null = null;
  const client = createCheckClient(
    { onLevel: (s) => (last = s), onUnavailable: () => (unavailable += 1) },
    { fetchImpl, now: () => (clock += 10_000) },
  );
  extra.onBefore?.(client);
  try {
    for (const text of steps) {
      client.updateText(text, true);
      await new Promise((r) => setTimeout(r, 5));
    }
    return { unavailable, last: last as LevelState | null, client };
  } finally {
    client.stop();
  }
}

/** A growing call: `total` characters of speech in steps of about `step`, with `tail` appended at the end. */
function growing(total: number, step: number, tail = ""): string[] {
  const full = words(Math.ceil(total / 6));
  const out: string[] = [];
  for (let n = step; n < full.length; n += step) out.push(full.slice(0, full.lastIndexOf(" ", n)));
  out.push(full + tail);
  return out;
}

test("before/after: a 25,000-character call keeps being checked (never refused for size)", async () => {
  const sent: Sent[] = [];
  const { unavailable } = await run(growing(25_000, 1_000), fakeRoute(sent));
  const refused = sent.filter((s) => s.text.length > ROUTE_MAX).length;
  console.log(`requests=${sent.length} refused=${refused} unavailable=${unavailable} largest=${Math.max(...sent.map((s) => s.text.length))}`);
  expect(refused).toBe(0);
  expect(unavailable).toBe(0);
});

test("every request is at most 18,000 characters on a 60,000-character call, and a trigger at the end gives STOP", async () => {
  const sent: Sent[] = [];
  const { last, unavailable } = await run(growing(60_000, 1_500, " please install AnyDesk now"), fakeRoute(sent, { triggers: { "install AnyDesk": "stop" } }));
  expect(Math.max(...sent.map((s) => s.text.length))).toBeLessThanOrEqual(18_000);
  expect(unavailable).toBe(0);
  expect(last?.level).toBe("stop");
});

test("early notes stay: notes from before a cut are still shown after it", async () => {
  const sent: Sent[] = [];
  const { last } = await run(growing(40_000, 1_500), fakeRoute(sent));
  const notes = last?.notes ?? [];
  // The fake model returns only one note per reply, so what survives a cut is the
  // note pinned at that cut; it must still be on screen at the end.
  // At least one cut happened, so more than one reply's notes are on screen, oldest first.
  expect(notes.length).toBeGreaterThan(1);
  const seqs = notes.map((n) => Number(n.replace("note for request ", "")));
  expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
  expect(notes.at(-1)).toBe(`note for request ${sent.at(-1)!.seq}`);
});

test("a phrase spoken across the cut is still seen (it is inside the overlap)", async () => {
  // Build up to just past 12,000 characters ending with the start of a phrase,
  // let one check cut there, then finish the phrase.
  const base = words(2_100);
  const head = `${base} please install`;
  expect(head.length).toBeGreaterThan(12_000);
  const sent: Sent[] = [];
  const { last } = await run([head, `${head} AnyDesk now`], fakeRoute(sent, { triggers: { "install AnyDesk": "stop" } }));
  expect(sent.length).toBe(2);
  expect(sent[1].text.length).toBeLessThan(head.length); // the second request was cut
  expect(sent[1].text).toContain("install AnyDesk");
  expect(last?.level).toBe("stop");
});

test("a false alarm before a cut, then a fresh sign after it, still raises the level", async () => {
  const sent: Sent[] = [];
  let clock = 0;
  let last: LevelState | null = null;
  const client = createCheckClient(
    { onLevel: (s) => (last = s), onUnavailable: () => {} },
    { fetchImpl: fakeRoute(sent, { triggers: { "gift cards": "careful", "read me the code": "stop" } }), now: () => (clock += 10_000) },
  );
  const settle = () => new Promise((r) => setTimeout(r, 5));
  try {
    let text = `${words(500)} buy gift cards`;
    client.updateText(text, true);
    await settle();
    expect(last!.level).toBe("careful");
    client.falseAlarm();
    await settle();
    for (const n of [1_000, 2_000, 3_000, 4_000]) {
      text = `${text} ${words(n, "more")}`;
      client.updateText(text, true);
      await settle();
    }
    expect(last!.level).toBe("ok"); // the old sign does not count again
    text = `${text} now read me the code`;
    client.updateText(text, true);
    await settle();
    expect(Math.max(...sent.map((s) => s.text.length))).toBeLessThanOrEqual(18_000);
    expect(last!.level).toBe("stop");
  } finally {
    client.stop();
  }
});

test("a short call sends exactly the running text, as today", async () => {
  const sent: Sent[] = [];
  const steps = growing(9_000, 900);
  expect(steps.at(-1)!.length).toBeLessThan(12_000);
  await run(steps, fakeRoute(sent));
  expect(sent.map((s) => s.text)).toEqual(steps.slice(0, sent.length));
});

test("an outage past 18,000 characters recovers: the segment keeps the last 12,000", async () => {
  const sent: Sent[] = [];
  let down = true;
  const route = fakeRoute(sent);
  const flaky = (async (u: RequestInfo | URL, i?: RequestInit) => (down ? new Response("", { status: 502 }) : route(u, i))) as typeof fetch;
  let clock = 0;
  let last: LevelState | null = null;
  let recovered = 0;
  const client = createCheckClient(
    { onLevel: (s) => (last = s), onUnavailable: () => {}, onRecovered: () => (recovered += 1) },
    { fetchImpl: flaky, now: () => (clock += 10_000) },
  );
  try {
    const text = words(4_000); // about 23,000 characters, no reply yet
    client.updateText(text, true);
    await new Promise((r) => setTimeout(r, 5));
    down = false;
    client.updateText(`${text} hello`, true);
    await new Promise((r) => setTimeout(r, 5));
    expect(recovered).toBe(1);
    const lastSent = sent.at(-1)!;
    expect(lastSent.text.length).toBeLessThanOrEqual(12_000 + 10);
    expect(lastSent.text.length).toBeGreaterThan(11_000);
    expect(last!.notes).toEqual([`note for request ${lastSent.seq}`]);
  } finally {
    client.stop();
  }
});

test("PR #108 review: a Be careful raised before a cut keeps its warning sign after it; none carries once calm", async () => {
  const sent: Sent[] = [];
  // Like the server: a reason is returned only if its quote is in the text sent.
  let clock = 0;
  let last: LevelState | null = null;
  const client = createCheckClient(
    { onLevel: (s) => (last = s), onUnavailable: () => {} },
    { fetchImpl: fakeRoute(sent, { triggers: { "buy a gift card": "careful" } }), now: () => (clock += 10_000) },
  );
  const settle = () => new Promise((r) => setTimeout(r, 5));
  try {
    let text = `${words(1_000)} please buy a gift card today`;
    client.updateText(text, true);
    await settle();
    expect(last!.level).toBe("careful");
    for (const n of [600, 600, 600, 600]) {
      text = `${text} ${words(n, "more")}`;
      client.updateText(text, true);
      await settle();
    }
    // The cut has passed the quote: the model no longer sees it.
    expect(sent.at(-1)!.text).not.toContain("buy a gift card");
    expect(last!.level).toBe("careful");
    expect(last!.reasons.map((r) => r.quote)).toEqual(["buy a gift card"]);

    client.falseAlarm();
    text = `${text} ${words(200, "calm")}`;
    client.updateText(text, true);
    await settle();
    expect(last!.level).toBe("ok");
    expect(last!.reasons).toEqual([]);
  } finally {
    client.stop();
  }
});

test("PR #108 review: text with no spaces is cut at the position, never sent empty", async () => {
  const sent: Sent[] = [];
  const steps = [25_000, 26_000].map((n) => "x".repeat(n)); // a long run with no reply yet
  const { unavailable } = await run(steps, fakeRoute(sent));
  expect(unavailable).toBe(0);
  expect(sent.every((s) => s.text.length > 0)).toBe(true);
  expect(Math.max(...sent.map((s) => s.text.length))).toBeLessThanOrEqual(18_000);
});
