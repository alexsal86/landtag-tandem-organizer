import {
  type DaySlipDayData,
  type DaySlipSource,
  type DaySlipStore,
  extractLinesFromHtml,
  normalizeLineText,
  toParagraphHtml,
  isDayKey,
} from "./dayslipTypes";
import { readSourceFromDataset, writeSourceToDataset } from "@/components/lexical/DaySlipLineNode";

/**
 * Versioniertes, eindeutiges Datenmodell des Tageszettels.
 *
 * Früher trugen dieselben Zustände mehrere Darstellungen nebeneinander: HTML, Lexical-JSON
 * (`nodes`), Klartext und die Erledigungsliste (`struckLineIds`/`struckLines`). Nach einem
 * Merge, einem Export oder einem abgebrochenen Speicherlauf konnten sie auseinanderlaufen:
 * Der Editor zeigte dann den Stand aus `nodes`, Suche und Export den aus `plainText`, und
 * die Randspalte einen dritten aus `struckLineIds`.
 *
 * Deshalb gilt jetzt genau eine Regel:
 * - **Inhalt und Reihenfolge:** `html` (die Zeilen tragen ihre `data-line-id`).
 * - **Erledigt-Zustand:** `struckLineIds`; das HTML spiegelt ihn nur als `data-done`.
 * - **`plainText`:** immer aus dem HTML abgeleitet, nie eigenständig gepflegt.
 * - **`nodes`:** reiner Editor-Cache. Er bleibt nur erhalten, wenn er zeilengleich zum HTML
 *   ist; sein `done` wird an `struckLineIds` angeglichen, sonst wird er verworfen und der
 *   Editor liest das HTML.
 * - **`schemaVersion`:** kennzeichnet migrierte Daten; fehlende Versionen sind Fassung 1.
 *
 * `normalizeDaySlipDay` ist idempotent und verliert keine Nutzerdaten: unbekannte Felder
 * bleiben erhalten, alte `struckLines` gehen in `struckLineIds` auf, `resolved` bleibt als
 * unveränderliches Journal bestehen.
 */

export const DAY_SLIP_SCHEMA_VERSION = 2;

/** Die eine Definition von Klartext: die sichtbaren Zeilen des HTML, in Reihenfolge. */
export const plainTextFromHtml = (html: string): string => extractLinesFromHtml(html).map(line => line.text).join("\n");

type DocumentLine = { id: string; text: string; done?: boolean; indent?: number; source?: DaySlipSource };

const nodeText = (node: unknown): string => {
  if (!node || typeof node !== "object") return "";
  const candidate = node as { text?: unknown; children?: unknown };
  if (typeof candidate.text === "string") return candidate.text;
  return Array.isArray(candidate.children) ? candidate.children.map(nodeText).join("") : "";
};

/** Liest die Zeilen aus einem Lexical-Editorstand; `null`, wenn er nicht verwertbar ist. */
export function linesFromNodes(nodes?: string): DocumentLine[] | null {
  if (!nodes?.trim()) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(nodes); } catch { return null; }
  const root = (parsed as { root?: { children?: unknown } } | null)?.root;
  if (!root || !Array.isArray(root.children)) return null;
  const lines: DocumentLine[] = [];
  for (const child of root.children) {
    const node = child as { type?: unknown; lineId?: unknown; done?: unknown; level?: unknown; linkedSource?: unknown } | null;
    if (!node || node.type !== "dayslip-line" || typeof node.lineId !== "string" || !node.lineId) continue;
    const indent = typeof node.level === "number" && Number.isInteger(node.level) && node.level > 0 ? Math.min(node.level, 3) : undefined;
    lines.push({
      id: node.lineId,
      text: nodeText(child).trim(),
      done: typeof node.done === "boolean" ? node.done : undefined,
      ...(indent ? { indent } : {}),
      source: node.linkedSource && typeof node.linkedSource === "object" ? node.linkedSource as DaySlipSource : undefined,
    });
  }
  return lines;
}

