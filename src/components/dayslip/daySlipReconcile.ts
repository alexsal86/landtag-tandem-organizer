import { writeSourceToDataset } from "@/components/lexical/DaySlipLineNode";
import { extractLinesFromHtml, type DaySlipDayData, type DaySlipSource } from "./dayslipTypes";
import type { LinkedEntityStatus } from "./daySlipLinkStatus";

export type { LinkedEntityStatus };

/**
 * Zustandsabgleich zwischen Tageszettelzeilen und ihren verknüpften Aufgaben,
 * Notizen, Vorgängen und Entscheidungen.
 *
 * Der Abgleich ist die Rückfallebene zur Live-Synchronisation: Er läuft beim
 * Start, bei Fokus/Rückkehr ins Fenster, nach jedem Realtime-Ereignis und nach
 * einem erneuten Verbindungsaufbau – verpasste Ereignisse werden so nachgeholt.
 * Er arbeitet nur auf dem gespeicherten Tag und dem aktuellen Serverstand der
 * verknüpften Objekte, damit er ohne Editor und ohne Netz-Rennen prüfbar ist.
 */

export type LinkedEntityState = {
  type: DaySlipSource["type"];
  id: string;
  /** open = offen/wieder geöffnet, done = erledigt, deleted = gelöscht oder nicht mehr zugänglich. */
  state: LinkedEntityStatus;
  /** Aktueller „nächster Schritt" eines Vorgangs; `undefined`, wenn keiner bekannt ist. */
  nextActionLabel?: string | null;
  /** Kalendertag der aktuellen Frist (YYYY-MM-DD), `null` wenn keine Frist gesetzt ist. */
  dueDay?: string | null;
};

export type LinkedEntityStates = ReadonlyMap<string, LinkedEntityState>;

export const linkKey = (type: DaySlipSource["type"], id: string) => `${type}:${id}`;

/** Zeilen-IDs je Objekttyp, die auf dem Zettel verknüpft sind. */
export type LinkedIds = Record<DaySlipSource["type"], string[]>;

export function collectLinkedIds(days: Record<string, DaySlipDayData>): LinkedIds {
  const ids: LinkedIds = { task: [], note: [], case: [], decision: [] };
  const seen = new Set<string>();
  for (const day of Object.values(days)) {
    for (const source of Object.values(day.sources ?? {})) {
      const key = linkKey(source.type, source.id);
      if (seen.has(key)) continue;
      seen.add(key);
      ids[source.type].push(source.id);
    }
  }
  return ids;
}

export const countLinkedIds = (ids: LinkedIds) => ids.task.length + ids.note.length + ids.case.length + ids.decision.length;

export type DaySlipReconcileChanges = {
  /** Zeilen, die der Serverstand als erledigt meldet und die deshalb abgehakt wurden. */
  checked: string[];
  /** Zeilen, deren automatisches Häkchen zurückgenommen wurde, weil das Objekt wieder offen ist. */
  reopened: string[];
  /** Zeilen, deren Verknüpfung gelöst wurde, weil das Objekt gelöscht ist; der Text bleibt stehen. */
  unlinked: string[];
  /** Zeilen, deren „nächster Schritt" nicht mehr gilt und deshalb vom Vorgang gelöst wurden. */
  relabeled: string[];
  /** Erinnerungszeilen, die durch eine Friständerung oder Löschung nicht mehr zu diesem Tag gehören. */
  removed: string[];
};

export type DaySlipReconcileResult = {
  day: DaySlipDayData;
  changed: boolean;
  changes: DaySlipReconcileChanges;
};

const emptyChanges = (): DaySlipReconcileChanges => ({ checked: [], reopened: [], unlinked: [], relabeled: [], removed: [] });

/**
 * Gleicht einen Tag gegen den Serverstand ab.
 *
 * Regeln:
 * - erledigt → Zeile abhaken (auch wenn viele Realtime-Ereignisse verpasst wurden);
 * - wieder offen → nur ein automatisch gesetztes Häkchen zurücknehmen, ein von Hand
 *   gesetztes bleibt stehen;
 * - gelöscht → Verknüpfung lösen, der Zeilentext bleibt als eigener Eintrag erhalten;
 * - Friständerung oder Löschung einer Erinnerungszeile → die maschinell erzeugte Zeile
 *   wird entfernt, sobald sie nicht mehr auf ihren Tag gehört und unverändert ist;
 * - geänderter oder entfernter „nächster Schritt" → die Zeile wird vom Schritt gelöst,
 *   statt beim Abhaken einen fremden Schritt zu erledigen.
 */
