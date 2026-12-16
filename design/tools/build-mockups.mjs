// Generates the four surface mockups from one panel template.
//
//   node design/tools/build-mockups.mjs            English, into design/mockups/
//   node design/tools/build-mockups.mjs fr         French, into design/mockups/fr/
//   node design/tools/build-mockups.mjs es         Spanish, into design/mockups/es/
//
// French and Spanish copy comes from design/i18n/strings.mjs (#14), so the
// same measuring script proves whether the translations fit.
//
// The output is static HTML: the reviewer opens it without running anything,
// and the inline measuring script in each file reports overflow on load.
// Copy here is verbatim from build packet §4.4–§4.6; do not paraphrase it.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { HTML_LANG, SAMPLE, t } from "../i18n/strings.mjs";

const LANG = process.argv[2] || "en";
if (!HTML_LANG[LANG]) throw new Error(`unknown language ${LANG}; use en, fr or es`);

const here = dirname(fileURLToPath(import.meta.url));
const outDir = LANG === "en" ? join(here, "..", "mockups") : join(here, "..", "mockups", LANG);
const cssPrefix = LANG === "en" ? "" : "../";

const SURFACES = [
  { id: "ipad-landscape", file: "ipad-landscape-1180x820.html", name: "iPad landscape (primary)", w: 1180, h: 820, fold: "three" },
  { id: "ipad-portrait", file: "ipad-portrait-820x1180.html", name: "iPad portrait", w: 820, h: 1180, fold: "one" },
  { id: "laptop", file: "laptop-1366x768.html", name: "Laptop / PC", w: 1366, h: 768, fold: "three" },
  { id: "phone", file: "phone-360x780.html", name: "Second phone", w: 360, h: 780, fold: "aa" },
];

const STATES = ["ok", "careful", "stop"];

let NOTES = [
  "Says he is Kevin from Public Mobile billing.",
  "Says my account will be cut off today.",
  "Offers a $50 credit because I'm a loyal customer.",
  "Wants me to install AnyDesk so he can fix it.",
];

let ASK_ITEMS = [
  "A code sent to your phone",
  "Your password or PIN",
  "Gift cards, crypto or a money transfer",
  "To see or control your screen",
  "Your bank card or account numbers",
];

let COPY = {
  listening: "Listening · 04:12",
  // Decision 3: under 500px the pill is the sound-wave and the time only.
  listeningPhone: "04:12",
  listeningPhoneLabel: "Listening, 4 minutes 12 seconds",
  // Packet §4.6 email status, "When sent".
  stopEmail: "I emailed Sarah at 11:36.",
  stopListening: "Stop listening",
  hearing: "I can hear the call.",
  tabs: ["Notes", "Everything that was said"],
  okTitle: "No warning signs so far",
  okTitleShort: "No warning signs",
  okLine: "I'm listening. Talk as you normally would.",
  askTitle: "Hang up if anyone asks for:",
  tip: 'You can always say "I\'ll call you back", hang up, and call the number on your bill or card.',
  carefulTitle: "Be careful",
  carefulLine: "Something in this call is a warning sign.",
  carefulQuote: "Read me the code we just texted you",
  carefulWhy: "That code unlocks your account. Keep it private.",
  carefulTodo: "Don't give out any information. Ask who they are and say you'll call back.",
  // PM decision 5, step 3: the short form.
  carefulTodoShort: "Don't give out any information.",
  stopWord: "STOP",
  stopHangLong: "Hang up the phone now.",
  stopHangShort: "Hang up now.",
  stopCodesLong: "Don't share any codes. Don't install anything.",
  stopCodesShort: "Don't share any codes.",
  stopButton: "I hung up",
  stopCallLong: "Then call Sarah: 416-555-0123",
  stopCallShort: "Call Sarah: 416-555-0123",
  stopWhy: "Why: they asked for the code sent to your phone, and to control your screen.",
  stopFalse: "This is a false alarm",
  smaller: "Smaller text",
  smallest: "Smallest text",
  bigger: "Bigger text",
  biggest: "Biggest text",
  textSize: "Text size",
  aa: "Aa",
  aaLabel: "Text size and contrast",
  contrastOn: "High contrast: On",
  contrastOff: "High contrast: Off",
};

