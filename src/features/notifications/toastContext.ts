/**
 * Kontextbezug: Ist das Ziel einer Meldung der Arbeitsbereich, den die Person
 * gerade vor sich hat? Dann wäre ein Toast eine Dopplung – der Eintrag bleibt
 * in der Zentrale, die Anzeige dort bzw. die live aktualisierte Ansicht genügt.
 *
 * Wichtige und dringende Meldungen werden nie unterdrückt: Sie erscheinen auch
 * dann, wenn die betroffene Ansicht bereits offen ist.
 */

import { isImportantPriority, type ToastPriority } from "./toastPreferences";

export interface ToastWorkspaceLocation {
  pathname: string;
  search: string;
}

const BASE = "https://toast.local";

const normalizePathname = (pathname: string): string => {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
};

/** Zerlegt einen Pfad (auch mit Query) in Pfad und Suchteil. */
export const parseToastWorkspaceLocation = (path: string | null | undefined): ToastWorkspaceLocation | null => {
  if (!path) return null;
  try {
    const url = new URL(path, BASE);
    return { pathname: normalizePathname(url.pathname), search: url.search };
  } catch {
    return null;
  }
};

export const toastWorkspaceFromWindow = (): ToastWorkspaceLocation | null => {
  if (typeof window === "undefined") return null;
  return parseToastWorkspaceLocation(`${window.location.pathname}${window.location.search}`);
};

const searchParams = (location: ToastWorkspaceLocation): URLSearchParams => new URLSearchParams(location.search);

/**
 * Derselbe Bereich: gleicher Pfad oder eine Detailseite darunter. Ein
 * abweichender Tab (etwa Briefe vs. Presse) zählt nicht als derselbe Bereich.
 */
export const isSameToastWorkArea = (
  current: ToastWorkspaceLocation,
  target: ToastWorkspaceLocation,
): boolean => {
  const samePath = current.pathname === target.pathname
    || current.pathname.startsWith(`${target.pathname}/`);
  if (!samePath) return false;

  const targetTab = searchParams(target).get("tab");
  if (targetTab && searchParams(current).get("tab") !== targetTab) return false;

  return true;
};

const locationMentionsEntity = (location: ToastWorkspaceLocation, entityId: string): boolean => {
  if (location.pathname.includes(entityId)) return true;
  if (location.search.includes(entityId)) return true;

  try {
    return location.search.includes(encodeURIComponent(entityId));
  } catch {
    return false;
  }
};

/**
 * Befindet sich die Person bereits an genau diesem Objekt? Ohne Objektbezug
 * genügt derselbe Bereich; mit Objektbezug muss die Kennung in der aktuellen
 * Adresse auftauchen (Detailpfad oder Hervorhebung).
 */
export const isCurrentToastWorkspace = ({
  current,
  target,
  entityId,
}: {
  current: ToastWorkspaceLocation | null;
  target: string | null | undefined;
  entityId?: string | null;
}): boolean => {
  const targetLocation = parseToastWorkspaceLocation(target);
  if (!current || !targetLocation) return false;
  if (!isSameToastWorkArea(current, targetLocation)) return false;
  if (!entityId) return true;
  return locationMentionsEntity(current, entityId);
};

export interface ToastWorkspaceSuppressionInput {
  currentPath?: string | null;
  targetPath?: string | null;
  entityId?: string | null;
  priority: ToastPriority | null | undefined;
}

export const shouldSuppressForOpenWorkspace = ({
  currentPath,
  targetPath,
  entityId,
  priority,
}: ToastWorkspaceSuppressionInput): boolean => {
  if (isImportantPriority(priority)) return false;
  return isCurrentToastWorkspace({
    current: parseToastWorkspaceLocation(currentPath),
    target: targetPath,
    entityId,
  });
};
