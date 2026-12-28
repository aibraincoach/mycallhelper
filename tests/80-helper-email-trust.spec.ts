import * as fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { composeHelperEmail, defang, formatEmailTime, HELPER_EMAIL_WORDS } from "../lib/server/helper-email/compose";
import { DEFAULT_HELPER_EMAIL_FROM } from "../lib/server/helper-email/enabled";
import { handleHelperEmailRequest, resetHelperEmailCapsForTests } from "../lib/server/helper-email/route-handler";
import { resetPaidRouteBucketsForTests } from "../lib/server/deploy-gate/paid-route-guard";
import { sanitizePersonFirstName } from "../lib/helper-email/person-name";
import type { Verdict } from "../lib/db";

// Slice 53 (issue 171): the helper email reads as real, not as a scam. Who (the person's own
// first name), who sent it (in words), when (a named zone), why (up to 2 warning signs), how
// (call them; how to know it's real; how to stop). No links, domains, @ or phone numbers in the
// body. Resend is never called: the route tests pass a fake fetch.

const WINTER = "2026-12-17T22:42:00.000Z"; // 3:42 PM in Phoenix (MST, no clock change)
const SUMMER = "2026-07-17T21:42:00.000Z"; // 2:42 PM in Phoenix; 3:42 PM in Edmonton (MDT)
const NOW = new Date("2026-12-18T01:00:00.000Z");
// Phoenix does not change clocks, so the words stay the same across time-zone tables.
const ZONE = "America/Phoenix";
const EDMONTON = "America/Edmonton";
const NAME = "Margaret";
const TITLE = 'Call from "the phone company"';
// The sample call's warning signs (tests/listening-script.ts sampleReply), plus a third.
const R_CODE = { quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." };
const R_RUSH = { quote: "it will be cut off today", why: "Real companies don't rush you like this." };
const R_EXTRA = { quote: "As a loyal customer you get a fifty dollar credit", why: "A sudden reward is a common hook." };

const URLISH = [/http/i, /www\./i, /\b[a-z0-9-]+\.(io|com|tech|net|org)\b/i, /@/, /\+?\d[\d\s().-]{5,}\d/];

function htmlText(html: string): string {
  return html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
}

test.describe("compose: words", () => {
  test("STOP, with the person's name, written out in full", () => {
    const e = composeHelperEmail({ trigger: "stop", startTime: WINTER, verdict: "stop", reasons: [R_CODE, R_RUSH, R_EXTRA], timeZone: ZONE, personFirstName: NAME, now: NOW });
    expect(e.subject).toBe("Margaret got a warning on a phone call");
    expect(e.text).toBe(
      [
        "Margaret added you as their helper in My Call Helper, a free tool from the AI Braintrust Foundation that writes notes during phone calls and warns about scams. That's why you're getting this email.",
        "",
        "What happened",
        "During a phone call on Thursday, December 17 at 3:42 PM Mountain Standard Time (Margaret's time), My Call Helper told them to stop and hang up. My Call Helper sent this email as soon as the warning appeared.",
        "",
        "Why it warned them",
        "Scam warning. This call sounded like a scam.",
        "",
        'The caller said: "Read me the code we just texted you"',
        'My Call Helper told Margaret: "That code unlocks your account. Keep it private."',
        "",
        'The caller said: "it will be cut off today"',
        'My Call Helper told Margaret: "Real companies don\'t rush you like this."',
        "",
        "What you can do",
        "Call Margaret on the number you already have for them. Ask if they're OK, and whether they paid anything or shared any codes or passwords. If they paid or shared anything, help them call their bank using the number on the back of their card. My Call Helper only writes notes and warns. It can't tell whether anything was paid or shared.",
        "",
        "How to know this email is real",
        "This email has no links and no attachments. My Call Helper never asks you for money, codes, or passwords. If an email that looks like this one asks for any of those, don't reply to it.",
        "",
        "To stop these emails, ask Margaret to remove you as their helper in My Call Helper.",
      ].join("\n"),
    );
  });

  test("STOP, with no name, written out in full", () => {
    const e = composeHelperEmail({ trigger: "stop", startTime: WINTER, verdict: "stop", reasons: [R_CODE], timeZone: ZONE, now: NOW });
    expect(e.subject).toBe("A My Call Helper warning about a phone call");
    expect(e.text).toBe(
      [
        "Someone added you as their helper in My Call Helper, a free tool from the AI Braintrust Foundation that writes notes during phone calls and warns about scams. That's why you're getting this email.",
        "",
        "What happened",
        "During a phone call on Thursday, December 17 at 3:42 PM Mountain Standard Time (their time), My Call Helper told the person who added you to stop and hang up. My Call Helper sent this email as soon as the warning appeared.",
        "",
        "Why it warned them",
        "Scam warning. This call sounded like a scam.",
        "",
        'The caller said: "Read me the code we just texted you"',
        'My Call Helper told them: "That code unlocks your account. Keep it private."',
        "",
        "What you can do",
        "Call the person who added you on the number you already have for them. Ask if they're OK, and whether they paid anything or shared any codes or passwords. If they paid or shared anything, help them call their bank using the number on the back of their card. My Call Helper only writes notes and warns. It can't tell whether anything was paid or shared.",
        "",
        "How to know this email is real",
        "This email has no links and no attachments. My Call Helper never asks you for money, codes, or passwords. If an email that looks like this one asks for any of those, don't reply to it.",
        "",
        "To stop these emails, ask the person who added you to remove you as their helper in My Call Helper.",
      ].join("\n"),
    );
  });

  test("Be careful and summary subjects and lines", () => {
    // A Be careful call is emailed only as a summary (the STOP trigger is sent only at STOP).
    const careful = composeHelperEmail({ trigger: "summary", startTime: WINTER, verdict: "careful", reasons: [R_RUSH], timeZone: ZONE, personFirstName: NAME, now: NOW });
    expect(careful.subject).toBe("A summary of Margaret's phone call");
    expect(careful.text).not.toContain(HELPER_EMAIL_WORDS.sentTheMoment);
    expect(careful.text).toContain("During a phone call on Thursday, December 17 at 3:42 PM Mountain Standard Time (Margaret's time), My Call Helper told them to be careful.");
    expect(careful.text).toContain("Be careful. Some things in this call were warning signs.");

    const summary = composeHelperEmail({ trigger: "summary", startTime: WINTER, verdict: "stop", reasons: [R_CODE], timeZone: ZONE, personFirstName: NAME, summaryTitle: TITLE, now: NOW });
    expect(summary.subject).toBe("A summary of Margaret's phone call");
    expect(summary.text).toContain("(Margaret's time), My Call Helper told them to stop and hang up.\n\nWhat the call was about: Call from \"the phone company\"");

    const ok = composeHelperEmail({ trigger: "summary", startTime: WINTER, verdict: "ok", reasons: [], timeZone: ZONE, personFirstName: NAME, summaryTitle: TITLE, now: NOW });
    expect(ok.subject).toBe("A summary of Margaret's phone call");
    expect(ok.text).toContain("Margaret sent you a summary of a phone call on Thursday, December 17 at 3:42 PM Mountain Standard Time (Margaret's time). My Call Helper didn't find any warning signs.");
    expect(ok.text).not.toContain("What you can do");
    expect(ok.text).not.toContain("Why it warned them");
    expect(ok.text).toContain("How to know this email is real");
    expect(ok.text).toContain("To stop these emails, ask Margaret to remove you");
  });
});

test.describe("compose: matrix", () => {
  const cells: Array<{ verdict: Verdict; trigger: "stop" | "summary" }> = [
    { verdict: "stop", trigger: "stop" },
    { verdict: "stop", trigger: "summary" },
    { verdict: "careful", trigger: "summary" },
    { verdict: "ok", trigger: "summary" },
  ];
  const names = [
    { tag: "present", value: NAME as string | undefined, shown: true },
    { tag: "absent", value: undefined, shown: false },
    { tag: "rejected", value: "PayPal 1-800-555", shown: false },
  ];
  const reasonSets = [[], [R_CODE], [R_CODE, R_RUSH, R_EXTRA]];
  const titles = [TITLE, undefined];

  test("every cell: who, when, why (at most 2), no links, and the right lines per trigger", () => {
    let checked = 0;
    for (const cell of cells)
      for (const n of names)
        for (const reasons of reasonSets)
          for (const title of titles) {
            const tag = `${cell.verdict}/${cell.trigger}/${n.tag}/${reasons.length}/${title ? "title" : "no-title"}`;
            const e = composeHelperEmail({ ...cell, startTime: WINTER, reasons: cell.verdict === "ok" ? [] : reasons, timeZone: ZONE, personFirstName: n.value, summaryTitle: title, now: NOW });
            const all = `${e.subject}\n${e.text}\n${htmlText(e.html)}`;
            for (const re of URLISH) expect(all, `${tag}: ${re}`).not.toMatch(re);
            expect(e.html, tag).not.toMatch(/<a\b|<img\b|href=|src=|<button|<form/i);
            expect(all, tag).not.toMatch(/Sarah|undefined|\{\w+\}|!|urgent/i);
            expect(e.subject, tag).not.toMatch(/scam/i);
            expect(e.subject.includes(NAME), tag).toBe(n.shown);
            expect(e.text.includes(NAME), tag).toBe(n.shown);
            expect(all, tag).not.toContain("PayPal");
            expect(e.text, tag).toContain("Mountain Standard Time");
            const shownReasons = cell.verdict === "ok" ? 0 : Math.min(reasons.length, 2);
            expect(e.text.split("The caller said:").length - 1, tag).toBe(shownReasons);
            expect(e.text.includes(HELPER_EMAIL_WORDS.sentTheMoment), tag).toBe(cell.trigger === "stop");
            expect(e.text.includes("What the call was about"), tag).toBe(cell.trigger === "summary" && !!title);
            expect(e.text.includes("What you can do"), tag).toBe(cell.verdict !== "ok");
            expect(e.text, tag).toContain("How to know this email is real");
            expect(e.text, tag).toContain("To stop these emails");
            // The HTML carries the same words.
            for (const line of e.text.split("\n").filter(Boolean)) {
              const escaped = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
              expect(e.html, `${tag}: ${line}`).toContain(escaped);
            }
            checked += 1;
          }
    expect(checked).toBe(cells.length * names.length * reasonSets.length * titles.length);
  });

  test("HTML: one column, system font, 18px at 1.5, ink on white, nothing else", () => {
    const { html } = composeHelperEmail({ trigger: "stop", startTime: WINTER, verdict: "stop", reasons: [R_CODE], timeZone: ZONE, personFirstName: NAME, now: NOW });
    expect(html).toContain("font-size:18px;line-height:1.5");
    expect(html).toContain("-apple-system");
    expect(html).toContain("max-width:600px");
    const colours = new Set(html.match(/#[0-9a-f]{3,8}\b/gi) ?? []);
    expect([...colours].sort()).toEqual(["#13140f", "#ffffff"]);
    expect(html).toContain("font-weight:bold;\">What happened</p>");
  });
});

test.describe("compose: when", () => {
  test("Phoenix is Mountain Standard Time in winter and in summer", () => {
    expect(formatEmailTime(WINTER, ZONE, NOW)).toBe("Thursday, December 17 at 3:42 PM Mountain Standard Time");
    expect(formatEmailTime(SUMMER, ZONE, NOW)).toBe("Friday, July 17 at 2:42 PM Mountain Standard Time");
  });

  test("Edmonton in summer is Mountain Time", () => {
    expect(formatEmailTime(SUMMER, EDMONTON, NOW)).toBe("Friday, July 17 at 3:42 PM Mountain Time");
  });

  test("Edmonton in December matches the time-zone table in use", () => {
    // Node 24.18 has tables 2026b and still switches Edmonton's clocks: 3:42 PM Mountain Time.
    // GitHub's Node 24.24 has newer tables, keeps Edmonton on daylight time, and names it Mountain Time (Canada).
    expect([
      "Thursday, December 17 at 3:42 PM Mountain Time",
      "Thursday, December 17 at 4:42 PM Mountain Time (Canada)",
    ]).toContain(formatEmailTime(WINTER, EDMONTON, NOW));
  });

  test("Kuala Lumpur is Malaysia Time; the year shows only when it isn't this year", () => {
    expect(formatEmailTime(WINTER, "Asia/Kuala_Lumpur", NOW)).toBe("Friday, December 18 at 6:42 AM Malaysia Time");
    expect(formatEmailTime(WINTER, ZONE, new Date("2027-01-03T00:00:00.000Z"))).toBe("Thursday, December 17, 2026 at 3:42 PM Mountain Standard Time");
  });

  test("a missing or unknown zone is UTC (world time)", () => {
    expect(formatEmailTime(WINTER, undefined, NOW)).toBe("Thursday, December 17 at 10:42 PM UTC (world time)");
    expect(formatEmailTime(WINTER, "Mars/Olympus", NOW)).toBe("Thursday, December 17 at 10:42 PM UTC (world time)");
  });
});

test.describe("compose: safety", () => {
  test("name sanitizer: plain names only", () => {
    for (const bad of ["PayPal 1-800-555", "bob@x.com", "a.b", "<b>", "x".repeat(31), "", "   ", "--", "Ann/Bob", "Ann\u0000"])
      expect(sanitizePersonFirstName(bad), JSON.stringify(bad)).toBeNull();
    for (const good of ["José", "Mary-Ann", "O'Neil", "O\u2019Neil", "李", "x".repeat(30)]) expect(sanitizePersonFirstName(good), good).toBe(good);
    expect(sanitizePersonFirstName("  Mary   Ann  ")).toBe("Mary Ann");
    expect(sanitizePersonFirstName(42)).toBeNull();
  });

  test("HTML escaping holds for the name, the quotes and the title", () => {
    const e = composeHelperEmail({
      trigger: "summary",
      startTime: WINTER,
      verdict: "stop",
      reasons: [{ quote: "<script>alert(1)</script>", why: "Tom & <i>Jerry</i>" }],
      timeZone: ZONE,
      personFirstName: "O'Neil",
      summaryTitle: "<b>Bold</b> & co",
      now: NOW,
    });
    expect(e.html).not.toMatch(/<script|<i>|<b>/);
    expect(e.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(e.html).toContain("Tom &amp; &lt;i&gt;Jerry&lt;/i&gt;");
    expect(e.html).toContain("&lt;b&gt;Bold&lt;/b&gt; &amp; co");
    expect(e.html).toContain("O&#39;Neil");
    // A name that is markup never reaches the email.
    const markup = composeHelperEmail({ trigger: "stop", startTime: WINTER, verdict: "stop", reasons: [], timeZone: ZONE, personFirstName: "<b>", now: NOW });
    expect(markup.subject).toBe(HELPER_EMAIL_WORDS.noName.subjectStop);
  });

  test("a line break inside a quote is the same in text and HTML, escaped first", () => {
    const e = composeHelperEmail({ trigger: "stop", startTime: WINTER, verdict: "stop", reasons: [{ quote: "a < b & c\nd", why: "w" }], timeZone: ZONE, now: NOW });
    expect(e.text).toContain('The caller said: "a < b & c\nd"');
    expect(e.html).toContain("The caller said: &quot;a &lt; b &amp; c<br>d&quot;<br>My Call Helper told them: &quot;w&quot;");
  });

  test("defang: real addresses go, ordinary words stay", () => {
    const cases: Array<[string, string]> = [
      ["This is Mr.Smith from the bank", "This is Mr.Smith from the bank"],
      ["I said no.Then he hung up", "I said no.Then he hung up"],
      ["Call me at 2:30.Okay?", "Call me at 2:30.Okay?"],
      ["Send it to (bob@scam.com) now", "Send it to ([email address removed]) now"],
      ['Write to "bob@scam.com"', 'Write to "[email address removed]"'],
      ["Open http://secure-login.example/pay now", "Open [web address removed] now"],
      ["Go to www.secure-pay.com.", "Go to [web address removed]."],
      ["Visit paypal-help.com today", "Visit [web address removed] today"],
      ["Pay $500 at 10:30", "Pay $500 at 10:30"],
      ["Refunds at amazon-refund.support now", "Refunds at [web address removed] now"],
      ["Pay at irs-payment.help today", "Pay at [web address removed] today"],
      ["Log in at paypal-secure.click", "Log in at [web address removed]"],
      ["Verify at bank-verify.ru.", "Verify at [web address removed]."],
      ["Claim it at cra-refund.live", "Claim it at [web address removed]"],
      ["Go to PayPal.com now", "Go to [web address removed] now"],
      ["Call Amazon-Refund.COM back", "Call [web address removed] back"],
      ["Version 2.5 of the app", "Version 2.5 of the app"],
      ["Log in at PayPal-Secure.click", "Log in at [web address removed]"],
      ["Go to Amazon-Refund.support", "Go to [web address removed]"],
      ["Pay at IRS-Payment.help now", "Pay at [web address removed] now"],
      ["Verify at Bank.Verify.ru today", "Verify at [web address removed] today"],
      ["Ask for St.John at the desk", "Ask for St.John at the desk"],
      ["It was Dr.Who on the line", "It was Dr.Who on the line"],
    ];
    for (const [input, output] of cases) expect(defang(input), input).toBe(output);
  });

  test("web addresses, email addresses and phone numbers in quoted text are replaced with words", () => {
    const e = composeHelperEmail({
      trigger: "summary",
      startTime: WINTER,
      verdict: "stop",
      reasons: [{ quote: "Go to www.secure-pay.com or call 1-800-555-0199 now.", why: "Write to help@bank-safe.net." }],
      timeZone: ZONE,
      summaryTitle: "Caller said to visit paypal-help.io",
      now: NOW,
    });
    const all = `${e.subject}\n${e.text}\n${htmlText(e.html)}`;
    for (const re of URLISH) expect(all, String(re)).not.toMatch(re);
    expect(e.text).toContain('The caller said: "Go to [web address removed] or call [number removed] now."');
    expect(e.text).toContain('My Call Helper told them: "Write to [email address removed]."');
    expect(e.text).toContain("What the call was about: Caller said to visit [web address removed]");
  });
});

test.describe("route: Resend mocked", () => {
  const env = process.env as Record<string, string | undefined>;
  const KEYS = ["NODE_ENV", "HELPER_EMAIL_ENABLED", "HELPER_EMAIL_FROM", "RESEND_API_KEY", "SESSION_SECRET"] as const;
  let saved: Record<string, string | undefined> = {};
  test.beforeEach(() => {
    saved = Object.fromEntries(KEYS.map((k) => [k, env[k]]));
    for (const k of KEYS) delete env[k];
    env.HELPER_EMAIL_ENABLED = "on";
    env.RESEND_API_KEY = "test-key";
    resetPaidRouteBucketsForTests();
    resetHelperEmailCapsForTests();
  });
  test.afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete env[k];
      else env[k] = saved[k];
    }
  });

  let seq = 0;
  async function send(extra: Record<string, unknown>, trigger: "stop" | "summary" = "stop") {
    const sent: Array<Record<string, unknown>> = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: "mock" }), { status: 200 });
    }) as unknown as typeof fetch;
    seq += 1;
    const body = {
      callId: `call-${Date.now()}-t${seq}`,
      trigger,
      helper: { name: "Sarah", email: "delivered@resend.dev" },
      call: { startTime: WINTER, verdict: "stop", reasons: [R_CODE] },
      timeZone: ZONE,
      ...extra,
    };
    const req = new Request("http://localhost/api/helper-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const res = await handleHelperEmailRequest(req, "test-client", { fetchImpl, log: () => {} });
    return { status: res.status, sent };
  }

  test("sends text and html from the fixed sender; the name is in the words, never in From", async () => {
    const { status, sent } = await send({ person: { firstName: NAME } });
    expect(status).toBe(200);
    expect(sent).toHaveLength(1);
    const mail = sent[0] as { from: string; subject: string; text: string; html: string };
    expect(mail.from).toBe(DEFAULT_HELPER_EMAIL_FROM);
    expect(mail.from).toBe("My Call Helper <notify@updates.aibraintrust.io>");
    expect(mail.subject).toBe("Margaret got a warning on a phone call");
    expect(mail.html).toContain("Margaret added you as their helper");
    expect(`${mail.subject}\n${mail.text}\n${mail.html}`).not.toContain("Sarah");
    expect(mail).not.toHaveProperty("reply_to");
    expect(mail).not.toHaveProperty("headers");
  });

  test("a name that isn't plain is dropped silently: the email still goes, with the no-name words", async () => {
    for (const firstName of ["PayPal 1-800-555", "bob@x.com", "<b>", "x".repeat(31), 42]) {
      const { status, sent } = await send({ person: { firstName } });
      expect(status, String(firstName)).toBe(200);
      const mail = sent[0] as { from: string; subject: string; text: string };
      expect(mail.subject).toBe(HELPER_EMAIL_WORDS.noName.subjectStop);
      expect(mail.from).toBe(DEFAULT_HELPER_EMAIL_FROM);
      resetHelperEmailCapsForTests();
      resetPaidRouteBucketsForTests();
    }
  });

  test("the summary title is used for the summary trigger only; an over-long title is refused", async () => {
    const summary = await send({ call: { startTime: WINTER, verdict: "stop", reasons: [], title: TITLE } }, "summary");
    expect((summary.sent[0] as { text: string }).text).toContain(`What the call was about: ${TITLE}`);
    const stop = await send({ call: { startTime: WINTER, verdict: "stop", reasons: [], title: TITLE } }, "stop");
    expect((stop.sent[0] as { text: string }).text).not.toContain("What the call was about");
    const long = await send({ call: { startTime: WINTER, verdict: "stop", reasons: [], title: "x".repeat(161) } }, "summary");
    expect(long.status).toBe(400);
    expect(long.sent).toHaveLength(0);
  });
});

