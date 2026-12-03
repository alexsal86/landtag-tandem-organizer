import { describe, expect, it } from "vitest";
import {
  componentLabel,
  definitionChange,
  definitionChangeMessage,
  definitionComponents,
  definitionFingerprint,
} from "./definition";
import type { TestScenario } from "./types";

const step = (id: string, label = id) => ({ id, label, run: async () => ({ ok: true, message: "" }) });

const scenario = (steps: TestScenario["steps"], checks?: string[]): TestScenario => ({
  id: "beispiel", title: "Beispiel", description: "", touches: [], features: [], checks, steps,
});

describe("Testumfang eines Szenarios", () => {
  it("listet Schritte und Prüfpunkte unabhängig von ihrer Reihenfolge", () => {
    const a = scenario([step("zwei"), step("eins")], ["Frist", "Meldung"]);
    const b = scenario([step("eins"), step("zwei")], ["Meldung", "Frist"]);
    expect(definitionComponents(a)).toEqual([
      "check:Frist", "check:Meldung", "step:eins", "step:zwei",
      "stepchecks:eins=", "stepchecks:zwei=",
    ]);
    expect(definitionFingerprint(a)).toBe(definitionFingerprint(b));
  });

  it("erkennt einen neuen Schritt als neue Prüfung", () => {
    const before = scenario([step("eins", "Erster Schritt")]);
    const after = scenario([step("eins", "Erster Schritt"), step("zwei", "Neuer Schritt")]);
    const change = definitionChange(
      { definitionComponents: definitionComponents(before) },
      after,
    );
    expect(change.changed).toBe(true);
    expect(change.added).toEqual(["step:zwei"]);
    expect(change.removed).toEqual([]);
    expect(definitionChangeMessage(change, after)).toBe("neu: Neuer Schritt");
  });

  it("erkennt einen neuen Prüfpunkt, sobald der gespeicherte Lauf seinen Umfang kennt", () => {
    const before = scenario([step("eins")], ["Bestehende Prüfung"]);
    const after = scenario([step("eins")], ["Bestehende Prüfung", "Neue Prüfung"]);
    const stored = { definitionComponents: definitionComponents(before) };
    const change = definitionChange(stored, after);
    expect(change.changed).toBe(true);
    expect(change.added).toEqual(["check:Neue Prüfung"]);
    expect(definitionChangeMessage(change, after)).toBe("neu: Neue Prüfung");
  });

  it("vergleicht ältere Berichte ohne Bestandteile nur über ihre Schritte", () => {
    const legacy = { steps: [{ step: { id: "eins", label: "Erster Schritt" } }] };
    const onlyCheckAdded = scenario([step("eins")], ["Neue Prüfung"]);
    expect(definitionChange(legacy, onlyCheckAdded).changed).toBe(false);
    const stepAdded = scenario([step("eins"), step("zwei", "Neuer Schritt")], ["Neue Prüfung"]);
    const change = definitionChange(legacy, stepAdded);
    expect(change.changed).toBe(true);
    expect(change.added).toEqual(["step:zwei"]);
  });

  it("markiert einen bestehenden Schritt mit neuem Server-Prüfpunkt als veraltet", () => {
    const before = scenario([{ ...step("meldung", "Meldungspfade"), expects: ["request_notification_created"] }]);
    const after = scenario([{
      ...step("meldung", "Meldungspfade"),
      expects: ["request_notification_created", "deadline_updated"],
    }]);
    const change = definitionChange({ definitionComponents: definitionComponents(before) }, after);
    expect(change.changed).toBe(true);
    expect(change.added).toEqual(["stepchecks:meldung=deadline_updated"]);
    expect(definitionChangeMessage(change, after)).toBe("neu: Meldungspfade: Prüfpunkte deadline_updated");
  });

  it("meldet entfernte Server-Prüfpunkte eines Schritts", () => {
    const before = scenario([{ ...step("meldung", "Meldungspfade"), expects: ["eins", "zwei"] }]);
    const after = scenario([{ ...step("meldung", "Meldungspfade"), expects: ["eins"] }]);
    const change = definitionChange({ definitionComponents: definitionComponents(before) }, after);
    expect(change.changed).toBe(true);
    expect(change.removed).toEqual(["stepchecks:meldung=zwei"]);
    expect(definitionChangeMessage(change, after)).toBe("entfallen: Meldungspfade: Prüfpunkte zwei");
  });

  it("vergleicht Schritt-Prüfpunkte nicht bei Berichten aus der Zeit davor", () => {
    const legacy = { definitionComponents: ["step:meldung"] };
    const withChecks = scenario([{ ...step("meldung", "Meldungspfade"), expects: ["deadline_updated"] }]);
    expect(definitionChange(legacy, withChecks).changed).toBe(false);
  });

  it("meldet entfallene Bestandteile und benennt Prüfpunkte direkt", () => {
    const current = scenario([step("eins")]);
    const legacy = { definitionComponents: ["step:eins", "step:alt"] };
    const change = definitionChange(legacy, current);
    expect(change.changed).toBe(true);
    expect(change.removed).toEqual(["step:alt"]);
    expect(definitionChangeMessage(change, current)).toBe("entfallen: alt");
    expect(componentLabel("check:Neue Prüfung", current)).toBe("Neue Prüfung");
  });
});
