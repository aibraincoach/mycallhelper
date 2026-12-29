import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SAMPLE_LINES, sampleReply, SARAH, say } from "./listening-script";
import { installFakeCall, routeFakeCall, waitConnected } from "./73-real-path";
import zlib from "node:zlib";

// Issues 492 and 491: after a failed connect the bottom bar shows Not listening
// and Close; the ! mark is 1em of its label. Fake providers only.

test.use({
  launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  deviceScaleFactor: 4,
  allowedConsoleErrors: [/Failed to load resource|Failed to fetch|net::ERR_|ERR_INTERNET_DISCONNECTED|status of 5\d\d/],
});

const CALLS = "https://api.openai.com/v1/realtime/calls";

async function gotoListening(page: Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
}

async function failConnect(page: Page): Promise<void> {
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);
  await page.route(CALLS, (route) => route.abort());
  await gotoListening(page);
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 15_000 });
}

async function holdOffers(page: Page): Promise<{ offers: () => number; release: (i?: number) => void }> {
  const releases: Array<() => void> = [];
  let count = 0;
  await page.route(CALLS, async (route) => {
    const i = count;
    count += 1;
    await new Promise<void>((resolve) => {
      releases[i] = resolve;
    });
    await route.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake-answer" }).catch(() => {});
  });
  return {
    offers: () => count,
    release: (i = 0) => releases[i]?.(),
  };
}

async function markLook(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const shadow = style.boxShadow.match(/([\d.]+)px inset/);
    const stroke = el instanceof SVGElement ? parseFloat(style.strokeWidth) : shadow ? parseFloat(shadow[1]) : parseFloat(style.borderTopWidth);
    const bang = el.querySelector("[data-mark-bang]") ?? el;
    const bangStyle = getComputedStyle(bang);
    return {
      width: box.width,
      height: box.height,
      stroke,
      color: style.color,
      bangSize: parseFloat(bangStyle.fontSize),
      bangWeight: bangStyle.fontWeight,
    };
  });
}

function decodePng(buf: Buffer): { width: number; height: number; data: Buffer } {
  if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("not a png");
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") idat.push(Buffer.from(data));
    else if (type === "IEND") break;
    offset += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) throw new Error(`png ${bitDepth}/${colorType}`);
  const bpp = colorType === 6 ? 4 : 3;
  const inflated = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const rgba = Buffer.alloc(width * height * 4);
  let src = 0;
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = inflated[src];
    src += 1;
    const row = Buffer.from(inflated.subarray(src, src + stride));
    src += stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= bpp ? row[i - bpp] : 0;
      const up = prev[i];
      const upLeft = i >= bpp ? prev[i - bpp] : 0;
      if (filter === 1) row[i] = (row[i] + left) & 255;
      else if (filter === 2) row[i] = (row[i] + up) & 255;
      else if (filter === 3) row[i] = (row[i] + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        row[i] = (row[i] + pr) & 255;
      } else if (filter !== 0) throw new Error(`png filter ${filter}`);
    }
    for (let x = 0; x < width; x++) {
      const s = x * bpp;
      const d = (y * width + x) * 4;
      rgba[d] = row[s];
      rgba[d + 1] = row[s + 1];
      rgba[d + 2] = row[s + 2];
      rgba[d + 3] = bpp === 4 ? row[s + 3] : 255;
    }
    prev = row;
  }
  return { width, height, data: rgba };
}

async function drawnBang(page: Page, selector: string) {
  const shot = await page.locator(selector).screenshot();
  const { data, width, height } = decodePng(shot);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const radius = Math.min(width, height) / 2;
  const dark: Array<{ x: number; y: number; dist: number }> = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 200) continue;
      if (data[i] > 90 || data[i + 1] > 90 || data[i + 2] > 90) continue;
      dark.push({ x, y, dist: Math.hypot(x - cx, y - cy) });
    }
  }
  const ring = dark.filter((pixel) => pixel.dist > radius * 0.62);
  const bang = dark.filter((pixel) => pixel.dist < radius * 0.42);
  const ringInner = ring.length ? Math.min(...ring.map((pixel) => pixel.dist)) : 0;
  const bangOuter = bang.length ? Math.max(...bang.map((pixel) => pixel.dist)) : 0;
  const ys = bang.map((pixel) => pixel.y);
  const mid = Math.floor(height / 2);
  let strokeRun = 0;
  let started = false;
  for (let x = 0; x < width; x++) {
    const i = (mid * width + x) * 4;
    const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
    const ink = data[i + 3] > 200 && lum < 180;
    if (ink) {
      strokeRun += 1;
      started = true;
    } else if (started) break;
  }
  return {
    width,
    height,
    bangHeight: bang.length ? Math.max(...ys) - Math.min(...ys) + 1 : 0,
    bangInside: bang.length > 0 && ring.length > 0 && bangOuter < ringInner - 1,
    strokeCss: strokeRun / 4,
  };
}

