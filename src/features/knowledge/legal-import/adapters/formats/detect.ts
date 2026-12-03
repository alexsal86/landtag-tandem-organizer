import type { FormatDetection, LegalFormat, RawArtifact } from "../types";

const extensionOf = (fileName: string | null): string => {
  const match = fileName?.toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return match?.[1] ?? "";
};

const decodeHead = (bytes: Uint8Array, length = 1024): string =>
  new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, length));

/** Erkennt das Format an Signatur, Medientyp und Dateiendung – ohne Netzwerk. */
export const detectFormat = (artifact: RawArtifact): FormatDetection[] => {
  const results: FormatDetection[] = [];
  const bytes = artifact.bytes;
  const head = decodeHead(bytes).replace(/^\uFEFF/, "").trimStart();
  const extension = extensionOf(artifact.fileName);
  const mediaType = artifact.mediaType.split(";")[0].trim().toLowerCase();

  if (bytes.length >= 5 && head.startsWith("%PDF-")) {
    results.push({ format: "pdf", confidence: 1, reason: "PDF-Signatur" });
  }
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)) {
    const isDocx = extension === "docx" || extension === "docm" || mediaType.includes("wordprocessingml");
    results.push({
      format: isDocx ? "docx" : "zip",
      confidence: isDocx ? 1 : 0.95,
      reason: isDocx ? "DOCX-Signatur" : "ZIP-Signatur",
    });
  }
  if (head.startsWith("<?xml") || /^<([a-zA-Z][\w.-]*:)?(akomaNtoso|dokumente|norm|act|legalDocument)\b/.test(head)) {
    results.push({ format: "xml", confidence: 0.98, reason: "XML-Wurzelelement" });
  }
  if (/^<!doctype html/i.test(head) || /^<html[\s>]/i.test(head) || mediaType === "text/html") {
    results.push({ format: "html", confidence: 0.95, reason: "HTML-Dokument" });
  }
  if (mediaType === "application/json" || /^[[{]/.test(head)) {
    try {
      JSON.parse(new TextDecoder().decode(bytes));
      results.push({ format: "json", confidence: 0.95, reason: "JSON-Dokument" });
    } catch {
      // Abgeschnittenes JSON ist kein gültiges JSON-Dokument.
    }
  }
  if (extension === "md" || extension === "markdown") {
    results.push({ format: "markdown", confidence: 0.9, reason: "Markdown-Endung" });
  }
  if (["txt", "text", "gesetz", "norm"].includes(extension)) {
    results.push({ format: "text", confidence: 0.85, reason: "Text-Endung" });
  }
  if (mediaType.startsWith("text/plain")) {
    results.push({ format: "text", confidence: 0.8, reason: "text/plain" });
  }
  if (results.length === 0 && extension === "zip") {
    results.push({ format: "zip", confidence: 0.7, reason: "ZIP-Endung" });
  }

  const priority: LegalFormat[] = ["pdf", "docx", "zip", "xml", "html", "json", "markdown", "text"];
  return results.sort((left, right) => {
    if (right.confidence !== left.confidence) return right.confidence - left.confidence;
    return priority.indexOf(left.format) - priority.indexOf(right.format);
  });
};

export const magicBytesHint = (artifact: RawArtifact): string =>
  Array.from(artifact.bytes.slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join(" ");
