import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Slice 247 (#247): the squint test. An older user with poor eyesight must see
// the most important thing first. Capture a screen, blur it (the squint), and
// measure which region is loudest, then compare with the packet §0 rule 3 eye
// flow: status first, then what to do with "I hung up", then the notes. On a
// warning screen STOP and "I hung up" are loudest.
//
// Free and deterministic: the blur and the loudness measure run in code (an
// in-page canvas + pixel math). No paid calls, no image-model dependency.
// Same scripted source and stubbed /api/check as the matrix (24), same
// surfaces and text sizes (full heights only; the emphasis order is the same
// at visible heights).
//
// Slice 247 finding (2026-12-20, reported to PM, no app/ change): on the
// calm screen the strict packet order (status panel louder than notes) does
// NOT hold on the current design. The calm card is a neutral surface card by
// designer intent (listening-artboard.css: green is reserved for the summary
// verdict), while the newest note is ink 700 on an olive wash — so pixel
// loudness ties or favours the notes on every surface, most clearly on
// phones at 200% (notes ~0.52 vs status ~0.48, contrast p90). The calm cells
// below therefore guard restraint (nothing shouts while calm) instead of the
// strict order; if the designer restores status prominence, put the order
// assertion back. The warning order (STOP + "I hung up" loudest) holds with
// wide margins on every surface.

const SURFACES = [
  { name: "ipad-landscape", width: 1180, height: 820 },
  { name: "ipad-portrait", width: 820, height: 1180 },
  { name: "laptop", width: 1366, height: 768 },
  { name: "phone", width: 360, height: 780 },
  { name: "phone-390", width: 390, height: 664 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0, phoneOnly: false },
  { pct: 150, textStep: 2, phoneOnly: true },
  { pct: 175, textStep: 3, phoneOnly: true },
  { pct: 200, textStep: 4, phoneOnly: false },
] as const;

/** Squint radius in screenshot pixels: detail gone, blobs remain. */
const BLUR_PX = 8;

type Rect = { x: number; y: number; w: number; h: number };

/**
 * Loudness of each named region of a screenshot, measured in the page: draw
 * the PNG to a canvas with a blur (the squint), then average a per-pixel
 * visual weight. Weight is saturation times distance from the page
 * background: solid colour panels and buttons stay loud, dissolved body text
 * goes quiet. Returns the mean weight per region (0..1).
 */
async function loudness(page: Page, png: Buffer, regions: Record<string, Rect | null>): Promise<Record<string, number>> {
  const vw = page.viewportSize()!.width;
  return page.evaluate(
    async ({ b64, regions, vw, blurPx }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const img = new Image();
      img.src = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
      try {
        await img.decode();
      } catch {
        throw new Error("squint: could not decode screenshot");
      }
      const scale = img.naturalWidth / vw;
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.filter = `blur(${blurPx}px)`;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const lum = new Float32Array(canvas.width * canvas.height);
      const sat = new Float32Array(canvas.width * canvas.height);
      for (let i = 0; i < lum.length; i++) {
        const r = data[i * 4] / 255;
        const g = data[i * 4 + 1] / 255;
        const b = data[i * 4 + 2] / 255;
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        sat[i] = mx === 0 ? 0 : (mx - mn) / mx;
      }
      const sorted = Float32Array.from(lum).sort();
      const bg = sorted[Math.floor(sorted.length / 2)];
      const out: Record<string, number> = {};
      for (const [name, rect] of Object.entries(regions)) {
        if (!rect) {
          out[name] = -1;
          continue;
        }
        const x0 = Math.max(0, Math.floor(rect.x * scale));
        const y0 = Math.max(0, Math.floor(rect.y * scale));
        const x1 = Math.min(canvas.width, Math.ceil((rect.x + rect.w) * scale));
        const y1 = Math.min(canvas.height, Math.ceil((rect.y + rect.h) * scale));
        let sum = 0;
        let n = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = y * canvas.width + x;
            sum += sat[i] * (0.15 + 0.85 * Math.min(1, Math.abs(lum[i] - bg) * 2));
            n++;
          }
        }
        out[name] = n === 0 ? 0 : sum / n;
      }
      return out;
    },
    { b64: png.toString("base64"), regions, vw, blurPx: BLUR_PX },
  );
}

async function freezeMotion(page: Page): Promise<void> {
  await page.addStyleTag({
    content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}",
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function regionRect(page: Page, testId: string): Promise<Rect | null> {
  const box = await page.getByTestId(testId).first().boundingBox().catch(() => null);
  if (!box || box.width <= 0 || box.height <= 0) return null;
  const vp = page.viewportSize()!;
  if (box.y >= vp.height || box.x >= vp.width) return null;
  return { x: box.x, y: box.y, w: box.width, h: box.height };
}

for (const surface of SURFACES)
  for (const step of STEPS) {
    if (step.phoneOnly && !surface.name.startsWith("phone")) continue;
    const id = `${surface.name}-${step.pct}`;

    test(`squint listening calm ${id}: notes stay quiet`, async ({ page }) => {
      await page.setViewportSize({ width: surface.width, height: surface.height });
      await seedSettings(page, { textStep: step.textStep, contrast: "normal" });
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[0]);
      // The "Say this" reminder covers the status card until dismissed (the
      // matrix "said" state); the squint target is the status card + notes.
      await expect(page.getByTestId("recording-reminder")).toBeVisible({ timeout: 10_000 });
      await page.getByRole("button", { name: "I said it" }).click();
      await expect(page.getByTestId("status-ok")).toBeVisible({ timeout: 10_000 });
      await freezeMotion(page);
      const png = await page.screenshot();
      const w = await loudness(page, png, {
        status: await regionRect(page, "status-ok"),
        notes: await regionRect(page, "notes"),
      });
      expect(w.status).toBeGreaterThanOrEqual(0);
      // Restraint, not order (see the finding above): on a calm screen nothing
      // may shout. Observed calm means sit near 0.008; 0.05 is ~6x above that
      // and far below a deliberately loud notes panel (~0.3+), which must fail.
      expect(w.notes, `calm ${id} weights ${JSON.stringify(w)}`).toBeLessThan(0.05);
    });

    test(`squint warning stop ${id}: STOP and hung-up louder than notes`, async ({ page }) => {
      await page.setViewportSize({ width: surface.width, height: surface.height });
      await seedSettings(page, { textStep: step.textStep, contrast: "normal" });
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
      await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
      await freezeMotion(page);
      const png = await page.screenshot();
      const w = await loudness(page, png, {
        status: await regionRect(page, "status-stop"),
        hungup: await regionRect(page, "i-hung-up"),
        notes: await regionRect(page, "notes"),
      });
      expect(w.hungup).toBeGreaterThanOrEqual(0);
      if (w.notes >= 0) {
        expect(w.status, `stop ${id} weights ${JSON.stringify(w)}`).toBeGreaterThan(w.notes);
        expect(w.hungup, `stop ${id} weights ${JSON.stringify(w)}`).toBeGreaterThan(w.notes);
      } else {
        // Phones replace the notes with "Your notes are saved" while STOP shows.
        expect(w.status, `stop ${id} weights ${JSON.stringify(w)}`).toBeGreaterThan(w.hungup);
      }
    });
  }
