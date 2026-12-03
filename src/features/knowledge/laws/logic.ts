import type {
  LawArchiveFilter,
  LawCatalogScope,
  LegalActCandidate,
} from "./types";

export type LawProvisionMode = "all" | "none" | "exact";
export type LawKnowledgeStatus =
  | ""
  | "open"
  | "unverified"
  | "verified"
  | "needs_review";

export const DEFAULT_LAW_PAGE_SIZE = 20;
export const MAX_LAW_PAGE_SIZE = 50;
export const MAX_LAW_SEARCH_LENGTH = 100;
export const MAX_QUESTION_LAW_LINKS = 100;
export const MAX_LAW_TITLE_LENGTH = 300;
export const MAX_LAW_SHORT_TITLE_LENGTH = 120;
export const MAX_LAW_DESCRIPTION_LENGTH = 2000;
export const MAX_LAW_URL_LENGTH = 2048;
export const MAX_LAW_LINK_PROVISION_LENGTH = 200;
export const MAX_LAW_ASSIGNMENTS = 50;

/**
 * Die Auswahl im Gesetzesdialog. `land` ist bewusst die
 * Baden-Württembergische Ebene; `kommune` bleibt nur für bestehende Einträge
 * wählbar, weil die Datenbank diesen Bestandswert weiterhin zulässt.
 */
export const LAW_JURISDICTIONS = [
  { value: "land", label: "Baden-Württemberg" },
  { value: "bund", label: "Bund" },
  { value: "eu", label: "Europäische Union" },
  { value: "sonstige", label: "Sonstige" },
] as const;

export type LawJurisdiction = (typeof LAW_JURISDICTIONS)[number]["value"];

const ALLOWED_JURISDICTIONS = new Set([
  "bund",
  "land",
  "kommune",
  "eu",
  "sonstige",
]);

const HTTP_URL = /^https?:\/\/\S+$/i;
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || (code >= 127 && code <= 159);
  });
}

