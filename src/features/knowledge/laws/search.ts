import { lawTextPath } from "./reader";

export const LEGAL_SEARCH_MIN_QUERY = 2;
export const LEGAL_SEARCH_MAX_QUERY = 100;
export const LEGAL_SEARCH_SUGGESTION_LIMIT = 8;
export const LEGAL_SEARCH_HISTORY_LIMIT = 8;
export const LEGAL_SEARCH_HISTORY_QUERY_LENGTH = 120;

export type LegalNormKind = "paragraph" | "article";

export interface LegalNormQuery {
  kind: LegalNormKind;
  number: string;
  absatz: string | null;
  actQuery: string;
  label: string;
}

/**
 * Dieselben Muster wie public.legal_search_parse_norm: eine ausdrückliche
 * Normangabe ist etwas anderes als ein freier Suchbegriff und darf die
 * Wortlautsuche nicht verdrängen. Die Erkennung ist rein lokal, damit die
 * Oberfläche ohne Serveraufruf entscheiden kann, ob sie Normtreffer zeigt.
 */
const PARAGRAPH_PATTERN =
  /^(?:§+|par\.?|paragraph)\s*([0-9]{1,4}[a-z]?)\s*(?:abs(?:atz|\.)?\s*([0-9]{1,3}[a-z]?))?\s*(.*)$/i;
const ARTICLE_PATTERN =
  /^(?:art(?:ikel|\.)?)\s*([0-9]{1,4}[a-z]?)\s*(?:abs(?:atz|\.)?\s*([0-9]{1,3}[a-z]?))?\s*(.*)$/i;

/** Entfernt Steuerzeichen und mehrfache Leerzeichen; begrenzt die Länge. */
export function normalizeLegalSearchQuery(value: string): string {
  return Array.from(value ?? "", (character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || code === 127 ? " " : character;
  })
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LEGAL_SEARCH_MAX_QUERY);
}

function cleanActQuery(value: string): string {
  return value
    .replace(/^[([\]]\s*/, "")
    .replace(/\s*[)\]]$/, "")
    .replace(/^(?:des|der|dem|den|im|in)\s+/i, "")
    .replace(/^[\s.,;:]+|[\s.,;:]+$/g, "");
}

/** Zerlegt „§ 90 SchG“, „Art. 12 GG“ und „§ 7 Abs. 2“. */
export function parseLegalNormQuery(value: string): LegalNormQuery | null {
  const query = normalizeLegalSearchQuery(value);
  if (!query) return null;
  const match = PARAGRAPH_PATTERN.exec(query);
  const article = match ? null : ARTICLE_PATTERN.exec(query);
  const parts = match ?? article;
  if (!parts) return null;
  const kind: LegalNormKind = match ? "paragraph" : "article";
  const number = (parts[1] ?? "").toLowerCase();
  if (!number) return null;
  return {
    kind,
    number,
    absatz: parts[2] ? parts[2].toLowerCase() : null,
    actQuery: cleanActQuery(parts[3] ?? ""),
    label: `${kind === "article" ? "Art." : "§"} ${number}`,
  };
}

/** Anzeige der eingegebenen Norm, inklusive Absatz und Gesetzesangabe. */
export function legalNormQueryLabel(norm: LegalNormQuery): string {
  const absatz = norm.absatz ? ` Abs. ${norm.absatz}` : "";
  const act = norm.actQuery ? ` ${norm.actQuery}` : "";
  return `${norm.label}${absatz}${act}`;
}

export type LegalSearchSuggestionKind = "act" | "norm" | "term";

export interface LegalSearchSuggestion {
  kind: LegalSearchSuggestionKind;
  label: string;
  detail: string;
  query: string;
  score: number;
  actId: string | null;
  actTitle: string | null;
  actShortTitle: string | null;
  versionId: string | null;
  versionLabel: string | null;
  versionStatus: string;
  provisionId: string | null;
  canonicalKey: string | null;
  absatz: string | null;
  absatzAvailable: boolean;
}

