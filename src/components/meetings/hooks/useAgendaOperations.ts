import { resolveAgendaDrop } from "../agenda-editor/agendaDrop";
import type { AgendaResult } from "../AgendaResultEditor";
import type { Json, TablesUpdate } from "@/integrations/supabase/types";
import { useQueryClient } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { newlyCompletedMeetingCases } from "@/features/cases/items/workflow";
import { supabase } from "@/integrations/supabase/client";
import { systemAgendaOption } from "../systemAgendaRegistry";
import type { AgendaItem, SystemAgendaType } from "@/components/meetings/types";
import type { MeetingsDataReturn } from "./useMeetingsData";
import type { DropResult } from "@hello-pangea/dnd";
import { debugConsole } from "@/utils/debugConsole";
import { toast } from "@/hooks/use-toast";

type AgendaItemUpdate = TablesUpdate<'meeting_agenda_items'>;

const asJson = (value: unknown): Json => {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) return value.map(asJson);
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, asJson(entry)]));
  }
  return null;
};

const asNullableString = (value: unknown): string | null =>
  typeof value === 'string' ? value : value == null ? null : String(value);

const asNullableNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const asNullableStringArray = (value: unknown): string[] | null =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : null;

const toAgendaItemUpdate = (field: keyof AgendaItem, value: unknown): AgendaItemUpdate => {
  switch (field) {
    case 'title':
      return { title: typeof value === 'string' ? value : String(value ?? '') };
    case 'description':
      return { description: asNullableString(value) };
    case 'assigned_to':
      return { assigned_to: asNullableStringArray(value) };
    case 'notes':
      return { notes: asNullableString(value) };
    case 'is_completed':
      return { is_completed: Boolean(value) };
    case 'is_recurring':
      return { is_recurring: Boolean(value) };
    case 'duration_minutes':
      return { duration_minutes: asNullableNumber(value) };
    case 'result_text':
      return { result_text: asNullableString(value) };
    case 'result_html':
      return { result_html: asNullableString(value) };
    case 'order_index':
      return { order_index: typeof value === 'number' ? value : Number(value ?? 0) };
    case 'task_id':
      return { task_id: asNullableString(value) };
    case 'parent_id':
      return { parent_id: asNullableString(value) };
    case 'carry_over_to_next':
      return { carry_over_to_next: value == null ? null : Boolean(value) };
    case 'is_optional':
      return { is_optional: value == null ? null : Boolean(value) };
    case 'is_visible':
      return { is_visible: value == null ? null : Boolean(value) };
    case 'system_type':
      return { system_type: asNullableString(value) };
    case 'timer_started_at':
      return { timer_started_at: asNullableString(value) };
    case 'actual_minutes':
      return { actual_minutes: typeof value === 'number' ? value : Number(value ?? 0) };
    case 'file_path':
      return { file_path: asNullableString(value) };
    case 'icon_config':
      return { icon_config: value == null ? null : asJson(value) };
    case 'carried_over_from':
      return { carried_over_from: asNullableString(value) };
    case 'carryover_notes':
      return { carryover_notes: asNullableString(value) };
    case 'original_meeting_date':
      return { original_meeting_date: asNullableString(value) };
    case 'original_meeting_title':
      return { original_meeting_title: asNullableString(value) };
    case 'source_meeting_id':
      return { source_meeting_id: asNullableString(value) };
    case 'meeting_id':
      return { meeting_id: String(value ?? '') };
    default:
      throw new Error(`Feld ${String(field)} kann nicht direkt gespeichert werden.`);
  }
};

type AgendaOpsDeps = Pick<MeetingsDataReturn,
  'selectedMeeting' | 'activeMeeting' | 'agendaItems' | 'setAgendaItems' | 'setActiveMeeting' |
  'user' | 'toast' | 'taskDocuments' | 'agendaDocuments' | 'setAgendaDocuments' |
  'profiles' | 'loadAgendaItems' | 'updateTimeouts' | 'uploadAgendaDocument'
>;

