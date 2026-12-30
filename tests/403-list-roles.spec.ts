import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";

/** The markerless lists for which Safari needs an explicit list role. */
async function expectRealLists(page: Page, minimum: number) {
  const lists = await page.locator("ul, ol").evaluateAll((elements) =>
    elements
      .filter((el) => !el.closest('[aria-hidden="true"], [hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).listStyleType === "none")
      .map((el) => ({
        name: el.className || el.getAttribute("data-testid"),
        role: el.getAttribute("role"),
        children: Array.from(el.children, (child) => child.tagName),
      })),
  );
  expect(lists.length).toBeGreaterThanOrEqual(minimum);
  for (const list of lists) {
    expect(list.role, String(list.name)).toBe("list");
    expect(list.children.length, String(list.name)).toBeGreaterThan(0);
    expect(list.children.every((child) => child === "LI"), String(list.name)).toBe(true);
  }
}

test("403 public front page, welcome and Help preserve their real markerless lists", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(APP);
  await expect(page.getByTestId("front-page")).toBeVisible();
  await expectRealLists(page, 2);
  expect(await page.getByRole("list").count()).toBeGreaterThanOrEqual(3);
  // The illustration is hidden from assistive technology, so its decorative
  // mock notes do not need an explicit accessibility role.
  await expect(page.getByTestId("front-example").getByRole("list")).toBeVisible();

  await page.goto(`${APP}welcome`);
  await expect(page.getByTestId("front-page")).toBeVisible();
  await expectRealLists(page, 2);
  expect(await page.getByRole("list").count()).toBeGreaterThanOrEqual(3);
  await page.goto(`${APP}help`);
  await expect(page.getByTestId("help-accordion")).toBeVisible();
});

test("403 demo start exposes its three ticks as a list", async ({ page }) => {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    window.AudioContext = class extends Orig {
      constructor(options?: AudioContextOptions) {
        super(options);
        void super.suspend();
      }
      get state(): AudioContextState { return "suspended"; }
      resume(): Promise<void> { return new Promise(() => {}); }
    } as typeof AudioContext;
  });
  await page.goto(`${APP}demo`);
  await expect(page.getByTestId("demo-start-screen")).toBeVisible();
  await expectRealLists(page, 1);
});

test("403 My calls steps, saved call rows, todos and Everything said are lists", async ({ page }) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await expect(page.getByTestId("call-list-empty")).toBeVisible();
  await expectRealLists(page, 1);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(call: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall({
      id: "403-lists",
      startTime: new Date().toISOString(),
      length: 60,
      title: "List test",
      about: ["The call was about an account."],
      notes: ["The caller requested a code."],
      fullText: "Please read me your code.",
      verdict: "stop",
      reasons: [{ quote: "read me your code", why: "Keep codes private." }],
      todoStates: { "Call the bank": false },
      falseAlarm: false,
      hungUp: true,
    });
  });
  await page.reload();
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await expectRealLists(page, 1);
  await page.setViewportSize({width:390,height:844});
  await page.getByTestId("call-row").click();
  await expect(page.getByTestId("call-summary")).toBeVisible();
  await expectRealLists(page, 1);
  await page.getByRole("button", { name: "Everything said" }).click();
  await expect(page.getByTestId("transcript-rows")).toBeVisible();
  await expectRealLists(page, 1);
});

test("403 live notes and transcript expose list semantics", async ({ page }) => {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: null });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note-list")).toBeVisible();
  await expectRealLists(page, 1);
  const notes = page.getByTestId("note-list");
  await expect(notes).toHaveAttribute("role", "list");
});
