import type { LegalActImportDocument } from "../contract";

/**
 * Gemeinsame Schnittstelle aller Quellen- und Formatadapter.
 *
 * Der Kern kennt nur diese Typen. Eine neue Quelle ergänzt einen Eintrag im
 * Quellenregister und höchstens einen spezialisierten Parser; sie ändert weder
 * den Importvertrag noch die transaktionale Import-RPC.
 */

export const LEGAL_IMPORT_JURISDICTIONS = [
  "bund",
  "land",
  "kommune",
  "eu",
  "international",
  "sonstige",
] as const;
export type LegalImportJurisdiction = (typeof LEGAL_IMPORT_JURISDICTIONS)[number];

export const LEGAL_ACT_TYPES = [
  "gesetz",
  "rechtsverordnung",
  "satzung",
  "verwaltungsvorschrift",
  "verordnung_eu",
  "richtlinie_eu",
  "staatsvertrag",
  "verwaltungsabkommen",
  "sonstiges",
] as const;
export type LegalActType = (typeof LEGAL_ACT_TYPES)[number];

export const LEGAL_FORMATS = [
  "xml",
  "html",
  "pdf",
  "text",
  "markdown",
  "json",
  "docx",
  "zip",
  "unknown",
] as const;
export type LegalFormat = (typeof LEGAL_FORMATS)[number];

export type UsageClass = "allowed" | "permission_required" | "manual_only" | "blocked";

/**
 * `active` ist tatsächlich nutzbar, `manual_only` nur mit manuell
 * bereitgestellter Datei, `prepared` ist eine vorbereitete Konfiguration ohne
 * Adapter, `blocked` ist gesperrt. Ein Eintrag mit `prepared` oder `blocked`
 * täuscht keine Unterstützung vor.
 */
export type SourceStatus = "active" | "manual_only" | "prepared" | "blocked";

export type ExtractionMethod =
  | "xml"
  | "akoma-ntoso"
  | "html"
  | "pdf-text"
  | "pdf-ocr"
  | "text"
  | "markdown"
  | "json"
  | "json-transform"
  | "docx"
  | "archive"
  | "manual-text";

export type ImportHintSeverity = "info" | "warning" | "error";

export type ImportHint = {
  code: string;
  severity: ImportHintSeverity;
  message: string;
  path?: string;
  /** Bestätigungspflichtige Hinweise blockieren die automatische Übernahme. */
  requiresConfirmation?: boolean;
};

export type ExistingVersionSnapshot = {
  versionKind: string;
  versionLabel: string;
  validFrom: string;
  validTo: string | null;
  contentHash: string;
  sourceKey: string;
  sourceDocumentId: string | null;
  isPublished: boolean;
};

export type ExistingActSnapshot = {
  canonicalKey: string;
  jurisdiction: string;
  title: string;
  shortTitle: string;
  officialAbbreviation: string | null;
  officialReference: string | null;
  externalIdentifiers: Array<{ scheme: string; value: string }>;
  versions: ExistingVersionSnapshot[];
};

export type ActMatchKind =
  | "new"
  | "new_version"
  | "identical"
  | "same_version_other_source"
  | "potential_duplicate"
  | "amendment"
  | "uncertain";

export type ActIdentityAssessment = {
  kind: ActMatchKind;
  confidence: number;
  matchedCanonicalKey: string | null;
  reasons: string[];
  requiresConfirmation: boolean;
};

export type SourceDescriptor = {
  sourceKey: string;
  label: string;
  publisher: string;
  status: SourceStatus;
  usageClass: UsageClass;
  usageBasis: string;
  termsUrl?: string;
  hostPatterns: string[];
  formats: LegalFormat[];
  historyScope: "current" | "since-2010" | "gazette-since-2024" | "none" | "unknown";
  identifierSchemes: string[];
  attribution: string;
  /** Grund für Sperre oder Vorbereitung; wird in der Oberfläche angezeigt. */
  reason?: string;
  defaultFormat?: LegalFormat;
  /** Konkrete Erkennungsmuster für Quell-URLs. */
  urlPatterns?: RegExp[];
  supportsDirectoryListing?: boolean;
};

export type RawArtifact = {
  bytes: Uint8Array;
  mediaType: string;
  fileName: string | null;
  sourceUrl: string | null;
  finalUrl: string | null;
  retrievedAt: string;
  http: {
    status: number | null;
    etag: string | null;
    lastModified: string | null;
    contentLength: number | null;
  };
  sha256: string;
};

