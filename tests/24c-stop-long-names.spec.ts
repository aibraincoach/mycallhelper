import { expect, test } from "./fixtures";
import { proofPath, seedSettings, writeProofText } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";

// Slice 26 review (PR #117, blocked at c5ade7e): STOP with long helper names.
// The five never-dropped lines (STOP, Hang up, I hung up, the helper's number,
// This is a false alarm) must be fully on the screen, inside the red panel, at
// every size; and the "I emailed ..." line must never be cut off: a long name
// wraps it to two lines at most (designer 00:39Z). The name is never shortened
// except, as the last step, the call line keeps its first word. Scripted source
// and /api/check; no paid calls.

const NAMES = [
  { key: "grandma", name: "Grandma Margaret" },
  { key: "christopher", name: "Christopher Johnson" },
  { key: "maximiliana", name: "Maximiliana-Bartholomea" },
  // Slice 39 (issue 119): a title keeps its next word on the first-word step.
  { key: "dr", name: "Dr. Anne-Marie Fitzgerald-Wolfe" },
] as const;
const SIZES = [
  { key: "360x700", width: 360, height: 700 },
  { key: "360x640", width: 360, height: 640 },
  { key: "320x568", width: 320, height: 568 },
  // Slice 39 (issue 119): the smallest phone.
  { key: "320x500", width: 320, height: 500 },
  { key: "1366x480", width: 1366, height: 480 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0 },
  { pct: 150, textStep: 2 },
  { pct: 200, textStep: 4 },
] as const;
const CONTRASTS = ["normal", "high"] as const;
const PHONE = "416-555-0123";

for (const who of NAMES)
  for (const size of SIZES)
    for (const step of STEPS)
      for (const contrast of CONTRASTS) {
        const id = `stop-${who.key}-${size.key}-${step.pct}-${contrast === "high" ? "on" : "off"}`;
        test(`long name ${id}`, async ({ page }) => {
          await page.setViewportSize({ width: size.width, height: size.height });
          await seedSettings(page, { textStep: step.textStep, contrast });
          await routeChecks(page, sampleReply);
          await openScripted(page, { helper: { name: who.name, email: "helper@example.com", phone: PHONE } });
          for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
          await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
          // The emailed line arrives after STOP; wait for it so the fit runs with it.
          await expect(page.getByTestId("stop-email-status")).toHaveCount(1, { timeout: 10_000 });
          await page.waitForTimeout(150);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

          const m = await page.evaluate(() => {
            const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
            const advice = root.querySelector<HTMLElement>("[data-advice]")!;
            const a = advice.getBoundingClientRect();
            const cs = getComputedStyle(advice);
            const box = { left: a.left + parseFloat(cs.paddingLeft), right: a.right - parseFloat(cs.paddingRight), top: a.top, bottom: a.bottom };
            const where = (el: Element | null) => {
              if (!el) return null;
              const r = el.getBoundingClientRect();
              if (r.width === 0 || r.height === 0) return null;
              return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
            };
            const callNumber = [...root.querySelectorAll(".stop-call .nowrap")][0] ?? null;
            return {
              vw: window.innerWidth,
              vh: window.innerHeight,
              box,
              drops: root.dataset.drops ?? "",
              fits: root.dataset.fits ?? "",
              five: {
                STOP: where(root.querySelector(".stop-word")),
                "Hang up": where(root.querySelector(".stop-line")),
                "I hung up": where(root.querySelector('[data-testid="i-hung-up"]')),
                "helper number": where(callNumber),
                "This is a false alarm": where(root.querySelector('[data-testid="false-alarm"]')),
              } as Record<string, { left: number; right: number; top: number; bottom: number } | null>,
              email: where(root.querySelector('[data-testid="stop-email-status"]')),
              emailText: root.querySelector('[data-testid="stop-email-status"]')?.textContent ?? "",
              emailCut: (() => {
                const e = root.querySelector<HTMLElement>('[data-testid="stop-email-status"]');
                return e && e.clientWidth > 0 ? e.scrollWidth - e.clientWidth : 0;
              })(),
              callText: (root.querySelector(".stop-call") as HTMLElement | null)?.innerText ?? "",
            };
          });
          await page.screenshot({ path: proofPath(`07c-matrix/long/${id}.png`) });

          const failures: string[] = [];
          for (const [what, r] of Object.entries(m.five)) {
            if (!r) failures.push(`${what} not shown`);
            else if (r.bottom > m.vh + 0.5 || r.right > m.vw + 0.5 || r.top < -0.5 || r.left < -0.5)
              failures.push(`${what} off the screen (bottom ${Math.round(r.bottom)} of ${m.vh}, right ${Math.round(r.right)} of ${m.vw})`);
            else if (r.bottom > m.box.bottom + 0.5 || r.right > m.box.right + 0.5)
              failures.push(`${what} cut off by the red panel (bottom ${Math.round(r.bottom)} of ${Math.round(m.box.bottom)}, right ${Math.round(r.right)} of ${Math.round(m.box.right)})`);
          }
          if (m.email && (m.email.right > m.box.right + 0.5 || m.email.left < m.box.left - 0.5))
            failures.push(`emailed line sticks out of the red panel by ${Math.round(m.email.right - m.box.right)}px ("${m.emailText}")`);
          if (m.email && m.emailCut > 1) failures.push(`emailed line cut off at the side by ${m.emailCut}px ("${m.emailText}")`);
          if (m.email && m.email.bottom - m.email.top > 2 * 18 * 1.3 + 1) failures.push(`emailed line takes more than two lines (${Math.round(m.email.bottom - m.email.top)}px)`);
          if (m.email && !m.emailText.includes(who.name)) failures.push(`emailed line shortened the name: "${m.emailText}"`);
          const first = who.name.split(" ")[0];
          if (!m.callText.includes(first)) failures.push(`call line lost the name: "${m.callText}"`);
          if (m.fits === "false") failures.push(`still overflows after every drop step (${m.drops})`);
          writeProofText(
            `07c-matrix/long/${id}.txt`,
            `${id}: ${failures.length ? "FAIL" : "ok"}; drops "${m.drops}"; call "${m.callText.replace(/\s+/g, " ")}"; email ${m.email ? "shown" : "dropped"}` +
              (failures.length ? `\n  ${failures.join("\n  ")}` : ""),
          );
          expect(failures, id).toEqual([]);
        });
      }

