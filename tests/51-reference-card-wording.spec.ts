import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Designer 2:56: the calm screen is the Granola notes document. On iPad/laptop the "Hang up if
// anyone asks for" list stays in the header; on phones it is one line under the title. The
// green status card is removed; the "Say this first" box and notes fill the page.

const LIST = [
  "A code sent to your phone",
  "Your password, PIN, or card number",
  "Gift cards, crypto, or a money transfer",
  "To see or control your screen",
];
const SENTENCE = "Hang up if they ask for a code, a password, a card number, gift cards, or your screen.";

test("laptop: the full list, four items, with card number", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  const card = page.getByTestId("reference-card");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("role", "group");
  await expect(card.locator(".ask-title")).toHaveText("Hang up if anyone asks for:");
  await expect(card.locator(".ask-list li")).toHaveText(LIST);
  await expect(page.getByTestId("hangup-rule")).toBeHidden();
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
  await expect(page.getByTestId("reference-card")).toBeHidden();
  await expect(page.getByTestId("recording-reminder")).toBeVisible();
  await expect(page.getByTestId("date-chip")).toBeVisible();
});
