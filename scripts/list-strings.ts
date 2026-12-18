// Slice 54a (issue 172): the inventory of words a person reads, for the style guide in
// docs/style.md. No new packages: it uses the TypeScript compiler the repo already has.
//
// Usage (Node 24 runs .ts directly):
//   node scripts/list-strings.ts [--hub <dir with index.html and controls.js>]
// Writes measure/results/54-strings.tsv with the columns id, file:line, surface, text.
//
// Surfaces:
//   app     user-visible string literals, template strings and JSX text in app/** (not
//           app/dev/** or app/api/**), components/** and the lib files that hold screen copy.
//           tests/81-style-guide.spec.ts runs its automated checks over these rows.
//   packet  the quoted copy in docs/build-packet.md (what appears on screen).
//   readme  README.md prose, one row per line of text.
//   hub     the hub's index.html and controls.js text, when --hub is given.
//
// A row's id is the file plus a slug of its first words, so it survives line moves.
// A template string's ${...} parts are written as {expression}.

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export type Surface = "app" | "packet" | "readme" | "hub";

export type StringRow = {
  id: string;
  file: string;
  line: number;
  surface: Surface;
  /** jsx (JSX text), attr:<name> (a visible attribute), or literal. */
  kind: string;
  text: string;
};

/**
 * Lib files that hold screen copy (slice 54 PLAN, step 1). lib/listening/fit.ts is left out:
 * its step labels are for tests and are never shown.
 */
const LIB_FILES = [
  "lib/listening/problems.ts",
  "lib/listening/level.ts",
  "lib/call/read-aloud.ts",
  "lib/server/helper-email/compose.ts",
];
const LIB_DIRS = ["lib/helper-email", "lib/summary", "lib/calls"];
const APP_DIRS = ["app", "components"];
const SKIP_DIRS = ["app/dev", "app/api"];

/** JSX attributes a person reads or hears. Every other attribute is code. */
const VISIBLE_ATTRS = new Set(["aria-label", "title", "alt", "placeholder", "aria-description", "aria-valuetext", "label"]);

/** Calls whose string arguments are never shown. */
const SILENT_CALLS = /^(console\.\w+|require|fetch|import|.*\.(getItem|setItem|removeItem|addEventListener|removeEventListener|querySelector|querySelectorAll|getAttribute|setAttribute|matchMedia|startsWith|endsWith|includes|split|replace|replaceAll|join|test|match|get|set|has|append|open|postMessage|mark|measure)|[A-Z]\w*Error|Error|URL|URLSearchParams|RegExp|Intl\.\w+|useId)$/;

function walk(root: string, rel: string, out: string[]): void {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) return;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.includes(child)) walk(root, child, out);
    } else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(child);
  }
}

export function appSourceFiles(root: string): string[] {
  const files: string[] = [];
  for (const dir of [...APP_DIRS, ...LIB_DIRS]) walk(root, dir, files);
  for (const f of LIB_FILES) if (fs.existsSync(path.join(root, f))) files.push(f);
  return [...new Set(files)].sort();
}

