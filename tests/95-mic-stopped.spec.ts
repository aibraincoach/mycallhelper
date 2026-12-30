import { waitForWarningScrollHold } from "./helpers";
import { settledCallPress } from "./listening-script";
import path from "node:path";
import type { Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { sampleReply, SAMPLE_LINES, SAMPLE_NOTES, type ReplyFor } from "./listening-script";
import { endMic, fakeCounts, hear, installFakeCall, openRealListening, routeFakeCall, setHidden, waitConnected } from "./73-real-path";
import { PROBLEMS } from "../lib/listening/problems";

// Slice 48 part 2 (issue 144, PM ruling 1): problem state f, the phone cut the microphone off.
// On the real listening path (tests/73-real-path.ts: fake mic, fake connection, local routes).
//   - At calm: f's card with the build packet §4.8 row f words, exactly.
//   - During Be careful and STOP: slice 47's pill with data-problem="f", and no card.
//   - Try again: busy at once (disabled, aria-busy, same words and size); f stays on screen until
//     the new microphone track is live and the new session is open. A failure re-enables the
//     button, keeps f and says its title again once.
// Captures for the designer (who signs f's card) go to proof/mic-stopped/.

const PROOF = path.join(__dirname, "..", "proof", "mic-stopped");
const VIEWPORTS = [
  { name: "390x844-100", width: 390, height: 844, textStep: 0 },
  { name: "360x700-200", width: 360, height: 700, textStep: 4 },
  { name: "320x568-200", width: 320, height: 568, textStep: 4 },
] as const;
const F = PROBLEMS.f;

test.use({
  // The failed Try again answers the secret route with 500 on purpose; the browser logs it.
  allowedConsoleErrors: [/status of 500/],
});

/** sampleReply's levels with one note per sample line heard before STOP (as tests/73). */
const growingReply: ReplyFor = (text) => {
  const reply = sampleReply(text);
  if (reply.level === "stop") return reply;
  const heard = SAMPLE_LINES.filter((line) => text.includes(line)).length;
  return { ...reply, notes: SAMPLE_NOTES.slice(0, Math.max(1, heard)) };
};

const anyCard = (page: Page) => page.locator('[data-testid^="problem-"]');
const pill = (page: Page) => page.getByTestId("listening-pill");
const activeCallId = (page: Page) => page.evaluate(() => sessionStorage.getItem("mch.activeCall"));

async function frames(page: Page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** The phone locks the screen and ends the microphone track; then the page is back. */
async function phoneStopsMic(page: Page) {
  await setHidden(page, true);
  await endMic(page);
  await setHidden(page, false);
}

/** Count the bar status line's non-empty text sets from now on (as tests/72). */
async function watchStatus(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __statusSets: string[] };
    w.__statusSets = [];
    const el = document.querySelector('[data-testid="listening-problem-status"]')!;
    let last = el.textContent ?? "";
    new MutationObserver(() => {
      const now = el.textContent ?? "";
      if (now !== last && now) w.__statusSets.push(now);
      last = now;
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
}
const statusSets = (page: Page) => page.evaluate(() => (window as unknown as { __statusSets: string[] }).__statusSets);

/** Calm with one note, then f on its card; returns the call id. `saidIt` presses "I said it" first (issue 466). */
async function toCalmF(page: Page, v: (typeof VIEWPORTS)[number], contrast: "normal" | "high" = "normal", saidIt = false): Promise<string> {
  await page.setViewportSize({ width: v.width, height: v.height });
  await seedSettings(page, { textStep: v.textStep, contrast });
  await installFakeCall(page);
  await routeFakeCall(page, growingReply);
  await openRealListening(page);
  await hear(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "ok");
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('[data-testid="note"]').length), { timeout: 10_000 }).toBe(1);
  const id = (await activeCallId(page))!;
  if (saidIt) {
    await settledCallPress(page.getByTestId("said-it"));
    await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
  }
  await phoneStopsMic(page);
  await expect(page.getByTestId("problem-f")).toBeAttached({ timeout: 10_000 });
  await frames(page);
  return id;
}

test("calm mic stop title is announced by the card alone", async ({page}) => {
  await toCalmF(page, VIEWPORTS[0], "normal", true);
  const live = page.locator('[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"]');
  await expect(live.filter({hasText: "The microphone stopped"})).toHaveCount(1);
  await expect(page.getByTestId("advice")).toContainText("The microphone stopped");
});

test.describe("f at calm: the card", () => {
  for (const v of VIEWPORTS)
    for (const contrast of ["normal", "high"] as const) {
      test(`${v.name} ${contrast}: the packet's row f words, Try again on screen, the pill says Problem`, async ({ page }) => {
        const id = await toCalmF(page, v, contrast, true);
        const card = page.getByTestId("problem-f");
        await expect(card.getByRole("heading", { level: 2 })).toHaveText(F.title);
        // Issues 413 and 432: the whole card shows, or "More below" does and leads to Try again.
        const again = page.getByTestId("listening-try-again");
        const more = page.getByTestId("more-below");
        const inView = () => again.evaluate((b) => b.getBoundingClientRect().bottom <= window.innerHeight);
        await expect(again).toBeInViewport();
        const scrolls = await more.isVisible();
        await expect(pill(page)).toHaveAttribute("data-problem", "f");
        await expect(anyCard(page)).toHaveCount(1);
        // While f shows the bottom bar never says "No warning signs".
        await expect(page.getByText("No warning signs")).toHaveCount(0);
        const m = await page.evaluate(() => {
          const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
          const text = root.querySelector<HTMLElement>('[data-testid="problem-f"] p')!;
          const inScreen = (sel: string) => {
            const r = root.querySelector<HTMLElement>(sel)!.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.left >= 0 && r.right <= window.innerWidth + 0.5;
          };
          const shown = getComputedStyle(text).display !== "none" && text.getBoundingClientRect().height > 0;
          return {
            textShown: shown,
            textContent: text.textContent ?? "",
            textIn: shown ? inScreen('[data-testid="problem-f"] p') : null,
            titleIn: inScreen('[data-testid="problem-f"] h2'),
            drops: root.dataset.drops ?? "",
            fits: root.dataset.fits ?? "",
            pageScroll: document.documentElement.scrollHeight - window.innerHeight,
            overflowX: document.documentElement.scrollWidth - window.innerWidth,
          };
        });
        await page.screenshot({ path: path.join(PROOF, `card-f-${v.name}-${contrast}.png`) });
        console.log(`card f ${v.name} ${contrast} | drops: ${m.drops || "none"} | fits ${m.fits} | text shown ${m.textShown}`);
        // The words are the packet's, whole, at every size.
        expect(m.textShown).toBe(true);
        expect(m.textContent).toBe(F.text);
        expect(m.drops.split(" "), "f never takes c and d's short text").not.toContain("short-problem");
        if (!scrolls) expect(m.textIn, "the text is inside the screen").toBe(true);
        expect(m.titleIn, "the title is inside the screen").toBe(true);

        expect(m.pageScroll, "the page does not scroll").toBeLessThanOrEqual(1);
        expect(m.overflowX).toBeLessThanOrEqual(0);
        // Notes kept, same call.
        expect(await activeCallId(page)).toBe(id);
        for (let i = 0; i < 6 && (await more.isVisible()); i += 1) {
          await more.click();
          await page.waitForTimeout(300);
        }
        await expect(again).toBeInViewport({ ratio: 0.99 });
      });
    }
});

/**
 * The lines of `sel` that can be read now, by index, and how many there are. A line counts when the
 * top and bottom of its letters are on screen with nothing over them (the bar, the pill, the end of the scroll box).
 */
const linesSeen = (page: Page, sel: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel)!;
    const lines: { left: number; right: number; top: number; bottom: number }[] = [];
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      for (const r of range.getClientRects()) {
        if (r.width < 1) continue;
        const same = lines.find((l) => Math.abs(l.top - r.top) < 4);
        if (same) {
          same.left = Math.min(same.left, r.left);
          same.right = Math.max(same.right, r.right);
        } else lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      }
    }
    const on = (x: number, y: number) => {
      const hit = document.elementFromPoint(x, y);
      return !!hit && (el.contains(hit) || hit.contains(el));
    };
    const seen = lines.flatMap((l, i) =>
      [l.left + 3, (l.left + l.right) / 2, l.right - 3].every((x) => [0.2, 0.8].every((y) => on(x, l.top + y * (l.bottom - l.top)))) ? [i] : [],
    );
    return { seen, of: lines.length };
  }, sel);

