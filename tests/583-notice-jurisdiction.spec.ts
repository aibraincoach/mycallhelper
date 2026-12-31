import { expect, test } from "@playwright/test";
import { privacyNoticePolicy } from "../lib/privacy/jurisdiction";

const eea = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO AX GF GP MF MQ RE SJ YT".split(" ");

for (const country of eea) {
  test(`583 ${country} gets the EEA notice regardless of subdivision`, () => {
    expect(privacyNoticePolicy(country, null)).toEqual({ kind: "notice", group: "eea" });
    expect(privacyNoticePolicy(country.toLowerCase(), "01")).toEqual({ kind: "notice", group: "eea" });
  });
}

test("583 BC and Québec get their distinct notices; other Canadian subdivisions do not", () => {
  expect(privacyNoticePolicy(" ca ", " bc ")).toEqual({ kind: "notice", group: "bc" });
  expect(privacyNoticePolicy("CA", "QC")).toEqual({ kind: "notice", group: "qc" });
  for (const region of "AB MB NB NL NS NT NU ON PE SK YT".split(" ")) {
    expect(privacyNoticePolicy("CA", region)).toEqual({ kind: "none" });
  }
});

test("583 US including California, UK, Switzerland, Thailand, Cambodia and other countries get no notice", () => {
  for (const region of ["CA", "WA", "CO", "DE", "NY", "MD", null]) {
    expect(privacyNoticePolicy("US", region)).toEqual({ kind: "none" });
  }
  for (const country of ["GB", "CH", "TH", "KH", "AU", "NZ", "JP", "ZA", "BR", "MX"]) {
    expect(privacyNoticePolicy(country, "BC")).toEqual({ kind: "none" });
  }
});

test("583 missing, malformed, or unknown country or required subdivision never gets a notice", () => {
  for (const country of [undefined, null, "", " ", "CA-BC", "Canada", "CA,FR", "ZZ", "XX", "EU", "UK", "0X", "ıE", "ß"]) {
    expect(privacyNoticePolicy(country, "BC")).toEqual({ kind: "unknown" });
  }
  for (const region of [undefined, null, "", "CA", "CA-BC", "BC,QC", "ZZ", "Ontario"]) {
    expect(privacyNoticePolicy("CA", region)).toEqual({ kind: "unknown" });
  }
});

test("583 the approved table is the entire notice allowlist", () => {
  for (const first of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    for (const second of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
      const country = first + second;
      expect(privacyNoticePolicy(country, "BC").kind === "notice", country)
        .toBe(eea.includes(country) || country === "CA");
    }
  }
});


test("583 Mayotte's YT country gets the notice; Canada's Yukon region YT does not", () => {
  expect(privacyNoticePolicy("YT", null)).toEqual({ kind: "notice", group: "eea" });
  expect(privacyNoticePolicy("CA", "YT")).toEqual({ kind: "none" });
});

test("583 production release is blocked while the publication date is empty", async () => {
  const { assertProductionPrivacyReady } = await import("../lib/privacy/legal-basis");
  expect(() => assertProductionPrivacyReady("production", null)).toThrow(/publication date/);
  expect(() => assertProductionPrivacyReady("production")).not.toThrow();
  expect(() => assertProductionPrivacyReady("preview", null)).not.toThrow();
  expect(() => assertProductionPrivacyReady(undefined)).not.toThrow();
});
