import { expect, test } from "./fixtures";
import { APP, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { en, isReviewed, messages, offeredLangs, REVIEWED, reviewedLangs } from "../lib/i18n";

// Issue 263 (designer direction 18:14Z): the front page explains the app by itself:
// headline "A calm second pair of ears on every phone call.", one olive "Try a sample call"
// button, the kitchen-table scene, real Listening and STOP captures with a soft shadow, and
// three rows (icons, brown numerals): put the call on speaker / read the notes / hang up on
// STOP. No carousel, no "Who made this" yet. How to use this on My calls reopens it. Empty
// My calls hides search. New fr/es strings stay behind REVIEWED=false flags.

const WELCOME = "/mycallhelper/welcome";
const HEADLINE = "A calm second pair of ears on every phone call.";
const SUBLINE =
  "Put the call on speaker. My Call Helper writes down what's said, and tells you to hang up if it sounds like a scam.";

test.describe("front page (first visit)", () => {
  test.use({ returningVisitor: false });

  test("shows the headline, one olive Try a sample call button, scene, real captures and three rows at once", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(WELCOME);
    await waitForHydration(page);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
    await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
    await expect(page.getByTestId("welcome-onboarding")).toContainText(SUBLINE);
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["How it works"]);

    // One olive button: Try a sample call (no Start listening, no carousel, no competing action).
    const button = page.getByTestId("welcome-try-sample");
    await expect(button).toHaveText("Try a sample call");
    await expect(button).toHaveAttribute("href", /\/mycallhelper\/demo$/);
    await expect(page.locator("main a")).toHaveText(["Try a sample call"]);
    await expect(page.locator("main button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Skip|Next|Back/ })).toHaveCount(0);
    await expect(page.getByTestId("top-bar-my-calls")).toHaveCount(0);
    await expect(page.locator("form, input")).toHaveCount(0);

    // Kitchen-table scene and the real Listening and STOP captures.
    await expect(page.locator("main img")).toHaveCount(3);
    await expect(page.locator("main img").nth(0)).toHaveAttribute("src", /\/mycallhelper\/brand\/scene\.svg$/);
    await expect(page.locator("main img").nth(1)).toHaveAttribute(
      "src",
      /\/mycallhelper\/brand\/onboarding-listening\.png$/,
    );
    await expect(page.locator("main img").nth(2)).toHaveAttribute("src", /\/mycallhelper\/brand\/onboarding-stop\.png$/);
    const shadow = await page.locator("main img").nth(1).evaluate((el) => getComputedStyle(el).boxShadow);
    expect(shadow).not.toBe("none");

    // Three rows with icons and brown numerals, in order.
    const rows = [
      ["speaker", "1", "Put the call on speaker", "Keep this page open next to the phone."],
      ["notes", "2", "Read the notes as you talk", "Big, plain words, written as the call goes."],
      ["stop", "3", "Hang up on STOP", "Then call someone you trust."],
    ] as const;
    for (const [key, num, title, line] of rows) {
      const row = page.getByTestId(`onboarding-row-${key}`);
      await expect(row).toBeVisible();
      await expect(row).toContainText(title);
      await expect(row).toContainText(line);
      const m = await row.evaluate((el) => {
        const numEl = el.querySelector("[class*='howNum']")!;
        const iconEl = el.querySelector("[class*='howIcon'] svg");
        return {
          num: numEl.textContent?.trim(),
          numColor: getComputedStyle(numEl).color,
          hasIcon: !!iconEl && iconEl.getBoundingClientRect().width > 0,
        };
      });
      expect(m.num).toBe(num);
      // Brown numerals: the people brown token.
      expect(m.numColor).toBe("rgb(94, 67, 41)");
      expect(m.hasIcon).toBe(true);
    }

    // The action is the filled olive primary; reading text is Atkinson, the title Literata.
    const buttonStyle = await button.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color, h: el.getBoundingClientRect().height };
    });
    expect(buttonStyle.bg).toBe("rgb(70, 82, 26)");
    expect(buttonStyle.color).toBe("rgb(255, 255, 255)");
    expect(buttonStyle.h).toBeGreaterThanOrEqual(56);
    const titleFamily = await page.getByRole("heading", { level: 1 }).evaluate((el) => getComputedStyle(el).fontFamily);
    expect(titleFamily.toLowerCase()).toContain("literata");
    const readingFamily = await page.getByTestId("onboarding-row-speaker").locator("p").first().evaluate(
      (el) => getComputedStyle(el).fontFamily,
    );
    expect(readingFamily.toLowerCase()).toContain("atkinson");
    expect(readingFamily.toLowerCase()).not.toContain("literata");

    // Nothing about who made it yet (held for owner confirmation).
    await expect(page.getByTestId("welcome-onboarding")).not.toContainText("Who made this");

    // On a 390x780 phone the one main action is on screen without scrolling or hunting.
    const box = (await button.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(780);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // Plain words only.
    const text = (await page.locator("main").innerText()).toLowerCase();
    for (const banned of [" ai ", "transcript", "session", "analysis", "sync"]) {
      expect(` ${text} `).not.toContain(banned);
    }
  });

  test("Try a sample call marks the first visit done, starts the sample and stores no helper", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(WELCOME);
    await waitForHydration(page);
    await page.getByTestId("welcome-try-sample").click();
    await expect(page).toHaveURL(/\/mycallhelper\/(demo|listening)/);
    expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
    const helper = await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { getHelper(): Promise<unknown> } }).__myCallHelperDb;
      return db.getHelper();
    });
    expect(helper).toBeUndefined();
    await page.goto(APP);
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  });

  test("narrow phones at 200%: no word breaks mid-word and no sideways scroll", async ({ page }) => {
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 700 });
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      await page.goto(WELCOME);
      await waitForHydration(page);
      await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
      expect.soft(await midWordBreaks(page), `${width}px words broken mid-word`).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect.soft(overflow, `${width}px sideways scroll`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("How to use this and empty My calls", () => {
  test("How to use this on My calls reopens the front page; the person row still opens edit mode", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(APP);
    await waitForHydration(page);
    await expect(page.getByTestId("helper-line")).toHaveAttribute("href", /\/mycallhelper\/welcome\?mode=edit$/);
    await page.getByTestId("how-to-use").click();
    await expect(page).toHaveURL(/\/mycallhelper\/welcome$/);
    await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
    // Returning visitor: the top bar's My calls button goes back.
    await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
    await page.getByTestId("top-bar-my-calls").click();
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  });

  test("empty My calls hides search; a saved call shows it again", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(APP);
    await waitForHydration(page);
    await expect(page.getByTestId("call-list-empty")).toBeVisible();
    await expect(page.getByTestId("call-search")).toHaveCount(0);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall({
        id: "onboarding-ok",
        startTime: new Date().toISOString(),
        length: 120,
        title: "Dr. Patel's office",
        about: ["Appointment confirmed."],
        notes: [],
        fullText: "Your appointment is confirmed.",
        verdict: "ok",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: true,
      });
    });
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-list")).toBeVisible();
    await expect(page.getByTestId("call-search")).toBeVisible();
  });
});

