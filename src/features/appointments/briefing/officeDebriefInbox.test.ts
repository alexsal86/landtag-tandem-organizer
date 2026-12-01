import { describe, expect, it } from "vitest";
import { debriefNeed, debriefPersonLabel, debriefWaitingDays, needsPromisePreparation } from "./officeDebriefInbox";

describe("Terminrückmeldungen", () => {
  it("unterscheidet fehlende von bewusst nicht erforderlichen Nachbereitungen", () => {
    expect(debriefNeed({})).toBe("missing");
    expect(debriefNeed({ feedback_status: null })).toBe("missing");
    expect(debriefNeed({ feedback_status: "pending" })).toBe("missing");
    // Eine Rückmeldung ohne Text ist keine Nachbereitung.
    expect(debriefNeed({ feedback_status: "completed" })).toBe("missing");
    expect(debriefNeed({ feedback_status: "skipped" })).toBe("not_required");
  });

  it("benennt die erwartete Person eindeutig", () => {
    expect(debriefPersonLabel("Dr. Anna Beispiel")).toBe("Dr. Anna Beispiel");
    expect(debriefPersonLabel("  ")).toBe("Abgeordneter");
    expect(debriefPersonLabel(null)).toBe("Abgeordneter");
  });

  it("zählt die Wartezeit in Berliner Kalendertagen und nie negativ", () => {
    const now = new Date("2026-11-26T10:00:00+01:00");
    expect(debriefWaitingDays("2026-11-15T12:00:00+01:00", now)).toBe(11);
    expect(debriefWaitingDays("2026-11-24T23:30:00+01:00", now)).toBe(2);
    expect(debriefWaitingDays("2026-11-27T09:00:00+01:00", now)).toBe(0);
    expect(debriefWaitingDays("invalid", now)).toBeNull();
  });

  it("plant Zusagen erst mit Vorlauf vor ihrer Frist ein", () => {
    const now = new Date("2026-11-26T10:00:00+01:00");
    expect(needsPromisePreparation({ promise: "Unterlagen", due_on: "2026-11-28" }, now)).toBe(true);
    expect(needsPromisePreparation({ promise: "Unterlagen", due_on: "2026-11-29" }, now)).toBe(true);
    expect(needsPromisePreparation({ promise: "Unterlagen", due_on: "2026-11-30" }, now)).toBe(false);
    expect(needsPromisePreparation({ promise: "Unterlagen", due_on: "2026-11-26" }, now)).toBe(true);
    expect(needsPromisePreparation({ promise: "Unterlagen", due_on: "2026-11-25" }, now)).toBe(false);
    expect(needsPromisePreparation({ promise: null, due_on: "2026-11-28" }, now)).toBe(false);
    expect(needsPromisePreparation({ promise: "Unterlagen", due_on: null }, now)).toBe(false);
  });
});
