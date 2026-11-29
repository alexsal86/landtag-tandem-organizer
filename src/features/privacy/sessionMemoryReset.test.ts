import { describe, expect, it, vi } from "vitest";
import { describeSessionMemoryReset, runSessionMemoryReset, SESSION_MEMORY_STEPS } from "./sessionMemoryReset";

describe("runSessionMemoryReset", () => {
  it("läuft in der verbindlichen Reihenfolge und meldet jeden Schritt", async () => {
    const calls: string[] = [];
    const result = await runSessionMemoryReset({
      cancelQueries: async () => { calls.push("cancel"); },
      stopRealtime: async () => { calls.push("realtime"); },
      clearCache: () => { calls.push("clear"); },
      resetGlobalState: () => { calls.push("global"); },
    });

    expect(calls).toEqual(["cancel", "realtime", "clear", "global"]);
    expect(SESSION_MEMORY_STEPS).toEqual(["cancel-queries", "stop-realtime", "clear-cache", "reset-global-state"]);
    expect(result).toEqual({
      canceledQueries: true,
      realtimeEnded: true,
      cacheCleared: true,
      globalStateReset: true,
      problems: [],
    });
    expect(describeSessionMemoryReset(result)).toBe("");
  });

  it("bricht laufende Abfragen ab, bevor Realtime endet und der Cache geleert wird", async () => {
    const order: string[] = [];
    await runSessionMemoryReset({
      cancelQueries: async () => { order.push("cancel"); },
      stopRealtime: async () => {
        // Realtime endet vor dem Leeren: Ein spätes Ereignis würde sonst neu laden.
        order.push(`realtime:${order.includes("clear")}`);
      },
      clearCache: () => { order.push("clear"); },
    });

    expect(order).toEqual(["cancel", "realtime:false", "clear"]);
  });

  it("führt alle Schritte aus, auch wenn Abbrechen und Realtime scheitern", async () => {
    const calls: string[] = [];
    const result = await runSessionMemoryReset({
      cancelQueries: async () => {
        calls.push("cancel");
        throw new Error("Abbruch fehlgeschlagen");
      },
      stopRealtime: async () => {
        calls.push("realtime");
        throw new Error("Kanal bleibt offen");
      },
      clearCache: () => { calls.push("clear"); },
      resetGlobalState: () => { calls.push("global"); },
    });

    expect(calls).toEqual(["cancel", "realtime", "clear", "global"]);
    expect(result.canceledQueries).toBe(false);
    expect(result.realtimeEnded).toBe(false);
    expect(result.cacheCleared).toBe(true);
    expect(result.globalStateReset).toBe(true);
    expect(result.problems).toEqual([
      "Laufende Abfragen konnten nicht abgebrochen werden: Abbruch fehlgeschlagen",
      "Realtime-Verbindungen konnten nicht beendet werden: Kanal bleibt offen",
    ]);
    expect(describeSessionMemoryReset(result)).toContain("Arbeitsspeicher nicht vollständig zurückgesetzt");
  });

  it("setzt globale Zustände auch dann zurück, wenn das Leeren des Caches scheitert", async () => {
    const reset = vi.fn();
    const result = await runSessionMemoryReset({
      cancelQueries: async () => {},
      stopRealtime: async () => {},
      clearCache: () => { throw new Error("Cache gesperrt"); },
      resetGlobalState: reset,
    });

    expect(reset).toHaveBeenCalledOnce();
    expect(result.cacheCleared).toBe(false);
    expect(result.globalStateReset).toBe(true);
    expect(result.problems).toEqual(["Zwischengespeicherte Daten konnten nicht geleert werden: Cache gesperrt"]);
  });

  it("übernimmt gemeldete Probleme einzelner globaler Zustände", async () => {
    const result = await runSessionMemoryReset({
      cancelQueries: async () => {},
      stopRealtime: async () => {},
      clearCache: () => {},
      resetGlobalState: () => ["Meldungsliste nicht zurückgesetzt", "   "],
    });

    expect(result.globalStateReset).toBe(true);
    expect(result.problems).toEqual(["Meldungsliste nicht zurückgesetzt"]);
  });

  it("stoppt bei einer neuen Sitzung vor dem Leeren des Caches", async () => {
    const calls: string[] = [];
    let current = true;
    const result = await runSessionMemoryReset({
      cancelQueries: async () => { calls.push("cancel"); current = false; },
      stopRealtime: async () => { calls.push("realtime"); },
      clearCache: () => { calls.push("clear"); },
      resetGlobalState: () => { calls.push("global"); },
      shouldContinue: () => current,
    });

    expect(calls).toEqual(["cancel"]);
    expect(result.canceledQueries).toBe(true);
    expect(result.realtimeEnded).toBe(false);
    expect(result.cacheCleared).toBe(false);
    expect(result.globalStateReset).toBe(false);
    expect(result.problems).toEqual([]);
  });

  it("behandelt einen fehlenden globalen Zustand als erledigt und ist wiederholbar", async () => {
    const calls: string[] = [];
    const input = {
      cancelQueries: async () => { calls.push("cancel"); },
      stopRealtime: async () => { calls.push("realtime"); },
      clearCache: () => { calls.push("clear"); },
    };

    const first = await runSessionMemoryReset(input);
    const second = await runSessionMemoryReset(input);

    expect(first.problems).toEqual([]);
    expect(first.globalStateReset).toBe(false);
    expect(second).toEqual(first);
    expect(calls).toEqual(["cancel", "realtime", "clear", "cancel", "realtime", "clear"]);
  });
});