test.describe("French and Spanish behind the review flags", () => {
  test("every new onboarding fr/es key is flagged false; the live gate offers only reviewed languages", () => {
    const newKeys = [
      "welcome.onboarding.headline",
      "welcome.onboarding.subline",
      "welcome.onboarding.howTitle",
      "welcome.onboarding.rows.speaker.title",
      "welcome.onboarding.rows.speaker.line",
      "welcome.onboarding.rows.notes.title",
      "welcome.onboarding.rows.notes.line",
      "welcome.onboarding.rows.stop.title",
      "welcome.onboarding.rows.stop.line",
    ] as const;
    for (const lang of ["fr", "es"] as const) {
      for (const key of newKeys) expect(REVIEWED[lang][key as keyof (typeof REVIEWED)["fr"]], `${lang} ${key}`).toBe(false);
      expect(isReviewed(lang), `${lang} is unreviewed while new keys are false`).toBe(false);
    }
    expect(offeredLangs()).toEqual(reviewedLangs());
    expect(offeredLangs()).toEqual(["en"]);
    expect(Object.keys(en.welcome.onboarding)).toEqual(["headline", "subline", "howTitle", "rows"]);
  });

  for (const lang of ["fr", "es"] as const) {
    test(`${lang} preview shows the translated front page with no English onboarding words`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 780 });
      await previewLang(page, lang);
      await page.goto(WELCOME);
      await waitForHydration(page);
      const t = messages(lang);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.welcome.onboarding.headline);
      await expect(page.getByTestId("welcome-onboarding")).toContainText(t.welcome.onboarding.subline);
      await expect(page.getByRole("heading", { level: 2 })).toHaveText(t.welcome.onboarding.howTitle);
      await expect(page.getByTestId("onboarding-row-speaker")).toContainText(t.welcome.onboarding.rows.speaker.title);
      await expect(page.getByTestId("onboarding-row-notes")).toContainText(t.welcome.onboarding.rows.notes.title);
      await expect(page.getByTestId("onboarding-row-stop")).toContainText(t.welcome.onboarding.rows.stop.title);
      await expect(page.getByTestId("welcome-try-sample")).toHaveText(t.myCalls.trySample);
      const text = await page.locator("main").innerText();
      for (const english of [
        HEADLINE,
        SUBLINE,
        "How it works",
        "Put the call on speaker",
        "Read the notes as you talk",
        "Hang up on STOP",
      ]) {
        expect(text, `${lang} leaks "${english}"`).not.toContain(english);
      }
    });
  }
});
