import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Slice 25 (issue 104): keyboard use and screen-reader names, as tests.
// K1 every control is reached with Tab, in screen order, no trap; K2 each shows a focus ring
// (normal and high contrast); K3 Escape closes the Aa sheet and the delete confirm, and focus
// returns to the control that opened it; L1 every control has a name, no two different
// controls share one; L2 one h1, headings in order, lang, a page title; L3 the level is in text.
// Findings that need a visible change go to the designer: they are listed (LISTED) with their
// issue and asserted to still be there, so the suite stays green and nothing is hidden.

const OUT = path.join(process.cwd(), "proof", "keyboard-names");
const W = 390;
const H = 844;

type Stop = { i: number; role: string; name: string; tag: string; testid: string | null; top: number; left: number; ring: string; dock: boolean };
type Audit = { screen: string; contrast: string; title: string; lang: string; headings: string[]; stops: Stop[]; unreached: string[]; findings: string[] };

/** Visible interactive elements, numbered in DOM order (data-audit). */
async function markControls(page: Page): Promise<number> {
  return page.evaluate(() => {
    const sel = 'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [role="button"], [role="switch"], [role="tab"], summary';
    let n = 0;
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || el.closest("[inert], [aria-hidden='true']")) continue;
      if ((el as HTMLButtonElement).disabled) continue;
      el.dataset.audit = String(n++);
    }
    return n;
  });
}

async function focusedStop(page: Page, i: number): Promise<Stop | null> {
  const info = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 ? `outline ${cs.outlineWidth} ${cs.outlineStyle}` : "";
    const shadow = cs.boxShadow !== "none" ? "box-shadow" : "";
    const dock = el.closest("[data-v5-page-dock], .v5-listening > .v5-call-actions");
    return { dock: !!dock && (getComputedStyle(dock).position === "fixed" || !!dock.closest(".v5-listening")), audit: el.dataset.audit ?? null, tag: el.tagName.toLowerCase(), testid: el.getAttribute("data-testid"), top: r.top + window.scrollY, left: r.left, ring: outline || shadow || "none" };
  });
  if (!info) return null;
  const snap = (await page.locator(":focus").ariaSnapshot().catch(() => "")).split("\n")[0] ?? "";
  const m = snap.match(/^- (\w+)(?: "(.*?)")?/);
  return { i, role: m?.[1] ?? "?", name: m?.[2] ?? "", tag: info.tag, testid: info.testid ?? info.audit, top: Math.round(info.top), left: Math.round(info.left), ring: info.ring, dock:info.dock };
}

