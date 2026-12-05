import type { Json } from "@/integrations/supabase/types";
import { hasControlCharacters } from "./logic";
import { LAW_LIST_PAGE_CAP } from "./limits";
import {
  MAX_LAW_PROCEEDING_PROVISION_LENGTH,
  lawProceedingRelationLabel,
} from "./proceedings";

export type LawChronologyKind = "proceeding" | "knowledge" | "event";
export type LawChronologyKindFilter = "all" | LawChronologyKind;

export interface LawChronologyFilters {
  kind: LawChronologyKindFilter;
  from: string;
  to: string;
  provision: string;
}

export interface LawChronologyLawRef {
  id: string;
  title: string;
  short_title: string;
}

export interface LawChronologyItem {
  kind: LawChronologyKind;
  id: string;
  event_at: string | null;
  event_date: string | null;
  knowledge_as_of: string | null;
  legal_as_of: string | null;
  recorded_at: string | null;
  legislature: number | null;
  relation_type: string | null;
  provision_reference: string | null;
  note: string | null;
  title: string;
  drucksache: string | null;
  vorgangs_id: string | null;
  vorgangstyp: string | null;
  source_url: string | null;
  question_id: string | null;
  event_type: string | null;
  answer_short: string | null;
  open?: boolean | null;
  law: LawChronologyLawRef;
}

export interface LawChronologyPage {
  items: LawChronologyItem[];
  total_count: number;
  next_cursor: Json | null;
  limit_cap: number;
}

export interface LawChronologyListResultRow {
  items: unknown;
  total_count: unknown;
  next_cursor: unknown;
  limit_cap: unknown;
}

export interface LawChronologyGroup {
  key: string;
  year: string;
  legislatures: number[];
  items: LawChronologyItem[];
}

export const LAW_CHRONOLOGY_KIND_PARAM = "chronik_art";
export const LAW_CHRONOLOGY_FROM_PARAM = "chronik_von";
export const LAW_CHRONOLOGY_TO_PARAM = "chronik_bis";
export const LAW_CHRONOLOGY_PROVISION_PARAM = "chronik_norm";

export const DEFAULT_LAW_CHRONOLOGY_PAGE_SIZE = 20;
export const MAX_LAW_CHRONOLOGY_PAGE_SIZE = LAW_LIST_PAGE_CAP;

export const emptyLawChronologyFilters: LawChronologyFilters = {
  kind: "all",
  from: "",
  to: "",
  provision: "",
};

export function normalizeLawChronologyKind(
  value?: string | null,
): LawChronologyKindFilter {
  return value === "proceeding" ||
    value === "knowledge" ||
    value === "event"
    ? value
    : "all";
}

/** Strenges ISO-Datum (YYYY-MM-DD); alles andere wird verworfen. */
export function normalizeLawChronologyDate(
  value?: string | null,
): string | null {
  const raw = (value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parsed = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10) === raw ? raw : null;
}

export function normalizeLawChronologyProvision(
  value?: string | null,
): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  if (
    Array.from(raw).length > MAX_LAW_PROCEEDING_PROVISION_LENGTH ||
    hasControlCharacters(raw)
  ) {
    return "";
  }
  return raw;
}

/**
 * Liest den teilbaren Chronikzustand aus der URL. Ungültige Arten, Daten und
 * Zeiträume werden verworfen, statt still auf einen falschen Zeitraum zu
 * zeigen. Das Erfassungsdatum ist bewusst kein Filterkriterium.
 */
export function readLawChronologyFilters(
  params: Pick<URLSearchParams, "get">,
): LawChronologyFilters {
  let from = normalizeLawChronologyDate(params.get(LAW_CHRONOLOGY_FROM_PARAM));
  let to = normalizeLawChronologyDate(params.get(LAW_CHRONOLOGY_TO_PARAM));
  if (from && to && from > to) {
    from = null;
    to = null;
  }
  return {
    kind: normalizeLawChronologyKind(params.get(LAW_CHRONOLOGY_KIND_PARAM)),
    from: from ?? "",
    to: to ?? "",
    provision: normalizeLawChronologyProvision(
      params.get(LAW_CHRONOLOGY_PROVISION_PARAM),
    ),
  };
}

export function hasLawChronologyFilters(
  filters: LawChronologyFilters,
): boolean {
  return (
    filters.kind !== "all" ||
    filters.from !== "" ||
    filters.to !== "" ||
    filters.provision !== ""
  );
}

export function lawChronologyKindLabel(
  kind: LawChronologyKind | LawChronologyKindFilter,
): string {
  switch (kind) {
    case "proceeding":
      return "Öffentlicher Vorgang";
    case "knowledge":
      return "Internes Wissen";
    case "event":
      return "Wissensereignis";
    default:
      return "Alle Informationsarten";
  }
}

export function lawChronologyKnowledgeStateLabel(
  open?: boolean | null,
): string {
  if (open === true) return "Offene Wissensfrage – noch keine Antwort";
  if (open === false) return "Beantwortetes Wissen";
  return "Internes Wissen";
}

export function lawChronologyEventLabel(
  eventType: string | null | undefined,
): string {
  switch (eventType) {
    case "verified":
      return "Wissensstand als geprüft markiert";
    case "review_requested":
      return "Prüfung des Wissensstands angefordert";
    case "law_link_created":
      return "Gesetzesbezug angelegt";
    case "law_link_updated":
      return "Gesetzesbezug geändert";
    case "question_archived":
      return "Wissenseintrag archiviert";
    default:
      return "Wissensereignis";
  }
}

export function lawChronologyRelationLabel(
  relationType: string | null | undefined,
): string {
  return lawProceedingRelationLabel(relationType);
}

export function lawChronologyQuestionPath(
  questionId: string | null | undefined,
): string | null {
  return questionId ? `/wissen?frage=${encodeURIComponent(questionId)}` : null;
}

/**
 * Gruppiert die bereits chronologisch sortierten Einträge nach Jahren.
 * Wahlperioden erscheinen nur, wenn sie ausdrücklich an PARLIS-Vorgängen
 * stehen; interne Einträge erzeugen nie eine Wahlperiode aus ihrem Datum.
 */
export function groupLawChronology(
  items: readonly LawChronologyItem[],
): LawChronologyGroup[] {
  const groups: LawChronologyGroup[] = [];
  const byYear = new Map<string, LawChronologyGroup>();
  for (const item of items) {
    const year = item.event_date?.slice(0, 4) || "Ohne Datum";
    let group = byYear.get(year);
    if (!group) {
      group = { key: year, year, legislatures: [], items: [] };
      byYear.set(year, group);
      groups.push(group);
    }
    group.items.push(item);
    if (
      item.kind === "proceeding" &&
      item.legislature !== null &&
      !group.legislatures.includes(item.legislature)
    ) {
      group.legislatures.push(item.legislature);
    }
  }
  for (const group of groups) {
    group.legislatures.sort((left, right) => right - left);
  }
  return groups;
}

export function clampLawChronologyPageSize(value?: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LAW_CHRONOLOGY_PAGE_SIZE;
  return Math.min(
    MAX_LAW_CHRONOLOGY_PAGE_SIZE,
    Math.max(1, Math.trunc(value!)),
  );
}
