import type { ExtractContext, ImportHint, LegalFormat, RawArtifact } from "../types";
import { detectFormat } from "./detect";

/**
 * Sichere Archivöffnung. Begrenzt Einträge, Einzel- und Gesamtgröße, weist
 * Path Traversal, absolute Pfade, verschlüsselte Einträge und verschachtelte
 * Archive ab. Jeder Eintrag wird als eigenes Dokument weiterverarbeitet und
 * getrennt validiert.
 */

export const ZIP_LIMITS = {
  maxEntries: 200,
  maxEntryBytes: 10 * 1024 * 1024,
  maxTotalBytes: 50 * 1024 * 1024,
  maxDocuments: 50,
  /** Nur die oberste Archivebene; verschachtelte Archive werden abgewiesen. */
  maxArchiveDepth: 0,
} as const;

export type ArchiveEntry = {
  name: string;
  artifact: RawArtifact;
  format: LegalFormat;
};

export type ArchiveExpansion = {
  entries: ArchiveEntry[];
  skipped: Array<{ name: string; reason: string }>;
  hints: ImportHint[];
};

const UNSUPPORTED_EXTENSION = /\.(exe|dll|so|dylib|bat|cmd|sh|ps1|js|mjs|jar|class|msi|apk|dmg|iso)$/i;
const METADATA_ENTRY = /^(__MACOSX\/|\.DS_Store$|Thumbs\.db$)/i;

export const isSafeArchivePath = (name: string): boolean => safePath(name) !== null;

/**
 * Erkennt ein Archiv an seiner tatsächlichen Signatur – unabhängig von Name
 * und Dateiendung. Umbenannte Archive werden so nicht als Dokument gelesen.
 */
export const isArchiveContainer = (bytes: Uint8Array): boolean =>
  bytes.length >= 4 &&
  bytes[0] === 0x50 &&
  bytes[1] === 0x4b &&
  (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);

const mediaTypeFor = (format: LegalFormat): string =>
  format === "pdf"
    ? "application/pdf"
    : format === "json"
      ? "application/json"
      : format === "xml"
        ? "application/xml"
        : format === "html"
          ? "text/html"
          : format === "docx"
            ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            : "text/plain";

const safePath = (name: string): string | null => {
  if (!name || name.includes("\u0000")) return null;
  const normalized = name.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) return null;
  if (normalized.split("/").some((part) => part === "..")) return null;
  return normalized;
};

const formatForEntry = (name: string, mediaType: string): LegalFormat | null => {
  const extension = name.toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1] ?? "";
  if (extension === "xml") return "xml";
  if (extension === "html" || extension === "htm") return "html";
  if (extension === "pdf") return "pdf";
  if (extension === "json") return "json";
  if (extension === "md" || extension === "markdown") return "markdown";
  if (["txt", "text", "gesetz", "norm"].includes(extension)) return "text";
  if (extension === "docx") return "docx";
  if (["docm", "zip", "doc", "odt", "rtf"].includes(extension)) return null;
  if (extension === "zip" || extension === "docm") return null;
  if (mediaType.startsWith("text/")) return "text";
  return null;
};

