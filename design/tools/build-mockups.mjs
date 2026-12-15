// Generates the four surface mockups from one panel template.
//
//   node design/tools/build-mockups.mjs
//
// The output is static HTML: the reviewer opens it without running anything,
// and the inline measuring script in each file reports overflow on load.
// Copy here is verbatim from build packet §4.4–§4.6; do not paraphrase it.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "mockups");

const SURFACES = [
  { id: "ipad-landscape", file: "ipad-landscape-1180x820.html", name: "iPad landscape (primary)", w: 1180, h: 820, fold: "three" },
  { id: "ipad-portrait", file: "ipad-portrait-820x1180.html", name: "iPad portrait", w: 820, h: 1180, fold: "one" },
  { id: "laptop", file: "laptop-1366x768.html", name: "Laptop / PC", w: 1366, h: 768, fold: "three" },
  { id: "phone", file: "phone-360x780.html", name: "Second phone", w: 360, h: 780, fold: "aa" },
];

const STATES = ["ok", "careful", "stop"];

const NOTES = [
  "Says he is Kevin from Public Mobile billing.",
  "Says my account will be cut off today.",
  "Offers a $50 credit because I'm a loyal customer.",
  "Wants me to install AnyDesk so he can fix it.",
];

const ASK_ITEMS = [
  "A code sent to your phone",
  "Your password or PIN",
  "Gift cards, crypto or a money transfer",
  "To see or control your screen",
  "Your bank card or account numbers",
];

const COPY = {
  listening: "Listening · 04:12",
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
};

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
  const contrastLabel = `High contrast: ${contrast === "on" ? "On" : "Off"}`;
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
      <span class="btn fold-btn aa-btn" role="button" aria-label="Text size and contrast">${COPY.aa}</span>${three}
    </div>`;
}

function topBar(step, contrast, fold) {
  return `
  <header class="bar">
    <div class="bar-left">
      ${wave()}
      <span class="bar-title">${esc(COPY.listening)}</span>
    </div>
    <div class="bar-right">
      <span class="btn btn-stop">${esc(COPY.stopListening)}</span>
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
      <p class="stop-line">${esc(big ? COPY.stopCodesShort : COPY.stopCodesLong)}</p>
      <span class="stop-button">${esc(COPY.stopButton)}</span>
      <p class="stop-call">${esc(big ? COPY.stopCallShort : COPY.stopCallLong)}</p>
      ${showWhy ? `<p class="stop-why">${esc(COPY.stopWhy)}</p>` : ""}
      <p class="stop-false">${esc(COPY.stopFalse)}</p>
    </section>`;
  }

  if (state === "careful") {
    return `
    <section class="advice advice-careful">
      <div class="status-card status-card-careful">
        <p class="status-title">${esc(COPY.carefulTitle)}</p>
        <p class="status-line">${esc(COPY.carefulLine)}</p>
      </div>
      <div class="reason">
        <p class="reason-quote">&ldquo;${esc(COPY.carefulQuote)}&rdquo;</p>
        <p class="reason-why">${esc(COPY.carefulWhy)}</p>
      </div>
      <p class="what-to-do">${esc(COPY.carefulTodo)}</p>
      ${askBlock()}
    </section>`;
  }

  // Packet §0 rule 8: on phones at 175% and above, the "I'm listening…" line and
  // the "Hang up if…" reminder are hidden while things are calm.
  const phoneAndBig = surface === "phone" && big;

  return `
    <section class="advice advice-ok">
      <div class="status-card">
        <p class="status-title">${esc(big ? COPY.okTitleShort : COPY.okTitle)}</p>
        ${phoneAndBig ? "" : `<p class="status-line">${esc(COPY.okLine)}</p>`}
      </div>
      ${phoneAndBig ? "" : askBlock()}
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
  <p class="panel-label">${esc(`${surfaceLabel(surface)} · ${stateLabel(state)} · ${step}% text · high contrast ${contrast}`)}</p>
  <section class="panel" id="${id}" data-surface="${surface}" data-state="${state}" data-step="${step}" data-contrast="${contrast}" data-fold="${fold}">
    <div class="screen">
      ${topBar(step, contrast, fold)}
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
  function measure() {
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
      // The Advice panel is pinned and must never scroll, but it has
      // overflow:hidden, so clipped advice would not show up on the panel.
      // Measure it directly.
      var advice = panel.querySelector(".advice");
      if (advice && advice.scrollHeight > advice.clientHeight + 1) {
        failures.push(
          panel.id + " advice clipped (" + advice.scrollHeight + "/" + advice.clientHeight + ")"
        );
      }
      // The top bar's own text is fixed at 18px, so a narrow surface can clip it
      // without the panel itself overflowing. Report that too.
      var barLeft = panel.querySelector(".bar-left");
      if (barLeft && barLeft.scrollWidth > barLeft.clientWidth + 1) {
        failures.push(
          panel.id + " top-bar clipped (" + barLeft.scrollWidth + "/" + barLeft.clientWidth + ")"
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
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(surface.name)} ${surface.w}×${surface.h} — My Call Helper listening states</title>
<link rel="stylesheet" href="_tokens.css">
<link rel="stylesheet" href="_mockup.css">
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

for (const surface of SURFACES) {
  const target = join(outDir, surface.file);
  writeFileSync(target, page(surface));
  console.log(`wrote ${surface.file}`);
}
