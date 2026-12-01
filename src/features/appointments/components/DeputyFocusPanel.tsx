import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { notify } from "@/lib/notify";
import { useUnsavedChangesToastHold } from "@/features/notifications/useUnsavedChangesToastHold";
import {
  deputyFocusPatch, focusSettingsColumns, focusValuesEqual, readDashboardKeyPoints, type DeputyFocusData,
} from "@/features/appointments/dashboardFocus";
import { focusSuggestions } from "@/features/appointments/focusSuggestions";
import { briefingStatements, pruneBriefingKeyPoints } from "@/features/appointments/briefingKeyPoints";
import { useFocusSuggestionSources } from "./useFocusSuggestionSources";
import { useTravelEstimate } from "./useTravelEstimate";
import { DeputyFocusEditor } from "./DashboardFocusContentFields";
import type { FocusPreviewAppointment } from "./DeputyFocusPreview";

interface PanelFocusData {
  settings: DeputyFocusData;
  appointment: FocusPreviewAppointment;
  briefingReady: boolean;
}

/**
 * „Für den Abgeordneten“ in Kurz- und Langbriefing.
 *
 * Liest und schreibt ausschließlich die Dashboard-Spalten des Termins: kein
 * zweiter Datensatz, keine Kopie in preparation_data. Die Berechtigungen sind
 * die der Tabelle appointments (RLS) – dieselben wie in der Kalenderbearbeitung.
 */
export function DeputyFocusPanel({ appointmentId, className }: { appointmentId: string; className?: string }) {
  const { currentTenant } = useTenant();
  const tenant = currentTenant?.id;
  const queryClient = useQueryClient();
  const suggestionSources = useFocusSuggestionSources(appointmentId);
  const queryKey = ["appointment-focus-settings", tenant, appointmentId];
  const query = useQuery({
    queryKey,
    enabled: !!tenant,
    staleTime: 20_000,
    queryFn: async (): Promise<PanelFocusData | null> => {
      const { data, error } = await supabase.from("appointments")
        .select(`${focusSettingsColumns},briefing_status,title,start_time,end_time,location,category,is_all_day`)
        .eq("tenant_id", tenant!).eq("id", appointmentId).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        settings: {
          dashboard_focus: data.dashboard_focus,
          travel_minutes: data.travel_minutes,
          dashboard_contribution: data.dashboard_contribution,
          dashboard_contribution_minutes: data.dashboard_contribution_minutes,
          dashboard_dress_code: data.dashboard_dress_code,
          dashboard_key_points: readDashboardKeyPoints(data.dashboard_key_points),
          dashboard_contact_id: data.dashboard_contact_id,
          departure_buffer_minutes: data.departure_buffer_minutes,
        },
        appointment: {
          title: data.title, start_time: data.start_time, end_time: data.end_time,
          location: data.location, category: data.category, is_all_day: data.is_all_day,
        },
        briefingReady: data.briefing_status === "approved" || data.briefing_status === "completed",
      };
    },
  });
  const [draft, setDraft] = useState<DeputyFocusData | null>(null);
  const [saving, setSaving] = useState(false);
  const adoptedSettings = useRef<DeputyFocusData | null>(null);

  // Ein Neuladen der Terminabfrage (Refetch, Fensterfokus, Invalidierung) liefert
  // dieselben gespeicherten Werte in einem neuen Objekt: Der laufende Entwurf
  // bleibt, erst ein inhaltlich neuer Terminstand ersetzt ihn.
  useEffect(() => {
    const next = query.data?.settings ?? null;
    if (focusValuesEqual(adoptedSettings.current, next)) return;
    adoptedSettings.current = next;
    setDraft(next);
  }, [query.data]);
  // Vor den frühen Rückgaben aufrufen: die Hook-Reihenfolge muss in jedem
  // Render gleich bleiben, auch während die Terminabfrage lädt.
  const travel = useTravelEstimate(query.data?.appointment.location);

  const baseline = query.data?.settings;
  // Markierungen ohne Briefing-Aussage werden beim Speichern entfernt; sie
  // belegen keinen Platz und zeigen keinen irreführenden Platzhalter. Der
  // Hook läuft vor den frühen Rückgaben und sieht denselben bereinigten Patch.
  const statements = briefingStatements(suggestionSources.preparation);
  const effectiveDraft = baseline && draft
    ? suggestionSources.loaded
      ? { ...draft, dashboard_key_points: pruneBriefingKeyPoints(draft.dashboard_key_points, statements) }
      : draft
    : null;
  const pendingPatch = baseline && effectiveDraft ? deputyFocusPatch(baseline, effectiveDraft) : {};
  useUnsavedChangesToastHold(Object.keys(pendingPatch).length > 0);
  if (query.isPending) return <p className={className ?? "text-sm text-muted-foreground"}>Angaben für den Abgeordneten werden geladen …</p>;
  if (query.isError || !baseline || !draft) return null;

  const patch = pendingPatch;
  const dirty = Object.keys(patch).length > 0;
  const suggestions = focusSuggestions({
    linkedContacts: suggestionSources.contacts,
    preparation: suggestionSources.preparation,
    current: draft,
    travelEstimate: travel.estimate,
  });

  const save = async () => {
    if (!tenant || !dirty || saving) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("appointments").update(patch)
        .eq("tenant_id", tenant).eq("id", appointmentId);
      if (error) {
        notify.error("Angaben für den Abgeordneten nicht gespeichert", { description: error.message });
        return;
      }
      const saved = { ...baseline, ...patch };
      queryClient.setQueryData(queryKey, query.data ? { ...query.data, settings: saved } : query.data);
      setDraft(saved);
      void queryClient.invalidateQueries({ queryKey: ["appointment-briefing"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-rpc-data"] });
      notify.success("Angaben für den Abgeordneten gespeichert.");
    } catch {
      notify.error("Angaben für den Abgeordneten nicht gespeichert.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={className}>
      <DeputyFocusEditor value={draft} onChange={next => setDraft(previous => ({ ...previous, ...next }))}
        onSave={save} saving={saving} dirty={dirty} suggestions={suggestions}
        statements={statements}
        appointment={query.data?.appointment} briefingReady={query.data?.briefingReady}
        preparation={suggestionSources.preparation} />
    </div>
  );
}
