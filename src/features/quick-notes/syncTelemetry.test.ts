import { beforeEach, describe, expect, it, vi } from "vitest";
import { debugConsole } from "@/utils/debugConsole";
import type { NoteWrite } from "./storage";
import {
  OUTBOX_STALLED_AFTER_MS,
  SYNC_TELEMETRY_CHANNEL,
  SyncTelemetryReporter,
  buildStalledOutboxTelemetry,
  buildSyncFailureTelemetry,
  syncAgeBucket,
} from "./syncTelemetry";

const now = Date.parse("2026-12-05T12:00:00Z");

const write = (overrides: Partial<NoteWrite> = {}): NoteWrite => ({
  id: "streng-geheime-vorgangs-id",
  scope: "user-1:tenant-1",
  noteId: "streng-geheime-notiz-id",
  kind: "edit",
  title: "Streng vertraulicher Titel",
  content: "Streng vertraulicher Inhalt",
  createdAt: "2026-12-05T10:00:00Z",
  status: "error",
  error: "NOTE_CONFLICT: interner Serverfehler mit Details",
  ...overrides,
});

describe("sync telemetry", () => {
  beforeEach(() => {
    vi.mocked(debugConsole.info).mockClear();
  });

  it("enthält nur technische Metadaten und keine Inhalte oder IDs", () => {
    const event = buildSyncFailureTelemetry(write(), [write(), write({ id: "child", status: "pending", dependsOn: "streng-geheime-vorgangs-id" })], true, now);

    expect(event).toEqual({
      event: "quick_note.sync_conflict",
      kind: "edit",
      errorClass: "conflict",
      retryable: false,
      age: "1_bis_6_h",
      pending: 1,
      blocked: 1,
      online: true,
    });
    const serialized = JSON.stringify(event);
    expect(serialized).not.toContain("Streng vertraulich");
    expect(serialized).not.toContain("interner Serverfehler");
    expect(serialized).not.toContain("streng-geheime");
    expect(serialized).not.toContain("user-1");
    expect(serialized).not.toContain("tenant-1");
    expect(serialized).not.toContain("2026-12-05");
  });

  it("ordnet Alter in feste, nicht identifizierende Stufen ein", () => {
    expect(syncAgeBucket("2026-12-05T11:59:30Z", now)).toBe("unter_1_min");
    expect(syncAgeBucket("2026-12-05T11:57:00Z", now)).toBe("1_bis_5_min");
    expect(syncAgeBucket("2026-12-05T11:50:00Z", now)).toBe("5_bis_15_min");
    expect(syncAgeBucket("2026-12-05T11:30:00Z", now)).toBe("15_bis_60_min");
    expect(syncAgeBucket("2026-12-05T09:00:00Z", now)).toBe("1_bis_6_h");
    expect(syncAgeBucket("2026-12-05T05:00:00Z", now)).toBe("ueber_6_h");
    expect(syncAgeBucket("kein Datum", now)).toBe("unbekannt");
  });

  it("meldet nur wartende Vorgänge ab 15 Minuten", () => {
    const atThreshold = new Date(now - OUTBOX_STALLED_AFTER_MS).toISOString();
    const event = buildStalledOutboxTelemetry([
      write({ id: "alt", status: "pending", createdAt: atThreshold, error: undefined }),
      write({ id: "neu", status: "pending", createdAt: "2026-12-05T11:55:00Z", error: undefined }),
      write({ id: "fehler", status: "error", createdAt: "2026-12-05T10:00:00Z" }),
    ], false, now);

    expect(event).toEqual({
      event: "quick_note.outbox_stalled",
      waiting: 1,
      pending: 2,
      oldestAge: "15_bis_60_min",
      online: false,
    });
    expect(JSON.stringify(event)).not.toContain("alt");
    expect(JSON.stringify(event)).not.toContain("2026-12-05");
    expect(buildStalledOutboxTelemetry([write({ status: "pending", createdAt: "2026-12-05T11:55:00Z" })], true, now)).toBeNull();
    expect(buildStalledOutboxTelemetry([write({ status: "pending", createdAt: "kein Datum" })], true, now)).toBeNull();
  });

  it("dedupliziert unveränderte Stau-Ereignisse, meldet aber einen neuen Stau", () => {
    const reporter = new SyncTelemetryReporter();
    const old = [write({ status: "pending", createdAt: "2026-12-05T10:00:00Z", error: undefined })];

    reporter.reportStalled(old, false, now);
    reporter.reportStalled(old, false, now);
    expect(debugConsole.info).toHaveBeenCalledTimes(1);
    expect(debugConsole.info).toHaveBeenCalledWith(SYNC_TELEMETRY_CHANNEL, expect.objectContaining({
      event: "quick_note.outbox_stalled",
    }));

    reporter.reportStalled([], false, now);
    reporter.reportStalled(old, false, now);
    expect(debugConsole.info).toHaveBeenCalledTimes(2);
  });
});
