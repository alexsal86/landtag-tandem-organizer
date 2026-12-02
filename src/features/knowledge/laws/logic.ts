import type { LawArchiveFilter } from "./types";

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
}

export type LawDraftErrors = Partial<Record<keyof LawDraft, string>>;

export interface LawDraftPayload {
  p_title: string;
  p_short_title: string;
  p_jurisdiction: string;
  p_official_url?: string;
  p_description: string;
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

  return errors;
}

export interface KnowledgeLawLinkDraft {
  lawId: string;
  provisionReference: string;
  legalAsOf: string;
}

export type KnowledgeLawLinkDraftErrors = Partial<
  Record<keyof KnowledgeLawLinkDraft, string>
>;

export interface KnowledgeLawLinkPayload {
  p_law: string;
  p_provision_reference?: string;
  p_legal_as_of?: string;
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

  if (!lawId) {
    errors.lawId = "Bitte ein Gesetz auswählen.";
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
}

/** Baut den Aufruf für die atomare Sammelzuordnung bestehender Fragen. */
export function lawKnowledgeAssignPayload(
  lawId: string,
  questionIds: string[],
  provisionReference: string,
  legalAsOf: string,
): LawKnowledgeAssignPayload {
  const payload: LawKnowledgeAssignPayload = {
    p_law: lawId.trim(),
    p_question_ids: normalizeLawQuestionIds(questionIds),
  };
  const provision = provisionReference.trim();
  if (provision) payload.p_provision_reference = provision;
  const date = legalAsOf.trim();
  if (date) payload.p_legal_as_of = date;
  return payload;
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
