import { removeLineFromDay } from "./daySlipState";
import { extractLinesFromHtml, type DaySlipDayData, type DaySlipSource, type DaySlipStore } from "./dayslipTypes";

/**
 * Begrenztes lokales Rückgängig.
 *
 * Nur drei Wege bieten es an: unveränderte automatisch übernommene Zeilen,
 * automatisch eingefügte Vorlagen sowie Verschiebungen auf einen anderen Tag.
 * Es wirkt ausschließlich auf den lokalen Zettel: Der Tagesabschluss bleibt
 * beim vorhandenen Wiederöffnen, und ein serverseitiges Rückgängig gibt es nicht.
 *
 * Eine Aktion wird nur zurückgenommen, wenn die betroffenen Zeilen seither
 * unverändert sind: gleicher Text, gleiche Quelle, nicht abgehakt und nicht
 * zugeordnet. Ist auch nur eine Zeile bearbeitet, bleibt der ganze Vorgang
 * stehen, statt eine halbe Übernahme zu entfernen.
 */

export type LocalUndoInsertion = {
  /** Tag, auf dem die Zeile automatisch entstanden ist. */
  dayKey: string;
  lineId: string;
  text: string;
  source?: DaySlipSource;
};

export type LocalUndoCarry = {
  /** Tag, dessen Zeile die Übernahme vermerkt. */
  dayKey: string;
  lineId: string;
  targetDayKey: string;
};

export type LocalDaySlipUndo = {
  insertions: LocalUndoInsertion[];
  carries: LocalUndoCarry[];
};

const sameSource = (left: DaySlipSource | undefined, right: DaySlipSource | undefined) => {
  if (!left || !right) return !left && !right;
  return left.type === right.type
    && left.id === right.id
    && Boolean(left.completeTask) === Boolean(right.completeTask)
    && (left.reminderDay ?? "") === (right.reminderDay ?? "")
    && (left.reminderText ?? "") === (right.reminderText ?? "")
    && (left.nextActionLabel ?? "") === (right.nextActionLabel ?? "");
};

const doneLines = (day: DaySlipDayData | undefined): Set<string> => {
  const done = new Set([...(day?.struckLineIds ?? []), ...(day?.struckLines ?? [])]);
  if (!day?.html) return done;
  const doc = new DOMParser().parseFromString(day.html, "text/html");
  doc.querySelectorAll<HTMLElement>('p[data-line-id][data-done="true"]').forEach(node => {
    const id = node.dataset.lineId;
    if (id) done.add(id);
  });
  return done;
};

/** Vergleicht zwei Stände und merkt nur neu entstandene Zeilen und Übernahmen. */
export function localUndoBetween(before: DaySlipStore, after: DaySlipStore): LocalDaySlipUndo | null {
  const insertions: LocalUndoInsertion[] = [];
  for (const dayKey of Object.keys(after)) {
    const existing = new Set(extractLinesFromHtml(before[dayKey]?.html ?? "").map(line => line.id));
    for (const line of extractLinesFromHtml(after[dayKey]?.html ?? "")) {
      if (existing.has(line.id)) continue;
      insertions.push({ dayKey, lineId: line.id, text: line.text, source: after[dayKey].sources?.[line.id] });
    }
  }

  const carries: LocalUndoCarry[] = [];
  for (const dayKey of Object.keys(after)) {
    for (const [lineId, targetDayKey] of Object.entries(after[dayKey].carriedTo ?? {})) {
      if (before[dayKey]?.carriedTo?.[lineId] === targetDayKey) continue;
      carries.push({ dayKey, lineId, targetDayKey });
    }
  }

  return insertions.length || carries.length ? { insertions, carries } : null;
}

/**
 * Nimmt die gemerkte Aktion zurück oder `null`, wenn inzwischen etwas verändert
 * wurde. Die Prüfung läuft vollständig vor der ersten Änderung, damit kein
 * halber Stand entsteht. `onUndo` wertet `null` deshalb als Fehlschlag.
 */
export function applyLocalUndo(store: DaySlipStore, undo: LocalDaySlipUndo): DaySlipStore | null {
  for (const insertion of undo.insertions) {
    const day = store[insertion.dayKey];
    if (!day || day.completedAt) return null;
    const line = extractLinesFromHtml(day.html).find(entry => entry.id === insertion.lineId);
    if (!line || line.text !== insertion.text) return null;
    if (doneLines(day).has(insertion.lineId)) return null;
    if ((day.resolved ?? []).some(item => item.lineId === insertion.lineId)) return null;
    if (!sameSource(day.sources?.[insertion.lineId], insertion.source)) return null;
  }

  for (const carry of undo.carries) {
    const day = store[carry.dayKey];
    if (!day || day.carriedTo?.[carry.lineId] !== carry.targetDayKey) return null;
  }

  let next: DaySlipStore = { ...store };
  for (const insertion of undo.insertions) {
    const { day, removed } = removeLineFromDay(next[insertion.dayKey], insertion.lineId);
    if (!removed) return null;
    next = { ...next, [insertion.dayKey]: day };
  }

  for (const carry of undo.carries) {
    const day = next[carry.dayKey];
    if (day.carriedTo?.[carry.lineId] !== carry.targetDayKey) return null;
    const carriedTo = { ...day.carriedTo };
    delete carriedTo[carry.lineId];
    next = { ...next, [carry.dayKey]: { ...day, carriedTo: Object.keys(carriedTo).length ? carriedTo : undefined } };
  }

  return next;
}
