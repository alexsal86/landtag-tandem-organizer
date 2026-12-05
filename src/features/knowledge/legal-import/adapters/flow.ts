import type { LegalActImportDocument } from "../contract";
import { validateLegalActImport } from "../contract";
import {
  hashLegalActImport,
  runLegalActImport,
  type LegalImportResult,
  type LegalImportRpc,
} from "../pipeline";
import { buildLegalActDocument, type MetadataOverrides } from "./document";
import { matchExistingAct } from "./identity";
import { adapterForDetection, formatAdapters } from "./formats";
import { detectFormat, magicBytesHint } from "./formats/detect";
import { expandArchive } from "./formats/zip";
import { isLegalActImportPayload } from "./formats/json";
import { detectMetadata, proposeCanonicalKey } from "./structure/metadata";
import { normalizeStructure } from "./structure/normalize";
import { findSourceAdapter, parseGiiToc, sourceRegistry } from "./sources/registry";
import { LEGAL_FETCH_LIMITS, legalDocumentUrl } from "./security/urlPolicy";
import type {
  ActClassification,
  ArtifactFetcher,
  DiscoveredDocument,
  ExistingActSnapshot,
  ExtractedDocument,
  ImportHint,
  ImportProvenance,
  JsonTransform,
  LegalImportPreparation,
  LegalImportApplyResult,
  LegalFormat,
  OcrProvider,
  PdfTextProvider,
  RawArtifact,
  SourceAdapter,
  SourceDescriptor,
} from "./types";
import { sha256Bytes } from "./http";

/**
 * Einheitlicher Importablauf:
 * Quelle erkennen → Nutzung prüfen → beschaffen → Format erkennen →
 * extrahieren → Metadaten normalisieren → Identität prüfen → Normbaum bauen →
 * Entwurf validieren → Dry Run → Hinweise anzeigen. Erst `applyLegalImport`
 * mit ausdrücklicher Bestätigung ruft die transaktionale RPC auf. Eine
 * Veröffentlichung ist nicht Teil dieses Ablaufs.
 */

const DEFAULT_CLASSIFICATION: ActClassification = { actType: "sonstiges", language: "de", legalFamily: "other" };

const LIMITS = {
  maxBytes: LEGAL_FETCH_LIMITS.maxBytes,
  maxProvisions: LEGAL_FETCH_LIMITS.maxProvisions,
  maxDepth: LEGAL_FETCH_LIMITS.maxDepth,
  maxArchiveEntries: 200,
  maxArchiveEntryBytes: 10 * 1024 * 1024,
  maxArchiveTotalBytes: 50 * 1024 * 1024,
  maxDocuments: 50,
  /** Nur die oberste Archivebene; verschachtelte Archive werden abgewiesen. */
  maxArchiveDepth: 0,
  maxImportBytes: 50 * 1024 * 1024,
} as const;

export type PrepareLegalImportInput =
  | { kind: "url"; url: string; sourceKey?: string; allowGenericWeb?: boolean }
  | { kind: "file"; fileName: string; bytes: Uint8Array; mediaType?: string; sourceKey?: string }
  | { kind: "text"; text: string; format?: "text" | "markdown"; fileName?: string; sourceKey?: string }
  | { kind: "json"; payload: unknown; fileName?: string; sourceKey?: string };

export type LegalImportDependencies = {
  rpc: LegalImportRpc;
  fetch: ArtifactFetcher;
  /** Vorab geladener Bestand für die Identitätsprüfung. */
  existingActs?: readonly ExistingActSnapshot[];
  /** Optionale Klassifikation (Rechtsaktart, Sprache) nach erfolgreicher Übernahme. */
  classify?: (input: {
    actCanonicalKey: string;
    classification: ActClassification;
    runId: string | null;
  }) => Promise<unknown>;
  now?: () => string;
  ocr?: OcrProvider;
  pdfText?: PdfTextProvider;
  jsonTransform?: JsonTransform;
  overrides?: MetadataOverrides;
  acknowledgedHints?: string[];
  /** Allgemeine Webseiten nur nach ausdrücklicher Entscheidung. */
  allowGenericWeb?: boolean;
  maxArchiveDocuments?: number;
};

