import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { debugConsole } from '@/utils/debugConsole';
import { useCombinedTimeEntries } from "@/hooks/useCombinedTimeEntries";
import { useYearlyBalance } from "@/hooks/useYearlyBalance";
import { calculateVacationBalance } from "@/utils/vacationCalculations";
import {
  absenceDateSet,
  countsAsTaken,
  holidayDateSet,
  isLeaveWorkday,
  workingDaysInRange,
} from "@/features/timetracking/leaveDays";
import { format, startOfMonth, endOfMonth, parseISO, getYear } from "date-fns";
import type { TimeEntryRow, EmployeeSettingsRow, LeaveRow, HolidayRow } from "../types";
import { notify } from "@/lib/notify";

// Only the columns the calendar/balance math consumes — keeps the yearly leave query small.
const LEAVE_COLUMNS =
  "id, type, status, start_date, end_date, reason, medical_reason, start_time, end_time, minutes_counted" as const;
// Auch Stornierungen bleiben sichtbar; `cancel_requested` zählt bis zur Entscheidung als verbraucht.
const LEAVE_WINDOW_STATUSES = ["approved", "pending", "rejected", "cancel_requested", "cancelled"] as const;
// state/is_nationwide are read by isBadenWuerttembergHoliday (weeklyTarget) — keep them.
const HOLIDAY_COLUMNS = "id, holiday_date, name, state, is_nationwide" as const;

interface TimeTrackingBaseData {
  entries: TimeEntryRow[];
  employeeSettings: EmployeeSettingsRow | null;
  vacationLeaves: LeaveRow[];
  sickLeaves: LeaveRow[];
  medicalLeaves: LeaveRow[];
  overtimeLeaves: LeaveRow[];
  holidays: HolidayRow[];
  pendingLeaves: LeaveRow[];
}

async function fetchTimeTrackingBaseData(userId: string, selectedMonth: Date): Promise<TimeTrackingBaseData> {
  const monthStart = startOfMonth(selectedMonth);
  const monthEnd = endOfMonth(selectedMonth);
  const year = selectedMonth.getFullYear();

  supabase.functions.invoke("sync-holidays", { body: { year } }).catch(console.error);

  const [e, s, v, sick, medical, overtime, h, pending] = await Promise.all([
    supabase.from("time_entries").select("*, edited_by, edited_at, edit_reason").eq("user_id", userId).gte("work_date", format(monthStart, "yyyy-MM-dd")).lte("work_date", format(monthEnd, "yyyy-MM-dd")).order("work_date", { ascending: false }),
    supabase.from("employee_settings").select("*, carry_over_expires_at").eq("user_id", userId).single(),
    // Überschneidung statt beidseitiger Kappung: Ein Urlaub über den Jahreswechsel
    // gehört in beide Jahre (anteilig), sonst fällt er aus dem Konto.
    supabase.from("leave_requests").select(LEAVE_COLUMNS).eq("user_id", userId).eq("type", "vacation").in("status", [...LEAVE_WINDOW_STATUSES]).lte("start_date", `${year}-12-31`).gte("end_date", `${year}-01-01`).order("start_date"),
    supabase.from("leave_requests").select(LEAVE_COLUMNS).eq("user_id", userId).eq("type", "sick").in("status", [...LEAVE_WINDOW_STATUSES]).lte("start_date", `${year}-12-31`).gte("end_date", `${year}-01-01`).order("start_date"),
    supabase.from("leave_requests").select(LEAVE_COLUMNS).eq("user_id", userId).eq("type", "medical").in("status", [...LEAVE_WINDOW_STATUSES]).lte("start_date", `${year}-12-31`).gte("end_date", `${year}-01-01`).order("start_date"),
    supabase.from("leave_requests").select(LEAVE_COLUMNS).eq("user_id", userId).eq("type", "overtime_reduction").in("status", [...LEAVE_WINDOW_STATUSES]).lte("start_date", `${year}-12-31`).gte("end_date", `${year}-01-01`).order("start_date"),
    supabase.from("public_holidays").select(HOLIDAY_COLUMNS).gte("holiday_date", `${year}-01-01`).lte("holiday_date", `${year}-12-31`).order("holiday_date"),
    supabase.from("leave_requests").select(LEAVE_COLUMNS).eq("user_id", userId).eq("status", "pending").order("start_date"),
  ]);

  if (e.error) throw e.error;
  if (s.error) throw s.error;
  if (v.error) throw v.error;
  if (sick.error) throw sick.error;
  if (medical.error) throw medical.error;
  if (overtime.error) throw overtime.error;
  if (h.error) throw h.error;
  if (pending.error) throw pending.error;

  return {
    entries: e.data || [],
    employeeSettings: s.data,
    vacationLeaves: v.data || [],
    sickLeaves: sick.data || [],
    medicalLeaves: medical.data || [],
    overtimeLeaves: overtime.data || [],
    holidays: h.data || [],
    pendingLeaves: pending.data || [],
  };
}

