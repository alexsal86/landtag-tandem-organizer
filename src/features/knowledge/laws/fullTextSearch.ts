import { lawTextPath } from "./reader";

export const LAW_FULLTEXT_MIN_QUERY = 2;
export const LAW_FULLTEXT_MAX_QUERY = 200;
export const LAW_FULLTEXT_PAGE_SIZE = 20;
export const LAW_FULLTEXT_SNIPPET_START = "[[[";
export const LAW_FULLTEXT_SNIPPET_END = "]]]";

const WHITESPACE = /\s+/g;

export interface LawFullTextHit {
  actId: string;
  actTitle: string;
  actShortTitle: string;
  actAbbreviation: string | null;
  jurisdiction: string;
  versionId: string;
  versionLabel: string;
  versionStatus: string;
  validFrom: string;
  validTo: string | null;
  provisionId: string;
  canonicalKey: string;
  provisionType: string;
  label: string;
  heading: string | null;
  snippet: string;
}

export interface LawFullTextResult {
  items: LawFullTextHit[];
  totalCount: number;
  /** Opaker Cursor der RPC für die nächste Seite; null auf der letzten Seite. */
  nextCursor: string | null;
  /**
   * True, wenn die exakte Suche leer blieb und die RPC fehlertolerant
   * ähnliche Schreibweisen geliefert hat. Der Hinweis ist Teil des
   * Ergebnisvertrags, nicht nur der Darstellung.
   */
  fuzzy: boolean;
}

export interface LawFullTextSnippetPart {
  text: string;
  highlighted: boolean;
}

export const EMPTY_LAW_FULLTEXT_RESULT: LawFullTextResult = {
  items: [],
  totalCount: 0,
  nextCursor: null,
  fuzzy: false,
};

/** Begrenzt und normalisiert die Eingabe wie die serverseitige RPC. */
export function normalizeLawFullTextQuery(value: string): string {
  return stripControlCharacters(value ?? "")
    .replace(WHITESPACE, " ")
    .trim()
    .slice(0, LAW_FULLTEXT_MAX_QUERY);
}

/**
 * Titel für eine aus der Wortlautsuche initiierte Frage. Unter der
 * Mindestlänge bleibt der Dialog leer, statt eine nicht absendbare Frage
 * vorzubelegen.
 */
export function lawFullTextQuestionTitle(value: string): string {
  const normalized = normalizeLawFullTextQuery(value);
  return normalized.length >= LAW_FULLTEXT_MIN_QUERY ? normalized : "";
}

