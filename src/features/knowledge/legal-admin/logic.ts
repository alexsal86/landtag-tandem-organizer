import {
  lawCompletenessLabel,
  lawVerificationLabel,
  lawVersionKindLabel,
  lawVersionStatusLabel,
} from "../lawLabels";
import type { ExistingActSnapshot, ImportHint, LegalImportPreparation } from "../legal-import/adapters/types";
import { sourceRegistry } from "../legal-import/adapters/sources/registry";
import type {
  AdminHyphenationIssue,
  AdminImportSummary,
  AdminProvision,
  AdminSourceRow,
  AdminSourceView,
  AdminVersion,
} from "./types";

export const HYPHENATION_ISSUE_LABELS: Record<AdminHyphenationIssue, string> = {
  hyphenation_space: "Bindestrich mit Leerzeichen",
  hyphenation_missing: "Fehlender Bindestrich zwischen klein und groß",
  hyphenation_split_word: "Getrenntes Wort vor typischem Wortende",
  hyphenation_dangling: "Offener Bindestrich am Normende",
};

export const HYPHENATION_ISSUES: AdminHyphenationIssue[] = [
  "hyphenation_space",
  "hyphenation_missing",
  "hyphenation_split_word",
  "hyphenation_dangling",
];

export const hyphenationIssueLabel = (issue: string): string =>
  HYPHENATION_ISSUES.includes(issue as AdminHyphenationIssue)
    ? HYPHENATION_ISSUE_LABELS[issue as AdminHyphenationIssue]
    : issue;

/**
 * Eine Korrektur braucht eine Begründung (3–1000 Zeichen) und einen
 * geänderten Wortlaut; sonst wird kein Schreibvorgang angeboten.
 */
export const hyphenationCorrectionProblem = (input: {
  originalText: string;
  text: string;
  reason: string;
}): string | null => {
  if (input.text.trim().length === 0) return "Der Normtext darf nicht leer sein.";
  if (input.text === input.originalText) return "Der Wortlaut ist unverändert.";
  const reason = input.reason.trim();
  if (reason.length < 3) return "Die Begründung muss mindestens 3 Zeichen lang sein.";
  if (reason.length > 1000) return "Die Begründung darf höchstens 1000 Zeichen lang sein.";
  return null;
};

export const LEGAL_ADMIN_TABS = [
  "overview",
  "acts",
  "import",
  "quality",
  "conflicts",
  "hyphenation",
  "history",
  "usage",
  "sources",
] as const;
export type LegalAdminTab = (typeof LEGAL_ADMIN_TABS)[number];

export const ADMIN_IMPORT_MAX_BYTES = 15 * 1024 * 1024;
export const ADMIN_IMPORT_EXTENSIONS = ["json", "xml"] as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: string | null | undefined): boolean =>
  UUID_PATTERN.test((value ?? "").trim());

export const normalizeAdminTab = (value: string | null | undefined): LegalAdminTab =>
  LEGAL_ADMIN_TABS.includes(value as LegalAdminTab) ? (value as LegalAdminTab) : "overview";

export const fileExtension = (name: string): string =>
  name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";

export type ImportFileCheck =
  | { ok: true; extension: "json" | "xml" }
  | { ok: false; error: string };

/**
 * Prüft nur Dateityp und -größe vor dem Einlesen. Die eigentliche
 * Inhaltsprüfung (XML ohne DTD, JSON-Schema, ZIP-Grenzen) übernimmt der
 * vorhandene Importvalidator.
 */
export const validateImportFile = (file: { name: string; size: number }): ImportFileCheck => {
  const extension = fileExtension(file.name);
  if (!ADMIN_IMPORT_EXTENSIONS.includes(extension as "json" | "xml")) {
    return {
      ok: false,
      error: `Nur JSON- (legal-act-import/v1) und XML-Dateien sind in diesem Assistenten zugelassen. Erkannt: .${extension || "ohne Endung"}.`,
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: "Die Datei ist leer." };
  }
  if (file.size > ADMIN_IMPORT_MAX_BYTES) {
    return {
      ok: false,
      error: `Die Datei ist größer als ${formatBytes(ADMIN_IMPORT_MAX_BYTES)} und wird nicht eingelesen.`,
    };
  }
  return { ok: true, extension: extension as "json" | "xml" };
};

export const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes < 0) return "unbekannt";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const formatAdminDate = (value: string | null | undefined): string => {
  if (!value) return "nicht hinterlegt";
  const parsed = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
};

