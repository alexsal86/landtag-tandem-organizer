import { describe, expect, it } from "vitest";
import fixture from "./__fixtures__/vacationScenario.json";
import {
  absenceDateSet,
  carryOverExpiryDate,
  countLeaveDays,
  countLeaveDaysInYear,
  countsAsTaken,
  expiredCarryOverDays,
  isCarryOverExpired,
  isLeaveWorkday,
  leaveOverlapsYear,
  takenVacationDays,
  validCarryOverDays,
  workingDaysInRange,
} from "./leaveDays";
import { calculateVacationBalance } from "@/utils/vacationCalculations";

const options = {
  workdays: fixture.workdays,
  holidayDates: new Set(fixture.holidays),
};
const leaves = fixture.leaves;

describe("gemeinsame Tageszählung", () => {
  it("zählt nur Tage des Arbeitsplans und keine Feiertage", () => {
    // Mo 21., Mi 23., Fr 25. (Feiertag), Mo 28., Mi 30.
    expect(countLeaveDays("2026-12-21", "2026-12-31", options)).toBe(4);
    expect(countLeaveDays("2026-12-21", "2026-12-31", { ...options, holidayDates: new Set() }))
      .toBe(5);
    // Ein Tag außerhalb des Arbeitsplans (Dienstag) zählt nicht.
    expect(isLeaveWorkday(new Date(2026, 11, 22), options)).toBe(false);
  });

  it("zählt je Antrag dieselben Tage wie das Fixture", () => {
    for (const leave of leaves) {
      expect(countLeaveDays(leave.start_date, leave.end_date, options), leave.id)
        .toBe(fixture.expected.leaveDays[leave.id as keyof typeof fixture.expected.leaveDays]);
    }
  });

  it("schneidet Urlaub über den Jahreswechsel auf beide Jahre", () => {
    expect(leaveOverlapsYear("2026-12-30", "2027-01-05", 2026)).toBe(true);
    expect(leaveOverlapsYear("2026-12-30", "2027-01-05", 2027)).toBe(true);
    expect(countLeaveDaysInYear("2026-12-30", "2027-01-05", 2026, options)).toBe(1);
    expect(countLeaveDaysInYear("2026-12-30", "2027-01-05", 2027, options)).toBe(1);
  });

  it("zählt stornobehaftete Anträge, aber keine stornierten und keine offenen", () => {
    expect(countsAsTaken("approved")).toBe(true);
    expect(countsAsTaken("cancel_requested")).toBe(true);
    expect(countsAsTaken("cancelled")).toBe(false);
    expect(countsAsTaken("pending")).toBe(false);
    expect(countsAsTaken("rejected")).toBe(false);

    expect(takenVacationDays(leaves, fixture.year, options))
      .toBe(fixture.expected.countedDays2026);
    expect(takenVacationDays(leaves, fixture.nextYear, options))
      .toBe(fixture.expected.countedDays2027);
  });

  it("zählt überlappende Anträge nicht doppelt", () => {
    const overlapping = [
      { start_date: "2026-12-21", end_date: "2026-12-31", status: "approved" },
      { start_date: "2026-12-28", end_date: "2026-12-30", status: "cancel_requested" },
    ];
    expect(takenVacationDays(overlapping, 2026, options)).toBe(4);
  });

  it("zeigt im Urlaubskonto dieselbe Zahl wie Statistik und Übertrag", () => {
    const balance = calculateVacationBalance({
      annualVacationDays: fixture.annualVacationDays,
      carryOverDays: fixture.carryOverDays,
      employmentStartDate: fixture.employmentStartDate,
      vacationLeaves: leaves,
      currentYear: fixture.year,
      workdays: fixture.workdays,
      holidayDates: options.holidayDates,
      // Vor dem Verfallstag, damit Resturlaub nicht wegfällt.
      today: new Date(2026, 11, 1),
    });

    expect(balance.taken).toBe(fixture.expected.statisticsUsedVacationDays2026);
    expect(balance.taken).toBe(fixture.expected.countedDays2026);
    expect(balance.remaining).toBe(fixture.expected.remaining2026);
    expect(balance.remaining + balance.taken).toBe(fixture.annualVacationDays);
    expect(balance.remaining).toBe(fixture.expected.carryOverTo2027);
  });

  it("zeigt Teilzeitkräften im Monats-Soll dieselbe Zahl wie im Konto", () => {
    const monthStart = new Date(2026, 11, 1);
    const monthEnd = new Date(2026, 11, 31);
    // Arbeitsplan Mo/Mi/Fr, Feiertag am 25.12. (Freitag).
    const targetDays = workingDaysInRange(monthStart, monthEnd, options);
    expect(targetDays).toBeGreaterThan(0);
    expect(targetDays).toBeLessThan(23);

    // Ein Urlaub über den ganzen Monat kostet im Konto genau die Solltage.
    const wholeMonth = [{ start_date: "2026-12-01", end_date: "2026-12-31", status: "approved" }];
    expect(takenVacationDays(wholeMonth, 2026, options)).toBe(targetDays);

    // Nur Arbeitstage erzeugen Gutschrift: Wochenende und arbeitsfreie Wochentage nicht.
    expect(absenceDateSet(
      [{ start_date: "2026-12-26", end_date: "2026-12-27", status: "approved" }],
      monthStart, monthEnd, options,
    ).size).toBe(0);
    expect(absenceDateSet(
      [{ start_date: "2026-12-22", end_date: "2026-12-22", status: "approved" }],
      monthStart, monthEnd, options,
    ).size).toBe(0);
    expect(isLeaveWorkday(new Date(2026, 11, 25), options)).toBe(false);
    expect(isLeaveWorkday(new Date(2026, 11, 23), options)).toBe(true);
  });

  it("lässt übertragenen Resturlaub bis einschließlich 31.03. gelten", () => {
    const scenario = fixture.carryOverExpiry;
    // Zeitstempel am Stichtag: darf den Resturlaub nicht vorzeitig verfallen lassen.
    const lastValidDay = new Date(2026, 2, 31, 16, 30);
    const firstExpiredDay = new Date(2026, 3, 1, 0, 15);

    expect(carryOverExpiryDate(scenario.year, scenario.expiresAt).getDate()).toBe(31);
    expect(isCarryOverExpired(scenario.carryOverDays, scenario.year, { today: lastValidDay })).toBe(false);
    expect(validCarryOverDays(scenario.carryOverDays, scenario.year, { today: lastValidDay }))
      .toBe(scenario.expected.validOnLastValidDay);

    expect(isCarryOverExpired(scenario.carryOverDays, scenario.year, { today: firstExpiredDay })).toBe(true);
    expect(validCarryOverDays(scenario.carryOverDays, scenario.year, { today: firstExpiredDay }))
      .toBe(scenario.expected.validAfterCutoff);
    expect(expiredCarryOverDays(scenario.carryOverDays, scenario.year, { today: firstExpiredDay }))
      .toBe(scenario.expected.expiredAfterCutoff);
  });

  it("zeigt Konto, Jahresstatistik und Übertrag nach dem Stichtag mit derselben Zahl", () => {
    const scenario = fixture.carryOverExpiry;
    const balance = (today: Date) => calculateVacationBalance({
      annualVacationDays: scenario.annualVacationDays,
      carryOverDays: scenario.carryOverDays,
      employmentStartDate: null,
      vacationLeaves: scenario.leaves,
      currentYear: scenario.year,
      workdays: fixture.workdays,
      holidayDates: options.holidayDates,
      carryOverExpiresAt: scenario.expiresAt,
      today,
    });

    const before = balance(new Date(2026, 2, 31, 16, 30));
    expect(before.taken).toBe(scenario.expected.taken);
    expect(before.carryOver).toBe(scenario.expected.validOnLastValidDay);
    expect(before.remaining).toBe(scenario.expected.remainingOnLastValidDay);
    expect(before.carryOverExpired).toBe(false);

    const after = balance(new Date(2026, 3, 1, 8, 0));
    expect(after.taken).toBe(scenario.expected.taken);
    // Konto: kein gültiger Übertrag mehr, aber der Verfall ist benannt.
    expect(after.carryOver).toBe(scenario.expected.validAfterCutoff);
    expect(after.carryOverExpiredDays).toBe(scenario.expected.expiredAfterCutoff);
    expect(after.carryOverExpired).toBe(true);
    expect(after.remaining).toBe(scenario.expected.remainingAfterCutoff);
    // Jahresstatistik und Übertrag nutzen dieselbe gültige Zahl.
    expect(after.carryOver).toBe(scenario.expected.statisticsCarryOverAfterCutoff);
    expect(after.totalEntitlement).toBe(scenario.annualVacationDays);
  });

  it("gibt stornobehaftete Tage erst nach der Entscheidung frei", () => {
    const approved = leaves.filter((leave) => leave.id !== "storno-beantragt");
    const beforeDecision = calculateVacationBalance({
      annualVacationDays: fixture.annualVacationDays,
      carryOverDays: 0,
      employmentStartDate: fixture.employmentStartDate,
      vacationLeaves: leaves,
      currentYear: fixture.year,
      workdays: fixture.workdays,
      holidayDates: options.holidayDates,
      today: new Date(2026, 11, 1),
    });
    const afterDecision = calculateVacationBalance({
      annualVacationDays: fixture.annualVacationDays,
      carryOverDays: 0,
      employmentStartDate: fixture.employmentStartDate,
      vacationLeaves: approved,
      currentYear: fixture.year,
      workdays: fixture.workdays,
      holidayDates: options.holidayDates,
      today: new Date(2026, 11, 1),
    });
    expect(beforeDecision.taken - afterDecision.taken).toBe(2);
    expect(afterDecision.remaining - beforeDecision.remaining).toBe(2);
  });
});
