import { describe, expect, it } from "vitest";
import {
  QUICK_NOTE_LIMITS,
  QUICK_NOTE_QUOTAS,
  QUICK_NOTE_RETENTION,
  characterCount,
  newNoteEmptyError,
  noteLengthError,
  planVersionRetention,
} from "./limits";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-11-28T12:00:00.000Z");

describe("Notizgrenzen", () => {
  it("akzeptiert die Grenzwerte und lehnt ein Zeichen mehr ab", () => {
    expect(noteLengthError("T".repeat(QUICK_NOTE_LIMITS.title), "x")).toBeNull();
    expect(noteLengthError("T".repeat(QUICK_NOTE_LIMITS.title + 1), "x")).toContain("Titel");
    expect(noteLengthError("Titel", "x".repeat(QUICK_NOTE_LIMITS.content))).toBeNull();
    expect(noteLengthError("Titel", "x".repeat(QUICK_NOTE_LIMITS.content + 1))).toContain("Inhalt");
    expect(noteLengthError(null, "")).toBeNull();
  });

  it("lehnt eine Neuanlage ohne sichtbaren Titel und Inhalt ab", () => {
    expect(newNoteEmptyError(null, "")).toContain("Titel oder Inhalt");
    expect(newNoteEmptyError("   ", "<p>&nbsp;</p><p><br></p>")).toContain("Titel oder Inhalt");
    expect(newNoteEmptyError("Nur Titel", "")).toBeNull();
    expect(newNoteEmptyError(null, "Nur Inhalt")).toBeNull();
    expect(newNoteEmptyError(undefined, undefined)).toContain("Titel oder Inhalt");
  });

  it("zählt Zeichen wie PostgreSQL char_length", () => {
    expect(characterCount("😀")).toBe(1);
    expect(noteLengthError("😀".repeat(QUICK_NOTE_LIMITS.title), "x")).toBeNull();
    expect(noteLengthError("😀".repeat(QUICK_NOTE_LIMITS.title + 1), "x")).toContain("Titel");
  });
});

describe("Serverseitige Quoten", () => {
  it("spiegelt die Werte der Quotenmigration und lässt Spielraum für die Aufbewahrung", () => {
    expect(QUICK_NOTE_QUOTAS.writesPerWindow).toBe(1800);
    expect(QUICK_NOTE_QUOTAS.windowMinutes).toBe(10);
    expect(QUICK_NOTE_QUOTAS.versionsPerNote).toBeGreaterThanOrEqual(QUICK_NOTE_RETENTION.keepVersions);
    expect(QUICK_NOTE_QUOTAS.receiptsPerNote).toBeGreaterThanOrEqual(QUICK_NOTE_QUOTAS.versionsPerNote);
  });
});

describe("Versionsaufbewahrung", () => {
  it("behält die neueste Version auch dann, wenn sie älter als die Frist ist", () => {
    const plan = planVersionRetention([
      { id: "alt", createdAt: NOW - 400 * DAY },
      { id: "auch-alt", createdAt: NOW - 300 * DAY },
    ], { now: NOW });
    expect(plan.kept).toEqual(["auch-alt", "alt"]);
    expect(plan.dropped).toEqual([]);
  });

  it("löscht nur, was älter als 90 Tage ist und hinter den neuesten 20 liegt", () => {
    const old = Array.from({ length: 25 }, (_, index) => ({
      id: `alt-${index}`,
      createdAt: NOW - (100 + index) * DAY,
    }));
    const plan = planVersionRetention(old, { now: NOW });
    expect(plan.dropped).toHaveLength(5);
    expect(plan.kept).toHaveLength(20);
    expect(plan.kept).toContain("alt-0");
    expect(plan.dropped).not.toContain("alt-0");
  });

  it("behält mehr als 20 Versionen, solange sie innerhalb der 90 Tage liegen", () => {
    const recent = Array.from({ length: 25 }, (_, index) => ({
      id: `neu-${index}`,
      createdAt: NOW - index * DAY,
    }));
    const plan = planVersionRetention(recent, { now: NOW });
    expect(plan.dropped).toEqual([]);
    expect(plan.kept).toHaveLength(25);
  });
});
