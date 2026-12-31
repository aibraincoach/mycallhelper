import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, proofPath, waitForHydration, writeProofText } from "./helpers";

// Slice 03 (Welcome). Each test maps to one SPEC proof-contract item (P1–P8).
// These start as a first-time visitor unless a test says otherwise.
test.use({ returningVisitor: false });

const WELCOME = "/welcome";
const EDIT = "/welcome?mode=edit";

type Helper = { name: string; email: string; phone: string };

async function getHelper(page: Page): Promise<Helper | undefined> {
  return page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    return db.getHelper();
  });
}

async function setHelper(page: Page, helper: Helper): Promise<void> {
  await page.evaluate(async (value) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper(value);
  }, helper);
}

/** Become a returning visitor from inside the page (for tests that start first-time). */
async function finishFirstVisit(page: Page): Promise<void> {
  await page.evaluate(() => window.localStorage.setItem("mch.firstVisitDone", "1"));
}

const formButtons = (page: Page) => page.getByTestId("helper-form").locator("[data-v5-button]");

test("P1: a first visit opens the front page; Try a sample call starts the sample; a reload opens My calls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const first = await page.goto(APP);

  // The bare root shows the front page directly: 200, no redirect, URL stays "/".
  expect(first?.status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Put the call on speaker. I'll listen and tell you if it sounds like a scam." }),
  ).toBeVisible();
  // No flash of My calls on the way.
  await expect(page.getByRole("heading", { name: "My calls" })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p1-01-first-visit-opens-welcome.png"), fullPage: true });

  await page.getByTestId("welcome-try-sample").click();
  await expect(page).toHaveURL(/\/(demo|listening)/);
  expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
  await page.goto(MY_CALLS);
  await expect(page).toHaveURL(/\/my-calls$/);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p1-02-after-sample-my-calls.png"), fullPage: true });

  await page.reload();
  await expect(page).toHaveURL(/\/my-calls$/);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p1-03-reload-opens-my-calls.png"), fullPage: true });
});

test("P2: the front-page copy is exact", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);

  // The signed V5 overview keeps the literal promise and examples, no carousel.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Put the call on speaker. I'll listen and tell you if it sounds like a scam.",
  );
  const front = page.getByTestId("front-page");
  await expect(front).toBeVisible();
  await expect(front).toContainText("Free. No sign-in. I don't keep a recording. Your notes are saved on your device.");
  await expect(front.locator('[data-v5-page-dock] [data-v5-button]')).toHaveText(["Try a sample call", "Start a real call"]);
  await expect(page.getByTestId("front-example-stop")).toContainText("They asked for the code the bank texted you. A real bank never asks for it.");
  await expect(page.getByTestId("front-example-note").last()).toContainText("Asks you to read back the code the bank texted you.");
  await expect(page.getByTestId("front-stat")).toHaveCount(3);
  await expect(page.getByTestId("front-privacy")).toContainText("Who listens");
  await expect(page.getByRole("button", { name: /Skip|Next|Back/ })).toHaveCount(0);
  await expect(page.getByLabel("Their name")).toHaveCount(0);

  // Plain words only (packet §1 rule 5).
  // The signed maker attribution uses the foundation's proper name.
  const text = (await page.locator("main").innerText()).replace("AI Braintrust Foundation", "").toLowerCase();
  for (const banned of [" ai ", "transcript", "session", "analysis", "sync"]) {
    expect(` ${text} `).not.toContain(banned);
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p2-welcome-copy.png"), fullPage: true });
});

