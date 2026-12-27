import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// A brown row, first in the scrolling list, says what the person is for. The old
// "Your person" button is gone. French and Spanish are reviewer drafts.

async function seed(
  page: import("@playwright/test").Page,
  call: Record<string, unknown> | null,
  helper: Record<string, unknown> | null,
  emailLive: boolean,
): Promise<void> {
  await page.addInitScript((live) => {
    (window as unknown as { __mchHelperEmailLive: boolean }).__mchHelperEmailLive = live;
  }, emailLive);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(
    async ({ c, h }) => {
      const db = window as unknown as {
        __myCallHelperDb: {
          putCall(x: unknown): Promise<void>;
          setHelper(x: unknown): Promise<void>;
        };
      };
      if (c) await db.__myCallHelperDb.putCall(c);
      if (h) await db.__myCallHelperDb.setHelper(h);
    },
    { c: call, h: helper },
  );
  await page.reload();
  await waitForHydration(page);
  // The list, the row and the fonts arrive after hydration: measure only once they are in place.
  if (call) await page.getByTestId("call-row").first().waitFor();
  if (call && helper) await page.getByTestId("helper-line").waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
}

function call(id: string): Record<string, unknown> {
  return {
    id,
    startTime: new Date().toISOString(),
    length: 120,
    title: "Call from 555-0123",
    about: [],
    notes: ["First note."],
    fullText: "Full call text.",
    verdict: "ok",
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: false,
  };
}

const LINES: Record<string, [string, string]> = {
  "no-person-on": ["Add someone to call", "If a call sounds like a scam, I'll email them."],
  "no-person-off": ["Add someone to call", "If a call sounds like a scam, I'll tell you to call them."],
  "email-on": ["Sarah", "Your person to email if a call sounds like a scam."],
  "email-off": ["Sarah", "Your person to call if a call sounds like a scam."],
  "no-email-on": ["Sarah", "Your person to call if a call sounds like a scam."],
  "no-email-off": ["Sarah", "Your person to call if a call sounds like a scam."],
};

