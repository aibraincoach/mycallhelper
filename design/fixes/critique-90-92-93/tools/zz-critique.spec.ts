import fs from "node:fs";
import { test } from "../../../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../../../tests/helpers";
import { openScripted, routeChecks, SARAH } from "../../../../tests/listening-script";
const OUT = "/home/user/crit2"; fs.mkdirSync(OUT, { recursive: true });
const CSS = fs.readFileSync("/tmp/brand-app.css", "utf8");
const cs = (sel: string, props: string[]) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const s = getComputedStyle(e); return Object.fromEntries(${JSON.stringify(props)}.map(p => [p, s.getPropertyValue(p)])); })()`;
async function brand(p: any, on: boolean) { if (on) await p.addStyleTag({ content: CSS }); await p.addStyleTag({ content: "nextjs-portal{display:none!important}" }); await p.waitForTimeout(300); }
for (const b of [false, true]) {
  test(`listen ${b}`, async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.addInitScript(() => localStorage.setItem("mch.firstVisitDone", "1"));
    await routeChecks(page, () => ({ level: "ok", notes: ["Says he is Dr. Patel's office."] }));
    await openScripted(page, { helper: SARAH });
    await brand(page, b);
    const r = { hearing: await page.evaluate(cs(".hearing-line", ["color"])), reminder: await page.evaluate(cs(".reminder", ["background-color", "border-top-color", "color"])), ok: await page.evaluate(cs(".status-card-ok", ["background-color"])) };
    fs.writeFileSync(`${OUT}/listen-${b}.json`, JSON.stringify(r, null, 1));
    await page.screenshot({ path: `${OUT}/listen-${b}.png` });
  });
  test(`mycalls hc ${b}`, async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "high" });
    await page.addInitScript(() => localStorage.setItem("mch.firstVisitDone", "1"));
    await page.goto(APP); await waitForHydration(page); await brand(page, b);
    const r = { search: await page.evaluate(cs("#call-search-input", ["border-top-width", "border-top-color"])), wave: await page.evaluate(cs("[class*=waveIcon]", ["color"])) };
    fs.writeFileSync(`${OUT}/mycalls-${b}.json`, JSON.stringify(r, null, 1));
    await page.screenshot({ path: `${OUT}/mycalls-hc-${b}.png` });
  });
  test(`welcome hc ${b}`, async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "high" });
    await page.goto(`${APP}welcome`); await waitForHydration(page); await brand(page, b);
    const r = await page.evaluate(() => [...document.querySelectorAll("input")].map(i => { const s = getComputedStyle(i); return [i.id, s.borderTopWidth, s.borderTopColor]; }));
    fs.writeFileSync(`${OUT}/welcome-${b}.json`, JSON.stringify(r));
  });
}
for (const q of ["call", "call?id=abc123"])
  test(`missing ${q}`, async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.addInitScript(() => localStorage.setItem("mch.firstVisitDone", "1"));
    await page.goto(`${APP}${q}`); await waitForHydration(page).catch(() => {}); await page.waitForTimeout(1500); await brand(page, true);
    fs.writeFileSync(`${OUT}/missing-${q.length}.txt`, await page.evaluate(() => document.querySelector("main")?.innerText ?? document.body.innerText));
    await page.screenshot({ path: `${OUT}/missing-${q.length}.png` });
  });
