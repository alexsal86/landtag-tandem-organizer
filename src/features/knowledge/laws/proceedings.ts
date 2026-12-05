import type { Database, Json } from "@/integrations/supabase/types";
import {
  LAW_LIST_PAGE_CAP,
  LAW_PROCEEDING_HISTORY_CAP,
  LAW_PROCEEDING_TARGET_CAP,
  LAW_PROCEEDING_TARGET_CHUNK_SIZE as LAW_PROCEEDING_TARGET_CHUNK_LIMIT,
} from "./limits";
import type { Proceeding } from "@/features/parlis/documents";
import { hasControlCharacters } from "./logic";

/**
 * Mandantenbezogene Zuordnung eines PARLIS-Vorgangs zu einem zentralen
 * Rechtsakt. Es gibt keine lokale Gesetzeskopie mehr.
 */
export interface LawProceeding {
  id: string;
  tenant_id: string;
  legal_act_id: string;
  legislature: number;
  vorgangs_id: string;
  relation_type: string;
  provision_reference: string | null;
  note: string | null;
  revision: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LawProceedingEvent {
  id: string;
  tenant_id: string;
  link_id: string;
  legal_act_id: string;
  legislature: number;
  vorgangs_id: string;
  relation_type: string;
  event_type: string;
  revision: number;
  actor_id: string | null;
  snapshot: Record<string, unknown>;
  created_at: string;
}
export type ParlisProceeding =
  Database["public"]["Tables"]["parlis_proceedings"]["Row"];

/**
 * Fachliche Einordnung der Zuordnung. Sie beschreibt nicht den amtlichen
 * Verfahrensstatus des Vorgangs; dieser bleibt ausschließlich in den
 * PARLIS-Originaldaten.
 */
export type LawProceedingRelationType =
  | "gesetzentwurf"
  | "aenderungsantrag"
  | "parlamentarische_anfrage"
  | "antrag"
  | "stellungnahme"
  | "umsetzung_evaluation"
  | "sonstiger_bezug";

export interface LawProceedingRelation {
  value: LawProceedingRelationType;
  label: string;
  description: string;
}

export const LAW_PROCEEDING_RELATIONS: readonly LawProceedingRelation[] = [
  {
    value: "gesetzentwurf",
    label: "Gesetzentwurf",
    description: "Der Vorgang enthält oder begleitet einen Gesetzentwurf.",
  },
  {
    value: "aenderungsantrag",
    label: "Änderungsantrag",
    description: "Der Vorgang beantragt eine Änderung am Gesetz.",
  },
  {
    value: "parlamentarische_anfrage",
    label: "Parlamentarische Anfrage",
    description: "Der Vorgang fragt Sachverhalte zum Gesetz ab.",
  },
  {
    value: "antrag",
    label: "Antrag",
    description: "Der Vorgang beantragt einen Beschluss mit Gesetzesbezug.",
  },
  {
    value: "stellungnahme",
    label: "Stellungnahme",
    description: "Der Vorgang nimmt zum Gesetz oder Entwurf Stellung.",
  },
  {
    value: "umsetzung_evaluation",
    label: "Umsetzung und Evaluation",
    description: "Der Vorgang begleitet Umsetzung oder Evaluation des Gesetzes.",
  },
  {
    value: "sonstiger_bezug",
    label: "Sonstiger Bezug",
    description: "Ein fachlicher Bezug, der in keine der übrigen Kategorien fällt.",
  },
] as const;

const RELATION_VALUES = new Set<string>(
  LAW_PROCEEDING_RELATIONS.map((relation) => relation.value),
);

export const MAX_LAW_PROCEEDINGS = LAW_PROCEEDING_TARGET_CAP;
export const MAX_LAW_PROCEEDING_HISTORY = LAW_PROCEEDING_HISTORY_CAP;
export const DEFAULT_LAW_PROCEEDING_PAGE_SIZE = 20;
export const MAX_LAW_PROCEEDING_PAGE_SIZE = LAW_LIST_PAGE_CAP;
export const MAX_LAW_PROCEEDING_LEGISLATURE = 999;

export type LawDetailTab =
  | "fachwissen"
  | "gesetzestext"
  | "vorgaenge"
  | "chronik";

/** URL-Parameter der Gesetzesakte; alle drei sind teilbar und kombinierbar. */
export const LAW_DETAIL_TAB_PARAM = "reiter";
export const LAW_PROCEEDING_LEGISLATURE_PARAM = "wahlperiode";
export const LAW_PROCEEDING_RELATION_PARAM = "beziehung";

export function normalizeLawDetailTab(
  value?: string | null,
): LawDetailTab {
  if (value === "gesetzestext") return "gesetzestext";
  if (value === "vorgaenge") return "vorgaenge";
  if (value === "chronik") return "chronik";
  return "fachwissen";
}

export function normalizeLawProceedingLegislature(
  value?: string | number | null,
): number | null {
  const raw = typeof value === "number" ? value : Number((value ?? "").trim());
  if (!Number.isInteger(raw)) return null;
  if (raw <= 0 || raw > MAX_LAW_PROCEEDING_LEGISLATURE) return null;
  return raw;
}

export function normalizeLawProceedingRelationFilter(
  value?: string | null,
): LawProceedingRelationType | null {
  return normalizeLawProceedingRelationType(value);
}

export interface LawProceedingFilters {
  legislature: number | null;
  relationType: LawProceedingRelationType | null;
}

/** Ungültige Filterwerte werden verworfen statt still auf einen Wert zu zeigen. */
export function readLawProceedingFilters(
  params: Pick<URLSearchParams, "get">,
): LawProceedingFilters {
  return {
    legislature: normalizeLawProceedingLegislature(
      params.get(LAW_PROCEEDING_LEGISLATURE_PARAM),
    ),
    relationType: normalizeLawProceedingRelationFilter(
      params.get(LAW_PROCEEDING_RELATION_PARAM),
    ),
  };
}

export function lawProceedingLegislatureLabel(legislature: number): string {
  return `${legislature}. Wahlperiode`;
}

export function hasLawProceedingFilters(filters: LawProceedingFilters): boolean {
  return filters.legislature !== null || filters.relationType !== null;
}

export function clampLawProceedingPageSize(value?: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LAW_PROCEEDING_PAGE_SIZE;
  return Math.min(
    MAX_LAW_PROCEEDING_PAGE_SIZE,
    Math.max(1, Math.trunc(value!)),
  );
}
export const MAX_VORGANG_ID_LENGTH = 100;
export const MAX_LAW_PROCEEDING_PROVISION_LENGTH = 200;
export const MAX_LAW_PROCEEDING_NOTE_LENGTH = 2000;

export function isLawProceedingRelationType(
  value: string | null | undefined,
): value is LawProceedingRelationType {
  return typeof value === "string" && RELATION_VALUES.has(value);
}

/** Unbekannte Werte werden nicht stillschweigend auf einen Typ abgebildet. */
export function normalizeLawProceedingRelationType(
  value: string | null | undefined,
): LawProceedingRelationType | null {
  const normalized = (value ?? "").trim();
  return isLawProceedingRelationType(normalized) ? normalized : null;
}

export function lawProceedingRelationLabel(
  value: string | null | undefined,
): string {
  return (
    LAW_PROCEEDING_RELATIONS.find((relation) => relation.value === value)
      ?.label ?? "Unbekannte Einordnung"
  );
}

export function describeLawProceedingRelation(
  value: string | null | undefined,
): string {
  return (
    LAW_PROCEEDING_RELATIONS.find((relation) => relation.value === value)
      ?.description ?? ""
  );
}

export interface LawProceedingParlisRef {
  vorgangs_id: string;
  legislature: number;
  titel: string;
  drucksache: string;
  vorgangstyp: string;
  datum: string | null;
  urheber: string;
  ressort: string;
  deskriptoren: string;
  url: string | null;
  deputies: [string, string][];
}

export type LawProceedingItem = LawProceeding & {
  proceeding: LawProceedingParlisRef | null;
};

export type LawProceedingListItem = LawProceeding & {
  proceeding: LawProceedingParlisRef;
};

export interface LawProceedingLegislatureCount {
  legislature: number;
  count: number;
}

export interface LawProceedingRelationCount {
  relation_type: string;
  count: number;
}

export interface LawProceedingPage {
  items: LawProceedingListItem[];
  total_count: number;
  visible_count: number;
  legislature_counts: LawProceedingLegislatureCount[];
  relation_counts: LawProceedingRelationCount[];
  next_cursor: Json | null;
  limit_cap: number;
}

export type LawProceedingListResultRow = {
  items: unknown;
  total_count: number;
  visible_count: number;
  legislature_counts: unknown;
  relation_counts: unknown;
  next_cursor: unknown;
  limit_cap: unknown;
};

/**
 * Bereitet eine Zuordnung für die bestehende DocumentCard auf. Es werden nur
 * unveränderte PARLIS-Kopfdaten weitergereicht, nichts wird dupliziert.
 */
export function lawProceedingCardProceeding(
  item: LawProceedingListItem,
): Proceeding {
  return {
    vorgangs_id: item.proceeding.vorgangs_id,
    drucksache: item.proceeding.drucksache,
    vorgangstyp: item.proceeding.vorgangstyp,
    datum: item.proceeding.datum,
    urheber: item.proceeding.urheber,
    ressort: item.proceeding.ressort,
    titel: item.proceeding.titel,
    deskriptoren: item.proceeding.deskriptoren,
    url: item.proceeding.url,
    deputies: item.proceeding.deputies,
  };
}

/**
 * Übersetzt Servermeldungen in eine verständliche Rückmeldung. Die
 * Datenbank bleibt die Quelle der Prüfung; hier wird nur die Anzeige erklärt.
 */
export function lawProceedingAssignmentError(
  message: string,
  fallback = "Der Vorgang konnte nicht zugeordnet werden.",
): string {
  if (/inzwischen geändert/i.test(message)) {
    return "Die Vorgangszuordnung wurde inzwischen geändert. Bitte die Liste neu laden und erneut versuchen.";
  }
  if (/bereits mit diesem Beziehungstyp/i.test(message)) {
    return "Dieser Vorgang ist dem Gesetz mit dieser fachlichen Einordnung bereits zugeordnet.";
  }
  if (/existiert in dieser Wahlperiode nicht/i.test(message)) {
    return "Der Vorgang wurde in dieser Wahlperiode nicht gefunden. Prüfe Wahlperiode und Vorgangs-ID.";
  }
  if (/Archivierte Gesetze/i.test(message)) {
    return "Archivierte Gesetze erhalten keine neuen Vorgangszuordnungen.";
  }
  if (/Keine Schreibberechtigung/i.test(message)) {
    return "Du hast keine Berechtigung, Vorgangszuordnungen zu ändern.";
  }
  if (/Gesetz nicht verfügbar/i.test(message)) {
    return "Das Gesetz ist nicht mehr verfügbar.";
  }
  if (/Unbekannter Beziehungstyp/i.test(message)) {
    return "Bitte eine gültige fachliche Einordnung auswählen.";
  }
  return message.trim() || fallback;
}

export interface LawProceedingDraft {
  lawId: string;
  legislature: string;
  vorgangsId: string;
  relationType: string;
  provisionReference: string;
  note: string;
}

export type LawProceedingDraftErrors = Partial<
  Record<keyof LawProceedingDraft, string>
>;

export interface LawProceedingCreatePayload {
  p_law: string;
  p_legislature: number;
  p_vorgangs_id: string;
  p_relation_type: LawProceedingRelationType;
  p_provision_reference?: string;
  p_note?: string;
}

export interface LawProceedingUpdatePayload {
  p_relation_type: LawProceedingRelationType;
  p_provision_reference?: string;
  p_note?: string;
}

/**
 * Prüft die Eingaben vor dem RPC. Die Vorgangs-ID wird nicht getrimmt, weil
 * sie exakt auf den importierten PARLIS-Vorgang zeigen muss.
 */
export function validateLawProceedingDraft(
  draft: LawProceedingDraft,
): LawProceedingDraftErrors {
  const errors: LawProceedingDraftErrors = {};
  const lawId = draft.lawId.trim();
  const legislature = draft.legislature.trim();
  const vorgangsId = draft.vorgangsId;
  const relationType = normalizeLawProceedingRelationType(draft.relationType);
  const provision = draft.provisionReference.trim();
  const note = draft.note.trim();

  if (!lawId) {
    errors.lawId = "Bitte ein Gesetz auswählen.";
  }

  const legislatureNumber = Number(legislature);
  if (
    !legislature ||
    !Number.isInteger(legislatureNumber) ||
    legislatureNumber <= 0 ||
    legislatureNumber > 999
  ) {
    errors.legislature = "Bitte eine gültige Wahlperiode eingeben.";
  }

  if (!vorgangsId) {
    errors.vorgangsId = "Bitte einen PARLIS-Vorgang auswählen.";
  } else if (vorgangsId !== vorgangsId.trim()) {
    errors.vorgangsId =
      "Die Vorgangs-ID darf keine führenden oder abschließenden Leerzeichen enthalten.";
  } else if (
    Array.from(vorgangsId).length > MAX_VORGANG_ID_LENGTH ||
    hasControlCharacters(vorgangsId)
  ) {
    errors.vorgangsId =
      "Die Vorgangs-ID enthält ungültige Zeichen oder ist zu lang.";
  }

  if (!relationType) {
    errors.relationType = "Bitte eine fachliche Einordnung auswählen.";
  }

  if (
    Array.from(provision).length > MAX_LAW_PROCEEDING_PROVISION_LENGTH ||
    hasControlCharacters(provision)
  ) {
    errors.provisionReference = `Der Normbezug darf höchstens ${MAX_LAW_PROCEEDING_PROVISION_LENGTH} Zeichen lang sein und keine Steuerzeichen enthalten.`;
  }

  if (
    Array.from(note).length > MAX_LAW_PROCEEDING_NOTE_LENGTH ||
    hasControlCharacters(note)
  ) {
    errors.note = `Die Notiz darf höchstens ${MAX_LAW_PROCEEDING_NOTE_LENGTH} Zeichen lang sein und keine Steuerzeichen enthalten.`;
  }

  return errors;
}

export function hasLawProceedingDraftErrors(
  errors: LawProceedingDraftErrors,
): boolean {
  return Object.keys(errors).length > 0;
}

function optionalTrimmed(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function lawProceedingCreatePayload(
  draft: LawProceedingDraft,
): LawProceedingCreatePayload | null {
  const relationType = normalizeLawProceedingRelationType(draft.relationType);
  const legislature = Number(draft.legislature.trim());
  if (!relationType || !Number.isInteger(legislature)) return null;
  const payload: LawProceedingCreatePayload = {
    p_law: draft.lawId.trim(),
    p_legislature: legislature,
    p_vorgangs_id: draft.vorgangsId,
    p_relation_type: relationType,
  };
  const provision = optionalTrimmed(draft.provisionReference);
  if (provision) payload.p_provision_reference = provision;
  const note = optionalTrimmed(draft.note);
  if (note) payload.p_note = note;
  return payload;
}

export function lawProceedingUpdatePayload(
  draft: Pick<LawProceedingDraft, "relationType" | "provisionReference" | "note">,
): LawProceedingUpdatePayload | null {
  const relationType = normalizeLawProceedingRelationType(draft.relationType);
  if (!relationType) return null;
  const payload: LawProceedingUpdatePayload = {
    p_relation_type: relationType,
  };
  const provision = optionalTrimmed(draft.provisionReference);
  if (provision) payload.p_provision_reference = provision;
  const note = optionalTrimmed(draft.note);
  if (note) payload.p_note = note;
  return payload;
}

/** Formularwerte einer bestehenden Zuordnung, z. B. für einen Bearbeiten-Dialog. */
export function lawProceedingDraftFrom(
  item: Pick<
    LawProceeding,
    | "legal_act_id"
    | "legislature"
    | "vorgangs_id"
    | "relation_type"
    | "provision_reference"
    | "note"
  >,
): LawProceedingDraft {
  return {
    lawId: item.legal_act_id,
    legislature: String(item.legislature),
    vorgangsId: item.vorgangs_id,
    relationType: item.relation_type,
    provisionReference: item.provision_reference ?? "",
    note: item.note ?? "",
  };
}

/** Ein sichtbarer PARLIS-Vorgang, für den Gesetzesbezüge geladen werden. */
export interface LawProceedingTarget {
  legislature: number;
  vorgangs_id: string;
}

export interface LawProceedingTargetLawRef {
  id: string;
  title: string;
  short_title: string;
  archived_at: string | null;
}

/**
 * Gesetzesbezug, wie ihn die PARLIS-Ansicht am Vorgang anzeigt. Er enthält nur
 * die für die kompakte Anzeige und den Sprung in die Akte nötigen Felder.
 */
export interface LawProceedingTargetLink {
  id: string;
  legal_act_id: string;
  legislature: number;
  vorgangs_id: string;
  relation_type: string;
  provision_reference: string | null;
  note: string | null;
  revision: number;
  legal_act: LawProceedingTargetLawRef;
}

/**
 * Schmale Sicht auf einen Gesetzesbezug für Bearbeiten/Entfernen. Die
 * PARLIS-Ansicht hat die Vorgangsdaten bereits am Dokument; der
 * Gesetzesakten-Dialog braucht dafür keinen vollständigen Listeneintrag.
 */
export interface LawProceedingActionLink
  extends Pick<
    LawProceeding,
    | "id"
    | "legal_act_id"
    | "legislature"
    | "vorgangs_id"
    | "relation_type"
    | "provision_reference"
    | "note"
    | "revision"
  > {
  proceeding: Pick<LawProceedingParlisRef, "titel" | "drucksache">;
  legal_act?: LawProceedingTargetLawRef;
}

/** Der RPC akzeptiert höchstens 200 Vorgänge pro Aufruf. */
export const MAX_LAW_PROCEEDING_TARGETS = LAW_PROCEEDING_TARGET_CAP;
export const LAW_PROCEEDING_TARGET_CHUNK_SIZE = LAW_PROCEEDING_TARGET_CHUNK_LIMIT;

export function lawProceedingTargetKey(
  legislature: number,
  vorgangsId: string,
): string {
  return `${legislature}:${vorgangsId}`;
}

/**
 * Entfernt Duplikate und ungültige Einträge, bevor ein Block an den Server
 * geht. Die Vorgangs-ID wird bewusst nicht getrimmt: Sie muss exakt auf den
 * importierten PARLIS-Vorgang zeigen.
 */
export function normalizeLawProceedingTargets(
  targets: readonly LawProceedingTarget[],
): LawProceedingTarget[] {
  const seen = new Set<string>();
  const result: LawProceedingTarget[] = [];
  for (const target of targets) {
    const legislature = normalizeLawProceedingLegislature(target.legislature);
    const vorgangsId = target.vorgangs_id;
    if (legislature === null || typeof vorgangsId !== "string") continue;
    if (!vorgangsId || vorgangsId !== vorgangsId.trim()) continue;
    if (
      Array.from(vorgangsId).length > MAX_VORGANG_ID_LENGTH ||
      hasControlCharacters(vorgangsId)
    ) {
      continue;
    }
    const key = lawProceedingTargetKey(legislature, vorgangsId);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ legislature, vorgangs_id: vorgangsId });
  }
  return result;
}

