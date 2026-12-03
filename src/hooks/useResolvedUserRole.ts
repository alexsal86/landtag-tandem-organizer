import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import {
  isFraktionRole,
  isOfficeRole,
  officeRoleFlags,
  type FraktionRole,
  type OfficeRole,
} from "../../supabase/functions/_shared/tenant-roles";

export type ResolvedUserRole = OfficeRole | null;

export const resolvedUserRoleQueryKey = (userId?: string, tenantId?: string) =>
  ["resolved-user-role", userId ?? null, tenantId ?? null] as const;

export function useResolvedUserRole() {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const userId = user?.id;
  const tenantId = currentTenant?.id;

  const query = useQuery({
    queryKey: resolvedUserRoleQueryKey(userId, tenantId),
    enabled: Boolean(userId && tenantId),
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_current_tenant_role", { _tenant_id: tenantId! });
      if (error) throw error;
      return data;
    },
  });

  const value = query.isError || !currentTenant?.is_active ? null : query.data;
  const role = currentTenant?.tenant_type !== "fraktion" && isOfficeRole(value) ? value : null;
  const fraktionRole: FraktionRole | null =
    currentTenant?.tenant_type === "fraktion" && isFraktionRole(value) ? value : null;
  return { role, fraktionRole, ...officeRoleFlags(role), loading: Boolean(userId && tenantId) && query.isLoading };
}
