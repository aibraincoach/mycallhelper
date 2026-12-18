import { expect, test } from "@playwright/test";
import { composeHelperEmail, formatEmailTime } from "../lib/server/helper-email/compose";

// Slice 18 (#73, #74), reworded by slice 53 (issue 171): the person's own time with a named
// zone, no helper name anywhere. The full wording matrix is in tests/80-helper-email-trust.
const START = "2026-12-16T16:30:00.000Z"; // 12:30 AM on Dec 17 in Kuala Lumpur
const NOW = new Date("2026-12-17T00:00:00.000Z");
const REASON = { quote: "read me the code", why: "Codes are often scams." };

test.describe("helper email compose", () => {
  test("stop: subject, the person's zone by name, the verdict line and the reason", () => {
    const { subject, text } = composeHelperEmail({ trigger: "stop", startTime: START, verdict: "stop", reasons: [REASON], timeZone: "Asia/Kuala_Lumpur", now: NOW });
    expect(subject).toBe("Someone who added you as their helper got a warning on a phone call");
    expect(text).toContain("During a phone call on Thursday, December 17 at 12:30 AM Malaysia Time, where they are, My Call Helper told them to stop and hang up.");
    expect(text).toContain("Scam warning. This call sounded like a scam.");
    expect(text).toContain('The caller said: "read me the code"\nMy Call Helper told them: "Codes are often scams."');
  });

  test("stop with no reasons yet still says scam warning", () => {
    const { text } = composeHelperEmail({ trigger: "stop", startTime: START, verdict: "stop", reasons: [], timeZone: "America/Toronto", now: NOW });
    expect(text).toContain("Wednesday, December 16 at 11:30 AM Eastern Time");
    expect(text).toContain("Scam warning. This call sounded like a scam.");
    expect(text).toContain("What you can do");
  });

  test("careful: subject and what happened", () => {
    const { subject, text } = composeHelperEmail({ trigger: "stop", startTime: START, verdict: "careful", reasons: [REASON], timeZone: "Asia/Kuala_Lumpur", now: NOW });
    expect(subject).toBe("Someone who added you as their helper had a phone call with warning signs");
    expect(text).toContain("My Call Helper told them to be careful.");
    expect(text).toContain("Be careful. Some things in this call were warning signs. See below.");
  });

  test("ok summary: never the scam wording", () => {
    const { subject, text } = composeHelperEmail({ trigger: "summary", startTime: START, verdict: "ok", reasons: [], timeZone: "Asia/Kuala_Lumpur", now: NOW });
    expect(subject).toBe("A summary of a phone call from someone who added you as their helper");
    expect(text).toContain("My Call Helper didn't find any warning signs.");
    expect(`${subject}\n${text}`).not.toMatch(/sounded like a scam|Scam warning|What you can do|stop and hang up/);
  });

  test("an invalid or missing zone falls back to UTC (world time)", () => {
    expect(formatEmailTime(START, "Mars/Olympus", NOW)).toBe("Wednesday, December 16 at 4:30 PM UTC (world time)");
    expect(formatEmailTime(START, undefined, NOW)).toBe("Wednesday, December 16 at 4:30 PM UTC (world time)");
    expect(formatEmailTime(START, "UTC", NOW)).toBe("Wednesday, December 16 at 4:30 PM UTC (world time)");
  });

  test("never the full text or notes, and no helper name anywhere it could go", () => {
    const { subject, text, html } = composeHelperEmail({ trigger: "stop", startTime: START, verdict: "stop", reasons: [REASON], timeZone: "UTC", now: NOW });
    expect(`${text}\n${html}`).not.toMatch(/fullText|transcript|undefined/i);
    expect(`${subject}\n${text}\n${html}`).not.toMatch(/Sarah|Sam\b/);
  });
});
