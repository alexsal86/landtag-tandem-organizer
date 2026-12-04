import type {
  LawPrivateNote,
  LawProvisionNoteHistoryEntry,
  LawProvisionTask,
  LawTextHighlight,
} from "./types";

export const LAW_QUOTE_MAX = 1000;
export const LAW_HIGHLIGHT_CONTEXT_MAX = 400;
export const LAW_PARAGRAPH_MAX = 40;

function hasControlChars(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 9 || (code > 13 && code < 32)) return true;
  }
  return false;
}
const MENTION_TOKEN =
  /@\[([^\]\r\n]{1,80})\]\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\)/g;

function compact(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Prüft eine Markierung vor dem Absenden; der Server prüft dieselben Grenzen. */
export function validateLawHighlightInput({
  quote,
  paragraphLabel,
}: {
  quote: string;
  paragraphLabel?: string | null;
}): string | null {
  const value = quote.trim();
  if (!value) return "Bitte zuerst einen Text markieren.";
  if (value.length > LAW_QUOTE_MAX) {
    return `Markierungen können höchstens ${LAW_QUOTE_MAX} Zeichen enthalten.`;
  }
  if (hasControlChars(value)) return "Die Markierung enthält unzulässige Zeichen.";
  const paragraph = compact(paragraphLabel ?? "");
  if (paragraph.length > LAW_PARAGRAPH_MAX) {
    return `Der Absatzbezug darf höchstens ${LAW_PARAGRAPH_MAX} Zeichen lang sein.`;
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

/** Stabiler Ankersprung für geteilte Fundstellen mit Absatzbezug. */
export function lawParagraphAnchorId(value: string | null | undefined): string | null {
  const label = compact(value ?? "")
    .replace(/^\(/, "")
    .replace(/\)$/, "")
    .trim();
  if (!label) return null;
  return `law-abs-${encodeURIComponent(label).replace(/%/g, "")}`;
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
  const label = item.version_label?.trim() || item.version_valid_from || "frühere Fassung";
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
  return item.version_label?.trim() || item.version_valid_from || "unbekannte Fassung";
}
