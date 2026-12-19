import { expect, test } from "./fixtures";
import { midWordBreaks, proofPath, seedSettings, writeProofText } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Wave C proof: the 48-config listening matrix. 4 surfaces x 100/200% x
// contrast off/on x the three states, on the live screen (scripted source and
// scripted /api/check; no paid calls). Each config must have nothing clipped,
// no mid-word breaks, the never-dropped STOP lines present, every target at
// least 44x44, and the newest note line visible wherever Notes show. Each
// config is captured for side-by-side comparison with design/mockups.

// Slice 24 (#83) R1: each surface also at packet §0's VISIBLE height (the
// browser's own bars taken off). The full-height ids are unchanged; the visible
// ones carry "-visible". R2: 175% on the phone only (packet §0 rules 5 and 8).
const SURFACES = [
  { name: "ipad-landscape", width: 1180, height: 820, visible: 740 },
  { name: "ipad-portrait", width: 820, height: 1180, visible: 1100 },
  { name: "laptop", width: 1366, height: 768, visible: 630, short: 480 },
  { name: "phone", width: 360, height: 780, visible: 700, short: 640 },
  // Slice 26 review: a 390-wide phone at its visible 664.
  { name: "phone-390", width: 390, height: 664, visible: 664 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0, phoneOnly: false },
  // Slice 26 review: 150% on phones, where the "Hang up if..." card could scroll.
  { pct: 150, textStep: 2, phoneOnly: true },
  { pct: 175, textStep: 3, phoneOnly: true },
  { pct: 200, textStep: 4, phoneOnly: false },
] as const;

/**
 * Cells that fail today, each a finding for the PM to file, marked as expected
 * failures (slice 24). Slice 26 fixed L1, L2 and P1. Key: cell id.
 */
// Slice 41 step 1 (PR 151): the new look fits phone-h640-calm-200 (issue 119's two cells), so none today.
const KNOWN_FAILURES: Record<string, string> = {};
const CONTRASTS = ["normal", "high"] as const;
const STATES = [
  // Calm: the status card may be replaced by the #16 reminder on phones at 175%+ (PM option 1).
  { name: "calm", lines: 1, testId: "advice" },
  { name: "careful", lines: 2, testId: "status-careful" },
  { name: "stop", lines: 5, testId: "status-stop" },
  // Slice 26 (#113): calm after "I said it" (the reminder gone, the status card back).
  { name: "said", lines: 1, testId: "status-ok" },
] as const;

type Measure = {
  screen: { cw: number; ch: number; sw: number; sh: number };
  advice: { ch: number; sh: number };
  /** Slice 26 (designer): nothing inside the advice may scroll inside itself. */
  innerScroll: string[];
  /** Slice 26 (designer, Issue 106): fixed sizes and the emailed line on STOP. */
  fixed: { hearing: string | null; pills: { font: string; h: number; lineH: number; out: number }[]; email: { color: string; font: string; h: number; white: string } | null };
  docOverflowX: number;
  drops: string;
  fits: string;
  smallTargets: string[];
  newestNote: { visible: number; lineHeight: number; height: number } | null;
  /** Issue 244: how many Stop listening buttons are visible (one, or none on STOP). */
  visibleStops: number;
  levelColours: { stopBg: string } | null;
  /** Slice 26: where Notes sit against Advice (wide STOP: beside it). */
  layout: { adviceTop: number; adviceRight: number; notesTop: number; notesLeft: number; notesShown: boolean };
  /** Slice 26 (R5): the reminder's colours against the surface and text tokens. */
  reminder: { bg: string; border: string; text: string; buttonBg: string; buttonBorder: string; buttonText: string; surface: string; ink: string; buttonContrast: number; buttonHeight: number; buttonRing: string } | null;
};

