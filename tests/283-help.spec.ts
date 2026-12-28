import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

const HELP = "/help";

test.describe("Help area (issue #283 / #279)", () => {
  test("phone (390x844): accordion sheet, one open at a time, #stop anchor, fits one screen at 100%, scrolls at 200%", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(HELP);
    await waitForHydration(page);

    // Phone top bar: back button + "Help" title; no "?" button on Help itself.
    await expect(page.getByTestId("help-back-button")).toBeVisible();
    await expect(page.getByTestId("top-bar-help")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Questions" })).toBeVisible();

    // 7 questions (#307).
    const buttons = page.locator('[data-testid^="help-q-"]');
    await expect(buttons).toHaveCount(7);
    await expect(page.getByTestId("help-screen")).not.toContainText("OWNER TO WRITE");
    await expect(page.getByTestId("help-q-who")).toHaveText("Who made this?");

    // Row height >= 52px; default first question open, fits 390x844 at 100%.
    const first = page.getByTestId("help-q-start");
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("help-a-start")).toBeVisible();
    await expect(page.getByTestId("help-cta-start")).toHaveAttribute("href", /\/demo$/);
    // #292 item 2: the Help "Try a sample call" pill uses the brand olive token (--color-brand).
    const brandBg = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.background = "var(--color-brand)";
      document.body.appendChild(probe);
      const bg = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return bg;
    });
    expect(
      await page.getByTestId("help-cta-start").evaluate((el) => getComputedStyle(el).backgroundColor),
    ).toBe(brandBg);
    const phone100 = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="help-q-"]'));
      return {
        minRowH: Math.min(...btns.map((b) => b.getBoundingClientRect().height)),
        overflowY: document.documentElement.scrollHeight - window.innerHeight,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(phone100.minRowH).toBeGreaterThanOrEqual(52);
    expect(phone100.overflowX).toBeLessThanOrEqual(0);
    expect(phone100.overflowY, "390x844 100% with one answer open fits one screen").toBeLessThanOrEqual(0);

    // One answer open at a time: opening "person" closes "start".
    await page.getByTestId("help-q-person").click();
    await expect(page.getByTestId("help-q-start")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("help-q-person")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("help-cta-person")).toHaveAttribute("href", /\/welcome\?mode=edit$/);

    // Direct hash navigation /help#stop opens STOP already expanded.
    await page.goto(`${HELP}#stop`);
    await waitForHydration(page);
    await expect(page.getByTestId("help-q-stop")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("help-a-stop")).toContainText("STOP means the call sounds like a scam. Hang up right away.");

    // At 200% on 360x780: no sideways scroll and no mid-word breaks.
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.reload();
    await waitForHydration(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(await midWordBreaks(page)).toEqual([]);
  });

  test("laptop (1280x800): two-column layout, question rail switches article, pills and still-stuck footer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${HELP}#recorded`);
    await waitForHydration(page);

    await expect(page.getByTestId("help-nav")).toBeVisible();
    await expect(page.getByTestId("help-nav-recorded")).toHaveAttribute("aria-current", "true");
    await expect(page.getByTestId("help-article").getByRole("heading", { level: 1 })).toHaveText("Is it recorded?");
    await expect(page.getByTestId("help-article")).toContainText("I don't keep a recording.");
    await expect(page.getByTestId("help-article")).toContainText(
      "The sound goes to OpenAI, which turns it into words.",
    );
    await expect(page.getByTestId("help-article")).toContainText(
      "I also send OpenAI a random code for each time you open the app, so they can help stop misuse. The code doesn't say who you are.",
    );
    await expect(page.getByTestId("help-article")).toContainText("We need this information in order to protect you.");
    await expect(page.getByTestId("help-article")).toContainText(
      "What I keep to improve is how long each check took and whether it worked, never your words.",
    );
    await expect(page.getByTestId("help-article")).toContainText(
      "Still stuck? Ask your person, or try a sample call to see how it works.",
    );

    const wide = await page.evaluate(() => {
      const nav = document.querySelector<HTMLElement>('[data-testid="help-nav"]')!.getBoundingClientRect();
      const art = document.querySelector<HTMLElement>('[data-testid="help-article"]')!.getBoundingClientRect();
      return { sideBySide: art.left >= nav.right, overflowX: document.documentElement.scrollWidth - window.innerWidth };
    });
    expect(wide.sideBySide).toBe(true);
    expect(wide.overflowX).toBeLessThanOrEqual(0);

    await page.getByTestId("help-nav-start").click();
    await expect(page.getByTestId("help-article").getByRole("heading", { level: 1 })).toHaveText("How do I start?");
    await expect(page.getByTestId("help-wide-cta-start")).toHaveAttribute("href", /\/demo$/);
  });

  test("/help#who answers who made this (#307), on phone and laptop", async ({ page }) => {
    const p1 = "It's made by Hold On, Check First, and it is part of the AI Braintrust Foundation.";
    const p2 = "The foundation is Canadian. You can read about Hold On, Check First at holdoncheckfirst.org.";
    for (const [width, height] of [
      [390, 844],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${HELP}#who`);
      await waitForHydration(page);
      await expect(page.getByTestId("help-q-who")).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByTestId("help-a-who")).toContainText(p1);
      await expect(page.getByTestId("help-a-who")).toContainText(p2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }

    // At 200% on 360x780: no sideways scroll and no mid-word breaks.
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(`${HELP}#who`);
    await waitForHydration(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(await midWordBreaks(page)).toEqual([]);
  });

  test("all entry links work and top-bar '?' hides on Listening and STOP", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // Front page: "?" in top bar and "Questions? Read the help" under privacy line.
    await page.goto("/welcome");
    await waitForHydration(page);
    await expect(page.getByTestId("top-bar-help")).toHaveAttribute("href", /\/help$/);
    await expect(page.getByTestId("welcome-help-link")).toHaveAttribute("href", /\/help$/);

    // My calls: "?" in top bar opens Help; the old how-to link is gone (#282 item 6).
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("top-bar-help")).toBeVisible();
    await expect(page.getByTestId("how-to-use")).toHaveCount(0);

    // Microphone step (Missing-C frame 10): the "?" stays in the top bar; the old "More about
    // privacy" link is gone (the muted privacy line and "I pressed Block by mistake" replace it).
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto("/allow-microphone");
    await waitForHydration(page);
    await expect(page.getByTestId("top-bar-help")).toHaveAttribute("href", /\/help$/);
    await expect(page.getByTestId("mic-more-privacy")).toHaveCount(0);
    await expect(page.getByTestId("allow-quiet-note")).toBeVisible();

    // Listening & STOP: no "?" button in top bar; quiet card shows "More help" -> /help#cant-hear.
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await expect(page.getByTestId("top-bar-help")).toHaveCount(0);
    await page.evaluate(() =>
      (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"),
    );
    await expect(page.getByTestId("quiet-more-help")).toBeVisible();
    // Issue 385: "More help" opens the help sheet over the call; "Read all help" opens /help.
    await page.getByTestId("quiet-more-help").click();
    const helpSheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    await expect(helpSheet).toBeVisible();
    await expect(helpSheet.getByRole("link", { name: "Read all help" })).toHaveAttribute("href", /\/help$/);
    await helpSheet.getByRole("button", { name: "Back to the call" }).click();
    await expect(helpSheet).toHaveCount(0);
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("top-bar-help")).toHaveCount(0);
  });
});
