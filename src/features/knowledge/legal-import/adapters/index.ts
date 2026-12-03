/**
 * Öffentliche Schnittstelle der universellen Importarchitektur.
 *
 * Der bestehende Vertrag `legal-act-import/v1` und die RPC `legal_corpus_import`
 * bleiben die verbindliche Zielschnittstelle. Dieses Modul ergänzt Quellen- und
 * Formatadapter, Identitätsprüfung und den einheitlichen Dry-Run-first-Ablauf.
 */

export * from "./types";
export { prepareLegalImport, applyLegalImport, discoverLegalSource } from "./flow";
export type {
  PrepareLegalImportInput,
  PrepareLegalImportResult,
  LegalImportDependencies,
} from "./flow";
export { createEdgeArtifactFetcher, sha256Bytes } from "./http";
export type { EdgeInvoke } from "./http";
export { matchExistingAct, identityBlocksAutomaticApply } from "./identity";
export { buildLegalActDocument, classifyAct, LEGAL_IMPORT_ADAPTER_VERSION } from "./document";
export { detectFormat } from "./formats/detect";
export { normalizeStructure, detectStructuralLine, splitParagraphs } from "./structure/normalize";
export { detectMetadata, detectDocumentKind, proposeCanonicalKey } from "./structure/metadata";
export {
  sourceRegistry,
  sourceAdapters,
  findSourceAdapter,
  manualSource,
  genericWebSource,
  giiSource,
  bwLandesrechtSource,
  bwGesetzblattSource,
  rechtBundSource,
  eurLexSource,
  municipalSource,
  parseGiiToc,
} from "./sources/registry";
export { expandArchive, ZIP_LIMITS } from "./formats/zip";
export { isLegalActImportPayload } from "./formats/json";
export {
  LEGAL_FETCH_LIMITS,
  LegalSourcePolicyError,
  legalDocumentUrl,
  isPublicIpAddress,
  parseRobots,
  robotsAllowsPath,
} from "./security/urlPolicy";
