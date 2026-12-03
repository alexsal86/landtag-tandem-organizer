import type {
  ExtractContext,
  ExtractedBlock,
  ExtractedDocument,
  FormatAdapter,
  FormatDetection,
  ImportHint,
  PdfPageInput,
  PdfTextProvider,
  RawArtifact,
} from "../types";
import { detectMetadata } from "../structure/metadata";
import { normalizeWhitespace } from "../structure/normalize";

/**
 * PDF-Adapter für PDFs mit eingebettetem Text.
 *
 * - erkennt wiederkehrende Kopf- und Fußzeilen und entfernt sie aus dem Text,
 * - ordnet zweispaltige Seiten spaltenweise,
 * - führt Seitenumbrüche mit Bindestrich zusammen,
 * - behält die Seitenzahl je Norm für den Herkunftsnachweis,
 * - kennzeichnet OCR-Ergebnisse ausdrücklich als prüfungsbedürftig.
 *
 * Die PDF-Infrastruktur stammt aus `src/lib/pdfjs.ts`; OCR wird über einen
 * injizierten Provider genutzt, damit kein zweiter OCR-Weg entsteht.
 */

const FOOTNOTE_LINE = /^(?:[¹²³⁴⁵⁶⁷⁸⁹⁰]+|[*†‡]{1,3}|\d{1,3}\))\s+\S/;
const PAGE_NUMBER = /^(?:[-–—]\s*)?(?:seite|page|s\.)?\s*\d{1,4}\s*(?:[-–—])?$/i;

const normalizeLine = (value: string): string =>
  normalizeWhitespace(value)
    .replace(/\s+/g, " ")
    .replace(/(\p{Ll})-\s*$/u, "$1");

const lineKey = (value: string): string =>
  normalizeLine(value)
    .toLowerCase()
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim();

type PreparedPage = {
  pageNumber: number;
  width: number;
  height: number;
  lines: Array<{ text: string; x: number; y: number }>;
};

const preparePage = (page: PdfPageInput): PreparedPage => ({
  pageNumber: page.pageNumber,
  width: page.width > 0 ? page.width : 595,
  height: page.height > 0 ? page.height : 842,
  lines: page.lines
    .map((line) => ({ text: normalizeLine(line.text), x: line.x, y: line.y }))
    .filter((line) => line.text.length > 0),
});

/** Entfernt Zeilen, die auf mindestens der Hälfte der Seiten im Kopf/Fuß stehen. */
export const stripRepeatedMargins = (pages: readonly PreparedPage[]): { pages: PreparedPage[]; removed: string[] } => {
  if (pages.length < 3) return { pages: [...pages], removed: [] };
  const counts = new Map<string, number>();
  for (const page of pages) {
    const seen = new Set<string>();
    for (const line of page.lines) {
      const inMargin = line.y <= page.height * 0.12 || line.y >= page.height * 0.86;
      if (!inMargin) continue;
      const key = lineKey(line.text);
      if (!key || PAGE_NUMBER.test(line.text)) continue;
      if (!seen.has(key)) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        seen.add(key);
      }
    }
  }
  const repeated = new Set(
    Array.from(counts.entries())
      .filter(([, count]) => count / pages.length >= 0.5)
      .map(([key]) => key),
  );
  if (repeated.size === 0) return { pages: [...pages], removed: [] };
  const removed: string[] = [];
  const cleaned = pages.map((page) => ({
    ...page,
    lines: page.lines.filter((line) => {
      const inMargin = line.y <= page.height * 0.12 || line.y >= page.height * 0.86;
      if (!inMargin) return true;
      const key = lineKey(line.text);
      const drop = repeated.has(key) || PAGE_NUMBER.test(line.text);
      if (drop && !PAGE_NUMBER.test(line.text)) removed.push(line.text);
      return !drop;
    }),
  }));
  return { pages: cleaned, removed: [...new Set(removed)] };
};

const isTwoColumn = (page: PreparedPage): boolean => {
  const split = page.width * 0.48;
  const left = page.lines.filter((line) => line.x < split);
  const right = page.lines.filter((line) => line.x >= split);
  if (left.length < 2 || right.length < 2) return false;
  const maxLeft = Math.max(...left.map((line) => line.x));
  const minRight = Math.min(...right.map((line) => line.x));
  return minRight - maxLeft > page.width * 0.04;
};

export const orderPageLines = (page: PreparedPage): Array<{ text: string; x: number; y: number }> => {
  if (!isTwoColumn(page)) return [...page.lines].sort((left, right) => left.y - right.y || left.x - right.x);
  const split = page.width * 0.48;
  const left = page.lines.filter((line) => line.x < split).sort((a, b) => a.y - b.y);
  const right = page.lines.filter((line) => line.x >= split).sort((a, b) => a.y - b.y);
  return [...left, ...right];
};

export type PdfLayoutResult = {
  blocks: ExtractedBlock[];
  hints: ImportHint[];
  pagesWithText: number;
  totalPages: number;
};