/** Tab from the top of the page until focus comes back round (or leaves the page). */
async function audit(page: Page, screen: string, contrast: string): Promise<Audit> {
  // PR 162 review: data-audit is an attribute the server never rendered, so marking a control
  // React has not hydrated yet logs a hydration mismatch. The top bar can hydrate before the
  // rest of the page (my-calls in high contrast was flaky), so wait until React owns every
  // control we are about to mark. (Not waitForHydration: the Listening screen has no top bar.)
  await page.waitForFunction(() => {
    const sel = 'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [role="button"], [role="switch"], [role="tab"], summary';
    return Array.from(document.querySelectorAll(sel)).every((el) => Object.keys(el).some((k) => k.startsWith("__reactFiber$")));
  });
  const total = await markControls(page);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  const stops: Stop[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < total + 6; i += 1) {
    await page.keyboard.press("Tab");
    const s = await focusedStop(page, i);
    if (!s) break;
    const key = `${s.testid}|${s.name}|${s.top}|${s.left}`;
    if (seen.has(key)) break;
    seen.add(key);
    stops.push(s);
  }
  const reachedAudit = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("[data-audit]")).map((e) => e.dataset.audit!));
  const reachedIds = new Set<string>();
  // Re-walk to collect which numbered controls were reached.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < stops.length; i += 1) {
    await page.keyboard.press("Tab");
    const id = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.audit ?? null);
    if (id) reachedIds.add(id);
  }
  const unreached: string[] = [];
  for (const id of reachedAudit) {
    if (reachedIds.has(id)) continue;
    const loc = page.locator(`[data-audit="${id}"]`);
    const snap = ((await loc.ariaSnapshot().catch(() => "")).split("\n")[0] ?? "").replace(/^- /, "");
    unreached.push(`${(await loc.getAttribute("data-testid")) ?? (await loc.evaluate((e) => e.tagName.toLowerCase()))}: ${snap}`);
  }
  const doc = await page.evaluate(() => ({
    title: document.title,
    lang: document.documentElement.lang,
    headings: Array.from(document.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6"))
      .filter((h) => h.getBoundingClientRect().height > 0 || h.classList.contains("visually-hidden"))
      .map((h) => `${h.tagName.toLowerCase()} ${(h.innerText || h.textContent || "").replace(/\s+/g, " ").trim()}`),
  }));
  const findings: string[] = [];
  // K1: reachable, in screen order (a stop more than 8px above the one before it, in one column).
  for (const u of unreached) findings.push(`K1 not reached by Tab: ${u}`);
  // Planner ruling 16:12Z: on phones My calls pins Start listening at the bottom while it is
  // first in the DOM; that is accepted (main action, reaching it first is meaningful order).
  // Exempt ONLY the pinned Start listening from the screen-order check.
  const pinnedStart = (s: Stop) => s.name === "Start listening";
  for (let k = 1; k < stops.length; k += 1) {
    if (stops[k].dock !== stops[k-1].dock) continue;
    if (pinnedStart(stops[k]) || pinnedStart(stops[k - 1])) continue;
    if (stops[k].top < stops[k - 1].top - 8) findings.push(`K1 order: "${stops[k].name}" (y ${stops[k].top}) comes after "${stops[k - 1].name}" (y ${stops[k - 1].top})`);
  }
  // K2: the app's focus ring (designer on issue 118: a solid ring, --focus-ring-width), not
  // the browser's thin default ("1px auto") and not none.
  for (const s of stops)
    if (s.ring === "none") findings.push(`K2 no focus ring: ${s.role} "${s.name}"`);
    else if (!/solid/.test(s.ring) && s.ring !== "box-shadow") findings.push(`K2 browser default ring (${s.ring}): ${s.role} "${s.name}"`);
  // L1: named; no two different controls share a name.
  for (const s of stops) if (!s.name.trim()) findings.push(`L1 no name: ${s.role} ${s.testid ?? s.tag}`);
  const byName = new Map<string, Set<string>>();
  for (const s of stops) byName.set(s.name, (byName.get(s.name) ?? new Set()).add(`${s.role}:${s.testid ?? ""}`));
  // A tab panel is named by its tab by design; that pair is not two controls sharing a name.
  for (const set of byName.values()) for (const v of [...set]) if (v.startsWith("tabpanel:")) set.delete(v);
  for (const [name, set] of byName) if (name && set.size > 1) findings.push(`L1 shared name "${name}": ${[...set].join(", ")}`);
  // L2: one h1, headings in order, lang, a title.
  const levels = doc.headings.map((h) => Number(h[1]));
  if (levels.filter((l) => l === 1).length !== 1) findings.push(`L2 h1 count ${levels.filter((l) => l === 1).length}`);
  for (let k = 1; k < levels.length; k += 1) if (levels[k] > levels[k - 1] + 1) findings.push(`L2 heading skips a level: ${doc.headings[k - 1]} -> ${doc.headings[k]}`);
  if (!doc.lang) findings.push("L2 no lang");
  // The title names the screen: more than the app's name alone.
  if (!/^\S.* · My Call Helper$/.test(doc.title.trim())) findings.push(`L2 page title does not name the screen as "<screen> · My Call Helper": "${doc.title}"`);
  // A call row's name carries its day and time ("Today 8:05 AM"), which depend on the clock.
  for (let k = 0; k < findings.length; k += 1) findings[k] = findings[k].replace(/ (Today|Yesterday|[A-Z][a-z]+,? [A-Z]?[a-z]* ?\d+) \d{1,2}:\d{2}\s?[AP]M/, " <when>");
  const result: Audit = { screen, contrast, title: doc.title, lang: doc.lang, headings: doc.headings, stops, unreached, findings };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `${screen}-${contrast}.json`), JSON.stringify(result, null, 1) + "\n");
  return result;
}