test("P2: the edit form keeps all four input types and their accessible hint lines", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(EDIT);
  await waitForHydration(page);
  const form = page.getByTestId("helper-form");
  await expect(form.locator("input")).toHaveCount(4);
  expect(await form.locator("input").evaluateAll(inputs => inputs.map(input => input.getAttribute("name")))).toEqual(["name", "phone", "email", "personFirstName"]);
  for (const [label, type, hint] of [
    ["Their name", "text", "For example, Sarah"],
    ["Their email", "email", "For example, name@example.com"],
    ["Their phone number (optional)", "tel", "So you can call them"],
    ["Your first name (optional)", "text", "So they know the email is about you"],
  ] as const) {
    const box = form.getByLabel(label);
    await expect(box).toHaveAttribute("type", type);
    await expect(box).not.toHaveAttribute("placeholder", /.*/);
    await expect(box).toHaveAccessibleDescription(hint);
    const id = await box.getAttribute("aria-describedby");
    expect(id).toBeTruthy();
    const hintLine = form.locator(`[id="${id}"]`);
    await expect(hintLine).toHaveAttribute("data-hint");
    await expect(hintLine).toHaveText(hint);
    const sitsAbove = await box.evaluate((el) => {
      const hint = document.getElementById(el.getAttribute("aria-describedby")!)!;
      return hint.getBoundingClientRect().bottom <= el.getBoundingClientRect().top + 0.5;
    });
    expect(sitsAbove, `${label}: its hint sits above the field`).toBe(true);
  }
});

test("P4: typing in edit mode then Cancel stores no helper", async ({ page }) => {
  await page.goto(EDIT);
  await waitForHydration(page);
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByLabel("Their phone number (optional)").fill("416-555-0123");
  await page.getByLabel("Your first name (optional)").fill("Zoë");
  await page.getByTestId("welcome-not-now").click();
  await expect(page).toHaveURL(/\/my-calls$/);
  await waitForHydration(page);
  expect(await getHelper(page)).toBeUndefined();
});

test("P3: a valid helper is stored and shown; an invalid email shows the error and stores nothing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  // Issue 236: the person form lives on Welcome edit mode, opened from My calls.
  await page.goto(`${WELCOME}?mode=edit`);

  const name = page.getByLabel("Their name");
  const email = page.getByLabel("Their email");
  const phone = page.getByLabel("Their phone number (optional)");
  const save = page.getByRole("button", { name: "Save" });
  // Not getByRole("alert"): Next.js renders its own empty role="alert" route
  // announcer. Target the error and assert its role separately.
  const error = page.getByTestId("email-error");

  // Each invalid combination: the one packet error, nothing stored, still on Welcome.
  const invalid: Array<[string, string]> = [
    ["Sarah", "sarah-at-example"],
    ["Sarah", ""],
    ["Sarah", "sarah@example"],
  ];
  for (const [n, e] of invalid) {
    await name.fill(n);
    await email.fill(e);
    await save.click();
    await expect(error).toHaveText("Please check the email address.");
    await expect(error).toHaveAttribute("role", "alert");
    await expect(email).toHaveAttribute("aria-invalid", "true");
    const describedBy = await email.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    // Large-print look (issue 94): the box is described by its hint line first, then the error.
    expect(describedBy!.split(/\s+/)).toHaveLength(2);
    const [hintId, errorId] = describedBy!.split(/\s+/);
    await expect(page.locator(`[id="${hintId}"]`)).toHaveAttribute("data-hint");
    await expect(page.locator(`[id="${errorId}"]`)).toHaveText("Please check the email address.");
    await expect(page).toHaveURL(/\/\?mode=edit$/);
    expect(await getHelper(page)).toBeUndefined();
  }
  // A valid email with no name: the name box is flagged, not the email (slice 35 review of #133).
  await name.fill("");
  await email.fill("sarah@example.com");
  await save.click();
  await expect(page.getByTestId("name-error")).toHaveText("Please add their name.");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toBeFocused();
  await expect(error).toHaveCount(0);
  await expect(email).toHaveAttribute("aria-invalid", "false");
  expect(await getHelper(page)).toBeUndefined();
  await name.fill("Sarah");
  await expect(page.getByTestId("name-error")).toHaveCount(0);
  // Back to the last invalid case above, so the proof capture below is unchanged.
  await email.fill("sarah@example");
  await save.click();
  await expect(error).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p3-01-invalid-email-error.png"), fullPage: true });

  // Typing clears the error.
  await email.fill("sarah@example.com");
  await expect(error).toHaveCount(0);

  await name.fill("  Sarah  ");
  await phone.fill("416-555-0123");
  await save.click();

  await expect(page).toHaveURL(/\/my-calls$/);
  expect(await getHelper(page)).toEqual({
    name: "Sarah",
    email: "sarah@example.com",
    phone: "416-555-0123",
  });
  // The signed V5 helper row is shown once a call exists.
  await expect(page.getByTestId("helper-line")).toHaveCount(0);
  await page.evaluate(async () => {
    const db = (window as any).__myCallHelperDb;
    await db.putCall({ id: "p3-call", startTime: new Date().toISOString(), length: 60, title: "Bank check", about: ["Confirmed balance."], notes: [], fullText: "Confirmed balance.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false });
  });
  await page.reload();
  await expect(page.getByTestId("helper-line")).toContainText("Your person · Sarah");
  await expect(page.getByTestId("helper-line")).toContainText("sarah@example.com");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p3-02-valid-helper-saved.png"), fullPage: true });
});

test("P3b: a failed save says so, stays on Welcome and stores nothing new", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(`${WELCOME}?mode=edit`);
  await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();

  // Force every IndexedDB write to fail, the way a full or blocked store would.
  await page.evaluate(() => {
    const fail = () => {
      throw new DOMException("Forced failure for the test", "QuotaExceededError");
    };
    IDBObjectStore.prototype.put = fail as typeof IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.delete = fail as typeof IDBObjectStore.prototype.delete;
  });

  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByRole("button", { name: "Save" }).click();

  // Not getByRole("alert"): Next.js renders its own empty role="alert" route
  // announcer on every page. Target the error, then check its role.
  const saveError = page.getByTestId("save-error");
  await expect(saveError).toHaveText("I couldn't save that. Please try again.");
  await expect(saveError).toHaveAttribute("role", "alert");
  await expect(page).toHaveURL(/\/\?mode=edit$/);
  await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  expect(await getHelper(page)).toBeUndefined();
  expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBeNull();
  // The click scrolled the page; a full-page capture would otherwise draw the
  // sticky top bar at that scroll offset, mid-page.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p3-03-save-failure-not-silent.png"), fullPage: true });

  // Editing a field clears the message, ready to try again.
  await page.getByLabel("Their name").fill("Sarah L");
  await expect(saveError).toHaveCount(0);
});

