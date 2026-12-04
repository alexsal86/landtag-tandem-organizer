import { describe, expect, it } from "vitest";
import { daySlipChipStatus } from "../daySlipChipStatus";

describe("Status am Workflow-Chip", () => {
  const todayKey = "2026-12-04";

  it("zeigt erledigt vor jeder Frist", () => {
    expect(daySlipChipStatus({ done: true, dueDay: "2026-12-01", todayKey })).toBe("done");
    expect(daySlipChipStatus({ state: "done", dueDay: "2026-12-01", todayKey })).toBe("done");
  });

  it("unterscheidet überfällig, heute und künftig", () => {
    expect(daySlipChipStatus({ state: "open", dueDay: "2026-12-03", todayKey })).toBe("overdue");
    expect(daySlipChipStatus({ state: "open", dueDay: todayKey, todayKey })).toBe("today");
    expect(daySlipChipStatus({ state: "open", dueDay: "2026-12-05", todayKey })).toBeNull();
    expect(daySlipChipStatus({ state: "open", dueDay: null, todayKey })).toBeNull();
    expect(daySlipChipStatus({ state: "deleted", dueDay: "2026-12-01", todayKey })).toBeNull();
  });
});
