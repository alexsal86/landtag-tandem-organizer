export interface PlannerEditorTarget<T extends { id: string }> {
  isOpen: boolean;
  item: T | null;
}

/**
 * Das Bearbeitungs-Panel ist genau dann offen, wenn der gewählte Beitrag noch in
 * der geladenen Liste steht. Verschwindet er (zum Beispiel durch Löschen in einer
 * anderen Sitzung), schließt sich das Panel, statt einen veralteten Beitrag zu zeigen.
 */
export function resolvePlannerEditorTarget<T extends { id: string }>(
  items: readonly T[],
  editingItemId: string | null,
): PlannerEditorTarget<T> {
  const item = editingItemId ? items.find((entry) => entry.id === editingItemId) ?? null : null;
  return { item, isOpen: item !== null };
}
