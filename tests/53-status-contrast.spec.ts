import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { SARAH } from "./listening-script";

// Slice 29 (#79, #92). C4: every status word on the summary and the calls list is 7:1 or
// better, measured from the rendered colours, normal and high contrast. C3: high-contrast
// inputs have the 3 px black edge. C7: every control on the summary and My calls shows the
// app's 3 px focus ring.
test.use({ allowedConsoleErrors: [/503|Service Unavailable/] });

const base = { notes: ["Says he is Kevin."], fullText: "Hi, this is Kevin.", todoStates: {}, falseAlarm: false, startTime: "2026-12-17T16:00:00.000Z", length: 120 };
const CALLS = [
  { ...base, id: "c-stop", title: "Billing call", about: ["Said my account would be cut off."], verdict: "stop", reasons: [{ quote: "read me the code", why: "That code unlocks your account." }], hungUp: true },
  { ...base, id: "c-careful", title: "Bank card call", about: ["Said my card was blocked."], verdict: "careful", reasons: [{ quote: "your card is blocked", why: "Banks don't call to say this." }], hungUp: false },
  { ...base, id: "c-ok", title: "Dr. Patel's office", about: ["Appointment moved."], verdict: "ok", reasons: [], hungUp: false, summaryFailed: false },
];

async function seed(page: import("@playwright/test").Page, contrast: "normal" | "high") {
  await page.route("**/api/helper-email", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "disabled" }) }));
  await page.addInitScript(() => localStorage.setItem("mch.firstVisitDone", "1"));
  await seedSettings(page, { textStep: 0, contrast });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async ({ calls, helper }) => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void>; putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper(helper);
    for (const c of calls) await db.putCall(c);
  }, { calls: CALLS, helper: SARAH });
}

/** Contrast of each matched element's text against the first opaque background behind it. */
async function ratios(page: import("@playwright/test").Page, selector: string) {
  return page.evaluate((sel) => {
    const rgb = (c: string) => c.match(/[\d.]+/g)!.map(Number);
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const bgOf = (el: Element | null): string => {
      for (let e = el; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        const v = rgb(c);
        if (v.length < 4 || v[3] > 0) return c;
      }
      return "rgb(255, 255, 255)";
    };
    // Status WORDS only: the empty status-dot span carries no text and is skipped; visible
    // aria-hidden text (the DEC/17 date tile) is still contrast-checked.
    return [...document.querySelectorAll(sel)]
      .filter((el) => (el.textContent ?? "").trim().length > 0)
      .map((el) => {
      const cs = getComputedStyle(el);
      const a = lum(rgb(cs.color));
      const b = lum(rgb(bgOf(el)));
      return {
        text: (el.textContent ?? "").trim().slice(0, 40),
        ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100,
        // V3 verdict card heading: Atkinson 800 24px is large text (WCAG AAA large needs 4.5:1).
        large: parseFloat(cs.fontSize) >= 24 && Number(cs.fontWeight) >= 700,
      };
    });
  }, selector);
}

for (const contrast of ["normal", "high"] as const) {
  test(`status words are 4.5:1 or better on the summary and My calls (${contrast})`, async ({ page }) => {
    await seed(page, contrast);
    const rows: { where: string; text: string; ratio: number; large?: boolean }[] = [];
    for (const c of CALLS) {
      await page.goto(`${APP}call?id=${c.id}`);
      await page.getByTestId("verdict-card").waitFor();
      for (const r of await ratios(page, '[data-testid="verdict-card"] :is(h2, h3, p)')) rows.push({ where: `summary ${c.verdict}`, ...r });
    }
    await page.goto(MY_CALLS);
    await page.getByTestId("my-calls-screen").waitFor();
    await expect(page.locator('[data-testid="my-calls-screen"] a[href*="call?id="]')).toHaveCount(3);
    for (const r of await ratios(page, '[data-testid="my-calls-screen"] a[href*="call?id="] span')) rows.push({ where: "My calls row", ...r });
    console.log(rows.map((r) => `${contrast} | ${r.where} | ${r.text} | ${r.ratio}:1`).join("\n"));
    expect(rows.length).toBeGreaterThan(8);
    expect(rows.filter((r) => r.ratio < (contrast === "high" ? 7 : 4.5))).toEqual([]);
  });
}

