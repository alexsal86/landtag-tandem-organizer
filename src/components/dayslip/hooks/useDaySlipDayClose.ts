import { useCallback, useEffect, useRef, useState } from "react";
import { notify } from "@/lib/notify";
import { parseDaySlipLine } from "../daySlipShorthand";
import type { DaySlipCloseOverview } from "../daySlipCloseOverview";
import type { DaySlipDayData, DaySlipLineEntry, ResolveTarget, TaskOptions } from "../dayslipTypes";

type DayCloseUser = { id: string; display_name: string };

type DayCloseOptions = {
  ready: boolean;
  isProcessing: boolean;
  resolveMode: boolean;
  setResolveMode: (value: boolean) => void;
  unresolvedCount: number;
  openLines: DaySlipLineEntry[];
  todayKey: string;
  todayData: DaySlipDayData;
  /** Strukturierte Abschlussübersicht; sie entscheidet, ob eine Bestätigung nötig ist. */
  overview: DaySlipCloseOverview;
  toggleResolveLine: (lineId: string, text: string, target: ResolveTarget, snoozeUntil?: string, taskOptions?: TaskOptions) => void;
  /** Schiebt eine Zeile auf einen anderen Tag (`@Fr`, `@12.12.`). */
  moveLineToDay: (lineId: string, text: string, targetDayKey: string) => boolean;
  /** Hängt eine Zeile an den Termin um `time` (`14:30`). */
  attachToAppointment: (lineId: string, text: string, time: string) => boolean;
  completeDay: () => Promise<boolean>;
  createFromLine: (lineId: string, text: string, target: "note" | "task", taskOptions?: TaskOptions) => Promise<boolean>;
  userId: string;
  users: DayCloseUser[];
  /** Schließt den Zettel nach erfolgreichem Abschluss. */
  onClose: () => void;
  /** Öffnet den Tag nach „Rückgängig“ wieder und zeigt den Zettel erneut. */
  onReopen: () => void | Promise<void>;
};

export type DaySlipTaskDraft = { lineId: string; text: string; options: TaskOptions };

/**
 * Tagesabschluss: Kürzel übernehmen, Zuordnung prüfen, Tag abschließen und die
 * Aufgaben-/Notizanlage aus einer Zeile. Die Ansicht bleibt reine Darstellung.
 */
