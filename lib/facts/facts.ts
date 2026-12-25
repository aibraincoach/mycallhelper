// #326 first version: 16 checked facts that warnings can show.
//
// Each fact's sentence (`says`), source name, page URL and quote come from
// `slices/326-facts-not-anecdotes/FACTS-SEED.md`. Every quote was found on its
// page on 2026-12-25. `checkedOn` is that date. Nothing here is written by the
// AI: the server only attaches these sentences to warnings it already raised.

export type Fact = {
  id: string;
  /** The one sentence a person reads. It claims no more than the quote. */
  says: string;
  sourceName: string;
  /** The exact page, https. */
  sourceUrl: string;
  sourceQuote: string;
  /** YYYY-MM-DD the quote was found on the page. */
  checkedOn: string;
  /** Claim-shaped pattern ("this is Kevin from Public Mobile billing"). */
  claim?: RegExp;
  /** Words that must be in the quote the AI picked. */
  ask?: string[];
  /** Words that must be anywhere in the call, when present. */
  who?: string[];
};

/** What the app stores and shows: the sentence lives in `why`; this links it. */
export type ShownFact = {
  id: string;
  sourceName: string;
  sourceUrl: string;
  checkedOn: string;
};

/** "Who the caller claims to be" (2). Never matched on a bare name. */
const DEPT =
  "(?:billing|support|technical support|tech support|security|customer (?:service|support|care)|accounts?|technical department)";
function claim(org: string): RegExp {
  return new RegExp(
    `\\b(?:(?:this is(?! (?:the|a|an|my|what|where|how)\\b)|my name is)\\b[^.?!]{0,45}?\\b(?:from|with|at)|(?:i'm|i am|we're|we are)?\\s*calling (?:you )?(?:from|on behalf of)|(?:i'm|i am) [^.?!]{0,25}?\\bfrom)\\s+(?:the\\s+)?${org}(?:\\s+${DEPT})?|\\b(?:from|with|at)\\s+(?:the\\s+)?${org}\\s+${DEPT}`,
    "i",
  );
}

const BANK = [
  "bank",
  "fraud department",
  "credit union",
  "rbc",
  "royal bank",
  "td",
  "scotiabank",
  "bmo",
  "cibc",
  "national bank",
  "desjardins",
  "tangerine",
];
const PHONE = [
  "phone company",
  "service provider",
  "public mobile",
  "telus",
  "koodo",
  "bell canada",
  "bell mobility",
  "rogers",
  "fido",
  "freedom mobile",
  "virgin plus",
  "videotron",
];
const CRA = ["cra", "revenue agency", "revenue canada"];
const CODE = ["code", "codes", "passcode", "password", "passwords", "pin"];

