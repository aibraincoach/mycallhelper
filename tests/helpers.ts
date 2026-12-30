import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import type { Settings } from "../lib/settings";

/** The app is served at the site root. */
export const APP = "/";
/** My calls has its own route; "/" is always the front page. */
export const MY_CALLS = "/my-calls";

/** Evidence goes to PROOF_DIR when set, otherwise a gitignored folder in the repo. */
export const PROOF_DIR = process.env.PROOF_DIR
  ? path.resolve(process.env.PROOF_DIR)
  : path.resolve(__dirname, "..", "proof-artifacts");

export function proofPath(name: string): string {
  fs.mkdirSync(PROOF_DIR, { recursive: true });
  return path.join(PROOF_DIR, name);
}

export function writeProofText(name: string, text: string): void {
  fs.writeFileSync(proofPath(name), text.endsWith("\n") ? text : `${text}\n`);
}

/**
 * Local noon today. A call seeded an hour before this stays on today in the
 * first hour after midnight, when "one hour ago" would otherwise be yesterday.
 */
export function todayNoon(): Date {
  const noon = new Date();
  noon.setHours(12, 0, 0, 0);
  return noon;
}

/**
 * Pin the page clock to today's local noon. Timers stay real, so waits and
 * hydration still run. Call this before the first navigation, and seed from
 * the same noon so the page and the stored call share one clock.
 */
export async function pinPageToTodayNoon(page: Page): Promise<Date> {
  const noon = todayNoon();
  await page.clock.setFixedTime(noon);
  return noon;
}

/** Put a settings object in localStorage before the app's scripts run. */
export async function seedSettings(page: Page, settings: Settings): Promise<void> {
  await page.addInitScript((value) => {
    try {
      window.localStorage.setItem("mch.settings", JSON.stringify(value));
    } catch {
      // about:blank: storage access is denied; nothing to seed.
    }
  }, settings);
}

export type BarMetrics = {
  docScrollWidth: number;
  innerWidth: number;
  barHeight: number;
  barScrollWidth: number;
  barClientWidth: number;
  titleFontSize: number;
  bodyFontSize: number;
  background: string;
  color: string;
  controls: Array<{
    name: string;
    disabled: boolean;
    width: number;
    height: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
    inBar: boolean;
  }>;
  /** The fold button, when it is visible (under 1000px). */
  trigger: {
    name: string;
    width: number;
    height: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
    inBar: boolean;
  } | null;
};

/** Read the top bar and page layout numbers in one pass. */
export async function readBarMetrics(page: Page): Promise<BarMetrics> {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="top-bar"]') as HTMLElement;
    const barRect = bar.getBoundingClientRect();
    const title = document.querySelector('[data-testid="top-bar-brand"],[data-testid="listening-pill"],[data-testid="connecting-bar-label"],[data-testid="listening-status"]') as HTMLElement;

    const insideBar = (rect: DOMRect) =>
      rect.top >= barRect.top - 0.5 &&
      rect.bottom <= barRect.bottom + 0.5 &&
      rect.left >= barRect.left - 0.5 &&
      rect.right <= barRect.right + 0.5;

    const describe = (button: HTMLButtonElement) => {
      const rect = button.getBoundingClientRect();
      return {
        name: button.innerText.trim(),
        disabled: button.disabled,
        width: rect.width,
        height: rect.height,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        inBar: insideBar(rect),
      };
    };

    const group = document.querySelector('[data-testid="readability-controls"]') as HTMLElement;
    const controls = Array.from(group?.querySelectorAll("button") ?? [])
      .filter((button) => {
        const rect = button.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
      .map((button) => describe(button as HTMLButtonElement));

    const triggerElement = document.querySelector(
      '[data-testid="text-size-trigger"]',
    ) as HTMLButtonElement | null;
    const triggerRect = triggerElement?.getBoundingClientRect();
    const trigger =
      triggerElement && triggerRect && triggerRect.width > 0 && triggerRect.height > 0
        ? describe(triggerElement)
        : null;

    const bodyStyle = getComputedStyle(document.body);

    return {
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      barHeight: barRect.height,
      barScrollWidth: bar.scrollWidth,
      barClientWidth: bar.clientWidth,
      titleFontSize: parseFloat(getComputedStyle(title).fontSize),
      bodyFontSize: parseFloat(bodyStyle.fontSize),
      background: bodyStyle.backgroundColor,
      color: bodyStyle.color,
      controls,
      trigger,
    };
  });
}

