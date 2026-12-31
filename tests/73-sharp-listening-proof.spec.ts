import path from "node:path";
import fs from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { QUIET_CARD } from "../lib/listening/hearing";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, settledCallPress, type ReplyFor } from "./listening-script";

// Large-print look, Listening (design/sharp/SPEC.md): captures of calm, "Say this", Be careful,
// STOP and the calm problem card at 390x844 and 360x700, 100% and 200%, normal and high contrast.
// SHARP_LABEL=before (run on the shared base) writes the "before" set; the default is "after",
// which also checks the SPEC values and the fit. SHARP_OUT overrides the folder.
const LABEL = process.env.SHARP_LABEL ?? "after";
const OUT = process.env.SHARP_OUT ?? path.join(__dirname, "..", "proof", "sharp-listening", LABEL);
const AFTER = LABEL === "after";

const SIZES = [
  { name: "390x844", width: 390, height: 844 },
  { name: "360x700", width: 360, height: 700 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0 },
  { pct: 200, textStep: 4 },
] as const;
const CONTRASTS = ["normal", "high"] as const;

// Calm with three notes, so the newest-note tint shows against older notes.
const reply: ReplyFor = (text) => {
  const r = sampleReply(text);
  return r.level === "ok" ? { level: "ok", notes: SAMPLE_NOTES.slice(0, 3) } : r;
};

type State = { name: string; run(page: Page): Promise<void> };
const CALM_LINES = [SAMPLE_LINES[0], SAMPLE_LINES[2]];
const STATES: State[] = [
  {
    name: "say-this",
    async run(page) {
      for (const l of CALM_LINES) await say(page, l);
      await expect(page.getByTestId("recording-reminder")).toBeVisible();
    },
  },
  {
    name: "calm",
    async run(page) {
      for (const l of CALM_LINES) await say(page, l);
      await settledCallPress(page.getByRole("button", { name: "I said it" }));
      await expect(page.getByTestId("tip-card")).toBeVisible();
    },
  },
  {
    // Slice 57 (designer ruling on PR 176): calm while quiet shows the neutral "can't hear" card.
    name: "calm-quiet",
    async run(page) {
      for (const l of CALM_LINES) await say(page, l);
      await settledCallPress(page.getByRole("button", { name: "I said it" }));
      await expect(page.getByTestId("tip-card")).toBeVisible();
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"));
      await expect(page.getByTestId("status-quiet")).toBeVisible();
    },
  },
  {
    name: "careful",
    async run(page) {
      for (const l of SAMPLE_LINES.slice(0, 2)) await say(page, l);
      await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    },
  },
  {
    name: "stop",
    async run(page) {
      for (const l of SAMPLE_LINES) await say(page, l);
      await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
    },
  },
  {
    name: "problem",
    async run(page) {
      for (const l of CALM_LINES) await say(page, l);
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
      await expect(page.getByTestId("problem-d")).toBeVisible();
    },
  },
];

// The V4 look replaced this file's; these three follow the designer's ruling on issue 16 (issue 466).
const REMINDER_STATES = ["say-this", "calm", "calm-quiet"];

