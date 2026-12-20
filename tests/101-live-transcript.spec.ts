import { expect, test } from "./fixtures";
import { APP, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, sayPartial } from "./listening-script";

// Slice 250 (#250): the words as they are heard land on the listening screen
// itself, line by line, newest at the bottom. Scripted source on the demo
// entry (the demo call with scripted words, so no paid calls): partial words
// appear while the turn is still being spoken, then stay as finished lines.

test.describe("live transcript strip", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
    await page.getByTestId("listening-pill").waitFor({ timeout: 30_000 });
    await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
  });

  test("partial words appear while spoken, then stay as finished lines, in order", async ({ page }) => {
    // Nothing heard yet: no strip.
    await expect(page.getByTestId("live-strip")).toHaveCount(0);
    const t0 = Date.now();
    await sayPartial(page, "Hi, this is Kevin");
    await expect(page.getByTestId("live-line").filter({ hasText: "Hi, this is Kevin" })).toBeVisible({ timeout: 10_000 });
    // Words land within about a second or two of speech (issue #250).
    expect(Date.now() - t0).toBeLessThan(2000);
    await say(page, "Hi, this is Kevin from the phone company.");
    await sayPartial(page, "There is a problem");
    await expect(
      page.getByTestId("live-line").filter({ hasText: "There is a problem" }),
    ).toBeVisible({ timeout: 10_000 });
    const lines = await page.getByTestId("live-line").allInnerTexts();
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines[lines.length - 2]).toContain("Kevin from the phone company");
    expect(lines[lines.length - 1]).toContain("There is a problem");
  });

  test("the strip is the demo call's own log region", async ({ page }) => {
    await sayPartial(page, "Hello?");
    const strip = page.getByTestId("live-strip");
    await expect(strip).toBeVisible({ timeout: 10_000 });
    await expect(strip).toHaveAttribute("role", "log");
  });

  test("the strip sticks to its newest line when it overflows", async ({ page }) => {
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await sayPartial(
      page,
      "As a loyal customer you get a fifty dollar credit and I need you to install AnyDesk so I can fix it right now",
    );
    const strip = page.getByTestId("live-strip");
    await expect(strip).toBeVisible({ timeout: 10_000 });
    const stuck = await strip.evaluate((el) => ({
      overflow: el.scrollHeight - el.clientHeight,
      atBottom: el.scrollTop + el.clientHeight >= el.scrollHeight - 2,
    }));
    expect(stuck.overflow).toBeGreaterThan(0);
    expect(stuck.atBottom).toBe(true);
  });

  test("the Everything said tab shows the words once, with no strip", async ({ page }) => {
    await say(page, SAMPLE_LINES[0]);
    await sayPartial(page, "Still speaking right now");
    await expect(page.getByTestId("live-strip")).toBeVisible({ timeout: 10_000 });
    await page.getByRole("tab", { name: "Everything said" }).click();
    await expect(page.getByTestId("full-text")).toBeVisible();
    await expect(page.getByTestId("live-strip")).toHaveCount(0);
    await expect(page.getByTestId("full-text")).toContainText("Still speaking right now");
  });

  test("phone 200%: live speech re-fits, newest note stays fully visible", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, "Hello?");
    await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await sayPartial(
      page,
      "Hi, this is Kevin from Public Mobile billing calling about your account being cut off today unless you pay right now",
    );
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
      const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
      const note = document.querySelector<HTMLElement>('[data-testid="note"]')!;
      const sr = scroll.getBoundingClientRect();
      const nr = note.getBoundingClientRect();
      return {
        fits: root.dataset.fits,
        visibleNotePx: Math.max(0, Math.min(nr.bottom, sr.bottom) - Math.max(nr.top, sr.top)),
        noteLineH: parseFloat(getComputedStyle(note).lineHeight),
      };
    });
    expect(m.fits).toBe("true");
    expect(m.visibleNotePx).toBeGreaterThanOrEqual(m.noteLineH + 7);
  });
});
