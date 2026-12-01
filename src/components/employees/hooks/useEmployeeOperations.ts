import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from '@/utils/debugConsole';
import type { Database } from "@/integrations/supabase/types";
import type { Dispatch, SetStateAction } from "react";
import { useAuth } from "@/hooks/useAuth";
import {
  EmployeeMutationActionResult,
  EmployeeMutationDTO,
  EmployeeRow,
  PendingLeaveRequest,
} from "../types";
import { notify } from "@/lib/notify";
import { allowedLeaveDecisions, decisionForCancelApproval } from "@/features/employees/leaveDecision";

type EmployeeUpdateSetter = Dispatch<SetStateAction<EmployeeRow[]>>;
type PendingLeaveSetter = Dispatch<SetStateAction<PendingLeaveRequest[]>>;

interface UseEmployeeOperationsProps {
  setEmployees: EmployeeUpdateSetter;
  pendingLeaves: PendingLeaveRequest[];
  setPendingLeaves: PendingLeaveSetter;
}

type EmployeeMutationResult = EmployeeMutationDTO<EmployeeMutationActionResult>;
type LeaveMutationResult = EmployeeMutationDTO<{ leaveId: string; status: Database["public"]["Enums"]["leave_status"] }>;

function normalizeMutationResult<TData>(action: EmployeeMutationResult["action"] | LeaveMutationResult["action"], data: TData | null, error: unknown): EmployeeMutationDTO<TData> {
  if (error) {
    return {
      ok: false,
      action,
      data: null,
      errorMessage: error instanceof Error ? error.message : "Unbekannter Fehler",
    };
  }

  return {
    ok: true,
    action,
    data,
    errorMessage: null,
  };
}

