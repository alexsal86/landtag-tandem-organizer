import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import {
  managedEmployeeIds,
  pendingLeaveActions,
  type LeaveAction,
  type LeaveRequestLike,
  type ManagedEmployee,
} from "@/features/employees/todayLeaveActions";

/**
 * Offene Urlaubs- und Abwesenheitsanträge der Personen, für die diese Person als
 * `admin_id` eingetragen ist. Die Auswahl folgt damit derselben Grenze wie die
 * Datenbankpolitik (`is_admin_of`) und zeigt keine fremden Personalvorgänge.
 */
export function useTodayPriorityLeaveActions(userId?: string, tenantId?: string) {
  const query = useQuery({
    queryKey: ["today-priority-leave-actions", tenantId ?? null, userId ?? null],
    enabled: !!userId && !!tenantId,
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async (): Promise<LeaveAction[]> => {
      // `employee_settings` und `leave_requests` haben keine Tenant-ID. Die verwalteten
      // Personen werden deshalb zusätzlich auf aktive Mitglieder des aktuellen Tenants
      // begrenzt – sonst könnten Anträge aus einem anderen Tenant erscheinen.
      const [settings, memberships] = await Promise.all([
        supabase.from("employee_settings").select("user_id").eq("admin_id", userId!),
        supabase.from("user_tenant_memberships").select("user_id")
          .eq("tenant_id", tenantId!).eq("is_active", true),
      ]);
      if (settings.error) throw settings.error;
      if (memberships.error) throw memberships.error;
      const activeMemberIds = new Set<string>((memberships.data ?? []).map(row => row.user_id as string));
      const managedIds = managedEmployeeIds(settings.data ?? [], activeMemberIds, userId!);
      if (managedIds.length === 0) return [];

      const [requests, profiles] = await Promise.all([
        supabase.from("leave_requests")
          .select("id, user_id, type, status, start_date, end_date, start_time, end_time, deputy_user_id, created_at")
          .in("user_id", managedIds)
          .in("status", ["pending", "cancel_requested"])
          .order("start_date"),
        supabase.from("profiles").select("user_id, display_name").in("user_id", managedIds),
      ]);
      if (requests.error) throw requests.error;
      if (profiles.error) throw profiles.error;

      const employees: ManagedEmployee[] = managedIds.map(id => ({
        userId: id,
        name: (profiles.data ?? []).find(profile => profile.user_id === id)?.display_name?.trim() || "Mitarbeiter",
      }));
      return pendingLeaveActions((requests.data ?? []) as LeaveRequestLike[], employees, userId!);
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