const CALL = {
  id: "kbd-1",
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 312,
  title: "Call from the bank",
  about: ["Account check"],
  notes: ["Hi, this is the bank."],
  fullText: "Hi, this is the bank.",
  verdict: "careful",
  reasons: [{ quote: "read me the code", why: "That code unlocks your account." }],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

async function seedHelperAndCall(page: Page, withCall: boolean) {
  await page.goto(MY_CALLS);
  await page.evaluate(
    async ({ helper, call, withCall }) => {
      const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void>; putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      await db.setHelper(helper);
      if (withCall) await db.putCall(call);
    },
    { helper: SARAH, call: CALL, withCall },
  );
}

/** The demo page waits for a press before it plays (as tests/31): it then shows its start screen. */
async function holdAudioUntilPress(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    let pressed = false;
    window.addEventListener("click", (e) => {
      if (e.isTrusted) pressed = true;
    }, true);
    window.AudioContext = class extends Orig {
      constructor(options?: AudioContextOptions) {
        super(options);
        if (!pressed) void super.suspend();
      }
      get state(): AudioContextState {
        return pressed ? super.state : "suspended";
      }
      resume(): Promise<void> {
        return pressed ? super.resume() : new Promise(() => {});
      }
    } as typeof AudioContext;
  });
}

type Screen = { key: string; open: (page: Page) => Promise<void> };

const SCREENS: Screen[] = [
  { key: "welcome-first", open: async (page) => { await page.goto(`${APP}welcome`); await waitForHydration(page); } },
  { key: "welcome-edit", open: async (page) => { await seedHelperAndCall(page, false); await page.goto(`${APP}welcome?mode=edit`); await waitForHydration(page); } },
  { key: "my-calls-empty", open: async (page) => { await seedHelperAndCall(page, false); await page.goto(MY_CALLS); await waitForHydration(page); } },
  { key: "my-calls", open: async (page) => { await seedHelperAndCall(page, true); await page.goto(MY_CALLS); await waitForHydration(page); } },
  { key: "allow-microphone", open: async (page) => { await seedHelperAndCall(page, false); await page.goto(`${APP}allow-microphone`); await waitForHydration(page); } },
  { key: "summary", open: async (page) => { await seedHelperAndCall(page, true); await page.goto(`${APP}call?id=${CALL.id}`); await waitForHydration(page); await expect(page.getByTestId("verdict-card")).toBeVisible({ timeout: 15_000 }); } },
  // The demo page shows nothing while it tries to start the sample; the start screen follows.
  { key: "demo", open: async (page) => { await holdAudioUntilPress(page); await page.goto(`${APP}demo`); await expect(page.getByTestId("demo-start-screen")).toBeVisible({ timeout: 10_000 }); } },
  ...(["a", "b", "c", "d", "e"] as const).map((kind) => ({
    key: `problem-${kind}`,
    open: async (page: Page) => { await seedHelperAndCall(page, false); await page.goto(`${APP}problem?kind=${kind}`); await waitForHydration(page); },
  })),
  ...([
    // V4: calm is the grey tip card in the fixed warning space.
    { key: "listening-calm", lines: 1, testId: "tip-card" },
    { key: "listening-careful", lines: 2, testId: "status-careful" },
    { key: "listening-stop", lines: 5, testId: "status-stop" },
  ] as const).map((s) => ({
    key: s.key,
    open: async (page: Page) => {
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      for (const line of SAMPLE_LINES.slice(0, s.lines)) await say(page, line);
      await expect(page.getByTestId(s.testId)).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(300);
    },
  })),
];

/**
 * LISTED: findings that need a visible change (the designer's call), each with its issue.
 * Key: screen; value: the exact finding text. Empty on the large-print look (PR 176): slice 29
 * (PR 136) gave My calls and the summary the app's focus ring, so nothing is listed now.
 */
const LISTED: Record<string, string[]> = {};

for (const contrast of ["normal", "high"] as const)
  for (const screen of SCREENS)
    test(`audit ${screen.key} (${contrast})`, async ({ page }) => {
      await page.setViewportSize({ width: W, height: H });
      await seedSettings(page, { textStep: 0, contrast });
      await screen.open(page);
      const a = await audit(page, screen.key, contrast);
      expect(a.stops.length, "at least one control is reached").toBeGreaterThan(0);
      expect(a.findings).toEqual(LISTED[`${screen.key}-${contrast}`] ?? LISTED[screen.key] ?? []);
    });