export function useAgendaOperations(deps: AgendaOpsDeps) {
  const queryClient = useQueryClient();
  const { currentTenant } = useTenant();
  const {
    selectedMeeting, activeMeeting, agendaItems, setAgendaItems, setActiveMeeting,
    user, toast, taskDocuments, agendaDocuments, setAgendaDocuments,
    profiles, loadAgendaItems, updateTimeouts, uploadAgendaDocument,
  } = deps;

  const updateAgendaItemResult = async (itemId: string, field: 'carry_over_to_next' | 'result_text' | string, value: unknown) => {
    const previousItem = agendaItems.find((item) => item.id === itemId);
    const richResult = field === 'agenda_result' ? value as AgendaResult : null;
    const persist = async () => {
      // Compare with saved results: the local state may already include a later, debounced edit.
      let savedResults = previousItem?.result_text ?? null;
      if (field === 'result_text' && previousItem?.system_type === 'case_items') {
        const { data, error: readError } = await supabase.from('meeting_agenda_items').select('result_text').eq('id', itemId).single();
        if (readError) throw readError;
        savedResults = data.result_text;
      }
      let patch: TablesUpdate<'meeting_agenda_items'>;
      if (richResult) {
        patch = richResult;
      } else if ((field === 'result_text' || field === 'notes' || field === 'description') && (typeof value === 'string' || value === null)) {
        patch = { [field]: value };
      } else if (field === 'carry_over_to_next' && typeof value === 'boolean') {
        patch = { carry_over_to_next: value };
      } else {
        throw new Error('Ungültiges Ergebnisfeld');
      }
      const { error } = await supabase.from('meeting_agenda_items').update(patch).eq('id', itemId);
      if (error) throw error;
      if (field === 'result_text' && previousItem?.system_type === 'case_items' && typeof value === 'string' && currentTenant?.id) {
        const completedIds = newlyCompletedMeetingCases(savedResults, value);
        const meetingId = previousItem.meeting_id || activeMeeting?.id || selectedMeeting?.id;
        if (completedIds.length && meetingId) {
          const { error: caseError } = await supabase.from('case_items')
            .update({ pending_for_jour_fixe: false, meeting_id: meetingId })
            .eq('tenant_id', currentTenant.id).eq('pending_for_jour_fixe', true)
            .or(`meeting_id.is.null,meeting_id.eq.${meetingId}`).in('id', completedIds);
          if (caseError) throw caseError;
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['case-workflow', currentTenant?.id] });
      // Die Geburtstags-Jour-fixe-Zuordnung liegt in result_text dieses Systempunkts; ohne
      // Invalidierung bliebe die Dashboard-Karte bis zum Ablauf ihrer langen staleTime veraltet.
      if (field === 'result_text' && previousItem?.system_type === 'birthdays') {
        void queryClient.invalidateQueries({ queryKey: ['dashboard-birthday-planning'] });
      }
    };
    setAgendaItems(prev => prev.map(item => item.id === itemId ? { ...item, ...(richResult ?? { [field]: value }) } : item));
    if (['agenda_result', 'result_text', 'notes', 'description', 'carry_over_to_next'].includes(field)) {
      const timeoutKey = `${itemId}-${richResult ? 'result_text' : field}`;
      if (updateTimeouts.current[timeoutKey]) clearTimeout(updateTimeouts.current[timeoutKey]);
      updateTimeouts.current[timeoutKey] = setTimeout(async () => {
        try {
          await persist();
        } catch (error) {
          debugConsole.error('Error updating agenda item:', error);
          toast({ title: "Fehler", description: "Die Änderung konnte nicht gespeichert werden.", variant: "destructive" });
        }
      }, 500);
    }
  };

  const addAgendaItem = () => {
    if (!selectedMeeting?.id) return;
    const localKey = `local-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
    const newItem: AgendaItem = {
      title: "", description: "", assigned_to: [], notes: "", duration_minutes: 10,
      is_completed: false, is_recurring: false, order_index: agendaItems.length, localKey,
    };
    const next = [...agendaItems, newItem].map((it, idx) => ({ ...it, order_index: idx }));
    setAgendaItems(next);
  };

  const addSystemAgendaItem = async (systemType: SystemAgendaType, parentItem?: AgendaItem) => {
    if (!selectedMeeting?.id) return;
    if (agendaItems.some(i => i.system_type === systemType)) {
      toast({ title: "Bereits vorhanden", description: "Dieser dynamische Punkt ist bereits in der Agenda.", variant: "destructive" });
      return;
    }
    const title = systemAgendaOption(systemType)?.label || systemType;
    try {
      let parentId: string | null = null;
      let parentIndex = -1;
      if (parentItem) {
        parentId = parentItem.id || null;
        parentIndex = agendaItems.findIndex(item => item.id === parentItem.id || item.localKey === parentItem.localKey);
        if (!parentId) {
          const { data: parentData, error: parentError } = await supabase
            .from('meeting_agenda_items').insert([{
              meeting_id: selectedMeeting.id, title: parentItem.title, description: parentItem.description || null,
              order_index: parentItem.order_index, duration_minutes: parentItem.duration_minutes ?? null, is_completed: false, is_recurring: false,
            }]).select().single();
          if (parentError) throw parentError;
          parentId = parentData.id;
          const updatedItems = [...agendaItems];
          updatedItems[parentIndex] = { ...parentItem, id: parentId, localKey: parentId } as typeof parentItem;
          setAgendaItems(updatedItems);
        }
      }

      let insertIndex: number;
      if (parentItem && parentIndex !== -1) {
        insertIndex = parentIndex + 1;
        const parentKey = parentItem.id || parentItem.localKey;
        while (insertIndex < agendaItems.length && 
               (agendaItems[insertIndex].parent_id === parentId || agendaItems[insertIndex].parentLocalKey === parentKey)) {
          insertIndex++;
        }
      } else {
        insertIndex = agendaItems.length;
      }

      const { data: savedItem, error } = await supabase
        .from('meeting_agenda_items').insert([{
          meeting_id: selectedMeeting.id, title: title, description: null,
          system_type: systemType, parent_id: parentId, order_index: insertIndex, duration_minutes: parentItem ? null : 10,
          is_completed: false, is_recurring: false, is_visible: true,
        }]).select().single();
      if (error) throw error;

      const newItem: AgendaItem = { ...savedItem, carry_over_to_next: savedItem.carry_over_to_next ?? undefined, localKey: savedItem.id, parentLocalKey: parentId || undefined };
      const next = [...agendaItems];
      next.splice(insertIndex, 0, newItem);
      const reindexed = next.map((it, idx) => ({ ...it, order_index: idx }));
      setAgendaItems(reindexed);

      for (const item of reindexed) {
        if (item.id && item.id !== savedItem.id) {
          await supabase.from('meeting_agenda_items').update({ order_index: item.order_index }).eq('id', item.id);
        }
      }
      toast({ title: "Dynamischer Punkt hinzugefügt", description: `"${title}" wurde zur Agenda hinzugefügt.` });
    } catch (error) {
      debugConsole.error('Error saving system agenda item:', error);
      toast({ title: "Fehler", description: "Der dynamische Punkt konnte nicht gespeichert werden.", variant: "destructive" });
    }
  };

  const updateAgendaItem = async (index: number, field: keyof AgendaItem, value: unknown) => {
    let normalizedValue = value;
    if (field === 'assigned_to' && Array.isArray(value)) normalizedValue = value.flat();

    const previousAgendaItems = [...agendaItems];
    const previousItem = previousAgendaItems[index] ? { ...previousAgendaItems[index] } : null;
    const updated = [...agendaItems];
    updated[index] = { ...updated[index], [field]: normalizedValue };
    setAgendaItems(updated);

    if (updated[index].id && selectedMeeting?.id) {
      try {
        let dbValue = normalizedValue;
        if (field === 'assigned_to') {
          dbValue = normalizedValue && Array.isArray(normalizedValue) && normalizedValue.length > 0 ? normalizedValue.flat() : null;
        }

        const persistUpdate = async () => {
          const { error } = await supabase
            .from('meeting_agenda_items')
            .update(toAgendaItemUpdate(field, dbValue))
            .eq('id', updated[index].id!);
          if (error) throw error;
        };

        let retries = 2;
        while (true) {
          try {
            await persistUpdate();
            break;
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            const isRetryable = /failed to fetch|network|timeout|temporar/i.test(errorMessage);
            if (!isRetryable || retries === 0) throw error;
            const delayMs = (3 - retries) * 300;
            await new Promise(resolve => setTimeout(resolve, delayMs));
            retries -= 1;
          }
        }

        if (activeMeeting && activeMeeting.id === selectedMeeting.id) {
          loadAgendaItems(selectedMeeting.id);
        }
      } catch (error) {
        debugConsole.error('Auto-save error:', error);
        if (previousItem) {
          const rollbackItems = [...previousAgendaItems];
          rollbackItems[index] = previousItem;
          setAgendaItems(rollbackItems);
        } else {
          setAgendaItems(previousAgendaItems);
        }

        const errorMessage = error instanceof Error ? error.message : String(error);
        const isConflictError = /conflict|409|stale/i.test(errorMessage);
        if (isConflictError) {
          await loadAgendaItems(selectedMeeting.id);
        }

        toast({
          title: 'Speichern fehlgeschlagen',
          description: isConflictError
            ? 'Die Agenda wurde zwischenzeitlich geändert. Wir haben die aktuellen Daten neu geladen.'
            : 'Die Änderung konnte nicht gespeichert werden. Lokale Änderungen wurden zurückgesetzt.',
          variant: 'destructive',
        });
      }
    }
  };

  const saveAgendaItems = async () => {
    if (!selectedMeeting?.id) return false;

    const toDbPayload = (item: AgendaItem, orderIndex: number, parentId: string | null = null) => ({
      meeting_id: selectedMeeting.id!,
      title: item.title || '',
      description: item.description ?? null,
      assigned_to: Array.isArray(item.assigned_to) && item.assigned_to.length > 0 ? item.assigned_to.filter(Boolean) : null,
      notes: item.notes || null,
      is_completed: Boolean(item.is_completed),
      is_recurring: Boolean(item.is_recurring),
      task_id: item.task_id || null,
      order_index: orderIndex,
      parent_id: parentId,
      duration_minutes: parentId ? null : (item.duration_minutes ?? null),
      icon_config: item.icon_config ?? null,
      carry_over_to_next: item.carry_over_to_next ?? false,
      result_text: item.result_text ?? null,
      result_html: item.result_html ?? null,
      system_type: item.system_type || null,
      is_optional: Boolean(item.is_optional),
      is_visible: item.is_visible !== false,
    });

    try {
      const ordered = agendaItems
        .filter(item => item.title.trim())
        .map((item, index) => ({ ...item, order_index: index }));

      const { data: existingRows, error: existingError } = await supabase
        .from('meeting_agenda_items')
        .select('id')
        .eq('meeting_id', selectedMeeting.id);
      if (existingError) throw existingError;

      const existingIds = new Set<string>((existingRows || []).map((row) => row.id));
      const incomingIds = new Set<string>(ordered.map(item => item.id).filter((id): id is string => Boolean(id)));
      const idsToDelete = [...existingIds].filter(id => !incomingIds.has(id)) as string[];

      const getStableKey = (item: AgendaItem) => item.id || item.localKey || `${item.title}-${item.order_index}`;
      const parentItems = ordered.filter(item => !(item.parent_id || item.parentLocalKey));
      const childItems = ordered.filter(item => item.parent_id || item.parentLocalKey);
      const persistedIdByStableKey = new Map<string, string>();

      for (const parent of parentItems) {
        const payload = toDbPayload(parent, parent.order_index, null);
        if (parent.id) {
          const { data, error } = await supabase
            .from('meeting_agenda_items')
            .upsert({ id: parent.id, ...payload }, { onConflict: 'id' })
            .select('id')
            .single();
          if (error) throw error;
          persistedIdByStableKey.set(getStableKey(parent), data.id);
          persistedIdByStableKey.set(parent.id, data.id);
        } else {
          const { data, error } = await supabase
            .from('meeting_agenda_items')
            .insert(payload)
            .select('id')
            .single();
          if (error) throw error;
          persistedIdByStableKey.set(getStableKey(parent), data.id);
          if (parent.localKey) persistedIdByStableKey.set(parent.localKey, data.id);
        }
      }

      for (const child of childItems) {
        const parentRef = child.parent_id || child.parentLocalKey || null;
        const resolvedParentId = parentRef ? persistedIdByStableKey.get(parentRef) || child.parent_id || null : null;
        const payload = toDbPayload(child, child.order_index, resolvedParentId);

        if (child.id) {
          const { data, error } = await supabase
            .from('meeting_agenda_items')
            .upsert({ id: child.id, ...payload }, { onConflict: 'id' })
            .select('id')
            .single();
          if (error) throw error;
          persistedIdByStableKey.set(getStableKey(child), data.id);
          persistedIdByStableKey.set(child.id, data.id);
        } else {
          const { data, error } = await supabase
            .from('meeting_agenda_items')
            .insert(payload)
            .select('id')
            .single();
          if (error) throw error;
          persistedIdByStableKey.set(getStableKey(child), data.id);
          if (child.localKey) persistedIdByStableKey.set(child.localKey, data.id);
        }
      }

      if (idsToDelete.length > 0) {
        const { error: deleteError } = await supabase
          .from('meeting_agenda_items')
          .delete()
          .in('id', idsToDelete);
        if (deleteError) throw deleteError;
      }

      toast({ title: 'Agenda gespeichert', description: 'Die Agenda wurde erfolgreich gespeichert.' });
      if (activeMeeting && activeMeeting.id === selectedMeeting.id) {
        await loadAgendaItems(selectedMeeting.id);
      }
      return true;
    } catch (error: unknown) {
      debugConsole.error('Error saving agenda:', error);
      const msg = error instanceof Error ? error.message : '';
      let errorMessage = 'Die Agenda konnte nicht gespeichert werden.';
      if (msg.includes('invalid input syntax for type json')) errorMessage = 'Ungültiges Datenformat. Bitte prüfen Sie die Eingaben.';
      else if (msg.includes('Failed to fetch')) errorMessage = 'Netzwerkfehler. Die Änderungen werden beim nächsten Laden synchronisiert.';
      toast({ title: 'Fehler beim Speichern', description: errorMessage, variant: 'destructive' });
      return false;
    }
  };

  const addTaskToAgenda = async (task: { id: string; title: string; description?: string | null; assigned_to?: string | null; user_id?: string | null }, parentItem: AgendaItem, parentIndex: number) => {
    if (!selectedMeeting?.id) return;
    const showTaskSelectorRef = { current: null };
    try {
      let parentId = parentItem.id;
      if (!parentId) {
        const { data: parentData, error: parentError } = await supabase
          .from('meeting_agenda_items').insert([{
            meeting_id: selectedMeeting.id, title: parentItem.title, description: parentItem.description || null,
            order_index: parentItem.order_index, duration_minutes: parentItem.duration_minutes ?? null, is_completed: false, is_recurring: false,
          }]).select().single();
        if (parentError) throw parentError;
        parentId = parentData.id;
        const updatedItems = [...agendaItems];
        updatedItems[parentIndex] = { ...parentItem, id: parentId };
        setAgendaItems(updatedItems);
      }

      const taskDocs = taskDocuments[task.id] || [];
      let documentPath = taskDocs.length > 0 ? taskDocs[0].file_path : null;
      const taskOwner = task.assigned_to || task.user_id || user?.id;

      const { data: taskData, error: taskError } = await supabase
        .from('meeting_agenda_items').insert([{
          meeting_id: selectedMeeting.id, title: task.title, description: task.description || null,
          task_id: task.id, parent_id: parentId, order_index: parentIndex + 1,
          is_completed: false, is_recurring: false, file_path: documentPath,
          assigned_to: taskOwner ? [taskOwner] : null,
        }]).select().single();
      if (taskError) throw taskError;

      const newSubItem: AgendaItem = { ...taskData, carry_over_to_next: taskData.carry_over_to_next ?? undefined, localKey: taskData.id, parentLocalKey: parentId };
      const updatedItems = [...agendaItems];
      updatedItems.splice(parentIndex + 1, 0, newSubItem);
      const reindexedItems = updatedItems.map((item, idx) => ({ ...item, order_index: idx }));
      setAgendaItems(reindexedItems);

      for (const item of reindexedItems) {
        if (item.id && item.id !== taskData.id) {
          await supabase.from('meeting_agenda_items').update({ order_index: item.order_index }).eq('id', item.id);
        }
      }
      if (activeMeeting && activeMeeting.id === selectedMeeting.id) {
        await loadAgendaItems(selectedMeeting.id);
      }
      toast({ title: "Aufgabe hinzugefügt", description: `"${task.title}" wurde als Unterpunkt zu "${parentItem.title}" hinzugefügt.` });
    } catch (error) {
      debugConsole.error('Error saving task to agenda:', error);
      toast({ title: "Fehler", description: "Aufgabe konnte nicht gespeichert werden.", variant: "destructive" });
    }
  };

  const addSubItem = async (parent: AgendaItem, title: string) => {
    if (!selectedMeeting?.id) return;
    try {
      let parentId = parent.id;
      const parentIndex = agendaItems.findIndex(item => item.localKey === parent.localKey || item.id === parent.id);
      if (!parentId) {
        const { data: parentData, error: parentError } = await supabase
          .from('meeting_agenda_items').insert([{
            meeting_id: selectedMeeting.id, title: parent.title, description: parent.description || null,
            order_index: parent.order_index, is_completed: false, is_recurring: false,
          }]).select().single();
        if (parentError) throw parentError;
        parentId = parentData.id;
        const updatedItems = [...agendaItems];
        updatedItems[parentIndex] = { ...parent, id: parentId };
        setAgendaItems(updatedItems);
      }

      const { data: subItemData, error: subItemError } = await supabase
        .from('meeting_agenda_items').insert([{
          meeting_id: selectedMeeting.id, title: title || '', description: null,
          parent_id: parentId, order_index: parentIndex + 1, is_completed: false, is_recurring: false,
          assigned_to: user?.id ? [user.id] : null,
        }]).select().single();
      if (subItemError) throw subItemError;

      const newSubItem: AgendaItem = { ...subItemData, localKey: subItemData.id, parentLocalKey: parentId };
      const updatedItems = [...agendaItems];
      updatedItems.splice(parentIndex + 1, 0, newSubItem);
      const reindexedItems = updatedItems.map((item, idx) => ({ ...item, order_index: idx }));
      setAgendaItems(reindexedItems);

      for (const item of reindexedItems) {
        if (item.id && item.id !== subItemData.id) {
          await supabase.from('meeting_agenda_items').update({ order_index: item.order_index }).eq('id', item.id);
        }
      }
      if (activeMeeting && activeMeeting.id === selectedMeeting.id) {
        await loadAgendaItems(selectedMeeting.id);
      }
      toast({ title: "Unterpunkt hinzugefügt", description: `Unterpunkt wurde zu "${parent.title}" hinzugefügt.` });
    } catch (error) {
      debugConsole.error('Error saving sub-item:', error);
      toast({ title: "Fehler", description: "Unterpunkt konnte nicht gespeichert werden.", variant: "destructive" });
    }
  };

  const deleteAgendaItem = async (item: AgendaItem, index: number) => {
    if (!selectedMeeting?.id) return;
    const previousItems = [...agendaItems];
    const updatedItems = agendaItems.filter((_, i) => i !== index);
    const reindexedItems = updatedItems.map((it, idx) => ({ ...it, order_index: idx }));
    setAgendaItems(reindexedItems);

    if (item.id) {
      try {
        const { error } = await supabase.from('meeting_agenda_items').delete().eq('id', item.id);
        if (error) {
          const errorMessage = error.message || '';
          const isNetworkError = errorMessage.includes('Failed to fetch') || errorMessage.includes('NetworkError') || errorMessage.includes('TypeError');
          if (!isNetworkError) {
            setAgendaItems(previousItems);
            toast({ title: "Fehler beim Löschen", description: "Der Agenda-Punkt konnte nicht gelöscht werden.", variant: "destructive" });
            return;
          }
        }
        toast({ title: "Punkt gelöscht", description: "Der Agenda-Punkt wurde erfolgreich gelöscht." });
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : '';
        const isNetworkError = errorMessage.includes('Failed to fetch') || errorMessage.includes('NetworkError') || errorMessage.includes('TypeError');
        if (!isNetworkError) {
          setAgendaItems(previousItems);
          toast({ title: "Fehler beim Löschen", description: "Der Agenda-Punkt konnte nicht gelöscht werden.", variant: "destructive" });
        }
      }
    }
  };

  const toggleOptionalItemVisibility = async (itemId: string, currentVisibility: boolean) => {
    try {
      const newVisibility = !currentVisibility;
      const { error } = await supabase.from('meeting_agenda_items').update({ is_visible: newVisibility }).eq('id', itemId);
      if (error) throw error;
      setAgendaItems(prev => prev.map(item => item.id === itemId ? { ...item, is_visible: newVisibility } : item));
      toast({
        title: newVisibility ? "Punkt aktiviert" : "Punkt ausgeblendet",
        description: newVisibility ? "Der optionale Punkt wird nun angezeigt." : "Der optionale Punkt wurde ausgeblendet.",
      });
    } catch (error) {
      debugConsole.error('Error toggling visibility:', error);
      toast({ title: "Fehler", description: "Sichtbarkeit konnte nicht geändert werden.", variant: "destructive" });
    }
  };

  const onDragEnd = async (result: DropResult, hiddenItems?: ReadonlySet<AgendaItem>) => {
    if (result.reason === "CANCEL") return;
    const drop = resolveAgendaDrop(agendaItems, result, hiddenItems);
    if (!drop) return;
    const previousItems = agendaItems;
    const reorderedItems = drop.items;

    setAgendaItems(reorderedItems);

    if (activeMeeting?.id === selectedMeeting?.id) {
      setActiveMeeting((prev) => (prev ? { ...prev } : prev));
    }

    if (selectedMeeting?.id) {
      try {
        const existingItems = reorderedItems.filter(
          (item) => item.id && !(item.parentLocalKey && !item.parent_id),
        );
        if (existingItems.length > 0) {
          const { error } = await supabase.from("meeting_agenda_items").upsert(
            existingItems.map((item) => ({
              id: item.id!,
              order_index: item.order_index,
              meeting_id: selectedMeeting.id!,
              title: item.title,
              description: item.description || "",
              assigned_to: Array.isArray(item.assigned_to)
                ? item.assigned_to
                : item.assigned_to
                  ? [item.assigned_to]
                  : [],
              parent_id: item.parent_id,
              duration_minutes: item.duration_minutes ?? null,
              updated_at: new Date().toISOString(),
            })),
            { onConflict: "id" },
          );
          if (error) throw error;
        }
        if (
          activeMeeting &&
          activeMeeting.id === selectedMeeting.id &&
          !reorderedItems.some((item) => item.parentLocalKey && !item.parent_id)
        ) {
          loadAgendaItems(selectedMeeting.id);
        }
      } catch (error) {
        setAgendaItems(previousItems);
        debugConsole.error("Error updating order:", error);
        toast({
          title: "Fehler",
          description: "Die neue Reihenfolge konnte nicht gespeichert werden.",
          variant: "destructive",
        });
      }
    }
  };

  return {
    updateAgendaItemResult,
    addAgendaItem,
    addSystemAgendaItem,
    updateAgendaItem,
    saveAgendaItems,
    addTaskToAgenda,
    addSubItem,
    deleteAgendaItem,
    toggleOptionalItemVisibility,
    onDragEnd,
  };
}
