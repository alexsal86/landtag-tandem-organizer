import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { format, endOfMonth, parseISO } from "date-fns";
import { holidayDateSet, isLeaveWorkday, leaveDatesInRange, workingDaysInRange } from "@/features/timetracking/leaveDays";
import { debugConsole } from "@/utils/debugConsole";
import { MonthlyBreakdown, YearlyBalanceResult, EmployeeSettingsBase } from "@/types/timeTracking";

/**
 * Shared hook to compute the yearly overtime balance for a given user.
 * Uses AbortController to prevent race conditions when userId or year changes rapidly.
 */
export function useYearlyBalance(
  userId: string | null,
  year: number,
  employeeSettings: EmployeeSettingsBase | null
): YearlyBalanceResult & { refetch: () => void } {
  const [yearlyBalance, setYearlyBalance] = useState<number>(0);
  const [yearlyBreakdown, setYearlyBreakdown] = useState<MonthlyBreakdown[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!userId || !employeeSettings) return;

      setLoading(true);
      try {
        const today = new Date();
        const yearStart = new Date(year, 0, 1);
        const yearEnd = new Date(year, 11, 31);
        const effectiveEnd = today < yearEnd ? today : yearEnd;

        const [entriesRes, leavesRes, holidaysRes, correctionsRes] = await Promise.all([
          supabase
            .from("time_entries")
            .select("minutes, work_date")
            .eq("user_id", userId)
            .gte("work_date", format(yearStart, "yyyy-MM-dd"))
            .lte("work_date", format(effectiveEnd, "yyyy-MM-dd")),
          supabase
            .from("leave_requests")
            .select("type, start_date, end_date, minutes_counted")
            .eq("user_id", userId)
            .eq("status", "approved")
            .lte("start_date", format(effectiveEnd, "yyyy-MM-dd"))
            .gte("end_date", format(yearStart, "yyyy-MM-dd")),
          supabase
            .from("public_holidays")
            .select("holiday_date")
            .gte("holiday_date", format(yearStart, "yyyy-MM-dd"))
            .lte("holiday_date", format(effectiveEnd, "yyyy-MM-dd")),
          supabase
            .from("time_entry_corrections")
            .select("correction_minutes")
            .eq("user_id", userId)
            .gte("correction_date", format(yearStart, "yyyy-MM-dd"))
            .lte("correction_date", format(effectiveEnd, "yyyy-MM-dd")),
        ]);

        // Abort check after all fetches complete
        if (signal.aborted) return;

        const hoursPerWeek = employeeSettings.hours_per_week || 39.5;
        const daysPerWeek = employeeSettings.days_per_week || 5;
        const dailyMin = Math.round((hoursPerWeek / daysPerWeek) * 60);

        const holidayDates = holidayDateSet((holidaysRes.data || []) as { holiday_date: string }[]);
        const dayOptions = { workdays: employeeSettings.workdays ?? null, holidayDates };

        const monthlyBreakdown: MonthlyBreakdown[] = [];
        const currentMonthIndex = effectiveEnd.getMonth();

        for (let m = 0; m <= currentMonthIndex; m++) {
          const mStart = new Date(year, m, 1);
          const mEnd = endOfMonth(mStart);
          const mEffectiveEnd = mEnd > effectiveEnd ? effectiveEnd : mEnd;

          // Solltage nach individuellem Arbeitsplan und Feiertagen – dieselbe
          // Regel wie Urlaubskonto und Monatsgutschrift.
          const monthTarget = workingDaysInRange(mStart, mEffectiveEnd, dayOptions) * dailyMin;

          // Absence dates for this month
          const monthAbsenceDates = new Set<string>();
          const medicalAbsenceDates = new Set<string>();
          const overtimeReductionDates = new Set<string>();
          (leavesRes.data || []).forEach((leave: Record<string, any>) => {
            if (!["sick", "vacation", "medical", "overtime_reduction"].includes(leave.type)) return;
            leaveDatesInRange(leave.start_date, leave.end_date, mStart, mEffectiveEnd, dayOptions)
              .forEach((dateStr) => {
                monthAbsenceDates.add(dateStr);
                if (leave.type === "medical") medicalAbsenceDates.add(dateStr);
                if (leave.type === "overtime_reduction") overtimeReductionDates.add(dateStr);
              });
          });

          // Worked minutes excluding holidays and absence days (avoids double-counting)
          const monthWorked = (entriesRes.data || [])
            .filter((e: Record<string, any>) => {
              const d = parseISO(e.work_date);
              const dateStr = format(d, "yyyy-MM-dd");
              return (
                d.getMonth() === m &&
                d.getFullYear() === year &&
                !holidayDates.has(dateStr) &&
                !monthAbsenceDates.has(dateStr)
              );
            })
            .reduce((sum: Record<string, any>, e: Record<string, any>) => sum + (e.minutes || 0), 0);

          // Credit minutes for day-based leave types on actual work days
          // EXCLUDE medical (has own calculation) and overtime_reduction (must consume balance)
          const dayBasedCredit =
            [...monthAbsenceDates]
              .filter((d) => !holidayDates.has(d))
              .filter((d) => !medicalAbsenceDates.has(d))
              .filter((d) => !overtimeReductionDates.has(d)).length * dailyMin;

          // Medical leave is credited by its actual counted minutes (only on work days)
          const medicalCredit = (leavesRes.data || [])
            .filter((leave: Record<string, any>) => leave.type === "medical")
            .filter((leave: Record<string, any>) => {
              const date = parseISO(leave.start_date);
              if (date.getMonth() !== m || date.getFullYear() !== year || date > mEffectiveEnd) return false;
              return isLeaveWorkday(date, dayOptions);
            })
            .reduce((sum: Record<string, any>, leave: Record<string, any>) => sum + (leave.minutes_counted || 0), 0);

          const monthCredit = dayBasedCredit + medicalCredit;

          // Overtime reduction minutes (count of OT reduction workdays × daily target)
          const monthOvertimeReduction = overtimeReductionDates.size * dailyMin;

          const monthBalance = monthWorked + monthCredit - monthTarget;

          monthlyBreakdown.push({
            month: mStart,
            workedMinutes: monthWorked,
            creditMinutes: monthCredit,
            overtimeReductionMinutes: monthOvertimeReduction,
            targetMinutes: monthTarget,
            balance: monthBalance,
          });
        }

        if (signal.aborted) return;

        // Corrections are applied only within the selected year and only to the YEARLY total
        const correctionsTotal = (correctionsRes.data || []).reduce(
          (sum: Record<string, any>, c: Record<string, any>) => sum + c.correction_minutes,
          0
        );

        const totalBalance =
          monthlyBreakdown.reduce((sum, mb) => sum + mb.balance, 0) + correctionsTotal;

        setYearlyBreakdown(monthlyBreakdown);
        setYearlyBalance(totalBalance);
      } catch (error) {
        if (!signal.aborted) {
          debugConsole.error("useYearlyBalance: Error loading yearly balance:", error);
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [userId, year, employeeSettings]
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => {
      controller.abort();
    };
  }, [load]);

  const refetch = useCallback(() => {
    const controller = new AbortController();
    load(controller.signal);
  }, [load]);

  return { yearlyBalance, yearlyBreakdown, loading, refetch };
}
