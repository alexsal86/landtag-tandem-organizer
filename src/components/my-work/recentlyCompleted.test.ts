import { describe, expect, it } from "vitest";
import { COMPLETED_TTL_MS, nextCompletedEntries, type NotedPriority } from "./recentlyCompleted";

const entry = (id: string) => ({ id, title: `Titel ${id}`, type: "Aufgabe", reason: "Heute fällig" });
const done = (id: string, completedAt = 1_000): NotedPriority => ({ ...entry(id), completedAt });

describe("nicht mehr offen", () => {
  it("merkt sich verschwundene Empfehlungen mit Titel, Typ und Grund", () => {
    const result = nextCompletedEntries({ previous: [entry("a")], current: [], existing: [], canInfer: true, now: 5_000 });
    expect(result).toEqual([{ ...entry("a"), completedAt: 5_000 }]);
    expect(COMPLETED_TTL_MS).toBe(120_000);
  });

  it("wertet ohne Rückkehr, bei Ladefehlern oder während des Ladens nichts als verschwunden", () => {
    expect(nextCompletedEntries({ previous: [entry("a")], current: [], existing: [], canInfer: false, now: 5_000 })).toEqual([]);
    const existing = [done("b")];
    expect(nextCompletedEntries({ previous: [entry("a")], current: [], existing, canInfer: false, now: 5_000 })).toEqual(existing);
  });

  it("nimmt wieder aufgetauchte Empfehlungen aus dem Nachweis", () => {
    const result = nextCompletedEntries({
      previous: [entry("a")], current: [entry("a")], existing: [done("a")], canInfer: true, now: 5_000,
    });
    expect(result).toEqual([]);
  });

  it("begrenzt den Nachweis auf fünf Einträge und behält die neuesten", () => {
    const previous = ["a", "b", "c", "d", "e", "f"].map(entry);
    const result = nextCompletedEntries({ previous, current: [], existing: [], canInfer: true, now: 5_000 });
    expect(result).toHaveLength(5);
    expect(result.map(item => item.id)).toEqual(["a", "b", "c", "d", "e"]);
  });
});
