import { describe, expect, it } from "vitest";
import { DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, templateForDayKey } from "../dayslipTypes";

// Der 1. Dezember 2026 ist ein Dienstag (Plenartag), der 3. ein Donnerstag (Ausschuss).
const tuesday = "2026-12-01";

describe("Tageszettel-Vorlage aus dem Kalender", () => {
  it("wählt bei einem Ausschuss-Termin die Ausschuss-Vorlage statt der Wochentag-Vorlage", () => {
    expect(templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES)?.id).toBe("plenary-day");
    expect(templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, ["Ausschuss Verkehr"])?.id)
      .toBe("committee-day");
    expect(templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, ["appointment Ausschusssitzung Haushalt"])?.id)
      .toBe("committee-day");
  });

  it("bleibt ohne Ausschuss-Termin bei der Wochentag-Zuordnung", () => {
    expect(templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, [])?.id).toBe("plenary-day");
    expect(templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, ["meeting Jour fixe Büroteam"])?.id)
      .toBe("plenary-day");
    // Ein Plenartag bleibt Plenartag, auch wenn der Titel „Ausschussvorlage“ nennt.
    expect(templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, ["session Plenartag mit Ausschussvorlage"])?.id)
      .toBe("plenary-day");
  });

  it("erkennt eine umbenannte Ausschuss-Vorlage und fällt ohne sie auf den Wochentag zurück", () => {
    const renamed = DEFAULT_DAY_TEMPLATES.map(template =>
      template.id === "committee-day" ? { ...template, name: "Gremientag" } : template);
    expect(templateForDayKey(tuesday, renamed, DEFAULT_WEEKDAY_TEMPLATES, ["Ausschuss"])?.id).toBe("committee-day");
    const withoutCommittee = DEFAULT_DAY_TEMPLATES.filter(template => template.id !== "committee-day");
    expect(templateForDayKey(tuesday, withoutCommittee, DEFAULT_WEEKDAY_TEMPLATES, ["Ausschuss"])?.id).toBe("plenary-day");
  });

  it("wählt am Donnerstag die Ausschuss-Vorlage auch ohne Kalendertermin", () => {
    expect(templateForDayKey("2026-12-03", DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES)?.id).toBe("committee-day");
  });
});
