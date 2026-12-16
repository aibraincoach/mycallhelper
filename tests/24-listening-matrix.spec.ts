import { expect, test } from "./fixtures";
import { midWordBreaks, proofPath, seedSettings, writeProofText } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Wave C proof: the 48-config listening matrix. 4 surfaces x 100/200% x
// contrast off/on x the three states, on the live screen (scripted source and
// scripted /api/check; no paid calls). Each config must have nothing clipped,
// no mid-word breaks, the never-dropped STOP lines present, every target at
// least 44x44, and the newest note line visible wherever Notes show. Each
// config is captured for side-by-side comparison with design/mockups.

const SURFACES = [
  { name: "ipad-landscape", width: 1180, height: 820 },
  { name: "ipad-portrait", width: 820, height: 1180 },
  { name: "laptop", width: 1366, height: 768 },
  { name: "phone", width: 360, height: 780 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0 },
  { pct: 200, textStep: 4 },
] as const;
const CONTRASTS = ["normal", "high"] as const;
const STATES = [
  // Calm: the status card may be replaced by the #16 reminder on phones at 175%+ (PM option 1).
  { name: "calm", lines: 1, testId: "advice" },
  { name: "careful", lines: 2, testId: "status-careful" },
  { name: "stop", lines: 5, testId: "status-stop" },
] as const;

type Measure = {
  screen: { cw: number; ch: number; sw: number; sh: number };
  advice: { ch: number; sh: number };
  docOverflowX: number;
  drops: string;
  fits: string;
  smallTargets: string[];
  newestNote: { visible: number; lineHeight: number } | null;
  levelColours: { stopBg: string } | null;
};

for (const surface of SURFACES)
  for (const step of STEPS)
    for (const contrast of CONTRASTS)
      for (const state of STATES) {
        const id = `${surface.name}-${state.name}-${step.pct}-${contrast === "high" ? "on" : "off"}`;
        test(`matrix ${id}`, async ({ page }) => {
          await page.setViewportSize({ width: surface.width, height: surface.height });
          await seedSettings(page, { textStep: step.textStep, contrast });
          await routeChecks(page, sampleReply);
          await openScripted(page, { helper: SARAH });
          for (const line of SAMPLE_LINES.slice(0, state.lines)) await say(page, line);
          await expect(page.getByTestId(state.testId)).toBeVisible({ timeout: 10_000 });
          if (state.name !== "stop") await expect(page.getByTestId("note")).toHaveCount(state.name === "calm" ? 1 : 2);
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
            const scroll = document.querySelector<HTMLElement>('[data-testid="note-scroll"]');
            const notes = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')];
            let newestNote: Measure["newestNote"] = null;
            if (scroll && visible(scroll) && notes.length) {
              const s = scroll.getBoundingClientRect();
              const n = notes[notes.length - 1].getBoundingClientRect();
              const lineHeight = parseFloat(getComputedStyle(notes[notes.length - 1]).lineHeight);
              newestNote = { visible: Math.max(0, Math.min(n.bottom, s.bottom) - Math.max(n.top, s.top)), lineHeight };
            }
            return {
              screen: { cw: root.clientWidth, ch: root.clientHeight, sw: root.scrollWidth, sh: root.scrollHeight },
              advice: { ch: advice.clientHeight, sh: advice.scrollHeight },
              docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
              drops: root.dataset.drops ?? "",
              fits: root.dataset.fits ?? "",
              smallTargets,
              newestNote,
              levelColours: advice.classList.contains("advice-stop") ? { stopBg: getComputedStyle(advice).backgroundColor } : null,
            };
          });
          const breaks = await midWordBreaks(page);
          await page.screenshot({ path: proofPath(`07c-matrix/${id}.png`) });

          const failures: string[] = [];
          if (m.screen.sh > m.screen.ch + 1 || m.screen.sw > m.screen.cw + 1) failures.push(`screen clipped: content ${m.screen.sw}x${m.screen.sh} in ${m.screen.cw}x${m.screen.ch}`);
          if (m.advice.sh > m.advice.ch + 1) failures.push(`advice needs scrolling: ${m.advice.sh} in ${m.advice.ch}`);
          if (m.docOverflowX > 0) failures.push(`page scrolls sideways by ${m.docOverflowX}px`);
          if (m.fits === "false") failures.push(`still overflows after every drop step (${m.drops})`);
          if (breaks.length) failures.push(`mid-word breaks: ${breaks.join(", ")}`);
          if (m.smallTargets.length) failures.push(`targets under 44x44: ${m.smallTargets.join("; ")}`);
          if (m.newestNote && m.newestNote.visible < m.newestNote.lineHeight + 8 - 1) failures.push(`newest note line not fully visible (${m.newestNote.visible}px of the note box; the line is ${m.newestNote.lineHeight}px plus 8px padding)`);
          if (state.name === "calm") {
            const reminder = page.getByTestId("recording-reminder");
            if (!(await reminder.isVisible())) failures.push("#16 reminder not visible in calm");
            const card = page.getByTestId("status-ok");
            const phoneBig = surface.name === "phone" && step.textStep >= 3;
            if (phoneBig ? await card.isVisible() : !(await card.isVisible()))
              failures.push(phoneBig ? "status card still shown beside the reminder (phone 175%+)" : "status card missing");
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
