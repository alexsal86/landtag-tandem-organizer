import type { ArtifactFetcher, HttpArtifact, RawArtifact } from "./types";
import { LEGAL_FETCH_LIMITS } from "./security/urlPolicy";

/**
 * Client für die Edge Function `legal-source-fetch`. Die verbindliche
 * SSRF-, robots- und Größenprüfung liegt serverseitig. Der Client prüft die
 * zurückgelieferte Prüfsumme erneut, damit ein manipulierter Transport nicht
 * unbemerkt bleibt.
 */

export type EdgeInvoke = (
  name: "legal-source-fetch",
  options: { body: Record<string, unknown> },
) => Promise<{ data: unknown; error: { message?: string } | null }>;

const base64ToBytes = (value: string): Uint8Array => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
};

export const sha256Bytes = async (bytes: Uint8Array): Promise<string> => {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Web Crypto ist in dieser Umgebung nicht verfügbar.");
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const parseHttpArtifact = (value: unknown): HttpArtifact => {
  if (!value || typeof value !== "object") throw new Error("Die Abrufantwort ist ungültig.");
  const record = value as Record<string, unknown>;
  if (typeof record.content !== "string" || (record.encoding !== "base64" && record.encoding !== "utf8")) {
    throw new Error("Die Abrufantwort enthält keinen gültigen Inhalt.");
  }
  if (typeof record.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(record.sha256)) {
    throw new Error("Die Abrufantwort enthält keine gültige SHA-256-Prüfsumme.");
  }
  const httpRecord = (record.http ?? {}) as Record<string, unknown>;
  return {
    content: record.content,
    encoding: record.encoding,
    sha256: record.sha256,
    mediaType: typeof record.mediaType === "string" ? record.mediaType : "application/octet-stream",
    fileName: typeof record.fileName === "string" ? record.fileName : null,
    sourceUrl: typeof record.sourceUrl === "string" ? record.sourceUrl : null,
    finalUrl: typeof record.finalUrl === "string" ? record.finalUrl : null,
    retrievedAt: typeof record.retrievedAt === "string" ? record.retrievedAt : new Date().toISOString(),
    http: {
      status: typeof httpRecord.status === "number" ? httpRecord.status : null,
      etag: typeof httpRecord.etag === "string" ? httpRecord.etag : null,
      lastModified: typeof httpRecord.lastModified === "string" ? httpRecord.lastModified : null,
      contentLength: typeof httpRecord.contentLength === "number" ? httpRecord.contentLength : null,
    },
  };
};

export const createEdgeArtifactFetcher = (invoke: EdgeInvoke): ArtifactFetcher => async (url) => {
  const response = await invoke("legal-source-fetch", { body: { url } });
  if (response.error) {
    throw new Error(response.error.message ?? "Die Quelle konnte nicht abgerufen werden.");
  }
  const payload = parseHttpArtifact(response.data);
  const bytes = payload.encoding === "base64" ? base64ToBytes(payload.content) : new TextEncoder().encode(payload.content);
  if (bytes.byteLength > LEGAL_FETCH_LIMITS.maxBytes) {
    throw new Error("Die Quelle überschreitet die zulässige Dateigröße.");
  }
  const sha = await sha256Bytes(bytes);
  if (sha !== payload.sha256) {
    throw new Error("Die Inhaltsprüfsumme der Abrufantwort stimmt nicht überein; der Inhalt wurde verworfen.");
  }
  const artifact: RawArtifact = {
    bytes,
    mediaType: payload.mediaType,
    fileName: payload.fileName,
    sourceUrl: payload.sourceUrl,
    finalUrl: payload.finalUrl,
    retrievedAt: payload.retrievedAt,
    http: payload.http,
    sha256: sha,
  };
  return artifact;
};
