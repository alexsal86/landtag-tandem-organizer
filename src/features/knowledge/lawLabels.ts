/**
 * Gemeinsame Fachlabels für Fassungen eines zentralen Rechtsakts.
 *
 * Fassungsart, Status, Vollständigkeit und Verifizierung erscheinen im Reader,
 * in der Verwaltung, im Vergleich und im Import-Assistenten mit derselben
 * Bezeichnung. Die Schlüssel stammen unverändert aus dem Importvertrag; dieses
 * Modul liefert ausschließlich die deutsche Anzeige und leitet keinen
 * fachlichen Zustand ab. Unbekannte oder fehlende Schlüssel erhalten eine
 * ausdrückliche Unbekannt-Bezeichnung statt eines erfundenen Zustands.
 */

export const LAW_VERSION_KIND_VALUES = [
  "official_promulgation",
  "consolidated",
  "parliamentary_draft",
  "amendment",
] as const;

export const LAW_VERSION_STATUS_VALUES = [
  "in_force",
  "future",
  "repealed",
  "draft",
] as const;

export const LAW_COMPLETENESS_VALUES = [
  "complete",
  "partial",
  "unknown",
] as const;

export const LAW_VERIFICATION_VALUES = [
  "verified",
  "disputed",
  "rejected",
] as const;

export function lawVersionKindLabel(
  value: string | null | undefined,
): string {
  switch (value) {
    case "official_promulgation":
      return "Amtliche Verkündung";
    case "consolidated":
      return "Konsolidierte Lesefassung";
    case "parliamentary_draft":
      return "Parlamentarischer Entwurf";
    case "amendment":
      return "Änderungsgesetz";
    default:
      return "Unbekannte Fassungsart";
  }
}

export function lawVersionStatusLabel(
  value: string | null | undefined,
): string {
  switch (value) {
    case "in_force":
      return "In Kraft";
    case "future":
      return "Noch nicht in Kraft";
    case "repealed":
      return "Aufgehoben";
    case "draft":
      return "Entwurf";
    default:
      return "Status unbekannt";
  }
}

/**
 * `complete` hat Vorrang, weil der Reader die Vollständigkeit zusätzlich aus
 * den geladenen Normen ableitet. Ohne belastbaren Wert bleibt die Anzeige
 * ausdrücklich unbekannt.
 */
export function lawCompletenessLabel(
  value: string | null | undefined,
  complete?: boolean | null,
): string {
  if (complete === true) return "Vollständig";
  if (complete === false) return "Unvollständig";
  switch (value) {
    case "complete":
      return "Vollständig";
    case "partial":
      return "Unvollständig";
    default:
      return "Vollständigkeit unbekannt";
  }
}

export function lawVerificationLabel(
  value: string | null | undefined,
): string {
  switch (value) {
    case "verified":
      return "Fachlich verifiziert";
    case "disputed":
      return "Umstritten";
    case "rejected":
      return "Verworfen";
    default:
      return "Ungeprüft";
  }
}

/** Einheitliche Fassungsangabe für Listen, Badges und Zitate. */
export function lawVersionCitationLabel(item: {
  version_label?: string | null;
  version_valid_from?: string | null;
}): string {
  return item.version_label?.trim() || item.version_valid_from || "unbekannte Fassung";
}

export function lawCompletenessOptions(): Array<{
  value: string;
  label: string;
}> {
  return LAW_COMPLETENESS_VALUES.map((value) => ({
    value,
    label: lawCompletenessLabel(value),
  }));
}

export function lawVerificationOptions(): Array<{
  value: string;
  label: string;
}> {
  return LAW_VERIFICATION_VALUES.map((value) => ({
    value,
    label: lawVerificationLabel(value),
  }));
}
