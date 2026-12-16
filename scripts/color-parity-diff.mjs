// Slice 15 (#71): compares two COLOR_PARITY_DIR capture directories pixel for pixel.
// Usage: node scripts/color-parity-diff.mjs <before-dir> <after-dir>
// Identical bytes are identical pixels. Any other pair is decoded (Playwright's
// bundled pngjs) and its differing pixel count and bounding box are reported.
// Exit code 1 if any pair is missing, a different size, or has a differing pixel.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PNG } = require("playwright-core/lib/utilsBundle");

const [before, after] = process.argv.slice(2);
if (!before || !after) throw new Error("usage: node scripts/color-parity-diff.mjs <before> <after>");
const list = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith(".png")).sort();
const names = list(before);
const afterNames = list(after);
let bad = 0;
const lines = [];
for (const n of [...new Set([...names, ...afterNames])].sort()) {
  const a = path.join(before, n);
  const b = path.join(after, n);
  if (!fs.existsSync(a) || !fs.existsSync(b)) {
    lines.push(`MISSING\t${n}`);
    bad++;
    continue;
  }
  const ab = fs.readFileSync(a);
  const bb = fs.readFileSync(b);
  if (ab.equals(bb)) {
    lines.push(`SAME\t${n}`);
    continue;
  }
  const pa = PNG.sync.read(ab);
  const pb = PNG.sync.read(bb);
  if (pa.width !== pb.width || pa.height !== pb.height) {
    lines.push(`SIZE\t${n}\t${pa.width}x${pa.height} vs ${pb.width}x${pb.height}`);
    bad++;
    continue;
  }
  let count = 0;
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < pa.height; y++)
    for (let x = 0; x < pa.width; x++) {
      const i = (y * pa.width + x) * 4;
      if (pa.data[i] !== pb.data[i] || pa.data[i + 1] !== pb.data[i + 1] || pa.data[i + 2] !== pb.data[i + 2] || pa.data[i + 3] !== pb.data[i + 3]) {
        count++;
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }
  if (count === 0) lines.push(`SAME\t${n}\t(pixels identical, encoding differs)`);
  else {
    lines.push(`DIFF\t${n}\t${count} px in box ${x0},${y0}-${x1},${y1}`);
    bad++;
  }
}
lines.push(`# ${names.length} before, ${afterNames.length} after, ${bad} not pixel-identical`);
console.log(lines.join("\n"));
process.exit(bad ? 1 : 0);
