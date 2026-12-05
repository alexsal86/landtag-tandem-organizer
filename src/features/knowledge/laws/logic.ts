import type { LawCatalogPage } from "./types";
import {
  LAW_KNOWLEDGE_ASSIGN_CAP,
  LAW_LIST_PAGE_CAP,
  LAW_QUESTION_LINK_CAP,
} from "./limits";

export type LawProvisionMode = "all" | "none" | "exact";
export type LawKnowledgeStatus =
  | ""
  | "open"
  | "unverified"
  | "verified"
  | "needs_review";

export const DEFAULT_LAW_PAGE_SIZE = 20;
export const MAX_LAW_PAGE_SIZE = LAW_LIST_PAGE_CAP;
export const MAX_LAW_SEARCH_LENGTH = 100;
export const MAX_QUESTION_LAW_LINKS = LAW_QUESTION_LINK_CAP;
export const MAX_LAW_LINK_PROVISION_LENGTH = 200;
export const MAX_LAW_ASSIGNMENTS = LAW_KNOWLEDGE_ASSIGN_CAP;

const JURISDICTION_LABELS: Record<string, string> = {
  land: "Baden-Württemberg",
  bund: "Bund",
  kommune: "Kommunal",
  eu: "Europäische Union",
  sonstige: "Sonstige",
};

const HTTP_URL = /^https?:\/\/\S+$/i;
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || (code >= 127 && code <= 159);
  });
}

export function lawJurisdictionLabel(value: string): string {
  return JURISDICTION_LABELS[value] ?? value;
}

export const LAW_KNOWLEDGE_STATUS_LABELS: Record<
  Exclude<LawKnowledgeStatus, "">,
  string
> = {
  open: "Offene Frage",
  unverified: "Ungeprüft",
  verified: "Aktuell geprüft",
  needs_review: "Prüfung erforderlich",
};

export function normalizeLawProvisionMode(
  value?: string | null,
): LawProvisionMode {
  return value === "none" || value === "exact" ? value : "all";
}

export function normalizeLawKnowledgeStatus(
  value?: string | null,
): LawKnowledgeStatus {
  return value === "open" ||
    value === "unverified" ||
    value === "verified" ||
    value === "needs_review"
    ? value
    : "";
}

export function normalizeLawProvision(value?: string | null): string {
  return (value ?? "").trim();
}

/**
 * Eine fehlende Normangabe ist ein allgemeiner Gesetzesbezug, kein leerer
 * Filter. Die Anzeige macht diese fachliche Unterscheidung sichtbar.
 */
