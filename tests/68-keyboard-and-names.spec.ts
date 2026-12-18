import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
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

type Stop = { i: number; role: string; name: string; tag: string; testid: string | null; top: number; left: number; ring: string };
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
    return { audit: el.dataset.audit ?? null, tag: el.tagName.toLowerCase(), testid: el.getAttribute("data-testid"), top: r.top + window.scrollY, left: r.left, ring: outline || shadow || "none" };
  });
  if (!info) return null;
  const snap = (await page.locator(":focus").ariaSnapshot().catch(() => "")).split("\n")[0] ?? "";
  const m = snap.match(/^- (\w+)(?: "(.*?)")?/);
  return { i, role: m?.[1] ?? "?", name: m?.[2] ?? "", tag: info.tag, testid: info.testid ?? info.audit, top: Math.round(info.top), left: Math.round(info.left), ring: info.ring };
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
  for (let k = 1; k < stops.length; k += 1)
    if (stops[k].top < stops[k - 1].top - 8) findings.push(`K1 order: "${stops[k].name}" (y ${stops[k].top}) comes after "${stops[k - 1].name}" (y ${stops[k - 1].top})`);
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
  await page.goto(APP);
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
  { key: "my-calls-empty", open: async (page) => { await seedHelperAndCall(page, false); await page.goto(APP); await waitForHydration(page); } },
  { key: "my-calls", open: async (page) => { await seedHelperAndCall(page, true); await page.goto(APP); await waitForHydration(page); } },
  { key: "allow-microphone", open: async (page) => { await seedHelperAndCall(page, false); await page.goto(`${APP}allow-microphone`); await waitForHydration(page); } },
  { key: "summary", open: async (page) => { await seedHelperAndCall(page, true); await page.goto(`${APP}call?id=${CALL.id}`); await waitForHydration(page); await expect(page.getByTestId("verdict-card")).toBeVisible({ timeout: 15_000 }); } },
  // The demo page shows nothing while it tries to start the sample; the start screen follows.
  { key: "demo", open: async (page) => { await holdAudioUntilPress(page); await page.goto(`${APP}demo`); await expect(page.getByTestId("demo-start-screen")).toBeVisible({ timeout: 10_000 }); } },
  ...(["a", "b", "c", "d", "e"] as const).map((kind) => ({
    key: `problem-${kind}`,
    open: async (page: Page) => { await seedHelperAndCall(page, false); await page.goto(`${APP}problem?kind=${kind}`); await waitForHydration(page); },
  })),
  ...([
    { key: "listening-calm", lines: 1, testId: "status-ok" },
    { key: "listening-careful", lines: 2, testId: "status-careful" },
    { key: "listening-stop", lines: 5, testId: "status-stop" },
  ] as const).map((s) => ({
    key: s.key,
    open: async (page: Page) => {
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      for (const line of SAMPLE_LINES.slice(0, s.lines)) await say(page, line);
      // Calm: the "Say this" reminder may show in place of the card; either is calm.
      if (s.key === "listening-calm") await expect(page.getByTestId(s.testId).or(page.getByTestId("recording-reminder")).first()).toBeVisible({ timeout: 10_000 });
      else await expect(page.getByTestId(s.testId)).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(300);
    },
  })),
];

/**
 * LISTED: findings that need a visible change (the designer's call), each with its issue.
 * Key: screen; value: the exact finding text. Filled from the first run (step 2 of the plan).
 */
