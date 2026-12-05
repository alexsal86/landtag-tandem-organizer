import { buildSearchHref } from "@/lib/appTargets";
import { writeSourceToDataset } from "@/components/lexical/DaySlipLineNode";
import { DAY_SLIP_SCHEMA_VERSION, normalizeDaySlipStore } from "./daySlipDocument";
import {
  type CarryLine, type DaySlipStore, type DaySlipDayData, type DaySlipSource,
  type DaySlipLineEntry, type ResolvedItem, extractLinesFromHtml, toParagraphHtml, toRuleHtml, parseRuleLine, toDayKey, normalizeLineText, isDayKey,
} from "./dayslipTypes";

export const emptyDay = (): DaySlipDayData => ({ schemaVersion: DAY_SLIP_SCHEMA_VERSION, html: "", plainText: "", struckLineIds: [] });

/**
 * Setzt oder nimmt das Häkchen einer Zeile samt Zeitstempel. „Rückgängig“
 * nimmt denselben Weg rückwärts, damit Haken und offene Zuordnung genau den
 * Stand von vorher treffen.
 */
export function setLineChecked(day: DaySlipDayData, lineId: string, done: boolean): DaySlipDayData {
  const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
  if (struck.has(lineId) === done) return day;
  if (done) struck.add(lineId); else struck.delete(lineId);
  const stamp = { ...(day.lineTimestamps?.[lineId] ?? { addedAt: new Date().toISOString() }) };
  if (done) stamp.checkedAt ??= new Date().toISOString(); else delete stamp.checkedAt;
  // Von Hand gesetzt oder gelöst: Der Abgleich nimmt dieses Häkchen nie zurück.
  const auto = day.linkSyncedDone?.filter(id => id !== lineId);
  return {
    ...day,
    struckLineIds: [...struck],
    linkSyncedDone: auto?.length ? auto : undefined,
    lineTimestamps: { ...day.lineTimestamps, [lineId]: stamp },
    resolved: done ? day.resolved : day.resolved?.filter(item => item.lineId !== lineId || item.persisted),
  };
}

/** Öffnet einen abgeschlossenen Tag wieder; Inhalt, Haken und Zuordnungen bleiben erhalten. */
export function reopenDaySlip(day: DaySlipDayData): DaySlipDayData {
  if (!day.completedAt) return day;
  return { ...day, completedAt: undefined };
}

/** Jeder Lesepfad (DB, Cache, Offline-Ablage, Altimport) läuft durch das kanonische Dokument. */
export function normalizeStore(value: unknown): DaySlipStore {
  return normalizeDaySlipStore(value);
}

export function collectCarryLines(store: DaySlipStore, today: string): CarryLine[] {
  const result: CarryLine[] = [];
  for (const dayKey of Object.keys(store).filter(key => key < today).sort()) {
    const day = store[dayKey];
    const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
    const resolved = new Map((day.resolved ?? []).map(item => [item.lineId, item]));
    for (const line of extractLinesFromHtml(day.html)) {
      if (day.carriedTo?.[line.id]) continue;
      const resolution = resolved.get(line.id);
      const due = resolution?.target === "snoozed" && (!resolution.snoozeUntil || resolution.snoozeUntil <= today);
      if (due || (!struck.has(line.id) && !resolution)) result.push({ ...line, sourceDayKey: dayKey, source: day.sources?.[line.id] });
    }
  }
  return result;
}

