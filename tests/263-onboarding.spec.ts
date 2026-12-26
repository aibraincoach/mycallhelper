import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { en, isReviewed, messages, offeredLangs, REVIEWED, reviewedLangs } from "../lib/i18n";

// Issue 263 (designer 18:51Z–02:55Z Granola front page): headline "A calm second pair of
// ears on every phone call.", one muted value line, a black pill "Try a sample call" and the
// underlined ink real-call link; one real Listening capture in a window frame; "How it works"
// as three plain rows with serif numerals, no cards. No carousel, no "Who made this" yet.
// How to use this on My calls reopens it. Empty My calls hides search. New fr/es strings stay
// behind REVIEWED=false flags.

const WELCOME = "/welcome";
const HEADLINE = "I warn you when a phone call is a scam.";
const SUBLINE_FIRST = "Put your phone on speaker next to this screen.";
const SUBLINE =
  "Put your phone on speaker next to this screen. If the caller asks for money, a code or gift cards, I show STOP.";
const REAL_CALL = "Start on a real call";
const PRIVACY = "Free. I don't keep a recording.";

test.describe("front page (first visit)", () => {
  test.use({ returningVisitor: false });

  test("shows literal headline, olive + outline pills, Free. I don't keep a recording., one whole STOP tablet screen (>=20px text), and laptop steps strip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(WELCOME);
    await waitForHydration(page);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
    await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
    await expect(page.getByTestId("welcome-onboarding")).toContainText(SUBLINE);
    await expect(page.getByTestId("onboarding-privacy")).toHaveText(PRIVACY);

    // Olive primary pill + ink outline secondary pill; no Free chip, no carousel, no form.
    const button = page.getByTestId("welcome-try-sample");
    await expect(button).toHaveText("Try a sample call");
    await expect(button).toHaveAttribute("href", /\/demo$/);
    await expect(page.locator("main a")).toHaveText(["Try a sample call", "Questions? Read the help"]);
    const realCall = page.getByTestId("welcome-start-real-call");
    await expect(realCall).toHaveText(REAL_CALL);
    await expect(page.getByRole("button", { name: /Skip|Next|Back/ })).toHaveCount(0);
    await expect(page.getByTestId("top-bar-my-calls")).toHaveCount(0);
    await expect(page.locator("form, input")).toHaveCount(0);
    await expect(page.getByTestId("onboarding-free-chip")).toHaveCount(0);

    // Issue 278 (one-second test): white page, ONE whole STOP tablet frame (100% wide on phone),
    // every word inside >= 20px, 0px scroll.
    const capture = page.getByTestId("onboarding-capture");
    await expect(capture).toBeVisible();
    await expect(page.getByTestId("scene-newest-note")).toBeVisible();
    await expect(page.getByTestId("scene-stop-card")).toBeVisible();
    const phoneScene = await page.evaluate(() => {
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const frame = document.querySelector<HTMLElement>('[data-testid="onboarding-capture"]')!;
      const frameRect = frame.getBoundingClientRect();
      const privacyRect = document.querySelector<HTMLElement>('[data-testid="onboarding-privacy"]')!.getBoundingClientRect();
      const minFontInFrame = Math.min(
        ...Array.from(frame.querySelectorAll<HTMLElement>("span, p"))
          .filter((el) => el.innerText.trim().length > 0)
          .map((el) => parseFloat(getComputedStyle(el).fontSize)),
      );
      return {
        bodyBg,
        frameW: frameRect.width,
        frameTop: frameRect.top,
        frameBottom: frameRect.bottom,
        privacyBottom: privacyRect.bottom,
        minFontInFrame,
        overflow: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    expect(phoneScene.bodyBg, "white #FFFFFF front page").toBe("rgb(255, 255, 255)");
    expect(phoneScene.overflow, "390x844 phone: 0px scroll").toBeLessThanOrEqual(0);
    expect(phoneScene.frameW, "phone tablet frame is 100% wide").toBeGreaterThanOrEqual(350);
    expect(phoneScene.frameTop, "tablet frame starts under privacy line").toBeGreaterThanOrEqual(phoneScene.privacyBottom - 1);
    expect(phoneScene.frameBottom, "tablet frame whole inside 844px").toBeLessThanOrEqual(844 + 1);
    expect(phoneScene.minFontInFrame, "every word in tablet frame >= 20px").toBeGreaterThanOrEqual(20);
    await expect(page.getByTestId("onboarding-row-speaker")).toBeHidden();

    // Laptop (1440x900, 1280x800, 1180x820): two-column hero, 76px H1 at 1440, 560px tablet frame
    // with radius 28 and 10px ink bezel, every word >= 20px, 3-step strip in left column, 0px scroll.
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1180, height: 820 },
    ] as const) {
      await page.setViewportSize(vp);
      await expect(capture).toBeVisible();
      const wide = await page.evaluate(() => {
        const intro = document.querySelector<HTMLElement>('[data-testid="welcome-onboarding"] > div > div')!.getBoundingClientRect();
        const frame = document.querySelector<HTMLElement>('[data-testid="onboarding-capture"]')!;
        const frameRect = frame.getBoundingClientRect();
        const frameCs = getComputedStyle(frame);
        const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="onboarding-row-"]'));
        const h1 = document.querySelector("h1")!;
        const pill = document.querySelector<HTMLElement>('[data-testid="welcome-try-sample"]')!.getBoundingClientRect();
        const minFontInFrame = Math.min(
          ...Array.from(frame.querySelectorAll<HTMLElement>("span, p"))
            .filter((el) => el.innerText.trim().length > 0)
            .map((el) => parseFloat(getComputedStyle(el).fontSize)),
        );
        return {
          overflow: document.documentElement.scrollHeight - window.innerHeight,
          sideOverflow: document.documentElement.scrollWidth - window.innerWidth,
          right: frameRect.left >= intro.right - 1,
          frameW: Math.round(frameRect.width),
          frameRadius: frameCs.borderTopLeftRadius,
          frameBorderW: frameCs.borderTopWidth,
          frameBorderColor: frameCs.borderTopColor,
          frameBottom: frameRect.bottom,
          h1Size: parseFloat(getComputedStyle(h1).fontSize),
          pillH: Math.round(pill.height),
          minFontInFrame,
          rowTops: rows.map((r) => Math.round(r.getBoundingClientRect().top)),
        };
      });
      expect(wide.overflow, `${vp.width}x${vp.height}: fits one screen`).toBeLessThanOrEqual(0);
      expect(wide.sideOverflow, `${vp.width}x${vp.height}: no horizontal scroll`).toBeLessThanOrEqual(0);
      expect(wide.right, `${vp.width}x${vp.height}: tablet frame is right of intro`).toBe(true);
      expect(wide.frameRadius).toBe("28px");
      expect(wide.frameBorderW).toBe("10px");
      expect(wide.frameBorderColor).toBe("rgb(19, 20, 15)");
      expect(wide.frameBottom, `${vp.width}x${vp.height}: tablet whole inside viewport`).toBeLessThanOrEqual(vp.height + 1);
      expect(wide.minFontInFrame, `${vp.width}x${vp.height}: every word in tablet >= 20px`).toBeGreaterThanOrEqual(20);
      if (vp.width === 1440) {
        expect(wide.h1Size, "1440x900 H1 is 76px").toBeCloseTo(76, 0);
        expect(wide.frameW, "1440x900 tablet frame is 560px wide").toBeCloseTo(560, 0);
        expect(wide.pillH, "1440x900 olive pill is 64px tall").toBeGreaterThanOrEqual(64);
      }
      expect(new Set(wide.rowTops).size, "three step items in one row").toBe(1);
    }

    // Three items in the left column with 30px tinted circles and Literata 500 numerals, in order.
    const rows = [
      ["speaker", "1", "Phone on speaker", "rgb(238, 240, 223)"],
      ["notes", "2", "I write the call down", "rgb(230, 240, 225)"],
      ["stop", "3", "Hang up on STOP", "rgb(248, 225, 222)"],
    ] as const;
    for (const [key, num, title, bg] of rows) {
      const row = page.getByTestId(`onboarding-row-${key}`);
      await expect(row).toContainText(title);
      const m = await row.evaluate((el) => {
        const numEl = el.querySelector<HTMLElement>("[class*='howNum']")!;
        const cs = getComputedStyle(numEl);
        return {
          num: numEl.textContent?.trim(),
          numFamily: cs.fontFamily.toLowerCase(),
          numWeight: cs.fontWeight,
          numBg: cs.backgroundColor,
          numSize: Math.round(numEl.getBoundingClientRect().width),
          icons: el.querySelectorAll("svg, img").length,
        };
      });
      expect(m.num).toBe(num);
      expect(m.numFamily).toContain("literata");
      expect(m.numWeight).toBe("500");
      expect(m.numBg).toBe(bg);
      expect(m.numSize).toBe(30);
      expect(m.icons).toBe(0);
    }

    // Body font stack puts Inter Digits first for plain unslashed zeros, then Atkinson for letters.
    const readingFamily = await page.getByTestId("onboarding-subline").evaluate(
      (el) => getComputedStyle(el).fontFamily.toLowerCase(),
    );
    expect(readingFamily).toContain("inter digits");
    expect(readingFamily).toContain("atkinson");
    expect(readingFamily).not.toContain("literata");

    // Back to 390x844 phone to check title (44px), olive primary pill, ink outline secondary pill, and plain words.
    await page.setViewportSize({ width: 390, height: 844 });
    const buttonStyle = await button.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color, h: el.getBoundingClientRect().height, radius: cs.borderTopLeftRadius };
    });
    expect(buttonStyle.bg, "olive primary pill #46521A").toBe("rgb(70, 82, 26)");
    expect(buttonStyle.color).toBe("rgb(255, 255, 255)");
    expect(buttonStyle.h).toBeGreaterThanOrEqual(52);
    expect(buttonStyle.radius).toBe("999px");
    const titleStyle = await page.getByRole("heading", { level: 1 }).evaluate((el) => {
      const cs = getComputedStyle(el);
      return { family: cs.fontFamily.toLowerCase(), weight: cs.fontWeight, size: parseFloat(cs.fontSize), tracking: cs.letterSpacing };
    });
    expect(titleStyle.family).toContain("literata");
    expect(titleStyle.weight).toBe("400");
    expect(titleStyle.size).toBeCloseTo(44, 0);
    expect(parseFloat(titleStyle.tracking)).toBeLessThan(0);

    await expect(page.getByTestId("welcome-onboarding")).not.toContainText("Who made this");

    // Secondary pill: white fill, ink text, 1.5px ink border, pill radius.
    const linkStyle = await realCall.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        bg: cs.backgroundColor,
        color: cs.color,
        borderColor: cs.borderTopColor,
        radius: cs.borderTopLeftRadius,
        size: parseFloat(cs.fontSize),
        weight: cs.fontWeight,
      };
    });
    expect(linkStyle.bg).toBe("rgb(255, 255, 255)");
    expect(linkStyle.color).toBe("rgb(19, 20, 15)");
    expect(linkStyle.borderColor).toBe("rgb(19, 20, 15)");
    expect(linkStyle.radius).toBe("999px");
    expect(linkStyle.size).toBeCloseTo(18, 1);
    expect(linkStyle.weight).toBe("700");

    // Plain words only.
    const text = (await page.locator("main").innerText()).toLowerCase();
    for (const banned of [" ai ", "transcript", "session", "analysis", "sync"]) {
      expect(` ${text} `).not.toContain(banned);
    }
  });

  test("one-screen rule: 390x844, 360x780 at 200% and 1280x800 without scrolling; exact phone order", async ({
    page,
  }) => {
    // 390x844 at 100%, 175% and 200% (#292: the full subline stays at 175% too).
    for (const step of [0, 3, 4] as const) {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await page.goto(WELCOME);
      await waitForHydration(page);
      await page.getByTestId("welcome-onboarding").waitFor();
      const m = await page.evaluate(() => {
        const h = document.documentElement.scrollHeight - window.innerHeight;
        const sub = document.querySelector<HTMLElement>('[data-testid="onboarding-subline"]')!;
        const subFirst = document.querySelector<HTMLElement>('[data-testid="onboarding-subline-first"]')!;
        const subRest = document.querySelector<HTMLElement>('[data-testid="onboarding-subline-rest"]')!;
        const pill = document.querySelector<HTMLElement>('[data-testid="welcome-try-sample"]')!;
        const link = document.querySelector('[data-testid="welcome-start-real-call"]')!.getBoundingClientRect();
        const privacy = document.querySelector<HTMLElement>('[data-testid="onboarding-privacy"]')!.getBoundingClientRect();
        const h1 = document.querySelector("h1")!;
        const cs = getComputedStyle(pill);
        const cap = document.querySelector('[data-testid="onboarding-capture"]')!;
        const how = document.querySelector('[data-testid="onboarding-row-speaker"]')!;
        return {
          overflow: h,
          subVisible: getComputedStyle(sub).display !== "none",
          subFirstVisible: getComputedStyle(subFirst).display !== "none",
          subRestVisible: getComputedStyle(subRest).display !== "none",
          subFirstText: subFirst.textContent?.trim() ?? "",
          pillFont: parseFloat(cs.fontSize),
          pillH: pill.getBoundingClientRect().height,
          pillBottom: pill.getBoundingClientRect().bottom,
          linkBottom: link.bottom,
          privacyBottom: privacy.bottom,
          titleFont: parseFloat(getComputedStyle(h1).fontSize),
          howVisible: how.getClientRects().length > 0,
          captureVisible: getComputedStyle(cap).display !== "none",
        };
      });
      expect(m.overflow, `390x844 step ${step}: no vertical scroll`).toBeLessThanOrEqual(0);
      expect(m.howVisible, `step ${step}: no How it works on phones`).toBe(false);
      expect(m.pillBottom).toBeLessThanOrEqual(844);
      expect(m.linkBottom).toBeLessThanOrEqual(844);
      expect(m.privacyBottom).toBeLessThanOrEqual(844);
      // Exact, so 100% can't grow. At 200% the sentence under it doubles, so the headline grows a little.
      expect(m.titleFont, `step ${step}: headline size`).toBe({ 0: 44, 3: 44, 4: 52 }[step]);
      expect(m.subVisible, `step ${step}: value line stays visible`).toBe(true);
      expect(m.subFirstVisible, `step ${step}: first sentence shown`).toBe(true);
      expect(m.subFirstText).toBe(SUBLINE_FIRST);
      expect(m.subRestVisible, `step ${step}: full subline stays visible`).toBe(true);
      if (step === 0) {
        expect(m.captureVisible, "100%: tablet frame shown").toBe(true);
      } else {
        expect(m.captureVisible, `step ${step}: tablet frame hidden on phone`).toBe(false);
        // Issue 375: the buttons grow with the text now, 18px times the step.
        expect(m.pillFont, `step ${step}: button text is 18px times the step`).toBeCloseTo(
          18 * (1 + step * 0.25),
          0,
        );
        expect(m.pillH).toBeGreaterThanOrEqual(60);
      }
    }

    // 360x780 at 175% and 200%: issue 375's rule. The words scroll above the pinned bar
    // with the pill while any are hidden; the bar un-pins only where fewer than three
    // lines would show above the pill. The privacy line now comes before the buttons.
    for (const step of [3, 4] as const) {
      await page.setViewportSize({ width: 360, height: 780 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await page.goto(WELCOME);
      await waitForHydration(page);
      await page.getByTestId("welcome-onboarding").waitFor();
      await page.waitForTimeout(150);
      const order = await page.evaluate(() => {
        const r = (el: Element | null) => {
          const b = el!.getBoundingClientRect();
          return { top: Math.round(b.top), bottom: Math.round(b.bottom) };
        };
        const parts = [
          ["top-bar", document.querySelector('[data-testid="top-bar"]')],
          ["headline", document.querySelector("h1")],
          ["subline", document.querySelector('[data-testid="onboarding-subline"]')],
          ["privacy", document.querySelector('[data-testid="onboarding-privacy"]')],
          ["pill", document.querySelector('[data-testid="welcome-try-sample"]')],
          ["real-call", document.querySelector('[data-testid="welcome-start-real-call"]')],
        ] as const;
        return {
          overflow: document.documentElement.scrollHeight - window.innerHeight,
          fit: document.querySelector<HTMLElement>('[data-testid="welcome-onboarding"]')!.dataset.barFit!,
          pillShown: !!document.querySelector('[data-testid="more-below"]'),
          subText: (document.querySelector<HTMLElement>('[data-testid="onboarding-subline"]')?.innerText ?? "").trim(),
          boxes: parts.map(([name, el]) => ({ name, ...r(el) })),
        };
      });
      expect(order.subText).toBe(SUBLINE);
      expect(order.pillShown, `360x780 step ${step}: the pill exactly when the bar pins`).toBe(order.fit !== "fits");
      // In every state the words keep their order; the bar sits apart (pinned) or
      // below (unpinned), so the buttons are checked on screen instead.
      for (let i = 1; i <= 3; i += 1) {
        expect(order.boxes[i].top, `${order.boxes[i].name} after ${order.boxes[i - 1].name}`).toBeGreaterThanOrEqual(
          order.boxes[i - 1].bottom - 1,
        );
      }
      if (order.fit !== "unpinned") {
        expect(order.overflow, `360x780 step ${step}: no page scroll`).toBeLessThanOrEqual(0);
        for (const b of order.boxes) {
          expect(b.bottom, `${b.name} on screen at 360x780 step ${step}`).toBeLessThanOrEqual(780);
          expect(b.top, `${b.name} on screen at 360x780 step ${step}`).toBeGreaterThanOrEqual(0);
        }
      } else {
        // Unpinned: the page scrolls, so the buttons are reached at the bottom.
        const bottom = await page.evaluate(() => {
          scrollTo(0, document.documentElement.scrollHeight);
          const r = (sel: string) => {
            const b = document.querySelector(sel)!.getBoundingClientRect();
            return { top: Math.round(b.top), bottom: Math.round(b.bottom) };
          };
          return [r('[data-testid="welcome-try-sample"]'), r('[data-testid="welcome-start-real-call"]')];
        });
        for (const [i, b] of bottom.entries()) {
          expect(b.bottom, `button ${i} reached at 360x780 step ${step}`).toBeLessThanOrEqual(780);
          expect(b.top, `button ${i} reached at 360x780 step ${step}`).toBeGreaterThanOrEqual(0);
        }
      }
    }

    // 1280x800 and 820x1180 at 100% and 200%: no scroll; How it works hides at 200% on laptop.
    for (const size of [
      { w: 820, h: 1180 },
      { w: 1280, h: 800 },
    ] as const) {
      for (const step of [0, 4] as const) {
        await page.setViewportSize({ width: size.w, height: size.h });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(WELCOME);
        await waitForHydration(page);
        await page.getByTestId("welcome-onboarding").waitFor();
        const m = await page.evaluate(() => ({
          overflow: document.documentElement.scrollHeight - window.innerHeight,
          howVisible: document.querySelector('[data-testid="onboarding-row-speaker"]')!.getClientRects().length > 0,
        }));
        expect(m.overflow, `${size.w}x${size.h} step ${step}: no vertical scroll`).toBeLessThanOrEqual(0);
        if (size.w >= 600) expect(m.howVisible, `${size.w} step ${step}: How it works at 100%, hidden at 200%`).toBe(step === 0);
      }
    }
  });

  test("Try a sample call marks the first visit done, starts the sample and stores no helper", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(WELCOME);
    await waitForHydration(page);
    await page.getByTestId("welcome-try-sample").click();
    await expect(page).toHaveURL(/\/(demo|listening)/);
    expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
    const helper = await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { getHelper(): Promise<unknown> } }).__myCallHelperDb;
      return db.getHelper();
    });
    expect(helper).toBeUndefined();
    await page.goto(MY_CALLS);
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  });

  test("the real-call link marks the first visit done and opens the microphone step", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(WELCOME);
    await waitForHydration(page);
    await page.getByTestId("welcome-start-real-call").click();
    await expect(page).toHaveURL(/\/allow-microphone$/);
    expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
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

test.describe("real-call link with the microphone already allowed", () => {
  test.use({ returningVisitor: false, allowedConsoleErrors: [/502|Bad Gateway|500|Internal Server Error/] });
  test("goes straight to Listening", async ({ page }) => {
    await page.addInitScript(() => {
      const md = navigator.mediaDevices;
      if (md) md.getUserMedia = () => Promise.reject(new DOMException("denied in test", "NotAllowedError"));
      navigator.permissions.query = (async () => ({ state: "granted" }) as PermissionStatus) as typeof navigator.permissions.query;
    });
    await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 502, body: "" }));
    await page.route("https://api.openai.com/**", (route) => route.abort());
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(WELCOME);
    await waitForHydration(page);
    await page.getByTestId("welcome-start-real-call").click();
    await expect(page).toHaveURL(/\/listening$/);
    expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
  });
});

