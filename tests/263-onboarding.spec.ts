import { expect, test } from "./fixtures";
import { APP, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { en, isReviewed, messages, offeredLangs, REVIEWED, reviewedLangs } from "../lib/i18n";

// Issue 263 (designer 18:51Z–02:55Z Granola front page): headline "A calm second pair of
// ears on every phone call.", one muted value line, a black pill "Try a sample call" and the
// underlined ink real-call link; one real Listening capture in a window frame; "How it works"
// as three plain rows with serif numerals, no cards. No carousel, no "Who made this" yet.
// How to use this on My calls reopens it. Empty My calls hides search. New fr/es strings stay
// behind REVIEWED=false flags.

const WELCOME = "/mycallhelper/welcome";
const HEADLINE = "A calm second pair of ears on every phone call.";
const SUBLINE_FIRST = "Put your phone on speaker, next to this screen.";
const SUBLINE =
  "Put your phone on speaker, next to this screen. I write down what's said and tell you to hang up if it sounds like a scam.";

test.describe("front page (first visit)", () => {
  test.use({ returningVisitor: false });

  test("shows the headline, black Try a sample call pill, painted scene with whole product pieces, and tinted step strip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(WELCOME);
    await waitForHydration(page);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
    await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
    await expect(page.getByTestId("welcome-onboarding")).toContainText(SUBLINE);

    // One black pill: Try a sample call (no Start listening, no carousel, no competing action).
    const button = page.getByTestId("welcome-try-sample");
    await expect(button).toHaveText("Try a sample call");
    await expect(button).toHaveAttribute("href", /\/mycallhelper\/demo$/);
    await expect(page.locator("main a")).toHaveText(["Try a sample call"]);
    await expect(page.locator("main button")).toHaveText(["Or start listening on a real call"]);
    await expect(page.getByRole("button", { name: /Skip|Next|Back/ })).toHaveCount(0);
    await expect(page.getByTestId("top-bar-my-calls")).toHaveCount(0);
    await expect(page.locator("form, input")).toHaveCount(0);

    // Issue 278: painted hillside scene SVG holding whole Listening window + STOP card (never cropped).
    const capture = page.getByTestId("onboarding-capture");
    await expect(capture).toBeVisible();
    await expect(page.getByTestId("scene-listening-window")).toBeVisible();
    await expect(page.getByTestId("scene-stop-card")).toBeVisible();
    const phoneScene = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-testid="onboarding-capture"]')!.getBoundingClientRect();
      const win = document.querySelector<HTMLElement>('[data-testid="scene-listening-window"]')!.getBoundingClientRect();
      const bar = document.querySelector<HTMLElement>('[data-testid="scene-window-bar"]')!.getBoundingClientRect();
      const stop = document.querySelector<HTMLElement>('[data-testid="scene-stop-card"]')!.getBoundingClientRect();
      const privacy = document.querySelector<HTMLElement>('[data-testid="onboarding-privacy"]')!.getBoundingClientRect();
      const overlaps =
        win.left < stop.right - 1 &&
        stop.left < win.right - 1 &&
        win.top < stop.bottom - 1 &&
        stop.top < win.bottom - 1;
      const barOverlapsStop =
        bar.left < stop.right - 1 &&
        stop.left < bar.right - 1 &&
        bar.top < stop.bottom - 1 &&
        stop.top < bar.bottom - 1;
      return {
        panelH: panel.height,
        panelRadius: getComputedStyle(document.querySelector('[data-testid="onboarding-capture"]')!).borderTopLeftRadius,
        winInside: win.top >= panel.top - 1 && win.bottom <= panel.bottom + 1 && win.left >= panel.left - 1 && win.right <= panel.right + 1,
        stopInside: stop.top >= panel.top - 1 && stop.bottom <= panel.bottom + 1 && stop.left >= panel.left - 1 && stop.right <= panel.right + 1,
        overlaps,
        barOverlapsStop,
        privacyUnderPanel: privacy.top >= panel.bottom - 1 && privacy.bottom <= window.innerHeight + 1,
        overflow: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    expect(phoneScene.overflow, "390x844 phone: 0px scroll").toBeLessThanOrEqual(0);
    expect(phoneScene.panelRadius).toBe("20px");
    expect(phoneScene.panelH).toBeGreaterThanOrEqual(240);
    expect(phoneScene.winInside, "phone Listening window is whole inside panel").toBe(true);
    expect(phoneScene.stopInside, "phone STOP card is whole inside panel").toBe(true);
    expect(phoneScene.overlaps, "phone Listening window and STOP card do not overlap").toBe(false);
    expect(phoneScene.barOverlapsStop, "phone STOP card does not cover Stop listening bar").toBe(false);
    expect(phoneScene.privacyUnderPanel, "phone privacy line sits under the panel inside viewport").toBe(true);
    await expect(page.getByTestId("onboarding-row-speaker")).toBeHidden();

    // Laptop (1440x900, 1280x800, 1180x820): two-column hero with phone + window + STOP card,
    // no overlap with Stop listening bar, and tinted 3-column How it works strip in one screen.
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1180, height: 820 },
    ] as const) {
      await page.setViewportSize(vp);
      await expect(capture).toBeVisible();
      const wide = await page.evaluate(() => {
        const intro = document.querySelector<HTMLElement>('[data-testid="welcome-onboarding"] > div > div')!.getBoundingClientRect();
        const panel = document.querySelector<HTMLElement>('[data-testid="onboarding-capture"]')!.getBoundingClientRect();
        const win = document.querySelector<HTMLElement>('[data-testid="scene-listening-window"]')!.getBoundingClientRect();
        const bar = document.querySelector<HTMLElement>('[data-testid="scene-window-bar"]')!.getBoundingClientRect();
        const phone = document.querySelector<HTMLElement>('[data-testid="scene-phone"]')!.getBoundingClientRect();
        const stop = document.querySelector<HTMLElement>('[data-testid="scene-stop-card"]')!.getBoundingClientRect();
        const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="onboarding-row-"]'));
        const list = document.querySelector('[data-testid="welcome-onboarding"] ol')!;
        const lcs = getComputedStyle(list);
        const barOverlapsStop =
          bar.left < stop.right - 1 &&
          stop.left < bar.right - 1 &&
          bar.top < stop.bottom - 1 &&
          stop.top < bar.bottom - 1;
        return {
          overflow: document.documentElement.scrollHeight - window.innerHeight,
          right: panel.left >= intro.right - 1,
          cols: lcs.gridTemplateColumns.split(" ").length,
          gap: lcs.columnGap,
          rowTops: rows.map((r) => Math.round(r.getBoundingClientRect().top)),
          winInside: win.top >= panel.top - 1 && win.bottom <= panel.bottom + 1,
          phoneInside: phone.top >= panel.top - 1 && phone.bottom <= panel.bottom + 1 && phone.width > 100,
          stopInside: stop.top >= panel.top - 1 && stop.bottom <= panel.bottom + 1,
          barOverlapsStop,
        };
      });
      expect(wide.overflow, `${vp.width}x${vp.height}: fits one screen`).toBeLessThanOrEqual(0);
      expect(wide.right, `${vp.width}x${vp.height}: scene panel is right column`).toBe(true);
      expect(wide.cols).toBe(3);
      expect(wide.gap).toBe("32px");
      expect(new Set(wide.rowTops).size, "three columns in one row").toBe(1);
      expect(wide.winInside, `${vp.width}x${vp.height}: window whole`).toBe(true);
      expect(wide.phoneInside, `${vp.width}x${vp.height}: speaker phone whole`).toBe(true);
      expect(wide.stopInside, `${vp.width}x${vp.height}: STOP card whole`).toBe(true);
      expect(wide.barOverlapsStop, `${vp.width}x${vp.height}: STOP card does not cover Stop listening bar`).toBe(false);
    }

    // Three columns with 40px tinted circles and Literata 500 numerals, in order.
    const rows = [
      ["speaker", "1", "Put the call on speaker", "Keep this page open next to the phone.", "rgb(238, 240, 223)"],
      ["notes", "2", "Read the notes as you talk", "Big, plain words, written as the call goes.", "rgb(230, 240, 225)"],
      ["stop", "3", "Hang up on STOP", "Then call someone you trust.", "rgb(248, 225, 222)"],
    ] as const;
    for (const [key, num, title, line, bg] of rows) {
      const row = page.getByTestId(`onboarding-row-${key}`);
      await expect(row).toContainText(title);
      await expect(row).toContainText(line);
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
      expect(m.numSize).toBe(40);
      expect(m.icons).toBe(0);
    }

    // Body font stack puts Inter Digits first for plain unslashed zeros, then Atkinson for letters.
    const readingFamily = await page.getByTestId("onboarding-row-speaker").locator("p").first().evaluate(
      (el) => getComputedStyle(el).fontFamily.toLowerCase(),
    );
    expect(readingFamily).toContain("inter digits");
    expect(readingFamily).toContain("atkinson");
    expect(readingFamily).not.toContain("literata");

    // Back to 390x844 phone to check title, button, real-call link, and plain words.
    await page.setViewportSize({ width: 390, height: 844 });
    const buttonStyle = await button.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color, h: el.getBoundingClientRect().height, radius: cs.borderTopLeftRadius };
    });
    expect(buttonStyle.bg).toBe("rgb(19, 20, 15)");
    expect(buttonStyle.color).toBe("rgb(255, 255, 255)");
    expect(buttonStyle.h).toBeGreaterThanOrEqual(48);
    expect(buttonStyle.radius).toBe("999px");
    const titleStyle = await page.getByRole("heading", { level: 1 }).evaluate((el) => {
      const cs = getComputedStyle(el);
      return { family: cs.fontFamily.toLowerCase(), weight: cs.fontWeight, size: parseFloat(cs.fontSize), tracking: cs.letterSpacing };
    });
    expect(titleStyle.family).toContain("literata");
    expect(titleStyle.weight).toBe("400");
    expect(titleStyle.size).toBeCloseTo(34, 0);
    expect(parseFloat(titleStyle.tracking)).toBeLessThan(0);

    // Nothing about who made it yet (held for owner confirmation).
    await expect(page.getByTestId("welcome-onboarding")).not.toContainText("Who made this");

    // The real-call link sits under the pill: ink, 700, underlined.
    const realCall = page.getByTestId("welcome-start-real-call");
    await expect(realCall).toHaveText("Or start listening on a real call");
    const linkStyle = await realCall.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        color: cs.color,
        size: parseFloat(cs.fontSize),
        weight: cs.fontWeight,
        decoration: cs.textDecorationLine,
      };
    });
    expect(linkStyle.color).toBe("rgb(19, 20, 15)");
    expect(linkStyle.size).toBeCloseTo(16, 1);
    expect(linkStyle.weight).toBe("700");
    expect(linkStyle.decoration).toContain("underline");

    // Plain words only.
    const text = (await page.locator("main").innerText()).toLowerCase();
    for (const banned of [" ai ", "transcript", "session", "analysis", "sync"]) {
      expect(` ${text} `).not.toContain(banned);
    }
  });

  test("one-screen rule: 390x844, 360x780 at 200% and 1280x800 without scrolling; exact phone order", async ({
    page,
  }) => {
    // 390x844 at 100% and 200%.
    for (const step of [0, 4] as const) {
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
        const privacy = document.querySelectorAll('[data-testid="welcome-onboarding"] p')[1]!.getBoundingClientRect();
        const h1 = document.querySelector('h1')!;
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
      expect(m.titleFont).toBeLessThanOrEqual(40);
      expect(m.subVisible, `step ${step}: value line stays visible`).toBe(true);
      expect(m.subFirstVisible, `step ${step}: first sentence shown`).toBe(true);
      expect(m.subFirstText).toBe(SUBLINE_FIRST);
      if (step === 0) {
        expect(m.subRestVisible, "100%: second sentence shown").toBe(true);
        expect(m.captureVisible, "100%: picture panel shown").toBe(true);
      } else {
        expect(m.subRestVisible, "200%: only first sentence shown").toBe(false);
        expect(m.captureVisible, "200%: picture panel hidden on phone").toBe(false);
        expect(m.pillFont).toBeLessThanOrEqual(28);
        expect(m.pillH).toBeCloseTo(64, 0);
      }
    }

    // 360x780 at 200%: top bar, headline, first sentence of value line, pill, real-call link, privacy line all on screen, in order.
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(WELCOME);
    await waitForHydration(page);
    await page.getByTestId("welcome-onboarding").waitFor();
    const order = await page.evaluate(() => {
      const r = (el: Element | null) => {
        const b = el!.getBoundingClientRect();
        return { top: Math.round(b.top), bottom: Math.round(b.bottom) };
      };
      const parts = [
        ["top-bar", document.querySelector('[data-testid="top-bar"]')],
        ["headline", document.querySelector("h1")],
        ["subline", document.querySelector('[data-testid="onboarding-subline"]')],
        ["pill", document.querySelector('[data-testid="welcome-try-sample"]')],
        ["real-call", document.querySelector('[data-testid="welcome-start-real-call"]')],
        ["privacy", document.querySelectorAll('[data-testid="welcome-onboarding"] p')[1]],
      ] as const;
      return {
        overflow: document.documentElement.scrollHeight - window.innerHeight,
        subText: (document.querySelector<HTMLElement>('[data-testid="onboarding-subline"]')?.innerText ?? "").trim(),
        boxes: parts.map(([name, el]) => ({ name, ...r(el) })),
      };
    });
    expect(order.overflow, "360x780 200%: no vertical scroll").toBeLessThanOrEqual(0);
    expect(order.subText).toBe(SUBLINE_FIRST);
    for (const b of order.boxes) {
      expect(b.bottom, `${b.name} on screen at 360x780 200%`).toBeLessThanOrEqual(780);
      expect(b.top, `${b.name} on screen at 360x780 200%`).toBeGreaterThanOrEqual(0);
    }
    for (let i = 1; i < order.boxes.length; i += 1) {
      expect(order.boxes[i].top, `${order.boxes[i].name} after ${order.boxes[i - 1].name}`).toBeGreaterThanOrEqual(
        order.boxes[i - 1].bottom - 1,
      );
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

  test("the real-call link marks the first visit done and opens the microphone step", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(WELCOME);
    await waitForHydration(page);
    await page.getByTestId("welcome-start-real-call").click();
    await expect(page).toHaveURL(/\/mycallhelper\/allow-microphone$/);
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
    await expect(page).toHaveURL(/\/mycallhelper\/listening$/);
    expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
  });
});

