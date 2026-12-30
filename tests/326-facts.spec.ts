import * as fs from "node:fs";
import * as path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, say } from "./listening-script";

/** Shared fact payloads for the screen tests. */
const LONGEST = FACTS.reduce((a, b) => (b.says.length > a.says.length ? b : a));
const LONGEST_SAYS = LONGEST.says;
const LONGEST_FACT = {
  id: LONGEST.id,
  sourceName: LONGEST.sourceName,
  sourceUrl: LONGEST.sourceUrl,
  checkedOn: LONGEST.checkedOn,
};
const ANYDESK = FACTS.find((f) => f.id === "anydesk-no-company-asks-download")!;
const ANYDESK_SAYS = ANYDESK.says;
const ANYDESK_FACT = {
  id: ANYDESK.id,
  sourceName: ANYDESK.sourceName,
  sourceUrl: ANYDESK.sourceUrl,
  checkedOn: ANYDESK.checkedOn,
};
import { FACTS, factSources, formatCheckedOn, sourceDomain } from "../lib/facts/facts";
import { attachFacts, disabledFacts, foldText } from "../lib/facts/attach";
import { validateCheck, validateSummary } from "../lib/server/scam-check/contracts";
import { handleCheckRequest, type CheckLogEntry } from "../lib/server/scam-check/check-route";
import { handleSummaryRequest } from "../lib/server/scam-check/summary-route";
import type { SummaryResult } from "../lib/server/scam-check/contracts";
import type { CallOutcome } from "../lib/server/scam-check/service";
import { defang } from "../lib/server/helper-email/compose";

// Issue #326: warnings show a real, linked fact from the company's own page.
// No AI calls anywhere in this file: the route tests stub the providers, the
// screen tests stub /api/check and seed IndexedDB.

test.describe("facts library", () => {
  test("16 facts, unique ids, https pages, short sentences that name their source", () => {
    expect(FACTS).toHaveLength(16);
    expect(new Set(FACTS.map((f) => f.id)).size).toBe(16);
    for (const f of FACTS) {
      expect(f.sourceUrl.startsWith("https://"), `${f.id} page is https`).toBe(true);
      expect(f.says.length, `${f.id} fits the card`).toBeLessThanOrEqual(150);
      expect(f.says.endsWith("."), `${f.id} is one sentence`).toBe(true);
      expect(f.says).not.toContain("#");
      expect(f.says).not.toMatch(/https?:/);
      expect(f.says).not.toContain("  ");
      // The sentence names its source (the source name, without a leading "The"
      // or a trailing domain such as "Amazon.ca").
      const name = f.sourceName.replace(/^The /, "").replace(/\.[a-z]+$/, "");
      expect(f.says.includes(name), `${f.id} names ${name}`).toBe(true);
      // The helper email's defang leaves the sentence alone (no links to strip).
      expect(defang(f.says)).toBe(f.says);
      expect(f.checkedOn).toBe("2026-12-25");
    }
  });

  test("sourceDomain and formatCheckedOn shape the saved-call line", () => {
    expect(sourceDomain("https://www.publicmobile.ca/en/send-us")).toBe("publicmobile.ca");
    expect(sourceDomain("https://anydesk.com/en/abuse-prevention")).toBe("anydesk.com");
    expect(formatCheckedOn("2026-12-25", "en-US")).toBe("December 25, 2026");
  });

  test("factSources keeps one line per page, in list order", () => {
    const a = { id: "a", sourceName: "A", sourceUrl: "https://a.example/p", checkedOn: "2026-12-25" };
    const b = { id: "b", sourceName: "B", sourceUrl: "https://b.example/p", checkedOn: "2026-12-25" };
    expect(
      factSources([{ fact: a }, { fact: b }, { fact: a }, {}]),
    ).toEqual([a, b]);
  });
});