/** Teilt die Ziele in Blöcke, damit lange Listen nicht pro Karte fragen. */
export function chunkLawProceedingTargets(
  targets: readonly LawProceedingTarget[],
  size: number = LAW_PROCEEDING_TARGET_CHUNK_SIZE,
): LawProceedingTarget[][] {
  const safeSize = Math.min(
    MAX_LAW_PROCEEDING_TARGETS,
    Math.max(1, Math.trunc(Number.isFinite(size) ? size : LAW_PROCEEDING_TARGET_CHUNK_SIZE)),
  );
  const normalized = normalizeLawProceedingTargets(targets);
  const chunks: LawProceedingTarget[][] = [];
  for (let index = 0; index < normalized.length; index += safeSize) {
    chunks.push(normalized.slice(index, index + safeSize));
  }
  return chunks;
}

/** Stabile Gruppierung der RPC-Antwort nach Wahlperiode und Vorgangs-ID. */
export function lawProceedingTargetsMap(
  links: readonly LawProceedingTargetLink[],
): Map<string, LawProceedingTargetLink[]> {
  const map = new Map<string, LawProceedingTargetLink[]>();
  for (const link of links) {
    const key = lawProceedingTargetKey(link.legislature, link.vorgangs_id);
    const existing = map.get(key);
    if (existing) existing.push(link);
    else map.set(key, [link]);
  }
  return map;
}

