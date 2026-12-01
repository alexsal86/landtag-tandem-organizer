/**
 * Zweite Prüfung zwischen Warnung und Löschung.
 *
 * Die Abmeldung ermittelt den gefährdeten Bestand, zeigt die Warnung und löscht
 * erst nach der Bestätigung. Zwischen Anzeige und Bestätigung können – besonders
 * in anderen Tabs desselben Browserprofils – weitere Entwürfe, wartende
 * Notizänderungen oder Tageszettel entstehen. Dann passt die angezeigte Warnung
 * nicht mehr zum tatsächlichen Bestand.
 *
 * Deshalb gilt: Nach der Bestätigung werden die Schreiber gesperrt, der Bestand
 * wird **erneut** gezählt, und nur wenn er gegenüber der Anzeige zugenommen hat,
 * erscheint ein aktualisierter Hinweis. Gleichstand oder weniger blockiert die
 * Abmeldung nicht erneut – die Warnung deckte den Bestand bereits ab.
 *
 * Die Regel ist rein, damit Oberfläche und Selbsttest dieselbe Zusage prüfen.
 */

import type { SignOutWarning } from "./localData";

/** Die vergleichbaren Zahlen einer Warnung, ohne Texte. */
export type SignOutRisk = Pick<
  SignOutWarning,
  "required" | "losesRecoveryKey" | "pendingWrites" | "pendingWritesUnknown" | "pendingDaySlipDays" | "pendingDaySlipSettings" | "pendingDrafts" | "syncIncomplete" | "syncTargets"
>;

export function signOutRiskOf(warning: SignOutWarning): SignOutRisk {
  return {
    required: warning.required,
    losesRecoveryKey: warning.losesRecoveryKey,
    pendingWrites: warning.pendingWrites,
    pendingWritesUnknown: warning.pendingWritesUnknown,
    pendingDaySlipDays: warning.pendingDaySlipDays,
    pendingDaySlipSettings: warning.pendingDaySlipSettings,
    pendingDrafts: warning.pendingDrafts,
    syncIncomplete: warning.syncIncomplete,
    syncTargets: warning.syncTargets,
  };
}

/**
 * Ist der Bestand seit der angezeigten Warnung **größer** geworden?
 *
 * `null` steht für „es wurde noch nichts angezeigt“: Dann genügt, dass
 * überhaupt ein Risiko besteht. Ein Rückgang oder Gleichstand löst keinen
 * zweiten Hinweis aus; ein neuer, vorher nicht bestätigter Matrix-Schlüssel
 * zählt als zusätzliches Risiko.
 */
export function signOutRiskIncreased(shown: SignOutRisk | null, current: SignOutRisk): boolean {
  if (!current.required) return false;
  if (!shown) return true;
  // Vorher bekannt, jetzt nicht mehr prüfbar: Das ist ein neuer, ungedeckter
  // Warnfall. Blieb der Stand unbekannt, hat die Warnung ihn bereits genannt.
  if (current.pendingWritesUnknown && !shown.pendingWritesUnknown) return true;
  if ((current.pendingWrites ?? 0) > (shown.pendingWrites ?? 0)) return true;
  if (current.pendingDaySlipDays > shown.pendingDaySlipDays) return true;
  if (current.pendingDaySlipSettings && !shown.pendingDaySlipSettings) return true;
  if (current.pendingDrafts > shown.pendingDrafts) return true;
  if (current.losesRecoveryKey && !shown.losesRecoveryKey) return true;
  // Ein unbestätigter Sync bleibt ein Warnfall; kommt ein weiterer Bereich hinzu,
  // wurde der Hinweis unvollständig.
  if (current.syncIncomplete && !shown.syncIncomplete) return true;
  if (current.syncIncomplete && current.syncTargets.some(label => !shown.syncTargets.includes(label))) return true;
  return false;
}

/** Hinweis über der zweiten Warnung; macht den Grund der erneuten Anzeige sichtbar. */
export const SIGN_OUT_RECHECK_NOTE =
  "Der lokale Bestand wurde nach Ihrer Bestätigung gesperrt und erneut geprüft. "
  + "Seit der letzten Anzeige sind weitere Änderungen hinzugekommen; der Hinweis wurde aktualisiert.";
