import { expect, test } from "./fixtures";
import { splitFirstName } from "../lib/listening/first-name";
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
  // Slice 63 (issue 119): a title keeps its next word on the first-word step.
  { key: "dr", name: "Dr. Anne-Marie Fitzgerald-Wolfe" },
] as const;
const SIZES = [
  { key: "360x700", width: 360, height: 700 },
  { key: "360x640", width: 360, height: 640 },
  { key: "320x568", width: 320, height: 568 },
  // Slice 63 (issue 119): the smallest phone.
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
          await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
          // The emailed line arrives after STOP; wait for it so the fit runs with it.
          await expect(page.getByTestId("stop-email-status")).toHaveCount(1, { timeout: 10_000 });
          await page.waitForTimeout(700);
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
            const card = root.querySelector<HTMLElement>('[data-testid="status-stop"]')!;
            const cr = card.getBoundingClientRect();
            const cardBox = { left: cr.left, right: cr.right, top: cr.top, bottom: cr.bottom };
            return {
              vw: window.innerWidth,
              vh: window.innerHeight,
              box,
              cardBox,
              drops: root.dataset.drops ?? "",
              fits: root.dataset.fits ?? "",
              // V4-4: STOP word, Hang up now., false alarm and the emailed line live in the red
              // card; I hung up and Call <name> live in the fixed bottom bar.
              five: {
                STOP: where(root.querySelector(".v4-stop-word")),
                "Hang up": where(root.querySelector(".v4-stop-hangup")),
                "This is a false alarm": where(root.querySelector('[data-testid="false-alarm"]')),
              } as Record<string, { left: number; right: number; top: number; bottom: number } | null>,
              bar: {
                "I hung up": where(root.querySelector('[data-testid="i-hung-up"]')),
                "Call helper": where(root.querySelector('[data-testid="stop-call"]')),
              } as Record<string, { left: number; right: number; top: number; bottom: number } | null>,
              email: where(root.querySelector('[data-testid="stop-email-status"]')),
              emailText: root.querySelector('[data-testid="stop-email-status"]')?.textContent ?? "",
              emailCut: (() => {
                const e = root.querySelector<HTMLElement>('[data-testid="stop-email-status"]');
                return e && e.clientWidth > 0 ? e.scrollWidth - e.clientWidth : 0;
              })(),
              callText: (root.querySelector('[data-testid="stop-call"]') as HTMLElement | null)?.innerText ?? "",
            };
          });
          await page.screenshot({ path: proofPath(`07c-matrix/long/${id}.png`) });

          const failures: string[] = [];
          // V4: at 175%+ the card may grow and the call body scrolls, so card elements may sit
          // below the fold; they must still be inside the card and reachable by scroll.
          const scrollOk = step.textStep >= 2 || size.height <= 720;
          for (const [what, r] of Object.entries(m.five)) {
            if (!r) failures.push(`${what} not shown`);
            else if (r.right > m.vw + 0.5 || r.left < -0.5 || (!scrollOk && (r.bottom > m.vh + 0.5 || r.top < -0.5)))
              failures.push(`${what} off the screen (bottom ${Math.round(r.bottom)} of ${m.vh}, right ${Math.round(r.right)} of ${m.vw})`);
            else if (r.bottom > m.cardBox.bottom + 0.5 || r.right > m.cardBox.right + 0.5 || r.left < m.cardBox.left - 0.5)
              failures.push(`${what} cut off by the red card (bottom ${Math.round(r.bottom)} of ${Math.round(m.cardBox.bottom)}, right ${Math.round(r.right)} of ${Math.round(m.cardBox.right)})`);
          }
          for (const [what, r] of Object.entries(m.bar)) {
            if (!r) failures.push(`${what} not shown in the bottom bar`);
            else if (r.bottom > m.vh + 0.5 || r.right > m.vw + 0.5 || r.top < -0.5 || r.left < -0.5)
              failures.push(`${what} off the screen (bottom ${Math.round(r.bottom)} of ${m.vh}, right ${Math.round(r.right)} of ${m.vw})`);
          }
          if (m.email && (m.email.right > m.cardBox.right + 0.5 || m.email.left < m.cardBox.left - 0.5))
            failures.push(`emailed line sticks out of the red card by ${Math.round(m.email.right - m.cardBox.right)}px ("${m.emailText}")`);
          if (m.email && m.emailCut > 1) failures.push(`emailed line cut off at the side by ${m.emailCut}px ("${m.emailText}")`);
          // Issue 413: it is never dropped. Two lines at most at 100%; larger text may take more, and scrolls.
          if (!m.email) failures.push("emailed line not shown");
          else if (step.textStep === 0 && m.email.bottom - m.email.top > 2 * 18 * 1.3 + 1) failures.push(`emailed line takes more than two lines (${Math.round(m.email.bottom - m.email.top)}px)`);
          if (m.email && !m.emailText.includes(who.name)) failures.push(`emailed line shortened the name: "${m.emailText}"`);
          // Slice 63 (issue 119): a leading title keeps its next word ("Dr. Anne-Marie").
          const { first } = splitFirstName(who.name);
          if (!m.callText.includes(first)) failures.push(`call line lost the name: "${m.callText}"`);
          if (m.fits === "false" && !scrollOk) failures.push(`still overflows after every drop step (${m.drops})`);
          writeProofText(
            `07c-matrix/long/${id}.txt`,
            `${id}: ${failures.length ? "FAIL" : "ok"}; drops "${m.drops}"; call "${m.callText.replace(/\s+/g, " ")}"; email ${m.email ? "shown" : "dropped"}` +
              (failures.length ? `\n  ${failures.join("\n  ")}` : ""),
          );
          expect(failures, id).toEqual([]);
        });
      }

