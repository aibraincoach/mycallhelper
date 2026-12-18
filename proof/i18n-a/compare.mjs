// Slice 49 phase (a): compare two capture runs (before and after the dictionary move).
// Usage: node proof/i18n-a/compare.mjs <beforeDir> <afterDir>
// PNGs: byte-for-byte first; a pair whose bytes differ is decoded (zlib, no
// packages) and compared pixel by pixel. Texts: exact string compare.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const [before, after] = process.argv.slice(2);
if (!before || !after) {
  console.error("usage: node compare.mjs <beforeDir> <afterDir>");
  process.exit(2);
}

/** Decode an 8-bit RGB or RGBA, non-interlaced PNG (what Playwright writes). */
function decode(buf) {
  let pos = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const colorType = data[9];
      if (data[8] !== 8 || data[12] !== 0) throw new Error("unsupported PNG");
      channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
      if (!channels) throw new Error(`unsupported color type ${colorType}`);
    } else if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? out[y * stride + x - channels] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? out[(y - 1) * stride + x - channels] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 0xff;
    }
  }
  return { width, height, channels, data: out };
}

function pixelDiff(a, b) {
  const A = decode(a);
  const B = decode(b);
  if (A.width !== B.width || A.height !== B.height) return { sizeChanged: `${A.width}x${A.height} -> ${B.width}x${B.height}` };
  let diff = 0;
  const box = { x0: Infinity, y0: Infinity, x1: -1, y1: -1 };
  for (let i = 0; i < A.width * A.height; i += 1) {
    for (let ch = 0; ch < Math.min(A.channels, B.channels); ch += 1) {
      if (A.data[i * A.channels + ch] !== B.data[i * B.channels + ch]) {
        diff += 1;
        const x = i % A.width;
        const y = Math.floor(i / A.width);
        box.x0 = Math.min(box.x0, x);
        box.y0 = Math.min(box.y0, y);
        box.x1 = Math.max(box.x1, x);
        box.y1 = Math.max(box.y1, y);
        break;
      }
    }
  }
  return diff ? { diff, box } : { diff };
}

const names = fs.readdirSync(before).filter((n) => n.endsWith(".png") || n.endsWith(".txt")).sort();
const missing = names.filter((n) => !fs.existsSync(path.join(after, n)));
const extra = fs.readdirSync(after).filter((n) => !names.includes(n));
const result = { png: { total: 0, bytesIdentical: 0, pixelIdentical: 0, different: [] }, txt: { total: 0, identical: 0, different: [] }, missing, extra };

for (const name of names) {
  if (missing.includes(name)) continue;
  const a = fs.readFileSync(path.join(before, name));
  const b = fs.readFileSync(path.join(after, name));
  if (name.endsWith(".png")) {
    result.png.total += 1;
    if (a.equals(b)) {
      result.png.bytesIdentical += 1;
      result.png.pixelIdentical += 1;
      continue;
    }
    const d = pixelDiff(a, b);
    if (d.diff === 0) result.png.pixelIdentical += 1;
    else result.png.different.push({ name, ...d });
  } else {
    result.txt.total += 1;
    if (a.equals(b)) result.txt.identical += 1;
    else result.txt.different.push(name);
  }
}

console.log(JSON.stringify(result, null, 2));
process.exit(result.png.different.length || result.txt.different.length || missing.length ? 1 : 0);