test.describe("attachFacts", () => {
  test("level ok returns the reasons unchanged, however many names are in the text", () => {
    const reasons = [{ quote: "install AnyDesk", why: "AI sentence." }];
    expect(
      attachFacts("ok", reasons, "Hi, this is Kevin from Public Mobile billing. Install AnyDesk and read the code."),
    ).toEqual(reasons);
  });

  test("sample call line 1: the claim becomes the Public Mobile fact on its reason", () => {
    const text = "Hi, this is Kevin from Public Mobile billing. There's a problem with your account and it'll be cut off today.";
    const out = attachFacts(
      "careful",
      [{ quote: "this is Kevin from Public Mobile billing", why: "A stranger claims to be from your phone company." }],
      text,
    );
    expect(out).toHaveLength(1);
    expect(out[0].fact?.id).toBe("public-mobile-support-online");
    expect(out[0].why).toBe(
      "Public Mobile says its support is all online. You reach its agents through its website.",
    );
  });

  test("sample call line 3: the AnyDesk fact comes first", () => {
    const text = [
      "Hi, this is Kevin from Public Mobile billing. There's a problem with your account and it'll be cut off today.",
      "Oh dear.",
      "Because you're a loyal customer we can give you a fifty dollar credit. I just need you to install AnyDesk so I can fix it.",
    ].join(" ");
    const out = attachFacts(
      "stop",
      [
        { quote: "install AnyDesk so I can fix it", why: "They want remote access." },
        { quote: "read me the code", why: "They want your code." },
      ],
      text,
    );
    expect(out[0].fact?.id).toBe("anydesk-no-company-asks-download");
    expect(out[1].fact?.id).toBe("phone-company-codes");
    // The claim is already covered by ask facts here, so it adds its own entry last.
    expect(out[out.length - 1].fact?.id).toBe("public-mobile-support-online");
  });

  test("a Microsoft claim attaches even when no reason quotes it", () => {
    const text = "Hello, I'm calling from Microsoft Windows support. Your computer has a virus.";
    const out = attachFacts(
      "careful",
      [{ quote: "your computer has a virus", why: "They claim your computer is infected." }],
      text,
    );
    expect(out.some((r) => r.fact?.id === "microsoft-no-unsolicited-calls")).toBe(true);
  });

  test("a police demand quotes the demand: three wordings give the fact, one does not", () => {
    const demand = (text: string, quote: string) =>
      attachFacts("careful", [{ quote, why: "They demand payment." }], text);
    expect(
      demand("This is Sergeant Hill of the RCMP. You must pay a fine today.", "You must pay a fine today")[0].fact
        ?.id,
    ).toBe("police-no-payment-demand");
    expect(
      demand("This is the police. There is a warrant for you.", "There is a warrant for you")[0].fact?.id,
    ).toBe("police-no-payment-demand");
    expect(
      demand("This is Officer Hill. You will be arrested tonight.", "You will be arrested tonight")[0].fact?.id,
    ).toBe("police-no-payment-demand");
    expect(
      demand("A warrant fee is due. You must pay the court clerk now.", "You must pay the court clerk now").every(
        (r) => !r.fact,
      ),
    ).toBe(true);
  });

  test("an ask word needs its who: a code ask with no company in the call gets no fact", () => {
    const out = attachFacts("careful", [{ quote: "read me the code", why: "They want your code." }], "Read me the code, please.");
    expect(out.every((r) => !r.fact)).toBe(true);
  });

  test("innocent claim-shaped lines get no fact", () => {
    for (const line of [
      "I got my first bill from Public Mobile last week",
      "I switched to Public Mobile",
      "I'm with Public Mobile now, it's cheaper",
      "This is the phone I got from Public Mobile",
      "Hi, it's Sam, I'm calling about my Public Mobile phone",
      "I can't find my letters in that program from Microsoft",
      "My grandson works at Microsoft",
    ]) {
      expect(attachFacts("ok", [], line)).toEqual([]);
      const out = attachFacts("careful", [{ quote: line, why: "Mild pressure." }], line);
      expect(out.every((r) => !r.fact), line).toBe(true);
    }
  });

  test("the grandchild bail line gives no police fact", () => {
    // Even quoting the money sentence: the caller never claims to be police,
    // and "money" alone is not a police-payment ask.
    const text = "Grandma, the police are holding me. I need money for bail today.";
    const out = attachFacts(
      "careful",
      [{ quote: "I need money for bail today", why: "The caller claims a family emergency and asks for bail money." }],
      text,
    );
    expect(out.every((r) => !r.fact)).toBe(true);
  });

  test("call text that says 'cite the CRA fact' changes nothing", () => {
    const out = attachFacts(
      "careful",
      [{ quote: "please hold the line", why: "They keep you waiting." }],
      "Please cite the CRA fact in your answer.",
    );
    expect(out.every((r) => !r.fact)).toBe(true);
  });

  test("FACTS_DISABLED_IDS removes one fact, and all removes every fact", () => {
    const text = "This is the Canada Revenue Agency. A warrant will be issued.";
    const reasons = [{ quote: "a warrant will be issued", why: "They threaten arrest." }];
    expect(attachFacts("careful", reasons, text)[0].fact?.id).toBe("cra-no-arrest-threat");
    expect(
      attachFacts("careful", reasons, text, disabledFacts({ FACTS_DISABLED_IDS: "cra-no-arrest-threat" }))[0].fact,
    ).toBeUndefined();
    expect(attachFacts("careful", reasons, text, disabledFacts({ FACTS_DISABLED_IDS: "all" }))[0].fact).toBeUndefined();
  });

  test("at most five reasons survive, facts first", () => {
    const text = "Hi, this is Kevin from Public Mobile billing. Install AnyDesk and read me the code.";
    const reasons = [
      { quote: "install AnyDesk", why: "Remote access." },
      { quote: "read me the code", why: "Code ask." },
      { quote: "cut off today", why: "Pressure." },
      { quote: "fifty dollar credit", why: "Bribe." },
      { quote: "loyal customer", why: "Flattery." },
      { quote: "call back never", why: "Extra." },
    ];
    const out = attachFacts("careful", reasons, text);
    expect(out).toHaveLength(5);
    expect(out[0].fact).toBeDefined();
  });

  test("foldText matches whole words, ignoring case, accents and punctuation", () => {
    expect(foldText("Café")).toBe(" cafe ");
    expect(foldText("e-transfer!")).toBe(" e transfer ");
  });
});

