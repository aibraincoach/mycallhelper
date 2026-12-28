import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { previewLang } from "./i18n-helpers";
import { installFakeCall } from "./73-real-path";

// Issue #306: an older user with poor eyesight must see the single most
// important thing on each judge-path screen first. Capture a screen, blur it
// (8px squint), and measure each region's local contrast against a 24px ring
// around it (loudness()). Every screen's target must be present, visible, at
// least 40x200 CSS px when it is a button, and beat every visible rival by
// > 1.2x. The calm notes list at 1366x768 with every note whole has a
// 1.17x exception. Other recorded findings and accepted screens are in KNOWN.
// Restraint caps (NOTES_MAX = 0.3) hold on calm
// and Be careful. A missing rival selector fails; an off-screen rival is skipped.
//
// Free and deterministic: blur and pixel math run in an in-page canvas with
// stubbed /api/check and seeded IndexedDB. No paid calls.
//
// Measured on this rewrite, main 1a1820bb merged, 2026-12-27, BLUR_PX=8, RING_PX=24.
// A screen that misses 1.2x is a design finding; the ratio is not loosened.
// Issue 530 originally recorded 19 findings. The seven call-bar misses now
// require the full 1.2x lead. Two problem-page checks now pass; phone 200% remains below target.
// Ten cells are designer-approved exceptions (see KNOWN).
// Findings: front phone-200 target off-screen; connecting 3/3 (bar louder);
// say-this laptop 0.78x and phone-100 1.14x; problem 3/3 (page title);
// helper 3/3 (Save pill); help phone-100 0.64x and phone-200 1.02x;
// can't hear phone-100 0.80x and phone-200 1.00x; page not found 3/3 (Go pill).
//
// 1) Front page /: PASS 2/3
//    - laptop-100: samplePill 0.4681 vs headline 0.1026 (4.56x), openApp 0.0465 (10.1x), topbar 0.0423 (11.1x)
//    - phone-100:  samplePill 0.4857 vs headline 0.1149 (4.23x), openApp 0.0948 (5.12x), topbar 0.0417 (11.6x)
//    - phone-200:  samplePill off-screen (-1)
// 2) Start page /welcome: PASS 3/3
//    - laptop-100: samplePill 0.4944 vs stopPicture 0.0966 (5.12x), steps 0.0798 (6.20x), realCall 0.0443 (11.2x)
//    - phone-100:  samplePill 0.4984 vs realCall 0.1580 (3.15x), stopPicture 0.1071 (4.65x)
//    - phone-200:  samplePill 0.4551 vs realCall 0.0992 (4.59x); headline 0.1155 vs subline 0.0914 (1.26x)
// 3) /demo: PASS 3/3
//    - laptop-100: target 0.4923 vs volumeHint 0.0775 (6.35x), titleBlock 0.0620 (7.94x)
//    - phone-100:  target 0.5002 vs volumeHint 0.0749 (6.68x), titleBlock 0.0678 (7.38x)
//    - phone-200:  target 0.5023 vs volumeHint 0.1795 (2.80x), titleBlock 0.0825 (6.09x)
// 4) Microphone: PASS 3/3
//    - laptop-100: allow 0.5365 vs title 0.1199 (4.47x)
//    - phone-100:  allow 0.5149 vs title 0.1192 (4.32x)
//    - phone-200:  allow 0.4807 vs notice 0.2079 (2.31x)
// 5) Connecting: FAIL 3/3 — title loses to the bottom bar
//    - laptop-100: title 0.0583 vs bar 0.0697 (0.84x), connecting 0.0462 (1.26x)
//    - phone-100:  title 0.0776 vs bar 0.1271 (0.61x)
//    - phone-200:  title 0.0869 vs bar 0.1215 (0.72x)
// 6) Say this first: FAIL laptop-100 and phone-100; phone-200 PASS
//    - laptop-100: say 0.0575 vs bar 0.0741 (0.78x)
//    - phone-100:  say 0.1544 vs bar 0.1354 (1.14x)
//    - phone-200:  say 0.1738 vs bar 0.1287 (1.35x)
// 7) Listening calm: PASS 3/3
//    - laptop-100: tipCard 0.0936 vs olderNote 0.0495 (1.89x); newest 0.0640 vs olderNote 0.0495 (1.29x)
//    - phone-100:  tipCard 0.0961 vs bottomBar 0.0602 (1.60x); newest 0.0790 vs olderNote 0.0503 (1.57x)
//    - phone-200:  tipCard 0.0956 vs bottomBar 0.0717 (1.33x); newest 0.1114 vs olderNote 0.0687 (1.62x)
// 8) Be careful: PASS 3/3
//    - laptop-100: careful 0.0823 vs notes 0.0314 (2.62x)
//    - phone-100:  careful 0.0878 vs notes 0.0497 (1.77x)
//    - phone-200:  careful 0.1018 vs bottomBar 0.0588 (1.73x)
// 9) Listening STOP: PASS 3/3
//    - laptop-100: stopCard 0.5818 vs bottomBar 0.2024 (2.87x)
//    - phone-100:  stopCard 0.5260 vs bottomBar 0.1778 (2.96x)
//    - phone-200:  stopCard 0.4999 vs bottomBar 0.2142 (2.33x)
// 10) I can't hear: PASS laptop-100; FAIL phone-100 and phone-200
//    - laptop-100: heading 0.1041 vs bar 0.0708 (1.47x)
//    - phone-100:  heading 0.1038 vs bar 0.1293 (0.80x)
//    - phone-200:  heading 0.1232 vs bar 0.1226 (1.00x)
// 11) Something went wrong: FAIL 3/3 — heading loses to the page title
//    - laptop-100: heading 0.0619 vs pageTitle 0.0627 (0.99x)
//    - phone-100:  heading 0.0646 vs pageTitle 0.0938 (0.69x)
//    - phone-200:  heading 0.0807 vs pageTitle 0.0999 (0.81x)
// 12) Sample end: PASS 3/3
//    - laptop-100: practice 0.1468 vs verdict 0.0786 (1.87x)
//    - phone-100:  practice 0.2463 vs verdict 0.0978 (2.52x)
//    - phone-200:  practice 0.2044 vs verdict 0.0648 (3.15x)
// 13) Saved call: PASS 3/3
//    - laptop-100: verdict 0.0906 vs notesList 0.0435 (2.08x)
//    - phone-100:  verdict 0.1125 vs notesList 0.0569 (1.98x)
//    - phone-200:  verdict 0.1000 vs meta 0.0628 (1.59x)
// 14) My calls empty / with calls: PASS 3/3
//    - empty laptop-100: start 0.4354 vs empty 0.0599 (7.27x)
//    - with calls laptop-100: start 0.4309 vs list 0.0461 (9.35x)
// 15) Helper form: FAIL 3/3 — title loses to the Save pill
//    - laptop-100: title 0.0862 vs save 0.5342 (0.16x)
//    - phone-100:  title 0.0779 vs save 0.5366 (0.15x)
//    - phone-200:  title 0.0973 vs save 0.5304 (0.18x); form 0.1526 (0.64x)
// 16) Help: PASS laptop-100; FAIL phone-100 and phone-200
//    - laptop-100: question 0.1258 vs other 0.0431 (2.92x)
//    - phone-100:  question 0.0465 vs other 0.0726 (0.64x)
//    - phone-200:  question 0.0861 vs other 0.0847 (1.02x)
// 17) Page not found: FAIL 3/3 — headline loses to the Go pill
//    - laptop-100: headline 0.1260 vs go 0.4939 (0.26x)
//    - phone-100:  headline 0.1202 vs go 0.4962 (0.24x)
//    - phone-200:  headline 0.0812 vs go 0.4977 (0.16x)
// 18) Call not found: PASS 3/3
//    - laptop-100: headline 0.1119 vs words 0.0368 (3.04x)
//    - phone-100:  headline 0.0834 vs words 0.0383 (2.18x)
//    - phone-200:  headline 0.1073 vs words 0.0631 (1.70x)
// After-call (kept from the earlier suite): PASS 3/3
//    - laptop-100: open 0.5155 vs pill 0.0983 (5.24x)

const CELLS = [
  { name: "laptop-100", width: 1366, height: 768, textStep: 0 },
  { name: "phone-100", width: 390, height: 844, textStep: 0 },
  { name: "phone-200", width: 390, height: 844, textStep: 4 },
] as const;

