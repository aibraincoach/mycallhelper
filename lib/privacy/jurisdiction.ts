/**
 * Request-local notice policy, approved by the PM on 2026-12-29 (#583).
 * Inputs are the Vercel country and country-region headers. The return value
 * contains only the notice decision, never the location or the IP address.
 */
export type PrivacyNoticePolicy =
  | { kind: "notice"; group: "eea" | "bc" | "qc" }
  | { kind: "none" }
  | { kind: "unknown" };

type NoticeGroup = Extract<PrivacyNoticePolicy, { kind: "notice" }>["group"];

// The complete set of places approved for the notice. Edit this table to change policy.
const NOTICE_PLACES: Record<NoticeGroup, readonly string[]> = {
  eea: "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO AX GF GP MF MQ RE SJ YT".split(" "),
  bc: ["CA-BC"],
  qc: ["CA-QC"],
};

// ISO 3166-1 alpha-2 codes (ISO Codes data, installed 2026-12-29).
// Validation only: this list does not grant a notice in any country.
const COUNTRIES = new Set((
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ " +
  "BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR " +
  "CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU " +
  "ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ " +
  "LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ " +
  "MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF " +
  "PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI " +
  "SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR " +
  "TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" "));
const CANADIAN_REGIONS = new Set("AB BC MB NB NL NS NT NU ON PE QC SK YT".split(" "));

function normaliseCode(header: string | null | undefined): string | undefined {
  const code = header?.trim();
  return code && /^[A-Za-z]{2}$/.test(code) ? code.toUpperCase() : undefined;
}

export function privacyNoticePolicy(
  countryHeader: string | null | undefined,
  regionHeader: string | null | undefined,
): PrivacyNoticePolicy {
  const country = normaliseCode(countryHeader);
  if (!country || !COUNTRIES.has(country)) return { kind: "unknown" };

  let place = country;
  if (country === "CA") {
    const region = normaliseCode(regionHeader);
    if (!region || !CANADIAN_REGIONS.has(region)) return { kind: "unknown" };
    place = `${country}-${region}`;
  }

  for (const [group, places] of Object.entries(NOTICE_PLACES) as [NoticeGroup, readonly string[]][]) {
    if (places.includes(place)) return { kind: "notice", group };
  }
  return { kind: "none" };
}