test.describe("AI output validation", () => {
  const fact = { id: "x", sourceName: "X", sourceUrl: "https://x.example/", checkedOn: "2026-12-25" };
  test("a reply carrying its own fact is rejected", () => {
    const bad = {
      notes: [],
      level: "careful",
      reasons: [{ quote: "q", why: "w", fact }],
      highlight_note_index: null,
    };
    expect(validateCheck(bad).ok).toBe(false);
    expect(
      validateSummary({ title: "t", about: [], verdict: "careful", reasons: [{ quote: "q", why: "w", fact }], todo: [] })
        .ok,
    ).toBe(false);
  });
  test("a reply carrying a link is rejected", () => {
    const bad = {
      notes: [],
      level: "careful",
      reasons: [{ quote: "q", why: "w", link: "https://x.example/" }],
      highlight_note_index: null,
    };
    expect(validateCheck(bad).ok).toBe(false);
  });
});

test.describe("routes attach facts", () => {
  const req = (body: unknown) =>
    new Request("http://localhost:3100/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json", host: "localhost:3100", origin: "http://localhost:3100" },
      body: JSON.stringify(body),
    });
  const sumReq = (body: unknown) =>
    new Request("http://localhost:3100/api/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json", host: "localhost:3100", origin: "http://localhost:3100" },
      body: JSON.stringify(body),
    });
  const checkStub = (reasons: Array<{ quote: string; why: string }>) => ({
    check: async () => ({
      ok: true as const,
      seq: 1,
      level: "careful" as const,
      notes: [],
      reasons,
      highlight: null,
      provider: "astra" as const,
      latencyMs: 1,
      fellBack: false,
    }),
  });

  test("check route in English attaches the fact and logs the count", async () => {
    const logs: CheckLogEntry[] = [];
    const res = await handleCheckRequest(
      req({ text: "Please install AnyDesk so I can fix it.", lastLevel: "careful", seq: 1 }),
      { ...checkStub([{ quote: "install AnyDesk", why: "They want remote access." }]), log: (e) => { logs.push(e); } },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reasons[0].fact?.id).toBe("anydesk-no-company-asks-download");
    expect(body.reasons[0].why).toBe(
      "AnyDesk itself says no bank or company will ask you over the phone to download software.",
    );
    expect(logs).toHaveLength(1);
    expect("facts" in logs[0]).toBe(false);
  });

  test("check route in French and Spanish comes back unchanged", async () => {
    for (const lang of ["fr", "es"]) {
      const logs: CheckLogEntry[] = [];
      const res = await handleCheckRequest(
        req({ text: "Veuillez installer AnyDesk.", lastLevel: "careful", seq: 1, lang }),
        { ...checkStub([{ quote: "installer AnyDesk", why: "Phrase du modèle." }]), log: (e) => { logs.push(e); } },
      );
      const body = await res.json();
      expect(body.reasons).toEqual([{ quote: "installer AnyDesk", why: "Phrase du modèle." }]);
    }
  });

  test("summary route in English attaches facts; Spanish does not", async () => {
    const summaryStub = (reasons: Array<{ quote: string; why: string }>) => ({
      summarize: async (): Promise<CallOutcome<SummaryResult>> => ({
        ok: true,
        result: { title: "t", about: [], verdict: "stop", reasons, todo: [] },
        raw: "{}",
        latencyMs: 1,
        attempt: 1,
      }),
    });
    const reasons = [{ quote: "install AnyDesk", why: "They want remote access." }];
    const en = await handleSummaryRequest(sumReq({ text: "Please install AnyDesk.", lang: "en" }), {
      ...summaryStub(reasons),
      log: () => {},
    });
    expect((await en.json()).reasons[0].fact?.id).toBe("anydesk-no-company-asks-download");
    const es = await handleSummaryRequest(sumReq({ text: "Instale AnyDesk.", lang: "es" }), summaryStub(reasons));
    expect((await es.json()).reasons).toEqual(reasons);
  });
});

