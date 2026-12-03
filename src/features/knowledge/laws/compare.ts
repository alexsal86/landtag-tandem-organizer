import type {
  LegalActVersionDocument,
  LegalProvisionVersion,
} from "./types";
import { parseLegalProvisionParagraphs } from "./reader";

export type LawTextChangeKind =
  | "unchanged"
  | "changed"
  | "inserted"
  | "removed"
  | "repealed"
  | "renumbered"
  | "formatting"
  | "uncertain";

export type LawTextDiffPartType = "equal" | "added" | "removed";

export interface LawTextDiffPart {
  type: LawTextDiffPartType;
  text: string;
}

export interface LawTextComparisonEntry {
  provisionId: string;
  previous: LegalProvisionVersion | null;
  next: LegalProvisionVersion | null;
  kind: LawTextChangeKind;
  kinds: LawTextChangeKind[];
  previousLabel: string;
  nextLabel: string;
  previousHeading: string;
  nextHeading: string;
  contentChanged: boolean;
  labelChanged: boolean;
  statusChanged: boolean;
  formattingOnly: boolean;
  warning: string | null;
  previousParts: LawTextDiffPart[];
  nextParts: LawTextDiffPart[];
}

export interface LawTextComparisonSummary {
  total: number;
  changedNorms: number;
  unchanged: number;
  changed: number;
  inserted: number;
  removed: number;
  repealed: number;
  renumbered: number;
  formatting: number;
  uncertain: number;
}

export interface LawTextComparison {
  comparable: boolean;
  before: LegalActVersionDocument;
  after: LegalActVersionDocument;
  entries: LawTextComparisonEntry[];
  changedEntries: LawTextComparisonEntry[];
  summary: LawTextComparisonSummary;
  dataWarning: string | null;
}

const MAX_DIFF_TOKENS = 2_500;
const TOKEN_PATTERN =
  /\p{L}[\p{L}\p{M}\p{N}'’-]*|\p{N}+(?:[.,]\p{N}+)*|\s+|[^\s]/gu;

/**
 * Vergleicht ausschließlich in einer Kopie. Unicode-Kompatibilität und
 * unsichtbare Satzzeichen werden normalisiert, der gespeicherte Text bleibt
 * unverändert. Bewusst werden keine Anführungszeichen oder Paragraphenzeichen
 * vereinheitlicht, weil das bereits eine inhaltliche Aussage wäre.
 */
export function normalizeLawTextForComparison(value: string): string {
  return value
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00ad\u200b-\u200d\ufeff]/g, "")
    .replace(/[\u00a0\u202f\u2007]/g, " ")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Baut die sichtbare Norm aus Wortlaut und Absätzen, ohne Originale zu ändern. */
export function lawTextProvisionBody(provision: LegalProvisionVersion): string {
  const blocks: string[] = [];
  const content = provision.text_content?.trim();
  if (content) blocks.push(content);
  for (const paragraph of parseLegalProvisionParagraphs(
    provision.paragraphs ?? [],
  )) {
    const label = paragraph.label.trim();
    const heading = paragraph.heading?.trim();
    const text = paragraph.text.trim();
    const content = heading ? `${heading}: ${text}` : text;
    if (label || content) blocks.push([label, content].filter(Boolean).join(" "));
  }
  return blocks.join("\n\n");
}

export function lawTextProvisionHeading(
  provision: LegalProvisionVersion,
): string {
  return provision.heading?.trim() ?? "";
}

function canonicalProvisionText(provision: LegalProvisionVersion): string {
  return [
    normalizeLawTextForComparison(lawTextProvisionHeading(provision)),
    normalizeLawTextForComparison(lawTextProvisionBody(provision)),
  ].join("\n");
}

function pushPart(
  parts: LawTextDiffPart[],
  type: LawTextDiffPartType,
  text: string,
) {
  if (!text) return;
  const last = parts[parts.length - 1];
  if (last?.type === type) last.text += text;
  else parts.push({ type, text });
}

