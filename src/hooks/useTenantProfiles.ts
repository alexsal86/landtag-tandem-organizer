import { useQuery } from "@tanstack/react-query";
import { useTenant } from "@/hooks/useTenant";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";

export interface TenantProfileOption {
  user_id: string;
  display_name: string | null;
  avatar_url?: string | null;
  badge_color?: string | null;
}

const emptyProfiles: TenantProfileOption[] = [];

export function useTenantProfiles() {
  const { currentTenant } = useTenant();
  const { user } = useAuth();

  const query = useQuery({
    queryKey: ["tenant-profiles", user?.id, currentTenant?.id],
    enabled: !!user?.id && currentTenant?.tenant_type === "buero" && currentTenant.is_active === true,
    staleTime: STALE_TIME.PROFILE,
    gcTime: STALE_TIME.PROFILE * 2,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_office_profiles", { p_tenant_id: currentTenant!.id });

      if (error) throw error;
      return data ?? emptyProfiles;
    },
  });

  return {
    data: query.data ?? emptyProfiles,
    isLoading: query.isLoading,
    error: query.error,
  };
}