test("P4: Try a sample call stores no helper and marks the first visit done", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);

  // Issue 263: no form on the front page; Try a sample call is the one main action.
  await page.getByTestId("welcome-try-sample").click();

  await expect(page).toHaveURL(/\/(demo|listening)/);
  expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
  expect(await getHelper(page)).toBeUndefined();
  await page.goto(MY_CALLS);
  // Issue 263 gap (c): no person button on empty My calls when no helper or call exists.
  await expect(page.getByTestId("helper-line")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p4-try-sample-stores-no-helper.png"), fullPage: true });
});

test("P5: the first visit has Try a sample call first and no blocking step", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const presses: string[] = [];

  const first = await page.goto(APP);
  expect(first?.status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);
  // Nothing to dismiss, no required field, no carousel: Try a sample call is ready immediately.
  const start = page.getByTestId("welcome-try-sample");
  await expect(start).toBeEnabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Skip|Next|Back/ })).toHaveCount(0);
  // Owner order 2026-12-21: / is the product overview, so the first two links are its hero buttons.
  await expect(page.locator("main [data-v5-page-dock] [data-v5-button]")).toHaveText(["Try a sample call", "Start a real call"]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p5-01-welcome-no-blocking-step.png"), fullPage: true });

  await start.click();
  presses.push("Try a sample call");

  await expect(page).toHaveURL(/\/(demo|listening)/);
  expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
  await page.goto(MY_CALLS);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p5-02-my-calls-after-one-press.png"), fullPage: true });

  expect(presses).toEqual(["Try a sample call"]);
  writeProofText(
    "p5-press-log.txt",
    [
      "First visit -> front page (no blocking step, no carousel) -> Try a sample call -> sample call",
      `Presses from the front page to the sample call: ${presses.length} (${presses.join(", ")})`,
      'The rest of the four-press path ("Start listening", "Continue", "Allow") is captured in the listening slice (#7/#20), per SPEC proof item 5 (PM decision A) and packet §7 as amended (D1).',
    ].join("\n"),
  );
});