export interface LawTextDiff {
  previous: LawTextDiffPart[];
  next: LawTextDiffPart[];
  truncated: boolean;
}

/**
 * Wortgenauer Diff mit Unicode-Grenzen. Sequenzen aus Buchstaben, Ziffern und
 * typischen deutschen Wortzeichen bleiben zusammen; Paragraphenzeichen,
 * Absatznummern und Satzzeichen bleiben eigene, sichtbare Tokens.
 */
export function diffLawText(
  previousValue: string,
  nextValue: string,
): LawTextDiff {
  if (previousValue === nextValue) {
    return {
      previous: previousValue ? [{ type: "equal", text: previousValue }] : [],
      next: nextValue ? [{ type: "equal", text: nextValue }] : [],
      truncated: false,
    };
  }

  const previousTokens = previousValue.match(TOKEN_PATTERN) ?? [];
  const nextTokens = nextValue.match(TOKEN_PATTERN) ?? [];
  if (
    previousTokens.length > MAX_DIFF_TOKENS ||
    nextTokens.length > MAX_DIFF_TOKENS
  ) {
    return {
      previous: previousValue ? [{ type: "removed", text: previousValue }] : [],
      next: nextValue ? [{ type: "added", text: nextValue }] : [],
      truncated: true,
    };
  }

  const columns = nextTokens.length + 1;
  const rows = previousTokens.length + 1;
  const table = new Uint32Array(rows * columns);
  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      table[row * columns + column] =
        previousTokens[row - 1] === nextTokens[column - 1]
          ? table[(row - 1) * columns + column - 1] + 1
          : Math.max(
              table[(row - 1) * columns + column],
              table[row * columns + column - 1],
            );
    }
  }

  const operations: Array<{ type: LawTextDiffPartType; text: string }> = [];
  let row = previousTokens.length;
  let column = nextTokens.length;
  while (row > 0 || column > 0) {
    if (
      row > 0 &&
      column > 0 &&
      previousTokens[row - 1] === nextTokens[column - 1]
    ) {
      operations.push({ type: "equal", text: previousTokens[row - 1] });
      row -= 1;
      column -= 1;
    } else if (
      column > 0 &&
      (row === 0 ||
        table[row * columns + column - 1] >=
          table[(row - 1) * columns + column])
    ) {
      operations.push({ type: "added", text: nextTokens[column - 1] });
      column -= 1;
    } else {
      operations.push({ type: "removed", text: previousTokens[row - 1] });
      row -= 1;
    }
  }
  operations.reverse();

  const previousParts: LawTextDiffPart[] = [];
  const nextParts: LawTextDiffPart[] = [];
  for (const operation of operations) {
    if (operation.type === "equal") {
      pushPart(previousParts, "equal", operation.text);
      pushPart(nextParts, "equal", operation.text);
    } else if (operation.type === "removed") {
      pushPart(previousParts, "removed", operation.text);
    } else {
      pushPart(nextParts, "added", operation.text);
    }
  }
  return { previous: previousParts, next: nextParts, truncated: false };
}

function versionOrderKey(document: LegalActVersionDocument): string {
  return [
    document.version.valid_from,
    document.version.promulgated_on ?? "",
    document.version.id,
  ].join("|");
}

/** Ordnet zwei Dokumente chronologisch; der Rückgabewert ist unverändert. */
export function orderLawTextDocuments(
  left: LegalActVersionDocument,
  right: LegalActVersionDocument,
): [LegalActVersionDocument, LegalActVersionDocument] {
  return versionOrderKey(left) <= versionOrderKey(right)
    ? [left, right]
    : [right, left];
}

