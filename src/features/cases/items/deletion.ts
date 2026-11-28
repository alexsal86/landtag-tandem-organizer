/**
 * Löschregel eines Vorgangs.
 *
 * Die RLS-Policy `Users can delete own case items` erlaubt das Löschen nur der
 * Person, die den Vorgang angelegt hat. Die Oberfläche prüft dieselbe Regel
 * vorher, damit ein Klick nicht erst an der Datenbank scheitert.
 */

export const CASE_DELETE_FORBIDDEN_MESSAGE =
  "Nur die Person, die den Vorgang angelegt hat, kann ihn löschen. Nutze stattdessen „Archivieren“.";

export function canDeleteCaseItem(
  item: { user_id?: string | null },
  userId: string | null | undefined,
): boolean {
  if (!userId) return false;
  return item.user_id === userId;
}
