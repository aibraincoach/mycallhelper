import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "../tests/listening-script";

const OUT = path.resolve(__dirname, "../proof/design-port/wave-4-6");
const CANVAS_PORT = process.env.MCH_CANVAS_PORT ?? "3199";

const SURFACES = [
  { tag: "1180x820", width: 1180, height: 820, prefix: "PadL" },
  { tag: "820x1180", width: 820, height: 1180, prefix: "PadP" },
  { tag: "1366x768", width: 1366, height: 768, prefix: "Lap" },
  { tag: "360x780", width: 360, height: 780, prefix: "Phone" },
] as const;

const STEPS = [
  { tag: "100", textStep: 0, xl: "" },
  { tag: "200", textStep: 4, xl: "XL" },
] as const;

/** Canvas has Listen (calm chrome) and Stop artboards; careful uses Listen as shell reference. */
const STATES = [
  { name: "calm", lines: 1, board: "Listen", testId: "status-ok" },
  { name: "careful", lines: 2, board: "Listen", testId: "status-careful" },
  { name: "stop", lines: 5, board: "Stop", testId: "status-stop" },
] as const;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  fs.mkdirSync(OUT, { recursive: true });
});

for (const surface of SURFACES) {
  for (const step of STEPS) {
    for (const state of STATES) {
      const id = `${surface.tag}-${state.name}-${step.tag}`;
      test(`side-by-side ${id}`, async ({ page, context }) => {
        const artboardName = `${surface.prefix}${state.board}${step.xl}.dc.html`;
        const artboardUrl = `http://127.0.0.1:${CANVAS_PORT}/${artboardName}`;

        await page.setViewportSize({ width: surface.width, height: surface.height });
        await page.addInitScript((s) => {
          window.localStorage.setItem("mch.settings", JSON.stringify({ textStep: s, contrast: "normal" }));
          window.localStorage.setItem("mch.firstVisitDone", "1");
        }, step.textStep);

        await routeChecks(page, sampleReply);
        await openScripted(page, { helper: SARAH });
        for (const line of SAMPLE_LINES.slice(0, state.lines)) await say(page, line);
        if (state.name === "calm") {
          const said = page.getByRole("button", { name: "I said it" });
          if (await said.isVisible()) await said.click();
        }
        await expect(page.getByTestId(state.testId)).toBeVisible({ timeout: 15_000 });

        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.waitForTimeout(400);

        const appPath = path.join(OUT, `app-listening-${id}.png`);
        await page.screenshot({ path: appPath, fullPage: false });

        const artboard = await context.newPage();
        await artboard.setViewportSize({ width: surface.width, height: surface.height });
        await artboard.goto(artboardUrl, { waitUntil: "networkidle" });
        await artboard.waitForTimeout(500);
        const artPath = path.join(OUT, `artboard-listening-${id}.png`);
        await artboard.screenshot({ path: artPath, fullPage: false });
        await artboard.close();

        const sidePath = path.join(OUT, `side-by-side-listening-${id}.png`);
        await stitchSideBySide(artPath, appPath, sidePath);
      });
    }
  }
}

async function stitchSideBySide(left: string, right: string, out: string): Promise<void> {
  const { spawnSync } = await import("node:child_process");
  const py = `import sys
from PIL import Image
a,b=Image.open(sys.argv[1]),Image.open(sys.argv[2])
h=max(a.height,b.height)
def pad(im):
    if im.height==h: return im
    c=Image.new('RGB',(im.width,h),(247,246,242))
    c.paste(im,(0,0))
    return c
a,b=pad(a),pad(b)
w=a.width+b.width
o=Image.new('RGB',(w,h),(255,255,255))
o.paste(a,(0,0))
o.paste(b,(a.width,0))
o.save(sys.argv[3])`;
  const r = spawnSync("python3", ["-c", py, left, right, out], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr || "stitch failed");
}