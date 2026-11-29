import { beforeEach, describe, expect, it } from "vitest";
import {
  activeCleanupSession,
  captureCleanupLease,
  cleanupLeaseFor,
  cleanupSessionMayContinue,
  noActiveSessionLease,
  resetActiveCleanupSession,
  setActiveCleanupSession,
} from "./cleanupSessionBinding";

const A = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const B = "b1c2d3e4-5f60-4718-9a2b-3c4d5e6f7a8b";

describe("Bereinigung an die Sitzung binden", () => {
  beforeEach(() => resetActiveCleanupSession());

  it("darf nach dem Sitzungsende ohne neue Anmeldung weiterlaufen", () => {
    setActiveCleanupSession({ userId: A, sessionKey: "sid-a" });
    const lease = captureCleanupLease(A);
    setActiveCleanupSession(null);
    expect(lease.isCurrent()).toBe(true);
  });

  it("bleibt während der alten Sitzung gültig", () => {
    setActiveCleanupSession({ userId: A, sessionKey: "sid-a" });
    const lease = captureCleanupLease(A);
    expect(lease.isCurrent()).toBe(true);
  });

  it("wird durch ein anderes Konto ungültig", () => {
    setActiveCleanupSession({ userId: A, sessionKey: "sid-a" });
    const lease = captureCleanupLease(A);
    setActiveCleanupSession({ userId: B, sessionKey: "sid-b" });
    expect(lease.isCurrent()).toBe(false);
    expect(activeCleanupSession()?.userId).toBe(B);
  });

  it("wird auch durch eine neue Sitzung derselben Person ungültig", () => {
    setActiveCleanupSession({ userId: A, sessionKey: "sid-alt" });
    const lease = cleanupLeaseFor({ userId: A, sessionKey: "sid-alt" });
    setActiveCleanupSession({ userId: A, sessionKey: "sid-neu" });
    expect(lease.isCurrent()).toBe(false);
    expect(cleanupSessionMayContinue({ userId: A, sessionKey: "sid-alt" }, null)).toBe(true);
  });

  it("lässt Hintergrundarbeit nur ohne jede Anmeldung zu", () => {
    const lease = noActiveSessionLease();
    expect(lease.isCurrent()).toBe(true);
    setActiveCleanupSession({ userId: A, sessionKey: "sid-a" });
    expect(lease.isCurrent()).toBe(false);
  });

  it("bindet eine ohne aktive Sitzung aufgenommene Lease an die nächste Anmeldung", () => {
    const lease = captureCleanupLease(A);
    expect(lease.isCurrent()).toBe(true);
    setActiveCleanupSession({ userId: A, sessionKey: "sid-a" });
    expect(lease.isCurrent()).toBe(false);
  });
});
