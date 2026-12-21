import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// V4 call screen (issue 318, V4-1): the title, the warning space, the notes' top edge and the
// bottom bar keep the same y-position in calm, Be careful and STOP, at 390x844 and 1440x900.
// The calm state holds the fixed warning space's grey tip card; the notes sit under
// "WHAT THEY SAID" with the newest line tinted and bold; the bottom bar carries the status,
// the plain timer and the black Stop pill.

type Boxes = {
  titleTop: number;
  warnTop: number;
  warnHeight: number;
  notesTop: number;
  barTop: number;
  barHeight: number;
};

async function measure(page: import("@playwright/test").Page): Promise<Boxes> {
  return page.evaluate(() => {
    const r = (sel: string) => document.querySelector<HTMLElement>(sel)!.getBoundingClientRect();
    const title = r(".listen-title");
    const warn = r('[data-testid="warning-space"]');
    const label = r(".v4-said-label");
    const bar = r('[data-testid="listen-bar"]');
    const head = r(".listen-head");
    const adv = document.querySelector<HTMLElement>(".advice")!;
    return {
      titleTop: Math.round(title.top * 10) / 10,
      warnTop: Math.round(warn.top * 10) / 10,
      warnHeight: Math.round(warn.height * 10) / 10,
      notesTop: Math.round(label.top * 10) / 10,
      barTop: Math.round(bar.top * 10) / 10,
      barHeight: Math.round(bar.height * 10) / 10,
    };
  });
}

for (const vp of [
  { name: "phone", width: 390, height: 844 },
  { name: "laptop", width: 1440, height: 900 },
]) {
  test(`V4-1 fixed layout holds in calm, Be careful and STOP at ${vp.width}x${vp.height}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await page.getByTestId("tip-card").waitFor();
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);

    // Calm: pill, meta, title, tip card, WHAT THEY SAID, newest note, bottom bar.
    await expect(page.getByTestId("listening-pill")).toHaveText("Listening");
    await expect(page.getByTestId("listen-meta")).toHaveText(/^(Sample call · )?Today, \d/);
    await expect(page.getByTestId("tip-card")).toContainText("WHAT TO WATCH FOR");
    await expect(page.getByTestId("tip-card")).toContainText(
      "Hang up if they ask for a code, a password, a card number, gift cards, or your screen.",
    );
    await expect(page.getByTestId("tip-card")).toContainText(
      "If I hear something, I'll tell you right here. Nothing else on the screen will move.",
    );
    await expect(page.locator(".v4-said-label")).toHaveText("WHAT THEY SAID");
    await expect(page.getByTestId("bar-status")).toHaveText("No warning signs");
    const statusColor = await page.getByTestId("bar-status").evaluate((el) => getComputedStyle(el).color);
    expect(statusColor).toBe("rgb(59, 69, 18)");
    const newest = page.getByTestId("note").last();
    expect(await newest.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(243, 242, 236)");
    expect(await newest.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("700");
    await page.screenshot({ path: `/tmp/v4-1-${vp.name}-calm.png` });

    const calm = await measure(page);

    // Be careful.
    await say(page, SAMPLE_LINES[1]);
    await page.getByTestId("status-careful").waitFor();
    const careful = await measure(page);
    await page.screenshot({ path: `/tmp/v4-1-${vp.name}-careful.png` });

    // STOP.
    for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
    await page.getByTestId("status-stop").waitFor();
    const stop = await measure(page);
    await page.screenshot({ path: `/tmp/v4-1-${vp.name}-stop.png` });

    for (const [name, m] of [["careful", careful], ["stop", stop]] as const) {
      expect(m.titleTop, `title y in ${name}`).toBe(calm.titleTop);
      expect(m.warnTop, `warning space y in ${name}`).toBe(calm.warnTop);
      expect(m.warnHeight, `warning space height in ${name}`).toBe(calm.warnHeight);
      expect(m.notesTop, `notes label y in ${name}`).toBe(calm.notesTop);
      expect(m.barTop, `bottom bar y in ${name}`).toBe(calm.barTop);
      expect(m.barHeight, `bottom bar height in ${name}`).toBe(calm.barHeight);
    }
  });
}