/** Preserve formatting and separators; deduplicate linked entries by source, free text by text. */
export function appendEntries(day: DaySlipDayData, entries: Array<DaySlipLineEntry & { source?: DaySlipSource }>, deduplicateText = true): DaySlipDayData {
  const existing = extractLinesFromHtml(day.html);
  const sources = { ...day.sources };
  const timestamps = { ...day.lineTimestamps };
  const texts = new Set(existing.filter(line => !sources[line.id]).map(line => normalizeLineText(line.text)));
  const sourceLines = new Map(Object.entries(sources).map(([lineId, source]) => [`${source.type}:${source.id}`, lineId]));
  // Eine noch offene, unverknüpfte Zeile mit demselben Text ist dieselbe Arbeit:
  // Die Quelle wird an sie gehängt, statt eine zweite identische Zeile anzulegen.
  // Abgehakte oder bereits zugeordnete Zeilen bleiben unberührt.
  const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
  const resolvedIds = new Set((day.resolved ?? []).map(item => item.lineId));
  const freeTextIds = new Map(existing
    .filter(line => !sources[line.id] && !struck.has(line.id) && !resolvedIds.has(line.id))
    .map(line => [normalizeLineText(line.text), line.id]));
  const upgraded = new Set<string>();
  const added = entries.filter(entry => {
    if (!entry.text.trim()) return false;
    if (entry.source) {
      const key = `${entry.source.type}:${entry.source.id}`;
      const existingId = sourceLines.get(key);
      if (existingId) {
        if (entry.source.completeTask && !sources[existingId].completeTask) {
          sources[existingId] = { ...sources[existingId], completeTask: true };
          upgraded.add(existingId);
        }
        return false;
      }
      const sameTextId = deduplicateText ? freeTextIds.get(normalizeLineText(entry.text)) : undefined;
      if (sameTextId) {
        sources[sameTextId] = entry.source;
        sourceLines.set(key, sameTextId);
        freeTextIds.delete(normalizeLineText(entry.text));
        upgraded.add(sameTextId);
        return false;
      }
      sourceLines.set(key, entry.id);
      sources[entry.id] = entry.source;
    } else {
      const key = normalizeLineText(entry.text);
      if (deduplicateText && texts.has(key)) return false;
      texts.add(key);
      freeTextIds.set(key, entry.id);
    }
    timestamps[entry.id] = { addedAt: new Date().toISOString() };
    return true;
  });
  if (!added.length && !upgraded.size) return day;
  let html = day.html;
  if (upgraded.size) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll<HTMLElement>("p[data-line-id]").forEach(p => {
      const id = p.dataset.lineId;
      if (!id || !upgraded.has(id)) return;
      writeSourceToDataset(p.dataset, sources[id]);
      delete p.dataset.done;
      if (timestamps[id]) {
        const { checkedAt: _checkedAt, ...stamp } = timestamps[id];
        timestamps[id] = stamp;
      }
    });
    html = doc.body.innerHTML;
  }
  return {
    ...day,
    html: html + added.map(entry => toParagraphHtml({ ...entry, source: sources[entry.id] })).join(""),
    plainText: [...existing, ...added].map(line => line.text).join("\n"),
    nodes: undefined,
    sources,
    lineTimestamps: timestamps,
    ...(upgraded.size ? { struckLineIds: (day.struckLineIds ?? day.struckLines ?? []).filter(id => !upgraded.has(id)) } : {}),
  };
}

/**
 * Whether a slip already carries work of its own. Completion flags are not part of this:
 * the automatic start decision needs to look at content, independent of earlier decisions.
 */
export function hasDaySlipContent(day?: DaySlipDayData): boolean {
  if (!day) return false;
  if (day.completedAt) return true;
  if (extractLinesFromHtml(day.html).length > 0 || day.html.includes("labeled-hr")) return true;
  if (Object.keys(day.sources ?? {}).length > 0 || Object.keys(day.lineTimestamps ?? {}).length > 0) return true;
  return (day.resolved ?? []).length > 0;
}

/**
 * Planned lines of a day that its slip does not carry yet, compared by normalized text.
 * Used for the manual adoption offered on a slip that was already started, where the automatic
 * start decision deliberately inserts nothing.
 */
export function missingDaySlipLines(day: DaySlipDayData | undefined, lines: string[]): string[] {
  if (!day) return lines.filter(line => line.trim());
  const present = new Set(extractLinesFromHtml(day.html).map(line => normalizeLineText(line.text)));
  return lines.filter(line => line.trim() && !present.has(normalizeLineText(line)));
}

