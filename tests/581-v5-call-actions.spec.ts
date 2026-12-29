import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

test.use({ hasTouch: true, allowedConsoleErrors: [/503|Failed to load resource/] });

type Point = { x: number; y: number };
async function input(page: Page, mode: "touch" | "mouse") {
  const cdp = await page.context().newCDPSession(page);
  return {
    async down(p: Point) {
      if (mode === "touch") await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...p, id: 1 }] });
      else { await page.mouse.move(p.x, p.y); await page.mouse.down(); }
    },
    async up() {
      if (mode === "touch") await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      else await page.mouse.up();
    },
  };
}
const center = (box: { x: number; y: number; width: number; height: number }) => ({ x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });

for (const size of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
  for (const mode of ["touch", "mouse"] as const) {
    for (const state of ["problem", "said", "stop", "countdown"] as const) {
      for (const timing of ["held", "300ms"] as const) {
        test(`V5 fixed end slot ${size.width} ${mode} ${state} ${timing}`, async ({ page }) => {
          await page.setViewportSize(size);
          await routeChecks(page, sampleReply);
          await openScripted(page, { helper: SARAH, reminder: state === "said" });
          await say(page, SAMPLE_LINES[0]);
          await expect(page.getByTestId("note").last()).toBeVisible();
          if (state === "countdown") {
            await say(page, SAMPLE_LINES[4]);
            await expect(page.getByTestId("status-stop")).toBeVisible();
          }
          const target = page.getByTestId(state === "said" ? "said-it" : state === "countdown" ? "i-hung-up" : "stop-listening");
          const end = page.getByTestId(state === "countdown" ? "i-hung-up" : "stop-listening");
          await expect(target).toBeVisible();
          await page.waitForTimeout(650);
          const previousEnd = (await end.boundingBox())!;
          const point = center((await target.boundingBox())!);
          const gesture = await input(page, mode);
          if (timing === "held") await gesture.down(point);
          if (state === "problem") {
            await page.evaluate(() => window.__myCallHelperScript!.problem("d"));
            await expect(page.getByTestId("problem-d")).toBeVisible();
          } else if (state === "said") {
            await target.evaluate(e => (e as HTMLElement).click());
            await expect(page.getByTestId("tip-card")).toBeVisible();
          } else if (state === "stop") {
            await say(page, SAMPLE_LINES[4]);
            await expect(page.getByTestId("status-stop")).toBeVisible();
          } else {
            await target.evaluate(e => (e as HTMLElement).click());
            await expect(page.getByTestId("after-card")).toBeVisible();
            await expect(page.getByTestId("after-open")).toBeVisible();
          }
          if (state !== "countdown") {
            const next = (await page.getByTestId(state === "stop" ? "i-hung-up" : "stop-listening").boundingBox())!;
            for (const axis of ["x", "y", "width", "height"] as const) expect(next[axis], `${state} end ${axis}`).toBeCloseTo(previousEnd[axis], 0);
          }
          if (timing === "300ms") {
            await page.waitForTimeout(300);
            if (state === "problem") {
              // A newly appeared alternative ignores the first stray tap; the end action does not.
              await gesture.down(center((await page.getByTestId("listening-try-again").boundingBox())!));
              await gesture.up();
              await expect(page.getByTestId("problem-d")).toBeVisible();
            }
            await gesture.down(point);
          }
          await gesture.up();
          if (state === "problem" || state === "stop") {
            await expect(page.getByTestId("after-card")).toBeVisible();
            expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBeNull();
          } else if (state === "said") {
            await expect(page.getByTestId("tip-card")).toBeVisible();
            expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBeTruthy();
          } else {
            await expect(page.getByTestId("after-open")).toBeVisible();
            await expect(page.getByTestId("after-opening")).toHaveCount(0);
            await expect(page).toHaveURL(/\/listening/);
          }
        });
      }
    }
  }
}

test("V5 newly exposed Try again ignores early keyboard and virtual activation, Stop is immediate", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page);
  await page.evaluate(() => window.__myCallHelperScript!.problem("d"));
  const retry = page.getByTestId("listening-try-again");
  await expect(retry).toBeVisible();
  await retry.focus();
  await page.keyboard.press("Enter");
  await retry.evaluate(el => (el as HTMLElement).click());
  await expect(page.getByTestId("problem-d")).toBeVisible();
  await expect(retry).toBeEnabled();
  const stop = page.getByTestId("stop-listening");
  await stop.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("after-card")).toBeVisible();
});
