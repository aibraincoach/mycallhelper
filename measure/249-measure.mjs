// Slice 249: measure todo checkbox geometry (read-only). Keyless via testslot.
import { chromium } from "@playwright/test";
const BASE = process.env.MCH_BASE ?? "http://127.0.0.1:3261";
const browser = await chromium.launch();
try {
  for (const step of [0, 4]) {
    for (const w of [820, 360]) {
      const page = await browser.newPage({ viewport: { width: w, height: 800 } });
      await page.addInitScript((s) => {
        try { window.localStorage.setItem("mch.settings", JSON.stringify({ textStep: s, contrast: "normal" })); } catch {}
      }, step);
      await page.goto(`${BASE}/mycallhelper/`, { waitUntil: "domcontentloaded" });
      await page.locator('[data-testid="top-bar-title"], [data-testid="top-bar-my-calls"]').first().waitFor({ timeout: 15000 });
      await page.waitForFunction(() => typeof window.__myCallHelperDb !== "undefined", null, { timeout: 15000 });
      await page.evaluate(async () => {
        await window.__myCallHelperDb.putCall({
          id: "249-m", startTime: new Date(Date.now() - 360e4).toISOString(), length: 312,
          title: "Call from the bank", about: ["A question about a card"], notes: [],
          fullText: "Caller: hello.", verdict: "stop",
          reasons: [{ quote: "hello", why: "Pressure tactic." }],
          todoStates: { "Call your bank back on the number on your card": false, "Write down the number they called from": true },
          falseAlarm: false, hungUp: true,
        });
      });
      await page.goto(`${BASE}/mycallhelper/call?id=249-m`, { waitUntil: "domcontentloaded" });
      await page.getByTestId("call-summary").waitFor({ timeout: 15000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const rows = await page.evaluate(() => {
        const out = [];
        for (const li of Array.from(document.querySelectorAll('[data-testid="call-summary"] li'))) {
          const box = li.querySelector('input[type="checkbox"]');
          const label = li.querySelector("span");
          if (!box || !label) continue;
          const b = box.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(label);
          const rs = Array.from(range.getClientRects()).filter((r) => r.width > 0);
          const first = rs[0];
          const cs = getComputedStyle(box);
          out.push({
            text: label.innerText.slice(0, 40),
            boxLeft: Math.round(b.left), boxTop: Math.round(b.top),
            boxW: Math.round(b.width), boxH: Math.round(b.height),
            labelLeft: first ? Math.round(first.left) : null,
            labelTop: first ? Math.round(first.top) : null,
            gap: first ? Math.round(first.left - b.right) : null,
            topDelta: first ? Math.round(b.top - first.top) : null,
            marginTop: cs.marginTop, alignSelf: cs.alignSelf,
          });
        }
        return out;
      });
      console.log(`--- width ${w} textStep ${step} ---`);
      for (const r of rows) console.log(JSON.stringify(r));
      await page.close();
    }
  }
} finally {
  await browser.close();
}
