import { parseDaySlipLine } from "./daySlipShorthand";
import {
  extractLinesFromHtml,
  isDayKey,
  type DaySlipLineEntry,
  type DaySlipSource,
  type DaySlipStore,
  type ResolvedItem,
} from "./dayslipTypes";

/** Die vier Gruppen offener Einträge, die der Tagesabschluss unterscheidet. */
export type DaySlipCloseSection = "deadlines" | "promises" | "tasks" | "unassigned";

export type DaySlipCloseLine = DaySlipLineEntry & {
  section: DaySlipCloseSection;
  /** Person, der die Zeile zugesagt ist (nur bei Zusagen). */
  assignee?: string;
  /** Fälligkeit aus Kürzel oder Aufgabenentwurf. */
  due?: string;
  source?: DaySlipSource;
};

/** Ein offener Punkt oder eine fällige Wiedervorlage aus einem früheren Tag. */
export type DaySlipCloseEarlierItem = DaySlipLineEntry & {
  dayKey: string;
  snoozeUntil?: string;
  /** Grund der Wiedervorlage, falls beim Vertagen notiert. */
  note?: string;
  source?: DaySlipSource;
};

export type DaySlipCloseOverview = {
  deadlines: DaySlipCloseLine[];
  promises: DaySlipCloseLine[];
  tasks: DaySlipCloseLine[];
  unassigned: DaySlipCloseLine[];
  /** Heutige Wiedervorlagen (bereits zugeordnet, aber noch nicht fällig oder heute fällig). */
  followUps: DaySlipLineEntry[];
  /** Zugeordnete Notizen/Aufgaben/Entscheidungen und Archiviertes bleiben sichtbar. */
  assigned: DaySlipLineEntry[];
  archived: DaySlipLineEntry[];
  /** Anzahl der noch nicht zugeordneten Zeilen; nur sie blockieren den Abschluss. */
  openToday: number;
  /** Fällige Wiedervorlagen aus Vortagen, die noch nicht übernommen wurden. */
  earlierFollowUps: DaySlipCloseEarlierItem[];
  /** Offene, unabgeschlossene Punkte aus Vortagen, die noch nicht übernommen wurden. */
  earlierOpen: DaySlipCloseEarlierItem[];
  /** true, wenn vor dem Abschluss eine ausdrückliche Entscheidung nötig ist. */
  requiresAcknowledgement: boolean;
};

type ClassifyInput = {
  text: string;
  todayKey: string;
  source?: DaySlipSource;
  resolution?: ResolvedItem;
  users: { id: string; name: string }[];
  userId: string;
};

/**
 * Ordnet eine offene Zeile genau einer Gruppe zu: Fristen vor Zusagen vor Aufgaben vor
 * Unzugeordnetem. Eine Frist ist eine für heute hinterlegte Erinnerung oder eine heute
 * fällige Aufgabe; eine Zusage ist einer anderen Person versprochen.
 */
export function classifyCloseLine({ text, todayKey, source, resolution, users, userId }: ClassifyInput): {
  section: DaySlipCloseSection;
  assignee?: string;
  due?: string;
} {
  const parsed = parseDaySlipLine(resolution?.text ?? text, { todayKey, users });
  const assigneeId = resolution?.taskOptions?.assignedTo ?? parsed.person?.id;
  const assignee = assigneeId && assigneeId !== userId
    ? users.find(person => person.id === assigneeId)?.name ?? parsed.person?.name
    : undefined;
  const due = resolution?.taskOptions?.dueDate ?? parsed.dueDate;
  if (source?.reminderDay === todayKey || (due !== undefined && due <= todayKey)) {
    return { section: "deadlines", ...(assignee ? { assignee } : {}), ...(due ? { due } : {}) };
  }
  if (assignee) return { section: "promises", assignee, ...(due ? { due } : {}) };
  if (resolution?.target === "task" || source?.type === "task") return { section: "tasks", ...(due ? { due } : {}) };
  return { section: "unassigned", ...(due ? { due } : {}) };
}

