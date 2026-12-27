import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { DEMO_SAMPLE_WAV_PATH } from "../lib/listening/demo-audio";
import { installFakeCall, openRealListening, routeFakeCall } from "./73-real-path";
import { sampleReply } from "./listening-script";
import { FAKE_DEVICE, FAKE_UI_ALLOW } from "./no-paid-calls";

// Issues 330 and 335: security headers, with the no-flash script still running
// under the content policy. Playwright serves next dev, so the policy under
// test is the development one (unsafe-eval and ws:).
// Playwright allows launchOptions only at file level, not inside describe.
test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_ALLOW] } });

const ROOT = path.resolve(__dirname, "..");

const PRODUCTION_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self' https://api.openai.com; media-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests";

const DEVELOPMENT_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self' https://api.openai.com ws:; media-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

const PERMISSIONS_POLICY =
  "microphone=(self), screen-wake-lock=(self), camera=(), geolocation=(), payment=(), usb=(), display-capture=()";

const EXPECTED_HEADERS: Record<string, string> = {
  "content-security-policy": DEVELOPMENT_CSP,
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "permissions-policy": PERMISSIONS_POLICY,
  "cross-origin-opener-policy": "same-origin",
};

function headerMap(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) out[key.toLowerCase()] = value;
  return out;
}

function expectSecurityHeaders(headers: Record<string, string>, label: string) {
  const got = headerMap(headers);
  for (const [name, value] of Object.entries(EXPECTED_HEADERS)) {
    expect(got[name], `${label} ${name}`).toBe(value);
  }
}

async function collectCsp(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    const hits: Array<{ directive: string; blocked: string; disposition: string }> = [];
    (window as unknown as { __csp: typeof hits }).__csp = hits;
    document.addEventListener("securitypolicyviolation", (event) => {
      hits.push({
        directive: event.effectiveDirective,
        blocked: event.blockedURI,
        disposition: event.disposition,
      });
    });
  });
}

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test("the production policy is exactly the reviewed one", async () => {
  const { contentSecurityPolicy } = await import("../lib/security-headers");
  expect(contentSecurityPolicy(true, true)).toBe(PRODUCTION_CSP);
  expect(contentSecurityPolicy(true, false)).toBe(PRODUCTION_CSP.replace("; upgrade-insecure-requests", ""));
});

test("the development policy differs only by unsafe-eval, ws: and no upgrade", async () => {
  const { contentSecurityPolicy } = await import("../lib/security-headers");
  expect(contentSecurityPolicy(false, true)).toBe(DEVELOPMENT_CSP);
});

