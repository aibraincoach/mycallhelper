import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";

// Issue 263 token sweep: no route shows the old warm-paper palette (cream surfaces, olive
// fills, brown/honey washes, old ink/muted) — Granola tokens everywhere. Checks computed
// colours of every visible element on each remaining route, including dialogs and sheets.

const OLD: Record<string, string> = {
  "247, 244, 236": "old paper #f7f4ec",
  "255, 253, 248": "old surface #fffdf8",
  "70, 82, 26": "old olive #46521a",
  "56, 66, 26": "old olive-strong #38421a",
  "238, 240, 223": "old olive wash #eef0df",
  "94, 67, 41": "old brown #5e4329",
  "241, 232, 220": "old brown wash #f1e8dc",
  "246, 230, 200": "old honey #f6e6c8",
  "216, 210, 196": "old rule #d8d2c4",
  "26, 26, 23": "old ink #1a1a17",
  "74, 70, 61": "old muted #4a463d",
  "110, 104, 92": "old control border #6e685c",
};

async function oldColours(page: Page): Promise<string[]> {
  return page.evaluate((old) => {
    const out = new Set<string>();
    const props = ["color", "backgroundColor", "borderTopColor", "borderLeftColor", "borderBottomColor", "outlineColor"];
    for (const el of Array.from(document.querySelectorAll("*"))) {
      // Issue 282: the 404 band's "Try a sample call" pill is intentionally olive (#46521A).
      if (el.closest('[data-testid="not-found-sample"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // PR #298 (V3): olive #46521A is the primary action fill across the app.
      // Match the actual primary controls; other uses of the old palette still fail.
      const isPrimaryPill = el.matches(
        '[data-testid="welcome-try-sample"], [data-testid="welcome-save"], [data-testid="start-card"] button, ' +
        '[data-testid="allow-continue"], [data-testid="problem-try-again"], ' +
        '[data-testid="call-not-found-go"], [data-testid="not-found-go"], ' +
        '[data-testid="practice-bar"] button, [data-testid="demo-start-button"]'
      );
      const cs = getComputedStyle(el);
      for (const p of props) {
        const v = (cs as unknown as Record<string, string>)[p] ?? "";
        for (const k of Object.keys(old)) {
          if (isPrimaryPill && k === "70, 82, 26" && p === "backgroundColor") continue;
          // #345, PR #412: the practice notice on the saved sample uses the olive wash.
          if (el.matches('[data-testid="practice-bar"]') && k === "238, 240, 223" && p === "backgroundColor") continue;
          // Issue 311 and the designer's answer: olive #46521A on the add-person
          // link (color, borders with no width, outline). Background stays forbidden.
          if (el.matches('[data-testid="sample-add-person"]') && k === "70, 82, 26" && p !== "backgroundColor" && (p === "color" || p === "borderTopColor" || p === "borderLeftColor" || p === "borderBottomColor" || p === "outlineColor")) continue;
          // Issue 376: #6e685c is the approved control edge now (see
          // tests/376-control-edges.spec.ts). It stays an old colour
          // everywhere except on the border of a control (button, a,
          // input, select, or a face drawn inside one) and as the fill
          // of the switch thumb. Never on an outline, a card, or text.
          if (k === "110, 104, 92") {
            const tag = el.tagName;
            const cls = typeof el.className === "string" ? el.className : "";
            const isControl = tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "SELECT" || tag === "SPAN";
            const isThumbFill = p === "backgroundColor" && cls.includes("switchThumb");
            if ((p.startsWith("border") && isControl) || isThumbFill) continue;
          }
          if (v.includes(k)) {
            const cls = typeof el.className === "string" ? el.className.split(" ")[0] : "";
            out.add(`${old[k]} on ${el.tagName.toLowerCase()}${cls ? `.${cls}` : ""} (${p})`);
          }
        }
      }
    }
    return [...out];
  }, OLD);
}

test.describe("Granola token sweep", () => {
  test.use({ returningVisitor: true, allowedConsoleErrors: [/404/] });

  test("no old cream/olive/ink colours on the remaining routes", async ({ page }) => {
    const hits: string[] = [];
    const scan = async (label: string) => {
      for (const h of await oldColours(page)) hits.push(`${label}: ${h}`);
    };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP}welcome`);
    await waitForHydration(page);
    await scan("welcome first");
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    await scan("welcome edit");
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await scan("my calls");
    await page.getByTestId("text-size-trigger").click();
    await scan("Aa sheet");
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await scan("allow microphone");
    for (const kind of ["a", "b", "c", "d", "e"] as const) {
      await page.goto(`${APP}problem?kind=${kind}`);
      await waitForHydration(page);
      await scan(`problem ${kind}`);
    }
    await page.goto(`${APP}call?id=nope`);
    await waitForHydration(page);
    await scan("call not found");
    await page.goto(`${APP}no-such-page`);
    await waitForHydration(page);
    await scan("404");
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
      const base = { startTime: new Date().toISOString(), length: 120, about: ["About"], notes: ["Note"], fullText: "Words", verdict: "stop", reasons: [{ quote: "code", why: "why" }], todoStates: {}, falseAlarm: false, hungUp: true };
      await db.putCall({ ...base, id: "sweep-saved", title: "Saved call" });
      await db.putCall({ ...base, id: "sweep-demo", demo: true, title: "Sample call" });
    });
    await page.goto(`${APP}call?id=sweep-saved`);
    await waitForHydration(page);
    await scan("saved call");
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    await page.getByTestId("delete-dialog").waitFor();
    await scan("delete dialog");
    await page.keyboard.press("Escape");
    await page.goto(`${APP}call?id=sweep-demo`);
    await waitForHydration(page);
    await scan("sample end");
    await page.addInitScript(() => {
      const Orig = window.AudioContext;
      window.AudioContext = class extends Orig {
        get state(): AudioContextState {
          return "suspended";
        }
        resume(): Promise<void> {
          return new Promise(() => {});
        }
      } as typeof AudioContext;
    });
    await page.goto(`${APP}demo`);
    await page.getByTestId("demo-start-button").waitFor({ timeout: 10_000 });
    await scan("demo start");
    expect(hits).toEqual([]);
  });
});
