import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from '@/hooks/useTenant';
import { debugConsole } from '@/utils/debugConsole';
import { notify } from "@/lib/notify";

export const useKnowledgeDocumentTopics = (documentId: string | undefined) => {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id ?? null;
  const [assignedTopics, setAssignedTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchAssignedTopics = useCallback(async () => {
    if (!documentId) return;
    
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('knowledge_document_topics')
        .select('topic_id')
        .eq('document_id', documentId);

      if (error) throw error;
      setAssignedTopics(data?.map((t: { topic_id: string }) => t.topic_id) || []);
    } catch (error) {
      debugConsole.error('Error fetching knowledge document topics:', error);
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    fetchAssignedTopics();
  }, [fetchAssignedTopics]);

  const assignTopic = async (topicId: string) => {
    if (!documentId || !tenantId) return false;

    try {
      const { error } = await supabase
        .from('knowledge_document_topics')
        .insert([{ document_id: documentId, topic_id: topicId, tenant_id: tenantId }]);

      if (error) throw error;
      setAssignedTopics(prev => [...prev, topicId]);
      return true;
    } catch (error) {
      debugConsole.error('Error assigning topic:', error);
      notify.actionError("Thema zuordnen", {
        error,
        impact: "Die Zuordnung wurde nicht gespeichert.",
        nextStep: "Laden Sie das Dokument neu und versuchen Sie es erneut.",
      });
      return false;
    }
  };

  const removeTopic = async (topicId: string) => {
    if (!documentId) return false;

    try {
      const { error } = await supabase
        .from('knowledge_document_topics')
        .delete()
        .eq('document_id', documentId)
        .eq('topic_id', topicId);

      if (error) throw error;
      setAssignedTopics(prev => prev.filter(id => id !== topicId));
      return true;
    } catch (error) {
      debugConsole.error('Error removing topic:', error);
      notify.actionError("Thema entfernen", {
        error,
        impact: "Das Thema blieb zugeordnet.",
        nextStep: "Laden Sie das Dokument neu und versuchen Sie es erneut.",
      });
      return false;
    }
  };

  const setTopics = async (topicIds: string[]) => {
    if (!documentId || !tenantId) return false;

    try {
      // Remove all existing
      await supabase
        .from('knowledge_document_topics')
        .delete()
        .eq('document_id', documentId);

      // Add new ones
      if (topicIds.length > 0) {
        const { error } = await supabase
          .from('knowledge_document_topics')
          .insert(topicIds.map(topic_id => ({ document_id: documentId, topic_id, tenant_id: tenantId })));

        if (error) throw error;
      }

      setAssignedTopics(topicIds);
      return true;
    } catch (error) {
      debugConsole.error('Error setting topics:', error);
      notify.actionError("Themen speichern", {
        error,
        impact: "Die Themenauswahl wurde nicht übernommen.",
        nextStep: "Laden Sie das Dokument neu und versuchen Sie es erneut.",
      });
      return false;
    }
  };

  // Function to save topics during document creation
  const saveDocumentTopics = async (newDocumentId: string, topicIds: string[]) => {
    if (!newDocumentId || topicIds.length === 0) return true;
    if (!tenantId) return false;

    try {
      const { error } = await supabase
        .from('knowledge_document_topics')
        .insert(topicIds.map(topic_id => ({ document_id: newDocumentId, topic_id, tenant_id: tenantId })));

      if (error) throw error;
      return true;
    } catch (error) {
      debugConsole.error('Error saving document topics:', error);
      return false;
    }
  };

  return {
    assignedTopics,
    loading,
    assignTopic,
    removeTopic,
    setTopics,
    saveDocumentTopics,
    refreshTopics: fetchAssignedTopics,
  };
};
