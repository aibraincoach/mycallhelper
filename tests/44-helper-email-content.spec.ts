import * as fs from "node:fs";
import { expect, test } from "./fixtures";
import { APP } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { composeHelperEmail } from "../lib/server/helper-email/compose";

// Slice 18 (#73, #74): what the helper email says. No real email: the route is stubbed.
const PROOF = process.env.EMAIL_PROOF_DIR; // e.g. proof/helper-email/before

test("STOP: the posted email carries the STOP outcome and the in-call reasons", async ({ page }) => {
  const posted: Record<string, unknown>[] = [];
  await routeChecks(page, sampleReply);
  await page.route("**/api/helper-email", async (route) => {
    posted.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await openScripted(page, { helper: { ...SARAH, email: "delivered@resend.dev" } });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => posted.length, { timeout: 10_000 }).toBe(1);
  // V4 STOP card: the why line starts with the model's reason and adds the board's
  // "Your notes are still below." sentence.
  const whyOnScreen = (await page.getByTestId("stop-why").textContent()) ?? "";
  const body = posted[0] as { call: { verdict: "ok" | "careful" | "stop"; reasons: { quote: string; why: string }[]; startTime: string }; timeZone?: string; helper: { name: string } };
  // Compose the email exactly as the server would.
  const composed = composeHelperEmail({
    trigger: "stop",
    startTime: body.call.startTime,
    verdict: body.call.verdict,
    reasons: body.call.reasons,
    timeZone: body.timeZone,
  });
  if (PROOF) {
    fs.mkdirSync(PROOF, { recursive: true });
    fs.writeFileSync(`${PROOF}/stop-posted-body.json`, JSON.stringify({ ...body, helper: { ...body.helper, email: "(test address)" } }, null, 2));
    fs.writeFileSync(`${PROOF}/stop-email.txt`, `Subject: ${composed.subject}\n\n${composed.text}\n`);
    fs.writeFileSync(`${PROOF}/stop-why-on-screen.txt`, `${whyOnScreen}\n`);
  }
  expect(body.call.verdict).toBe("stop");
  expect(whyOnScreen.startsWith(body.call.reasons[0]?.why ?? "\u0000"), "the posted reason is the why shown on the card").toBe(true);
  expect(typeof body.timeZone).toBe("string");
  expect(composed.subject).not.toContain("Sarah");
});

test("demo (sample) calls still send nothing at STOP", async ({ page }) => {
  let posted = 0;
  await routeChecks(page, sampleReply);
  await page.route("**/api/helper-email", (r) => {
    posted += 1;
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await openScripted(page, { helper: { ...SARAH, email: "delivered@resend.dev" } });
  await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
  await page.getByTestId("listening-pill").waitFor();
  await page.waitForFunction(() => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript);
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1500);
  expect(posted).toBe(0);
});
