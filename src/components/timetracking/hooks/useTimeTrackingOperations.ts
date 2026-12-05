import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from '@/utils/debugConsole';
import type { Database } from "@/integrations/supabase/types";
import { format, parseISO } from "date-fns";
import type { TimeEntryRow, LeaveRow } from "../types";
import { MAX_PAUSE_MINUTES } from "../types";
import { ARBZG_MAX_DAILY_WORK_MINUTES, summarizeArbzgDay, type ArbzgDaySummary } from "@/features/timetracking/arbzg";
import type { ChecklistItem } from "../VacationChecklistForm";
import { countLeaveDays, holidayDateSet } from "@/features/timetracking/leaveDays";
import { notify } from "@/lib/notify";

interface UseTimeTrackingOperationsParams {
  userId: string | null;
  loadData: () => void;
  vacationLeaves: LeaveRow[];
  medicalLeaves: LeaveRow[];
  overtimeLeaves: LeaveRow[];
  /** Arbeitsplan Montag zuerst; fehlt er, gilt Mo–Fr. */
  workdays?: readonly boolean[] | null;
  /** Feiertage des Mandanten – dieselbe Zählung wie im Urlaubskonto. */
  holidays?: readonly { holiday_date: string }[];
}

export function useTimeTrackingOperations({
  userId,
  loadData,
  vacationLeaves,
  medicalLeaves,
  overtimeLeaves,
  workdays = null,
  holidays = [],
}: UseTimeTrackingOperationsParams) {
  // Entry form state
  const [entryDate, setEntryDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  // Nur tatsächlich genommene Pausen; die Pflichtpause wird nicht vorbelegt.
  const [pauseMinutes, setPauseMinutes] = useState("0");
  const [notes, setNotes] = useState("");

  // Edit dialog
  const [editingEntry, setEditingEntry] = useState<TimeEntryRow | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  // Vacation form
  const [vacationStartDate, setVacationStartDate] = useState("");
  const [vacationEndDate, setVacationEndDate] = useState("");
  const [vacationReason, setVacationReason] = useState("");
  const [vacationDeputy, setVacationDeputy] = useState("");
  const [vacationChecklistItems, setVacationChecklistItems] = useState<ChecklistItem[]>([]);

  // Sick form
  const [sickStartDate, setSickStartDate] = useState("");
  const [sickEndDate, setSickEndDate] = useState("");
  const [sickNotes, setSickNotes] = useState("");
  const [sickDeputy, setSickDeputy] = useState("");

  // Medical form
  const [medicalDate, setMedicalDate] = useState("");
  const [medicalStartTime, setMedicalStartTime] = useState("");
  const [medicalEndTime, setMedicalEndTime] = useState("");
  const [medicalReason, setMedicalReason] = useState<string>("acute");
  const [medicalNotes, setMedicalNotes] = useState("");

  // Overtime form
  const [overtimeStartDate, setOvertimeStartDate] = useState("");
  const [overtimeEndDate, setOvertimeEndDate] = useState("");
  const [overtimeReason, setOvertimeReason] = useState("");

  // Confirm dialog
  const [confirmState, setConfirmState] = useState<{
    open: boolean; title: string; description: string; onConfirm: () => void;
  }>({ open: false, title: "", description: "", onConfirm: () => {} });

  const validateDay = async (
    workDate: string,
    start: Date,
    end: Date,
    pause: number,
    excludeId?: string,
  ): Promise<ArbzgDaySummary> => {
    if (!userId) throw new Error("Kein Benutzer für die Tagesprüfung vorhanden.");
    const { data, error } = await supabase
      .from("time_entries")
      .select("id, started_at, ended_at, pause_minutes")
      .eq("user_id", userId)
      .eq("work_date", workDate);
    if (error) throw error;

    // Tagesbilanz: 10-Stunden-Grenze ohne Pausen, Pausenpflicht für den ganzen Tag.
    const day = summarizeArbzgDay([
      ...(data || []).filter(entry => entry.id !== excludeId),
      { started_at: start.toISOString(), ended_at: end.toISOString(), pause_minutes: pause },
    ]);

    if (day.workedMinutes > ARBZG_MAX_DAILY_WORK_MINUTES) {
      const formatTime = (min: number) => `${Math.floor(min / 60)}:${(min % 60).toString().padStart(2, "0")}`;
      throw new Error(`Maximal 10:00 Stunden Arbeitszeit pro Tag (ohne Pausen) erlaubt. Mit diesem Eintrag: ${formatTime(day.workedMinutes)}.`);
    }

    return day;
  };

  const resetEntryForm = () => { setStartTime(""); setEndTime(""); setPauseMinutes("0"); setNotes(""); };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !startTime || !endTime) { notify.error("Bitte alle Felder ausfüllen"); return; }
    const start = new Date(`${entryDate}T${startTime}`), end = new Date(`${entryDate}T${endTime}`);
    if (end <= start) { notify.error("Endzeit nach Startzeit"); return; }
    const gross = Math.round((end.getTime() - start.getTime()) / 60000), pause = parseInt(pauseMinutes) || 0;
    if (pause < 0) { notify.error("Die Pausenzeit darf nicht negativ sein"); return; }
    if (pause > gross) { notify.error("Die Pause darf nicht länger als die Arbeitszeit sein"); return; }
    if (pause > MAX_PAUSE_MINUTES) { notify.error(`Die Pause darf maximal ${MAX_PAUSE_MINUTES} Minuten betragen`); return; }
    try {
      const day = await validateDay(entryDate, start, end, pause);
      const { error } = await supabase.from("time_entries").insert([{ user_id: userId, work_date: entryDate, started_at: start.toISOString(), ended_at: end.toISOString(), minutes: gross - pause, pause_minutes: pause, arbzg_pause_minutes: 0, notes: notes || null }]);
      if (error) throw error;
      if (day.missingPauseMinutes > 0) {
        notify.warning(`Gespeichert – Pausenpflicht: ${day.requiredPauseMinutes} Min am Tag, ${day.missingPauseMinutes} Min fehlen. Klärungsbedarf für die Büroleitung vermerkt.`);
      } else {
        notify.success("Gespeichert");
      }
      resetEntryForm(); loadData();
    } catch (error: unknown) {
      notify.actionError("Zeiteintrag speichern", {
        error,
        impact: "Der Zeiteintrag wurde nicht gespeichert.",
        nextStep: "Prüfen Sie Datum, Zeiten und Pause und versuchen Sie es erneut.",
      });
    }
  };

  const handleEditEntry = (entry: TimeEntryRow) => {
    setEditingEntry(entry);
    setEntryDate(entry.work_date);
    setStartTime(entry.started_at ? format(parseISO(entry.started_at), "HH:mm") : "");
    setEndTime(entry.ended_at ? format(parseISO(entry.ended_at), "HH:mm") : "");
    setPauseMinutes((entry.pause_minutes ?? 0).toString());
    setNotes(entry.notes || "");
    setIsEditDialogOpen(true);
  };

  const handleUpdateEntry = async () => {
    if (!userId || !editingEntry || !startTime || !endTime) { notify.error("Bitte alle Felder ausfüllen"); return; }
    const start = new Date(`${entryDate}T${startTime}`), end = new Date(`${entryDate}T${endTime}`);
    if (end <= start) { notify.error("Endzeit muss nach Startzeit liegen"); return; }
    const gross = Math.round((end.getTime() - start.getTime()) / 60000), pause = parseInt(pauseMinutes) || 0;
    if (pause < 0) { notify.error("Die Pausenzeit darf nicht negativ sein"); return; }
    if (pause > gross) { notify.error("Die Pause darf nicht länger als die Arbeitszeit sein"); return; }
    if (pause > MAX_PAUSE_MINUTES) { notify.error(`Die Pause darf maximal ${MAX_PAUSE_MINUTES} Minuten betragen`); return; }
    try {
      const day = await validateDay(entryDate, start, end, pause, editingEntry.id);
      const { data, error } = await supabase.from("time_entries").update({ work_date: entryDate, started_at: start.toISOString(), ended_at: end.toISOString(), minutes: gross - pause, pause_minutes: pause, arbzg_pause_minutes: 0, notes: notes || null }).eq("id", editingEntry.id).eq("user_id", userId).select();
      if (error) throw error;
      if (!data || data.length === 0) { notify.error("Keine Berechtigung zum Bearbeiten dieses Eintrags"); return; }
      if (day.missingPauseMinutes > 0) {
        notify.warning(`Eintrag aktualisiert – ${day.missingPauseMinutes} Min Ruhepause fehlen (ArbZG). Klärungsbedarf vermerkt.`);
      } else {
        notify.success("Eintrag aktualisiert");
      }
      setIsEditDialogOpen(false); setEditingEntry(null); resetEntryForm(); loadData();
    } catch (error: unknown) {
      debugConsole.error("Update error:", error);
      notify.actionError("Zeiteintrag aktualisieren", {
        error,
        impact: "Die Änderung wurde nicht gespeichert.",
        nextStep: "Prüfen Sie die Zeiten und versuchen Sie es erneut.",
      });
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    setConfirmState({ open: true, title: "Eintrag löschen", description: "Möchten Sie diesen Zeiteintrag wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.", onConfirm: () => performDeleteEntry(entryId) });
  };

  const performDeleteEntry = async (entryId: string) => {
    try {
      const { data, error } = await supabase.from("time_entries").delete().eq("id", entryId).eq("user_id", userId!).select();
      if (error) throw error;
      if (!data || data.length === 0) notify.warning("Eintrag wurde möglicherweise bereits gelöscht");
      else notify.success("Eintrag gelöscht");
      loadData();
    } catch (error: unknown) {
      debugConsole.error("Delete error:", error);
      notify.actionError("Zeiteintrag löschen", {
        error,
        impact: "Der Zeiteintrag wurde nicht gelöscht.",
        nextStep: "Laden Sie die Ansicht neu und versuchen Sie es erneut.",
      });
    }
  };

  // Save checklist responses after leave request is created
  const saveChecklistResponses = async (leaveRequestId: string, items: ChecklistItem[]) => {
    if (!userId || items.length === 0) return;
    const rows = items.map(item => ({
      leave_request_id: leaveRequestId,
      checklist_item_id: item.id,
      completed: item.completed,
      completed_at: item.completed ? new Date().toISOString() : null,
      user_id: userId,
    }));
    const { error } = await supabase.from("vacation_checklist_responses").insert(rows);
    if (error) {
      notify.warning("Checkliste nicht übernommen", {
        description: "Der Urlaubsantrag wurde gespeichert, die Checklisten-Antworten fehlen aber. Öffnen Sie den Antrag und ergänzen Sie sie erneut.",
      });
    }
  };

  // Leave request handlers
  const handleRequestVacation = async () => {
    if (!userId || !vacationStartDate || !vacationEndDate) { notify.error("Bitte beide Felder ausfüllen"); return; }
    if (!vacationDeputy) { notify.error("Bitte eine Stellvertretung auswählen"); return; }
    if (vacationEndDate < vacationStartDate) { notify.error("Das Enddatum darf nicht vor dem Startdatum liegen"); return; }
    try {
      const { data, error } = await supabase.from("leave_requests").insert([{
        user_id: userId,
        type: "vacation" as const,
        start_date: vacationStartDate,
        end_date: vacationEndDate,
        reason: vacationReason || null,
        status: "pending" as const,
        deputy_user_id: vacationDeputy,
      }]).select("id").single();
      if (error) throw error;

      // Save checklist responses
      if (data?.id && vacationChecklistItems.length > 0) {
        await saveChecklistResponses(data.id, vacationChecklistItems);
      }

      notify.success("Urlaubsantrag eingereicht");
      setVacationStartDate(""); setVacationEndDate(""); setVacationReason("");
      setVacationDeputy(""); setVacationChecklistItems([]);
      loadData();
    } catch (error: unknown) {
      notify.actionError("Urlaubsantrag senden", {
        error,
        impact: "Der Urlaubsantrag wurde nicht eingereicht.",
        nextStep: "Prüfen Sie die Angaben und versuchen Sie es erneut.",
      });
    }
  };

  const handleReportSick = async () => {
    if (!userId || !sickStartDate || !sickEndDate) { notify.error("Bitte beide Felder ausfüllen"); return; }
    if (!sickDeputy) { notify.error("Bitte eine Stellvertretung auswählen"); return; }
    if (sickEndDate < sickStartDate) { notify.error("Das Enddatum darf nicht vor dem Startdatum liegen"); return; }
    try {
      const { error } = await supabase.from("leave_requests").insert([{
        user_id: userId,
        type: "sick" as const,
        start_date: sickStartDate,
        end_date: sickEndDate,
        reason: sickNotes || null,
        status: "pending" as const,
        deputy_user_id: sickDeputy,
      }]);
      if (error) throw error;
      notify.success("Krankmeldung eingereicht");
      setSickStartDate(""); setSickEndDate(""); setSickNotes(""); setSickDeputy("");
      loadData();
    } catch (error: unknown) {
      notify.actionError("Krankmeldung senden", {
        error,
        impact: "Die Krankmeldung wurde nicht eingereicht.",
        nextStep: "Prüfen Sie Zeitraum und Stellvertretung und versuchen Sie es erneut.",
      });
    }
  };

  const handleReportMedical = async () => {
    if (!userId || !medicalDate || !medicalStartTime || !medicalEndTime) { notify.error("Bitte alle Felder ausfüllen"); return; }
    const [startH, startM] = medicalStartTime.split(":").map(Number);
    const [endH, endM] = medicalEndTime.split(":").map(Number);
    const minutesCounted = (endH * 60 + endM) - (startH * 60 + startM);
    if (minutesCounted <= 0) { notify.error("Endzeit muss nach Startzeit liegen"); return; }
    try {
      const { error } = await supabase.from("leave_requests").insert([{ user_id: userId, type: "medical", start_date: medicalDate, end_date: medicalDate, medical_reason: medicalReason, start_time: medicalStartTime, end_time: medicalEndTime, minutes_counted: minutesCounted, reason: medicalNotes || null, status: "pending" }]).select();
      if (error) throw error;
      notify.success("Arzttermin eingereicht"); setMedicalDate(""); setMedicalStartTime(""); setMedicalEndTime(""); setMedicalReason("acute"); setMedicalNotes(""); loadData();
    } catch (error: unknown) {
      debugConsole.error("Medical appointment error:", error);
      notify.actionError("Arzttermin melden", {
        error,
        impact: "Der Arzttermin wurde nicht eingereicht.",
        nextStep: "Prüfen Sie Datum und Zeiten und versuchen Sie es erneut.",
      });
    }
  };

  const handleRequestOvertimeReduction = async () => {
    if (!userId || !overtimeStartDate || !overtimeEndDate) { notify.error("Bitte beide Datumsfelder ausfüllen"); return; }
    if (overtimeEndDate < overtimeStartDate) { notify.error("Das Enddatum darf nicht vor dem Startdatum liegen"); return; }
    // Arbeitsplan und Feiertage wie im Urlaubskonto, nicht nur Wochenenden.
    const days = countLeaveDays(overtimeStartDate, overtimeEndDate, {
      workdays,
      holidayDates: holidayDateSet(holidays),
    });
    if (days === 0) { notify.error("Bitte mindestens einen Arbeitstag auswählen"); return; }
    try {
      const { error } = await supabase.from("leave_requests").insert([{ user_id: userId, type: "overtime_reduction", start_date: overtimeStartDate, end_date: overtimeEndDate, reason: overtimeReason || null, status: "pending" }]).select();
      if (error) throw error;
      notify.success("Überstundenabbau beantragt"); setOvertimeStartDate(""); setOvertimeEndDate(""); setOvertimeReason(""); loadData();
    } catch (error: unknown) {
      debugConsole.error("Overtime reduction error:", error);
      notify.actionError("Überstundenabbau beantragen", {
        error,
        impact: "Der Antrag wurde nicht eingereicht.",
        nextStep: "Prüfen Sie den Zeitraum und versuchen Sie es erneut.",
      });
    }
  };

  const removeLeaveCalendarEntry = async (leave: LeaveRow, type: string) => {
    if (!userId) return;
    try {
      const { data: userProfile } = await supabase.from("profiles").select("display_name").eq("user_id", userId).single();
      const userName = userProfile?.display_name || "Mitarbeiter";
      await supabase.from("appointments").delete().eq("category", type).ilike("title", `%${userName}%`).gte("start_time", new Date(leave.start_date).toISOString());
    } catch (error) { debugConsole.error("Error removing calendar entry:", error); }
  };

  const performCancelLeave = async (leaveId: string, leaves: LeaveRow[], type: "vacation" | "medical" | "overtime_reduction", successMsg: string) => {
    try {
      const leave = leaves.find(l => l.id === leaveId);
      if (!leave) { notify.error("Antrag nicht gefunden"); return; }
      // Stornierung läuft serverseitig: offene Anträge werden zurückgezogen,
      // genehmigte bleiben bis zur Entscheidung eine Abwesenheit.
      const { data, error } = await supabase.rpc("request_leave_cancellation", { _leave_id: leaveId });
      if (error) throw error;
      const newStatus = (data as { status?: Database["public"]["Enums"]["leave_status"] } | null)?.status
        ?? (leave.status === "pending" ? "cancelled" : "cancel_requested");
      if (newStatus === "cancelled") await removeLeaveCalendarEntry(leave, type);
      notify.success(newStatus === "cancelled" ? successMsg : "Stornierungsanfrage gesendet");
      loadData();
    } catch (error: unknown) {
      debugConsole.error(`Error cancelling ${type}:`, error);
      notify.actionError("Antrag stornieren", {
        error,
        impact: "Der Antrag wurde nicht storniert.",
        nextStep: "Laden Sie die Ansicht neu und versuchen Sie es erneut.",
      });
    }
  };

  const handleCancelVacationRequest = (leaveId: string) => {
    setConfirmState({ open: true, title: "Urlaubsantrag stornieren", description: "Möchten Sie diesen Urlaubsantrag wirklich stornieren? Bei genehmigten Anträgen wird eine Stornierungsanfrage an den Admin gesendet.", onConfirm: () => performCancelLeave(leaveId, vacationLeaves, "vacation", "Urlaubsantrag storniert") });
  };

  const handleCancelMedicalRequest = (leaveId: string) => {
    setConfirmState({ open: true, title: "Arzttermin stornieren", description: "Möchten Sie diesen Arzttermin wirklich stornieren?", onConfirm: () => performCancelLeave(leaveId, medicalLeaves, "medical", "Arzttermin storniert") });
  };

  const handleCancelOvertimeRequest = (leaveId: string) => {
    setConfirmState({ open: true, title: "Überstundenabbau stornieren", description: "Möchten Sie diesen Überstundenabbau-Antrag wirklich stornieren?", onConfirm: () => performCancelLeave(leaveId, overtimeLeaves, "overtime_reduction", "Überstundenabbau storniert") });
  };

  return {
    // Entry form
    entryDate, setEntryDate, startTime, setStartTime, endTime, setEndTime,
    pauseMinutes, setPauseMinutes, notes, setNotes,
    editingEntry, isEditDialogOpen, setIsEditDialogOpen,
    onSubmit, handleEditEntry, handleUpdateEntry, handleDeleteEntry,
    // Vacation form
    vacationStartDate, setVacationStartDate, vacationEndDate, setVacationEndDate,
    vacationReason, setVacationReason, handleRequestVacation, handleCancelVacationRequest,
    vacationDeputy, setVacationDeputy,
    vacationChecklistItems, setVacationChecklistItems,
    // Sick form
    sickStartDate, setSickStartDate, sickEndDate, setSickEndDate,
    sickNotes, setSickNotes, handleReportSick,
    sickDeputy, setSickDeputy,
    // Medical form
    medicalDate, setMedicalDate, medicalStartTime, setMedicalStartTime,
    medicalEndTime, setMedicalEndTime, medicalReason, setMedicalReason,
    medicalNotes, setMedicalNotes, handleReportMedical, handleCancelMedicalRequest,
    // Overtime form
    overtimeStartDate, setOvertimeStartDate, overtimeEndDate, setOvertimeEndDate,
    overtimeReason, setOvertimeReason, handleRequestOvertimeReduction, handleCancelOvertimeRequest,
    // Confirm
    confirmState, setConfirmState,
  };
}
