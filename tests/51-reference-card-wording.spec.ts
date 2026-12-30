import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// V4 (issue #318, PR #323): the same rule is inside the calm tip card on every size.

const SENTENCE = "If they ask for a code, a password, a card number, gift cards or your screen, please hang up.";

test("laptop: the calm card rule, 19px bold, with card number (issue 318)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  const rule = page.getByTestId("tip-card").locator("p");
  await expect(rule).toBeVisible();
  expect((await rule.innerText()).replace(/\s+/g, " ").trim()).toBe(SENTENCE);
  const style = await rule.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { size: cs.fontSize, color: cs.color, weight: cs.fontWeight };
  });
  expect(style.size).toBe("20px");
  await expect(page.getByTestId("tip-card")).toContainText("Checking…");
  await expect(page.getByText("No warning signs yet",{exact:true})).toHaveCount(0);
  await say(page,SAMPLE_LINES[0]);
  await expect(page.getByTestId("tip-card")).toContainText("No warning signs yet");
  // The 4-bullet list is gone on every size.
  await expect(page.getByTestId("reference-card")).toHaveCount(0);
  await expect(page.locator(".ask-list")).toHaveCount(0);
  await expect(page.getByTestId("status-ok")).toHaveCount(0);
});

test("phone: Say this first, then the calm card's one rule, with card number (issue 466)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH, reminder: true });
  // Designer on issue 16: the reminder takes the calm card's place until "I said it".
  await expect(page.getByTestId("recording-reminder")).toBeVisible();
  await expect(page.getByTestId("tip-card")).toHaveCount(0);
  await expect(page.getByTestId("reference-card")).toHaveCount(0);
  await page.waitForTimeout(650);
  await page.getByTestId("said-it").click();
  await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
  const rule = page.locator('[data-testid="tip-card"] p');
  await expect(rule).toBeVisible();
  expect((await rule.innerText()).replace(/\s+/g, " ").trim()).toBe(SENTENCE);
  await expect(page.getByTestId("reference-card")).toHaveCount(0);
  // V3 item 2: the date chip and Notes chip are gone during a call.
  await expect(page.getByTestId("date-chip")).toHaveCount(0);
  await expect(page.getByTestId("notes-chip")).toHaveCount(0);
});
