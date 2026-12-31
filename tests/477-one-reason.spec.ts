import { waitForWarningScrollHold } from "./helpers";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { midWordBreaks, proofPath, seedSettings } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, SARAH, say } from "./listening-script";

// Issue 477 (designer, Dec 26): Be careful shows one reason. A checked fact stays on the card; the other
// reasons are tagged in the notes, or get a line of their own. The card never gets shorter meanwhile.
const LINES = [
  "Hello, how are you today?",
  "Hi, this is Kevin from Public Mobile billing. There's a problem with your account and it'll be cut off today.",
  "Because you're a loyal customer we can give you a fifty dollar credit.",
  "You must decide now.",
  "I am calling from Microsoft support too.",
  "Read me the code.",
];
const fact = (id: string) => ({ id, sourceName: "Public Mobile", sourceUrl: "https://example.com", checkedOn: "2026-12-25" });
const COMPANY = { quote: "this is Kevin from Public Mobile", why: "Public Mobile says its support is all online. You reach its agents through its website.", fact: fact("public-mobile") };
const CUT = { quote: "it'll be cut off today", why: "Real companies don't rush you like this." };
const CREDIT = { quote: "we can give you a fifty dollar credit", why: "A credit you didn't ask for is a common way to win your trust, so check it yourself first." };
const NOW = { quote: "You must decide now", why: "Take your time." };
const OTHER = { quote: "I am calling from Microsoft support", why: "Microsoft doesn't call you about your computer.", fact: fact("microsoft") };
const NOTES = ["Asks how you are.", "Says he is Kevin from Public Mobile billing.", "Says it will be cut off today.", "Offers a fifty dollar credit.", "Says you must decide now.", "Says he is from Microsoft."];
type Case = "fact" | "plain";
/** What the check answers once each line was heard. */
const reply = (kind: Case) => (text: string) => {
  const n = LINES.filter((l) => text.includes(l)).length;
  if (n < 2) return { level: "ok" as const, notes: NOTES.slice(0, 1), reasons: [], highlight: null };
  if (n === 6) return { level: "stop" as const, notes: [...NOTES, "Asks for a code."], reasons: [{ quote: "Read me the code", why: "That code unlocks your account." }], highlight: 6 };
  const plain = [CUT, CREDIT, NOW].slice(0, Math.min(n, 4) - 1);
  const reasons = kind === "plain" ? plain : n < 5 ? [COMPANY, ...plain] : [COMPANY, OTHER, ...plain];
  const notes = NOTES.slice(0, n + 1);
  return { level: "careful" as const, notes, reasons, highlight: notes.length - 1 };
};

const look = (page: Page) =>
  page.evaluate(() => {
    const q = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].find((el) => el.getClientRects().length);
    const card = q('[data-testid="status-careful"]') ?? q('[data-testid="tip-card"]')!;
    const notes = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')];
    const body = q("[data-listening-body]")!;
    return {
      quotes: [...document.querySelectorAll('[data-testid="reason"] .reason-quote strong')].map((b) => b.textContent!.replace(/[“”«»\u00a0]/g, "").trim()),
      height: Math.round(card.getBoundingClientRect().height),
      heading: Math.round(q('[data-testid="note-scroll"]')!.getBoundingClientRect().top + body.scrollTop),
      tagged: notes.filter((n) => n.querySelector('[data-testid="note-tag-careful"]')).map((n) => (n.querySelector('[data-testid="note-said"]') ? "said: " : "") + (n.querySelector(".v5-note-why")?.textContent ?? n.querySelector('[class*="noteContent"] > div')!.textContent!)),
    };
  });