/** Squint radius in screenshot pixels: detail gone, blobs remain. */
const BLUR_PX = 8;

/** Local surround ring width in CSS pixels (scaled to screenshot pixels). */
const RING_PX = 24;

/** Minimum prominence ratio: target loudness must beat every rival by > 1.2x. */
const RATIO = 1.2;

/** Notes restraint ceiling on calm and Be careful screens. */
const NOTES_MAX = 0.3;

// Issue 530: ten designer-approved exceptions and one remaining problem-page finding.
// Designer approval for the four accepted screens:
// https://github.com/aibraincoach/mycallhelper/issues/530#issuecomment-8148570266
// Front at phone 200%: More below; helper: Save may lead; Help: title may
// lead; page not found: the way-out button may lead.
const KNOWN: Array<{ screen: string; cell: string; wins: string; ratio: string; issue: number }> = [
  // Designer accepted 1.11x: https://github.com/aibraincoach/mycallhelper/issues/530#issuecomment-8154649650
  { screen: "calm newest note", cell: "laptop-100", wins: "the Stop pill is too close", ratio: "1.11x", issue: 530 },
  { screen: "front page", cell: "phone-200", wins: "below the edge", ratio: "off-screen", issue: 530 },
  { screen: "something went wrong", cell: "phone-200", wins: "the page title", ratio: "1.07x", issue: 530 },
  { screen: "helper form", cell: "laptop-100", wins: "the Save button", ratio: "0.16x", issue: 530 },
  { screen: "helper form", cell: "phone-100", wins: "the Save button", ratio: "0.15x", issue: 530 },
  { screen: "helper form", cell: "phone-200", wins: "the Save button", ratio: "0.18x", issue: 530 },
  { screen: "help", cell: "phone-100", wins: "the page title", ratio: "0.64x", issue: 530 },
  { screen: "help", cell: "phone-200", wins: "the page title", ratio: "1.02x", issue: 530 },
  { screen: "page not found", cell: "laptop-100", wins: "the button", ratio: "0.26x", issue: 530 },
  { screen: "page not found", cell: "phone-100", wins: "the button", ratio: "0.24x", issue: 530 },
  { screen: "page not found", cell: "phone-200", wins: "the button", ratio: "0.16x", issue: 530 },
];

if (KNOWN.length !== 11) throw new Error(`issue 530 KNOWN must list 11 findings, got ${KNOWN.length}`);
for (const hit of KNOWN) {
  if (hit.issue !== 530) throw new Error(`KNOWN entry must point to issue 530: ${hit.screen} ${hit.cell}`);
  if (/\bstop\b|be careful/i.test(hit.screen)) {
    throw new Error(`KNOWN must not cover STOP or Be careful: ${hit.screen} ${hit.cell}`);
  }
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * Loudness of each named region of a screenshot, measured in the page: draw
 * the PNG to a canvas with a blur (the squint), then measure how far each
 * region stands out from its immediate surround. For each region, take the
 * mean blurred colour of a ring around it (its bbox expanded by RING_PX,
 * minus the bbox itself) and average the per-pixel perceptual distance from
 * that surround mean: half RGB Euclidean distance, half luminance distance.
 * Local contrast — not saturation times global-background distance — so
 * achromatic ink counts: a jet-black panel on a white page, an olive button
 * on a pale card, and a red panel on white all score loud, while pale cards
 * on a pale page stay quiet. Returns the mean distance per region (0..1);
 * -1 for a missing region.
 */
async function loudness(page: Page, png: Buffer, regions: Record<string, Rect | null>): Promise<Record<string, number>> {
  const vw = page.viewportSize()!.width;
  return page.evaluate(
    async ({ b64, regions, vw, blurPx, ringPx }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      // img-src 'self' blocks blob: image URLs, so decode the PNG without one.
      let img: ImageBitmap;
      try {
        img = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      } catch {
        throw new Error("squint: could not decode screenshot");
      }
      const scale = img.width / vw;
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.filter = `blur(${blurPx}px)`;
      ctx.drawImage(img, 0, 0);
      img.close();
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const W = canvas.width;
      const H = canvas.height;
      const px = (x: number, y: number, c: number) => data[(y * W + x) * 4 + c] / 255;
      const out: Record<string, number> = {};
      for (const [name, rect] of Object.entries(regions)) {
        if (!rect) {
          out[name] = -1;
          continue;
        }
        const x0 = Math.max(0, Math.floor(rect.x * scale));
        const y0 = Math.max(0, Math.floor(rect.y * scale));
        const x1 = Math.min(W, Math.ceil((rect.x + rect.w) * scale));
        const y1 = Math.min(H, Math.ceil((rect.y + rect.h) * scale));
        const ring = Math.round(ringPx * scale);
        const ox0 = Math.max(0, x0 - ring);
        const oy0 = Math.max(0, y0 - ring);
        const ox1 = Math.min(W, x1 + ring);
        const oy1 = Math.min(H, y1 + ring);
        // Surround mean: the expanded ring minus the region itself.
        let sr = 0, sg = 0, sb = 0, sn = 0;
        for (let y = oy0; y < oy1; y++) {
          for (let x = ox0; x < ox1; x++) {
            if (x >= x0 && x < x1 && y >= y0 && y < y1) continue;
            sr += px(x, y, 0); sg += px(x, y, 1); sb += px(x, y, 2); sn++;
          }
        }
        if (sn === 0) {
          out[name] = 0;
          continue;
        }
        sr /= sn; sg /= sn; sb /= sn;
        const sLum = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
        let sum = 0, n = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const r = px(x, y, 0), g = px(x, y, 1), b = px(x, y, 2);
            const dr = r - sr, dg = g - sg, db = b - sb;
            const rgb = Math.sqrt(dr * dr + dg * dg + db * db) / Math.sqrt(3);
            const dLum = Math.abs(0.2126 * r + 0.7152 * g + 0.0722 * b - sLum);
            sum += 0.5 * rgb + 0.5 * dLum;
            n++;
          }
        }
        out[name] = n === 0 ? 0 : sum / n;
      }
      return out;
    },
    { b64: png.toString("base64"), regions, vw, blurPx: BLUR_PX, ringPx: RING_PX },
  );
}

