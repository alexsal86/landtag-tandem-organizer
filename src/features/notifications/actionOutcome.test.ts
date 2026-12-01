import { describe, expect, it } from "vitest";

import { resolveActionOutcome } from "./actionOutcome";

const base = {
  successTitle: "Meeting erstellt",
  warningTitle: "Meeting erstellt – mit Lücken",
  fallbackDescription: "Das Meeting ist angelegt.",
};

describe("Aktionsergebnis", () => {
  it("meldet vollständigen Erfolg mit Zusatzangaben", () => {
    const outcome = resolveActionOutcome({ ...base, details: "3 Folgetermine angelegt." });

    expect(outcome).toEqual({
      severity: "success",
      title: "Meeting erstellt",
      description: "3 Folgetermine angelegt.",
    });
  });

  it("nutzt die Ersatzbeschreibung ohne Zusatzangaben", () => {
    expect(resolveActionOutcome(base).description).toBe("Das Meeting ist angelegt.");
  });

  it("fasst Teilfehler zu einer Warnung mit benannten Lücken zusammen", () => {
    const outcome = resolveActionOutcome({
      ...base,
      gaps: ["Kalendereintrag", "Agenda", "  "],
      details: "3 Folgetermine angelegt.",
    });

    expect(outcome.severity).toBe("warning");
    expect(outcome.title).toBe("Meeting erstellt – mit Lücken");
    expect(outcome.description).toContain("3 Folgetermine angelegt.");
    expect(outcome.description).toContain("Nicht übernommen: Kalendereintrag, Agenda.");
  });

  it("bleibt eine einzige Meldung, auch wenn alle Teile fehlen", () => {
    const outcome = resolveActionOutcome({
      ...base,
      gaps: ["Kalendereintrag", "Teilnehmende", "Folgetermine", "Agenda", "Übertragspunkte", "Meetingliste"],
    });

    expect(outcome.severity).toBe("warning");
    expect(outcome.description.startsWith("Nicht übernommen: Kalendereintrag")).toBe(true);
  });
});
