import { expect, test } from "./fixtures";
import { MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say, type ReplyFor } from "./listening-script";

// The designer's follow-ups on PR 484: one white "Notes below" pill in place of the black "Jump to
// newest", and a saved call says how many warning signs its list leaves out.
const NOTES = { en: "Notes below ↓", fr: "Notes plus bas ↓", es: "Notas abajo ↓" };
const NOTE = (i: number) => `Note ${i + 1}: they talk about the bill and the last payment.`;

for (const [lang, width, height, step, contrast] of [
  ["en", 390, 844, 0, "normal"], ["en", 390, 844, 4, "normal"], ["en", 768, 1024, 0, "normal"], ["en", 1366, 768, 0, "high"], ["fr", 390, 844, 0, "normal"], ["es", 360, 640, 1, "normal"],
] as const)
  test(`scrolled back in the notes: the white pill, one press to the newest: ${lang} ${width}x${height} ${100 + step * 25}% ${contrast}`, async ({ page }) => {
    let extra = 0;
    const many: ReplyFor = () => ({ level: "ok", notes: Array.from({ length: 16 + extra }, (_, i) => NOTE(i)), reasons: [], highlight: null });
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast });
    if (lang !== "en") await previewLang(page, lang);
    await routeChecks(page, many);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(16);
    // The end of the newest note, inside everything that can cut it.
    const seen = () =>
      page.getByTestId("note").last().evaluate((el) => {
        let floor = innerHeight;
        for (let p = el.parentElement; p; p = p.parentElement)
          if (getComputedStyle(p).display !== "contents" && getComputedStyle(p).overflowY !== "visible") floor = Math.min(floor, p.getBoundingClientRect().bottom);
        return el.getBoundingClientRect().bottom <= floor + 1;
      });
    const pill = page.locator('[data-testid="more-below"][data-kind="notes"][data-shown="true"] button');
    const own = await page.getByTestId("note-scroll").evaluate((el) => getComputedStyle(el).overflowY !== "visible" && el.scrollHeight > el.clientHeight + 8);
    if (own) {
      await expect.poll(seen).toBe(true);
      await expect(pill).toHaveCount(0);
      await page.getByTestId("note-scroll").focus();
      await page.keyboard.press("Home");
      // The key scrolls smoothly: at the top first.
      await expect.poll(() => page.getByTestId("note-scroll").evaluate((el) => el.scrollTop)).toBe(0);
    } else {
      // The notes scroll with the card. While words of the card are hidden, the pill leads to those first.
      const more = page.locator('[data-testid="more-below"][data-kind="card"][data-shown="true"] button');
      for (let i = 0; i < 4 && (await more.count()); i++) {
        await more.click();
        await page.waitForTimeout(300);
      }
    }
    await expect(pill).toHaveText(NOTES[lang]);
    await expect(pill).toBeVisible();
    expect(await seen()).toBe(false);
    await expect(page.getByText(/Jump to newest|Aller à la plus récente|Ir a la más reciente/)).toHaveCount(0);
    const look = await pill.evaluate((el) => {
      const css = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const over = [...document.querySelectorAll<HTMLElement>("button, a, input")].filter((b) => b !== el && b.getClientRects().length).map((b) => b.getBoundingClientRect()).some((b) => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top);
      return { bg: css.backgroundColor, edge: css.borderTopColor, over };
    });
    expect(look).toEqual({ bg: contrast === "high" ? "rgb(255, 255, 255)" : look.bg, edge: contrast === "high" ? "rgb(0, 0, 0)" : "rgb(110, 104, 92)", over: false });
    if (lang === "en") await page.screenshot({ path: proofPath(`484-scrolled-back-${width}x${height}-${100 + step * 25}${contrast === "high" ? "-high" : ""}.png`) });
    await pill.click();
    await expect.poll(seen).toBe(true);
    await expect(pill).toHaveCount(0);
    if (!own) return;
    // From the end it follows new notes again.
    extra = 3;
    await say(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(19, { timeout: 15_000 });
    await expect.poll(seen).toBe(true);
    await expect(pill).toHaveCount(0);
  });

const MORE = { en: ["And 1 more in Everything said", "And 2 more in Everything said"], fr: ["Et 1 autre dans Tout ce qui s'est dit", "Et 2 autres dans Tout ce qui s'est dit"], es: ["Y 1 más en Todo lo dicho", "Y 2 más en Todo lo dicho"] };
for (const lang of ["en", "fr", "es"] as const)
  test(`a saved call says how many warning signs it leaves out, ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    if (lang !== "en") await previewLang(page, lang);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const quotes = ["cut off today", "a fifty dollar credit", "decide now", "stay on the line", "tell nobody"];
    await page.evaluate(async (qs) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
      for (const more of [undefined, 1, 2])
        await db.putCall({ id: `more-${more ?? 0}`, startTime: "2026-12-26T09:00:00.000Z", length: 90, title: "Phone company call", about: ["About the bill."], notes: ["Asks for a payment."], fullText: qs.join(". "), verdict: "careful", reasons: qs.map((quote) => ({ quote, why: "They want you to hurry." })), moreReasons: more, todoStates: {}, falseAlarm: false, hungUp: false });
    }, quotes);
    for (const more of [0, 1, 2]) {
      await page.goto(`/call?id=more-${more}`);
      const line = page.getByTestId("more-warnings");
      await expect(page.getByText("tell nobody").first()).toBeVisible();
      if (!more) {
        await expect(line).toHaveCount(0);
        continue;
      }
      await expect(line).toHaveText(MORE[lang][more - 1]);
      expect(await line.evaluate((el) => [el === el.parentElement!.lastElementChild, getComputedStyle(el).color, parseFloat(getComputedStyle(el).fontSize) >= 15])).toEqual([true, "rgb(74, 75, 70)", true]);
      if (lang === "en" && more === 2) {
        await line.scrollIntoViewIfNeeded();
        await page.screenshot({ path: proofPath("484-saved-two-more.png") });
      }
    }
  });

test("a reload on STOP shows STOP's own reason, not the company fact heard before it", async ({ page }) => {
  const FACT = { quote: "this is Kevin from Public Mobile", why: "Public Mobile says its support is all online.", fact: { id: "public-mobile", sourceName: "Public Mobile", sourceUrl: "https://example.com", checkedOn: "2026-12-25" } };
  const CODE = { quote: "Read me the code", why: "That code unlocks your account." };
  const lines = ["Hi, this is Kevin from Public Mobile billing.", "Read me the code now."];
  await routeChecks(page, (text) => {
    const stop = text.includes(CODE.quote);
    return { level: stop ? "stop" : "careful", notes: ["Says he is from Public Mobile.", ...(stop ? ["Asks for a code."] : [])], reasons: stop ? [CODE, FACT] : [FACT], highlight: stop ? 1 : 0 };
  });
  await openScripted(page, { helper: SARAH });
  await say(page, lines[0]);
  await expect(page.getByTestId("status-careful")).toContainText(FACT.why, { timeout: 10_000 });
  await say(page, lines[1]);
  const card = page.getByTestId("status-stop");
  await expect(card).toContainText(CODE.why, { timeout: 10_000 });
  await page.waitForTimeout(500);
  await page.route("**/api/check", (route) => route.fulfill({ status: 500, body: "" }));
  await page.reload();
  await expect(card).toContainText(CODE.why, { timeout: 15_000 });
  await expect(card).not.toContainText(FACT.why);
});