/**
 * Ergänzt einen PARLIS-Gesetzesbezug um den Vorgangskontext, den die
 * Bearbeiten-/Entfernen-Dialoge anzeigen. Identität und Revision bleiben
 * unverändert; PARLIS-Titel und Drucksache werden nur für die Anzeige
 * weitergereicht und nicht gespeichert.
 */
export function lawProceedingActionLink(
  link: LawProceedingTargetLink,
  proceeding: Pick<LawProceedingParlisRef, "titel" | "drucksache">,
): LawProceedingActionLink {
  return {
    ...link,
    proceeding: {
      titel: proceeding.titel,
      drucksache: proceeding.drucksache,
    },
  };
}

/**
 * Teilbarer Sprung in die Gesetzesakte: Vorgangsreiter, passende Filter und
 * Anker auf die Zuordnung. Fehlt der Anker (andere Seite), bleibt die
 * gefilterte Vorgangsliste sichtbar.
 */
export function lawProceedingTargetLawPath(
  link: Pick<
    LawProceedingTargetLink,
    "id" | "legal_act_id" | "legislature" | "relation_type"
  >,
): string {
  const params = new URLSearchParams({
    [LAW_DETAIL_TAB_PARAM]: "vorgaenge",
    [LAW_PROCEEDING_LEGISLATURE_PARAM]: String(link.legislature),
    [LAW_PROCEEDING_RELATION_PARAM]: link.relation_type,
  });
  return `/wissen/gesetze/${link.legal_act_id}?${params.toString()}#vorgang-${link.id}`;
}

/** Kompakte Bezeichnung der Zuordnung für Badges und Rückmeldungen. */
export function lawProceedingTargetLabel(
  link: Pick<LawProceedingTargetLink, "legal_act" | "relation_type">,
): string {
  return `${link.legal_act.short_title || link.legal_act.title} · ${lawProceedingRelationLabel(link.relation_type)}`;
}

/** Obergrenze für eine Zuordnung mehrerer Gesetze in einem Dialog. */
export const MAX_LAW_PROCEEDING_ASSIGNMENTS = 20;
