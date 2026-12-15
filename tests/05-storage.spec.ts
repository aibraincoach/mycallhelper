import { expect, test } from "@playwright/test";
import { APP, proofPath, writeProofText } from "./helpers";

const CALL = {
  id: "call-1",
  startTime: "2026-12-15T11:30:00.000Z",
  length: 360,
  title: "Call from Public Mobile support",
  notes: ["Says he is Kevin from Public Mobile billing."],
  fullText: "Caller: Hi, this is Kevin from Public Mobile billing.",
  verdict: "careful" as const,
  reasons: [{ quote: "Read me the code", why: "That code unlocks your account." }],
  todoStates: { "Call the bank": true },
  falseAlarm: false,
};

const HELPER = { name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" };

test("a call and the helper round-trip, and notes survive an interrupted save", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(APP);

  await expect(page.getByTestId("helper-line")).toHaveText("No helper set up.");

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
  await expect(page.getByTestId("helper-line")).toHaveText(
    "Your helper: Sarah (sarah@example.com)",
  );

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

  // Interrupted save: each note is its own committed write. Write two notes,
  // drop the page, then open a new page in the same context — the notes are
  // still there.
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.appendNote("call-1", "First note written before the save was interrupted.");
    await db.appendNote("call-1", "Second note written before the save was interrupted.");
  });
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(APP);
  await expect(reopened.getByTestId("top-bar")).toBeVisible();

  const afterInterruptedSave = await reopened.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    const call = await db.getCall("call-1");
    return call?.notes ?? [];
  });

  expect(afterInterruptedSave).toContain("First note written before the save was interrupted.");
  expect(afterInterruptedSave).toContain("Second note written before the save was interrupted.");

  writeProofText(
    "05-storage-roundtrip.json",
    JSON.stringify({ readBack, afterInterruptedSave }, null, 2),
  );
  await reopened.screenshot({
    path: proofPath("05-storage-after-interrupted-save.png"),
    fullPage: true,
  });
});
