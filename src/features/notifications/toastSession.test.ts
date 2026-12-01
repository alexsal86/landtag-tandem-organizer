import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";

import {
  belongsToCurrentToastContext,
  clearToastContext,
  setToastContextIdentity,
  toastContextSnapshot,
  toastsToDismiss,
  trackToastContext,
  type ToastContextSnapshot,
} from "./toastSession";
import { isSensitiveToastId, rememberSensitiveToastId, takeSensitiveToastIds } from "./toastPrivacy";

const snapshot = (generation: number, userId: string | null, tenantId: string | null): ToastContextSnapshot =>
  ({ generation, userId, tenantId });

describe("Toast-Arbeitskontext", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    takeSensitiveToastIds();
    setToastContextIdentity({ userId: null, tenantId: null });
    clearToastContext({ userId: null, tenantId: null });
  });

  it("entfernt beim Kontextwechsel nur Hinweise des bisherigen Kontexts", () => {
    const dismiss = vi.spyOn(toast, "dismiss").mockImplementation(() => {});
    setToastContextIdentity({ userId: "user-a", tenantId: "tenant-1" });
    trackToastContext("hinweis-alt");
    setToastContextIdentity({ userId: "user-b", tenantId: "tenant-1" });
    trackToastContext("hinweis-neu");

    clearToastContext({ userId: "user-b", tenantId: "tenant-1" });

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledWith("hinweis-alt");

    // Der neue Hinweis lebt weiter und verschwindet erst mit seinem eigenen Wechsel.
    clearToastContext({ userId: null, tenantId: null });
    expect(dismiss).toHaveBeenCalledWith("hinweis-neu");
  });

  it("erhöht die Generation genau einmal je Kontextwechsel", () => {
    vi.spyOn(toast, "dismiss").mockImplementation(() => {});
    setToastContextIdentity({ userId: "user-a", tenantId: "tenant-1" });
    const atLogin = toastContextSnapshot();

    setToastContextIdentity({ userId: "user-b", tenantId: "tenant-1" });
    const switched = toastContextSnapshot();
    expect(switched.generation).toBe(atLogin.generation + 1);

    // Der Provider setzt die Identität vor dem Aufräum-Effekt; das Aufräumen
    // darf die Generation nicht ein zweites Mal erhöhen.
    expect(clearToastContext({ userId: "user-b", tenantId: "tenant-1" }).generation)
      .toBe(switched.generation);

    // Abmelden ohne vorherigen Render-Wechsel zählt hier.
    expect(clearToastContext({ userId: null, tenantId: null }).generation)
      .toBe(switched.generation + 1);
  });

  it("verwirft verspätete Meldungen aus dem bisherigen Kontext", () => {
    setToastContextIdentity({ userId: "user-a", tenantId: "tenant-1" });
    const observed = toastContextSnapshot();
    expect(belongsToCurrentToastContext(observed)).toBe(true);

    // Abmeldung: gleiche Sicht, aber neue Generation und kein Konto mehr.
    clearToastContext({ userId: null, tenantId: null });
    expect(belongsToCurrentToastContext(observed)).toBe(false);

    // Nach dem Wechsel aufgenommene Meldungen gelten wieder.
    const fresh = toastContextSnapshot();
    expect(belongsToCurrentToastContext(fresh)).toBe(true);

    // Kontowechsel im selben Büro.
    setToastContextIdentity({ userId: "user-b", tenantId: "tenant-1" });
    expect(belongsToCurrentToastContext(fresh, snapshot(fresh.generation + 1, "user-a", "tenant-1"))).toBe(false);

    // Mandantenwechsel im selben Konto.
    expect(belongsToCurrentToastContext(
      snapshot(7, "user-a", "tenant-1"),
      snapshot(7, "user-a", "tenant-2"),
    )).toBe(false);
  });

  it("wählt für das Schließen nur fremde Kontexte aus", () => {
    const oldToast = { id: "alt", owner: { userId: "user-a", tenantId: "tenant-1" } };
    const newToast = { id: "neu", owner: { userId: "user-b", tenantId: "tenant-1" } };
    const otherOffice = { id: "anderes-buero", owner: { userId: "user-b", tenantId: "tenant-2" } };

    expect(toastsToDismiss([oldToast, newToast, otherOffice], { userId: "user-b", tenantId: "tenant-1" }))
      .toEqual(["alt", "anderes-buero"]);
    expect(toastsToDismiss([newToast], { userId: "user-b", tenantId: "tenant-1" })).toEqual([]);
  });

  it("vergisst vertrauliche Kennungen des bisherigen Kontexts", () => {
    vi.spyOn(toast, "dismiss").mockImplementation(() => {});
    rememberSensitiveToastId("toast-group:tasks:task-1");

    clearToastContext({ userId: null, tenantId: null });

    expect(takeSensitiveToastIds()).toEqual([]);
  });

  it("behält die Vertraulichkeitskennzeichnung bereits neuer Hinweise beim Aufräumen", () => {
    vi.spyOn(toast, "dismiss").mockImplementation(() => {});
    setToastContextIdentity({ userId: "user-a", tenantId: "tenant-1" });
    trackToastContext("hinweis-alt");
    rememberSensitiveToastId("hinweis-alt");

    // Der Provider setzt den neuen Kontext vor dem Aufräum-Effekt; in diesem
    // Fenster kann bereits ein vertraulicher Hinweis des neuen Kontexts entstehen.
    setToastContextIdentity({ userId: "user-a", tenantId: "tenant-2" });
    trackToastContext("hinweis-neu");
    rememberSensitiveToastId("hinweis-neu");

    clearToastContext({ userId: "user-a", tenantId: "tenant-2" });

    expect(isSensitiveToastId("hinweis-alt")).toBe(false);
    expect(isSensitiveToastId("hinweis-neu")).toBe(true);
  });
});