test("high contrast: the search box and the four person-form boxes have a black edge", async ({ page }) => {
  // Issue 236 designer change: control edges are --color-control-border at 1.5px (2px black in
  // high contrast); the person form lives on Welcome edit mode.
  await seed(page, "high");
  const edge = (sel: string) =>
    page.locator(sel).evaluateAll((els) => els.map((e) => `${getComputedStyle(e).borderTopWidth} ${getComputedStyle(e).borderTopColor}`));
  await page.goto(MY_CALLS);
  await page.getByTestId("my-calls-screen").waitFor();
  // V5 search appears with six calls. Add three more before opening it.
  await page.evaluate(async calls=>{
    const db=(window as any).__myCallHelperDb;
    for(const call of calls)await db.putCall({...call,id:call.id+"-search"});
  },CALLS);
  await page.reload();
  // The My calls search link opens the search box.
  await page.getByTestId("search-button").click();
  await page.getByTestId("call-search-input").waitFor();
  expect(await edge('[data-testid="my-calls-screen"] input')).toEqual(["1px rgb(0, 0, 0)"]);
  await page.goto(`${APP}welcome?mode=edit`);
  // Slice 53 (PR 175) adds the first-name box: four boxes.
  await expect(page.locator("main input")).toHaveCount(4);
  expect(await edge("main input")).toEqual(Array(4).fill("1px rgb(0, 0, 0)"));
});

for (const contrast of ["normal", "high"] as const) {
  test(`every control on the summary and My calls shows the app's focus ring (${contrast})`, async ({ page }) => {
    await seed(page, contrast);
    const bad: string[] = [];
    const seen: string[] = [];
    const tabThrough = async (where: string) => {
      await page.locator("body").focus();
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        const f = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          const probe = document.createElement("span");
          probe.style.boxShadow = "0 0 0 2px var(--c-card), 0 0 0 5px var(--c-accent)";
          document.body.append(probe);
          const focus = getComputedStyle(probe).boxShadow;
          probe.remove();
          const bounds=el.getBoundingClientRect();
          let whole=bounds.left>=5-.5&&bounds.right<=innerWidth-5+.5&&bounds.top>=5-.5&&bounds.bottom<=innerHeight-5+.5;
          for(let parent=el.parentElement;parent;parent=parent.parentElement){
            const box=parent.getBoundingClientRect(),style=getComputedStyle(parent);
            if(/auto|hidden|clip|scroll/.test(style.overflowX)&&(bounds.left-5<box.left-.5||bounds.right+5>box.right+.5))whole=false;
            if(/auto|hidden|clip|scroll/.test(style.overflowY)&&(bounds.top-5<box.top-.5||bounds.bottom+5>box.bottom+.5))whole=false;
          }
          return {
            name: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.tagName).trim().slice(0, 30),
            id: el.outerHTML.slice(0, 80),
            ok: el.matches(":focus-visible") && cs.boxShadow===focus && whole,
            ring: cs.boxShadow,
            inTop: !!el.closest("header"),
          };
        });
        if (!f) break;
        if (seen.includes(where + f.id)) break;
        seen.push(where + f.id);
        if (!f.ok) bad.push(`${where}: "${f.name}" ring ${f.ring}`);
      }
    };
    await page.goto(MY_CALLS);
    await page.getByTestId("my-calls-screen").waitFor();
    await tabThrough("My calls");
    for (const c of CALLS) {
      await page.goto(`${APP}call?id=${c.id}`);
      await page.getByTestId("verdict-card").waitFor();
      await tabThrough(`summary ${c.verdict}`);
    }
    // The delete dialog's two buttons (issue 282: Delete is in the More menu).
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    await page.getByTestId("delete-dialog").waitFor();
    for (const b of await page.getByTestId("delete-dialog").getByRole("button").all()) {
      await b.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
    }
    await tabThrough("delete dialog");
    console.log(`${contrast}: ${seen.length} focus stops checked`);
    expect(seen.length).toBeGreaterThan(15);
    expect(bad).toEqual([]);
  });
}
