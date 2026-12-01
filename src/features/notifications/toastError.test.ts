import { describe, expect, it } from "vitest";

import {
  classifyToastError,
  describeToastError,
  isTechnicalErrorText,
  resolveToastRecovery,
  sanitizeToastErrorDescription,
} from "./toastError";

describe("Verständliche Toast-Fehler", () => {
  it("erkennt technische Fehlertexte", () => {
    expect(isTechnicalErrorText('duplicate key value violates unique constraint "tags_name_key"')).toBe(true);
    expect(isTechnicalErrorText("new row violates row-level security policy for table \"tasks\"")).toBe(true);
    expect(isTechnicalErrorText("Failed to fetch")).toBe(true);
    expect(isTechnicalErrorText("Die Änderung konnte nicht gespeichert werden.")).toBe(false);
    expect(isTechnicalErrorText("Bitte prüfen Sie die Eingaben.")).toBe(false);
  });

  it("ordnet typische Fehler einer verständlichen Ursache zu", () => {
    expect(classifyToastError(new Error("Failed to fetch"))).toBe("network");
    expect(classifyToastError({ code: "42501", message: "permission denied" })).toBe("permission");
    expect(classifyToastError({ code: "23505", message: "duplicate key" })).toBe("conflict");
    expect(classifyToastError({ code: "23503", message: "foreign key" })).toBe("dependency");
    expect(classifyToastError({ code: "23502", message: "null value in column" })).toBe("validation");
    expect(classifyToastError("JWT expired")).toBe("session");
    expect(classifyToastError({ status: 401, message: "Unauthorized" })).toBe("session");
    expect(classifyToastError({ code: "409", message: "revision conflict" })).toBe("conflict");
    expect(classifyToastError({ status: 404, message: "not found" })).toBe("not-found");
    expect(classifyToastError("etwas Unbekanntes")).toBe("unknown");
  });

  it("nennt Wirkung und nächsten Schritt statt technischer Details", () => {
    const description = describeToastError({ error: new Error("Failed to fetch") });
    expect(description).toContain("nicht gespeichert");
    expect(description).toContain("Internetverbindung");
    expect(description).not.toContain("Failed to fetch");
  });

  it("übernimmt fachliche Wirkung und Handlungsempfehlung", () => {
    expect(describeToastError({
      error: new Error("duplicate key"),
      impact: "Die Zuweisung wurde nicht gespeichert.",
      nextStep: "Wählen Sie die Person erneut aus.",
    })).toBe("Die Zuweisung wurde nicht gespeichert. Wählen Sie die Person erneut aus.");
  });

  it("wählt die Recovery-Aktion aus der Ursache", () => {
    expect(resolveToastRecovery("session")).toBe("reauth");
    expect(resolveToastRecovery("conflict")).toBe("reload");
    expect(resolveToastRecovery("conflict", { conflictComparison: true })).toBe("compare-conflict");
    expect(resolveToastRecovery("not-found")).toBe("reload");
    expect(resolveToastRecovery("timeout")).toBe("reload");
    expect(resolveToastRecovery("network")).toBe("reload");
    expect(resolveToastRecovery("validation")).toBeNull();
    expect(resolveToastRecovery("permission")).toBeNull();
  });

  it("bereinigt technische Beschreibungen und behält einen brauchbaren Vorsatz", () => {
    expect(sanitizeToastErrorDescription('Speichern fehlgeschlagen: duplicate key value violates unique constraint'))
      .toBe("Speichern fehlgeschlagen. Prüfen Sie die Angaben und versuchen Sie es erneut.");
    expect(sanitizeToastErrorDescription("Failed to fetch"))
      .toContain("nicht abgeschlossen");
    expect(sanitizeToastErrorDescription("Die Änderung wurde nicht gespeichert."))
      .toBe("Die Änderung wurde nicht gespeichert.");
    expect(sanitizeToastErrorDescription("Unbekannter Fehler"))
      .toContain("nicht abgeschlossen");
  });
});
