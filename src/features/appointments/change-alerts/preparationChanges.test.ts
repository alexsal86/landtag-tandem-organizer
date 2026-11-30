import { describe, expect, it } from "vitest";
import { preparationChangeLabel, preparationChanges } from "./preparationChanges";

const now = new Date("2026-11-26T10:00:00+01:00");
const appointment = (fields: Record<string, unknown> = {}) => ({
  id: "a", title: "Bürgerdialog", start_time: "2026-12-03T18:00:00+01:00", status: "planned",
  briefing_status: "assigned", briefing_assignee_id: "me", ...fields,
});
const alert = (fields: Record<string, unknown> = {}) => ({
  id: "t", appointment_id: "a", kind: "time", created_at: "2026-11-25T09:00:00+01:00", ...fields,
});

describe("Terminänderungen als Vorbereitungshandlung", () => {
  it("fasst Zeit- und Ortsänderungen je Termin für die zuarbeitende Person zusammen", () => {
    const grouped = preparationChanges([
      alert(),
      alert({ id: "o", kind: "location", created_at: "2026-11-25T11:00:00+01:00" }),
    ], [appointment()], "me", now);
    expect(grouped).toHaveLength(1);
    expect(grouped[0]).toMatchObject({
      appointmentId: "a", title: "Bürgerdialog", time: true, location: true,
      changedAt: "2026-11-25T11:00:00+01:00",
    });
    expect(preparationChangeLabel(grouped[0])).toBe("Zeit und Ort geändert");
  });

  it("ignoriert Hinweise, fremde Zuarbeit, vergangene, abgesagte und unvorbereitete Termine", () => {
    expect(preparationChanges([alert({ kind: "note" })], [appointment()], "me", now)).toEqual([]);
    expect(preparationChanges([alert()], [appointment()], "kollegin", now)).toEqual([]);
    expect(preparationChanges([alert()], [appointment({ start_time: "2026-11-25T18:00:00+01:00" })], "me", now)).toEqual([]);
    expect(preparationChanges([alert()], [appointment({ status: "cancelled" })], "me", now)).toEqual([]);
    expect(preparationChanges([alert()], [appointment({ briefing_status: "undecided" })], "me", now)).toEqual([]);
    expect(preparationChanges([alert({ appointment_id: "fehlt" })], [appointment()], "me", now)).toEqual([]);
  });

  it("wertet auch freigegebene Vorbereitungen als anpassbar", () => {
    const [change] = preparationChanges([alert()], [appointment({ briefing_status: "approved" })], "me", now);
    expect(change).toMatchObject({ time: true, location: false });
    expect(preparationChangeLabel(change)).toBe("Zeit geändert");
  });
});
