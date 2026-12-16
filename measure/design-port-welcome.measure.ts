import fs from "node:fs";
import path from "node:path";
import { test } from "@playwright/test";
import { APP } from "../tests/helpers";

const OUT = path.resolve(__dirname, "../proof/design-port/wave-1");
const CANVAS_PORT = process.env.MCH_CANVAS_PORT ?? "3199";
const ARTBOARD_URL = `http://127.0.0.1:${CANVAS_PORT}/Welcome.dc.html`;

type Case = { tag: string; width: number; height: number; textStep: number };

const CASES: Case[] = [
  { tag: "1280-100", width: 1280, height: 960, textStep: 0 },
  { tag: "1280-200", width: 1280, height: 960, textStep: 4 },
  { tag: "360-100", width: 360, height: 780, textStep: 0 },
  { tag: "360-200", width: 360, height: 780, textStep: 4 },
];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  fs.mkdirSync(OUT, { recursive: true });
});

for (const c of CASES) {
  test(`capture ${c.tag}`, async ({ page, context }) => {
    await page.setViewportSize({ width: c.width, height: c.height });

    const artboardPath =
      c.width <= 360 ? `http://127.0.0.1:${CANVAS_PORT}/WelcomePhone.dc.html` : ARTBOARD_URL;

    const artboard = await context.newPage();
    await artboard.setViewportSize({ width: c.width, height: c.height });
    await artboard.goto(artboardPath, { waitUntil: "networkidle" });
    await artboard.waitForTimeout(500);
    const artPath = path.join(OUT, `artboard-welcome-${c.tag}.png`);
    await artboard.screenshot({ path: artPath, fullPage: true });
    await artboard.close();

    await page.addInitScript((step) => {
      window.localStorage.setItem("mch.settings", JSON.stringify({ textStep: step, contrast: "normal" }));
    }, c.textStep);
    await page.goto(`${APP}welcome`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { level: 1 }).waitFor();
    await page.waitForTimeout(300);
    const appPath = path.join(OUT, `app-welcome-${c.tag}.png`);
    await page.screenshot({ path: appPath, fullPage: true });

    const sidePath = path.join(OUT, `side-by-side-welcome-${c.tag}.png`);
    await stitchSideBySide(artPath, appPath, sidePath);
  });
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