if (LANG !== "en") {
  const fill = (s) => s.replace("{name}", "Sarah").replace("{phone}", "416-555-0123").replace("{time}", LANG === "fr" ? "11\u00A0h\u00A036" : "11:36");
  const s = (id) => fill(t(id, LANG));
  NOTES = SAMPLE.notes[LANG];
  ASK_ITEMS = ["listen.ask1", "listen.ask2", "listen.ask3", "listen.ask4", "listen.ask5"].map(s);
  COPY = {
    listening: s("bar.listening"),
    listeningPhone: COPY.listeningPhone,
    listeningPhoneLabel: s("bar.listeningLabel"),
    stopEmail: s("stop.emailed"),
    stopListening: s("bar.stopListening"),
    hearing: s("listen.hearing"),
    tabs: [s("listen.tabNotes"), s("listen.tabAll")],
    okTitle: s("listen.okTitle"),
    okTitleShort: s("listen.okTitleShort"),
    okLine: s("listen.okLine"),
    askTitle: s("listen.askTitle"),
    tip: s("listen.tip"),
    carefulTitle: s("careful.title"),
    carefulLine: s("careful.line"),
    carefulQuote: SAMPLE.carefulQuote[LANG],
    carefulWhy: SAMPLE.carefulWhy[LANG],
    carefulTodo: s("careful.todo"),
    carefulTodoShort: s("careful.todoShort"),
    stopWord: s("stop.word"),
    stopHangLong: s("stop.hang"),
    stopHangShort: s("stop.hangShort"),
    stopCodesLong: s("stop.codes"),
    stopCodesShort: s("stop.codesShort"),
    stopButton: s("stop.hungUp"),
    stopCallLong: s("stop.call"),
    stopCallShort: s("stop.callShort"),
    stopWhy: SAMPLE.stopWhy[LANG],
    stopFalse: s("stop.false"),
    smaller: s("bar.smaller"),
    smallest: s("bar.smallest"),
    bigger: s("bar.bigger"),
    biggest: s("bar.biggest"),
    textSize: s("bar.textSize"),
    aa: s("bar.aa"),
    aaLabel: s("bar.aaLabel"),
    contrastOn: s("bar.contrastOn"),
    contrastOff: s("bar.contrastOff"),
  };
}

// A phone number must never split across lines: a number broken at a hyphen
// is easy to misread and misdial (found in the #14 review).
const phoneNoWrap = (html) => html.replace(/(\d{3}-\d{3}-\d{4})/, '<span class="nowrap">$1</span>');

// Quotation marks per language: French « » with non-breaking spaces (OQLF),
// Spanish « » (RAE prefers the angular marks first), English “ ”.
const QUOTE = { en: ["&ldquo;", "&rdquo;"], fr: ["«&nbsp;", "&nbsp;»"], es: ["«", "»"] }[LANG];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const wave = (size = 24) => `
<svg class="wave" width="${size}" height="${size}" viewBox="0 0 28 24" aria-hidden="true" focusable="false">
  <rect x="1" y="9" width="3" height="6" rx="1.5" fill="currentColor"/>
  <rect x="6" y="6" width="3" height="12" rx="1.5" fill="currentColor"/>
  <rect x="11" y="2" width="3" height="20" rx="1.5" fill="currentColor"/>
  <rect x="16" y="6" width="3" height="12" rx="1.5" fill="currentColor"/>
  <rect x="21" y="9" width="3" height="6" rx="1.5" fill="currentColor"/>
</svg>`;

const octagon = () => `
<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
  <polygon points="12,1 28,1 39,12 39,28 28,39 12,39 1,28 1,12" fill="none" stroke="#ffffff" stroke-width="4"/>
  <rect x="17" y="10" width="6" height="14" rx="3" fill="#ffffff"/>
  <circle cx="20" cy="30" r="3.5" fill="#ffffff"/>
</svg>`;

