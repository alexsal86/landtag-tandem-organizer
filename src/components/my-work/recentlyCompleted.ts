/**
 * „Nicht mehr offen“: Nur nach einer Rückkehr-Aktualisierung fehlerfrei verschwundene
 * Empfehlungen bleiben kurz durchgestrichen sichtbar. Der Nachweis ist bewusst neutral,
 * weil ein Eintrag auch durch Übergabe oder Zuständigkeitswechsel verschwinden kann.
 * Ohne Rückkehr (`canInfer: false`), bei Ladefehlern oder während des Ladens wird nichts
 * notiert, und eine wieder auftauchende Empfehlung verschwindet sofort aus dem Nachweis.
 * Der Grund (`closedReason`) wird nachträglich aus den Quellen belegt und bleibt sonst offen.
 */

import type { ClosedReason } from "./closedPriorities";

export const COMPLETED_TTL_MS = 120_000;
const MAX_COMPLETED = 5;

export interface NotedPriority {
  id: string;
  title: string;
  type: string;
  reason: string;
  completedAt: number;
  /** Belegter Grund des Verschwindens; fehlt er, bleibt der Nachweis neutral. */
  closedReason?: ClosedReason;
}

export function nextCompletedEntries({
  previous,
  current,
  existing,
  canInfer,
  now,
}: {
  previous: readonly { id: string; title: string; type: string; reason: string }[];
  current: readonly { id: string }[];
  existing: readonly NotedPriority[];
  canInfer: boolean;
  now: number;
}): NotedPriority[] {
  const currentIds = new Set(current.map(entry => entry.id));
  const stillGone = existing.filter(entry => !currentIds.has(entry.id));
  if (!canInfer) return stillGone;
  const vanished = previous.filter(entry => !currentIds.has(entry.id));
  if (vanished.length === 0) return stillGone;
  const fresh = vanished
    .filter(entry => !stillGone.some(done => done.id === entry.id))
    .map(entry => ({
      id: entry.id,
      title: entry.title,
      type: entry.type,
      reason: entry.reason,
      completedAt: now,
    }));
  return [...fresh, ...stillGone].slice(0, MAX_COMPLETED);
}
