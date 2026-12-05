import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from '@/utils/debugConsole';
import { notify } from "@/lib/notify";

async function getAppointmentTenantId(appointmentId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('appointments')
    .select('tenant_id')
    .eq('id', appointmentId)
    .maybeSingle();
  if (error) throw error;
  return data?.tenant_id ?? null;
}

export const useAppointmentTopics = (appointmentId: string | undefined) => {
  const [assignedTopics, setAssignedTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchAssignedTopics = async () => {
    if (!appointmentId) return;
    
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('appointment_topics')
        .select('topic_id')
        .eq('appointment_id', appointmentId);

      if (error) throw error;
      setAssignedTopics(data?.map((t: { topic_id: string }) => t.topic_id) || []);
    } catch (error) {
      debugConsole.error('Error fetching appointment topics:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignedTopics();
  }, [appointmentId]);

  const assignTopic = async (topicId: string) => {
    if (!appointmentId) return false;

    try {
      const tenantId = await getAppointmentTenantId(appointmentId);
      if (!tenantId) return false;
      const { error } = await supabase
        .from('appointment_topics')
        .insert([{ appointment_id: appointmentId, topic_id: topicId, tenant_id: tenantId }]);

      if (error) throw error;
      setAssignedTopics(prev => [...prev, topicId]);
      return true;
    } catch (error) {
      debugConsole.error('Error assigning topic:', error);
      notify.actionError("Thema zuordnen", {
        error,
        impact: "Die Zuordnung wurde nicht gespeichert.",
        nextStep: "Laden Sie den Termin neu und versuchen Sie es erneut.",
      });
      return false;
    }
  };

  const removeTopic = async (topicId: string) => {
    if (!appointmentId) return false;

    try {
      const { error } = await supabase
        .from('appointment_topics')
        .delete()
        .eq('appointment_id', appointmentId)
        .eq('topic_id', topicId);

      if (error) throw error;
      setAssignedTopics(prev => prev.filter(id => id !== topicId));
      return true;
    } catch (error) {
      debugConsole.error('Error removing topic:', error);
      notify.actionError("Thema entfernen", {
        error,
        impact: "Das Thema blieb zugeordnet.",
        nextStep: "Laden Sie den Termin neu und versuchen Sie es erneut.",
      });
      return false;
    }
  };

  const setTopics = async (topicIds: string[]) => {
    if (!appointmentId) return false;

    try {
      // Remove all existing
      await supabase
        .from('appointment_topics')
        .delete()
        .eq('appointment_id', appointmentId);

      // Add new ones
      if (topicIds.length > 0) {
        const tenantId = await getAppointmentTenantId(appointmentId);
        if (!tenantId) return false;
        const { error } = await supabase
          .from('appointment_topics')
          .insert(topicIds.map(topic_id => ({ appointment_id: appointmentId, topic_id, tenant_id: tenantId })));

        if (error) throw error;
      }

      setAssignedTopics(topicIds);
      return true;
    } catch (error) {
      debugConsole.error('Error setting topics:', error);
      notify.actionError("Themen speichern", {
        error,
        impact: "Die Themenauswahl wurde nicht übernommen.",
        nextStep: "Laden Sie den Termin neu und versuchen Sie es erneut.",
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

// Helper for saving topics on appointment creation (before ID is known)
export const saveAppointmentTopics = async (appointmentId: string, topicIds: string[]) => {
  if (!appointmentId || topicIds.length === 0) return true;

  try {
    const tenantId = await getAppointmentTenantId(appointmentId);
    if (!tenantId) return false;
    const { error } = await supabase
      .from('appointment_topics')
      .insert(topicIds.map(topic_id => ({ appointment_id: appointmentId, topic_id, tenant_id: tenantId })));

    if (error) throw error;
    return true;
  } catch (error) {
    debugConsole.error('Error saving appointment topics:', error);
    return false;
  }
};