export type DayStartInput = {
  templateLines: string[];
  recurringLines: string[];
  weekPlanLines: string[];
};

export type DayStartDecision = {
  day: DaySlipDayData;
  templateApplied: boolean;
  weekPlanApplied: boolean;
  recurringApplied: boolean;
};

/**
 * The one automatic start decision per day for every source: weekday template, week plan and
 * recurring routines. The slip is judged once, before any source inserts, so the template and
 * the day's planned lines only go into a slip that has not begun; a slip that is already in use
 * never receives them later. Recurring routines are daily to-dos and still join a started slip,
 * but only once. Every flag is recorded, including a deliberate “nothing”, so a slip that is
 * emptied later never receives the template or the plan afterwards.
 */
export function decideDayStart(day: DaySlipDayData | undefined, input: DayStartInput): DayStartDecision {
  const base = day ?? emptyDay();
  const unstarted = !hasDaySlipContent(base);
  let next = base;
  const templateApplied = input.templateLines.length > 0 && unstarted && !base.dayTemplateInjected;
  if (templateApplied) next = appendStructuredLines(next, input.templateLines);
  const weekPlanApplied = input.weekPlanLines.length > 0 && unstarted && !base.weekPlanInjected;
  if (weekPlanApplied) next = appendEntries(next, input.weekPlanLines.map(text => ({ id: crypto.randomUUID(), text })));
  const recurringApplied = input.recurringLines.length > 0 && !base.recurringInjected;
  if (recurringApplied) next = appendEntries(next, input.recurringLines.map(text => ({ id: crypto.randomUUID(), text })));
  return {
    day: {
      ...next,
      dayTemplateInjected: true,
      recurringInjected: true,
      weekPlanInjected: base.weekPlanInjected || input.weekPlanLines.length > 0,
    },
    templateApplied,
    weekPlanApplied,
    recurringApplied,
  };
}

/** Template lines keep their section rules and priorities; they are not plain text entries. */
export function appendStructuredLines(day: DaySlipDayData, lines: string[]): DaySlipDayData {
  const trimmed = lines.map(line => line.trim()).filter(Boolean);
  if (!trimmed.length) return day;
  const html = trimmed.map(text => {
    const rule = parseRuleLine(text);
    return rule.isRule ? toRuleHtml(rule.label) : toParagraphHtml({ id: crypto.randomUUID(), text });
  }).join("");
  const nextHtml = day.html + html;
  return { ...day, html: nextHtml, plainText: extractLinesFromHtml(nextHtml).map(line => line.text).join("\n"), nodes: undefined };
}

export function carryLines(store: DaySlipStore, today: string, lines: CarryLine[]): DaySlipStore {
  const next = { ...store };
  let day = next[today] ?? emptyDay();
  const carryCount = { ...(day.carryCount ?? {}) };
  for (const line of lines) {
    const sourceDay = next[line.sourceDayKey];
    if (!sourceDay) continue;
    // Der Zähler reist mit der Zeile: Eine bereits zweimal mitgenommene Zeile
    // startet auf dem neuen Tag bei drei.
    const count = (sourceDay.carryCount?.[line.id] ?? 0) + 1;
    const id = crypto.randomUUID();
    day = appendEntries(day, [{ id, text: line.text, source: line.source }], false);
    carryCount[id] = count;
    next[line.sourceDayKey] = { ...sourceDay, carriedTo: { ...sourceDay.carriedTo, [line.id]: today } };
  }
  next[today] = Object.keys(carryCount).length ? { ...day, carryCount } : day;
  return next;
}

/**
 * Schiebt eine Zeile auf einen anderen Tag: Dort steht sie als neue Zeile (mit Quelle),
 * der Quelltag merkt sich die Übernahme in `carriedTo`. Zieltage sind nur künftige,
 * nicht abgeschlossene Tage; frühere Tage sind ein schreibgeschützter Nachweis.
 */