// V4-4: the STOP bar's I hung up button carries the app's own focus ring from the keyboard.
test("the I hung up button shows the app's focus ring from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: "Sarah", email: "helper@example.com", phone: PHONE } });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  const button = page.getByTestId("i-hung-up");
  await expect(button).toBeVisible();
  await button.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  const ring = await button.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { have: { width: cs.outlineWidth, style: cs.outlineStyle, offset: cs.outlineOffset }, visible: el.matches(":focus-visible") };
  });
  expect(ring.visible).toBe(true);
  expect(ring.have.style).toBe("solid");
  expect(ring.have.width).toBe(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--focus-ring-width").trim()));
  expect(ring.have.offset).toBe(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--focus-ring-offset").trim()));
});

// V4-4: the bar's Call button shows the first name only ("Call Christopher"); the long name
// never pushes the card or the bar off the screen.
test("V4 STOP bar: Call shows the first name; STOP, Hang up now., I hung up and the false alarm show", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 530 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: "Christopher Johnson", email: "helper@example.com", phone: PHONE } });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-email-status")).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(700);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect((await page.getByTestId("stop-call").innerText()).replace(/\s+/g, " ").trim()).toBe("Call Christopher");
  await page.screenshot({ path: proofPath("07c-matrix/long/stop-christopher-320x530-200-off.png") });
  const vh = 530;
  for (const loc of [page.locator(".v4-stop-word"), page.locator(".v4-stop-hangup").first(), page.getByTestId("i-hung-up"), page.getByTestId("stop-call")]) {
    const box = (await loc.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(vh + 0.5);
  }
  // The false alarm link stays reachable: on screen, or by scrolling the call body.
  const fa = page.getByTestId("false-alarm");
  await fa.scrollIntoViewIfNeeded();
  const box = (await fa.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(vh + 0.5);
});

// Slice 63 (issue 119; PM ruling for PR 159): where STOP still does not fit after every step,
// it scrolls, and "This is a false alarm" stays reachable by scroll and keyboard (never hidden
// or dropped). No tested size needs it, so it is proven on a screen far too small for STOP:
// 320x380 at 200%.
test("V4 STOP on a tiny screen scrolls: This is a false alarm is reachable by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 380 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: { name: "Maximiliana-Bartholomea", email: "helper@example.com", phone: PHONE } });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(300);
  const button = page.getByTestId("false-alarm");
  await expect(button).toBeVisible();
  await expect(button).toHaveAccessibleName("This is a false alarm");
  // Keyboard: focus reaches it and scrolls it fully into view.
  await page.getByTestId("i-hung-up").focus();
  for (let i = 0; i < 8 && !(await button.evaluate((b) => b === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  const box = (await button.boundingBox())!;
  expect(box.y, "top on screen").toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, "bottom on screen").toBeLessThanOrEqual(380.5);
  // The words scroll (V4: the card may grow; nothing is clipped). Issue 413: with too little room
  // above the bar, the bar is un-pinned and the page scrolls; otherwise the call body does.
  const scrolls = await page.evaluate(() => {
    const unpinned = document.querySelector<HTMLElement>(".listening")!.dataset.barFit === "unpinned";
    const el = unpinned ? document.documentElement : document.querySelector<HTMLElement>("[data-listening-body]")!;
    return el.scrollHeight > el.clientHeight;
  });
  expect(scrolls, "the words scroll on a tiny screen").toBe(true);
});
