import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "./fixtures";
import { previewLang, SARAH_PHONE } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say, type CheckLog } from "./listening-script";
import { readFileSync } from "node:fs";
import { CHECK_LANGUAGE_LINES, checkSystemText } from "../lib/server/scam-check/service";

// Slice 49 (issue 14), phase (b): generated text stays English until phase (c)'s eval
// passes (PM decision Q3). So phase (b) adds no language line anywhere:
// - the prompt files are byte-identical to this slice's base (cc33a8a);
// - a French or Spanish call's check requests carry no language field.
// Phase (c) adds the fr/es language line in service.ts for the $0 eval only: the app's
// check requests still carry no language, so the request tests below still hold.
//
// Note: check.md already differs from slice 05's fde5abc on main (71144b7, "Clarify the
// arrest and genuine-emergency rules"), so the base here is cc33a8a, not fde5abc.

const ROOT = path.resolve(__dirname, "..");
const BASE = "cc33a8a";

for (const file of ["check.md", "summary.md"]) {
  test(`the ${file} prompt bytes are unchanged from ${BASE}`, () => {
    const rel = `lib/server/scam-check/prompts/${file}`;
    const now = execFileSync("git", ["hash-object", rel], { cwd: ROOT }).toString().trim();
    const base = execFileSync("git", ["rev-parse", `${BASE}:${rel}`], { cwd: ROOT }).toString().trim();
    expect(now).toBe(base);
  });
}

for (const lang of ["fr", "es", "en"] as const) {
  test(`a ${lang} call's check requests carry no language line`, async ({ page }) => {
    await previewLang(page, lang);
    const bodies: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/check")) bodies.push(request.postData() ?? "");
    });
    const log: CheckLog = [];
    await routeChecks(page, sampleReply, log);
    await openScripted(page, { helper: SARAH_PHONE });
    for (const line of SAMPLE_LINES.slice(0, 2)) await say(page, line);
    await expect.poll(() => bodies.length).toBeGreaterThan(0);
    for (const body of bodies) {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      expect(Object.keys(parsed)).not.toContain("lang");
      expect(Object.keys(parsed)).not.toContain("language");
      expect(body).not.toMatch(/French|Spanish|français|español/i);
    }
  });
}

// Phase (c): the language line is appended after the unchanged prompt, for fr/es only.
test("the check system text is the prompt alone in en, plus one language line in fr and es", () => {
  const prompt = readFileSync(path.join(ROOT, "lib/server/scam-check/prompts/check.md"), "utf8");
  expect(checkSystemText("en")).toBe(prompt);
  expect(checkSystemText()).toBe(prompt);
  for (const lang of ["fr", "es"] as const) {
    expect(checkSystemText(lang)).toBe(`${prompt}\n\n${CHECK_LANGUAGE_LINES[lang]}`);
    expect(CHECK_LANGUAGE_LINES[lang]).toContain("Keep `quote` exactly as said.");
  }
});
