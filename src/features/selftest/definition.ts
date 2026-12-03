import type { TestScenario } from "./types";

/**
 * Testbestandteile eines Szenarios: jeder Schritt, jeder ausgewiesene
 * Prüfpunkt und die je Schritt erwarteten Server-Prüfpunkte. Kommen Schritte,
 * Prüfpunkte oder Server-Prüfpunkte eines bestehenden Schritts hinzu, ändert
 * sich der Umfang und ein früherer grüner Lauf belegt die neuen Teile nicht.
 */
export function definitionComponents(scenario: TestScenario): string[] {
  return [
    ...scenario.steps.map((step) => `step:${step.id}`),
    ...(scenario.checks ?? []).map((check) => `check:${check.trim()}`),
    ...scenario.steps.map((step) => stepExpectationComponent(step.id, step.expects)),
  ].sort();
}

const STEPCHECKS = "stepchecks:";

/** Erwartete Server-Prüfpunkte eines Schritts als normalisierte, sortierte Liste. */
export function expectedStepChecks(step: { expects?: string[] }): string[] {
  return [...(step.expects ?? [])]
    .map((check) => check.trim())
    .filter(Boolean)
    .sort();
}

function stepExpectationComponent(stepId: string, checks?: string[]): string {
  return `${STEPCHECKS}${stepId}=${expectedStepChecks({ expects: checks }).join(",")}`;
}

/** Kurzer, stabiler Fingerabdruck des Testumfangs (FNV-1a, 32 Bit). */
export function definitionFingerprint(scenario: TestScenario): string {
  const text = JSON.stringify(definitionComponents(scenario));
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export interface DefinitionSource {
  /** Gespeicherte Bestandteile (neu); ältere Berichte haben sie nicht. */
  definitionComponents?: unknown;
  /** Gespeicherte Schritte; Form aus Bericht (`step.id`) oder Lauf (`id`). */
  steps?: Array<{ step?: { id?: string }; id?: string }>;
}

export interface DefinitionChange {
  changed: boolean;
  added: string[];
  removed: string[];
}

function storedComponents(source: DefinitionSource): string[] | null {
  const raw = source.definitionComponents;
  if (Array.isArray(raw) && raw.every((entry): entry is string => typeof entry === "string")) {
    return [...raw].sort();
  }
  return null;
}

function storedStepComponents(source: DefinitionSource): string[] {
  return (source.steps ?? [])
    .map((entry) => entry.step?.id ?? entry.id)
    .filter((id): id is string => typeof id === "string")
    .map((id) => `step:${id}`)
    .sort();
}

function parseStepChecks(component: string): { stepId: string; checks: string[] } | null {
  if (!component.startsWith(STEPCHECKS)) return null;
  const rest = component.slice(STEPCHECKS.length);
  const separator = rest.indexOf("=");
  if (separator < 0) return null;
  return {
    stepId: rest.slice(0, separator),
    checks: rest.slice(separator + 1).split(",").filter(Boolean),
  };
}

/**
 * Vergleicht den gespeicherten Testumfang mit der aktuellen Definition.
 *
 * Ältere Berichte ohne `definitionComponents` kennen nur ihre Schritte; dann
 * werden auch nur Schritte verglichen. Kennt ein Bericht noch keine
 * `stepchecks`-Einträge (Stand vor den Schritt-Prüfpunkten), werden nur
 * Schritte und Prüftexte verglichen. Ab dem ersten Lauf mit Schritt-Prüfpunkten
 * zählt jeder einzeln: Ein neuer Server-Prüfpunkt wie `deadline_updated` in
 * einem bestehenden Schritt macht den alten Lauf grau.
 */
export function definitionChange(source: DefinitionSource, scenario: TestScenario): DefinitionChange {
  const current = definitionComponents(scenario);
  const stored = storedComponents(source);
  const storedStepChecks = (stored ?? []).filter((component) => component.startsWith(STEPCHECKS));
  const compareStepChecks = storedStepChecks.length > 0;

  const isComparable = (component: string) => {
    if (!stored) return component.startsWith("step:");
    if (component.startsWith(STEPCHECKS)) return compareStepChecks;
    return true;
  };
  const withoutStepChecks = (component: string) => !component.startsWith(STEPCHECKS);
  const compareCurrent = current.filter(isComparable).filter(withoutStepChecks);
  const compareStored = (stored ?? storedStepComponents(source))
    .filter(isComparable)
    .filter(withoutStepChecks);

  const currentSet = new Set(compareCurrent);
  const storedSet = new Set(compareStored);
  const added = compareCurrent.filter((component) => !storedSet.has(component));
  const removed = compareStored.filter((component) => !currentSet.has(component));

  if (compareStepChecks) {
    const storedByStep = new Map(
      storedStepChecks
        .map(parseStepChecks)
        .filter((entry): entry is { stepId: string; checks: string[] } => entry !== null)
        .map((entry) => [entry.stepId, new Set(entry.checks)]),
    );
    for (const component of current.filter((entry) => entry.startsWith(STEPCHECKS))) {
      const parsed = parseStepChecks(component);
      if (!parsed) continue;
      const before = storedByStep.get(parsed.stepId) ?? new Set<string>();
      const addedChecks = parsed.checks.filter((check) => !before.has(check));
      const removedChecks = [...before].filter((check) => !parsed.checks.includes(check));
      if (addedChecks.length > 0) added.push(`${STEPCHECKS}${parsed.stepId}=${addedChecks.join(",")}`);
      if (removedChecks.length > 0) removed.push(`${STEPCHECKS}${parsed.stepId}=${removedChecks.join(",")}`);
    }
  }

  return { changed: added.length > 0 || removed.length > 0, added, removed };
}

/** Lesbarer Name eines Bestandteils für die Anzeige im Center. */
export function componentLabel(component: string, scenario: TestScenario): string {
  if (component.startsWith("step:")) {
    const id = component.slice("step:".length);
    return scenario.steps.find((step) => step.id === id)?.label ?? id;
  }
  if (component.startsWith(STEPCHECKS)) {
    const parsed = parseStepChecks(component);
    if (!parsed) return component;
    const label = scenario.steps.find((step) => step.id === parsed.stepId)?.label ?? parsed.stepId;
    return parsed.checks.length > 0
      ? `${label}: Prüfpunkte ${parsed.checks.join(", ")}`
      : `${label}: keine Prüfpunkte`;
  }
  if (component.startsWith("check:")) return component.slice("check:".length);
  return component;
}

/** Kurze Begründung, was am Testumfang neu ist. */
export function definitionChangeMessage(change: DefinitionChange, scenario: TestScenario): string {
  const added = change.added.map((component) => componentLabel(component, scenario));
  const removed = change.removed.map((component) => componentLabel(component, scenario));
  const parts = [
    added.length > 0 ? `neu: ${added.join(", ")}` : "",
    removed.length > 0 ? `entfallen: ${removed.join(", ")}` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}
