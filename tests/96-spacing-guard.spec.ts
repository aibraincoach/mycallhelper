import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

// Issue 233 (Arshan pass A): spacing comes from the --space-* scale in
// app/globals.css (4, 8, 12, 16, 24, 32), never a raw off-scale px value.
// Any padding, margin or gap declaration in a CSS file under app/ or
// components/ with a raw px value outside the scale fails this test. Use a
// var(--space-N) instead. 0 and 1px (hairline) are allowed, and values that
// mix tokens with calc()/min()/max()/clamp()/env() are left alone.

const ROOT = path.resolve(__dirname, "..");
const DIRS = ["app", "components"];
const SCALE = new Set([0, 1, 4, 8, 12, 16, 24, 32]);

const SPACING =
  /^\s*(padding|margin|gap|row-gap|column-gap|padding-(?:top|right|bottom|left|inline|block)|margin-(?:top|right|bottom|left|inline|block))\s*:\s*([^;]+);/;
const FUNCTIONS = /(?:calc|min|max|clamp|env)\(/;
const PX = /(?<![\w-])(\d+(?:\.\d+)?)px/g;

/** Off-scale raw px values in one declaration value, or [] when the declaration is fine. */
export function offScaleSpacing(prop: string, value: string): string[] {
  if (!/^(padding|margin|gap)/.test(prop)) return [];
  const cleaned = value.replace(/var\([^)]*\)/g, "");
  if (FUNCTIONS.test(cleaned)) return [];
  const bad: string[] = [];
  for (const m of cleaned.matchAll(PX)) if (!SCALE.has(Number(m[1]))) bad.push(m[0]);
  return bad;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".css")) out.push(full);
  }
  return out;
}

/**
 * Files exempt from the spacing scale. app/welcome/front.module.css is the verbatim
 * restore of the owner's original page (#320), owner order, no changes without a later
 * written order: its 21 off-scale values stay exactly as the original site had them.
 */
const EXEMPT = new Set(["app/welcome/front.module.css"]);

// Issue 463, designer (Dec 26): the two-line labels must fit at large text.
// These named exceptions are limited to their exact selectors and declarations.
const NAMED_EXCEPTIONS = [
  {
    file: "app/listening/listening-artboard.css",
    selector: ".v4-pill {",
    declarations: ["padding-top: 2px", "padding-bottom: 2px"],
    // The small vertical insets leave room for the Listening pill's two-line label.
  },
  {
    file: "components/TopBar.module.css",
    selector: ".barListening .stop {",
    declarations: ["padding-top: 2px", "padding-bottom: 2px"],
    // The small vertical insets leave room for the Stop button's two-line label.
  },
  {
    file: "app/listening/listening-artboard.css",
    selector: ".v4-pill {",
    media: "@media (max-width: 380px) {",
    declarations: ["gap: 6px", "padding-left: 10px", "padding-right: 10px"],
    // On narrow phones, the compact gap and side insets leave room for the full label.
  },
];

function namedException(file: string, lines: string[], at: number, prop: string, value: string): boolean {
  const start = lines.slice(0, at).findLastIndex((line) => line.trimEnd().endsWith("{"));
  const selector = lines[start]?.trim();
  const media = lines.slice(0, start).findLast((line) => line.trim().length > 0)?.trim();
  const declaration = `${prop}: ${value.trim()}`;
  return NAMED_EXCEPTIONS.some((exception) =>
    exception.file === file &&
    exception.selector === selector &&
    (exception.media === undefined || exception.media === media) &&
    exception.declarations.includes(declaration),
  );
}

function findOffScale(): string[] {
  const hits: string[] = [];
  for (const dir of DIRS)
    for (const file of walk(path.join(ROOT, dir))) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      if (EXEMPT.has(rel)) continue;
      const lines = fs.readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => {
        const m = line.match(SPACING);
        if (!m) return;
        const bad = offScaleSpacing(m[1], m[2]);
        if (bad.length && !namedException(rel, lines, i, m[1], m[2])) {
          hits.push(`${rel}:${i + 1}: ${bad.join(" ")}  ${line.trim()}`);
        }
      });
    }
  return hits;
}

test("no off-scale raw px in padding, margin or gap outside the --space-* scale", () => {
  expect(findOffScale(), "use a var(--space-N) from app/globals.css").toEqual([]);
});

test("the guard catches off-scale spacing and allows the scale, hairlines and functions", () => {
  for (const [prop, value] of [
    ["gap", "10px"],
    ["padding", "20px 22px"],
    ["margin", "0 0 14px"],
    ["padding-left", "26px"],
    ["margin-top", "2px"],
    ["padding-bottom", "48px"],
  ])
    expect(offScaleSpacing(prop, value), `${prop}: ${value}`).not.toEqual([]);
  for (const [prop, value] of [
    ["gap", "var(--space-4)"],
    ["padding", "0 var(--space-4)"],
    ["margin", "0"],
    ["margin", "-1px"],
    ["padding", "1px"],
    ["padding", "16px 32px 48px calc(12px + env(safe-area-inset-bottom, 0px))"],
    ["padding", "0 calc(14px - var(--pill-edge))"],
    ["padding-bottom", "var(--welcome-dock-h, 0px)"],
    ["margin", "max(0px, calc((1lh - 28px) / 2)) 0 0"],
    ["border-radius", "10px"],
  ])
    expect(offScaleSpacing(prop, value), `${prop}: ${value}`).toEqual([]);
});


test("named two-line-label exceptions are restricted to the authorized rules", () => {
  const file = "app/listening/listening-artboard.css";
  const narrow = ["@media (max-width: 380px) {", ".v4-pill {", "gap: 6px;"];
  expect(namedException(file, narrow, 2, "gap", "6px")).toBe(true);
  expect(namedException(file, narrow, 2, "gap", "10px")).toBe(false);
  expect(namedException(file, [".v4-pill {", "gap: 6px;"], 1, "gap", "6px")).toBe(false);
  expect(namedException(file, ["@media (max-width: 381px) {", ".v4-pill {", "gap: 6px;"], 2, "gap", "6px")).toBe(false);
  expect(namedException(file, [".bar-status-off {", "gap: 6px;"], 1, "gap", "6px")).toBe(false);
  expect(namedException("components/TopBar.module.css", [".barListening .stop {", "padding-top: 2px;"], 1, "padding-top", "2px")).toBe(true);
  expect(namedException("components/TopBar.module.css", [".other {", "padding-top: 2px;"], 1, "padding-top", "2px")).toBe(false);
});