export const formatAdminDateTime = (value: string | null | undefined): string => {
  if (!value) return "nicht hinterlegt";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
};

export const JURISDICTION_LABELS: Record<string, string> = {
  bund: "Bund",
  land: "Land",
  kommune: "Kommune",
  eu: "Europäische Union",
  international: "International",
  sonstige: "Sonstige",
};

export const ACT_TYPE_LABELS: Record<string, string> = {
  gesetz: "Gesetz",
  rechtsverordnung: "Rechtsverordnung",
  satzung: "Satzung",
  verwaltungsvorschrift: "Verwaltungsvorschrift",
  verordnung_eu: "EU-Verordnung",
  richtlinie_eu: "EU-Richtlinie",
  staatsvertrag: "Staatsvertrag",
  verwaltungsabkommen: "Verwaltungsabkommen",
  sonstiges: "Sonstiges",
};

export const sourceLabel = (sourceKey: string | null | undefined): string => {
  if (!sourceKey) return "Quelle unbekannt";
  if (isSyntheticLegalSource({ sourceKey })) return "Synthetische Testdaten";
  return sourceRegistry.find((source) => source.sourceKey === sourceKey)?.label ?? sourceKey;
};

export const jurisdictionLabel = (value: string | null | undefined): string =>
  (value && JURISDICTION_LABELS[value]) || "Unbekannter Geltungsbereich";

export const actTypeLabel = (value: string | null | undefined): string =>
  (value && ACT_TYPE_LABELS[value]) || "Nicht klassifiziert";

/** Anzeige aus dem gemeinsamen Fachmodul; die Namen der Verwaltung bleiben. */
export const versionKindLabel = lawVersionKindLabel;
export const versionStatusLabel = lawVersionStatusLabel;
export const completenessLabel = lawCompletenessLabel;
export const verificationLabel = lawVerificationLabel;

export const importStatusLabel = (value: string): string => {
  switch (value) {
    case "applied":
      return "Übernommen";
    case "unchanged":
      return "Unverändert";
    case "conflict":
      return "Konflikt";
    case "failed":
      return "Fehlgeschlagen";
    case "superseded":
      return "Durch Purge ersetzt";
    default:
      return value || "Unbekannt";
  }
};

export const sourceStatusLabel = (value: string): string => {
  switch (value) {
    case "active":
      return "Aktiv";
    case "manual_only":
      return "Nur manuell";
    case "prepared":
      return "Vorbereitet";
    case "blocked":
      return "Gesperrt";
    default:
      return value || "Unbekannt";
  }
};

export const usageClassLabel = (value: string): string => {
  switch (value) {
    case "allowed":
      return "Nutzung freigegeben";
    case "permission_required":
      return "Freigabe erforderlich";
    case "manual_only":
      return "Nur manuelle Bereitstellung";
    case "blocked":
      return "Gesperrt";
    default:
      return value || "Unbekannt";
  }
};

export const conflictKindLabel = (value: string | null | undefined): string => {
  switch (value) {
    case "duplicate":
      return "Doppelte Fassung";
    case "contradiction":
      return "Widersprüchliche Fassungen";
    case "incomplete":
      return "Unvollständige Fassung";
    default:
      return "Unbekannter Konflikt";
  }
};

export const conflictStatusLabel = (value: string | null | undefined): string => {
  switch (value) {
    case "open":
      return "Offen";
    case "in_review":
      return "In Prüfung";
    case "resolved":
      return "Geklärt";
    case "dismissed":
      return "Verworfen";
    default:
      return value || "Unbekannt";
  }
};

export const conflictEventLabel = (value: string | null | undefined): string => {
  switch (value) {
    case "opened":
      return "Prüffall eröffnet";
    case "status_changed":
      return "Status geändert";
    case "assigned":
      return "Übernommen";
    case "note":
      return "Begründung ergänzt";
    default:
      return value || "Ereignis";
  }
};

export const qualityUpdateReasonLabel = (value: string | null | undefined): string => {
  switch (value) {
    case "no_current_version":
      return "Keine geltende veröffentlichte Fassung";
    case "newer_unpublished":
      return "Neuere unveröffentlichte Fassung vorhanden";
    case "outdated":
      return "Seit über zwölf Monaten nicht aktualisiert";
    default:
      return "Aktualisierung prüfen";
  }
};

