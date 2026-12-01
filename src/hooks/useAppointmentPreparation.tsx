import { useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { debugConsole } from '@/utils/debugConsole';
import type { Database, Json } from '@/integrations/supabase/types';

export interface AppointmentPreparation {
  id: string;
  title: string;
  status: string;
  notes?: string | null;
  appointment_id?: string | null;
  template_id?: string | null;
  tenant_id: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  is_archived: boolean;
  archived_at?: string | null;
  preparation_data: {
    compact_partners?: string;
    compact_goal?: string;
    compact_positions?: string;
    compact_documents?: string;
    compact_qa?: string;
    compact_facts?: string;
    compact_debrief?: string;
    objectives?: string;
    key_topics?: string;
    talking_points?: string;
    briefing_notes?: string;
    audience?: string;
    contact_person?: string;
    materials_needed?: string;
    facts_figures?: string;
    position_statements?: string;
    questions_answers?: string;
    technology_setup?: string;
    dress_code?: string;
    event_type?: string;
    last_meeting_date?: string;
    social_media_planned?: boolean;
    press_planned?: boolean;
    // Contact information fields
    contact_name?: string;
    contact_info?: string;
    contact_id?: string;
    notes?: string;
    // Anlass des Besuchs
    visit_reason?: 'einladung' | 'eigeninitiative' | 'fraktionsarbeit' | 'pressetermin';
    visit_reason_details?: string;
    // Gesprächspartner
    conversation_partners?: Array<{
      id: string;
      name: string;
      avatar_url?: string;
      role?: string;
      organization?: string;
      note?: string;
      contact_id?: string;
    }>;
    // Structured Q&A pairs
    qa_pairs?: Array<{
      id: string;
      question: string;
      answer: string;
    }>;
    // Structured topic items
    key_topic_items?: Array<{
      id: string;
      topic: string;
      background: string;
    }>;
    // Structured talking point items
    talking_point_items?: Array<{
      id: string;
      point: string;
      background: string;
    }>;
    // Begleitpersonen
    companions?: Array<{
      id: string;
      name: string;
      type: 'mitarbeiter' | 'fraktion' | 'partei' | 'presse' | 'sonstige';
      note?: string;
    }>;
    // Logistik
    travel_time?: string;
    has_parking?: boolean;
    follow_up?: string;
    // Programm / Ablaufplan
    program?: Array<{
      id: string;
      time: string;
      item: string;
      notes: string;
    }>;
    // Debrief / Nachbereitung
    debrief_summary?: string;
    debrief_outcomes?: string;
    debrief_mood?: 'positive' | 'neutral' | 'negative';
    debrief_open_points?: Array<{
      id: string;
      text: string;
      assignee?: string;
      due_date?: string;
      task_created?: boolean;
      task_id?: string;
    }>;
    debrief_followup_scheduled?: boolean;
    debrief_followup_task_id?: string;
    // Strukturierte Fakten mit Zuordnung zu Partner/Thema
    structured_facts?: Array<{
      id: string;
      fact_id?: string; // Referenz auf public.facts
      text: string;     // bei fact_id leer = Live-Wert; gefüllt = lokaler Override
      source?: string;
      link_type: 'general' | 'partner' | 'topic';
      link_id?: string;
    }>;
  };
  checklist_items: Array<{
    id: string;
    label: string;
    completed: boolean;
  }>;
  shared_with?: string[];
}


export function normalizeBriefingData(data: AppointmentPreparation['preparation_data']): AppointmentPreparation['preparation_data'] {
  const d = { ...data };
  d.visit_reason_details ??= d.compact_goal;
  d.position_statements ??= d.compact_positions;
  d.materials_needed ??= d.compact_documents;
  d.questions_answers ??= d.compact_qa;
  d.facts_figures ??= d.compact_facts;
  d.debrief_summary ??= d.compact_debrief;
  if (!d.conversation_partners?.length && d.compact_partners?.trim()) {
    d.conversation_partners = d.compact_partners.split('\n').filter(x => x.trim()).map((name, i) => ({ id: `compact-${i}`, name }));
  }
  if (d.talking_point_items?.length) d.talking_points = d.talking_point_items.map(p => p.point).filter(Boolean).join("\n");
  if (d.key_topic_items?.length) d.key_topics = d.key_topic_items.map(t => [t.topic, t.background].filter(Boolean).join(": ")).join("\n");
  if (d.qa_pairs?.length) d.questions_answers = d.qa_pairs.map(q => `${q.question} → ${q.answer}`).join("\n");
  return d;
}


export interface AppointmentConversationPartner {
  id: string;
  name: string;
  avatar_url?: string;
  role?: string;
  organization?: string;
  note?: string;
  contact_id?: string;
}

export function splitPreparationTextToList(text: string | undefined | null): string[] {
  if (!text) return [];

  return text
    .split(/\r?\n|[•·●▪◦]|\s[-–—]\s|\s*;\s*/)
    .map((line) => line.replace(/^[-•·●▪◦]\s*/, '').trim())
    .filter(Boolean);
}

export function getImportantTopicLines(
  preparationData: AppointmentPreparation['preparation_data']
): string[] {
  const lines: string[] = [];

  // Prefer structured items, fallback to free text
  const keyTopicItems = preparationData.key_topic_items ?? [];
  if (keyTopicItems.length > 0) {
    keyTopicItems.forEach(item => {
      if (item.topic) lines.push(item.topic);
    });
  } else {
    lines.push(...splitPreparationTextToList(preparationData.key_topics));
  }

  const talkingPointItems = preparationData.talking_point_items ?? [];
  if (talkingPointItems.length > 0) {
    talkingPointItems.forEach(item => {
      if (item.point) lines.push(item.point);
    });
  } else {
    lines.push(...splitPreparationTextToList(preparationData.talking_points));
  }

  return lines;
}

export function getBriefingNotes(
  preparation: Pick<AppointmentPreparation, 'notes' | 'preparation_data'>
): string {
  return preparation.preparation_data.briefing_notes?.trim()
    || preparation.notes?.trim()
    || '';
}

export function getConversationPartnersFromPreparationData(
  preparationData: AppointmentPreparation['preparation_data']
): AppointmentConversationPartner[] {
  const partners = preparationData.conversation_partners ?? [];

  if (partners.length > 0) {
    return partners;
  }

  if (preparationData.contact_person?.trim()) {
    return [{
      id: 'legacy-contact-person',
      name: preparationData.contact_person.trim(),
    }];
  }

  return [];
}

type AppointmentPreparationData = AppointmentPreparation['preparation_data'];
type AppointmentChecklistItem = AppointmentPreparation['checklist_items'][number];

interface AppointmentPreparationRow {
  id: string;
  title: string;
  status: string;
  notes: string | null;
  appointment_id: string | null;
  template_id: string | null;
  tenant_id: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  is_archived: boolean;
  archived_at: string | null;
  preparation_data: AppointmentPreparationData | null;
  checklist_items: AppointmentChecklistItem[] | null;
  shared_with: string[] | null;
}

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

export function useAppointmentPreparation(preparationId: string | undefined) {
  const queryClient = useQueryClient();
  const [preparation, setPreparation] = useState<AppointmentPreparation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const { user } = useAuth();

  const normalizePreparationData = (
    preparationData: AppointmentPreparationData | null | undefined
  ): AppointmentPreparationData => ({
    ...(preparationData ?? {}),
    social_media_planned: preparationData?.social_media_planned ?? false,
    press_planned: preparationData?.press_planned ?? false,
  });

  const fetchPreparation = async () => {
    if (!preparationId || !user) return;

    try {
      setLoading(true);
      setError(null);

      const { data, error: fetchError } = await supabase
        .from('appointment_preparations')
        .select('id, title, status, notes, appointment_id, template_id, tenant_id, created_by, created_at, updated_at, is_archived, archived_at, preparation_data, checklist_items, shared_with')
        .eq('id', preparationId)
        .single();

      if (fetchError) throw fetchError;

      if (data) {
        const row = data as AppointmentPreparationRow;
        setPreparation({
          id: row.id,
          title: row.title,
          status: row.status,
          notes: row.notes,
          appointment_id: row.appointment_id,
          template_id: row.template_id,
          tenant_id: row.tenant_id,
          created_by: row.created_by,
          created_at: row.created_at,
          updated_at: row.updated_at,
          is_archived: row.is_archived,
          archived_at: row.archived_at,
          preparation_data: normalizePreparationData(row.preparation_data ?? {}),
          checklist_items: row.checklist_items ?? [],
          shared_with: row.shared_with ?? [],
        });
      }
    } catch (err) {
      debugConsole.error('Error fetching preparation:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const updatePreparation = async (updates: Partial<AppointmentPreparation>) => {
    if (!preparationId || !user) return;
    if (Object.keys(updates).length === 0) { await fetchPreparation(); return; }

    try {
      setSaveStatus("saving");
      // Nur schreibbare Spalten in der Breite der Tabelle: appointment_id ist dort NOT NULL,
      // darum wird ein null-Wert ausgelassen statt die Spalte zu überschreiben.
      const asJson = (value: unknown): Json => value as Json;
      const updatePayload: Database["public"]["Tables"]["appointment_preparations"]["Update"] = {
        updated_at: new Date().toISOString(),
      };
      if (updates.title !== undefined) updatePayload.title = updates.title;
      if (updates.status !== undefined) updatePayload.status = updates.status;
      if (updates.notes !== undefined) updatePayload.notes = updates.notes;
      if (updates.is_archived !== undefined) updatePayload.is_archived = updates.is_archived;
      if (updates.archived_at !== undefined) updatePayload.archived_at = updates.archived_at;
      if (updates.template_id !== undefined) updatePayload.template_id = updates.template_id;
      if (updates.appointment_id) updatePayload.appointment_id = updates.appointment_id;
      if (updates.preparation_data !== undefined) updatePayload.preparation_data = asJson(updates.preparation_data) ?? {};
      if (updates.checklist_items !== undefined) updatePayload.checklist_items = asJson(updates.checklist_items) ?? [];
      if (updates.shared_with !== undefined) updatePayload.shared_with = updates.shared_with ?? [];

      // Optimistic local update — no refetch
      setPreparation(prev => prev ? { ...prev, ...updates, updated_at: new Date().toISOString() } : prev);

      const { error: updateError } = await supabase
        .from('appointment_preparations')
        .update(updatePayload)
        .eq('id', preparationId);

      if (updateError) throw updateError;
      void queryClient.invalidateQueries({ queryKey: ["appointment-briefing"] });
      setSaveStatus("saved");
      setLastSavedAt(new Date());
    } catch (err) {
      debugConsole.error('Error updating preparation:', err);
      setSaveStatus("error");
      // Rollback on error
      await fetchPreparation();
      throw err;
    }
  };

  const archivePreparation = async () => {
    if (!preparationId || !user) return;

    try {
      const { error: archiveError } = await supabase
        .from('appointment_preparations')
        .update({
          is_archived: true,
          archived_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', preparationId);

      if (archiveError) throw archiveError;
    } catch (err) {
      debugConsole.error('Error archiving preparation:', err);
      throw err;
    }
  };

  useEffect(() => {
    fetchPreparation();
  }, [preparationId, user]);

  return {
    preparation,
    loading,
    error,
    updatePreparation,
    archivePreparation,
    refetch: fetchPreparation,
    saveStatus,
    lastSavedAt,
  };
}
