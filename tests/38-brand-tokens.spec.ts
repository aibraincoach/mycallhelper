import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Slice 28 (#60): the app wears the signed brand. Replaces the two "#71 changed
// nothing" tests (38-color-token-values, 38-color-token-parity), whose job is done.
// Large-print look: design/brand/tokens.css is now the designer's design/sharp/tokens.css,
// and design/brand/app-tokens.css holds what the app keeps (status colours, high contrast).
//
// 1. Every token in design/brand/tokens.css and design/brand/app-tokens.css has that value
//    in the app, at normal and high contrast. The typeface is checked by its loaded face.
// 2. Every pair in design/brand/palette.json, computed from the app's own colours, meets
//    its WCAG need: 7:1 for text, 3:1 for control outlines and the focus ring (Issue 79).

const BRAND = path.join(__dirname, "..", "design", "brand");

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
const isHigh = (sel: string) => sel.includes('[data-contrast="high"]') && !sel.includes(":not(");
const NORMAL = { ...declarations("tokens.css", (s) => !isHigh(s)), ...declarations("app-tokens.css", (s) => !isHigh(s)) };
const HIGH = {
  ...NORMAL,
  ...declarations("tokens.css", isHigh),
  ...declarations("app-tokens.css", isHigh),
};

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
        // The typeface: the app's stack puts the self-hosted face (next/font/local, a generated
        // family name) first, then the brand's stack word for word; that face must be loaded.
        if (name === "--font-family") {
          const app = css(name);
          const first = app.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
          const loaded = [...document.fonts].some((f) => f.family.replace(/^['"]|['"]$/g, "") === first && f.status === "loaded");
          out[name] = { app: app.endsWith(value) && loaded ? value : `${app} (face ${first} loaded: ${loaded})`, brand: value };
          continue;
        }
        // A non-colour token that names another token resolves to the same value in the app.
        if (!name.startsWith("--color") && /^var\(--[\w-]+\)$/.test(value)) {
          out[name] = { app: css(name), brand: css(value.slice(4, -1)) };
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

type Row = { label: string; fg: string; bg: string; need: number };
const PALETTE: { rows: Row[] } = JSON.parse(fs.readFileSync(path.join(BRAND, "palette.json"), "utf8"));
/** palette.json keys to app tokens. */
const TOKEN: Record<string, string> = {
  bg: "--color-bg",
  surface: "--color-surface",
  text: "--color-text",
  muted: "--color-muted",
  brand: "--color-brand",
  brand_strong: "--color-brand-strong",
  on_brand: "--color-on-brand",
  brand_tint: "--color-brand-tint",
  note_older: "--color-note-older",
  control_border: "--color-control-border",
  tint: "--color-tint",
  border: "--color-border",
  panel_border: "--color-panel-border",
  careful_text: "--color-careful-text",
  careful_bg: "--color-careful-bg",
  careful_ink: "--color-text",
  stop: "--color-stop",
  stop_text: "--color-stop-text",
  people: "--color-people",
  people_wash: "--color-people-wash",
  listening: "--color-listening",
  listening_wash: "--color-listening-wash",
  olive_wash: "--color-olive-wash",
  honey: "--color-honey",
};

test("every palette pair meets its contrast need with the app's own colours", async ({ page }) => {
  const lines: string[] = [];
  const failures: string[] = [];
  for (const contrast of ["normal", "high"] as const) {
    await seedSettings(page, { textStep: 0, contrast });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const ratios = await page.evaluate(
      ({ rows, token }) => {
        const probe = document.createElement("div");
        document.body.append(probe);
        const rgb = (name: string) => {
          probe.style.color = `var(${name})`;
          return getComputedStyle(probe).color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        };
        const lum = ([r, g, b]: number[]) => {
          const c = (v: number) => {
            const s = v / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
        };
        const out = rows.map((r) => {
          const a = lum(rgb(token[r.fg]));
          const b = lum(rgb(token[r.bg]));
          return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
        });
        probe.remove();
        return out;
      },
      { rows: PALETTE.rows, token: TOKEN },
    );
    PALETTE.rows.forEach((r, i) => {
      lines.push(`${contrast} ${r.label}: ${ratios[i]}:1 (needs ${r.need}:1)`);
      if (ratios[i] < r.need) failures.push(`${contrast} ${r.label}: ${ratios[i]}:1, needs ${r.need}:1`);
    });
  }
  for (const r of PALETTE.rows) for (const k of [r.fg, r.bg]) expect(TOKEN[k], `palette key ${k}`).toBeTruthy();
  console.log(lines.join("\n"));
  expect(failures).toEqual([]);
});
