import type { NoteWrite } from "./storage";

/**
 * Wartende Vorgänge sind normal: sie werden übertragen, sobald eine Verbindung
 * besteht. Fehlgeschlagene Vorgänge brauchen einen erneuten Versuch, echte
 * Konflikte brauchen eine Entscheidung über den Text. Diese Unterscheidung ist
 * hier gebündelt, damit Anzeige und Selbsttest dieselben Aussagen prüfen.
 */
export type NoteSyncState = "offline" | "conflict" | "error" | "syncing" | "pending" | "ok";

export type NoteSyncSummary = {
  state: NoteSyncState;
  label: string;
  pending: NoteWrite[];
  errors: NoteWrite[];
  conflicts: NoteWrite[];
  problemCount: number;
};

const plural = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`);

export function summarizeNoteSync(writes: NoteWrite[], online: boolean, syncing: boolean): NoteSyncSummary {
  const pending = writes.filter(write => write.status === "pending");
  const errors = writes.filter(write => write.status === "error");
  const conflicts = writes.filter(write => write.status === "conflict");
  const problemCount = errors.length + conflicts.length;
  const parts: string[] = [];
  if (conflicts.length) parts.push(`${plural(conflicts.length, "Konflikt", "Konflikte")} (Text an anderer Stelle geändert)`);
  if (errors.length) parts.push(`${plural(errors.length, "Änderung", "Änderungen")} fehlgeschlagen`);
  if (pending.length) parts.push(`${plural(pending.length, "Änderung", "Änderungen")} wartend`);

  if (!online) {
    return {
      state: "offline",
      label: pending.length || problemCount
        ? `Offline – ${parts.join(", ")} auf diesem Gerät`
        : "Offline – Notizen werden auf diesem Gerät gespeichert",
      pending, errors, conflicts, problemCount,
    };
  }
  if (conflicts.length) return { state: "conflict", label: parts.join(", "), pending, errors, conflicts, problemCount };
  if (errors.length) return { state: "error", label: `${parts.join(", ")} – erneuter Versuch möglich`, pending, errors, conflicts, problemCount };
  if (syncing) return { state: "syncing", label: "Notizen werden synchronisiert…", pending, errors, conflicts, problemCount };
  if (pending.length) return { state: "pending", label: `${parts.join(", ")} – wird bei Verbindung übertragen`, pending, errors, conflicts, problemCount };
  return { state: "ok", label: "Alle Notizen synchronisiert", pending, errors, conflicts, problemCount };
}

/** Kurzbeschreibung je Vorgang; Metadaten werden anders behandelt als Text. */
export function describeNoteWrite(write: NoteWrite) {
  const title = (write.title ?? "").replace(/<[^>]*>/g, "").trim() || "Notiz ohne Titel";
  if (write.kind === "patch") {
    return {
      title: `${title}: Eigenschaften`,
      action: "retry" as const,
      detail: write.error ?? "Die Änderung konnte nicht übertragen werden.",
      discardable: true,
    };
  }
  return {
    title,
    action: write.status === "conflict" ? ("rescue" as const) : ("retry" as const),
    detail: write.status === "conflict"
      ? "Der Text wurde an anderer Stelle geändert. Deine Fassung bleibt lokal erhalten."
      : write.error ?? "Die Änderung konnte nicht übertragen werden.",
    discardable: false,
  };
}
