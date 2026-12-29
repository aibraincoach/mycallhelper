import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, pinPageToTodayNoon, seedSettings, todayNoon, waitForHydration } from "./helpers";

// Saved-call controls and visual tokens for V5. Retain the original menu,
// navigation, transcript, date, verdict and accessibility checks.

function savedCall(noon: Date) {
  return {
    id: "s282-saved",
    startTime: new Date(noon.getTime() - 60 * 60 * 1000).toISOString(),
    length: 360,
    title: 'Call from "the phone company"',
    about: ["Said the account would be cut off today.", "Offered a credit."],
    notes: [],
    fullText: "Caller: hello.",
    verdict: "stop" as const,
    reasons: [{ quote: "cut off today", why: "Rushing you." }],
    todoStates: {},
    falseAlarm: false,
    hungUp: true,
    helperEmailedAt: new Date(noon.getTime() - 30 * 60 * 1000).toISOString(),
  };
}

async function seed(page: Page, call?: Record<string, unknown>) {
  const noon = await pinPageToTodayNoon(page);
  const record = call ?? savedCall(noon);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (record) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    await db.putCall(record);
  }, record);
  await page.goto(`${APP}call?id=${record.id}`);
  await waitForHydration(page);
  await expect(page.getByTestId("verdict-card")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.describe("saved call laptop", () => {
  test("top bar, title row and More menu", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page);
    const back = page.getByTestId("top-bar-back");
    await expect(back).toHaveText("‹ My calls");
    await expect(back).toHaveAttribute("href", "/my-calls");
    const top = page.getByTestId("top-bar");
    await expect(top).toHaveCSS("height", "72px");
    await expect(top.getByTestId("top-bar-title")).toHaveText("My Call Helper");
    await expect(top.getByTestId("top-bar-help")).toHaveText("Help");
    await expect(top.getByTestId("text-size-trigger")).toBeVisible();
    const title = page.getByTestId("call-title");
    await expect(title).toHaveCSS("font-size", "44px");
    await expect(title).toHaveCSS("font-weight", "700");
    expect(await title.evaluate(el => getComputedStyle(el).fontFamily.toLowerCase())).toContain("atkinson");
    await expect(page.getByTestId("call-more")).toHaveAttribute("aria-label", "More");
    await expect(page.getByTestId("call-more")).toHaveText("More ▾");
    expect((await page.getByTestId("call-more").boundingBox())!.height).toBeGreaterThanOrEqual(48);

    const more = page.getByTestId("call-more");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    const menu = page.getByTestId("call-menu");
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute("role", "menu");
    const items = await menu.evaluate((el) => {
      const els = Array.from(el.querySelectorAll('[role="menuitem"]')) as HTMLElement[];
      const sep = el.querySelector('[role="separator"]')!;
      const del = el.querySelector('[data-testid="delete-call"]')!;
      return {
        texts: els.map((e) => (e.textContent ?? "").trim()),
        deleteColor: getComputedStyle(del).color,
        deleteLast: els[els.length - 1] === del,
        separatorBeforeDelete:
          !!(sep.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          !!(els[els.length - 2].compareDocumentPosition(sep) & Node.DOCUMENT_POSITION_FOLLOWING),
      };
    });
    // Already emailed: the Email item is gone; Read aloud is first, then Rename.
    expect(items.texts).toEqual(["Read aloud", "Rename", "Delete this call"]);
    expect(items.deleteColor).toBe("rgb(180, 35, 24)");
    expect(items.deleteLast).toBe(true);
    expect(items.separatorBeforeDelete).toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test("date, verdict card and two-column laptop typography", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page);
    const meta = page.getByTestId("call-facts");
    await expect(meta).toHaveText(/^Today, .+ · 6 minutes · Emailed to Sarah · You hung up$/);
    await expect(meta).toHaveCSS("font-size", "17px");
    await expect(meta).toHaveCSS("color", "rgb(90, 87, 80)");
    expect(await meta.evaluate(el => getComputedStyle(el).fontFamily.toLowerCase())).toContain("atkinson");
    const card = page.getByTestId("verdict-card");
    const titleBox = (await page.getByTestId("call-title").boundingBox())!;
    const dateBox = (await meta.boundingBox())!;
    const cardBox = (await card.boundingBox())!;
    expect(dateBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height - 1);
    expect(titleBox.y).toBeGreaterThanOrEqual(cardBox.y + cardBox.height - 1);
    await expect(card).toHaveAttribute("data-verdict", "stop");
    await expect(card).toHaveAttribute("data-v5-card", "stop");
    await expect(card).toHaveCSS("background-color", "rgb(180, 35, 24)");
    await expect(card).toHaveCSS("border-radius", "16px");
    await expect(card.locator("svg")).toHaveCount(0);
    const heading = card.getByRole("heading", {name:"Scam warning"});
    await expect(heading).toHaveCSS("font-size", "26px");
    await expect(heading).toHaveCSS("font-weight", "700");
    await expect(heading).toHaveCSS("color", "rgb(255, 255, 255)");
    const body = card.locator("p");
    await expect(body).toHaveText("This call sounded like a scam. You hung up. Well done — thank you for trusting me with this call.");
    await expect(body).toHaveCSS("font-size", "20px");
    await expect(body).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(page.getByRole("group",{name:"What to show"})).toHaveCount(0);
    const transcript = page.getByTestId("saved-full-text");
    await expect(transcript).toContainText("Caller: hello.");
    expect(cardBox.width).toBeCloseTo(1120,0);
    const firstSection = page.getByTestId("call-summary").locator('section:not([data-testid="verdict-card"])').first();
    const leftBox = (await firstSection.boundingBox())!;
    expect(leftBox.width).toBeCloseTo(520,0);
    expect((await transcript.boundingBox())!.x).toBeGreaterThanOrEqual(leftBox.x + leftBox.width + 39);
    const sectionHeading = page.getByTestId("call-summary").locator('section:not([data-testid="verdict-card"]) h2').first();
    await expect(sectionHeading).toHaveCSS("font-size", "26px");
    await expect(sectionHeading).toHaveCSS("font-weight", "700");
    const bullet=page.getByTestId("call-summary").locator("section ul li").first();
    await expect(bullet).toHaveCSS("font-size", "20px");
    await expect(bullet).toHaveCSS("line-height", "30px");
    await expect(page.getByTestId("call-chips")).toHaveCount(0);
    await expect(page.getByTestId("read-aloud")).toHaveCount(0);
    await expect(page.getByTestId("call-summary").locator('[data-testid="call-actions"], [data-testid="delete-call"]')).toHaveCount(0);
  });

  test("Be careful is amber and No warning signs is plain white", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page, { ...savedCall(todayNoon()), id: "s282-careful", verdict: "careful", hungUp: false, helperEmailedAt: undefined });
    const expectCard=async (verdict:string,tone:string,bg:string,edge:string,ink:string,title:string,body:string)=>{
      const card=page.getByTestId("verdict-card");
      await expect(card).toHaveAttribute("data-verdict",verdict);
      await expect(card).toHaveAttribute("data-v5-card",tone);
      await expect(card).toHaveCSS("background-color",bg);
      await expect(card).toHaveCSS("border-left-width","1px");
      await expect(card).toHaveCSS("border-left-color",edge);
      const heading=card.getByRole("heading",{name:title});
      await expect(heading).toHaveCSS("color",ink);
      await expect(heading).toHaveCSS("font-size","26px");
      await expect(heading).toHaveCSS("font-weight","700");
      await expect(card.locator("p")).toHaveText(body);
      await expect(card.locator("p")).toHaveCSS("font-size","20px");
      await expect(page.getByTestId("call-facts")).toHaveText(/^Today, .+ · 6 minutes$/);
    };
    await expectCard("careful","careful","rgb(253, 243, 220)","rgb(233, 199, 122)","rgb(74, 51, 0)","Be careful","Some things in this call were warning signs. See below.");
    await seed(page, { ...savedCall(todayNoon()), id: "s282-ok", verdict: "ok", reasons: [], hungUp: false, helperEmailedAt: undefined, summaryFailed: false });
    await expectCard("ok","plain","rgb(255, 255, 255)","rgb(226, 221, 211)","rgb(28, 27, 24)","No warning signs","Nothing in this call looked like a scam.");
  });

  test("Read aloud lives in the More menu and toggles the words", async ({ page }) => {
    await page.addInitScript(() => {
      const utterances: SpeechSynthesisUtterance[] = [];
      const synth = {
        speak(u: SpeechSynthesisUtterance) {
          utterances.push(u);
        },
        cancel() {
          utterances.length = 0;
        },
        getVoices: () => [],
        paused: false,
        pending: false,
        speaking: utterances.length > 0,
      };
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("menu-read-aloud")).toHaveText("Read aloud");
    await page.getByTestId("menu-read-aloud").click();
    await expect(page.getByTestId("call-menu")).toHaveCount(0);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("menu-read-aloud")).toHaveText("Stop reading");
    await page.getByTestId("menu-read-aloud").click();
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("menu-read-aloud")).toHaveText("Read aloud");
  });
});

