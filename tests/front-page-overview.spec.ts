import { expect, test } from "./fixtures";
import { APP, proofPath, seedSettings, waitForHydration } from "./helpers";

// Owner order 2026-12-21: the front page at / is the product overview that lived on
// antiscamtools.tech (that repo's tag backup-pre-takedown-2026-12-21T0125), word for word,
// plus a sourced "Why it matters" section. These are the old page's exact words: change them
// only with a later written order from the owner.
// Owner order 2026-12-25 (#374, #344): the dollar figure and the privacy lines below.
const OLD_WORDS = [
  "Free",
  "No sign-in. Works in your browser.",
  "A calm second pair of ears on every phone call.",
  "Put the call on speaker. My Call Helper writes down what's said, and tells you to hang up if it sounds like a scam.",
  "I don't keep a recording. Your notes are saved on your device.",
  "The tool",
  "Help on the phone, in big type.",
  "Put your call on speaker next to an iPad or laptop and press Start listening. Notes appear in plain words as you talk. If the caller asks for a code, gift cards or control of your screen, a red STOP tells you to hang up.",
  "Free. No account and no login.",
  "What you hear is sent over the internet to write the notes and check for scams. The notes are saved on your device, and I don't keep a recording.",
  "Text up to twice as big, and a high-contrast mode.",
  "Try a sample call first",
  "Three small steps",
  "When you're on a phone call, turn on the speaker on your phone.",
  "Put the phone next to this screen and press Start listening.",
  "I'll write notes as you talk and warn you if it sounds like a scam.",
  "What happens to what you say",
  "The sound and words of your call are sent over the internet to OpenAI and Fireworks, so I can write notes and check for scams. I don't keep a recording. I also send OpenAI a random code for this time you have the app open, to help prevent misuse.",
  "We need this information in order to protect you. We use this data to improve, and we use this data for ethical purposes only.",
  "Your notes are saved on this computer, tablet, or phone. If you clear your browser's history, they're deleted. If you've added a person, my emails to them can quote the call.",
  "I can make mistakes. If you're not sure about a call, hang up and call back on a number you trust, like the one on your bill or bank card.",
  "If you've lost money",
  "We give general information, not legal or financial advice. If you've lost money, contact your bank, then report it:",
  "US: report at ReportFraud.ftc.gov or call the AARP Fraud Watch helpline at 1-877-908-3360.",
  "Canada: Canadian Anti-Fraud Centre at 1-888-495-8501.",
];

test.describe("front page overview", () => {
  test.use({ returningVisitor: false });

  test("the server sends the overview, so link previews and crawlers see it", async ({ request }) => {
    const html = await (await request.get(APP)).text();
    expect(html).toContain("A calm second pair of ears on every phone call.");
    expect(html).toContain("Why it matters");
  });

  test("the old page's words are all there, unchanged", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(APP);
    await waitForHydration(page);
    const text = ((await page.getByTestId("front-page").textContent()) ?? "").replace(/\s+/g, " ");
    for (const words of OLD_WORDS) expect(text).toContain(words);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("A calm second pair of ears on every phone call.");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "My Call Helper",
      "Scams by phone cost older people billions",
      "Three small steps",
      "What happens to what you say",
      "If you've lost money",
    ]);
    await page.screenshot({ path: proofPath("front-page-1440.png"), fullPage: true });
  });

  test("every number in Why it matters names and links its source", async ({ page }) => {
    await page.goto(APP);
    await waitForHydration(page);
    const stats = page.getByTestId("front-stat");
    await expect(stats).toHaveCount(4);
    for (let i = 0; i < 4; i++) {
      const link = stats.nth(i).getByRole("link");
      await expect(link).toHaveAttribute("href", /^https:\/\/(www\.aarp\.org|www\.ftc\.gov|antifraudcentre-centreantifraude\.ca)\//);
      await expect(stats.nth(i)).toContainText("Source:");
    }
    await expect(stats.nth(3)).toContainText("704 million Canadian dollars");
  });

  test("the buttons go into the app", async ({ page }) => {
    await page.goto(APP);
    await waitForHydration(page);
    await page.getByTestId("front-open-app").click();
    await expect(page).toHaveURL(/\/my-calls$/);
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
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
