#!/usr/bin/env node
/**
 * Abdeckungswächter für das Register lokaler Bestände (Schritt 1 des
 * Local-Data-Manager-Konzepts).
 *
 * Das Register steht in `src/features/privacy/localData.ts` (Schlüsselformen pro
 * Regel, `LOCAL_DATA_STORES` für IndexedDB). Dieser Wächter liest den Quelltext
 * und schlägt fehl, sobald eine Stelle einen localStorage-Schlüssel oder eine
 * IndexedDB-Datenbank benutzt, die dort nicht deklariert ist. Damit kann keine
 * neue Kopie im Browserprofil entstehen, ohne dass Register, Doku und Katalog
 * sie kennen.
 *
 * Aufruf:
 *   node scripts/check-local-data-registry.mjs           # prüfen (Exit 1 bei Lücke)
 *   node scripts/check-local-data-registry.mjs --report  # alle Fundstellen zeigen
 */

import { readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

// Node lädt TypeScript ohne Bundler, ergänzt aber keine Endungen. Das Register
// importiert seine Nachbarmodule ohne `.ts` (so wie der Bundler es auflöst);
// dieser Hook ergänzt die Endung beim Import des Registers.
register(`data:text/javascript,${encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context); }
  catch (error) {
    if (specifier.startsWith('.') && !/\\.[a-z]+$/.test(specifier)) return next(specifier + '.ts', context);
    throw error;
  }
}
`)}`);

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const REGISTRY_FILE = join(SRC, 'features/privacy/localData.ts');
// Der Wrapper selbst nimmt Schlüssel als Parameter – er ist keine Fundstelle.
const SKIP_FILES = new Set(['src/utils/storage.ts']);
// `(?<![.\w$])` schließt Methoden wie `schema.safeParse(...)` aus – die sind kein Speicherzugriff.
const STORAGE_CALL = /(?<![.\w$])(localStorage|sessionStorage)\.(getItem|setItem|removeItem)\s*\(|(?<![.\w$])(safeGetItem|safeSetItem|safeRemoveItem|safeParse|safeStringify)\s*\(/g;
const CONST_DECL = /(export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::\s*[^=]+)?=\s*(["'])((?:\\.|(?!\3)[^\n])*)\3/g;
// Schlüsselformen als Konstante: `const PREFIX = \`day-slip-v2:${userId}\`;`
const TEMPLATE_CONST = /(export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::\s*[^=]+)?=\s*(`(?:\\.|[^`\\])*`)/g;
const IDB_CALL = /indexedDB\.(open|deleteDatabase)\s*\(\s*(["'`])((?:\\.|(?!\2)[^\n])*)\2/g;

function listSourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      files.push(...listSourceFiles(full));
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    if (/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) continue;
    const rel = relative(ROOT, full).split('\\').join('/');
    if (SKIP_FILES.has(rel)) continue;
    files.push(full);
  }
  return files;
}

/** Ersetzt einen Ausdruck in `${…}` durch seinen Wert, wenn er lokal bekannt ist. */
function resolveExpression(expression, constants) {
  const trimmed = expression.trim();
  const direct = /^([A-Za-z_$][\w$]*)$/.exec(trimmed);
  if (direct && constants.has(direct[1])) return constants.get(direct[1]);
  return '*';
}

