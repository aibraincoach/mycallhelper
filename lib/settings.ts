// Readability settings: text size step and high contrast.
// localStorage is authoritative (the packet's rule); the IndexedDB `settings`
// store mirrors the same two fields for the stored data shape.

export const TEXT_STEPS = [1, 1.25, 1.5, 1.75, 2] as const;
export const TEXT_STEP_PERCENT = [100, 125, 150, 175, 200] as const;
export const LAST_TEXT_STEP = TEXT_STEPS.length - 1;

export type ContrastMode = "normal" | "high";

export type Settings = {
  textStep: number;
  contrast: ContrastMode;
};

export const DEFAULT_SETTINGS: Settings = { textStep: 0, contrast: "normal" };

// Must stay in step with the no-flash script in app/layout.tsx.
export const SETTINGS_STORAGE_KEY = "mch.settings";

function normalize(raw: unknown): Settings {
  const value = (raw ?? {}) as Partial<Settings>;
  const step = value.textStep;
  const textStep =
    typeof step === "number" && Number.isInteger(step) && step >= 0 && step <= LAST_TEXT_STEP
      ? step
      : DEFAULT_SETTINGS.textStep;
  const contrast = value.contrast === "high" ? "high" : "normal";
  return { textStep, contrast };
}

export function readSettings(): Settings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    return normalize(JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? "null"));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Apply settings to the document so CSS picks them up before the next paint. */
export function applySettings(settings: Settings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-text-step", String(settings.textStep));
  root.setAttribute("data-contrast", settings.contrast);
}

export function writeSettings(settings: Settings): void {
  if (typeof window === "undefined") return;
  const clean = normalize(settings);
  try {
    // Slice 49 (issue 14): the language choice shares this entry (lib/i18n/client.ts); keep it.
    let lang: unknown;
    try {
      lang = (JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? "null") as { lang?: unknown } | null)?.lang;
    } catch {
      lang = undefined;
    }
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(typeof lang === "string" ? { ...clean, lang } : clean));
  } catch {
    // A full or blocked localStorage must not break the controls.
  }
  applySettings(clean);
}