test.describe("Welcome: the person's first name", () => {
  const WELCOME = "/welcome";
  const EDIT = "/welcome?mode=edit";

  test.describe("while the recipient confirmation switch is off", () => {
    test.use({ allowedConsoleErrors: [/503/] });
    test.beforeEach(async ({ page }) => {
      await page.route("**/api/helper-email/invite", (route) => route.fulfill({ status: 503, json: { ok: false, error: "disabled" } }));
    });
    const savedMargaret = {
      name: "Sarah", email: "sarah@example.com", phone: "", personFirstName: "Margaret",
      helperConsentEmail: "sarah@example.com", helperConsentAskedAt: expect.any(String), helperConsentSwitchOn: false,
    };

    test("saves, reloads in edit mode, and is sent with the STOP email", async ({ page }) => {
      await page.goto(`${WELCOME}?mode=edit`);
      await waitForHydration(page);
      await page.getByLabel("Their name").fill("Sarah");
      await page.getByLabel("Their email").fill("sarah@example.com");
      await page.getByLabel("Your first name (optional)").fill("  Margaret ");
      await page.getByRole("button", { name: "Save" }).click();
      // Saving the form lands on My calls (comment in WelcomeScreen.finish).
      await page.waitForURL(/\/my-calls$/);
      await expect.poll(() => page.evaluate(async () => (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb.getHelper())).toEqual(savedMargaret);

      await page.goto(EDIT);
      await waitForHydration(page);
      await expect(page.getByLabel("Your first name (optional)")).toHaveValue("Margaret");
      await expect(page.getByLabel("Your first name (optional)")).toHaveAttribute("maxlength", "30");

      const posted: Array<Record<string, any>> = [];
      await routeChecks(page, sampleReply);
      await page.route("**/api/helper-email", async (route) => {
        posted.push(route.request().postDataJSON());
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      });
      await openScripted(page);
      for (const line of SAMPLE_LINES) await say(page, line);
      await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
      await expect.poll(() => posted.length, { timeout: 10_000 }).toBe(1);
      expect(posted[0].person).toEqual({ firstName: "Margaret" });
      expect(posted[0].call.title).toBeUndefined();
    });

    test("a first name with no helper asks for the helper, keeps the name and saves nothing", async ({ page }) => {
      await page.goto(`${WELCOME}?mode=edit`);
      await waitForHydration(page);
      const firstName = page.getByLabel("Your first name (optional)");
      await firstName.fill("Margaret");
      await page.getByRole("button", { name: "Save" }).click();
      const error = page.getByTestId("person-first-name-error");
      await expect(error).toHaveText("Please add their name and email first. Your first name goes only in the email to them.");
      await expect(error).toHaveAttribute("role", "alert");
      await expect(firstName).toHaveAttribute("aria-invalid", "true");
      expect(await firstName.getAttribute("aria-describedby")).toContain(await error.getAttribute("id"));
      // Focus goes to the first empty helper box.
      await expect(page.getByLabel("Their name")).toBeFocused();
      await expect(page.getByTestId("email-error")).toHaveCount(0);
      await expect(firstName).toHaveValue("Margaret");
      await expect(page).toHaveURL(/\/welcome\?mode=edit$/);
      const stored = await page.evaluate(async () => (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb.getHelper());
      expect(stored).toBeUndefined();
      // Fixed by adding the helper: saves with the name.
      await page.getByLabel("Their name").fill("Sarah");
      await page.getByLabel("Their email").fill("sarah@example.com");
      await page.getByRole("button", { name: "Save" }).click();
      // Saving the form lands on My calls (comment in WelcomeScreen.finish).
      await page.waitForURL(/\/my-calls$/);
      await expect.poll(() => page.evaluate(async () => (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb.getHelper())).toEqual(savedMargaret);
    });
  });

  test("with no first name nothing extra is stored or sent", async ({ page }) => {
    const posted: Array<Record<string, any>> = [];
    await routeChecks(page, sampleReply);
    await page.route("**/api/helper-email", async (route) => {
      posted.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect.poll(() => posted.length, { timeout: 10_000 }).toBe(1);
    expect(posted[0]).not.toHaveProperty("person");
  });

  test("the summary email sends the summary title and the first name", async ({ page }) => {
    const posted: Array<Record<string, any>> = [];
    await page.route("**/api/helper-email", async (route) => {
      posted.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "t" }) });
    });
    const call = {
      id: "slice53-summary",
      startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      length: 360,
      title: TITLE,
      about: ["Wanted a code"],
      notes: [],
      fullText: "Caller: Read me the code.",
      verdict: "stop" as const,
      reasons: [R_CODE],
      todoStates: {},
      falseAlarm: false,
      hungUp: true,
    };
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (c) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(c);
      await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "", personFirstName: "Margaret" });
    }, call);
    await page.goto(`${APP}call?id=${call.id}`);
    await waitForHydration(page);
    // The email button lives in the '...' menu (issue 282).
    await page.getByTestId("call-more").click();
    await page.getByTestId("email-helper").click();
    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0].trigger).toBe("summary");
    expect(posted[0].call.title).toBe(TITLE);
    expect(posted[0].person).toEqual({ firstName: "Margaret" });
  });

  test.describe("while the helper email is off", () => {
    test.use({ helperEmailLive: false });
    test("the field isn't shown", async ({ page }) => {
      await page.goto(`${WELCOME}?mode=edit`);
      await waitForHydration(page);
      await expect(page.getByLabel("Their name")).toBeVisible();
      await expect(page.getByLabel("Your first name (optional)")).toHaveCount(0);
    });
  });

  for (const contrast of ["normal", "high"] as const) {
    test(`fits at 320px and 200% text (${contrast}): no mid-word breaks, a 44px box, full-size label`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await seedSettings(page, { textStep: 4, contrast });
      await page.goto(`${WELCOME}?mode=edit`);
      await waitForHydration(page);
      const field = page.getByLabel("Your first name (optional)");
      await field.scrollIntoViewIfNeeded();
      await expect(field).toBeVisible();
      const box = await field.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
      const sizes = await page.evaluate(() =>
        Array.from(document.querySelectorAll("label")).map((l) => ({ text: l.textContent, px: parseFloat(getComputedStyle(l).fontSize) })),
      );
      const ours = sizes.find((s) => s.text === "Your first name (optional)")!;
      const theirs = sizes.find((s) => s.text === "Their name")!;
      expect(ours.px).toBe(theirs.px);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      const breaks = (await midWordBreaks(page)).filter((b) => !b.replace("|", "").startsWith("name@example.co"));
      expect(breaks).toEqual([]);
    });
  }
});