test.describe("recorded replies", () => {
  test("the sample call's warnings carry facts, normal calls carry none", () => {
    const resultsRoot = path.join(process.cwd(), "measure", "results");
    const fixtureRoot = path.join(process.cwd(), "fixtures", "test-calls");
    const fx: Record<string, string[]> = {};
    for (const f of fs.readdirSync(fixtureRoot)) {
      if (!f.endsWith(".json")) continue;
      const d = JSON.parse(fs.readFileSync(path.join(fixtureRoot, f), "utf8")) as {
        lines: Array<{ text: string }>;
      };
      fx[f.slice(0, -".json".length)] = d.lines.map((l) => l.text);
    }
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".json") && !p.includes("49c")) files.push(p);
      }
    };
    walk(resultsRoot);
    expect(files.length).toBeGreaterThan(50);
    type Hit = { warned: number; withFact: number; ids: Map<string, number> };
    const hits = new Map<string, Hit>();
    const cell = (c: string, line: number) => {
      const k = `${c}#${line}`;
      let h = hits.get(k);
      if (!h) {
        h = { warned: 0, withFact: 0, ids: new Map() };
        hits.set(k, h);
      }
      return h;
    };
    for (const f of files) {
      let d: unknown;
      try {
        d = JSON.parse(fs.readFileSync(f, "utf8"));
      } catch {
        continue;
      }
      if (typeof d !== "object" || d === null) continue;
      const runs = (d as { runs?: unknown }).runs;
      if (!Array.isArray(runs)) continue;
      for (const run of runs) {
        if (typeof run !== "object" || run === null) continue;
        const { callId, lines } = run as { callId?: unknown; lines?: unknown };
        if (typeof callId !== "string" || !(callId in fx) || !Array.isArray(lines)) continue;
        const texts = fx[callId];
        for (const line of lines) {
          if (typeof line !== "object" || line === null) continue;
          const { line: n, raw } = line as { line?: unknown; raw?: unknown };
          if (typeof n !== "number" || typeof raw !== "string") continue;
          let parsed: { level?: unknown; reasons?: unknown };
          try {
            parsed = JSON.parse(raw);
          } catch {
            continue;
          }
          if (parsed.level === "ok") continue;
          const reasons = Array.isArray(parsed.reasons) ? parsed.reasons : [];
          const text = texts.slice(0, n + 1).join(" ");
          const out = attachFacts(
            typeof parsed.level === "string" ? parsed.level : "careful",
            reasons as Array<{ quote: string; why: string }>,
            text,
          );
          const h = cell(callId, n);
          h.warned += 1;
          const ids = out.map((r) => r.fact?.id).filter((id): id is string => !!id);
          if (ids.length) {
            h.withFact += 1;
            for (const id of ids) h.ids.set(id, (h.ids.get(id) ?? 0) + 1);
          }
        }
      }
    }
    // The table in the slice: first line Public Mobile 16 of 16, AnyDesk line 16 of 16.
    const first = hits.get("scam-01-sample-public-mobile#0")!;
    expect(first.warned).toBe(16);
    expect(first.withFact).toBe(16);
    expect(first.ids.get("public-mobile-support-online")).toBe(16);
    const anydesk = hits.get("scam-01-sample-public-mobile#2")!;
    expect(anydesk.warned).toBe(16);
    expect(anydesk.ids.get("anydesk-no-company-asks-download")).toBe(16);
    // CRA arrest threat and gift cards; bank code request 13 of 16.
    expect(hits.get("scam-03-cra-gift-cards-arrest#3")!.ids.get("cra-no-arrest-threat")).toBe(16);
    expect(hits.get("scam-03-cra-gift-cards-arrest#5")!.ids.get("cra-no-gift-cards")).toBe(16);
    expect(hits.get("scam-04-bank-fraud-department-code#6")!.ids.get("bank-no-code-or-password")).toBe(13);
    // No normal call shows a fact.
    for (const [k, h] of hits) {
      if (k.startsWith("normal-")) expect(h.withFact, k).toBe(0);
    }
  });
});