// K3: the Aa sheet. Enter opens it, its controls are named (High contrast is a switch),
// Escape closes it and focus returns to "Aa".
test("K3 the Aa sheet: Enter opens, named controls, Escape returns focus to Aa", async ({ page }) => {
  await page.setViewportSize({ width: W, height: H });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  const aa = page.getByRole("button", { name: "Text size" });
  await aa.focus();
  await page.keyboard.press("Enter");
  await expect(aa).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Smaller" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bigger" })).toBeVisible();
  const sw = page.getByRole("switch", { name: "High contrast" });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.focus();
  await page.keyboard.press("Space");
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await page.keyboard.press("Escape");
  await expect(aa).toHaveAttribute("aria-expanded", "false");
  await expect(aa).toBeFocused();
});

// K3: the delete confirm. Enter opens it with focus on "Keep it"; Escape closes it and
// focus returns to "Delete this call"; Enter on "Keep it" does the same.
test("K3 the delete confirm: focus moves in, Escape and Keep it return focus", async ({ page }) => {
  await page.setViewportSize({ width: W, height: H });
  await seedHelperAndCall(page, true);
  await page.goto(`${APP}call?id=${CALL.id}`);
  await expect(page.getByTestId("verdict-card")).toBeVisible({ timeout: 15_000 });
  // Issue 282: Delete this call lives in the More menu; focus returns to the More button.
  const more = page.getByRole("button", { name: "More" });
  await more.click();
  const del = page.getByRole("menuitem", { name: "Delete this call" });
  await del.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Delete this call?" });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  await del.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(more).toBeFocused();
});

// K1 on STOP (V4 order): the false-alarm link is in the red card, then the bottom bar's
// I hung up and Call Sarah follow top to bottom.
test("K1 STOP: This is a false alarm, then Call Sarah, then I hung up", async ({ page }) => {
  await page.setViewportSize({ width: W, height: H });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("false-alarm")).toHaveAccessibleName("This is a false alarm");
  const names: string[] = [];
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press("Tab");
    names.push(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("data-testid") ?? ""));
  }
  const fa = names.indexOf("false-alarm");
  const hung = names.indexOf("i-hung-up");
  const call = names.indexOf("stop-call");
  expect(fa, names.join(" | ")).toBeGreaterThanOrEqual(0);
  expect(call, names.join(" | ")).toBeGreaterThan(fa);
  expect(hung, names.join(" | ")).toBeGreaterThan(call);
});

// Heading order on Listening (issue 104 comment, PR 158 review), on the large-print look
// (PR 176): h1, the warning's h2, then "Notes" (an h2 that is visually hidden). The problem
// strip is gone (PR 177's pill replaced it), so a session problem adds no heading.
test("L2 Listening headings: h1, the warning, Notes", async ({ page }) => {
  await page.setViewportSize({ width: W, height: H });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES.slice(0, 2)) await say(page, line);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  const headings = () => page.evaluate(() => Array.from(document.querySelectorAll("h1, h2, h3")).filter((h) => (h as HTMLElement).offsetParent !== null || h.classList.contains("visually-hidden")).map((h) => `${h.tagName.toLowerCase()} ${(h.textContent ?? "").replace(/\s+/g, " ").trim()}`));
  expect(await headings()).toEqual(["h1 Listening", "h2 Be careful", "h2 What they said", "h2 Notes"]);
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
  await expect(page.getByTestId("listening-problem-status")).not.toBeEmpty();
  // Since #435 a dropped session reads "Not listening", not "Listening".
  expect(await headings()).toEqual(["h1 Not listening", "h2 Be careful", "h2 What they said", "h2 Notes"]);
});

// Retired: the V3 "warning titles as h2" before/after snapshot (its selectors .careful-title,
// .stop-head and .status-card-ok no longer exist in V4). V4 heading boxes and fonts are pinned
// by tests/318-v4-layout.spec.ts (title and warning-space positions) and tests/56 (card titles).

