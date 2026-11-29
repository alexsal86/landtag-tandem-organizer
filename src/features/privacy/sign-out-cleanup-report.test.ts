import { describe, expect, it } from "vitest";
import { planForcedSignOutDisposition } from "./forcedSignOutPolicy";
import {
  buildSignOutCleanupReport,
  cleanupNeedsAttention,
  cleanupNoticeKind,
  describeCleanupNotice,
  describeCleanupRemainder,
  plannedCleanupKeys,
  remainingCleanupKeys,
  retrySignOutCleanupReport,
  SIGN_OUT_CLEANUP_STEP_LABELS,
} from "./signOutCleanupReport";

const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const other = "b1c2d3e4-5f60-4718-9a2b-3c4d5e6f7a8b";

const before = [
  `matrix_owner:@anna:matrix.org:${USER}`,
  `quick-note-draft:${USER}:tenant-a:note-1`,
  `local_data_signout:${USER}`,
  `matrix_owner:@bea:matrix.org:${other}`,
];

describe("Reste nach der Abmeldung", () => {
  it("plant nur die Bestände des abgemeldeten Kontos", () => {
    const planned = plannedCleanupKeys(before, USER);
    expect(planned).toContain(`quick-note-draft:${USER}:tenant-a:note-1`);
    expect(planned).toContain(`matrix_owner:@anna:matrix.org:${USER}`);
    expect(planned).not.toContain(`matrix_owner:@bea:matrix.org:${other}`);
  });

  it("erkennt, was trotz Bereinigung noch da ist", () => {
    const planned = plannedCleanupKeys(before, USER);
    const remaining = remainingCleanupKeys(planned, [`quick-note-draft:${USER}:tenant-a:note-1`, "unbeteiligt"]);
    expect(remaining).toEqual([`quick-note-draft:${USER}:tenant-a:note-1`]);
  });

  it("meldet Aufmerksamkeit, solange Reste oder Probleme offen sind", () => {
    const leftover = buildSignOutCleanupReport({
      userId: USER,
      before,
      after: [`quick-note-draft:${USER}:tenant-a:note-1`],
    });
    expect(leftover.resolved).toBe(false);
    expect(cleanupNeedsAttention(leftover)).toBe(true);
    expect(describeCleanupRemainder(leftover)).toContain("1 lokaler Bestand");

    const clean = buildSignOutCleanupReport({ userId: USER, before, after: [] });
    expect(clean.remaining).toEqual([]);
    expect(clean.resolved).toBe(true);
    expect(cleanupNeedsAttention(clean)).toBe(false);
    expect(describeCleanupRemainder(clean)).toBe("");
  });

  it("wertet ein Löschproblem oder Matrix-Fehler als offen, auch ohne Reste", () => {
    const withProblem = buildSignOutCleanupReport({
      userId: USER,
      before,
      after: [],
      problems: ["Lokale Notizen konnten nicht vollständig gelöscht werden: blockiert"],
    });
    expect(withProblem.resolved).toBe(false);
    expect(cleanupNeedsAttention(withProblem)).toBe(true);

    const matrix = buildSignOutCleanupReport({ userId: USER, before, after: [], matrixError: "Zeitlimit" });
    expect(matrix.resolved).toBe(false);
    expect(describeCleanupRemainder(matrix)).toContain("1 offener Schritt");
    expect(matrix.failures).toEqual([{ step: "matrix", message: "Zeitlimit" }]);

    const matrixServer = buildSignOutCleanupReport({
      userId: USER,
      before,
      after: [],
      failures: [{ step: "matrix-server", message: "Matrix-Zugang nicht bestätigt" }],
    });
    expect(matrixServer.resolved).toBe(false);
    expect(matrixServer.failures).toEqual([{ step: "matrix-server", message: "Matrix-Zugang nicht bestätigt" }]);
    expect(describeCleanupRemainder(matrixServer)).toContain("1 offener Schritt");
    expect(SIGN_OUT_CLEANUP_STEP_LABELS["matrix-server"]).toBe("Matrix-Server-Zugang");
  });

  it("nennt lokale Reste nur, wenn wirklich Schlüssel übrig sind", () => {
    const stepsOnly = buildSignOutCleanupReport({
      userId: USER,
      before,
      after: [],
      failures: [
        { step: "push", message: "Push-Zustellung nicht freigegeben" },
        { step: "matrix-server", message: "Matrix-Zugang nicht bestätigt" },
      ],
    });
    const stepsOnlyNotice = describeCleanupNotice(stepsOnly);
    expect(stepsOnlyNotice.title).toBe("Offene Schritte bei der Abmeldung");
    expect(stepsOnlyNotice.description).not.toMatch(/lokal|Bestände|Gerät liegen/i);
    expect(stepsOnlyNotice.description).toContain("Teilschritte");

    const withLeftover = buildSignOutCleanupReport({
      userId: USER,
      before,
      after: [`quick-note-draft:${USER}:tenant-a:note-1`],
    });
    const leftoverNotice = describeCleanupNotice(withLeftover);
    expect(leftoverNotice.title).toBe("Lokale Daten blieben zurück");
    expect(leftoverNotice.description).toContain("lokalen Bestände");
  });

  it("zählt den zweiten Lauf und wird erst sauber, wenn nichts mehr offen ist", () => {
    const first = buildSignOutCleanupReport({
      userId: USER,
      before,
      after: [`quick-note-draft:${USER}:tenant-a:note-1`],
      at: 1000,
    });
    const second = retrySignOutCleanupReport(first, {
      after: [`quick-note-draft:${USER}:tenant-a:note-1`],
      results: { "local-data": { ok: false, problems: ["Lokale Notizen konnten nicht vollständig gelöscht werden: blockiert"] } },
      at: 2000,
    });
    expect(second.attempts).toBe(2);
    expect(second.resolved).toBe(false);
    expect(second.plannedKeys).toEqual(first.plannedKeys);

    const third = retrySignOutCleanupReport(second, {
      after: [],
      results: { "local-data": { ok: true } },
      at: 3000,
    });
    expect(third.attempts).toBe(3);
    expect(third.remaining).toEqual([]);
    expect(third.problems).toEqual([]);
    expect(third.resolved).toBe(true);
  });

  it("speichert Teilschritte einzeln und ersetzt nur den wiederholten Schritt", () => {
    const first = buildSignOutCleanupReport({
      userId: USER,
      before,
      after: [],
      failures: [
        { step: "push", message: "Push-Zustellung nicht freigegeben: offline" },
        { step: "memory", message: "Arbeitsspeicher nicht vollständig zurückgesetzt: Cache" },
      ],
      at: 1000,
    });
    expect(first.failures.map(failure => failure.step)).toEqual(["push", "memory"]);

    // Ein erfolgreicher lokaler Lauf lässt beide fremden Fehler stehen.
    const local = retrySignOutCleanupReport(first, {
      after: [], results: { "local-data": { ok: true } }, at: 2000,
    });
    expect(local.failures).toEqual(first.failures);
    expect(local.resolved).toBe(false);

    // Nur Push wird ersetzt; der Arbeitsspeicher-Fehler bleibt.
    const pushFixed = retrySignOutCleanupReport(local, {
      after: [], results: { push: { ok: true } }, at: 3000,
    });
    expect(pushFixed.failures.map(failure => failure.step)).toEqual(["memory"]);
    expect(pushFixed.matrixError).toBeUndefined();

    const memoryStillFailed = retrySignOutCleanupReport(pushFixed, {
      after: [], results: { memory: { ok: false, problems: ["Cache weiterhin belegt"] } }, at: 4000,
    });
    expect(memoryStillFailed.failures).toEqual([{ step: "memory", message: "Cache weiterhin belegt" }]);
    expect(memoryStillFailed.attempts).toBe(4);
  });

  it("meldet verworfene ungesendete Änderungen, ohne sie als Rest zu zählen", () => {
    const loss = planForcedSignOutDisposition({
      reason: "expired",
      pending: { noteWrites: 1, daySlipDays: 0, daySlipSettings: false, drafts: 1, recoveryKeyUnconfirmed: false },
    });
    const report = buildSignOutCleanupReport({ userId: USER, before, after: [], loss });
    // Alles gelöscht: kein Rest, aber der Verlust muss gemeldet werden.
    expect(report.remaining).toEqual([]);
    expect(report.resolved).toBe(true);
    expect(cleanupNeedsAttention(report)).toBe(true);
    expect(cleanupNoticeKind(report)).toBe("session-ended");
    expect(describeCleanupRemainder(report)).toBe("");

    const leftover = buildSignOutCleanupReport({
      userId: USER,
      before,
      after: [`quick-note-draft:${USER}:tenant-a:note-1`],
      loss,
    });
    // Liegengebliebene Bestände haben Vorrang: erst wiederholen, dann melden.
    expect(cleanupNoticeKind(leftover)).toBe("leftover");

    const clean = buildSignOutCleanupReport({ userId: USER, before, after: [] });
    expect(cleanupNoticeKind(clean)).toBe("completed");
    expect(cleanupNeedsAttention(clean)).toBe(false);
  });
});
