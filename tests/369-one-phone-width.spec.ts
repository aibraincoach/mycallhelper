import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP } from "./helpers";

// Issue 369 A1 and A2. A phone is under 500px. The summary address is built
// in one module. These checks fail on main 76b860eb.

const ROOT = path.resolve(__dirname, "..");
const SCAN_DIRS = ["app", "lib", "components"];
const PHONE_WIDTH_499 = /max-width:\s*499px/;
const SUMMARY_ADDRESS = /\/call\?id=\$\{encodeURIComponent\([^)]+\)\}&writing=1/;
const FRACTIONAL_PHONE = 499.5;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(css|ts|tsx|js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function sourceFiles(): string[] {
  return SCAN_DIRS.flatMap((dir) => walk(path.join(ROOT, dir)));
}

function rel(file: string): string {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

/** The query the listening fit uses to decide a screen is a phone. */
function listeningFitPhoneQuery(): string {
  const fitPath = path.join(ROOT, "lib/listening/use-live-fit.ts");
  const src = fs.readFileSync(fitPath, "utf8");
  const literal = src.match(/export const PHONE_QUERY = "([^"]+)"/);
  if (literal) return literal[1];
  const imported = src.match(/import \{[^}]*\bPHONE_QUERY\b[^}]*\} from "([^"]+)"/);
  if (!imported) throw new Error("use-live-fit.ts has no PHONE_QUERY");
  const spec = imported[1];
  const resolved = spec.startsWith("@/")
    ? path.join(ROOT, spec.slice(2))
    : path.resolve(path.dirname(fitPath), spec);
  const modPath = [resolved, `${resolved}.ts`, `${resolved}.tsx`].find((p) => fs.existsSync(p));
  if (!modPath) throw new Error(`PHONE_QUERY module not found: ${spec}`);
  const mod = fs.readFileSync(modPath, "utf8");
  const exported = mod.match(/export const PHONE_QUERY = "([^"]+)"/);
  if (!exported) throw new Error(`${rel(modPath)} has no PHONE_QUERY string`);
  return exported[1];
}

/** Width part of a media query, using the same max-width rule as the browser. */
function queryMatchesWidth(query: string, width: number): boolean {
  return query.split(",").some((raw) => {
    const clause = raw.trim();
    const max = clause.match(/max-width:\s*([\d.]+)px/);
    const min = clause.match(/min-width:\s*([\d.]+)px/);
    if (!max && !min) return false;
    if (max && width > Number(max[1])) return false;
    if (min && width < Number(min[1])) return false;
    return true;
  });
}

test("at 499.5 the listening fit treats the screen as a phone, and a 499px phone rule applies", async ({
  page,
}) => {
  await page.goto(`${APP}listening?audioSource=fixture:sample-call`);
  await expect(page.getByTestId("listening")).toBeVisible({ timeout: 30_000 });

  // Playwright and Chromium only set an integer viewport, and the app's
  // frame-src is none, so the 499.5 check applies the live queries at that width.
  const fitQuery = listeningFitPhoneQuery();
  expect(queryMatchesWidth(fitQuery, FRACTIONAL_PHONE), `listening fit query ${fitQuery} treats 499.5 as a phone`).toBe(
    true,
  );

  const phoneQueries = await page.evaluate(() => {
    const hits: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (!(rule instanceof CSSMediaRule)) continue;
        const query = rule.conditionText || rule.media.mediaText;
        if (!/max-width:\s*499(?:\.98)?px/.test(query)) continue;
        hits.push(query);
      }
    }
    return hits;
  });
  expect(phoneQueries.length, "the listening screen loaded phone-width CSS rules").toBeGreaterThan(0);
  const silent = phoneQueries.filter((query) => !queryMatchesWidth(query, FRACTIONAL_PHONE));
  expect(silent, "every phone-width rule applies at 499.5").toEqual([]);
});

test("no phone-width query in app, lib, or components still says 499px", () => {
  const hits: string[] = [];
  for (const file of sourceFiles()) {
    fs.readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (PHONE_WIDTH_499.test(line)) hits.push(`${rel(file)}:${i + 1}: ${line.trim()}`);
      });
  }
  expect(hits, "phone width is under 500, so the query is max-width 499.98px").toEqual([]);
});

test("the summary address is built in only one module", () => {
  const files = sourceFiles()
    .filter((file) => SUMMARY_ADDRESS.test(fs.readFileSync(file, "utf8")))
    .map(rel)
    .sort();
  expect(files, "only one module builds /call?id=…&writing=1").toHaveLength(1);
});