test.describe("P6: edit mode from each My calls link", () => {
  // Issue 282: "How to use this" links to /help, which lands with issue 283; allow its 404 for now.
  test.use({ allowedConsoleErrors: [/404/] });

test("prefilled, My calls in the top bar, Save and Cancel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(MY_CALLS);
  await finishFirstVisit(page);
  await setHelper(page, { name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
  // Issue 263 gap (c): "Your person" stays shown once a call exists, even after clearing the helper.
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall({
      id: "p6-call",
      startTime: new Date().toISOString(),
      length: 60,
      title: "Bank check",
      about: ["Confirmed balance."],
      notes: [],
      fullText: "Confirmed balance.",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
  });

  const openFrom = async (testId: string) => {
    await page.goto(MY_CALLS);
    await page.getByTestId(testId).click();
    await expect(page).toHaveURL(/\/\?mode=edit$/);
  };

  const expectEditMode = async () => {
    await expect(page.getByTestId("top-bar-my-calls")).toHaveText("My calls");
    // Granola top bar: the wordmark stays on the left; My calls and Aa sit on the right.
    await expect(page.getByTestId("top-bar-title")).toHaveText("My Call Helper");
    await expect(formButtons(page)).toHaveText(["Save", "Cancel"]);
  };

  // 1. "Change": prefilled; editing and saving returns to My calls.
  await openFrom("helper-line");
  await expectEditMode();
  await expect(page.getByLabel("Their name")).toHaveValue("Sarah");
  await expect(page.getByLabel("Their email")).toHaveValue("sarah@example.com");
  await expect(page.getByLabel("Their phone number (optional)")).toHaveValue("416-555-0123");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p6-01-edit-mode-from-change.png"), fullPage: true });
  await page.getByLabel("Their name").fill("Sarah Lee");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/my-calls$/);
  await expect(page.getByTestId("helper-line")).toContainText("Sarah Lee");
  await expect(page.getByTestId("helper-line")).toContainText("Your person · ");

  // 2. Issue 282 item 6: the how-to link moved to Help; the top-bar "?" opens Help, and the
  //    top-bar "My calls" button returns.
  await expect(page.getByTestId("how-to-use")).toHaveCount(0);
  await page.getByTestId("top-bar-help").click();
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.getByTestId("help-screen")).toBeVisible();
  await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
  await page.getByTestId("top-bar-my-calls").click();
  await expect(page).toHaveURL(/\/my-calls$/);
  await expect(page.getByTestId("helper-line")).toContainText("Sarah Lee");
  await expect(page.getByTestId("helper-line")).toContainText("Your person · ");

  // 3. Clearing every field and saving removes the helper (clearHelper).
  await openFrom("helper-line");
  await page.getByLabel("Their name").fill("");
  await page.getByLabel("Their email").fill("");
  await page.getByLabel("Their phone number (optional)").fill("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("helper-line")).toContainText("Add someone to call");
  expect(await getHelper(page)).toBeUndefined();

  // 4. "Add a helper": edit mode with empty fields; saving stores the helper.
  await openFrom("helper-line");
  await expectEditMode();
  await expect(page.getByLabel("Their name")).toHaveValue("");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p6-02-edit-mode-from-add-a-helper.png"), fullPage: true });
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("helper-line")).toContainText("Sarah");
  await expect(page.getByTestId("helper-line")).toContainText("Your person · ");

  // Edit mode never touches the first-visit flag.
  expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
});
});

// P7: the four packet §0 surfaces x 100%/200% x high contrast off/on, for
// Welcome (first visit and edit mode) and My calls.
const SURFACES = [
  { name: "1180x820", width: 1180, height: 820 },
  { name: "820x1180", width: 820, height: 1180 },
  { name: "1366x768", width: 1366, height: 768 },
  { name: "360x780", width: 360, height: 780 },
];
const SCREENS = [
  { name: "welcome", path: WELCOME, returning: false },
  { name: "welcome-edit", path: EDIT, returning: true },
  { name: "my-calls", path: MY_CALLS, returning: true },
];

