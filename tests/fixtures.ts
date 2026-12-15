import { test as base, expect } from "@playwright/test";

/**
 * `returningVisitor` (default true) marks the first visit as done before any
 * page script runs, so My calls opens directly — the foundation suite tests My
 * calls, not the first-visit gate. Welcome tests set it to false.
 *
 * It is set on the context, so pages opened later in the same context (the
 * storage test's reopened page) get it too.
 */
export const test = base.extend<{ returningVisitor: boolean }>({
  returningVisitor: [true, { option: true }],
  context: async ({ context, returningVisitor }, use) => {
    if (returningVisitor) {
      await context.addInitScript(() => {
        window.localStorage.setItem("mch.firstVisitDone", "1");
      });
    }
    await use(context);
  },
});

export { expect };