/** Reine Layout-Rekonstruktion ohne PDF-Bibliothek; separat testbar. */
export const reconstructPdfBlocks = (input: readonly PdfPageInput[]): PdfLayoutResult => {
  const prepared = input.map(preparePage);
  const stripped = stripRepeatedMargins(prepared);
  const hints: ImportHint[] = [];
  if (stripped.removed.length > 0) {
    hints.push({
      code: "pdf_repeated_margins_removed",
      severity: "info",
      message: `Wiederkehrende Kopf-/Fußzeilen wurden entfernt (${stripped.removed.slice(0, 3).join(", ")}).`,
    });
  }
  if (prepared.some(isTwoColumn)) {
    hints.push({
      code: "pdf_columns_detected",
      severity: "info",
      message: "Mindestens eine Seite wurde als zweispaltig erkannt und spaltenweise gelesen.",
    });
  }

  const blocks: ExtractedBlock[] = [];
  let pagesWithText = 0;
  for (const page of stripped.pages) {
    const lines = orderPageLines(page);
    if (lines.some((line) => line.text.trim().length > 0)) pagesWithText += 1;
    let previous: ExtractedBlock | null = null;
    for (const line of lines) {
      const text = line.text.trim();
      if (!text) continue;
      const bottom = line.y >= page.height * 0.86;
      const kind: ExtractedBlock["kind"] = bottom && FOOTNOTE_LINE.test(text) ? "footnote" : "text";
      if (
        kind === "text" &&
        previous &&
        previous.kind === "text" &&
        previous.page === page.pageNumber &&
        /-$/.test(previous.text) === false &&
        /^[a-zäöüß]/.test(text) &&
        !/^(§|Art\.|Artikel|\d+\.)/.test(text)
      ) {
        previous.text = `${previous.text} ${text}`.replace(/\s+/g, " ");
        continue;
      }
      const block: ExtractedBlock = { kind, text, page: page.pageNumber };
      blocks.push(block);
      previous = block;
    }
  }
  return { blocks, hints, pagesWithText, totalPages: input.length };
};

const loadPdfPages: PdfTextProvider = async (bytes: Uint8Array): Promise<PdfPageInput[]> => {
  const pdfjs = await import("@/lib/pdfjs");
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const pages: PdfPageInput[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items as unknown[];
    const lines: PdfPageInput["lines"] = [];
    for (const item of items) {
      if (!item || typeof item !== "object" || !("str" in item) || !("transform" in item)) continue;
      const candidate = item as { str?: unknown; transform?: unknown };
      const text = typeof candidate.str === "string" ? candidate.str : "";
      const transform = Array.isArray(candidate.transform) ? candidate.transform : null;
      if (!text.trim() || !transform || typeof transform[4] !== "number" || typeof transform[5] !== "number") continue;
      lines.push({ text, x: transform[4], y: viewport.height - transform[5] });
    }
    pages.push({ pageNumber, width: viewport.width, height: viewport.height, lines });
  }
  return pages;
};

export const pdfAdapter: FormatAdapter = {
  format: "pdf",
  label: "PDF (amtliche Gesetzblätter und Gesetzesfassungen)",
  detect(artifact: RawArtifact): FormatDetection | null {
    const head = new TextDecoder("latin1").decode(artifact.bytes.slice(0, 8));
    if (head.startsWith("%PDF-") || artifact.mediaType === "application/pdf") {
      return { format: "pdf", confidence: 1, reason: "PDF-Signatur" };
    }
    return null;
  },
  async extract(artifact: RawArtifact, context: ExtractContext): Promise<ExtractedDocument> {
    if (artifact.bytes.byteLength > context.limits.maxBytes) {
      throw new Error("Das PDF überschreitet die zulässige Größe.");
    }
    const pages = await (context.pdfText ?? loadPdfPages)(artifact.bytes);
    const layout = reconstructPdfBlocks(pages);
    const hints = [...layout.hints];
    let extraction: ExtractedDocument["extraction"] = "pdf-text";

    const textLength = layout.blocks.reduce((total, block) => total + block.text.length, 0);
    const needsOcr = pages.length > 0 && (textLength < pages.length * 40 || layout.pagesWithText / pages.length < 0.5);
    if (needsOcr) {
      if (!context.ocr) {
        hints.push({
          code: "pdf_without_text",
          severity: "error",
          message:
            "Das PDF enthält kaum eingebetteten Text. Es ist eine OCR-Erkennung erforderlich; das Ergebnis muss fachlich geprüft werden.",
        });
      } else {
        const ocrBlocks: ExtractedBlock[] = [];
        for (const page of pages) {
          const text = await context.ocr({ bytes: artifact.bytes, pageNumber: page.pageNumber, mediaType: artifact.mediaType });
          for (const line of text.split(/\r?\n/)) {
            const value = normalizeWhitespace(line);
            if (value) ocrBlocks.push({ kind: "text", text: value, page: page.pageNumber });
          }
        }
        layout.blocks.length = 0;
        layout.blocks.push(...ocrBlocks);
        extraction = "pdf-ocr";
        hints.push({
          code: "pdf_ocr_review_required",
          severity: "warning",
          message:
            "Der Text wurde per OCR erkannt. Erkannte Zeichen, Absätze und Nummern sind besonders prüfungsbedürftig und dürfen nicht ungeprüft veröffentlicht werden.",
          requiresConfirmation: true,
        });
      }
    }

    const detected = detectMetadata(layout.blocks, {
      sourceUrl: artifact.finalUrl ?? artifact.sourceUrl ?? undefined,
      sourceDocumentId: artifact.fileName ?? artifact.finalUrl ?? undefined,
      retrievedAt: artifact.retrievedAt,
    });
    hints.push(...detected.hints);
    if (pages.length === 0) {
      hints.push({ code: "pdf_empty", severity: "error", message: "Das PDF enthält keine lesbaren Seiten." });
    }
    return {
      format: "pdf",
      extraction,
      metadata: detected.metadata,
      blocks: layout.blocks,
      hints,
      reviewRequired: true,
    };
  },
};