for (const screen of SCREENS) {
  for (const surface of SURFACES) {
    for (const step of [0, 4]) {
      for (const contrast of ["normal", "high"] as const) {
        const label = `${screen.name}-${surface.name}-${step === 0 ? 100 : 200}-${contrast}`;
        test(`P7: ${label} has no clipped or overlapping content`, async ({ page }) => {
          await page.setViewportSize({ width: surface.width, height: surface.height });
          await page.addInitScript(
            ({ s, c, returning }) => {
              try {
                window.localStorage.setItem("mch.settings", JSON.stringify({ textStep: s, contrast: c }));
                if (returning) window.localStorage.setItem("mch.firstVisitDone", "1");
              } catch {
                // about:blank: storage access is denied; nothing to seed.
              }
            },
            { s: step, c: contrast, returning: screen.returning },
          );
          await page.goto(screen.path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(page.locator("html")).toHaveAttribute("data-contrast", contrast);
          await waitForHydration(page);

          const m = await page.evaluate(() => {
            const rect = (el: Element) => el.getBoundingClientRect();
            const bar = document.querySelector('[data-testid="top-bar"]')!;
            const visible = (el: Element) => {
              const r = rect(el);
              const st = getComputedStyle(el);
              return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
            };
            const controls = Array.from(document.querySelectorAll("button, a, input"))
              .filter(visible)
              .map((el) => {
                const r = rect(el);
                return {
                  name: (el as HTMLElement).innerText?.trim() || (el as HTMLInputElement).name || el.tagName,
                  inBar: bar.contains(el),
                  isBrand: el.matches('[data-testid="top-bar-brand"]'),
                  requiresTap: bar.contains(el) || el.matches("button,input,[data-v5-button]") || !!el.closest('[data-testid="helper-line"]'),
                  w: r.width,
                  brandHit: el.matches('[data-testid="top-bar-brand"][data-mark-only="true"]') ? el.contains(document.elementFromPoint(r.left-5.9,(r.top+r.bottom)/2)) && el.contains(document.elementFromPoint(r.right+5.9,(r.top+r.bottom)/2)) : null,
                  h: r.height,
                  left: r.left,
                  right: r.right,
                  top: r.top,
                  bottom: r.bottom,
                };
              });
            // Issue 233: the Aa panel's Language row is a <label> inside the closed panel; it is
            // not a page label until the panel opens.
            const labels = Array.from(document.querySelectorAll("label"))
              .filter((l) => !l.closest('[data-testid="readability-controls"][data-open="false"]'))
              .map((l) => ({
              text: l.textContent,
              visible: visible(l),
              clipped: l.scrollWidth > l.clientWidth + 1,
            }));
            const barLeft = (bar.querySelector('[data-testid="top-bar-brand"]') ?? bar.firstElementChild) as HTMLElement;
            return {
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
              barHeight: rect(bar).height,
              barScroll: (bar as HTMLElement).scrollWidth,
              barClient: (bar as HTMLElement).clientWidth,
              barLeftScroll: barLeft.scrollWidth,
              barLeftClient: barLeft.clientWidth,
              markOnly: barLeft.dataset.markOnly === "true",
              controls,
              labels,
            };
          });

          // No horizontal scroll, nothing pushed off the side.
          expect(m.scrollWidth).toBeLessThanOrEqual(m.innerWidth);
          // All three migrated screens now share the signed 72px V5 header.
          expect(m.barHeight).toBe(72);
          expect(m.barScroll).toBeLessThanOrEqual(m.barClient + 1);
          expect(m.barLeftScroll).toBeLessThanOrEqual(m.barLeftClient + (m.markOnly ? 7 : 1));
          // Every control is at least 44x44 and inside the viewport.
          for (const c of m.controls) {
            // Inline citations and reporting links sit inside prose; controls
            // and header/row actions retain the tap-size check.
            if (c.requiresTap) {
              expect.soft(c.h, `${c.name} height`).toBeGreaterThanOrEqual(44);
              if(c.brandHit!==null) expect.soft(c.brandHit,`${c.name}: actual 44px hit width`).toBe(true);
              else expect.soft(c.w, `${c.name} width`).toBeGreaterThanOrEqual(44);
            }
            expect.soft(c.left, `${c.name} left`).toBeGreaterThanOrEqual(0);
            expect.soft(c.right, `${c.name} right`).toBeLessThanOrEqual(m.innerWidth + 0.5);
          }
          // Controls in the bar do not overlap each other.
          const inBar = m.controls.filter((c) => c.inBar);
          for (let i = 0; i < inBar.length; i += 1) {
            for (let j = i + 1; j < inBar.length; j += 1) {
              const a = inBar[i];
              const b = inBar[j];
              const overlap =
                a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
              expect.soft(overlap, `${a.name} overlaps ${b.name}`).toBe(false);
            }
          }
          // PM decision 8 (app-wide): no word breaks mid-word. Per-character
          // line-break scan (the reviewer's midword-scan.js, adapted to a page).
          // Slice 45 (issue 140): the shared scan, whose only exemption is the phone email hint.
          expect.soft(await midWordBreaks(page), "words broken mid-word").toEqual([]);

          // Every field label is visible and not clipped.
          for (const l of m.labels) {
            expect.soft(l.visible, `label ${l.text}`).toBe(true);
            expect.soft(l.clipped, `label ${l.text} clipped`).toBe(false);
          }

          await page.screenshot({ path: proofPath(`p7-${label}.png`), fullPage: true });
        });
      }
    }
  }
}

test.describe("P8: every rendered button and link does what its label says", () => {
  // Issue 282: "How to use this" links to /help, which lands with issue 283; allow its 404 for now.
  test.use({ allowedConsoleErrors: [/404/] });
  test("every rendered button and link does what its label says", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const exercised: string[] = [];

  // Front page, first visit (issue 263): the one main action (Try a sample call), and no
  // "My calls" button yet (it would only bounce back here).
  await page.goto(WELCOME);
  await expect(page.getByTestId("top-bar-my-calls")).toHaveCount(0);
  await expect(page.locator("main [data-v5-page-dock] [data-v5-button]")).toHaveText(["Try a sample call", "Start a real call"]);
  await expect(page.getByTestId("welcome-try-sample")).toBeVisible();

  await page.getByTestId("welcome-try-sample").click();
  exercised.push("Try a sample call -> sample call, first visit done, nothing stored");
  await expect(page).toHaveURL(/\/(demo|listening)/);
  expect(await getHelper(page)).toBeUndefined();
  await page.goto(MY_CALLS);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await expect(page.getByTestId("call-list-empty")).toBeVisible();

  // Empty My calls with no calls/person: hides person button; shows sample demo link and footer link.
  await expect(page.getByTestId("helper-line")).toHaveCount(0);
  const links = (await page.locator("main a").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  expect(links).toContain("Try a sample call");
  expect(links).not.toContain("How to use this");
  await page.getByRole("link", { name: "Try a sample call" }).click();
  exercised.push("Try a sample call -> listening demo");
  await expect(page).toHaveURL(/\/listening/);
  await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true");
  await page.goto(MY_CALLS);
  exercised.push("My calls reload after sample demo entry");

  // Once the first call exists, the "Add someone to call" row appears and opens Welcome edit mode.
  await expect(page.getByTestId("helper-line")).toContainText("Add someone to call");
  await page.getByTestId("helper-line").click();
  exercised.push("Add someone to call -> Welcome edit mode");
  await expect(page).toHaveURL(/mode=edit$/);
  await page.getByTestId("top-bar-my-calls").click();
  exercised.push("Top bar My calls -> My calls");
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();

  await expect(page.getByTestId("how-to-use")).toHaveCount(0);
  await page.getByTestId("top-bar-help").click();
  exercised.push("Top bar Help -> Help (/help)");
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.getByTestId("help-screen")).toBeVisible();
  await page.getByTestId("top-bar-my-calls").click();
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();

  await page.getByTestId("helper-line").click();
  exercised.push("Add your person -> Welcome edit mode");
  await expect(page).toHaveURL(/mode=edit$/);
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByRole("button", { name: "Save" }).click();
  exercised.push("Save changes -> stores helper, My calls");
  await expect(page.getByTestId("helper-line")).toContainText("Sarah");
  await expect(page.getByTestId("helper-line")).toContainText("Your person · ");

  await page.getByTestId("helper-line").click();
  exercised.push("Change -> Welcome edit mode, prefilled");
  await expect(page.getByLabel("Their email")).toHaveValue("sarah@example.com");

  // "Try a sample call" is exercised in P1, P4 and P5; the readability controls in
  // the foundation suite (06-controls.spec.ts), and they are unchanged here.
  writeProofText(
    "p8-controls-exercised.txt",
    [
      ...exercised,
      "Try a sample call -> sample call, nothing stored (P1, P4, P5)",
      "Smaller text / Bigger text / High contrast -> foundation suite 06-controls.spec.ts",
    ].join("\n"),
  );
});
});