export const FACTS: readonly Fact[] = [
  {
    id: "public-mobile-support-online",
    says: "Public Mobile says its support is all online. You reach its agents through its website.",
    sourceName: "Public Mobile",
    sourceUrl: "https://www.publicmobile.ca/en/send-us",
    sourceQuote:
      "At Public Mobile, our support is all online. […] starting a conversation with our virtual assistant […] it can help you submit a ticket to the Customer Support Agent Team",
    checkedOn: "2026-12-25",
    claim: claim("public\\s*mobile"),
  },
  {
    id: "microsoft-no-unsolicited-calls",
    says: "Microsoft says it does not make calls you did not ask for to offer tech support.",
    sourceName: "Microsoft",
    sourceUrl:
      "https://support.microsoft.com/en-us/windows/protect-yourself-from-tech-support-scams-2ebf91bd-f94c-2a8a-e541-f5c800d18435",
    sourceQuote:
      "Microsoft does not make unsolicited calls to offer technical support or ask for personal or financial information.",
    checkedOn: "2026-12-25",
    claim: claim("(?:microsoft(?:\\s+windows)?|windows(?=\\s+(?:support|technical|tech|security)))"),
  },
  {
    id: "cra-no-gift-cards",
    says:
      "The Canada Revenue Agency says it will not demand payment right away by gift card, cryptocurrency, prepaid card or e-transfer.",
    sourceName: "Canada Revenue Agency",
    sourceUrl: "https://www.canada.ca/en/revenue-agency/corporate/scams-fraud/recognize-scam.html",
    sourceQuote:
      "The CRA will not: […] Demand or pressure immediate payment by: […] Gift cards from any type of retailer",
    checkedOn: "2026-12-25",
    ask: ["gift card", "gift cards", "bitcoin", "crypto", "cryptocurrency", "prepaid card", "e transfer", "etransfer"],
    who: CRA,
  },
  {
    id: "cra-no-arrest-threat",
    says: "The Canada Revenue Agency says it will not threaten to arrest you, deport you or put you in prison.",
    sourceName: "Canada Revenue Agency",
    sourceUrl: "https://www.canada.ca/en/revenue-agency/corporate/scams-fraud/recognize-scam.html",
    sourceQuote: "The CRA will not: […] Threaten to deport or arrest you, or put you in prison",
    checkedOn: "2026-12-25",
    ask: ["arrest", "arrested", "warrant", "jail", "prison", "deport", "deported"],
    who: CRA,
  },
  {
    id: "anydesk-no-company-asks-download",
    says: "AnyDesk itself says no bank or company will ask you over the phone to download software.",
    sourceName: "AnyDesk",
    sourceUrl: "https://anydesk.com/en/abuse-prevention",
    sourceQuote: "No bank or company will ask you over the phone to download software!",
    checkedOn: "2026-12-25",
    ask: ["anydesk", "any desk"],
  },
  {
    id: "teamviewer-unsolicited",
    says: "TeamViewer itself says not to give access to your device to anyone you do not know or trust.",
    sourceName: "TeamViewer",
    sourceUrl:
      "https://www.teamviewer.com/en-us/global/support/knowledge-base/teamviewer-remote/security/teamviewer-and-scamming/",
    sourceQuote:
      "We advise TeamViewer users to be careful with unsolicited phone calls and to not grant access to their devices (e.g., PC or mobile) to anyone they do not know or trust.",
    checkedOn: "2026-12-25",
    ask: ["teamviewer", "team viewer"],
  },
  {
    id: "bank-no-safe-account",
    says: "The Canadian Anti-Fraud Centre says banks will never ask you to move money to an outside account for security reasons.",
    sourceName: "Canadian Anti-Fraud Centre",
    sourceUrl: "https://antifraudcentre-centreantifraude.ca/scams-fraudes/b-investigator-enqueteur-eng.htm",
    sourceQuote:
      "Institutions or online merchants will never request transferring funds to an external account for security reasons",
    checkedOn: "2026-12-25",
    ask: ["safe account", "secure account", "move your money", "transfer your money", "protect your money"],
    who: BANK,
  },
  {
    id: "bank-no-card-pickup",
    says: "The Canadian Anti-Fraud Centre says banks and police will never come to your home to pick up your bank card.",
    sourceName: "Canadian Anti-Fraud Centre",
    sourceUrl: "https://antifraudcentre-centreantifraude.ca/scams-fraudes/b-investigator-enqueteur-eng.htm",
    sourceQuote:
      "Institutions or police will never request you to turn over your bank card nor attend your residence to pick up your bank card",
    checkedOn: "2026-12-25",
    ask: ["pick up your card", "courier", "come to your house", "come to your home", "hand over your card"],
    who: BANK,
  },
  {
    id: "bank-no-remote-access",
    says: "The Canadian Bankers Association says banks will never ask for remote access to your computer or phone.",
    sourceName: "Canadian Bankers Association",
    sourceUrl: "https://cba.ca/article/what-your-bank-will-never-ask",
    sourceQuote:
      "Banks will never ask for remote access to your computer or phone, or ask you to install software which could enable remote access",
    checkedOn: "2026-12-25",
    ask: ["remote access", "install", "download", "see your screen", "share your screen"],
    who: BANK,
  },
  {
    id: "bank-no-code-or-password",
    says: "The Canadian Bankers Association says your bank will never call to ask for passwords, login details or one-time codes.",
    sourceName: "Canadian Bankers Association",
    sourceUrl: "https://cba.ca/article/what-your-bank-will-never-ask",
    sourceQuote:
      "Your bank will never call, email or text to ask for sensitive information, including passwords, login details, or One-Time Passcodes.",
    checkedOn: "2026-12-25",
    ask: CODE,
    who: BANK,
  },
  {
    id: "phone-company-codes",
    says:
      "The Canadian Anti-Fraud Centre says never to share passwords, PINs or security codes with a caller who says they are your phone company.",
    sourceName: "Canadian Anti-Fraud Centre",
    sourceUrl: "https://antifraudcentre-centreantifraude.ca/scams-fraudes/service-eng.htm",
    sourceQuote: "Never share passwords, PINs, security codes or multi-factor authentication codes",
    checkedOn: "2026-12-25",
    ask: CODE,
    who: PHONE,
  },
  {
    id: "amazon-phone",
    says: "Amazon says it will never ask for your password, one-time code, gift card details or bank card details over the phone.",
    sourceName: "Amazon.ca",
    sourceUrl: "https://www.amazon.ca/gp/help/customer/display.html?nodeId=T3rnIphp327SSKYl8e",
    sourceQuote:
      "We will never ask for your password, OTP, gift card details, bank card details or any other confidential information over the phone.",
    checkedOn: "2026-12-25",
    ask: [...CODE, "gift card", "gift cards", "card number"],
    who: ["amazon"],
  },
  {
    id: "service-canada-no-personal-info",
    says: "Service Canada says it will not ask you to give personal information when it phones, texts or emails you.",
    sourceName: "Service Canada",
    sourceUrl:
      "https://www.canada.ca/en/employment-social-development/corporate/portfolio/service-canada/fraud.html",
    sourceQuote: "We will not ask you to provide personal information.",
    checkedOn: "2026-12-25",
    ask: ["social insurance", "sin", "date of birth", "personal information"],
    who: ["service canada"],
  },
  {
    id: "cbsa-no-payment",
    says: "The Canada Border Services Agency says it never phones people to ask for payment or personal information.",
    sourceName: "Canada Border Services Agency",
    sourceUrl: "https://www.canada.ca/en/border-services-agency/news/2026/02/protect-yourself-against-fraud.html",
    sourceQuote:
      "The CBSA never contacts individuals by email, web, text message or telephone to ask for payment or personal information.",
    checkedOn: "2026-12-25",
    ask: ["pay", "payment", "fee", "fine", "money", "cash", "duties", "social insurance"],
    who: ["cbsa", "border services", "customs"],
  },
  {
    id: "police-no-payment-demand",
    says: "The Canadian Anti-Fraud Centre says police will never demand payment and will not threaten arrest by phone.",
    sourceName: "Canadian Anti-Fraud Centre",
    sourceUrl: "https://antifraudcentre-centreantifraude.ca/scams-fraudes/extortion-extorsion-eng.htm",
    sourceQuote: "Law enforcement will never demand payment and will not threaten arrest by email or phone.",
    checkedOn: "2026-12-25",
    // One word off the V1 table: no "money" here. The plan's own test says
    // "Grandma, the police are holding me, I need money for bail" gives no
    // police fact, and the simulation table pins those cells at zero; with
    // "money", 40 bail-call replies gain this fact. One-word revert if wanted.
    ask: ["pay", "payment", "fine", "arrest"],
    who: ["police", "officer", "detective", "constable", "warrant"],
  },
  {
    id: "gift-cards-not-payment",
    says: "The Canadian Anti-Fraud Centre says real businesses and organizations will not demand payment with gift cards.",
    sourceName: "Canadian Anti-Fraud Centre",
    sourceUrl: "https://antifraudcentre-centreantifraude.ca/features-vedette/2021/11/holiday-fetes-eng.htm",
    sourceQuote: "Remember, legitimate businesses and organizations will not demand payment through gift cards, especially under pressure.",
    checkedOn: "2026-12-25",
    ask: ["gift card", "gift cards"],
  },
];

/** One source line per different page, in the order its fact first appears. */
export function factSources(reasons: ReadonlyArray<{ fact?: ShownFact }>): ShownFact[] {
  const seen = new Set<string>();
  const out: ShownFact[] = [];
  for (const r of reasons) {
    if (!r.fact || seen.has(r.fact.sourceUrl)) continue;
    seen.add(r.fact.sourceUrl);
    out.push(r.fact);
  }
  return out;
}

/** The link text: the page's host name, without a leading `www.`. */
export function sourceDomain(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

/** `2026-12-25` in words for the UI locale ("December 25, 2026" in English). */
export function formatCheckedOn(checkedOn: string, locale: string): string {
  return new Date(`${checkedOn}T12:00:00Z`).toLocaleDateString(locale || "en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}
