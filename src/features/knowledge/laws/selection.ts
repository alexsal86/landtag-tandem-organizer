export const MAX_LAW_SELECTION_CONTEXT = 220;

/**
 * Das Markierungsmenü erscheint, sobald mindestens eine passende Aktion
 * verfügbar ist. Die Aufgabenaktion hängt nur an `tasks.create` und damit
 * nicht an der Wissensberechtigung.
 */
export function lawSelectionActionsAvailable({
  canWrite,
  canCreateTask,
  knowledgeEnabled = true,
}: {
  canWrite: boolean;
  canCreateTask: boolean;
  knowledgeEnabled?: boolean;
}): boolean {
  return canCreateTask || (canWrite && knowledgeEnabled);
}

export interface LawTextSelectionExcerpt {
  text: string;
  excerpt: string;
  provisionReference: string;
  /** Gespeichertes Absatzlabel, z. B. „(2)“, ohne Positionsraten. */
  paragraphLabel: string | null;
}

function compact(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Eine Auswahl wird mit der dauerhaften Norm und, wenn vorhanden, dem
 * konkreten Absatz verknüpft. Die Nummer kommt aus dem gespeicherten Label,
 * nicht aus einer Position im gerenderten Text.
 */
export function lawSelectionReference(
  provisionLabel: string,
  paragraphLabel?: string | null,
): string {
  const base = compact(provisionLabel);
  const paragraph = compact(paragraphLabel ?? "")
    .replace(/^\(/, "")
    .replace(/\)$/, "")
    .replace(/^Abs\.?\s*/i, "")
    .trim();
  return paragraph ? `${base} Abs. ${paragraph}` : base;
}

/**
 * Erzeugt den kopierten Ausschnitt für die Wissensfrage. Vorher und nachher
 * bleiben begrenzt, damit die Frage lesbar bleibt; der markierte Text selbst
 * wird immer vollständig übernommen.
 */
export function buildLawSelectionExcerpt({
  text,
  before,
  after,
  provisionLabel,
  paragraphLabel,
}: {
  text: string;
  before: string;
  after: string;
  provisionLabel: string;
  paragraphLabel?: string | null;
}): LawTextSelectionExcerpt | null {
  const selected = compact(text);
  if (!selected) return null;
  const prefix = compact(before).slice(-MAX_LAW_SELECTION_CONTEXT);
  const suffix = compact(after).slice(0, MAX_LAW_SELECTION_CONTEXT);
  return {
    text: selected,
    excerpt: [prefix ? `…${prefix}` : "", `[${selected}]`, suffix ? `${suffix}…` : ""]
      .filter(Boolean)
      .join(" "),
    provisionReference: lawSelectionReference(provisionLabel, paragraphLabel),
    paragraphLabel: compact(paragraphLabel ?? "") || null,
  };
}
