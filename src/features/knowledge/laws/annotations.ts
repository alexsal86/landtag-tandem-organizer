import { lawVersionCitationLabel } from "../lawLabels";
import { lawTextParagraphAnchor } from "./reader";
import type {
  LawPrivateNote,
  LawProvisionNoteHistoryEntry,
  LawProvisionTask,
  LawTextHighlight,
} from "./types";

export const LAW_QUOTE_MAX = 1000;
export const LAW_HIGHLIGHT_CONTEXT_MAX = 400;
export const LAW_PARAGRAPH_MAX = 40;

/** Zählt wie PostgreSQL char_length nach Unicode-Codepunkten, nicht UTF-16-Einheiten. */
function lawTextLength(value: string): number {
  return Array.from(value).length;
}

/** Erlaubt Tab, Zeilenumbruch und Wagenrücklauf; alle übrigen C0-, DEL- und C1-Zeichen sind gesperrt. */
function hasForbiddenControlChars(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (
      (code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      (code >= 127 && code <= 159)
    ) {
      return true;
    }
  }
  return false;
}
const MENTION_TOKEN =
  /@\[([^\]\r\n]{1,80})\]\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\)/g;

function compact(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Prüft eine Markierung vor dem Absenden; der Server prüft dieselben Grenzen.
 * Überschreitungen und Kontrollzeichen werden abgelehnt, nicht gekürzt oder
 * bereinigt.
 */
export function validateLawHighlightInput({
  quote,
  paragraphLabel,
  contextBefore,
  contextAfter,
  quoteStart,
  quoteEnd,
}: {
  quote: string;
  paragraphLabel?: string | null;
  contextBefore?: string | null;
  contextAfter?: string | null;
  quoteStart?: number | null;
  quoteEnd?: number | null;
}): string | null {
  const value = quote.trim();
  if (!value) return "Bitte zuerst einen Text markieren.";
  if (lawTextLength(value) > LAW_QUOTE_MAX) {
    return `Markierungen können höchstens ${LAW_QUOTE_MAX} Zeichen enthalten.`;
  }
  if (hasForbiddenControlChars(quote)) {
    return "Die Markierung enthält unzulässige Steuerzeichen.";
  }

  const rawParagraph = paragraphLabel ?? "";
  if (hasForbiddenControlChars(rawParagraph)) {
    return "Der Absatzbezug enthält unzulässige Steuerzeichen.";
  }
  const paragraph = rawParagraph.trim();
  if (lawTextLength(paragraph) > LAW_PARAGRAPH_MAX) {
    return `Der Absatzbezug darf höchstens ${LAW_PARAGRAPH_MAX} Zeichen lang sein.`;
  }

  const before = contextBefore ?? "";
  const after = contextAfter ?? "";
  if (
    lawTextLength(before) > LAW_HIGHLIGHT_CONTEXT_MAX ||
    lawTextLength(after) > LAW_HIGHLIGHT_CONTEXT_MAX
  ) {
    return `Der Kontext vor und nach einer Markierung darf je höchstens ${LAW_HIGHLIGHT_CONTEXT_MAX} Zeichen enthalten.`;
  }
  if (hasForbiddenControlChars(before) || hasForbiddenControlChars(after)) {
    return "Der Kontext einer Markierung enthält unzulässige Steuerzeichen.";
  }

  const start = quoteStart ?? null;
  const end = quoteEnd ?? null;
  if ((start === null) !== (end === null)) {
    return "Die Zeichenposition einer Markierung muss Anfang und Ende gemeinsam angeben.";
  }
  if (
    start !== null &&
    end !== null &&
    (!Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end <= start)
  ) {
    return "Die Zeichenposition einer Markierung ist ungültig.";
  }
  return null;
}

/** „Abs. 2“ als Anzeige, ohne die Klammer aus dem gespeicherten Label zu doppeln. */
export function lawParagraphLabel(value: string | null | undefined): string {
  const label = compact(value ?? "")
    .replace(/^\(/, "")
    .replace(/\)$/, "")
    .replace(/^Abs\.?\s*/i, "")
    .trim();
  return label ? `Abs. ${label}` : "";
}

const SAFE_PARAGRAPH_ANCHOR_LABEL = /^[A-Za-z0-9._-]{1,40}$/;
const SAFE_PARAGRAPH_ANCHOR_CHAR = /^[A-Za-z0-9._-]$/;

/**
 * Absatzlabels behalten für einfache Zeichen ihren bisherigen Anker. Alles
 * andere wird als feste sechsstellige Unicode-Escape-Sequenz kodiert. Dadurch
 * können zwei verschiedene Labels nie denselben Anker erhalten, auch wenn sie
 * sich nur durch ein entferntes Prozentzeichen unterscheiden würden.
 */
function lawParagraphAnchorToken(label: string): string {
  if (SAFE_PARAGRAPH_ANCHOR_LABEL.test(label)) return label;
  return Array.from(label, (character) => {
    if (SAFE_PARAGRAPH_ANCHOR_CHAR.test(character)) return character;
    const code = character.codePointAt(0) ?? 0;
    return `~${code.toString(16).padStart(6, "0")}`;
  }).join("");
}

/**
 * Alter Anker aus der Zeit vor der kollisionsfreien Kodierung. Er bleibt als
 * Kompatibilitätsziel erhalten, damit bereits geteilte Fundstellen weiterhin
 * springen. Neue Links verwenden ihn nicht mehr.
 */
export function lawParagraphLegacyAnchorId(
  value: string | null | undefined,
): string | null {
  const label = compact(value ?? "")
    .replace(/^\(/, "")
    .replace(/\)$/, "")
    .trim();
  if (!label) return null;
  return `law-abs-${encodeURIComponent(label).replace(/%/g, "")}`;
}

/**
 * Stabiler Ankersprung für geteilte Fundstellen mit Absatzbezug. Der erste
 * Absatz eines Labels behält den bisherigen Anker; weitere gleiche Labels
 * erhalten `~2`, `~3` usw. Die Ergänzung ist innerhalb der geöffneten Norm
 * eindeutig, weil einfache Labels kein `~` enthalten.
 */
export function lawParagraphAnchorId(
  value: string | null | undefined,
  occurrence = 0,
): string | null {
  const label = compact(value ?? "")
    .replace(/^\(/, "")
    .replace(/\)$/, "")
    .trim();
  if (!label) return null;
  const base = `law-abs-${lawParagraphAnchorToken(label)}`;
  const index = Number.isFinite(occurrence)
    ? Math.max(0, Math.trunc(occurrence))
    : 0;
  return index > 0 ? `${base}~${index + 1}` : base;
}

/**
 * Vergibt die Anker für alle Absätze einer geöffneten Norm in einem Durchlauf.
 * Gleiche Labels werden durchnummeriert; der erste Absatz bleibt mit dem alten
 * Anker kompatibel.
 */
export function lawParagraphAnchorIds(
  labels: Array<string | null | undefined>,
): Array<string | null> {
  const nextOccurrence = new Map<string, number>();
  return labels.map((value) => {
    const base = lawParagraphAnchorId(value);
    if (!base) return null;
    const occurrence = nextOccurrence.get(base) ?? 0;
    nextOccurrence.set(base, occurrence + 1);
    return lawParagraphAnchorId(value, occurrence);
  });
}

/**
 * Linkziel einer gespeicherten persönlichen Markierung oder Notiz: Der
 * persistierte exakte Absatz-Anker hat Vorrang, damit wiederholte Labels den
 * richtigen Absatz öffnen. Ältere Zeilen ohne Anker fallen auf den
 * labelbasierten Anker zurück; das bleibt eine Näherung an den ersten Absatz
 * und markiert nie eine andere Textstelle.
 */
export function lawAnnotationParagraphAnchor(
  paragraphAnchor: string | null | undefined,
  paragraphLabel: string | null | undefined,
): string | null {
  return (
    lawTextParagraphAnchor(paragraphAnchor) ??
    lawParagraphAnchorId(paragraphLabel)
  );
}

/**
 * Kennzeichnet Anmerkungen, die nicht zur geöffneten Fassung gehören. Die
 * Bindung bleibt sichtbar, damit alte Anmerkungen nie unbemerkt als Aussage
 * über den geänderten Text gelesen werden.
 */
export function lawVersionBadgeLabel(
  item: Pick<LawTextHighlight, "version_label" | "is_other_version" | "version_valid_from">,
): string {
  if (!item.is_other_version) return "";
  const label = lawVersionCitationLabel({
    version_label: item.version_label,
    version_valid_from: item.version_valid_from,
  });
  return `Anmerkung zur Fassung ${label}`;
}

export function lawHighlightIsCarriable(
  highlight: Pick<LawTextHighlight, "is_other_version">,
): boolean {
  return highlight.is_other_version;
}

export function lawPrivateNoteIsCarriable(
  note: Pick<LawPrivateNote, "is_other_version">,
): boolean {
  return note.is_other_version;
}

/** Kopierfertiges Zitat mit Fundstelle; der Link bleibt optional. */
export function lawQuoteCopyText({
  quote,
  lawTitle,
  provisionReference,
  versionLabel,
  url,
}: {
  quote: string;
  lawTitle?: string | null;
  provisionReference?: string | null;
  versionLabel?: string | null;
  url?: string | null;
}): string {
  const source = [lawTitle?.trim(), provisionReference?.trim()]
    .filter(Boolean)
    .join(", ");
  const version = versionLabel?.trim() ? ` (Fassung ${versionLabel.trim()})` : "";
  const lines = [`„${compact(quote)}“`];
  if (source) lines.push(`— ${source}${version}`);
  if (url?.trim()) lines.push(url.trim());
  return lines.join("\n");
}

/**
 * Ersetzt Erwähnungstoken durch lesbare Namen. Die Token selbst bleiben im
 * gespeicherten Text, damit der Server die gemeinten Konten eindeutig erkennt.
 */
export function plainLawNoteBody(body: string): string {
  return body.replace(MENTION_TOKEN, "@$1");
}

export function lawNoteMentionIds(body: string): string[] {
  return [
    ...new Set(Array.from(body.matchAll(MENTION_TOKEN), (match) => match[2].toLowerCase())),
  ];
}

/** Token für das Erwähnungsfeld; identisch zum Format der Dokumentkommentare. */
export function lawNoteMentionToken(name: string, userId: string): string {
  const clean = compact(name).replace(/[[\]\r\n]/g, "");
  return `@[${clean || "Person"}](${userId.toLowerCase()})`;
}

/** Fügt eine Erwähnung an den Notiztext an, ohne bestehenden Text zu ändern. */
export function appendLawNoteMention(
  body: string,
  mention: { name: string; userId: string },
): string {
  const token = lawNoteMentionToken(mention.name, mention.userId);
  if (lawNoteMentionIds(body).includes(mention.userId.toLowerCase())) return body;
  const trimmed = body.replace(/\s+$/, "");
  return trimmed ? `${trimmed} ${token} ` : `${token} `;
}

export function lawNoteHistoryEventLabel(
  event: LawProvisionNoteHistoryEntry["event"],
): string {
  switch (event) {
    case "created":
      return "Angelegt";
    case "updated":
      return "Geändert";
    case "deleted":
      return "Gelöscht";
  }
}

/** Hält erledigte Aufgaben unten, offene nach Fälligkeit oben. */
export function sortLawProvisionTasks(tasks: LawProvisionTask[]): LawProvisionTask[] {
  return [...tasks].sort((a, b) => {
    if (a.is_done !== b.is_done) return a.is_done ? 1 : -1;
    const left = a.due_date ? new Date(a.due_date).getTime() : Number.POSITIVE_INFINITY;
    const right = b.due_date ? new Date(b.due_date).getTime() : Number.POSITIVE_INFINITY;
    return left - right;
  });
}

/** Einheitliche Fassungsangabe für Listen und Badges. */
export function lawAnnotationVersionLabel(item: {
  version_label?: string | null;
  version_valid_from?: string | null;
}): string {
  return lawVersionCitationLabel(item);
}
