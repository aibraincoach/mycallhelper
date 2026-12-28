import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, say, SAMPLE_LINES } from "./listening-script";

// Issue #376: every control's edge, in both contrast settings.
// Keyless: seeded IndexedDB, stubbed /api/check, scripted listening source.
// Only what PLAN.md names is asserted.
//
// Two environment facts shape this spec (both probed, Dec 25). (1) This
// Chromium serializes a 1.5px border as "1px" in computed style and snaps it
// to 1px in layout, even at device scale 2 — so every control gets two width
// checks: each of the four computed sides is at least 1px in normal contrast
// (2px in high), and the stylesheet rule behind it names the exact token,
// whose value the token test pins (1.5px / 2px / 3px). Real browsers paint
// the 1.5px. (2) Edges fade in over ~0.09s, so every read after a state
// change polls until the colour settles instead of asserting a mid-fade mix.
test.use({ deviceScaleFactor: 2 });

const EDGE = "rgb(110, 104, 92)"; // --color-control-border, normal contrast
const BLACK = "rgb(0, 0, 0)"; // every edge in high contrast
const OLIVE = "rgb(70, 82, 26)"; // --color-brand, normal contrast
const DISABLED = "rgb(138, 133, 121)"; // --color-control-disabled
const CARD_EDGE = "rgb(230, 231, 225)"; // --color-card-border, left alone
const PEOPLE = "rgb(94, 67, 41)"; // --color-people, the person row's own edge
const WHITE = "rgb(255, 255, 255)";
const DARK_INK = "rgb(74, 75, 70)"; // --color-ink-muted: words on a disabled control

/** Stylesheet rules whose selector contains every needle and that set a border or an outline. */
async function edgeRules(page: Page, ...needles: Array<string>): Promise<string> {
  return page.evaluate((parts) => {
    const out: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList | null = null;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (
          rule instanceof CSSStyleRule &&
          parts.every((p) => rule.selectorText.includes(p)) &&
          /border|outline/.test(rule.cssText)
        ) {
          out.push(rule.cssText);
        }
      }
    }
    return out.join("\n");
  }, needles);
}

async function styleOf(page: Page, selector: string, index = 0) {
  return page.locator(selector).nth(index).evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      style: cs.borderTopStyle,
      color: cs.borderTopColor,
      sides: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(
        (w) => parseFloat(w),
      ),
      outlineStyle: cs.outlineStyle,
      outlineColor: cs.outlineColor,
    };
  });
}

/**
 * The control's own edge: solid, the colour, every computed side at least
 * minSide px, and the stylesheet rule behind it naming the width token.
 * `token` is "control" (--rule-control, 1.5px) or "saved call"
 * (--sc-control-width).
 */
async function expectEdge(
  page: Page,
  name: string,
  selector: string,
  color: string,
  token: string,
  needles: Array<string>,
  minSide: number,
  index = 0,
) {
  const found = await styleOf(page, selector, index);
  expect(found.style, `${name} edge style`).toBe("solid");
  expect(found.color, `${name} edge colour`).toBe(color);
  expect(Math.min(...found.sides), `${name} edge on all four sides`).toBeGreaterThanOrEqual(minSide);
  const rules = await edgeRules(page, ...needles);
  expect(rules, `${name} edge rule uses ${token}`).toContain(token);
}

