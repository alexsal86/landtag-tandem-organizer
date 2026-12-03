import { readSourceFromDataset, writeSourceToDataset } from "@/components/lexical/DaySlipLineNode";
import { extractLinesFromHtml, type DaySlipDayData, type DaySlipSource, type ResolvedItem } from "./dayslipTypes";
import { normalizeDaySlipDay } from "./daySlipDocument";

/**
 * Dreiseitige Zusammenführung zweier Tageszettel nach einem Revisionskonflikt.
 *
 * Grundlage ist die stabile `data-line-id`. `base` ist der Stand, auf dem die
 * ungespeicherte lokale Änderung aufsetzt; `local` und `remote` sind die beiden
 * daraus abgeleiteten Fassungen. Nur so lässt sich eine echte Löschung von einer
 * veralteten Zeile unterscheiden:
 *
 * - Löschungen gelten, solange die andere Seite die Zeile nicht verändert hat.
 *   Eine veränderte Zeile wird nie stillschweigend gelöscht und eine gelöschte
 *   Zeile nie stillschweigend wiederhergestellt.
 * - Formatierung ist Teil des Zeileninhalts. Hat nur eine Seite sie geändert,
 *   gilt diese Seite; haben beide sie unterschiedlich geändert, bleiben beide
 *   Fassungen erhalten.
 * - Die Reihenfolge wird aus den relativen Positionen aller drei Stände
 *   abgeleitet. Änderungen einer Seite gelten; ändern beide die Reihenfolge
 *   unterschiedlich, gewinnt die lokale Sicht, ohne Zeilen zu verlieren.
 * - Erledigt-Zustand, automatisch gesetzte Haken, Wiedereröffnung des Tages,
 *   Stimmung, Quellen, Auflösungen, Übernahme-/Fristzuordnungen und Zeitstempel
 *   werden je Zeile bzw. je Feld dreiseitig zusammengeführt.
 *
 * `nodes` wird verworfen: Nach dem Zusammenführen ist das HTML die Wahrheit, und
 * der Editor baut seinen Zustand daraus neu auf.
 */
export interface DaySlipMergeStats {
  /** Zeilen, die lokal neu entstanden und übernommen wurden. */
  added: number;
  /** Zeilen mit gleicher ID und unterschiedlichem Inhalt; die fremde Fassung steht als Kopie daneben. */
  conflicts: number;
}

const BLOCK_ID = "data-line-id";
const MERGE_COPY = "data-merge-copy";

/** Attribute, die Status oder Verknüpfung tragen und getrennt zusammengeführt werden. */
const STATE_ATTRIBUTES = new Set([
  "data-done",
  MERGE_COPY,
  "data-source-type",
  "data-source-id",
  "data-source-label",
  "data-complete-task",
  "data-reminder-day",
  "data-reminder-text",
  "data-linked-task-id",
]);

const blockId = (node: Element) => node.getAttribute(BLOCK_ID) ?? "";

function parseBlocks(html: string): HTMLElement[] {
  if (!html.trim()) return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  return Array.from(doc.body.children) as HTMLElement[];
}

/** Attributreihenfolge und Statusattribute dürfen keinen Scheinkonflikt erzeugen. */
function canonicalNode(node: Element): string {
  const clone = node.cloneNode(true) as HTMLElement;
  const walk = (element: Element, topLevel: boolean) => {
    if (topLevel) {
      for (const name of STATE_ATTRIBUTES) element.removeAttribute(name);
    }
    const attributes = Array.from(element.attributes)
      .map(attribute => [attribute.name, attribute.value] as const)
      .sort(([left], [right]) => left.localeCompare(right));
    for (const [name] of attributes) element.removeAttribute(name);
    for (const [name, value] of attributes) element.setAttribute(name, value);
    for (const child of Array.from(element.children)) walk(child, false);
  };
  walk(clone, true);
  return clone.outerHTML;
}

type SideLine = {
  key: string;
  /** Stabile Zeilen-ID; bei doppelten IDs bewusst leer, damit Metadaten nicht doppelt greifen. */
  id: string | null;
  node: HTMLElement;
  signature: string;
};

