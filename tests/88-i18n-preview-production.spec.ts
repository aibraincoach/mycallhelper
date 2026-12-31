import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";
import { messages, pickLang } from "../lib/i18n";
import { langPreviewAllowedFor, langPreviewFlag, previewLangFrom } from "../lib/i18n/preview";

// Slice 49 (issue 14), PM ruling on PR 183: ?lang= is ignored in production
// (VERCEL_ENV === "production"), so untested screens never reach a real person by a
// shared link; previews and local keep it for review.

test("production: ?lang=fr is ignored and English shows (the resolver)", () => {
  expect(langPreviewAllowedFor("production")).toBe(false);
  expect(langPreviewFlag("production")).toBe("off");
  const allowed = langPreviewAllowedFor("production");
  for (const [url, stored] of [["fr", null], ["es", null], [null, "fr"], ["fr", "es"]] as const) {
    expect(previewLangFrom(allowed, url, stored)).toBeNull();
    expect(pickLang(["en-US"], null, previewLangFrom(allowed, url, stored))).toBe("en");
    // French is not offered while any on-screen string is unreviewed, so a French
    // browser gets English. ?lang= is already ignored above.
    expect(pickLang(["fr-CA"], null, previewLangFrom(allowed, url, stored))).toBe("en");
  }
});

test("preview, development and local: ?lang=fr still reaches French (the resolver)", () => {
  for (const env of ["preview", "development", undefined]) {
    expect(langPreviewAllowedFor(env), String(env)).toBe(true);
    expect(langPreviewFlag(env)).toBe("on");
    const allowed = langPreviewAllowedFor(env);
    expect(pickLang(["en-US"], null, previewLangFrom(allowed, "fr", null))).toBe("fr");
    expect(pickLang(["en-US"], null, previewLangFrom(allowed, null, "es"))).toBe("es");
  }
});

test("local dev server (not production): ?lang=fr renders French in the browser", async ({ page }) => {
  await page.goto(`${APP}?lang=fr`);
  await waitForHydration(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe("fr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages("fr").welcome.front.v5.headline);
});
