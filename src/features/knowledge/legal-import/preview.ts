import type { LegalActImportDocument } from "./contract";
import type {
  ActIdentityAssessment,
  BlockKind,
  LegalImportPreparationStatus,
} from "./adapters/types";

/**
 * Reine Prüfregeln für die Importvorschau. Sie erklären, was der Importer
 * erkannt hat, ohne etwas zu verändern: Normstruktur, Fassungsdaten und
 * Abweichungen zum vorhandenen Bestand. Der Assistent zeigt daraus einen
 * Prüfbericht vor der ausdrücklichen Übernahme.
 */

export type ImportFindingSeverity = "info" | "warning" | "error";

export type ImportPreviewFinding = {
  code: string;
  severity: ImportFindingSeverity;
  message: string;
};

export type ImportStructureSummary = {
  provisions: number;
  paragraphs: number;
  articles: number;
  structural: number;
  maxDepth: number;
  excludedAnnotations: number;
  findings: ImportPreviewFinding[];
};

export type ImportVersionSummary = {
  validFrom: string | null;
  validTo: string | null;
  promulgatedOn: string | null;
  versionLabel: string | null;
  versionKind: string | null;
  completeness: string | null;
  phase: "future" | "current" | "historical" | "unknown";
  findings: ImportPreviewFinding[];
};

export type ImportDeviation = ImportPreviewFinding & {
  /** `identity` = Dubletten-/Zuordnungsprüfung, `version` = Fassungsdaten. */
  area: "identity" | "version" | "source";
};

export type ImportPreviewAnalysis = {
  structure: ImportStructureSummary;
  version: ImportVersionSummary;
  deviations: ImportDeviation[];
  /** Fehler, die eine Übernahme fachlich ausschließen. */
  blocking: boolean;
};