type Side = {
  lines: SideLine[];
  order: Map<string, number>;
  ids: Set<string>;
};

function buildSide(day: DaySlipDayData | null): Side {
  const lines: SideLine[] = [];
  const ids = new Set<string>();
  const seen = new Map<string, number>();
  for (const node of parseBlocks(day?.html ?? "")) {
    const rawId = blockId(node);
    const signature = canonicalNode(node);
    const base = rawId ? `id:${rawId}` : `node:${signature}`;
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    const key = occurrence ? `${base}#${occurrence}` : base;
    const id = rawId && occurrence === 0 ? rawId : null;
    if (id) ids.add(id);
    lines.push({ key, id, node, signature });
  }
  return { lines, order: new Map(lines.map((line, index) => [line.key, index])), ids };
}

const hasOwn = (value: object | undefined, key: string): boolean =>
  Boolean(value && Object.prototype.hasOwnProperty.call(value, key));

function stableValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableValue).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableValue(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}

const sameValue = (left: unknown, right: unknown) => stableValue(left) === stableValue(right);

/**
 * Ein Eintrag aus drei Ständen. Ist die lokale Seite unverändert, gilt die
 * Serveränderung; hat nur der Server gelöscht, gilt die lokale Löschung. Wenn
 * beide Seiten etwas anderes getan haben, bleibt die lokale Sicht maßgeblich,
 * damit eine bewusste lokale Aktion nicht durch einen älteren Stand zurückkommt.
 */
function mergeEntry<T>(
  base: Record<string, T> | undefined,
  local: Record<string, T> | undefined,
  remote: Record<string, T> | undefined,
  key: string,
): T | undefined {
  const inBase = hasOwn(base, key);
  const inLocal = hasOwn(local, key);
  const inRemote = hasOwn(remote, key);
  const baseValue = base?.[key];
  const localValue = local?.[key];
  const remoteValue = remote?.[key];
  if (inBase) {
    if (inLocal && inRemote) return sameValue(localValue, baseValue) ? remoteValue : localValue;
    if (inLocal) return sameValue(localValue, baseValue) ? undefined : localValue;
    if (inRemote) return sameValue(remoteValue, baseValue) ? undefined : remoteValue;
    return undefined;
  }
  if (inLocal) return localValue;
  if (inRemote) return remoteValue;
  return undefined;
}

function mergeRecord<T>(
  base: Record<string, T> | undefined,
  local: Record<string, T> | undefined,
  remote: Record<string, T> | undefined,
  keep: (key: string) => boolean,
): Record<string, T> | undefined {
  const keys = new Set([
    ...Object.keys(base ?? {}),
    ...Object.keys(local ?? {}),
    ...Object.keys(remote ?? {}),
  ]);
  const merged: Record<string, T> = {};
  for (const key of keys) {
    if (!keep(key)) continue;
    const value = mergeEntry(base, local, remote, key);
    if (value !== undefined) merged[key] = value;
  }
  return Object.keys(merged).length ? merged : undefined;
}

/** Verknüpfungen können auch nur im HTML stehen; die Zeile selbst hat Vorrang. */
function collectSources(day: DaySlipDayData | null): Record<string, DaySlipSource> {
  const sources: Record<string, DaySlipSource> = { ...(day?.sources ?? {}) };
  for (const node of parseBlocks(day?.html ?? "")) {
    const id = blockId(node);
    if (!id) continue;
    const own = readSourceFromDataset((node as HTMLElement).dataset);
    if (own) sources[id] = own;
  }
  return sources;
}

function collectStruck(day: DaySlipDayData | null): Set<string> {
  const struck = new Set<string>([...(day?.struckLineIds ?? []), ...(day?.struckLines ?? [])]);
  // Ältere/rohe Stände tragen den Haken nur als HTML-Attribut; er zählt wie der
  // gespeicherte Erledigt-Zustand und darf beim Zusammenführen nicht verloren gehen.
  for (const node of parseBlocks(day?.html ?? "")) {
    if (node.getAttribute("data-done") === "true" && blockId(node)) struck.add(blockId(node));
  }
  return struck;
}