async function freezeMotion(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" +
      ".listening .v4-card.v4-in,.listening .note.v4-in{animation:none!important;opacity:1!important}",
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function selectorRect(page: Page, selector: string): Promise<Rect | null> {
  const box = await page.locator(selector).first().boundingBox({ timeout: 500 }).catch(() => null);
  if (!box || box.width <= 0 || box.height <= 0) return null;
  const vp = page.viewportSize()!;
  if (box.y >= vp.height || box.x >= vp.width || box.y + box.height <= 0 || box.x + box.width <= 0) return null;
  return { x: box.x, y: box.y, w: box.width, h: box.height };
}

/** A rival whose selector matches nothing is a broken test, not a skipped rival. */
async function rivalRect(page: Page, selector: string, label: string): Promise<Rect | null> {
  const count = await page.locator(selector).count();
  expect(count, `${label}: rival selector missing: ${selector}`).toBeGreaterThan(0);
  return selectorRect(page, selector);
}

async function rivalTestId(page: Page, testId: string, label: string): Promise<Rect | null> {
  return rivalRect(page, `[data-testid="${testId}"]`, label);
}

async function testIdRect(page: Page, testId: string): Promise<Rect | null> {
  return selectorRect(page, `[data-testid="${testId}"]`);
}

function unionRect(rects: Array<Rect | null>): Rect | null {
  const present = rects.filter((r): r is Rect => r !== null);
  if (!present.length) return null;
  const x0 = Math.min(...present.map((r) => r.x));
  const y0 = Math.min(...present.map((r) => r.y));
  const x1 = Math.max(...present.map((r) => r.x + r.w));
  const y1 = Math.max(...present.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Clip a region's bottom edge to sit above a bar. Pure; null in -> null out. */
function clipAbove(rect: Rect | null, bar: Rect | null): Rect | null {
  if (!rect) return null;
  if (!bar) return rect;
  const h = Math.min(rect.y + rect.h, bar.y) - rect.y;
  return h > 0 ? { ...rect, h } : null;
}

/** The notes panel above the fixed bottom bar. At 200% the panel runs under the bar;
 *  without clipping, the bar's controls (including the exempt black Stop pill) are
 *  measured as "notes". */
async function notesAboveBarRect(page: Page): Promise<Rect | null> {
  // Issue 465: the live words lie above the bar and over the notes too.
  return clipAbove(await testIdRect(page, "notes"), (await testIdRect(page, "live-strip")) ?? (await testIdRect(page, "listen-bar")));
}

/** Bottom-bar rival with the black Stop pill excluded: status chip + timer. */
async function bottomBarNoStopRect(page: Page): Promise<Rect | null> {
  return unionRect([
    await selectorRect(page, '[data-testid="listen-bar"] [data-testid="bar-status"]'),
    await selectorRect(page, '[data-testid="listen-bar"] .listen-timer'),
  ]);
}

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

function assertBeatsAll(
  label: string,
  targetName: string,
  targetRect: Rect | null,
  w: Record<string, number>,
  rivals: string[],
  opts?: { button?: boolean; ratios?: Record<string, number> },
) {
  expect(targetRect, `${label}: ${targetName} missing or off-screen`).not.toBeNull();
  if (opts?.button && targetRect) {
    expect(targetRect.h, `${label}: ${targetName} height >= 40px`).toBeGreaterThanOrEqual(40);
    expect(targetRect.w, `${label}: ${targetName} width >= 200px`).toBeGreaterThanOrEqual(200);
  }
  const tVal = w[targetName];
  expect(tVal, `${label}: ${targetName} loudness >= 0`).toBeGreaterThanOrEqual(0);
  for (const r of rivals) {
    if (w[r] < 0) continue; // rival hidden/absent on this viewport
    const ratio = opts?.ratios?.[r] ?? RATIO;
    expect(
      tVal,
      `${label}: ${targetName} (${tVal.toFixed(4)}) must beat ${r} (${w[r].toFixed(4)}) by ${ratio}x (ratio ${(tVal / Math.max(w[r], 1e-6)).toFixed(2)}x) — weights ${JSON.stringify(w)}`,
    ).toBeGreaterThan(w[r] * ratio);
  }
}

function roundWeights(w: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, Math.round(v * 10000) / 10000]));
}

function knownFinding(screen: string, cell: string) {
  return KNOWN.find((hit) => hit.screen === screen && hit.cell === cell);
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Known-hit test.fail covers only the recorded miss. Any other failure stays red. */
function assertLeadOrKnown(
  screen: string,
  cell: string,
  label: string,
  targetName: string,
  targetRect: Rect | null,
  w: Record<string, number>,
  rivals: string[],
  opts?: { button?: boolean; ratios?: Record<string, number>; pageErrors?: string[] },
) {
  const hit = knownFinding(screen, cell);
  if (!hit) {
    assertBeatsAll(label, targetName, targetRect, w, rivals, opts);
    return;
  }
  let passed = false;
  let caught: unknown;
  try {
    assertBeatsAll(label, targetName, targetRect, w, rivals, opts);
    passed = true;
  } catch (err) {
    caught = err;
  }
  if (passed) {
    throw new Error(`issue 530 known hit now passes; remove the KNOWN entry for ${hit.screen} ${hit.cell}`);
  }
  const text = errorText(caught);
  const knownMiss =
    hit.wins === "below the edge"
      ? text.includes(`${targetName} missing or off-screen`)
      : text.includes("must beat ");
  if (!knownMiss) throw caught;
  if (opts?.pageErrors) {
    expect(opts.pageErrors, "uncaught page errors or console.error during the test").toEqual([]);
  }
  test.fail(true, `issue ${hit.issue}: ${hit.screen} ${hit.cell}: ${hit.wins} wins (${hit.ratio})`);
  throw caught;
}

const CALM_LINES = [
  "Hello, this is the pharmacy calling about your prescription.",
  "Your refill is ready to pick up anytime after two o'clock.",
  "Just give your name at the counter when you come in.",
];

const CALM_NOTES = [
  "Pharmacy calling about your prescription.",
  "Refill ready after 2 o'clock.",
  "Give your name at the counter.",
];

const SAVED_CALL = {
  id: "squint-saved-call",
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 360,
  title: "Phone company billing call",
  about: ["Caller claimed your phone service would be cut off today.", "Asked you to read back a 6-digit code texted to your phone."],
  notes: ["Said he was Kevin from the phone company.", "Asked for the 6-digit code."],
  fullText: "Hi, this is Kevin from the phone company. Read me the code we just texted you.",
  verdict: "stop" as const,
  reasons: [{ quote: "read me the code we just texted you", why: "A real company never asks for a code texted to your phone." }],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
  helperEmailedAt: new Date(Date.now() - 55 * 60 * 1000).toISOString(),
};

async function openScreen(page: Page, cell: (typeof CELLS)[number], path: string, ready: string) {
  await page.setViewportSize({ width: cell.width, height: cell.height });
  await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
  await page.goto(`${APP}${path}`);
  await waitForHydration(page);
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await freezeMotion(page);
}

// Owner order 2026-12-21: / is the product overview. The one-screen start stays at /welcome.
async function openFrontPage(page: Page, cell: (typeof CELLS)[number]) {
  await openScreen(page, cell, "", '[data-testid="front-page"]');
  await expect(page.getByTestId("welcome-try-sample")).toBeVisible({ timeout: 10_000 });
}

async function openStartPage(page: Page, cell: (typeof CELLS)[number]) {
  await openScreen(page, cell, "welcome", '[data-testid="welcome-try-sample"]');
}

async function openDemoStart(page: Page, cell: (typeof CELLS)[number]) {
  await page.setViewportSize({ width: cell.width, height: cell.height });
  await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
  await holdAudioUntilPress(page);
  await page.goto(`${APP}demo`);
  await waitForHydration(page);
  await expect(page.getByTestId("demo-start-button")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await freezeMotion(page);
}

async function openConnecting(page: Page, cell: (typeof CELLS)[number]) {
  await page.setViewportSize({ width: cell.width, height: cell.height });
  await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
  // Hold the real connecting screen: fake microphone, and the OpenAI call never answers.
  await installFakeCall(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
  await expect(page.getByTestId("listen-connecting")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("h1.listen-title")).toHaveText("Getting ready to listen");
  await page.evaluate(() => document.fonts.ready);
  await freezeMotion(page);
}

// Issue 530: the painted edge uses the shared 1.5px control token. Chromium
// at device scale 1 rounds the painted border to a whole pixel.
async function expectSecondaryCallAction(page: Page, testId: "stop-listening" | "cancel-connecting") {
  const action = page.getByTestId(testId);
  await expect(action).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(action).toHaveCSS("color", "rgb(19, 20, 15)");
  await expect(action).toHaveCSS("border-top-style", "solid");
  await expect(action).toHaveCSS("border-top-color", "rgb(110, 104, 92)");
  const geometry = await action.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    edge: getComputedStyle(el).getPropertyValue("--rule-control").trim(),
    paintedEdge: parseFloat(getComputedStyle(el).borderTopWidth),
  }));
  expect(geometry.edge).toBe("1.5px");
  expect(geometry.paintedEdge).toBeGreaterThan(0);
  expect(geometry.height).toBeGreaterThanOrEqual(56);
}

async function openListeningCalm(page: Page, cell: (typeof CELLS)[number]) {
  await page.setViewportSize({ width: cell.width, height: cell.height });
  await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
  let count = 0;
  await routeChecks(page, () => {
    count = Math.min(count + 1, CALM_NOTES.length);
    return { level: "ok", notes: CALM_NOTES.slice(0, count) };
  });
  await openScripted(page, { helper: SARAH });
  // V4-1: the calm warning space holds the tip card; "Say this first" is gone.
  await page.getByTestId("tip-card").waitFor();
  await say(page, CALM_LINES[0]);
  await page.waitForTimeout(600);
  await say(page, CALM_LINES[1]);
  await page.waitForTimeout(600);
  await say(page, CALM_LINES[2]);
  await expect(page.getByTestId("note")).toHaveCount(3, { timeout: 10_000 });
  await expect(page.locator(".note-newest")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await freezeMotion(page);
}

async function openListeningCareful(page: Page, cell: (typeof CELLS)[number]) {
  await page.setViewportSize({ width: cell.width, height: cell.height });
  await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await freezeMotion(page);
}

async function openListeningStop(page: Page, cell: (typeof CELLS)[number]) {
  await page.setViewportSize({ width: cell.width, height: cell.height });
  await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await freezeMotion(page);
}

async function openSavedCall(page: Page, cell: (typeof CELLS)[number]) {
  await page.setViewportSize({ width: cell.width, height: cell.height });
  await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (call) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.putCall(call);
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
  }, SAVED_CALL);
  await page.goto(`${APP}call?id=${SAVED_CALL.id}`);
  await waitForHydration(page);
  await expect(page.getByTestId("verdict-card")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await freezeMotion(page);
}

