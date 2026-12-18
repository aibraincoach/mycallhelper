import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { stepsFor } from "../lib/listening/fit";
import { openScripted, routeChecks, sampleReply, say, SAMPLE_LINES, SARAH } from "./listening-script";

// Slice 41 step 2d (issue 149): a problem during Be careful or STOP shows as a strip under
// the top bar (the warning keeps its card). STOP's five lines (STOP, Hang up, I hung up,
// the helper's number, False alarm) all stay on screen with the strip up.
test.use({ allowedConsoleErrors: [/status of 500|Internal Server Error/] });

const OUT = path.join(__dirname, "..", "proof", "problem-strip");

async function failChecks(page: import("@playwright/test").Page) {
  const state = { fail: false };
  await page.route("**/api/check", async (route) => {
    if (!state.fail) return route.fallback();
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false }) });
  });
  return state;
}

const CELLS = [
  { id: "320x500-100", w: 320, h: 500, step: 0, contrast: "normal" as const },
  { id: "320x545-200", w: 320, h: 545, step: 4, contrast: "normal" as const },
  { id: "360x780-200-hc", w: 360, h: 780, step: 4, contrast: "high" as const },
  { id: "390x844-100", w: 390, h: 844, step: 0, contrast: "normal" as const },
  { id: "1180x820-200", w: 1180, h: 820, step: 4, contrast: "normal" as const },
];

for (const cell of CELLS) {
  test(`STOP + the session drops: STOP fits fully; the strip is full, one row or hidden (${cell.id})`, async ({ page }) => {
    await page.setViewportSize({ width: cell.w, height: cell.h });
    await seedSettings(page, { textStep: cell.step, contrast: cell.contrast });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });

    // Checking pauses at STOP, so during STOP a problem comes from the listening session
    // (here: d, the session dropping), through the scripted source's dev-only hook.
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
    const root = page.getByTestId("listening");
    await expect(root).toHaveAttribute("data-strip", "on");
    await page.waitForTimeout(150);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await expect(root).toHaveAttribute("data-fits", "true");

    const drops = (await root.getAttribute("data-drops")) ?? "";
    const strip = page.locator('[data-variant="strip"][data-testid="problem-d"]');
    const mode = drops.includes("strip-hidden") ? "hidden" : drops.includes("strip-compact") ? "one row" : "full";
    // The strip's region is a polite status, outside the advice's live region; its name is the title.
    await expect(strip).toHaveAttribute("aria-label", "Something went wrong on our side");
    expect(await strip.evaluate((el) => el.parentElement?.getAttribute("role"))).toBe("status");
    let stripBottom = 0;
    if (mode === "hidden") {
      await expect(strip).toBeHidden();
    } else {
      await expect(strip).toBeVisible();
      await expect(strip.getByRole("button", { name: "Try again" })).toBeVisible();
      const box = (await strip.boundingBox())!;
      stripBottom = box.y + box.height;
      // One row: no taller than its Try again button (44px at 100%; the text scales) plus its bottom edge.
      if (mode === "one row") expect(box.height).toBeLessThanOrEqual((await strip.getByRole("button", { name: "Try again" }).boundingBox())!.height + (await strip.evaluate((el) => parseFloat(getComputedStyle(el).borderBottomWidth))) + 0.5);
      else await expect(strip.locator(".problem-strip-words")).toBeVisible();
    }

    const vh = cell.h;
    const where: Record<string, string> = {};
    for (const [what, loc] of [
      ["STOP", page.locator(".stop-word")],
      ["Hang up", page.locator(".stop-line").first()],
      ["I hung up", page.getByTestId("i-hung-up")],
      ["helper's number", page.getByText(SARAH.phone)],
      ["False alarm", page.getByTestId("false-alarm")],
    ] as const) {
      const box = await loc.boundingBox();
      expect(box, `${what} is drawn`).not.toBeNull();
      where[what] = `${box!.y.toFixed(1)}-${(box!.y + box!.height).toFixed(1)}`;
      expect(box!.y, `${what} is under the strip, not covered`).toBeGreaterThanOrEqual(stripBottom - 0.5);
      expect(box!.y + box!.height, `${what} is on screen`).toBeLessThanOrEqual(vh + 0.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, `stop-d-${cell.id}.json`), JSON.stringify({ cell: cell.id, strip: mode, drops, lines: where }, null, 1) + "\n");
    await page.screenshot({ path: path.join(OUT, `stop-d-${cell.id}.png`) });
  });
}