async function checkReminderState(page: Page, name: string, id: string, high: boolean) {
  const card = page.getByTestId(name === "say-this" ? "recording-reminder" : name === "calm" ? "tip-card" : "status-quiet");
  for (const other of ["recording-reminder", "tip-card", "status-quiet"].filter((t) => t !== (name === "say-this" ? "recording-reminder" : name === "calm" ? "tip-card" : "status-quiet")))
    await expect(page.getByTestId(other), `${id}: one card at a time`).toHaveCount(0);
  const m = await card.evaluate((el) => {
    const range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let end = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      range.selectNodeContents(n);
      for (const box of range.getClientRects()) if (box.width > 2) end = Math.max(end, box.bottom);
    }
    const probe = (v: string) => {
      const p = document.createElement("span");
      p.style.color = `var(${v})`;
      document.body.append(p);
      const c = getComputedStyle(p).color;
      p.remove();
      return c;
    };
    const cs = getComputedStyle(el);
    const bar = document.querySelector('[data-testid="listen-bar"]')?.getBoundingClientRect().top ?? window.innerHeight;
    return {
      hidden: end - Math.min(bar, window.innerHeight),
      pill: !!document.querySelector('[data-testid="more-below"]'),
      sideways: document.documentElement.scrollWidth - window.innerWidth,
      bg: cs.backgroundColor,
      color: cs.color,
      edge: cs.borderTopColor,
      edgeWidth: parseFloat(cs.borderTopWidth),
      marks: el.querySelectorAll("svg").length,
      white: probe("--c-card"),
      control: probe("--c-line"),
      warnings: ["--c-careful-bg", "--c-careful-ink", "--c-careful-dot", "--c-ok"].map(probe),
    };
  });
  // Every word shows above the bar, or "More below" does.
  if (m.hidden > 1) expect(m.pill, `${id}: ${Math.round(m.hidden)}px of words hidden without More below`).toBe(true);
  expect(m.sideways, `${id} is not clipped sideways`).toBeLessThanOrEqual(0);
  if (name === "say-this") {
    expect({ bg: m.bg, edge: m.edge }).toEqual({ bg: m.white, edge: m.control });
    expect(m.edgeWidth).toBeGreaterThanOrEqual(1);
    await expect(card).toContainText("Just so you know, this call is being recorded.");
    await expect(page.getByTestId("said-it")).toBeEnabled();
  }
  if (name === "calm") await expect(card).toContainText("No warning signs yet");
  if (name === "calm-quiet") {
    await expect(card.locator("h2")).toHaveText(QUIET_CARD.title);
    // Every sentence shows at every text size (issue 444).
    await expect(card.locator("p")).toContainText(QUIET_CARD.why);
    await expect(card.locator("p")).toContainText("Please turn up your phone");
    expect(m.marks).toBe(0);
    expect(m.bg).toBe(m.white);
    for (const c of m.warnings) expect([m.bg, m.color, m.edge], "no amber or green").not.toContain(c);
    // Sound returns: straight back to the calm card, not to the reminder.
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("hearing"));
    await expect(page.getByTestId("status-quiet")).toHaveCount(0);
    await expect(page.getByTestId("tip-card")).toBeVisible();
    await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
  }
}

/** Issues #413, #444 and #465: the card's words stay reachable. Its visible edge is
 * the scroll viewport (or the page edge when the bar follows the card); the live strip
 * takes space above the bar. A clipped card has More below, even when the pill waits
 * clear of a control under the designer's #461 rule. */
async function checkCardFit(page: Page, name: string, id: string) {
  const card = page.getByTestId(name === "careful" ? "status-careful" : name === "stop" ? "status-stop" : "problem-d");
  await expect(card).toBeVisible();
  const measure = () => card.evaluate((el) => {
    const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
    const body = document.querySelector<HTMLElement>("[data-listening-body]")!;
    const strip = document.querySelector('[data-testid="live-strip"]');
    const bar = document.querySelector('[data-testid="listen-bar"]');
    const unpinned = root.dataset.barFit === "unpinned";
    const floor = body.getBoundingClientRect().bottom;
    const range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const rects: DOMRect[] = [];
    const hidden: string[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim() || node.parentElement?.closest(".visually-hidden, svg")) continue;
      range.selectNodeContents(node);
      const lines = Array.from(range.getClientRects()).filter((r) => r.width > 1);
      if (!lines.length) hidden.push(node.textContent.trim());
      rects.push(...lines);
    }
    const end = Math.max(...rects.map((r) => r.bottom));
    return {
      end,
      floor,
      scrollTop:body.scrollTop,scrollHeight:body.scrollHeight,clientHeight:body.clientHeight,
      lines: rects.length,
      hidden,
      sideways: Math.max(document.documentElement.scrollWidth - innerWidth, ...rects.map((r) => Math.max(-r.left, r.right - innerWidth))),
    };
  });
  const before = await measure();
  expect(before.lines, `${id}: card words exist`).toBeGreaterThan(0);
  expect(before.hidden, `${id}: no card words removed from layout`).toEqual([]);
  expect(before.sideways, `${id}: no sideways clipping`).toBeLessThanOrEqual(1);
  if (before.end > before.floor + 1) {
    const pill = page.locator('[data-testid="more-below"]');
    await expect(pill, `${id}: card words below the edge have More below`).toHaveCount(1);
    await expect(pill).toHaveText("More below ↓");
    // Scrolling, including where the pill waits clear of controls, reaches the final line.
    await pill.click();
    const body=page.locator("[data-listening-body]");
    const box=(await body.boundingBox())!;
    await page.mouse.move(box.x+box.width/2,box.y+Math.min(30,box.height/2));
    for(let i=0;i<50;i++) {
      const m=await measure();
      if(m.end<=m.floor+1 && m.end>=box.y+20) break;
      await page.mouse.wheel(0,m.end>m.floor?Math.min(100,m.end-m.floor+5):-Math.min(100,box.y+30-m.end));
      await page.waitForTimeout(100);
    }
    console.log("card wheel",id,JSON.stringify(await measure()));
    if ((await measure()).end>(await measure()).floor+1) {
      const session=await page.context().newCDPSession(page);
      const x=box.x+box.width/2, y=box.y+box.height*.8;
      await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
      await session.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:box.y+10}]});
      await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      await session.detach();
      await page.waitForTimeout(300);
      console.log("card touch",id,JSON.stringify(await measure()));
    }
    await expect.poll(async () => {
      const m = await measure();
      return Math.max(m.end - m.floor,box.y+20-m.end);
    }, { message: `${id}: last card words reachable` }).toBeLessThanOrEqual(1);
  }
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(()=>{const r=document.querySelector('[data-listening-body]')!.getBoundingClientRect();const key=JSON.stringify([r.width,r.height,r.top]);const w=window as any;const match=w.__sharpFit===key;w.__sharpFit=key;return match;},undefined,{timeout:2000,polling:"raf"});
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(250);
}

