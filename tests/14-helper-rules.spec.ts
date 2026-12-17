import { expect, test } from "@playwright/test";
import { EMAIL_PATTERN, decideHelperSave } from "../lib/helper";

// Pure-function tests of the helper save policy (lib/helper.ts). No browser.

const VALID = { name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" };

test.describe("decideHelperSave", () => {
  // The five invalid inputs the reviewer exercised through the UI.
  // Each says which box is wrong (slice 35 review of #133): a missing name flags the name,
  // never the email.
  type Flags = { nameMissing: boolean; emailBad: boolean };
  const invalid: Array<[string, { name: string; email: string; phone: string }, Flags]> = [
    ["name only", { name: "Sarah", email: "", phone: "" }, { nameMissing: false, emailBad: true }],
    ["email only", { name: "", email: "sarah@example.com", phone: "" }, { nameMissing: true, emailBad: false }],
    ["malformed email", { name: "Sarah", email: "sarah-at-example", phone: "" }, { nameMissing: false, emailBad: true }],
    ["phone only", { name: "", email: "", phone: "416-555-0123" }, { nameMissing: true, emailBad: true }],
    ["name with a spaces-only email", { name: "Sarah", email: "   ", phone: "" }, { nameMissing: false, emailBad: true }],
  ];

  for (const [label, input, flags] of invalid) {
    test(`invalid: ${label}`, () => {
      expect(decideHelperSave(input)).toEqual({ kind: "invalid", ...flags });
    });
  }

  test("email not required (helper email off): a blank email is fine, a typed one must look right", () => {
    const off = { emailRequired: false };
    expect(decideHelperSave({ name: "Sarah", email: "", phone: "416-555-0123" }, off)).toEqual({
      kind: "save",
      helper: { name: "Sarah", email: "", phone: "416-555-0123" },
    });
    expect(decideHelperSave({ name: "", email: "", phone: "416-555-0123" }, off)).toEqual({
      kind: "invalid",
      nameMissing: true,
      emailBad: false,
    });
    expect(decideHelperSave({ name: "Sarah", email: "nope", phone: "" }, off)).toEqual({
      kind: "invalid",
      nameMissing: false,
      emailBad: true,
    });
  });

  test("valid: name and a valid email are saved, every field trimmed", () => {
    expect(
      decideHelperSave({ name: "  Sarah  ", email: " sarah@example.com ", phone: " 416-555-0123 " }),
    ).toEqual({ kind: "save", helper: VALID });
  });

  test("valid: the phone is optional", () => {
    expect(decideHelperSave({ name: "Sarah", email: "sarah@example.com", phone: "" })).toEqual({
      kind: "save",
      helper: { name: "Sarah", email: "sarah@example.com", phone: "" },
    });
  });

  test("all empty (spaces count as empty) stores nothing", () => {
    expect(decideHelperSave({ name: "", email: "", phone: "" })).toEqual({ kind: "none" });
    expect(decideHelperSave({ name: "  ", email: " ", phone: "   " })).toEqual({ kind: "none" });
  });

  test("EMAIL_PATTERN: the shape check it promises, no more", () => {
    for (const ok of ["sarah@example.com", "a.b+c@sub.example.ca"]) expect(EMAIL_PATTERN.test(ok)).toBe(true);
    for (const bad of ["sarah@example", "sarah example@x.com", "@example.com", "sarah@.com@"]) {
      expect(EMAIL_PATTERN.test(bad)).toBe(false);
    }
  });
});
