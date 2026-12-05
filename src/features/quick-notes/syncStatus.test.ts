import { describe, expect, it } from "vitest";
import type { NoteWrite } from "./storage";
import {
  chainForWrite,
  classifyNoteWriteError,
  describeNoteWrite,
  failedChainRoots,
  formatWriteAge,
  isConfirmedWorkspaceLoss,
  isQuotaError,
  isSessionError,
} from "./syncStatus";

const write = (overrides: Partial<NoteWrite>): NoteWrite => ({
  id: "write",
  scope: "user:tenant",
  noteId: "note",
  kind: "create",
  title: "Titel",
  content: "Text",
  createdAt: "2026-12-05T10:00:00Z",
  status: "pending",
  ...overrides,
});

describe("syncStatus diagnostics", () => {
  it("nennt Vorgangsart, relatives Alter und Fehlerklasse", () => {
    const description = describeNoteWrite(write({ kind: "patch", status: "error", error: "fetch failed" }));

    expect(description.kindLabel).toBe("Eigenschaften");
    expect(description.ageLabel).toMatch(/^(gerade eben|vor |seit )/);
    expect(description.errorClass).toMatchObject({ code: "network", label: "Verbindung", retryable: true });
  });

  it("formatiert Alter ohne negative oder unlesbare Angaben", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");

    expect(formatWriteAge("2026-12-05T11:59:30Z", now)).toBe("gerade eben");
    expect(formatWriteAge("2026-12-05T10:00:00Z", now)).toBe("vor 2 Std.");
    expect(formatWriteAge("2026-12-04T12:00:00Z", now)).toBe("vor 1 Tag");
    expect(formatWriteAge("2026-11-20T12:00:00Z", now)).toBe("seit 20.11.2026");
    expect(formatWriteAge("kein Datum", now)).toBe("Zeit unbekannt");
  });

  it("trennt Konflikt, Berechtigung, Verbindung, Datenfehler und fehlende Notiz", () => {
    expect(classifyNoteWriteError(write({ status: "conflict", kind: "patch" }))).toMatchObject({
      code: "conflict", label: "Konflikt", retryable: true,
    });
    expect(classifyNoteWriteError(write({ status: "error", kind: "edit", error: "42501 permission denied" }))).toMatchObject({
      code: "permission", label: "Berechtigung",
    });
    expect(classifyNoteWriteError(write({ status: "error", error: "network timeout" }))).toMatchObject({
      code: "network", label: "Verbindung",
    });
    expect(classifyNoteWriteError(write({ status: "error", error: "23514 check constraint" }))).toMatchObject({
      code: "validation", label: "Datenfehler", retryable: false,
    });
    expect(classifyNoteWriteError(write({ status: "error", error: "PGRST116 keine Zeile" }))).toMatchObject({
      code: "missing", label: "Nicht gefunden",
    });
  });

  it("wertet ein abgelaufenes JWT oder eine generische Mandanten-Ablehnung nicht als Arbeitsbereichsverlust", () => {
    expect(isSessionError("JWT expired")).toBe(true);
    expect(isConfirmedWorkspaceLoss("JWT expired")).toBe(false);
    expect(isConfirmedWorkspaceLoss("Kein Zugriff auf diesen Mandanten (42501)")).toBe(false);
    expect(isConfirmedWorkspaceLoss("42501 permission denied")).toBe(false);
    expect(isConfirmedWorkspaceLoss("Arbeitsbereich gesperrt: Mitgliedschaft beendet")).toBe(true);
  });

  it("trennt eine erschöpfte Serverquote von Datenfehlern und behandelt sie als wiederholbar", () => {
    const message = "QUOTA_EXCEEDED: Schreiblimit erreicht – erneut in 12 s";

    expect(isQuotaError(message)).toBe(true);
    expect(isQuotaError("23514 check constraint")).toBe(false);
    expect(classifyNoteWriteError(write({ status: "error", error: message }))).toMatchObject({
      code: "quota", label: "Auslastung", retryable: true,
    });
  });

  it("zeigt eine blockierte Kette nur an ihrer fehlgeschlagenen Wurzel", () => {
    const root = write({ id: "root", status: "error", error: "network timeout", createdAt: "2026-12-05T10:00:00Z" });
    const child = write({ id: "child", kind: "edit", dependsOn: root.id, createdAt: "2026-12-05T10:05:00Z" });
    const failedChild = write({ id: "failed-child", kind: "patch", status: "error", dependsOn: child.id, createdAt: "2026-12-05T10:10:00Z" });

    expect(failedChainRoots([failedChild, child, root]).map(item => item.id)).toEqual(["root"]);
    expect(chainForWrite([failedChild, child, root], root).map(item => item.id)).toEqual(["root", "child", "failed-child"]);
  });
});
