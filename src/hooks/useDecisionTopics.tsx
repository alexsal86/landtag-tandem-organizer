import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from '@/utils/debugConsole';
import { notify } from "@/lib/notify";
import { useTenant } from "@/hooks/useTenant";
import { getActiveTenantScope } from "@/integrations/supabase/tenantScope";

type DecisionTopicRow = { topic_id: string | null };

export const useDecisionTopics = (decisionId: string | undefined) => {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const [assignedTopics, setAssignedTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchAssignedTopics = useCallback(async () => {
    if (!decisionId || !tenantId) {
      setAssignedTopics([]);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('task_decision_topics')
        .select('topic_id')
        .eq('tenant_id', tenantId)
        .eq('decision_id', decisionId);

      if (error) throw error;

      const topicIds = (data ?? []).flatMap((item: DecisionTopicRow) => item.topic_id ? [item.topic_id] : []);
      setAssignedTopics(topicIds);
    } catch (error) {
      debugConsole.error('Error fetching decision topics:', error);
    } finally {
      setLoading(false);
    }
  }, [decisionId, tenantId]);

  useEffect(() => {
    fetchAssignedTopics();
  }, [fetchAssignedTopics]);

  const assignTopic = async (topicId: string): Promise<boolean> => {
    if (!decisionId || !tenantId) return false;

    try {
      const { error } = await supabase
        .from('task_decision_topics')
        .insert([{
          decision_id: decisionId,
          topic_id: topicId,
          tenant_id: tenantId,
        }]);

      if (error) throw error;

      setAssignedTopics(prev => [...prev, topicId]);
      return true;
    } catch (error) {
      debugConsole.error('Error assigning topic:', error);
      notify.error("Fehler", {
        description: "Thema konnte nicht zugewiesen werden."
});
      return false;
    }
  };

  const removeTopic = async (topicId: string): Promise<boolean> => {
    if (!decisionId || !tenantId) return false;

    try {
      const { error } = await supabase
        .from('task_decision_topics')
        .delete()
        .eq('tenant_id', tenantId)
        .eq('decision_id', decisionId)
        .eq('topic_id', topicId);

      if (error) throw error;

      setAssignedTopics(prev => prev.filter(id => id !== topicId));
      return true;
    } catch (error) {
      debugConsole.error('Error removing topic:', error);
      notify.error("Fehler", {
        description: "Thema konnte nicht entfernt werden."
});
      return false;
    }
  };

  const setTopics = async (topicIds: string[]): Promise<boolean> => {
    if (!decisionId || !tenantId) return false;

    try {
      // Delete all existing topics
      const { error: deleteError } = await supabase
        .from('task_decision_topics')
        .delete()
        .eq('tenant_id', tenantId)
        .eq('decision_id', decisionId);

      if (deleteError) throw deleteError;

      // Insert new topics
      if (topicIds.length > 0) {
        const { error: insertError } = await supabase
          .from('task_decision_topics')
          .insert(topicIds.map((topicId: string) => ({
            decision_id: decisionId,
            topic_id: topicId,
            tenant_id: tenantId,
          })));

        if (insertError) throw insertError;
      }

      setAssignedTopics(topicIds);
      return true;
    } catch (error) {
      debugConsole.error('Error setting topics:', error);
      notify.error("Fehler", {
        description: "Themen konnten nicht aktualisiert werden."
});
      return false;
    }
  };

  return {
    assignedTopics,
    loading,
    assignTopic,
    removeTopic,
    setTopics,
    refreshTopics: fetchAssignedTopics
  };
};

// Utility function to save topics for a new decision
export const saveDecisionTopics = async (decisionId: string, topicIds: string[]): Promise<boolean> => {
  if (!decisionId || topicIds.length === 0) return true;
  const tenantId = getActiveTenantScope()?.tenantId;
  if (!tenantId) return false;

  try {
    const { error } = await supabase
      .from('task_decision_topics')
      .insert(topicIds.map((topicId: string) => ({
        decision_id: decisionId,
        topic_id: topicId,
        tenant_id: tenantId,
      })));

    if (error) throw error;
    return true;
  } catch (error) {
    debugConsole.error('Error saving decision topics:', error);
    return false;
  }
};