function readability(step, contrast, fold) {
  const atSmallest = step === 100;
  const atLargest = step === 200;
  const contrastLabel = contrast === "on" ? COPY.contrastOn : COPY.contrastOff;
  const control = (label, disabled = false) =>
    `<span class="btn control${disabled ? " btn-disabled" : ""}">${esc(label)}</span>`;
  const three = `
      ${control(atSmallest ? COPY.smallest : COPY.smaller, atSmallest)}
      ${control(atLargest ? COPY.biggest : COPY.bigger, atLargest)}
      ${control(contrastLabel)}`;

  if (fold === "three") {
    return `<div class="controls" data-fold="three">${three}
    </div>`;
  }
  if (fold === "one") {
    return `<div class="controls" data-fold="one">
      <span class="btn fold-btn">${COPY.textSize}</span>${three}
    </div>`;
  }
  return `<div class="controls" data-fold="aa">
      <span class="btn fold-btn aa-btn" role="button" aria-label="${esc(COPY.aaLabel)}">${COPY.aa}</span>${three}
    </div>`;
}

function topBar(step, contrast, fold, state) {
  // Packet §4.6: on STOP, "I hung up" replaces "Stop listening", so there is
  // only one way out. The bar loses "Stop listening" in that state.
  const stopButton =
    state === "stop" ? "" : `<span class="btn btn-stop">${esc(COPY.stopListening)}</span>`;
  // Decision 3: under 500px (the "aa" fold) the pill is the wave plus the time.
  const pill =
    fold === "aa"
      ? `<span class="bar-title" role="timer" aria-label="${esc(COPY.listeningPhoneLabel)}">${esc(COPY.listeningPhone)}</span>`
      : `<span class="bar-title">${esc(COPY.listening)}</span>`;
  return `
  <header class="bar">
    <div class="bar-left">
      ${wave()}
      ${pill}
    </div>
    <div class="bar-right">
      ${stopButton}
      ${readability(step, contrast, fold)}
    </div>
  </header>`;
}

function askBlock() {
  return `
    <div class="ask-block">
      <p class="ask-title">${esc(COPY.askTitle)}</p>
      <ul class="ask-list">
        ${ASK_ITEMS.map((item) => `<li>${esc(item)}</li>`).join("\n        ")}
      </ul>
    </div>
    <p class="tip">${esc(COPY.tip)}</p>`;
}

function advice(state, step, surface) {
  const big = step >= 175;

  if (state === "stop") {
    const showWhy = !big && (surface === "ipad-landscape" || surface === "laptop");
    return `
    <section class="advice advice-stop">
      <div class="stop-head">
        ${octagon()}
        <span class="stop-word">${COPY.stopWord}</span>
      </div>
      <p class="stop-line">${esc(big ? COPY.stopHangShort : COPY.stopHangLong)}</p>
      <p class="stop-line stop-codes">${esc(big ? COPY.stopCodesShort : COPY.stopCodesLong)}</p>
      <span class="stop-button">${esc(COPY.stopButton)}</span>
      <p class="stop-call">${phoneNoWrap(esc(big ? COPY.stopCallShort : COPY.stopCallLong))}</p>
      <p class="stop-email">${esc(COPY.stopEmail)}</p>
      ${showWhy ? `<p class="stop-why">${esc(COPY.stopWhy)}</p>` : ""}
      <p class="stop-false">${esc(COPY.stopFalse)}</p>
    </section>`;
  }

  // Decision 2: the reference card ("Hang up if…" and the tip) shows only in
  // the calm state. "Be careful" is the pinned status block alone.
  if (state === "careful") {
    return `
    <section class="advice advice-careful">
      <div class="status-block">
        <div class="status-card status-card-careful">
          <p class="status-title">${esc(COPY.carefulTitle)}</p>
          <p class="status-line careful-line">${esc(COPY.carefulLine)}</p>
        </div>
        <div class="reason">
          <p class="reason-quote">${QUOTE[0]}${esc(COPY.carefulQuote)}${QUOTE[1]}</p>
          <p class="reason-why">${esc(COPY.carefulWhy)}</p>
        </div>
        <p class="what-to-do"><span class="todo-long">${esc(COPY.carefulTodo)}</span><span class="todo-short">${esc(COPY.carefulTodoShort)}</span></p>
      </div>
    </section>`;
  }

  // Packet §0 rule 8: on phones at 175% and above, the "I'm listening…" line and
  // the "Hang up if…" reminder are hidden while things are calm.
  const phoneAndBig = surface === "phone" && big;

  // Decision 2: pinned status block, then the reference card, which scrolls
  // inside its own box when it does not fit. The page never scrolls.
  return `
    <section class="advice advice-ok">
      <div class="status-block">
        <div class="status-card">
          <p class="status-title">${esc(big ? COPY.okTitleShort : COPY.okTitle)}</p>
          ${phoneAndBig ? "" : `<p class="status-line">${esc(COPY.okLine)}</p>`}
        </div>
      </div>
      ${phoneAndBig ? "" : `<div class="reference-card" tabindex="0" aria-label="${esc(COPY.askTitle)}">${askBlock()}</div>`}
    </section>`;
}