const collectAutoDone = (day: DaySlipDayData | null) => new Set<string>(day?.linkSyncedDone ?? []);

function mergeResolved(
  base: DaySlipDayData | null,
  local: DaySlipDayData,
  remote: DaySlipDayData,
  keep: (id: string) => boolean,
): ResolvedItem[] | undefined {
  const toMap = (day: DaySlipDayData | null) =>
    Object.fromEntries((day?.resolved ?? []).map(item => [item.lineId, item]));
  const merged = mergeRecord(toMap(base), toMap(local), toMap(remote), keep);
  return merged && Object.keys(merged).length ? Object.values(merged) : undefined;
}

function mergeTimestamps(
  base: DaySlipDayData | null,
  local: DaySlipDayData,
  remote: DaySlipDayData,
  keep: (id: string) => boolean,
  done: Set<string>,
): DaySlipDayData["lineTimestamps"] | undefined {
  const ids = new Set([
    ...Object.keys(base?.lineTimestamps ?? {}),
    ...Object.keys(local.lineTimestamps ?? {}),
    ...Object.keys(remote.lineTimestamps ?? {}),
  ]);
  const merged: NonNullable<DaySlipDayData["lineTimestamps"]> = {};
  for (const id of ids) {
    if (!keep(id)) continue;
    const baseStamp = base?.lineTimestamps?.[id];
    const localStamp = local.lineTimestamps?.[id];
    const remoteStamp = remote.lineTimestamps?.[id];
    const addedAt = [baseStamp?.addedAt, localStamp?.addedAt, remoteStamp?.addedAt]
      .filter((value): value is string => Boolean(value))
      .sort()[0];
    if (!addedAt) continue;
    const checkedAt = done.has(id)
      ? [baseStamp?.checkedAt, localStamp?.checkedAt, remoteStamp?.checkedAt]
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1)
      : undefined;
    merged[id] = checkedAt ? { addedAt, checkedAt } : { addedAt };
  }
  return Object.keys(merged).length ? merged : undefined;
}

/**
 * Relative Reihenfolge zweier überlebender Zeilen. Eine Seite, deren Reihenfolge
 * dem Ausgangsstand entspricht, hat nur zugesehen; die andere Seite bewegt.
 * Haben beide unterschiedlich bewegt, bleibt die lokale Sicht maßgeblich.
 */
function preferBefore(
  left: string,
  right: string,
  base: Side | null,
  local: Side,
  remote: Side,
): boolean | undefined {
  const localBoth = local.order.has(left) && local.order.has(right);
  const remoteBoth = remote.order.has(left) && remote.order.has(right);
  const baseBoth = Boolean(base && base.order.has(left) && base.order.has(right));
  const localBefore = localBoth && local.order.get(left)! < local.order.get(right)!;
  const remoteBefore = remoteBoth && remote.order.get(left)! < remote.order.get(right)!;
  if (localBoth && remoteBoth) {
    if (localBefore === remoteBefore) return localBefore;
    if (baseBoth) {
      const baseBefore = base!.order.get(left)! < base!.order.get(right)!;
      if (localBefore === baseBefore) return remoteBefore;
      if (remoteBefore === baseBefore) return localBefore;
    }
    return localBefore;
  }
  if (localBoth) return localBefore;
  if (remoteBoth) return remoteBefore;
  return undefined;
}

/** Stabile Priorität beim Auflösen gleichrangiger Zeilen und von Zyklen. */
function orderPriority(key: string, local: Side, remote: Side): [number, number, number, string] {
  const inLocal = local.order.get(key);
  const inRemote = remote.order.get(key);
  if (inLocal !== undefined && inRemote !== undefined) return [0, Math.min(inLocal, inRemote), inLocal, key];
  if (inLocal !== undefined) return [1, inLocal, inLocal, key];
  if (inRemote !== undefined) return [2, inRemote, inRemote, key];
  return [3, 0, 0, key];
}