// PR 158 review (PM ruling 21:28Z): every STOP line outranks the strip, the codes line
// and the "I emailed Sarah" line too. Where the full strip would cost one of them, the
// strip is one row or hidden instead.
for (const cell of [
  { id: "390x844-200", w: 390, h: 844, step: 4 },
  { id: "360x700-150", w: 360, h: 700, step: 2 },
  { id: "390x844-150", w: 390, h: 844, step: 2 },
  { id: "320x640-150", w: 320, h: 640, step: 2 },
])
  test(`STOP + the session drops: the codes line and the email line stay; the strip gives way (${cell.id})`, async ({ page }) => {
    await page.setViewportSize({ width: cell.w, height: cell.h });
    await seedSettings(page, { textStep: cell.step, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    // The email is sent at STOP; wait for its status (the line may be one STOP itself drops).
    await expect(page.getByTestId("stop-email-status")).toBeAttached({ timeout: 10_000 });
    await page.waitForTimeout(300);
    const root = page.getByTestId("listening");
    const lines = [
      ["Don't share any codes", page.locator(".stop-codes")],
      ["the email line", page.getByTestId("stop-email-status")],
    ] as const;
    // What STOP shows with no problem (at the smallest sizes STOP itself drops the codes line).
    const shownBefore: string[] = [];
    for (const [what, loc] of lines) if (await loc.isVisible()) shownBefore.push(what);
    // The steps tried before the strip gives way (the notes hint, the hearing line and, PR 159
    // sign-off, the tighter spacing) are not STOP lines.
    const stopDrops = (d: string) => d.split(" ").filter((c) => c && !/^(strip-|drop-hearing$|drop-notes-saved$|tight-stop$)/.test(c)).join(" ");
    const dropsBefore = stopDrops((await root.getAttribute("data-drops")) ?? "");
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
    await expect(root).toHaveAttribute("data-strip", "on");
    await page.waitForTimeout(150);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    // No STOP line goes for the strip: only the notes hint, the hearing line and the spacing may go first.
    expect(stopDrops((await root.getAttribute("data-drops")) ?? "")).toBe(dropsBefore);
    for (const [what, loc] of lines) {
      if (!shownBefore.includes(what)) continue;
      await expect(loc, `${what} is still shown`).toBeVisible();
      const box = (await loc.boundingBox())!;
      expect(box.y + box.height, `${what} is on screen`).toBeLessThanOrEqual(cell.h + 0.5);
    }
    expect(shownBefore.length, "the cell shows at least one of the two lines").toBeGreaterThan(0);
    fs.mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: path.join(OUT, `stop-d-lines-${cell.id}.png`) });
  });

// 320x500 at 200%: slice 39 (issue 119) makes STOP fit here ("False alarm", the last STOP step).
// With the problem strip too, STOP still fits fully: the strip gives way (one row or hidden),
// and STOP is laid out exactly as with no problem.
test("STOP at 320x500 200%: STOP fits fully; the strip gives way and STOP is laid out as with no problem", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(150);
  const root = page.getByTestId("listening");
  const before = { drops: await root.getAttribute("data-drops"), falseAlarm: (await page.getByTestId("false-alarm").boundingBox())! };
  await expect(root).toHaveAttribute("data-fits", "true");
  expect(before.falseAlarm.y + before.falseAlarm.height, "False alarm is fully on screen").toBeLessThanOrEqual(500.5);
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
  await expect(root).toHaveAttribute("data-strip", "on");
  await page.waitForTimeout(150);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const drops = (await root.getAttribute("data-drops")) ?? "";
  expect(drops).toMatch(/strip-(compact|hidden)/);
  await expect(root).toHaveAttribute("data-fits", "true");
  expect(drops.replace(/ ?strip-(compact|hidden)/g, "").trim()).toBe(before.drops);
  const after = (await page.getByTestId("false-alarm").boundingBox())!;
  expect(Math.abs(after.y - before.falseAlarm.y)).toBeLessThanOrEqual(0.5);
  expect(after.y + after.height, "False alarm is fully on screen with the strip").toBeLessThanOrEqual(500.5);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "stop-d-320x500-200.json"), JSON.stringify({ cell: "320x500-200", strip: drops.includes("strip-hidden") ? "hidden" : "one row", drops, falseAlarm: `${after.y.toFixed(1)}-${(after.y + after.height).toFixed(1)}`, withoutProblem: `${before.falseAlarm.y.toFixed(1)}-${(before.falseAlarm.y + before.falseAlarm.height).toFixed(1)}` }, null, 1) + "\n");
  await page.screenshot({ path: path.join(OUT, "stop-d-320x500-200.png") });
});

