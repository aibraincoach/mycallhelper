import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Issue 263 remaining screens: the designer's exact Granola values and the one-screen rule
// (designer 2:56Z): person, Display sheet, problem, 404, demo start and sample end fit one
// screen at 390x844 and at 200% text, without scrolling.

const SIZES = [
  { tag: "390x844", width: 390, height: 844 },
  { tag: "360x780", width: 360, height: 780 },
  { tag: "820x1180", width: 820, height: 1180 },
  { tag: "1280x800", width: 1280, height: 800 },
] as const;

async function overflow(page: import("@playwright/test").Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
}

test.describe("person form (Welcome edit mode)", () => {
  test.use({ returningVisitor: true });

  // Missing-C frame 16 (Your person): Save is the olive pill, full width, with Not now under it.
  test("Granola values: serif 32 title, muted 18 why, 17 bold labels, one-line white boxes radius 12, olive pill Save, Not now link", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP}welcome?mode=edit`);
    await waitForHydration(page);
    await page.getByTestId("helper-form").waitFor();
    await expect(page.getByTestId("welcome-save")).toBeEnabled();
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => {
      const cs = (el: Element) => getComputedStyle(el);
      const title = document.querySelector("h1")!;
      const why = document.querySelector("h1 + p")!;
      const label = document.querySelector("form label")!;
      const input = document.querySelector("form input")!;
      const save = document.querySelector<HTMLElement>('[data-testid="welcome-save"]')!;
      const notNow = document.querySelector<HTMLElement>('[data-testid="welcome-not-now"]')!;
      const r = (el: Element) => el.getBoundingClientRect();
      const probe = document.createElement("span");
      probe.style.backgroundColor = "var(--color-brand)";
      document.body.append(probe);
      const brand = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return {
        brand,
        title: { family: cs(title).fontFamily.toLowerCase(), weight: cs(title).fontWeight, size: parseFloat(cs(title).fontSize) },
        why: { size: parseFloat(cs(why).fontSize), color: cs(why).color },
        label: { size: parseFloat(cs(label).fontSize), weight: cs(label).fontWeight },
        input: {
          h: r(input).height,
          radius: cs(input).borderTopLeftRadius,
          border: `${cs(input).borderTopWidth} ${cs(input).borderTopStyle} ${cs(input).borderTopColor}`,
          bg: cs(input).backgroundColor,
        },
        save: {
          bg: cs(save).backgroundColor,
          color: cs(save).color,
          radius: cs(save).borderTopLeftRadius,
          h: r(save).height,
        },
        notNow: {
          text: notNow.textContent?.trim(),
          decoration: cs(notNow).textDecorationLine,
          belowSave: r(notNow).top >= r(save).bottom - 1,
        },
      };
    });
    expect(m.title.family).toContain("literata");
    expect(m.title.weight).toBe("400");
    expect(m.title.size).toBeCloseTo(32, 0);
    expect(m.why.size).toBeCloseTo(18, 0);
    expect(m.why.color).toBe("rgb(74, 75, 70)");
    expect(m.label.size).toBeCloseTo(17, 0);
    expect(m.label.weight).toBe("700");
    // Designer (PR 458): one line of 19px text and 12px above and below.
    expect(m.input.h).toBeGreaterThanOrEqual(50);
    expect(m.input.h).toBeLessThanOrEqual(56);
    expect(m.input.radius).toBe("12px");
    expect(m.input.border).toBe("1px solid rgb(110, 104, 92)");
    expect(m.input.bg).toBe("rgb(255, 255, 255)");
    // Missing-C frame 16: the olive brand pill (compared against the computed brand token).
    expect(m.save.bg).toBe(m.brand);
    expect(m.save.color).toBe("rgb(255, 255, 255)");
    expect(m.save.radius).toBe("999px");
    expect(m.save.h).toBeGreaterThanOrEqual(56);
    expect(m.notNow.text).toBe("Not now");
    expect(m.notNow.decoration).toContain("underline");
    expect(m.notNow.belowSave).toBe(true);
  });

  // At 100% only: larger text scrolls, with "More below" (issue 375, tests/375-helper-form.spec.ts).
  for (const size of SIZES) {
    for (const step of [0] as const) {
      test(`one screen: ${size.tag} 100%`, async ({ page }) => {
        await page.setViewportSize({ width: size.width, height: size.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(`${APP}welcome?mode=edit`);
        await waitForHydration(page);
        await page.getByTestId("helper-form").waitFor();
        const m = await page.evaluate(() => {
          const dock = document.querySelector<HTMLElement>('[data-testid="welcome-actions"]')!.getBoundingClientRect();
          const save = document.querySelector('[data-testid="welcome-save"]')!.getBoundingClientRect();
          const notNow = document.querySelector('[data-testid="welcome-not-now"]')!.getBoundingClientRect();
          const inputs = Array.from(document.querySelectorAll<HTMLElement>("form input")).map((el) => el.getBoundingClientRect());
          return {
            overflow: document.documentElement.scrollHeight - window.innerHeight,
            inputsAboveDock: inputs.every((r) => r.bottom <= dock.top + 0.5),
            inputsIn: inputs.every((r) => r.top >= 0 && r.bottom <= window.innerHeight + 0.5),
            saveIn: save.top >= 0 && save.bottom <= window.innerHeight + 0.5,
            notNowIn: notNow.top >= 0 && notNow.bottom <= window.innerHeight + 0.5,
          };
        });
        expect(m.overflow, "no vertical scroll").toBeLessThanOrEqual(0);
        expect(m.inputsIn, "all boxes on screen").toBe(true);
        expect(m.inputsAboveDock, "the pinned dock does not cover a box").toBe(true);
        expect(m.saveIn, "Save on screen").toBe(true);
        expect(m.notNowIn, "Not now on screen").toBe(true);
      });
    }
  }
});

test.describe("allow microphone (Granola follow-up)", () => {
  test.use({ returningVisitor: true });

  test("mic step (Missing-C frame 10): grey prompt sample, muted privacy line, olive button, Block link", async ({ page }) => {
    // The drawing hides on phones under 860px tall (#406), so this runs tall enough to show it.
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    const sample = page.getByTestId("allow-prompt-sample");
    await expect(sample).toBeVisible();
    const m = await sample.evaluate((el) => {
      const cs = getComputedStyle(el);
      const card = el.firstElementChild!;
      return { bg: cs.backgroundColor, cardBg: getComputedStyle(card).backgroundColor };
    });
    expect(m.bg, "grey sample box").toBe("rgb(241, 242, 237)");
    expect(m.cardBg, "white inner prompt card").toBe("rgb(255, 255, 255)");
    const note = page.getByTestId("allow-quiet-note");
    await expect(note).toHaveText(
      "The sound and words of your call are sent over the internet to OpenAI and Fireworks, so I can write notes and check for scams. I don't keep a recording. I also send OpenAI a random code for this time you have the app open, to help prevent misuse.",
    );
    await expect(page.getByTestId("allow-notice-why")).toHaveText(
      "We need this information in order to protect you. We use this data to improve, and we use this data for ethical purposes only.",
    );
    expect(await note.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(74, 75, 70)");
    await expect(page.getByTestId("allow-blocked-link")).toHaveText("I pressed Block by mistake");
  });
});

test.describe("Display sheet (Aa)", () => {
  test.use({ returningVisitor: true });

  test("phone: bottom sheet, white, top radius 16, grab handle, serif 24 Display, 56px rows with hairlines, round 44px − / + and a switch", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByTestId("text-size-trigger").click();
    const sheet = page.getByTestId("readability-controls");
    await expect(sheet).toHaveAttribute("data-open", "true");
    const m = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
      const cs = getComputedStyle(el);
      const title = el.querySelector("p")!;
      const body = (el.querySelector('[data-testid="display-scroll"]')?.firstElementChild ?? el) as HTMLElement;
      const rows = (Array.from(body.children) as HTMLElement[]).filter(
        (c) => (c.tagName === "DIV" || c.tagName === "LABEL") && !(c.className || "").includes("sheetHead"),
      );
      const round = Array.from(el.querySelectorAll<HTMLElement>("[class*='round']"));
      const sw = el.querySelector<HTMLElement>('[role="switch"]')!;
      const grab = el.querySelector<HTMLElement>("[class*='grab']")!;
      const r = el.getBoundingClientRect();
      return {
        bg: cs.backgroundColor,
        radiusTop: cs.borderTopLeftRadius,
        fixedBottom: Math.round(window.innerHeight - r.bottom),
        left: Math.round(r.left),
        width: Math.round(r.width),
        grab: { w: grab.getBoundingClientRect().width, h: grab.getBoundingClientRect().height, bg: getComputedStyle(grab).backgroundColor },
        title: { family: getComputedStyle(title).fontFamily.toLowerCase(), size: parseFloat(getComputedStyle(title).fontSize), weight: getComputedStyle(title).fontWeight },
        rows: rows.map((row) => ({
          h: row.getBoundingClientRect().height,
          border: getComputedStyle(row).borderTopWidth,
          borderColor: getComputedStyle(row).borderTopColor,
        })),
        rounds: round.map((b) => ({ w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height, radius: getComputedStyle(b).borderTopLeftRadius, text: b.textContent?.trim() })),
        switch: { checked: sw.getAttribute("aria-checked"), name: sw.getAttribute("aria-label") },
        overflow: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    expect(m.bg).toBe("rgb(255, 255, 255)");
    expect(m.radiusTop).toBe("16px");
    expect(m.fixedBottom).toBe(0);
    expect(m.width).toBe(390);
    expect(m.grab.w).toBe(36);
    expect(m.grab.h).toBe(4);
    expect(m.grab.bg).toBe("rgb(217, 218, 212)");
    expect(m.title.family).toContain("literata");
    expect(m.title.size).toBeCloseTo(24, 0);
    expect(m.title.weight).toBe("400");
    expect(m.rows.length).toBeGreaterThanOrEqual(2);
    for (const row of m.rows) {
      expect(row.h).toBeGreaterThanOrEqual(72);
      expect(row.border).toBe("1px");
      expect(row.borderColor).toBe("rgb(230, 231, 225)");
    }
    expect(m.rounds.map((b) => b.text)).toEqual(["−", "+"]);
    for (const b of m.rounds) {
      expect(b.w).toBe(52);
      expect(b.h).toBe(52);
      expect(b.radius).toBe("999px");
    }
    expect(m.switch.checked).toBe("false");
    expect(m.switch.name).toBe("High contrast");
    expect(m.overflow, "sheet fits one screen, no scroll").toBeLessThanOrEqual(0);
  });

  test("laptop: centred dialog, max-width 480, radius 16, dimmed page", async ({ page }) => {
    // Item 8 (board Missing-C frame 9): the same content as a centred dialog on laptop.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByTestId("text-size-trigger").click();
    const m = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const grab = el.querySelector<HTMLElement>("[class*='grab']")!;
      const backdrop = document.querySelector<HTMLElement>('[data-testid="display-backdrop"]')!;
      const sb = getComputedStyle(backdrop);
      return {
        width: Math.round(r.width),
        bg: cs.backgroundColor,
        radius: cs.borderTopLeftRadius,
        grabDisplay: getComputedStyle(grab).display,
        inView: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight,
        centreX: Math.abs(r.left + r.width / 2 - window.innerWidth / 2),
        centreY: Math.abs(r.top + r.height / 2 - window.innerHeight / 2),
        backdropDisplay: sb.display,
        backdropBg: sb.backgroundColor,
      };
    });
    expect(m.width).toBe(480);
    expect(m.bg).toBe("rgb(255, 255, 255)");
    expect(m.radius).toBe("16px");
    expect(m.grabDisplay).toBe("none");
    expect(m.inView).toBe(true);
    expect(m.centreX).toBeLessThanOrEqual(1);
    expect(m.centreY).toBeLessThanOrEqual(1);
    expect(m.backdropDisplay).not.toBe("none");
    expect(m.backdropBg).not.toBe("rgba(0, 0, 0, 0)");
  });

  test("phone 200%: the sheet's own words scale and a dim backdrop sits behind it", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByTestId("text-size-trigger").click();
    const sheet = page.getByTestId("readability-controls");
    await expect(sheet).toHaveAttribute("data-open", "true");
    const facts = await page.evaluate(() => {
      const sheetEl = document.querySelector<HTMLElement>('[data-testid="readability-controls"]')!;
      const title = sheetEl.querySelector("p")!;
      const label = sheetEl.querySelector<HTMLElement>("[class*='rowLabel']")!;
      const round = sheetEl.querySelector<HTMLElement>("[class*='round']")!;
      const backdrop = document.querySelector<HTMLElement>('[data-testid="display-backdrop"]')!;
      const sb = getComputedStyle(backdrop);
      const br = backdrop.getBoundingClientRect();
      const sr = sheetEl.getBoundingClientRect();
      return {
        titlePx: parseFloat(getComputedStyle(title).fontSize),
        labelPx: parseFloat(getComputedStyle(label).fontSize),
        roundPx: parseFloat(getComputedStyle(round).fontSize),
        roundW: round.getBoundingClientRect().width,
        backdropBg: sb.backgroundColor,
        backdropDisplay: sb.display,
        backdropCovers: br.left <= 0 && br.top <= 0 && br.right >= innerWidth && br.bottom >= innerHeight,
        sheetAbove: Number(getComputedStyle(sheetEl).zIndex) > Number(sb.zIndex),
        sheetInView: sr.top >= 0 && sr.bottom <= innerHeight + 0.5,
      };
    });
    expect(facts.titlePx).toBeGreaterThanOrEqual(44);
    expect(facts.labelPx).toBeGreaterThanOrEqual(30);
    expect(facts.roundPx).toBeGreaterThanOrEqual(44);
    expect(facts.roundW).toBeGreaterThanOrEqual(44);
    expect(facts.backdropDisplay).not.toBe("none");
    expect(facts.backdropBg).not.toBe("rgba(0, 0, 0, 0)");
    expect(facts.backdropBg).not.toBe("transparent");
    expect(facts.backdropCovers).toBe(true);
    expect(facts.sheetAbove).toBe(true);
    expect(facts.sheetInView).toBe(true);
    // Tapping the backdrop closes the sheet.
    await page.getByTestId("display-backdrop").click({ position: { x: 10, y: 10 } });
    await expect(sheet).toHaveAttribute("data-open", "false");
  });

  for (const step of [0, 4] as const) {
    test(`one screen: phone 390x844 ${step === 0 ? "100" : "200"}% and laptop 1280x800`, async ({ page }) => {
      for (const size of [
        { w: 390, h: 844 },
        { w: 1280, h: 800 },
      ] as const) {
        await page.setViewportSize({ width: size.w, height: size.h });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        await page.getByTestId("text-size-trigger").click();
        const m = await page.evaluate(() => {
          const r = document.querySelector('[data-testid="readability-controls"]')!.getBoundingClientRect();
          return {
            inView: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight,
          };
        });
        expect(m.inView, `${size.w}x${size.h} step ${step}: sheet fits the screen`).toBe(true);
      }
    });
  }
});
