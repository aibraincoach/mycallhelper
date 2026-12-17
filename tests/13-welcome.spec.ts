import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, proofPath, waitForHydration, writeProofText } from "./helpers";

// Slice 03 (Welcome). Each test maps to one SPEC proof-contract item (P1–P8).
// These start as a first-time visitor unless a test says otherwise.
test.use({ returningVisitor: false });

const WELCOME = "/mycallhelper/welcome";
const EDIT = "/mycallhelper/welcome?mode=edit";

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

const formButtons = (page: Page) => page.getByTestId("helper-form").getByRole("button");

test("P1: a first visit opens Welcome; Skip for now opens My calls; a reload opens My calls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(APP);

  await expect(page).toHaveURL(/\/mycallhelper\/welcome$/);
  await expect(page.getByRole("heading", { level: 1, name: "Welcome to My Call Helper" })).toBeVisible();
  // No flash of My calls on the way.
  await expect(page.getByRole("heading", { name: "My calls" })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p1-01-first-visit-opens-welcome.png"), fullPage: true });

  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p1-02-after-skip-my-calls.png"), fullPage: true });

  await page.reload();
  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p1-03-reload-opens-my-calls.png"), fullPage: true });
});

test("P2: the Welcome copy is exact", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome to My Call Helper");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "How it works",
    "Good to know",
    "Say this when you start listening",
    "Someone I can warn for you (optional)",
  ]);
  await expect(page.getByTestId("how-it-works").locator("li")).toHaveText([
    "When you're on a phone call, turn on the speaker on your phone.",
    "Put the phone next to this screen and press Start listening.",
    "I'll write notes as you talk and warn you if it sounds like a scam.",
  ]);
  await expect(page.getByTestId("how-it-works")).toHaveJSProperty("tagName", "OL");
  await expect(page.getByTestId("good-to-know").locator("li").filter({ visible: true })).toHaveText([
    "What I hear is sent over the internet so I can write notes. I don't keep the recording.",
    "Your notes are saved on this computer or tablet only. If you clear your browser's history, they will be deleted.",
    "I can make mistakes. If you're not sure about a call, hang up and call back on a number you trust, like the one on your bill or bank card.",
  ]);
  await expect(page.getByTestId("say-this-card")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Say this when you start listening" })).toBeVisible();
  await expect(page.getByTestId("say-this-quote")).toHaveText(
    "“Just so you know, this call is being recorded.”",
  );
  await expect(
    page.getByText("Some places require it. A scammer may hang up when they hear it."),
  ).toBeVisible();
  await expect(
    page.getByText("If a call sounds like a scam, I'll email this person so they can check on you."),
  ).toBeVisible();
  await expect(page.getByLabel("Their name")).toHaveAttribute("type", "text");
  await expect(page.getByLabel("Their name")).toHaveAttribute("placeholder", "For example, Sarah");
  await expect(page.getByLabel("Their email")).toHaveAttribute("type", "email");
  await expect(page.getByLabel("Their email")).toHaveAttribute("placeholder", "name@example.com");
  await expect(page.getByLabel("Their phone number (optional)")).toHaveAttribute("type", "tel");
  await expect(page.getByLabel("Their phone number (optional)")).toHaveAttribute(
    "placeholder",
    "So you can call them",
  );
  await expect(formButtons(page)).toHaveText(["Save and continue", "Skip for now"]);

  // Plain words only (packet §1 rule 5).
  const text = (await page.locator("main").innerText()).toLowerCase();
  for (const banned of [" ai ", "transcript", "session", "analysis", "sync"]) {
    expect(` ${text} `).not.toContain(banned);
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p2-welcome-copy.png"), fullPage: true });
});

test("P3: a valid helper is stored and shown; an invalid email shows the error and stores nothing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);

  const name = page.getByLabel("Their name");
  const email = page.getByLabel("Their email");
  const phone = page.getByLabel("Their phone number (optional)");
  const save = page.getByRole("button", { name: "Save and continue" });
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
    await expect(page.locator(`[id="${describedBy}"]`)).toHaveText("Please check the email address.");
    await expect(page).toHaveURL(/\/mycallhelper\/welcome$/);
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

  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  await expect(page.getByTestId("helper-line")).toHaveText("Your helper: Sarah Change");
  expect(await getHelper(page)).toEqual({
    name: "Sarah",
    email: "sarah@example.com",
    phone: "416-555-0123",
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p3-02-valid-helper-saved.png"), fullPage: true });
});

test("P3b: a failed save says so, stays on Welcome and stores nothing new", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);
  await expect(page.getByRole("button", { name: "Save and continue" })).toBeEnabled();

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
  await page.getByRole("button", { name: "Save and continue" }).click();

  // Not getByRole("alert"): Next.js renders its own empty role="alert" route
  // announcer on every page. Target the error, then check its role.
  const saveError = page.getByTestId("save-error");
  await expect(saveError).toHaveText("Couldn't save. Try again");
  await expect(saveError).toHaveAttribute("role", "alert");
  await expect(page).toHaveURL(/\/mycallhelper\/welcome$/);
  await expect(page.getByRole("button", { name: "Save and continue" })).toBeEnabled();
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

test("P4: Skip for now stores no helper and reaches My calls", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(WELCOME);

  // Even with something typed, Skip saves nothing.
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByRole("button", { name: "Skip for now" }).click();

  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  await expect(page.getByTestId("helper-line")).toHaveText("No helper set up. Add a helper");
  expect(await getHelper(page)).toBeUndefined();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p4-skip-stores-no-helper.png"), fullPage: true });
});

