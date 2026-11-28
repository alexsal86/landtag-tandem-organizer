/**
 * Wer darf Sichtbarkeit und Vertraulichkeitsstufe eines Vorgangs ändern?
 *
 * Die Datenbank prüft das über `can_manage_case_item_visibility` im Trigger
 * `guard_case_item_visibility`. Die Oberfläche nutzt dieselbe Regel, damit ein
 * Klick nicht erst an der Datenbank scheitert.
 */

export const CASE_VISIBILITY_FORBIDDEN_MESSAGE =
  "Nur Ersteller, zuständige Person oder Büroleitung dürfen die Sichtbarkeit ändern.";

export type CaseVisibilityItem = {
  user_id?: string | null;
  owner_user_id?: string | null;
};

export function canManageCaseItemVisibility(
  item: CaseVisibilityItem,
  userId: string | null | undefined,
  isTenantAdmin: boolean,
): boolean {
  if (!userId) return false;
  if (isTenantAdmin) return true;
  return item.user_id === userId || item.owner_user_id === userId;
}
