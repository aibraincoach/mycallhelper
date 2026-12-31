import type { Page } from "@playwright/test";

// Slice 07 wave A: npm test must never make a paid call. Every listening test
// blocks OpenAI outright and fails (or aborts) our secret route.
export async function noPaidCalls(page: Page, secret: "fail" | "never" = "fail"): Promise<void> {
  await page.route("https://api.openai.com/**", (route) => route.abort());
  await page.route("**/api/transcription/secret", route=>route.abort());
  await page.route("**/api/transcription/start", (route) =>
    secret === "fail" ? route.fulfill({ status: 502, body: "" }) : route.abort(),
  );
}

export const FAKE_DEVICE = "--use-fake-device-for-media-stream";
export const FAKE_UI_ALLOW = "--use-fake-ui-for-media-stream";
export const FAKE_UI_DENY = "--use-fake-ui-for-media-stream=deny";