const comparePriority = (left: string, right: string, local: Side, remote: Side) => {
  const a = orderPriority(left, local, remote);
  const b = orderPriority(right, local, remote);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3].localeCompare(b[3]);
};

function mergeOrder(keys: string[], base: Side | null, local: Side, remote: Side): string[] {
  const remaining = new Set(keys);
  const outgoing = new Map<string, Set<string>>(keys.map(key => [key, new Set()]));
  const incoming = new Map<string, number>(keys.map(key => [key, 0]));
  for (let i = 0; i < keys.length; i += 1) {
    for (let j = i + 1; j < keys.length; j += 1) {
      const left = keys[i];
      const right = keys[j];
      const before = preferBefore(left, right, base, local, remote);
      if (before === undefined) continue;
      const [from, to] = before ? [left, right] : [right, left];
      if (outgoing.get(from)!.has(to)) continue;
      outgoing.get(from)!.add(to);
      incoming.set(to, incoming.get(to)! + 1);
    }
  }

  const merged: string[] = [];
  const emitted = new Set<string>();
  while (remaining.size) {
    const ready = [...remaining].filter(key => incoming.get(key) === 0);
    // Ein Zyklus kann nur entstehen, wenn beide Seiten mehrere Zeilen gegensätzlich
    // bewegt haben. Dann entscheidet die lokale Reihenfolge; keine Zeile geht verloren.
    const next = ready.length
      ? ready.sort((left, right) => comparePriority(left, right, local, remote))[0]
      : [...remaining].sort((left, right) => comparePriority(left, right, local, remote))[0];
    remaining.delete(next);
    emitted.add(next);
    merged.push(next);
    for (const target of outgoing.get(next)!) {
      incoming.set(target, Math.max(0, incoming.get(target)! - 1));
    }
  }
  return merged.filter(key => emitted.has(key));
}

function conflictCopy(node: HTMLElement): HTMLElement {
  const copy = node.cloneNode(true) as HTMLElement;
  delete copy.dataset.done;
  if (blockId(copy)) {
    copy.setAttribute(BLOCK_ID, crypto.randomUUID());
    writeSourceToDataset(copy.dataset, undefined);
    copy.setAttribute(MERGE_COPY, "1");
  } else {
    copy.setAttribute(MERGE_COPY, "1");
  }
  return copy;
}