test("every response carries the headers", async ({ request, page, baseURL }) => {
  const origin = new URL(baseURL ?? "http://127.0.0.1:3100").origin;
  const paths = ["/", "/my-calls", "/api/session", "/icon.svg", DEMO_SAMPLE_WAV_PATH, "/no-such-page"];
  for (const p of paths) {
    const res = await request.get(`${origin}${p}`, { maxRedirects: 0 });
    expectSecurityHeaders(res.headers(), p);
  }

  const home = await request.get(`${origin}/`);
  const html = await home.text();
  const asset = html.match(/\/_next\/static\/[^"']+/);
  expect(asset, "home HTML names a Next static asset").toBeTruthy();
  const assetRes = await request.get(`${origin}${asset![0]}`);
  expectSecurityHeaders(assetRes.headers(), asset![0]);

  const legacy = await request.get(`${origin}/mycallhelper/welcome`, { maxRedirects: 0 });
  expect(legacy.status()).toBe(308);
  expectSecurityHeaders(legacy.headers(), "/mycallhelper/welcome");

  await page.goto(MY_CALLS);
  await waitForHydration(page);
});

test("issue 335: the stored text size and contrast apply before the app scripts run", async ({ page }) => {
  await collectCsp(page);
  await seedSettings(page, { textStep: 3, contrast: "high" });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/_next/static/**", async (route) => {
    if (route.request().resourceType() === "script") await held;
    await route.continue();
  });
  await page.goto(MY_CALLS, { waitUntil: "commit" });
  await expect(page.locator("html")).toHaveAttribute("data-text-step", "3");
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  release();
  await waitForHydration(page);
  expect(await page.evaluate(() => (window as unknown as { __csp: unknown[] }).__csp)).toEqual([]);
});

test("the sample call sound can still be fetched with the policy on", async ({ page, request, baseURL }) => {
  await collectCsp(page);
  const origin = new URL(baseURL ?? "http://127.0.0.1:3100").origin;
  const wav = await request.get(`${origin}${DEMO_SAMPLE_WAV_PATH}`);
  expect(wav.ok()).toBeTruthy();
  await page.goto(APP);
  await waitForHydration(page);
  const fetched = await page.evaluate(async (wavPath) => {
    const res = await fetch(wavPath);
    return { ok: res.ok, bytes: (await res.arrayBuffer()).byteLength };
  }, DEMO_SAMPLE_WAV_PATH);
  expect(fetched.ok).toBeTruthy();
  expect(fetched.bytes).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { __csp: unknown[] }).__csp)).toEqual([]);
});

test.describe("call path with the policy on", () => {
  test("the microphone and the OpenAI realtime call still connect", async ({ page }) => {
    await collectCsp(page);
    await installFakeCall(page);
    const log = await routeFakeCall(page, sampleReply);
    await openRealListening(page);
    expect(log.secrets).toBeGreaterThan(0);
    expect(log.offers).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as unknown as { __fake: { gum: number } }).__fake.gum)).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as unknown as { __csp: unknown[] }).__csp)).toEqual([]);
  });
});

test("read-aloud still works with the policy on", async ({ page }) => {
  await collectCsp(page);
  await page.addInitScript(() => {
    const spoken: string[] = [];
    (window as unknown as { __spoken: string[] }).__spoken = spoken;
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak: (utterance: SpeechSynthesisUtterance) => {
          spoken.push(utterance.text);
          utterance.onend?.(new Event("end") as SpeechSynthesisEvent);
        },
        cancel: () => {},
        getVoices: () => [],
        paused: false,
        pending: false,
        speaking: false,
      },
    });
  });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper: Function; putCall: Function } }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    await db.putCall({
      id: "s330-saved",
      startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      length: 120,
      title: "Call from the phone company",
      about: ["Said the account would be cut off today."],
      notes: [],
      fullText: "Caller: hello.",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
  });
  await page.goto(`${APP}call?id=s330-saved`);
  await waitForHydration(page);
  await page.getByTestId("call-more").click();
  await page.getByTestId("menu-read-aloud").click();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { __csp: unknown[] }).__csp)).toEqual([]);
});

test("issue 335: one dangerouslySetInnerHTML in the app, and its string has no interpolation", async () => {
  const files = ["app", "components", "lib"].flatMap((dir) => walkFiles(path.join(ROOT, dir)));
  const sinks: string[] = [];
  const banned: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file).split(path.sep).join("/");
    if (text.includes("dangerouslySetInnerHTML")) sinks.push(rel);
    for (const needle of ["eval(", "new Function(", "innerHTML =", "outerHTML =", "insertAdjacentHTML(", "document.write("]) {
      if (text.includes(needle)) banned.push(`${rel}: ${needle}`);
    }
  }
  expect(sinks).toEqual(["app/layout.tsx"]);
  expect(banned).toEqual([]);
  const layout = fs.readFileSync(path.join(ROOT, "app/layout.tsx"), "utf8");
  const match = layout.match(/const NO_FLASH_SCRIPT = `([\s\S]*?)`;/);
  expect(match, "NO_FLASH_SCRIPT template").toBeTruthy();
  expect(match![1].includes("${")).toBe(false);
});

test("issue 335: the policy has no hash and no nonce", async () => {
  const { contentSecurityPolicy } = await import("../lib/security-headers");
  const policy = contentSecurityPolicy(true, true);
  expect(policy).not.toMatch(/'sha(256|384|512)-/);
  expect(policy).not.toMatch(/'nonce-/);
});

test("issue 335: the recorded hash is still the script's hash", async () => {
  const layout = fs.readFileSync(path.join(ROOT, "app/layout.tsx"), "utf8");
  const match = layout.match(/const NO_FLASH_SCRIPT = `([\s\S]*?)`;/);
  expect(match).toBeTruthy();
  const hash = crypto.createHash("sha256").update(match![1]).digest("base64");
  expect(hash).toBe("68jzyaN8vxToldcD5W/8NnRQApLxJ3Yfzw7LVRNqyMA=");
});

type CspHit = { directive: string; blocked: string; disposition: string };

async function cspHits(page: import("@playwright/test").Page): Promise<CspHit[]> {
  return page.evaluate(() => (window as unknown as { __csp: CspHit[] }).__csp ?? []);
}

// Issue 306 plan, added #330 checks. Fake providers only; OpenAI is answered in the page.
test.describe("added header checks from the 306 plan", () => {
  test.use({
    allowedConsoleErrors: [/Content Security Policy|Refused to|404|Failed to load resource|net::ERR_/],
  });

  test("script-src-attr refuses an attribute handler while a React-attached handler still works", async ({ page }) => {
    await collectCsp(page);
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => {
      (window as unknown as { __attrHandler: number }).__attrHandler = 0;
      const img = document.createElement("img");
      img.setAttribute("onerror", "window.__attrHandler = 1");
      img.src = "/no-such-image-for-csp-attr.png";
      document.body.appendChild(img);
    });
    await expect
      .poll(async () => (await cspHits(page)).some((hit) => hit.directive === "script-src-attr"))
      .toBe(true);
    expect(await page.evaluate(() => (window as unknown as { __attrHandler: number }).__attrHandler)).toBe(0);

    await page.getByTestId("welcome-try-sample").click();
    await expect(page).toHaveURL(/\/demo|\/listening/);
  });

  test("connect-src allows api.openai.com and refuses another origin", async ({ page }) => {
    await collectCsp(page);
    await page.route("https://api.openai.com/**", (route) =>
      route.fulfill({ status: 204, body: "" }),
    );
    await page.goto(APP);
    await waitForHydration(page);

    await page.evaluate(async () => {
      try {
        await fetch("https://api.openai.com/v1/models");
      } catch {
        // A refused or held call is not the check; the CSP report is.
      }
    });
    expect(
      (await cspHits(page)).filter((hit) => hit.directive === "connect-src" && /api\.openai\.com/.test(hit.blocked)),
      "api.openai.com gives no CSP violation",
    ).toEqual([]);

    await page.evaluate(async () => {
      try {
        await fetch("https://example.com/");
      } catch {
        // connect-src refuses the other origin.
      }
    });
    await expect
      .poll(async () =>
        (await cspHits(page)).some((hit) => hit.directive === "connect-src" && /example\.com/.test(hit.blocked)),
      )
      .toBe(true);
  });

  test("the live-run pages keep __csp empty at 200% and high contrast", async ({ page }) => {
    test.setTimeout(120_000);
    await collectCsp(page);
    await seedSettings(page, { textStep: 4, contrast: "high" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { setHelper: Function; putCall: Function } }).__myCallHelperDb;
      await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
      await db.putCall({
        id: "s330-walk",
        startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        length: 120,
        title: "Call from the phone company",
        about: ["Said the account would be cut off today."],
        notes: [],
        fullText: "Caller: hello.",
        verdict: "ok",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
    });

    const pages: Array<{ path: string; ready: string }> = [
      { path: `${APP}welcome`, ready: '[data-testid="welcome-try-sample"]' },
      { path: `${APP}help`, ready: '[data-testid="help-screen"]' },
      { path: `${APP}allow-microphone`, ready: '[data-testid="allow-continue"]' },
      { path: `${APP}problem?kind=a`, ready: '[data-testid="problem-title"]' },
      { path: `${APP}this-page-is-not-here`, ready: '[data-testid="not-found"]' },
      { path: `${APP}demo`, ready: '[data-testid="demo-start-button"], [data-testid="listening"]' },
      { path: MY_CALLS, ready: '[data-testid="my-calls-screen"]' },
      { path: `${APP}call?id=s330-walk`, ready: '[data-testid="verdict-card"]' },
    ];
    for (const screen of pages) {
      await page.goto(screen.path);
      await waitForHydration(page);
      await expect(page.locator(screen.ready).first()).toBeVisible({ timeout: 10_000 });
      expect(await cspHits(page), `${screen.path} __csp empty`).toEqual([]);
    }
  });
});