export function lawJurisdictionLabel(value: string): string {
  if (value === "kommune") return "Kommunal";
  return (
    LAW_JURISDICTIONS.find((jurisdiction) => jurisdiction.value === value)
      ?.label ?? value
  );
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

export interface LawDraft {
  title: string;
  shortTitle: string;
  jurisdiction: string;
  officialUrl: string;
  description: string;
  legalActId?: string | null;
}

export type LawDraftErrors = Partial<Record<keyof LawDraft, string>>;

export interface LawDraftPayload {
  p_title: string;
  p_short_title: string;
  p_jurisdiction: string;
  p_official_url?: string;
  p_description: string;
}

export interface LawLinkedDraftPayload extends LawDraftPayload {
  p_legal_act: string | null;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Eine leere Auswahl bleibt ausdrücklich "nicht verknüpft". */
export function normalizeLegalActId(value?: string | null): string | null {
  const normalized = (value ?? "").trim();
  return normalized || null;
}

/** Liefert einen Suchbegriff für Vorschläge, ohne damit automatisch zu verknüpfen. */
export function legalActSuggestionQuery(
  title: string,
  shortTitle: string,
): string {
  const normalizedTitle = title.trim();
  if (normalizedTitle.length >= 3) return normalizedTitle;
  return shortTitle.trim();
}

/** Die Schaltfläche bleibt gesperrt, wenn eine andere Akte dieselbe Vorschrift nutzt. */
export function isLegalActLinkedToOtherLaw(
  candidate: LegalActCandidate,
  currentLawId?: string | null,
): boolean {
  return Boolean(
    candidate.linked_law_id && candidate.linked_law_id !== currentLawId,
  );
}

/** Kurze, nachvollziehbare Begründung für einen Treffer im Auswahldialog. */
export function legalActMatchLabel(
  candidate: LegalActCandidate,
  query: string,
): string {
  const normalized = query.trim().toLocaleLowerCase("de-DE");
  if (!normalized) return "Durchsuche den öffentlichen Bestand";
  if (candidate.short_title.toLocaleLowerCase("de-DE") === normalized) {
    return "Kurzbezeichnung stimmt überein";
  }
  if (
    (candidate.official_abbreviation ?? "").toLocaleLowerCase("de-DE") ===
    normalized
  ) {
    return "Amtliche Abkürzung stimmt überein";
  }
  if (candidate.title.toLocaleLowerCase("de-DE").includes(normalized)) {
    return "Titel enthält den Suchbegriff";
  }
  return "Treffer im Rechtsgebiet";
}

/**
 * Prüft die Dialogeingaben vor dem RPC. Die Meldungen erklären das Feld und
 * bleiben damit auch dann verständlich, wenn der Server eine Eingabe ablehnt.
 */
export function validateLawDraft(draft: LawDraft): LawDraftErrors {
  const errors: LawDraftErrors = {};
  const title = draft.title.trim();
  const shortTitle = draft.shortTitle.trim();
  const jurisdiction = draft.jurisdiction.trim();
  const officialUrl = draft.officialUrl.trim();
  const description = draft.description.trim();

  if (!title) {
    errors.title = "Bitte einen vollständigen Gesetzestitel eingeben.";
  } else if (Array.from(title).length > MAX_LAW_TITLE_LENGTH) {
    errors.title = `Der Titel darf höchstens ${MAX_LAW_TITLE_LENGTH} Zeichen lang sein.`;
  } else if (hasControlCharacters(title)) {
    errors.title = "Der Titel enthält ungültige Steuerzeichen.";
  }

  if (!shortTitle) {
    errors.shortTitle = "Bitte eine Abkürzung eingeben.";
  } else if (Array.from(shortTitle).length > MAX_LAW_SHORT_TITLE_LENGTH) {
    errors.shortTitle = `Die Abkürzung darf höchstens ${MAX_LAW_SHORT_TITLE_LENGTH} Zeichen lang sein.`;
  } else if (hasControlCharacters(shortTitle)) {
    errors.shortTitle = "Die Abkürzung enthält ungültige Steuerzeichen.";
  }

  if (!ALLOWED_JURISDICTIONS.has(jurisdiction)) {
    errors.jurisdiction = "Bitte einen gültigen Geltungsbereich auswählen.";
  }

  if (officialUrl) {
    if (officialUrl.length > MAX_LAW_URL_LENGTH) {
      errors.officialUrl = `Der Link darf höchstens ${MAX_LAW_URL_LENGTH} Zeichen lang sein.`;
    } else if (!HTTP_URL.test(officialUrl) || hasControlCharacters(officialUrl)) {
      errors.officialUrl =
        "Der Link muss mit http:// oder https:// beginnen und darf keine Leerzeichen enthalten.";
    }
  }

  if (Array.from(description).length > MAX_LAW_DESCRIPTION_LENGTH) {
    errors.description = `Die Beschreibung darf höchstens ${MAX_LAW_DESCRIPTION_LENGTH} Zeichen lang sein.`;
  }

  if (!isLegalActId(draft.legalActId)) {
    errors.legalActId = "Bitte eine gültige öffentliche Rechtsvorschrift auswählen.";
  }

  return errors;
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

/** Direkter Einstieg in die Detailansicht einer Gesetzesakte. */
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

/** Trimmt die Dialogwerte genau so, wie sie anschließend an die RPC gehen. */
export function lawDraftPayload(draft: LawDraft): LawDraftPayload {
  const payload: LawDraftPayload = {
    p_title: draft.title.trim(),
    p_short_title: draft.shortTitle.trim(),
    p_jurisdiction: draft.jurisdiction.trim(),
    p_description: draft.description.trim(),
  };
  const officialUrl = draft.officialUrl.trim();
  if (officialUrl) payload.p_official_url = officialUrl;
  return payload;
}

/** Payload für Anlage/Änderung mit expliziter zentraler Zuordnung. */
export function lawLinkedDraftPayload(
  draft: LawDraft,
): LawLinkedDraftPayload {
  return {
    ...lawDraftPayload(draft),
    p_legal_act: normalizeLegalActId(draft.legalActId),
  };
}

/** Eine ungültige, nicht aus der Suche stammende ID wird vor dem RPC abgewiesen. */
export function isLegalActId(value?: string | null): boolean {
  const normalized = normalizeLegalActId(value);
  return normalized === null || UUID_PATTERN.test(normalized);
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

export function normalizeLawArchiveFilter(
  value?: string | null,
): LawArchiveFilter {
  return value === "archived" || value === "all" ? value : "active";
}

/** Katalogbereich: alle Treffer, nur Angepinntes, zentrale oder lokale Gesetze. */
export function normalizeLawCatalogScope(
  value?: string | null,
): LawCatalogScope {
  return value === "pinned" || value === "central" || value === "tenant"
    ? value
    : "all";
}

/** Nächster Offset oder null, wenn die letzte Seite das Ende erreicht hat. */
export function nextLawOffset(
  offset: number,
  received: number,
  total: number,
): number | null {
  const safeOffset = Math.max(0, Math.trunc(offset));
  const safeReceived = Math.max(0, Math.trunc(received));
  const safeTotal = Math.max(0, Math.trunc(total));
  if (safeReceived === 0 || safeOffset + safeReceived >= safeTotal) return null;
  return safeOffset + safeReceived;
}