export function useDaySlipDayClose({
  ready,
  isProcessing,
  resolveMode,
  setResolveMode,
  unresolvedCount,
  openLines,
  todayKey,
  todayData,
  overview,
  toggleResolveLine,
  moveLineToDay,
  attachToAppointment,
  completeDay,
  createFromLine,
  userId,
  users,
  onClose,
  onReopen,
}: DayCloseOptions) {
  const [taskDraft, setTaskDraft] = useState<DaySlipTaskDraft | null>(null);
  const [completionMessage, setCompletionMessage] = useState<string | null>(null);
  const [showCompletePulse, setShowCompletePulse] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const closingRef = useRef(false);

  /** Neue Vortagspunkte oder ein neuer Tag verlangen wieder eine bewusste Entscheidung. */
  useEffect(() => {
    setAcknowledged(false);
  }, [todayKey, overview.earlierOpen.length, overview.earlierFollowUps.length]);

  useEffect(() => {
    if (!completionMessage) return;
    const timeout = window.setTimeout(() => setCompletionMessage(null), 2800);
    return () => window.clearTimeout(timeout);
  }, [completionMessage]);

  /**
   * Typed line shortcuts prefill the existing triage; nothing is created without that step.
   * In-line directives act directly: `@Fr`/`@12.12.` push the line to that day, `14:30`
   * hangs it on the appointment of that time, `@Name` delegates it (a task on her sheet).
   */
  const applyLineShortcuts = useCallback(() => {
    if (!ready || isProcessing) return;
    const people = users.map(person => ({ id: person.id, name: person.display_name }));
    let moved = 0;
    let appointments = 0;
    for (const line of openLines) {
      const parsed = parseDaySlipLine(line.text, { todayKey, users: people });
      if (!parsed.text) continue;
      if (parsed.moveToDay) {
        if (moveLineToDay(line.id, parsed.text, parsed.moveToDay)) moved += 1;
        continue;
      }
      if (parsed.appointmentTime) {
        if (attachToAppointment(line.id, parsed.text, parsed.appointmentTime)) appointments += 1;
        continue;
      }
      if (!parsed.kind && !parsed.person) continue;
      toggleResolveLine(line.id, parsed.text, parsed.person ? "task" : parsed.kind ?? "task", undefined, {
        ...(parsed.person ? { assignedTo: parsed.person.id } : {}),
        ...(parsed.dueDate ? { dueDate: parsed.dueDate } : {}),
      });
    }
    if (moved > 0) notify.info(moved === 1 ? "1 Zeile auf einen anderen Tag geschoben" : `${moved} Zeilen auf andere Tage geschoben`);
    if (appointments > 0) notify.info(appointments === 1 ? "1 Zeile an einen Termin gehängt" : `${appointments} Zeilen an Termine gehängt`);
  }, [attachToAppointment, isProcessing, moveLineToDay, openLines, ready, todayKey, toggleResolveLine, users]);

  const requestCompleteDay = useCallback(async () => {
    if (closingRef.current || isProcessing) return;
    if (resolveMode && unresolvedCount > 0) { setResolveMode(false); return; }
    if (unresolvedCount > 0) { applyLineShortcuts(); setResolveMode(true); return; }
    if (overview.requiresAcknowledgement && !acknowledged) {
      setResolveMode(true);
      notify.info("Bitte prüfe die offenen Punkte aus Vortagen und bestätige sie vor dem Abschluss.");
      return;
    }
    closingRef.current = true;
    try {
      if (!await completeDay()) {
        setResolveMode(true);
        notify.error("Der Tag bleibt offen. Bitte prüfe die markierten Einträge und den Speicherstatus.");
        return;
      }
      setCompletionMessage("✅ Tag erfolgreich abgeschlossen");
      setShowCompletePulse(true);
      window.setTimeout(() => setShowCompletePulse(false), 800);
      // Ein paar Sekunden lang lässt sich der Abschluss zurücknehmen, damit der
      // Zettel nicht versehentlich geschlossen bleibt.
      notify.undoable("Tag abgeschlossen", {
        description: "Rückgängig öffnet den Tag wieder.",
        duration: 8000,
        onUndo: onReopen,
        undoneMessage: "Tag wieder geöffnet",
        undoneDescription: "Der Zettel ist wieder bearbeitbar.",
      });
      onClose();
    } finally {
      closingRef.current = false;
    }
  }, [acknowledged, applyLineShortcuts, completeDay, isProcessing, onClose, onReopen, overview.requiresAcknowledgement, resolveMode, setResolveMode, unresolvedCount]);

  const startTask = useCallback((lineId: string, text: string) => {
    setTaskDraft({ lineId, text, options: { assignedTo: userId } });
  }, [userId]);

  const updateTaskDraftOptions = useCallback((options: TaskOptions) => {
    setTaskDraft(previous => previous ? { ...previous, options } : previous);
  }, []);

  const closeTaskDraft = useCallback(() => {
    if (!isProcessing) setTaskDraft(null);
  }, [isProcessing]);

  const confirmTaskDraft = useCallback(async () => {
    if (!taskDraft) return;
    if (await createFromLine(taskDraft.lineId, taskDraft.text, "task", taskDraft.options)) {
      notify.success("Aufgabe erstellt / verknüpft");
      setTaskDraft(null);
    } else {
      notify.error("Aufgabe konnte nicht gespeichert werden. Bitte erneut versuchen.");
    }
  }, [createFromLine, taskDraft]);

  const alreadyLinkedTask = !!taskDraft && todayData.sources?.[taskDraft.lineId]?.type === "task";
  const needsAcknowledgement = overview.requiresAcknowledgement && !acknowledged;
  const completeButtonLabel = needsAcknowledgement
    ? "Tag abschließen – Vortagspunkte prüfen"
    : resolveMode && unresolvedCount === 0 ? "✓ Alle zugewiesen – Tag abschließen" : "Tag abschließen";
  const completeButtonHint = needsAcknowledgement
    ? "Bestätigung nötig"
    : resolveMode && unresolvedCount > 0 ? "abbrechen" : unresolvedCount > 0 ? `${unresolvedCount} offen →` : "alles erledigt →";

  return {
    isProcessing,
    taskDraft,
    startTask,
    updateTaskDraftOptions,
    closeTaskDraft,
    confirmTaskDraft,
    alreadyLinkedTask,
    applyLineShortcuts,
    requestCompleteDay,
    completionMessage,
    showCompletePulse,
    completeButtonLabel,
    completeButtonHint,
    acknowledged,
    setAcknowledged,
    needsAcknowledgement,
  };
}
