import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { handleAppError } from "@/utils/errorHandler";

type TaskTopicRow = { topic_id: string | null };

async function getTaskTenantId(taskId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('tasks')
    .select('tenant_id')
    .eq('id', taskId)
    .maybeSingle();
  if (error) throw error;
  return data?.tenant_id ?? null;
}

export const useTaskTopics = (taskId: string | undefined) => {
  const [assignedTopics, setAssignedTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchAssignedTopics = async () => {
    if (!taskId) return;
    
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('task_topics')
        .select('topic_id')
        .eq('task_id', taskId);

      if (error) throw error;
      const topicIds = (data ?? []).flatMap((topic: TaskTopicRow) => topic.topic_id ? [topic.topic_id] : []);
      setAssignedTopics(topicIds);
    } catch (error) {
      handleAppError(error, { context: 'useTaskTopics.fetch' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignedTopics();
  }, [taskId]);

  const assignTopic = async (topicId: string) => {
    if (!taskId) return false;

    try {
      const tenantId = await getTaskTenantId(taskId);
      if (!tenantId) return false;
      const { error } = await supabase
        .from('task_topics')
        .insert([{ task_id: taskId, topic_id: topicId, tenant_id: tenantId }]);

      if (error) throw error;
      setAssignedTopics(prev => [...prev, topicId]);
      return true;
    } catch (error) {
      handleAppError(error, { context: 'useTaskTopics.assign' });
      return false;
    }
  };

  const removeTopic = async (topicId: string) => {
    if (!taskId) return false;

    try {
      const { error } = await supabase
        .from('task_topics')
        .delete()
        .eq('task_id', taskId)
        .eq('topic_id', topicId);

      if (error) throw error;
      setAssignedTopics(prev => prev.filter(id => id !== topicId));
      return true;
    } catch (error) {
      handleAppError(error, { context: 'useTaskTopics.remove' });
      return false;
    }
  };

  const setTopics = async (topicIds: string[]) => {
    if (!taskId) return false;

    try {
      // Remove all existing
      await supabase
        .from('task_topics')
        .delete()
        .eq('task_id', taskId);

      // Add new ones
      if (topicIds.length > 0) {
        const tenantId = await getTaskTenantId(taskId);
        if (!tenantId) return false;
        const { error } = await supabase
          .from('task_topics')
          .insert(topicIds.map((topic_id: string) => ({ task_id: taskId, topic_id, tenant_id: tenantId })));

        if (error) throw error;
      }

      setAssignedTopics(topicIds);
      return true;
    } catch (error) {
      handleAppError(error, { context: 'useTaskTopics.setTopics' });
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

// Hook for creating tasks with topics
export const useCreateTaskWithTopics = () => {
  const saveTaskTopics = async (taskId: string, topicIds: string[]) => {
    if (topicIds.length === 0) return true;

    try {
      const tenantId = await getTaskTenantId(taskId);
      if (!tenantId) return false;
      const { error } = await supabase
        .from('task_topics')
        .insert(topicIds.map((topic_id: string) => ({ task_id: taskId, topic_id, tenant_id: tenantId })));

      if (error) throw error;
      return true;
    } catch (error) {
      handleAppError(error, { context: 'useCreateTaskWithTopics.save' });
      return false;
    }
  };

  return { saveTaskTopics };
};