function emptyEntry(
  provision: LegalProvisionVersion,
  side: "previous" | "next",
  kind: LawTextChangeKind,
  warning: string,
): LawTextComparisonEntry {
  const body = lawTextProvisionBody(provision);
  return {
    provisionId: provision.provision_id,
    previous: side === "previous" ? provision : null,
    next: side === "next" ? provision : null,
    kind,
    kinds: [kind],
    previousLabel: side === "previous" ? provision.label : "",
    nextLabel: side === "next" ? provision.label : "",
    previousHeading: side === "previous" ? lawTextProvisionHeading(provision) : "",
    nextHeading: side === "next" ? lawTextProvisionHeading(provision) : "",
    contentChanged: false,
    labelChanged: false,
    statusChanged: false,
    formattingOnly: false,
    warning,
    previousParts:
      side === "previous" && body
        ? [{ type: kind === "uncertain" ? "equal" : "removed", text: body }]
        : [],
    nextParts:
      side === "next" && body
        ? [{ type: kind === "uncertain" ? "equal" : "added", text: body }]
        : [],
  };
}

function compareProvision(
  previous: LegalProvisionVersion,
  next: LegalProvisionVersion,
): LawTextComparisonEntry {
  const previousBody = lawTextProvisionBody(previous);
  const nextBody = lawTextProvisionBody(next);
  const previousCanonical = canonicalProvisionText(previous);
  const nextCanonical = canonicalProvisionText(next);
  const headingChanged = previousCanonical.split("\n")[0] !== nextCanonical.split("\n")[0];
  const contentChanged = previousCanonical !== nextCanonical;
  const labelChanged = previous.label !== next.label;
  const markedRenumbered = next.change_type === "renumbered";
  const renumbered = labelChanged || markedRenumbered;
  const statusChanged = previous.status !== next.status;
  const parentChanged =
    previous.parent_provision_id !== next.parent_provision_id;
  const sortChanged = previous.sort_order !== next.sort_order;
  const rawTextChanged =
    previousBody !== nextBody ||
    lawTextProvisionHeading(previous) !== lawTextProvisionHeading(next);
  const formattingOnly =
    rawTextChanged &&
    !contentChanged &&
    !renumbered &&
    !statusChanged &&
    !parentChanged &&
    !sortChanged;
  const repealed = next.status === "repealed" && previous.status !== "repealed";
  const kinds: LawTextChangeKind[] = [];
  if (repealed) kinds.push("repealed");
  if (renumbered) kinds.push("renumbered");
  if (contentChanged) kinds.push("changed");
  if (statusChanged && !repealed) kinds.push("changed");
  if (parentChanged) kinds.push("changed");
  if (formattingOnly) kinds.push("formatting");
  if (kinds.length === 0 && sortChanged) kinds.push("formatting");

  const kind: LawTextChangeKind = repealed
    ? "repealed"
    : renumbered
      ? "renumbered"
      : kinds.includes("changed")
        ? "changed"
        : kinds.includes("formatting")
          ? "formatting"
          : "unchanged";

  let diff: LawTextDiff = { previous: [], next: [], truncated: false };
  if (contentChanged) {
    diff = diffLawText(previousBody, nextBody);
  } else if (formattingOnly) {
    diff = {
      previous: previousBody ? [{ type: "equal", text: previousBody }] : [],
      next: nextBody ? [{ type: "equal", text: nextBody }] : [],
      truncated: false,
    };
  } else if (previousBody || nextBody) {
    diff = {
      previous: previousBody ? [{ type: "equal", text: previousBody }] : [],
      next: nextBody ? [{ type: "equal", text: nextBody }] : [],
      truncated: false,
    };
  }

  return {
    provisionId: previous.provision_id,
    previous,
    next,
    kind,
    kinds: kinds.length > 0 ? kinds : ["unchanged"],
    previousLabel: previous.label,
    nextLabel: next.label,
    previousHeading: lawTextProvisionHeading(previous),
    nextHeading: lawTextProvisionHeading(next),
    contentChanged: contentChanged || headingChanged,
    labelChanged,
    statusChanged,
    formattingOnly,
    warning: null,
    previousParts: diff.previous,
    nextParts: diff.next,
  };
}

