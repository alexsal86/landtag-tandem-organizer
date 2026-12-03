import { describe, expect, it } from "vitest";
import { appointmentTypeLabels, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, templateForDayKey } from "../dayslipTypes";

// Der 1. Dezember 2026 ist ein Dienstag (Plenartag), der 3. ein Donnerstag (Ausschuss).
const tuesday = "2026-12-01";

const templateWith = (labels: string[]) =>
  templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, labels)?.id;

describe("Tageszettel-Vorlage aus dem Kalender", () => {
  it("wählt bei einem Ausschuss-Termin die Ausschuss-Vorlage statt der Wochentag-Vorlage", () => {
    expect(templateWith([])).toBe("plenary-day");
    expect(templateWith(["ausschuss"])).toBe("committee-day");
    // Auch die Bezeichnung der Kategorie zählt, wenn der Schlüssel anders heißt.
    expect(templateWith(appointmentTypeLabels([{ type: "committee", categoryLabel: "Ausschuss" }])))
      .toBe("committee-day");
  });

  it("ignoriert den frei formulierten Titel eines Termins", () => {
    // „Rücksprache Ausschuss“ ist eine Besprechung, kein Ausschuss-Termin.
    const meeting = { type: "meeting", categoryLabel: "Besprechung", title: "Rücksprache Ausschuss" };
    expect(appointmentTypeLabels([meeting])).toEqual(["meeting", "Besprechung"]);
    expect(templateWith(appointmentTypeLabels([meeting]))).toBe("plenary-day");
    // Auch ein Plenartag mit „Ausschuss“ im Titel bleibt bei der Wochentag-Zuordnung.
    const plenary = { type: "session", categoryLabel: "Plenartag", title: "Plenartag mit Ausschussvorlage" };
    expect(templateWith(appointmentTypeLabels([plenary]))).toBe("plenary-day");
  });

  it("erkennt eine umbenannte Ausschuss-Vorlage und fällt ohne sie auf den Wochentag zurück", () => {
    const renamed = DEFAULT_DAY_TEMPLATES.map(template =>
      template.id === "committee-day" ? { ...template, name: "Gremientag" } : template);
    expect(templateWith(["Ausschuss"])).toBe("committee-day");
    expect(templateForDayKey(tuesday, renamed, DEFAULT_WEEKDAY_TEMPLATES, ["Ausschuss"])?.id).toBe("committee-day");
    const withoutCommittee = DEFAULT_DAY_TEMPLATES.filter(template => template.id !== "committee-day");
    expect(templateForDayKey(tuesday, withoutCommittee, DEFAULT_WEEKDAY_TEMPLATES, ["Ausschuss"])?.id).toBe("plenary-day");
  });

  it("wählt am Donnerstag die Ausschuss-Vorlage auch ohne Kalendertermin", () => {
    expect(templateForDayKey("2026-12-03", DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES)?.id).toBe("committee-day");
  });
});