/** Prose, not code: has a letter, and reads like words rather than an identifier or a path. */
export function looksLikeProse(text: string): boolean {
  const t = text.trim();
  const bare = t.replace(/\{[^}]*\}/g, "");
  if (!/[A-Za-z]/.test(bare)) return false;
  if (t === "use client" || t === "use server") return false;
  if (/^(--|var\(|https?:|\/|\.\/|@\/|#|data:|mailto:|tel:)/.test(t)) return false;
  if (/[{};=<>]|=>|\(\)|\.module\.css$|^\w+\.\w+$/.test(bare)) return false;
  if (/^[a-z0-9_.:\-\[\]()% ]+$/.test(bare) && !/ [a-z]+ [a-z]+/.test(bare)) return false; // ids, class lists, units
  if (/^\(?(max|min)-(width|height)/.test(t)) return false; // media queries
  if (/\b(sans-serif|serif|monospace|system-ui)\b|BlinkMacSystemFont/.test(bare)) return false; // font stacks
  if (/^[A-Z0-9_]+$/.test(t)) return false; // constants
  return /\s/.test(t) || /^[A-Z][a-z]/.test(t) || /[.…?]$/.test(t);
}

function templateText(node: ts.TemplateExpression, sf: ts.SourceFile): string {
  let s = node.head.text;
  for (const span of node.templateSpans) s += `{${span.expression.getText(sf)}}${span.literal.text}`;
  return s;
}

function calleeName(call: ts.CallExpression | ts.NewExpression, sf: ts.SourceFile): string {
  return call.expression.getText(sf).replace(/\s+/g, "");
}

/** Why a string literal node is code, not copy; null when it may be copy. */
function codeContext(node: ts.Node, sf: ts.SourceFile): string | null {
  const p = node.parent;
  if (!p) return null;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return "import";
  if (ts.isLiteralTypeNode(p)) return "type";
  if ((ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isPropertySignature(p)) && p.name === node) return "key";
  if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return "key";
  if (ts.isCaseClause(p)) return "case";
  // Font fallbacks such as fallback: ["Segoe UI", "Arial"] are font names, not copy.
  if (ts.isArrayLiteralExpression(p) && ts.isPropertyAssignment(p.parent) && /^(fallback|fontFamily)$/.test(p.parent.name.getText(sf))) return "font";
  if (ts.isBinaryExpression(p) && /^(===|!==|==|!=|in|instanceof)$/.test(p.operatorToken.getText(sf))) return "compare";
  for (let a: ts.Node | undefined = p; a; a = a.parent) {
    if (ts.isJsxAttribute(a)) return VISIBLE_ATTRS.has(a.name.getText(sf)) ? null : "attr";
    if ((ts.isCallExpression(a) || ts.isNewExpression(a)) && SILENT_CALLS.test(calleeName(a, sf))) return "call";
    if (ts.isTaggedTemplateExpression(a)) return "tagged";
    if (ts.isBlock(a) || ts.isSourceFile(a)) break;
  }
  return null;
}

function attrName(node: ts.Node, sf: ts.SourceFile): string | null {
  for (let a: ts.Node | undefined = node.parent; a; a = a.parent) {
    if (ts.isJsxAttribute(a)) return a.name.getText(sf);
    if (ts.isBlock(a) || ts.isSourceFile(a)) break;
  }
  return null;
}

type RawRow = Omit<StringRow, "id">;

export function extractFromSource(file: string, source: string): RawRow[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const rows: RawRow[] = [];
  const add = (node: ts.Node, kind: string, text: string) => {
    // JSX collapses its own whitespace; a literal keeps its spaces, so a double space shows.
    const clean = kind === "jsx" ? text.replace(/\s+/g, " ").trim() : text.replace(/\n\s*/g, " ").trim();
    if (!clean) return;
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
    rows.push({ file, line, surface: "app", kind, text: clean });
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      const text = decodeEntities(node.text);
      if (/[A-Za-z]/.test(text)) add(node, "jsx", text);
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      const text = ts.isTemplateExpression(node) ? templateText(node, sf) : node.text;
      if (!codeContext(node, sf) && looksLikeProse(text)) {
        const attr = attrName(node, sf);
        add(node, attr ? `attr:${attr}` : "literal", text);
      }
      if (ts.isTemplateExpression(node)) {
        // Strings inside ${...} are visited on their own.
        for (const span of node.templateSpans) ts.forEachChild(span, visit);
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return rows;
}

/** The quoted copy in the packet: text in straight or curly double quotes. */
export function extractPacket(file: string, source: string): RawRow[] {
  const rows: RawRow[] = [];
  let inFence = false;
  source.split("\n").forEach((line, i) => {
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (inFence) return;
    for (const m of line.matchAll(/"([^"]{2,})"|“([^”]{2,})”/g)) {
      const text = (m[1] ?? m[2]).trim();
      if (/[A-Za-z]/.test(text)) rows.push({ file, line: i + 1, surface: "packet", kind: "quote", text });
    }
  });
  return rows;
}

/** README prose: one row per line of text, outside code fences, without Markdown markers. */
export function extractMarkdown(file: string, source: string, surface: Surface): RawRow[] {
  const rows: RawRow[] = [];
  let inFence = false;
  source.split("\n").forEach((line, i) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    const text = line.replace(/^\s*(#+\s|[-*]\s|\d+\.\s|>\s?)\s*/, "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").trim();
    if (/[A-Za-z]/.test(text) && !/^<!--/.test(text) && !/^\|?\s*-{3,}/.test(text)) rows.push({ file, line: i + 1, surface, kind: "doc", text });
  });
  return rows;
}

/** Hub HTML: text between tags plus visible attributes; scripts and styles are skipped. */
export function extractHtml(file: string, source: string): RawRow[] {
  const rows: RawRow[] = [];
  const blanked = source.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, (m) => m.replace(/[^\n]/g, " "));
  const lineAt = (index: number) => blanked.slice(0, index).split("\n").length;
  for (const m of blanked.matchAll(/>([^<]+)</g)) {
    const text = m[1].replace(/\s+/g, " ").trim();
    if (/[A-Za-z]/.test(text)) rows.push({ file, line: lineAt(m.index! + 1), surface: "hub", kind: "html", text: decodeEntities(text) });
  }
  for (const m of blanked.matchAll(/\b(aria-label|title|alt|placeholder|content)="([^"]+)"/g)) {
    if (m[1] === "content" && (!/\s/.test(m[2]) || m[2].includes("="))) continue;
    rows.push({ file, line: lineAt(m.index!), surface: "hub", kind: `attr:${m[1]}`, text: decodeEntities(m[2]) });
  }
  return rows.sort((a, b) => a.line - b.line);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&rsquo;/g, "’")
    .replace(/&ldquo;/g, "“")
    .replace(/&rdquo;/g, "”")
    .replace(/&mdash;/g, "—")
    .replace(/&hellip;/g, "…");
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/\{[^}]*\}/g, " x ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(" ")
      .slice(0, 6)
      .join("-") || "text"
  );
}