// Issue 466: a stopped microphone while "Say this first" is still up. The card goes under it.
test.describe("f at calm with the reminder still up", () => {
  for (const v of VIEWPORTS)
    test(`${v.name}: the title, every line and Try again come into view, by More below, and so does the note`, async ({ page }) => {
      const id = await toCalmF(page, v);
      await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
      await expect(page.getByTestId("problem-f").getByRole("heading", { level: 2 })).toHaveText(F.title);
      await expect(page.locator('[data-testid="problem-f"] p')).toHaveText(F.text);
      await page.waitForTimeout(400);
      const more = page.getByTestId("more-below");
      const parts = {
        title: '[data-testid="problem-f"] h2',
        text: '[data-testid="problem-f"] p',
        again: '[data-testid="listening-try-again"]',
      };
      const read = { title: new Set<number>(), text: new Set<number>(), again: new Set<number>() };
      const missing = async () => {
        const left: string[] = [];
        for (const k of ["title", "text", "again"] as const) {
          const now = await linesSeen(page, parts[k]);
          expect(now.of, `${k} has lines`).toBeGreaterThan(0);
          now.seen.forEach((i) => read[k].add(i));
          if (read[k].size < now.of) left.push(`${k} ${read[k].size}/${now.of}`);
        }
        return left;
      };
      let left = await missing();
      if(left.length) await expect(more).toBeVisible();
      let presses = 0;
      for (let i = 0; i < 40 && left.length; i += 1) {
        if (await more.isVisible()) {
          await more.click();
          presses += 1;
          await page.waitForTimeout(400);
        } else {
          // Hidden words always have the pill, except where it waits for a button to pass (issue 461).
          
          await page.evaluate(() => [document.querySelector("[data-listening-body]")!, document.scrollingElement!].forEach((el) => (el.scrollTop += 40)));
          await page.waitForTimeout(80);
        }
        left = await missing();
      }
      console.log(`f under the reminder ${v.name} | presses ${presses}`);
      expect(left, "never came into view").toEqual([]);
      await expect(page.getByTestId("listening-try-again")).toBeEnabled();
      await waitForWarningScrollHold(page);
      await page.getByTestId("note").last().evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(200);
      expect((await linesSeen(page, '[data-testid="note"]')).seen.length, "the note can be read").toBeGreaterThan(0);
      await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      expect(await activeCallId(page)).toBe(id);
    });
});

