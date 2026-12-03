import {
  LEGAL_ACT_IMPORT_SCHEMA_VERSION,
  LEGAL_ACT_IMPORT_FORMAT,
  validateLegalActImport,
  type LegalActImportDocument,
  type LegalActImportProvision,
} from "../contract";
import { canonicalizeJson, sha256Hex } from "../pipeline";
import type {
  ActClassification,
  DraftProvision,
  ExtractedDocument,
  ExtractedMetadata,
  ImportHint,
  ImportProvenance,
  LegalActType,
  LegalImportJurisdiction,
  RawArtifact,
  SourceDescriptor,
} from "./types";
import { proposeCanonicalKey, slugForKey } from "./structure/metadata";
import { normalizeWhitespace } from "./structure/normalize";

export const LEGAL_IMPORT_ADAPTER_VERSION = "1.0.0" as const;

export type MetadataOverrides = Partial<Pick<
  ExtractedMetadata,
  | "title"
  | "shortTitle"
  | "abbreviation"
  | "jurisdiction"
  | "actType"
  | "language"
  | "officialReference"
  | "gliederungsnummer"
  | "promulgatedOn"
  | "validFrom"
  | "validTo"
  | "versionLabel"
  | "status"
  | "documentKind"
  | "sourceDocumentId"
  | "publisher"
  | "sourceUrl"
  | "isOfficial"
>> & { canonicalKey?: string };

const shortTitleOf = (metadata: ExtractedMetadata): string =>
  (metadata.abbreviation || metadata.shortTitle || metadata.title || "Rechtsvorschrift").slice(0, 160);

const legalFamilyOf = (jurisdiction: LegalImportJurisdiction): ActClassification["legalFamily"] => {
  if (jurisdiction === "eu") return "eu";
  if (jurisdiction === "international") return "international";
  if (jurisdiction === "bund" || jurisdiction === "land" || jurisdiction === "kommune") return "de";
  return "other";
};

export const classifyAct = (metadata: ExtractedMetadata): ActClassification => {
  const jurisdiction = metadata.jurisdiction ?? "sonstige";
  return {
    actType: (metadata.actType ?? "sonstiges") as LegalActType,
    language: metadata.language ?? "de",
    legalFamily: legalFamilyOf(jurisdiction),
  };
};

const versionKindFor = (
  kind: ExtractedMetadata["documentKind"],
): "official_promulgation" | "consolidated" | "parliamentary_draft" | "amendment" | null => {
  switch (kind) {
    case "consolidated":
      return "consolidated";
    case "promulgation":
      return "official_promulgation";
    case "draft":
      return "parliamentary_draft";
    case "amendment":
      return "amendment";
    default:
      return null;
  }
};

const statusFor = (metadata: ExtractedMetadata): "draft" | "future" | "in_force" | "repealed" | "unknown" => {
  if (metadata.documentKind === "draft") return "draft";
  if (metadata.status) return metadata.status;
  if (metadata.validFrom && metadata.validFrom > new Date().toISOString().slice(0, 10)) return "future";
  return "in_force";
};

const provisionHash = async (provision: DraftProvision): Promise<string> =>
  sha256Hex(
    canonicalizeJson({
      label: provision.label,
      heading: provision.heading,
      text: normalizeWhitespace(provision.text),
      paragraphs: provision.paragraphs.map((paragraph) => ({
        label: paragraph.label,
        text: normalizeWhitespace(paragraph.text),
      })),
      type: provision.provisionType,
    }),
  );

