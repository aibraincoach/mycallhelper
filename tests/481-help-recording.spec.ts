import { expect, test } from "./fixtures";
import { seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply } from "./listening-script";
import { messages } from "../lib/i18n";

// Designer ruling, issue #466 / #481: the explanation is the last paragraph
// of Help's recording answer, reusing the call's exact spoken line and rationale.
const INTRO = {
  en: "Because I write down what is said, when a call starts I'll ask you to say: ",
  fr: "Comme j'écris ce qui se dit, au début d'un appel, je vous demanderai de dire\u00a0: ",
  es: "Como escribo lo que se dice, cuando empiece una llamada le pediré que diga: ",
};

for (const lang of ["en", "fr", "es"] as const) {
  test(`${lang}: Help explains why to say the recording line at every text size`, async ({ page }) => {
    const t = messages(lang);
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    if (lang !== "en") await previewLang(page, lang);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/help#recorded");
    await waitForHydration(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe(lang);
    const quote = t.format.quote(t.listening.advice.recordingLine);
    const expected = `${INTRO[lang]}${quote} ${t.welcome.sayThisNote}`;

    for (const [width, height] of [[320, 568], [1280, 800]] as const) {
      await page.setViewportSize({ width, height });
      const answer = width < 900
        ? page.getByTestId("help-a-recorded")
        : page.getByTestId("help-article");
      await expect(answer).toBeVisible();
      await expect(answer).toContainText(t.help.items.recorded.p4);
      if (width >= 900) await expect(answer).toHaveAttribute("data-active", "recorded");
      const last = width < 900
        ? answer.locator("p").last()
        : answer.locator("h1 + div > p").last();
      for (const step of [0, 1, 2, 3, 4]) {
        await page.evaluate((value) => {
          document.documentElement.dataset.textStep = String(value);
        }, step);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await expect(last, `${lang} ${width}px at ${100 + step * 25}%`).toHaveText(expected);
        await expect(last).toBeVisible();
        expect(await last.textContent()).toBe(expected);
        const spill = await last.evaluate((el) => ({
          page: document.documentElement.scrollWidth - innerWidth,
          paragraph: el.scrollWidth - el.clientWidth,
        }));
        expect(spill.page).toBeLessThanOrEqual(1);
        expect(spill.paragraph).toBeLessThanOrEqual(1);
      }
    }

    // The quoted words on Help are the same as the visible in-call reminder.
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: null, reminder: true });
    await expect(page.getByTestId("recording-reminder").locator(".v4-say-line")).toHaveText(quote);
    await expect(page.getByTestId("recording-reminder")).not.toContainText(t.welcome.sayThisNote);
  });
}
