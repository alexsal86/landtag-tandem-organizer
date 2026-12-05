import { lawParagraphAnchorId } from "./annotations";
import { lawTextParagraphAnchor } from "./reader";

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
  /** Ungekürzter Wortlaut der Markierung für die farbige Wiederanzeige. */
  quoteText: string;
  /** Roher Kontext vor und nach der Markierung, begrenzt für die Speicherung. */
  contextBefore: string;
  contextAfter: string;
  /** Zeichenoffsets im gerenderten Abschnitt der Fassung; sonst null. */
  quoteStart: number | null;
  quoteEnd: number | null;
  excerpt: string;
  provisionReference: string;
  /** Gespeichertes Absatzlabel, z. B. „(2)“, ohne Positionsraten. */
  paragraphLabel: string | null;
  /** Exakter, kollisionsfreier Anker des ausgewählten Absatzes. */
  paragraphAnchorId: string | null;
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
  paragraphAnchorId,
  quoteText,
  contextBefore,
  contextAfter,
  quoteStart,
  quoteEnd,
}: {
  text: string;
  before: string;
  after: string;
  provisionLabel: string;
  paragraphLabel?: string | null;
  paragraphAnchorId?: string | null;
  /** Roher markierter Text; ohne Angabe gilt der zusammengefasste Text. */
  quoteText?: string;
  contextBefore?: string;
  contextAfter?: string;
  quoteStart?: number | null;
  quoteEnd?: number | null;
}): LawTextSelectionExcerpt | null {
  const selected = compact(text);
  if (!selected) return null;
  const rawQuote = (quoteText ?? text).trim();
  if (!rawQuote) return null;
  const leading = (quoteText ?? text).length - (quoteText ?? text).trimStart().length;
  const trailing = (quoteText ?? text).length - (quoteText ?? text).trimEnd().length;
  const prefix = compact(before).slice(-MAX_LAW_SELECTION_CONTEXT);
  const suffix = compact(after).slice(0, MAX_LAW_SELECTION_CONTEXT);
  const start =
    typeof quoteStart === "number" && Number.isFinite(quoteStart)
      ? Math.max(0, Math.trunc(quoteStart) + leading)
      : null;
  const end =
    typeof quoteEnd === "number" && Number.isFinite(quoteEnd)
      ? Math.max(0, Math.trunc(quoteEnd) - trailing)
      : null;
  return {
    text: selected,
    quoteText: rawQuote,
    contextBefore: (contextBefore ?? before).slice(-MAX_LAW_SELECTION_CONTEXT),
    contextAfter: (contextAfter ?? after).slice(0, MAX_LAW_SELECTION_CONTEXT),
    quoteStart: start !== null && end !== null && end > start ? start : null,
    quoteEnd: start !== null && end !== null && end > start ? end : null,
    excerpt: [prefix ? `…${prefix}` : "", `[${selected}]`, suffix ? `${suffix}…` : ""]
      .filter(Boolean)
      .join(" "),
    provisionReference: lawSelectionReference(provisionLabel, paragraphLabel),
    paragraphLabel: compact(paragraphLabel ?? "") || null,
    paragraphAnchorId:
      lawTextParagraphAnchor(paragraphAnchorId) ??
      lawParagraphAnchorId(paragraphLabel),
  };
}