export type PrepareLegalImportResult = {
  preparations: LegalImportPreparation[];
  hints: ImportHint[];
  skipped: Array<{ name: string; reason: string }>;
};

const emptyPreparation = (
  source: SourceDescriptor,
  format: LegalFormat,
  hints: ImportHint[],
  blockedReason: string,
): LegalImportPreparation => ({
  status: "blocked",
  source,
  format,
  extraction: null,
  metadata: {},
  classification: DEFAULT_CLASSIFICATION,
  identity: null,
  provenance: null,
  hints,
  missingFields: [],
  document: null,
  preparedHash: null,
  confirmationCodes: [],
  preview: null,
  outline: [],
  annotations: [],
  blockedReason,
});

const artifactFromBytes = async (input: {
  bytes: Uint8Array;
  fileName: string | null;
  mediaType: string;
  sourceUrl: string | null;
  now: string;
}): Promise<RawArtifact> => ({
  bytes: input.bytes,
  mediaType: input.mediaType,
  fileName: input.fileName,
  sourceUrl: input.sourceUrl,
  finalUrl: input.sourceUrl,
  retrievedAt: input.now,
  http: { status: null, etag: null, lastModified: null, contentLength: input.bytes.byteLength },
  sha256: await sha256Bytes(input.bytes),
});

const formatFromName = (fileName: string | null): LegalFormat | null => {
  if (!fileName) return null;
  const extension = fileName.toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1] ?? "";
  if (extension === "xml") return "xml";
  if (extension === "html" || extension === "htm") return "html";
  if (extension === "pdf") return "pdf";
  if (extension === "json") return "json";
  if (extension === "md" || extension === "markdown") return "markdown";
  if (["txt", "text"].includes(extension)) return "text";
  if (extension === "docx" || extension === "docm") return "docx";
  if (["zip", "doc", "odt", "rtf"].includes(extension)) return "zip";
  return null;
};

const chooseFormat = (
  artifact: RawArtifact,
  source: SourceDescriptor,
): { format: LegalFormat; adapter: ReturnType<typeof adapterForDetection> | null } => {
  const candidates = formatAdapters
    .map((adapter) => ({ adapter, detection: adapter.detect(artifact) }))
    .filter((entry): entry is { adapter: typeof entry.adapter; detection: NonNullable<typeof entry.detection> } =>
      Boolean(entry.detection),
    )
    .sort((left, right) => right.detection.confidence - left.detection.confidence);
  if (candidates.length > 0) {
    return { format: candidates[0].detection.format, adapter: candidates[0].adapter };
  }
  const fromName = formatFromName(artifact.fileName);
  if (fromName && fromName !== "zip") {
    return { format: fromName, adapter: adapterForDetection(fromName) };
  }
  if (source.defaultFormat && source.defaultFormat !== "zip") {
    return { format: source.defaultFormat, adapter: adapterForDetection(source.defaultFormat) };
  }
  throw new Error(
    `Das Dateiformat wurde nicht erkannt (Signatur ${magicBytesHint(artifact)}). Unterstützt werden XML, HTML, PDF, TXT, Markdown, JSON, DOCX und ZIP.`,
  );
};

const walkOutline = (
  provisions: ReturnType<typeof normalizeStructure>["provisions"],
  depth = 1,
): LegalImportPreparation["outline"] =>
  provisions.flatMap((provision) => [
    {
      label: provision.label,
      heading: provision.heading,
      type: provision.provisionType,
      depth,
      page: provision.page,
    },
    ...walkOutline(provision.children, depth + 1),
  ]);

const confirmationCodes = (hints: readonly ImportHint[], extra: readonly string[]): string[] => [
  ...new Set([
    ...hints.filter((hint) => hint.requiresConfirmation).map((hint) => hint.code),
    ...extra,
  ]),
];

const previewConflicts = (result: LegalImportResult): ImportHint[] => {
  const conflicts = Array.isArray(result.conflicts) ? result.conflicts : [];
  return conflicts.map((conflict) => ({
    code: conflict.code,
    severity: "error" as const,
    message: conflict.message,
    path: conflict.path,
  }));
};

