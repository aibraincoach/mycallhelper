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

  test("shows the headline, one black Try a sample call pill, one Listening capture and three plain rows", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 780 });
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

    // One real Listening capture in a window frame (16px radius, soft window shadow), no
    // illustration. Phone (<600px): no How it works; the capture takes the room left under the
    // privacy line, stacked under the intro, with the 48px bottom fade mask.
    await expect(page.locator("main img")).toHaveCount(1);
    await expect(page.locator("main img").nth(0)).toHaveAttribute(
      "src",
      /\/mycallhelper\/brand\/onboarding-listening\.png$/,
    );
    const capture = page.getByTestId("onboarding-capture");
    await expect(capture).toBeVisible();
    await expect(capture).toHaveAttribute("data-hidden", "false");
    const captureStyle = await capture.evaluate((el) => {
      const cs = getComputedStyle(el);
      const mask = el.querySelector<HTMLElement>("[class*='windowMask']")!;
      const mcs = getComputedStyle(mask);
      return {
        shadow: cs.boxShadow,
        radius: cs.borderTopLeftRadius,
        w: el.getBoundingClientRect().width,
        h: el.getBoundingClientRect().height,
        mask: mcs.maskImage || mcs.webkitMaskImage,
      };
    });
    expect(captureStyle.shadow).not.toBe("none");
    expect(captureStyle.radius).toBe("16px");
    expect(captureStyle.w).toBeGreaterThanOrEqual(240);
    expect(captureStyle.h).toBeGreaterThanOrEqual(160);
    expect(captureStyle.mask).toContain("48px");
    const stacked = await page.evaluate(() => {
      const intro = document.querySelector('[data-testid="welcome-onboarding"] > div > div')!.getBoundingClientRect();
      const win = document.querySelector('[data-testid="onboarding-capture"]')!.getBoundingClientRect();
      return win.top >= intro.bottom - 1 && win.bottom <= window.innerHeight + 0.5;
    });
    expect(stacked, "capture sits under the intro and inside the phone screen").toBe(true);
    await expect(page.getByTestId("onboarding-row-speaker")).toBeHidden();
    await expect(page.getByRole("heading", { level: 2 })).toBeHidden();

    // Laptop: the capture is the right column; How it works is one row of three columns
    // (serif numeral, bold step, muted line, 24px gap, no hairlines).
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(capture).toBeVisible();
    const wide = await page.evaluate(() => {
      const intro = document.querySelector('[data-testid="welcome-onboarding"] > div > div')!.getBoundingClientRect();
      const win = document.querySelector('[data-testid="onboarding-capture"]')!.getBoundingClientRect();
      const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="onboarding-row-"]'));
      const list = document.querySelector('[data-testid="welcome-onboarding"] ol')!;
      const lcs = getComputedStyle(list);
      return {
        right: win.left >= intro.right,
        cols: lcs.gridTemplateColumns.split(" ").length,
        gap: lcs.columnGap,
        rowTops: rows.map((r) => Math.round(r.getBoundingClientRect().top)),
        borders: rows.map((r) => getComputedStyle(r).borderTopWidth),
        bgs: rows.map((r) => getComputedStyle(r).backgroundColor),
        shadows: rows.map((r) => getComputedStyle(r).boxShadow),
      };
    });
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["How it works"]);
    expect(wide.right, "capture is the right column on laptop").toBe(true);
    expect(wide.cols).toBe(3);
    expect(wide.gap).toBe("24px");
    expect(new Set(wide.rowTops).size, "three columns in one row").toBe(1);
    expect(wide.borders).toEqual(["0px", "0px", "0px"]);
    expect(wide.bgs).toEqual(["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)"]);
    expect(wide.shadows).toEqual(["none", "none", "none"]);
    await page.setViewportSize({ width: 390, height: 780 });

    // Three plain columns with serif numerals, no cards and no icons, in order.
    const rows = [
      ["speaker", "1", "Put the call on speaker", "Keep this page open next to the phone."],
      ["notes", "2", "Read the notes as you talk", "Big, plain words, written as the call goes."],
      ["stop", "3", "Hang up on STOP", "Then call someone you trust."],
    ] as const;
    for (const [key, num, title, line] of rows) {
      const row = page.getByTestId(`onboarding-row-${key}`);
      await expect(row).toContainText(title);
      await expect(row).toContainText(line);
      const m = await row.evaluate((el) => {
        const numEl = el.querySelector("[class*='howNum']")!;
        const cs = getComputedStyle(numEl);
        return {
          num: numEl.textContent?.trim(),
          numFamily: cs.fontFamily.toLowerCase(),
          numWeight: cs.fontWeight,
          icons: el.querySelectorAll("svg, img").length,
        };
      });
      expect(m.num).toBe(num);
      expect(m.numFamily).toContain("literata");
      expect(m.numWeight).toBe("400");
      expect(m.icons).toBe(0);
    }

    // The action is the black pill; reading text is Atkinson, the title Literata 400.
    const buttonStyle = await button.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color, h: el.getBoundingClientRect().height, radius: cs.borderTopLeftRadius };
    });
    expect(buttonStyle.bg).toBe("rgb(19, 20, 15)");
    expect(buttonStyle.color).toBe("rgb(255, 255, 255)");
    expect(buttonStyle.h).toBeGreaterThanOrEqual(56);
    expect(buttonStyle.radius).toBe("999px");
    const titleStyle = await page.getByRole("heading", { level: 1 }).evaluate((el) => {
      const cs = getComputedStyle(el);
      return { family: cs.fontFamily.toLowerCase(), weight: cs.fontWeight, size: parseFloat(cs.fontSize), tracking: cs.letterSpacing };
    });
    expect(titleStyle.family).toContain("literata");
    expect(titleStyle.weight).toBe("400");
    expect(titleStyle.size).toBeCloseTo(40, 0);
    expect(parseFloat(titleStyle.tracking)).toBeLessThan(0);
    const readingFamily = await page.getByTestId("onboarding-row-speaker").locator("p").first().evaluate(
      (el) => getComputedStyle(el).fontFamily,
    );
    expect(readingFamily.toLowerCase()).toContain("atkinson");
    expect(readingFamily.toLowerCase()).not.toContain("literata");

    // Nothing about who made it yet (held for owner confirmation).
    await expect(page.getByTestId("welcome-onboarding")).not.toContainText("Who made this");

    // The real-call link sits under the pill: ink, 18px, 700, underlined.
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
    expect(linkStyle.size).toBeCloseTo(18, 1);
    expect(linkStyle.weight).toBe("700");
    expect(linkStyle.decoration).toContain("underline");

    // On a 390x780 phone both the main button and the real-call link are on screen without
    // scrolling or hunting.
    const box = (await button.boundingBox())!;
    const linkBox = (await realCall.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(780);
    expect(linkBox.y + linkBox.height).toBeLessThanOrEqual(780);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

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
          captureHidden: cap.getAttribute("data-hidden"),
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
        expect(m.captureHidden).toBe("false");
      } else {
        expect(m.subRestVisible, "200%: only first sentence shown").toBe(false);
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
  test("How to use this on My calls reopens the front page; empty My calls hides person button and shows three numbered steps above Start listening", async ({ page }) => {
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
    const above = await page.evaluate(() => {
      const steps = document.querySelector('[data-testid="call-list-empty"]')!.getBoundingClientRect();
      const start = document.querySelector('[data-testid="start-card"]')!.getBoundingClientRect();
      return steps.bottom <= start.top + 1;
    });
    expect(above, "three numbered steps sit above Start listening").toBe(true);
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
      return { titlePx: parseFloat(getComputedStyle(title).fontSize), linePx: parseFloat(getComputedStyle(line).fontSize) };
    });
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
    await page.getByTestId("how-to-use").click();
    await expect(page).toHaveURL(/\/mycallhelper\/welcome$/);
    await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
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
    await expect(page.getByTestId("call-search")).toBeVisible();
    const person = page.getByTestId("helper-line");
    await expect(person).toBeVisible();
    await expect(person).toHaveAttribute("href", /\/mycallhelper\/welcome\?mode=edit$/);
    await expect(person.locator('[aria-hidden="true"]')).toHaveText("Your person");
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
