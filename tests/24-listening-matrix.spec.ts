import { expect, test } from "./fixtures";
import { APP, midWordBreaks, proofPath, seedSettings, writeProofText, waitForHydration } from "./helpers";
import { notesBelowOnePress, openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { installFakeCall, routeFakeCall } from "./73-real-path";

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
  // V4 calm: the fixed warning space holds the grey tip card; the note is below it.
  { name: "calm", lines: 1, testId: "tip-card" },
  { name: "careful", lines: 2, testId: "status-careful" },
  { name: "stop", lines: 5, testId: "status-stop" },
  // V4: a calm note (the old "after I said it" state; the reminder is gone in V4).
  { name: "said", lines: 1, testId: "note" },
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
  levelColours: { stopBg: string; stopRootBg: string } | null;
  stopCardBg: string | null;
  buzzShown: boolean;
  /** Slice 26: where Notes sit against Advice (wide STOP: beside it). */
  layout: { adviceTop: number; adviceRight: number; notesTop: number; notesLeft: number; notesShown: boolean };
  /** Slice 26 (R5): the reminder's colours against the surface and text tokens. */
  reminder: { bg: string; border: string; borderW: string; text: string; buttonBg: string; buttonBorder: string; buttonText: string; list: string; line: string; ink: string; buttonContrast: number; buttonHeight: number; buttonRing: string } | null;
  barShown: boolean;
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
          // V4: "Say this first" / "I said it" is gone; the note is the calm content.
          await expect(page.getByTestId(state.testId)).toBeVisible({ timeout: 10_000 });
          if (state.name === "stop") await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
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
              barShown: !!root.querySelector('[data-testid="listen-bar"]'),
              smallTargets,
              newestNote,
              visibleStops,
              levelColours: advice.classList.contains("advice-stop") ? { stopBg: getComputedStyle(advice).backgroundColor, stopRootBg: getComputedStyle(root).backgroundColor } : null,
              stopCardBg: (() => { const c = root.querySelector<HTMLElement>('[data-testid="status-stop"]'); return c ? getComputedStyle(c).backgroundColor : null; })(),
              buzzShown: !!root.ownerDocument.querySelector('[data-testid="buzz-indicator"]'),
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
                  borderW: rs.borderTopWidth,
                  text: rs.color,
                  buttonBg,
                  buttonBorder: `${bs.borderTopStyle} ${bs.borderTopWidth} ${bs.borderTopColor}`,
                  buttonText,
                  list: probe("--color-g-list"),
                  line: probe("--color-g-line"),
                  ink: probe("--color-g-ink"),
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
          // V4 (planner main-green ruling): 100% cells keep the zero-scroll fit exactly; at
          // 150% on phones and 175-200% the call body scrolls by design, so the fit/drop
          // assertions are dropped there and the scroll-reachability invariants below apply.
          const textScroll = step.textStep >= 2;
          // Planner 17:44Z: short screens (visible height <= 700: laptop-visible 630, laptop-h480
          // 480, phone-visible 700, phone-h640 640, phone-390-visible 664) at 100% may scroll the
          // call body on STOP like 175-200%, but the STOP + "Hang up now" headline and the bottom
          // bar with I hung up stay visible WITHOUT scrolling.
          const shortStop = !textScroll && height <= 700 && state.name === "stop";
          const scrollOk = textScroll || shortStop;
          if (m.screen.sw > m.screen.cw + 1) failures.push(`screen clipped sideways: content ${m.screen.sw}x${m.screen.sh} in ${m.screen.cw}x${m.screen.ch}`);
          if (!scrollOk && m.screen.sh > m.screen.ch + 1) failures.push(`screen clipped: content ${m.screen.sw}x${m.screen.sh} in ${m.screen.cw}x${m.screen.ch}`);
          if (!scrollOk && m.advice.sh > m.advice.ch + 1) failures.push(`advice needs scrolling: ${m.advice.sh} in ${m.advice.ch}`);
          if (m.fixed.hearing && m.fixed.hearing !== "16px") failures.push(`hearing line is ${m.fixed.hearing}, not a fixed 16px`);
          for (const p of m.fixed.pills) {
            if (p.font !== "18px") failures.push(`Notes pill is ${p.font}, not a fixed 18px`);
            // One line: the 44px target, or one line of text inside it.
            if (p.h > Math.max(44, p.lineH) + 1) failures.push(`Notes pill wraps (${Math.round(p.h)}px tall)`);
            if (p.out > 0.5) failures.push(`Notes pill sticks out of the Notes panel by ${Math.round(p.out)}px`);
          }
          const em = m.fixed.email;
          if (state.name === "stop" && em) {
            // V4 red card: the emailed line is small white text on the red card (15px at 100%), normal and HC.
            // It grows with the text. On phones under 400px wide, and on a phone on its side, it holds
            // its 150% size from 175% on (designer, issue 413 and PR 439).
            const holds = surface.width < 400 || (surface.width < 1000 && height <= 500 && surface.width > height);
            const scale = [1, 1.25, 1.5, 1.75, 2][step.textStep];
            const wantEmail = { color: "rgb(255, 255, 255)", font: `${15 * (holds ? Math.min(scale, 1.5) : scale)}px` };
            if (em.color !== wantEmail.color) failures.push(`STOP emailed line is ${em.color}, expected ${wantEmail.color}`);
            if (em.font !== wantEmail.font) failures.push(`STOP emailed line is ${em.font}, expected ${wantEmail.font}`);
            // Designer 00:39Z: a long name may wrap it to two lines, never more.
            if (em.h > 2 * parseFloat(wantEmail.font) * 1.3 + 1) failures.push(`STOP emailed line takes more than two lines (${Math.round(em.h)}px tall)`);
          }
          if (m.innerScroll.length) failures.push(`part of the advice scrolls inside itself: ${m.innerScroll.join("; ")}`);
          if (m.docOverflowX > 0) failures.push(`page scrolls sideways by ${m.docOverflowX}px`);
          // V3: during STOP the bottom bar stays where it shows (the card's I hung up is the
          // main way out); short screens keep the top bar's Stop hidden.
          // V4: on STOP the bottom bar swaps Stop for I hung up + Call <name>, so no Stop pill.
          const wantStops = state.name === "stop" ? 0 : 1;
          if (m.visibleStops !== wantStops) failures.push(`${m.visibleStops} Stop listening buttons visible (want ${wantStops})`);
          // Planner 17:02Z: the bottom-bar status word ("No warning signs", "Be careful") is
          // safety info: its box must sit fully inside the bar, fully visible (wrapped to two
          // lines is fine, clipped is not) and never overlap the timer or the Stop pill.
          const overlap = (a: { l: number; t: number; r: number; b: number }, c: { l: number; t: number; r: number; b: number }) =>
            Math.max(0, Math.min(a.r, c.r) - Math.max(a.l, c.l)) * Math.max(0, Math.min(a.b, c.b) - Math.max(a.t, c.t));
          const barGeo = await page.evaluate(() => {
            const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]');
            if (!bar || getComputedStyle(bar).display === "none") return null;
            const b = bar.getBoundingClientRect();
            const st = bar.querySelector<HTMLElement>('[data-testid="bar-status"]');
            const timer = bar.querySelector<HTMLElement>('[data-testid="listening-timer"]');
            const stop = bar.querySelector<HTMLElement>('[data-testid="stop-listening"]');
            const r = (el: HTMLElement) => { const x = el.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom }; };
            return {
              bar: r(bar),
              status: st && st.getBoundingClientRect().width > 0 ? {
                box: r(st),
                text: (st.innerText ?? "").trim(),
                clipX: st.scrollWidth - st.clientWidth,
                clipY: st.scrollHeight - st.clientHeight,
                timer: timer && timer.getBoundingClientRect().width > 0 ? r(timer) : null,
                stop: stop && stop.getBoundingClientRect().width > 0 ? r(stop) : null,
              } : null,
            };
          });
          if (barGeo) {
            const b = barGeo.bar;
            if (b.l < -0.5 || b.r > m.screen.cw + 0.5) failures.push(`bottom bar sticks out of the screen (${Math.round(b.l)}..${Math.round(b.r)} in ${m.screen.cw})`);
            const st = barGeo.status;
            if (st) {
              const box = st.box;
              if (box.l < b.l - 0.5 || box.r > b.r + 0.5 || box.t < b.t - 0.5 || box.b > b.b + 0.5)
                failures.push(`bar status "${st.text}" outside the bar`);
              if (st.clipX > 1 || st.clipY > 1) failures.push(`bar status "${st.text}" clipped (${st.clipX}x${st.clipY})`);
              if (st.timer && overlap(box, st.timer) > 0.5) failures.push(`bar status "${st.text}" overlaps the timer`);
              if (st.stop && overlap(box, st.stop) > 0.5) failures.push(`bar status "${st.text}" overlaps Stop`);
            }
          }
          if (!scrollOk && m.fits === "false") {
            const why = await notesBelowOnePress(page);
            if (why) failures.push(`still overflows after every drop step (${m.drops}): ${why}`);
          }
          if (breaks.length) failures.push(`mid-word breaks: ${breaks.join(", ")}`);
          if (m.smallTargets.length) failures.push(`targets under 44x44: ${m.smallTargets.join("; ")}`);
          if (!scrollOk && m.newestNote && m.newestNote.visible < m.newestNote.lineHeight + 8 - 1) failures.push(`newest note line not fully visible (${m.newestNote.visible}px of the note box; the line is ${m.newestNote.lineHeight}px plus 8px padding)`);
          if (shortStop) {
            // 100% on a short screen, STOP: without any scrolling, the STOP + "Hang up now"
            // headline and the bottom bar with I hung up are fully on screen.
            const geo = await page.evaluate(() => {
              const r = (sel: string) => { const e = document.querySelector<HTMLElement>(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
              const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]');
              const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
              return {
                vw: window.innerWidth, vh: window.innerHeight, scrollY: window.scrollY, rootScroll: root.scrollTop,
                word: r(".v4-stop-word"), hangup: r(".v4-stop-hangup"),
                bar: bar && getComputedStyle(bar).display !== "none" ? r('[data-testid="listen-bar"]') : null,
                iHungUp: r('[data-testid="i-hung-up"]'),
              };
            });
            const onScreen = (b: { l: number; t: number; r: number; b: number; w: number; h: number } | null) =>
              !!b && b.w > 0 && b.h > 0 && b.l >= -0.5 && b.t >= -0.5 && b.r <= geo.vw + 0.5 && b.b <= geo.vh + 0.5;
            if (geo.scrollY !== 0 || geo.rootScroll !== 0) failures.push(`STOP scrolled on its own (scrollY ${geo.scrollY}, root ${geo.rootScroll})`);
            if (!onScreen(geo.word)) failures.push("STOP word not on screen without scrolling");
            if (!onScreen(geo.hangup)) failures.push("Hang up now. not on screen without scrolling");
            if (!onScreen(geo.bar)) failures.push("bottom bar not on screen without scrolling");
            if (!onScreen(geo.iHungUp)) failures.push("I hung up not on screen without scrolling");
            if (geo.word && geo.bar && geo.word.b > geo.bar.t + 0.5) failures.push("STOP headline sits behind the bottom bar");
            if (geo.hangup && geo.bar && geo.hangup.b > geo.bar.t + 0.5) failures.push("Hang up now. sits behind the bottom bar");
          }
          if (scrollOk) {
            // V4 at 175-200% (and short-screen 100% STOP): the call body scrolls; top bar and
            // bottom bar stay fixed and visible; the newest note and every STOP line are
            // reachable by scroll and never behind the bottom bar; nothing clipped sideways
            // (checked above).
            // Issue 413: the call body scrolls under the fixed header and bar, on short screens at 100%
            // too. Un-pinned, the page scrolls. If a warning fits, the notes may scroll on their own.
            const scroller = await page.evaluate(() => {
              const fit = document.querySelector<HTMLElement>('[data-testid="listening"]')!.dataset.barFit ?? "none";
              const moves = (s: string) => /auto|scroll/.test(getComputedStyle(document.querySelector<HTMLElement>(s)!).overflowY);
              const page = [document.documentElement, document.body].every((e) => getComputedStyle(e).overflowY !== "hidden");
              const ok = fit === "unpinned" ? page : moves("[data-listening-body]") || (fit === "fits" && moves('[data-testid="note-scroll"]'));
              return { fit, ok };
            });
            if (!scroller.ok) failures.push(`nothing scrolls (bar: ${scroller.fit})`);
            if (!(await page.getByTestId("listening-pill").isVisible())) failures.push("top bar pill not visible at 175-200%");
            if (m.barShown && !(await page.getByTestId("listen-bar").isVisible())) failures.push("bottom bar not visible at 175-200%");
            const reachable = async (loc: import("@playwright/test").Locator) => {
              await loc.first().scrollIntoViewIfNeeded();
              // The bar sticks over the page: a line behind it counts as "in view", so ask for the middle.
              await loc.first().evaluate((el) => el.scrollIntoView({ block: "center" }));
              return loc.first().evaluate((el) => {
                const r = el.getBoundingClientRect();
                const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]');
                const barTop = bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().top : window.innerHeight;
                return r.width > 0 && r.height > 0 && r.top >= -0.5 && r.bottom <= barTop + 0.5 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5;
              });
            };
            if (!(await reachable(page.getByTestId("note").last()))) failures.push("newest note not reachable by scroll");
            if (state.name === "stop") {
              for (const [what, loc] of [
                ["STOP word", page.locator(".v4-stop-word")],
                ["Hang up now.", page.locator(".v4-stop-hangup")],
                ["quote", page.getByTestId("stop-quote")],
                ["why", page.getByTestId("stop-why")],
                ["This is a false alarm", page.getByTestId("false-alarm")],
              ] as const) {
                if (!(await reachable(loc))) failures.push(`${what} not reachable by scroll`);
              }
            }
          }
          if (state.name === "calm" || state.name === "said") {
            // V4-1: the calm warning space holds the grey tip card; the "Say this first" box is gone.
            if (!(await page.getByTestId("tip-card").isVisible())) failures.push("calm tip card not visible");
            if (await page.getByTestId("recording-reminder").count()) failures.push("Say this first box still shown (removed in V4)");
            if (m.barShown && !(await page.getByTestId("bar-status").isVisible())) failures.push("bottom bar status missing in calm");
          }
          // Designer 18:51Z: the calm reference card is removed; the newest note keeps two lines.
          if (!scrollOk && surface.name.startsWith("phone") && (state.name === "calm" || state.name === "said")) {
            const nn = m.newestNote;
            if (nn && nn.visible < Math.min(2 * nn.lineHeight + 8, nn.height) - 1)
              failures.push(`newest note cut to under two lines (${Math.round(nn.visible)}px of ${Math.round(nn.height)}px; two lines are ${Math.round(2 * nn.lineHeight + 8)}px)`);
            if (await page.getByTestId("reference-card").count()) failures.push(`calm reference card shown (removed by designer 18:51Z)`);
          }
          if (state.name === "stop") {
            // V4-4: solid red card in the warning space; notes stay visible under it.
            for (const [what, loc] of [
              ["STOP word", page.locator(".v4-stop-word")],
              ["Hang up now.", page.locator(".v4-stop-hangup")],
              ["I hung up", page.getByTestId("i-hung-up")],
              ["Call helper", page.getByTestId("stop-call")],
              ["This is a false alarm", page.getByTestId("false-alarm")],
            ] as const) {
              if (!(await loc.first().isVisible())) failures.push(`never-dropped line missing: ${what}`);
            }
            const wantCard = contrast === "high" ? "rgb(160, 0, 0)" : "rgb(179, 38, 30)";
            if (m.stopCardBg !== wantCard) failures.push(`STOP card colour ${m.stopCardBg}, expected ${wantCard}`);
            if (m.levelColours?.stopRootBg !== "rgb(255, 255, 255)") failures.push(`STOP page colour ${m.levelColours?.stopRootBg}, expected white (no full-screen red)`);
            if (!m.layout.notesShown) failures.push("Notes hidden during STOP (notes stay visible under the card)");
            if (m.barShown && !m.buzzShown) failures.push("1 soft buzz indicator missing in STOP");
            if (await page.locator('[data-testid="top-bar"] [data-testid="stop-listening"]').count()) failures.push(`"Stop listening" still in the top bar during STOP`);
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


// Exactly one Stop listening button is mounted and visible: in the small floating bar at the
// bottom on screens tall enough for it (>= 701px), and in the top bar on short screens so the
// notes and problem cards keep their room.
for (const v of [
  { name: "1024x1366 portrait (iPad Pro)", width: 1024, height: 1366, bottom: true },
  { name: "800x720 landscape-small", width: 800, height: 720, bottom: true },
  { name: "1180x820 wide landscape", width: 1180, height: 820, bottom: true },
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

// Issue 414: on wide short windows the card sits far left of the title and, at
// 200%, notes run off the right edge. Calm and careful, 100% and 200%: the
// title and card share a left edge within 10px; "What they said" and the notes
// share a left edge within 2px with the label above; the newest note stays
// inside the window. Checks 1 to 3 fail on main at 1366x630 (3 at 200%).
test.describe("short wide window positions", () => {
  // 1366x480 is back: at 600px and below the title is intentionally hidden and the
  // sticky pill carries the state, so only the title check is skipped there — the
  // label, the notes and the right-edge checks still apply.
  for (const size of [
    { width: 1366, height: 630 },
    { width: 1366, height: 480 },
    { width: 1151, height: 691 },
    { width: 1000, height: 630 },
  ]) {
    for (const state of [
      { name: "calm", lines: 1, testId: "tip-card" },
      { name: "careful", lines: 2, testId: "status-careful" },
    ]) {
      for (const step of [
        { pct: 100, textStep: 0 },
        { pct: 200, textStep: 4 },
      ]) {
        test(`wide short ${size.width}x${size.height} ${state.name} at ${step.pct}%`, async ({ page }) => {
          await page.setViewportSize({ width: size.width, height: size.height });
          await seedSettings(page, { textStep: step.textStep, contrast: "normal" });
          await routeChecks(page, sampleReply);
          await openScripted(page, { helper: SARAH });
          for (const line of SAMPLE_LINES.slice(0, state.lines)) await say(page, line);
          await expect(page.getByTestId(state.testId)).toBeVisible({ timeout: 10_000 });
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          const m = await page.evaluate(() => {
            const titleEl = document.querySelector(".listen-title");
            const title = titleEl ? titleEl.getBoundingClientRect() : null;
            const card = document.querySelector("[data-advice]")!.getBoundingClientRect();
            const said = document.querySelector(".v4-said-label");
            const notes = document.querySelector("[data-notes]");
            const all = [...document.querySelectorAll('[data-testid="note"]')];
            const newest = all.length ? all[all.length - 1].getBoundingClientRect() : null;
            const sr = said?.getBoundingClientRect();
            const nr = notes?.getBoundingClientRect();
            return {
              titleCard: title ? Math.abs(title.left - card.left) : null,
              saidNotes: sr && nr ? Math.abs(sr.left - nr.left) : null,
              labelAbove: sr && nr ? sr.bottom <= nr.top + 1 : null,
              newestRight: newest ? newest.right - window.innerWidth : null,
            };
          });
          const cell = `${size.width}x${size.height} ${state.name} ${step.pct}%`;
          if (size.height > 600) {
            expect(m.titleCard, `${cell}: title and card share a left edge`).not.toBeNull();
            expect(m.titleCard!).toBeLessThanOrEqual(10);
          }
          if (state.name === "careful") {
            expect(m.saidNotes, `${cell}: said label and notes share a left edge`).not.toBeNull();
            expect(m.saidNotes!).toBeLessThanOrEqual(2);
            expect(m.labelAbove, `${cell}: said label sits above the notes`).toBe(true);
          }
          expect(m.newestRight, `${cell}: newest note stays inside the window`).not.toBeNull();
          expect(m.newestRight!).toBeLessThanOrEqual(1);
        });
      }
    }
  }
});

// Issue 414 (designer's shared container): on wide short windows the bar, date,
// title and both columns share one 1120px container with 32px sides: bar pill
// and card share the left edge, Aa and the notes the right edge. STOP is one
// card across both columns, in the same container. The failed card is centred.
const CONTAINER_CELLS = [
  { width: 1366, height: 480, pct: 100, textStep: 0 },
  { width: 1151, height: 691, pct: 200, textStep: 4 },
];

test.describe("short wide shared container", () => {
  // The failed-card test answers transcription/secret with 503 on purpose.
  test.use({ allowedConsoleErrors: [/status of 503/] });
  for (const size of CONTAINER_CELLS) {
    test(`calm ${size.width}x${size.height} at ${size.pct}%: shared edges`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await seedSettings(page, { textStep: size.textStep, contrast: "normal" });
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[0]);
      await expect(page.getByTestId("tip-card")).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const m = await page.evaluate(() => {
        const pill = document.querySelector('[data-testid="listening-pill"]')!.getBoundingClientRect();
        const card = document.querySelector("[data-advice]")!.getBoundingClientRect();
        const aa = document.querySelector('[data-testid="text-size-trigger"]')!.getBoundingClientRect();
        const notes = document.querySelector("[data-notes]")!.getBoundingClientRect();
        const said = document.querySelector(".v4-said-label")!.getBoundingClientRect();
        return {
          // 1. Pill and card share the left edge; Aa and the notes the right edge.
          leftGap: Math.abs(pill.left - card.left),
          rightGap: Math.abs(aa.right - notes.right),
          // 2. "What they said" sits level with the card's top.
          saidTop: Math.abs(said.top - card.top),
        };
      });
      const cell = `${size.width}x${size.height} ${size.pct}%`;
      expect(m.leftGap, `${cell}: pill and card share the left edge`).toBeLessThanOrEqual(2);
      expect(m.rightGap, `${cell}: Aa and the notes share the right edge`).toBeLessThanOrEqual(2);
      expect(m.saidTop, `${cell}: said label level with the card top`).toBeLessThanOrEqual(2);
    });
  }

  test("1366x480: the failed card is centred", async ({ page }) => {
    // 3. Fails on 2f69de0, where the failed card sat in the right-hand column.
    await installFakeCall(page);
    await routeFakeCall(page, sampleReply);
    await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 503, body: "{}" }));
    await page.setViewportSize({ width: 1366, height: 480 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    if (!page.url().startsWith("http")) await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
    await page.goto(`${APP}listening`);
    const card = page.getByTestId("listen-connect-failed");
    await expect(card, "the failed card shows").toBeVisible({ timeout: 20_000 });
    const m = await page.evaluate(() => {
      const r = document.querySelector('[data-testid="listen-connect-failed"]')!.getBoundingClientRect();
      return { centreGap: Math.abs(r.left + r.width / 2 - window.innerWidth / 2) };
    });
    expect(m.centreGap, "the failed card is centred").toBeLessThanOrEqual(2);
  });

  // Designer, PR 418: the bottom bar has the card's own edges, hairline included, with two equal
  // buttons 12px apart; and the card hugs its words.
  for (const size of [
    { width: 1151, height: 691, pct: 100, textStep: 0 },
    { width: 1151, height: 691, pct: 150, textStep: 2 },
    { width: 1151, height: 691, pct: 200, textStep: 4 },
    { width: 1366, height: 480, pct: 100, textStep: 0 },
    { width: 1366, height: 480, pct: 200, textStep: 4 },
    { width: 1000, height: 630, pct: 200, textStep: 4 },
  ] as const) {
    test(`STOP ${size.width}x${size.height} at ${size.pct}%: the bottom bar shares the card's edges`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await seedSettings(page, { textStep: size.textStep, contrast: "normal" });
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      for (const line of SAMPLE_LINES) await say(page, line);
      await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const m = await page.evaluate(() => {
        const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        const card = rect('[data-testid="status-stop"]');
        const bar = rect('[data-testid="listen-bar"]');
        const [hung, call] = [...document.querySelectorAll('[data-testid="listen-bar"] :is(a, button)')].map((b) => b.getBoundingClientRect());
        return {
          hairline: [bar.left - card.left, bar.right - card.right],
          buttons: [hung.left - card.left, call.right - card.right],
          equal: hung.width - call.width,
          gap: call.left - hung.right,
          emptyRed: card.bottom - rect('[data-testid="false-alarm"]').bottom,
        };
      });
      for (const d of [...m.hairline, ...m.buttons, m.equal]) expect(Math.abs(d), JSON.stringify(m)).toBeLessThanOrEqual(1);
      expect(m.gap).toBeCloseTo(12, 0);
      expect(m.emptyRed, "the card hugs its words").toBeLessThanOrEqual(32);
    });
  }

  // Designer, PR 418 and issue 417: calm and Be careful have STOP's edges too, and hug their words.
  for (const state of [
    { name: "calm", lines: 1, testId: "tip-card" },
    { name: "Be careful", lines: 2, testId: "status-careful" },
  ])
    for (const step of [
      { pct: 100, textStep: 0 },
      { pct: 125, textStep: 1 },
      { pct: 200, textStep: 4 },
    ] as const)
      test(`${state.name} 1151x691 at ${step.pct}%: the card has the top bar's edges and hugs its words`, async ({ page }) => {
        await page.setViewportSize({ width: 1151, height: 691 });
        await seedSettings(page, { textStep: step.textStep, contrast: "normal" });
        await routeChecks(page, sampleReply);
        await openScripted(page, { helper: SARAH });
        for (const line of SAMPLE_LINES.slice(0, state.lines)) await say(page, line);
        await expect(page.getByTestId(state.testId)).toBeVisible({ timeout: 10_000 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const m = await page.getByTestId(state.testId).evaluate((card) => {
          const c = card.getBoundingClientRect();
          const words = document.createRange();
          let end = 0;
          const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            words.selectNodeContents(n);
            for (const r of words.getClientRects()) if (r.width > 2) end = Math.max(end, r.bottom);
          }
          const pill = document.querySelector('[data-testid="listening-pill"]')!.getBoundingClientRect();
          return { left: c.left - pill.left, empty: c.bottom - end };
        });
        expect(Math.abs(m.left), JSON.stringify(m)).toBeLessThanOrEqual(1);
        expect(m.empty, JSON.stringify(m)).toBeLessThanOrEqual(32);
      });

  test("1151x691 at 200%: STOP card spans the bar, nothing moves", async ({ page }) => {
    // 4 replaced (STOP across both columns, plan checks 1-3): the card runs
    // from the bar's left edge (the pill) to its right edge (the last button).
    await page.setViewportSize({ width: 1151, height: 691 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const before = await page.evaluate(() => {
      const rect = (sel: string) => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return { top: r.top, left: r.left, right: r.right, bottom: r.bottom };
      };
      const buttons: Record<string, { top: number; left: number; right: number; bottom: number }> = {};
      for (const b of document.querySelectorAll('[data-testid="top-bar"] button')) {
        const name = b.getAttribute("data-testid");
        if (name) buttons[name] = rect(`[data-testid="top-bar"] [data-testid="${name}"]`);
      }
      return { title: rect('[data-testid="listen-head"] h1'), buttons };
    });
    for (const line of SAMPLE_LINES.slice(1)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(() => {
      const rect = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      };
      const card = document.querySelector("[data-advice]")!;
      const pill = document.querySelector('[data-testid="listening-pill"]')!;
      // Hidden sheet buttons have empty rects; only placed buttons count.
      const barButtons = [...document.querySelectorAll('[data-testid="top-bar"] button')].filter(
        (b) => b.getBoundingClientRect().width > 0,
      );
      const title = rect(document.querySelector('[data-testid="listen-head"] h1')!);
      const hung = rect(document.querySelector('[data-testid="i-hung-up"]')!);
      const call = document.querySelector('[data-testid="stop-call"]');
      return {
        card: rect(card),
        pill: rect(pill),
        lastButtonRight: rect(barButtons[barButtons.length - 1]).right,
        title,
        hung,
        call: call ? rect(call) : null,
        viewportH: window.innerHeight,
        viewportW: window.innerWidth,
      };
    });
    // 1. The card's edges are the bar's edges.
    expect(Math.abs(m.card.left - m.pill.left), "STOP card shares the bar's left edge").toBeLessThanOrEqual(2);
    expect(Math.abs(m.card.right - m.lastButtonRight), "STOP card shares the bar's right edge").toBeLessThanOrEqual(2);
    // 2. The title and the bar buttons that stay keep their place (1px).
    // The Stop button itself is replaced by the buzz during STOP, by design.
    expect(Math.abs(m.title.top - before.title.top), "title keeps its top").toBeLessThanOrEqual(1);
    expect(Math.abs(m.title.left - before.title.left), "title keeps its left").toBeLessThanOrEqual(1);
    const moved = await page.evaluate((prev) => {
      const out: { name: string; dTop: number; dLeft: number }[] = [];
      for (const [name, r] of Object.entries(prev)) {
        const el = document.querySelector(`[data-testid="top-bar"] button[data-testid="${name}"]`);
        if (!el) continue;
        const b = el.getBoundingClientRect();
        out.push({ name, dTop: Math.abs(b.top - r.top), dLeft: Math.abs(b.left - r.left) });
      }
      return out;
    }, before.buttons);
    expect(moved.length, "a staying bar button is compared").toBeGreaterThan(0);
    for (const b of moved) {
      expect(b.dTop, `bar button ${b.name} keeps its top`).toBeLessThanOrEqual(1);
      expect(b.dLeft, `bar button ${b.name} keeps its left`).toBeLessThanOrEqual(1);
    }
    // 3. Nearly all of the card shows before scrolling; both STOP buttons are whole.
    const visibleH = Math.min(m.card.bottom, m.viewportH) - Math.max(m.card.top, 0);
    expect(visibleH / m.card.height, "at least 86% of the STOP card shows").toBeGreaterThanOrEqual(0.86);
    for (const [name, b] of [["I hung up", m.hung], ["Call", m.call]] as const) {
      expect(b, `${name} button shows`).not.toBeNull();
      expect(b!.top, `${name} button top on screen`).toBeGreaterThanOrEqual(0);
      expect(b!.bottom, `${name} button bottom on screen`).toBeLessThanOrEqual(m.viewportH);
      expect(b!.left, `${name} button left on screen`).toBeGreaterThanOrEqual(0);
      expect(b!.right, `${name} button right on screen`).toBeLessThanOrEqual(m.viewportW);
    }
  });
});