export function lawProvisionLabel(value?: string | null): string {
  const provision = (value ?? "").trim();
  return provision || "Allgemeiner Gesetzesbezug ohne Paragraph";
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Eine leere Auswahl bleibt ausdrücklich "nicht verknüpft". */
export function normalizeLegalActId(value?: string | null): string | null {
  const normalized = (value ?? "").trim();
  return normalized || null;
}

export interface KnowledgeLawLinkDraft {
  lawId: string;
  provisionReference: string;
  legalAsOf: string;
  legalProvisionId?: string;
  legalProvisionVersionId?: string;
}

export type KnowledgeLawLinkDraftErrors = Partial<
  Record<keyof KnowledgeLawLinkDraft, string>
>;

export interface KnowledgeLawLinkPayload {
  p_law: string;
  p_provision_reference?: string;
  p_legal_as_of?: string;
  p_legal_provision?: string;
  p_legal_provision_version?: string;
}

/**
 * Ein Rechtsstand ist ein bewusstes Kalenderdatum. Leer bleibt leer; das
 * aktuelle Tagesdatum wird niemals als Standard eingesetzt.
 */
export function isKnowledgeCalendarDate(value: string): boolean {
  if (!CALENDAR_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export function validateKnowledgeLawLinkDraft(
  draft: KnowledgeLawLinkDraft,
): KnowledgeLawLinkDraftErrors {
  const errors: KnowledgeLawLinkDraftErrors = {};
  const lawId = draft.lawId.trim();
  const provision = draft.provisionReference.trim();
  const legalAsOf = draft.legalAsOf.trim();
  const legalProvisionId = (draft.legalProvisionId ?? "").trim();
  const legalProvisionVersionId = (
    draft.legalProvisionVersionId ?? ""
  ).trim();

  if (!lawId) {
    errors.lawId = "Bitte ein Gesetz auswählen.";
  }
  if (legalProvisionId && !UUID_PATTERN.test(legalProvisionId)) {
    errors.legalProvisionId = "Bitte eine gültige Norm auswählen.";
  }
  if (legalProvisionVersionId) {
    if (!legalProvisionId) {
      errors.legalProvisionId =
        "Eine konkrete Fassung setzt eine ausgewählte Norm voraus.";
    } else if (!UUID_PATTERN.test(legalProvisionVersionId)) {
      errors.legalProvisionVersionId =
        "Bitte eine gültige Normfassung auswählen.";
    }
  }
  if (provision.length > MAX_LAW_LINK_PROVISION_LENGTH) {
    errors.provisionReference = `Die Normangabe darf höchstens ${MAX_LAW_LINK_PROVISION_LENGTH} Zeichen lang sein.`;
  } else if (hasControlCharacters(provision)) {
    errors.provisionReference = "Die Normangabe enthält ungültige Steuerzeichen.";
  }
  if (legalAsOf && !isKnowledgeCalendarDate(legalAsOf)) {
    errors.legalAsOf =
      "Bitte ein gültiges Datum im Format JJJJ-MM-TT eingeben.";
  }
  if (legalAsOf && legalProvisionId && !legalProvisionVersionId) {
    errors.legalProvisionVersionId =
      "Für einen Rechtsstand muss eine konkrete Normfassung gewählt sein.";
  }

  return errors;
}

export function knowledgeLawLinkPayload(
  draft: KnowledgeLawLinkDraft,
): KnowledgeLawLinkPayload {
  const payload: KnowledgeLawLinkPayload = {
    p_law: draft.lawId.trim(),
  };
  const provision = draft.provisionReference.trim();
  if (provision) payload.p_provision_reference = provision;
  const legalAsOf = draft.legalAsOf.trim();
  if (legalAsOf) payload.p_legal_as_of = legalAsOf;
  const legalProvisionId = (draft.legalProvisionId ?? "").trim();
  if (legalProvisionId) payload.p_legal_provision = legalProvisionId;
  const legalProvisionVersionId = (
    draft.legalProvisionVersionId ?? ""
  ).trim();
  if (legalProvisionVersionId) {
    payload.p_legal_provision_version = legalProvisionVersionId;
  }
  return payload;
}

/**
 * Aufruf zum Entfernen eines Gesetzesbezugs. Die stabile Link-ID genügt:
 * weder der eingebettete Rechtsakt noch eine Norm werden für den Löschweg
 * gebraucht, und ein fehlender Rechtsakt darf das Entfernen nicht sperren.
 */
export function knowledgeLawLinkRemoveArgs(
  linkId: string,
  expectedRevision: number,
): { p_link: string; p_expected_revision: number } {
  return {
    p_link: linkId.trim(),
    p_expected_revision: expectedRevision,
  };
}

export interface KnowledgeLawLinkActions {
  canCreate: boolean;
  canEdit: boolean;
  canRemove: boolean;
}

/**
 * Verwaltungsaktionen eines Gesetzesbezugs. Anlegen und Bearbeiten gehören zu
 * einer aktiven, nicht zusammengeführten Frage; Bearbeiten braucht zusätzlich
 * den eingebetteten Rechtsakt. Entfernen bleibt auch an archivierten Fragen
 * und ohne eingebetteten Rechtsakt möglich, weil die stabile Link-ID genügt;
 * übernommene Bezüge (superseded) bleiben im Verlauf gesperrt.
 */
export function knowledgeLawLinkActions({
  canWrite,
  isArchived = false,
  isMerged = false,
  isSuperseded = false,
  legalActAvailable = false,
}: {
  canWrite: boolean;
  isArchived?: boolean;
  isMerged?: boolean;
  isSuperseded?: boolean;
  legalActAvailable?: boolean;
}): KnowledgeLawLinkActions {
  if (!canWrite || isMerged) {
    return { canCreate: false, canEdit: false, canRemove: false };
  }
  const active = !isArchived;
  return {
    canCreate: active,
    canEdit: active && legalActAvailable,
    canRemove: !isSuperseded,
  };
}

/** Direkter Einstieg in die Detailansicht eines zentralen Rechtsakts. */
export function lawDetailPath(lawId: string): string {
  return `/wissen/gesetze/${encodeURIComponent(lawId)}`;
}

/** Entfernt leere und doppelte IDs, bevor eine Sammelzuordnung entsteht. */
export function normalizeLawQuestionIds(ids: string[]): string[] {
  return [
    ...new Set(
      ids
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  ].slice(0, MAX_LAW_ASSIGNMENTS);
}

export interface LawKnowledgeAssignPayload {
  p_law: string;
  p_question_ids: string[];
  p_provision_reference?: string;
  p_legal_as_of?: string;
  p_legal_provision?: string;
  p_legal_provision_version?: string;
}

/** Baut den Aufruf für die atomare Sammelzuordnung bestehender Fragen. */
export function lawKnowledgeAssignPayload(
  lawId: string,
  questionIds: string[],
  provisionReference: string,
  legalAsOf: string,
  legalProvisionId = "",
  legalProvisionVersionId = "",
): LawKnowledgeAssignPayload {
  const payload: LawKnowledgeAssignPayload = {
    p_law: lawId.trim(),
    p_question_ids: normalizeLawQuestionIds(questionIds),
  };
  const provision = provisionReference.trim();
  if (provision) payload.p_provision_reference = provision;
  const date = legalAsOf.trim();
  if (date) payload.p_legal_as_of = date;
  const structuredProvision = legalProvisionId.trim();
  if (structuredProvision) payload.p_legal_provision = structuredProvision;
  const structuredVersion = legalProvisionVersionId.trim();
  if (structuredVersion) {
    payload.p_legal_provision_version = structuredVersion;
  }
  return payload;
}

/**
 * Barrierefreier Name des Entfernen-Buttons eines Gesetzesbezugs. Mit
 * eingebettetem Rechtsakt benennt dessen Titel den Bezug. Fehlt er, halten
 * Normangabe und stabile Link-ID mehrere solche Bezüge unterscheidbar; die
 * Link-ID ist der einzige Identitätsanker des Löschwegs.
 */
export function knowledgeLawLinkRemoveLabel({
  legalActTitle,
  provisionLabel,
  linkId,
}: {
  legalActTitle?: string | null;
  provisionLabel?: string | null;
  linkId: string;
}): string {
  const act = (legalActTitle ?? "").trim();
  if (act) return `Gesetzesbezug ${act} entfernen`;
  const provision = (provisionLabel ?? "").trim();
  const stableId = linkId.trim();
  const reference = provision
    ? `${provision} (Link ${stableId})`
    : `Link ${stableId}`;
  return `Gesetzesbezug ${reference} entfernen`;
}

/**
 * Sichtbarer Bezug eines Wissenseintrags: die konkrete Normfassung hat
 * Vorrang vor der dauerhaften Norm, Freitext bleibt der letzte Rückfall.
 */
export function knowledgeLawLinkLabel(link: {
  provisionReference?: string | null;
  legalProvisionId?: string | null;
  legalProvisionVersionId?: string | null;
  provisionLabel?: string | null;
  versionLabel?: string | null;
}): string {
  const version = (link.versionLabel ?? "").trim();
  if (version) return version;
  const provision = (link.provisionLabel ?? "").trim();
  if (provision) return provision;
  const reference = (link.provisionReference ?? "").trim();
  if (reference) return reference;
  if (link.legalProvisionVersionId) return "Konkrete Normfassung";
  if (link.legalProvisionId) return "Dauerhafte Normidentität";
  return "Allgemeiner Gesetzesbezug ohne Paragraph";
}

/**
 * Normalisiert Sucheingaben, bevor sie als ILIKE-Muster an den Server gehen.
 * Kommas und Klammern würden die PostgREST-/Filter-Syntax zerlegen; Steuerzeichen
 * gehören nicht in eine Suche. Die Länge ist begrenzt, damit keine unnötigen
 * Volltextmuster entstehen.
 */
export function normalizeLawSearch(value: string): string {
  return Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || code === 127 ? " " : character;
  })
    .join("")
    .replace(/[(),"*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LAW_SEARCH_LENGTH);
}

export function clampLawPageSize(value?: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LAW_PAGE_SIZE;
  return Math.min(MAX_LAW_PAGE_SIZE, Math.max(1, Math.trunc(value!)));
}

export function isHttpUrl(value: string): boolean {
  return HTTP_URL.test(value);
}

export type { LawCatalogPage };
