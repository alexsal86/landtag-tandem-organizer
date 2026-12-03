import type {
  LegalActVersionSummary,
  LawProvisionKnowledgeRelation,
} from "./types";
import {
  flattenLawTextTree,
  lawTextProvisionTitle,
  type LawTextTreeNode,
} from "./reader";

export interface LawProvisionPickerOption {
  provisionId: string;
  canonicalKey: string;
  label: string;
  heading: string | null;
  depth: number;
}

/**
 * Die Auswahl ist bewusst hierarchisch sortiert, verwendet aber die
 * dauerhafte provision_id als Wert. Eine Nummer oder ein Label allein ist
 * keine Identität und wird nie automatisch übernommen.
 */
export function lawProvisionPickerOptions(
  nodes: readonly LawTextTreeNode[],
): LawProvisionPickerOption[] {
  const options: LawProvisionPickerOption[] = [];
  const visit = (items: readonly LawTextTreeNode[], depth: number) => {
    for (const item of items) {
      options.push({
        provisionId: item.provision.provision_id,
        canonicalKey: item.provision.canonical_key,
        label: lawTextProvisionTitle(item.provision),
        heading: item.provision.heading,
        depth,
      });
      visit(item.children, depth + 1);
    }
  };
  visit(nodes, 0);
  return options;
}

/** Die gewählte Fassung oder die erste veröffentlichte Fassung, nie geraten. */
export function lawProvisionPickerVersion(
  versions: readonly LegalActVersionSummary[],
  versionId: string,
): LegalActVersionSummary | null {
  const selected = versionId
    ? versions.find((version) => version.id === versionId)
    : null;
  return selected ?? versions[0] ?? null;
}

export function lawProvisionPickerOptionExists(
  options: readonly LawProvisionPickerOption[],
  provisionId: string,
): boolean {
  return options.some((option) => option.provisionId === provisionId);
}

function normalizeProvisionReference(value: string): string {
  return value.toLocaleLowerCase("de").replace(/\s+/g, "").trim();
}

/**
 * Ein Treffer wird ausschließlich als Bestätigungsvorschlag angeboten. Bei
 * mehreren identischen Labels bleibt der Vorschlag leer, weil eine Nummer
 * allein keine Identität belegt.
 */
export function lawProvisionPickerSuggestion(
  options: readonly LawProvisionPickerOption[],
  reference: string,
): LawProvisionPickerOption | null {
  const key = normalizeProvisionReference(reference);
  if (!key) return null;
  const matches = options.filter((option) => {
    const label = normalizeProvisionReference(option.label);
    const bareLabel = normalizeProvisionReference(
      option.label.split(/\s+[–-]\s+/)[0] ?? option.label,
    );
    return label === key || bareLabel === key;
  });
  return matches.length === 1 ? matches[0] : null;
}

export function lawProvisionPickerIndent(depth: number): string {
  return "— ".repeat(Math.max(0, depth));
}

export function lawProvisionKnowledgeRelationLabel(
  relation: LawProvisionKnowledgeRelation,
): string {
  switch (relation) {
    case "selected_version":
      return "Zur ausgewählten Fassung";
    case "other_version":
      return "Zu anderen Fassungen";
    default:
      return "Ohne eindeutigen Fassungsbezug";
  }
}

export function lawProvisionKnowledgeRelationDescription(
  relation: LawProvisionKnowledgeRelation,
): string {
  switch (relation) {
    case "selected_version":
      return "Diese Beiträge beziehen sich ausdrücklich auf die gerade gelesene Normfassung.";
    case "other_version":
      return "Diese Beiträge beziehen sich auf dieselbe dauerhafte Norm, aber auf eine andere historische Fassung.";
    default:
      return "Diese Beiträge beziehen sich auf die dauerhafte Normidentität, ohne eine konkrete Fassung festzulegen.";
  }
}

/**
 * Nur für die Anzeige: die Reihenfolge der gefilterten Normen bleibt erhalten,
 * leere Gruppen werden nicht konstruiert.
 */
export function groupLawProvisionKnowledge<
  T extends { relation: LawProvisionKnowledgeRelation },
>(items: readonly T[]): Array<{
  relation: LawProvisionKnowledgeRelation;
  items: T[];
}> {
  return (
    [
      "selected_version",
      "other_version",
      "no_version",
    ] as const
  )
    .map((relation) => ({
      relation,
      items: items.filter((item) => item.relation === relation),
    }))
    .filter((group) => group.items.length > 0);
}

/** Für stabile Anzeigen in Auswahl und Verlauf; nutzt nur bestätigte IDs. */
export function lawProvisionPickerSelectionLabel(
  options: readonly LawProvisionPickerOption[],
  provisionId: string,
  versionLabel?: string | null,
): string {
  const option = options.find((item) => item.provisionId === provisionId);
  if (!option) return versionLabel?.trim() || "Keine Norm ausgewählt";
  return versionLabel?.trim()
    ? `${option.label} · ${versionLabel.trim()}`
    : option.label;
}

/** Schützt die reine Auswahl vor einem veralteten Fassungsbezug. */
export function lawProvisionPickerSelectionStillValid(
  nodes: readonly LawTextTreeNode[],
  provisionId: string,
): boolean {
  if (!provisionId) return true;
  return flattenLawTextTree(nodes).some(
    (provision) => provision.provision_id === provisionId,
  );
}
