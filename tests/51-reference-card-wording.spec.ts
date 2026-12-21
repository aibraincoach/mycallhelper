import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Designer 2:56: the calm screen is the Granola notes document. On iPad/laptop the "Hang up if
// anyone asks for" list stays in the header; on phones it is one line under the title. The
// green status card is removed; the "Say this first" box and notes fill the page.

const SENTENCE = "Hang up if they ask for a code, a password, a card number, gift cards, or your screen.";

test("laptop: the same one line under the title, 17px muted, with card number (issue 282)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  const rule = page.getByTestId("hangup-rule");
  await expect(rule).toBeVisible();
  expect((await rule.innerText()).replace(/\s+/g, " ").trim()).toBe(SENTENCE);
  const style = await rule.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { size: cs.fontSize, color: cs.color };
  });
  expect(style.size).toBe("17px");
  expect(style.color).toBe("rgb(74, 75, 70)");
  // The 4-bullet list is gone on every size.
  await expect(page.getByTestId("reference-card")).toHaveCount(0);
  await expect(page.locator(".ask-list")).toHaveCount(0);
  await expect(page.getByTestId("status-ok")).toHaveCount(0);
});

test("phone: one line under the title, with card number", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  const rule = page.getByTestId("hangup-rule");
  await expect(rule).toBeVisible();
  expect((await rule.innerText()).replace(/\s+/g, " ").trim()).toBe(SENTENCE);
  await expect(page.getByTestId("reference-card")).toHaveCount(0);
  await expect(page.getByTestId("recording-reminder")).toBeVisible();
  // V3 item 2: the date chip and Notes chip are gone during a call.
  await expect(page.getByTestId("date-chip")).toHaveCount(0);
  await expect(page.getByTestId("notes-chip")).toHaveCount(0);
});
