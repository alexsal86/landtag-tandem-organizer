import type { LawTextHighlight } from "./types";

export interface LawTextHighlightLike {
  id: string;
  quote: string;
  context_before: string;
  context_after: string;
  paragraph_label: string | null;
  version_id: string;
  quote_start: number | null;
  quote_end: number | null;
}

export interface LawTextHighlightRange {
  start: number;
  end: number;
  highlightIds: string[];
  tone: number;
}

function compact(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function paragraphKey(value: string | null | undefined): string {
  return compact(value ?? "")
    .replace(/^\(/, "")
    .replace(/\)$/, "")
    .replace(/^Abs\.?\s*/i, "")
    .trim()
    .toLocaleLowerCase("de-DE");
}

/** Absatznull (Normtext) und ein leeres Label bezeichnen denselben Bereich. */
export function lawTextParagraphMatches(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  return paragraphKey(left) === paragraphKey(right);
}

/** Stabile Farbvariante je Markierung; dasselbe Muster bleibt über Sitzungen. */
export function lawHighlightTone(id: string): number {
  let hash = 0;
  for (const character of id) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) | 0;
  }
  return Math.abs(hash) % 4;
}

function occurrences(text: string, quote: string): number[] {
  if (!quote) return [];
  const found: number[] = [];
  let index = text.indexOf(quote);
  while (index >= 0) {
    found.push(index);
    index = text.indexOf(quote, index + 1);
  }
  return found;
}

/**
 * Kontextvergleich ohne willkürliche Treffer: Der gespeicherte Kontext muss
 * direkt an der Fundstelle anschließen. Reine Formatierungsunterschiede werden
 * dabei zusammengefasst, aber ein anderer Satzteil zählt nicht als Treffer.
 */
function contextMatches(
  text: string,
  start: number,
  end: number,
  highlight: LawTextHighlightLike,
): boolean {
  const rawBefore = highlight.context_before ?? "";
  const rawAfter = highlight.context_after ?? "";
  const before = compact(rawBefore);
  const after = compact(rawAfter);
  if (before) {
    const actualBefore = compact(
      text.slice(Math.max(0, start - rawBefore.length), start),
    );
    if (!actualBefore.endsWith(before)) return false;
  }
  if (after) {
    const actualAfter = compact(text.slice(end, end + rawAfter.length));
    if (!actualAfter.startsWith(after)) return false;
  }
  return true;
}

function exactOffsets(
  text: string,
  highlight: LawTextHighlightLike,
): { start: number; end: number } | null {
  const start = highlight.quote_start;
  const end = highlight.quote_end;
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start === null ||
    end === null ||
    start < 0 ||
    end <= start ||
    end > text.length
  ) {
    return null;
  }
  if (compact(text.slice(start, end)) !== compact(highlight.quote)) {
    return null;
  }
  return { start, end };
}

/**
 * Löst eine gespeicherte Markierung genau dann auf, wenn die Stelle eindeutig
 * ist. Neue Markierungen tragen Zeichenoffsets und treffen damit auch
 * wiederholte Textstellen exakt. Ältere Markierungen ohne Offsets werden nur
 * über einen eindeutigen Kontext zugeordnet; bleibt die Stelle mehrdeutig, wird
 * sie nicht farbig geraten.
 */
function resolveHighlight(
  text: string,
  highlight: LawTextHighlightLike,
): { start: number; end: number } | null {
  const exact = exactOffsets(text, highlight);
  if (exact) return exact;

  const quote = highlight.quote;
  const found = occurrences(text, quote);
  if (found.length === 0) return null;
  if (found.length === 1) {
    return { start: found[0], end: found[0] + quote.length };
  }

  const matching = found.filter((start) =>
    contextMatches(text, start, start + quote.length, highlight),
  );
  if (matching.length !== 1) return null;
  const start = matching[0];
  return { start, end: start + quote.length };
}

/**
 * Liefert die farbig zu zeichnenden Bereiche einer Norm. Markierungen anderer
 * Fassungen oder Absätze werden nie eingemischt. Überlappende oder ineinander
 * liegende Markierungen werden zu einem Bereich zusammengefasst, damit der
 * Normtext nicht doppelt verschachtelt wird.
 */
export function lawTextHighlightRanges({
  text,
  highlights,
  versionId,
  paragraphLabel,
}: {
  text: string;
  highlights: readonly LawTextHighlightLike[];
  versionId: string | null | undefined;
  paragraphLabel?: string | null;
}): LawTextHighlightRange[] {
  if (!text || !versionId) return [];
  const candidates: LawTextHighlightRange[] = [];
  for (const highlight of highlights) {
    if (highlight.version_id !== versionId) continue;
    if (!lawTextParagraphMatches(highlight.paragraph_label, paragraphLabel)) {
      continue;
    }
    const resolved = resolveHighlight(text, highlight);
    if (!resolved) continue;
    candidates.push({
      start: resolved.start,
      end: resolved.end,
      highlightIds: [highlight.id],
      tone: lawHighlightTone(highlight.id),
    });
  }
  candidates.sort((left, right) => left.start - right.start || left.end - right.end);

  const merged: LawTextHighlightRange[] = [];
  for (const candidate of candidates) {
    const previous = merged.at(-1);
    if (previous && candidate.start <= previous.end) {
      previous.end = Math.max(previous.end, candidate.end);
      for (const id of candidate.highlightIds) {
        if (!previous.highlightIds.includes(id)) {
          previous.highlightIds.push(id);
        }
      }
      previous.highlightIds.sort();
      continue;
    }
    merged.push({ ...candidate, highlightIds: [...candidate.highlightIds] });
  }
  return merged;
}

export function lawTextHighlightRangeIds(
  ranges: readonly LawTextHighlightRange[],
): string[] {
  return [...new Set(ranges.flatMap((range) => range.highlightIds))];
}

export type { LawTextHighlight };