// Issue 118 (designer): the Notes pills carry the app's own focus ring (.button:focus-visible).
test("Notes pills show the app's focus ring from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: "Sarah", email: "helper@example.com", phone: PHONE } });
  await say(page, SAMPLE_LINES[0]);
  for (const name of ["Notes", "Everything said"]) {
    const pill = page.getByRole("tab", { name });
    await pill.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(pill).toBeFocused();
    const ring = await pill.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { have: { width: cs.outlineWidth, style: cs.outlineStyle, offset: cs.outlineOffset }, visible: el.matches(":focus-visible") };
    });
    expect(ring.visible, name).toBe(true);
    expect(ring.have.style, name).toBe("solid");
    expect(ring.have.width, name).toBe(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--focus-ring-width").trim()));
    expect(ring.have.offset, name).toBe(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--focus-ring-offset").trim()));
  }
});

// The last step (designer 00:39Z), on a screen small enough to need it: the call
// line keeps the first word of the name; the five still all show.
// Slice 39 (PM 23:44Z): with the tighter spacing first, 320x545 now keeps the full name, so
// this is proven at 320x530, the first height that still needs the first-word step.
test("last step: the call line keeps the first word of a long name", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 530 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: "Christopher Johnson", email: "helper@example.com", phone: PHONE } });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-email-status")).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(150);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const root = page.getByTestId("listening");
  await expect(root).toHaveAttribute("data-drops", /call-first-name/);
  expect((await page.getByTestId("stop-call").innerText()).replace(/\s+/g, " ").trim()).toBe("Call Christopher: 416-555-0123");
  await page.screenshot({ path: proofPath("07c-matrix/long/stop-christopher-320x530-200-off.png") });
  const vh = 530;
  for (const loc of [page.locator(".stop-word"), page.locator(".stop-line").first(), page.getByTestId("i-hung-up"), page.getByText(PHONE), page.getByTestId("false-alarm")]) {
    const box = (await loc.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(vh + 0.5);
  }
});

// Slice 39 (PM ruling 22:38Z): where STOP still does not fit after every step, it scrolls,
// and "This is a false alarm" stays reachable by scroll and keyboard (never hidden or
// dropped). No tested size needs it today (320x500 fits at 150-200%), so it is proven on a
// screen far too small for STOP: 320x380 at 200%.
test("STOP that cannot fit scrolls: This is a false alarm is reachable by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 380 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: "Maximiliana-Bartholomea", email: "helper@example.com", phone: PHONE } });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(300);
  const root = page.getByTestId("listening");
  await expect(root).toHaveAttribute("data-fits", "false");
  const button = page.getByTestId("false-alarm");
  await expect(button).toBeVisible();
  await expect(button).toHaveAccessibleName("This is a false alarm");
  // Keyboard: Tab from "I hung up" reaches it (nothing focusable between them on STOP but the
  // number's own links, if any), and focus scrolls it fully into view.
  await page.getByTestId("i-hung-up").focus();
  for (let i = 0; i < 6 && !(await button.evaluate((b) => b === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  const box = (await button.boundingBox())!;
  expect(box.y, "top on screen").toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, "bottom on screen").toBeLessThanOrEqual(380.5);
  expect(await page.locator(".advice-stop").evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
});

// PR 159 review (PM 23:44Z): on phones 360px or less at 150-200%, the tighter spacing comes
// before any STOP line goes. Cells where b748cec dropped the line and it is kept now.
for (const cell of [
  { id: "360x600-150", w: 360, h: 600, textStep: 2, kept: "codes" },
  { id: "320x610-175", w: 320, h: 610, textStep: 3, kept: "codes" },
  { id: "360x680-200", w: 360, h: 680, textStep: 4, kept: "codes" },
  { id: "360x700-200", w: 360, h: 700, textStep: 4, kept: "email" },
] as const)
  test(`spacing before STOP lines: the ${cell.kept} line is kept (${cell.id})`, async ({ page }) => {
    await page.setViewportSize({ width: cell.w, height: cell.h });
    await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: { name: "Sarah", email: "helper@example.com", phone: PHONE } });
    for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("stop-email-status")).toHaveCount(1, { timeout: 10_000 });
    await page.waitForTimeout(300);
    const root = page.getByTestId("listening");
    await expect(root).toHaveAttribute("data-fits", "true");
    const drops = ((await root.getAttribute("data-drops")) ?? "").split(" ");
    expect(drops).toContain("tight-stop");
    expect(drops).not.toContain(cell.kept === "codes" ? "drop-codes" : "drop-email");
    const line = cell.kept === "codes" ? page.locator(".stop-codes") : page.getByTestId("stop-email-status");
    await expect(line).toBeVisible();
    const box = (await line.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(cell.h + 0.5);
  });