export function moveLineToDay(
  store: DaySlipStore,
  sourceDayKey: string,
  lineId: string,
  text: string,
  source: DaySlipSource | undefined,
  targetDayKey: string,
): DaySlipStore {
  if (!isDayKey(targetDayKey) || targetDayKey <= sourceDayKey || !text.trim()) return store;
  const sourceDay = store[sourceDayKey];
  if (!sourceDay || sourceDay.carriedTo?.[lineId]) return store;
  if (store[targetDayKey]?.completedAt) return store;
  return carryLines(store, targetDayKey, [{ id: lineId, text, sourceDayKey, ...(source ? { source } : {}) }]);
}

/**
 * Hängt eine Zeile an den Termin um `time`: Terminzeilen tragen ihre Uhrzeit am
 * Zeilenanfang (dasselbe Format wie die Übernahme eines Termins), eine frühere
 * Uhrzeit weicht der neuen. Prioritätszeichen bleiben davor stehen, damit `!`/`!!`
 * ihre Bedeutung behalten, und die Formatierung der Zeile bleibt erhalten.
 */
export function attachLineToAppointment(day: DaySlipDayData, lineId: string, time: string): DaySlipDayData {
  const doc = new DOMParser().parseFromString(day.html, "text/html");
  const element = Array.from(doc.querySelectorAll("p")).find(paragraph => paragraph.dataset.lineId === lineId);
  const first = element ? doc.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode() as Text | null : null;
  if (!first) return day;
  const priority = first.data.match(/^(!!?)\s+/)?.[0] ?? "";
  const rest = first.data.slice(priority.length).replace(/^\d{1,2}:\d{2}\s+/, "");
  const next = `${priority}${time} ${rest}`;
  if (next === first.data) return day;
  first.data = next;
  const html = doc.body.innerHTML;
  return { ...day, html, plainText: extractLinesFromHtml(html).map(line => line.text).join("\n"), nodes: undefined };
}

/** Everything needed to put a deleted line back exactly where it was. */
export type RemovedDaySlipLine = {
  lineId: string;
  text: string;
  html: string;
  /** Position among the day's block elements, so undo restores the original order. */
  index: number;
  source?: DaySlipSource;
  struck: boolean;
  addedAt?: string;
  checkedAt?: string;
  resolved?: ResolvedItem;
  /** Übernahme-Zähler der Zeile, damit Rückgängig das Alter nicht zurücksetzt. */
  carryCount?: number;
};

/**
 * Deletes one line. Lines whose export already happened stay: the linked object
 * is the destination, not a draft that may disappear.
 */
export function removeLineFromDay(day: DaySlipDayData, lineId: string): { day: DaySlipDayData; removed: RemovedDaySlipLine | null } {
  const resolved = day.resolved?.find(item => item.lineId === lineId);
  if (resolved?.persisted) return { day, removed: null };
  const doc = new DOMParser().parseFromString(day.html, "text/html");
  const element = Array.from(doc.querySelectorAll("p")).find(paragraph => paragraph.dataset.lineId === lineId);
  if (!element) return { day, removed: null };
  const removed: RemovedDaySlipLine = {
    lineId,
    text: (element.textContent ?? "").trim(),
    html: element.outerHTML,
    index: Array.from(doc.body.children).indexOf(element),
    source: day.sources?.[lineId],
    struck: (day.struckLineIds ?? day.struckLines ?? []).includes(lineId),
    addedAt: day.lineTimestamps?.[lineId]?.addedAt,
    checkedAt: day.lineTimestamps?.[lineId]?.checkedAt,
    resolved,
    carryCount: day.carryCount?.[lineId],
  };
  element.remove();
  const html = doc.body.innerHTML;
  const sources = { ...day.sources };
  delete sources[lineId];
  const lineTimestamps = { ...day.lineTimestamps };
  delete lineTimestamps[lineId];
  const carryCount = { ...day.carryCount };
  delete carryCount[lineId];
  return {
    removed,
    day: {
      ...day,
      html,
      plainText: extractLinesFromHtml(html).map(line => line.text).join("\n"),
      nodes: undefined,
      sources,
      lineTimestamps,
      carryCount: Object.keys(carryCount).length ? carryCount : undefined,
      struckLineIds: (day.struckLineIds ?? day.struckLines ?? []).filter(id => id !== lineId),
      resolved: day.resolved?.filter(item => item.lineId !== lineId),
    },
  };
}

