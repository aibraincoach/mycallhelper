// Exports icon-512/180/32.png from icon.svg (opaque white, black mark) and
// prints the farthest dark pixel from the centre of the 512, which must stay
// inside the maskable safe circle (radius 204.8).
//
//   node design/tools/export-icons.mjs   (needs the repo's Playwright)

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../package.json", import.meta.url));
const { chromium } = require("playwright");

const iconDir = fileURLToPath(new URL("../icon", import.meta.url));
const svg = readFileSync(`${iconDir}/icon.svg`, "utf8");

const browser = await chromium.launch();

// Export from icon.svg itself: opaque white, black mark, full-bleed square.
for (const size of [512, 180, 32]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<!doctype html><html><head><style>
    html,body{margin:0;padding:0;width:${size}px;height:${size}px;background:#ffffff;overflow:hidden;color:#000000}
    svg{display:block;width:${size}px;height:${size}px}
  </style></head><body>${svg}</body></html>`);
  await page.screenshot({ path: `${iconDir}/icon-${size}.png`, omitBackground: false });
  await page.close();
}

// Measure the exported 512: farthest dark pixel from the centre.
const page = await browser.newPage();
const b64 = readFileSync(`${iconDir}/icon-512.png`).toString("base64");
const result = await page.evaluate(async (data) => {
  const img = new Image();
  img.src = `data:image/png;base64,${data}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const { data: px } = ctx.getImageData(0, 0, img.width, img.height);
  const c = img.width / 2;
  let max = 0;
  let opaque = true;
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      const i = (y * img.width + x) * 4;
      if (px[i + 3] !== 255) opaque = false;
      // "dark" = any ink: below mid-grey
      if (px[i] < 128) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (d > max) max = d;
      }
    }
  }
  return { width: img.width, height: img.height, farthestDarkPx: Math.round(max * 10) / 10, safeRadius: img.width * 0.4, opaque };
}, b64);
console.log(JSON.stringify(result));
await browser.close();