// ---- Screen 2: /demo --------------------------------------------------------

for (const cell of CELLS) {
  test(`squint demo ${cell.name}: olive Start the practice call leads every rival by ${RATIO}x`, async ({ page }) => {
    await openDemoStart(page, cell);
    const png = await page.screenshot();
    const targetRect = await testIdRect(page, "demo-start-button");
    const titleBlock = unionRect([
      await selectorRect(page, '[data-testid="demo-start-screen"] h1'),
      await selectorRect(page, '[data-testid="demo-start-screen"] > p'),
    ]);
    const w = await loudness(page, png, {
      target: targetRect,
      titleBlock,
      ticks: await selectorRect(page, '[data-testid="demo-start-screen"] ul'),
      volumeHint: await rivalRect(page, '[data-testid="demo-start-screen"] [class*="hint"]', `demo ${cell.name}`),
      topbar: await testIdRect(page, "top-bar"),
    });
    // eslint-disable-next-line no-console
    console.log(`SQUINT_DEMO_${cell.name}`, JSON.stringify(roundWeights(w)));
    assertBeatsAll(`demo ${cell.name}`, "target", targetRect, w, ["titleBlock", "ticks", "volumeHint", "topbar"], { button: true });
  });
}

// ---- Screen 3: Listening calm -----------------------------------------------
// Issue 530: the Stop action is secondary, so the whole bar is a rival now.
// Previously the primary black Stop was excluded from the calm bar measurement.
// Measured main 0c98a615 → secondary Stop, 2026-12-28, laptop / phone / phone 200%:
// Whole bar:       .0990 → .0447 / .1456 → .0477 / .1346 → .0408
// Stop pill alone: .5705 → .0572 / .5633 → .0559 / .5270 → .0768
// Status + timer:  .0378 → .0338 / .0602 → .0724 / .0717 → .0889
// Without a dark pill beside them, status and timer stand out more against their
// surrounding ring on phone: newest note 1.09x at 100%, tip card 1.19x at 200%.
// Designer decision pending on these and the laptop isolated Stop-pill 1.11x.

// V4-1 (planner ruling 10:05Z): under V4 the calm tip card is meant to be prominent — it
// holds the hang-up rule — so the calm targets are TWO leads, the tip card and the newest
// note, with no order between them. Each lead is measured in its own view (the tip card
// scrolled to the top; the newest note scrolled into view) and must beat every non-lead
// rival (the older note and the bottom bar) by 1.2x. #347 fixed the pale card (pale olive,
// dark olive edge, bold rule): planner-measured Dec 25 at 1.36x / 1.45x / 1.98x weakest
// lead, so no test.fail. Builder runs confirm.
for (const cell of CELLS) {
  test(`squint listening calm ${cell.name}: tip card and newest note both lead rivals by ${RATIO}x, notes under ${NOTES_MAX}`, async ({ page, pageErrors }) => {
    await openListeningCalm(page, cell);
    const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    // View A: the top of the call, the tip card in the warning space.
    await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>("[data-listening-body]");
      if (body) body.scrollTop = 0;
      const scroller = document.querySelector<HTMLElement>('[data-testid="note-scroll"]');
      if (scroller) scroller.scrollTop = 0;
    });
    await frame();
    const tipPng = await page.screenshot();
    await expectSecondaryCallAction(page, "stop-listening");
    const tipRect = await testIdRect(page, "tip-card");
    const tipW = await loudness(page, tipPng, {
      tipCard: tipRect,
      olderNote: await selectorRect(page, ".note:not(.note-newest)"),
      bottomBar: await testIdRect(page, "listen-bar"),
      stopPill: await testIdRect(page, "stop-listening"),
      statusAndTimer: await bottomBarNoStopRect(page),
      notes: await notesAboveBarRect(page),
    });
    // eslint-disable-next-line no-console
    console.log(`SQUINT_CALM_TIP_${cell.name}`, JSON.stringify(roundWeights(tipW)));
    assertBeatsAll(`calm ${cell.name} tip card`, "tipCard", tipRect, tipW, ["olderNote", "bottomBar", "stopPill"]);
    expect(tipW.notes, `calm ${cell.name}: notes panel under ${NOTES_MAX} — ${JSON.stringify(roundWeights(tipW))}`).toBeLessThan(NOTES_MAX);

    // View B: the newest note scrolled into view (at 200% it sits below the fold).
    await page.locator(".note-newest").scrollIntoViewIfNeeded();
    await frame();
    const png = await page.screenshot();
    const targetRect = await selectorRect(page, ".note-newest");
    const w = await loudness(page, png, {
      newest: targetRect,
      olderNote: await selectorRect(page, ".note:not(.note-newest)"),
      tipCard: await testIdRect(page, "tip-card"),
      bottomBar: await testIdRect(page, "listen-bar"),
      stopPill: await testIdRect(page, "stop-listening"),
      statusAndTimer: await bottomBarNoStopRect(page),
      notes: await notesAboveBarRect(page),
    });
    // eslint-disable-next-line no-console
    console.log(`SQUINT_CALM_${cell.name}`, JSON.stringify(roundWeights(w)));
    // Designer, PR 476: where every note shows whole, so the oldest isn't faded at the top, 1.17x is enough.
    const everyNoteWhole = await page.getByTestId("note-scroll").evaluate((list) => {
      const box = list.getBoundingClientRect();
      return [...list.querySelectorAll('[data-testid="note"]')].every((n) => n.getBoundingClientRect().top >= box.top - 0.5 && n.getBoundingClientRect().bottom <= box.bottom + 0.5);
    });
    // Designer, PR 476: only the laptop cell, and only when every note shows whole.
    const laptopWhole = cell.name === "laptop-100" && everyNoteWhole;
    assertBeatsAll(`calm ${cell.name} newest note`, "newest", targetRect, w, ["olderNote", "bottomBar"], laptopWhole ? { ratios: { olderNote: 1.17 } } : undefined);
    expect(w.notes, `calm ${cell.name}: notes panel under ${NOTES_MAX} — ${JSON.stringify(roundWeights(w))}`).toBeLessThan(NOTES_MAX);
    // Only this comparison is a recorded finding, after all the other checks passed.
    assertLeadOrKnown("calm newest note", cell.name, `calm ${cell.name} newest note`, "newest", targetRect, w, ["stopPill"], { pageErrors });
  });
}

// ---- Screen 4: Be careful ---------------------------------------------------

for (const cell of CELLS) {
  test(`squint careful ${cell.name}: amber card leads rivals by ${RATIO}x, notes under ${NOTES_MAX}`, async ({ page }) => {
    // #317: the notes rival is clipped above the fixed bottom bar (notesAboveBarRect). Before
    // this, phone-200 measured the panel where it runs under the bar, so the exempt black Stop
    // pill scored as "notes" (0.1599 vs the real notes above the bar 0.030-0.080) and the amber
    // card (0.1207) looked quieter than the notes; it already beats them by >=1.5x.
    await openListeningCareful(page, cell);
    const png = await page.screenshot();
    const targetRect = await testIdRect(page, "status-careful");
    const w = await loudness(page, png, {
      careful: targetRect,
      notes: await notesAboveBarRect(page),
      topbar: await testIdRect(page, "top-bar"),
      bottomBar: await bottomBarNoStopRect(page),
    });
    // eslint-disable-next-line no-console
    console.log(`SQUINT_CAREFUL_${cell.name}`, JSON.stringify(roundWeights(w)));
    assertBeatsAll(`careful ${cell.name}`, "careful", targetRect, w, ["notes", "topbar", "bottomBar"]);
    if (w.notes >= 0) {
      expect(w.notes, `careful ${cell.name}: notes under ${NOTES_MAX}`).toBeLessThan(NOTES_MAX);
    }
  });
}

