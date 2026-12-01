import { describe, expect, it } from "vitest";
import {
  appointmentBriefingReadiness,
  briefingMissingLabels,
  hasPreparationContent,
  sortByBriefingNeed,
  summarizeBriefingReadiness,
  type BriefingReadinessAppointment,
} from "./appointmentBriefingReadiness";

const appointment = (fields: Partial<BriefingReadinessAppointment> = {}): BriefingReadinessAppointment => ({
  id: "a1",
  title: "Ausschuss",
  start_time: "2026-12-02T09:00:00+01:00",
  location: "Landtag",
  contact_id: "contact-1",
  briefing_status: "assigned",
  briefing_depth: "compact",
  briefing_assignee_id: "employee-1",
  briefing_due_at: "2026-12-01T18:00:00+01:00",
  ...fields,
});

describe("appointmentBriefingReadiness", () => {
  it("erkennt fehlende Angaben und offene Briefings", () => {
    const readiness = appointmentBriefingReadiness(appointment({
      briefing_status: "assigned", briefing_assignee_id: null, briefing_due_at: null, location: "  ", contact_id: null,
    }), null);
    expect(readiness.state).toBe("open");
    expect(readiness.depth).toBe("compact");
    expect(readiness.missing).toEqual([
      briefingMissingLabels.unassigned,
      briefingMissingLabels.due,
      briefingMissingLabels.briefing,
      briefingMissingLabels.location,
      briefingMissingLabels.contact,
    ]);
  });

  it("unterscheidet leeren Entwurf und ausgefülltes Briefing", () => {
    const draft = appointmentBriefingReadiness(appointment(), { id: "p1", preparation_data: { agenda: "  " } });
    expect(draft.state).toBe("draft");
    expect(draft.hasPreparation).toBe(true);
    expect(draft.filled).toBe(false);
    expect(draft.missing).toContain(briefingMissingLabels.empty);
    expect(draft.missing).not.toContain(briefingMissingLabels.briefing);

    const filled = appointmentBriefingReadiness(appointment({ briefing_depth: "full" }), {
      id: "p2", preparation_data: { agenda: { items: ["Begrüßung"] } },
    });
    expect(filled.state).toBe("filled");
    expect(filled.filled).toBe(true);
    expect(filled.depth).toBe("full");
    expect(filled.missing).toEqual([]);
  });

  it("verlangt kein Briefing, wenn keines beauftragt ist", () => {
    const readiness = appointmentBriefingReadiness(appointment({ briefing_status: "none" }), null);
    expect(readiness.state).toBe("none");
    expect(readiness.missing).toEqual([]);
  });

  it("meldet keine fehlende Ansprechperson, wenn ein Kontakt verknüpft ist", () => {
    const readiness = appointmentBriefingReadiness(appointment({ contact_id: null, has_contact: true }), null);
    expect(readiness.missing).not.toContain(briefingMissingLabels.contact);
  });

  it("zeigt die nicht beauftragte Entscheidung und fehlende Stammdaten", () => {
    const readiness = appointmentBriefingReadiness(appointment({ briefing_status: "undecided", contact_id: null }), null);
    expect(readiness.state).toBe("open");
    expect(readiness.missing).toEqual([
      briefingMissingLabels.undecided,
      briefingMissingLabels.contact,
    ]);
  });
});

describe("hasPreparationContent", () => {
  it("ignoriert leere Werte und Metadaten", () => {
    expect(hasPreparationContent({ __version: 2, agenda: [], notes: " " })).toBe(false);
    expect(hasPreparationContent({ __version: 2, notes: "Gespräch vorbereiten" })).toBe(true);
  });
});

describe("summarizeBriefingReadiness", () => {
  it("zählt offene Briefings und fehlende Terminangaben", () => {
    const rows = [
      appointmentBriefingReadiness(appointment(), null),
      appointmentBriefingReadiness(appointment({ id: "a2", location: null }), { id: "p2", preparation_data: { notes: "fertig" } }),
      appointmentBriefingReadiness(appointment({ id: "a3", briefing_status: "none" }), null),
    ];
    expect(summarizeBriefingReadiness(rows)).toEqual({
      appointments: 3, open: 1, filled: 1, notRequested: 1, missingDetails: 1,
    });
  });
});

describe("sortByBriefingNeed", () => {
  it("stellt unvollständige Termine vor vollständige", () => {
    const rows = [
      { start_time: "2026-12-02T09:00:00+01:00", readiness: appointmentBriefingReadiness(appointment(), { id: "p", preparation_data: { notes: "ok" } }) },
      { start_time: "2026-12-02T11:00:00+01:00", readiness: appointmentBriefingReadiness(appointment({ id: "a2" }), null) },
    ];
    expect(sortByBriefingNeed(rows).map(row => row.readiness.state)).toEqual(["open", "filled"]);
  });
});