function notes(state) {
  return `
    <section class="notes">
      <div class="tabs">
        <span class="tab tab-active">${esc(COPY.tabs[0])}</span>
        <span class="tab">${esc(COPY.tabs[1])}</span>
      </div>
      <ul class="note-list">
        ${NOTES.map(
          (note, index) =>
            `<li class="note${state === "careful" && index === NOTES.length - 1 ? " note-hot" : ""}">${esc(note)}</li>`,
        ).join("\n        ")}
      </ul>
    </section>`;
}

function panel({ surface, state, step, contrast, fold }) {
  const id = `${surface}-${state}-${step}-${contrast}`;
  return `
<div class="panel-wrap">
  <p class="panel-label">${esc(`${surfaceLabel(surface)} · ${stateLabel(state)} · ${step}% text · high contrast ${contrast}`)}<span class="panel-drops" data-for="${id}"></span></p>
  <section class="panel" id="${id}" data-surface="${surface}" data-state="${state}" data-step="${step}" data-contrast="${contrast}" data-fold="${fold}">
    <div class="screen">
      ${topBar(step, contrast, fold, state)}
      <p class="hearing">${esc(COPY.hearing)}</p>
      <div class="body">
        ${advice(state, step, surface)}
        ${notes(state)}
      </div>
    </div>
  </section>
</div>`;
}

function surfaceLabel(surface) {
  return SURFACES.find((s) => s.id === surface)?.name ?? surface;
}

function stateLabel(state) {
  return state === "ok" ? "No warning signs so far" : state === "careful" ? "Be careful" : "STOP";
}

function matrix() {
  const panels = [];
  for (const state of STATES) {
    for (const step of [100, 200]) {
      for (const contrast of ["off", "on"]) {
        panels.push({ state, step, contrast });
      }
    }
  }
  // The extra STOP panel at 175% text.
  panels.push({ state: "stop", step: 175, contrast: "off" });
  return panels;
}

