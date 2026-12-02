/**
 * Bestätigung von Schreiboperationen, die ein Häkchen auf dem Tageszettel auslösen.
 *
 * Eine Zeile darf erst als erledigt gelten, wenn die Datenbank den Schritt bestätigt
 * hat. Ein Fehler, eine abgewiesene Zeile (RLS/fremder Mandant) oder ein unveränderter
 * „nächster Schritt“ ist kein Erfolg: Das Häkchen wird zurückgenommen und der Fehler
 * gemeldet, statt einen fremden Schritt als erledigt darzustellen.
 */

export type CaseStepRelease = {
  /** Fehler der Schreiboperation; jeder Fehler gilt als nicht bestätigt. */
  error?: unknown;
  /** Hat die Schreiboperation genau die erwartete Zeile getroffen? */
  matched: boolean;
  /** Danach gelesener „nächster Schritt“; `null`/leer bedeutet gelöst. */
  remainingLabel?: string | null;
};

/** `true`, wenn der nächste Schritt belegbar gelöst ist. */
export function caseStepReleased(result: CaseStepRelease): boolean {
  if (result.error) return false;
  if (result.matched) return true;
  // Ohne Treffer (etwa weil der Schritt parallel geändert wurde) entscheidet der
  // nachgelesene Stand: Nur ein leerer Schritt bestätigt die Erledigung.
  return !result.remainingLabel;
}
