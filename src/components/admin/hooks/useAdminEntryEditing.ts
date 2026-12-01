import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { AdminEditData } from "@/features/timetracking/components/AdminTimeEntryEditor";
import { validateDay } from "../utils/validationHelpers";
import { notify } from "@/lib/notify";

interface UseAdminEntryEditingOptions {
  user: User | null;
  selectedUserId: string;
  onSuccess: () => void;
}

export function useAdminEntryEditing({ user, selectedUserId, onSuccess }: UseAdminEntryEditingOptions) {
  const [isSaving, setIsSaving] = useState(false);

  const handleSaveEntry = async (entryId: string, data: AdminEditData) => {
    if (!user) return;
    setIsSaving(true);

    try {
      const start = new Date(`${data.work_date}T${data.started_at}`);
      const end = new Date(`${data.work_date}T${data.ended_at}`);

      if (end <= start) {
        notify.error("Endzeit muss nach Startzeit liegen");
        return;
      }

      const grossMinutes = Math.round((end.getTime() - start.getTime()) / 60000);

      if (data.pause_minutes < 0) {
        notify.error("Die Pause darf nicht negativ sein");
        return;
      }

      if (data.pause_minutes > grossMinutes) {
        notify.error("Die Pause darf nicht länger als die Arbeitszeit sein");
        return;
      }

      const day = await validateDay({
        userId: selectedUserId,
        workDate: data.work_date,
        startedAt: start,
        endedAt: end,
        pauseMinutes: data.pause_minutes,
        excludeEntryId: entryId,
      });

      const { error } = await supabase
        .from("time_entries")
        .update({
          work_date: data.work_date,
          started_at: start.toISOString(),
          ended_at: end.toISOString(),
          pause_minutes: data.pause_minutes,
          arbzg_pause_minutes: 0,
          notes: data.notes,
          edited_by: user.id,
          edited_at: new Date().toISOString(),
          edit_reason: data.edit_reason,
        })
        .eq("id", entryId);

      if (error) throw error;

      if (day.missingPauseMinutes > 0) {
        notify.warning(`Zeiteintrag aktualisiert – ${day.missingPauseMinutes} Min Ruhepause fehlen (ArbZG). Klärungsbedarf vermerkt.`);
      } else {
        notify.success("Zeiteintrag aktualisiert");
      }
      onSuccess();
    } catch (error: unknown) {
      notify.actionError("Zeiteintrag speichern", {
        error,
        impact: "Die Änderung wurde nicht gespeichert.",
        nextStep: "Prüfen Sie Zeitraum und Pause und versuchen Sie es erneut.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return { handleSaveEntry, isSaving };
}
