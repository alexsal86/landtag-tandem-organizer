import { useMemo } from "react";
import { useTenantProfiles } from "./useTenantProfiles";

export interface TenantUser {
  id: string;
  display_name: string;
  avatar_url: string | null;
}

export function useTenantUsers() {
  const { data, isLoading } = useTenantProfiles();
  const users = useMemo<TenantUser[]>(() => data
    .map(profile => ({
      id: profile.user_id,
      display_name: profile.display_name || "Unbekannt",
      avatar_url: profile.avatar_url ?? null,
    }))
    .sort((a, b) => a.display_name.localeCompare(b.display_name)), [data]);
  return { users, loading: isLoading };
}
