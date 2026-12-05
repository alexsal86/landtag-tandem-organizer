import { debugConsole } from "@/utils/debugConsole";
import type { NoteWrite } from "./storage";
import { chainForWrite, classifyNoteWriteError, type NoteWriteErrorClass } from "./syncStatus";

/**
 * Datensparsame Telemetrie für den lokalen Ausgangskorb (Audit QN-20).
 *
 * Der bestehende Logging-Kanal ist `debugConsole`. Ereignisse enthalten nur
 * technische Metadaten: Vorgangsart, Fehlerklasse, Altersstufe und Zähler.
 * Titel, Text, Notiz-/Vorgangs-IDs, Mandanten, Konten, Zeitstempel und rohe
 * Fehlermeldungen bleiben draußen. Die Regel ist absichtlich als reine
 * Funktion modelliert, damit der Selbsttest die Feldgrenze prüfen kann.
 */
export const SYNC_TELEMETRY_CHANNEL = "[quick-notes:sync-telemetry]";
export const OUTBOX_STALLED_AFTER_MS = 15 * 60_000;

export type SyncAgeBucket =
  | "unter_1_min"
  | "1_bis_5_min"
  | "5_bis_15_min"
  | "15_bis_60_min"
  | "1_bis_6_h"
  | "ueber_6_h"
  | "unbekannt";

export type QuickNoteSyncTelemetry =
  | {
      event: "quick_note.sync_failed" | "quick_note.sync_conflict";
      kind: NoteWrite["kind"];
      errorClass: NoteWriteErrorClass;
      retryable: boolean;
      age: SyncAgeBucket;
      pending: number;
      blocked: number;
      online: boolean;
    }
  | {
      event: "quick_note.outbox_stalled";
      waiting: number;
      pending: number;
      oldestAge: SyncAgeBucket;
      online: boolean;
    };

function ageInMs(createdAt: string, now: number): number | null {
  const at = Date.parse(createdAt);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, now - at);
}

function bucketForAge(age: number | null): SyncAgeBucket {
  if (age === null) return "unbekannt";
  if (age < 60_000) return "unter_1_min";
  if (age < 5 * 60_000) return "1_bis_5_min";
  if (age < 15 * 60_000) return "5_bis_15_min";
  if (age < 60 * 60_000) return "15_bis_60_min";
  if (age < 6 * 60 * 60_000) return "1_bis_6_h";
  return "ueber_6_h";
}

export function syncAgeBucket(createdAt: string, now = Date.now()): SyncAgeBucket {
  return bucketForAge(ageInMs(createdAt, now));
}

/** Ein fehlgeschlagener oder konfliktbehafteter Vorgang, ohne Inhalt und ohne IDs. */
export function buildSyncFailureTelemetry(
  write: NoteWrite,
  writes: NoteWrite[],
  online: boolean,
  now = Date.now(),
): Extract<QuickNoteSyncTelemetry, { event: "quick_note.sync_failed" | "quick_note.sync_conflict" }> | null {
  if (write.status === "pending") return null;
  const errorClass = classifyNoteWriteError(write);
  return {
    event: errorClass.code === "conflict" ? "quick_note.sync_conflict" : "quick_note.sync_failed",
    kind: write.kind,
    errorClass: errorClass.code,
    retryable: errorClass.retryable,
    age: syncAgeBucket(write.createdAt, now),
    pending: writes.filter(item => item.status === "pending").length,
    blocked: Math.max(0, chainForWrite(writes, write).length - 1),
    online,
  };
}

/** Meldet nur Vorgänge, die seit mindestens 15 Minuten auf Übertragung warten. */
export function buildStalledOutboxTelemetry(
  writes: NoteWrite[],
  online: boolean,
  now = Date.now(),
): Extract<QuickNoteSyncTelemetry, { event: "quick_note.outbox_stalled" }> | null {
  const pending = writes.filter(write => write.status === "pending");
  const stalled = pending
    .map(write => ({ write, age: ageInMs(write.createdAt, now) }))
    .filter((item): item is { write: NoteWrite; age: number } => item.age !== null && item.age >= OUTBOX_STALLED_AFTER_MS);
  if (stalled.length === 0) return null;
  const oldestAge = Math.max(...stalled.map(item => item.age));
  return {
    event: "quick_note.outbox_stalled",
    waiting: stalled.length,
    pending: pending.length,
    oldestAge: bucketForAge(oldestAge),
    online,
  };
}

/**
 * Schreibt höchstens ein unverändertes Stau-Ereignis je Instanz. Die Instanz
 * gehört zu genau einem Benutzer/Mandanten; die Deduplizierung vermischt keine
 * Arbeitsbereiche, weil weder Scope noch IDs im Ereignis landen.
 */
export class SyncTelemetryReporter {
  private lastStalled: string | null = null;

  reportFailure(write: NoteWrite, writes: NoteWrite[], online: boolean, now = Date.now()): void {
    const event = buildSyncFailureTelemetry(write, writes, online, now);
    if (!event) return;
    debugConsole.info(SYNC_TELEMETRY_CHANNEL, event);
  }

  reportStalled(writes: NoteWrite[], online: boolean, now = Date.now()): void {
    const event = buildStalledOutboxTelemetry(writes, online, now);
    if (!event) {
      this.lastStalled = null;
      return;
    }
    const key = `${event.waiting}:${event.pending}:${event.oldestAge}:${event.online}`;
    if (key === this.lastStalled) return;
    this.lastStalled = key;
    debugConsole.info(SYNC_TELEMETRY_CHANNEL, event);
  }
}
