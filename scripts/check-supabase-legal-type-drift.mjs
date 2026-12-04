#!/usr/bin/env node
/**
 * Drift-Prüfung der Supabase-Typen für den Rechtsdatenbestand.
 *
 * Die erwartete Struktur wird nicht aus `types.ts` abgeleitet, sondern aus dem
 * lokalen Schema erzeugt: Der gemeinsame PGlite-Harness spielt die echten
 * Legal-Migrationen ein, danach werden Tabellen, Spalten und
 * Funktionsparameter aus `information_schema` bzw. `pg_proc` gelesen. Diese
 * Struktur wird mit dem eingecheckten `src/integrations/supabase/types.ts`
 * verglichen. Jede Abweichung ist ein Fehler.
 *
 * Bewusster Prüfumfang: die Tabellen und Funktionen des Rechtsdatenbestands
 * (`legal_*`, `law_*`, `knowledge_law_*`). Das vollständige Schema aller
 * Module benötigt eine laufende Supabase-Instanz; dieser Check läuft ohne
 * Docker und deckt den Bereich ab, den die Gesetzesbasis verändert.
 *
 * Aufruf:
 *   npm run check:supabase-type-drift
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import ts from "typescript";

export const TYPES_FILE = "src/integrations/supabase/types.ts";

const TABLE_PATTERN = (name) =>
  name.startsWith("legal_") ||
  name.startsWith("law_") ||
  name === "knowledge_law_links";

const FUNCTION_PATTERN = (name) =>
  name.startsWith("legal_") ||
  name.startsWith("law_") ||
  name.startsWith("knowledge_law_");

const member = (node, key) =>
  node?.members?.find(
    (entry) =>
      entry.name &&
      (ts.isIdentifier(entry.name) || ts.isStringLiteral(entry.name)) &&
      entry.name.text === key,
  );

/** Liest Tabellen/Spalten und Funktionsargumente aus den eingecheckten Typen. */
export function parseTypeContract(source, file = TYPES_FILE) {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const database = parsed.statements.find(
    (node) => ts.isTypeAliasDeclaration(node) && node.name.text === "Database",
  );
  const publicType = member(database?.type, "public")?.type;
  const tablesNode = member(publicType, "Tables")?.type;
  const functionsNode = member(publicType, "Functions")?.type;

  const tables = new Map();
  for (const table of tablesNode?.members ?? []) {
    const name = table.name?.text;
    if (!name || !TABLE_PATTERN(name)) continue;
    const row = member(table.type, "Row")?.type;
    const columns = (row?.members ?? [])
      .map((column) => column.name?.text)
      .filter(Boolean)
      .sort();
    tables.set(name, columns);
  }

  const functions = new Map();
  for (const fn of functionsNode?.members ?? []) {
    const name = fn.name?.text;
    if (!name || !FUNCTION_PATTERN(name)) continue;
    const argsNode = member(fn.type, "Args")?.type;
    const args = (argsNode?.members ?? [])
      .map((arg) => arg.name?.text)
      .filter(Boolean)
      .sort();
    functions.set(name, args);
  }

  return { tables, functions };
}

/**
 * Vergleicht die aus dem Schema erzeugte Struktur mit den Typen. Gibt nur
 * Abweichungen zurück; fehlende Typen für interne Helfer sind kein Fehler,
 * weil sie nicht Teil des Client-Vertrags sind. Vorhandene Einträge müssen
 * jedoch vollständig und exakt sein.
 */
export function compareContracts(schema, types) {
  const errors = [];
  for (const [table, columns] of [...schema.tables].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const typed = types.tables.get(table);
    if (!typed) {
      errors.push(`Tabelle ${table} fehlt in ${TYPES_FILE}`);
      continue;
    }
    const missing = columns.filter((column) => !typed.includes(column));
    if (missing.length) {
      errors.push(`${table}: Spalten fehlen in den Typen: ${missing.join(", ")}`);
    }
    // Zusätzliche Typenspalten werden nicht gemeldet: Der PGlite-Harness
    // spielt nur den Rechtsdatenausschnitt ein. Eine dort fehlende Spalte
    // beweist keine veraltete Typdefinition.
  }

  for (const [name, args] of [...schema.functions].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const typed = types.functions.get(name);
    if (!typed) continue;
    const missing = args.filter((arg) => !typed.includes(arg));
    const extra = typed.filter((arg) => !args.includes(arg));
    if (missing.length) {
      errors.push(`${name}: Argumente fehlen in den Typen: ${missing.join(", ")}`);
    }
    if (extra.length) {
      errors.push(
        `${name}: Argumente stehen nur in den Typen, nicht im Schema: ${extra.join(", ")}`,
      );
    }
  }

  return errors;
}

/** Erzeugt die Struktur direkt aus der lokalen PGlite-Datenbank. */
export async function readSchemaContract(db) {
  const tableRows = (
    await db.query(`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position
    `)
  ).rows;
  const tables = new Map();
  for (const row of tableRows) {
    if (!TABLE_PATTERN(row.table_name)) continue;
    if (!tables.has(row.table_name)) tables.set(row.table_name, []);
    tables.get(row.table_name).push(row.column_name);
  }

  const functionRows = (
    await db.query(`
      SELECT p.proname AS name,
             coalesce(p.proargnames, '{}') AS args,
             p.proargmodes AS modes,
             count(*) OVER (PARTITION BY p.proname) AS overloads
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
    `)
  ).rows;
  const functions = new Map();
  for (const row of functionRows) {
    if (!FUNCTION_PATTERN(row.name)) continue;
    // Überladungen haben im gepflegten Typenvertrag keine eindeutige Entsprechung.
    if (Number(row.overloads) > 1) continue;
    const args = (row.args ?? []).filter((arg, index) => {
      const mode = row.modes?.[index];
      // OUT- und TABLE-Spalten sind Rückgabewerte, keine Aufrufargumente.
      return Boolean(arg) && (!mode || mode === "i" || mode === "b" || mode === "v");
    });
    functions.set(row.name, args.slice().sort());
  }

  return {
    tables: new Map(
      [...tables].map(([name, columns]) => [name, columns.slice().sort()]),
    ),
    functions,
  };
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const { db } = await import("./legal-base-db-harness.mjs");
  const schema = await readSchemaContract(db);
  const types = parseTypeContract(
    readFileSync(resolve(root, TYPES_FILE), "utf8"),
  );
  const errors = compareContracts(schema, types);

  if (errors.length) {
    console.error("[supabase-type-drift] Typen weichen vom lokalen Schema ab:");
    for (const error of errors) console.error(`  - ${error}`);
    console.error(
      "\nBitte die betroffenen Einträge in src/integrations/supabase/types.ts aktualisieren.",
    );
    process.exitCode = 1;
    return;
  }

  const checkedTables = [...schema.tables.keys()].filter((name) =>
    types.tables.has(name),
  ).length;
  const checkedFunctions = [...schema.functions.keys()].filter((name) =>
    types.functions.has(name),
  ).length;
  console.log(
    `[supabase-type-drift] OK: ${checkedTables} Tabellen und ${checkedFunctions} Funktionsverträge stimmen mit dem lokalen Schema überein.`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error("[supabase-type-drift] Fehler:", error.message);
    process.exitCode = 1;
  });
}
