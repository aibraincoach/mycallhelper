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

// Designer answer 8135621854: how far the notes may move down when a usual fact comes, measured on edef87f5.
const NOTE_MOVE: Record<string, number> = {
  "600x960:2": 34, "600x960:3": 123, "600x960:4": 163,
  "768x1024:2": 0, "768x1024:3": 49, "768x1024:4": 96,
  "820x1180:2": 0, "820x1180:3": 0, "820x1180:4": 34,
  "1366x768:2": 82, "1366x768:3": 154, "1366x768:4": 166,
  "1920x1080:2": 0, "1920x1080:3": 49, "1920x1080:4": 73,
};
const HIGHER_THAN_344 = new Set(["600x960:2", "600x960:3", "600x960:4", "768x1024:3", "768x1024:4", "820x1180:3", "820x1180:4", "1920x1080:3", "1920x1080:4"]);
// Same on main d0e21b19, note-539f: when calm the newest note is not whole, and Notes below is shown.
const SAME_ON_MAIN: Record<string, number> = { "1366x768:3": -100.40625, "1366x768:4": -160.21875, "600x960:4": -69 };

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
    /** The card on the screen, what its words need, and how many of the facts fit in the room it has. */
    const look = (facts: string[]) =>
      page.evaluate((facts) => {
        const card = [...document.querySelectorAll<HTMLElement>('[data-testid="status-careful"], [data-testid="tip-card"]')].find((el) => el.getClientRects().length)!;
        const need = (why?: string) => {
          const copy = card.cloneNode(true) as HTMLElement;
          copy.style.cssText = `position:absolute;visibility:hidden;min-height:0;height:auto;animation:none;width:${card.getBoundingClientRect().width}px`;
          copy.querySelectorAll<HTMLElement>(".reason").forEach((el) => (el.style.minHeight = ""));
          if (why) copy.querySelector(".reason-why")!.textContent = why;
          card.parentElement!.append(copy);
          const h = copy.getBoundingClientRect().height;
          copy.remove();
          return h;
        };
        const room = card.getBoundingClientRect().height;
        return { room, empty: Math.round(room - need()), fit: facts.filter((f) => need(f) <= room + 0.5).length, most: Math.max(need(), ...facts.map((f) => need(f))), notes: Math.round(document.querySelector(".v4-said-label")!.getBoundingClientRect().top) };
      }, facts);
    const calm = await look([]);
    const noteRoom = () =>
      page.evaluate(() => {
        const note = [...document.querySelectorAll('[data-testid="note"]')].pop();
        const strip = document.querySelector('[data-testid="live-strip"]');
        if (!note || !strip) return null;
        return strip.getBoundingClientRect().top - note.getBoundingClientRect().bottom;
      });
    const calmNote = await noteRoom();
    const calmPill = page.locator('[data-testid="more-below"][data-shown="true"] button');
    const calmNotesBelow = (await calmPill.count()) === 1 ? await calmPill.innerText() : "";
    const upright = width < 500;
    if (step === 0) await page.screenshot({ path: proofPath(`417-calm-${width}x${height}.png`) });
    await say(page, LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("note")).toHaveCount(2);
    await page.waitForTimeout(700);
    const careful = await look(FACTS.map((f) => f.says));
    if (step === 0) await page.screenshot({ path: proofPath(`417-careful-fact-${width}x${height}.png`) });
    console.log(`417 ${width}x${height} ${100 + step * 25}%`, JSON.stringify({ calm, careful, of: FACTS.length, calmNote }));
    // The designer kept the existing phone layout. On the tall 430px phone main
    // uses the full 344px warning room at 100%; the notes stay at the same height.
    if (upright) {
      if (width === 430) {
        expect(calm.room).toBe(344);
        expect(careful.room).toBe(calm.room);
        expect(careful.notes).toBe(calm.notes);
        expect(careful.fit).toBe(FACTS.length);
      }
      return;
    }
    // The room for the newest note comes first. Designer answer 8135621854, question-539e.
    const cell = `${width}x${height}:${step}`;
    const move = NOTE_MOVE[cell];
    if (move !== undefined && move !== 0) {
      if (HIGHER_THAN_344.has(cell)) expect(calm.room, "the calm card is higher than 344px").toBeGreaterThan(344);
      expect(careful.notes, "the notes never move up").toBeGreaterThanOrEqual(calm.notes);
      expect(careful.notes - calm.notes, "the notes move down by at most the recorded limit").toBeLessThanOrEqual(move + 1);
      const sameOnMain = SAME_ON_MAIN[cell];
      if (sameOnMain !== undefined) {
        expect(calmNotesBelow, "Notes below is shown when calm").toBe("Notes below ↓");
        expect(calmNote, "the calm note room is no worse than main").toBeGreaterThanOrEqual(sameOnMain - 1);
      } else expect(calmNote, "the newest note is whole above the live words when calm").toBeGreaterThanOrEqual(0);
      return;
    }
    // PM 01:48Z: the four move-0 cells also keep the newest note whole when calm.
    if (move === 0) expect(calmNote, "the newest note is whole above the live words when calm").toBeGreaterThanOrEqual(0);
    if (HIGHER_THAN_344.has(cell)) expect(calm.room, "the calm card is higher than 344px").toBeGreaterThan(344);
    expect(careful.room, "one height for both cards").toBe(calm.room);
    expect(careful.room, "no more room than the longest fact or the calm words need").toBeLessThanOrEqual(Math.max(careful.most, calm.most) + 2);
    // Designer answer 8134052958: 49px of empty room in the calm card at 100% is accepted.
    if (step === 0) expect(calm.empty, "little empty room in the calm card").toBeLessThanOrEqual(49);
    expect(careful.fit, "nine in ten of the facts fit, counted from the list").toBeGreaterThanOrEqual(Math.ceil(FACTS.length * 0.9));
    expect(careful.notes, "the notes keep their place when a fact comes").toBe(calm.notes);
    if (width === 820 && height === 1180 && step === 2) {
      const carefulNote = await noteRoom();
      expect(carefulNote, "the newest note is whole above the live words").toBeGreaterThanOrEqual(0);
    }
  });