// Step 1 (PM 22:28Z and 00:26Z): record what enters the live regions on Listening; change
// nothing. Text, not what a device speaks (the VoiceOver check settles that).
test("record: what the live regions say on Listening", async ({ browser }) => {
  const lines: string[] = ["# What enters the live regions on Listening (slice 25 step 1)", "", "Recorded by tests/68; text, not speech. Change nothing.", ""];
  const regions = (page: Page) =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("[aria-live], [role=status], [role=alert], [role=log], [role=timer]")).map(
        (el) => `${el.tagName.toLowerCase()}${el.getAttribute("role") ? ` role=${el.getAttribute("role")}` : ""}${el.getAttribute("aria-live") ? ` aria-live=${el.getAttribute("aria-live")}` : ""}${el.getAttribute("aria-atomic") ? ` aria-atomic=${el.getAttribute("aria-atomic")}` : ""} [${el.getAttribute("data-testid") ?? el.className.toString().split(" ")[0]}]`,
      ),
    );
  const advice = (page: Page) => page.getByTestId("advice").evaluate((el) => (el as HTMLElement).innerText.replace(/\n+/g, " / ").trim());
  async function fresh(width: number, height: number, textStep = 0, reminder = false) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await seedSettings(page, { textStep, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH, reminder });
    return { page, context };
  }
  {
    const { page, context } = await fresh(W, H);
    await say(page, SAMPLE_LINES[0]);
    await page.waitForTimeout(500);
    lines.push("## Live regions on the screen", "", ...(await regions(page)).map((r) => `- ${r}`), "");
    lines.push("The Advice panel is `aria-live=polite` with no `aria-atomic`: a screen reader reads the parts that change, not the whole panel (most read each added node).", "");
    lines.push("## Calm (phone 390, 100%)", "", `> ${await advice(page)}`, "");
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(400);
    lines.push("## Calm to Be careful", "", `> ${await advice(page)}`, "");
    for (const l of SAMPLE_LINES.slice(2)) await say(page, l);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(600);
    lines.push("## Be careful to STOP", "", `> ${await advice(page)}`, "");
    await context.close();
  }
  {
    const { page, context } = await fresh(W, H);
    for (const l of SAMPLE_LINES) await say(page, l);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(600);
    lines.push("## Calm straight to STOP", "", `> ${await advice(page)}`, "");
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
    await page.waitForTimeout(400);
    const said = await page.getByTestId("listening-problem-status").evaluate((el) => (el as HTMLElement).textContent?.trim() ?? "");
    lines.push("## A session problem during STOP (the pill's status line, role=status)", "", `> ${said || "(empty)"}`, "");
    await context.close();
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "announce.md"), lines.join("\n") + "\n");
  expect(lines.length).toBeGreaterThan(10);
});

for (const size of [{ name: "laptop 1366x768", w: 1366, h: 768 }, { name: "iPad landscape 1180x820", w: 1180, h: 820 }, { name: "iPad portrait 820x1180", w: 820, h: 1180 }])
  for (const textStep of [0, 2]) test(`Say this first live region ${size.name} ${100+25*textStep}%`, async ({page}) => {
    await page.setViewportSize({width:size.w,height:size.h});
    await seedSettings(page,{textStep,contrast:"normal"});
    await routeChecks(page,sampleReply);
    await openScripted(page,{helper:SARAH,reminder:true});
    await say(page,SAMPLE_LINES[0]);
    const advice=page.getByTestId("advice");
    await expect(advice).toContainText("Just so you know, this call is being recorded.");
    const said=page.getByRole("button",{name:"I said it"});
    await expect(said).toBeVisible();
    await page.waitForTimeout(650);
    await said.click();
    await expect(advice).toContainText("If they ask for a code, a password, a card number, gift cards or your screen, please hang up.");
    await expect(advice).not.toContainText("this call is being recorded");
  });


// V4 (V4-1): the hang-up rule lives in the calm tip card in the fixed warning space, with the
// exact words on every size; the old reference list card is gone.
for (const size of [{ w: W, h: H }, { w: 1366, h: 768 }])
  test(`the hang-up rule is in the V4 tip card with the exact words (${size.w}x${size.h})`, async ({ page }) => {
    await page.setViewportSize({ width: size.w, height: size.h });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const card = page.getByTestId("tip-card");
    await expect(card).toBeVisible({ timeout: 10_000 });
    expect(await card.locator("p").innerText()).toBe(
      "If they ask for a code, a password, a card number, gift cards or your screen, please hang up.",
    );
    await expect(page.getByTestId("reference-card")).toHaveCount(0);
  });