test.describe("saved call phone", () => {
  test("34px title, no Read aloud chip, menu Read aloud, Rename and Delete still work", async ({ page }) => {
    await page.addInitScript(() => {
      const utterances: SpeechSynthesisUtterance[] = [];
      const synth = {
        speak(u: SpeechSynthesisUtterance) {
          utterances.push(u);
        },
        cancel() {
          utterances.length = 0;
        },
        getVoices: () => [],
        paused: false,
        pending: false,
        speaking: utterances.length > 0,
      };
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seed(page);
    const m = await page.evaluate(() => {
      const title = document.querySelector('[data-testid="call-title"]')!;
      return {
        titleSize: parseFloat(getComputedStyle(title).fontSize),
        readAloudChip: document.querySelectorAll('[data-testid="read-aloud"]').length,
        chips: document.querySelectorAll('[data-testid="call-chips"]').length,
        scrollX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.titleSize).toBeCloseTo(34, 0);
    const navigation=page.getByRole("group",{name:"What to show"});
    const summary=navigation.getByRole("button",{name:"Summary",exact:true});
    const words=navigation.getByRole("button",{name:"Everything said",exact:true});
    await expect(navigation).toHaveCSS("border-radius","12px");
    await expect(summary).toHaveAttribute("aria-pressed","true");
    await expect(summary).toHaveCSS("background-color","rgb(28, 27, 24)");
    await expect(summary).toHaveCSS("color","rgb(255, 255, 255)");
    expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await words.click();
    await expect(words).toHaveAttribute("aria-pressed","true");
    await expect(page.getByTestId("saved-full-text")).toContainText("Caller: hello.");
    await summary.click();
    await expect(summary).toHaveAttribute("aria-pressed","true");
    expect(m.readAloudChip).toBe(0);
    expect(m.chips).toBe(0);
    expect(m.scrollX).toBe(0);

    // Read aloud from the menu.
    await page.getByTestId("call-more").click();
    await page.getByTestId("menu-read-aloud").click();
    await expect(page.getByTestId("call-menu")).toHaveCount(0);
    await page.getByTestId("call-more").click();
    await expect(page.getByTestId("menu-read-aloud")).toHaveText("Stop reading");
    await page.keyboard.press("Escape");

    // Rename opens the editor with the box focused.
    await page.getByTestId("call-more").click();
    await page.getByTestId("change-name").click();
    await expect(page.getByTestId("call-title-input")).toBeFocused();
    await page.getByTestId("call-title-cancel").click();
    await expect(page.getByTestId("call-more")).toBeFocused();

    // Delete opens the dialog.
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    await expect(page.getByTestId("delete-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  });
});
