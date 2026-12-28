import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

const steps = [
  "Put your phone on speaker.",
  "Turn your phone's volume up.",
  "Put the phone next to this screen.",
  "Make sure this page can use the microphone.",
];

async function openQuiet(page: Page, width = 390, height = 844, textStep = 0) {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep, contrast: "normal" });
  const checks = await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  await expect(page.getByTestId("status-quiet")).toBeVisible();
  return checks;
}

async function expectSameCall(page: Page, call: string | null) {
  await expect(page).toHaveURL(/\/listening\?audioSource=script$/);
  await expect(page.getByTestId("listening")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBe(call);
  expect(await page.evaluate(() => window.__myCallHelperScriptOpen)).toBe(1);
}

test("385 More help opens on the same quiet call, with its listening source and checks still running", async ({ page }) => {
  const checks = await openQuiet(page);
  const call = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  expect(call).toBeTruthy();
  await page.getByTestId("quiet-more-help").click();
  await expectSameCall(page, call);
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("ol > li")).toHaveText(steps);
  await say(page, SAMPLE_LINES[0]);
  await expect.poll(() => checks.some((check) => check.text.includes(SAMPLE_LINES[0]))).toBe(true);
  await expect(sheet).toBeVisible();
  await expectSameCall(page, call);
});

test("385 Back to the call, Escape and the scrim close help and return focus; Read all help opens a new tab", async ({ page }) => {
  await openQuiet(page);
  const call = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  const trigger = page.getByRole("button", { name: "More help" });
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  const back = sheet.getByRole("button", { name: "Back to the call" });
  const read = sheet.getByRole("link", { name: "Read all help" });
  await trigger.click();
  await expect(sheet.getByRole("heading", { name: "If I can't hear the call" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(back).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(read).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(back).toBeFocused();
  await back.click();
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.mouse.click(1, 1);
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  const [help] = await Promise.all([page.waitForEvent("popup"), read.click()]);
  await expect(help).toHaveURL(/\/help$/);
  await expectSameCall(page, call);
  await expect(sheet).toBeVisible();
  await help.close();
  await back.click();
  await expect(trigger).toBeFocused();
});

for (const [level, line] of [["careful", SAMPLE_LINES[1]], ["stop", SAMPLE_LINES[4]]] as const) {
  test(`385 ${level} arriving while help is open closes the sheet immediately`, async ({ page }) => {
    await openQuiet(page);
    await page.getByTestId("quiet-more-help").click();
    const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    await expect(sheet).toBeVisible();
    await say(page, line);
    await expect(page.getByTestId(`status-${level}`)).toBeVisible({ timeout: 15_000 });
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => window.__myCallHelperScriptOpen)).toBe(1);
  });
}

for (const [width, height] of [[320, 568], [700, 900], [1366, 900]] as const) {
  test(`385 help sheet uses the Display form at ${width}x${height} 200%`, async ({ page }, testInfo) => {
    await openQuiet(page, width, height, 4);
    await page.getByTestId("quiet-more-help").click();
    const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    await expect(sheet).toBeVisible();
    const layout = await sheet.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const sc = el.querySelector<HTMLElement>('[data-testid="help-scroll"]')!;
      return { x: box.x, y: box.y, width: box.width, height: box.height, bottom: box.bottom, scroll: sc.scrollHeight, client: sc.clientHeight, scrollWidth: sc.scrollWidth, clientWidth: sc.clientWidth, sheetOverflow: el.scrollHeight - el.clientHeight };
    });
    expect(layout.y).toBeGreaterThanOrEqual(0);
    expect(layout.bottom).toBeLessThanOrEqual(height + 1);
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
    // The sheet itself never scrolls: the inner area does.
    expect(layout.sheetOverflow).toBeLessThanOrEqual(1);
    if (width < 700) {
      expect(layout.x).toBe(0);
      expect(layout.width).toBe(width);
      expect(layout.bottom).toBeCloseTo(height, 0);
      expect(layout.scroll).toBeGreaterThan(layout.client);
    } else {
      expect(layout.width).toBe(480);
      expect(layout.x).toBeCloseTo((width - 480) / 2, 0);
      expect(layout.y + layout.height / 2).toBeCloseTo(height / 2, 0);
    }
    for (const step of await sheet.locator("ol > li").all()) {
      await step.scrollIntoViewIfNeeded();
      await expect(step).toBeInViewport({ ratio: 0.9 });
    }
    await sheet.getByRole("button", { name: "Back to the call" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`385-help-${width}-200.png`) });
  });
}