/** Ersetzt Steuerzeichen ohne Kontrollbereich-Regex (Lint-Regel). */
function stripControlCharacters(value: string): string {
  return Array.from(value)
    .map((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code < 32 || code === 127 ? " " : character;
    })
    .join("");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function optionalString(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === "string" ? value : undefined;
}

function parseHit(value: unknown): LawFullTextHit | null {
  if (!isRecord(value)) return null;
  const required = [
    "act_id",
    "act_title",
    "act_short_title",
    "jurisdiction",
    "version_id",
    "version_label",
    "valid_from",
    "provision_id",
    "canonical_key",
    "provision_type",
    "label",
    "snippet",
  ] as const;
  for (const key of required) {
    if (typeof value[key] !== "string") return null;
  }
  const actAbbreviation = optionalString(value.act_abbreviation);
  const validTo = optionalString(value.valid_to);
  const heading = optionalString(value.heading);
  if (actAbbreviation === undefined || validTo === undefined || heading === undefined) {
    return null;
  }
  return {
    actId: value.act_id as string,
    actTitle: value.act_title as string,
    actShortTitle: value.act_short_title as string,
    actAbbreviation,
    jurisdiction: value.jurisdiction as string,
    versionId: value.version_id as string,
    versionLabel: value.version_label as string,
    versionStatus: optionalString(value.version_status) ?? "",
    validFrom: value.valid_from as string,
    validTo,
    provisionId: value.provision_id as string,
    canonicalKey: value.canonical_key as string,
    provisionType: value.provision_type as string,
    label: value.label as string,
    heading,
    snippet: value.snippet as string,
  };
}

/**
 * Die RPC liefert eine Zeile mit items/total_count; PostgREST kann daraus ein
 * Array mit einer Zeile machen. Unbekannte Formen werden verworfen, statt als
 * scheinbare Treffer gerendert zu werden.
 */
export function parseLawFullTextSearchResponse(
  value: unknown,
): LawFullTextResult {
  const row = Array.isArray(value) ? value[0] : value;
  if (!isRecord(row) || !Array.isArray(row.items)) {
    return EMPTY_LAW_FULLTEXT_RESULT;
  }
  const items = row.items
    .map(parseHit)
    .filter((hit): hit is LawFullTextHit => hit !== null);
  const total = Number(row.total_count);
  const nextCursor =
    typeof row.next_cursor === "string" && row.next_cursor.trim()
      ? row.next_cursor
      : null;
  return {
    items,
    totalCount: Number.isFinite(total) ? Math.max(total, items.length) : items.length,
    nextCursor,
    fuzzy: row.fuzzy === true,
  };
}

/**
 * Teilt den Server-Snippet an den Markern in normale und hervorgehobene
 * Abschnitte. Unpaarige Marker werden entfernt, damit kein Rohmarkup in der
 * Oberfläche erscheint.
 */
export function splitLawFullTextSnippet(
  snippet: string,
): LawFullTextSnippetPart[] {
  const value = snippet ?? "";
  const parts: LawFullTextSnippetPart[] = [];
  let index = 0;
  while (index < value.length) {
    const start = value.indexOf(LAW_FULLTEXT_SNIPPET_START, index);
    if (start < 0) {
      const rest = stripSnippetMarkers(value.slice(index));
      if (rest) parts.push({ text: rest, highlighted: false });
      break;
    }
    const before = stripSnippetMarkers(value.slice(index, start));
    if (before) parts.push({ text: before, highlighted: false });
    const contentStart = start + LAW_FULLTEXT_SNIPPET_START.length;
    const end = value.indexOf(LAW_FULLTEXT_SNIPPET_END, contentStart);
    if (end < 0) {
      const rest = stripSnippetMarkers(value.slice(contentStart));
      if (rest) parts.push({ text: rest, highlighted: false });
      break;
    }
    const highlighted = value.slice(contentStart, end);
    if (highlighted) parts.push({ text: highlighted, highlighted: true });
    index = end + LAW_FULLTEXT_SNIPPET_END.length;
  }
  return mergeAdjacentParts(parts);
}

function mergeAdjacentParts(
  parts: LawFullTextSnippetPart[],
): LawFullTextSnippetPart[] {
  const merged: LawFullTextSnippetPart[] = [];
  for (const part of parts) {
    if (!part.text) continue;
    const previous = merged[merged.length - 1];
    if (previous && previous.highlighted === part.highlighted) {
      previous.text += part.text;
    } else {
      merged.push({ ...part });
    }
  }
  return merged;
}

function stripSnippetMarkers(value: string): string {
  return value
    .split(LAW_FULLTEXT_SNIPPET_START)
    .join("")
    .split(LAW_FULLTEXT_SNIPPET_END)
    .join("");
}

/** Klartext-Snippet für Listen ohne Hervorhebung, z. B. die Befehlspalette. */
export function lawFullTextSnippetPlainText(snippet: string): string {
  return splitLawFullTextSnippet(snippet)
    .map((part) => part.text)
    .join("");
}

export function lawFullTextHitTitle(
  hit: Pick<LawFullTextHit, "label" | "heading">,
): string {
  return hit.heading ? `${hit.label} – ${hit.heading}` : hit.label;
}

export function lawFullTextActLabel(
  hit: Pick<LawFullTextHit, "actTitle" | "actShortTitle">,
): string {
  return hit.actShortTitle && hit.actShortTitle !== hit.actTitle
    ? `${hit.actTitle} (${hit.actShortTitle})`
    : hit.actTitle;
}

/** Direktsprung in dieselbe Fassung und dieselbe Norm. */
export function lawFullTextHitPath(
  hit: Pick<LawFullTextHit, "actId" | "versionId" | "canonicalKey">,
  query?: string,
): string {
  return lawTextPath(
    hit.actId,
    { versionId: hit.versionId, normKey: hit.canonicalKey },
    { searchQuery: query },
  );
}
