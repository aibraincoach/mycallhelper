import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "proof", "slice-11-demo");
const CANVAS = process.env.MCH_CANVAS_PORT ?? "3199";
const HOST = "127.0.0.1";

const VIEWPORTS = [
  { name: "360", width: 360, height: 780 },
  { name: "1280", width: 1280, height: 820 },
] as const;

test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

for (const vp of VIEWPORTS) {
  for (const text of ["100", "200"] as const) {
    test(`side-by-side PhoneHomeEmpty ${vp.name} ${text}%`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.addInitScript(() => localStorage.setItem("mch.firstVisitDone", "1"));
      await page.goto("/mycallhelper/");
      await page.evaluate((step) => document.documentElement.setAttribute("data-text-step", step), text === "200" ? "4" : "0");
      await expect(page.getByTestId("try-sample-call")).toBeVisible({ timeout: 60_000 });
      const appShot = path.join(OUT, `app-home-empty-${vp.name}-${text}.png`);
      await page.screenshot({ path: appShot, fullPage: true });
      await page.goto(`http://${HOST}:${CANVAS}/PhoneHomeEmpty.dc.html`);
      const art = path.join(OUT, `artboard-home-empty-${vp.name}-${text}.png`);
      await page.screenshot({ path: art, fullPage: true });
    });
  }
}

test("side-by-side PhoneListenSample 360", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript(() => {
    localStorage.setItem("mch.firstVisitDone", "1");
    sessionStorage.setItem("mch.demoSamplePending", "1");
  });
  await page.goto("/mycallhelper/listening");
  await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true", { timeout: 60_000 });
  await page.screenshot({ path: path.join(OUT, "app-listen-sample-360.png"), fullPage: true });
  await page.goto(`http://${HOST}:${CANVAS}/PhoneListenSample.dc.html`);
  await page.screenshot({ path: path.join(OUT, "artboard-listen-sample-360.png"), fullPage: true });
});