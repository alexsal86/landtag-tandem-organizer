import { extractLinesFromHtml, type DaySlipDayData, type DaySlipSource, type ResolvedItem } from "./dayslipTypes";
import { normalizeDaySlipDay } from "./daySlipDocument";

/**
 * Zeilenweise Zusammenführung zweier Tageszettel nach einem Revisionskonflikt.
 *
 * Grundlage ist allein die stabile `data-line-id`, die jede Zeile im HTML trägt. Der
 * Serverstand gibt die Reihenfolge vor (er ist der Stand, den das andere Gerät gesehen
 * hat); Zeilen, die nur lokal existieren, werden an ihrer lokalen Position eingefügt.
 * Ändern beide Seiten dieselbe Zeile, bleibt der lokale Text an der Zeile stehen – er
 * ist das, was die Person gerade vor sich hat – und der fremde Text wird als eigene
 * Zeile daneben erhalten (`data-merge-copy`), statt still zu verschwinden.
 *
 * `nodes` wird verworfen: Nach dem Zusammenführen ist das HTML die Wahrheit, und der
 * Editor baut seinen Zustand daraus neu auf.
 */
export interface DaySlipMergeStats {
  /** Zeilen, die nur auf einer Seite standen und übernommen wurden. */
  added: number;
  /** Zeilen mit gleicher ID und unterschiedlichem Text; der fremde Text steht als Kopie daneben. */
  conflicts: number;
}

const BLOCK_ID = "data-line-id";
const MERGE_COPY = "data-merge-copy";

const blockId = (node: Element) => node.getAttribute(BLOCK_ID) ?? "";
const blockText = (node: Element) => (node.textContent ?? "").replace(/\s+/g, " ").trim();

function parseBlocks(html: string): HTMLElement[] {
  if (!html.trim()) return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  return Array.from(doc.body.children) as HTMLElement[];
}

function conflictCopy(text: string): HTMLElement {
  const node = document.createElement("p");
  node.setAttribute(BLOCK_ID, crypto.randomUUID());
  node.setAttribute(MERGE_COPY, "1");
  node.textContent = text;
  return node;
}

/**
 * Attributes carry state that is not part of the text: checked lines, the link to a task,
 * note, case or decision. A locally checked line must not become unchecked because the
 * other device wrote the same line earlier.
 */
const CARRIED_ATTRIBUTES = ["data-done", "data-source-type", "data-source-id", "data-source-label", "data-complete-task", "data-reminder-day", "data-reminder-text"];

function mergeBlockAttributes(target: HTMLElement, local: HTMLElement) {
  for (const name of CARRIED_ATTRIBUTES) {
    const value = local.getAttribute(name);
    if (value === null) continue;
    if (name === "data-done") {
      if (value === "true") target.setAttribute(name, "true");
      continue;
    }
    if (!target.hasAttribute(name)) target.setAttribute(name, value);
  }
}

function mergeById<T>(remote: Record<string, T> | undefined, local: Record<string, T> | undefined) {
  return { ...(remote ?? {}), ...(local ?? {}) };
}

function mergeResolved(remote: ResolvedItem[] | undefined, local: ResolvedItem[] | undefined): ResolvedItem[] | undefined {
  if (!remote?.length && !local?.length) return undefined;
  const byLine = new Map<string, ResolvedItem>();
  for (const item of remote ?? []) byLine.set(item.lineId, item);
  for (const item of local ?? []) byLine.set(item.lineId, item);
  return [...byLine.values()];
}

const union = (remote: string[] | undefined, local: string[] | undefined) => {
  const ids = [...new Set([...(remote ?? []), ...(local ?? [])])];
  return ids.length ? ids : undefined;
};

const once = (remote: boolean | undefined, local: boolean | undefined) => (remote || local ? true : undefined);

export function mergeDaySlips(
  local: DaySlipDayData,
  remote: DaySlipDayData,
): { day: DaySlipDayData; stats: DaySlipMergeStats } {
  const merged = parseBlocks(remote.html).map(node => node.cloneNode(true) as HTMLElement);
  const remoteById = new Map<string, HTMLElement>();
  merged.forEach(node => {
    const id = blockId(node);
    if (id && !remoteById.has(id)) remoteById.set(id, node);
  });

  let cursor = -1;
  let added = 0;
  let conflicts = 0;

  for (const block of parseBlocks(local.html)) {
    const id = blockId(block);
    const twin = id ? remoteById.get(id) : undefined;
    if (twin) {
      const at = merged.indexOf(twin);
      if (blockText(twin) === blockText(block)) {
        mergeBlockAttributes(twin, block);
        cursor = at;
        continue;
      }
      // Beide Seiten haben dieselbe Zeile geändert: lokal bleibt an der Zeile,
      // der fremde Text geht als eigene Zeile daneben nicht verloren.
      const remoteText = blockText(twin);
      twin.replaceChildren(...Array.from(block.childNodes, child => child.cloneNode(true)));
      mergeBlockAttributes(twin, block);
      merged.splice(at + 1, 0, conflictCopy(remoteText));
      conflicts += 1;
      cursor = at + 1;
      continue;
    }
    merged.splice(cursor + 1, 0, block.cloneNode(true) as HTMLElement);
    cursor += 1;
    added += 1;
  }

  const html = merged.map(node => node.outerHTML).join("");
  const lineIds = new Set(extractLinesFromHtml(html).map(line => line.id));
  const sources = Object.fromEntries(
    Object.entries(mergeById<DaySlipSource>(remote.sources, local.sources)).filter(([id]) => lineIds.has(id)),
  );
  const lineTimestamps = mergeById(remote.lineTimestamps, local.lineTimestamps);
  const resolved = mergeResolved(remote.resolved, local.resolved);
  const struckLineIds = union(remote.struckLineIds, local.struckLineIds);
  const struckLines = union(remote.struckLines, local.struckLines);
  const carriedTo = mergeById(remote.carriedTo, local.carriedTo);
  const deadlineLineMap = mergeById(remote.deadlineLineMap, local.deadlineLineMap);
  const linkSyncedDone = union(remote.linkSyncedDone, local.linkSyncedDone);

  const day: DaySlipDayData = {
    ...remote,
    ...local,
    html,
    plainText: extractLinesFromHtml(html).map(line => line.text).join("\n"),
    nodes: undefined,
    sources,
    lineTimestamps: Object.keys(lineTimestamps).length ? lineTimestamps : undefined,
    resolved,
    struckLineIds,
    struckLines: struckLines ?? remote.struckLines ?? local.struckLines,
    carriedTo: Object.keys(carriedTo).length ? carriedTo : undefined,
    deadlineLineMap: Object.keys(deadlineLineMap).length ? deadlineLineMap : undefined,
    linkSyncedDone,
    dayMood: local.dayMood ?? remote.dayMood,
    completedAt: local.completedAt ?? remote.completedAt,
    dayTemplateInjected: once(remote.dayTemplateInjected, local.dayTemplateInjected),
    weekPlanInjected: once(remote.weekPlanInjected, local.weekPlanInjected),
    recurringInjected: once(remote.recurringInjected, local.recurringInjected),
    deadlinesInjected: once(remote.deadlinesInjected, local.deadlinesInjected),
  };

  // Nach dem Zusammenführen gilt wieder genau ein Dokumentmodell: HTML als Inhalt,
  // `struckLineIds` als Erledigt-Zustand, abgeleiteter Klartext und kein Editor-Cache.
  return { day: normalizeDaySlipDay(day) ?? day, stats: { added, conflicts } };
}