function patternFromArgument(argument, constants) {
  const value = argument.trim();
  const literal = /^(["'])((?:\\.|(?!\1)[^\n])*)\1/.exec(value);
  if (literal) return literal[2];
  if (value.startsWith('`')) {
    // Template-Literal bis zum schließenden Backtick, `${…}` wird aufgelöst.
    let out = '';
    let index = 1;
    while (index < value.length) {
      const char = value[index];
      if (char === '`') return out;
      if (char === '$' && value[index + 1] === '{') {
        let depth = 1;
        let cursor = index + 2;
        while (cursor < value.length && depth > 0) {
          if (value[cursor] === '{') depth += 1;
          if (value[cursor] === '}') depth -= 1;
          cursor += 1;
        }
        out += resolveExpression(value.slice(index + 2, cursor - 1), constants);
        index = cursor;
        continue;
      }
      out += char;
      index += 1;
    }
    return null;
  }
  const identifier = /^([A-Za-z_$][\w$]*)/.exec(value);
  if (identifier && constants.has(identifier[1])) return constants.get(identifier[1]);
  return null;
}

function firstArgument(source, start) {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (char === '`' || char === '"' || char === "'") {
      const quote = char;
      index += 1;
      while (index < source.length && source[index] !== quote) {
        if (source[index] === '\\') index += 1;
        index += 1;
      }
      continue;
    }
    if (char === '(' || char === '[' || char === '{') depth += 1;
    else if (char === ')' || char === ']' || char === '}') {
      if (depth === 0) return source.slice(start, index);
      depth -= 1;
    } else if (char === ',' && depth === 0) return source.slice(start, index);
  }
  return source.slice(start);
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

export function scanSource() {
  const files = listSourceFiles(SRC).map(file => {
    const source = readFileSync(file, 'utf8');
    const constants = new Map();
    const exported = new Map();
    for (const decl of source.matchAll(CONST_DECL)) {
      constants.set(decl[2], decl[4]);
      if (decl[1]) exported.set(decl[2], decl[4]);
    }
    for (const decl of source.matchAll(TEMPLATE_CONST)) {
      const pattern = patternFromArgument(decl[3], constants);
      if (pattern === null) continue;
      constants.set(decl[2], pattern);
      if (decl[1]) exported.set(decl[2], pattern);
    }
    return { file, source, constants, exported, rel: relative(ROOT, file).split('\\').join('/') };
  });
  // Exportierte Schlüssel-Konstanten werden über Modulgrenzen benutzt
  // (`STORAGE_KEY` aus dem Tageszettel-Modell); nur sie gelten global, damit
  // ein gleichnamiger lokaler Parameter keine falsche Form vortäuscht.
  const exported = new Map();
  for (const entry of files) for (const [name, value] of entry.exported) if (!exported.has(name)) exported.set(name, value);

  const keySites = [];
  const databaseSites = [];
  for (const entry of files) {
    const scoped = new Map([...exported, ...entry.constants]);
    const { source, rel } = entry;
    STORAGE_CALL.lastIndex = 0;
    for (const call of source.matchAll(STORAGE_CALL)) {
      const argument = firstArgument(source, call.index + call[0].length);
      keySites.push({
        file: rel,
        line: lineOf(source, call.index),
        call: call[0].trim(),
        raw: argument.trim(),
        pattern: patternFromArgument(argument, scoped),
      });
    }
    IDB_CALL.lastIndex = 0;
    for (const call of source.matchAll(IDB_CALL)) {
      databaseSites.push({ file: rel, line: lineOf(source, call.index), call: call[1], name: call[3] });
    }
  }
  return { keySites, databaseSites };
}

function patternMatches(pattern, value) {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(value);
}

function isCovered(value, declaredPatterns) {
  return declaredPatterns.some(pattern => patternMatches(pattern, value));
}

async function main() {
  const registry = await import(pathToFileURL(REGISTRY_FILE).href);
  const rules = registry.LOCAL_DATA_RULES ?? [];
  const stores = registry.LOCAL_DATA_STORES ?? [];
  const dynamicSites = registry.LOCAL_DATA_DYNAMIC_KEY_SITES ?? [];
  const declaredPatterns = rules.flatMap(rule => rule.patterns ?? []);
  const declaredDatabases = stores.flatMap(store => store.databases ?? []);
  const { keySites, databaseSites } = scanSource();

  if (process.argv.includes('--report')) {
    const patterns = new Map();
    for (const site of keySites) {
      const pattern = site.pattern ?? `* (${site.raw})`;
      if (!patterns.has(pattern)) patterns.set(pattern, []);
      patterns.get(pattern).push(`${site.file}:${site.line}`);
    }
    for (const [pattern, places] of [...patterns].sort((a, b) => a[0].localeCompare(b[0]))) {
      console.log(`${pattern.padEnd(48)} ${places.length}x  z. B. ${places[0]}`);
    }
    console.log(`\nDatenbanken: ${databaseSites.map(site => site.name).join(', ') || '–'}`);
    return;
  }

  const registerRel = relative(ROOT, REGISTRY_FILE).split('\\').join('/');
  const problems = [];
  for (const site of keySites) {
    if (site.pattern !== null && isCovered(site.pattern, declaredPatterns)) continue;
    // Das Registermodul selbst baut Schlüssel aus seinen eigenen Regeln.
    if (site.pattern === null && site.file === registerRel) continue;
    const dynamicAllowed = dynamicSites.some(entry => entry.file === site.file);
    if (site.pattern === null && dynamicAllowed) continue;
    problems.push(
      `${site.file}:${site.line}  ${site.pattern === null ? 'dynamischer Schlüssel' : `Schlüssel „${site.pattern}“`}`
        + ` nicht im Register (${site.call} …)`,
    );
  }
  for (const site of databaseSites) {
    if (site.name.includes('${')) continue;
    if (declaredDatabases.includes(site.name)) continue;
    problems.push(`${site.file}:${site.line}  IndexedDB-Datenbank „${site.name}“ nicht im Register (${site.call})`);
  }

  if (problems.length) {
    console.error('[local-data-registry] Nicht deklarierte lokale Bestände:');
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error('\nRegister: src/features/privacy/localData.ts (LOCAL_DATA_RULES/LOCAL_DATA_STORES).');
    process.exit(1);
  }
  console.log(
    `[local-data-registry] ${keySites.length} Speicherstellen und ${databaseSites.length} IndexedDB-Aufrufe abgedeckt`
      + ` (${rules.length} Regeln, ${declaredPatterns.length} Schlüsselformen, ${declaredDatabases.length} Datenbanken).`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error('[local-data-registry] Fehler:', error);
    process.exit(1);
  });
}
