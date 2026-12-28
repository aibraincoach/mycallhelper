import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP } from "./helpers";
import { hear, installFakeCall, openRealListening, routeFakeCall, waitConnected } from "./73-real-path";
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
  test(`a ${lang} call's check requests carry ${lang === "en" ? "no language (unchanged)" : `lang ${lang} and no line text`}`, async ({ page }) => {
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
      // The line is appended on the server; the request only names the language.
      expect(body).not.toMatch(/French|Spanish|français|español/i);
      expect(Object.keys(parsed)).not.toContain("language");
      if (lang === "en") expect(Object.keys(parsed)).not.toContain("lang");
      else expect(parsed.lang).toBe(lang);
    }
  });
}

// Exercise the real reload path with fake audio, transcription and checks.
for (const [stored, screen] of [["fr", "en"], ["en", "fr"]] as const) {
  test(`resumed ${stored} call on ${screen} screen checks in the stored language`, async ({ page }) => {
    await installFakeCall(page);
    await routeFakeCall(page, sampleReply);
    await page.goto(`${APP}?lang=${stored}`);
    await openRealListening(page);
    const activeId = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    expect(activeId).toBeTruthy();
    // Listen on the original call before changing the display language.
    const firstCheck = page.waitForRequest((request) => request.url().endsWith("/api/check"));
    await hear(page, SAMPLE_LINES[0]);
    expect((await firstCheck).postDataJSON().lang).toBe(stored === "en" ? undefined : stored);
    await page.evaluate((lang) => sessionStorage.setItem("mch.langPreview", lang), screen);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", screen);
    await waitConnected(page);
    expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBe(activeId);
    const nextCheck = page.waitForRequest((request) => request.url().endsWith("/api/check") &&
      request.postDataJSON().text.includes(SAMPLE_LINES[1]));
    await hear(page, SAMPLE_LINES[1]);
    const body = (await nextCheck).postDataJSON();
    if (stored === "en") expect(body).not.toHaveProperty("lang");
    else expect(body.lang).toBe(stored);
  });
}

// Phase (c) turn-on (PM 21:13Z): the route takes lang (en by default), passes it to the
// check, and rejects anything else. Injected check: no API call.
test("the check route passes lang through (en when absent) and rejects an unknown language", async () => {
  const { handleCheckRequest } = await import("../lib/server/scam-check/check-route");
  const seen: Array<string | undefined> = [];
  const req = (body: unknown) =>
    new Request("http://localhost:3100/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json", host: "localhost:3100", origin: "http://localhost:3100" },
      body: JSON.stringify(body),
    });
  const deps = {
    check: async (input: { lang?: string }) => {
      seen.push(input.lang);
      return { ok: true, level: "ok" as const, notes: [], reasons: [], highlight: null, provider: "nexus-auto" as const, latencyMs: 1, fellBack: false, seq: 1 };
    },
    log: () => {},
  };
  for (const lang of [undefined, "en", "fr", "es"]) {
    const res = await handleCheckRequest(req({ text: "Bonjour.", lastLevel: "ok", seq: 1, ...(lang ? { lang } : {}) }), deps);
    expect(res.status).toBe(200);
  }
  expect(seen).toEqual(["en", "en", "fr", "es"]);
  const bad = await handleCheckRequest(req({ text: "Bonjour.", lastLevel: "ok", seq: 1, lang: "de" }), deps);
  expect(bad.status).toBe(400);
});

// Phase (c): the language line is appended after the unchanged prompt, for fr/es only.
test("the check system text is the prompt alone in en, plus one language line in fr and es", () => {
  const prompt = readFileSync(path.join(ROOT, "lib/server/scam-check/prompts/check.md"), "utf8");
  expect(checkSystemText("en")).toBe(prompt);
  expect(checkSystemText()).toBe(prompt);
  for (const lang of ["fr", "es"] as const) {
    expect(checkSystemText(lang)).toBe(`${prompt}\n\n${CHECK_LANGUAGE_LINES[lang]}`);
    // Issue 224: Spanish spells out the verbatim quote rule; French keeps the original wording.
    expect(CHECK_LANGUAGE_LINES[lang]).toContain(
      lang === "es" ? "Copy `quote` word for word from the text" : "Keep `quote` exactly as said.",
    );
  }
});
