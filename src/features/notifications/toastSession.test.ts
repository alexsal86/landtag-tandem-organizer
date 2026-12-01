import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";

import {
  belongsToCurrentToastContext,
  clearToastContext,
  setToastContextIdentity,
  toastContextSnapshot,
  type ToastContextSnapshot,
} from "./toastSession";
import { rememberSensitiveToastId, takeSensitiveToastIds } from "./toastPrivacy";

const snapshot = (generation: number, userId: string | null, tenantId: string | null): ToastContextSnapshot =>
  ({ generation, userId, tenantId });

describe("Toast-Arbeitskontext", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    takeSensitiveToastIds();
    setToastContextIdentity({ userId: null, tenantId: null });
  });

  it("entfernt beim Kontextwechsel alle sichtbaren und wartenden Hinweise", () => {
    const dismiss = vi.spyOn(toast, "dismiss").mockImplementation(() => {});
    const before = toastContextSnapshot();

    const after = clearToastContext();

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(after.generation).toBe(before.generation + 1);
  });

  it("verwirft verspätete Meldungen aus dem bisherigen Kontext", () => {
    setToastContextIdentity({ userId: "user-a", tenantId: "tenant-1" });
    const observed = toastContextSnapshot();
    expect(belongsToCurrentToastContext(observed)).toBe(true);

    // Abmeldung: gleiche Sicht, aber neue Generation und kein Konto mehr.
    clearToastContext();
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

  it("vergisst vertrauliche Kennungen des bisherigen Kontexts", () => {
    vi.spyOn(toast, "dismiss").mockImplementation(() => {});
    rememberSensitiveToastId("toast-group:tasks:task-1");

    clearToastContext();

    expect(takeSensitiveToastIds()).toEqual([]);
  });
});
