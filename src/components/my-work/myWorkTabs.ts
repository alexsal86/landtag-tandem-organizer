import { PencilSparkles } from "@/components/icons/PencilSparkles";
import { Briefcase, Calendar, CheckSquare, Clock, Home, Lightbulb, Users, Vote } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { UserRole } from "@/components/my-work/tabVisibility";
import { canViewTab } from "@/components/my-work/tabVisibility";

/**
 * "Meine Arbeit" may only rewrite its own tab param while it is the active route.
 * Otherwise a view that is still rendered during a route change would overwrite the
 * tab of the target route (e.g. /employee?tab=rituals).
 */
export function shouldNormalizeMyWorkTab(pathname: string, rawTab: string | null, activeTab: string): boolean {
  return pathname === "/mywork" && (!rawTab || rawTab !== activeTab);
}

export interface TabCounts {
  tasks: number;
  decisions: number;
  cases: number;
  plannings: number;
  team: number;
  jourFixe: number;
  feedbackFeed: number;
}

export type TabValue =
  | "dashboard"
  | "capture"
  | "tasks"
  | "decisions"
  | "jourFixe"
  | "cases"
  | "plannings"
  | "redaktion"
  | "team"
  | "time"
  | "feedbackfeed";

export interface MyWorkTabConfig {
  value: TabValue;
  label: string;
  icon: LucideIcon;
  countKey?: keyof TabCounts;
  badgeVariant?: "secondary" | "destructive";
  teamLeadsOnly?: boolean;
  employeeOnly?: boolean;
  abgeordneterOrBueroOnly?: boolean;
  abgeordneterOnly?: boolean;
  feedbackFeedCoreRolesOnly?: boolean;
  isLogo?: boolean;
  /** Modulschalter, ohne den der Reiter nicht erscheint (z. B. module.editorial). */
  moduleKey?: string;
}

export const MY_WORK_TABS: MyWorkTabConfig[] = [
  { value: "dashboard", label: "", icon: Home, isLogo: true },
  { value: "capture", label: "Quick Notes", icon: PencilSparkles },
  { value: "cases", label: "Vorgänge", icon: Briefcase, countKey: "cases" },
  { value: "tasks", label: "Aufgaben", icon: CheckSquare, countKey: "tasks" },
  { value: "decisions", label: "Entscheidungen", icon: Vote, countKey: "decisions" },
  { value: "jourFixe", label: "Jour fixe & Planungen", icon: Calendar, countKey: "jourFixe" },
  { value: "redaktion", label: "Redaktion", icon: Lightbulb, moduleKey: "module.editorial" },
  { value: "time", label: "Meine Zeit", icon: Clock, employeeOnly: true },
  // Team-Tab: nur Rollen mit Führungs-/Koordinationsverantwortung sehen aggregierte Mitarbeiterdaten.
  { value: "team", label: "Team", icon: Users, countKey: "team", badgeVariant: "destructive", teamLeadsOnly: true },
];

export const LEGACY_TAB_MAP: Record<string, TabValue> = {
  // Altlinks mit dem früheren Parameternamen landen wieder auf dem Notiz-Reiter.
  notes: "capture",
  caseitems: "cases",
  casefiles: "cases",
  appointmentfeedback: "feedbackfeed",
  plannings: "jourFixe",
};

export const MY_WORK_ALLOWED_TABS = new Set<TabValue>([...MY_WORK_TABS.map((tab) => tab.value), "feedbackfeed"]); // Rückmeldungen: kein Reiter mehr, alte Links bleiben erreichbar

export const MY_WORK_TAB_VISIT_CONTEXTS: Record<TabValue, string[]> = {
  dashboard: [],
  capture: [],
  tasks: ["mywork_tasks"],
  decisions: ["mywork_decisions"],
  jourFixe: ["mywork_jourFixe"],
  cases: ["mywork_caseitems", "mywork_casefiles"],
  plannings: ["mywork_plannings"],
  redaktion: [],
  time: [],
  team: ["mywork_team"],
  feedbackfeed: ["mywork_feedbackfeed"],
};

export const MY_WORK_ACTION_TAB_MAP: Record<string, TabValue> = {
  "create-task": "tasks",
  "create-decision": "decisions",
  "create-meeting": "jourFixe",
  "create-caseitem": "cases",
  "create-casefile": "cases",
  "create-eventplanning": "jourFixe",
};

/**
 * Reiter in der Navigationsleiste von "Meine Arbeit".
 * Abgeordnete brauchen die Redaktion, weil sie dort Freigaben entscheiden;
 * Jour fixe bleibt der Mitarbeiteransicht vorbehalten. Reihenfolge, Modul-
 * schalter und alle übrigen Reiter bleiben unverändert.
 */
export function getMyWorkNavigationTabs<T extends { value: TabValue }>(
  visibleTabs: T[],
  isDeputyView: boolean,
): T[] {
  if (!isDeputyView) return visibleTabs;
  return visibleTabs.filter((tab) => tab.value !== "jourFixe");
}

export const getVisibleMyWorkTabs = ({
  role,
  feedbackFeedCoreRolesOnly,
  isModuleEnabled = () => true,
}: {
  role: UserRole;
  feedbackFeedCoreRolesOnly: boolean;
  isModuleEnabled?: (moduleKey: string) => boolean;
}) =>
  MY_WORK_TABS.filter((tab) => {
    if (tab.moduleKey && !isModuleEnabled(tab.moduleKey)) return false;
    return canViewTab(tab.value === "feedbackfeed" ? { ...tab, feedbackFeedCoreRolesOnly } : tab, role);
  });
