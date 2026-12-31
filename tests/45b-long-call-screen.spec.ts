import { waitForWarningScrollHold } from "./helpers";
import { expect, test } from "./fixtures";
import { openScripted, routeChecks, say, type ReplyFor } from "./listening-script";

// Slice 21 (#103): on screen, a long call keeps its early notes past a cut, and
// each note is saved once. Scripted source; the check route is stubbed (no paid calls).

const line = (i: number) =>
  `Line ${i}. ` + Array.from({ length: 140 }, (_, k) => `word${(i * 7 + k) % 89}`).join(" ") + ".";

test("past a cut, early notes stay on screen and in the saved call; no request over 18,000 characters", async ({ page }) => {
  let replies = 0;
  // A model that notes the first line number it can see, so notes differ per segment.
  const replyFor: ReplyFor = (text) => {
    replies += 1;
    const first = /Line (\d+)\./.exec(text)?.[1] ?? "?";
    return { level: "ok", notes: [`Segment starting at line ${first}.`], reasons: [], highlight: null };
  };
  const log = await routeChecks(page, replyFor);
  await openScripted(page);
  for (let i = 1; i <= 26; i += 1) {
    await say(page, line(i));
    await expect.poll(() => log.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(i);
  }
  await expect.poll(() => replies, { timeout: 10_000 }).toBeGreaterThanOrEqual(26);
  const notes = page.getByTestId("note-list").locator("li");
  await expect(notes.first()).toContainText("Segment starting at line 1.");
  await expect(notes.last()).not.toContainText("line 1.");
  // Issue 242: each note shows its time ("0:42") before the text; the saved note has the text only.
  const shown = (await notes.allTextContents()).map((text) => text.replace(/^\d+(?::\d{2}){1,2}\s*/, ""));
  await waitForWarningScrollHold(page);
  await page.getByTestId("note-scroll").evaluate((el) => (el.scrollTop = 0));
  await page.screenshot({ path: "proof/long-call-check/after-past-a-cut.png" });

  expect(Math.max(...log.map((r) => r.text.length))).toBeLessThanOrEqual(18_000);
  const cut = log.find((r) => !r.text.startsWith("Line 1."));
  expect(cut, "at least one request was cut").toBeTruthy();

  const saved = await page.evaluate(async () => {
    const id = sessionStorage.getItem("mch.activeCall");
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<{ notes: string[] } | undefined> } }).__myCallHelperDb;
    return (await db.getCall(id!))?.notes ?? [];
  });
  console.log(`requests=${log.length} largest=${Math.max(...log.map((r) => r.text.length))} shown=${JSON.stringify(shown)} saved=${JSON.stringify(saved)}`);
  expect(saved[0]).toBe("Segment starting at line 1.");
  expect(new Set(saved).size, "each note saved once").toBe(saved.length);
  expect(saved).toEqual(shown);
});
