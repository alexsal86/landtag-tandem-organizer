import type {
  ExtractContext,
  ExtractedBlock,
  ExtractedDocument,
  ExtractedMetadata,
  FormatAdapter,
  FormatDetection,
  RawArtifact,
} from "../types";
import { detectMetadata } from "../structure/metadata";
import { normalizeWhitespace } from "../structure/normalize";

/**
 * HTML-Adapter für strukturierte Gesetzestexte auf Webseiten. Er liest nur
 * Textknoten, entfernt Skripte, Formulare und Navigation und führt niemals
 * fremdes HTML in die Anwendung ein. Inhaltsverzeichnisse werden als solche
 * erkannt und nicht als Gesetzeswortlaut übernommen.
 */

const REMOVE = new Set(["script", "style", "noscript", "iframe", "object", "embed", "form", "button", "svg", "canvas", "template"]);
const BLOCK_TAGS = new Set([
  "p", "div", "li", "dd", "dt", "blockquote", "pre", "section", "article", "main", "td", "th",
  "caption", "figcaption", "address", "h1", "h2", "h3", "h4", "h5", "h6",
]);
const HEADINGS: Record<string, number> = { h1: 1, h2: 2, h3: 3, h4: 4, h5: 5, h6: 6 };

const cleanDom = (root: Element): void => {
  const remove = Array.from(root.querySelectorAll(Array.from(REMOVE).join(",")));
  for (const element of remove) element.remove();
};

const textOf = (element: Element): string => {
  const clone = element.cloneNode(true) as Element;
  for (const br of Array.from(clone.querySelectorAll("br"))) br.replaceWith("\n");
  return normalizeWhitespace(clone.textContent ?? "");
};

const collectBlocks = (root: Element): ExtractedBlock[] => {
  const blocks: ExtractedBlock[] = [];

  const visit = (element: Element): void => {
    const tag = element.tagName.toLowerCase();
    if (REMOVE.has(tag)) return;
    if (HEADINGS[tag]) {
      const text = textOf(element);
      if (text) blocks.push({ kind: "heading", text, level: HEADINGS[tag] });
      return;
    }
    if (tag === "table") {
      for (const row of Array.from(element.querySelectorAll("tr"))) {
        const cells = Array.from(row.querySelectorAll("th,td")).map(textOf).filter(Boolean);
        if (cells.length) blocks.push({ kind: "text", text: cells.join(" | ") });
      }
      return;
    }
    const blockChildren = Array.from(element.children).filter((child) => {
      const childTag = child.tagName.toLowerCase();
      return BLOCK_TAGS.has(childTag) || childTag === "table" || childTag === "ul" || childTag === "ol";
    });
    if (blockChildren.length > 0 || tag === "ul" || tag === "ol") {
      for (const child of Array.from(element.children)) visit(child);
      return;
    }
    if (BLOCK_TAGS.has(tag)) {
      const text = textOf(element);
      if (!text) return;
      const isListItem = tag === "li";
      blocks.push({ kind: "text", text: isListItem ? `• ${text}` : text });
      return;
    }
    for (const child of Array.from(element.children)) visit(child);
  };

  const main =
    root.querySelector("main") ??
    root.querySelector("[role='main']") ??
    root.querySelector("article") ??
    root.querySelector("#content, .content, #main, .main") ??
    root.querySelector("body") ??
    root;
  cleanDom(main);
  visit(main);
  return blocks;
};

const metaContent = (document: Document, selector: string): string => {
  const element = document.querySelector(selector);
  return normalizeWhitespace(element?.getAttribute("content") ?? "") || "";
};

export const htmlAdapter: FormatAdapter = {
  format: "html",
  label: "HTML (strukturierte Gesetzesseiten)",
  detect(artifact: RawArtifact): FormatDetection | null {
    const head = new TextDecoder().decode(artifact.bytes.slice(0, 2048)).trimStart().toLowerCase();
    if (head.startsWith("<!doctype html") || head.startsWith("<html") || artifact.mediaType.includes("text/html")) {
      return { format: "html", confidence: 0.95, reason: "HTML-Dokument" };
    }
    return null;
  },
  async extract(artifact: RawArtifact, context: ExtractContext): Promise<ExtractedDocument> {
    if (artifact.bytes.byteLength > context.limits.maxBytes) {
      throw new Error("Die HTML-Seite überschreitet die zulässige Größe.");
    }
    const html = new TextDecoder("utf-8", { fatal: false }).decode(artifact.bytes).replace(/^\uFEFF/, "");
    const document = new DOMParser().parseFromString(html, "text/html");
    const blocks = collectBlocks(document.documentElement);
    const pageTitle = normalizeWhitespace(document.title ?? "");
    const metadata: ExtractedMetadata = {
      title: metaContent(document, "meta[property='og:title']") || pageTitle || undefined,
      sourceUrl: artifact.finalUrl ?? artifact.sourceUrl ?? undefined,
      sourceDocumentId: artifact.finalUrl ?? undefined,
      publisher: metaContent(document, "meta[name='publisher']") || undefined,
    };
    const detected = detectMetadata(blocks, metadata);
    if (blocks.length < 3) {
      detected.hints.push({
        code: "html_too_little_text",
        severity: "error",
        message:
          "Die Seite enthält zu wenig Text. Möglicherweise ist sie nur mit Anmeldung, JavaScript oder als PDF verfügbar; bitte Datei oder Text manuell bereitstellen.",
      });
    }
    if (/\b(anmelden|login|captcha|robot check|zugriff verweigert|access denied)\b/i.test(html.slice(0, 20_000))) {
      detected.hints.push({
        code: "html_access_barrier",
        severity: "warning",
        message:
          "Die Seite deutet auf eine Anmelde- oder Zugriffsschranke hin. Es werden keine Barrieren umgangen; nutzen Sie den manuellen Datei- oder Textimport.",
      });
    }
    return {
      format: "html",
      extraction: "html",
      metadata: detected.metadata,
      blocks,
      hints: detected.hints,
      reviewRequired: true,
    };
  },
};
