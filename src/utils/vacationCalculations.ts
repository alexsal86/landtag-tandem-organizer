import { parseISO } from "date-fns";
import {
  carryOverExpiryDate,
  dayKey,
  expiredCarryOverDays,
  isCarryOverExpired,
  takenVacationDays,
  validCarryOverDays,
  type LeaveDayOptions,
} from "@/features/timetracking/leaveDays";

interface VacationCalculationParams extends LeaveDayOptions {
  annualVacationDays: number;
  carryOverDays: number;
  employmentStartDate: string | null;
  /**
   * Alle Urlaubsanträge des Jahres (auch stornobehaftete und abgelehnte).
   * Gezählt werden nur `approved` und `cancel_requested`, beschnitten auf das
   * Jahr und überlappende Tage nur einmal.
   */
  vacationLeaves: Array<{ start_date: string; end_date: string; status?: string | null }>;
  currentYear?: number;
  carryOverExpiresAt?: string | null;
  /** Nur für Tests: „heute" für den Verfall des Resturlaubs. */
  today?: Date;
}

export interface VacationBalanceResult {
  annual: number;
  prorated: number;
  carryOver: number;
  carryOverUsed: number;
  carryOverRemaining: number;
  carryOverExpiresAt: string | null;
  carryOverExpired: boolean;
  /** Am Stichtag verfallener Resturlaub (0, solange er noch gilt). */
  carryOverExpiredDays: number;
  /** Stichtag als `yyyy-MM-dd` (31.03. des Jahres oder hinterlegtes Datum). */
  carryOverExpiryDate: string;
  totalEntitlement: number;
  taken: number;
  remaining: number;
  newVacationUsed: number;
  newVacationRemaining: number;
}

export function calculateVacationBalance(params: VacationCalculationParams): VacationBalanceResult {
  const {
    annualVacationDays,
    carryOverDays,
    employmentStartDate,
    vacationLeaves,
    currentYear = new Date().getFullYear(),
    carryOverExpiresAt = null,
    workdays = null,
    holidayDates = null,
    today = new Date(),
  } = params;

  // Anteilige Berechnung bei Eintritt im laufenden Jahr
  let proratedDays = annualVacationDays;
  if (employmentStartDate) {
    const start = parseISO(employmentStartDate);
    if (start.getFullYear() === currentYear) {
      const startMonth = start.getMonth(); // 0-based
      const monthsEligible = 12 - startMonth;
      proratedDays = Math.round((annualVacationDays * monthsEligible) / 12);
    } else if (start.getFullYear() > currentYear) {
      proratedDays = 0;
    }
  }

  // Stichtag aus den Einstellungen, sonst 31.03. des Jahres. Tag-genau: am
  // 31.03. gilt der Resturlaub noch, erst ab dem 01.04. ist er verfallen.
  const expiryDate = carryOverExpiryDate(currentYear, carryOverExpiresAt);
  const carryOverExpired = isCarryOverExpired(carryOverDays, currentYear, {
    expiresAt: carryOverExpiresAt,
    today,
  });
  const effectiveCarryOver = validCarryOverDays(carryOverDays, currentYear, {
    expiresAt: carryOverExpiresAt,
    today,
  });
  const carryOverExpiredDaysValue = expiredCarryOverDays(carryOverDays, currentYear, {
    expiresAt: carryOverExpiresAt,
    today,
  });

  // Genommene Urlaubstage: Arbeitsplan und Feiertage, Jahresschnitt, ohne Doppelzählung.
  const vacationDaysTaken = takenVacationDays(vacationLeaves, currentYear, {
    workdays,
    holidayDates,
  });

  // WICHTIG: Resturlaub wird ZUERST verbraucht
  const carryOverUsed = Math.min(effectiveCarryOver, vacationDaysTaken);
  const carryOverRemaining = Math.max(0, effectiveCarryOver - carryOverUsed);

  // Neuer Urlaub wird erst nach Resturlaub verwendet
  const newVacationUsed = Math.max(0, vacationDaysTaken - effectiveCarryOver);
  const newVacationRemaining = proratedDays - newVacationUsed;

  const totalEntitlement = proratedDays + effectiveCarryOver;
  const remaining = totalEntitlement - vacationDaysTaken;

  return {
    annual: annualVacationDays,
    prorated: proratedDays,
    carryOver: effectiveCarryOver,
    carryOverUsed,
    carryOverRemaining,
    carryOverExpiresAt: carryOverExpired ? null : carryOverExpiresAt,
    carryOverExpired,
    carryOverExpiredDays: carryOverExpiredDaysValue,
    carryOverExpiryDate: dayKey(expiryDate),
    totalEntitlement,
    taken: vacationDaysTaken,
    remaining,
    newVacationUsed,
    newVacationRemaining,
  };
}
