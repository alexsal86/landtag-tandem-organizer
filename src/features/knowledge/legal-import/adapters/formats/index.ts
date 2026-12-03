import { pdfAdapter } from "./pdf";
import { docxAdapter } from "./docx";
import { xmlAdapter } from "./xml";
import { htmlAdapter } from "./html";
import { jsonAdapter } from "./json";
import { markdownAdapter, textAdapter } from "./text";
import type { FormatAdapter, LegalFormat } from "../types";

/** Formatadapter in Erkennungsreihenfolge. ZIP wird getrennt expandiert. */
export const formatAdapters: FormatAdapter[] = [
  pdfAdapter,
  docxAdapter,
  xmlAdapter,
  htmlAdapter,
  jsonAdapter,
  markdownAdapter,
  textAdapter,
];

const byFormat = new Map<LegalFormat, FormatAdapter>(formatAdapters.map((adapter) => [adapter.format, adapter]));

export const formatAdapterFor = (format: LegalFormat): FormatAdapter | null => byFormat.get(format) ?? null;

export const adapterForDetection = (format: LegalFormat): FormatAdapter => {
  const adapter = byFormat.get(format);
  if (!adapter) {
    throw new Error(
      `Das Format „${format}“ wird von keinem Adapter unterstützt. Unterstützt werden XML, HTML, PDF, TXT, Markdown, JSON und DOCX.`,
    );
  }
  return adapter;
};

export { pdfAdapter, docxAdapter, xmlAdapter, htmlAdapter, jsonAdapter, markdownAdapter, textAdapter };
