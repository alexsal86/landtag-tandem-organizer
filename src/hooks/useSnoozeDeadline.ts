import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { getActiveTenantScope } from '@/integrations/supabase/tenantScope';
import type { DeadlineItem } from '@/types/dashboardDeadlines';
import { notify } from "@/lib/notify";
import { berlinDate, berlinDayKey, berlinStartOfDay, berlinWeekday } from '@/utils/berlinDate';

interface SnoozePayload {
  item: DeadlineItem;
  newDate: Date;
}

/** Zieltag als Berliner Kalendertag — nie vor heute. */
const snoozeDay = (newDate: Date): string => {
  const day = berlinDayKey(newDate);
  const today = berlinDayKey(new Date());
  return day < today ? today : day;
};

export const performSnooze = async ({ item, newDate }: SnoozePayload): Promise<void> => {
  if (!item.canSnooze) throw new Error('Keine Berechtigung zum Ändern dieser Frist.');
  // Never schedule into the past — clamp to today (Berlin calendar day) at minimum.
  const day = snoozeDay(newDate);
  // timestamptz-Spalten bekommen Berliner Mitternacht, damit die Anzeige denselben Tag zeigt.
  const instant = berlinStartOfDay(day);

  switch (item.type) {
    case 'task': {
      // tasks.due_date is a `date` column → YYYY-MM-DD
      const { error } = await supabase
        .from('tasks')
        .update({ due_date: day })
        .eq('id', item.id).eq('due_date', item.dueDate).select('id').single();
      if (error) throw error;
      return;
    }
    case 'note': {
      // quick_notes.follow_up_date is timestamptz
      const { error } = await supabase
        .from('quick_notes')
        .update({ follow_up_date: instant.toISOString() })
        .eq('id', item.id).eq('follow_up_date', item.dueDate).select('id').single();
      if (error) throw error;
      return;
    }
    case 'decision': {
      // task_decisions.response_deadline is timestamptz. Die Frist wird nur im
      // ausdrücklich aktiven Mandanten geändert, auch wenn die ID bereits bekannt ist.
      const tenantId = getActiveTenantScope()?.tenantId;
      if (!tenantId) throw new Error('Kein Mandant ausgewählt.');
      const { error } = await supabase
        .from('task_decisions')
        .update({ response_deadline: instant.toISOString() })
        .eq('tenant_id', tenantId).eq('id', item.id).eq('response_deadline', item.dueDate).select('id').single();
      if (error) throw error;
      return;
    }
    case 'case': {
      const { error, data } = await supabase.from('case_items').update({ due_at: instant.toISOString() }).eq('id', item.id).eq('due_at', item.dueDate).select('id').single();
      if (error || !data) throw error ?? new Error('Frist wurde zwischenzeitlich geändert.');
      return;
    }
    case 'caseAction': {
      const { error, data } = await supabase.from('case_items').update({ next_action_due_at: instant.toISOString() }).eq('id', item.id).eq('next_action_due_at', item.dueDate).select('id').single();
      if (error || !data) throw error ?? new Error('Frist wurde zwischenzeitlich geändert.');
      return;
    }
    case 'eventPlanning': {
      const { error, data } = await supabase.from('event_planning_timeline_assignments').update({ due_date: day }).eq('id', item.id).eq('due_date', item.dueDate).select('id').single();
      if (error || !data) throw error ?? new Error('Frist wurde zwischenzeitlich geändert.');
      return;
    }
    default:
      throw new Error(`Wiedervorlage für Typ "${item.type}" wird nicht unterstützt.`);
  }
};

export const useSnoozeDeadline = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: performSnooze,
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries();
      const day = snoozeDay(variables.newDate);
      notify.success(`Frist verschoben auf ${berlinWeekday(day)}, ${berlinDate(day)}`);
    },
    onError: (error: Error) => {
      notify.error(`Verschieben fehlgeschlagen: ${error.message}`);
    },
  });
};
