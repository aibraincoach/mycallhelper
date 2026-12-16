import { expect, test } from "@playwright/test";
import { composeHelperEmail } from "../lib/server/helper-email/compose";

test.describe("helper email compose", () => {
  test("subject uses helper name per §6", () => {
    const { subject, text } = composeHelperEmail({
      helperName: "Sarah",
      startTime: "2026-12-16T16:30:00.000Z",
      verdict: "stop",
      reasons: [{ quote: "read me the code", why: "Codes are often scams." }],
    });
    expect(subject).toBe("Sarah may have had a scam call");
    expect(text).toContain("You may want to call them.");
    expect(text).toContain("read me the code");
    expect(text).not.toMatch(/fullText|transcript/i);
  });

  test("body omits fields that are not passed in", () => {
    const { text } = composeHelperEmail({
      helperName: "Sam",
      startTime: "2026-12-16T16:30:00.000Z",
      verdict: "ok",
      reasons: [],
    });
    expect(text).not.toContain("undefined");
    expect(text).toContain("No warning signs.");
  });
});