async function open(page: Page, kind: Case, w: number, h: number, step: number, lang: "en" | "fr" | "es", contrast: "normal" | "high" = "normal") {
  await page.setViewportSize({ width: w, height: h });
  await seedSettings(page, { textStep: step, contrast });
  if (lang !== "en") await previewLang(page, lang);
  await routeChecks(page, reply(kind));
  await openScripted(page, { helper: SARAH });
  await say(page, LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(700);
}

/** Say a line and read the page the moment the card or the notes answer it, and again once settled. */
async function hear(page: Page, i: number, until: () => Promise<unknown>) {
  await say(page, LINES[i]);
  await until();
  const first = await look(page);
  await page.waitForTimeout(700);
  const settled = await look(page);
  expect.soft(settled.height, "the card settles at once").toBe(first.height);
  return settled;
}

const PLACES = [[390, 844, 0, "en"], [390, 844, 0, "fr"], [390, 844, 0, "es"], [1366, 768, 0, "en"], [360, 640, 0, "en"], [390, 844, 2, "en"], [1151, 691, 0, "en"], [768, 1024, 0, "fr"]] as const;

for (const [w, h, step, lang] of PLACES) {
  test(`a checked fact stays on the card, later reasons are tagged: ${w}x${h} ${100 + step * 25}% ${lang}`, async ({ page }) => {
    await open(page, "fact", w, h, step, lang);
    const calm = await look(page);
    const one = await hear(page, 1, () => expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 }));
    expect(one.quotes).toEqual([COMPANY.quote]);
    expect(one.height).toBeGreaterThanOrEqual(calm.height);
    await expect.poll(async () => (await look(page)).tagged, { timeout: 8000 }).toEqual([NOTES[2]]);
    const two = await hear(page, 2, () => expect(page.getByTestId("note-tag-careful")).toHaveCount(2, { timeout: 10_000 }));
    expect(two.quotes, "a plain reason doesn't replace a checked fact").toEqual([COMPANY.quote]);
    expect(two.tagged).toEqual([NOTES[2], NOTES[3]]);
    expect([two.height, two.heading], "nothing moves").toEqual([one.height, one.heading]);
    await hear(page, 3, () => expect(page.getByTestId("note-tag-careful")).toHaveCount(3, { timeout: 10_000 }));
    const four = await hear(page, 4, () => expect.poll(async () => (await look(page)).quotes, { timeout: 10_000 }).toEqual([OTHER.quote]));
    // V5 SPEC 142: the card keeps the height of its words. The replacement reason remains whole.
    await expect(page.getByTestId("status-careful")).toContainText(OTHER.why);
    expect(await page.getByTestId("status-careful").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await expect(page.getByTestId("note-said")).toHaveCount(1, { timeout: 8000 });
    const line = await page.getByTestId("note-said").evaluate((el) => {
      const why = el.querySelector<HTMLElement>(".v5-note-why")!;
      const [a, b] = [getComputedStyle(el), getComputedStyle(why)];
      const note = el.closest<HTMLElement>('[data-testid="note"]')!;
      const range = document.createRange();
      range.setStart(el, 0);
      range.setEndBefore(why);
      return { text: el.textContent!, size: parseFloat(b.fontSize), noteSize: parseFloat(a.fontSize), weight: b.fontWeight, color: b.color, time: !!note.querySelector('[data-testid="note-time"]'), tag: !!note.querySelector('[data-testid="note-tag-careful"]'), wide: note.scrollWidth - note.clientWidth };
    });
    expect(line.text).toContain(COMPANY.quote);
    expect(line.text).toContain(COMPANY.why);
    expect(line.size).toBeCloseTo(line.noteSize, 1);
    expect(line).toMatchObject({ weight: "400", color: "rgb(28, 27, 24)", time: true, tag: true, wide: 0 });
    console.log(`477 fact ${w}x${h}@${100 + step * 25} ${lang}: card ${calm.height} -> ${one.height} -> ${four.height}, notes ${one.heading - calm.heading} down, then ${four.heading - one.heading}`);
    await page.screenshot({ path: proofPath(`477-fact-${lang}-${w}x${h}-${100 + step * 25}.png`) });
    // Be careful ends through STOP's "This is a false alarm".
    await say(page, LINES[5]);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("note-said"), "STOP is untouched").toHaveCount(0);
    await page.waitForTimeout(650);
    await page.getByTestId("false-alarm").click();
    await expect(page.getByTestId("tip-card")).toBeVisible();
    const after = await look(page);
    expect(after.height).toBe(calm.height);
    expect(after.tagged).toEqual([]);
    await expect(page.getByTestId("note-said")).toHaveCount(0);
  });

  test(`without a checked fact the newest reason shows and the card never gets shorter: ${w}x${h} ${100 + step * 25}% ${lang}`, async ({ page }) => {
    await open(page, "plain", w, h, step, lang);
    const calm = await look(page);
    const one = await hear(page, 1, () => expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 }));
    const two = await hear(page, 2, () => expect.poll(async () => (await look(page)).quotes, { timeout: 10_000 }).toEqual([CREDIT.quote]));
    const three = await hear(page, 3, () => expect.poll(async () => (await look(page)).quotes, { timeout: 10_000 }).toEqual([NOW.quote]));
    expect(one.quotes).toEqual([CUT.quote]);
    expect(two.height).toBeGreaterThanOrEqual(one.height);
    await expect(page.getByTestId("status-careful")).toContainText(NOW.why);
    expect(await page.getByTestId("status-careful").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await expect.poll(async () => (await look(page)).tagged, { timeout: 8000 }).toEqual([NOTES[2], NOTES[3], NOTES[4]]);
    console.log(`477 plain ${w}x${h}@${100 + step * 25} ${lang}: card ${calm.height} -> ${one.height} -> ${two.height} -> ${three.height}, notes ${one.heading - calm.heading} down, then ${two.heading - one.heading}, ${three.heading - two.heading}`);
  });
}

