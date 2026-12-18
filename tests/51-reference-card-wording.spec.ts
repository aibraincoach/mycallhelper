import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SARAH } from "./listening-script";

// Slice 33 (Issue 122, designer ruling): the "Hang up if anyone asks for" card names card numbers,
// in both its forms. Four items, no tip, same heading and label.

const LIST = [
  "A code sent to your phone",
  "Your password, PIN, or card number",
  "Gift cards, crypto, or a money transfer",
  "To see or control your screen",
];
const SENTENCE = "Hang up if they ask for a code, a password, a card number, gift cards, or to see your screen.";

test("the full card: the four items, with card number", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  const card = page.getByTestId("reference-card");
  // Slice 25 (issue 104): the card is named by its title through aria-labelledby.
  await expect(card).toHaveAttribute("role", "group");
  const titleId = await card.getAttribute("aria-labelledby");
  await expect(card.locator(`[id="${titleId}"]`)).toHaveText("Hang up if anyone asks for:");
  await expect(card.locator(".ask-title")).toBeVisible();
  await expect(card.locator(".ask-list li")).toHaveText(LIST);
  await expect(card.locator(".ask-list li").nth(1)).toBeVisible();
});

test("the one-sentence card: card number in the sentence", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  const sentence = page.getByTestId("reference-card").locator(".reference-phone");
  await expect(sentence).toBeVisible();
  expect((await sentence.innerText()).replace(/\s+/g, " ").trim()).toBe(SENTENCE);
  await expect(sentence.locator("b")).toHaveText("Hang up");
});
