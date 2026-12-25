import { expect, test } from "@playwright/test";
import { en, emailLang, isReviewed, LANGS, LANGUAGE_SELECTOR_ON, messages, offeredLangs, pickLang, REVIEWED, reviewedLangs, type Lang, type ReviewedFlags } from "../lib/i18n";

// Slice 49 (issue 14), phase (b): the French and Spanish dictionaries against English,
// the per-string REVIEWED flags, and the gate that decides what the selector offers.
// No browser; no server.

type Leaf = { key: string; kind: "string" | "function" | "list"; value: unknown };

function leaves(obj: unknown, prefix = ""): Leaf[] {
  if (typeof obj === "string") return [{ key: prefix, kind: "string", value: obj }];
  if (typeof obj === "function") return [{ key: prefix, kind: "function", value: obj }];
  if (Array.isArray(obj)) return [{ key: prefix, kind: "list", value: obj }];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

const EN = leaves(en);
const OTHER: Lang[] = ["fr", "es"];

/** Call a dictionary function with sample values for its arguments. */
function sample(fn: (...args: never[]) => unknown): string {
  const args = Array.from({ length: fn.length }, (_, i) => (i === 0 ? "Sarah" : i === 1 ? "10:30" : 3));
  const value = (fn as (...a: unknown[]) => unknown)(...args);
  if (typeof value !== "string") throw new Error("not a string");
  return value;
}

for (const lang of OTHER) {
  test(`${lang}: exactly English's keys, with the same kind and list lengths`, () => {
    const mine = leaves(messages(lang));
    expect(mine.map((l) => `${l.key}:${l.kind}`)).toEqual(EN.map((l) => `${l.key}:${l.kind}`));
    for (const [i, l] of mine.entries()) {
      if (l.kind === "list") expect((l.value as unknown[]).length, l.key).toBe((EN[i].value as unknown[]).length);
      if (l.kind === "function") expect((l.value as () => unknown).length, l.key).toBe((EN[i].value as () => unknown).length);
    }
  });

  test(`${lang}: no empty string, list item or function result`, () => {
    for (const l of leaves(messages(lang))) {
      // English's format.locale is "" on purpose (the browser's own); fr/es name theirs.
      if (l.kind === "string") expect((l.value as string).trim(), l.key).not.toBe("");
      if (l.kind === "list") for (const item of l.value as string[]) expect(item.trim(), l.key).not.toBe("");
      if (l.kind === "function") {
        const out = sample(l.value as (...args: never[]) => unknown);
        expect(out.trim(), l.key).not.toBe("");
        // A value passed in appears in the sentence.
        if ((l.value as () => unknown).length && l.key !== "textControls.highContrast") expect(out, l.key).toMatch(/Sarah|10:30|3/);
      }
    }
  });

  test(`${lang}: every long/short pair has both, and the short form is shorter`, () => {
    const t = messages(lang);
    const pairs: Array<[string, string, string]> = [];
    const walk = (o: unknown, p: string, e: unknown) => {
      if (!o || typeof o !== "object" || Array.isArray(o)) return;
      const r = o as Record<string, unknown>;
      const er = e as Record<string, unknown>;
      if ("long" in er && "short" in er && typeof er.long === "string") {
        expect(typeof r.long, p).toBe("string");
        expect(typeof r.short, p).toBe("string");
        pairs.push([p, r.long as string, r.short as string]);
      }
      for (const k of Object.keys(r)) walk(r[k], p ? `${p}.${k}` : k, er[k]);
    };
    walk(t, "", en);
    pairs.push(["listening.advice.recordingLine/Short", t.listening.advice.recordingLine, t.listening.advice.recordingLineShort]);
    pairs.push(["problems.c.text/textShort", t.problems.c.text, t.problems.textShort]);
    pairs.push(["problems.d.text/textShort", t.problems.d.text, t.problems.textShort]);
    pairs.push(["topBar.sampleLong/Short", t.topBar.sampleLong, t.topBar.sampleShort]);
    expect(pairs.length).toBeGreaterThanOrEqual(9);
    for (const [key, long, short] of pairs) expect(short.length, `${key}: "${short}" vs "${long}"`).toBeLessThan(long.length);
  });

  test(`${lang}: the REVIEWED flags name exactly English's keys, each a boolean`, () => {
    const flags = REVIEWED[lang as "fr" | "es"];
    expect(Object.keys(flags)).toEqual(EN.map((l) => l.key));
    for (const v of Object.values(flags)) expect(typeof v).toBe("boolean");
  });

  test(`${lang}: names a locale for dates`, () => {
    expect(messages(lang).format.locale).toMatch(/^(fr|es)-[A-Z]{2}$/);
  });
}

test("English keeps the browser's own locale (no visible change for en)", () => {
  expect(en.format.locale).toBe("");
});

test("gate: every on-screen key counts; flipping only the STOP word to false hides the language", () => {
  for (const lang of OTHER) {
    const all: ReviewedFlags = Object.fromEntries(EN.map((l) => [l.key, true])) as ReviewedFlags;
    expect(isReviewed(lang, all)).toBe(true);
    for (const key of ["listening.advice.stop.word", "listening.advice.stop.hangUp", "listening.advice.careful.title", "meta.title"] as const) {
      const one = { ...all, [key]: false };
      expect(isReviewed(lang, one), `${lang} ${key}`).toBe(false);
      expect(reviewedLangs({ fr: lang === "fr" ? one : all, es: lang === "es" ? one : all }), `${lang} ${key}`).not.toContain(lang);
    }
    // Any single on-screen key, not just the safety lines.
    for (const l of EN.filter((x) => !x.key.startsWith("email."))) expect(isReviewed(lang, { ...all, [l.key]: false }), l.key).toBe(false);
    // The email.* keys don't count toward the screens.
    const noEmail = { ...all, ...Object.fromEntries(EN.filter((x) => x.key.startsWith("email.")).map((x) => [x.key, false])) } as ReviewedFlags;
    expect(isReviewed(lang, noEmail)).toBe(true);
    expect(reviewedLangs({ fr: noEmail, es: noEmail })).toEqual(["en", "fr", "es"]);
  }
});

test("the selector is on: English plus every reviewed language is offered", () => {
  expect(LANGUAGE_SELECTOR_ON).toBe(true);
  // Issue 263 added unreviewed fr/es strings, so the live gate offers only what is reviewed
  // (English until the reviewer flips the new flags). The gate itself is unchanged.
  expect(offeredLangs()).toEqual(reviewedLangs());
  expect(offeredLangs()[0]).toBe("en");
  const all: Lang[] = ["en", "fr", "es"];
  // A French or Spanish browser gets its language once it is offered; a saved choice is honoured.
  expect(pickLang(["fr-CA"], null, null, all)).toBe("fr");
  expect(pickLang(["es-MX", "en-US"], null, null, all)).toBe("es");
  expect(pickLang(["en-US"], "fr", null, all)).toBe("fr");
  // ?lang= still previews any language, reviewed or not.
  expect(pickLang(["en-US"], null, "fr", all)).toBe("fr");
});

test("gate: once the selector is on, it offers what the live flags allow (fr/es with email.* unreviewed)", () => {
  const offered = offeredLangs(true);
  expect(offered[0]).toBe("en");
  for (const lang of OTHER) expect(offered.includes(lang)).toBe(isReviewed(lang));
  // The live flags today: every on-screen key reviewed, the 9 email.* keys not.
  for (const lang of OTHER) {
    const flags = REVIEWED[lang as "fr" | "es"];
    const unreviewed = Object.entries(flags).filter(([, v]) => !v).map(([k]) => k);
    if (unreviewed.every((k) => k.startsWith("email."))) expect(offered).toContain(lang);
    if (unreviewed.some((k) => k.startsWith("email."))) expect(emailLang(lang)).toBe("en");
  }
});

test("pickLang: preview first, then a saved offered choice, then an offered browser language, then English", () => {
  const all: Lang[] = ["en", "fr", "es"];
  const enOnly: Lang[] = ["en"];
  expect(pickLang(["fr-CA"], null, null, all)).toBe("fr");
  expect(pickLang(["es-MX", "en-US"], null, null, all)).toBe("es");
  expect(pickLang(["de-DE", "es-US"], null, null, all)).toBe("es");
  expect(pickLang(["de-DE"], null, null, all)).toBe("en");
  expect(pickLang(["fr-CA"], "es", null, all)).toBe("es");
  expect(pickLang(["fr-CA"], "es", "en", all)).toBe("en");
  // Not offered: a French browser stays in English; a saved choice is ignored; ?lang= still reaches it.
  expect(pickLang(["fr-CA"], null, null, enOnly)).toBe("en");
  expect(pickLang(["en-US"], "fr", null, enOnly)).toBe("en");
  expect(pickLang(["en-US"], null, "fr", enOnly)).toBe("fr");
  expect(pickLang(undefined, "xx", "yy", all)).toBe("en");
  expect(LANGS).toEqual(["en", "fr", "es"]);
});

// Issue 344 (owner order Dec 25): no shown line says "Nothing is recorded", in any language.
// Keys never shown (kept for a later clean-up before the fr/es review, #308) are skipped.
test("no shown string says nothing is recorded", () => {
  const SKIP = [
    "welcome.hero.privacy",
    "welcome.goodToKnow.sent",
    "welcome.goodToKnow.storageWide",
    "welcome.goodToKnow.storagePhone",
    "welcome.goodToKnow.mistakes",
    "allowMicrophone.note",
    "allowMicrophone.privacy.listen",
    "allowMicrophone.privacy.keep",
    "allowMicrophone.privacy.notes",
    "allowMicrophone.privacy.internet",
    "allowMicrophone.morePrivacy",
  ];
  const BANNED = ["Nothing is recorded", "Rien n'est enregistré", "No se graba nada"];
  const dicts = { en, fr: messages("fr"), es: messages("es") } as const;
  for (const [lang, dict] of Object.entries(dicts)) {
    for (const l of leaves(dict)) {
      if (l.kind !== "string" || SKIP.includes(l.key)) continue;
      for (const phrase of BANNED) expect(l.value as string, `${lang} ${l.key}`).not.toContain(phrase);
    }
  }
});
