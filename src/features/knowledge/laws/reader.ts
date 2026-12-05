import {
  lawCompletenessLabel,
  lawVerificationLabel,
  lawVersionKindLabel,
  lawVersionStatusLabel,
} from "../lawLabels";
import type { Json } from "@/integrations/supabase/types";
import { hasControlCharacters } from "./logic";
import {
  LAW_DETAIL_TAB_PARAM,
  type LawDetailTab,
} from "./proceedings";
import type {
  LegalAct,
  LegalActVersion,
  LegalActVersionDocument,
  LegalActVersionSummary,
  LegalProvisionVersion,
} from "./types";

export const LAW_TEXT_TAB: LawDetailTab = "gesetzestext";
export const LAW_TEXT_VERSION_PARAM = "fassung";
export const LAW_TEXT_NORM_PARAM = "norm";
export const LAW_TEXT_CUTOFF_PARAM = "stichtag";
export const LAW_TEXT_SEARCH_PARAM = "suche";
/** Linke Fassung eines direkt verlinkten Fassungsvergleichs. */
export const LAW_TEXT_COMPARE_PARAM = "vergleich";
export const MAX_LAW_TEXT_NORM_KEY_LENGTH = 220;
export const MAX_LAW_TEXT_SEARCH_LENGTH = 120;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NORM_KEY_PATTERN = /^[a-z0-9][a-z0-9._/-]*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface LawTextUrlState {
  versionId: string | null;
  normKey: string | null;
  /** Suchbegriff aus einer geöffneten Fundstelle; leer ohne Trefferbezug. */
  searchQuery: string;
}

export interface LawTextSelection {
  versionId: string | null;
  normKey: string | null;
}

export type LegalProvisionParagraph = {
  label: string;
  text: string;
  heading?: string | null;
};

export interface LawTextTreeNode {
  provision: LegalProvisionVersion;
  children: LawTextTreeNode[];
}

export type LawTextSearchField =
  | "Bezeichnung"
  | "Überschrift"
  | "Wortlaut"
  | "Absatz";

export interface LawTextSearchMatch {
  provision: LegalProvisionVersion;
  field: LawTextSearchField;
  snippet: string;
}

export function normalizeLawTextVersionId(
  value?: string | null,
): string | null {
  const normalized = (value ?? "").trim();
  return UUID_PATTERN.test(normalized) ? normalized : null;
}

export function normalizeLawTextNormKey(value?: string | null): string | null {
  const normalized = (value ?? "").trim();
  if (!normalized) return null;
  if (
    Array.from(normalized).length > MAX_LAW_TEXT_NORM_KEY_LENGTH ||
    hasControlCharacters(normalized) ||
    !NORM_KEY_PATTERN.test(normalized)
  ) {
    return null;
  }
  return normalized;
}

/**
 * Begrenzt den Suchbegriff aus einer Fundstelle wie die Eingabe im Reader.
 * Steuerzeichen werden zu Leerzeichen, damit kein Rohwert in die Suche läuft.
 */
export function normalizeLawTextSearch(value?: string | null): string {
  return Array.from(value ?? "", (character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || code === 127 ? " " : character;
  })
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LAW_TEXT_SEARCH_LENGTH);
}

const PARAGRAPH_ANCHOR_PATTERN = /^law-abs-[A-Za-z0-9._~-]{1,400}$/;