export function reconcileDaySlip(day: DaySlipDayData, states: LinkedEntityStates, dayKey: string): DaySlipReconcileResult {
  const sources = { ...(day.sources ?? {}) };
  if (!Object.keys(sources).length) return { day, changed: false, changes: emptyChanges() };
  const changes = emptyChanges();
  const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
  const auto = new Set(day.linkSyncedDone ?? []);
  const resolved = new Set((day.resolved ?? []).map(item => item.lineId));
  const timestamps = { ...(day.lineTimestamps ?? {}) };
  const removedIds = new Set<string>();
  const doc = new DOMParser().parseFromString(day.html, "text/html");
  const lines = Array.from(doc.querySelectorAll<HTMLElement>("p[data-line-id]"));
  let changed = false;

  const removeLine = (lineId: string) => {
    lines.find(node => node.dataset.lineId === lineId)?.remove();
    delete sources[lineId];
    auto.delete(lineId);
    struck.delete(lineId);
    delete timestamps[lineId];
    removedIds.add(lineId);
    changes.removed.push(lineId);
    changed = true;
  };

  /** Eine unveränderte, noch nicht bearbeitete Erinnerungszeile ihres eigenen Tages. */
  const isOwnReminder = (lineId: string, source: DaySlipSource, text: string) =>
    source.reminderDay === dayKey && Boolean(source.reminderText) && source.reminderText === text
    && !struck.has(lineId) && !resolved.has(lineId);

  lines.forEach(line => {
    const lineId = line.dataset.lineId ?? "";
    const source = sources[lineId];
    if (!lineId || !source) return;
    const state = states.get(linkKey(source.type, source.id));
    if (!state) return;
    const text = (line.textContent ?? "").trim();

    if (state.state === "deleted") {
      if (isOwnReminder(lineId, source, text)) {
        removeLine(lineId);
        return;
      }
      delete sources[lineId];
      auto.delete(lineId);
      writeSourceToDataset(line.dataset, undefined);
      changes.unlinked.push(lineId);
      changed = true;
      return;
    }

    // Friständerung: Eine Erinnerungszeile für heute gehört nicht mehr hierher, wenn die
    // Frist inzwischen an einem anderen Tag liegt. Auf einen anderen Tag übernommene
    // Zeilen (Wiederaufnahme) bleiben unangetastet.
    if (source.reminderDay === dayKey && state.dueDay !== undefined && state.dueDay !== dayKey && isOwnReminder(lineId, source, text)) {
      removeLine(lineId);
      return;
    }

    // Der „nächste Schritt" eines Vorgangs hat sich geändert oder wurde geklärt: Die Zeile
    // bleibt mit dem Vorgang verknüpft, löst aber keinen fremden Schritt mehr aus.
    if (source.nextActionLabel !== undefined && state.nextActionLabel !== source.nextActionLabel) {
      const { nextActionLabel: _stale, ...withoutStep } = sources[lineId];
      sources[lineId] = withoutStep;
      writeSourceToDataset(line.dataset, withoutStep);
      changes.relabeled.push(lineId);
      changed = true;
    }

    const isStruck = struck.has(lineId);
    if (state.state === "done" && !isStruck) {
      struck.add(lineId);
      auto.add(lineId);
      line.dataset.done = "true";
      timestamps[lineId] = { ...(timestamps[lineId] ?? { addedAt: new Date().toISOString() }), checkedAt: timestamps[lineId]?.checkedAt ?? new Date().toISOString() };
      changes.checked.push(lineId);
      changed = true;
      return;
    }
    // Wiedereröffnet: nur zurücknehmen, was der Abgleich selbst abgehakt hat.
    if (state.state === "open" && isStruck && auto.has(lineId)) {
      struck.delete(lineId);
      auto.delete(lineId);
      line.dataset.done = "false";
      const stamp = timestamps[lineId];
      if (stamp) {
        const { checkedAt: _checkedOff, ...rest } = stamp;
        timestamps[lineId] = rest;
      }
      changes.reopened.push(lineId);
      changed = true;
    }
  });

  if (!changed) return { day, changed: false, changes };

  const html = doc.body.innerHTML;
  const keptSources = Object.fromEntries(Object.entries(sources).filter(([lineId]) => !removedIds.has(lineId)));
  const keptResolved = day.resolved?.filter(item => !removedIds.has(item.lineId));
  const keptCarried = day.carriedTo ? Object.fromEntries(Object.entries(day.carriedTo).filter(([lineId]) => !removedIds.has(lineId))) : undefined;
  const keptDeadlines = day.deadlineLineMap
    ? Object.fromEntries(Object.entries(day.deadlineLineMap).filter(([, lineId]) => !removedIds.has(lineId)))
    : undefined;

  return {
    changed: true,
    changes,
    day: {
      ...day,
      html,
      plainText: removedIds.size ? extractLinesFromHtml(html).map(line => line.text).join("\n") : day.plainText,
      nodes: undefined,
      sources: keptSources,
      struckLineIds: [...struck],
      struckLines: day.struckLines ? day.struckLines.filter(id => !removedIds.has(id)) : undefined,
      linkSyncedDone: auto.size ? [...auto] : undefined,
      lineTimestamps: Object.keys(timestamps).length ? timestamps : undefined,
      resolved: keptResolved?.length ? keptResolved : undefined,
      carriedTo: keptCarried && Object.keys(keptCarried).length ? keptCarried : undefined,
      deadlineLineMap: keptDeadlines && Object.keys(keptDeadlines).length ? keptDeadlines : undefined,
    },
  };
}