export type AnalyzeImportPreviewInput = {
  document: LegalActImportDocument | null;
  outline: ReadonlyArray<{
    label: string;
    heading: string | null;
    type: string;
    depth: number;
    page: number | null;
  }>;
  annotations: ReadonlyArray<{ kind: BlockKind | string; text: string; page: number | null }>;
  identity: ActIdentityAssessment | null;
  status: LegalImportPreparationStatus;
  /** Prüfdatum im Format YYYY-MM-DD; im Test fest setzbar. */
  today?: string;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isIsoDate = (value: string | null | undefined): value is string =>
  Boolean(value && ISO_DATE.test(value));

const numericLabel = (label: string): number | null => {
  const match = label.match(/(\d+[a-z]?)\s*$/i);
  if (!match) return null;
  const number = Number.parseInt(match[1], 10);
  return Number.isFinite(number) ? number : null;
};

const countProvisions = (
  nodes: LegalActImportDocument["provisions"],
  depth = 1,
  acc = { provisions: 0, paragraphs: 0, articles: 0, structural: 0, maxDepth: 0 },
): typeof acc => {
  for (const node of nodes) {
    acc.provisions += 1;
    acc.maxDepth = Math.max(acc.maxDepth, depth);
    if (node.provision_type === "paragraph") acc.paragraphs += 1;
    else if (node.provision_type === "article") acc.articles += 1;
    else if (["part", "chapter", "section", "subsection"].includes(node.provision_type)) {
      acc.structural += 1;
    }
    countProvisions(node.children ?? [], depth + 1, acc);
  }
  return acc;
};

const structureFindings = (input: {
  provisions: number;
  paragraphs: number;
  maxDepth: number;
  outline: AnalyzeImportPreviewInput["outline"];
}): ImportPreviewFinding[] => {
  const findings: ImportPreviewFinding[] = [];
  if (input.provisions === 0) {
    findings.push({
      code: "no_provisions",
      severity: "error",
      message: "Es wurden keine Normen erkannt. Der Wortlaut muss vor der Übernahme geprüft werden.",
    });
    return findings;
  }
  if (input.paragraphs === 0) {
    findings.push({
      code: "no_paragraph_labels",
      severity: "warning",
      message:
        "Es wurden keine Paragraphen erkannt. Bei Artikeln oder fortlaufendem Text ist das zulässig; andernfalls die Gliederung prüfen.",
    });
  }

  const labels = new Map<string, number>();
  for (const entry of input.outline) {
    const key = entry.label.trim().toLowerCase();
    if (!key) continue;
    labels.set(key, (labels.get(key) ?? 0) + 1);
  }
  const duplicates = [...labels.entries()].filter(([, count]) => count > 1);
  if (duplicates.length > 0) {
    findings.push({
      code: "duplicate_labels",
      severity: "warning",
      message: `${duplicates.length} Bezeichnung${duplicates.length === 1 ? " wird" : "en werden"} mehrfach verwendet (${duplicates
        .slice(0, 3)
        .map(([label]) => label)
        .join(", ")}). Die Normschlüssel wurden nummeriert; die Zuordnung ist zu prüfen.`,
    });
  }

  const numbers = input.outline
    .filter((entry) => entry.type === "paragraph")
    .map((entry) => numericLabel(entry.label))
    .filter((value): value is number => value !== null)
    .sort((a, b) => a - b);
  const gaps: string[] = [];
  for (let index = 1; index < numbers.length; index += 1) {
    if (numbers[index] - numbers[index - 1] > 1) {
      gaps.push(`§ ${numbers[index - 1]} → § ${numbers[index]}`);
    }
  }
  if (gaps.length > 0) {
    findings.push({
      code: "numbering_gap",
      severity: "warning",
      message: `Mögliche Lücke in der Paragraphenfolge: ${gaps.slice(0, 3).join(", ")}. Fehlende Normen werden nicht ergänzt.`,
    });
  }

  if (input.maxDepth > 4) {
    findings.push({
      code: "deep_structure",
      severity: "info",
      message: `Die Gliederung reicht ${input.maxDepth} Ebenen tief. Die Vorschau zeigt die erkannte Hierarchie.`,
    });
  }
  return findings;
};

const versionFindings = (input: {
  validFrom: string | null;
  validTo: string | null;
  promulgatedOn: string | null;
  officialReference: string | null;
  versionKind: string | null;
  completeness: string | null;
  today: string;
}): ImportPreviewFinding[] => {
  const findings: ImportPreviewFinding[] = [];
  if (!input.validFrom) {
    findings.push({
      code: "valid_from_missing",
      severity: "error",
      message: "Das Inkrafttreten ist nicht belegt. Das Abrufdatum wird nicht als Rechtsstand übernommen.",
    });
  }
  if (input.validFrom && input.validTo && input.validTo <= input.validFrom) {
    findings.push({
      code: "invalid_interval",
      severity: "error",
      message: "Das Außerkrafttreten liegt nicht nach dem Inkrafttreten.",
    });
  }
  if (input.validFrom && input.validFrom > input.today) {
    findings.push({
      code: "future_version",
      severity: "info",
      message: "Die Fassung tritt erst in der Zukunft in Kraft.",
    });
  }
  if (input.validTo && input.validTo <= input.today) {
    findings.push({
      code: "historical_version",
      severity: "info",
      message: "Die Fassung ist bereits außer Kraft; sie wird als historische Fassung geführt.",
    });
  }
  if (
    input.promulgatedOn &&
    input.validFrom &&
    input.promulgatedOn > input.validFrom
  ) {
    findings.push({
      code: "promulgation_after_valid_from",
      severity: "warning",
      message: "Das Verkündungsdatum liegt nach dem Inkrafttreten. Beide Angaben prüfen.",
    });
  }
  if (input.versionKind === "official_promulgation" && !input.officialReference) {
    findings.push({
      code: "official_reference_missing",
      severity: "warning",
      message: "Für eine amtliche Verkündung fehlt die Fundstelle.",
    });
  }
  if (input.completeness === "partial" || input.completeness === "unknown") {
    findings.push({
      code: "version_incomplete",
      severity: "warning",
      message: "Die Fassung ist als unvollständig oder mit unbekannter Vollständigkeit gekennzeichnet.",
    });
  }
  return findings;
};

export const analyzeImportPreview = (
  input: AnalyzeImportPreviewInput,
): ImportPreviewAnalysis => {
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  const counts = input.document
    ? countProvisions(input.document.provisions)
    : {
        provisions: input.outline.length,
        paragraphs: input.outline.filter((entry) => entry.type === "paragraph").length,
        articles: input.outline.filter((entry) => entry.type === "article").length,
        structural: input.outline.filter((entry) =>
          ["part", "chapter", "section", "subsection"].includes(entry.type),
        ).length,
        maxDepth: input.outline.reduce((max, entry) => Math.max(max, entry.depth), 0),
      };

  const version = input.document?.version;
  const validFrom = version?.valid_from ?? null;
  const validTo = version?.valid_to ?? null;
  const promulgatedOn = version?.promulgated_on ?? null;
  const versionLabel = version?.version_label ?? null;
  const versionKind = version?.version_kind ?? null;
  const completeness = version?.completeness ?? null;

  const versionChecks = versionFindings({
    validFrom,
    validTo,
    promulgatedOn,
    officialReference: version?.official_reference ?? null,
    versionKind,
    completeness,
    today,
  });

  const phase: ImportVersionSummary["phase"] = !isIsoDate(validFrom)
    ? "unknown"
    : validFrom > today
      ? "future"
      : validTo && validTo <= today
        ? "historical"
        : "current";

  const deviations: ImportDeviation[] = [];
  const identity = input.identity;
  if (!identity && input.status === "ready") {
    deviations.push({
      area: "identity",
      code: "identity_unchecked",
      severity: "warning",
      message:
        "Der vorhandene Bestand wurde nicht geladen. Eine Dublette kann deshalb nicht ausgeschlossen werden.",
    });
  }
  if (identity) {
    if (identity.kind === "potential_duplicate") {
      deviations.push({
        area: "identity",
        code: "potential_duplicate",
        severity: "error",
        message: `Der Importer erkennt eine mögliche Dublette${
          identity.matchedCanonicalKey ? ` (${identity.matchedCanonicalKey})` : ""
        }. ${identity.reasons.join(" ")}`,
      });
    } else if (identity.kind === "same_version_other_source") {
      deviations.push({
        area: "identity",
        code: "same_version_other_source",
        severity: "warning",
        message:
          "Derselbe Datenstand existiert bereits aus einer anderen Quelle. Die Übernahme ist ausdrücklich zu bestätigen.",
      });
    } else if (identity.kind === "uncertain") {
      deviations.push({
        area: "identity",
        code: "uncertain_assignment",
        severity: "error",
        message: `Für denselben Fassungszeitraum existiert bereits ein abweichender Datenstand. ${identity.reasons.join(" ")}`,
      });
    } else if (identity.kind === "amendment") {
      deviations.push({
        area: "identity",
        code: "amendment_without_act",
        severity: "warning",
        message:
          "Ein Änderungsgesetz ist keinem Stammgesetz zugeordnet. Die Fassung wird getrennt geführt.",
      });
    } else if (identity.kind === "new_version" && identity.matchedCanonicalKey) {
      deviations.push({
        area: "identity",
        code: "new_version_of_existing_act",
        severity: "info",
        message: `Neue Fassung der bekannten Rechtsvorschrift ${identity.matchedCanonicalKey}.`,
      });
    }
  }

  if (version) {
    if (!version.source_url) {
      deviations.push({
        area: "source",
        code: "source_url_missing",
        severity: "warning",
        message:
          "Der Entwurf enthält keine Quell-URL. Die Herkunft muss in der fachlichen Prüfung belegt werden.",
      });
    }
    if (!versionLabel) {
      deviations.push({
        area: "version",
        code: "version_label_missing",
        severity: "warning",
        message: "Die Fassung besitzt keine Bezeichnung.",
      });
    }
  }

  const structure = {
    provisions: counts.provisions,
    paragraphs: counts.paragraphs,
    articles: counts.articles,
    structural: counts.structural,
    maxDepth: counts.maxDepth,
    excludedAnnotations: input.annotations.filter((entry) =>
      ["toc", "commentary", "editorial_note", "official_reasoning", "source_metadata"].includes(
        entry.kind,
      ),
    ).length,
    findings: structureFindings({
      provisions: counts.provisions,
      paragraphs: counts.paragraphs,
      maxDepth: counts.maxDepth,
      outline: input.outline,
    }),
  };

  const summary: ImportVersionSummary = {
    validFrom,
    validTo,
    promulgatedOn,
    versionLabel,
    versionKind,
    completeness,
    phase,
    findings: versionChecks,
  };

  const blocking = [...structure.findings, ...versionChecks].some(
    (finding) => finding.severity === "error",
  );

  return { structure, version: summary, deviations, blocking };
};

export const importPreviewPhaseLabel = (
  phase: ImportVersionSummary["phase"],
): string => {
  switch (phase) {
    case "future":
      return "Noch nicht in Kraft";
    case "current":
      return "Geltende Fassung";
    case "historical":
      return "Historische Fassung";
    default:
      return "Rechtsstand unbekannt";
  }
};

export const importPreviewSeverityLabel = (
  severity: ImportFindingSeverity,
): string => (severity === "error" ? "Fehler" : severity === "warning" ? "Hinweis" : "Info");
