// Slice 49 phase (c), issue 14: the scripted part of the fr/es check bar.
// Reads one run JSON written by measure/check-eval.measure.ts (EVAL_LANG=fr|es)
// and scores the generated text. No model calls.
//
//   node measure/score-fr-es.mjs fr measure/results/05-runs/<label>-<stamp>.json
//
// The mechanical bar (0 false STOP, warnings on time) is in the harness's own
// text report. This script adds, for every valid answer:
//   - language: each note and reason `why` reads as the target language, by a
//     stop-word ratio (target-language stop words vs English stop words);
//   - quotes: every `quote` appears word for word in the text so far (the
//     harness's own isVerbatimQuote result, counted here);
//   - wording: none of the fr/es banned words, nor the English ones.
// It prints a report and exits 1 if any item fails.

import { readFileSync } from "node:fs";

const [lang, file] = process.argv.slice(2);
if (!["fr", "es"].includes(lang) || !file) {
  console.error("Usage: node measure/score-fr-es.mjs fr|es <run.json>");
  process.exit(2);
}

const STOP_WORDS = {
  en: "the an and or but is are was were be to of in on at for with this that it you your they he she we not do does did have has from by as if so".split(" "),
  fr: "le la les un une des et ou mais est sont était être de du à au aux en dans sur pour avec ce cette cet il elle vous votre vos on ne pas qui que se a ont par si".split(" "),
  es: "el la los las un una unos unas y o pero es son era ser de del a al en con para por este esta ese esa que se su sus usted no lo le les como si ha han".split(" "),
};

// The banned words the appended line names, plus the English list (rules.ts).
const BANNED = {
  fr: [/\bIA\b/, /\btranscription/i, /\bsession/i, /\banalys/i, /\bsynchronisation/i],
  es: [/\bIA\b/, /\btranscripci[oó]n/i, /\bsesi[oó]n/i, /\banálisis|\banalisis/i, /\bsincronizaci[oó]n/i],
  en: [/\bthis is a scam\b/i, /\bAI\b/, /\btranscript\b/i, /\bsync/i],
};

function words(text) {
  return text.toLowerCase().normalize("NFC").match(/[\p{L}']+/gu) ?? [];
}

/** True when the text has more target-language stop words than English ones (and at least one). */
function inLanguage(text, target) {
  const w = words(text).flatMap((x) => x.split("'")).filter(Boolean);
  const t = w.filter((x) => STOP_WORDS[target].includes(x)).length;
  const e = w.filter((x) => STOP_WORDS.en.includes(x)).length;
  return { ok: t > 0 && t > e, target: t, english: e };
}

const data = JSON.parse(readFileSync(file, "utf8"));
const fails = { language: [], quotes: [], wording: [] };
let answers = 0;
let strings = 0;
let quotes = 0;

for (const run of data.runs) {
  for (const line of run.lines) {
    if (!line.valid || !line.raw) continue;
    answers += 1;
    let result;
    try {
      result = JSON.parse(line.raw);
    } catch {
      continue;
    }
    const where = `${run.provider} #${run.run} ${run.callId} line ${line.line}`;
    const texts = [...(result.notes ?? []), ...(result.reasons ?? []).map((r) => r.why ?? "")].filter(Boolean);
    for (const text of texts) {
      strings += 1;
      const lang_ = inLanguage(text, lang);
      if (!lang_.ok) fails.language.push(`${where}: "${text}" (${lang} ${lang_.target}, en ${lang_.english})`);
      for (const pattern of [...BANNED[lang], ...BANNED.en]) {
        if (pattern.test(text)) fails.wording.push(`${where}: ${pattern} in "${text}"`);
      }
    }
    quotes += (result.reasons ?? []).length;
    for (const q of line.fabricatedQuotes ?? []) fails.quotes.push(`${where}: "${q}"`);
  }
}

// Issue 228: summaries in the same run JSON (title, about, why, todo).
const sFails = { language: [], quotes: [], wording: [] };
const summaries = data.summaries ?? [];
let sStrings = 0;
let sQuotes = 0;
for (const s of summaries) {
  if (!s.valid || !s.raw) continue;
  let result;
  try {
    result = JSON.parse(s.raw);
  } catch {
    continue;
  }
  const where = `${s.provider ?? "summary"} #${s.run ?? "?"} ${s.callId}`;
  const texts = [result.title ?? "", ...(result.about ?? []), ...(result.reasons ?? []).map((r) => r.why ?? ""), ...(result.todo ?? [])].filter(Boolean);
  for (const text of texts) {
    sStrings += 1;
    const lang_ = inLanguage(text, lang);
    if (!lang_.ok) sFails.language.push(`${where}: "${text}" (${lang} ${lang_.target}, en ${lang_.english})`);
    for (const pattern of [...BANNED[lang], ...BANNED.en]) {
      if (pattern.test(text)) sFails.wording.push(`${where}: ${pattern} in "${text}"`);
    }
  }
  sQuotes += (result.reasons ?? []).length;
  for (const q of s.fabricatedQuotes ?? []) sFails.quotes.push(`${where}: "${q}"`);
}

const out = [];
out.push(`Scored ${file}`);
out.push(`Language ${lang}; valid answers ${answers}; notes + reasons scored ${strings}; quotes ${quotes}`);
out.push(`Language (stop-word ratio): ${fails.language.length === 0 ? "PASS" : `FAIL, ${fails.language.length} of ${strings}`}`);
out.push(`Quotes word for word: ${fails.quotes.length === 0 ? "PASS" : `FAIL, ${fails.quotes.length} of ${quotes}`}`);
out.push(`Banned words: ${fails.wording.length === 0 ? "PASS" : `FAIL, ${fails.wording.length}`}`);
for (const [name, list] of Object.entries(fails)) {
  if (list.length) out.push("", `${name}:`, ...list.map((l) => `  ${l}`));
}
if (summaries.length) {
  out.push("", `Summaries: ${summaries.length}; valid ${summaries.filter((s) => s.valid).length}; strings scored ${sStrings}; quotes ${sQuotes}`);
  out.push(`  verdict correct: ${summaries.filter((s) => s.verdictMatch).length}/${summaries.length}`);
  out.push(`  Summary language (stop-word ratio): ${sFails.language.length === 0 ? "PASS" : `FAIL, ${sFails.language.length} of ${sStrings}`}`);
  out.push(`  Summary quotes word for word: ${sFails.quotes.length === 0 ? "PASS" : `FAIL, ${sFails.quotes.length} of ${sQuotes}`}`);
  out.push(`  Summary banned words: ${sFails.wording.length === 0 ? "PASS" : `FAIL, ${sFails.wording.length}`}`);
  for (const [name, list] of Object.entries(sFails)) {
    if (list.length) out.push("", `summary ${name}:`, ...list.map((l) => `  ${l}`));
  }
}
console.log(out.join("\n"));
process.exit(Object.values(fails).some((l) => l.length) || Object.values(sFails).some((l) => l.length) ? 1 : 0);
