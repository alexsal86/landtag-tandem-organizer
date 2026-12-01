import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from '@/utils/debugConsole';
import { notify } from "@/lib/notify";

export const useContactTopics = (contactId: string | undefined) => {
  const [assignedTopics, setAssignedTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchAssignedTopics = async () => {
    if (!contactId) return;
    
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('contact_topics')
        .select('topic_id')
        .eq('contact_id', contactId);

      if (error) throw error;
      setAssignedTopics(data?.map(t => t.topic_id) || []);
    } catch (error) {
      debugConsole.error('Error fetching contact topics:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignedTopics();
  }, [contactId]);

  const assignTopic = async (topicId: string) => {
    if (!contactId) return false;

    try {
      const { error } = await supabase
        .from('contact_topics')
        .insert([{ contact_id: contactId, topic_id: topicId }]);

      if (error) throw error;
      setAssignedTopics(prev => [...prev, topicId]);
      return true;
    } catch (error) {
      debugConsole.error('Error assigning topic:', error);
      notify.actionError("Thema zuordnen", {
        error,
        impact: "Die Zuordnung wurde nicht gespeichert.",
        nextStep: "Laden Sie den Kontakt neu und versuchen Sie es erneut.",
      });
      return false;
    }
  };

  const removeTopic = async (topicId: string) => {
    if (!contactId) return false;

    try {
      const { error } = await supabase
        .from('contact_topics')
        .delete()
        .eq('contact_id', contactId)
        .eq('topic_id', topicId);

      if (error) throw error;
      setAssignedTopics(prev => prev.filter(id => id !== topicId));
      return true;
    } catch (error) {
      debugConsole.error('Error removing topic:', error);
      notify.actionError("Thema entfernen", {
        error,
        impact: "Das Thema blieb zugeordnet.",
        nextStep: "Laden Sie den Kontakt neu und versuchen Sie es erneut.",
      });
      return false;
    }
  };

  const setTopics = async (topicIds: string[]) => {
    if (!contactId) return false;

    try {
      // Remove all existing
      await supabase
        .from('contact_topics')
        .delete()
        .eq('contact_id', contactId);

      // Add new ones
      if (topicIds.length > 0) {
        const { error } = await supabase
          .from('contact_topics')
          .insert(topicIds.map(topic_id => ({ contact_id: contactId, topic_id })));

        if (error) throw error;
      }

      setAssignedTopics(topicIds);
      return true;
    } catch (error) {
      debugConsole.error('Error setting topics:', error);
      notify.actionError("Themen speichern", {
        error,
        impact: "Die Themenauswahl wurde nicht übernommen.",
        nextStep: "Laden Sie den Kontakt neu und versuchen Sie es erneut.",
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
    refreshTopics: fetchAssignedTopics,
  };
};