export const identityKindLabel = (value: string | null | undefined): string => {
  switch (value) {
    case "new":
      return "Neue Rechtsvorschrift";
    case "new_version":
      return "Neue Fassung einer vorhandenen Rechtsvorschrift";
    case "identical":
      return "Identischer Datenstand";
    case "same_version_other_source":
      return "Gleiche Fassung aus anderer Quelle";
    case "potential_duplicate":
      return "Potenzielle Dublette";
    case "amendment":
      return "Änderungsgesetz";
    case "uncertain":
      return "Unklare Zuordnung";
    default:
      return "Identität nicht geprüft";
  }
};

/**
 * Synthetische Testdaten bleiben dauerhaft erkennbar. Es werden nur die
 * Quelle und die dokumentierte Nutzungsgrundlage geprüft, nicht Titel oder
 * Wissensinhalte.
 */
export const isSyntheticLegalSource = (input: {
  sourceKey?: string | null;
  usageBasis?: string | null;
}): boolean => {
  const key = (input.sourceKey ?? "").toLowerCase();
  const basis = (input.usageBasis ?? "").toLowerCase();
  return key.startsWith("synthetic/") || key === "synthetic" || basis.includes("synthetic");
};

export const isVersionHistorical = (version: Pick<AdminVersion, "valid_to">, today = todayIso()): boolean =>
  Boolean(version.valid_to && version.valid_to <= today);

export const isVersionFuture = (
  version: Pick<AdminVersion, "valid_from" | "status">,
  today = todayIso(),
): boolean => version.status === "future" || version.valid_from > today;

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export type ProvisionNode = {
  provision: AdminProvision;
  children: ProvisionNode[];
};

/** Baut die Hierarchie ausschließlich aus den gelieferten Elternbeziehungen. */
export const buildProvisionTree = (provisions: readonly AdminProvision[]): ProvisionNode[] => {
  const nodes = new Map<string, ProvisionNode>();
  for (const provision of provisions) {
    nodes.set(provision.id, { provision, children: [] });
  }
  const roots: ProvisionNode[] = [];
  for (const provision of provisions) {
    const node = nodes.get(provision.id);
    if (!node) continue;
    const parent = provision.parent_provision_id ? nodes.get(provision.parent_provision_id) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
};

/**
 * Alle ausdrücklich zu bestätigenden Codes in stabiler Reihenfolge. Enthält
 * ein Code keinen eigenen Hinweis, wird er verständlich benannt, damit keine
 * Bestätigung stillschweigend fehlt.
 */
export const confirmationHints = (
  preparation: Pick<LegalImportPreparation, "confirmationCodes" | "hints">,
): ImportHint[] => {
  const result: ImportHint[] = [];
  const seen = new Set<string>();
  for (const code of preparation.confirmationCodes) {
    if (seen.has(code)) continue;
    seen.add(code);
    const hint = preparation.hints.find((entry) => entry.code === code);
    result.push(
      hint ?? {
        code,
        severity: "warning",
        message: `Der Hinweis „${code}“ muss vor der Übernahme bestätigt werden.`,
        requiresConfirmation: true,
      },
    );
  }
  return result;
};

export const missingFieldLabel = (field: string): string => {
  switch (field) {
    case "title":
      return "Gesetzestitel";
    case "valid_from":
      return "Inkrafttreten";
    case "document_kind":
      return "Dokumentart";
    case "version_kind":
      return "Fassungsart";
    case "official_reference":
      return "Amtliche Fundstelle und Verkündungsdatum";
    case "usage_basis":
      return "Nutzungsgrundlage";
    case "canonical_key":
      return "Kanonischer Schlüssel";
    case "provisions":
      return "Normen";
    default:
      return field;
  }
};

export const identitySnapshotFromRpc = (value: unknown): ExistingActSnapshot | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.canonicalKey !== "string" || typeof record.title !== "string") return null;
  const versions = Array.isArray(record.versions)
    ? record.versions.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const version = entry as Record<string, unknown>;
        if (
          typeof version.versionKind !== "string" ||
          typeof version.versionLabel !== "string" ||
          typeof version.validFrom !== "string" ||
          typeof version.contentHash !== "string" ||
          typeof version.sourceKey !== "string"
        ) {
          return [];
        }
        return [{
          versionKind: version.versionKind,
          versionLabel: version.versionLabel,
          validFrom: version.validFrom,
          validTo: typeof version.validTo === "string" ? version.validTo : null,
          contentHash: version.contentHash,
          sourceKey: version.sourceKey,
          sourceDocumentId: typeof version.sourceDocumentId === "string" ? version.sourceDocumentId : null,
          isPublished: version.isPublished === true,
        }];
      })
    : [];
  const identifiers = Array.isArray(record.externalIdentifiers)
    ? record.externalIdentifiers.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const identifier = entry as Record<string, unknown>;
        return typeof identifier.scheme === "string" && typeof identifier.value === "string"
          ? [{ scheme: identifier.scheme, value: identifier.value }]
          : [];
      })
    : [];
  return {
    canonicalKey: record.canonicalKey,
    jurisdiction: typeof record.jurisdiction === "string" ? record.jurisdiction : "sonstige",
    title: record.title,
    shortTitle: typeof record.shortTitle === "string" ? record.shortTitle : record.title,
    officialAbbreviation: typeof record.officialAbbreviation === "string" ? record.officialAbbreviation : null,
    officialReference: typeof record.officialReference === "string" ? record.officialReference : null,
    externalIdentifiers: identifiers,
    versions,
  };
};