const provenanceFromDocument = (
  document: LegalActImportDocument,
  source: SourceDescriptor,
  artifact: RawArtifact,
): ImportProvenance => {
  const versionProvenance = document.version.provenance ?? {};
  const adapterKey =
    typeof versionProvenance.adapter_key === "string" ? versionProvenance.adapter_key : source.sourceKey;
  const extraction =
    typeof versionProvenance.extraction === "string" ? versionProvenance.extraction : "json";
  return {
    adapterKey,
    adapterVersion:
      typeof versionProvenance.adapter_version === "string" ? versionProvenance.adapter_version : "external",
    sourceKey: document.source.source_key,
    sourceUrl: document.source.source_url ?? artifact.sourceUrl,
    finalUrl: artifact.finalUrl,
    retrievedAt: document.source.retrieved_at,
    importedAt: new Date().toISOString(),
    fileName: artifact.fileName,
    format: "json",
    extraction: extraction as ImportProvenance["extraction"],
    sha256: artifact.sha256,
    size: artifact.bytes.byteLength,
    usageBasis: document.source.usage_basis ?? source.usageBasis,
    publisher: document.source.publisher,
    http: artifact.http,
    officialReference: document.version.official_reference ?? document.act.official_reference ?? null,
    verificationStatus: document.version.verification_status,
    completeness: document.version.completeness,
    ocr: Boolean(versionProvenance.ocr),
  };
};

const prepareFromDocument = async (
  documentInput: unknown,
  artifact: RawArtifact,
  source: SourceDescriptor,
  dependencies: LegalImportDependencies,
): Promise<LegalImportPreparation> => {
  const validation = validateLegalActImport(documentInput);
  if (!validation.valid) {
    const hints: ImportHint[] = validation.issues.map((issue) => ({
      code: `validation_${issue.code}`,
      severity: "error",
      message: issue.message,
      path: issue.path,
    }));
    return emptyPreparation(source, "json", hints, "Das Dokument entspricht nicht legal-act-import/v1.");
  }
  const document = validation.document;
  const identity = matchExistingAct(document, dependencies.existingActs ?? []);
  const hints: ImportHint[] = [
    {
      code: "json_import_passthrough",
      severity: "info",
      message: "Das Dokument entspricht bereits legal-act-import/v1 und wurde unverändert validiert.",
    },
  ];
  const identityRequiresConfirmation = identity.requiresConfirmation || !dependencies.existingActs;
  if (identityRequiresConfirmation) {
    hints.push({
      code: "identity_confirmation_required",
      severity: "warning",
      message: dependencies.existingActs
        ? `Die Zuordnung zum Bestand ist zu bestätigen: ${identity.reasons.join(" ")}`
        : "Es wurde kein Bestand zur Identitätsprüfung geladen. Vor der Übernahme ist die Dublettenprüfung nachzuholen.",
      requiresConfirmation: true,
    });
  }
  const preview = await runLegalActImport(document, { rpc: dependencies.rpc, dryRun: true });
  const conflicts = previewConflicts(preview);
  const provenance = provenanceFromDocument(document, source, artifact);
  return {
    status: conflicts.length > 0 ? "blocked" : "ready",
    source,
    format: "json",
    extraction: "json",
    metadata: {
      title: document.act.title,
      shortTitle: document.act.short_title,
      abbreviation: document.act.official_abbreviation ?? undefined,
      jurisdiction: document.act.jurisdiction as LegalImportPreparation["metadata"]["jurisdiction"],
      officialReference: document.version.official_reference ?? document.act.official_reference ?? undefined,
      validFrom: document.version.valid_from,
      validTo: document.version.valid_to ?? undefined,
      versionLabel: document.version.version_label,
      promulgatedOn: document.version.promulgated_on ?? undefined,
      documentKind:
        document.version.version_kind === "official_promulgation"
          ? "promulgation"
          : document.version.version_kind === "parliamentary_draft"
            ? "draft"
            : document.version.version_kind === "amendment"
              ? "amendment"
              : "consolidated",
      sourceUrl: document.source.source_url ?? undefined,
      retrievedAt: document.source.retrieved_at,
    },
    classification: {
      actType:
        (typeof document.version.provenance?.act_type === "string"
          ? document.version.provenance.act_type
          : "sonstiges") as ActClassification["actType"],
      language:
        typeof document.version.provenance?.language === "string"
          ? document.version.provenance.language
          : "de",
      legalFamily: "other",
    },
    identity,
    provenance,
    hints: [...hints, ...conflicts],
    missingFields: [],
    document,
    preparedHash: await hashLegalActImport(document),
    confirmationCodes: confirmationCodes(hints, identityRequiresConfirmation ? [`identity_${identity.kind}`] : []),
    preview,
    outline: document.provisions.map((provision) => ({
      label: provision.label,
      heading: provision.heading ?? null,
      type: provision.provision_type,
      depth: 1,
      page: typeof provision.provenance?.page === "number" ? provision.provenance.page : null,
    })),
    annotations: [],
    blockedReason: conflicts[0]?.message ?? null,
  };
};

