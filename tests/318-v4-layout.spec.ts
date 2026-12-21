import { expect, test } from "./fixtures";
import { proofPath, seedSettings } from "./helpers";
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
    await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-calm.png`) });

    const calm = await measure(page);

    // Be careful: amber card in the same space; the causing note gets the tag; status amber.
    await say(page, SAMPLE_LINES[1]);
    await page.getByTestId("status-careful").waitFor();
    const carefulCard = page.getByTestId("status-careful");
    await expect(carefulCard).toContainText("Be careful");
    await expect(carefulCard).toContainText("They said:");
    await expect(carefulCard).toContainText("it will be cut off today");
    await expect(carefulCard).toContainText("Real companies don't rush you like this.");
    await expect(carefulCard).toContainText("Don't give out any information. Ask who they are and say you'll call back.");
    const tag = page.getByTestId("note-tag-careful");
    await expect(tag).toHaveCount(1);
    await expect(tag).toHaveText("Be careful");
    const taggedNote = tag.locator("xpath=ancestor::li");
    await expect(taggedNote).toContainText("Says my account will be cut off today.");
    await expect(page.getByTestId("bar-status")).toHaveText("Be careful");
    expect(await page.getByTestId("bar-status").evaluate((el) => getComputedStyle(el).color)).toBe("rgb(110, 68, 0)");
    const careful = await measure(page);
    await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-careful.png`) });

    // STOP.
    for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
    await page.getByTestId("status-stop").waitFor();
    const stop = await measure(page);
    await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-stop.png`) });

    // Title, warning-space top and bottom bar never move in any state. The warning space's
    // height and the notes' top edge hold in calm and Be careful; in STOP main's V3 STOP card
    // box is kept as it is until V4-4 replaces it, so the slot grows to hold it.
    for (const [name, m] of [["careful", careful], ["stop", stop]] as const) {
      expect(m.titleTop, `title y in ${name}`).toBe(calm.titleTop);
      expect(m.warnTop, `warning space y in ${name}`).toBe(calm.warnTop);
      expect(m.barTop, `bottom bar y in ${name}`).toBe(calm.barTop);
      expect(m.barHeight, `bottom bar height in ${name}`).toBe(calm.barHeight);
    }
    expect(careful.warnHeight, "warning space height in careful").toBe(calm.warnHeight);
    expect(careful.notesTop, "notes label y in careful").toBe(calm.notesTop);
  });
}

// Proof captures for the planner: calm, Be careful and STOP at 390x844 and 1440x900,
// 100% and 200% text, normal and high contrast.
for (const vp of [
  { name: "phone", width: 390, height: 844 },
  { name: "laptop", width: 1440, height: 900 },
])
  for (const step of [
    { name: "100", textStep: 0 },
    { name: "200", textStep: 4 },
  ])
    for (const contrast of ["normal", "high"] as const) {
      test(`V4-1 proof ${vp.name} ${step.name}% ${contrast}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await seedSettings(page, { textStep: step.textStep, contrast });
        await routeChecks(page, sampleReply);
        await openScripted(page, { helper: SARAH });
        await page.getByTestId("tip-card").waitFor();
        await say(page, SAMPLE_LINES[0]);
        await expect(page.getByTestId("note")).toHaveCount(1);
        await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-${step.name}-${contrast}-calm.png`) });
        await say(page, SAMPLE_LINES[1]);
        await page.getByTestId("status-careful").waitFor();
        await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-${step.name}-${contrast}-careful.png`) });
        for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
        await page.getByTestId("status-stop").waitFor();
        await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-${step.name}-${contrast}-stop.png`) });
      });
    }