const PR136 = "fixed by slice 29, PR 136 (not in this stack): ";
const LISTED: Record<string, string[]> = {
  // Slice 29 (PR 136) gives every My calls and summary control the app ring; it is not in
  // the slice 41 stack this branch is built on, so the browser's default ring shows here.
  "my-calls-empty": [`K2 browser default ring (outline 1px auto): searchbox "Find a call"`],
  "my-calls": [
    `K2 browser default ring (outline 1px auto): searchbox "Find a call"`,
    `K2 browser default ring (outline 1px auto): link "Call from the bank Account check Be careful <when> · 5 min"`,
  ],
  summary: [`K2 browser default ring (outline 1px auto): tab "Summary"`, `K2 browser default ring (outline 1px auto): tab "Everything that was said"`],
};
void PR136;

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
  await page.goto(APP);
  await waitForHydration(page);
  const aa = page.getByRole("button", { name: "Text size and contrast" });
  await aa.focus();
  await page.keyboard.press("Enter");
  await expect(aa).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Smallest text" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bigger text" })).toBeVisible();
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
  const del = page.getByRole("button", { name: "Delete this call" });
  await del.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Delete this call?" });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(del).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(del).toBeFocused();
});

// K1 on STOP: "I hung up" before "This is a false alarm" (by name: slice 39's short form keeps it).
test("K1 STOP: I hung up comes before This is a false alarm", async ({ page }) => {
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
  const hung = names.indexOf("i-hung-up");
  const fa = names.indexOf("false-alarm");
  expect(hung, names.join(" | ")).toBeGreaterThanOrEqual(0);
  expect(fa, names.join(" | ")).toBeGreaterThan(hung);
});

// Heading order on Listening (issue 104 comment, PR 158 review): h1, then the problem strip's
// h2 when it shows, then the warning's h2, then "Notes".
test("L2 Listening headings: h1, the strip, the warning, Notes", async ({ page }) => {
  await page.setViewportSize({ width: W, height: H });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES.slice(0, 2)) await say(page, line);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  const headings = () => page.evaluate(() => Array.from(document.querySelectorAll("h1, h2, h3")).filter((h) => (h as HTMLElement).offsetParent !== null || h.classList.contains("visually-hidden")).map((h) => `${h.tagName.toLowerCase()} ${(h.textContent ?? "").replace(/\s+/g, " ").trim()}`));
  expect(await headings()).toEqual(["h1 Listening to your call", "h2 Be careful", "h2 Notes"]);
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
  await expect(page.locator('[data-variant="strip"]')).toBeVisible();
  const withStrip = await headings();
  expect(withStrip[0]).toBe("h1 Listening to your call");
  expect(withStrip[1]).toMatch(/^h2 /);
  expect(withStrip.slice(2)).toEqual(["h2 Be careful", "h2 Notes"]);
});

// The strip in one-row mode keeps its full title as its name (the words are visually hidden).
test("the problem strip at one row keeps its full name", async ({ page }) => {
  // STOP + d at 390x844, 100%: the strip shows in full (tests/66). Apply its one-row step and
  // check the name: the words are visually hidden there but stay the group's name.
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
  const strip = page.locator('[data-variant="strip"]');
  await expect(strip).toBeVisible();
  const title = (await strip.locator(".problem-strip-title").textContent())!.replace(/\s+/g, " ").trim();
  await page.getByTestId("listening").evaluate((root) => root.classList.add("strip-compact"));
  await expect(strip).toHaveAccessibleName(title);
  expect(title.length).toBeGreaterThan(10);
});

