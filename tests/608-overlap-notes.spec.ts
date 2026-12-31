import { expect, test } from "./fixtures";
import { hear, installFakeCall, openRealListening, routeFakeCall, waitConnected } from "./73-real-path";
import { settledCallPress } from "./listening-script";

test("608 long call retains ordered notes through reload, saving and summary", async ({ page }) => {
  test.setTimeout(90_000);
  const older = "Library opens on Saturday.";
  const overlap = "Library card expires Tuesday.";
  const newest = "Renew at the front desk.";
  const filler = " We talked about books, the weather, and the walk to the library.".repeat(205);
  const requests: string[] = [];
  const notesFor = (text: string) => {
    const facts: string[] = [];
    if (text.includes("open on Saturday")) facts.push(older);
    if (text.includes("expires Tuesday")) facts.push(overlap);
    if (text.includes("renew at the front desk")) facts.push(newest);
    return facts;
  };
  await installFakeCall(page);
  await routeFakeCall(page, text => {
    requests.push(text);
    return { level: "ok", notes: notesFor(text) };
  });
  // Summarization reads transcript text independently; the saved note list must
  // survive the summary write, with the same order and timestamps.
  let summaryRequests = 0;
  await page.route("**/api/summary", async route => {
    summaryRequests++;
    await route.fulfill({json:{ok:true,title:"Library call",about:["Renew a library card."],verdict:"ok",reasons:[],todo:[]}});
  });
  await openRealListening(page);
  const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  expect(id).toBeTruthy();
  const saved = () => page.evaluate(async id => {
    const db = (window as unknown as {__myCallHelperDb:{getAllCalls():Promise<Array<{id:string;notes:string[];noteTimes?:number[];title?:string}>>}}).__myCallHelperDb;
    return (await db.getAllCalls()).find(call => call.id === id);
  }, id);
  const screen = page.getByTestId("note");
  const assertNotes = async (expected: string[]) => {
    await expect(screen).toHaveCount(expected.length);
    for (const [index,note] of expected.entries()) await expect(screen.nth(index)).toContainText(note);
    await expect.poll(async () => (await saved())?.notes).toEqual(expected);
  };
  await hear(page, "We are open on Saturday.");
  await assertNotes([older]);
  await hear(page, filler + " Your library card expires Tuesday.");
  await assertNotes([older,overlap]);
  await hear(page, filler + " Your library card expires Tuesday.");
  await expect.poll(() => requests.some(text => text.length > 12000 && !text.includes("open on Saturday"))).toBe(true);
  await hear(page, "We are open on Saturday again, and you can renew at the front desk.");
  const expected = [older,overlap,older,newest];
  await assertNotes(expected);
  const times = (await saved())?.noteTimes;
  expect(times).toHaveLength(expected.length);
  await page.reload();
  await waitConnected(page);
  await assertNotes(expected);
  expect((await saved())?.noteTimes).toEqual(times);
  await page.getByTestId("stop-listening").click();
  await expect(page.getByTestId("after-stay")).toBeVisible({timeout: 20_000});
  await page.waitForTimeout(700);
  await settledCallPress(page.getByTestId("after-stay"));
  await settledCallPress(page.getByTestId("after-see"));
  await page.waitForURL(/\/call\?id=/);
  await expect(page.getByTestId("call-summary")).toBeVisible();
  await expect.poll(() => summaryRequests).toBeGreaterThan(0);
  await expect.poll(async () => (await saved())?.title).toBe("Library call");
  expect((await saved())?.notes).toEqual(expected);
  expect((await saved())?.noteTimes).toEqual(times);
});