test.describe("How to use this and empty My calls", () => {
  // Issue 282: "How to use this" links to /help, which lands with issue 283; allow its 404 for now.
  test.use({ allowedConsoleErrors: [/404/] });
  test("Help opens from the top bar; How to use this is gone; empty My calls hides person button and shows three numbered steps", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    // Gap (c): no round "+" / person button on empty My calls until the first call exists.
    await expect(page.getByTestId("helper-line")).toHaveCount(0);
    // Gap (d): three numbered steps above Start listening instead of "No calls yet…".
    const empty = page.getByTestId("call-list-empty");
    await expect(empty).toBeVisible();
    await expect(empty).not.toContainText("No calls yet");
    await expect(empty).toContainText("Phone on speaker");
    await expect(empty).toContainText("I write the call down");
    await expect(empty).toContainText("Hang up on STOP");
    // Issue 282: on laptop Start listening is the title-row pill, above the steps.
    const titleRowFirst = await page.evaluate(() => {
      const steps = document.querySelector('[data-testid="call-list-empty"]')!.getBoundingClientRect();
      const start = document.querySelector('[data-testid="start-card"]')!.getBoundingClientRect();
      const title = document.querySelector('[data-testid="my-calls-screen"] h1')!;
      return { startInTitle: title.parentElement!.contains(document.querySelector('[data-testid="start-card"]')!), below: start.bottom <= steps.top + 1 };
    });
    expect(titleRowFirst.startInTitle, "Start listening is in the title row on laptop").toBe(true);
    expect(titleRowFirst.below, "the empty steps sit below the title row").toBe(true);
    // Designer fix on PR #277: empty My calls steps scale up with --text-scale, links cap at 28px,
    // and 360x780 at 200% stays on one screen with all steps + links + Start listening visible.
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-list-empty")).toBeVisible();
    const at100 = await page.evaluate(() => {
      const title = document.querySelector<HTMLElement>('[data-testid="empty-step-speaker"] p')!;
      const line = document.querySelectorAll<HTMLElement>('[data-testid="empty-step-speaker"] p')[1]!;
      const steps = document.querySelector('[data-testid="call-list-empty"]')!.getBoundingClientRect();
      const start = document.querySelector('[data-testid="start-card"]')!.getBoundingClientRect();
      return { titlePx: parseFloat(getComputedStyle(title).fontSize), linePx: parseFloat(getComputedStyle(line).fontSize), stepsAboveStart: steps.bottom <= start.top + 1 };
    });
    expect(at100.stepsAboveStart, "on phone the three steps sit above the pinned Start listening").toBe(true);
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-list-empty")).toBeVisible();
    const at200 = await page.evaluate(() => {
      const stepsEl = document.querySelector<HTMLElement>('[data-testid="call-list-empty"]')!;
      const title = document.querySelector<HTMLElement>('[data-testid="empty-step-speaker"] p')!;
      const line = document.querySelectorAll<HTMLElement>('[data-testid="empty-step-speaker"] p')[1]!;
      const sample = document.querySelector<HTMLElement>('[data-testid="try-sample-call"]')!;
      const start = document.querySelector<HTMLElement>('[data-testid="start-card"]')!.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollHeight - window.innerHeight,
        stepsScroll: stepsEl.scrollHeight - stepsEl.clientHeight,
        titlePx: parseFloat(getComputedStyle(title).fontSize),
        linePx: parseFloat(getComputedStyle(line).fontSize),
        samplePx: parseFloat(getComputedStyle(sample).fontSize),
        startTop: start.top,
      };
    });
    expect(at200.overflow, "360x780 200% empty My calls: no page scroll").toBeLessThanOrEqual(0);
    expect(at200.stepsScroll, "360x780 200% empty My calls: all 3 steps fit without scrolling").toBeLessThanOrEqual(1);
    expect(at200.titlePx, "step title scales up at 200%").toBeGreaterThan(at100.titlePx);
    expect(at200.linePx, "step line scales up at 200%").toBeGreaterThan(at100.linePx);
    expect(at200.samplePx, "Try a sample call caps at 28px").toBeLessThanOrEqual(28);

    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.reload();
    await waitForHydration(page);
    // Issue 282 item 6: how-to link removed from My calls; Help opens from the top bar.
    await expect(page.getByTestId("how-to-use")).toHaveCount(0);
    await page.getByTestId("top-bar-help").click();
    await expect(page).toHaveURL(/\/help$/);
    await expect(page.getByTestId("help-screen")).toBeVisible();
    // Returning visitor: the top bar's My calls button goes back.
    await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
    await page.getByTestId("top-bar-my-calls").click();
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  });

  test("empty My calls hides search and the person row; a saved call shows both", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("call-list-empty")).toBeVisible();
    await expect(page.getByTestId("call-search")).toHaveCount(0);
    await expect(page.getByTestId("helper-line")).toHaveCount(0);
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
    const person = page.getByTestId("helper-line");
    await expect(person).toBeVisible();
    await expect(person).toHaveAttribute("href", /\/welcome\?mode=edit$/);
    await expect(person).toContainText("Add someone to call");
    // Issue 282: search opens in place from the round button.
    await expect(page.getByTestId("call-search")).toHaveCount(0);
    await page.getByTestId("search-button").click();
    await expect(page.getByTestId("call-search")).toBeVisible();
  });
});

