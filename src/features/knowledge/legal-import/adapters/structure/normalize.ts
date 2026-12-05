import type {
  BlockKind,
  DraftProvision,
  ExtractedBlock,
  ImportHint,
  LegalImportJurisdiction,
} from "../types";
import { decideHyphenation, findHyphenationIssues } from "./hyphenation";

/**
 * Formtunabhängige Normalisierung: erkennt Gliederungen, Paragraphen,
 * Artikel, Absätze, Anlagen und Fußnoten und erhält Reihenfolge und
 * Hierarchie. Es werden keine fehlenden Normen oder Absätze ergänzt.
 */

const STRUCTURAL: ReadonlySet<BlockKind> = new Set<BlockKind>([
  "part",
  "book",
  "chapter",
  "section",
  "subsection",
]);

const NON_WORDING: ReadonlySet<BlockKind> = new Set<BlockKind>([
  "toc",
  "source_metadata",
  "commentary",
  "editorial_note",
  "official_reasoning",
]);

const PROVISION_TYPE: Record<string, string> = {
  part: "part",
  book: "part",
  chapter: "chapter",
  section: "section",
  subsection: "subsection",
  paragraph: "paragraph",
  article: "article",
  annex: "annex",
  preamble: "preamble",
  heading: "heading",
  text: "other",
  unknown: "other",
  title: "title",
  toc: "other",
  footnote: "other",
  editorial_note: "other",
  official_reasoning: "other",
  commentary: "other",
  source_metadata: "other",
};

