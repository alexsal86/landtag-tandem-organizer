import type { ResolvedUserRole } from "@/hooks/useResolvedUserRole";
import type { TodayPriorityTarget } from "@/components/my-work/todayPriorities";

/**
 * Invariante für „Heute zuerst“: Jeder Ziel-Link muss mit der Rolle erreichbar sein,
 * die den Eintrag überhaupt erhält. Die Route-Tabelle spiegelt die tatsächlichen
 * Navigations- und Ansichts-Grenzen (navigationConfig, Index-Sektionen, EmployeesView).
 * Unbekannte Routen gelten bewusst als nicht erreichbar – eine neue Zielart fällt so im
 * Test auf, statt erst beim Klick ins Leere zu führen.
 */

type Role = NonNullable<ResolvedUserRole>;

const ALL_ROLES: readonly Role[] = ["abgeordneter", "bueroleitung", "mitarbeiter", "praktikant"];
const TEAM_ROLES: readonly Role[] = ["abgeordneter", "bueroleitung"];
/** Zeiterfassung ist eine Mitarbeiteransicht; Abgeordnete buchen keine eigene Arbeitszeit. */
const EMPLOYEE_ROLES: readonly Role[] = ["bueroleitung", "mitarbeiter", "praktikant"];

interface TargetRoute {
  /** Pfad oder Muster; Sektionen der App laufen über `/:section`. */
  path: RegExp;
  roles: readonly Role[];
  /** Tabs, deren Ansicht strenger begrenzt ist als die Route selbst. */
  tabs?: Record<string, readonly Role[]>;
}

export const TARGET_ROUTES: readonly TargetRoute[] = [
  { path: /^\/mywork$/, roles: ALL_ROLES },
  { path: /^\/(tasks|tasks\/archive|calendar|notes|documents|decisions|meetings|casefiles)$/, roles: ALL_ROLES },
  { path: /^\/contacts(\/[^/]+)?$/, roles: ALL_ROLES },
  { path: /^\/letters\/[^/]+$/, roles: ALL_ROLES },
  { path: /^\/eventplanning\/[^/]+$/, roles: ALL_ROLES },
  { path: /^\/(news|karten|daten|themen|wissen|chat|settings|profile-edit|notifications|selftest|selbsttest)$/, roles: ALL_ROLES },
  { path: /^\/redaktion$/, roles: ALL_ROLES },
  { path: /^\/time$/, roles: EMPLOYEE_ROLES },
  {
    path: /^\/employee$/,
    roles: TEAM_ROLES,
    // Gespräche und Zeiterfassung sind Administrationsansichten; die offenen Anträge
    // stehen in der Übersicht, die nur Abgeordnete als Mitarbeiterverwaltung sehen.
    tabs: { overview: ["abgeordneter"], meetings: ["abgeordneter"], timetracking: ["abgeordneter"] },
  },
  { path: /^\/employee-meeting(\/[^/]+)?$/, roles: TEAM_ROLES },
  { path: /^\/administration$/, roles: TEAM_ROLES },
];

/** Ist dieser Link mit dieser Rolle tatsächlich erreichbar? */
export function canReachTarget(href: string, role: ResolvedUserRole): boolean {
  if (!role) return false;
  let url: URL;
  try {
    url = new URL(href, "https://app.local");
  } catch {
    return false;
  }
  if (url.origin !== "https://app.local") return false;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const route = TARGET_ROUTES.find(candidate => candidate.path.test(path));
  if (!route || !route.roles.includes(role)) return false;
  const tab = url.searchParams.get("tab");
  if (route.tabs && tab) {
    const allowed = route.tabs[tab];
    if (!allowed || !allowed.includes(role)) return false;
  }
  return true;
}

export interface UnreachableTarget {
  id: string;
  href: string;
}

/**
 * Alle Link-Ziele einer Prioritätenliste, die die Rolle nicht erreichen kann.
 * Nicht-Link-Ziele (Dialoge, Berichte) bleiben in der App und werden nicht geprüft.
 */
export function unreachableTargets(
  entries: readonly { id: string; target: TodayPriorityTarget }[],
  role: ResolvedUserRole,
): UnreachableTarget[] {
  return entries.flatMap(entry => entry.target.kind === "link" && !canReachTarget(entry.target.href, role)
    ? [{ id: entry.id, href: entry.target.href }]
    : []);
}
