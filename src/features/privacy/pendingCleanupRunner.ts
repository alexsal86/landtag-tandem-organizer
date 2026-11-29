/**
 * Arbeitet die dauerhaften Nachbereinigungsaufträge beim Anwendungsstart ab.
 *
 * Der Lauf braucht **keine Anmeldung**: Er liest die Warteschlange, löscht die
 * lokalen Bestände des eingetragenen Kontos und prüft das Ergebnis. Erst wenn
 * nichts mehr offen ist, verschwindet der Auftrag. Ein anderer gerade
 * angemeldeter Nutzer bleibt unberührt; dessen laufende Sitzung wird weder
 * gesperrt noch gelöscht. Der geräteweite Matrix-Schlüsselspeicher wird nur
 * angetastet, wenn niemand angemeldet ist – sonst könnte er zu einer anderen
 * Person im selben Browserprofil gehören.
 */

import { listLocalDataKeys, localDataIdentity, matrixCryptoStoreNames } from "./localData";
import { purgeLocalUserData } from "./localCleanup";
import { noActiveSessionLease } from "./cleanupSessionBinding";
import { verifyLocalCleanup } from "./signOutSequence";
import {
  runPendingCleanupQueue,
  type PendingCleanup,
  type PendingCleanupRunResult,
} from "./pendingCleanup";

/** Standardweg: löschen, prüfen, Matrix-Speicher nur ohne laufende Anmeldung. */
async function purgeAndVerify(userId: string, includeMatrixStores: boolean): Promise<string[]> {
  const before = listLocalDataKeys();
  const hadMatrix = localDataIdentity(userId, before).matrixUserIds.length > 0;
  // Ohne Anmeldung darf der geräteweite Speicher auch dann weg, wenn die
  // Zuordnung eines früheren Laufs schon gelöscht wurde; sonst bliebe er für
  // immer liegen, weil ein zweiter Lauf ihn nicht mehr zuordnen könnte.
  const cleanup = await purgeLocalUserData(userId, {
    includeMatrixStores,
    forceMatrixStores: includeMatrixStores,
    // Zwischen dem Start und dem awaited Notiz-Löschen kann sich jemand
    // anmelden. Dann gehört der geräteweite Matrix-Speicher möglicherweise
    // schon der neuen Sitzung und bleibt unangetastet.
    shouldDeleteMatrixStores: () => noActiveSessionLease().isCurrent(),
  });
  const problems = verifyLocalCleanup({
    before,
    after: listLocalDataKeys(),
    userId,
    cleanup: { notesError: cleanup.notesError, matrixStores: cleanup.matrixStores },
    expectedMatrixStores: includeMatrixStores ? matrixCryptoStoreNames().length : 0,
  });
  if (!includeMatrixStores && hadMatrix) {
    problems.push(
      "Der Matrix-Schlüsselspeicher bleibt liegen, solange ein anderes Konto angemeldet ist; "
      + "der nächste Start ohne Anmeldung entfernt ihn.",
    );
  }
  return problems;
}

export async function runPendingCleanups(input: {
  activeUserId: string | null;
  entries?: readonly PendingCleanup[];
  /** Nur für Tests: Löschen und Prüfen ersetzen. */
  purge?: (userId: string, includeMatrixStores: boolean) => Promise<string[]>;
  /** Bricht ab, wenn inzwischen eine Anmeldung begonnen hat. */
  shouldContinue?: () => boolean;
}): Promise<PendingCleanupRunResult> {
  return runPendingCleanupQueue({
    activeUserId: input.activeUserId,
    entries: input.entries,
    shouldContinue: input.shouldContinue,
    purge: input.purge ?? purgeAndVerify,
  });
}
