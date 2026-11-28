import { describe, expect, it } from "vitest";

import {
  CASE_COMPLETION_REQUIRED_MESSAGE,
  caseCompletionPatch,
  caseDeadlineCompletionPatch,
} from "./completion";

describe("Vorgangsabschluss", () => {
  it("verlangt Abschlussnotiz und Zeitpunkt", () => {
    const now = new Date("2026-11-28T09:30:00.000Z");

    expect(caseCompletionPatch(now, "   ")).toBeNull();
    expect(caseCompletionPatch(now, null)).toBeNull();
    expect(caseCompletionPatch(null, "Antwort an die Bürgerin")).toBeNull();
    expect(caseCompletionPatch("kein Datum", "Antwort")).toBeNull();
    expect(caseCompletionPatch(now, "  Antwort an die Bürgerin  ")).toEqual({
      status: "erledigt",
      completed_at: now.toISOString(),
      completion_note: "Antwort an die Bürgerin",
    });
  });

  it("dokumentiert den Abschluss aus der Fristenliste", () => {
    const now = new Date("2026-11-28T10:00:00.000Z");
    const patch = caseDeadlineCompletionPatch(now);

    expect(patch).not.toBeNull();
    expect(patch!.status).toBe("erledigt");
    expect(Date.parse(patch!.completed_at)).toBe(now.getTime());
    expect(patch!.completion_note).toContain("Fristenliste");
    expect(patch!.completion_note).toContain("28.11.2026");
    expect(CASE_COMPLETION_REQUIRED_MESSAGE).toContain("Abschlussnotiz");
  });
});
