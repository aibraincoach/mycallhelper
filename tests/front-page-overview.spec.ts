import { expect, test } from "./fixtures";
import { APP, proofPath, seedSettings, waitForHydration } from "./helpers";

// Owner order 2026-12-21: the front page at / is the product overview that lived on
// antiscamtools.tech (that repo's tag backup-pre-takedown-2026-12-21T0125), word for word,
// plus a sourced "Scams cost older people billions" section. These are the old page's exact words: change them
// only with a later written order from the owner.
// Owner order 2026-12-25 (#374, #344): the dollar figure and the privacy lines below.
const V5_WORDS = [
  "Put the call on speaker. I'll listen and tell you if it sounds like a scam.",
  "Free. No sign-in. I don't keep a recording. Your notes are saved on your device.",
  "Example call", "Not a real warning", "Hang up now.",
  "They asked for the code the bank texted you. A real bank never asks for it.",
  "Scams cost older people billions", "Who listens", "Who made this",
  "A computer program does the listening, not a person.",
  "The sound and words of your call are sent over the internet to OpenAI and Fireworks, so I can write notes and check for scams. I don't keep a recording.",
  "We need this information in order to protect you. We use this data to improve, and we use this data for ethical purposes only.",
  "We give general information, not legal or financial advice. If you've lost money, contact your bank, then report it:",
  "If you've lost money", "1-877-908-3360", "1-888-495-8501",
];

test.describe("front page overview", () => {
  test.use({ returningVisitor: false });

  test("the server sends the overview, so link previews and crawlers see it", async ({ request }) => {
    const html = (await (await request.get(APP)).text()).replace(/&#x27;/g,"'");
    expect(html).toContain("Put the call on speaker. I'll listen and tell you if it sounds like a scam.");
    expect(html).toContain("Scams cost older people billions");
    expect(html).toContain('property="og:title"');
  });

  test("the signed V5 overview words are present", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(APP);
    await waitForHydration(page);
    const text = ((await page.getByTestId("front-page").textContent()) ?? "").replace(/\s+/g, " ");
    for (const words of V5_WORDS) expect(text).toContain(words);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Put the call on speaker. I'll listen and tell you if it sounds like a scam.");
    for (const name of ["Scams cost older people billions", "Who listens", "Who made this", "If you've lost money"]) await expect(page.getByRole("heading", {level:2,name})).toBeVisible();
    await page.screenshot({ path: proofPath("front-page-1440.png"), fullPage: true });
  });

  test("every number in Scams cost older people billions names and links its source", async ({ page }) => {
    await page.goto(APP);
    await waitForHydration(page);
    const stats = page.getByTestId("front-stat");
    await expect(stats).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const link = stats.nth(i).getByRole("link");
      await expect(link).toHaveAttribute("href", /^https:\/\/(www\.aarp\.org|www\.ftc\.gov|antifraudcentre-centreantifraude\.ca)\//);
      await expect(link).toHaveText(/FBI Internet Crime Complaint Center|FTC report to Congress|Canadian Anti-Fraud Centre/);
    }
    await expect(stats.nth(2)).toContainText("704 million Canadian dollars");
  });

  test("the buttons go into the app", async ({ page }) => {
    await page.goto(APP);
    await waitForHydration(page);
    await page.getByTestId("front-open-app").click();
    await expect(page).toHaveURL(/\/allow-microphone\?from=front$/);
    expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");

    await page.goto(APP);
    await waitForHydration(page);
    await page.getByTestId("welcome-try-sample").click();
    await expect(page).toHaveURL(/\/(demo|listening)/);
  });

  for (const [width, textStep] of [
    [390, 0],
    [390, 4],
    [820, 2],
    [1280, 4],
  ] as const) {
    test(`no sideways scrolling at ${width}px, text step ${textStep}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await seedSettings(page, { textStep, contrast: "normal" });
      await page.goto(APP);
      await waitForHydration(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: proofPath(`front-page-${width}-step${textStep}.png`), fullPage: true });
    });
  }
});