export const expandArchive = async (
  artifact: RawArtifact,
  context: ExtractContext,
  options: { depth?: number } = {},
): Promise<ArchiveExpansion> => {
  const depth = options.depth ?? 0;
  if (depth > context.limits.maxArchiveDepth) {
    throw new Error("Verschachtelte Archive werden nicht verarbeitet.");
  }
  const JSZipModule = (await import("jszip")) as unknown as {
    default?: { loadAsync: (input: Uint8Array) => Promise<ZipArchive> };
    loadAsync?: (input: Uint8Array) => Promise<ZipArchive>;
  };
  const JSZip = JSZipModule.default ?? JSZipModule;
  if (!JSZip || typeof JSZip.loadAsync !== "function") {
    throw new Error("Archivverarbeitung ist in dieser Umgebung nicht verfügbar.");
  }

  type ZipEntry = {
    name: string;
    dir: boolean;
    async: (type: "uint8array") => Promise<Uint8Array>;
    _data?: { uncompressedSize?: number };
  };
  type ZipArchive = { files: Record<string, ZipEntry> };

  let archive: ZipArchive;
  try {
    archive = await JSZip.loadAsync(artifact.bytes);
  } catch {
    throw new Error("Das Archiv ist beschädigt, verschlüsselt oder kein gültiges ZIP.");
  }

  const names = Object.keys(archive.files);
  if (names.length > context.limits.maxArchiveEntries) {
    throw new Error(`Das Archiv enthält mehr als ${context.limits.maxArchiveEntries} Einträge.`);
  }

  const documentLimit = Math.min(context.limits.maxDocuments, ZIP_LIMITS.maxDocuments);
  const totalLimit = Math.min(context.limits.maxArchiveTotalBytes, context.limits.maxImportBytes);
  const entries: ArchiveEntry[] = [];
  const skipped: ArchiveExpansion["skipped"] = [];
  const hints: ImportHint[] = [];
  let total = 0;
  let documents = 0;

  for (const originalName of names) {
    const file = archive.files[originalName];
    if (!file || file.dir) continue;
    if (METADATA_ENTRY.test(originalName)) continue;
    const name = safePath(originalName);
    if (!name) {
      skipped.push({ name: originalName, reason: "unsicherer Pfad" });
      continue;
    }
    if (UNSUPPORTED_EXTENSION.test(name)) {
      skipped.push({ name, reason: "ausführbare oder nicht unterstützte Datei" });
      continue;
    }
    const format = formatForEntry(name, "");
    if (!format) {
      skipped.push({ name, reason: "nicht unterstütztes Format oder verschachteltes Archiv" });
      continue;
    }
    const declaredSize = file._data?.uncompressedSize;
    if (typeof declaredSize === "number" && declaredSize > context.limits.maxArchiveEntryBytes) {
      skipped.push({ name, reason: "Eintrag zu groß" });
      continue;
    }
    const bytes = await file.async("uint8array");
    if (bytes.byteLength > context.limits.maxArchiveEntryBytes) {
      skipped.push({ name, reason: "Eintrag zu groß" });
      continue;
    }
    if (isArchiveContainer(bytes)) {
      skipped.push({ name, reason: "verschachteltes oder umbenanntes Archiv" });
      continue;
    }
    if (documents >= documentLimit) {
      throw new Error(`Der Import enthält mehr als ${documentLimit} Dokumente.`);
    }
    total += bytes.byteLength;
    if (total > totalLimit) {
      throw new Error("Der Import überschreitet die zulässige Gesamtgröße (Schutz vor ZIP-Bomben).");
    }
    documents += 1;
    const mediaType = mediaTypeFor(format);
    const sha256 = await sha256Hex(bytes);
    const entryArtifact: RawArtifact = {
      bytes,
      mediaType,
      fileName: name,
      sourceUrl: artifact.sourceUrl,
      finalUrl: artifact.finalUrl,
      retrievedAt: artifact.retrievedAt,
      http: artifact.http,
      sha256,
    };
    const detected = detectFormat(entryArtifact)[0];
    // Das tatsächliche Format ersetzt eine falsche Endung; nur der Inhalt zählt.
    const actual = detected?.format ?? format;
    entries.push({
      name,
      artifact: { ...entryArtifact, mediaType: mediaTypeFor(actual) },
      format: actual,
    });
  }

  if (documents > documentLimit) {
    throw new Error(`Der Import enthält mehr als ${documentLimit} Dokumente.`);
  }
  if (skipped.length > 0) {
    hints.push({
      code: "archive_entries_skipped",
      severity: "warning",
      message: `${skipped.length} Archiv-Einträge wurden nicht übernommen: ${skipped
        .slice(0, 5)
        .map((entry) => `${entry.name} (${entry.reason})`)
        .join(", ")}.`,
    });
  }
  if (entries.length === 0) {
    hints.push({
      code: "archive_without_supported_documents",
      severity: "error",
      message: "Das Archiv enthält keine unterstützten Rechtsdokumente.",
    });
  }
  return { entries, skipped, hints };
};

const sha256Hex = async (bytes: Uint8Array): Promise<string> => {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Web Crypto ist in dieser Umgebung nicht verfügbar.");
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};