test("a failed connect shows Not listening and Close, with no timer and no Connecting", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await failConnect(page);
  const bar = page.getByTestId("listen-bar");
  await expect(bar).toBeVisible();
  await expect(bar.getByTestId("bar-status")).toHaveText("Not listening");
  await expect(bar.getByTestId("bar-status")).toHaveCSS("font-weight", "600");
  await expect(bar.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(page.getByTestId("listening-timer")).toHaveCount(0);
  await expect(bar).not.toContainText("Connecting");
  await expect(page.getByTestId("stop-listening")).toHaveCount(0);
  await expect(page.getByTestId("cancel-connecting")).toHaveCount(0);
  await expect(page.getByTestId("listening-pill")).toHaveCount(0);
  await expect(page.getByTestId("connect-try-again")).toBeVisible();
  await expect(page.getByTestId("connect-go-back")).toHaveCount(0);
});

test("after a failed connect the heading and the browser tab say Not listening, and Try again brings Getting ready to listen back", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);
  const sdp = await holdOffers(page);
  await gotoListening(page);
  await expect.poll(sdp.offers).toBe(1);
  await expect(page.locator(".listen-title")).toHaveText("Getting ready to listen");
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".listen-title")).toHaveText("Not listening");
  await expect(page).toHaveTitle("Not listening");
  await page.getByTestId("connect-try-again").click();
  await expect.poll(sdp.offers).toBe(2);
  await expect(page.locator(".listen-title")).toHaveText("Getting ready to listen");
  await expect(page).not.toHaveTitle("Not listening");
});

test("after a failure, Tab goes from Try again to Close", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await failConnect(page);
  await expect(page.getByTestId("connect-try-again")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("connect-close")).toBeFocused();
});

test("Try again keeps its full width and draws the focus ring inside its edge", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await failConnect(page);
  const button = page.getByTestId("connect-try-again");
  await expect(button).toBeFocused();
  const look = await button.evaluate((el) => {
    const wrap = el.parentElement!;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const wrapBox = wrap.getBoundingClientRect();
    return {
      width: box.width,
      wrapWidth: wrapBox.width,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      outlineOffset: style.outlineOffset,
      outlineColor: style.outlineColor,
      shadow: style.boxShadow,
    };
  });
  expect(look.width, "Try again stays full width").toBeCloseTo(look.wrapWidth, 0);
  expect(look.outlineStyle).toBe("solid");
  expect(parseFloat(look.outlineWidth)).toBeGreaterThanOrEqual(3);
  expect(parseFloat(look.outlineOffset), "the ring sits inside the edge").toBeLessThanOrEqual(-5);
  expect(look.outlineColor).toBe("rgb(19, 20, 15)");

  const shot = await button.screenshot();
  const { data, width, height } = decodePng(shot);
  const mid = Math.floor(width / 2);
  const pixel = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return { r: data[i], g: data[i + 1], b: data[i + 2] };
  };
  const near = (p: { r: number; g: number; b: number }, r: number, g: number, b: number) =>
    Math.abs(p.r - r) < 30 && Math.abs(p.g - g) < 30 && Math.abs(p.b - b) < 30;
  // deviceScaleFactor 4: 2px white gap, then a 3px ink ring, measured down from the top edge.
  const gap = pixel(mid, 4);
  const ring = pixel(mid, 14);
  expect(near(gap, 255, 255, 255), `white gap ${JSON.stringify(gap)}`).toBe(true);
  expect(near(ring, 19, 20, 15), `ink ring ${JSON.stringify(ring)}`).toBe(true);
  expect(height).toBeGreaterThan(20);

  await page.evaluate(() => (document.documentElement.dataset.contrast = "high"));
  await button.focus();
  const high = await button.evaluate((el) => getComputedStyle(el).outlineColor);
  expect(high).toBe("rgb(0, 0, 0)");
  const highShot = await button.screenshot();
  const highPng = decodePng(highShot);
  const highMid = Math.floor(highPng.width / 2);
  const highPixel = (y: number) => {
    const i = (y * highPng.width + highMid) * 4;
    return { r: highPng.data[i], g: highPng.data[i + 1], b: highPng.data[i + 2] };
  };
  expect(near(highPixel(4), 255, 255, 255), `high contrast white gap ${JSON.stringify(highPixel(4))}`).toBe(true);
  expect(near(highPixel(14), 0, 0, 0), `high contrast black ring ${JSON.stringify(highPixel(14))}`).toBe(true);

  await page.evaluate(() => (document.documentElement.dataset.contrast = "normal"));
  await page.emulateMedia({ forcedColors: "active" });
  await button.focus();
  const forced = await button.evaluate((el) => {
    const style = getComputedStyle(el);
    return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineOffset: style.outlineOffset };
  });
  expect(forced.outlineStyle, "forced colours keep a real outline").toBe("solid");
  expect(parseFloat(forced.outlineWidth)).toBeGreaterThanOrEqual(2);
  expect(parseFloat(forced.outlineOffset)).toBeLessThan(0);
});

