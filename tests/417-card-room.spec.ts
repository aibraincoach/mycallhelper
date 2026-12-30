import { waitForWarningScrollHold } from "./helpers";
import { expect, test } from "./fixtures";
import { FACTS } from "../lib/facts/facts";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, SARAH, say } from "./listening-script";

// Issue 417 (designer, Dec 26): on a large screen the calm and Be careful cards keep the room our company
// facts need, not a fixed height that leaves them half empty; the notes stay still when a fact comes.
const LINES = ["Hello, how are you today?", "Hi, this is Kevin from billing. It will be cut off today if you hang up."];
const NOTES = ["Asks how you are.", "Says it will be cut off today."];
/** The fact in the middle of the list by length, as a usual one. */
const USUAL = [...FACTS].sort((a, b) => a.says.length - b.says.length)[Math.floor(FACTS.length / 2)];

for (const [width, height, step] of [[768, 1024, 0], [820, 1180, 0], [1366, 768, 0], [1440, 900, 0], [768, 1024, 2], [768, 1024, 3], [768, 1024, 4], [820, 1180, 2], [820, 1180, 3], [820, 1180, 4], [1366, 768, 2], [1366, 768, 3], [1366, 768, 4], [1920, 1080, 2], [1920, 1080, 3], [1920, 1080, 4], [600, 960, 2], [600, 960, 3], [600, 960, 4], [390, 844, 0], [430, 932, 0]] as const)
  test(`the cards keep room for our facts and no more, ${width}x${height}, ${100 + step * 25}%`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await routeChecks(page, (text) =>
      text.includes(LINES[1])
        ? { level: "careful", notes: NOTES, reasons: [{ quote: "It will be cut off today if you hang up", why: USUAL.says, fact: { id: USUAL.id, sourceName: USUAL.sourceName, sourceUrl: USUAL.sourceUrl, checkedOn: USUAL.checkedOn } }], highlight: 1 }
        : { level: "ok", notes: NOTES.slice(0, 1), reasons: [], highlight: null },
    );
    await openScripted(page, { helper: SARAH });
    await say(page, LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.waitForTimeout(700);
    const first = page.getByTestId("note").first();
    await waitForWarningScrollHold(page);
    await first.scrollIntoViewIfNeeded();
    await expect(first).toBeInViewport();
    await say(page, LINES[1]);
    const card=page.getByTestId("status-careful");
    await expect(card).toBeVisible();
    await expect(page.getByTestId("note")).toHaveCount(2);
    await expect(card).toContainText(USUAL.says);
    await expect(card).toContainText("It will be cut off today if you hang up");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
    const fact=card.locator(".reason-why");
    await waitForWarningScrollHold(page);
    await fact.scrollIntoViewIfNeeded();
    await expect(fact).toBeInViewport();
    const newest=page.getByTestId("note").last();
    await waitForWarningScrollHold(page);
    await newest.scrollIntoViewIfNeeded();
    await expect(newest).toBeInViewport();
    await expect(page.getByTestId("stop-listening")).toBeInViewport();
  });