for (const surface of SURFACES)
  for (const height of [...new Set([surface.height, surface.visible, ...("short" in surface ? [surface.short] : [])])])
  for (const step of STEPS)
    for (const contrast of CONTRASTS)
      for (const state of STATES) {
        if (step.phoneOnly && !surface.name.startsWith("phone")) continue;
        const wide = surface.width >= 1000 && surface.width >= height;
        // Slice 26: the laptop also at 480 px visible (the boards fit from 630 down to 480).
        const tag = height === surface.visible ? "-visible" : height === surface.height ? "" : `-h${height}`;
        const id = `${surface.name}${tag}-${state.name}-${step.pct}-${contrast === "high" ? "on" : "off"}`;
        test(`matrix ${id}`, async ({ page }) => {
          if (KNOWN_FAILURES[id]) test.fail(true, KNOWN_FAILURES[id]);
          await page.setViewportSize({ width: surface.width, height });
          await seedSettings(page, { textStep: step.textStep, contrast });
          await routeChecks(page, sampleReply);
          await openScripted(page, { helper: SARAH });
          for (const line of SAMPLE_LINES.slice(0, state.lines)) await say(page, line);
          if (state.name === "said") {
            await expect(page.getByTestId("recording-reminder")).toBeVisible({ timeout: 10_000 });
            await page.getByRole("button", { name: "I said it" }).click();
            await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
          }
          await expect(page.getByTestId(state.testId)).toBeVisible({ timeout: 10_000 });
          if (state.name !== "stop") await expect(page.getByTestId("note")).toHaveCount(state.name === "careful" ? 2 : 1);
          // Let the live fit settle (it re-runs on the next frame after changes).
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

          const m: Measure = await page.evaluate(() => {
            const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
            const advice = root.querySelector<HTMLElement>("[data-advice]")!;
            const visible = (el: Element) => {
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return r.width > 0 && r.height > 0 && cs.visibility !== "hidden";
            };
            const smallTargets = [...document.querySelectorAll<HTMLElement>("button, a, [role=button]")]
              .filter(visible)
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width < 44 - 0.5 || r.height < 44 - 0.5;
              })
              .map((el) => `${(el.textContent ?? "").trim() || el.getAttribute("aria-label")} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
            const visibleStops = [...document.querySelectorAll<HTMLElement>('[data-testid="stop-listening"]')].filter((el) => {
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
            }).length;
            const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]');
            const notes = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')];
            let newestNote: Measure["newestNote"] = null;
            if (scroll && visible(scroll) && notes.length) {
              const s = scroll.getBoundingClientRect();
              const n = notes[notes.length - 1].getBoundingClientRect();
              const lineHeight = parseFloat(getComputedStyle(notes[notes.length - 1]).lineHeight);
              newestNote = { visible: Math.max(0, Math.min(n.bottom, s.bottom) - Math.max(n.top, s.top)), lineHeight, height: n.height };
            }
            return {
              screen: { cw: root.clientWidth, ch: root.clientHeight, sw: root.scrollWidth, sh: root.scrollHeight },
              advice: { ch: advice.clientHeight, sh: advice.scrollHeight },
              fixed: (() => {
                const hear = root.querySelector<HTMLElement>(".hearing-line");
                const pills = [...root.querySelectorAll<HTMLElement>(".tab-pill")]
                  .filter((el) => el.getBoundingClientRect().height > 0)
                  .map((el) => {
                    const notes = el.closest<HTMLElement>("[data-notes]")!.getBoundingClientRect();
                    const r = el.getBoundingClientRect();
                    return { font: getComputedStyle(el).fontSize, h: r.height, lineH: parseFloat(getComputedStyle(el).fontSize) * 1.6, out: Math.max(0, r.right - notes.right, notes.left - r.left) };
                  });
                const e = root.querySelector<HTMLElement>('span[data-testid="stop-email-status"]');
                let email = null;
                if (e && e.getBoundingClientRect().height > 0) {
                  const probe = document.createElement("span");
                  probe.style.color = "var(--color-stop-text)";
                  document.body.append(probe);
                  const white = getComputedStyle(probe).color;
                  probe.remove();
                  email = { color: getComputedStyle(e).color, font: getComputedStyle(e).fontSize, h: e.getBoundingClientRect().height, white };
                }
                return { hearing: hear && hear.getBoundingClientRect().height > 0 ? getComputedStyle(hear).fontSize : null, pills, email };
              })(),
              innerScroll: [...advice.querySelectorAll<HTMLElement>("*")]
                .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)
                .map((el) => `${el.dataset.testid ?? el.className} ${el.scrollHeight}/${el.clientHeight}`),
              docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
              drops: root.dataset.drops ?? "",
              fits: root.dataset.fits ?? "",
              smallTargets,
              newestNote,
              visibleStops,
              levelColours: advice.classList.contains("advice-stop") ? { stopBg: getComputedStyle(advice).backgroundColor } : null,
              layout: (() => {
                const a = advice.getBoundingClientRect();
                const n = root.querySelector<HTMLElement>("[data-notes]");
                const nr = n?.getBoundingClientRect();
                return {
                  adviceTop: a.top,
                  adviceRight: a.right,
                  notesTop: nr?.top ?? -1,
                  notesLeft: nr?.left ?? -1,
                  notesShown: !!n && !!nr && nr.width > 0 && getComputedStyle(n).display !== "none",
                };
              })(),
              reminder: (() => {
                const r = root.querySelector<HTMLElement>('[data-testid="recording-reminder"]');
                if (!r) return null;
                const b = r.querySelector<HTMLElement>("button")!;
                const probe = (v: string) => {
                  const p = document.createElement("span");
                  p.style.color = `var(${v})`;
                  document.body.append(p);
                  const c = getComputedStyle(p).color;
                  p.remove();
                  return c;
                };
                const rs = getComputedStyle(r);
                const bs = getComputedStyle(b);
                const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
                const lum = (c: string) => {
                  const [R, G, B] = rgb(c).map((v) => {
                    const x = v / 255;
                    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
                  });
                  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
                };
                const [hi, lo] = [lum(bs.color), lum(rs.backgroundColor)].sort((x, y) => y - x);
                const buttonText = bs.color;
                const buttonBg = bs.backgroundColor;
                const buttonHeight = b.getBoundingClientRect().height;
                // The focus ring, as a keyboard user sees it.
                (b as HTMLElement & { focus(o?: { focusVisible?: boolean; preventScroll?: boolean }): void }).focus({ focusVisible: true, preventScroll: true });
                const ring = `${getComputedStyle(b).outlineStyle} ${getComputedStyle(b).outlineWidth}`;
                b.blur();
                return {
                  bg: rs.backgroundColor,
                  border: rs.borderTopColor,
                  text: rs.color,
                  buttonBg,
                  buttonBorder: `${bs.borderTopStyle} ${bs.borderTopWidth} ${bs.borderTopColor}`,
                  buttonText,
                  surface: probe("--color-surface"),
                  ink: probe("--color-text"),
                  buttonContrast: (hi + 0.05) / (lo + 0.05),
                  buttonHeight,
                  buttonRing: ring,
                };
              })(),
            };
          });
          const breaks = await midWordBreaks(page);
          await page.screenshot({ path: proofPath(`07c-matrix/${id}.png`) });

          const failures: string[] = [];
          if (m.screen.sh > m.screen.ch + 1 || m.screen.sw > m.screen.cw + 1) failures.push(`screen clipped: content ${m.screen.sw}x${m.screen.sh} in ${m.screen.cw}x${m.screen.ch}`);
          if (m.advice.sh > m.advice.ch + 1) failures.push(`advice needs scrolling: ${m.advice.sh} in ${m.advice.ch}`);
          if (m.fixed.hearing && m.fixed.hearing !== "16px") failures.push(`hearing line is ${m.fixed.hearing}, not a fixed 16px`);
          for (const p of m.fixed.pills) {
            if (p.font !== "18px") failures.push(`Notes pill is ${p.font}, not a fixed 18px`);
            // One line: the 44px target, or one line of text inside it.
            if (p.h > Math.max(44, p.lineH) + 1) failures.push(`Notes pill wraps (${Math.round(p.h)}px tall)`);
            if (p.out > 0.5) failures.push(`Notes pill sticks out of the Notes panel by ${Math.round(p.out)}px`);
          }
          const em = m.fixed.email;
          if (state.name === "stop" && em) {
            if (em.color !== em.white) failures.push(`STOP emailed line is ${em.color}, not the light STOP text`);
            if (em.font !== "18px") failures.push(`STOP emailed line is ${em.font}, not a fixed 18px`);
            // Designer 00:39Z: a long name may wrap it to two lines, never more.
            if (em.h > 2 * 18 * 1.3 + 1) failures.push(`STOP emailed line takes more than two lines (${Math.round(em.h)}px tall)`);
          }
          if (m.innerScroll.length) failures.push(`part of the advice scrolls inside itself: ${m.innerScroll.join("; ")}`);
          if (m.docOverflowX > 0) failures.push(`page scrolls sideways by ${m.docOverflowX}px`);
          // Issue 244: exactly one Stop listening button is visible, except on STOP (none).
          const wantStops = state.name === "stop" ? 0 : 1;
          if (m.visibleStops !== wantStops) failures.push(`${m.visibleStops} Stop listening buttons visible (want ${wantStops})`);
          if (m.fits === "false") failures.push(`still overflows after every drop step (${m.drops})`);
          if (breaks.length) failures.push(`mid-word breaks: ${breaks.join(", ")}`);
          if (m.smallTargets.length) failures.push(`targets under 44x44: ${m.smallTargets.join("; ")}`);
          if (m.newestNote && m.newestNote.visible < m.newestNote.lineHeight + 8 - 1) failures.push(`newest note line not fully visible (${m.newestNote.visible}px of the note box; the line is ${m.newestNote.lineHeight}px plus 8px padding)`);
          if (state.name === "calm") {
            const reminder = page.getByTestId("recording-reminder");
            if (!(await reminder.isVisible())) failures.push("#16 reminder not visible in calm");
            const card = page.getByTestId("status-ok");
            // Slice 26, decision B (designer): the reminder takes the card's place on every screen and height.
            if (await card.isVisible()) failures.push("status card still shown beside the reminder");
            const r = m.reminder;
            if (!r) failures.push("reminder not measured");
            // Warm boards (issue 238/239): "I said it" is a secondary button: a white box with the
            // control edge (--color-control-border: #6E685C at 1.5px normal, black at 2px in high
            // contrast), ink text at 7:1 or more, at least 44px tall, with the app's focus ring.
            else if (
              r.bg !== r.surface ||
              (r.border !== r.ink && r.border !== "rgb(110, 104, 92)") ||
              r.text !== r.ink ||
              r.buttonBg !== r.surface ||
              !new RegExp(`^solid (1|1\\.5|[2-9](\\.\\d+)?)px (rgb\\(110, 104, 92\\)|${r.ink.replace(/[()]/g, "\\$&")})$`).test(r.buttonBorder) ||
              r.buttonText !== r.ink ||
              r.buttonContrast < 7 ||
              r.buttonHeight < 44 ||
              !/^(solid|auto) [1-9]/.test(r.buttonRing)
            )
              failures.push(`reminder: the card is not surface and ink, or "I said it" is not a secondary button (white box, ink edge, 7:1, 44px, focus ring): ${JSON.stringify(r)}`);
          }
          if (state.name === "said" && !(await page.getByTestId("status-ok").isVisible())) failures.push("status card did not come back after I said it");
          // Slice 26 (designer 01:24Z): on a phone in calm the "Hang up if..." card shows, taking the room
          // it needs; it goes only when the newest note would otherwise be cut off.
          if (surface.name.startsWith("phone") && (state.name === "calm" || state.name === "said")) {
            // Reviewer at 9663829: the newest note keeps two lines (or all of it if shorter).
            const nn = m.newestNote;
            if (nn && nn.visible < Math.min(2 * nn.lineHeight + 8, nn.height) - 1)
              failures.push(`newest note cut to under two lines (${Math.round(nn.visible)}px of ${Math.round(nn.height)}px; two lines are ${Math.round(2 * nn.lineHeight + 8)}px)`);
            const dropped = m.drops.split(" ").includes("drop-reference");
            const cardShown = await page.getByTestId("reference-card").isVisible();
            if (!dropped && !cardShown) failures.push(`"Hang up if..." card hidden without the drop step`);
            // Designer 01:55Z: the calm second line goes before the card is ever dropped.
            if (dropped && (await page.locator(".calm-line").isVisible())) failures.push(`"Hang up if..." card dropped while the calm second line still shows`);
            if (dropped) {
              const without = await page.evaluate(() => {
                const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
                root.classList.remove("drop-reference");
                const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]');
                const notes = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')];
                let cut = true;
                if (scroll && notes.length && scroll.getBoundingClientRect().height > 0) {
                  const sr = scroll.getBoundingClientRect();
                  const n = notes[notes.length - 1].getBoundingClientRect();
                  const line = parseFloat(getComputedStyle(notes[notes.length - 1]).lineHeight);
                  cut = Math.max(0, Math.min(n.bottom, sr.bottom) - Math.max(n.top, sr.top)) < Math.min(2 * line + 8, n.height) - 1;
                }
                const advice = root.querySelector<HTMLElement>("[data-advice]")!;
                const clipped = advice.scrollHeight > advice.clientHeight + 1 || root.scrollHeight > root.clientHeight + 1;
                root.classList.add("drop-reference");
                return cut || clipped;
              });
              if (!without) failures.push(`"Hang up if..." card dropped although the newest note would fit with it`);
            }
          }
          if (state.name === "stop" && wide) {
            const l = m.layout;
            if (!l.notesShown) failures.push("Notes hidden during STOP on a wide layout");
            else if (Math.abs(l.notesTop - l.adviceTop) > 1 || l.notesLeft < l.adviceRight - 1)
              failures.push(`Notes not beside STOP: advice top ${l.adviceTop} right ${l.adviceRight}, notes top ${l.notesTop} left ${l.notesLeft}`);
            if (!m.newestNote) failures.push("newest note not measured during STOP on a wide layout");
          }
          if (state.name === "stop") {
            for (const [what, loc] of [
              ["STOP", page.locator(".stop-word")],
              ["Hang up", page.locator(".stop-line").first()],
              ["I hung up", page.getByTestId("i-hung-up")],
              ["helper number", page.getByText("416-555-0123")],
              ["This is a false alarm", page.getByTestId("false-alarm")],
            ] as const) {
              if (!(await loc.isVisible())) failures.push(`never-dropped line missing: ${what}`);
            }
            const expected = contrast === "high" ? "rgb(160, 0, 0)" : "rgb(158, 27, 20)";
            if (m.levelColours?.stopBg !== expected) failures.push(`STOP colour ${m.levelColours?.stopBg}, expected ${expected}`);
            if (await page.getByTestId("stop-listening").count()) failures.push(`"Stop listening" still in the top bar during STOP`);
          }
          writeProofText(
            `07c-matrix/${id}.txt`,
            `${id}: ${failures.length ? "FAIL" : "ok"}; drops "${m.drops}"; screen ${m.screen.cw}x${m.screen.ch}; advice ${m.advice.ch}/${m.advice.sh}` +
              (m.newestNote ? `; newest note ${Math.round(m.newestNote.visible)}px of line ${m.newestNote.lineHeight}px` : "") +
              (failures.length ? `\n  ${failures.join("\n  ")}` : ""),
          );
          expect(failures, id).toEqual([]);
        });
      }


// Issue 244: exactly one Stop listening button is mounted and visible, and it is the right one:
// the bottom button on tall portrait layouts (>= 701px tall, not wide landscape); the top bar's
// on wide landscape and on short screens.
for (const v of [
  { name: "1024x1366 portrait (iPad Pro)", width: 1024, height: 1366, bottom: true },
  { name: "800x720 landscape-small", width: 800, height: 720, bottom: true },
  { name: "1180x820 wide landscape", width: 1180, height: 820, bottom: false },
  { name: "390x844 phone", width: 390, height: 844, bottom: true },
  { name: "360x640 short phone", width: 360, height: 640, bottom: false },
]) {
  test(`${v.name}: exactly one Stop listening button (${v.bottom ? "bottom" : "top bar"})`, async ({ page }) => {
    await page.setViewportSize({ width: v.width, height: v.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.waitForTimeout(400);
    const m = await page.evaluate(() => {
      const visible = (el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
      };
      const stops = [...document.querySelectorAll<HTMLElement>('[data-testid="stop-listening"]')];
      const shown = stops.filter(visible);
      return {
        total: stops.length,
        shown: shown.length,
        isBottom: shown.length === 1 ? shown[0].classList.contains("stop-bottom") : null,
        inBar: shown.length === 1 ? !!shown[0].closest('[data-testid="top-bar"]') : null,
      };
    });
    expect(m.total).toBe(1);
    expect(m.shown).toBe(1);
    expect(m.isBottom).toBe(v.bottom);
    expect(m.inBar).toBe(!v.bottom);
  });
}
