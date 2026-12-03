import type {
  ExtractContext,
  ExtractedBlock,
  ExtractedDocument,
  ExtractedMetadata,
  FormatAdapter,
  FormatDetection,
  ImportHint,
  RawArtifact,
} from "../types";
import { detectMetadata, parseGermanDate } from "../structure/metadata";
import { normalizeWhitespace } from "../structure/normalize";

/**
 * XML-Adapter für Gesetze im Internet (gii-norm.dtd) und Akoma Ntoso /
 * LegalDocML. Externe Entitäten und DTDs werden vor dem Parsen abgewiesen;
 * unbekannte XML-Formate benötigen einen eigenen Parser und werden nicht
 * stillschweigend als Gesetzestext interpretiert.
 */

const DTD_MARKER = /<!DOCTYPE|<!ENTITY|SYSTEM\s+["']|PUBLIC\s+["']/i;

const elements = (root: Document | Element, localName: string): Element[] => {
  const list = root.getElementsByTagNameNS("*", localName);
  return Array.from(list);
};

const firstElement = (root: Document | Element, localName: string): Element | null =>
  root.getElementsByTagNameNS("*", localName)[0] ?? null;

const directChildren = (root: Element, localName: string): Element[] =>
  Array.from(root.children).filter((child) => child.localName === localName);

const textOf = (root: Document | Element | null, localName: string): string => {
  if (!root) return "";
  const element = firstElement(root, localName);
  return element ? normalizeWhitespace(element.textContent ?? "") : "";
};

const attr = (element: Element, name: string): string =>
  normalizeWhitespace(element.getAttribute(name) ?? element.getAttributeNS("*", name) ?? "");

const paragraphsOf = (root: Element): string[] => {
  const paragraphs = elements(root, "P").map((element) => normalizeWhitespace(element.textContent ?? ""));
  if (paragraphs.length > 0) return paragraphs.filter(Boolean);
  const content = firstElement(root, "Content");
  if (!content) return [];
  const text = normalizeWhitespace(content.textContent ?? "");
  return text ? text.split(/\n{2,}/).map(normalizeWhitespace).filter(Boolean) : [];
};

const blockFromNorm = (norm: Element): ExtractedBlock | null => {
  const metadata = firstElement(norm, "metadaten");
  const label = textOf(metadata ?? norm, "enbez");
  const heading = textOf(metadata ?? norm, "titel");
  const paragraphs = paragraphsOf(norm);
  const text = paragraphs.join("\n");
  if (!label && !heading && !text) return null;
  const kind = label
    ? /^§/.test(label)
      ? "paragraph"
      : /^(Art\.|Artikel)/i.test(label)
        ? "article"
        : /^(Anlage|Anhang)/i.test(label)
          ? "annex"
          : "text"
    : "heading";
  return { kind, label: label || undefined, heading: heading || undefined, text };
};

const parseGii = (document: Document): { blocks: ExtractedBlock[]; metadata: ExtractedMetadata; hints: ImportHint[] } => {
  const blocks: ExtractedBlock[] = [];
  const hints: ImportHint[] = [];
  const root = document.documentElement;
  const allNorms = elements(document, "norm");
  const headNorm = allNorms[0] ?? null;
  const metadata: ExtractedMetadata = {};

  if (headNorm) {
    const meta = firstElement(headNorm, "metadaten");
    metadata.title = textOf(meta ?? headNorm, "titel") || textOf(meta ?? headNorm, "jurabk");
    metadata.abbreviation = textOf(meta ?? headNorm, "jurabk") || undefined;
    const stand = textOf(meta ?? headNorm, "standangabe");
    if (stand) {
      metadata.versionLabel = stand.slice(0, 200);
      const date = parseGermanDate(stand);
      if (date) {
        metadata.validFrom = date;
        hints.push({
          code: "legal_as_of_from_standangabe",
          severity: "warning",
          message: "Das Inkrafttreten wurde aus der Standangabe übernommen und ist zu bestätigen.",
          requiresConfirmation: true,
        });
      }
    }
    const juris = root.getAttribute("juris") ?? "";
    if (juris) metadata.sourceDocumentId = juris;
  }

  const visit = (element: Element, depth: number): void => {
    for (const child of Array.from(element.children)) {
      const name = child.localName;
      if (name === "norm") {
        const block = blockFromNorm(child);
        if (block) blocks.push(block);
      } else if (name === "gliederungseinheit") {
        const bez = textOf(child, "gliederungsbez");
        const titel = textOf(child, "gliederungstitel");
        const kind = /^Teil/i.test(bez)
          ? "part"
          : /^Kapitel/i.test(bez)
            ? "chapter"
            : /^Abschnitt/i.test(bez)
              ? "section"
              : /^Unterabschnitt/i.test(bez)
                ? "subsection"
                : /^Buch/i.test(bez)
                  ? "book"
                  : "heading";
        blocks.push({
          kind,
          label: bez || undefined,
          heading: titel || undefined,
          text: "",
          level: depth,
        });
        visit(child, depth + 1);
      } else if (["textdaten", "text", "Content", "metadaten", "stand", "fussnoten"].includes(name)) {
        continue;
      } else if (child.children.length > 0) {
        visit(child, depth);
      }
    }
  };
  visit(root, 1);

  if (blocks.length === 0) {
    for (const norm of allNorms) {
      const block = blockFromNorm(norm);
      if (block) blocks.push(block);
    }
  }
  return { blocks, metadata, hints };
};

const AKN_STRUCTURE: Record<string, ExtractedBlock["kind"]> = {
  part: "part",
  book: "book",
  chapter: "chapter",
  section: "section",
  subsection: "subsection",
  article: "article",
  // Absätze innerhalb eines Artikels sind keine eigenständigen Normen; sie
  // werden als Text übernommen und von der Normalisierung als Absätze geteilt.
  paragraph: "text",
  subparagraph: "text",
  annex: "annex",
  attachment: "annex",
  preamble: "preamble",
  heading: "heading",
};

const parseAkomaNtoso = (
  document: Document,
): { blocks: ExtractedBlock[]; metadata: ExtractedMetadata; hints: ImportHint[] } => {
  const blocks: ExtractedBlock[] = [];
  const hints: ImportHint[] = [];
  const metadata: ExtractedMetadata = {};
  const act = firstElement(document, "act") ?? firstElement(document, "doc") ?? document.documentElement;

  const docTitle = firstElement(act, "docTitle");
  if (docTitle) metadata.title = normalizeWhitespace(docTitle.textContent ?? "") || undefined;
  const shortTitle = firstElement(act, "shortTitle");
  if (shortTitle) metadata.shortTitle = normalizeWhitespace(shortTitle.textContent ?? "") || undefined;
  const docNumber = firstElement(act, "docNumber");
  if (docNumber) metadata.officialReference = normalizeWhitespace(docNumber.textContent ?? "") || undefined;
  const language = firstElement(act, "FRBRlanguage");
  if (language) metadata.language = attr(language, "language") || undefined;
  const alias = elements(act, "FRBRalias").find((element) => /eli/i.test(attr(element, "name")));
  if (alias) {
    metadata.extraIdentifiers = [{ scheme: "eli", value: attr(alias, "value") || normalizeWhitespace(alias.textContent ?? "") }];
  }
  const expressionDate = elements(act, "FRBRdate").find((element) => /expression/i.test(attr(element, "name")));
  if (expressionDate) {
    const date = attr(expressionDate, "date");
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      metadata.validFrom = date;
      hints.push({
        code: "valid_from_from_expression_date",
        severity: "warning",
        message: "Das Inkrafttreten stammt aus dem FRBR-Ausdrucksdatum und ist zu bestätigen.",
        requiresConfirmation: true,
      });
    }
  }

  const body = firstElement(act, "body") ?? act;
  const visit = (element: Element, depth: number): void => {
    for (const child of Array.from(element.children)) {
      const kind = AKN_STRUCTURE[child.localName];
      if (kind) {
        const num = textOf(child, "num");
        const heading = textOf(child, "heading");
        // Nur direkte Absätze des Artikels; Absätze innerhalb von <paragraph>
        // gehören zu diesem Absatz und würden sonst doppelt erscheinen.
        const contentElements = directChildren(child, "p");
        if (kind === "text" && contentElements.length === 0) {
          const contentNode = directChildren(child, "content")[0];
          if (contentNode) contentElements.push(...directChildren(contentNode, "p"));
        }
        const content = contentElements
          .map((entry) => normalizeWhitespace(entry.textContent ?? ""))
          .filter(Boolean)
          .join("\n");
        if (kind === "text") {
          // Absätze innerhalb eines Artikels sind Text, keine eigene Norm; ein
          // weiteres Absteigen würde denselben Wortlaut doppelt erfassen.
          blocks.push({ kind, text: [num, content].filter(Boolean).join(" "), level: depth });
          continue;
        } else {
          blocks.push({
            kind,
            label: num || undefined,
            heading: heading || undefined,
            text: content,
            level: depth,
          });
        }
        visit(child, depth + 1);
      } else if (["meta", "header", "preface", "num", "heading"].includes(child.localName)) {
        continue;
      } else if (child.children.length > 0) {
        visit(child, depth);
      } else {
        const text = normalizeWhitespace(child.textContent ?? "");
        if (text) blocks.push({ kind: "text", text, level: depth });
      }
    }
  };
  visit(body, 1);

  const attachments = firstElement(act, "attachments");
  if (attachments) {
    for (const attachment of elements(attachments, "attachment")) {
      const heading = normalizeWhitespace(attachment.getAttribute("showAs") ?? textOf(attachment, "heading"));
      blocks.push({
        kind: "annex",
        label: heading || attr(attachment, "eId") || "Anlage",
        heading: heading || undefined,
        text: elements(attachment, "p").map((entry) => normalizeWhitespace(entry.textContent ?? "")).join("\n"),
      });
    }
  }

  return { blocks, metadata, hints };
};

