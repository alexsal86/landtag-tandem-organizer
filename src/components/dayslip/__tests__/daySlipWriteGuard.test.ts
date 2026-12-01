import { describe, expect, it } from "vitest";
import { caseStepReleased } from "../daySlipWriteGuard";

describe("Bestätigung von Schreiboperationen", () => {
  it("bestätigt nur eine getroffene Zeile ohne Fehler", () => {
    expect(caseStepReleased({ matched: true })).toBe(true);
    expect(caseStepReleased({ error: { message: "offline" }, matched: true })).toBe(false);
  });

  it("akzeptiert einen leeren nachgelesenen Schritt auch ohne Treffer", () => {
    expect(caseStepReleased({ matched: false, remainingLabel: null })).toBe(true);
    expect(caseStepReleased({ matched: false, remainingLabel: "" })).toBe(true);
    expect(caseStepReleased({ matched: false, remainingLabel: "Nachfassen" })).toBe(false);
    expect(caseStepReleased({ matched: false })).toBe(true);
  });

  it("wertet einen Lesefehler nie als bestätigt", () => {
    expect(caseStepReleased({ error: { message: "offline" }, matched: false, remainingLabel: null })).toBe(false);
  });
});