/** Teilt die Triage-Zeilen des Tages in die Abschlussgruppen und die bereits Entschiedenen. */
export function groupCloseLines(
  entries: DaySlipLineEntry[],
  options: {
    todayKey: string;
    sources?: Record<string, DaySlipSource>;
    resolutions: ResolvedItem[];
    users: { id: string; name: string }[];
    userId: string;
  },
): Omit<DaySlipCloseOverview, "earlierFollowUps" | "earlierOpen" | "requiresAcknowledgement"> {
  const result: Omit<DaySlipCloseOverview, "earlierFollowUps" | "earlierOpen" | "requiresAcknowledgement"> = {
    deadlines: [],
    promises: [],
    tasks: [],
    unassigned: [],
    followUps: [],
    assigned: [],
    archived: [],
    openToday: 0,
  };
  for (const entry of entries) {
    const resolution = options.resolutions.find(item => item.lineId === entry.id);
    if (resolution?.target === "snoozed") { result.followUps.push(entry); continue; }
    if (resolution?.target === "archived") { result.archived.push(entry); continue; }
    // Notizen und Entscheidungen sind entschieden; Aufgaben und Zusagen bleiben sichtbar,
    // weil sie erst beim Abschluss entstehen und bis dahin offene Verpflichtungen sind.
    if (resolution && resolution.target !== "task") { result.assigned.push(entry); continue; }
    if (!resolution) result.openToday += 1;
    const source = options.sources?.[entry.id];
    const classified = classifyCloseLine({
      text: entry.text,
      todayKey: options.todayKey,
      source,
      ...(resolution ? { resolution } : {}),
      users: options.users,
      userId: options.userId,
    });
    result[classified.section].push({
      ...entry,
      text: resolution?.text ?? entry.text,
      section: classified.section,
      ...(classified.assignee ? { assignee: classified.assignee } : {}),
      ...(classified.due ? { due: classified.due } : {}),
      ...(source ? { source } : {}),
    });
  }
  return result;
}

/**
 * Fällige Wiedervorlagen aus allen Tagen bis heute, die noch nicht übernommen wurden.
 * Eine Wiedervorlage ohne Datum gilt sofort; übernommene Zeilen tragen `carriedTo`.
 */
export function collectDueFollowUps(store: DaySlipStore, todayKey: string): DaySlipCloseEarlierItem[] {
  const items: DaySlipCloseEarlierItem[] = [];
  for (const dayKey of Object.keys(store).filter(key => isDayKey(key) && key <= todayKey).sort()) {
    const day = store[dayKey];
    for (const resolution of day.resolved ?? []) {
      if (resolution.target !== "snoozed") continue;
      if (resolution.snoozeUntil && resolution.snoozeUntil > todayKey) continue;
      if (day.carriedTo?.[resolution.lineId]) continue;
      items.push({
        id: resolution.lineId,
        text: resolution.text,
        dayKey,
        ...(resolution.snoozeUntil ? { snoozeUntil: resolution.snoozeUntil } : {}),
        ...(resolution.snoozeNote ? { note: resolution.snoozeNote } : {}),
        ...(day.sources?.[resolution.lineId] ? { source: day.sources[resolution.lineId] } : {}),
      });
    }
  }
  return items.sort((a, b) => (a.snoozeUntil ?? "").localeCompare(b.snoozeUntil ?? "") || b.dayKey.localeCompare(a.dayKey));
}

/** Offene, noch nicht übernommene Punkte aus Tagen vor heute, neueste zuerst. */
export function collectEarlierOpenPoints(store: DaySlipStore, todayKey: string): DaySlipCloseEarlierItem[] {
  const items: DaySlipCloseEarlierItem[] = [];
  for (const dayKey of Object.keys(store).filter(key => isDayKey(key) && key < todayKey).sort().reverse()) {
    const day = store[dayKey];
    const struck = new Set(day.struckLineIds ?? day.struckLines ?? []);
    const resolved = new Set((day.resolved ?? []).map(item => item.lineId));
    for (const line of extractLinesFromHtml(day.html)) {
      if (day.carriedTo?.[line.id] || struck.has(line.id) || resolved.has(line.id)) continue;
      items.push({ ...line, dayKey, ...(day.sources?.[line.id] ? { source: day.sources[line.id] } : {}) });
    }
  }
  return items;
}

export function buildDaySlipCloseOverview(input: {
  store: DaySlipStore;
  todayKey: string;
  /** Alle Triage-Zeilen des Tages, offene wie bereits zugeordnete. */
  entries: DaySlipLineEntry[];
  sources?: Record<string, DaySlipSource>;
  resolutions: ResolvedItem[];
  users: { id: string; name: string }[];
  userId: string;
}): DaySlipCloseOverview {
  const grouped = groupCloseLines(input.entries, {
    todayKey: input.todayKey,
    sources: input.sources,
    resolutions: input.resolutions,
    users: input.users,
    userId: input.userId,
  });
  const earlierFollowUps = collectDueFollowUps(input.store, input.todayKey);
  const earlierOpen = collectEarlierOpenPoints(input.store, input.todayKey);
  return {
    ...grouped,
    earlierFollowUps,
    earlierOpen,
    requiresAcknowledgement: earlierFollowUps.length > 0 || earlierOpen.length > 0,
  };
}

export const CLOSE_SECTION_LABELS: Record<DaySlipCloseSection, string> = {
  deadlines: "Fristen heute",
  promises: "Zusagen an andere",
  tasks: "Offene Aufgaben",
  unassigned: "Unzugeordnete Einträge",
};
