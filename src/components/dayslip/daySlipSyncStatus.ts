import { shouldRetryAutomatically, type PendingWrite } from "./offline/changeQueue";
import type { SaveStatus } from "./hooks/useDaySlipPersistence";

/**
 * Eine Sprache für den Sync-Zustand des Tageszettels.
 *
 * Die Anzeige leitet ihren Zustand ausschließlich aus der dauerhaften
 * Warteschlange, dem Netz und dem Speicherstatus ab – nicht aus einem zweiten
 * Zähler. So kann sie nicht „Gespeichert“ behaupten, während noch Fassungen auf
 * diesem Gerät liegen.
 */

export type DaySlipSyncState = "offline" | "pending" | "syncing" | "error" | "ok";

export type DaySlipSyncSummary = {
  state: DaySlipSyncState;
  label: string;
  /** Offene Tagesfassungen, älteste zuerst. */
  pending: PendingWrite[];
  pendingCount: number;
  /** Fassungen, deren automatische Versuche ausgeschöpft sind. */
  failedCount: number;
  /** Je offenem Tag Datum, Versuche und letzter Fehler für Tooltip und Liste. */
  details: string[];
  linkStatesAt: number | null;
};

const plural = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`);

export const daySlipSyncDayLabel = (key: string): string =>
  new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" }).format(new Date(`${key}T12:00:00`));

const linkHint = (at: number | null): string => at
  ? ` · Verknüpfungen: Stand ${new Date(at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`
  : "";

export function summarizeDaySlipSync(input: {
  pending: readonly PendingWrite[];
  online: boolean;
  saveStatus: SaveStatus;
  linkStatesAt?: number | null;
}): DaySlipSyncSummary {
  const pending = [...input.pending].sort((left, right) => left.enqueuedAt - right.enqueuedAt);
  const failed = pending.filter(entry => !shouldRetryAutomatically(entry));
  const linkStatesAt = input.linkStatesAt ?? null;
  const details = pending.map(entry => {
    const attempts = entry.attempts > 0 ? ` · ${plural(entry.attempts, "Versuch", "Versuche")}` : "";
    const error = entry.lastError ? ` · ${entry.lastError}` : "";
    return `${daySlipSyncDayLabel(entry.key)}${attempts}${error}`;
  });
  const base = { pending, pendingCount: pending.length, failedCount: failed.length, details, linkStatesAt };

  if (!input.online) {
    return {
      ...base,
      state: "offline",
      label: pending.length
        ? `Offline – ${plural(pending.length, "Tag", "Tage")} auf diesem Gerät${linkHint(linkStatesAt)}`
        : `Offline – Änderungen bleiben auf diesem Gerät${linkHint(linkStatesAt)}`,
    };
  }
  if (failed.length) {
    return {
      ...base,
      state: "error",
      label: `${plural(failed.length, "Tag", "Tage")} nicht übertragen – „Erneut versuchen“ startet einen neuen Lauf`,
    };
  }
  if (input.saveStatus === "saving") {
    return { ...base, state: "syncing", label: "Tageszettel wird übertragen …" };
  }
  if (pending.length) {
    return { ...base, state: "pending", label: `${plural(pending.length, "Tag", "Tage")} warten auf Übertragung` };
  }
  return { ...base, state: "ok", label: "Alle Änderungen übertragen" };
}
