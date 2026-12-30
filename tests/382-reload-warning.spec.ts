import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { endMic, hear, installFakeCall, openRealListening, routeFakeCall, setHidden } from "./73-real-path";

// Issue 382 (designer, 2026-12-26): a reload during Be careful or STOP shows the same warning
// card at once, before reconnecting; the pill says "Not listening" while it reconnects; if it
// can't reconnect the warning still stays and the problem card waits under it; the warning
// leaves only through "I hung up", "This is a false alarm", or the person ending the call.
// Also the three #381 checks as regression tests (PM call, 2026-12-26): at STOP, a dropped
// connection, an ended microphone and the 45-minute limit each show the Not hearing row, keep
// the warning, and Try again restarts listening with the warning kept.

const MIN = 60_000;

const stopReply = (text: string) => {
  const t = text.toLowerCase();
  if (t.includes("read me the code") || t.includes("install anydesk")) {
    return {
      level: "stop" as const,
      notes: ["Asks me to read him the code he texted."],
      reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }],
      highlight: 0,
    };
  }
  if (t.includes("cut off today")) {
    return {
      level: "careful" as const,
      notes: ["Says my account will be cut off today."],
      reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }],
      highlight: 0,
    };
  }
  return { level: "ok" as const, notes: ["Says he is Kevin from the phone company."] };
};

async function seedHelper(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (helper) => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper(helper);
  }, SARAH);
}

