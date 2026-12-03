import type { TestScenario } from "./types";

/**
 * Testbestandteile eines Szenarios: jeder Schritt und jeder ausgewiesene
 * Prüfpunkt. Kommen Schritte oder Prüfpunkte hinzu, ändert sich der Umfang und
 * ein früherer grüner Lauf belegt die neuen Teile nicht mehr.
 */
export function definitionComponents(scenario: TestScenario): string[] {
  return [
    ...scenario.steps.map((step) => `step:${step.id}`),
    ...(scenario.checks ?? []).map((check) => `check:${check.trim()}`),
  ].sort();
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

/**
 * Vergleicht den gespeicherten Testumfang mit der aktuellen Definition.
 *
 * Ältere Berichte ohne `definitionComponents` kennen nur ihre Schritte; dann
 * werden auch nur Schritte verglichen, damit ein nachträglich ergänzter
 * Prüfpunkt nicht rückwirkend jeden alten Lauf als veraltet markiert. Ab dem
 * ersten Lauf mit Bestandteilen zählen Schritte und Prüfpunkte vollständig.
 */
export function definitionChange(source: DefinitionSource, scenario: TestScenario): DefinitionChange {
  const current = definitionComponents(scenario);
  const stored = storedComponents(source);
  const compareCurrent = stored
    ? current
    : current.filter((component) => component.startsWith("step:"));
  const compareStored = stored ?? storedStepComponents(source);
  const currentSet = new Set(compareCurrent);
  const storedSet = new Set(compareStored);
  const added = compareCurrent.filter((component) => !storedSet.has(component));
  const removed = compareStored.filter((component) => !currentSet.has(component));
  return { changed: added.length > 0 || removed.length > 0, added, removed };
}

/** Lesbarer Name eines Bestandteils für die Anzeige im Center. */
export function componentLabel(component: string, scenario: TestScenario): string {
  if (component.startsWith("step:")) {
    const id = component.slice("step:".length);
    return scenario.steps.find((step) => step.id === id)?.label ?? id;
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
