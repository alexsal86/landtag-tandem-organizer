import { describe, expect, it } from "vitest";
import { failedSourceLabels, isSourceActive, TODAY_PRIORITY_SOURCES, TODAY_PRIORITY_SOURCE_IDS } from "./todayPrioritySources";

const employee = { office: false, approver: false, responsibility: false, editorial: false };
const office = { office: true, approver: false, responsibility: false, editorial: false };
const approver = { office: true, approver: true, responsibility: true, editorial: true };

const allIds = new Set<string>(TODAY_PRIORITY_SOURCE_IDS);

describe("Quellen-Registry", () => {
  it("hält IDs und Fehlerlabels eindeutig und dokumentiert jede Quelle vollständig", () => {
    expect(new Set(TODAY_PRIORITY_SOURCE_IDS).size).toBe(TODAY_PRIORITY_SOURCES.length);
    expect(new Set(TODAY_PRIORITY_SOURCES.map(source => source.label)).size).toBe(TODAY_PRIORITY_SOURCES.length);
    for (const source of TODAY_PRIORITY_SOURCES) {
      expect(source.loader, source.id).toMatch(/^use[A-Z]/);
      expect(["task", "decision", "source", "none"], source.id).toContain(source.dedupe);
      expect(["link", "inline", "request", "mixed"], source.id).toContain(source.target);
    }
  });

  it("liefert Fehlerlabels nur für Quellen, die im aktuellen Scope geladen werden", () => {
    expect(failedSourceLabels(allIds, employee)).toEqual([
      "Aufgaben", "Entscheidungen", "Rückfragen in Entscheidungen", "Terminanfragen", "Jour fixe",
    ]);
    expect(failedSourceLabels(allIds, office)).toEqual(expect.arrayContaining(["Briefings", "Fristen", "Vorgänge", "Jour-fixe-Vorbereitung"]));
    expect(failedSourceLabels(allIds, office)).not.toContain("Personal- und Urlaubsverwaltung");
    expect(failedSourceLabels(allIds, approver)).toContain("Personal- und Urlaubsverwaltung");
    expect(failedSourceLabels(allIds, approver)).toContain("Zuständigkeiten");
    expect(failedSourceLabels(allIds, approver)).toContain("Redaktion");
    expect(failedSourceLabels(allIds, office)).not.toContain("Zuständigkeiten");
  });

  it("behält die Registry-Reihenfolge und meldet jede Quelle höchstens einmal", () => {
    const labels = failedSourceLabels(new Set(["nextJourFixe", "tasks", "tasks"]), approver);
    expect(labels).toEqual(["Aufgaben", "Jour fixe"]);
  });

  it("schaltet die Scope-Regeln wie die Karte", () => {
    const leave = TODAY_PRIORITY_SOURCES.find(source => source.id === "leaveActions")!;
    expect(isSourceActive(leave, employee)).toBe(false);
    expect(isSourceActive(leave, office)).toBe(false);
    expect(isSourceActive(leave, approver)).toBe(true);
    const jourFixe = TODAY_PRIORITY_SOURCES.find(source => source.id === "jourFixePreparation")!;
    expect(isSourceActive(jourFixe, employee)).toBe(false);
    expect(isSourceActive(jourFixe, office)).toBe(true);
  });
});