test.describe("French and Spanish behind the review flags", () => {
  test("every new onboarding fr/es key is flagged false; the live gate offers only reviewed languages", () => {
    const newKeys = [
      "welcome.onboarding.headline",
      "welcome.onboarding.subline",
      "welcome.onboarding.realCall",
      "welcome.onboarding.privacy",
      "welcome.onboarding.howTitle",
      "welcome.onboarding.rows.speaker.title",
      "welcome.onboarding.rows.speaker.line",
      "welcome.onboarding.rows.notes.title",
      "welcome.onboarding.rows.notes.line",
      "welcome.onboarding.rows.stop.title",
      "welcome.onboarding.rows.stop.line",
      "myCalls.personAdd",
      "myCalls.personAddCall",
      "myCalls.personAddEmail",
      "myCalls.personSavedCall",
      "myCalls.personSavedEmail",
    ] as const;
    for (const lang of ["fr", "es"] as const) {
      for (const key of newKeys) expect(REVIEWED[lang][key as keyof (typeof REVIEWED)["fr"]], `${lang} ${key}`).toBe(false);
      expect(isReviewed(lang), `${lang} is unreviewed while new keys are false`).toBe(false);
    }
    expect(offeredLangs()).toEqual(reviewedLangs());
    expect(offeredLangs()).toEqual(["en"]);
    expect(Object.keys(en.welcome.onboarding)).toEqual(["headline", "subline", "realCall", "privacy", "howTitle", "rows"]);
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
      await expect(page.locator("h2")).toHaveText(t.welcome.onboarding.howTitle);
      await expect(page.getByTestId("onboarding-row-speaker")).toContainText(t.welcome.onboarding.rows.speaker.title);
      await expect(page.getByTestId("onboarding-row-notes")).toContainText(t.welcome.onboarding.rows.notes.title);
      await expect(page.getByTestId("onboarding-row-stop")).toContainText(t.welcome.onboarding.rows.stop.title);
      await expect(page.getByTestId("welcome-try-sample")).toHaveText(t.myCalls.trySample);
      await expect(page.getByTestId("welcome-start-real-call")).toHaveText(t.welcome.onboarding.realCall);
      const text = await page.locator("main").innerText();
      for (const english of [
        HEADLINE,
        SUBLINE,
        "How it works",
        "Phone on speaker",
        "I write the call down",
        "Hang up on STOP",
      ]) {
        expect(text, `${lang} leaks "${english}"`).not.toContain(english);
      }
    });
  }
});