/**
 * Vergleicht zwei veröffentlichte Fassungen. Eine Norm wird ausschließlich
 * über provision_id zugeordnet; gleiche Paragraphennummern oder Überschriften
 * begründen allein keine Identität. Bei unvollständigen Fassungen wird das
 * Fehlen einer Norm nicht als Einfügung oder Aufhebung ausgegeben.
 */
export function compareLawTextDocuments(
  left: LegalActVersionDocument,
  right: LegalActVersionDocument,
): LawTextComparison {
  const [before, after] = orderLawTextDocuments(left, right);
  const sameAct = before.act.id === after.act.id;
  if (!sameAct) {
    return {
      comparable: false,
      before,
      after,
      entries: [],
      changedEntries: [],
      summary: {
        total: 0,
        changedNorms: 0,
        unchanged: 0,
        changed: 0,
        inserted: 0,
        removed: 0,
        repealed: 0,
        renumbered: 0,
        formatting: 0,
        uncertain: 0,
      },
      dataWarning:
        "Die beiden Fassungen gehören nicht zur selben Rechtsvorschrift und werden nicht verglichen.",
    };
  }

  const beforeById = new Map(
    before.provisions.map((provision) => [provision.provision_id, provision]),
  );
  const afterById = new Map(
    after.provisions.map((provision) => [provision.provision_id, provision]),
  );
  const ids = [
    ...after.provisions.map((provision) => provision.provision_id),
    ...before.provisions
      .filter((provision) => !afterById.has(provision.provision_id))
      .map((provision) => provision.provision_id),
  ];
  const uniqueIds = [...new Set(ids)];
  const entries: LawTextComparisonEntry[] = [];

  for (const id of uniqueIds) {
    const previous = beforeById.get(id) ?? null;
    const next = afterById.get(id) ?? null;
    if (previous && next) {
      entries.push(compareProvision(previous, next));
    } else if (next) {
      entries.push(
        before.is_complete
          ? emptyEntry(next, "next", "inserted", "")
          : emptyEntry(
              next,
              "next",
              "uncertain",
              "Die Vorgängerfassung ist unvollständig; das Fehlen der Norm belegt keine Einfügung.",
            ),
      );
    } else if (previous) {
      entries.push(
        after.is_complete
          ? emptyEntry(previous, "previous", "removed", "")
          : emptyEntry(
              previous,
              "previous",
              "uncertain",
              "Die Nachfolgefassung ist unvollständig; das Fehlen der Norm belegt keine Aufhebung.",
            ),
      );
    }
  }

  const count = (kind: LawTextChangeKind) =>
    entries.filter((entry) => entry.kind === kind).length;
  const summary: LawTextComparisonSummary = {
    total: entries.length,
    changedNorms: entries.filter((entry) => entry.kind !== "unchanged").length,
    unchanged: count("unchanged"),
    changed: entries.filter((entry) => entry.contentChanged).length,
    inserted: count("inserted"),
    removed: count("removed"),
    repealed: count("repealed"),
    renumbered: entries.filter((entry) =>
      entry.kinds.includes("renumbered"),
    ).length,
    formatting: count("formatting"),
    uncertain: count("uncertain"),
  };
  const incomplete = [
    !before.is_complete ? before.version.version_label : null,
    !after.is_complete ? after.version.version_label : null,
  ].filter((value): value is string => Boolean(value));

  return {
    comparable: true,
    before,
    after,
    entries,
    changedEntries: entries.filter((entry) => entry.kind !== "unchanged"),
    summary,
    dataWarning:
      incomplete.length > 0
        ? `Mindestens eine Fassung ist unvollständig (${incomplete.join(", ")}). Fehlende Normen werden nicht als Einfügung oder Aufhebung dargestellt.`
        : null,
  };
}