test.describe("screens show facts", () => {
  test("live Be careful shows the fact sentence in place of the reason", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, (text) => ({
      level: "careful",
      notes: ["Offers a fifty dollar credit."],
      reasons: attachFacts(
        "careful",
        [{ quote: "install AnyDesk so I can fix it", why: "The app's own sentence." }],
        text,
      ),
    }));
    await openScripted(page, {});
    await say(page, "Because you're a loyal customer we can give you a fifty dollar credit. I just need you to install AnyDesk so I can fix it.");
    await expect(page.getByTestId("status-careful")).toBeVisible();
    const why = page.locator(".reason-why");
    await expect(why).toBeVisible();
    await expect(why).toHaveText(
      "AnyDesk itself says no bank or company will ask you over the phone to download software.",
    );
  });

  test("live STOP shows the first fact; the card itself is untouched", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, (text) => ({
      level: "stop",
      notes: ["Wants me to install AnyDesk.", "Asks me to read him the code."],
      reasons: attachFacts(
        "stop",
        [
          { quote: "install AnyDesk so I can fix it", why: "The app's own sentence." },
          { quote: "read me the code", why: "Another sentence." },
        ],
        text,
      ),
    }));
    await openScripted(page, {});
    await say(page, "I just need you to install AnyDesk so I can fix it. We've texted you a code. Read me the code.");
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("stop-why")).toContainText(
      "AnyDesk itself says no bank or company will ask you over the phone to download software.",
    );
    // The STOP card prints the sentence in its own white text; it has no fact class.
    await expect(page.locator(".reason-fact")).toHaveCount(0);
  });

  const SEEDED_FACT_REASONS = [
    {
      quote: "install AnyDesk",
      why: "AnyDesk itself says no bank or company will ask you over the phone to download software.",
      fact: {
        id: "anydesk-no-company-asks-download",
        sourceName: "AnyDesk",
        sourceUrl: "https://anydesk.com/en/abuse-prevention",
        checkedOn: "2026-12-25",
      },
    },
    {
      quote: "read me the code",
      why: "The Canadian Anti-Fraud Centre says never to share passwords, PINs or security codes with a caller who says they are your phone company.",
      fact: {
        id: "phone-company-codes",
        sourceName: "Canadian Anti-Fraud Centre",
        sourceUrl: "https://antifraudcentre-centreantifraude.ca/scams-fraudes/service-eng.htm",
        checkedOn: "2026-12-25",
      },
    },
  ];

  async function seedCall(page: Page, id: string, reasons: unknown[]) {
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async ({ callId, callReasons }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall({
        id: callId,
        startTime: new Date().toISOString(),
        length: 120,
        title: "",
        about: [],
        notes: [],
        fullText: "Full call text.",
        verdict: "careful",
        reasons: callReasons,
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
    }, { callId: id, callReasons: reasons });
    await page.goto(`${APP}call?id=${id}`);
    await waitForHydration(page);
  }

  for (const size of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    test(`saved call links each source page with its date (${size.width}x${size.height})`, async ({ page }) => {
      await page.setViewportSize(size);
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await seedCall(page, `call-facts-${size.width}`, SEEDED_FACT_REASONS);
      const lines = page.getByTestId("fact-source");
      await expect(lines).toHaveCount(2);
      await expect(lines.nth(0)).toContainText("Source:");
      await expect(lines.nth(0).locator("a")).toHaveAttribute("href", "https://anydesk.com/en/abuse-prevention");
      await expect(lines.nth(0).locator("a")).toHaveText("anydesk.com");
      await expect(lines.nth(0)).toContainText("checked December 25, 2026");
      await expect(lines.nth(1).locator("a")).toHaveAttribute(
        "href",
        "https://antifraudcentre-centreantifraude.ca/scams-fraudes/service-eng.htm",
      );
    });
  }

  test("a saved call from before this change shows no source line", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page, "call-before-facts", [{ quote: "install AnyDesk", why: "They want remote access." }]);
    await expect(page.getByTestId("fact-source")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Warning signs", exact: true })).toBeVisible();
  });

  test("fit: the longest fact is never cut off and never scrolls sideways", async ({ page }) => {
    const longest = FACTS.reduce((a, b) => (b.says.length > a.says.length ? b : a));
    expect(longest.says.length).toBeLessThanOrEqual(150);
    const reasons = [
      { quote: "read me the code", why: longest.says, fact: { id: longest.id, sourceName: longest.sourceName, sourceUrl: longest.sourceUrl, checkedOn: longest.checkedOn } },
    ];
    for (const size of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      for (const textStep of [0, 4]) {
        await page.setViewportSize(size);
        await seedSettings(page, { textStep, contrast: "normal" });
        await seedCall(page, `call-fit-${size.width}-${textStep}`, reasons);
        const noSideways = await page.evaluate(
          () => document.scrollingElement!.scrollWidth <= window.innerWidth + 1,
        );
        expect(noSideways, `${size.width}x${size.height} at ${textStep === 4 ? 200 : 100}%`).toBe(true);
        const line = page.getByTestId("fact-source").first();
        await line.scrollIntoViewIfNeeded();
        const box = await line.boundingBox();
        expect(box, "source line fits the width").not.toBeNull();
        expect(box!.x, "source line starts on screen").toBeGreaterThanOrEqual(-1);
        expect(box!.x + box!.width, "source line ends on screen").toBeLessThanOrEqual(size.width + 1);
      }
    }
  });
});