test.describe("How to use this and empty My calls", () => {
  // Issue 282: "How to use this" links to /help, which lands with issue 283; allow its 404 for now.
  test.use({ allowedConsoleErrors: [/404/] });
  test("How to use this on My calls opens Help; empty My calls hides person button and shows three numbered steps", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(APP);
    await waitForHydration(page);
    // Gap (c): no round "+" / person button on empty My calls until the first call exists.
    await expect(page.getByTestId("helper-line")).toHaveCount(0);
    // Gap (d): three numbered steps above Start listening instead of "No calls yet…".
    const empty = page.getByTestId("call-list-empty");
    await expect(empty).toBeVisible();
    await expect(empty).not.toContainText("No calls yet");
    await expect(empty).toContainText("Put the call on speaker");
    await expect(empty).toContainText("Read the notes as you talk");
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
      const how = document.querySelector<HTMLElement>('[data-testid="how-to-use"]')!;
      const start = document.querySelector<HTMLElement>('[data-testid="start-card"]')!.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollHeight - window.innerHeight,
        stepsScroll: stepsEl.scrollHeight - stepsEl.clientHeight,
        titlePx: parseFloat(getComputedStyle(title).fontSize),
        linePx: parseFloat(getComputedStyle(line).fontSize),
        samplePx: parseFloat(getComputedStyle(sample).fontSize),
        howPx: parseFloat(getComputedStyle(how).fontSize),
        howBottom: how.getBoundingClientRect().bottom,
        startTop: start.top,
      };
    });
    expect(at200.overflow, "360x780 200% empty My calls: no page scroll").toBeLessThanOrEqual(0);
    expect(at200.stepsScroll, "360x780 200% empty My calls: all 3 steps fit without scrolling").toBeLessThanOrEqual(1);
    expect(at200.titlePx, "step title scales up at 200%").toBeGreaterThan(at100.titlePx);
    expect(at200.linePx, "step line scales up at 200%").toBeGreaterThan(at100.linePx);
    expect(at200.samplePx, "Try a sample call caps at 28px").toBeLessThanOrEqual(28);
    expect(at200.howPx, "How to use this caps at 28px").toBeLessThanOrEqual(28);
    expect(at200.howBottom, "links stay clear above Start listening").toBeLessThanOrEqual(at200.startTop + 1);

    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.reload();
    await waitForHydration(page);
    // Issue 282: "How to use this" now links to Help (/help), not the front page.
    await page.getByTestId("how-to-use").click();
    await expect(page).toHaveURL(/\/mycallhelper\/help$/);
    // Returning visitor: the top bar's My calls button goes back.
    await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
    await page.getByTestId("top-bar-my-calls").click();
    await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  });

  test("empty My calls hides search and Your person; a saved call shows both", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(APP);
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
    await expect(person).toHaveAttribute("href", /\/mycallhelper\/welcome\?mode=edit$/);
    await expect(person.locator('[aria-hidden="true"]')).toHaveText("Your person");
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
      "welcome.onboarding.howTitle",
      "welcome.onboarding.rows.speaker.title",
      "welcome.onboarding.rows.speaker.line",
      "welcome.onboarding.rows.notes.title",
      "welcome.onboarding.rows.notes.line",
      "welcome.onboarding.rows.stop.title",
      "welcome.onboarding.rows.stop.line",
      "myCalls.personButton",
    ] as const;
    for (const lang of ["fr", "es"] as const) {
      for (const key of newKeys) expect(REVIEWED[lang][key as keyof (typeof REVIEWED)["fr"]], `${lang} ${key}`).toBe(false);
      expect(isReviewed(lang), `${lang} is unreviewed while new keys are false`).toBe(false);
    }
    expect(offeredLangs()).toEqual(reviewedLangs());
    expect(offeredLangs()).toEqual(["en"]);
    expect(Object.keys(en.welcome.onboarding)).toEqual(["headline", "subline", "realCall", "howTitle", "rows"]);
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
        "Put the call on speaker",
        "Read the notes as you talk",
        "Hang up on STOP",
      ]) {
        expect(text, `${lang} leaks "${english}"`).not.toContain(english);
      }
    });
  }
});
