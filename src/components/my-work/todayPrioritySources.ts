/**
 * Quellen-Registry für „Heute zuerst“.
 *
 * Jede Quelle deklariert an genau einer Stelle, unter welchen Voraussetzungen sie gilt
 * (Rolle/Ansicht), wie sie Doppeleinträge vermeidet, welche Zielart sie liefert und mit
 * welchem Label ein Ladefehler erscheint. Der Aggregator `useTodayPrioritySources` lädt
 * die Quellen in dieser Reihenfolge; `buildTodayPriorities` merged sie anschließend nach
 * den fachlichen Rangregeln. Eine neue Quelle ohne Eintrag hier fällt im Typcheck auf,
 * weil der Aggregator jede ID implementieren muss.
 */

export type TodayPrioritySourceScope =
  /** Immer sichtbar (eigene Aufgaben, Entscheidungen, Terminanfragen). */
  | "always"
  /** Nur in der Mitarbeiteransicht (Büro-Sicht). */
  | "office"
  /** Mitarbeiteransicht plus Rolle, die Urlaubsanträge freigeben kann. */
  | "approver"
  /** Nur Büroleitung bzw. Personen mit Büroleitung-Anspruch. */
  | "responsibility"
  /** Modulabhängig (Redaktion). */
  | "editorial";

/** Wie die Quelle verhindert, dass derselbe Vorgang doppelt erscheint. */
export type TodayPriorityDedupe =
  /** Über die verknüpfte Aufgabe (`task:<id>` bzw. `task_id`). */
  | "task"
  /** Über die Entscheidung – mehrere Fragen bleiben ein Eintrag. */
  | "decision"
  /** Über die eigene Vorgangs-/Dokument-ID der Quelle. */
  | "source"
  /** Keine Einträge, nur ein Ladefehler (z. B. Datum des nächsten Jour fixe). */
  | "none";

export type TodayPriorityTargetKind = "link" | "inline" | "request" | "mixed";

export interface TodayPrioritySource {
  id: string;
  /** Label im Hinweis „… konnten nicht vollständig geladen werden“. */
  label: string;
  scope: TodayPrioritySourceScope;
  dedupe: TodayPriorityDedupe;
  target: TodayPriorityTargetKind;
  /** Ladepfad – dokumentiert, welcher Hook die Quelle liefert. */
  loader: string;
}

export const TODAY_PRIORITY_SOURCES = [
  { id: "tasks", label: "Aufgaben", scope: "always", dedupe: "task", target: "mixed", loader: "useMyWorkTasksData" },
  { id: "decisions", label: "Entscheidungen", scope: "always", dedupe: "decision", target: "link", loader: "useTodayPriorityDecisions" },
  { id: "questionMentions", label: "Rückfragen in Entscheidungen", scope: "always", dedupe: "decision", target: "link", loader: "useTodayPriorityQuestionMentions" },
  { id: "briefings", label: "Briefings", scope: "office", dedupe: "task", target: "inline", loader: "usePendingBriefings" },
  { id: "appointmentChanges", label: "Terminänderungen", scope: "office", dedupe: "task", target: "link", loader: "useTodayPriorityAppointmentChanges" },
  { id: "jourFixePreparation", label: "Jour-fixe-Vorbereitung", scope: "office", dedupe: "task", target: "link", loader: "useTodayPriorityJourFixePreparation" },
  { id: "leaveActions", label: "Personal- und Urlaubsverwaltung", scope: "approver", dedupe: "source", target: "link", loader: "useTodayPriorityLeaveActions" },
  { id: "timeIssues", label: "Arbeitszeiterfassung", scope: "office", dedupe: "source", target: "link", loader: "useTodayPriorityTimeIssues" },
  { id: "debriefs", label: "Nachbereitungen", scope: "office", dedupe: "source", target: "mixed", loader: "useOfficeDebriefInbox" },
  { id: "deadlines", label: "Fristen", scope: "office", dedupe: "source", target: "mixed", loader: "useDashboardDeadlines" },
  { id: "planningSteps", label: "Veranstaltungs-Checklisten", scope: "office", dedupe: "task", target: "link", loader: "useTodayPriorityPlanningSteps" },
  { id: "cases", label: "Vorgänge", scope: "office", dedupe: "task", target: "link", loader: "useTodayPriorityCases" },
  { id: "clarifications", label: "Zuständigkeiten", scope: "responsibility", dedupe: "source", target: "link", loader: "useTodayPriorityClarifications" },
  { id: "publications", label: "Briefe und Pressemitteilungen", scope: "office", dedupe: "source", target: "link", loader: "useTodayPriorityPublications" },
  { id: "editorial", label: "Redaktion", scope: "editorial", dedupe: "source", target: "link", loader: "useTodayPriorityEditorial" },
  { id: "requests", label: "Terminanfragen", scope: "always", dedupe: "source", target: "request", loader: "useOpenAppointmentRequests" },
  { id: "nextJourFixe", label: "Jour fixe", scope: "always", dedupe: "none", target: "link", loader: "useNextJourFixeDate" },
] as const satisfies readonly TodayPrioritySource[];

export type TodayPrioritySourceId = (typeof TODAY_PRIORITY_SOURCES)[number]["id"];

export const TODAY_PRIORITY_SOURCE_IDS = TODAY_PRIORITY_SOURCES.map(source => source.id);

export interface SourceAvailability {
  office: boolean;
  approver: boolean;
  responsibility: boolean;
  editorial: boolean;
}

export function isSourceActive(source: TodayPrioritySource, availability: SourceAvailability): boolean {
  switch (source.scope) {
    case "always": return true;
    case "office": return availability.office;
    case "approver": return availability.approver;
    case "responsibility": return availability.responsibility;
    case "editorial": return availability.editorial;
  }
}

/**
 * Fehlerlabels der tatsächlich aktiven Quellen in Registry-Reihenfolge. Ein Ladefehler
 * einer im aktuellen Scope abgeschalteten Quelle erzeugt bewusst keinen Hinweis.
 */
export function failedSourceLabels(
  failed: ReadonlySet<string>,
  availability: SourceAvailability,
): string[] {
  return TODAY_PRIORITY_SOURCES
    .filter(source => failed.has(source.id) && isSourceActive(source, availability))
    .map(source => source.label);
}
