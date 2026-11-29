/**
 * Verbindliche Schreibprüfung für laufende Synchronisationen.
 *
 * Das Zeitlimit der Abmeldung beendet nur das Warten. Ohne eigene Prüfung
 * könnte ein Flush danach weiterlaufen und – nach der Bereinigung – erneut
 * lokale Daten anlegen oder mit einer beendeten Sitzung schreiben. Deshalb
 * fragt jeder Schreibvorgang einer Synchronisation vorher:
 *
 * 1. Ist der Auftrag abgebrochen (`AbortSignal`)?
 * 2. Sind lokale Schreiber gesperrt (Abmeldung läuft)?
 * 3. Ist die beobachtete Sitzung noch die erwartete? (Noch keine beobachtete
 *    Sitzung beim Start der App blockiert nicht.)
 *
 * Die Regel ist rein und im Selbsttest prüfbar; die beobachtete Sitzung und
 * die laufenden Abbrüche liegen in diesem Modul, damit `useAuth` sie nur
 * melden muss. `noteActiveSessionUser(null)` bricht alle laufenden
 * Synchronisationen ab – ein Sitzungsende darf keinen Hintergrundlauf
 * weiterarbeiten lassen.
 */

import { localWritesAllowed } from "./localWriteLock";

export type SyncSessionGate = {
  /** Der Auftrag wurde abgebrochen (Zeitlimit oder Sitzungsende). */
  aborted: boolean;
  /** Lokale Schreiber sind gesperrt (Abmeldung läuft oder Sitzung endete). */
  writesLocked: boolean;
  /** Vom Anmeldezustand gemeldete Sitzung; `null`, solange keine beobachtet wurde. */
  sessionUserId: string | null;
  /** Konto, zu dem der Schreibvorgang gehört. */
  expectedUserId: string;
};

/**
 * Darf jetzt geschrieben werden?
 *
 * Eine noch nicht beobachtete Sitzung (`null`) blockiert nicht: Die App kann
 * mit dem Laden beginnen, bevor `useAuth` den ersten Zustand gemeldet hat. Sobald
 * eine Sitzung bekannt ist, muss sie zum Auftrag passen; nach einem
 * Kontowechsel schreibt der alte Lauf nicht weiter.
 */
export function syncWriteAllowed(gate: SyncSessionGate): boolean {
  if (gate.aborted) return false;
  if (gate.writesLocked) return false;
  if (!gate.expectedUserId) return false;
  if (gate.sessionUserId !== null && gate.sessionUserId !== gate.expectedUserId) return false;
  return true;
}

/** Ein abgebrochener Schreibversuch; der Lauf endet, statt weiterzuschreiben. */
export class SyncSessionEndedError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "SyncSessionEndedError";
  }
}

let activeUserId: string | null = null;
const controllers = new Set<AbortController>();

/** Meldet die beobachtete Sitzung; ohne Sitzung enden laufende Aufträge. */
export function noteActiveSessionUser(userId: string | null): void {
  activeUserId = userId;
  if (!userId) abortActiveLocalSync("Sitzung beendet");
}

/** Die zuletzt von `useAuth` gemeldete Sitzung. */
export function activeSessionUserId(): string | null {
  return activeUserId;
}

/** Nimmt einen laufenden Auftrag auf, damit ein Sitzungsende ihn abbrechen kann. */
export function trackLocalSync(controller: AbortController): () => void {
  controllers.add(controller);
  return () => {
    controllers.delete(controller);
  };
}

/**
 * Bricht alle laufenden Synchronisationen ab. Die Rückgabe zählt die
 * tatsächlich abgebrochenen Aufträge; bereits beendete bleiben unberührt.
 */
export function abortActiveLocalSync(reason: string): number {
  let aborted = 0;
  for (const controller of [...controllers]) {
    if (controller.signal.aborted) continue;
    controller.abort(new SyncSessionEndedError(reason));
    aborted += 1;
  }
  return aborted;
}

/** Prüft den aktuellen Zustand (Sitzung, Sperre, Signal) für ein Konto. */
export function syncWriteAllowedNow(expectedUserId: string, signal?: AbortSignal): boolean {
  return syncWriteAllowed({
    aborted: signal?.aborted === true,
    writesLocked: !localWritesAllowed(),
    sessionUserId: activeUserId,
    expectedUserId,
  });
}

/** Wie `syncWriteAllowedNow`, wirft aber statt still zu überspringen. */
export function assertSyncWriteAllowed(expectedUserId: string, signal?: AbortSignal): void {
  if (syncWriteAllowedNow(expectedUserId, signal)) return;
  throw new SyncSessionEndedError(
    signal?.aborted
      ? "Synchronisation abgebrochen"
      : "Sitzung beendet oder Schreibsperre aktiv",
  );
}

/** Nur für Tests: beobachtete Sitzung und laufende Aufträge zurücksetzen. */
export function resetSyncSessionStateForTests(): void {
  activeUserId = null;
  controllers.clear();
}