const prepareArtifact = async (
  artifact: RawArtifact,
  source: SourceDescriptor,
  dependencies: LegalImportDependencies,
  extraHints: readonly ImportHint[],
  depth = 0,
): Promise<{ preparation: LegalImportPreparation; archive: PrepareLegalImportResult | null }> => {
  const now = dependencies.now?.() ?? new Date().toISOString();
  const detected = detectFormat(artifact);
  if (detected[0]?.format === "zip") {
    if (depth > LIMITS.maxArchiveDepth) {
      return {
        preparation: emptyPreparation(
          source,
          "zip",
          [
            ...extraHints,
            {
              code: "archive_nesting_blocked",
              severity: "error",
              message: "Verschachtelte Archive werden nicht verarbeitet.",
            },
          ],
          "Verschachtelte Archive werden nicht verarbeitet.",
        ),
        archive: null,
      };
    }
    const documentLimit = Math.min(
      dependencies.maxArchiveDocuments ?? LIMITS.maxDocuments,
      LIMITS.maxDocuments,
    );
    const expansion = await expandArchive(
      artifact,
      {
        source,
        now,
        limits: { ...LIMITS, maxDocuments: documentLimit },
        pdfText: dependencies.pdfText,
        ocr: dependencies.ocr,
        jsonTransform: dependencies.jsonTransform,
      },
      { depth },
    );
    const preparations: LegalImportPreparation[] = [];
    for (const entry of expansion.entries) {
      const prepared = await prepareArtifact(
        entry.artifact,
        source,
        dependencies,
        [
          ...extraHints,
          ...expansion.hints,
          {
            code: "archive_entry",
            severity: "info",
            message: `Archiv-Eintrag ${entry.name} wird getrennt validiert.`,
          },
        ],
        depth + 1,
      );
      preparations.push(prepared.preparation);
    }
    if (preparations.length === 0) {
      preparations.push(
        emptyPreparation(
          source,
          "zip",
          [...extraHints, ...expansion.hints],
          "Das Archiv enthält kein unterstütztes Rechtsdokument.",
        ),
      );
    }
    return {
      preparation: preparations[0],
      archive: { preparations, hints: [...expansion.hints], skipped: expansion.skipped },
    };
  }

  if (detected[0]?.format === "json" || formatFromName(artifact.fileName) === "json") {
    try {
      const payload: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: false }).decode(artifact.bytes));
      if (isLegalActImportPayload(payload)) {
        return {
          preparation: await prepareFromDocument(payload, artifact, source, dependencies),
          archive: null,
        };
      }
    } catch {
      // Die Formatadapter melden ungültiges JSON verständlich.
    }
  }

  const chosen = chooseFormat(artifact, source);
  if (!chosen.adapter) {
    return {
      preparation: emptyPreparation(
        source,
        chosen.format,
        [{ code: "unsupported_format", severity: "error", message: `Das Format „${chosen.format}“ wird nicht unterstützt.` }],
        `Das Format „${chosen.format}“ wird nicht unterstützt.`,
      ),
      archive: null,
    };
  }

  const extracted: ExtractedDocument = await chosen.adapter.extract(artifact, {
    source,
    now,
    limits: LIMITS,
    pdfText: dependencies.pdfText,
    ocr: dependencies.ocr,
    jsonTransform: dependencies.jsonTransform,
  });

  const sourceMetadata = {
    ...extracted.metadata,
    publisher: extracted.metadata.publisher ?? source.publisher,
    sourceUrl: extracted.metadata.sourceUrl ?? artifact.finalUrl ?? artifact.sourceUrl ?? undefined,
    retrievedAt: extracted.metadata.retrievedAt ?? artifact.retrievedAt,
    jurisdiction:
      extracted.metadata.jurisdiction ??
      (source.sourceKey === "gii" ? ("bund" as const) : undefined),
  };
  const overrides = dependencies.overrides ?? {};
  const mergedMetadata = { ...sourceMetadata, ...overrides };
  if (source.sourceKey === "gii" && (!mergedMetadata.documentKind || mergedMetadata.documentKind === "unknown")) {
    // Gesetze im Internet stellt ausschließlich konsolidierte Fassungen bereit.
    mergedMetadata.documentKind = "consolidated";
    extracted.hints.push({
      code: "gii_consolidated_source",
      severity: "info",
      message: "Die Quelle liefert eine konsolidierte, nicht amtliche Fassung des Bundesrechts.",
    });
  }
  const detectedMetadata = detectMetadata(extracted.blocks, mergedMetadata);

  const actKey =
    overrides.canonicalKey?.trim() ||
    proposeCanonicalKey(detectedMetadata.metadata) ||
    "unbestimmt/rechtsvorschrift";
  const normalization = normalizeStructure(extracted.blocks, {
    actKey,
    jurisdiction: detectedMetadata.metadata.jurisdiction ?? "sonstige",
    defaultStatus: "in_force",
    maxProvisions: LIMITS.maxProvisions,
    maxDepth: LIMITS.maxDepth,
  });

  const built = await buildLegalActDocument({
    extracted,
    metadata: detectedMetadata.metadata,
    provisions: normalization.provisions,
    source,
    artifact,
    adapterKey: `${source.sourceKey}:${chosen.format}`,
    overrides,
    now,
    acknowledgedHints: dependencies.acknowledgedHints ?? [],
  });

  const hints: ImportHint[] = [...extraHints, ...detectedMetadata.hints, ...normalization.hints, ...built.hints];
  if (!dependencies.existingActs) {
    hints.push({
      code: "identity_unchecked",
      severity: "warning",
      message: "Es wurde kein Bestand zur Identitätsprüfung geladen. Vor der Übernahme ist die Dublettenprüfung nachzuholen.",
      requiresConfirmation: true,
    });
  }

  if (!built.document) {
    return {
      preparation: {
        status: hints.some((hint) => hint.severity === "error") ? "needs_input" : "blocked",
        source,
        format: extracted.format,
        extraction: extracted.extraction,
        metadata: detectedMetadata.metadata,
        classification: built.classification,
        identity: null,
        provenance: built.provenance,
        hints,
        missingFields: built.missingFields,
        document: null,
        preparedHash: null,
        confirmationCodes: confirmationCodes(hints, []),
        preview: null,
        outline: walkOutline(normalization.provisions),
        annotations: normalization.annotations,
        blockedReason:
          hints.find((hint) => hint.severity === "error")?.message ??
          "Der Entwurf ist unvollständig und kann nicht übernommen werden.",
      },
      archive: null,
    };
  }

  const identity = matchExistingAct(built.document, dependencies.existingActs ?? []);
  const identityHints: ImportHint[] = [];
  if (identity.requiresConfirmation) {
    identityHints.push({
      code: "identity_confirmation_required",
      severity: "warning",
      message: `Die Zuordnung zum Bestand ist zu bestätigen: ${identity.reasons.join(" ")}`,
      requiresConfirmation: true,
    });
  }
  if (extracted.reviewRequired) {
    identityHints.push({
      code: "source_review_required",
      severity: "warning",
      message: "Die Quelle wurde nur automatisiert extrahiert und muss vor der Veröffentlichung fachlich geprüft werden.",
      requiresConfirmation: true,
    });
  }

  const preview = await runLegalActImport(built.document, { rpc: dependencies.rpc, dryRun: true });
  const conflicts = previewConflicts(preview);
  const allHints = [...hints, ...identityHints, ...conflicts];

  return {
    preparation: {
      status: conflicts.length > 0 ? "blocked" : "ready",
      source,
      format: extracted.format,
      extraction: extracted.extraction,
      metadata: detectedMetadata.metadata,
      classification: built.classification,
      identity,
      provenance: built.provenance,
      hints: allHints,
      missingFields: [],
      document: built.document,
      preparedHash: await hashLegalActImport(built.document),
      confirmationCodes: confirmationCodes(allHints, identity.requiresConfirmation ? [`identity_${identity.kind}`] : []),
      preview,
      outline: walkOutline(normalization.provisions),
      annotations: normalization.annotations,
      blockedReason: conflicts[0]?.message ?? null,
    },
    archive: null,
  };
};