test("385 pictures: the sheet open over a live quiet call", async ({ page }) => {
  test.setTimeout(120_000);
  for (const [name, width, height, textStep] of [
    ["sheet-390x844-100", 390, 844, 0],
    ["sheet-820x1180-100", 820, 1180, 0],
    ["sheet-320x568-200", 320, 568, 4],
  ] as const) {
    await openQuiet(page, width, height, textStep);
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.getByTestId("quiet-more-help").click();
    const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    await expect(sheet).toBeVisible();
    await page.screenshot({ path: proofPath(`385/${name}.png`) });
    if (width === 320) {
      // The bottom of the sheet at 320x568 200%: the link reached and the pill gone (the pinned
      // Back button stays at the bottom).
      const read = sheet.getByRole("link", { name: "Read all help" });
      await read.scrollIntoViewIfNeeded();
      await expect(read).toBeInViewport();
      await expect(sheet.locator('[data-testid="more-below"]')).toHaveAttribute("data-shown", "false");
      await page.waitForTimeout(300);
      await page.screenshot({ path: proofPath(`385/${name}-bottom.png`) });
    }
  }
});

// Designer review of e7041eb (comment 8112351519): only while the content is taller than the
// sheet, "Back to the call" is pinned at the bottom (12px above the sheet's bottom edge plus
// the safe area) and the title, the steps and "Read all help" scroll above it with the usual
// "More below" pill and white fade 12px above the pinned button. Where everything fits,
// nothing changes: no pin line and no pill.
test("385 pinned Back, the More below pill, and every word reachable at 320x568, 667x375 and 844x390", async ({ page }) => {
  test.setTimeout(420_000);
  for (const [width, height] of [[320, 568], [667, 375], [844, 390]] as const) {
    for (const step of [0, 1, 2, 3, 4]) {
      const cell = `${width}x${height} ${100 + step * 25}%`;
      await openQuiet(page, width, height, step);
      await page.getByTestId("quiet-more-help").click();
      const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
      await expect(sheet).toBeVisible();
      const back = sheet.getByRole("button", { name: "Back to the call" });
      const pill = sheet.locator('[data-testid="more-below"][data-shown="true"] button');

      const measure = () =>
        sheet.evaluate((el) => {
          const sc = el.querySelector<HTMLElement>('[data-testid="help-scroll"]')!;
          const pin = el.querySelector<HTMLElement>('[data-testid="help-pin"]');
          const backEl = [...el.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === "Back to the call")!;
          const readEl = el.querySelector<HTMLAnchorElement>('a[href="/help"]')!;
          const wrap = el.querySelector<HTMLElement>('[data-testid="more-below"]');
          const pillEl = wrap?.querySelector<HTMLButtonElement>("button") ?? null;
          const r = (x: Element) => x.getBoundingClientRect();
          const rect = (x: DOMRect) => ({ top: x.top, bottom: x.bottom, left: x.left, right: x.right, width: x.width, height: x.height });
          const s = r(el);
          // Each line of words in the scrolling area.
          const lines: DOMRect[] = [];
          const walker = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT);
          const range = document.createRange();
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!n.textContent?.trim()) continue;
            range.selectNodeContents(n);
            for (const q of range.getClientRects()) if (q.width > 2) lines.push(q);
          }
          const hit = (a: DOMRect, b: DOMRect) => a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
          const box = r(sc);
          const pr = pillEl && getComputedStyle(wrap!).visibility === "visible" ? r(pillEl) : null;
          // The words of the Read all help link (the cut-button rule measures a plain link by its words).
          const rr = document.createRange();
          rr.selectNodeContents(readEl);
          const readWords = rr.getBoundingClientRect();
          const controls = [...sc.querySelectorAll<HTMLElement>("button, a[href]")].map(r).filter((q) => q.width > 2);
          const fadeBottom = wrap ? r(wrap).bottom : 0;
          const fadeTop = wrap ? fadeBottom - parseFloat(getComputedStyle(wrap, "::before").height) : 0;
          const over = pr ? lines.filter((q) => q.bottom > box.top + 1 && q.top < box.bottom - 1 && hit(pr, q)) : [];
          return {
            pinned: el.dataset.pinned === "true",
            sheet: rect(s),
            sheetInner: el.clientWidth,
            scroll: { top: sc.scrollTop, height: sc.scrollHeight, client: sc.clientHeight, box: rect(box) },
            back: rect(r(backEl)),
            read: rect(r(readEl)),
            readWords: rect(readWords),
            backInPin: !!pin && pin.contains(backEl),
            readInPin: !!pin && pin.contains(readEl),
            stepsHidden: [...sc.querySelectorAll("ol > li")].some((li) => r(li).bottom > box.bottom + 1),
            pinGapAbove: pin ? r(backEl).top - r(pin).top - parseFloat(getComputedStyle(pin).borderTopWidth) : null,
            pinLine: pin ? parseFloat(getComputedStyle(pin, "::before").borderTopWidth) : 0,
            pinGapBelow: pin ? s.bottom - r(backEl).bottom : null,
            pill: pr ? { ...rect(pr), text: pillEl!.textContent?.trim(), place: wrap!.dataset.place } : null,
            pillOverControls: pr ? controls.filter((q) => hit(pr, q)).length : 0,
            pillOverLines: over.map((q) => ({ top: Math.round(q.top), bottom: Math.round(q.bottom) })),
            fade: { top: Math.round(fadeTop), bottom: Math.round(fadeBottom) },
            pillGapAbovePin: pr && pin ? r(pin).top - pr.bottom : null,
          };
        });

      const whole = (m: Awaited<ReturnType<typeof measure>>, when: string) => {
        expect(m.back.top, `${cell} ${when}: button top in view`).toBeGreaterThanOrEqual(-0.5);
        expect(m.back.bottom, `${cell} ${when}: button bottom in view`).toBeLessThanOrEqual(Math.min(height, m.sheet.bottom) + 0.5);
        expect(m.back.height, `${cell} ${when}: button at least 56px`).toBeGreaterThanOrEqual(56);
        expect(m.back.left, `${cell} ${when}: button inside the sheet`).toBeGreaterThanOrEqual(m.sheet.left - 0.5);
        expect(m.back.right, `${cell} ${when}: button inside the sheet`).toBeLessThanOrEqual(m.sheet.right + 0.5);
        if (height < 500) {
          expect(m.backInPin && m.readInPin, `${cell} ${when}: both actions are pinned`).toBe(true);
          expect(m.read.left - m.back.right, `${cell} ${when}: Read all help sits beside Back`).toBeGreaterThanOrEqual(11.5);
          expect(m.read.height, `${cell} ${when}: link target`).toBeGreaterThanOrEqual(44);
          expect(Math.abs((m.read.top + m.read.bottom - m.back.top - m.back.bottom) / 2), `${cell} ${when}: aligned row`).toBeLessThanOrEqual(1);
        } else {
          expect(m.readInPin, `${cell} ${when}: Read all help stays in the upright scroll`).toBe(false);
          expect(Math.abs(m.back.width - (m.sheetInner - 48)), `${cell} ${when}: Back fills content width`).toBeLessThanOrEqual(1);
        }
      };

      const open = await measure();
      whole(open, "on opening");
      if (open.pinned) {
        if (height >= 500) expect(open.scroll.height, `${cell}: pinned only when upright content is taller than the sheet`).toBeGreaterThan(open.scroll.client + 0.5);
        expect(open.backInPin, `${cell}: Back is pinned at the bottom`).toBe(true);
        expect(open.pinLine, `${cell}: the pin line shows`).toBeGreaterThan(0);
        expect(open.pinGapAbove, `${cell}: 12px inside the pin line`).toBeCloseTo(12, 0);
        // 12px on the bottom sheet; the centred panel adds its 1px border outside that.
        expect(open.pinGapBelow, `${cell}: Back sits 12px above the sheet's bottom edge`).toBeGreaterThanOrEqual(11.5);
        expect(open.pinGapBelow, `${cell}: Back sits 12px above the sheet's bottom edge`).toBeLessThanOrEqual(13.5);
        if (height < 500 && !open.stepsHidden) {
          await expect(pill, `${cell}: steps fit so there is no pill`).toHaveCount(0);
          expect(open.pill).toBeNull();
        } else {
          await expect(pill, `${cell}: More below shows while the end is below`).toBeVisible();
          await expect(pill).toHaveText("More below ↓");
          // The opening snapshot can predate MoreBelow's observer; measure again now the pill is there.
          const withPill = await measure();
          expect(withPill.pill, `${cell}: pill measured`).not.toBeNull();
          // The pill clears the pin line by 12px, or lifts above an upright cut link.
          expect(withPill.pillGapAbovePin, `${cell}: the pill clears the pinned row by at least 12px`).toBeGreaterThanOrEqual(11.5);
          expect(withPill.pillOverControls, `${cell}: pill covers no control`).toBe(0);
          if (withPill.pill!.place === "rest") {
            // At rest: 12px above the pin line, and every word it lies over is in the fade.
            expect(withPill.pillGapAbovePin, `${cell}: pill sits 12px above the pinned row`).toBeLessThanOrEqual(14);
            // Every word line the pill lies over is in the white fade above the pinned button.
            expect(
              withPill.pillOverLines.filter((l) => l.bottom <= withPill.fade.top + 1),
              `${cell}: pill covers no word above the fade (lines ${JSON.stringify(withPill.pillOverLines)} vs fade ${JSON.stringify(withPill.fade)})`,
            ).toEqual([]);
          } else {
            // Lifted above "Read all help" (the cut-button rule): 12px above the link's words.
            expect(withPill.pill!.place, `${cell}: pill place`).toBe("above");
            expect(Math.abs(withPill.readWords.top - withPill.pill!.bottom - 12), `${cell}: pill sits 12px above Read all help`).toBeLessThanOrEqual(2);
          }
        }
      } else {
        expect(open.scroll.height, `${cell}: not pinned means everything fits`).toBeLessThanOrEqual(open.scroll.client + 1);
        expect(open.backInPin, `${cell}: no pin line when everything fits`).toBe(false);
        expect(open.pinLine, `${cell}: no pin line when everything fits`).toBe(0);
        expect(open.pill, `${cell}: no pill when everything fits`).toBeNull();
      }

      // Every step and Read all help reachable, pressing the pill when it shows; the pill goes
      // away at the end and Back stays whole and in view after scrolling.
      const reached = new Set<number>();
      const visibleNow = () =>
        sheet.evaluate((el) => {
          const sc = el.querySelector<HTMLElement>('[data-testid="help-scroll"]')!;
          const box = sc.getBoundingClientRect();
          const steps = [...sc.querySelectorAll("ol > li")].map((li) => {
            const r = li.getBoundingClientRect();
            return r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
          });
          const readEl = el.querySelector<HTMLAnchorElement>('a[href="/help"]')!;
          const read = readEl.getBoundingClientRect();
          const readBox = sc.contains(readEl) ? box : el.getBoundingClientRect();
          return { steps, read: read.top >= readBox.top - 1 && read.bottom <= readBox.bottom + 1 };
        });
      const record = async () => {
        const v = await visibleNow();
        v.steps.forEach((seen, i) => {
          if (seen) reached.add(i);
        });
        return v.read;
      };
      let readSeen = await record();
      for (let i = 0; i < 40 && (await pill.count()); i++) {
        await pill.click();
        await page.waitForTimeout(300);
        readSeen = (await record()) || readSeen;
      }
      expect(await pill.count(), `${cell}: the pill goes away at the end`).toBe(0);
      if (!readSeen) {
        await sheet.getByRole("link", { name: "Read all help" }).scrollIntoViewIfNeeded();
        readSeen = await record();
      }
      expect([...reached].sort(), `${cell}: every step reached`).toEqual([0, 1, 2, 3]);
      expect(readSeen, `${cell}: Read all help reached`).toBe(true);
      const end = await measure();
      whole(end, "after scrolling");
      if (end.pinned) expect(end.pill, `${cell}: no pill at the end`).toBeNull();

      // Tab order still loops inside the sheet.
      const title = sheet.getByRole("heading", { name: "If I can't hear the call" });
      await title.focus();
      const names: string[] = [];
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Tab");
        const focused = await page.evaluate(() => {
          const a = document.activeElement as HTMLElement | null;
          const sheetEl = document.querySelector('[data-testid="listening-help-sheet"]');
          return { inside: !!a && !!sheetEl && sheetEl.contains(a), name: a?.textContent?.trim() ?? "" };
        });
        expect(focused.inside, `${cell}: Tab ${i + 1} stays inside the sheet`).toBe(true);
        names.push(focused.name);
      }
      expect(names, `${cell}: Tab reaches both controls`).toContain("Back to the call");
      expect(names, `${cell}: Tab reaches both controls`).toContain("Read all help");
    }
  }
});

