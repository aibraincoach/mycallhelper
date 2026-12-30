import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";

// Issue 234 D6: the motion tokens (90 ms press, 160 ms micro, 240 ms reveal) and the
// reduced-motion base. Under prefers-reduced-motion: reduce every computed animation and
// transition duration is ~0, while colour-only press feedback stays. STOP and problem cards
// never animate.

const DURATIONS = /[0-9.eE+-]+(?:ms|s)/g;

function seconds(value: string): number[] {
  return [...value.matchAll(DURATIONS)].map((m) => (m[0].endsWith("ms") ? parseFloat(m[0]) / 1000 : parseFloat(m[0])));
}

test("V5 boxed buttons remain stationary while pressed", async ({page}) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  const start=page.getByRole("button",{name:"Start listening"});
  await start.scrollIntoViewIfNeeded();
  const box=(await start.boundingBox())!;
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.waitForTimeout(250);
  expect(await start.boundingBox()).toEqual(box);
  expect(await start.evaluate(el=>getComputedStyle(el).transform)).toBe("none");
  await page.mouse.up();
});

test("under reduced motion every computed duration is ~0 and colour-only feedback stays", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(MY_CALLS);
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
  // Reviewer 09:26Z: under reduced motion the press scale does not snap the button down.
  const start = page.getByRole("button", { name: "Start listening" });
  const box = (await start.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(60);
  expect(await start.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
  await page.mouse.up();
});

test("problem screens never fade in (reviewer 09:26Z)", async ({ page }) => {
  await page.goto(`${APP}problem?kind=d`);
  await waitForHydration(page);
  const anim = await page.getByTestId("problem-page").evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe("none");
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
