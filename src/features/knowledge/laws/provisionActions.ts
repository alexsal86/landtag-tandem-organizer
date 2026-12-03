import type { LegalActVersion, LegalProvisionVersion } from "./types";

export interface LawProvisionActionContext {
  lawId: string;
  provisionId: string;
  provisionVersionId: string;
  provisionLabel: string;
  versionLabel: string;
  legalAsOf: string;
}

function dateOnly(value: string | null | undefined): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value ?? "");
  return match?.[1] ?? "";
}

/**
 * Ein Rechtsstand wird nur vorausgefüllt, wenn die gelesene Fassung
 * abgeschlossen ist. Eine laufende oder zukünftige Fassung hat keinen
 * eindeutigen einzelnen Rechtsstand; dort bleibt das Feld bewusst leer.
 */
export function lawProvisionLegalAsOf(
  version: Pick<LegalActVersion, "status" | "valid_from" | "valid_to">,
): string {
  if (version.status === "future" || !version.valid_to) return "";
  return dateOnly(version.valid_from);
}

export function lawProvisionActionContext(
  lawId: string,
  provision: Pick<LegalProvisionVersion, "provision_id" | "label" | "heading">,
  version: Pick<
    LegalActVersion,
    "id" | "version_label" | "status" | "valid_from" | "valid_to"
  >,
): LawProvisionActionContext {
  const heading = provision.heading?.trim();
  return {
    lawId,
    provisionId: provision.provision_id,
    provisionVersionId: version.id,
    provisionLabel: heading
      ? `${provision.label} – ${heading}`
      : provision.label,
    versionLabel: version.version_label,
    legalAsOf: lawProvisionLegalAsOf(version),
  };
}

export function lawProvisionKnowledgeCountLabel(
  count: { visible_count: number; open_count: number } | undefined,
): string {
  if (!count) return "";
  const visible = Math.max(0, count.visible_count);
  const open = Math.max(0, count.open_count);
  if (visible === 0 && open === 0) return "";
  if (open === 0) {
    return `${visible} ${visible === 1 ? "Wissenseintrag" : "Wissenseinträge"}`;
  }
  return `${visible} ${visible === 1 ? "Wissenseintrag" : "Wissenseinträge"}, ${open} offen`;
}
