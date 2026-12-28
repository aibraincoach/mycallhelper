import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, pinPageToTodayNoon, seedSettings, todayNoon, waitForHydration } from "./helpers";

// V3 saved call (hit list item 5): round back + Aa top bar, 40/30px Literata title
// with one round More menu (Rename, Read aloud, Email, Delete), one 15px meta line, the verdict
// card (tinted, 6px left edge, 24px 800 heading, 18px body; stop red / careful amber / ok green),
// segmented tabs with a white active segment on #ECEDE7, Literata 500 22px section headings,
// 17px/1.5 bullets.

function savedCall(noon: Date) {
  return {
    id: "s282-saved",
    startTime: new Date(noon.getTime() - 60 * 60 * 1000).toISOString(),
    length: 360,
    title: 'Call from "the phone company"',
    about: ["Said the account would be cut off today.", "Offered a credit."],
    notes: [],
    fullText: "Caller: hello.",
    verdict: "stop" as const,
    reasons: [{ quote: "cut off today", why: "Rushing you." }],
    todoStates: {},
    falseAlarm: false,
    hungUp: true,
    helperEmailedAt: new Date(noon.getTime() - 30 * 60 * 1000).toISOString(),
  };
}

async function seed(page: Page, call?: Record<string, unknown>) {
  const noon = await pinPageToTodayNoon(page);
  const record = call ?? savedCall(noon);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (record) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    await db.putCall(record);
  }, record);
  await page.goto(`${APP}call?id=${record.id}`);
  await waitForHydration(page);
  await expect(page.getByTestId("verdict-card")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.describe("saved call laptop", () => {
  test("top bar, title row and More menu", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page);
    const back = page.getByTestId("top-bar-my-calls");
    await expect(back).toHaveAttribute("aria-label", "Back to My calls");
    const top = await page.evaluate(() => {
      const bar = document.querySelector('[data-testid="top-bar"]')!;
      const face = bar.querySelector('[data-testid="top-bar-my-calls"] > span')!;
      const fr = face.getBoundingClientRect();
      const fcs = getComputedStyle(face);
      const title = document.querySelector('[data-testid="call-title"]')!;
      const tcs = getComputedStyle(title);
      const moreFace = document.querySelector('[data-testid="call-more"] > span')!;
      const mr = moreFace.getBoundingClientRect();
      return {
        barH: bar.getBoundingClientRect().height,
        brand: !!bar.querySelector('[data-testid="top-bar-title"]'),
        aa: !!bar.querySelector('[data-testid="text-size-trigger"]'),
        face: { w: fr.width, h: fr.height, radius: fcs.borderTopLeftRadius, text: face.textContent },
        title: { family: tcs.fontFamily.toLowerCase(), weight: tcs.fontWeight, size: parseFloat(tcs.fontSize) },
        more: { w: mr.width, h: mr.height, radius: getComputedStyle(moreFace).borderTopLeftRadius, label: document.querySelector('[data-testid="call-more"]')!.getAttribute("aria-label") },
      };
    });
    expect(top.barH).toBeCloseTo(60, 0);
    expect(top.brand).toBe(false);
    expect(top.aa).toBe(true);
    expect(top.face.w).toBeCloseTo(40, 0);
    expect(top.face.h).toBeCloseTo(40, 0);
    expect(top.face.radius).toBe("50%");
    expect(top.face.text).toBe("‹");
    expect(top.title.family).toContain("literata");
    expect(top.title.weight).toBe("400");
    expect(top.title.size).toBeCloseTo(40, 0);
    expect(top.more.w).toBeCloseTo(40, 0);
    expect(top.more.h).toBeCloseTo(40, 0);
    expect(top.more.radius).toBe("50%");
    expect(top.more.label).toBe("More");

    const more = page.getByTestId("call-more");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    const menu = page.getByTestId("call-menu");
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute("role", "menu");
    const items = await menu.evaluate((el) => {
      const els = Array.from(el.querySelectorAll('[role="menuitem"]')) as HTMLElement[];
      const sep = el.querySelector('[role="separator"]')!;
      const del = el.querySelector('[data-testid="delete-call"]')!;
      return {
        texts: els.map((e) => (e.textContent ?? "").trim()),
        deleteColor: getComputedStyle(del).color,
        deleteLast: els[els.length - 1] === del,
        separatorBeforeDelete:
          !!(sep.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          !!(els[els.length - 2].compareDocumentPosition(sep) & Node.DOCUMENT_POSITION_FOLLOWING),
      };
    });
    // Already emailed (CALL.helperEmailedAt): the Email item is gone; Rename and Read aloud stay in the menu.
    expect(items.texts).toEqual(["Rename", "Read aloud", "Delete this call"]);
    expect(items.deleteColor).toBe("rgb(148, 25, 18)");
    expect(items.deleteLast).toBe(true);
    expect(items.separatorBeforeDelete).toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test("meta line, verdict card, segmented tabs and typography", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page);
    const m = await page.evaluate(() => {
      const meta = document.querySelector('[data-testid="call-facts"]') as HTMLElement;
      const metaCs = getComputedStyle(meta);
      const card = document.querySelector('[data-testid="verdict-card"]') as HTMLElement;
      const cardCs = getComputedStyle(card);
      const heading = card.querySelector("h2")!;
      const hcs = getComputedStyle(heading);
      const body = card.querySelector("p")!;
      const bcs = getComputedStyle(body);
      const tabs = document.querySelector('[role="tablist"]') as HTMLElement;
      const active = tabs.querySelector('[aria-selected="true"]') as HTMLElement;
      const tabCs = getComputedStyle(active);
      const trackCs = getComputedStyle(tabs);
      const sectionHeading = document.querySelector('[data-testid="call-summary"] section:not([data-testid="verdict-card"]) h2')!;
      const shcs = getComputedStyle(sectionHeading);
      const li = document.querySelector('[data-testid="call-summary"] section ul li')!;
      const lcs = getComputedStyle(li);
      return {
        meta: {
          text: (meta.textContent ?? "").replace(/\s+/g, " ").trim(),
          size: parseFloat(metaCs.fontSize),
          color: metaCs.color,
          family: metaCs.fontFamily.toLowerCase(),
          variant: metaCs.fontVariantNumeric,
          belowTitle: meta.getBoundingClientRect().top > document.querySelector('[data-testid="call-title"]')!.getBoundingClientRect().bottom - 1,
          aboveCard: meta.getBoundingClientRect().bottom <= card.getBoundingClientRect().top + 1,
        },
        card: {
          verdict: card.getAttribute("data-verdict"),
          bg: cardCs.backgroundColor,
          edgeWidth: cardCs.borderLeftWidth,
          edgeColor: cardCs.borderLeftColor,
          radius: cardCs.borderTopLeftRadius,
          hasIcon: !!card.querySelector("svg"),
        },
        heading: { tag: heading.tagName, text: heading.textContent?.trim(), family: hcs.fontFamily.toLowerCase(), weight: hcs.fontWeight, size: parseFloat(hcs.fontSize), color: hcs.color },
        body: { text: body.textContent?.trim(), size: parseFloat(bcs.fontSize), color: bcs.color },
        tabs: {
          bg: trackCs.backgroundColor,
          padding: trackCs.padding,
          radius: trackCs.borderTopLeftRadius,
          activeBg: tabCs.backgroundColor,
          activeShadow: tabCs.boxShadow,
          activeColor: tabCs.color,
          activeWeight: tabCs.fontWeight,
          activeSize: parseFloat(tabCs.fontSize),
        },
        sectionHeading: { family: shcs.fontFamily.toLowerCase(), weight: shcs.fontWeight, size: parseFloat(shcs.fontSize) },
        bullet: { size: parseFloat(lcs.fontSize), lineHeight: lcs.lineHeight },
        chips: document.querySelectorAll('[data-testid="call-chips"]').length,
        readAloudChip: document.querySelectorAll('[data-testid="read-aloud"]').length,
        footerDelete: document.querySelectorAll('[data-testid="call-actions"], [data-testid="call-summary"] [data-testid="delete-call"]').length,
      };
    });
    expect(m.chips).toBe(0);
    expect(m.readAloudChip).toBe(0);
    expect(m.meta.text).toMatch(/^Today, .+ · 6 minutes · Emailed to Sarah · You hung up$/);
    expect(m.meta.size).toBeCloseTo(15, 0);
    expect(m.meta.color).toBe("rgb(74, 75, 70)");
    expect(m.meta.family).toContain("atkinson");
    expect(m.meta.variant).toBe("tabular-nums");
    expect(m.meta.belowTitle).toBe(true);
    expect(m.meta.aboveCard).toBe(true);
    expect(m.card).toEqual({
      verdict: "stop",
      bg: "rgb(251, 233, 231)",
      edgeWidth: "6px",
      edgeColor: "rgb(179, 38, 30)",
      radius: "16px",
      hasIcon: true,
    });
    expect(m.heading).toEqual({
      tag: "H2",
      text: "Scam warning",
      family: expect.stringContaining("atkinson"),
      weight: "800",
      size: 24,
      color: "rgb(179, 38, 30)",
    });
    expect(m.body.text).toBe("This call sounded like a scam. You hung up. Well done — thank you for trusting me with this call.");
    expect(m.body.size).toBeCloseTo(18, 0);
    expect(m.body.color).toBe("rgb(19, 20, 15)");
    expect(m.tabs.bg).toBe("rgb(236, 237, 231)");
    expect(m.tabs.padding).toBe("4px");
    expect(m.tabs.radius).toBe("999px");
    expect(m.tabs.activeBg).toBe("rgb(255, 255, 255)");
    expect(m.tabs.activeShadow).toContain("0px 1px 2px");
    expect(m.tabs.activeShadow).toContain("0.08");
    expect(m.tabs.activeWeight).toBe("700");
    expect(m.tabs.activeSize).toBeCloseTo(15, 0);
    expect(m.sectionHeading.family).toContain("literata");
    expect(m.sectionHeading.weight).toBe("500");
    expect(m.sectionHeading.size).toBeCloseTo(22, 0);
    expect(m.bullet.size).toBeCloseTo(17, 0);
    expect(parseFloat(m.bullet.lineHeight) / m.bullet.size).toBeCloseTo(1.5, 1);
    expect(m.footerDelete, "Delete lives only in the More menu").toBe(0);
  });

  test("Be careful is amber and No warning signs is green, same card pattern", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page, { ...savedCall(todayNoon()), id: "s282-careful", verdict: "careful", hungUp: false, helperEmailedAt: undefined });
    const read = async () =>
      page.evaluate(() => {
        const card = document.querySelector('[data-testid="verdict-card"]') as HTMLElement;
        const cs = getComputedStyle(card);
        const heading = card.querySelector("h2")!;
        const hcs = getComputedStyle(heading);
        const body = card.querySelector("p")!;
        return {
          verdict: card.getAttribute("data-verdict"),
          bg: cs.backgroundColor,
          edgeWidth: cs.borderLeftWidth,
          edgeColor: cs.borderLeftColor,
          heading: heading.textContent?.trim(),
          headingColor: hcs.color,
          headingSize: parseFloat(hcs.fontSize),
          headingWeight: hcs.fontWeight,
          body: body.textContent?.trim(),
          bodySize: parseFloat(getComputedStyle(body).fontSize),
          meta: (document.querySelector('[data-testid="call-facts"]')?.textContent ?? "").replace(/\s+/g, " ").trim(),
        };
      });
    expect(await read()).toEqual({
      verdict: "careful",
      bg: "rgb(255, 243, 196)",
      edgeWidth: "6px",
      edgeColor: "rgb(154, 107, 0)",
      heading: "Be careful",
      headingColor: "rgb(122, 75, 0)",
      headingSize: 24,
      headingWeight: "800",
      body: "Some things in this call were warning signs. See below.",
      bodySize: 18,
      meta: expect.stringMatching(/^Today, .+ · 6 minutes$/),
    });
    await seed(page, { ...savedCall(todayNoon()), id: "s282-ok", verdict: "ok", reasons: [], hungUp: false, helperEmailedAt: undefined, summaryFailed: false });
    expect(await read()).toEqual({
      verdict: "ok",
      bg: "rgb(232, 242, 234)",
      edgeWidth: "6px",
      edgeColor: "rgb(30, 107, 51)",
      heading: "No warning signs",
      headingColor: "rgb(36, 64, 11)",
      headingSize: 24,
      headingWeight: "800",
      body: "Nothing in this call looked like a scam.",
      bodySize: 18,
      meta: expect.stringMatching(/^Today, .+ · 6 minutes$/),
    });
  });

  test("Read aloud lives in the More menu and toggles the words", async ({ page }) => {
    await page.addInitScript(() => {
      const utterances: SpeechSynthesisUtterance[] = [];
      const synth = {
        speak(u: SpeechSynthesisUtterance) {
          utterances.push(u);
        },
        cancel() {
          utterances.length = 0;
        },
        getVoices: () => [],
        paused: false,
        pending: false,
        speaking: utterances.length > 0,
      };
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("menu-read-aloud")).toHaveText("Read aloud");
    await page.getByTestId("menu-read-aloud").click();
    await expect(page.getByTestId("call-menu")).toHaveCount(0);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("menu-read-aloud")).toHaveText("Stop reading");
    await page.getByTestId("menu-read-aloud").click();
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("menu-read-aloud")).toHaveText("Read aloud");
  });
});

