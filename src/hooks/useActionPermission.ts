import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";

const ACTION_PERMISSION_REFRESH_MS = 30_000;

export function useActionPermission(action: string): { allowed: boolean; isLoading: boolean } {
  const { user } = useAuth(); const { currentTenant } = useTenant();
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const query = useQuery({
    queryKey: ["action-permission", user?.id, currentTenant?.id, action],
    enabled: Boolean(user && currentTenant && isOnline), staleTime: 0,
    refetchInterval: isOnline ? ACTION_PERMISSION_REFRESH_MS : false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("is_tenant_action_allowed", { _user_id: user!.id, _tenant_id: currentTenant!.id, _action: action });
      if (error) throw error; return data === true;
    },
  });
  return {
    allowed: isOnline && query.data === true && !query.isError,
    isLoading: isOnline && query.isLoading,
  };
}
