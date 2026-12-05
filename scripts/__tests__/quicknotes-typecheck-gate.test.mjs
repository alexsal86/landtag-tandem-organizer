import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Audit QN-02: `typecheck:quicknotes` muss den ganzen Quick-Notes-Bereich abdecken,
// scharf bleiben (kein Any-Shim) und als eigener CI-Schritt laufen, den ein Fehler
// in einem fremden Batch nicht überspringt. Diese Prüfung hält die Zusagen fest,
// damit eine spätere Verengung der Config oder des Workflows auffällt.

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const CONFIG_PATH = join(ROOT, "tsconfig.quicknotes-strict.json");
const BASE_CONFIG_PATH = join(ROOT, "tsconfig.app.json");
const PACKAGE_PATH = join(ROOT, "package.json");
const WORKFLOW_PATH = join(ROOT, ".github/workflows/github_workflows_ci_Version3.yml");

/** Bereichsordner, deren TypeScript-Quellen das Gate prüfen muss. */
const AREA_DIRECTORIES = ["src/features/quick-notes", "src/hooks/quickNotes"];
/** Einzeldateien des Bereichs, die außerhalb der Bereichsordner liegen. */
const AREA_FILES = ["src/hooks/useQuickNotes.ts", "src/hooks/useQuickNoteDraft.ts"];

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

const listFiles = (directory) => {
  const files = [];
  const walk = (relativeDirectory) => {
    for (const entry of readdirSync(join(ROOT, relativeDirectory), { withFileTypes: true })) {
      const path = `${relativeDirectory}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk(directory);
  return files;
};

const isTypeScriptSource = (path) => /\.tsx?$/.test(path);
const isTestFile = (path) => /\.test\.tsx?$/.test(path);

const globToRegExp = (pattern) => {
  let source = "";
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];
    if (character === "*") {
      if (pattern[index + 1] === "*") {
        index += 1;
        if (pattern[index + 1] === "/") {
          index += 1;
          source += "(?:.*/)?";
        } else {
          source += ".*";
        }
      } else {
        source += "[^/]*";
      }
    } else if (character === "?") {
      source += "[^/]";
    } else {
      source += character.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${source}$`);
};

/** Löst `extends` auf, damit geerbte `exclude`/`compilerOptions` mitgeprüft werden. */
const loadConfig = (path) => {
  const config = readJson(path);
  const extendsValue = config.extends;
  if (extendsValue === undefined) {
    return { include: config.include ?? [], exclude: config.exclude ?? [], compilerOptions: { ...config.compilerOptions } };
  }
  assert.equal(typeof extendsValue, "string", `${path}: nur ein einzelnes extends wird unterstützt`);
  const parent = loadConfig(resolve(dirname(path), extendsValue));
  return {
    include: config.include ?? parent.include,
    exclude: config.exclude ?? parent.exclude,
    compilerOptions: { ...parent.compilerOptions, ...config.compilerOptions },
  };
};

const areaSources = () => [
  ...AREA_DIRECTORIES.flatMap((directory) => listFiles(directory).filter(isTypeScriptSource)),
  ...AREA_FILES,
].filter((path) => !isTestFile(path));

test("typecheck:quicknotes prüft jede Quelldatei des Quick-Notes-Bereichs", () => {
  const config = loadConfig(CONFIG_PATH);
  const include = config.include.map(globToRegExp);
  const exclude = config.exclude.map(globToRegExp);
  assert.ok(include.length > 0, "die Strict-Config muss Dateien einschließen");

  const sources = areaSources();
  assert.ok(sources.length > 0, "der Quick-Notes-Bereich muss Quelldateien enthalten");

  const uncovered = sources.filter(
    (path) => exclude.some((pattern) => pattern.test(path)) || !include.some((pattern) => pattern.test(path)),
  );
  assert.deepEqual(
    uncovered,
    [],
    `Diese Dateien des Bereichs prüft typecheck:quicknotes nicht: ${uncovered.join(", ")}`,
  );
});

test("die Strict-Config bleibt scharf: strictNullChecks und noImplicitAny ohne Any-Shim", () => {
  const { compilerOptions } = loadConfig(CONFIG_PATH);
  assert.equal(compilerOptions.strictNullChecks, true, "strictNullChecks darf nicht abgeschaltet werden");
  assert.equal(compilerOptions.noImplicitAny, true, "noImplicitAny darf nicht abgeschaltet werden");
  assert.equal(compilerOptions.noEmit, true, "der Check darf keine Dateien schreiben");
  assert.notEqual(compilerOptions.skipLibCheck === true && compilerOptions.types?.includes("vitest/globals"), true);
});

test("im Bereich gibt es keine Typ-Fluchten per Kommentar", () => {
  const escapes = [];
  for (const path of areaSources()) {
    const content = readFileSync(join(ROOT, path), "utf8");
    if (/@ts-(?:ignore|nocheck|expect-error)\b/.test(content)) escapes.push(path);
  }
  assert.deepEqual(escapes, [], `Typfehler werden hier per Kommentar unterdrückt: ${escapes.join(", ")}`);
});

test("typecheck:quicknotes ist in CI ein eigener, blockierender Schritt", () => {
  const { scripts } = readJson(PACKAGE_PATH);
  assert.equal(
    scripts["typecheck:quicknotes"],
    "tsc -p tsconfig.quicknotes-strict.json --noEmit",
    "typecheck:quicknotes muss die Strict-Config prüfen (nicht tsconfig.app.json)",
  );

  const workflow = readFileSync(WORKFLOW_PATH, "utf8");
  const steps = workflow.split(/\n {6}- /).slice(1);
  const gateSteps = steps.filter((step) => step.includes("npm run typecheck:quicknotes"));
  assert.equal(gateSteps.length, 1, "der Workflow muss typecheck:quicknotes in genau einem Schritt ausführen");

  const [gate] = gateSteps;
  assert.match(gate, /\n\s{8}run: npm run typecheck:quicknotes\n/, "das Gate braucht einen eigenen run-Befehl ohne &&-Kette");
  assert.doesNotMatch(gate, /continue-on-error/, "das Gate darf nicht als nicht-blockierend markiert sein");
  assert.doesNotMatch(gate, /\n\s{8}if: /, "das Gate darf nicht an Bedingungen geknüpft sein");
});
