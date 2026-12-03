import type {
  ExtractContext,
  ExtractedDocument,
  FormatAdapter,
  FormatDetection,
  RawArtifact,
} from "../types";
import { htmlAdapter } from "./html";

/**
 * DOCX-Adapter. Er liest ausschließlich das Dokument-XML; Makros und
 * eingebettete Skripte werden nicht ausgeführt. DOCM-Dateien und Dokumente mit
 * VBA-Projekt werden abgewiesen.
 */

type MammothLike = {
  convertToHtml: (input: { arrayBuffer?: ArrayBuffer; buffer?: Uint8Array }) => Promise<{
    value: string;
    messages?: unknown[];
  }>;
};

const loadMammoth = async (): Promise<MammothLike> => {
  const moduleValue = (await import("mammoth")) as unknown;
  const record = moduleValue as { default?: unknown; convertToHtml?: unknown };
  const candidate = typeof record.convertToHtml === "function" ? record : record.default;
  const resolved = candidate as { convertToHtml?: unknown } | undefined;
  if (!resolved || typeof resolved.convertToHtml !== "function") {
    throw new Error("DOCX-Konvertierung ist in dieser Umgebung nicht verfügbar.");
  }
  return resolved as MammothLike;
};

const containsVbaProject = async (bytes: Uint8Array): Promise<boolean> => {
  const JSZipModule = (await import("jszip")) as unknown as {
    default?: { loadAsync: (input: Uint8Array) => Promise<{ files: Record<string, unknown> }> };
    loadAsync?: (input: Uint8Array) => Promise<{ files: Record<string, unknown> }>;
  };
  const JSZip = JSZipModule.default ?? JSZipModule;
  if (!JSZip || typeof JSZip.loadAsync !== "function") return false;
  const archive = await JSZip.loadAsync(bytes);
  return Object.keys(archive.files).some((name) => /vbaProject\.bin$/i.test(name));
};

export const docxAdapter: FormatAdapter = {
  format: "docx",
  label: "DOCX (strukturierte Überschriften und nummerierte Absätze)",
  detect(artifact: RawArtifact): FormatDetection | null {
    if (/\.docx$/i.test(artifact.fileName ?? "")) return { format: "docx", confidence: 1, reason: "DOCX-Endung" };
    if (/\.docm$/i.test(artifact.fileName ?? "")) return { format: "docx", confidence: 0.9, reason: "DOCM-Endung" };
    if (artifact.mediaType.includes("wordprocessingml")) {
      return { format: "docx", confidence: 0.95, reason: "DOCX-Medientyp" };
    }
    return null;
  },
  async extract(artifact: RawArtifact, context: ExtractContext): Promise<ExtractedDocument> {
    if (/\.docm$/i.test(artifact.fileName ?? "")) {
      throw new Error("Dokumente mit Makros (DOCM) werden nicht verarbeitet.");
    }
    if (await containsVbaProject(artifact.bytes)) {
      throw new Error("Das Dokument enthält ein VBA-Projekt und wird nicht verarbeitet.");
    }
    if (artifact.bytes.byteLength > context.limits.maxBytes) {
      throw new Error("Das DOCX überschreitet die zulässige Größe.");
    }
    const mammoth = await loadMammoth();
    const arrayBuffer = artifact.bytes.buffer.slice(
      artifact.bytes.byteOffset,
      artifact.bytes.byteOffset + artifact.bytes.byteLength,
    ) as ArrayBuffer;
    // Node- und Browser-Build von mammoth lesen unterschiedliche Schlüssel;
    // beide werden übergeben, ohne dass sich das Ergebnis unterscheidet.
    const result = await mammoth.convertToHtml({ arrayBuffer, buffer: artifact.bytes });
    if (!result.value || !/<(p|h[1-6]|table|li)\b/i.test(result.value)) {
      throw new Error("Das DOCX enthält keinen auswertbaren Text.");
    }
    const htmlBytes = new TextEncoder().encode(`<!doctype html><html><body>${result.value}</body></html>`);
    const synthetic: RawArtifact = {
      ...artifact,
      bytes: htmlBytes,
      mediaType: "text/html",
      fileName: `${artifact.fileName ?? "dokument"}.html`,
    };
    const extracted = await htmlAdapter.extract(synthetic, context);
    return {
      ...extracted,
      format: "docx",
      extraction: "docx",
      hints: [
        ...extracted.hints,
        {
          code: "docx_converted",
          severity: "info",
          message: "DOCX wurde über seine Überschriften- und Absatzstruktur in Blöcke überführt.",
        },
      ],
      reviewRequired: true,
    };
  },
};