/** Bereitet einen Import vor und führt ausschließlich einen Dry Run aus. */
export const prepareLegalImport = async (
  input: PrepareLegalImportInput,
  dependencies: LegalImportDependencies,
): Promise<PrepareLegalImportResult> => {
  const now = dependencies.now?.() ?? new Date().toISOString();
  try {
    if (input.kind === "url") {
      legalDocumentUrl(input.url);
      const adapter = findSourceAdapter({ url: input.url, sourceKey: input.sourceKey });
      if (adapter.descriptor.sourceKey === "web/generic" && !input.allowGenericWeb) {
        return {
          preparations: [
            emptyPreparation(
              adapter.descriptor,
              "unknown",
              [
                {
                  code: "generic_web_confirmation",
                  severity: "error",
                  message:
                    "Allgemeine Webseiten werden nur nach ausdrücklicher Bestätigung geladen. Alternativ können Sie die Datei oder den Text manuell bereitstellen.",
                },
              ],
              "Allgemeine Webseite ohne ausdrückliche Bestätigung.",
            ),
          ],
          hints: [],
          skipped: [],
        };
      }
      adapter.assertUsable("remote");
      const artifact = await dependencies.fetch(input.url, adapter.descriptor);
      const prepared = await prepareArtifact(artifact, adapter.descriptor, dependencies, []);
      return prepared.archive ?? { preparations: [prepared.preparation], hints: [], skipped: [] };
    }

    if (input.kind === "file") {
      const adapter = findSourceAdapter({ sourceKey: input.sourceKey ?? "manual/upload" });
      adapter.assertUsable("manual");
      const artifact = await artifactFromBytes({
        bytes: input.bytes,
        fileName: input.fileName,
        mediaType: input.mediaType ?? "application/octet-stream",
        sourceUrl: null,
        now,
      });
      const prepared = await prepareArtifact(artifact, adapter.descriptor, dependencies, []);
      return prepared.archive ?? { preparations: [prepared.preparation], hints: [], skipped: [] };
    }

    if (input.kind === "text") {
      const adapter = findSourceAdapter({ sourceKey: input.sourceKey ?? "manual/upload" });
      adapter.assertUsable("manual");
      const format = input.format ?? "text";
      const bytes = new TextEncoder().encode(input.text);
      const artifact = await artifactFromBytes({
        bytes,
        fileName: input.fileName ?? (format === "markdown" ? "eingabe.md" : "eingabe.txt"),
        mediaType: format === "markdown" ? "text/markdown" : "text/plain",
        sourceUrl: null,
        now,
      });
      const prepared = await prepareArtifact(artifact, adapter.descriptor, dependencies, [
        {
          code: "manual_text",
          severity: "info",
          message: "Manuell eingefügter Text; Gliederung und Datumsangaben sind zu prüfen.",
        },
      ]);
      return { preparations: [prepared.preparation], hints: [], skipped: [] };
    }

    const adapter = findSourceAdapter({ sourceKey: input.sourceKey ?? "manual/upload" });
    adapter.assertUsable("manual");
    const bytes = new TextEncoder().encode(JSON.stringify(input.payload, null, 2));
    const artifact = await artifactFromBytes({
      bytes,
      fileName: input.fileName ?? "eingabe.json",
      mediaType: "application/json",
      sourceUrl: null,
      now,
    });
    const prepared = await prepareArtifact(artifact, adapter.descriptor, dependencies, []);
    return { preparations: [prepared.preparation], hints: [], skipped: [] };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Der Import konnte nicht vorbereitet werden.";
    let source = sourceRegistry[sourceRegistry.length - 1];
    try {
      source = findSourceAdapter({
        url: input.kind === "url" ? input.url : null,
        sourceKey: "sourceKey" in input ? input.sourceKey : null,
      }).descriptor;
    } catch {
      // Unbekannte Quelle: der generische manuelle Eintrag bleibt als Kontext.
    }
    return {
      preparations: [
        emptyPreparation(source, "unknown", [{ code: "import_failed", severity: "error", message }], message),
      ],
      hints: [],
      skipped: [],
    };
  }
};

