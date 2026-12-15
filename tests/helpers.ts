import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import type { Settings } from "../lib/settings";

/** The app is served under basePath /mycallhelper. */
export const APP = "/mycallhelper/";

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

/** Put a settings object in localStorage before the app's scripts run. */
export async function seedSettings(page: Page, settings: Settings): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem("mch.settings", JSON.stringify(value));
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
    const title = document.querySelector('[data-testid="top-bar-title"]') as HTMLElement;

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
    const controls = Array.from(group.querySelectorAll("button"))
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
