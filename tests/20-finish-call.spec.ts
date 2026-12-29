import { expect, test } from "@playwright/test";
import { createPendingWrites, finishCall } from "../lib/listening/finish-call";

test("finishCall waits for pending writes before length", async () => {
  const order: string[] = [];
  const pending = createPendingWrites();
  const slow = pending.track(
    new Promise<void>((resolve) => {
      setTimeout(() => {
        order.push("write");
        resolve();
      }, 30);
    }),
  );
  const done = finishCall({
    finish: async () => {
      order.push("finish");
    },
    pending,
    setLength: async () => {
      order.push("length");
    },
  });
  await slow;
  await done;
  expect(order).toEqual(["finish", "write", "length"]);
});
test("the pending-write tracker distinguishes missing words from other write failures", async () => {
  const pending = createPendingWrites();
  await pending.track(Promise.reject(new Error("note or metadata write")));
  expect(pending.wordsFailed).toBe(false);
  await pending.track(Promise.reject(new Error("transcript write")), undefined, "words");
  await pending.track(Promise.resolve());
  expect(pending.wordsFailed).toBe(true);
});