export type HttpArtifact = Omit<RawArtifact, "bytes" | "sha256"> & {
  /** Base64 für Binärformate, UTF-8-Klartext für Textformate. */
  content: string;
  encoding: "base64" | "utf8";
  sha256: string;
};

export type ArtifactFetcher = (url: string, source: SourceDescriptor) => Promise<RawArtifact>;

export type OcrProvider = (input: {
  bytes: Uint8Array;
  pageNumber: number;
  mediaType: string;
}) => Promise<string>;

export type PdfPageInput = {
  pageNumber: number;
  width: number;
  height: number;
  lines: Array<{ text: string; x: number; y: number }>;
};

export type PdfTextProvider = (bytes: Uint8Array) => Promise<PdfPageInput[]>;

export type JsonTransform = {
  /** Punktpfade in das JSON-Dokument. */
  title: string;
  shortTitle?: string;
  abbreviation?: string;
  officialReference?: string;
  promulgatedOn?: string;
  validFrom?: string;
  validTo?: string;
  jurisdiction?: string;
  versionLabel?: string;
  provisions: string;
  /** Feldnamen innerhalb einer Norm; Standard: label/text/heading/children. */
  provisionFields?: {
    label?: string;
    heading?: string;
    text?: string;
    children?: string;
    type?: string;
  };
};

export type BlockKind =
  | "title"
  | "part"
  | "book"
  | "chapter"
  | "section"
  | "subsection"
  | "paragraph"
  | "article"
  | "annex"
  | "preamble"
  | "heading"
  | "text"
  | "toc"
  | "footnote"
  | "editorial_note"
  | "official_reasoning"
  | "commentary"
  | "source_metadata"
  | "unknown";

export type ExtractedBlock = {
  kind: BlockKind;
  label?: string;
  heading?: string;
  text: string;
  /** Vom Parser belegte Ebene; die Normalisierung darf sie verfeinern. */
  level?: number;
  page?: number;
  anchor?: string;
  /** Herkunft innerhalb des Artefakts, z. B. `word/document.xml`. */
  locator?: string;
  /** Zeile stand im Kopf-/Fußbereich und nicht im Fließtext. */
  margin?: boolean;
  /** Zeile beginnt eine neue Spalte einer zweispaltigen Seite. */
  startsColumn?: boolean;
};

export type ExtractedMetadata = {
  title?: string;
  shortTitle?: string;
  abbreviation?: string;
  jurisdiction?: LegalImportJurisdiction;
  actType?: LegalActType;
  language?: string;
  officialReference?: string;
  gliederungsnummer?: string;
  promulgatedOn?: string;
  validFrom?: string;
  validTo?: string;
  versionLabel?: string;
  status?: "draft" | "future" | "in_force" | "repealed" | "unknown";
  publisher?: string;
  sourceDocumentId?: string;
  sourceUrl?: string;
  retrievedAt?: string;
  documentKind?: "consolidated" | "promulgation" | "amendment" | "draft" | "unknown";
  isOfficial?: boolean;
  extraIdentifiers?: Array<{ scheme: string; value: string; url?: string }>;
};

export type ExtractedDocument = {
  format: LegalFormat;
  extraction: ExtractionMethod;
  metadata: ExtractedMetadata;
  blocks: ExtractedBlock[];
  hints: ImportHint[];
  /** OCR, unbekannte Quelle oder unsichere Struktur: fachliche Prüfung nötig. */
  reviewRequired: boolean;
};

export type ExtractContext = {
  source: SourceDescriptor;
  now: string;
  limits: {
    maxBytes: number;
    maxProvisions: number;
    maxDepth: number;
    maxArchiveEntries: number;
    maxArchiveEntryBytes: number;
    maxArchiveTotalBytes: number;
    /** Harte Obergrenze für Dokumente eines Imports. */
    maxDocuments: number;
    /** Erlaubte Archivtiefe; verschachtelte Archive werden nie geöffnet. */
    maxArchiveDepth: number;
    /** Harte Obergrenze für die Gesamtgröße eines Imports. */
    maxImportBytes: number;
  };
  pdfText?: PdfTextProvider;
  ocr?: OcrProvider;
  jsonTransform?: JsonTransform;
};

export type FormatDetection = {
  format: LegalFormat;
  confidence: number;
  reason: string;
};

export type FormatAdapter = {
  readonly format: LegalFormat;
  readonly label: string;
  /** Erkennt das Format ohne Netzwerkzugriff. */
  detect(artifact: RawArtifact): FormatDetection | null;
  /** Reine Extraktion; kein Netzwerkzugriff. */
  extract(artifact: RawArtifact, context: ExtractContext): Promise<ExtractedDocument>;
};