function mergeWithBase(
  base: DaySlipDayData | null,
  local: DaySlipDayData,
  remote: DaySlipDayData,
): { day: DaySlipDayData; stats: DaySlipMergeStats } {
  const baseSide = base ? buildSide(base) : null;
  const localSide = buildSide(local);
  const remoteSide = buildSide(remote);
  const baseByKey = new Map((baseSide?.lines ?? []).map(line => [line.key, line]));
  const localByKey = new Map(localSide.lines.map(line => [line.key, line]));
  const remoteByKey = new Map(remoteSide.lines.map(line => [line.key, line]));

  const baseSources = collectSources(base);
  const localSources = collectSources(local);
  const remoteSources = collectSources(remote);
  const mergedSources = mergeRecord(baseSources, localSources, remoteSources, () => true) ?? {};

  type Chosen = { line: SideLine; copies: HTMLElement[] };
  const chosen = new Map<string, Chosen>();
  let added = 0;
  let conflicts = 0;

  const allKeys = new Set([
    ...(baseSide?.lines ?? []).map(line => line.key),
    ...localSide.lines.map(line => line.key),
    ...remoteSide.lines.map(line => line.key),
  ]);

  for (const key of allKeys) {
    const baseLine = baseByKey.get(key);
    const localLine = localByKey.get(key);
    const remoteLine = remoteByKey.get(key);
    let line: SideLine | undefined;
    let copies: HTMLElement[] = [];

    if (baseLine) {
      if (localLine && remoteLine) {
        const localChanged = localLine.signature !== baseLine.signature;
        const remoteChanged = remoteLine.signature !== baseLine.signature;
        if (!localChanged) line = remoteLine;
        else if (!remoteChanged) line = localLine;
        else if (localLine.signature === remoteLine.signature) line = localLine;
        else {
          line = localLine;
          copies = [conflictCopy(remoteLine.node)];
          conflicts += 1;
        }
      } else if (localLine) {
        // Der Server hat gelöscht. Eine unveränderte lokale Zeile bleibt gelöscht,
        // eine lokale Bearbeitung wird nicht stillschweigend mitgelöscht.
        if (localLine.signature !== baseLine.signature) line = localLine;
      } else if (remoteLine) {
        // Lokal gelöscht. Nur eine unveränderte Serverzeile verschwindet mit;
        // eine fremde Bearbeitung bleibt erhalten und wird nicht "wiederhergestellt".
        if (remoteLine.signature !== baseLine.signature) line = remoteLine;
      }
    } else if (localLine && remoteLine) {
      if (localLine.signature === remoteLine.signature) line = localLine;
      else {
        line = localLine;
        copies = [conflictCopy(remoteLine.node)];
        conflicts += 1;
      }
    } else {
      line = localLine ?? remoteLine;
    }

    if (!line) continue;
    // Wie bisher zählt nur eine lokale Zeile, die nicht auch auf der Serverseite neu war.
    if (!baseLine && localLine && !remoteLine) added += 1;
    chosen.set(key, { line, copies });
  }

  const orderedKeys = mergeOrder([...chosen.keys()], baseSide, localSide, remoteSide);
  const finalIds = new Set(
    orderedKeys
      .map(key => chosen.get(key)?.line.id)
      .filter((id): id is string => Boolean(id)),
  );
  const keepId = (id: string) => finalIds.has(id);

  const baseStruck = collectStruck(base);
  const localStruck = collectStruck(local);
  const remoteStruck = collectStruck(remote);
  const baseIds = baseSide?.ids ?? new Set<string>();
  const done = new Set<string>();
  for (const id of finalIds) {
    const baseDone = baseStruck.has(id);
    const localDone = localStruck.has(id);
    const remoteDone = remoteStruck.has(id);
    const completed = base && baseIds.has(id)
      ? (localDone === baseDone ? remoteDone : localDone)
      : localDone || remoteDone;
    if (completed) done.add(id);
  }

  const baseAuto = collectAutoDone(base);
  const localAuto = collectAutoDone(local);
  const remoteAuto = collectAutoDone(remote);
  const autoDone: string[] = [];
  for (const id of finalIds) {
    if (!done.has(id)) continue;
    const inBase = baseAuto.has(id);
    const inLocal = localAuto.has(id);
    const inRemote = remoteAuto.has(id);
    const automatic = base && baseIds.has(id)
      ? (inLocal === inBase ? inRemote : inLocal)
      : (localByKey.has(`id:${id}`) ? inLocal : inRemote);
    if (automatic) autoDone.push(id);
  }

  const html = orderedKeys.map(key => {
    const entry = chosen.get(key)!;
    const node = entry.line.node.cloneNode(true) as HTMLElement;
    const id = entry.line.id;
    if (id) {
      writeSourceToDataset(node.dataset, mergedSources[id]);
      if (done.has(id)) node.dataset.done = "true";
      else delete node.dataset.done;
    }
    return node.outerHTML + entry.copies.map(copy => copy.outerHTML).join("");
  }).join("");

  const resolved = mergeResolved(base, local, remote, keepId);
  const lineTimestamps = mergeTimestamps(base, local, remote, keepId, done);
  const carriedTo = mergeRecord(base?.carriedTo, local.carriedTo, remote.carriedTo, keepId);
  // Das Alter einer Zeile gehört zum Inhalt: Eine Zusammenführung darf es weder
  // verlieren noch zurücksetzen. Deshalb gilt je Zeile der höchste bekannte Zähler,
  // auch wenn eine ältere Fassung ihn nicht mitschickt.
  const carryCount = (() => {
    const merged: Record<string, number> = {};
    const ids = new Set([
      ...Object.keys(base?.carryCount ?? {}),
      ...Object.keys(local.carryCount ?? {}),
      ...Object.keys(remote.carryCount ?? {}),
    ]);
    for (const id of ids) {
      if (!keepId(id)) continue;
      const value = Math.max(base?.carryCount?.[id] ?? 0, local.carryCount?.[id] ?? 0, remote.carryCount?.[id] ?? 0);
      if (value > 0) merged[id] = value;
    }
    return Object.keys(merged).length ? merged : undefined;
  })();
  const deadlineLineMap = mergeRecord(base?.deadlineLineMap, local.deadlineLineMap, remote.deadlineLineMap, keepId);
  const sources = Object.keys(mergedSources).length
    ? Object.fromEntries(Object.entries(mergedSources).filter(([id]) => keepId(id)))
    : {};

  const pick = <T>(baseValue: T | undefined, localValue: T | undefined, remoteValue: T | undefined): T | undefined =>
    (base ? (localValue === baseValue ? remoteValue : localValue) : localValue ?? remoteValue);
  const pickFlag = (baseValue: boolean | undefined, localValue: boolean | undefined, remoteValue: boolean | undefined) =>
    base ? (localValue === baseValue ? remoteValue : localValue) : (localValue || remoteValue ? true : undefined);

  const schemaVersion = Math.max(
    base?.schemaVersion ?? 0,
    local.schemaVersion ?? 0,
    remote.schemaVersion ?? 0,
  ) || undefined;

  const day: DaySlipDayData = {
    ...remote,
    ...local,
    schemaVersion,
    html,
    plainText: extractLinesFromHtml(html).map(line => line.text).join("\n"),
    nodes: undefined,
    sources: Object.keys(sources).length ? sources : undefined,
    lineTimestamps,
    resolved,
    struckLineIds: [...done],
    struckLines: undefined,
    linkSyncedDone: autoDone.length ? autoDone : undefined,
    carriedTo,
    carryCount,
    deadlineLineMap,
    dayMood: pick(base?.dayMood, local.dayMood, remote.dayMood),
    agePromptAnsweredAt: pick(base?.agePromptAnsweredAt, local.agePromptAnsweredAt, remote.agePromptAnsweredAt),
    completedAt: pick(base?.completedAt, local.completedAt, remote.completedAt),
    dayTemplateInjected: pickFlag(base?.dayTemplateInjected, local.dayTemplateInjected, remote.dayTemplateInjected),
    weekPlanInjected: pickFlag(base?.weekPlanInjected, local.weekPlanInjected, remote.weekPlanInjected),
    recurringInjected: pickFlag(base?.recurringInjected, local.recurringInjected, remote.recurringInjected),
    deadlinesInjected: pickFlag(base?.deadlinesInjected, local.deadlinesInjected, remote.deadlinesInjected),
  };

  // Nach dem Zusammenführen gilt wieder genau ein Dokumentmodell: HTML als Inhalt,
  // `struckLineIds` als Erledigt-Zustand, abgeleiteter Klartext und kein Editor-Cache.
  return { day: normalizeDaySlipDay(day) ?? day, stats: { added, conflicts } };
}

/**
 * Zusammenführung ohne bekannten Ausgangsstand. Sie bleibt als vorsichtige
 * Rückfallebene für alte Warteschlangeneinträge erhalten: Es wird nichts
 * gelöscht, weil ohne `base` eine Löschung nicht von einer neuen Zeile zu
 * unterscheiden wäre. Der reguläre Konfliktpfad übergibt immer `baseData`.
 */
export function mergeDaySlips(
  local: DaySlipDayData,
  remote: DaySlipDayData,
): { day: DaySlipDayData; stats: DaySlipMergeStats } {
  return mergeWithBase(null, local, remote);
}

/**
 * Reguläre dreiseitige Zusammenführung. `base` ist der persistierte Ausgangsstand
 * der ungespeicherten Änderung.
 */
export function mergeDaySlipsWithBase(
  base: DaySlipDayData | null,
  local: DaySlipDayData,
  remote: DaySlipDayData,
): { day: DaySlipDayData; stats: DaySlipMergeStats } {
  return mergeWithBase(base, local, remote);
}