export const SYNTHETIC_SOURCE: AdminSourceRow = {
  source_key: "synthetic/legal-corpus/v1",
  label: "Synthetische Testdaten",
  publisher: "LandtagsOS-Testsystem",
  status: "manual_only",
  usage_class: "manual_only",
  usage_basis: "synthetic-test-data",
  terms_url: null,
  attribution: "Synthetische Testdaten; kein amtlicher Gesetzestext.",
  formats: ["json", "xml", "pdf", "text", "docx", "zip"],
  history_scope: "none",
  identifier_schemes: ["sha256"],
  adapter_key: "manual/upload:v1",
  adapter_version: "1.0.0",
  reason: "Ausschließlich für Tests und Vorführungen. Nicht als reale Rechtsquelle verwenden.",
  last_reviewed_at: null,
};

const limitationsFor = (row: AdminSourceRow): string[] => {
  const values = [row.reason ?? ""];
  const registryEntry = sourceRegistry.find((source) => source.sourceKey === row.source_key);
  if (registryEntry?.reason) values.push(registryEntry.reason);
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
};

/**
 * Führt den persistenten Quellenstand mit dem typisierten Code-Register
 * zusammen. Die Datenbank bleibt führend; fehlende Einträge werden aus dem
 * Register ergänzt, damit die Oberfläche keine Quelle verschweigt.
 */
export const buildSourceViews = (rows: readonly AdminSourceRow[]): AdminSourceView[] => {
  const byKey = new Map<string, AdminSourceRow>();
  for (const row of rows) byKey.set(row.source_key, row);
  for (const entry of sourceRegistry) {
    if (byKey.has(entry.sourceKey)) continue;
    byKey.set(entry.sourceKey, {
      source_key: entry.sourceKey,
      label: entry.label,
      publisher: entry.publisher,
      status: entry.status,
      usage_class: entry.usageClass,
      usage_basis: entry.usageBasis,
      terms_url: entry.termsUrl ?? null,
      attribution: entry.attribution,
      formats: [...entry.formats],
      history_scope: entry.historyScope,
      identifier_schemes: [...entry.identifierSchemes],
      adapter_key: null,
      adapter_version: null,
      reason: entry.reason ?? null,
      last_reviewed_at: null,
    });
  }
  if (!byKey.has(SYNTHETIC_SOURCE.source_key)) {
    byKey.set(SYNTHETIC_SOURCE.source_key, SYNTHETIC_SOURCE);
  }
  return [...byKey.values()]
    .map((row) => ({
      ...row,
      synthetic: isSyntheticLegalSource({ sourceKey: row.source_key, usageBasis: row.usage_basis }),
      limitations: limitationsFor(row),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "de"));
};

export const safeHttpUrl = (value: string | null | undefined): string | null => {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
};

export const pageForOffset = (offset: number, limit: number): number =>
  Math.max(0, Math.floor(offset / Math.max(limit, 1)));

export const describeImportSummary = (summary: AdminImportSummary | null | undefined): string => {
  if (!summary) return "Keine Zählwerte protokolliert.";
  const parts: string[] = [];
  if (typeof summary.provisions === "number") parts.push(`${summary.provisions} Normen`);
  if (typeof summary.provisions_created === "number" && summary.provisions_created > 0) {
    parts.push(`${summary.provisions_created} neu`);
  }
  if (typeof summary.provisions_replaced === "number" && summary.provisions_replaced > 0) {
    parts.push(`${summary.provisions_replaced} ersetzt`);
  }
  if (typeof summary.conflicts === "number" && summary.conflicts > 0) {
    parts.push(`${summary.conflicts} Konflikte`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Keine Zählwerte protokolliert.";
};