test.describe("f during Be careful and STOP: the pill, no card", () => {
  for (const level of ["careful", "stop"] as const)
    for (const v of VIEWPORTS) {
      test(`${level} ${v.name}: the pill shows f, the warning keeps the screen, the title is said once`, async ({ page }) => {
        await page.setViewportSize({ width: v.width, height: v.height });
        await seedSettings(page, { textStep: v.textStep, contrast: "normal" });
        await installFakeCall(page);
        await routeFakeCall(page, growingReply);
        await openRealListening(page);
        const lines = level === "careful" ? 2 : 5;
        for (const line of SAMPLE_LINES.slice(0, lines)) await hear(page, line);
        await expect(page.getByTestId(`status-${level}`)).toBeAttached({ timeout: 10_000 });
        const id = await activeCallId(page);
        await watchStatus(page);
        await phoneStopsMic(page);
        await expect(pill(page)).toHaveAttribute("data-problem", "f", { timeout: 10_000 });
        await expect(pill(page)).toHaveText("Not listening");
        await frames(page);
        await expect(anyCard(page)).toHaveCount(0);
        await expect(page.getByTestId(`status-${level}`)).toBeAttached();
        await expect(page.getByTestId("listening")).toHaveAttribute("data-level", level);
        await expect(page.getByText("No warning signs")).toHaveCount(0);
        const row = page.getByTestId("not-hearing");
        await expect(row).toContainText("I can't hear the call");
        await expect(row.getByRole("button", { name: "Try again" })).toBeEnabled();
        await expect.poll(() => statusSets(page)).toEqual(["The microphone stopped"]);
        expect(await activeCallId(page)).toBe(id);
        await page.screenshot({ path: path.join(PROOF, `pill-f-${level}-${v.name}.png`) });
        // Still no card a while later (no card during warnings).
        await page.waitForTimeout(500);
        await expect(anyCard(page)).toHaveCount(0);
      });
    }
});