const MEASURE_SCRIPT = `
<script>
(function () {
  function overflows(panel) {
    if (panel.scrollHeight > panel.clientHeight || panel.scrollWidth > panel.clientWidth) return true;
    var advice = panel.querySelector(".advice");
    return !!advice && advice.scrollHeight > advice.clientHeight + 1;
  }

  // PM decision 1: on phones while STOP shows, drop in this order until STOP
  // fits. The never-dropped lines are never touched.
  var PHONE_STOP_DROPS = [
    { cls: "drop-hearing", label: "hearing line" },
    { cls: "drop-codes", label: "\\u201cDon't share any codes.\\u201d" },
    { cls: "drop-email", label: "email status" },
    { cls: "cap-stop-word", label: "STOP word capped at 150%" },
  ];

  // PM decision 5: "Be careful" on any surface, in order, only until the
  // pinned block fits. Step 4 is phones only. The title and the what-to-do
  // line (short form allowed) are never dropped.
  var CAREFUL_DROPS = [
    { cls: "drop-reason", label: "reason block" },
    { cls: "drop-careful-line", label: "\\u201cSomething in this call is a warning sign.\\u201d" },
    { cls: "short-todo", label: "short what-to-do" },
    { cls: "drop-hearing", label: "hearing line", phoneOnly: true },
  ];

  function applyDrops(selector, steps) {
    var panels = document.querySelectorAll(selector);
    Array.prototype.forEach.call(panels, function (panel) {
      var isPhone = panel.getAttribute("data-surface") === "phone";
      var used = [];
      for (var i = 0; i < steps.length && overflows(panel); i += 1) {
        if (steps[i].phoneOnly && !isPhone) continue;
        panel.classList.add(steps[i].cls);
        used.push(steps[i].label);
      }
      var tag = document.querySelector('.panel-drops[data-for="' + panel.id + '"]');
      if (tag) {
        tag.textContent = used.length ? " · dropped: " + used.join(", ") : " · no drop step needed";
      }
    });
  }

  // PM decision 8: no word may break mid-word. Per-character line-break scan
  // by the reviewer (slice 02 review/midword-scan.js), used unchanged.
  function midWordBreaks(panel) {
    var found = [];
    var walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      var el = node.parentElement;
      if (!el || !el.getClientRects().length) continue;
      var hidden = false;
      for (var e = el; e && e !== panel.parentElement; e = e.parentElement) {
        var cs = getComputedStyle(e);
        if (cs.display === "none" || cs.visibility === "hidden") { hidden = true; break; }
      }
      if (hidden) continue;
      var text = node.textContent;
      var prevTop = null;
      for (var i = 0; i < text.length; i += 1) {
        var range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        var rect = range.getClientRects()[0];
        if (!rect) continue;
        if (prevTop !== null && rect.top > prevTop + 2 && /\\w/.test(text[i]) && /\\w/.test(text[i - 1] || "")) {
          var start = text.lastIndexOf(" ", i) + 1;
          var end = text.indexOf(" ", i);
          if (end === -1) end = text.length;
          found.push('word broken mid-word: "' + text.slice(start, i) + "|" + text.slice(i, end) + '"');
        }
        prevTop = rect.top;
      }
    }
    return found;
  }

  var dropsApplied = false;

  function measure() {
    if (!dropsApplied) {
      applyDrops('.panel[data-surface="phone"][data-state="stop"]', PHONE_STOP_DROPS);
      applyDrops('.panel[data-state="careful"]', CAREFUL_DROPS);
      dropsApplied = true;
    }
    var panels = Array.prototype.slice.call(document.querySelectorAll(".panel"));
    var failures = [];
    panels.forEach(function (panel) {
      var overW = panel.scrollWidth - panel.clientWidth;
      var overH = panel.scrollHeight - panel.clientHeight;
      if (overW > 0 || overH > 0) {
        failures.push(
          panel.id + " (" + panel.scrollWidth + "/" + panel.clientWidth + " x " +
          panel.scrollHeight + "/" + panel.clientHeight + ")"
        );
      }
      // The pinned part of Advice must never scroll, but Advice has
      // overflow:hidden, so clipped content would not show on the panel.
      // Measure it directly. (The calm-state reference card is allowed to
      // scroll inside its own box — PM decision 2 — so it is not a failure.)
      var advice = panel.querySelector(".advice");
      if (advice && advice.scrollHeight > advice.clientHeight + 1) {
        failures.push(
          panel.id + " advice clipped (" + advice.scrollHeight + "/" + advice.clientHeight + ")"
        );
      }
      // The reference card must still show something, not collapse to nothing.
      var ref = panel.querySelector(".reference-card");
      if (ref && ref.clientHeight < 44) {
        failures.push(panel.id + " reference card squeezed to " + ref.clientHeight + "px");
      }
      // The notes are the scrolling region, but the newest line must be visible
      // (packet §7) unless the phone STOP rule removes the notes.
      var notes = panel.querySelector(".notes");
      var list = panel.querySelector(".note-list");
      if (notes && list && getComputedStyle(notes).display !== "none") {
        var last = list.lastElementChild;
        if (last) {
          // The newest note's last line must be fully inside the list's box.
          // Clip edge = the tighter of the list's box and the Notes box's
          // padding edge (Notes has overflow:hidden too).
          var lb = last.getBoundingClientRect();
          var lr = list.getBoundingClientRect();
          var nr = notes.getBoundingClientRect();
          var ns = getComputedStyle(notes);
          var clipTop = Math.max(lr.top, nr.top + parseFloat(ns.paddingTop) + parseFloat(ns.borderTopWidth));
          var clipBottom = Math.min(lr.bottom, nr.bottom - parseFloat(ns.paddingBottom) - parseFloat(ns.borderBottomWidth));
          var lineH = parseFloat(getComputedStyle(last).lineHeight) || 30;
          var visible = Math.min(lb.bottom, clipBottom) - Math.max(lb.top, clipTop);
          if (lb.bottom > clipBottom + 1 || visible < lineH - 1) {
            failures.push(
              panel.id + " newest note line not visible (visible " + Math.round(Math.max(0, clipBottom - clipTop)) +
                "px, one line " + Math.round(lineH) + "px)"
            );
          }
        }
      }
      // The top bar's own text is fixed at 18px, so a narrow surface can clip it
      // without the panel itself overflowing. Report that too.
      var barLeft = panel.querySelector(".bar-left");
      if (barLeft && barLeft.scrollWidth > barLeft.clientWidth + 1) {
        failures.push(
          panel.id + " top-bar clipped (" + barLeft.scrollWidth + "/" + barLeft.clientWidth + ")"
        );
      }
      midWordBreaks(panel).forEach(function (m) { failures.push(panel.id + " " + m); });
      // The palette must really be the one the label claims (§3). A selector
      // mismatch once left every "on" panel in the normal look.
      var ps = getComputedStyle(panel);
      var wantHigh = panel.getAttribute("data-contrast") === "on";
      var expectBg = wantHigh ? "rgb(255, 255, 255)" : "rgb(247, 246, 242)";
      var expectFg = wantHigh ? "rgb(0, 0, 0)" : "rgb(26, 26, 26)";
      if (ps.backgroundColor !== expectBg || ps.color !== expectFg) {
        failures.push(
          panel.id + " wrong palette (" + ps.color + " on " + ps.backgroundColor + ")"
        );
      }
      // Horizontal clipping: the whole bar (its right side included) and the
      // Advice panel. Required by review: without these, content pushed past
      // the right edge would pass.
      var bar = panel.querySelector(".bar");
      if (bar && bar.scrollWidth > bar.clientWidth + 1) {
        failures.push(panel.id + " top bar too wide (" + bar.scrollWidth + "/" + bar.clientWidth + ")");
      }
      if (advice && advice.scrollWidth > advice.clientWidth + 1) {
        failures.push(
          panel.id + " advice clipped sideways (" + advice.scrollWidth + "/" + advice.clientWidth + ")"
        );
      }
    });
    var banner = document.getElementById("overflow-banner");
    var badPanels = {};
    failures.forEach(function (f) { badPanels[f.split(" ")[0]] = true; });
    var badCount = Object.keys(badPanels).length;
    banner.textContent = failures.length
      ? badCount + " of " + panels.length + " panels do not fit (" + failures.length +
        " problems): " + failures.join("; ")
      : "0 panels overflow";
    banner.setAttribute("data-failures", String(failures.length));
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", measure);
  } else {
    measure();
  }
  window.addEventListener("load", measure);
})();
</script>`;

function page(surface) {
  const panels = matrix();
  return `<!doctype html>
<html lang="${HTML_LANG[LANG]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(surface.name)} ${surface.w}×${surface.h} — My Call Helper listening states</title>
<link rel="stylesheet" href="${cssPrefix}_tokens.css">
<link rel="stylesheet" href="${cssPrefix}_mockup.css">
</head>
<body>
<header class="sheet-head">
  <h1>${esc(surface.name)} — ${surface.w}×${surface.h}</h1>
  <p>Listening screen, every state. Fold: <strong>${surface.fold}</strong>. Panels are device-sized, so overflow shows as clipping.</p>
  <p>Copy is verbatim from build packet §4.4–§4.6. Tokens from §0 and §3.</p>
  <output id="overflow-banner">measuring…</output>
</header>
${panels.map((p) => panel({ surface: surface.id, ...p, fold: surface.fold })).join("\n")}
${MEASURE_SCRIPT}
</body>
</html>
`;
}

mkdirSync(outDir, { recursive: true });
for (const surface of SURFACES) {
  const target = join(outDir, surface.file);
  writeFileSync(target, page(surface));
  console.log(`wrote ${surface.file}`);
}
