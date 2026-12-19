import { expect, test } from "./fixtures";
import { APP, waitForHydration } from "./helpers";

// Issue 234 D6: the motion tokens (90 ms press, 160 ms micro, 240 ms reveal) and the
// reduced-motion base. Under prefers-reduced-motion: reduce every computed animation and
// transition duration is ~0, while colour-only press feedback stays. STOP and problem cards
// never animate.

const DURATIONS = /[0-9.eE+-]+(?:ms|s)/g;

function seconds(value: string): number[] {
  return [...value.matchAll(DURATIONS)].map((m) => (m[0].endsWith("ms") ? parseFloat(m[0]) / 1000 : parseFloat(m[0])));
}

test("the motion tokens are the agreed values and a button uses the 90 ms press", async ({ page }) => {
  await page.goto(APP);
  await waitForHydration(page);
  const v = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const btn = document.querySelector("button")!;
    return {
      d1: cs.getPropertyValue("--dur-1").trim(),
      d2: cs.getPropertyValue("--dur-2").trim(),
      d3: cs.getPropertyValue("--dur-3").trim(),
      easeOut: cs.getPropertyValue("--ease-out").trim(),
      easeInOut: cs.getPropertyValue("--ease-in-out").trim(),
      transition: getComputedStyle(btn).transitionDuration,
      prop: getComputedStyle(btn).transitionProperty,
    };
  });
  expect(v.d1).toBe("90ms");
  expect(v.d2).toBe("160ms");
  expect(v.d3).toBe("240ms");
  expect(v.easeOut).toBe("cubic-bezier(0.2, 0.8, 0.2, 1)");
  expect(v.easeInOut).toBe("cubic-bezier(0.4, 0, 0.2, 1)");
  expect(seconds(v.transition), `transition ${v.transition}`).not.toEqual([]);
  expect(seconds(v.transition).every((s) => Math.abs(s - 0.09) < 0.001), `transition ${v.transition}`).toBe(true);
  // Colour-only press feedback: background, text and edge; no transform or layout property.
  expect(v.prop).not.toMatch(/transform|width|height|all/);
});

test("under reduced motion every computed duration is ~0 and colour-only feedback stays", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(APP);
  await waitForHydration(page);
  const v = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("button, a, [data-testid='listening-pill']"));
    const probe = document.createElement("div");
    document.body.append(probe);
    probe.style.animationName = "wave-bar";
    const sample = els.slice(0, 20).map((el) => {
      const cs = getComputedStyle(el);
      return { a: cs.animationDuration, t: cs.transitionDuration, prop: cs.transitionProperty };
    });
    const p = getComputedStyle(probe);
    const probeAnim = p.animationDuration;
    const probeIter = p.animationIterationCount;
    probe.remove();
    return { sample, probeAnim, probeIter };
  });
  for (const s of v.sample) {
    expect(seconds(s.a).every((x) => x <= 0.001), `animation ${s.a}`).toBe(true);
    expect(seconds(s.t).every((x) => x <= 0.001), `transition ${s.t}`).toBe(true);
  }
  expect(seconds(v.probeAnim).every((x) => x <= 0.001)).toBe(true);
  expect(v.probeIter).toBe("1");
});

test("STOP and problem cards never animate", async ({ page }) => {
  await page.goto(`${APP}problem?kind=d`);
  await waitForHydration(page);
  const v = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>("[data-testid='problem-d']")!;
    const cs = getComputedStyle(card);
    return { a: cs.animationName, ad: cs.animationDuration, td: cs.transitionDuration };
  });
  expect(v.a).toBe("none");
  expect(seconds(v.ad).every((x) => x <= 0.001), `animation ${v.ad}`).toBe(true);
  expect(seconds(v.td).every((x) => x <= 0.001), `transition ${v.td}`).toBe(true);
});