const toContractProvision = async (
  provision: DraftProvision,
  context: {
    sourceKey: string;
    sourceUrl: string | null;
    sourceDocumentId: string | null;
    retrievedAt: string;
    validFrom: string;
    validTo: string | null;
    status: string;
    completeness: "complete" | "partial" | "unknown";
    jurisdiction: LegalImportJurisdiction;
  },
): Promise<LegalActImportProvision> => {
  const children = await Promise.all(provision.children.map((child) => toContractProvision(child, context)));
  return {
    canonical_key: provision.canonicalKey,
    provision_type: provision.provisionType as LegalActImportProvision["provision_type"],
    label: provision.label,
    heading: provision.heading,
    // Der Contract erlaubt in Textfeldern keine Steuerzeichen; Zeilenumbrüche
    // werden zu Leerzeichen, die Absatzstruktur bleibt in `paragraphs` erhalten.
    text: normalizeWhitespace(provision.text),
    text_format: "plain",
    paragraphs: provision.paragraphs.map((paragraph) => ({
      ...paragraph,
      text: normalizeWhitespace(paragraph.text),
    })),
    status: context.status as LegalActImportProvision["status"],
    change_type: "original",
    completeness: context.completeness,
    valid_from: context.validFrom,
    valid_to: context.validTo,
    source_key: context.sourceKey,
    source_url: context.sourceUrl,
    source_document_id: context.sourceDocumentId,
    source_retrieved_at: context.retrievedAt,
    verification_status: "unverified",
    content_hash: await provisionHash(provision),
    provenance: {
      page: provision.page,
      source_locator: provision.page ? { page: provision.page } : null,
      sort_order: provision.sortOrder,
      jurisdiction: context.jurisdiction,
    },
    external_identifiers: [],
    children,
  };
};

const walk = (provisions: readonly DraftProvision[], visit: (provision: DraftProvision) => void): void => {
  for (const provision of provisions) {
    visit(provision);
    walk(provision.children, visit);
  }
};

export type BuildDocumentInput = {
  extracted: ExtractedDocument;
  metadata: ExtractedMetadata;
  provisions: DraftProvision[];
  source: SourceDescriptor;
  artifact: RawArtifact | null;
  adapterKey: string;
  overrides?: MetadataOverrides;
  now: string;
  /** Manuell bestätigte Strukturhinweise. */
  acknowledgedHints?: readonly string[];
};

export type BuildDocumentResult = {
  document: LegalActImportDocument | null;
  metadata: ExtractedMetadata;
  classification: ActClassification;
  provenance: ImportProvenance | null;
  hints: ImportHint[];
  missingFields: string[];
  annotations: ExtractedDocument["blocks"];
};

/**
 * Erzeugt den validierten Importentwurf. Fehlende Pflichtangaben führen nicht
 * zu erfundenen Werten, sondern zu `missingFields`; der Entwurf bleibt dann
 * unvollständig und ist nicht übernehmbar.
 */