const htmlFromLines = (lines: DocumentLine[]): string => lines
  .filter(line => line.text.trim())
  .map(line => {
    const html = toParagraphHtml({ id: line.id, text: line.text, ...(line.indent ? { indent: line.indent } : {}), source: line.source });
    return line.done ? html.replace("<p ", '<p data-done="true" ') : html;
  })
  .join("");

/** Setzt den Erledigt-Zustand im Editorstand auf die Liste; alles andere bleibt unverändert. */
function syncNodesDone(nodes: string, done: Set<string>, lineIds: Set<string>): string | null {
  let parsed: unknown;
  try { parsed = JSON.parse(nodes); } catch { return null; }
  const root = (parsed as { root?: { children?: unknown[] } } | null)?.root;
  if (!root || !Array.isArray(root.children)) return null;
  root.children = root.children.map(child => {
    const node = child as { type?: unknown; lineId?: unknown } | null;
    if (!node || node.type !== "dayslip-line" || typeof node.lineId !== "string" || !lineIds.has(node.lineId)) return child;
    const next = { ...(child as Record<string, unknown>) };
    if (done.has(node.lineId)) next.done = true;
    else delete next.done;
    return next;
  });
  return JSON.stringify(parsed);
}

/**
 * Früher stand vor verknüpften Titeln ein Typ-Emoji. Der Chip rechts ersetzt es;
 * beim Normalisieren wird es aus bestehenden Zeilen entfernt (nur bei Verknüpfung,
 * damit selbst getippte Zeichen unangetastet bleiben).
 */
function stripLegacySourceIcon(paragraph: HTMLElement): void {
  const walker = paragraph.ownerDocument.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  const first = walker.nextNode() as Text | null;
  if (!first?.data) return;
  const match = first.data.match(/^\s*(?:✅|📝|💼|🗳️|📋)\s*/u);
  if (match) first.data = first.data.slice(match[0].length);
}

/**
 * Bringt einen beliebigen gespeicherten Tag (Fassung 1 oder 2, aus DB, Cache, Offline-Ablage
 * oder Altimport) in die kanonische Form. Gibt `null` zurück, wenn der Eintrag kein Tag ist.
 */
