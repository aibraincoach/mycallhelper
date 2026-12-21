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
const SUBLINE_SHORT = "Put the call on speaker. I tell you to hang up if it sounds like a scam.";
const SUBLINE =
  "Put the call on speaker. I write down what's said, and tell you to hang up if it sounds like a scam.";
const REAL_CALL = "Start listening on a real call";
const REAL_CALL_SHORT = "Listen to a real call";
const PRIVACY_SHORT = "Nothing is recorded.";

test.describe("front page (first visit)", () => {
  test.use({ returningVisitor: false });

  test("shows white page, Free chip, olive pill + ink outline pill, layered bank-call scene, and 30px step strip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(WELCOME);
    await waitForHydration(page);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
    await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
    await expect(page.getByTestId("onboarding-free-chip")).toContainText("Free");
    await expect(page.getByTestId("onboarding-free-chip")).toContainText("No sign-in. Works in your browser.");
    await expect(page.getByTestId("welcome-onboarding")).toContainText(SUBLINE);

    // Olive primary pill + ink outline secondary pill; no carousel or competing form.
    const button = page.getByTestId("welcome-try-sample");
    await expect(button).toHaveText("Try a sample call");
    await expect(button).toHaveAttribute("href", /\/mycallhelper\/demo$/);
    await expect(page.locator("main a")).toHaveText(["Try a sample call"]);
    const realCall = page.getByTestId("welcome-start-real-call");
    await expect(realCall).toHaveText(REAL_CALL, { useInnerText: true });
    await expect(page.getByRole("button", { name: /Skip|Next|Back/ })).toHaveCount(0);
    await expect(page.getByTestId("top-bar-my-calls")).toHaveCount(0);
    await expect(page.locator("form, input")).toHaveCount(0);

    // Issue 278 (9:35 revision): white page, layered bank-call Listening window + lime notepad + STOP phone on 390x844.
    const capture = page.getByTestId("onboarding-capture");
    await expect(capture).toBeVisible();
    await expect(page.getByTestId("scene-notepad")).toBeVisible();
    await expect(page.getByTestId("scene-listening-window")).toBeVisible();
    await expect(page.getByTestId("scene-newest-note")).toBeVisible();
    await expect(page.getByTestId("scene-stop-card")).toBeVisible();
    const phoneScene = await page.evaluate(() => {
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const realBtn = document.querySelector<HTMLElement>('[data-testid="welcome-start-real-call"]')!.getBoundingClientRect();
      const privacy = document.querySelector<HTMLElement>('[data-testid="onboarding-privacy"]')!;
      const privacyRect = privacy.getBoundingClientRect();
      const stageRect = document.querySelector<HTMLElement>('[data-testid="onboarding-capture"]')!.getBoundingClientRect();
      const win = document.querySelector<HTMLElement>('[data-testid="scene-listening-window"]')!.getBoundingClientRect();
      const newest = document.querySelector<HTMLElement>('[data-testid="scene-newest-note"]')!.getBoundingClientRect();
      const stop = document.querySelector<HTMLElement>('[data-testid="scene-stop-card"]')!.getBoundingClientRect();
      const newestOverlapsStop =
        newest.left < stop.right - 1 &&
        stop.left < newest.right - 1 &&
        newest.top < stop.bottom - 1 &&
        stop.top < newest.bottom - 1;
      return {
        bodyBg,
        privacyText: privacy.innerText.trim(),
        privacyBetweenPillsAndStage: privacyRect.top >= realBtn.bottom - 1 && stageRect.top >= privacyRect.bottom - 1,
        winW: win.width,
        winH: win.height,
        stopBottom: stop.bottom,
        newestOverlapsStop,
        newestBg: getComputedStyle(document.querySelector('[data-testid="scene-newest-note"]')!).backgroundColor,
        overflow: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    expect(phoneScene.bodyBg, "white #FFFFFF front page").toBe("rgb(255, 255, 255)");
    expect(phoneScene.privacyText, "phone 100% shows Nothing is recorded.").toBe(PRIVACY_SHORT);
    expect(phoneScene.privacyBetweenPillsAndStage, "phone 100% privacy sits under pills and above picture").toBe(true);
    expect(phoneScene.overflow, "390x844 phone: 0px scroll").toBeLessThanOrEqual(0);
    expect(phoneScene.winW).toBeGreaterThan(150);
    expect(phoneScene.stopBottom).toBeLessThanOrEqual(844 + 1);
    expect(phoneScene.newestBg, "newest note highlighted #FBE3DF").toBe("rgb(251, 227, 223)");
    expect(phoneScene.newestOverlapsStop, "phone STOP card does not overlap newest note").toBe(false);
    await expect(page.getByTestId("onboarding-row-speaker")).toBeHidden();

    // Laptop (1440x900, 1280x800, 1180x820): two-column hero, bleeding art backdrop, lime notepad,
    // bank-call Listening window (4 notes), STOP phone clear of newest note, kitchen people tile,
    // and 3-column steps strip in the left column, all in one screen.
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1180, height: 820 },
    ] as const) {
      await page.setViewportSize(vp);
      await expect(capture).toBeVisible();
      const wide = await page.evaluate(() => {
        const intro = document.querySelector<HTMLElement>('[data-testid="welcome-onboarding"] > div > div')!.getBoundingClientRect();
        const stage = document.querySelector<HTMLElement>('[data-testid="onboarding-capture"]')!.getBoundingClientRect();
        const pad = document.querySelector<HTMLElement>('[data-testid="scene-notepad"]')!.getBoundingClientRect();
        const win = document.querySelector<HTMLElement>('[data-testid="scene-listening-window"]')!.getBoundingClientRect();
        const newest = document.querySelector<HTMLElement>('[data-testid="scene-newest-note"]')!.getBoundingClientRect();
        const people = document.querySelector<HTMLElement>('[data-testid="scene-people-tile"]')!.getBoundingClientRect();
        const stop = document.querySelector<HTMLElement>('[data-testid="scene-stop-card"]')!.getBoundingClientRect();
        const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="onboarding-row-"]'));
        const h1 = document.querySelector("h1")!;
        const newestOverlapsStop =
          newest.left < stop.right - 1 &&
          stop.left < newest.right - 1 &&
          newest.top < stop.bottom - 1 &&
          stop.top < newest.bottom - 1;
        return {
          overflow: document.documentElement.scrollHeight - window.innerHeight,
          sideOverflow: document.documentElement.scrollWidth - window.innerWidth,
          right: stage.left >= intro.right - 80 && win.left >= intro.right - 1,
          h1Size: parseFloat(getComputedStyle(h1).fontSize),
          noteCount: document.querySelectorAll('[data-testid="scene-listening-window"] li').length,
          rowTops: rows.map((r) => Math.round(r.getBoundingClientRect().top)),
          padVisible: pad.width > 60 && pad.height > 200,
          padHandPx: parseFloat(getComputedStyle(document.querySelector('[data-testid="scene-notepad"] p')!).fontSize),
          peopleClearOfPad: people.left >= pad.right + 16,
          peopleVisible: people.width > 120 && people.bottom <= window.innerHeight + 1,
          stopVisible: stop.width > 120 && stop.bottom <= window.innerHeight + 1,
          newestOverlapsStop,
        };
      });
      expect(wide.overflow, `${vp.width}x${vp.height}: fits one screen`).toBeLessThanOrEqual(0);
      expect(wide.sideOverflow, `${vp.width}x${vp.height}: no horizontal scroll`).toBeLessThanOrEqual(0);
      expect(wide.right, `${vp.width}x${vp.height}: Listening window is right of intro`).toBe(true);
      if (vp.width === 1440) {
        expect(wide.h1Size, "1440x900 H1 is 76px").toBeCloseTo(76, 0);
        expect(wide.padHandPx, "1440x900 notepad handwriting is 18px").toBeGreaterThanOrEqual(18);
      }
      expect(wide.noteCount, `${vp.width}x${vp.height}: 4 bank-call notes`).toBe(4);
      expect(new Set(wide.rowTops).size, "three step items in one row").toBe(1);
      expect(wide.padVisible, `${vp.width}x${vp.height}: lime notepad visible`).toBe(true);
      expect(wide.peopleClearOfPad, `${vp.width}x${vp.height}: kitchen tile clear of notepad`).toBe(true);
      expect(wide.peopleVisible, `${vp.width}x${vp.height}: kitchen people tile visible`).toBe(true);
      expect(wide.stopVisible, `${vp.width}x${vp.height}: STOP phone visible`).toBe(true);
      expect(wide.newestOverlapsStop, `${vp.width}x${vp.height}: STOP phone does not overlap newest note`).toBe(false);
    }

    // Three items in the left column with 30px tinted circles and Literata 500 numerals, in order.
    const rows = [
      ["speaker", "1", "Put the call on speaker", "rgb(238, 240, 223)"],
      ["notes", "2", "Read the notes as you talk", "rgb(230, 240, 225)"],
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

    // Back to 390x844 phone to check title, olive primary pill, ink outline secondary pill, and plain words.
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
    expect(titleStyle.size).toBeCloseTo(40, 0);
    expect(parseFloat(titleStyle.tracking)).toBeLessThan(0);

    // Nothing about who made it yet (held for owner confirmation).
    await expect(page.getByTestId("welcome-onboarding")).not.toContainText("Who made this");

    // Secondary pill: white fill, ink text, 1.5px ink border, pill radius.
    await expect(realCall).toHaveText(REAL_CALL, { useInnerText: true });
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
        const pill = document.querySelector<HTMLElement>('[data-testid="welcome-try-sample"]')!;
        const realBtn = document.querySelector<HTMLElement>('[data-testid="welcome-start-real-call"]')!;
        const privacy = document.querySelector<HTMLElement>('[data-testid="onboarding-privacy"]')!;
        const h1 = document.querySelector("h1")!;
        const cap = document.querySelector('[data-testid="onboarding-capture"]')!;
        const how = document.querySelector('[data-testid="onboarding-row-speaker"]')!;
        return {
          overflow: h,
          subText: sub.innerText.trim(),
          pillFont: parseFloat(getComputedStyle(pill).fontSize),
          pillH: pill.getBoundingClientRect().height,
          pillBottom: pill.getBoundingClientRect().bottom,
          realText: realBtn.innerText.trim(),
          realFont: parseFloat(getComputedStyle(realBtn).fontSize),
          realBottom: realBtn.getBoundingClientRect().bottom,
          privacyVisible: getComputedStyle(privacy).display !== "none",
          privacyText: privacy.innerText.trim(),
          privacyBottom: privacy.getBoundingClientRect().bottom,
          titleFont: parseFloat(getComputedStyle(h1).fontSize),
          howVisible: how.getClientRects().length > 0,
          captureVisible: getComputedStyle(cap).display !== "none",
        };
      });
      expect(m.overflow, `390x844 step ${step}: no vertical scroll`).toBeLessThanOrEqual(0);
      expect(m.howVisible, `step ${step}: no How it works on phones`).toBe(false);
      expect(m.pillBottom).toBeLessThanOrEqual(844);
      expect(m.realBottom).toBeLessThanOrEqual(844);
      expect(m.titleFont).toBeLessThanOrEqual(44);
      if (step === 0) {
        expect(m.subText).toBe(SUBLINE);
        expect(m.realText).toBe(REAL_CALL);
        expect(m.captureVisible, "100%: picture stage shown").toBe(true);
      } else {
        expect(m.subText).toBe(SUBLINE_SHORT);
        expect(m.realText).toBe(REAL_CALL_SHORT);
        expect(m.captureVisible, "200%: picture stage hidden on phone").toBe(false);
        expect(m.pillFont).toBeLessThanOrEqual(28);
        expect(m.realFont).toBeLessThanOrEqual(26);
        expect(m.pillH).toBeGreaterThanOrEqual(60);
        expect(m.privacyVisible).toBe(true);
        expect(m.privacyText).toBe(PRIVACY_SHORT);
        expect(m.privacyBottom).toBeLessThanOrEqual(844);
      }
    }

    // 360x780 at 200%: top bar, Free chip, headline, short lead, pill 1, pill 2 ("Listen to a real call"), "Nothing is recorded." all on screen, in order.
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
        ["free-chip", document.querySelector('[data-testid="onboarding-free-chip"]')],
        ["headline", document.querySelector("h1")],
        ["subline", document.querySelector('[data-testid="onboarding-subline"]')],
        ["pill", document.querySelector('[data-testid="welcome-try-sample"]')],
        ["real-call", document.querySelector('[data-testid="welcome-start-real-call"]')],
        ["privacy", document.querySelector('[data-testid="onboarding-privacy"]')],
      ] as const;
      return {
        overflow: document.documentElement.scrollHeight - window.innerHeight,
        subText: (document.querySelector<HTMLElement>('[data-testid="onboarding-subline"]')?.innerText ?? "").trim(),
        realText: (document.querySelector<HTMLElement>('[data-testid="welcome-start-real-call"]')?.innerText ?? "").trim(),
        privacyText: (document.querySelector<HTMLElement>('[data-testid="onboarding-privacy"]')?.innerText ?? "").trim(),
        boxes: parts.map(([name, el]) => ({ name, ...r(el) })),
      };
    });
    expect(order.overflow, "360x780 200%: no vertical scroll").toBeLessThanOrEqual(0);
    expect(order.subText).toBe(SUBLINE_SHORT);
    expect(order.realText).toBe(REAL_CALL_SHORT);
    expect(order.privacyText).toBe(PRIVACY_SHORT);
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
      "welcome.onboarding.freeBadge",
      "welcome.onboarding.freeLine",
      "welcome.onboarding.headline",
      "welcome.onboarding.subline",
      "welcome.onboarding.sublineShort",
      "welcome.onboarding.realCall",
      "welcome.onboarding.realCallShort",
      "welcome.onboarding.privacyShort",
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
    expect(Object.keys(en.welcome.onboarding)).toEqual([
      "freeBadge",
      "freeLine",
      "headline",
      "subline",
      "sublineShort",
      "realCall",
      "realCallShort",
      "privacyShort",
      "howTitle",
      "rows",
    ]);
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
      await expect(page.getByTestId("welcome-start-real-call")).toHaveText(t.welcome.onboarding.realCall, {
        useInnerText: true,
      });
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