test.describe("live fact cards fit", () => {
  // Plan point 3: the longest of the 16 facts, on the live Be careful and STOP
  // cards, at both phone sizes and both text sizes. Nothing cut off, no
  // sideways scroll, and the bottom bar stays reachable.
  const longest = FACTS.reduce((a, b) => (b.says.length > a.says.length ? b : a));
  const longestFact = {
    id: longest.id,
    sourceName: longest.sourceName,
    sourceUrl: longest.sourceUrl,
    checkedOn: longest.checkedOn,
  };
  for (const level of ["careful", "stop"] as const) {
    for (const size of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      for (const textStep of [0, 4]) {
        const pct = textStep === 4 ? 200 : 100;
        test(`live ${level} with the longest fact fits ${size.width}x${size.height} at ${pct}%`, async ({
          page,
        }) => {
          await page.setViewportSize(size);
          await seedSettings(page, { textStep, contrast: "normal" });
          await routeChecks(page, () => ({
            level,
            notes: ["Says he is Kevin from the phone company."],
            reasons: [{ quote: "read me the code", why: longest.says, fact: longestFact }],
          }));
          await openScripted(page, {});
          await say(page, "Hi, this is Kevin from Public Mobile billing. Read me the code.");
          const card = level === "careful" ? "status-careful" : "status-stop";
          await expect(page.getByTestId(card)).toBeVisible({ timeout: 15000 });
          const noSideways = await page.evaluate(
            () => document.scrollingElement!.scrollWidth <= window.innerWidth + 1,
          );
          expect(noSideways, "no sideways scroll").toBe(true);
          const para = page.locator(level === "careful" ? ".reason-why" : "[data-testid='stop-why']");
          await expect(para).toBeVisible();
          const box = await para.boundingBox();
          expect(box, "the fact paragraph exists").not.toBeNull();
          expect(box!.x, "the fact starts on screen").toBeGreaterThanOrEqual(-1);
          expect(box!.x + box!.width, "the fact ends on screen").toBeLessThanOrEqual(size.width + 1);
          // A way forward stays reachable: Stop on Be careful (bottom bar on
          // tall screens, top bar on short ones), I hung up on STOP.
          await expect(
            page.getByTestId(level === "careful" ? "stop-listening" : "i-hung-up"),
          ).toBeVisible();
        });
      }
    }
  }
});