// ---- Screen 5: Listening with STOP card -------------------------------------

for (const cell of CELLS) {
  // V4-4: STOP is the loudest element — the solid red card beats every rival by 1.2x.
  test(`squint stop ${cell.name}: the red STOP card is the loudest element by ${RATIO}x`, async ({ page }) => {
    await openListeningStop(page, cell);
    const png = await page.screenshot();
    const targetRect = await testIdRect(page, "status-stop");
    const w = await loudness(page, png, {
      stopCard: targetRect,
      hungup: await testIdRect(page, "i-hung-up"),
      callSarah: await testIdRect(page, "stop-call"),
      falseAlarm: await testIdRect(page, "false-alarm"),
      notes: await notesAboveBarRect(page),
      pill: await testIdRect(page, "listening-pill"),
      bottomBar: await testIdRect(page, "listen-bar"),
    });
    // eslint-disable-next-line no-console
    console.log(`SQUINT_STOP_${cell.name}`, JSON.stringify(roundWeights(w)));
    // V4-4 (planner ruling 09:47Z): the STOP card's own response buttons (I hung up, Call)
    // are part of the STOP moment and leave the rival set, like the Stop pill did. Every
    // other rival stays at 1.2x.
    assertBeatsAll(`stop ${cell.name}`, "stopCard", targetRect, w, ["falseAlarm", "notes", "pill", "bottomBar"]);
  });
}

// ---- Screen 5b: Listening after hanging up (V4-5) ---------------------------

// V4-5 (planner ruling 10:17Z): the after-call moment is not a warning, and the most
// important thing on it is the next step — the after-call lead is the primary action
// (Open now, or See the summary when held). It must beat every rival by 1.2x.
for (const cell of CELLS) {
  test(`squint after-call ${cell.name}: Open now leads every rival by ${RATIO}x`, async ({ page }) => {
    await openListeningStop(page, cell);
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(700);
    await page.evaluate(() => document.fonts.ready);
    await freezeMotion(page);
    const png = await page.screenshot();
    const targetRect = await testIdRect(page, "after-open");
    const w = await loudness(page, png, {
      open: targetRect,
      stay: await testIdRect(page, "after-stay"),
      after: await testIdRect(page, "after-card"),
      notes: await notesAboveBarRect(page),
      pill: await testIdRect(page, "listening-pill"),
    });
    // eslint-disable-next-line no-console
    console.log(`SQUINT_AFTER_${cell.name}`, JSON.stringify(roundWeights(w)));
    assertBeatsAll(`after ${cell.name}`, "open", targetRect, w, ["stay", "after", "notes", "pill"]);
  });
}

// ---- Screen 6: Saved call /call?id=... --------------------------------------

for (const cell of CELLS) {
  test(`squint saved call ${cell.name}: verdict card leads rivals by ${RATIO}x`, async ({ page }) => {
    await openSavedCall(page, cell);
    const png = await page.screenshot();
    const targetRect = await testIdRect(page, "verdict-card");
    const w = await loudness(page, png, {
      verdict: targetRect,
      meta: await testIdRect(page, "call-facts"),
      notesList: await selectorRect(page, '[data-testid="call-summary"] section:not([data-testid="verdict-card"]) ul'),
      menu: await testIdRect(page, "call-more"),
    });
    // eslint-disable-next-line no-console
    console.log(`SQUINT_SAVED_${cell.name}`, JSON.stringify(roundWeights(w)));
    assertBeatsAll(`saved ${cell.name}`, "verdict", targetRect, w, ["meta", "notesList", "menu"]);
  });
}

// ---- Front page / and start page /welcome -----------------------------------

for (const cell of CELLS) {
  test(`squint front page ${cell.name}: olive Try a sample call leads every rival by ${RATIO}x`, async ({ page, pageErrors }) => {
    await openFrontPage(page, cell);
    const label = `front ${cell.name}`;
    const png = await page.screenshot();
    const targetRect = await testIdRect(page, "welcome-try-sample");
    const w = await loudness(page, png, {
      samplePill: targetRect,
      openApp: await rivalTestId(page, "front-open-app", label),
      topbar: await rivalTestId(page, "top-bar", label),
      headline: await rivalRect(page, '[data-testid="front-page"] h1', label),
    });
    // eslint-disable-next-line no-console
    console.log(`SQUINT_FRONT_${cell.name}`, JSON.stringify(roundWeights(w)));
    assertLeadOrKnown("front page", cell.name, label, "samplePill", targetRect, w, ["openApp", "topbar", "headline"], {
      button: true,
      pageErrors,
    });
  });
}

for (const cell of CELLS) {
  test(`squint start page ${cell.name}: olive Try a sample call leads every rival by ${RATIO}x; headline beats subline`, async ({
    page,
  }) => {
    await openStartPage(page, cell);
    const label = `start ${cell.name}`;
    const png = await page.screenshot();
    const targetRect = await testIdRect(page, "welcome-try-sample");
    const w = await loudness(page, png, {
      samplePill: targetRect,
      realCall: await rivalTestId(page, "welcome-start-real-call", label),
      topbar: await rivalTestId(page, "top-bar", label),
      steps: await rivalRect(page, '[data-testid="welcome-onboarding"] ol', label),
      stopPicture: await rivalTestId(page, "onboarding-capture", label),
      headline: await rivalRect(page, '[data-testid="welcome-onboarding"] h1', label),
      subline: await rivalTestId(page, "onboarding-subline", label),
    });
    // eslint-disable-next-line no-console
    console.log(`SQUINT_START_${cell.name}`, JSON.stringify(roundWeights(w)));
    assertBeatsAll(label, "samplePill", targetRect, w, ["realCall", "topbar", "steps", "stopPicture"], {
      button: true,
    });
    expect(
      w.headline,
      `${label}: headline (${w.headline.toFixed(4)}) must beat subline (${w.subline.toFixed(4)}) by ${RATIO}x`,
    ).toBeGreaterThan(w.subline * RATIO);
  });
}

// ---- Rest of the judge path -------------------------------------------------

async function measureLead(
  page: Page,
  label: string,
  targetName: string,
  targetRect: Rect | null,
  rivals: Record<string, Rect | null>,
  opts?: { button?: boolean; screen?: string; cell?: string; pageErrors?: string[] },
) {
  const png = await page.screenshot();
  const w = await loudness(page, png, { [targetName]: targetRect, ...rivals });
  // eslint-disable-next-line no-console
  console.log(`SQUINT_${label}`, JSON.stringify(roundWeights(w)));
  if (opts?.screen && opts.cell) {
    assertLeadOrKnown(opts.screen, opts.cell, label, targetName, targetRect, w, Object.keys(rivals), opts);
    return;
  }
  assertBeatsAll(label, targetName, targetRect, w, Object.keys(rivals), opts);
}

