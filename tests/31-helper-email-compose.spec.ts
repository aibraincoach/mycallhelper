import { expect, test } from "@playwright/test";
import { composeHelperEmail, formatCallTime } from "../lib/server/helper-email/compose";

// Slice 18 (#73, #74): exact wording, the person's own time and zone, no helper name in the subject.
const START = "2026-12-16T16:30:00.000Z"; // 12:30 AM on Dec 17 in Kuala Lumpur
const REASON = { quote: "read me the code", why: "Codes are often scams." };

test.describe("helper email compose", () => {
  test("stop: exact subject and body, in the person's zone", () => {
    const { subject, text } = composeHelperEmail({ startTime: START, verdict: "stop", reasons: [REASON], timeZone: "Asia/Kuala_Lumpur" });
    expect(subject).toBe("A possible scam call. Please check in.");
    expect(text).toBe(
      [
        "The person who added you as their helper on My Call Helper had a phone call that sounded like a scam.",
        "",
        "Call time: Dec 17, 2026, 12:30 AM GMT+8",
        "",
        "Scam warning. This call sounded like a scam.",
        "",
        '"read me the code"',
        "Codes are often scams.",
        "",
        "You may want to call them.",
      ].join("\n"),
    );
  });

  test("stop with no reasons yet still says scam warning", () => {
    const { subject, text } = composeHelperEmail({ startTime: START, verdict: "stop", reasons: [], timeZone: "America/Toronto" });
    expect(subject).toBe("A possible scam call. Please check in.");
    expect(text).toContain("Call time: Dec 16, 2026, 11:30 AM EST");
    expect(text).toContain("Scam warning. This call sounded like a scam.");
    expect(text).toContain("You may want to call them.");
  });

  test("careful: exact subject and opening", () => {
    const { subject, text } = composeHelperEmail({ startTime: START, verdict: "careful", reasons: [REASON], timeZone: "Asia/Kuala_Lumpur" });
    expect(subject).toBe("A possible scam call. Please check in.");
    expect(text.split("\n")[0]).toBe(
      "The person who added you as their helper on My Call Helper had a phone call with some warning signs.",
    );
    expect(text).toContain("Be careful. Some things in this call were warning signs. See below.");
    expect(text).toContain('"read me the code"');
  });

  test("ok: a call summary, never the scam wording", () => {
    const { subject, text } = composeHelperEmail({ startTime: START, verdict: "ok", reasons: [], timeZone: "Asia/Kuala_Lumpur" });
    expect(subject).toBe("A call summary from My Call Helper");
    expect(text).toBe(
      [
        "The person who added you as their helper on My Call Helper shared a call summary.",
        "",
        "Call time: Dec 17, 2026, 12:30 AM GMT+8",
        "",
        "No warning signs. Nothing in this call looked like a scam.",
      ].join("\n"),
    );
    expect(`${subject}\n${text}`).not.toMatch(/scam call|sounded like a scam|Please check in|Scam warning/);
  });

  test("an invalid or missing zone falls back to UTC, labelled UTC", () => {
    expect(formatCallTime(START, "Mars/Olympus")).toBe("Dec 16, 2026, 4:30 PM UTC");
    expect(formatCallTime(START, undefined)).toBe("Dec 16, 2026, 4:30 PM UTC");
    expect(formatCallTime(START, "UTC")).toBe("Dec 16, 2026, 4:30 PM UTC");
  });

  test("never the full text or notes, and no helper name anywhere it could go", () => {
    const { subject, text } = composeHelperEmail({ startTime: START, verdict: "stop", reasons: [REASON], timeZone: "UTC" });
    expect(text).not.toMatch(/fullText|transcript|undefined/i);
    expect(subject).not.toMatch(/Sarah|Sam/);
  });
});
