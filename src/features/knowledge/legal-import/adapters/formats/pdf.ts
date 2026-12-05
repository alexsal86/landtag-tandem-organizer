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
import { decideHyphenation } from "../structure/hyphenation";

/**
 * PDF-Adapter für PDFs mit eingebettetem Text.
 *
 * - erkennt wiederkehrende Kopf- und Fußzeilen und entfernt sie aus dem Text,
 * - ordnet zweispaltige Seiten spaltenweise,
 * - führt eine Worttrennung am Zeilen- und Seitennende wieder zu einem Wort
 *   zusammen (ohne Leerzeichen),
 * - behält die Seitenzahl je Norm für den Herkunftsnachweis,
 * - kennzeichnet OCR-Ergebnisse ausdrücklich als prüfungsbedürftig.
 *
 * Die PDF-Infrastruktur stammt aus `src/lib/pdfjs.ts`; OCR wird über einen
 * injizierten Provider genutzt, damit kein zweiter OCR-Weg entsteht.
 */

const FOOTNOTE_LINE = /^(?:[¹²³⁴⁵⁶⁷⁸⁹⁰]+|[*†‡]{1,3}|\d{1,3}\))\s+\S/;
const PAGE_NUMBER = /^(?:[-–—]\s*)?(?:seite|page|s\.)?\s*\d{1,4}\s*(?:[-–—])?$/i;

/**
 * „Seite 3“, „- 12 -“ und „S. 5“ sind eindeutig Seitennummern. Eine nackte
 * Zahl gilt nur ganz am Blattrand als Seitennummer, damit ein Jahr oder eine
 * Listennummer im Text nicht stillschweigend verschwindet.
 */
const isPageNumber = (text: string, page: PreparedPage, y: number): boolean => {
  if (!PAGE_NUMBER.test(text)) return false;
  if (/seite|page|s\.|[-–—]/i.test(text)) return true;
  return y <= page.height * 0.06 || y >= page.height * 0.94;
};

/**
 * Der Zeilenend-Bindestrich bleibt erhalten: Er ist der einzige Beleg dafür,
 * dass ein Wort getrennt wurde, und wird erst beim Zusammenführen ausgewertet.
 * Ein früheres Entfernen machte jede Worttrennung unkenntlich und erzeugte
 * anschließend ein Leerzeichen mitten im Wort.
 */
const normalizeLine = (value: string): string =>
  normalizeWhitespace(value).replace(/\s+/g, " ");

/** Vergleichsschlüssel für wiederkehrende Kopf-/Fußzeilen (ohne Trennzeichen). */
const lineKey = (value: string): string =>
  normalizeLine(value)
    .toLowerCase()
    .replace(/(\p{Ll})-$/u, "$1")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim();

const LOWER_CONTINUATION = /^[a-zäöüß]/;
const STRUCTURAL_CONTINUATION = /^(?:§|Art\.|Artikel|\d+\.)/;

/**
 * Entscheidet, ob eine Zeile die vorherige fortsetzt, und liefert den
 * zusammengeführten Text.
 *
 * - Worttrennung („Verfassungsän-“ + „derung“): der Bindestrich entfällt, es
 *   wird ohne Leerzeichen angehängt — am Zeilen- wie am Seitenende.
 * - gewöhnlicher Umbruch: Verbindung mit einem Leerzeichen; ein
 *   Kleinbuchstabe am Anfang belegt im Deutschen eine Fortsetzung, denn ein
 *   neuer Satz beginnt groß. Das gilt am Seitenende wie mitten auf der Seite.
 * - echter Bindestrich vor einem großen Wort („Baden-“ + „Württemberg“) bleibt
 *   unverbunden, weil daraus kein neues Wort entsteht.
 *
 * Ein Trennstrich, der eine Zusammensetzung nur trennt („Anti-“ + „diskriminierung“),
 * wird bewusst wie eine Silbentrennung behandelt; aus dem PDF ist nicht
 * entscheidbar, ob der Bindestrich zur Schreibweise gehört.
 */
type Continuation = {
  join: boolean;
  text: string;
  hint: ImportHint | null;
};

/**
 * Entscheidet eine Fortsetzung samt Prüfhinweis. Ein Bindestrich an einer
 * Spalten-, Seiten- oder Absatzgrenze bleibt stehen und wird als unklar
 * gekennzeichnet; ein kurzes oder belegtes Präfix vor einem kleinen Wort
 * („E-“ + „Mail“) wird ebenfalls nicht stillschweigend verklebt.
 */