for (const cell of CELLS) {
  test(`squint microphone ${cell.name}: Allow the microphone leads every rival by ${RATIO}x`, async ({ page }) => {
    await openScreen(page, cell, "allow-microphone", '[data-testid="allow-continue"]');
    const label = `microphone ${cell.name}`;
    await measureLead(
      page,
      label,
      "allow",
      await testIdRect(page, "allow-continue"),
      {
        title: await rivalRect(page, '[data-testid="allow-microphone-screen"] h1', label),
        notice: await rivalTestId(page, "allow-notice", label),
        topbar: await rivalTestId(page, "top-bar", label),
      },
      { button: true },
    );
  });

  test(`squint connecting ${cell.name}: Getting ready to listen leads every rival by ${RATIO}x`, async ({ page, pageErrors }) => {
    await openConnecting(page, cell);
    const label = `connecting ${cell.name}`;
    await measureLead(page, label, "title", await selectorRect(page, "h1.listen-title"), {
      connecting: await rivalTestId(page, "listen-connecting", label),
      bar: await rivalTestId(page, "listen-bar", label),
    }, { screen: "connecting", cell: cell.name, pageErrors });
    await expectSecondaryCallAction(page, "cancel-connecting");
  });

  test(`squint say this first ${cell.name}: the Say this first card leads every rival by ${RATIO}x`, async ({ page, pageErrors }) => {
    await page.setViewportSize({ width: cell.width, height: cell.height });
    await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH, reminder: true });
    await expect(page.getByTestId("recording-reminder")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await freezeMotion(page);
    const label = `say-this ${cell.name}`;
    await measureLead(page, label, "say", await testIdRect(page, "recording-reminder"), {
      title: await rivalRect(page, "h1.listen-title", label),
      bar: await rivalTestId(page, "listen-bar", label),
    }, { screen: "say this first", cell: cell.name, pageErrors });
    await expectSecondaryCallAction(page, "stop-listening");
  });

  test(`squint can't hear ${cell.name}: the quiet card heading leads every rival by ${RATIO}x`, async ({ page, pageErrors }) => {
    await page.setViewportSize({ width: cell.width, height: cell.height });
    await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() =>
      (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"),
    );
    await expect(page.getByTestId("status-quiet")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await freezeMotion(page);
    const label = `quiet ${cell.name}`;
    await measureLead(page, label, "heading", await selectorRect(page, '[data-testid="status-quiet"] h2'), {
      notes: await rivalTestId(page, "notes", label),
      bar: await rivalTestId(page, "listen-bar", label),
    }, { screen: "can't hear", cell: cell.name, pageErrors });
    await expectSecondaryCallAction(page, "stop-listening");
  });

  test(`squint something went wrong ${cell.name}: the problem card heading leads every rival by ${RATIO}x`, async ({ page, pageErrors }, testInfo) => {
    await openScreen(page, cell, "problem?kind=a", '[data-testid="problem-title"]');
    await page.screenshot({ path: testInfo.outputPath(`problem-${cell.name}.png`) });
    const label = `problem ${cell.name}`;
    await measureLead(page, label, "heading", await testIdRect(page, "problem-title"), {
      pageTitle: await rivalRect(page, '[data-testid="problem-page"] h1', label),
      topbar: await rivalTestId(page, "top-bar", label),
    }, { screen: "something went wrong", cell: cell.name, pageErrors });
  });

  test(`squint sample end ${cell.name}: the practice bar leads every rival by ${RATIO}x`, async ({ page }) => {
    await page.setViewportSize({ width: cell.width, height: cell.height });
    await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall({
        id: "squint-sample-end",
        demo: true,
        startTime: "2026-12-20T10:00:00.000Z",
        length: 40,
        title: "Sample call",
        about: ["Kevin called about the account."],
        notes: ["Said he was Kevin."],
        fullText: "Hi, this is Kevin from the phone company.",
        verdict: "stop",
        reasons: [{ quote: "read me the code", why: "That code unlocks your account." }],
        todoStates: {},
        falseAlarm: false,
        hungUp: true,
      });
    });
    await page.goto(`${APP}call?id=squint-sample-end`);
    await waitForHydration(page);
    await expect(page.getByTestId("practice-bar")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("practice-bar")).toContainText("That was a practice call.");
    await page.evaluate(() => document.fonts.ready);
    await freezeMotion(page);
    const label = `sample-end ${cell.name}`;
    await measureLead(page, label, "practice", await testIdRect(page, "practice-bar"), {
      verdict: await rivalTestId(page, "verdict-card", label),
      topbar: await rivalTestId(page, "top-bar", label),
    });
  });

  test(`squint my calls empty ${cell.name}: Start listening leads every rival by ${RATIO}x`, async ({ page }) => {
    await openScreen(page, cell, "my-calls", '[data-testid="my-calls-screen"]');
    const label = `my-calls-empty ${cell.name}`;
    await measureLead(
      page,
      label,
      "start",
      await rivalRect(page, '[data-testid="start-card"] button', label),
      {
        empty: await rivalTestId(page, "call-list-empty", label),
        topbar: await rivalTestId(page, "top-bar", label),
      },
      { button: true },
    );
  });

  test(`squint my calls with calls ${cell.name}: Start listening leads every rival by ${RATIO}x`, async ({ page }) => {
    await page.setViewportSize({ width: cell.width, height: cell.height });
    await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall(call);
    }, SAVED_CALL);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("my-calls-screen")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await freezeMotion(page);
    const label = `my-calls ${cell.name}`;
    await measureLead(
      page,
      label,
      "start",
      await rivalRect(page, '[data-testid="start-card"] button', label),
      {
        list: await rivalTestId(page, "call-list", label),
        topbar: await rivalTestId(page, "top-bar", label),
      },
      { button: true },
    );
  });

  test(`squint helper form ${cell.name}: the title leads every rival by ${RATIO}x`, async ({ page, pageErrors }) => {
    await openScreen(page, cell, "welcome?mode=edit", '[data-testid="helper-form"]');
    const label = `helper ${cell.name}`;
    await measureLead(page, label, "title", await rivalRect(page, "h1", label), {
      form: await rivalTestId(page, "helper-form", label),
      save: await rivalTestId(page, "welcome-save", label),
    }, { screen: "helper form", cell: cell.name, pageErrors });
  });

  test(`squint help ${cell.name}: the first question heading leads every rival by ${RATIO}x`, async ({ page, pageErrors }) => {
    await openScreen(page, cell, "help", '[data-testid="help-screen"]');
    const label = `help ${cell.name}`;
    const phone = cell.width < 900;
    const target = phone ? '[data-testid="help-q-start"]' : '[data-testid="help-article"] h1';
    await expect(page.locator(target)).toBeVisible();
    await measureLead(page, label, "question", await rivalRect(page, target, label), {
      topbar: await rivalTestId(page, "top-bar", label),
      other: phone
        ? await rivalRect(page, '[data-testid="help-screen"] h1', label)
        : await rivalTestId(page, "help-nav", label),
    }, { screen: "help", cell: cell.name, pageErrors });
  });

  test(`squint call not found ${cell.name}: the headline leads every rival by ${RATIO}x`, async ({ page }) => {
    await openScreen(page, cell, "call?id=missing-squint-call", '[data-testid="call-not-found"]');
    const label = `call-not-found ${cell.name}`;
    await measureLead(page, label, "headline", await rivalRect(page, '[data-testid="call-not-found"] h1', label), {
      words: await rivalTestId(page, "call-not-found-words", label),
      topbar: await rivalTestId(page, "top-bar", label),
    });
  });
}

test.describe("page not found squint cells", () => {
  test.use({ allowedConsoleErrors: [/404/] });

  for (const cell of CELLS) {
    test(`squint page not found ${cell.name}: the headline leads every rival by ${RATIO}x`, async ({ page, pageErrors }) => {
      await openScreen(page, cell, "this-page-is-not-here", '[data-testid="not-found"]');
      const label = `not-found ${cell.name}`;
      await measureLead(page, label, "headline", await rivalRect(page, '[data-testid="not-found"] h1', label), {
        go: await rivalTestId(page, "not-found-go", label),
        band: await rivalTestId(page, "not-found-band", label),
      }, { screen: "page not found", cell: cell.name, pageErrors });
    });
  }
});

test("squint missing rival selector fails loudly", async ({ page }) => {
  await openFrontPage(page, CELLS[0]);
  await expect(rivalTestId(page, "rival-that-is-not-on-this-page", "missing rival")).rejects.toThrow(/rival selector missing/);
});

// ---- Sabotage tests: notes-panel restraint (black, red) ---------------------