export function normalizeDaySlipDay(value: unknown): DaySlipDayData | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as DaySlipDayData & { struckLines?: string[] };
  const nodeLines = linesFromNodes(raw.nodes);

  let html = typeof raw.html === "string" ? raw.html : "";
  // Fehlt das HTML, ist der Editorstand die letzte inhaltliche Quelle; fehlt auch der,
  // bleiben wenigstens die Klartextzeilen erhalten, statt den Tag zu verlieren.
  if (!html.trim() && nodeLines?.length) html = htmlFromLines(nodeLines);
  if (!html.trim() && typeof raw.plainText === "string" && raw.plainText.trim()) {
    html = htmlFromLines(raw.plainText.split(/\r?\n/).map((text, index) => ({ id: `legacy-line-${index + 1}`, text })));
  }

  const doc = new DOMParser().parseFromString(html, "text/html");
  const sources: Record<string, DaySlipSource> = { ...(raw.sources ?? {}) };
  const done = new Set<string>([...(raw.struckLineIds ?? []), ...(raw.struckLines ?? [])]);

  doc.querySelectorAll<HTMLParagraphElement>("p").forEach(paragraph => {
    if (!paragraph.dataset.lineId) paragraph.dataset.lineId = crypto.randomUUID();
    const lineId = paragraph.dataset.lineId;
    // Die Zeile selbst trägt ihre Verknüpfung; ältere Tage nur in der getrennten Liste.
    const own = readSourceFromDataset(paragraph.dataset);
    const listed = sources[lineId];
    if (listed && !own) writeSourceToDataset(paragraph.dataset, listed);
    else if (own && (!listed || listed.id !== own.id || listed.type !== own.type)) sources[lineId] = own;
    if (paragraph.dataset.done === "true") done.add(lineId);
  });

  const canonicalHtml = doc.body.innerHTML;
  const lineIds = new Set(extractLinesFromHtml(canonicalHtml).map(line => line.id));
  const struckLineIds = [...done].filter(id => lineIds.has(id));

  // HTML spiegelt den einen Erledigt-Zustand; ein stehengebliebenes `data-done` ist danach weg.
  const canonicalDoc = new DOMParser().parseFromString(canonicalHtml, "text/html");
  canonicalDoc.querySelectorAll<HTMLParagraphElement>("p[data-line-id]").forEach(paragraph => {
    const id = paragraph.dataset.lineId ?? "";
    if (struckLineIds.includes(id)) paragraph.dataset.done = "true";
    else delete paragraph.dataset.done;
    if (paragraph.dataset.sourceId) stripLegacySourceIcon(paragraph);
  });
  const html2 = canonicalDoc.body.innerHTML;

  // `nodes` bleibt nur als treuer Cache: gleiche Zeilen in gleicher Reihenfolge, nichts erfunden.
  const htmlLines = extractLinesFromHtml(html2);
  const nodesMatch = Boolean(nodeLines) && nodeLines!.length === htmlLines.length
    && nodeLines!.every((line, index) => line.id === htmlLines[index].id
      && normalizeLineText(line.text) === normalizeLineText(htmlLines[index].text));
  const nodes = nodesMatch ? syncNodesDone(raw.nodes!, new Set(struckLineIds), lineIds) : null;

  const keptSources = Object.fromEntries(Object.entries(sources).filter(([id]) => lineIds.has(id)));
  const keptTimestamps = raw.lineTimestamps
    ? Object.fromEntries(Object.entries(raw.lineTimestamps).filter(([id]) => lineIds.has(id)))
    : undefined;
  const keptDeadlineMap = raw.deadlineLineMap
    ? Object.fromEntries(Object.entries(raw.deadlineLineMap).filter(([id]) => lineIds.has(id)))
    : undefined;
  const keptCarryCount = raw.carryCount
    ? Object.fromEntries(Object.entries(raw.carryCount)
      .filter(([id, count]) => lineIds.has(id) && Number.isFinite(Number(count)) && Number(count) > 0)
      .map(([id, count]) => [id, Number(count)]))
    : undefined;

  // Eine dauerhafte Antwort auf „Noch aktuell?“ zählt nur als gültiger Zeitstempel;
  // ein beschädigter Wert darf die Frage nicht stillschweigend unterdrücken.
  const agePromptAnsweredAt = typeof raw.agePromptAnsweredAt === "string"
    && Number.isFinite(Date.parse(raw.agePromptAnsweredAt)) ? raw.agePromptAnsweredAt : undefined;

  const { struckLines: _legacyStruckLines, ...rest } = raw;
  return {
    ...rest,
    agePromptAnsweredAt,
    html: html2,
    plainText: plainTextFromHtml(html2),
    nodes: nodes ?? undefined,
    struckLineIds,
    sources: Object.keys(keptSources).length ? keptSources : undefined,
    lineTimestamps: keptTimestamps && Object.keys(keptTimestamps).length ? keptTimestamps : undefined,
    deadlineLineMap: keptDeadlineMap && Object.keys(keptDeadlineMap).length ? keptDeadlineMap : undefined,
    carryCount: keptCarryCount && Object.keys(keptCarryCount).length ? keptCarryCount : undefined,
    linkSyncedDone: raw.linkSyncedDone?.filter(id => lineIds.has(id)),
    schemaVersion: DAY_SLIP_SCHEMA_VERSION,
  } as DaySlipDayData;
}

/** Migriert einen ganzen Bestand; ungültige Tage werden übersprungen, nie geleert. */
export function normalizeDaySlipStore(value: unknown): DaySlipStore {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const store: DaySlipStore = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!isDayKey(key)) continue;
    const day = normalizeDaySlipDay(raw);
    if (day) store[key] = day;
  }
  return store;
}