/** Undo for a deletion: restoring twice or into a day that already has the line changes nothing. */
export function restoreLineToDay(day: DaySlipDayData, removed: RemovedDaySlipLine): DaySlipDayData {
  const doc = new DOMParser().parseFromString(day.html, "text/html");
  if (Array.from(doc.querySelectorAll("p")).some(paragraph => paragraph.dataset.lineId === removed.lineId)) return day;
  const element = new DOMParser().parseFromString(removed.html, "text/html").body.firstElementChild;
  if (!element) return day;
  const children = Array.from(doc.body.children);
  const position = Math.min(Math.max(removed.index, 0), children.length);
  doc.body.insertBefore(doc.importNode(element, true), children[position] ?? null);
  const html = doc.body.innerHTML;
  const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
  if (removed.struck) struck.add(removed.lineId); else struck.delete(removed.lineId);
  const lineTimestamps = { ...day.lineTimestamps };
  if (removed.addedAt || removed.checkedAt) {
    lineTimestamps[removed.lineId] = {
      addedAt: removed.addedAt ?? new Date().toISOString(),
      ...(removed.checkedAt ? { checkedAt: removed.checkedAt } : {}),
    };
  }
  const carryCount = { ...day.carryCount };
  if (removed.carryCount !== undefined) carryCount[removed.lineId] = removed.carryCount;
  else delete carryCount[removed.lineId];
  return {
    ...day,
    html,
    plainText: extractLinesFromHtml(html).map(line => line.text).join("\n"),
    nodes: undefined,
    sources: removed.source ? { ...day.sources, [removed.lineId]: removed.source } : day.sources,
    lineTimestamps,
    carryCount: Object.keys(carryCount).length ? carryCount : undefined,
    struckLineIds: [...struck],
    resolved: removed.resolved && !day.resolved?.some(item => item.lineId === removed.lineId)
      ? [...(day.resolved ?? []), removed.resolved]
      : day.resolved,
  };
}

export function sourcePath(source: DaySlipSource): string {
  if (source.type === "task" && source.completeTask) return buildSearchHref("task", source);
  if (source.type === "case") return `/mywork?tab=cases&caseItemId=${encodeURIComponent(source.id)}&highlight=${encodeURIComponent(source.id)}`;
  const base = { task: "/tasks", note: "/notes", decision: "/decisions" }[source.type];
  return `${base}${base.includes("?") ? "&" : "?"}highlight=${encodeURIComponent(source.id)}`;
}

/** Same source and destination always use the same primary key, including retries after a lost response. */
/**
 * Export primary keys are scoped to account, tenant, day, line and destination. The tenant
 * belongs in the key: the same line on the same day in two offices is two different records,
 * and without it the second office would find and reuse the first office's task.
 */
export async function exportId(userId: string, tenantId: string, dayKey: string, lineId: string, target: string): Promise<string> {
  return derivedExportId("dayslip-v4", [userId, tenantId, dayKey, lineId, target]);
}

/** Keys derived before tenant separation; only used to find an already committed target, never to create one. */
export async function legacyExportId(userId: string, dayKey: string, lineId: string, target: string): Promise<string> {
  return derivedExportId("dayslip-v3", [userId, dayKey, lineId, target]);
}

async function derivedExportId(version: string, parts: string[]): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([version, ...parts]))));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes.slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Saving a working day is not the same as explicitly completing it. */
export function completedArchiveDays(store: DaySlipStore, today: string): string[] {
  return Object.keys(store).filter((key) => key <= today && typeof store[key].completedAt === "string"
    && Number.isFinite(Date.parse(store[key].completedAt!))).sort((a, b) => b.localeCompare(a));
}
