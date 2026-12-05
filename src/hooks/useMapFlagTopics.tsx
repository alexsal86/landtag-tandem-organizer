import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { STALE_TIME } from '@/lib/query-cache';

async function getFlagTenantId(flagId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('map_flags')
    .select('tenant_id')
    .eq('id', flagId)
    .maybeSingle();
  if (error) throw error;
  return data?.tenant_id ?? null;
}

export const useMapFlagTopics = (flagId?: string) => {
  const queryClient = useQueryClient();

  const { data: topicIds, isLoading } = useQuery({
    queryKey: ['map-flag-topics', flagId],
    staleTime: STALE_TIME.GEO,
    gcTime: STALE_TIME.GEO * 2,
    queryFn: async () => {
      if (!flagId) return [];
      
      const { data, error } = await supabase
        .from('map_flag_topics')
        .select('topic_id')
        .eq('flag_id', flagId);

      if (error) throw error;
      return data?.map((t: Record<string, any>) => t.topic_id) || [];
    },
    enabled: !!flagId,
  });

  const saveTopics = useMutation({
    mutationFn: async ({ flagId, topicIds }: { flagId: string; topicIds: string[] }) => {
      // Delete existing
      await supabase
        .from('map_flag_topics')
        .delete()
        .eq('flag_id', flagId);

      // Insert new ones
      if (topicIds.length > 0) {
        const tenantId = await getFlagTenantId(flagId);
        if (!tenantId) throw new Error('Zugehöriger Mandant des Karteneintrags fehlt.');
        const { error } = await supabase
          .from('map_flag_topics')
          .insert(topicIds.map(topic_id => ({ flag_id: flagId, topic_id, tenant_id: tenantId })));

        if (error) throw error;
      }
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['map-flag-topics', variables.flagId] });
      queryClient.invalidateQueries({ queryKey: ['map-flags'] });
    },
  });

  return {
    topicIds: topicIds || [],
    isLoading,
    saveTopics,
  };
};

// Hook to get topics for multiple flags at once
export const useMapFlagsTopics = (flagIds: string[]) => {
  const { data, isLoading } = useQuery({
    queryKey: ['map-flags-topics', flagIds],
    staleTime: STALE_TIME.GEO,
    gcTime: STALE_TIME.GEO * 2,
    queryFn: async () => {
      if (flagIds.length === 0) return {};
      
      const { data, error } = await supabase
        .from('map_flag_topics')
        .select('flag_id, topic_id')
        .in('flag_id', flagIds);

      if (error) throw error;

      // Group by flag_id
      const grouped: Record<string, string[]> = {};
      data?.forEach((item: Record<string, any>) => {
        if (!grouped[item.flag_id]) grouped[item.flag_id] = [];
        grouped[item.flag_id].push(item.topic_id);
      });
      return grouped;
    },
    enabled: flagIds.length > 0,
  });

  return { topicsByFlag: data || {}, isLoading };
};
