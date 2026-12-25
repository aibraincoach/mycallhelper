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
    await page.addInitScript(() => {
      const w = window as unknown as { __vibrates: number[] };
      w.__vibrates = [];
      Object.defineProperty(navigator, "vibrate", { value: (ms: number) => { w.__vibrates.push(ms); return true; }, configurable: true });
    });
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
      "If I hear something, I'll tell you right here.",
    );
    await expect(page.getByTestId("tip-card")).not.toContainText("Nothing else on the screen");
    const tip = await page.getByTestId("tip-card").evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, edge: `${cs.borderLeftWidth} ${cs.borderLeftStyle} ${cs.borderLeftColor}`, padLeft: cs.paddingLeft };
    });
    expect(tip).toEqual({ bg: "rgb(238, 240, 223)", edge: "6px solid rgb(70, 82, 26)", padLeft: "14px" });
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

    // STOP: solid red card in the same space, white text; notes visible under it; the
    // causing line gets the red STOP tag; one soft buzz; I hung up + Call Sarah in the bar.
    for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
    await page.getByTestId("status-stop").waitFor();
    const stopCard = page.getByTestId("status-stop");
    await expect(stopCard).toContainText("STOP");
    await expect(stopCard).toContainText("Hang up now.");
    await expect(stopCard).toContainText("THEY SAID");
    await expect(stopCard).toContainText("Read me the code we just texted you");
    await expect(stopCard).toContainText("Your notes are still below.");
    expect(await stopCard.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(179, 38, 30)");
    expect(await stopCard.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(255, 255, 255)");
    await expect(page.getByTestId("note")).toHaveCount(5);
    const stopTag = page.getByTestId("note-tag-stop");
    await expect(stopTag).toHaveCount(1);
    await expect(stopTag).toHaveText("STOP");
    await expect(stopTag.locator("xpath=ancestor::li")).toContainText("Asks me to read him the code he texted.");
    await expect(page.getByTestId("buzz-indicator")).toHaveText("1 soft buzz");
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await expect(page.getByTestId("stop-call")).toHaveText("Call Sarah");
    expect(await page.evaluate(() => (window as unknown as { __vibrates: number[] }).__vibrates)).toEqual([200]);
    const stop = await measure(page);
    await page.waitForTimeout(700);
    await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-stop.png`) });

    // V4-4: the fixed warning space is tall enough for the tallest STOP card at 100%, so
    // NOTHING MOVES: title, warning space (y and height), notes label and bottom bar keep
    // identical positions in calm, Be careful and STOP.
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
        await page.waitForTimeout(700);
        await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-${step.name}-${contrast}-calm.png`) });
        await say(page, SAMPLE_LINES[1]);
        await page.getByTestId("status-careful").waitFor();
        await page.waitForTimeout(700);
        await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-${step.name}-${contrast}-careful.png`) });
        for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
        await page.getByTestId("status-stop").waitFor();
        await page.waitForTimeout(700);
        await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-${step.name}-${contrast}-stop.png`) });
      });
    }

// Issue 282 (restored): the top fade on the notes list is at most 64px and stops where the
// newest note starts (--note-fade from NotesPanel); it never fades the newest note.
test("V4 note top fade: only older notes fade, never the newest (issue 282)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  // The newest note is long (several lines), so at the bottom of the list its top sits less
  // than the 64px cap below the scroll top: the fade must come from --note-fade, not a fallback.
  await routeChecks(page, () => ({
    level: "ok",
    notes: Array.from({ length: 16 }, (_, i) =>
      i === 15
        ? "Note 16: the caller talked about the appointment on Friday, asked for the code we texted, and said the account would be cut off today unless I read the numbers back."
        : `Note ${i + 1}: the caller talked about the appointment on Friday.`,
    ),
  }));
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(16);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const m = await page.evaluate(() => {
    const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]')!;
    const notes = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')];
    const last = notes[notes.length - 1];
    const cs = getComputedStyle(scroll);
    return {
      scrolled: scroll.dataset.scrolled,
      scrollTop: scroll.scrollTop,
      mask: cs.maskImage || (cs as unknown as { webkitMaskImage: string }).webkitMaskImage,
      fadeVar: scroll.style.getPropertyValue("--note-fade"),
      lastTop: last.getBoundingClientRect().top - scroll.getBoundingClientRect().top,
    };
  });
  expect(m.scrolled).toBe("true");
  expect(m.scrollTop).toBeGreaterThan(0);
  const expected = Math.max(0, Math.min(64, Math.round(m.lastTop)));
  expect(expected, "the newest note's top is below the 64px cap").toBeLessThan(64);
  expect(expected).toBeGreaterThan(0);
  expect(m.fadeVar).toBe(`${expected}px`);
  expect(m.mask).toContain(`${expected}px`);
  // NotesPanel rounds --note-fade to whole pixels, so allow half a pixel of rounding.
  expect(m.lastTop).toBeGreaterThanOrEqual(expected - 0.5);
});

// #347: at 175%+ on phones only the rule shows, so the notes stay in view.
test("V4-1 calm at text step 4: phone hides the tip label, laptop keeps it", async ({ page }) => {
  for (const vp of [
    { width: 390, height: 844, labelHidden: true },
    { width: 1366, height: 768, labelHidden: false },
  ] as const) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await page.getByTestId("tip-card").waitFor();
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    const label = page.locator(".v4-tip-label");
    if (vp.labelHidden) await expect(label).toBeHidden();
    else await expect(label).toBeVisible();
    await expect(page.locator(".v4-tip-rule")).toBeVisible();
    await expect(page.locator(".v4-tip-rule")).toContainText("Hang up if they ask for a code");
    if (vp.labelHidden) {
      const m = await page.evaluate(() => {
        const note = document.querySelector<HTMLElement>('[data-testid="note"]')!;
        const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]')!;
        return { noteTop: note.getBoundingClientRect().top, barTop: bar.getBoundingClientRect().top };
      });
      expect(m.noteTop, "the first note starts above the bottom bar").toBeLessThan(m.barTop);
    }
  }
});
