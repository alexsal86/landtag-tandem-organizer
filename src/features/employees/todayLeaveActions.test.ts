import { describe, expect, it } from "vitest";
import { canApproveLeaveRequests, leaveRange, LEAVE_APPROVAL_HREF, managedEmployeeIds, pendingLeaveActions, type LeaveRequestLike } from "./todayLeaveActions";

const employees = [
  { userId: "anna", name: "Anna Muster" },
  { userId: "ben", name: "Ben Beispiel" },
];
const base = {
  start_date: "2026-12-12", end_date: "2026-12-16", type: "vacation", status: "pending",
  deputy_user_id: "vertretung", start_time: null, end_time: null,
  created_at: "2026-11-20T09:00:00+01:00",
};
const request = (fields: Partial<LeaveRequestLike> = {}): LeaveRequestLike => ({
  id: "r", user_id: "anna", ...base, ...fields,
});

describe("Personal- und Urlaubshandlungen", () => {
  it("unterscheidet Freigabe, Stornierung, Rückfrage und fehlende Angaben", () => {
    const actions = pendingLeaveActions([
      request({ id: "freigabe" }),
      request({ id: "storno", status: "cancel_requested" }),
      request({ id: "rueckfrage", user_id: "ben", deputy_user_id: null }),
      request({ id: "zeiten", type: "medical", start_date: "2026-11-26", end_date: "2026-11-26" }),
    ], employees, "admin");
    expect(actions.map(action => [action.requestId, action.kind])).toEqual([
      ["zeiten", "times"], ["freigabe", "approve"], ["storno", "cancellation"], ["rueckfrage", "deputy"],
    ]);
  });

  it("bleibt auf verwaltete Personen beschränkt und ignoriert eigene oder erledigte Anträge", () => {
    const actions = pendingLeaveActions([
      request({ id: "fremd", user_id: "extern" }),
      request({ id: "eigen", user_id: "admin" }),
      request({ id: "erledigt", status: "approved" }),
      request({ id: "kaputt", end_date: "2026-12-01" }),
      request({ id: "ok" }),
    ], employees, "admin");
    expect(actions.map(action => action.requestId)).toEqual(["ok"]);
    expect(actions[0]).toMatchObject({ employeeName: "Anna Muster", typeLabel: "Urlaub", startLabel: "Urlaubsbeginn" });
  });

  it("zeigt Freigaben nur der Rolle, die sie in der Mitarbeiterverwaltung erteilen kann", () => {
    expect(canApproveLeaveRequests("abgeordneter")).toBe(true);
    expect(canApproveLeaveRequests("bueroleitung")).toBe(false);
    expect(canApproveLeaveRequests("mitarbeiter")).toBe(false);
    expect(canApproveLeaveRequests(null)).toBe(false);
    // Ziel ist die Übersicht der Mitarbeiterverwaltung, wo die offenen Anträge stehen.
    expect(LEAVE_APPROVAL_HREF).toBe("/employees?tab=overview");
  });

  it("begrenzt verwaltete Personen auf aktive Mitglieder des aktuellen Tenants", () => {
    const settings = [{ user_id: "anna" }, { user_id: "ben" }, { user_id: "extern" }, { user_id: "admin" }, { user_id: "anna" }];
    // "extern" ist als admin_id eingetragen, aber im aktuellen Tenant nicht (mehr) aktiv.
    expect(managedEmployeeIds(settings, new Set(["anna", "ben"]), "admin")).toEqual(["anna", "ben"]);
    expect(managedEmployeeIds(settings, new Set(), "admin")).toEqual([]);
  });

  it("formatiert Zeiträume kurz und ohne erfundene Angaben", () => {
    expect(leaveRange("2026-12-12", "2026-12-12")).toBe("12.12.");
    expect(leaveRange("2026-12-12", "2026-12-16")).toBe("12.12.–16.12.");
    expect(leaveRange("2026-12-30", "2027-01-02")).toBe("30.12.2026–02.01.2027");
  });
});
