import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, writeProofText } from "./helpers";

const CALL = {
  id: "call-1",
  startTime: "2026-12-15T11:30:00.000Z",
  length: 360,
  title: "Call from the phone company",
  about: ["Billing follow-up"],
  notes: ["Says he is Kevin from the phone company."],
  fullText: "Caller: Hi, this is Kevin from the phone company.",
  verdict: "careful" as const,
  reasons: [{ quote: "Read me the code", why: "That code unlocks your account." }],
  todoStates: { "Call the bank": true },
  falseAlarm: false,
  hungUp: false,
};

const HELPER = { name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" };

test("a call and the helper round-trip, and notes survive a dropped page", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(MY_CALLS);

  // Issue 377: the person row stays hidden on empty My calls until a call or helper exists.
  await expect(page.getByTestId("helper-line")).toHaveCount(0);

  // Write through the app's own storage module.
  await page.evaluate(
    async ({ call, helper }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper(helper);
    },
    { call: CALL, helper: HELPER },
  );

  await page.reload();
  await expect(page.getByTestId("helper-line")).toContainText("Sarah");
  await expect(page.getByTestId("helper-line")).toContainText("Your person to call if a call sounds like a scam.");

  const readBack = await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    return { calls: await db.getAllCalls(), helper: await db.getHelper() };
  });

  expect(readBack.calls).toHaveLength(1);
  expect(readBack.calls[0]).toMatchObject({
    id: CALL.id,
    title: CALL.title,
    verdict: CALL.verdict,
    falseAlarm: CALL.falseAlarm,
    length: CALL.length,
    reasons: CALL.reasons,
    todoStates: CALL.todoStates,
  });
  expect(readBack.calls[0].notes).toEqual(CALL.notes);
  expect(readBack.calls[0].fullText).toBe(CALL.fullText);
  expect(readBack.helper).toEqual(HELPER);

  // Per-note durability: each note is its own committed write. Write two notes,
  // drop the page, then open a new page in the same context — the notes written
  // before the drop are still there.
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.appendNote("call-1", "First note written before the page was dropped.");
    await db.appendNote("call-1", "Second note written before the page was dropped.");
  });
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(MY_CALLS);
  await expect(reopened.getByTestId("top-bar")).toBeVisible();

  // Let the storage read settle before capturing. The helper line is the UI's
  // own evidence that the record survived; screenshotting before it resolves
  // would catch the pre-load frame and show a false "No helper set up.".
  await expect(reopened.getByTestId("helper-line")).toContainText("Sarah");

  const afterDroppedPage = await reopened.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    const call = await db.getCall("call-1");
    return call?.notes ?? [];
  });

  expect(afterDroppedPage).toContain("First note written before the page was dropped.");
  expect(afterDroppedPage).toContain("Second note written before the page was dropped.");

  writeProofText(
    "05-storage-roundtrip.json",
    JSON.stringify({ readBack, afterDroppedPage }, null, 2),
  );

  await reopened.screenshot({
    path: proofPath("05-storage-after-interrupted-save.png"),
    fullPage: true,
  });

  // The app has no call UI yet (the call list is a later slice), so the notes
  // themselves are shown by capturing the values actually read back from
  // IndexedDB, on a plain labelled page — not by inventing product UI.
  const escapeHtml = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  await reopened.setContent(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>IndexedDB read-back</title>
<style>
  body { margin: 0; padding: 24px; font: 16px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #1a1a1a; background: #ffffff; }
  h1 { font: 700 22px/1.3 system-ui, sans-serif; margin: 0 0 8px; }
  p { font: 16px/1.4 system-ui, sans-serif; margin: 0 0 16px; color: #444444; }
  pre { margin: 0; padding: 16px; border: 1px solid #c9c6be; border-radius: 8px; background: #f7f6f2; white-space: pre-wrap; }
</style></head>
<body>
<h1>IndexedDB read-back after the page was dropped</h1>
<p>Values read from the app's own storage module in a new page of the same browser context.</p>
<pre>${escapeHtml(JSON.stringify({ afterDroppedPage }, null, 2))}</pre>
</body></html>`);
  await reopened.screenshot({
    path: proofPath("05-storage-readback-after-dropped-page.png"),
    fullPage: true,
  });
});
