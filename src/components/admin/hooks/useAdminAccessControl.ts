import type { User } from "@supabase/supabase-js";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";

export function useAdminAccessControl(user: User | null) {
  const { isAbgeordneter, loading } = useResolvedUserRole();
  return { isAdmin: Boolean(user && isAbgeordneter), roleLoading: Boolean(user && loading) };
}
