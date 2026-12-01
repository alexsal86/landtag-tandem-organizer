import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { EntryType } from "@/features/timetracking/components/AdminTimeEntryEditor";
import { validateDay } from "../utils/validationHelpers";
import { fmt, getTypeLabel } from "../utils/timeFormatting";
import { notify } from "@/lib/notify";

export interface NewEntryFormData {
  type: EntryType;
  date: string;
  startTime: string;
  endTime: string;
  pauseMinutes: number;
  reason: string;
}

interface UseAdminEntryCreationOptions {
  user: User | null;
  selectedUserId: string;
  dailyHours: number;
  yearlyBalance: number;
  onSuccess: () => void;
}

export function useAdminEntryCreation({
  user,
  selectedUserId,
  dailyHours,
  yearlyBalance,
  onSuccess,
}: UseAdminEntryCreationOptions) {
  const [isSaving, setIsSaving] = useState(false);

  const handleCreateEntry = async (data: NewEntryFormData) => {
    if (!user || !selectedUserId) return;
    setIsSaving(true);

    try {
      if (data.type === "work") {
        const start = new Date(`${data.date}T${data.startTime}`);
        const end = new Date(`${data.date}T${data.endTime}`);

        if (end <= start) {
          notify.error("Endzeit muss nach Startzeit liegen");
          return;
        }

        const grossMinutes = Math.round((end.getTime() - start.getTime()) / 60000);

        if (data.pauseMinutes < 0) {
          notify.error("Die Pause darf nicht negativ sein");
          return;
        }

        if (data.pauseMinutes > grossMinutes) {
          notify.error("Die Pause darf nicht länger als die Arbeitszeit sein");
          return;
        }

        const day = await validateDay({
          userId: selectedUserId,
          workDate: data.date,
          startedAt: start,
          endedAt: end,
          pauseMinutes: data.pauseMinutes,
        });

        const netMinutes = grossMinutes - data.pauseMinutes;

        const { error } = await supabase.from("time_entries").insert([
          {
            user_id: selectedUserId,
            work_date: data.date,
            started_at: start.toISOString(),
            ended_at: end.toISOString(),
            minutes: netMinutes,
            pause_minutes: data.pauseMinutes,
            arbzg_pause_minutes: 0,
            notes: data.reason || null,
            edited_by: user.id,
            edited_at: new Date().toISOString(),
            edit_reason: data.reason || "Admin-Eintrag",
          },
        ]);

        if (error) throw error;
        if (day.missingPauseMinutes > 0) {
          notify.warning(`Zeiteintrag erstellt – ${day.missingPauseMinutes} Min Ruhepause fehlen (ArbZG). Klärungsbedarf vermerkt.`);
        } else {
          notify.success("Zeiteintrag erstellt");
        }
      } else {
        if (data.type === "overtime_reduction") {
          const dailyMinutes = Math.round(dailyHours * 60);
          if (yearlyBalance < dailyMinutes) {
            notify.error(
              `Nicht genügend Überstunden vorhanden. Aktueller Saldo: ${fmt(yearlyBalance)}, benötigt: ${fmt(dailyMinutes)}`
            );
            return;
          }
        }

        const { error } = await supabase.from("leave_requests").insert([
          {
            user_id: selectedUserId,
            type: data.type,
            start_date: data.date,
            end_date: data.date,
            status: "approved",
            reason: data.reason || `Admin-Eintrag: ${getTypeLabel(data.type)}`,
          },
        ]);

        if (error) throw error;
        notify.success(`${getTypeLabel(data.type)} erstellt`);
      }

      onSuccess();
    } catch (error: unknown) {
      notify.actionError("Zeiteintrag erstellen", {
        error,
        impact: "Der Eintrag wurde nicht gespeichert.",
        nextStep: "Prüfen Sie Zeitraum und Pause und versuchen Sie es erneut.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return { handleCreateEntry, isSaving };
}