test("squint sabotage calm: jet-black notes panel fails restraint", async ({ page }) => {
  await openListeningCalm(page, CELLS[0]);
  await page.addStyleTag({
    content:
      '[data-testid="notes"], [data-testid="notes"] * { background: #000000 !important; color: #ffffff !important; border-color: #000000 !important; font-weight: 900 !important; }',
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const w = await loudness(page, await page.screenshot(), { notes: await notesAboveBarRect(page) });
  expect(w.notes, `black-notes sabotage ${JSON.stringify(roundWeights(w))}`).toBeGreaterThanOrEqual(NOTES_MAX);
});

test("squint sabotage calm: solid red notes panel fails restraint", async ({ page }) => {
  await openListeningCalm(page, CELLS[0]);
  await page.addStyleTag({
    content: '[data-testid="notes"], [data-testid="notes"] * { background: #cc0000 !important; color: #ffffff !important; }',
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const w = await loudness(page, await page.screenshot(), { notes: await notesAboveBarRect(page) });
  expect(w.notes, `red-notes sabotage ${JSON.stringify(roundWeights(w))}`).toBeGreaterThanOrEqual(NOTES_MAX);
});

// Negative control for #317: with the notes rival clipped above the bar, a genuinely loud
// notes panel above the bar still fails the amber card's 1.2x lead (the measurement is not
// blind to real notes weight). Phone-100 is the cell where the notes panel shows a real
// area above the bar at 100%; at phone-200 the notes start 2px above the bar (the panel is
// below the fold), so the clipped rival there is an honest sliver, not a loud panel.
test("squint sabotage careful phone-100: a loud notes panel still beats the amber card", async ({ page }) => {
  await openListeningCareful(page, CELLS[1]);
  await page.addStyleTag({
    content:
      '[data-testid="notes"], [data-testid="notes"] * { background: #000000 !important; color: #ffffff !important; font-weight: 900 !important; }',
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const notes = await notesAboveBarRect(page);
  expect(notes, "notes must be visible above the bottom bar").not.toBeNull();
  expect(notes!.h, "the clipped notes region is a real visible area, not a sliver").toBeGreaterThanOrEqual(100);
  const w = await loudness(page, await page.screenshot(), {
    careful: await testIdRect(page, "status-careful"),
    notes,
  });
  expect(w.notes, `loud notes sabotage ${JSON.stringify(roundWeights(w))}`).toBeGreaterThanOrEqual(NOTES_MAX);
  expect(w.careful).toBeLessThanOrEqual(w.notes * RATIO);
});

// ---- Sabotage pairs (hide + white-on-white camouflage) per target -----------

const CAMO_CSS = (sel: string) =>
  `${sel}, ${sel} * { background: #ffffff !important; color: #ffffff !important; border-color: #ffffff !important; box-shadow: none !important; fill: #ffffff !important; stroke: #ffffff !important; }`;

test("squint sabotage front page: hide and white-on-white camouflage fail", async ({ page }) => {
  await openFrontPage(page, CELLS[0]);
  // Camouflage: white-on-white loses to the Open My Call Helper rival (fails 1.2x).
  await page.addStyleTag({ content: CAMO_CSS('[data-testid="welcome-try-sample"]') });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const camo = await loudness(page, await page.screenshot(), {
    samplePill: await testIdRect(page, "welcome-try-sample"),
    openApp: await rivalTestId(page, "front-open-app", "front sabotage"),
  });
  expect(camo.samplePill, `front camo ${JSON.stringify(roundWeights(camo))}`).toBeLessThanOrEqual(camo.openApp * RATIO);

  // Hide: rect disappears and loudness is -1.
  await page.addStyleTag({ content: '[data-testid="welcome-try-sample"] { display: none !important; }' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const hiddenRect = await testIdRect(page, "welcome-try-sample");
  const hidden = await loudness(page, await page.screenshot(), { samplePill: hiddenRect });
  expect(hiddenRect).toBeNull();
  expect(hidden.samplePill).toBeLessThan(0);
});

test("squint sabotage demo: hide and white-on-white camouflage fail", async ({ page }) => {
  await openDemoStart(page, CELLS[0]);
  await page.addStyleTag({ content: CAMO_CSS('[data-testid="demo-start-button"]') });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const titleBlock = unionRect([
    await selectorRect(page, '[data-testid="demo-start-screen"] h1'),
    await selectorRect(page, '[data-testid="demo-start-screen"] > p'),
  ]);
  const camo = await loudness(page, await page.screenshot(), {
    target: await testIdRect(page, "demo-start-button"),
    titleBlock,
    ticks: await selectorRect(page, '[data-testid="demo-start-screen"] ul'),
    volumeHint: await selectorRect(page, '[data-testid="demo-start-screen"] [class*="hint"]'),
    topbar: await testIdRect(page, "top-bar"),
  });
  const loudestRival = Math.max(camo.titleBlock, camo.ticks, camo.volumeHint, camo.topbar);
  expect(camo.target, `demo camo ${JSON.stringify(roundWeights(camo))}`).toBeLessThanOrEqual(loudestRival * RATIO);

  await page.addStyleTag({ content: '[data-testid="demo-start-button"] { display: none !important; }' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const hiddenRect = await testIdRect(page, "demo-start-button");
  const hidden = await loudness(page, await page.screenshot(), { target: hiddenRect });
  expect(hiddenRect).toBeNull();
  expect(hidden.target).toBeLessThan(0);
});

test("squint sabotage calm: hide and white-on-white camouflage newest note fail", async ({ page }) => {
  await openListeningCalm(page, CELLS[0]);
  await page.addStyleTag({ content: CAMO_CSS(".note-newest") });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const camo = await loudness(page, await page.screenshot(), {
    newest: await selectorRect(page, ".note-newest"),
    olderNote: await selectorRect(page, ".note:not(.note-newest)"),
    // V4: the notes are top-anchored, so the newest note's ring includes the bottom bar edge.
    bottomBar: await bottomBarNoStopRect(page),
  });
  const loudestRival = Math.max(camo.olderNote, camo.bottomBar);
  expect(camo.newest, `calm camo ${JSON.stringify(roundWeights(camo))}`).toBeLessThanOrEqual(loudestRival * RATIO);

  await page.addStyleTag({ content: ".note-newest { display: none !important; }" });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const hiddenRect = await selectorRect(page, ".note-newest");
  const hidden = await loudness(page, await page.screenshot(), { newest: hiddenRect });
  expect(hiddenRect).toBeNull();
  expect(hidden.newest).toBeLessThan(0);
});

test("squint sabotage careful: hide and white-on-white camouflage amber card fail", async ({ page }) => {
  await openListeningCareful(page, CELLS[0]);
  await page.addStyleTag({ content: CAMO_CSS('[data-testid="status-careful"]') });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const camo = await loudness(page, await page.screenshot(), {
    careful: await testIdRect(page, "status-careful"),
    notes: await notesAboveBarRect(page),
  });
  expect(camo.careful, `careful camo ${JSON.stringify(roundWeights(camo))}`).toBeLessThanOrEqual(camo.notes * RATIO);

  await page.addStyleTag({ content: '[data-testid="status-careful"] { display: none !important; }' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const hiddenRect = await testIdRect(page, "status-careful");
  const hidden = await loudness(page, await page.screenshot(), { careful: hiddenRect });
  expect(hiddenRect).toBeNull();
  expect(hidden.careful).toBeLessThan(0);
});

test("squint sabotage stop: hiding or washing out the STOP card fails", async ({ page }) => {
  await openListeningStop(page, CELLS[0]);
  // Wash the STOP card out to the page colour: it stops being the loudest element.
  await page.addStyleTag({
    content:
      '[data-testid="status-stop"], [data-testid="status-stop"] * { background: var(--color-page) !important; color: var(--color-page) !important; border-color: var(--color-page) !important; box-shadow: none !important; }',
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const camo = await loudness(page, await page.screenshot(), {
    stopCard: await testIdRect(page, "status-stop"),
    hungup: await testIdRect(page, "i-hung-up"),
    callSarah: await testIdRect(page, "stop-call"),
  });
  const loudestRival = Math.max(camo.hungup, camo.callSarah);
  expect(camo.stopCard, `stop camo ${JSON.stringify(roundWeights(camo))}`).toBeLessThanOrEqual(loudestRival * RATIO);

  await page.addStyleTag({ content: '[data-testid="status-stop"] { display: none !important; }' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const hiddenRect = await testIdRect(page, "status-stop");
  const hidden = await loudness(page, await page.screenshot(), { stopCard: hiddenRect });
  expect(hiddenRect).toBeNull();
  expect(hidden.stopCard).toBeLessThan(0);
});

test("squint sabotage saved call: hide and white-on-white camouflage verdict card fail", async ({ page }) => {
  await openSavedCall(page, CELLS[0]);
  await page.addStyleTag({ content: CAMO_CSS('[data-testid="verdict-card"]') });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const camo = await loudness(page, await page.screenshot(), {
    verdict: await testIdRect(page, "verdict-card"),
    menu: await testIdRect(page, "call-more"),
    notesList: await selectorRect(page, '[data-testid="call-summary"] section:not([data-testid="verdict-card"]) ul'),
  });
  const loudestRival = Math.max(camo.menu, camo.notesList);
  expect(camo.verdict, `saved camo ${JSON.stringify(roundWeights(camo))}`).toBeLessThanOrEqual(loudestRival * RATIO);

  await page.addStyleTag({ content: '[data-testid="verdict-card"] { display: none !important; }' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const hiddenRect = await testIdRect(page, "verdict-card");
  const hidden = await loudness(page, await page.screenshot(), { verdict: hiddenRect });
  expect(hiddenRect).toBeNull();
  expect(hidden.verdict).toBeLessThan(0);
});

async function sabotageHideAndCamo(page: Page, name: string, selector: string, rival: string) {
  await page.addStyleTag({ content: CAMO_CSS(selector) });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const camo = await loudness(page, await page.screenshot(), {
    target: await selectorRect(page, selector),
    rival: await rivalRect(page, rival, `${name} sabotage`),
  });
  expect(camo.target, `${name} camo ${JSON.stringify(roundWeights(camo))}`).toBeLessThanOrEqual(camo.rival * RATIO);

  await page.addStyleTag({ content: `${selector} { display: none !important; }` });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const hiddenRect = await selectorRect(page, selector);
  const hidden = await loudness(page, await page.screenshot(), { target: hiddenRect });
  expect(hiddenRect, `${name} hide`).toBeNull();
  expect(hidden.target).toBeLessThan(0);
}

test("squint sabotage start page: hide and white-on-white camouflage fail", async ({ page }) => {
  await openStartPage(page, CELLS[0]);
  await sabotageHideAndCamo(page, "start", '[data-testid="welcome-try-sample"]', '[data-testid="welcome-start-real-call"]');
});

test("squint sabotage microphone: hide and white-on-white camouflage fail", async ({ page }) => {
  await openScreen(page, CELLS[0], "allow-microphone", '[data-testid="allow-continue"]');
  await sabotageHideAndCamo(page, "microphone", '[data-testid="allow-continue"]', '[data-testid="allow-microphone-screen"] h1');
});

test("squint sabotage connecting: hide and white-on-white camouflage fail", async ({ page }) => {
  await openConnecting(page, CELLS[0]);
  await sabotageHideAndCamo(page, "connecting", "h1.listen-title", '[data-testid="listen-connecting"]');
});

test("squint sabotage say this first: hide and white-on-white camouflage fail", async ({ page }) => {
  await page.setViewportSize({ width: CELLS[0].width, height: CELLS[0].height });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH, reminder: true });
  await expect(page.getByTestId("recording-reminder")).toBeVisible({ timeout: 10_000 });
  await freezeMotion(page);
  await sabotageHideAndCamo(page, "say-this", '[data-testid="recording-reminder"]', "h1.listen-title");
});

test("squint sabotage can't hear: hide and white-on-white camouflage fail", async ({ page }) => {
  await page.setViewportSize({ width: CELLS[0].width, height: CELLS[0].height });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.evaluate(() =>
    (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"),
  );
  const card = page.getByTestId("status-quiet");
  await expect(card).toBeVisible({ timeout: 10_000 });
  await freezeMotion(page);
  // Issue 530: camouflage the card's edge and surrounding text too, so the now-quiet bar isn't compared against artificial ring contrast.
  await page.addStyleTag({ content: CAMO_CSS('[data-testid="status-quiet"]') });
  await expect(card).toBeInViewport();
  await expect(card.getByRole("heading")).toBeInViewport();
  expect(await selectorRect(page, '[data-testid="status-quiet"] h2')).not.toBeNull();
  expect(await testIdRect(page, "listen-bar")).not.toBeNull();
  await sabotageHideAndCamo(page, "quiet", '[data-testid="status-quiet"] h2', '[data-testid="listen-bar"]');
});

test("squint sabotage something went wrong: hide and white-on-white camouflage fail", async ({ page }) => {
  await openScreen(page, CELLS[0], "problem?kind=a", '[data-testid="problem-title"]');
  await sabotageHideAndCamo(page, "problem", '[data-testid="problem-title"]', '[data-testid="problem-page"] h1');
});

test("squint sabotage sample end: hide and white-on-white camouflage fail", async ({ page }) => {
  await page.setViewportSize({ width: CELLS[0].width, height: CELLS[0].height });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall({
      id: "squint-sample-end",
      demo: true,
      startTime: "2026-12-20T10:00:00.000Z",
      length: 40,
      title: "Sample call",
      about: ["Kevin called about the account."],
      notes: ["Said he was Kevin."],
      fullText: "Hi, this is Kevin from the phone company.",
      verdict: "stop",
      reasons: [{ quote: "read me the code", why: "That code unlocks your account." }],
      todoStates: {},
      falseAlarm: false,
      hungUp: true,
    });
  });
  await page.goto(`${APP}call?id=squint-sample-end`);
  await expect(page.getByTestId("practice-bar")).toBeVisible({ timeout: 10_000 });
  await freezeMotion(page);
  await sabotageHideAndCamo(page, "sample-end", '[data-testid="practice-bar"]', '[data-testid="verdict-card"]');
});

test("squint sabotage my calls: hide and white-on-white camouflage fail", async ({ page }) => {
  await openScreen(page, CELLS[0], "my-calls", '[data-testid="start-card"] button');
  await sabotageHideAndCamo(page, "my-calls", '[data-testid="start-card"] button', '[data-testid="call-list-empty"]');
});

test("squint sabotage helper form: hide and white-on-white camouflage fail", async ({ page }) => {
  await openScreen(page, CELLS[0], "welcome?mode=edit", '[data-testid="helper-form"]');
  await sabotageHideAndCamo(page, "helper", "h1", '[data-testid="welcome-save"]');
});

test("squint sabotage help: hide and white-on-white camouflage fail", async ({ page }) => {
  await openScreen(page, CELLS[0], "help", '[data-testid="help-article"] h1');
  await sabotageHideAndCamo(page, "help", '[data-testid="help-article"] h1', '[data-testid="top-bar"]');
});

test.describe("page not found squint", () => {
  test.use({ allowedConsoleErrors: [/404/] });

  test("squint sabotage page not found: hide and white-on-white camouflage fail", async ({ page }) => {
    await openScreen(page, CELLS[0], "this-page-is-not-here", '[data-testid="not-found"] h1');
    await sabotageHideAndCamo(page, "not-found", '[data-testid="not-found"] h1', '[data-testid="not-found-go"]');
  });
});

test("squint sabotage call not found: hide and white-on-white camouflage fail", async ({ page }) => {
  await openScreen(page, CELLS[0], "call?id=missing-squint-call", '[data-testid="call-not-found"] h1');
  await sabotageHideAndCamo(page, "call-not-found", '[data-testid="call-not-found"] h1', '[data-testid="call-not-found-words"]');
});

// Issue 530: larger headings must still fit the narrowest screen in every preview language.
for (const lang of ["en", "fr", "es"] as const) {
  for (const contrast of ["normal", "high"] as const) {
    test(`problem heading fit 320x568 200% ${lang} ${contrast}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await seedSettings(page, { textStep: 4, contrast });
      if (lang !== "en") await previewLang(page, lang);
      for (const kind of ["a", "b", "c", "d", "e"] as const) {
        await page.goto(`${APP}problem?kind=${kind}`);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        const card = page.getByTestId(`problem-${kind}`);
        await expect(card).toBeVisible();
        await expect(page.getByTestId("problem-title")).toHaveCSS("font-size", "40px");
        expect(await midWordBreaks(page), `${kind}: words stay whole`).toEqual([]);
        const clipped = await page.getByTestId("problem-page").evaluate((root) => {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          const clipped: string[] = [];
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!node.textContent?.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            if ([...range.getClientRects()].some((r) => r.left < 0 || r.right > innerWidth + 1)) {
              clipped.push(node.textContent);
            }
          }
          return clipped;
        });
        expect(clipped, `${kind}: no text clipped sideways`).toEqual([]);
        for (const action of await page.getByTestId("problem-page").locator("button, a").all()) {
          if (!(await action.isVisible()) || await action.getAttribute("data-testid") === null) continue;
          await action.scrollIntoViewIfNeeded();
          await expect(action).toBeInViewport({ ratio: 0.99 });
        }
      }
    });
  }
}
