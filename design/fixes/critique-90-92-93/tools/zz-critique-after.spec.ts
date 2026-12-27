import fs from "node:fs";
import { test } from "../../../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../../../tests/helpers";
import { openScripted, routeChecks, SARAH } from "../../../../tests/listening-script";
const OUT = "/home/user/crit2/after"; fs.mkdirSync(OUT, { recursive: true });
const BRAND = fs.readFileSync("/tmp/brand-app.css", "utf8");
const FIX = `
.hearing-line:not([data-state="quiet"]){color:var(--color-muted)!important}
[data-contrast="high"]{--color-control-border:#000000}
[data-contrast="high"] input:not([type="checkbox"]):not([type="radio"]){border-width:3px!important;border-color:#000!important}`;
const MISSING = `<div style="display:flex;flex-direction:column;gap:24px;max-width:720px;font-size:calc(var(--font-body)*var(--text-scale));line-height:1.35">
<h1 style="font-family:var(--font-display);font-weight:500;letter-spacing:-0.4px;margin:0;line-height:1.1;font-size:max(calc(var(--font-body)*var(--text-scale)),min(calc(var(--font-body)*var(--text-scale)*1.82),13vw))">I can't find this call</h1>
<p style="margin:0">Calls are saved only on the device that heard them.</p>
<a href="/mycallhelper" class="button button-primary" style="align-self:flex-start;text-decoration:none;display:inline-flex;align-items:center;font-size:calc(var(--font-body)*var(--text-scale))">Go to My calls</a>
</div>`;
async function style(p: any) { await p.addStyleTag({ content: BRAND + FIX + "nextjs-portal{display:none!important}" }); await p.waitForTimeout(300); }
const visited = (p: any) => p.addInitScript(() => localStorage.setItem("mch.firstVisitDone", "1"));
test.use({ deviceScaleFactor: 2 });
const L: [string, number, number, number, "normal" | "high"][] = [["listen-ipad", 1180, 820, 0, "normal"], ["listen-phone-200", 360, 780, 4, "normal"]];
for (const [id, w, h, step, c] of L) test(id, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await seedSettings(page, { textStep: step, contrast: c }); await visited(page);
  await routeChecks(page, () => ({ level: "ok", notes: ["Says he is Dr. Patel's office."] }));
  await openScripted(page, { helper: SARAH }); await page.getByText("I said it").click(); await page.waitForTimeout(400); await style(page);
  await page.screenshot({ path: `${OUT}/${id}.png` });
});
const H: [string, string, number, number, number][] = [["mycalls-hc-ipad", "", 1180, 820, 0], ["welcome-hc-ipad", "welcome", 1180, 820, 0], ["welcome-hc-phone-200", "welcome", 360, 780, 4], ["mycalls-hc-phone-200", "", 360, 780, 4]];
for (const [id, path, w, h, step] of H) test(id, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await seedSettings(page, { textStep: step, contrast: "high" }); if (path === "") await visited(page);
  await page.goto(`${APP}${path}`); await waitForHydration(page); await style(page);
  const r = await page.evaluate(() => [...document.querySelectorAll("input:not([type=checkbox])")].map(i => getComputedStyle(i).borderTopWidth + " " + getComputedStyle(i).borderTopColor));
  fs.writeFileSync(`${OUT}/${id}.json`, JSON.stringify(r));
  if (id.startsWith("mycalls")) await page.locator("#call-search-input").scrollIntoViewIfNeeded(); else await page.locator("input").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/${id}.png` });
});
const M: [string, number, number, number, "normal" | "high"][] = [["missing-ipad", 1180, 820, 0, "normal"], ["missing-phone-200", 360, 780, 4, "normal"], ["missing-ipad-hc", 1180, 820, 0, "high"], ["missing-laptop-200", 1366, 768, 4, "normal"], ["missing-phone-100", 360, 780, 0, "normal"], ["missing-ipad-p-200", 820, 1180, 4, "normal"]];
for (const [id, w, h, step, c] of M) test(id, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await seedSettings(page, { textStep: step, contrast: c }); await visited(page);
  await page.goto(`${APP}call?id=abc123`); await page.getByText("Call not found.").waitFor(); await style(page);
  await page.evaluate((html: string) => { const p = [...document.querySelectorAll("p")].find(e => e.textContent === "Call not found."); p!.outerHTML = html; }, MISSING);
  await page.waitForTimeout(200);
  const fit = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, btnBottom: Math.round(document.querySelector("a.button-primary")!.getBoundingClientRect().bottom) }));
  fs.writeFileSync(`${OUT}/${id}.json`, JSON.stringify(fit));
  await page.screenshot({ path: `${OUT}/${id}.png` });
});