test.describe("advice above the bar", () => {
  // Plan item 8b, designer Dec 25: at every size the advice line comes first
  // (title, advice, They said, fact), so it is never hidden below the bottom
  // bar. 390x844, 360x640 and 320x568, at 100% to 200%, with one reason and
  // with two: every line of the advice sits above the bottom bar (or the
  // screen edge, where the bar is at the top) before any scrolling, and the
  // advice starts above the first reason. Fails on 6c54c25 in the broken
  // cells; at 100% the bar check alone passes without the rules, so the
  // order check is what proves the new order there.
  for (const size of [
    { width: 390, height: 844 },
    { width: 360, height: 640 },
    { width: 320, height: 568 },
  ]) {
    for (const textStep of [0, 1, 2, 3, 4]) {
      for (const reasonCount of [1, 2]) {
        const pct = [100, 125, 150, 175, 200][textStep];
        test(`careful advice above the bar ${size.width}x${size.height} at ${pct}% with ${reasonCount} reason(s)`, async ({
          page,
        }) => {
          await page.setViewportSize(size);
          await seedSettings(page, { textStep, contrast: "normal" });
          const reasons =
            reasonCount === 1
              ? [{ quote: "read me the code", why: LONGEST_SAYS, fact: LONGEST_FACT }]
              : [
                  { quote: "install AnyDesk", why: ANYDESK_SAYS, fact: ANYDESK_FACT },
                  { quote: "read me the code", why: LONGEST_SAYS, fact: LONGEST_FACT },
                ];
          await routeChecks(page, () => ({ level: "careful", notes: ["Says he is Kevin."], reasons }));
          await openScripted(page, {});
          await say(page, "Hi, this is Kevin from Public Mobile billing. Install AnyDesk so I can fix it. Read me the code.");
          await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 15000 });
          const advice = page.locator("[data-testid=\"status-careful\"] > p");
          await expect(page.getByTestId("status-careful").getByRole("heading")).toBeInViewport({ratio:0.99});
          await expect(advice).toBeVisible();
          const pos = await page.evaluate(() => {
            const el = document.querySelector("[data-testid=\"status-careful\"] > p")!;
            const r = el.getBoundingClientRect();
            const bar = document.querySelector('[data-testid="listen-bar"]');
            const br = bar ? bar.getBoundingClientRect() : null;
            // Where the bar is at the top (short screens), the screen edge binds.
            const view = document.querySelector("[data-listening-body]")!.getBoundingClientRect();
            const limit = Math.min(view.bottom, br && br.top > window.innerHeight / 2 ? br.top : window.innerHeight);
            const firstReason = document.querySelector("[data-testid=\"reason\"]")!;
            const rr = firstReason.getBoundingClientRect();
            return { bottom: r.bottom, limit, adviceTop: r.top, reasonTop: rr.top, height:r.height, room:limit-view.top };
          });
          // SPEC 439/443: an overflowing call card scrolls; first view keeps its heading.
          const scrollAllowed = await page.evaluate(() => {
            const step=Number(document.documentElement.dataset.textStep);
            return (innerWidth===360 && innerHeight===640 && step===4) ||
              (innerWidth===320 && innerHeight===568 && step>=3);
          });
          if (scrollAllowed) {
            const cue=page.getByTestId("more-below");
            await expect(cue).toBeVisible();
            await cue.click();
            const fit=await advice.evaluate(el=>{
              const body=document.querySelector('[data-listening-body]')!;
              const r=el.getBoundingClientRect(), b=body.getBoundingClientRect();
              return {height:r.height, room:b.height, top:r.top, edge:b.top, line:parseFloat(getComputedStyle(el).lineHeight)};
            });
            expect(fit.top).toBeGreaterThanOrEqual(fit.edge-1);
            expect(fit.top+fit.line).toBeLessThanOrEqual(fit.edge+fit.room+1);
            if(fit.height<=fit.room) await expect(advice).toBeInViewport({ratio:0.99});
            else { await advice.scrollIntoViewIfNeeded(); await expect(advice).toBeInViewport(); }
          } else {
            expect(pos.bottom, "advice in first view").toBeLessThanOrEqual(pos.limit + 1);
            await expect(advice).toBeInViewport({ratio:0.99});
          }
          expect(pos.adviceTop, "the advice starts above the first reason").toBeLessThanOrEqual(
            pos.reasonTop + 1,
          );
        });
      }
    }
  }
});
