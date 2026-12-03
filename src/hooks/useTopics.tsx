import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { debugConsole } from '@/utils/debugConsole';
import { notify } from "@/lib/notify";

export interface Topic {
  id: string;
  name: string;
  label: string;
  icon: string | null;
  color: string | null;
  description: string | null;
  order_index: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export const useTopics = () => {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const { currentTenant } = useTenant();
  const requestVersion = useRef(0);
  const [loadedTenantId,setLoadedTenantId] = useState<string|null>(null);

  const fetchTopics = useCallback(async () => {
    const version = ++requestVersion.current;
    if (!currentTenant?.id) {setTopics([]);setLoadedTenantId(null);setLoading(false);return;}
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('topics')
        .select('id, name, label, icon, color, description, order_index, is_active, created_at, updated_at')
        .eq('tenant_id',currentTenant.id)
        .order('order_index');

      if (version !== requestVersion.current) return;
      if (error) {
        debugConsole.error('Error fetching topics:', error);
        return;
      }

      setTopics(data || []);
      setLoadedTenantId(currentTenant.id);
    } catch (error) {
      debugConsole.error('Error in fetchTopics:', error);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [currentTenant?.id]);

  useEffect(() => {
    void fetchTopics();
  }, [fetchTopics]);

  const createTopic = async (topicData: Partial<Topic>) => {
    if (!topicData.name || !topicData.label) {
      notify.error("Fehler", {
        description: "Name und Label sind Pflichtfelder."
});
      return null;
    }
    if (!currentTenant) return null;

    try {
      const maxOrderIndex = topics.length > 0 
        ? Math.max(...topics.map(t => t.order_index)) + 1 
        : 0;

      const { data, error } = await supabase
        .from('topics')
        .insert([{
          name: topicData.name,
          label: topicData.label,
          icon: topicData.icon || 'Tag',
          color: topicData.color || '#3b82f6',
          description: topicData.description,
          order_index: maxOrderIndex,
          is_active: true,
          tenant_id: currentTenant.id,
        }])
        .select()
        .single();

      if (error) throw error;

      setTopics(prev => [...prev, data]);
      notify.success("Thema erstellt", { description: `"${topicData.label}" wurde hinzugefügt.` 
});
      return data;
    } catch (error: unknown) {
      debugConsole.error('Error creating topic:', error);
      notify.actionError("Thema erstellen", {
        error,
        impact: "Das Thema wurde nicht angelegt.",
        nextStep: "Prüfen Sie Name und Farbe und versuchen Sie es erneut.",
      });
      return null;
    }
  };

  const updateTopic = async (id: string, updates: Partial<Topic>) => {
    try {
      const { data, error } = await supabase
        .from('topics')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      setTopics(prev => prev.map(t => t.id === id ? data : t));
      notify.success("Thema aktualisiert");
      return data;
    } catch (error: unknown) {
      debugConsole.error('Error updating topic:', error);
      notify.actionError("Thema aktualisieren", {
        error,
        impact: "Die Änderung wurde nicht gespeichert.",
        nextStep: "Laden Sie die Themen neu und versuchen Sie es erneut.",
      });
      return null;
    }
  };

  const deleteTopic = async (id: string) => {
    try {
      const { error } = await supabase
        .from('topics')
        .delete()
        .eq('id', id);

      if (error) throw error;

      setTopics(prev => prev.filter(t => t.id !== id));
      notify.success("Thema gelöscht");
      return true;
    } catch (error: unknown) {
      debugConsole.error('Error deleting topic:', error);
      notify.actionError("Thema löschen", {
        error,
        impact: "Das Thema bleibt bestehen.",
        nextStep: "Laden Sie die Themen neu und versuchen Sie es erneut.",
      });
      return false;
    }
  };

  const toggleActive = async (id: string, is_active: boolean) => {
    return updateTopic(id, { is_active });
  };

  const updateOrder = async (orderedTopics: { id: string; order_index: number }[]) => {
    try {
      for (const topic of orderedTopics) {
        await supabase
          .from('topics')
          .update({ order_index: topic.order_index })
          .eq('id', topic.id);
      }
      await fetchTopics();
    } catch (error) {
      debugConsole.error('Error updating order:', error);
    }
  };

  const getActiveTopics = () => topics.filter(t => t.is_active);

  /** Find or create a topic by its label; the module enforces the creation policy. */
  const quickCreateTopic = async (label: string, module?: string): Promise<string | null> => {
    if (!currentTenant) return null;
    const { data, error } = await supabase.rpc('ensure_topic', {
      p_tenant: currentTenant.id,
      p_label: label,
      ...(module ? { p_module: module } : {}),
    });
    if (error || !data) {
      notify.actionError("Thema anlegen", {
        error,
        impact: "Das Thema wurde nicht angelegt.",
        nextStep: "Prüfen Sie die Bezeichnung und versuchen Sie es erneut.",
      });
      return null;
    }
    await fetchTopics();
    return data as string;
  };

  /** Admins: merge source into target; all links move along. */
  const mergeTopics = async (sourceId: string, targetId: string) => {
    const { error } = await supabase.rpc('merge_topics', { p_source: sourceId, p_target: targetId });
    if (error) {
      notify.actionError("Themen zusammenführen", {
        error,
        impact: "Die Themen wurden nicht zusammengeführt und bleiben getrennt.",
        nextStep: "Laden Sie die Themen neu und versuchen Sie es erneut.",
      });
      return false;
    }
    notify.success("Themen zusammengeführt");
    await fetchTopics();
    return true;
  };

  return {
    topics: loadedTenantId === currentTenant?.id ? topics : [],
    loading,
    fetchTopics,
    createTopic,
    updateTopic,
    deleteTopic,
    toggleActive,
    updateOrder,
    getActiveTopics,
    quickCreateTopic,
    mergeTopics,
  };
};

// Hook for managing topics on a specific entity
export const useCaseFileTopics = (caseFileId: string | undefined) => {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id ?? null;
  const [assignedTopics, setAssignedTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchAssignedTopics = useCallback(async () => {
    if (!caseFileId) return;
    
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('case_file_topics')
        .select('topic_id')
        .eq('case_file_id', caseFileId);

      if (error) throw error;
      setAssignedTopics(data?.flatMap(t => t.topic_id ? [t.topic_id] : []) || []);
    } catch (error) {
      debugConsole.error('Error fetching case file topics:', error);
    } finally {
      setLoading(false);
    }
  }, [caseFileId]);

  useEffect(() => {
    fetchAssignedTopics();
  }, [fetchAssignedTopics]);

  const assignTopic = async (topicId: string) => {
    if (!caseFileId || !tenantId) return false;

    try {
      const { error } = await supabase
        .from('case_file_topics')
        .insert([{ case_file_id: caseFileId, topic_id: topicId, tenant_id: tenantId }]);

      if (error) throw error;
      setAssignedTopics(prev => [...prev, topicId]);
      return true;
    } catch (error) {
      debugConsole.error('Error assigning topic:', error);
      return false;
    }
  };

  const removeTopic = async (topicId: string) => {
    if (!caseFileId) return false;

    try {
      const { error } = await supabase
        .from('case_file_topics')
        .delete()
        .eq('case_file_id', caseFileId)
        .eq('topic_id', topicId);

      if (error) throw error;
      setAssignedTopics(prev => prev.filter(id => id !== topicId));
      return true;
    } catch (error) {
      debugConsole.error('Error removing topic:', error);
      return false;
    }
  };

  const setTopics = async (topicIds: string[]) => {
    if (!caseFileId || !tenantId) return false;

    try {
      // Remove all existing
      await supabase
        .from('case_file_topics')
        .delete()
        .eq('case_file_id', caseFileId);

      // Add new ones
      if (topicIds.length > 0) {
        const { error } = await supabase
          .from('case_file_topics')
          .insert(topicIds.map(topic_id => ({ case_file_id: caseFileId, topic_id, tenant_id: tenantId })));

        if (error) throw error;
      }

      setAssignedTopics(topicIds);
      return true;
    } catch (error) {
      debugConsole.error('Error setting topics:', error);
      return false;
    }
  };

  return {
    assignedTopics,
    loading,
    assignTopic,
    removeTopic,
    setTopics,
    refreshTopics: fetchAssignedTopics,
  };
};
