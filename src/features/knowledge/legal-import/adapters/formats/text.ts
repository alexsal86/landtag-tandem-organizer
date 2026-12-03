import type {
  ExtractContext,
  ExtractedBlock,
  ExtractedDocument,
  FormatAdapter,
  FormatDetection,
  RawArtifact,
} from "../types";
import { detectMetadata } from "../structure/metadata";
import { normalizeWhitespace } from "../structure/normalize";

/**
 * Text- und Markdown-Adapter. Beide sind für manuell eingefügte oder
 * bereitgestellte Texte gedacht. Die Gliederung wird nicht geraten: Zeilen
 * werden unverändert übernommen und erst in der gemeinsamen Normalisierung
 * als Überschrift, Paragraph oder Artikel erkannt.
 */

const MARKDOWN_HEADING = /^(#{1,6})\s+(.*)$/;
const MARKDOWN_LIST = /^\s*([-*+]|\d+\.)\s+/;

const stripMarkdown = (line: string): string =>
  normalizeWhitespace(
    line
      .replace(/^```.*$/, "")
      .replace(/^>\s?/, "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/__(.*?)__/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"),
  );

const textBlocks = (value: string, markdown: boolean): ExtractedBlock[] => {
  const blocks: ExtractedBlock[] = [];
  const lines = value.replace(/\r\n?/g, "\n").split("\n");
  let firstContent = true;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    if (markdown) {
      const heading = line.match(MARKDOWN_HEADING);
      if (heading) {
        const level = heading[1].length;
        const text = stripMarkdown(heading[2]);
        if (!text) continue;
        blocks.push({ kind: level === 1 ? "title" : "heading", text, level });
        firstContent = false;
        continue;
      }
    }
    const text = markdown ? stripMarkdown(line) : normalizeWhitespace(line);
    if (!text) continue;
    if (firstContent && text.length <= 300 && !/^(§|Art\.|Artikel|Teil|Kapitel|Abschnitt)\b/i.test(text)) {
      blocks.push({ kind: "title", text });
      firstContent = false;
      continue;
    }
    firstContent = false;
    if (markdown && MARKDOWN_LIST.test(line)) {
      blocks.push({ kind: "text", text: `• ${text.replace(/^[-*+]\s+/, "")}` });
      continue;
    }
    blocks.push({ kind: "text", text });
  }
  return blocks;
};

const buildExtracted = (
  artifact: RawArtifact,
  context: ExtractContext,
  markdown: boolean,
): ExtractedDocument => {
  if (artifact.bytes.byteLength > context.limits.maxBytes) {
    throw new Error("Der Text überschreitet die zulässige Größe.");
  }
  const value = new TextDecoder("utf-8", { fatal: false }).decode(artifact.bytes).replace(/^\uFEFF/, "");
  const blocks = textBlocks(value, markdown);
  const detected = detectMetadata(blocks, {
    sourceUrl: artifact.finalUrl ?? artifact.sourceUrl ?? undefined,
    retrievedAt: artifact.retrievedAt,
  });
  if (blocks.length === 0) {
    detected.hints.push({
      code: "empty_text",
      severity: "error",
      message: "Der Text ist leer.",
    });
  }
  return {
    format: markdown ? "markdown" : "text",
    extraction: markdown ? "markdown" : "text",
    metadata: detected.metadata,
    blocks,
    hints: detected.hints,
    reviewRequired: true,
  };
};

export const textAdapter: FormatAdapter = {
  format: "text",
  label: "Text (TXT, manuell eingefügter Gesetzestext)",
  detect(artifact: RawArtifact): FormatDetection | null {
    const name = artifact.fileName?.toLowerCase() ?? "";
    if (/\.(txt|text)$/.test(name)) return { format: "text", confidence: 0.9, reason: "TXT-Endung" };
    if (artifact.mediaType.startsWith("text/plain")) return { format: "text", confidence: 0.85, reason: "text/plain" };
    return null;
  },
  async extract(artifact: RawArtifact, context: ExtractContext) {
    return buildExtracted(artifact, context, false);
  },
};

export const markdownAdapter: FormatAdapter = {
  format: "markdown",
  label: "Markdown",
  detect(artifact: RawArtifact): FormatDetection | null {
    if (/\.(md|markdown)$/i.test(artifact.fileName ?? "")) {
      return { format: "markdown", confidence: 0.95, reason: "Markdown-Endung" };
    }
    return null;
  },
  async extract(artifact: RawArtifact, context: ExtractContext) {
    return buildExtracted(artifact, context, true);
  },
};