const PART = /^(?:(Erster|Zweiter|Dritter|Vierter|Fünfter|Sechster|Siebter|Achter|Neunter|Zehnter|Elfter|Zwölfter)\s+)?(?:Teil|Part)\s+([0-9]+|[IVXLCDM]+)\b/i;
const PART_ORDINAL = /^(Erster|Zweiter|Dritter|Vierter|Fünfter|Sechster|Siebter|Achter|Neunter|Zehnter|Elfter|Zwölfter)\s+(Teil|Part)\b/i;
const BOOK = /^Buch\s+([0-9]+|[IVXLCDM]+)\b/i;
const CHAPTER = /^Kapitel\s+([0-9]+|[IVXLCDM]+)\b/i;
const SECTION = /^(Abschnitt|Section)\s+([0-9]+|[IVXLCDM]+)\b/i;
const SUBSECTION = /^(Unterabschnitt|Subsection)\s+([0-9]+|[IVXLCDM]+)\b/i;
const PARAGRAPH = /^(§{1,2})\s*([0-9]+[a-z]?)\b/;
const ARTICLE = /^(Art\.|Artikel|Article)\s*([0-9]+[a-z]?|[IVXLCDM]+)\b/i;
const ANNEX = /^(Anlage|Anhang|Annex|Attachment|Appendix|Appendices)\s*([0-9A-Z]+)?\b/i;
const PREAMBLE = /^(Präambel|Preamble|Erwägungsgründe|Recitals)\b/i;
const TOC = /^(Inhaltsübersicht|Inhaltsverzeichnis|Inhalt|Table of contents|Contents)\b/i;
const NUM_PARAGRAPH = /^\(([0-9]{1,3}[a-z]?)\)\s+/;
const NUM_ROMAN = /^\((I{1,4}|IV|V|VI{0,3}|IX|X{1,3})\)\s+/;
const NUM_ITEM = /^([0-9]{1,3}\.|[a-z]\)|[a-z]{2}\)|[A-Z]\))\s+/.source;
const FOOTNOTE = /^(?:[¹²³⁴⁵⁶⁷⁸⁹⁰]+|[*†‡]{1,3}|\d{1,3}\))\s*(?=\S)/;
const EDITORIAL = /^\[(?:Amtliche Begründung|Begründung|Redaktioneller Hinweis|Anmerkung|Kommentar|Hinweis)\b/i;
const OFFICIAL_REASONING = /^(?:Amtliche Begründung|Begründung des Entwurfs|Begründung)\s*:/i;
const COMMENTARY = /^(?:Kommentar|Nichtamtliche Anmerkung|Anmerkung der Redaktion)\s*:/i;

export const normalizeWhitespace = (value: string): string =>
  value
    .replace(/\u00ad/g, "")
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();

export const normalizedTextKey = (value: string): string =>
  normalizeWhitespace(value)
    .toLowerCase()
    .replace(/[„“”"']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();


export type StructuralDetection = {
  kind: BlockKind;
  label: string;
  heading: string | null;
};

/** Erkennt eine Gliederungszeile. Reine Textzeilen liefern null. */
export const detectStructuralLine = (raw: string): StructuralDetection | null => {
  const text = normalizeWhitespace(raw).replace(/\s+/g, " ");
  if (!text || text.length > 240) return null;

  if (TOC.test(text) && text.length < 80) {
    return { kind: "toc", label: text, heading: null };
  }
  if (OFFICIAL_REASONING.test(text)) {
    return { kind: "official_reasoning", label: text.slice(0, 120), heading: null };
  }
  if (COMMENTARY.test(text)) {
    return { kind: "commentary", label: text.slice(0, 120), heading: null };
  }
  if (EDITORIAL.test(text)) {
    return { kind: "editorial_note", label: text.slice(0, 120), heading: null };
  }
  if (PREAMBLE.test(text)) {
    return { kind: "preamble", label: text.split(/\s/)[0], heading: null };
  }

  const subsection = text.match(SUBSECTION);
  if (subsection) {
    const rest = text.slice(subsection[0].length).replace(/^[\s.:–—-]+/, "").trim();
    return { kind: "subsection", label: `${subsection[1]} ${subsection[2]}`, heading: rest || null };
  }
  const section = text.match(SECTION);
  if (section) {
    const rest = text.slice(section[0].length).replace(/^[\s.:–—-]+/, "").trim();
    return { kind: "section", label: `${section[1]} ${section[2]}`, heading: rest || null };
  }
  const chapter = text.match(CHAPTER);
  if (chapter) {
    const rest = text.slice(chapter[0].length).replace(/^[\s.:–—-]+/, "").trim();
    return { kind: "chapter", label: `Kapitel ${chapter[1]}`, heading: rest || null };
  }
  const book = text.match(BOOK);
  if (book) {
    const rest = text.slice(book[0].length).replace(/^[\s.:–—-]+/, "").trim();
    return { kind: "book", label: `Buch ${book[1]}`, heading: rest || null };
  }
  const ordinalPart = text.match(PART_ORDINAL);
  if (ordinalPart) {
    const rest = text.slice(ordinalPart[0].length).replace(/^[\s.:–—-]+/, "").trim();
    return { kind: "part", label: `${ordinalPart[1]} ${ordinalPart[2]}`, heading: rest || null };
  }
  const part = text.match(PART);
  if (part) {
    const rest = text.slice(part[0].length).replace(/^[\s.:–—-]+/, "").trim();
    return { kind: "part", label: `Teil ${part[2]}`, heading: rest || null };
  }

  const paragraph = text.match(PARAGRAPH);
  if (paragraph && paragraph.index === 0) {
    const rest = text.slice(paragraph[0].length).replace(/^[\s–—-]+/, "").trim();
    return {
      kind: "paragraph",
      label: `${paragraph[1]} ${paragraph[2]}`,
      heading: rest || null,
    };
  }
  const article = text.match(ARTICLE);
  if (article && article.index === 0) {
    const rest = text.slice(article[0].length).replace(/^[\s–—-]+/, "").trim();
    return {
      kind: "article",
      label: `${article[1]} ${article[2]}`,
      heading: rest || null,
    };
  }
  const annex = text.match(ANNEX);
  if (annex && text.length <= 160) {
    const label = `${annex[1]}${annex[2] ? ` ${annex[2]}` : ""}`;
    const rest = text.slice(annex[0].length).replace(/^[\s.:–—-]+/, "").trim();
    return { kind: "annex", label, heading: rest || null };
  }
  if (FOOTNOTE.test(text) && text.length <= 400) {
    return { kind: "footnote", label: text.slice(0, 20), heading: null };
  }
  return null;
};

const slug = (value: string): string =>
  value
    .toLowerCase()
    .replace(/§+/g, "paragraph ")
    .replace(/\bart\.\b/g, "article")
    .replace(/\babs\.\b/g, "section")
    .replace(/[äöüß]/g, (character) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[character] ?? character)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

const KIND_SLUG: Partial<Record<BlockKind, string>> = {
  part: "part",
  book: "book",
  chapter: "chapter",
  section: "section",
  subsection: "subsection",
  paragraph: "paragraph",
  article: "article",
  annex: "annex",
  preamble: "preamble",
};

export const provisionCanonicalKey = (actKey: string, kind: BlockKind, label: string, index: number): string => {
  const kindSlug = KIND_SLUG[kind] ?? "norm";
  const numeric = label.match(/([0-9]+[a-z]?|[IVXLCDM]+)\s*$/i)?.[1];
  const withoutKind = label.replace(
    /^(§+|Art\.|Artikel|Article|Teil|Part|Buch|Kapitel|Abschnitt|Section|Unterabschnitt|Subsection|Anlage|Anhang|Annex|Attachment|Appendix)/i,
    "",
  );
  const labelSlug = slug(numeric ?? withoutKind) || slug(label) || `norm-${index + 1}`;
  return `${actKey}/${kindSlug}-${labelSlug}`.slice(0, 220);
};

type MutableNode = {
  kind: BlockKind;
  label: string;
  heading: string | null;
  lines: string[];
  children: MutableNode[];
  page: number | null;
  footnotes: string[];
  sortOrder: number;
  /** Die zuletzt gepushte Zeile stammt aus dem Kopf-/Fußbereich. */
  lastInMargin?: boolean;
};

const createNode = (kind: BlockKind, label: string, heading: string | null, page: number | null): MutableNode => ({
  kind,
  label,
  heading,
  lines: [],
  children: [],
  page,
  footnotes: [],
  sortOrder: 0,
});

/**
 * Fügt zwei Zeilen zusammen: Eine Worttrennung wird ohne Leerzeichen
 * zurückgeführt („Verfassungsän-“ + „derung“), ein echter Bindestrich bleibt
 * stehen („Baden-Württemberg“). Unklare Fälle entscheidet das gemeinsame
 * Modul aus `hyphenation.ts`; es gilt für PDF-Layout und Wortlaut, damit
 * nicht zwei Regeln den Wortlaut wieder kleben, den das Layout bewahrte.
 */
export const joinContinuation = (previous: string, next: string): string =>
  decideHyphenation(previous, next).text;

/** Eine Zeile aus dem Kopf-/Fußbereich wird weder verbunden noch fortgesetzt. */
const pushLine = (node: MutableNode, line: string, inMargin = false): void => {
  const normalized = normalizeWhitespace(line);
  if (!normalized) return;
  const joinable = !inMargin && node.lastInMargin !== true;
  if (joinable && node.lines.length > 0 && NUM_PARAGRAPH.test(normalized) === false) {
    const previous = node.lines[node.lines.length - 1];
    if (/\p{L}-$/u.test(previous)) {
      node.lines[node.lines.length - 1] = joinContinuation(previous, normalized);
      node.lastInMargin = false;
      return;
    }
  }
  node.lines.push(normalized);
  node.lastInMargin = inMargin;
};

export type NormalizeOptions = {
  actKey: string;
  jurisdiction: LegalImportJurisdiction;
  defaultStatus: "draft" | "future" | "in_force" | "repealed" | "unknown";
  maxProvisions: number;
  maxDepth: number;
};

export type NormalizeResult = {
  provisions: DraftProvision[];
  annotations: Array<{ kind: BlockKind; text: string; page: number | null }>;
  hints: ImportHint[];
  /** Vom Parser gelieferter Titel, falls kein Titelknoten vorhanden ist. */
  detectedTitle: string | null;
  detectedShortTitle: string | null;
};

type Frame = { node: MutableNode; depth: number };

/**
 * Baut den Normbaum. Strukturzeilen eröffnen Ebenen; ein Paragraph oder
 * Artikel wird Kind der aktuellen Struktur. Text ohne vorherige Norm wird
 * nicht verworfen, sondern als Vorspann mit Prüfhinweis geführt.
 */
export const normalizeStructure = (blocks: readonly ExtractedBlock[], options: NormalizeOptions): NormalizeResult => {
  const roots: MutableNode[] = [];
  const stack: Frame[] = [];
  const annotations: NormalizeResult["annotations"] = [];
  const hints: ImportHint[] = [];
  let count = 0;
  let detectedTitle: string | null = null;
  let detectedShortTitle: string | null = null;
  let inToc = false;
  // Objektkapselung, damit die Zuweisung in openNode die Narrowing-Analyse
  // nicht auf `null` festlegt.
  const state: { current: MutableNode | null } = { current: null };
  let pendingText: string[] = [];

  const currentParent = (): MutableNode | null => (stack.length ? stack[stack.length - 1].node : null);

  const openNode = (kind: BlockKind, label: string, heading: string | null, page: number | null): MutableNode => {
    const node = createNode(kind, label, heading, page);
    count += 1;
    if (kind === "annex" || kind === "preamble") {
      roots.push(node);
      state.current = node;
      return node;
    }
    if (STRUCTURAL.has(kind)) {
      while (stack.length > 0) {
        const top = stack[stack.length - 1].node;
        const order: BlockKind[] = ["part", "book", "chapter", "section", "subsection"];
        if (order.indexOf(top.kind) < order.indexOf(kind)) break;
        stack.pop();
      }
      const parent = currentParent();
      if (parent) parent.children.push(node);
      else roots.push(node);
      stack.push({ node, depth: stack.length + 1 });
    } else {
      const parent = currentParent();
      if (parent && parent.kind !== "paragraph" && parent.kind !== "article" && parent.kind !== "annex") {
        parent.children.push(node);
      } else if (parent) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
    }
    state.current = node;
    return node;
  };

  const flushPending = (): void => {
    if (pendingText.length === 0) return;
    const text = pendingText.join("\n");
    pendingText = [];
    hints.push({
      code: "text_before_first_norm",
      severity: "warning",
      message: "Text vor der ersten Norm wurde als Vorspann übernommen und muss fachlich geprüft werden.",
    });
    const node = openNode("preamble", "Vorspann", null, blocks[0]?.page ?? null);
    node.lines.push(text);
  };

  for (const block of blocks) {
    const text = normalizeWhitespace(block.text);
    const combined = normalizeWhitespace([block.label, block.heading, text].filter(Boolean).join(" "));
    let kind = block.kind;
    let detectedLabel = block.label;
    let detectedHeading: string | null | undefined = block.heading;

    if (kind === "title") {
      if (!detectedTitle && text) detectedTitle = text;
      continue;
    }
    if (kind === "toc") {
      inToc = true;
      annotations.push({ kind, text: combined, page: block.page ?? null });
      continue;
    }
    if (combined && detectStructuralLine(combined)?.kind === "toc") {
      inToc = true;
      annotations.push({ kind: "toc", text: combined, page: block.page ?? null });
      continue;
    }
    if (inToc) {
      // Inhaltsverzeichniszeilen enden, sobald eine echte Norm beginnt.
      // Punktleiter bzw. Seitenzahlen kennzeichnen weiterhin eine Verzeichniszeile.
      const looksLikeTocEntry = /(\.{3,}|…)\s*\d{1,4}\s*$/.test(combined) || /\s\d{1,4}$/.test(combined);
      const structural = combined ? detectStructuralLine(combined) : null;
      if (!structural || structural.kind === "toc" || looksLikeTocEntry) {
        annotations.push({ kind: "toc", text: combined, page: block.page ?? null });
        continue;
      }
      inToc = false;
    }

    if (kind === "text" || kind === "unknown" || kind === "heading") {
      const detected = combined ? detectStructuralLine(combined) : null;
      if (detected) {
        kind = detected.kind;
        detectedLabel = detected.label;
        detectedHeading = detected.heading;
      }
    }

    if (NON_WORDING.has(kind)) {
      annotations.push({ kind, text: combined, page: block.page ?? null });
      if (kind === "official_reasoning" || kind === "editorial_note" || kind === "commentary") {
        hints.push({
          code: "non_wording_excluded",
          severity: "info",
          message: "Begründungs-, Kommentar- oder Redaktionstext wurde vom Gesetzeswortlaut getrennt.",
          path: block.label,
        });
      }
      continue;
    }

    if (kind === "footnote") {
      const activeNode = state.current;
      if (activeNode) activeNode.footnotes.push(combined);
      else annotations.push({ kind: "footnote", text: combined, page: block.page ?? null });
      continue;
    }

    if (kind === "heading") {
      const activeNode = state.current;
      if (activeNode) {
        if (!activeNode.heading) activeNode.heading = text || null;
        else pushLine(activeNode, text);
      } else {
        detectedShortTitle = detectedShortTitle ?? (text || null);
      }
      continue;
    }

    if (STRUCTURAL.has(kind) || kind === "paragraph" || kind === "article" || kind === "annex" || kind === "preamble") {
      flushPending();
      const label = detectedLabel?.trim() || (kind === "preamble" ? "Präambel" : `${kind} ${count + 1}`);
      const node = openNode(kind, label, detectedHeading?.trim() || null, block.page ?? null);
      if (detectedHeading) node.heading = node.heading ?? detectedHeading.trim();
      if (text) {
        const startsWithLabel = text.toLowerCase().startsWith(label.toLowerCase());
        const rest = startsWithLabel ? text.slice(label.length).replace(/^[\s.:–—-]+/, "").trim() : text;
        if (STRUCTURAL.has(kind)) {
          if (rest && !node.heading) node.heading = rest;
        } else if (rest && rest !== node.heading) {
          pushLine(node, rest);
        }
      }
      if (count > options.maxProvisions) {
        hints.push({
          code: "provision_limit",
          severity: "error",
          message: `Der Import überschreitet die Grenze von ${options.maxProvisions} Normen.`,
        });
        break;
      }
      if (stack.length > options.maxDepth + 1) {
        hints.push({
          code: "depth_limit",
          severity: "error",
          message: `Die Gliederung überschreitet die Grenze von ${options.maxDepth} Ebenen.`,
        });
        break;
      }
      continue;
    }

    if (kind === "text") {
      if (state.current) {
        pushLine(state.current, text, block.margin === true);
      } else if (text && /^(Inkrafttreten|In Kraft|Gültig ab|Stand\b|Fundstelle|Verkündet|Ausgefertigt|Beschlossen|Quelle\b|In der Fassung|Neugefasst|Bekanntmachung)/i.test(text)) {
        annotations.push({ kind: "source_metadata", text, page: block.page ?? null });
      } else if (text) {
        // Eine kurze Zeile direkt nach dem Titel ist die Abkürzung, kein Vorspann.
        if (roots.length === 0 && /^[A-ZÄÖÜ][A-Za-zÄÖÜäöüß0-9-]{1,30}$/.test(text)) {
          detectedShortTitle = detectedShortTitle ?? text;
        } else {
          pendingText.push(text);
        }
      }
    }
  }
  flushPending();

  if (roots.length === 0) {
    hints.push({
      code: "no_norms_detected",
      severity: "error",
      message: "Es wurden keine Normen erkannt. Der Text muss manuell geprüft oder ergänzt werden.",
    });
  }

  const toDraft = (node: MutableNode, parentKey: string, siblingIndex: number, depth: number): DraftProvision => {
    const key = provisionCanonicalKey(options.actKey, node.kind, node.label, siblingIndex);
    const text = node.lines.join("\n");
    const paragraphs = splitParagraphs(text);
    const children = node.children.map((child, index) => toDraft(child, key, index, depth + 1));
    node.sortOrder = siblingIndex;
    const footnoteSuffix = node.footnotes.length
      ? `\n\n${node.footnotes.map((footnote) => `[Fußnote] ${footnote}`).join("\n")}`
      : "";
    return {
      canonicalKey: key,
      provisionType: PROVISION_TYPE[node.kind] ?? "other",
      label: node.label,
      heading: node.heading,
      text: `${text}${footnoteSuffix}`,
      paragraphs,
      children,
      page: node.page,
      sortOrder: siblingIndex,
    };
  };

  const seen = new Map<string, number>();
  const uniquify = (nodes: DraftProvision[]): DraftProvision[] =>
    nodes.map((node) => {
      const occurrence = seen.get(node.canonicalKey) ?? 0;
      seen.set(node.canonicalKey, occurrence + 1);
      const key = occurrence === 0 ? node.canonicalKey : `${node.canonicalKey}-${occurrence + 1}`.slice(0, 220);
      if (occurrence > 0) {
        hints.push({
          code: "label_conflict",
          severity: "warning",
          message: `Die Bezeichnung „${node.label}“ kommt mehrfach vor. Die Normschlüssel wurden nummeriert; die Zuordnung ist zu bestätigen.`,
          path: key,
        });
      }
      return { ...node, canonicalKey: key, children: uniquify(node.children) };
    });

  const provisions = uniquify(roots.map((node, index) => toDraft(node, options.actKey, index, 1)));
  if (count > options.maxProvisions) provisions.length = Math.min(provisions.length, options.maxProvisions);

  // Bereits sichtbare Trennfehler (Bindestrich mit Leerzeichen, fehlender
  // Bindestrich, getrenntes Wortende, offener Bindestrich am Absatz- oder
  // Fassungsende) werden zur manuellen Prüfung gekennzeichnet, nicht still
  // korrigiert. Die Grenze verhindert eine unbegrenzte Hinweisliste.
  const hyphenHints: ImportHint[] = [];
  const walk = (nodes: readonly DraftProvision[]): void => {
    for (const node of nodes) {
      for (const issue of findHyphenationIssues(node.text)) {
        if (hyphenHints.length >= 25) break;
        hyphenHints.push({
          code: "hyphenation_review_required",
          severity: "warning",
          message: `Möglicher Trennfehler „${issue.matched}“ (${issue.code}) im Wortlaut; bitte manuell prüfen und über die kontrollierte Korrektur berichtigen.`,
          path: node.canonicalKey,
          requiresConfirmation: true,
        });
      }
      walk(node.children);
    }
  };
  walk(provisions);
  if (hyphenHints.length >= 25) {
    hyphenHints.push({
      code: "hyphenation_review_truncated",
      severity: "info",
      message: "Die Hinweisliste für Worttrennungen wurde bei 25 Einträgen begrenzt; weitere Prüfungen laufen über den Bestandsscan.",
    });
  }
  hints.push(...hyphenHints);

  return { provisions, annotations, hints, detectedTitle, detectedShortTitle };
};

/**
 * Teilt Absätze an `(1)`, `(2)` … auf. Nummern und Buchstaben innerhalb eines
 * Absatzes bleiben unverändert im Wortlaut; sie werden nicht in eigene Normen
 * umgedeutet.
 */
export const splitParagraphs = (text: string): Array<{ label: string; text: string }> => {
  const lines = text.split("\n");
  const result: Array<{ label: string; text: string }> = [];
  let currentLabel: string | null = null;
  let buffer: string[] = [];

  const flush = (): void => {
    if (!currentLabel) return;
    const value = normalizeWhitespace(buffer.join(" "));
    if (value) result.push({ label: currentLabel, text: value });
    buffer = [];
  };

  for (const line of lines) {
    const match = line.match(NUM_PARAGRAPH) ?? line.match(NUM_ROMAN);
    if (match) {
      flush();
      currentLabel = `(${match[1]})`;
      const rest = line.slice(match[0].length);
      if (rest) buffer.push(rest);
      continue;
    }
    if (currentLabel) buffer.push(line);
  }
  flush();
  return result;
};

/** Hilfsmuster für Nummern und Buchstaben; bewusst nur zur Anzeige/Prüfung. */
export const NUMBERED_ITEM_PATTERN = new RegExp(`^(${NUM_ITEM})`);
