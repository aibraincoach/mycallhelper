import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Issue 282 item 4: the saved call's Granola layout: round back + Aa top bar, 40/30px Literata
// title with one round More menu (Rename, Read aloud, Email, Delete), one non-wrapping chip row,
// segmented tabs, Literata 500 22px section headings, 17px/1.5 bullets, and one muted 15px status
// line under the chips instead of green chips.

const CALL = {
  id: "s282-saved",
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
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
  helperEmailedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
};

async function seed(page: Page, call: Record<string, unknown> = CALL) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (record) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    await db.putCall(record);
  }, call);
  await page.goto(`${APP}call?id=${call.id}`);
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
    expect(items.texts).toEqual(["Rename", "Read aloud", "Email Sarah", "Delete this call"]);
    expect(items.deleteColor).toBe("rgb(179, 38, 30)");
    expect(items.deleteLast).toBe(true);
    expect(items.separatorBeforeDelete).toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test("chip row, segmented tabs, typography and muted status line", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page);
    const m = await page.evaluate(() => {
      const row = document.querySelector('[data-testid="call-chips"]') as HTMLElement;
      const facts = document.querySelector('[data-testid="call-facts"]')!;
      const verdict = row.querySelector('[data-verdict]')!;
      const readAloud = document.querySelector('[data-testid="read-aloud"]')!;
      const fcs = getComputedStyle(facts);
      const vcs = getComputedStyle(verdict);
      const tabs = document.querySelector('[role="tablist"]') as HTMLElement;
      const active = tabs.querySelector('[aria-selected="true"]') as HTMLElement;
      const tabCs = getComputedStyle(active);
      const trackCs = getComputedStyle(tabs);
      const heading = document.querySelector('[data-testid="call-summary"] section h2')!;
      const hcs = getComputedStyle(heading);
      const li = document.querySelector('[data-testid="call-summary"] section ul li')!;
      const lcs = getComputedStyle(li);
      const statuses = Array.from(document.querySelectorAll('[data-testid="email-helper-status"], [data-testid="hung-up-well-done"]'));
      const statusP = document.querySelector('[data-testid="email-helper-live"]')!.closest("p")!;
      return {
        row: {
          wrap: getComputedStyle(row).flexWrap,
          gap: getComputedStyle(row).gap,
          tops: [facts, verdict, readAloud].map((el) => Math.round(el.getBoundingClientRect().top)),
          readAloudDisplay: getComputedStyle(readAloud).display,
        },
        chip: {
          radius: fcs.borderTopLeftRadius,
          border: `${fcs.borderTopWidth} ${fcs.borderTopStyle} ${fcs.borderTopColor}`,
          size: parseFloat(fcs.fontSize),
          verdictRadius: vcs.borderTopLeftRadius,
          verdictSize: parseFloat(vcs.fontSize),
        },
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
        heading: { family: hcs.fontFamily.toLowerCase(), weight: hcs.fontWeight, size: parseFloat(hcs.fontSize) },
        bullet: { size: parseFloat(lcs.fontSize), lineHeight: lcs.lineHeight },
        status: {
          count: statuses.length,
          texts: statuses.map((e) => (e.textContent ?? "").trim()),
          fontSize: parseFloat(getComputedStyle(statusP).fontSize),
          color: getComputedStyle(statusP).color,
          oneLine: statuses.every((e) => statusP.contains(e)),
        },
        footerDelete: document.querySelectorAll('[data-testid="call-actions"], [data-testid="call-summary"] [data-testid="delete-call"]').length,
      };
    });
    expect(m.row.wrap).toBe("nowrap");
    expect(m.row.gap).toBe("8px");
    expect(new Set(m.row.tops).size).toBe(1);
    expect(m.row.readAloudDisplay).not.toBe("none");
    expect(m.chip.radius).toBe("999px");
    expect(m.chip.border).toBe("1px solid rgb(230, 231, 225)");
    expect(m.chip.size).toBeCloseTo(14, 0);
    expect(m.chip.verdictRadius).toBe("999px");
    expect(m.chip.verdictSize).toBeCloseTo(14, 0);
    expect(m.tabs.bg).toBe("rgb(236, 237, 231)");
    expect(m.tabs.padding).toBe("4px");
    expect(m.tabs.radius).toBe("999px");
    expect(m.tabs.activeBg).toBe("rgb(255, 255, 255)");
    expect(m.tabs.activeShadow).toContain("0px 1px 2px");
    expect(m.tabs.activeShadow).toContain("0.08");
    expect(m.tabs.activeWeight).toBe("700");
    expect(m.tabs.activeSize).toBeCloseTo(15, 0);
    expect(m.heading.family).toContain("literata");
    expect(m.heading.weight).toBe("500");
    expect(m.heading.size).toBeCloseTo(22, 0);
    expect(m.bullet.size).toBeCloseTo(17, 0);
    expect(parseFloat(m.bullet.lineHeight) / m.bullet.size).toBeCloseTo(1.5, 1);
    expect(m.status.count).toBe(2);
    expect(m.status.texts[0]).toContain("Emailed to Sarah at");
    expect(m.status.texts[1]).toBe("You hung up. Well done.");
    expect(m.status.fontSize).toBeCloseTo(15, 0);
    expect(m.status.color).toBe("rgb(74, 75, 70)");
    expect(m.status.oneLine).toBe(true);
    expect(m.footerDelete, "Delete lives only in the More menu").toBe(0);
  });

  test("read aloud chip toggles the words", async ({ page }) => {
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
    const read = page.getByTestId("read-aloud");
    await expect(read).toHaveText("Read aloud");
    await read.click();
    await expect(read).toHaveText("Stop reading");
    await read.click();
    await expect(read).toHaveText("Read aloud");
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
      const chip = document.querySelector('[data-testid="read-aloud"]')!;
      const row = document.querySelector('[data-testid="call-chips"]') as HTMLElement;
      return {
        titleSize: parseFloat(getComputedStyle(title).fontSize),
        chipDisplay: getComputedStyle(chip).display,
        rowWrap: getComputedStyle(row).flexWrap,
        scrollX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.titleSize).toBeCloseTo(30, 0);
    expect(m.chipDisplay).toBe("none");
    expect(m.rowWrap).toBe("nowrap");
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