test.describe("saved call phone", () => {
  test("30px title, no Read aloud chip, menu Read aloud, Rename and Delete still work", async ({ page }) => {
    await page.addInitScript(() => {
      const utterances: SpeechSynthesisUtterance[] = [];
      const synth = {
        speak(u: SpeechSynthesisUtterance) {
          utterances.push(u);
        },
        cancel() {
          utterances.length = 0;
        },
        getVoices: () => [],
        paused: false,
        pending: false,
        speaking: utterances.length > 0,
      };
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(page);
    const m = await page.evaluate(() => {
      const title = document.querySelector('[data-testid="call-title"]')!;
      return {
        titleSize: parseFloat(getComputedStyle(title).fontSize),
        readAloudChip: document.querySelectorAll('[data-testid="read-aloud"]').length,
        chips: document.querySelectorAll('[data-testid="call-chips"]').length,
        scrollX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.titleSize).toBeCloseTo(30, 0);
    expect(m.readAloudChip).toBe(0);
    expect(m.chips).toBe(0);
    expect(m.scrollX).toBe(0);

    // Read aloud from the menu.
    await page.getByTestId("call-more").click();
    await page.getByTestId("menu-read-aloud").click();
    await expect(page.getByTestId("call-menu")).toHaveCount(0);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("menu-read-aloud")).toHaveText("Stop reading");
    await page.keyboard.press("Escape");

    // Rename opens the editor with the box focused.
    await page.getByTestId("call-more").click();
    await page.getByTestId("change-name").click();
    await expect(page.getByTestId("call-title-input")).toBeFocused();
    await page.getByTestId("call-title-cancel").click();
    await expect(page.getByTestId("call-more")).toBeFocused();

    // Delete opens the dialog.
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    await expect(page.getByTestId("delete-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  });
});
