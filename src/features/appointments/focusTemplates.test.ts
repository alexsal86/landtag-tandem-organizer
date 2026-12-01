import { describe, expect, it } from "vitest";
import {
  focusTemplateNameConflict, focusTemplateNameError, focusTemplatePatch, focusTemplateStoredValues,
  focusTemplateSummary, focusTemplateValues, hasFocusTemplateValues,
} from "./focusTemplates";

const template = {
  id: "t1",
  name: "Grußwort",
  dashboard_contribution: "Grußwort",
  dashboard_contribution_minutes: 10,
  dashboard_dress_code: "Sakko",
  dashboard_focus: "compact",
  departure_buffer_minutes: 0,
} as const;

describe("focusTemplatePatch", () => {
  it("übernimmt nur gesetzte Felder und behält den Puffer 0", () => {
    expect(focusTemplatePatch(template)).toEqual({
      dashboard_contribution: "Grußwort",
      dashboard_contribution_minutes: 10,
      dashboard_dress_code: "Sakko",
      dashboard_focus: "compact",
      departure_buffer_minutes: 0,
    });
  });

  it("lässt leere Spalten aus, statt sie zu überschreiben", () => {
    const patch = focusTemplatePatch({
      ...template, dashboard_dress_code: null, dashboard_focus: null, departure_buffer_minutes: null,
    });
    expect(patch).toEqual({ dashboard_contribution: "Grußwort", dashboard_contribution_minutes: 10 });
  });

  it("übernimmt keine Freitext-Dresscodes oder den Modus automatisch", () => {
    expect(focusTemplatePatch({ ...template, dashboard_dress_code: "Smoking", dashboard_focus: "auto" }))
      .toEqual({ dashboard_contribution: "Grußwort", dashboard_contribution_minutes: 10, departure_buffer_minutes: 0 });
  });
});

describe("focusTemplateValues", () => {
  it("speichert Redezeit nur zusammen mit einem Beitrag", () => {
    expect(focusTemplateValues({ dashboard_contribution_minutes: 15 })).toEqual({});
    expect(focusTemplateValues({ dashboard_contribution: "Impuls", dashboard_contribution_minutes: 15 }))
      .toEqual({ dashboard_contribution: "Impuls", dashboard_contribution_minutes: 15 });
  });

  it("akzeptiert den Puffer 0 und weist ungültige Puffer ab", () => {
    expect(focusTemplateValues({ departure_buffer_minutes: 0 })).toEqual({ departure_buffer_minutes: 0 });
    expect(focusTemplateValues({ departure_buffer_minutes: 61 })).toEqual({});
  });

  it("meldet fehlende Werte und unvollständige Namen", () => {
    expect(hasFocusTemplateValues(focusTemplateValues({}))).toBe(false);
    expect(focusTemplateNameError("  ")).not.toBeNull();
    expect(focusTemplateNameError("a".repeat(81))).not.toBeNull();
    expect(focusTemplateNameError("Grußwort")).toBeNull();
  });

  it("beschreibt den übernommenen Umfang", () => {
    expect(focusTemplateSummary(focusTemplatePatch(template))).toBe("Beitrag · Dresscode · Darstellung · Puffer");
  });
});

describe("focusTemplateNameConflict", () => {
  const templates = [{ id: "t1", name: "Grußwort" }, { id: "t2", name: "Impuls" }];

  it("erkennt doppelte Namen unabhängig von Groß-/Kleinschreibung", () => {
    expect(focusTemplateNameConflict("  grußWORT ", templates)).toBe("Eine Vorlage mit diesem Namen existiert bereits.");
  });

  it("lässt die eigene Vorlage beim Umbenennen aus", () => {
    expect(focusTemplateNameConflict("Grußwort", templates, "t1")).toBeNull();
    expect(focusTemplateNameConflict("Impuls", templates, "t1")).not.toBeNull();
  });
});

describe("focusTemplateStoredValues", () => {
  it("leert entfernte Werte beim Bearbeiten und behält den Puffer 0", () => {
    const edited = focusTemplateValues({ dashboard_contribution: "Impuls", departure_buffer_minutes: 0 });
    expect(focusTemplateStoredValues(edited)).toEqual({
      dashboard_contribution: "Impuls",
      dashboard_contribution_minutes: null,
      dashboard_dress_code: null,
      dashboard_focus: null,
      departure_buffer_minutes: 0,
    });
  });
});
