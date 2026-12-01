// „Das Wichtigste“ aus Kurz- und Langbriefing: Markierungen sind Referenzen auf
// Aussagen des Briefings, keine Textkopien. Der Dashboard-Text wird beim Lesen
// aus dem freigegebenen Briefing aufgelöst; ohne Freigabe erscheint nichts.
import {
  isKeyPointRef, maxDashboardKeyPoints, readDashboardKeyPoints,
  type DashboardKeyPointEntry,
} from "./dashboardFocus";

export interface BriefingStatement {
  ref: string;
  text: string;
  group: string;
}

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object") : [];
const lines = (value: string) => value.split("\n").map(line => line.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/**
 * Markierbare Aussagen des Briefings mit stabilen Referenzen. Strukturierte
 * Einträge nutzen ihre ID, Freitextzeilen ihre Position. Dieselbe Aussage
 * erscheint nur einmal, auch wenn sie in zwei Feldern gespiegelt ist.
 */
export function briefingStatements(preparation: unknown): BriefingStatement[] {
  const data = record(preparation);
  const statements: BriefingStatement[] = [];
  const items = records(data.talking_point_items);
  if (items.length) {
    items.forEach((item, index) => {
      const text = str(item.point) || str(item.text) || str(item.title);
      if (text) statements.push({ ref: `talking_point_items:${str(item.id) || index}`, text, group: "Positionen" });
    });
  } else {
    lines(str(data.talking_points)).forEach((text, index) =>
      statements.push({ ref: `talking_points:${index}`, text, group: "Positionen" }));
  }
  lines(str(data.facts_figures) || str(data.key_topics)).forEach((text, index) =>
    statements.push({ ref: `facts:${index}`, text, group: "Fakten" }));
  records(data.qa_pairs).forEach((pair, index) => {
    const text = [str(pair.question), str(pair.answer)].filter(Boolean).join(" → ");
    if (text) statements.push({ ref: `qa_pairs:${str(pair.id) || index}`, text, group: "Fragen & Antworten" });
  });
  return [...new Map(statements.map(statement => [statement.ref, statement])).values()];
}

/** Text einer markierten Aussage; `null`, wenn sie im Briefing nicht (mehr) steht. */
export function resolveBriefingKeyPoint(ref: string, preparation: unknown): string | null {
  return briefingStatements(preparation).find(statement => statement.ref === ref)?.text ?? null;
}

/**
 * Markierungen, deren Aussage im Briefing nicht mehr steht – gelöscht oder
 * durch eine neue Aussage ersetzt. Sie zeigen sonst nur „Im Briefing markiert“
 * und belegen still einen der fünf Plätze.
 */
export function orphanedBriefingKeyPointRefs(
  value: unknown, statements: ReadonlyArray<Pick<BriefingStatement, "ref">>,
): string[] {
  const known = new Set(statements.map(statement => statement.ref));
  return [...new Set(readDashboardKeyPoints(value)
    .filter(isKeyPointRef).map(entry => entry.ref).filter(ref => !known.has(ref)))];
}

/**
 * Verwaiste Markierungen entfernen, gültige Markierungen und manuelle
 * Stichpunkte unverändert lassen. Wird beim Speichern angewendet, damit eine
 * gelöschte Aussage keinen Platz mehr belegt.
 */
export function pruneBriefingKeyPoints(
  value: unknown, statements: ReadonlyArray<Pick<BriefingStatement, "ref">>,
): DashboardKeyPointEntry[] {
  const known = new Set(statements.map(statement => statement.ref));
  return readDashboardKeyPoints(value).filter(entry => !isKeyPointRef(entry) || known.has(entry.ref));
}

export function isBriefingKeyPointSelected(value: unknown, ref: string): boolean {
  return readDashboardKeyPoints(value).some(entry => isKeyPointRef(entry) && entry.ref === ref);
}

/**
 * Markierung umschalten: höchstens fünf Einträge insgesamt. Eine Markierung
 * schreibt nur die Referenz; manuelle Stichpunkte bleiben unverändert.
 */
export function toggleBriefingKeyPoint(value: unknown, ref: string, max = maxDashboardKeyPoints): DashboardKeyPointEntry[] {
  const entries = readDashboardKeyPoints(value);
  if (entries.some(entry => isKeyPointRef(entry) && entry.ref === ref)) {
    return entries.filter(entry => !(isKeyPointRef(entry) && entry.ref === ref));
  }
  if (entries.length >= max) return entries;
  return [...entries, { ref, visible: true }];
}