for (const [width, height, step] of [[667, 375, 0], [844, 390, 1], [844, 390, 4]] as const) {
  test(`385 sideways pinned row ${width}x${height} ${100 + step * 25}%`, async ({ page }, testInfo) => {
    await openQuiet(page, width, height, step);
    const call = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
    await page.getByTestId("quiet-more-help").click();
    const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
    const pin = sheet.getByTestId("help-pin");
    const back = pin.getByRole("button", { name: "Back to the call" });
    const read = pin.getByRole("link", { name: "Read all help" });
    await expect(back).toBeVisible();
    await expect(read).toBeVisible();
    const measure = () => pin.evaluate((row) => {
      const button = row.querySelector("button")!;
      const link = row.querySelector("a")!;
      const b = button.getBoundingClientRect();
      const l = link.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      const style = getComputedStyle(button);
      const label = document.createRange();
      label.selectNodeContents(button);
      const words = label.getBoundingClientRect();
      const sheet = row.closest('[data-testid="listening-help-sheet"]')!;
      const scroll = sheet.querySelector('[data-testid="help-scroll"]')!;
      const sc = scroll.getBoundingClientRect();
      const pill = sheet.querySelector<HTMLElement>('[data-testid="more-below"][data-shown="true"] button');
      const pillRect = pill?.getBoundingClientRect();
      const stepsHidden = [...scroll.querySelectorAll("ol > li")].some((li) => li.getBoundingClientRect().bottom > sc.bottom + 1);
      return {
        topGap: b.top - r.top - parseFloat(getComputedStyle(row).borderTopWidth),
        bottomGap: r.bottom - b.bottom,
        buttonHeight: b.height,
        linkHeight: l.height,
        linkRight: l.right,
        rowRight: r.right,
        horizontalGap: l.left - b.right,
        midpointDelta: Math.abs((b.top + b.bottom) / 2 - (l.top + l.bottom) / 2),
        extraWidth: b.width - words.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth),
        stepsHidden,
        pillGap: pillRect ? r.top - pillRect.bottom : null,
      };
    });
    let metrics = await measure();
    if (metrics.stepsHidden) {
      // MoreBelow renders after its IntersectionObserver first reports the hidden end.
      await expect(sheet.locator('[data-testid="more-below"][data-shown="true"] button')).toBeVisible({ timeout: 1000 });
      metrics = await measure();
    }
    console.log("385 sideways row", JSON.stringify({ width, height, step, metrics }));
    expect(metrics.topGap).toBeCloseTo(12, 0);
    expect(metrics.bottomGap).toBeCloseTo(12, 0);
    expect(metrics.buttonHeight).toBeGreaterThanOrEqual(56);
    expect(metrics.linkHeight).toBeGreaterThanOrEqual(44);
    expect(metrics.linkRight).toBeLessThanOrEqual(metrics.rowRight);
    expect(metrics.horizontalGap).toBeGreaterThanOrEqual(11.5);
    expect(metrics.midpointDelta).toBeLessThanOrEqual(1);
    expect(Math.abs(metrics.extraWidth)).toBeLessThanOrEqual(3);
    if (metrics.stepsHidden) expect(metrics.pillGap).toBeCloseTo(12, 0);
    else expect(metrics.pillGap).toBeNull();
    await page.screenshot({ path: testInfo.outputPath(`hs-${width}x${height}-${100 + step * 25}.png`) });
    const [help] = await Promise.all([page.waitForEvent("popup"), read.click()]);
    await expect(help).toHaveURL(/\/help$/);
    await expectSameCall(page, call);
    await expect(sheet).toBeVisible();
    await help.close();
  });
}