async function openRealToLevel(page: import("@playwright/test").Page, level: "careful" | "stop"): Promise<void> {
  await installFakeCall(page);
  await routeFakeCall(page, stopReply);
  await seedHelper(page);
  await openRealListening(page);
  await page.locator('[data-testid="said-it"]').click({ timeout: 10_000 }).catch(() => {});
  const lines = level === "stop" ? SAMPLE_LINES : SAMPLE_LINES.slice(0, 2);
  for (const line of lines) await hear(page, line);
  await expect(page.getByTestId(level === "stop" ? "status-stop" : "status-careful")).toBeVisible({ timeout: 15_000 });
  if (level === "stop") await expect(page.getByTestId("stop-quote")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
}

test.describe("restored retry title", () => {
  test.use({allowedConsoleErrors: [/502/]});
for (const level of ["careful", "stop"] as const) {
  test(`restored ${level} retry title matches the bar`, async ({page}) => {
    await openRealToLevel(page, level);
    let release: (() => void) | undefined;
    let attempts = 0;
    await page.route("**/api/transcription/secret", async route => {
      if (++attempts > 1) await new Promise<void>(resolve => { release = resolve; });
      await route.fulfill({status: 502, body: ""});
    });
    await page.reload();
    await expect(page.getByTestId("not-hearing-try-again")).toBeVisible();
    await page.waitForTimeout(650);
    await page.getByTestId("not-hearing-try-again").click();
    await expect(page.getByTestId("listening-pill")).toHaveText("Reconnecting…");
    await expect(page).toHaveTitle("Reconnecting…");
    await expect(page.getByTestId(`status-${level}`)).toBeVisible();
    await expect.poll(()=>!!release).toBe(true);
    release!();
  });
}

});

test.describe("382 reload during a warning", () => {
  test.use({ allowedConsoleErrors: [/503|502|401|Failed to load resource|net::ERR_FAILED/] });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/503|502|401|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
  test("382 STOP: the warning shows at once on reload, the pill says Not listening, and both stay when reconnect fails", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openRealToLevel(page, "stop");

    let release: (() => void) | null = null;
    await page.route("**/api/transcription/secret", async (route) => {
      if (!release) await new Promise<void>((resolve) => (release = resolve));
      await route.fulfill({ status: 502, body: "" });
    });
    await page.reload();
    await page.getByTestId("listening").waitFor({ timeout: 15_000 });

    // At once, before the reconnect finishes: the same STOP card.
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("status-stop")).toContainText("Hang up now.");
    // The pill says "Not listening" while reconnecting.
    await expect(page.getByTestId("listening-pill")).toHaveText("Not listening");
    await expect(page.getByTestId("top-connecting")).toHaveCount(0);
    // The warning's own bar: I hung up and Call Sarah are there while reconnecting.
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await expect(page.getByTestId("stop-call")).toBeVisible();

    // The reconnect fails: the warning stays, and the problem card waits under it.
    await expect.poll(() => release !== null).toBe(true);
    release!();
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect(page.getByTestId("connect-try-again")).toBeVisible();
    // Both STOP buttons are still there after the failed reconnect.
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await expect(page.getByTestId("stop-call")).toBeVisible();
    const order = await page.evaluate(() => {
      const warning = document.querySelector('[data-testid="status-stop"]')!.getBoundingClientRect().top;
      const failed = document.querySelector('[data-testid="listen-connect-failed"]')!.getBoundingClientRect().top;
      return warning < failed;
    });
    expect(order, "the warning card is above the problem card").toBe(true);
    // Notes are not on screen while the reconnect has failed, so the sentence stays out.
    await expect(page.getByTestId("status-stop")).not.toContainText("Your notes are still below.");
  });
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/503|502|401|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
  test("382 reload at STOP: focus is on the heading, and Enter or space leaves the warning", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openRealToLevel(page, "stop");
    let release: (() => void) | null = null;
    await page.route("**/api/transcription/secret", async (route) => {
      if (!release) await new Promise<void>((resolve) => (release = resolve));
      await route.fulfill({ status: 502, body: "" });
    });
    await page.reload();
    await page.getByTestId("listening").waitFor({ timeout: 15_000 });
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("status-stop")).not.toContainText("Your notes are still below.");
    const focused = () =>
      page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        const ring = el ? getComputedStyle(el).outlineStyle : "";
        return { tag: el?.tagName ?? "", cls: el?.className ?? "", ring };
      });
    await expect.poll(async () => (await focused()).cls).toContain("v4-stop-head");
    expect((await focused()).ring, "the heading focus shows no ring").toBe("none");
    await page.keyboard.press("Enter");
    await page.keyboard.press(" ");
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await expect(page.getByTestId("after-card")).toHaveCount(0);
    await expect.poll(() => release !== null).toBe(true);
    release!();
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await focused()).cls).toContain("v4-stop-head");
    await page.keyboard.press("Enter");
    await page.keyboard.press(" ");
    await expect(page.getByTestId("status-stop")).toBeVisible();
  });
  });

  test("382 reload at Be careful: focus is on the heading while reconnecting", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openRealToLevel(page, "careful");
    let release: (() => void) | null = null;
    await page.route("**/api/transcription/secret", async (route) => {
      if (!release) await new Promise<void>((resolve) => (release = resolve));
      await route.fulfill({ status: 502, body: "" });
    });
    await page.reload();
    await page.getByTestId("listening").waitFor({ timeout: 15_000 });
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 5_000 });
    await expect
      .poll(async () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.className ?? ""))
      .toContain("v4-careful-head");
    await expect.poll(() => release !== null).toBe(true);
    release!();
  });

  test("382 Be careful: the warning shows at once on reload and stays after the reconnect succeeds", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openRealToLevel(page, "careful");

    let release: (() => void) | null = null;
    await page.route("**/api/transcription/secret", async (route) => {
      if (!release) await new Promise<void>((resolve) => (release = resolve));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: "held-secret" }) });
    });
    await page.reload();
    await page.getByTestId("listening").waitFor({ timeout: 15_000 });
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("listening-pill")).toHaveText("Not listening");
    // Be careful's own bar (the status and Stop) is there while reconnecting.
    await expect(page.getByTestId("bar-status")).toHaveText("Be careful");
    await expect(page.getByTestId("stop-listening")).toBeVisible();

    await expect.poll(() => release !== null).toBe(true);
    release!();
    await expect(page.getByTestId("listening-pill")).toHaveText("Listening", { timeout: 20_000 });
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(page.getByTestId("bar-status")).toHaveText("Be careful");
    await expect(page.getByTestId("listen-connect-failed")).toHaveCount(0);
  });

  test("382 Be careful: the warning and its bar stay when the reconnect fails", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openRealToLevel(page, "careful");

    let release: (() => void) | null = null;
    await page.route("**/api/transcription/secret", async (route) => {
      if (!release) await new Promise<void>((resolve) => (release = resolve));
      await route.fulfill({ status: 502, body: "" });
    });
    await page.reload();
    await page.getByTestId("listening").waitFor({ timeout: 15_000 });
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 5_000 });
    await expect.poll(() => release !== null).toBe(true);
    release!();
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await expect(page.getByTestId("bar-status")).toHaveText("Be careful");
    await expect(page.getByTestId("stop-listening")).toBeVisible();
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/503|502|401|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
  test("382 small screens: STOP card, its words and both buttons stay in view while reconnecting and after it fails; no jump when it connects", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    // Default to a temp folder. A proof run that wants the mission folder or proof/382 sets MCH_382_PICS.
    const pics = process.env.MCH_382_PICS ?? path.join(tmpdir(), "mch-382-pics");
    fs.mkdirSync(pics, { recursive: true });
    const report: Array<Record<string, unknown>> = [];
    for (const [w, h] of [[320, 568], [390, 844]] as const) {
      for (const step of [0, 4]) {
        const cell = `${w}x${h}-${100 + step * 25}%`;
        await page.setViewportSize({ width: w, height: h });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await openRealToLevel(page, "stop");

        let release: (() => void) | null = null;
        let hold = true;
        await page.route("**/api/transcription/secret", async (route) => {
          if (hold && !release) await new Promise<void>((resolve) => (release = resolve));
          await route.fulfill({ status: 502, body: "" });
        });
        await page.reload();
        await page.getByTestId("listening").waitFor({ timeout: 15_000 });
        await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 5_000 });
        const look = () =>
          page.evaluate(() => {
            const r = (sel: string) => {
              const el = document.querySelector<HTMLElement>(sel);
              if (!el) return null;
              const b = el.getBoundingClientRect();
              const vis = b.height > 0 && b.width > 0 && getComputedStyle(el).visibility !== "hidden";
              return {
                top: Math.round(b.top * 10) / 10,
                bottom: Math.round(b.bottom * 10) / 10,
                inView: vis && b.top >= -1 && b.bottom <= innerHeight + 1,
                startsInView: vis && b.top >= -1 && b.top < innerHeight,
              };
            };
            const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
            return {
              stop: r('[data-testid="status-stop"]'),
              hungUp: r('[data-testid="i-hung-up"]'),
              call: r('[data-testid="stop-call"]'),
              connectingCard: r('[data-testid="listen-connecting"]'),
              failed: r('[data-testid="listen-connect-failed"]'),
              tryAgain: r('[data-testid="connect-try-again"]'),
              goBack: r('[data-testid="connect-go-back"]'),
              pillShown: pill?.dataset.shown === "true",
              vh: innerHeight,
            };
          });
        const connecting = await look();
        // More below fades in over 160ms. Wait until a shown pill is solid, or settled hidden while it waits for room.
        await page.waitForFunction(() =>
          [...document.querySelectorAll<HTMLElement>('[data-testid="more-below"]')].every((pill) => {
            if (pill.dataset.shown !== "true") return true;
            const cs = getComputedStyle(pill);
            if (pill.dataset.place === "wait") return cs.opacity === "0";
            return cs.opacity === "1" && cs.visibility === "visible";
          }),
          undefined,
          { timeout: 5_000 },
        );
        const connectingOpacity = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('[data-testid="more-below"]')].map((pill) => ({
            shown: pill.dataset.shown,
            place: pill.dataset.place ?? "",
            opacity: getComputedStyle(pill).opacity,
            visibility: getComputedStyle(pill).visibility,
          })),
        );
        if (cell === "390x844-200%" || cell === "320x568-100%") {
          expect(
            connectingOpacity.some((p) => p.shown === "true" && p.place !== "wait" && p.opacity === "1"),
            `${cell}: More below is solid while reconnecting ${JSON.stringify(connectingOpacity)}`,
          ).toBe(true);
        }
        await expect(page.getByTestId("status-stop")).toHaveCSS("opacity", "1");
        await page.screenshot({ path: `${pics}/382-${cell}-reconnecting.png`, fullPage: true });
        // STOP's words start in view and both buttons are in view while reconnecting. At 200%
        // on the smallest phone the card itself is taller than the screen, so its end and the
        // problem card are below: More below must say so.
        expect(connecting.stop?.startsInView, `${cell}: STOP card starts in view while reconnecting`).toBe(true);
        expect(connecting.hungUp?.inView, `${cell}: I hung up in view while reconnecting`).toBe(true);
        expect(connecting.call?.inView, `${cell}: Call Sarah in view while reconnecting`).toBe(true);
        if (!connecting.stop?.inView || !connecting.connectingCard?.inView) {
          expect(connecting.pillShown, `${cell}: More below shows when something is hidden`).toBe(true);
        }

        // The reconnect fails: the warning and both buttons stay; the problem card waits under it.
        await expect.poll(() => release !== null).toBe(true);
        release!();
        hold = false;
        await expect(page.getByTestId("listen-connect-failed")).toBeAttached({ timeout: 20_000 });
        await page.waitForTimeout(300);
        const failed = await look();
        await page.waitForFunction(() =>
          [...document.querySelectorAll<HTMLElement>('[data-testid="more-below"]')].every((pill) => {
            if (pill.dataset.shown !== "true") return true;
            const cs = getComputedStyle(pill);
            if (pill.dataset.place === "wait") return cs.opacity === "0";
            return cs.opacity === "1" && cs.visibility === "visible";
          }),
          undefined,
          { timeout: 5_000 },
        );
        const failedOpacity = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('[data-testid="more-below"]')].map((pill) => ({
            shown: pill.dataset.shown,
            place: pill.dataset.place ?? "",
            opacity: getComputedStyle(pill).opacity,
            visibility: getComputedStyle(pill).visibility,
          })),
        );
        if (cell === "390x844-200%" || cell === "320x568-100%") {
          expect(
            failedOpacity.some((p) => p.shown === "true" && p.place !== "wait" && p.opacity === "1"),
            `${cell}: More below is solid after the failed reconnect ${JSON.stringify(failedOpacity)}`,
          ).toBe(true);
        }
        await expect(page.getByTestId("status-stop")).toHaveCSS("opacity", "1");
        await page.screenshot({ path: `${pics}/382-${cell}-failed.png`, fullPage: true });
        expect(failed.stop?.startsInView, `${cell}: STOP card starts in view after failed reconnect`).toBe(true);
        expect(failed.hungUp?.inView, `${cell}: I hung up in view after failed reconnect`).toBe(true);
        expect(failed.call?.inView, `${cell}: Call Sarah in view after failed reconnect`).toBe(true);
        if (cell === "390x844-100%") {
          expect(failed.tryAgain?.inView, `${cell}: Try again in view after failed reconnect`).toBe(true);
          expect(failed.goBack?.inView, `${cell}: Go back in view after failed reconnect`).toBe(true);
        }
        if (!failed.stop?.inView || !failed.failed?.inView || !failed.tryAgain?.inView) {
          expect(failed.pillShown, `${cell}: More below shows when something is hidden`).toBe(true);
        }
        report.push({ cell, connecting, failed });
        await page.unroute("**/api/transcription/secret");
      }
    }
    fs.writeFileSync(`${pics}/382-small-screens.json`, JSON.stringify(report, null, 2) + "\n");
  });
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/503|502|401|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
  test("382 More below stays up while Try again or Go back is out of sight, STOP and Be careful", async ({ page }) => {
    test.setTimeout(240_000);
    const pics = process.env.MCH_382_PICS ?? path.join(tmpdir(), "mch-382-pics");
    fs.mkdirSync(pics, { recursive: true });
    for (const level of ["stop", "careful"] as const) {
      for (const [w, h, step] of [
        [320, 568, 0],
        [390, 844, 4],
      ] as const) {
        const cell = `${level}-${w}x${h}-${100 + step * 25}%`;
        await page.setViewportSize({ width: w, height: h });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(APP);
        await page.evaluate(() => sessionStorage.clear());
        await openRealToLevel(page, level);
        let release: (() => void) | null = null;
        let hold = true;
        await page.route("**/api/transcription/secret", async (route) => {
          if (hold && !release) await new Promise<void>((resolve) => (release = resolve));
          await route.fulfill({ status: 502, body: "" });
        });
        await page.reload();
        await page.getByTestId("listening").waitFor({ timeout: 15_000 });
        await expect(page.getByTestId(level === "stop" ? "status-stop" : "status-careful")).toBeVisible({ timeout: 5_000 });

        const sign = () =>
          page.evaluate((which) => {
            const floorEl = document.querySelector<HTMLElement>(".listening-body");
            const floor = floorEl ? floorEl.getBoundingClientRect().bottom : innerHeight;
            const top = floorEl ? floorEl.getBoundingClientRect().top : 0;
            const seen = (sel: string) => {
              const el = document.querySelector<HTMLElement>(sel);
              if (!el) return null;
              const b = el.getBoundingClientRect();
              return b.top >= top - 1 && b.bottom <= floor + 1;
            };
            const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
            const button = pill?.querySelector("button");
            const words = (sel: string) => {
              const el = document.querySelector<HTMLElement>(sel);
              if (!el) return null;
              const range = document.createRange();
              range.selectNodeContents(el);
              return range.getBoundingClientRect();
            };
            const pillBox = button?.getBoundingClientRect() ?? null;
            const hits = (box: DOMRect | null) =>
              !!pillBox && !!box && pillBox.bottom > box.top + 1 && pillBox.top < box.bottom - 1 && pillBox.right > box.left + 1 && pillBox.left < box.right - 1;
            const fade = pill ? getComputedStyle(pill, "::before").backgroundImage : "";
            return {
              trySeen: seen('[data-testid="connect-try-again"]'),
              backSeen: seen('[data-testid="connect-go-back"]'),
              connectingSeen: seen('[data-testid="listen-connecting"]'),
              pillVisible: !!pill && pill.dataset.shown === "true" && pill.dataset.place !== "wait" && getComputedStyle(pill).opacity === "1" && getComputedStyle(pill).visibility === "visible",
              under: pill?.dataset.under ?? "",
              place: pill?.dataset.place ?? "",
              fadeOff: pill?.dataset.fade === "off",
              pillTop: pillBox ? Math.round(pillBox.top) : null,
              pillBottom: pillBox ? Math.round(pillBox.bottom) : null,
              scroll: floorEl?.scrollTop ?? null,
              border: button ? getComputedStyle(button).borderTopColor : "",
              borderWidth: button ? getComputedStyle(button).borderTopWidth : "",
              pillClass: pill?.className ?? "",
              fade,
              coversFalse: hits(words('[data-testid="false-alarm"]')),
              coversEmail: hits(words('[data-testid="stop-email-status"], [data-testid="stop-call-helper"]')),
              coversProblem: hits(words('[data-testid="listen-connect-failed"]')),
              coversHung: hits(document.querySelector('[data-testid="i-hung-up"]')?.getBoundingClientRect() ?? null),
              coversCall: hits(document.querySelector('[data-testid="stop-call"]')?.getBoundingClientRect() ?? null),
              headSeen: seen(which === "stop" ? ".v4-stop-head" : ".v4-careful-head"),
            };
          }, level);

        const waitSolid = () =>
          page.waitForFunction(() =>
            [...document.querySelectorAll<HTMLElement>('[data-testid="more-below"]')].every((pill) => {
              if (pill.dataset.shown !== "true") return true;
              const cs = getComputedStyle(pill);
              if (pill.dataset.place === "wait") return cs.opacity === "0";
              return cs.opacity === "1" && cs.visibility === "visible";
            }),
          );

        await waitSolid();
        await expect(page.getByTestId(level === "stop" ? "status-stop" : "status-careful")).toHaveCSS("opacity", "1");
        const connecting = await sign();
        expect(connecting.headSeen, `${cell}: warning heading stays in view while reconnecting`).toBe(true);
        expect(connecting.scroll, `${cell}: the warning is not scrolled while reconnecting`).toBe(0);
        if (connecting.connectingSeen === false) {
          expect(connecting.pillVisible, `${cell}: More below shows while reconnecting and the connect card is cut ${JSON.stringify(connecting)}`).toBe(true);
        }
        expect(connecting.coversFalse, `${cell}: pill covers This is a false alarm`).toBe(false);
        if (level === "stop") {
          const pressable = await page.evaluate(() => {
            const alarm = document.querySelector<HTMLElement>('[data-testid="false-alarm"]');
            if (!alarm) return false;
            const range = document.createRange();
            range.selectNodeContents(alarm);
            const r = range.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return !!hit && (hit === alarm || alarm.contains(hit));
          });
          expect(pressable, `${cell}: This is a false alarm words stay pressable`).toBe(true);
        }
        expect(connecting.coversEmail, `${cell}: pill covers the email line`).toBe(false);
        expect(connecting.coversHung, `${cell}: pill covers I hung up`).toBe(false);
        expect(connecting.coversCall, `${cell}: pill covers Call Sarah`).toBe(false);
        if (level === "stop" && w === 390 && connecting.under === "page") {
          expect(connecting.border, `${cell}: pill on the page keeps its edge ${JSON.stringify(connecting)}`).toContain("110, 104, 92");
          expect(connecting.fade, `${cell}: fade on the page is the page colour`).not.toContain("179, 38, 30");
        }
        await page.screenshot({ path: `${pics}/382-${cell}-reconnecting.png`, fullPage: true });

        await expect.poll(() => release !== null).toBe(true);
        release!();
        hold = false;
        await expect(page.getByTestId("listen-connect-failed")).toBeAttached({ timeout: 20_000 });
        await page.waitForTimeout(300);
        await waitSolid();
        await expect(page.getByTestId(level === "stop" ? "status-stop" : "status-careful")).toHaveCSS("opacity", "1");
        const failed = await sign();
        expect(failed.headSeen, `${cell}: warning heading stays in view after the failed reconnect`).toBe(true);
        expect(failed.scroll, `${cell}: the warning is not scrolled after the failed reconnect`).toBe(0);
        if (failed.trySeen === false || failed.backSeen === false) {
          expect(failed.pillVisible, `${cell}: More below shows while Try again or Go back is out of sight ${JSON.stringify(failed)}`).toBe(true);
        }
        expect(failed.coversFalse, `${cell}: pill covers This is a false alarm after the failed reconnect`).toBe(false);
        if (level === "stop") {
          const pressable = await page.evaluate(() => {
            const alarm = document.querySelector<HTMLElement>('[data-testid="false-alarm"]');
            if (!alarm) return false;
            const range = document.createRange();
            range.selectNodeContents(alarm);
            const r = range.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return !!hit && (hit === alarm || alarm.contains(hit));
          });
          expect(pressable, `${cell}: This is a false alarm words stay pressable after the failed reconnect`).toBe(true);
        }
        expect(failed.coversEmail, `${cell}: pill covers the email line after the failed reconnect`).toBe(false);
        expect(failed.coversProblem, `${cell}: pill covers the problem card words ${JSON.stringify(failed)}`).toBe(false);
        expect(failed.coversHung, `${cell}: pill covers I hung up after the failed reconnect`).toBe(false);
        expect(failed.coversCall, `${cell}: pill covers Call after the failed reconnect`).toBe(false);
        if (level === "stop" && w === 390 && failed.under === "page") {
          expect(failed.border, `${cell}: pill on the page keeps its edge after the failed reconnect`).toContain("110, 104, 92");
          if (!failed.fadeOff) expect(failed.fade, `${cell}: fade on the page is the page colour after the failed reconnect`).not.toContain("179, 38, 30");
        }
        if (failed.pillVisible && failed.pillTop !== null) {
          const lastWord = await page.evaluate((which) => {
            if (which === "stop") {
              const alarm = document.querySelector('[data-testid="false-alarm"]')!;
              const range = document.createRange();
              range.selectNodeContents(alarm);
              return range.getBoundingClientRect().bottom;
            }
            const card = document.querySelector<HTMLElement>(".v4-careful")!;
            const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            let last = card.getBoundingClientRect().top;
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              range.selectNodeContents(node);
              for (const r of range.getClientRects()) if (r.width > 2) last = Math.max(last, r.bottom);
            }
            return last;
          }, level);
          if (failed.pillTop >= lastWord) {
            expect(failed.fadeOff, `${cell}: no fade when no words sit behind the pill ${JSON.stringify(failed)}`).toBe(true);
          }
        }
        const cardBottom = await page.locator(level === "stop" ? ".v4-stop" : ".v4-careful").evaluate((el) => el.getBoundingClientRect().bottom);
        if (failed.pillBottom !== null && failed.pillBottom <= cardBottom + 1) {
          expect(failed.border, `${cell}: whole pill on the card has no edge ${JSON.stringify(failed)}`).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
        } else if (failed.pillVisible) {
          expect(failed.border, `${cell}: pill with any part on the page keeps its edge ${JSON.stringify(failed)}`).toContain("110, 104, 92");
        }
        await page.screenshot({ path: `${pics}/382-${cell}-failed.png`, fullPage: true });

        // Scroll until both controls are in view. The pill then goes.
        await page.evaluate(() => {
          const body = document.querySelector<HTMLElement>(".listening-body");
          const back = document.querySelector<HTMLElement>('[data-testid="connect-go-back"]');
          if (body && back) body.scrollTop += Math.max(0, back.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 8);
        });
        await page.waitForTimeout(250);
        const after = await sign();
        expect(after.trySeen, `${cell}: Try again in view after the scroll`).toBe(true);
        expect(after.backSeen, `${cell}: Go back in view after the scroll`).toBe(true);
        expect(after.pillVisible, `${cell}: More below leaves once Try again and Go back are in view`).toBe(false);
        await page.unroute("**/api/transcription/secret");
      }
    }
  });
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/503|502|401|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
  test("382 the warning stays put: no scroll of its own, and no jump when reconnect succeeds", async ({ page }) => {
    test.setTimeout(240_000);
    for (const level of ["stop", "careful"] as const) {
      for (const [w, h, step] of [
        [320, 568, 0],
        [390, 844, 4],
      ] as const) {
        const cell = `${level}-${w}x${h}-${100 + step * 25}%`;
        await page.setViewportSize({ width: w, height: h });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(APP);
        await page.evaluate(() => sessionStorage.clear());
        await openRealToLevel(page, level);

        let release: (() => void) | null = null;
        let hold = true;
        let succeed = false;
        await page.route("**/api/transcription/secret", async (route) => {
          if (hold && !release) await new Promise<void>((resolve) => (release = resolve));
          if (succeed) await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: "held-secret" }) });
          else await route.fulfill({ status: 502, body: "" });
        });
        await page.reload();
        await page.getByTestId("listening").waitFor({ timeout: 15_000 });
        const card = level === "stop" ? "status-stop" : "status-careful";
        await expect(page.getByTestId(card)).toBeVisible({ timeout: 5_000 });

        const place = () =>
          page.evaluate((id) => {
            const body = document.querySelector<HTMLElement>(".listening-body")!;
            const box = document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.getBoundingClientRect();
            const view = body.getBoundingClientRect();
            return {
              scroll: body.scrollTop,
              cardTop: Math.round(box.top),
              topInView: box.top >= view.top - 1 && box.top < view.bottom,
            };
          }, card);

        const reloaded = await place();
        expect(reloaded.scroll, `${cell}: scrollTop is 0 after reload`).toBe(0);
        expect(reloaded.topInView, `${cell}: the card's top edge is in view after reload ${JSON.stringify(reloaded)}`).toBe(true);

        await expect.poll(() => release !== null).toBe(true);
        release!();
        hold = false;
        await expect(page.getByTestId("listen-connect-failed")).toBeAttached({ timeout: 20_000 });
        await page.waitForTimeout(300);
        const failed = await place();
        expect(failed.scroll, `${cell}: scrollTop is 0 after the failure`).toBe(0);
        expect(failed.topInView, `${cell}: the card's top edge is in view after the failure ${JSON.stringify(failed)}`).toBe(true);

        await page.evaluate(() => {
          const body = document.querySelector<HTMLElement>(".listening-body")!;
          body.scrollTop = 40;
        });
        await page.waitForTimeout(200);
        await page.evaluate(() => {
          document.querySelector<HTMLElement>(".listening-body")!.scrollTop = 0;
        });
        await page.waitForTimeout(250);
        const back = await place();
        expect(back.scroll, `${cell}: scroll back to 0 stays at 0`).toBe(0);
        expect(back.topInView, `${cell}: the card's top edge is in view after scrolling back`).toBe(true);

        // A fresh reload that then connects: the card does not jump.
        succeed = true;
        hold = true;
        release = null;
        await page.reload();
        await page.getByTestId("listening").waitFor({ timeout: 15_000 });
        await expect(page.getByTestId(card)).toBeVisible({ timeout: 5_000 });
        const during = await place();
        expect(during.scroll, `${cell}: scrollTop is 0 while reconnecting`).toBe(0);
        await expect.poll(() => release !== null).toBe(true);
        release!();
        hold = false;
        await expect(page.getByTestId("listening-pill")).toHaveText("Listening", { timeout: 20_000 });
        await page.waitForTimeout(500);
        const after = await place();
        expect(after.cardTop, `${cell}: the card does not jump when the reconnect succeeds ${JSON.stringify({ during, after })}`).toBe(during.cardTop);
        expect(after.scroll, `${cell}: scrollTop stays 0 when the reconnect succeeds`).toBe(0);
        await page.unroute("**/api/transcription/secret");
      }
    }
  });
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/503|502|401|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
  test("382 no jump when the reconnect succeeds (390x844, 100%)", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openRealToLevel(page, "stop");
    let release: (() => void) | null = null;
    await page.route("**/api/transcription/secret", async (route) => {
      if (!release) await new Promise<void>((resolve) => (release = resolve));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ value: "held-secret" }) });
    });
    await page.reload();
    await page.getByTestId("listening").waitFor({ timeout: 15_000 });
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 5_000 });
    const rect = () =>
      page.evaluate(() => {
        const b = document.querySelector('[data-testid="status-stop"]')!.getBoundingClientRect();
        const h = document.querySelector('[data-testid="i-hung-up"]')!.getBoundingClientRect();
        return { stopTop: Math.round(b.top), stopBottom: Math.round(b.bottom), buttonTop: Math.round(h.top) };
      });
    const during = await rect();
    await expect.poll(() => release !== null).toBe(true);
    release!();
    await expect(page.getByTestId("listening-pill")).toHaveText("Listening", { timeout: 20_000 });
    await page.waitForTimeout(500);
    const after = await rect();
    expect(after, "the STOP card and its buttons do not move when it connects").toEqual(during);
    // Notes are back, so the sentence returns.
    await expect(page.getByTestId("status-stop")).toContainText("Your notes are still below.");
  });
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/503|502|401|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
  test("382 top bar while reconnecting with a restored warning: no sideways overflow and nothing overlaps (320 and 360, 100 and 200%, STOP and Be careful)", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    for (const level of ["stop", "careful"] as const) {
      for (const w of [320, 360]) {
        for (const step of [0, 4]) {
          const cell = `${level} ${w}x568-${100 + step * 25}%`;
          await page.setViewportSize({ width: w, height: 568 });
          await seedSettings(page, { textStep: step, contrast: "normal" });
          // A fresh call each cell: the previous cell's active call must not resume.
          await page.goto(APP);
          await page.evaluate(() => sessionStorage.clear());
          await openRealToLevel(page, level);
          await page.route("**/api/transcription/secret", () => new Promise(() => {}));
          await page.reload();
          await page.getByTestId("listening").waitFor({ timeout: 15_000 });
          await expect(page.getByTestId(level === "stop" ? "status-stop" : "status-careful")).toBeVisible({ timeout: 5_000 });
          await page.waitForTimeout(300);
          const m = await page.evaluate(() => {
            const bar = document.querySelector<HTMLElement>('[data-testid="top-bar"]')!;
            const sel =
              '[data-testid="listening-pill"], [data-testid="top-connecting"], [data-testid="buzz-indicator"], [data-testid="stop-listening"], [data-testid="cancel-connecting"], [data-testid="text-size-trigger"]';
            const controls = [...bar.querySelectorAll<HTMLElement>(sel)].filter((el) => el.getBoundingClientRect().width > 0);
            const rects = controls.map((el) => ({ id: el.dataset.testid ?? "", ...el.getBoundingClientRect().toJSON() }));
            const overlaps: string[] = [];
            for (let i = 0; i < rects.length; i += 1)
              for (let j = i + 1; j < rects.length; j += 1) {
                const a = rects[i];
                const b = rects[j];
                if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps.push(`${a.id} x ${b.id}`);
              }
            const all = [...bar.querySelectorAll<HTMLElement>("*")].map((el) => el.getBoundingClientRect());
            return {
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth,
              overflowRight: Math.max(...rects.map((r) => r.right), ...all.map((r) => r.right)) - innerWidth,
              overlaps,
              cancel: !!document.querySelector('[data-testid="cancel-connecting"]'),
              topStop: !!document.querySelector('[data-testid="stop-listening"]'),
              bottomBar: !!document.querySelector('[data-testid="listen-bar"]'),
            };
          });
          expect(m.scrollWidth, `${cell}: no sideways overflow`).toBeLessThanOrEqual(m.innerWidth);
          expect(m.overflowRight, `${cell}: nothing past the right edge`).toBeLessThanOrEqual(1);
          expect(m.overlaps, `${cell}: nothing overlaps in the top bar`).toEqual([]);
          expect(m.cancel, `${cell}: Cancel stays out of the top bar`).toBe(false);
          // Be careful keeps a Stop while reconnecting on a short screen (top bar); STOP has its own bar.
          if (level === "careful") expect(m.topStop, `${cell}: Stop is there for Be careful`).toBe(true);
          else expect(m.bottomBar, `${cell}: STOP's own bar is there`).toBe(true);
          await page.unroute("**/api/transcription/secret");
        }
      }
    }
  });
  });

  test("382 connecting and failed without a warning match the ordinary screen, and short phones keep 8px under the date", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const measure = () =>
      page.evaluate(() => {
        const box = (sel: string) => {
          const el = document.querySelector<HTMLElement>(sel);
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height) };
        };
        const area = document.querySelector<HTMLElement>('[data-testid="listen-connect-area"]');
        const body = document.querySelector<HTMLElement>(".listening-body");
        return {
          level: document.querySelector(".listening")?.getAttribute("data-level"),
          marginTop: area ? getComputedStyle(area).marginTop : null,
          bodyOverflow: body ? getComputedStyle(body).overflowY : null,
          connecting: box('[data-testid="listen-connecting"]'),
          failed: box('[data-testid="listen-connect-failed"]'),
          tryAgain: box('[data-testid="connect-try-again"]'),
          goBack: box('[data-testid="connect-go-back"]'),
          meta: box('[data-testid="listen-meta"]'),
          card: box('[data-testid="status-stop"], [data-testid="status-careful"], [data-testid="tip-card"], [data-testid="recording-reminder"]'),
          stopPad: document.querySelector(".v4-stop") ? getComputedStyle(document.querySelector(".v4-stop")!).paddingTop : null,
        };
      });

    for (const [w, h] of [[390, 844], [320, 568]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await installFakeCall(page);
      let release: (() => void) | null = null;
      await page.route("**/api/transcription/secret", async (route) => {
        if (!release) await new Promise<void>((resolve) => (release = resolve));
        await route.fulfill({ status: 502, body: "" });
      });
      await page.goto(APP);
      await waitForHydration(page);
      await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
      await page.goto(`${APP}listening`);
      await expect(page.getByTestId("listen-connecting")).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(300);
      const connecting = await measure();
      expect(connecting.level, `${w}x${h}: connecting with no warning stays calm`).toBe("ok");
      expect(connecting.marginTop, `${w}x${h}: connecting with no warning has no extra gap`).toBe("0px");
      await expect.poll(() => release !== null).toBe(true);
      release!();
      await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(300);
      const failed = await measure();
      expect(failed.marginTop, `${w}x${h}: failed with no warning has no extra gap`).toBe("0px");
      if (w === 390 && h === 844) {
        const floor = await page.evaluate(() => document.querySelector(".listening-body")!.getBoundingClientRect().bottom);
        expect(failed.tryAgain!.bottom, "390x844 100%: Try again in view with no warning").toBeLessThanOrEqual(floor + 1);
        expect(failed.goBack, "390x844 100%: Go back leaves the card while Close is in the bar").toBeNull();
        // Close sits in the failed bar under the listening body, so it is measured against the screen.
        const closeBox = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="connect-close"]');
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return { top: b.top, bottom: b.bottom, height: innerHeight };
        });
        expect(closeBox, "390x844 100%: Close is shown with no warning").not.toBeNull();
        expect(closeBox!.top, "390x844 100%: Close top in view with no warning").toBeGreaterThanOrEqual(-1);
        expect(closeBox!.bottom, "390x844 100%: Close in view with no warning").toBeLessThanOrEqual(closeBox!.height + 1);
      }
      await page.unroute("**/api/transcription/secret");
    }

    // Phones up to 600px: 8px from the date line to the card. STOP top padding is 12px there.
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await openRealToLevel(page, "stop");
    const liveStop = await measure();
    expect(liveStop.stopPad, "STOP top padding is 12px on a short phone").toBe("12px");
    expect(Math.round(liveStop.card!.top - liveStop.meta!.bottom), `live STOP date gap ${JSON.stringify(liveStop)}`).toBe(8);
    await page.goto(APP);
    await page.evaluate(() => sessionStorage.clear());
    await openRealToLevel(page, "careful");
    const liveCareful = await measure();
    expect(Math.round(liveCareful.card!.top - liveCareful.meta!.bottom), `live Be careful date gap ${JSON.stringify(liveCareful)}`).toBe(8);

    await page.goto(APP);
    await page.evaluate(() => sessionStorage.clear());
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await installFakeCall(page);
    await routeFakeCall(page, stopReply);
    await openRealListening(page);
    const sayThis = page.getByTestId("recording-reminder");
    if (await sayThis.isVisible().catch(() => false)) {
      const liveSay = await measure();
      expect(Math.round(liveSay.card!.top - liveSay.meta!.bottom), `live Say this first date gap ${JSON.stringify(liveSay)}`).toBe(8);
      await page.getByTestId("said-it").click();
    }
    await expect(page.getByTestId("tip-card")).toBeVisible({ timeout: 15_000 });
    const liveCalm = await measure();
    expect(Math.round(liveCalm.card!.top - liveCalm.meta!.bottom), `live calm date gap ${JSON.stringify(liveCalm)}`).toBe(8);
    const notesTop = () =>
      page.evaluate(() => {
        const notes = document.querySelector<HTMLElement>('[data-testid="notes"]');
        return notes ? Math.round(notes.getBoundingClientRect().top) : null;
      });
    const calmNotes = await notesTop();
    expect(calmNotes, "calm notes are on screen").not.toBeNull();
    const calmTop = liveCalm.card!.top;
    const calmHeight = liveCalm.card!.height;
    for (const line of SAMPLE_LINES.slice(0, 2)) await hear(page, line);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(400);
    const liveCarefulAgain = await measure();
    const carefulNotes = await notesTop();
    expect(liveCarefulAgain.card!.top, `calm and Be careful start at the same place ${JSON.stringify({ liveCalm, liveCarefulAgain })}`).toBe(calmTop);
    const grew = liveCarefulAgain.card!.height - calmHeight;
    const moved = carefulNotes! - calmNotes!;
    expect(moved, `notes move by no more than Be careful's extra height ${JSON.stringify({ calmNotes, carefulNotes, calmHeight, carefulHeight: liveCarefulAgain.card!.height })}`).toBeLessThanOrEqual(grew);
    expect(moved, "notes do not move up when Be careful comes").toBeGreaterThanOrEqual(0);
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/503|502|401|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
  test("382 This is a false alarm after a reload clears the warning", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openRealToLevel(page, "stop");

    await page.route("**/api/transcription/secret", () => new Promise(() => {}));
    await page.reload();
    await page.getByTestId("listening").waitFor({ timeout: 15_000 });
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 5_000 });
    await page.getByTestId("false-alarm").click();
    await expect(page.getByTestId("status-stop")).toHaveCount(0, { timeout: 10_000 });
  });
  });
});