for (const size of SIZES)
  for (const step of STEPS)
    for (const contrast of CONTRASTS)
      for (const state of STATES) {
        const id = `${state.name}-${size.name}-${step.pct}-${contrast}`;
        test(`sharp listening ${LABEL} ${id}`, async ({ page }) => {
          fs.mkdirSync(OUT, { recursive: true });
          await page.setViewportSize({ width: size.width, height: size.height });
          await seedSettings(page, { textStep: step.textStep, contrast });
          await routeChecks(page, reply);
          // These start with "Say this first" up; the others start from the calm card (issue 466).
          await openScripted(page, { helper: SARAH, reminder: REMINDER_STATES.includes(state.name) });
          await state.run(page);
          await settle(page);
          // Slice 57 captures go in their own folder for the designer.
          const shotDir = state.name === "calm-quiet" ? path.join(path.dirname(OUT), "quiet") : OUT;
          fs.mkdirSync(shotDir, { recursive: true });
          await page.screenshot({ path: path.join(shotDir, `${id}.png`) });
          const m = await page.evaluate(() => {
            const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
            const cs = (sel: string) => {
              const el = document.querySelector<HTMLElement>(sel);
              return el && el.getBoundingClientRect().height > 0 ? getComputedStyle(el) : null;
            };
            const probe = (v: string) => {
              const p = document.createElement("span");
              p.style.color = `var(${v})`;
              document.body.append(p);
              const c = getComputedStyle(p).color;
              p.remove();
              return c;
            };
            const notes = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')].filter((n) => n.getBoundingClientRect().height > 0);
            const noteStyle = (note: HTMLElement) => {
              const css = getComputedStyle(note);
              return {
                color: css.color, weight: css.fontWeight, bar: css.borderLeftWidth,
                edge: css.borderLeftColor, pad: css.paddingLeft, bg: css.backgroundColor,
                tagged: !!note.querySelector('[data-testid="note-tag-careful"], [data-testid="note-tag-stop"]'),
                highlighted: note.dataset.newest === "true",
              };
            };
            const pill = cs('[data-testid="listening-pill"]');
            const tabActive = cs(".tab-pill-active");
            const tabOther = cs(".tab-pill:not(.tab-pill-active)");
            return {
              drops: root.dataset.drops ?? "",
              fits: root.dataset.fits ?? "",
              scroll: { sh: root.scrollHeight, ch: root.clientHeight, sw: root.scrollWidth, cw: root.clientWidth },
              ink: probe("--c-ink"),
              controlInk: probe("--c-ink"),
              edge: probe("--c-line"),
              surface: probe("--c-card"),
              tint: probe("--c-sunken"),
              pillWash: probe("--c-page"),
              pillInk: probe("--c-ink"),
              notes: notes.map(noteStyle),
              pill: pill && { bg: pill.backgroundColor, color: pill.color, border: `${pill.borderTopWidth} ${pill.borderTopColor}`, problem: document.querySelector<HTMLElement>('[data-testid="listening-pill"]')!.dataset.problem ?? "" },
              tabActive: tabActive && { bg: tabActive.backgroundColor, color: tabActive.color },
              tabOther: tabOther && { bg: tabOther.backgroundColor, color: tabOther.color, border: `${tabOther.borderTopWidth} ${tabOther.borderTopColor}` },
            };
          });
          fs.writeFileSync(path.join(shotDir, `${id}.json`), JSON.stringify(m, null, 1));
          if (!AFTER) return;
          const visibleStatus = page.getByTestId("listening-pill").locator('span[aria-hidden="true"]').last();
          await expect(visibleStatus).toHaveText(state.name === "problem" ? "Not listening" : /Listening.*\d+:\d{2}/);
          expect(m.pill?.color).toBe(m.ink);
          if (REMINDER_STATES.includes(state.name)) {
            await checkReminderState(page, state.name, id, contrast === "high");
            await checkKeyboardRings(page);
            return;
          }

          await checkCardFit(page, state.name, id);
          expect(m.scroll.sw, `${id} is not clipped sideways`).toBeLessThanOrEqual(m.scroll.cw + 1);

          // V4-1/2/4 (PRs #323, #324, #346): note rows use 10px side padding,
          // ink, the newest-note tint and warning tags instead of a 6px bar.
          expect(m.notes.length).toBeGreaterThan(0);
          for (const [i, note] of m.notes.entries()) {
            const newest = i === m.notes.length - 1;
            expect(note.color).toBe(m.ink);
            expect(note.weight).toBe(newest || note.tagged ? "700" : "400");
            expect(note.pad).toBe("8px");
            const outlined = false;
            expect(note.bar).toBe(outlined ? "3px" : "0px");
            if (outlined) expect(note.edge).toBe(m.edge);
            if (newest) expect(note.bg).toBe(m.tint);
          }
          if (state.name !== "problem") await expect(page.getByTestId(state.name === "careful" ? "note-tag-careful" : "note-tag-stop")).toHaveCount(1);
          expect(m.tabActive).toBeNull();
          expect(m.tabOther).toBeNull();
          await checkKeyboardRings(page);
        });
      }


