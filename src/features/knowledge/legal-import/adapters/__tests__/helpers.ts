import type { ExtractContext, RawArtifact, SourceDescriptor } from "../types";
import { manualSource } from "../sources/registry";

export const TEST_NOW = "2026-12-03T10:00:00.000Z";

export const artifactOf = (
  bytes: Uint8Array | string,
  input: { fileName?: string; mediaType?: string; sourceUrl?: string } = {},
): RawArtifact => {
  const data = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  return {
    bytes: data,
    mediaType: input.mediaType ?? "application/octet-stream",
    fileName: input.fileName ?? null,
    sourceUrl: input.sourceUrl ?? null,
    finalUrl: input.sourceUrl ?? null,
    retrievedAt: TEST_NOW,
    http: { status: 200, etag: null, lastModified: null, contentLength: data.byteLength },
    sha256: "a".repeat(64),
  };
};

export const contextFor = (source: SourceDescriptor = manualSource): ExtractContext => ({
  source,
  now: TEST_NOW,
  limits: {
    maxBytes: 25 * 1024 * 1024,
    maxProvisions: 5000,
    maxDepth: 20,
    maxArchiveEntries: 200,
    maxArchiveEntryBytes: 10 * 1024 * 1024,
    maxArchiveTotalBytes: 50 * 1024 * 1024,
    maxDocuments: 50,
    maxArchiveDepth: 0,
    maxImportBytes: 50 * 1024 * 1024,
  },
});