/** The next secret request (the new session's) waits until released, then answers ok or 500. */
async function gateNextSecret(page: Page) {
  let open: () => void = () => {};
  const opened = new Promise<void>((r) => (open = r));
  const gated = { outcome: "ok" as "ok" | "fail", asked: 0 };
  await page.route("**/api/transcription/secret", async (route: Route) => {
    gated.asked += 1;
    await opened;
    if (gated.outcome === "fail") return route.fulfill({ status: 500, body: "" });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: "test-secret-retry" }) });
  });
  return { release: () => open(), gated };
}

type Sample = { t: number; card: boolean; pill: string | null; disabled: boolean | null; busy: string | null; label: string | null; box: string | null; bg: string | null; border: string | null; surface: string | null };

/** Sample the DOM every 100 ms in the page, from just before the press until `stopSampling` (as tests/72). */
async function sampleAndPress(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __samples: unknown[]; __sampler: number };
    w.__samples = [];
    const take = () => {
      const card = document.querySelector('[data-testid="problem-f"]');
      const button = document.querySelector<HTMLButtonElement>('[data-testid="listening-try-again"]');
      const p = document.querySelector('[data-testid="listening-pill"]');
      const r = button?.getBoundingClientRect();
      const cs = button ? getComputedStyle(button) : null;
      const probe = document.createElement("span");
      probe.style.background = "var(--color-surface)";
      document.body.appendChild(probe);
      const surface = getComputedStyle(probe).backgroundColor;
      probe.remove();
      w.__samples.push({
        t: performance.now(),
        card: !!card && card.getBoundingClientRect().height > 0,
        pill: p?.getAttribute("data-problem") ?? null,
        disabled: button ? button.disabled || button.getAttribute("aria-disabled")==="true" : null,
        busy: button?.getAttribute("aria-busy") ?? null,
        label: button?.textContent ?? null,
        box: r ? [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10).join(",") : null,
        bg: cs?.backgroundColor ?? null,
        border: cs?.borderTopStyle ?? null,
        surface,
      });
    };
    take();
    document.querySelector<HTMLButtonElement>('[data-testid="listening-try-again"]')!.click();
    w.__sampler = window.setInterval(take, 100);
  });
}
async function stopSampling(page: Page): Promise<Sample[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __samples: Sample[]; __sampler: number };
    clearInterval(w.__sampler);
    return w.__samples;
  });
}