async function checkKeyboardRings(page: Page) {
  const controls = page.locator('button, a[href], input, select, textarea, [tabindex]');
  const expected = await controls.evaluateAll(elements => elements.filter(el => {
    const node = el as HTMLElement;
    return node.tabIndex >= 0 && !node.matches(":disabled") && node.getClientRects().length > 0 && getComputedStyle(node).visibility === "visible";
  }).map(el => {
    el.setAttribute("data-ring-check", "pending");
    return el;
  }).length);
  expect(expected).toBeGreaterThan(0);
  for (let i = 0; i < expected + 2; i++) {
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      if (el.getAttribute("data-ring-check") !== "pending") return null;
      el.setAttribute("data-ring-check", "checked");
      const css = getComputedStyle(el);
      return { label: el.textContent, visible: el.matches(":focus-visible"), width: parseFloat(css.outlineWidth), style: css.outlineStyle, shadow: css.boxShadow };
    });
    if (ring) {
      expect(ring.visible, ring.label ?? "").toBe(true);
      expect((ring.width > 0 && ring.style !== "none") || /[1-9][0-9]*(?:\.\d+)?px/.test(ring.shadow), ring.label ?? "").toBe(true);
    }
  }
  await expect(page.locator('[data-ring-check="pending"]')).toHaveCount(0);
  await page.locator('[data-ring-check]').evaluateAll(elements => elements.forEach(el => el.removeAttribute("data-ring-check")));
}

// Designer (PR 176): a listening problem during Be careful and during STOP. PR 177's pill shows it
// (no card, no strip); the warning keeps its place. Four captures, one in high contrast.
const PROBLEM_DURING = [
  { level: "careful", size: SIZES[0], step: STEPS[0], contrast: "normal" },
  { level: "careful", size: SIZES[1], step: STEPS[1], contrast: "normal" },
  { level: "stop", size: SIZES[0], step: STEPS[0], contrast: "normal" },
  { level: "stop", size: SIZES[1], step: STEPS[1], contrast: "high" },
] as const;

for (const c of PROBLEM_DURING) {
  const id = `${c.level}-problem-${c.size.name}-${c.step.pct}-${c.contrast}`;
  test(`sharp listening ${LABEL} ${id}`, async ({ page }) => {
    const dir = path.join(path.dirname(OUT), "problem-during-warning");
    fs.mkdirSync(dir, { recursive: true });
    await page.setViewportSize({ width: c.size.width, height: c.size.height });
    await seedSettings(page, { textStep: c.step.textStep, contrast: c.contrast });
    await routeChecks(page, reply);
    await openScripted(page, { helper: SARAH });
    const lines = c.level === "careful" ? SAMPLE_LINES.slice(0, 2) : SAMPLE_LINES;
    for (const l of lines) await say(page, l);
    await expect(page.getByTestId(c.level === "careful" ? "status-careful" : "status-stop")).toBeVisible({ timeout: 10_000 });
    if (c.level === "stop") await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-problem", /.+/);
    await settle(page);
    await page.screenshot({ path: path.join(dir, `${id}.png`) });
    const fit = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
      return { drops: root.dataset.drops ?? "", fits: root.dataset.fits ?? "" };
    });
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(fit, null, 1));
    if (AFTER) {
      await expect(page.getByTestId("listening-pill").locator('span[aria-hidden="true"]').last()).toHaveText("Not listening");
      await checkCardFit(page, c.level, id);
      await checkKeyboardRings(page);
    }
  });
}