test("Close returns to My calls", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await failConnect(page);
  await page.getByTestId("listen-bar").getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/\/my-calls$/);
});

test("Close returns to the start page when that is where the person started", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);
  await page.route(CALLS, (route) => route.abort());
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("listen-bar").getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("Try again puts Connecting and Cancel back in the bar, then the listening bar returns", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);
  const sdp = await holdOffers(page);
  await gotoListening(page);
  await expect.poll(sdp.offers).toBe(1);
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("connect-try-again").click();
  await expect.poll(sdp.offers).toBe(2);
  const bar = page.getByTestId("listen-bar");
  await expect(bar).toBeVisible();
  await expect(bar.getByTestId("connecting-bar-label")).toHaveText("Connecting…");
  await expect(bar.getByTestId("cancel-connecting")).toBeVisible();
  await expect(page.getByTestId("listen-connect-failed")).toBeVisible();
  sdp.release(0);
  sdp.release(1);
  await waitConnected(page, 2);
  await expect(page.getByTestId("listen-connect-failed")).toHaveCount(0);
  await expect(page.getByTestId("stop-listening")).toBeVisible();
  await expect(page.getByTestId("listening-timer")).toBeVisible();
});

test("Close is at least 56px tall at 320x568 and 200%, and fits beside Not listening", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await failConnect(page);
  const look = await page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]')!;
    const status = bar.querySelector<HTMLElement>('[data-testid="bar-status"]')!;
    const close = [...bar.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Close")!;
    const barBox = bar.getBoundingClientRect();
    const statusBox = status.getBoundingClientRect();
    const closeBox = close.getBoundingClientRect();
    return {
      barHeight: barBox.height,
      closeHeight: closeBox.height,
      closeRight: closeBox.right,
      statusRight: statusBox.right,
      closeLeft: closeBox.left,
      width: window.innerWidth,
      overflow: bar.scrollWidth - bar.clientWidth,
    };
  });
  expect(look.barHeight).toBeGreaterThan(0);
  expect(look.closeHeight).toBeGreaterThanOrEqual(56);
  expect(look.closeRight).toBeLessThanOrEqual(look.width + 1);
  expect(look.closeLeft).toBeGreaterThanOrEqual(look.statusRight - 1);
  expect(look.overflow).toBeLessThanOrEqual(1);
});

test("the Not listening mark is 1em of the pill label at 100% and 200%", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
  await expect(page.getByTestId("listening-pill")).toHaveText("Not listening");

  for (const step of [0, 4] as const) {
    await page.evaluate((value) => (document.documentElement.dataset.textStep = String(value)), step);
    const label = await page.getByTestId("listening-pill").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const mark = await markLook(page, ".v4-pill-mark");
    expect(label, `label at step ${step}`).toBe(step === 0 ? 16 : 20);
    if (step === 0) expect(mark.width).toBeGreaterThanOrEqual(15);
    expect(mark.width, `ring width at step ${step}`).toBeCloseTo(label, 0);
    expect(mark.height, `ring height at step ${step}`).toBeCloseTo(label, 0);
    expect(mark.stroke, `stroke at step ${step}`).toBeCloseTo(Math.max(1.5, label * 0.1), 1);
    expect(mark.bangSize, `bang at step ${step}`).toBeCloseTo(label * 0.7, 0);
    expect(mark.bangWeight).toBe("800");
  }
});