test("high contrast: the line under a reason is black; a reload keeps the card and the tags", async ({ page }) => {
  await open(page, "fact", 390, 844, 0, "en", "high");
  for (const i of [1, 2, 3]) {
    await say(page, LINES[i]);
    await expect(page.getByTestId("note")).toHaveCount(i + 2, { timeout: 10_000 });
  }
  await say(page, LINES[4]);
  await expect(page.getByTestId("note-said")).toBeVisible({ timeout: 10_000 });
  expect(await page.locator(".v5-note-why").evaluate((el) => getComputedStyle(el).color)).toBe("rgb(0, 0, 0)");
  await expect(page.getByTestId("note")).toHaveCount(7, { timeout: 8000 });
  await page.screenshot({ path: proofPath("477-high-contrast.png") });
  const before = await look(page);
  await page.reload();
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 15_000 });
  const after = await look(page);
  expect(after.quotes).toEqual(before.quotes);
  expect(after.tagged).toEqual(before.tagged);
});

// For the designer: the company fact on the card, then its own line once a second fact has replaced it.
for (const [step, contrast, w, h] of [[0, "normal", 390, 844], [4, "normal", 390, 844], [0, "high", 390, 844], [0, "normal", 768, 1024]] as const)
  test(`pictures: the company fact, then its own line, ${w}x${h} ${100 + step * 25}% ${contrast}`, async ({ page }) => {
    await open(page, "fact", w, h, step, "en", contrast);
    const name = `${100 + step * 25}${contrast === "high" ? "-high" : ""}`;
    await say(page, LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("note")).toHaveCount(3, { timeout: 10_000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: proofPath(`477-company-fact-${w}x${h}-${name}.png`) });
    for (const i of [2, 3, 4]) {
      await say(page, LINES[i]);
      await page.waitForTimeout(1500);
    }
    const line = page.getByTestId("note-said");
    await expect(line).toHaveCount(1, { timeout: 15_000 });
    await page.waitForTimeout(4000);
    await waitForWarningScrollHold(page);
    await page.getByTestId("note-scroll").dispatchEvent("pointerdown");
    await line.evaluate((el) => el.closest('[data-testid="note"]')!.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(700);
    await expect(line).toBeInViewport({ ratio: 0.3 });
    await page.screenshot({ path: proofPath(`477-own-line-${w}x${h}-${name}.png`) });
  });

// The designer, issue 463: 16px inside "Say this first" on phones, 24px from 500px; 8px beside the mark in the bar.
test("Say this first: 16px sides on phones, 24px on wider screens, a full-width button, whole words", async ({ page }) => {
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, reply("fact"));
  await page.setViewportSize({ width: 320, height: 568 });
  await openScripted(page, { helper: SARAH, reminder: true });
  for (const [w, h, step, pad] of [[320, 568, 0, 16], [320, 568, 4, 16], [390, 844, 0, 16], [499, 900, 0, 16], [500, 900, 0, 24], [1366, 768, 4, 24]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
    await page.waitForTimeout(300);
    const card=page.getByTestId("recording-reminder");
    await expect(card).toBeVisible();
    const line=card.locator("p").first();
    await waitForWarningScrollHold(page);
    await line.scrollIntoViewIfNeeded();
    await expect(line).toBeInViewport();
    const button=page.getByTestId("said-it");
    await expect(button).toBeInViewport();
    const width = await button.evaluate(el => {
      const parent = el.parentElement!;
      const css = getComputedStyle(parent);
      return { actual: el.getBoundingClientRect().width, available: parent.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) };
    });
    expect(width.actual).toBeCloseTo(w < 600 ? width.available : Math.min(280, width.available), 0);
    expect(await midWordBreaks(page)).toEqual([]);
    expect(await card.evaluate(el => el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await expect(card).toHaveCSS("padding-left", w < 360 && step === 4 ? "12px" : "24px");
  }
});