export function useMyWorkTimeTrackingData(userId: string | null, selectedMonth: Date) {
  const queryClient = useQueryClient();
  const monthStart = startOfMonth(selectedMonth);
  const monthEnd = endOfMonth(selectedMonth);
  const queryKey = ["my-work-time-tracking", userId, format(selectedMonth, "yyyy-MM")];

  const { data: baseData, isLoading, error, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchTimeTrackingBaseData(userId!, selectedMonth),
    enabled: !!userId,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const data = baseData ?? {
    entries: [],
    employeeSettings: null,
    vacationLeaves: [],
    sickLeaves: [],
    medicalLeaves: [],
    overtimeLeaves: [],
    holidays: [],
    pendingLeaves: [],
  };

  const hoursPerWeek = data.employeeSettings?.hours_per_week || 39.5;
  const daysPerWeek = data.employeeSettings?.days_per_week || 5;
  const dailyHours = hoursPerWeek / daysPerWeek;
  const dailyMinutes = Math.round(dailyHours * 60);

  const combinedEntries = useCombinedTimeEntries({
    entries: data.entries,
    sickLeaves: data.sickLeaves,
    vacationLeaves: data.vacationLeaves,
    medicalLeaves: data.medicalLeaves,
    overtimeLeaves: data.overtimeLeaves,
    holidays: data.holidays,
    monthStart,
    monthEnd,
    dailyMinutes,
    workdays: data.employeeSettings?.workdays ?? null,
  });

  const { yearlyBalance, yearlyBreakdown, loading: loadingYearlyBalance } = useYearlyBalance(
    userId,
    getYear(selectedMonth),
    data.employeeSettings,
  );

  const holidayDates = useMemo(() => holidayDateSet(data.holidays), [data.holidays]);
  const leaveDayOptions = useMemo(
    () => ({ workdays: data.employeeSettings?.workdays ?? null, holidayDates }),
    [data.employeeSettings?.workdays, holidayDates],
  );

  const vacationBalance = useMemo(() => {
    if (!data.employeeSettings) {
      return {
        totalEntitlement: 0, taken: 0, remaining: 0, carryOver: 0, carryOverRemaining: 0,
        carryOverExpiresAt: null, carryOverExpired: false, carryOverExpiredDays: 0,
        carryOverExpiryDate: format(new Date(selectedMonth.getFullYear(), 2, 31), "yyyy-MM-dd"),
        newVacationRemaining: 0, prorated: 0, annual: 0, carryOverUsed: 0, newVacationUsed: 0,
      };
    }
    return calculateVacationBalance({
      annualVacationDays: data.employeeSettings.annual_vacation_days,
      carryOverDays: data.employeeSettings.carry_over_days,
      employmentStartDate: data.employeeSettings.employment_start_date,
      vacationLeaves: data.vacationLeaves,
      currentYear: selectedMonth.getFullYear(),
      carryOverExpiresAt: data.employeeSettings.carry_over_expires_at,
      workdays: leaveDayOptions.workdays,
      holidayDates: leaveDayOptions.holidayDates,
    });
  }, [data.employeeSettings, data.vacationLeaves, selectedMonth, leaveDayOptions]);

  const monthlyTotals = useMemo(() => {
    const holidayDates = new Set(data.holidays.map((h) => h.holiday_date));
    // Gutschriften nach derselben Regel wie das Urlaubskonto: Arbeitsplan + Feiertage.
    const sickDates = absenceDateSet(data.sickLeaves, monthStart, monthEnd, leaveDayOptions);
    const vacationDates = absenceDateSet(data.vacationLeaves, monthStart, monthEnd, leaveDayOptions);
    const overtimeDates = absenceDateSet(data.overtimeLeaves, monthStart, monthEnd, leaveDayOptions);

    const worked = data.entries.reduce((s, entry) => {
      const dateStr = entry.work_date;
      if (holidayDates.has(dateStr) || sickDates.has(dateStr) || vacationDates.has(dateStr) || overtimeDates.has(dateStr)) return s;
      return s + (entry.minutes || 0);
    }, 0);

    const sickMinutes = [...sickDates].filter((d) => !holidayDates.has(d)).length * dailyMinutes;
    const vacationMinutes = [...vacationDates].filter((d) => !holidayDates.has(d) && !sickDates.has(d)).length * dailyMinutes;
    const overtimeMinutes = [...overtimeDates].filter((d) => !holidayDates.has(d) && !sickDates.has(d) && !vacationDates.has(d)).length * dailyMinutes;
    const holidayCount = [...holidayDates].filter((d) => {
      try { return isLeaveWorkday(parseISO(d), leaveDayOptions); } catch { return false; }
    }).length;
    const medicalMinutes = data.medicalLeaves.filter((l) => countsAsTaken(l.status)).filter((l) => {
      try { const d = parseISO(l.start_date); return d >= monthStart && d <= monthEnd; } catch { return false; }
    }).reduce((s, l) => s + (l.minutes_counted || dailyMinutes), 0);

    const totalCredit = sickMinutes + vacationMinutes + medicalMinutes;
    const workingDays = workingDaysInRange(monthStart, monthEnd, leaveDayOptions);
    const target = Math.round(workingDays * dailyMinutes);
    const totalActual = worked + totalCredit;

    return { worked, credit: totalCredit, sickMinutes, vacationMinutes, overtimeMinutes, holidayCount, medicalMinutes, target, difference: totalActual - target, workingDays, totalActual };
  }, [dailyMinutes, data.entries, data.holidays, data.medicalLeaves, data.overtimeLeaves, data.sickLeaves, data.vacationLeaves, leaveDayOptions, monthEnd, monthStart]);

  const projectionTotals = useMemo(() => {
    const today = new Date();
    const isCurrentMonth = today.getFullYear() === selectedMonth.getFullYear() && today.getMonth() === selectedMonth.getMonth();
    if (!isCurrentMonth) return null;

    const effectiveEndDate = today > monthEnd ? monthEnd : today;
    const holidayDates = new Set(data.holidays.map((h) => h.holiday_date));
    const workedDaysSoFar = workingDaysInRange(monthStart, effectiveEndDate, leaveDayOptions);
    const targetSoFar = Math.round(workedDaysSoFar * dailyMinutes);

    const creditSoFar = combinedEntries.filter((entry) => { try { return parseISO(entry.work_date) <= today; } catch { return false; } })
      .filter((entry) => ["sick", "vacation", "medical"].includes(entry.entry_type)).reduce((s, entry) => s + (entry.minutes || 0), 0);
    const workedSoFar = combinedEntries.filter((entry) => { try { return parseISO(entry.work_date) <= today && entry.entry_type === "work"; } catch { return false; } })
      .reduce((s, entry) => s + (entry.minutes || 0), 0);
    const actualSoFar = workedSoFar + creditSoFar;

    return { workedDaysSoFar, targetSoFar, actualSoFar, differenceSoFar: actualSoFar - targetSoFar, workedSoFar, creditSoFar };
  }, [combinedEntries, dailyMinutes, data.holidays, leaveDayOptions, monthEnd, monthStart, selectedMonth]);

  // Am ersten Arbeitstag nach dem Urlaub entsteht einmalig eine Rückkehr-Aufgabe
  // mit offenen Übergaben der Vertretung und Fristen aus der Abwesenheit.
  const preparedReturns = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!userId || !data?.vacationLeaves) return;
    const today = format(new Date(), "yyyy-MM-dd");
    data.vacationLeaves
      .filter((leave) => (leave.status === "approved" || leave.status === "cancel_requested") && leave.end_date < today)
      .forEach((leave) => {
        if (preparedReturns.current.has(leave.id)) return;
        preparedReturns.current.add(leave.id);
        supabase.rpc("open_leave_return", { _leave_id: leave.id }).then(({ error }) => {
          if (error) debugConsole.error("Rückkehr-Aufgabe konnte nicht angelegt werden:", error);
        });
      });
  }, [userId, data?.vacationLeaves]);

  useEffect(() => {
    if (!userId) return;

    let timeout: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => {
        timeout = null;
        queryClient.invalidateQueries({ queryKey: ["my-work-time-tracking", userId] });
      }, 250);
    };

    const channel = supabase
      .channel(`my-work-time-tracking-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "time_entries", filter: `user_id=eq.${userId}` }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "leave_requests", filter: `user_id=eq.${userId}` }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "employee_settings", filter: `user_id=eq.${userId}` }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "public_holidays" }, scheduleRefresh)
      .subscribe();

    return () => {
      if (timeout) clearTimeout(timeout);
      supabase.removeChannel(channel);
    };
  }, [queryClient, userId]);

  const loadData = useCallback(async () => {
    const result = await refetch();
    if (result.error) {
      notify.error("Fehler: " + (result.error instanceof Error ? result.error.message : String(result.error)));
    }
    return result.data;
  }, [refetch]);

  return {
    data: {
      ...data,
      combinedEntries,
      yearlyBalance,
      yearlyBreakdown,
      loadingYearlyBalance,
      vacationBalance,
      monthlyTotals,
      projectionTotals,
      dailyMinutes,
      leaveDayOptions,
    },
    ...data,
    combinedEntries,
    yearlyBalance,
    yearlyBreakdown,
    loadingYearlyBalance,
    vacationBalance,
    monthlyTotals,
    projectionTotals,
    dailyMinutes,
    leaveDayOptions,
    isLoading,
    loading: isLoading,
    error: (error as Error | null) ?? null,
    refetch: loadData,
    loadData,
  };
}

export const useTimeTrackingData = useMyWorkTimeTrackingData;