export const buildLegalActDocument = async (
  input: BuildDocumentInput,
): Promise<BuildDocumentResult> => {
  const metadata: ExtractedMetadata = { ...input.metadata, ...(input.overrides ?? {}) };
  const hints: ImportHint[] = [...input.extracted.hints];
  const missingFields: string[] = [];

  if (!metadata.title) {
    missingFields.push("title");
    hints.push({ code: "missing_title", severity: "error", message: "Der Gesetzestitel fehlt." });
  }
  if (!metadata.validFrom) {
    missingFields.push("valid_from");
    hints.push({
      code: "missing_valid_from",
      severity: "error",
      message: "Das Inkrafttreten ist nicht belegt und wird nicht aus dem Abrufdatum abgeleitet.",
    });
  }
  if (!metadata.documentKind || metadata.documentKind === "unknown") {
    missingFields.push("document_kind");
    hints.push({
      code: "document_kind_unknown",
      severity: "error",
      message: "Die Dokumentart (konsolidiert, Verkündung, Änderungsgesetz, Entwurf) ist nicht belegt.",
    });
  }

  const versionKind = versionKindFor(metadata.documentKind);
  if (!versionKind) missingFields.push("version_kind");

  if (versionKind === "official_promulgation" && (!metadata.officialReference || !metadata.promulgatedOn)) {
    missingFields.push("official_reference");
    hints.push({
      code: "promulgation_incomplete",
      severity: "error",
      message: "Eine amtliche Verkündung benötigt Fundstelle und Verkündungsdatum.",
    });
  }
  if (versionKind === "parliamentary_draft" && metadata.status !== "draft") {
    metadata.status = "draft";
  }
  if (versionKind === "amendment") {
    hints.push({
      code: "amendment_requires_consolidation",
      severity: "warning",
      message:
        "Ein Änderungsgesetz wird nie als vollständige konsolidierte Fassung gespeichert. Die Konsolidierung bleibt ausstehend.",
      requiresConfirmation: true,
    });
  }
  if (!input.source.usageBasis) {
    missingFields.push("usage_basis");
  }

  const jurisdiction = metadata.jurisdiction ?? "sonstige";
  const actKeyCandidate =
    input.overrides?.canonicalKey?.trim() ||
    proposeCanonicalKey({ ...metadata, jurisdiction }) ||
    null;
  if (!actKeyCandidate) {
    missingFields.push("canonical_key");
  }
  const actKey = actKeyCandidate ?? `unbestimmt/${slugForKey(metadata.title ?? "rechtsvorschrift")}`;

  const completeness: "complete" | "partial" | "unknown" =
    versionKind === "amendment"
      ? "partial"
      : input.provisions.length === 0
        ? "unknown"
        : hints.some((hint) => hint.severity === "error")
          ? "partial"
          : "complete";

  const validFrom = metadata.validFrom ?? "";
  const validTo = metadata.validTo ?? null;
  const status = statusFor(metadata);
  const versionLabel =
    metadata.versionLabel?.trim() ||
    (versionKind === "amendment"
      ? "Änderungsgesetz"
      : versionKind === "parliamentary_draft"
        ? "Entwurf"
        : `Fassung ${validFrom || "ohne belegtes Inkrafttreten"}`);
  const sourceDocumentId = (metadata.sourceDocumentId ?? input.artifact?.fileName ?? "").trim() || null;
  const retrievedAt = metadata.retrievedAt ?? input.now;

  const unconfirmed = hints.filter(
    (hint) => hint.requiresConfirmation && !(input.acknowledgedHints ?? []).includes(hint.code),
  );
  for (const hint of unconfirmed) {
    hints.push({
      code: "confirmation_required",
      severity: "warning",
      message: hint.message,
      path: hint.code,
      requiresConfirmation: true,
    });
  }

  let provenance: ImportProvenance | null = null;
  if (input.artifact) {
    provenance = {
      adapterKey: input.adapterKey,
      adapterVersion: LEGAL_IMPORT_ADAPTER_VERSION,
      sourceKey: input.source.sourceKey,
      sourceUrl: input.artifact.sourceUrl,
      finalUrl: input.artifact.finalUrl,
      retrievedAt: input.artifact.retrievedAt,
      importedAt: input.now,
      fileName: input.artifact.fileName,
      format: input.extracted.format,
      extraction: input.extracted.extraction,
      sha256: input.artifact.sha256,
      size: input.artifact.bytes.byteLength,
      usageBasis: input.source.usageBasis,
      publisher: input.source.publisher,
      http: input.artifact.http,
      officialReference: metadata.officialReference ?? null,
      verificationStatus: metadata.isOfficial ? "unverified" : "unverified",
      completeness,
      ocr: input.extracted.extraction === "pdf-ocr",
    };
  }

  // Bestätigungspflichtige Hinweise verhindern den Entwurf nicht; sie werden
  // als confirmation_required geführt und blockieren erst die Übernahme.
  if (missingFields.length > 0) {
    return {
      document: null,
      metadata,
      classification: classifyAct(metadata),
      provenance,
      hints,
      missingFields: [...new Set(missingFields)],
      annotations: [],
    };
  }

  const contractProvisions = await Promise.all(
    input.provisions.map((provision) =>
      toContractProvision(provision, {
        sourceKey: input.source.sourceKey,
        sourceUrl: input.artifact?.finalUrl ?? input.artifact?.sourceUrl ?? metadata.sourceUrl ?? null,
        sourceDocumentId,
        retrievedAt,
        validFrom,
        validTo,
        status,
        completeness,
        jurisdiction,
      }),
    ),
  );

  const contentHash = await sha256Hex(
    canonicalizeJson(
      contractProvisions.map(function flatten(provision): unknown {
        return [provision.canonical_key, provision.content_hash, provision.children.map(flatten)];
      }),
    ),
  );

  const document: LegalActImportDocument = {
    format: LEGAL_ACT_IMPORT_FORMAT,
    schema_version: LEGAL_ACT_IMPORT_SCHEMA_VERSION,
    source: {
      source_key: input.source.sourceKey,
      publisher: input.source.publisher,
      source_url: input.artifact?.finalUrl ?? input.artifact?.sourceUrl ?? metadata.sourceUrl ?? null,
      retrieved_at: retrievedAt,
      usage_basis: input.source.usageBasis,
      provenance: {
        adapter_key: input.adapterKey,
        adapter_version: LEGAL_IMPORT_ADAPTER_VERSION,
        attribution: input.source.attribution,
        artifact_sha256: input.artifact?.sha256 ?? null,
        extraction: input.extracted.extraction,
        http_etag: input.artifact?.http.etag ?? null,
        http_last_modified: input.artifact?.http.lastModified ?? null,
        act_type: metadata.actType ?? "sonstiges",
        language: metadata.language ?? "de",
        legal_family: legalFamilyOf(jurisdiction),
      },
    },
    act: {
      canonical_key: actKey,
      jurisdiction,
      title: (metadata.title ?? "Rechtsvorschrift").slice(0, 500),
      short_title: shortTitleOf(metadata),
      official_abbreviation: metadata.abbreviation ?? null,
      gliederungsnummer: metadata.gliederungsnummer ?? null,
      official_reference: metadata.officialReference ?? null,
      source_url: input.artifact?.finalUrl ?? input.artifact?.sourceUrl ?? metadata.sourceUrl ?? null,
      description: "",
      external_identifiers: metadata.extraIdentifiers ?? [],
    },
    version: {
      version_kind: versionKind ?? "consolidated",
      version_label: versionLabel.slice(0, 200),
      status,
      completeness,
      valid_from: validFrom,
      valid_to: validTo,
      promulgated_on: metadata.promulgatedOn ?? null,
      official_reference: metadata.officialReference ?? null,
      source_key: input.source.sourceKey,
      source_url: input.artifact?.finalUrl ?? input.artifact?.sourceUrl ?? metadata.sourceUrl ?? null,
      source_document_id: sourceDocumentId,
      source_retrieved_at: retrievedAt,
      verification_status: "unverified",
      content_hash: contentHash,
      provenance: {
        adapter_key: input.adapterKey,
        adapter_version: LEGAL_IMPORT_ADAPTER_VERSION,
        extraction: input.extracted.extraction,
        artifact_sha256: input.artifact?.sha256 ?? null,
        artifact_size: input.artifact?.bytes.byteLength ?? null,
        artifact_media_type: input.artifact?.mediaType ?? null,
        usage_basis: input.source.usageBasis,
        official_reference: metadata.officialReference ?? null,
        is_official: metadata.isOfficial === true,
        ocr: input.extracted.extraction === "pdf-ocr",
        document_kind: metadata.documentKind,
        act_type: metadata.actType ?? "sonstiges",
        language: metadata.language ?? "de",
        legal_family: legalFamilyOf(jurisdiction),
        http_etag: input.artifact?.http.etag ?? null,
        http_last_modified: input.artifact?.http.lastModified ?? null,
        retrieved_at: retrievedAt,
        caveats: hints.filter((hint) => hint.severity !== "info").map((hint) => hint.code),
      },
      notes: hints
        .filter((hint) => hint.severity !== "info")
        .map((hint) => `[${hint.code}] ${hint.message}`)
        .join(" | ")
        .slice(0, 4000) || null,
    },
    provisions: contractProvisions,
  };

  const validation = validateLegalActImport(document);
  if (!validation.valid) {
    return {
      document: null,
      metadata,
      classification: classifyAct(metadata),
      provenance,
      hints: [
        ...hints,
        ...validation.issues.map<ImportHint>((issue) => ({
          code: `validation_${issue.code}`,
          severity: "error",
          message: issue.message,
          path: issue.path,
        })),
      ],
      missingFields: ["validation"],
      annotations: [],
    };
  }

  const provisionCount = countProvisions(contractProvisions);
  if (provisionCount === 0) {
    hints.push({
      code: "no_provisions",
      severity: "error",
      message: "Der Entwurf enthält keine Normen.",
    });
  }
  if (provisionCount > 0) {
    hints.push({
      code: "import_prepared",
      severity: "info",
      message: `Entwurf mit ${provisionCount} Normen vorbereitet. Es wurde noch nichts gespeichert.`,
    });
  }

  return {
    document: provisionCount > 0 ? validation.document : null,
    metadata,
    classification: classifyAct(metadata),
    provenance,
    hints,
    missingFields: provisionCount > 0 ? [] : ["provisions"],
    annotations: [],
  };
};

export const countProvisions = (provisions: readonly LegalActImportProvision[]): number =>
  provisions.reduce((total, provision) => total + 1 + countProvisions(provision.children), 0);

export const draftCount = (provisions: readonly DraftProvision[]): number => {
  let total = 0;
  walk(provisions, () => {
    total += 1;
  });
  return total;
};