// The designer's copies: STOP and summary, each with and without the person's first
// name, as text and HTML, plus a 600px-wide PNG of each HTML. Written only when asked:
//   HELPER_EMAIL_PROOF=1 npx playwright test tests/80-helper-email-trust.spec.ts -g proof
test.describe("proof", () => {
  test.skip(!process.env.HELPER_EMAIL_PROOF, "set HELPER_EMAIL_PROOF=1 to write proof/helper-email/");
  const DIR = path.join(__dirname, "..", "proof", "helper-email");
  const emails = [
    { tag: "stop", input: { trigger: "stop" as const, verdict: "stop" as const, reasons: [R_CODE, R_RUSH] } },
    { tag: "summary", input: { trigger: "summary" as const, verdict: "stop" as const, reasons: [R_CODE, R_RUSH], summaryTitle: TITLE } },
  ];

  test("render the 12 emails and their screenshots", async ({ page }) => {
    fs.mkdirSync(DIR, { recursive: true });
    await page.setViewportSize({ width: 600, height: 800 });
    for (const { tag, input } of emails)
      for (const named of [true, false]) {
        const e = composeHelperEmail({ ...input, startTime: WINTER, timeZone: ZONE, personFirstName: named ? NAME : undefined, now: NOW });
        const base = path.join(DIR, `${tag}-${named ? "with" : "without"}-name`);
        fs.writeFileSync(`${base}.txt`, `Subject: ${e.subject}\n\n${e.text}\n`);
        fs.writeFileSync(`${base}.html`, `${e.html}\n`);
        await page.setContent(e.html);
        await page.screenshot({ path: `${base}.png`, fullPage: true });
      }
  });
});
