#!/usr/bin/env node
// Stellt sicher, dass jede im Client per supabase.rpc("...") aufgerufene Funktion
// im Functions-Block von src/integrations/supabase/types.ts abgebildet ist und
// dass statisch lesbare Argumentobjekte zu den dort hinterlegten Args passen.
// Ohne diesen Check fallen fehlende RPC-Typen und falsch benannte Argumente nur
// auf, wenn ein Programm ohne den createClient-Any-Workaround
// (src/supabase-fix.d.ts) typgeprüft wird.
import { readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const TYPES_FILE = 'src/integrations/supabase/types.ts';
const SOURCE_ROOT = 'src';

const STRING_KINDS = new Set([ts.SyntaxKind.StringLiteral, ts.SyntaxKind.NoSubstitutionTemplateLiteral]);

const unquote = text => text.replace(/^["']|["']$/g, '');

function unwrap(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      (ts.isSatisfiesExpression && ts.isSatisfiesExpression(current)))
  ) {
    current = current.expression;
  }
  return current;
}

/** Args einer einzelnen Signatur (auch Objekt-Literal in Fixtures). */
function signatureArgs(signature, sourceFile) {
  if (!signature) return { required: [], optional: [] };
  if (!ts.isTypeLiteralNode(signature) && !ts.isObjectLiteralExpression(signature)) {
    // z. B. Record<string, never> oder ein Alias: keine Namen prüfbar.
    return null;
  }
  const entries = ts.isTypeLiteralNode(signature) ? signature.members : signature.properties;
  const args = entries
    .map(entry => (entry.name && unquote(entry.name.getText(sourceFile)) === 'Args'
      ? ts.isPropertySignature(entry) ? entry.type : entry.initializer
      : undefined))
    .find(Boolean);
  if (!args) return { required: [], optional: [] };
  if (!ts.isTypeLiteralNode(args) && !ts.isObjectLiteralExpression(args)) return null;
  const required = [];
  const optional = [];
  const names = ts.isTypeLiteralNode(args) ? args.members : args.properties;
  for (const entry of names) {
    if (!entry.name) continue;
    const name = unquote(entry.name.getText(sourceFile));
    // Zuweisungen in Fixtures gelten als Pflichtargument.
    if (ts.isPropertySignature(entry) && entry.questionToken) optional.push(name);
    else required.push(name);
  }
  return { required, optional };
}

/**
 * Args eines Functions-Eintrags als Pflicht- und optionale Namen. Überladungen
 * (Union von Signaturen) werden konservativ zusammengeführt: Pflicht ist nur,
 * was in jeder Signatur fehlt; erlaubt ist die Vereinigung aller Namen.
 */
function argsOf(member, sourceFile) {
  const signature = ts.isPropertySignature(member) ? member.type : member.initializer;
  const branches = signature && ts.isUnionTypeNode(signature) ? signature.types : [signature];
  const parsed = branches.map(branch => signatureArgs(branch, sourceFile));
  if (parsed.some(entry => entry === null)) return { required: [], optional: [], resolvable: false };
  if (parsed.length === 1) return { ...parsed[0], resolvable: true };
  const required = parsed[0].required.filter(name => parsed.every(entry => entry.required.includes(name)));
  const optional = [...new Set(parsed.flatMap(entry => [...entry.required, ...entry.optional]))]
    .filter(name => !required.includes(name));
  return { required, optional, resolvable: true };
}

/** Liest Functions-Block samt Args-Namen der generierten Database-Typen. */
export function parseFunctions(source, fileName = TYPES_FILE) {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const functions = new Map();
  const visit = node => {
    const isFunctionsMember =
      (ts.isPropertySignature(node) || ts.isPropertyAssignment(node)) &&
      node.name &&
      node.name.getText(sourceFile) === 'Functions';
    if (isFunctionsMember) {
      // In types.ts steht der Block als Typ-Literal (PropertySignature), in Fixtures auch als Objekt-Literal.
      const body = ts.isPropertySignature(node) ? node.type : node.initializer;
      if (body && (ts.isTypeLiteralNode(body) || ts.isObjectLiteralExpression(body))) {
        const members = ts.isTypeLiteralNode(body) ? body.members : body.properties;
        for (const member of members) {
          if (member.name && (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))) {
            functions.set(member.name.text, argsOf(member, sourceFile));
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return functions;
}

/** Namen der Funktionen im Functions-Block (Kompatibilität für bestehende Aufrufer). */
export function parseFunctionNames(source, fileName = TYPES_FILE) {
  return new Set(parseFunctions(source, fileName).keys());
}

/** Kleine Editierdistanz, um „falsch benannt“ von „unbekannt“ zu trennen. */
function distance(a, b) {
  const rows = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = rows[0];
    rows[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = rows[j];
      rows[j] = Math.min(rows[j] + 1, rows[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return rows[b.length];
}

const normalizeArgument = name => name.toLowerCase().replace(/^p_/, '').replaceAll('_', '');

function suggestionFor(argument, valid) {
  const normalized = normalizeArgument(argument);
  return valid.find(candidate => {
    const other = normalizeArgument(candidate);
    if (normalized === other) return true;
    if (normalized.length < 3 || other.length < 3) return false;
    return distance(normalized, other) <= 2;
  });
}

function stringConstants(sourceFile) {
  const constants = new Map();
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
      const initializer = unwrap(declaration.initializer);
      if (initializer && STRING_KINDS.has(initializer.kind)) {
        constants.set(declaration.name.text, initializer.text);
      }
    }
  }
  return constants;
}

/** Größte Spread-/Verweis-Tiefe; danach bleibt der Aufruf bewusst ungeprüft. */
const MAX_ARGUMENT_DEPTH = 5;

// Funktionsknoten zählen mit, damit Parameter (auch bei Arrow-Funktionen mit
// Ausdruckskörper) nur im eigenen Funktionsbereich verdecken.
const isScopeNode = node =>
  ts.isBlock(node) || ts.isSourceFile(node) || ts.isModuleBlock(node) || ts.isCaseBlock(node) || ts.isFunctionLike(node);

/** Bereich, in dem eine Deklaration gilt (Block, Modul oder Quelldatei). */
function declarationScope(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (isScopeNode(current)) return current;
  }
  return undefined;
}

/** Gültigkeitsbereiche eines Verweises, innewohnend zuerst. */
function enclosingScopes(node) {
  const scopes = [];
  for (let current = node.parent; current; current = current.parent) {
    if (isScopeNode(current)) scopes.push(current);
  }
  return scopes;
}

/**
 * Alle Namensbindungen einer Datei in Quelltextreihenfolge. Auch Parameter,
 * Importe und Destrukturierung zählen mit, damit eine nähere nicht-konstante
 * Bindung eine äußere Objekt-Konstante verdeckt, statt einen falschen Befund
 * auf deren Argumente zu erzeugen. Nur `const` mit Initialisierer gilt als
 * auflösbar.
 */
function localBindings(sourceFile) {
  const bindings = [];
  const add = (name, node, { constant = false, initializer } = {}) => {
    bindings.push({
      name,
      node,
      constant,
      initializer,
      scope: declarationScope(node),
      start: node.getStart(sourceFile),
    });
  };
  const bindingNames = name => {
    if (ts.isIdentifier(name)) return [name.text];
    if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
      return name.elements.flatMap(element =>
        ts.isBindingElement(element) ? bindingNames(element.name) : [],
      );
    }
    return [];
  };
  const visit = node => {
    if (ts.isVariableDeclaration(node)) {
      const constant = ts.isVariableDeclarationList(node.parent) && (node.parent.flags & ts.NodeFlags.Const) !== 0;
      for (const name of bindingNames(node.name)) {
        add(name, node, { constant: constant && Boolean(node.initializer), initializer: node.initializer });
      }
    } else if (ts.isParameter(node)) {
      for (const name of bindingNames(node.name)) add(name, node);
    } else if (ts.isImportSpecifier(node) || ts.isImportClause(node) || ts.isNamespaceImport(node)) {
      if (node.name) for (const name of bindingNames(node.name)) add(name, node);
    } else if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) {
      add(node.name.text, node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return bindings;
}

/**
 * Nächstgelegene vorherige Bindung desselben Namens im Gültigkeitsbereich des
 * Verweises. Verdeckt eine nähere Bindung eine äußere Konstante, bleibt der
 * Aufruf ungeprüft.
 */
function resolveLocalBinding(identifier, bindings) {
  const start = identifier.getStart();
  for (const scope of enclosingScopes(identifier)) {
    let found;
    for (const binding of bindings) {
      if (binding.scope !== scope || binding.name !== identifier.text || binding.start >= start) continue;
      if (!found || binding.start > found.start) found = binding;
    }
    if (found) return found;
  }
  return undefined;
}

/**
 * Löst Argumentnamen statisch auf: Objekt-Literale, lokale `const`-Objekte und
 * Spreads daraus, auch bedingte Spreads mit zwei Objekt-Literalen. Alles andere
 * (Aufrufe, Parameter, Importe, berechnete Namen, Zyklen, zu tiefe Ketten)
 * bleibt unaufgelöst, damit keine falschen Befunde entstehen.
 */
function resolveArgumentNames(node, sourceFile, bindings) {
  const resolve = (current, seen, depth) => {
    const value = unwrap(current);
    if (!value || depth > MAX_ARGUMENT_DEPTH) return null;
    if (ts.isObjectLiteralExpression(value)) {
      const names = [];
      let dynamic = false;
      for (const property of value.properties) {
        if (ts.isSpreadAssignment(property)) {
          const spread = resolve(property.expression, seen, depth + 1);
          if (!spread) {
            dynamic = true;
            continue;
          }
          names.push(...spread.names);
          dynamic = dynamic || spread.dynamic;
          continue;
        }
        if (property.name && !ts.isComputedPropertyName(property.name)) {
          names.push(unquote(property.name.getText(sourceFile)));
        } else {
          dynamic = true;
        }
      }
      return { names: [...new Set(names)], dynamic };
    }
    if (ts.isIdentifier(value)) {
      const binding = resolveLocalBinding(value, bindings);
      if (!binding || !binding.constant || !binding.initializer || seen.has(binding.node)) return null;
      seen.add(binding.node);
      return resolve(binding.initializer, seen, depth + 1);
    }
    if (ts.isConditionalExpression(value)) {
      const left = resolve(value.whenTrue, new Set(seen), depth + 1);
      const right = resolve(value.whenFalse, new Set(seen), depth + 1);
      if (!left || !right) return null;
      return {
        names: [...new Set([...left.names, ...right.names])],
        dynamic: left.dynamic || right.dynamic,
      };
    }
    return null;
  };
  return resolve(node, new Set(), 0);
}

function rpcNames(node, constants) {
  const expression = unwrap(node);
  if (!expression) return [];
  if (STRING_KINDS.has(expression.kind)) return [expression.text];
  if (ts.isIdentifier(expression)) return constants.has(expression.text) ? [constants.get(expression.text)] : [];
  if (ts.isConditionalExpression(expression)) {
    return [...rpcNames(expression.whenTrue, constants), ...rpcNames(expression.whenFalse, constants)];
  }
  return [];
}

/**
 * Sammelt supabase.rpc-Aufrufe mit auflösbarem Namen; dynamische Namen landen in
 * `unresolved`. Argumentnamen werden geprüft, wenn sie sich statisch auflösen
 * lassen (Objekt-Literale, lokale const-Objekte, Spreads daraus); alles andere
 * landet in `unresolvedArguments`.
 */
export function parseClientCalls(source, fileName, functions = new Map()) {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const constants = stringConstants(sourceFile);
  const bindings = localBindings(sourceFile);
  const calls = [];
  const unresolved = [];
  const missingArguments = [];
  const unknownArguments = [];
  const misnamedArguments = [];
  const unresolvedArguments = [];
  let argumentChecks = 0;
  let dynamicChecks = 0;
  const visit = node => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'rpc'
    ) {
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      const names = new Set(node.arguments.length ? rpcNames(node.arguments[0], constants) : []);
      if (names.size === 0) unresolved.push({ file: fileName, line });
      for (const name of names) {
        calls.push({ name, file: fileName, line });
        const signature = functions.get(name);
        if (!signature || node.arguments.length < 2) continue;
        const args = resolveArgumentNames(node.arguments[1], sourceFile, bindings);
        if (!args) {
          unresolvedArguments.push({
            name,
            file: fileName,
            line,
            reason: 'Argumente sind kein Objekt-Literal und keine auflösbare lokale Objekt-Konstante',
          });
          continue;
        }
        const provided = args.names;
        const dynamic = args.dynamic;
        if (!signature.resolvable) {
          unresolvedArguments.push({ name, file: fileName, line, reason: 'Args im Typ nicht als Literal hinterlegt' });
          continue;
        }
        argumentChecks += 1;
        const valid = [...signature.required, ...signature.optional];
        const renamed = new Map();
        for (const argument of provided.filter(arg => !valid.includes(arg))) {
          const suggestion = suggestionFor(argument, valid);
          const issue = { name, file: fileName, line, argument };
          if (suggestion) {
            renamed.set(suggestion, argument);
            misnamedArguments.push({ ...issue, suggestion });
          } else {
            unknownArguments.push(issue);
          }
        }
        // Bei Spread oder berechnetem Namen ist die Liste unvollständig: fehlende
        // Argumente lassen sich dann nicht belegen, unbekannte weiterhin. Ein
        // falsch benanntes Argument wird nicht zusätzlich als fehlend gemeldet.
        if (!dynamic) {
          for (const argument of signature.required.filter(arg => !provided.includes(arg) && !renamed.has(arg))) {
            missingArguments.push({ name, file: fileName, line, argument });
          }
        }
        if (dynamic) {
          dynamicChecks += 1;
          unresolvedArguments.push({
            name,
            file: fileName,
            line,
            reason: 'Spread aus nicht auflösbarer Quelle oder berechneter Name',
          });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return {
    calls,
    unresolved,
    missingArguments,
    unknownArguments,
    misnamedArguments,
    unresolvedArguments,
    argumentChecks,
    dynamicChecks,
  };
}

function sourceFiles(root) {
  const files = [];
  const walk = directory => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(path);
    }
  };
  walk(resolve(root, SOURCE_ROOT));
  return files.sort();
}

export function collectRpcTypeReport(root, options = {}) {
  const absoluteRoot = resolve(root);
  const baseline = options.baseline ?? readBaseline(absoluteRoot);
  const functions = parseFunctions(readFileSync(resolve(absoluteRoot, TYPES_FILE), 'utf8'));
  const calls = [];
  const unresolved = [];
  const missingArguments = [];
  const unknownArguments = [];
  const misnamedArguments = [];
  const unresolvedArguments = [];
  let argumentChecks = 0;
  let dynamicChecks = 0;
  for (const file of sourceFiles(absoluteRoot)) {
    const fileName = relative(absoluteRoot, file).replaceAll('\\', '/');
    const parsed = parseClientCalls(readFileSync(file, 'utf8'), fileName, functions);
    calls.push(...parsed.calls);
    unresolved.push(...parsed.unresolved);
    missingArguments.push(...parsed.missingArguments);
    unknownArguments.push(...parsed.unknownArguments);
    misnamedArguments.push(...parsed.misnamedArguments);
    unresolvedArguments.push(...parsed.unresolvedArguments);
    argumentChecks += parsed.argumentChecks;
    dynamicChecks += parsed.dynamicChecks;
  }
  const referenced = [...new Set(calls.map(call => call.name))].sort();
  const missing = referenced.filter(name => !functions.has(name));
  const unknown = splitKnown(unknownArguments, baseline, 'unknown');
  const misnamed = splitKnown(misnamedArguments, baseline, 'misnamed');
  const absent = splitKnown(missingArguments, baseline, 'missing');
  const used = new Set([...unknown.known, ...misnamed.known, ...absent.known].map(issue => `${issue.name}|${issue.file}|${issue.argument}`));
  const staleBaseline = baseline.filter(entry => !used.has(`${entry.rpc}|${entry.file}|${entry.argument}`));
  return {
    functions: [...functions.keys()].sort(),
    referenced,
    calls,
    unresolved,
    missing,
    argumentChecks,
    dynamicChecks,
    missingArguments: absent.open,
    unknownArguments: unknown.open,
    misnamedArguments: misnamed.open,
    knownArguments: [...absent.known, ...misnamed.known, ...unknown.known],
    staleBaseline,
    unresolvedArguments,
  };
}

export const BASELINE_FILE = 'scripts/supabase-rpc-args-baseline.json';

/** Vorbestehende, bewusst dokumentierte Abweichungen (nicht Teil dieses Audits). */
export function readBaseline(root) {
  try {
    const parsed = JSON.parse(readFileSync(resolve(root, BASELINE_FILE), 'utf8'));
    return Array.isArray(parsed?.known) ? parsed.known : [];
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
}

const sameIssue = (issue, entry, kind) =>
  entry.kind === kind && issue.name === entry.rpc && issue.file === entry.file && issue.argument === entry.argument;

function splitKnown(issues, baseline, kind) {
  const known = [];
  const open = [];
  for (const issue of issues) {
    const match = baseline.find(entry => sameIssue(issue, entry, kind));
    if (match) known.push({ ...issue, reason: match.reason });
    else open.push(issue);
  }
  return { known, open };
}

const renderArgumentIssues = (title, issues, describe) => {
  const lines = [title];
  for (const issue of issues) {
    lines.push(`  - ${issue.name} (${issue.file}:${issue.line}): ${describe(issue)}`);
  }
  lines.push('Passe die Argumentnamen an die SQL-Signatur an (p_<name>, siehe types.ts).');
  return lines;
};

export function renderReport(report) {
  const lines = [];
  if (report.missing.length > 0) {
    lines.push('Fehlende Supabase-RPC-Typen in src/integrations/supabase/types.ts:');
    for (const name of report.missing) {
      const locations = [
        ...new Set(report.calls.filter(call => call.name === name).map(call => `${call.file}:${call.line}`)),
      ];
      lines.push(`  - ${name} (${locations.join(', ')})`);
    }
    lines.push('Ergänze die Funktion im Functions-Block mit Args/Returns nach der SQL-Signatur.');
  } else {
    lines.push(
      `[supabase-rpc-types] ${report.referenced.length} RPC-Namen aus ${report.calls.length} Aufrufen sind in types.ts abgebildet.`,
    );
  }
  if (report.missingArguments?.length > 0) {
    lines.push(
      ...renderArgumentIssues(
        'Fehlende Pflichtargumente bei supabase.rpc:',
        report.missingArguments,
        issue => `„${issue.argument}“ fehlt`,
      ),
    );
  }
  if (report.misnamedArguments?.length > 0) {
    lines.push(
      ...renderArgumentIssues(
        'Falsch benannte Argumente bei supabase.rpc:',
        report.misnamedArguments,
        issue => `„${issue.argument}“ statt „${issue.suggestion}“`,
      ),
    );
  }
  if (report.unknownArguments?.length > 0) {
    lines.push(
      ...renderArgumentIssues(
        'Unbekannte Argumente bei supabase.rpc (nicht in den Args der Funktion):',
        report.unknownArguments,
        issue => `„${issue.argument}“`,
      ),
    );
  }
  if (report.unresolved?.length > 0) {
    const locations = report.unresolved.map(entry => `${entry.file}:${entry.line}`).join(', ');
    lines.push(`${report.unresolved.length} Aufruf(e) mit dynamischem Namen bleiben ungeprüft: ${locations}`);
  }
  if (report.knownArguments?.length > 0) {
    lines.push('Bekannte Abweichungen (scripts/supabase-rpc-args-baseline.json, unverändert):');
    for (const issue of report.knownArguments) {
      const missingMark = issue.argument === undefined ? ' fehlt' : ` „${issue.argument}“`;
      lines.push(`  - ${issue.name} (${issue.file}):${missingMark}${issue.reason ? ` – ${issue.reason}` : ''}`);
    }
  }
  for (const entry of report.staleBaseline ?? []) {
    lines.push(`Baseline-Eintrag ohne aktuellen Befund: ${entry.rpc} „${entry.argument}“ in ${entry.file} – entfernen.`);
  }
  if (report.unresolvedArguments?.length > 0) {
    const byReason = new Map();
    for (const entry of report.unresolvedArguments) {
      const key = entry.reason;
      if (!byReason.has(key)) byReason.set(key, []);
      byReason.get(key).push(`${entry.name} (${entry.file}:${entry.line})`);
    }
    lines.push(`${report.unresolvedArguments.length} Aufruf(e) mit nicht statisch auflösbaren Argumenten bleiben ungeprüft:`);
    for (const [reason, locations] of byReason) {
      lines.push(`  - ${reason}: ${locations.join(', ')}`);
    }
  }
  if (
    report.missing.length === 0 &&
    !report.missingArguments?.length &&
    !report.unknownArguments?.length &&
    !report.misnamedArguments?.length
  ) {
    const partial = report.dynamicChecks
      ? `, davon ${report.dynamicChecks} mit unvollständiger Liste (nur bekannte Namen geprüft)`
      : '';
    lines.push(
      `[supabase-rpc-types] ${report.argumentChecks ?? 0} Argumentliste(n) statisch geprüft${partial}; keine Abweichung zu den Database-Args.`,
    );
  }
  return lines.join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = collectRpcTypeReport(process.cwd());
  console.log(renderReport(report));
  if (
    report.missing.length > 0 ||
    report.missingArguments.length > 0 ||
    report.unknownArguments.length > 0 ||
    report.misnamedArguments.length > 0 ||
    report.staleBaseline.length > 0
  ) {
    process.exitCode = 1;
  }
}
