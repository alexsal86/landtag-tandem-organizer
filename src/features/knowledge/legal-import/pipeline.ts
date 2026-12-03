import {
  LEGAL_ACT_IMPORT_CHANGE_KINDS,
  parseLegalActImport,
  type LegalActImportChangeKind,
  type LegalActImportDocument,
} from "./contract";

export const LEGAL_ACT_IMPORT_RPC = "legal_corpus_import" as const;

export type LegalImportRpcError = {
  code?: string;
  message?: string;
};

export type LegalImportRpc = (
  fn: typeof LEGAL_ACT_IMPORT_RPC,
  args: {
    p_payload: LegalActImportDocument;
    p_payload_hash: string;
    p_dry_run: boolean;
    p_idempotency_key: string;
    p_change_kind: LegalActImportChangeKind;
    p_correction_reason: string | null;
  },
) => Promise<{ data: unknown; error: LegalImportRpcError | null }>;

export type LegalImportResult = {
  status: "create" | "correct" | "unchanged" | "conflict" | "failed" | "preview";
  applied: boolean;
  idempotent: boolean;
  dry_run: boolean;
  payload_hash: string;
  idempotency_key: string;
  change_kind: LegalActImportChangeKind;
  source_key?: string;
  run_id?: string;
  act?: {
    action?: string;
    id?: string | null;
    canonical_key?: string;
    existing?: boolean;
  };
  version?: {
    action?: string;
    id?: string | null;
    version_label?: string;
    content_hash?: string;
    existing_content_hash?: string;
    existing_published?: boolean;
  };
  counts?: {
    provisions?: number;
    provisions_created?: number;
    provisions_replaced?: number;
    conflicts?: number;
  };
  changes?: Array<{ kind: string; path?: string; message: string }>;
  conflicts?: Array<{ code: string; path?: string; message: string }>;
  error?: string;
  message?: string;
};

export class LegalActImportError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "LegalActImportError";
    this.code = code;
  }
}

export type RunLegalActImportOptions = {
  rpc: LegalImportRpc;
  /** Standardmäßig true: Ein Import ohne ausdrückliche Freigabe bleibt Vorschau. */
  dryRun?: boolean;
  changeKind?: LegalActImportChangeKind;
  correctionReason?: string | null;
  idempotencyKey?: string;
};

const IDEMPOTENCY_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{7,127}$/;

/**
 * Stabile JSON-Darstellung für die SHA-256-Dokumentprüfsumme. Objektschlüssel
 * werden rekursiv sortiert; Arrays behalten ihre Reihenfolge, weil sie bei
 * Normen und Absätzen fachlich bedeutsam ist.
 */
export const canonicalizeJson = (value: unknown): string => {
  const normalize = (current: unknown): unknown => {
    if (Array.isArray(current)) {
      return current.map(normalize);
    }
    if (current && typeof current === "object") {
      const record = current as Record<string, unknown>;
      return Object.keys(record)
        .sort()
        .reduce<Record<string, unknown>>((result, key) => {
          if (record[key] !== undefined) {
            result[key] = normalize(record[key]);
          }
          return result;
        }, {});
    }
    return current;
  };
  return JSON.stringify(normalize(value));
};

export const sha256Hex = async (value: string): Promise<string> => {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new LegalActImportError("Web Crypto ist in dieser Umgebung nicht verfügbar.");
  }
  const bytes = new TextEncoder().encode(value);
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const hashLegalActImport = async (document: LegalActImportDocument): Promise<string> =>
  sha256Hex(canonicalizeJson(document));

/**
 * Validiert das Dokument, berechnet die kanonische Prüfsumme und ruft die
 * transaktionale Import-RPC auf. Ohne `dryRun: false` wird ausschließlich eine
 * Vorschau erzeugt. Es findet kein Netzabruf und keine automatische
 * Datenquellenübernahme statt.
 */
export const runLegalActImport = async (
  payload: unknown,
  options: RunLegalActImportOptions,
): Promise<LegalImportResult> => {
  const document = parseLegalActImport(payload);
  const changeKind = options.changeKind ?? "legal_change";
  const dryRun = options.dryRun ?? true;
  if (!LEGAL_ACT_IMPORT_CHANGE_KINDS.includes(changeKind)) {
    throw new LegalActImportError(`Unbekannte Importart: ${changeKind}`);
  }
  if (changeKind === "technical_correction" && !options.correctionReason?.trim()) {
    throw new LegalActImportError("Eine technische Korrektur benötigt eine Begründung.");
  }

  const payloadHash = await hashLegalActImport(document);
  const idempotencyKey = options.idempotencyKey?.trim() || payloadHash;
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
    throw new LegalActImportError("Der Idempotenzschlüssel ist ungültig.");
  }

  const response = await options.rpc(LEGAL_ACT_IMPORT_RPC, {
    p_payload: document,
    p_payload_hash: payloadHash,
    p_dry_run: dryRun,
    p_idempotency_key: idempotencyKey,
    p_change_kind: changeKind,
    p_correction_reason: changeKind === "technical_correction"
      ? options.correctionReason?.trim() ?? null
      : null,
  });

  if (response.error) {
    throw new LegalActImportError(
      response.error.message ?? "Der Import konnte nicht ausgeführt werden.",
      response.error.code,
    );
  }
  if (!response.data || typeof response.data !== "object" || Array.isArray(response.data)) {
    throw new LegalActImportError("Die Import-RPC lieferte kein Ergebnisobjekt.");
  }

  const result = response.data as LegalImportResult;
  return {
    ...result,
    dry_run: result.dry_run ?? dryRun,
    idempotent: result.idempotent ?? false,
    applied: result.applied ?? false,
    payload_hash: result.payload_hash ?? payloadHash,
    idempotency_key: result.idempotency_key ?? idempotencyKey,
    change_kind: result.change_kind ?? changeKind,
  };
};