test.describe("377 person row", () => {
  for (const key of Object.keys(LINES) as Array<keyof typeof LINES>) {
    for (const contrast of ["normal", "high"] as const) {
      test(`${key}, ${contrast}: the row says what the person is for`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await seedSettings(page, { textStep: 0, contrast });
        const live = key.endsWith("-on");
        const helper =
          key.startsWith("no-person")
            ? null
            : { name: "Sarah", email: key.startsWith("email") ? "sarah@example.com" : "", phone: "" };
        await seed(page, call(`p-${key}-${contrast}`), helper, live);
        const row = page.getByTestId("helper-line");
        await expect(row).toBeVisible();
        await expect(row).toHaveAttribute("href", /\/welcome\?mode=edit$/);
        await expect(row).toHaveAttribute("data-has-person", helper ? "true" : "false");
        await expect(row).toContainText(LINES[key][0]);
        await expect(row).toContainText(LINES[key][1]);
        if (helper) await expect(row).toContainText("Change");
      });
    }
  }

  test("accessible name: line 1 and line 2, Change when saved", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(page, call("p-a11y"), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
    const row = page.getByTestId("helper-line");
    await expect(row).toHaveAccessibleName(
      "Sarah Your person to email if a call sounds like a scam. Change",
    );
  });

  test("a 40-letter name wraps, never cut off", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    const name = "Abcdefghij".repeat(4);
    await seed(page, call("p-long"), { name, email: "", phone: "" }, false);
    const line1 = page.getByTestId("helper-line").locator('[class*="personLine1"]');
    await expect(line1).toHaveText(name);
    const overflow = await line1.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow, "the name wraps instead of clipping").toBeLessThanOrEqual(1);
  });

  test("hidden with no call and no person; hidden while searching", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.addInitScript(() => {
      (window as unknown as { __mchHelperEmailLive: boolean }).__mchHelperEmailLive = true;
    });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("helper-line")).toHaveCount(0);
    await seed(page, call("p-search"), null, true);
    await expect(page.getByTestId("helper-line")).toBeVisible();
    await page.getByTestId("search-button").click();
    await expect(page.getByTestId("helper-line")).toHaveCount(0);
  });

  test("320x568 at 200%: line 2 shows uncut, and scrolling the list moves the row away", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    const helper = { name: "Sarah", email: "sarah@example.com", phone: "" };
    for (const id of ["p-small-1", "p-small-2", "p-small-3", "p-small-4"]) {
      await seed(page, call(id), helper, true);
    }
    const row = page.getByTestId("helper-line");
    await expect(row).toBeVisible();
    const line2 = row.locator('[class*="personLine2"]');
    await expect(line2).toBeVisible();
    const cut = await line2.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(cut, "line 2 wraps instead of clipping").toBeLessThanOrEqual(1);
    const list = page.getByTestId("call-list");
    const top0 = await row.evaluate((el) => el.getBoundingClientRect().top);
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect.poll(() => row.evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(top0);
  });

  test("high contrast: white row, 2px black edge, black circle", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "high" });
    await seed(page, call("p-hc"), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
    const row = page.getByTestId("helper-line");
    await expect(row).toBeVisible();
    const m = await row.evaluate((el) => {
      const cs = getComputedStyle(el);
      const circle = el.querySelector('[class*="personCircle"]')!;
      return {
        bg: cs.backgroundColor,
        edge: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`,
        circle: getComputedStyle(circle).backgroundColor,
      };
    });
    expect(m.bg).toBe("rgb(255, 255, 255)");
    expect(m.edge).toBe("2px solid rgb(0, 0, 0)");
    expect(m.circle).toBe("rgb(0, 0, 0)");
  });

  for (const c of [
    { name: "390x844", width: 390, height: 844 },
    { name: "1280x800", width: 1280, height: 800 },
  ] as const) {
    test(`person row ${c.name}: row top at least 24 below the list top, unscrolled`, async ({ page }) => {
      await page.setViewportSize({ width: c.width, height: c.height });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await seed(page, call(`p-edge-${c.name}`), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
      await expect(page.getByTestId("helper-line")).toBeVisible();
      const m = await page.evaluate(() => {
        const row = document.querySelector('[data-testid="helper-line"]')!.getBoundingClientRect();
        const list = document.querySelector('[data-testid="call-list"]')!.getBoundingClientRect();
        return row.top - list.top;
      });
      expect(m, "row top clear of the list fade").toBeGreaterThanOrEqual(24);
    });
  }

  for (const [step, circle] of [[0, 36], [2, 54], [4, 56]] as const) {
    test(`person circle at ${step === 0 ? "100" : step === 2 ? "150" : "200"}%: ${circle}px, letter half of it`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await seed(page, call(`p-circle-${step}`), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
      await expect(page.getByTestId("helper-line")).toBeVisible();
      const m = await page.evaluate(() => {
        const circleEl = document.querySelector('[data-testid="helper-line"] [class*="personCircle"]')!;
        const r = circleEl.getBoundingClientRect();
        const line1 = document.querySelector('[data-testid="helper-line"] [class*="personLine1"]')!.getBoundingClientRect();
        const cs = getComputedStyle(circleEl);
        return { w: r.width, h: r.height, letter: parseFloat(cs.fontSize), top: r.top - line1.top };
      });
      expect(m.w, "circle width").toBeCloseTo(circle, 0);
      expect(m.h, "circle height").toBeCloseTo(circle, 0);
      expect(m.letter * 2, "letter half the circle").toBeCloseTo(circle, 0);
      expect(Math.abs(m.top), "circle top level with the first line").toBeLessThanOrEqual(1);
    });
  }

  // Designer: the scrolling list must never squash the row; every word stays
  // inside its box, with or without a saved person, in all three languages.
  for (const c of [
    { name: "320x568", width: 320, height: 568 },
    { name: "360x640", width: 360, height: 640 },
    { name: "390x844", width: 390, height: 844 },
  ] as const) {
    for (const lang of ["en", "fr", "es"] as const) {
      for (const saved of [true, false] as const) {
        test(`person box ${c.name} 200% ${lang} ${saved ? "saved" : "no person"}: every word inside the row`, async ({ page }) => {
          await page.setViewportSize({ width: c.width, height: c.height });
          await seedSettings(page, { textStep: 4, contrast: "normal" });
          if (lang !== "en") await previewLang(page, lang);
          await seed(
            page,
            call(`p-box-${c.name}-${lang}-${saved}`),
            saved ? { name: "Sarah", email: "sarah@example.com", phone: "" } : null,
            true,
          );
          await expect(page.getByTestId("helper-line")).toBeVisible();
          const m = await page.evaluate(() => {
            const row = document.querySelector('[data-testid="helper-line"]')!;
            const rr = row.getBoundingClientRect();
            const line1 = row.querySelector('[class*="personLine1"]')!.getBoundingClientRect();
            const line2 = row.querySelector('[class*="personLine2"]')!.getBoundingClientRect();
            const rcs = getComputedStyle(row);
            const pad = parseFloat(rcs.paddingTop) + parseFloat(rcs.paddingBottom);
            return {
              line1Top: line1.top - rr.top,
              line2Bottom: rr.bottom - line2.bottom,
              textPlusPad: line2.bottom - line1.top + pad,
              rowH: rr.height,
            };
          });
          const cell = `person box ${c.name} 200% ${lang} ${saved ? "saved" : "no person"}`;
          expect(m.line1Top, `${cell}: line 1 inside the top`).toBeGreaterThanOrEqual(-1);
          expect(m.line2Bottom, `${cell}: line 2 inside the bottom`).toBeGreaterThanOrEqual(-1);
          expect(m.rowH, `${cell}: row holds its words plus padding`).toBeGreaterThanOrEqual(m.textPlusPad - 1);
        });
      }
    }
  }

  // Designer ruling 2: at 320x568 and 200% the row fills the list view, so a pill
  // leads to the first call. It sits 12px above Start listening, never over it;
  // pressing it brings the first call's top into view and the pill goes away.
  for (const lang of ["en", "fr", "es"] as const) {
    for (const saved of [true, false] as const) {
      test(`list pill 320x568 200% ${lang} ${saved ? "saved" : "no person"}: pill shows, press reaches the first call`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await seedSettings(page, { textStep: 4, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        const helper = saved ? { name: "Sarah", email: "sarah@example.com", phone: "" } : null;
        for (const id of [`p-pill-${lang}-${saved}-1`, `p-pill-${lang}-${saved}-2`, `p-pill-${lang}-${saved}-3`]) {
          await seed(page, call(id), helper, true);
        }
        const pill = page.getByTestId("more-below");
        // After #521 the French saved row is shorter, so the first call's top can
        // already sit inside the list. The pill exists only while that top is below
        // the list's visible bottom.
        const first = await page.evaluate(() => {
          const list = document.querySelector('[data-testid="call-list"]')!.getBoundingClientRect();
          const top = document.querySelector('[data-testid="first-row-top"]')!.getBoundingClientRect();
          const row = document.querySelector('[data-testid="call-row"]')!.getBoundingClientRect();
          const visible = Math.max(0, Math.min(row.bottom, list.bottom) - Math.max(row.top, list.top));
          return {
            inView: top.top >= list.top - 1 && top.top <= list.bottom + 1,
            visible,
          };
        });
        console.log(
          `list pill 320x568 200% ${lang} ${saved ? "saved" : "no person"}: first call visible ${first.visible}px`,
        );
        if (first.inView) {
          const pillCount = await pill.count();
          const shown = pillCount === 0 ? null : await pill.getAttribute("data-shown");
          expect(pillCount === 0 || shown !== "true", "no pill when the first call's top is already in view").toBe(true);
        } else {
          await expect(pill).toHaveAttribute("data-shown", "true");
          const gap = await page.evaluate(() => {
            const p = document.querySelector('[data-testid="more-below"] button')!.getBoundingClientRect();
            const start = document.querySelector('[data-testid="my-calls-screen"] button[class*="startButton"]')!.getBoundingClientRect();
            const overlap = start.bottom > p.top && start.top < p.bottom && start.right > p.left && start.left < p.right;
            const frame = document.querySelector('[data-testid="more-below"]')!;
            const fade = getComputedStyle(frame, "::before").backgroundImage;
            const behind = getComputedStyle(document.body).backgroundColor;
            return { gap: start.top - p.bottom, overlap, fade, behind };
          });
          expect(gap.overlap, "pill never over Start listening").toBe(false);
          expect(Math.abs(gap.gap - 12), "pill bottom 12px above Start listening").toBeLessThanOrEqual(1);
          // The fade ends in the background behind the list, not the page colour.
          expect(gap.fade, "fade ends in the list background").toContain(gap.behind.slice(4, -1));
          // A row taller than the list needs more than one press.
          let reached = false;
          for (let k = 0; k < 3 && !reached; k++) {
            if ((await pill.getAttribute("data-shown")) !== "true") break;
            const before = await page.evaluate(
              () => document.querySelector('[data-testid="call-list"]')!.scrollTop,
            );
            await pill.locator("button").click();
            await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
            const after = await page.evaluate(
              () => document.querySelector('[data-testid="call-list"]')!.scrollTop,
            );
            expect(after, `press ${k + 1} moves the list`).not.toBe(before);
            reached = await page.evaluate(() => {
              const list = document.querySelector('[data-testid="call-list"]')!.getBoundingClientRect();
              const top = document.querySelector('[data-testid="first-row-top"]')!.getBoundingClientRect();
              return top.top >= list.top - 1 && top.top <= list.bottom + 1;
            });
          }
          expect(reached, "first call top in view after the presses").toBe(true);
          await expect(pill).toHaveAttribute("data-shown", "false");
        }
      });
    }
  }

  for (const step of [0, 4] as const) {
    test(`list pill 390x844 ${step === 0 ? "100" : "200"}%: no pill, the first call is in view`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await seed(page, call(`p-nopill-${step}`), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
      await expect(page.getByTestId("call-row").first()).toBeVisible();
      await expect(page.getByTestId("more-below")).toHaveCount(0);
    });
  }

  test("list pill with no calls: only the empty page's own pill", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await seed(page, null, { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
    await expect(page.getByTestId("helper-line")).toBeVisible();
    await expect(page.getByTestId("more-below")).toHaveCount(1); // issue 467: it leads to step 3
  });

  // Designer: on laptops the person row is as wide as the call rows.
  for (const c of [
    { name: "1280x800", width: 1280, height: 800 },
    { name: "768x1024", width: 768, height: 1024 },
  ] as const) {
    for (const step of [0, 4] as const) {
      test(`person row ${c.name} ${step === 0 ? "100" : "200"}%: same edges as the call card`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await seed(page, call(`p-edges-${c.name}-${step}`), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
        const m = await page.evaluate(() => {
          const row = document.querySelector('[data-testid="helper-line"]')!.getBoundingClientRect();
          const card = document.querySelector('[data-testid="call-day-group"] ul')!.getBoundingClientRect();
          return { left: row.left - card.left, right: card.right - row.right };
        });
        const cell = `person row ${c.name} step ${step}`;
        expect(Math.abs(m.left), `${cell}: same left edge`).toBeLessThanOrEqual(1);
        expect(Math.abs(m.right), `${cell}: same right edge`).toBeLessThanOrEqual(1);
      });
    }
  }

  // The anchor takes no room: same list height with and without it, and it sits
  // exactly on the list's end.
  for (const c of [
    { name: "390x844", width: 390, height: 844 },
    { name: "1280x800", width: 1280, height: 800 },
  ] as const) {
    test(`list pill ${c.name}: anchor takes no room`, async ({ page }) => {
      await page.setViewportSize({ width: c.width, height: c.height });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await seed(page, call(`p-anchor-${c.name}`), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
      const h1 = await page.evaluate(() => {
        const list = document.querySelector('[data-testid="call-list"]')!;
        const anchor = list.nextElementSibling!;
        return {
          listH: list.getBoundingClientRect().height,
          seam: anchor.getBoundingClientRect().top - list.getBoundingClientRect().bottom,
        };
      });
      expect(h1.seam, "anchor exactly on the list end").toBeLessThanOrEqual(1);
      await page.evaluate(() => {
        document.querySelector('[data-testid="call-list"]')!.nextElementSibling!.remove();
      });
      const h2 = await page.evaluate(
        () => document.querySelector('[data-testid="call-list"]')!.getBoundingClientRect().height,
      );
      expect(h2, "list keeps its height without the anchor").toBeCloseTo(h1.listH, 0);
    });
  }

  // Designer: the last call scrolls fully clear of the fade, 24px of bottom padding.
  for (const c of [
    { name: "320x568", width: 320, height: 568 },
    { name: "390x844", width: 390, height: 844 },
  ] as const) {
    for (const step of [0, 4] as const) {
      test(`last call ${c.name} ${step === 0 ? "100" : "200"}%: 24px clear of the list end`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        for (let i = 0; i < 6; i++) {
          await seed(page, call(`p-last-${c.name}-${step}-${i}`), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
        }
        await page.evaluate(() => {
          const list = document.querySelector('[data-testid="call-list"]') as HTMLElement;
          list.scrollTop = list.scrollHeight;
        });
        const m = await page.evaluate(() => {
          const list = document.querySelector('[data-testid="call-list"]')!.getBoundingClientRect();
          const rows = [...document.querySelectorAll('[data-testid="call-row"]')];
          const last = rows[rows.length - 1]!.getBoundingClientRect();
          return list.bottom - last.bottom;
        });
        expect(m, "last call 24px above the list end").toBeGreaterThanOrEqual(23);
      });
    }
  }

  // Designer: the list box ends exactly 12px above Start listening's top at every
  // size and text step, and the page itself never scrolls. Start listening sits
  // in the normal flow now, so no number guesses its height.
  for (const c of [
    { name: "320x568", width: 320, height: 568 },
    { name: "360x640", width: 360, height: 640 },
    { name: "390x844", width: 390, height: 844 },
    { name: "430x932", width: 430, height: 932 },
  ] as const) {
    for (const step of [0, 1, 2, 3, 4] as const) {
      for (const lang of ["en", "fr", "es"] as const) {
        test(`list gap ${c.name} step ${step} ${lang}: 12px above Start listening, page still`, async ({ page }) => {
          await page.setViewportSize({ width: c.width, height: c.height });
          await seedSettings(page, { textStep: step, contrast: "normal" });
          if (lang !== "en") await previewLang(page, lang);
          for (const id of [`p-gap-${c.name}-${step}-${lang}-1`, `p-gap-${c.name}-${step}-${lang}-2`]) {
            await seed(page, call(id), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
          }
          const m = await page.evaluate(() => {
            const list = document.querySelector('[data-testid="call-list"]')!.getBoundingClientRect();
            const start = document.querySelector('[data-testid="my-calls-screen"] button[class*="startButton"]')!.getBoundingClientRect();
            return {
              // The scroll box reaches 4px past the list for focus rings.
              gap: start.top - (list.bottom - 4),
              pageScroll: document.documentElement.scrollHeight - window.innerHeight,
              sideways: document.documentElement.scrollWidth - window.innerWidth,
              left: start.left,
              right: window.innerWidth - start.right,
            };
          });
          const cell = `list gap ${c.name} step ${step} ${lang}`;
          expect(Math.abs(m.gap - 12), `${cell}: list ends 12px above the button`).toBeLessThanOrEqual(1);
          expect(m.pageScroll, `${cell}: the page itself never scrolls`).toBeLessThanOrEqual(1);
          expect(m.sideways, `${cell}: no sideways scroll`).toBe(0);
          expect(m.left, `${cell}: left edge as on main`).toBeCloseTo(24, 0);
          expect(m.right, `${cell}: right edge as on main`).toBeCloseTo(24, 0);
        });
      }
    }
  }

  // Main's button edges, kept exactly: 24px side insets, 24px above the viewport
  // bottom (headless safe area is 0). Height grows with the text by design.
  for (const c of [
    { name: "320x568", width: 320, height: 568 },
    { name: "360x640", width: 360, height: 640 },
    { name: "390x844", width: 390, height: 844 },
    { name: "430x932", width: 430, height: 932 },
  ] as const) {
    for (const step of [0, 4] as const) {
      test(`start button ${c.name} step ${step}: same edges as main`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await seed(page, call(`p-btn-${c.name}-${step}`), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
        const m = await page.evaluate(() => {
          const b = document.querySelector('[data-testid="my-calls-screen"] button[class*="startButton"]')!.getBoundingClientRect();
          return { left: b.left, right: window.innerWidth - b.right, bottom: window.innerHeight - b.bottom };
        });
        const cell = `start button ${c.name} step ${step}`;
        expect(m.left, `${cell}: left edge`).toBeCloseTo(24, 0);
        expect(m.right, `${cell}: right edge`).toBeCloseTo(24, 0);
        expect(m.bottom, `${cell}: bottom edge`).toBeCloseTo(24, 0);
      });
    }
  }

  // Keyboard order is the DOM order on main and here: the start card precedes
  // the list, so Tab from the last call leaves the page content, as on main.
  test("keyboard: tab from the last call leaves the page content", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    for (let i = 0; i < 3; i++) {
      await seed(page, call(`p-tab-${i}`), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
    }
    const rows = page.getByTestId("call-row");
    await rows.last().focus();
    await page.keyboard.press("Tab");
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
  });

  // The empty page has the calls page's button in the flow since issue 467:
  // with the content scrolled to its end, the last step
  // and Try a sample call stay clear of Start listening.
  for (const c of [
    { name: "320x568", width: 320, height: 568 },
    { name: "360x640", width: 360, height: 640 },
  ] as const) {
    for (const [step, lang] of [[0, "en"], [4, "en"], [4, "es"]] as const) {
      test(`empty ${c.name} step ${step} ${lang}: steps clear of Start listening`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await seed(page, null, null, true);
        await page.evaluate(() => {
          // Long steps scroll in a box of their own.
          let el: HTMLElement | null = document.querySelector('[data-testid="call-list-empty"] li');
          for (; el; el = el.parentElement) el.scrollTop = el.scrollHeight;
        });
        const m = await page.evaluate(() => {
          const steps = [...document.querySelectorAll('[data-testid="call-list-empty"] li')];
          const last = steps[steps.length - 1]!.getBoundingClientRect();
          const sample = document.querySelector('[data-testid="try-sample-call"]')!.getBoundingClientRect();
          const start = document.querySelector('[data-testid="my-calls-screen"] button[class*="startButton"]')!.getBoundingClientRect();
          return { stepBottom: last.bottom, sampleBottom: sample.bottom, startTop: start.top };
        });
        const cell = `empty ${c.name} step ${step} ${lang}`;
        expect(m.stepBottom, `${cell}: last step clear`).toBeLessThanOrEqual(m.startTop);
        expect(m.sampleBottom, `${cell}: sample link clear`).toBeLessThanOrEqual(m.startTop);
      });
    }
  }

  // The 6px focus ring (3 width + 3 offset) sits inside the viewport, unclipped.
  // With calls the button sits in the page flow, where .shell could cut it.
  test("390x844 with calls: start ring not cut", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(page, call("p-ring"), { name: "Sarah", email: "sarah@example.com", phone: "" }, true);
    const btn = page.getByTestId("my-calls-screen").locator('button[class*="startButton"]');
    // Keyboard focus, so :focus-visible matches.
    for (let k = 0; k < 12; k++) {
      const there = await btn.evaluate((el) => el === document.activeElement);
      if (there) break;
      await page.keyboard.press("Tab");
    }
    await expect(btn).toBeFocused();
    const m = await page.evaluate(() => {
      const b = document.querySelector('[data-testid="my-calls-screen"] button[class*="startButton"]')!;
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      const ring = 6;
      const box = { top: r.top - ring, left: r.left - ring, bottom: r.bottom + ring, right: r.right + ring };
      let el = b.parentElement as HTMLElement | null;
      let clipped: string | null = null;
      while (el && el !== document.body) {
        const o = getComputedStyle(el);
        if (o.overflow !== "visible" || o.overflowX !== "visible" || o.overflowY !== "visible") {
          const p = el.getBoundingClientRect();
          if (box.top < p.top || box.left < p.left || box.bottom > p.bottom || box.right > p.right) {
            clipped = el.className?.toString?.() ?? el.tagName;
            break;
          }
        }
        el = el.parentElement;
      }
      return {
        box,
        view: { w: window.innerWidth, h: window.innerHeight },
        outline: `${cs.outlineWidth} ${cs.outlineOffset}`,
        clipped,
      };
    });
    expect(m.outline, "3px ring with 3px offset").toBe("3px 3px");
    expect(m.box.left, "ring inside the left edge").toBeGreaterThanOrEqual(0);
    expect(m.box.right, "ring inside the right edge").toBeLessThanOrEqual(m.view.w);
    expect(m.box.top, "ring inside the top").toBeGreaterThanOrEqual(0);
    expect(m.box.bottom, "ring inside the bottom").toBeLessThanOrEqual(m.view.h);
    expect(m.clipped, "no ancestor clips the ring").toBeNull();
  });

  for (const lang of ["fr", "es"] as const) {
    test(`${lang}: the row uses the draft words`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await previewLang(page, lang);
      await seed(page, call(`p-${lang}`), { name: "Sarah", email: "", phone: "" }, false);
      const row = page.getByTestId("helper-line");
      await expect(row).toContainText(lang === "fr" ? "La personne à appeler" : "La persona a quien llamar");
    });
  }
});
