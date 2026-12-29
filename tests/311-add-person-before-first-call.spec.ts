import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { en } from "../lib/i18n/en";

// Issue 311: on the sample's saved call, when no helper is saved, the designer
// line and "Add someone to call" sit under "That was a practice call."
// Fake providers only.

const LINE = "Before a real call, please add someone I can tell you to call.";
const LINK = "Add someone to call";

const DEMO = {
  id: "demo-311-1",
  demo: true,
  startTime: "2026-12-20T10:00:00.000Z",
  length: 40,
  title: "Sample call",
  about: ["Kevin called about the account."],
  notes: ["Said he was Kevin."],
  fullText: "Hi, this is Kevin from the phone company.",
  verdict: "stop",
  reasons: [{ quote: "read me the code", why: "That code unlocks your account." }],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

const SIZES = [
  { width: 320, height: 568, textStep: 0, name: "320x568-100" },
  { width: 320, height: 568, textStep: 4, name: "320x568-200" },
  { width: 390, height: 844, textStep: 0, name: "390x844-100" },
  { width: 390, height: 844, textStep: 4, name: "390x844-200" },
  { width: 1366, height: 768, textStep: 0, name: "1366x768-100" },
] as const;

async function seedCall(page: Page, call: Record<string, unknown>) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (c) => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall(c);
  }, call);
}

async function seedHelper(page: Page) {
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(helper: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "" });
  });
}

test("the two new English lines use the designer words", () => {
  expect(en.sampleEnd.addPersonLine).toBe(LINE);
  expect(en.sampleEnd.addPersonLink).toBe(LINK);
});

test("with no helper saved, the sample call offers the line and the link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedCall(page, DEMO);
  await page.goto(`${APP}call?id=${DEMO.id}`);
  await expect(page.getByTestId("practice-bar")).toBeVisible();
  const line = page.getByTestId("sample-add-person-line");
  const link = page.getByTestId("sample-add-person");
  await expect(line).toHaveText(LINE);
  await expect(link).toHaveText(LINK);
  await expect(link).toHaveAttribute("href", /\/welcome\?mode=edit$/);

  const order = await page.evaluate(() => {
    const practice = document.querySelector('[data-testid="practice-bar"] p')!;
    const addLine = document.querySelector('[data-testid="sample-add-person-line"]')!;
    const addLink = document.querySelector('[data-testid="sample-add-person"]')!;
    const linkWords = document.createRange();
    linkWords.selectNodeContents(addLink);
    return {
      lineAfterPractice: addLine.getBoundingClientRect().top >= practice.getBoundingClientRect().bottom - 1,
      // The invisible 48px target extends beyond its words, which still sit below the explanation.
      linkAfterLine: linkWords.getBoundingClientRect().top >= addLine.getBoundingClientRect().bottom - 1,
    };
  });
  expect(order.lineAfterPractice, "line under That was a practice call.").toBe(true);
  expect(order.linkAfterLine, "link under the line").toBe(true);

  const box = await link.boundingBox();
  expect(box, "link target").toBeTruthy();
  expect(box!.height).toBeGreaterThanOrEqual(48);

  const look = await link.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      color: cs.color,
      decoration: cs.textDecorationLine,
      size: parseFloat(cs.fontSize),
      weight: cs.fontWeight,
    };
  });
  expect(look.color).toBe("rgb(31, 92, 70)");
  expect(look.decoration).toContain("underline");
  expect(look.size).toBeCloseTo(20, 0);

  const lineLook = await line.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      color: cs.color,
      size: parseFloat(cs.fontSize),
      weight: cs.fontWeight,
      family: cs.fontFamily.toLowerCase(),
    };
  });
  expect(lineLook.color).toBe("rgb(28, 27, 24)");
  expect(lineLook.size).toBeCloseTo(20, 0);
  expect(lineLook.weight).toBe("400");
  expect(lineLook.family).toContain("atkinson");

  await link.click();
  await expect(page.getByTestId("helper-form")).toBeVisible();
  await expect(page).toHaveURL(/\/\?mode=edit$/);
});

test("with a helper saved, neither the line nor the link shows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedCall(page, DEMO);
  await seedHelper(page);
  await page.goto(`${APP}call?id=${DEMO.id}`);
  await expect(page.getByTestId("practice-bar")).toBeVisible();
  await expect(page.getByTestId("sample-add-person-line")).toHaveCount(0);
  await expect(page.getByTestId("sample-add-person")).toHaveCount(0);
});

test("if the helper cannot be read, the line and the link stay hidden", async ({ page, pageErrors }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedCall(page, DEMO);
  await page.addInitScript(() => {
    const state = window as typeof window & { __helperReadFailed?: number };
    const fail = () => {
      state.__helperReadFailed = (state.__helperReadFailed ?? 0) + 1;
      throw new DOMException("Forced helper read failure", "UnknownError");
    };
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args: Parameters<IDBFactory["open"]>) {
      const req = open.apply(this, args);
      req.addEventListener("success", () => {
        const db = req.result;
        const original = db.transaction.bind(db);
        db.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
          const tx = original(storeNames, mode);
          const names = Array.isArray(storeNames) ? storeNames : [storeNames];
          if (names.includes("helper") && (mode ?? "readonly") === "readonly") {
            const store = tx.objectStore.bind(tx);
            tx.objectStore = ((name: string) => {
              const objectStore = store(name);
              if (name === "helper") objectStore.get = fail as typeof objectStore.get;
              return objectStore;
            }) as typeof tx.objectStore;
          }
          return tx;
        }) as typeof db.transaction;
      });
      return req;
    };
  });
  await page.goto(`${APP}call?id=${DEMO.id}`);
  await waitForHydration(page);
  // Issue 536: wait for the helper read to fail before checking that the saved
  // sample call opens, the line and link stay hidden, and no page error occurs.
  await expect.poll(() => page.evaluate(() =>
    (window as typeof window & { __helperReadFailed?: number }).__helperReadFailed ?? 0,
  )).toBeGreaterThan(0);
  await expect(page.getByTestId("call-title")).toHaveText(DEMO.title);
  await expect(page.getByTestId("call-title")).toBeVisible();
  await expect(page.getByTestId("sample-add-person-line")).toHaveCount(0);
  await expect(page.getByTestId("sample-add-person")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

for (const size of SIZES) {
  test(`the add-person block fits at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await seedSettings(page, { textStep: size.textStep, contrast: "normal" });
    await seedCall(page, DEMO);
    await page.goto(`${APP}call?id=${DEMO.id}`);
    const line = page.getByTestId("sample-add-person-line");
    const link = page.getByTestId("sample-add-person");
    const start = page.getByRole("button", { name: "Start a real call" });
    await expect(line).toBeVisible();
    await expect(link).toBeVisible();
    await line.scrollIntoViewIfNeeded();
    await link.scrollIntoViewIfNeeded();
    await start.scrollIntoViewIfNeeded();
    await expect(start).toBeVisible();
    expect(await midWordBreaks(page), `${size.name} no mid-word breaks`).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      `${size.name} no sideways scroll`,
    ).toBeLessThanOrEqual(0);
    const linkBox = await link.boundingBox();
    expect(linkBox!.height).toBeGreaterThanOrEqual(48);
  });
}