test.describe("381 regression: hearing stops during STOP", () => {
  test.use({ allowedConsoleErrors: [/503|502|Failed to load resource|net::ERR_FAILED/] });

  async function stopWithScripted(page: import("@playwright/test").Page): Promise<void> {
    await page.setViewportSize({ width: 390, height: 844 });
    await routeChecks(page, stopReply);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "stop", { timeout: 15_000 });
    await page.waitForTimeout(600);
  }

  test("381 dropped connection: Not hearing row shows, warning stays, Try again restarts listening", async ({ page }) => {
    test.setTimeout(90_000);
    await stopWithScripted(page);
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
    await expect(page.getByTestId("not-hearing")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await page.getByTestId("not-hearing-try-again").click();
    await expect(page.getByTestId("not-hearing")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId("listening-pill")).toHaveText("Listening");
    await expect(page.getByTestId("status-stop")).toBeVisible();
  });

  test("381 microphone ended: Not hearing row shows, warning stays, Try again restarts listening", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openRealToLevel(page, "stop");
    await setHidden(page, true);
    await endMic(page);
    await setHidden(page, false);
    await expect(page.getByTestId("not-hearing")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await page.getByTestId("not-hearing-try-again").click();
    await expect(page.getByTestId("not-hearing")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId("listening-pill")).toHaveText("Listening");
    await expect(page.getByTestId("status-stop")).toBeVisible();
  });

  test("381 45-minute limit: Not hearing row shows, warning stays, Try again (Start again) restarts listening", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await stopWithScripted(page);
    await page.clock.fastForward(45 * MIN);
    await expect(page.getByTestId("not-hearing")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("status-stop")).toBeVisible();
    await page.getByTestId("not-hearing-try-again").click();
    await expect(page.getByTestId("not-hearing")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId("listening-pill")).toHaveText("Listening");
    await expect(page.getByTestId("status-stop")).toBeVisible();
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: [/503|502|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
  test("382 whenever a warning's words are cut, More below shows, STOP and Be careful, live and after a reload", async ({
    page,
  }) => {
    test.setTimeout(360_000);
    let cutCells = 0;
    for (const level of ["stop", "careful"] as const) {
      for (const step of [0, 1, 2, 3, 4]) {
        const cell = `${level}-320x568-${100 + step * 25}%`;
        await page.setViewportSize({ width: 320, height: 568 });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(APP);
        await page.evaluate(() => sessionStorage.clear());
        await openRealToLevel(page, level);

        const wordsCut = () =>
          page.evaluate((which) => {
            const body = document.querySelector<HTMLElement>(".listening-body");
            const card = document.querySelector<HTMLElement>(which === "stop" ? ".v4-stop" : ".v4-careful");
            if (!body || !card) return false;
            const box = body.getBoundingClientRect();
            const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (!node.textContent?.trim()) continue;
              range.selectNodeContents(node);
              for (const r of range.getClientRects()) {
                if (r.width > 2 && (r.bottom > box.bottom + 1 || r.top < box.top - 1)) return true;
              }
            }
            return false;
          }, level);
        const pillShows = () =>
          page.evaluate(() => {
            const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
            if (!pill || pill.dataset.shown !== "true" || pill.dataset.place === "wait") return false;
            const cs = getComputedStyle(pill);
            return cs.opacity === "1" && cs.visibility === "visible";
          });

        await page.waitForTimeout(400);
        if (await wordsCut()) {
          cutCells += 1;
          await expect.poll(pillShows, { timeout: 5_000 }).toBe(true);
        }

        let release: (() => void) | null = null;
        await page.route("**/api/transcription/secret", async (route) => {
          if (!release) await new Promise<void>((resolve) => (release = resolve));
          await route.fulfill({ status: 502, body: "" });
        });
        await page.reload();
        await page.getByTestId("listening").waitFor({ timeout: 15_000 });
        await expect(page.getByTestId(level === "stop" ? "status-stop" : "status-careful")).toBeVisible({ timeout: 5_000 });
        await page.waitForTimeout(400);
        if (await wordsCut()) {
          cutCells += 1;
          await expect.poll(pillShows, { timeout: 5_000 }).toBe(true);
        }
        await expect.poll(() => release !== null).toBe(true);
        release!();
        await page.unroute("**/api/transcription/secret");
      }
    }
    expect(cutCells, "some warning words are cut on this short phone").toBeGreaterThan(0);
  });
  });

  test.describe("restored STOP email line", () => {
    // 8:50 PM in Denver: the live wrap that put More below on "I emailed Sarah".
    test.use({ timezoneId: "America/Denver" });

    test.describe(() => {
      test.use({ allowedConsoleErrors: [/503|502|Failed to load resource|net::ERR_FAILED|Blocked call to navigator\.vibrate because user hasn't tapped/] });
    test("382 restored STOP: More below stays off a wrapped I emailed Sarah line", async ({ page }, testInfo) => {
      test.setTimeout(240_000);
      const emailedAt = "2026-12-27T03:50:00.000Z";
      for (const [w, h, step] of [
        [390, 844, 0],
        [390, 844, 4],
        [320, 568, 0],
        [320, 568, 4],
      ] as const) {
        const cell = `${w}x${h}-${100 + step * 25}%`;
        await page.setViewportSize({ width: w, height: h });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(APP);
        await page.evaluate(() => sessionStorage.clear());
        await page.route("**/api/helper-email", (route) =>
          route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) }),
        );
        await openRealToLevel(page, "stop");
        await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah at", { timeout: 10_000 });
        await page.evaluate(async (at) => {
          const id = sessionStorage.getItem("mch.activeCall");
          const db = (window as unknown as { __myCallHelperDb: { markHelperEmailed(id: string, at: string): Promise<void> } }).__myCallHelperDb;
          await db.markHelperEmailed(id!, at);
        }, emailedAt);

        let release: (() => void) | null = null;
        await page.route("**/api/transcription/secret", async (route) => {
          if (!release) await new Promise<void>((resolve) => (release = resolve));
          await route.fulfill({ status: 502, body: "" });
        });
        await page.reload();
        await page.getByTestId("listening").waitFor({ timeout: 15_000 });
        await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 5_000 });
        await expect(page.getByTestId("stop-email-status")).toHaveText("I emailed Sarah at 8:50 PM.", { timeout: 10_000 });
        await expect.poll(() => release !== null).toBe(true);
        release!();
        await expect(page.getByTestId("listen-connect-failed")).toBeAttached({ timeout: 20_000 });
        await page.waitForTimeout(400);
        await page.waitForFunction(() =>
          [...document.querySelectorAll<HTMLElement>('[data-testid="more-below"]')].every((pill) => {
            if (pill.dataset.shown !== "true") return true;
            const cs = getComputedStyle(pill);
            if (pill.dataset.place === "wait") return cs.opacity === "0";
            return cs.opacity === "1" && cs.visibility === "visible";
          }),
        );

        const seen = await page.evaluate(() => {
          const lines = (sel: string) => {
            const el = document.querySelector<HTMLElement>(sel);
            if (!el) return [] as DOMRect[];
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            const rects: DOMRect[] = [];
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              range.selectNodeContents(node);
              for (const r of range.getClientRects()) if (r.width > 2) rects.push(r);
            }
            return rects;
          };
          const pill = document.querySelector<HTMLElement>('[data-testid="more-below"]');
          const button = pill?.querySelector("button");
          const pillBox = button?.getBoundingClientRect() ?? null;
          const hits = (box: DOMRect) =>
            !!pillBox && pillBox.bottom > box.top + 1 && pillBox.top < box.bottom - 1 && pillBox.right > box.left + 1 && pillBox.left < box.right - 1;
          const body = document.querySelector<HTMLElement>(".listening-body");
          const card = document.querySelector<HTMLElement>(".v4-stop");
          const email = lines('[data-testid="stop-email-status"]');
          const alarm = lines('[data-testid="false-alarm"]');
          const hung = document.querySelector('[data-testid="i-hung-up"]')?.getBoundingClientRect() ?? null;
          const call = document.querySelector('[data-testid="stop-call"]')?.getBoundingClientRect() ?? null;
          const pillShown = !!pill && pill.dataset.shown === "true" && pill.dataset.place !== "wait" && getComputedStyle(pill).opacity === "1";
          return {
            emailLines: email.length,
            emailText: document.querySelector('[data-testid="stop-email-status"]')?.textContent ?? "",
            place: pill?.dataset.place ?? "",
            pillShown,
            coversEmail: pillShown && email.some(hits),
            coversFalse: pillShown && alarm.some(hits),
            coversHung: pillShown && !!hung && hits(hung),
            coversCall: pillShown && !!call && hits(call),
            cardCut: !!body && !!card && card.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom + 1,
            cardWhole: !!body && !!card && card.getBoundingClientRect().top >= body.getBoundingClientRect().top - 1 && card.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + 1,
          };
        });

        await page.screenshot({ path: testInfo.outputPath(`restored-stop-${cell}.png`) });
        console.log(`382 restored STOP ${cell}: ${JSON.stringify(seen)}`);
        expect(seen.emailText, `${cell}: fixed emailed line`).toBe("I emailed Sarah at 8:50 PM.");
        if (w === 390 && step === 0) expect(seen.emailLines, `${cell}: email line stays on one line`).toBe(1);
        if (w === 390 && step === 4) expect(seen.emailLines, `${cell}: email line wraps`).toBe(2);
        expect(seen.coversEmail, `${cell}: pill covers I emailed Sarah ${JSON.stringify(seen)}`).toBe(false);
        expect(seen.coversFalse, `${cell}: pill covers This is a false alarm ${JSON.stringify(seen)}`).toBe(false);
        expect(seen.coversHung, `${cell}: pill covers I hung up ${JSON.stringify(seen)}`).toBe(false);
        expect(seen.coversCall, `${cell}: pill covers Call Sarah ${JSON.stringify(seen)}`).toBe(false);
        if (w === 390 && step === 4) {
          expect(seen.cardWhole, `${cell}: STOP card is wholly in view ${JSON.stringify(seen)}`).toBe(true);
          expect(seen.pillShown, `${cell}: More below shows ${JSON.stringify(seen)}`).toBe(true);
          expect(seen.place, `${cell}: pill rests in the gap under the card ${JSON.stringify(seen)}`).toBe("rest");
        }
        if (w === 320 && step === 4) {
          expect(seen.cardCut, `${cell}: STOP card is cut, so placement stays as on main ${JSON.stringify(seen)}`).toBe(true);
        }

        await page.unroute("**/api/transcription/secret");
        await page.unroute("**/api/helper-email");
      }
    });
    });
    });
});
