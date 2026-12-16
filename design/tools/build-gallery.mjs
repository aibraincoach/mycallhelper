// Builds the launch gallery images (#13) at 1270×760.
//
//   node design/tools/build-gallery.mjs   (needs the repo's Playwright)
//
// 1. Captures listening-screen panels from the measured mockups
//    (design/mockups/*.html) into design/launch/gallery/src/. The sample
//    call's real carrier name is swapped for "the phone company" so no real
//    brand appears in public images.
// 2. Renders each <section class="slide"> of design/launch/gallery/slides.html
//    to design/launch/gallery/NN-name.png (1270×760, the size Product Hunt
//    recommends) and NN-name@2x.png (2540×1520, same ratio, sharper).
//
// When the deployed app (#2) and the sample call (#23) exist, replace the
// files in src/ with real screenshots of the same states and re-run step 2
// with --slides-only. See design/launch/README.md, "Gallery".

import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(new URL("../../package.json", import.meta.url));
const { chromium } = require("playwright");

const mockups = fileURLToPath(new URL("../mockups/", import.meta.url));
const gallery = fileURLToPath(new URL("../launch/gallery/", import.meta.url));
const slidesOnly = process.argv.includes("--slides-only");

const CAPTURES = [
  ["ipad-landscape-1180x820.html", "ipad-landscape-ok-100-off", "ipad-calm.png"],
  ["ipad-landscape-1180x820.html", "ipad-landscape-careful-100-off", "ipad-careful.png"],
  ["ipad-landscape-1180x820.html", "ipad-landscape-stop-100-off", "ipad-stop.png"],
  ["ipad-landscape-1180x820.html", "ipad-landscape-stop-200-on", "ipad-stop-200-contrast.png"],
  ["phone-360x780.html", "phone-stop-200-off", "phone-stop-200.png"],
];

const browser = await chromium.launch();

if (!slidesOnly) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  for (const [file, id, out] of CAPTURES) {
    await page.goto(`file://${mockups}${file}`);
    await page.waitForLoadState("load");
    await page.evaluate(() => {
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode()); ) {
        n.nodeValue = n.nodeValue.replace("Kevin from Public Mobile billing", "Kevin from the phone company's billing");
      }
    });
    await page.waitForTimeout(200);
    const el = await page.$(`#${id} .device, #${id}`);
    await el.screenshot({ path: `${gallery}src/${out}` });
    console.log(`captured src/${out}`);
  }
  await page.close();
}

for (const scale of [1, 2]) {
  const page = await browser.newPage({ viewport: { width: 1270, height: 760 }, deviceScaleFactor: scale });
  await page.goto(`file://${gallery}slides.html`);
  await page.waitForLoadState("load");
  await page.evaluate(() => document.fonts.ready);
  const slides = await page.$$("section.slide");
  for (const s of slides) {
    const name = await s.getAttribute("data-file");
    const box = await s.boundingBox();
    if (Math.round(box.width) !== 1270 || Math.round(box.height) !== 760) throw new Error(`${name} is ${box.width}×${box.height}`);
    const over = await s.evaluate((el) => [...el.querySelectorAll("*")].filter((c) => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).overflow === "hidden" && !c.classList.contains("crop")).map((c) => c.className));
    if (over.length) console.warn(`  ${name}: clipped ${over.join(", ")}`);
    const path = `${gallery}${name}${scale === 2 ? "@2x" : ""}.png`;
    await s.screenshot({ path });
    console.log(`wrote ${name}${scale === 2 ? "@2x" : ""}.png`);
  }
  await page.close();
}
await browser.close();