/** Stable ids: file (no extension) + slug of the first words; repeats get -2, -3. */
export function withIds(rows: RawRow[]): StringRow[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = `${r.file.replace(/\.(tsx?|md|html|js)$/, "")}:${slug(r.text)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { id: n === 1 ? base : `${base}-${n}`, ...r };
  });
}

/** After slice 49 phase (a), lib/i18n/en.ts is the single source of the app's words. */
function appCopyFiles(root: string): string[] {
  const en = "lib/i18n/en.ts";
  return fs.existsSync(path.join(root, en)) ? [en] : appSourceFiles(root);
}

export function listAppStrings(root: string): StringRow[] {
  const rows: RawRow[] = [];
  for (const f of appCopyFiles(root)) rows.push(...extractFromSource(f, fs.readFileSync(path.join(root, f), "utf8")));
  return withIds(rows);
}

export function listStrings(root: string, hubDir?: string): StringRow[] {
  const rows: RawRow[] = [];
  for (const f of appCopyFiles(root)) rows.push(...extractFromSource(f, fs.readFileSync(path.join(root, f), "utf8")));
  const packet = "docs/build-packet.md";
  if (fs.existsSync(path.join(root, packet))) rows.push(...extractPacket(packet, fs.readFileSync(path.join(root, packet), "utf8")));
  if (fs.existsSync(path.join(root, "README.md"))) rows.push(...extractMarkdown("README.md", fs.readFileSync(path.join(root, "README.md"), "utf8"), "readme"));
  if (hubDir) {
    const hubFile = (name: string) => path.join(hubDir, name);
    if (fs.existsSync(hubFile("index.html"))) rows.push(...extractHtml("hub/index.html", fs.readFileSync(hubFile("index.html"), "utf8")));
    if (fs.existsSync(hubFile("controls.js"))) {
      const js = fs.readFileSync(hubFile("controls.js"), "utf8");
      rows.push(...extractFromSource("hub/controls.ts", js).map((r) => ({ ...r, file: "hub/controls.js", surface: "hub" as const })));
    }
    if (fs.existsSync(hubFile("README.md"))) rows.push(...extractMarkdown("hub/README.md", fs.readFileSync(hubFile("README.md"), "utf8"), "hub"));
  }
  return withIds(rows);
}

export function toTsv(rows: StringRow[]): string {
  const cell = (s: string) => s.replace(/[\t\n\r]/g, " ");
  return ["id\tfile:line\tsurface\ttext", ...rows.map((r) => [r.id, `${r.file}:${r.line}`, r.surface, cell(r.text)].join("\t"))].join("\n") + "\n";
}

if (process.argv[1] && /list-strings\.ts$/.test(process.argv[1])) {
  const root = path.resolve(path.dirname(process.argv[1]), "..");
  const hubArg = process.argv.indexOf("--hub");
  const hubDir = hubArg > 0 ? path.resolve(process.argv[hubArg + 1]) : undefined;
  const rows = listStrings(root, hubDir);
  const out = path.join(root, "measure/results/54-strings.tsv");
  fs.writeFileSync(out, toTsv(rows));
  const counts = rows.reduce<Record<string, number>>((acc, r) => ((acc[r.surface] = (acc[r.surface] ?? 0) + 1), acc), {});
  console.log(`${rows.length} strings -> measure/results/54-strings.tsv`, counts);
}
