import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

// Slice 15 (#71) regression guard: colour values live in app/globals.css only.
// Any hex colour (3, 4, 6 or 8 digits) or rgb()/rgba()/hsl()/hsla() in a CSS or
// TSX file under app/ or components/ fails this test. Use a var(--token) from
// globals.css instead; add a new token there if none fits.

const ROOT = path.resolve(__dirname, "..");
const DIRS = ["app", "components"];

// Files allowed to hold colour literals, each with its reason. Growing this
// list needs a planner or PM note in the PR.
const ALLOW_LIST: Record<string, string> = {
  "app/globals.css": "the single source of colour tokens; values are defined here",
  "app/v5-legacy.css": "moved old styles, deleted in step 6",
};

const LITERAL = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})\b|\b(?:rgba?|hsla?)\s*\(/gi;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(css|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function findColourLiterals(): string[] {
  const hits: string[] = [];
  for (const dir of DIRS)
    for (const file of walk(path.join(ROOT, dir))) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      if (ALLOW_LIST[rel]) continue;
      fs.readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          for (const m of line.matchAll(LITERAL)) {
            // In TSX, "#abc" can be a URL fragment such as href="#main"; only
            // flag fragments that are not part of an href or id reference.
            if (/(href|xlinkHref|id)=["'{][^"']*$/.test(line.slice(0, m.index))) continue;
            hits.push(`${rel}:${i + 1}: ${m[0]}  ${line.trim()}`);
          }
        });
    }
  return hits;
}

test("no colour literals outside app/globals.css", () => {
  expect(findColourLiterals(), "use a var(--token) from app/globals.css").toEqual([]);
});

test("the guard catches every literal form", () => {
  const samples = ["#abc", "#abcd", "#aabbcc", "#aabbccdd", "rgb(0 0 0)", "rgba(0,0,0,.5)", "hsl(0 0% 0%)", "hsla(0,0%,0%,1)"];
  for (const s of samples) expect(`color: ${s};`.match(LITERAL), s).not.toBeNull();
  for (const s of ["var(--color-brand)", "currentColor", "transparent", "#main-content-id-x"]) expect(`color: ${s};`.match(LITERAL), s).toBeNull();
});
