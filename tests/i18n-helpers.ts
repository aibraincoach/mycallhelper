import type { Page } from "@playwright/test";
import { APP, waitForHydration } from "./helpers";

// Slice 49 (issue 14), phase (b): shared plumbing for the French and Spanish specs.

/** Show the app in `lang` for this page, the way a reviewer does with ?lang= (kept for the tab). */
export async function previewLang(page: Page, lang: "en" | "fr" | "es"): Promise<void> {
  await page.addInitScript((value) => {
    try {
      window.sessionStorage.setItem("mch.langPreview", value);
    } catch {
      // about:blank: storage access is denied.
    }
  }, lang);
}

export const SARAH_PHONE = { name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" };

const base = { notes: [] as string[], falseAlarm: false, hungUp: false };

function localAt(daysAgo: number, hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

/** Saved calls in the call's language (the model-written parts stay English until phase c, Q3). */
export function seededCalls(lang: "en" | "fr" | "es") {
  return {
    stop: {
      ...base,
      lang,
      id: `call-1765900000000-${lang}stop`,
      startTime: localAt(0, 10, 30),
      length: 360,
      title: 'Call from "the phone company"',
      about: ['A man called "Kevin" said he was from the phone company'],
      fullText: "Install AnyDesk and read the code we texted.",
      verdict: "stop" as const,
      reasons: [{ quote: "Install AnyDesk so I can fix it", why: "A stranger wanted to control my screen" }],
      todoStates: {},
      hungUp: true,
      helperEmailedAt: localAt(0, 10, 36),
    },
    careful: {
      ...base,
      lang,
      id: `call-1765800000000-${lang}care`,
      startTime: localAt(1, 13, 5),
      length: 60,
      title: 'Call from "Bank security"',
      about: ["Caller asked for online banking codes."],
      fullText: "We need the code we texted you.",
      verdict: "careful" as const,
      reasons: [{ quote: "read me the code", why: "Banks do not ask for one-time codes on a cold call." }],
      todoStates: {},
    },
    ok: {
      ...base,
      lang,
      id: `call-1765700000000-${lang}ok`,
      startTime: localAt(5, 9, 0),
      length: 420,
      title: "Dr. Patel's office",
      about: ["Appointment moved to Thursday at 2 pm."],
      fullText: "Your visit is Thursday at two.",
      verdict: "ok" as const,
      reasons: [],
      todoStates: {},
      summaryFailed: false,
    },
    falseAlarm: {
      ...base,
      lang,
      id: `call-1765600000000-${lang}fa`,
      startTime: localAt(6, 9, 0),
      length: 200,
      title: "Call from the pharmacy",
      about: ["The pharmacy said a prescription is ready."],
      fullText: "can you confirm your birth date.",
      verdict: "stop" as const,
      falseAlarm: true,
      reasons: [{ quote: "confirm your birth date", why: "Asked for personal details." }],
      todoStates: {},
    },
    failed: {
      ...base,
      lang,
      id: `call-1765500000000-${lang}fail`,
      startTime: localAt(7, 9, 0),
      length: 30,
      title: "",
      about: [],
      fullText: "Hello, is this the right number for the dentist?",
      checked: true,
      checkedUpTo: "Hello, is this the right number for the dentist?".length,
      verdict: "ok" as const,
      reasons: [],
      todoStates: {},
      summaryFailed: true,
    },
  };
}

export async function seed(page: Page, options: { helper?: typeof SARAH_PHONE | null; calls?: unknown[] }): Promise<void> {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async ({ helper, calls }) => {
    const db = (window as unknown as { __myCallHelperDb: Record<string, (v?: unknown) => Promise<unknown>> }).__myCallHelperDb;
    if (helper) await db.setHelper(helper);
    for (const call of calls ?? []) await db.putCall(call);
  }, options);
}

/**
 * Words broken mid-word (slice 45's scan, with letters in any script: é, ñ and ç
 * count as letters, which the original's \w does not). The example addresses in the
 * Welcome email hint are exempt, as in the original.
 */
export async function midWordBreaksIntl(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const letter = /[\p{L}\p{N}]/u;
    const root = document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const el = node.parentElement;
      if (!el || !el.getClientRects().length) continue;
      let hidden = false;
      for (let e: Element | null = el; e && e !== root.parentElement; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.display === "none" || cs.visibility === "hidden") {
          hidden = true;
          break;
        }
      }
      if (hidden) continue;
      const text = node.textContent ?? "";
      const emailHint = !!el.closest("[data-hint]") && /@(example|exemple|ejemplo)\./.test(text);
      let prevTop: number | null = null;
      for (let i = 0; i < text.length; i += 1) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getClientRects()[0];
        if (!rect) continue;
        if (prevTop !== null && rect.top > prevTop + 2 && letter.test(text[i]) && letter.test(text[i - 1] || "")) {
          const start = text.lastIndexOf(" ", i) + 1;
          let end = text.indexOf(" ", i);
          if (end === -1) end = text.length;
          if (!emailHint) found.push(`${text.slice(start, i)}|${text.slice(i, end)}`);
        }
        prevTop = rect.top;
      }
    }
    return found;
  });
}

/** Words cut off sideways: each word's own box against the visible edge of a clipping box. */
export async function clippedText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const box = el.getBoundingClientRect();
      if (box.width <= 2 || box.height <= 2) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (!/hidden|clip/.test(cs.overflowX)) continue;
      const left = box.left + el.clientLeft;
      const right = left + el.clientWidth;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? "";
        if (!text.trim()) continue;
        // Screen-reader text sits in a 1px clipped box. Its layout rect is still
        // the full word, and an outer overflow:hidden ancestor would call that a cut.
        let hidden = false;
        for (let parent = node.parentElement; parent && parent !== el; parent = parent.parentElement) {
          const parentBox = parent.getBoundingClientRect();
          if (parentBox.width <= 2 || parentBox.height <= 2) {
            hidden = true;
            break;
          }
          const parentStyle = getComputedStyle(parent);
          if (parentStyle.display === "none" || parentStyle.visibility === "hidden") {
            hidden = true;
            break;
          }
        }
        if (hidden) continue;
        const range = document.createRange();
        const word = /\S+/g;
        for (let match = word.exec(text); match; match = word.exec(text)) {
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          for (const rect of range.getClientRects()) {
            if (rect.width < 1 || rect.height < 1) continue;
            const over = Math.max(rect.right - right, left - rect.left);
            if (over > 1) found.push(`"${match[0]}" by ${Math.ceil(over)}px`);
          }
        }
      }
    }
    return found;
  });
}