/** Liest einen Absatz-Anker wie „#law-abs-2“ aus dem URL-Fragment. */
export function lawTextParagraphAnchor(value?: string | null): string | null {
  const normalized = (value ?? "").trim().replace(/^#/, "");
  return PARAGRAPH_ANCHOR_PATTERN.test(normalized) ? normalized : null;
}

/** Liest die optionalen Reader-Parameter aus der URL. */
export function readLawTextUrl(
  params: Pick<URLSearchParams, "get">,
): LawTextUrlState {
  return {
    versionId: normalizeLawTextVersionId(
      params.get(LAW_TEXT_VERSION_PARAM),
    ),
    normKey: normalizeLawTextNormKey(params.get(LAW_TEXT_NORM_PARAM)),
    searchQuery: normalizeLawTextSearch(params.get(LAW_TEXT_SEARCH_PARAM)),
  };
}

export function normalizeLawTextDate(value?: string | null): string | null {
  const normalized = (value ?? "").trim();
  if (!DATE_PATTERN.test(normalized)) return null;
  const date = new Date(`${normalized}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === normalized
    ? normalized
    : null;
}

export function readLawTextCutoffDate(
  params: Pick<URLSearchParams, "get">,
): string | null {
  return normalizeLawTextDate(params.get(LAW_TEXT_CUTOFF_PARAM));
}

/** Setzt oder entfernt den Stichtag, ohne die übrige URL zu verändern. */
export function withLawTextCutoffDate(
  params: URLSearchParams,
  value: string | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  const normalized = normalizeLawTextDate(value);
  if (normalized) next.set(LAW_TEXT_CUTOFF_PARAM, normalized);
  else next.delete(LAW_TEXT_CUTOFF_PARAM);
  return next;
}

/** Liest die linke Fassung eines Fassungsvergleichs aus der URL. */
export function readLawTextComparisonVersionId(
  params: Pick<URLSearchParams, "get">,
): string | null {
  return normalizeLawTextVersionId(params.get(LAW_TEXT_COMPARE_PARAM));
}

/** Setzt oder entfernt die linke Fassung eines URL-Fassungsvergleichs. */
export function withLawTextComparison(
  params: URLSearchParams,
  leftVersionId: string | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  const normalized = normalizeLawTextVersionId(leftVersionId);
  if (normalized) next.set(LAW_TEXT_COMPARE_PARAM, normalized);
  else next.delete(LAW_TEXT_COMPARE_PARAM);
  return next;
}

/**
 * Setzt Reiter, Fassung und Norm, ohne fremde Parameter zu verlieren. Eine
 * ausdrücklich leere Auswahl entfernt den jeweiligen Parameter.
 */
export function withLawTextUrlParams(
  params: URLSearchParams,
  selection: LawTextSelection,
): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set(LAW_DETAIL_TAB_PARAM, LAW_TEXT_TAB);
  if (selection.versionId) {
    next.set(LAW_TEXT_VERSION_PARAM, selection.versionId);
  } else {
    next.delete(LAW_TEXT_VERSION_PARAM);
  }
  if (selection.normKey) {
    next.set(LAW_TEXT_NORM_PARAM, selection.normKey);
  } else {
    next.delete(LAW_TEXT_NORM_PARAM);
  }
  return next;
}

/**
 * Direkt teilbarer Pfad auf Gesetz, Fassung, optional eine Norm und den
 * Suchbegriff, aus dem der Treffer geöffnet wurde.
 */
export function lawTextPath(
  lawId: string,
  selection: LawTextSelection,
  options: {
    searchQuery?: string;
    comparisonVersionId?: string | null;
  } = {},
): string {
  let params = withLawTextUrlParams(new URLSearchParams(), selection);
  const searchQuery = normalizeLawTextSearch(options.searchQuery);
  if (searchQuery) params.set(LAW_TEXT_SEARCH_PARAM, searchQuery);
  if (options.comparisonVersionId) {
    params = withLawTextComparison(params, options.comparisonVersionId);
  }
  return `/wissen/gesetze/${encodeURIComponent(lawId)}?${params.toString()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Der Read-RPC liefert ein vertrauenswürdiges JSON-Objekt. Die Grenze wird
 * trotzdem geprüft, weil ein fehlendes oder verändertes Ergebnis sonst als
 * scheinbare Gesetzesfassung gerendert würde.
 */
export function parseLegalActVersionDocument(
  value: unknown,
): LegalActVersionDocument | null {
  if (!isRecord(value)) return null;
  if (
    !isRecord(value.act) ||
    !isRecord(value.version) ||
    !Array.isArray(value.provisions)
  ) {
    return null;
  }
  const act = value.act;
  const version = value.version;
  if (
    typeof act.id !== "string" ||
    typeof act.title !== "string" ||
    typeof version.id !== "string" ||
    typeof version.act_id !== "string" ||
    typeof version.version_kind !== "string" ||
    typeof version.version_label !== "string" ||
    typeof version.status !== "string" ||
    typeof version.completeness !== "string" ||
    typeof version.verification_status !== "string" ||
    typeof version.valid_from !== "string" ||
    typeof version.is_published !== "boolean"
  ) {
    return null;
  }

  const provisions = value.provisions.filter(
    (provision): provision is Record<string, unknown> =>
      isRecord(provision) &&
      typeof provision.id === "string" &&
      typeof provision.provision_id === "string" &&
      typeof provision.canonical_key === "string" &&
      typeof provision.label === "string" &&
      typeof provision.text_content === "string",
  );

  return {
    act: act as unknown as LegalAct,
    version: version as unknown as LegalActVersion,
    is_complete: value.is_complete === true,
    completeness_notice:
      typeof value.completeness_notice === "string"
        ? value.completeness_notice
        : null,
    provisions: provisions as unknown as LegalProvisionVersion[],
  };
}

export function parseLegalProvisionParagraphs(
  value: Json,
): LegalProvisionParagraph[] {
  if (!Array.isArray(value)) return [];
  const items = value as unknown[];
  return items
    .filter(
      (paragraph): paragraph is Record<string, unknown> =>
        isRecord(paragraph) &&
        (typeof paragraph.label === "string" ||
          typeof paragraph.text === "string"),
    )
    .map((paragraph) => ({
      label: typeof paragraph.label === "string" ? paragraph.label : "",
      text: typeof paragraph.text === "string" ? paragraph.text : "",
      heading:
        typeof paragraph.heading === "string" ? paragraph.heading : null,
    }))
    .filter((paragraph) => paragraph.label.trim() || paragraph.text.trim());
}

function compareProvisions(
  left: LegalProvisionVersion,
  right: LegalProvisionVersion,
): number {
  if (left.sort_order !== right.sort_order) {
    return left.sort_order - right.sort_order;
  }
  const label = left.label.localeCompare(right.label, "de-DE", {
    numeric: true,
    sensitivity: "base",
  });
  return label !== 0 ? label : left.id.localeCompare(right.id);
}

function sortTree(nodes: LawTextTreeNode[]): void {
  nodes.sort((left, right) => compareProvisions(left.provision, right.provision));
  for (const node of nodes) sortTree(node.children);
}

/**
 * Baut aus der flachen, serverseitig geordneten Fassung den sichtbaren
 * Normbaum. Eine fehlende Elternnorm wird als Wurzel behandelt, statt den
 * Wortlaut zu verstecken.
 */
export function buildLawTextTree(
  provisions: readonly LegalProvisionVersion[],
): LawTextTreeNode[] {
  const nodes = new Map<string, LawTextTreeNode>();
  for (const provision of provisions) {
    nodes.set(provision.provision_id, { provision, children: [] });
  }
  const roots: LawTextTreeNode[] = [];
  for (const node of nodes.values()) {
    const parentId = node.provision.parent_provision_id;
    const parent = parentId ? nodes.get(parentId) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  sortTree(roots);
  return roots;
}

export function flattenLawTextTree(
  nodes: readonly LawTextTreeNode[],
): LegalProvisionVersion[] {
  const provisions: LegalProvisionVersion[] = [];
  const visit = (items: readonly LawTextTreeNode[]) => {
    for (const item of items) {
      provisions.push(item.provision);
      visit(item.children);
    }
  };
  visit(nodes);
  return provisions;
}

export function findLawTextProvision(
  provisions: readonly LegalProvisionVersion[],
  normKey: string | null | undefined,
): LegalProvisionVersion | null {
  if (!normKey) return null;
  return (
    provisions.find((provision) => provision.canonical_key === normKey) ??
    provisions.find((provision) => provision.id === normKey) ??
    null
  );
}

function hasVisibleText(provision: LegalProvisionVersion): boolean {
  return Boolean(
    provision.text_content?.trim() ||
      parseLegalProvisionParagraphs(provision.paragraphs).some(
        (paragraph) => paragraph.text.trim(),
      ),
  );
}

/** Bevorzugt die erste Norm mit Wortlaut, damit der Reader nicht leer startet. */
export function defaultLawTextProvision(
  nodes: readonly LawTextTreeNode[],
): LegalProvisionVersion | null {
  const all = flattenLawTextTree(nodes);
  return all.find(hasVisibleText) ?? all[0] ?? null;
}

export function lawTextProvisionTitle(
  provision: Pick<LegalProvisionVersion, "label" | "heading">,
): string {
  return provision.heading
    ? `${provision.label} – ${provision.heading}`
    : provision.label;
}

function normalizedSearchText(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLocaleLowerCase("de-DE");
}

export function lawTextSnippet(
  value: string,
  query: string,
  maximum = 150,
): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return "";
  const index = normalizedSearchText(text).indexOf(
    normalizedSearchText(query),
  );
  if (index < 0 || text.length <= maximum) return text.slice(0, maximum);
  const start = Math.max(0, index - Math.floor(maximum / 3));
  const end = Math.min(text.length, start + maximum);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${
    end < text.length ? "…" : ""
  }`;
}

/**
 * Durchsucht die bereits geladene Fassung im Browser. Treffer bleiben in der
 * Reihenfolge des Gesetzes; die Suche verändert weder Fassung noch Auswahl.
 */
export function searchLawTextProvisions(
  provisions: readonly LegalProvisionVersion[],
  query: string,
  limit = 50,
): LawTextSearchMatch[] {
  const normalized = normalizedSearchText(query);
  if (!normalized) return [];
  const matches: LawTextSearchMatch[] = [];
  for (const provision of provisions) {
    const fields: Array<[LawTextSearchField, string]> = [
      ["Bezeichnung", provision.label],
      ["Überschrift", provision.heading ?? ""],
      ["Wortlaut", provision.text_content],
    ];
    let match: LawTextSearchMatch | null = null;
    for (const [field, value] of fields) {
      if (value && normalizedSearchText(value).includes(normalized)) {
        match = {
          provision,
          field,
          snippet: lawTextSnippet(value, query),
        };
        break;
      }
    }
    if (!match) {
      const paragraph = parseLegalProvisionParagraphs(
        provision.paragraphs,
      ).find((item) =>
        normalizedSearchText(`${item.label} ${item.text}`).includes(normalized),
      );
      if (paragraph) {
        match = {
          provision,
          field: "Absatz",
          snippet: lawTextSnippet(
            `${paragraph.label} ${paragraph.text}`.trim(),
            query,
          ),
        };
      }
    }
    if (match) {
      matches.push(match);
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

/**
 * Die Normarten stammen als englische Schlüssel aus dem Importvertrag. In der
 * Oberfläche erscheinen ausschließlich deutsche Bezeichnungen.
 */
export function legalProvisionTypeLabel(value: string): string {
  switch (value) {
    case "part":
      return "Teil";
    case "chapter":
      return "Kapitel";
    case "section":
      return "Abschnitt";
    case "subsection":
      return "Unterabschnitt";
    case "title":
      return "Titel";
    case "article":
      return "Artikel";
    case "paragraph":
      return "Paragraph";
    case "sentence":
      return "Satz";
    case "heading":
      return "Überschrift";
    case "annex":
      return "Anlage";
    case "preamble":
      return "Präambel";
    case "other":
      return "Sonstige Norm";
    default:
      return "Norm";
  }
}

/**
 * Die Anzeige kommt aus dem gemeinsamen Fachmodul; die Namen bleiben als
 * Reader-API erhalten, damit Aufrufer und Tests nicht zwischen zwei Quellen
 * wählen müssen.
 */
export const legalVersionKindLabel = lawVersionKindLabel;
export const legalVersionStatusLabel = lawVersionStatusLabel;
export const legalCompletenessLabel = lawCompletenessLabel;
export const legalVerificationLabel = lawVerificationLabel;

export function legalDateLabel(value: string | null | undefined): string {
  if (!value) return "nicht hinterlegt";
  const parsed = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

export function legalVersionPeriodLabel(
  version: Pick<LegalActVersionSummary, "valid_from" | "valid_to">,
): string {
  return version.valid_to
    ? `${legalDateLabel(version.valid_from)} bis ${legalDateLabel(version.valid_to)}`
    : `ab ${legalDateLabel(version.valid_from)}, unbefristet`;
}

export function legalVersionOptionLabel(
  version: Pick<
    LegalActVersionSummary,
    "version_label" | "valid_from" | "valid_to" | "status"
  >,
): string {
  return `${version.version_label} · ${legalVersionPeriodLabel(version)} · ${legalVersionStatusLabel(version.status)}`;
}

export function isLawTextVersionCurrent(
  version: Pick<
    LegalActVersionSummary,
    "valid_from" | "valid_to" | "status" | "is_published"
  >,
  today = new Date().toISOString().slice(0, 10),
): boolean {
  return (
    version.is_published &&
    version.status === "in_force" &&
    version.valid_from <= today &&
    (!version.valid_to || version.valid_to > today)
  );
}

/**
 * Ersatzweise verfügbar: veröffentlicht, aber weder ein Entwurf noch eine
 * erst zukünftig geltende Fassung. Aufgehobene und unbekannte Fassungen
 * bleiben als Ersatz lesbar, solange keine heute geltende vorhanden ist.
 */
export function isLawTextVersionAvailable(
  version: Pick<
    LegalActVersionSummary,
    "status" | "is_published" | "valid_from"
  >,
  today = new Date().toISOString().slice(0, 10),
): boolean {
  return (
    version.is_published &&
    version.status !== "draft" &&
    version.status !== "future" &&
    version.valid_from <= today
  );
}

/**
 * Wählt für einen Stichtag die veröffentlichte Fassung, deren
 * Gültigkeitsintervall den Tag enthält. Es wird keine Fassung aus einer
 * anderen Periode zusammengesetzt.
 */
export function lawTextVersionAtDate(
  versions: readonly LegalActVersionSummary[],
  date: string | null | undefined,
): LegalActVersionSummary | null {
  const cutoff = normalizeLawTextDate(date);
  if (!cutoff) return null;
  const kindOrder: Record<string, number> = {
    consolidated: 0,
    official_promulgation: 1,
    parliamentary_draft: 2,
  };
  return (
    versions
      .filter(
        (version) =>
          version.is_published &&
          version.status !== "draft" &&
          version.valid_from <= cutoff &&
          (!version.valid_to || version.valid_to > cutoff),
      )
      .slice()
      .sort(
        (left, right) =>
          right.valid_from.localeCompare(left.valid_from) ||
          (kindOrder[left.version_kind] ?? 9) -
            (kindOrder[right.version_kind] ?? 9) ||
          left.id.localeCompare(right.id),
      )[0] ?? null
  );
}

/**
 * Fassungen, die bereits verkündet sind, aber erst nach dem heutigen Tag
 * gelten. Ohne Verkündungsdatum wird nichts als „verkündet“ ausgegeben.
 */
export function promulgatedFutureVersions(
  versions: readonly LegalActVersionSummary[],
  today = new Date().toISOString().slice(0, 10),
): LegalActVersionSummary[] {
  return versions
    .filter(
      (version) =>
        version.is_published &&
        version.status !== "repealed" &&
        Boolean(version.promulgated_on) &&
        version.promulgated_on! <= today &&
        version.valid_from > today,
    )
    .slice()
    .sort(
      (left, right) =>
        left.valid_from.localeCompare(right.valid_from) ||
        left.id.localeCompare(right.id),
    );
}

/** Wählt ohne URL-Fassung die heute geltende, sonst die jüngste Fassung. */
export function defaultLawTextVersion(
  versions: readonly LegalActVersionSummary[],
  today = new Date().toISOString().slice(0, 10),
): LegalActVersionSummary | null {
  const available = versions
    .filter((version) => isLawTextVersionAvailable(version, today))
    .slice()
    .sort(
      (left, right) =>
        right.valid_from.localeCompare(left.valid_from) ||
        left.id.localeCompare(right.id),
    );
  return (
    available.find((version) => isLawTextVersionCurrent(version, today)) ??
    available[0] ??
    null
  );
}
