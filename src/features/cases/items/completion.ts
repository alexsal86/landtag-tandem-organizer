/**
 * Abschlussregel eines Vorgangs.
 *
 * Die Datenbank verlangt seit `case_items_completion_required_when_done`, dass
 * ein Vorgang mit Status „erledigt“ eine Abschlussnotiz und einen Zeitpunkt
 * trägt. Jeder Abschlussweg (Vorgangs-Workspace, Fristenliste im Dashboard)
 * erzeugt seinen Patch hier, damit die Bedingung nicht umgangen wird.
 */

export const CASE_COMPLETION_REQUIRED_MESSAGE =
  "Für den Status „Erledigt“ sind Abschlussnotiz und Abgeschlossen am Pflichtfelder.";

export type CaseCompletionPatch = {
  status: "erledigt";
  completed_at: string;
  completion_note: string;
};

/**
 * Gültiger Abschluss-Patch oder `null`, wenn Notiz oder Zeitpunkt fehlen.
 * `null` bedeutet für Aufrufer: nicht schreiben, sondern nachfragen.
 */
export function caseCompletionPatch(
  completedAt: Date | string | null | undefined,
  note: string | null | undefined,
): CaseCompletionPatch | null {
  const trimmedNote = (note ?? "").trim();
  if (!trimmedNote) return null;
  const at = completedAt instanceof Date ? completedAt : completedAt ? new Date(completedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  return { status: "erledigt", completed_at: at.toISOString(), completion_note: trimmedNote };
}

const berlinDate = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/**
 * Abschluss aus der Fristenliste: dokumentiert die Frist, statt den Vorgang
 * still ohne Notiz zu schließen. Der Text ist bewusst als Herkunft formuliert.
 */
export function caseDeadlineCompletionPatch(now: Date = new Date()): CaseCompletionPatch | null {
  return caseCompletionPatch(now, `Frist aus der Fristenliste am ${berlinDate.format(now)} erledigt.`);
}
