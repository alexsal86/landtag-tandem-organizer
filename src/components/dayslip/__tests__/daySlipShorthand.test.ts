import { describe, expect, it } from "vitest";
import { matchAssignee, nextWeekdayKey, parseAppointmentTime, parseDaySlipLine, parseDueDate, SHORTCUT_HELP } from "../daySlipShorthand";

const users = [
  { id: "user-joschka", name: "Joschka Fischer" },
  { id: "user-mueller-1", name: "Müller" },
  { id: "user-mueller-2", name: "Müller" },
];
const today = "2026-11-26"; // Donnerstag

describe("Tageszettel-Kürzel", () => {
  it("liest die Zielmarker am Zeilenanfang und entfernt sie aus dem Text", () => {
    expect(parseDaySlipLine("+ Rückruf Joschka", { todayKey: today })).toMatchObject({ kind: "task", text: "Rückruf Joschka" });
    expect(parseDaySlipLine("~ Gesprächsnotiz", { todayKey: today })).toMatchObject({ kind: "note", text: "Gesprächsnotiz" });
    expect(parseDaySlipLine("? Zustimmen?", { todayKey: today })).toMatchObject({ kind: "decision", text: "Zustimmen?" });
    expect(parseDaySlipLine("+", { todayKey: today })).toMatchObject({ kind: "task", text: "" });
  });

  it("lässt Telefonnummern und Marker mitten in der Zeile unangetastet", () => {
    expect(parseDaySlipLine("+49 30 123456", { todayKey: today })).toEqual({ text: "+49 30 123456", person: undefined, dueDate: undefined });
    expect(parseDaySlipLine("Anruf +49 30 123456", { todayKey: today }).kind).toBeUndefined();
    expect(parseDaySlipLine("  Zwei  Leerzeichen  ", { todayKey: today }).text).toBe("Zwei  Leerzeichen");
  });

  it("schiebt eine Zeile mit @Wochentag oder @Datum auf einen Tag", () => {
    expect(parseDaySlipLine("Bericht prüfen @Fr", { todayKey: today })).toMatchObject({
      text: "Bericht prüfen", moveToDay: "2026-11-27",
    });
    expect(parseDaySlipLine("Bericht prüfen @Freitag", { todayKey: today }).moveToDay).toBe("2026-11-27");
    // Heute ist Donnerstag: @Do schiebt eine Woche weiter, statt auf heute zu zeigen.
    expect(parseDaySlipLine("Bericht prüfen @Do", { todayKey: today }).moveToDay).toBe("2026-12-03");
    expect(parseDaySlipLine("Frist notieren @12.12.", { todayKey: today })).toMatchObject({ text: "Frist notieren", moveToDay: "2026-12-12" });
    expect(parseDaySlipLine("Frist notieren @2027-01-04", { todayKey: today }).moveToDay).toBe("2027-01-04");
    expect(parseDaySlipLine("Frist notieren @31.02.", { todayKey: today })).toMatchObject({ text: "Frist notieren @31.02." });
    expect(nextWeekdayKey(today, 5)).toBe("2026-11-27");
    expect(nextWeekdayKey(today, 4)).toBe("2026-12-03");
  });

  it("verschiebt eine Zeile nicht still auf den eigenen Tag", () => {
    expect(parseDaySlipLine("Bericht @heute", { todayKey: today })).toEqual({ text: "Bericht @heute", person: undefined, dueDate: undefined });
    expect(parseDaySlipLine("Bericht @26.11.", { todayKey: today })).toEqual({ text: "Bericht @26.11.", person: undefined, dueDate: undefined });
    // Ein ausdrücklich vergangenes Datum wird ebenfalls nicht verschoben; die Zeile bleibt Text.
    expect(parseDaySlipLine("Bericht @25.11.2026", { todayKey: today }).text).toBe("Bericht @25.11.2026");
  });

  it("hängt eine Zeile mit Uhrzeit an einen Termin", () => {
    expect(parseDaySlipLine("Vorbereitung Ausschuss 14:30", { todayKey: today })).toMatchObject({
      text: "Vorbereitung Ausschuss", appointmentTime: "14:30",
    });
    expect(parseDaySlipLine("Kurz 9:05", { todayKey: today }).appointmentTime).toBe("09:05");
    expect(parseDaySlipLine("Treffen 24:30", { todayKey: today })).toMatchObject({ text: "Treffen 24:30" });
    expect(parseAppointmentTime("14:30")).toBe("14:30");
    expect(parseAppointmentTime("14.30")).toBeUndefined();
  });

  it("delegiert eine Zeile an eine Person und lässt Mehrdeutiges im Text", () => {
    expect(parseDaySlipLine("Rückruf @Joschka", { todayKey: today, users })).toMatchObject({
      text: "Rückruf", person: { id: "user-joschka" },
    });
    expect(parseDaySlipLine("+ Rückruf @Joschka", { todayKey: today, users })).toMatchObject({
      kind: "task", text: "Rückruf", person: { id: "user-joschka" },
    });
    expect(parseDaySlipLine("Termin @Müller", { todayKey: today, users })).toMatchObject({ text: "Termin @Müller", person: undefined });
    expect(parseDaySlipLine("Termin @Unbekannt", { todayKey: today, users }).text).toBe("Termin @Unbekannt");
    expect(parseDaySlipLine("Termin @Joschka", { todayKey: today }).text).toBe("Termin @Joschka");
    expect(matchAssignee("  joschka  ", users)?.id).toBe("user-joschka");
  });

  it("löst @Name exakt oder eindeutig per Vornamen auf und behält Unbekanntes im Text", () => {
    expect(parseDaySlipLine("+ Rückruf @Joschka Fischer", { todayKey: today, users }).person?.id).toBe("user-joschka");
    expect(matchAssignee("joschka f", users)?.id).toBe("user-joschka");
  });

  it("versteht Fälligkeiten als heute/morgen/+N, ISO und deutsches Datum mit Jahreslogik", () => {
    expect(parseDueDate("heute", today)).toBe("2026-11-26");
    expect(parseDueDate("morgen", today)).toBe("2026-11-27");
    expect(parseDueDate("übermorgen", today)).toBe("2026-11-28");
    expect(parseDueDate("+3", today)).toBe("2026-11-29");
    expect(parseDueDate("2026-12-01", today)).toBe("2026-12-01");
    expect(parseDueDate("3.3.", today)).toBe("2027-03-03");
    expect(parseDueDate("01.12.2026", today)).toBe("2026-12-01");
    expect(parseDueDate("31.02.", today)).toBeUndefined();
    expect(parseDueDate("bald", today)).toBeUndefined();
  });

  it("kombiniert Aufgabe, Person und Fälligkeit und normalisiert nur dann den Text", () => {
    expect(parseDaySlipLine("+  Unterlagen  prüfen @Joschka >3.3.", { todayKey: today, users })).toEqual({
      kind: "task",
      text: "Unterlagen prüfen",
      person: { id: "user-joschka", name: "Joschka Fischer" },
      dueDate: "2027-03-03",
    });
    // Nur die erste Person und das erste Datum zählen; der Rest bleibt Text.
    expect(parseDaySlipLine("+ Termin @Joschka @Müller >1.12. >2.12.", { todayKey: today, users })).toMatchObject({
      text: "Termin @Müller >2.12.", person: { id: "user-joschka" }, dueDate: "2026-12-01",
    });
  });

  it("nimmt je Zeile nur ein Ziel: @Fr gewinnt gegen einen Namen, die zweite Angabe bleibt Text", () => {
    const weekdayWins = parseDaySlipLine("Bericht @Fr @Joschka", { todayKey: today, users });
    expect(weekdayWins).toMatchObject({ text: "Bericht @Joschka", moveToDay: "2026-11-27" });
    expect(weekdayWins.person).toBeUndefined();
    const personWins = parseDaySlipLine("Bericht @Joschka 14:30", { todayKey: today, users });
    expect(personWins).toMatchObject({ text: "Bericht 14:30", person: { id: "user-joschka" } });
    expect(personWins.appointmentTime).toBeUndefined();
  });

  it("beschreibt jedes Kürzel für den Hilfe-Tooltip", () => {
    expect(SHORTCUT_HELP.map(entry => entry.marker)).toEqual([
      "+ Aufgabe", "~ Notiz", "? Entscheidung", "@Name", "@Fr / @12.12.", "14:30", ">3.3.",
    ]);
  });
});
