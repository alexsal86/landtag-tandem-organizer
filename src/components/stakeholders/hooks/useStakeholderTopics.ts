import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { debugConsole } from '@/utils/debugConsole';
import { Contact } from '@/hooks/useInfiniteContacts';
import { notify } from "@/lib/notify";
import { useTenant } from '@/hooks/useTenant';

export function useStakeholderTopics(stakeholders: Contact[], onRefresh?: () => void) {
  const { currentTenant } = useTenant();
  const [stakeholderTopics, setStakeholderTopics] = useState<Record<string, string[]>>({});
  const [editingTopics, setEditingTopics] = useState<string | null>(null);
  const [localTopicUpdates, setLocalTopicUpdates] = useState<Record<string, string[]>>({});

  useEffect(() => {
    const loadStakeholderTopics = async () => {
      const ids = stakeholders.map(s => s.id);
      if (ids.length === 0) return;
      
      const { data, error } = await supabase
        .from('contact_topics')
        .select('contact_id, topic_id')
        .in('contact_id', ids);
      
      if (error) { debugConsole.error('Error loading stakeholder topics:', error); return; }
      
      const topicsMap: Record<string, string[]> = {};
      data?.forEach((item: Record<string, any>) => {
        if (!topicsMap[item.contact_id]) topicsMap[item.contact_id] = [];
        topicsMap[item.contact_id].push(item.topic_id);
      });
      setStakeholderTopics(topicsMap);
    };
    loadStakeholderTopics();
  }, [stakeholders]);

  const handleTopicsLocalChange = (stakeholderId: string, newTopicIds: string[]) => {
    setLocalTopicUpdates(prev => ({ ...prev, [stakeholderId]: newTopicIds }));
  };

  const handleSaveTopics = async (stakeholderId: string) => {
    const pendingTopics = localTopicUpdates[stakeholderId];
    if (!pendingTopics) { setEditingTopics(null); return; }

    try {
      await supabase.from('contact_topics').delete().eq('contact_id', stakeholderId);
      if (pendingTopics.length > 0) {
        if (!currentTenant) throw new Error('Kein aktiver Mandant für die Themenzuordnung.');
        const { error } = await supabase
          .from('contact_topics')
          .insert(pendingTopics.map(topic_id => ({
            contact_id: stakeholderId,
            tenant_id: currentTenant.id,
            topic_id,
          })));
        if (error) throw error;
      }
      setStakeholderTopics(prev => ({ ...prev, [stakeholderId]: pendingTopics }));
      setLocalTopicUpdates(prev => { const s = { ...prev }; delete s[stakeholderId]; return s; });
      onRefresh?.();
      notify.success("Erfolg", { description: "Themen wurden erfolgreich gespeichert." 
});
      setEditingTopics(null);
    } catch (error) {
      debugConsole.error('Error saving topics:', error);
      setLocalTopicUpdates(prev => { const s = { ...prev }; delete s[stakeholderId]; return s; });
      notify.error("Fehler", { description: "Themen konnten nicht gespeichert werden."
});
    }
  };

  const handleCancelTopics = (stakeholderId: string) => {
    setLocalTopicUpdates(prev => { const s = { ...prev }; delete s[stakeholderId]; return s; });
    setEditingTopics(null);
  };

  const getTopicIds = (stakeholderId: string) =>
    localTopicUpdates[stakeholderId] || stakeholderTopics[stakeholderId] || [];

  return {
    stakeholderTopics,
    localTopicUpdates,
    editingTopics,
    setEditingTopics,
    handleTopicsLocalChange,
    handleSaveTopics,
    handleCancelTopics,
    getTopicIds,
  };
}
