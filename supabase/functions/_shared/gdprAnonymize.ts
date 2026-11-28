/**
 * Regeln für die DSGVO-Anonymisierung eines Kontakts.
 *
 * Die Feldlisten stehen hier, weil sowohl die Edge Function `gdpr-process`
 * (Service-Role, destruktiver Pfad) als auch der Selbsttest dieselbe Quelle
 * brauchen. Ein Feld, das es in der Datenbank nicht gibt, war bisher ein
 * stiller No-Op; jetzt prüft der Selbsttest die Listen gegen das echte Schema.
 */

export const GDPR_REDACTED = "[entfernt nach DSGVO]";

/** Freitextfelder eines Vorgangs, die Angaben zur Person enthalten können. */
export const CASE_ITEM_TEXT_FIELDS = ["subject", "summary", "resolution_summary", "completion_note"] as const;

/** Meldeangaben am Vorgang (auch ohne Kontaktbezug personenbezogen). */
export const CASE_ITEM_REPORTER_FIELDS = ["reporter_name", "reporter_contact"] as const;

export const CASE_ITEM_PII_FIELDS = [...CASE_ITEM_TEXT_FIELDS, ...CASE_ITEM_REPORTER_FIELDS] as const;

/** Freitextfelder an Interaktionen; `details` ist HTML mit Erwähnungen. */
export const CASE_INTERACTION_PII_FIELDS = ["summary", "subject", "details"] as const;

/** Schlüssel in `case_items.intake_payload` mit direktem Personenbezug. */
export const CASE_INTAKE_PII_KEYS = [
  "contact_name",
  "contact_detail",
  "contact_email",
  "contact_phone",
  "matched_contact_id",
] as const;

export type CaseItemAnonymizationPatch = Record<(typeof CASE_ITEM_PII_FIELDS)[number], string>;
export type CaseInteractionAnonymizationPatch = Record<(typeof CASE_INTERACTION_PII_FIELDS)[number], string>;

const patchOf = <T extends readonly string[]>(fields: T): Record<T[number], string> =>
  Object.fromEntries(fields.map((field) => [field, GDPR_REDACTED])) as Record<T[number], string>;

export function caseItemAnonymizationPatch(): CaseItemAnonymizationPatch {
  return patchOf(CASE_ITEM_PII_FIELDS);
}

export function caseInteractionAnonymizationPatch(): CaseInteractionAnonymizationPatch {
  return patchOf(CASE_INTERACTION_PII_FIELDS);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * Entfernt die Personenbezugsschlüssel aus dem Intake-Payload und lässt die
 * fachlichen Felder (Kategorie, Zuständige, Verlauf) unverändert stehen.
 */
export function stripCaseIntakePii(value: unknown): { payload: Record<string, unknown>; removed: string[] } {
  if (!isRecord(value)) return { payload: {}, removed: [] };
  const payload: Record<string, unknown> = { ...value };
  const removed: string[] = [];
  for (const key of CASE_INTAKE_PII_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
    delete payload[key];
    removed.push(key);
  }
  return { payload, removed };
}