test("the drawn Not listening bang grows with the label and stays inside the ring", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
  await expect(page.getByTestId("listening-pill")).toHaveText("Not listening");

  const drawn: Array<{ label: number; ring: number; bangHeight: number; bangBox: number; bangInside: boolean }> = [];
  for (const step of [0, 4] as const) {
    await page.evaluate((value) => (document.documentElement.dataset.textStep = String(value)), step);
    const label = await page.getByTestId("listening-pill").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const ring = await page.locator(".v4-pill-mark").evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { width: box.width, height: box.height };
    });
    expect(ring.width, `drawn ring width at step ${step}`).toBeCloseTo(label, 0);
    expect(ring.height, `drawn ring height at step ${step}`).toBeCloseTo(label, 0);
    const bang = await drawnBang(page, ".v4-pill-mark");
    const bangBox = await page.locator("[data-mark-bang]").first().evaluate((el) => el.getBoundingClientRect().height);
    expect(bang.bangHeight, `drawn bang height at step ${step}`).toBeGreaterThan(0);
    expect(bang.bangInside, `bang stays inside the ring at step ${step}`).toBe(true);
    expect(bang.strokeCss, `drawn stroke at step ${step}`).toBeGreaterThanOrEqual(Math.max(1.5, label * 0.1) - 0.15);
    expect(bang.strokeCss, `drawn stroke at step ${step}`).toBeLessThanOrEqual(Math.max(1.5, label * 0.1) + 0.4);
    expect(bangBox, `bang box at step ${step}`).toBeCloseTo(label * 0.7, 0);
    drawn.push({ label, ring: ring.width, bangHeight: bang.bangHeight, bangBox, bangInside: bang.bangInside });
  }
  const labelFactor = drawn[1].label / drawn[0].label;
  const bangFactor = drawn[1].bangBox / drawn[0].bangBox;
  expect(labelFactor).toBeCloseTo(20 / 16, 2);
  expect(bangFactor, `bang grew by ${bangFactor}, label by ${labelFactor}`).toBeCloseTo(labelFactor, 1);
  expect(drawn[1].bangHeight, "screenshot bang grows from 100% to 200%").toBeGreaterThan(drawn[0].bangHeight);
});

test("the Not listening ring stays drawn in forced colors", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
  await expect(page.getByTestId("listening-pill")).toHaveText("Not listening");
  await page.emulateMedia({ forcedColors: "active" });
  const label = await page.getByTestId("listening-pill").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const mark = await page.locator(".v4-pill-mark").evaluate((el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return { width: box.width, height: box.height, border: parseFloat(style.borderTopWidth), borderStyle: style.borderTopStyle, shadow: style.boxShadow };
  });
  expect(mark.width, "ring width stays 1em in forced colors").toBeCloseTo(label, 0);
  expect(mark.height, "ring height stays 1em in forced colors").toBeCloseTo(label, 0);
  expect(mark.borderStyle, "forced colors draws the ring as a solid border").toBe("solid");
  // Chromium reports a 1.5px border as 1px. The ring is still drawn.
  expect(mark.border, "forced colors draws the ring as a border").toBeGreaterThanOrEqual(1);
});

test("the bar marks match the pill at the bar label size, and high contrast is black", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("d"));
  await expect(page.getByTestId("bar-status")).toHaveText("Not listening");

  const pillLabel = await page.getByTestId("listening-pill").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const barLabel = await page.getByTestId("bar-status").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const pillMark = await markLook(page, ".v4-pill-mark");
  const barMark = await markLook(page, ".bar-status-mark");
  expect(pillMark.width).toBeCloseTo(pillLabel, 0);
  expect(barMark.width).toBeCloseTo(barLabel, 0);
  expect(barMark.stroke).toBeCloseTo(Math.max(1.5, barLabel * 0.1), 1);

  await page.evaluate(() => (document.documentElement.dataset.contrast = "high"));
  await expect(page.locator(".v4-pill-mark")).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(page.locator(".bar-status-mark")).toHaveCSS("color", "rgb(0, 0, 0)");
});

test("the Not checking bar mark is 1em of the bar label", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await page.route("**/api/check", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }));
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("bar-status")).toHaveText("Not checking");
  const checkingLabel = await page.getByTestId("bar-status").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const checkingMark = await markLook(page, ".bar-status-mark");
  expect(checkingMark.width).toBeCloseTo(checkingLabel, 0);
  expect(checkingMark.stroke).toBeCloseTo(Math.max(1.5, checkingLabel * 0.1), 1);
});

test("at 320px the pill gap stays 8px and Not listening stays whole", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
  const pill = page.getByTestId("listening-pill");
  await expect(pill).toHaveText("Not listening");
  await expect(pill).toHaveCSS("gap", "8px");
  expect(await midWordBreaks(page)).toEqual([]);
});