export function useEmployeeOperations({
  setEmployees, pendingLeaves, setPendingLeaves,
}: UseEmployeeOperationsProps) {
  const { user } = useAuth();

  const handleLeaveAction = async (leaveId: string, action: "approved" | "rejected"): Promise<LeaveMutationResult> => {
    const leaveRequest = pendingLeaves.find(req => req.id === leaveId);
    if (leaveRequest && !allowedLeaveDecisions(leaveRequest.status).includes(action)) {
      notify.error("Entscheidung nicht möglich", { description: "Der Antrag ist in diesem Zustand nicht entscheidbar." });
      return normalizeMutationResult("leave_action", null, new Error("Entscheidung nicht zulässig"));
    }
    const previousLeaves = [...pendingLeaves];
    setPendingLeaves(prev => prev.filter(l => l.id !== leaveId));

    try {
      // Entscheidung serverseitig (decided_by/decided_at, Benachrichtigungen).
      const { error } = await supabase.rpc("decide_leave_request", { _leave_id: leaveId, _decision: action });
      if (error) throw error;

      // Kalendereintrag pflegt `decide_leave_request` in derselben Transaktion.

      const typeLabel = leaveRequest?.type === "medical" ? "Arzttermin" : leaveRequest?.type === "overtime_reduction" ? "Überstundenabbau" : leaveRequest?.type === "vacation" ? "Urlaubsantrag" : "Antrag";
      notify.success(action === "approved" ? `${typeLabel} genehmigt` : `${typeLabel} abgelehnt`, { description: action === "approved" ? `Der ${typeLabel} wurde genehmigt.` : `Der ${typeLabel} wurde abgelehnt.` 
});
      setTimeout(() => window.location.reload(), 300);
      return normalizeMutationResult("leave_action", { leaveId, status: action }, null);
    } catch (e: unknown) {
      debugConsole.error(e);
      const errorMessage = e instanceof Error ? e.message : '';
      const errorName = e instanceof Error ? e.name : '';
      if (errorMessage.includes('Failed to fetch') || errorMessage.includes('NetworkError') || errorName === 'TypeError') {
        await new Promise(r => setTimeout(r, 500));
        const { data: checkData } = await supabase.from("leave_requests").select("status").eq("id", leaveId).maybeSingle();
        if (checkData?.status === action) {
          notify.success(action === "approved" ? "Antrag genehmigt" : "Antrag abgelehnt", { description: "Die Aktion wurde erfolgreich durchgeführt." 
});
          setTimeout(() => window.location.reload(), 300);
          return normalizeMutationResult("leave_action", { leaveId, status: action }, null);
        }
      }
      setPendingLeaves(previousLeaves);
      notify.error("Fehler", { description: errorMessage || "Antrag konnte nicht aktualisiert werden."
});
      return normalizeMutationResult("leave_action", null, e);
    }
  };

  const handleCancelApproval = async (leaveId: string, approve: boolean): Promise<LeaveMutationResult> => {
    try {
      const newStatus: Database["public"]["Enums"]["leave_status"] = decisionForCancelApproval(approve);
      // `cancelled` genehmigt die Stornierung, `approved` lehnt sie ab.
      const { error } = await supabase.rpc("decide_leave_request", { _leave_id: leaveId, _decision: newStatus });
      if (error) throw error;

      // Kalendereintrag entfernt `decide_leave_request` (Status cancelled).

      notify.success(approve ? "Stornierung genehmigt" : "Stornierung abgelehnt", { description: approve ? "Die Urlaubsstornierung wurde genehmigt und der Kalendereintrag entfernt." : "Die Stornierung wurde abgelehnt. Der Urlaub bleibt bestehen." 
});
      window.location.reload();
      return normalizeMutationResult("cancel_approval", { leaveId, status: newStatus }, null);
    } catch (e: unknown) {
      debugConsole.error(e);
      notify.error("Fehler", { description: e instanceof Error ? e.message : "Stornierungsanfrage konnte nicht verarbeitet werden."
});
      return normalizeMutationResult("cancel_approval", null, e);
    }
  };

  const updateHours = async (userId: string, newHours: number): Promise<EmployeeMutationResult> => {
    if (newHours < 1 || newHours > 39.5) {
      notify.error("Ungültige Eingabe", { description: "Stunden müssen zwischen 1 und 39,5 liegen."
});
      return normalizeMutationResult("update_hours", null, new Error("Ungültige Stundenanzahl"));
    }
    try {
      const { error } = await supabase.from("employee_settings").upsert({ user_id: userId, hours_per_week: newHours, admin_id: user?.id }, { onConflict: 'user_id', ignoreDuplicates: false }).select();
      if (error) throw error;
      setEmployees(prev => prev.map(emp => emp.user_id === userId ? { ...emp, hours_per_week: newHours } : emp));
      notify.success("Gespeichert", { description: "Stunden pro Woche wurden aktualisiert." 
});
      return normalizeMutationResult("update_hours", { userId, field: "hours_per_week", value: newHours }, null);
    } catch (e: unknown) {
      debugConsole.error(e);
      notify.error("Fehler", { description: e instanceof Error ? e.message : "Stunden konnten nicht aktualisiert werden."
});
      return normalizeMutationResult("update_hours", null, e);
    }
  };

  /** Stores the individual workday plan (Mo–So) and keeps days_per_week in sync. */
  const updateWorkdays = async (userId: string, workdays: boolean[]): Promise<EmployeeMutationResult> => {
    const plan = Array.isArray(workdays) && workdays.length === 7 ? workdays.map(Boolean) : [];
    const dayCount = plan.filter(Boolean).length;
    if (dayCount < 1) {
      notify.error("Ungültige Eingabe", { description: "Mindestens ein Arbeitstag muss gewählt sein." });
      return normalizeMutationResult("update_workdays", null, new Error("Kein Arbeitstag gewählt"));
    }
    try {
      const { error } = await supabase.from("employee_settings").upsert({ user_id: userId, workdays: plan, days_per_week: dayCount, admin_id: user?.id }, { onConflict: 'user_id', ignoreDuplicates: false });
      if (error) throw error;
      setEmployees(prev => prev.map(emp => emp.user_id === userId ? { ...emp, workdays: plan, days_per_week: dayCount } : emp));
      notify.success("Gespeichert", { description: "Arbeitstage pro Woche wurden aktualisiert." });
      return normalizeMutationResult("update_workdays", { userId, field: "days_per_week", value: dayCount }, null);
    } catch (e: unknown) {
      debugConsole.error(e); notify.error("Fehler", { description: e instanceof Error ? e.message : "Arbeitstage konnten nicht aktualisiert werden." });
      return normalizeMutationResult("update_workdays", null, e);
    }
  };

  const updateDaysPerMonth = async (userId: string, newDays: number): Promise<EmployeeMutationResult> => {
    if (newDays < 1 || newDays > 31) { notify.error("Ungültige Eingabe", { description: "Tage müssen zwischen 1 und 31 liegen."
}); return normalizeMutationResult("update_days_per_month", null, new Error("Ungültige Tage/Monat")); }
    try {
      const { error } = await supabase.from("employee_settings").upsert({ user_id: userId, days_per_month: newDays, admin_id: user?.id }, { onConflict: 'user_id', ignoreDuplicates: false });
      if (error) throw error;
      setEmployees(prev => prev.map(emp => emp.user_id === userId ? { ...emp, days_per_month: newDays } : emp));
      notify.success("Gespeichert", { description: "Tage pro Monat wurden aktualisiert." 
});
      return normalizeMutationResult("update_days_per_month", { userId, field: "days_per_month", value: newDays }, null);
    } catch (e: unknown) {
      debugConsole.error(e); notify.error("Fehler", { description: e instanceof Error ? e.message : "Tage konnten nicht aktualisiert werden."
});
      return normalizeMutationResult("update_days_per_month", null, e);
    }
  };

  const updateVacationDays = async (userId: string, newDays: number): Promise<EmployeeMutationResult> => {
    if (newDays < 0 || newDays > 50) { notify.error("Ungültige Eingabe", { description: "Urlaubstage müssen zwischen 0 und 50 liegen."
}); return normalizeMutationResult("update_vacation_days", null, new Error("Ungültige Urlaubstage")); }
    try {
      const { error } = await supabase.from("employee_settings").upsert({ user_id: userId, annual_vacation_days: newDays, admin_id: user?.id }, { onConflict: 'user_id', ignoreDuplicates: false });
      if (error) throw error;
      setEmployees(prev => prev.map(emp => emp.user_id === userId ? { ...emp, annual_vacation_days: newDays } : emp));
      notify.success("Gespeichert", { description: "Urlaubstage wurden aktualisiert." 
});
      return normalizeMutationResult("update_vacation_days", { userId, field: "annual_vacation_days", value: newDays }, null);
    } catch (e: unknown) {
      debugConsole.error(e); notify.error("Fehler", { description: e instanceof Error ? e.message : "Urlaubstage konnten nicht aktualisiert werden."
});
      return normalizeMutationResult("update_vacation_days", null, e);
    }
  };

  const updateStartDate = async (userId: string, newDate: string): Promise<EmployeeMutationResult> => {
    try {
      const { error } = await supabase.from("employee_settings").upsert({ user_id: userId, employment_start_date: newDate, admin_id: user?.id }, { onConflict: 'user_id', ignoreDuplicates: false });
      if (error) throw error;
      setEmployees(prev => prev.map(emp => emp.user_id === userId ? { ...emp, employment_start_date: newDate } : emp));
      notify.success("Gespeichert", { description: "Startdatum wurde aktualisiert." 
});
      return normalizeMutationResult("update_start_date", { userId, field: "employment_start_date", value: newDate }, null);
    } catch (e: unknown) {
      debugConsole.error(e); notify.error("Fehler", { description: e instanceof Error ? e.message : "Startdatum konnte nicht aktualisiert werden."
});
      return normalizeMutationResult("update_start_date", null, e);
    }
  };

  return {
    handleLeaveAction, handleCancelApproval,
    updateHours, updateWorkdays, updateDaysPerMonth, updateVacationDays, updateStartDate,
  };
}