export interface LegalNormHit {
  label: string;
  heading: string | null;
  detail: string;
  query: string;
  score: number;
  actId: string;
  actTitle: string;
  actShortTitle: string;
  actAbbreviation: string | null;
  versionId: string;
  versionLabel: string;
  versionStatus: string;
  validFrom: string;
  validTo: string | null;
  provisionId: string;
  canonicalKey: string;
  absatz: string | null;
  absatzAvailable: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function rows(value: unknown): Record<string, unknown>[] {
  const source = isRecord(value) && Array.isArray(value.items) ? value.items : value;
  if (!Array.isArray(source)) return [];
  return source.filter(isRecord);
}

/**
 * Liest die Vorschlagsantwort der RPC. Unbekannte Arten und unvollständige
 * Einträge werden verworfen, statt als scheinbare Treffer zu erscheinen.
 */
export function parseLegalSearchSuggestions(
  value: unknown,
): LegalSearchSuggestion[] {
  const items: LegalSearchSuggestion[] = [];
  for (const row of rows(value)) {
    const kind = row.kind;
    if (kind !== "act" && kind !== "norm" && kind !== "term") continue;
    const label = text(row.label);
    if (!label) continue;
    const score = Number(row.score);
    items.push({
      kind,
      label,
      detail: text(row.detail) ?? "",
      query: text(row.query) ?? label,
      score: Number.isFinite(score) ? score : 0,
      actId: text(row.act_id),
      actTitle: text(row.act_title),
      actShortTitle: text(row.act_short_title),
      versionId: text(row.version_id),
      versionLabel: text(row.version_label),
      versionStatus: text(row.version_status) ?? "",
      provisionId: text(row.provision_id),
      canonicalKey: text(row.canonical_key),
      absatz: text(row.absatz),
      absatzAvailable: row.absatz_available === true,
    });
  }
  return items.slice(0, 20);
}

/** Liest die Direkttreffer einer Normangabe; ohne gültige IDs entfällt der Eintrag. */
export function parseLegalNormHits(value: unknown): LegalNormHit[] {
  const items: LegalNormHit[] = [];
  for (const row of rows(value)) {
    if (row.kind !== undefined && row.kind !== "norm") continue;
    const actId = text(row.act_id);
    const versionId = text(row.version_id);
    const provisionId = text(row.provision_id);
    const canonicalKey = text(row.canonical_key);
    const label = text(row.label);
    if (!actId || !versionId || !provisionId || !canonicalKey || !label) {
      continue;
    }
    const score = Number(row.score);
    items.push({
      label,
      heading: text(row.heading),
      detail: text(row.detail) ?? "",
      query: text(row.query) ?? label,
      score: Number.isFinite(score) ? score : 0,
      actId,
      actTitle: text(row.act_title) ?? "",
      actShortTitle: text(row.act_short_title) ?? "",
      actAbbreviation: text(row.act_abbreviation),
      versionId,
      versionLabel: text(row.version_label) ?? "",
      versionStatus: text(row.version_status) ?? "",
      validFrom: text(row.valid_from) ?? "",
      validTo: text(row.valid_to),
      provisionId,
      canonicalKey,
      absatz: text(row.absatz),
      absatzAvailable: row.absatz_available === true,
    });
  }
  return items.slice(0, 25);
}

/** Anzeige eines Normtreffers inklusive Absatz, z. B. „§ 90 Abs. 2“. */
export function legalNormHitLabel(hit: LegalNormHit): string {
  const base = hit.heading ? `${hit.label} – ${hit.heading}` : hit.label;
  return hit.absatz ? `${base} · Abs. ${hit.absatz}` : base;
}

/** Direktsprung in die gefundene Fassung und Norm des Readers. */
export function legalNormHitPath(hit: LegalNormHit): string {
  return lawTextPath(hit.actId, {
    versionId: hit.versionId,
    normKey: hit.canonicalKey,
  });
}

/** Ein Vorschlag ist nur dann ein Direktsprung, wenn alle Reader-Daten vorliegen. */
export function legalSearchSuggestionPath(
  suggestion: LegalSearchSuggestion,
): string | null {
  if (
    suggestion.kind !== "norm" ||
    !suggestion.actId ||
    !suggestion.versionId ||
    !suggestion.canonicalKey
  ) {
    return null;
  }
  return lawTextPath(suggestion.actId, {
    versionId: suggestion.versionId,
    normKey: suggestion.canonicalKey,
  });
}

export interface LegalSearchHistoryEntry {
  id: string;
  query: string;
  kind: "suche" | "norm";
  resultCount: number;
  useCount: number;
  lastUsedAt: string;
}

/** Liest die persönliche Suchhistorie; fremde oder unvollständige Zeilen entfallen. */
export function parseLegalSearchHistory(
  value: unknown,
): LegalSearchHistoryEntry[] {
  const items: LegalSearchHistoryEntry[] = [];
  for (const row of rows(value)) {
    const id = text(row.id);
    const query = text(row.query);
    if (!id || !query) continue;
    const resultCount = Number(row.result_count);
    const useCount = Number(row.use_count);
    items.push({
      id,
      query,
      kind: row.kind === "norm" ? "norm" : "suche",
      resultCount: Number.isFinite(resultCount) ? resultCount : 0,
      useCount: Number.isFinite(useCount) ? useCount : 1,
      lastUsedAt: text(row.last_used_at) ?? "",
    });
  }
  return items.slice(0, 20);
}

/**
 * Der Verlauf ist eine erneut ausführbare Anfrage: dieselbe Normalisierung
 * wie beim Speichern verhindert doppelte Einträge mit anderer Schreibweise.
 */
export function legalSearchHistoryKey(query: string): string {
  return normalizeLegalSearchQuery(query)
    .toLocaleLowerCase("de-DE")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Nächster Eintrag in einer Liste; -1 bedeutet „nichts ausgewählt“. */
export function stepLegalSearchIndex(
  current: number,
  delta: number,
  count: number,
): number {
  if (count <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : count - 1;
  return (current + delta + count) % count;
}