/** Names of the buttons that are actually visible, in DOM order. */
export async function visibleButtonNames(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("button"))
      .filter((button) => {
        const rect = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          style.visibility !== "hidden" &&
          style.display !== "none"
        );
      })
      .map((button) => button.innerText.trim()),
  );
}

/** True when two rectangles overlap (1px tolerance). */
export function overlaps(
  a: { left: number; right: number; top: number; bottom: number },
  b: { left: number; right: number; top: number; bottom: number },
): boolean {
  return (
    a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
  );
}

/**
 * Words broken mid-word anywhere on the page (PM decision 8): a per-character
 * line-break scan, adapted from the reviewer's midword-scan.js. Breaks at
 * spaces and hyphens are allowed; hidden elements are skipped.
 */
export async function midWordBreaks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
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
      // Slice 32: the phone Welcome email hint's example address breaks where the board breaks
      // it (WelcomePhoneFixPageXL, "name@exampl|e.com"); an address has no break points. Only
      // that hint is exempt (slice 45, issue 140), not the same words anywhere else.
      const emailHint = !!el.closest("[data-hint]") && text.includes("name@example.com");
      let prevTop: number | null = null;
      for (let i = 0; i < text.length; i += 1) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getClientRects()[0];
        if (!rect) continue;
        if (prevTop !== null && rect.top > prevTop + 2 && /\w/.test(text[i]) && /\w/.test(text[i - 1] || "")) {
          const start = text.lastIndexOf(" ", i) + 1;
          let end = text.indexOf(" ", i);
          if (end === -1) end = text.length;
          const word = `${text.slice(start, i)}|${text.slice(i, end)}`;
          if (!(emailHint && word.replace("|", "").startsWith("name@example.co"))) found.push(word);
        }
        prevTop = rect.top;
      }
    }
    return found;
  });
}

/**
 * Wait until React has hydrated the page. The top bar's left side (the title
 * or the "My calls" button) renders only after a client effect runs, so its
 * presence means hydration is done.
 *
 * Why this matters: page.screenshot() hides the text caret by injecting
 * `caret-color: transparent` into inputs. If that happens before hydration,
 * React sees an attribute the server never rendered and logs a hydration
 * mismatch — a test artifact, not an app bug. Capture after this.
 */
export async function waitForHydration(page: Page): Promise<void> {
  await page.locator('[data-testid="top-bar"][data-hydrated="true"]').waitFor();
}

/** Wait for the warning's native-input scroll hold to finish before scripted reading. */
export async function waitForWarningScrollHold(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>('[data-testid="listening"]');
    if (!root) return;
    const owners = [root, root.querySelector<HTMLElement>("[data-listening-body]"),
      root.querySelector<HTMLElement>(".v5-status-scroll"), document.scrollingElement]
      .filter((el): el is HTMLElement => el instanceof HTMLElement);
    const read = () => JSON.stringify({
      positions: owners.map(el => el.scrollTop),
      level: root.dataset.level,
      problem: root.dataset.problem,
      card: root.querySelector(".v5-warning-space")?.textContent,
    });
    let prior = read();
    let unchangedSince = performance.now();
    const deadline = unchangedSince + 5000;
    while (performance.now() - unchangedSince < 250) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (performance.now() > deadline) throw new Error("Warning scroll state did not settle");
      const current = read();
      if (current !== prior) { prior = current; unchangedSince = performance.now(); }
    }
    const owner = owners.find(el => el.scrollHeight > el.clientHeight + 4 && getComputedStyle(el).overflowY !== "visible");
    if (!owner) return;
    const original = owner.scrollTop;
    const target = original > 4 ? original - 4 : original + 4;
    owner.scrollTop = target;
    try {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (Math.abs(owner.scrollTop - target) > 1) throw new Error("Script scroll did not stay after the warning hold");
    } finally {
      owner.scrollTop = original;
    }
  });
}