export type DiscoveredDocument = {
  url: string;
  title?: string;
  format?: LegalFormat;
  sourceDocumentId?: string;
};

export type SourceAdapter = {
  readonly descriptor: SourceDescriptor;
  /** Erkennt, ob dieser Adapter die Quelle bedienen darf. */
  matches(input: { url?: string | null; sourceKey?: string | null }): boolean;
  /** Prüft die Nutzungsvoraussetzungen; blockiert vor jedem Abruf. */
  assertUsable(mode: "remote" | "manual"): void;
  /** Nur bei freigegebenen Verzeichnisquellen; sonst leer. */
  discover?(input: { url: string; fetch: ArtifactFetcher }): Promise<DiscoveredDocument[]>;
  /** Wählt das Format eines Artefakts. */
  detectFormat(artifact: RawArtifact): FormatDetection | null;
  /** Rohartefakt; ohne Freigabe wirft der Policy-Gate. */
  acquire?(input: { url: string; fetch: ArtifactFetcher }): Promise<RawArtifact>;
  /** Reine Quellenextraktion (delegiert an den Formtadapter). */
  extract(artifact: RawArtifact, context: ExtractContext): Promise<ExtractedDocument>;
};

export type ActClassification = {
  actType: LegalActType;
  language: string;
  legalFamily: "de" | "eu" | "international" | "other";
};

export type ImportProvenance = {
  adapterKey: string;
  adapterVersion: string;
  sourceKey: string;
  sourceUrl: string | null;
  finalUrl: string | null;
  retrievedAt: string;
  importedAt: string;
  fileName: string | null;
  format: LegalFormat;
  extraction: ExtractionMethod;
  sha256: string;
  size: number;
  usageBasis: string;
  publisher: string;
  http: RawArtifact["http"];
  /** Bleibt null, solange keine Quelle oder kein Nutzer sie belegt. */
  officialReference: string | null;
  verificationStatus: "unverified" | "verified" | "disputed" | "rejected";
  completeness: "complete" | "partial" | "unknown";
  ocr: boolean;
};

export type DraftProvision = {
  canonicalKey: string;
  provisionType: string;
  label: string;
  heading: string | null;
  text: string;
  paragraphs: Array<{ label: string; text: string }>;
  children: DraftProvision[];
  page: number | null;
  sortOrder: number;
};

export type LegalImportPreparationStatus = "ready" | "needs_input" | "blocked";

export type LegalImportPreparation = {
  status: LegalImportPreparationStatus;
  source: SourceDescriptor;
  format: LegalFormat;
  extraction: ExtractionMethod | null;
  metadata: ExtractedMetadata;
  classification: ActClassification;
  identity: ActIdentityAssessment | null;
  provenance: ImportProvenance | null;
  hints: ImportHint[];
  missingFields: string[];
  /** Erst bei `ready` gesetzt und validiert. */
  document: LegalActImportDocument | null;
  /** SHA-256 des kanonischen Dokuments; bindet die Bestätigung an den Entwurf. */
  preparedHash: string | null;
  /** Hinweise, die vor der Übernahme ausdrücklich bestätigt werden müssen. */
  confirmationCodes: string[];
  /** Vorschau der Transaktions-RPC; bei `ready` immer ein Dry Run. */
  preview: unknown;
  /** Struktur für die Oberfläche; keine zweite Datenhaltung. */
  outline: Array<{ label: string; heading: string | null; type: string; depth: number; page: number | null }>;
  /** Nicht als Gesetzeswortlaut übernommene Blöcke, getrennt nach Art. */
  annotations: Array<{ kind: BlockKind; text: string; page: number | null }>;
  blockedReason: string | null;
};

export type ApplyLegalImportOptions = {
  /** Ausdrückliche Übernahme; ohne diesen Wert bleibt alles Vorschau. */
  confirm: true;
  /** Muss der Prüfsumme des vorbereiteten Dokuments entsprechen. */
  preparedHash: string;
  changeKind?: "legal_change" | "technical_correction";
  correctionReason?: string | null;
  idempotencyKey?: string;
  /** Bestätigte Hinweise; ohne sie wird nichts übernommen. */
  acknowledgedHints?: string[];
};

export type LegalImportApplyResult = {
  status: string;
  applied: boolean;
  idempotent: boolean;
  runId: string | null;
  classificationSaved: boolean;
  classificationError: string | null;
  result: unknown;
};