/** Löst ein Inhaltsverzeichnis in Dokumentverweise auf, ohne etwas zu importieren. */
export const discoverLegalSource = async (
  input: { url: string; sourceKey?: string },
  fetchArtifact: ArtifactFetcher,
): Promise<DiscoveredDocument[]> => {
  legalDocumentUrl(input.url);
  const adapter: SourceAdapter = findSourceAdapter(input);
  adapter.assertUsable("remote");
  if (adapter.descriptor.sourceKey !== "gii") {
    throw new Error("Für diese Quelle ist kein dokumentiertes Verzeichnis bekannt. Bitte eine einzelne Vorschrift angeben.");
  }
  const artifact = await fetchArtifact(input.url, adapter.descriptor);
  const xml = new TextDecoder("utf-8", { fatal: false }).decode(artifact.bytes);
  return parseGiiToc(xml, artifact.finalUrl ?? input.url);
};

/**
 * Übernimmt den vorbereiteten Entwurf. Verlangt ausdrückliche Bestätigung,
 * die passende Prüfsumme und alle bestätigungspflichtigen Hinweise. Die
 * Fassung bleibt unveröffentlicht; die Veröffentlichung ist ein separater
 * fachlicher Schritt.
 */
export const applyLegalImport = async (
  preparation: LegalImportPreparation,
  options: {
    confirm: true;
    preparedHash: string;
    changeKind?: "legal_change" | "technical_correction";
    correctionReason?: string | null;
    idempotencyKey?: string;
    acknowledgedHints?: string[];
  },
  dependencies: Pick<LegalImportDependencies, "rpc" | "classify">,
): Promise<LegalImportApplyResult> => {
  if (preparation.status !== "ready" || !preparation.document || !preparation.preparedHash) {
    throw new Error("Der Import ist nicht übernahmebereit. Fehlende Angaben oder Konflikte müssen zuerst geklärt werden.");
  }
  if (options.confirm !== true) {
    throw new Error("Der Import benötigt eine ausdrückliche Bestätigung.");
  }
  if (options.preparedHash !== preparation.preparedHash) {
    throw new Error("Der Entwurf wurde nach der Prüfung geändert. Bitte erneut prüfen und bestätigen.");
  }
  const acknowledged = new Set(options.acknowledgedHints ?? []);
  const unconfirmed = preparation.confirmationCodes.filter((code) => !acknowledged.has(code));
  if (unconfirmed.length > 0) {
    throw new Error(`Vor der Übernahme sind diese Hinweise zu bestätigen: ${unconfirmed.join(", ")}`);
  }

  const result = await runLegalActImport(preparation.document, {
    rpc: dependencies.rpc,
    dryRun: false,
    changeKind: options.changeKind ?? "legal_change",
    correctionReason: options.correctionReason ?? null,
    idempotencyKey: options.idempotencyKey,
  });

  let classificationSaved = false;
  let classificationError: string | null = null;
  if (dependencies.classify && preparation.document) {
    try {
      await dependencies.classify({
        actCanonicalKey: preparation.document.act.canonical_key,
        classification: preparation.classification,
        runId: result.run_id ?? null,
      });
      classificationSaved = true;
    } catch (error) {
      classificationError = error instanceof Error ? error.message : "Die Klassifikation konnte nicht gespeichert werden.";
    }
  }

  return {
    status: result.status,
    applied: result.applied,
    idempotent: result.idempotent,
    runId: result.run_id ?? null,
    classificationSaved,
    classificationError,
    result,
  };
};

export type { LegalImportResult };