const continuedLineText = (
  previous: ExtractedBlock,
  text: string,
  pageNumber: number,
  boundary: boolean,
): Continuation | null => {
  if (previous.kind !== "text") return null;
  // Auch eine große Fortsetzung nach einem Bindestrich wird bewertet: Sie
  // bleibt als echter Bindestrich stehen und wird als unklar gekennzeichnet.
  if (!/^\p{L}/u.test(text) || STRUCTURAL_CONTINUATION.test(text)) {
    return null;
  }
  if (PAGE_NUMBER.test(text) || PAGE_NUMBER.test(previous.text)) return null;
  if (previous.page !== pageNumber && previous.page !== pageNumber - 1) return null;

  const decision = decideHyphenation(previous.text, text);
  if (decision.kind === "line_break") {
    // Ein großer Anfang oder eine Grenze eröffnet einen neuen Absatz; nur ein
    // kleiner Anfang setzt den Satz fort (wie bisher).
    if (!LOWER_CONTINUATION.test(text) || boundary) return null;
    return { join: true, text: decision.text, hint: null };
  }
  if (decision.kind === "compound_hyphen") {
    return {
      join: false,
      text: previous.text,
      hint: decision.ambiguous
        ? {
            code: "hyphenation_ambiguous_join",
            severity: "warning",
            message: `Der Bindestrich zwischen „${previous.text.split(/\s+/).pop() ?? ""}“ und „${text}“ bleibt stehen; ob er zur Schreibweise gehört oder eine Trennung ist, muss manuell geprüft werden.`,
            requiresConfirmation: true,
          }
        : null,
    };
  }
  if (boundary) {
    return {
      join: false,
      text: previous.text,
      hint: {
        code: "hyphenation_boundary_hyphen",
        severity: "warning",
        message: `Ein Bindestrich endet an einer Spalten-, Seiten- oder Absatzgrenze („${previous.text.split(/\s+/).pop() ?? ""}“); die Fortsetzung „${text}“ ist unklar und muss manuell geprüft werden.`,
        requiresConfirmation: true,
      },
    };
  }
  return { join: true, text: decision.text, hint: null };
};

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

/**
 * Entfernt Seitennummern im Kopf/Fuß immer und wiederkehrende Kopf-/Fußzeilen
 * ab drei Seiten. Bisher blieben Seitennummern ohne wiederkehrende Zeile im
 * Text stehen und wurden dann mitten in die Norm hinein fortgeschrieben.
 */
export const stripRepeatedMargins = (pages: readonly PreparedPage[]): { pages: PreparedPage[]; removed: string[] } => {
  const counts = new Map<string, number>();
  if (pages.length >= 3) {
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
  }
  const repeated = new Set(
    Array.from(counts.entries())
      .filter(([, count]) => count / pages.length >= 0.5)
      .map(([key]) => key),
  );
  const removed: string[] = [];
  const cleaned = pages.map((page) => ({
    ...page,
    lines: page.lines.filter((line) => {
      const inMargin = line.y <= page.height * 0.12 || line.y >= page.height * 0.86;
      if (!inMargin) return true;
      if (isPageNumber(line.text, page, line.y)) return false;
      const drop = repeated.has(lineKey(line.text));
      if (drop) removed.push(line.text);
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
  // Der Vorgängerblock bleibt über die Seitengrenze erhalten. Ein Rücksetzen je
  // Seite verhinderte bisher jede Zusammenführung über einen Seitenumbruch —
  // eine Worttrennung am Seitenende blieb dadurch dauerhaft getrennt.
  let previous: ExtractedBlock | null = null;
  for (const page of stripped.pages) {
    const lines = orderPageLines(page);
    if (lines.some((line) => line.text.trim().length > 0)) pagesWithText += 1;
    const columnStart = isTwoColumn(page)
      ? lines.find((line) => line.x >= page.width * 0.48)
      : undefined;
    for (const line of lines) {
      const text = line.text.trim();
      if (!text) continue;
      const margin = line.y <= page.height * 0.12 || line.y >= page.height * 0.86;
      const startsColumn = line === columnStart;
      const bottom = line.y >= page.height * 0.86;
      const kind: ExtractedBlock["kind"] = bottom && FOOTNOTE_LINE.test(text) ? "footnote" : "text";
      // Kopf-/Fußzeilen und Spaltengrenzen trennen: Eine Fortsetzung darf
      // nicht über sie hinweg zusammengeführt werden. Ein offener Bindestrich
      // an dieser Grenze bleibt als unklarer Fall gekennzeichnet.
      const boundary = margin || startsColumn || previous?.margin === true;
      const continued =
        kind === "text" && previous
          ? continuedLineText(previous, text, page.pageNumber, boundary)
          : null;
      if (continued?.hint) {
        if (!hints.some((hint) => hint.code === continued.hint?.code && hint.message === continued.hint?.message)) {
          hints.push(continued.hint);
        }
      }
      if (previous && continued?.join) {
        previous.text = continued.text;
        continue;
      }

      const block: ExtractedBlock = {
        kind,
        text,
        page: page.pageNumber,
        margin,
        startsColumn,
      };
      blocks.push(block);
      previous = block;
    }
  }
  // Ein Normtext, der mit offenem Bindestrich endet, ist eine unklare
  // Trennung und wird zur manuellen Prüfung gekennzeichnet.
  const dangling = blocks.filter(
    (block) => block.kind === "text" && /\p{L}-$/u.test(block.text.trimEnd()),
  );
  if (dangling.length > 0) {
    hints.push({
      code: "hyphenation_dangling",
      severity: "warning",
      message: `Mindestens ein Normtext endet mit einem offenen Bindestrich (${dangling.length} Stellen); die Trennung ist unklar und muss manuell geprüft werden.`,
      requiresConfirmation: true,
    });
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