test("the strip steps go right after the hearing line, before any STOP line (codes and email too)", () => {
  expect(stepsFor("stop", "phone", false, false, true).map((s) => s.cls)).toEqual([
    "drop-notes-saved", "drop-hearing", "tight-stop", "strip-compact", "strip-hidden", "drop-email", "drop-codes", "cap-stop-word", "small-call", "call-first-name", "short-stop-wording", "short-false-alarm",
  ]);
  expect(stepsFor("stop", "wide", false, false, true).map((s) => s.cls).slice(0, 4)).toEqual(["drop-hearing", "strip-compact", "strip-hidden", "drop-email"]);
  expect(stepsFor("stop", "phone").map((s) => s.cls)).not.toContain("strip-compact");
  expect(stepsFor("careful", "phone", false, false, true).map((s) => s.cls)).not.toContain("strip-compact");
});

test("Be careful + a failing check: the strip shows; Try again clears it and checking resumes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const log = await routeChecks(page, sampleReply);
  const checks = await failChecks(page);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES.slice(0, 2)) await say(page, line);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  checks.fail = true;
  await say(page, SAMPLE_LINES[2]);
  const strip = page.locator('[data-variant="strip"][data-testid="problem-d"]');
  await expect(strip).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("status-careful")).toBeVisible();
  await page.screenshot({ path: path.join(OUT, "careful-d-390x844-100.png") });
  checks.fail = false;
  await strip.getByRole("button", { name: "Try again" }).click();
  await expect(strip).toHaveCount(0);
  // A neutral line (the sample's next line, "install AnyDesk", is a STOP line): checking
  // resumes, a check is answered, and Be careful holds.
  const sent = log.length;
  await say(page, "Can you hear me okay?");
  await expect.poll(() => log.length, { timeout: 10_000 }).toBeGreaterThan(sent);
  await page.waitForTimeout(300);
  await expect(page.getByTestId("status-careful")).toBeVisible();
  await expect(page.locator('[data-testid^="problem-"]')).toHaveCount(0);
});

test("calm + a failing check: the calm problem card, not the strip", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  const checks = await failChecks(page);
  await openScripted(page, { helper: SARAH });
  checks.fail = true;
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-variant="strip"]')).toHaveCount(0);
});

// PR 159 sign-off (planner; PM 00:33Z): on phones 360px or less, the tighter spacing is tried
// before the strip gives way, so the strip (the only problem cue) stays fuller where spacing
// alone is enough. a6c9f4e: one row at 360x844@150, hidden at 360x700@150.
for (const cell of [
  { id: "360x844-150", w: 360, h: 844, textStep: 2, strip: "full" },
  { id: "360x700-150", w: 360, h: 700, textStep: 2, strip: "one row" },
] as const)
  test(`STOP + d, spacing before the strip: the strip stays ${cell.strip} (${cell.id})`, async ({ page }) => {
    await page.setViewportSize({ width: cell.w, height: cell.h });
    await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("stop-email-status")).toBeAttached({ timeout: 10_000 });
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
    const root = page.getByTestId("listening");
    await expect(root).toHaveAttribute("data-strip", "on");
    await page.waitForTimeout(400);
    await expect(root).toHaveAttribute("data-fits", "true");
    const drops = ((await root.getAttribute("data-drops")) ?? "").split(" ");
    expect(drops).toContain("tight-stop");
    expect(drops).not.toContain("strip-hidden");
    if (cell.strip === "full") expect(drops).not.toContain("strip-compact");
    else expect(drops).toContain("strip-compact");
    await expect(page.locator('[data-variant="strip"]')).toBeVisible();
  });
