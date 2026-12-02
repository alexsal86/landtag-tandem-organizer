/**
 * Dauerhafte Änderungswarteschlange des Tageszettels.
 *
 * Jeder noch nicht bestätigte Tag steht genau einmal in der Warteschlange. Die
 * Zeilen selbst liegen im lokalen Schnappschuss; der Eintrag hält Fassung,
 * Zeitpunkt, Versuche und den letzten Fehler, damit ein Neustart (auch offline)
 * genau dort weitermacht. Die Regeln sind rein, damit Selbsttest und Oberfläche
 * dieselbe Reihenfolge und dieselben Zusagen prüfen.
 */

import type { DaySlipDayData } from "../dayslipTypes";

export type PendingWrite = {
  /** Tagesschlüssel (YYYY-MM-DD). */
  key: string;
  /** Lokale Fassung; steigt bei jeder Bearbeitung und schützt vor dem Löschen neuerer Änderungen. */
  version: number;
  /** Reihenfolge des ersten Eintrags; FIFO, damit ein älterer Tag nicht hinter einem neueren wartet. */
  enqueuedAt: number;
  /** Fehlgeschlagene Übertragungsversuche. */
  attempts: number;
  lastError?: string;
  /**
   * Server-Revision, auf der die ungespeicherte Änderung aufsetzt. `null` heißt
   * "beim Beginn der Änderung existierte keine Serverzeile"; `undefined` heißt
   * "Grundlage unbekannt" (Altbestand) und darf nie als aktuelle Revision gelten.
   */
  baseRevision?: number | null;
  /** Stand vor der ersten ungespeicherten Änderung, für die dreiseitige Zusammenführung. */
  baseData?: DaySlipDayData | null;
};

/**
 * Erzwingt einen Serverkonflikt, wenn die Grundlage nicht bekannt ist. Der Server
 * vergleicht nur auf Gleichheit; eine Revision, die es nicht geben kann, lässt ihn
 * den aktuellen Stand zurückgeben, statt veralteten Inhalt ungeprüft zu übernehmen.
 */
export const UNKNOWN_BASE_REVISION = -1;

/**
 * Die Revision, gegen die tatsächlich geschrieben werden darf: die persistierte
 * Grundlage der ungespeicherten Änderung, sonst der zuletzt bestätigte Stand.
 * Ist beides unbekannt, wird bewusst kein Schreibvorgang auf der aktuellen
 * Serverrevision zugelassen.
 */
export function writeBaseRevision(write: PendingWrite | undefined): number | null {
  if (!write) return UNKNOWN_BASE_REVISION;
  return write.baseRevision === undefined ? UNKNOWN_BASE_REVISION : write.baseRevision;
}

/**
 * Nimmt eine Fassung auf. Eine bereits wartende Zeile desselben Tages bleibt an
 * ihrer Stelle und übernimmt nur die neue Fassung – die Warteschlange wächst
 * nicht mit jeder Tasteneingabe und behält ihre Reihenfolge.
 */
export function enqueueWrite(queue: readonly PendingWrite[], entry: PendingWrite): PendingWrite[] {
  const index = queue.findIndex(item => item.key === entry.key);
  if (index < 0) return [...queue, entry];
  const next = [...queue];
  next[index] = { ...entry, enqueuedAt: queue[index].enqueuedAt };
  return next;
}

/** Der älteste wartende Eintrag; `undefined`, wenn nichts offen ist. */
export function nextWrite(queue: readonly PendingWrite[]): PendingWrite | undefined {
  return queue.reduce<PendingWrite | undefined>((oldest, item) => (!oldest || item.enqueuedAt < oldest.enqueuedAt ? item : oldest), undefined);
}

/**
 * Bestätigt eine Fassung. Nur die tatsächlich übertragene Fassung wird entfernt:
 * Wurde der Tag während der Übertragung erneut bearbeitet, bleibt die neuere
 * Fassung in der Warteschlange.
 */
export function acknowledgeWrite(queue: readonly PendingWrite[], key: string, version: number): PendingWrite[] {
  return queue.filter(item => !(item.key === key && item.version <= version));
}

/** Hält einen Fehlschlag fest, ohne die Fassung zu verlieren. */
export function recordFailure(queue: readonly PendingWrite[], key: string, version: number, error: string): PendingWrite[] {
  return queue.map(item => item.key === key && item.version === version
    ? { ...item, attempts: item.attempts + 1, lastError: error }
    : item);
}

/** Offene Tage in Übertragungsreihenfolge. */
export function pendingKeys(queue: readonly PendingWrite[]): string[] {
  return [...queue].sort((left, right) => left.enqueuedAt - right.enqueuedAt).map(item => item.key);
}

/** Darf nach dieser Zahl von Fehlschlägen weiter automatisch versucht werden? */
export const MAX_AUTOMATIC_ATTEMPTS = 3;

export function shouldRetryAutomatically(entry: PendingWrite): boolean {
  return entry.attempts < MAX_AUTOMATIC_ATTEMPTS;
}