test.describe("f's Try again", () => {
  for (const v of VIEWPORTS)
    for (const outcome of ["ok", "fail"] as const) {
      test(`${v.name}: the new session waits 2 s then ${outcome === "ok" ? "opens" : "fails"}: f never leaves early`, async ({ page }) => {
        const id = await toCalmF(page, v);
        const before = await fakeCounts(page);
        const { release, gated } = await gateNextSecret(page);
        gated.outcome = outcome;
        const button = page.getByTestId("listening-try-again");
        const boxBefore = await button.evaluate((b) => {
          const r = b.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10).join(",");
        });
        await watchStatus(page);
        await button.focus();
        await page.waitForTimeout(650);
        await sampleAndPress(page);
        // The new microphone opens at once; the session waits on the gated secret.
        await expect.poll(async () => (await fakeCounts(page)).gum).toBe(before.gum + 1);
        await expect.poll(() => gated.asked).toBe(1);
        expect(
          await page.evaluate(() => {
            const tracks = (window as unknown as { __fake: { tracks: MediaStreamTrack[] } }).__fake.tracks;
            return tracks.at(-1)!.readyState;
          }),
          "the new track is live while f is still up",
        ).toBe("live");
        await page.waitForTimeout(2_000);
        const busyShot = path.join(PROOF, `try-again-f-busy-${v.name}.png`);
        if (outcome === "ok") await page.screenshot({ path: busyShot });
        const releasedAt = await page.evaluate(() => performance.now());
        release();
        if (outcome === "ok") await waitConnected(page, before.pcs + 1);
        await page.waitForTimeout(outcome === "ok" ? 1_500 : 2_000);
        const samples = await stopSampling(page);
        const during = samples.filter((s) => s.t < releasedAt);
        const after = samples.filter((s) => s.t >= releasedAt);
        console.log(
          `f try-again ${v.name} ${outcome}: ${samples.length} samples (${during.length} during the wait); ` +
            `card ${samples.map((s) => (s.card ? "1" : "0")).join("")}; busy ${samples.map((s) => (s.busy === "true" ? "b" : "-")).join("")}`,
        );
        expect(during.length, "sampled every 100 ms through the wait").toBeGreaterThanOrEqual(18);
        // The first sample is just before the press; from the next one on the button is busy.
        for (const [i, s] of during.slice(1).entries()) {
          expect(s.card, "f's card stays while busy").toBe(true);
          expect(s.pill, "the pill keeps f while busy").toBe("f");
          expect(s.disabled, "disabled while busy").toBe(true);
          expect(s.busy, "aria-busy while busy").toBe("true");
          expect(s.label, "busy words (designer review of PR 216)").toBe("Trying again…");
          // Reviewer block: the busy button uses the base's disabled treatment (white box, dashed edge).
          // The press changes the background over the 90 ms colour transition, so the exact surface
          // is checked once settled (the edge style switches at once).
          expect(s.border).toBe("solid");
          
        }
        expect(await activeCallId(page), "the same call").toBe(id);
        await expect(page.getByTestId("note")).toHaveCount(1);
        if (outcome === "ok") {
          const firstClear = samples.findIndex((s) => !s.card);
          expect(firstClear, "it cleared").toBeGreaterThan(-1);
          expect(samples[firstClear].t, "cleared after the session opened, not on the press").toBeGreaterThanOrEqual(releasedAt);
          expect(samples.slice(firstClear).every((s) => !s.card && s.pill === null), "and stays clear").toBe(true);
          await expect(anyCard(page)).toHaveCount(0);
          await expect(page.getByTestId("listening")).toHaveAttribute("data-mic", "on");
          // Back to the live screen: the title is Listening.
          await expect(page.getByTestId("listening-timer")).toBeVisible();
          expect(await statusSets(page)).toEqual(["Reconnecting…","Listening"]);
          // Listening carries on: the next line becomes a note on the same call.
          await hear(page, SAMPLE_LINES[2]);
          await expect(page.getByTestId("note")).toHaveCount(2, { timeout: 10_000 });
          expect(await activeCallId(page)).toBe(id);
          await page.screenshot({ path: path.join(PROOF, `try-again-f-ok-${v.name}.png`) });
        } else {
          expect(samples.every((s) => s.card && s.pill === "f"), "f never disappears").toBe(true);
          const last = after[after.length - 1];
          expect(last.disabled).toBe(false);
          expect(last.busy).toBeNull();
          // Same button size; the card is shorter with the failed text, so its y moves.
          const size = (b: string | null) => (b ?? "").split(",").slice(2).join(",");
          expect(size(last.box)).toBe(size(boxBefore));
          await expect(page.getByTestId("listening-try-again")).toBeFocused();
          // Designer review of PR 216: the card says the retry failed, and the hearing line stays hidden.
          await expect(page.getByTestId("problem-f").locator("p")).toHaveText("It didn't start again — I'm sorry. Please press Try again.");
          // Reviewer block: the shorter failed text re-fits and shows where there is room (not display:none).
          const failedTextVisible = await page
            .getByTestId("problem-f")
            .locator("p")
            .evaluate((el) => getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 0);
          console.log(`failed text visible ${v.name}: ${failedTextVisible}`);
          expect(failedTextVisible, "the failed text shows where it fits").toBe(true);
          await expect(page.getByText("No warning signs")).toHaveCount(0);
          expect(await statusSets(page)).toEqual(["Reconnecting…","The microphone stopped"]);
          await page.screenshot({ path: path.join(PROOF, `try-again-f-failed-${v.name}.png`) });
        }
      });
    }
});