test("385 the pin line stays 1px in forced colors", async ({ page }) => {
  await openQuiet(page, 320, 568, 4);
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toHaveAttribute("data-pinned", "true");
  await page.emulateMedia({ forcedColors: "active" });
  const line = await sheet.getByTestId("help-pin").evaluate((pin) => parseFloat(getComputedStyle(pin, "::before").borderTopWidth));
  expect(line, "pin line stays 1px in forced colors").toBe(1);
});

test("385 pinned at 320x568 200%: STOP arriving closes the sheet at once", async ({ page }) => {
  await openQuiet(page, 320, 568, 4);
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute("data-pinned", "true");
  await say(page, SAMPLE_LINES[4]);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
  await expect(sheet).toHaveCount(0);
  expect(await page.evaluate(() => window.__myCallHelperScriptOpen)).toBe(1);
});

test("385 focus stays on Back when the sheet pins or unpins", async ({ page }) => {
  // Fits at 100% (unpinned), then 200% makes the content taller than the sheet: it pins.
  await openQuiet(page, 320, 568, 0);
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute("data-pinned", "false");
  const back = sheet.getByRole("button", { name: "Back to the call" });
  await back.focus();
  await expect(back).toBeFocused();
  await page.evaluate(() => document.documentElement.setAttribute("data-text-step", "4"));
  await expect(sheet).toHaveAttribute("data-pinned", "true");
  await expect(back).toBeFocused();

  // Pinned at 200%, then 100% unpins: focus stays on Back the other way too.
  await openQuiet(page, 320, 568, 4);
  await page.getByTestId("quiet-more-help").click();
  const sheet2 = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet2).toBeVisible();
  await expect(sheet2).toHaveAttribute("data-pinned", "true");
  const back2 = sheet2.getByRole("button", { name: "Back to the call" });
  await back2.focus();
  await expect(back2).toBeFocused();
  await page.evaluate(() => document.documentElement.setAttribute("data-text-step", "0"));
  await expect(sheet2).toHaveAttribute("data-pinned", "false");
  await expect(back2).toBeFocused();
});
