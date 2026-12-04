#!/usr/bin/env node
/**
 * Import-Erreichbarkeitsanalyse für das Frontend.
 *
 * Startet bei src/main.tsx, löst statische und dynamische Importe rekursiv auf
 * (relative Pfade, `@/`-Alias, Vite-Slots) und meldet alle Dateien unter src/,
 * die von dort aus nicht erreicht werden – getrennt nach:
 *
 *   - nirgendwo erreicht (echt verwaist)
 *   - nur über Produktionscode-Tests erreichbar
 *   - nur über Tooling/Skripte oder e2e referenziert (String-Pfade)
 *   - nur über Vite-Bundler-Alias aus node_modules erreichbar
 *   - Deklarationsdateien (ambient, brauchen keinen Import)
 *   - Testdateien/-infrastruktur (wird vom Testrunner geladen, kein Befund)
 *
 * Aufruf:
 *   node scripts/find-orphans.mjs            # Zusammenfassung + Markdown-Report
 *   node scripts/find-orphans.mjs --write    # orphan-report.md schreiben
 *   node scripts/find-orphans.mjs --json     # JSON-Report zusätzlich ausgeben
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const APP_ENTRY = path.join(SRC, "main.tsx");
const REPORT_PATH = path.join(ROOT, "orphan-report.md");

const ALIASES = new Map([
  ["@radix-ui/react-compose-refs", path.join(SRC, "lib/radix-compose-refs-patch.ts")],
  ["@radix-ui/react-slot", path.join(SRC, "lib/radix-slot-patch.tsx")],
]);

const RESOLVE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".json", ".css", ".svg", ".md"];
const SCAN_EXTENSIONS = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".json", ".css", ".html",
]);

// Tooling-/Konfigurationswurzeln: nur zur Einordnung, nicht als App-Erreichbarkeit.
const TOOLING_ROOTS = [
  "vite.config.ts",
  "vitest.config.ts",
  "tailwind.config.ts",
  "eslint.config.js",
  "index.html",
].map((file) => path.join(ROOT, file));

const FROM_RE = /\b(?:import|export)\s+(?:type\s+)?[^;]*?\bfrom\s*["']([^"']+)["']/g;
const SIDE_EFFECT_RE = /\bimport\s*["']([^"']+)["']/g;
const DYNAMIC_RE = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
const REQUIRE_RE = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
const HTML_SCRIPT_RE = /<(?:script|link)[^>]+(?:src|href)=["']([^"']+)["']/g;
const TEMPLATE_DYNAMIC_RE = /\bimport\s*\(\s*`([^`]*)`\s*\)/g;
const CSS_IMPORT_RE = /@import\s+(?:url\()?["']([^"']+)["']/g;

const toPosix = (file) => file.split(path.sep).join("/");
const isTestFile = (file) =>
  /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) ||
  /(^|\/)(__tests__|src\/test|__fixtures__)(\/|$)/.test(toPosix(file));
const isDeclarationFile = (file) => file.endsWith(".d.ts");

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (SCAN_EXTENSIONS.has(path.extname(full)) || entry.name.endsWith(".d.ts")) {
      files.push(full);
    }
  }
  return files;
}

function probe(base) {
  if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
  for (const ext of RESOLVE_EXTENSIONS) {
    if (fs.existsSync(base + ext)) return base + ext;
  }
  for (const ext of [".ts", ".tsx", ".js", ".jsx"]) {
    const indexPath = path.join(base, `index${ext}`);
    if (fs.existsSync(indexPath)) return indexPath;
  }
  return null;
}

function parseImports(code, isHtml) {
  const specs = new Set();
  const patterns = isHtml
    ? [HTML_SCRIPT_RE]
    : [FROM_RE, SIDE_EFFECT_RE, DYNAMIC_RE, REQUIRE_RE];
  if (!isHtml) {
    for (const re of [CSS_IMPORT_RE]) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(code))) specs.add(match[1]);
    }
  }
  for (const re of patterns) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(code))) specs.add(match[1]);
  }
  return [...specs];
}

function parseTemplateDynamic(code) {
  const found = [];
  TEMPLATE_DYNAMIC_RE.lastIndex = 0;
  let match;
  while ((match = TEMPLATE_DYNAMIC_RE.exec(code))) found.push(match[1]);
  return found;
}

function resolveSpecifier(spec, fromFile) {
  const clean = spec.replace(/[?#].*$/, "");
  if (!clean) return null;
  if (ALIASES.has(clean)) return ALIASES.get(clean);
  if (clean.startsWith("@/")) return probe(path.join(SRC, clean.slice(2)));
  if (clean.startsWith("/")) return probe(path.join(ROOT, clean.slice(1)));
  if (clean.startsWith(".")) return probe(path.resolve(path.dirname(fromFile), clean));
  if (path.isAbsolute(clean)) return probe(clean);
  return null; // externes Paket
}

const allFiles = walk(SRC);
const allFilesSet = new Set(allFiles);
const unresolved = [];
const reachedFrom = new Map(); // file -> "app" | "tooling" | "test"

function traverse(roots, label) {
  const stack = [...roots];
  const seen = new Set();
  while (stack.length > 0) {
    const file = stack.pop();
    if (!file || seen.has(file) || !fs.existsSync(file)) continue;
    seen.add(file);
    if (allFilesSet.has(file) && !reachedFrom.has(file)) reachedFrom.set(file, label);

    const isHtml = file.endsWith(".html");
    const code = fs.readFileSync(file, "utf8");
    const specs = parseImports(code, isHtml);
    if (!isHtml) {
      for (const template of parseTemplateDynamic(code)) {
        unresolved.push({ from: file, specifier: `\`${template}\`` });
      }
    }
    for (const specifier of specs) {
      if (!specifier.startsWith(".") && !specifier.startsWith("@/") &&
          !specifier.startsWith("/") && !path.isAbsolute(specifier)) continue;
      const resolved = resolveSpecifier(specifier, file);
      if (!resolved) {
        unresolved.push({ from: file, specifier });
        continue;
      }
      if (!seen.has(resolved)) stack.push(resolved);
    }
  }
  return seen;
}

// 1. App-Erreichbarkeit
if (!fs.existsSync(APP_ENTRY)) {
  console.error(`Einstiegspunkt fehlt: ${APP_ENTRY}`);
  process.exit(1);
}
traverse([APP_ENTRY], "app");

// 2. Tooling/Config (nur zur Einordnung)
traverse(TOOLING_ROOTS.filter((file) => fs.existsSync(file)), "tooling");

// 3. Tests (nur zur Einordnung)
const testFiles = allFiles.filter(isTestFile);
traverse(testFiles, "test");

const relative = (file) => toPosix(path.relative(ROOT, file));

// String-Referenzen außerhalb des App-Graphen (Skripte, e2e, Root-Configs).
// Nur echte Nutzung zählt: Skripte, e2e, package.json und Build-Configs.
// eslint.config.js, tsconfig.*.json und docs/** sind Inventar-/Typcheck-Listen
// und gelten bewusst NICHT als Einbindung.
const referenceTexts = [];
for (const dirName of ["scripts", "e2e", "supabase"]) {
  for (const file of walkTextFiles(path.join(ROOT, dirName))) {
    if (/any-report-flow\.mjs$/.test(file)) continue;
    referenceTexts.push(fs.readFileSync(file, "utf8"));
  }
}
for (const rootFile of ["package.json", "index.html", "vite.config.ts", "vitest.config.ts"]) {
  const full = path.join(ROOT, rootFile);
  if (fs.existsSync(full) && fs.statSync(full).isFile()) {
    referenceTexts.push(fs.readFileSync(full, "utf8"));
  }
}
const referenceBlob = referenceTexts.join("\n");

const basenameCounts = new Map();
for (const file of allFiles) {
  const base = path.basename(file);
  basenameCounts.set(base, (basenameCounts.get(base) ?? 0) + 1);
}

function externalReference(file) {
  const rel = relative(file);
  const alias = rel.replace(/^src\//, "@");
  const base = path.basename(file);
  if (referenceBlob.includes(rel)) return rel;
  if (referenceBlob.includes(alias)) return alias;
  if ((basenameCounts.get(base) ?? 0) === 1 && referenceBlob.includes(base)) return base;
  return null;
}

function walkTextFiles(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTextFiles(full, files);
    else if (/\.(mjs|cjs|js|ts|tsx|json|yml|yaml|html)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const reached = [...reachedFrom.keys()];
const unreached = allFiles.filter((file) => !reachedFrom.has(file));

const categories = {
  app: reached.filter((file) => reachedFrom.get(file) === "app"),
  tooling: reached.filter((file) => reachedFrom.get(file) === "tooling"),
  testInfra: reached
    .filter((file) => reachedFrom.get(file) === "test" && isTestFile(file))
    .map(relative)
    .sort(),
  testOnlyProd: reached
    .filter((file) => reachedFrom.get(file) === "test" && !isTestFile(file))
    .map(relative)
    .sort(),
  scriptsOnly: [],
  bundlerAlias: [],
  declarations: [],
  catalogData: [],
  unreached: [],
};

for (const file of unreached) {
  const rel = relative(file);
  if ([...ALIASES.values()].includes(file)) {
    categories.bundlerAlias.push(rel);
  } else if (externalReference(file)) {
    categories.scriptsOnly.push(rel);
  } else if (isDeclarationFile(file)) {
    categories.declarations.push(rel);
  } else if (/^src\/features\/feature-catalog\/(inventory|generated)\//.test(rel)) {
    // Katalogdaten werden per Verzeichnis-Scan geladen (build-feature-catalog.mjs),
    // nicht über einen Import; sie sind keine verwaisten Codedateien.
    categories.catalogData.push(rel);
  } else {
    categories.unreached.push(rel);
  }
}
categories.unreached.sort();
categories.scriptsOnly.sort();
categories.declarations.sort();

const counts = {
  scanned: allFiles.length,
  reachedFromApp: categories.app.length,
  reachedFromTooling: categories.tooling.length,
  testsTotal: categories.testInfra.length,
  testOnlyProd: categories.testOnlyProd.length,
  scriptsOnly: categories.scriptsOnly.length,
  bundlerAlias: categories.bundlerAlias.length,
  declarations: categories.declarations.length,
  unreached: categories.unreached.length,
  unresolvedImports: unresolved.length,
};

const byFolder = (files, depth = 2) => {
  const buckets = new Map();
  for (const file of files) {
    const key = file.split("/").slice(0, depth).join("/");
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  return [...buckets.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

function renderMarkdown() {
  const lines = [
    "# Nicht erreichte Dateien (Import-Erreichbarkeit)",
    "",
    "Generiert von `scripts/find-orphans.mjs` – nicht von Hand bearbeiten.",
    `Einstiegspunkt: \`${relative(APP_ENTRY)}\`. Alias: \`@/*\` → \`src/*\`.`,
    "",
    "## Kennzahlen",
    "",
    "| Kennzahl | Wert |",
    "|---|---:|",
    `| Geprüfte Dateien unter src/ | ${counts.scanned} |`,
    `| Von src/main.tsx aus erreicht | ${counts.reachedFromApp} |`,
    `| Testdateien/-infrastruktur (erwartet) | ${counts.testsTotal} |`,
    `| Produktionsdateien nur über Tests erreicht | ${counts.testOnlyProd} |`,
    `| Nur über Skripte/e2e/Konfiguration referenziert | ${counts.scriptsOnly} |`,
    `| Nur über Vite-Bundler-Alias (node_modules) | ${counts.bundlerAlias} |`,
    `| Deklarationsdateien (.d.ts, ambient) | ${counts.declarations} |`,
    `| **Nirgendwo erreicht** | **${counts.unreached}** |`,
    `| Nicht aufgelöste interne Importe | ${counts.unresolvedImports} |`,
    "",
    "## A. Nirgendwo erreicht (echt verwaist)",
    "",
  ];

  if (categories.unreached.length === 0) lines.push("_Keine._");
  for (const file of categories.unreached) lines.push(`- \`${file}\``);

  lines.push("", "## B. Produktionsdateien, die nur Tests kennen", "");
  if (categories.testOnlyProd.length === 0) lines.push("_Keine._");
  for (const file of categories.testOnlyProd) lines.push(`- \`${file}\``);

  lines.push("", "## C. Nur über Skripte/e2e/Konfiguration referenziert", "");
  if (categories.scriptsOnly.length === 0) lines.push("_Keine._");
  for (const file of categories.scriptsOnly) lines.push(`- \`${file}\``);

  lines.push("", "## D. Nur über Vite-Bundler-Alias erreichbar", "");
  if (categories.bundlerAlias.length === 0) lines.push("_Keine._");
  for (const file of categories.bundlerAlias) lines.push(`- \`${file}\``);

  lines.push("", "## E. Deklarationsdateien (.d.ts, ambient – kein Import nötig)", "");
  if (categories.declarations.length === 0) lines.push("_Keine._");
  for (const file of categories.declarations) lines.push(`- \`${file}\``);

  lines.push("", "## G. Katalogdaten (per Verzeichnis-Scan geladen, kein Import)", "");
  if (categories.catalogData.length === 0) lines.push("_Keine._");
  for (const file of categories.catalogData) lines.push(`- \`${file}\``);

  if (unresolved.length > 0) {
    lines.push("", "## F. Nicht aufgelöste interne Importe", "");
    const seen = new Set();
    for (const entry of unresolved) {
      const key = `${relative(entry.from)} -> ${entry.specifier}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(`- \`${relative(entry.from)}\` → \`${entry.specifier}\``);
    }
  }

  lines.push("");
  return lines.join("\n");
}

const report = renderMarkdown();
if (process.argv.includes("--write")) fs.writeFileSync(REPORT_PATH, report, "utf8");

console.log("Import-Erreichbarkeit ab src/main.tsx");
console.log(`  geprüft:                        ${counts.scanned}`);
console.log(`  erreicht (App):                 ${counts.reachedFromApp}`);
console.log(`  Tests/Testinfrastruktur:         ${counts.testsTotal}`);
console.log(`  Produktion nur über Tests:       ${counts.testOnlyProd}`);
console.log(`  nur Skripte/e2e/Config:          ${counts.scriptsOnly}`);
console.log(`  nur Bundler-Alias:               ${counts.bundlerAlias}`);
console.log(`  Deklarationsdateien:             ${counts.declarations}`);
console.log(`  nirgendwo erreicht:              ${counts.unreached}`);
console.log(`  unaufgelöste interne Importe:    ${counts.unresolvedImports}`);
console.log("");
console.log("Nirgendwo erreicht nach Ordner:");
for (const [folder, count] of byFolder(categories.unreached)) {
  console.log(`  ${folder}: ${count}`);
}
if (process.argv.includes("--write")) console.log(`\nReport geschrieben: ${relative(REPORT_PATH)}`);
if (process.argv.includes("--json")) {
  console.log(`\n${JSON.stringify({ counts, categories }, null, 2)}`);
}
