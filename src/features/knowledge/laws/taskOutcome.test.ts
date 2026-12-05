import { describe, expect, it } from "vitest";
import { lawTaskCreationOutcome } from "./taskOutcome";

describe("lawTaskCreationOutcome", () => {
  it("bestätigt nur, wenn kein Schritt fehlgeschlagen ist", () => {
    expect(
      lawTaskCreationOutcome({ link: "ok", notification: "ok" }),
    ).toEqual({
      level: "success",
      title: "Aufgabe erstellt",
      keepDialogOpen: false,
    });
    expect(
      lawTaskCreationOutcome({ link: "skipped", notification: "skipped" }),
    ).toEqual({
      level: "success",
      title: "Aufgabe erstellt",
      keepDialogOpen: false,
    });
  });

  it("meldet einen fehlenden Normbezug als eigenen Pfad und hält den Dialog offen", () => {
    const outcome = lawTaskCreationOutcome({
      link: "failed",
      notification: "ok",
    });
    expect(outcome.level).toBe("warning");
    expect(outcome.title).toBe(
      "Aufgabe erstellt – Normverknüpfung fehlgeschlagen",
    );
    expect(outcome.description).toContain("Der Normbezug konnte nicht gespeichert werden.");
    expect(outcome.description).toContain("Die Aufgabe wurde angelegt.");
    expect(outcome.description).toContain("keine zweite Aufgabe");
    expect(outcome.keepDialogOpen).toBe(true);
  });

  it("schließt nach einer gespeicherten Norm nur bei fehlender Benachrichtigung", () => {
    const outcome = lawTaskCreationOutcome({
      link: "ok",
      notification: "failed",
    });
    expect(outcome.level).toBe("warning");
    expect(outcome.title).toBe(
      "Aufgabe erstellt – Benachrichtigung fehlgeschlagen",
    );
    expect(outcome.description).toContain("Der Normbezug wurde gespeichert.");
    expect(outcome.description).toContain("nicht benachrichtigt");
    expect(outcome.keepDialogOpen).toBe(false);
  });

  it("benennt beide Teilfehler getrennt in einem Titel", () => {
    const outcome = lawTaskCreationOutcome({
      link: "failed",
      notification: "failed",
    });
    expect(outcome.title).toBe(
      "Aufgabe erstellt – Normverknüpfung und Benachrichtigung fehlgeschlagen",
    );
    expect(outcome.description).toContain("Der Normbezug konnte nicht gespeichert werden.");
    expect(outcome.description).toContain("Die zuständige Person wurde nicht benachrichtigt.");
    expect(outcome.keepDialogOpen).toBe(true);
  });
});
