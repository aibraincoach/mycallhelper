import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP } from "./helpers";

// Issue 369 A1 and A2. A phone is under 600px. The summary address is built
// in one module. These checks fail on main 76b860eb.

const ROOT = path.resolve(__dirname, "..");
const SCAN_DIRS = ["app", "lib", "components"];
const PHONE_WIDTH_599 = /max-width:\s*599px/;
const SUMMARY_ADDRESS = /\/call\?id=\$\{encodeURIComponent\([^)]+\)\}&writing=1/;
const FRACTIONAL_PHONE = 599.5;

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

test("at 599.5 remains in the small-phone query", async ({
  page,
}) => {
  await page.goto(`${APP}listening?audioSource=fixture:sample-call`);
  await expect(page.getByTestId("listening")).toBeVisible({ timeout: 30_000 });

  // Playwright and Chromium only set an integer viewport, and the app's
  // frame-src is none, so the 599.5 check applies the live queries at that width.
  const fitQuery = fs.readFileSync(path.join(ROOT, "app/listening/ListeningScreen.tsx"), "utf8").match(/matchMedia\("(\(max-width: 599\.98px\))"\)/)?.[1];
  expect(fitQuery).toBeDefined();
  expect(queryMatchesWidth(fitQuery!, FRACTIONAL_PHONE), `listening fit query ${fitQuery} treats 599.5 as a phone`).toBe(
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
        if (!/max-width:\s*599(?:\.98)?px/.test(query)) continue;
        hits.push(query);
      }
    }
    return hits;
  });
  expect(phoneQueries.length, "the listening screen loaded phone-width CSS rules").toBeGreaterThan(0);
  for(const width of [599,FRACTIONAL_PHONE,599.98]){
    const silent = phoneQueries.filter(query=>!queryMatchesWidth(query,width));
    expect(silent,`every applied phone-width rule recognizes ${width}px`).toEqual([]);
    expect(queryMatchesWidth(fitQuery!,width)).toBe(true);
  }
  await page.setViewportSize({width:599,height:844});
  expect(await page.evaluate(()=>matchMedia("(max-width: 599.98px)").matches)).toBe(true);
  await page.setViewportSize({width:600,height:844});
  expect(await page.evaluate(()=>matchMedia("(max-width: 599.98px)").matches)).toBe(false);
});

test("no phone-width query in app, lib, or components still says 599px", () => {
  const hits: string[] = [];
  for (const file of sourceFiles()) {
    fs.readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (PHONE_WIDTH_599.test(line)) hits.push(`${rel(file)}:${i + 1}: ${line.trim()}`);
      });
  }
  expect(hits, "phone width is under 600, so the query is max-width 599.98px").toEqual([]);
});

test("the summary address is built in only one module", () => {
  const files = sourceFiles()
    .filter((file) => SUMMARY_ADDRESS.test(fs.readFileSync(file, "utf8")))
    .map(rel)
    .sort();
  expect(files, "only one module builds /call?id=…&writing=1").toHaveLength(1);
});