test("P5: first visit to My calls is one press with no blocking step", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const presses: string[] = [];

  await page.goto(APP);
  await expect(page).toHaveURL(/\/mycallhelper\/welcome$/);
  // Nothing to dismiss, no required field: "Skip for now" is ready immediately.
  const skip = page.getByRole("button", { name: "Skip for now" });
  await expect(skip).toBeEnabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p5-01-welcome-no-blocking-step.png"), fullPage: true });

  await skip.click();
  presses.push("Skip for now");

  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p5-02-my-calls-after-one-press.png"), fullPage: true });

  expect(presses).toEqual(["Skip for now"]);
  writeProofText(
    "p5-press-log.txt",
    [
      "First visit -> Welcome (no blocking step) -> My calls",
      `Presses from Welcome to My calls: ${presses.length} (${presses.join(", ")})`,
      'The rest of the four-press path ("Start listening", "Continue", "Allow") is captured in the listening slice (#7/#20), per SPEC proof item 5 (PM decision A) and packet §7 as amended (D1).',
    ].join("\n"),
  );
});

test("P6: edit mode from each My calls link: prefilled, My calls in the top bar, only Save changes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(APP);
  await finishFirstVisit(page);
  await setHelper(page, { name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });

  const openFrom = async (testId: string) => {
    await page.goto(APP);
    await page.getByTestId(testId).click();
    await expect(page).toHaveURL(/\/mycallhelper\/welcome\?mode=edit$/);
  };

  const expectEditMode = async () => {
    await expect(page.getByTestId("top-bar-my-calls")).toHaveText("My calls");
    await expect(page.getByTestId("top-bar-title")).toHaveCount(0);
    await expect(formButtons(page)).toHaveText(["Save changes"]);
  };

  // 1. "Change": prefilled; editing and saving returns to My calls.
  await openFrom("helper-change");
  await expectEditMode();
  await expect(page.getByLabel("Their name")).toHaveValue("Sarah");
  await expect(page.getByLabel("Their email")).toHaveValue("sarah@example.com");
  await expect(page.getByLabel("Their phone number (optional)")).toHaveValue("416-555-0123");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p6-01-edit-mode-from-change.png"), fullPage: true });
  await page.getByLabel("Their name").fill("Sarah Lee");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  await expect(page.getByTestId("helper-line")).toHaveText(
    "Your helper: Sarah Lee Change",
  );

  // 2. "How to use this": same edit mode, prefilled. The top-bar "My calls"
  //    button leaves without saving.
  await openFrom("how-to-use");
  await expectEditMode();
  await expect(page.getByLabel("Their name")).toHaveValue("Sarah Lee");
  await page.getByLabel("Their name").fill("Not saved");
  await page.getByTestId("top-bar-my-calls").click();
  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  await expect(page.getByTestId("helper-line")).toHaveText(
    "Your helper: Sarah Lee Change",
  );

  // 3. Clearing every field and saving removes the helper (clearHelper).
  await openFrom("helper-change");
  await page.getByLabel("Their name").fill("");
  await page.getByLabel("Their email").fill("");
  await page.getByLabel("Their phone number (optional)").fill("");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("helper-line")).toHaveText("No helper set up. Add a helper");
  expect(await getHelper(page)).toBeUndefined();

  // 4. "Add a helper": edit mode with empty fields; saving stores the helper.
  await openFrom("helper-add");
  await expectEditMode();
  await expect(page.getByLabel("Their name")).toHaveValue("");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: proofPath("p6-02-edit-mode-from-add-a-helper.png"), fullPage: true });
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("helper-line")).toHaveText("Your helper: Sarah Change");

  // Edit mode never touches the first-visit flag.
  expect(await page.evaluate(() => window.localStorage.getItem("mch.firstVisitDone"))).toBe("1");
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
  { name: "my-calls", path: APP, returning: true },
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
                  w: r.width,
                  h: r.height,
                  left: r.left,
                  right: r.right,
                  top: r.top,
                  bottom: r.bottom,
                };
              });
            const labels = Array.from(document.querySelectorAll("label")).map((l) => ({
              text: l.textContent,
              visible: visible(l),
              clipped: l.scrollWidth > l.clientWidth + 1,
            }));
            const barLeft = bar.firstElementChild as HTMLElement;
            return {
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
              barHeight: rect(bar).height,
              barScroll: (bar as HTMLElement).scrollWidth,
              barClient: (bar as HTMLElement).clientWidth,
              barLeftScroll: barLeft.scrollWidth,
              barLeftClient: barLeft.clientWidth,
              controls,
              labels,
            };
          });

          // No horizontal scroll, nothing pushed off the side.
          expect(m.scrollWidth).toBeLessThanOrEqual(m.innerWidth);
          // My calls bar stays 60px; Welcome uses the artboard header (taller).
          if (screen.name.startsWith("welcome")) {
            expect(m.barHeight).toBeGreaterThanOrEqual(60);
            expect(m.barHeight).toBeLessThanOrEqual(88);
          } else {
            expect(m.barHeight).toBeCloseTo(60, 0);
          }
          expect(m.barScroll).toBeLessThanOrEqual(m.barClient + 1);
          expect(m.barLeftScroll).toBeLessThanOrEqual(m.barLeftClient + 1);
          // Every control is at least 44x44 and inside the viewport.
          for (const c of m.controls) {
            expect.soft(c.h, `${c.name} height`).toBeGreaterThanOrEqual(44);
            expect.soft(c.w, `${c.name} width`).toBeGreaterThanOrEqual(44);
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
          const breaks = await page.evaluate(() => {
            const found: string[] = [];
            const root = document.body;
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            let node: Node | null;
            while ((node = walker.nextNode())) {
              const el = node.parentElement;
              if (!el || !el.getClientRects().length) continue;
              let hidden = false;
              for (let e: Element | null = el; e && e !== root.parentElement; e = e.parentElement) {
                const cs = getComputedStyle(e);
                if (cs.display === "none" || cs.visibility === "hidden") {
                  hidden = true;
                  break;
                }
              }
              if (hidden) continue;
              const text = node.textContent ?? "";
              let prevTop: number | null = null;
              for (let i = 0; i < text.length; i += 1) {
                const range = document.createRange();
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                const rect = range.getClientRects()[0];
                if (!rect) continue;
                if (prevTop !== null && rect.top > prevTop + 2 && /\w/.test(text[i]) && /\w/.test(text[i - 1] || "")) {
                  const start = text.lastIndexOf(" ", i) + 1;
                  let end = text.indexOf(" ", i);
                  if (end === -1) end = text.length;
                  found.push(`${text.slice(start, i)}|${text.slice(i, end)}`);
                }
                prevTop = rect.top;
              }
            }
            return found;
          });
          // Slice 32: the phone example address breaks where the board breaks it
          // (WelcomePhoneFixPageXL, "name@exampl|e.com"); an address has no break points.
          const realBreaks = breaks.filter((b: string) => !b.replace("|", "").startsWith("name@example.co"));
          expect.soft(realBreaks, "words broken mid-word").toEqual([]);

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

test("P8: every rendered button and link does what its label says", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const exercised: string[] = [];

  // Welcome, first visit: exactly two form buttons; the bar has no "My calls"
  // button yet (it would only bounce back here) and no links.
  await page.goto(WELCOME);
  await expect(formButtons(page)).toHaveText(["Save and continue", "Skip for now"]);
  await expect(page.getByTestId("top-bar-my-calls")).toHaveCount(0);
  await expect(page.locator("main a")).toHaveCount(0);

  await page.getByRole("button", { name: "Save and continue" }).click(); // empty: same as skip
  exercised.push("Save and continue (all empty -> My calls, nothing stored)");
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  expect(await getHelper(page)).toBeUndefined();

  // My calls with no helper: helper line, sample demo link, footer link.
  expect((await page.locator("main a").allInnerTexts()).map((t) => t.trim())).toEqual([
    "Add a helper",
    "Try a sample call",
    "How to use this",
  ]);
  await page.getByRole("link", { name: "Try a sample call" }).click();
  exercised.push("Try a sample call -> listening demo");
  await expect(page).toHaveURL(/\/listening/);
  await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-sample-demo", "true");
  await page.goto(APP);
  exercised.push("My calls reload after sample demo entry");

  await page.getByRole("link", { name: "Add a helper" }).click();
  exercised.push("Add a helper -> Welcome edit mode");
  await expect(page).toHaveURL(/mode=edit$/);
  await page.getByTestId("top-bar-my-calls").click();
  exercised.push("Top bar My calls -> My calls");
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();

  await page.getByRole("link", { name: "How to use this" }).click();
  exercised.push("How to use this -> Welcome edit mode");
  await expect(page).toHaveURL(/mode=edit$/);
  await page.getByLabel("Their name").fill("Sarah");
  await page.getByLabel("Their email").fill("sarah@example.com");
  await page.getByRole("button", { name: "Save changes" }).click();
  exercised.push("Save changes -> stores helper, My calls");
  await expect(page.getByTestId("helper-line")).toHaveText("Your helper: Sarah Change");

  await page.getByRole("link", { name: "Change" }).click();
  exercised.push("Change -> Welcome edit mode, prefilled");
  await expect(page.getByLabel("Their email")).toHaveValue("sarah@example.com");

  // "Skip for now" is exercised in P1, P4 and P5; the readability controls in
  // the foundation suite (06-controls.spec.ts), and they are unchanged here.
  writeProofText(
    "p8-controls-exercised.txt",
    [
      ...exercised,
      "Skip for now -> My calls, nothing stored (P1, P4, P5)",
      "Smaller text / Bigger text / High contrast -> foundation suite 06-controls.spec.ts",
    ].join("\n"),
  );
});
