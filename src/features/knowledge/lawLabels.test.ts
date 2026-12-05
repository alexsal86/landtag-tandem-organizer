import { describe, expect, it } from "vitest";
import {
  LAW_COMPLETENESS_VALUES,
  LAW_VERIFICATION_VALUES,
  lawCompletenessLabel,
  lawCompletenessOptions,
  lawVerificationLabel,
  lawVerificationOptions,
  lawVersionCitationLabel,
  lawVersionKindLabel,
  lawVersionStatusLabel,
} from "./lawLabels";

describe("Gemeinsame Fassungslabels", () => {
  it("nennt Fassungsart, Status, Vollständigkeit und Verifizierung einheitlich", () => {
    expect(lawVersionKindLabel("official_promulgation")).toBe(
      "Amtliche Verkündung",
    );
    expect(lawVersionKindLabel("consolidated")).toBe(
      "Konsolidierte Lesefassung",
    );
    expect(lawVersionKindLabel("parliamentary_draft")).toBe(
      "Parlamentarischer Entwurf",
    );
    expect(lawVersionKindLabel("amendment")).toBe("Änderungsgesetz");
    expect(lawVersionStatusLabel("in_force")).toBe("In Kraft");
    expect(lawVersionStatusLabel("future")).toBe("Noch nicht in Kraft");
    expect(lawVersionStatusLabel("repealed")).toBe("Aufgehoben");
    expect(lawVersionStatusLabel("draft")).toBe("Entwurf");
    expect(lawCompletenessLabel("complete")).toBe("Vollständig");
    expect(lawCompletenessLabel("partial")).toBe("Unvollständig");
    expect(lawVerificationLabel("verified")).toBe("Fachlich verifiziert");
    expect(lawVerificationLabel("disputed")).toBe("Umstritten");
    expect(lawVerificationLabel("rejected")).toBe("Verworfen");
  });

  it("erfindet für unbekannte Schlüssel keinen Zustand", () => {
    expect(lawVersionKindLabel("unbekannt")).toBe("Unbekannte Fassungsart");
    expect(lawVersionKindLabel(null)).toBe("Unbekannte Fassungsart");
    expect(lawVersionStatusLabel("unbekannt")).toBe("Status unbekannt");
    expect(lawVersionStatusLabel(undefined)).toBe("Status unbekannt");
    expect(lawCompletenessLabel("unbekannt")).toBe(
      "Vollständigkeit unbekannt",
    );
    expect(lawCompletenessLabel(null)).toBe("Vollständigkeit unbekannt");
    expect(lawVerificationLabel("unbekannt")).toBe("Ungeprüft");
    expect(lawVerificationLabel(null)).toBe("Ungeprüft");
  });

  it("lässt den abgeleiteten Vollständigkeitswert den gespeicherten Schlüssel überstimmen", () => {
    expect(lawCompletenessLabel("partial", true)).toBe("Vollständig");
    expect(lawCompletenessLabel("complete", false)).toBe("Unvollständig");
    expect(lawCompletenessLabel("partial", null)).toBe("Unvollständig");
  });

  it("liefert Auswahloptionen aus denselben Labels", () => {
    expect(lawCompletenessOptions()).toEqual(
      LAW_COMPLETENESS_VALUES.map((value) => ({
        value,
        label: lawCompletenessLabel(value),
      })),
    );
    expect(lawVerificationOptions()).toEqual(
      LAW_VERIFICATION_VALUES.map((value) => ({
        value,
        label: lawVerificationLabel(value),
      })),
    );
    expect(lawVerificationOptions().map((option) => option.label)).toContain(
      "Fachlich verifiziert",
    );
  });

  it("nutzt für Fassungsangaben denselben Rückfall", () => {
    expect(
      lawVersionCitationLabel({
        version_label: "  Lesefassung 2026  ",
        version_valid_from: "2026-01-01",
      }),
    ).toBe("Lesefassung 2026");
    expect(
      lawVersionCitationLabel({ version_valid_from: "2026-01-01" }),
    ).toBe("2026-01-01");
    expect(lawVersionCitationLabel({})).toBe("unbekannte Fassung");
  });
});