// No visible change from the warning titles becoming h2: the same box and font as before,
// calm, Be careful and STOP, at a 360 phone and a 1180 iPad, 100% and 200%. The "before"
// numbers were taken on the branch before the change (TITLE_PHASE=before writes them).
const TITLE_FILE = (phase: string) => path.join(OUT, `title-boxes-${phase}.json`);
test("the warning titles as h2: the same box and font as before", async ({ browser }) => {
  const phase = process.env.TITLE_PHASE ?? "after";
  const rows: Record<string, unknown> = {};
  for (const size of [{ w: 360, h: 780 }, { w: 1180, h: 820 }])
    for (const textStep of [0, 4])
      for (const state of [{ key: "careful", lines: 2, sel: ".careful-title" }, { key: "stop", lines: 5, sel: ".stop-head" }, { key: "calm", lines: 1, sel: ".status-card-ok .status-title" }]) {
        // A fresh context each time: a listening session keeps its level.
        const context = await browser.newContext({ viewport: { width: size.w, height: size.h } });
        const page = await context.newPage();
        await seedSettings(page, { textStep, contrast: "normal" });
        await routeChecks(page, sampleReply);
        await openScripted(page, { helper: SARAH });
        for (const line of SAMPLE_LINES.slice(0, state.lines)) await say(page, line);
        const saidIt = page.getByRole("button", { name: "I said it" });
        if (state.key === "calm" && (await saidIt.isVisible())) await saidIt.click();
        const title = page.locator(state.sel).first();
        await expect(title).toBeVisible({ timeout: 10_000 });
        await page.waitForTimeout(300);
        rows[`${state.key}-${size.w}x${size.h}-${textStep === 0 ? 100 : 200}`] = await title.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return { x: r.x, y: r.y, w: r.width, h: r.height, font: `${cs.fontWeight} ${cs.fontSize}/${cs.lineHeight} ${cs.fontFamily}`, margin: cs.margin, tag: el.tagName.toLowerCase() };
        });
        await context.close();
      }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(TITLE_FILE(phase), JSON.stringify(rows, null, 1) + "\n");
  if (phase === "before") return;
  const before = JSON.parse(fs.readFileSync(TITLE_FILE("before"), "utf8")) as Record<string, { tag: string }>;
  for (const [k, v] of Object.entries(rows)) {
    const { tag: _t, ...was } = before[k] as Record<string, unknown>;
    const { tag, ...now } = v as Record<string, unknown>;
    expect(tag, k).toBe("h2");
    expect(now, k).toEqual(was);
  }
});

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
  async function fresh(width: number, height: number, textStep = 0) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await seedSettings(page, { textStep, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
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
    const strip = await page.locator('[data-variant="strip"]').evaluate((el) => (el.closest("[role=status]") as HTMLElement | null)?.innerText.replace(/\n+/g, " / ") ?? "").catch(() => "(hidden)");
    lines.push("## A session problem during STOP (the strip, its own role=status)", "", `> ${strip || "(hidden at this size)"}`, "");
    await context.close();
  }
  for (const size of [{ name: "laptop 1366x768", w: 1366, h: 768 }, { name: "iPad landscape 1180x820", w: 1180, h: 820 }, { name: "iPad portrait 820x1180", w: 820, h: 1180 }])
    for (const textStep of [0, 2]) {
      const { page, context } = await fresh(size.w, size.h, textStep);
      await say(page, SAMPLE_LINES[0]);
      await page.waitForTimeout(500);
      const before = await advice(page);
      const said = page.getByRole("button", { name: "I said it" });
      let after = "(no reminder)";
      if (await said.isVisible()) {
        await said.click();
        await page.waitForTimeout(400);
        after = await advice(page);
      }
      const drops = await page.getByTestId("listening").getAttribute("data-drops");
      lines.push(`## "I said it", ${size.name}, ${textStep === 0 ? 100 : 150}%`, "", `Before: > ${before}`, "", `After: > ${after}`, "", `Drop steps applied (they swap text inside the region): ${drops || "none"}`, "");
      await context.close();
    }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "announce.md"), lines.join("\n") + "\n");
  expect(lines.length).toBeGreaterThan(20);
});

// PM ruling 23:24Z: the "Hang up if..." card is named by its own title, on a phone (where the
// title is hidden and the one-sentence form shows) and on a wide screen.
for (const size of [{ w: W, h: H }, { w: 1366, h: 768 }])
  test(`the reference card is named by its title (${size.w}x${size.h})`, async ({ page }) => {
    await page.setViewportSize({ width: size.w, height: size.h });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    const card = page.getByTestId("reference-card");
    await expect(card).toBeVisible({ timeout: 10_000 });
    await expect(card).toHaveRole("group");
    await expect(card).toHaveAccessibleName("Hang up if anyone asks for:");
  });
