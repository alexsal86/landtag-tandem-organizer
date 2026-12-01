import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  success: vi.fn(() => "success-id"),
  error: vi.fn(() => "error-id"),
  warning: vi.fn(() => "warning-id"),
  info: vi.fn(() => "info-id"),
  urgent: vi.fn(() => "urgent-id"),
  dismiss: vi.fn(),
}));

vi.mock("@/lib/notify", () => ({ notify: mocks }));

import { toast, useToast } from "@/hooks/use-toast";

describe("use-toast adapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("leitet eine neutrale Bestätigung als Information an das einheitliche System", () => {
    toast({ title: "Agenda gespeichert", description: "Die Agenda wurde gespeichert.", duration: 4000, category: "meetings" });

    expect(mocks.info).toHaveBeenCalledWith("Agenda gespeichert", {
      description: "Die Agenda wurde gespeichert.",
      category: "meetings",
      duration: 4000,
      persistent: undefined,
    });
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it("macht aus der destruktiven Variante einen Fehler", () => {
    toast({ title: "Fehler", description: "Speichern fehlgeschlagen.", variant: "destructive" });

    expect(mocks.error).toHaveBeenCalledWith("Fehler", expect.objectContaining({ description: "Speichern fehlgeschlagen." }));
    expect(mocks.info).not.toHaveBeenCalled();
  });

  it("respektiert eine ausdrückliche Bedeutungsebene", () => {
    toast({ title: "Frist läuft ab", severity: "urgent", persistent: true });

    expect(mocks.urgent).toHaveBeenCalledWith("Frist läuft ab", expect.objectContaining({ persistent: true }));
  });

  it("schließt über dieselbe Kennung und aktualisiert den bestehenden Hinweis", () => {
    const result = toast({ title: "Erster Titel" });
    result.dismiss();
    expect(mocks.dismiss).toHaveBeenCalledWith("info-id");

    result.update({ title: "Neuer Titel" });
    expect(mocks.info).toHaveBeenLastCalledWith("Neuer Titel", expect.objectContaining({ id: "info-id" }));
  });

  it("liefert über useToast dieselbe Funktion", () => {
    const { toast: fromHook, toasts, dismiss } = useToast();
    expect(fromHook).toBe(toast);
    expect(toasts).toEqual([]);
    dismiss("info-id");
    expect(mocks.dismiss).toHaveBeenCalledWith("info-id");
  });
});
