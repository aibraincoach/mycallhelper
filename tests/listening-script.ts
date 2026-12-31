import type { Page, Route, Locator } from "@playwright/test";
import { APP, waitForHydration } from "./helpers";

// Wave C test plumbing (no paid calls): the listening screen on the
// development-only scripted source (?audioSource=script), fed line by line,
// with our own /api/check answered by a scripted function. OpenAI and
// Fireworks are blocked outright.

export type ScriptedReply = {
  level: "ok" | "careful" | "stop";
  notes: string[];
  reasons?: Array<{ quote: string; why: string }>;
  highlight?: number | null;
};

export type ReplyFor = (text: string) => ScriptedReply;

export const SAMPLE_NOTES = [
  "Says he is Kevin from the phone company.",
  "Says my account will be cut off today.",
  "Offers a $50 credit because I'm a loyal customer.",
  "Wants me to install AnyDesk so he can fix it.",
  "Asks me to read him the code he texted.",
];

/** The §9 sample call's levels as the check would give them (for offline layout tests). */
export const sampleReply: ReplyFor = (text) => {
  const t = text.toLowerCase();
  if (t.includes("read me the code") || t.includes("install anydesk"))
    return {
      level: "stop",
      notes: SAMPLE_NOTES,
      reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }],
      highlight: 4,
    };
  if (t.includes("cut off today"))
    return {
      level: "careful",
      notes: SAMPLE_NOTES.slice(0, 2),
      reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }],
      highlight: 1,
    };
  return { level: "ok", notes: SAMPLE_NOTES.slice(0, 1) };
};

export type CheckLog = Array<{ text: string; seq: number }>;

export async function routeChecks(page: Page, replyFor: ReplyFor, log: CheckLog = []): Promise<CheckLog> {
  await page.route("https://api.openai.com/**", (route) => route.abort());
  await page.route("https://api.fireworks.ai/**", (route) => route.abort());
  await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 502, body: "" }));
  // Registered before /api/check so tests can override this handler after routeChecks().
  await page.route("**/api/helper-email", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, id: "test" }),
    });
  });
  await page.route("**/api/check", async (route: Route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { text: string; seq: number };
    log.push({ text: body.text, seq: body.seq });
    const r = replyFor(body.text);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, seq: body.seq, level: r.level, notes: r.notes, reasons: r.reasons ?? [], highlight: r.highlight ?? null, provider: "test", fellBack: false }),
    });
  });
  return log;
}

/**
 * Optionally set a helper, then open the listening screen on the scripted source, a real call.
 * "I said it" is pressed, so the calm card shows (issue 466); `reminder` leaves "Say this first" up.
 */
export async function openScripted(page: Page, options: { helper?: { name: string; email: string; phone: string } | null; reminder?: boolean } = {}): Promise<void> {
  if (options.helper !== undefined) {
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async (helper) => {
      const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void>; clearHelper(): Promise<void> } }).__myCallHelperDb;
      if (helper) await db.setHelper(helper);
      else await db.clearHelper();
    }, options.helper);
  }
  await page.goto(`${APP}listening?audioSource=script`);
  await page.getByTestId("listening").waitFor();
  await page.locator('[data-testid="listening-timer"],[data-testid="listening-status"],[data-testid="listening-pill"]').first().waitFor();
  await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
  if (options.reminder) return;
  // The same call opened again remembers "I said it", or is already at a warning. A new call must
  // show the reminder, so this fails if it has neither. Pressed in the page, not with a click: focus
  // and the pointer stay where a test expects them.
  await page
    .waitForFunction(
      () => {
        const button = document.querySelector<HTMLElement>('[data-testid="said-it"]');
        button?.click();
        const call = sessionStorage.getItem("mch.activeCall");
        const said = !!call && sessionStorage.getItem(`mch.saidIt.${call}`) === "1";
        return said || !!document.querySelector('[data-testid="status-careful"], [data-testid="status-stop"]');
      },
      undefined,
      { timeout: 15_000 },
    )
    .catch(() => {
      throw new Error('openScripted: this call shows no "Say this first" card, and "I said it" was never pressed in it');
    });
  await page.locator('[data-testid="tip-card"], [data-testid="status-careful"], [data-testid="status-stop"]').first().waitFor();
}

export async function say(page: Page, line: string): Promise<void> {
  await page.evaluate((text) => (window as unknown as { __myCallHelperScript: { completed(t: string): void } }).__myCallHelperScript.completed(text), line);
}

export async function sayPartial(page: Page, line: string): Promise<void> {
  await page.evaluate((text) => (window as unknown as { __myCallHelperScript: { partial(t: string): void } }).__myCallHelperScript.partial(text), line);
}

export const SAMPLE_LINES = [
  "Hi, this is Kevin from the phone company.",
  "There is a problem with your account and it will be cut off today.",
  "As a loyal customer you get a fifty dollar credit.",
  "I need you to install AnyDesk so I can fix it.",
  "Read me the code we just texted you.",
];

export const SARAH = { name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" };

/**
 * Issue 465 (designer): where the card, the newest note and the live words don't all fit, the card shows
 * whole, "Notes below" shows, and one press brings the whole note above the words. Says what is wrong, or "".
 */
export async function notesBelowOnePress(page: Page): Promise<string> {
  const at = () =>
    page.evaluate(() => {
      const strip = [...document.querySelectorAll('[data-testid="live-strip"]')].find((e) => e.getClientRects().length);
      const floor = (strip ?? document.querySelector('[data-testid="listen-bar"]'))?.getBoundingClientRect().top ?? innerHeight;
      const top = document.querySelector("header")!.getBoundingClientRect().bottom;
      const whole = (e: Element | null | undefined) => !!e && e.getBoundingClientRect().top >= top - 1 && e.getBoundingClientRect().bottom <= floor + 1;
      return { card: whole(document.querySelector(".v4-card, [data-testid^='problem-'], [data-testid='session-stopped']")), note: whole([...document.querySelectorAll('[data-testid="note"]')].pop()) };
    });
  const pill = page.locator('[data-testid="more-below"][data-kind="notes"][data-shown="true"] button');
  if (!(await at()).card) return "the card is not whole";
  if ((await pill.count()) !== 1) return "nothing says there are notes below";
  await pill.click();
  for (let i = 0; i < 30; i++) {
    if ((await at()).note && !(await pill.count())) return "";
    await page.waitForTimeout(100);
  }
  return "one press doesn't bring the whole newest note into view";
}

/** Ordinary action after its V5 600 ms arrival/movement guard. Quick or held
 * presses deliberately use the raw gesture in the dedicated regression tests. */
export async function settledCallPress(button: Locator) {
  await button.scrollIntoViewIfNeeded();
  await button.page().waitForTimeout(650);
  await button.click();
}
