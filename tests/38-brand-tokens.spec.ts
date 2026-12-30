import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// V5's signed palette replaces the legacy names on migrated screens.
const BRAND = path.join(__dirname, "..", "design", "v5");

/** `--name: value;` declarations of one selector's block(s) in a CSS file. */
function declarations(file: string, selector: (sel: string) => boolean): Record<string, string> {
  const css = fs.readFileSync(path.join(BRAND, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (!selector(m[1].trim())) continue;
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]] = d[2].trim();
  }
  return out;
}
const NORMAL = declarations("tokens.css", sel => sel === ":root");
const HIGH = { ...NORMAL, "--c-ink": NORMAL["--hc-ink"], "--c-line": NORMAL["--hc-line"],
  "--c-control": NORMAL["--hc-control"], "--c-muted": NORMAL["--hc-muted"], "--c-stop": "#981B12" };

test("every brand token has its value in the app, at normal and high contrast", async ({ page }) => {
  const failures: string[] = [];
  for (const [contrast, want] of [["normal", NORMAL], ["high", HIGH]] as const) {
    await seedSettings(page, { textStep: 0, contrast });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.locator("html")).toHaveAttribute("data-contrast", contrast);
    const got = await page.evaluate(async (want) => {
      await document.fonts.ready;
      const out: Record<string, { app: string; brand: string }> = {};
      const probe = document.createElement("div");
      document.body.append(probe);
      const css = (name: string) => getComputedStyle(probe).getPropertyValue(name).trim();
      for (const [name, value] of Object.entries(want)) {
        if (!css(name)) {
          out[name] = { app: "(missing)", brand: value };
          continue;
        }
        // The signed, self-hosted font must be loaded.
        if (name === "--font") {
          const app = css(name);
          const first = app.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
          const loaded = [...document.fonts].some((f) => f.family.replace(/^['"]|['"]$/g, "") === first && f.status === "loaded");
          out[name] = { app: app === value && loaded ? value : `${app} (face ${first} loaded: ${loaded})`, brand: value };
          continue;
        }
        if (name === "--focus" || name.startsWith("--t-")) {
          probe.style.setProperty("--expected", value);
          out[name] = { app: css(name), brand: css("--expected") };
          continue;
        }
        // Colours compare as computed colours (a var() resolves to its target); anything else as text.
        if (/^(#|var\()/.test(value)) {
          probe.style.color = `var(${name})`;
          const app = getComputedStyle(probe).color;
          probe.style.color = value;
          const brand = getComputedStyle(probe).color;
          out[name] = { app, brand };
        } else {
          out[name] = { app: getComputedStyle(probe).getPropertyValue(name).trim(), brand: value };
        }
      }
      probe.remove();
      return out;
    }, want);
    for (const [name, v] of Object.entries(got)) if (v.app !== v.brand) failures.push(`${contrast} ${name}: app ${v.app}, brand ${v.brand}`);
  }
  expect(Object.keys(NORMAL).length).toBeGreaterThan(20);
  expect(failures).toEqual([]);
});

function ratio(a: string, b: string) {
  const light = (value: string) => {
    const rgb = value.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    const linear = rgb.map(v => v / 255 <= .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4);
    return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
  };
  const x = light(a), y = light(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}

test("V5 palette and rendered control edges meet contrast needs", async ({ page }) => {
  const pairs: [string, string, number][] = [
    ["--c-ink", "--c-page", 7], ["--c-ink", "--c-card", 7],
    ["--c-muted", "--c-card", 7], ["--c-muted", "--c-page", 4.5],
    ["--c-accent", "--c-card", 4.5], ["--c-accent", "--c-page", 4.5],
    ["--c-stop", "--c-card", 4.5], ["--c-careful-ink", "--c-careful-bg", 7],
    ["--c-careful-tag", "--c-page", 4.5], ["--c-careful-dot", "--c-page", 3],
    ["--c-ok", "--c-page", 3], ["--c-control", "--c-page", 3], ["--c-control", "--c-card", 3],
  ];
  for (const contrast of ["normal", "high"] as const) {
    await seedSettings(page, { textStep: 0, contrast });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const sample = page.getByTestId("try-sample-call");
    await expect(sample).toBeVisible();
    for (let i = 0; i < 20 && !await sample.evaluate(el => el === document.activeElement); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(sample).toBeFocused();
    const measured = await sample.evaluate((el, pairs) => {
      const probe = document.createElement("span");
      el.append(probe);
      const rgb = (name: string) => {
        probe.style.color = `var(${name})`;
        return getComputedStyle(probe).color;
      };
      const colours = pairs.map(([a, b]) => [rgb(a), rgb(b)]);
      const button = getComputedStyle(el);
      const edges = { edge: button.borderTopColor, width: parseFloat(button.borderTopWidth),
        page: rgb("--c-page"), card: button.backgroundColor, shadow: button.boxShadow };
      probe.remove();
      return { colours, edges };
    }, pairs);
    for (const [index, [a, b, minimum]] of pairs.entries()) {
      const value = ratio(...measured.colours[index] as [string, string]);
      console.log(`${contrast} ${a}/${b}: ${value.toFixed(2)}:1`);
      expect.soft(value, `${contrast} ${a}/${b}`).toBeGreaterThanOrEqual(minimum);
    }
    expect(measured.edges.width).toBeGreaterThanOrEqual(1);
    const ring = measured.edges.shadow.match(/rgba?\([^)]+\)/g)?.at(-1);
    expect(ring, "visible keyboard ring").toBeTruthy();
    expect(measured.edges.shadow).toContain("5px");
    for (const bg of [measured.edges.page, measured.edges.card]) {
      console.log(`${contrast} actual secondary edge ${measured.edges.edge} / ${bg}: ${ratio(measured.edges.edge, bg).toFixed(2)}:1; focus ${ring}: ${ratio(ring!, bg).toFixed(2)}:1`);
      expect.soft(ratio(measured.edges.edge, bg)).toBeGreaterThanOrEqual(3);
      expect.soft(ratio(ring!, bg)).toBeGreaterThanOrEqual(3);
    }
    await page.evaluate(async () => {
      await (window as any).__myCallHelperDb.putCall({ id: "contrast", title: "A saved call",
        startTime: "2026-12-20T10:00:00Z", length: 60, about: [], notes: [], fullText: "Hello.",
        verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false });
    });
    await page.reload();
    await page.getByTestId("delete-all-calls").click();
    const dialog = page.getByTestId("delete-all-dialog");
    const plain = dialog.getByTestId("delete-all-confirm");
    await page.getByTestId("delete-all-keep").focus();
    await page.keyboard.press("Tab");
    await expect(plain).toBeFocused();
    const outline = await plain.evaluate(el => {
      const css = getComputedStyle(el);
      return { border: css.borderTopColor, background: getComputedStyle(el.closest("dialog")!).backgroundColor,
        shadow: css.boxShadow, width: parseFloat(css.borderTopWidth) };
    });
    const modalRing = outline.shadow.match(/rgba?\([^)]+\)/g)?.at(-1);
    expect(modalRing).toBeTruthy();
    expect(outline.width).toBeGreaterThanOrEqual(1);
    console.log(`${contrast} dialog secondary outline ${outline.border}/${outline.background}: ${ratio(outline.border, outline.background).toFixed(2)}:1; focus ${modalRing}: ${ratio(modalRing!, outline.background).toFixed(2)}:1`);
    expect.soft(ratio(outline.border, outline.background)).toBeGreaterThanOrEqual(3);
    expect.soft(ratio(modalRing!, outline.background)).toBeGreaterThanOrEqual(3);
    await page.getByTestId("delete-all-keep").click();
    await page.evaluate(() => (window as any).__myCallHelperDb.deleteCall("contrast"));
  }
});
