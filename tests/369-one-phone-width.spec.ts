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

test("at 499.5 the listening fit treats the screen as a phone, and a 499px phone rule applies", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto(APP);
  await page.evaluate(() => {
    const iframe = document.createElement("iframe");
    iframe.id = "phone-499-5";
    iframe.title = "phone";
    iframe.src = "/listening?audioSource=fixture:sample-call";
    iframe.style.cssText = "width:499.5px;height:844px;border:0;display:block";
    document.body.appendChild(iframe);
  });
  const frame = page.frameLocator("#phone-499-5");
  await expect(frame.getByTestId("listening")).toBeVisible({ timeout: 30_000 });

  const width = await frame.locator("html").evaluate(() => window.innerWidth);
  expect(width, "the iframe viewport is the fractional width 499.5").toBeGreaterThan(499);
  expect(width, "the iframe viewport is the fractional width 499.5").toBeLessThan(500);

  const fitQuery = listeningFitPhoneQuery();
  const fitAsPhone = await frame.locator("html").evaluate((_el, query) => window.matchMedia(query).matches, fitQuery);
  expect(fitAsPhone, `listening fit query ${fitQuery} treats 499.5 as a phone`).toBe(true);

  const phoneRuleApplies = await frame.locator("html").evaluate(() => {
    const hits: { query: string; matches: boolean }[] = [];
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
        if (/max-height/.test(query) && !/max-width/.test(query)) continue;
        hits.push({ query, matches: window.matchMedia(query).matches });
      }
    }
    return hits;
  });
  expect(phoneRuleApplies.length, "the page loaded phone-width CSS rules").toBeGreaterThan(0);
  const silent = phoneRuleApplies.filter((hit) => !hit.matches);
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