async function seedCall(page: Page, id: string) {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate((callId) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    return db.putCall({
      id: callId,
      startTime: new Date().toISOString(),
      length: 120,
      title: "Call from 555-0123",
      about: [],
      notes: ["First note."],
      fullText: "Full call text.",
      verdict: "careful",
      reasons: [{ quote: "read me the code", why: "They want your code." }],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
  }, id);
}

test.describe("376 control edges", () => {
  test("listed controls have the new edge in both contrasts", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const CONTROL = "var(--rule-control)";
    const SAVED = "var(--sc-control-width)";
    for (const contrast of ["normal", "high"] as Array<"normal" | "high">) {
      const want = contrast === "normal" ? EDGE : BLACK;
      // Computed widths serialize down (1.5px reads as 1px): every side is at
      // least 1px in normal contrast, 2px in high.
      const minSide = contrast === "normal" ? 1 : 2;
      await seedSettings(page, { textStep: 0, contrast });
      await seedCall(page, `call-edges-${contrast}`);
      // Helper form (edit mode) and the "My calls" button beside it.
      await page.goto(`${APP}welcome?mode=edit`);
      await waitForHydration(page);
      await expectEdge(page, "welcome field", '[class*="field"] input[type="text"]', want, CONTROL, ["field", "input"], minSide);
      await expectEdge(page, "my-calls button", '[data-testid="top-bar-my-calls"]', want, CONTROL, ["opBar_back"], minSide);
      // Display sheet: trigger, close, both round buttons, language menu.
      // ?lang=fr previews French, so the Language row shows (English only hides it).
      await page.goto(`${APP}welcome?mode=edit&lang=fr`);
      await waitForHydration(page);
      await expectEdge(page, "sheet trigger", '[data-testid="text-size-trigger"]', want, CONTROL, ["trigger"], minSide);
      await page.getByTestId("text-size-trigger").click();
      await expectEdge(page, "sheet close", '[data-testid="display-close"]', want, CONTROL, ["close"], minSide);
      // "-" is already at the smallest size, so it shows the dashed disabled
      // edge; "+" shows the solid one.
      const minus = await styleOf(page, '[class*="stepButtons"] [class*="round"]', 0);
      expect(minus.style, "minus edge style at minimum").toBe("dashed");
      expect(minus.color, "minus edge colour at minimum").toBe(contrast === "normal" ? DISABLED : BLACK);
      expect(Math.min(...minus.sides), "minus edge on all four sides").toBeGreaterThanOrEqual(minSide);
      await expectEdge(page, "round button +", '[class*="stepButtons"] [class*="round"]', want, CONTROL, ["Controls_round"], minSide, 1);
      await page.getByTestId("language-row").waitFor();
      await expectEdge(page, "language menu", '[class*="languageSelect"]', want, CONTROL, ["languageSelect"], minSide);
      await page.getByTestId("display-close").click();
      // My calls: round button, person button, search field, cancel text-button.
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await expectEdge(page, "round button", '[class*="roundButton"]', want, CONTROL, ["roundButton"], minSide);
      await expectEdge(page, "person row", '[class*="personRow"]', contrast === "normal" ? PEOPLE : want, CONTROL, ["personRow"], minSide);
      // Cards are untouched: warm grey in normal contrast, black in high.
      const card = await styleOf(page, '[class*="callDayRows"]');
      expect(card.color, "card edge left alone").toBe(contrast === "normal" ? CARD_EDGE : BLACK);
      await page.getByTestId("search-button").click();
      await page.getByTestId("call-search-input").fill("sky");
      // Filling focuses the field, which swaps in the focus edge; blur first.
      await page.getByTestId("call-search-input").evaluate((el) => (el as HTMLElement).blur());
      await expectEdge(page, "search field", '[class*="callSearch"] input', want, CONTROL, ["callSearch"], minSide);
      await expectEdge(page, "search cancel", ".text-button", want, CONTROL, ["text-button"], minSide);
      // Saved call: round back, menu face, title field, Save, Cancel, delete box.
      await page.goto(`${APP}call?id=call-edges-${contrast}`);
      await waitForHydration(page);
      await expectEdge(page, "round back", '[class*="roundBackFace"]', want, CONTROL, ["roundBackFace"], minSide);
      // The saved call's bar carries no help pill; it lives on the mic step.
      await page.goto(`${APP}allow-microphone`);
      await waitForHydration(page);
      await expectEdge(page, "top-bar pill", '[class*="helpCircle"]', want, CONTROL, ["helpCircle"], minSide);
      await page.goto(`${APP}call?id=call-edges-${contrast}`);
      await waitForHydration(page);
      await expectEdge(page, "menu face", '[data-testid="call-more"] [class*="moreFace"]', want, SAVED, ["moreFace"], minSide);
      await page.getByTestId("call-more").click();
      await page.getByTestId("change-name").click();
      // The name box autofocuses, which swaps in the focus edge; blur first.
      await page.getByTestId("call-title-input").evaluate((el) => (el as HTMLElement).blur());
      await expectEdge(page, "title field", '[data-testid="call-title-input"]', want, SAVED, ["titleInput"], minSide);
      // Enabled Save is the primary button and keeps its ink edge; only the
      // disabled Save takes the new edge (checked in the minus test). Cancel
      // beside it is the secondary button with the new edge.
      const ink = contrast === "normal" ? "rgb(19, 20, 15)" : BLACK;
      await expectEdge(page, "save (primary)", '[data-testid="call-title-save"]', ink, CONTROL, ["button-primary"], minSide);
      await expectEdge(page, "cancel (secondary)", '[data-testid="call-title-cancel"]', want, SAVED, ["button-secondary"], minSide);
      await page.getByTestId("call-title-cancel").click();
      // The delete box: both buttons carry the new edge.
      await page.getByTestId("call-more").click();
      await page.getByTestId("delete-call").click();
      await page.getByTestId("delete-keep").waitFor();
      await expectEdge(page, "delete keep", '[data-testid="delete-keep"]', want, SAVED, ["text-button"], minSide);
      await expectEdge(page, "delete confirm", '[data-testid="delete-confirm"]', want, SAVED, ["text-button"], minSide);
      await page.keyboard.press("Escape");
      // Listening: the top-bar stop button (scripted source, no mic needed).
      // A short viewport keeps it in the top bar (tall screens move it down).
      await page.setViewportSize({ width: 390, height: 640 });
      await openScripted(page);
      await expectEdge(page, "stop button", '[data-testid="stop-listening"]', want, CONTROL, ["opBar_stop"], minSide);
      await page.setViewportSize({ width: 390, height: 844 });
    }
  });

  test("edge tokens hold their values in both contrasts", async ({ page }) => {
    await page.goto(APP);
    await waitForHydration(page);
    for (const contrast of ["normal", "high"] as Array<"normal" | "high">) {
      await seedSettings(page, { textStep: 0, contrast });
      await page.goto(APP);
      await waitForHydration(page);
      const tokens = await page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        return {
          rule: cs.getPropertyValue("--rule-control").trim(),
          scWidth: cs.getPropertyValue("--sc-control-width").trim(),
          border: cs.getPropertyValue("--color-control-border").trim(),
          disabled: cs.getPropertyValue("--color-control-disabled").trim(),
        };
      });
      expect(tokens.rule, `rule width (${contrast})`).toBe(contrast === "normal" ? "1.5px" : "2px");
      expect(tokens.scWidth, `saved-call width (${contrast})`).toBe(contrast === "normal" ? "1.5px" : "3px");
      expect(tokens.border, `edge colour (${contrast})`).toBe(contrast === "normal" ? "#6e685c" : "#000000");
      expect(tokens.disabled, `disabled colour (${contrast})`).toBe(contrast === "normal" ? "#8a8579" : "#000000");
    }
  });

  test("minus at the smallest size is dashed; a disabled Save matches", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page, "call-edges-minus");
    await page.goto(APP);
    await waitForHydration(page);
    await page.getByTestId("text-size-trigger").click();
    const minusSel = '[class*="stepButtons"] [class*="round"]';
    const minus = await styleOf(page, minusSel, 0);
    expect(minus.style, "minus edge style at minimum").toBe("dashed");
    expect(minus.color, "minus edge colour at minimum").toBe(DISABLED);
    expect(Math.min(...minus.sides), "minus edge on all four sides").toBeGreaterThanOrEqual(1);
    const iconColor = await page.locator(minusSel).nth(0).evaluate(
      (el) => getComputedStyle(el).color,
    );
    expect(iconColor, "minus icon matches its edge").toBe(DISABLED);
    const minusBase = await edgeRules(page, "Controls_round");
    expect(minusBase, "minus base rule uses the control token").toContain("var(--rule-control)");
    const minusRules = await edgeRules(page, "Controls_round", "disabled");
    expect(minusRules, "minus disabled rule uses the disabled token").toContain("var(--color-control-disabled)");
    await page.getByTestId("display-close").click();
    await page.goto(`${APP}call?id=call-edges-minus`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("change-name").click();
    await page.getByTestId("call-title-input").fill("");
    const save = page.getByTestId("call-title-save");
    await expect(save).toBeDisabled();
    // The edge fades to its disabled colour; wait out the transition.
    await expect.poll(async () => (await styleOf(page, '[data-testid="call-title-save"]')).color,
      { timeout: 5000 }).toBe(DISABLED);
    const saveEdge = await styleOf(page, '[data-testid="call-title-save"]');
    expect(saveEdge.style, "disabled Save edge style").toBe("dashed");
    expect(Math.min(...saveEdge.sides), "disabled Save edge on all four sides").toBeGreaterThanOrEqual(1);
    const saveRules = await edgeRules(page, "titleAction", "disabled");
    expect(saveRules, "disabled Save rule uses the disabled token").toContain("var(--color-control-disabled)");
    // A disabled text button shows the same dashed edge.
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByTestId("search-button").click();
    await page.getByTestId("call-search-input").fill("sky");
    const cancel = page.locator(".text-button").first();
    await cancel.evaluate((el) => {
      (el as HTMLButtonElement).disabled = true;
    });
    await expect.poll(async () => (await styleOf(page, ".text-button")).style,
      { timeout: 5000 }).toBe("dashed");
    await expect.poll(async () => (await styleOf(page, ".text-button")).color,
      { timeout: 5000 }).toBe(DISABLED);
    const cancelEdge = await styleOf(page, ".text-button");
    expect(cancelEdge.color, "disabled text button edge colour").toBe(DISABLED);
    // The busy "Trying again…" button: kind f needs a real cut microphone,
    // unreachable keyless, so the spec stages its panel (the element, its
    // classes and the rule are production; only the panel-kind marker, which
    // is what the rule scopes on, is borrowed from a d panel).
    await routeChecks(page, sampleReply);
    await openScripted(page);
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 10000 });
    await page.evaluate(() => {
      const script = (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript;
      script.problem("d");
    });
    const retry = page.getByTestId("listening-try-again");
    await expect(retry).toBeVisible();
    await retry.evaluate((el) => {
      const panel = el.closest('[data-testid^="problem-"]')!;
      panel.setAttribute("data-testid", "problem-f");
      (el as HTMLButtonElement).disabled = true;
    });
    await expect.poll(async () => (await styleOf(page, '[data-testid="listening-try-again"]')).style,
      { timeout: 5000 }).toBe("dashed");
    await expect.poll(async () => (await styleOf(page, '[data-testid="listening-try-again"]')).color,
      { timeout: 5000 }).toBe(DISABLED);
    const busyRules = await edgeRules(page, "problem-f", "problem-try-again", "disabled");
    expect(busyRules, "busy rule uses the disabled token").toContain("var(--color-control-disabled)");
  });

  test("disabled controls use the dashed disabled edge", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page, "call-edges-disabled");
    // The app only reaches these states transiently while saving or retrying
    // (or never, for Start), so the test puts the button in that state and
    // checks the rule the plan names.
    const cases = [
      { name: "start", goto: MY_CALLS, sel: '[class*="startButton"]', needles: ["startButton", "disabled"] },
      { name: "welcome save", goto: `${APP}welcome?mode=edit`, sel: '[class*="primaryBtn"]', needles: ["primaryBtn", "disabled"] },
      { name: "mic continue", goto: `${APP}allow-microphone`, sel: '[data-testid="allow-continue"]', needles: ["allow-microphone_continue", "disabled"] },
      { name: "problem retry", goto: `${APP}problem?kind=a`, sel: '[data-testid="problem-try-again"]', needles: ["tryAgain", "disabled"] },
    ] as const;
    for (const c of cases) {
      await page.goto(c.goto);
      await waitForHydration(page);
      await page.locator(c.sel).first().evaluate((el) => {
        (el as HTMLButtonElement).disabled = true;
      });
      await expect.poll(async () => (await styleOf(page, c.sel)).outlineStyle,
        { timeout: 5000 }).toBe("dashed");
      const o = await styleOf(page, c.sel);
      expect(o.outlineColor, `${c.name} disabled edge colour`).toBe(DISABLED);
      const rules = await edgeRules(page, ...c.needles);
      expect(rules, `${c.name} disabled edge uses the control token`).toContain("var(--rule-control)");
    }
    // Words on a disabled control keep the darker ink, so they stay readable:
    // the same button, disabled, read for its text colour.
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.locator('[class*="startButton"]').first().evaluate((el) => {
      (el as HTMLButtonElement).disabled = true;
    });
    // The words fade to the darker ink; wait out the transition.
    await expect.poll(async () => page.locator('[class*="startButton"]').first().evaluate(
      (el) => getComputedStyle(el).color,
    ), { timeout: 5000 }).toBe(DARK_INK);
  });

  test("switch off and on, in both contrasts", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const trackSel = '[data-testid="high-contrast-switch"] [class*="switchTrack"]';
    const thumbSel = '[data-testid="high-contrast-switch"] [class*="switchThumb"]';
    const thumbBg = () => page.locator(thumbSel).first().evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    const trackBg = () => page.locator(trackSel).first().evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    const gap = async () =>
      page.evaluate((sel) => {
        const boxes = {
          track: document.querySelector(sel)!.getBoundingClientRect(),
          thumb: document.querySelector(`${sel} [class*="switchThumb"]`)!.getBoundingClientRect(),
        };
        return { left: boxes.thumb.left - boxes.track.left, width: boxes.track.width };
      }, trackSel);
    // Off in normal contrast: pale edge, olive thumb, thumb 3px inside.
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(APP);
    await waitForHydration(page);
    const trackRules = await edgeRules(page, "switchTrack");
    expect(trackRules, "switch track rule uses the control token").toContain("var(--rule-control)");
    await page.getByTestId("text-size-trigger").click();
    const track = await styleOf(page, trackSel);
    expect(track.style, "switch track edge style when off").toBe("solid");
    expect(track.color, "switch track edge colour when off").toBe(EDGE);
    expect(Math.min(...track.sides), "switch track edge on all four sides").toBeGreaterThanOrEqual(1);
    expect(await thumbBg(), "thumb colour when off").toBe(EDGE);
    const before = await gap();
    expect(before.left, "thumb 3px from the track's edge").toBeGreaterThan(2);
    expect(before.left, "thumb 3px from the track's edge").toBeLessThan(4);

    // On in high contrast: the flip carries the app into high contrast.
    await page.getByTestId("high-contrast-switch").click();
    await expect.poll(trackBg, { timeout: 5000 }).toBe(BLACK);
    expect(await thumbBg(), "thumb colour when on in high contrast").toBe(WHITE);
    const mid = await gap();
    expect(mid.left, "thumb moves when turned on").toBeGreaterThan(before.left + 10);

    // On in high contrast from a fresh seed, then off again in normal contrast.
    await seedSettings(page, { textStep: 0, contrast: "high" });
    await page.goto(APP);
    await waitForHydration(page);
    await page.getByTestId("text-size-trigger").click();
    await expect(page.getByTestId("high-contrast-switch")).toHaveAttribute("aria-checked", "true");
    await expect.poll(trackBg, { timeout: 5000 }).toBe(BLACK);
    expect(await thumbBg(), "thumb colour when on in high contrast").toBe(WHITE);
    const highGap = await gap();
    // Flipping back turns it off: white track, pale edge, olive thumb.
    await page.getByTestId("high-contrast-switch").click();
    await expect(page.getByTestId("high-contrast-switch")).toHaveAttribute("aria-checked", "false");
    await expect.poll(trackBg, { timeout: 5000 }).toBe(WHITE);
    expect(await thumbBg(), "thumb colour when off in normal contrast").toBe(EDGE);
    const offTrack = await styleOf(page, trackSel);
    expect(offTrack.color, "track edge colour when off in normal contrast").toBe(EDGE);
    const after = await gap();
    expect(after.left, "thumb moves back when turned off").toBeLessThan(highGap.left - 10);
    expect(after.width, "track keeps its width").toBe(highGap.width);
  });

  test("a focused field, and one with an error", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page, "call-edges-focus");
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    // Tab to the name field so :focus-visible applies, as it does for keyboard users.
    const field = page.locator('[class*="field"] input[type="text"]').first();
    for (let i = 0; i < 20 && (await page.evaluate(() => document.activeElement?.tagName)) !== "INPUT"; i++) {
      await page.keyboard.press("Tab");
    }
    await expect(field).toBeFocused();
    await expect.poll(async () => (await styleOf(page, '[class*="field"] input[type="text"]')).color,
      { timeout: 5000 }).toBe(OLIVE);
    const focused = await styleOf(page, '[class*="field"] input[type="text"]');
    expect(Math.min(...focused.sides), "focused field edge on all four sides").toBeGreaterThanOrEqual(1);
    const focusRules = await edgeRules(page, "welcome_field", "focus-visible");
    expect(focusRules, "focus rule uses the 2px brand edge").toContain("2px solid var(--color-brand)");
    // A field with an error keeps its 3px red edge, also when focused: the
    // error rule comes after the focus rule. The failed save focuses the box.
    await page.goto(`${APP}call?id=call-edges-focus`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("change-name").click();
    await page.getByTestId("call-title-input").fill("Will not save");
    await page.evaluate(() => {
      const original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<IDBDatabase["transaction"]>) {
        if (args[1] === "readwrite") throw new DOMException("Injected write failure", "QuotaExceededError");
        return original.apply(this, args);
      } as IDBDatabase["transaction"];
    });
    await page.getByTestId("call-title-save").click();
    await expect(page.getByTestId("call-title-error")).toBeVisible();
    await expect(page.getByTestId("call-title-input")).toBeFocused();
    await expect.poll(async () => (await styleOf(page, '[data-testid="call-title-input"]')).color,
      { timeout: 5000 }).toBe("rgb(158, 27, 20)");
    const erred = await styleOf(page, '[data-testid="call-title-input"]');
    expect(Math.min(...erred.sides), "error edge on all four sides").toBeGreaterThanOrEqual(1);
    const errorRules = await edgeRules(page, "titleInput", "aria-invalid");
    expect(errorRules, "error keeps its 3px red edge").toContain("3px");
  });
});