export const xmlAdapter: FormatAdapter = {
  format: "xml",
  label: "XML (Gesetze im Internet, Akoma Ntoso)",
  detect(artifact: RawArtifact): FormatDetection | null {
    const head = new TextDecoder().decode(artifact.bytes.slice(0, 2048)).trimStart();
    if (head.startsWith("<?xml") || /<(akomaNtoso|dokumente|norm)\b/i.test(head)) {
      return {
        format: "xml",
        confidence: /<akomaNtoso\b/i.test(head) ? 1 : 0.95,
        reason: /<akomaNtoso\b/i.test(head) ? "Akoma Ntoso" : "XML-Gesetzesdokument",
      };
    }
    return null;
  },
  async extract(artifact: RawArtifact, context: ExtractContext): Promise<ExtractedDocument> {
    if (artifact.bytes.byteLength > context.limits.maxBytes) {
      throw new Error("Das XML-Dokument überschreitet die zulässige Größe.");
    }
    const xml = new TextDecoder("utf-8", { fatal: false }).decode(artifact.bytes).replace(/^\uFEFF/, "");
    if (DTD_MARKER.test(xml.slice(0, 20_000))) {
      throw new Error(
        "XML-Dokumente mit DTD, externen Entitäten oder Schemaverweisen werden aus Sicherheitsgründen nicht verarbeitet.",
      );
    }
    const parser = new DOMParser();
    const document = parser.parseFromString(xml, "application/xml");
    if (document.getElementsByTagName("parsererror").length > 0) {
      throw new Error("Das XML-Dokument ist nicht wohlgeformt und wurde nicht verarbeitet.");
    }
    const rootName = document.documentElement.localName;
    const isAkoma = rootName === "akomaNtoso";
    const isGii = rootName === "dokumente" || rootName === "norm" || document.getElementsByTagNameNS("*", "norm").length > 0;
    if (!isAkoma && !isGii) {
      throw new Error(
        `Das XML-Format „${rootName}“ wird nicht unterstützt. Ein eigener Parser ist erforderlich.`,
      );
    }

    const parsed = isAkoma ? parseAkomaNtoso(document) : parseGii(document);
    const detected = detectMetadata(parsed.blocks, parsed.metadata);
    const hints = [...parsed.hints, ...detected.hints];
    if (!isAkoma && elements(document, "norm").length === 0) {
      hints.push({
        code: "xml_without_norms",
        severity: "error",
        message: "Das XML-Dokument enthält keine Normen im Format gii-norm.",
      });
    }
    return {
      format: "xml",
      extraction: isAkoma ? "akoma-ntoso" : "xml",
      metadata: detected.metadata,
      blocks: parsed.blocks,
      hints,
      reviewRequired: !isAkoma && hints.some((hint) => hint.code === "legal_as_of_from_standangabe"),
    };
  },
};
